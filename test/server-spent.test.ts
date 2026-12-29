import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {afterEach, expect, test} from 'vitest';
import {dollars, meter} from '../server/spent.mjs';
import {dollars as page, MODELS} from '../src/assistant/settings.ts';
import {backend, fakeModel, type Backend, type Play} from './server-kit.ts';

const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz', OURS = {'x-sourhouse': '1'};
let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
const event = (e: {type: string}) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
const usage = {input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 100_000, cache_creation_input_tokens: 50_000, cache_creation: {ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: 50_000}};
const START = event({type: 'message_start', message: {model: 'claude-opus-5-6', usage}} as never), DELTA = event({type: 'content_block_delta', delta: {type: 'text_delta', text: 'ä'.repeat(300)}} as never);
const END = event({type: 'message_delta', delta: {stop_reason: 'end_turn'}, usage: {output_tokens: 1000}} as never);
/** 0.42 written, 0.02 for the answer */
const COST = (10 * 4 + 100_000 * 0.2 + 50_000 * 8 + 1000 * 20) / 1e6;
const answer: Play = (_, res) => {
    res.writeHead(200, {'content-type': 'text/event-stream'});
    // cut where it hurts
    const all = Buffer.from(START + DELTA + END);
    res.write(all.subarray(0, 331));
    setTimeout(() => res.end(all.subarray(331)), 5);
};
const call = async (b: Backend, method: string, path: string, body?: unknown) => fetch(`${b.url}/api/${path}`, {method, headers: {...OURS, 'content-type': 'application/json'}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
const spent = async (b: Backend) => ((await (await call(b, 'GET', 'status')).json()) as {spent: {limit: number; usd: number; month: string}}).spent;
const ask = async (b: Backend) => {
    const r = await call(b, 'POST', 'v1/messages', {});
    return {status: r.status, text: await r.text()};
};

test('counts with the same prices as the page', () => {
    for (const m of MODELS) for (const n of [1000, 200_000]) {
        const u = {in: n, out: 500, read: n, write: 700, long: 300};
        expect(dollars(m.id, {input_tokens: u.in, output_tokens: u.out, cache_read_input_tokens: u.read, cache_creation_input_tokens: u.write, cache_creation: {ephemeral_1h_input_tokens: u.long}})).toBeCloseTo(page(m.id, u), 9);
    }
});
test('counts an answer that was cut off by what had come', () => {
    let usd = 0;
    const m = meter('text/event-stream', x => { usd = x; });
    m.hear(Buffer.from(START + DELTA));
    m.end();
    m.end();
    expect(usd).toBeCloseTo(COST - (1000 - 100) * 20 / 1e6);
});
test('stops at the limit before the next request, for everybody, also after a restart, and never in the middle', async () => {
    const m = await fakeModel(answer), first = await backend({SH_UPSTREAM: m.url});
    done.push(m.stop);
    await call(first, 'PUT', 'key', {key: KEY});
    expect(await spent(first)).toMatchObject({limit: 0, usd: 0});
    expect(await (await call(first, 'PUT', 'limit', {month: 0.5})).json()).toMatchObject({spent: {limit: 0.5}});
    const one = await ask(first);
    expect(one.text).toBe(START + DELTA + END);
    await expect.poll(async () => (await spent(first)).usd).toBeCloseTo(COST, 3);
    // still below: this one is over the limit when it ends, and comes in full all the same
    expect((await ask(first)).text).toBe(START + DELTA + END);
    await expect.poll(async () => (await spent(first)).usd).toBeCloseTo(2 * COST, 3);
    const three = await ask(first);
    expect([three.status, JSON.parse(three.text)]).toMatchObject([403, {error: {type: 'limit_reached'}}]);
    expect(m.asked).toHaveLength(2);
    await expect.poll(() => (JSON.parse(readFileSync(join(first.data, 'spent.json'), 'utf8')) as {usd: number}).usd).toBeCloseTo(2 * COST, 6);
    await first.stop(true);

    const again = await backend({SH_UPSTREAM: m.url}, first.data);
    done.push(() => again.stop());
    expect((await ask(again)).status).toBe(403);
    await call(again, 'PUT', 'limit', {month: 5});
    expect((await ask(again)).status).toBe(200);
    // and without one
    expect(await (await call(again, 'PUT', 'limit', {month: 0})).json()).toMatchObject({spent: {limit: 0}});
    for (const bad of [-1, '5', null, 1e9]) expect((await call(again, 'PUT', 'limit', {month: bad})).status).toBe(400);
});
test('begins anew with the month', async () => {
    const m = await fakeModel(answer), first = await backend({SH_UPSTREAM: m.url});
    done.push(m.stop);
    await first.stop(true);
    const {writeFileSync} = await import('node:fs');
    writeFileSync(join(first.data, 'spent.json'), JSON.stringify({limit: 3, month: '2020-01', usd: 99}));
    const b = await backend({SH_UPSTREAM: m.url}, first.data);
    done.push(() => b.stop());
    expect(await spent(b)).toMatchObject({limit: 3, usd: 0});
});

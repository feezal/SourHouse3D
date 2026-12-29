import {mkdtempSync, readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {afterEach, expect, test} from 'vitest';
import {backend, fakeModel, type Backend, type Play} from './server-kit.ts';

const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz', OURS = {'x-sourhouse': '1'};
let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
async function start(play: Play = (_, res) => res.end('{}'), env: Record<string, string> = {}) {
    const m = await fakeModel(play), b = await backend({SH_UPSTREAM: m.url, ...env});
    done.push(m.stop, () => b.stop());
    return {m, b};
}
const put = (b: Backend, key: unknown, headers: Record<string, string> = OURS) => fetch(`${b.url}/api/key`, {method: 'PUT', headers, body: JSON.stringify({key})});
const ask = (b: Backend, body: string | Uint8Array<ArrayBuffer> = '{"a":1}', init: RequestInit = {}) =>
    fetch(`${b.url}/api/v1/messages?beta=true`, {method: 'POST', body, ...init, headers: {...OURS, 'content-type': 'application/json', 'x-api-key': 'on-the-server', 'anthropic-version': '2023-06-01', 'anthropic-beta': 'a,b', cookie: 'c=1', ...init.headers as Record<string, string>}});

test('keeps the key for itself: a file nobody else reads, four characters for the page, nothing in the log', async () => {
    const {b} = await start();
    expect(await (await fetch(`${b.url}/api/status`, {headers: OURS})).json()).toEqual({service: 'sourhouse', login: false, user: null, projects: false, version: expect.any(String), key: false, ends: '', by: '', at: 0, spent: {limit: 0, usd: 0, month: expect.any(String)}});
    const said = [await put(b, KEY), await fetch(`${b.url}/sub/folder/api/status`, {headers: OURS}), await ask(b)];
    expect(await said[1]!.clone().json()).toMatchObject({service: 'sourhouse', key: true, ends: 'wxyz'});
    for (const r of said) expect(await r.text() + JSON.stringify([...r.headers])).not.toContain('for-tests-only');
    const file = join(b.data, 'anthropic-key');
    expect(readFileSync(file, 'utf8')).toBe(KEY);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(b.data).toSorted()).toEqual(['anthropic-key', 'anthropic-key.json']);
    for (const bad of ['', 'short', 'with space in the middle of it', `${KEY}\r\nx: y`, 7, null, 'x'.repeat(3000)]) expect((await put(b, bad)).status).toBeGreaterThanOrEqual(400);
    expect(readFileSync(file, 'utf8')).toBe(KEY);
    expect(b.log()).not.toContain('for-tests-only');
});
test('has it again after a restart, and forgets it when told', async () => {
    const data = mkdtempSync(join(tmpdir(), 'sh-server-')), first = await backend({}, data);
    await put(first, KEY);
    await first.stop(true);
    const b = await backend({}, data);
    done.push(() => b.stop());
    expect(await (await fetch(`${b.url}/api/status`, {headers: OURS})).json()).toMatchObject({key: true});
    expect(await (await fetch(`${b.url}/api/key`, {method: 'DELETE', headers: OURS})).json()).toMatchObject({key: false, ends: ''});
    expect(readdirSync(data)).toEqual(['anthropic-key.json']);
    const r = await ask(b);
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({error: {type: 'authentication_error'}});
});
test('answers only its own page', async () => {
    const {b, m} = await start(undefined, {});
    await put(b, KEY);
    const host = `127.0.0.1:${b.port}`, wrong: Record<string, string>[] = [{}, {...OURS, origin: 'https://evil.example'}, {...OURS, origin: 'null'}, {...OURS, 'sec-fetch-site': 'cross-site'}, {...OURS, 'sec-fetch-site': 'same-site'}];
    for (const headers of wrong) for (const [method, path] of [['GET', 'status'], ['PUT', 'key'], ['DELETE', 'key'], ['POST', 'v1/messages']]) {
        const r = await fetch(`${b.url}/api/${path}`, {method: method!, headers, ...(method === 'GET' || method === 'DELETE' ? {} : {body: '{}'})});
        expect(r.status, `${method} ${path} ${JSON.stringify(headers)}`).toBe(403);
        expect(r.headers.get('access-control-allow-origin')).toBeNull();
    }
    expect((await fetch(`${b.url}/api/key`, {method: 'OPTIONS', headers: {origin: 'https://evil.example', 'access-control-request-headers': 'x-sourhouse'}})).status).toBe(403);
    expect(m.asked).toHaveLength(0);
    expect((await fetch(`${b.url}/api/status`, {headers: {...OURS, origin: `http://${host}`, 'sec-fetch-site': 'same-origin'}})).status).toBe(200);
    const named = await start(undefined, {SH_URL: 'https://house.example'});
    expect((await fetch(`${named.b.url}/api/status`, {headers: OURS})).status).toBe(403);
});
test('passes on what Anthropic needs and nothing else, to one address only', async () => {
    const {b, m} = await start((_, res) => {
        res.writeHead(200, {'content-type': 'application/json', 'request-id': 'req_1', 'set-cookie': 'x=1', 'anthropic-organization-id': 'org'});
        res.end('{"ok":true}');
    });
    await put(b, KEY);
    const r = await ask(b);
    expect(await r.text()).toBe('{"ok":true}');
    expect(r.headers.get('request-id')).toBe('req_1');
    expect(r.headers.get('set-cookie') ?? r.headers.get('anthropic-organization-id')).toBeNull();
    expect(m.asked[0]).toMatchObject({url: '/v1/messages?beta=true', body: '{"a":1}', headers: {'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'anthropic-beta': 'a,b'}});
    for (const h of ['cookie', 'origin', 'x-sourhouse', 'user-agent']) expect(m.asked[0]!.headers[h]).toBeUndefined();
    for (const path of ['v1/models', 'v1/messages/batches', 'v1/messages?x=1', 'v1/files', '../v1/x']) expect((await fetch(`${b.url}/api/${path}`, {method: 'POST', headers: OURS, body: '{}'})).status).toBe(404);
    expect(m.asked).toHaveLength(1);
});
test('streams: the first words are there while the rest is still being written', async () => {
    let end!: () => void;
    const {b} = await start((_, res) => {
        res.writeHead(200, {'content-type': 'text/event-stream'});
        res.write('data: one\n\n');
        end = () => res.end('data: two\n\n');
    });
    await put(b, KEY);
    const reader = (await ask(b)).body!.getReader(), text = new TextDecoder();
    expect(text.decode((await reader.read()).value)).toBe('data: one\n\n');
    end();
    expect(text.decode((await reader.read()).value)).toBe('data: two\n\n');
    expect((await reader.read()).done).toBe(true);
});
test('whoever stops, stops the model too; an answer that breaks off looks broken', async () => {
    const {b, m} = await start((_, res, nth) => {
        res.writeHead(200, {'content-type': 'text/event-stream'});
        res.write('data: one\n\n');
        if (nth === 1) setTimeout(() => res.destroy(), 50);
    });
    await put(b, KEY);
    const stop = new AbortController(), r = await ask(b, '{}', {signal: stop.signal});
    await r.body!.getReader().read();
    stop.abort();
    await expect.poll(() => m.asked[0]!.closed).toBe(true);
    await expect((await ask(b)).text()).rejects.toThrow();
});
test('takes large photos, but not more than Anthropic does', async () => {
    const {b, m} = await start();
    await put(b, KEY);
    expect((await ask(b, new Uint8Array(30 * 1024 * 1024).fill(97))).status).toBe(200);
    expect(m.asked[0]!.body.length).toBe(30 * 1024 * 1024);
    const r = await ask(b, new Uint8Array(33 * 1024 * 1024)).catch(() => null);
    if (r) expect(r.status).toBe(413);
    // a length nobody announced
    let sent = 0;
    const flood = new ReadableStream({pull: c => (sent++ < 48 ? c.enqueue(new Uint8Array(1024 * 1024)) : c.close())});
    const f = await ask(b, '', {body: flood, duplex: 'half'} as RequestInit).catch(() => null);
    if (f) expect(f.status).toBe(413);
    expect(m.asked).toHaveLength(1);
    expect((await fetch(`${b.url}/api/status`, {headers: OURS})).status).toBe(200);
}, 20_000);
test('says what Anthropic says when it refuses, and what is wrong when nobody is there', async () => {
    const {b, m} = await start((_, res, nth) => {
        res.writeHead([401, 429, 529][nth]!, {'content-type': 'application/json', 'retry-after': '7'});
        res.end(`{"type":"error","error":{"type":"e${nth}","message":"m"}}`);
    });
    await put(b, KEY);
    for (const status of [401, 429, 529]) {
        const r = await ask(b);
        expect([r.status, r.headers.get('retry-after'), r.headers.get('x-sourhouse-from')]).toEqual([status, '7', 'anthropic']);
        expect(await r.json()).toMatchObject({type: 'error'});
    }
    m.stop();
    const r = await ask(b);
    expect(r.status).toBe(502);
    expect(r.headers.get('x-sourhouse-from')).toBeNull();
    expect(await r.text()).toContain('cannot reach');
    expect(b.log()).not.toContain('for-tests-only');
});

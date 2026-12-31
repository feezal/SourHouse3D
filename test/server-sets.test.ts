import {mkdirSync, writeFileSync} from 'node:fs';
import http from 'node:http';
import {join} from 'node:path';
import {afterEach, expect, test} from 'vitest';
import {provider} from './oidc-kit.ts';
import {backend, withLogin, type Backend} from './server-kit.ts';

let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
const get = (b: Backend, headers: Record<string, string> = {'x-sourhouse': '1'}) => fetch(`${b.url}/api/sets`, {headers});
const fill = (b: Backend): void => {
    mkdirSync(join(b.data, 'sets'));
    writeFileSync(join(b.data, 'sets', 'one.json'), '{"id":"one"}');
    writeFileSync(join(b.data, 'sets', 'broken.json'), '{"id":');
    writeFileSync(join(b.data, 'sets', '.hidden.json'), '{"id":"hidden"}');
    writeFileSync(join(b.data, 'sets', 'notes.txt'), 'x');
};

test('passes on the sets of its folder, found without a restart, and only reads', async () => {
    const b = await backend({SH_OPEN: 'yes'});
    done.push(() => b.stop());
    expect(await (await get(b)).json()).toEqual({sets: []});
    fill(b);
    expect(await (await get(b)).json()).toEqual({sets: [{id: 'one'}]});
    // the log comes through a pipe of its own and may arrive after the answer
    await expect.poll(() => b.log()).toContain('broken.json');
    for (const method of ['PUT', 'POST', 'DELETE']) expect((await fetch(`${b.url}/api/sets`, {method, headers: {'x-sourhouse': '1'}})).status).toBe(404);
    for (const path of ['sets/one', 'sets/..%2fanthropic-key']) expect((await fetch(`${b.url}/api/${path}`, {headers: {'x-sourhouse': '1'}})).status).toBe(404);
    expect((await get(b, {})).status).toBe(403);
});
test('says nothing about them to somebody who has not signed in, or where no houses are kept', async () => {
    const p = await provider(), b = await backend(withLogin(p, 'http://127.0.0.1/')), alone = await backend({});
    done.push(() => p.stop(), () => b.stop(), () => alone.stop());
    fill(b);
    // under the address it is told to have
    const status = await new Promise<number | undefined>((go, no) => http.get(`${b.url}/api/sets`, {headers: {host: '127.0.0.1', 'x-sourhouse': '1'}}, r => { r.resume(); go(r.statusCode); }).on('error', no));
    expect(status).toBe(401);
    expect((await get(alone)).status).toBe(404);
});

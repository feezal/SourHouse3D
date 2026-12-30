import {execFileSync} from 'node:child_process';
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, expect, test} from 'vitest';
import {contentId} from '../src/io/content-id.ts';
import {demoHome} from '../src/model/demo.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {backend, type Backend} from './server-kit.ts';

const OURS = {'x-sourhouse': '1', 'x-device': 'desk'}, ID = 'project-aaaaaaaaaa';
let done: (() => unknown)[] = [];
afterEach(async () => {
    for (const d of done.toReversed()) await d();
    done = [];
});
async function start(data?: string): Promise<Backend> {
    const b = await backend({SH_OPEN: 'yes'}, data);
    done.push(() => b.stop());
    return b;
}
type Any = Record<string, any>; // eslint-disable-line
const call = async (b: Backend, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{status: number; body: Any}> => {
    const r = await fetch(`${b.url}/api/${path}`, {method, headers: {...OURS, ...headers}, ...(body === undefined ? {} : {body: body instanceof Uint8Array ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body)})});
    return {status: r.status, body: await r.json() as Any};
};
let n = 0;
const put = (b: Backend, base: number | null, doc: HomeDoc, more: Any = {}, id = ID) => call(b, 'PUT', `projects/${id}`, {base, stamp: `save-${++n}`, doc, ...more});
const named = (name: string): HomeDoc => ({...emptyHome(name)});

test('keeps a house whole, and tells who made and who changed it', async () => {
    const b = await start(), doc = demoHome();
    const r = await put(b, null, doc);
    expect([r.status, r.body['project'].rev, r.body['project'].name]).toEqual([200, 1, doc.name]);
    expect((await call(b, 'GET', `projects/${ID}`)).body).toMatchObject({project: {id: ID, rev: 1, owner: {id: ''}}, doc: JSON.parse(JSON.stringify(doc))});
    const list = (await call(b, 'GET', 'projects')).body;
    expect(list['projects']).toHaveLength(1);
    expect(list['last']).toMatchObject({last: ID, device: 'desk'});
    for (const f of readdirSync(join(b.data, 'projects', ID))) expect(statSync(join(b.data, 'projects', ID, f)).mode & 0o777).toBe(0o600);
});
test('remembers what sort of device a house was begun on, and whether there is a conversation about it', async () => {
    const b = await start(), one = async () => (await call(b, 'GET', 'projects')).body['projects'][0], path = `projects/${ID}/chat`, token = 'page-desk.secret-desk';
    await put(b, null, named('Home'), {kind: 'iPhone'});
    expect(await one()).toMatchObject({from: 'iPhone', kind: 'iPhone', talk: false});
    await put(b, 1, named('Home'), {kind: 'Computer'});
    expect(await one()).toMatchObject({from: 'iPhone', kind: 'Computer'});
    await call(b, 'PUT', path, {base: 0, token, chat: {said: ['Hallo']}});
    expect(await one()).toMatchObject({talk: true});
    await call(b, 'PUT', path, {base: 1, token, chat: null});
    expect(await one()).toMatchObject({talk: false});
});
test('nobody overwrites what they have not seen; the same save twice is one', async () => {
    const b = await start();
    await put(b, null, named('A'), {stamp: 'save-one'});
    expect((await put(b, null, named('A'), {stamp: 'save-one'})).body['project'].rev).toBe(1);
    expect((await put(b, 1, named('B'))).body['project'].rev).toBe(2);
    for (const base of [null, 1, 3]) {
        const r = await put(b, base, named('C'));
        expect(r.status).toBe(409);
        expect(r.body['project']).toMatchObject({rev: 2, name: 'B'});
    }
    // two at the same moment: one of them
    const both = await Promise.all([put(b, 2, named('D')), put(b, 2, named('E'))]);
    expect(both.map(r => r.status).toSorted()).toEqual([200, 409]);
    // one that is gone here altogether is told apart
    expect((await put(b, 7, named('F'), {}, 'project-bbbbbbbbbb')).body['project']).toBeNull();
});
test('takes nothing the program could not read, and no strange names', async () => {
    const b = await start(), good = demoHome();
    await put(b, null, good);
    const wall = Object.keys(good.walls)[0]!;
    const bad: unknown[] = [null, {}, {format: 'sourhouse/99'}, {...good, levels: []}, {...good, walls: {...good.walls, [wall]: {...good.walls[wall], a: {x: null, y: 0}}}}, {...good, walls: []  as unknown, openings: {o: 1}}];
    for (const doc of bad) expect((await put(b, 1, doc as HomeDoc)).status, JSON.stringify(doc)?.slice(0, 60)).toBe(422);
    for (const id of ['..%2f..%2fetc', 'project-..', 'x', 'project-AAAAAAAAAA', '%00', 'project-aaaaaaaaaa%2f..']) expect((await put(b, null, good, {}, id)).status, id).toBeGreaterThanOrEqual(400);
    expect((await call(b, 'GET', 'projects/..%2f..%2fanthropic-key')).status).toBe(404);
    expect((await call(b, 'GET', 'assets/..%2fpeople.json')).status).toBe(404);
    expect((await call(b, 'GET', `projects/${ID}`)).body).toMatchObject({project: {rev: 1}});
    expect(readdirSync(join(b.data, 'projects'))).toEqual([ID]);
});
test('models and pictures come first, once, under the name of their content', async () => {
    const b = await start(), bytes = new Uint8Array(3000).map((_, i) => i % 251), id = contentId(bytes);
    const doc: HomeDoc = {...named('A'), assets: {[id]: {id, name: 'x', kind: 'model', format: 'glb'}}};
    const no = await put(b, null, doc);
    expect([no.status, no.body['missing']]).toEqual([424, [id]]);
    expect((await call(b, 'PUT', `assets/${id}`, bytes.slice(1))).status).toBe(422);
    expect((await call(b, 'PUT', `assets/${id}`, bytes)).status).toBe(200);
    // nobody has a house with it yet
    expect((await call(b, 'GET', `assets/${id}`)).status).toBe(404);
    expect((await call(b, 'POST', 'assets', {ids: [id, 'asset-x']})).body['missing']).toEqual(['asset-x']);
    expect((await put(b, null, doc)).status).toBe(200);
    const r = await fetch(`${b.url}/api/assets/${id}`, {headers: OURS});
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(bytes);
    expect([r.headers.get('content-type'), r.headers.get('x-content-type-options')]).toEqual(['application/octet-stream', 'nosniff']);
    // a device that has lost the bytes can still save the house
    const lost = 'asset-0000000000000000000000';
    expect((await put(b, 1, {...doc, assets: {...doc.assets, [lost]: {id: lost, name: 'y', kind: 'image', format: 'png'}}}, {without: [lost]})).status).toBe(200);
});
test('older states stay and can be read; a deleted house comes back', async () => {
    const b = await start();
    await put(b, null, named('A'));
    await put(b, 1, named('B'));
    await call(b, 'PUT', `projects/${ID}`, {base: 2, stamp: 'phone-1', doc: named('C')}, {'x-device': 'phone'});
    await call(b, 'PUT', `projects/${ID}`, {base: 3, stamp: 'phone-2', doc: named('D')}, {'x-device': 'phone'});
    const {states} = (await call(b, 'GET', `projects/${ID}/states`)).body as {states: Any[]};
    // what the desk left is kept before the phone goes on; what the phone wrote a second ago is not
    expect(states.map(s => s['name'])).toEqual(['B', 'A']);
    expect((await call(b, 'GET', `projects/${ID}/states/${states[0]!['rev']}`)).body['doc'].name).toBe('B');
    expect((await call(b, 'GET', `projects/${ID}/states/3`)).status).toBe(404);
    expect(readdirSync(join(b.data, 'projects', ID)).toSorted()).toEqual(['1.json.gz', '2.json.gz', '4.json.gz', 'project.json']);
    expect((await call(b, 'DELETE', `projects/${ID}`, undefined, {'x-base': '3'})).status).toBe(409);
    expect((await call(b, 'DELETE', `projects/${ID}`, undefined, {'x-base': '4'})).body['project'].deleted).toBeTruthy();
    expect((await call(b, 'POST', `projects/${ID}/restore`)).body['project'].deleted).toBeUndefined();
    // and whoever goes on building in it brings it back too
    await call(b, 'DELETE', `projects/${ID}`);
    expect((await put(b, 4, named('E'))).body['project']).toMatchObject({rev: 5});
    expect((await call(b, 'GET', 'projects')).body['projects'][0].deleted).toBeUndefined();
});
test('all of it is there after the process was killed, and a damaged one does not keep the others from working', async () => {
    const data = mkdtempSync(join(tmpdir(), 'sh-server-')), first = await backend({SH_OPEN: 'yes'}, data);
    await put(first, null, named('A'));
    await put(first, null, named('B'), {}, 'project-bbbbbbbbbb');
    await first.stop(true);
    writeFileSync(join(data, 'projects', 'project-bbbbbbbbbb', 'project.json'), '{"half');
    writeFileSync(join(data, 'projects', ID, '9.json.gz'), 'a state whose name never came');
    const b = await start(data);
    expect((await call(b, 'GET', 'projects')).body['projects'].map((p: Any) => p['name'])).toEqual(['A']);
    expect((await call(b, 'GET', `projects/${ID}`)).body['doc'].name).toBe('A');
    await expect.poll(() => existsSync(join(data, 'projects', ID, '9.json.gz'))).toBe(false);
    const aside = readdirSync(join(data, 'projects')).find(f => f.startsWith('project-bbbbbbbbbb.'))!;
    expect((await put(b, null, named('B again'), {}, 'project-bbbbbbbbbb')).status).toBe(200);
    expect(readFileSync(join(data, 'projects', aside, 'project.json'), 'utf8')).toBe('{"half');
});
test('work that arrives late, or is only brought along, does not count as worked on last', async () => {
    const b = await start(), last = async () => (await call(b, 'GET', 'projects')).body['last']?.last;
    await put(b, null, named('Old'), {worked: false, saved: 1000, kind: 'iPhone'});
    expect(await last()).toBeUndefined();
    expect((await call(b, 'GET', 'projects')).body['projects'][0]).toMatchObject({saved: 1000, kind: 'iPhone'});
    await put(b, null, named('New'), {}, 'project-bbbbbbbbbb');
    await put(b, 1, named('Old'), {saved: 2000, kind: '<b>'});
    expect(await last()).toBe('project-bbbbbbbbbb');
    expect((await call(b, 'GET', `projects/${ID}`)).body['project'].kind).toBe('');
});
test('a copy made while it runs is a whole one, without key and sessions', async () => {
    const b = await start(), bytes = new Uint8Array([4, 5, 6]), id = contentId(bytes);
    await call(b, 'PUT', `assets/${id}`, bytes);
    await put(b, null, {...named('A'), assets: {[id]: {id, name: 'x', kind: 'model', format: 'glb'}}});
    await put(b, 1, named('A2'));
    await call(b, 'PUT', `projects/${ID}/chat`, {base: 0, token: 'page-desk.secret-desk', chat: {said: ['Hallo']}});
    writeFileSync(join(b.data, 'anthropic-key'), 'x');
    const to = join(mkdtempSync(join(tmpdir(), 'sh-server-')), 'copy');
    execFileSync(process.execPath, [join(import.meta.dirname, '../server/backup.mjs'), to], {env: {SH_DATA: b.data}});
    expect(readdirSync(to).toSorted()).toEqual(['assets', 'people.json', 'projects']);
    expect(statSync(to).mode & 0o777).toBe(0o700);
    const c = await start(to);
    expect((await call(c, 'GET', `projects/${ID}`)).body['doc'].name).toBe('A2');
    expect((await call(c, 'GET', `projects/${ID}/states/1`)).body['doc'].name).toBe('A');
    expect((await fetch(`${c.url}/api/assets/${id}`, {headers: OURS})).status).toBe(200);
    expect((await call(c, 'GET', `projects/${ID}/chat`)).body['chat']).toEqual({said: ['Hallo']});
});
test('a conversation lies with its house: one answer at a time, nothing unseen replaced, a device that is gone blocks nobody', async () => {
    const b = await backend({SH_OPEN: 'yes', SH_HELD: '2000'}), ME = 'page-desk.secret-desk', YOU = 'page-phone.secret-phone', path = `projects/${ID}/chat`;
    done.push(() => b.stop());
    const bytes = new Uint8Array([7, 8, 9]), id = contentId(bytes), chat = {said: [{image: {$blob: id, as: ''}}]};
    const say = (base: number, token: string, it: unknown) => call(b, 'PUT', path, {base, token, chat: it}), hold = (base: number, token: string) => call(b, 'POST', `${path}/hold`, {base, token, kind: 'iPhone'});
    expect((await call(b, 'GET', path)).status).toBe(404);
    await put(b, null, named('A'));
    expect((await call(b, 'GET', path)).body).toEqual({rev: 0, running: null, chat: null});
    expect((await hold(0, ME)).status).toBe(200);
    const no = await say(0, YOU, chat);
    expect([no.status, no.body['error'].type, no.body['running']]).toEqual([409, 'running', {page: 'page-desk', by: {id: '', name: ''}, kind: 'iPhone'}]);
    expect(JSON.stringify(no.body)).not.toContain('secret');
    expect((await hold(0, YOU)).status).toBe(409);
    expect((await say(0, ME, chat)).body).toMatchObject({missing: [id]});
    await call(b, 'PUT', `assets/${id}`, bytes);
    expect((await say(0, ME, chat)).body).toEqual({rev: 1});
    expect((await fetch(`${b.url}/api/assets/${id}`, {headers: OURS})).status).toBe(200);
    expect((await call(b, 'GET', path, undefined, {'x-have': '1'})).body['chat']).toBeNull();
    expect((await call(b, 'GET', path)).body['chat']).toEqual(chat);
    // held anew, so that a slow machine has the whole time for what comes. Somebody else's word does not release it
    expect((await hold(1, ME)).status).toBe(200);
    await call(b, 'DELETE', `${path}/hold`, undefined, {'x-token': YOU});
    expect((await hold(1, YOU)).status).toBe(409);
    await expect.poll(async () => (await call(b, 'GET', path)).body['running'], {timeout: 8000}).toBeNull();
    expect((await hold(0, YOU)).body['error'].type).toBe('changed');
    expect((await hold(1, YOU)).status).toBe(200);
    // the one that comes back finds out
    expect((await hold(1, ME)).body['error'].type).toBe('running');
    expect((await say(1, YOU, null)).body).toEqual({rev: 2});
    expect((await call(b, 'GET', path)).body['chat']).toBeNull();
    expect(readdirSync(join(b.data, 'projects', ID)).filter(f => f.startsWith('chat'))).toEqual(['chat.json']);
    expect((await fetch(`${b.url}/api/assets/${id}`, {headers: OURS})).status).toBe(404);
    expect(b.log()).not.toContain('$blob');
});
test('tells the others at once', async () => {
    const b = await start(), stop = new AbortController(), r = await fetch(`${b.url}/api/events`, {headers: OURS, signal: stop.signal}), reader = r.body!.getReader(), text = new TextDecoder();
    expect(text.decode((await reader.read()).value)).toContain('hello');
    await put(b, null, named('A'), {stamp: 'save-tell'});
    expect(JSON.parse(text.decode((await reader.read()).value).slice(6))).toMatchObject({type: 'project', project: {id: ID, rev: 1, stamp: 'save-tell'}});
    stop.abort();
});
test('without a login the houses are not even there', async () => {
    const b = await backend({});
    done.push(() => b.stop());
    expect((await call(b, 'GET', 'status')).body['projects']).toBe(false);
    expect((await call(b, 'GET', 'projects')).status).toBe(404);
    expect((await put(b, null, named('A'))).status).toBe(404);
    expect(existsSync(join(b.data, 'projects'))).toBe(false);
});
test('puts away after a month what was deleted, and bytes nobody names; and stops before the disk is full', async () => {
    const DAY = 86_400_000, data = mkdtempSync(join(tmpdir(), 'sh-server-'));
    done.push(() => rmSync(data, {recursive: true, force: true}));
    const b = await start(), bytes = new Uint8Array([1, 2, 3]), id = contentId(bytes);
    expect((await call(b, 'PUT', `assets/${id}`, bytes)).status).toBe(200);
    await put(b, null, {...named('A'), assets: {[id]: {id, name: 'x', kind: 'model', format: 'glb'}}});
    await call(b, 'DELETE', `projects/${ID}`);
    let now = Date.now();
    const {makeProjects} = await import('../server/projects.mjs' as string) as {makeProjects(o: object): Promise<{sweep(): Promise<void>; room(n: number): Promise<void>}>};
    const p = await makeProjects({data: b.data, now: () => now});
    now += 29 * DAY;
    await p.sweep();
    expect(existsSync(join(b.data, 'projects', ID))).toBe(true);
    expect(existsSync(join(b.data, 'assets', id))).toBe(true);
    now += 2 * DAY;
    await p.sweep();
    expect(existsSync(join(b.data, 'projects', ID))).toBe(false);
    expect(existsSync(join(b.data, 'assets', id))).toBe(false);
    await expect((await makeProjects({data, spare: Number.MAX_SAFE_INTEGER})).room(1)).rejects.toMatchObject({status: 507});
});
test('who is refused while still sending gets the answer, and not a broken line', async () => {
    const b = await start(), large = 'x'.repeat(12 * 1024 * 1024);
    for (let i = 0; i < 20; i++) {
        const r = await call(b, 'PUT', 'projects/x', {base: null, stamp: 'save-large', doc: large});
        expect([r.status, r.body['error'].type]).toEqual([400, 'invalid_request_error']);
    }
    // a length nobody announced, and more than is taken
    let sent = 0;
    const flood = new ReadableStream({pull: c => (sent++ < 4 ? c.enqueue(new Uint8Array(1024 * 1024)) : c.close())});
    const r = await fetch(`${b.url}/api/assets`, {method: 'POST', headers: OURS, body: flood, duplex: 'half'} as RequestInit);
    expect(r.status).toBe(413);
    expect((await call(b, 'GET', 'projects')).status).toBe(200);
});

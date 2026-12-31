// The parts of the desktop application that do without Electron. The application itself: desktop/test.
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {afterAll, describe, expect, it, vi} from 'vitest';
import {makeApi, serverAddress} from '../desktop/main/api.mjs';
import {Files, filesOf, withEnding} from '../desktop/main/files.mjs';
import {makeKeys} from '../desktop/main/keys.mjs';
import {accelerator, checkedMenus, template} from '../desktop/main/menu.mjs';
import {makePages, POLICY} from '../desktop/main/pages.mjs';
import {KEYS, say} from '../desktop/main/texts.mjs';
import {compare, look, newest} from '../desktop/main/update.mjs';
import {placed} from '../desktop/main/window-state.mjs';
import {draw, icns, ico, png, readPng} from '../desktop/scripts/icons.mjs';
import {readUuids, rewriteUuids} from '../desktop/scripts/mac-identity.mjs';
import {desktopFiles} from '../scripts/release.mjs';
import {menusOf, ORDER} from '../src/desktop/menu.ts';
import '../src/desktop/strings.ts';
import type {Action} from '../src/app/editor.ts';

const ROOT = join(import.meta.dirname, '..'), read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
const box = mkdtempSync(join(tmpdir(), 'sh-desktop-'));
afterAll(() => rmSync(box, {recursive: true, force: true}));
const at = (name: string, text = 'x'): string => {
    writeFileSync(join(box, name), text);
    return join(box, name);
};

describe('files', () => {
    it('takes from a start what is a house, however the system writes it', () => {
        const a = at('Haus am See.sourhouse'), b = at('alt.SH3D');
        at('x.txt');
        expect(filesOf(['--flag=1', 'Haus am See.sourhouse', pathToFileURL(b).href, 'x.txt', 'fehlt.sourhouse', 'file://%', box], box)).toEqual([a, b]);
        const models = at('Regale.sourmodel');
        expect(filesOf(['Regale.sourmodel'], box)).toEqual([models]);
        expect(withEnding('/a/Haus')).toEqual({path: '/a/Haus.sourhouse', added: true});
        expect(withEnding('/a/Haus.SourHouse')).toEqual({path: '/a/Haus.SourHouse', added: false});
    });
    it('reads and writes only what somebody has chosen, and writes only houses', async () => {
        const folder = join(box, 'f1'), a = at('a.sourhouse', 'alt'), old = at('b.sh3d');
        mkdirSync(folder);
        const f = new Files(folder), {id} = f.grant(a);
        expect(f.grant(a).id).toBe(id);
        await f.write(id, new TextEncoder().encode('neu'));
        expect(readFileSync(a, 'utf8')).toBe('neu');
        await expect(f.read(a)).rejects.toThrow('nobody');
        await expect(f.write(f.grant(old).id, new Uint8Array(1))).rejects.toThrow('only houses');
        await expect(f.write(f.grant(at('m.sourmodel')).id, new Uint8Array(1))).rejects.toThrow('only houses');
        await expect(f.write(id, 'text')).rejects.toThrow('nothing to write');
        // after a restart the number still means the file
        expect(new TextDecoder().decode((await new Files(folder).read(id)).bytes)).toBe('neu');
        expect(readdirSync(box).filter(n => n.endsWith('.new'))).toEqual([]);
    });
    it('writes through a link, and where nothing new may be made', async () => {
        const f = new Files(join(box, 'f2')), dir = join(box, 'zu'), link = join(box, 'link.sourhouse');
        mkdirSync(dir);
        const inside = join(dir, 'c.sourhouse');
        writeFileSync(inside, 'alt');
        symlinkSync(inside, link);
        await f.write(f.grant(link).id, new TextEncoder().encode('eins'));
        expect(readFileSync(inside, 'utf8')).toBe('eins');
        expect(readFileSync(link, 'utf8')).toBe('eins');
        chmodSync(dir, 0o555);
        await f.write(f.grant(inside).id, new TextEncoder().encode('zwei'));
        chmodSync(dir, 0o755);
        expect(readFileSync(inside, 'utf8')).toBe('zwei');
    });
    it('lists the recent ones, the newest first, each once, and none that is gone', () => {
        const f = new Files(join(box, 'f3')), [a, b, c] = ['r1', 'r2', 'r3'].map(n => at(`${n}.sourhouse`)) as [string, string, string];
        for (const x of [a, b, c, a]) f.used(x);
        // a package of models is installed, not gone on with
        f.used(at('r4.sourmodel'));
        rmSync(c);
        expect(f.recent).toEqual([a, b]);
        writeFileSync(join(box, 'files.json'), '{"known":{"x":"../../etc/passwd"},"recent":[7]}');
        expect(() => new Files(box).path('x')).toThrow();
        expect(new Files(box).recent).toEqual([]);
    });
});

it('puts a window that would be on no screen onto one', () => {
    const areas = [{x: 0, y: 0, width: 1920, height: 1040}];
    expect(placed(undefined, areas)).toEqual({bounds: {width: 1440, height: 940}, maximized: false, full: false});
    expect(placed({x: 100, y: 50, width: 900, height: 700, maximized: true}, areas)).toEqual({bounds: {x: 100, y: 50, width: 900, height: 700}, maximized: true, full: false});
    expect(placed({x: 2500, y: 50, width: 900, height: 700}, areas).bounds).toEqual({width: 900, height: 700});
    expect(placed({x: 'a', width: -5, height: Number.NaN}, areas).bounds).toEqual({width: 720, height: 940});
});

describe('the assistant and the own server', () => {
    const base = (typed: string): string => serverAddress(typed).base ?? serverAddress(typed).why;
    it('knows an address, and which may go without encryption', () => {
        expect(['house.example.org', ' https://example.org/haus/index.html ', 'http://192.168.1.5:5274', 'http://pi:5274', 'http://pi.lan', 'http://[fd00::1]:80'].map(base)).toEqual([
            'https://house.example.org/', 'https://example.org/haus/', 'http://192.168.1.5:5274/', 'http://pi:5274/', 'http://pi.lan/', 'http://[fd00::1]/']);
        expect(['', 'file:///etc', 'https://a:b@example.org', 'http://example.org', 'http://8.8.8.8', 'http://172.32.0.1', 'http://lan.example.org'].map(base)).toEqual(['address', 'address', 'address', 'http', 'http', 'http', 'http']);
    });
    const page = (path: string, o: RequestInit = {}): Request => new Request(`http://app/api${path}`, o);
    it('puts the key in, passes nothing else on, and gives the key to nobody', async () => {
        const toModel = vi.fn(() => Promise.resolve(new Response('data', {headers: {'content-type': 'text/event-stream', 'set-cookie': 'a=b', 'request-id': 'r'}})));
        const api = makeApi({keys: {there: true, ends: 'wxyz', read: () => Promise.resolve('the-key'), store: () => Promise.resolve(false)}, server: '', model: 'https://model', toModel, toServer: null});
        const r = await api(page('/v1/messages?beta=true', {method: 'POST', body: '{}', headers: {'anthropic-version': '1', 'x-api-key': 'mine', 'x-other': 'y'}}));
        expect(await r.text()).toBe('data');
        expect(Object.fromEntries(r.headers)).toMatchObject({'request-id': 'r', 'x-sourhouse-from': 'anthropic'});
        expect(r.headers.get('set-cookie')).toBeNull();
        const [url, sent] = toModel.mock.calls[0] as unknown as [string, {headers: Record<string, string>}];
        expect(url).toBe('https://model/v1/messages?beta=true');
        expect(sent.headers['x-api-key']).toBe('the-key');
        expect(Object.keys(sent.headers)).not.toContain('x-other');
        expect(await (await api(page('/status'))).text()).not.toContain('the-key');
        expect((await api(page('/v1/messages?x=https://elsewhere', {method: 'POST'}))).status).toBe(404);
        expect((await api(page('/key', {method: 'PUT', body: '{"key":"short"}'}))).status).toBe(400);
    });
    it('passes on what the server knows, without its cookie', async () => {
        const toServer = vi.fn(() => Promise.resolve(new Response('[]', {headers: {'set-cookie': 'sourhouse=1', 'x-rev': '3'}})));
        const api = makeApi({keys: {}, server: 'https://example.org/haus/', toServer});
        const r = await api(page('/projects?x=1', {headers: {'x-sourhouse': '1', 'x-other': 'y'}}));
        const [url, sent] = toServer.mock.calls[0] as unknown as [string, {headers: Record<string, string>}];
        expect(url).toBe('https://example.org/haus/api/projects?x=1');
        expect(sent.headers).toEqual({origin: 'https://example.org', 'x-sourhouse': '1'});
        expect(r.headers.get('set-cookie')).toBeNull();
        expect(r.headers.get('x-rev')).toBe('3');
        expect((await api(page('/admin'))).status).toBe(404);
        // the add-on sets are read, and nothing else is done with them
        expect((await api(page('/sets'))).status).toBe(200);
        expect((await api(page('/sets', {method: 'PUT', body: '{}'}))).status).toBe(404);
        expect((await api(page('/sets/x'))).status).toBe(404);
        // the limit of what the key may cost there
        expect((await api(page('/limit', {method: 'PUT', body: '{"month":5}'}))).status).toBe(200);
        // installed models are passed on, with what they replace
        expect((await api(page('/models/shelf', {method: 'PUT', body: '{}', headers: {'x-replaces': 'abc'}}))).status).toBe(200);
        expect((toServer.mock.calls.at(-1) as unknown as [string, {headers: Record<string, string>}])[1].headers['x-replaces']).toBe('abc');
        toServer.mockRejectedValueOnce(new Error('gone'));
        expect((await api(page('/projects'))).status).toBe(502);
    });
    it('forgets no question the server answers', async () => {
        const api = makeApi({keys: {}, server: 'https://example.org/', toServer: () => Promise.resolve(new Response('{}'))});
        const known = [...read('server/server.mjs').matchAll(/what === '(GET|PUT|POST|DELETE) (\/[^']+)'/g)].map(m => [m[1]!, m[2]!] as const);
        expect(known.length).toBeGreaterThan(5);
        // signing in happens in a window of its own, and whether the server lives is not the page's question
        for (const [method, path] of known) if (!['/health', '/login', '/callback'].includes(path)) expect([path, (await api(page(path, {method, ...(method === 'GET' ? {} : {body: '{}'})}))).status]).toEqual([path, 200]);
    });
    it('keeps the key locked, plain or not at all, as decided', async () => {
        const folder = join(box, 'keys'), file = join(folder, 'assistant-key.json'), key = 'sk-ant-0123456789-0123456789-wxyz';
        mkdirSync(folder);
        let ready = true, answer = 'no';
        const make = () => makeKeys({folder, ask: () => Promise.resolve(answer), safe: {ready: () => Promise.resolve(ready), lock: (x: string) => Promise.resolve(Buffer.from(x).map(b => b ^ 1)), open: (b: Buffer) => Promise.resolve(Buffer.from(b.map(x => x ^ 1)).toString())}});
        await make().store(key);
        expect(readFileSync(file, 'utf8')).not.toContain('sk-ant');
        expect([make().there, make().ends, await make().read()]).toEqual([true, 'wxyz', key]);
        ready = false;
        expect(await make().store('another')).toBe(false);
        expect(await make().read()).toBe(key);
        answer = 'session';
        const k = make();
        await k.store(key);
        expect([await k.read(), existsSync(file), make().there]).toEqual([key, false, false]);
        answer = 'plain';
        await k.store(key);
        expect(await make().read()).toBe(key);
        await k.drop();
        expect([k.there, existsSync(file)]).toEqual([false, false]);
    });
});

describe('newer versions', () => {
    it('are counted as docs/releasing.md does, and trial ones are for who has one', () => {
        const list = ['1.0.0-dev.2', '1.0.0-dev.10', '1.0.0-beta.0', '1.0.0-rc.0', '1.0.0', '1.1.0-dev.0'];
        expect(list.toReversed().toSorted(compare)).toEqual(list);
        const out = [{tag_name: 'v1.0.0'}, {tag_name: 'v1.1.0-dev.0', prerelease: true}, {tag_name: 'v9.0.0', draft: true}, {tag_name: 'nightly'}];
        expect(newest(out, '0.9.0')).toBe('1.0.0');
        expect(newest(out, '1.0.0')).toBeNull();
        expect(newest(out, '1.0.0-rc.1')).toBe('1.1.0-dev.0');
        expect(newest([], '1.0.0')).toBeNull();
    });
    it('are asked for at the repository and nowhere else', async () => {
        const fetch = vi.fn(() => Promise.resolve(Response.json([{tag_name: 'v2.0.0'}])));
        expect(await look('https://github.com/a/b', '1.0.0', fetch)).toEqual({version: '2.0.0', page: 'https://github.com/a/b/releases/tag/v2.0.0'});
        expect((fetch.mock.calls[0] as unknown as [string])[0]).toBe('https://api.github.com/repos/a/b/releases?per_page=30');
    });
});

describe('the menu', () => {
    it('names no action twice', () => {
        const named = Object.values(ORDER).flat().filter(e => typeof e === 'string' && e !== 'recent');
        expect(new Set(named).size).toBe(named.length);
    });
    it('shows every action once, also one nobody has put anywhere, and no line too many', () => {
        const act = (id: string, group: Action['group']): [string, Action] => [id, {id, label: 'ui.theme', group, run: () => {}}];
        const all = new Map([act('file.new', 'file'), act('file.export.glb', 'file'), act('file.surprise', 'file'), act('tool.wall', 'tool'), act('edit.copy', 'edit'), act('help.about', 'help')]);
        const menus = menusOf(all), ids = Object.values(menus).flat().flatMap(x => (x === null || 'recent' in x ? [] : 'items' in x ? x.items.map(i => (i as {id: string}).id) : [x.id]));
        expect(ids.toSorted()).toEqual([...all.keys()].filter(k => k !== 'help.about').toSorted());
        for (const lines of Object.values(menus)) {
            expect(lines[0]).not.toBeNull();
            expect(lines.at(-1)).not.toBeNull();
            expect(lines.some((x, i) => x === null && lines[i + 1] === null)).toBe(false);
        }
    });
    it('writes keys as Electron does, and leaves macOS what is its own', () => {
        expect(['Ctrl+Shift+Z|Ctrl+Y', 'W', 'Delete', 'Ctrl+W', 'F1', '?', undefined].map(k => accelerator(k, false))).toEqual(['CommandOrControl+Shift+Z', 'W', 'Delete', 'CommandOrControl+W', 'F1', undefined, undefined]);
        expect(['Ctrl+S', 'W', 'Delete', 'Ctrl+H', 'F1'].map(k => accelerator(k, true))).toEqual(['CommandOrControl+S', undefined, undefined, undefined, 'F1']);
    });
    it('believes the page nothing but names and labels', () => {
        const menus = checkedMenus({file: [{id: 'file.new', label: 'a\u0000b&c', role: 'quit', click: 'x'}, {id: '../x', label: 'y'}, 7, null, {label: 'Z', items: [{id: 'a.b', label: 'c', items: [{label: 'zu tief', items: []}]}]}], app: [{id: 'x', label: 'x'}]});
        expect(menus.file[0]).toEqual({id: 'file.new', label: 'a b&c', keys: '', enabled: true});
        expect(menus.app).toBeUndefined();
        expect(JSON.stringify(menus)).not.toContain('role');
        const on = new Proxy({}, {get: () => () => undefined}), draw = (mac: boolean): {label?: string; role?: string}[] => template({menus, t: say('de'), mac, recent: [], software: false, on});
        expect(draw(false)[0]!.label).toBe('Datei');
        expect(draw(true)[0]!.label).toBe('SourHouse3D');
        expect(() => checkedMenus('nonsense')).not.toThrow();
    });
});

it('every sentence of the application is there in both languages', () => {
    for (const k of KEYS) for (const l of ['de', 'en']) expect(say(l)(k).length, k).toBeGreaterThan(0);
    const used = [...`${read('desktop/main/index.mjs')}${read('desktop/main/menu.mjs')}`.matchAll(/[^\w.]t\('([\w.]+)'/g)].map(m => m[1]!);
    expect(used.filter(k => !KEYS.includes(k))).toEqual([]);
});
it('the page is served by name, with a policy that knows no other address', async () => {
    const folder = join(box, 'page');
    mkdirSync(join(folder, 'assets'), {recursive: true});
    writeFileSync(join(folder, 'index.html'), 'hallo');
    writeFileSync(join(folder, 'assets/pdf.mjs'), '1');
    const pages = makePages(folder);
    expect(await (await pages('/')).text()).toBe('hallo');
    expect((await pages('/assets/pdf.mjs')).headers.get('content-type')).toContain('text/javascript');
    for (const p of ['/../a.sourhouse', '/%2e%2e/a.sourhouse', '/%', '/assets']) expect((await pages(p)).status, p).toBe(404);
    expect(POLICY).not.toMatch(/https?:|\*|unsafe-eval'(?<!wasm-unsafe-eval')/);
});

describe('packing', () => {
    it('makes all pictures from one', () => {
        const it = readPng(readFileSync(join(ROOT, 'desktop/build/icon.png')));
        expect(it.size).toBe(1024);
        const small = draw([() => [255, 0, 0, 255], (x: number) => (x < 0.5 ? [0, 0, 255, 255] : null)], 16), again = png(small, 16);
        expect([...small.subarray(0, 4), ...small.subarray(60, 64)]).toEqual([0, 0, 255, 255, 255, 0, 0, 255]);
        expect(ico([[16, again], [256, again]]).readUInt16LE(4)).toBe(2);
        expect(icns([16, 32, 64, 128, 256, 512, 1024].map(s => [s, again])).toString('latin1', 0, 4)).toBe('icns');
        expect(() => readPng(again)).toThrow('1024');
    });
    it('gives the program on a Mac a UUID of its own, the same for the same build', () => {
        const b = Buffer.alloc(80);
        b.writeUInt32LE(0xfeedfacf);
        b.writeInt32LE(0x0100000c, 4);
        b.writeUInt32LE(1, 16);
        b.writeUInt32LE(0x1b, 32);
        b.writeUInt32LE(24, 36);
        const c = Buffer.from(b);
        expect(rewriteUuids(b, 'a').changed).toBe(true);
        expect(rewriteUuids(b, 'a').changed).toBe(false);
        rewriteUuids(c, 'b');
        expect(readUuids(b)).not.toEqual(readUuids(c));
        expect(b.subarray(0, 40)).toEqual(c.subarray(0, 40));
    });
    it.each(['README.md', 'README.de.md'])('names its files as %s tells people', file => {
        const names = Object.values(desktopFiles('<version>')).flat(), readme = read(file);
        for (const n of names) expect(readme, n).toContain(`\`${n}\``);
        for (const m of readme.matchAll(/`(\S+\.(?:exe|dmg|zip|deb|AppImage|mcpb))`/g)) expect(names).toContain(m[1]!.replace(/^.*\//, ''));
    });
    it('is not in the npm package and not in the image, and nothing is published from here', () => {
        const pkg = JSON.parse(read('package.json')) as {files: string[]; dependencies?: object; devDependencies: object};
        expect(pkg.files.some(f => f.includes('desktop'))).toBe(false);
        expect(JSON.stringify([pkg.dependencies, pkg.devDependencies])).not.toContain('electron');
        expect(read('.dockerignore')).not.toMatch(/^!.*desktop/m);
        expect(read('desktop/scripts/pack.mjs')).toContain("'--publish', 'never'");
        const desk = JSON.parse(read('desktop/package.json')) as {devDependencies: Record<string, string>; dependencies?: object};
        expect(desk.dependencies).toBeUndefined();
        expect(Object.values(desk.devDependencies).every(v => /^\d/.test(v))).toBe(true);
    });
});

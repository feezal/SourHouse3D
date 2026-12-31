// The door for a person's own AI program (desktop/main/mcp.mjs) and the go-between for programs that only start commands (desktop/mcp), with a stand-in for
// the page. What is behind the door: mcp.test.ts; all of it together in the real application: desktop/test/mcp.e2e.ts.
import {spawn, type ChildProcess} from 'node:child_process';
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer, request, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {unzipSync} from 'fflate';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {LARGEST, LONGEST, makeMcp, PATH, PORTS} from '../desktop/main/mcp.mjs';
import {makeMcpb} from '../desktop/scripts/mcpb.mjs';
import {SETUPS} from '../src/desktop/mcp-setups.ts';
import '../src/desktop/mcp-strings.ts';
import {setLanguage, t} from '../src/i18n/index.ts';
import {LARGEST_REQUEST, LONGEST_ANSWER, MCP_PATH, type McpRequest, type McpState} from '../src/mcp/contract.ts';

const over: (() => unknown)[] = [];
afterEach(async () => { for (const f of over.splice(0).toReversed()) await f(); });
const folder = (): string => {
    const f = mkdtempSync(join(tmpdir(), 'sh-door-'));
    over.push(() => rmSync(f, {recursive: true, force: true}));
    return f;
};
/** ports nobody has just now */
const free = async (n: number): Promise<number[]> => {
    const those: Server[] = [];
    for (let i = 0; i < n; i++) those.push(await new Promise(go => { const s: Server = createServer().listen(0, '127.0.0.1', () => go(s)); }));
    const ports = those.map(s => (s.address() as AddressInfo).port);
    await Promise.all(those.map(s => new Promise(go => { s.close(go); })));
    return ports;
};
type Answer = (r: McpRequest, back: (status: number, body: string, headers?: Record<string, string>) => void) => void;
const echo: Answer = (r, back) => {
    const q = JSON.parse(r.body) as {id?: number; method: string};
    back(200, JSON.stringify({jsonrpc: '2.0', id: q.id, result: {method: q.method, program: r.program}}), {'content-type': 'application/json'});
};
async function door(o: {in?: string; answer?: Answer; up?: boolean; closed?: () => string; longest?: number; patience?: number; ports?: number[]} = {}) {
    const seen: McpRequest[] = [], gone: string[] = [], busy: boolean[] = [], at = o.in ?? folder();
    const mcp = makeMcp({
        folder: at, ports: o.ports ?? await free(2), longest: o.longest ?? 5000, patience: o.patience ?? 5000, closed: o.closed ?? (() => ''), busy: (x: boolean) => busy.push(x), gone: (id: string) => gone.push(id),
        toPage: (r: McpRequest) => {
            seen.push(r);
            (o.answer ?? echo)(r, (status, body, headers = {}) => mcp.answer({id: r.id, status, headers, body}));
        },
    });
    over.push(() => mcp.stop());
    await mcp.start();
    if (o.up !== false) mcp.pageIsUp();
    return {mcp, seen, gone, busy, folder: at};
}
const opened = async (o: Parameters<typeof door>[0] = {}) => {
    const d = await door(o), {port} = await d.mcp.ask('on', true) as McpState, {key} = await d.mcp.ask('add', {name: 'Mein Programm', may: 'change', set: 'full'}) as unknown as {key: string};
    return {...d, port, key};
};
interface Said { id: unknown; error: {message: string}; result: {isError: boolean; content: {text: string}[]; program: object} }
/** `fetch` does not let one choose the host */
const knock = (port: number, headers: Record<string, string>, body = '{"jsonrpc":"2.0","id":1,"method":"ping"}', o: {method?: string; path?: string} = {}) => new Promise<{status: number; headers: Record<string, unknown>; json: () => Said}>((go, no) => {
    const r = request({host: '127.0.0.1', port, method: o.method ?? 'POST', path: o.path ?? '/mcp', headers, agent: false}, res => {
        let text = '';
        res.on('data', d => { text += String(d); });
        res.on('end', () => go({status: res.statusCode!, headers: res.headers, json: () => JSON.parse(text) as Said}));
    });
    r.on('error', no);
    r.end(body);
});
const call = '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"change_house"}}';

it('both sides mean the same', () => {
    expect([PATH, LARGEST, LONGEST]).toEqual([MCP_PATH, LARGEST_REQUEST, LONGEST_ANSWER]);
    // below those a system gives away by itself
    expect(Math.max(...PORTS)).toBeLessThan(32_768);
});

describe('the door', () => {
    it('is closed until somebody opens it, and closed again when it is switched off', async () => {
        const {mcp, folder: at} = await door();
        expect(mcp.state).toMatchObject({on: false, port: 0, error: '', programs: []});
        expect(readdirSync(at)).toEqual([]);
        const {port} = await mcp.ask('on', true) as McpState;
        expect((await knock(port, {})).status).toBe(401);
        expect(await mcp.ask('on', false)).toMatchObject({on: false, port: 0});
        await expect(knock(port, {})).rejects.toThrow('ECONNREFUSED');
    });
    it('lets in who has a key, and tells the page who it is but not the key', async () => {
        const {port, key, seen, mcp, busy, folder: at} = await opened();
        expect(key).toMatch(/^sh3d_[\w-]{43}$/);
        const r = await knock(port, {authorization: `Bearer ${key}`, 'content-type': 'application/json', cookie: 'a=b', 'mcp-protocol-version': '2025-06-18', 'x-other': 'y'});
        expect([r.status, r.headers['content-type'], r.headers['access-control-allow-origin']]).toEqual([200, 'application/json', undefined]);
        expect(r.json().result.program).toEqual({id: mcp.state.programs[0]!.id, name: 'Mein Programm', may: 'change', set: 'full'});
        expect(seen[0]!.headers).toEqual({'content-type': 'application/json', 'mcp-protocol-version': '2025-06-18'});
        expect(JSON.stringify(seen)).not.toContain(key);
        expect(mcp.state.programs[0]!.last).toBeGreaterThan(Date.now() - 10_000);
        expect(busy).toEqual([true, false]);
        expect(readFileSync(join(at, 'mcp.json'), 'utf8')).not.toContain(key.slice(5));
        expect(JSON.stringify(mcp.state)).not.toContain('sum');
    });
    it('sends everybody else away: no key, another one, a web page, a name bent to this computer', async () => {
        const said = vi.spyOn(console, 'error').mockImplementation(() => {});
        const {port, key, seen, mcp} = await opened(), good = {authorization: `Bearer ${key}`};
        const status = async (h: Record<string, string>, o?: {method?: string; path?: string}) => (await knock(port, h, undefined, o)).status;
        expect(await status({})).toBe(401);
        for (const a of ['', 'Bearer', 'Bearer x', `Bearer ${key}x`, `Basic ${key}`, `Bearer ${'x'.repeat(5000)}`, mcp.state.programs[0]!.id]) expect(await status({authorization: a}), a.slice(0, 20)).toBe(401);
        for (const origin of ['https://example.org', 'http://localhost:1', 'null', 'http://127.0.0.1', `https://127.0.0.1:${port}`, 'sourhouse://app', `http://127.0.0.1:${port}.example.org`]) expect(await status({...good, origin}), origin).toBe(403);
        expect(await status({...good, origin: `http://127.0.0.1:${port}`})).toBe(200);
        for (const host of ['example.org', `example.org:${port}`, '127.0.0.1', '127.0.0.1:1', `127.0.0.1.example.org:${port}`, `[::1]:${port}`]) expect(await status({...good, host}), host).toBe(403);
        expect(await status({...good, host: `localhost:${port}`})).toBe(200);
        expect(await status(good, {path: '/'})).toBe(404);
        expect(await status(good, {path: '/mcp/x'})).toBe(404);
        for (const method of ['GET', 'DELETE', 'PUT', 'OPTIONS']) expect(await status(good, {method}), method).toBe(405);
        expect(await status({origin: 'https://example.org'}, {method: 'OPTIONS'})).toBe(403);
        expect(seen).toHaveLength(2);
        expect(said).not.toHaveBeenCalled();
        said.mockRestore();
    });
    it('takes nothing too large, announced or not, and not too many at the same time', async () => {
        const {port, key, seen} = await opened({answer: () => {}, longest: 600}), h = {authorization: `Bearer ${key}`}, large = 'x'.repeat(LARGEST + 1);
        // the connection may be closed before all of it was sent
        const status = (o: Record<string, string>) => knock(port, {...h, ...o}, large).then(r => r.status, () => 413);
        expect(await status({'content-length': String(large.length)})).toBe(413);
        expect(await status({'transfer-encoding': 'chunked'})).toBe(413);
        expect(seen).toHaveLength(0);
        const all = await Promise.all(Array.from({length: 12}, () => knock(port, h).then(r => r.status)));
        expect(all.toSorted()).toEqual([...Array<number>(4).fill(429), ...Array<number>(8).fill(504)]);
        // and afterwards there is room again
        expect((await knock(port, h)).status).toBe(504);
    });
    it('says what is the matter when the page cannot answer: to a tool as its answer, to everything else as a fault', async () => {
        const slow = await opened({answer: () => {}, longest: 200}), h = {authorization: `Bearer ${slow.key}`};
        const r = await knock(slow.port, h, call);
        expect([r.status, r.json().id, r.json().result.isError]).toEqual([200, 7, true]);
        expect(r.json().result.content[0]!.text).toContain('did not answer in time');
        expect(slow.gone).toHaveLength(1);
        expect((await knock(slow.port, h)).json()).toMatchObject({id: 1, error: {code: -32000}});

        const loading = await opened({up: false, patience: 300}), g = {authorization: `Bearer ${loading.key}`};
        expect((await knock(loading.port, g)).status).toBe(503);
        // it comes in time: nobody notices
        const soon = knock(loading.port, g);
        setTimeout(() => loading.mcp.pageIsUp(), 100);
        expect((await soon).status).toBe(200);

        const shut = await opened({closed: () => 'about to be closed'});
        expect((await knock(shut.port, {authorization: `Bearer ${shut.key}`}, call)).json().result.content[0]!.text).toBe('about to be closed');
        expect(shut.seen).toHaveLength(0);
    });
    it('gives up at once when the page is loaded anew, when somebody hangs up, when the program is removed', async () => {
        const {mcp, port, key, seen, gone} = await opened({answer: () => {}}), h = {authorization: `Bearer ${key}`};
        const begun = (n: number) => expect.poll(() => seen.length).toBe(n);
        let r = knock(port, h, call);
        await begun(1);
        mcp.pageIsGone();
        expect((await r).json().result.content[0]!.text).toContain('anew');
        mcp.pageIsUp();
        const left = request({host: '127.0.0.1', port, method: 'POST', path: '/mcp', headers: h, agent: false});
        left.on('error', () => {});
        left.end(call);
        await begun(2);
        left.destroy();
        await expect.poll(() => gone.length).toBe(2);
        r = knock(port, h, call);
        await begun(3);
        await mcp.ask('remove', mcp.state.programs[0]!.id);
        expect((await r).json().result.isError).toBe(true);
        expect((await knock(port, h)).status).toBe(401);
        expect(gone).toEqual(seen.map(x => x.id));
        // an answer that comes too late, or that nobody has asked for
        expect(() => mcp.answer({id: seen[0]!.id, status: 200, headers: {}, body: ''})).not.toThrow();
        expect(() => mcp.answer(null)).not.toThrow();
    });
    it('keeps address, programs and what each may over a restart; what is in the file is checked', async () => {
        const at = folder(), ports = await free(2), a = await opened({in: at, ports}), id = a.mcp.state.programs[0]!.id;
        await a.mcp.ask('change', {id, may: 'read', set: 'short', name: 'Um\u0000 benannt\n', sum: 'x', last: 5});
        a.mcp.stop();
        const b = await door({in: at, ports: ports.toReversed()});
        expect(b.mcp.state).toMatchObject({on: true, port: a.port, programs: [{id, name: 'Um benannt', may: 'read', set: 'short'}]});
        expect((await knock(a.port, {authorization: `Bearer ${a.key}`})).json().result.program).toMatchObject({may: 'read', set: 'short'});
        b.mcp.stop();
        writeFileSync(join(at, 'mcp.json'), JSON.stringify({on: 'yes', port: 80, programs: [7, {id: 'x'}, {id: 'y', sum: 'a'.repeat(64), may: 'everything', name: 5}]}));
        expect((await door({in: at})).mcp.state).toMatchObject({on: false, port: 0, programs: [{id: 'y', name: 'MCP', may: 'read', set: 'full', last: 0}]});
    });
    it('takes the next address as long as no program knows the first one, and later only when the person says so', async () => {
        const ports = await free(2), other = createServer();
        await new Promise<void>(go => { other.listen(ports[0], '127.0.0.1', go); });
        over.push(() => other.close());
        const first = await door({ports});
        expect(await first.mcp.ask('on', true)).toMatchObject({port: ports[1]});
        first.mcp.stop();
        const at = folder();
        writeFileSync(join(at, 'mcp.json'), JSON.stringify({on: true, port: ports[0], programs: [{id: 'a', sum: 'a'.repeat(64), name: 'A'}]}));
        const {mcp} = await door({in: at, ports});
        expect(mcp.state).toMatchObject({on: true, port: 0, error: 'taken'});
        expect(await mcp.ask('port')).toMatchObject({port: ports[1], error: ''});
        expect(JSON.parse(readFileSync(join(at, 'mcp.json'), 'utf8'))).toMatchObject({port: ports[1]});
    });
    it('answers the page nothing it does not know', async () => {
        const {mcp} = await door();
        await expect(mcp.ask('key', 'x')).rejects.toThrow('nobody');
        for (const x of [undefined, null, 7, {name: {}, may: 'all', set: 1}]) await mcp.ask('add', x);
        expect((mcp.state as McpState).programs.map(p => [p.name, p.may, p.set])).toEqual(Array(4).fill(['MCP', 'read', 'full']));
    });
});

describe('the go-between', () => {
    const PROGRAM = join(import.meta.dirname, '../desktop/mcp/sourhouse3d-mcp.mjs');
    const start = (env: Record<string, string>) => {
        const p: ChildProcess = spawn(process.execPath, [PROGRAM], {env: {PATH: process.env['PATH'] ?? '', ...env}, stdio: 'pipe'}), lines: Record<string, unknown>[] = [];
        let rest = '', said = '';
        p.stdout!.on('data', d => {
            const all = (rest + String(d)).split('\n');
            rest = all.pop()!;
            lines.push(...all.map(l => JSON.parse(l) as Record<string, unknown>));
        });
        p.stderr!.on('data', d => { said += String(d); });
        over.push(() => p.kill());
        const say = (q: object): void => void p.stdin!.write(`${JSON.stringify({jsonrpc: '2.0', ...q})}\n`);
        return {p, lines, say, said: () => said, ask: async (q: {id: number | string; method: string; params?: object}) => {
            say(q);
            await vi.waitFor(() => expect(lines.some(l => l['id'] === q.id)).toBe(true), {timeout: 8000, interval: 20});
            return lines.find(l => l['id'] === q.id)!;
        }};
    };
    const speaks: Answer = (r, back) => {
        const q = JSON.parse(r.body) as {id?: number; method: string; params?: {name?: string}}, json = {'content-type': 'application/json'};
        if (q.id === undefined) return back(202, '');
        const result = q.method === 'initialize' ? {protocolVersion: '2025-06-18', capabilities: {tools: {}}, serverInfo: {name: 'sourhouse3d', version: '9'}} : q.method === 'tools/list' ? {tools: [{name: 'look'}]} : {content: [{type: 'text', text: q.params?.name ?? ''}]};
        const text = JSON.stringify({jsonrpc: '2.0', id: q.id, result});
        if (q.method === 'tools/list') back(200, `event: message\ndata: ${text}\n\n`, {'content-type': 'text/event-stream'});
        else back(200, text, json);
    };
    it('passes on line by line, finds the address by itself, and says what kind of question it is', async () => {
        const d = await opened({answer: speaks}), g = start({SOURHOUSE_KEY: ` ${d.key}\n`, SOURHOUSE_FOLDER: d.folder});
        expect(await g.ask({id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18'}})).toMatchObject({result: {serverInfo: {version: '9'}, capabilities: {tools: {listChanged: true}}}});
        g.say({method: 'notifications/initialized'});
        expect(await g.ask({id: 2, method: 'tools/list'})).toMatchObject({result: {tools: [{name: 'look'}]}});
        expect(await g.ask({id: 'drei', method: 'tools/call', params: {name: 'Möbel'}})).toMatchObject({result: {content: [{text: 'Möbel'}]}});
        expect(d.seen.at(-1)!.headers).toMatchObject({'mcp-protocol-version': '2025-06-18', 'mcp-method': 'tools/call', 'mcp-name': `=?base64?${Buffer.from('Möbel').toString('base64')}?=`});
        // the present protocol says its version with every question
        await g.ask({id: 4, method: 'tools/list', params: {_meta: {'io.modelcontextprotocol/protocolVersion': '2026-07-28'}}});
        expect(d.seen.at(-1)!.headers['mcp-protocol-version']).toBe('2026-07-28');
        expect(g.lines).toHaveLength(4);
        g.p.stdin!.write('nonsense\n');
        await expect.poll(() => g.lines.at(-1)).toMatchObject({error: {code: -32700}});
        // nothing of the key, wherever it writes
        for (const f of readdirSync(d.folder)) expect(readFileSync(join(d.folder, f), 'utf8')).not.toContain(d.key);
        expect(g.said()).toBe('');
        const end = new Promise(go => { g.p.once('exit', go); });
        g.p.stdin!.end();
        expect(await end).toBe(0);
    });
    it('stays usable when SourHouse3D is opened later: it knows the tools from last time, and says when it is there', async () => {
        const d = await opened({answer: speaks}), env = {SOURHOUSE_KEY: d.key, SOURHOUSE_FOLDER: d.folder}, before = start(env);
        await before.ask({id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18'}});
        await before.ask({id: 2, method: 'tools/list'});
        d.mcp.stop();
        const g = start(env);
        expect(await g.ask({id: 1, method: 'initialize', params: {protocolVersion: '2025-03-26'}})).toMatchObject({result: {protocolVersion: '2025-03-26', serverInfo: {version: '9'}}});
        expect(await g.ask({id: 2, method: 'tools/list'})).toMatchObject({result: {tools: [{name: 'look'}]}});
        const r = await g.ask({id: 3, method: 'tools/call', params: {name: 'look'}});
        expect(r).toMatchObject({result: {isError: true}});
        expect(JSON.stringify(r)).toContain('not open');
        await d.mcp.start();
        await vi.waitFor(() => expect(g.lines.at(-1)).toMatchObject({method: 'notifications/tools/list_changed'}), {timeout: 9000, interval: 50});
        expect(await g.ask({id: 4, method: 'tools/call', params: {name: 'look'}})).toMatchObject({result: {content: [{text: 'look'}]}});
        // the very first time there is nothing to remember
        const fresh = start({SOURHOUSE_KEY: 'sh3d_x', SOURHOUSE_FOLDER: folder(), SOURHOUSE_ADDRESS: `http://127.0.0.1:${(await free(1))[0]}/mcp`});
        expect(await fresh.ask({id: 1, method: 'server/discover'})).toMatchObject({error: {code: -32601}});
        expect(await fresh.ask({id: 2, method: 'initialize'})).toMatchObject({result: {serverInfo: {name: 'SourHouse3D'}}});
        expect(await fresh.ask({id: 3, method: 'tools/list'})).toMatchObject({result: {tools: []}});
    });
    it('says that the key is wrong or missing, and stops what is no longer wanted', async () => {
        const d = await opened({answer: () => {}}), wrong = start({SOURHOUSE_KEY: 'sh3d_wrong', SOURHOUSE_FOLDER: d.folder});
        expect(JSON.stringify(await wrong.ask({id: 1, method: 'tools/call', params: {name: 'look'}}))).toContain('does not know this key');
        expect(await wrong.ask({id: 2, method: 'tools/list'})).toMatchObject({error: {code: -32000}});
        const none = start({SOURHOUSE_FOLDER: d.folder});
        expect(JSON.stringify(await none.ask({id: 1, method: 'initialize'}))).toContain('The key is missing');
        const g = start({SOURHOUSE_KEY: d.key, SOURHOUSE_FOLDER: d.folder});
        g.say({id: 5, method: 'tools/call', params: {name: 'look'}});
        await expect.poll(() => d.seen.length).toBe(1);
        g.say({method: 'notifications/cancelled', params: {requestId: 5}});
        await expect.poll(() => d.gone.length).toBe(1);
        expect(g.lines).toEqual([]);
    });
});

describe('setting it up', () => {
    it('the package holds all it names, in both languages, and asks for the key', () => {
        const file = makeMcpb(folder()), {version} = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as {version: string};
        expect(file).toContain(`SourHouse3D-${version}.mcpb`);
        const zip = unzipSync(new Uint8Array(readFileSync(file))), text = (f: string) => new TextDecoder().decode(zip[f]), m = JSON.parse(text('manifest.json')) as {version: string; icon: string; server: {entry_point: string; mcp_config: {env: Record<string, string>}}; user_config: {key: {sensitive: boolean}}};
        expect(Object.keys(zip).toSorted()).toEqual(['LICENSE', 'icon.png', 'manifest.json', 'mcpb-resources/de.json', 'sourhouse3d-mcp.mjs']);
        expect([zip[m.server.entry_point] !== undefined, zip[m.icon] !== undefined, m.version, m.user_config.key.sensitive]).toEqual([true, true, version, true]);
        expect(m.server.mcp_config.env['SOURHOUSE_KEY']).toBe('${user_config.key}');
        expect(Object.keys((JSON.parse(text('mcpb-resources/de.json')) as {user_config: {key: object}}).user_config.key)).toEqual(['title', 'description']);
    });
    it('every program gets address and key in a form that can be read again', () => {
        const o = {address: 'http://127.0.0.1:28350/mcp', key: 'sh3d_abc', between: 'C:\\Users\\Jo Ann\\sourhouse3d-mcp.mjs'}, text = (k: string) => SETUPS.find(s => s.kind === k)!.text!(o);
        const header = {Authorization: 'Bearer sh3d_abc'};
        expect(JSON.parse(text('lmstudio'))).toEqual({mcpServers: {sourhouse3d: {url: o.address, headers: header}}});
        expect(JSON.parse(text('vscode'))).toEqual({servers: {sourhouse3d: {type: 'http', url: o.address, headers: header}}});
        expect(JSON.parse(text('command'))).toEqual({mcpServers: {sourhouse3d: {command: 'node', args: [o.between], env: {SOURHOUSE_KEY: o.key}}}});
        expect(text('claude-code')).toBe('claude mcp add --transport http --scope user sourhouse3d http://127.0.0.1:28350/mcp --header "Authorization: Bearer sh3d_abc"');
        expect(text('chatgpt')).toBe('[mcp_servers.sourhouse3d]\nurl = "http://127.0.0.1:28350/mcp"\nhttp_headers = { "Authorization" = "Bearer sh3d_abc" }');
        for (const l of ['de', 'en'] as const) {
            setLanguage(l);
            for (const {kind, name} of SETUPS) for (const k of [...(name ? [] : [`mcp.kind.${kind}`]), ...(kind === 'claude-desktop' ? [`mcp.how.${kind}.1`, `mcp.how.${kind}.2`] : [`mcp.how.${kind}`])]) expect(t(k), k).not.toBe(k);
            for (const e of ['taken', 'failed']) expect(t(`mcp.error.${e}`)).not.toBe(`mcp.error.${e}`);
        }
        setLanguage('de');
    });
});

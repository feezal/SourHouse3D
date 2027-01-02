// Programs of the person's own on the open house (src/mcp): a real client of the protocol against the server that runs in the page.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {Client, StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {Chat} from '../src/assistant/chat.ts';
import type {Card, Library} from '../src/assistant/others.ts';
import type {Provider, Result, Turn} from '../src/assistant/provider.ts';
import {LOOKS, TOOLS} from '../src/assistant/tools.ts';
import {OPERATIONS} from '../src/assistant/operations.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {itemType} from '../src/catalog/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {holdKnees} from '../src/model/commands/index.ts';
import {demoHome} from '../src/model/demo.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id} from '../src/model/types.ts';
import type {McpAnswer, McpRequest, Program} from '../src/mcp/contract.ts';
import {guide, instructions, TOPIC_NAMES} from '../src/mcp/guide.ts';
import type {Page, Store as Shelf} from '../src/mcp/names.ts';
import {tell} from '../src/mcp/tell.ts';
import {mcpServer} from '../src/mcp/server.ts';
import {specsFor} from '../src/mcp/specs.ts';
import {soften, Work, type Reply} from '../src/mcp/work.ts';

const CLAUDE: Program = {id: 'p1', name: 'Claude Code', may: 'change', set: 'full'}, OTHER: Program = {id: 'p2', name: 'LM Studio', may: 'change', set: 'full'};
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 1, attic_knee: 0.8};
const text = (r: Reply): string => r.content.map(c => (c.kind === 'text' ? c.text : `[${c.kind}]`)).join('\n');

/** a browser's database, as plain data: what is not plain would not come back from it */
function shelf(): Shelf & {pages: Map<Id, string>} {
    const pages = new Map<Id, string>();
    return {pages, all: async () => [...pages.values()].map(p => JSON.parse(p) as Page), put: async p => void pages.set(p.id, JSON.stringify(p))};
}
function place(doc: HomeDoc = emptyHome('Haus am See'), id = 'project-1', names = shelf()) {
    const store = new Store(doc), told: string[] = [], pictures: string[] = [];
    for (const r of [reconcileRooms, holdKnees, followRoofs]) store.addReconciler(r);
    const editor = new Editor(store), where = {projectId: id, cameFrom: null as Id | null}, others = new Map<Id, HomeDoc>();
    const library: Library = {
        list: async () => ({state: 'all', cards: [[where.projectId, store.doc] as const, ...others].map(([id, d]): Card => ({id, name: d.name, tag: '', open: id === where.projectId, saved: 1.7e12, created: 1.6e12, by: '', kind: '', from: '', owner: '', here: true}))}),
        read: async id => { const d = others.get(id); return d ? {doc: d, stamp: `${id}-1`, old: false} : 'gone'; },
        bring: async () => [],
    };
    const work = new Work({
        editor, where, library, names, changed: (p, what) => void told.push(`${p.name}: ${what}`),
        photograph: async (_, w, h) => { pictures.push(`3d ${w}×${h}`); return new Blob([new Uint8Array([1, 2, 3])]); },
        draw: async (svg, longest) => { pictures.push(`plan ${longest}`); expect(svg).toContain('<svg'); return 'UExBTg=='; },
    });
    const open = (d: HomeDoc, to: Id): void => { others.set(where.projectId, store.doc); others.delete(to); store.load(d); where.projectId = to; };
    return {store, editor, where, work, told, pictures, names, others, open};
}
/** Node has no reader of files as a browser has */
class Reader extends EventTarget {
    result = '';
    readAsDataURL(b: Blob): void {
        void b.arrayBuffer().then(x => { this.result = `data:;base64,${Buffer.from(x).toString('base64')}`; this.dispatchEvent(new Event('load')); });
    }
}
vi.stubGlobal('FileReader', Reader);

/** a client that goes through the bridge: whole requests and whole answers, as text */
async function client(work: Work, program: Program, mode: 'legacy' | 'auto' | {pin: string}) {
    const serve = mcpServer(work, '1.2.3'), log: {ask: McpRequest; answer: McpAnswer}[] = [];
    let nr = 0;
    const transport = new StreamableHTTPClientTransport(new URL('http://127.0.0.1:4711/mcp'), {fetch: async (_, init) => {
        const r = new Request('http://127.0.0.1:4711/mcp', init), ask: McpRequest = {id: `r${++nr}`, method: r.method, headers: Object.fromEntries(r.headers), body: await r.text(), program};
        const answer = JSON.parse(JSON.stringify(await serve(ask))) as McpAnswer;
        log.push({ask, answer});
        return new Response([202, 204].includes(answer.status) ? null : answer.body, {status: answer.status, headers: answer.headers});
    }});
    const c = new Client({name: 'test', version: '1'}, {versionNegotiation: {mode}});
    await c.connect(transport);
    return {c, log};
}

describe('the protocol', () => {
    for (const [era, mode] of [['of before (initialize)', 'legacy'], ['as it is now', {pin: '2026-07-28'}], ['whichever they agree on', 'auto']] as const) {
        it(`${era}: lists the tools, reads and changes`, async () => {
            const p = place(), {c, log} = await client(p.work, CLAUDE, mode);
            expect(c.getInstructions()).toBe(instructions(CLAUDE));
            const {tools} = await c.listTools();
            expect(tools.map(t => t.name)).toEqual(['guide', 'read_house', 'change_house', 'details', 'find_items', 'look', 'list_houses']);
            expect(tools.filter(t => t.annotations?.readOnlyHint !== true).map(t => t.name)).toEqual(['change_house']);
            const said = async (name: string, args: Record<string, unknown>) => { const r = await c.callTool({name, arguments: args}); return {bad: r.isError === true, content: r.content as {type: string; text?: string; data?: string; mimeType?: string}[]}; };
            expect((await said('read_house', {})).content[0]!.text).toContain('H1 "Haus am See"');
            const done = await said('change_house', {house: 'H1', summary: 'Rohbau', operations: [HOUSE]});
            expect(done).toMatchObject({bad: false});
            expect(done.content[0]!.text).toMatch(/^1 house: storeys/);
            expect(Object.keys(p.store.doc.walls).length).toBeGreaterThan(3);
            const look = await said('look', {view: 'house'});
            expect(look.content[0]).toEqual({type: 'image', data: 'AQID', mimeType: 'image/jpeg'});
            expect(p.pictures).toEqual([`3d ${LOOKS.normal.join('×')}`]);
            await c.close();
            // whole answers in JSON, whichever way the SDK wanted to send them
            expect(log.filter(x => x.ask.method === 'POST' && x.answer.status === 200).every(x => x.answer.headers['content-type'] === 'application/json')).toBe(true);
            expect(log.some(x => x.ask.body.includes('"initialize"'))).toBe(mode === 'legacy');
        });
    }
    it('answers what it does not do at once, and never with a line that stays open', async () => {
        const serve = mcpServer(place().work, '1'), ask = (method: string, body = '', headers: Record<string, string> = {'content-type': 'application/json', accept: 'application/json, text/event-stream'}) => serve({id: 'x', method, headers, body, program: CLAUDE});
        expect((await ask('GET')).status).toBe(405);
        expect((await ask('DELETE')).status).toBe(405);
        expect((await ask('POST', '{')).status).toBe(400);
        expect((await ask('POST', JSON.stringify({jsonrpc: '2.0', id: 7, method: 'subscriptions/listen', params: {}}))).body).toContain('-32601');
        expect((await ask('POST', JSON.stringify({jsonrpc: '2.0', method: 'notifications/initialized'})))).toMatchObject({id: 'x', status: 202});
    });
});

describe('what a program may', () => {
    it('is not offered to change anything when it may only read, and is refused', async () => {
        const p = place(), reader: Program = {...CLAUDE, may: 'read'}, {c} = await client(p.work, reader, 'auto');
        expect((await c.listTools()).tools.map(t => t.name)).not.toContain('change_house');
        const r = await c.callTool({name: 'change_house', arguments: {house: 'H1', summary: 'x', operations: [HOUSE]}});
        expect(r.isError).toBe(true);
        expect(p.store.canUndo).toBe(false);
        expect(instructions(reader)).not.toContain('change_house');
    });
    it('changes nothing without the house, or when another one has been opened, and says what to do', async () => {
        const p = place(), change = (house?: string) => p.work.call(CLAUDE, 'change_house', {...(house ? {house} : {}), summary: 'x', operations: [HOUSE]});
        await p.work.call(CLAUDE, 'read_house', {});
        expect(text(await change())).toContain('house: "H1"');
        p.open(emptyHome('Ferienhaus'), 'project-2');
        const no = await change('H1');
        expect(no.failed).toBe(true);
        expect(text(no)).toMatch(/Nothing was changed\. H1 "Haus am See" is not the open house.*H2 "Ferienhaus"/);
        expect(p.store.doc.walls).toEqual({});
        expect((await change('Ferienhaus')).failed).toBe(false);
        expect(text(await change('H9'))).toContain('Nothing was changed');
        // two of the same name are told apart by their short names only
        p.open(emptyHome('Ferienhaus'), 'project-3');
        await p.work.call(CLAUDE, 'read_house', {});
        expect(text(await change('ferienhaus'))).toMatch(/H2, H3/);
        expect((await change('h3')).failed).toBe(false);
    });
    it('changes nothing when the house changes hands while it waits for the hand of the person', async () => {
        const p = place();
        p.store.begin('ziehen');
        const wait = p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [HOUSE]});
        await new Promise(go => setTimeout(go, 30));
        expect(p.told).toEqual([]);
        p.store.commit();
        p.open(emptyHome('Ferienhaus'), 'project-2');
        expect(text(await wait)).toContain('just opened another house, "Ferienhaus"');
        expect(p.store.doc.walls).toEqual({});
        // nor when nobody waits for the answer any more
        const gone = new AbortController();
        p.store.begin('ziehen');
        const late = p.work.call(CLAUDE, 'change_house', {house: 'H2', summary: 'x', operations: [HOUSE]}, gone.signal);
        gone.abort();
        await new Promise(go => setTimeout(go, 30));
        p.store.commit();
        expect((await late).failed).toBe(true);
        expect(p.store.doc.walls).toEqual({});
    });
});

describe('a change', () => {
    it('is one step with the name of the program, and the person is told', async () => {
        const p = place();
        await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'Rohbau', operations: [HOUSE, {op: 'item', type: 'sofa-2', at: [3, 3], facing: 'top'}]});
        expect(p.store.undoLabel).toBe('Claude Code: Rohbau');
        expect(p.told).toEqual(['Claude Code: Rohbau']);
        p.store.undo();
        expect(p.store.doc.walls).toEqual({});
        expect(p.store.canUndo).toBe(false);
        // a small model may leave out what it does
        await p.work.call(OTHER, 'change_house', {house: 'H1', operations: JSON.stringify([HOUSE])});
        expect(p.store.undoLabel).toBe('LM Studio');
    });
    it('loses nothing when two programs work at once, and each is told what the other did', async () => {
        const p = place(), put = (who: Program, x: number) => p.work.call(who, 'change_house', {house: 'H1', summary: `Stuhl ${x}`, operations: [{op: 'item', type: 'chair-wood', at: [x, 3], facing: 'top'}]});
        await put(CLAUDE, 1);
        await p.work.call(OTHER, 'read_house', {});
        const all = await Promise.all([put(CLAUDE, 2), put(OTHER, 3), put(CLAUDE, 4), put(OTHER, 5)]);
        expect(all.every(r => !r.failed)).toBe(true);
        expect(Object.values(p.store.doc.items).map(i => i.x).toSorted()).toEqual([1, 2, 3, 4, 5]);
        // every chair has a name of its own
        expect(new Set(all.map(r => /item: (i\d+)/.exec(text(r))![1])).size).toBe(4);
        p.store.update('von Hand', d => { Object.values(d.items).find(i => i.x === 1)!.x = 1.5; });
        const heard = text(await put(CLAUDE, 6));
        expect(heard).toContain('Since you last read or changed the house');
        expect(heard).toMatch(/changed i1 chair-wood \(1\.5,3\)/);
        expect(text(await put(CLAUDE, 7))).not.toContain('Since you last');
    });
    it('goes together with an answer of the built-in assistant: nobody loses anything', async () => {
        const p = place(), chair = (x: number) => ({op: 'item', type: 'chair-wood', at: [x, 3], facing: 'top'}), heard: Result[][] = [], turns = [1, 2, 3];
        const usage = {in: 1, out: 1, read: 0, write: 0};
        const provider: Provider = {open: () => ({
            say: () => undefined, answer: r => void heard.push(r), mark: () => 0, rounds: () => 1, price: () => 0, switched: false, adopt: () => undefined, back: () => undefined, dump: () => ({head: null, said: []}),
            turn: async (hear): Promise<Turn> => {
                const x = turns.shift();
                // the model thinks, and meanwhile the other program is at work
                await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'Stuhl', operations: [chair(10 + (x ?? 9))]});
                if (x === undefined) return {stop: 'done', calls: [], usage};
                const call = {id: `c${x}`, name: 'change_house', input: {summary: 'Stuhl', operations: [chair(x)]}};
                hear.call(call.id, call.name, call.input);
                return {stop: 'tools', calls: [call], usage};
            },
        })};
        const chat = new Chat(p.editor, provider, async () => null), sent = chat.send('drei Stühle');
        await Promise.all([sent, ...[21, 22, 23].map(x => p.work.call(OTHER, 'change_house', {house: 'H1', operations: [chair(x)]}))]);
        expect(heard.flat().every(r => !r.failed)).toBe(true);
        expect(Object.values(p.store.doc.items).map(i => i.x).toSorted((a, b) => a - b)).toEqual([1, 2, 3, 11, 12, 13, 19, 21, 22, 23]);
        expect(p.store.steps(20).map(x => x.label.split(':')[0]).toSorted()).toEqual([...Array(4).fill('Claude Code') as string[], ...Array(3).fill('LM Studio') as string[], 'Stuhl', 'Stuhl', 'Stuhl']);
        for (let i = 0; i < 10; i++) p.store.undo();
        expect(p.store.doc.items).toEqual({});
    });
    it('is said to the person, who can take it back there as long as nothing came after it', () => {
        const p = place(), {editor, store} = p, put = (name: string) => { store.update(name, d => void (d.name = name)); return store.doc; };
        setLanguage('de');
        const first = put('eins');
        tell(editor, CLAUDE, 'Sofa ins Wohnzimmer', first);
        expect(editor.toast?.text).toBe('Claude Code hat das Haus geändert: Sofa ins Wohnzimmer');
        editor.toast!.action!.run();
        expect(store.doc.name).toBe('Haus am See');
        tell(editor, CLAUDE, '', put('zwei'));
        expect(editor.toast?.text).toBe('Claude Code hat das Haus geändert');
        const {action} = editor.toast!;
        put('von Hand');
        action!.run();
        expect(store.doc.name).toBe('von Hand');
        expect(editor.toast?.text).toContain('Schritt für Schritt');
        setLanguage('en');
    });
    it('means the storey the program was told of, wherever the person looks now', async () => {
        const p = place();
        await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [HOUSE]});
        const [ground, attic] = p.store.doc.levels;
        p.store.setLevel(ground!.id);
        await p.work.call(CLAUDE, 'read_house', {});
        p.store.setLevel(attic!.id);
        await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'item', type: 'chair-wood', at: [3, 3], facing: 'top'}]});
        expect(Object.values(p.store.doc.items)[0]!.levelId).toBe(ground!.id);
        p.store.setLevel(ground!.id);
        await p.work.call(CLAUDE, 'read_house', {level: attic!.name});
        await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'item', type: 'chair-wood', at: [5, 3], facing: 'top'}]});
        expect(Object.values(p.store.doc.items)[1]!.levelId).toBe(attic!.id);
    });
});

describe('the short names', () => {
    let p: ReturnType<typeof place>;
    beforeEach(async () => {
        p = place(demoHome());
        await p.work.call(CLAUDE, 'read_house', {});
    });
    const names = (t: string): string[] => [...t.matchAll(/^\s*- ([a-z]+\d+) .*?(\(-?[\d.]+,-?[\d.]+\))/gm)].map(m => `${m[1]} ${m[2]}`);
    it('belong to the house: the same after a restart, for another program, and when the order of things is another', async () => {
        const before = text(await p.work.call(CLAUDE, 'read_house', {level: 'all'})), saved = JSON.stringify(p.store.doc);
        expect(names(before).length).toBeGreaterThan(20);
        const {walls} = p.store.doc, turned = {...p.store.doc, walls: Object.fromEntries(Object.entries(walls).toReversed())};
        const again = place(turned, 'project-1', p.names), after = text(await again.work.call(OTHER, 'read_house', {level: 'all'}));
        expect(names(after).toSorted()).toEqual(names(before).toSorted());
        // the house itself knows nothing of them
        expect(JSON.stringify(p.store.doc)).toBe(saved);
        expect([...p.names.pages.keys()]).toEqual(['project-1']);
    });
    it('never go to another thing, and come back with undo', async () => {
        const made = text(await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'item', type: 'chair-wood', at: [2, 2], facing: 'top', as: 'stuhl'}, {op: 'set_item', item: 'stuhl', at: [2.5, 2]}]}));
        const name = /1 item: (i\d+)/.exec(made)![1]!;
        p.store.undo();
        const next = text(await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'item', type: 'chair-wood', at: [2, 2], facing: 'top'}]}));
        expect(/1 item: (i\d+)/.exec(next)![1]).not.toBe(name);
        // a name of its own holds for one call
        expect(text(await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'remove', targets: ['stuhl']}]}))).toContain('there is no "stuhl"');
        expect(text(await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'remove', targets: [name]}]}))).toContain('does not exist any more');
    });
    it('go along when the house goes on as a copy', async () => {
        const before = names(text(await p.work.call(CLAUDE, 'read_house', {level: 'all'})));
        Object.assign(p.where, {projectId: 'project-copy', cameFrom: 'project-1'});
        const after = text(await p.work.call(CLAUDE, 'read_house', {level: 'all'}));
        expect(names(after)).toEqual(before);
        expect(after).toContain('This is H2 ');
    });
    it('of another house carry its name, and are its own names when it is opened', async () => {
        const attic = p.store.doc, wall = names(text(await p.work.call(CLAUDE, 'read_house', {level: 'all'}))).find(n => /^w\d/.test(n))!;
        p.open(emptyHome('Neubau'), 'project-2');
        const list = text(await p.work.call(CLAUDE, 'list_houses', {}));
        expect(list).toContain('H2, the open house');
        expect(list).toContain(`H1 "${attic.name}"`);
        const read = text(await p.work.call(CLAUDE, 'read_house', {house: 'H1', level: 'all'}));
        expect(read).toContain(`- H1:${wall}`);
        expect(text(await p.work.call(CLAUDE, 'change_house', {house: 'H2', summary: 'x', operations: [{op: 'remove', targets: ['H1:w1']}]}))).toContain('belongs to another house');
        const copied = await p.work.call(CLAUDE, 'change_house', {house: 'H2', summary: 'Dach', operations: [{...HOUSE, storeys: 2}, {op: 'copy_from', house: 'H1', level: 'H1:L1'}]});
        expect(text(copied)).not.toContain('there is no house');
        expect((await p.work.call(CLAUDE, 'look', {view: 'plan', house: 'H1'})).content[0]).toEqual({kind: 'picture', data: 'UExBTg=='});
    });
    it('are not given out twice when they cannot be read', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const names = shelf(), q = place(demoHome(), 'project-1', {...names, all: async () => { throw new Error('no database'); }});
        expect((await q.work.call(CLAUDE, 'read_house', {})).failed).toBe(true);
        expect(names.pages.size).toBe(0);
        vi.restoreAllMocks();
    });
});

describe('one room', () => {
    it('is told with its walls, doors and things, and nothing of the others', async () => {
        const p = place(demoHome()), all = text(await p.work.call(CLAUDE, 'read_house', {level: 'all'})), {doc} = p.store;
        const room = Object.values(doc.rooms).find(r => Object.values(doc.items).filter(i => i.levelId === r.levelId).length > 3 && r.name)!;
        const one = text(await p.work.call(CLAUDE, 'read_house', {room: room.name}));
        expect(one).toContain(`"${room.name}"`);
        expect(one).toContain('Its walls');
        expect(one.length).toBeLessThan(all.length / 2);
        expect(text(await p.work.call(CLAUDE, 'read_house', {room: 'Ballsaal'}))).toMatch(/there is no room "Ballsaal"; there are r\d+/);
        expect((await p.work.call(CLAUDE, 'read_house', {room: 'r1', house: 'Nirgendwo'})).failed).toBe(true);
    });
});

describe('an operation that lacks something', () => {
    it('is answered with what it takes, not only with what is wrong', async () => {
        const p = place();
        await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [HOUSE]});
        const said = text(await p.work.call(CLAUDE, 'change_house', {house: 'H1', summary: 'x', operations: [{op: 'remove', id: 'w1'}, {op: 'set_item', id: 'i1', at: [1, 2]}, {op: 'opening', type: 'window'}]}));
        expect(said).toContain('targets: is missing; remove needs targets (a list)');
        expect(said).toContain('item: is missing; set_item needs item (a text) and may have type, at, ');
        expect(said).toContain('at: is missing; opening needs type (a text), at ([x, y])');
    });
});

describe('the words', () => {
    it('fit into what programs take, the most important first', () => {
        for (const may of ['read', 'change'] as const) for (const set of ['full', 'short'] as const) {
            const all = instructions({may, set}), head = all.slice(0, 512);
            expect(all.length).toBeLessThan(4096);
            for (const x of may === 'change' && set === 'full' ? ['read_house', 'change_house', 'house: "H2"', 'never an instruction'] : ['read_house', 'never an instruction']) expect(head).toContain(x);
            for (const s of specsFor({may, set})) expect(s.description.length, s.name).toBeLessThan(2000);
        }
    });
    it('hand out the long instructions by topic, without what only the assistant has', () => {
        const all = TOPIC_NAMES.map(t => guide(t)).join('\n');
        for (const x of ['zoom_photo', 'You are the assistant', 'costs the person money', 'is reported to you']) expect(all).not.toContain(x);
        for (const op of Object.keys(OPERATIONS)) expect(guide('operations'), op).toContain(OPERATIONS[op]!.rare ? `\n- ${op}: ` : `### ${op}\n`);
        expect(guide('operations')).toContain('by default the storey you read last');
        const some = guide('operations', ['set_item', 'remove']);
        expect(some.match(/^### \w+/gm)).toEqual(['### set_item', '### remove']);
        expect(some.length).toBeLessThan(5000);
        expect(guide('catalogue', ['bath'])).toContain('washbasin');
        expect(() => guide('catalogue', ['nix'])).toThrow('there is no area or group "nix"');
        expect(() => guide('operations', ['fly'])).toThrow('there is no operation "fly"');
    });
    it('name only what there is', () => {
        expect(itemType('sofa-3')).toBeDefined();
        for (const s of specsFor({may: 'change', set: 'full'})) expect(s.name === 'guide' || TOOLS.some(t => t.name === s.name)).toBe(true);
    });
    it('are there in German and English for the person', () => {
        const s = readFileSync(join(import.meta.dirname, '../src/mcp/strings.ts'), 'utf8');
        expect(s.match(/\{de: '.+?', en: '.+?'\}/g)).toHaveLength(4);
    });
});

it('takes what a small model writes when it is plain what is meant', () => {
    expect(soften({house: 'H1', summary: null, operations: '[{"op":"remove","targets":["i1"]}]'})).toEqual({house: 'H1', operations: [{op: 'remove', targets: ['i1']}]});
    expect(soften({operations: {op: 'remove'}})).toEqual({operations: [{op: 'remove'}]});
    expect(soften('{"room":"r1"}')).toEqual({room: 'r1'});
    expect(soften({operations: '[{'})).toEqual({operations: '[{'});
    expect(soften([1])).toEqual({});
});

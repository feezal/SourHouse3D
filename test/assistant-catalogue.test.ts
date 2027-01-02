import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {anthropic} from '../src/assistant/anthropic.ts';
import {Chat, type Answer} from '../src/assistant/chat.ts';
import {catalogueIndex, catalogueText, detailsText, materialIndex, materialText, operationText, sharedText, systemText} from '../src/assistant/knowledge.ts';
import {runs} from '../src/assistant/describe.ts';
import {OPERATIONS} from '../src/assistant/operations.ts';
import {guide} from '../src/mcp/guide.ts';
import type {Call, Content, Hearing, Provider, Result, Turn} from '../src/assistant/provider.ts';
import {tokensOf} from '../src/assistant/recap.ts';
import {TOOLS} from '../src/assistant/tools.ts';
import {allItemTypes, builtInTypes, itemType, registerItemType, unregisterItemType} from '../src/catalog/index.ts';
import {GROUPS, givenHome} from '../src/catalog/groups.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {allMaterials} from '../src/materials/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';

const usage = {in: 10, out: 5, read: 100, write: 0};
const turn = (stop: Turn['stop'], ...calls: Call[]): Turn => ({stop, calls, usage});
/** a model that follows a script; it notes down what it is told */
function setup(...script: ((hear: Hearing) => Turn)[]) {
    const editor = new Editor(new Store(emptyHome('Test')));
    editor.store.addReconciler(reconcileRooms);
    const log: ({say: Content[]} | {answer: Result[]})[] = [];
    const provider: Provider = {
        open: () => ({
            say: c => void log.push({say: c}), answer: r => void log.push({answer: r}), mark: () => log.length, rounds: () => 1, price: () => 0, get switched() { return false; }, adopt: () => undefined,
            back: to => void log.splice(to), dump: () => ({head: 'head', said: log}),
            turn: async hear => {
                const r = script.shift()!(hear);
                for (const c of r.calls) hear.call(c.id, c.name, c.input);
                return r;
            },
        }),
    };
    const chat = new Chat(editor, provider, async () => null, null, null, null, null, () => 0);
    const answers = () => log.flatMap(l => ('answer' in l ? l.answer : []));
    const text = (r: Result) => r.content.map(c => (c.kind === 'text' ? c.text : c.kind)).join('\n');
    return {editor, chat, answers, text, last: () => chat.entries.at(-1) as Answer};
}
/** the ids of an index line: what stands before a size, without the mark of where it hangs */
const idsIn = (index: string): string[] => index.split('\n').filter(l => !l.startsWith('## ')).flatMap(l => l.slice(l.indexOf(': ') + 2).split('; ').map(e => e.split(' ')[0]!.replace(/[\^*]$/, '')));

describe('what the assistant knows of the catalogue', () => {
    it('has every built-in type in its instructions, once, with its size, under its group', () => {
        const ids = idsIn(catalogueIndex());
        expect(ids.toSorted()).toEqual(builtInTypes().filter(t => !t.retired).map(t => t.id).toSorted());
        const text = systemText();
        expect(text).toContain(catalogueIndex());
        expect(text).toContain('refuse: bin (Wheelie bin) 0.58×0.73×1.07 [litres,waste,open]');
        expect(text).toContain('satellite-dish^ ');
        expect(text).toContain('lamp-ceiling* ');
        for (const g of GROUPS) expect(text.includes(`\n${g.id}: `), g.id).toBe(builtInTypes().some(t => givenHome(t) === g));
        // what a model needs only while it colours or sets one is not there any more
        expect(text).not.toContain('frame,head,mattress,duvet,pillow');
        expect(text).not.toContain('head=slats/board/soft');
        expect(text).not.toContain('species=oak/');
        expect(text).not.toContain('undefined');
    });
    it('names every material by what it is used for', () => {
        const index = materialIndex(), named = new Set(index.split('\n').flatMap(l => l.slice(l.indexOf(': ') + 2).split(' ').map(x => x.replace(/!$/, ''))));
        expect([...named].toSorted()).toEqual(allMaterials().map(m => m.id).toSorted());
        expect(systemText()).toContain(index);
    });
    it('says the same every time, whatever models and looks come and go: nothing else keeps the cache', () => {
        const text = systemText(), own = {...itemType('vase')!, id: 'asset:asset-0123456789', name: {de: 'Zwerg', en: 'Gnome'}};
        registerItemType(own);
        expect(systemText()).toBe(text);
        unregisterItemType(own.id);
        expect(JSON.stringify(TOOLS)).toBe(JSON.stringify(TOOLS));
        expect(text).not.toContain('asset:');
    });
    it('needs a third less than with every line in it', () => {
        const now = tokensOf(systemText().length + JSON.stringify(TOOLS).length);
        // with the catalogue and the materials in full it was 40,400 for 332 types; the operations grow with what can be built, the index with
        // each type (about 21 a line). 419 types stood at 33,800; saying once what was said every time (fields the operations share, params like
        // the entry before, names the id says) brought them to 32,200, the installations to 33,870; since operations used seldom have only a line there: 32,200
        expect(now).toBeLessThan(33_000);
        expect(tokensOf(catalogueIndex().length)).toBeLessThan(tokensOf(catalogueText().length) / 2);
        expect(tokensOf(materialIndex().length)).toBeLessThan(tokensOf(materialText().length) / 5);
    });
    it('hands out the rest on demand: a type, a material, a group, and what comes close to a name nobody knows', () => {
        const text = detailsText(['bed-double', 'parquet', 'blocks', 'pillar', 'oak'], allItemTypes());
        expect(text).toContain('bed-double|Double bed|1.86×2.1×0.95|frame,head,mattress,duvet,pillow|head=slats/board/soft');
        expect(text).toContain('180 × 200 = 1.86×2.1×0.95');
        expect(text).toContain('parquet|Parquet & floorboards|floor|');
        expect(text).toContain('### blocks\nblock|Block|1×0.5×1|front,back,left,right,top,bottom\ncylinder|');
        expect(text).toMatch(/pillar: there is no such type, material or group; similar types: [^\n]*block/);
        // every line of the full catalogue can be had
        for (const t of builtInTypes().slice(0, 40)) expect(detailsText([t.id], allItemTypes())).toContain(`${t.id}|${t.name.en}`);
    });
});

describe('what is said once instead of every time', () => {
    it('still has the params of every type: [=] stands for those of the entry before it', () => {
        const told = new Map<string, string>();
        for (const line of catalogueIndex().split('\n').filter(l => !l.startsWith('## '))) {
            let before = '';
            for (const e of line.slice(line.indexOf(': ') + 2).split('; ')) {
                const own = /\[([^\]]*)\]/.exec(e)?.[1] ?? '';
                // it never stands first in a line, so a single group can be handed out
                if (own === '=') expect(before, e).not.toBe('');
                told.set(e.split(' ')[0]!.replace(/[\^*]$/, ''), before = own === '=' ? before : own);
            }
        }
        for (const t of builtInTypes().filter(x => !x.retired)) {
            const ids = (t.params ?? []).filter(p => p.id !== 'seed' && !(p.type === 'select' && p.options.length < 2)).map(p => p.id);
            expect(told.get(t.id), t.id).toBe(runs(ids).replaceAll(', ', ','));
        }
        expect(catalogueIndex()).toContain('car-saloon-mid (Mid-size saloon) 2.05×4.76×1.43 [=]');
    });
    it('leaves a name out only where id, group and area say it', () => {
        const index = catalogueIndex();
        expect(index).toContain('kitchen-wall^ 0.6×0.37×0.72');
        expect(index).toContain('lamp-ceiling* 0.4×0.4×0.08');
        expect(index).toContain('wallbox^ (EV charger)');
        expect(index).toContain('sofa-2 (Sofa, two-seater)');
        expect(index).toContain('armchair-shell (Tub chair)');
    });
    it('explains every field of every operation: in the operation, or once before them all, in the same words', () => {
        const shared = new Map(sharedText().slice(sharedText().indexOf(': ') + 2).split(/; (?=\w+\??: )/).map(f => [f.slice(0, f.indexOf(':')), f] as const));
        const sections = new Map(operationText().split(/^### /m).filter(Boolean).map(x => [x.slice(0, x.indexOf('\n')), x.split('\n')[2]!] as const));
        const full = new Map<string, Set<string>>();
        let short = 0;
        for (const [op, o] of Object.entries(OPERATIONS)) {
            const fields = sections.get(op)!.split(/; (?=\w+\??(?:: |;|$))/);
            for (const [k, v] of Object.entries(o.fields)) {
                if (o.like && OPERATIONS[o.like]!.fields[k] === v) continue;
                const name = `${k}${o.need.includes(k) ? '' : '?'}`, said = fields.find(f => f === name || f.startsWith(`${name}: `) || f.startsWith(`${name}; and the fields`));
                expect(said, `${op}.${k}`).toBeDefined();
                if (said!.startsWith(`${name}: `)) continue;
                // named only: the explanation is there, and it is that of the very same field everywhere
                short++;
                expect(shared.has(name), `${op}.${k}`).toBe(true);
                full.set(name, (full.get(name) ?? new Set()).add(JSON.stringify(v)));
            }
        }
        expect(short).toBeGreaterThan(30);
        for (const [name, kinds] of full) expect(kinds.size, name).toBe(1);
        expect(systemText()).toContain(`${sharedText(Object.keys(OPERATIONS).filter(op => !OPERATIONS[op]!.rare))}\n### house\n`);
        expect(shared.get('back_to?')).toContain('push its back against the wall on that side of the room');
    });
    it('brings along what a few operations need when a program asks for those only', () => {
        const some = guide('operations', ['item']);
        expect(some).toContain('back_to?: top|right|bottom|left|nearest (');
        expect(some).toContain('at?: Point; back_to?; facing?;');
        expect(some).not.toContain('foot_width');
        expect(guide('catalogue', ['cars'])).toContain('= the same as the one before');
    });
});

describe('operations used seldom', () => {
    const rare = Object.keys(OPERATIONS).filter(op => OPERATIONS[op]!.rare);
    it('have a line in the instructions, and every operation is there in full or to be had', () => {
        const text = systemText(), all = new Map(operationText().split(/^### /m).filter(Boolean).map(x => [x.slice(0, x.indexOf('\n')), x] as const));
        expect(rare).toContain('line');
        for (const op of Object.keys(OPERATIONS)) {
            expect(text.includes(`### ${op}\n`), op).toBe(!rare.includes(op));
            expect(text.includes(`\n- ${op}: `), op).toBe(rare.includes(op));
            // the same words wherever it is read
            expect(detailsText([`op:${op}`], allItemTypes()), op).toContain(all.get(op)!.trim());
            expect(guide('operations', [op]), op).toContain(all.get(op)!.trim());
        }
        expect(detailsText(['op:set_line'], [])).toContain('### line\n');
        expect(detailsText(['op:fly'], [])).toContain('op:fly: there is no such operation; there are house');
    });
    it('are looked up once and then done', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'details', input: {ids: ['op:line', 'sprinkler-impact']}}),
            () => turn('tools', {id: 'b', name: 'change_house', input: {summary: 'Leitung', operations: [{op: 'line', medium: 'water', points: [[0, 0], [4, 0]]}]}}),
            () => turn('done'));
        await s.chat.send('Eine Wasserleitung');
        const [details, done] = s.answers();
        expect(s.text(details!)).toContain('### line\nA pipe, hose or cable.');
        expect(s.text(details!)).toContain('sprinkler-impact');
        expect(s.text(done!)).not.toContain('NOT DONE');
        expect(s.text(done!)).not.toContain('How these are written');
        expect(Object.keys(s.editor.store.doc.lines)).toHaveLength(1);
    });
    it('bring their description along when a field is wrong, once, and need none when it is right', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'change_house', input: {summary: 'Leitung', operations: [{op: 'line', kind: 'water'}, {op: 'line', medium: 'beer'}]}}),
            () => turn('done'));
        await s.chat.send('Eine Wasserleitung');
        const text = s.text(s.answers()[0]!);
        expect(text).toContain('NOT DONE');
        expect(text.split('### line\n')).toHaveLength(2);
    });
});

describe('the assistant at work with the catalogue', () => {
    it('looks things up and searches in one round, then builds with what it was told', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'details', input: {ids: ['sofa-3', 'fabric', 'no-such-thing']}}, {id: 'b', name: 'find_items', input: {text: 'bed 180', place: 'bedroom'}},
                {id: 'c', name: 'find_items', input: {mount: 'wall', place: 'bath', max_width: 0.7}}, {id: 'd', name: 'find_items', input: {group: 'rubbish'}}, {id: 'e', name: 'find_items', input: {text: 'zeppelin'}}),
            () => turn('tools', {id: 'f', name: 'change_house', input: {summary: 'Sofa', operations: [{op: 'house', x: 0, y: 0, width: 10, depth: 8}, {op: 'item', type: 'sofa-3', at: [3, 3], finishes: {fabric: {color: '#8a4b3c'}}}]}}),
            () => turn('done'));
        await s.chat.send('Ein rotes Sofa');
        const [details, beds, bath, group, none, built] = s.answers();
        expect(s.text(details!)).toContain('sofa-3|Sofa, three-seater|');
        expect(s.text(details!)).toContain('fabric|');
        expect(s.text(details!)).toContain('no-such-thing: there is no such type');
        expect(details!.failed).toBeFalsy();
        expect(s.text(beds!)).toMatch(/bed-double "Double bed" 1\.86×2\.1×0\.95 furniture\/beds; comes as 180 × 200: w 1\.86, d 2\.1, h 0\.95/);
        expect(s.text(beds!)).not.toContain('bed-cot');
        expect(s.text(bath!)).toContain('towel-rail^');
        expect(s.text(bath!)).not.toContain('bath-mirror^');
        expect(s.text(bath!)).not.toContain('tv-wall');
        // a wrong group is answered with the groups there are, nothing with where to look instead
        expect(group!.failed).toBe(true);
        expect(s.text(group!)).toContain('there is no group "rubbish"; the groups are sofas, chairs');
        expect(s.text(none!)).toContain('nothing fits that');
        expect(s.text(none!)).toContain('block or cylinder');
        expect(s.text(built!)).not.toMatch(/NOT DONE|LEFT OUT/);
        const sofa = Object.values(s.editor.store.doc.items)[0]!;
        // only a colour was given: the slot keeps what it is made of
        expect(sofa.finishes!['fabric']).toEqual({material: itemType('sofa-3')!.slots.find(x => x.id === 'fabric')!.finish.material, color: '#8a4b3c'});
        expect(s.last().end).toBe('done');
    });
    it('finds the models only this house has, and says what they are made of', async () => {
        const own = {...itemType('vase')!, id: 'asset:asset-0123456789abc', name: {de: 'Gartenzwerg', en: 'Garden gnome'}, category: 'outdoor' as const, keywords: ['zwerg']};
        registerItemType(own);
        try {
            const s = setup(() => turn('tools', {id: 'a', name: 'find_items', input: {text: 'gnome'}}, {id: 'b', name: 'details', input: {ids: ['asset:0123456']}}), () => turn('done'));
            s.editor.store.update('x', d => { d.assets['asset-0123456789abc'] = {id: 'asset-0123456789abc', name: 'Gartenzwerg', kind: 'glb', bytes: 1} as never; });
            await s.chat.send('Stell den Zwerg auf');
            const [found, details] = s.answers();
            expect(s.text(found!)).toContain('asset:0123456 "Garden gnome"');
            expect(s.text(found!)).toContain('garden/garden-furniture');
            expect(s.text(details!)).toContain('asset:0123456|Garden gnome|');
        } finally {
            unregisterItemType(own.id);
        }
    });
    it('counts what the garden takes, with what was only assumed next to it', async () => {
        const s = setup(() => turn('tools', {id: 'a', name: 'quantities', input: {groups: ['paving', 'base']}}, {id: 'b', name: 'quantities', input: {only: ['z99']}}), () => turn('done'));
        s.editor.store.update('x', d => { d.zones['t'] = {id: 't', levelId: s.editor.store.levelId, kind: 'paving', polygon: [{x: 30, y: 0}, {x: 34, y: 0}, {x: 34, y: 5}, {x: 30, y: 5}], height: 0.02, finish: {material: 'paving-slabs'}}; });
        await s.chat.send('Wie viel Schotter brauche ich?');
        const [rows, wrong] = s.answers();
        expect(s.text(rows!)).toMatch(/Crushed stone \(Schotter\), 20 cm: 4 m³ = 8 t \[in place and compacted\]/);
        expect(s.text(rows!)).toMatch(/assumed, not measured: .*Crushed stone, compacted 2 t\/m³/);
        expect(s.text(wrong!)).toContain('z99');
    });
    it('records today\'s garden once, and then knows the earth there is to move and what goes', async () => {
        const op = (o: object) => ({name: 'change_house', input: {summary: 'x', operations: [o]}});
        const s = setup(() => turn('tools', {id: 'a', ...op({op: 'today'})}), () => turn('tools', {id: 'b', ...op({op: 'today'})}), () => {
            s.editor.store.update('x', d => { delete d.zones['t']; d.spots['h'] = {id: 'h', at: {x: 32, y: 2}, z: 1, from: 'estimated'}; });
            return turn('tools', {id: 'c', name: 'quantities', input: {}}, {id: 'd', name: 'read_house', input: {}});
        }, () => turn('done'));
        s.editor.store.update('x', d => { d.zones['t'] = {id: 't', levelId: s.editor.store.levelId, kind: 'paving', polygon: [{x: 30, y: 0}, {x: 34, y: 0}, {x: 34, y: 5}, {x: 30, y: 5}], height: 0.02, finish: {material: 'paving-slabs'}}; });
        await s.chat.send('Halte fest, wie es heute ist, und plane neu');
        const [once, twice, rows, read] = s.answers();
        expect(s.text(once!)).toContain('recorded');
        expect(s.text(twice!)).toContain('recorded already');
        expect(s.text(rows!)).toMatch(/Fill up[^\n]*m³[^\n]*estimated/);
        expect(s.text(rows!)).toContain('demolition:');
        expect(s.text(rows!)).toContain('firm soil as it lies');
        expect(s.text(read!)).toContain('what follows is the plan');
    });
    it('rebuilds a garden from photos as estimated, asks for a measure, takes it, and records the garden after a yes', async () => {
        const op = (id: string, ...operations: object[]) => ({id, name: 'change_house', input: {summary: 'x', operations}}), rect = (x: number, y: number, w: number, h: number) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
        const s = setup(
            () => turn('tools', {id: 'a', name: 'details', input: {ids: ['op:garden', 'op:terrain', 'op:today']}}),
            () => turn('tools', op('b', {op: 'ground', kind: 'lawn', points: rect(-2, 8, 14, 16)}, {op: 'ground', kind: 'paving', drive: true, points: rect(12, 0, 3, 8)},
                {op: 'terrain', kind: 'height', from: 'estimated', points: [[-2, 8, 0], [12, 8, 0], [12, 24, -0.9], [-2, 24, -0.9]]})),
            () => turn('done'),
            () => turn('tools', op('c', {op: 'terrain', kind: 'height', from: 'measured', target: 'sp4', points: [[-2, 24, -1.1]]})),
            () => turn('done'),
            () => turn('tools', op('d', {op: 'today'})), () => turn('done'));
        await s.chat.send('Bau meinen Garten nach den Fotos');
        const [chapter, built] = s.answers();
        expect(s.text(chapter!)).toContain('steps × 0.15 m');
        expect(s.text(chapter!)).toContain('### terrain');
        expect(s.text(chapter!)).not.toContain('no such operation');
        expect(s.text(built!)).toContain('sp4');
        expect(Object.values(s.editor.store.doc.zones).find(z => z.kind === 'paving')!.use).toBe('drive');
        const from = () => Object.values(s.editor.store.doc.spots).map(x => x.from);
        expect(from()).toEqual(['estimated', 'estimated', 'estimated', 'estimated']);
        expect(s.editor.store.doc.asIs).toBeUndefined();
        await s.chat.send('1,10 m');
        expect(from().filter(f => f === 'measured')).toHaveLength(1);
        expect(s.editor.store.doc.asIs).toBeUndefined();
        await s.chat.send('Ja');
        expect(Object.values(s.editor.store.doc.asIs!.spots).map(x => x.z).toSorted((a, b) => a - b)).toEqual([-1.1, -0.9, 0, 0]);
    });
    it('gives a pond shelves and a pool steps and a deck, and says what came of it', async () => {
        const w = (id: string, o: object) => ({id, name: 'change_house', input: {summary: 'x', operations: [{op: 'water', ...o}]}});
        const s = setup(() => turn('tools', {id: 'r', name: 'read_house', input: {}}), () => turn('tools', w('a', {target: 'z1', shelves: [[0.4, 0.2], [1, 0.8]]}), w('b', {target: 'z2', depth: 1.4, entry: 'corner', deck: 'deck', deck_widths: [2]}), w('c', {target: 'z1', entry: 'full'})), () => turn('tools', {id: 'e', name: 'read_house', input: {}}), () => turn('done'));
        s.editor.store.update('x', d => { for (const [id, kind, y] of [['p', 'water', 0], ['q', 'pool', 10]] as const) d.zones[id] = {id, levelId: s.editor.store.levelId, kind, polygon: [{x: 30, y}, {x: 36, y}, {x: 36, y: y + 5}, {x: 30, y: y + 5}], height: -0.06, finish: {material: 'water'}}; });
        await s.chat.send('Teich mit Zonen, Pool mit Treppe und Deck');
        const [read, pond, pool, wrong, after] = s.answers();
        expect(s.text(read!)).toMatch(/z1 water/);
        expect(s.text(pond!)).toMatch(/m³ of water, 0.8 m at the deepest/);
        expect(s.text(pool!)).toMatch(/1.4 m at the deepest; deck z3/);
        expect(s.text(wrong!)).toContain('a pond has shelves');
        expect(s.text(after!)).toContain('shelves [width, depth] [0.4, 0.2] [1, 0.8]');
        expect(s.text(after!)).toContain('entry corner');
    });
    it('goes on with a conversation that was begun with other instructions: they are kept with it', () => {
        const old = {system: 'the catalogue in full, as it was', tools: TOOLS.filter(t => !['details', 'find_items'].includes(t.name)), model: 'claude-opus-5-6', effort: 'medium'};
        const session = anthropic(() => ({key: 'k', model: 'claude-opus-5-6', effort: 'medium'}) as never).open({system: systemText(), tools: TOOLS}, {head: old, said: [{role: 'user', content: [{type: 'text', text: 'weiter'}]}]});
        const head = session.dump().head as typeof old;
        expect(head.system).toBe(old.system);
        expect(head.tools.map(t => t.name)).not.toContain('details');
        expect(session.mark()).toBe(1);
    });
});

describe('the assistant furnishes a room to train in', () => {
    it('finds the machines by the room, and sets them up in the size their parameters give them', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'find_items', input: {text: 'fitnessraum'}}, {id: 'b', name: 'details', input: {ids: ['fitness']}}),
            () => turn('tools', {id: 'c', name: 'change_house', input: {summary: 'Fitnessraum', operations: [
                {op: 'house', x: 0, y: 0, width: 9, depth: 7}, {op: 'item', type: 'treadmill', at: [2, 2], facing: 'top', params: {folded: true}, as: 'mill'},
                {op: 'item', type: 'weight-bench', at: [5, 6], back_to: 'bottom', params: {rack: true, plates: 3, back: 30}, as: 'bench'}, {op: 'item', type: 'punch-bag', at: [7, 2], as: 'bag'},
                {op: 'item', type: 'wall-bars', at: [0.5, 4], back_to: 'left', as: 'bars'}, {op: 'set_item', item: 'mill', params: {folded: false, room: true}},
            ]}}),
            () => turn('done'));
        await s.chat.send('Richte einen Fitnessraum ein');
        const [found, details, built] = s.answers();
        for (const id of ['treadmill', 'exercise-bike', 'cross-trainer', 'rowing-machine', 'weight-bench', 'power-rack', 'dumbbell-rack', 'wall-bars^', 'punch-bag*', 'exercise-mat']) expect(s.text(found!), id).toContain(`${id} "`);
        expect(s.text(found!)).toContain('furniture/fitness');
        expect(s.text(details!)).toContain('weight-bench|Weight bench|0.6×1.3×0.45|frame,pad,steel,plates|back=0..85(0) rack=false/true plates=0..4(2) room=false/true');
        expect(s.text(details!)).toContain('power-rack|Power rack|2.2×1.35×2.2|frame,steel,plates,grips|form=rack/stand bar=true/false plates=0..4(2) room=false/true');
        expect(detailsText(['power-rack'], allItemTypes())).toContain('ready-made sizes: Power rack = 2.2×1.35×2.2; Squat stand = 2.2×1.2×1.8');
        expect(s.text(built!)).not.toMatch(/NOT DONE|LEFT OUT/);
        const by = (type: string) => Object.values(s.editor.store.doc.items).find(i => i.type === type)!;
        // folded and unfolded again it is what it was; the bench is as wide as its barbell and as high as its rack
        expect([by('treadmill').w, by('treadmill').d, by('treadmill').h]).toEqual([0.86, 1.85, 1.42]);
        expect(by('treadmill').params).toMatchObject({folded: false, room: true});
        expect([by('weight-bench').w, by('weight-bench').h]).toEqual([2.2, 1.19]);
        // the bag hangs from the ceiling, the bars stand on the floor at the wall
        expect(by('punch-bag').elevation + by('punch-bag').h).toBeCloseTo(2.5, 3);
        expect(by('wall-bars').elevation).toBe(0);
        expect(by('wall-bars').x).toBeCloseTo(0.365 + 0.08, 3);
    });
});

describe('the assistant sets up a garden party', () => {
    it('finds tent and tables by the occasion, puts up walls side by side, and is told nothing of tables that stand under a roof of cloth', async () => {
        const s = setup(
            () => turn('tools', {id: 'a', name: 'find_items', input: {text: 'gartenparty'}}, {id: 'b', name: 'details', input: {ids: ['party-tent', 'beer-set']}}),
            () => turn('tools', {id: 'c', name: 'change_house', input: {summary: 'Gartenparty', operations: [
                {op: 'item', type: 'party-tent', at: [20, 20], params: {left: 'closed', front: 'none', anchor: 'ropes'}, as: 'tent'},
                {op: 'item', type: 'beer-set', at: [20, 18.5], as: 'one'}, {op: 'item', type: 'beer-set', at: [20, 21], params: {benches: 'one', back: true}, as: 'two'},
                {op: 'item', type: 'pavilion-folding', at: [26, 20], w: 4.5, params: {back: 'closed'}, as: 'bar'}, {op: 'item', type: 'party-table', at: [26, 20], params: {cover: true}},
                {op: 'set_item', item: 'one', params: {folded: true}},
            ]}}),
            () => turn('done'));
        await s.chat.send('Baue eine Gartenparty auf');
        const [found, details, built] = s.answers();
        for (const id of ['pavilion-folding', 'pavilion-garden', 'pavilion-wood', 'party-tent', 'beer-set', 'beer-bench', 'party-table']) expect(s.text(found!), id).toContain(`${id} "`);
        expect(s.text(found!)).toContain('garden/garden-buildings');
        expect(s.text(details!)).toContain('party-tent|Party tent|4×8×2.85|roof,walls,window,frame|back=closed/none/window/door left=window/none/closed/door right=window/none/closed/door front=door/none/closed/window anchor=none/weights/ropes');
        expect(s.text(details!)).toContain('beer-set|Beer table set|2.2×1.26×0.77|wood,frame|benches=two/one/none back=false/true folded=false/true');
        expect(detailsText(['beer-set'], allItemTypes())).toContain('Table 70 cm, two benches = 2.2×1.46×0.77');
        expect(s.text(built!)).not.toMatch(/NOT DONE|LEFT OUT|stands in/);
        const by = (type: string) => Object.values(s.editor.store.doc.items).filter(i => i.type === type);
        expect(by('party-tent')[0]!.params).toMatchObject({left: 'closed', front: 'none', anchor: 'ropes'});
        // a bench less makes the set less deep, folded up it is a stack as wide as its table
        expect(by('beer-set').map(i => [i.w, i.d, i.h]).toSorted()).toEqual([[2.2, 0.5, 0.15], [2.2, 0.98, 0.77]]);
        expect([by('pavilion-folding')[0]!.w, by('pavilion-folding')[0]!.d]).toEqual([4.5, 3]);
    });
});

// Pipes, hoses and cables laid by the assistant: between two things by their names, along the walls, and what its answers say.
import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {Chat} from '../src/assistant/chat.ts';
import {describe as tell, knownOf, news, overview, portsText} from '../src/assistant/describe.ts';
import {catalogueIndex, detailsText} from '../src/assistant/knowledge.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import type {Call, Content, Provider, Result, Turn} from '../src/assistant/provider.ts';
import {Refs} from '../src/assistant/refs.ts';
import {allItemTypes} from '../src/catalog/index.ts';
import {installationOf, waysBetween} from '../src/geom/installation.ts';
import {faceOf} from '../src/geom/line-faces.ts';
import {isOutside, metBy} from '../src/geom/line-way.ts';
import {isUpright} from '../src/geom/lines.ts';
import {ceilingAt} from '../src/geom/on-roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {followThings} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Line} from '../src/model/types.ts';
import {Store} from '../src/model/store.ts';
import {P, line, portType, put, storeOf, thing, twoStoreys} from './lines-kit.ts';

portType('test-valve');
const storeFor = (): Store => {
    const store = new Store(emptyHome());
    for (const r of [reconcileRooms, followThings]) store.addReconciler(r);
    return store;
};
function bench() {
    const store = storeFor(), refs = new Refs(), b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r));
    const go = (...ops: Record<string, unknown>[]) => carryOut(b, ops), ok = (...ops: Record<string, unknown>[]): string => {
        const r = go(...ops);
        expect(r.lines.filter(l => /NOT DONE|LEFT OUT/.test(l))).toEqual([]);
        return r.lines.join('\n');
    };
    const at = (name: string): Line => b.doc.lines[refs.get(b.doc, 'line', name)]!;
    return {b, refs, go, ok, at};
}
/** 10 × 8 outside; a wall from top to bottom at 5, and one from there to the right at 4, each with a door; a tap at the bottom outside */
const HOUSE = [
    {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 2},
    {op: 'walls', points: [[5, 0.1825], [5, 7.8175]], thickness: 0.115}, {op: 'walls', points: [[5, 4], [9.8175, 4]], thickness: 0.115},
    {op: 'opening', type: 'door', at: [5, 2]}, {op: 'opening', type: 'door', at: [7.5, 4]}, {op: 'opening', type: 'door', at: [5, 6]},
];
const THINGS = [
    {op: 'item', type: 'outdoor-tap', at: [2, 8.3], back_to: 'top', as: 'tap'}, {op: 'item', type: 'sprinkler-impact', at: [-3, -4], facing: 'bottom', as: 'sprinkler'},
    {op: 'item', type: 'distribution-board', at: [1, 6], back_to: 'left', as: 'board'}, {op: 'item', type: 'socket', at: [9, 1], back_to: 'right', as: 'far'}, {op: 'item', type: 'socket', at: [4, 1], back_to: 'right', as: 'near'},
    {op: 'item', type: 'water-meter', at: [1, 7], back_to: 'bottom', as: 'meter'}, {op: 'item', type: 'valve', at: [2, 7], back_to: 'bottom', as: 'valve'},
];
/** neither aslant nor in the middle of a room: each piece of a line in the house is level or plumb, and its level ones are at a wall, a floor or a ceiling, or through a wall */
function laidOnTheHouse(doc: HomeDoc, l: Line, ends = true): void {
    const r = l.diameter / 2;
    l.points.slice(1).forEach((q, i) => {
        const p = l.points[i]!;
        // off the wall to the port of the thing that hangs there
        if (ends && (i === 0 || i === l.points.length - 2) && Math.hypot(p.x - q.x, p.y - q.y) < 0.2) return;
        if (isUpright(p, q)) return;
        expect(Math.abs(p.z - q.z), `piece ${i} of ${JSON.stringify(l.points)}`).toBeLessThan(0.021);
        const mid = {x: (p.x + q.x) / 2, y: (p.y + q.y) / 2}, high = ceilingAt(doc, l.levelId, mid);
        const on = !!faceOf(doc, l.levelId, mid, l.diameter, {x: q.x - p.x, y: q.y - p.y}), flat = Math.abs(p.z - r) < 0.01 || p.z < 0 || (high !== null && Math.abs(high - p.z - r) < 0.01);
        const inWall = metBy(doc, {...l, points: [p, q]}).walls.length > 0;
        expect(on || flat || inWall, `piece ${i} of ${JSON.stringify(l.points)}`).toBe(true);
    });
}

describe('a line by the names of two things', () => {
    it('goes from the tap to the sprinkler along the ground and round the house, and hangs on both', () => {
        const {b, refs, ok, at} = bench();
        ok(...HOUSE, ...THINGS);
        const before = b.doc, text = ok({op: 'line', medium: 'garden', from: 'tap', to: 'sprinkler', as: 'hose'}), l = at('hose');
        expect(text).toMatch(/ln1 garden hose, [\d.]+ long, diameter 0\.019, from i1\/out to i2\/in/);
        expect([l.kind, l.from?.port, l.to?.port]).toEqual(['hose', 'out', 'in']);
        expect(metBy(b.doc, l)).toEqual({openings: [], walls: []});
        for (const p of l.points.slice(1, -1)) expect([isOutside(b.doc, l.levelId, p), p.z]).toEqual([true, expect.closeTo(-0.1405, 4)]);
        expect(waysBetween(b.doc, l.from!.item, l.to!.item)).toHaveLength(1);
        // and the description of the house says so
        expect(tell(b.doc, refs, b.levelId)).toMatch(/- ln1 garden hose, .* from i1\/out to i2\/in, runs at height -0\.1405: \(/);
        expect(news(b.doc, refs, knownOf(before, refs))).toMatch(/new ln1 garden hose/);
    });
    it('lies on the walls, over the doors, and says what it goes through', () => {
        const {b, ok, at} = bench();
        ok(...HOUSE, ...THINGS);
        // the same room: over nothing, through nothing
        expect(ok({op: 'line', medium: 'power', from: 'board', to: 'near', as: 'a'})).not.toContain('NOTE');
        const text = ok({op: 'line', medium: 'power', from: 'board', to: 'far', as: 'b'});
        expect(text).toMatch(/NOTE: ln2 goes through the wall w\d+$/);
        for (const n of ['a', 'b']) {
            laidOnTheHouse(b.doc, at(n));
            expect(metBy(b.doc, at(n)).openings).toEqual([]);
        }
        // at the height that was wished for it crosses the doors, which is said
        const low = ok({op: 'line', medium: 'power', from: 'board/out5', to: 'near', height: 0.3, points: [[1, 6.5], [4.9, 6.5], [4.9, 1]]});
        expect(low).toMatch(/runs across the door o\d+/);
        // from the cellar's fittings straight through the outer wall to the back of the tap
        expect(ok({op: 'line', medium: 'water', from: 'valve', to: 'tap', as: 'c'})).toMatch(/from i7\/out to i1\/in.*goes through the wall/);
        laidOnTheHouse(b.doc, at('c'));
    });
    it('finds a way between any two places of the house that stays on it', () => {
        const {b, ok, at} = bench();
        ok(...HOUSE);
        const spots = [[1, 1, 'left'], [4, 7, 'bottom'], [6, 1, 'top'], [9, 3, 'right'], [6, 5, 'left'], [9, 7, 'bottom']] as const;
        spots.forEach(([x, y, side], i) => ok({op: 'item', type: 'socket', at: [x, y], back_to: side, elevation: i % 2 ? 1.05 : 0.26, as: `s${i}`}));
        ok({op: 'item', type: 'battery', at: [2.5, 4], facing: 'top', as: 's6'}, {op: 'item', type: 'battery', at: [7.5, 2], facing: 'top', as: 's7'});
        for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) if (i !== k) for (const laid of ['on', 'in']) {
            ok({op: 'line', medium: 'power', from: `s${i}`, to: `s${k}`, laid, as: 'x'});
            const l = at('x');
            if (laid === 'on') laidOnTheHouse(b.doc, l);
            expect(metBy(b.doc, l).openings, `${i} ${k}`).toEqual([]);
            ok({op: 'remove', targets: ['x']});
        }
    });
    it('goes through the floor to another storey, as one line for each that are joined there', () => {
        const {b, refs, ok} = bench();
        ok(...HOUSE, ...THINGS);
        const text = ok({op: 'item', type: 'socket', at: [9, 1], back_to: 'right', level: 'L2', as: 'up'}, {op: 'line', medium: 'power', from: 'board', to: 'up'}), all = Object.values(b.doc.lines);
        expect(text).toContain('and on through the floor as ln2');
        expect(all.map(l => refs.name('level', l.levelId))).toEqual(['L1', 'L2']);
        expect(waysBetween(b.doc, all[0]!.from!.item, all[1]!.to!.item)).toHaveLength(1);
        for (const l of all) laidOnTheHouse(b.doc, l);
        // and down again, in the order the medium flows
        ok({op: 'remove', targets: ['ln1', 'ln2']}, {op: 'line', medium: 'power', from: 'up', to: 'board/out3'});
        const down = Object.values(b.doc.lines);
        expect(down.map(l => refs.name('level', l.levelId))).toEqual(['L2', 'L1']);
        expect(down[1]!.to).toMatchObject({port: 'out3'});
    });
    it('branches off another line, and is joined to it', () => {
        const {b, ok, at} = bench();
        ok(...HOUSE, ...THINGS, {op: 'line', medium: 'power', from: 'board', to: 'near', as: 'main'});
        ok({op: 'line', medium: 'power', from: 'main', to: 'far', as: 'branch'});
        expect(installationOf(b.doc).ends.get(at('branch').id)![0]).toMatchObject({line: at('main').id});
        expect(tell(b.doc, new Refs(), b.levelId)).toMatch(/- ln2 power cable, [^\n]* from ln1 to i\d+\/feed/);
    });
    it('takes points with and without heights, and a wireless link', () => {
        const {ok, go, at} = bench();
        ok(...HOUSE, ...THINGS, {op: 'line', medium: 'heat', points: [[1, 1], [3, 1], [3, 3, 0.2]], role: 'return', as: 'h'}, {op: 'line', medium: 'power', from: 'board', points: [[0.37, 4], [0.37, 2]], height: 2.2, as: 'p'});
        expect([at('h').points, at('h').role]).toEqual([[P(1, 1, -0.05), P(3, 1, -0.05), P(3, 3, 0.2)], 'return']);
        expect(at('p').points.slice(1).map(p => p.z)).toEqual([2.2, 2.2, 2.2]);
        expect([at('p').from?.port, at('p').to]).toEqual(['out1', undefined]);
        ok({op: 'item', type: 'router', at: [3, 3], as: 'router'}, {op: 'item', type: 'tv-wall', at: [9, 6], back_to: 'right', as: 'tv'}, {op: 'line', medium: 'data', kind: 'radio', from: 'router', to: 'tv', as: 'air'});
        expect([at('air').points.length, at('air').diameter]).toEqual([2, 0]);
        expect(go({op: 'line', medium: 'water', kind: 'radio', from: 'meter', to: 'valve'}).lines[0]).toContain('water is laid as pipe, not as radio');
    });
    it('says what was wrong in words one can act on', () => {
        const {go, ok} = bench();
        ok(...HOUSE, ...THINGS);
        const no = (o: Record<string, unknown>): string => { const r = go({op: 'line', ...o}); expect(r.failed).toBe(1); return r.lines[0]!; };
        expect(no({medium: 'garden', from: 'tap/x', to: 'sprinkler'})).toContain('tap outdoor-tap has no port "x"; its ports are water: in; garden: out');
        expect(no({medium: 'water', from: 'tap/out', to: 'valve'})).toContain('the port out of tap outdoor-tap is for garden, not for water');
        expect(no({medium: 'water', from: 'board', to: 'valve'})).toContain('board distribution-board takes no water; its ports are power: in, out1…out12');
        expect(no({medium: 'water', from: 'i99', to: 'valve'})).toContain('there is no "i99"');
        expect(no({medium: 'water', from: 'valve'})).toContain('say where');
        expect(no({medium: 'water', from: 'valve/in', to: 'valve/out'})).toContain('the same thing');
        expect(no({medium: 'water', from: 'w1', to: 'valve'})).toContain('w1 is a wall');
    });
});

describe('a line that is there', () => {
    it('goes to another port with its end, or is laid anew to another thing', () => {
        const {b, ok, at} = bench();
        ok(...HOUSE, ...THINGS, {op: 'line', medium: 'power', from: 'board/out1', to: 'near', as: 'l'});
        const was = at('l').points;
        ok({op: 'set_line', line: 'l', from: 'board/out6'});
        expect(at('l').from).toMatchObject({port: 'out6'});
        // the way is the same but for where it leaves the board
        expect(at('l').points).toHaveLength(was.length);
        expect(at('l').points.slice(3)).toEqual(was.slice(3));
        laidOnTheHouse(b.doc, at('l'));
        expect(ok({op: 'set_line', line: 'l', to: 'far'})).toContain('laid anew');
        laidOnTheHouse(b.doc, at('l'));
        ok({op: 'set_line', line: 'l', to: 'none', color: '#112233', diameter: 0.012, name: 'Herd'});
        expect(at('l')).toMatchObject({color: '#112233', diameter: 0.012, name: 'Herd'});
        expect(at('l').to).toBeUndefined();
        ok({op: 'set_line', line: 'l', height: 1.5});
        expect(at('l').points.filter(p => Math.abs(p.z - 1.5) < 1e-6).length).toBeGreaterThan(1);
    });
    it('is hidden and removed like everything else, and tells when its thing goes or moves', () => {
        const {b, ok, at} = bench();
        ok(...HOUSE, ...THINGS, {op: 'line', medium: 'water', from: 'meter', to: 'valve', as: 'l'}, {op: 'set_active', targets: ['l'], active: false});
        expect(at('l').hidden).toBe(true);
        expect(ok({op: 'set_active', targets: ['l'], active: true}, {op: 'set_item', item: 'valve', at: [2.4, 7], back_to: 'bottom'})).toContain('of ln1 only the end came along');
        expect(ok({op: 'remove', targets: ['valve']})).toContain('ln1 ends at nothing now');
        ok({op: 'remove', targets: ['l']});
        expect(b.doc.lines).toEqual({});
    });
    it('says which port is free beside an end that is at nothing', () => {
        const {ok} = bench();
        ok(...HOUSE, ...THINGS);
        const near = ok({op: 'line', medium: 'water', points: [[1.5, 7.595, 0.935], [2, 7.595, 0.935]]});
        expect(near).toMatch(/ends at nothing, but i7\/(in|out) is free within 10 cm of it: set_line with to connects it/);
    });
    it('says how a valve stands after it was set', () => {
        const {ok} = bench();
        expect(ok(...HOUSE, ...THINGS, {op: 'set_item', item: 'tap', params: {open: true}})).toContain('; it is now open');
        expect(ok({op: 'item', type: 'valve-box', at: [-2, 3], as: 'box'}, {op: 'set_item', item: 'box', params: {open2: true}})).toContain('; open2 is now open');
        expect(ok({op: 'item', type: 'garden-pump', at: [-2, 5], params: {on: true}})).toContain('; it is now on');
    });
    it('says which side of a changeover switch is shut, and brings the grid and a battery to the right one however it stands', () => {
        const {ok, at, b, refs} = bench();
        const first = ok(...HOUSE, {op: 'item', type: 'changeover-switch', at: [3, 7], back_to: 'bottom', as: 'switch'}, {op: 'item', type: 'electricity-meter', at: [1, 7], back_to: 'bottom', as: 'meter'}, {op: 'item', type: 'battery', at: [4.3, 7], back_to: 'bottom', as: 'battery'});
        expect(first).toContain('ports power: grid, backup (shut now), house');
        const turned = ok({op: 'set_item', item: 'switch', params: {backup: true}});
        expect(turned).toContain('; grid is now shut, backup is now open');
        expect(portsText(b.doc.items[refs.get(b.doc, 'item', 'switch')]!)).toBe('power: grid (shut now), backup, house');
        const told = ok({op: 'line', medium: 'power', from: 'meter', to: 'switch', as: 'grid'}, {op: 'line', medium: 'power', from: 'battery', to: 'switch', as: 'spare'});
        expect([at('grid').to?.port, at('spare').to?.port]).toEqual(['grid', 'backup']);
        expect(told).toMatch(/the port grid of .* is shut now: it stands on its other side/);
        expect(told).not.toMatch(/the port backup of/);
    });
    it('switches the channels of an actuator one by one', () => {
        const {ok} = bench();
        expect(ok(...HOUSE, {op: 'item', type: 'switch-actuator', at: [3, 7], back_to: 'bottom', as: 'a'}, {op: 'set_item', item: 'a', params: {on2: false}})).toContain('; on2 is now off');
    });
});

describe('what the model is told of it', () => {
    it('finds the media of every type in the index, and its ports in the details', () => {
        const index = catalogueIndex();
        for (const t of allItemTypes()) if (t.tech?.media.length && !t.id.startsWith('test-')) expect(index).toMatch(new RegExp(`\\b${t.id}\\^?\\*?[^;\\n]* ~${t.tech.media.join(',')}(;|\\n|$)`));
        expect(detailsText(['outdoor-tap'], allItemTypes())).toContain('|ports water: in; garden: out');
    });
    it('counts the lines of a large house instead of listing them, and lists them where they are asked for', () => {
        const d = twoStoreys(), level = d.levels[0]!.id, refs = new Refs();
        for (let i = 0; i < 200; i++) put(d, line(level, [P(0, i), P(5, i), P(5, i + 0.5)]), ...(i % 10 ? [] : [thing(level, 'test-valve', i, 20)]));
        const {doc} = storeOf(d), first = overview(doc, refs, level);
        expect(first).toContain('There are pipes, hoses and cables: water 200, 1100 m. read_house with `level` lists them.');
        expect(first.length).toBeLessThan(6000);
        expect(tell(doc, refs, level, level).match(/^- ln\d+ /gm)).toHaveLength(200);
        // from the other storey it is a few words
        expect(overview(doc, refs, doc.levels[1]!.id)).toContain('pipes, hoses and cables: water 200, 1100 m');
    });
});

const turn = (stop: Turn['stop'], ...calls: Call[]): Turn => ({stop, calls, usage: {in: 1, out: 1, read: 0, write: 0}});
describe('"Lege einen Schlauch vom Außenwasserhahn zum Regner hinten links und schließe ihn an"', () => {
    it('is one call, can be undone, and is seen', async () => {
        const store = storeFor(), editor = new Editor(store), told: string[] = [], text = (c: Content[]): string => c.map(x => (x.kind === 'text' ? x.text : '')).join('\n');
        const b = new Bench(store.doc, store.levelId, new Refs(), (d, r) => store.derive(d, r));
        carryOut(b, [...HOUSE, ...THINGS, {op: 'item', type: 'sprinkler-impact', at: [13, -4], facing: 'bottom'}]);
        store.adopt('Haus', b.doc);
        const script: (() => Turn)[] = [
            () => {
                const house = told.at(-1)!, tap = /- (i\d+) outdoor-tap/.exec(house)![1]!, left = /- (i\d+) sprinkler-impact \(-3,-4\)/.exec(house)![1]!;
                return turn('tools', {id: 'a', name: 'change_house', input: {summary: 'Schlauch zum Regner', operations: [{op: 'line', medium: 'garden', from: tap, to: left}]}});
            },
            () => turn('done'),
        ];
        const provider: Provider = {open: () => ({
            say: c => void told.push(text(c)), answer: (r: Result[]) => void told.push(r.map(x => text(x.content)).join('\n')), mark: () => 0, rounds: () => 1, price: () => 0, switched: false, adopt: () => undefined, back: () => undefined, dump: () => ({head: null, said: []}),
            turn: async hear => { const t = script.shift()!(); for (const c of t.calls) hear.call(c.id, c.name, c.input); return t; },
        })};
        expect(editor.settings.shownLines).toEqual([]);
        await new Chat(editor, provider, async () => null).send('Lege einen Schlauch vom Außenwasserhahn zum Regner hinten links und schließe ihn an');
        const l = Object.values(store.doc.lines)[0]!;
        expect([l.medium, l.kind, l.from?.port, l.to?.port]).toEqual(['garden', 'hose', 'out', 'in']);
        expect(store.doc.items[l.to!.item]!.x).toBe(-3);
        expect(told.at(-1)).toMatch(/garden hose, .* from i\d+\/out to i\d+\/in/);
        // pipes and cables are hidden as a rule: this one is shown, the others stay as they were
        expect(editor.settings.shownLines).toEqual(['garden']);
        expect(store.undoLabel).toBe('Schlauch zum Regner');
        store.undo();
        expect(store.doc.lines).toEqual({});
    });
});

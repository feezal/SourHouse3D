import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut, OPERATIONS, operationSchema} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {holdKnees} from '../src/model/commands/index.ts';
import {stairStrip} from '../src/geom/stairs.ts';
import {area} from '../src/geom/vec.ts';
import {registerItemType} from '../src/catalog/index.ts';
import {seenSurfaces} from '../src/catalog/surfaces.ts';
import {itemTypeOf} from '../src/io/sh3d-import/item-type.ts';
import {importModel} from '../src/io/sh3d-import/read-asset.ts';
import {namelessTable} from './sh3d-import-home.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';

function bench() {
    const store = new Store(emptyHome()), refs = new Refs();
    for (const r of [reconcileRooms, holdKnees, followRoofs]) store.addReconciler(r);
    const b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r));
    const go = (...ops: Record<string, unknown>[]) => carryOut(b, ops);
    return {store, refs, b, go};
}
const HOUSE = {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 1, attic_knee: 0.8, roof: 'gable', pitch: 42, ridge: 'horizontal', covering: {material: 'roof-tiles', color: '#7a3b2e'}};

describe('the operations of the assistant', () => {
    it('does the same to several, and one thing several times in a row, each with its own answer', () => {
        const {b, go} = bench();
        const r = go(HOUSE, {op: 'opening', type: 'window', at: [1.5, 0.18], width: 0.8, repeat: {times: 3, step: [2, 0]}, as: 'win'}, {op: 'item', type: 'chair-wood', at: [2, 3], facing: 'top', repeat: {times: 4, step: [0.7, 0]}});
        expect(r.lines.filter(l => l.includes('NOT DONE'))).toEqual([]);
        expect(r.lines.map(l => l.split(' ')[0])).toEqual(['1', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4']);
        const chairs = Object.values(b.doc.items);
        expect(chairs.map(c => c.x).toSorted((a, c) => a - c)).toEqual([2, 2.7, 3.4, 4.1]);
        const same = go({op: 'set_opening', opening: ['win1', 'win2', 'nix', 'win3'], height: 1.1}, {op: 'set_opening', opening: 'win2', height: 1.2});
        expect(same).toMatchObject({done: 4, failed: 1});
        expect(same.lines[2]).toMatch(/^1\.3 /);
        const windows = Object.values(b.doc.openings).filter(o => Math.abs(o.width - 0.8) < 1e-9);
        expect(windows.map(o => o.height).toSorted()).toEqual([1.1, 1.1, 1.2]);
        // half a repetition is said to be wrong, not guessed at
        const bad = go({op: 'item', type: 'chair-wood', at: [2, 5], repeat: {times: 3}});
        expect(bad.lines.join()).toContain('repeat');
        expect(go({op: 'set_opening', opening: [], height: 1}).failed).toBe(1);
    });
    it('writes notes down, replaces and removes them, and says when there is no room', () => {
        const {b, go} = bench();
        expect(go({op: 'note', text: 'Bad ist 2,40 m breit,  sagt die Person'}, {op: 'note', text: 'Küche gelb (photo2)'}).lines).toEqual(['1 note: n1 written down', '2 note: n2 written down']);
        go({op: 'note', note: 'n1', text: 'Bad ist 2,45 m breit'}, {op: 'note', note: 'n2'});
        expect(b.doc.notes).toEqual([{id: 'n1', text: 'Bad ist 2,45 m breit'}]);
        expect(go({op: 'note', text: 'x'.repeat(300)}, {op: 'note', note: 'n9', text: 'a'}, {op: 'note'})).toMatchObject({done: 0, failed: 3});
        expect(go(...Array.from({length: 40}, (_, i) => ({op: 'note', text: `Nr. ${i}`})))).toMatchObject({done: 39, failed: 1});
        go(...b.doc.notes!.map(n => ({op: 'note', note: n.id})));
        expect('notes' in b.doc).toBe(false);
    });
    it('builds a house with its roof from outside measures', () => {
        const {b, go} = bench(), r = go(HOUSE);
        expect(r.lines.join('\n')).not.toContain('NOT DONE');
        expect(b.doc.levels.length).toBe(2);
        const roof = Object.values(b.doc.roofs)[0]!;
        expect(roof.edges.filter(e => e.type === 'slope').every(e => e.pitch === 42)).toBe(true);
        const room = Object.values(b.doc.rooms).find(x => x.levelId === b.levelId)!;
        expect(area(room.polygon)).toBeCloseTo((10 - 0.73) * (8 - 0.73), 3);
    });
    it('makes a room with its finishes, a window, a door and furniture against the walls', () => {
        const {b, go} = bench();
        const r = go(HOUSE,
            {op: 'room', x: 0.365, y: 0.365, width: 4, depth: 3.5, name: 'Schlafen', floor: {material: 'parquet', color: '#b98a5a'}, walls: {material: 'paint', color: '#dfe6e0'}, as: 'bed'},
            {op: 'opening', type: 'window', at: [2.3, 0], width: 1.4, height: 1.2, panes: [2, 3], frame_color: '#ffffff', as: 'win'},
            {op: 'opening', type: 'door', at: [4.4, 2], opens_towards: [2, 2], hinge_near: [4.4, 0.5], as: 'door'},
            {op: 'item', type: 'bed-double', at: [1.5, 2], back_to: 'left', as: 'b1'},
            {op: 'set_room', room: 'bed', accents: [{side: 'left', finish: {material: 'paint', color: '#335544'}}]});
        expect(r.lines.join('\n')).not.toContain('NOT DONE');
        const room = Object.values(b.doc.rooms).find(x => x.name === 'Schlafen')!;
        expect(area(room.polygon)).toBeCloseTo(14, 3);
        expect(room.floor).toMatchObject({material: 'parquet', color: '#b98a5a'});
        const bed = Object.values(b.doc.items)[0]!;
        expect(bed.rotation).toBe(270);
        expect(bed.x).toBeCloseTo(0.365 + bed.d / 2, 3);
        const door = Object.values(b.doc.openings).find(o => o.type === 'door')!, w = b.doc.walls[door.wallId]!;
        expect(door.pos).toBeGreaterThan(0);
        expect(w.a.x).toBeCloseTo(w.b.x, 4);
        const text = tell(b.doc, b.refs, b.levelId);
        expect(text).toContain('Schlafen');
    });
    it('leaves no trace of what cannot be done, and does the rest', () => {
        const {b, go} = bench();
        go(HOUSE);
        const before = b.doc;
        const r = go({op: 'item', type: 'no-such', at: [2, 2]}, {op: 'fly'}, {op: 'room', x: 1}, {op: 'opening', type: 'window', at: [5, 4]}, {op: 'item', type: 'sofa-3', at: [3, 3], facing: 'sideways'},
            {op: 'set_room', at: [3, 3], floor: {material: 'gold'}}, {op: 'opening', type: 'window', at: [2, 0], width: 40});
        expect(r).toMatchObject({done: 0, failed: 7});
        expect(b.doc).toBe(before);
        expect(go({op: 'item', type: 'no-such', at: [2, 2]}, {op: 'site', name: 'X'})).toMatchObject({done: 1, failed: 1});
        expect(b.doc.name).toBe('X');
    });
    it('is one step to undo', () => {
        const {store, b, go} = bench(), was = store.doc;
        go(HOUSE, {op: 'item', type: 'sofa-3', at: [3, 3], back_to: 'bottom'});
        store.adopt('Haus', b.doc);
        expect(store.doc).toEqual(b.doc);
        store.undo();
        expect(store.doc).toEqual(was);
        expect(store.canUndo).toBe(false);
    });
    it('says what one would see at once: things in each other, in front of doors', () => {
        const {go} = bench();
        go(HOUSE, {op: 'item', type: 'sofa-3', at: [3, 3], facing: 'bottom', as: 's'});
        expect(go({op: 'item', type: 'sofa-3', at: [3.1, 3], facing: 'bottom'}).lines[0]).toMatch(/NOTE: it stands in i1/);
        expect(go({op: 'opening', type: 'door-front', at: [5, 8]}, {op: 'item', type: 'sofa-3', at: [5, 7], back_to: 'bottom'}).lines[1]).toMatch(/in front of the door-front/);
        expect(go({op: 'item', type: 'sofa-3', at: [3, 4.6], facing: 'top'}).lines[0]).not.toContain('NOTE');
        expect(go({op: 'item', type: 'sofa-3', at: [0.5, 5], facing: 'top'}).lines[0]).toMatch(/in the wall w4/);
    });
    it('builds a stair with turned ends: its first step where it was asked for, its ends and length as said', () => {
        const {b, go, refs} = bench();
        const r = go(HOUSE, {op: 'stair', at: [5, 5], up_towards: 'top', shape: 'winder-ends', enter: 'left', leave: 'straight', length: 4, width: 0.9});
        expect(r.failed).toBe(0);
        const s = Object.values(b.doc.stairs)[0]!;
        expect(s).toMatchObject({x: 5, y: 5, rotation: 0, preset: 'winder-ends', width: 0.9});
        // entered over its left side, going to the top of the plan: it runs to the left
        expect(stairStrip(s)).toMatchObject({rotation: 270, length: 4, bottom: 'left', top: 'straight'});
        expect(tell(b.doc, refs, b.levelId)).toContain('a rectangle 4 long, one gets on left and off straight');
    });
    it('puts a roof on any outline, dormers and windows on it, a stair through the storeys, and the outside', () => {
        const {b, go} = bench();
        const r = go({op: 'walls', points: [[0, 0], [0, 9], [6, 9], [6, 5], [11, 5], [11, 0]], closed: true, line: 'outside', thickness: 0.365}, {op: 'storey', where: 'above', height: 2.4, as: 'og'},
            {op: 'roof', level: 'og', kind: 'hip', pitch: 35, as: 'dach'}, {op: 'dormer', at: [3, 0.8], width: 1.6}, {op: 'roof_window', at: [8, 1]},
            {op: 'stair', at: [2, 6], up_towards: 'top', railing: 'both'}, {op: 'facade', finish: {material: 'brick'}}, {op: 'paint', target: 'dach', surface: 'covering', finish: {material: 'roof-tiles', color: '#333333'}},
            {op: 'ground', kind: 'paving', points: [[6, 5], [11, 5], [11, 9], [6, 9]]}, {op: 'fence', kind: 'hedge', points: [[-3, -3], [14, -3]]}, {op: 'set_storey', level: 'og', name: 'Oben'},
            {op: 'set_wall', wall: 'w1', thickness: 0.4}, {op: 'remove', targets: ['z1']});
        expect(r.failed).toBe(0);
        expect(b.doc.stairs[Object.keys(b.doc.stairs)[0]!]!.rotation).toBe(0);
    });
    it('sets how far apart the bars of railings stand', () => {
        const {b, refs, go} = bench();
        const r = go(HOUSE, {op: 'fence', kind: 'railing', points: [[1, 1], [4, 1]], bar_gap: 0.08, as: 'rail'}, {op: 'fence', kind: 'hedge', points: [[-3, -3], [14, -3]], as: 'hedge'},
            {op: 'stair', at: [2, 6], up_towards: 'top', bar_gap: 0.1, as: 'st'});
        expect(r.failed).toBe(0);
        const rail = () => Object.values(b.doc.barriers).find(x => x.kind === 'railing')!, stair = () => Object.values(b.doc.stairs)[0]!;
        expect([rail().barGap, stair().barGap]).toEqual([0.08, 0.1]);
        expect(tell(b.doc, refs, b.levelId).match(/bar_gap 0\.\d+/g)).toEqual(['bar_gap 0.1', 'bar_gap 0.08']);
        expect(go({op: 'bar_gap', target: 'rail', gap: 0.05}, {op: 'bar_gap', target: 'st', gap: 0.05}).failed).toBe(0);
        expect([rail().barGap, stair().barGap]).toEqual([0.05, 0.05]);
        expect(go({op: 'bar_gap', target: 'hedge', gap: 0.05}, {op: 'bar_gap', target: 'rail', gap: 0.001}, {op: 'fence', kind: 'glass', points: [[1, 1], [4, 1]], bar_gap: 0.1}).failed).toBe(3);
    });
    it('gives doors, windows, railings and eaves boards a material, or a colour alone as before', () => {
        const {b, go} = bench(), oak = {material: 'wood', params: {species: 'oak-white'}};
        const r = go(HOUSE, {op: 'opening', type: 'door-garage', at: [3, 8], leaf: oak, frame_color: '#FFFFFF', as: 'gate'}, {op: 'set_opening', opening: 'gate', handle: {material: 'metal', preset: 'brass'}});
        expect(r.lines.join('\n')).not.toContain('NOT DONE');
        const target = b.refs.name('roof', Object.keys(b.doc.roofs)[0]!);
        expect(go({op: 'paint', target, surface: 'trim', finish: {material: 'wood', preset: 'larch'}}).lines.join('\n')).not.toContain('NOT DONE');
        expect(go({op: 'paint', target, surface: 'cheeks', finish: oak}).lines.join('\n')).toContain('NOT DONE');
        expect(Object.values(b.doc.openings)[0]).toMatchObject({leafColor: oak, frameColor: '#ffffff', handleColor: {material: 'metal', params: {kind: 'brass'}}});
        expect(Object.values(b.doc.roofs)[0]!.fasciaColor).toEqual({material: 'wood', params: {species: 'larch'}});
        const text = tell(b.doc, b.refs, b.levelId);
        expect(text).toContain('frame #ffffff, leaf wood species=oak-white, handle metal kind=brass');
        expect(text).toContain('trim wood species=larch');
    });
    it('has a schema with a text for every operation', () => {
        for (const op of Object.keys(OPERATIONS)) expect(operationSchema(op).required).toContain('op');
    });
});

describe('what is said after an operation', () => {
    const placed = (b: Bench, name: string) => b.doc.items[b.refs.get(b.doc, 'item', name)]!;

    it('does what can be done of an operation, and says what was left out', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'sofa-3', at: [3, 3], facing: 'bottom', as: 's'});
        const red = {material: 'fabric', color: '#aa2222'};
        const r = go({op: 'set_item', item: 's', at: [5, 5], finishes: {fabric: red, shade: red}, light: true, params: {nonsense: 1}});
        expect(r).toMatchObject({done: 1, failed: 0, cut: 1});
        expect(placed(b, 's')).toMatchObject({x: 5, y: 5, finishes: {fabric: red}});
        expect(r.lines[0]).toMatch(/LEFT OUT .*finishes\.shade: sofa-3 has no slot "shade"; it has fabric.*light: sofa-3 is no lamp/);
        expect(r.lines[0]).toMatch(/params\.nonsense/);
        // a new thing too; a place that cannot be had is no half place
        expect(go({op: 'item', type: 'armchair', at: [2, 6], w: 'wide', name: 'X', as: 'c'})).toMatchObject({done: 1, cut: 1});
        expect(placed(b, 'c').name).toBe('X');
        const far = go({op: 'set_item', item: 'c', at: [40, 40], back_to: 'left', name: 'Y'});
        expect(far.lines[0]).toContain('LEFT OUT at, back_to:');
        expect(placed(b, 'c')).toMatchObject({x: 2, y: 6, name: 'Y'});
        expect(go({op: 'set_room', at: [3, 3], name: 'Wohnen', floor: {material: 'gold'}})).toMatchObject({done: 1, cut: 1});
        expect(Object.values(b.doc.rooms).some(x => x.name === 'Wohnen')).toBe(true);
        // of what depends on each other the order does not matter, and nothing of it is still nothing
        expect(go({op: 'set_item', item: 's', finishes: {shade: red}})).toMatchObject({done: 0, failed: 1});
        expect(go({op: 'set_wall', wall: 'w1', finish: {material: 'gold'}, seen_from: [3, 3]})).toMatchObject({done: 0, failed: 1});
    });
    it('raises no alarm at curtains, in plants and in the free corner of a corner sofa', () => {
        const {go, b} = bench();
        go(HOUSE, {op: 'item', type: 'curtain', at: [3, 0.45], facing: 'bottom', as: 'v'}, {op: 'item', type: 'pot-ficus', at: [8, 6], as: 'f'}, {op: 'item', type: 'sofa-corner', at: [5, 4], facing: 'bottom', as: 'e'});
        expect(go({op: 'item', type: 'pot-flowers', at: [3, 0.56], elevation: 0.9}).lines[0]).not.toContain('stands in');
        expect(go({op: 'item', type: 'pot-succulent', at: [8, 6], elevation: 1}).lines[0]).not.toContain('stands in');
        const e = placed(b, 'e'), side = (x: number, y: number) => go({op: 'item', type: 'pouf', at: [e.x + x * (e.w / 2 - 0.3), e.y + y * (e.d / 2 - 0.3)], w: 0.5, d: 0.5}).lines[0]!.includes(' stands in ');
        expect([side(-1, 1), side(1, 1)].filter(Boolean)).toHaveLength(1);
        expect(side(0, -1)).toBe(true);
    });
    it('says when a size is not what the thing is made for', () => {
        const {b, go} = bench();
        go(HOUSE);
        const r = go({op: 'item', type: 'sofa-corner', at: [5, 4], facing: 'bottom', w: 9, as: 'e'});
        expect(placed(b, 'e').w).toBe(9);
        expect(r.lines[0]).toMatch(/NOTE: w 9 is outside what sofa-corner is made for \(2–4\)/);
        expect(go({op: 'set_item', item: 'e', w: 3}).lines[0]).not.toContain('made for');
    });
    it('says when a thing hangs in the air beside what it should stand on', () => {
        const {go} = bench();
        go(HOUSE, {op: 'item', type: 'table-dining', at: [3, 3], facing: 'bottom', as: 't'});
        expect(go({op: 'item', type: 'pot-succulent', on: 't', at: [3.2, 3]}).lines[0]).not.toContain('air');
        expect(go({op: 'item', type: 'pot-succulent', on: 't', at: [6, 6]}).lines[0]).toMatch(/not over i1.*hangs in the air/);
    });
    it('puts another piece in the place of one, which stays the same thing', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'lamp-floor', at: [3, 3], facing: 'left', name: 'Leselampe', as: 'l'});
        const was = placed(b, 'l');
        expect(go({op: 'set_item', item: 'l', type: 'lamp-paper', params: {shape: 'round'}})).toMatchObject({done: 1, failed: 0});
        expect(placed(b, 'l')).toMatchObject({id: was.id, name: 'Leselampe', x: 3, y: 3, rotation: 90, type: 'lamp-paper', w: 0.22, params: {shape: 'round'}});
        expect(go({op: 'set_item', item: 'l', type: 'nothing-like-it'})).toMatchObject({done: 0, failed: 1});
        expect(placed(b, 'l').type).toBe('lamp-paper');
    });
    it('takes along what stands on a thing, turned with it', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: 'table-dining', at: [3, 3], facing: 'bottom', as: 't'}, {op: 'item', type: 'pot-succulent', on: 't', at: [3.5, 3], as: 'p'}, {op: 'item', type: 'pouf', at: [3, 5], as: 'n'});
        const r = go({op: 'set_item', item: 't', at: [6, 4], facing: 'left', h: 0.9}), p = placed(b, 'p'), top = placed(b, 't');
        expect(r.lines[0]).toMatch(/came along: i2/);
        expect([p.x, p.y]).toEqual([6, 4.5]);
        expect(p.elevation).toBeCloseTo(top.h * 1, 2);
        expect(placed(b, 'n')).toMatchObject({x: 3, y: 5});
        expect(go({op: 'set_item', item: 't', name: 'Tisch'}).lines[0]).not.toContain('along');
    });
    it('gives a room the same area everywhere, with a pillar and a drawn room in it', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'walls', points: [[6, 4], [7, 4], [7, 5], [6, 5]], closed: true, thickness: 0.2});
        const outer = Object.values(b.doc.rooms).find(r => r.holes?.length)!;
        b.change(d => { d.rooms['drawn'] = {id: 'drawn', levelId: b.levelId, name: 'Essen', polygon: [{x: 1, y: 1}, {x: 4, y: 1}, {x: 4, y: 3}, {x: 1, y: 3}], auto: false, floor: {material: 'parquet'}, ceiling: {material: 'paint'}}; });
        const name = b.refs.name('room', outer.id), told = new RegExp(`${name} "[^"]*" ([\\d.]+) m²`).exec(tell(b.doc, b.refs, b.levelId))![1]!;
        expect(Number(told)).toBeCloseTo(9.27 * 7.27 - 1.44 - 6, 1);
        expect(go({op: 'set_room', room: name, name: 'Wohnen'}).lines[0]).toContain(` ${told} m²`);
        expect(go({op: 'walls', points: [[20, 0], [22, 0], [22, 2], [20, 2]], closed: true}).lines[0]).toContain(` ${told} m²`);
    });
    it('says that a room under another storey has a ceiling all the same', () => {
        const {go} = bench();
        go(HOUSE);
        expect(go({op: 'set_room', at: [3, 3], open_ceiling: true}).lines[0]).toMatch(/NOTE: a storey lies over it/);
        expect(go({op: 'set_room', at: [3, 3], level: 'L2', open_ceiling: true}).lines[0]).not.toContain('NOTE');
    });
});

describe('the surfaces of an imported model', async () => {
    const made = await importModel('t.zip', namelessTable()), type = itemTypeOf(made.asset, made.model!, made.meta ?? {});
    registerItemType(type);
    const PAINT = {material: 'paint', color: '#224466'};

    it('are told apart by where they are', () => {
        const [top, post, foot] = seenSurfaces(type);
        expect(top).toMatchObject({slot: 'Material__93', high: 1});
        expect(top!.low).toBeGreaterThan(0.85);
        expect(foot).toMatchObject({slot: 'Material__7', low: 0});
        expect(foot!.high).toBeLessThan(0.15);
        expect(post!.slot).toBe('Material__12');
        expect(seenSurfaces(type)).toHaveLength(3);
    });
    it('stand in the description once the model stands in the house, under a short name that is understood', () => {
        const {b, go} = bench();
        b.change(d => { d.assets[made.asset.id] = made.asset; });
        const short = /asset:\w{7}(?= "t")/.exec(tell(b.doc, b.refs, b.levelId))![0];
        expect(tell(b.doc, b.refs, b.levelId)).not.toContain('Material__93');
        go(HOUSE);
        const r = go({op: 'item', type: short, at: [3, 3], facing: 'bottom', as: 't'});
        expect(r.lines[0]).toMatch(/its surfaces: Material__93 #996633 \d+% top, Material__12 #808080 \d+% 10–90% up, Material__7 #1a1a1a \d+% foot/);
        expect(Object.values(b.doc.items)[0]!.type).toBe(type.id);
        expect(tell(b.doc, b.refs, b.levelId)).toMatch(/Material__93 #996633 \d+% top/);
        expect(go({op: 'set_item', item: 't', finishes: {top: PAINT}}).lines[0]).toMatch(/NOT DONE.*Material__93 #996633 \d+% top.*"all"/);
    });
    it('are painted all at once', () => {
        const {b, go} = bench();
        go(HOUSE, {op: 'item', type: type.id, at: [3, 3], facing: 'bottom', as: 't'});
        go({op: 'set_item', item: 't', finishes: {all: PAINT, Material__7: {material: 'metal'}}});
        expect(Object.values(b.doc.items)[0]!.finishes).toMatchObject({Material__93: PAINT, Material__12: PAINT, Material__7: {material: 'metal'}});
    });
});

it('takes a choice among sizes as a number too', () => {
    const {b, go} = bench();
    expect(go({op: 'item', type: 'bin', at: [1, 1], params: {litres: 240, waste: 'bio'}}).lines.join()).not.toContain('LEFT OUT');
    expect(Object.values(b.doc.items)[0]?.params).toMatchObject({litres: '240', waste: 'bio'});
    expect(go({op: 'item', type: 'bin', at: [3, 1], params: {litres: 100}}).lines.join()).toContain('litres');
});

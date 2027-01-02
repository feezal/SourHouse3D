import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut, OPERATIONS, operationSchema} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {dormerFrame, planeAt, roofCover, roofFaces} from '../src/geom/roof.ts';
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
import {openingPlace} from '../src/geom/openings.ts';
import type {Wall} from '../src/model/types.ts';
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
    it('does not take what lies on the roof for something in the walls below it', () => {
        const {go} = bench();
        go(HOUSE, {op: 'walls', points: [[5, 0.3], [5, 7.7]], thickness: 0.1});
        expect(go({op: 'item', type: 'solar-panels', at: [5, 6.5]}).lines[0]).not.toContain('in the wall');
    });
    it('says when nobody gets through a door any more, whichever of the two came last, and is quiet when there is room', () => {
        const {go} = bench(), shelf = {op: 'item', type: 'block', w: 1, d: 0.3, h: 2};
        go(HOUSE, {op: 'walls', points: [[5, 0.3], [5, 7.7]], thickness: 0.1}, {op: 'opening', type: 'door', at: [5, 3], width: 0.9, as: 'd'});
        expect(go({...shelf, at: [5.25, 3], facing: 'right'}).lines[0]).toMatch(/in front of the door \w+, nobody gets through there any more \(0 free, 0\.4 needed\)/);
        const fresh = bench();
        fresh.go(HOUSE, {op: 'walls', points: [[5, 0.3], [5, 7.7]], thickness: 0.1}, {...shelf, at: [5.25, 3.45], facing: 'right'});
        expect(fresh.go({op: 'opening', type: 'door', at: [5, 2.9], width: 0.9, as: 'late'}).lines[0]).toMatch(/NOTE: i1 .*before it: only 0\.5 is left to walk through/);
        expect(fresh.go({op: 'set_opening', opening: 'late', at: [5, 2.3]}).lines[0]).not.toContain('NOTE');
        expect(fresh.go({...shelf, h: 0.05, at: [4.75, 2.3], facing: 'right'}).lines[0]).not.toContain('walk');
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
    it('has the roof cut a wall with a height, unless it is to stand through it', () => {
        const {b, go} = bench();
        go(HOUSE);
        const attic = b.doc.levels[1]!, floor = attic.elevation;
        const top = (wall: string) => Math.max(...new HouseBuilder().build(b.doc).parts.filter(p => p.ref.kind === 'wall' && p.ref.id === wall).flatMap(p => [...p.mesh.positions].filter((_, i) => i % 3 === 1))) - floor;
        // beside the eaves, where the roof begins at 0.8 m
        const r = go({op: 'walls', level: attic.name, points: [[4, 0.365], [4, 2]], height: 2.5}, {op: 'walls', level: attic.name, points: [[6, 0.365], [6, 4]], height: 1.1});
        expect(r.lines.join()).not.toContain('NOTE');
        const [high, low] = Object.values(b.doc.walls).filter(w => w.levelId === attic.id && w.height !== undefined).map(w => w.id) as [string, string];
        // at y = 2 the slope is at 0.8 + 2 · tan 42°, less than the height that was asked for would be at the eaves
        const doc = b.doc, out = new HouseBuilder().build(doc).parts.filter(p => p.ref.kind === 'wall' && p.ref.id === high), cover = roofCover(doc, attic.id);
        for (const p of out) for (let i = 0; i < p.mesh.positions.length; i += 3) {
            expect(p.mesh.positions[i + 1]!).toBeLessThan(cover.at({x: p.mesh.positions[i]!, y: p.mesh.positions[i + 2]!})! + 0.003);
        }
        expect(top(low)).toBeCloseTo(1.1, 2);
        // an outer wall that is made low stays low too, and goes back up when it is told to
        const eave = Object.values(b.doc.walls).find(w => w.levelId === attic.id && w.a.y < 1 && w.b.y < 1)!, gable = Object.values(b.doc.walls).find(w => w.levelId === attic.id && w.a.x < 1 && w.b.x < 1)!, before = top(gable.id);
        const name = (x: string) => b.refs.name('wall', x);
        go({op: 'set_wall', wall: name(gable.id), height: 0.5});
        expect(top(gable.id)).toBeCloseTo(0.5, 2);
        go({op: 'set_wall', wall: name(gable.id), usual_height: true});
        expect(b.doc.walls[gable.id]).toEqual(gable);
        expect(top(gable.id)).toBeCloseTo(before, 6);
        // the one case left is said, with the place and by how much
        const said = go({op: 'set_wall', wall: name(eave.id), height: 2, through_roof: true}).lines[0]!, thick = 0.28 / Math.cos(42 * Math.PI / 180);
        expect(said).toMatch(/NOTE: w\d+ stands [\d.]+ out of the roof at \(/);
        expect(Number(/stands ([\d.]+)/.exec(said)![1])).toBeCloseTo(2 - 0.8 - thick, 1);
        expect(b.doc.walls[eave.id]!.toRoof).toBe(false);
        expect(tell(b.doc, b.refs, attic.id)).toContain('stands out of the roof');
        go({op: 'set_wall', wall: name(eave.id), through_roof: false});
        expect(b.doc.walls[eave.id]).toMatchObject({height: 2, ownHeight: true});
        expect('toRoof' in b.doc.walls[eave.id]!).toBe(false);
        expect(go({op: 'set_wall', wall: name(low), height: 1, usual_height: true}).lines[0]).toContain('LEFT OUT');
    });
    it('paints a long wall in one of its rooms only', () => {
        const {b, go} = bench();
        // the wall at the top runs past two rooms, with a window in each; the one in the middle past two on either side
        go({op: 'walls', points: [[0, 0], [9, 0], [9, 8], [0, 8]], closed: true, line: 'outside', thickness: 0.3}, {op: 'walls', points: [[0.2, 4], [8.8, 4]]}, {op: 'walls', points: [[3, 0.2], [3, 4]]}, {op: 'walls', points: [[6, 4], [6, 7.8]]},
            {op: 'opening', type: 'window', at: [1.5, 0.1]}, {op: 'opening', type: 'window', at: [6, 0.1]}, {op: 'facade', finish: {material: 'brick'}});
        const wall = (y: number) => Object.values(b.doc.walls).filter(w => Math.abs(w.a.y - y) < 0.2 && Math.abs(w.b.y - y) < 0.2);
        const rooms = () => Object.values(b.doc.rooms).map(r => [r.name, area(r.polygon)]), was = rooms(), places = () => Object.values(b.doc.openings).map(o => openingPlace(o, b.doc.walls[o.wallId]!).p.x).toSorted(), at = places();
        const inside = (w: Wall) => (w.a.x < w.b.x ? w.finishRight : w.finishLeft)?.color, outside = (w: Wall) => (w.a.x < w.b.x ? w.finishLeft : w.finishRight)?.material;
        const blue = {material: 'paint', color: '#335577'}, top = b.refs.name('wall', wall(0.15)[0]!.id);
        const r = go({op: 'set_wall', wall: top, finish: blue, seen_from: [1.5, 2], only_this_room: true});
        expect(r.lines[0]).toMatch(/divided where the room ends: w\d+ .*, w\d+ .*; painted: w\d+$/);
        const north = wall(0.15).toSorted((p, q) => p.a.x + p.b.x - q.a.x - q.b.x);
        expect(north.map(inside)).toEqual(['#335577', undefined]);
        expect(north.map(outside)).toEqual(['brick', 'brick']);
        expect(north.map(w => Object.values(b.doc.openings).filter(o => o.wallId === w.id).length)).toEqual([1, 1]);
        expect(rooms()).toEqual(was);
        expect(places().map(x => x.toFixed(4))).toEqual(at.map(x => x.toFixed(4)));
        // a second colour in the same room needs no cut any more
        const count = Object.keys(b.doc.walls).length;
        expect(go({op: 'paint', target: b.refs.name('wall', north[0]!.id), finish: {...blue, color: '#111111'}, seen_from: [1.5, 2], only_this_room: true}).lines[0]).not.toContain('divided');
        expect(Object.keys(b.doc.walls)).toHaveLength(count);
        // from the room below: another cut, at another place, and the other side stays as it is
        const middle = wall(4)[0]!;
        go({op: 'paint', target: b.refs.name('wall', middle.id), finish: blue, seen_from: [8, 6], only_this_room: true});
        const across = wall(4).toSorted((p, q) => p.a.x + p.b.x - q.a.x - q.b.x);
        expect(across).toHaveLength(2);
        expect(across.map(w => [w.finishLeft?.color, w.finishRight?.color].filter(Boolean))).toEqual([[], ['#335577']]);
        expect(rooms()).toEqual(was);
        for (const bad of [{seen_from: [1, -3]}, {seen_from: [8, 7]}, {}]) expect(go({op: 'paint', target: top, finish: blue, only_this_room: true, ...bad}).failed).toBe(1);
        expect(go({op: 'paint', target: top, finish: blue, seen_from: [8, 2]}).failed).toBe(0);
    });
    it('says which room an operation opened or closed, and which two became one', () => {
        const {b, go} = bench();
        go({op: 'walls', points: [[0, 0], [9, 0], [9, 8], [0, 8]], closed: true, line: 'outside', thickness: 0.3}, {op: 'walls', points: [[4, 0.2], [4, 7.8]], as: 'mid'}, {op: 'set_room', at: [2, 2], name: 'Bad'}, {op: 'set_room', at: [6, 2], name: 'Flur'});
        const gone = go({op: 'remove', targets: ['mid']}).lines[0]!;
        expect(gone).toMatch(/1 removed — NOTE: the room r\d+ "Bad" is one with r\d+ "Flur" now: its floor, ceiling and name are gone$/);
        const right = b.refs.name('wall', Object.values(b.doc.walls).find(w => w.a.x > 8 && w.b.x > 8)!.id);
        expect(go({op: 'set_wall', wall: right, thickness: 0.24}).lines[0]).not.toContain('room');
        expect(go({op: 'remove', targets: [right]}).lines[0]).toMatch(/NOTE: the room r\d+ "Flur" is not closed any more: its floor, ceiling and name are gone$/);
        const again = go({op: 'walls', points: [[8.85, 0.15], [8.85, 7.85]], thickness: 0.3}).lines[0]!;
        expect(again.match(/around/g)).toHaveLength(1);
        // the same room again: it has its name back, and so has the other one when the wall between them stands again
        expect(again).toMatch(/; closed again, with name, floor and ceiling as before: r\d+ "Flur"$/);
        expect(go({op: 'walls', points: [[4, 0.2], [4, 7.8]]}).lines[0]).toMatch(/; closed again, with name, floor and ceiling as before: r\d+ "Bad"$/);
        expect(Object.values(b.doc.rooms).map(r => r.name).toSorted()).toEqual(['Bad', 'Flur']);
        // a wall that comes to stand in a room by another way than `walls`
        expect(go({op: 'room', x: 0.3, y: 0.3, width: 2, depth: 2}).lines[0]).toMatch(/new room|r\d+ /);
        // a storey takes its rooms along: nothing to say
        go({op: 'storey', where: 'above', as: 'og'});
        expect(go({op: 'remove', targets: ['og']}).lines[0]).toBe('1 remove: 1 removed');
    });
    it('roofs a narrow strip, and says what is wrong with an outline that cannot be roofed', () => {
        const {b, go} = bench(), strip = (w: number, d: number) => [[0, 0], [w, 0], [w, d], [0, d]];
        expect(go({op: 'roof', kind: 'shed', points: strip(0.3, 1.2), low_side: 'left', pitch: 20}).lines[0]).toMatch(/^1 roof: roof1 shed/);
        const r = Object.values(b.doc.roofs)[0]!, faces = roofFaces(r, 0);
        expect(faces).toHaveLength(1);
        expect(area(faces[0]!.polygon)).toBeCloseTo(0.36, 6);
        for (const kind of ['gable', 'hip', 'flat', 'pyramid', 'halfhip', 'mansard']) expect(go({op: 'roof', kind, points: strip(0.3, 1.2)}).failed, kind).toBe(0);
        const why = (...points: number[][]) => go({op: 'roof', kind: 'shed', points}).lines[0]!.replace('1 roof: NOT DONE — ', '');
        expect(why(...strip(0.1, 0.1))).toBe('points: they enclose 0.01 m², 0.1 m wide; a roof needs at least 0.03 m² and a width of 0.05 m');
        expect(why(...strip(0.02, 3))).toBe('points: they enclose 0.06 m², 0.02 m wide; a roof needs at least 0.03 m² and a width of 0.05 m');
        expect(why([0, 0], [1, 0], [1, 0])).toMatch(/^points: they are fewer than three different places/);
        expect(why([0, 0], [4, 3], [4, 0], [0, 3])).toBe('points: the line (0,0)–(4,3) crosses (4,0)–(0,3); give them in the order around the outline');
        expect(go({op: 'roof', kind: 'shed'}).lines[0]).toBe('1 roof: NOT DONE — there are no closed outer walls on L1; give points');
        expect(go({op: 'walls', points: [[3, 3], [3, 3]]}).lines[0]).toContain('these points lie too near to each other');
        go({op: 'walls', points: [[3, 3], [6, 3]], as: 'there'});
        expect(go({op: 'walls', points: [[3, 3], [6, 3]]}).lines[0]).toMatch(/there are walls at all those places already: w\d+$/);
    });
    it('makes a lean-to roof over an outline with a notch one plane, whichever way it is asked for', () => {
        const points = [[0, 0], [1, 0], [1, 0.5], [5, 0.5], [5, 0], [6, 0], [6, 4], [0, 4]], {b, go} = bench();
        const r = go({op: 'roof', kind: 'shed', points, low_side: 'top', pitch: 35, eave: 2.5, as: 'a'}, {op: 'roof', kind: 'flat', points, as: 'b'}, {op: 'set_roof', roof: 'b', kind: 'shed', low_side: 'top', pitch: 35, eave: 2.5}, {op: 'roof', kind: 'shed', points, pitch: 35, eave: 2.5});
        expect(r.failed).toBe(0);
        const roofs = Object.values(b.doc.roofs);
        expect(roofs).toHaveLength(3);
        for (const f of roofs.slice(0, 2).flatMap(x => roofFaces(x, 0))) for (const p of f.polygon) expect(planeAt(f.plane, p)).toBeCloseTo(2.5 + p.y * Math.tan((35 * Math.PI) / 180), 6);
        expect(new Set(roofFaces(roofs[2]!, 0).map(f => JSON.stringify(f.plane))).size).toBe(1);
        expect(go({op: 'dormer', at: [3, 1.2], roof: 'a', kind: 'shed', width: 2}).failed).toBe(0);
        const d = dormerFrame(Object.values(b.doc.dormers)[0]!, roofs[0]!, 0)!;
        expect((d.f0.x + d.f1.x) / 2).toBeCloseTo(3, 3);
    });
    it('lets walls be named in the same step, in the order of the points', () => {
        for (const points of [[[0, 0], [9, 0], [9, 8], [0, 8]], [[0, 0], [0, 8], [9, 8], [9, 0]]]) {
            const {b, go} = bench(), r = go({op: 'walls', points, closed: true, line: 'outside', thickness: 0.3, as: 'aus'}, {op: 'walls', points: [[4, 0.2], [4, 7.8]], as: 'mid'}, {op: 'set_wall', wall: ['mid', 'aus1'], finish: {material: 'paint', color: '#112233'}, seen_from: [2, 4]});
            expect(r.failed).toBe(0);
            expect(r.lines[0]).toMatch(/walls aus1 = w\d+ .*, aus2 = w\d+ .*, aus4 = w\d+/);
            points.forEach((p, i) => {
                const w = b.doc.walls[b.refs.get(b.doc, 'wall', `aus${i + 1}`)]!, q = points[(i + 1) % 4]!, near = (s: {x: number; y: number}, t: number[]) => Math.hypot(s.x - t[0]!, s.y - t[1]!) < 0.3;
                expect((near(w.a, p) && near(w.b, q)) || (near(w.a, q) && near(w.b, p)), `aus${i + 1}`).toBe(true);
            });
        }
        const {b, go} = bench();
        go({op: 'walls', points: [[0, 0], [4, 0], [4, 3], [9, 3]], as: 'x'});
        expect([1, 2, 3].map(i => b.doc.walls[b.refs.get(b.doc, 'wall', `x${i}`)]!.thickness)).toEqual([0.115, 0.115, 0.115]);
        expect(go({op: 'walls', points: [[0, 5], [4, 5]], as: 'H1'}).failed).toBe(1);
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

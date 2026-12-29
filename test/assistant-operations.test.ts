import {describe, expect, it} from 'vitest';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut, OPERATIONS, operationSchema} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {holdKnees} from '../src/model/commands/index.ts';
import {stairStrip} from '../src/geom/stairs.ts';
import {area} from '../src/geom/vec.ts';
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
    it('has a schema with a text for every operation', () => {
        for (const op of Object.keys(OPERATIONS)) expect(operationSchema(op).required).toContain('op');
    });
});

import {expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {dormerFrame, planeAt, roofFaces, roofPreset} from '../src/geom/roof.ts';
import {area, boundsOf} from '../src/geom/vec.ts';
import {addHouseBlock, addWallChain, setFootprint} from '../src/model/commands/index.ts';
import type {Roof} from '../src/model/types.ts';
import {pick} from '../src/plan2d/pick.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

/** a house with an attic, and a porch of three walls against its east wall */
function start(): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    e.store.update('house', d => {
        addHouseBlock(d, {x: 0, y: 0, w: 11, h: 8}, {full: 1, knee: 0.8, roof: 'hip'});
        const x = 11 - 0.1825, id = d.levels[0]!.id;
        for (const [a, b] of [[{x, y: 3}, {x: 12.6, y: 3}], [{x: 12.6, y: 3}, {x: 12.6, y: 5.5}], [{x: 12.6, y: 5.5}, {x, y: 5.5}]] as const) addWallChain(d, id, [a, b], {thickness: 0.115});
    });
    return e;
}
const at = (x: number, y: number): PlanPointer => ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0});
const roofs = (e: Editor): Roof[] => Object.values(e.store.doc.roofs);
/** which way the free gable looks */
const gables = (r: Roof) => r.edges.flatMap((x, i) => { const a = r.footprint[i]!, b = r.footprint[(i + 1) % r.footprint.length]!; return x.type === 'gable' && Math.abs(a.x - b.x) < 1e-6 ? [Math.round(a.x * 100) / 100] : []; });

it('a click in the porch roofs the porch, its gable away from the house', () => {
    const e = start();
    expect(e.store.levelId).toBe(e.store.doc.levels[0]!.id);
    e.setTool('roof', {preset: 'gable'});
    for (const t of ['move', 'down', 'up'] as const) e.pointer(t, at(11.8, 4.2));
    expect(roofs(e)).toHaveLength(2);
    const r = roofs(e)[1]!, b = boundsOf(r.footprint)!;
    expect(r.footprint).toHaveLength(4);
    expect([b.minX, b.maxX, b.minY, b.maxY]).toEqual([11, 12.6575, 2.9425, 5.5575].map(v => expect.closeTo(v, 3)));
    expect(area(r.footprint)).toBeLessThan(5);
    expect(gables(r).toSorted((x, y) => x - y)).toEqual([11, 12.66]);
    expect(r.eave).toBeCloseTo(2.5, 4);
});
it('a pull that begins on the house draws a roof of its own, seen from the first pixels on', () => {
    const e = start();
    e.setTool('roof', {preset: 'gable'});
    e.pointer('move', at(10.95, 2.95));
    e.pointer('down', at(10.95, 2.95));
    e.pointer('move', at(11.6, 4));
    expect(e.tool!.overlay!().some(s => s.type === 'line' && s.closed)).toBe(true);
    e.pointer('move', at(12.65, 5.55));
    e.pointer('up', at(12.65, 5.55));
    expect(roofs(e)).toHaveLength(2);
    expect(gables(roofs(e)[1]!)).toHaveLength(2);
    expect(e.store.selection[0]!.kind).toBe('roof');
});
it('a click on the house gives its roof another form; where all is covered nothing is built, and it is said', () => {
    const e = start();
    e.setTool('roof', {preset: 'gable'});
    for (const t of ['move', 'down', 'up'] as const) e.pointer(t, at(5, 4));
    expect(roofs(e)).toHaveLength(1);
    e.store.update('lock', d => { Object.values(d.roofs)[0]!.locked = true; });
    e.setTool('roof', {preset: 'gable'});
    for (const t of ['move', 'down'] as const) e.pointer(t, at(5, 4));
    expect(e.hud!.note).toMatch(/darüber|above/);
    e.pointer('up', at(5, 4));
    expect(roofs(e)).toHaveLength(1);
});
it('a roof is taken by its lines, over the wall below them', () => {
    const e = start();
    e.setTool('roof', {preset: 'gable'});
    for (const t of ['move', 'down', 'up'] as const) e.pointer(t, at(11.8, 4.2));
    const id = roofs(e)[1]!.id, o = {tolerance: 0.1, furniture: true, roof: true, selection: []}, level = e.store.levelId;
    // the eaves 0.5 m out; the ridge once it is drawn: with a roof tool, or with the roof in hand
    expect(pick(e.store.doc, level, {x: 11.8, y: 4.27}, o)).toMatchObject({kind: 'room'});
    expect(pick(e.store.doc, level, {x: 11.8, y: 4.27}, {...o, roofsInHand: 'all'})).toMatchObject({kind: 'roof', id});
    expect(pick(e.store.doc, level, {x: 11.8, y: 4.27}, {...o, roofsInHand: new Set([id])})).toMatchObject({kind: 'roof', id});
    expect(pick(e.store.doc, level, {x: 11.8, y: 2.5}, o)).toMatchObject({kind: 'roof', id});
    expect(pick(e.store.doc, level, {x: 12.6, y: 3.5}, o)).toMatchObject({kind: 'wall'});
    expect(pick(e.store.doc, level, {x: 11.8, y: 4.27}, {...o, roof: false})).toMatchObject({kind: 'room'});
});
it('the side whose row is hovered in the panel lights up', () => {
    const e = start(), id = roofs(e)[0]!.id;
    e.setTool('select');
    e.store.select([{kind: 'roof', id}]);
    const n = e.tool!.overlay!().length;
    e.store.setHover({kind: 'roof', id, part: 'edge-1'});
    expect(e.tool!.overlay!()).toHaveLength(n + 1);
});

it('on a lean-to roof with a notch a dormer finds its place over the notch too, and stays there when the eave is pulled', () => {
    const notch = [[0, 0], [1, 0], [1, 0.5], [5, 0.5], [5, 0], [6, 0], [6, 4], [0, 4]].map(([x, y]) => ({x: x! + 20, y: y! + 20})), e = start();
    e.store.update('roof', d => { d.roofs.r = {id: 'r', levelId: d.levels[0]!.id, footprint: notch, ...roofPreset('shed', notch, {pitch: 35, eaveEdge: 2}), eave: 2.5, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}}; });
    for (const x of [20.9, 23, 24.6]) {
        e.setTool('dormer', {kind: 'flat'});
        for (const t of ['move', 'down', 'up'] as const) e.pointer(t, {...at(x, 20.9), alt: true});
        const d = Object.values(e.store.doc.dormers).at(-1)!, f = () => dormerFrame(e.store.doc.dormers[d.id]!, e.store.doc.roofs.r!, 0)!, mid = () => (f().f0.x + f().f1.x) / 2;
        expect(mid()).toBeCloseTo(Math.max(20.9, x), 1);
        const was = f();
        e.store.update('pull', doc => { setFootprint(doc, doc.roofs.r!, doc.roofs.r!.footprint.map((p, i) => (i < 2 ? {x: p.x, y: 20.3} : {...p}))); });
        expect(e.store.doc.roofs.r!.edges[0]!.type).toBe('gable');
        expect(f().f0.x).toBeCloseTo(was.f0.x, 3);
        expect(f().f0.y).toBeCloseTo(was.f0.y, 3);
        e.store.undo();
        e.store.undo();
    }
    expect(Object.keys(e.store.doc.dormers)).toEqual([]);
});
it('a lean-to roof with a notch stays one plane whichever of its edges is pulled', () => {
    const notch = [[0, 0], [1, 0], [1, 0.5], [5, 0.5], [5, 0], [6, 0], [6, 4], [0, 4]].map(([x, y]) => ({x: x! + 20, y: y! + 20})), T = Math.tan((35 * Math.PI) / 180);
    for (const [i, by] of [[0, 0.3], [0, 0.8], [0, -0.4], [2, 0.4], [2, -1], [4, 0.2], [6, 1]] as const) {
        const e = start();
        e.store.update('roof', d => { d.roofs.r = {id: 'r', levelId: d.levels[0]!.id, footprint: notch, ...roofPreset('shed', notch, {pitch: 35, eaveEdge: 2}), eave: 2.5, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}}; });
        e.store.select([{kind: 'roof', id: 'r'}]);
        e.setTool('select');
        const a = notch[i]!, b = notch[i + 1]!, x = (a.x + b.x) / 2, own = {handle: `edge:${i}`, hit: {kind: 'roof' as const, id: 'r'}, alt: true};
        e.pointer('down', {...at(x, a.y), ...own});
        e.pointer('move', {...at(x, a.y + by), ...own});
        const mid = e.store.doc.roofs.r!;
        e.pointer('up', {...at(x, a.y + by), ...own});
        const r = e.store.doc.roofs.r!;
        expect(r.footprint[i]!.y - a.y, `edge ${i}`).toBeCloseTo(by, 3);
        expect(mid.edges).toEqual(r.edges);
        const low = r.footprint[r.edges.findIndex(x => x.type === 'slope')]!.y, faces = roofFaces(r, 0);
        expect(faces.reduce((s, f) => s + area(f.polygon), 0)).toBeCloseTo(area(r.footprint), 6);
        for (const f of faces) for (const p of f.polygon) expect(planeAt(f.plane, p)).toBeCloseTo(2.5 + (p.y - low) * T, 6);
    }
});

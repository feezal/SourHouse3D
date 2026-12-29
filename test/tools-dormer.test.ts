import {expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {dormerFrame, roofSurfaces} from '../src/geom/roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {addHouseBlock, addWallChain} from '../src/model/commands/index.ts';
import type {Dormer, DormerKind} from '../src/model/types.ts';
import {pick} from '../src/plan2d/pick.ts';
import {registerTools} from '../src/tools/index.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';

/** 10 × 8 with an attic under a gable roof of 38° whose ridge runs along x at y = 4; the plan shows the attic */
function start(): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8, roof: 'gable'}));
    e.store.setLevel(Object.values(e.store.doc.roofs)[0]!.levelId);
    return e;
}
const at = (x: number, y: number, handle: string | null = null, hit: PlanPointer['hit'] = null): PlanPointer =>
    ({p: {x, y}, hit, handle, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0});
const roof = (e: Editor) => Object.values(e.store.doc.roofs)[0]!;
const dormer = (e: Editor): Dormer => Object.values(e.store.doc.dormers)[0]!;
function withDormer(y = 7.4, kind: DormerKind = 'gable'): Editor {
    const e = start();
    e.setTool('dormer', {kind});
    e.pointer('move', at(5, y));
    e.pointer('up', at(5, y));
    return e;
}
const frame = (e: Editor) => dormerFrame(dormer(e), roof(e), e.store.doc.levels.find(l => l.id === roof(e).levelId)!.elevation)!;
const grips = (e: Editor) => new Map((e.tool!.overlay!() as (OverlayShape & {type: 'handle'})[]).filter(s => s.type === 'handle').map(s => [s.id, s.p]));
function pull(e: Editor, id: string, dx: number, dy: number): void {
    const p = grips(e).get(id)!;
    e.pointer('down', at(p.x, p.y, id));
    e.pointer('move', at(p.x + dx / 2, p.y + dy / 2, id));
    e.pointer('move', at(p.x + dx, p.y + dy, id));
    e.pointer('up', at(p.x + dx, p.y + dy, id));
}

it('a selected dormer is pulled at its sides, its front and its height', () => {
    const e = withDormer(), d0 = dormer(e);
    expect([...grips(e).keys()].toSorted()).toEqual(['eave', 'front', 'size:+', 'size:-']);
    const right = [...grips(e)].filter(([k]) => k.startsWith('size')).toSorted((a, b) => b[1].x - a[1].x)[0]![0];
    const span = (d: Dormer) => { const f = frame(e); return [f.f0.x, f.f1.x].toSorted((a, b) => a - b).concat(d.width); };
    const [left] = span(d0);
    pull(e, right, 0.4, 0);
    expect(dormer(e).width).toBeCloseTo(d0.width + 0.4, 3);
    // the other side stays, and so do the cheeks beside the window
    expect(span(dormer(e))[0]).toBeCloseTo(left!, 3);
    expect(dormer(e).width - dormer(e).window!.width).toBeCloseTo(d0.width - d0.window!.width, 3);
    pull(e, 'front', 0, 5);
    expect(dormer(e)).toMatchObject({setback: 0, eave: d0.eave});
    // inwards it ends where the tiles would reach its eaves
    pull(e, 'front', 0, -6);
    expect(frame(e).low).toBe(false);
    expect(frame(e).minEave).toBeCloseTo(d0.eave, 3);
    pull(e, 'eave', 0, -30);
    expect(frame(e).over).toBe(0);
    pull(e, 'eave', 0, 30);
    expect(dormer(e).eave).toBeCloseTo(frame(e).minEave, 3);
});

it('its area takes the dormer, not the room below', () => {
    const e = withDormer(), {doc} = e.store, l = roof(e).levelId, f = frame(e), p = {x: 5, y: f.f0.y - 0.6}, o = {tolerance: 0.1, furniture: true, roof: true};
    const ref = {kind: 'dormer' as const, id: dormer(e).id};
    expect(pick(doc, l, p, {...o, selection: []})).toMatchObject(ref);
    expect(pick(doc, l, p, {...o, selection: [ref]})).toMatchObject(ref);
    expect(pick(doc, l, p, {...o, roof: false, selection: []})?.kind).toBe('room');
    expect(pick(doc, l, {x: 2, y: 5}, {...o, selection: []})?.kind).toBe('room');
});

it.each(['gable', 'hip', 'shed', 'flat'] as const)('under a flatter roof a %s dormer ends at the ridge and keeps the measures it was given', kind => {
    const e = withDormer(7.4, kind), d0 = dormer(e);
    expect(frame(e).over).toBe(0);
    e.store.update('pitch', d => { for (const x of Object.values(d.roofs)[0]!.edges) x.pitch = 20; });
    expect(dormer(e)).toEqual(d0);
    expect(frame(e).over).toBeGreaterThan(0.1);
    for (const f of roofSurfaces(e.store.doc).top) if (f.body.dormer) for (const r of f.regions) for (const p of r.outer) expect(p.y).toBeGreaterThan(4 - 1e-6);
});

it('up the slope a dormer stops below the ridge, when it is placed and when it is dragged', () => {
    const e = withDormer(4.3);
    expect(frame(e).over).toBe(0);
    const e2 = withDormer(), ref = {kind: 'dormer' as const, id: dormer(e2).id};
    e2.pointer('down', at(5, 6.5, null, ref));
    e2.pointer('move', at(5, 5, null, ref));
    e2.pointer('move', at(5, 3.5, null, ref));
    e2.pointer('up', at(5, 3.5, null, ref));
    expect(dormer(e2).setback).toBeGreaterThan(0.6);
    expect(frame(e2).over).toBe(0);
});

it('a door in a partition across the slope stops where it still has its full height', () => {
    const e = start(), l = roof(e).levelId;
    e.store.update('wall', d => void addWallChain(d, l, [{x: 5, y: 0.2}, {x: 5, y: 7.8}], {thickness: 0.115}));
    e.setTool('opening', {type: 'door'});
    const y0 = Array.from({length: 60}, (_, i) => 6.6 - i * 0.02).find(y => {
        e.pointer('move', at(5, y));
        return e.tool!.hud!()?.note?.includes('volle Höhe') || e.tool!.hud!()?.note?.includes('full height');
    });
    expect(y0).toBeDefined();
    e.pointer('up', at(5, y0!));
    const o = Object.values(e.store.doc.openings).find(x => x.type === 'door')!;
    expect(e.model.fitted.has(o.id)).toBe(false);
    // two centimetres further out it is cut
    const w = e.store.doc.walls[o.wallId]!, out = (w.b.y > w.a.y ? 1 : -1) * 0.02;
    e.store.update('further', d => void (d.openings[o.id]!.pos += out));
    expect(e.model.fitted.get(o.id)).toBeTruthy();
});

it('on the overhang a roof window still finds its slope', () => {
    const e = start();
    e.setTool('roofwindow');
    e.pointer('move', at(3.3, 8.3));
    expect(e.tool!.hud!()).toMatchObject({note: ''});
    expect(e.tool!.hud!()!.fields!.map(f => f.id)).toContain('along');
    e.pointer('move', at(5, 12));
    expect(e.tool!.hud!()!.note).not.toBe('');
});

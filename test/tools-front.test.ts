// A window goes into the front of a dormer as it goes into a wall: the same tool, the same pulls, numbers, copies and keys.
import {expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {selectionText} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {type DormerFace, dormerFace, pointedAt, builtAs} from '../src/geom/dormer-windows.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock, finishAt, measuresOf, paintSurface} from '../src/model/commands/index.ts';
import {dormerWindows} from '../src/model/doc.ts';
import type {Dormer, DormerWindow, EntityRef} from '../src/model/types.ts';
import {pick} from '../src/plan2d/pick.ts';
import {registerTools} from '../src/tools/index.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';

const WINDOW: DormerWindow = {width: 0.8, height: 1, sashes: 1};
/** 10 × 8, a dormer 3 m wide on the slope to the south; seen from there right is +x */
function start(more: Partial<Dormer> = {}): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8, roof: 'gable', pitch: 45}));
    const roof = Object.values(e.store.doc.roofs)[0]!;
    e.store.setLevel(roof.levelId);
    const edge = roof.edges.findIndex((x, i) => x.type === 'slope' && roof.footprint[i]!.y > 7);
    e.store.update('dormer', d => { d.dormers['d'] = {id: 'd', roofId: roof.id, edge, along: 5, setback: 0.3, width: 3, eave: 2.7, kind: 'gable', pitch: 45, window: {...WINDOW, at: -0.7}, ...more}; });
    return e;
}
const wins = (e: Editor) => dormerWindows(e.store.doc.dormers['d']!);
const face = (e: Editor): DormerFace => dormerFace(e.store.doc, 'd')!;
const base = {shift: false, alt: false, ctrl: false, button: 0, pxPerM: 100};
const flat = (e: Editor, u: number, handle: string | null = null, hit: EntityRef | null = null, out = -0.07): PlanPointer => {
    const f = face(e), p = {x: f.mid.x + f.right.x * u + f.out.x * out, y: f.mid.y + f.right.y * u + f.out.y * out};
    return {...base, p, hit, handle, view: '2d', clientX: p.x * 100, clientY: p.y * 100};
};
/** in 3D from outside, square to the front */
const seen = (e: Editor, u: number, z: number, hit: EntityRef | null = {kind: 'dormer', id: 'd', part: 'cheeks'}, handle: string | null = null): PlanPointer => {
    const f = face(e), at = {x: f.mid.x + f.right.x * u, y: f.mid.y + f.right.y * u}, h = f.floor + z;
    return {
        ...base, p: {x: at.x - f.out.x * 3, y: at.y - f.out.y * 3}, hit, handle, view: '3d', world: [at.x, h, at.y], ray: {origin: [at.x + f.out.x * 10, h, at.y + f.out.y * 10], dir: [-f.out.x, 0, -f.out.y]},
        clientX: u * 100, clientY: -z * 100,
    };
};
const click = (e: Editor, p: PlanPointer): void => { for (const k of ['move', 'down', 'up'] as const) e.pointer(k, p); };
function drag(e: Editor, a: PlanPointer, b: PlanPointer): void {
    e.pointer('down', a);
    e.pointer('move', b);
    e.pointer('up', b);
}

it('the window tool sets one into the front, on the plan and in 3D, and it is selected then', () => {
    for (const at of [flat, (e: Editor, u: number) => seen(e, u, 1.8)]) {
        const e = start();
        e.setTool('opening', {type: 'window', sashes: 1, width: 0.8});
        e.pointer('move', at(e, 0.72));
        // it is there before one clicks, and caught where the piers at the corners are the same
        expect(wins(e)).toHaveLength(2);
        expect(e.tool!.hud!()!.fields.map(f => f.id).toSorted()).toEqual(['left', 'right', 'width']);
        e.pointer('move', at(e, 0.66));
        e.pointer('up', at(e, 0.66));
        expect(wins(e)[0]).toEqual({...WINDOW, at: -0.7});
        expect(wins(e)[1]).toMatchObject({id: 'w2', at: 0.7, width: 0.8, sashes: 1});
        expect(e.store.selection).toEqual([{kind: 'dormerWindow', id: 'd:w2'}]);
        expect(Object.keys(e.store.doc.openings)).toEqual([]);
        e.store.undo();
        expect(wins(e)).toEqual([{...WINDOW, at: -0.7}]);
    }
});

it('a distance that is typed counts, and beside the front, on a cheek or on the roof there is nothing', () => {
    const e = start();
    e.setTool('opening', {type: 'window', sashes: 1, width: 0.6});
    e.pointer('move', seen(e, 0.6, 1.8));
    e.tool!.hud!()!.set!('right', 0.3);
    e.tool!.hud!()!.done!();
    // 0.3 m from the corner of the front at 1.5 m
    expect(wins(e)[1]).toMatchObject({at: 0.9, width: 0.6});
    const e2 = start();
    e2.setTool('opening', {type: 'window'});
    e2.pointer('move', seen(e2, 0.6, 1.8));
    expect(wins(e2)).toHaveLength(2);
    for (const hit of [{kind: 'dormer', id: 'd', part: 'covering'}, {kind: 'roof', id: 'x', part: 'covering'}] as EntityRef[]) {
        e2.pointer('move', seen(e2, 0.6, 1.8, hit));
        expect(wins(e2), hit.kind).toHaveLength(1);
    }
    e2.setTool('opening', {type: 'door'});
    e2.pointer('move', seen(e2, 0.6, 1.8));
    expect(wins(e2)).toHaveLength(1);
    expect(e2.tool!.hud!()!.note).toMatch(/Gaube|dormer/);
});

it('where the front is full of one that stands by itself they move together; one with a place of its own is left alone', () => {
    const e = start({window: {width: 2.4, height: 1, sashes: 2}});
    e.setTool('opening', {type: 'window'});
    e.pointer('move', seen(e, 0.4, 1.8));
    expect(e.tool!.hud!()!.fields).toMatchObject([{id: 'width', value: 1.23}]);
    click(e, seen(e, 0.4, 1.8, {kind: 'dormerWindow', id: 'd:w1', part: 'leaf'}));
    expect(wins(e).map(w => [w.id, w.at, w.width])).toEqual([[undefined, undefined, 1.23], ['w2', undefined, 1.23]]);
    const e2 = start({window: {width: 2.4, height: 1, sashes: 2, at: 0.01}});
    e2.setTool('opening', {type: 'window'});
    click(e2, seen(e2, 0.4, 1.8));
    expect(wins(e2)).toEqual([{width: 2.4, height: 1, sashes: 2, at: 0.01}]);
});

it('the next one is like its neighbour: as large, at the same sill, with the same bars', () => {
    const like = {width: 0.7, height: 0.8, sill: 1.7, sashes: 1, panes: [2, 2] as [number, number], frameColor: '#224466'}, e = start({window: {...like, at: -0.8}});
    e.setTool('opening');
    click(e, seen(e, 0.79, 1.8));
    expect(wins(e)[1]).toEqual({...like, id: 'w2', at: 0.8});
    expect(face(e).places.every(p => !p.limited)).toBe(true);
});

it('a window is slid along the front and stops at its neighbour; its sides, sill and head are pulled, the rest stays', () => {
    const e = start({moreWindows: [{...WINDOW, id: 'w2', at: 0.6}]}), one: EntityRef = {kind: 'dormerWindow', id: 'd:w2'};
    e.setTool('select');
    drag(e, seen(e, 0.6, 1.8, one), seen(e, 0.8, 1.8, one));
    expect(e.store.selection[0]).toMatchObject(one);
    expect(wins(e).map(w => w.at)).toEqual([-0.7, 0.8]);
    drag(e, seen(e, 0.8, 1.8, one), seen(e, -0.3, 1.8, one));
    // 5 cm stay between them
    expect(wins(e)[1]!.at).toBeCloseTo(0.15, 3);
    const grips = new Map((e.tool!.overlay!() as (OverlayShape & {type: 'handle'})[]).filter(s => s.type === 'handle').map(s => [s.id, s]));
    expect([...grips.keys()].toSorted()).toEqual(['head', 'sill', 'size:+', 'size:-']);
    drag(e, seen(e, 0.55, 1.8, one, 'size:+'), seen(e, 0.87, 1.8, one, 'size:+'));
    expect(wins(e)[1]).toMatchObject({width: 1.1, at: 0.3});
    const {sill} = face(e).places[1]!.built!;
    drag(e, seen(e, 0.3, sill, one, 'sill'), seen(e, 0.3, sill + 0.2, one, 'sill'));
    expect(wins(e)[1]!.height).toBeCloseTo(0.8, 1);
    // into the gable, where its corners still have room
    drag(e, seen(e, 0.3, 2.6, one, 'head'), seen(e, 0.3, 9, one, 'head'));
    const top = wins(e)[1]!.sill! + wins(e)[1]!.height;
    expect(top).toBeGreaterThan(2.7);
    expect(face(e).places[1]!.limited).toBe(false);
    expect(wins(e)[0]).toEqual({...WINDOW, at: -0.7});
    // on the plan too, and with the arrow keys
    e.store.undo();
    drag(e, flat(e, 0.3, null, one), flat(e, 0.45, null, one));
    expect(wins(e)[1]!.at).toBeCloseTo(0.45, 3);
    e.tool!.key!({key: 'ArrowRight', shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, preventDefault() {}} as KeyboardEvent);
    e.tool!.key!({key: 'x'} as KeyboardEvent);
    expect(wins(e)[1]!.at).toBeCloseTo(0.55, 3);
});

it('its numbers are typed as those of a window in a wall', () => {
    const e = start({moreWindows: [{...WINDOW, id: 'w2', at: 0.6}]}), one: EntityRef = {kind: 'dormerWindow', id: 'd:w2'};
    const set = (id: string, v: number) => e.store.update('m', d => measuresOf(e.store.doc, one).find(m => m.id === id)!.set(d, v)), value = (id: string) => measuresOf(e.store.doc, one).find(m => m.id === id)!.value;
    expect(measuresOf(e.store.doc, one).map(m => m.id)).toEqual(['width', 'dist-a', 'dist-b', 'height', 'sill']);
    expect(value('dist-a')).toBeCloseTo(0.5, 4);
    set('dist-a', 0.3);
    expect(wins(e)[1]!.at).toBeCloseTo(0.4, 4);
    set('dist-b', 0.4);
    expect(wins(e)[1]!.at).toBeCloseTo(0.7, 4);
    set('width', 0.6);
    set('sill', 1.75);
    set('height', 0.7);
    expect(wins(e)[1]).toMatchObject({width: 0.6, sill: 1.75, height: 0.7});
    expect(wins(e)[0]).toEqual({...WINDOW, at: -0.7});
});

it('copied it finds a place beside, deleted the other one stays; the plan takes them while the dormer is in hand', () => {
    const e = start();
    e.setTool('select');
    e.store.select([{kind: 'dormerWindow', id: 'd:w1'}]);
    e.run('edit.duplicate');
    expect(wins(e)).toHaveLength(2);
    expect(e.store.selection).toEqual([{kind: 'dormerWindow', id: 'd:w2'}]);
    expect(face(e).places.every(p => !p.limited)).toBe(true);
    const at = wins(e)[1]!.at!;
    e.store.select([{kind: 'dormerWindow', id: 'd:w1'}]);
    e.run('edit.delete');
    expect(wins(e).map(w => [w.id, w.at])).toEqual([['w2', at]]);
    expect(e.store.doc.dormers['d']).toBeDefined();
    e.run('edit.undo');
    e.store.select([{kind: 'dormerWindow', id: 'd:w1'}]);
    e.run('edit.copy');
    e.run('edit.delete');
    e.run('edit.paste');
    expect(wins(e)).toHaveLength(2);
    e.store.select([{kind: 'dormerWindow', id: `d:${wins(e)[0]!.id ?? 'w1'}`}]);
    e.run('edit.delete');
    e.store.select([{kind: 'dormerWindow', id: `d:${wins(e)[0]!.id ?? 'w1'}`}]);
    e.run('edit.delete');
    // a front without a window is a front
    expect(wins(e)).toEqual([]);
    expect(e.store.selection).toEqual([]);

    const e2 = start({setback: 0.6, window: {...WINDOW, height: 0.7, at: -0.7}}), p = flat(e2, -0.7).p, o = {tolerance: 0.05, furniture: true, roof: true, selection: [] as EntityRef[]}, level = e2.store.levelId;
    expect(pick(e2.store.doc, level, p, o)).toMatchObject({kind: 'dormer'});
    expect(pick(e2.store.doc, level, p, {...o, selection: [{kind: 'dormer', id: 'd'}]})).toEqual({kind: 'dormerWindow', id: 'd:w1'});
});

it('a locked dormer keeps its windows, the brush and the assistant know which one is meant', () => {
    const e = start({moreWindows: [{...WINDOW, id: 'w2', at: 0.7}]}), hit = pointedAt({kind: 'dormer', id: 'd', part: 'leaf:w2'});
    expect(hit).toEqual({kind: 'dormerWindow', id: 'd:w2', part: 'leaf'});
    expect(builtAs(hit)).toEqual({kind: 'dormer', id: 'd', part: 'leaf:w2'});
    expect(pointedAt({kind: 'dormer', id: 'd', part: 'cheeks'}).kind).toBe('dormer');
    e.store.update('paint', d => void paintSurface(d, hit, {material: 'lacquer', color: '#aa0000'}));
    expect(finishAt(e.store.doc, hit)!.color).toBe('#aa0000');
    expect(wins(e)[0]!.frameColor).toBeUndefined();
    expect(selectionText(e.store.doc, new Refs(), [hit])).toBe('dormer1 (its window 2)');
    e.store.update('lock', d => { d.dormers['d']!.locked = true; });
    e.store.select([hit]);
    e.run('edit.delete');
    expect(wins(e)).toHaveLength(2);
});

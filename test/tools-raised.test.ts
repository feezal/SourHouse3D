import {beforeEach, describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';

type V = [number, number, number];
let e: Editor;
const floor = () => e.store.doc.levels.find(l => l.id === e.store.levelId)!.elevation;
/** a pointer in 3D on a point in space, seen from `eye`; `p` is where its ray meets the floor, as the view gives it */
const see = (eye: V, to: V, handle: string | null = null, px = 0): PlanPointer => {
    const v = to.map((q, i) => q - eye[i]!), l = Math.hypot(...v), dir = v.map(q => q / l) as V, k = dir[1] < -1e-3 ? Math.min(60, (floor() - eye[1]) / dir[1]) : 60;
    return {p: {x: eye[0] + dir[0] * k, y: eye[2] + dir[2] * k}, hit: null, handle, view: '3d', pxPerM: 60, ray: {origin: eye, dir},
        clientX: 100 + px, clientY: 100, shift: false, alt: true, ctrl: false, button: 0};
};
const handles = () => (e.tool?.overlay?.() ?? []).filter((s): s is Extract<OverlayShape, {type: 'handle'}> => s.type === 'handle');
const has = (type: string, more: Partial<Item>): void => {
    e.store.update('put', d => void (d.items['i'] = {id: 'i', levelId: e.store.levelId, type, x: 5, y: 4, elevation: 0, rotation: 0, ...itemType(type)!.size, ...more}));
    e.setTool('select');
    e.store.select([{kind: 'item', id: 'i'}]);
};
const item = () => e.store.doc.items['i']!;
/** takes the handle a little beside its middle, moves by `by` in its own height */
const pull = (id: string, eye: V, by: {x: number; y: number}, off = 0.03) => {
    const h = handles().find(x => x.id === id)!, up = floor() + h.elevation!, at = (x: number, y: number, px = 0) => see(eye, [h.p.x + off + x, up, h.p.y + y], id, px);
    e.pointer('move', at(0, 0));
    e.pointer('down', at(0, 0));
    e.pointer('move', at(0.001, 0, 20));
    const first = structuredClone(item());
    e.pointer('move', at(by.x, by.y, 60));
    e.pointer('up', at(by.x, by.y, 60));
    return first;
};

beforeEach(() => {
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
});

describe('handles of things in the air, in 3D', () => {
    // from the garden above, and from a walker at the height of the thing itself
    for (const [name, eye] of [['from above', [7, 9, 12]], ['at eye level', [5.5, 1.45, 7]]] as [string, V][]) it(`a wall unit is made wider by its own handle, ${name}`, () => {
        has('kitchen-wall', {w: 0.6, elevation: 1.45});
        expect(handles().map(h => h.elevation)).toEqual(handles().map(() => 1.45));
        const first = pull('size:w+', eye, {x: 0.3, y: 0});
        // nothing jumps when it is taken
        expect(first.w).toBeCloseTo(0.6, 2);
        expect(item().w).toBeCloseTo(0.9, 2);
        expect(item().x - item().w / 2).toBeCloseTo(4.7, 3);
        expect(item().elevation).toBe(1.45);
    });
    it('a lamp under the ceiling is turned by its own handle', () => {
        has('lamp-pendant-row', {elevation: 1.9});
        const h = handles().find(x => x.id === 'rotate')!, r = h.p.y - 4;
        expect(h.elevation).toBe(1.9);
        const first = pull('rotate', [7, 9, 12], {x: -r, y: -r}, 0);
        expect(Math.abs(first.rotation)).toBeLessThan(1.5);
        // from below the thing to its left: a quarter turn clockwise
        expect(item().rotation).toBeCloseTo(90, 0);
    });
    it('its numbers stand where it hangs', () => {
        has('kitchen-wall', {w: 0.6, elevation: 1.45});
        const level = (e.tool?.overlay?.() ?? []).filter(s => s.type === 'dimension' && s.elevationB === undefined);
        expect(level.length).toBeGreaterThan(2);
        expect(level.map(s => s.elevation)).toEqual(level.map(() => 1.45));
    });
    it('on the floor and in the plan all is as before', () => {
        has('kitchen-wall', {w: 0.6, elevation: 0});
        expect(handles().every(h => h.elevation === 0)).toBe(true);
        pull('size:w+', [7, 9, 12], {x: 0.3, y: 0}, 0);
        expect(item().w).toBeCloseTo(0.9, 2);
        has('kitchen-wall', {w: 0.6, elevation: 1.45});
        const h = handles().find(x => x.id === 'size:w+')!, at = (x: number): PlanPointer => ({...see([0, 9, 0], [1, 0, 1], h.id, x * 60), view: '2d', p: {x: h.p.x + x, y: h.p.y}, ray: undefined} as unknown as PlanPointer);
        e.pointer('move', at(0));
        e.pointer('down', at(0));
        e.pointer('move', at(0.3));
        e.pointer('up', at(0.3));
        expect(item().w).toBeCloseTo(0.9, 2);
    });
});

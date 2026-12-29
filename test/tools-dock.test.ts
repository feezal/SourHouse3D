import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

/** a house of 10 × 8 m from the origin on */
function start(rotation = 0): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8, rotation}, {full: 1, knee: null}));
    return e;
}
/** `zoom`: pixels a metre */
const pull = (e: Editor, a: [number, number], b: [number, number], o: {zoom?: number; alt?: boolean; type?: Record<string, number>; seen?: () => void} = {}): void => {
    const at = ([x, y]: [number, number]): PlanPointer => ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: o.zoom ?? 25, clientX: x * (o.zoom ?? 25), clientY: y * (o.zoom ?? 25), shift: false, alt: o.alt ?? false, ctrl: false, button: 0});
    e.pointer('move', at(a));
    e.pointer('down', at(a));
    e.pointer('move', at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]));
    e.pointer('move', at(b));
    for (const [k, v] of Object.entries(o.type ?? {})) e.tool!.hud!()!.set(k, v);
    o.seen?.();
    e.pointer('up', at(b));
};
const ground = (e: Editor) => Object.values(e.store.doc.walls).filter(w => w.levelId === e.store.doc.levels[0]!.id);
const outside = (e: Editor) => boundsOf(ground(e).flatMap(w => [w.a, w.b].flatMap(p => [-1, 1].map(s => ({x: p.x + s * w.thickness / 2, y: p.y + s * w.thickness / 2})))))!;

describe('a second block beside the house', () => {
    it.each([15, 25, 60, 150])('begun 60 cm off it docks at %i px a metre, with its typed size', zoom => {
        const e = start();
        e.setTool('house');
        pull(e, [2, 8.6], [5.2, 10.4], {zoom, type: {w: 4, d: 2.5}});
        expect(ground(e)).toHaveLength(7);
        expect(outside(e).maxY).toBeCloseTo(10.5, 3);
        expect(Object.values(e.store.doc.roofs)).toHaveLength(2);
    });
    it('Alt leaves it free and shows the gap; 0 docks it, another number is kept', () => {
        let e = start(), gap: number | undefined;
        const seen = () => { gap = e.tool!.hud!()!.fields.find(f => f.id === 'gap')?.value; };
        e.setTool('house');
        pull(e, [2, 8.6], [5, 10.6], {alt: true, seen});
        expect(gap).toBeCloseTo(0.6, 3);
        expect(ground(e)).toHaveLength(8);
        e = start();
        e.setTool('house');
        pull(e, [2, 8.6], [5, 10.6], {alt: true, type: {gap: 0}});
        expect(ground(e)).toHaveLength(7);
        e = start();
        e.setTool('house');
        pull(e, [2, 9.5], [5, 11.5], {type: {w: 3, d: 2, gap: 0.8}, seen});
        expect(gap).toBeCloseTo(0.8, 6);
        expect(ground(e)).toHaveLength(8);
        expect(outside(e).maxY).toBeCloseTo(10.8, 3);
    });
    it('farther off it stands free with its gap, far away nothing is said', () => {
        const e = start();
        let gap: number | undefined;
        const seen = () => { gap = e.tool!.hud!()!.fields.find(f => f.id === 'gap')?.value; };
        e.setTool('house');
        pull(e, [2, 9.4], [5, 11.4], {seen});
        expect(gap).toBeCloseTo(1.4, 1);
        e.setTool('house');
        pull(e, [2, 16], [5, 18], {seen});
        expect(gap).toBeUndefined();
        expect(ground(e)).toHaveLength(12);
    });
    it('pulled towards the house its near side docks, and past the corner it does not', () => {
        const e = start();
        e.setTool('house');
        pull(e, [2, 11], [5, 8.7]);
        expect(ground(e)).toHaveLength(7);
        expect(outside(e).maxY).toBeCloseTo(11, 2);
        e.setTool('house');
        pull(e, [10.6, 8.6], [13, 10.6]);
        expect(ground(e)).toHaveLength(11);
    });
});

describe('a terrace', () => {
    it('begun beside the wall lies against it, also at a house that is turned', () => {
        const e = start();
        e.setTool('zone', {kind: 'paving'});
        pull(e, [3, 8.9], [6, 11]);
        const b = boundsOf(Object.values(e.store.doc.zones)[0]!.polygon)!;
        expect([b.minX, b.minY]).toEqual([3, 8].map(v => expect.closeTo(v, 3)));
        expect(b.maxY).toBeCloseTo(11, 1);
        const f = start(30), turned = (x: number, y: number): [number, number] => {
            const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
            return [5 + (x - 5) * c - (y - 4) * s, 4 + (x - 5) * s + (y - 4) * c];
        };
        f.setTool('zone', {kind: 'paving'});
        pull(f, turned(3, 8.9), turned(6, 11));
        const [ax, ay] = turned(5, 8), near = Math.min(...Object.values(f.store.doc.zones)[0]!.polygon.map(p => (p.x - ax) * -0.5 + (p.y - ay) * Math.cos(Math.PI / 6)));
        expect(near).toBeCloseTo(0, 3);
    });
    it('in the corner between house and annexe it touches both', () => {
        const e = start();
        e.store.update('annexe', d => void addHouseBlock(d, {x: 0, y: 8, w: 4, h: 4}, {full: 1, knee: null}));
        e.setTool('zone', {kind: 'paving'});
        pull(e, [4.6, 8.6], [8, 11], {zoom: 60});
        const b = boundsOf(Object.values(e.store.doc.zones)[0]!.polygon)!;
        expect([b.minX, b.minY]).toEqual([4, 8].map(v => expect.closeTo(v, 3)));
    });
});

import {describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {Editor} from '../src/app/editor.ts';
import {onRoof} from '../src/geom/on-roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {planeAt, roofSurfaces} from '../src/geom/roof.ts';
import {addHouseBlock, measuresOf} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

function start(): Editor {
    const editor = new Editor();
    editor.store.addReconciler(reconcileRooms);
    editor.store.addReconciler(followRoofs);
    registerTools(editor);
    editor.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8}));
    editor.store.setLevel(Object.values(editor.store.doc.roofs)[0]!.levelId);
    return editor;
}
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
/** straight down from high above, the pointer on the floor far away: only the ray counts in 3D */
const from = (x: number, y: number, hit: PlanPointer['hit']): PlanPointer =>
    at(x, y, {p: {x: x + 40, y}, view: '3d', hit, ray: {origin: [x, 30, y], dir: [0, -1, 0]}, world: [x, 6, y]});
const put = (e: Editor, p: PlanPointer): Item => {
    e.setTool('item', {type: 'solar-panels'});
    e.pointer('move', p);
    e.pointer('up', p);
    return Object.values(e.store.doc.items).at(-1)!;
};
const lies = (e: Editor, i: Item): void => {
    const on = onRoof(e.store.doc, i, i, i.rotation, i.levelId, true)!;
    expect(on).not.toBeNull();
    for (const k of ['d', 'h', 'elevation', 'rotation'] as const) expect(i[k], k).toBeCloseTo(on[k], 3);
};

describe('solar panels and the roof', () => {
    it('lie on the face under the pointer, in the plan and in 3D', () => {
        const e = start(), a = put(e, at(5, 6)), b = put(e, at(5, 2)), roof = Object.keys(e.store.doc.roofs)[0]!;
        lies(e, a);
        lies(e, b);
        // the roof they lie on stays in sight
        expect(e.settings).toMatchObject({levels: 'all', showRoof: true});
        expect(Math.abs(a.rotation - b.rotation)).toBeCloseTo(180, 3);
        const c = put(start(), from(5, 6, {kind: 'roof', id: roof}));
        expect([c.elevation, c.rotation]).toEqual([a.elevation, a.rotation]);
    });
    it('from another storey in 3D they belong to the storey of the roof', () => {
        const e = start(), up = e.store.levelId;
        e.store.setLevel(e.store.doc.levels.find(l => l.id !== up)!.id);
        const i = put(e, from(5, 6, {kind: 'roof', id: Object.keys(e.store.doc.roofs)[0]!}));
        expect(i.levelId).toBe(up);
        lies(e, i);
    });
    it('Alt and the garden leave them on the ground', () => {
        const e = start(), {d, h} = itemType('solar-panels')!.size, size = {d, h}, i = put(e, at(16, 4));
        expect(i).toMatchObject(size);
        expect(put(e, at(5, 6, {alt: true}))).toMatchObject(size);
    });
    it('dragged over the ridge they turn round; dragged off the roof they come down', () => {
        const e = start(), i = put(e, at(5, 6)), grab = {hit: {kind: 'item' as const, id: i.id}};
        const drag = (...way: PlanPointer[]) => {
            e.setTool('select');
            e.pointer('move', way[0]!);
            e.pointer('down', way[0]!);
            for (const p of way.slice(1)) e.pointer('move', p);
            e.pointer('up', way.at(-1)!);
            return e.store.doc.items[i.id]!;
        };
        const over = drag(at(i.x, i.y, grab), at(5, 4), at(5, 2));
        lies(e, over);
        expect(Math.abs(over.rotation - i.rotation)).toBeCloseTo(180, 3);
        const off = drag(at(over.x, over.y, grab), at(12, 3), at(18, 3));
        expect(off.x).toBeGreaterThan(14);
        expect(e.store.doc.levels.find(l => l.id === off.levelId)!.elevation + off.elevation).toBeLessThan(0.1);
    });
    it('their handles are on the roof, and pulling at one puts more modules there', () => {
        const e = start(), i = put(e, at(3, 6)), base = e.store.doc.levels.find(l => l.id === i.levelId)!.elevation;
        const plane = roofSurfaces(e.store.doc).top.find(f => Math.abs(planeAt(f.face.plane, i) - base - i.elevation - i.h / 2) < 0.4)!.face.plane;
        const handles = () => e.tool?.overlay?.().filter(s => s.type === 'handle') ?? [];
        expect(handles().map(h => h.id).sort()).toEqual(['size:d+', 'size:d-', 'size:w+', 'size:w-']);
        for (const h of handles()) expect(Math.abs(base + h.elevation! - planeAt(plane, h.p)), h.id).toBeLessThan(0.35);
        const pull = (id: string, by: {x: number; y: number}) => {
            const h = handles().find(x => x.id === id)!, y = base + h.elevation!;
            // looked at from the garden, a little from above
            const see = (p: {x: number; y: number}, up: number): PlanPointer => {
                const o = [p.x + 2, 20, p.y + 25] as const, v = [p.x - o[0], up - o[1], p.y - o[2]], l = Math.hypot(...v);
                return at(p.x + 50, p.y, {view: '3d', handle: id, ray: {origin: [...o], dir: [v[0]! / l, v[1]! / l, v[2]! / l]}, world: [p.x, up, p.y]});
            };
            const to = {x: h.p.x + by.x, y: h.p.y + by.y};
            e.pointer('move', see(h.p, y));
            e.pointer('down', see(h.p, y));
            const end = see(to, y + planeAt(plane, to) - planeAt(plane, h.p));
            e.pointer('move', {...end, clientX: end.clientX + 40});
            e.pointer('up', {...end, clientX: end.clientX + 40});
            return e.store.doc.items[i.id]!;
        };
        const right = {x: Math.cos((i.rotation * Math.PI) / 180), y: Math.sin((i.rotation * Math.PI) / 180)};
        const wide = pull('size:w+', {x: right.x * 2.4, y: right.y * 2.4});
        expect(wide.params).toMatchObject({columns: 5});
        expect(wide.w).toBeCloseTo(5 * 1.134 + 4 * 0.02, 4);
        lies(e, wide);
        expect(Math.hypot(wide.x - i.x, wide.y - i.y)).toBeCloseTo((wide.w - i.w) / 2, 3);
        const less = pull('size:d-', {x: -right.y * 1.2, y: right.x * 1.2});
        expect(less.params).toMatchObject({columns: 5, rows: 1});
        lies(e, less);
    });
    it('distances to eave and verge are read and typed on the roof', () => {
        const e = start(), i = put(e, at(5, 6)), ref = {kind: 'item' as const, id: i.id};
        const m = (id: string) => measuresOf(e.store.doc, ref).find(x => x.id === id)!;
        expect(m('depth').value).toBeCloseTo(2 * 1.722 + 0.02, 3);
        for (const [id, v] of [['dist-front', 0.45], ['dist-left', 0.6], ['depth', 1.722], ['width', 2.5]] as const) {
            e.store.update('x', d => m(id).set(d, v));
            expect(m(id).value, id).toBeCloseTo(v, 3);
            lies(e, e.store.doc.items[i.id]!);
        }
    });
    it('in the plan of any storey they go onto the highest roof there, and the plan goes with them', () => {
        const e = start(), up = e.store.levelId, low = e.store.doc.levels.find(l => l.id !== up)!.id;
        e.store.setLevel(low);
        e.setTool('item', {type: 'solar-panels'});
        e.pointer('move', at(5, 6));
        const shown = Object.values(e.store.doc.items)[0]!;
        expect(shown.levelId).toBe(up);
        // drawn although this plan has no attic
        expect(e.tool!.overlay!().some(s => s.type === 'line' && s.closed)).toBe(true);
        e.pointer('up', at(5, 6));
        expect(Object.values(e.store.doc.items)).toEqual([shown]);
        lies(e, shown);
        expect(e.store.levelId).toBe(up);
        // Alt: it is meant for the place itself
        e.store.setLevel(low);
        expect(put(e, at(5, 6, {alt: true})).levelId).toBe(low);
    });
});

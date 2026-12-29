import {beforeEach, describe, expect, it} from 'vitest';
import {followRoofs} from '../src/catalog/on-roofs.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {type OnRoof, asTheRoof, faceBelow, faceFrame, leaning, onRoof, restsOnRoof, roofTrouble} from '../src/geom/on-roof.ts';
import {roofPreset, roofWindowDefaults} from '../src/geom/roof.ts';
import {dot, rotate} from '../src/geom/vec.ts';
import {emptyHome} from '../src/model/doc.ts';
import {mirror, translate, turn} from '../src/model/commands/index.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item, Pt} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, d: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}];
const L = {w: 3.4, d: 2.98, h: 1.75};
let store: Store;
const roof = () => store.doc.roofs.r!;
const item = (id = 'a'): Item => store.doc.items[id]!;
const change = (f: (d: HomeDoc) => void) => store.update('x', f);
function lay(id: string, p: Pt): void {
    const on: OnRoof = onRoof(store.doc, p, L)!;
    change(d => void (d.items[id] = {id, levelId: on.levelId, type: 'solar-panels', x: on.p.x, y: on.p.y, rotation: on.rotation, elevation: on.elevation, w: L.w, d: on.d, h: on.h}));
}
/** real distances of its box on the roof: from both verges and up from the eave */
function place(id = 'a'): {left: number; right: number; up: number; length: number} {
    const i = item(id), {face} = faceBelow(store.doc, i)!, f = faceFrame(face), s = dot(i, f.d), t = dot(i, f.n);
    return {left: s - i.w / 2 - f.lo, right: f.hi - s - i.w / 2, up: (t - i.d / 2 - f.eave) / f.cos, length: leaning(i.d, i.h).length};
}
const lies = (id = 'a'): void => {
    const on = restsOnRoof(store.doc, item(id))!;
    expect(on).not.toBeNull();
    expect(asTheRoof(item(id), on)).toBe(true);
    expect(item(id).elevation).toBeCloseTo(on.elevation, 3);
};
const same = (a: ReturnType<typeof place>, b: ReturnType<typeof place>, side: 'left' | 'right' = 'left'): void => {
    for (const k of [side, 'up', 'length'] as const) expect(b[k], k).toBeCloseTo(a[k], 2);
};

beforeEach(() => {
    const doc = structuredClone(emptyHome()), fp = rect(0, 0, 12, 9);
    doc.roofs.r = {id: 'r', levelId: doc.levels[0]!.id, footprint: fp, eave: 2.5, thickness: 0.3, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}, ...roofPreset('gable', fp, {pitch: 38})};
    store = new Store(doc);
    store.addReconciler(followRoofs);
    lay('a', {x: 3, y: 7});
});

describe('panels follow their roof', () => {
    it('another pitch, eave, overhang: the same distance from eave and verge, the new slope', () => {
        const was = place();
        change(d => d.roofs.r!.edges.forEach(e => { if (e.type === 'slope') e.pitch = 25; }));
        lies();
        same(was, place());
        expect(item().d).toBeGreaterThan(L.d);
        change(d => void (d.roofs.r!.eave = 3.4));
        lies();
        same(was, place());
        change(d => void (d.roofs.r!.overhang = 0.8));
        lies();
        same(was, place());
    });
    it('a longer house: a row goes with the nearer verge and stays a row', () => {
        const other = {...item()};
        lay('b', {x: 6.5, y: 7});
        const gap = item('b').x - item('a').x;
        change(d => void (d.roofs.r!.footprint = rect(-2, 0, 14, 9)));
        expect(item().x).toBeCloseTo(other.x - 2, 3);
        expect(item('b').x - item('a').x).toBeCloseTo(gap, 3);
        // the far end moves: nothing happens to them
        const now = item();
        change(d => void (d.roofs.r!.footprint = rect(-2, 0, 18, 9)));
        expect(item()).toEqual(now);
    });
    it('the house is moved, turned or mirrored, with them or without', () => {
        const was = place(), all = [{kind: 'roof', id: 'r'}] as const;
        change(d => translate(d, all, {x: 3, y: -2}));
        lies();
        same(was, place());
        change(d => translate(d, [...all, {kind: 'item', id: 'a'}], {x: 1, y: 1}));
        lies();
        same(was, place());
        change(d => void (d.roofs.r!.footprint = d.roofs.r!.footprint.map(p => rotate(p, 30))));
        lies();
        same(was, place());
        expect(item().rotation).toBeCloseTo(30, 1);
        change(d => turn(d, [...all, {kind: 'item', id: 'a'}], 90));
        lies();
        same(was, place());
        change(d => mirror(d, [...all, {kind: 'item', id: 'a'}], 'x'));
        lies();
        const now = place();
        expect(Math.min(now.left, now.right)).toBeCloseTo(Math.min(was.left, was.right), 2);
        expect(now.up).toBeCloseTo(was.up, 2);
    });
    it('a hundred small changes do not add up, and undo brings all back', () => {
        const was = item(), first = place();
        for (let i = 0; i < 100; i++) change(d => d.roofs.r!.edges.forEach(e => { if (e.type === 'slope') e.pitch = 30 + ((i * 7) % 20); }));
        change(d => d.roofs.r!.edges.forEach(e => { if (e.type === 'slope') e.pitch = 38; }));
        same(first, place());
        for (let i = 0; i < 101; i++) store.undo();
        expect(item()).toEqual(was);
    });
    it('a face too small, a window below it, no roof any more: it stays, and the user is told', () => {
        expect(roofTrouble(store.doc, item())).toBeNull();
        const was = item();
        change(d => void (d.roofs.r!.footprint = rect(0, 4, 12, 5)));
        expect(roofTrouble(store.doc, item())).toBe('over');
        store.undo();
        const edge = faceBelow(store.doc, item())!.face.face.edge;
        change(d => void (d.roofWindows.w = {id: 'w', ...roofWindowDefaults(roof(), edge, 9)!}));
        expect(roofTrouble(store.doc, item())).toBe('over');
        store.undo();
        change(d => void delete d.roofs.r);
        expect(item()).toEqual(was);
        expect(roofTrouble(store.doc, item())).toBe('air');
    });
    it('what was turned or leaned by hand keeps that', () => {
        change(d => void (d.items.a!.rotation = 20));
        const {d, h, elevation} = item(), before = restsOnRoof(store.doc, item())!.elevation;
        change(x => void (x.roofs.r!.eave = 3));
        expect(item()).toMatchObject({d, h, rotation: 20});
        expect(item().elevation - elevation).toBeCloseTo(restsOnRoof(store.doc, item())!.elevation - before, 3);
        expect(item().elevation - elevation).toBeCloseTo(0.5, 3);
    });
    it('a flat roof: they stand as they are and turn with the house', () => {
        change(d => Object.assign(d.roofs.r!, roofPreset('flat', roof().footprint)));
        change(d => void (d.items.f = {id: 'f', levelId: d.levels[0]!.id, type: 'solar-panels', x: 3, y: 3, rotation: 10, elevation: 0, w: 3, d: 1.7, h: 0.5}));
        change(d => void (d.items.f!.elevation = onRoof(store.doc, {x: 3, y: 3}, L)!.elevation));
        change(d => { d.roofs.r!.eave += 0.5; d.roofs.r!.footprint = d.roofs.r!.footprint.map(p => rotate(p, 40)); });
        const i = item('f'), q = rotate({x: 3, y: 3}, 40);
        expect(i).toMatchObject({d: 1.7, h: 0.5});
        expect(i.rotation).toBeCloseTo(50, 2);
        expect(i.x).toBeCloseTo(q.x, 2);
        expect(i.y).toBeCloseTo(q.y, 2);
        expect(i.elevation).toBeCloseTo(restsOnRoof(store.doc, i)!.elevation, 3);
    });
    it('another size on the roof lies on it, and what was typed stays', () => {
        change(d => void (d.items.a!.d = 1.5));
        lies();
        expect(item().d).toBe(1.5);
        change(d => void (d.items.a!.h = 2));
        lies();
        expect(item().h).toBe(2);
        expect(itemType(item().type)?.onRoof).toBe(true);
    });
    it('one more row or column: the modules keep their size, the field its distances from verge and eave', () => {
        const type = itemType('solar-panels')!;
        change(d => void (d.items.a = {...d.items.a!, x: 9}));
        const was = item(), first = place(), from = resolveParams(type);
        const set = (more: Record<string, number>) => change(d => {
            const x = d.items.a!, p = {...from, ...x.params};
            Object.assign(x, type.resized!({w: x.w, d: x.d, h: x.h}, p, {...p, ...more}));
            x.params = {...p, ...more};
        });
        set({columns: 4});
        lies();
        expect(item().w).toBeCloseTo(was.w + (was.w - 0.04) / 3 + 0.02, 3);
        // seen from the garden the left side stays
        const left = (i: Item): Pt => { const q = rotate({x: -i.w / 2, y: 0}, i.rotation); return {x: i.x + q.x, y: i.y + q.y}; };
        expect(left(item()).x).toBeCloseTo(left(was).x, 3);
        set({rows: 1, gap: 0});
        lies();
        expect(place().up).toBeCloseTo(first.up, 2);
        const facts = Object.fromEntries(type.facts!(item(), resolveParams(type, item().params)).map(f => [f.id, f.value.de]));
        expect(facts).toMatchObject({modules: '4', kwp: '1,76 kWp'});
        expect(facts.module).toMatch(/^1,12 × 1,70 m$/);
    });
});

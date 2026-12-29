import {describe, expect, test} from 'vitest';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Pt, Roof} from '../src/model/types.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {type RoofKind, planeAt, roofPreset, roofSurfaces} from '../src/geom/roof.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {leaning, onRoof} from '../src/geom/on-roof.ts';
import {pointInPolygon, rotate} from '../src/geom/vec.ts';

const RECT: Pt[] = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 9}, {x: 0, y: 9}];
function home(kind: RoofKind, pitch = 38): HomeDoc {
    const doc = structuredClone(emptyHome());
    const roof: Roof = {
        id: 'r', levelId: doc.levels[0]!.id, footprint: RECT, eave: 2.5, thickness: 0.3, overhang: 0.5, overhangGable: 0.3,
        covering: {material: 'roof-tiles'}, ...roofPreset(kind, RECT, {pitch}),
    };
    return {...doc, roofs: {r: roof}};
}
const SIZE = {w: 3.4, d: 2.98, h: 1.75};

describe('panels on a roof', () => {
    test.each<[RoofKind, Pt]>([['gable', {x: 6, y: 7}], ['gable', {x: 6, y: 2}], ['hip', {x: 6, y: 7}], ['shed', {x: 5, y: 4}]])('%s: they lie on the face with even air below them', (kind, p) => {
        const doc = home(kind), on = onRoof(doc, p, SIZE)!;
        expect(on.p).toEqual(p);
        expect(leaning(on.d, on.h).length).toBeCloseTo(leaning(SIZE.d, SIZE.h).length, 6);
        // every corner of the real mesh is above the roof, the nearest ones all by the same distance
        const type = itemType('solar-panels')!, plane = roofSurfaces(doc).top.find(f => f.regions.some(r => pointInPolygon(p, r.outer)))!.face.plane;
        const parts = type.build({w: SIZE.w, d: on.d, h: on.h}, resolveParams(type)), base = doc.levels[0]!.elevation + on.elevation, gaps: number[] = [];
        for (const {mesh} of parts) for (let i = 0; i < mesh.positions.length; i += 3) {
            const q = rotate({x: mesh.positions[i]!, y: mesh.positions[i + 2]!}, on.rotation);
            gaps.push((base + mesh.positions[i + 1]! - planeAt(plane, {x: on.p.x + q.x, y: on.p.y + q.y})) / Math.hypot(1, plane.a, plane.b));
        }
        expect(Math.min(...gaps)).toBeCloseTo(0.1, 3);
        expect(Math.max(...gaps)).toBeLessThan(0.1 + 0.035 + 0.002);
    });
    test('near the rim they are pushed onto the face', () => {
        const doc = home('gable'), on = onRoof(doc, {x: 0.2, y: 8.9}, SIZE)!, face = roofSurfaces(doc).top.find(f => f.regions.some(r => pointInPolygon({x: 0.2, y: 8.9}, r.outer)))!;
        for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
            const c = rotate({x: (a * SIZE.w) / 2, y: (b * on.d) / 2}, on.rotation);
            expect(face.regions.some(r => pointInPolygon({x: on.p.x + c.x, y: on.p.y + c.y}, r.outer))).toBe(true);
        }
    });
    test('in the 3D model they belong to the roof, on the lawn they are furniture', () => {
        const doc = home('gable'), on = onRoof(doc, {x: 6, y: 7}, SIZE)!, type = itemType('solar-panels')!;
        const item = {id: 'i', type: type.id, w: SIZE.w, rotation: on.rotation, d: on.d, h: on.h, levelId: on.levelId};
        const roles = (more: {x: number; y: number; elevation: number}) =>
            new Set(new HouseBuilder().build({...doc, items: {i: {...item, ...more}}}).parts.filter(p => p.ref.id === 'i').map(p => p.role));
        expect([...roles({...on.p, elevation: on.elevation})]).toEqual(['roof']);
        expect([...roles({x: 30, y: 7, elevation: 0})]).toEqual(['item']);
    });
    test('no roof, a hidden one, another storey: nothing; a flat roof leaves them as they are', () => {
        const doc = home('gable');
        expect(onRoof(doc, {x: 30, y: 30}, SIZE)).toBeNull();
        expect(onRoof(doc, {x: 6, y: 7}, SIZE, 0, 'other')).toBeNull();
        expect(onRoof({...doc, roofs: {r: {...doc.roofs.r!, hidden: true}}}, {x: 6, y: 7}, SIZE)).toBeNull();
        expect(onRoof(home('flat'), {x: 6, y: 7}, SIZE, 30)).toMatchObject({d: SIZE.d, h: SIZE.h, rotation: 30, p: {x: 6, y: 7}});
    });
});

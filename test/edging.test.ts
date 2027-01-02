import {describe, expect, it} from 'vitest';
import {edgingMesh, raisedMesh} from '../src/build/edging.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {putShape} from '../src/geom/shape.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import {groundAt} from '../src/geom/terrain.ts';
import {setEdging, setRaised} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {EdgingStyle, HomeDoc, Pt, Zone} from '../src/model/types.ts';

const buildHouse = (doc: HomeDoc) => new HouseBuilder().build(doc);
const ring: Pt[] = [{x: 0, y: 0}, {x: 4, y: 0}, {x: 4, y: 3}, {x: 0, y: 3}];
/** share of the triangles that look the way their corners say */
const agree = (m: MeshData): number => {
    let good = 0;
    const at = (a: ArrayLike<number>, i: number): number[] => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
    for (let k = 0; k < m.indices.length; k += 3) {
        const [a, b, c] = [0, 1, 2].map(j => at(m.positions, m.indices[k + j]!)) as [number[], number[], number[]], n = [0, 1, 2].reduce((s, j) => { const v = at(m.normals, m.indices[k + j]!); return s.map((x, i) => x + v[i]!); }, [0, 0, 0]);
        const u = b.map((x, i) => x - a[i]!), v = c.map((x, i) => x - a[i]!);
        if ((u[1]! * v[2]! - u[2]! * v[1]!) * n[0]! + (u[2]! * v[0]! - u[0]! * v[2]!) * n[1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * n[2]! > -1e-12) good++;
    }
    return good / (m.indices.length / 3);
};
const garden = (...zones: Partial<Zone>[]): HomeDoc => {
    const doc = structuredClone(emptyHome()) as HomeDoc, levelId = doc.levels[0]!.id;
    zones.forEach((z, i) => { doc.zones[`z${i}`] = {id: `z${i}`, levelId, kind: 'lawn', polygon: ring, ...structuredClone(ZONE_DEFAULTS[z.kind ?? 'lawn']), ...z} as Zone; });
    return doc;
};

describe('edging', () => {
    it('sets its pieces facing outwards, in every kind', () => {
        for (const style of ['kerb', 'steel', 'setts', 'clinker', 'sleepers', 'boards', 'stones', 'gabion'] as EdgingStyle[]) {
            for (const polygon of [ring, ring.toReversed()]) {
                const m = edgingMesh({id: 'a', polygon}, style, 0.12, {top: () => 0.05, foot: () => -0.05, skip: () => false}).build();
                expect(agree(m), style).toBeGreaterThan(style === 'stones' ? 0.97 : 0.999);
            }
        }
        const {walls, posts} = raisedMesh({id: 'a', polygon: ring}, 'boards', 0.04, {top: () => 0.45, foot: () => 0, skip: () => false});
        expect(agree(walls.build())).toBe(1);
        expect(agree(posts.build())).toBe(1);
    });
    it('between two areas that touch there is one border, and none along what is skipped', () => {
        const border = {width: 0.1, height: 0.02, finish: {material: 'concrete'}}, right = ring.map(p => ({x: p.x + 4, y: p.y}));
        const count = (doc: HomeDoc): number => buildHouse(doc).parts.filter(p => p.ref.part === 'border').reduce((s, p) => s + p.mesh.indices.length, 0);
        const one = count(garden({edging: 'setts', border})), two = count(garden({edging: 'setts', border}, {edging: 'setts', border, polygon: right}));
        // 14 m each, 3 m of them together
        expect(two / one).toBeGreaterThan(1.7);
        expect(two / one).toBeLessThan(1.84);
    });
    it('a raised bed is as high as said, and its wall goes round', () => {
        for (const edging of ['boards', 'steel', 'stones', 'clinker', 'gabion'] as EdgingStyle[]) {
            const parts = buildHouse(garden({kind: 'flowerbed', raised: true, edging, height: 0.45, border: {width: 0.2, height: 0.05, finish: {material: 'wood'}}})).parts.filter(p => p.ref.kind === 'zone' && p.ref.part === 'border');
            let top = -9;
            for (const p of parts) for (let i = 1; i < p.mesh.positions.length; i += 3) top = Math.max(top, p.mesh.positions[i]!);
            const doc = emptyHome();
            expect(top - doc.site.groundElevation, edging).toBeGreaterThan(0.48);
            expect(top - doc.site.groundElevation, edging).toBeLessThan(0.7);
        }
    });
    it('a raised bed stands on a slope without moving earth, its wall down to the lowest place', () => {
        const doc = garden({kind: 'flowerbed', height: 0.03}), flat = doc.site.groundElevation;
        for (const [i, [x, y, z]] of [[-5, -5, 0], [-5, 10, 0], [12, -5, -2.1], [12, 10, -2.1]].entries()) doc.spots[`s${i}`] = {id: `s${i}`, at: {x: x!, y: y!}, z: flat + z!, from: 'measured'} as never;
        const bare = groundAt({...doc, zones: {}})!.height({x: 2, y: 1.5});
        setRaised(doc, 'z0', true);
        for (const style of ['boards', 'stones'] as const) {
            setEdging(doc.zones['z0']!, style);
            const made = structuredClone(doc);
            expect(groundAt(made)!.height({x: 2, y: 1.5})).toBeCloseTo(bare, 3);
            expect(groundAt(made)!.height({x: 2, y: -0.6})).toBeCloseTo(bare, 2);
            let top = -9, low = 9;
            for (const p of buildHouse(made).parts) if (p.ref.part === 'border') for (let i = 1; i < p.mesh.positions.length; i += 3) { top = Math.max(top, p.mesh.positions[i]!); low = Math.min(low, p.mesh.positions[i]!); }
            expect(top - bare, style).toBeGreaterThan(0.4);
            expect(top - bare, style).toBeLessThan(0.65);
            expect(low, style).toBeLessThan(groundAt(made)!.height({x: 4, y: 1}));
        }
    });
    it('lays paving along a path, and stepping stones leave the lawn between them', () => {
        const doc = garden({}, {kind: 'paving', finish: {material: 'paving-slabs'}}, {kind: 'paving', stepping: {size: 0.4, step: 0.63}});
        putShape(doc.zones['z1']!, {kind: 'path', width: 1, nodes: [{x: 0, y: 1}, {x: 3, y: 1, radius: 1}, {x: 3, y: 5}]});
        putShape(doc.zones['z2']!, {kind: 'path', width: 0.5, nodes: [{x: 1, y: 2}, {x: 1, y: 6.3}]});
        const {parts} = buildHouse(doc), of = (id: string) => parts.filter(p => p.ref.kind === 'zone' && p.ref.id === id && p.ref.part === 'surface');
        const uv = of('z1')[0]!.mesh.uvs, along = Array.from({length: uv.length / 2}, (_, i) => uv[2 * i + 1]!);
        expect(Math.max(...along)).toBeCloseTo(3 + 4 - 2 + Math.PI / 2, 0);
        // 4.3 m: seven slabs, ten faces each
        expect(of('z2')[0]!.mesh.indices.length / 6).toBe(7 * 9);
        const alone = buildHouse(garden({})).parts.filter(p => p.ref.kind === 'zone'), lawn = of('z0');
        expect(alone).toHaveLength(1);
        expect(lawn).toHaveLength(1);
    });
});

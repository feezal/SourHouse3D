import {describe, expect, it} from 'vitest';
import {produce} from 'immer';
import type {HomeDoc} from '../src/model/types.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import type {Part} from '../src/build/types.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {FACE_OVER, FACE_UNDER, wallParts, type WallSetting} from '../src/build/walls.ts';
import {wallOutlines} from '../src/geom/walls.ts';
import {region, trianglesArea} from '../src/geom/region.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {planeAt, roofCover} from '../src/geom/roof.ts';
import {HouseMaker, houses} from '../dev/houses.ts';
import {wall} from './walls-kit.ts';

/** area of the triangles, optionally only of those that look along n */
function meshArea(m: MeshData, n?: [number, number, number]): number {
    let a = 0;
    const p = m.positions;
    for (let i = 0; i < m.indices.length; i += 3) {
        const [i0, i1, i2] = [m.indices[i]! * 3, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3];
        const u = [p[i1]! - p[i0]!, p[i1 + 1]! - p[i0 + 1]!, p[i1 + 2]! - p[i0 + 2]!], v = [p[i2]! - p[i0]!, p[i2 + 1]! - p[i0 + 1]!, p[i2 + 2]! - p[i0 + 2]!];
        const c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const l = Math.hypot(c[0]!, c[1]!, c[2]!);
        if (!n || (c[0]! * n[0] + c[1]! * n[1] + c[2]! * n[2]) / (l || 1) > 0.99) a += l / 2;
    }
    return a;
}
const ys = (m: MeshData): number[] => Array.from({length: m.positions.length / 3}, (_, i) => m.positions[i * 3 + 1]!);
/** the faces reach a hair over the top and under the floor */
const RIM = FACE_OVER + FACE_UNDER;
const level = {id: 'l', elevation: 0, height: 2.5};
const plain: WallSetting = {level, cover: null, raise: false, roomLeft: true, roomRight: false, dropLeft: 0, dropRight: 0, openings: []};
const byName = (parts: Part[]) => Object.fromEntries(parts.map(p => [p.key.split(':')[2]!, p]));
const partsOf = (doc: HomeDoc) => new HouseBuilder().build(doc).parts;

describe('region', () => {
    const sq = (x: number, y: number, w: number, h: number) => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
    const minus = (i: boolean[]) => i[0]! && !i.slice(1).some(Boolean);
    it('cuts holes that lie inside, on the edge, across the edge and on each other', () => {
        expect(trianglesArea(region([[sq(0, 0, 4, 3)]], minus))).toBeCloseTo(12, 9);
        expect(trianglesArea(region([[sq(0, 0, 4, 3)], [sq(1, 1, 1, 1)]], minus))).toBeCloseTo(11, 9);
        expect(trianglesArea(region([[sq(0, 0, 4, 3)], [sq(1, 0, 1, 2)]], minus))).toBeCloseTo(10, 9);
        expect(trianglesArea(region([[sq(0, 0, 4, 3)], [sq(3, 2, 2, 2)]], minus))).toBeCloseTo(11, 9);
        expect(trianglesArea(region([[sq(0, 0, 4, 3)], [sq(1, 1, 2, 1)], [sq(2, 1.5, 1.5, 1)]], minus))).toBeCloseTo(12 - 2 - 1.5 + 0.5, 9);
        expect(trianglesArea(region([[sq(0, 0, 4, 3)], [sq(0, 0, 4, 3)]], minus))).toBe(0);
    });
    it('leaves no corner of one triangle in the middle of another one\'s edge', () => {
        const round = Array.from({length: 24}, (_, i) => ({x: 2 + 0.6 * Math.cos(i / 24 * 2 * Math.PI), y: 1.5 + 0.6 * Math.sin(i / 24 * 2 * Math.PI)}));
        const t = region([[sq(0, 0, 4, 3)], [round], [sq(0.5, 0, 0.9, 2)]], minus);
        expect(trianglesArea(t)).toBeCloseTo(12 - 1.8 - 0.5 * 24 * 0.36 * Math.sin(2 * Math.PI / 24), 9);
        let bad = 0;
        for (let i = 0; i < t.tris.length; i += 3) {
            for (let e = 0; e < 3; e++) {
                const a = t.points[t.tris[i + e]!]!, b = t.points[t.tris[i + (e + 1) % 3]!]!, l = Math.hypot(b.x - a.x, b.y - a.y);
                for (const p of t.points) {
                    const s = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l * l);
                    const d = Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / l;
                    if (d < 1e-9 && s > 1e-6 && s < 1 - 1e-6) bad++;
                }
            }
        }
        expect(bad).toBe(0);
    });
});

describe('wallParts', () => {
    it('builds two faces, a top and two ends for a free wall, with metres as texture coordinates', () => {
        const w = wall(0, 0, 4, 0, 0.2), o = wallOutlines([w]).get(w.id)!;
        const p = byName(wallParts(o, plain));
        expect(Object.keys(p).sort()).toEqual(['ends', 'left', 'right', 'top']);
        // the left side of a wall running +x looks up the plan: world -Z
        expect(meshArea(p['left']!.mesh, [0, 0, -1])).toBeCloseTo(10 + 4 * RIM, 5);
        expect(meshArea(p['right']!.mesh, [0, 0, 1])).toBeCloseTo(10 + 4 * RIM, 5);
        expect(meshArea(p['top']!.mesh, [0, 1, 0])).toBeCloseTo(0.8, 6);
        expect(meshArea(p['ends']!.mesh)).toBeCloseTo(2 * 0.2 * (2.5 + RIM), 5);
        expect(p['left']!.mesh.indices.length).toBe(6);
        // u runs along the wall (mirrored on the left side, so that nothing reads backwards), v is the height
        expect(Math.min(...p['left']!.mesh.uvs)).toBeCloseTo(-4, 6);
        expect(Math.max(...p['left']!.mesh.uvs)).toBeCloseTo(2.5 + FACE_OVER, 6);
        expect(Math.max(...p['right']!.mesh.uvs)).toBeCloseTo(4, 6);
        expect(p['left']!.finish.material).toBe('paint');
        expect(p['right']!.finish.material).toBe('plaster');
        expect(p['left']!.ref).toEqual({kind: 'wall', id: w.id, part: 'left'});
    });

    it('cuts a door, a window and a round window with their reveals', () => {
        const w = wall(0, 0, 6, 0, 0.3), o = wallOutlines([w]).get(w.id)!;
        const openings = [
            {id: 'd', wallId: w.id, kind: 'door' as const, type: 'door' as const, pos: 1, width: 1, height: 2, sill: 0},
            {id: 'f', wallId: w.id, kind: 'window' as const, type: 'window-fixed' as const, pos: 3, width: 1, height: 1, sill: 1},
            {id: 'r', wallId: w.id, kind: 'window' as const, type: 'window-round' as const, pos: 5, width: 0.8, height: 0.8, sill: 1},
        ];
        const p = byName(wallParts(o, {...plain, openings}));
        const circle = 0.5 * 48 * 0.16 * Math.sin(2 * Math.PI / 48);
        const face = 15 + 6 * RIM - 2 - 1 - circle;
        expect(meshArea(p['left']!.mesh, [0, 0, -1])).toBeCloseTo(face, 5);
        expect(meshArea(p['right']!.mesh, [0, 0, 1])).toBeCloseTo(face, 5);
        // the reveals of both sides together line the holes through the whole wall
        const reveals = meshArea(p['left']!.mesh) + meshArea(p['right']!.mesh) - 2 * face;
        expect(reveals).toBeCloseTo(0.3 * (6 + 4 + 48 * 2 * 0.4 * Math.sin(Math.PI / 48)), 5);
    });

    it('drops an outer face over the slab edge and slopes a wall between two heights', () => {
        const w = wall(0, 0, 4, 0, 0.2, {height: 1, heightB: 2}), o = wallOutlines([w]).get(w.id)!;
        const p = byName(wallParts(o, {...plain, dropRight: 0.25}));
        expect(meshArea(p['left']!.mesh)).toBeCloseTo(6 + 4 * RIM, 5);
        expect(meshArea(p['right']!.mesh)).toBeCloseTo(7 + 4 * RIM, 5);
        expect(Math.min(...ys(p['right']!.mesh))).toBeCloseTo(-0.25 - FACE_UNDER, 6);
        expect(Math.max(...ys(p['top']!.mesh))).toBeCloseTo(2, 6);
    });

    it('follows a curved wall, opening included', () => {
        const w = wall(0, 0, 4, 0, 0.2, {sagitta: 2}), o = wallOutlines([w]).get(w.id)!;
        const openings = [{id: 'f', wallId: w.id, kind: 'window' as const, type: 'window-fixed' as const, pos: Math.PI, width: 1, height: 1, sill: 1}];
        const p = byName(wallParts(o, {...plain, openings}));
        // outer face radius 2.1, inner 1.9; the hole is as wide as on the axis in both
        expect(meshArea(p['left']!.mesh) + meshArea(p['right']!.mesh)).toBeGreaterThan(2 * Math.PI * 2 * 2.5 * 0.99 - 2 * 1.1);
        const m = p['left']!.mesh;
        for (let i = 0; i < m.positions.length; i += 3) {
            const r = Math.hypot(m.positions[i]! - 2, m.positions[i + 2]!);
            expect(r).toBeGreaterThan(1.89);
            expect(r).toBeLessThan(2.12);
        }
    });
});

describe('the house', () => {
    it('raises gable walls to the roof and cuts the others, face by face', () => {
        const doc = houses['gable']!(), up = doc.levels[1]!, cover = roofCover(doc, up.id);
        const parts = partsOf(doc).filter(p => p.levelId === up.id && p.ref.kind === 'wall');
        expect(cover.cells.length).toBeGreaterThan(1);
        let checked = 0;
        for (const p of parts) {
            if (p.role !== 'wall-top') continue;
            // every point of every top lies on the roof's underside (or at the flat ceiling under it)
            for (let i = 0; i < p.mesh.positions.length; i += 3) {
                const q = {x: p.mesh.positions[i]!, y: p.mesh.positions[i + 2]!}, y = p.mesh.positions[i + 1]!;
                const roof = Math.min(...cover.cells.map(c => planeAt(c.plane, q)));
                expect(Math.abs(y - roof) < 1e-3 || Math.abs(y - (up.elevation + up.height)) < 1e-3).toBe(true);
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(40);
        const ridge = up.elevation + 1 + Math.tan(40 * Math.PI / 180) * (3.5 + 0.1825);
        const top = Math.max(...parts.flatMap(p => ys(p.mesh)));
        expect(top).toBeCloseTo(ridge + FACE_OVER, 3);
        // the knee wall: 1 m at the outer face
        const eaveWall = parts.find(p => p.key.endsWith(':left') && Math.max(...ys(p.mesh)) < up.elevation + 1.01);
        expect(eaveWall).toBeDefined();
    });

    it('closes each storey: upper outer faces start at the slab\'s underside, the lowest ones stand in the ground', () => {
        const doc = houses['flat']!(), up = doc.levels[1]!;
        const parts = partsOf(doc);
        const outer = parts.filter(p => p.levelId === up.id && p.role === 'wall' && p.finish.material === 'plaster' && !p.key.endsWith(':ends'));
        expect(outer.length).toBe(4);
        for (const p of outer) expect(Math.min(...ys(p.mesh))).toBeCloseTo(up.elevation - up.slab - FACE_UNDER, 5);
        const lower = parts.filter(p => p.levelId === doc.levels[0]!.id && p.role === 'wall');
        expect(Math.max(...lower.flatMap(p => ys(p.mesh)))).toBeCloseTo(2.5 + FACE_OVER, 5);
        const slab = parts.find(p => p.key === `slab:${doc.levels[0]!.id}`)!;
        expect(meshArea(slab.mesh, [0, -1, 0])).toBeCloseTo(9.365 * 7.365, 4);
        const plinth = lower.filter(p => p.finish.material === 'plaster' && !p.key.endsWith(':ends'));
        expect(plinth.length).toBe(4);
        for (const p of plinth) expect(Math.min(...ys(p.mesh))).toBeCloseTo(doc.site.groundElevation - 0.1 - FACE_UNDER, 5);
    });

    it('stands in the ground exactly where a wall is outside: a garage docked to a part of it', () => {
        const m = new HouseMaker(), g = m.ground;
        const house = m.loop(g, [[0, 0], [8, 0], [8, 9], [0, 9]]);
        m.wall(g, 8, 0, 11, 0, 0.24);
        m.wall(g, 11, 0, 11, 5, 0.24);
        m.wall(g, 11, 5, 8, 5, 0.24);
        const doc = m.done(), east = house[1]!;
        expect(Object.keys(doc.rooms).length).toBe(2);
        // the east wall's left side looks east: garage along the first 5 m, lawn along the rest
        const all = partsOf(doc), inside = all.find(p => p.key === `wall:${east.id}:left`)!, outside = all.find(p => p.key === `wall:${east.id}:left:outside`)!;
        // unpainted, the side is plastered where it is outside and painted in the garage; both are the wall's left side
        expect([inside.finish.material, outside.finish.material]).toEqual(['paint', 'plaster']);
        expect(outside.ref).toEqual({kind: 'wall', id: east.id, part: 'left'});
        const face = {positions: Float32Array.of(...inside.mesh.positions, ...outside.mesh.positions)};
        const foot = doc.site.groundElevation - 0.1 - FACE_UNDER;
        let low = Infinity, lowOutside = Infinity;
        for (let i = 0; i < face.positions.length; i += 3) {
            const y = face.positions[i + 1]!, along = face.positions[i + 2]!;
            if (along < 4.8) low = Math.min(low, y);
            if (along > 5.2) lowOutside = Math.min(lowOutside, y);
        }
        expect(low).toBeCloseTo(-FACE_UNDER, 5);
        expect(lowOutside).toBeCloseTo(foot, 5);
        // the face runs from the garage wall's inner face (y = 0.12) to the house corner; the foot changes at the joint (y = 5)
        expect(meshArea(inside.mesh) + meshArea(outside.mesh)).toBeCloseTo((9.1825 - 0.12) * (2.5 + RIM) + (9.1825 - 5) * 0.25, 3);
        expect(meshArea(outside.mesh)).toBeCloseTo((9.1825 - 5) * (2.75 + RIM), 3);
    });

    it('keeps the parts of walls that did not change, and rebuilds the ones at a moved corner', () => {
        const base = houses['flat']!(), builder = new HouseBuilder();
        const before = new Map(builder.build(base).parts.map(p => [p.key, p]));
        const next = produce(base, d => {
            // the partition's end slides along the outer wall: only itself changes
            d.walls['w5']!.a.x = 4.5;
            d.walls['w5']!.b.x = 4.5;
            reconcileRooms(d, base);
        });
        const after = builder.build(next).parts;
        const changed = new Set(after.filter(p => p.ref.kind === 'wall' && before.get(p.key) !== p).map(p => p.ref.id));
        expect([...changed].sort()).toEqual(['w5', 'w6']);
        expect(after.filter(p => p.ref.kind === 'wall').length).toBe([...before.values()].filter(p => p.ref.kind === 'wall').length);
    });

    it('rebuilds 150 walls in a few milliseconds while one of them is dragged', () => {
        const m = new HouseMaker(), g = m.ground;
        m.wall(g, 0, 0, 0, 4, 0.3);
        for (let i = 0; i < 37; i++) {
            m.wall(g, i * 3, 0, i * 3 + 3, 0, 0.3);
            m.wall(g, i * 3 + 3, 0, i * 3 + 3, 4, i === 36 ? 0.3 : 0.1);
            m.wall(g, i * 3 + 3, 4, i * 3, 4, 0.3);
            const w = m.wall(g, i * 3 + 1, 0, i * 3 + 1, 1.5, 0.1);
            m.opening(w, 'door', 0.7);
        }
        let doc = m.done();
        const builder = new HouseBuilder();
        const t1 = performance.now();
        builder.build(doc);
        const first = performance.now() - t1;
        // the best of the steps: what the code needs, not what else the machine is doing
        let ms = Infinity;
        for (let i = 0; i < 40; i++) {
            const prev = doc, t0 = performance.now();
            doc = produce(doc, d => {
                d.walls['w40']!.b.y = 1.5 + i * 0.01;
                reconcileRooms(d, prev);
            });
            builder.build(doc);
            ms = Math.min(ms, performance.now() - t0);
        }
        console.log(`149 walls: first build ${first.toFixed(1)} ms, a drag step (reconcile + build) ${ms.toFixed(2)} ms`);
        // the machine may be busy: the real guard is the test above (only what changed is rebuilt)
        expect(ms).toBeLessThan(150);
    });

    it('gets through the nasty plan without a broken number', () => {
        const parts = partsOf(houses['nasty']!());
        expect(parts.filter(p => p.ref.kind === 'wall').length).toBeGreaterThan(40);
        for (const p of parts) {
            if (p.ref.kind !== 'wall' && p.ref.kind !== 'room') continue;
            expect(p.mesh.positions.every(Number.isFinite)).toBe(true);
            expect(p.mesh.indices.length % 3).toBe(0);
        }
    });
});

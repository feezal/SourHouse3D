// How high walls go under a roof: what ends under the storey above, what goes on up, and what makes room for a dormer's window.
import {describe, expect, it} from 'vitest';
import {produce} from 'immer';
import {atticHouse, houses} from '../dev/houses.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {FACE_OVER} from '../src/build/walls.ts';
import {wallPieces} from '../src/io/sh3d-walls.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {dormerPlaces} from '../src/geom/dormer-windows.ts';
import type {Part} from '../src/build/types.ts';
import type {HomeDoc, Pt, Wall} from '../src/model/types.ts';

const change = (doc: HomeDoc, f: (d: HomeDoc) => void): HomeDoc => produce(doc, d => { f(d); reconcileRooms(d, doc); });
/** the highest point of each wall of the lower storey */
function tops(doc: HomeDoc): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of new HouseBuilder().build(doc).parts) {
        if (p.ref.kind !== 'wall') continue;
        for (let i = 1; i < p.mesh.positions.length; i += 3) out[p.ref.id] = Math.max(out[p.ref.id] ?? -1, p.mesh.positions[i]!);
    }
    return out;
}
const put = (d: HomeDoc, id: string, a: Pt, b: Pt, thickness: number, more: Partial<Wall> = {}) => { d.walls[id] = {id, levelId: d.levels[0]!.id, a, b, thickness, ...more}; };
const FLOOR = 2.5 + FACE_OVER + 1e-6;
/** the storey without a door in its north wall: a piece of 1 m is missing before the room in the north west */
const opened = (doc: HomeDoc) => change(doc, d => {
    const north = Object.values(d.walls).find(w => w.levelId === d.levels[0]!.id && w.a.y < 1 && w.b.y < 1)!, {b} = north;
    north.b = {x: 2, y: north.a.y};
    put(d, 'north2', {x: 3, y: north.a.y}, b, north.thickness);
});

describe('a storey with an attic above it under the same roof', () => {
    const doc = atticHouse(), before = tops(doc), gables = Object.values(doc.walls).filter(w => w.levelId === doc.levels[0]!.id && w.thickness === 0.3 && w.a.x === w.b.x).map(w => w.id);
    it('has partitions that end at its ceiling, and gables that go up to the ridge', () => {
        expect(before['middle']).toBeLessThan(FLOOR);
        expect(before['across']).toBeLessThan(FLOOR);
        for (const id of gables) expect(before[id]).toBeCloseTo(1.2 + 4.5 + FACE_OVER, 3);
    });
    it('keeps its partitions under the attic when a room beside them is not closed', () => {
        const open = opened(doc), now = tops(open);
        expect(Object.values(open.rooms).filter(r => r.levelId === open.levels[0]!.id)).toHaveLength(2);
        expect(now['middle']).toBeLessThan(FLOOR);
        expect(now['across']).toBeLessThan(FLOOR);
        for (const id of gables) expect(now[id]).toBe(before[id]);
        // the file for Sweet Home 3D says the same
        const pieces = wallPieces(open, open.levels[0]!);
        expect(Math.max(...pieces.filter(p => p.wall.id === 'middle' || p.wall.id === 'across').flatMap(p => [p.ha, p.hb]))).toBeLessThan(FLOOR);
    });
    it('keeps a thin facing and the wall behind it under the attic', () => {
        const faced = change(doc, d => {
            put(d, 'front', {x: 0.2, y: 4.4245}, {x: 5, y: 4.4245}, 0.03);
            put(d, 'front2', {x: 5.0745, y: 0.2}, {x: 5.0745, y: 8.8}, 0.03);
        }), now = tops(faced);
        for (const id of ['front', 'front2', 'middle', 'across']) expect(now[id], id).toBeLessThan(FLOOR);
        for (const id of gables) expect(now[id]).toBe(before[id]);
    });
    it('takes no notice of the switch for an open ceiling where that storey is the ceiling', () => {
        const open = change(doc, d => { for (const r of Object.values(d.rooms)) r.openCeiling = true; });
        expect(tops(open)['middle']).toBeLessThan(FLOOR);
        // without the attic they go up to the ridge as before
        const alone = change(open, d => { for (const w of Object.values(d.walls)) if (w.levelId === d.levels[1]!.id) delete d.walls[w.id]; });
        expect(tops(alone)['middle']).toBeGreaterThan(5.5);
    });
    it('does not take a slit behind a facing for the outside when nothing is above the storey either', () => {
        const single = change(houses['gable']!(), d => {
            const up = d.levels[1]!.id;
            d.walls['facing'] = {id: 'facing', levelId: up, a: {x: 4.0745, y: 0.1}, b: {x: 4.0745, y: 3.45}, thickness: 0.03};
        });
        const up = single.levels[1]!;
        expect(tops(single)['facing']! - up.elevation).toBeLessThan(FLOOR);
    });
});

type V = [number, number, number];
/** What a ray meets first: how far away, whose it is, and whether it is seen from its front. */
function hit(parts: readonly Part[], o: V, d: V): {t: number; part: Part; front: boolean} | null {
    let best: {t: number; part: Part; front: boolean} | null = null;
    for (const part of parts) {
        const {positions: p, indices} = part.mesh, turn = part.node?.rotationY ?? 0, [x, y, z] = part.node?.position ?? [0, 0, 0], c = Math.cos(turn), s = Math.sin(turn);
        const at = (i: number): V => { const a = p[i * 3]!, b = p[i * 3 + 1]!, e = p[i * 3 + 2]!; return [x + a * c + e * s, y + b, z - a * s + e * c]; };
        for (let i = 0; i < indices.length; i += 3) {
            const [a, b, e] = [at(indices[i]!), at(indices[i + 1]!), at(indices[i + 2]!)];
            const u: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], w: V = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
            const n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], det = -(d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
            if (Math.abs(det) < 1e-12) continue;
            const t = (w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) / det, k: V = [w[1] * d[2] - w[2] * d[1], w[2] * d[0] - w[0] * d[2], w[0] * d[1] - w[1] * d[0]];
            const g = (v[0] * k[0] + v[1] * k[1] + v[2] * k[2]) / det, h = -(u[0] * k[0] + u[1] * k[1] + u[2] * k[2]) / det;
            if (t > 1e-6 && g >= -1e-9 && h >= -1e-9 && g + h <= 1 + 1e-9 && (!best || t < best.t)) best = {t, part, front: det > 0};
        }
    }
    return best;
}

describe('a dormer whose front stands in the outer wall', () => {
    const cases = [0.24, 0.3, 0.365].flatMap(outer => [0, 0.1, 0.2, 0.3, 0.4].flatMap(setback => [45, 60].map(pitch => ({outer, setback, pitch}))));
    it.each(cases)('leaves the window free and closes the room: wall $outer, setback $setback, roof $pitch°', ({outer, setback, pitch}) => {
        const doc = atticHouse(setback, outer, pitch), parts = new HouseBuilder().build(doc).parts, walls = parts.filter(p => p.ref.kind === 'wall');
        for (const [id, middle] of [['d1', 2.5], ['d2', 7.5]] as const) {
            const places = dormerPlaces(doc, id).map(w => w.built!);
            expect(places.every(Boolean)).toBe(true);
            // straight through the panes nothing of a wall is in the way, from near the lower to near the upper edge
            for (const w of places) for (const k of [-0.48, 0, 0.48]) for (const h of [0.005, 0.5, 0.99]) {
                expect(hit(walls, [middle - w.at + k * w.width, w.sill + h * w.height, 7.6], [0, 0, 1]), `${id} ${k} ${h}`).toBeNull();
            }
            // below it is the parapet, at the inner face of the wall
            expect(hit(walls, [middle, 0.9, 7], [0, 0, 1])?.t).toBeCloseTo(9 - outer - 7, 3);
            // and wherever one looks, one sees the front of something
            for (let i = -30; i <= 30; i += 4) for (let j = -12; j <= 30; j += 3) {
                const seen = hit(parts, [middle + 0.0123, 1.65, 7.41], [i / 15 + 0.0011, j / 15 + 0.0007, 1]);
                expect(seen, `${id} ${i} ${j}`).not.toBeNull();
                expect(seen!.front || seen!.part.doubleSided === true, `${id} ${i} ${j} ${seen!.part.key}`).toBe(true);
            }
        }
    });
    it('leaves alone what is outside, the walls beside it and a low wall with blocks on it', () => {
        const doc = atticHouse(0, 0.365), without = change(doc, d => { d.dormers = {}; }), south = Object.values(doc.walls).find(w => w.levelId === doc.levels[0]!.id && w.a.y > 8 && w.b.y > 8)!;
        const outside = (d: HomeDoc) => new HouseBuilder().build(d).parts.find(p => p.key === `wall:${south.id}:left`)!.mesh;
        const ys = (m: Part['mesh']) => Math.max(...m.positions.filter((_, i) => i % 3 === 1));
        expect(ys(outside(doc))).toBeCloseTo(ys(outside(without)), 6);
        const low = change(doc, d => { Object.assign(d.walls[south.id]!, {height: 0.23, toRoof: false}); });
        expect(tops(low)[south.id]).toBeCloseTo(0.23 + FACE_OVER, 6);
    });
    it('has a partition that meets the outer wall there go up into the dormer', () => {
        const doc = change(atticHouse(0.2), d => put(d, 'rib', {x: 7.5, y: 5}, {x: 7.5, y: 8.85}, 0.115));
        expect(tops(doc)['rib']).toBeGreaterThan(2.4);
    });
});

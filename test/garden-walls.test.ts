// Walls that hold the earth of a garden, and the earth itself beside, behind and round the ends of them.
import {describe, expect, it} from 'vitest';
import {gardenWallParts} from '../src/build/garden-walls.ts';
import {WALLS, type WallStyle} from '../src/geom/garden-walls.ts';
import {groundAt, type Ground} from '../src/geom/terrain.ts';
import {heldBy, wallProfile} from '../src/geom/wall-profile.ts';
import {addSpot, addRectangle} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';

/** a slope down to the south, 20 per cent, and a little to the east */
const slope = (side = 0): HomeDoc => {
    const d = structuredClone(emptyHome());
    addRectangle(d, d.levels[0]!.id, {x: 0, y: -12, w: 8, h: 8});
    for (const x of [-20, 30]) for (const y of [-2, 28]) addSpot(d, {x, y}, -0.15 - 0.2 * (y + 2) - side * x);
    return d;
};
/** a terrace 6 by 4, as high as the ground at its back */
const terrace = (d: HomeDoc, top = -1): void => { d.zones['t'] = {id: 't', levelId: d.levels[0]!.id, kind: 'paving', polygon: [{x: 0, y: 2}, {x: 6, y: 2}, {x: 6, y: 6}, {x: 0, y: 6}], height: top - d.site.groundElevation, finish: {material: 'paving-slabs'}, lie: 'level', bank: 2}; };
const wall = (d: HomeDoc, points: Pt[], id = 'w', o: object = {}): void => { d.barriers[id] = {id, levelId: d.levels[0]!.id, kind: 'wall', points, height: 0.03, elevation: d.site.groundElevation, style: 'blocks', thickness: 0.3, ...o}; };
const T = -1 - 0.018;

/** no cliff anywhere but in the walls */
const sound = (g: Ground, x0: number, y0: number, x1: number, y1: number): void => {
    for (let x = x0; x < x1; x += 0.19) for (let y = y0; y < y1; y += 0.19) {
        const p = {x, y}, h = g.height(p);
        for (const q of [{x: x + 0.05, y}, {x, y: y + 0.05}]) {
            if (Math.abs(g.height(q) - h) < 0.05) continue;
            expect(g.dams.some(w => w.line.some((a, i) => { const b = w.line[i + 1]; if (!b) return false; const l = Math.hypot(b.x - a.x, b.y - a.y), t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l / l)); return Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y)) < w.half + 0.06; })), `${x.toFixed(2)} ${y.toFixed(2)}`).toBe(true);
        }
    }
};

describe('a wall on the edge of a terrace', () => {
    it('holds the earth: a step in the ground, and no bank', () => {
        for (const side of [0, 0.06]) {
            const d = slope(side);
            terrace(d, -1.15 + (side ? 0.1 : 0));
            const top = -1.15 + (side ? 0.1 : 0) - 0.018, free = groundAt(d)!;
            expect(free.height({x: 3, y: 6.5})).toBeCloseTo(top - 0.292, 2);
            wall(d, [{x: 0, y: 6.15}, {x: 6, y: 6.15}]);
            const g = groundAt(d)!;
            for (const x of [1, 3, 5]) {
                expect(g.height({x, y: 5.9})).toBeCloseTo(top, 1);
                expect(Math.abs(g.height({x, y: 6.02}) - top)).toBeLessThan(0.06);
            }
            // in front of its middle the ground is as it was
            expect(g.height({x: 3, y: 6.35})).toBeCloseTo(g.before({x: 3, y: 6.35}), 1);
            sound(g, -3, 1, 9, 10);
            delete d.barriers['w'];
            expect(groundAt(d)!.height({x: 3, y: 6.5})).toBeCloseTo(top - 0.292, 2);
        }
    });
    it('holds it round a corner too, and at its free ends the earth runs out', () => {
        const d = slope();
        terrace(d);
        wall(d, [{x: -0.15, y: 3}, {x: -0.15, y: 6.15}, {x: 6.15, y: 6.15}, {x: 6.15, y: 3}]);
        const g = groundAt(d)!;
        expect(g.height({x: -0.4, y: 6.4})).toBeCloseTo(g.before({x: -0.4, y: 6.4}), 1);
        expect(g.height({x: 3, y: 6.4})).toBeCloseTo(g.before({x: 3, y: 6.4}), 2);
        expect(g.height({x: 0.02, y: 5.9})).toBeCloseTo(T, 1);
        sound(g, -3, 1, 9, 10);
    });
    it('stands further out: the bank ends at it', () => {
        const d = slope();
        terrace(d, -0.6);
        wall(d, [{x: -6, y: 7}, {x: 12, y: 7}]);
        const g = groundAt(d)!;
        expect(g.height({x: 3, y: 6.8})).toBeCloseTo(-0.66 - 0.4, 2);
        expect(g.height({x: 3, y: 7.25})).toBeCloseTo(g.before({x: 3, y: 7.25}), 2);
        sound(g, -3, 1, 9, 12);
    });
});
describe('a wall free in a slope', () => {
    it('has the height somebody gave beside it along its whole side, and below it the ground is as it was', () => {
        const d = slope(), was = groundAt(d)!, low = was.height({x: 3, y: 10.3});
        wall(d, [{x: 0, y: 10}, {x: 6, y: 10}]);
        expect(groundAt(d)!.height({x: 3, y: 9.7})).toBeCloseTo(was.height({x: 3, y: 9.7}), 3);
        addSpot(d, {x: 2, y: 9.6}, low + 1.2);
        const g = groundAt(d)!;
        for (const x of [0.5, 2, 5.5]) expect(g.height({x, y: 9.85})).toBeCloseTo(low + 1.2, 1);
        for (const x of [0.5, 2, 5.5]) expect(g.height({x, y: 10.15})).toBeCloseTo(low, 1);
    });
});

describe('the body of a wall', () => {
    const kinds = Object.keys(WALLS) as WallStyle[];
    it('is closed towards the outside, of every kind, round corners and with every top', () => {
        for (const style of kinds) for (const top of ['follow', 'level', 'steps'] as const) {
            const d = slope();
            terrace(d);
            wall(d, [{x: -0.2, y: 3}, {x: -0.2, y: 6.2}, {x: 6.2, y: 6.2}, {x: 9, y: 9}], 'w', {style, top, thickness: undefined});
            const b = d.barriers['w']!, parts = gardenWallParts(b, wallProfile(d, b));
            let tris = 0;
            for (const {mesh: m, key} of parts) {
                expect([...m.positions, ...m.normals].every(Number.isFinite), key).toBe(true);
                tris += m.indices.length / 3;
                for (let i = 0; i < m.indices.length; i += 3) {
                    const [a, b, c] = [0, 1, 2].map(k => { const j = m.indices[i + k]! * 3; return [m.positions[j]!, m.positions[j + 1]!, m.positions[j + 2]!, m.normals[j]!, m.normals[j + 1]!, m.normals[j + 2]!]; }) as [number[], number[], number[]];
                    const u = [0, 1, 2].map(k => b[k]! - a[k]!), v = [0, 1, 2].map(k => c[k]! - a[k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n);
                    if (l < 4e-3) continue;
                    const lit = [3, 4, 5].reduce((s, k) => s + (a[k]! + b[k]! + c[k]!) * n[k - 3]!, 0) / l;
                    expect(lit, `${style} ${top} ${key}`).toBeGreaterThan(-1);
                }
            }
            // 13 m of a wall that is up to 2 m high
            expect(tris, style).toBeLessThan(2300 * 13);
        }
    });
    it('is so high over the earth it holds, and a level top stays level', () => {
        const d = slope();
        terrace(d);
        wall(d, [{x: 0, y: 6.15}, {x: 6, y: 6.15}]);
        const runs = wallProfile(d, d.barriers['w']!);
        for (const s of runs[0]!.stations) expect(s.top).toBeCloseTo(-1 + 0.03, 3);
        expect(heldBy(runs)).toBeGreaterThan(0.4);
    });
});

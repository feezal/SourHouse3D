import {describe, expect, it} from 'vitest';
import {standingHeight} from '../src/geom/outside.ts';
import {addLandline, addRectangle, addSpot} from '../src/model/commands/index.ts';
import {groundAt, type Ground} from '../src/geom/terrain.ts';
import {pointInPolygon} from '../src/geom/vec.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';

const seeded = (s: number) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
/** 10 × 8 m, its upper left corner at 0, 0 */
export function house(): HomeDoc {
    const d = emptyHome(), levelId = d.levels[0]!.id, c: Pt[] = [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 8}, {x: 0, y: 8}];
    c.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.4}; });
    return d;
}
const spot = (d: HomeDoc, x: number, y: number, z: number, from: 'measured' | 'estimated' = 'measured'): void => { const id = `s${Object.keys(d.spots).length}`; d.spots[id] = {id, at: {x, y}, z, from}; };
const line = (d: HomeDoc, ...points: [number, number, number][]): void => { const id = `l${Object.keys(d.landlines).length}`; d.landlines[id] = {id, points: points.map(([x, y, z]) => ({x, y, z})), from: 'measured'}; };
/** every triangle the right way round; returns the area they cover */
function sound(g: Ground): number {
    let sum = 0;
    const {points: p, tris: t} = g.surface;
    for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [p[t[i]!]!, p[t[i + 1]!]!, p[t[i + 2]!]!], twice = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (!(twice < 0) || ![a.z, b.z, c.z].every(Number.isFinite)) return NaN;
        sum -= twice / 2;
    }
    return sum;
}
const areaOf = (r: readonly Pt[]): number => Math.abs(r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]!; return s + a.x * b.y - b.x * a.y; }, 0)) / 2;

describe('the ground', () => {
    it('is flat as long as nobody types a height', () => {
        expect(groundAt(house())).toBeNull();
    });
    it('falls from the house to a typed height, and lies there exactly as typed', () => {
        const d = house();
        spot(d, 5, 20, -1.2);
        const g = groundAt(d)!;
        expect(g.height({x: 5, y: 20})).toBe(-1.2);
        expect(g.height({x: 5, y: 8.2})).toBeCloseTo(-0.15, 9);
        expect(g.height({x: 5, y: 14.1})).toBeCloseTo((-1.2 - 0.15) / 2, 6);
        expect(g.height({x: 5, y: -2})).toBeCloseTo(-0.15, 6);
        // further out it stays a little as it is and then runs out
        expect(g.height({x: 5, y: 22})).toBeCloseTo(-1.2, 2);
        expect(g.height({x: 5, y: 45})).toBe(-0.15);
        expect(g.normal({x: 5, y: 14}).y).toBeGreaterThan(0.05);
        expect(g.low).toBeCloseTo(-1.2, 9);
    });
    it('gives way at the walls where a height is typed', () => {
        const d = house();
        spot(d, 10.5, 8.5, -2.4);
        spot(d, 5, 8.6, -1);
        const g = groundAt(d)!;
        expect(g.height({x: 10.2, y: 8.2})).toBeCloseTo(-2.4, 9);
        expect(g.height({x: 5, y: 8.2})).toBeCloseTo(-1, 9);
        expect(g.height({x: -0.2, y: -0.2})).toBeCloseTo(-0.15, 9);
    });
    it('keeps the heights along a line', () => {
        const d = house();
        for (let i = 0; i < 12; i++) spot(d, 12 + i * 1.3, (i * 7) % 11, -i / 7);
        line(d, [-4, 12, -0.5], [3, 14, -1.5], [20, 13, 0.6]);
        const g = groundAt(d)!;
        for (let k = 0; k <= 10; k++) {
            expect(g.height({x: -4 + 0.7 * k, y: 12 + 0.2 * k})).toBeCloseTo(-0.5 - 0.1 * k, 3);
            expect(g.height({x: 3 + 1.7 * k, y: 14 - 0.1 * k})).toBeCloseTo(-1.5 + 0.21 * k, 3);
        }
    });
    it('tells what is guessed', () => {
        const d = house();
        spot(d, 5, 20, -1.2, 'estimated');
        spot(d, 5, -12, -1);
        const g = groundAt(d)!;
        expect(g.estimated({x: 5, y: 15})).toBe(true);
        expect(g.estimated({x: 5, y: -8})).toBe(false);
        expect(g.estimated({x: 90, y: 0})).toBe(false);
    });
    it('gives its heights along a way', () => {
        const d = house();
        spot(d, 5, 20, -1.2);
        const g = groundAt(d)!, way = g.along({x: 5, y: 8.2}, {x: 5, y: 60});
        expect(way.map(x => [+(8.2 + x.t * 51.8).toFixed(2), +x.z.toFixed(2)])).toEqual([[8.2, -0.15], [20, -1.2], [22.96, -1.2], [39.73, -0.15], [60, -0.15]]);
    });
    it('has no holes, no turned triangle and no NaN, whatever is typed', () => {
        for (let seed = 1; seed <= 500; seed++) {
            const r = seeded(seed), d = seed % 5 ? house() : emptyHome(), at = (): number => (seed % 3 ? r() * 40 - 15 : Math.round(r() * 8) * 4 - 12), n = seed % 9;
            for (let i = 0; i < n; i++) spot(d, at(), seed % 7 ? at() : 12, r() * 4 - 2);
            // two heights at one place
            if (n && seed % 4 === 0) spot(d, d.spots['s0']!.at.x, d.spots['s0']!.at.y, 1);
            for (let i = 0; i < (n ? seed % 4 : 1); i++) line(d, [at(), at(), r()], [at(), at(), r()], [at(), at(), r()]);
            const g = groundAt(d)!, {exteriors} = {exteriors: seed % 5 ? 10.4 * 8.4 : 0};
            expect(Math.abs(sound(g) + exteriors - areaOf(g.outline)), `seed ${seed}`).toBeLessThan(0.05);
            for (let i = 0; i < 5; i++) {
                const p = {x: r() * 60 - 25, y: r() * 60 - 25};
                expect(Number.isFinite(g.height(p))).toBe(true);
                if (pointInPolygon(p, g.outline)) expect(g.height(p)).toBeGreaterThanOrEqual(g.low - 1e-9);
            }
        }
    });
    it('is quick with 200 heights', () => {
        const r = seeded(5), d = house();
        for (let i = 0; i < 200; i++) spot(d, r() * 60 - 25, r() * 60 - 25, r());
        groundAt(house());
        const t = performance.now();
        groundAt(d);
        // on this machine about 8 ms; the limit leaves room for a busy one
        expect(performance.now() - t).toBeLessThan(60);
    });
});

describe('what lies level in a slope', () => {
    const slope = () => {
        const d = structuredClone(emptyHome());
        for (const [x, y, z] of [[-40, -40, 0], [40, -40, 0], [40, 40, -8], [-40, 40, -8]] as const) addSpot(d, {x, y}, z);
        return d;
    };
    const pad = (d: HomeDoc, x: number, y: number, z: number, w = 6, h = 4, bank = 2): string => {
        const id = addLandline(d, [{x, y, z}, {x: x + w, y, z}, {x: x + w, y: y + h, z}, {x, y: y + h, z}], true);
        Object.assign(d.landlines[id]!, {level: true, bank});
        return id;
    };
    /** earth between two grounds, summed up over small squares of the function it follows, and read from the triangles */
    const moved = (d: HomeDoc): {fill: number; cut: number} => {
        const g = groundAt(d)!, {points, tris} = g.surface;
        let fill = 0, cut = 0;
        for (let i = 0; i < tris.length; i += 3) {
            const [a, b, c] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!], size = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
            const by = (a.z + b.z + c.z - g.before(a) - g.before(b) - g.before(c)) / 3 * size;
            if (by > 0) fill += by; else cut -= by;
        }
        return {fill, cut};
    };
    it('moves as much earth as the formula says', () => {
        const d = slope();
        pad(d, -3, -2, -3);
        const k = 0.1;
        let fill = 0, cut = 0;
        const n = 1000;
        // across the slope the banks of the two sides, their corners and the two long sides, by small squares
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const x = -10 + (i + 0.5) * 20 / n, y = -10 + (j + 0.5) * 20 / n, h = -4 - k * y, away = Math.hypot(Math.max(0, -3 - x, x - 3), Math.max(0, -2 - y, y - 2)) / 2;
            const z = Math.min(-3 + away, Math.max(-3 - away, h));
            if (z > h) fill += (z - h) * (20 / n) ** 2; else cut += (h - z) * (20 / n) ** 2;
        }
        const m = moved(d);
        expect(Math.abs(m.fill - fill) / fill).toBeLessThan(0.005);
        expect(cut).toBe(0);
        expect(m.cut).toBeLessThan(0.01);
    });
    it('is exactly level, with its bank as steep as said', () => {
        const d = slope();
        pad(d, -3, -2, -3, 6, 4, 3);
        const g = groundAt(d)!;
        for (const [x, y] of [[0, 0], [-3, -2], [2.9, 1.9]] as const) expect(g.height({x, y})).toBeCloseTo(-3, 9);
        expect(g.height({x: 0, y: 2.9})).toBeCloseTo(-3.3, 2);
        expect(g.height({x: 30, y: 30})).toBeCloseTo(-7, 5);
    });
    it('of two pads the later one wins, and nothing is off by more than a centimetre', () => {
        const d = slope();
        pad(d, -3, -2, -3);
        pad(d, 2, 1, -5);
        const g = groundAt(d)!;
        expect(g.height({x: 2.5, y: 1.5})).toBeCloseTo(-5, 9);
        expect(g.height({x: 0, y: 0})).toBeCloseTo(-5 + Math.hypot(2, 1) / 2, 2);
    });
    it('a terrace at the house lies as high as said, and the wall beside it has its bank', () => {
        const d = slope(), levelId = d.levels[0]!.id;
        addRectangle(d, levelId, {x: 0, y: 0, w: 8, h: 8});
        const south = Math.max(...Object.values(d.walls).flatMap(w => [w.a.y, w.b.y])) + 0.1825;
        d.zones['t'] = {id: 't', levelId, kind: 'paving', polygon: [{x: 1, y: south}, {x: 5, y: south}, {x: 5, y: south + 3}, {x: 1, y: south + 3}], height: -2.4, finish: {material: 'paving-slabs'}};
        const g = groundAt(d)!, top = d.site.groundElevation - 2.4;
        expect(g.height({x: 3, y: south + 1})).toBeGreaterThan(top - 0.07);
        expect(g.height({x: 3, y: south + 1})).toBeLessThan(top);
        expect(standingHeight(d, levelId, {x: 3, y: south + 1})).toBeCloseTo(top, 6);
        expect(g.height({x: 7, y: south + 0.5})).toBeCloseTo(top - 0.018 + 1, 1);
    });
    it('is pulled about fast enough', () => {
        const d = slope(), id = pad(d, -3, -2, -4);
        for (let i = 0; i < 6; i++) pad(d, -30 + i * 9, 10, -5 + i * 0.2);
        groundAt(d);
        // 16 ms on a machine that has nothing else to do; here all the other tests run beside it
        let best = Infinity;
        for (let i = 0; i < 10; i++) { const t = performance.now(); for (const p of d.landlines[id]!.points) p.x += 0.05; groundAt(d); best = Math.min(best, performance.now() - t); }
        expect(best).toBeLessThan(120);
    });
    it('is sound wherever the pads lie', () => {
        let seed = 7;
        const r = (a: number, b: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return a + (seed / 2147483648) * (b - a); };
        for (let n = 0; n < 60; n++) {
            const d = slope();
            for (let i = 0; i < 3; i++) pad(d, r(-12, 8), r(-12, 8), r(-7, -1), r(1, 8), r(1, 8), r(0.5, 4));
            const {surface: {points, tris}} = groundAt(d)!;
            let size = 0;
            for (let i = 0; i < tris.length; i += 3) {
                const [a, b, c] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!], s = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
                expect(Number.isFinite(a.z) && s < 0).toBe(true);
                size -= s / 2;
            }
            expect(size).toBeGreaterThan(6400);
        }
    });
});

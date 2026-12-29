// Candles for a Christmas tree: clipped to the ends of boughs, upright, spread evenly over the cone. Where a bough is, only the
// tree knows; it says so, and here the best places among them are chosen.
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {ItemPart, ItemSize} from '../types.ts';
import {Model} from './model.ts';
import {spline, type P2} from './shapes.ts';

/** a place on the upper side of a bough, near its end */
export interface Perch {
    at: V3;
    /** which bough: a second candle on it would hang it down */
    bough: number;
    /** 0…1: how far out it is for its height, compared with the longest boughs there */
    out: number;
}

/** A candle on a tree of the usual 2 m is as large as one can buy; on a tall one in the garden they are larger, or nobody would see them. */
export const candleScale = (h: number): number => Math.min(2.2, Math.max(0.8, (h / 2.1) ** 0.75));
const CLIP = 0.022, WAX = 0.088, FLAME = 0.034, FOOT = 0.006;
/** the middle of the flame above the bough, for scale 1 */
const FLAME_AT = FOOT + WAX + 0.004 + FLAME * 0.45;

/** Is the air free for a candle from `p` up to `height` above it, with `r` around it? */
function isFree(p: V3, height: number, r: number, meshes: readonly MeshData[]): boolean {
    const columns = [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([x, z]) => [p[0] + x!, p[2] + z!] as const);
    for (const {positions: v, indices: ix} of meshes) for (let i = 0; i < ix.length; i += 3) {
        const [a, b, c] = [ix[i]! * 3, ix[i + 1]! * 3, ix[i + 2]! * 3];
        if (Math.max(v[a]!, v[b]!, v[c]!) < p[0] - r || Math.min(v[a]!, v[b]!, v[c]!) > p[0] + r || Math.max(v[a + 2]!, v[b + 2]!, v[c + 2]!) < p[2] - r || Math.min(v[a + 2]!, v[b + 2]!, v[c + 2]!) > p[2] + r
            || Math.max(v[a + 1]!, v[b + 1]!, v[c + 1]!) < p[1] || Math.min(v[a + 1]!, v[b + 1]!, v[c + 1]!) > p[1] + height) continue;
        const [bx, bz, cx, cz] = [v[b]! - v[a]!, v[b + 2]! - v[a + 2]!, v[c]! - v[a]!, v[c + 2]! - v[a + 2]!], area = bx * cz - bz * cx;
        if (Math.abs(area) < 1e-12) continue;
        for (const [x, z] of columns) {
            const px = x - v[a]!, pz = z - v[a + 2]!, s = (px * cz - pz * cx) / area, t = (bx * pz - bz * px) / area;
            if (s < 0 || t < 0 || s + t > 1) continue;
            const y = v[a + 1]! + s * (v[b + 1]! - v[a + 1]!) + t * (v[c + 1]! - v[a + 1]!);
            // the bough it stands on slopes: a little of it is higher than the foot
            if (y > p[1] + r * 1.1 && y < p[1] + height) return false;
        }
    }
    return true;
}

/**
 * The best `count` of the perches: near the points of a spiral that covers the cone evenly, each on a bough of its own and with free
 * air above it. Fewer when the tree has not got as many.
 */
export function choosePerches(all: readonly Perch[], count: number, meshes: readonly MeshData[], size: ItemSize): V3[] {
    const k = candleScale(size.h), perches = all.filter(p => p.at[1] > CLIP * k);   // not on a bough that lies on the floor
    if (!perches.length || count < 1) return [];
    const ys = perches.map(p => p.at[1]), lo = Math.min(...ys), hi = Math.max(...ys), free = new Map<Perch, boolean>(), chosen: V3[] = [], used = new Set<number>();
    const isGood = (p: Perch): boolean => {
        let ok = free.get(p);
        if (ok === undefined) free.set(p, ok = isFree(p.at, (FLAME_AT + FLAME) * k, 0.012 * k, meshes));
        return ok;
    };
    // the slant area each one has to itself
    const R = Math.max(...perches.map(p => Math.hypot(p.at[0], p.at[2]))), apart = 0.62 * Math.sqrt((Math.PI * R * Math.hypot(R, hi - lo)) / count);
    for (let i = 0; i < count; i++) {
        const y = lo + (hi - lo) * (0.03 + 0.93 * (1 - Math.sqrt(1 - (i + 0.5) / count))), a = i * 2.39996 + 0.6;
        const cost = (p: Perch): number => {
            const r = Math.hypot(p.at[0], p.at[2]), turn = Math.abs(((((Math.atan2(p.at[2], p.at[0]) - a) / Math.PI) % 2) + 3) % 2 - 1) * Math.PI;
            return Math.hypot(p.at[1] - y, r * turn) + (1 - p.out) * R * 0.5;
        };
        const byCost = perches.filter(p => !used.has(p.bough)).map(p => [cost(p), p] as const).toSorted((x, z) => x[0] - z[0]);
        const wide = (d: number) => byCost.find(([, p]) => chosen.every(q => Math.hypot(q[0] - p.at[0], q[1] - p.at[1], q[2] - p.at[2]) > d) && isGood(p));
        const best = (wide(apart) ?? wide(apart / 2))?.[1];
        if (!best) continue;
        used.add(best.bough);
        chosen.push(best.at);
    }
    return chosen;
}

/** The middles of their flames. */
export const flamesOf = (places: readonly V3[], size: ItemSize): V3[] => places.map(p => [p[0], p[1] + FLAME_AT * candleScale(size.h), p[2]]);

/** The candles at these places: slots `candle`, `clip` and `flame` (glowing). */
export function treeCandles(places: readonly V3[], size: ItemSize): ItemPart[] {
    const m = new Model(), k = candleScale(size.h), r = 0.0078 * k, top = (FOOT + WAX) * k;
    const flame = spline<P2>([[0, 0], [0.0052, 0.008], [0.0042, 0.019], [0, FLAME]], 2).map(([a, b]): P2 => [Math.max(0, a) * k, b * k]);
    for (const p of places) {
        // the clip reaches through the needles to the wood; the dish catches the wax
        m.slot('clip').cylinder([p[0], p[1] - CLIP * k, p[2]], 0.004 * k, 0.024 * k, {seg: 4, edge: 0});
        m.slot('clip').lathe(p, [[0, 0], [0.019 * k, 0.007 * k], [0.012 * k, 0.0025 * k], [0, 0.0025 * k]], {seg: 9, crease: 60});
        m.slot('candle').lathe([p[0], p[1] + 0.0022 * k, p[2]], [[r, 0], [r * 0.92, top - 0.003 * k], [0, top - 0.0035 * k]], {seg: 8, crease: 45});
        m.slot('flame', {glow: true}).lathe([p[0], p[1] + top, p[2]], flame, {seg: 6});
    }
    // the flames light up the wax and the dishes too, and with that they are brighter themselves than any shade: that gives them their halo
    const gleam = {at: flamesOf(places, size), reach: 0.055 * k};
    return m.parts().map(p => ({...p, gleam}));
}

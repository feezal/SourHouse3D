// Cuts outlines out of a net: each triangle is split along the edges that cross it, and every piece goes to the last
// region it lies in. All in (x, y, q); all looks at a region are linear, so a straight split stays straight in space.
//
// A region may lie deeper than the skin (a joint, a lamp behind its glass, a grille) or stand out of it (a ridge along the
// flank). The skin goes down to it over a slope around the outline, an S in section, so that nothing tears and the
// light is right on it: depth and normal are worked out for each point alone, from all regions it is near.
import type {V3} from '../../geom/mesh.ts';
import {roundPath} from '../kit/shapes.ts';
import {normalAt, type Field, type Net} from './body.ts';
import type {CutSlot, On, Pair, Region} from './types.ts';

interface Corner { p: V3; n: V3 }
/** A flat convex piece of the skin. */
/** `side`: only on the left (1) or the right (−1) of the car */
export interface Piece { slot: CutSlot; c: Corner[]; side?: 1 | -1 }

const LOOK: Record<On, (p: V3, length: number) => Pair> = {
    side: ([, y, q]) => [q, y], nose: ([x, y, q]) => [x + q, y], tail: ([x, y, q], l) => [x + l - q, y],
    front: ([x, y]) => [x, y], rear: ([x, y]) => [x, y], top: ([x, , q]) => [q, x],
};
/** Which way a surface has to look to belong to a region; in (x, y, q). */
const FACES: Record<On, (n: V3) => boolean> = {
    side: n => n[0] > 0.3, nose: n => n[2] < 0.35 && n[1] < 0.93, tail: n => n[2] > -0.35 && n[1] < 0.93,
    front: n => n[2] < -0.12, rear: n => n[2] > 0.12, top: n => n[1] > 0.3,
};

/** A line as an outline of its width; its ends are cut square. */
function stroke(line: readonly Pair[], width: number): Pair[] {
    const n = line.length, sides: [Pair[], Pair[]] = [[], []];
    for (let i = 0; i < n; i++) {
        const [a, b, c] = [line[Math.max(0, i - 1)]!, line[i]!, line[Math.min(n - 1, i + 1)]!];
        const u = unit(a, b) ?? unit(b, c)!, v = unit(b, c) ?? u, k = (width / 2) / Math.max(0.35, 1 + u[0] * v[0] + u[1] * v[1]);
        const m: Pair = [-(u[1] + v[1]) * k, (u[0] + v[0]) * k];
        sides[0].push([b[0] + m[0], b[1] + m[1]]);
        sides[1].unshift([b[0] - m[0], b[1] - m[1]]);
    }
    return sides.flat();
}
function unit(a: Pair, b: Pair): Pair | null {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return l < 1e-9 ? null : [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}
const soft = (pts: readonly Pair[], r: number, closed: boolean): Pair[] => (r > 0 ? roundPath(pts.map(([a, b]): V3 => [a, b, 0]), r, 5, closed).map(([a, b]): Pair => [a, b]) : [...pts]);

/** `grow`: this much larger all around. */
export function outlineOf(r: Region, grow = 0): Pair[] {
    if (r.line) return stroke(soft(r.line, r.r ?? 0, false), (r.width ?? 0.006) + 2 * grow);
    const o = soft(r.shape ?? [], r.r ?? 0, true);
    if (!grow) return o;
    let area = 0;
    o.forEach((a, i) => { const b = o[(i + 1) % o.length]!; area += a[0] * b[1] - b[0] * a[1]; });
    const k = area > 0 ? grow : -grow, n = o.length;
    return o.map((b, i): Pair => {
        const a = o[(i + n - 1) % n]!, c = o[(i + 1) % n]!, u = unit(a, b) ?? unit(b, c) ?? [1, 0], v = unit(b, c) ?? u, m = k / Math.max(0.5, 1 + u[0] * v[0] + u[1] * v[1]);
        return [b[0] + (u[1] + v[1]) * m, b[1] - (u[0] + v[0]) * m];
    });
}
/** How far outside an outline a point is; 0 inside. */
function outside(p: Pair, o: readonly Pair[]): number {
    if (inside(p, o)) return 0;
    let best = Infinity;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        const a = o[j]!, b = o[i]!, dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
        const t = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
        best = Math.min(best, (p[0] - a[0] - dx * t) ** 2 + (p[1] - a[1] - dy * t) ** 2);
    }
    return Math.sqrt(best);
}
export function inside([a, b]: Pair, o: readonly Pair[]): boolean {
    let yes = false;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
        const [p, q] = [o[i]!, o[j]!];
        if (p[1] > b !== q[1] > b && a < ((q[0] - p[0]) * (b - p[1])) / (q[1] - p[1]) + p[0]) yes = !yes;
    }
    return yes;
}

const EPS = 1e-5;
/** Both sides of a convex piece along the line through a and b, if the way from a to b really runs through it; else null. */
function split(c: Corner[], f: Pair[], a: Pair, b: Pair, skin?: Field): [Corner[], Corner[]] | null {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l < EPS) return null;
    const d = f.map(([u, v]) => ((u - a[0]) * dy - (v - a[1]) * dx) / l);
    if (Math.max(...d) < EPS || Math.min(...d) > -EPS) return null;
    const left: Corner[] = [], right: Corner[] = [];
    let lo = Infinity, hi = -Infinity;
    const met = (p: Pair): void => {
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l;
        lo = Math.min(lo, t);
        hi = Math.max(hi, t);
    };
    c.forEach((p, i) => {
        const j = (i + 1) % c.length, e = d[i]!, g = d[j]!, next = c[j]!;
        if (Math.abs(e) <= EPS) {
            left.push(p);
            right.push(p);
            met(f[i]!);
            return;
        }
        (e > 0 ? left : right).push(p);
        if (Math.abs(g) > EPS && e > 0 !== g > 0) {
            const t = e / (e - g), mix = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];
            // between two points of the net the light is not what it is half way between them: the skin itself says it
            const at = mix(p.p, next.p), m: Corner = {p: at, n: skin ? normalAt(skin, at) : mix(p.n, next.n)};
            left.push(m);
            right.push(m);
            met([f[i]![0] + (f[j]![0] - f[i]![0]) * t, f[i]![1] + (f[j]![1] - f[i]![1]) * t]);
        }
    });
    return hi < EPS || lo > l - EPS || hi - lo < EPS ? null : [left, right];
}

/**
 * Both sides of a surface that runs through the pieces: those where `g` is negative, those where it is not, and the
 * edges the first ones got by it (an open car's windscreen ends where its roof would begin).
 */
export function part(pieces: readonly Piece[], g: (p: V3) => number): {in: Piece[]; out: Piece[]; edge: [Corner, Corner][]} {
    const res = {in: [] as Piece[], out: [] as Piece[], edge: [] as [Corner, Corner][]};
    for (const x of pieces) {
        const d = x.c.map(q => g(q.p));
        if (d.every(v => v <= 0)) res.in.push(x);
        else if (d.every(v => v >= 0)) res.out.push(x);
        else {
            const a: Corner[] = [], b: Corner[] = [], met: Corner[] = [];
            x.c.forEach((p, i) => {
                const j = (i + 1) % x.c.length, e = d[i]!, f = d[j]!, next = x.c[j]!;
                if (e <= 0) a.push(p);
                if (e >= 0) b.push(p);
                if (e === 0) met.push(p);
                if (e * f < 0) {
                    const t = e / (e - f), mix = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t], m: Corner = {p: mix(p.p, next.p), n: mix(p.n, next.n)};
                    a.push(m);
                    b.push(m);
                    met.push(m);
                }
            });
            if (a.length > 2) res.in.push({...x, c: a});
            if (b.length > 2) res.out.push({...x, c: b});
            if (met.length === 2 && a.length > 2) res.edge.push([met[0]!, met[1]!]);
        }
    }
    return res;
}

/** the narrowest slope there is: a wall would tear the skin */
const LIP = 0.002;
/** what a slope is not cut in two for */
const FINE = 0.007;
interface Area {
    slot: CutSlot | 'same';
    on: On;
    o: Pair[];
    look(p: V3, length: number): Pair;
    faces(n: V3): boolean;
    box: readonly [number, number, number, number];
    /** it is this deep, with a slope this wide around `o` */
    depth?: number;
    lip: number;
    cover?: boolean;
    only?: 'left' | 'right';
}
function areas(regions: readonly Region[]): Area[] {
    return regions.flatMap(r => {
        const area = (grow: number, slot: Area['slot'], more: Partial<Area> = {}): Area => {
            const o = outlineOf(r, grow), us = o.map(p => p[0]), vs = o.map(p => p[1]);
            return {slot, on: r.on, o, look: LOOK[r.on], faces: FACES[r.on], box: [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)], lip: 0, ...(r.only ? {only: r.only} : {}), ...more};
        };
        if (r.depth === undefined) return [area(0, r.slot, r.cover ? {cover: true} : {})];
        const lip = Math.max(LIP, r.lip ?? 0.003), rim = r.rim ?? 'same';
        return [area(lip, rim), ...(lip > FINE ? [area(lip / 2, rim)] : []), area(0, r.slot, {depth: r.depth, lip, ...(r.cover ? {cover: true} : {})})];
    });
}
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** How deep under the skin a point lies, and whether it is on a slope. */
function depthAt(p: V3, near: readonly Area[], length: number): [number, boolean] {
    let d = 0, slope = false;
    for (const r of near) {
        if (r.depth === undefined) continue;
        const f = r.look(p, length), e = r.lip + 0.001;
        if (f[0] < r.box[0] - e || f[0] > r.box[1] + e || f[1] < r.box[2] - e || f[1] > r.box[3] + e) continue;
        const s = outside(f, r.o);
        if (s >= e) continue;
        if (s > 0) slope = true;
        d += (r.depth - d) * (s <= 0 ? 1 : s >= r.lip ? 0 : smooth(1 - s / r.lip));
    }
    return [d, slope];
}
/** A point of the skin where it is with all that is sunk into it, and how the light falls there. */
function sunk(c: Corner, near: readonly Area[], length: number): Corner {
    const [d, slope] = depthAt(c.p, near, length);
    if (!d && !slope) return c;
    const n = c.n, a: V3 = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], k = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    const l1 = Math.hypot(a[0] - n[0] * k, a[1] - n[1] * k, a[2] - n[2] * k), t1: V3 = [(a[0] - n[0] * k) / l1, (a[1] - n[1] * k) / l1, (a[2] - n[2] * k) / l1];
    const t2: V3 = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]], h = 0.0003;
    const rise = (t: V3): number => (depthAt([c.p[0] + t[0] * h, c.p[1] + t[1] * h, c.p[2] + t[2] * h], near, length)[0] - depthAt([c.p[0] - t[0] * h, c.p[1] - t[1] * h, c.p[2] - t[2] * h], near, length)[0]) / (2 * h);
    const g1 = slope ? rise(t1) : 0, g2 = slope ? rise(t2) : 0;
    const m: V3 = [n[0] + t1[0] * g1 + t2[0] * g2, n[1] + t1[1] * g1 + t2[1] * g2, n[2] + t1[2] * g1 + t2[2] * g2], l = Math.hypot(...m);
    return {p: [c.p[0] - n[0] * d, c.p[1] - n[1] * d, c.p[2] - n[2] * d], n: [m[0] / l, m[1] / l, m[2] / l]};
}

/**
 * A sliver between two slopes may come to lie the other way round when both sink. Then the piece is given as its triangles, and
 * those are turned to face outwards again, with the light of their own plane. The corners of a piece run clockwise seen from outside.
 */
function upright(c: Corner[]): Corner[][] {
    const a = c[0]!, turned = (b: Corner, d: Corner): V3 | null => {
        const u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], v = [d.p[0] - a.p[0], d.p[1] - a.p[1], d.p[2] - a.p[2]];
        const r: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...r);
        return l > 1e-12 && r[0] * (a.n[0] + b.n[0] + d.n[0]) + r[1] * (a.n[1] + b.n[1] + d.n[1]) + r[2] * (a.n[2] + b.n[2] + d.n[2]) > 0 ? [r[0] / l, r[1] / l, r[2] / l] : null;
    };
    const fan = c.slice(1, -1).map((b, i) => [b, c[i + 2]!, turned(b, c[i + 2]!)] as const);
    return fan.every(f => !f[2]) ? [c] : fan.map(([b, d, n]) => (n ? [a, d, b].map(q => ({p: q.p, n})) : [a, b, d]));
}

/** `keep`: which triangles of the net are wanted at all. `skin`: what the net was laid over. Clear glass over a lamp comes as the slot 'lens'. */
export function cut(m: Net, regions: readonly Region[], length: number, keep: (p: V3[]) => boolean, skin?: Field): Piece[] {
    const all = areas(regions), ways = [...new Set(all.map(r => r.on))];
    const seen = Object.fromEntries(Object.keys(LOOK).map(k => [k, {yes: false, u0: 0, u1: 0, v0: 0, v1: 0}])) as Record<On, {yes: boolean; u0: number; u1: number; v0: number; v1: number}>;
    const out: Piece[] = [];
    for (const t of m.t) {
        const c = t.map((i): Corner => ({p: m.p[i]!, n: m.n[i]!}));
        if (!keep(c.map(x => x.p))) continue;
        const n = c.reduce((s, x): V3 => [s[0] + x.n[0] / 3, s[1] + x.n[1] / 3, s[2] + x.n[2] / 3], [0, 0, 0] as V3);
        // the triangle as each way of looking at it shows it: once for all regions drawn that way
        for (const on of ways) {
            const b = seen[on];
            b.yes = FACES[on](n);
            if (!b.yes) continue;
            const [f0, f1, f2] = [LOOK[on](c[0]!.p, length), LOOK[on](c[1]!.p, length), LOOK[on](c[2]!.p, length)];
            b.u0 = Math.min(f0[0], f1[0], f2[0]);
            b.u1 = Math.max(f0[0], f1[0], f2[0]);
            b.v0 = Math.min(f0[1], f1[1], f2[1]);
            b.v1 = Math.max(f0[1], f1[1], f2[1]);
        }
        const near = all.filter(r => {
            const b = seen[r.on];
            return b.yes && b.u1 > r.box[0] && b.u0 < r.box[1] && b.v1 > r.box[2] && b.v0 < r.box[3];
        });
        if (!near.length) {
            out.push({slot: 'paint', c});
            continue;
        }
        // what is on one side only: that side is cut with it, the other without
        const sides: [Piece['side'], Area[]][] = near.some(r => r.only) ? [[1, near.filter(r => r.only !== 'right')], [-1, near.filter(r => r.only !== 'left')]] : [[undefined, near]];
        for (const [side, here] of sides) {
            let pieces: Corner[][] = [c];
            for (const r of here) {
                // only the edges of the outline that come near this triangle
                const {u0, u1, v0, v1} = seen[r.on];
                for (let i = 0; i < r.o.length; i++) {
                    const a = r.o[i]!, b = r.o[(i + 1) % r.o.length]!;
                    if (Math.max(a[0], b[0]) < u0 || Math.min(a[0], b[0]) > u1 || Math.max(a[1], b[1]) < v0 || Math.min(a[1], b[1]) > v1) continue;
                    pieces = pieces.flatMap(x => split(x, x.map(q => r.look(q.p, length)), a, b, skin) ?? [x]);
                }
            }
            const done = new Map<Corner, Corner>(), low = (q: Corner): Corner => {
                let v = done.get(q);
                if (!v) done.set(q, v = sunk(q, here, length));
                return v;
            };
            const relief = here.some(r => r.depth !== undefined);
            for (const x of pieces) {
                const mid = [0, 1, 2].map(k => x.reduce((s, q) => s + q.p[k]!, 0) / x.length) as V3;
                const over = here.filter(r => inside(r.look(mid, length), r.o)), slot = over.findLast(r => r.slot !== 'same')?.slot ?? 'paint';
                if (slot !== 'none') for (const c of relief ? upright(x.map(low)) : [x]) out.push({slot: slot as CutSlot, c, ...(side ? {side} : {})});
                if (over.some(r => r.cover)) out.push({slot: 'lens', c: x, ...(side ? {side} : {})});
            }
        }
    }
    return out;
}

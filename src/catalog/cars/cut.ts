// Cuts outlines out of a net: each triangle is split along the edges that cross it, and every piece goes to the last
// region it lies in. All in (x, y, q); all looks at a region are linear, so a straight split stays straight in space.
import type {V3} from '../../geom/mesh.ts';
import {roundPath} from '../kit/shapes.ts';
import type {Net} from './body.ts';
import type {CutSlot, On, Pair, Region} from './types.ts';

interface Corner { p: V3; n: V3 }
/** A flat convex piece of the skin. */
export interface Piece { slot: CutSlot; c: Corner[] }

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
const soft = (pts: readonly Pair[], r: number, closed: boolean): Pair[] => (r > 0 ? roundPath(pts.map(([a, b]): V3 => [a, b, 0]), r, 4, closed).map(([a, b]): Pair => [a, b]) : [...pts]);

export function outlineOf(r: Region): Pair[] {
    if (r.line) return stroke(soft(r.line, r.r ?? 0, false), r.width ?? 0.006);
    return soft(r.shape ?? [], r.r ?? 0, true);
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
function split(c: Corner[], f: Pair[], a: Pair, b: Pair): [Corner[], Corner[]] | null {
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
            const m: Corner = {p: mix(p.p, next.p), n: mix(p.n, next.n)};
            left.push(m);
            right.push(m);
            met([f[i]![0] + (f[j]![0] - f[i]![0]) * t, f[i]![1] + (f[j]![1] - f[i]![1]) * t]);
        }
    });
    return hi < EPS || lo > l - EPS || hi - lo < EPS ? null : [left, right];
}

/** `keep`: which triangles of the net are wanted at all. */
export function cut(m: Net, regions: readonly Region[], length: number, keep: (p: V3[]) => boolean): Piece[] {
    const all = regions.map(r => {
        const o = outlineOf(r), us = o.map(p => p[0]), vs = o.map(p => p[1]);
        return {slot: r.slot, o, look: LOOK[r.on], faces: FACES[r.on], box: [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)] as const};
    });
    const out: Piece[] = [];
    for (const t of m.t) {
        const c = t.map((i): Corner => ({p: m.p[i]!, n: m.n[i]!}));
        if (!keep(c.map(x => x.p))) continue;
        const n = c.reduce((s, x): V3 => [s[0] + x.n[0] / 3, s[1] + x.n[1] / 3, s[2] + x.n[2] / 3], [0, 0, 0] as V3);
        const near = all.filter(r => {
            if (!r.faces(n)) return false;
            const f = c.map(x => r.look(x.p, length)), us = f.map(p => p[0]), vs = f.map(p => p[1]);
            return Math.max(...us) > r.box[0] && Math.min(...us) < r.box[1] && Math.max(...vs) > r.box[2] && Math.min(...vs) < r.box[3];
        });
        let pieces: Corner[][] = [c];
        for (const r of near) r.o.forEach((a, i) => {
            const b = r.o[(i + 1) % r.o.length]!;
            pieces = pieces.flatMap(x => split(x, x.map(q => r.look(q.p, length)), a, b) ?? [x]);
        });
        for (const x of pieces) {
            const mid = [0, 1, 2].map(k => x.reduce((s, q) => s + q.p[k]!, 0) / x.length) as V3;
            const slot = near.findLast(r => inside(r.look(mid, length), r.o))?.slot ?? 'paint';
            if (slot !== 'none') out.push({slot, c: x});
        }
    }
    return out;
}

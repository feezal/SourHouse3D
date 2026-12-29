// The skin of a car: a formula for its surface, and a net laid over it. The normals come from the formula and not from the
// net, so the light runs over the flanks without facets although the net is coarse.
import {norm3, type V3} from '../../geom/mesh.ts';
import type {CarData, Curve} from './types.ts';

/** Negative inside, about metres near the surface. In (x, y, q). */
export type Field = (x: number, y: number, q: number) => number;
/** A net of one side of the car: points, normals and triangles, counter-clockwise from outside in the world's axes. */
export interface Net { p: V3[]; n: V3[]; t: [number, number, number][] }

/** A smooth curve that never swings beyond its points (monotone cubic); beyond the ends it goes on straight. [value, slope] */
export function curve(c: Curve): (v: number) => [number, number] {
    const n = c.length, h: number[] = [], s: number[] = [], m: number[] = [];
    for (let i = 0; i + 1 < n; i++) {
        h.push(c[i + 1]![0] - c[i]![0]);
        s.push((c[i + 1]![1] - c[i]![1]) / h[i]!);
    }
    for (let i = 0; i < n; i++) {
        if (i === 0 || i === n - 1) m.push(s[i ? n - 2 : 0] ?? 0);
        else if (s[i - 1]! * s[i]! <= 0) m.push(0);
        else {
            const a = 2 * h[i]! + h[i - 1]!, b = h[i]! + 2 * h[i - 1]!;
            m.push((a + b) / (a / s[i - 1]! + b / s[i]!));
        }
    }
    return v => {
        if (v <= c[0]![0]) return [c[0]![1] + m[0]! * (v - c[0]![0]), m[0]!];
        if (v >= c[n - 1]![0]) return [c[n - 1]![1] + m[n - 1]! * (v - c[n - 1]![0]), m[n - 1]!];
        let i = 0;
        while (v > c[i + 1]![0]) i++;
        const w = h[i]!, t = (v - c[i]![0]) / w, y0 = c[i]![1], y1 = c[i + 1]![1], a = m[i]! * w, b = m[i + 1]! * w;
        const k2 = 3 * (y1 - y0) - 2 * a - b, k3 = 2 * (y0 - y1) + a + b;
        return [y0 + t * (a + t * (k2 + t * k3)), (a + t * (2 * k2 + t * 3 * k3)) / w];
    };
}
/** The larger of the two, with a rounded edge where they meet. */
const meet = (a: number, b: number, r: number): number => {
    const h = Math.max(r - Math.abs(a - b), 0);
    return Math.max(a, b) + (r > 0 ? (h * h) / (4 * r) : 0);
};
const slant = (s: number): number => 1 / Math.sqrt(1 + s * s);

/** By how much the rim of a wheel arch stands out of the flank unless the car says it, and over which way the flank comes up to it. */
export const FLARE = 0.008;
export const REACH = 0.09;
/** How far from the middle of a wheel the edge of its arch is, which way one looks from there; an angular arch has flattened corners. */
export function archEdge(r: number, dq: number, dy: number, square?: boolean): number {
    if (!square) return r;
    const l = Math.hypot(dq, dy) || 1, c = Math.abs(dq / l), s = Math.abs(dy / l);
    return r / (c ** 5 + s ** 5) ** 0.2;
}
/** how far inside the rim of its arch a tyre stands at least */
const INSIDE = 0.012;
/** The front number plate is the foremost of a car; the body begins this far behind it. */
export const PLATE = 0.012;

export function bodyField(c: CarData): Field {
    const b = c.body, half = c.width / 2, r = b.round;
    const deck = curve(b.deck), crown = curve(b.crown), plan = curve(b.plan), flank = curve(b.flank), nose = curve(b.nose), tail = curve(b.tail);
    const flare = c.arch.flare ?? FLARE, lines = (b.lines ?? []).map(l => ({...l, y: curve(l.at)}));
    const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
    return (x, y, q) => {
        // the widest places are the rims of the wheel arches; the flank stands back from them a little
        let wide = plan(q)[0] - flank(y)[0] - flare, cover = 0;
        for (const a of c.axles) {
            const out = Math.hypot(q - a.q, y - a.tyre.r) - archEdge(a.tyre.r + c.arch.gap, q - a.q, y - a.tyre.r, c.arch.square);
            if (out < REACH) wide += out <= 0 ? flare : flare * (1 - out / REACH) ** 2;
            // a tyre never stands proud of its arch: where the wing is too narrow there, it is drawn out over it
            if (out < 0.25) cover = (a.track + a.tyre.w) / 2 + INSIDE - 1.5 * Math.max(0, out) ** 2;
        }
        // a line along the flank is an edge: the skin stands out there and falls back above and below
        for (const l of lines) {
            if (q <= l.from || q >= l.to) continue;
            const dy = y - l.y(q)[0], k = dy >= 0 ? 1 - dy / l.up : 1 + dy / l.down;
            if (k > 0) wide += l.by * k * k * ease((q - l.from) / 0.25) * ease((l.to - q) / 0.25);
        }
        for (const s of b.swell ?? []) {
            const u = (q - s.at[0]) / s.reach[0], v = (y - s.at[1]) / s.reach[1], k = u * u + v * v;
            if (k < 1) wide += s.by * (1 - k) ** 2;
        }
        if (cover) wide = meet(wide, cover, 0.012);
        const side = x - wide, k = Math.min(1.1, Math.abs(x) / half);
        const [dy, ds] = deck(q), top = (y - dy + crown(q)[0] * k ** 2.4) * slant(ds);
        const [nq, ns] = nose(y), [tq, ts] = tail(y), [na, np] = b.bow.nose, [ta, tp] = b.bow.tail;
        const front = (nq + PLATE + na * k ** np - q) * slant(Math.hypot(ns, (na * np * k ** (np - 1)) / half));
        const rear = (q - c.length + tq + ta * k ** tp) * slant(Math.hypot(ts, (ta * tp * k ** (tp - 1)) / half));
        const ends = Math.max(front, rear);
        return meet(meet(meet(side, ends, r.corner), top, ends > side ? r.edge : r.shoulder + (r.edge - r.shoulder) * Math.max(0, 1 + (ends - side) / 0.3)), b.under - y, r.sill);
    };
}

export function cabinField(c: CarData): Field {
    const b = c.cabin, screen = curve(b.screen), back = curve(b.back), roof = curve(b.roof), side = curve(b.side), taper = curve(b.taper);
    const wide = Math.max(...b.side.map(p => p[1])), foot = b.side[0]![0] - 0.06;
    return (x, y, q) => {
        const k = Math.min(1.1, Math.abs(x) / wide), [sx, ss] = side(y), sideways = (x - sx + taper(q)[0]) * slant(ss);
        const [fq, fs] = screen(y), [rq, rs] = back(y);
        const front = (fq + b.bow[0] * k ** 2.2 - q) * slant(fs), rear = (q - rq + b.bow[1] * k ** 2.2) * slant(rs);
        const [ry, rr] = roof(q), top = (y - ry + b.crown * k * k) * slant(rr);
        // it ends inside the body
        return Math.max(meet(meet(sideways, Math.max(front, rear), b.round.screen), top, b.round.side), foot - y);
    };
}

export function normalAt(f: Field, [x, y, q]: V3): V3 {
    const h = 0.0015;
    return norm3([f(x + h, y, q) - f(x - h, y, q), f(x, y + h, q) - f(x, y - h, q), f(x, y, q + h) - f(x, y, q - h)]);
}
/** Where the way from `a` (inside) to `b` (outside) leaves the body. */
export function leave(f: Field, a: V3, b: V3): V3 {
    const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], v = (t: number) => f(...at(t));
    let lo = 0, hi = 1;
    for (let i = 1; i <= 10; i++) {
        if (v(i / 10) > 0) {
            hi = i / 10;
            break;
        }
        lo = i / 10;
    }
    let vl = v(lo), vh = v(hi);
    for (let i = 0; i < 9 && hi - lo > 1e-5; i++) {
        // half way, and where a straight line would pass zero, in turns
        const t = i % 2 ? (lo + hi) / 2 : lo + (hi - lo) * Math.min(0.95, Math.max(0.05, vl / (vl - vh))), m = v(t);
        if (m > 0) [hi, vh] = [t, m];
        else [lo, vl] = [t, m];
    }
    return at((lo + hi) / 2);
}

/** A box around the skin and one inside it, each [from, to] in x, y, q: the net's rays run from the inner to the outer one. */
export interface Boxes { out: readonly [V3, V3]; in: readonly [V3, V3] }
/** `n`: meshes along x, y and q; closer together towards the edges, where the skin bends. */
export function net(f: Field, b: Boxes, n: V3): Net {
    const p: V3[] = [], known = new Map<string, number>(), t: Net['t'] = [];
    const ease = (u: number, both: boolean): number => (both ? u - (0.7 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI) : u + (0.6 * Math.sin(Math.PI * u)) / Math.PI);
    /** the point of the net at i, j, k; one of them is at an end */
    const at = (g: V3): number => {
        const key = g.join();
        let i = known.get(key);
        if (i === undefined) {
            const u = g.map((v, a) => ease(v / n[a]!, a > 0));
            const point = (box: readonly [V3, V3]): V3 => u.map((v, a) => box[0][a]! + (box[1][a]! - box[0][a]!) * v) as V3;
            known.set(key, i = p.length);
            p.push(leave(f, point(b.in), point(b.out)));
        }
        return i;
    };
    /** a face of the box: the axis it is square to, at its end or its beginning */
    const face = (axis: 0 | 1 | 2, end: boolean): void => {
        const [a, c] = ([[1, 2], [2, 0], [0, 1]] as const)[axis]!;
        for (let i = 0; i < n[a]!; i++) for (let j = 0; j < n[c]!; j++) {
            const g = (di: number, dj: number): number => {
                const v: V3 = [0, 0, 0];
                v[axis] = end ? n[axis]! : 0;
                v[a] = i + di;
                v[c] = j + dj;
                return at(v);
            };
            const [p0, p1, p2, p3] = [g(0, 0), g(1, 0), g(1, 1), g(0, 1)];
            // q runs against the world's z, which turns the triangles round
            if (end) t.push([p0, p2, p1], [p0, p3, p2]);
            else t.push([p0, p1, p2], [p0, p2, p3]);
        }
    };
    face(0, true);
    face(1, true);
    face(2, false);
    face(2, true);
    return {p, n: p.map(v => normalAt(f, v)), t};
}

/**
 * A finer net where the skin bends more than the net can show: an edge whose middle looks another way than its ends say
 * (by more than `tol`, as a sine) is halved, the new point laid on the skin; both triangles at an edge halve it alike, so
 * nothing tears. `passes` times.
 */
export function refine(f: Field, m: Net, tol: number, passes = 2): Net {
    const p = [...m.p], n = [...m.n];
    let t = m.t;
    for (let pass = 0; pass < passes; pass++) {
        const mids = new Map<number, number>(), size = p.length + 1;
        const mid = (a: number, b: number): number => {
            const key = a < b ? a * size + b : b * size + a;
            let i = mids.get(key);
            if (i === undefined) {
                const u = p[a]!, v = p[b]!, at: V3 = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2, (u[2] + v[2]) / 2];
                const flat = norm3([n[a]![0] + n[b]![0], n[a]![1] + n[b]![1], n[a]![2] + n[b]![2]]), real = normalAt(f, at);
                const off = Math.hypot(flat[1] * real[2] - flat[2] * real[1], flat[2] * real[0] - flat[0] * real[2], flat[0] * real[1] - flat[1] * real[0]);
                // short edges stay: what bends within a centimetre is an edge, and the net cannot make it rounder
                if (off < tol || Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 0.016 || at[0] < 0.004) i = -1;
                else {
                    // on the skin: the formula is about the distance from it
                    const d = Math.max(-0.01, Math.min(0.01, f(...at))), on: V3 = [at[0] - real[0] * d, at[1] - real[1] * d, at[2] - real[2] * d];
                    i = p.length;
                    p.push(on);
                    n.push(normalAt(f, on));
                }
                mids.set(key, i);
            }
            return i;
        };
        const next: Net['t'] = [];
        for (const [a, b, c] of t) {
            const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a), cut = (ab >= 0 ? 1 : 0) + (bc >= 0 ? 1 : 0) + (ca >= 0 ? 1 : 0);
            if (cut === 0) next.push([a, b, c]);
            else if (cut === 3) next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
            else if (cut === 1) {
                if (ab >= 0) next.push([a, ab, c], [ab, b, c]);
                else if (bc >= 0) next.push([a, b, bc], [a, bc, c]);
                else next.push([a, b, ca], [ca, b, c]);
            } else if (ab < 0) next.push([a, b, bc], [a, bc, ca], [ca, bc, c]);
            else if (bc < 0) next.push([a, ab, ca], [ab, b, c], [ab, c, ca]);
            else next.push([a, ab, c], [ab, bc, c], [ab, b, bc]);
        }
        if (next.length === t.length) break;
        t = next;
    }
    return {p, n, t};
}

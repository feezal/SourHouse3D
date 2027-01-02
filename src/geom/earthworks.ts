// Earth that is moved for what lies level: a terrace in a slope cuts itself in above and is filled up below, and from its edges banks run to the
// ground as it was. One formula says it all: at the distance d from the edge the ground is what it was, but at most d/n below the edge and at
// most d/n above it. The banks end by themselves where they meet the ground.
import type {Pt} from '../model/types.ts';
import type {Ways} from './garden-walls.ts';
import {add, boundsOf, cross, dist, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, signedArea, sub} from './vec.ts';

/** Something level with the ground made for it. */
export interface Pad {
    id: string;
    ring: readonly Pt[];
    /** the ground below it is at least so high, and at most; over the plan, because a terrace may fall a little */
    lo(p: Pt): number;
    hi(p: Pt): number;
    /** its banks fall 1 : n */
    n: number;
    /** the ways its earth can run where walls stand about */
    ways?: Ways;
}
export type Height = (p: Pt) => number;

/** no bank is longer: the ground runs away from it, or somebody typed a height by mistake */
const LONGEST = 60;
const STEP = 0.7;

const nearest = (p: Pt, ring: readonly Pt[]): {p: Pt; d: number} => {
    let best = {p: ring[0]!, d: Infinity};
    ring.forEach((a, i) => { const q = nearestOnSegment(p, a, ring[(i + 1) % ring.length]!); if (q.d < best.d) best = q; });
    return best;
};
/** The ground after a pad was made in it. Beyond its longest bank nobody has to ask how far its edge is. */
export function withPad(was: Height, pad: Pad, banks: readonly Bank[][]): Height {
    const box = boundsOf(pad.ring)!, reach = banks.flat().reduce((m, b) => Math.max(m, Math.abs(b.fall) * pad.n), 0) + 0.5;
    return p => {
        const h = was(p), far = Math.max(box.minX - p.x, p.x - box.maxX, box.minY - p.y, p.y - box.maxY);
        if (far > reach) return h;
        if (pointInPolygon(p, pad.ring)) return Math.min(pad.hi(p), Math.max(pad.lo(p), h));
        const w = pad.ways?.from(p), q = pad.ways ? w && {p: w.from, d: w.left} : nearest(p, pad.ring);
        if (!q || q.d > reach) return h;
        const by = q.d / pad.n;
        return Math.min(pad.hi(q.p) + by, Math.max(pad.lo(q.p) - by, h));
    };
}

/** Round the free end of a wall the earth runs out in a piece of a cone. */
function fanOf(was: Height, pad: Pad, t: Ways['turns'][number]): Bank[][] {
    const ways = pad.ways!, lo = pad.lo(t.from), hi = pad.hi(t.from), out: Bank[][] = [], N = 32;
    let run: Bank[] = [];
    for (let k = 0; k <= N; k++) {
        const w = (2 * Math.PI * k) / N, u = {x: Math.cos(w), y: Math.sin(w)}, at = (d: number): Pt => add(t.at, mul(u, d));
        const near = at(0.05), h = was(near), down = h < lo - t.left / pad.n, gap = (d: number): number => (down ? lo - (t.left + d) / pad.n - was(at(d)) : was(at(d)) - hi - (t.left + d) / pad.n);
        // only where the shortest way to the edge bends here
        const mine = !ways.under(near) && ways.from(near)?.turn === t && gap(0.05) > 0;
        if (mine) {
            let a = 0.05, b = 0.3;
            while (b < LONGEST && gap(b) > 0) { a = b; b += Math.max(0.25, b * 0.08); }
            for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (gap(m) > 0) a = m; else b = m; }
            b = Math.min(b, ways.free(t.at, at(b)) * b - 1e-3);
            run.push({edge: t.at, foot: at(b), fall: ((down ? 1 : -1) * (t.left + b)) / pad.n});
        }
        if ((!mine || k === N) && run.length) { if (run.length > 1) out.push(run); run = []; }
    }
    return out;
}

/** From the edge of a pad to where its bank ends. */
export interface Bank { edge: Pt; foot: Pt; /** height at the edge less the height at the foot: positive, it falls away from the pad */ fall: number }
/** The banks of a pad all round, in pieces; where there is none the ground is level with it. */
export function banksOf(was: Height, pad: Pad): Bank[][] {
    const ring = signedArea(pad.ring) > 0 ? pad.ring : pad.ring.toReversed(), N = ring.length, runs: (Bank | null)[] = [];
    const probe = (edge: Pt, out: Pt): void => {
        const h = was(edge), lo = pad.lo(edge), hi = pad.hi(edge), down = h < lo - 1e-4;
        if (!down && h <= hi + 1e-4) return void runs.push(null);
        const gap = (d: number): number => (down ? lo - d / pad.n - was(add(edge, mul(out, d))) : was(add(edge, mul(out, d))) - hi - d / pad.n);
        let a = 0, b = 0.25;
        while (b < LONGEST && gap(b) > 0) { a = b; b += Math.max(0.25, b * 0.08); }
        for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (gap(m) > 0) a = m; else b = m; }
        if (pad.ways) {
            // a wall on the edge holds it all, one further out what is left
            const t = pad.ways.free(add(edge, mul(out, -0.3)), add(edge, mul(out, b))) * (b + 0.3) - 0.3;
            if (t < 0.3) return void runs.push(null);
            b = Math.min(b, t);
        }
        const foot = add(edge, mul(out, b));
        // in an inner corner the bank of the other side is there first
        if (nearest(foot, ring).d < b - 2e-3) return;
        runs.push({edge, foot, fall: (down ? 1 : -1) * b / pad.n});
    };
    ring.forEach((p, i) => {
        const before = ring[(i + N - 1) % N]!, after = ring[(i + 1) % N]!, u = norm(sub(p, before)), v = norm(sub(after, p)), a = leftOf(u), b = leftOf(v);
        if (cross(u, v) > 1e-6) {
            // round an outer corner it is a piece of a cone
            const by = Math.acos(Math.max(-1, Math.min(1, dot(a, b)))), k = Math.max(1, Math.ceil(by / 0.13)), from = Math.atan2(a.y, a.x);
            for (let j = 0; j <= k; j++) { const w = from + (by * j) / k; probe(p, {x: Math.cos(w), y: Math.sin(w)}); }
        }
        const long = dist(p, after), m = Math.max(1, Math.ceil(long / STEP));
        for (let j = 0; j <= m; j++) probe(add(p, mul(v, (long * j) / m)), b);
    });
    const fans = (pad.ways?.turns ?? []).flatMap(t => fanOf(was, pad, t));
    const out: Bank[][] = [];
    let run: Bank[] = [];
    for (const x of runs) {
        // between a bank that falls and one that rises there is a place without one
        if (x && (!run.length || run.at(-1)!.fall > 0 === x.fall > 0)) { run.push(x); continue; }
        if (run.length) out.push(run);
        run = x ? [x] : [];
    }
    if (run.length) out.push(run);
    // the ring has no beginning
    const first = out[0], last = out.at(-1);
    if (out.length > 1 && runs[0] && runs.at(-1) && first![0]!.fall > 0 === last!.at(-1)!.fall > 0) { out.shift(); last!.push(...first!); }
    else if (out.length === 1 && runs.every(Boolean)) first!.push(first![0]!);
    return [...out, ...fans];
}

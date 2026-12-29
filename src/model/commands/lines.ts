// The geometry behind the reshaping commands: which walls form a line, what hangs on it, how far it may go.
// Works on plain copies of the walls (`plainWalls`), so nothing here depends on whether a draft or a document was given.
import {add, cross, dist, dot, EPS_JOIN, leftOf, lerp, mul, nearestOnSegment, norm, rad, same, sub} from '../../geom/vec.ts';
import type {HomeDoc, Id, Opening, Pt, Wall} from '../types.ts';

/** Two walls are on one line when they are no further apart than this. */
export const LINE_TOL = 0.02;
/** The clear distance that always stays between two walls that are pushed together. */
export const MIN_CLEAR = 0.05;
/** An item (or a terrace) this close to a wall's face belongs to it. */
export const TOUCH = 0.05;
const PARALLEL = 0.002;
/** Below this a joined wall runs so nearly along the line that it cannot give the direction its end slides in. */
const FLAT = 0.17;

export type End = 'a' | 'b';
export const otherEnd = (e: End): End => (e === 'a' ? 'b' : 'a');

export const plainWalls = (doc: HomeDoc, levelId: Id): Wall[] =>
    Object.values(doc.walls).filter(w => w.levelId === levelId).map(plainWall);
export const plainWall = (w: Wall): Wall => ({...w, a: {x: w.a.x, y: w.a.y}, b: {x: w.b.x, y: w.b.y}});
export const openingsOf = (doc: HomeDoc, wallId: Id): Opening[] => Object.values(doc.openings).filter(o => o.wallId === wallId);

export const dirOf = (w: {a: Pt; b: Pt}): Pt => norm(sub(w.b, w.a));
export const isStraight = (w: Wall): boolean => Math.abs(w.sagitta ?? 0) < 1e-6;
/** what the axis of a wall depends on */
export type Axis = Pick<Wall, 'a' | 'b' | 'thickness' | 'sagitta'>;
export const axisLength = (w: Axis): number => {
    const c = dist(w.a, w.b), s = Math.abs(w.sagitta ?? 0);
    if (s < 1e-6 || c < 1e-9) return c;
    const r = (c * c) / (8 * s) + s / 2;
    const half = Math.asin(Math.min(1, c / 2 / r));
    return 2 * r * (s > r ? Math.PI - half : half);
};

/** The axis as a polyline: two points, more on a curved wall. */
export function axisPoints(w: Axis): Pt[] {
    const s = w.sagitta ?? 0, c = dist(w.a, w.b);
    if (Math.abs(s) < 1e-6 || c < 1e-9) return [w.a, w.b];
    const r = (c * c) / (8 * Math.abs(s)) + Math.abs(s) / 2;
    const n = leftOf(dirOf(w)), mid = lerp(w.a, w.b, 0.5);
    const centre = add(mid, mul(n, s - Math.sign(s) * r));
    const a0 = Math.atan2(w.a.y - centre.y, w.a.x - centre.x);
    // a bulge to the left (up the plan for a wall to the east) runs clockwise on the plan, which is the positive way round
    const sweep = (axisLength(w) / r) * Math.sign(s);
    const N = 16, out: Pt[] = [];
    for (let i = 0; i <= N; i++) {
        const t = a0 + (sweep * i) / N;
        out.push(i === 0 ? w.a : i === N ? w.b : {x: centre.x + r * Math.cos(t), y: centre.y + r * Math.sin(t)});
    }
    return out;
}

/** Point on the axis and the direction there, at an arc length from a. */
export function axisAt(w: Wall, pos: number): {p: Pt; d: Pt} {
    const pts = axisPoints(w);
    let rest = pos;
    for (let i = 0; i + 1 < pts.length; i++) {
        const l = dist(pts[i]!, pts[i + 1]!), d = norm(sub(pts[i + 1]!, pts[i]!));
        if (rest <= l || i + 2 === pts.length) return {p: add(pts[i]!, mul(d, rest)), d};
        rest -= l;
    }
    return {p: w.a, d: dirOf(w)};
}

/** p lies in the wall's body but is not one of its ends. */
export function inBody(p: Pt, w: Wall, slack = EPS_JOIN): boolean {
    if (same(p, w.a) || same(p, w.b)) return false;
    const pts = axisPoints(w);
    for (let i = 0; i + 1 < pts.length; i++) {
        const q = nearestOnSegment(p, pts[i]!, pts[i + 1]!);
        if (q.d > w.thickness / 2 + slack) continue;
        if ((i === 0 && q.t <= 0) || (i + 2 === pts.length && q.t >= 1)) continue;
        return true;
    }
    return false;
}

export const parallel = (d: Pt, e: Pt): boolean => Math.abs(cross(d, e)) < PARALLEL;

/** The seeds and every wall that continues their line without a gap. */
export function collectChain(walls: readonly Wall[], seeds: readonly Id[]): Wall[] {
    const byId = new Map(walls.map(w => [w.id, w]));
    const chain = seeds.map(id => byId.get(id)).filter(w => w !== undefined);
    const first = chain[0];
    if (!first || !isStraight(first)) return chain;
    const d = dirOf(first), n = leftOf(d);
    const on = (p: Pt) => Math.abs(dot(sub(p, first.a), n)) <= LINE_TOL;
    const pool = walls.filter(w => !chain.includes(w) && isStraight(w) && dist(w.a, w.b) > EPS_JOIN && parallel(dirOf(w), d) && on(w.a) && on(w.b));
    for (let grew = true; grew;) {
        grew = false;
        for (let i = pool.length - 1; i >= 0; i--) {
            const w = pool[i]!;
            const touches = chain.some(c => [w.a, w.b].some(p => same(p, c.a) || same(p, c.b) || inBody(p, c))
                || [c.a, c.b].some(p => inBody(p, w)));
            if (!touches) continue;
            chain.push(w);
            pool.splice(i, 1);
            grew = true;
        }
    }
    return chain;
}

const RAYS = Array.from({length: 24}, (_, i) => ({x: Math.cos(rad(i * 15 + 3.7)), y: Math.sin(rad(i * 15 + 3.7))}));
export type Segment = [Pt, Pt];
/** The axes as segments, a little longer than drawn, so that a wall that ends at another one's face leaves no gap. */
export function axisSegments(walls: readonly Axis[]): Segment[] {
    const out: Segment[] = [];
    for (const w of walls) {
        const pts = axisPoints(w);
        for (let i = 0; i + 1 < pts.length; i++) {
            const d = mul(norm(sub(pts[i + 1]!, pts[i]!)), w.thickness / 2);
            out.push([sub(pts[i]!, d), add(pts[i + 1]!, d)]);
        }
    }
    return out;
}
/** Walls all around? From an outdoor point some line of sight always leaves the house, also from a notch or a courtyard open to one side. */
export function enclosed(p: Pt, segments: readonly Segment[]): boolean {
    return RAYS.every(r => segments.some(([a, b]) => {
        const v = sub(b, a), den = cross(r, v);
        if (Math.abs(den) < 1e-12) return false;
        const w = sub(a, p), t = cross(w, v) / den, u = cross(w, r) / den;
        return t > 0 && u >= 0 && u <= 1;
    }));
}
/** Which side of the wall is outdoors; null for partitions and for walls that stand free. */
export function outerSide(walls: readonly Wall[], w: Wall, segments = axisSegments(walls)): 'left' | 'right' | null {
    const L = axisLength(w);
    const open = (s: 1 | -1) => [0.5, 0.2, 0.8].some(t => {
        const {p, d} = axisAt(w, L * t);
        return !enclosed(add(p, mul(leftOf(d), s * (w.thickness / 2 + 0.01))), segments);
    });
    const l = open(1), r = open(-1);
    return l === r ? null : l ? 'left' : 'right';
}
export function outerWalls(walls: readonly Wall[]): Wall[] {
    const segments = axisSegments(walls);
    return walls.filter(w => outerSide(walls, w, segments) !== null);
}

export interface EndMove {
    id: Id;
    end: End;
    /** where the end goes per metre the line moves */
    v: Pt;
}
export interface LinePlan {
    chain: Wall[];
    ends: EndMove[];
    /** how far the line may go along the normal, ≤ 0 and ≥ 0 */
    min: number;
    max: number;
    /** short walls of a step in the outline: moved by `at`, the line is flush with the one beyond and the step is gone */
    steps: {id: Id; at: number}[];
}

/** The span of points along d, measured from the origin. */
export function extentOf(points: Iterable<Pt>, origin: Pt, d: Pt): [number, number] {
    let lo = Infinity, hi = -Infinity;
    for (const p of points) {
        const s = dot(sub(p, origin), d);
        lo = Math.min(lo, s);
        hi = Math.max(hi, s);
    }
    return [lo, hi];
}

/**
 * What happens on one level when a line of walls moves along `n`. Joined walls keep their own direction: their ends slide along
 * their axes, so right angles stay right and slanted walls keep their slant. `sign` is the direction of the move.
 */
export function planLine(walls: readonly Wall[], chain: readonly Wall[], n: Pt, sign: 1 | -1, widths: (id: Id) => number, gone: ReadonlySet<Id> = new Set()): LinePlan {
    const first = chain[0]!, d = dirOf(first);
    const inChain = new Set(chain.map(w => w.id));
    const others = walls.filter(w => !inChain.has(w.id));
    const slide = (w: Wall): Pt => {
        const e = dirOf(w), k = dot(e, n);
        return !isStraight(w) || Math.abs(k) < FLAT ? n : mul(e, 1 / k);
    };
    const ends: EndMove[] = [];
    const attached = new Map<Id, End[]>();
    const hosts = new Set<Id>();
    let min = -Infinity, max = Infinity;
    const off = (p: Pt) => dot(sub(p, first.a), n);
    const half = Math.max(...chain.map(w => w.thickness)) / 2;
    const extent = extentOf(chain.flatMap(w => [w.a, w.b]), first.a, d);

    const attach = (u: Wall, end: End, v: Pt) => {
        attached.set(u.id, [...(attached.get(u.id) ?? []), end]);
        ends.push({id: u.id, end, v});
    };
    // the chain's own nodes
    const nodes: {p: Pt; members: [Wall, End][]}[] = [];
    for (const w of chain) for (const end of ['a', 'b'] as const) {
        const node = nodes.find(q => same(q.p, w[end]));
        if (node) node.members.push([w, end]);
        else nodes.push({p: w[end], members: [[w, end]]});
    }
    for (const node of nodes) {
        const s = dot(sub(node.p, first.a), d);
        const out = Math.abs(s - extent[0]) < EPS_JOIN ? -1 : Math.abs(s - extent[1]) < EPS_JOIN ? 1 : 0;
        const joined = others.flatMap(u => (['a', 'b'] as const).filter(e => same(u[e], node.p)).map(e => [u, e] as const));
        const host = joined.length ? [] : others.filter(u => inBody(node.p, u) && !parallel(dirOf(u), d));
        const choices = [...joined.map(([u]) => slide(u)), ...host.map(slide)];
        // where walls of different directions meet, the line has to reach the furthest of them
        const v = choices.length === 0 ? n : out === 0 ? choices[0]!
            : choices.reduce((p, q) => (dot(q, d) * out * sign > dot(p, d) * out * sign + 1e-9 ? q : p));
        for (const [w, end] of node.members) ends.push({id: w.id, end, v});
        for (const [u, end] of joined) attach(u, end, slide(u));
        for (const u of host) {
            hosts.add(u.id);
            const [lo, hi] = extentOf([u.a, u.b], first.a, n);
            max = Math.min(max, hi - off(node.p));
            min = Math.max(min, lo - off(node.p));
        }
    }
    // walls that end in the chain's body
    for (const u of others) for (const end of ['a', 'b'] as const) {
        if (attached.get(u.id)?.includes(end)) continue;
        if (chain.some(w => inBody(u[end], w))) attach(u, end, slide(u));
    }

    // beyond the short wall another one goes on in the chain's direction, away from it, and nothing else is in the way there
    const isStep = (u: Wall, far: Pt): boolean => {
        const there = others.filter(q => q !== u && (same(q.a, far) || same(q.b, far) || inBody(far, q)));
        const q = there[0];
        if (there.length !== 1 || !q || !isStraight(q) || !parallel(dirOf(q), d) || inBody(far, q)) return false;
        const beyond = dot(sub(same(q.a, far) ? q.b : q.a, first.a), d), at = dot(sub(far, first.a), d);
        return Math.abs(at - extent[0]) < EPS_JOIN ? beyond < at : Math.abs(at - extent[1]) < EPS_JOIN && beyond > at;
    };
    // limits: nothing is pushed through anything else
    const steps: LinePlan['steps'] = [];
    const limit = (o: number, gap: number) => {
        if (o > 0) max = Math.min(max, Math.max(0, o - gap));
        else min = Math.max(min, Math.min(0, o + gap));
    };
    for (const u of others) {
        const mine = attached.get(u.id);
        if (mine?.length === 2) continue;
        if (mine) {
            const far = u[otherEnd(mine[0]!)], o = off(far);
            const k = Math.abs(dot(dirOf(u), n));
            if (k < FLAT || gone.has(u.id)) continue;
            if (widths(u.id) === 0 && k > 0.999 && !u.locked && isStep(u, far)) steps.push({id: u.id, at: o});
            const farHalf = Math.max(0, ...others.filter(q => q !== u && (same(q.a, far) || same(q.b, far) || inBody(far, q)) && !parallel(dirOf(q), dirOf(u)))
                .map(q => q.thickness / 2));
            limit(o, half + farHalf + Math.max(MIN_CLEAR, widths(u.id) * k));
            continue;
        }
        if (hosts.has(u.id)) continue;
        // the part of the wall that stands in the strip the chain sweeps
        const pts = axisPoints(u);
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i + 1 < pts.length; i++) {
            const c = clipToStrip(pts[i]!, pts[i + 1]!, first.a, d, extent[0] + 0.005, extent[1] - 0.005);
            if (!c) continue;
            for (const p of c) {
                lo = Math.min(lo, off(p));
                hi = Math.max(hi, off(p));
            }
        }
        if (lo > hi || (lo < 0 && hi > 0)) continue;
        limit(lo >= 0 ? Math.max(lo, 1e-9) : hi, half + u.thickness / 2 + MIN_CLEAR);
    }
    if ([...inChain, ...attached.keys()].some(id => walls.find(w => w.id === id)?.locked)) min = max = 0;
    return {chain: [...chain], ends, min: Math.min(0, min), max: Math.max(0, max), steps};
}

/** The part of a–b whose distance along d from o is in [s0, s1]. */
export function clipToStrip(a: Pt, b: Pt, o: Pt, d: Pt, s0: number, s1: number): [Pt, Pt] | null {
    const sa = dot(sub(a, o), d), sb = dot(sub(b, o), d);
    if (Math.max(sa, sb) <= s0 || Math.min(sa, sb) >= s1) return null;
    if (Math.abs(sb - sa) < 1e-9) return [a, b];
    const t = (s: number) => Math.min(1, Math.max(0, (s - sa) / (sb - sa)));
    return [lerp(a, b, t(sa < sb ? s0 : s1)), lerp(a, b, t(sa < sb ? s1 : s0))];
}

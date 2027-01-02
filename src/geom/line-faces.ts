// The faces of the house a pipe or a cable is laid on: walls as closed runs round a room, round the house and round a wall that stands free, the
// floor and what is overhead. A line keeps its own distance from them: its middle lies its radius in front of a face, or a little behind it when it
// is laid in the wall. Nothing about that is stored: where the points are says it. Pure.
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LinePoint, Pt} from '../model/types.ts';
import {dist3} from './lines.ts';
import {ceilingAt} from './on-roof.ts';
import {levelRooms} from './rooms.ts';
import {add, cross, dist, dot, leftOf, lineIntersect, mul, nearestOnSegment, norm, r4, roundPt, signedArea, sub} from './vec.ts';
import {levelGraph, type WallGraph} from './walls.ts';

export type Laid = 'on' | 'in';
/** So much plaster is over a line in the wall. */
export const COVER = 0.02;
/** How far the middle of a line is in front of the face it is laid on; behind it: negative. */
export const offFace = (diameter: number, laid: Laid): number => (laid === 'on' ? diameter / 2 : -(diameter / 2 + COVER));

export interface FaceRing {
    key: string;
    /** the bare faces, corner by corner and round again; what one walks on is on the left */
    points: Pt[];
    /** round the house, not round a room */
    outside: boolean;
}
const rings = new WeakMap<WallGraph, FaceRing[]>();
export function faceRings(doc: HomeDoc, levelId: Id): FaceRing[] {
    const graph = levelGraph(doc, levelId), was = rings.get(graph);
    if (was) return was;
    const {rooms, exteriors, sides, outer} = levelRooms(doc, levelId), out: FaceRing[] = [];
    // on the plan y points down: with a positive area the inside is on the right
    const ring = (key: string, points: readonly Pt[], open: 'inside' | 'outside', outside = open === 'outside'): void => {
        const clean = points.filter((p, i) => dist(p, points[(i + 1) % points.length]!) > 1e-3).map(p => ({x: p.x, y: p.y}));
        if (clean.length < 2) return;
        out.push({key, outside, points: (signedArea(clean) > 0) === (open === 'inside') ? clean.toReversed() : clean});
    };
    rooms.forEach((r, i) => {
        ring(`r${i}`, r.polygon, 'inside');
        r.holes.forEach((h, k) => ring(`h${i}.${k}`, h, 'outside', false));
    });
    exteriors.forEach((r, i) => ring(`x${i}`, r, 'outside'));
    for (const [id, o] of graph.outlines) {
        const at = sides.get(id);
        if (!at || at.left >= 0 || at.right >= 0 || outer.get(id)?.left || outer.get(id)?.right) continue;
        ring(`w${id}`, [...o.left, ...o.right.toReversed()], 'outside');
    }
    rings.set(graph, out);
    return out;
}

/** The run at a distance from its faces, corner for corner the same as the bare one. */
export function offRing(points: readonly Pt[], by: number): Pt[] {
    const n = points.length, dirs = points.map((p, i) => norm(sub(points[(i + 1) % n]!, p)));
    return points.map((p, i) => {
        const a = dirs[(i + n - 1) % n]!, b = dirs[i]!, pa = add(p, mul(leftOf(a), by)), pb = add(p, mul(leftOf(b), by));
        const x = Math.abs(cross(a, b)) > 1e-3 ? lineIntersect(pa, a, pb, b)?.p : undefined;
        return x && dist(x, p) < Math.abs(by) * 8 ? x : pb;
    });
}

export interface OnRing { ring: FaceRing; /** the face from corner `side` to the next */ side: number; /** in front of the bare face */ off: number; /** along it */ dir: Pt; d: number }
/** The face a place belongs to: `off` in front of it (or behind). Of two at a corner the one that is asked for by `dir`, else the nearest. */
export function ringAt(doc: HomeDoc, levelId: Id, p: Pt, off: number, tol = 0.004, dir?: Pt): OnRing | null {
    let best: OnRing | null = null;
    for (const ring of faceRings(doc, levelId)) {
        const at = offRing(ring.points, off);
        at.forEach((a, i) => {
            const b = at[(i + 1) % at.length]!;
            if (dist(a, b) < 1e-4) return;
            const near = nearestOnSegment(p, a, b).d, along = norm(sub(b, a)), d = near + (dir && Math.abs(cross(dir, along)) > 0.1 ? tol : 0);
            if (near <= tol && (!best || d < best.d - 1e-6)) best = {ring, side: i, off, dir: along, d};
        });
    }
    return best;
}

/** The wall a line is laid on or in at a place, whichever it is. */
export const faceOf = (doc: HomeDoc, levelId: Id, p: Pt, diameter: number, dir?: Pt): OnRing | null =>
    ringAt(doc, levelId, p, offFace(diameter, 'on'), 0.004, dir) ?? ringAt(doc, levelId, p, offFace(diameter, 'in'), 0.004, dir);
/** On which face of a run a place is; −1: on none of them. */
export function sideOf(ring: FaceRing, off: number, p: Pt, tol = 0.004): number {
    const at = offRing(ring.points, off);
    let best = -1, near = tol;
    at.forEach((a, i) => {
        const {d} = nearestOnSegment(p, a, at[(i + 1) % at.length]!);
        if (d < near) [best, near] = [i, d];
    });
    return best;
}

/** From a place on the run to another one the shorter way round: the corners between them. */
export function cornersBetween(ring: FaceRing, off: number, from: Pt, to: Pt, a: number, b: number): Pt[] {
    if (a === b) return [];
    const at = offRing(ring.points, off), n = at.length, ways = ([1, -1] as const).map(step => {
        const out: Pt[] = [];
        for (let i = a; i !== b; i = (i + step + n) % n) out.push(at[step > 0 ? (i + 1) % n : i]!);
        const all = [from, ...out, to];
        return {out, long: all.slice(1).reduce((s, p, i) => s + dist(all[i]!, p), 0)};
    });
    return (ways[0]!.long <= ways[1]!.long ? ways[0]! : ways[1]!).out.map(roundPt).filter((p, i, all) => dist(p, i ? all[i - 1]! : from) > 1e-3 && dist(p, to) > 1e-3);
}

// ── overhead ────────────────────────────────────────────────────────────────

/** Where the middle of a line runs that hangs under the ceiling or the slope over p, or lies in it. */
export function overheadAt(doc: HomeDoc, levelId: Id, p: Pt, off: number): number | null {
    const c = ceilingAt(doc, levelId, p);
    if (c === null) return null;
    const e = 0.01, slope = (d: Pt): number => {
        const up = ceilingAt(doc, levelId, add(p, d)), down = ceilingAt(doc, levelId, sub(p, d)), a = up === null ? NaN : (up - c) / e, b = down === null ? NaN : (c - down) / e;
        // at a ridge the two sides differ: the flatter one is as good as the other
        const all = [a, b].filter(v => Number.isFinite(v) && Math.abs(v) < 8);
        return all.length ? all.reduce((x, y) => (Math.abs(y) < Math.abs(x) ? y : x)) : 0;
    };
    return r4(c - off * Math.hypot(1, slope({x: e, y: 0}), slope({x: 0, y: e})));
}
/** The points between two places overhead where the way bends: at the foot of a slope, at the ridge, where the ceiling begins. */
export function bendsOverhead(doc: HomeDoc, levelId: Id, a: Pt, b: Pt, off: number): LinePoint[] {
    const long = dist(a, b), n = Math.min(160, Math.max(6, Math.ceil(long / 0.08))), at = (t: number): Pt => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
    const h = Array.from({length: n + 1}, (_, i) => ceilingAt(doc, levelId, at(i / n)));
    const out: LinePoint[] = [];
    const flat = (i: number): boolean => Math.abs(h[i]! - 2 * h[i + 1]! + h[i + 2]!) < 1e-4;
    if (h.some(v => v === null)) return out;
    for (let i = 0; i + 2 <= n; i++) {
        if (flat(i)) continue;
        // the bend is between here and the next places that lie straight again
        let k = i + 1;
        while (k + 2 <= n && !flat(k)) k++;
        const first = i, u0 = h[i + 1]! - h[i]!, r = Math.min(k, n - 1), u1 = h[r + 1]! - h[r]!;
        // where the two straight ones meet: h(first) + u0 (t − first) = h(r) + u1 (t − r)
        const t = Math.abs(u0 - u1) > 1e-7 ? (h[r]! - h[first]! + u0 * first - u1 * r) / (u0 - u1) : NaN;
        i = k;
        if (!(t > 0.02 && t < n - 0.02 && t > first - 1 && t < r + 1)) continue;
        const p = at(t / n), c = h[first]! + u0 * (t - first);
        // the two offset planes meet a hair beside the bend; that is less than anybody can bend a pipe
        const k0 = (u0 * n) / long, k1 = (u1 * n) / long, w0 = Math.hypot(1, k0), w1 = Math.hypot(1, k1), shift = (off * (w0 - w1)) / (k0 - k1);
        const q = {x: p.x + ((b.x - a.x) / long) * shift, y: p.y + ((b.y - a.y) / long) * shift};
        out.push({...roundPt(q), z: r4(c + k0 * shift - off * w0)});
    }
    return out;
}

// ── openings, corners ───────────────────────────────────────────────────────

export interface Beside { /** on the bare face */ p: Pt; what: 'corner' | 'opening'; d: number }
/** What is next to a place on a wall on both sides at that height: the corner, or the edge of a door or a window. `back`: against `dir`. */
export function besideOnFace(doc: HomeDoc, levelId: Id, at: OnRing, p: Pt, z: number): {back: Beside; on: Beside} {
    const {points} = at.ring, a = points[at.side]!, b = points[(at.side + 1) % points.length]!, s = dot(sub(p, a), at.dir), out: {back: Beside; on: Beside} = {
        back: {p: a, what: 'corner', d: s}, on: {p: b, what: 'corner', d: dist(a, b) - s},
    };
    for (const [lo, hi, low, high] of openingsOn(doc, levelId, a, b)) {
        if (z < low || z > high) continue;
        for (const e of [lo, hi]) {
            const d = s - e, side = d >= 0 ? 'back' : 'on';
            if (e > 1e-3 && e < dist(a, b) - 1e-3 && Math.abs(d) < out[side].d) out[side] = {p: add(a, mul(at.dir, e)), what: 'opening', d: Math.abs(d)};
        }
    }
    return out;
}
/** Doors and windows in a stretch of face: from, to along it, sill and top, and which one. */
function openingsOn(doc: HomeDoc, levelId: Id, a: Pt, b: Pt): [number, number, number, number, Id][] {
    const dir = norm(sub(b, a)), long = dist(a, b), out: [number, number, number, number, Id][] = [];
    for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId];
        if (!w || w.levelId !== levelId || w.sagitta) continue;
        const d = norm(sub(w.b, w.a));
        if (Math.abs(cross(d, dir)) > 1e-3 || Math.abs(Math.abs(cross(dir, sub(w.a, a))) - w.thickness / 2) > 0.005) continue;
        const m = dot(sub(add(w.a, mul(d, o.pos)), a), dir);
        if (m + o.width / 2 > 0 && m - o.width / 2 < long) out.push([m - o.width / 2, m + o.width / 2, o.sill, o.sill + o.height, o.id]);
    }
    return out;
}
/** Does a level piece on a wall run across a door or a window? */
export const crossesOpening = (doc: HomeDoc, levelId: Id, off: number, a: LinePoint, b: LinePoint): boolean => openingsAcross(doc, levelId, off, a, b).length > 0;
/** The doors and windows a level piece on a wall runs across. */
export function openingsAcross(doc: HomeDoc, levelId: Id, off: number, a: LinePoint, b: LinePoint): Id[] {
    const at = dist(a, b) > 1e-3 ? ringAt(doc, levelId, {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, off, 0.004, norm(sub(b, a))) : null;
    if (!at || Math.abs(cross(at.dir, norm(sub(b, a)))) > 1e-2) return [];
    const p = at.ring.points[at.side]!, q = at.ring.points[(at.side + 1) % at.ring.points.length]!, [s, e] = [dot(sub(a, p), at.dir), dot(sub(b, p), at.dir)], z = [a.z, b.z];
    return openingsOn(doc, levelId, p, q).flatMap(([lo, hi, low, high, id]) => (Math.max(s, e) > lo + 1e-3 && Math.min(s, e) < hi - 1e-3 && Math.max(...z) > low + 1e-3 && Math.min(...z) < high - 1e-3 ? [id] : []));
}

/** The wall whose face a place on a run is at. */
export function wallOf(doc: HomeDoc, levelId: Id, at: OnRing, p: Pt): Id | null {
    const face = sub(p, mul(leftOf(at.dir), at.off));
    for (const {wall, left, right} of levelGraph(doc, levelId).outlines.values()) for (const line of [left, right]) for (let i = 0; i + 1 < line.length; i++) {
        if (nearestOnSegment(face, line[i]!, line[i + 1]!).d < 0.01 && Math.abs(cross(norm(sub(line[i + 1]!, line[i]!)), at.dir)) < 0.02) return wall.id;
    }
    return null;
}

/** The place on the other side of the wall, straight through; null where there is no wall behind the face, or no other side. */
export function throughWall(doc: HomeDoc, levelId: Id, at: OnRing, p: Pt): Pt | null {
    const n = leftOf(at.dir), face = sub(p, mul(n, at.off));
    let best: number | null = null;
    for (const {wall, left, right} of levelGraph(doc, levelId).outlines.values()) for (const line of [left, right]) for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]!, b = line[i + 1]!, d = norm(sub(b, a));
        if (dist(a, b) < 1e-3 || Math.abs(cross(d, at.dir)) > 0.02) continue;
        const deep = dot(sub(face, a), n), s = dot(sub(face, a), d);
        if (deep > 0.02 && deep <= wall.thickness + 0.02 && s > -0.02 && s < dist(a, b) + 0.02 && (best === null || deep < best)) best = deep;
    }
    return best === null ? null : roundPt(sub(face, mul(n, best + at.off)));
}

// ── on it or in it ──────────────────────────────────────────────────────────

/** The faces a point of a line is at, each with how far in front of it the point is: both walls in a corner. */
function wallsAt(doc: HomeDoc, l: Pick<Line, 'levelId' | 'diameter'>, p: Pt, laid: Laid): {a: Pt; dir: Pt; off: number}[] {
    const r = l.diameter / 2, out: {a: Pt; dir: Pt; off: number}[] = [];
    for (const {points} of faceRings(doc, l.levelId)) points.forEach((a, i) => {
        const b = points[(i + 1) % points.length]!, dir = norm(sub(b, a)), off = dot(sub(p, a), leftOf(dir)), s = dot(sub(p, a), dir);
        if (s < -0.08 || s > dist(a, b) + 0.08 || (laid === 'on' ? Math.abs(off - r) > 0.002 : off > -1e-3 || off < -(r + COVER + 0.03))) return;
        if (!out.some(x => Math.abs(cross(x.dir, dir)) < 0.02)) out.push({a, dir, off});
    });
    return out;
}
const level = (doc: HomeDoc, l: Line, p: LinePoint, laid: Laid): number | null => {
    const h = levelOf(doc, l.levelId)?.height ?? 2.5, now = offFace(l.diameter, laid), then = offFace(l.diameter, laid === 'on' ? 'in' : 'on');
    return Math.abs(p.z - now) < 0.002 ? r4(then) : Math.abs(p.z - (h - now)) < 0.002 ? r4(h - then) : null;
};
/** How a line is laid, as far as it runs along walls, floors and ceilings; null: it does not. */
export function laidOf(doc: HomeDoc, l: Line): Laid | null {
    if (l.kind === 'radio' || l.kind === 'hose' || l.kind === 'drip') return null;
    const free = l.points.filter((_, i) => !(i === 0 && l.from) && !(i === l.points.length - 1 && l.to)), of = free.length ? free : l.points;
    const n = (laid: Laid): number => of.filter(p => wallsAt(doc, l, p, laid).length || level(doc, l, p, laid) !== null).length, on = n('on'), inside = n('in');
    return !on && !inside ? null : on >= inside ? 'on' : 'in';
}
/** The points of a line laid the other way: each as far behind its face as it is now in front of it, or the other way round. Ends at things stay. */
export function laidAs(doc: HomeDoc, l: Line, laid: Laid): LinePoint[] {
    const was: Laid = laid === 'on' ? 'in' : 'on', to = offFace(l.diameter, laid), last = l.points.length - 1;
    return l.points.flatMap((p, i) => {
        const at = wallsAt(doc, l, p, was), [a, b] = at, move = (x: {dir: Pt; off: number}): Pt => add(p, mul(leftOf(x.dir), to - x.off));
        const q = a && b ? lineIntersect(move(a), a.dir, move(b), b.dir)?.p ?? move(a) : a ? move(a) : p;
        const next: LinePoint = {...roundPt(q), z: level(doc, l, p, was) ?? p.z}, held = (i === 0 && !!l.from) || (i === last && !!l.to);
        if (!held || dist3(next, p) < 1e-4) return [next];
        return i === 0 ? [{...p}, next] : [next, {...p}];
    });
}

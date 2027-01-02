// A pipe or a cable on a wall, in it or under a ceiling goes along when the wall is pulled, turned, lengthened or gets another thickness, and when the
// storey gets another height. Nothing is stored that fastens it: what lies on which face is read from where everything was before the step, and put back
// on the same face after it. Being a reconciler it holds for every command, and during a drag each look starts from the house before the drag.
import {current, isDraft} from 'immer';
import {COVER, overheadAt} from '../../geom/line-faces.ts';
import {isBent, isUpright} from '../../geom/lines.ts';
import {ceilingAt} from '../../geom/on-roof.ts';
import {wallArc, wallAxisAt, wallAxisLength} from '../../geom/openings.ts';
import {add, cross, dist, dot, leftOf, lerp, lineIntersect, mul, nearestOnSegment, norm, r4, sub} from '../../geom/vec.ts';
import {levelGraph, type WallOutline} from '../../geom/walls.ts';
import type {HomeDoc, Id, Level, Line, LinePoint, Opening, Pt, Wall} from '../types.ts';
import {atThing, samePlace, tidy} from './line-points.ts';

/** so far from its face the middle of a line on it may be, over its radius */
const REACH = 0.005;
/** what is no further below the ceiling belongs to it, everything else to the floor */
const UNDER_CEILING = 0.3;
/** so near to a door or a window a point stays beside it, wherever that goes in its wall */
const BESIDE = 0.3;
/** a line in the floor is still on its own storey */
const IN_FLOOR = 0.05;
const SAME = 1e-4;

/** Where a point is on a wall: metres along its axis from a, the side, and how far in front of that face (behind it: negative). */
interface Hold { wall: Wall; side: 1 | -1; off: number; s: number; /** the face there, along the axis */ lo: number; hi: number }
interface Point {
    holds: Hold[];
    /** the storey it is in: that of the line, or the one a riser has come to */
    level: Level;
    /** what its height counts from, if not from the floor */
    top: 'ceiling' | {/** square to the slope */ off: number} | null;
}
/** A wall a piece runs along: where it is on it at the beginning and at the end of that stretch, and how far along the piece that is. */
interface Stretch { from: Hold; to: Hold; t0: number; t1: number }
interface Laying { points: Point[]; pieces: Stretch[][] }

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
const faceOf = (o: WallOutline, side: 1 | -1): Pt[] => (side > 0 ? o.left : o.right);
const moved = (a: Pt, b: Pt): boolean => dist(a, b) > SAME;
const sameShape = (v: Wall, w: Wall): boolean => v === w
    || (!moved(v.a, w.a) && !moved(v.b, w.b) && v.thickness === w.thickness && (v.sagitta ?? 0) === (w.sagitta ?? 0) && v.levelId === w.levelId);

/** How far along the axis a face begins and ends. */
function span(o: WallOutline, side: 1 | -1): [number, number] {
    if (wallArc(o.wall)) return [0, wallAxisLength(o.wall)];
    const face = faceOf(o, side), d = norm(sub(o.wall.b, o.wall.a));
    return [dot(sub(face[0]!, o.wall.a), d), dot(sub(face.at(-1)!, o.wall.a), d)];
}
/** Nearest place on a run of points, and the direction there. */
function onRun(run: readonly Pt[], p: Pt): {p: Pt; dir: Pt; d: number} {
    let best = {p: run[0]!, dir: {x: 1, y: 0}, d: Infinity};
    for (let i = 0; i + 1 < run.length; i++) {
        const a = run[i]!, b = run[i + 1]!, q = nearestOnSegment(p, a, b);
        if (q.d < best.d && dist(a, b) > SAME) best = {p: q.p, dir: norm(sub(b, a)), d: q.d};
    }
    return best;
}
function holdOn(o: WallOutline, p: Pt): Hold {
    const w = o.wall, arc = wallArc(w);
    if (!arc) {
        const d = norm(sub(w.b, w.a)), q = dot(sub(p, w.a), leftOf(d)), side = q >= 0 ? 1 : -1, [lo, hi] = span(o, side);
        return {wall: w, side, off: Math.abs(q) - w.thickness / 2, s: dot(sub(p, w.a), d), lo, hi};
    }
    const full = 2 * Math.PI, turn = (((Math.atan2(p.y - arc.c.y, p.x - arc.c.x) - arc.start) * arc.sense) % full + full) % full;
    // just before its beginning is not nearly all the way round
    const s = (turn > (full + arc.angle) / 2 ? turn - full : turn) * arc.r, at = wallAxisAt(w, s), side = dot(sub(p, at.p), leftOf(at.dir)) >= 0 ? 1 : -1;
    // the wall is built of flat pieces, and the line lies on those
    const f = onRun(faceOf(o, side), p), [lo, hi] = span(o, side);
    return {wall: w, side, off: dot(sub(p, f.p), leftOf(f.dir)) * side, s, lo, hi};
}

/** The walls a place is on or in; `runs`: where the line goes from there, which says in a joint whose it is. */
function holdsAt(doc: HomeDoc, levelId: Id, p: Pt, radius: number, runs: readonly Pt[]): Hold[] {
    const on: Hold[] = [], beyond: Hold[] = [], far = radius + COVER + 0.05;
    for (const o of levelGraph(doc, levelId).outlines.values()) {
        const {a, b, thickness, sagitta} = o.wall, room = thickness / 2 + Math.abs(sagitta ?? 0) + far + 0.5;
        if (p.x < Math.min(a.x, b.x) - room || p.x > Math.max(a.x, b.x) + room || p.y < Math.min(a.y, b.y) - room || p.y > Math.max(a.y, b.y) + room) continue;
        if (dist(a, b) < 0.01) continue;
        const h = holdOn(o, p);
        if (h.off > radius + REACH || h.off < -thickness / 2 - SAME) continue;
        if (h.s > h.lo - 0.002 && h.s < h.hi + 0.002) on.push(h);
        else if (h.s > h.lo - far && h.s < h.hi + far) beyond.push(h);
    }
    if (!on.length) return beyond;
    return [...on, ...beyond.filter(h => { const d = wallAxisAt(h.wall, h.s).dir; return runs.some(r => Math.abs(cross(r, d)) < 0.02); })];
}

/** The storey a point of a line is in, whichever one the line belongs to. */
function storeyOf(doc: HomeDoc, own: Level, p: LinePoint, radius: number): Level {
    if (p.z >= -IN_FLOOR && p.z <= own.height) return own;
    const h = p.z + own.elevation, at = doc.levels.filter(l => h >= l.elevation - IN_FLOOR).reduce<Level | null>((a, l) => (a && a.elevation > l.elevation ? a : l), null);
    // beside the house there are no storeys
    return at && at !== own && (ceilingAt(doc, at.id, p) !== null || holdsAt(doc, at.id, p, radius, []).length) ? at : own;
}

function layingOf(doc: HomeDoc, l: Line): Laying | null {
    const own = doc.levels.find(x => x.id === l.levelId), r = l.diameter / 2, {points} = l;
    if (!own) return null;
    const runs = points.map((p, i) => {
        const out: Pt[] = [];
        for (const step of [1, -1]) {
            let k = i + step;
            while (points[k] && samePlace(points[k]!, p)) k += step;
            if (points[k]) out.push(norm(sub(points[k]!, p)));
        }
        return out;
    });
    const at = points.map((p, i): Point => {
        const level = storeyOf(doc, own, p, r), holds = holdsAt(doc, level.id, p, r, runs[i]!), z = p.z + own.elevation - level.elevation, c = ceilingAt(doc, level.id, p);
        if (c !== null && c < level.height - 0.001) {
            const steep = c - (overheadAt(doc, level.id, p, 1) ?? c - 1), off = (c - z) / steep;
            if (off <= r + REACH && off >= -(r + COVER + 0.03)) return {holds, level, top: {off}};
        }
        const near = Math.abs(level.height - z) <= UNDER_CEILING + SAME && (c !== null || holds.length > 0);
        return {holds, level, top: near ? 'ceiling' : null};
    });
    const pieces = points.slice(1).map((q, i): Stretch[] => {
        const p = points[i]!, long = dist(p, q), level = at[i]!.level;
        if (l.kind === 'radio' || isUpright(p, q) || long < 0.01 || level !== at[i + 1]!.level) return [];
        const d = norm(sub(q, p)), out: Stretch[] = [];
        for (const o of levelGraph(doc, level.id).outlines.values()) {
            const w = o.wall, e = norm(sub(w.b, w.a));
            if (w.sagitta || Math.abs(cross(e, d)) > 0.02) continue;
            const h = holdOn(o, p), k = dot(e, d) > 0 ? 1 : -1, t = [(h.lo - h.s) * k, (h.hi - h.s) * k], t0 = Math.max(0, Math.min(...t)), t1 = Math.min(long, Math.max(...t));
            if (t1 - t0 < 0.01) continue;
            const from = holdOn(o, add(p, mul(d, t0))), to = holdOn(o, add(p, mul(d, t1)));
            if (from.side === to.side && Math.abs(from.off - to.off) < 0.001 && from.off <= r + REACH && from.off >= -w.thickness / 2 - SAME) out.push({from, to, t0, t1});
        }
        out.sort((a, b) => a.t0 - b.t0);
        return out.filter((x, k) => !k || x.t0 > out[k - 1]!.t1 - 0.01);
    });
    return {points: at, pieces};
}
// while something is dragged the house before it stays the same: what lies where is found once
let known: {walls: HomeDoc['walls']; levels: HomeDoc['levels']; roofs: HomeDoc['roofs']; of: WeakMap<Line, {laying: Laying | null}>} | null = null;
function remembered(doc: HomeDoc, l: Line): Laying | null {
    if (known?.walls !== doc.walls || known.levels !== doc.levels || known.roofs !== doc.roofs) known = {walls: doc.walls, levels: doc.levels, roofs: doc.roofs, of: new WeakMap()};
    let out = known.of.get(l);
    if (!out) known.of.set(l, out = {laying: layingOf(doc, l)});
    return out.laying;
}

// ── after the step ──────────────────────────────────────────────────────────

interface Step { before: HomeDoc; now: HomeDoc; /** doors and windows of a wall, before */ openings: ReadonlyMap<Id, Opening[]> }
const outlineNow = (x: Step, h: Hold): WallOutline | undefined => {
    const w = x.now.walls[h.wall.id];
    return w && dist(w.a, w.b) > 0.01 ? levelGraph(x.now, w.levelId).outlines.get(w.id) : undefined;
};

/** How far along its wall a point is now: as doors and windows do it (`setEnds`), and beside the one it was beside. */
function alongNow(x: Step, h: Hold, w: Wall): number {
    const was = h.wall;
    if (sameShape(was, w)) return h.s;
    const L = wallAxisLength(was), M = wallAxisLength(w), a = moved(was.a, w.a), b = moved(was.b, w.b);
    let beside: {to: number; d: number} | null = null;
    for (const o of x.openings.get(was.id) ?? []) {
        const now = x.now.openings[o.id];
        if (now?.wallId !== w.id) continue;
        for (const k of [-1, 1]) {
            const d = h.s - (o.pos + (k * o.width) / 2);
            if (Math.abs(d) <= BESIDE && (!beside || Math.abs(d) < beside.d)) beside = {to: now.pos + (k * now.width) / 2 + d, d: Math.abs(d)};
        }
    }
    if (beside) return beside.to;
    if (!a && !b) return h.s;
    const d = norm(sub(was.b, was.a)), e = norm(sub(w.b, w.a)), turned = !!was.sagitta || !!w.sagitta || Math.abs(cross(d, e)) > 1e-4 || dot(d, e) < 0;
    // pushed as it is
    if (Math.abs(L - M) < 2 * SAME && a && b) return h.s;
    if (!turned) return dot(sub(add(was.a, mul(d, h.s)), w.a), e);
    return a && b ? (h.s * M) / (L || 1) : a ? M - (L - h.s) : h.s;
}
/** The line of the face, as far in front of it as before, and the place on it. */
function lineNow(x: Step, h: Hold, s?: number): {p: Pt; dir: Pt; s: number; o: WallOutline} | null {
    const o = outlineNow(x, h);
    if (!o) return null;
    const w = o.wall, u = s ?? alongNow(x, h, w), at = wallAxisAt(w, u), n = mul(leftOf(at.dir), h.side);
    if (!w.sagitta) return {p: add(at.p, mul(n, w.thickness / 2 + h.off)), dir: at.dir, s: u, o};
    const f = onRun(faceOf(o, h.side), add(at.p, mul(n, w.thickness / 2)));
    return {p: add(f.p, mul(leftOf(f.dir), h.side * h.off)), dir: f.dir, s: u, o};
}
function placeNow(x: Step, holds: readonly Hold[], radius: number): Pt | null {
    const all = holds.flatMap(h => { const at = lineNow(x, h); return at ? [{h, ...at}] : []; });
    // in a corner it stays in the corner
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) {
        const q = Math.abs(cross(a.dir, b.dir)) > 0.02 ? lineIntersect(a.p, a.dir, b.p, b.dir)?.p : undefined;
        if (q && [a, b].every(c => onRun(c.o.axis, q).d < c.o.wall.thickness * 1.5 + radius + 0.1)) return q;
    }
    const one = all[0];
    if (!one) return null;
    const {h, o} = one, [lo, hi] = span(o, h.side);
    // round a free end it goes with the end
    if (h.s < h.lo - 0.002) return lineNow(x, h, lo + h.s - h.lo)!.p;
    if (h.s > h.hi + 0.002) return lineNow(x, h, hi + h.s - h.hi)!.p;
    const gap = Math.max(0, h.off), least = lo + Math.min(gap, h.s - h.lo), most = hi - Math.min(gap, h.hi - h.s);
    if ((one.s >= least - SAME && one.s <= most + SAME) || least > most) return one.p;
    // the wall may have been cut in two, and it lies on the other half
    if (holdsAt(x.now, o.wall.levelId, one.p, radius, []).some(q => Math.abs(q.off - h.off) < 0.001 && q.s > q.lo && q.s < q.hi)) return one.p;
    return lineNow(x, h, Math.min(most, Math.max(least, one.s)))!.p;
}

/** `was` before the step, `is` in it: the same but for ends that went along with their things. Null: nothing is to be changed. */
function laidAgain(x: Step, was: Line, is: Line, own: Level): LinePoint[] | null {
    const laying = remembered(x.before, was), ownNow = x.now.levels.find(v => v.id === is.levelId);
    if (!laying || !ownNow) return null;
    const {points} = laying, r = was.diameter / 2, old = was.points, drawn = is.points, n = old.length, loose = isBent(is) || is.kind === 'radio';
    const held = old.map((_, i) => atThing(is, i)), xy: (Pt | null)[] = [], dz: (number | null)[] = [];
    points.forEach((p, i) => {
        xy.push(held[i] ? null : placeNow(x, p.holds, r));
        const level = x.now.levels.find(v => v.id === p.level.id);
        if (held[i] || !level) return void dz.push(null);
        const shift = level.elevation - p.level.elevation - (ownNow.elevation - own.elevation);
        if (p.top && p.top !== 'ceiling') {
            const z = overheadAt(x.now, level.id, xy[i] ?? old[i]!, p.top.off);
            return void dz.push(z === null ? shift : z + level.elevation - ownNow.elevation - old[i]!.z);
        }
        dz.push(p.top ? shift + level.height - p.level.height : p.holds.length || Math.abs(shift) > SAME ? shift : null);
    });
    // what is on no face itself: an upright piece stays upright, a level run level
    const spread = <T>(to: (T | null)[], joined: (a: LinePoint, b: LinePoint) => boolean): void => {
        for (const step of [1, -1]) for (let i = step > 0 ? 1 : n - 2; i >= 0 && i < n; i += step) {
            const from = i - step;
            if (to[i] === null && !held[i] && !held[from] && to[from] !== null && joined(old[i]!, old[from]!)) to[i] = to[from]!;
        }
    };
    spread(xy, samePlace);
    if (!loose) spread(dz, (a, b) => Math.abs(a.z - b.z) < SAME && !samePlace(a, b));
    const next = old.map((p, i): LinePoint => {
        if (held[i]) return {...drawn[i]!};
        const q = xy[i], z = r4(p.z + (dz[i] ?? 0));
        return {...(q && moved(q, p) ? {x: r4(q.x), y: r4(q.y)} : {x: p.x, y: p.y}), z: Math.abs(z - p.z) < SAME ? p.z : z};
    });
    const out: LinePoint[] = [next[0]!];
    for (let i = 0; i + 1 < n; i++) {
        const a = next[i]!, b = next[i + 1]!, level = Math.abs(old[i]!.z - old[i + 1]!.z) < SAME, bent = level && Math.abs(a.z - b.z) >= SAME;
        // where it begins at a thing that stayed, an upright piece goes to it
        const up = bent && !loose && held[i] !== held[i + 1], za = up && held[i] ? b.z : a.z, zb = up && held[i + 1] ? a.z : b.z;
        if (up && held[i]) out.push({...a, z: b.z});
        for (const q of bends(x, laying.pieces[i]!, points[i]!, points[i + 1]!, a, b, dist(old[i]!, old[i + 1]!))) out.push({x: r4(q.p.x), y: r4(q.p.y), z: r4(za + (zb - za) * q.t)});
        if (up && held[i + 1]) out.push({...b, z: a.z});
        out.push(b);
    }
    const same = out.length === n && out.every((p, i) => p.x === drawn[i]!.x && p.y === drawn[i]!.y && p.z === drawn[i]!.z);
    return same ? null : tidy(out);
}
/** The corners a piece needs now that the walls it runs along no longer lie in one line. */
function bends(x: Step, walls: readonly Stretch[], from: Point, to: Point, a: Pt, b: Pt, long: number): {p: Pt; t: number}[] {
    const all = walls.flatMap(w => { const p = lineNow(x, w.from), q = lineNow(x, w.to); return p && q && !p.o.wall.sagitta ? [{...w, p, q}] : []; }), out: {p: Pt; t: number}[] = [];
    if (!all.length || all.every(w => sameShape(w.from.wall, w.p.o.wall))) return out;
    const foot = (q: Pt, on: {p: Pt; dir: Pt}): Pt => add(on.p, mul(on.dir, dot(sub(q, on.p), on.dir)));
    const first = all[0]!, last = all.at(-1)!, is = (p: Point, w: Stretch): boolean => p.holds.some(h => h.wall.id === w.from.wall.id);
    const start = foot(a, first.p), end = foot(b, last.q);
    if (is(from, first) && dist(start, a) > 0.001) out.push({p: start, t: 0});
    all.slice(1).forEach((w, i) => {
        const v = all[i]!, t = (v.t1 + w.t0) / 2 / long;
        const q = Math.abs(cross(v.q.dir, w.p.dir)) > 0.002 ? lineIntersect(v.q.p, v.q.dir, w.p.p, w.p.dir)?.p : undefined;
        if (q && dist(q, v.q.p) < 1 + dist(v.q.p, w.p.p)) out.push({p: q, t});
        else if (Math.abs(dot(sub(w.p.p, v.q.p), leftOf(v.q.dir))) > 0.001) {
            const m = lerp(v.q.p, w.p.p, 0.5);
            out.push({p: foot(m, v.q), t}, {p: foot(m, w.p), t});
        }
    });
    if (is(to, last) && dist(end, b) > 0.001) out.push({p: end, t: 1});
    return out;
}

/** Store reconciler, after `followThings`. A line whose points were changed in the same step was put where somebody wants it, and a locked one stays. */
export function followWalls(draft: HomeDoc, before: HomeDoc): void {
    const lines = plain(draft.lines);
    if (!Object.keys(lines).length) return;
    const walls = plain(draft.walls), levels = plain(draft.levels), roofs = plain(draft.roofs);
    if (walls === before.walls && levels === before.levels && roofs === before.roofs) return;
    const storeys = levels.length !== before.levels.length || levels.some((l, i) => { const o = before.levels[i]!; return o.id !== l.id || o.height !== l.height || o.elevation !== l.elevation; });
    const all = Object.values(walls), shapes = all.length !== Object.keys(before.walls).length || all.some(w => !before.walls[w.id] || !sameShape(before.walls[w.id]!, w));
    if (roofs === before.roofs && !storeys && !shapes) return;
    const openings = new Map<Id, Opening[]>();
    for (const o of Object.values(before.openings)) {
        const list = openings.get(o.wallId);
        if (list) list.push(o); else openings.set(o.wallId, [o]);
    }
    const step: Step = {before, now: plain(draft), openings};
    for (const l of Object.values(lines)) {
        const was = before.lines[l.id], own = before.levels.find(v => v.id === l.levelId);
        if (!was || !own || l.locked || was.levelId !== l.levelId || was.points.length !== l.points.length || l.points.length < 2) continue;
        if (l !== was && l.points.some((p, i) => { const q = was.points[i]!; return !atThing(l, i) && (p.x !== q.x || p.y !== q.y || p.z !== q.z); })) continue;
        const next = laidAgain(step, was, l, own);
        if (next) draft.lines[l.id]!.points = next;
    }
}

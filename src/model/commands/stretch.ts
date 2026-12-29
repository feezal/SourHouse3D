// A measure between two places along a direction, as the dimension chains around a house give them: from a corner to a window,
// from window to window, over all. Another number stretches the storey there: what lies beyond the end that moves goes along as a
// whole — walls, partitions, openings, furniture — so that this one measure changes and its neighbours keep theirs.
import {current, isDraft} from 'immer';
import {add, dist, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, r4, roundPt, sub} from '../../geom/vec.ts';
import {onLevel} from '../doc.ts';
import type {EntityRef, HomeDoc, Id, Pt, Wall} from '../types.ts';
import {axisPoints, collectChain, dirOf, extentOf, isStraight, LINE_TOL, openingsOf, otherEnd, parallel, plainWalls, type End} from './lines.ts';
import {fitOpenings, moveWallLine, type MoveResult} from './reshape.ts';

export interface Span {
    levelId: Id;
    /** unit vector; `a` and `b` are places along it (dot(p, dir)), a < b */
    dir: Pt;
    a: number;
    b: number;
    /** doors and windows with an edge at that end; an end without any is a corner of the walls */
    jambs: Record<End, readonly Id[]>;
    /** a curved wall whose outermost point is at `end`: the measure is how far it bulges */
    bow?: {wall: Id; end: End};
}

const NEAR = 0.004;
const LEAST = 0.05, LEAST_OPENING = 0.3;
const ORIGIN: Pt = {x: 0, y: 0};
const across = (w: Wall, dir: Pt): boolean => Math.abs(dot(dirOf(w), dir)) < 0.02;
/** How far the wall's body reaches along v. */
const reach = (w: Wall, v: Pt): [number, number] => {
    const [lo, hi] = extentOf(axisPoints(w), ORIGIN, v);
    return [lo - w.thickness / 2, hi + w.thickness / 2];
};
const isCorner = (s: Span, end: End): boolean => s.jambs[end].length === 0;

function wallsAt(walls: readonly Wall[], s: Span, end: End): Wall[] {
    return walls.filter(w => {
        if (!across(w, s.dir)) return false;
        const [lo, hi] = reach(w, s.dir);
        return lo <= s[end] + NEAR && hi >= s[end] - NEAR;
    });
}

/** What stands at an end of the measure: the walls, or the doors and windows. */
export function spanRefs(doc: HomeDoc, s: Span, end: End): EntityRef[] {
    if (s.bow?.end === end) return [{kind: 'wall', id: s.bow.wall}];
    if (!isCorner(s, end)) return s.jambs[end].map(id => ({kind: 'opening', id}));
    return wallsAt(plainWalls(doc, s.levelId), s, end).map(w => ({kind: 'wall', id: w.id}));
}

/** The ends that can move, the usual one first: the right or lower one. */
export function spanEnds(doc: HomeDoc, s: Span): End[] {
    if (s.bow) return [s.bow.end];
    return (['b', 'a'] as const).filter(e => spanRefs(doc, s, e).length > 0);
}

/** Tries a change on a copy until everything that has to move together can go equally far, then makes it. */
function together(draft: HomeDoc, want: number, change: (d: HomeDoc, delta: number) => number): MoveResult {
    const plain = isDraft(draft) ? current(draft) : draft;
    let go = want;
    for (let i = 0; i < 6 && Math.abs(go) > 1e-6; i++) {
        const got = change(structuredClone(plain), go);
        if (Math.abs(got - go) < 1e-6) break;
        go = got;
    }
    if (Math.abs(go) <= 1e-6) return {delta: 0, clamped: Math.abs(want) > 1e-6, walls: []};
    change(draft, go);
    return {delta: go, clamped: Math.abs(go - want) > 1e-6, walls: []};
}

/** Another length for the measure; `end` is the end that moves. */
export function setSpan(draft: HomeDoc, s: Span, length: number, end: End = 'b'): MoveResult {
    const none: MoveResult = {delta: 0, clamped: false, walls: []};
    const now = s.b - s.a;
    if (!(length >= 0) || Math.abs(length - now) < 1e-6) return none;
    if (s.bow) {
        const w = draft.walls[s.bow.wall];
        if (!w?.sagitta || w.locked) return none;
        const was = Math.abs(w.sagitta), next = Math.max(LEAST, was + length - now);
        w.sagitta = r4(Math.sign(w.sagitta) * next);
        return {delta: next - was, clamped: Math.abs(next - was - (length - now)) > 1e-6, walls: [w.id]};
    }
    const grown = new Set(s.jambs.a.filter(id => s.jambs.b.includes(id)));
    const least = grown.size ? LEAST_OPENING : LEAST;
    const want = Math.max(Math.min(least, now), length) - now;
    const r = together(draft, want, (d, delta) => stretch(d, s, end, delta, grown));
    return {...r, clamped: Math.abs(r.delta - (length - now)) > 1e-6};
}

/** Returns how far it could go; `delta` > 0 makes the measure longer. */
function stretch(draft: HomeDoc, s: Span, end: End, delta: number, grown: ReadonlySet<Id>): number {
    // seen from the end that stays, everything beyond `stop` moves outwards
    const out = mul(s.dir, end === 'b' ? 1 : -1), stop = end === 'b' ? s.b : -s.a, corner = isCorner(s, end);
    const at = (p: Pt): number => dot(p, out);
    const walls = plainWalls(draft, s.levelId), rooms = onLevel(draft.rooms, s.levelId).map(r => r.polygon.map(p => ({x: p.x, y: p.y})));
    const edge = Math.max(...walls.map(w => reach(w, out)[1]));

    const touching = new Set(corner ? wallsAt(walls, s, end).map(w => w.id) : []);
    const lines: {at: number; wall: Wall}[] = [], seen = new Set<Id>();
    for (const w of walls) {
        const [lo, hi] = reach(w, out), middle = (lo + hi) / 2;
        if (seen.has(w.id) || !across(w, s.dir) || !(touching.has(w.id) || middle > stop)) continue;
        for (const c of collectChain(walls, [w.id])) seen.add(c.id);
        lines.push({at: middle, wall: w});
    }

    // everything is put where it belongs afterwards: the lines know nothing of each other
    const openings = walls.filter(w => isStraight(w) && parallel(dirOf(w), s.dir)).flatMap(w => openingsOf(draft, w.id).map(o => {
        const p = add(w.a, mul(dirOf(w), o.pos));
        return {id: o.id, wall: w.id, p, half: o.width / 2, grows: grown.has(o.id), moves: !grown.has(o.id) && (at(p) > stop + 1e-4 || s.jambs[end].includes(o.id))};
    }));
    if (delta < 0) {
        let room = -delta;
        const moving = new Set(walls.filter(w => seen.has(w.id)).map(w => w.id));
        // where partitions meet the wall there is no place for a door either
        const joins = openings.flatMap(o => o.id === openings.find(q => q.wall === o.wall)!.id ? walls.filter(w => across(w, s.dir)).flatMap(w => {
            const p = [w.a, w.b].find(e => nearestOnSegment(e, draft.walls[o.wall]!.a, draft.walls[o.wall]!.b).d <= draft.walls[o.wall]!.thickness / 2 + 0.01);
            return p ? [{wall: o.wall, p, half: w.thickness / 2, grows: false, moves: moving.has(w.id), join: true}] : [];
        }) : []);
        const all = [...openings.map(o => ({...o, join: false})), ...joins];
        for (const o of all) if (o.moves) for (const q of all) {
            const gap = at(o.p) - o.half - at(q.p) - q.half;
            if (q.wall === o.wall && !q.moves && !q.grows && !(o.join && q.join) && gap >= -1e-6) room = Math.min(room, Math.max(0, gap));
        }
        if (room < -delta - 1e-6) return -room;
    }

    const beyond = (p: Pt): boolean => at(p) > stop + 1e-4 && at(p) < edge;
    const things = [...onLevel(draft.items, s.levelId), ...onLevel(draft.stairs, s.levelId)]
        .filter(i => !i.locked && beyond(i) && rooms.some(r => pointInPolygon(i, r))).map(thing => ({thing, x: thing.x, y: thing.y}));
    const ends = onLevel(draft.dimensions, s.levelId).filter(m => !m.locked)
        .flatMap(m => (['a', 'b'] as const).filter(e => beyond(m[e])).map(e => ({m, e, p: {x: m[e].x, y: m[e].y}})));

    // outwards the furthest line goes first, inwards the nearest: none is in the other's way
    lines.sort((p, q) => (q.at - p.at) * Math.sign(delta));
    for (const {wall} of lines) {
        if (!draft.walls[wall.id]) continue;
        const k = dot(leftOf(dirOf(wall)), out), r = moveWallLine(draft, [wall.id], delta * k).delta / k;
        if (Math.abs(r - delta) > 1e-6) return Math.abs(r) < 1e-6 ? 0 : r;
    }
    const step = mul(out, delta);
    for (const {thing, x, y} of things) {
        thing.x = r4(x + step.x);
        thing.y = r4(y + step.y);
    }
    for (const {m, e, p} of ends) m[e] = roundPt(add(p, step));
    const touched = new Set<Id>();
    for (const x of openings) {
        const o = draft.openings[x.id], w = draft.walls[x.wall];
        if (!o || !w) continue;
        if (x.grows) o.width = r4(o.width + delta);
        const p = x.moves ? add(x.p, step) : x.grows ? add(x.p, mul(step, 0.5)) : x.p;
        o.pos = r4(dot(sub(p, w.a), norm(sub(w.b, w.a))));
        touched.add(w.id);
    }
    for (const id of touched) fitOpenings(openingsOf(draft, id), dist(draft.walls[id]!.a, draft.walls[id]!.b));
    return delta;
}

// ---------------------------------------------------------------- measures the user drew

/** The walls a drawn measure hangs on, square to it; null when an end is in the open or both are on one wall line. */
export function dimensionWalls(doc: HomeDoc, id: Id): Record<End, Id> | null {
    const m = doc.dimensions[id];
    if (!m || m.locked || dist(m.a, m.b) < 0.01) return null;
    const walls = plainWalls(doc, m.levelId), dir = norm(sub(m.b, m.a));
    const on = (p: Pt): Wall | undefined => walls.find(w => {
        if (!isStraight(w) || Math.abs(dot(dirOf(w), dir)) > 0.002) return false;
        const s = dot(sub(p, w.a), dirOf(w));
        return Math.abs(dot(sub(p, w.a), leftOf(dirOf(w)))) <= w.thickness / 2 + LINE_TOL && s >= -w.thickness && s <= dist(w.a, w.b) + w.thickness;
    });
    const a = on(m.a), b = on(m.b);
    if (!a || !b || collectChain(walls, [a.id]).some(w => w.id === b.id)) return null;
    return {a: a.id, b: b.id};
}

/** A drawn measure gets another length: the wall line at `end` moves. */
export function setDimensionLength(draft: HomeDoc, id: Id, length: number, end: End = 'b'): MoveResult {
    const at = dimensionWalls(draft, id), m = draft.dimensions[id];
    if (!at || !m || !(length > 0)) return {delta: 0, clamped: false, walls: []};
    const out = norm(sub(m[end], m[otherEnd(end)])), w = draft.walls[at[end]]!, k = dot(leftOf(dirOf(w)), out);
    const r = moveWallLine(draft, [w.id], (length - dist(m.a, m.b)) * k);
    return {...r, delta: r.delta / k};
}

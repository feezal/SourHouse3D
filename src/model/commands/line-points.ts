// What is typed and pulled at the points of a pipe, a hose, a cable. A length moves the end of its piece and what comes after it; what is laid
// with corners keeps them: a level run stays level and an upright piece upright. An end at the port of a thing stays there.
import {current, isDraft} from 'immer';
import {laidAs, laidOf, type Laid} from '../../geom/line-faces.ts';
import {isBent, isUpright} from '../../geom/lines.ts';
import {EPS_JOIN, cross, r4} from '../../geom/vec.ts';
import type {HomeDoc, Id, Line, LinePoint} from '../types.ts';

type Route = Pick<Line, 'points' | 'from' | 'to' | 'kind'>;
const round = (p: LinePoint): LinePoint => ({x: r4(p.x), y: r4(p.y), z: r4(p.z)});
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-4;
export const samePlace = (a: LinePoint, b: LinePoint): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= EPS_JOIN;

/** Does this point belong to a thing? */
export const atThing = (l: Pick<Line, 'points' | 'from' | 'to'>, i: number): boolean => (i === 0 && !!l.from) || (i === l.points.length - 1 && !!l.to);
/** Points that stand above each other with this one, first and last: on the plan they are one. */
export function stackOf(points: readonly LinePoint[], i: number): [number, number] {
    let lo = i, hi = i;
    while (lo > 0 && samePlace(points[lo - 1]!, points[i]!)) lo--;
    while (hi + 1 < points.length && samePlace(points[hi + 1]!, points[i]!)) hi++;
    return [lo, hi];
}
/** The level run a point is part of. A hose lies as it lies: there it is the point alone. */
export function runOf(l: Pick<Line, 'points' | 'kind'>, i: number): [number, number] {
    let lo = i, hi = i;
    if (isBent(l)) return [i, i];
    while (lo > 0 && near(l.points[lo - 1]!.z, l.points[i]!.z)) lo--;
    while (hi + 1 < l.points.length && near(l.points[hi + 1]!.z, l.points[i]!.z)) hi++;
    return [lo, hi];
}
/** Points that came to lie on each other are one; two are always left. */
export function tidy(points: readonly LinePoint[]): LinePoint[] {
    const out = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y, p.z - points[i - 1]!.z) > 5e-4);
    // the end counts, not what lies just before it
    if (out.length > 1 && out.at(-1) !== points.at(-1)) out[out.length - 1] = points.at(-1)!;
    return out.length > 1 ? out : [points[0]!, points.at(-1)!];
}

/** Can the length of this piece be changed? Not when it runs from one thing straight to another. */
export const canStretch = (l: Pick<Line, 'points' | 'from' | 'to'>): boolean => l.points.length > 2 || !(l.from && l.to);

/** The piece from point i on gets exactly this length, along the points as they are stored. */
export function setPieceLength(draft: HomeDoc, id: Id, i: number, length: number): void {
    const l = draft.lines[id], a = l?.points[i], b = l?.points[i + 1];
    if (!l || !a || !b || !(length > 0) || !canStretch(l)) return;
    const flat = Math.hypot(b.x - a.x, b.y - a.y), rise = b.z - a.z, up = isUpright(a, b) || flat < 1e-6;
    // its two heights stay; a length that is shorter than the way up is as short as it can be
    const run = Math.sqrt(Math.max(1e-4, length ** 2 - rise ** 2)), k = up ? 0 : run / flat - 1;
    const v = up ? {x: 0, y: 0, z: Math.sign(rise || 1) * length - rise} : {x: (b.x - a.x) * k, y: (b.y - a.y) * k, z: 0};
    const last = l.points.length - 1, along = (j: number): boolean => {
        const p = l.points[j]!, q = l.points[j + 1]!, w = {x: q.x - p.x, y: q.y - p.y};
        return up ? isUpright(p, q) : Math.hypot(w.x, w.y) > 1e-3 && Math.abs(cross(w, v)) <= 1e-3 * Math.hypot(w.x, w.y) * Math.hypot(v.x, v.y);
    };
    let [from, to] = [i + 1, last], by = 1;
    if (l.to) {
        // the end is held by its thing: a later piece that runs the same way takes it up, else what comes before gives way, else the last piece
        const later = l.points.findIndex((_, j) => j > i && j < last && along(j));
        if (later > 0) to = later;
        else if (!l.from) [from, to, by] = [0, i, -1];
        else {
            const before = l.points.findLastIndex((_, j) => j < i && along(j));
            if (before >= 0) [from, to, by] = [before + 1, i, -1];
            else if (i + 1 < last) to = last - 1;
            else [from, to, by] = [1, i, -1];
        }
    }
    l.points = l.points.map((p, j) => (j >= from && j <= to ? round({x: p.x + by * v.x, y: p.y + by * v.y, z: p.z + by * v.z}) : {...p}));
}

/** A point, and with it the level run it lies in, at another height. Where the run begins at a thing, an upright piece goes to it. `alone`: the point only. */
export function setPointHeight(draft: HomeDoc, id: Id, i: number, z: number, alone = false): void {
    const l = draft.lines[id];
    if (l?.points[i]) l.points = tidy(heightened(l, i, r4(z), alone));
}
export function heightened(l: Route, i: number, z: number, alone = false): LinePoint[] {
    const [lo, hi] = alone ? [i, i] : runOf(l, i), last = l.points.length - 1;
    if (near(l.points[i]!.z, z)) return l.points.map(p => ({...p}));
    return l.points.flatMap((p, j) => {
        if (j < lo || j > hi) return [{...p}];
        const up = {x: p.x, y: p.y, z};
        // an end at a thing stays where it is
        if (!atThing(l, j)) return [up];
        return alone ? [{...p}] : j === 0 ? (last ? [{...p}, up] : [{...p}]) : [up, {...p}];
    });
}

/** A new corner on the piece that begins at point `piece`. */
export function insertPoint(draft: HomeDoc, id: Id, piece: number, p: LinePoint): void {
    const l = draft.lines[id];
    if (l?.points[piece + 1]) l.points = [...l.points.slice(0, piece + 1).map(q => ({...q})), round(p), ...l.points.slice(piece + 1).map(q => ({...q}))];
}

/** On the walls it runs along, or in them. */
export function setLaid(draft: HomeDoc, id: Id, laid: Laid): void {
    const doc = isDraft(draft) ? (current(draft) as HomeDoc) : draft, l = doc.lines[id];
    if (l && laidOf(doc, l) !== laid) draft.lines[id]!.points = tidy(laidAs(doc, l, laid));
}

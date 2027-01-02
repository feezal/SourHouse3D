// The route of a pipe, a hose, a cable: its lengths, the middle line as it is drawn, and places on it. Pure.
// Lengths and distances always go along the stored points, corner by corner, so a typed length stays the stored one; the round bends of a
// hose are only a picture. Heights here are above the floor of the line's storey, as they are stored; `inWorld` lifts them to the house's.
import {roundPath} from '../catalog/kit/shapes.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LinePoint, Pt} from '../model/types.ts';
import type {V3} from './mesh.ts';
import {EPS_JOIN, nearestOnSegment} from './vec.ts';

export const dist3 = (a: LinePoint, b: LinePoint): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const lerp3 = (a: LinePoint, b: LinePoint, t: number): LinePoint => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t});

/** The length of every piece, from point to point. */
export const pieceLengths = (points: readonly LinePoint[]): number[] => points.slice(1).map((b, i) => dist3(points[i]!, b));
/** The whole length along the stored points. */
export const lineLength = (l: Pick<Line, 'points'>): number => pieceLengths(l.points).reduce((s, x) => s + x, 0);
/** A piece that goes straight up or down: a dot on the plan. */
export const isUpright = (a: LinePoint, b: LinePoint): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= EPS_JOIN && Math.abs(a.z - b.z) > EPS_JOIN;

/** Hoses lie in bends, everything else is laid with corners. */
export const isBent = (l: Pick<Line, 'kind'>): boolean => l.kind === 'hose' || l.kind === 'drip';
export const bendRadius = (l: Pick<Line, 'diameter'>): number => Math.max(4 * l.diameter, 0.05);
/** The middle line as it is drawn: the stored points without those that lie on each other, and for a hose with round bends, none longer than its pieces allow. */
export function centreOf(l: Pick<Line, 'kind' | 'diameter' | 'points'>): LinePoint[] {
    const points = l.points.filter((p, i) => !i || dist3(p, l.points[i - 1]!) > 1e-4);
    if (!isBent(l) || points.length < 3) return points;
    return roundPath(points.map((p): V3 => [p.x, p.z, p.y]), bendRadius(l)).map(([x, z, y]) => ({x, y, z}));
}

/** How a hop through the air is drawn in space: a low arch from one thing to the other, so that it is not taken for a cable. Its length and what the exports say stay the straight way. */
export function archOf(l: Pick<Line, 'points'>, n = 20): LinePoint[] {
    const a = l.points[0]!, b = l.points.at(-1)!, rise = Math.min(0.6, 0.12 * dist3(a, b));
    return Array.from({length: n + 1}, (_, i) => { const t = i / n, p = lerp3(a, b, t); return {...p, z: p.z + 4 * rise * t * (1 - t)}; });
}

/** A place on a line: `at` metres along the stored points from its start, on the piece that begins at point `piece`. */
export interface OnLine { p: LinePoint; at: number; piece: number }
/** The place this far along; before the start and after the end it is the end itself. */
export function placeAlong(l: Pick<Line, 'points'>, at: number): OnLine {
    const lengths = pieceLengths(l.points), last = lengths.length - 1;
    let from = 0;
    for (const [i, len] of lengths.entries()) {
        if (at <= from + len || i === last) {
            const t = len > 0 ? Math.min(1, Math.max(0, (at - from) / len)) : 0;
            return {p: lerp3(l.points[i]!, l.points[i + 1]!, t), at: from + t * len, piece: i};
        }
        from += len;
    }
    return {p: {...l.points[0]!}, at: 0, piece: 0};
}
/** The place on the plan that is nearest to p, and how far away it is there. Heights play no part: an upright piece counts as its dot. */
export function nearestOnPlan(l: Pick<Line, 'points'>, p: Pt): OnLine & {d: number} {
    return nearest(l.points, (a, b) => nearestOnSegment(p, a, b));
}
/** The place nearest to a point in space (in the heights of the line's storey). */
export function nearestInSpace(l: Pick<Line, 'points'>, p: LinePoint): OnLine & {d: number} {
    return nearest(l.points, (a, b) => {
        const v = [b.x - a.x, b.y - a.y, b.z - a.z] as const, q = v[0] ** 2 + v[1] ** 2 + v[2] ** 2;
        const t = q > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * v[0] + (p.y - a.y) * v[1] + (p.z - a.z) * v[2]) / q)) : 0;
        return {t, d: dist3(p, lerp3(a, b, t))};
    });
}
function nearest(points: readonly LinePoint[], to: (a: LinePoint, b: LinePoint) => {t: number; d: number}): OnLine & {d: number} {
    let best: OnLine & {d: number} = {p: {...points[0]!}, at: 0, piece: 0, d: Infinity}, from = 0;
    for (let i = 0; i + 1 < points.length; i++) {
        const a = points[i]!, b = points[i + 1]!, len = dist3(a, b), {t, d} = to(a, b);
        if (d < best.d) best = {p: lerp3(a, b, t), at: from + t * len, piece: i, d};
        from += len;
    }
    return best;
}

/** The same points at heights of the house instead of the storey. Undefined for a storey that is not there. */
export function inWorld(doc: Pick<HomeDoc, 'levels'>, levelId: Id, points: readonly LinePoint[]): LinePoint[] | undefined {
    const base = levelOf(doc as HomeDoc, levelId)?.elevation;
    return base === undefined ? undefined : points.map(p => ({x: p.x, y: p.y, z: p.z + base}));
}

/** The pieces that go straight up or down, one after another as one: where, and from which height to which. */
export function uprights(l: Line): {p: Pt; from: number; to: number}[] {
    const out: {p: Pt; from: number; to: number; end: number}[] = [];
    if (l.kind !== 'radio') l.points.slice(1).forEach((b, i) => {
        const a = l.points[i]!, last = out.at(-1);
        if (!isUpright(a, b)) return;
        if (last && last.end === i) Object.assign(last, {to: b.z, end: i + 1});
        else out.push({p: {x: a.x, y: a.y}, from: a.z, to: b.z, end: i + 1});
    });
    return out.map(({p: at, from, to}) => ({p: at, from, to}));
}
/** Which of them (`line:number`) stand so close to another one on the plan that their heights could not be read beside each other. */
export function crowded(lines: readonly Line[]): ReadonlySet<string> {
    const all = lines.flatMap(l => uprights(l).map((u, i) => ({key: `${l.id}:${i}`, p: u.p}))), out = new Set<string>();
    for (const a of all) for (const b of all) if (a !== b && Math.abs(a.p.x - b.p.x) < 1 && Math.abs(a.p.y - b.p.y) < 0.3) out.add(a.key);
    return out;
}

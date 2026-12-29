// A rectangle that is drawn beside the house docks onto it: in metres, whatever the zoom, because nobody builds a gap one cannot pass.
import {levelRooms} from '../geom/rooms.ts';
import {add, cross, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import type {HudField, OverlayShape} from './types.ts';

/** nearer than this it docks; what has docked is let go a little later; and so near the distance is worth saying (metres) */
const DOCK = 1, HOLD = 1.15, NEAR = 3;

/** an outer face of the house; `n` looks away from it */
export interface Face { a: Pt; b: Pt; n: Pt; key: string }
/** The outer faces that run along the two directions of a rectangle. */
export function houseFaces(doc: HomeDoc, levelId: Id, u: Pt): Face[] {
    return levelRooms(doc, levelId).exteriors.flatMap(ring => ring.flatMap((a, i) => {
        const b = ring[(i + 1) % ring.length]!, d = norm(sub(b, a)), left = leftOf(d);
        if (dist(a, b) < 0.2 || Math.min(Math.abs(cross(d, u)), Math.abs(dot(d, u))) > 1e-3) return [];
        const n = pointInPolygon(add(lerp(a, b, 0.5), mul(left, 0.01)), ring) ? mul(left, -1) : left;
        return [{a: {x: a.x, y: a.y}, b: {x: b.x, y: b.y}, n, key: `${n.x.toFixed(2)},${n.y.toFixed(2)}:${dot(a, n).toFixed(3)}`}];
    }));
}

export interface Docked<R> {
    rect: R;
    /** at the house */
    on: boolean;
    held: string[];
    /** beside it: how far off, and from where to where */
    gap: number | null;
    line: [Pt, Pt] | null;
}
interface Sized { from: Pt; corners: readonly Pt[]; w: number; d: number }

/**
 * The rectangle as it is docked. `make` builds it from where it begins, with sizes that count more than the pointer's.
 * `gap`: the distance as it was typed, for which all of it moves as it is; `off`: the pointer alone counts.
 */
export function dockRect<R extends Sized>(faces: readonly Face[], from: Pt, u: Pt, make: (from: Pt, size: {w?: number; d?: number}) => R, shift: (rect: R, by: Pt) => R, typed: {w?: number | undefined; d?: number | undefined; gap?: number | undefined},
    o: {off: boolean; held?: readonly string[]}): Docked<R> {
    const raw = make(from, {});
    const found = faces.flatMap(f => {
        const d = norm(sub(f.b, f.a)), along = raw.corners.map(c => dot(sub(c, f.a), d)), away = raw.corners.map(c => dot(sub(c, f.a), f.n)), gap = Math.min(...away);
        const lo = Math.min(...along), hi = Math.max(...along), over = Math.min(hi, dist(f.a, f.b)) - Math.max(lo, 0);
        // face to face, not past each other's corner
        return gap < -1e-3 || gap > NEAR || hi - lo < 1e-6 || over < Math.min(0.2, (hi - lo) / 2) ? [] : [{f, gap, across: Math.abs(dot(f.n, u)) > 0.5 ? 'w' as const : 'd' as const}];
    }).toSorted((a, b) => a.gap - b.gap);
    // one face for each direction: in an inner corner it touches both
    const best = (['w', 'd'] as const).flatMap(k => found.find(x => x.across === k) ?? []).toSorted((a, b) => a.gap - b.gap);
    let start = from, on = false, moved: Pt | null = null;
    const size: {w?: number; d?: number} = {}, held: string[] = [];
    best.forEach((x, i) => {
        const dock = !o.off && x.gap < (o.held?.includes(x.f.key) ? HOLD : DOCK), want = i === 0 && typed.gap !== undefined ? typed.gap : dock ? 0 : null;
        if (want === null) return;
        if (want < 1e-3) {
            on = true;
            held.push(x.f.key);
        }
        const by = want - x.gap;
        // the distance was typed, not a size: what is shown keeps its sizes
        if (i === 0 && typed.gap !== undefined) moved = mul(x.f.n, by);
        // begun at that side, or both ends given: all of it moves; else the side that was pulled there
        else if (dot(sub(from, x.f.a), x.f.n) < x.gap + 1e-3 || typed[x.across] !== undefined) start = add(start, mul(x.f.n, by));
        else size[x.across] = raw[x.across] - by;
    });
    const sized = start === from && size.w === undefined && size.d === undefined ? raw : make(start, size), rect = moved ? shift(sized, moved) : sized;
    const near = best[0];
    if (!near || on) return {rect, on, held, gap: null, line: null};
    const {f} = near, d = norm(sub(f.b, f.a)), along = rect.corners.map(c => dot(sub(c, f.a), d)), gap = Math.min(...rect.corners.map(c => dot(sub(c, f.a), f.n)));
    const p = add(f.a, mul(d, (Math.max(0, Math.min(...along)) + Math.min(dist(f.a, f.b), Math.max(...along))) / 2));
    return {rect, on, held, gap, line: [p, add(p, mul(f.n, gap))]};
}

export const gapField = (x: Docked<unknown> | null, typed: number | undefined): HudField[] =>
    x && (x.gap !== null || typed !== undefined) ? [{id: 'gap', label: t('hud.gap'), value: x.gap ?? 0, unit: 'm', fixed: typed !== undefined}] : [];
export const gapLine = (x: Docked<unknown> | null): OverlayShape[] => x?.line ? [{type: 'dimension', a: x.line[0], b: x.line[1], offset: 0, style: 'guide'}] : [];

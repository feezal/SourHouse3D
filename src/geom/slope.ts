// Sloped areas: a drive, a ramp. The surface is ONE even plane, given by the direction it rises in, how high it lies at its lower and at its
// upper end, and a cross fall. Its ends are where the outline ends in that direction, so pulling at an edge keeps both heights and the rise follows.
// Terrain is another matter (many heights, no plane): it would be a second way to say how high the ground is, beside this one, not in it.
import type {Pt, Zone, ZoneSlope} from '../model/types.ts';
import type {Plane} from './roof.ts';
import {add, area, deg, dot, mul, r4, rotate} from './vec.ts';

/** What a new ramp rises by when nothing beside it says how high its ends lie. */
export const USUAL_RISE = 0.1;
/** shorter than this in the direction it rises it has no slope */
const SHORTEST = 0.01;

export interface SlopeFrame {
    /** up the slope, and to the right of somebody who goes up */
    up: Pt;
    right: Pt;
    /** where the outline ends, measured along `up` */
    from: number;
    to: number;
    /** the middle line, measured along `right`: there the heights are as typed */
    middle: number;
    /** half the width */
    half: number;
    length: number;
    low: number;
    high: number;
    cross: number;
}

type Sloped = Pick<Zone, 'polygon' | 'height'> & {slope: ZoneSlope};
/** Water lies level, whatever is written down. */
export const isSloped = <Z extends Pick<Zone, 'kind' | 'slope' | 'polygon'>>(z: Z): z is Z & {slope: ZoneSlope} => !!z.slope && z.kind !== 'water' && z.kind !== 'pool' && z.polygon.length >= 3;
export const upOf = (rotation: number): Pt => rotate({x: 0, y: -1}, rotation);
export const rightOf = (rotation: number): Pt => rotate({x: 1, y: 0}, rotation);

export function slopeFrame(z: Sloped): SlopeFrame {
    const up = upOf(z.slope.rotation), right = rightOf(z.slope.rotation);
    let from = Infinity, to = -Infinity, l = Infinity, r = -Infinity;
    for (const p of z.polygon) {
        const t = dot(p, up), s = dot(p, right);
        from = Math.min(from, t); to = Math.max(to, t); l = Math.min(l, s); r = Math.max(r, s);
    }
    return {up, right, from, to, middle: (l + r) / 2, half: (r - l) / 2, length: Math.max(SHORTEST, to - from), low: z.height, high: z.slope.high, cross: z.slope.cross ?? 0};
}

/** Its surface over what it lies on. */
export function slopePlane(z: Sloped, base = 0): Plane {
    const f = slopeFrame(z), k = (f.high - f.low) / f.length, c = -f.cross / 100;
    return {a: f.up.x * k + f.right.x * c, b: f.up.y * k + f.right.y * c, c: base + f.low - f.from * k - f.middle * c};
}
export const heightOn = (q: Plane, p: Pt): number => q.a * p.x + q.b * p.y + q.c;
/** The rise along its direction, in per cent and in degrees. */
export const riseOf = (z: Sloped): {percent: number; degrees: number} => {
    const f = slopeFrame(z), k = (f.high - f.low) / f.length;
    return {percent: k * 100, degrees: deg(Math.atan(k))};
};
/** The area of a zone as one paves it: along the slope. */
export function zoneArea(z: Pick<Zone, 'kind' | 'polygon' | 'height' | 'slope'>): number {
    const flat = area(z.polygon);
    if (!isSloped(z)) return flat;
    const q = slopePlane(z);
    return flat * Math.sqrt(1 + q.a ** 2 + q.b ** 2);
}
/** The middle of its lower and of its upper end. */
export function slopeEnds(z: Sloped): {low: Pt; high: Pt} {
    const f = slopeFrame(z), at = (t: number): Pt => add(mul(f.up, t), mul(f.right, middleAt(z, f, t)));
    return {low: at(f.from), high: at(f.to)};
}
/** The middle of the outline across the slope, near its end at t: what is no rectangle has its ends elsewhere than in the middle line. */
function middleAt(z: Sloped, f: SlopeFrame, t: number): number {
    const inwards = Math.abs(t - f.from) < Math.abs(t - f.to) ? t + f.length * 0.01 : t - f.length * 0.01;
    const s: number[] = [];
    z.polygon.forEach((a, i) => {
        const b = z.polygon[(i + 1) % z.polygon.length]!, ta = dot(a, f.up) - inwards, tb = dot(b, f.up) - inwards;
        if (ta > 0 !== tb > 0) s.push(dot(a, f.right) + ((dot(b, f.right) - dot(a, f.right)) * ta) / (ta - tb));
    });
    return s.length ? (Math.min(...s) + Math.max(...s)) / 2 : f.middle;
}

/** The two heights of its ends, whichever is the lower: the direction turns round rather than that a ramp falls "up". */
export function putHeights(z: Sloped, low: number, high: number): void {
    if (low <= high) {
        z.height = r4(low);
        z.slope.high = r4(high);
        return;
    }
    z.height = r4(high);
    z.slope.high = r4(low);
    z.slope.rotation = (z.slope.rotation + 180) % 360;
    if (z.slope.cross) z.slope.cross = -z.slope.cross;
}
/** Another length in the direction it rises: everything is stretched, `keep` is the end that stays. Straight edges stay straight. */
export function stretchSlope(z: Sloped, length: number, keep: 'low' | 'high' = 'low'): void {
    const f = slopeFrame(z), k = Math.max(0.05, length) / f.length, fixed = keep === 'low' ? f.from : f.to;
    z.polygon = z.polygon.map(p => {
        const q = add(p, mul(f.up, (dot(p, f.up) - fixed) * (k - 1)));
        return {x: r4(q.x), y: r4(q.y)};
    });
}

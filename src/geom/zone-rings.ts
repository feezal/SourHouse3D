// The outlines of an area outside and its border, and how it lies: what the ground (terrain.ts) and the areas on it (outside.ts) both ask.
import type {Pt, Zone} from '../model/types.ts';
import {add, centroid, cross, dot, leftOf, mul, norm, pointInPolygon, signedArea, sub} from './vec.ts';
type Rings = readonly (readonly Pt[])[];

/** Lower than this a surface over the ground would flicker with it from afar. */
export const LIFT = 0.012;
/** It fills a hollow and lies level. A stream does not: it is a wet path. */
export const isWater = (z: Pick<Zone, 'kind' | 'stream'>): boolean => (z.kind === 'water' && !z.stream) || z.kind === 'pool';

/** The ring moved out by d (in with a negative d); sharp corners are cut off at three times d. */
export function offsetRing(ring: readonly Pt[], d: number): Pt[] {
    const n = ring.length, side = signedArea(ring) > 0 ? 1 : -1, out: Pt[] = [];
    for (let i = 0; i < n; i++) {
        const p = ring[i]!, u = norm(sub(p, ring[(i + n - 1) % n]!)), v = norm(sub(ring[(i + 1) % n]!, p));
        const a = mul(leftOf(u), side), b = mul(leftOf(v), side), k = 1 + dot(a, b);
        // on the plan a clockwise ring has its outside to the left
        const convex = cross(u, v) * side * d > 0;
        if (k > 0.23 || !convex) out.push(add(p, mul(add(a, b), d / Math.max(k, 0.23))));
        else out.push(add(p, mul(add(a, u), d)), add(p, mul(sub(b, v), d)));
    }
    return out;
}

/** The outside edge of a zone with its border, and the edge of the surface within. */
export function zoneRings(z: Zone): {outer: Pt[]; inner: Pt[]} {
    const w = rimOf(z)?.width ?? 0;
    return w > 0 ? {outer: offsetRing(z.polygon, w / 2), inner: offsetRing(z.polygon, -w / 2)} : {outer: z.polygon, inner: z.polygon};
}
/** The border; water always has a rim, so that the edge of the hole in the ground is covered. */
export function rimOf(z: Zone): NonNullable<Zone['border']> | undefined {
    if (z.border && z.border.width > 0.005) return z.border;
    return isWater(z) ? {width: 0.14, height: 0.015, finish: {material: 'paving-concrete'}} : undefined;
}

export const inHouse = (p: Pt, exteriors: Rings): boolean => exteriors.some(r => pointInPolygon(p, r));

/** Most of it lies in the house (a planted bed in an atrium, a roof terrace with walls around it). */
export function mostlyInside(poly: readonly Pt[], exteriors: Rings): boolean {
    if (!exteriors.length) return false;
    const inside = [...poly, ...poly.map((p, i) => mul(add(p, poly[(i + 1) % poly.length]!), 0.5)), centroid(poly)];
    return inside.filter(p => inHouse(p, exteriors)).length > inside.length / 2;
}

/** One walks on it or it holds water: on a slope it lies level all the same and the ground is made for it. What grows follows the ground. */
export const liesLevel = (z: Pick<Zone, 'kind' | 'lie' | 'slope' | 'raised' | 'stepping' | 'stream'>): boolean => z.stepping || z.stream ? false : z.raised ? true :
    // a ramp has its own way down the slope, unless somebody said that it is a level area with a fall
    z.lie ? z.lie === 'level' : !z.slope && (z.kind === 'paving' || z.kind === 'deck' || z.kind === 'water' || z.kind === 'pool');
/** How far the surface of an area may stand out of the ground before earth is moved for it: from a to b below its surface. Of water the rim is meant. */
export const CLEAR: Record<Zone['kind'], readonly [number, number]> = {
    lawn: [0.02, 0.012], meadow: [0.02, 0.012], soil: [0.02, 0.012], flowerbed: [0.05, 0.02], paving: [0.06, 0.018], gravel: [0.04, 0.012], deck: [0.25, 0.05], water: [-0.03, -0.35], pool: [-0.03, -0.35],
};
/** A raised bed stands on the ground as that is: its wall is as much higher on one side. */
export const clearOf = (z: Pick<Zone, 'kind' | 'raised'>): readonly [number, number] => (z.raised ? [3, 0.02] : CLEAR[z.kind]);
export const BANK = 2;

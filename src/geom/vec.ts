// Small plan-geometry helpers. Pure functions, no three.js.
import type {Pt} from '../model/types.ts';

/** End points closer than this are one corner. */
export const EPS_JOIN = 0.002;
export const EPS = 1e-6;

export const DEG = Math.PI / 180;
export const rad = (deg: number): number => deg * DEG;
export const deg = (r: number): number => r / DEG;

export const pt = (x: number, y: number): Pt => ({x, y});
export const add = (a: Pt, b: Pt): Pt => ({x: a.x + b.x, y: a.y + b.y});
export const sub = (a: Pt, b: Pt): Pt => ({x: a.x - b.x, y: a.y - b.y});
export const mul = (a: Pt, s: number): Pt => ({x: a.x * s, y: a.y * s});
export const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
/** > 0: b is clockwise from a on the plan (y down) */
export const cross = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;
export const len = (a: Pt): number => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
export const same = (a: Pt, b: Pt, eps = EPS_JOIN): boolean => dist(a, b) <= eps;
export function norm(a: Pt): Pt {
    const l = len(a);
    return l > 0 ? {x: a.x / l, y: a.y / l} : {x: 1, y: 0};
}
/** The normal to the LEFT of a direction on the plan (y down). */
export const leftOf = (d: Pt): Pt => ({x: d.y, y: -d.x});
/** Turn clockwise on the plan by degrees. */
export function rotate(p: Pt, degrees: number): Pt {
    const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG);
    return {x: p.x * c - p.y * s, y: p.x * s + p.y * c};
}
/** Round to 0.1 mm: what enters the document. */
export const r4 = (v: number): number => Math.round(v * 1e4) / 1e4 + 0;
export const roundPt = (p: Pt): Pt => ({x: r4(p.x), y: r4(p.y)});

/** Plan point and absolute elevation → world [X, Y up, Z]. */
export const toWorld = (p: Pt, elevation: number): [number, number, number] => [p.x, elevation, p.y];

/** Shoelace. > 0 for a polygon that runs clockwise as seen on the plan (y down). */
export function signedArea(poly: readonly Pt[]): number {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
        s += a.x * b.y - b.x * a.y;
    }
    return s / 2;
}
export const area = (poly: readonly Pt[]): number => Math.abs(signedArea(poly));

export function centroid(poly: readonly Pt[]): Pt {
    const A = signedArea(poly);
    if (Math.abs(A) < 1e-9) {
        const n = poly.length || 1;
        return mul(poly.reduce(add, {x: 0, y: 0}), 1 / n);
    }
    let x = 0, y = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!, b = poly[(i + 1) % poly.length]!;
        const c = a.x * b.y - b.x * a.y;
        x += (a.x + b.x) * c;
        y += (a.y + b.y) * c;
    }
    return {x: x / (6 * A), y: y / (6 * A)};
}

export function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]!, b = poly[j]!;
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

/** Nearest point on the segment a–b: {t in 0…1, p, d distance}. */
export function nearestOnSegment(p: Pt, a: Pt, b: Pt): {t: number; p: Pt; d: number} {
    const v = sub(b, a);
    const l2 = dot(v, v);
    const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), v) / l2)) : 0;
    const q = lerp(a, b, t);
    return {t, p: q, d: dist(p, q)};
}

/** Where the lines p + t·d and q + u·e meet, or null when parallel. */
export function lineIntersect(p: Pt, d: Pt, q: Pt, e: Pt): {p: Pt; t: number; u: number} | null {
    const den = cross(d, e);
    if (Math.abs(den) < 1e-9) return null;
    const w = sub(q, p);
    const t = cross(w, e) / den;
    return {p: add(p, mul(d, t)), t, u: cross(w, d) / den};
}

export interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export function boundsOf(points: Iterable<Pt>): Bounds | null {
    let b: Bounds | null = null;
    for (const p of points) {
        if (!b) b = {minX: p.x, minY: p.y, maxX: p.x, maxY: p.y};
        else {
            if (p.x < b.minX) b.minX = p.x;
            if (p.y < b.minY) b.minY = p.y;
            if (p.x > b.maxX) b.maxX = p.x;
            if (p.y > b.maxY) b.maxY = p.y;
        }
    }
    return b;
}

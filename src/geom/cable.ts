// A cable that lies on the floor: the shortest way around what stands there, and the curve it takes from a box on the wall down to
// the floor, along it and up again. Pure plan geometry; what stands in the way is given as outlines (catalog/charging.ts finds it).
import {boundsOf, cross, dist, dot, lerp, leftOf, mul, add, norm, pointInPolygon, sub, type Bounds} from './vec.ts';
import {offsetRing} from './outside.ts';
import type {V3} from './mesh.ts';
import type {Pt} from '../model/types.ts';

/** how far off the middle of the cable stays from what stands on the floor, where there is room */
export const CLEAR = 0.1;

/** An outline no cable goes through. */
export type Block = readonly Pt[];
interface Wide { ring: Pt[]; box: Bounds }

/** How far p is from an outline; negative inside. */
export function gapTo(p: Pt, ring: Block): number {
    let d = Infinity;
    ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, e = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), e) / Math.max(1e-12, dot(e, e))));
        d = Math.min(d, dist(p, add(a, mul(e, t))));
    });
    return pointInPolygon(p, ring) ? -d : d;
}
function meets(a: Pt, b: Pt, w: Wide): boolean {
    const {ring, box} = w;
    if (Math.max(a.x, b.x) < box.minX || Math.min(a.x, b.x) > box.maxX || Math.max(a.y, b.y) < box.minY || Math.min(a.y, b.y) > box.maxY) return false;
    const e = sub(b, a);
    for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!, f = sub(ring[(i + 1) % ring.length]!, p), den = cross(e, f);
        if (Math.abs(den) < 1e-12) continue;
        const w0 = sub(p, a), t = cross(w0, f) / den, u = cross(w0, e) / den;
        if (t > 1e-9 && t < 1 - 1e-9 && u > -1e-9 && u < 1 + 1e-9) return true;
    }
    return pointInPolygon(lerp(a, b, 0.5), ring);
}

/** The floor with what stands on it, seen by a cable from `a` to `b`. */
export class Floor {
    readonly #wide: Wide[] = [];
    readonly #corners: Pt[] = [];
    constructor(blocks: readonly Block[], ends: readonly Pt[]) {
        const grown = blocks.map(ring => {
            // where an end is nearer than that, the cable may be too
            const room = Math.max(0.004, Math.min(CLEAR, ...ends.map(p => gapTo(p, ring) * 0.9)));
            return {room, ring};
        });
        for (const {room, ring} of grown) {
            const wide = offsetRing(ring, Math.max(0.002, room - 0.004)), box = boundsOf(wide);
            if (box) this.#wide.push({ring: wide, box});
        }
        for (const {room, ring} of grown) for (const p of offsetRing(ring, room)) if (this.free(p)) this.#corners.push(p);
    }
    free(p: Pt): boolean {
        return !this.#wide.some(w => p.x > w.box.minX && p.x < w.box.maxX && p.y > w.box.minY && p.y < w.box.maxY && pointInPolygon(p, w.ring));
    }
    sees(a: Pt, b: Pt): boolean {
        return dist(a, b) < 1e-9 || !this.#wide.some(w => meets(a, b, w));
    }
    /** The shortest way from a to b, or null: there is none that is at most `most` long. */
    way(a: Pt, b: Pt, most = Infinity): Pt[] | null {
        if (dist(a, b) > most) return null;
        const pts = [a, b, ...this.#corners.filter(p => dist(a, p) + dist(p, b) <= most)], n = pts.length;
        const cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n);
        cost[0] = 0;
        for (;;) {
            let i = -1, best = Infinity;
            for (let k = 0; k < n; k++) {
                const f = cost[k]! + dist(pts[k]!, b);
                if (!done[k] && f < best) { best = f; i = k; }
            }
            if (i < 0 || best > most) return null;
            if (i === 1) break;
            done[i] = 1;
            for (let k = 1; k < n; k++) {
                if (done[k]) continue;
                const c = cost[i]! + dist(pts[i]!, pts[k]!);
                if (c < cost[k]! - 1e-9 && c + dist(pts[k]!, b) <= most && this.sees(pts[i]!, pts[k]!)) { cost[k] = c; from[k] = i; }
            }
        }
        const out: Pt[] = [];
        for (let i = 1; i >= 0; i = from[i]!) out.unshift(pts[i]!);
        return out;
    }
    /** A cable is never drawn tight: longer straight pieces swing a little to one side and back, where there is room for it. */
    slack(way: readonly Pt[]): Pt[] {
        const out: Pt[] = [way[0]!];
        for (let i = 0; i + 1 < way.length; i++) {
            const a = way[i]!, b = way[i + 1]!, l = dist(a, b), side = leftOf(norm(sub(b, a)));
            if (l > 0.9) for (const s of i % 2 ? [-1, 1] : [1, -1]) {
                const by = s * Math.min(0.09, l * 0.03), p = add(lerp(a, b, 0.3), mul(side, by)), q = add(lerp(a, b, 0.7), mul(side, -by));
                if (!this.sees(a, p) || !this.sees(p, q) || !this.sees(q, b)) continue;
                out.push(p, q);
                break;
            }
            out.push(b);
        }
        return out;
    }
}

const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const lengthOf = (line: readonly V3[]): number => line.reduce((s, p, i) => (i ? s + far(line[i - 1]!, p) : 0), 0);

/** Corners become bends: each begins `cut` before the corner, or where the next bend has to begin. A corner without a cut stays. */
function bent(line: readonly V3[], cuts: readonly number[], steps = 6): V3[] {
    const out: V3[] = [line[0]!];
    for (let i = 1; i + 1 < line.length; i++) {
        const [a, b, c] = [line[i - 1]!, line[i]!, line[i + 1]!], la = far(a, b), lc = far(b, c), cut = cuts[i]!;
        if (!cut) out.push(b);
        if (!cut || la < 1e-6 || lc < 1e-6) continue;
        const room = (l: number, other: number | undefined): number => Math.min(cut, l * (other ? 0.49 : 0.96)) / l;
        const p = mix(b, a, room(la, i > 1 ? cuts[i - 1] : 0)), q = mix(b, c, room(lc, i + 2 < line.length ? cuts[i + 1] : 0));
        for (let k = 0; k <= steps; k++) out.push(mix(mix(p, b, k / steps), mix(b, q, k / steps), k / steps));
    }
    return [...out, line.at(-1)!];
}

/**
 * The cable's middle, in the world: from the box (`from`) down to the floor, along the way, and from under the car's port up to the
 * plug (`to`, the points from the floor upwards). `floor`: how high the floor is at a place.
 */
export function lay(from: readonly V3[], way: readonly Pt[], to: readonly V3[], floor: (p: Pt) => number, r: number): V3[] {
    const flat = bent(way.map((p): V3 => [p.x, 0, p.y]), way.map(() => 0.17)), total = lengthOf(flat);
    // points close enough to follow a step in the floor, and none near the ends, where the cable comes down
    const end = Math.min(0.32, total * 0.4), marks: V3[] = [flat[0]!];
    let along = 0, last = 0;
    for (let i = 1; i < flat.length; i++) {
        const a = flat[i - 1]!, b = flat[i]!, l = far(a, b), n = Math.max(1, Math.ceil(l / 0.12));
        for (let k = 1; k <= n; k++) {
            const at = along + (l * k) / n;
            if (at < end || at > total - end || (at - last < 0.03 && k < n)) continue;
            marks.push(mix(a, b, k / n));
            last = at;
        }
        along += l;
    }
    marks.push(flat.at(-1)!);
    const heights = marks.map(p => floor({x: p[0], y: p[2]}));
    // it lies on the edge of a step, not in it
    const lying = marks.map((p, i): V3 => [p[0], Math.max(heights[i]!, i ? heights[i - 1]! : -Infinity, heights[i + 1] ?? -Infinity) + r, p[2]]);
    const line = thin([...from, ...lying, ...to]), i0 = line.indexOf(lying[0]!), i1 = line.indexOf(lying.at(-1)!);
    return bent(line, line.map((_, i) => (i === i0 || i === i1 ? 0.3 : i > i0 && i < i1 ? 0 : 0.07)), 6);
}
/** Without the points a straight line does not need. */
function thin(line: readonly V3[]): V3[] {
    const out: V3[] = [];
    for (const [i, c] of line.entries()) {
        const b = out.at(-1), next = line[i + 1];
        if (b && next && far(b, c) > 1e-9) {
            const u = [c[0] - b[0], c[1] - b[1], c[2] - b[2]], v = [next[0] - c[0], next[1] - c[1], next[2] - c[2]], l = Math.hypot(...u) * Math.hypot(...v);
            if (l > 1e-12 && (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / l > 0.99995 && far(b, c) < 0.8) continue;
        }
        out.push(c);
    }
    return out;
}

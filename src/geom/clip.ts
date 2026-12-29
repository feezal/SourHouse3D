// Exact-enough polygon work for roofs: everything is cut into CONVEX pieces by straight lines (robust, no degenerate
// cases to enumerate) and pieces that belong together are melted into outlines with holes afterwards.
// "Positive" orientation here means signedArea > 0 (clockwise as seen on the plan, whose y runs down).
import type {Pt} from '../model/types.ts';
import {signedArea} from './vec.ts';

const MIN_AREA = 1e-10;

/** The polygon in positive orientation (a new array only when it had to be turned). */
export function positive(poly: readonly Pt[]): Pt[] {
    return signedArea(poly) < 0 ? poly.toReversed() : (poly as Pt[]);
}

/**
 * Cut a convex polygon by the line nx·x + ny·y = c. Returns [the part where the left side is ≥ c, the part ≤ c];
 * a part without area is null. Points nearer than `eps` to the line lie on it.
 */
export function splitConvex(poly: readonly Pt[], nx: number, ny: number, c: number, eps = 1e-9): [Pt[] | null, Pt[] | null] {
    const l = Math.hypot(nx, ny);
    if (l < 1e-12) return -c >= 0 ? [poly as Pt[], null] : [null, poly as Pt[]];
    const f: number[] = [];
    let pos = false, neg = false;
    for (const p of poly) {
        const v = (nx * p.x + ny * p.y - c) / l;
        f.push(v);
        if (v > eps) pos = true;
        else if (v < -eps) neg = true;
    }
    if (!neg) return pos ? [poly as Pt[], null] : [null, null];
    if (!pos) return [null, poly as Pt[]];
    const a: Pt[] = [], b: Pt[] = [];
    for (let i = 0; i < poly.length; i++) {
        const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
        const fp = f[i]!, fq = f[(i + 1) % poly.length]!;
        if (fp >= -eps) a.push(p);
        if (fp <= eps) b.push(p);
        if ((fp > eps && fq < -eps) || (fp < -eps && fq > eps)) {
            const t = fp / (fp - fq);
            const x = {x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t};
            a.push(x);
            b.push(x);
        }
    }
    return [Math.abs(signedArea(a)) > MIN_AREA ? a : null, Math.abs(signedArea(b)) > MIN_AREA ? b : null];
}

/** A convex polygon minus a convex one: what lies inside the cutter and the convex pieces outside it. */
export function cutConvex(subject: readonly Pt[], cutter: readonly Pt[]): {inside: Pt[] | null; outside: Pt[][]} {
    const c = positive(cutter);
    const outside: Pt[][] = [];
    let rest: Pt[] | null = subject as Pt[];
    for (let i = 0; i < c.length && rest; i++) {
        const a = c[i]!, b = c[(i + 1) % c.length]!;
        // inside is where cross(b − a, p − a) ≥ 0
        const nx = -(b.y - a.y), ny = b.x - a.x;
        if (Math.hypot(nx, ny) < 1e-12) continue;
        const [inn, out] = splitConvex(rest, nx, ny, nx * a.x + ny * a.y);
        if (out) outside.push(out);
        rest = inn;
    }
    return {inside: rest, outside};
}

export const intersectConvex = (a: readonly Pt[], b: readonly Pt[]): Pt[] | null => cutConvex(a, b).inside;

export interface Region { outer: Pt[]; holes: Pt[][] }

/**
 * Melt polygons that do not overlap (they may touch along edges, also only along parts of an edge) into their
 * outlines: outer rings in positive orientation with the holes inside them. Collinear points are dropped.
 */
export function dissolve(polys: readonly (readonly Pt[])[], eps = 1e-6): Region[] {
    // one id per place
    const pts: Pt[] = [];
    const grid = new Map<string, number[]>();
    const cell = eps * 4;
    const idOf = (p: Pt): number => {
        const ix = Math.floor(p.x / cell), iy = Math.floor(p.y / cell);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                for (const k of grid.get(`${ix + dx},${iy + dy}`) ?? []) {
                    const q = pts[k]!;
                    if (Math.abs(q.x - p.x) <= eps && Math.abs(q.y - p.y) <= eps) return k;
                }
            }
        }
        pts.push(p);
        const key = `${ix},${iy}`;
        const list = grid.get(key);
        if (list) list.push(pts.length - 1);
        else grid.set(key, [pts.length - 1]);
        return pts.length - 1;
    };
    const rings: number[][] = [];
    for (const raw of polys) {
        if (Math.abs(signedArea(raw)) <= MIN_AREA) continue;
        const ring: number[] = [];
        for (const p of positive(raw)) {
            const k = idOf(p);
            if (ring[ring.length - 1] !== k) ring.push(k);
        }
        if (ring.length > 1 && ring[0] === ring[ring.length - 1]) ring.pop();
        if (ring.length >= 3) rings.push(ring);
    }
    // edges, split where another polygon's corner lies on them
    const count = new Map<number, number>();
    const N = pts.length;
    const key = (u: number, v: number): number => u * N + v;
    const addEdge = (u: number, v: number): void => {
        const back = key(v, u), n = count.get(back);
        if (n) {
            if (n === 1) count.delete(back);
            else count.set(back, n - 1);
        } else count.set(key(u, v), (count.get(key(u, v)) ?? 0) + 1);
    };
    for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
            const u = ring[i]!, v = ring[(i + 1) % ring.length]!;
            const a = pts[u]!, b = pts[v]!;
            const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
            const minX = Math.min(a.x, b.x) - eps, maxX = Math.max(a.x, b.x) + eps;
            const minY = Math.min(a.y, b.y) - eps, maxY = Math.max(a.y, b.y) + eps;
            const on: {t: number; k: number}[] = [];
            for (let k = 0; k < N; k++) {
                if (k === u || k === v) continue;
                const p = pts[k]!;
                if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
                const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
                if (t <= 0 || t >= 1) continue;
                if (Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l > eps) continue;
                on.push({t, k});
            }
            on.sort((p, q) => p.t - q.t);
            let from = u;
            for (const o of on) {
                addEdge(from, o.k);
                from = o.k;
            }
            addEdge(from, v);
        }
    }
    // what is left is the outline; walk it with the inside on the same hand
    const out = new Map<number, number[]>();
    for (const k of count.keys()) {
        const u = Math.floor(k / N), v = k % N;
        const list = out.get(u);
        if (list) list.push(v);
        else out.set(u, [v]);
    }
    const loops: Pt[][] = [];
    for (const [start, firstList] of out) {
        while (firstList.length) {
            const loop: number[] = [start];
            let prev = start, cur = firstList.pop()!;
            let guard = 0;
            while (cur !== start && guard++ < 100000) {
                loop.push(cur);
                const cands = out.get(cur);
                if (!cands?.length) break;
                let pick = 0;
                if (cands.length > 1) {
                    // the first edge clockwise (in the positive sense) from the way back keeps touching areas apart
                    const p = pts[cur]!, b = pts[prev]!;
                    const back = Math.atan2(b.y - p.y, b.x - p.x);
                    let best = Infinity;
                    for (let i = 0; i < cands.length; i++) {
                        const q = pts[cands[i]!]!;
                        let d = back - Math.atan2(q.y - p.y, q.x - p.x);
                        while (d <= 1e-12) d += 2 * Math.PI;
                        if (d < best) {
                            best = d;
                            pick = i;
                        }
                    }
                }
                prev = cur;
                cur = cands.splice(pick, 1)[0]!;
            }
            const ring = simplify(loop.map(k => pts[k]!), eps);
            if (ring.length >= 3) loops.push(ring);
        }
    }
    const regions: Region[] = [];
    const holes: Pt[][] = [];
    for (const l of loops) {
        const a = signedArea(l);
        if (a > MIN_AREA) regions.push({outer: l, holes: []});
        else if (a < -MIN_AREA) holes.push(l);
    }
    for (const h of holes) {
        let best: Region | null = null, bestArea = Infinity;
        for (const r of regions) {
            const a = signedArea(r.outer);
            if (a < bestArea && a > -signedArea(h) && insideRing(h, r.outer)) {
                best = r;
                bestArea = a;
            }
        }
        best?.holes.push(h);
    }
    return regions;
}

/** Is the ring `inner` inside `outer`? They may share corners, so ask for a point of it that is clearly in or out. */
function insideRing(inner: readonly Pt[], outer: readonly Pt[]): boolean {
    for (let i = 0; i < inner.length; i++) {
        const a = inner[i]!, b = inner[(i + 1) % inner.length]!;
        const m = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
        const side = sideOfRing(m, outer);
        if (side !== 0) return side > 0;
    }
    return false;
}

/** 1 inside, −1 outside, 0 on the outline (within eps). */
export function sideOfRing(p: Pt, ring: readonly Pt[], eps = 1e-7): number {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!, b = ring[j]!;
        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
        if (l2 > 0) {
            const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
            if (Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) <= eps) return 0;
        }
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside ? 1 : -1;
}

/** Drop repeated and collinear points of a closed ring. */
export function simplify(ring: readonly Pt[], eps = 1e-7): Pt[] {
    let pts = ring.filter((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        return Math.hypot(p.x - q.x, p.y - q.y) > eps;
    });
    for (let pass = 0; pass < 3; pass++) {
        const keep: Pt[] = [];
        const n = pts.length;
        if (n < 3) return [];
        for (let i = 0; i < n; i++) {
            const a = pts[(i - 1 + n) % n]!, p = pts[i]!, b = pts[(i + 1) % n]!;
            const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
            const off = l > 0 ? Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l : Math.hypot(p.x - a.x, p.y - a.y);
            // a point between its neighbours on their line says nothing; a spike that turns back is kept out as well
            if (off > eps) keep.push(p);
        }
        if (keep.length === n) break;
        pts = keep;
    }
    return pts.length >= 3 ? pts : [];
}

/** Point in a region (outline with holes); the outline itself counts as inside. */
export function inRegion(p: Pt, outer: readonly Pt[], holes: readonly (readonly Pt[])[] = []): boolean {
    if (sideOfRing(p, outer) < 0) return false;
    for (const h of holes) if (sideOfRing(p, h) > 0) return false;
    return true;
}

/** The stretches of the segment a–b inside a region, as parameters 0…1. */
export function segmentInRegion(a: Pt, b: Pt, outer: readonly Pt[], holes: readonly (readonly Pt[])[] = []): [number, number][] {
    const ts = [0, 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const ring of [outer, ...holes]) {
        for (let i = 0; i < ring.length; i++) {
            const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
            const ex = q.x - p.x, ey = q.y - p.y;
            const den = dx * ey - dy * ex;
            if (Math.abs(den) < 1e-12) continue;
            const t = ((p.x - a.x) * ey - (p.y - a.y) * ex) / den;
            const u = ((p.x - a.x) * dy - (p.y - a.y) * dx) / den;
            if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
        }
    }
    ts.sort((x, y) => x - y);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < ts.length; i++) {
        const t0 = ts[i]!, t1 = ts[i + 1]!;
        if (t1 - t0 < 1e-9) continue;
        const m = (t0 + t1) / 2;
        const pm = {x: a.x + dx * m, y: a.y + dy * m};
        if (sideOfRing(pm, outer, 1e-9) <= 0) continue;
        if (holes.some(h => sideOfRing(pm, h, 1e-9) >= 0)) continue;
        const last = out[out.length - 1];
        if (last && Math.abs(last[1] - t0) < 1e-9) last[1] = t1;
        else out.push([t0, t1]);
    }
    return out;
}

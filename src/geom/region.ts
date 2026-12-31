// Areas made of several polygons — a wall face without its openings, a floor without the stair hole, the part of a room
// under one roof plane — cut into triangles. No polygon clipping: the plane is cut into vertical strips at every corner
// and crossing, and in a strip every edge is a straight line from one side to the other, so "inside what?" is a matter
// of counting. That stays right when edges lie on each other (a door standing on the floor line, a hole along a wall).
import type {Pt} from '../model/types.ts';
import {planeAt, type Plane, type RoofCover} from './roof.ts';

export interface Triangles {
    points: Pt[];
    /** three indices each, counter-clockwise where y points up (clockwise on the plan) */
    tris: number[];
}
export type Rings = readonly (readonly Pt[])[];

const TOL = 1e-9;

/**
 * The area for which `keep` says yes, given for each group of rings whether a point is inside it (even-odd).
 * `cuts` are x positions where triangles must end besides (the stations of a curved wall).
 * Neighbouring triangles share their corners: no T joints, so no pixel shines through.
 */
export function region(groups: readonly Rings[], keep: (inside: boolean[]) => boolean, cuts: readonly number[] = []): Triangles {
    const ex0: number[] = [], ey0: number[] = [], ex1: number[] = [], ey1: number[] = [], eg: number[] = [];
    const xs: number[] = [...cuts];
    for (let g = 0; g < groups.length; g++) {
        for (const ring of groups[g]!) {
            if (ring.length < 3) continue;
            for (let i = 0; i < ring.length; i++) {
                const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
                xs.push(p.x);
                if (Math.abs(p.x - q.x) <= TOL) continue;
                const [a, b] = p.x < q.x ? [p, q] : [q, p];
                ex0.push(a.x); ey0.push(a.y); ex1.push(b.x); ey1.push(b.y); eg.push(g);
            }
        }
    }
    const E = eg.length;
    for (let i = 0; i < E; i++) {
        for (let j = i + 1; j < E; j++) {
            if (eg[i] === eg[j] || ex1[i]! <= ex0[j]! || ex1[j]! <= ex0[i]!) continue;
            const dx = ex1[i]! - ex0[i]!, dy = ey1[i]! - ey0[i]!, fx = ex1[j]! - ex0[j]!, fy = ey1[j]! - ey0[j]!;
            const den = dx * fy - dy * fx;
            if (Math.abs(den) < 1e-12) continue;
            const wx = ex0[j]! - ex0[i]!, wy = ey0[j]! - ey0[i]!;
            const t = (wx * fy - wy * fx) / den, u = (wx * dy - wy * dx) / den;
            if (t > 0 && t < 1 && u > 0 && u < 1) xs.push(ex0[i]! + t * dx);
        }
    }
    xs.sort((a, b) => a - b);
    const X: number[] = [];
    for (const x of xs) if (X.length === 0 || x - X[X.length - 1]! > TOL) X.push(x);

    // trapezoids: strip index, bottom and top at the strip's left and right side
    const traps: number[] = [];
    const bounds: number[][] = X.map(() => []);
    const inside: boolean[] = groups.map(() => false);
    const act: number[] = [], ya: number[] = [], yb: number[] = [];
    for (let s = 0; s + 1 < X.length; s++) {
        const xa = X[s]!, xb = X[s + 1]!;
        act.length = 0;
        for (let e = 0; e < E; e++) {
            if (ex0[e]! > xa + TOL || ex1[e]! < xb - TOL) continue;
            const k = (ey1[e]! - ey0[e]!) / (ex1[e]! - ex0[e]!);
            ya[e] = ey0[e]! + k * (xa - ex0[e]!);
            yb[e] = ey0[e]! + k * (xb - ex0[e]!);
            act.push(e);
        }
        act.sort((p, q) => ya[p]! + yb[p]! - ya[q]! - yb[q]!);
        inside.fill(false);
        for (let i = 0; i + 1 < act.length; i++) {
            const e = act[i]!, f = act[i + 1]!;
            inside[eg[e]!] = !inside[eg[e]!];
            if (yb[f]! - yb[e]! < TOL && ya[f]! - ya[e]! < TOL) continue;
            if (!keep(inside)) continue;
            traps.push(s, ya[e]!, ya[f]!, yb[e]!, yb[f]!);
            bounds[s]!.push(ya[e]!, ya[f]!);
            bounds[s + 1]!.push(yb[e]!, yb[f]!);
        }
    }
    for (const b of bounds) b.sort((p, q) => p - q);

    const points: Pt[] = [], tris: number[] = [];
    const chain = (x: number, list: number[], lo: number, hi: number): number[] => {
        const out = [points.push({x, y: lo}) - 1];
        let last = lo;
        for (const y of list) {
            if (y <= last + TOL) continue;
            if (y >= hi - TOL) break;
            out.push(points.push({x, y}) - 1);
            last = y;
        }
        if (hi > lo + TOL) out.push(points.push({x, y: hi}) - 1);
        return out;
    };
    for (let k = 0; k < traps.length; k += 5) {
        const s = traps[k]!, L = chain(X[s]!, bounds[s]!, traps[k + 1]!, traps[k + 2]!), R = chain(X[s + 1]!, bounds[s + 1]!, traps[k + 3]!, traps[k + 4]!);
        const l0 = traps[k + 1]!, lh = traps[k + 2]! - l0, r0 = traps[k + 3]!, rh = traps[k + 4]! - r0;
        let i = 0, j = 0;
        while (i < L.length - 1 || j < R.length - 1) {
            const fl = i < L.length - 1 ? (points[L[i + 1]!]!.y - l0) / (lh || 1) : Infinity;
            const fr = j < R.length - 1 ? (points[R[j + 1]!]!.y - r0) / (rh || 1) : Infinity;
            if (fl <= fr) { tris.push(L[i]!, R[j]!, L[i + 1]!); i++; }
            else { tris.push(L[i]!, R[j]!, R[j + 1]!); j++; }
        }
    }
    return {points, tris};
}

export function trianglesArea(t: Triangles): number {
    let a = 0;
    for (let k = 0; k < t.tris.length; k += 3) {
        const p = t.points[t.tris[k]!]!, q = t.points[t.tris[k + 1]!]!, r = t.points[t.tris[k + 2]!]!;
        a += Math.abs((q.x - p.x) * (r.y - p.y) - (r.x - p.x) * (q.y - p.y)) / 2;
    }
    return a;
}

/** A piece of an area that has one plane above it. */
export interface Piece extends Triangles {
    plane: Plane;
    /** is the plane a roof's underside (and not the flat limit)? */
    roof: boolean;
}

interface Box { minX: number; minY: number; maxX: number; maxY: number }
/** The side of the line `d = 0` where the plane d is negative, as a polygon big enough for the box. */
function below(d: Plane, box: Box): Pt[] | 'all' | 'none' {
    const g = Math.hypot(d.a, d.b);
    const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
    const at = d.a * cx + d.b * cy + d.c, R = Math.hypot(box.maxX - box.minX, box.maxY - box.minY) + 1;
    if (g < 1e-9 || Math.abs(at) / g > R) return at < 0 ? 'all' : 'none';
    // a point of the line, then along it and down the slope
    const nx = d.a / g, ny = d.b / g, px = cx - nx * (at / g), py = cy - ny * (at / g), S = 3 * R;
    return [
        {x: px - ny * S, y: py + nx * S}, {x: px + ny * S, y: py - nx * S},
        {x: px + ny * S - nx * S, y: py - nx * S - ny * S}, {x: px - ny * S - nx * S, y: py + nx * S - ny * S},
    ];
}

/** An opening in a roof plane, on the plan. */
export interface Light { ring: Pt[]; plane: Plane }

/**
 * An area on the plan cut by what is above it. With `raise` each part under a roof plane has that plane and the rest has
 * `base`; without, the roof only counts where it is lower than `base`. `only`: just what lies in one of these outlines.
 * `lights`: openings in a roof plane, which leave a hole there and nothing else in it.
 */
export function under(rings: Rings, cover: Pick<RoofCover, 'cells'> | null, base: Plane, raise: boolean, minus: Rings = [], only: Rings = [], lights: readonly Light[] = []): Piece[] {
    const not = [...minus, ...only].map(m => [m]);
    const n = not.length, holes = minus.length;
    const box: Box = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
    for (const r of rings) for (const p of r) {
        if (p.x < box.minX) box.minX = p.x;
        if (p.y < box.minY) box.minY = p.y;
        if (p.x > box.maxX) box.maxX = p.x;
        if (p.y > box.maxY) box.maxY = p.y;
    }
    const pieces: Piece[] = [];
    // everything a roof takes, for the rest: pairs of (cell, half plane or -1) in `groups`
    // group 0 is the area, then come the holes and the outlines it has to lie in, then what the roofs take
    const groups: Rings[] = [rings, ...not];
    const clear = (i: boolean[]): boolean => {
        if (!i[0]) return false;
        for (let k = 1; k <= holes; k++) if (i[k]) return false;
        if (n === holes) return true;
        for (let k = holes + 1; k <= n; k++) if (i[k]) return true;
        return false;
    };
    const taken: number[] = [];
    for (const c of cover?.cells ?? []) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of c.polygon) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        if (x1 < box.minX || x0 > box.maxX || y1 < box.minY || y0 > box.maxY) continue;
        const cell: Rings = [c.polygon, ...c.holes];
        let t: Triangles;
        const cut = lights.filter(l => l.ring.every(p => Math.abs(planeAt(c.plane, p) - planeAt(l.plane, p)) < 1e-3)).map(l => [l.ring]);
        const dark = (i: boolean[], from: number): boolean => { for (let k = 0; k < cut.length; k++) if (i[from + k]) return false; return true; };
        if (raise) {
            t = region([rings, ...not, cell, ...cut], i => clear(i) && i[n + 1]! && dark(i, n + 2));
            taken.push(groups.push(cell) - 1, -1);
        } else {
            const low = below({a: c.plane.a - base.a, b: c.plane.b - base.b, c: c.plane.c - base.c}, box);
            if (low === 'none') continue;
            if (low === 'all') {
                t = region([rings, ...not, cell, ...cut], i => clear(i) && i[n + 1]! && dark(i, n + 2));
                taken.push(groups.push(cell) - 1, -1);
            } else {
                t = region([rings, ...not, cell, [low], ...cut], i => clear(i) && i[n + 1]! && i[n + 2]! && dark(i, n + 3));
                taken.push(groups.push(cell) - 1, groups.push([low]) - 1);
            }
        }
        if (t.tris.length > 0) pieces.push({...t, plane: c.plane, roof: true});
    }
    const rest = region(groups, i => {
        if (!clear(i)) return false;
        for (let k = 0; k < taken.length; k += 2) if (i[taken[k]!] && (taken[k + 1]! < 0 || i[taken[k + 1]!])) return false;
        return true;
    });
    if (rest.tris.length > 0) pieces.push({...rest, plane: base, roof: false});
    return pieces;
}

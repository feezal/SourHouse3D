// What stands upright at the edge of a sloped area: its own sides where it is higher than what lies beside it, the walls of the cut where
// it goes down into the ground. Along one edge it may change from one to the other, and beside a sunken yard there is neither.
import type {Pt, Zone} from '../model/types.ts';
import {segmentInRegion, sideOfRing} from './clip.ts';
import {outlineEdges, rimOf, zoneHeight, zoneRings, type ZoneSetting, type ZoneShape} from './outside.ts';
import type {Triangles} from './region.ts';
import {heightOn, isSloped} from './slope.ts';
import {add, dist, leftOf, lerp, mul, norm, sub} from './vec.ts';

/** An upright face over p → q, elevations at both ends. `inwards`: it is seen from the area (a cut), else from outside. */
export interface Bank { p: Pt; q: Pt; lo: [number, number]; hi: [number, number]; inwards: boolean }

/** as deep into the ground as other areas: it is not as flat everywhere as the plan */
const FOOT = 0.06;
const TINY = 1e-5;

/** The triangles cut in two along the line where `height` is 0, with the same corners on both sides of it. */
export function splitAt(t: Triangles, height: (p: Pt) => number): Triangles {
    const points = [...t.points], tris: number[] = [], h = points.map(height), cut = new Map<string, number>();
    const between = (a: number, b: number): number => {
        const [i, j] = a < b ? [a, b] : [b, a], key = `${i},${j}`;
        let k = cut.get(key);
        // counted from the same end whichever triangle asks, neighbours with corners of their own included
        if (k === undefined) {
            const [m, n] = points[i]!.x < points[j]!.x || (points[i]!.x === points[j]!.x && points[i]!.y < points[j]!.y) ? [i, j] : [j, i];
            cut.set(key, k = points.push(lerp(points[m]!, points[n]!, h[m]! / (h[m]! - h[n]!))) - 1);
        }
        return k;
    };
    for (let i = 0; i < t.tris.length; i += 3) {
        const abc = [t.tris[i]!, t.tris[i + 1]!, t.tris[i + 2]!], sign = abc.map(k => (Math.abs(h[k]!) < TINY ? 0 : Math.sign(h[k]!)));
        if (!sign.includes(1) || !sign.includes(-1)) { tris.push(...abc); continue; }
        for (const s of [1, -1]) {
            const ring: number[] = [];
            abc.forEach((k, n) => {
                const m = (n + 1) % 3;
                if (sign[n] !== -s) ring.push(k);
                if (sign[n]! * sign[m]! < 0) ring.push(between(k, abc[m]!));
            });
            for (let k = 1; k + 1 < ring.length; k++) tris.push(ring[0]!, ring[k]!, ring[k + 1]!);
        }
    }
    return {points, tris};
}

/** The surface of a neighbour where it is lower than the ground; the ground itself elsewhere. */
function below(z: Zone, s: ZoneSetting, base: number): (p: Pt) => number {
    const at = zoneHeight(z, s);
    return !at.ground || (!at.plane && at.top >= base) ? () => base : p => (at.plane ? heightOn(at.plane, p) : at.top);
}

/** All upright faces along the edge of an area. `lift`: of what lies there over the surface, a border. */
export function banksOf(shape: ZoneShape, s: ZoneSetting, area: Triangles = shape.surface, lift = 0): Bank[] {
    const {base, ground, plane} = shape, out: Bank[] = [];
    const top = (p: Pt): number => (plane ? heightOn(plane, p) : shape.top) + lift;
    const beside = (ground ? s.beside ?? [] : []).filter(z => z.kind !== 'water' && z.kind !== 'pool').map(z => ({ring: zoneRings(z).outer, at: below(z, s, base)}));
    const houses = ground ? [...s.exteriors.map(ring => ({ring, foot: s.footing ?? base})), ...(s.cellar ?? []).map(ring => ({ring, foot: -Infinity}))] : [];
    for (const [a, b] of outlineEdges(area)) {
        const l = dist(a, b);
        if (l < 1e-6) continue;
        // clockwise on the plan: outside is to the left
        const off = mul(leftOf(norm(sub(b, a))), 0.003), a1 = add(a, off), b1 = add(b, off);
        const stops = [0, 1, ...[...beside, ...houses].flatMap(x => segmentInRegion(a1, b1, x.ring).flat())].toSorted((x, y) => x - y);
        for (let i = 0; i + 1 < stops.length; i++) {
            const t0 = stops[i]!, t1 = stops[i + 1]!;
            if ((t1 - t0) * l < 1e-4) continue;
            const m = lerp(a1, b1, (t0 + t1) / 2), next = beside.findLast(x => sideOfRing(m, x.ring) > 0), walls = houses.filter(x => sideOfRing(m, x.ring) > 0);
            // the house has walls of its own as far down as it goes
            const other = walls.length ? () => Math.min(base, ...walls.map(w => w.foot)) : (p: Pt) => Math.min(base, next?.at(p) ?? base);
            edge(lerp(a, b, t0), lerp(a, b, t1), top, other, next?.at);
        }
    }
    return out;

    function edge(p: Pt, q: Pt, high: (x: Pt) => number, other: (x: Pt) => number, next?: (x: Pt) => number): void {
        // both are straight between these, so between two of them one is the higher all along
        const ts = [0, 1], zero = (f: (x: Pt) => number): void => {
            const u = f(p), v = f(q);
            if (u * v < 0) ts.push(u / (u - v));
        };
        if (next) zero(x => next(x) - base);
        zero(x => high(x) - base);
        if (next) zero(x => high(x) - next(x));
        ts.sort((x, y) => x - y);
        for (let i = 0; i + 1 < ts.length; i++) {
            if (ts[i + 1]! - ts[i]! < 1e-9) continue;
            const u = lerp(p, q, ts[i]!), v = lerp(p, q, ts[i + 1]!), h: [number, number] = [high(u), high(v)], o: [number, number] = [other(u), other(v)];
            const more = h[0] + h[1] - o[0] - o[1];
            if (more > TINY) {
                const foot = ground ? FOOT : 0;
                if (o[0] > -Infinity) out.push({p: u, q: v, lo: [o[0] - foot, o[1] - foot], hi: h, inwards: false});
                // the wall of a house without a cellar stands on the ground
                else out.push({p: u, q: v, lo: [Math.min(h[0], base - foot), Math.min(h[1], base - foot)], hi: h, inwards: false});
            } else if (more < -TINY && ground) out.push({p: u, q: v, lo: h, hi: o, inwards: true});
        }
    }
}

/** Does an area need these faces, or are plain ones of one height enough? */
export const hasBanks = (z: Zone, s: ZoneSetting): boolean => isSloped(z) || (z.height < 0 && !!s.beside?.length && !rimOf(z));

// The inside of ponds and pools: shelves with banks between them, a floor that goes deeper, steps and a bench. Everything is a floor cut into
// triangles with a depth at each corner, so the drawing, the water in it, the liner and the earth that has to go all come from the same faces.
import type {Basin, Pt, Zone} from '../model/types.ts';
import {outlineEdges, outlineRings, type ZoneShape} from './outside.ts';
import {region, type Triangles} from './region.ts';
import {add, area, centroid, cross, dist, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, signedArea, sub} from './vec.ts';
import {zoneRings} from './zone-rings.ts';

type Rings = readonly (readonly Pt[])[];
/** Marsh, shallow water and the deep middle, from the edge inwards: what every guide for garden ponds asks for. */
export const SHELVES = [{width: 0.4, depth: 0.15}, {width: 0.6, depth: 0.4}, {width: 1, depth: 0.9}] as const;
export const POOL_DEPTH = 1.4;
/** Between two shelves it goes down so steeply that soil still stays: so far inwards for each metre down. */
const RUN = 0.7;
/** A shelf that would be smaller than this is none (m²). */
const LEAST = 0.05;
export const TREAD = 0.3, RISER = 0.29, BENCH = {width: 0.45, depth: 0.45} as const;
/** The uppermost step of a stair that does not go over the whole width is a place to stand. */
const LANDING = 0.6;

const sideOf = (ring: readonly Pt[]): number => (signedArea(ring) > 0 ? -1 : 1);
const toEdge = (p: Pt, ring: readonly Pt[]): number => ring.reduce((m, a, i) => Math.min(m, nearestOnSegment(p, a, ring[(i + 1) % ring.length]!).d), Infinity);

/**
 * What is left of an area at the distance d from its edge: none, one or several outlines, which never cross, however narrow or bent it is.
 * Every edge is moved in, round an inward corner with an arc; where these lines cross they are cut, and what is nearer to the edge than d is dropped.
 */
export function insets(ring: readonly Pt[], d: number): Pt[][] {
    if (d < 1e-6) return [ring.map(p => ({x: p.x, y: p.y}))];
    const side = sideOf(ring), pts = ring.filter((p, i) => dist(p, ring[(i + 1) % ring.length]!) > 1e-6), n = pts.length, lines: [Pt, Pt][] = [];
    const into = pts.map((p, i) => mul(leftOf(norm(sub(pts[(i + 1) % n]!, p))), side));
    for (let i = 0; i < n; i++) {
        const p = pts[i]!, q = pts[(i + 1) % n]!, a = into[i]!, b = into[(i + 1) % n]!, from = add(q, mul(a, d)), to = add(q, mul(b, d));
        lines.push([add(p, mul(a, d)), from]);
        const turn = Math.atan2(cross(a, b), dot(a, b));
        // `into` turns away from the inside at a corner that juts into the area
        if (turn * side > 1e-6) {
            const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.35)), half = turn / steps / 2, start = Math.atan2(a.y, a.x);
            let last = from;
            for (let k = 0; k < steps; k++) { const w = start + (2 * k + 1) * half, r = d / Math.cos(half), at = add(q, {x: Math.cos(w) * r, y: Math.sin(w) * r}); lines.push([last, at]); last = at; }
            lines.push([last, to]);
        } else if (dist(from, to) > 1e-9) lines.push([from, to]);
    }
    const cuts: {t: number; p: Pt}[][] = lines.map(([a, b]) => [{t: 0, p: a}, {t: 1, p: b}]);
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
        const [a, b] = lines[i]!, [c, e] = lines[j]!;
        if (Math.max(a.x, b.x) < Math.min(c.x, e.x) || Math.max(c.x, e.x) < Math.min(a.x, b.x) || Math.max(a.y, b.y) < Math.min(c.y, e.y) || Math.max(c.y, e.y) < Math.min(a.y, b.y)) continue;
        const u = sub(b, a), v = sub(e, c), den = cross(u, v);
        if (Math.abs(den) < 1e-12) continue;
        const w = sub(c, a), t = cross(w, v) / den, s = cross(w, u) / den;
        if (t < 1e-9 || t > 1 - 1e-9 || s < 1e-9 || s > 1 - 1e-9) {
            // it ends on the other one: that has a corner there
            if (t > -1e-9 && t < 1 + 1e-9 && s > -1e-9 && s < 1 + 1e-9) { const p = add(a, mul(u, t)); if (t > 1e-9 && t < 1 - 1e-9) cuts[i]!.push({t, p}); if (s > 1e-9 && s < 1 - 1e-9) cuts[j]!.push({t: s, p}); }
            continue;
        }
        const p = add(a, mul(u, t));
        cuts[i]!.push({t, p});
        cuts[j]!.push({t: s, p});
    }
    const key = (p: Pt): string => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)}`, next = new Map<string, Pt[]>(), starts: Pt[] = [];
    for (const list of cuts) {
        list.sort((a, b) => a.t - b.t);
        for (let k = 0; k + 1 < list.length; k++) {
            const a = list[k]!.p, b = list[k + 1]!.p, m = mul(add(a, b), 0.5);
            if (key(a) === key(b) || !pointInPolygon(m, pts) || toEdge(m, pts) < d - 1e-6) continue;
            next.set(key(a), [...(next.get(key(a)) ?? []), b]);
            starts.push(a);
        }
    }
    const out: Pt[][] = [];
    for (const s of starts) {
        const round: Pt[] = [];
        let at: Pt | undefined = s;
        while (at) {
            const list: Pt[] | undefined = next.get(key(at));
            if (!list?.length) break;
            round.push(at);
            at = list.pop();
            if (at && key(at) === key(s)) break;
        }
        if (round.length > 2 && at && key(at) === key(s) && area(round) > LEAST / 5) out.push(round.filter((p, i) => Math.abs(cross(norm(sub(p, round[(i + round.length - 1) % round.length]!)), norm(sub(round[(i + 1) % round.length]!, p)))) > 1e-5));
    }
    return out.filter(r => r.length > 2);
}

/** A face of the floor: a triangle with the depth of each corner below the water. */
export interface BasinFloor { points: Pt[]; tris: number[]; depth: number[] }
/** An upright piece, seen from p to q with the water on its right-hand side on the plan, from `hi` down to `lo` (depths, lo is the deeper one). */
export interface BasinWall { p: Pt; q: Pt; hi: readonly [number, number]; lo: readonly [number, number] }
export interface BasinForm {
    floor: BasinFloor;
    /** of steps and benches */
    risers: BasinWall[];
    /** round it, from the water down */
    walls: BasinWall[];
    /** its surface, its volume, what of it has to be lined below the water (floor, risers and walls), and its deepest place */
    area: number; volume: number; lined: number; deepest: number;
    /** shelves for which there is no room, counted from the edge */
    left: number[];
    /** steps of a way in that fit nowhere, or none was asked for */
    steps: number;
    ladder: {at: Pt; out: Pt} | null;
}

/** The corners and sides of a pool that take a way in, each with where it lies. */
export function entryPlaces(z: Pick<Zone, 'polygon' | 'border' | 'kind' | 'basin'>, kind: NonNullable<Basin['entry']>): {index: number; at: Pt}[] {
    const ring = zoneRings(z as Zone).inner, n = ring.length, side = sideOf(ring);
    if (kind === 'corner') return ring.flatMap((p, i) => {
        const a = norm(sub(ring[(i + n - 1) % n]!, p)), b = norm(sub(ring[(i + 1) % n]!, p)), bend = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
        return cross(b, a) * side < 0 && bend > 0.9 && bend < 2.3 && Math.min(dist(p, ring[(i + 1) % n]!), dist(p, ring[(i + n - 1) % n]!)) > 1.2 ? [{index: i, at: p}] : [];
    });
    return ring.flatMap((p, i) => { const q = ring[(i + 1) % n]!, l = dist(p, q); return l > (kind === 'ladder' ? 0.6 : 1.4) ? [{index: i, at: mul(add(p, q), 0.5), l}] : []; })
        // a way in is at a short side as a rule, a ladder at a long one
        .toSorted((a, b) => (kind === 'ladder' ? b.l - a.l : a.l - b.l)).map(({index, at}) => ({index, at}));
}
/** Where the way in is: as chosen, else the first place that fits. */
export const entryAt = (z: Pick<Zone, 'polygon' | 'border' | 'kind' | 'basin'>): {index: number; at: Pt} | null => {
    const entry = z.basin?.entry, places = entry ? entryPlaces(z, entry) : [];
    return places.find(p => p.index === z.basin?.at) ?? places[0] ?? null;
};

/** A bank folds where two of its sides meet. The triangles know nothing of that: two that share an edge are divided the other way where that is nearer to how deep it is. */
function folded(t: Triangles, depthAt: (p: Pt) => number): Triangles {
    const ids = new Map<string, number>(), id = t.points.map((p, i) => { const k = `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`; if (!ids.has(k)) ids.set(k, i); return ids.get(k)!; }), tris = t.tris.map(i => id[i]!), depth = t.points.map(depthAt);
    const turn = (a: number, b: number, c: number): number => cross(sub(t.points[b]!, t.points[a]!), sub(t.points[c]!, t.points[a]!)), off = (a: number, b: number): number => Math.abs(depthAt(mul(add(t.points[a]!, t.points[b]!), 0.5)) - (depth[a]! + depth[b]!) / 2);
    for (let pass = 0; pass < 12; pass++) {
        const edges = new Map<string, number>();
        let better = false;
        for (let k = 0; k < tris.length; k++) edges.set(`${tris[k]} ${tris[k - k % 3 + (k + 1) % 3]}`, k);
        const touched = new Set<number>();
        for (const [e, k] of edges) {
            const [a, b] = e.split(' ').map(Number) as [number, number], m = edges.get(`${b} ${a}`);
            if (m === undefined || m < k) continue;
            const T = k - k % 3, U = m - m % 3, c = tris[T + (k % 3 + 2) % 3]!, d = tris[U + (m % 3 + 2) % 3]!;
            if (touched.has(T) || touched.has(U) || turn(c, a, d) * turn(c, d, b) <= 1e-14 || off(c, d) > off(a, b) - 1e-6) continue;
            tris.splice(T, 3, c, a, d);
            tris.splice(U, 3, c, d, b);
            touched.add(T).add(U);
            better = true;
        }
        if (!better) break;
    }
    return {points: t.points, tris};
}

interface Plate { ring: Pt[]; depth: number }
/** What stands in a pool: steps one below the other, and a bench. */
function plates(z: Zone, ring: readonly Pt[], depthAt: (p: Pt) => number): {plates: Plate[]; steps: number; ladder: BasinForm['ladder']} {
    const n = ring.length, side = sideOf(ring), b = z.basin!, place = entryAt(z), out: Plate[] = [];
    let steps = 0, ladder: BasinForm['ladder'] = null;
    const inwards = (i: number): Pt => mul(leftOf(norm(sub(ring[(i + 1) % n]!, ring[i]!))), side), strip = (i: number, wide: number): Pt[] => { const p = ring[i]!, q = ring[(i + 1) % n]!, v = mul(inwards(i), wide); return [p, q, add(q, v), add(p, v)]; };
    if (place && b.entry === 'ladder') ladder = {at: place.at, out: mul(inwards(place.index), -1)};
    else if (place) {
        const deep = depthAt(place.at), count = Math.max(1, Math.ceil(deep / RISER) - 1), p = ring[place.index]!, a = ring[(place.index + n - 1) % n]!, q = ring[(place.index + 1) % n]!;
        const round = (c: Pt, r: number, from: number, sweep: number): Pt[] => Array.from({length: 17}, (_, k) => add(c, {x: Math.cos(from + sweep * k / 16) * r, y: Math.sin(from + sweep * k / 16) * r}));
        steps = count;
        for (let k = 1; k <= count; k++) {
            const depth = (deep / (count + 1)) * k, wide = TREAD * k;
            if (b.entry === 'full') out.push({ring: strip(place.index, wide), depth});
            else if (b.entry === 'corner') {
                const u = norm(sub(a, p)), v = norm(sub(q, p));
                out.push({ring: [p, ...round(p, LANDING + wide - TREAD, Math.atan2(u.y, u.x), Math.atan2(cross(u, v), dot(u, v)))], depth});
            } else {
                const u = norm(sub(q, p)), v = inwards(place.index);
                out.push({ring: round(place.at, Math.min(LANDING, dist(p, q) / 2 - 0.1) + wide - TREAD, Math.atan2(u.y, u.x), Math.PI * Math.sign(cross(u, v))), depth});
            }
        }
    }
    if (b.bench) {
        const long = ring.map((p, i) => ({i, l: dist(p, ring[(i + 1) % n]!)})).filter(x => x.i !== place?.index).toSorted((p, q) => q.l - p.l)[0];
        if (long && long.l > 0.8) out.push({ring: strip(long.i, BENCH.width), depth: BENCH.depth});
    }
    return {plates: out.toSorted((p, q) => p.depth - q.depth), steps, ladder};
}

/** by the area and by what is left of it beside the house and whatever lies on it: the view, the panel and the quantities ask one after the other */
const cache = new WeakMap<Zone, {left: number; form: BasinForm | null}>();
/** The inside of a pond or a pool that somebody gave one; null: it has a flat floor as it always had. */
export function basinOf(z: Zone, s: ZoneShape): BasinForm | null {
    if (!z.basin || (z.kind !== 'water' && z.kind !== 'pool') || z.stream) return null;
    const left = s.surface.points.reduce((m, p, i) => m + (i + 1) * (p.x + 1.7 * p.y), s.surface.points.length), known = cache.get(z);
    if (known && Math.abs(known.left - left) < 1e-9) return known.form;
    const form = z.kind === 'pool' ? poolForm(z, s) : pondForm(z, s);
    if (Object.isFrozen(z)) cache.set(z, {left, form});
    return form;
}
/** In the whole area, whatever lies over it. */
const alone = (ring: readonly Pt[]): Triangles => region([[ring]], i => i[0]!);

function gather(parts: {t: Triangles; at: (p: Pt) => number}[], ring: readonly Pt[], cut: Triangles, depthAt: (p: Pt) => number, more: Pick<BasinForm, 'risers' | 'left' | 'steps' | 'ladder'>): BasinForm {
    const floor: BasinFloor = {points: [], tris: [], depth: []};
    let volume = 0, lined = 0, all = 0, deepest = 0;
    for (const {t, at} of parts) {
        const base = floor.points.length, z = t.points.map(at);
        floor.points.push(...t.points);
        floor.depth.push(...z);
        for (let k = 0; k < t.tris.length; k += 3) {
            const [i, j, l] = [t.tris[k]!, t.tris[k + 1]!, t.tris[k + 2]!], u = sub(t.points[j]!, t.points[i]!), v = sub(t.points[l]!, t.points[i]!), flat = Math.abs(cross(u, v)) / 2;
            if (flat < 1e-10) continue;
            floor.tris.push(base + i, base + j, base + l);
            const du = z[j]! - z[i]!, dv = z[l]! - z[i]!;
            all += flat;
            volume += flat * (z[i]! + z[j]! + z[l]!) / 3;
            lined += Math.hypot(2 * flat, u.y * dv - v.y * du, v.x * du - u.x * dv) / 2;
            deepest = Math.max(deepest, z[i]!, z[j]!, z[l]!);
        }
    }
    // along the edge, and where something lies over a part of it: there one looks at the earth under that
    const walls = outlineEdges(cut).flatMap(([p, q]): BasinWall[] => { const a = depthAt(p), b = depthAt(q); return Math.max(a, b) < 1e-4 ? [] : [{p, q, hi: [0, 0], lo: [a, b]}]; });
    for (const w of [...walls, ...more.risers]) lined += dist(w.p, w.q) * (w.lo[0] - w.hi[0] + w.lo[1] - w.hi[1]) / 2;
    return {floor, walls, ...more, area: all, volume, lined, deepest};
}

function pondForm(z: Zone, s: ZoneShape): BasinForm | null {
    const ring = zoneRings(z).inner, shelves = (z.basin!.shelves?.length ? z.basin!.shelves : SHELVES).toSorted((a, b) => a.depth - b.depth), stations: {o: number; depth: number; rings: Pt[][]}[] = [{o: 0, depth: 0, rings: insets(ring, 0)}], left: number[] = [];
    let o = 0, last = 0;
    for (const [i, x] of shelves.entries()) {
        const foot = o + (x.depth - last) * RUN, there = insets(ring, foot);
        // the first one is there however small the pond is: as deep as its banks let it become
        if (left.length || there.reduce((m, r) => m + area(r), 0) < LEAST) { left.push(i); continue; }
        stations.push({o: foot, depth: x.depth, rings: there});
        o = foot + Math.max(0, x.width);
        last = x.depth;
        if (i + 1 < shelves.length) { const rim = insets(ring, o); if (rim.length) stations.push({o, depth: last, rings: rim}); else { left.push(...shelves.map((_, k) => k).slice(i + 1)); break; } }
    }
    if (stations.length === 1) { const wide = Math.sqrt(area(ring)) / 4; stations.push({o: wide, depth: Math.min(shelves[0]!.depth, wide / RUN), rings: insets(ring, wide)}); }
    const depthAt = (p: Pt): number => {
        const d = pointInPolygon(p, ring) ? toEdge(p, ring) : 0, k = stations.findIndex(x => x.o >= d - 1e-7);
        if (k < 0) return stations.at(-1)!.depth;
        if (k === 0) return 0;
        const a = stations[k - 1]!, b = stations[k]!, t = (d - a.o) / (b.o - a.o || 1);
        return a.depth + (b.depth - a.depth) * Math.min(1, Math.max(0, t));
    };
    const water = outlineRings(s.surface), whole = Math.abs(area(ring) - water.reduce((m, r) => m + signedArea(r) * Math.sign(signedArea(water[0]!)), 0)) < 1e-4;
    const bands = stations.map((a, i) => {
        const t = region([a.rings, stations[i + 1]?.rings ?? [], ...(whole ? [] : [water])], x => x[0]! && !x[1] && (whole || x[2]!));
        return {t: stations[i + 1] && stations[i + 1]!.depth > a.depth ? folded(t, depthAt) : t, at: depthAt};
    });
    return gather(bands, ring, whole ? alone(ring) : s.surface, depthAt, {risers: [], left, steps: 0, ladder: null});
}

function poolForm(z: Zone, s: ZoneShape): BasinForm | null {
    const ring = zoneRings(z).inner, b = z.basin!, shallow = b.depth ?? POOL_DEPTH, deep = b.deep ?? shallow, n = ring.length, place = b.entry === 'ladder' ? null : entryAt(z);
    // deeper away from the way in; without one along the longest side
    const long = ring.reduce((m, p, i) => (dist(p, ring[(i + 1) % n]!) > dist(ring[m]!, ring[(m + 1) % n]!) ? i : m), 0), u0 = norm(sub(ring[(long + 1) % n]!, ring[long]!)), mid = centroid(ring);
    const axis = place && dot(sub(mid, place.at), u0) < 0 ? mul(u0, -1) : u0, along = ring.map(p => dot(p, axis)), from = Math.min(...along), to = Math.max(...along);
    const floorAt = (p: Pt): number => shallow + (deep - shallow) * Math.min(1, Math.max(0, (dot(p, axis) - from) / (to - from || 1)));
    const {plates: stand, steps, ladder} = plates(z, ring, p => Math.min(floorAt(p), shallow));
    const water = outlineRings(s.surface), higher = (k: number): Rings[] => stand.slice(0, k).map(x => [x.ring]);
    const floors = [...stand.map((x, k) => ({t: region([water, [x.ring], ...higher(k)], i => i[0]! && i[1]! && !i.some((v, m) => m > 1 && v)), at: () => x.depth})),
        {t: region([water, ...higher(stand.length)], i => i[0]! && !i.some((v, m) => m > 0 && v)), at: floorAt}];
    const risers = floors.slice(0, -1).flatMap(({t, at}): BasinWall[] => outlineEdges(t).flatMap(([p, q]) => {
        const l = dist(p, q), m = mul(add(p, q), 0.5);
        if (l < 1e-6) return [];
        // outwards of this plate; towards the wall of the pool there is nothing to see
        const out = [0.004, -0.004].map(k => add(m, mul(leftOf(norm(sub(q, p))), k))).find(x => !stand.some(y => y.depth === at(p) && pointInPolygon(x, y.ring)));
        if (!out || !pointInPolygon(out, ring)) return [];
        const next = stand.find(x => x.depth > at(p) && pointInPolygon(out, x.ring)), lo: [number, number] = next ? [next.depth, next.depth] : [floorAt(p), floorAt(q)];
        return pointInPolygon(out, ring) && lo[0] > at(p) && !stand.some(x => x.depth < at(p) && pointInPolygon(out, x.ring)) ? [{p, q, hi: [at(p), at(p)], lo}] : [];
    }));
    return gather(floors, ring, s.surface, floorAt, {risers, left: [], steps, ladder});
}

const drawn = new WeakMap<Zone, Pt[][]>();
/** What of the inside is drawn on the plan: where each shelf begins, and the edges of steps and benches; open lines. */
export function basinLines(z: Zone): Pt[][] {
    if (!z.basin || z.stream) return [];
    let out = drawn.get(z);
    if (out) return out;
    const ring = zoneRings(z).inner;
    if (z.kind === 'pool') {
        const shallow = z.basin.depth ?? POOL_DEPTH, seen = (p: Pt, q: Pt): boolean => { const m = mul(add(p, q), 0.5); return pointInPolygon(m, ring) && toEdge(m, ring) > 0.01; };
        out = plates(z, ring, () => shallow).plates.flatMap(x => x.ring.flatMap((p, i) => { const q = x.ring[(i + 1) % x.ring.length]!; return dist(p, q) > 1e-4 && seen(p, q) ? [[p, q]] : []; }));
    } else {
        let o = 0, last = 0;
        out = [];
        for (const s of (z.basin.shelves?.length ? z.basin.shelves : SHELVES).toSorted((a, b) => a.depth - b.depth)) {
            for (const r of insets(ring, o + (s.depth - last) * RUN)) out.push([...r, r[0]!]);
            o += (s.depth - last) * RUN + Math.max(0, s.width);
            last = s.depth;
        }
    }
    drawn.set(z, out);
    return out;
}

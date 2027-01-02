// Cut and fill: today's garden against the planned one, place by place. Both grounds are made of triangles, and so are the areas on them; laid over
// each other they give pieces on which the difference is one even slope, so its volume is exact and no grid has to be fine enough. Pure; it runs in
// a worker (app/earth-worker.ts).
//
// What counts is where earth begins: under the paving and its layers, at the floor of a pond, and in a bed the surface itself. Topsoil is kept apart:
// where something is built or the ground moves, all of it comes off first, and it goes back under lawn and beds.
import {basinOf} from './basin.ts';
import type {HeightFrom, HomeDoc, Id, Pt, Zone} from '../model/types.ts';
import {asIsOf, planOf} from '../model/commands/as-is.ts';
import {intersectConvex, positive, splitConvex} from './clip.ts';
import {wallThickness} from './garden-walls.ts';
import {assumed, layersOf} from './layers.ts';
import {groundLevel, outlineRings, zoneRings, zoneSettings, zoneShape, stepsOutline} from './outside.ts';
import {region, type Triangles} from './region.ts';
import {levelRooms} from './rooms.ts';
import {isWater, LIFT} from './zone-rings.ts';
import {groundAt, type Ground} from './terrain.ts';
import {add, area, boundsOf, centroid, leftOf, mul, type Bounds} from './vec.ts';
import {stationAt, wallProfile} from './wall-profile.ts';

/** how much more room earth takes when it has been dug up; experience of the trade, no measured values */
export const SOILS = {
    sand: {name: {de: 'Sand und Kies', en: 'Sand and gravel'}, loose: 1.15}, loam: {name: {de: 'Lehm und Ton', en: 'Loam and clay'}, loose: 1.25}, rock: {name: {de: 'Fels', en: 'Rock'}, loose: 1.5},
} as const;
export const TOPSOIL_LOOSE = 1.2;
export const soilOf = (doc: HomeDoc): NonNullable<HomeDoc['site']['soil']> => doc.site.soil ?? {kind: 'loam', topsoil: 0.2};
/** So far the truth may be from a height, by how one came to it, in metres. Our own assumption, and called so wherever it is used. */
export const DOUBT: Record<HeightFrom | 'nobody', number> = {measured: 0.02, scan: 0.05, estimated: 0.1, nobody: 0.1};
/** a lawn that changes by less is raked, not stripped */
const RAKED = 0.05;

/** Firm volumes: as the earth lies in the ground, before it is dug up. */
export interface Earth { topsoilCut: number; topsoilFill: number; cut: number; fill: number }
export interface EarthPart extends Earth { /** an area of the plan, one that goes, or null: the ground beside them */ id: Id | null; area: number; /** metres of doubt × area */ doubt: number; guessed: number }
/** What is dug off or filled up by about as much, for the colours on the plan and the ground. */
export interface EarthBand { /** −4…−1 dug off, 1…4 filled up, by the steps of BANDS */ band: number; /** x, y and the height of the planned surface for each corner */ corners: number[]; /** corners of each convex piece */ counts: number[] }
/** up to so many metres belongs to a colour; less than a centimetre has none */
export const BANDS = [0.1, 0.3, 0.6, Infinity] as const;
const SEEN = 0.01;
export interface EarthResult extends Earth {
    parts: EarthPart[];
    /** the plan area on which something is moved */
    area: number;
    /** of that, where heights were estimated or nobody gave any */
    guessed: number;
    /** ± m³ */
    doubt: number;
    bands: EarthBand[];
    /** where one measured height of today's ground says most, the best first */
    measure: MeasureHere[];
}
/** `id`: of the estimated height that is there already. `area`: m² of earthwork that hang on it. */
export interface MeasureHere extends Pt { id: Id | null; area: number }
/** two places nearer than this tell the same; as far as this a height is asked to speak for the ground around it (m) */
const APART = 3, REACH = 8;

/** Up to three places. Each piece of guessed ground counts for the estimated height next to it, or where there is none for its surroundings. */
function whereToMeasure(today: HomeDoc, guessed: readonly (Pt & {m: number})[]): MeasureHere[] {
    const told = [...Object.values(today.spots).filter(s => s.from === 'estimated').map(s => ({...s.at, id: s.id})), ...Object.values(today.landlines).filter(l => l.from === 'estimated').flatMap(l => l.points.map(p => ({x: p.x, y: p.y, id: l.id})))];
    const sums = new Map<string, {x: number; y: number; m: number; id: Id | null}>();
    for (const g of guessed) {
        let best: (typeof told)[number] | null = null, d = REACH;
        for (const p of told) { const e = Math.hypot(p.x - g.x, p.y - g.y); if (e < d) { d = e; best = p; } }
        const key = best ? `${best.x} ${best.y}` : `${Math.floor(g.x / REACH)}|${Math.floor(g.y / REACH)}`, s = sums.get(key) ?? {x: 0, y: 0, m: 0, id: best?.id ?? null};
        s.x += (best ?? g).x * g.m;
        s.y += (best ?? g).y * g.m;
        s.m += g.m;
        sums.set(key, s);
    }
    const out: MeasureHere[] = [];
    for (const s of [...sums.values()].toSorted((a, b) => b.m - a.m)) {
        const p = {x: s.x / s.m, y: s.y / s.m, id: s.id, area: s.m};
        if (out.length < 3 && s.m >= 1 && out.every(o => Math.hypot(o.x - p.x, o.y - p.y) >= APART)) out.push(p);
    }
    return out;
}

/** a height over the plan: a·x + b·y + c */
type Plane = readonly [a: number, b: number, c: number];
interface Face { ring: Pt[]; box: Bounds; /** where subsoil begins */ low: Plane; /** the top of the earth */ top: Plane; /** what one sees */ seen: Plane; grown: boolean; id: Id | null }
const at = ([a, b, c]: Plane, p: Pt): number => a * p.x + b * p.y + c;
const lower = ([a, b, c]: Plane, by: number): Plane => [a, b, c - by];
const through = (p: Pt & {z: number}, q: Pt & {z: number}, r: Pt & {z: number}): Plane => {
    const d = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    if (Math.abs(d) < 1e-12) return [0, 0, p.z];
    const a = ((q.z - p.z) * (r.y - p.y) - (r.z - p.z) * (q.y - p.y)) / d, b = ((r.z - p.z) * (q.x - p.x) - (q.z - p.z) * (r.x - p.x)) / d;
    return [a, b, p.z - a * p.x - b * p.y];
};
const touch = (a: Bounds, b: Bounds): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;

/** Finds what lies under a box, in cells of two metres. */
class Cells<T extends {box: Bounds}> {
    #cells = new Map<number, number[]>();
    #all: readonly T[];
    #seen: Int32Array;
    #turn = 0;
    constructor(all: readonly T[]) {
        this.#all = all;
        this.#seen = new Int32Array(all.length);
        all.forEach((t, i) => this.#over(t.box, k => { const c = this.#cells.get(k); if (c) c.push(i); else this.#cells.set(k, [i]); }));
    }
    #over(b: Bounds, f: (key: number) => void): void {
        for (let x = Math.floor(b.minX / 2); x <= Math.floor(b.maxX / 2); x++) for (let y = Math.floor(b.minY / 2); y <= Math.floor(b.maxY / 2); y++) f((x + 4096) * 8192 + y + 4096);
    }
    under(b: Bounds, f: (t: T) => void): void {
        const turn = ++this.#turn;
        this.#over(b, k => { for (const i of this.#cells.get(k) ?? []) if (this.#seen[i] !== turn) { this.#seen[i] = turn; if (touch(this.#all[i]!.box, b)) f(this.#all[i]!); } });
    }
}
const ringsOf = (t: Triangles): Pt[][] => Array.from({length: t.tris.length / 3}, (_, i) => positive([0, 1, 2].map(k => t.points[t.tris[i * 3 + k]!]!))).filter(r => area(r) > 1e-9);

/** One state of the garden within a box as faces that lie side by side, each with its heights. */
function facesOf(doc: HomeDoc, domain: readonly Pt[], topsoil: number): Face[] {
    const level = groundLevel(doc), flat = doc.site.groundElevation, g = groundAt(doc), exteriors = level ? levelRooms(doc, level.id).exteriors : [], out: Face[] = [];
    const ground = g && groundFaces(g, domain), cells = ground && new Cells(ground);
    const push = (ring: Pt[], top: Plane, grown: boolean, id: Id | null, seen: Plane = top): void => { out.push({ring, box: boundsOf(ring)!, top, low: grown ? lower(top, topsoil) : top, seen, grown, id}); };
    /** on the ground as it goes: `deep` is taken off at a right angle to it */
    const along = (t: Triangles, deep: number, off: number, grown: boolean, id: Id | null): void => {
        for (const ring of ringsOf(t)) {
            if (!cells) { push(ring, [0, 0, flat + off - deep], grown, id, [0, 0, flat + off]); continue; }
            cells.under(boundsOf(ring)!, f => { const cut = intersectConvex(ring, f.ring); if (cut && area(cut) > 1e-9) push(cut, lower(f.z, deep * Math.hypot(1, f.z[0], f.z[1]) - off), grown, id, lower(f.z, -off)); });
        }
    };
    const taken: Pt[][] = [], strips = level ? wallStrips(doc, level.id) : [], quads = strips.map(s => s.ring);
    const free = (rings: readonly (readonly Pt[])[], cut: readonly (readonly Pt[])[] = []): Triangles => {
        const box = boundsOf(rings.flat())!, near = [...cut, ...quads].filter(q => touch(boundsOf(q)!, box));
        return region([rings, ...near.map(q => [q])], i => i[0]! && !i.some((x, k) => k > 0 && x));
    };
    for (const s of strips) for (const ring of ringsOf(region([[s.ring], ...exteriors.map(e => [e])], i => i[0]! && !i.slice(1).some(Boolean)))) push(ring, s.top, false, s.id);
    const steps = level ? Object.values(doc.stairs).filter(s => s.garden && !s.hidden && s.levelId === level.id) : [], under = steps.map(stepsOutline);
    if (level) for (const [id, set] of zoneSettings(doc, level.id)) {
        const z = doc.zones[id]!, s = zoneShape(z, set);
        if (!s.ground || z.stepping || z.raised) continue;
        const water = isWater(z), grown = z.kind === 'lawn' || z.kind === 'meadow' || z.kind === 'soil' || z.kind === 'flowerbed';
        const rings = outlineRings(s.surface), rim = s.rim && !water ? outlineRings(s.rim) : [];
        if (!rings.length) continue;
        taken.push(zoneRings(z)[water ? 'inner' : 'outer']);
        for (const t of [free(rings, under), ...(rim.length ? [free(rim, under)] : [])]) {
            // a bed lies a finger over the lawn, which is no earth that was brought
            const lift = grown && Math.abs(z.height) <= RAKED ? 0 : z.height, deep = layersOf(z).reduce((m, l) => m + l.thickness, 0);
            if (z.kind === 'deck') { along(t, deep, 0, false, id); continue; }
            if (water) {
                const form = basinOf(z, s);
                if (form) {
                    const {points, tris, depth} = form.floor;
                    for (let k = 0; k < tris.length; k += 3) {
                        const c = [0, 1, 2].map(i => ({...points[tris[k + i]!]!, z: s.top - depth[tris[k + i]!]!})) as [P3, P3, P3];
                        push(c, throughPoints(...c), false, id, [0, 0, s.top]);
                    }
                    continue;
                }
                const depth = basinDepth(doc, z); for (const ring of ringsOf(t)) push(ring, [0, 0, s.top - depth], false, id, [0, 0, s.top]);
                continue;
            }
            if (s.lies || (!g && !s.plane)) { along(t, deep, lift, grown, id); continue; }
            // what is nearly level with the ground is drawn a little higher, or the two would flicker
            const real = z.height >= 0 && z.height < LIFT ? z.height - LIFT : 0, p: Plane = s.plane ? [s.plane.a, s.plane.b, s.plane.c] : [0, 0, s.top + real];
            for (const ring of ringsOf(t)) push(ring, lower(p, deep * Math.hypot(1, p[0], p[1])), grown, id, p);
        }
    }
    for (const [i, s] of steps.entries()) { taken.push([...under[i]!]); along(free([under[i]!]), assumed(doc, 'stepBase'), 0, false, s.id); }
    const groups = [[domain], ...[...exteriors, ...taken, ...quads].map(r => [r])];
    along(region(groups, i => i[0]! && !i.some((x, k) => k > 0 && x)), 0, 0, true, null);
    return out;
}
interface P3 extends Pt { z: number }
function throughPoints(a: P3, b: P3, c: P3): Plane {
    const u = {x: b.x - a.x, y: b.y - a.y, z: b.z - a.z}, v = {x: c.x - a.x, y: c.y - a.y, z: c.z - a.z}, den = u.x * v.y - u.y * v.x, px = (u.z * v.y - v.z * u.y) / den, py = (v.z * u.x - u.z * v.x) / den;
    return [px, py, a.z - px * a.x - py * a.y];
}
/** The mean depth of water under its surface. */
const basinDepth = (doc: HomeDoc, z: Zone): number => assumed(doc, z.kind === 'pool' ? 'poolDepth' : 'pondDepth');

/** The ground as triangles with their planes, and level around it. */
function groundFaces(g: Ground, domain: readonly Pt[]): {ring: Pt[]; box: Bounds; z: Plane}[] {
    const {points, tris} = g.surface, out: {ring: Pt[]; box: Bounds; z: Plane}[] = [], far = g.height({x: 1e6, y: 1e6});
    for (let i = 0; i < tris.length; i += 3) {
        const [p, q, r] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!], ring = positive([p, q, r]);
        if (area(ring) > 1e-10) out.push({ring, box: boundsOf(ring)!, z: through(p, q, r)});
    }
    for (const ring of ringsOf(region([[domain], [g.outline]], i => i[0]! && !i[1]))) out.push({ring, box: boundsOf(ring)!, z: [0, 0, far]});
    return out;
}
/** Where a wall stands there is no earth but under its foot, on the lower side. */
function wallStrips(doc: HomeDoc, levelId: Id): {ring: Pt[]; top: Plane; id: Id}[] {
    return Object.values(doc.barriers).filter(b => b.kind === 'wall' && !b.hidden && b.levelId === levelId).flatMap(b => {
        const half = wallThickness(b) / 2;
        return wallProfile(doc, b).flatMap(r => r.stations.slice(1).map((q, i) => {
            const p = r.stations[i]!, v = leftOf(r.u), first = i === 0, last = i + 2 === r.stations.length;
            const place = (s: number, o: number, end: 'start' | 'end' | null): Pt => add(add(r.a, mul(r.u, s + (end ? r[end] * o : 0))), mul(v, o));
            const ring = [place(p.s, half, first ? 'start' : null), place(q.s, half, last ? 'end' : null), place(q.s, -half, last ? 'end' : null), place(p.s, -half, first ? 'start' : null)];
            const [a, c] = [stationAt(r, p.s), stationAt(r, q.s)].map(x => Math.min(x.left, x.right)) as [number, number], k = (c - a) / Math.max(1e-6, q.s - p.s);
            return {ring: positive(ring), top: [k * r.u.x, k * r.u.y, a - k * (p.s + r.a.x * r.u.x + r.a.y * r.u.y)] as const, id: b.id};
        }));
    }).filter(s => area(s.ring) > 1e-6);
}

/** Everything that somebody drew outside in either state, and where the ground has a shape; further out nothing was changed. */
function domainOf(docs: readonly HomeDoc[]): Pt[] | null {
    const pts: Pt[] = [];
    for (const d of docs) {
        const level = groundLevel(d), g = groundAt(d);
        if (g) pts.push(...g.outline);
        for (const z of Object.values(d.zones)) if (z.levelId === level?.id && !z.hidden) pts.push(...zoneRings(z).outer);
        for (const b of Object.values(d.barriers)) if (b.kind === 'wall' && b.levelId === level?.id && !b.hidden) pts.push(...b.points);
        for (const s of Object.values(d.stairs)) if (s.garden && !s.hidden) pts.push(...stepsOutline(s));
    }
    const b = boundsOf(pts);
    return b && [{x: b.minX - 1, y: b.minY - 1}, {x: b.maxX + 1, y: b.minY - 1}, {x: b.maxX + 1, y: b.maxY + 1}, {x: b.minX - 1, y: b.maxY + 1}];
}

/** ∫ of a height over a convex ring, only where it is above zero. */
function above(ring: readonly Pt[], h: Plane): number {
    let all = true, none = true;
    for (const p of ring) if (at(h, p) >= 0) none = false; else all = false;
    if (none) return 0;
    const part = all ? ring : splitConvex(ring, h[0], h[1], -h[2])[0];
    return part ? area(part) * at(h, centroid(part)) : 0;
}

/** Cuts a piece where its depth goes from one colour into the next. */
function colour(ring: Pt[], rise: Plane, seen: Plane, out: Map<number, EarthBand>): void {
    for (const sign of [-1, 1]) {
        const h: Plane = [rise[0] * sign, rise[1] * sign, rise[2] * sign];
        let rest: readonly Pt[] | null = ring.every(p => at(h, p) >= SEEN) ? ring : ring.every(p => at(h, p) <= SEEN) ? null : splitConvex(ring, h[0], h[1], SEEN - h[2])[0];
        for (const [i, to] of BANDS.entries()) {
            if (!rest) break;
            let here: readonly Pt[] | null = rest;
            if (rest.every(p => at(h, p) <= to)) rest = null;
            else if (rest.every(p => at(h, p) >= to)) continue;
            else [rest, here] = splitConvex(rest, h[0], h[1], to - h[2]);
            if (!here || area(here) < 1e-6) continue;
            let b = out.get(sign * (i + 1));
            if (!b) out.set(sign * (i + 1), b = {band: sign * (i + 1), corners: [], counts: []});
            for (const p of here) b.corners.push(p.x, p.y, at(seen, p));
            b.counts.push(here.length);
        }
    }
}
/** Null without a recorded state of today. */
export function earthwork(doc: HomeDoc): EarthResult | null {
    const today = asIsOf(doc), plan = planOf(doc);
    if (!today) return null;
    const {topsoil} = soilOf(plan), domain = domainOf([today, plan]), total: EarthResult = {topsoilCut: 0, topsoilFill: 0, cut: 0, fill: 0, parts: [], area: 0, guessed: 0, doubt: 0, bands: [], measure: []}, unsure: (Pt & {m: number})[] = [], bands = new Map<number, EarthBand>();
    if (!domain) return total;
    const before = facesOf(today, domain, topsoil), after = new Cells(facesOf(plan, domain, topsoil)), grounds = [groundAt(today), groundAt(plan)], parts = new Map<Id | null, EarthPart>();
    for (const a of before) after.under(a.box, b => {
        const ring = intersectConvex(a.ring, b.ring), m = ring ? area(ring) : 0;
        if (!ring || m < 1e-9) return;
        const rise: Plane = [b.top[0] - a.top[0], b.top[1] - a.top[1], b.top[2] - a.top[2]], most = Math.max(...ring.map(p => Math.abs(at(rise, p))));
        if (a.grown === b.grown && most < 1e-4) return;
        const e: Earth = {topsoilCut: 0, topsoilFill: 0, cut: 0, fill: 0};
        if (a.grown && b.grown && most <= Math.min(RAKED, topsoil)) {
            e.topsoilFill = above(ring, rise);
            e.topsoilCut = above(ring, [-rise[0], -rise[1], -rise[2]]);
        } else {
            e.topsoilCut = a.grown ? m * topsoil : 0;
            e.topsoilFill = b.grown ? m * topsoil : 0;
            const up: Plane = [b.low[0] - a.low[0], b.low[1] - a.low[1], b.low[2] - a.low[2]];
            e.fill = above(ring, up);
            e.cut = above(ring, [-up[0], -up[1], -up[2]]);
        }
        // where less than a centimetre changes nobody digs: heights far away that differ by a hair make nothing uncertain
        const c = centroid(ring), from = grounds.map(g => g?.from(c) ?? 'nobody'), moved = a.grown !== b.grown || most >= SEEN ? m : 0, doubt = Math.max(...from.map(f => DOUBT[f])) * moved, guessed = from.some(f => f === 'estimated' || f === 'nobody') ? moved : 0, id = b.id ?? a.id;
        if (moved && (from[0] === 'estimated' || from[0] === 'nobody')) unsure.push({...c, m});
        let part = parts.get(id);
        if (!part) parts.set(id, part = {id, area: 0, doubt: 0, guessed: 0, topsoilCut: 0, topsoilFill: 0, cut: 0, fill: 0});
        for (const x of [part, total]) { x.area += moved; x.doubt += doubt; x.guessed += guessed; for (const k of ['topsoilCut', 'topsoilFill', 'cut', 'fill'] as const) x[k] += e[k]; }
        colour(ring, rise, b.seen, bands);
    });
    total.measure = whereToMeasure(today, unsure);
    total.bands = [...bands.values()].toSorted((p, q) => p.band - q.band);
    total.parts = [...parts.values()].filter(p => p.topsoilCut + p.topsoilFill + p.cut + p.fill > 5e-4).toSorted((x, y) => y.cut + y.topsoilCut + y.fill - x.cut - x.topsoilCut - x.fill);
    return total;
}

export interface Balance { /** dug out */ cut: number; /** needed */ fill: number; /** what is dug out here and used here */ here: number; away: number; brought: number; loose: number }
/** One kind of earth, firm against firm; what has to be carried away fills `loose` times the room on the lorry. */
export const balance = (cut: number, fill: number, loose: number): Balance => ({cut, fill, here: Math.min(cut, fill), away: Math.max(0, cut - fill), brought: Math.max(0, fill - cut), loose});

/** Both grounds along a line, for the section: heights where either of them bends. */
export function section(doc: HomeDoc, a: Pt, b: Pt): {length: number; today: {s: number; z: number}[] | null; plan: {s: number; z: number}[]} | null {
    const today = asIsOf(doc), length = Math.hypot(b.x - a.x, b.y - a.y), domain = [{x: Math.min(a.x, b.x) - 1, y: Math.min(a.y, b.y) - 1}, {x: Math.max(a.x, b.x) + 1, y: Math.min(a.y, b.y) - 1}, {x: Math.max(a.x, b.x) + 1, y: Math.max(a.y, b.y) + 1}, {x: Math.min(a.x, b.x) - 1, y: Math.max(a.y, b.y) + 1}];
    if (length < 0.05) return null;
    const line = (d: HomeDoc): {s: number; z: number}[] => {
        const out: {s: number; z: number}[] = [];
        for (const f of facesOf(d, domain, 0)) {
            // where the line enters a convex face and where it leaves it
            let [t0, t1] = [0, 1];
            for (const [i, p] of f.ring.entries()) {
                const q = f.ring[(i + 1) % f.ring.length]!, n = {x: q.y - p.y, y: p.x - q.x}, here = (x: Pt): number => (x.x - p.x) * n.x + (x.y - p.y) * n.y, da = here(a), db = here(b);
                if (da > 0 && db > 0) { t0 = 1; t1 = 0; break; }
                if (da > 0 !== db > 0) { const t = da / (da - db); if (da > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t); }
            }
            if (t1 - t0 < 1e-6) continue;
            for (const t of [t0, t1]) out.push({s: t * length, z: at(f.seen, {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t})});
        }
        return out.toSorted((p, q) => p.s - q.s);
    };
    return {length, today: today && line(today), plan: line(planOf(doc))};
}

// Outside: which part of the ground belongs to which zone, how high it lies there, and where the ground is dug away.
import type {Barrier, Finish, HomeDoc, Id, Level, Pt, Zone, ZoneKind} from '../model/types.ts';
import {region, type Rings, type Triangles} from './region.ts';
import type {Plane} from './roof.ts';
import {levelRooms} from './rooms.ts';
import {lightShafts, shaftHole} from './shafts.ts';
import {heightOn, isSloped, slopePlane} from './slope.ts';
import {terraceAt} from './terraces.ts';
import {area, boundsOf, centroid, cross, dist, dot, leftOf, mul, norm, pointInPolygon, signedArea, sub, add, type Bounds} from './vec.ts';

/** What a new zone starts with. */
export const ZONE_DEFAULTS: Record<ZoneKind, {finish: Finish; height: number; border?: Zone['border']}> = {
    lawn: {finish: {material: 'grass'}, height: 0},
    meadow: {finish: {material: 'meadow'}, height: 0},
    soil: {finish: {material: 'soil'}, height: 0},
    flowerbed: {finish: {material: 'flower-bed'}, height: 0.03, border: {width: 0.08, height: 0.05, finish: {material: 'paving-concrete'}}},
    paving: {finish: {material: 'paving-slabs'}, height: 0.02},
    gravel: {finish: {material: 'gravel'}, height: 0.01, border: {width: 0.06, height: 0.02, finish: {material: 'paving-concrete'}}},
    deck: {finish: {material: 'decking'}, height: 0.12},
    water: {finish: {material: 'water', color: '#3f6a62'}, height: -0.06, border: {width: 0.35, height: 0.03, finish: {material: 'gravel', color: '#96948f', params: {size: 0.06}}}},
    pool: {finish: {material: 'water', color: '#4fb0c4'}, height: -0.1, border: {width: 0.35, height: 0.03, finish: {material: 'paving-slabs', color: '#cfc9bd', params: {width: 0.35, height: 0.6, bond: 'straight'}}}},
};
/** The upright sides of a ramp, as long as nobody chose something else. */
export const RAMP_SIDES: Finish = {material: 'concrete'};
/** What a new fence, hedge or railing starts with. */
export const BARRIER_DEFAULTS: Record<Barrier['kind'], {finish: Finish; height: number; style: string}> = {
    fence: {finish: {material: 'wood', params: {species: 'larch'}}, height: 1.2, style: 'pickets'},
    hedge: {finish: {material: 'foliage', color: '#4c6b34'}, height: 1.6, style: 'cut'},
    railing: {finish: {material: 'metal-painted', color: '#3a3c3e'}, height: 1, style: 'bars'},
    glass: {finish: {material: 'metal', params: {kind: 'steel'}}, height: 1, style: 'clamps'},
};

/** Lower than this a surface over the ground would flicker with it from afar. */
const LIFT = 0.012;
const isWater = (z: Zone): boolean => z.kind === 'water' || z.kind === 'pool';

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

/** The level whose floor is next to the ground outside: its zones, fences and plants stand on the ground. */
export function groundLevel(doc: HomeDoc): Level | undefined {
    let best: Level | undefined;
    for (const l of doc.levels) {
        const d = Math.abs(l.elevation - doc.site.groundElevation);
        if (d < 1.5 && (!best || d < Math.abs(best.elevation - doc.site.groundElevation))) best = l;
    }
    return best;
}
export const inHouse = (p: Pt, exteriors: Rings): boolean => exteriors.some(r => pointInPolygon(p, r));

/** Most of it lies in the house (a planted bed in an atrium, a roof terrace with walls around it). */
function mostlyInside(poly: readonly Pt[], exteriors: Rings): boolean {
    if (!exteriors.length) return false;
    const inside = [...poly, ...poly.map((p, i) => mul(add(p, poly[(i + 1) % poly.length]!), 0.5)), centroid(poly)];
    return inside.filter(p => inHouse(p, exteriors)).length > inside.length / 2;
}

export interface ZoneShape {
    zone: Zone;
    /** elevation of what it lies on: the ground, or the level's floor */
    base: number;
    /** lies on the ground outside, so it can be dug in */
    ground: boolean;
    /** elevation of its surface; of a sloped one in the middle between its ends */
    top: number;
    /** elevations over the plan, when it is sloped */
    plane: Plane | null;
    /** what is left of it beside the house and the zones on top of it */
    surface: Triangles;
    rim: Triangles | null;
}

const overlap = (a: Bounds, b: Bounds): boolean => a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
const minus = (keep: Rings, holes: readonly Rings[], cut: Rings): Triangles =>
    region([keep, ...holes, ...cut.map(c => [c])], i => i[0]! && !i.some((x, k) => k > 0 && x));

export interface ZoneSetting { exteriors: Rings; levelElevation: number; ground: number | null; above: readonly Zone[]; pits?: Rings;
    /** only where a sloped area is concerned: what lies next to it, the storeys below, and how far down the walls of this one go */
    beside?: readonly Zone[]; cellar?: Rings; footing?: number }

/** What a zone lies on, and how high its surface is. */
export function zoneHeight(z: Zone, s: Pick<ZoneSetting, 'exteriors' | 'ground' | 'levelElevation'>): Pick<ZoneShape, 'base' | 'ground' | 'top' | 'plane'> {
    const ground = s.ground !== null && !mostlyInside(z.polygon, s.exteriors), base = ground ? s.ground! : s.levelElevation;
    if (isSloped(z)) return {base, ground, top: base + (z.height + z.slope.high) / 2, plane: slopePlane(z, base)};
    return {base, ground, plane: null, top: base + (z.height < 0 && ground ? z.height : Math.max(LIFT, z.height))};
}
/** The elevation of its surface at a place. */
export const surfaceOf = (s: Pick<ZoneShape, 'top' | 'plane'>, p: Pt): number => (s.plane ? heightOn(s.plane, p) : s.top);
/** One zone among the others: `above` = the zones of its level that come later. */
export function zoneShape(z: Zone, s: ZoneSetting): ZoneShape {
    const {outer, inner} = zoneRings(z), inside = mostlyInside(z.polygon, s.exteriors), box = boundsOf(outer)!;
    const cut: Pt[][] = s.above.map(a => zoneRings(a).outer).filter(r => overlap(boundsOf(r)!, box));
    if (!inside) cut.push(...s.exteriors.filter(r => overlap(boundsOf(r)!, box)).map(r => [...r]));
    if (s.pits) cut.push(...s.pits.map(r => [...r]));
    return {
        zone: z, ...zoneHeight(z, s),
        surface: minus([inner], [], cut),
        rim: inner === outer ? null : minus([outer], [[inner]], cut),
    };
}
let openings: (doc: HomeDoc, levelId: Id) => Pt[][] = () => [];
/** The catalogue says which things stand open in the ground (catalog/tech.ts `openInGround`); it is told so here because it builds on this module. */
export const openedBy = (f: typeof openings): void => { openings = f; };
/** What `zoneShape` needs to know, and only what can change it: a zone far away does not count. */
export function zoneSettings(doc: HomeDoc, levelId: Id): Map<Id, ZoneSetting> {
    const level = doc.levels.find(l => l.id === levelId), out = new Map<Id, ZoneSetting>();
    const zones = Object.values(doc.zones).filter(z => z.levelId === levelId && !z.hidden && z.polygon.length >= 3 && area(z.polygon) > 1e-4);
    if (!level || !zones.length) return out;
    const exteriors = levelRooms(doc, levelId).exteriors, ground = groundLevel(doc)?.id === levelId ? doc.site.groundElevation : null;
    const boxes = zones.map(z => boundsOf(zoneRings(z).outer)!), pits = ground === null ? [] : [...lightShafts(doc).map(shaftHole), ...openings(doc, levelId)];
    const slopes = zones.map(z => isSloped(z)), reach = boxes.map(b => ({minX: b.minX - 0.02, minY: b.minY - 0.02, maxX: b.maxX + 0.02, maxY: b.maxY + 0.02}));
    const cellar = ground !== null && slopes.includes(true) ? doc.levels.filter(l => l.elevation < level.elevation).flatMap(l => levelRooms(doc, l.id).exteriors) : [];
    zones.forEach((z, i) => {
        const dug = pits.filter(r => overlap(boundsOf(r)!, boxes[i]!));
        const near = ground === null || !(slopes[i] || z.height < 0) ? [] : zones.filter((_, k) => k !== i && (slopes[i] || slopes[k]) && overlap(reach[i]!, reach[k]!));
        const house = ground !== null && (slopes[i] || near.length > 0);
        out.set(z.id, {
            exteriors, ground, levelElevation: level.elevation, above: zones.filter((_, k) => k > i && overlap(boxes[i]!, boxes[k]!)), ...(dug.length ? {pits: dug} : {}),
            ...(near.length ? {beside: near} : {}), ...(house ? {cellar: cellar.filter(r => overlap(boundsOf(r)!, reach[i]!)), footing: Math.min(ground, level.elevation - level.slab)} : {}),
        });
    });
    return out;
}

function lowerPart(z: Zone, height: number): Pt[][] {
    const q = slopePlane(z as Parameters<typeof slopePlane>[0]), {outer} = zoneRings(z), steep = Math.hypot(q.a, q.b), lie = outer.map(p => heightOn(q, p));
    if (Math.min(...lie) >= height) return [];
    if (steep < 1e-9 || Math.max(...lie) <= height) return [outer];
    // everything on the lower side of the line on which it is so high
    const c = centroid(outer), n = {x: q.a / steep, y: q.b / steep}, on = add(c, mul(n, (height - heightOn(q, c)) / steep)), far = 4 * outer.reduce((m, p) => Math.max(m, dist(p, on)), 1), side = leftOf(n);
    const half = [add(on, mul(side, far)), add(on, mul(side, -far)), add(on, add(mul(side, -far), mul(n, -far))), add(on, add(mul(side, far), mul(n, -far)))];
    return outlineRings(region([[outer], [half]], i => i[0]! && i[1]!));
}
/** Where the lawn has to go: over ponds, pools, sunken zones and light shafts. The edge lies under the rim, or on the edge of the zone. */
export function groundHoles(doc: HomeDoc): Pt[][] {
    const level = groundLevel(doc);
    const out: Pt[][] = lightShafts(doc).map(shaftHole);
    if (!level) return out;
    out.push(...openings(doc, level.id));
    for (const [id, s] of zoneSettings(doc, level.id)) {
        const z = doc.zones[id]!;
        if (isSloped(z)) {
            // only where it is lower than the lawn, or so little higher that the two would flicker
            if (!mostlyInside(z.polygon, s.exteriors)) out.push(...lowerPart(z, 2 * LIFT));
            continue;
        }
        if (z.height >= 0 && !isWater(z)) continue;
        if (!mostlyInside(z.polygon, s.exteriors)) out.push(z.polygon);
    }
    return out;
}

function topmost(doc: HomeDoc, levelId: Id, p: Pt): {zone: Zone; set: ZoneSetting} | null {
    let out: {zone: Zone; set: ZoneSetting} | null = null;
    for (const [id, set] of zoneSettings(doc, levelId)) if (pointInPolygon(p, zoneRings(doc.zones[id]!).outer)) out = {zone: doc.zones[id]!, set};
    return out;
}
/** The sloped area that is on top at a place, and its surface over the floor of the level. */
export function slopeAt(doc: HomeDoc, levelId: Id, p: Pt): {zone: Zone; plane: Plane} | null {
    const level = doc.levels.find(l => l.id === levelId);
    if (!level || !Object.values(doc.zones).some(z => z.levelId === levelId && isSloped(z))) return null;
    const {zone, set} = topmost(doc, levelId, p) ?? {}, at = zone && set ? zoneHeight(zone, set).plane : null;
    return zone && at ? {zone, plane: {...at, c: at.c - level.elevation}} : null;
}

/**
 * Where something put down at `p` stands, above the floor of its level: 0 in a room, on a zone its surface, and outside
 * the ground (which lies lower than the floor). On an upper storey that is what lies below: a lower storey's ceiling, a
 * terrace or a balcony, the ground.
 */
export function standingHeight(doc: HomeDoc, levelId: Id, p: Pt): number {
    const level = doc.levels.find(l => l.id === levelId);
    if (!level) return 0;
    const deck = terraceAt(doc, levelId, p);
    if (deck) return deck.up;
    const {zone, set} = topmost(doc, levelId, p) ?? {}, inside = inHouse(p, levelRooms(doc, levelId).exteriors)
        || Object.values(doc.rooms).some(r => r.levelId === levelId && pointInPolygon(p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(p, h)));
    if (zone && set && (!inside || set.ground === null || mostlyInside(zone.polygon, set.exteriors))) {
        const base = set.ground !== null && !mostlyInside(zone.polygon, set.exteriors) ? set.ground - level.elevation : 0;
        if (isSloped(zone)) return base + heightOn(slopePlane(zone), p);
        return base + (isWater(zone) ? zone.height : Math.max(zone.height < 0 && set.ground !== null ? zone.height : LIFT, zone.height));
    }
    if (inside) return 0;
    const ground = groundLevel(doc);
    if (ground?.id === levelId) return doc.site.groundElevation - level.elevation;
    // in a cellar, and as long as no house is drawn, there is no outside
    if (!ground || ground.elevation >= level.elevation || !levelRooms(doc, ground.id).exteriors.length) return 0;
    const below = doc.levels.filter(l => l.elevation < level.elevation).reduce((a, b) => b.elevation > a.elevation ? b : a);
    return inHouse(p, levelRooms(doc, below.id).exteriors) ? 0 : below.elevation + standingHeight(doc, below.id, p) - level.elevation;
}

/** A storey has something over p: its own ceiling, or the storey above it. As long as nothing is drawn there is no outside. */
export function overhead(doc: HomeDoc, levelId: Id, p: Pt): boolean {
    const level = doc.levels.find(l => l.id === levelId), own = levelRooms(doc, levelId).exteriors;
    if (!level || inHouse(p, own)) return true;
    const above = doc.levels.filter(l => l.elevation > level.elevation), next = above.length ? above.reduce((a, b) => b.elevation < a.elevation ? b : a) : undefined;
    return (!!next && inHouse(p, levelRooms(doc, next.id).exteriors)) || doc.levels.every(l => !levelRooms(doc, l.id).exteriors.length);
}

/** The outer edges of a triangulated area, as directed as its triangles. (Neighbours have corners of their own at the same place.) */
export function outlineEdges(t: Triangles): [Pt, Pt][] {
    const seen = new Map<string, [Pt, Pt]>(), key = t.points.map(p => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`);
    for (let i = 0; i < t.tris.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = t.tris[i + k]!, b = t.tris[i + ((k + 1) % 3)]!;
        if (key[a] !== key[b] && !seen.delete(`${key[b]} ${key[a]}`)) seen.set(`${key[a]} ${key[b]}`, [t.points[a]!, t.points[b]!]);
    }
    return [...seen.values()];
}

/** The outlines of a triangulated area as rings without corners on a straight line; holes run the other way round. */
export function outlineRings(t: Triangles): Pt[][] {
    const key = (p: Pt) => `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)}`, from = new Map<string, [Pt, Pt][]>(), out: Pt[][] = [];
    for (const e of outlineEdges(t)) from.set(key(e[0]), [...(from.get(key(e[0])) ?? []), e]);
    for (;;) {
        const start = [...from.values()].find(l => l.length)?.[0];
        if (!start) return out;
        const ring: Pt[] = [];
        for (let e: [Pt, Pt] | undefined = start; e; e = from.get(key(e[1]))?.[0]) {
            const list = from.get(key(e[0]))!;
            list.splice(list.indexOf(e), 1);
            ring.push(e[0]);
        }
        const clean = ring.filter((p, i) => {
            const a = ring[(i + ring.length - 1) % ring.length]!, b = ring[(i + 1) % ring.length]!;
            return Math.abs(cross(norm(sub(p, a)), norm(sub(b, p)))) > 1e-4;
        });
        if (clean.length > 2) out.push(clean);
    }
}

export interface Run { a: Pt; b: Pt; length: number; u: Pt }
/** The straight pieces of a barrier. */
export function runsOf(b: Pick<Barrier, 'points' | 'closed'>): Run[] {
    const pts = b.closed && b.points.length > 2 ? [...b.points, b.points[0]!] : b.points, out: Run[] = [];
    for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i]!, c = pts[i + 1]!, length = dist(a, c);
        if (length > 0.01) out.push({a, b: c, length, u: norm(sub(c, a))});
    }
    return out;
}

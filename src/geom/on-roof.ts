// Things that lie on a roof (solar panels): they take over the pitch and the direction of the face they are put on.
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {type Plane, type SurfaceFace, planeAt, roofSurfaces} from './roof.ts';
import type {Region} from './clip.ts';
import {overhead, standingHeight} from './outside.ts';
import {centroid, dot, norm, pointInPolygon, rotate, sub} from './vec.ts';

/** thickness of a panel, and the air between it and the tiles */
export const PANEL = 0.035;
const AIR = 0.1;
/** what stays free at the rim of the face */
const RIM = 0.1;
/** below this slope a thing stands as on a floor */
const FLAT = 0.01;

/** A panel of thickness PANEL leans in a box of depth d and height h: its length along the slope and its angle from the vertical. */
export function leaning(d: number, h: number): {length: number; angle: number} {
    let a = Math.atan2(d, h);
    // the thickness counts too: a few steps are enough
    for (let i = 0; i < 12; i++) a = Math.atan2(Math.max(1e-4, d - PANEL * Math.cos(a)), Math.max(1e-4, h - PANEL * Math.sin(a)));
    return {length: Math.hypot(d - PANEL * Math.cos(a), h - PANEL * Math.sin(a)), angle: a};
}

/** The box of a panel (or a field) of this length that leans by `angle` from the vertical. */
export function sizeAt(length: number, angle: number): {d: number; h: number} {
    const [d, h] = [Math.sin(angle), Math.cos(angle)];
    return {d: length * d + PANEL * h, h: length * h + PANEL * d};
}

export interface OnRoof {
    p: Pt;
    /** its front looks down the slope */
    rotation: number;
    d: number;
    h: number;
    /** above the floor of `levelId`, the storey the roof belongs to */
    elevation: number;
    levelId: Id;
}

const within = (r: Region, p: Pt): boolean => pointInPolygon(p, r.outer) && !r.holes.some(h => pointInPolygon(p, h));

/** The face that is seen from above at p; with `levelId` only of that storey's roofs. */
function faceAt(doc: HomeDoc, p: Pt, levelId?: Id): {face: SurfaceFace; region: Region} | null {
    let best: {face: SurfaceFace; region: Region} | null = null;
    for (const face of roofSurfaces(doc).top) {
        // on a drive things stand as in the garden
        if (face.body.owner.hidden || face.body.ground || (levelId && face.body.level.id !== levelId)) continue;
        const region = face.regions.find(r => within(r, p));
        if (region && (!best || planeAt(face.face.plane, p) > planeAt(best.face.face.plane, p))) best = {face, region};
    }
    return best;
}

/** How something of this size lies on the roof at p, or null when no roof is there. Its length along the slope stays what it was.
 * `exact`: it stays at p (typed, moved in a group), else it is pushed onto the face. */
export function onRoof(doc: HomeDoc, p: Pt, size: {w: number; d: number; h: number}, rotation = 0, levelId?: Id, exact = false): OnRoof | null {
    const at = faceAt(doc, p, levelId);
    if (!at) return null;
    return lieOn(at.face, p, size, rotation, exact ? undefined : at.region);
}
/** The same on a face that is known, also beside its rim; pushed into `keep` when that is given. */
export function lieOn(on: SurfaceFace, p: Pt, size: {w: number; d: number; h: number}, rotation = 0, keep?: Region): OnRoof {
    const plane: Plane = on.face.plane, m = Math.hypot(plane.a, plane.b), {level} = on.body;
    if (m < FLAT) {
        // on a flat roof it stands as it is
        return {p: {x: p.x, y: p.y}, rotation, d: size.d, h: size.h, elevation: planeAt(plane, p) - level.elevation, levelId: level.id};
    }
    const down = {x: -plane.a / m, y: -plane.b / m}, across = {x: down.y, y: -down.x};
    const {length} = leaning(size.d, size.h), cos = 1 / Math.hypot(1, m), sin = m * cos;
    const d = length * cos + PANEL * sin, h = length * sin + PANEL * cos;
    const q = keep ? keepIn(keep, p, across, down, size.w / 2 + RIM, d / 2 + RIM) : p;
    // its lowest edge is not its front one: the panel's underside begins a little behind it
    const elevation = planeAt(plane, q) - (d / 2 - PANEL * sin) * m + AIR / cos - level.elevation;
    const turn = (Math.atan2(-down.x, down.y) * 180) / Math.PI;
    return {p: {x: q.x, y: q.y}, rotation: ((turn % 360) + 360) % 360, d, h, elevation, levelId: level.id};
}

/** The place on the roof an item has, or null when it stands elsewhere; how it leans there may be the user's own. */
export const restsOnRoof = (doc: HomeDoc, i: Item): OnRoof | null => faceBelow(doc, i)?.on ?? null;

/** As `restsOnRoof`, and the face it is on. */
export function faceBelow(doc: HomeDoc, i: Item): {on: OnRoof; face: SurfaceFace; region: Region} | null {
    const at = faceAt(doc, i, i.levelId);
    if (!at) return null;
    const on = lieOn(at.face, i, i, i.rotation);
    return Math.abs(on.elevation - i.elevation) <= 0.3 ? {on, ...at} : null;
}
/** It leans and points as the roof does: nobody turned it by hand. */
export const asTheRoof = (i: Pick<Item, 'd' | 'h' | 'rotation'>, on: OnRoof): boolean =>
    Math.abs(on.d - i.d) < 1e-3 && Math.abs(on.h - i.h) < 1e-3 && Math.abs(((on.rotation - i.rotation + 540) % 360) - 180) < 0.1;

/** A face as somebody on the roof measures it: along the eave and up the slope, both in real length. */
export interface FaceFrame {
    /** along the eave, and up the slope on the plan */
    d: Pt;
    n: Pt;
    cos: number;
    flat: boolean;
    /** the whole face, before other roofs and dormers cut into it: verge to verge, eave to ridge (plan metres along d and n) */
    lo: number;
    hi: number;
    eave: number;
    ridge: number;
}
export function faceFrame(f: SurfaceFace): FaceFrame {
    const flat = f.face.m < FLAT, [a, b] = f.body.roof.footprint as [Pt, Pt];
    // a flat face has no direction of its own: it is the one of the roof's first side
    const d = flat ? norm(sub(b, a)) : f.face.d, n = flat ? {x: -d.y, y: d.x} : f.face.n;
    const all = f.face.pieces.flat(), s = all.map(p => dot(p, d)), t = all.map(p => dot(p, n));
    return {d, n, flat, cos: 1 / Math.hypot(1, flat ? 0 : f.face.m), lo: Math.min(...s), hi: Math.max(...s), eave: Math.min(...t), ridge: Math.max(...t)};
}

/** The plane (world heights) in which a thing on a roof is taken hold of; null when it lies on none. */
export function gripPlane(doc: HomeDoc, i: Item): {plane: Plane; sloping: boolean} | null {
    const below = faceBelow(doc, i);
    if (!below) return null;
    const {plane: q, m} = below.face.face, flat = m < FLAT, sloping = !flat && asTheRoof(i, below.on), base = below.face.body.level.elevation + i.elevation;
    // through its middle, as steep as the roof; what was turned by hand is held by its top
    return sloping ? {plane: {a: q.a, b: q.b, c: base + i.h / 2 - q.a * i.x - q.b * i.y}, sloping} : {plane: {a: 0, b: 0, c: base + (flat ? 0 : i.h)}, sloping};
}

/** Where one can hang something over p, above the storey's floor: the ceiling, or the underside of a roof where that is lower. Null: open sky. */
export function ceilingAt(doc: HomeDoc, levelId: Id, p: Pt): number | null {
    const level = doc.levels.find(l => l.id === levelId);
    if (!level) return null;
    const inside = overhead(doc, levelId, p);
    let low = inside ? level.height : Infinity;
    for (const {face, body, regions} of roofSurfaces(doc).under) {
        if (body.owner.hidden || body.ground) continue;
        const h = planeAt(face.plane, p) - level.elevation;
        // the roof of a lower house beside it is no ceiling
        if (h > 1 && h < low && (inside || h < level.height + 1.5) && regions.some(r => within(r, p))) low = h;
    }
    return Number.isFinite(low) ? low : null;
}

/** From p straight ahead (`dir` of length 1) to the rim of the region or of a hole in it; null when p is not in it. */
export function rimDistance(r: Region, p: Pt, dir: Pt): number | null {
    if (!within(r, p)) return null;
    let best = Infinity;
    for (const ring of [r.outer, ...r.holes]) ring.forEach((a, i) => {
        const e = sub(ring[(i + 1) % ring.length]!, a), w = sub(a, p), den = dir.x * e.y - dir.y * e.x;
        if (Math.abs(den) < 1e-12) return;
        const k = (w.x * e.y - w.y * e.x) / den, u = (w.x * dir.y - w.y * dir.x) / den;
        if (k >= 0 && u >= 0 && u <= 1) best = Math.min(best, k);
    });
    return Number.isFinite(best) ? best : null;
}

/** How a thing made for roofs is off: it sticks out of its face (or lies on a window), or hangs in the air without a roof. */
export function roofTrouble(doc: HomeDoc, i: Item): 'over' | 'air' | null {
    const below = faceBelow(doc, i);
    if (below) {
        const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => {
            const q = rotate({x: a! * (i.w / 2 - 0.005), y: b! * Math.max(0.001, i.d / 2 - 0.005)}, i.rotation);
            return {x: i.x + q.x, y: i.y + q.y};
        });
        return fits(below.region, c) ? null : 'over';
    }
    // steep ones hang on walls and railings
    return leaning(i.d, i.h).angle > Math.PI / 9 && i.elevation > standingHeight(doc, i.levelId, i) + 0.3 ? 'air' : null;
}

/** Where a ray (world coordinates) meets the roofs from above, and the storey that roof belongs to. */
export function roofUnderRay(doc: HomeDoc, ray: {origin: readonly number[]; dir: readonly number[]}): {p: Pt; levelId: Id} | null {
    const [ox, oy, oz] = ray.origin as [number, number, number], [dx, dy, dz] = ray.dir as [number, number, number];
    let best: {p: Pt; levelId: Id} | null = null, near = Infinity;
    for (const {face: {plane: q}, body, regions} of roofSurfaces(doc).top) {
        const down = dy - q.a * dx - q.b * dz;
        if (body.owner.hidden || body.ground || down > -1e-9) continue;
        const k = (q.a * ox + q.b * oz + q.c - oy) / down, p = {x: ox + dx * k, y: oz + dz * k};
        if (k > 0 && k < near && regions.some(r => within(r, p))) {
            best = {p, levelId: body.level.id};
            near = k;
        }
    }
    return best;
}

const fits = (r: Region, c: readonly Pt[]): boolean =>
    c.every(x => within(r, x)) && !r.holes.some(h => h.some(x => pointInPolygon(x, c))) && !r.outer.some(x => pointInPolygon(x, c));

/** Moves a rectangle (half its size along u and v) into the region where it fits; else it stays at p. */
function keepIn(r: Region, p: Pt, u: Pt, v: Pt, hu: number, hv: number): Pt {
    const good = (q: Pt): boolean =>
        fits(r, [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({x: q.x + u.x * hu * a! + v.x * hv * b!, y: q.y + u.y * hu * a! + v.y * hv * b!})));
    if (good(p)) return p;
    const on = (x: Pt, k: Pt): number => x.x * k.x + x.y * k.y;
    const clamp = (k: Pt, half: number): number => {
        const all = r.outer.map(x => on(x, k)), lo = Math.min(...all) + half, hi = Math.max(...all) - half;
        // a hair inside, so that the corners do not lie on the rim itself
        return lo > hi ? (lo + hi) / 2 : Math.min(hi - 1e-6, Math.max(lo + 1e-6, on(p, k)));
    };
    const a = clamp(u, hu), b = clamp(v, hv), q = {x: u.x * a + v.x * b, y: u.y * a + v.y * b};
    if (good(q)) return q;
    // slanting rims (hips, valleys): the nearest place on the way to the middle
    const mid = centroid(r.outer);
    for (let i = 1; i <= 40; i++) {
        const x = {x: q.x + ((mid.x - q.x) * i) / 40, y: q.y + ((mid.y - q.y) * i) / 40};
        if (good(x)) return x;
    }
    return p;
}

// ---- what stands in a roof (a chimney) ----

/** The upper surface of the roofs over p as a world height, and how thick that roof is measured upright; null under open sky. With `storey` only of that storey's roofs. */
export function roofTopAt(doc: HomeDoc, p: Pt, storey?: Id): {z: number; deep: number; levelId: Id; roofId: Id} | null {
    // on a ridge or a hip a point is in neither face: a hair beside it is
    const at = faceAt(doc, p, storey) ?? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => faceAt(doc, {x: p.x + a! * 1e-3, y: p.y + b! * 1e-3}, storey)).find(f => f !== null);
    if (!at) return null;
    const {plane, m} = at.face.face;
    return {z: planeAt(plane, p), deep: at.face.body.roof.thickness * Math.hypot(1, m), levelId: at.face.body.level.id, roofId: at.face.body.owner.id};
}

type Standing = Pick<Item, 'x' | 'y' | 'w' | 'd' | 'rotation'>;
const cornersOf = (i: Standing): Pt[] => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => {
    const q = rotate({x: (a! * i.w) / 2, y: (b! * i.d) / 2}, i.rotation);
    return {x: i.x + q.x, y: i.y + q.y};
});
/** The roof around something upright: its lowest and its highest point along the thing's outline (world heights). Null: no roof is over it. */
export function roofAround(doc: HomeDoc, i: Standing, storey?: Id): {low: number; high: number; deep: number; levelId: Id; roofId: Id} | null {
    const mid = roofTopAt(doc, i, storey), all = [mid, ...cornersOf(i).map(p => roofTopAt(doc, p, storey))].filter(x => x !== null);
    if (!all.length) return null;
    const first = mid ?? all[0]!;
    return {low: Math.min(...all.map(a => a.z)), high: Math.max(...all.map(a => a.z)), deep: first.deep, levelId: first.levelId, roofId: first.roofId};
}
/** how far a chimney ends above the roof when nobody says, and how deep it begins in it */
export const STACK = {above: 0.8, below: 0.3};
/**
 * Height and place of something that comes out of the roof over it and ends `above` its highest point there. It begins inside the roof, so
 * nothing of it hangs into the room below, unless `foot` (above the floor of its own storey) says where it begins. Null: no roof is there.
 */
export function throughRoof(doc: HomeDoc, i: Standing & Pick<Item, 'levelId'>, above = STACK.above, foot?: number): {levelId: Id; elevation: number; h: number} | null {
    const r = roofAround(doc, i), levelId = foot === undefined ? r?.levelId : i.levelId, level = doc.levels.find(l => l.id === levelId);
    if (!r || !level) return null;
    const bottom = foot === undefined ? r.low - Math.min(STACK.below, r.deep * 0.8) : level.elevation + foot, top = Math.max(bottom + 0.05, r.high + above);
    const mm = (v: number): number => Math.round(v * 1e4) / 1e4;
    // the top is what was asked for: the height makes up for what rounding moved the foot
    const elevation = mm(bottom - level.elevation);
    return {levelId: level.id, elevation, h: mm(top - level.elevation - elevation)};
}
/** Whether it really comes out of a roof: it begins below the roof's surface and ends above it. */
export function standsInRoof(doc: HomeDoc, i: Item): {low: number; high: number; deep: number; bottom: number; top: number} | null {
    const r = roofAround(doc, i), level = doc.levels.find(l => l.id === i.levelId);
    if (!r || !level) return null;
    const bottom = level.elevation + i.elevation, top = bottom + i.h;
    return bottom < r.low + 1e-6 && top > r.high - 1e-6 ? {...r, bottom, top} : null;
}

/** Whether it is up on a roof, on a foot, a mast or something else there: it begins at the roof's surface, or its mast is sunk into it a little. */
export function upOnRoof(doc: HomeDoc, i: Item): boolean {
    const level = doc.levels.find(l => l.id === i.levelId), at = level && roofTopAt(doc, i);
    if (!at) return false;
    const bottom = level.elevation + i.elevation;
    return bottom > at.z - at.deep - 0.1 || (bottom > at.z - 1 && bottom + i.h > at.z + 0.1);
}

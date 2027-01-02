// Ramps and drives: giving an area a slope and taking it away, the heights its ends meet, a flat roof made into one, and what stands on it goes along.
import {current, isDraft} from 'immer';
import {intersectConvex} from '../../geom/clip.ts';
import {groundRoofs} from '../../geom/ground-roofs.ts';
import {openingPlace} from '../../geom/openings.ts';
import {groundLevel, slopeAt, standingHeight, zoneHeight, zoneRings} from '../../geom/outside.ts';
import {convexPieces, roofSurfaces} from '../../geom/roof.ts';
import {levelRooms} from '../../geom/rooms.ts';
import {heightOn, isSloped, putHeights, slopeEnds, slopeFrame, slopePlane, stretchSlope, upOf, USUAL_RISE} from '../../geom/slope.ts';
import {groundAt} from '../../geom/terrain.ts';
import {isWater} from '../../geom/zone-rings.ts';
import {add, area, centroid, deg, dist, dot, mul, nearestOnSegment, norm, pointInPolygon, r4, roundPt, sub} from '../../geom/vec.ts';
import {levelOf, newId, onLevel} from '../doc.ts';
import type {HomeDoc, Id, Opening, Pt, Zone} from '../types.ts';

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
const wet = (z: Zone): boolean => isWater(z) || z.stream === true;

/** Elevation that the heights of a zone count from: the ground outside, or the floor of its storey. */
export function zoneBase(doc: HomeDoc, z: Pick<Zone, 'levelId' | 'polygon'>): number {
    const level = levelOf(doc, z.levelId), ground = groundLevel(doc)?.id === z.levelId ? doc.site.groundElevation : null;
    return zoneHeight(z as Zone, {exteriors: levelRooms(doc, z.levelId).exteriors, ground, levelElevation: level?.elevation ?? 0}).base;
}

export interface Beside { elevation: number; what: 'door' | 'area' | 'ground'; id?: Id }
/** A door this far beyond the end of a ramp is the one it leads to. */
const DOOR = 0.45;
/** What lies right beyond the end of a ramp at p, seen in the direction `out`: the sill of a door, another area, or the ground. */
export function besideEnd(doc: HomeDoc, levelId: Id, p: Pt, out: Pt, skip?: Id): Beside {
    const base = groundLevel(doc)?.id === levelId ? doc.site.groundElevation : levelOf(doc, levelId)?.elevation ?? 0;
    let best: {o: Opening; elevation: number; rank: number} | null = null;
    for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId], level = w && levelOf(doc, w.levelId);
        if (!w || !level || o.hidden || (o.kind !== 'door' && o.type !== 'passage' && !o.type.startsWith('terrace'))) continue;
        const pl = openingPlace(o, w), d = sub(p, pl.p), away = Math.abs(dot(d, pl.left)) - pl.thickness / 2;
        if (away > DOOR || Math.abs(dot(d, pl.dir)) > pl.width / 2 + 0.3 || Math.abs(dot(out, pl.left)) < 0.7) continue;
        // a cellar garage lies below a door of the ground floor: the ramp is for the car
        const elevation = level.elevation + o.sill, rank = (o.type === 'door-garage' ? 0 : 100) + Math.abs(elevation - base);
        if (!best || rank < best.rank) best = {o, elevation, rank};
    }
    if (best) return {elevation: best.elevation, what: 'door', id: best.o.id};
    const q = add(p, mul(out, 0.1)), z = Object.values(doc.zones).findLast(x => x.levelId === levelId && x.id !== skip && !x.hidden && x.polygon.length > 2 && !wet(x) && pointInPolygon(q, zoneRings(x).outer));
    const terrain = groundLevel(doc)?.id === levelId ? groundAt(doc) : null;
    if (!z) return {elevation: r4(terrain?.height(q) ?? base), what: 'ground'};
    const at = zoneBase(doc, z);
    return {elevation: r4(terrain && !isSloped(z) ? levelOf(doc, levelId)!.elevation + standingHeight(doc, levelId, q) : at + (isSloped(z) ? heightOn(slopePlane(z), q) : z.height)), what: 'area', id: z.id};
}

type Shape = Pick<Zone, 'height' | 'polygon'> & {slope: NonNullable<Zone['slope']>};
/** A slope for an outline that rises (or falls) along `rotation`, from the heights that lie beyond its ends; without any difference it rises as usual. */
export function slopeFor(doc: HomeDoc, levelId: Id, polygon: readonly Pt[], rotation: number, skip?: Id): Shape & {beside: {low: Beside; high: Beside}} {
    const z: Shape = {polygon: polygon.map(p => ({x: p.x, y: p.y})), height: 0, slope: {rotation: r4(((rotation % 360) + 360) % 360), high: 0}};
    const up = upOf(z.slope.rotation), ends = slopeEnds(z), base = zoneBase(doc, {levelId, polygon: z.polygon}), {length} = slopeFrame(z);
    const there = besideEnd(doc, levelId, ends.low, mul(up, -1), skip), here = besideEnd(doc, levelId, ends.high, up, skip);
    putHeights(z, there.elevation - base, here.elevation - base);
    if (z.slope.high - z.height < 0.005) z.slope.high = r4(z.height + USUAL_RISE * length);
    const [low, high] = there.elevation <= here.elevation ? [there, here] : [here, there];
    return {...z, beside: {low, high}};
}
/** The direction a slope would most likely have: along the longest side, up towards the house. */
export function likelySlope(doc: HomeDoc, levelId: Id, polygon: readonly Pt[]): number {
    let long = {x: 0, y: -1}, l = 0;
    polygon.forEach((p, i) => {
        const q = polygon[(i + 1) % polygon.length]!, d = dist(p, q);
        if (d > l + 1e-6) { l = d; long = norm(sub(q, p)); }
    });
    const house = levelRooms(doc, levelId).exteriors.toSorted((a, b) => area(b) - area(a))[0], c = centroid(polygon);
    if (house && dot(sub(centroid(house), c), long) < 0) long = mul(long, -1);
    return directionOf(long);
}
/** An `up` on the plan as the rotation of a slope. */
export const directionOf = (up: Pt): number => r4((deg(Math.atan2(up.x, -up.y)) + 360) % 360);

/** An area gets a slope, or lies level again (at the height of its lower end). */
export function setSloped(d: HomeDoc, id: Id, on: boolean): void {
    const z = d.zones[id];
    if (!z || wet(z)) return;
    if (!on) { delete z.slope; return; }
    if (z.slope) return;
    const s = slopeFor(d, z.levelId, z.polygon, likelySlope(d, z.levelId, z.polygon), id);
    // the height it had is one somebody typed: it stays at the end where nothing else lies
    const from = s.beside.low.what === 'ground' && z.height > 0.05 ? z.height : s.height;
    z.slope = {...s.slope, high: r4(Math.max(s.slope.high, from + (s.slope.high - s.height < 0.02 ? USUAL_RISE * slopeFrame(s).length : 0)))};
    z.height = r4(from);
}
/** The way up turned on the plan: 180 changes the ends, 90 leads it across. Both heights stay. */
export function turnSlope(d: HomeDoc, id: Id, by: 90 | 180): void {
    const s = d.zones[id]?.slope;
    if (s) s.rotation = r4((s.rotation + by) % 360);
}
/** The end that stays when its length or rise is typed: the one at the house, else the lower one. */
export function heldEnd(doc: HomeDoc, z: Zone & {slope: NonNullable<Zone['slope']>}): 'low' | 'high' {
    const {low, high} = slopeEnds(z), rings = doc.levels.flatMap(l => levelRooms(doc, l.id).exteriors);
    const far = (p: Pt): number => Math.min(9, ...rings.map(r => (pointInPolygon(p, r) ? 0 : Math.min(...r.map((a, i) => nearestOnSegment(p, a, r[(i + 1) % r.length]!).d)))));
    return far(high) < 0.6 && far(high) < far(low) - 0.01 ? 'high' : 'low';
}
export function setSlopeLength(d: HomeDoc, id: Id, length: number): void {
    const z = d.zones[id];
    if (z && isSloped(z)) stretchSlope(z, length, heldEnd(d, z));
}
/** Another rise (as a share): both heights stay, it gets longer or shorter. Where both are the same there is nothing to stretch: then the far end moves. */
export function setSlopeRise(d: HomeDoc, id: Id, share: number): void {
    const z = d.zones[id];
    if (!z || !isSloped(z)) return;
    const k = Math.min(10, Math.max(0, share)), f = slopeFrame(z), keep = heldEnd(d, z), by = f.high - f.low;
    if (by > 0.005 && k > 0.0005) stretchSlope(z, by / k, keep);
    else if (keep === 'low') z.slope.high = r4(z.height + k * f.length);
    else z.height = r4(z.slope.high - k * f.length);
}

// ---------------------------------------------------------------- a flat roof that was drawn for a drive

export interface RoofAsRamp { zones: Omit<Zone, 'id'>[]; /** the steps of soil under it, which it makes superfluous */ soil: Id[] }
/** What a roof that lies on the ground (geom/ground-roofs.ts) becomes, and which pieces of soil go with it. Null: it is a real roof. */
export function roofAsRamp(input: HomeDoc, roofId: Id): RoofAsRamp | null {
    const doc = plain(input), roof = doc.roofs[roofId], own = roof && levelOf(doc, roof.levelId);
    if (!roof || !own || !groundRoofs(doc).has(roofId)) return null;
    const ground = groundLevel(doc), level = ground && own.elevation <= ground.elevation + 0.01 ? ground : own;
    const zones: Omit<Zone, 'id'>[] = [];
    for (const {body, face, regions} of roofSurfaces(doc).top) {
        if (body.owner.id !== roofId) continue;
        for (const {outer} of regions) {
            if (area(outer) < 0.01) continue;
            const polygon = outer.map(roundPt), base = zoneBase(doc, {levelId: level.id, polygon}), {a, b, c} = face.plane, steep = Math.hypot(a, b);
            const common = {levelId: level.id, kind: 'paving' as const, polygon, finish: structuredClone(roof.covering), ...(roof.name ? {name: roof.name} : {})};
            if (steep < 1e-6) { zones.push({...common, height: r4(c - base)}); continue; }
            const z = {...common, height: 0, slope: {rotation: directionOf({x: a, y: b}), high: 0}}, f = slopeFrame(z);
            const at = (t: number): number => r4(heightOn(face.plane, add(mul(f.up, t), mul(f.right, f.middle))) - base);
            zones.push({...z, height: at(f.from), slope: {...z.slope, high: at(f.to)}});
        }
    }
    if (!zones.length) return null;
    const bases = zones.map(z => zoneBase(doc, z)), pieces = zones.map(z => convexPieces(z.polygon));
    const soil = onLevel(doc.zones, level.id).filter(z => {
        if (z.kind !== 'soil' || z.finish.material !== 'soil' || z.name || z.slope || z.locked || z.border || z.height < 0.02) return false;
        const base = zoneBase(doc, z);
        let shared = 0, high = -Infinity, low = Infinity;
        zones.forEach((ramp, i) => {
            for (const p of convexPieces(z.polygon)) for (const q of pieces[i]!) {
                const x = intersectConvex(p, q);
                if (!x) continue;
                shared += area(x);
                for (const c of x) {
                    const y = bases[i]! + (isSloped(ramp) ? heightOn(slopePlane(ramp), c) : ramp.height);
                    high = Math.max(high, y); low = Math.min(low, y);
                }
            }
        });
        // a step reaches up to the middle of its piece of the slope, or to its upper end; what sticks out higher is something of its own
        return shared > 0.98 * area(z.polygon) && base + z.height <= high + 0.02 && base + z.height >= low - 0.6;
    }).map(z => z.id);
    return {zones, soil};
}
/** Returns the ids of the new areas. They come last, so they lie on top. */
export function roofToRamp(d: HomeDoc, roofId: Id): Id[] {
    const made = roofAsRamp(d, roofId);
    if (!made) return [];
    delete d.roofs[roofId];
    for (const id of made.soil) delete d.zones[id];
    return made.zones.map(z => {
        const id = newId('zone');
        d.zones[id] = {id, ...z};
        return id;
    });
}

// ---------------------------------------------------------------- what stands on it

/** Store reconciler: what stands on a ramp stays on it when the ramp gets another height, length or direction, or becomes level. */
export function followSlopes(draft: HomeDoc, before: HomeDoc): void {
    const zones = plain(draft.zones);
    if (zones === before.zones || draft.levels !== before.levels && plain(draft.levels) !== before.levels) return;
    const changed = Object.values(before.zones).filter(z => z.slope && zones[z.id] !== z);
    if (!changed.length) return;
    const doc: HomeDoc = {...before, zones};
    for (const was of Object.values(before.items)) {
        const zone = changed.find(z => z.levelId === was.levelId && pointInPolygon(was, z.polygon)), now = zone && draft.items[was.id];
        // whoever moved it moved it on purpose
        if (!zone || !now || now.x !== was.x || now.y !== was.y || now.elevation !== was.elevation || now.levelId !== was.levelId) continue;
        const from = slopeAt(before, was.levelId, was);
        if (from?.zone.id !== zone.id || Math.abs(heightOn(from.plane, was) - was.elevation) > 0.02) continue;
        const z = zones[zone.id];
        if (!z || !pointInPolygon(was, z.polygon)) continue;
        const level = levelOf(before, was.levelId)!, base = zoneBase(doc, z);
        now.elevation = r4(base - level.elevation + (isSloped(z) ? heightOn(slopePlane(z), was) : z.height));
    }
}

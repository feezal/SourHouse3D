// The heights of the ground: setting them, sloping a whole plot, and what stands outside goes up and down with the ground.
import {current, isDraft} from 'immer';
import {itemType} from '../../catalog/index.ts';
import {sunkBy} from '../../catalog/tech.ts';
import {groundLevel, inHouse, standingHeight} from '../../geom/outside.ts';
import {levelRooms} from '../../geom/rooms.ts';
import {groundAt, groundHeight, hasTerrain, hullOf, standsOnGround} from '../../geom/terrain.ts';
import {isWater, liesLevel} from '../../geom/zone-rings.ts';
import {slopeFrame} from '../../geom/slope.ts';
import {likelySlope} from './slopes.ts';
import {add, area, centroid, dist, lerp, nearestOnSegment, dot, leftOf, mul, norm, pointInPolygon, r4, sub} from '../../geom/vec.ts';
import {itemCorners} from './reshape.ts';
import {newId} from '../doc.ts';
import type {HeightFrom, HomeDoc, Id, Landline, Pt, Zone} from '../types.ts';

/** ±0,00 on a drawing: the finished floor of the storey at the ground. */
export const zeroOf = (doc: HomeDoc): number => groundLevel(doc)?.elevation ?? 0;

export function addSpot(d: HomeDoc, at: Pt, z: number, from: HeightFrom = 'estimated', id: Id = newId('spot')): Id {
    d.spots[id] = {id, at: {x: r4(at.x), y: r4(at.y)}, z: r4(z), from};
    return id;
}
export function addLandline(d: HomeDoc, points: Landline['points'], closed: boolean, from: HeightFrom = 'estimated'): Id {
    const id = newId('landline');
    d.landlines[id] = {id, points: points.map(p => ({x: r4(p.x), y: r4(p.y), z: r4(p.z)})), ...(closed ? {closed: true} : {}), from};
    return id;
}
/** What a scan takes the place of: heights of an earlier one, and what was only estimated where it says better. What somebody measured stays. */
export function besideScan(d: HomeDoc, spots: readonly (Pt & {z: number})[]): Id[] {
    const ring = hullOf(spots), in_ = (p: Pt): boolean => ring.length > 2 && pointInPolygon(p, ring);
    return [...Object.values(d.spots).filter(s => s.from === 'scan' || (s.from === 'estimated' && in_(s.at))), ...Object.values(d.landlines).filter(l => l.from === 'estimated' && l.points.every(in_))].map(x => x.id);
}
export function takeScan(d: HomeDoc, spots: readonly (Pt & {z: number})[]): void {
    for (const id of besideScan(d, spots)) { delete d.spots[id]; delete d.landlines[id]; }
    const known = Object.values(d.spots);
    for (const s of spots) if (!known.some(k => dist(k.at, s) < 0.5)) addSpot(d, s, s.z, 'scan');
}
/** All heights the same: then it is one height, and is typed as one. */
export const isContour = (l: Landline): boolean => l.points.every(p => p.z === l.points[0]!.z);
/** One corner, or without a number all of them by as much as the first one. */
export function setLandHeight(d: HomeDoc, id: Id, z: number, index?: number): void {
    const l = d.landlines[id];
    if (!l) return;
    const by = z - l.points[index ?? 0]!.z;
    l.points.forEach((p, i) => { if (index === undefined || i === index) p.z = r4(p.z + by); });
}

/** The plot slopes evenly from `a` to `b` by `fall`: a height at each of its four corners. As wide as what is laid out outside, and some more. */
export function slopedPlot(doc: HomeDoc, a: Pt, b: Pt, fall: number): {at: Pt; z: number}[] {
    const u = norm(sub(b, a)), side = leftOf(u), level = groundLevel(doc), all = [a, b];
    if (level) {
        all.push(...levelRooms(doc, level.id).exteriors.flat());
        for (const z of Object.values(doc.zones)) if (z.levelId === level.id && !z.hidden) all.push(...z.polygon);
        for (const x of Object.values(doc.barriers)) if (x.levelId === level.id && !x.hidden) all.push(...x.points);
    }
    const across = all.map(p => dot(sub(p, a), side)), left = Math.max(...across) + 2, right = Math.min(...across) - 2, high = groundHeight(doc, a);
    const corner = (p: Pt, by: number, z: number): {at: Pt; z: number} => ({at: add(p, mul(side, by)), z});
    return [corner(a, left, high), corner(a, right, high), corner(b, right, high - fall), corner(b, left, high - fall)];
}

/** Beside the house an area belongs to the house and lies as the ground does at the wall; elsewhere as it does below its middle. */
const AT_HOUSE = 0.5;
export function seatOf(doc: HomeDoc, polygon: readonly Pt[]): number {
    const g = groundAt(doc), level = groundLevel(doc);
    if (!g || !level) return doc.site.groundElevation;
    const rings = levelRooms(doc, level.id).exteriors, beside = polygon.flatMap((a, i) => {
        const b = polygon[(i + 1) % polygon.length]!, n = Math.max(1, Math.ceil(dist(a, b) / 0.5));
        return Array.from({length: n}, (_, k) => lerp(a, b, k / n)).filter(p => rings.some(r => r.some((c, j) => nearestOnSegment(p, c, r[(j + 1) % r.length]!).d < AT_HOUSE)));
    });
    return beside.length ? beside.reduce((s, p) => s + g.before(p), 0) / beside.length : g.before(centroid(polygon));
}
/** A new area takes the height of the ground where it was drawn; a path is long and narrow and goes along with the slope. */
export function seatZone(d: HomeDoc, id: Id): void {
    const z = d.zones[id], doc = plain(d);
    if (!z || z.levelId !== groundLevel(doc)?.id || !hasTerrain(doc)) return;
    const box = z.polygon.reduce((m, p, i) => m + dist(p, z.polygon[(i + 1) % z.polygon.length]!), 0), wide = (2 * area(z.polygon)) / Math.max(1e-6, box);
    if (!z.lie && z.kind === 'paving' && !z.slope && wide < 1.3 && box / 2 > 4 * wide) z.lie = 'follow';
    if (liesLevel(z)) lift(z, seatOf(doc, z.polygon) - doc.site.groundElevation);
}
const lift = (z: Zone, by: number): void => { z.height = r4(z.height + by); if (z.slope) z.slope.high = r4(z.slope.high + by); };
/** Level, or as the ground goes. It stays as far over the ground as it was. */
export function setLie(d: HomeDoc, id: Id, lie: 'level' | 'follow'): void {
    const z = d.zones[id], doc = plain(d);
    if (!z || liesLevel(z) === (lie === 'level')) return;
    lift(z, (seatOf(doc, z.polygon) - doc.site.groundElevation) * (lie === 'level' ? 1 : -1));
    if (lie === 'follow') delete z.slope;
    z.lie = lie;
}
/** Rain runs off a terrace when it falls two centimetres a metre, and it should run away from the house. */
export const FALL = 0.02;
export function setFall(d: HomeDoc, id: Id, share: number): void {
    const z = d.zones[id], doc = plain(d);
    if (!z || isWater(z)) return;
    // on a slope it stays as high as it was where it meets the house; on flat ground its far end stays, or it would sink into the lawn
    const hilly = hasTerrain(doc), high = z.slope?.high ?? z.height, low = z.height;
    if (share < 1e-4) { delete z.slope; if (hilly) { z.height = high; z.lie = 'level'; } else delete z.lie; return; }
    z.lie = 'level';
    z.slope = {rotation: z.slope?.rotation ?? likelySlope(doc, z.levelId, z.polygon), high};
    const by = r4(share * slopeFrame(z as Zone & {slope: NonNullable<Zone['slope']>}).length);
    if (hilly) z.height = r4(high - by);
    else z.slope.high = r4(low + by);
}

export const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
/** Store reconciler: what stands outside stays on the ground when that gets another height, and what stands on a garden table goes along. */
export function followGround(draft: HomeDoc, before: HomeDoc): void {
    const same = (['spots', 'landlines', 'walls', 'levels', 'zones'] as const).every(k => plain(draft[k] as object) === before[k]) && draft.site.groundElevation === before.site.groundElevation;
    if (same) return;
    // what follows from the walls alone is asked only where there are heights
    const any = (d: HomeDoc): boolean => { for (const k of ['spots', 'landlines'] as const) for (const _ in d[k]) return true; return false; };
    if (!any(before) && !any(draft)) return;
    const first = plain(draft);
    for (const z of Object.values(before.zones)) {
        const x = first.zones[z.id];
        // what somebody typed just now stays, and what changes its outline keeps its height
        if (!x || !liesLevel(x) || !liesLevel(z) || x.levelId !== groundLevel(first)?.id || x.height !== z.height || x.slope?.high !== z.slope?.high || x.polygon.length !== z.polygon.length) continue;
        const by = sub(x.polygon[0]!, z.polygon[0]!);
        if (x.polygon.some((p, i) => dist(sub(p, by), z.polygon[i]!) > 1e-3)) continue;
        const up = seatOf(first, x.polygon) - first.site.groundElevation - seatOf(before, z.polygon) + before.site.groundElevation;
        if (Math.abs(up) > 5e-5) lift(draft.zones[z.id]!, up);
    }
    const doc = plain(draft);
    const was = groundAt(before), now = groundAt(doc);
    if (was === now && doc.zones === before.zones) return;
    const moved: {id: Id; by: number; top: number; corners: Pt[]}[] = [], rest: Id[] = [], houses = new Map(before.levels.map(l => [l.id, standsOnGround(before, l.id) ? levelRooms(before, l.id).exteriors : null]));
    for (const i of Object.values(before.items)) {
        const rings = houses.get(i.levelId), x = doc.items[i.id];
        if (!rings || !x || x.x !== i.x || x.y !== i.y || x.elevation !== i.elevation || x.levelId !== i.levelId || inHouse(i, rings)) continue;
        const stood = standingHeight(before, i.levelId, i), sunk = sunkBy(itemType(i.type));
        if (Math.abs(i.elevation + sunk - stood) > 0.03) { if (i.elevation > stood) rest.push(i.id); continue; }
        const by = standingHeight(doc, i.levelId, i) - stood;
        if (Math.abs(by) < 5e-5) continue;
        draft.items[i.id]!.elevation = r4(i.elevation + by);
        moved.push({id: i.id, by, top: i.elevation + i.h, corners: itemCorners(i)});
    }
    for (const id of rest) {
        const i = before.items[id]!, on = moved.find(m => i.elevation <= m.top + 0.02 && pointInPolygon(i, m.corners));
        if (on) draft.items[id]!.elevation = r4(i.elevation + on.by);
    }
}

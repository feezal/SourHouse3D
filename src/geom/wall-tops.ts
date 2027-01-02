// How high a wall goes: which ones go up to the roof, and what they find there where a dormer stands on them.
import type {HomeDoc, Id, Level, Pt, Wall} from '../model/types.ts';
import {dormerPlaces} from './dormer-windows.ts';
import {hangs} from './hanging.ts';
import {overRoof} from './roofline.ts';
import {floorsOver, levelRooms, type Stretch} from './rooms.ts';
import {DORMER_WALL, UNDER_FLOOR, coverUnderFronts, planeAt, roofBodies, roofCover, type RoofCover, type UnderFront} from './roof.ts';
import {levelGraph, pointAlong, wallAxis} from './walls.ts';
import {add, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, r4, sub} from './vec.ts';

const PLACES = [0.1, 0.3, 0.5, 0.7, 0.9];

/**
 * The walls of a storey that go up to the roof whatever their height: those that stand between inside and outside, and those of a room that is
 * open to the roof. `open`: is the room of this index (in `levelRooms`) such a one?
 *
 * "No room on this side" is not yet outside: a slit behind a thin facing is none, and a room somebody has not closed yet is outdoors to the
 * graph of the walls only. So whatever has the floor of another storey over both its sides ends under that floor, or it would stand in the attic.
 */
export function wallsToRoof(doc: HomeDoc, level: Level, open: (room: number) => boolean): Set<Id> {
    const {stretches} = levelRooms(doc, level.id), out = new Set<Id>(), graph = levelGraph(doc, level.id);
    let floors: Pt[][] | null = null;
    for (const o of graph.outlines.values()) {
        if (o.wall.ownHeight) continue;
        const wall = o.wall, up = hangs(wall), list: readonly Stretch[] = stretches.get(wall.id) ?? [{u0: 0, u1: o.length, left: -1, right: -1, outside: true}];
        // what hangs over a roof looks out over it, whatever lies below on the floor
        const over = up && (overRoof(doc, wall, 'left') || overRoof(doc, wall, 'right'));
        const goes = list.some(s => {
            if (!(s.outside || over || (up && (s.left < 0 || s.right < 0)) || (s.left >= 0 && open(s.left)) || (s.right >= 0 && open(s.right)))) return false;
            floors ??= floorsOver(doc, level.id).flatMap(f => f.outlines);
            if (!floors.length) return true;
            const off = wall.thickness / 2 + 0.05;
            return [1, -1].some(side => PLACES.filter(t => {
                const q = pointAlong(o.axis, s.u0 + (s.u1 - s.u0) * t), p = add(q.p, mul(leftOf(q.d), side * off));
                return floors!.some(f => pointInPolygon(p, f));
            }).length <= PLACES.length / 2);
        });
        if (goes) out.add(wall.id);
    }
    return out;
}

/** Where a wall that keeps its height whatever roof is there stands out of the tiles the most, and by how much; null when it does not. */
export function outOfRoof(doc: HomeDoc, wall: Wall): {by: number; at: Pt} | null {
    const level = doc.levels.find(l => l.id === wall.levelId);
    if (!level || wall.hidden || wall.toRoof !== false) return null;
    const cover = roofCover(doc, level.id), axis = wallAxis(wall), chord = norm(sub(wall.b, wall.a)), L = dist(wall.a, wall.b), h = wall.height ?? level.height, k = ((wall.heightB ?? h) - h) / (L || 1);
    let best: {by: number; at: Pt} | null = null;
    for (let i = 1; i < axis.length; i++) for (const side of [1, -1]) {
        const off = mul(leftOf(norm(sub(axis[i]!, axis[i - 1]!))), side * (wall.thickness / 2 - 1e-3)), p = add(axis[i - 1]!, off), q = add(axis[i]!, off);
        for (const {t0, t1, cell} of cover.profile(p, q)) for (const t of [t0, t1]) {
            const x = lerp(p, q, t), tiles = planeAt(cell.plane, x) + doc.roofs[cell.roofId]!.thickness * Math.hypot(1, cell.plane.a, cell.plane.b);
            const by = level.elevation + h + k * dot(sub(x, wall.a), chord) - tiles;
            if (by > 0.005 && (!best || by > best.by + 1e-6)) best = {by, at: x};
        }
    }
    return best;
}

/** Where a wall ends under a dormer: a level top at `z` (absolute), which is seen from the room on that side of the wall. */
export interface Ledge {
    z: number;
    side: 'left' | 'right';
    /** what stands beside it is the higher part of the wall: the lines where it begins, and the way into it */
    ends: {p: Pt; q: Pt; into: Pt}[];
}
/**
 * The roof as one wall meets it. It is the storey's cover, but not where a dormer's front stands in or on the wall: there the wall is the parapet.
 * It goes as high as the slope would let it, and not over the sill of a window; the front and the cheeks close the room above it.
 * A wall that stands wholly behind the front is one of the dormer's room and goes up to its roof.
 */
export function wallCover(doc: HomeDoc, wall: Wall): {cover: RoofCover; ledges: Ledge[]} {
    const level = doc.levels.find(l => l.id === wall.levelId)!, ledges: Ledge[] = [], fronts: UnderFront[] = [], dir = norm(sub(wall.b, wall.a));
    if (!wall.sagitta) for (const {dormer, frame: fr, level: own, step} of roofBodies(doc)) {
        if (!dormer || !fr || own.elevation > level.elevation + 1e-6 || Math.abs(dot(dir, fr.d)) < 0.98) continue;
        const along = [wall.a, wall.b].map(p => dot(sub(p, fr.f0), fr.d)), deep = [wall.a, wall.b].map(p => dot(sub(p, fr.f0), fr.n));
        const u0 = Math.max(DORMER_WALL, Math.min(...along)), u1 = Math.min(dormer.width - DORMER_WALL, Math.max(...along));
        const outer = Math.min(...deep) - wall.thickness / 2, inner = Math.max(...deep) + wall.thickness / 2;
        if (u1 - u0 < 0.01 || outer > DORMER_WALL - 1e-3 || inner < DORMER_WALL + 1e-3) continue;
        const at = (u: number, x: number): Pt => add(fr.f0, add(mul(fr.d, u), mul(fr.n, x)));
        const slope = planeAt(fr.plane, at(0, inner)), sill = step ? step.floor - UNDER_FLOOR : Math.min(...dormerPlaces(doc, dormer.id).map(w => w.hole?.z0 ?? Infinity)), z = r4(Math.min(slope, sill));
        fronts.push({dormerId: dormer.id, z});
        ledges.push({
            z, side: dot(leftOf(dir), fr.n) > 0 ? 'left' : 'right',
            ends: sill < slope - 1e-3 ? [DORMER_WALL, dormer.width - DORMER_WALL].filter(u => u >= u0 - 1e-6 && u <= u1 + 1e-6).map(u => ({p: at(u, DORMER_WALL), q: at(u, inner), into: mul(fr.d, u > dormer.width / 2 ? 1 : -1)})) : [],
        });
    }
    return {cover: fronts.length ? coverUnderFronts(doc, level.id, fronts) : roofCover(doc, level.id), ledges};
}

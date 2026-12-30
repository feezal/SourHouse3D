// Where a roof lies beside a wall: the line a hanging wall ends in, and which of its sides look out over that roof.
import type {HomeDoc, Pt, Wall} from '../model/types.ts';
import {footAt, footOf} from './hanging.ts';
import {wallAxis} from './walls.ts';
import {planeAt, roofCover, type CoverCell, type Plane} from './roof.ts';
import {inRegion} from './clip.ts';
import {add, dist, dot, leftOf, lerp, mul, nearestOnSegment, norm, r4, sub} from './vec.ts';

/** A roof whose footprint ends this close to a wall's face adjoins it. */
const NEAR = 0.05;
/** A lower edge this close to the roof's underside is meant to follow it. */
const SAME = 0.02;
const PLACES = Array.from({length: 11}, (_, i) => (i + 0.5) / 11);

/** From the point p into the cell, or to its nearest edge. */
function away(p: Pt, c: CoverCell): number {
    if (inRegion(p, c.polygon, c.holes)) return 0;
    return Math.min(...c.polygon.map((a, i) => nearestOnSegment(p, a, c.polygon[(i + 1) % c.polygon.length]!).d));
}

export interface RoofLine {
    /** the roof's underside over the wall's axis, at a and at b, above the level's floor; below the floor where the roof begins lower */
    a: number;
    b: number;
    plane: Plane;
    /** how far the roof's footprint stays away from the wall's nearer face; 0 where it reaches it or goes in under it */
    gap: number;
}
/**
 * The underside of the roof a straight wall stands under or beside, also when the footprint ends at the wall's face; null when there is none
 * along at least half of it. Of several the lowest: that is the one under which one walks through.
 */
export function roofLineAt(doc: HomeDoc, wall: Wall): RoofLine | null {
    const level = doc.levels.find(l => l.id === wall.levelId);
    if (!level || wall.sagitta || dist(wall.a, wall.b) < 1e-6) return null;
    let best: RoofLine | null = null;
    for (const c of roofCover(doc, level.id).cells) {
        const near = PLACES.map(t => away(lerp(wall.a, wall.b, t), c) - wall.thickness / 2).filter(d => d <= NEAR);
        if (near.length < PLACES.length / 2) continue;
        const [a, b] = [wall.a, wall.b].map(p => planeAt(c.plane, p) - level.elevation) as [number, number];
        if (!best || a + b < best.a + best.b) best = {a, b, plane: c.plane, gap: Math.max(0, ...near)};
    }
    return best;
}

/** How high the wall reaches at a and b without a roof over it. */
const topsOf = (doc: HomeDoc, w: Wall): [number, number] => {
    const h = w.height ?? doc.levels.find(l => l.id === w.levelId)?.height ?? 0;
    return [h, w.heightB ?? h];
};
/** The lower edge that follows the roof beside the wall, to 0.1 mm, as `base` and `baseB`; null where nothing of the wall would be left over it. */
export function baseOnRoof(doc: HomeDoc, wall: Wall): [number, number] | null {
    const line = roofLineAt(doc, wall), level = doc.levels.find(l => l.id === wall.levelId);
    if (!line || !level) return null;
    const cover = wall.toRoof === false ? null : roofCover(doc, level.id), [ha, hb] = topsOf(doc, wall);
    const left = PLACES.some(t => {
        const roof = cover?.at(lerp(wall.a, wall.b, t)), top = Math.min(ha + (hb - ha) * t, roof === null || roof === undefined ? Infinity : roof - level.elevation);
        return top - (line.a + (line.b - line.a) * t) > 0.05;
    });
    return left ? [r4(Math.max(0, line.a)), r4(Math.max(0, line.b))] : null;
}

/**
 * Does this side of a hanging wall look out over the roof beside it? On the floor there is a room on both sides, but what is left of the
 * wall begins at the roof, and on the roof's side that is outdoors.
 */
export function overRoof(doc: HomeDoc, wall: Wall, side: 'left' | 'right'): boolean {
    const level = doc.levels.find(l => l.id === wall.levelId), axis = wallAxis(wall), m = axis.length - 1;
    if (!level) return false;
    const cover = roofCover(doc, level.id), off = (side === 'left' ? 1 : -1) * (wall.thickness / 2 + NEAR);
    const over = PLACES.filter(t => {
        const i = Math.min(m - 1, Math.floor(t * m)), a = axis[i]!, b = axis[i + 1]!, p = lerp(a, b, t * m - i);
        const z = cover.at(add(p, mul(leftOf(norm(sub(b, a))), off)));
        return z !== null && z - level.elevation <= footAt(wall, dot(sub(p, wall.a), norm(sub(wall.b, wall.a))) / dist(wall.a, wall.b)) + NEAR;
    });
    return over.length > PLACES.length / 2;
}

/** How wide the slit is between the face of a hanging wall and the roof it ends at, as they were drawn; 0: none, or the wall does not end at a roof. */
export function slitAtRoof(doc: HomeDoc, wall: Wall): number {
    const line = roofLineAt(doc, wall), [a, b] = footOf(wall);
    return line && line.gap > 1e-5 && Math.abs(line.a - a) < SAME && Math.abs(line.b - b) < SAME ? line.gap : 0;
}

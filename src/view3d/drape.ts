// What a tool draws on the plan lies in the 3D view on the ground outside, over its edges and hollows: on the level of the floor it would float
// above a slope or vanish in it.
import {levelRooms} from '../geom/rooms.ts';
import {groundAt, groundLevel, type Ground} from '../geom/terrain.ts';
import {add, lerp, mul, pointInPolygon} from '../geom/vec.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import type {OverlayShape} from '../tools/types.ts';

export interface Drape { ground: Ground; floor: number; inside(p: Pt): boolean }
/** For the storey that stands on a ground with heights. */
export function drapeOf(doc: HomeDoc, levelId: Id): Drape | null {
    const level = groundLevel(doc), ground = level?.id === levelId ? groundAt(doc) : null;
    return ground && {ground, floor: level!.elevation, inside: p => levelRooms(doc, levelId).exteriors.some(e => pointInPolygon(p, e))};
}

/** Shapes that say themselves how high they are stay there. */
export function drape(shapes: readonly OverlayShape[], d: Drape): OverlayShape[] {
    const high = (p: Pt): number => (d.inside(p) ? 0 : d.ground.height(p) - d.floor);
    return shapes.map((s): OverlayShape => {
        if (s.elevation !== undefined) return s;
        if (s.type === 'line' || s.type === 'area') {
            if (s.heights) return s;
            const points: Pt[] = [], ring = s.type === 'area' || s.closed === true, n = s.points.length;
            s.points.forEach((p, i) => {
                const q = s.points[(i + 1) % n]!;
                if (i + 1 === n && !ring) return void points.push(p);
                for (const {t} of d.ground.along(p, q)) if (t < 1) points.push(lerp(p, q, t));
            });
            return {...s, points, heights: points.map(high)};
        }
        if (s.type === 'dimension') return s.elevationB !== undefined ? s : {...s, elevation: high(add(mul(s.a, 0.5), mul(s.b, 0.5)))};
        return 'p' in s ? {...s, elevation: high(s.p)} : s;
    });
}

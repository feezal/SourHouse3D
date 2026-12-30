// What stands on wheels leans with the ramp it stands on.
import type {HomeDoc, Item} from '../model/types.ts';
import {norm3, type V3} from './mesh.ts';
import {slopeAt} from './outside.ts';
import {heightOn} from './slope.ts';
import {dot, rotate} from './vec.ts';

/** How much the floor under a car rises to its right and to its front (its own axes); null: it stands level, or not on the ramp. */
export function leanOf(doc: HomeDoc, item: Item): {x: number; z: number} | null {
    const at = slopeAt(doc, item.levelId, item);
    if (!at || Math.abs(heightOn(at.plane, item) - item.elevation) > 0.05) return null;
    const up = {x: at.plane.a, y: at.plane.b}, x = dot(up, rotate({x: 1, y: 0}, item.rotation)) * (item.mirrored ? -1 : 1), z = dot(up, rotate({x: 0, y: 1}, item.rotation));
    return Math.hypot(x, z) > 1e-4 ? {x, z} : null;
}
/** Local coordinates of what stands level → of what leans. Its nose keeps its direction on the plan. */
export function leaning(lean: {x: number; z: number} | null): (p: V3) => V3 {
    if (!lean) return p => p;
    const x = norm3([1, lean.x, 0]), y = norm3([-lean.x, 1, -lean.z]), z: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    return p => [0, 1, 2].map(k => x[k]! * p[0] + y[k]! * p[1] + z[k]! * p[2]) as V3;
}

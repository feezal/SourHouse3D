// Roofs that are none: with no surface of its own for a slope, a drive or a ramp is drawn as a flat roof that begins at the ground.
// Such a one is a piece of the garden. It covers nobody, so it is in nobody's way when one looks into a storey.
import {isDraft} from 'immer';
import type {HomeDoc, Id, Pt, Roof} from '../model/types.ts';
import {intersectConvex} from './clip.ts';
import {standingHeight} from './outside.ts';
import {convexPieces} from './roof.ts';
import {levelRooms} from './rooms.ts';
import {add, area, leftOf, lerp, mul, norm, pointInPolygon, sub} from './vec.ts';

/** Steeper than this (36 %) nobody walks or drives: it is a shelter that reaches down to the ground. The steepest garage drives have about 25 %. */
const STEEPEST = 20;
/** so high over the ground its low side may begin: a kerb or a few steps, but no eave one can stoop under */
const NEAR = 0.5;
/** m²: a corner of a room that a drive runs into by a hair */
const HAIR = 0.05;
/** how far in from its low side the ground is asked for: not beside it, where it may be another one */
const INWARDS = 0.2;

/**
 * The rule, all of it: a roof is a piece of the ground when all its slopes are at most 20° steep, it has no dormer, no roof window and no
 * mansard, no room enclosed by walls lies under it (on its own storey or the one below), and its low sides begin at most 0.5 m over what
 * one stands on there. So a carport and a porch (too high), a tent or an A-frame standing free (too steep) and an attic with its eaves
 * on the floor (rooms under it) stay roofs.
 */
export function groundRoofs(doc: HomeDoc): ReadonlySet<Id> {
    // a draft changes in place: what was found in it holds for the moment only
    if (isDraft(doc) || isDraft(doc.roofs)) return find(doc);
    const deps = [doc.levels, doc.walls, doc.rooms, doc.zones, doc.site, doc.dormers, doc.roofWindows], old = known.get(doc.roofs);
    if (old?.deps.every((d, i) => d === deps[i])) return old.ids;
    const ids = find(doc);
    known.set(doc.roofs, {deps, ids});
    return ids;
}
const known = new WeakMap<HomeDoc['roofs'], {deps: readonly unknown[]; ids: ReadonlySet<Id>}>();

function find(doc: HomeDoc): ReadonlySet<Id> {
    const carries = new Set([...Object.values(doc.dormers), ...Object.values(doc.roofWindows)].map(x => x.roofId));
    return new Set(Object.values(doc.roofs).filter(r => r.footprint.length >= 3 && !r.mansard && !carries.has(r.id)
        && r.edges.every(e => e.type === 'gable' || e.pitch <= STEEPEST) && !hasRooms(doc, r) && beginsBelow(doc, r)).map(r => r.id));
}

function hasRooms(doc: HomeDoc, r: Roof): boolean {
    const level = doc.levels.find(l => l.id === r.levelId);
    if (!level) return true;
    const below = doc.levels.filter(l => l.elevation < level.elevation).toSorted((a, b) => b.elevation - a.elevation)[0];
    const own = convexPieces(r.footprint);
    return [level, ...(below ? [below] : [])].some(l => levelRooms(doc, l.id).rooms.some(room => {
        let shared = 0;
        for (const p of convexPieces(room.polygon)) for (const q of own) shared += area(intersectConvex(p, q) ?? []);
        return shared > HAIR;
    }));
}

function beginsBelow(doc: HomeDoc, r: Roof): boolean {
    const sides = r.footprint.map((a, i) => ({a, b: r.footprint[(i + 1) % r.footprint.length]!, edge: r.edges[i]})), low = sides.filter(s => s.edge?.type !== 'gable');
    return (low.length ? low : sides).every(({a, b}) => {
        const mid = lerp(a, b, 0.5), n = leftOf(norm(sub(b, a)));
        const inside = [1, -1].map((k): Pt => add(mid, mul(n, k * INWARDS))).find(p => pointInPolygon(p, r.footprint)) ?? mid;
        return r.eave <= standingHeight(doc, r.levelId, inside) + NEAR;
    });
}

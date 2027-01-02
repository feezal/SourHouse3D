// What is under the pointer. Small things win over large ones, a direct hit over a near one.
import {wallThickness} from '../geom/garden-walls.ts';
import {area, cross, dist, lerp, nearestOnSegment, pointInPolygon, sub} from '../geom/vec.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {isLineShown, isShown} from '../catalog/fixed.ts';
import type {TechCategory} from '../catalog/tech.ts';
import {itemType} from '../catalog/index.ts';
import {pictureCorners} from '../model/commands/index.ts';
import {dormerWindows, onLevel, windowRef} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, Pt} from '../model/types.ts';
import {dimensionLine} from './dimensions.ts';
import {itemRect, openingRect, outlinesOf} from './geometry.ts';
import {nearestOnPlan} from '../geom/lines.ts';
import {groundLevel} from '../geom/terrain.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {roofLinesOn} from '../geom/roof-lines.ts';
import {dormerRect, quietRoofs, roofWindowRect, windowRect} from './roofplan.ts';
import {isOverhead} from './symbols.ts';

export interface PickOptions {
    /** metres around the pointer that still count as a hit */
    tolerance: number;
    furniture: boolean;
    /** the categories of building services whose devices, and whose pipes and cables, are not there to be taken */
    hiddenTech?: readonly TechCategory[];
    hiddenLines?: readonly TechCategory[];
    roof: boolean;
    /** the heights of the ground are drawn */
    terrain?: boolean;
    /** the roofs whose inner lines are drawn although they stand back otherwise */
    roofsInHand?: 'all' | ReadonlySet<Id>;
    /** kept when it lies under the pointer too, so that a drag takes what is selected */
    selection: readonly EntityRef[];
    /** pieces and lines that can be taken although they are switched off: the selected ones, when nothing else is said */
    held?: ReadonlySet<Id>;
}

const edgeDistance = (p: Pt, poly: readonly Pt[], closed = true): {d: number; edge: number} => {
    let d = Infinity, edge = 0;
    for (let i = 0; i < poly.length - (closed ? 0 : 1); i++) {
        const q = nearestOnSegment(p, poly[i]!, poly[(i + 1) % poly.length]!).d;
        if (q < d) { d = q; edge = i; }
    }
    return {d, edge};
};
/** 0 inside, else the distance to the outline */
const away = (p: Pt, poly: readonly Pt[]): number => (pointInPolygon(p, poly) ? 0 : edgeDistance(p, poly).d);

export const pick = (doc: HomeDoc, levelId: Id, p: Pt, o: PickOptions): EntityRef | null => find(doc, levelId, p, o, false)[0] ?? null;

/** Everything there, in the order in which it is taken; what is selected gets no preference. */
export function pickAll(doc: HomeDoc, levelId: Id, p: Pt, o: PickOptions): EntityRef[] {
    const seen = new Set<Id>();
    return find(doc, levelId, p, {...o, selection: [], held: o.held ?? new Set(o.selection.map(s => s.id))}, true).filter(r => !seen.has(r.id) && seen.add(r.id));
}

/** `all`: goes on after the first hit. */
function find(doc: HomeDoc, levelId: Id, p: Pt, o: PickOptions, all: boolean): EntityRef[] {
    const out: EntityRef[] = [];
    const direct: {ref: EntityRef; size: number}[] = [], near: {ref: EntityRef; d: number}[] = [];
    const test = (ref: EntityRef, poly: readonly Pt[], size: number, tolerance = o.tolerance): void => {
        const d = away(p, poly);
        if (d === 0) direct.push({ref, size});
        else if (d <= tolerance) near.push({ref, d});
    };
    for (const x of onLevel(doc.dimensions, levelId)) {
        const l = dimensionLine(x), q = nearestOnSegment(p, l.a, l.b);
        if (q.d <= o.tolerance) direct.push({ref: {kind: 'dimension', id: x.id}, size: 0});
    }
    const outlines = outlinesOf(doc, levelId);
    for (const x of Object.values(doc.openings)) {
        const w = outlines.get(x.wallId);
        // partitions are thin: a door is taken a little beside them too
        if (w && !x.hidden) test({kind: 'opening', id: x.id}, openingRect(w.wall, x), 0.01);
    }
    if (o.roof) for (const x of Object.values(doc.roofWindows)) {
        const rect = roofWindowRect(doc, x, levelId);
        if (rect && !doc.roofs[x.roofId]!.hidden) test({kind: 'roofWindow', id: x.id}, rect, 0.02);
    }
    if (o.roof) for (const r of onLevel(doc.roofs, levelId)) {
        if (r.hidden) continue;
        for (const x of Object.values(doc.dormers)) if (x.roofId === r.id && !x.hidden) {
            const rect = dormerRect(doc, x) ?? [], ref: EntityRef = {kind: 'dormer', id: x.id};
            // its windows are drawn, and taken, while it is in hand (tools/select.ts)
            if (o.selection.some(s => s.id === x.id || (s.kind === 'dormerWindow' && s.id.startsWith(`${x.id}:`)))) {
                for (const w of dormerWindows(x)) test(windowRef(x.id, w), windowRect(doc, windowRef(x.id, w).id, levelId) ?? [], 0.01, o.tolerance / 2);
            }
            if (edgeDistance(p, rect).d <= o.tolerance) direct.push({ref, size: 0.03});
            // its area counts too: before the room below it, after everything that stands there — unless it is selected
            else if (pointInPolygon(p, rect)) {
                if (o.selection.some(s => s.kind === 'dormer' && s.id === x.id)) direct.push({ref, size: Infinity});
                else near.push({ref, d: o.tolerance});
            }
        }
    }
    // a line of the roof is thin and lies over everything: whoever is on it means it
    const ground = groundRoofs(doc), quiet = o.roof ? quietRoofs(doc, levelId, o.roofsInHand) : null;
    if (o.roof) for (const l of roofLinesOn(doc, levelId)) {
        const r = doc.roofs[l.roofId];
        // what is not drawn is not there to be taken
        if (ground.has(l.roofId) || quiet?.has(l.roofId) && l.kind !== 'eave' && l.kind !== 'verge') continue;
        if (r && !r.hidden && nearestOnSegment(p, l.a, l.b).d <= o.tolerance) direct.push({ref: {kind: 'roof', id: r.id, part: `edge:${edgeDistance(p, r.footprint).edge}`}, size: 0.04});
    }
    const inside = onLevel(doc.rooms, levelId).filter(r => r.auto && pointInPolygon(p, r.polygon));
    const held = o.held ?? new Set(o.selection.map(s => s.id));
    for (const i of onLevel(doc.items, levelId)) {
        if (!isShown(i, o.furniture, held, o.hiddenTech)) continue;
        // the crown of a tree in the garden reaches over the house: who points into a room means the room
        if (inside.length && itemType(i.type)?.category === 'plants' && !inside.some(r => pointInPolygon(i, r.polygon)) && !o.selection.some(s => s.id === i.id)) continue;
        // what hangs overhead is taken after what stands below it
        // and what is deactivated after what is there
        test({kind: 'item', id: i.id}, itemRect(i), 0.1 + i.w * i.d + (isOverhead(i) ? 50 : 0) + (i.hidden ? 40 : 0), o.tolerance / 2);
    }
    for (const [id, w] of outlines) {
        const at = lerp(w.wall.a, w.wall.b, 0.5);
        const part = w.axis.length > 2 ? undefined : cross(sub(w.wall.b, w.wall.a), sub(p, at)) < 0 ? 'left' : 'right';
        test({kind: 'wall', id, ...(part ? {part} : {})}, w.polygon, 0.05);
    }
    for (const s of onLevel(doc.stairs, levelId)) if (!s.hidden) test({kind: 'stair', id: s.id}, stairLayoutOf(doc, s).outline, 100, o.tolerance / 2);
    for (const b of onLevel(doc.barriers, levelId)) {
        const e = edgeDistance(p, b.points, b.closed ?? false);
        if (e.d <= Math.max(o.tolerance, b.kind === 'wall' ? wallThickness(b) / 2 : 0)) direct.push({ref: {kind: 'barrier', id: b.id}, size: b.hidden ? 0.09 : 0.08});
    }
    if (o.terrain && groundLevel(doc)?.id === levelId) {
        for (const s of Object.values(doc.spots)) { const d = dist(s.at, p); if (d <= o.tolerance * 1.5) direct.push({ref: {kind: 'spot', id: s.id}, size: 0.03}); }
        for (const l of Object.values(doc.landlines)) if (edgeDistance(p, l.points, l.closed ?? false).d <= o.tolerance) direct.push({ref: {kind: 'landline', id: l.id}, size: 0.07});
    }
    for (const l of onLevel(doc.lines, levelId)) {
        if (!isLineShown(l, o.hiddenLines, held)) continue;
        const {d} = nearestOnPlan(l, p);
        // where it ends in something small, that lies on top and is what one means: a tap, a socket, a valve box
        const end = [l.from?.item, l.to?.item].map(id => (id === undefined ? undefined : doc.items[id])).find(i => i && i.w * i.d < 0.4 && direct.some(h => h.ref.kind === 'item' && h.ref.id === i.id) && pointInPolygon(p, itemRect(i)));
        if (end && d <= o.tolerance) { direct.push({ref: {kind: 'line', id: l.id}, size: 0.11 + end.w * end.d + (l.hidden ? 1 : 0)}); continue; }
        // it runs in a wall as thin as a finger is wide: right on it the line is meant, a little beside it the wall
        if (d <= Math.max(l.diameter / 2, o.tolerance / 2)) direct.push({ref: {kind: 'line', id: l.id}, size: l.hidden ? 0.09 : 0.035});
        else if (d <= o.tolerance) direct.push({ref: {kind: 'line', id: l.id}, size: l.hidden ? 0.09 : 0.07});
    }

    if (direct.length) {
        // a dormer in hand lets go of its windows, which lie in it
        const inFront = direct.some(h => h.ref.kind === 'dormerWindow');
        const kept = direct.find(h => o.selection.some(s => s.kind === h.ref.kind && s.id === h.ref.id) && !(inFront && h.ref.kind === 'dormer'));
        if (!all) return [(kept ?? direct.reduce((a, b) => (b.size < a.size ? b : a))).ref];
        out.push(...direct.toSorted((a, b) => a.size - b.size).map(h => h.ref));
    }
    if (near.length) {
        if (!all) return [near.reduce((a, b) => (b.d < a.d ? b : a)).ref];
        out.push(...near.toSorted((a, b) => a.d - b.d).map(h => h.ref));
    }

    if (o.roof) for (const r of onLevel(doc.roofs, levelId)) {
        if (ground.has(r.id)) continue;
        const e = edgeDistance(p, r.footprint);
        if (!r.hidden && (e.d <= o.tolerance || (e.d <= r.overhang && !pointInPolygon(p, r.footprint)))) {
            out.push({kind: 'roof', id: r.id, part: `edge:${e.edge}`});
            if (!all) return out;
        }
    }
    const rooms = onLevel(doc.rooms, levelId).filter(r => !r.hidden && pointInPolygon(p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(p, h)));
    out.push(...rooms.toSorted((a, b) => area(a.polygon) - area(b.polygon)).map(r => ({kind: 'room' as const, id: r.id, part: 'floor'})));
    if (!all && out.length) return out;
    // a drive lies over the areas it was heaped up from
    out.push(...onLevel(doc.roofs, levelId).filter(r => ground.has(r.id) && !r.hidden && pointInPolygon(p, r.footprint)).toReversed().map(r => ({kind: 'roof' as const, id: r.id})));
    if (!all && out.length) return out;
    // later in the document = on top
    out.push(...onLevel(doc.zones, levelId).filter(z => pointInPolygon(p, z.polygon)).toReversed().map(z => ({kind: 'zone' as const, id: z.id})));
    if (!all && out.length) return out;
    out.push(...onLevel(doc.underlays, levelId).filter(u => !u.locked && !u.hidden && pointInPolygon(p, pictureCorners(u))).toReversed().map(u => ({kind: 'underlay' as const, id: u.id})));
    return out;
}

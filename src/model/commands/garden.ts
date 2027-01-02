// Walls and steps of a garden as they are set up. Afterwards nothing ties them to a terrace: they stand where they stand, and the ground follows.
import {besideLine, WALLS, wallStyle} from '../../geom/garden-walls.ts';
import {surfaceAt} from '../../geom/garden-steps.ts';
import {groundAt, groundLevel} from '../../geom/terrain.ts';
import {inHouse, ZONE_DEFAULTS} from '../../geom/outside.ts';
import {EDGINGS, RAISED} from '../../geom/garden-looks.ts';
import {liesLevel} from '../../geom/zone-rings.ts';
import {levelRooms} from '../../geom/rooms.ts';
import {add, cross, dist, leftOf, lerp, mul, nearestOnSegment, norm, r4, roundPt, signedArea, sub} from '../../geom/vec.ts';
import {putShape, settle} from '../../geom/shape.ts';
import type {Barrier, EdgingStyle, Finish, HomeDoc, Id, Pt, ShapeNode, Stair, Zone, ZoneKind} from '../types.ts';
import {newId} from '../doc.ts';
import {plain, seatZone} from './terrain.ts';


/** a hold-up of less than this is none */
const LEAST = 0.1;
const NEAR_HOUSE = 0.5;

/** The edges of a level area beside which the ground lies higher or lower, as lines for walls that stand just outside it. */
export function edgesToHold(doc: HomeDoc, id: Id, half: number): {points: Pt[]; closed: boolean}[] {
    const level = groundLevel(doc), f = groundAt(doc)?.pads.get(id), zone = doc.zones[id];
    const ring = f ? [...f.pad.ring] : zone && zone.levelId === level?.id && Math.abs(zone.height) > LEAST ? [...zone.polygon] : [], rings = level ? levelRooms(doc, level.id).exteriors : [];
    if (signedArea(ring) < 0) ring.reverse();
    const n = ring.length, held = ring.map((a, i) => {
        const b = ring[(i + 1) % n]!, m = lerp(a, b, 0.5);
        if (rings.some(r => r.some((c, j) => nearestOnSegment(m, c, r[(j + 1) % r.length]!).d < NEAR_HOUSE)) || inHouse(m, rings)) return false;
        return !f || f.banks.flat().filter(x => { const q = nearestOnSegment(x.edge, a, b); return Math.abs(x.fall) > LEAST && q.d < 0.01 && q.t > 0.02 && q.t < 0.98; }).length > 0;
    });
    if (!n || !held.some(Boolean)) return [];
    if (held.every(Boolean)) return [{points: besideLine(ring, true, half).map(roundPt), closed: true}];
    const out: {points: Pt[]; closed: boolean}[] = [];
    for (let i = 0; i < n; i++) if (held[i] && !held[(i + n - 1) % n]) {
        const pts = [ring[i]!];
        for (let k = i; held[k % n]; k++) pts.push(ring[(k + 1) % n]!);
        const line = besideLine(pts, false, half);
        // from the house on, without a gap
        for (const end of [0, line.length - 1]) {
            const p = line[end]!, u = norm(sub(p, line[end ? end - 1 : 1]!)), hit = rings.flatMap(r => r.map((c, j): number => { const e = sub(r[(j + 1) % r.length]!, c), by = cross(u, e), s = sub(c, p); const t = cross(s, e) / by, w = cross(s, u) / by; return Math.abs(by) > 1e-9 && t > -0.01 && t < NEAR_HOUSE + 0.1 && w >= 0 && w <= 1 ? t : Infinity; }));
            const t = Math.min(Infinity, ...hit);
            if (t < Infinity) line[end] = add(p, mul(u, t));
        }
        out.push({points: line.map(roundPt), closed: false});
    }
    return out;
}
export type WallLook = Pick<Barrier, 'style'> & Partial<Pick<Barrier, 'height' | 'cap' | 'thickness' | 'finish'>>;
/** so much a wall stands over the terrace it holds */
const OVER = 0.03;
export function holdEdges(d: HomeDoc, id: Id, look: WallLook = {style: 'dry'}, ids: readonly Id[] = []): Id[] {
    const doc = plain(d), level = groundLevel(doc), style = wallStyle(look), half = (look.thickness ?? WALLS[style].thickness) / 2;
    if (!level) return [];
    return edgesToHold(doc, id, half).map(({points, closed}, i) => {
        const at = ids[i] ?? newId('barrier');
        d.barriers[at] = {id: at, levelId: level.id, kind: 'wall', ...look, height: look.height ?? OVER, points, ...(closed ? {closed: true} : {}), elevation: r4(doc.site.groundElevation - level.elevation)};
        return at;
    });
}
/** A wall drawn along the edge of a level area is to stand before it, not half on its slabs. */
export function beforeEdge(doc: HomeDoc, levelId: Id, points: readonly Pt[], closed: boolean, half: number): Pt[] {
    for (const z of Object.values(doc.zones)) {
        if (z.levelId !== levelId || z.hidden || z.polygon.length < 3) continue;
        const ring = z.polygon, line = closed ? [...points, points[0]!] : points, on = (p: Pt): boolean => ring.some((a, i) => nearestOnSegment(p, a, ring[(i + 1) % ring.length]!).d < 0.02);
        if (line.length < 2 || !line.every((p, i) => on(p) && (!i || on(lerp(p, line[i - 1]!, 0.5))))) continue;
        // out of the area: to the side on which its middle is not
        const a = line[0]!, b = line[1]!, k = ring.findIndex((c, i) => { const e = ring[(i + 1) % ring.length]!; return nearestOnSegment(lerp(a, b, 0.5), c, e).d < 0.02 && Math.abs(cross(norm(sub(e, c)), norm(sub(b, a)))) < 0.05; });
        if (k < 0) continue;
        const e = sub(ring[(k + 1) % ring.length]!, ring[k]!), same = e.x * (b.x - a.x) + e.y * (b.y - a.y) > 0, out = signedArea(ring) > 0 === same ? 1 : -1;
        return besideLine(points, closed, out * half).map(roundPt);
    }
    return points.map(p => ({...p}));
}

export interface StepsLook { garden: NonNullable<Stair['garden']>; width: number; treads: Finish; steps?: number; cheeks?: true }
/** Steps from one place to another; where it is lower they begin. */
export function gardenSteps(doc: HomeDoc, levelId: Id, id: Id, a: Pt, b: Pt, look: StepsLook): Stair {
    const u = norm(sub(b, a)), level = groundLevel(doc)?.id === levelId, g = level ? groundAt(doc) : null, at = (p: Pt): number => surfaceAt(doc, levelId, p, g ? q => g.undug(q) : null);
    const down = at(add(b, mul(u, 0.15))) < at(add(a, mul(u, -0.15))) - 1e-3, [p, q] = down ? [b, a] : [a, b], v = sub(q, p);
    return {
        id, levelId, x: r4(p.x), y: r4(p.y), rotation: Math.round(((Math.atan2(v.x, -v.y) * 180) / Math.PI + 360) % 360 * 1e4) / 1e4, preset: 'straight', segments: [{type: 'flight', length: r4(dist(p, q))}], width: look.width, style: 'solid', railing: 'none',
        treads: structuredClone(look.treads), garden: look.garden, cutsFloor: false, ...(look.steps ? {steps: look.steps} : {}), ...(look.cheeks ? {cheeks: true as const} : {}),
    };
}

/** Store reconciler: whatever moved, turned or stretched the points of a curved area or fence, its corners and bends go along. */
export function settleShapes(draft: HomeDoc): void {
    for (const all of [draft.zones, draft.barriers]) for (const e of Object.values(all)) if (e.shape) settle(e);
}

/** 'none': nothing round it; 'plain': one smooth strip, as areas had it before there were kinds. */
export type Edging = EdgingStyle | 'plain' | 'none';
export const edgingOf = (z: Zone): Edging => z.edging ?? (z.border ? 'plain' : 'none');
/** Another kind comes with its own width, height and material; what it is the border of stays as it is. */
export function setEdging(z: Zone, to: Edging): void {
    if (to === edgingOf(z)) return;
    delete z.edging;
    if (to === 'none' && !z.raised) { delete z.border; return; }
    if (to === 'plain' || to === 'none') { z.border = structuredClone(z.raised ? {width: 0.08, height: 0.05, finish: {material: 'concrete'}} : ZONE_DEFAULTS[z.kind].border ?? {width: 0.06, height: 0.02, finish: {material: 'paving-concrete'}}); return; }
    const style: EdgingStyle = to, look = EDGINGS[style], tall = RAISED[style];
    z.edging = style;
    z.border = structuredClone(z.raised ? {width: tall.width, height: 0.04, finish: tall.finish ?? look.finish} : look);
}
/** how high a raised bed is that nobody gave a height: one can sit on its edge, and work in it from a chair */
const RAISED_HEIGHT = 0.45;
export function setRaised(d: HomeDoc, id: Id, on: boolean): void {
    const z = d.zones[id];
    if (!z || on === (z.raised === true)) return;
    const usual = ZONE_DEFAULTS[z.kind], kind = z.edging;
    // over the ground as it is there: an area that goes along with a slope has its height from that
    const follows = !liesLevel(z);
    delete z.edging;
    delete z.slope;
    delete z.lie;
    if (on) { z.raised = true; z.height = RAISED_HEIGHT; setEdging(z, kind ?? 'boards'); }
    else { delete z.raised; z.height = usual.height; if (usual.border) z.border = structuredClone(usual.border); else delete z.border; }
    if (follows || on) seatZone(d, id);
}
/** What a path starts with. */
export const PATH = {width: 1.2, radius: 1.5, step: 0.63, slab: 0.4} as const;
export interface PathLook { kind: ZoneKind; width: number; radius: number; stepping?: {size: number; step: number; round?: true}; ends?: 'round'; stream?: boolean }
/** The outer door next to a place: where a path to it ends, and how wide it opens there. */
export function doorAt(doc: HomeDoc, levelId: Id, p: Pt): {p: Pt; width: number} | null {
    const rings = levelRooms(doc, levelId).exteriors;
    let best: {p: Pt; width: number; d: number} | null = null;
    for (const o of Object.values(doc.openings)) {
        const w = doc.walls[o.wallId];
        if (!w || w.levelId !== levelId || w.sagitta || o.hidden || o.sill > 0.05 || o.kind === 'window' && o.height < 1.8) continue;
        const u = norm(sub(w.b, w.a)), at = add(w.a, mul(u, o.pos)), n = leftOf(u), off = w.thickness / 2 + 0.1, out = [1, -1].find(k => !inHouse(add(at, mul(n, k * off)), rings));
        if (!out) continue;
        const face = add(at, mul(n, out * w.thickness / 2)), d = dist(face, p);
        // a door to a room inside has the house on both sides; here the path ends within the wall, so that it meets it also at an angle
        if (d < o.width / 2 + 0.3 && (!best || d < best.d)) best = {p: roundPt(at), width: r4(o.width + 0.4), d};
    }
    return best && {p: best.p, width: best.width};
}
/** A path along a line, with round bends, wider where it ends at a door. */
export function layPath(d: HomeDoc, levelId: Id, id: Id, points: readonly Pt[], look: PathLook, name?: string): void {
    const doc = plain(d), from = doorAt(doc, levelId, points[0]!), to = doorAt(doc, levelId, points.at(-1)!), last = points.length - 1, at = ZONE_DEFAULTS[look.kind];
    const nodes = points.map((p, i): ShapeNode => ({...(i === 0 && from ? from.p : i === last && to ? to.p : p), ...(i && i < last && look.radius > 0 ? {radius: look.radius} : {})}));
    const z: Zone = {id, levelId, kind: look.kind, polygon: [], ...structuredClone(at), ...(name ? {name} : {}), ...(look.stepping ? {stepping: {...look.stepping}, height: 0.015} : {})};
    if (look.stepping) delete z.border;
    // water on the ground as it goes, between boulders
    if (look.stream) { z.stream = true; z.height = 0.02; setEdging(z, 'stones'); }
    const wide = (door: typeof from): number | undefined => (door && !look.stepping && door.width > look.width ? door.width : undefined);
    putShape(z, {kind: 'path', nodes, width: look.width, ...(look.ends ? {ends: look.ends} : {}), ...(wide(from) ? {start: wide(from)!} : {}), ...(wide(to) ? {end: wide(to)!} : {})});
    d.zones[id] = z;
    seatZone(d, id);
}
/** Ready-made outlines from the rectangle that was drawn: round (an oval of two half circles), or an angle whose arms are as wide as its shorter side is long by 0.4. */
export function formed(corners: readonly Pt[], form: 'round' | 'angle'): ShapeNode[] {
    const [a, b, c, d] = corners as [Pt, Pt, Pt, Pt], w = dist(a, b), h = dist(b, c), arm = 0.4 * Math.min(w, h), u = norm(sub(b, a)), v = norm(sub(d, a));
    if (form === 'round') return corners.map(p => ({...p, radius: Math.min(w, h) / 2}));
    return [a, b, add(b, mul(v, arm)), add(add(a, mul(u, arm)), mul(v, arm)), add(d, mul(u, arm)), d];
}

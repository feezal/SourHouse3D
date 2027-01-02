// Terraces: a drawn room that lies on a flat roof, or that is the floor of a cut in a slope. How high it lies, which outline it has and
// along which edges one could fall follows from the roof, the walls beside it and the stairs that arrive. Pure.
import type {Barrier, Guard, HomeDoc, Id, Level, Pt, Roof, Room} from '../model/types.ts';
import {type Region, segmentInRegion} from './clip.ts';
import {groundRoofs} from './ground-roofs.ts';
import {BARRIER_DEFAULTS, outlineRings} from './outside.ts';
import {region} from './region.ts';
import {doorSteps} from './door-steps.ts';
import {DORMER_WALL, dormerBody, inFront, planeAt, roofFaces, solveRoof} from './roof.ts';
import {levelRooms} from './rooms.ts';
import {stairLayoutOf} from './stairs.ts';
import {add, area, cross, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, r4, signedArea, sub} from './vec.ts';

/** the least a floor on a roof takes: slabs or boards on low pedestals */
export const LEAST_BUILD = 0.02;
const USUAL_BUILD = 0.05, MOST_BUILD = 0.4;
export const GUARD_HEIGHT = 1;
export const PARAPET = 0.175;

/** Is the roof level all over: may one put a floor on it? */
export const isFlatRoof = (r: Roof): boolean => {
    const {faces} = solveRoof(r, 0);
    return faces.length > 0 && faces.every(f => f.m === 0);
};
/** The upper side of a flat roof, absolute. */
export const roofTop = (r: Roof, level: Level): number => level.elevation + r.eave + Math.max(0, r.thickness);

/** The storey one steps out of onto a height: the nearest floor above the one the roof covers. */
export function storeyBeside(doc: HomeDoc, roof: Roof, z: number): Level | null {
    const own = doc.levels.find(l => l.id === roof.levelId);
    return own ? doc.levels.filter(l => l.elevation > own.elevation + 1).toSorted((a, b) => Math.abs(a.elevation - z) - Math.abs(b.elevation - z))[0] ?? null : null;
}

export interface Deck {
    /** what one walks on, absolute */
    z: number;
    /** what it lies on: the roof's upper side, the storey's floor in a cut */
    low: number;
    /** as built; `found`: nobody typed it */
    buildUp: number;
    found: boolean;
}
/** How high a terrace on a flat roof lies; null when that is gone or slopes. */
export function deckOnRoof(doc: HomeDoc, room: Room): Deck | null {
    const t = room.terrace, level = t && doc.levels.find(l => l.id === room.levelId), roof = doc.roofs[t?.roofId ?? ''], own = roof && doc.levels.find(l => l.id === roof.levelId);
    if (!t || !level || !roof || !own || !isFlatRoof(roof)) return null;
    const low = roofTop(roof, own), want = level.elevation - low;
    const buildUp = t.buildUp ?? (want >= LEAST_BUILD - 1e-6 && want <= MOST_BUILD ? want : USUAL_BUILD);
    return {z: low + buildUp, low, buildUp, found: t.buildUp === undefined};
}
/** How high any terrace lies; null for every other room, and when what it lay on is gone. */
export function deckOf(doc: HomeDoc, room: Room): Deck | null {
    const t = room.terrace;
    if (!t?.dormerId) return t ? deckOnRoof(doc, room) : null;
    const step = doorSteps(doc).get(t.dormerId);
    return step ? {z: step.floor + (t.buildUp ?? 0), low: step.floor, buildUp: t.buildUp ?? 0, found: t.buildUp === undefined} : null;
}
/** The floor of any room, absolute: that of its storey, or the surface of a terrace. */
export const floorOf = (doc: HomeDoc, room: Room): number => deckOf(doc, room)?.z ?? doc.levels.find(l => l.id === room.levelId)?.elevation ?? 0;
/** The terrace at a place of a storey, and how much higher than the storey's floor it lies. */
export function terraceAt(doc: HomeDoc, levelId: Id, p: Pt): {room: Room; up: number} | null {
    for (const id in doc.rooms) {
        const r = doc.rooms[id]!;
        if (!r.terrace || r.levelId !== levelId || r.hidden || !pointInPolygon(p, r.polygon) || r.holes?.some(h => pointInPolygon(p, h))) continue;
        const d = deckOf(doc, r), e = doc.levels.find(l => l.id === levelId)?.elevation;
        if (d && e !== undefined) return {room: r, up: r4(d.z - e)};
    }
    return null;
}

/** The outlines of the storeys whose walls stand beside a surface at this height. */
export function housesBeside(doc: HomeDoc, z: number): Pt[][] {
    return doc.levels.filter(l => !l.hidden && l.elevation < z + 0.9 && l.elevation + l.height > z + 0.5).flatMap(l => levelRooms(doc, l.id).exteriors);
}
/** The part of a flat roof one can walk on: its footprint without the house beside it. Null: nothing is left. */
export function roofOutline(doc: HomeDoc, roof: Roof, z: number): {polygon: Pt[]; holes: Pt[][]} | null {
    return without([roof.footprint], housesBeside(doc, z));
}
/** A drawn outline as far as the roof goes. */
export function onRoof(doc: HomeDoc, roof: Roof, z: number, polygon: readonly Pt[]): {polygon: Pt[]; holes: Pt[][]} | null {
    return without([roof.footprint, polygon], housesBeside(doc, z));
}
/** Everything a flat roof is next to on the plan: with what it shares an edge, and where. The edge runs so that the flat one is to its right. */
export function besideFlat(doc: HomeDoc, flat: Roof): {roof: Roof; a: Pt; b: Pt}[] {
    const ring = signedArea(flat.footprint) > 0 ? flat.footprint : flat.footprint.toReversed(), out: {roof: Roof; a: Pt; b: Pt}[] = [];
    for (const roof of Object.values(doc.roofs)) {
        if (roof.id === flat.id || roof.hidden || isFlatRoof(roof)) continue;
        ring.forEach((a, i) => {
            const b = ring[(i + 1) % ring.length]!, l = dist(a, b), d = norm(sub(b, a));
            if (l < 0.05) return;
            roof.footprint.forEach((p, k) => {
                const q = roof.footprint[(k + 1) % roof.footprint.length]!;
                if (Math.abs(cross(d, sub(p, a))) > 0.02 || Math.abs(cross(d, sub(q, a))) > 0.02) return;
                const u0 = Math.max(0, Math.min(dot(sub(p, a), d), dot(sub(q, a), d))), u1 = Math.min(l, Math.max(dot(sub(p, a), d), dot(sub(q, a), d)));
                const mid = add(add(a, mul(d, (u0 + u1) / 2)), mul(leftOf(d), 0.05));
                if (u1 - u0 > 0.05 && pointInPolygon(mid, roof.footprint)) out.push({roof, a: add(a, mul(d, u0)), b: add(a, mul(d, u1))});
            });
        });
    }
    return out;
}
/** What is left of a footprint beside a terrace, out of the house. Null: it cannot be roofed by itself, the terrace lies in the middle. */
export function restOf(doc: HomeDoc, whole: readonly Pt[], polygon: readonly Pt[], z: number): {part: Pt[]; rest: Pt[][]} | null {
    const rings = (keep: (i: boolean[]) => boolean, minus: readonly (readonly Pt[])[]): Pt[][] => outlineRings(region([[whole], [polygon], ...minus.map(m => [m])], keep)).map(r => r.map(p => ({x: r4(p.x), y: r4(p.y)})));
    const houses = housesBeside(doc, z), part = rings(i => i[0]! && i[1]!, []), all = rings(i => i[0]! && !i[1] && !i.slice(2).some(Boolean), houses), rest = all.filter(r => area(r) > 0.15 && (4 * area(r)) / lengthOf(r) > 0.12);
    const turn = part[0] ? signedArea(part[0]) : 1;
    if (part.length !== 1 || rest.some(r => signedArea(r) * turn < 0)) return null;
    return {part: part[0]!, rest};
}
const lengthOf = (r: readonly Pt[]): number => r.reduce((s, p, i) => s + dist(p, r[(i + 1) % r.length]!), 0);
/** One outline around several that lie side by side; null when they do not. */
export function joined(rings: readonly (readonly Pt[])[]): Pt[] | null {
    const out = outlineRings(region(rings.map(r => [r]), i => i.some(Boolean)));
    return out.length === 1 ? out[0]!.map(p => ({x: r4(p.x), y: r4(p.y)})) : null;
}
function without(all: readonly (readonly Pt[])[], minus: readonly (readonly Pt[])[]): {polygon: Pt[]; holes: Pt[][]} | null {
    const n = all.length, t = region([...all, ...minus].map(r => [r]), i => i.slice(0, n).every(Boolean) && !i.slice(n).some(Boolean));
    const rings = outlineRings(t).map(r => r.map(p => ({x: r4(p.x), y: r4(p.y)}))).filter(r => area(r) > 0.05).toSorted((a, b) => area(b) - area(a)), [polygon, ...rest] = rings;
    if (!polygon || area(polygon) < 0.3) return null;
    return {polygon, holes: rest.filter(r => signedArea(r) * signedArea(polygon) < 0 && pointInPolygon(r[0]!, polygon))};
}

/** A line along which one could fall, in the order of the outline; `closed`: all around. */
export interface Edge { points: Pt[]; closed: boolean }
/** so far beyond an edge one asks what is there */
const BEYOND = 0.12;

/** The edges of a terrace with nothing beside them: no wall, no roof that rises there, no other terrace, and no stair that arrives. */
export function freeEdges(doc: HomeDoc, room: Room, z: number): Edge[] {
    const ring = signedArea(room.polygon) > 0 ? room.polygon : room.polygon.toReversed(), n = ring.length;
    const houses: Region[] = housesBeside(doc, z).map(outer => ({outer, holes: []}));
    for (const r of Object.values(doc.rooms)) {
        if (r.id === room.id || r.auto || r.hidden || r.levelId !== room.levelId) continue;
        if (Math.abs(floorOf(doc, r) - z) < 0.3) houses.push({outer: r.polygon, holes: r.holes ?? []});
    }
    const ground = groundRoofs(doc), slopes = Object.values(doc.roofs).filter(r => r.id !== room.terrace?.roofId && !r.hidden && !ground.has(r.id));
    // a slope beside it that is as high as the railing would be needs none
    const high = z + guardHeight(room.terrace?.guard) - 0.1;
    const rises = (p: Pt): boolean => slopes.some(r => {
        const e = doc.levels.find(l => l.id === r.levelId)?.elevation ?? 0, f = pointInPolygon(p, r.footprint) && roofFaces(r, e).find(q => pointInPolygon(p, q.polygon));
        return f && planeAt(f.plane, p) + r.thickness > high;
    });
    // under an eave as low as this nobody gets through, and the railing would stand in the gutter: it ends before it
    const eaves = slopes.flatMap(r => {
        const e = doc.levels.find(l => l.id === r.levelId)?.elevation ?? 0, lowest = e + r.eave - 2;
        return lowest > z + 3 || e + r.eave < z - 0.5 ? [] : [{r, faces: solveRoof(r, e, 'under').faces}];
    });
    const eaveAt = (p: Pt): boolean => eaves.some(({r, faces}) => faces.some(f => {
        const u = planeAt(f.plane, p);
        return u < high + 0.15 && u + r.thickness > z + 0.2 && f.pieces.some(q => pointInPolygon(p, q));
    }));
    const arrivals = stairsAt(doc, z), runs: Edge[] = [];
    let open: Pt[] | null = null;
    const end = (): void => { if (open && open.length > 1) runs.push({points: open, closed: false}); open = null; };
    for (let i = 0; i < n; i++) {
        const a = ring[i]!, b = ring[(i + 1) % n]!, l = dist(a, b);
        if (l < 1e-4) continue;
        const d = norm(sub(b, a)), out = mul(leftOf(d), BEYOND), p = add(a, out), q = add(b, out);
        const taken = houses.flatMap(h => segmentInRegion(p, q, h.outer, h.holes));
        if (slopes.length) {
            const steps = Math.max(1, Math.ceil(l / 0.1));
            for (let k = 0; k < steps; k++) if (rises(add(lerp(a, b, (k + 0.5) / steps), out))) taken.push([k / steps, (k + 1) / steps]);
            if (eaves.length) for (let k = 0; k < steps; k++) if (eaveAt(add(lerp(a, b, (k + 0.5) / steps), mul(out, -1)))) taken.push([Math.max(0, k / steps - 0.15 / l), Math.min(1, (k + 1) / steps + 0.15 / l)]);
        }
        for (const s of arrivals) {
            const near = s.filter(c => Math.abs(cross(d, sub(c, a))) < 0.4), at = near.map(c => dot(sub(c, a), d) / l);
            if (near.length > 1 && Math.max(...at) - Math.min(...at) > 0.3 / l) taken.push([Math.max(0, Math.min(...at)), Math.min(1, Math.max(...at))]);
        }
        let from = 0;
        for (const [t0, t1] of [...taken.filter(([u, v]) => v > u).toSorted((u, v) => u[0] - v[0]), [1, 1] as [number, number]]) {
            // less than a hand's width is the thickness of something, no gap one falls through
            if ((t0 - from) * l > 0.1) {
                if (from > 0 || !open) { end(); open = [lerp(a, b, from)]; }
                open!.push(lerp(a, b, t0));
                if (t0 < 1) end();
            } else if (t0 > from || t0 < 1) end();
            from = Math.max(from, t1);
        }
        if (from >= 1 && taken.some(([, v]) => v >= 1)) end();
    }
    const first = runs[0], start = ring[0]!;
    if (open) {
        const line: Pt[] = open;
        if (!runs.length && dist(line.at(-1)!, line[0]!) < 1e-6) return [{points: line.slice(0, -1), closed: true}];
        // round the corner where the outline begins
        if (first && dist(first.points[0]!, start) < 1e-6) first.points = [...line.slice(0, -1), ...first.points];
        else runs.push({points: line, closed: false});
    }
    return runs;
}
/**
 * Where the guard of a terrace stands, and on what. In a cut that is the wall towards the eave, which ends at the tiles: `foot`; only what is
 * missing above it is made up for.
 */
export function guardLine(doc: HomeDoc, room: Room, z: number): {free: Edge[]; foot: number; onWall: boolean} {
    const body = room.terrace?.dormerId ? dormerBody(doc, room.terrace.dormerId) : undefined, fr = body?.frame;
    if (!room.terrace?.dormerId) return {free: freeEdges(doc, room, z), foot: z, onWall: false};
    if (!body || !fr?.cut) return {free: [], foot: z, onWall: true};
    const x0 = fr.cut.x0 - fr.cut.x1, line = inFront(fr, 0, body.dormer!.width, x0, x0 + 1), p = line[0]!, foot = planeAt(fr.plane, p) + body.owner.thickness * Math.hypot(1, fr.m);
    // the terrace lies to the right of the line
    const points = signedArea(line) > 0 ? [line[0]!, line[1]!] : [line[1]!, line[0]!];
    return {free: z + guardHeight(room.terrace.guard) - foot > 0.08 ? [{points, closed: false}] : [], foot, onWall: true};
}
/** The last steps of the stairs that arrive at a height. */
function stairsAt(doc: HomeDoc, z: number): Pt[][] {
    return Object.values(doc.stairs).flatMap(s => {
        const level = s.hidden ? undefined : doc.levels.find(l => l.id === s.levelId), layout = level && stairLayoutOf(doc, s), last = layout?.steps.at(-1);
        return level && layout && last && Math.abs(level.elevation + layout.rise - z) < 0.3 ? [last.polygon] : [];
    });
}

export const guardHeight = (g: Guard | undefined): number => g?.height ?? GUARD_HEIGHT;
/** how far the posts of a railing stand in from the edge: behind the upstand */
const RAIL_IN = 0.11;

/** The line moved into the terrace by d, its corners mitred; its ends stay beside where they were. The outline runs clockwise, so that is to the right. */
export function inwards({points, closed}: Edge, d: number): Pt[] {
    const n = points.length;
    return points.map((p, i) => {
        const before = i || closed ? norm(sub(p, points[(i + n - 1) % n]!)) : null, after = i + 1 < n || closed ? norm(sub(points[(i + 1) % n]!, p)) : null;
        const a = mul(leftOf(before ?? after!), -1), b = mul(leftOf(after ?? before!), -1);
        return add(p, mul(add(a, b), d / Math.max(0.35, 1 + dot(a, b))));
    });
}
/** The railings and panes of a terrace as what they would be in the garden; none for a parapet. On the wall of a cut they stand in its middle. */
export function railsOf(room: Room, {free, foot, onWall}: ReturnType<typeof guardLine>, z: number): Barrier[] {
    const g = room.terrace?.guard ?? {kind: 'railing' as const};
    if (g.kind === 'none' || g.kind === 'parapet') return [];
    const {finish, style} = BARRIER_DEFAULTS[g.kind], h = guardHeight(g);
    return free.map(e => ({
        id: room.id, levelId: room.levelId, kind: g.kind as 'railing' | 'glass', points: inwards(e, onWall ? -DORMER_WALL / 2 : RAIL_IN), closed: e.closed, height: onWall ? z + h - foot : h, elevation: 0,
        finish: g.finish ?? finish, style: g.style ?? style,
    }));
}

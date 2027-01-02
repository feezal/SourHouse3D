// Whether what covers the house does its work: does a roof lie on its walls, does a wall stand through it, is a slope missing, do two
// pieces side by side line up, which rooms have nothing over them. Only what one sees when looking at the house, and quiet where a roof
// is meant to be free: a carport, a porch on posts, a canopy, the low wall of a loggia. Pure; asked by the panel and by the assistant.
import type {HomeDoc, Id, Item, Level, Pt, Roof, Wall} from '../model/types.ts';
import {DEFAULTS} from '../model/doc.ts';
import {inRegion} from './clip.ts';
import {groundRoofs} from './ground-roofs.ts';
import {planeAt, roofCover, solveRoof, type Plane} from './roof.ts';
import {drawnRooms, floorsOver, isIndoors, levelRooms, type FloorOver} from './rooms.ts';
import {outOfRoof, wallsToRoof} from './wall-tops.ts';
import {levelGraph, pointAlong} from './walls.ts';
import {add, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, r4, rotate, signedArea, sub} from './vec.ts';

/** less than this nobody sees, and it may come from rounding */
const SEEN = 0.01;
/** A roof this far above a wall has nothing to do with it: the wall is a parapet, a balustrade, or the roof stands on posts. */
const MEANT = 0.6;
/** The same for a wall that was given a height of its own: it is low on purpose more often. */
const MEANT_OWN = 0.3;
/** Two roofs side by side are pieces of one when their slopes are no further apart than this where they meet. */
const APART = 0.6;
const PLACES = [0.04, 0.2, 0.35, 0.5, 0.65, 0.8, 0.96];

/** What a wall finds of one roof over it. */
export interface Rest {
    wallId: Id;
    /** the air between the top of the wall and the roof where it is least, and where it is most; 0: it touches */
    gap: number;
    most: number;
    /** so far the wall reaches out of the tiles */
    out: number;
    /** the top of the wall above the floor of its storey, at the place of `gap` */
    top: number;
    at: Pt;
    /** the wall has a height of its own; else it is one of a storey below the roof's, which ends under its own ceiling */
    own: boolean;
}

interface Seen { levels: HomeDoc['levels']; walls: HomeDoc['walls']; rooms: HomeDoc['rooms']; dormers: HomeDoc['dormers']; rests: Map<Id, Rest[]> }
const seen = new WeakMap<HomeDoc['roofs'], Seen>();

const topOf = (w: Wall, level: Level, p: Pt): number => {
    const h = w.height ?? level.height, L = dist(w.a, w.b) || 1;
    return h + ((w.heightB ?? h) - h) * Math.min(1, Math.max(0, dot(sub(p, w.a), norm(sub(w.b, w.a))) / L));
};

/** For each roof the walls under it that do not simply go up to it: those of a storey below without a floor between, and those with a height of their own. */
export function roofRests(doc: HomeDoc): Map<Id, Rest[]> {
    const old = seen.get(doc.roofs);
    if (old && old.levels === doc.levels && old.walls === doc.walls && old.rooms === doc.rooms && old.dormers === doc.dormers) return old.rests;
    const rests = new Map<Id, Rest[]>(), ground = groundRoofs(doc);
    const roofs = Object.values(doc.roofs).filter(r => !r.hidden && !ground.has(r.id) && r.footprint.length >= 3);
    for (const roof of roofs) rests.set(roof.id, []);
    for (const level of roofs.length ? doc.levels : []) {
        const {stretches, exteriors} = levelRooms(doc, level.id), cover = roofCover(doc, level.id);
        // where nothing is over a storey its ceiling has a slab, up to the floor of the next one: the roof may lie on that
        const next = doc.levels.find(l => l.elevation > level.elevation + 1e-6), lid = next?.elevation ?? level.elevation + level.height + DEFAULTS.slab;
        const terraces = next ? drawnRooms(doc, next.id) : [], slabAt = (p: Pt) => exteriors.some(o => pointInPolygon(p, o)) && !terraces.some(o => pointInPolygon(p, o));
        let floors: FloorOver[] | null = null, goes: Set<Id> | null = null;
        for (const {wall, axis, length} of levelGraph(doc, level.id).outlines.values()) {
            if (wall.hidden) continue;
            const list = (stretches.get(wall.id) ?? [{u0: 0, u1: length, left: -1, right: -1}]).filter(s => s.left < 0 || s.right < 0);
            const own = wall.ownHeight === true || wall.toRoof === false, found = new Map<Id, Rest & {places: number}>();
            for (const s of list) for (const t of PLACES) {
                const q = pointAlong(axis, s.u0 + (s.u1 - s.u0) * t), off = mul(leftOf(q.d), wall.thickness / 2 - 0.002), faces = [add(q.p, off), sub(q.p, off)];
                const top = level.elevation + topOf(wall, level, q.p), full = top > level.elevation + level.height - SEEN && faces.some(slabAt);
                for (const roof of roofs) {
                    const on = doc.levels.find(l => l.id === roof.levelId)!, above = on.elevation > level.elevation + 1e-6;
                    // on its own storey a wall without a height of its own goes up to the roof by itself
                    if (!above && !own) continue;
                    const z = above && full ? Math.max(lid, top) : top;
                    // the cover of a storey leaves out what lies below its floor; here that is what reaches too low
                    const under = faces.flatMap(p => above ? solveRoof(roof, on.elevation, 'faces').faces.filter(f => f.pieces.some(x => inRegion(p, x, []))).map(f => ({z: planeAt(f.plane, p), plane: f.plane}))
                        : cover.cells.filter(c => c.roofId === roof.id && !c.dormerId && inRegion(p, c.polygon, c.holes)).map(c => ({z: planeAt(c.plane, p), plane: c.plane})));
                    if (!under.length) continue;
                    if (above) {
                        // another roof or a floor ends the wall before this one
                        if (faces.some(p => cover.at(p) !== null)) continue;
                        floors ??= floorsOver(doc, level.id).filter(f => doc.levels.find(l => l.id === f.levelId)!.elevation <= on.elevation + 1e-6);
                        goes ??= wallsToRoof(doc, level, () => false);
                        if (!goes.has(wall.id) && !own) continue;
                        if (faces.some(p => floors!.some(f => f.outlines.some(o => pointInPolygon(p, o))))) continue;
                    }
                    const low = under.reduce((a, b) => (b.z < a.z ? b : a)), gap = low.z - z;
                    const tiles = low.z + roof.thickness * Math.hypot(1, low.plane.a, low.plane.b), out = above ? Math.max(0, z - tiles) : 0;
                    const r = found.get(roof.id);
                    if (!r) found.set(roof.id, {wallId: wall.id, gap: Math.max(0, gap), most: Math.max(0, gap), out, top: z - level.elevation, at: q.p, own, places: 1});
                    else {
                        if (gap < r.gap) Object.assign(r, {gap: Math.max(0, gap), top: z - level.elevation, at: q.p});
                        r.most = Math.max(r.most, gap);
                        r.out = Math.max(r.out, out);
                        r.places++;
                    }
                }
            }
            // a wall that only runs in under it with one end is not one of those that carry it
            for (const [id, {places, ...r}] of found) if (places > (list.length * PLACES.length) / 2) rests.get(id)!.push(r);
        }
    }
    seen.set(doc.roofs, {levels: doc.levels, walls: doc.walls, rooms: doc.rooms, dormers: doc.dormers, rests});
    return rests;
}

/** What was carried by a wall (`roof wall`), to notice a roof that left it, however far it went. */
export type Carried = ReadonlySet<string>;
export const carriedIn = (doc: HomeDoc): Set<string> => new Set([...roofRests(doc)].flatMap(([id, rests]) => rests.filter(r => r.gap <= SEEN).map(r => `${id} ${r.wallId}`)));

/** The walls a roof floats above, the nearest first: those it was surely meant to lie on. */
export const floatsOver = (doc: HomeDoc, roofId: Id, carried?: Carried): Rest[] => (roofRests(doc).get(roofId) ?? [])
    .filter(r => r.most > SEEN && (r.gap < (r.own ? MEANT_OWN : MEANT) || carried?.has(`${roofId} ${r.wallId}`))).toSorted((a, b) => a.gap - b.gap);
/** The walls of a storey below that reach through its tiles. One that was told to go through the roof is no fault of the roof. */
export const comesThrough = (doc: HomeDoc, roofId: Id): Rest[] => (roofRests(doc).get(roofId) ?? []).filter(r => !r.own && r.out > SEEN);

/** Has a roof with slopes level pieces nobody asked for? */
export function fallsApart(roof: Roof): boolean {
    if (roof.flatTop !== undefined || roof.hidden || !roof.edges.some(e => e.type !== 'gable' && e.pitch > 1)) return false;
    return solveRoof(roof, 0, 'faces').faces.some(f => f.edge < 0);
}

/** One thing that is wrong. `key` is the same as long as it is the same fault, whatever its size. */
export type CoverFault = {key: string; size: number} & (
    | {kind: 'floats'; roofId: Id; rest: Rest}
    /** `roofId`: of a storey above the wall's, so that it neither cuts nor raises it */
    | {kind: 'through'; wallId: Id; by: number; at: Pt; roofId?: Id}
    | {kind: 'flat'; roofId: Id}
    | {kind: 'lid'; itemId: Id; wallId: Id; gap: number; top: number}
    | {kind: 'beside'; roofId: Id; otherId: Id; pitch?: [number, number]; step?: number}
    | {kind: 'open'; roomId: Id}
);

export function coverFaults(doc: HomeDoc, carried?: Carried): CoverFault[] {
    const out: CoverFault[] = [], through = new Map<Id, {by: number; at: Pt; roofId?: Id}>();
    for (const [roofId, rests] of roofRests(doc)) {
        for (const rest of floatsOver(doc, roofId, carried)) out.push({key: `floats ${roofId} ${rest.wallId}`, size: rest.most, kind: 'floats', roofId, rest});
        for (const r of rests) if (r.out > SEEN) through.set(r.wallId, {by: r.out, at: r.at, roofId});
        if (fallsApart(doc.roofs[roofId]!)) out.push({key: `flat ${roofId}`, size: 1, kind: 'flat', roofId});
    }
    for (const w of Object.values(doc.walls)) {
        const o = outOfRoof(doc, w);
        if (o && o.by > SEEN) through.set(w.id, o);
    }
    for (const [wallId, o] of through) out.push({key: `through ${wallId}`, size: o.by, kind: 'through', wallId, ...o});
    for (const item of Object.values(doc.items)) {
        const l = lidOver(doc, item);
        if (l) out.push({key: `lid ${item.id} ${l.wallId}`, size: l.gap, kind: 'lid', itemId: item.id, ...l});
    }
    return [...out, ...besides(doc), ...openRooms(doc).map((roomId): CoverFault => ({key: `open ${roomId}`, size: 1, kind: 'open', roomId}))];
}

// A slab drawn as a block over the walls of a shaft or a bay: it is a cover when walls end closely under it on two sides.
function lidOver(doc: HomeDoc, item: Item): {wallId: Id; gap: number; top: number} | null {
    if (item.type !== 'block' || item.hidden || item.h > 0.5 || item.elevation < 1.5 || Math.min(item.w, item.d) < 0.3) return null;
    const level = doc.levels.find(l => l.id === item.levelId);
    if (!level) return null;
    const cover = roofCover(doc, level.id), near: {wallId: Id; gap: number; top: number}[] = [];
    for (const w of Object.values(doc.walls)) {
        if (w.levelId !== level.id || w.hidden || w.sagitta) continue;
        const places = PLACES.map(t => lerp(w.a, w.b, t)).filter(p => {
            const q = rotate(sub(p, item), -item.rotation);
            return Math.abs(q.x) <= item.w / 2 + 0.01 && Math.abs(q.y) <= item.d / 2 + 0.01;
        });
        // a wall that runs on far beyond it is not one of its supports
        if (places.length < PLACES.length / 2 || places.some(p => cover.at(p) !== null)) continue;
        const top = Math.max(...places.map(p => topOf(w, level, p)));
        near.push({wallId: w.id, gap: item.elevation - top, top});
    }
    if (near.length < 2 || near.some(x => x.gap <= SEEN)) return null;
    const best = near.reduce((a, b) => (b.gap < a.gap ? b : a));
    return best.gap < MEANT_OWN ? {...best, gap: r4(best.gap)} : null;
}

interface Side { a: Pt; b: Pt; n: Pt; pitch: number; slope: boolean; plane: Plane | undefined }
function sidesOf(doc: HomeDoc, roof: Roof): Side[] {
    const level = doc.levels.find(l => l.id === roof.levelId), faces = level ? solveRoof(roof, level.elevation, 'faces').faces : [], s = signedArea(roof.footprint) > 0 ? -1 : 1;
    return roof.footprint.map((a, i) => {
        const b = roof.footprint[(i + 1) % roof.footprint.length]!, e = roof.edges[i]!;
        return {a, b, n: mul(leftOf(norm(sub(b, a))), s), pitch: e.pitch, slope: e.type !== 'gable', plane: faces.find(f => f.edge === i)?.plane};
    });
}
/** Two roofs wall to wall whose slopes run the same way, and differ by so little that nobody can have meant it. */
function besides(doc: HomeDoc): CoverFault[] {
    const ground = groundRoofs(doc), all = Object.values(doc.roofs).filter(r => !r.hidden && !r.mansard && !ground.has(r.id) && r.footprint.length >= 3), out: CoverFault[] = [];
    if (all.length < 2) return out;
    const sides = all.map(r => sidesOf(doc, r));
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const at = touching(sides[i]!, sides[j]!);
        if (!at) continue;
        for (const p of sides[i]!) for (const q of sides[j]!) {
            if (!p.slope || !q.slope || !p.plane || !q.plane || dot(p.n, q.n) < 0.999) continue;
            const turn = Math.abs(p.pitch - q.pitch), step = Math.abs(planeAt(p.plane, at) - planeAt(q.plane, at)), key = `${turn > 0.05 ? 'pitch' : 'step'} ${all[i]!.id} ${all[j]!.id}`;
            // one of them a storey lower is another roof, not a piece of this one
            if (step > APART || out.some(f => f.key === key)) continue;
            if (turn > 0.05 && turn <= 5) out.push({key, size: turn, kind: 'beside', roofId: all[i]!.id, otherId: all[j]!.id, pitch: [p.pitch, q.pitch]});
            else if (turn <= 0.05 && step > SEEN && step <= 0.15) out.push({key, size: step, kind: 'beside', roofId: all[i]!.id, otherId: all[j]!.id, step});
        }
    }
    return out;
}
/** The middle of the line along which two outlines lie against each other. */
function touching(one: readonly Side[], two: readonly Side[]): Pt | null {
    for (const p of one) for (const q of two) {
        if (dot(p.n, q.n) > -0.999 || Math.abs(dot(sub(q.a, p.a), p.n)) > 0.05) continue;
        const u = norm(sub(p.b, p.a)), [x, y] = [dot(sub(q.a, p.a), u), dot(sub(q.b, p.a), u)], from = Math.max(0, Math.min(x, y)), to = Math.min(dist(p.a, p.b), Math.max(x, y));
        if (to - from > 0.5) return add(p.a, mul(u, (from + to) / 2));
    }
    return null;
}

/** The rooms of the house that have neither a roof nor another storey over most of them. */
function openRooms(doc: HomeDoc): Id[] {
    const roofs = Object.values(doc.roofs).filter(r => !r.hidden);
    return doc.levels.flatMap(level => {
        const rooms = Object.values(doc.rooms).filter(r => r.levelId === level.id && !r.hidden && r.polygon.length >= 3);
        if (!rooms.length) return [];
        const cover = roofCover(doc, level.id), floors = floorsOver(doc, level.id).flatMap(f => f.outlines);
        const over = roofs.filter(r => doc.levels.find(l => l.id === r.levelId)!.elevation > level.elevation).map(r => r.footprint);
        return rooms.filter(r => {
            const xs = r.polygon.map(p => p.x), ys = r.polygon.map(p => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
            let all = 0, open = 0;
            for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
                const p = {x: x0 + (w * (i + 0.5)) / 6, y: y0 + (h * (j + 0.5)) / 6};
                if (!pointInPolygon(p, r.polygon)) continue;
                all++;
                if (cover.at(p) === null && ![...floors, ...over].some(f => pointInPolygon(p, f))) open++;
            }
            return all > 0 && open > all / 2 && isIndoors(doc, r);
        }).map(r => r.id);
    });
}

/**
 * What is wrong after a change and was not before, or has become worse. `steps` are the documents after each step of the change; the answer says
 * which step brought it. What one step breaks and a later one mends is not mentioned, nor that a storey which went away covers nothing any more.
 */
export function newFaults(before: HomeDoc, steps: readonly HomeDoc[]): {fault: CoverFault; step: number}[] {
    const last = steps.at(-1);
    if (!last || !concerns(before, last)) return [];
    const was = carriedIn(before), held = new Set([...was].filter(k => { const id = k.slice(k.indexOf(' ') + 1); return before.walls[id] === last.walls[id]; }));
    const known = new Map<HomeDoc, Map<string, number>>(), sizes = (doc: HomeDoc) => {
        let m = known.get(doc);
        if (!m) known.set(doc, (m = new Map(coverFaults(doc, held).map(f => [f.key, f.size]))));
        return m;
    };
    const old = sizes(before);
    return coverFaults(last, held).filter(f => f.size > (old.get(f.key) ?? 0) + SEEN && (f.kind !== 'open' || (before.rooms[f.roomId] && before.levels.length === last.levels.length))).map(fault => {
        let step = steps.length - 1;
        while (step > 0 && (sizes(steps[step - 1]!).get(fault.key) ?? 0) >= fault.size - SEEN) step--;
        return {fault, step};
    });
}
/** Nothing of this can come of moving a chair. */
function concerns(a: HomeDoc, b: HomeDoc): boolean {
    if (a.roofs !== b.roofs || a.walls !== b.walls || a.levels !== b.levels || a.rooms !== b.rooms || a.dormers !== b.dormers) return true;
    return a.items !== b.items && Object.values(b.items).some(i => i.type === 'block' && i !== a.items[i.id]);
}

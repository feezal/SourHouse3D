// Rooms from walls: the faces of the planar graph the wall axes form, shrunk to the walls' faces.
import {current, isDraft} from 'immer';
import type {HomeDoc, Id, Level, Opening, Pt, Room, Wall} from '../model/types.ts';
import {DEFAULTS, isCellar, newId} from '../model/doc.ts';
import {t} from '../i18n/index.ts';
import './strings.ts';
import {add, leftOf, mul, pointInPolygon, roundPt, signedArea} from './vec.ts';
import {openPlaces, roofCover, type RoofCover} from './roof.ts';
import {region, trianglesArea, under} from './region.ts';
import {openingPlace, thresholdLine, wallArc} from './openings.ts';
import {graphOfLevel, hostOf, levelGraph, pointAlong, wallCycles, wallGraph, type Spoke, type WallCycle, type WallGraph} from './walls.ts';
import {hangs} from './hanging.ts';

export interface FoundRoom { polygon: Pt[]; holes: Pt[][] }

export interface Stretch { u0: number; u1: number; left: number; right: number; outside?: boolean }
export interface LevelRooms {
    /** inner outlines (clockwise on the plan), biggest first */
    rooms: FoundRoom[];
    /** the outside faces around each group of walls that encloses something: the footprint of a house body */
    exteriors: Pt[][];
    /** per wall: the index in `rooms` of the room its left and its right face look into, −1 where there is none */
    sides: Map<Id, {left: number; right: number}>;
    /**
     * per wall, piece by piece between its joints (from `u0` to `u1` along the axis): the room on each side, −1 for none.
     * A wall another house body docks to is inside along one part and outside along the rest. `outside`: one of its sides belongs to the outline
     * around the walls; without it a side that has no room looks into a gap between them.
     */
    stretches: Map<Id, Stretch[]>;
    /** per wall: does its left / right face belong to a house outline (`exteriors`)? */
    outer: Map<Id, {left: boolean; right: boolean}>;
}

/** Smaller closed areas than this (a gap between two thick walls) are no rooms. */
const MIN_AREA = 0.02;

/** Without points that lie on the line between their neighbours, starting at the smallest point: the same room gives the same polygon. */
function tidy(poly: Pt[]): Pt[] {
    // two joints may give the same corner, each from its side. Of such a pair each lies on the line to the other one, and both would go
    let pts = poly.map(roundPt).filter((p, i, all) => { const q = all[(i + all.length - 1) % all.length]!; return p.x !== q.x || p.y !== q.y; });
    for (let pass = 0; pass < 2; pass++) {
        const out: Pt[] = [];
        for (let i = 0; i < pts.length; i++) {
            const a = pts[(i + pts.length - 1) % pts.length]!, p = pts[i]!, b = pts[(i + 1) % pts.length]!;
            const vx = b.x - a.x, vy = b.y - a.y, l = Math.hypot(vx, vy);
            const off = l > 1e-9 ? Math.abs(vx * (p.y - a.y) - vy * (p.x - a.x)) / l : Math.hypot(p.x - a.x, p.y - a.y);
            const between = (p.x - a.x) * (b.x - p.x) + (p.y - a.y) * (b.y - p.y) >= 0;
            if (off > 5e-5 || !between) out.push(p);
        }
        if (out.length === pts.length || out.length < 3) break;
        pts = out;
    }
    let s = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i]!.x < pts[s]!.x || (pts[i]!.x === pts[s]!.x && pts[i]!.y < pts[s]!.y)) s = i;
    return s === 0 ? pts : [...pts.slice(s), ...pts.slice(0, s)];
}

/** The biggest piece of a face of the wall graph that no wall of its own group covers, clockwise; null when nothing is left. */
function freeArea(f: {axis: Pt[]; group: number; minX: number; minY: number; maxX: number; maxY: number}, graph: WallGraph): Pt[] | null {
    const walls: Pt[][][] = [];
    for (const o of graph.outlines.values()) {
        if (graph.loose?.has(o.wall.id)) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of o.polygon) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        if (x1 >= f.minX && x0 <= f.maxX && y1 >= f.minY && y0 <= f.maxY) walls.push([o.polygon]);
    }
    const t = region([[f.axis], ...walls], i => {
        if (!i[0]) return false;
        for (let k = 1; k < i.length; k++) if (i[k]) return false;
        return true;
    });
    // the outline: the edges that belong to one triangle only
    const key = (p: Pt): string => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
    const edges = new Map<string, {a: Pt; b: Pt; ka: string; kb: string}>();
    for (let i = 0; i < t.tris.length; i += 3) {
        for (let e = 0; e < 3; e++) {
            const a = t.points[t.tris[i + e]!]!, b = t.points[t.tris[i + ((e + 1) % 3)]!]!, ka = key(a), kb = key(b);
            if (ka === kb) continue;
            if (edges.has(`${kb}>${ka}`)) edges.delete(`${kb}>${ka}`);
            else edges.set(`${ka}>${kb}`, {a, b, ka, kb});
        }
    }
    const from = new Map<string, {a: Pt; b: Pt; ka: string; kb: string}[]>();
    for (const e of edges.values()) {
        const list = from.get(e.ka);
        if (list) list.push(e);
        else from.set(e.ka, [e]);
    }
    let best: Pt[] | null = null, bestArea = 0;
    for (const start of edges.values()) {
        if (!edges.has(`${start.ka}>${start.kb}`)) continue;
        const ring: Pt[] = [];
        for (let e: typeof start | undefined = start; e && edges.delete(`${e.ka}>${e.kb}`);) {
            ring.push(e.a);
            e = from.get(e.kb)?.find(n => edges.has(`${n.ka}>${n.kb}`));
        }
        const a = signedArea(ring);
        if (a > bestArea) { best = ring; bestArea = a; }
    }
    return best;
}

/** Rooms, house outlines and which room each wall face looks into, from the joints of one level. */
export function roomsOfGraph(graph: WallGraph): LevelRooms {
    const {faces, outers} = wallCycles(graph.nodes);
    const made: {room: FoundRoom; area: number; cycles: WallCycle[]}[] = [];
    const roomOfFace = new Map<WallCycle, number>();
    for (const f of faces) {
        let polygon = f.inner.toReversed(), a = signedArea(polygon);
        // where walls lie in each other (a stub in a corner, a near miss) the corners found at the joints are only
        // roughly right: there the room is what the walls really leave free
        if (a < MIN_AREA || f.spokes.some(s => s.twin.rough)) {
            const exact = freeArea(f, graph);
            if (exact) { polygon = exact; a = signedArea(exact); }
        }
        if (a < MIN_AREA) continue;
        roomOfFace.set(f, made.length);
        made.push({room: {polygon: tidy(polygon), holes: []}, area: a, cycles: [f]});
    }
    const exteriors: Pt[][] = [];
    const outer = new Map<Id, {left: boolean; right: boolean}>();
    for (const o of graph.outlines.keys()) outer.set(o, {left: false, right: false});
    for (const o of outers) {
        const host = hostOf(o, faces);
        const ring = tidy(o.inner.toReversed());
        if (!host) {
            if (o.area > 1e-9 && ring.length >= 3) {
                exteriors.push(ring);
                for (const sp of o.spokes) outer.get(sp.wall.id)![sp.forward ? 'left' : 'right'] = true;
            }
            continue;
        }
        const k = roomOfFace.get(host);
        if (k === undefined || ring.length < 3 || Math.abs(signedArea(ring)) < 1e-6) continue;
        made[k]!.room.holes.push(ring);
        made[k]!.area -= Math.abs(signedArea(ring));
        made[k]!.cycles.push(o);
    }
    const order = made.map((_, i) => i).sort((p, q) => made[q]!.area - made[p]!.area);
    const sides = new Map<Id, {left: number; right: number}>();
    for (const o of graph.outlines.keys()) sides.set(o, {left: -1, right: -1});
    const piece = new Map<Spoke, Stretch>();
    const stretches: LevelRooms['stretches'] = new Map();
    for (const node of graph.nodes) for (const s of node.spokes) {
        if (!s.forward) continue;
        const p: Stretch = {u0: s.at, u1: s.twin.at, left: -1, right: -1};
        piece.set(s, p);
        const list = stretches.get(s.wall.id);
        if (list) list.push(p);
        else stretches.set(s.wall.id, [p]);
    }
    for (const list of stretches.values()) list.sort((p, q) => p.u0 - q.u0);
    for (const o of outers) if (!hostOf(o, faces)) for (const s of o.spokes) piece.get(s.forward ? s : s.twin)!.outside = true;
    order.forEach((k, index) => {
        for (const c of made[k]!.cycles) for (const s of c.spokes) {
            const e = sides.get(s.wall.id)!;
            if (s.forward) e.left = piece.get(s)!.left = index;
            else e.right = piece.get(s.twin)!.right = index;
        }
    });
    const rooms = order.map(k => made[k]!.room);
    // a wall that hangs over the floor looks into the rooms it hangs in
    for (const [id, pieces] of graph.loose ?? []) {
        const o = graph.outlines.get(id)!, off = o.wall.thickness / 2 + 0.02;
        const at = (u: number, side: number): number => {
            const q = pointAlong(o.axis, u), p = add(q.p, mul(leftOf(q.d), side * off));
            return rooms.findIndex(r => pointInPolygon(p, r.polygon) && !r.holes.some(h => pointInPolygon(p, h)));
        };
        const list = pieces.map(({u0, u1}) => ({u0, u1, left: at((u0 + u1) / 2, 1), right: at((u0 + u1) / 2, -1)}));
        if (!list.length) continue;
        stretches.set(id, list);
        const long = list.reduce((p, q) => (q.u1 - q.u0 > p.u1 - p.u0 ? q : p));
        sides.set(id, {left: long.left, right: long.right});
    }
    return {rooms, exteriors, sides, stretches, outer};
}

/** The closed areas between the walls of one level: inner outlines, biggest first. */
export function findRooms(walls: readonly Wall[]): FoundRoom[] {
    return roomsOfGraph(wallGraph(walls)).rooms;
}

const levelRoomsOf = new WeakMap<WallGraph['nodes'], LevelRooms>();
function roomsOfLevel(g: WallGraph): LevelRooms {
    let r = levelRoomsOf.get(g.nodes);
    if (!r) levelRoomsOf.set(g.nodes, (r = roomsOfGraph(g)));
    return r;
}
/** The rooms, outlines and sides of a level of the document; the same object as long as no wall of the level moves. */
export function levelRooms(doc: HomeDoc, levelId: Id): LevelRooms {
    const g = levelGraph(doc, levelId);
    return roomsOfLevel(g);
}

// --- keeping doc.rooms in step ---

const samePoly = (p: readonly Pt[], q: readonly Pt[]): boolean => p.length === q.length && p.every((a, i) => a.x === q[i]!.x && a.y === q[i]!.y);
const sameHoles = (p: readonly (readonly Pt[])[] | undefined, q: readonly (readonly Pt[])[]): boolean =>
    (p?.length ?? 0) === q.length && q.every((h, i) => samePoly(p![i]!, h));

/** a name nobody gave (`newName` below), in either language */
export const isPlainName = (name: string): boolean => /^(Raum|Room) \d+$/.test(name.trim());

interface Box { minX: number; minY: number; maxX: number; maxY: number }
function boxOf(poly: readonly Pt[]): Box {
    const b = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
    for (const p of poly) {
        if (p.x < b.minX) b.minX = p.x;
        if (p.y < b.minY) b.minY = p.y;
        if (p.x > b.maxX) b.maxX = p.x;
        if (p.y > b.maxY) b.maxY = p.y;
    }
    return b;
}
/** The area two polygons share, to a few percent: enough to say which old room a new one continues. */
function overlap(p: readonly Pt[], pb: Box, q: readonly Pt[], qb: Box): number {
    const x0 = Math.max(pb.minX, qb.minX), x1 = Math.min(pb.maxX, qb.maxX), y0 = Math.max(pb.minY, qb.minY), y1 = Math.min(pb.maxY, qb.maxY);
    if (x1 <= x0 || y1 <= y0) return 0;
    const N = 12;
    let hit = 0;
    for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
            const s = {x: x0 + ((i + 0.5) / N) * (x1 - x0), y: y0 + ((j + 0.5) / N) * (y1 - y0)};
            if (pointInPolygon(s, p) && pointInPolygon(s, q)) hit++;
        }
    }
    return (hit / (N * N)) * (x1 - x0) * (y1 - y0);
}

/** Wall records whose rooms are known to be in step, so that a change elsewhere in the document costs nothing here. */
const settled = new WeakSet<object>();
const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);

/**
 * Store reconciler: keeps doc.rooms (auto ones) in step with the walls; names and finishes survive.
 * A room that is split keeps its identity in the part that shares most with it; the other part starts with its finishes
 * and a new name. Openings whose wall is gone go too.
 */
export function reconcileRooms(draft: HomeDoc, before: HomeDoc): void {
    const walls = plain(draft.walls);
    const untouched = walls === before.walls;
    if (untouched && settled.has(walls)) return;

    if (!untouched) {
        const openings: Record<Id, Opening> = plain(draft.openings);
        for (const id in openings) if (!walls[openings[id]!.wallId]) delete draft.openings[id];
    }
    const byLevel = new Map<Id, Wall[]>();
    let changed = new Set<Id>();
    const known = settled.has(before.walls);
    for (const id in walls) {
        const w = walls[id]!;
        const list = byLevel.get(w.levelId);
        if (list) list.push(w);
        else byLevel.set(w.levelId, [w]);
        if (!known || before.walls[id] !== w) changed.add(w.levelId);
    }
    if (known) for (const id in before.walls) if (!walls[id]) changed.add(before.walls[id]!.levelId);
    const levels = plain(draft.levels);
    if (!known) changed = new Set([...levels.map(l => l.id), ...changed]);

    const rooms: Record<Id, Room> = plain(draft.rooms);
    const levelIds = new Set(levels.map(l => l.id));
    const oldByLevel = new Map<Id, Room[]>();
    for (const id in rooms) {
        const r = rooms[id]!;
        if (!r.auto) continue;
        if (!levelIds.has(r.levelId)) { delete draft.rooms[id]; continue; }
        const list = oldByLevel.get(r.levelId);
        if (list) list.push(r);
        else oldByLevel.set(r.levelId, [r]);
    }
    /** every storey counts for itself */
    const newName = (levelId: Id): string => {
        const names = new Set(Object.values(plain(draft.rooms)).filter(r => r.levelId === levelId).map(r => r.name));
        for (let counter = 1; ; counter++) {
            const name = t('geom.room', {n: counter});
            if (!names.has(name)) return name;
        }
    };

    for (const levelId of changed) {
        if (!levelIds.has(levelId)) continue;
        // the builders ask for the same joints right after: they are worked out once
        const level = levels.find(l => l.id === levelId)!, floor = isCellar(draft, level) ? DEFAULTS.cellarFloor : DEFAULTS.floor;
        const found = roomsOfLevel(graphOfLevel(levelId, byLevel.get(levelId) ?? [])).rooms;
        const old = oldByLevel.get(levelId) ?? [];
        const takenOld = new Set<Room>(), match = new Map<number, Room>();
        // what did not change is not looked at twice
        for (let i = 0; i < found.length; i++) {
            const f = found[i]!;
            const same = old.find(r => !takenOld.has(r) && samePoly(r.polygon, f.polygon) && sameHoles(r.holes, f.holes));
            if (same) { takenOld.add(same); match.set(i, same); }
        }
        const pairs: {i: number; r: Room; a: number}[] = [];
        if (match.size < found.length && old.length > 0) {
            const ob = old.map(r => boxOf(r.polygon));
            for (let i = 0; i < found.length; i++) {
                if (match.has(i)) continue;
                const fb = boxOf(found[i]!.polygon);
                old.forEach((r, k) => {
                    const a = overlap(found[i]!.polygon, fb, r.polygon, ob[k]!);
                    if (a > 0) pairs.push({i, r, a});
                });
            }
            pairs.sort((p, q) => q.a - p.a);
            for (const p of pairs) {
                if (match.has(p.i) || takenOld.has(p.r)) continue;
                match.set(p.i, p.r);
                takenOld.add(p.r);
            }
        }
        for (const r of old) if (!takenOld.has(r)) delete draft.rooms[r.id];
        for (let i = 0; i < found.length; i++) {
            const f = found[i]!, r = match.get(i);
            if (r) {
                if (!samePoly(r.polygon, f.polygon)) draft.rooms[r.id]!.polygon = f.polygon;
                if (!sameHoles(r.holes, f.holes)) {
                    if (f.holes.length > 0) draft.rooms[r.id]!.holes = f.holes;
                    else delete draft.rooms[r.id]!.holes;
                }
                continue;
            }
            // a part cut off a room starts as that room was
            const from = pairs.find(p => p.i === i)?.r;
            const id = newId('room');
            draft.rooms[id] = {
                id, levelId, name: newName(levelId), polygon: f.polygon, ...(f.holes.length > 0 ? {holes: f.holes} : {}), auto: true,
                floor: {...(from?.floor ?? floor)}, ceiling: {...(from?.ceiling ?? DEFAULTS.ceiling)},
                ...(from?.openCeiling ? {openCeiling: true} : {}),
            };
        }
    }
    if (untouched) settled.add(walls);
}

// --- what a room measures ---

export interface RoomFacts {
    /** the floor between the walls, m² */
    area: number;
    /** living area by the Wohnflächenverordnung: full where the room is at least 2 m high, half from 1 m to 2 m, nothing below */
    livingArea: number;
    /** m³ */
    volume: number;
    /** clear height: the lowest and the highest place */
    heightMin: number;
    heightMax: number;
    /** where the ceiling is 1 m and 2 m above the floor, as polylines on the plan */
    line1: Pt[][];
    line2: Pt[][];
}

/** The part of a triangle where a height that is linear over it is at least `limit`: its area, and the line where it ends. */
function above(p: Pt[], h: number[], limit: number, lines: Pt[][]): number {
    const tri = (a: Pt, b: Pt, c: Pt): number => Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2;
    const up = [0, 1, 2].filter(i => h[i]! >= limit), down = [0, 1, 2].filter(i => h[i]! < limit);
    if (up.length === 3) return tri(p[0]!, p[1]!, p[2]!);
    if (up.length === 0) return 0;
    const cut = (i: number, j: number): Pt => {
        const t = (limit - h[i]!) / (h[j]! - h[i]!);
        return {x: p[i]!.x + (p[j]!.x - p[i]!.x) * t, y: p[i]!.y + (p[j]!.y - p[i]!.y) * t};
    };
    if (up.length === 1) {
        const a = cut(up[0]!, down[0]!), b = cut(up[0]!, down[1]!);
        lines.push([a, b]);
        return tri(p[up[0]!]!, a, b);
    }
    const a = cut(down[0]!, up[0]!), b = cut(down[0]!, up[1]!);
    lines.push([a, b]);
    return tri(p[0]!, p[1]!, p[2]!) - tri(p[down[0]!]!, a, b);
}

/** Many short pieces of line put end to end, straight runs as two points. */
function chain(segments: Pt[][]): Pt[][] {
    const key = (p: Pt): string => `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)}`;
    const left = segments.filter(s => key(s[0]!) !== key(s[1]!));
    const out: Pt[][] = [];
    while (left.length > 0) {
        const line = left.pop()!.slice();
        for (let grown = true; grown;) {
            grown = false;
            for (let i = left.length - 1; i >= 0; i--) {
                const s = left[i]!, a = key(s[0]!), b = key(s[1]!), head = key(line[0]!), tail = key(line[line.length - 1]!);
                if (a === tail) line.push(s[1]!);
                else if (b === tail) line.push(s[0]!);
                else if (b === head) line.unshift(s[0]!);
                else if (a === head) line.unshift(s[1]!);
                else continue;
                left.splice(i, 1);
                grown = true;
            }
        }
        const slim = line.filter((p, i) => {
            if (i === 0 || i === line.length - 1) return true;
            const a = line[i - 1]!, b = line[i + 1]!;
            return Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) > 1e-6 * Math.hypot(b.x - a.x, b.y - a.y);
        });
        out.push(slim.map(roundPt));
    }
    return out;
}

export interface Threshold {
    /** the rooms (index in LevelRooms.rooms) on the wall's left and right side, −1 for none */
    left: number;
    right: number;
    /** where their floors meet, a distance from the wall's axis, positive = to its left */
    meet: number;
}
const thresholds = new WeakMap<LevelRooms, {openings: HomeDoc['openings']; map: Map<Id, Threshold>}>();
/** The openings of a level one walks through, and whose floor goes on in them. */
export function levelThresholds(doc: HomeDoc, levelId: Id): Map<Id, Threshold> {
    const rooms = levelRooms(doc, levelId), known = thresholds.get(rooms);
    if (known?.openings === doc.openings) return known.map;
    const map = new Map<Id, Threshold>();
    for (const id in doc.openings) {
        const o = doc.openings[id]!, wall = doc.walls[o.wallId];
        if (!wall || wall.levelId !== levelId || o.hidden || hangs(wall)) continue;
        const meet = thresholdLine(o, wall.thickness);
        if (meet === null) continue;
        const st = rooms.stretches.get(wall.id)?.find(q => o.pos >= q.u0 - 1e-6 && o.pos <= q.u1 + 1e-6);
        map.set(id, {left: st?.left ?? -1, right: st?.right ?? -1, meet});
    }
    thresholds.set(rooms, {openings: doc.openings, map});
    return map;
}
/** The part of a door's floor that belongs to the room on one side. It reaches a little into the room: there is no seam at the wall's face. */
export function thresholdStrip(o: Opening, wall: Wall, side: 1 | -1, meet: number): Pt[] {
    const {bend} = openingPlace(o, wall), n = wallArc(wall) ? 12 : 1, face = side * (wall.thickness / 2 + 0.01);
    const at = (v: number) => Array.from({length: n + 1}, (_, i) => bend(-o.width / 2 + (o.width * i) / n, v));
    return [...at(face), ...at(meet).toReversed()];
}

/** Hand-drawn rooms of a level, with `slabs` only those with a slab of their own. Inside a room between walls they take their part of it (the dining corner of an open plan). */
export const drawnRooms = (doc: HomeDoc, levelId: Id, slabs = false): Pt[][] =>
    // a terrace has no slab of its own: it lies on a roof, or on the storey's floor
    Object.values(doc.rooms).filter(r => r.levelId === levelId && !r.auto && !r.hidden && r.polygon.length >= 3 && !(slabs && r.terrace)).map(r => r.polygon);

/** The floor of a storey above, as what is overhead here. */
export interface FloorOver { levelId: Id; outlines: Pt[][]; /** the underside of its slab, absolute */ z: number }

/** The floors that lie over a storey, the lowest first. What is hidden is not there; what begins below head height is a platform or stands beside it. */
export function floorsOver(doc: HomeDoc, levelId: Id): FloorOver[] {
    const level = doc.levels.find(l => l.id === levelId);
    if (!level) return [];
    return doc.levels
        .filter(l => !l.hidden && l.elevation - l.slab > level.elevation + 1)
        .map(l => ({levelId: l.id, outlines: [...levelRooms(doc, l.id).exteriors, ...drawnRooms(doc, l.id, true)], z: l.elevation - Math.max(l.slab, 0.004)}))
        .filter(f => f.outlines.length > 0)
        .toSorted((a, b) => a.z - b.z);
}
/** Does a floor lie over all of the room? A strip where the storey above has thinner walls does not count (`rest`, m²). */
export function isBelowStorey(room: Pick<Room, 'polygon' | 'holes'>, floors: readonly Pick<FloorOver, 'outlines'>[], rest = 0.1): boolean {
    const over = floors.flatMap(f => f.outlines.map(o => [o]));
    return over.length > 0 && trianglesArea(region([[room.polygon, ...(room.holes ?? [])], ...over], i => i[0]! && !i.includes(true, 1))) < rest;
}
/** Is the room really open upwards? The switch says so, but under another storey there is that storey's floor. */
export const isOpenAbove = (doc: HomeDoc, room: Room): boolean => room.openCeiling === true && !isBelowStorey(room, floorsOver(doc, room.levelId));

const placeOf = new WeakMap<Room, {rooms: LevelRooms; indoors: boolean}>();
/**
 * Is the room part of the storey's floor? Those between walls are; one drawn by hand is when most of it lies within the outer walls
 * (a terrace does not), or when somebody said that it counts as living area.
 */
export function isIndoors(doc: HomeDoc, room: Room): boolean {
    if (room.auto || room.livingArea === true) return true;
    if (room.terrace) return false;
    const rooms = levelRooms(doc, room.levelId), hit = placeOf.get(room);
    if (hit?.rooms === rooms) return hit.indoors;
    const rings = [room.polygon, ...(room.holes ?? [])];
    const inside = rooms.exteriors.length ? trianglesArea(region([rings, ...rooms.exteriors.map(e => [e])], i => i[0]! && i.includes(true, 1))) : 0;
    const indoors = inside > trianglesArea(region([rings], i => i[0]!)) / 2;
    placeOf.set(room, {rooms, indoors});
    return indoors;
}
/**
 * Does the room lie in the house, so that it is no terrace and no garden? Walls that do not quite meet, as they come out of an import, make no
 * outline, and then `isIndoors` finds nothing: most of it under the outline of a storey above does as well, or over that of a storey below and
 * under a roof of its own. Asked for walls that give way and by the exports.
 */
export function isInHouse(doc: HomeDoc, room: Room): boolean {
    if (isIndoors(doc, room)) return true;
    if (room.terrace) return false;
    const here = doc.levels.find(l => l.id === room.levelId), most = Math.abs(signedArea(room.polygon)) / 2;
    if (!here || room.polygon.length < 3) return false;
    const at = (side: 1 | -1): {outlines: Pt[][]}[] => doc.levels.filter(l => !l.hidden && side * (l.elevation - here.elevation) > 1).map(l => ({outlines: levelRooms(doc, l.id).exteriors}));
    if (isBelowStorey(room, at(1), most)) return true;
    const roofs = Object.values(doc.roofs).filter(r => r.levelId === room.levelId && !r.hidden).map(r => r.footprint);
    return roofs.length > 0 && isBelowStorey(room, [{outlines: roofs}], most) && isBelowStorey(room, at(-1), most);
}
/** Whether the room counts as living area: as it was said, else when it is indoors. */
export const countsAsLiving = (doc: HomeDoc, room: Room): boolean => room.livingArea ?? isIndoors(doc, room);

/** The floor of a storey, m²: every bit of it once, whether its room was found between walls or drawn by hand. */
export function storeyArea(doc: HomeDoc, levelId: Id): {area: number; livingArea: number} {
    const sum = {area: 0, livingArea: 0}, taken: Pt[][] = [];
    for (const r of Object.values(doc.rooms)) {
        // a hidden drawn room takes nothing from the one around it
        if (r.levelId !== levelId || (!r.auto && (r.hidden || r.polygon.length < 3)) || !isIndoors(doc, r)) continue;
        // where drawn rooms lie on each other the first one has it
        const f = r.auto || taken.length === 0 ? roomFacts(doc, r.id) : factsWithout(doc, r, taken);
        if (!r.auto) taken.push(r.polygon);
        sum.area += f?.area ?? 0;
        sum.livingArea += f?.livingArea ?? 0;
    }
    return sum;
}

const factsOf = new WeakMap<Room, {level: Level; cover: RoofCover; drawn: string; living: boolean; facts: RoomFacts}>();
/** Areas, volume and the height lines of a room, with the roof above it taken into account. */
export function roomFacts(doc: HomeDoc, roomId: Id): RoomFacts | null {
    const room = doc.rooms[roomId], level = room && doc.levels.find(l => l.id === room.levelId);
    if (!room || !level) return null;
    const cover = roofCover(doc, level.id), living = countsAsLiving(doc, room);
    const minus = room.auto ? [...drawnRooms(doc, level.id), ...openPlaces(doc, level.id)] : [], drawn = minus.length ? JSON.stringify(minus) : '';
    const hit = factsOf.get(room);
    if (hit && hit.level === level && hit.cover === cover && hit.drawn === drawn && hit.living === living) return hit.facts;
    const facts = measureRoom(room, level, cover, minus, living);
    factsOf.set(room, {level, cover, drawn, living, facts});
    return facts;
}
function factsWithout(doc: HomeDoc, room: Room, minus: readonly Pt[][]): RoomFacts | null {
    const level = doc.levels.find(l => l.id === room.levelId);
    return level ? measureRoom(room, level, roofCover(doc, level.id), minus, countsAsLiving(doc, room)) : null;
}
function measureRoom(room: Room, level: Level, cover: RoofCover, minus: readonly Pt[][], living: boolean): RoomFacts {
    const rings = [room.polygon, ...(room.holes ?? [])];
    const flat = {a: 0, b: 0, c: level.elevation + level.height};
    const f: RoomFacts = {area: 0, livingArea: 0, volume: 0, heightMin: Infinity, heightMax: 0, line1: [], line2: []};
    const l1: Pt[][] = [], l2: Pt[][] = [];
    let a1 = 0, a2 = 0;
    for (const piece of under(rings, cover.cells.length > 0 ? cover : null, flat, room.openCeiling === true, minus)) {
        const hs = piece.points.map(p => Math.max(0, piece.plane.a * p.x + piece.plane.b * p.y + piece.plane.c - level.elevation));
        for (let i = 0; i < piece.tris.length; i += 3) {
            const ix = [piece.tris[i]!, piece.tris[i + 1]!, piece.tris[i + 2]!];
            const p = ix.map(k => piece.points[k]!), h = ix.map(k => hs[k]!);
            const a = Math.abs((p[1]!.x - p[0]!.x) * (p[2]!.y - p[0]!.y) - (p[2]!.x - p[0]!.x) * (p[1]!.y - p[0]!.y)) / 2;
            f.area += a;
            f.volume += (a * (h[0]! + h[1]! + h[2]!)) / 3;
            f.heightMin = Math.min(f.heightMin, ...h);
            f.heightMax = Math.max(f.heightMax, ...h);
            a1 += above(p, h, 1, l1);
            a2 += above(p, h, 2, l2);
        }
    }
    if (f.area === 0) f.heightMin = 0;
    f.livingArea = !living ? 0 : a2 + (a1 - a2) / 2;
    f.line1 = chain(l1);
    f.line2 = chain(l2);
    return f;
}

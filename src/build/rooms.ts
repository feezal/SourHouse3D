// floors, slabs, ceilings (flat and sloped)
import type {Finish, Level, Pt, Room} from '../model/types.ts';
import {DEFAULTS, levelAbove} from '../model/doc.ts';
import {faceAxes, MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import {centroid, lineIntersect, pointInPolygon, signedArea} from '../geom/vec.ts';
import {drawnRooms, floorsOver, isBelowStorey, levelRooms, levelThresholds, thresholdStrip} from '../geom/rooms.ts';
import {hangs} from '../geom/hanging.ts';
import {levelGraph} from '../geom/walls.ts';
import {roomsFound} from './walls.ts';
import {DORMER_WALL, inFront, openPlaces, planeAt, roofBodies, roofCover, roofSurfaces, type RoofCover} from '../geom/roof.ts';
import {deckOf, guardLine, type Deck} from '../geom/terraces.ts';
import {region, under, type Light, type Rings, type Triangles} from '../geom/region.ts';
import type {BuildContext} from './house.ts';
import {guardParts} from './terraces.ts';
import type {Part} from './types.ts';

/** A sloped ceiling hangs this far under the roof's own underside, a slab's underside this far over the ceilings below: no two surfaces in one plane. */
const GAP = 0.004;
/** the edge of what lies on a flat roof is covered with sheet metal */
const SHEET: Finish = {material: 'metal-painted', color: '#4a4f54'};
const SLAB: Finish = {material: 'concrete', color: '#b9b6b0'};

/** Triangles on the plan put into space at `height(p)`, looking along n. */
function lay(b: MeshBuilder, t: Triangles, height: (p: Pt) => number, n: V3): void {
    const {u, v} = faceAxes(n);
    const base = b.vertexCount;
    for (const p of t.points) {
        const q: V3 = [p.x, height(p), p.y];
        b.vertex(q, n, q[0] * u[0] + q[1] * u[1] + q[2] * u[2], q[0] * v[0] + q[1] * v[1] + q[2] * v[2]);
    }
    // on the plan the triangles run clockwise: seen from above that is counter-clockwise in the world (z = plan y)
    const up = n[1] > 0;
    for (let i = 0; i < t.tris.length; i += 3) {
        const a = base + t.tris[i]!, c = base + t.tris[i + 1]!, d = base + t.tris[i + 2]!;
        if (up) b.triangle(a, d, c);
        else b.triangle(a, c, d);
    }
}
/** Where a band is the face of something: only there it is built. `cuts`: the outlines at which that may change along the line. */
interface Backing { cuts: Rings; solid(behind: Pt): boolean }
/**
 * A vertical band along a closed line from y0 to y1; it looks outwards (or into the ring with `inwards`). With `backing`, only the
 * stretches that have something behind them: the edge of a slab does not go on across a hole in it, nor a hole's side beyond the slab.
 */
function band(b: MeshBuilder, ring: readonly Pt[], y0: number, y1: number, inwards = false, backing?: Backing): void {
    const cw = signedArea(ring) > 0;
    let run = 0;
    for (let i = 0; i < ring.length; i++) {
        const p0 = ring[i]!, q0 = ring[(i + 1) % ring.length]!, l0 = Math.hypot(q0.x - p0.x, q0.y - p0.y);
        if (l0 < 1e-6) continue;
        // a clockwise ring on the plan has its outside to the left of the way round
        let nx = (q0.y - p0.y) / l0, nz = -(q0.x - p0.x) / l0;
        if (cw === inwards) { nx = -nx; nz = -nz; }
        const n: V3 = [nx, 0, nz], at = [0, 1];
        if (backing) {
            const d = {x: q0.x - p0.x, y: q0.y - p0.y};
            for (const r of backing.cuts) for (let k = 0; k < r.length; k++) {
                const e = r[k]!, f = r[(k + 1) % r.length]!, x = lineIntersect(p0, d, e, {x: f.x - e.x, y: f.y - e.y});
                if (x && x.u > -1e-9 && x.u < 1 + 1e-9 && x.t * l0 > 1e-5 && (1 - x.t) * l0 > 1e-5) at.push(x.t);
            }
            at.sort((x, y) => x - y);
        }
        for (let k = 1; k < at.length; k++) {
            const t0 = at[k - 1]!, t1 = at[k]!, l = (t1 - t0) * l0, m = (t0 + t1) / 2;
            if (l < 1e-5) continue;
            if (backing && !backing.solid({x: p0.x + (q0.x - p0.x) * m - nx * 0.001, y: p0.y + (q0.y - p0.y) * m - nz * 0.001})) continue;
            const p = {x: p0.x + (q0.x - p0.x) * t0, y: p0.y + (q0.y - p0.y) * t0}, q = {x: p0.x + (q0.x - p0.x) * t1, y: p0.y + (q0.y - p0.y) * t1}, u = run + t0 * l0;
            const a = b.vertex([p.x, y0, p.y], n, u, y0), c = b.vertex([q.x, y0, q.y], n, u + l, y0);
            const d = b.vertex([q.x, y1, q.y], n, u + l, y1), f = b.vertex([p.x, y1, p.y], n, u, y1);
            // which way round looks along n?
            const front = (q.x - p.x) * nz - (q.y - p.y) * nx > 0;
            if (front) { b.triangle(a, c, d); b.triangle(a, d, f); }
            else { b.triangle(a, d, c); b.triangle(a, f, d); }
        }
        run += l0;
    }
}
const within = (p: Pt, rings: Rings): boolean => rings.some(r => pointInPolygon(p, r));
const without = (rings: Rings, holes: Rings): Triangles =>
    region([rings, ...holes.map(h => [h])], i => {
        if (!i[0]) return false;
        for (let g = 1; g < i.length; g++) if (i[g]) return false;
        return true;
    });

/**
 * Only the holes near a room: every corner of a hole cuts the strips a floor is made of, over the whole room, and one in
 * another room would leave slivers here for nothing.
 */
function holesNear(holes: Rings, rings: Rings): Rings {
    const box = (r: Rings): [number, number, number, number] => {
        const xs = r.flatMap(q => q.map(p => p.x)), ys = r.flatMap(q => q.map(p => p.y));
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    };
    const a = box(rings);
    return holes.filter(h => {
        const b = box([h]);
        return b[0] < a[2] && b[2] > a[0] && b[1] < a[3] && b[3] > a[1];
    });
}

export interface RoomSetting {
    level: Pick<Level, 'id' | 'elevation' | 'height' | 'slab'>;
    cover: Pick<RoofCover, 'cells'> | null;
    /** holes in this level's floor, and in the floor of the level above */
    holes: Rings;
    holesAbove: Rings;
    /** floors of storeys above that are the ceiling here, the lowest first: outlines, underside, holes */
    over?: readonly {outlines: Rings; z: number; holes: Rings}[];
    /** hand-drawn rooms on the same level: inside a room between walls they are its floor there (the kitchen's tiles in an open plan) */
    drawn?: Rings;
    /** where the floor goes on in doors, up to under the leaf */
    strips?: Rings;
    /** where roof windows open into the slopes */
    lights?: readonly Light[];
    /** where the roof is cut away for a loggia or a way out: no ceiling there */
    open?: Rings;
    /** of a terrace: how high it lies, and where one could fall */
    deck?: Deck & {guard: ReturnType<typeof guardLine>};
}

/** The parts of one room: `floor`, `ceiling`, and for a hand-drawn one (terrace, balcony) the slab it lies on. */
export function roomParts(room: Room, s: RoomSetting): Part[] {
    const e = s.level.elevation, rings: Rings = [room.polygon, ...(room.holes ?? [])];
    const parts: Part[] = [];
    const part = (name: string, role: Part['role'], b: MeshBuilder, finish: Finish): void => {
        if (!b.empty) parts.push({key: `room:${room.id}:${name}`, ref: {kind: 'room', id: room.id, part: name}, levelId: room.levelId, role, mesh: b.build(), finish});
    };
    const floor = new MeshBuilder();
    const strips = s.strips ?? [], here = [...rings, ...strips], holes = holesNear(s.holes, here), minus = room.auto && s.drawn ? [...holes, ...holesNear(s.drawn, here)] : holes;
    // outside before a dormer's door and in a cut the floor is another one; the strip under the door is this one's again
    const gone = room.auto ? s.open ?? [] : [], n = strips.length + 1;
    lay(floor, region([rings, ...strips.map(p => [p]), ...minus.map(h => [h]), ...gone.map(h => [h])], i => {
        for (let g = n; g < n + minus.length; g++) if (i[g]) return false;
        for (let g = 1; g < n; g++) if (i[g]) return true;
        return i[0]! && !i.slice(n + minus.length).some(Boolean);
    }), () => s.deck?.z ?? e, [0, 1, 0]);
    part('floor', 'floor', floor, room.floor);

    if (s.deck) {
        const {z, low, guard} = s.deck, slab = new MeshBuilder();
        if (room.terrace?.roofId) {
            for (const r of rings) band(slab, r, low, z, r !== room.polygon);
            lay(slab, without(rings, []), () => low + GAP / 2, [0, -1, 0]);
        }
        part('slab', 'slab', slab, SHEET);
        return [...parts, ...guardParts(room, guard, z)];
    }
    if (!room.auto) {
        const slab = new MeshBuilder();
        // like a storey's slab: what is below may have its ceiling in just this plane
        const low = e - s.level.slab + GAP;
        // its edge ends where a stair comes up through it
        for (const r of rings) band(slab, r, low, e, r !== room.polygon, holes.length ? {cuts: holes, solid: p => !within(p, holes)} : undefined);
        lay(slab, without(rings, holes), () => low, [0, -1, 0]);
        part('slab', 'slab', slab, SLAB);
        return parts;
    }
    const ceiling = new MeshBuilder();
    const flat = {a: 0, b: 0, c: e + s.level.height}, over = s.over ?? [], open = holesNear(s.open ?? [], rings);
    // under a storey the ceiling is what its slab shows from below: a room can only be open up to there
    const pieces = over.flatMap((f, i) => under(rings, s.cover, {a: 0, b: 0, c: f.z}, false, [...open, ...holesNear(f.holes, rings), ...over.slice(0, i).flatMap(x => x.outlines)], f.outlines, s.lights));
    for (const piece of under(rings, s.cover, flat, room.openCeiling === true, [...open, ...holesNear(s.holesAbove, rings), ...over.flatMap(f => f.outlines)], [], s.lights)) {
        // open: no flat ceiling, the room goes up to the roof
        if (piece.roof || !room.openCeiling) pieces.push(piece);
    }
    for (const piece of pieces) {
        const lower = piece.roof ? GAP : 0;
        lay(ceiling, piece, p => planeAt(piece.plane, p) - lower, norm3([piece.plane.a, -1, piece.plane.b]));
    }
    part('ceiling', 'ceiling', ceiling, room.ceiling);
    return parts;
}

/** What lines a hole in a slab: seen from the stairs and from below it belongs to the ceiling it cuts. */
export interface HoleLining { finish: Finish; roomId: string }

/**
 * The slab of a level: its underside (`slab:<level>`) and the sides of the holes in it (`slab:<level>:holes`), which are
 * painted like the ceiling of the room below and are picked as that ceiling. `drawn`: the rooms drawn by hand there, whose
 * slabs the holes cut too.
 */
export function slabParts(level: Pick<Level, 'id' | 'elevation' | 'slab'>, exteriors: Rings, holes: Rings, lowest: boolean, roomId: string, lining: HoleLining | null = null, edges: Rings = [], drawn: Rings = []): Part[] {
    if (exteriors.length === 0 || level.slab <= 0) return [];
    const b = new MeshBuilder(), e = level.elevation, parts: Part[] = [];
    // no edge band: the outer walls come down over the edge
    lay(b, without(exteriors, holes), () => e - level.slab + (lowest ? 0 : GAP), [0, -1, 0]);
    // but not one that hangs: the slab's edge shows below it
    for (const r of edges) band(b, r, e - level.slab, e);
    if (!b.empty) parts.push({key: `slab:${level.id}`, ref: {kind: 'room', id: roomId, part: 'slab'}, levelId: level.id, role: 'slab', mesh: b.build(), finish: SLAB});
    const sides = new MeshBuilder();
    // a hole that reaches out over the edge of the house or of a terrace has sides only as far as there is a slab to cut
    const floor = [...exteriors, ...drawn];
    for (const h of holes) band(sides, h, e - level.slab, e, true, {cuts: floor, solid: p => within(p, floor)});
    if (!sides.empty) {
        parts.push({
            key: `slab:${level.id}:holes`, ref: lining ? {kind: 'room', id: lining.roomId, part: 'ceiling'} : {kind: 'room', id: roomId, part: 'slab'},
            levelId: level.id, role: 'slab', mesh: sides.build(), finish: lining?.finish ?? DEFAULTS.ceiling,
        });
    }
    return parts;
}

/**
 * The lid of a storey with nothing over it, neither a storey nor a roof: the slab's upper side and its edge. It is shown
 * and hidden with the ceilings. `minus` = what is covered by something else, or open.
 */
export function lidParts(level: Pick<Level, 'id' | 'elevation' | 'height'>, top: number, exteriors: Rings, minus: readonly Rings[], upper: Rings, roomId: string, edge: Finish): Part[] {
    const t = region([exteriors, ...minus, upper], i => i[0]! && !i.slice(1).some(Boolean));
    if (t.tris.length === 0) return [];
    const low = level.elevation + level.height, lid = new MeshBuilder(), side = new MeshBuilder();
    lay(lid, t, () => top, [0, 1, 0]);
    // the edge of the area is what only one triangle has
    const once = new Map<string, [Pt, Pt]>(), name = (p: Pt) => `${Math.round(p.x * 1e6)},${Math.round(p.y * 1e6)}`;
    for (let k = 0; k < t.tris.length; k += 3) {
        for (let q = 0; q < 3; q++) {
            const a = t.points[t.tris[k + q]!]!, b = t.points[t.tris[k + (q + 1) % 3]!]!, na = name(a), nb = name(b);
            if (na === nb) continue;
            if (!once.delete(`${nb}|${na}`)) once.set(`${na}|${nb}`, [a, b]);
        }
    }
    for (const [a, b] of once.values()) {
        // the triangles run clockwise on the plan: outside is to the left
        const l = Math.hypot(b.x - a.x, b.y - a.y), n: V3 = [(b.y - a.y) / l, 0, -(b.x - a.x) / l];
        const m = {x: (a.x + b.x) / 2 + n[0] * 0.002, y: (a.y + b.y) / 2 + n[2] * 0.002};
        // against a storey beside it: its wall comes down there
        if (upper.some(r => pointInPolygon(m, r))) continue;
        side.polygon([[a.x, low, a.y], [b.x, low, b.y], [b.x, top, b.y], [a.x, top, a.y]], {normal: n, uvOrigin: [0, low, 0]});
    }
    const ref = {kind: 'room', id: roomId, part: 'lid'} as const;
    return [
        {key: `lid:${level.id}`, ref, levelId: level.id, role: 'ceiling', mesh: lid.build(), finish: SLAB},
        ...(side.empty ? [] : [{key: `lid:${level.id}:edge`, ref, levelId: level.id, role: 'ceiling' as const, mesh: side.build(), finish: edge}]),
    ];
}

const NO_HOLES: Pt[][] = [];
export function buildRooms(ctx: BuildContext): void {
    const {doc, cache} = ctx;
    const byLevel = new Map<string, Room[]>();
    for (const id in doc.rooms) {
        const r = doc.rooms[id]!;
        const list = byLevel.get(r.levelId);
        if (list) list.push(r);
        else byLevel.set(r.levelId, [r]);
    }
    const lights = roofSurfaces(doc).windows.map((w): Light => ({ring: w.frame.inner, plane: w.frame.plane}));
    doc.levels.forEach((level, index) => {
        const rooms = byLevel.get(level.id) ?? [];
        const above = levelAbove(doc, level.id);
        const holes = ctx.floorHoles[level.id] ?? NO_HOLES, holesAbove = above ? ctx.floorHoles[above.id] ?? NO_HOLES : NO_HOLES;
        // the holes are found anew on every build: compare what they are, not which objects
        const hk = holes.length ? JSON.stringify(holes) : '', hak = holesAbove.length ? JSON.stringify(holesAbove) : '';
        const cover = roofCover(doc, level.id), use = cover.cells.length > 0 ? cover : null;
        const drawn = drawnRooms(doc, level.id), dk = drawn.length ? JSON.stringify(drawn) : '';
        const steps = levelThresholds(doc, level.id), strips = new Map<string, Pt[][]>(), edges: Pt[][] = [];
        if (steps.size > 0) {
            const docRooms = roomsFound(ctx, level.id);
            for (const [id, t] of steps) {
                const o = doc.openings[id]!, wall = doc.walls[o.wallId]!;
                for (const side of [1, -1] as const) {
                    const room = docRooms[side > 0 ? t.left : t.right];
                    if (!room || wall.hidden) continue;
                    const strip = thresholdStrip(o, wall, side, t.meet), list = strips.get(room.id);
                    if (list) list.push(strip);
                    else strips.set(room.id, [strip]);
                }
            }
        }
        // under a wall that hangs at the edge of the house the floor goes on to its outer face, where the slab ends
        for (const [id, o] of levelGraph(doc, level.id).outlines) {
            if (!hangs(o.wall) || o.wall.hidden || levelGraph(doc, level.id).loose?.has(id)) continue;
            const docRooms = roomsFound(ctx, level.id), side = levelRooms(doc, level.id).sides.get(id)!, room = docRooms[Math.max(side.left, side.right)];
            if (room) strips.set(room.id, [...(strips.get(room.id) ?? []), o.polygon]);
            edges.push(o.polygon);
        }
        // behind a dormer's door the room's floor goes on through the wall, up to under the leaf
        for (const b of roofBodies(doc)) {
            if (b.step?.levelId !== level.id || !b.frame || b.dormer!.hidden) continue;
            const fr = b.frame, w = b.dormer!.width, at = (x: number): Pt => inFront(fr, w / 2, w / 2, x, x)[0]!;
            for (let x = DORMER_WALL; x < 0.9; x += 0.05) {
                const room = rooms.find(r => r.auto && !r.hidden && pointInPolygon(at(x), r.polygon));
                if (!room) continue;
                if (x > DORMER_WALL + 0.001) strips.set(room.id, [...(strips.get(room.id) ?? []), inFront(fr, DORMER_WALL, w - DORMER_WALL, DORMER_WALL / 2, x + 0.01)]);
                break;
            }
        }
        const gaps = openPlaces(doc, level.id, false);
        const floors = floorsOver(doc, level.id).map(f => ({...f, holes: ctx.floorHoles[f.levelId] ?? NO_HOLES}));
        // a slab lower than this storey's ceiling hides that ceiling
        const low = floors.filter(f => f.z < level.elevation + level.height - 1e-4);
        const open: Rings[] = [];
        for (const room of rooms) {
            if (room.hidden || room.polygon.length < 3) continue;
            const mine = strips.get(room.id), sk = mine ? JSON.stringify(mine) : '';
            const covered = room.auto && room.openCeiling === true && isBelowStorey(room, floors), over = !room.auto ? [] : room.openCeiling ? floors : low;
            if (room.openCeiling && !covered) open.push([room.polygon, ...(room.holes ?? [])]);
            const near = room.auto && gaps.length ? holesNear(gaps, [room.polygon]) : [], at = room.terrace ? deckOf(doc, room) : null, deck = at && {...at, guard: guardLine(doc, room, at.z)};
            // on nothing there is no terrace
            if (room.terrace && !deck) continue;
            const lit = room.auto ? lights.filter(l => holesNear([l.ring], [room.polygon]).length) : [];
            ctx.parts.push(...cache.get(`room:${room.id}`, [near.length || deck ? JSON.stringify([near, deck]) : '', lit.length ? JSON.stringify(lit) : '', room, level, use, hk, hak, room.auto ? dk : '', sk, covered, ...over.flatMap(f => [JSON.stringify(f.outlines), f.z, f.holes.length ? JSON.stringify(f.holes) : ''])], () =>
                roomParts(covered ? {...room, openCeiling: false} : room, {level, cover: use, holes, holesAbove, over, drawn, ...(mine ? {strips: mine} : {}), ...(lit.length ? {lights: lit} : {}), ...(near.length ? {open: near} : {}), ...(deck ? {deck} : {})})));
        }
        const first = rooms.find(r => r.auto);
        if (!first) return;
        const found = levelRooms(doc, level.id);
        // the hole's sides go with the ceiling they cut: the room below the (first) hole
        let lining: HoleLining | null = null;
        const below = index > 0 ? byLevel.get(doc.levels[index - 1]!.id) ?? [] : [];
        if (holes.length > 0 && below.length > 0) {
            const c = centroid(holes[0]!);
            const room = below.find(r => r.auto && pointInPolygon(c, r.polygon)) ?? below.find(r => r.auto);
            if (room) lining = {finish: room.ceiling, roomId: room.id};
        }
        ctx.parts.push(...cache.get(`slab:${level.id}`, [found, level, hk, index === 0, first.id, lining?.finish, lining?.roomId, edges.length ? JSON.stringify(edges) : '', hk ? dk : ''], () =>
            slabParts(level, found.exteriors, holes, index === 0, first.id, lining, edges, drawn)));

        const upper = above && !above.hidden ? levelRooms(doc, above.id).exteriors : NO_HOLES;
        const terraces = above ? drawnRooms(doc, above.id) : NO_HOLES;
        const outer = [...found.outer].find(([, o]) => o.left || o.right), w = outer && doc.walls[outer[0]];
        const edge = (outer?.[1].left ? w?.finishLeft : w?.finishRight) ?? DEFAULTS.wallOutside, top = above ? above.elevation : level.elevation + level.height + DEFAULTS.slab;
        // a parapet or garden wall that only starts at the house belongs to its outline, but carries no slab
        const free = [...levelGraph(doc, level.id).outlines].filter(([id]) => found.stretches.get(id)?.every(x => x.left < 0 && x.right < 0)).map(([, o]) => [o.polygon]);
        const uk = terraces.length || open.length || free.length ? JSON.stringify([terraces, open, free]) : '';
        ctx.parts.push(...cache.get(`lid:${level.id}`, [found, upper, level, top, use, uk, hak, first.id, edge], () =>
            lidParts(level, top, found.exteriors, [...terraces.map(r => [r]), ...open, ...free, ...holesAbove.map(h => [h]), ...(use?.cells ?? []).map(c => [c.polygon, ...c.holes])], upper, first.id, edge)));
    });
}

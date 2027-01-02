// Roof terraces, doors in dormers and cuts in the slope, as one makes them. What follows from them (how high a terrace lies, along which
// edges it needs a railing, what of the roof is in the way) is found in geom/terraces.ts and geom/roof.ts; here are only the steps of a
// person, and the reconciler that lets the outlines go along.
import {current, isDraft} from 'immer';
import {t} from '../../i18n/index.ts';
import {dormerWindows, doorRoom} from '../../geom/dormer-windows.ts';
import {doorSteps} from '../../geom/door-steps.ts';
import {groundRoofs} from '../../geom/ground-roofs.ts';
import {CUT_DEPTH, CUT_FRONT, behindEdge, dormerBody, dormerFrame, dormerPitch, edgeFrame, inFront, roofPreset} from '../../geom/roof.ts';
import {deckOf, isFlatRoof, joined, onRoof, restOf, roofOutline, roofTop, storeyBeside} from '../../geom/terraces.ts';
import {area, centroid, cross, dist, dot, nearestOnSegment, norm, pointInPolygon, r4, signedArea, sub} from '../../geom/vec.ts';
import {DEFAULTS, levelOf, newId, onLevel} from '../doc.ts';
import type {Dormer, DormerWindow, Finish, Guard, HomeDoc, Id, Pt, Roof, RoofBefore, RoofEdge, Room} from '../types.ts';
import {putDormerWindows} from './dormers.ts';
import {addLevel, dropRoof} from './house.ts';
import {plainWalls} from './lines.ts';

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
const FORM = ['edges', 'eave', 'kneeInside', 'mansard', 'foot', 'flatTop', 'thickness', 'overhang', 'overhangGable'] as const satisfies readonly (keyof RoofBefore)[];
/** what lies on a roof */
export const TERRACE_FLOOR: Finish = {material: 'decking'};
/** the floor lies so much over the roof as a rule */
const BUILD = 0.05;
/** a door is this high */
export const DOOR_HEIGHT = 2.1;

export interface TerraceOptions {
    /** its outline, when it is not the whole roof */
    polygon?: readonly Pt[];
    floor?: Finish;
    guard?: Guard;
    buildUp?: number;
    name?: string;
    /** the id it gets */
    id?: Id;
}
export const terracesOn = (doc: HomeDoc, roofId: Id): Room[] => Object.values(doc.rooms).filter(r => r.terrace?.roofId === roofId);
export const terraceOfCut = (doc: HomeDoc, dormerId: Id): Room | undefined => Object.values(doc.rooms).find(r => r.terrace?.dormerId === dormerId);
/** Is there a floor one could walk on up there? Not on a ramp, nor on what somebody locked. */
export const canBeTerrace = (doc: HomeDoc, roof: Roof | undefined): roof is Roof => roof !== undefined && !roof.locked && !groundRoofs(doc).has(roof.id);

/** A roof becomes a flat one that a terrace can lie on, level with the storey above. What it was is kept in it. */
export function flattenRoof(draft: HomeDoc, roofId: Id, floor: number | null): void {
    const roof = draft.roofs[roofId], level = roof && levelOf(draft, roof.levelId);
    if (!roof || !level || isFlatRoof(plain(roof))) return;
    const before = plain(roof), up = floor === null ? level.height + DEFAULTS.slab : floor - level.elevation;
    // it lies on the walls: lower ones that were typed are the measure, else the height of the storey
    const walls = plainWalls(plain(draft), level.id).filter(w => before.footprint.some((p, i) => {
        const q = before.footprint[(i + 1) % before.footprint.length]!;
        return nearestOnSegment(w.a, p, q).d < w.thickness && nearestOnSegment(w.b, p, q).d < w.thickness;
    }));
    const tops = walls.map(w => (typeof w.height === 'number' ? w.height : level.height)), eave = Math.min(level.height, tops.length ? Math.max(...tops) : level.height);
    const form = roofPreset('flat', roof.footprint.map(p => ({x: p.x, y: p.y})));
    roof.before = {...Object.fromEntries(FORM.flatMap(k => (before[k] === undefined ? [] : [[k, before[k]]]))), footprint: before.footprint} as unknown as RoofBefore;
    for (const k of ['mansard', 'foot', 'kneeInside', 'flatTop'] as const) delete roof[k];
    Object.assign(roof, form, {eave: r4(eave), thickness: r4(Math.min(0.4, Math.max(0.12, up - BUILD - eave))), overhang: 0.05, overhangGable: 0.05});
}
/** The edges of a footprint that was cut out of another one: those that lie on its edges keep what they were, along a cut the roof simply ends. */
function edgesFrom(ring: readonly Pt[], was: Pick<RoofBefore, 'edges' | 'footprint'>): RoofEdge[] {
    const n = was.footprint.length;
    return ring.map((p, i) => {
        const q = ring[(i + 1) % ring.length]!, k = was.footprint.findIndex((a, j) => {
            const b = was.footprint[(j + 1) % n]!, d = norm(sub(b, a));
            return dist(a, b) > 1e-6 && Math.abs(cross(d, sub(p, a))) < 0.02 && Math.abs(cross(d, sub(q, a))) < 0.02 && Math.abs(dot(d, norm(sub(q, p)))) > 0.99;
        });
        return k >= 0 && was.edges[k] ? {...was.edges[k]} : {type: 'gable', pitch: Math.max(...was.edges.map(e => e.pitch)), overhang: 0.04};
    });
}
/** All that was one roof before a terrace took a part of it. */
export const wholeOf = (doc: HomeDoc, roof: Roof): Pt[] => {
    const rest = (roof.before?.rest ?? []).flatMap(id => doc.roofs[id] ?? []);
    return rest.length ? joined([roof.footprint, ...rest.map(r => r.footprint)]) ?? [...roof.before!.footprint] : [...roof.footprint];
};
/**
 * The flat roof keeps what lies under the outline, and the rest of the former one covers what is beside it. False: that cannot be (the
 * terrace would lie in the middle of a slope), and the whole stays flat.
 */
function shareRoof(draft: HomeDoc, roofId: Id, polygon: readonly Pt[], z: number): boolean {
    const doc = plain(draft), flat = doc.roofs[roofId], before = flat?.before;
    if (!flat || !before) return false;
    const whole = wholeOf(doc, flat), cut = restOf(doc, whole, polygon, z), old = (before.rest ?? []).flatMap(id => doc.roofs[id] ?? []);
    if (!cut) return false;
    const was = {...before, footprint: before.footprint.map(p => ({...p}))}, ids: Id[] = [];
    cut.rest.forEach(ring => {
        // what was set for it since then stays
        const like = old.find(r => !ids.includes(r.id) && pointInPolygon(centroid(r.footprint), ring)) ?? old.find(r => !ids.includes(r.id)), id = like?.id ?? newId('roof');
        ids.push(id);
        if (like?.footprint.length === ring.length) { draft.roofs[id]!.footprint = turned(ring, like.footprint, 1); return; }
        const {footprint: _, rest: __, edges: ___, ...form} = was;
        const {before: ____, flatTop: _____, ...own} = flat;
        draft.roofs[id] = {...own, ...form, ...like, id, footprint: ring, edges: edgesFrom(ring, was)};
    });
    for (const r of old) if (!ids.includes(r.id)) delete draft.roofs[r.id];
    const own = draft.roofs[roofId]!, edge = {...own.edges[0]!};
    own.footprint = cut.part;
    own.edges = cut.part.map(() => ({...edge}));
    own.before = {...was, ...(ids.length ? {rest: ids} : {})};
    if (!ids.length) delete own.before.rest;
    // windows and dormers go with the part they are on
    for (const rec of [draft.dormers, draft.roofWindows]) for (const x of Object.values(rec)) {
        if (x.roofId !== roofId) continue;
        const a = was.footprint[x.edge], b = was.footprint[(x.edge + 1) % was.footprint.length];
        if (!a || !b) continue;
        const d = norm(sub(b, a)), p = {x: a.x + d.x * x.along, y: a.y + d.y * x.along};
        for (const id of ids) {
            const {footprint: f} = draft.roofs[id]!, k = f.findIndex((c, i) => nearestOnSegment(p, c, f[(i + 1) % f.length]!).d < 0.02);
            if (k >= 0) { x.roofId = id; x.edge = k; x.along = r4(dist(p, f[k]!)); break; }
        }
    }
    return true;
}
/** The roof a terrace was made of is there again, all of it. */
export function restoreRoof(draft: HomeDoc, roofId: Id): boolean {
    const doc = plain(draft), roof = draft.roofs[roofId], before = doc.roofs[roofId]?.before;
    if (!roof || !before) return false;
    const whole = wholeOf(doc, doc.roofs[roofId]!), footprint = whole.length === before.footprint.length ? turned(whole, before.footprint, 1) : whole;
    for (const k of FORM) delete (roof as Partial<Roof>)[k];
    const {rest = [], footprint: _, ...form} = before;
    Object.assign(roof, form, {footprint, edges: footprint.length === before.edges.length ? before.edges : edgesFrom(footprint, before)});
    delete roof.before;
    for (const id of rest) {
        const gone = doc.roofs[id];
        if (!gone) continue;
        for (const rec of [draft.dormers, draft.roofWindows]) for (const x of Object.values(rec)) {
            if (x.roofId !== id) continue;
            const a = gone.footprint[x.edge]!, b = gone.footprint[(x.edge + 1) % gone.footprint.length]!, d = norm(sub(b, a)), p = {x: a.x + d.x * x.along, y: a.y + d.y * x.along};
            const k = footprint.findIndex((c, i) => nearestOnSegment(p, c, footprint[(i + 1) % footprint.length]!).d < 0.02);
            if (k >= 0) { x.roofId = roofId; x.edge = k; x.along = r4(dist(p, footprint[k]!)); }
        }
        dropRoof(draft, id);
    }
    for (const r of terracesOn(draft, roofId)) delete draft.rooms[r.id];
    return true;
}

/** A terrace on a roof, all of it or a part. A pitched one becomes flat; where no storey is beside it, one comes on top. Null: there is no room for one. */
export function makeTerrace(draft: HomeDoc, roofId: Id, o: TerraceOptions = {}): Id | null {
    const roof = draft.roofs[roofId];
    if (!canBeTerrace(plain(draft), roof && plain(roof))) return null;
    const own = levelOf(draft, roof!.levelId);
    if (!own) return null;
    let beside = storeyBeside(plain(draft), plain(roof!), own.elevation + own.height + DEFAULTS.slab);
    if (!beside) {
        // the roofs stay where they are: nothing is built up there
        const where = Object.values(draft.roofs).map(r => [r.id, r.levelId] as const), id = addLevel(draft, 'above', {of: own.id, copyWalls: false});
        for (const [r, l] of where) draft.roofs[r]!.levelId = l;
        beside = levelOf(draft, id) ?? null;
    }
    if (!beside) return null;
    flattenRoof(draft, roofId, beside.elevation);
    const id = o.id ?? newId('room'), {polygon} = o;
    const room: Room = {
        id, levelId: beside.id, name: o.name ?? t('terrace.name'), auto: false, polygon: [], floor: {...(o.floor ?? TERRACE_FLOOR)}, ceiling: {...DEFAULTS.ceiling},
        terrace: {roofId, ...(polygon ? {part: true} : {}), ...(o.buildUp === undefined ? {} : {buildUp: o.buildUp}), ...(o.guard ? {guard: {...o.guard}} : {})},
    };
    let doc = plain(draft), flat = doc.roofs[roofId]!;
    const z = deckOf(doc, room)?.z ?? roofTop(flat, plain(own));
    // beside it the former roof stays
    if (polygon && flat.before && shareRoof(draft, roofId, polygon, z)) {
        delete room.terrace!.part;
        doc = plain(draft);
        flat = doc.roofs[roofId]!;
    }
    const shape = room.terrace!.part ? onRoof(doc, flat, z, polygon!) : roofOutline(doc, flat, z);
    if (!shape) return null;
    // one on the same place is replaced
    for (const r of terracesOn(doc, roofId)) if (!room.terrace!.part || !r.terrace!.part || pointInPolygon(centroid(r.polygon), shape.polygon)) delete draft.rooms[r.id];
    draft.rooms[id] = {...room, ...outline(shape)};
    return id;
}
const outline = ({polygon, holes}: {polygon: Pt[]; holes: Pt[][]}): Pick<Room, 'polygon' | 'holes'> => ({polygon: polygon.map(p => ({...p})), ...(holes.length ? {holes: holes.map(h => h.map(p => ({...p})))} : {})});

/** Takes a terrace away. With `restore` the roof is what it was before, when nothing else lies on it; the floor of a cut goes with the cut. */
export function removeTerrace(draft: HomeDoc, roomId: Id, restore = true): void {
    const terrace = draft.rooms[roomId]?.terrace;
    if (!terrace) return;
    delete draft.rooms[roomId];
    if (terrace.dormerId) delete draft.dormers[terrace.dormerId];
    else if (restore && terrace.roofId && !terracesOn(draft, terrace.roofId).length) restoreRoof(draft, terrace.roofId);
}

/** Does it lie on all there was of the roof? */
export const isWhole = (doc: HomeDoc, room: Room): boolean => !room.terrace?.part && !doc.roofs[room.terrace?.roofId ?? '']?.before?.rest?.length;
/** It takes the whole roof again. */
export function makeWhole(draft: HomeDoc, roomId: Id): void {
    const room = draft.rooms[roomId], doc = plain(draft), roof = doc.roofs[room?.terrace?.roofId ?? ''];
    if (!room?.terrace || !roof) return;
    delete room.terrace.part;
    if (roof.before?.rest?.length) shareRoof(draft, roof.id, wholeOf(doc, roof), deckOf(doc, doc.rooms[roomId]!)?.z ?? 0);
}
/** Another outline, by hand: what it leaves free is roof again, the former one or the flat one. */
export function setOutline(draft: HomeDoc, roomId: Id, polygon: readonly Pt[]): void {
    const doc = plain(draft), room = doc.rooms[roomId], roof = doc.roofs[room?.terrace?.roofId ?? ''], deck = room && deckOf(doc, room), own = draft.rooms[roomId];
    if (!room || !roof || !deck || !own?.terrace) return;
    if (roof.before && shareRoof(draft, roof.id, polygon, deck.z)) delete own.terrace.part;
    else own.terrace.part = true;
    const now = plain(draft), shape = own.terrace.part ? onRoof(now, roof, deck.z, polygon) : roofOutline(now, now.roofs[roof.id]!, deck.z), whole = roofOutline(now, now.roofs[roof.id]!, deck.z);
    if (!shape) return;
    if (own.terrace.part && whole && Math.abs(area(whole.polygon) - area(shape.polygon)) < 1e-3) delete own.terrace.part;
    putOutline(own, shape);
}
function putOutline(own: Room, shape: {polygon: Pt[]; holes: Pt[][]}): void {
    const next = outline(shape);
    own.polygon = next.polygon;
    if (next.holes) own.holes = next.holes;
    else delete own.holes;
}
export function setGuard(draft: HomeDoc, roomId: Id, change: Partial<Guard>): void {
    const room = draft.rooms[roomId];
    if (!room?.terrace) return;
    const guard: Guard = {kind: 'railing', ...room.terrace.guard, ...change};
    if (change.kind && change.kind !== (room.terrace.guard?.kind ?? 'railing')) { delete guard.style; if (!change.finish) delete guard.finish; }
    for (const k of Object.keys(guard) as (keyof Guard)[]) if (guard[k] === undefined) delete guard[k];
    room.terrace.guard = guard;
}

// ---------------------------------------------------------------- doors

/** Its windows with the one at `index` as a door, or as a window again; without any, a door is put in. */
export function withDoor(d: Dormer, on: boolean, index = 0): DormerWindow[] {
    const list = [...dormerWindows(d)], old = list[index];
    if (on && old?.door) return list;
    if (on) {
        const width = r4(Math.max(0.7, Math.min(1.6, d.width - 0.6)));
        if (old) { const {sill: _, ...w} = old; list[index] = {...w, width: Math.min(Math.max(w.width, 0.9), d.width), height: DOOR_HEIGHT, door: true}; }
        else list.push({...(list.length ? {id: newId('w')} : {}), width, height: DOOR_HEIGHT, sashes: width > 1.15 ? 2 : 1, door: true});
    } else if (old?.door) {
        const {door: _, sill: __, ...w} = old;
        list[index] = {...w, height: Math.min(1.1, w.height)};
    }
    return list;
}
/** A door in the front of a dormer: its first window becomes one, or one is put in. Without one (`on` false) a window is there again. */
export function setDormerDoor(draft: HomeDoc, dormerId: Id, on: boolean, index = 0): void {
    const d = draft.dormers[dormerId];
    if (d) putDormerWindows(d, withDoor(plain(d), on, index));
}
/** From a dormer to a cut in the same place, and back: a cut gets a door, a dormer a front that stands clear of the slope. */
export function setDormerKind(draft: HomeDoc, dormerId: Id, kind: Dormer['kind']): void {
    const d = draft.dormers[dormerId], doc = plain(draft), roof = d && doc.roofs[d.roofId], was = d?.kind;
    if (!d || !roof || was === kind) return;
    if (kind === 'cut') {
        const cut = newCut(doc, roof, d.edge, d.along, {width: d.width, setback: Math.max(CUT_FRONT, d.setback), id: dormerId});
        if (cut) { d.kind = 'cut'; d.setback = cut.setback; d.depth = cut.depth!; if (!dormerWindows(d).some(w => w.door)) setDormerDoor(draft, dormerId, true); }
        return;
    }
    d.kind = kind;
    d.pitch = dormerPitch(kind, roof.edges[d.edge]?.pitch ?? 38);
    delete d.depth;
    d.eave = r4(Math.max(d.eave, roof.eave + d.setback * Math.tan(((roof.edges[d.edge]?.pitch ?? 38) * Math.PI) / 180) + 1.1));
    if (dormerWindows(d).some(w => w.door)) raiseForDoor(draft, dormerId);
}
/** The front gets as high as its door needs, the roof itself stays as it is; a cut goes further into the slope. True: the door has its height now. */
export function raiseForDoor(draft: HomeDoc, dormerId: Id): boolean {
    const doc = plain(draft), room = doorRoom(doc, dormerId), d = draft.dormers[dormerId], body = dormerBody(doc, dormerId);
    if (!room || !d || !body?.frame || !body.step) return !room;
    if (d.kind === 'cut') d.depth = Math.ceil((body.frame.cut!.x1 - body.frame.cut!.x0 + (room.needs - room.has) / body.frame.m) * 100 - 1e-6) / 100;
    else d.eave = r4(room.needs + body.step.floor - body.level.elevation);
    return doorRoom(plain(draft), dormerId) === null;
}

// ---------------------------------------------------------------- cuts

/** A new cut in the slope of a roof, deep enough for a door at its back where the slope allows it. Null: this edge has no slope, or none high enough. */
export function newCut(doc: HomeDoc, roof: Roof, edge: number, along: number, o: {width?: number; depth?: number; setback?: number; id?: Id} = {}): Dormer | null {
    const level = levelOf(doc, roof.levelId), ef = level && edgeFrame(roof, edge, level.elevation);
    if (!level || !ef) return null;
    const a = roof.footprint[edge]!, b = roof.footprint[(edge + 1) % roof.footprint.length]!, length = dist(a, b), width = o.width ?? Math.min(3, Math.max(1, length - 1.6));
    const door: DormerWindow = {width: r4(Math.max(0.7, Math.min(1.8, width - 0.6))), height: DOOR_HEIGHT, sashes: width > 1.7 ? 2 : 1, door: true};
    const d: Dormer = {
        id: o.id ?? newId('dormer'), roofId: roof.id, edge, along: r4(Math.max(width / 2, Math.min(length - width / 2, along))), setback: r4(Math.max(CUT_FRONT, o.setback ?? 0.8)), width: r4(width),
        eave: 0, kind: 'cut', pitch: dormerPitch('cut', 0), window: door, depth: o.depth ?? CUT_DEPTH,
    };
    if (!dormerFrame(d, roof, level.elevation)) return null;
    if (o.depth === undefined) {
        const draft: HomeDoc = {...doc, dormers: {...doc.dormers, [d.id]: d}}, body = dormerBody(draft, d.id), room = body && doorRoom(draft, d.id);
        // no deeper than the ridge allows: there the door is lower, and the panel says so
        if (body?.frame && room) d.depth = r4(Math.min(ef.reach - 0.3 - d.setback, Math.ceil((d.depth! + (room.needs - room.has) / ef.m) * 20 - 1e-6) / 20));
    }
    return d;
}

// ---------------------------------------------------------------- what follows

/** Where the corners of an outline go when the edges of the roof under it move. */
function along(polygon: readonly Pt[], was: readonly Pt[], now: readonly Pt[], whole = true): Pt[] {
    if (was.length !== now.length) return [...polygon];
    const v = sub(now[0]!, was[0]!);
    if (whole && was.every((p, i) => dist(sub(now[i]!, p), v) < 1e-6)) return polygon.map(p => ({x: r4(p.x + v.x), y: r4(p.y + v.y)}));
    const n = was.length, line = (ring: readonly Pt[], i: number): {p: Pt; d: Pt} => ({p: ring[i]!, d: norm(sub(ring[(i + 1) % n]!, ring[i]!))});
    return polygon.map(p => {
        const on = was.flatMap((a, i) => (nearestOnSegment(p, a, was[(i + 1) % n]!).d < 0.02 ? [i] : []));
        if (!on.length) return {x: p.x, y: p.y};
        const a = line(now, on[0]!);
        if (on.length > 1) {
            const b = line(now, on[1]!), k = cross(a.d, b.d);
            if (Math.abs(k) > 1e-6) { const s = cross(sub(b.p, a.p), b.d) / k; return {x: r4(a.p.x + a.d.x * s), y: r4(a.p.y + a.d.y * s)}; }
        }
        const s = dot(sub(p, a.p), a.d);
        return {x: r4(a.p.x + a.d.x * s), y: r4(a.p.y + a.d.y * s)};
    });
}
const sameRing = (a: readonly Pt[], b: readonly Pt[]): boolean => a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i]!.x) < 1e-5 && Math.abs(p.y - b[i]!.y) < 1e-5);

/**
 * Store reconciler: a terrace goes along with the roof it lies on, a cut always has its floor, and what stands on either keeps standing on
 * it when its height changes. A house without them costs a look at the lists.
 */
export function followTerraces(draft: HomeDoc, before: HomeDoc): void {
    const rooms = Object.values(plain(draft.rooms)), dormers = Object.values(plain(draft.dormers));
    if (!rooms.some(r => r.terrace) && !dormers.some(d => d.kind === 'cut')) return;
    let doc = plain(draft);
    if (doc.rooms === before.rooms && doc.roofs === before.roofs && doc.walls === before.walls && doc.levels === before.levels && doc.dormers === before.dormers) return;
    for (const room of rooms) {
        const {terrace} = room;
        if (!terrace) continue;
        if (terrace.dormerId) {
            if (!doc.dormers[terrace.dormerId] || doc.dormers[terrace.dormerId]!.kind !== 'cut') delete draft.rooms[room.id];
            continue;
        }
        const roof = doc.roofs[terrace.roofId ?? ''], deck = deckOf(doc, room);
        if (!roof || !deck) { delete draft.rooms[room.id]; continue; }
        const was = before.roofs[roof.id], old = before.rooms[room.id];
        // pulled at itself: it takes more or less of the roof
        if (old && old.polygon !== room.polygon && was?.footprint === roof.footprint && !sameRing(old.polygon, turned(room.polygon, old.polygon))) {
            setOutline(draft, room.id, room.polygon);
            doc = plain(draft);
            continue;
        }
        const drawn = terrace.part && was && was.footprint !== roof.footprint && old ? along(room.polygon, was.footprint, roof.footprint) : room.polygon;
        const shape = terrace.part ? onRoof(doc, roof, deck.z, drawn) : roofOutline(doc, roof, deck.z);
        if (!shape) continue;
        // the same outline may begin at another corner
        const same = sameRing(shape.polygon, turned(room.polygon, shape.polygon)) && (room.holes?.length ?? 0) === shape.holes.length && shape.holes.every((h, i) => sameRing(h, room.holes![i]!));
        if (!same) putOutline(draft.rooms[room.id]!, shape);
    }
    // what the roof was before goes along with what it is now
    for (const roof of Object.values(doc.roofs)) {
        if (!roof.before) continue;
        let {footprint} = roof.before;
        const was = before.roofs[roof.id];
        if (!roof.before.rest?.length && was?.before && was.footprint !== roof.footprint && footprint.length === roof.footprint.length) footprint = roof.footprint;
        else for (const id of [roof.id, ...(roof.before.rest ?? [])]) {
            const a = before.roofs[id]?.footprint, b = doc.roofs[id]?.footprint;
            if (a && b && a !== b && before.roofs[roof.id]?.before) footprint = along(footprint, a, b, false);
        }
        if (footprint !== roof.before.footprint && before.roofs[roof.id]?.before?.footprint === roof.before.footprint) draft.roofs[roof.id]!.before!.footprint = footprint;
    }
    const steps = doorSteps(doc);
    for (const d of dormers) {
        if (d.kind !== 'cut') continue;
        const body = dormerBody(doc, d.id), fr = body?.frame, step = steps.get(d.id);
        if (!fr?.cut || !step) continue;
        const ring = inFront(fr, 0, d.width, fr.cut.x0 - fr.cut.x1, 0).map(p => ({x: r4(p.x), y: r4(p.y)})), polygon = signedArea(ring) > 0 ? ring : ring.toReversed(), room = terraceOfCut(doc, d.id);
        if (!room) {
            const id = newId('room');
            draft.rooms[id] = {id, levelId: step.levelId, name: t('terrace.loggia'), auto: false, polygon, floor: {...TERRACE_FLOOR}, ceiling: {...DEFAULTS.ceiling}, terrace: {dormerId: d.id}};
        } else {
            if (!sameRing(room.polygon, polygon)) draft.rooms[room.id]!.polygon = polygon;
            if (room.levelId !== step.levelId) draft.rooms[room.id]!.levelId = step.levelId;
        }
    }
    doc = plain(draft);
    // what stands on a terrace that gets higher or lower
    for (const room of Object.values(before.rooms)) {
        const now = doc.rooms[room.id];
        if (!room.terrace || !now?.terrace || now.levelId !== room.levelId) continue;
        const from = deckOf(before, room), to = deckOf(doc, now), e = levelOf(before, room.levelId)?.elevation, f = levelOf(doc, now.levelId)?.elevation;
        if (!from || !to || e === undefined || f === undefined) continue;
        const by = r4(to.z - f - (from.z - e));
        if (Math.abs(by) < 1e-4) continue;
        for (const i of onLevel(before.items, room.levelId)) {
            const x = doc.items[i.id];
            if (x && x.elevation === i.elevation && i.elevation > from.z - e - 0.02 && pointInPolygon(i, room.polygon)) draft.items[i.id]!.elevation = r4(i.elevation + by);
        }
    }
}
/** The same ring in the sense of the other one, beginning at the corner nearest to where that begins. */
function turned(ring: readonly Pt[], like: readonly Pt[], reach = 1e-4): Pt[] {
    const same = signedArea(ring) * signedArea(like) < 0 ? ring.toReversed() : [...ring], far = same.map(p => dist(p, like[0]!)), i = far.indexOf(Math.min(...far));
    return i > 0 && (reach >= 1 || far[i]! < reach) ? [...same.slice(i), ...same.slice(0, i)] : same;
}

/** Does the front of a dormer stand right at a terrace on the storey it opens onto? So far outside one looks. */
export function dormerAtTerrace(doc: HomeDoc, dormerId: Id): Room | null {
    const d = doc.dormers[dormerId], roof = d && doc.roofs[d.roofId], level = roof && levelOf(doc, roof.levelId), fr = level && d.kind !== 'cut' ? dormerFrame(d, roof, level.elevation) : null;
    if (!d || !fr) return null;
    const p = inFront(fr, d.width / 2, d.width / 2, -behindEdge(fr) - 0.3, 0)[0]!;
    return Object.values(doc.rooms).find(r => r.terrace?.roofId && !r.hidden && pointInPolygon(p, r.polygon)) ?? null;
}

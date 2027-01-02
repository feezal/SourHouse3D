// What can be done to anything that is selected: move, copy, remove, mirror, turn.
import {onSpan} from '../../geom/roof.ts';
import {add, boundsOf, dist, dot, leftOf, mul, norm, r4, rotate, roundPt, sub} from '../../geom/vec.ts';
import {itemType, reshaped, resolveParams} from '../../catalog/index.ts';
import {withSize, writeGrid, type Grid} from '../../catalog/grid.ts';
import {stairLayoutOf} from '../../geom/stairs.ts';
import {copyWindow, liftWindows, removeWindow, slideWindow} from './dormers.ts';
import {dormerFace, wishedPlaces} from '../../geom/dormer-windows.ts';
import {windowStorey} from '../../geom/roof-storeys.ts';
import type {ParamSpec} from '../../catalog/types.ts';
import {clone, COLLECTION, idFor, windowInDormer} from '../doc.ts';
import {entityOf} from '../store.ts';
import type {Asset, DormerWindowEntity, EntityBase, EntityKind, EntityRef, HomeDoc, Id, Item, Line, LineEnd, Opening, Pt, RefKind, Room, RoofWindow, StairSegment} from '../types.ts';
import {axisLength, isStraight, openingsOf, plainWall, plainWalls} from './lines.ts';
import {itemCorners} from './reshape.ts';
import {dropRoof} from './house.ts';
import {removeTerrace} from './terraces.ts';

type Rec = Record<Id, EntityBase & {levelId?: Id}>;
const recOf = (doc: HomeDoc, kind: EntityKind): Rec => doc[COLLECTION[kind]] as unknown as Rec;
/** Things that sit in another one, and the field that names it. */
const HOST = {opening: ['wallId', 'wall'], dormer: ['roofId', 'roof'], roofWindow: ['roofId', 'roof']} as const;
const isHosted = (k: RefKind): k is keyof typeof HOST => k in HOST;
/** They sit in a wall or a roof: turned, mirrored and set down somewhere else they are only together with it. */
export const sitsInAnother = (k: RefKind): boolean => isHosted(k) || k === 'dormerWindow';

/** The storey a thing is on, also for doors, windows and dormers. */
export function levelIdOf(doc: HomeDoc, ref: EntityRef): Id | undefined {
    const e = entityOf(doc, ref) as (EntityBase & {levelId?: Id; wallId?: Id; roofId?: Id; dormerId?: Id}) | undefined;
    // one in the attic is told and seen with the attic, whatever storey its roof was drawn on
    if (ref.kind === 'roofWindow') return e && windowStorey(doc, e as RoofWindow)?.level.id;
    if (e?.dormerId) return levelIdOf(doc, {kind: 'dormer', id: e.dormerId});
    return e?.levelId ?? (e?.wallId ? doc.walls[e.wallId]?.levelId : e?.roofId ? doc.roofs[e.roofId]?.levelId : undefined);
}

/** Removes the things and what sits in them. Locked ones stay. Returns how many went. */
export function remove(draft: HomeDoc, refs: readonly EntityRef[]): number {
    let n = 0;
    const gone = new Set<Id>();
    for (const {kind, id} of refs) {
        if (kind === 'dormerWindow') {
            if (!windowInDormer(draft, id)?.dormer.locked && removeWindow(draft, id)) n++;
            continue;
        }
        const e = recOf(draft, kind)[id];
        // a found room is there as long as its walls are
        if (!e || e.locked || (kind === 'room' && draft.rooms[id]!.auto)) continue;
        if (kind === 'wall') for (const o of openingsOf(draft, id)) delete draft.openings[o.id];
        if (kind === 'roof') dropRoof(draft, id);
        else if (kind === 'room' && draft.rooms[id]!.terrace) removeTerrace(draft, id);
        else delete recOf(draft, kind)[id];
        if (kind === 'item') gone.add(id);
        n++;
    }
    if (gone.size) leaveLines(draft, gone);
    return n;
}
/** Lines that ended at things which are gone stay where they are, with a free end. */
export function leaveLines(draft: HomeDoc, items: ReadonlySet<Id>): void {
    for (const l of Object.values(draft.lines)) for (const end of ['from', 'to'] as const) if (l[end] && items.has(l[end].item)) delete l[end];
}

/** Copied things, independent of the document they came from. */
export interface Clip { levelId: Id; entries: {kind: RefKind; entity: EntityBase}[]; /** pictures and models they show: another house does not have them */ assets?: Asset[] }

export function copyEntities(doc: HomeDoc, refs: readonly EntityRef[]): Clip {
    const all = new Map<Id, EntityKind>();
    const windows = refs.flatMap(r => (r.kind === 'dormerWindow' && !refs.some(q => q.kind === 'dormer' && r.id.startsWith(`${q.id}:`)) ? entityOf(doc, {kind: r.kind, id: r.id}) ?? [] : []));
    for (const r of refs) if (r.kind !== 'dormerWindow' && entityOf(doc, r) && !(r.kind === 'room' && doc.rooms[r.id]!.auto)) all.set(r.id, r.kind);
    for (const [kind, [field, host]] of Object.entries(HOST) as [keyof typeof HOST, readonly [string, EntityKind]][]) {
        for (const e of Object.values(recOf(doc, kind))) if (all.get((e as unknown as Record<string, Id>)[field]!) === host) all.set(e.id, kind);
    }
    const levels = refs.map(r => levelIdOf(doc, r));
    const items = [...all].filter(([, kind]) => kind === 'item').map(([id]) => doc.items[id]!);
    const shown = new Set(items.flatMap(i => [...(i.type.startsWith('asset:') ? [i.type.slice(6)] : []), ...Object.values(i.pictures ?? {}).map(p => p.asset)]));
    const assets = [...shown].flatMap(id => (doc.assets[id] ? [clone(doc.assets[id])] : []));
    return {levelId: levels.find(l => l !== undefined) ?? '', entries: [...[...all].map(([id, kind]) => ({kind, entity: clone(recOf(doc, kind)[id]!)})), ...windows.map(w => ({kind: 'dormerWindow' as const, entity: clone(w)}))], ...(assets.length ? {assets} : {})};
}

/** The ends of a copied line at the copies of its things; `now` says which those are. */
export function rehang(l: Line, now: (item: Id) => Id | undefined): void {
    for (const end of ['from', 'to'] as const) {
        const item = l[end] && now(l[end].item);
        if (item) l[end] = {...l[end]!, item};
        else delete l[end];
    }
}

/** New ids for everything on the clipboard; the same ones twice when the same copies are to be made again. */
export const clipIds = (clip: Clip): Map<Id, Id> => new Map(clip.entries.map(e => [e.entity.id, idFor(e.kind)]));

/** Puts copies into a storey, moved by `offset`. Doors and windows without their wall go next to the original. */
export function pasteEntities(draft: HomeDoc, clip: Clip, levelId: Id, offset: Pt = {x: 0, y: 0}, ids: ReadonlyMap<Id, Id> = clipIds(clip)): EntityRef[] {
    const out: EntityRef[] = [], free: EntityRef[] = [];
    for (const a of clip.assets ?? []) draft.assets[a.id] ??= clone(a);
    const entries = clip.entries.toSorted((p, q) => Number(isHosted(p.kind)) - Number(isHosted(q.kind)));
    for (const {kind, entity} of entries) {
        if (kind === 'dormerWindow') {
            const {id: was, dormerId, locked: _, hidden: __, ...w} = entity as DormerWindowEntity, d = draft.dormers[dormerId], from = windowInDormer(draft, was);
            // beside the first one; that may be gone, and be put back like this
            const made = d && !d.locked ? copyWindow(d, w, from ? wishedPlaces(from.dormer)[from.index]! : w.at ?? 0) : null;
            if (made) out.push(made);
            continue;
        }
        const id = ids.get(entity.id)!, copy = {...clone(entity), id} as unknown as Record<string, unknown>;
        delete copy.locked;
        // a terrace lies on the roof it was made for; a copy of it alone is a floor, and one of the roof has nothing beside it
        const on = copy.terrace as Room['terrace'];
        if (on) {
            const roof = ids.get(on.roofId ?? '');
            if (on.dormerId) continue;
            if (roof) copy.terrace = {...on, roofId: roof};
            else delete copy.terrace;
        }
        if (kind === 'roof') delete copy.before;
        if (isHosted(kind)) {
            const [field, host] = HOST[kind], old = copy[field] as Id, now = ids.get(old);
            if (now) copy[field] = now;
            else if (!recOf(draft, host)[old] || (kind === 'opening' && !placeBeside(draft, copy as unknown as Opening))) continue;
            else if (kind !== 'opening') copy.along = r4((copy.along as number) + (copy.width as number) + 0.3);
            if (!now) out.push({kind, id});
        } else {
            // there is one ground, whatever storey one looks at
            if (kind !== 'spot' && kind !== 'landline') copy.levelId = levelId;
            // copied without its thing the end is free: at the old one it would jump back to it
            if (kind === 'line') rehang(copy as unknown as Line, was => ids.get(was));
            out.push({kind, id});
            free.push({kind, id});
        }
        (recOf(draft, kind) as unknown as Record<Id, unknown>)[id] = copy;
    }
    if (offset.x || offset.y) translate(draft, free, offset);
    return out;
}
/** The nearest free place in the same wall, first further along it. */
function placeBeside(draft: HomeDoc, o: Opening): boolean {
    const w = draft.walls[o.wallId];
    if (!w) return false;
    const L = axisLength(plainWall(w)), gap = 0.3;
    const others = openingsOf(draft, o.wallId).filter(p => o.sill < p.sill + p.height && p.sill < o.sill + o.height);
    const fits = (pos: number) => pos - o.width / 2 >= 0 && pos + o.width / 2 <= L
        && others.every(p => Math.abs(p.pos - pos) >= (p.width + o.width) / 2 - 1e-6);
    const near = (g: number) => others.flatMap(p => [1, -1].map(s => p.pos + s * ((p.width + o.width) / 2 + g))).filter(fits)
        .toSorted((p, q) => Math.abs(p - o.pos) - Math.abs(q - o.pos) || q - p)[0];
    const best = near(gap) ?? near(0);
    if (best === undefined) return false;
    o.pos = r4(best);
    return true;
}

export function duplicate(draft: HomeDoc, refs: readonly EntityRef[], offset: Pt = {x: 0.5, y: 0.5}): EntityRef[] {
    const clip = copyEntities(draft, refs);
    return pasteEntities(draft, clip, clip.levelId, offset);
}

interface Change {
    point(p: Pt): Pt;
    /** applied to a clockwise rotation in degrees */
    turn(rotation: number): number;
    mirrored: boolean;
}

/** Another size from the catalogue: what hangs from its top keeps that in its place. */
export function resizeItem(x: Item, size: {w: number; d: number; h: number}): void {
    const type = itemType(x.type);
    if (type?.backStays) {
        const by = rotate({x: 0, y: (size.d - x.d) / 2}, x.rotation);
        Object.assign(x, roundPt({x: x.x + by.x, y: x.y + by.y}));
    }
    if (type?.hangs) x.elevation = Math.round(Math.max(0, x.elevation + x.h - size.h) * 1e4) / 1e4;
    Object.assign(x, size);
}

/**
 * One measure of a piece, as it was typed. A piece made of columns and rows changes these with it. Where its parts do not make that size nothing
 * is changed, and the nearest ones there are come back; null: done.
 */
export function sizeItemTo(x: Item, axis: 'w' | 'd' | 'h', value: number): number[] | null {
    const type = itemType(x.type);
    if (type?.oneSize) return Math.abs(value - x[axis]) < 5e-5 ? null : [x[axis]];
    if (!type?.grid) {
        x[axis] = value;
        return null;
    }
    const now = withSize(type, {w: x.w, d: x.d, h: x.h}, resolveParams(type, x.params), axis, value);
    if ('near' in now) return now.near;
    Object.assign(x, now.size);
    x.params = now.params;
    return null;
}

/** Other columns, rows or cells for a piece, and another depth (mm outside). It grows to the right and to the front: its left end and its back stay. */
export function regridItem(x: Item, grid: Grid, depth?: number): void {
    const type = itemType(x.type);
    if (!type?.grid) return;
    const from = resolveParams(type, x.params), now = reshaped(type, {w: x.w, d: x.d, h: x.h}, from, {...from, [type.grid.param]: writeGrid(grid)});
    const size = {...now.size, ...(depth === undefined ? {} : {d: r4(depth / 1000)})}, by = rotate({x: (size.w - x.w) / 2 * (x.mirrored ? -1 : 1), y: (size.d - x.d) / 2}, x.rotation);
    resizeItem(x, size);
    Object.assign(x, roundPt({x: x.x + by.x, y: x.y + by.y}));
    x.params = now.params;
}

/** Which of a type's parameters says left or right. */
export const sideParam = (type: string): ParamSpec | undefined => sideParams(type)[0];
const sideParams = (type: string): ParamSpec[] =>
    (itemType(type)?.params ?? []).filter(p => p.type !== 'grid').filter(p => p.type === 'select' && ['left', 'right'].every(v => p.options.some(o => o.value === v)));
/** The other way round: a type that has a left and a right one becomes the other one, everything else is mirrored. */
function flipSide(e: Item): void {
    const all = sideParams(e.type);
    if (!all.length) e.mirrored = !e.mirrored;
    // it was mirrored by hand before: that is undone, and nothing else
    else if (e.mirrored) delete e.mirrored;
    else for (const p of all) {
        const side = e.params?.[p.id] ?? p.default;
        if (side === 'left' || side === 'right') e.params = {...e.params, [p.id]: side === 'left' ? 'right' : 'left'};
    }
}

function transform(draft: HomeDoc, refs: readonly EntityRef[], c: Change): void {
    const put = (e: {x: number; y: number}) => Object.assign(e, roundPt(c.point({x: e.x, y: e.y})));
    const poly = (list: readonly Pt[]) => list.map(p => roundPt(c.point(p)));
    const angle = (e: {rotation: number}) => void (e.rotation = r4((((c.turn(e.rotation) % 360) + 360) % 360)));
    for (const ref of refs) {
        const {id} = ref;
        if (ref.kind === 'dormerWindow' || recOf(draft, ref.kind)[id]?.locked) continue;
        switch (ref.kind) {
            case 'wall': {
                const w = draft.walls[id];
                if (!w) break;
                [w.a, w.b] = poly([w.a, w.b]) as [Pt, Pt];
                if (!c.mirrored) break;
                if (w.sagitta) w.sagitta = -w.sagitta;
                const {finishLeft: l, finishRight: r} = w;
                if (r) w.finishLeft = r; else delete w.finishLeft;
                if (l) w.finishRight = l; else delete w.finishRight;
                for (const o of openingsOf(draft, id)) o.flipSide = !o.flipSide;
                break;
            }
            case 'item': {
                const e = draft.items[id];
                if (!e) break;
                put(e);
                angle(e);
                if (c.mirrored) flipSide(e);
                break;
            }
            case 'stair': {
                const e = draft.stairs[id];
                if (!e) break;
                put(e);
                angle(e);
                if (!c.mirrored) break;
                e.segments = e.segments.map((s): StairSegment => (s.type === 'turn' ? {...s, angle: -s.angle} : {...s}));
                e.railing = e.railing === 'left' ? 'right' : e.railing === 'right' ? 'left' : e.railing;
                break;
            }
            case 'room': {
                const e = draft.rooms[id];
                if (!e || e.auto) break;
                e.polygon = poly(e.polygon);
                if (e.holes) e.holes = e.holes.map(poly);
                break;
            }
            case 'zone': {
                const e = draft.zones[id];
                if (!e) break;
                e.polygon = poly(e.polygon);
                // it still rises to the same side of its outline
                if (e.slope) angle(e.slope);
                if (e.slope?.cross && c.mirrored) e.slope.cross = -e.slope.cross;
                break;
            }
            case 'roof':
                if (draft.roofs[id]) draft.roofs[id].footprint = poly(draft.roofs[id].footprint);
                break;
            case 'barrier':
                if (draft.barriers[id]) draft.barriers[id].points = poly(draft.barriers[id].points);
                break;
            case 'line': {
                const e = draft.lines[id];
                if (!e) break;
                // an end at a thing that stays where it is stays there too, the rest goes
                const stays = (end: LineEnd | undefined) => end && draft.items[end.item] && !refs.some(r => r.kind === 'item' && r.id === end.item && !draft.items[r.id]!.locked);
                const from = stays(e.from), to = stays(e.to), last = e.points.length - 1;
                e.points = e.points.map((p, i) => ((i === 0 && from) || (i === last && to) ? p : {...roundPt(c.point(p)), z: p.z}));
                break;
            }
            case 'spot':
                if (draft.spots[id]) draft.spots[id].at = roundPt(c.point(draft.spots[id].at));
                break;
            case 'landline':
                if (draft.landlines[id]) draft.landlines[id].points = draft.landlines[id].points.map(p => ({...roundPt(c.point(p)), z: p.z}));
                break;
            case 'dimension': {
                const e = draft.dimensions[id];
                if (!e) break;
                [e.a, e.b] = poly([e.a, e.b]) as [Pt, Pt];
                if (c.mirrored) e.offset = -e.offset;
                break;
            }
            case 'underlay': {
                const e = draft.underlays[id];
                if (!e) break;
                put(e);
                if (!c.mirrored) angle(e);
                break;
            }
            default:
        }
    }
}

/** Moves things as they are, without anything following. Doors and windows slide along their wall, dormers along the eaves. */
export function translate(draft: HomeDoc, refs: readonly EntityRef[], v: Pt): void {
    transform(draft, refs, {point: p => add(p, v), turn: r => r, mirrored: false});
    for (const {kind, id} of refs) {
        if (kind === 'dormerWindow') {
            const x = windowInDormer(draft, id), r = x && draft.roofs[x.dormer.roofId], a = r?.footprint[x!.dormer.edge], b = r?.footprint[(x!.dormer.edge + 1) % r.footprint.length];
            if (!x || !a || !b || x.dormer.locked || refs.some(q => q.kind === 'dormer' && q.id === x.dormer.id)) continue;
            // to the right for whoever stands before the eaves
            const right = mul(norm(sub(b, a)), inwards(r.footprint) ? -1 : 1);
            slideWindow(draft, id, dot(v, right));
            continue;
        }
        if (recOf(draft, kind)[id]?.locked) continue;
        if (kind === 'opening') {
            const o = draft.openings[id], w = o && draft.walls[o.wallId];
            if (!o || !w || refs.some(r => r.kind === 'wall' && r.id === o.wallId)) continue;
            const d = norm(sub(w.b, w.a)), L = axisLength(plainWall(w));
            o.pos = r4(Math.max(o.width / 2, Math.min(L - o.width / 2, o.pos + v.x * d.x + v.y * d.y)));
        } else if (kind === 'dormer' || kind === 'roofWindow') {
            const e = kind === 'dormer' ? draft.dormers[id] : draft.roofWindows[id], roof = e && draft.roofs[e.roofId];
            if (!e || !roof || refs.some(r => r.kind === 'roof' && r.id === e.roofId)) continue;
            const a = roof.footprint[e.edge]!, b = roof.footprint[(e.edge + 1) % roof.footprint.length]!, d = norm(sub(b, a));
            e.along = r4(onSpan(roof, e.edge, e.along + v.x * d.x + v.y * d.y, e.width));
            // pushed up the slope: against the eaves' outer side is inwards
            const up = -(v.x * leftOf(d).x + v.y * leftOf(d).y) * (inwards(roof.footprint) ? 1 : -1);
            if ('setback' in e) {
                // a dormer keeps its height above the tiles when it goes up the slope
                const to = r4(Math.max(0, e.setback + up));
                const by = (to - e.setback) * Math.tan((roof.edges[e.edge]?.pitch ?? 0) * Math.PI / 180);
                e.eave = r4(e.eave + by);
                liftWindows(e, by);
                e.setback = to;
            }
        }
    }
}
/** A footprint that runs clockwise on the plan has its inside on the right of every edge. */
function inwards(poly: readonly Pt[]): boolean {
    let s = 0;
    poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length]!;
        s += a.x * b.y - b.x * a.y;
    });
    return s > 0;
}

/** Every point that says how big a thing is on the plan. */
export function pointsOf(doc: HomeDoc, ref: EntityRef): Pt[] {
    switch (ref.kind) {
        case 'wall': {
            const w = doc.walls[ref.id];
            if (!w) return [];
            const n = mul(leftOf(norm(sub(w.b, w.a))), w.thickness / 2);
            return [add(w.a, n), sub(w.a, n), add(w.b, n), sub(w.b, n)];
        }
        case 'item': return doc.items[ref.id] ? itemCorners(doc.items[ref.id]!) : [];
        case 'room': return doc.rooms[ref.id]?.polygon ?? [];
        case 'roof': return doc.roofs[ref.id]?.footprint ?? [];
        case 'zone': return doc.zones[ref.id]?.polygon ?? [];
        case 'barrier': return doc.barriers[ref.id]?.points ?? [];
        case 'line': return doc.lines[ref.id]?.points ?? [];
        case 'spot': return doc.spots[ref.id] ? [doc.spots[ref.id]!.at] : [];
        case 'landline': return doc.landlines[ref.id]?.points ?? [];
        case 'dimension': return doc.dimensions[ref.id] ? [doc.dimensions[ref.id]!.a, doc.dimensions[ref.id]!.b] : [];
        case 'stair': {
            // a folding one is where its hatch is, folded out or not
            const l = doc.stairs[ref.id] && stairLayoutOf(doc, doc.stairs[ref.id]!);
            return l ? l.hatch ?? l.outline : [];
        }
        case 'underlay': return doc.underlays[ref.id] ? [{x: doc.underlays[ref.id]!.x, y: doc.underlays[ref.id]!.y}] : [];
        case 'opening': {
            const o = doc.openings[ref.id], w = o && doc.walls[o.wallId];
            return w ? [add(w.a, mul(norm(sub(w.b, w.a)), o.pos))] : [];
        }
        case 'dormerWindow': {
            const x = windowInDormer(doc, ref.id), f = x && dormerFace(doc, x.dormer.id), b = f?.places[x!.index]?.built;
            return f && b ? [add(f.mid, mul(f.right, b.at))] : [];
        }
        default: return [];
    }
}
export function centreOf(doc: HomeDoc, refs: readonly EntityRef[]): Pt {
    const b = boundsOf(refs.flatMap(r => pointsOf(doc, r)));
    return b ? {x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2} : {x: 0, y: 0};
}

/** Mirrors at an upright ('x': left becomes right) or level ('y') line through `centre` (default: the middle of the things). */
export function mirror(draft: HomeDoc, refs: readonly EntityRef[], axis: 'x' | 'y', centre: Pt = centreOf(draft, refs)): void {
    transform(draft, refs, axis === 'x'
        ? {point: p => ({x: 2 * centre.x - p.x, y: p.y}), turn: r => -r, mirrored: true}
        : {point: p => ({x: p.x, y: 2 * centre.y - p.y}), turn: r => 180 - r, mirrored: true});
}

/** Turns clockwise on the plan. */
export function turn(draft: HomeDoc, refs: readonly EntityRef[], degrees: number, centre: Pt = centreOf(draft, refs)): void {
    transform(draft, refs, {point: p => add(centre, rotate(sub(p, centre), degrees)), turn: r => r + degrees, mirrored: false});
}

/** The wall faces these points lie against: a point of each, and the way it looks. */
function touched(doc: HomeDoc, levelId: Id, pts: readonly Pt[]): {p: Pt; n: Pt}[] {
    const NEAR = 0.01, out: {p: Pt; n: Pt}[] = [];
    for (const w of plainWalls(doc, levelId)) {
        if (!isStraight(w)) continue;
        const d = norm(sub(w.b, w.a)), l = dist(w.a, w.b), along = pts.map(p => dot(sub(p, w.a), d));
        if (Math.min(...along) > l - NEAR || Math.max(...along) < NEAR) continue;
        for (const n of [leftOf(d), mul(leftOf(d), -1)]) {
            const p = add(w.a, mul(n, w.thickness / 2));
            // two that are square to each other can both be kept; of opposite or crooked ones only the first
            const both = out.every(o => Math.abs(dot(o.n, n)) < 0.01 || dot(o.n, n) > 0.99);
            if (both && Math.abs(Math.min(...pts.map(q => dot(sub(q, p), n)))) < NEAR) out.push({p, n});
        }
    }
    return out;
}
/** Turns a stair about its middle. The walls it stood against it stands against afterwards, with whatever side is there then. */
export function turnStair(draft: HomeDoc, id: Id, degrees: number): void {
    const s = draft.stairs[id], ref: EntityRef = {kind: 'stair', id};
    if (!s || s.locked) return;
    const faces = touched(draft, s.levelId, pointsOf(draft, ref));
    turn(draft, [ref], degrees);
    for (const {p, n} of faces) translate(draft, [ref], mul(n, -Math.min(...pointsOf(draft, ref).map(q => dot(sub(q, p), n)))));
}

// Roof terraces as the assistant asks for them: on which roof, up to where, with which guard and through which dormer one gets there. What it
// answers is measured from what was built, and a roof that was pieced together gives way to one sound one. Pure.
import {doorSteps} from '../geom/door-steps.ts';
import {dormerDoors} from '../geom/dormer-doors.ts';
import {doorRoom} from '../geom/dormer-windows.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {openingPlace} from '../geom/openings.ts';
import {outlineRings} from '../geom/outside.ts';
import {region, trianglesArea} from '../geom/region.ts';
import {hasDoor} from '../geom/roof.ts';
import {levelRooms} from '../geom/rooms.ts';
import {deckOf, guardHeight, guardLine, housesBeside, isFlatRoof, joined, onRoof} from '../geom/terraces.ts';
import {add, area, centroid, dist, dot, leftOf, mul, norm, pointInPolygon, r4, signedArea, sub} from '../geom/vec.ts';
import {canBeTerrace, dropRoof, itemCorners, makeTerrace, raiseForDoor, remove, setDormerDoor, setGuard, setOutline, wholeOf} from '../model/commands/index.ts';
import {levelOf} from '../model/doc.ts';
import type {EntityRef, Finish, Guard, HomeDoc, Id, Pt, Roof, Room} from '../model/types.ts';
import {areaText, at, finishText, n, said} from './describe.ts';
import type {Bench} from './operations.ts';
import {Problem, type Refs} from './refs.ts';

/** beside a door the railing stands clear of its frame */
const BESIDE = 0.15;
export type Towards = 'left' | 'right' | 'top' | 'bottom';
const WAY: Record<Towards, Pt> = {left: {x: -1, y: 0}, right: {x: 1, y: 0}, top: {x: 0, y: -1}, bottom: {x: 0, y: 1}};

/** How high, on what, with which guard: for the room in the description of the house and as the answer of the operation. */
export function terraceText(doc: HomeDoc, room: Room, refs: Refs): string {
    const deck = deckOf(doc, room), level = levelOf(doc, room.levelId), t = room.terrace;
    if (!t || !deck || !level) return '';
    const line = guardLine(doc, room, deck.z), g = t.guard, long = line.free.reduce((s, e) => s + e.points.reduce((l, p, i) => { const q = e.points[i + 1] ?? (e.closed ? e.points[0] : undefined); return l + (q ? dist(p, q) : 0); }, 0), 0);
    const roof = t.roofId ? doc.roofs[t.roofId] : undefined, rest = (roof?.before?.rest ?? []).filter(id => doc.roofs[id]).map(id => refs.name('roof', id)), up = r4(deck.z - level.elevation);
    return `${t.dormerId ? `; floor of the cut ${refs.name('dormer', t.dormerId)}` : `; roof terrace on ${refs.name('roof', t.roofId!)}${rest.length ? `, beside it the former roof goes on as ${rest.join(', ')}` : t.part ? ', on a part of it' : ''}`}, surface ${
        Math.abs(up) < 5e-4 ? 'level with this floor' : `${n(Math.abs(up))} ${up > 0 ? 'above' : 'below'} this floor`}, guard ${g?.kind ?? 'railing'} ${n(guardHeight(g))} high${g?.finish ? ` ${finishText(g.finish)}` : ''}${g?.kind === 'none' ? '' : !line.free.length ? ', none needed: what stands around it is as high' : `, ${n(Math.round(long * 100) / 100)} m of it along the free edges`}`;
}
/** What is missing for a dormer's door; '' when it has its height. */
export function doorText(doc: HomeDoc, id: Id): string {
    const room = doorRoom(doc, id), cut = doc.dormers[id]?.kind === 'cut', own = doc.roofs[doc.dormers[id]?.roofId ?? ''], up = (levelOf(doc, own?.levelId ?? '')?.elevation ?? 0) - (doorSteps(doc).get(id)?.floor ?? 0);
    return !room ? '' : cut ? `the slope is ${n(Math.floor(room.has * 100) / 100)} high over its back wall and the door of ${n(room.door)} needs ${n(room.needs)}: more depth, or raise_front`
        : `its front is ${n(Math.floor((room.has - up) * 100 + 1e-6) / 100)} high and the door of ${n(room.door)} needs front_height ${n(r4(room.needs - up))}: raise_front does that, the pitches stay`;
}

/** The roof that is meant: the one named, or the lowest over the place. */
function roofFor(b: Bench, name: string | undefined, p: Pt | null): Roof {
    if (name !== undefined) return b.doc.roofs[b.refs.get(b.doc, 'roof', name)]!;
    if (!p) throw new Problem('say where: roof, at, or terrace for one that is there');
    const ground = groundRoofs(b.doc), top = (r: Roof): number => (levelOf(b.doc, r.levelId)?.elevation ?? 0) + r.eave;
    const all = Object.values(b.doc.roofs).filter(r => !ground.has(r.id) && !r.hidden && pointInPolygon(p, r.footprint)).toSorted((q, r) => top(q) - top(r));
    if (!all[0]) throw new Problem(`there is no roof over ${at(p)}`);
    return all[0];
}

/** The outline up to a line: `side` is where it stops short, `beside` what it stops at, or `length` how far it goes from the other end. */
function shortOf(b: Bench, roof: Roof, side: Towards, beside: string | undefined, length: number | undefined): Pt[] {
    const whole = wholeOf(b.doc, roof), level = levelOf(b.doc, roof.levelId)!, z = level.elevation + level.height + 0.3, free = onRoof(b.doc, {...roof, footprint: whole}, z, whole)?.polygon ?? whole, s = signedArea(whole) > 0 ? 1 : -1;
    // along the edge of the roof that looks there, also when the house stands askew on the plan
    const out = whole.map((p, i) => { const q = whole[(i + 1) % whole.length]!; return {n: mul(leftOf(norm(sub(q, p))), s), l: dist(p, q)}; }).filter(e => dot(e.n, WAY[side]) > 0.7).toSorted((e, f) => f.l - e.l)[0]?.n ?? WAY[side];
    const far = free.map(p => dot(p, out)), from = Math.min(...far), to = Math.max(...far);
    let end: number;
    if (length !== undefined) end = from + length;
    else {
        const r = b.refs.find(b.doc, beside!), ends: number[] = [];
        const clear = (c: Pt, half: number, along: Pt): void => { const h = Math.abs(dot(along, out)) * half; ends.push(dot(c, out) + h + BESIDE); };
        if (r.kind === 'dormer') {
            const doors = [...dormerDoors(b.doc).values()].filter(d => d.dormerId === r.id);
            if (!doors.length) throw new Problem(`${beside} has no door it could end beside; name it in door_in too, or give length`);
            for (const d of doors) { const q = openingPlace(d.opening, d.wall); clear(q.p, q.width / 2, q.dir); }
        } else if (r.kind === 'opening') {
            const o = b.doc.openings[r.id]!, q = openingPlace(o, b.doc.walls[o.wallId]!);
            clear(q.p, q.width / 2, q.dir);
        } else if (r.kind === 'wall') {
            const w = b.doc.walls[r.id]!;
            if (Math.abs(dot(norm(sub(w.b, w.a)), out)) > 0.3) throw new Problem(`${beside} does not run across the terrace, so it cannot end there; give length`);
            ends.push(dot(w.a, out) + w.thickness / 2);
        } else throw new Problem(`a terrace can end beside a dormer, a door, a window or a wall, and ${beside} is a ${r.kind}; give length`);
        end = Math.max(...ends);
    }
    if (end < from + 0.5 || end > to + 1e-6) throw new Problem(`it would end ${n(r4(end - from))} m from its other end, and the roof there is ${n(r4(to - from))} m long`);
    const u = leftOf(out), across = free.map(p => dot(p, u)), [lo, hi] = [Math.min(...across) - 1, Math.max(...across) + 1], put = (d: number, v: number): Pt => { const q = add(mul(out, d), mul(u, v)); return {x: r4(q.x), y: r4(q.y)}; };
    // at the end of the roof it is all of it
    return to - end < 0.02 ? [put(from - 1, lo), put(to + 1, lo), put(to + 1, hi), put(from - 1, hi)] : [put(from - 1, lo), put(end, lo), put(end, hi), put(from - 1, hi)];
}

export interface TerraceWish {
    terrace?: string; roof?: string; at?: Pt; points?: Pt[]; short_of?: Towards; beside?: string; length?: number;
    guard?: Guard['kind']; guard_height?: number; guard_finish?: Finish; floor?: Finish; build_up?: number; name?: string; door_in?: string[]; raise_front?: boolean;
}
/** The whole wish in one step; returns the room and what came of it. */
export function layTerrace(b: Bench, a: TerraceWish): {id: Id; text: string} {
    if (a.points && a.short_of) throw new Problem('give points or short_of, not both');
    if (!a.short_of && (a.beside !== undefined || a.length !== undefined)) throw new Problem('beside and length need short_of: the side on which the terrace stops');
    if (a.short_of && (a.beside === undefined) === (a.length === undefined)) throw new Problem('short_of needs beside or length, one of them');
    const named = a.terrace === undefined ? undefined : b.doc.rooms[b.refs.get(b.doc, 'room', a.terrace)]!;
    if (named && !named.terrace) throw new Problem(`${a.terrace} is a room, no terrace`);
    const cut = named?.terrace?.dormerId, roof = cut ? null : named ? b.doc.roofs[named.terrace!.roofId!]! : roofFor(b, a.roof, a.at ?? null);
    if (cut && (a.points || a.short_of)) throw new Problem('the floor of a cut is as large as the cut: set_dormer width, depth, setback');
    const fit: boolean = !roof || canBeTerrace(b.doc, roof);
    if (roof && !fit) throw new Problem(`${b.refs.name('roof', roof.id)} cannot carry a terrace: it is ${roof.locked ? 'locked' : 'a ramp on the ground'}`);
    const was = roof && !isFlatRoof(roof), before = b.doc, doors = (a.door_in ?? []).map(s => b.refs.get(b.doc, 'dormer', s));
    // the doors first: the terrace may end beside one
    if (doors.length) b.change(d => doors.forEach(id => { if (!hasDoor(d.dormers[id]!)) setDormerDoor(d, id, true); }));
    const there = named ?? Object.values(b.doc.rooms).find(r => r.terrace?.roofId === roof!.id && (!r.terrace.part || !a.at || pointInPolygon(a.at, r.polygon)));
    const polygon = a.points ?? (a.short_of ? shortOf(b, roof!, a.short_of, a.beside, a.length) : undefined);
    const guard = {...(a.guard ? {kind: a.guard} : {}), ...(a.guard_height === undefined ? {} : {height: a.guard_height}), ...(a.guard_finish ? {finish: a.guard_finish} : {})};
    let id = there?.id ?? null;
    b.change(d => {
        if (there && polygon) setOutline(d, there.id, polygon);
        else if (!there) id = makeTerrace(d, roof!.id, polygon ? {polygon} : {});
        const r = id ? d.rooms[id] : undefined;
        if (!r) return;
        if (Object.keys(guard).length) setGuard(d, r.id, guard);
        if (a.floor) r.floor = a.floor;
        if (a.build_up !== undefined) r.terrace!.buildUp = a.build_up;
        if (a.name !== undefined) r.name = a.name;
    });
    const room = id ? b.doc.rooms[id] : undefined;
    if (!room || !id) { b.doc = before; throw new Problem('there is no room for a terrace there: the outline has to lie on the roof and out of the house'); }
    const raised = a.raise_front ? doors.filter(d => doorRoom(b.doc, d)) : [], fronts = raised.map(d => b.doc.dormers[d]!.eave);
    if (raised.length) b.change(d => raised.forEach(x => raiseForDoor(d, x)));
    const told = raised.map((d, i) => `the front of ${b.refs.name('dormer', d)} went up from ${n(fronts[i]!)} to ${n(b.doc.dormers[d]!.eave)}`);
    for (const {dormerId, opening: o, floor} of dormerDoors(b.doc).values()) if (doors.includes(dormerId)) {
        const own = levelOf(b.doc, b.doc.roofs[b.doc.dormers[dormerId]!.roofId]!.levelId)!.elevation;
        told.push(`door in ${b.refs.name('dormer', dormerId)} ${n(r4(o.width))}×${n(r4(o.height))}, threshold ${n(r4(own + o.sill - floor))} above the floor inside`);
    }
    for (const d of doors) {
        const name = b.refs.name('dormer', d), short = doorText(b.doc, d), step = doorSteps(b.doc).get(d), deck = deckOf(b.doc, room);
        if (short) b.note(`the door in ${name} is not as high as it should be: ${short}`);
        if (!step?.outside || !deck || Math.abs(step.outside.z - deck.z) > 1e-3) b.note(`the door in ${name} does not open onto this terrace: it is not in front of that dormer`);
    }
    const now = roof && b.doc.roofs[roof.id];
    return {id, text: [
        `${said(room.name)} ${areaText(b.doc, room)} ${room.polygon.map(at).join(' ')}${terraceText(b.doc, room, b.refs)}`, ...(was && now?.before ? [`${b.refs.name('roof', roof.id)} is flat under it now and comes back when the terrace is removed`] : []), ...told,
    ].join('; ')};
}

/**
 * A roof that was put together from pieces: they go, and what they covered is the outline for a new one: the part of their storey nothing
 * stands on, as the walls give it, or else what they covered together, out of the house.
 */
export function oldRoof(b: Bench, names: readonly string[]): {refs: EntityRef[]; levelId: Id; outline: Pt[] | null} {
    const refs = names.map(s => b.refs.find(b.doc, s)), wrong = refs.findIndex(r => !['roof', 'item', 'barrier', 'room', 'zone'].includes(r.kind) || (r.kind === 'room' && b.doc.rooms[r.id]!.auto));
    if (wrong >= 0) throw new Problem(`${names[wrong]} is a ${refs[wrong]!.kind}: replaces takes roofs, things (blocks), railings and terraces`);
    const roofs = refs.flatMap(r => (r.kind === 'roof' ? [b.doc.roofs[r.id]!] : [])), things = refs.flatMap(r => (r.kind === 'item' ? [b.doc.items[r.id]!] : []));
    if (!roofs.length && !things.length) throw new Problem('replaces names no piece of a roof');
    const count = new Map<Id, number>();
    for (const r of roofs) count.set(r.levelId, (count.get(r.levelId) ?? 0) + 1);
    const levelId = [...count].toSorted((p, q) => q[1] - p[1])[0]?.[0] ?? things[0]!.levelId, level = levelOf(b.doc, levelId)!, pieces = roofs.length ? roofs.map(r => r.footprint) : things.map(i => itemCorners(i));
    const houses = housesBeside(b.doc, level.elevation + level.height + 0.3).filter(h => !levelRooms(b.doc, levelId).exteriors.includes(h));
    const free = outlineRings(region([levelRooms(b.doc, levelId).exteriors, ...houses.map(h => [h])], i => i[0]! && !i.slice(1).some(Boolean))).filter(r => area(r) > 0.5);
    const on = (ring: readonly Pt[]): number => { const t = region([[ring], ...pieces.map(p => [p])], i => i[0]! && i.slice(1).some(Boolean)); return trianglesArea(t); };
    const best = free.map(r => ({r, on: on(r)})).filter(x => x.on > 0.25 * area(x.r)).toSorted((p, q) => q.on - p.on)[0]?.r;
    return {refs: refs as EntityRef[], levelId, outline: (best ?? joined(pieces))?.map(p => ({x: r4(p.x), y: r4(p.y)})) ?? null};
}
/** They go; what is left of other pieces over the same place is told. */
export function takeAway(b: Bench, refs: readonly EntityRef[], outline: readonly Pt[], levelId: Id): void {
    const gone = Object.values(b.doc.dormers).filter(d => refs.some(r => r.id === d.roofId)).length + Object.values(b.doc.roofWindows).filter(w => refs.some(r => r.id === w.roofId)).length;
    let count = 0;
    b.change(d => { for (const r of refs) if (r.kind === 'roof') { if (d.roofs[r.id]) { dropRoof(d, r.id); count++; } } else count += remove(d, [r]); });
    if (gone) b.note(`${gone} dormers or roof windows on the old pieces went with them`);
    if (count < refs.length) b.note(`${refs.length - count} of the pieces stayed: locked, or gone with the others already`);
    const level = levelOf(b.doc, levelId)!, top = level.elevation + level.height, still = [
        ...Object.values(b.doc.roofs).filter(r => r.levelId === levelId && pointInPolygon(centroid(r.footprint), outline)).map(r => b.refs.name('roof', r.id)),
        ...Object.values(b.doc.items).filter(i => /^(block|cylinder)$/.test(i.type) && pointInPolygon(i, outline) && (levelOf(b.doc, i.levelId)?.elevation ?? 0) + i.elevation > top - 0.6).map(i => b.refs.name('item', i.id)),
    ];
    if (still.length) b.note(`over the same place there ${still.length > 1 ? 'are' : 'is'} still ${still.join(', ')}: if they belong to the old roof, remove them`);
}

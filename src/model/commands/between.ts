// Taking things over from another house: exactly as they are there, with new ids, into a storey of this one.
import {add, r4, roundPt} from '../../geom/vec.ts';
import {clone, newId, onLevel} from '../doc.ts';
import type {Asset, EntityKind, EntityRef, HomeDoc, Id, Pt, Room} from '../types.ts';
import {clipIds, copyEntities, pasteEntities, remove} from './edit.ts';

/** What of a storey can be taken over by itself. Doors and windows come with their walls, dormers and roof windows with their roof. */
export const PARTS = ['walls', 'roof', 'stairs', 'things', 'ground', 'fences', 'lines'] as const;
export type Part = (typeof PARTS)[number];
const KINDS: Record<Part, readonly EntityKind[]> = {walls: ['wall', 'room'], roof: ['roof'], stairs: ['stair'], things: ['item'], ground: ['zone'], fences: ['barrier'], lines: ['line']};
const COLLECTIONS = {wall: 'walls', room: 'rooms', roof: 'roofs', stair: 'stairs', item: 'items', zone: 'zones', barrier: 'barriers', line: 'lines'} as const;

export const partsOn = (doc: HomeDoc, levelId: Id, parts: readonly Part[]): EntityRef[] => parts.flatMap(p => KINDS[p]).flatMap(kind =>
    onLevel(doc[COLLECTIONS[kind as keyof typeof COLLECTIONS]] as Record<Id, {id: Id; levelId: Id}>, levelId).map(({id}) => ({kind, id})));

/** Takes these parts of a storey away, also the rooms that would lend their names to the new ones. Gives back how many locked things stay. */
export function clearParts(draft: HomeDoc, levelId: Id, parts: readonly Part[]): number {
    const refs = partsOn(draft, levelId, parts), auto = refs.filter(r => r.kind === 'room' && draft.rooms[r.id]!.auto);
    const rest = refs.filter(r => !auto.includes(r)), gone = remove(draft, rest);
    for (const r of auto) delete draft.rooms[r.id];
    return rest.length - gone;
}

/** The models and the pictures that things of another house show; their bytes have to be here before the things come. */
export const assetsOf = (source: HomeDoc, items: readonly Id[]): Asset[] => [...new Set(items.flatMap(id => {
    const it = source.items[id];
    return it ? [...(it.type.startsWith('asset:') ? [it.type.slice(6)] : []), ...Object.values(it.pictures ?? {}).map(p => p.asset)] : [];
}))].flatMap(id => source.assets[id] ?? []);

/**
 * Copies these things of `source` into a storey of the draft. `rooms`: names and finishes of the rooms between the walls come along.
 * Gives back what each thing is called now; what could not come (a window without its wall) is not in there.
 */
export function takeOver(draft: HomeDoc, source: HomeDoc, refs: readonly EntityRef[], levelId: Id, offset: Pt = {x: 0, y: 0}): Map<Id, Id> {
    const clip = copyEntities(source, refs), ids = clipIds(clip);
    pasteEntities(draft, clip, levelId, offset, ids);
    // found rooms are no things to copy; put here as they are there, they are found again with their names and floors
    for (const r of refs) {
        const room = r.kind === 'room' ? source.rooms[r.id] : undefined;
        if (!room?.auto) continue;
        const id = newId('room'), moved = (ring: readonly Pt[]) => ring.map(p => roundPt(add(p, offset)));
        draft.rooms[id] = {...clone(room), id, levelId, polygon: moved(room.polygon), ...(room.holes ? {holes: room.holes.map(moved)} : {})} as Room;
        ids.set(r.id, id);
    }
    const there = (id: Id): boolean => [draft.walls, draft.openings, draft.rooms, draft.roofs, draft.dormers, draft.roofWindows, draft.stairs, draft.items, draft.zones, draft.barriers, draft.lines, draft.dimensions, draft.underlays].some(rec => id in rec);
    return new Map([...ids].filter(([, now]) => there(now)));
}

/** Does a wall of `source` lie on one that stands on this storey already? Two in the same place are never meant. */
export function wallsCollide(doc: HomeDoc, levelId: Id, source: HomeDoc, refs: readonly EntityRef[], offset: Pt): boolean {
    const here = onLevel(doc.walls, levelId);
    return refs.some(r => {
        const w = r.kind === 'wall' ? source.walls[r.id] : undefined;
        if (!w) return false;
        const a = add(w.a, offset), b = add(w.b, offset), long = Math.hypot(b.x - a.x, b.y - a.y) || 1, u = {x: (b.x - a.x) / long, y: (b.y - a.y) / long};
        return here.some(h => {
            const at = [h.a, h.b].map(p => ({along: (p.x - a.x) * u.x + (p.y - a.y) * u.y, off: Math.abs((p.x - a.x) * u.y - (p.y - a.y) * u.x)}));
            const from = Math.min(at[0]!.along, at[1]!.along), to = Math.max(at[0]!.along, at[1]!.along);
            return at.every(x => x.off < 0.05) && r4(Math.min(to, long) - Math.max(from, 0)) > 0.05;
        });
    });
}

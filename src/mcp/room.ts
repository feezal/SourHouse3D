// One room in words and numbers: its walls, the doors and windows in them and what stands in it. A storey is more than a small model can keep in mind.
import {facts, said} from '../assistant/describe.ts';
import {Problem, type Refs} from '../assistant/refs.ts';
import {openingPlace} from '../geom/openings.ts';
import {dist, lerp, nearestOnSegment, pointInPolygon} from '../geom/vec.ts';
import {plainWalls} from '../model/commands/index.ts';
import {levelOf, onLevel} from '../model/doc.ts';
import type {HomeDoc, Pt, Room} from '../model/types.ts';

/** The room of this short name or name. */
export function roomNamed(doc: HomeDoc, refs: Refs, words: string): Room {
    const known = refs.thing(words.trim()), all = Object.values(doc.rooms);
    if (known?.kind === 'room' && doc.rooms[known.id]) return doc.rooms[known.id]!;
    const want = words.trim().toLowerCase(), same = all.filter(r => r.name.trim().toLowerCase() === want), near = same.length ? same : all.filter(r => want.length > 2 && r.name.toLowerCase().includes(want));
    if (near.length === 1) return near[0]!;
    const list = (rooms: readonly Room[]): string => rooms.slice(0, 40).map(r => `${refs.name('room', r.id)} ${said(r.name)} on ${said(levelOf(doc, r.levelId)?.name ?? '')}`).join(', ');
    throw new Problem(near.length ? `several rooms are called that: ${list(near)}. Say which with its short name` : `there is no room ${said(words)}; ${all.length ? `there are ${list(all)}` : 'there are no rooms yet'}`);
}

/** how far a point is from the outline of a room */
function fromEdge(p: Pt, room: Room): number {
    const rings = [room.polygon, ...(room.holes ?? [])];
    return Math.min(...rings.flatMap(r => r.map((a, i) => nearestOnSegment(p, a, r[(i + 1) % r.length]!).d)));
}

export function roomText(doc: HomeDoc, refs: Refs, room: Room): string {
    const lines = facts(doc, refs), line = (name: string): string[] => [lines.get(name)?.line.replace(/^- /, '')].flatMap(x => (x ? [`- ${x}`] : []));
    const edges = room.polygon.map((a, i) => [a, room.polygon[(i + 1) % room.polygon.length]!] as const);
    // a wall belongs to the room when a side of the room runs along its face
    const walls = plainWalls(doc, room.levelId).filter(w => edges.some(([a, b]) => dist(a, b) > 0.02 && [0.1, 0.3, 0.5, 0.7, 0.9].some(k => nearestOnSegment(lerp(a, b, k), w.a, w.b).d < w.thickness / 2 + 0.03)));
    const ids = new Set(walls.map(w => w.id)), level = refs.name('level', room.levelId);
    const openings = Object.values(doc.openings).filter(o => ids.has(o.wallId) && fromEdge(openingPlace(o, doc.walls[o.wallId]!).p, room) < doc.walls[o.wallId]!.thickness / 2 + 0.05);
    const items = onLevel(doc.items, room.levelId).filter(i => pointInPolygon(i, room.polygon) || fromEdge(i, room) < 0.05), stairs = onLevel(doc.stairs, room.levelId).filter(s => pointInPolygon(s, room.polygon));
    const part = (head: string, names: readonly string[]): string[] => (names.length ? [head, ...names.flatMap(line)] : []);
    return [
        lines.get('house')!.line, `On ${lines.get(level)!.line}`, ...part('The room (clear inner outline):', [refs.name('room', room.id)]), ...part('Its walls (axis from → to, thickness):', walls.map(w => refs.name('wall', w.id))),
        ...part('Doors and windows in them:', openings.map(o => refs.name('opening', o.id))), ...part('Stairs:', stairs.map(s => refs.name('stair', s.id))),
        ...(items.length ? part('Things in it (middle, size width×depth×height, where the front looks):', items.map(i => refs.name('item', i.id))) : ['Nothing stands in it.']),
        ...part('Pipes, hoses and cables at these things (points with their height):', Object.values(doc.lines).filter(l => [l.from, l.to].some(e => e && items.some(i => i.id === e.item))).map(l => refs.name('line', l.id))),
    ].join('\n');
}

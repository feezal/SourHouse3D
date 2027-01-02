// Where one stands when one steps into a room, and which way one looks: from a door, or wherever nothing is in the way, along the
// longest view the room has, with its windows and its furniture in the picture. Whoever arrives before a wall or in the shower wonders where they are.
// In the garden one looks at the house.
import type {Part} from '../build/types.ts';
import {dormerDoors} from '../geom/dormer-doors.ts';
import {pointedAt} from '../geom/dormer-windows.ts';
import {footAt} from '../geom/hanging.ts';
import {openingPlace} from '../geom/openings.ts';
import {roofCover} from '../geom/roof.ts';
import {levelRooms} from '../geom/rooms.ts';
import {isFoldedOut, isFolding} from '../geom/folding-stair.ts';
import {stairHoleOf, stairLayoutOf} from '../geom/stairs.ts';
import {area, boundsOf, centroid, dist, nearestOnSegment, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import {levelBelow} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Opening, Pt, Room, Wall, Zone} from '../model/types.ts';

export const EYE = 1.65;
/** between the eye and a slope; whoever is taller stoops, down to a crouch */
const HEAD = 0.2, CROUCH = 0.5;

export interface Arrival { p: Pt; /** as in the camera: clockwise from "up the plan", radians */ yaw: number }

/** One walks through it, not over it: doors, also those to the terrace. */
export const isDoor = (o: Opening | undefined): boolean => !!o && o.sill < 0.45 && o.height > 1.7;
/** The door a part belongs to, in a wall or in the front of a dormer, and the height of the floor behind it. */
export function doorIn(doc: HomeDoc, {ref}: Pick<Part, 'ref'>): {opening: Opening; wall: Wall; floor: number} | null {
    if (ref.kind === 'dormer') return dormerDoors(doc).get(pointedAt(ref).id) ?? null;
    const opening = ref.kind === 'opening' ? doc.openings[ref.id] : undefined, wall = opening && doc.walls[opening.wallId], level = wall && doc.levels.find(l => l.id === wall.levelId);
    return opening && wall && level && isDoor(opening) ? {opening, wall, floor: level.elevation} : null;
}

const CELL = 0.15, BODY = 0.3, WAYS = 24, FAR = 9;
/** half of what one sees from side to side; at its edge a window counts for nothing */
const SIDE = 42 * Math.PI / 180;

/** The middle of a window on the plan, and how wide it is. */
export interface Light { p: Pt; width: number }
/** What stands in the room: its middle, half its breadth, and its share of all the furniture there. */
export interface Piece { p: Pt; r: number; share: number }

/**
 * `tall`: is something at eye height here; `low`: something one cannot stand in; both only inside the outline.
 * `doors`: the middles of the room's doors, on its outline or in the wall. `near`: where one was put down; it counts before all else.
 */
export function arriveIn(outline: readonly Pt[], tall: (p: Pt) => boolean, low: (p: Pt) => boolean, doors: readonly Pt[], near?: Pt, lights: readonly Light[] = [], pieces: readonly Piece[] = []): Arrival | null {
    const b = boundsOf(outline);
    if (!b) return null;
    const w = Math.ceil((b.maxX - b.minX) / CELL) + 1, h = Math.ceil((b.maxY - b.minY) / CELL) + 1;
    // 0 free, 1 one can look over it, 2 closed
    const cells = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const p = {x: b.minX + i * CELL, y: b.minY + j * CELL};
        cells[j * w + i] = !pointInPolygon(p, outline) || tall(p) ? 2 : low(p) ? 1 : 0;
    }
    const at = (x: number, y: number): number => {
        const i = Math.round((x - b.minX) / CELL), j = Math.round((y - b.minY) / CELL);
        return i < 0 || j < 0 || i >= w || j >= h ? 2 : cells[j * w + i]!;
    };
    const sight = (p: Pt, a: number): number => {
        for (let d = CELL; d < FAR; d += CELL) if (at(p.x + Math.sin(a) * d, p.y - Math.cos(a) * d) === 2) return d;
        return FAR;
    };
    /** how far one can walk that way */
    const walk = (p: Pt, a: number): number => {
        for (let d = CELL; d < 1.5; d += CELL) if (at(p.x + Math.sin(a) * d, p.y - Math.cos(a) * d)) return d;
        return 1.5;
    };
    const roomy = (p: Pt): boolean => {
        for (let k = 0; k < 8; k++) if (at(p.x + Math.cos(k * Math.PI / 4) * BODY, p.y + Math.sin(k * Math.PI / 4) * BODY)) return false;
        return at(p.x, p.y) === 0;
    };
    /** which way q lies from p; null when something tall stands between, up to `r` before it */
    const towards = (p: Pt, q: Pt, r: number): number | null => {
        const d = dist(p, q) - r, yaw = Math.atan2(q.x - p.x, p.y - q.y);
        for (let v = CELL; v < d; v += CELL) if (at(p.x + Math.sin(yaw) * v, p.y - Math.cos(yaw) * v) === 2) return null;
        return yaw;
    };
    /** what one could see from p of the windows (they are in the wall: a little before it the room ends) and of the furniture */
    const windowsFrom = (p: Pt) => lights.flatMap(l => {
        const d = dist(p, l.p), yaw = towards(p, l.p, 0.45);
        if (yaw === null) return [];
        // right before the eye it hides the room instead of lighting it
        return [{yaw, size: Math.min(1, l.width / Math.max(1, d)) * Math.min(1, Math.max(0, (d - 0.8) / 1.2))}];
    });
    const piecesFrom = (p: Pt) => pieces.flatMap(q => {
        const yaw = towards(p, q.p, q.r + CELL);
        return yaw === null ? [] : [{yaw, size: q.share * Math.min(1, Math.max(0, (dist(p, q.p) - q.r - 0.4) / 1.2))}];
    });
    /** how much of it is in the picture when one looks that way */
    const shown = (all: readonly {yaw: number; size: number}[], a: number): number => Math.min(1, all.reduce((n, l) => {
        const off = Math.abs(Math.atan2(Math.sin(l.yaw - a), Math.cos(l.yaw - a)));
        return n + l.size * Math.max(0, Math.min(1, (SIDE - off) / (SIDE / 2)));
    }, 0));
    let best: Arrival | null = null, score = -Infinity;
    for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) {
        const p = {x: b.minX + i * CELL, y: b.minY + j * CELL};
        if (cells[j * w + i] || !roomy(p)) continue;
        const door = Math.min(1.5, ...doors.map(d => dist(d, p))), ways = Array.from({length: WAYS}, (_, k) => sight(p, (k / WAYS) * 2 * Math.PI)), windows = windowsFrom(p), things = piecesFrom(p);
        for (let k = 0; k < WAYS; k++) {
            // what the picture holds: the middle counts most, and nothing may stand right before the eye
            let sum = 0, clear = FAR;
            for (const [by, share] of [[0, 0.4], [1, 0.2], [-1, 0.2], [2, 0.1], [-2, 0.1]] as const) {
                const d = ways[(k + by + WAYS) % WAYS]!;
                sum += share * d;
                clear = Math.min(clear, d);
            }
            const a = (k / WAYS) * 2 * Math.PI, v = sum + Math.min(1, clear) + 2 * shown(windows, a) + 3 * shown(things, a) - (near ? 40 * dist(near, p) : 0.4 * door);
            // the way ahead counts too: whoever presses W should not stand before the back of the sofa
            if (v + 1.2 <= score) continue;
            const whole = v + 0.8 * walk(p, (k / WAYS) * 2 * Math.PI);
            if (whole <= score) continue;
            score = whole;
            best = {p, yaw: (k / WAYS) * 2 * Math.PI};
        }
    }
    return best;
}

/** How high the eye is above the feet at p; `floor`: the elevation one stands on. */
export function eyeAt(doc: HomeDoc, levelId: Id, p: Pt, floor: number): number {
    const c = roofCover(doc, levelId).at(p), room = c === null ? Infinity : c - floor;
    // the roof of a lower wing is under one's feet, not over one's head
    return room < CROUCH ? EYE : Math.min(EYE, Math.max(CROUCH, room - HEAD));
}

/** Where to stand in a room of the house. Where nobody can stand upright, the highest places there are. */
export function arrivalIn(doc: HomeDoc, room: Room, near?: Pt, there: (i: Item) => boolean = () => true): Arrival | null {
    const cover = roofCover(doc, room.levelId), floor = doc.levels.find(l => l.id === room.levelId)?.elevation ?? 0;
    const items = Object.values(doc.items).filter(i => i.levelId === room.levelId && !i.hidden && there(i) && i.elevation < EYE && i.elevation + i.h > 0.05);
    const under = (p: Pt, top: number) => items.some(i => {
        const q = rotate(sub(p, i), -i.rotation);
        return i.elevation + i.h > top && Math.abs(q.x) < i.w / 2 && Math.abs(q.y) < i.d / 2;
    });
    const stairs = Object.values(doc.stairs).filter(x => x.levelId === room.levelId && !x.hidden && !(isFolding(x) && !isFoldedOut(x))).map(x => stairLayoutOf(doc, x).outline);
    // where the stair from below comes up there is no floor, but one looks over it
    const below = levelBelow(doc, room.levelId)?.id, holes = [...(room.holes ?? []), ...Object.values(doc.stairs).flatMap(x => (x.levelId === below && !x.hidden && !(isFolding(x) && !isFoldedOut(x)) ? [stairHoleOf(doc, x) ?? []] : []))];
    // a thin partition that ends in the room is part of its outline and slips between the places that are looked at
    const walls = Object.values(doc.walls).filter(w => w.levelId === room.levelId && !w.hidden && !w.sagitta && (w.height ?? EYE) >= EYE);
    const walled = (p: Pt, head: number) => walls.some(w => footAt(w, nearestOnSegment(p, w.a, w.b).t) < head && nearestOnSegment(p, w.a, w.b).d < Math.max(w.thickness / 2, 0.6 * CELL));
    const own = Object.values(doc.openings).flatMap(o => {
        const w = doc.walls[o.wallId];
        if (w?.levelId !== room.levelId || o.hidden) return [];
        const c = openingPlace(o, w).p;
        return room.polygon.some((a, i) => nearestOnSegment(c, a, room.polygon[(i + 1) % room.polygon.length]!).d < w.thickness) ? [{o, c}] : [];
    });
    const steps = room.terrace ? [...dormerDoors(doc).values()].map(x => openingPlace(x.opening, x.wall).p).filter(c => room.polygon.some((a, i) => nearestOnSegment(c, a, room.polygon[(i + 1) % room.polygon.length]!).d < 0.5)) : [];
    const doors = [...own.filter(x => isDoor(x.o)).map(x => x.c), ...steps], lights = own.filter(x => x.o.kind === 'window').map(({o, c}) => ({p: c, width: o.width}));
    // what one knows a room by: the bed, the sofa, the tub. No rug, no flowerpot
    const big = items.filter(i => i.h > 0.25 && i.w * i.d > 0.2 && i.elevation < 0.3 && pointInPolygon(i, room.polygon)), all = big.reduce((n, i) => n + i.w * i.d, 0);
    const pieces = big.map((i): Piece => ({p: {x: i.x, y: i.y}, r: Math.min(i.w, i.d) / 2, share: i.w * i.d / all}));
    for (const head of [EYE + 0.15, 1.5, 1.2, 0.9, 0.7]) {
        const a = arriveIn(room.polygon,
            p => (cover.at(p) ?? Infinity) - floor < head || under(p, 1.35) || walled(p, head) || stairs.some(x => pointInPolygon(p, x)),
            p => under(p, 0.05) || holes.some(h => pointInPolygon(p, h)), doors, near, lights, pieces);
        if (a) return a;
    }
    return null;
}

/** from here a house and its garden are one picture */
const BEFORE = 7;
/** Where to stand on a terrace or in a part of the garden: free, at some distance from the house, with the eyes on it. */
export function arrivalOn(doc: HomeDoc, zone: Zone, there: (i: Item) => boolean = () => true): Arrival | null {
    const box = boundsOf(zone.polygon);
    if (!box) return null;
    const floor = doc.levels.find(l => l.id === zone.levelId)?.elevation ?? 0;
    const house = levelRooms(doc, zone.levelId).exteriors.toSorted((a, b) => area(b) - area(a))[0];
    const items = Object.values(doc.items).filter(i => i.levelId === zone.levelId && !i.hidden && there(i) && i.elevation < EYE && i.elevation + i.h > 0.05);
    const covers = (i: (typeof items)[number], p: Pt, more: number): boolean => {
        const q = rotate(sub(p, i), -i.rotation);
        return Math.abs(q.x) < i.w / 2 + more && Math.abs(q.y) < i.d / 2 + more;
    };
    const wet = Object.values(doc.zones).filter(z => z.levelId === zone.levelId && !z.hidden && (z.kind === 'water' || z.kind === 'pool' || z.kind === 'flowerbed') && z.id !== zone.id);
    const built = levelRooms(doc, zone.levelId).exteriors, cover = roofCover(doc, zone.levelId);
    const free = (p: Pt): boolean => pointInPolygon(p, zone.polygon) && !built.some(r => pointInPolygon(p, r)) && !wet.some(z => pointInPolygon(p, z.polygon))
        && !items.some(i => covers(i, p, BODY)) && (cover.at(p) ?? Infinity) - floor > EYE + HEAD;
    if (!house || pointInPolygon(centroid(zone.polygon), house)) return arriveIn(zone.polygon, p => !free(p) && items.some(i => i.elevation + i.h > 1.35 && covers(i, p, 0)), p => !free(p), []);
    const tall = items.filter(i => i.elevation + i.h > 1.35), middle = centroid(house), step = Math.max(0.3, Math.sqrt(area(zone.polygon)) / 30);
    let best: Arrival | null = null, score = -Infinity;
    for (let y = box.minY + step / 2; y < box.maxY; y += step) for (let x = box.minX + step / 2; x < box.maxX; x += step) {
        const p = {x, y};
        if (!free(p)) continue;
        const near = house.map((a, i) => nearestOnSegment(p, a, house[(i + 1) % house.length]!)).reduce((a, b) => (b.d < a.d ? b : a));
        // between the wall before one and the middle of the house: a corner in the picture says more than a wall alone
        const yaw = Math.atan2((near.p.x + middle.x) / 2 - x, y - (near.p.y + middle.y) / 2);
        let open = 0;
        for (const off of [-0.45, -0.2, 0, 0.2, 0.45]) {
            let d = 0.3;
            while (d < near.d && !tall.some(i => covers(i, {x: x + Math.sin(yaw + off) * d, y: y - Math.cos(yaw + off) * d}, 0))) d += 0.3;
            open += Math.min(1, d / near.d) / 5;
        }
        const s = 4 * open - Math.abs(near.d - BEFORE) * 0.6 - 0.05 * dist(p, middle);
        if (s > score) { score = s; best = {p, yaw}; }
    }
    return best;
}

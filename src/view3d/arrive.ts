// Where one stands when one steps into a room, and which way one looks: from a door, or wherever nothing is in the way, along the
// longest view the room has. Whoever arrives before a wall or in the shower wonders where they are.
import {openingPlace} from '../geom/openings.ts';
import {roofCover} from '../geom/roof.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {boundsOf, dist, nearestOnSegment, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import type {HomeDoc, Id, Opening, Pt, Room} from '../model/types.ts';

export const EYE = 1.65;
/** between the eye and a slope; whoever is taller stoops, down to a crouch */
const HEAD = 0.2, CROUCH = 0.5;

export interface Arrival { p: Pt; /** as in the camera: clockwise from "up the plan", radians */ yaw: number }

/** One walks through it, not over it: doors, also those to the terrace. */
export const isDoor = (o: Opening | undefined): boolean => !!o && o.sill < 0.45 && o.height > 1.7;

const CELL = 0.15, BODY = 0.3, WAYS = 24, FAR = 9;

/**
 * `tall`: is something at eye height here; `low`: something one cannot stand in; both only inside the outline.
 * `doors`: the middles of the room's doors, on its outline or in the wall. `near`: where one was put down; it counts before all else.
 */
export function arriveIn(outline: readonly Pt[], tall: (p: Pt) => boolean, low: (p: Pt) => boolean, doors: readonly Pt[], near?: Pt): Arrival | null {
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
    let best: Arrival | null = null, score = -Infinity;
    for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) {
        const p = {x: b.minX + i * CELL, y: b.minY + j * CELL};
        if (cells[j * w + i] || !roomy(p)) continue;
        const door = Math.min(1.5, ...doors.map(d => dist(d, p))), ways = Array.from({length: WAYS}, (_, k) => sight(p, (k / WAYS) * 2 * Math.PI));
        for (let k = 0; k < WAYS; k++) {
            // what the picture holds: the middle counts most, and nothing may stand right before the eye
            let sum = 0, clear = FAR;
            for (const [by, share] of [[0, 0.4], [1, 0.2], [-1, 0.2], [2, 0.1], [-2, 0.1]] as const) {
                const d = ways[(k + by + WAYS) % WAYS]!;
                sum += share * d;
                clear = Math.min(clear, d);
            }
            const v = sum + Math.min(1, clear) - (near ? 40 * dist(near, p) : 0.6 * door);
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
export function arrivalIn(doc: HomeDoc, room: Room, near?: Pt): Arrival | null {
    const cover = roofCover(doc, room.levelId), floor = doc.levels.find(l => l.id === room.levelId)?.elevation ?? 0;
    const items = Object.values(doc.items).filter(i => i.levelId === room.levelId && !i.hidden && i.elevation < EYE && i.elevation + i.h > 0.05);
    const under = (p: Pt, top: number) => items.some(i => {
        const q = rotate(sub(p, i), -i.rotation);
        return i.elevation + i.h > top && Math.abs(q.x) < i.w / 2 && Math.abs(q.y) < i.d / 2;
    });
    const stairs = Object.values(doc.stairs).filter(x => x.levelId === room.levelId).map(x => stairLayoutOf(doc, x).outline);
    // a thin partition that ends in the room is part of its outline and slips between the places that are looked at
    const walls = Object.values(doc.walls).filter(w => w.levelId === room.levelId && !w.hidden && !w.sagitta && (w.height ?? EYE) >= EYE);
    const walled = (p: Pt) => walls.some(w => nearestOnSegment(p, w.a, w.b).d < Math.max(w.thickness / 2, 0.6 * CELL));
    const doors = Object.values(doc.openings).filter(isDoor).flatMap(o => {
        const w = doc.walls[o.wallId];
        if (w?.levelId !== room.levelId) return [];
        const c = openingPlace(o, w).p;
        return room.polygon.some((a, i) => nearestOnSegment(c, a, room.polygon[(i + 1) % room.polygon.length]!).d < w.thickness) ? [c] : [];
    });
    for (const head of [EYE + 0.15, 1.5, 1.2, 0.9, 0.7]) {
        const a = arriveIn(room.polygon,
            p => (cover.at(p) ?? Infinity) - floor < head || under(p, 1.35) || walled(p) || stairs.some(x => pointInPolygon(p, x)),
            p => under(p, 0.05), doors, near);
        if (a) return a;
    }
    return null;
}

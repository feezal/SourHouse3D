// Projector and screen: where the lens is, what it hits and how large the picture gets there. Plain optics: distance = throw
// ratio × picture width, measured from the lens. The picture has the device's 16:9 (or the wider format of the screen it is on).
// Up and down it is taken as set right with lens shift or tilt, as one does once; to the sides nothing is corrected.
import type {HomeDoc, Id, Item, Pt, Room} from '../model/types.ts';
import {add, dist, dot, mul, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import {itemType, resolveParams} from './index.ts';
import type {ItemSize} from './types.ts';

export const isProjector = (i: Pick<Item, 'type'>): boolean => !!itemType(i.type)?.lens;
const isScreen = (i: Pick<Item, 'type'>): boolean => !!itemType(i.type)?.picture;
const paramsOf = (i: Pick<Item, 'type' | 'params'>) => resolveParams(itemType(i.type)!, i.params);
export const throwOf = (i: Pick<Item, 'type' | 'params'>): number => Math.max(0.05, Number(paramsOf(i)['throw']) || 1.5);

/** The lens beside the middle of the thing, at rotation 0. */
export function lensOf(i: Pick<Item, 'type' | 'w' | 'd' | 'h' | 'mirrored'>): {side: number; front: number; up: number} {
    const [x, y, z] = itemType(i.type)!.lens!(i);
    return {side: i.mirrored ? -x : x, front: z, up: y};
}

/** The white area of a screen on the plan: its middle, along it, and where it looks. Heights above the storey's floor. */
export interface White { id: Id; c: Pt; u: Pt; n: Pt; w: number; h: number; y: number; ratio: number }
export function whiteOf(i: Item): White {
    const a = itemType(i.type)!.picture!(i, paramsOf(i));
    return {id: i.id, c: add(i, rotate({x: 0, y: a.z}, i.rotation)), u: rotate({x: 1, y: 0}, i.rotation), n: rotate({x: 0, y: 1}, i.rotation), w: a.w, h: a.h, y: i.elevation + a.y, ratio: a.w / a.h};
}

const inRoom = (r: Room, p: Pt): boolean => pointInPolygon(p, r.polygon) && !(r.holes ?? []).some(h => pointInPolygon(p, h));
const roomAt = (doc: HomeDoc, levelId: Id, p: Pt): Room | undefined => Object.values(doc.rooms).find(r => r.auto && r.levelId === levelId && inRoom(r, p));
/** Where the way from p along dir (length 1) meets the wall of the room, and the direction of that wall. */
function wallAhead(r: Room, p: Pt, dir: Pt): {k: number; along: Pt} | null {
    let best: {k: number; along: Pt} | null = null;
    for (const ring of [r.polygon, ...(r.holes ?? [])]) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, e = sub(b, a), w = sub(a, p), den = dir.x * e.y - dir.y * e.x, l = dist(a, b);
        if (Math.abs(den) < 1e-9 || l < 1e-6) return;
        const k = (w.x * e.y - w.y * e.x) / den, at = (w.x * dir.y - w.y * dir.x) / den;
        if (k > 1e-6 && at >= 0 && at <= 1 && (!best || k < best.k)) best = {k, along: mul(e, 1 / l)};
    });
    return best;
}
/** The screens that are seen from p: in the same room, from the front, no corner of the room between. The nearest comes first. */
export function screensFrom(doc: HomeDoc, levelId: Id, p: Pt, skip?: ReadonlySet<Id>): White[] {
    const room = roomAt(doc, levelId, p);
    return Object.values(doc.items).filter(i => i.levelId === levelId && !i.hidden && !skip?.has(i.id) && isScreen(i)).map(whiteOf).filter(s => {
        // its own wall does not hide it
        const c = add(s.c, mul(s.n, 0.05)), d = dist(p, c);
        if (dot(sub(p, s.c), s.n) < 0.2) return false;
        if (!room) return !roomAt(doc, levelId, c);
        const wall = inRoom(room, c) ? wallAhead(room, p, mul(sub(c, p), 1 / d)) : null;
        return !!wall && wall.k > d - 1e-6;
    }).sort((a, b) => dist(p, a.c) - dist(p, b.c));
}

export interface Beam {
    /** on the plan, and its height above the storey's floor */
    lens: Pt;
    up: number;
    dir: Pt;
    /** the screen that is hit, or null: the wall of the room */
    screen: White | null;
    /** where the middle of the beam arrives, and how far that is from the lens */
    hit: Pt;
    distance: number;
    /** distance ÷ throw ratio */
    width: number;
    height: number;
    /** the picture on what it hits: its two sides on the plan, its lower and upper edge */
    left: Pt;
    right: Pt;
    low: number;
    high: number;
    /** how much higher than in the middle it is at its left and right side, when the projector looks at an angle */
    grow: [number, number];
    /** degrees between the beam and straight on: the picture becomes a trapezium */
    skew: number;
}

/** What a projector throws, or null when nothing is in front of it. */
export function beamOf(doc: HomeDoc, i: Item): Beam | null {
    if (!isProjector(i)) return null;
    const o = lensOf(i), ratio = throwOf(i), dir = rotate({x: 0, y: 1}, i.rotation), lens = add(i, rotate({x: o.side, y: o.front}, i.rotation)), up = i.elevation + o.up;
    const side = {x: dir.y, y: -dir.x}, spread = 1 / (2 * ratio), rays = [add(dir, mul(side, -spread)), add(dir, mul(side, spread))] as const;
    /** where a ray meets the line through c along u, as a share of the ray and a place along the line */
    const on = (ray: Pt, c: Pt, u: Pt): {k: number; s: number} | null => {
        const w = sub(c, lens), den = ray.x * u.y - ray.y * u.x;
        if (Math.abs(den) < 1e-6) return null;
        const k = (w.x * u.y - w.y * u.x) / den;
        return k > 0.02 ? {k, s: dot(sub(add(lens, mul(ray, k)), c), u)} : null;
    };
    const make = (c: Pt, u: Pt, screen: White | null): Beam | null => {
        const m = on(dir, c, u), [a, b] = [on(rays[0], c, u), on(rays[1], c, u)];
        if (!m || !a || !b) return null;
        const width = m.k / ratio, height = width / Math.max(16 / 9, screen?.ratio ?? 0);
        // on a bare wall the picture begins at the height of the lens: it goes down from the ceiling and up from the table
        const hangs = itemType(i.type)?.mount === 'ceiling', mid = screen ? screen.y : up + (hangs ? -height / 2 : height / 2);
        const n = {x: u.y, y: -u.x};
        return {
            lens, up, dir, screen, hit: add(lens, mul(dir, m.k)), distance: m.k, width, height, low: mid - height / 2, high: mid + height / 2,
            left: add(c, mul(u, a.s)), right: add(c, mul(u, b.s)), grow: [a.k / m.k, b.k / m.k], skew: Math.acos(Math.min(1, Math.abs(dot(dir, n)))) * 180 / Math.PI,
        };
    };
    // a screen counts as hit when some of the picture lands on it
    for (const s of screensFrom(doc, i.levelId, lens)) {
        const b = make(s.c, s.u, s);
        if (!b) continue;
        const ends = [dot(sub(b.left, s.c), s.u), dot(sub(b.right, s.c), s.u)];
        if (Math.min(...ends) < s.w / 2 && Math.max(...ends) > -s.w / 2) return b;
    }
    const room = roomAt(doc, i.levelId, lens), wall = room && wallAhead(room, lens, dir);
    return wall ? make(add(lens, mul(dir, wall.k)), wall.along, null) : null;
}

/** All projectors that throw on this screen. */
export const beamsOn = (doc: HomeDoc, screen: Item): {projector: Item; beam: Beam}[] => Object.values(doc.items).flatMap(i => {
    const beam = i.levelId === screen.levelId && !i.hidden ? beamOf(doc, i) : null;
    return beam?.screen?.id === screen.id ? [{projector: i, beam}] : [];
});

/** By how much the picture sticks out beside the white area (metres), the farther side; negative: it stays inside by that. */
export function beside(b: Beam): number {
    const s = b.screen;
    if (!s) return 0;
    return Math.max(...[b.left, b.right].map(p => Math.abs(dot(sub(p, s.c), s.u)))) - s.w / 2;
}

/** The place where a projector stands straight in front of a screen with its lens this far from it. */
export function inFront(i: Pick<Item, 'type' | 'mirrored'> & ItemSize, s: White, distance: number, off = 0): {p: Pt; rotation: number} {
    const o = lensOf(i), rotation = (((Math.atan2(-s.n.y, -s.n.x) * 180) / Math.PI - 90) % 360 + 360) % 360;
    const lens = add(add(s.c, mul(s.n, distance)), mul(s.u, off));
    return {p: sub(lens, rotate({x: o.side, y: o.front}, rotation)), rotation: Math.round(rotation * 1e4) / 1e4};
}
/** Straight in front of the nearest screen, so far off that the picture fills it, or as far as the room allows. */
export function fitted(doc: HomeDoc, i: Item): {p: Pt; rotation: number} | null {
    const s = isProjector(i) ? screensFrom(doc, i.levelId, i)[0] : undefined;
    if (!s) return null;
    const room = roomAt(doc, i.levelId, i), wall = room && wallAhead(room, add(s.c, mul(s.n, 0.05)), s.n), most = wall ? wall.k + 0.05 - i.d - 0.02 : Infinity;
    return inFront(i, s, Math.max(0.3, Math.min(throwOf(i) * s.w, most)));
}
/** The rotation with which the lens of a thing at p looks at a point. */
export function lookAt(i: Pick<Item, 'type' | 'mirrored'> & ItemSize, p: Pt, at: Pt): number {
    const o = lensOf(i);
    let rotation = 0;
    // the lens sits beside the middle, so it moves when the thing turns: a few steps are enough
    for (let k = 0; k < 8; k++) {
        const v = sub(at, add(p, rotate({x: o.side, y: o.front}, rotation)));
        rotation = (Math.atan2(v.y, v.x) * 180) / Math.PI - 90;
    }
    return Math.round(((rotation % 360) + 360) % 360 * 100) / 100;
}

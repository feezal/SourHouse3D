// What a sprinkler wets in this garden: its sector or rectangle, as far as the house lets the water. What its type says (`tech.spray`) knows
// nothing of the house; here every direction ends at the first outer wall, so that behind the house it stays dry as well. Pure.
import {itemType, resolveParams} from '../catalog/index.ts';
import {inHouse} from '../catalog/tech.ts';
import type {Tech} from '../catalog/types.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {groundLevel, inHouse as isIn} from './outside.ts';
import type {Rings} from './region.ts';
import {levelRooms} from './rooms.ts';
import {groundHeight} from './terrain.ts';
import {add, cross, nearestOnSegment, sub} from './vec.ts';

export type Spray = ReturnType<NonNullable<Tech['spray']>>;
export interface Wet {
    /** the nozzle on the plan, and its height above the floor of its storey */
    at: Pt;
    height: number;
    /** how high the water goes over the nozzle */
    rise: number;
    spray: Spray;
    /** the edge, on the plan; the nozzle is a corner of it unless it waters all around */
    ring: Pt[];
    /** m² */
    area: number;
    /** the house takes something away */
    cut: boolean;
    /** the directions in order with how far the water comes there; in a whole circle the first one comes again at the end */
    rays: {u: Pt; reach: number; /** as far as it would without the house */ free: number}[];
}

const STEP = 3;
export function sprayOf(i: Item): Spray | null {
    const type = itemType(i.type);
    return type?.tech?.spray?.({w: i.w, d: i.d, h: i.h}, resolveParams(type, i.params)) ?? null;
}
/** A direction as sprinklers count it (degrees clockwise from the front) on the plan. */
export function wetDir(i: Pick<Item, 'rotation' | 'mirrored'>, degrees: number): Pt {
    const a = (((i.mirrored ? -degrees : degrees) + i.rotation) * Math.PI) / 180;
    return {x: -Math.sin(a), y: Math.cos(a)};
}

/** How far it is from p towards u (of length 1) to the first wall, at most `far`. */
function until(p: Pt, u: Pt, far: number, walls: Rings): number {
    let best = far;
    for (const r of walls) for (let k = 0; k < r.length; k++) {
        const a = sub(r[k]!, p), e = sub(r[(k + 1) % r.length]!, r[k]!), den = cross(u, e);
        if (Math.abs(den) < 1e-12) continue;
        const t = cross(a, e) / den, s = cross(a, u) / den;
        if (t >= 0 && t < best && s >= -1e-9 && s <= 1 + 1e-9) best = t;
    }
    return best;
}
function make(i: Item, spray: Spray, walls: Rings): Wet {
    const [x, height, y] = inHouse(i, spray.at), at = {x, y}, angles: number[] = [], round = 'reach' in spray && spray.to - spray.from >= 359.9;
    const from = 'reach' in spray ? spray.from : -90, to = 'reach' in spray ? spray.to : 90, turn = (p: Pt): number => {
        // the angle of a place as the sprinkler counts it, from `from` on
        const d = sub(p, at), a = (Math.atan2(-d.x, d.y) * 180) / Math.PI - i.rotation;
        return from + ((((i.mirrored ? -a : a) - from) % 360) + 360) % 360;
    };
    const n = Math.max(1, Math.ceil((to - from) / STEP));
    for (let k = 0; k <= n; k++) angles.push(from + ((to - from) * k) / n);
    const box = 'size' in spray ? spray.size : null, local = (a: number): Pt => ({x: -Math.sin((a * Math.PI) / 180), y: Math.cos((a * Math.PI) / 180)});
    if (box) for (const s of [-1, 1]) angles.push((Math.atan2(s * box[0] / 2, box[1]) * 180) / Math.PI);
    const far = box ? Math.hypot(box[0] / 2, box[1]) : 'reach' in spray ? spray.reach : 0, near = walls.filter(r => r.some((p, k) => nearestOnSegment(at, p, r[(k + 1) % r.length]!).d < far));
    // beside the corners of the house the reach jumps
    for (const r of near) for (const p of r) for (const d of [-0.01, 0.01]) { const a = turn(p) + d; if (a > from && a < to) angles.push(a); }
    const rays = angles.sort((a, b) => a - b).filter((a, k) => !k || a - angles[k - 1]! > 1e-9).map(a => {
        const l = local(a), free = 'reach' in spray ? spray.reach : Math.min(Math.abs(l.x) > 1e-9 ? spray.size[0] / 2 / Math.abs(l.x) : Infinity, l.y > 1e-9 ? spray.size[1] / l.y : Infinity), u = wetDir(i, a);
        return {a, u, free, reach: near.length ? until(at, u, free, near) : free};
    });
    let area = 0;
    rays.slice(1).forEach((b, k) => {
        const a = rays[k]!, sweep = ((b.a - a.a) * Math.PI) / 180;
        area += 'reach' in spray && a.reach === a.free && b.reach === b.free ? (a.reach ** 2 * sweep) / 2 : (a.reach * b.reach * Math.sin(sweep)) / 2;
    });
    const cut = rays.some(r => r.reach < r.free - 1e-6), edge = rays.map(r => add(at, {x: r.u.x * r.reach, y: r.u.y * r.reach}));
    return {at, height, rise: spray.rise, spray, ring: round ? edge.slice(0, -1) : box ? edge : [at, ...edge], area, cut, rays: rays.map(({u, reach, free}) => ({u, reach, free}))};
}

/** How high the lawn is where a sprinkler stands, over the floor of its storey: that is where the water comes down. */
export const lawnOf = (doc: HomeDoc, i: Item): number => {
    const ground = groundLevel(doc);
    return ground?.id === i.levelId ? groundHeight(doc, i) - ground.elevation : i.elevation;
};
const known = new WeakMap<Item, {walls: Rings; wet: Wet}>();
/** What this thing wets where it stands; null for everything that is no sprinkler. */
export function wetOf(doc: HomeDoc, id: Id): Wet | null {
    const i = doc.items[id], spray = i && sprayOf(i);
    if (!i || !spray) return null;
    const outer = levelRooms(doc, i.levelId).exteriors, k = known.get(i);
    if (k && k.walls === outer) return k.wet;
    // somebody tries one out in a room: then the house is no border
    const wet = make(i, spray, isIn(i, outer) ? [] : outer);
    if (Object.isFrozen(i)) known.set(i, {walls: outer, wet});
    return wet;
}

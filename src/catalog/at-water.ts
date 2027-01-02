// What stands at a pool or in a tank: which one it is, where it goes when it is put down there, and that it stays there. Pure.
import {current, isDraft} from 'immer';
import {isWater} from '../geom/zone-rings.ts';
import {rimOf, zoneHeight, zoneRings, zoneSettings} from '../geom/outside.ts';
import {add, dist, dot, leftOf, mul, nearestOnSegment, norm, pointInPolygon, r4, rotate, signedArea, sub} from '../geom/vec.ts';
import type {HomeDoc, Id, Item, Pt, Zone} from '../model/types.ts';
import {itemType, resolveParams} from './index.ts';
import {INLET_DEPTH, POOL_FREE, POOL_WALL, SKIMMER_PROUD, SKIMMER_WATER} from './sets/tech-pool.ts';

/** So near to the edge it belongs to the pool, and is drawn to it when it is put down. */
const NEAR = 0.5;
/** The flange of an inlet stands so far out of the wall of the basin. */
const PROUD = 0.01;
const isPool = (z: Zone, levelId: Id): boolean => z.levelId === levelId && !z.hidden && isWater(z) && z.polygon.length >= 3;
const edges = (ring: readonly Pt[]): [Pt, Pt][] => ring.map((a, k) => [a, ring[(k + 1) % ring.length]!]);
/** From a place to an area; 0 within it. */
const wayTo = (ring: readonly Pt[], p: Pt): number => (pointInPolygon(p, ring) ? 0 : Math.min(...edges(ring).map(([a, b]) => nearestOnSegment(p, a, b).d)));
/** A pool that stands on the ground, as a piece. */
const isBasin = (x: Item, levelId: Id): boolean => x.type === 'pool-above-ground' && x.levelId === levelId && !x.hidden;
const turned = (from: number): number => r4(((from % 360) + 360) % 360);

/** A place on an oval round the origin, and the way out from there; `t` as it is given to sine and cosine. */
const onOval = (a: number, b: number, t: number): {at: Pt; out: Pt} => ({at: {x: a * Math.cos(t), y: b * Math.sin(t)}, out: norm({x: b * Math.cos(t), y: a * Math.sin(t)})});
/** The place on an oval that is nearest to a point. */
function nearestOnOval(a: number, b: number, q: Pt): {t: number; d: number} {
    const off = (t: number): number => dist(onOval(a, b, t).at, q);
    let best = 0, step = Math.PI / 24;
    for (let k = 1; k < 48; k++) if (off(k * step) < off(best)) best = k * step;
    for (; step > 1e-7; step /= 2) for (const t of [best - step, best + step]) if (off(t) < off(best)) best = t;
    return {t: best, d: off(best)};
}

/** The pool a thing stands in or at: an area with water in it, a pool that stands on the ground, or a tub. */
export function poolOf(doc: Pick<HomeDoc, 'zones' | 'items'>, i: Pick<Item, 'levelId' | 'x' | 'y'>): Id | null {
    let best: Id | null = null, least = NEAR + 1e-6;
    const meet = (id: Id, d: number): void => { if (d < least) { best = id; least = d; } };
    for (const z of Object.values(doc.zones)) if (isPool(z, i.levelId)) meet(z.id, wayTo(z.polygon, i));
    for (const x of Object.values(doc.items)) {
        if (isBasin(x, i.levelId)) {
            const q = rotate(sub(i, x), -x.rotation);
            meet(x.id, Math.hypot(q.x / (x.w / 2), q.y / (x.d / 2)) <= 1 ? 0 : nearestOnOval(x.w / 2, x.d / 2, q).d);
        }
        if (x.type !== 'hot-tub' || x.levelId !== i.levelId || x.hidden) continue;
        const q = rotate(sub(i, x), -x.rotation);
        meet(x.id, Math.hypot(Math.max(0, Math.abs(q.x) - x.w / 2), Math.max(0, Math.abs(q.y) - x.d / 2)));
    }
    return best;
}

/** Everything that holds garden water and has room for a pump. */
function tankAt(doc: Pick<HomeDoc, 'items'>, i: Pick<Item, 'id' | 'levelId' | 'x' | 'y'>, fits: (tank: Item) => boolean): Item | null {
    for (const x of Object.values(doc.items)) {
        const tech = x.levelId === i.levelId && x.id !== i.id && !x.hidden ? itemType(x.type)?.tech : undefined;
        if (!tech?.tank || tech.role !== 'store' || !tech.media.includes('garden')) continue;
        const q = rotate(sub(i, x), -x.rotation);
        if (Math.abs(q.x) <= x.w / 2 && Math.abs(q.y) <= x.d / 2 && fits(x)) return x;
    }
    return null;
}
/** The tank a thing stands in: its middle is within the box of that. */
export const tankOf = (doc: Pick<HomeDoc, 'items'>, i: Pick<Item, 'id' | 'levelId' | 'x' | 'y' | 'elevation' | 'h'>): Item | null =>
    tankAt(doc, i, x => { const up = i.elevation + i.h / 2 - x.elevation; return up >= 0 && up <= x.h; });

/** The bottom of a tank, and where a thing of this size can stand on it, in the tank's own directions. */
function bottomOf(tank: Item, i: Pick<Item, 'w' | 'd'>): {elevation: number; within: (q: Pt) => Pt} | null {
    const type = itemType(tank.type), holds = type?.tech?.tank?.({w: tank.w, d: tank.d, h: tank.h}, resolveParams(type, tank.params)).body;
    if (!holds) return null;
    const {at, size} = holds, x = Math.max(0, (size[0] - i.w) / 2), y = Math.max(0, (size[2] - i.d) / 2), m = tank.mirrored ? -at[0] : at[0];
    return {elevation: tank.elevation + at[1], within: q => ({x: Math.min(m + x, Math.max(m - x, q.x)), y: Math.min(at[2] + y, Math.max(at[2] - y, q.y))})};
}

const isSkimmer = (i: Pick<Item, 'type'>): boolean => i.type === 'pool-skimmer';
/** How far its middle is from the wall of the basin, towards the water. */
const inwards = (i: Pick<Item, 'type' | 'd'>): number => (isSkimmer(i) ? SKIMMER_PROUD : PROUD) - i.d / 2;
/** With its front that way. */
const facing = (to: Pt): number => turned((Math.atan2(-to.x, to.y) * 180) / Math.PI);
/** The height at which it belongs into the edge of an area, above its storey's floor. */
function depthIn(doc: HomeDoc, zone: Zone, i: Pick<Item, 'type' | 'h'>): number | null {
    const level = doc.levels.find(l => l.id === zone.levelId), set = zoneSettings(doc, zone.levelId).get(zone.id);
    if (!level || !set) return null;
    const {top, base} = zoneHeight(zone, set), water = top - level.elevation;
    if (!isSkimmer(i)) return water - INLET_DEPTH - i.h / 2;
    // the lid lies level with the rim where that leaves the mouth at the water
    const rim = base - level.elevation + (zone.border?.height ?? 0) + 0.004;
    return water + Math.min(SKIMMER_WATER + 0.035, Math.max(SKIMMER_WATER - 0.035, rim - water)) - i.h;
}
/** The same in a pool that stands on the ground. */
const depthOf = (pool: Item, i: Pick<Item, 'type' | 'h'>): number => pool.elevation + pool.h - POOL_FREE + (isSkimmer(i) ? SKIMMER_WATER - i.h : -INLET_DEPTH - i.h / 2);
/** In the wall of a pool that stands on the ground, at a place round it. */
function inBasin(pool: Item, i: Pick<Item, 'type' | 'd' | 'h'>, t: number): Place {
    const {at, out} = onOval(pool.w / 2 - POOL_WALL, pool.d / 2 - POOL_WALL, t), p = add(pool, rotate(add(at, mul(out, -inwards(i))), pool.rotation));
    return {x: r4(p.x), y: r4(p.y), rotation: facing(rotate(mul(out, -1), pool.rotation)), elevation: r4(depthOf(pool, i))};
}
const roundBasin = (pool: Item, p: Pt): {t: number; d: number} => nearestOnOval(pool.w / 2 - POOL_WALL, pool.d / 2 - POOL_WALL, rotate(sub(p, pool), -pool.rotation));

type Place = Pick<Item, 'x' | 'y' | 'rotation' | 'elevation'>;
/**
 * Where a thing goes that was put down at a pool or over a tank: into the edge with its front to the water, the skimmer's mouth at the
 * water, the inlet below it; the pump to the bottom of the tank. Null: it is no such thing, or nothing like that is there.
 */
export function intoWater(doc: HomeDoc, i: Item): Place | null {
    const meets = itemType(i.type)?.tech?.meets;
    if (meets === 'tank') {
        const tank = tankAt(doc, i, () => true), bottom = tank && bottomOf(tank, i);
        if (!tank || !bottom) return null;
        const p = add(tank, rotate(bottom.within(rotate(sub(i, tank), -tank.rotation)), tank.rotation));
        return {x: r4(p.x), y: r4(p.y), rotation: i.rotation, elevation: r4(bottom.elevation)};
    }
    if (meets !== 'pool') return null;
    let best: {zone: Zone; at: Pt; to: Pt} | {pool: Item; t: number} | null = null, least = NEAR;
    for (const zone of Object.values(doc.zones)) {
        if (!isPool(zone, i.levelId)) continue;
        const {inner} = zoneRings(zone);
        for (const [a, b] of edges(inner)) {
            const long = dist(a, b), hit = nearestOnSegment(i, a, b);
            if (long < 1e-6 || hit.d >= least) continue;
            // not round a corner, as long as the edge has room for it
            const along = norm(sub(b, a)), t = long > i.w ? Math.min(long - i.w / 2, Math.max(i.w / 2, hit.t * long)) : long / 2, at = add(a, mul(along, t)), side = {x: -along.y, y: along.x};
            best = {zone, at, to: pointInPolygon(add(at, mul(side, 0.01)), inner) ? side : mul(side, -1)};
            least = hit.d;
        }
    }
    for (const pool of Object.values(doc.items)) {
        const hit = isBasin(pool, i.levelId) ? roundBasin(pool, i) : null;
        if (hit && hit.d < least) { best = {pool, t: hit.t}; least = hit.d; }
    }
    if (!best) return null;
    if ('pool' in best) return inBasin(best.pool, i, best.t);
    const {zone, at, to} = best, elevation = depthIn(doc, zone, i), p = add(at, mul(to, inwards(i)));
    return elevation === null ? null : {x: r4(p.x), y: r4(p.y), rotation: facing(to), elevation: r4(elevation)};
}

// ---- it stays there ----

/** So exactly it has to sit in the edge to be at home there: what was put a little beside it on purpose stays where it is. */
const SEAT = 0.01;
const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
const turnBetween = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);
/** An edge of the drawn outline, from its first corner, and the way to the water. */
function edgeOf(z: Zone, k: number): {a: Pt; b: Pt; long: number; along: Pt; to: Pt} {
    const a = z.polygon[k]!, b = z.polygon[(k + 1) % z.polygon.length]!, along = norm(sub(b, a));
    return {a, b, long: dist(a, b), along, to: mul(leftOf(along), signedArea(z.polygon) > 0 ? -1 : 1)};
}
/** In which edge of an area a thing sits, and how far along it. */
function seatIn(z: Zone, i: Item): {k: number; s: number} | null {
    const deep = (rimOf(z)?.width ?? 0) / 2 + inwards(i);
    for (let k = 0; k < z.polygon.length; k++) {
        const {a, long, along, to} = edgeOf(z, k), q = sub(i, a), s = dot(q, along);
        if (s > 0 && s < long && Math.abs(dot(q, to) - deep) < SEAT && turnBetween(facing(to), i.rotation) < 1) return {k, s};
    }
    return null;
}
/** Where what sat in the edge of an area goes when that has become another one: into the same edge, as far from the corner that moved less. */
function withZone(was: HomeDoc, doc: HomeDoc, old: Zone, z: Zone, i: Item): Place | null {
    const seat = seatIn(old, i), before = seat && depthIn(was, old, i), now = seat && depthIn(doc, z, i);
    if (!seat || before === null || now === null) return null;
    // whoever let it in deeper or higher wants it so
    const elevation = r4(i.elevation + now - before);
    if (old.polygon.length !== z.polygon.length) {
        const to = intoWater({...doc, zones: {[z.id]: z}, items: {}}, i);
        return to && {...to, elevation};
    }
    const a = edgeOf(old, seat.k), b = edgeOf(z, seat.k), rim = (rimOf(z)?.width ?? 0) / 2;
    if (b.long < 1e-6) return null;
    const s = dist(a.a, b.a) <= dist(a.b, b.b) + 1e-9 ? seat.s : b.long - a.long + seat.s;
    // not round the corner, and no nearer to it than it was
    const room = Math.min(rim + i.w / 2, seat.s, a.long - seat.s), t = b.long > 2 * room ? Math.min(b.long - room, Math.max(room, s)) : b.long / 2;
    const p = add(add(b.a, mul(b.along, t)), mul(b.to, rim + inwards(i)));
    return {x: r4(p.x), y: r4(p.y), rotation: facing(b.to), elevation};
}
/** The same with a pool that stands on the ground: at the same place round it. */
function withBasin(old: Item, pool: Item, i: Item): Place | null {
    const {t} = roundBasin(old, i), seat = inBasin(old, i, t);
    if (dist(seat, i) > SEAT || turnBetween(seat.rotation, i.rotation) > 1) return null;
    return {...inBasin(pool, i, (old.mirrored ?? false) === (pool.mirrored ?? false) ? t : Math.PI - t), elevation: r4(i.elevation + depthOf(pool, i) - depthOf(old, i))};
}
/** And with a tank: at the same place of its bottom, as far as that is still there. */
function withTank(old: Item, tank: Item, i: Item): Place | null {
    const from = bottomOf(old, i), to = bottomOf(tank, i);
    if (!from || !to) return null;
    const q = rotate(sub(i, old), -old.rotation), p = add(tank, rotate(to.within((old.mirrored ?? false) === (tank.mirrored ?? false) ? q : {x: -q.x, y: q.y}), tank.rotation));
    return {x: r4(p.x), y: r4(p.y), rotation: turned(i.rotation + tank.rotation - old.rotation), elevation: r4(i.elevation + to.elevation - from.elevation)};
}

/**
 * Store reconciler. What sits in the edge of a pool stays in it when the pool is moved, reshaped or gets another height, as a door stays
 * in its wall; a pump stays in its tank. What was moved itself in the same step is where somebody wants it.
 */
export function stayInWater(draft: HomeDoc, before: HomeDoc): void {
    const items: Record<Id, Item> = plain(draft.items), zones: Record<Id, Zone> = plain(draft.zones), levels = plain(draft.levels), site = plain(draft.site);
    const ground = levels !== before.levels || site !== before.site;
    if (items === before.items && zones === before.zones && !ground) return;
    let doc: HomeDoc | null = null;
    for (const was of Object.values(before.items)) {
        const meets = itemType(was.type)?.tech?.meets, now = meets && items[was.id];
        if (!now || now.type !== was.type || (['x', 'y', 'rotation', 'elevation', 'levelId', 'w', 'd', 'h'] as const).some(k => now[k] !== was[k])) continue;
        let to: Place | null = null, levelId = was.levelId;
        const id = meets === 'pool' ? poolOf(before, was) : tankOf(before, was)?.id, old = id && before.items[id], next = id && items[id];
        if (!id) continue;
        if (old) {
            if (!next || next === old || next.type !== old.type && meets === 'pool') continue;
            to = meets === 'tank' ? withTank(old, next, was) : isBasin(old, old.levelId) ? withBasin(old, next, was) : null;
            levelId = next.levelId;
        } else {
            const zone = zones[id], last = before.zones[id]!;
            if (!zone || zone === last && !ground || !isPool(zone, zone.levelId)) continue;
            doc ??= {...before, items, zones, levels, site, walls: plain(draft.walls)};
            to = withZone(before, doc, last, zone, was);
            levelId = zone.levelId;
        }
        if (!to) continue;
        const x = draft.items[was.id]!;
        for (const k of ['x', 'y', 'rotation', 'elevation'] as const) if (Math.abs(to[k] - x[k]) > 1e-4) x[k] = to[k];
        if (x.levelId !== levelId) x.levelId = levelId;
    }
}
/** Is anything here that a change to the areas of the garden could bring together or part? */
export const asksForPools = (doc: Pick<HomeDoc, 'items'>): boolean => Object.values(doc.items).some(i => itemType(i.type)?.tech?.meets === 'pool');

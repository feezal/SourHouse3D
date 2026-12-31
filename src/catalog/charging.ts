// Which car a wall box charges, and the way its cable takes there. Nothing of it is stored: a point that is "plugged in" takes the
// nearest car with a port that its cable reaches, so moving the car, the box or a wall between them is all it takes to change it.
import type {HomeDoc, Id, Item, Level, Pt} from '../model/types.ts';
import type {V3} from '../geom/mesh.ts';
import {Floor, gapTo, lay, lengthOf, type Block} from '../geom/cable.ts';
import {hangs} from '../geom/hanging.ts';
import {leaning, leanOf} from '../geom/lean.ts';
import {openingPlace, wallAxisLength} from '../geom/openings.ts';
import {runsOf, standingHeight} from '../geom/outside.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {add, dist, dot, leftOf, mul, norm, pointInPolygon, rotate, sub} from '../geom/vec.ts';
import {levelGraph} from '../geom/walls.ts';
import {catalogVersion, itemType, resolveParams} from './index.ts';
import type {Charger, Params, Port} from './types.ts';
import {CABLE_R, loopsLeft} from './sets/charger.ts';

/** farther than this beyond its cable a car is not "too far off" but somewhere else */
const BEYOND = 5;
/** the grip of a plug stands out of the car by this much; the cable begins there */
export const GRIP = 0.145;
export const PLUGGED = ['plugged', 'plugged2'] as const, REST = ['rest', 'rest2'] as const;

export type Trouble = 'none' | 'noport' | 'blocked' | 'short';
export interface Plug {
    point: number;
    /** the car, also one the cable does not reach */
    car: Id | null;
    /** how long the cable has to be to get there, and how long it is */
    need: number;
    length: number;
    /** the middle of the cable from the box to the plug, in the world; also of one that is too short */
    line: V3[] | null;
    trouble: Trouble | null;
}

const place = (i: Item, level: Level, [x, y, z]: V3): V3 => {
    const o = rotate({x: i.mirrored ? -x : x, y: z}, i.rotation);
    return [i.x + o.x, level.elevation + i.elevation + y, i.y + o.y];
};
const paramsOf = (i: Item): Params => resolveParams(itemType(i.type)!, i.params);
export const chargerOf = (i: Item | undefined): Charger | null => (i && itemType(i.type)?.charger?.({w: i.w, d: i.d, h: i.h}, paramsOf(i))) || null;
export const portOf = (i: Item): Port | null => itemType(i.type)?.port?.(paramsOf(i), {w: i.w, d: i.d, h: i.h}) ?? null;
/** The points of a box whose cable is wanted in a car. */
const wanted = (i: Item, c: Charger): number[] => c.points.flatMap((_, k) => (i.params?.[PLUGGED[k]!] === true ? [k] : []));

interface Thing { ring: Block; /** the piece of furniture it is; walls and fences have none */ id?: Id }
const rect = (i: Item, w = i.w, d = i.d): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => add(i, rotate({x: (x! * w) / 2, y: (y! * d) / 2}, i.rotation)));

/** All that a cable on this storey's floor has to go around. */
function things(doc: HomeDoc, levelId: Id): Thing[] {
    const out: Thing[] = [];
    for (const [id, o] of levelGraph(doc, levelId).outlines) {
        const w = doc.walls[id];
        if (!w || w.hidden || (hangs(w) && Math.min(w.base ?? 0, w.baseB ?? w.base ?? 0) > 0.05)) continue;
        // through a door it goes, as people let it; a window has a sill
        const gaps = Object.values(doc.openings).filter(x => x.wallId === id && !x.hidden && x.sill < 0.05 && x.kind !== 'window');
        if (!gaps.length && !w.sagitta) out.push({ring: o.polygon});
        else if (!w.sagitta) {
            const u = norm(sub(w.b, w.a)), l = wallAxisLength(w), cuts = gaps.map(x => { const p = openingPlace(x, w), at = dot(sub(p.p, w.a), u); return [at - p.width / 2, at + p.width / 2] as const; }).sort((a, b) => a[0] - b[0]);
            let from = -1e3;
            for (const [a, b] of [...cuts, [l + 1e3, 0] as const]) {
                const ring = a > from ? between(o.polygon, w.a, u, from, a) : [];
                if (ring.length > 2) out.push({ring});
                from = Math.max(from, b);
            }
        } else for (let k = 0, at = 0; k + 1 < o.axis.length; k++) {
            const step = dist(o.axis[k]!, o.axis[k + 1]!), mid = at + step / 2;
            at += step;
            if (!gaps.some(x => Math.abs(mid - x.pos) < x.width / 2)) out.push({ring: [o.left[k]!, o.left[k + 1]!, o.right[k + 1]!, o.right[k]!]});
        }
    }
    for (const b of Object.values(doc.barriers)) if (b.levelId === levelId && !b.hidden && b.elevation < 0.1) for (const r of runsOf(b)) {
        const n = mul(leftOf(r.u), b.kind === 'hedge' ? 0.25 : 0.04);
        out.push({ring: [add(r.a, n), add(r.b, n), sub(r.b, n), sub(r.a, n)]});
    }
    for (const s of Object.values(doc.stairs)) if (s.levelId === levelId && !s.hidden && stairLayoutOf(doc, s).steps.length) out.push({ring: stairLayoutOf(doc, s).outline});
    for (const i of Object.values(doc.items)) {
        const type = itemType(i.type);
        if (i.levelId !== levelId || i.hidden || !type || i.h < 0.05 || type.mount === 'ceiling' || type.charger) continue;
        if (i.elevation > standingHeight(doc, levelId, i) + 0.12) continue;
        // of a tree only the trunk stands on the floor
        const most = type.category === 'plants' && i.h > 1.8 ? 0.35 : Infinity;
        out.push({ring: rect(i, Math.min(i.w, most), Math.min(i.d, most)), id: i.id});
    }
    return out;
}
/** What of an outline lies between two places along a line. */
function between(ring: readonly Pt[], o: Pt, u: Pt, from: number, to: number): Pt[] {
    const cut = (r: readonly Pt[], at: number, s: number): Pt[] => r.flatMap((a, i) => {
        const b = r[(i + 1) % r.length]!, da = s * (dot(sub(a, o), u) - at), db = s * (dot(sub(b, o), u) - at);
        return [...(da >= 0 ? [a] : []), ...(da >= 0 !== db >= 0 ? [add(a, mul(sub(b, a), da / (da - db)))] : [])];
    });
    return cut(cut(ring, from, 1), to, -1);
}

interface Way { line: V3[]; need: number }
class Garage {
    readonly #doc: HomeDoc;
    readonly #things = new Map<Id, Thing[]>();
    constructor(doc: HomeDoc) {
        this.#doc = doc;
    }
    #around(levelId: Id): Thing[] {
        let t = this.#things.get(levelId);
        if (!t) this.#things.set(levelId, t = things(this.#doc, levelId));
        return t;
    }
    /** The way of the cable of a point to a car, up to `BEYOND` longer than it is; null: something is between them. */
    way(box: Item, c: Charger, k: number, car: Item, port: Port): Way | null {
        const doc = this.#doc, level = doc.levels.find(l => l.id === box.levelId)!, {exits, drop} = c.points[k]!;
        const at = place(car, level, leaning(leanOf(doc, car))(port.at)), o = rotate({x: (car.mirrored ? -1 : 1) * port.out[0], y: port.out[2]}, car.rotation), flat = norm(o);
        // the cable hangs down beside the car, not under its mirrors
        const off = Math.max(0.27, car.w / 2 - Math.abs(port.at[0]) + 0.11), foot = add({x: at[0], y: at[2]}, mul(flat, off));
        const s = place(box, level, [drop[0], 0, drop[1]]), start = {x: s[0], y: s[2]};
        const blocks: Block[] = [];
        for (const t of this.#around(box.levelId)) {
            if (t.id !== undefined && t.id !== car.id) {
                // what stands under the box, and what the car stands in (a carport): that is not between them
                if (pointInPolygon(start, t.ring) || pointInPolygon(car, t.ring)) continue;
            }
            if (gapTo(foot, t.ring) < 0.02) return null;
            if (gapTo(start, t.ring) > 0) blocks.push(t.ring);
        }
        const floor = new Floor(blocks, [start, foot]), way = floor.way(start, foot, c.length) ?? floor.way(start, foot, c.length + BEYOND);
        if (!way) return null;
        const line = lay(exits.map(p => place(box, level, p)), floor.slack(way), [[foot.x, at[1] - 0.07, foot.y], [at[0] + flat.x * GRIP, at[1] - 0.025, at[2] + flat.y * GRIP]],
            p => level.elevation + standingHeight(doc, box.levelId, p), CABLE_R);
        return {line, need: lengthOf(line)};
    }
}

function find(doc: HomeDoc, all: boolean): Map<Id, Plug[]> {
    const out = new Map<Id, Plug[]>(), cars: {car: Item; port: Port | null}[] = [], open: {box: Item; c: Charger; k: number}[] = [];
    for (const i of Object.values(doc.items)) {
        const type = i.hidden ? undefined : itemType(i.type);
        if (type?.port) cars.push({car: i, port: portOf(i)});
        const c = type?.charger && doc.levels.some(l => l.id === i.levelId) ? chargerOf(i) : null;
        if (c) for (const k of all ? c.points.keys() : wanted(i, c)) open.push({box: i, c, k});
    }
    if (!open.length) return out;
    const garage = new Garage(doc), pairs: {of: number; car: Id; way: Way | null}[] = [];
    open.forEach(({box, c, k}, of) => {
        for (const {car, port} of cars) if (port && car.levelId === box.levelId && dist(car, box) < c.length + BEYOND + car.d / 2) pairs.push({of, car: car.id, way: garage.way(box, c, k, car, port)});
    });
    // the shortest cable first, so of two cars before two points each gets the one beside it
    pairs.sort((a, b) => (a.way?.need ?? Infinity) - (b.way?.need ?? Infinity) || a.of - b.of);
    const taken = new Set<Id>(), got = new Map<number, Plug>();
    for (const p of pairs) {
        const {c, k} = open[p.of]!;
        if (!p.way || p.way.need > c.length || taken.has(p.car) || got.has(p.of)) continue;
        taken.add(p.car);
        got.set(p.of, {point: k, car: p.car, need: p.way.need, length: c.length, line: p.way.line, trouble: null});
    }
    open.forEach(({box, c, k}, of) => {
        const left = pairs.filter(p => p.of === of && !taken.has(p.car)), short = left.find(p => p.way), near = (car: Item): boolean => car.levelId === box.levelId && dist(car, box) < c.length + car.d / 2;
        const shut = left.find(p => !p.way && near(doc.items[p.car]!)), other = cars.find(x => !x.port && near(x.car));
        const plug = got.get(of) ?? {
            point: k, length: c.length, need: short?.way?.need ?? 0, line: short?.way?.line ?? null, car: short?.car ?? shut?.car ?? other?.car.id ?? null,
            trouble: short ? 'short' as const : shut ? 'blocked' as const : other ? 'noport' as const : 'none' as const,
        };
        out.set(box.id, [...(out.get(box.id) ?? []), plug]);
    });
    return out;
}

const NOTHING: ReadonlyMap<Id, Plug[]> = new Map();
const known: {of: readonly unknown[]; plugs: ReadonlyMap<Id, Plug[]>}[] = [];
/** The plugs of all boxes, by the box. `all`: as if every point were plugged in, for whoever hands the house on with both states. */
export function plugsOf(doc: HomeDoc, all = false): ReadonlyMap<Id, Plug[]> {
    // asked for with every step of a drag, in nearly every house for nothing
    if (!Object.values(doc.items).some(i => itemType(i.type)?.charger && (all || PLUGGED.some(p => i.params?.[p] === true)))) return NOTHING;
    const of = [all, doc.items, doc.walls, doc.openings, doc.barriers, doc.stairs, doc.zones, doc.rooms, doc.levels, doc.site, catalogVersion()];
    const hit = known.find(k => k.of.every((v, i) => v === of[i]));
    if (hit) return hit.plugs;
    let plugs: ReadonlyMap<Id, Plug[]> = NOTHING;
    try {
        plugs = find(doc, all);
    } catch (e) {
        // all furniture is built after this: a wall nobody can make sense of must not take it away
        console.error('cables', e);
    }
    known.unshift({of, plugs});
    known.length = Math.min(known.length, 4);
    return plugs;
}
export const plugOf = (doc: HomeDoc, box: Id, point: number): Plug | undefined => plugsOf(doc).get(box)?.find(p => p.point === point);

/** The parameters a box is built with: its cable is in a car only where it reaches one, and what is not needed of it stays on the hook. */
export function asPlugged(params: Params, plugs: readonly Plug[]): Params {
    const out: Params = {...params, plugged: false, plugged2: false};
    for (const p of plugs) if (!p.trouble) Object.assign(out, {[PLUGGED[p.point]!]: true, [REST[p.point]!]: loopsLeft(params, p.need)});
    return out;
}

/** Plugs a point in or takes the plug out. */
export function setPlugged(i: Item, point: number, on: boolean): void {
    const params = {...i.params};
    if (on) params[PLUGGED[point]!] = true;
    else delete params[PLUGGED[point]!];
    i.params = params;
}
export const isPlugged = (i: Item, point: number): boolean => i.params?.[PLUGGED[point]!] === true;

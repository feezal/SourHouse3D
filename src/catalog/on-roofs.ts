// Solar panels and their roof: when the roof changes, what lies on it goes along.
import {current, isDraft} from 'immer';
import {asTheRoof, faceBelow, faceFrame, leaning, lieOn, onRoof, roofAround, sizeAt, standsInRoof, type OnRoof} from '../geom/on-roof.ts';
import {roofSurfaces, type SurfaceFace} from '../geom/roof.ts';
import {STACK, throughRoof} from '../geom/on-roof.ts';
import {dot, r4} from '../geom/vec.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {itemType, resolveParams} from './index.ts';

const plain = <T extends object>(x: T): T => (isDraft(x) ? (current(x as never) as T) : x);
const turnBy = (from: number, to: number): number => ((to - from + 540) % 360) - 180;

/** Which face of which roof it is, whatever became of its shape. */
const nameOf = ({body, face}: SurfaceFace): string => [body.owner.id, body.dormer?.id ?? '', body.cross?.edge ?? '', face.edge, face.part].join('|');

/**
 * Store reconciler. What lay on a roof keeps its distance from the eave and from the nearer verge when the roof gets another
 * pitch, height, length or place, and takes over the new slope. All that lies on one face moves together: a row stays a row.
 * When the face is gone it stays where it was (geom/on-roof.ts `roofTrouble` tells the user).
 */
export function followRoofs(draft: HomeDoc, before: HomeDoc): void {
    const items: Record<Id, Item> = plain(draft.items);
    const doc: HomeDoc = {...before, items, roofs: plain(draft.roofs), dormers: plain(draft.dormers), roofWindows: plain(draft.roofWindows), levels: plain(draft.levels)};
    const roofs = doc.roofs !== before.roofs || doc.dormers !== before.dormers || doc.roofWindows !== before.roofWindows || doc.levels !== before.levels;
    if (!roofs && items === before.items) return;

    const groups = new Map<string, {was: Item; now: Item; on: OnRoof; face: SurfaceFace}[]>();
    for (const id in items) {
        const now = items[id]!, was = before.items[id];
        if (!was || (!roofs && now === was) || !itemType(now.type)?.onRoof) continue;
        const below = faceBelow(before, was);
        if (!below) continue;
        if (!roofs) {
            if (now.levelId === was.levelId && asTheRoof(was, below.on)) resized(doc, draft.items[id]!, was, now);
            continue;
        }
        // whoever moved the house moved it too, and it lies as it should
        const there = now !== was && faceBelow(doc, now);
        if (there && asTheRoof(now, there.on) === asTheRoof(was, below.on) && Math.abs(now.elevation - there.on.elevation - was.elevation + below.on.elevation) < 2e-3) continue;
        const key = nameOf(below.face), all = groups.get(key);
        if (all) all.push({was, now, ...below});
        else groups.set(key, [{was, now, ...below}]);
    }
    if (!groups.size) return;
    const faces = new Map(roofSurfaces(doc).top.map(f => [nameOf(f), f]));
    for (const [key, group] of groups) {
        const old = group[0]!.face, next = faces.get(key);
        const known = next && next.body.roof.footprint.length === old.body.roof.footprint.length ? next : null;
        const to = known && follow(group.map(g => g.was), old, known);
        // on a flat roof only the roof's own direction tells that the house was turned
        const angle = (f: SurfaceFace): number => { const {d, flat} = faceFrame(f); return flat ? (Math.atan2(d.y, d.x) * 180) / Math.PI : 0; };
        const turned = known ? angle(known) - angle(old) : 0;
        group.forEach(({was, now, on}, k) => {
            const own = asTheRoof(was, on), x = draft.items[now.id]!;
            // corners came or went, or its face did: it lies down on what is there now
            const at = known && to ? lieOn(known, to[k]!, was, was.rotation + turned) : onRoof(doc, now, was, was.rotation, undefined, true);
            if (at) put(x, was, on, at, own);
        });
    }
}

/** Where the middles of the things go. */
function follow(items: readonly Item[], old: SurfaceFace, next: SurfaceFace): Pt[] {
    const a = faceFrame(old), b = faceFrame(next);
    const deep = items.map(i => dot(i, a.n)), atFront = Math.min(...deep) - a.eave < a.ridge - Math.max(...deep);
    const s = items.map(i => dot(i, a.d)), lo = Math.min(...items.map((i, k) => s[k]! - i.w / 2)) - a.lo, hi = a.hi - Math.max(...items.map((i, k) => s[k]! + i.w / 2));
    const left = b.lo - a.lo, right = b.hi - a.hi;
    // in the middle: with the verge that moves less
    const go = Math.abs(lo - hi) < 0.01 ? (Math.abs(left) <= Math.abs(right) ? left : right) : lo < hi ? left : right;
    return items.map((i, k) => {
        const t = deep[k]!;
        let up: number;
        if (a.flat || b.flat) up = atFront ? t - a.eave + b.eave : t - a.ridge + b.ridge;
        else {
            // measured at the lower edge, up the slope
            const lower = lieOn(old, i, i).d / 2, higher = lieOn(next, i, i).d / 2;
            up = b.eave + ((t - lower - a.eave) / a.cos) * b.cos + higher;
        }
        const along = s[k]! + go;
        return {x: b.d.x * along + b.n.x * up, y: b.d.y * along + b.n.y * up};
    });
}

function put(x: Item, was: Item, from: OnRoof, to: OnRoof, own: boolean): void {
    // what stands a little higher or was turned by hand keeps that
    const more = was.elevation - from.elevation;
    const next = {
        x: r4(to.p.x), y: r4(to.p.y), levelId: to.levelId, elevation: r4(to.elevation + (Math.abs(more) < 1e-3 ? 0 : more)),
        rotation: own ? to.rotation : (((was.rotation + turnBy(from.rotation, to.rotation)) % 360) + 360) % 360, ...(own ? {d: r4(to.d), h: r4(to.h)} : {}),
    };
    for (const k of ['x', 'y', 'elevation', 'rotation', 'd', 'h'] as const) if (next[k] !== undefined && Math.abs(next[k] - x[k]) > 1e-4) x[k] = next[k];
    if (x.levelId !== next.levelId) x.levelId = next.levelId;
}

/** Its size was changed on the roof: it goes on lying there. A typed depth or height stays as typed. */
function resized(doc: HomeDoc, x: Item, was: Item, now: Item): void {
    const deep = now.d !== was.d, high = now.h !== was.h;
    if (!(deep || high || now.w !== was.w) || Math.abs(turnBy(was.rotation, now.rotation)) > 1e-6 || now.elevation !== was.elevation) return;
    const {angle} = leaning(was.d, was.h), long = (l: number) => sizeAt(l, angle);
    const size = {...now};
    // the length follows from the one that was given
    if (deep !== high) {
        const step = deep ? long(1).d - long(0).d : long(1).h - long(0).h;
        if (step > 1e-6) Object.assign(size, long(((deep ? now.d - long(0).d : now.h - long(0).h)) / step));
    }
    const type = itemType(now.type)!, p = resolveParams(type, was.params), q = resolveParams(type, now.params);
    const still = now.x === was.x && now.y === was.y, field = still && ['columns', 'rows', 'gap'].some(k => p[k] !== q[k]);
    if (!field) {
        const at = onRoof(doc, now, size, now.rotation, now.levelId, true);
        if (at) put(x, was, faceBelow(doc, was)!.on, at, true);
        return;
    }
    // a field grows to the right and up the roof: its distances from verge and eave stay
    const {face, on, region} = faceBelow(doc, was)!, f = faceFrame(face);
    const lies = lieOn(face, was, size, now.rotation), side = dot({x: Math.cos((now.rotation * Math.PI) / 180), y: Math.sin((now.rotation * Math.PI) / 180)}, f.d) < 0 ? -1 : 1;
    const along = (side * (now.w - was.w)) / 2, up = f.flat ? 0 : (lies.d - was.d) / 2;
    const p1 = {x: was.x + f.d.x * along + f.n.x * up, y: was.y + f.d.y * along + f.n.y * up};
    put(x, was, on, lieOn(face, p1, size, now.rotation, region), true);
}

/**
 * Store reconciler. What comes out of a roof (a chimney) goes on ending as far above it as before when the roof changes or it is moved
 * along it; a foot inside the roof stays inside it, one further down (the chimney goes through the house) stays where it is. A height
 * or a size typed in the same step is the person's own and stays.
 */
export function standInRoofs(draft: HomeDoc, before: HomeDoc): void {
    const items: Record<Id, Item> = plain(draft.items), live = {roofs: plain(draft.roofs), dormers: plain(draft.dormers), levels: plain(draft.levels)};
    const roofs = live.roofs !== before.roofs || live.dormers !== before.dormers || live.levels !== before.levels;
    if (!roofs && items === before.items) return;
    let doc: HomeDoc | null = null;
    for (const id in items) {
        const now = items[id]!, was = before.items[id];
        if (!was || (!roofs && now === was) || !itemType(now.type)?.inRoof || now.type !== was.type) continue;
        if (now.elevation !== was.elevation || now.h !== was.h || now.levelId !== was.levelId) continue;
        const moved = now.x !== was.x || now.y !== was.y || now.rotation !== was.rotation || now.w !== was.w || now.d !== was.d;
        if (!roofs && !moved) continue;
        const from = standsInRoof(before, stemOf(was));
        if (!from) continue;
        doc ??= {...before, items, ...live, roofWindows: plain(draft.roofWindows)};
        const to = roofAround(doc, stemOf(now)), level = doc.levels.find(l => l.id === now.levelId);
        if (!to || !level) continue;
        const sunk = from.low - from.bottom, bottom = sunk <= 1 ? to.low - sunk : from.bottom + level.elevation - (before.levels.find(l => l.id === was.levelId)?.elevation ?? level.elevation);
        const top = to.high + (from.top - from.high), x = draft.items[id]!;
        if (top - bottom < 0.05) continue;
        const elevation = r4(bottom - level.elevation), h = r4(top - level.elevation - elevation);
        if (Math.abs(elevation - x.elevation) > 1e-4) x.elevation = elevation;
        if (Math.abs(h - x.h) > 1e-4) x.h = h;
    }
}

/** What of a thing goes through the roof: all of it (a chimney), or the mast in its middle (an aerial). */
export function stemOf<T extends Pick<Item, 'type' | 'w' | 'd'>>(i: T): T {
    const through = itemType(i.type)?.inRoof;
    return typeof through === 'object' ? {...i, ...through} : i;
}
/**
 * A thing that comes out of roofs, put down where a roof is over it: the storey, height and size with which it ends `above` the roof
 * (default: as much as a new one of its type is high). `foot`: it begins there, above its own storey's floor, and not inside the roof.
 * Null: it is no such thing, or no roof is there.
 */
export function intoRoof(doc: HomeDoc, i: Item, above?: number, foot?: number): Pick<Item, 'levelId' | 'elevation' | 'h'> | null {
    const type = itemType(i.type);
    return type?.inRoof ? throughRoof(doc, stemOf(i), above ?? Math.max(0.1, type.size.h - STACK.below), foot) : null;
}

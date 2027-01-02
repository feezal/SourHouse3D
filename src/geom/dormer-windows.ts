// The windows in the front of a dormer: which there are, where they were wanted and where they have room.
//
// The document keeps what was typed. Whatever does not fit is only built smaller or nearer: no window leaves the front, reaches into the
// tiles below or the roof above, or lies over another one.
import {dormerWindows, windowRef} from '../model/doc.ts';
import type {Dormer, DormerWindow, EntityRef, HomeDoc, Id, Opening, Pt} from '../model/types.ts';
import {type Region, dissolve, splitConvex} from './clip.ts';
import {type Cutter, DORMER_WALL, type DormerFrame, type RoofBody, type RoofSurfaces, type SolvedRoof, cutter, dormerBody, inFront, roofSurfaces, solveRoof, spansUnder} from './roof.ts';
import {type HingedShutters, heartOf, hingedShutters, shutterReach} from './shutters.ts';

/** More than anybody builds; keeps a file from outside from asking for thousands. */
export const MOST_WINDOWS = 8;
/** what stays of the front beside a window: the cheek and a strip for the frame */
const SIDE = DORMER_WALL + 0.05;
/** the narrowest pier between two windows */
const PIER = 0.05;
/** what stays above and below a window */
const RIM = 0.06;
const LEAST = 0.2;

export {dormerWindows};

/** In the parts and their names the windows after the first are told apart by this; '' for the one that goes by the dormer's id. */
export const windowSuffix = (w: DormerWindow): string => (w.id ? `:${w.id}` : '');
/** `frame:w2` → the frame of the window w2. */
export const windowPart = (part: string): {part: string; id: string | undefined} => {
    const i = part.indexOf(':');
    return i < 0 ? {part, id: undefined} : {part: part.slice(0, i), id: part.slice(i + 1)};
};

/** What a window is made of; everything else of a dormer is its walls and its roof. */
const WINDOW_PARTS = new Set(['frame', 'leaf', 'glass', 'handle', 'shutter', 'board']);
/** The built parts of a window belong to its dormer (`frame:w2`). Whoever points at one means the window: that reference, or the same one. */
export function pointedAt(r: EntityRef): EntityRef {
    if (r.kind !== 'dormer') return r;
    const {part, id} = windowPart(r.part ?? '');
    return WINDOW_PARTS.has(part) ? {...windowRef(r.id, id ? {id} : {}), part} : r;
}
/** The other way round: the dormer and the part of it. */
export function builtAs(r: EntityRef): EntityRef {
    if (r.kind !== 'dormerWindow') return r;
    const i = r.id.lastIndexOf(':'), id = r.id.slice(i + 1);
    return {kind: 'dormer', id: r.id.slice(0, i), part: `${r.part ?? 'frame'}${id === 'w1' ? '' : `:${id}`}`};
}

/** How far from the middle of a front the edge of a window may be. */
export const frontHalf = (d: Dormer): number => d.width / 2 - SIDE;

/** Side by side with the same piers: their middles, and by how much they have to be narrower to fit. */
function evenly(widths: readonly number[], w: number): {at: number[]; k: number} {
    const n = widths.length, sum = widths.reduce((a, b) => a + b, 0), room = w - 2 * SIDE, free = Math.max(0, room - (n - 1) * PIER);
    const k = sum > free ? free / sum : 1, gap = (w - sum * k) / (n + 1);
    if (n === 1) return {at: [0], k};
    const side = Math.max(gap, SIDE), pier = (w - 2 * side - sum * k) / (n - 1);
    let x = side - w / 2;
    return {k, at: widths.map(v => {
        const at = x + (v * k) / 2;
        x += v * k + pier;
        return at;
    })};
}

/** Where the middles of the windows are wanted, from the middle of the front to the right. */
export function wishedPlaces(d: Dormer): number[] {
    const all = dormerWindows(d), {at} = evenly(all.map(w => w.width), d.width);
    return all.map((w, i) => w.at ?? at[i]!);
}

/** What stands between a lower and an upper surface along a line: the area where the upper one is above the lower one. */
export function between(a: Pt, b: Pt, low: readonly Cutter[], high: readonly Cutter[]): Region[] {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const polys: Pt[][] = [];
    for (const lo of spansUnder(a, b, low)) {
        for (const hi of spansUnder(a, b, high)) {
            const t0 = Math.max(lo.t0, hi.t0), t1 = Math.min(lo.t1, hi.t1);
            if (t1 - t0 < 1e-7) continue;
            const z = (s: {t0: number; t1: number; z0: number; z1: number}, t: number): number => s.z0 + ((s.z1 - s.z0) * (t - s.t0)) / (s.t1 - s.t0);
            // a tall box over the stretch, cut from below by the lower line and from above by the upper one
            let poly: Pt[] | null = [{x: t0 * l, y: -1e3}, {x: t1 * l, y: -1e3}, {x: t1 * l, y: 1e3}, {x: t0 * l, y: 1e3}];
            const kl = (z(lo, t1) - z(lo, t0)) / ((t1 - t0) * l), kh = (z(hi, t1) - z(hi, t0)) / ((t1 - t0) * l);
            poly = splitConvex(poly, -kl, 1, z(lo, t0) - kl * t0 * l)[0];
            poly = poly && splitConvex(poly, -kh, 1, z(hi, t0) - kh * t0 * l)[1];
            if (poly) polys.push(poly);
        }
    }
    return dissolve(polys);
}
export const cuttersOf = (solved: SolvedRoof): Cutter[] => solved.faces.flatMap(f => f.pieces.map(p => cutter(p, f.plane)));

/** The front of a dormer: x in metres from its first corner (`f0`), y the elevation. */
export interface Front { regions: Region[]; a: Pt; b: Pt; own: Cutter[] }
export function dormerFront(body: RoofBody, fr: DormerFrame): Front {
    const base = body.level.elevation, own = cuttersOf(solveRoof(body.roof, base)), w = body.dormer!.width;
    const at = (u: number): Pt => ({x: fr.f0.x + fr.d.x * u + fr.n.x * 1e-4, y: fr.f0.y + fr.d.y * u + fr.n.y * 1e-4});
    const a = at(0), b = at(w), step = body.step;
    // the wall at the back of a cut stands between the floor and the slope, and a front with a door on the floor too
    if (fr.cut) {
        const z0 = step!.floor, z1 = base + body.roof.eave;
        return {a, b, own: [cutter(inFront(fr, -1, w + 1, -1, 1), {a: 0, b: 0, c: z1})], regions: z1 - z0 > LEAST ? [{outer: [{x: 0, y: z0}, {x: w, y: z0}, {x: w, y: z1}, {x: 0, y: z1}], holes: []}] : []};
    }
    if (step) return {a, b, own, regions: between(a, b, [cutter(inFront(fr, -1, w + 1, -1, 1), {a: 0, b: 0, c: step.floor})], own)};
    return {a, b, own, regions: between(a, b, cuttersOf(solveRoof(body.owner, base)), own)};
}

export interface WindowPlace {
    window: DormerWindow;
    /** its middle from the middle of the front, to the right as seen from outside; `sill` above the storey's floor. Null: there is no room for it at all */
    built: {at: number; width: number; height: number; sill: number} | null;
    /** the same in the front's own measures: along it from `f0`, elevations */
    hole: {u0: number; u1: number; z0: number; z1: number} | null;
    /** where it was wanted; without a sill of its own that is under the eave */
    wish: {at: number; sill: number};
    /** it is not built as it was typed */
    limited: boolean;
}

/** Where in a front windows can be: `half` to both sides of its middle, above `low`, below `topAt` of that place. Elevations. */
interface Room { half: number; low: number; /** the head of one without a sill of its own */ under: number; topAt(at: number): number; /** 1: from f0 to f1 is to the right */ right: 1 | -1 }
function roomIn(body: RoofBody, fr: DormerFrame, s: RoofSurfaces, front: Front): Room | null {
    const w = body.dormer!.width, eave = body.level.elevation + body.roof.eave, half = w / 2 - SIDE, wall = front.regions.length === 1 ? front.regions[0]! : null;
    if (!wall || half <= 0) return null;
    // clear of the big roof's tiles
    const skin = s.hides[s.bodies.findIndex(q => !q.dormer && q.owner === body.owner)] ?? [];
    const low = body.step ? body.step.floor + RIM : Math.max(...spansUnder(front.a, front.b, skin).flatMap(q => [q.z0, q.z1]), ...wall.outer.map(p => p.y).filter(y => y < eave - 0.3)) + RIM;
    // from f0 to f1 is to the left or to the right, depending on which way round the footprint was drawn
    const right = -fr.d.x * fr.n.y + fr.d.y * fr.n.x > 0 ? 1 : -1;
    const tops = spansUnder(front.a, front.b, front.own);
    const topAt = (x: number): number => {
        const t = (w / 2 + right * x) / w, on = tops.find(q => t >= q.t0 - 1e-9 && t <= q.t1 + 1e-9);
        return on ? on.z0 + ((on.z1 - on.z0) * (t - on.t0)) / (on.t1 - on.t0) : eave;
    };
    return {half, low, under: eave - RIM, topAt, right};
}

/** Where the threshold of a door is: as typed, else at what one steps on outside. Null for a window. */
const doorSill = (body: RoofBody, w: DormerWindow): number | null => (w.door && body.step ? (w.sill === undefined ? body.step.sill : body.level.elevation + w.sill) : null);

/** A door that is built lower than it was typed: how high the front (a dormer's eave, or the slope over the back of a cut) is, and how high it would have to be, above the storey's floor. */
export function doorRoom(doc: HomeDoc, id: Id): {has: number; needs: number; door: number} | null {
    const body = dormerBody(doc, id), fr = body?.frame, step = body?.step;
    if (!body || !fr || !step) return null;
    const short = windowPlaces(body, fr, roofSurfaces(doc)).filter(p => p.window.door && (!p.built || p.built.height < p.window.height - 1e-3)).toSorted((a, b) => b.window.height - a.window.height)[0];
    if (!short) return null;
    const up = body.level.elevation - step.floor, needs = (doorSill(body, short.window) ?? step.sill) - step.floor + short.window.height + RIM;
    return {has: body.roof.eave + up, needs: Math.ceil(needs * 100 - 1e-6) / 100, door: short.window.height};
}

export function windowPlaces(body: RoofBody, fr: DormerFrame, s: RoofSurfaces, front = dormerFront(body, fr)): WindowPlace[] {
    const d = body.dormer!, w = d.width, list = dormerWindows(d), base = body.level.elevation, wish = wishedPlaces(d), under = base + body.roof.eave - RIM;
    const wishedSill = (q: DormerWindow): number => q.sill ?? (doorSill(body, q) ?? under - q.height) - base;
    const nothing = (window: DormerWindow, i: number): WindowPlace => ({window, built: null, hole: null, wish: {at: wish[i]!, sill: wishedSill(window)}, limited: true});
    const room = roomIn(body, fr, s, front);
    if (!room) return list.map(nothing);
    const {half, low, topAt, right} = room;
    const {k} = evenly(list.map(q => q.width), w), scale = list.every(q => q.at === undefined) ? k : 1, scaled = scale < 1 ? evenly(list.map(q => q.width), w).at : wish;
    const boxes = list.map((q, i) => {
        const width = Math.min(q.width * scale, 2 * half), at = Math.max(width / 2 - half, Math.min(half - width / 2, scaled[i]!));
        const x0 = at - width / 2, x1 = at + width / 2;
        // under the eave as ever; one that has a sill may stand in the gable, as high as that goes at its corners
        const most = Math.min(topAt(x0), topAt(x1)) - RIM, sill = doorSill(body, q);
        if (sill !== null) return {x0, x1, z0: Math.max(low - RIM, sill), z1: Math.min(sill + q.height, most)};
        const z1 = q.sill === undefined ? under : Math.min(base + q.sill + q.height, most);
        return {x0, x1, z0: Math.max(low, q.sill === undefined ? z1 - q.height : base + q.sill), z1};
    });
    const order = boxes.map((_, i) => i).toSorted((i, j) => boxes[i]!.x0 + boxes[i]!.x1 - boxes[j]!.x0 - boxes[j]!.x1);
    order.forEach((i, n) => {
        for (const j of order.slice(n + 1)) {
            const p = boxes[i]!, q = boxes[j]!;
            if (Math.min(p.z1, q.z1) - Math.max(p.z0, q.z0) <= 0 || p.x1 + PIER <= q.x0 + 1e-9) continue;
            // both give way by the same
            const mid = (Math.min(p.x1, q.x1) + Math.max(p.x0, q.x0)) / 2;
            p.x1 = Math.min(p.x1, mid - PIER / 2);
            q.x0 = Math.max(q.x0, mid + PIER / 2);
        }
    });
    return list.map((window, i) => {
        const {x0, x1, z0, z1} = boxes[i]!;
        if (x1 - x0 <= LEAST || z1 - z0 <= LEAST) return nothing(window, i);
        const built = {at: (x0 + x1) / 2, width: x1 - x0, height: z1 - z0, sill: z0 - base}, u = [w / 2 + right * x0, w / 2 + right * x1].toSorted((p, q) => p - q);
        const off = (p: number, q: number): boolean => Math.abs(p - q) > 1e-3;
        return {
            window, built, hole: {u0: u[0]!, u1: u[1]!, z0, z1}, wish: {at: wish[i]!, sill: wishedSill(window)},
            limited: off(built.width, window.width) || off(built.height, window.height) || off(built.at, wish[i]!) || (window.sill !== undefined && off(built.sill, window.sill)),
        };
    });
}

/** The same for one dormer of a house; empty when it cannot be built. */
export function dormerPlaces(doc: HomeDoc, id: string): WindowPlace[] {
    const s = roofSurfaces(doc), body = dormerBody(doc, id);
    return body?.frame ? windowPlaces(body, body.frame, s) : [];
}

/** The window as an opening in a straight wall that stands where the front is; what belongs to it is worked out as for any other. */
const asOpening = ({window: w, built}: WindowPlace): Opening | null => built && {
    id: '', wallId: '', kind: 'window', type: w.door ? 'terrace' : 'window', pos: 0, width: built.width, height: built.height, sill: built.sill, sashes: w.sashes, boards: false, shutter: {...w.shutter, kind: 'hinged'},
};
const hingedAt = (p: WindowPlace | undefined): HingedShutters | null => {
    const o = p && asOpening(p);
    return o ? hingedShutters(o, {a: {x: -50, y: 0}, b: {x: 50, y: 0}, thickness: DORMER_WALL}) : null;
};
/** As high as a heart can be in the leaves of this window. */
export function heartRoom(p: WindowPlace | undefined): number | undefined {
    const h = hingedAt(p);
    return h ? heartOf(h).most : undefined;
}
/** Is there wall enough beside the window for the open leaves of hinged shutters? */
export function shuttersFit({places, dormer, topAt}: DormerFace, i: number): boolean {
    const reach = (p: WindowPlace, hung: boolean): [number, number] => {
        const h = hung ? hingedAt(p) : null, [l, r] = h ? shutterReach(h) : [-p.built!.width / 2, p.built!.width / 2];
        return [p.built!.at + l, p.built!.at + r];
    };
    const own = places[i];
    if (!own?.built || !own.hole) return false;
    const [a, b] = reach(own, true), {sill, height} = own.built, half = dormer.width / 2;
    return a >= -half && b <= half && [a, b].every(x => sill + height <= topAt(x) + RIM) && places.every((p, k) => {
        if (k === i || !p.built || p.built.sill >= sill + height || sill >= p.built.sill + p.built.height) return true;
        const [c, d] = reach(p, p.window.shutter?.kind === 'hinged');
        return d <= a || c >= b;
    });
}

/** The front of a dormer as one works on it: lengths along `right` from `mid`, heights above the floor of its storey. */
export interface DormerFace {
    dormer: Dormer;
    levelId: Id;
    /** world height of that floor */
    floor: number;
    /** the middle of its outer face */
    mid: Pt;
    /** to the right for whoever looks at it from outside */
    right: Pt;
    /** away from the house */
    out: Pt;
    /** how far from the middle a window may reach */
    half: number;
    low: number;
    under: number;
    topAt(at: number): number;
    places: WindowPlace[];
}
/** Null when it cannot be built. */
export function dormerFace(doc: HomeDoc, id: Id): DormerFace | null {
    const s = roofSurfaces(doc), body = dormerBody(doc, id), fr = body?.frame;
    if (!body?.dormer || !fr) return null;
    const front = dormerFront(body, fr), room = roomIn(body, fr, s, front), w = body.dormer.width, floor = body.level.elevation;
    if (!room) return null;
    const {half, low, under, topAt, right} = room;
    return {
        dormer: body.dormer, levelId: body.level.id, floor, half, low: low - floor, under: under - floor, topAt: at => topAt(at) - RIM - floor, places: windowPlaces(body, fr, s, front),
        mid: {x: fr.f0.x + fr.d.x * w / 2, y: fr.f0.y + fr.d.y * w / 2}, right: {x: fr.d.x * right, y: fr.d.y * right}, out: {x: -fr.n.x, y: -fr.n.y},
    };
}

/** On the plan: the piece of the front it takes. */
export const windowBox = (f: DormerFace, b: {at: number; width: number}): Pt[] => ([[-1, 0], [1, 0], [1, 1], [-1, 1]] as const).map(([s, k]) => {
    const u = b.at + s * b.width / 2, v = -k * DORMER_WALL;
    return {x: f.mid.x + f.right.x * u + f.out.x * v, y: f.mid.y + f.right.y * u + f.out.y * v};
});

export interface Spot { at: number; width: number; height: number; sill: number }
/** What the windows beside it leave of the front between two heights, from the left. `skip`: the index of the one that is asked for. */
export function freeSpans(face: DormerFace, low: number, high: number, skip = -1): [number, number][] {
    const taken = face.places.flatMap(({built: b}, i) => (b && i !== skip && b.sill < high - 1e-6 && low < b.sill + b.height - 1e-6 ? [[b.at - b.width / 2 - PIER, b.at + b.width / 2 + PIER] as const] : [])).toSorted((p, q) => p[0] - q[0]);
    const out: [number, number][] = [];
    let from = -face.half;
    for (const [a, b] of [...taken, [face.half, face.half] as const]) {
        if (a - from > LEAST) out.push([from, a]);
        from = Math.max(from, b);
    }
    return out;
}
/** Narrower than this nobody sets a window by hand. */
const NARROW = 0.4;
/**
 * Where a window of this size goes that is wanted at `at`: as high as the front allows, in the gap that is there. In a gap that is too narrow it
 * becomes narrower itself, unless the width is one that was typed. Null: there is no room.
 */
export function spotFor(face: DormerFace, size: {width: number; height: number; typed?: boolean}, at: number, skip = -1): Spot | null {
    const height = Math.min(size.height, floorCm(face.under - face.low)), sill = face.under - height;
    if (height < LEAST + 0.01) return null;
    const least = size.typed ? size.width : Math.min(size.width, NARROW);
    const gap = freeSpans(face, sill, face.under, skip).find(([a, b]) => at >= a - PIER && at <= b + PIER && b - a >= least - 1e-6);
    if (!gap) return null;
    const width = Math.min(size.width, floorCm(gap[1] - gap[0]));
    return {at: Math.max(gap[0] + width / 2, Math.min(gap[1] - width / 2, at)), width, height, sill};
}
const floorCm = (v: number): number => Math.floor(v * 100 + 1e-6) / 100;

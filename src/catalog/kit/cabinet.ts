// Cabinet making: carcasses, fronts with their gaps, drawers, rails, books. Used by the storage, kitchen and bath sets.
// Here everything is given by its edges ([from, to] on x, y, z) — that is how cabinets are drawn.
import type {Finish} from '../../model/types.ts';
import type {ParamSpec, SlotSpec} from '../types.ts';
import {alongGrain, extrude, roundedBox} from './shapes.ts';
import type {Model, Shaper} from './model.ts';

export type Span = [number, number];
/** the joint between two fronts */
export const GAP = 0.004;
export const FRONT = 0.018;

const rectPts = (a: number, b: number): [number, number][] => [[-a, -b], [a, -b], [a, b], [-a, b]];

/** A box by its edges. Hidden and crowded ones take r = 0 (12 instead of 108 triangles). */
export function board(s: Shaper, x: Span, y: Span, z: Span, r = 0): Shaper {
    if (x[1] - x[0] < 1e-5 || y[1] - y[0] < 1e-5 || z[1] - z[0] < 1e-5) return s;
    return s.add(alongGrain(roundedBox([x[1] - x[0], y[1] - y[0], z[1] - z[0]], r, 1), x[1] - x[0], y[1] - y[0], z[1] - z[0]), [(x[0] + x[1]) / 2, y[0], (z[0] + z[1]) / 2]);
}
/** `n` equal parts of a span. */
export const split = (s: Span, n: number, gap = 0): Span[] => {
    const w = (s[1] - s[0] - gap * (n - 1)) / n;
    return Array.from({length: n}, (_, i): Span => [s[0] + i * (w + gap), s[0] + i * (w + gap) + w]);
};
/** Parts in the ratio of the shares. */
export function shares(s: Span, parts: readonly number[]): Span[] {
    const sum = parts.reduce((a, b) => a + b, 0);
    let at = s[0];
    return parts.map((p): Span => {
        const from = at;
        at += (s[1] - s[0]) * p / sum;
        return [from, at];
    });
}
export const inset = (s: Span, by: number): Span => [s[0] + by, s[1] - by];

/** Two sides, bottom, top and back, open to the front. */
export function carcass(m: Model, slot: string, x: Span, y: Span, z: Span, o: {t?: number; r?: number; back?: string | false; top?: boolean} = {}): {x: Span; y: Span; z: Span} {
    const t = o.t ?? 0.018, r = o.r ?? 0.001, s = m.slot(slot);
    board(s, [x[0], x[0] + t], y, z, r);
    board(s, [x[1] - t, x[1]], y, z, r);
    const ix = inset(x, t);
    board(s, ix, [y[0], y[0] + t], z);
    if (o.top !== false) board(s, ix, [y[1] - t, y[1]], z);
    const zi: Span = [z[0] + 0.012, z[1]];
    if (o.back !== false) board(m.slot(o.back ?? slot), ix, y, [z[0] + 0.004, z[0] + 0.012]);
    return {x: ix, y: [y[0] + t, o.top === false ? y[1] : y[1] - t], z: zi};
}

export type FrontStyle = 'flat' | 'frame' | 'glass' | 'mirror';
export type HandleKind = 'none' | 'bar' | 'bow' | 'knob' | 'edge';

export interface FrontOpts {
    style?: FrontStyle | undefined;
    slot?: string;
    glassSlot?: string;
    mirrorSlot?: string;
    handleSlot?: string;
    handle?: HandleKind | undefined;
    /** where the handle sits: the side it is pulled at. 'top' and 'middle' lie across */
    pull?: 'left' | 'right' | 'top' | 'middle' | 'bottom';
    /** the handle's height for left/right: 'high' (base cabinets), 'mid' (wardrobes), 'low' (wall cabinets) */
    grip?: 'high' | 'mid' | 'low';
    length?: number;
    /** thickness */
    t?: number;
    /** the joint, half of it on each side */
    gap?: number;
}

const JOINT: Finish = {material: 'paint', color: '#25262a'};
/**
 * The dark in the joints around a front: a sheet inside it that shows only where the front ends. A joint is far thinner than a pixel
 * from across the room and its light is not worked out; without the sheet, white furniture has no drawing at all.
 */
export function joint(m: Model, x: Span, y: Span, face: number, hole = 0): void {
    const s = m.slot('joint', {finish: JOINT}), z: Span = [face - 0.005, face - 0.004], q = inset(x, 0.0004), r = inset(y, 0.0004);
    if (!hole) {
        board(s, q, r, z);
        return;
    }
    for (const e of [[q[0], q[0] + hole], [q[1] - hole, q[1]]] as Span[]) board(s, e, r, z);
    for (const e of [[r[0], r[0] + hole], [r[1] - hole, r[1]]] as Span[]) board(s, inset(q, hole), e, z);
}

/** A door or drawer front whose BACK lies at `z`; `x`, `y` are the opening it covers, the joints are taken off. */
export function front(m: Model, x0: Span, y0: Span, z: number, o: FrontOpts = {}): void {
    const t = o.t ?? FRONT, g = (o.gap ?? GAP) / 2, x = inset(x0, g), y = inset(y0, g), face = z + t;
    const [w, h] = [x[1] - x[0], y[1] - y[0]], s = m.slot(o.slot ?? 'front');
    const style = o.style ?? 'flat';
    if (style === 'flat' || (style === 'frame' && Math.min(w, h) < 0.13)) board(s, x, y, [z, face], 0.0015);
    else if (style === 'mirror') {
        board(s, x, y, [z, face - 0.004], 0.001);
        board(m.slot(o.mirrorSlot ?? 'mirror'), inset(x, 0.002), inset(y, 0.002), [face - 0.004, face], 0.001);
    } else {
        const f = Math.min(style === 'glass' ? 0.055 : 0.07, w * 0.22, h * 0.3);
        // one ring instead of four boards: a sixth of the triangles, and fronts come by the dozen
        const ring = extrude(rectPts(w / 2, h / 2), t, {axis: 'z', r: 0.0015, holes: [rectPts(w / 2 - f, h / 2 - f)]});
        s.add(alongGrain(ring, w, h, t), [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, z + t / 2]);
        if (style === 'glass') board(m.slot(o.glassSlot ?? 'glass', {glass: true}), inset(x, f - 0.004), inset(y, f - 0.004), [z + t * 0.4, z + t * 0.6]);
        else board(s, inset(x, f - 0.002), inset(y, f - 0.002), [z, face - 0.008]);
    }
    // a panel or a pane lies deeper than the sheet: there it is only a rim
    if (g > 0) joint(m, x0, y0, face - (style === 'mirror' ? 0.001 : 0), style === 'glass' || (style === 'frame' && Math.min(w, h) >= 0.13) ? g + 0.004 : 0);
    const kind = o.handle ?? 'none';
    if (kind === 'none') return;
    const hs = m.slot(o.handleSlot ?? 'handle'), pull = o.pull ?? 'middle', cx = (x[0] + x[1]) / 2, cy = (y[0] + y[1]) / 2;
    const across = pull === 'top' || pull === 'middle' || pull === 'bottom';
    const len = Math.min(o.length ?? (kind === 'edge' ? 0.12 : 0.16), (across ? w : h) * 0.7);
    if (across) {
        const hy = pull === 'middle' ? cy : pull === 'top' ? (kind === 'edge' ? y[1] : y[1] - Math.min(0.045, h / 2)) : y[0] + Math.min(0.045, h / 2);
        hs.handle([cx, hy, face], kind, len);
        return;
    }
    const hx = pull === 'left' ? x[0] + 0.035 : x[1] - 0.035;
    const off = kind === 'knob' ? 0.07 : len / 2 + 0.045;
    const hy = o.grip === 'high' ? y[1] - off : o.grip === 'low' ? y[0] + off : Math.min(Math.max(y[0] + off, 1.05), y[1] - off);
    hs.handle([hx, hy, face], kind, len, {vertical: true});
}

/** One door, or a pair when the opening is wide; the handles meet in the middle. */
export function doors(m: Model, x: Span, y: Span, z: number, o: FrontOpts & {pairFrom?: number; hinge?: 'left' | 'right'; count?: number} = {}): void {
    const n = o.count ?? (x[1] - x[0] > (o.pairFrom ?? 0.62) ? 2 : 1);
    split(x, n).forEach((q, i) => front(m, q, y, z, {...o, pull: (n === 1 ? o.hinge === 'right' : i % 2 === 1) ? 'left' : 'right'}));
}
/** Drawer fronts, given from the TOP down by their shares of the height. */
export function drawers(m: Model, x: Span, y: Span, z: number, parts: readonly number[], o: FrontOpts = {}): void {
    for (const q of shares(y, [...parts].reverse())) front(m, x, q, z, {pull: 'middle', ...o});
}

/** The clothes rail with hangers and clothes on it, so an open wardrobe reads as one. */
export function rail(m: Model, slot: string, x: Span, y: number, z: number, clothes?: {slots: string[]; length: number; depth: number; seed: number}): void {
    m.slot(slot).tube([[x[0], y, z], [x[1], y, z]], 0.0125, {sides: 8});
    if (!clothes) return;
    const rnd = random(clothes.seed), end = x[1] - (x[1] - x[0]) * 0.22;
    for (let at = x[0] + 0.05; at < end; at += 0.045 + rnd() * 0.03) {
        const l = clothes.length * (0.7 + rnd() * 0.3), d = clothes.depth * (0.86 + rnd() * 0.14), t = 0.018 + rnd() * 0.014;
        const s = m.slot(clothes.slots[Math.floor(rnd() * clothes.slots.length)]!), top = y - 0.05;
        // shoulders: a flat piece that slopes to both sides
        s.extrude([at, 0, z], [[-d / 2, top - l], [d / 2, top - l], [d / 2 * 0.94, top - 0.06], [0.05, top], [-0.05, top], [-d / 2 * 0.94, top - 0.06]], t, {axis: 'x'});
        m.slot(slot).tube([[at, top, z], [at, y + 0.012, z]], 0.0015, {sides: 4});
    }
}

/** Small and repeatable: the same seed gives the same shelf every time. */
export function random(seed: number): () => number {
    let a = (seed * 2654435761) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** A row of books standing on `y`, filling about `fill` of the width; their backs line up near `zFront`. `thick` > 1: fewer, thicker ones. */
export function books(m: Model, slots: readonly string[], x: Span, y: Span, zFront: number, seed: number, fill = 0.75, thick = 1): void {
    const rnd = random(seed), room = y[1] - y[0], end = x[0] + (x[1] - x[0]) * Math.min(1, fill * (0.75 + rnd() * 0.5));
    if (room < 0.12) return;
    let at = x[0] + 0.004, tone = Math.floor(rnd() * slots.length), h = 0.22;
    while (at < end) {
        const t = (0.016 + rnd() * 0.03) * thick;
        if (at + t > x[1] - 0.004) break;
        if (rnd() < 0.62) tone = Math.floor(rnd() * slots.length);
        // a series stands level, single volumes do not
        if (rnd() < 0.7) h = 0.18 + rnd() * 0.11;
        const hh = Math.min(h, room - 0.02), d = 0.13 + hh * 0.2;
        board(m.slot(slots[tone]!), [at, at + t - 0.001], [y[0], y[0] + hh], [zFront - d, zFront - rnd() * 0.016]);
        at += t;
    }
}

/* finishes and slots that come again and again */

export const WHITE: Finish = {material: 'lacquer', color: '#f1f0ec'};
export const ANTHRACITE: Finish = {material: 'lacquer', color: '#3b3e42'};
export const OAK: Finish = {material: 'wood', params: {species: 'oak'}};
export const PINE: Finish = {material: 'wood', params: {species: 'pine'}};
export const WALNUT: Finish = {material: 'wood', params: {species: 'walnut'}};
export const STEEL: Finish = {material: 'metal', params: {kind: 'steel'}};
export const CHROME: Finish = {material: 'metal', params: {kind: 'chrome'}};
export const BLACK: Finish = {material: 'metal', params: {kind: 'black'}};
export const GLASS: Finish = {material: 'glass'};
export const DARKGLASS: Finish = {material: 'screen'};
export const MIRROR: Finish = {material: 'mirror'};
export const CERAMIC: Finish = {material: 'ceramic'};
export const STONE: Finish = {material: 'granite'};

const SLOTS: Record<string, SlotSpec> = {
    body: {id: 'body', label: {de: 'Korpus', en: 'Carcass'}, finish: WHITE},
    front: {id: 'front', label: {de: 'Fronten', en: 'Fronts'}, finish: WHITE},
    inside: {id: 'inside', label: {de: 'Innenausstattung', en: 'Interior'}, finish: WHITE},
    handle: {id: 'handle', label: {de: 'Griffe', en: 'Handles'}, finish: STEEL},
    glass: {id: 'glass', label: {de: 'Glas', en: 'Glass'}, finish: GLASS},
    mirror: {id: 'mirror', label: {de: 'Spiegel', en: 'Mirror'}, finish: MIRROR},
    metal: {id: 'metal', label: {de: 'Metall', en: 'Metal'}, finish: STEEL},
    legs: {id: 'legs', label: {de: 'Füße', en: 'Legs'}, finish: BLACK},
    plinth: {id: 'plinth', label: {de: 'Sockel', en: 'Plinth'}, finish: WHITE},
    top: {id: 'top', label: {de: 'Platte', en: 'Top'}, finish: OAK},
    deco1: {id: 'deco1', label: {de: 'Inhalt 1', en: 'Contents 1'}, finish: {material: 'fabric', color: '#5d7283', params: {weave: 'smooth'}}},
    deco2: {id: 'deco2', label: {de: 'Inhalt 2', en: 'Contents 2'}, finish: {material: 'fabric', color: '#d8cfc0', params: {weave: 'smooth'}}},
    deco3: {id: 'deco3', label: {de: 'Inhalt 3', en: 'Contents 3'}, finish: {material: 'fabric', color: '#a4553f', params: {weave: 'smooth'}}},
};
export const DECO = ['deco1', 'deco2', 'deco3'];
/** The same slots where they are books (and vases), not clothes. */
export const BOOKS: SlotSpec[] = ['#4d6272', '#e2dacb', '#a65f45'].map((color, i) => ({
    id: DECO[i]!, label: {de: `Bücher ${i + 1}`, en: `Books ${i + 1}`}, finish: {material: 'paper', color},
}));
/** Slots by name, some with another finish: slots('body', {front: OAK}, 'handle'). */
export function slots(...list: (string | Record<string, Finish>)[]): SlotSpec[] {
    return list.flatMap(x => (typeof x === 'string' ? [SLOTS[x]!] : Object.entries(x).map(([id, finish]) => ({...SLOTS[id]!, finish}))));
}

export const flag = (id: string, de: string, en: string, on = false): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
export const choice = (id: string, de: string, en: string, options: Record<string, [string, string]>, first?: string): ParamSpec => ({
    id, label: {de, en}, type: 'select', default: first ?? Object.keys(options)[0]!,
    options: Object.entries(options).map(([value, [d, e]]) => ({value, label: {de: d, en: e}})),
});
export const FRONT_STYLES: Record<string, [string, string]> = {flat: ['Glatt', 'Flat'], frame: ['Rahmen', 'Framed'], glass: ['Glas', 'Glass']};
export const HANDLES: Record<string, [string, string]> = {
    bar: ['Stange', 'Bar'], bow: ['Bügel', 'Bow'], knob: ['Knopf', 'Knob'], edge: ['Griffleiste', 'Edge pull'], none: ['Ohne', 'None'],
};
export const handleParam = (first = 'bar'): ParamSpec => choice('handle', 'Griffe', 'Handles', HANDLES, first);

// Clothes on hooks and on hangers: what makes a coat rack one. A garment is a few rings of cloth, with sleeves, a collar and a front edge;
// no two are alike, and the same seed gives the same ones every time.
// Local axes of a garment: x across its shoulders, y up, z out of its front; its origin is what it hangs on (the hook, the axis of the rail).
import {MeshBuilder} from '../../geom/mesh.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import type {ParamSpec, PlanPath, SlotSpec} from '../types.ts';
import {choice, random} from './cabinet.ts';
import type {Span} from './cabinet.ts';
import type {Model} from './model.ts';
import {smooth, sweep} from './shapes.ts';
import {ellipsePath, linePath} from './symbols.ts';

export type Fill = 'none' | 'few' | 'full';
export type Wear = 'mixed' | 'outer' | 'light';
type Kind = 'jacket' | 'coat' | 'puffer' | 'shirt' | 'dress' | 'trousers' | 'scarf' | 'bag' | 'bare';

export const FILL: ParamSpec = choice('fill', 'Wie voll', 'How full', {none: ['Leer', 'Empty'], few: ['Ein paar Teile', 'A few things'], full: ['Voll', 'Full']}, 'few');
/** where a switch says whether anything hangs there at all; `first`: what it meant until there was a choice */
export const fillOn = (first: 'few' | 'full'): ParamSpec => choice('fill', 'Wie voll', 'How full', {few: ['Ein paar Teile', 'A few things'], full: ['Voll', 'Full']}, first);
export const WEAR: ParamSpec = choice('wear', 'Kleidung', 'Clothes', {mixed: ['Gemischt', 'Mixed'], outer: ['Jacken und Mäntel', 'Jackets and coats'], light: ['Hemden und Kleider', 'Shirts and dresses']});

const cloth = (color: string, weave: string): Finish => ({material: 'fabric', color, params: {weave}});
/** The colours of what hangs there. The first three are the slots the older pieces had for it. */
export const CLOTHES: SlotSpec[] = [cloth('#5d7283', 'smooth'), cloth('#d8cfc0', 'smooth'), cloth('#a4553f', 'smooth'), cloth('#2f3a4a', 'twill'), cloth('#737a5c', 'plain')]
    .map((finish, i) => ({id: `deco${i + 1}`, label: {de: `Kleidung ${i + 1}`, en: `Clothes ${i + 1}`}, finish}));
export const HANGERS: SlotSpec = {id: 'hanger', label: {de: 'Kleiderbügel', en: 'Hangers'}, finish: {material: 'wood', params: {species: 'beech'}}};
const CLOTH = CLOTHES.map(s => s.id);
/** what one sees into where a jacket hangs open: its own shadow */
const LINING: Finish = {material: 'fabric', color: '#2c2e34', params: {weave: 'smooth'}};

/** from the axis of a rail down to the collar of what hangs on a hanger there */
const NECK = 0.105;
/** how far the ends of a front lie over each other */
const LAP = 0.1;
/** shorter than this nothing is, however little room there is below */
const MIN = 0.45;
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * A sheet through rings from the top down, all with as many points. A ring that ends where it begins is closed; the outside is where one
 * sees the rings run from +x over +z (the front).
 */
function loft(rings: readonly (readonly V3[])[]): MeshData {
    const b = new MeshBuilder(), n = rings[0]!.length;
    let v = 0;
    rings.forEach((ring, j) => {
        if (j) v += dist(ring[0]!, rings[j - 1]![0]!);
        let u = 0;
        ring.forEach((p, i) => {
            if (i) u += dist(p, ring[i - 1]!);
            b.vertex(p, [0, 1, 0], u, v);
        });
    });
    for (let j = 0; j + 1 < rings.length; j++) for (let i = 0; i + 1 < n; i++) {
        const q = j * n + i;
        b.triangle(q, q + n + 1, q + n);
        b.triangle(q, q + 1, q + n + 1);
    }
    return smooth(b.build());
}
/**
 * Quilted: every band between two rings is a rib of its own. It is as flat as the others, but the light falls on it as on a roll, because its
 * upper rim looks up and its lower one down. Real rolls would take three times the triangles.
 */
function quilted(rings: readonly (readonly V3[])[]): MeshData {
    const b = new MeshBuilder(), n = rings[0]!.length;
    for (let j = 0; j + 1 < rings.length; j++) {
        const m = loft([rings[j]!, rings[j + 1]!]), normals = m.normals.slice();
        for (let i = 0; i < 2 * n; i++) {
            const y = normals[i * 3 + 1]! + (i < n ? 0.75 : -0.75), l = Math.hypot(normals[i * 3]!, y, normals[i * 3 + 2]!) || 1;
            normals.set([normals[i * 3]! / l, y / l, normals[i * 3 + 2]! / l], i * 3);
        }
        b.append({...m, normals});
    }
    return b.build();
}

/** One ring of a garment: half its width, how far it comes to the front and goes to the back, and how far its front stands open (negative: it laps over). */
interface Cut { y: number; a: number; f: number; b?: number; open?: number; fold?: number; x?: number; z?: number; /** the hem hangs lower in front and behind */ tail?: number }
function ring(c: Cut, n: number, folds: readonly number[], split: boolean): V3[] {
    const o = c.open ?? 0, gap = !split ? 0 : o > 0 ? Math.asin(Math.min(0.95, (o / c.a) ** (1 / 0.6))) : -LAP;
    const from = Math.PI / 2 + gap, to = Math.PI * 2.5 - gap;
    return Array.from({length: n + 1}, (_, k): V3 => {
        const t = from + (to - from) * k / n, cs = Math.cos(t), sn = Math.sin(t), g = 1 + (c.fold ?? 0) * folds[k % n]!;
        // one end of a lapped front lies on the other
        const lift = split && o <= 0 ? (k === n ? Math.min(0.007, c.f * 0.2) : k === 0 ? -0.002 : 0) : 0;
        return [
            (c.x ?? 0) + c.a * Math.sign(cs) * Math.abs(cs) ** 0.6 * (1 + (g - 1) * 0.3), c.y - (c.tail ?? 0) * sn * sn,
            (c.z ?? 0) + (sn >= 0 ? c.f : c.b ?? c.f) * Math.sign(sn) * Math.abs(sn) ** 0.8 * g + lift,
        ];
    });
}
const body = (cuts: readonly Cut[], n: number, folds: readonly number[], split: boolean): MeshData => loft(cuts.map(c => ring(c, n, folds, split)));
/** what is seen where a front stands open, a little inside it */
function lining(cuts: readonly Cut[], z: number): MeshData {
    const open = cuts.filter(c => (c.open ?? 0) > 0), last = open.at(-1), next = last && cuts[cuts.indexOf(last) + 1], b = new MeshBuilder();
    if (!last) return b.build();
    const side = (s: number): V3[] => open.map((c): V3 => [(c.x ?? 0) + s * Math.min(c.a * 0.8, c.open! * 1.7 + 0.012), c.y, (c.z ?? 0) + z]);
    // closed further down it ends in a point, open to the hem it ends with it
    const tip: V3[] = next ? [[next.x ?? 0, (last.y + next.y) / 2, (next.z ?? 0) + z]] : [];
    b.polygon([...side(-1), ...tip, ...side(1).reverse()], {normal: [0, 0, 1]});
    return b.build();
}
/** A sleeve hanging from `top`: a tube that closes on the shoulder and tapers to the cuff. */
function sleeve(top: V3, len: number, rx: number, rz: number, o: {sides: number; bend?: number; out?: number; ribs?: number}): MeshData {
    const at = (y: number, k: number, dx = 0, dz = 0): V3[] => Array.from({length: o.sides + 1}, (_, i): V3 => {
        const a = 2 * Math.PI * i / o.sides + 0.5;
        return [top[0] + dx + rx * k * Math.cos(a), top[1] - y, top[2] + dz + rz * k * Math.sin(a)];
    });
    const cap = at(-0.012, 0.3), cuff = at(len, 0.74, o.out ?? 0);
    if (!o.ribs) return loft([cap, at(0.035, 1), at(len * 0.52, 0.9, (o.out ?? 0) * 0.4, o.bend ?? 0), cuff]);
    const rings = Array.from({length: o.ribs + 1}, (_, i) => at(0.02 + (len - 0.02) * i / o.ribs!, 1 - 0.2 * i / o.ribs!, (o.out ?? 0) * i / o.ribs!));
    const b = new MeshBuilder();
    b.append(loft([cap, rings[0]!]));
    b.append(quilted(rings));
    return b.build();
}

interface Made { cloth: MeshData[]; dark: MeshData[]; /** it hangs on the hanger's bar, which is seen */ bar?: boolean }
interface Want { kind: Kind; seed: number; /** across the shoulders, sleeves and all */ width: number; /** from what it hangs on to its hem, at most */ drop: number; /** fewer points: in a cupboard, seen from the front only */ lean?: boolean }

/** Alternating in and out, each fold of its own depth. */
const foldsOf = (rnd: () => number, n: number): number[] => Array.from({length: n}, (_, i) => (i % 2 ? -1 : 1) * (0.35 + 0.65 * rnd()));

/** A garment on a hanger; its collar is NECK below the origin. */
function onHanger({kind, seed, width, drop, lean}: Want): Made {
    const rnd = random(seed), W = width * (0.93 + 0.07 * rnd()), top = -NECK, room = Math.max(MIN, drop - NECK), n = lean ? 8 : 12, folds = foldsOf(rnd, n), sides = lean ? 4 : 5;
    const long = (from: number, to: number): number => Math.min(room, from + (to - from) * rnd());
    const arms = (y: number, len: number, rx: number, rz: number, ribs = 0): MeshData[] => [-1, 1].map(s => sleeve([s * (W / 2 - rx), top - y, 0.004], len, rx, rz, {sides, bend: 0.012 * rnd(), out: s * (0.012 * rnd() - 0.009), ribs}));
    const collar = (a: number, f: number, open: number, rise: number, fall: number): MeshData => loft([
        ring({y: top + rise, a: a * 0.85, f: f * 0.85, open: open * 0.9}, lean ? 6 : 8, folds, true), ring({y: top - fall, a: a * 1.6, f: f * 2.1, open: open * 1.7 + 0.004}, lean ? 6 : 8, folds, true),
    ]);
    if (kind === 'trousers') {
        // folded over the bar: two layers, the waist a little shorter than the hems
        const L = long(0.5, 0.58), a = Math.min(0.14, W * 0.3), rod = top - 0.155;
        const cuts: Cut[] = [{y: rod + 0.006, a: a * 0.98, f: 0.007}, {y: rod - 0.012, a, f: 0.016}, {y: rod - L * 0.55, a: a * 0.96, f: 0.018, fold: 0.1}, {y: rod - L, a: a * 0.9, f: 0.017, fold: 0.2}];
        return {cloth: [body(cuts, 8, foldsOf(rnd, 8), false)], dark: [], bar: true};
    }
    if (kind === 'dress') {
        const L = long(0.92, 1.12), a = Math.min(0.17, W * 0.38), hem = W / 2 - 0.01, waist = 0.3 + 0.05 * rnd();
        const cuts: Cut[] = [
            {y: top + 0.004, a: a * 0.5, f: 0.008}, {y: top - 0.03, a: a * 0.93, f: 0.014}, {y: top - 0.17, a, f: 0.03}, {y: top - waist, a: a * 0.8, f: 0.024},
            {y: top - waist - (L - waist) * 0.45, a: a + (hem - a) * 0.55, f: 0.04, fold: 0.09}, {y: top - L, a: hem, f: 0.055, fold: 0.2, tail: 0.02 * rnd()},
        ];
        return {cloth: [body(lean ? cuts.filter((_, i) => i !== 1) : cuts, n, folds, false)], dark: []};
    }
    if (kind === 'puffer') {
        const L = long(0.66, 0.78), ribs = lean ? 4 : 5, a = W / 2 - 0.045, f = 0.05;
        const rings = Array.from({length: ribs + 1}, (_, i) => ring({y: top - 0.05 - (L - 0.05) * i / ribs, a: a * (i ? 1 : 0.97), f: f * (i === ribs ? 0.9 : 1)}, n, folds, false));
        const yoke = loft([ring({y: top + 0.04, a: 0.078, f: 0.046}, n, folds, false), ring({y: top + 0.002, a: 0.086, f: 0.05}, n, folds, false), rings[0]!]);
        return {cloth: [yoke, quilted(rings), ...arms(0.05, Math.min(0.6, L - 0.06), 0.052, 0.054, lean ? 2 : 3)], dark: []};
    }
    const shirt = kind === 'shirt', coat = kind === 'coat';
    const L = shirt ? long(0.7, 0.8) : coat ? long(0.98, 1.14) : long(0.64, 0.74), f = shirt ? 0.018 : coat ? 0.042 : 0.036, rx = shirt ? 0.038 : 0.047;
    // the sleeves hang on the edges of the body, inside the width, and are seen from the side and from the front
    const a = W / 2 - rx * 0.95, neck = shirt ? 0.055 : 0.065, open = shirt ? 0.022 : 0.03 + 0.025 * rnd(), short = shirt && rnd() < 0.3;
    const cuts: Cut[] = [
        {y: top + 0.01, a: neck, f: f * 0.55, open}, {y: top - 0.048, a: W / 2 - 0.012, f: f * 0.8, open: open * 0.75}, {y: top - 0.2, a, f, open: shirt ? -1 : open * 0.3},
        {y: top - (coat ? 0.5 : 0.42), a: a * (shirt ? 0.97 : 0.95), f: f * 0.97, open: -1, fold: 0.03},
        ...(coat ? [{y: top - 0.78, a: a * 0.99, f, open: -1, fold: 0.05}] : []),
        {y: top - L, a: a * (coat ? 1.04 : 1), f: f * 0.9, open: -1, fold: shirt ? 0.09 : 0.06, tail: shirt ? 0.03 + 0.02 * rnd() : 0},
    ];
    return {
        cloth: [body(lean ? cuts.filter((_, i) => i !== 3 || cuts.length < 6) : cuts, n, folds, true), ...arms(0.05, short ? 0.2 : Math.min(0.58 + 0.04 * rnd(), L - 0.03), rx, f * (shirt ? 1.15 : 1.08)), ...(lean ? [] : [collar(neck, f * 0.55, open, shirt ? 0.03 : 0.025, shirt ? 0.012 : 0.03)])],
        dark: lean ? [] : [lining(cuts, f * 0.2)],
    };
}

/** A garment on a hook by its loop, its back to the wall `back` behind the hook, and no further out than `depth` from there. */
function onHook({kind, seed, width, drop: given, lean}: Want, back: number, depth: number): Made {
    const drop = Math.max(MIN + 0.1, given);
    const rnd = random(seed), n = lean ? 8 : 14, folds = foldsOf(rnd, n), T = Math.min(0.13, depth - 0.008) / 1.12, lay = -back + 0.006;
    if (kind === 'scarf') {
        const f = Math.min(0.016, T / 4), ends = [-1, 1].map(s => {
            const len = Math.min(drop, 0.45 + 0.3 * rnd()), fl = foldsOf(rnd, 6), z = lay + f * 1.3 + (s > 0 ? f * 0.8 : 0), a = 0.045 + 0.012 * rnd();
            return body([{y: -0.002, a: 0.018, f, z}, {y: -0.07, a: a * 0.8, f, x: s * 0.03, z, fold: 0.15}, {y: -len * 0.6, a, f, x: s * 0.045, z, fold: 0.25}, {y: -len, a: a * 1.1, f: f * 0.8, x: s * (0.05 + 0.02 * rnd()), z, fold: 0.3, tail: 0.012}], 6, fl, false);
        });
        return {cloth: ends, dark: []};
    }
    if (kind === 'bag') {
        const k = Math.min(1, T / 0.15), f = 0.07 * k, z = lay + f * 1.02, a = 0.15 + 0.03 * rnd(), y = -(0.26 + 0.06 * rnd()), h = 0.3 + 0.05 * rnd();
        const straps = [-1, 1].map(s => sweep([[-a * 0.5, y, z + s * f * 0.4], [-a * 0.22, y * 0.42, z + s * 0.006], [0, -0.003, z - f * 0.5], [a * 0.22, y * 0.42, z + s * 0.006], [a * 0.5, y, z + s * f * 0.4]], 0.006, {sides: 4}));
        const cuts: Cut[] = [{y: y + 0.004, a: a * 0.93, f: f * 0.1, z}, {y, a, f: f * 0.45, z}, {y: y - h * 0.6, a: a * 0.98, f, z, fold: 0.04}, {y: y - h * 0.96, a: a * 0.9, f: f * 0.85, z}, {y: y - h, a: a * 0.5, f: f * 0.3, z}];
        return {cloth: [body(cuts, 8, foldsOf(rnd, 8), false), ...straps], dark: []};
    }
    const W = width * (0.93 + 0.07 * rnd()), rx = 0.046, S = W / 2 - rx * 0.95, f = T * 0.7, b = T * 0.3, z = lay + b * 1.1, long = (from: number, to: number) => Math.min(drop, from + (to - from) * rnd());
    const arms = (len: number, ribs = 0): MeshData[] => [-1, 1].map(s => sleeve([s * (S - rx * 0.05), -0.165, z + f * 0.42], len, rx, Math.min(0.044, f * 0.55), {sides: lean ? 4 : 6, bend: 0.01 + 0.015 * rnd(), out: s * (0.004 + 0.012 * rnd()), ribs}));
    if (kind === 'puffer') {
        const L = long(0.68, 0.8), rings = Array.from({length: 6}, (_, i) => ring({y: -0.19 - (L - 0.19) * i / 5, a: S * (i ? 1 : 0.96), f: f * (i === 5 ? 0.9 : 1), b, z}, n, folds, false));
        // it hangs by the loop in its high collar, and its shoulders fall away from there
        const yoke = loft([ring({y: 0.018, a: 0.07, f: f * 0.6, b: b * 0.8, z}, n, folds, false), ring({y: -0.045, a: 0.09, f: f * 0.72, b, z}, n, folds, false), ring({y: -0.1, a: S * 0.72, f: f * 0.86, b, z}, n, folds, false), rings[0]!]);
        return {cloth: [yoke, quilted(rings), ...arms(Math.min(0.58, L - 0.2), 3)], dark: []};
    }
    const coat = kind === 'coat', L = coat ? long(1, 1.14) : long(0.68, 0.78), open = 0.025 + 0.025 * rnd(), shut = coat || rnd() < 0.4;
    const cuts: Cut[] = [
        {y: -0.008, a: 0.034, f: f * 0.42, b: b * 0.7, z, open: 0.012}, {y: -0.075, a: S * 0.5 + 0.02, f: f * 0.78, b, z, open: open * 1.1}, {y: -0.185, a: S, f, b, z, open, fold: 0.03},
        {y: -0.42, a: S * 0.96, f: f * 0.97, b, z, open: shut ? open * 0.35 : open * 0.8, fold: 0.06},
        ...(coat ? [{y: -0.7, a: S, f: f * 0.95, b, z, open: -1, fold: 0.09}] : []),
        {y: -L, a: S * (coat ? 1.08 : 1.02), f: f * 0.9, b: b * 0.95, z, open: shut ? -1 : open, fold: 0.13, tail: 0.015 * rnd()},
    ];
    const collar = loft([ring({y: -0.012, a: 0.045, f: f * 0.45, b: b * 0.75, z, open: 0.016}, 8, folds, true), ring({y: -0.11, a: S * 0.5 + 0.06, f: f * 0.8 + 0.016, b: b + 0.004, z, open: open * 1.5 + 0.01}, 8, folds, true)]);
    return {cloth: [body(cuts, n, folds, true), ...arms(Math.min(0.58 + 0.04 * rnd(), L - 0.2)), ...(lean ? [] : [collar])], dark: [lining(cuts, f * 0.12)]};
}

/** The wire of a hanger over a rail of radius `r`, and its wooden shoulders (with the bar trousers hang on). */
function hanger(r: number, lean?: boolean): {wire: MeshData; wood(width: number, bar: boolean): MeshData} {
    const R = r + 0.003, path: V3[] = lean ? [[0, -NECK + 0.01, 0], [0, -R * 1.4, 0], [R, 0, 0], [0, R, 0], [-R, 0, 0]]
        : [[0, -NECK + 0.01, 0], [0, -R * 2.4, 0], [R, -R * 0.7, 0], [R * 0.75, R * 0.72, 0], [-R * 0.75, R * 0.72, 0], [-R, -R * 0.3, 0]];
    return {
        wire: sweep(path, 0.002, {sides: 3}),
        wood(width, bar) {
            const hw = width / 2 - 0.012, y = -NECK + 0.012, b = new MeshBuilder();
            b.append(sweep([[-hw, y - 0.055, 0], [-0.07, y - 0.008, 0], [0, y, 0], [0.07, y - 0.008, 0], [hw, y - 0.055, 0]], 0.006, {section: [[-0.006, -0.013], [0.006, -0.013], [0.006, 0.013], [-0.006, 0.013]], caps: true}));
            if (bar) b.append(sweep([[-hw + 0.01, y - 0.055, 0], [-hw + 0.03, y - 0.165, 0], [hw - 0.03, y - 0.165, 0], [hw - 0.01, y - 0.055, 0]], 0.005, {sides: 4}));
            return b.build();
        },
    };
}

/** What a piece lends its clothes: the slots for cloth, for the hangers' wood (without it there are wire hangers) and for their wire. */
export interface Wardrobe { cloth?: readonly string[]; hanger?: string; wire: string }
interface Piece { kind: Kind; slot: number; seed: number }
export interface OnRail extends Piece { x: number; turn: number }
export interface OnHook extends Piece { i: number; /** on a hanger, its front to the room */ flat: boolean; out: number }
export interface Choice { fill: Fill; wear: Wear; seed: number; /** on hooks: nothing hangs beyond these, where the piece ends with its sides */ within?: Span }

const THICK: Record<Kind, number> = {jacket: 0.075, coat: 0.085, puffer: 0.1, shirt: 0.04, dress: 0.06, trousers: 0.04, scarf: 0.05, bag: 0.1, bare: 0.03};
const RAIL: Record<Wear, Kind[]> = {
    mixed: ['jacket', 'shirt', 'coat', 'shirt', 'dress', 'puffer', 'trousers', 'jacket', 'shirt', 'dress'], outer: ['jacket', 'coat', 'puffer', 'jacket', 'coat'], light: ['shirt', 'dress', 'shirt', 'trousers', 'shirt', 'dress'],
};
const HOOK: Record<Wear, Kind[]> = {mixed: ['jacket', 'coat', 'scarf', 'puffer', 'bag', 'jacket', 'shirt'], outer: ['jacket', 'coat', 'puffer', 'jacket', 'scarf'], light: ['shirt', 'dress', 'bag', 'shirt', 'scarf']};
const small = (k: Kind): boolean => k === 'scarf' || k === 'bag';

/** What hangs where along a rail from x[0] to x[1]: the same for the piece and for its plan symbol. */
export function railPlan(x: Span, {fill, wear, seed}: Choice): OnRail[] {
    if (fill === 'none') return [];
    const rnd = random(seed), kinds = RAIL[wear], out: OnRail[] = [], len = x[1] - x[0], few = fill === 'few';
    const count = few ? Math.max(2, Math.min(7, Math.round(len / 0.24))) : Infinity, start = Math.floor(rnd() * kinds.length);
    let at = x[0] + (few ? len * (0.1 + 0.12 * rnd()) : 0.045), last = -1, before = 0;
    for (let i = 0; i < count; i++) {
        // one hanger among a few is waiting for the coat that is out
        const kind = few && i === count - 2 && count > 3 ? 'bare' : kinds[(start + i + (rnd() < 0.25 ? 1 : 0)) % kinds.length]!, t = THICK[kind];
        at += i ? before / 2 + t / 2 + (few ? 0.02 + 0.07 * rnd() + (i === Math.ceil(count / 2) ? len * 0.12 : 0) : 0.004 + 0.012 * rnd() + (rnd() < 0.12 ? 0.03 : 0)) : t / 2;
        if (at + t / 2 > x[1] - 0.04) break;
        let slot = Math.floor(rnd() * 5);
        if (slot === last) slot = (slot + 1 + Math.floor(rnd() * 3)) % 5;
        out.push({x: at, kind, slot, seed: seed * 977 + i * 31 + 7, turn: (rnd() - 0.5) * (few ? 22 : 12)});
        [last, before] = [slot, t];
    }
    return out;
}
/** half of what each takes along the wall; neighbours may lie over each other by what cloth gives way */
const HALF: Record<Kind, number> = {jacket: 0.2, coat: 0.2, puffer: 0.2, shirt: 0.21, dress: 0.21, trousers: 0.14, scarf: 0.07, bag: 0.16, bare: 0.2};
const near = (a: Kind, b: Kind): number => (HALF[a] + HALF[b]) * (small(a) || small(b) ? 0.7 : 0.36);
/** What hangs on which of the hooks at `xs` along a wall. Jackets need room; a scarf or a bag fits between them where there is some. */
export function hookPlan(xs: readonly number[], {fill, wear, seed, within}: Choice): OnHook[] {
    if (fill === 'none' || !xs.length) return [];
    const rnd = random(seed), kinds = HOOK[wear], out: OnHook[] = [], few = fill === 'few';
    const span = xs.at(-1)! - xs[0]!, want = few ? Math.max(1, Math.round((span + 0.2) / 0.42)) : xs.length;
    let last = -1, k = Math.floor(rnd() * 2);
    for (let i = few && xs.length > 2 ? Math.floor(rnd() * 2) : 0; i < xs.length && out.length < want; i++) {
        const before = out.at(-1), room = before ? xs[i]! - xs[before.i]! : Infinity;
        const fits = (kind: Kind): boolean => room >= near(before?.kind ?? kind, kind) && (!within || (xs[i]! - HALF[kind] >= within[0] && xs[i]! + HALF[kind] <= within[1]));
        // what is next in the row and has room here
        const j = kinds.findIndex((_, n) => fits(kinds[(k + n) % kinds.length]!));
        // a scarf instead of the jacket that has no room: only beside a jacket, or the row would be scarves
        if (j > 0 && small(kinds[(k + j) % kinds.length]!) && (!before || small(before.kind))) continue;
        if (j < 0 || (few && before && rnd() < 0.45 && xs.length - i > want - out.length)) continue;
        const kind = kinds[(k + j) % kinds.length]!;
        k += j + 1;
        let slot = Math.floor(rnd() * 5);
        if (slot === last) slot = (slot + 1 + Math.floor(rnd() * 3)) % 5;
        out.push({i, kind, slot, seed: seed * 613 + i * 37 + 3, flat: kind === 'shirt' || kind === 'dress', out: out.length % 2 * 0.03});
        last = slot;
    }
    return out;
}

const slotOf = (w: Wardrobe, i: number): string => { const c = w.cloth ?? CLOTH; return c[i % c.length]!; };
function put(m: Model, w: Wardrobe, made: Made, slot: number, at: V3, turn: number): void {
    const s = m.slot(slotOf(w, slot), {doubleSided: true});
    for (const mesh of made.cloth) s.add(mesh, at, {turn});
    for (const mesh of made.dark) m.slot('lining', {finish: LINING, doubleSided: true}).add(mesh, at, {turn});
}
function hang(m: Model, w: Wardrobe, p: Piece, at: V3, turn: number, o: {width: number; drop: number; r: number; lean?: boolean}): void {
    const h = hanger(o.r, o.lean), made: Made = p.kind === 'bare' ? {cloth: [], dark: [], bar: true} : onHanger({kind: p.kind, seed: p.seed, width: o.width, drop: o.drop, ...(o.lean ? {lean: true} : {})});
    m.slot(w.wire).add(h.wire, at, {turn});
    // under a coat nobody sees what it hangs on
    if (made.bar) m.slot(w.hanger ?? w.wire).add(h.wood(Math.min(0.42, o.width), p.kind === 'trousers'), at, {turn});
    put(m, w, made, p.slot, at, turn);
}

/**
 * Hangers with clothes on a rail along x at height `y`: `width` is what they take across the rail, `drop` the room below its axis, `r` its radius.
 */
export function dressRail(m: Model, w: Wardrobe, x: Span, y: number, z: number, o: Choice & {width?: number; drop: number; r?: number; lean?: boolean}): void {
    // a long rail that is full has thirty of them: each is made of fewer points then
    const plan = railPlan(x, o), lean = o.lean ?? plan.length > 14;
    for (const p of plan) hang(m, w, p, [p.x, y, z], 90 + p.turn, {width: o.width ?? 0.44, drop: o.drop, r: o.r ?? 0.0125, ...(lean ? {lean} : {})});
}
/**
 * Clothes on hooks: `hooks` are the points they hang from, along x, `back` how far behind them the wall is, `depth` how far from the wall they
 * may come, `drop` the room below.
 */
export function dressHooks(m: Model, w: Wardrobe, hooks: readonly V3[], o: Choice & {back: number; depth: number; drop: number; width?: number; r?: number}): void {
    // a long row that is full: each is made of fewer points, as on a long rail
    const plan = hookPlan(hooks.map(h => h[0]), o), lean = plan.length > 6;
    for (const p of plan) {
        const at = hooks[p.i]!, out = Math.min(p.out, Math.max(0, o.depth - 0.145));
        // on a hanger it hangs flat before the wall, as far out as its own thickness asks
        if (p.flat) hang(m, w, p, [at[0], at[1] - (o.r ?? 0.005) - 0.001, at[2] + Math.max(0, (p.kind === 'dress' ? 0.07 : 0.03) - o.back) + out / 2], 0, {width: Math.min(0.42, o.width ?? 0.42), drop: o.drop, r: o.r ?? 0.005});
        else put(m, w, onHook({kind: p.kind, seed: p.seed, width: o.width ?? 0.4, drop: o.drop, ...(lean ? {lean} : {})}, o.back, o.depth - out), p.slot, [at[0], at[1], at[2] + out], 0);
    }
}

/** The clothes rail of a cupboard with what hangs on it, so an open wardrobe reads as one. `depth`: what the clothes take across the rail, `length`: how far down they may hang. */
export function rail(m: Model, slot: string, x: Span, y: number, z: number, clothes?: {slots: string[]; length: number; depth: number; seed: number}): void {
    m.slot(slot).tube([[x[0], y, z], [x[1], y, z]], 0.0125, {sides: 8});
    // some of the rail stays free, as it does where somebody lives
    if (clothes) dressRail(m, {cloth: clothes.slots, wire: slot}, [x[0], x[1] - (x[1] - x[0]) * 0.16], y, z, {fill: 'full', wear: 'mixed', seed: clothes.seed, width: clothes.depth, drop: clothes.length + 0.05, lean: true});
}

/** A rail with hangers on the plan: a stroke across it for each. */
export function railSymbol(x: Span, z: number, o: Choice & {width?: number}): PlanPath[] {
    const w = (o.width ?? 0.44) / 2 - 0.02;
    return railPlan(x, o).map(p => {
        const s = Math.sin(p.turn * Math.PI / 180) * w, c = Math.cos(p.turn * Math.PI / 180) * w;
        return {style: 'line', d: linePath([p.x + s, z - c], [p.x - s, z + c])};
    });
}
/** What hangs on hooks, on the plan: a soft shape before the wall for each. `z`: the wall. */
export function hookSymbol(xs: readonly number[], z: number, o: Choice & {depth: number}): PlanPath[] {
    return hookPlan(xs, o).map(p => {
        const [rx, rz] = p.flat ? [0.2, 0.035] : p.kind === 'scarf' ? [0.07, 0.03] : p.kind === 'bag' ? [0.15, Math.min(0.07, o.depth / 2 - 0.01)] : [0.19, Math.min(0.065, o.depth / 2 - 0.01)];
        return {style: 'soft', d: ellipsePath(xs[p.i]!, z + 0.008 + rz, rx, rz)};
    });
}

/** A hat or a woollen cap lying on a shelf; `at` is the middle of its underside. */
export function hat(m: Model, w: Wardrobe, at: V3, seed: number): void {
    const rnd = random(seed), s = m.slot(slotOf(w, Math.floor(rnd() * 5)));
    if (rnd() < 0.5) s.lathe(at, [[0.155, 0.002], [0.16, 0.006], [0.088, 0.014], [0.082, 0.085], [0.068, 0.112], [0, 0.118]], {seg: 14, squash: 0.86, turn: rnd() * 60});
    else s.lathe(at, [[0.092, 0], [0.098, 0.035], [0.09, 0.09], [0.06, 0.135], [0, 0.15]], {seg: 12, squash: 0.8}).sphere([at[0], at[1] + 0.14, at[2]], 0.028, {seg: 6});
}

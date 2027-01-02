// Broadleaf trees and shrubs: a crown is some dozen tufts of twigs, set where the outline of the species has room for them, each held by a
// bough of its own. Between the tufts one sees the sky, and no two sides of a tree are the same.
import {norm3, type V3} from '../../../geom/mesh.ts';
import {thinness, type Cell} from '../atlas.ts';
import {add, anyway, around, clamp, cross, dot, Foliage, mix, random, sub, type Detail, type Tone} from './leaves.ts';
import {Wood} from './wood.ts';

/** How wide a crown is at its height 0…1: widest at `m`, `p` and `q` how it closes above and below. */
export type Outline = readonly [m: number, p: number, q: number];
export const OUTLINES = {
    round: [0.48, 2, 2], broad: [0.42, 2.6, 1.8], egg: [0.36, 1.9, 1.5], cone: [0.2, 1.35, 1.15], column: [0.42, 3.4, 2.2], umbrella: [0.68, 2.6, 1.7], vase: [0.74, 1.7, 1.25], dome: [0.06, 2, 1.7], bush: [0.5, 2.3, 1.9],
} satisfies Record<string, Outline>;
export const wide = ([m, p, q]: Outline, t: number): number => Math.max(0, 1 - Math.abs((t - m) / (t < m ? m : 1 - m)) ** p) ** (1 / q);

export interface Bloom { cell: Cell; count: number; /** width of a head ÷ of the crown */ size: number; /** heads stand up (1) or look to the side (0) or hang (−1) */ up?: number; /** share of the leaves that are there while it blooms */ leaves?: number; /** several cards make a round head */ round?: boolean; /** only on top of the crown */ top?: boolean; /** on the twigs all along */ along?: boolean }
export interface CrownShape {
    outline: Outline;
    cell: Cell;
    /** where the crown begins, share of the height */
    from: number;
    /** tufts, and how large one is ÷ half the width of the crown */
    tufts: number; tuft: number;
    /** how flat a tuft is: 1 round */
    flat?: number;
    /** how much of its surface leaves cover; 1 as usual */
    cover?: number;
    /** how uneven the outline is */
    rough?: number;
    /** how steeply boughs rise, 0…1 */
    rise?: number;
    /** thickness of the trunk ÷ height */
    trunk?: number;
    /** trunks from the ground */
    stems?: number;
    /** how far these lean apart: where they are at the top of the crown ÷ its half width */
    apart?: number;
    /** twigs that hang: on which share of the places, how long ÷ others */
    hang?: {cell: Cell; share: number; long: number} | undefined;
    /** leaves point up (1) or down (−1) */
    up?: number;
    /** width ÷ length of a twig */
    twig?: number;
    /** how far out the dark body within goes ÷ the crown */
    full?: number;
    /** nothing fills it from within: one sees through */
    airy?: boolean;
    /** the trunk goes on to the top */
    leader?: boolean;
    /** the long outer boughs bend over */
    arch?: number;
    bloom?: Bloom;
    fruit?: {cell?: Cell; count: number; /** metres */ size: number};
}
export interface Budget { cards: number; /** how much larger each is */ grow: number; wood: 0 | 1 | 2; tufts: number }
const BUDGET: Record<Detail, Budget> = {near: {cards: 1, grow: 1, wood: 2, tufts: 1}, middle: {cards: 0.24, grow: 1.9, wood: 1, tufts: 1}, far: {cards: 0.032, grow: 4.4, wood: 0, tufts: 1}, file: {cards: 0.085, grow: 2.9, wood: 1, tufts: 1}};
export function budget({detail, few = 1}: {detail: Detail; few?: number | undefined}): Budget {
    const b = BUDGET[detail];
    return {...b, cards: b.cards * few, grow: b.grow / Math.sqrt(few)};
}

export interface Grown { wood: Wood; leaves: Foliage; blossom: Foliage; fruit: Foliage }
export const empty = (seed: number, detail: Detail): Grown => ({wood: new Wood(random(seed * 31 + 7)), leaves: new Foliage(detail === 'file'), blossom: new Foliage(detail === 'file'), fruit: new Foliage(detail === 'file')});

export interface CrownSize { /** so much of the pieces there is room for (form.ts), 1 = all; what is left is larger */ few?: number; h: number; w: number; seed: number; detail: Detail; /** leaves at near */ cards: number; /** triangles there may be in all */ most?: number; /** 0…1 */ density: number; bloom: boolean; fruit: boolean; young: boolean }

export function crown(c: CrownShape, o: CrownSize): Grown {
    const g = empty(o.seed, o.detail), {wood, leaves, blossom} = g, r = random(o.seed * 97 + 13), R = o.w / 2, y0 = o.h * c.from, H = o.h - y0, b = budget(o), rough = c.rough ?? 0.13;
    const phase = r() * 6.28, wobble = (a: number, t: number): number => 1 + rough * (Math.sin(a * 2 + phase + t * 3) * 0.6 + Math.sin(a * 3 - phase * 2 + t * 7) * 0.5 + Math.sin(a * 5 + t * 11 + phase) * 0.35);
    const reachOf = (a: number, t: number): number => R * wide(c.outline, clamp(t, 0.01, 0.99)) * wobble(a, t);
    // ---- where the tufts are
    const count = Math.max(4, Math.round(c.tufts * (o.young ? 0.4 : 1))), size = R * c.tuft * (o.young ? 1.3 : 1), flat = c.flat ?? 0.8, tufts: {at: V3; r: number; a: number; t: number; out: number}[] = [];
    for (let i = 0, k = 0; i < count && k < count * 40; k++) {
        const t = (i + 0.2 + r() * 0.6) / count;
        // more of them where the crown is wide
        if (r() > 0.22 + wide(c.outline, t) * 0.9) { if (k % 4 === 3) i++; continue; }
        const a = i * 2.39996 + phase + (r() - 0.5) * 0.7, s = size * around(r, 1, 0.25), lim = Math.max(0, reachOf(a, t) - s * 0.55), out = r() < 0.24 ? 0.25 + r() * 0.4 : 0.82 + r() * 0.2, y = y0 + clamp(t * H, s * flat * (c.from < 0.06 ? 0.3 : 0.7), H - s * flat * 0.75);
        tufts.push({at: [Math.cos(a) * lim * out, y, Math.sin(a) * lim * out], r: s, a, t, out});
        i++;
    }
    tufts.push({at: [(r() - 0.5) * R * 0.15, o.h - size * flat * 0.8, (r() - 0.5) * R * 0.15], r: size, a: 0, t: 1, out: 0.5});
    // ---- trunk and boughs
    const stems = c.stems ?? 1, thick = (c.trunk ?? 0.017) * o.h * (o.young ? 0.72 : 1), sides = [0, 5, 7][b.wood]!, top = y0 + H * (c.leader ? 0.86 : 0.56);
    for (let k = 0; k < stems; k++) {
        const a = phase + (k / stems) * 6.283 + (r() - 0.5) * 0.5, lean = stems === 1 ? 0.06 : (c.apart ?? 0.5) * (0.7 + 0.5 * r()), foot = stems === 1 ? 0 : Math.min(R * 0.18, thick * 2.6), end: V3 = [Math.cos(a) * R * lean, top * (stems > 1 ? 0.8 + 0.3 * r() : 1), Math.sin(a) * R * lean];
        const t = thick * (stems === 1 ? 1 : 1.05 / stems ** 0.42) * around(r, 1, stems > 1 ? 0.25 : 0.06), path: V3[] = [[Math.cos(a) * foot, -0.01 * o.h, Math.sin(a) * foot]], n = b.wood === 2 ? 5 : 3, free = clamp((y0 / top) * 0.85, 0, 0.7);
        for (let i = 1; i <= n; i++) {
            const q = i / n, bend = q ** (1 + (c.arch ?? 0));
            path.push([path[0]![0] * (1 - q) + end[0] * bend + (i < n ? (r() - 0.5) * thick * 1.4 : 0), end[1] * q, path[0]![2] * (1 - q) + end[2] * bend + (i < n ? (r() - 0.5) * thick * 1.4 : 0)]);
        }
        if (stems === 1) wood.trunk(path, t, t * (c.leader ? 0.2 : 0.4), b.wood === 0 ? 3 : sides + b.wood - 1, b.wood, free);
        else wood.limb(path, t, t * (c.leader ? 0.22 : 0.45), b.wood === 0 ? (k < 3 ? 3 : 0) : stems > 4 ? sides - (b.wood === 2 ? 3 : 2) : sides, 0.25);
    }
    const order = tufts.toSorted((p, q) => Math.hypot(p.at[0], p.at[2]) + Math.abs(p.at[1] - top) * 0.6 - Math.hypot(q.at[0], q.at[2]) - Math.abs(q.at[1] - top) * 0.6);
    // wood takes its share and no more, or shrubs with many stems would have no leaves
    const logs = (o.most ?? Infinity) * (b.wood === 2 ? 0.34 : 0.3);
    if (b.wood) order.forEach((t, i) => {
        if (wood.mesh.triangleCount > logs) return;
        if (b.wood === 1 && i % ((o.few ?? 1) < 0.8 ? 3 : 2)) return;
        wood.reach(add(t.at, [0, -t.r * 0.25, 0]), {rise: c.rise ?? 0.6, tip: thick * 0.1, seg: b.wood === 1 ? 3 : i < 9 ? 5 : 3, bends: b.wood === 1 ? 2 : i < 9 ? 3 : 2, wild: 0.16, most: thick * 0.6});
    });
    // ---- leaves
    const mid: V3 = [0, y0 + H * 0.45, 0], less = o.bloom ? c.bloom?.leaves ?? 1 : 1, area = tufts.reduce((s, t) => s + t.r * t.r, 0), dense = 0.45 + 0.68 * o.density;
    const all = Math.max(8, Math.round(o.cards * b.cards * dense * less)), base = Math.sqrt((area * 15 * (c.cover ?? 1) * thinness(c.cell)) / Math.max(20, o.cards)) * b.grow, twig = c.twig ?? 0.9;
    // a tone for the whole plant, one for each tuft, one for each twig
    const own = (r() - 0.5) * 0.5;
    // within it is dark, but leafy: what one sees between the tufts are more twigs in the shade, and no smooth core
    const inner = o.detail === 'file' ? 0 : Math.round(all * (c.airy ? 0.07 : 0.17));
    for (let i = 0; i < inner; i++) {
        const t = 0.1 + 0.82 * r(), a = r() * 6.2832, out = (c.full ?? 0.62) * Math.sqrt(r()), k = reachOf(a, t) * out, L = base * 1.9 * around(r, 1, 0.2), dir: V3 = [Math.cos(a), 0, Math.sin(a)];
        const way = norm3(add(anyway(r), [0, 0.3, 0])), at: V3 = [dir[0] * k, y0 + t * H, dir[2] * k];
        leaves.card(c.cell, add(at, way, -L * 0.5), way, norm3(add(dir, anyway(r), 0.6)), L, L * twig, norm3(add(dir, [0, 0.3, 0])), {light: 0.24 + 0.14 * out + 0.08 * t, hue: -0.3});
    }
    // a few leaves for many tufts: some tufts go without
    const share = Math.max(1, tufts.length / all);
    for (const [i, t] of tufts.entries()) {
        if (Math.floor(i / share) === Math.floor((i - 1) / share)) continue;
        const n = Math.max(1, Math.round((all * t.r * t.r) / area)), q = random(o.seed * 7919 + i * 131 + 5), hue = own + (q() - 0.5) * 0.7, whole = norm3([t.at[0], (t.at[1] - mid[1]) * (R / H) * 1.5, t.at[2]]);
        for (let k = 0; k < n; k++) {
            const d = tilted(anyway(q), whole, 0.35), L = base * around(q, 1, 0.25), skin = 0.55 + 0.5 * q() ** 0.6, at: V3 = [t.at[0] + d[0] * t.r * skin, t.at[1] + d[1] * t.r * flat * skin, t.at[2] + d[2] * t.r * skin];
            const soft = norm3(add(mix(d, whole, 0.45), [0, 0.22, 0])), deep = clamp(Math.hypot(at[0], at[2]) / (R * 0.9)), high = clamp((at[1] - y0) / H);
            const tone: Tone = {light: clamp(0.34 + 0.3 * Math.max(deep, high * high) + 0.3 * skin + 0.16 * d[1] + 0.1 * high + (q() - 0.5) * 0.16, 0.28, 1.25), hue: hue + (q() - 0.5) * 0.6 + 0.25 * (high - 0.5)};
            const hangs = c.hang && q() < c.hang.share;
            if (hangs) {
                const l = Math.min(L * c.hang!.long, Math.max(L * 0.8, at[1] - o.h * 0.04)), way = norm3([d[0] * 0.2 + whole[0] * 0.18, -1, d[2] * 0.2 + whole[2] * 0.18]);
                leaves.card(c.hang!.cell, add(at, whole, t.r * 0.2), way, norm3([d[0] + (q() - 0.5), 0, d[2] + (q() - 0.5)]), l, Math.min(l * 0.8, L * 1.25), soft, tone);
                continue;
            }
            // most twigs lie on the tuft like scales, some stand out of it and make its outline
            const side = anyway(q), along = norm3(sub(side, [d[0] * dot(side, d), d[1] * dot(side, d), d[2] * dot(side, d)])), stands = q() < 0.3, way = norm3(add(add(mix(along, d, stands ? 0.62 : 0.3), [0, c.up ?? 0.15, 0]), whole, 0.15));
            leaves.card(c.cell, add(at, way, -L * 0.45), way, norm3(add(d, anyway(q), 0.55)), L, L * twig, soft, tone);
        }
    }
    if (o.bloom && c.bloom) flowers(blossom, c.bloom, tufts, {...o, R, H, y0, flat});
    else if (o.fruit && c.fruit) {
        const q = random(o.seed * 53 + 1), n = Math.round(c.fruit.count * (o.detail === 'near' ? 1 : o.detail === 'middle' ? 0.45 : 0.14) * (o.few ?? 1) * (o.young ? 0.25 : 1)), s = Math.max(c.fruit.size, o.h * 0.006) * (o.detail === 'near' ? 1 : o.detail === 'middle' ? 1.3 : 2);
        for (let i = 0; i < n; i++) {
            const t = tufts[Math.floor(q() * tufts.length)]!, d = anyway(q), whole = norm3([t.at[0], 0.001, t.at[2]]), dir = norm3(add(mix(d, whole, 0.5), [0, -0.25, 0])), at: V3 = [t.at[0] + dir[0] * t.r * 1.05, t.at[1] + dir[1] * t.r * flat * 1.05, t.at[2] + dir[2] * t.r * 1.05], tone = {light: 0.8 + 0.35 * q(), hue: (q() - 0.5) * 0.8};
            if (c.fruit.cell && o.detail !== 'file') { const a = q() * 3.14; for (const e of [0, 1.57]) g.fruit.card(c.fruit.cell, add(at, [0, s * 0.5, 0]), [0, -1, 0], [Math.cos(a + e), 0, Math.sin(a + e)], s * 1.2, s * 1.2, dir, tone); }
            else g.fruit.fruit(at, s / 2, tone);
        }
    }
    return g;
}
/** A direction turned towards another one. */
const tilted = (d: V3, to: V3, by: number): V3 => norm3(add(d, to, by));

export function flowers(f: Foliage, c: Bloom, tufts: readonly {at: V3; r: number}[], o: {seed: number; detail: Detail; w: number; h: number; R: number; H: number; y0: number; flat: number; young?: boolean; few?: number}): void {
    const q = random(o.seed * 41 + 3), share = {near: 1, middle: 0.5, far: 0.16, file: 0.2}[o.detail], n = Math.max(3, Math.round(c.count * share * (o.few ?? 1) * (o.young ? 0.35 : 1))), size = c.size * o.w * {near: 1, middle: 1.3, far: 2.2, file: 1.6}[o.detail] / Math.sqrt(o.few ?? 1) ** 0.5, up = c.up ?? 0.5;
    const area = tufts.reduce((s, t) => s + t.r * t.r, 0);
    let run = 0;
    const order: number[] = [];
    tufts.forEach((t, i) => { run += (t.r * t.r / area) * n; while (order.length < run) order.push(i); });
    for (const i of order.slice(0, n)) {
        const t = tufts[i]!, whole = norm3([t.at[0], (t.at[1] - o.y0 - o.H * 0.4) * (o.R / o.H) * 1.5, t.at[2]]), d = norm3(add(mix(anyway(q), whole, 0.5), [0, c.top ? 0.9 : 0.2, 0])), at: V3 = [t.at[0] + d[0] * t.r * 1.02, t.at[1] + d[1] * t.r * o.flat * 1.02, t.at[2] + d[2] * t.r * 1.02], s = size * around(q, 1, 0.22), soft = norm3(add(d, [0, 0.3, 0]));
        const tone: Tone = {light: 0.86 + 0.2 * q() + 0.08 * d[1], hue: (q() - 0.5) * 0.8};
        if (c.round && o.detail !== 'file') {
            // a ball of flowers: one card facing out and two across
            const a = beside2(d, q() * 6.28), e = cross(d, a);
            for (const [out, w, k] of [[d, a, 0.36], [norm3(mix(d, a, 0.62)), e, 0.16], [norm3(sub(d, mix([0, 0, 0], a, 1.5))), e, 0.16]] as const) f.card(c.cell, add(add(at, d, s * k), w, -s / 2), w, out, s, s, norm3(add(soft, out, 0.5)), tone);
            continue;
        }
        const way = norm3(c.along ? add(mix(d, anyway(q), 0.5), [0, up, 0]) : up < 0 ? [d[0] * 0.25, -1, d[2] * 0.25] : mix(d, [0, 1, 0], up)), turns = o.detail === 'near' && !c.along ? 2 : 1, side = beside2(way, q() * 3.14);
        // what looks out at one (a rose, a magnolia) is not seen along its stem
        const faces = c.cell === 'rose' || c.cell === 'truss' || c.cell === 'umbel';
        if (faces) { const a = beside2(d, q() * 6.28); f.card(c.cell, add(add(at, a, -s * 0.5), d, s * 0.12), a, norm3(add(d, anyway(q), 0.35)), s, s, soft, tone); continue; }
        for (let k = 0; k < turns; k++) f.card(c.cell, add(at, way, -s * 0.12), way, k ? cross(way, side) : side, s * (c.cell === 'panicle' || c.cell === 'wisteria' ? 1.25 : 1), s, soft, tone);
    }
}
function beside2(n: V3, turn: number): V3 {
    const s = norm3(Math.abs(n[1]) > 0.9 ? cross(n, [1, 0, 0]) : cross([0, 1, 0], n)), t = cross(n, s);
    return [s[0] * Math.cos(turn) + t[0] * Math.sin(turn), s[1] * Math.cos(turn) + t[1] * Math.sin(turn), s[2] * Math.cos(turn) + t[2] * Math.sin(turn)];
}

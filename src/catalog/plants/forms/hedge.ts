// A piece of a cut hedge, one or two metres of it: twigs on both faces and on top, dark inside. Pieces stand in a row and run into each other.
import {norm3, type V3} from '../../../geom/mesh.ts';
import {bodyAt, thinness, type Cell} from '../atlas.ts';
import {budget, empty, type Grown} from './crown.ts';
import {add, anyway, around, clamp, mix, random, type Detail} from './leaves.ts';

export const HEDGE_CUTS = ['box', 'trapeze', 'round', 'waves'] as const;
export type HedgeCut = (typeof HEDGE_CUTS)[number];
/** `ends`: it closes the row on both sides. `l` along the hedge, `t` across. */
export interface HedgePiece { cut: HedgeCut; ends: boolean; l: number; h: number; t: number }

/** Across the hedge from the foot on one side over the top to the other: z and height, 0…1 of half its thickness and its height. */
function section(cut: HedgeCut): readonly (readonly [number, number])[] {
    if (cut === 'trapeze') return [[1, 0], [0.62, 1], [-0.62, 1], [-1, 0]];
    if (cut === 'round') return [[1, 0], [1, 0.74], [0.9, 0.87], [0.6, 0.97], [0, 1], [-0.6, 0.97], [-0.9, 0.87], [-1, 0.74], [-1, 0]];
    return [[1, 0], [1, 1], [-1, 1], [-1, 0]];
}
const halfway = (a: readonly [number, number], b: readonly [number, number]): readonly [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** How high the top is along a piece, 0…1 of its length. */
const crest = (cut: HedgeCut, x: number): number => (cut === 'waves' ? 0.87 + 0.13 * Math.sin(Math.PI * x) ** 2 : 1);

export function hedge(p: HedgePiece, cell: Cell, o: {seed: number; detail: Detail; few: number; needles: boolean; density: number}): Grown {
    const g = empty(o.seed, o.detail), f = g.leaves, r = random(o.seed * 67 + 3), b = budget(o), {l, h, t} = p, half = t / 2, ring = section(p.cut), far = o.detail === 'far';
    const sides = ring.slice(1).map((q, i) => { const a = ring[i]!; return {a, q, long: Math.hypot((q[0] - a[0]) * half, (q[1] - a[1]) * h)}; }), around2 = sides.reduce((s, x) => s + x.long, 0), cap = p.ends ? t * h : 0, area = around2 * l + cap;
    const cards = 430 * l * (0.55 + 0.56 * o.density), n = Math.max(far ? 7 : 12, Math.round(cards * b.cards * (far ? 0.7 : 1))), L = Math.min(Math.sqrt((area * 5 * thinness(cell)) / cards) * b.grow, Math.min(t, h) * (far ? 1.1 : 0.7)), inset = Math.min(L * 0.3, half * 0.35), own = 0;
    // ---- the inside
    const [u0, v0, q] = bodyAt(o.needles ? 'needlemass' : 'mass'), fro = (k: number): number => (k % 2) * q, columns = (p.cut === 'waves' ? 2 : 1) * {near: 3, middle: 2, far: 1, file: 1}[o.detail];
    // its picture is laid to and fro from corner to corner, so a high side has a row of them in the middle
    const coarse = far && ring.length > 5 ? ring.filter((_, i) => i % 2 === 0) : ring.length > 5 || far ? ring : [ring[0]!, halfway(ring[0]!, ring[1]!), ring[1]!, ring[2]!, halfway(ring[2]!, ring[3]!), ring[3]!], light = {near: 0.56, middle: 0.7, far: 0.84, file: 0.6}[o.detail], xs = Array.from({length: columns + 1}, (_, i) => i / columns);
    const inside = (z: number, y: number, x: number): V3 => [(x - 0.5) * l, y <= 0 ? 0 : Math.max(0, y * h * crest(p.cut, x) - inset), z * (half - inset)];
    for (let i = 0; i + 1 < coarse.length; i++) {
        const [a, c] = [coarse[i]!, coarse[i + 1]!], nn = norm3([0, (a[0] - c[0]) * half, (c[1] - a[1]) * h]), ids = xs.map((x, m) => [a, c].map((e, k) => f.point(inside(e[0], e[1], x), nn, u0 + fro(m), v0 + fro(k + i), {light: light * (0.75 + 0.35 * e[1]), hue: own})));
        for (let k = 0; k < columns; k++) { f.face(ids[k]![0]!, ids[k + 1]![0]!, ids[k + 1]![1]!, nn); f.face(ids[k]![0]!, ids[k + 1]![1]!, ids[k]![1]!, nn); }
    }
    if (p.ends) for (const x of [0, 1]) {
        const nn: V3 = [x ? 1 : -1, 0, 0], ids = coarse.map(e => f.point(inside(e[0], e[1], x), nn, u0 + (e[0] + 1) * 0.5 * q, v0 + e[1] * q, {light: light * (0.75 + 0.35 * e[1]), hue: own}));
        for (let i = 1; i + 1 < ids.length; i++) f.face(ids[0]!, ids[i]!, ids[i + 1]!, nn);
    }
    // ---- the twigs
    const twig = (at: V3, out: V3, k: number): void => {
        const s = L * around(r, 1, 0.22), any = anyway(r), way = norm3(add(mix(any, [0, 1, 0], 0.2), out, -0.5 * (any[0] * out[0] + any[1] * out[1] + any[2] * out[2]) + 0.1)), up = at[1] / h;
        const base = add(add(at, way, -s * 0.5), out, -s * 0.12), low = Math.max(0.005, base[1]);
        f.card(cell, [base[0], low, base[2]], way, norm3(add(out, anyway(r), 0.4)), s, s * 0.95, norm3(add(out, any, 0.16)), {light: clamp((0.62 + 0.3 * up ** 0.6) * (0.84 + 0.32 * r()) + 0.1 * out[1], 0.3, 1.2), hue: own + Math.sin(k * 0.9) * 0.1 + (r() - 0.5) * 0.7});
    };
    for (let i = 0; i < n; i++) {
        let s = (((i + 0.5) * 0.7548777 + r() * 0.03) % 1) * area;
        const x = ((i + 0.5) * 0.5698403 + r() * 0.03) % 1;
        if (s < cap) { const side = i % 2 ? 1 : -1, y = (s / cap) * 0.97, e = across(ring, y); twig([side * (l / 2 - L * 0.12), y * h * crest(p.cut, 0), (x * 2 - 1) * e * half], [side, 0.05, 0], i); continue; }
        s = (s - cap) / l;
        const edge = sides.find(e => (s -= e.long) <= 0) ?? sides.at(-1)!, k = clamp(1 + s / edge.long), z = edge.a[0] + (edge.q[0] - edge.a[0]) * k, y = edge.a[1] + (edge.q[1] - edge.a[1]) * k;
        const face = norm3([0, (edge.a[0] - edge.q[0]) * half, (edge.q[1] - edge.a[1]) * h]);
        twig([(x - 0.5) * (l - (p.ends ? L * 0.3 : 0)), Math.max(0.01, y * h * crest(p.cut, x) - L * 0.1 * face[1]), z * (half - L * 0.12)], face, i);
    }
    return g;
}
/** Half its width at a height. */
function across(ring: readonly (readonly [number, number])[], y: number): number {
    for (let i = 0; i + 1 < ring.length; i++) { const [a, b] = [ring[i]!, ring[i + 1]!]; if (b[1] >= y && b[1] > a[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]); }
    return 0;
}

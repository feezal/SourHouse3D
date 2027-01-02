// What is cut, and what grows as closely as if it were: a body turned on its axis (or square), dark inside, with a skin of short twigs.
import {norm3, type V3} from '../../../geom/mesh.ts';
import {bodyAt, thinness, type Cell} from '../atlas.ts';
import {budget} from './crown.ts';
import {add, anyway, around, clamp, mix, random, type Detail, type Foliage, type Tone} from './leaves.ts';

/** From below to above: how far from the axis, and how high. `square`: a box instead of a round body. `at`: where its axis stands. */
export interface Solid { rings: readonly (readonly [r: number, y: number])[]; square?: boolean; at?: V3; /** depth ÷ width */ deep?: number }

const section = (a: number, square?: boolean): number => (square ? 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) : 1);
export const ball = (r: number, y: number, flat = 1, from = -1): Solid['rings'] => Array.from({length: 9}, (_, i) => { const a = Math.asin(from) + (Math.PI / 2 - Math.asin(from)) * (i / 8); return [Math.cos(a) * r, y + Math.sin(a) * r * flat] as const; });
export const box = (w: number, y0: number, y1: number, slope = 0): Solid['rings'] => [[w / 2 + slope, y0], [w / 2, y1], [0, y1]];
export const cone = (r: number, y0: number, y1: number, tip = 0.04): Solid['rings'] => [[r * 0.93, y0], [r, y0 + (y1 - y0) * 0.06], [r * tip, y1 - r * tip], [0, y1]];

export interface Skin {
    cell: Cell; seed: number; detail: Detail; cards: number; few?: number | undefined;
    /** how much the twigs stand out: 0 freshly cut */
    loose?: number;
    /** twigs go up along the body (arborvitae), instead of anyhow */
    up?: number;
    needles?: boolean;
    /** the light falls off towards the ground by this much */
    dark?: number;
    cover?: number;
    /** freshly clipped: the body itself is leaves, with this much light, and the twigs on it are short */
    trim?: number;
    /** no dark body: what is thin and seen from close by */
    hollow?: boolean;
}
export function skin(f: Foliage, solids: readonly Solid[], o: Skin): void {
    const r = random(o.seed * 61 + 9), b = budget(o), loose = o.loose ?? 0.3, areas = solids.map(s => s.rings.slice(1).map(([r1, y1], i) => { const [r0, y0] = s.rings[i]!; return Math.PI * (r0 + r1) * Math.hypot(r1 - r0, y1 - y0) * (s.square ? 1.27 : 1) * (1 + (s.deep ?? 1)) / 2; }));
    const sum = areas.flat().reduce((s, a) => s + a, 0), n = Math.max(14, Math.round(o.cards * b.cards)), L = Math.sqrt((sum * 4.2 * (o.cover ?? 1) * thinness(o.cell)) / Math.max(40, o.cards)) * b.grow * (o.trim ? 0.8 : 1), own = (r() - 0.5) * 0.4, lowest = Math.min(...solids.map(s => s.rings[0]![1])), highest = Math.max(...solids.map(s => s.rings.at(-1)![1]));
    const deepOf = (s: Solid): number => s.deep ?? 1, lit = (y: number): number => 1 - (o.dark ?? 0.22) * (1 - clamp((y - lowest) / (highest - lowest + 1e-6)) ** 0.6);
    for (const [k, s] of solids.entries()) {
        const c = s.at ?? [0, 0, 0], seg = s.square ? 8 : o.detail === 'near' ? (o.trim ? 20 : 14) : o.detail === 'middle' ? (o.trim ? 13 : 9) : 6, dk = deepOf(s), rmax = Math.max(...s.rings.map(x => x[0])), long = o.trim ? Math.min(L, rmax * (o.hollow ? 0.62 : 0.42)) : L, inset = o.trim ? Math.min(long * 0.16, rmax * 0.05) : Math.min(L * 0.45, rmax * 0.3), floats = s.rings[0]![1] > lowest + 1e-6 || s.rings[0]![0] < 1e-6;
        if (!o.hollow) {
            const lo = s.rings[0]![1], hi = s.rings.at(-1)![1], rows: number[][] = [], rings = s.rings.length > 5 && o.detail !== 'near' && !(o.trim && o.detail === 'middle') ? s.rings.filter((_, i) => i % 2 === 0) : s.rings;
            for (const [j, [x, y]] of rings.entries()) rows.push(Array.from({length: seg + 1}, (_, i) => {
                const a = ((i % seg) / seg) * 6.2832 + (s.square ? 0.7854 : 0), e = section(a, s.square) * Math.max(0, x - inset), [p, q] = [rings[Math.max(0, j - 1)]!, rings[Math.min(rings.length - 1, j + 1)]!], up = (p[0] - q[0]) / (Math.hypot(p[0] - q[0], q[1] - p[1]) + 1e-6);
                return mass(f, o.needles ? 'needlemass' : 'mass', [c[0] + Math.cos(a) * e, c[1] + clamp(y, floats ? lo + inset : lo, hi - inset * (o.needles && !o.trim ? 2.2 : 1)), c[2] + Math.sin(a) * e * dk], norm3([Math.cos(a), up + 0.1, Math.sin(a)]), i, j, {light: (o.trim ?? (o.needles ? 0.6 : 0.3)) * lit(y), hue: own - 0.15});
            }));
            for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < seg; i++) {
                const a = ((i + 0.5) / seg) * 6.2832 + (s.square ? 0.7854 : 0), out: V3 = [Math.cos(a), rings[j]![0] - rings[j + 1]![0] + 0.02, Math.sin(a)];
                f.face(rows[j]![i]!, rows[j + 1]![i]!, rows[j + 1]![i + 1]!, out);
                f.face(rows[j]![i]!, rows[j + 1]![i + 1]!, rows[j]![i + 1]!, out);
            }
        }
        let owed = 0;
        for (const [i, area] of areas[k]!.entries()) {
            const [r0, z0] = s.rings[i]!, [r1, z1] = s.rings[i + 1]!;
            owed += (area / sum) * n;
            for (; owed > 0; owed--) {
                // as many on each piece of the skin: further out there is more of it
                const q = r(), u = Math.abs(r1 - r0) < 1e-6 ? q : (Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * q) - r0) / (r1 - r0), a = s.square ? Math.floor(r() * 4) * 1.5708 + Math.atan(r() * 2 - 1) : r() * 6.2832, x = r0 + (r1 - r0) * u, y = z0 + (z1 - z0) * u, e = section(a, s.square) * x;
                const dir = s.square ? (Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? [Math.sign(Math.cos(a)), 0] : [0, Math.sign(Math.sin(a))]) : [Math.cos(a), Math.sin(a)], l = Math.hypot(r1 - r0, z1 - z0) + 1e-9, out = norm3([dir[0]! * (z1 - z0) / l, (r0 - r1) / l, dir[1]! * (z1 - z0) / l]);
                const at: V3 = [c[0] + Math.cos(a) * e, c[1] + y, c[2] + Math.sin(a) * e * dk], len = long * around(r, 1, 0.25) * (o.needles && !o.trim ? 1.18 * (0.62 + 0.38 * clamp((highest - y - c[1]) / (long * 1.5))) : 1), any = anyway(r), soft = norm3(add(out, any, 0.16));
                const way = norm3(add(add(mix(any, [0, 1, 0], o.up ?? 0.15), out, loose * (0.3 + r()) - 0.1), [0, 0.05, 0])), across = norm3(add(out, anyway(r), 0.35 + loose * 0.5));
                // after the shears twigs lie along the body, or it would look like a bare ball with splinters in it
                const k = o.trim ? way[0] * out[0] + way[1] * out[1] + way[2] * out[2] : 0, lies = o.trim ? norm3(add(way, out, 0.12 + 0.2 * r() - k)) : way;
                f.card(o.cell, add(add(at, lies, -len * 0.5), out, o.trim ? len * 0.02 : -len * 0.1), lies, across, len, len * 0.9, soft, {light: clamp(lit(y) * (0.86 + 0.3 * r() + 0.08 * out[1]), 0.3, 1.25), hue: own + (r() - 0.45) * 0.8});
            }
        }
    }
}
/** A band of dark leaves along a line, as the body of what winds; `flat`: its height ÷ its width. */
export function band(f: Foliage, points: readonly {at: V3; r: number}[], flat: number, o: {seg: number; needles: boolean; light: number; /** how much of the picture lies on one face: less on small ones, or from some steps away it is only grey */ grain?: number}): void {
    const rows = points.map(({at, r}, i) => {
        const a = points[Math.max(0, i - 1)]!.at, b = points[Math.min(points.length - 1, i + 1)]!.at, side = norm3([b[2] - a[2] + 1e-9, 0, a[0] - b[0]]), rim = Math.min(i, points.length - 1 - i), end = rim === 0 ? 0.05 : rim === 1 ? 0.72 : 1;
        return Array.from({length: o.seg + 1}, (_, j) => {
            const w = ((j % o.seg) / o.seg) * 6.2832 + 0.5, x = Math.cos(w) * r * end, y = Math.sin(w) * r * flat * end, n = norm3([side[0] * Math.cos(w), Math.sin(w), side[2] * Math.cos(w)]);
            return {n, id: mass(f, o.needles ? 'needlemass' : 'mass', [at[0] + side[0] * x, Math.max(0, at[1] + y), at[2] + side[2] * x], n, i * (o.grain ?? 1), j * (o.grain ?? 1), {light: o.light * (0.85 + 0.25 * Math.sin(w)), hue: 0})};
        });
    });
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < o.seg; j++) {
        const [p, q] = [rows[i]!, rows[i + 1]!], n = norm3(add(p[j]!.n, p[j + 1]!.n));
        f.face(p[j]!.id, q[j]!.id, q[j + 1]!.id, n);
        f.face(p[j]!.id, q[j + 1]!.id, p[j + 1]!.id, n);
    }
}
/** A point of the dark body: the picture is laid to and fro over it. */
function mass(f: Foliage, cell: 'mass' | 'needlemass', p: V3, n: V3, u: number, v: number, t: Tone): number {
    const [u0, v0, q] = bodyAt(cell), fro = (x: number): number => { const k = Math.abs(x % 2); return k > 1 ? 2 - k : k; };
    return f.point(p, n, u0 + fro(u) * q, v0 + fro(v) * q, t);
}

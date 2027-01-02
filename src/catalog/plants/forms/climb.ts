// Climbers: on a wall, on a trellis or over an arch. The wall is behind them (−z); what they climb on is made in sets/garden-plants.ts.
import {norm3, type V3} from '../../../geom/mesh.ts';
import {thinness, type Cell} from '../atlas.ts';
import {budget, empty, type CrownSize, type Grown} from './crown.ts';
import {add, around, clamp, random} from './leaves.ts';

interface Heads { cell: Cell; count: number; /** metres */ size: number; hangs?: true }
export interface ClimbShape {
    leaf: Cell;
    /** how densely it covers what it grows on, 1 = no wall is seen */
    cover: number;
    bloom?: Heads;
    fruit?: Heads;
}
export type ClimbOn = 'wall' | 'trellis' | 'arch';

/** The middle line of an arch `w` wide and `h` high: a place at `t` 0…1, and which way is out of it. */
export function archAt(w: number, h: number, t: number): {at: [x: number, y: number]; out: [x: number, y: number]} {
    const R = w / 2, leg = Math.max(0.05, h - R), bow = Math.PI * R, all = 2 * leg + bow, l = t * all;
    if (l <= leg) return {at: [-R, l], out: [-1, 0]};
    if (l >= leg + bow) return {at: [R, all - l], out: [1, 0]};
    const a = Math.PI * (1 - (l - leg) / bow);
    return {at: [Math.cos(a) * R, leg + Math.sin(a) * R], out: [Math.cos(a), Math.sin(a)]};
}

export function climb(c: ClimbShape, on: ClimbOn, o: CrownSize & {d: number}): Grown {
    const g = empty(o.seed, o.detail), r = random(o.seed * 89 + 17), b = budget(o), {w, h, d} = o, own = (r() - 0.5) * 0.3, p1 = r() * 6.28, p2 = r() * 6.28, arch = on === 'arch', thick = arch ? 0.14 : d * 0.8;
    // how high it has come at a place: uneven above and thinner at the sides
    const top = (x: number): number => h * (0.8 + 0.12 * Math.sin((x / w) * 7 + p1) + 0.08 * Math.sin((x / w) * 17 + p2));
    const area = arch ? (2 * h + 0.6 * w) * (d + 0.3) : w * h, n = Math.max(6, Math.round(o.cards * b.cards * (0.4 + 0.75 * o.density))), L = Math.min(Math.sqrt((area * 3.1 * c.cover * thinness(c.leaf)) / o.cards) * b.grow, Math.min(w, h) * 0.45);
    const spot = (k: number): {at: V3; out: V3; deep: number} => {
        const deep = r();
        if (arch) {
            const {at, out} = archAt(w - 2 * thick, h - thick, (k * 0.7548777 + r() * 0.02) % 1), a = (r() - 0.5) * 2, s = (0.35 + 0.65 * deep) * thick, side = norm3([out[0] * (0.4 + r() * 0.6), out[1] * (0.4 + r() * 0.6), a]);
            return {at: [at[0] + side[0] * s, at[1] + side[1] * s, a * (d / 2 - L * 0.2)], out: side, deep};
        }
        for (let i = 0; ; i++) {
            const x = (((k * 0.7548777 + i * 0.31 + r() * 0.04) % 1) - 0.5) * (w - L * 0.6), y = ((k * 0.5698403 + i * 0.17 + r() * 0.04) % 1) * h, thin = 1 - clamp((Math.abs(x) / (w / 2) - 0.72) / 0.28) * (0.35 + 0.5 * (y / h));
            if (i > 20 || (y < top(x) && r() < thin)) return {at: [x, Math.min(y, h - L * 0.4), -d / 2 + 0.02 + deep * thick], out: [x / w * 0.4, 0.15, 1], deep};
        }
    };
    for (let i = 0; i < n; i++) {
        const {at, out, deep} = spot(i), l = L * around(r, 1, 0.25), way = norm3(arch ? [r() - 0.5, r() - 0.3, r() - 0.5] : [(r() - 0.5) * 1.5, 0.3 + r() * 0.7 - (deep > 0.8 ? 1 : 0), 0.1]), across = norm3(add(out, [(r() - 0.5) * 0.8, (r() - 0.5) * 0.8, (r() - 0.5) * 0.5]));
        const q = add(at, way, -l / 2);
        g.leaves.card(c.leaf, [q[0], clamp(q[1], 0, h), q[2]], way, across, l, l * 0.95, norm3(add(norm3(out), [0, 0.25, 0])), {light: clamp(0.38 + 0.55 * deep + (r() - 0.5) * 0.24 + 0.1 * (at[1] / h), 0.3, 1.2), hue: own + (r() - 0.5) * 0.9});
    }
    // what it came up by
    const stems = {near: 5, middle: 2, far: 0, file: 2}[o.detail], sides = o.detail === 'near' ? 5 : 3;
    for (let k = 0; k < stems; k++) {
        if (arch) {
            const from = k % 2, z = (r() - 0.5) * d * 0.7;
            g.wood.limb([0, 0.1, 0.2, 0.3, 0.42].map((t, i) => { const {at} = archAt(w - 2 * thick, h - thick, from ? 1 - t : t); return [at[0] + (i ? (r() - 0.5) * 0.08 : 0), at[1], z + (i ? (r() - 0.5) * 0.1 : 0)] as V3; }), 0.016, 0.006, sides);
        } else {
            const x0 = (r() - 0.5) * w * 0.25, x1 = ((k + 0.5) / stems - 0.5) * w * 0.8;
            g.wood.limb([[x0, 0, -d / 2 + 0.05], [x0 + (x1 - x0) * 0.4, h * 0.25, -d / 2 + 0.04], [x0 + (x1 - x0) * 0.8 + (r() - 0.5) * 0.1, h * 0.5, -d / 2 + 0.04], [x1, h * 0.72, -d / 2 + 0.04]], 0.018, 0.006, sides);
        }
    }
    for (const [f, to] of [[o.bloom ? c.bloom : undefined, g.blossom], [o.fruit ? c.fruit : undefined, g.fruit]] as const) {
        if (!f) continue;
        const k = {near: 1, middle: 0.45, far: 0.14, file: 0.16}[o.detail], m = Math.max(2, Math.round(f.count * k * (o.few ?? 1))), s = f.size / Math.sqrt(k) ** 0.8;
        for (let i = 0; i < m; i++) {
            const {at, out} = spot(i + 0.5), e = norm3(out), p: V3 = arch ? add(at, e, 0.05) : [at[0], at[1], d / 2 - 0.03 - r() * 0.03], way: V3 = f.hangs ? [0, -1, 0] : norm3([(r() - 0.5), 0.9, 0.1]), face = f.hangs ? norm3([e[0] + (r() - 0.5), 0, e[2] + (r() - 0.5) * 0.5]) : e;
            const from = add(p, way, f.hangs ? 0 : -s / 2);
            to.card(f.cell, [from[0], clamp(from[1], f.hangs ? Math.min(s * 1.4, h) : 0, h), from[2]], way, face, f.hangs ? Math.min(s * 1.4, h) : s, s, norm3(add(e, [0, 0.3, 0])), {light: 0.85 + 0.25 * r(), hue: (r() - 0.5) * 0.7});
        }
    }
    return g;
}

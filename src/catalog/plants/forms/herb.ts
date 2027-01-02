// Perennials, grasses, ferns, bulbs, herbs, vegetables and what grows in water: leaves from the ground, and flowers above them.
import {norm3, type V3} from '../../../geom/mesh.ts';
import type {Cell} from '../atlas.ts';
import {empty, type CrownSize, type Grown} from './crown.ts';
import {add, around, beside, clamp, cross, mix, random, type Detail} from './leaves.ts';

export interface HerbShape {
    /** fan: shoots side by side. arch: large leaves that bend over. dome: a cushion. blades: grass. fronds: a funnel of ferns. pads: flat on the water. staked: one tall shoot */
    base: 'fan' | 'arch' | 'dome' | 'blades' | 'fronds' | 'pads' | 'staked';
    leaf: Cell;
    /** cards of it near by */
    leaves: number;
    /** height of the leaves ÷ of the plant */
    high: number;
    /** width ÷ length of a card */
    wide?: number;
    /** how far blades bend outwards */
    arch?: number;
    /** how different in height the shoots are; 0.14 as usual */
    uneven?: number;
    flower?: {
        cell: Cell; count: number; /** width ÷ width of the plant */ size: number;
        /** face: looks up and out. spike: stands. ball: is round */
        as: 'face' | 'spike' | 'ball';
        /** length ÷ width of a spike */
        long?: number;
        /** how much lower than the others some are, share of the height */
        low?: number;
    };
}

const SHARE: Record<Detail, {leaves: number; grow: number; flowers: number; large: number}> = {
    near: {leaves: 1, grow: 1, flowers: 1, large: 1}, middle: {leaves: 0.42, grow: 1.4, flowers: 0.5, large: 1.25}, far: {leaves: 0.09, grow: 2.2, flowers: 0.16, large: 2}, file: {leaves: 0.07, grow: 2.3, flowers: 0.1, large: 2},
};

export function herb(s: HerbShape, o: CrownSize): Grown {
    const g = empty(o.seed, o.detail), r = random(o.seed * 83 + 11), b = SHARE[o.detail], few = o.few ?? 1, R = o.w / 2, H = o.h * s.high, own = (r() - 0.5) * 0.4, turn = r() * 6.28;
    const n = Math.max(3, Math.round(s.leaves * b.leaves * few * (0.5 + 0.62 * o.density))), grow = Math.min(b.grow / Math.sqrt(few), 2.6), wide = s.wide ?? 0.9;
    for (let i = 0; i < n; i++) {
        const a = i * 2.39996 + turn + (r() - 0.5) * 0.5, out: V3 = [Math.cos(a), 0, Math.sin(a)], q = Math.sqrt((i + 0.5) / n), tone = (up: number) => ({light: clamp(0.5 + 0.42 * up + (r() - 0.5) * 0.2, 0.3, 1.2), hue: own + (r() - 0.5) * 0.7});
        switch (s.base) {
            case 'fan': {
                // the outer shoots lean out, all begin close together
                const un = s.uneven ?? 0.14, L = H * around(r, 1 - un, un), lean = q * clamp(R / H, 0.2, 1.1) * 0.75, way = norm3([out[0] * lean, 1, out[2] * lean]), W = Math.min(L * wide, R * 1.3) * Math.min(1.5, grow);
                g.leaves.card(s.leaf, [out[0] * R * 0.42 * q, 0, out[2] * R * 0.42 * q], way, mix(out, [out[2], 0, -out[0]], r() * 0.9), L, W, norm3([out[0] * 0.8 * q, 0.7, out[2] * 0.8 * q]), tone(0.35 + q * 0.6));
                break;
            }
            case 'arch': {
                const k = 0.35 + 0.65 * q, L = Math.hypot(R * k, H) * around(r, 0.86, 0.1), rise = (1.25 - q) * H, way = norm3([out[0] * R * k, rise, out[2] * R * k]);
                g.leaves.card(s.leaf, [out[0] * R * 0.1, H * 0.04, out[2] * R * 0.1], way, norm3([-out[0] * rise, R * k, -out[2] * rise]), L, L * wide * Math.min(1.35, grow), norm3([out[0] * 0.5, 0.9, out[2] * 0.5]), tone(0.2 + 0.7 * (1 - q) + 0.3 * r()), 0.28);
                break;
            }
            case 'dome': {
                // every third one rises from the middle: under a cushion one sees leaves and not the ground
                if (i % 3 === 0) {
                    const L = Math.hypot(H * 0.8, R * 0.7 * q) * around(r, 0.9, 0.1);
                    g.leaves.card(s.leaf, [out[0] * R * 0.15, 0, out[2] * R * 0.15], norm3([out[0] * R * 0.85 * q, H * 0.8, out[2] * R * 0.85 * q]), mix(out, [out[2], 0, -out[0]], r()), L, L * wide * 1.15, norm3([out[0] * 0.6, 0.6, out[2] * 0.6]), {light: 0.42 + 0.2 * r(), hue: own - 0.2});
                    break;
                }
                const e = Math.acos(1 - ((i + 0.5) / n) * 0.96), d = norm3([out[0] * Math.sin(e), Math.cos(e) + 0.05, out[2] * Math.sin(e)]), L = Math.min(Math.sqrt((R * R * 7) / s.leaves) * 1.5 * grow, R * 1.5) * around(r, 1, 0.2), at: V3 = [d[0] * R * 0.86, d[1] * H * 0.88, d[2] * R * 0.86];
                const way = norm3(add(mix(cross(d, beside(d)), [r() - 0.5, r() - 0.5, r() - 0.5], 0.5), [0, 0.7, 0]));
                g.leaves.card(s.leaf, [at[0] - way[0] * L * 0.4, Math.max(0, at[1] - way[1] * L * 0.5), at[2] - way[2] * L * 0.4], way, d, L, L * wide, norm3(add(d, [0, 0.3, 0])), tone(0.1 + 0.85 * d[1]));
                break;
            }
            case 'blades': {
                const arch = s.arch ?? 0.4, L = H * around(r, 0.98, 0.16) * (1 + arch * 0.25 * q), lean = q * (0.25 + arch), way = norm3([out[0] * lean, 1, out[2] * lean]), side = a + 1.57 + (r() - 0.5) * 1.6;
                g.leaves.card(s.leaf, [out[0] * R * 0.2 * q, 0, out[2] * R * 0.2 * q], way, norm3([Math.sin(side), 0, -Math.cos(side)]), L, Math.min(L * wide, R * 1.5) * Math.min(1.6, grow), norm3([out[0] * 0.6, 0.8, out[2] * 0.6]), tone(0.3 + 0.6 * r()), arch * q * 0.55);
                break;
            }
            case 'fronds': {
                const L = Math.hypot(R, H) * around(r, 0.92, 0.08), lean = 0.5 + 0.9 * ((i % 3) / 2), way = norm3([out[0] * lean, 1, out[2] * lean]);
                g.leaves.card(s.leaf, [out[0] * R * 0.06, 0, out[2] * R * 0.06], way, norm3([-out[0], lean, -out[2]]), L, L * wide * Math.min(1.5, grow), norm3([out[0] * 0.4, 0.9, out[2] * 0.4]), tone(0.35 + 0.5 * r()), 0.34);
                break;
            }
            case 'pads': {
                const L = R * wide * around(r, 1, 0.3) * Math.min(1.4, grow), d = Math.max(0, R - L * 0.55) * q, t = r() * 6.28;
                g.leaves.card(s.leaf, [out[0] * d - Math.cos(t) * L / 2, H * (0.6 + 0.4 * r()), out[2] * d - Math.sin(t) * L / 2], [Math.cos(t), 0.03, Math.sin(t)], [0, 1, 0], L, L, [0, 1, 0], tone(0.6 + 0.4 * r()));
                break;
            }
            case 'staked': {
                const t = (i + 0.5) / n, L = Math.min(R * 1.7, H * 0.4) * (1 - 0.35 * t) * Math.min(1.5, grow), way = norm3([out[0], 0.45, out[2]]);
                g.leaves.card(s.leaf, [0, H * (0.06 + 0.78 * t), 0], way, norm3(mix([-out[0] * 0.5, 1, -out[2] * 0.5], [out[2], 0.3, -out[0]], (i % 2) * 0.75)), L, L * wide, norm3([out[0], 0.5, out[2]]), tone(0.3 + 0.6 * t), 0.2);
            }
        }
    }
    if (s.base === 'staked' && o.detail !== 'far') g.wood.limb([[0, 0, 0], [0, H * 0.5, 0], [0, H * 0.96, 0]], 0.008, 0.006, o.detail === 'near' ? 5 : 3);
    const f = s.flower;
    // what is staked bears fruit instead
    const ripe = s.base === 'staked', to = ripe ? g.fruit : g.blossom;
    if (!f || !(ripe ? o.fruit : o.bloom)) return g;
    const m = Math.max(1, Math.round(f.count * b.flowers * few)), S = Math.min(f.size * o.w * b.large, o.h * 0.9), long = f.as === 'spike' ? S * (f.long ?? 2) / b.large ** 0.5 : S;
    for (let i = 0; i < m; i++) {
        const a = i * 2.39996 + turn * 1.7, q = Math.sqrt((i + 0.4) / m), out: V3 = [Math.cos(a) * q, 0, Math.sin(a) * q], up = o.h * (1 - (f.low ?? 0.15) * (0.6 * q * q + 0.4 * r())),
            // the halms of a grass are too thin to be seen: its ears begin among the blades, or they would hang in the air
            tall = s.base === 'blades' ? Math.min(up, H * (0.66 - 0.1 * q) + long) : up, tone = {light: 0.9 + 0.2 * r(), hue: (r() - 0.5) * 0.6};
        const reach = Math.max(0, R - S * 0.5) * 0.95, head: V3 = [out[0] * reach, tall, out[2] * reach], foot: V3 = [out[0] * reach * 0.3, H * 0.3, out[2] * reach * 0.3];
        // a stem with leaves, in one card: a flower held by nothing is seen from afar too
        const stalk = (to2: V3): void => {
            if (o.detail === 'far' || ripe) return;
            const way = norm3([to2[0] - foot[0], to2[1] - foot[1], to2[2] - foot[2]]), l = Math.hypot(to2[0] - foot[0], to2[1] - foot[1], to2[2] - foot[2]), leafy = s.base === 'fan' || s.base === 'dome';
            if (l > H * 0.25) g.leaves.card(leafy ? 'narrow' : 'grassblades', foot, way, norm3([Math.cos(a * 3), 0, Math.sin(a * 3)]), l, l * (leafy ? 0.26 : 0.2), norm3([out[0], 0.6, out[2]]), {light: 0.75 + 0.2 * r(), hue: own});
        };
        if (f.as === 'spike') {
            const way = norm3([out[0] * 0.28, 1, out[2] * 0.28]), base = add(head, way, -long), side = beside(way);
            stalk(add(base, way, long * 0.12));
            for (let k = 0; k < (o.detail === 'near' ? 2 : 1); k++) to.card(f.cell, base, way, k ? cross(way, side) : mix(side, cross(way, side), r()), long, S, norm3([out[0], 0.6, out[2]]), tone);
            continue;
        }
        const c = add(head, [0, 1, 0], f.as === 'ball' ? -S / 2 : -S * 0.2);
        stalk(c);
        if (f.as === 'ball' && o.detail !== 'file') {
            for (const d of (o.detail === 'near' ? [[0, 1, 0], [1, 0.1, 0], [0, 0.1, 1]] : [[0.5, 0.7, 0.5], [-0.5, 0.7, 0.5]]) as V3[]) { const e = norm3(d), w = cross(e, beside(e)); to.card(f.cell, add(c, w, -S / 2), w, e, S, S, norm3(add(e, [0, 0.4, 0])), tone); }
            continue;
        }
        const face = norm3([out[0] * 0.9 + (r() - 0.5) * 0.7, 0.8, out[2] * 0.9 + (r() - 0.5) * 0.7]), way = norm3(cross(face, beside(face)));
        to.card(f.cell, add(c, way, -S / 2), way, face, S, S, norm3(add(face, [0, 0.5, 0])), tone);
    }
    return g;
}

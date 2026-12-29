// Plasters and wallpapers.
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, mix, rgb, Sheet, smooth, type RGB} from './sheet.ts';

export const plaster = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), grain = Number(p.grain), kind = String(p.structure), m = kind === 'trowel' ? 2.4 : 1.6, s = new Sheet(m, m, ppm * (kind === 'trowel' ? 1 : 1.5));
    const cell = Math.max(grain, s.px * 1.6);
    if (kind === 'trowel') {
        return s.each((x, y, q) => {
            // broad strokes of the trowel in two directions
            const w = at(swell(), x / 2.4, y / 2.4) * 0.05, a = at(clouds(), (x + y) / 2.4 + w, (x - y) / 0.8 + w), b = at(clouds(), (x - y) / 2.4 - w, (x + y) / 0.8 + w * 2), n = (a + b) * 0.014 + at(clouds(), x / 2.4, y / 2.4) * 0.025;
            q.r = c[0] * (1 + n); q.g = c[1] * (1 + n); q.b = c[2] * (1 + n * 0.9);
            q.h = clamp01(0.5 + b * 0.12); q.q = clamp01(0.55 + a * 0.12);
        }).raster();
    }
    if (kind === 'fine') {
        return s.each((x, y, q) => {
            const g = pick(grit(), x / 0.8, y / 0.8), f = at(fine(), x / 0.4, y / 0.4), n = at(clouds(), x / 1.6, y / 1.6) * 0.012 + g * 0.012 + f * 0.01;
            q.r = c[0] * (1 + n); q.g = c[1] * (1 + n); q.b = c[2] * (1 + n);
            q.h = clamp01(0.5 + (f * 0.12 + g * 0.05) * Math.min(1.5, grain / 0.0015)); q.q = 0.95;
        }).raster();
    }
    const wide = Math.min(1, grain / 0.004);
    s.each((x, y, q) => {
        const n = at(clouds(), x / 1.6, y / 1.6) * 0.014 + at(fine(), x / 0.4, y / 0.4) * 0.015;
        q.r = c[0] * (0.955 + n); q.g = c[1] * (0.955 + n); q.b = c[2] * (0.955 + n);
        q.h = 0.3 + at(fine(), x / 0.4, y / 0.4) * 0.12; q.q = 0.96;
    });
    if (kind === 'grooved') {
        // the grains roll under the float and leave short, mostly upright grooves
        const n = Math.min(9000, Math.round((m * m) / (cell * cell * 34)));
        for (let i = 0; i < n; i++) {
            const l = cell * (3 + 6 * hash(i, 3)), depth = 0.16 + 0.16 * hash(i, 4);
            groove(s, hash(i, 1) * m, hash(i, 2) * m, l, cell * 0.55, Math.PI / 2 + hash2(i, 5) * 0.45, depth);
        }
        return s.raster();
    }
    // grain beside grain, as they stick in the scraped or thrown plaster
    const rough = kind === 'rough', r = rough ? cell * 1.25 : cell * 0.62, n = Math.min(60000, Math.round(((m * m) / (r * r * 4)) * (rough ? 0.9 : 1.15)));
    for (let i = 0; i < n; i++) {
        const k = 0.55 + 0.6 * hash(i, 3), top = 0.45 + 0.45 * hash(i, 4) * wide, tone = 0.985 + 0.045 * hash(i, 5);
        s.stamp(hash(i, 1) * m, hash(i, 2) * m, r * k, r * k * (0.7 + 0.3 * hash(i, 6)), hash(i, 7) * 3.2, (u, v, q) => {
            const d = 1 - (u * u + v * v), h = 0.3 + (top - 0.3) * Math.sqrt(d);
            q.r = c[0] * tone * (0.94 + 0.06 * d); q.g = c[1] * tone * (0.94 + 0.06 * d); q.b = c[2] * tone * (0.94 + 0.06 * d);
            q.h = h; q.q = 0.95;
            return true;
        });
    }
    return s.raster();
};
function groove(s: Sheet, x: number, y: number, a: number, b: number, turn: number, depth: number): void {
    const cs = Math.cos(turn), sn = Math.sin(turn), ex = Math.hypot(a * cs, b * sn), ey = Math.hypot(a * sn, b * cs), {w, h, px, py, z, r, g, b: bl} = s;
    const half = Math.max(b, px * 0.9);
    for (let j = Math.floor((y - ey) / py) - 1; j <= Math.ceil((y + ey) / py) + 1; j++) {
        for (let k = Math.floor((x - ex) / px) - 1; k <= Math.ceil((x + ex) / px) + 1; k++) {
            const dx = (k + 0.5) * px - x, dy = (j + 0.5) * py - y, u = (dx * cs + dy * sn) / a, v = (dy * cs - dx * sn) / half, d = 1 - u * u - v * v;
            if (d <= 0) continue;
            const i = (((j % h) + h) % h) * w + (((k % w) + w) % w), f = 1 - d * depth * 0.28;
            z[i] = Math.max(0.02, z[i]! - d * depth);
            r[i]! *= f; g[i]! *= f; bl[i]! *= f;
        }
    }
}

export const clay = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), s = new Sheet(1.6, 1.6, ppm * 1.4);
    s.each((x, y, q) => {
        const a = at(clouds(), x / 1.6, y / 1.6), b = at(clouds(), x / 0.8 + 0.3, y / 0.4), g = pick(grit(), x / 0.8, y / 0.8), n = a * 0.035 + b * 0.02 + g * 0.022;
        q.r = c[0] * (1 + n); q.g = c[1] * (1 + n); q.b = c[2] * (1 + n * 0.8);
        q.h = clamp01(0.5 + b * 0.15 + g * 0.08); q.q = 0.97;
    });
    if (p.straw) {
        for (let i = 0; i < 900; i++) {
            const k = 0.35 + 0.3 * hash(i, 5), straw = mix(c, [226, 204, 150], 0.7);
            s.stamp(hash(i, 1) * 1.6, hash(i, 2) * 1.6, 0.004 + 0.011 * hash(i, 3), Math.max(0.0009, s.px * 0.7), hash(i, 4) * 3.2, (_u, _v, q) => {
                q.r += (straw[0] - q.r) * k; q.g += (straw[1] - q.g) * k; q.b += (straw[2] - q.b) * k; q.h = Math.min(1, q.h + 0.1);
                return true;
            });
        }
    }
    return s.raster();
};

export const woodchip = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), size = {fine: 0.0022, medium: 0.0036, coarse: 0.006}[String(p.coarseness)] ?? 0.0036, m = 1.06, s = new Sheet(m, m, ppm * 2);
    s.each((x, y, q) => {
        const n = pick(grit(), x / m, y / m) * 0.006;
        q.r = c[0] * (0.99 + n); q.g = c[1] * (0.99 + n); q.b = c[2] * (0.99 + n); q.h = 0.25; q.q = 0.95;
    });
    const n = Math.round(((m * m) / (size * size)) * 0.11);
    for (let i = 0; i < n; i++) {
        const l = size * (0.5 + 1.5 * hash(i, 3) ** 2), w = Math.max(s.px * 0.8, l * (0.3 + 0.4 * hash(i, 4))), top = 0.35 + 0.5 * hash(i, 5);
        s.stamp(hash(i, 1) * m, hash(i, 2) * m, Math.max(l, s.px), w, hash(i, 6) * 3.2, (u, v, q) => {
            const d = 1 - u * u - v * v;
            q.r = c[0] * (0.985 + 0.02 * d); q.g = c[1] * (0.985 + 0.02 * d); q.b = c[2] * (0.985 + 0.02 * d);
            q.h = 0.25 + top * smooth(0, 0.7, d);
            return true;
        });
    }
    return s.raster();
};

export const stripes = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), d = rgb(String(p.second)), n = Math.max(1, Math.round(0.5 / w)), m = 2 * w * n, s = new Sheet(m, 0.4, ppm * 1.5, {nx: 2 * n, min: 160}), style = String(p.style);
    const second: RGB = style === 'tone' ? mix(c, [255, 255, 255], 0.28) : d;
    return s.each((x, y, q) => {
        const t = x / (2 * w) - Math.floor(x / (2 * w)), dist = (0.5 - Math.abs(t - 0.5)) * 2 * w;
        let k = clamp01((Math.abs(t * 2 * w - w * 0.5 - (t > 0.75 ? 2 * w : 0)) - w / 2) / s.px + 0.5);
        if (style === 'fine') {
            const l = Math.min(Math.abs(dist - w * 0.5), Math.abs(dist - w * 0.62), Math.abs(dist - w * 0.38));
            k = clamp01((Math.max(0.0012, w * 0.012) - l) / s.px + 0.5);
        }
        const f = 1 + pick(grit(), x / m, y / 0.4) * 0.008;
        q.r = (c[0] + (second[0] - c[0]) * k) * f; q.g = (c[1] + (second[1] - c[1]) * k) * f; q.b = (c[2] + (second[2] - c[2]) * k) * f;
        q.h = 0.5; q.q = 0.85 - (style === 'tone' ? k * 0.25 : 0);
    }).raster();
};

type Motif = (u: number, v: number, e: number) => number;
const on = (d: number, e: number): number => clamp01(d / e + 0.5);
/** All in units of the motif; each repeats after `w` × `h` of them. */
const motifs: Record<string, {w: number; h: number; f: Motif}> = {
    dots: {w: 1, h: 1, f: (u, v, e) => Math.max(...[[0.25, 0.25], [0.75, 0.75]].map(([a, b]) => on(0.12 - Math.hypot(u - a!, v - b!), e)))},
    trellis: {w: 1, h: 1.6, f: (u, v, e) => {
        const b = v / 1.6, d = Math.min(Math.abs(((u + b) % 1) - 0.5), Math.abs((((u - b) % 1) + 1) % 1 - 0.5)) * 0.85;
        return on(0.022 - d, e);
    }},
    hexagons: {w: 1, h: Math.sqrt(3), f: (u, v, e) => {
        const h = Math.sqrt(3) / 2;
        let d = 9;
        for (let j = -1; j <= 3; j++) for (let i = -1; i <= 2; i++) d = Math.min(d, Math.hypot(u - i - (j & 1 ? 0.5 : 0), v - j * h));
        // distance to the border between the two nearest ones
        let best = 9;
        for (let j = -1; j <= 3; j++) {
            for (let i = -1; i <= 2; i++) {
                const ax = Math.abs(u - i - (j & 1 ? 0.5 : 0)), ay = Math.abs(v - j * h);
                if (Math.hypot(ax, ay) > d + 1e-6) continue;
                best = 0.5 - Math.max(ax, ax * 0.5 + ay * h);
            }
        }
        return Math.max(on(0.02 - best, e), on(0.008 - Math.abs(best - 0.09), e) * 0.8);
    }},
    scallop: {w: 1, h: 1, f: (u, v, e) => {
        // fans in rows, each overlapping the row above it
        for (let j = 0; j <= 2; j++) {
            const cy = 1.5 - j * 0.5, off = j % 2 ? 0 : 0.5;
            for (let i = -1; i <= 1; i++) {
                const d = Math.hypot(u - i - off - (j === 1 ? 0 : 0), v - cy);
                if (d < 0.5) return Math.max(...[0.47, 0.34, 0.21, 0.08].map((r, k) => on((k ? 0.011 : 0.018) - Math.abs(d - r), e)));
            }
        }
        return 0;
    }},
    stars: {w: 2, h: 2, f: (u, v, e) => {
        let k = 0;
        for (const [a, b, r, n] of [[0.5, 0.5, 0.16, 5], [1.5, 1.4, 0.13, 5], [1.45, 0.4, 0.06, 5], [0.45, 1.5, 0.05, 5]] as const) {
            const x = u - a, y = v - b, d = Math.hypot(x, y);
            if (d > r * 1.4) continue;
            const s = Math.PI / n, t = Math.abs((((Math.atan2(x, -y) % (2 * s)) + 3 * s) % (2 * s)) - s), q = d * Math.cos(t), o = d * Math.sin(t);
            // the edge from the tip (r, 0) to the notch
            const nx = r * 0.42 * Math.cos(s), ny = r * 0.42 * Math.sin(s), len = Math.hypot(nx - r, ny);
            k = Math.max(k, on(((r - q) * ny + (nx - r) * o) / len, e));
        }
        return k;
    }},
};
export const motifPaper = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), d = rgb(String(p.second)), size = Number(p.size), kind = String(p.motif);
    const grain = (x: number, y: number, m: number): number => 1 + pick(grit(), x / m, y / m) * 0.01;
    if (kind === 'linen') {
        const s = new Sheet(0.5, 0.5, ppm * 3);
        return s.each((x, y, q) => {
            const a = at(fine(), x / 0.5, y / 0.031), b = at(fine(), x / 0.031, y / 0.5), n = (a + b) * 0.04, k = clamp01((a - b) * 0.25 + 0.15) * 0.35;
            q.r = (c[0] + (d[0] - c[0]) * k) * (1 + n); q.g = (c[1] + (d[1] - c[1]) * k) * (1 + n); q.b = (c[2] + (d[2] - c[2]) * k) * (1 + n); q.h = clamp01(0.5 + n * 3); q.q = 0.9;
        }).raster();
    }
    if (kind === 'leaves' || !motifs[kind]) return leaves(c, d, size, ppm);
    const {w, h, f} = motifs[kind]!, n = Math.max(1, Math.round(0.6 / (w * size))), k = Math.max(1, Math.round(0.6 / (h * size))), mx = n * w * size, my = k * h * size, s = new Sheet(mx, my, ppm * 2, {nx: n, ny: k}), e = (1.3 * s.px) / size;
    return s.each((x, y, q) => {
        const a = f((x / size) % w, (y / size) % h, e) * 0.95, g = grain(x, y, mx);
        q.r = (c[0] + (d[0] - c[0]) * a) * g; q.g = (c[1] + (d[1] - c[1]) * a) * g; q.b = (c[2] + (d[2] - c[2]) * a) * g; q.h = 0.5; q.q = 0.85 - a * 0.2;
    }).raster();
};
/** Climbing twigs with pairs of leaves. */
function leaves(c: RGB, d: RGB, size: number, ppm: number): Raster {
    const mx = size * 6, my = size * 6, s = new Sheet(mx, my, ppm * 1.8);
    s.each((x, y, q) => {
        const g = 1 + pick(grit(), x / mx, y / my) * 0.01;
        q.r = c[0] * g; q.g = c[1] * g; q.b = c[2] * g; q.h = 0.5; q.q = 0.85;
    });
    const ink = (k: number): RGB => mix(d, c, k);
    for (let col = 0; col < 4; col++) {
        const x0 = (col + 0.5) * (mx / 4), phase = hash(col, 1) * 6.3, sway = (y: number) => Math.sin((y / my) * Math.PI * 4 + phase) * size * 0.2, steps = 14;
        for (let i = 0; i < 260; i++) {
            const y = (i / 260) * my, col2 = ink(0.15);
            s.stamp(x0 + sway(y), y, size * 0.016, size * 0.03, 0, (_u, _v, q) => {
                q.r = col2[0]; q.g = col2[1]; q.b = col2[2];
                return true;
            });
        }
        for (let i = 0; i < steps; i++) {
            const y = ((i + hash(col, 7)) / steps) * my, side = i % 2 ? 1 : -1, l = size * (0.24 + 0.07 * hash(i, col, 3)), turn = -0.75 + hash2(i, col, 4) * 0.25, a = side > 0 ? turn : Math.PI - turn, col2 = ink(0.05 + 0.4 * hash(i, col, 5));
            const cx = x0 + sway(y) + Math.cos(a) * l * 1.05, cy = y + Math.sin(a) * l * 1.05;
            s.stamp(cx, cy, l, l * 0.42, a, (u, v, q) => {
                const w = Math.abs(v) - (1 - u * u) * (0.92 - 0.18 * u), rib = Math.abs(v) < 0.045 || Math.abs(((u * 3.2 - Math.abs(v) * 1.5) % 0.5 + 0.5) % 0.5 - 0.25) < 0.025;
                const k = clamp01((-w * l * 0.42) / s.px + 0.5) * (rib && u < 0.85 ? 0.62 : 1);
                q.r += (col2[0] - q.r) * k; q.g += (col2[1] - q.g) * k; q.b += (col2[2] - q.b) * k; q.q = 0.75;
                return k > 0;
            });
        }
    }
    return s.raster();
}

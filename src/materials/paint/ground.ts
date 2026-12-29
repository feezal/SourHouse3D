// The garden: what lies and grows. Pebbles, chips, leaves and blades are single things, thrown onto the sheet one by one.
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, mix, rgb, scale, Sheet, smooth, type RGB} from './sheet.ts';

/** the ground under it all; `large`: how much of the unevenness is in big patches (they give a repeat away) */
const fill = (s: Sheet, c: RGB, amount: number, h: number, large = 0.6): void => {
    s.each((x, y, q) => {
        const n = at(clouds(), x / s.mx, y / s.my), f = at(fine(), (x / s.mx) * 3, (y / s.my) * 3), g = pick(grit(), (x / s.mx) * 4, (y / s.my) * 4), k = 1 + (n * large + f * 0.7 + g * 0.6) * amount;
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(h + (n * 0.4 + f * 0.6) * amount); q.q = 1;
    });
};
/** a leaf or petal: pointed at both ends, a rib, one half lighter than the other */
const leafAt = (s: Sheet, x: number, y: number, a: number, b: number, turn: number, c: RGB, top: number, round = 1): void => {
    s.stamp(x, y, a, b, turn, (u, v, q) => {
        const w = (1 - u * u) ** round;
        if (Math.abs(v) > w) return false;
        const k = (v > 0 ? 1.07 : 0.93) * (0.9 + 0.14 * u) * (Math.abs(v) < 0.12 ? 1.08 : 1);
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = top * (0.86 + 0.14 * (1 - v * v)); q.q = 0.8;
        return true;
    });
};
/** a flower seen from above, with a few petals and a middle */
const flower = (s: Sheet, x: number, y: number, r: number, c: RGB, middle: RGB, top: number, petals: number, turn: number): void => {
    s.stamp(x, y, r, r, turn, (u, v, q) => {
        const d = Math.sqrt(u * u + v * v), p = petals ? 0.72 + 0.28 * Math.cos(Math.atan2(v, u) * petals) : 1;
        if (d > p) return false;
        const core = d < 0.26, k = core ? 1 : 0.84 + 0.2 * d, o = core ? middle : c;
        q.r = o[0] * k; q.g = o[1] * k; q.b = o[2] * k; q.h = top; q.q = 0.85;
        return true;
    });
};
const tinted = (c: RGB, i: number, light: number, hue: number): RGB => {
    const k = 1 + hash2(i, 91) * light, h = hash2(i, 92) * hue;
    return [c[0] * k * (1 + h), c[1] * k, c[2] * k * (1 - h * 0.8)];
};

/** blades of grass, seen from above: short strokes, lighter towards the tip */
function blades(s: Sheet, n: number, c: RGB, o: {l: number; w: number; light: number; hue: number; low?: number; seed?: number; lean?: (x: number, y: number) => number}): void {
    const seed = o.seed ?? 0, low = o.low ?? 0.25;
    for (let i = 0; i < n; i++) {
        const k = i + seed * 100003, x = hash(k, 1) * s.mx, y = hash(k, 2) * s.my, l = o.l * (0.5 + 0.7 * hash(k, 3)), turn = o.lean ? o.lean(x, y) + hash2(k, 4) * 1.1 : hash(k, 4) * 6.283, col = tinted(c, k, o.light, o.hue), top = low + (1 - low) * hash(k, 5);
        s.stamp(x, y, l, Math.max(o.w, s.px * 0.62), turn, (u, _v, q) => {
            const f = 0.82 + 0.24 * (u * 0.5 + 0.5);
            q.r = col[0] * f; q.g = col[1] * f; q.b = col[2] * f; q.h = top * (0.7 + 0.3 * (u * 0.5 + 0.5)); q.q = 0.95;
            return true;
        });
    }
}

export const grass = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), stripes = Boolean(p.stripes), m = stripes ? 3.2 : 3, s = new Sheet(m, m, ppm);
    fill(s, scale(c, 0.74), 0.16, 0.12, 0.1);
    blades(s, 34000, c, {l: 0.02, w: 0.0022, light: 0.2, hue: 0.09, ...(stripes ? {lean: (x: number) => (x < m / 2 ? Math.PI / 2 : -Math.PI / 2)} : {})});
    s.each((x, y, q) => {
        // soft patches; mown stripes shine where the blades lean away
        let k = 1 + at(clouds(), x / m, y / m) * 0.016;
        if (stripes) k *= 1 + 0.085 * (smooth(-0.02, 0.02, Math.sin((x / m) * Math.PI * 2) * 0.2) * 2 - 1);
        q.r *= k * (1 + at(swell(), x / m, y / m + 0.4) * 0.008); q.g *= k; q.b *= k;
    });
    const n = Math.round(Number(p.daisies) * 330);
    for (let i = 0; i < n; i++) {
        // in groups
        const g = Math.floor(hash(i, 21) * 26), x = (hash(g, 22) + hash2(i, 23) * 0.09) * m, y = (hash(g, 24) + hash2(i, 25) * 0.09) * m;
        flower(s, x, y, 0.0105 + 0.003 * hash(i, 26), [240, 240, 234], [226, 184, 60], 0.97, 0, 0);
    }
    return s.raster();
};

const BLOOMS: Record<string, RGB[]> = {
    mixed: [[238, 236, 228], [226, 190, 66], [146, 116, 182], [206, 92, 128], [92, 116, 190], [208, 74, 52]], white: [[242, 241, 234], [232, 228, 206]], yellow: [[230, 196, 62], [238, 214, 110]],
    poppy: [[204, 52, 38], [214, 70, 46], [84, 104, 186], [240, 238, 230]], cool: [[134, 112, 184], [156, 134, 200], [240, 238, 234], [112, 104, 172]], warm: [[228, 178, 52], [206, 84, 44], [226, 128, 50]], pink: [[222, 140, 168], [206, 92, 138], [240, 206, 218]],
};
export const meadow = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 3.2, s = new Sheet(m, m, ppm), bloom = Number(p.bloom), set = BLOOMS[String(p.mix)] ?? BLOOMS.mixed!;
    fill(s, scale(c, 0.58), 0.24, 0.08, 0.15);
    blades(s, 15000, scale(c, 0.9), {l: 0.034, w: 0.0025, light: 0.22, hue: 0.12, low: 0.12});
    // dry stalks and seed heads
    blades(s, 9500, mix(c, [186, 170, 108], 0.42), {l: 0.05, w: 0.0022, light: 0.2, hue: 0.06, low: 0.4, seed: 2});
    for (let i = 0; i < 1500; i++) leafAt(s, hash(i, 31) * m, hash(i, 32) * m, 0.013 + 0.012 * hash(i, 33), 0.006 + 0.004 * hash(i, 34), hash(i, 35) * 6.3, tinted(mix(c, [70, 104, 52], 0.5), i, 0.18, 0.08), 0.35 + 0.35 * hash(i, 36));
    const n = Math.round(bloom * 1500);
    for (let i = 0; i < n; i++) {
        const g = Math.floor(hash(i, 41) * 46), kind = Math.floor(hash(g, 42) * set.length), wild = hash(i, 47) < 0.35, x = wild ? hash(i, 48) * m : (hash(g, 43) + hash2(i, 44) * 0.11) * m, y = wild ? hash(i, 49) * m : (hash(g, 45) + hash2(i, 46) * 0.11) * m, col = set[wild ? Math.floor(hash(i, 50) * set.length) : kind]!;
        flower(s, x, y, 0.008 + 0.011 * hash(i, 51), tinted(col, i, 0.1, 0.03), mix(col, [214, 176, 70], 0.7), 0.82 + 0.17 * hash(i, 52), 5, hash(i, 53) * 6);
    }
    return s.hollow(0.35, 0.03).raster();
};

export const soil = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 2.4, s = new Sheet(m, m, ppm * 1.1), furrow = Boolean(p.furrows);
    earth(s, c, 1);
    if (furrow) {
        s.each((_x, y, q) => {
            const f = 0.5 + 0.5 * Math.cos((y / m) * Math.PI * 2 * 6), k = 0.8 + 0.28 * f;
            q.r *= k; q.g *= k; q.b *= k; q.h = clamp01(q.h * 0.45 + f * 0.55);
        });
    }
    return s.raster();
};
/** Crumbled earth: clods of all sizes, many small ones. */
function earth(s: Sheet, c: RGB, share: number): void {
    fill(s, scale(c, 0.8), 0.28, 0.2, 0.2);
    const n = Math.round(((s.mx * s.my) / 5.76) * 15000 * share);
    for (let i = 0; i < n; i++) {
        const r = Math.max(s.px * 0.8, 0.0035 + 0.017 * hash(i, 61) ** 5), top = 0.25 + 0.4 * hash(i, 62) + Math.min(0.3, r * 12), col = tinted(c, i, 0.17, 0.045), o = hash(i, 63) * 7;
        s.stamp(hash(i, 64) * s.mx, hash(i, 65) * s.my, r, r * (0.65 + 0.35 * hash(i, 66)), hash(i, 67) * 3.2, (u, v, q) => {
            const d = u * u + v * v;
            if (r > 0.008 && d > 0.75 + at(fine(), u * 0.06 + o, v * 0.06 + o) * 0.3) return false;
            const k = 0.8 + 0.24 * (1 - d) - v * 0.05;
            q.r = col[0] * k; q.g = col[1] * k; q.b = col[2] * k; q.h = top * (0.72 + 0.28 * Math.sqrt(1 - d));
            return true;
        });
    }
}

export const flowerBed = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 2.8, s = new Sheet(m, m, ppm * 1.1), density = Number(p.density), bloom = Number(p.bloom), kind = String(p.mix), set = BLOOMS[kind] ?? BLOOMS.mixed!;
    earth(s, c, 0.8);
    s.each((_x, _y, q) => { q.h *= 0.3; });
    const greens: RGB[] = kind === 'cool' ? [[118, 132, 104], [94, 116, 78], [134, 146, 122]] : [[76, 106, 50], [96, 124, 62], [62, 92, 52], [116, 134, 78]];
    // clumps, each of one kind, side by side on a loose grid so the bed fills evenly
    const g = 9, step = m / g, cover = kind === 'none';
    for (let i = 0; i < g * g; i++) {
        if (hash(i, 71) > density * 1.25) continue;
        const cx = ((i % g) + 0.5 + hash2(i, 72) * 0.55) * step, cy = (Math.floor(i / g) + 0.5 + hash2(i, 73) * 0.55) * step, r = step * (0.42 + 0.42 * hash(i, 74)) * (0.65 + 0.5 * density) * (cover ? 1.35 : 1), green = greens[Math.floor(hash(i, 75) * greens.length)]!, long = hash(i, 76) < (kind === 'cool' ? 0.8 : 0.35), col = set[Math.floor(hash(i, 77) * set.length)]!, n = Math.round((long ? 190 : 150) * (cover ? 1.7 : 1));
        s.stamp(cx, cy, r * 0.95, r * 0.95, 0, (u, v, q) => {
            const k = 0.35 * (1 - smooth(0.4, 1, Math.sqrt(u * u + v * v)));
            q.r *= 1 - k; q.g *= 1 - k * 0.8; q.b *= 1 - k;
            return true;
        });
        for (let j = 0; j < n; j++) {
            const id = i * 1000 + j, a = hash(id, 78) * 6.283, d = Math.sqrt(hash(id, 79)) * r * 0.86, top = 0.35 + 0.5 * (1 - d / r) + 0.1 * hash(id, 80), x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d, leaf = tinted(scale(green, 0.75 + 0.4 * (1 - d / r)), id, 0.16, 0.06);
            if (long) leafAt(s, x, y, 0.034 + 0.022 * hash(id, 81), Math.max(0.0038, s.px * 0.8), a + hash2(id, 82) * 0.35, leaf, top);
            else leafAt(s, x, y, 0.017 + 0.014 * hash(id, 81), 0.009 + 0.006 * hash(id, 83), a + hash2(id, 82) * 0.9, leaf, top, 0.8);
        }
        if (cover || hash(i, 84) > 0.3 + bloom) continue;
        const f = Math.round(bloom * (long ? 100 : 34) * (0.5 + hash(i, 85)));
        for (let j = 0; j < f; j++) {
            const id = i * 1000 + j + 500, a = hash(id, 86) * 6.283, d = Math.sqrt(hash(id, 87)) * r * 0.8, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
            if (long) leafAt(s, x, y, 0.017, 0.0055, a + hash2(id, 88) * 0.3, tinted(col, id, 0.14, 0.05), 0.97, 0.5);
            else flower(s, x, y, 0.013 + 0.012 * hash(id, 88), tinted(col, id, 0.09, 0.04), mix(col, [220, 180, 74], 0.8), 0.95, 5 + (i % 3), hash(id, 89) * 6);
        }
    }
    return s.hollow(0.5, 0.03).raster();
};

export const mulch = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), size = Number(p.size), m = 2, s = new Sheet(m, m, ppm * 1.4), n = Math.min(26000, Math.round(((m * m) / (size * size)) * 5.5));
    fill(s, scale(c, 0.45), 0.2, 0.03);
    for (let i = 0; i < n; i++) {
        const l = size * (0.22 + 0.5 * hash(i, 1) ** 1.6), w = l * (0.22 + 0.4 * hash(i, 2)), old = hash(i, 3), col = tinted(old > 0.82 ? mix(c, [150, 134, 120], 0.45) : old < 0.18 ? scale(c, 0.68) : c, i, 0.2, 0.08), top = 0.15 + 0.8 * (i / n) ** 1.2, o = hash(i, 4) * 9, tilt = hash2(i, 5) * 0.14;
        s.stamp(hash(i, 6) * m, hash(i, 7) * m, l * 1.15, w * 1.15, hash(i, 8) * 3.2, (u, v, q) => {
            const e = Math.max(Math.abs(u) + v * v * 0.25, Math.abs(v)) * 1.15 + at(fine(), u * 0.05 + o, v * 0.05 + o) * 0.14;
            if (e > 1) return false;
            const g = at(fine(), u * 0.05 + o, (v * w) / 0.05 + o) * 0.17, k = 1 + g + (e > 0.82 ? -0.14 : 0) + tilt * u;
            q.r = col[0] * k; q.g = col[1] * k; q.b = col[2] * k; q.h = clamp01(top + tilt * u + g * 0.1); q.q = 0.95;
            return true;
        });
    }
    return s.hollow(0.75, size * 0.5).raster();
};

/** A bed of stones: from below upwards, until no ground shows. */
export function pebbles(c: RGB, size: number, lively: number, crushed: boolean, ppm: number): Raster {
    const m = Math.max(1.2, Math.min(3, size * 55)), s = new Sheet(m, m, ppm * (size < 0.03 ? 1.9 : 1.4)), r0 = Math.max(size / 2, s.px * 1.3), n = Math.min(30000, Math.round(((m * m) / (r0 * r0)) * 1.05));
    fill(s, scale(c, 0.52), 0.15, 0);
    for (let i = 0; i < n; i++) {
        const r = r0 * (0.55 + 0.6 * hash(i, 1)), flat = 0.62 + 0.34 * hash(i, 2), kind = hash(i, 3), layer = i / n, corners = 4 + Math.floor(hash(i, 4) * 3), seg = (Math.PI * 2) / corners, turn0 = hash(i, 5) * 6.3, lit = hash2(i, 13) * 0.12;
        let col = tinted(c, i, 0.24 * lively, 0.07 * lively);
        if (kind > 0.88) col = mix(col, [226, 222, 214], 0.5 * lively);
        else if (kind < 0.12) col = scale(col, 1 - 0.4 * lively);
        const top = 0.18 + 0.52 * layer + 0.25 * hash(i, 6);
        s.stamp(hash(i, 7) * m, hash(i, 8) * m, r, r * flat, hash(i, 9) * 3.2, (u, v, q) => {
            let d = u * u + v * v;
            if (crushed) {
                const a = Math.atan2(v, u) + turn0, t = a - Math.round(a / seg) * seg, e = (Math.sqrt(d) * Math.cos(t)) / 0.8;
                if (e > 1) return false;
                d = e * e;
            }
            const dome = crushed ? 1 - smooth(0.35, 1, d) * 0.6 : Math.sqrt(1 - d * 0.96), k = (0.62 + 0.42 * dome) * (1 + lit * u);
            q.r = col[0] * k; q.g = col[1] * k; q.b = col[2] * k; q.h = clamp01(top * (0.45 + 0.55 * dome)); q.q = 0.9;
            return true;
        });
    }
    return s.raster();
}
export const gravel = (p: Params, color: string, ppm: number): Raster => pebbles(rgb(color), Number(p.size), Number(p.variation), p.shape === 'crushed', ppm);

export const sand = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 2.4, s = new Sheet(m, m, ppm), ripples = Boolean(p.ripples);
    return s.each((x, y, q) => {
        const n = at(clouds(), x / m, y / m), f = at(clouds(), (x / m) * 4, (y / m) * 4), g = pick(grit(), (x / m) * 3, (y / m) * 3);
        const wave = ripples ? Math.sin((y / m) * Math.PI * 2 * 30 + at(swell(), x / m, y / m) * 5 + at(clouds(), (x / m) * 2, y / m) * 1.6) : 0, k = 1 + n * 0.025 + f * 0.022 + g * 0.05 + wave * 0.035;
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k * (1 - g * 0.02); q.h = clamp01(0.5 + n * 0.1 + f * 0.17 + g * 0.03 + wave * 0.22); q.q = 1;
    }).raster();
};

export const water = (_: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 3.2, s = new Sheet(m, m, ppm * 0.7), light = mix(c, [226, 242, 240], 0.4);
    return s.each((x, y, q) => {
        const wx = at(swell(), x / m, y / m) * 0.07, a = at(swell(), (x / m) * 3 + wx, (y / m) * 3), b = at(swell(), (x / m) * 5, (y / m) * 5 + wx), h = a * 0.5 + b * 0.3 + at(clouds(), (x / m) * 4, (y / m) * 4) * 0.14;
        // the net of light on the ground
        const net = Math.max(0, 1 - Math.abs(a - b) * 5) ** 2 * 0.22, k = 1 + h * 0.05;
        q.r = (c[0] + (light[0] - c[0]) * net) * k; q.g = (c[1] + (light[1] - c[1]) * net) * k; q.b = (c[2] + (light[2] - c[2]) * net) * k; q.h = clamp01(0.5 + h * 0.4); q.q = 0.06;
    }).raster();
};

export const asphalt = (_: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), m = 2, s = new Sheet(m, m, ppm * 1.3);
    fill(s, scale(c, 0.82), 0.1, 0.3);
    for (let i = 0; i < 22000; i++) {
        const r = Math.max(s.px * 0.75, 0.002 + 0.0042 * hash(i, 1)), k = 0.86 + 0.42 * hash(i, 2) ** 1.6, warm = hash2(i, 3) * 0.04, top = 0.45 + 0.4 * hash(i, 4);
        s.stamp(hash(i, 5) * m, hash(i, 6) * m, r, r * (0.6 + 0.4 * hash(i, 7)), hash(i, 8) * 3.2, (u, v, q) => {
            q.r = c[0] * k * (1 + warm); q.g = c[1] * k; q.b = c[2] * k * (1 - warm); q.h = top * (1 - 0.3 * (u * u + v * v)); q.q = 0.93;
            return true;
        });
    }
    return s.raster();
};

export const foliage = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), kind = String(p.leaf), size = {small: 0.014, large: 0.042, needle: 0.024, ivy: 0.034}[kind] ?? 0.014, m = kind === 'large' || kind === 'ivy' ? 1.6 : 1.2, s = new Sheet(m, m, ppm * (kind === 'large' || kind === 'ivy' ? 1.4 : 2));
    fill(s, scale(c, 0.3), 0.2, 0);
    const needle = kind === 'needle', n = Math.min(24000, Math.round(((m * m) / (size * size)) * (needle ? 9 : kind === 'small' ? 3.4 : 4)));
    for (let i = 0; i < n; i++) {
        const layer = i / n, x = hash(i, 1) * m, y = hash(i, 2) * m, l = size * (0.65 + 0.5 * hash(i, 3)), depth = 0.5 + 0.55 * layer, col = tinted(scale(c, depth * (hash(i, 6) > 0.86 ? 1.2 : 1)), i, 0.13, 0.08), turn = needle ? Math.PI / 2 + hash2(i, 4) * 0.75 : hash(i, 4) * 6.3, top = 0.12 + 0.75 * layer + 0.12 * hash(i, 5);
        if (kind === 'ivy') {
            s.stamp(x, y, l, l, turn, (u, v, q) => {
                const d = Math.sqrt(u * u + v * v), a = Math.atan2(v, u), lobe = 0.62 + 0.34 * Math.abs(Math.cos(a * 2.5)) - (Math.abs(a) > 2.8 ? 0.35 : 0);
                if (d > lobe) return false;
                const vein = Math.abs(Math.sin(a * 2.5)) < 0.13 && d < lobe * 0.85, k = vein ? 1.32 : 0.92 + 0.12 * (v > 0 ? 1 : 0);
                q.r = col[0] * k; q.g = col[1] * k; q.b = col[2] * k; q.h = top; q.q = 0.6;
                return true;
            });
        } else leafAt(s, x, y, l, needle ? Math.max(0.0021, s.px * 0.7) : l * 0.55, turn, col, top, needle ? 0.3 : 0.75);
    }
    return s.hollow(0.5, size).raster();
};

export const bark = (_: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), birch = (c[0] + c[1] + c[2]) / 3 > 180, s = new Sheet(0.8, 1.6, ppm * 1.6);
    return s.each((x, y, q) => {
        const w = at(clouds(), x / 0.8, y / 1.6) * 0.12;
        if (birch) {
            const line = at(clouds(), x / 0.8, (y / 1.6) * 8), patch = at(swell(), x / 0.4, (y / 1.6) * 3 + w), k = line > 0.75 + patch * 0.3 ? 0.35 : 1, f = 1 + at(fine(), x / 0.8, (y / 1.6) * 4) * 0.05;
            q.r = c[0] * k * f; q.g = c[1] * k * f; q.b = c[2] * k * f; q.h = 0.5 + (k - 1) * 0.3; q.q = 0.85;
            return;
        }
        // plates between long cracks
        const a = at(clouds(), (x / 0.8) * 2 + w, w * 2 + at(swell(), x / 0.8, y / 1.6) * 0.3), b = at(swell(), (x / 0.8) * 4 + w * 2, (y / 1.6) * 2 + w), ridge = Math.min(1, Math.abs(a) * 1.6 + 0.12) * Math.min(1, Math.abs(b) * 2 + 0.25), f = at(fine(), (x / 0.8) * 2, y / 1.6);
        const k = 0.5 + 0.72 * Math.sqrt(ridge) + f * 0.1;
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(ridge * 1.1 + f * 0.08); q.q = 1;
    }).raster();
};

/** Sedum mats of an extensive green roof: cushions of small plants, red and dry spots, gravel between. */
export function sedum(c: RGB, bloom: number, dry: number, ppm: number): Raster {
    const m = 2.6, s = new Sheet(m, m, ppm * 1.1), stone: RGB = [142, 124, 106];
    earth(s, stone, 0.6);
    s.each((_x, _y, q) => { q.h *= 0.35; });
    const reds = mix(c, [146, 92, 62], 0.5), straw = mix(c, [176, 158, 104], 0.6);
    for (let i = 0; i < 15000; i++) {
        const x = hash(i, 1) * m, y = hash(i, 2) * m, mat = at(clouds(), (x / m) * 2, (y / m) * 2), kind = at(clouds(), (x / m) * 2 + 0.4, (y / m) * 2 + 0.2) + hash2(i, 9) * 0.7;
        if (mat < -1.05 + dry * 0.5) continue;
        const col = tinted(kind > 0.75 - dry * 0.6 ? reds : kind < -0.8 + dry * 0.6 ? straw : c, i, 0.2, 0.08), r = 0.008 + 0.011 * hash(i, 3), top = 0.35 + 0.45 * hash(i, 4) + mat * 0.12;
        s.stamp(x, y, r, r, 0, (u, v, q) => {
            const d = u * u + v * v, k = 0.72 + 0.36 * (1 - d) + 0.1 * Math.cos(Math.atan2(v, u) * 6);
            q.r = col[0] * k; q.g = col[1] * k; q.b = col[2] * k; q.h = clamp01(top * (0.7 + 0.3 * (1 - d))); q.q = 0.95;
            return true;
        });
    }
    const f = Math.round(bloom * 1500);
    for (let i = 0; i < f; i++) {
        const g = Math.floor(hash(i, 11) * 30), col: RGB = hash(g, 12) > 0.4 ? [218, 190, 74] : [214, 150, 170];
        flower(s, (hash(g, 13) + hash2(i, 14) * 0.08) * m, (hash(g, 15) + hash2(i, 16) * 0.08) * m, 0.005 + 0.005 * hash(i, 17), tinted(col, i, 0.1, 0.03), col, 0.92, 5, 0);
    }
    return s.hollow(0.4, 0.03).raster();
}

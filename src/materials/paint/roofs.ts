// Roof coverings. The picture's lower edge is the lower end of the slope: every tile lies with its lower end on the next one, which
// makes the step in height and the shadow under it.
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {cell, count, rows, type Layout} from './layouts.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, covered, mix, rgb, Sheet, smooth, type Pixel, type RGB} from './sheet.ts';
import {pebbles, sedum} from './ground.ts';

/** height across a tile (u 0…1), 0…1 */
const profiles: Record<string, (u: number) => number> = {
    // double S: a round roll over the joint and one in the middle, flat troughs between
    frankfurter: u => Math.max(hump(u, 0.02, 0.2), hump(u, 1.02, 0.2), hump(u, 0.52, 0.2)),
    roman: u => 0.5 + 0.5 * Math.cos(u * Math.PI * 4),
    pantile: u => 0.5 + 0.38 * Math.cos(u * Math.PI * 2) + 0.12 * Math.cos(u * Math.PI * 4 + 0.6),
    interlocking: u => Math.max(hump(u, 0.04, 0.09), hump(u, 1.04, 0.09), 0.72 * hump(u, 0.52, 0.12), 0.35 * smooth(0.1, 0.3, u) * (1 - smooth(0.75, 0.94, u))),
    flat: u => 0.12 - 0.1 * (1 - smooth(0, 0.02, Math.min(u, 1 - u))),
};
function hump(u: number, at0: number, w: number): number {
    const t = (u - at0) / w;
    return t > -1 && t < 1 ? 0.5 + 0.5 * Math.cos(t * Math.PI) : 0;
}
/** colour of burnt clay or coated concrete with some weather on it */
function weather(q: Pixel, c: RGB, x: number, y: number, mx: number, my: number, tone: number, lively: number): void {
    const n = at(clouds(), x / mx, y / my), f = at(fine(), (x / mx) * 4, (y / my) * 4), g = pick(grit(), (x / mx) * 3, (y / my) * 3);
    const k = tone * (1 + n * 0.05 * (0.4 + lively) + f * 0.03 + g * 0.03);
    q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k;
}

export const tiles = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), kind = String(p.profile), w = Number(p.width), l = Number(p.length), lively = Number(p.variation);
    if (kind === 'beaver') return beaver(c, w, l, lively, ppm);
    // smooth tiles are laid with a half offset, the others in columns
    const bond = kind === 'flat', nx = count(w, 2.4), ny = count(l, 2.4, bond ? 2 : 1), s = new Sheet(nx * w, ny * l, ppm, {nx, ny}), f = profiles[kind] ?? profiles.frankfurter!, deep = kind === 'flat' ? 0.25 : 1;
    const lookup = Float32Array.from({length: 512}, (_, i) => f((i + 0.5) / 512));
    return s.each((x, y, q) => {
        const r = Math.min(ny - 1, Math.floor(y / l)), a = x / w + (bond && r % 2 ? 0.5 : 0), i = Math.floor(a), u = a - i, t = y / l - r, id = r * 97 + (i % nx);
        const h = lookup[Math.min(511, Math.floor(u * 512))]! * deep, tone = 1 + hash2(id, 3) * 0.13 * lively + (hash(id, 4) > 0.93 ? -0.16 * lively : 0);
        weather(q, c, x, y, s.mx, s.my, tone, lively);
        // under the lower end of the tile above it is dark; troughs are darker than rolls
        const under = smooth(0, 0.085, t), side = Math.min(u, 1 - u) * w, seam = kind === 'flat' || kind === 'interlocking' ? 1 - 0.45 * covered(side, 0.006, s.px) : 1 - 0.25 * covered(u * w, 0.005, s.px);
        const shade = (0.5 + 0.5 * under) * (0.84 + 0.16 * smooth(0, 0.5, h / deep)) * seam * (1 - 0.12 * smooth(0.965, 1, t));
        q.r *= shade; q.g *= shade; q.b *= shade;
        q.h = clamp01(0.04 + 0.34 * t + 0.56 * h - 0.08 * smooth(0.97, 1, t) + hash2(id, 6) * 0.02);
        q.q = clamp01(0.78 + (1 - under) * 0.15);
    }).raster();
};
function beaver(c: RGB, w: number, l: number, lively: number, ppm: number): Raster {
    const nx = count(w, 2.4), ny = count(l, 2.4, 2), s = new Sheet(nx * w, ny * l, ppm * 1.4, {nx: nx * 2, ny}), bow = Math.min(w * 0.3, l * 0.42);
    return s.each((x, y, q) => {
        // the round lower end of a tile reaches into the next course; look which of the two lies on top here
        const r0 = Math.floor(y / l);
        let r = r0, t = 0, u = 0, i = 0;
        for (const k of [r0 - 1, r0]) {
            const a = x / w + (k & 1 ? 0.5 : 0), j = Math.floor(a), v = (a - j - 0.5) * 2, end = l - bow * (1 - Math.sqrt(Math.max(0, 1 - v * v * 0.96))) + bow * 0.8, d = y - k * l;
            if (d < end) {
                r = k; t = d / end; u = a - j; i = j;
                break;
            }
        }
        const id = (((r % ny) + ny) % ny) * 97 + (((i % nx) + nx) % nx), tone = 1 + hash2(id, 3) * 0.2 * lively + (hash(id, 4) > 0.9 ? -0.22 * lively : 0), a2 = x / w + ((r - 1) & 1 ? 0.5 : 0), v2 = (a2 - Math.floor(a2) - 0.5) * 2;
        const above = bow * 0.8 - bow * (1 - Math.sqrt(Math.max(0, 1 - v2 * v2 * 0.96))), under = smooth(0, 0.028, y - r * l - above);
        weather(q, c, x, y, s.mx, s.my, tone, lively);
        const side = Math.min(u, 1 - u) * w, seam = 1 - 0.6 * covered(side, 0.004, s.px), shade = (0.55 + 0.45 * under) * seam;
        q.r *= shade; q.g *= shade; q.b *= shade;
        q.h = clamp01(0.05 + 0.3 * t + 0.06 * (1 - (2 * u - 1) ** 2) - 0.1 * (1 - smooth(0, 0.006, side)) + hash2(id, 6) * 0.03);
        q.q = 0.85;
    }).raster();
}

/** Flat pieces overlapping downwards: slates, shingles. */
function shingled(l: Layout, ppm: number, gap: number, paint: (q: Pixel, x: number, y: number, id: number, u: number, v: number) => void): Raster {
    const s = new Sheet(l.mx, l.my, ppm, l), c = cell();
    return s.each((x, y, q) => {
        l.find(x, y, c);
        const t = clamp01(c.v / c.h), side = Math.min(c.u, c.w - c.u), under = smooth(0, 0.02, c.v);
        paint(q, x, y, c.id, c.u, c.v);
        const k = (0.58 + 0.42 * under) * (1 - 0.6 * covered(side, gap, s.px)) * (1 - 0.3 * covered(c.h - c.v, 0.004, s.py));
        q.r *= k; q.g *= k; q.b *= k;
        q.h = clamp01(0.12 + 0.6 * t + hash2(c.id, 13) * 0.1 + q.h * 0.08 - 0.4 * (1 - smooth(0, gap + 0.002, side)));
    }).raster();
}
export const slate = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), l = Number(p.length), lively = Number(p.variation), style = String(p.style);
    const nx = count(w, 2.4), mx = nx * w, my = count(l, 2.4, 2) * l;
    const stone = (q: Pixel, x: number, y: number, id: number): void => {
        const n = at(clouds(), (x / mx) * 2 + hash(id, 1), (y / my) * 2 + hash(id, 2)), s = at(fine(), (x / mx) * 3 + hash(id, 2), (y / my) * 6), k = 1 + hash2(id, 3) * 0.17 * lively + n * 0.06 + s * 0.04, warm = hash2(id, 5) * 0.03 * lively;
        q.r = c[0] * k * (1 + warm); q.g = c[1] * k; q.b = c[2] * k * (1 - warm); q.h = s; q.q = clamp01(0.58 - n * 0.08);
    };
    if (style === 'rect') return shingled(rows(w, l, {shift: 0.5}), ppm * 1.3, 0.004, stone);
    // scales and diamonds: rounded or pointed lower ends in half-offset courses
    const ny = Math.round(my / l), s = new Sheet(mx, my, ppm * 1.3, {nx: nx * 2, ny}), reach = style === 'diamond' ? l : l * 0.75;
    return s.each((x, y, q) => {
        const r0 = Math.floor(y / l);
        for (const r of [r0 - 1, r0]) {
            const a = x / w + (r & 1 ? 0.5 : 0), i = Math.floor(a), v = (a - i - 0.5) * 2, form = (k: number): number => (style === 'diamond' ? 1 - Math.abs(k) : k > -0.2 ? Math.sqrt(Math.max(0, 1 - ((k + 0.2) / 1.2) ** 2)) : 1 - ((-k - 0.2) / 0.8) ** 2 * 0.55);
            const d = y - r * l, end = l + reach * form(v) - (style === 'diamond' ? 0 : reach * 0.45);
            if (d >= end && r < r0) continue;
            const id = (((r % ny) + ny) % ny) * 97 + (((i % nx) + nx) % nx), b = x / w + ((r - 1) & 1 ? 0.5 : 0), v2 = (b - Math.floor(b) - 0.5) * 2, above = reach * form(v2) - (style === 'diamond' ? 0 : reach * 0.45), under = smooth(0, 0.022, d - above);
            stone(q, x, y, id);
            const k = (0.52 + 0.48 * under) * (1 - 0.25 * covered(end - d, 0.004, s.py));
            q.r *= k; q.g *= k; q.b *= k;
            q.h = clamp01(0.1 + (0.62 * Math.max(0, d - above)) / l / 1.5 + hash2(id, 13) * 0.08 + q.h * 0.06);
            return;
        }
    }).raster();
};
export const shingles = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), l = Number(p.length), lively = Number(p.variation), nx = count(w, 2.4), ny = count(l, 2.4, 2), mx = nx * w, my = ny * l;
    // pieces of different widths
    const lay: Layout = {mx, my, ny, find(x, y, o) {
        const r = Math.min(ny - 1, Math.floor(y / l));
        let a = x / w, i = Math.floor(a);
        const from = (k: number): number => k + hash2(((k % nx) + nx) % nx, r, 5) * 0.33;
        if (a < from(i)) i--;
        else if (a >= from(i + 1)) i++;
        const f = from(i), t = from(i + 1);
        a -= f;
        o.id = r * nx + (((i % nx) + nx) % nx); o.u = a * w; o.w = (t - f) * w; o.v = y - r * l; o.h = l; o.d = 0;
    }};
    return shingled(lay, ppm * 1.4, 0.005, (q, x, y, id) => {
        const g = at(fine(), (x / mx) * 9 + hash(id, 1), (y / my) * 0.9 + hash(id, 2)), n = at(clouds(), (x / mx) * 3 + hash(id, 2), (y / my) + hash(id, 1)), k = 1 + hash2(id, 3) * 0.22 * lively + g * 0.13 + n * 0.05, warm = hash2(id, 5) * 0.05 * lively;
        q.r = c[0] * k * (1 + warm); q.g = c[1] * k; q.b = c[2] * k * (1 - warm); q.h = g * 1.4; q.q = 0.9;
    });
};

export const seam = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), n = count(w, 2.4), lively = Number(p.variation), s = new Sheet(n * w, 2.4, ppm, {nx: n});
    return s.each((x, y, q) => {
        const i = Math.floor(x / w), u = x - i * w, e = Math.min(u, w - u), rib = 1 - smooth(0.006, 0.013, e);
        // sheet metal is never quite flat: soft swellings between the seams
        const oil = at(swell(), i * 0.37 + (u / w) * 0.22, y / 2.4), patina = at(clouds(), x / s.mx, y / 2.4), run = at(fine(), (x / s.mx) * 2, y / 2.4), k = 1 + hash2(i, 3) * 0.03 + (patina * 0.09 + run * 0.03) * lively + oil * 0.012;
        const shade = k * (1 - 0.35 * (1 - smooth(0.012, 0.03, e)) * (1 - rib) + rib * 0.05);
        q.r = c[0] * shade; q.g = c[1] * shade; q.b = c[2] * shade;
        q.h = clamp01(0.08 + oil * 0.035 + rib * 0.85); q.q = clamp01(0.45 + patina * 0.08 * (0.5 + lively));
    }).raster();
};
export const trapezoid = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), n = count(w, 2), wave = p.profile === 'wave', s = new Sheet(n * w, 1.2, ppm * 1.4, {nx: n});
    return s.each((x, y, q) => {
        const u = x / w - Math.floor(x / w), d = Math.abs(u - 0.5) * 2, h = wave ? 0.5 - 0.5 * Math.cos(u * Math.PI * 2) : 1 - smoothLine(0.3, 0.62, d), g = at(clouds(), x / s.mx, y / 1.2) * 0.02 + pick(grit(), x / s.mx, y / 1.2) * 0.008;
        const k = (0.72 + 0.28 * smooth(0, 0.7, h)) * (1 + g);
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = 0.03 + 0.94 * h; q.q = 0.42;
    }).raster();
};
const smoothLine = (a: number, b: number, v: number): number => clamp01((v - a) / (b - a));

export const green = (p: Params, color: string, ppm: number): Raster => sedum(rgb(color), Number(p.bloom), Number(p.dry), ppm);
export const gravel = (p: Params, color: string, ppm: number): Raster => pebbles(rgb(color), Number(p.size), 0.6, false, ppm);

export const bitumen = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), grains = (q: Pixel, x: number, y: number, k: number): void => {
        const g = pick(grit(), x / 0.8, y / 0.8), n = at(clouds(), x / 2.4, y / 2.4), f = k * (1 + g * 0.13 + n * 0.05);
        q.r = c[0] * f; q.g = c[1] * f; q.b = c[2] * f; q.h = 0.35 + g * 0.1; q.q = 0.95;
    };
    if (p.style === 'shingle') {
        const lay = rows(0.4, 0.15, {shift: 0.5, target: 2.4}), l = cell(), s = new Sheet(lay.mx, lay.my, ppm * 1.4, lay);
        return s.each((x, y, q) => {
            lay.find(x, y, l);
            const slot = covered(Math.min(l.u, l.w - l.u), 0.008, s.px), under = smooth(0, 0.012, l.v);
            grains(q, x, y, (1 + hash2(l.id, 3) * 0.13) * (0.62 + 0.38 * under) * (1 - slot * 0.55));
            q.h = clamp01(q.h + (l.v / l.h) * 0.35 - slot * 0.3);
        }).raster();
    }
    const s = new Sheet(3, 2.4, ppm);
    return s.each((x, y, q) => {
        const u = x % 1, e = Math.min(u, 1 - u), lap = smooth(0, 0.01, u) * (1 - smooth(0.085, 0.095, u));
        grains(q, x * 0.8, y, 1 + hash2(Math.floor(x), 3) * 0.05 - lap * 0.05 - 0.3 * covered(e, 0.006, s.px));
        q.h = clamp01(q.h + lap * 0.35);
    }).raster();
};
export const membrane = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), w = Number(p.width), n = Math.max(2, Math.round(3 / w)), s = new Sheet(n * w, 2.4, ppm * 0.8, {nx: n}), dirt = mix(c, [96, 92, 84], 0.5);
    return s.each((x, y, q) => {
        const u = x % w, lap = 1 - smooth(0.045, 0.05, u), a = clamp01(at(clouds(), x / s.mx, y / 2.4) * 0.3 + 0.12), k = 1 - 0.3 * covered(Math.min(u, w - u), 0.005, s.px);
        q.r = (c[0] + (dirt[0] - c[0]) * a) * k; q.g = (c[1] + (dirt[1] - c[1]) * a) * k; q.b = (c[2] + (dirt[2] - c[2]) * a) * k; q.h = 0.3 + lap * 0.5 + at(swell(), x / s.mx, y / 2.4) * 0.08; q.q = 0.6 + a * 0.3;
    }).raster();
};
export const thatch = (_: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), s = new Sheet(1.8, 1.8, ppm * 1.4);
    s.each((x, y, q) => {
        const n = at(clouds(), x / 1.8, y / 1.8) * 0.07, g = at(fine(), x / 0.45, y / 1.8) * 0.1, k = 0.72 + n + g;
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = 0.12 + g; q.q = 1;
    });
    for (let i = 0; i < 15000; i++) {
        const l = 0.03 + 0.05 * hash(i, 3), tone = 0.78 + 0.5 * hash(i, 4), top = 0.2 + 0.7 * hash(i, 5), warm = hash2(i, 6) * 0.05;
        // stalks run down the slope; their cut lower ends catch the light
        s.stamp(hash(i, 1) * 1.8, hash(i, 2) * 1.8, l, Math.max(0.0028, s.px * 0.7), Math.PI / 2 + hash2(i, 7) * 0.12, (u, v, q) => {
            const k = tone * (0.85 + 0.25 * u);
            q.r = c[0] * k * (1 + warm); q.g = c[1] * k; q.b = c[2] * k * (1 - warm); q.h = top * (0.75 + 0.25 * u) - v * v * 0.05;
            return true;
        });
    }
    return s.raster();
};

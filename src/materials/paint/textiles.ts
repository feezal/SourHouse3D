// Woven, knitted, tufted: small repeats at a fine scale.
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, mix, rgb, Sheet, smooth, type RGB} from './sheet.ts';

/** Two sets of threads crossing: `over(i, j)` says whether the upright thread i lies on top of the lying thread j. */
function weave(c: RGB, d: RGB, thread: number, n: number, over: (i: number, j: number) => boolean, o: {ppm: number; rough?: number; slub?: number}): Raster {
    const m = thread * n, s = new Sheet(m, m, o.ppm, {min: Math.min(768, n * 7), nx: n, ny: n}), slub = o.slub ?? 0.1;
    return s.each((x, y, q) => {
        const a = x / thread, b = y / thread, i = Math.floor(a), j = Math.floor(b), u = (a - i) * 2 - 1, v = (b - j) * 2 - 1, up = over(i, j), t = up ? u : v, l = up ? v : u, id = up ? i : j + 999, base = up ? c : d;
        // a thread is round, dives under at its ends and is never quite even
        const round = Math.sqrt(Math.max(0, 1 - t * t * 0.9)), dive = 1 - 0.35 * l * l, h = round * dive;
        const k = (0.8 + 0.26 * h) * (1 + hash2(id, 3) * slub * 0.6 + at(clouds(), (up ? id * 0.13 : x / m), (up ? y / m : id * 0.13)) * slub + pick(grit(), x / m, y / m) * 0.05);
        q.r = base[0] * k; q.g = base[1] * k; q.b = base[2] * k; q.h = 0.15 + 0.8 * h; q.q = o.rough ?? 0.95;
    }).raster();
}
export const fabric = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), light = mix(c, [255, 255, 255], 0.1), dark = mix(c, [0, 0, 0], 0.1);
    switch (p.weave) {
        case 'coarse': return weave(light, dark, 0.0045, 72, (i, j) => (i + j) % 2 === 0, {ppm, slub: 0.13});
        case 'twill': return weave(c, dark, 0.0022, 120, (i, j) => (i + j) % 4 < 2, {ppm, slub: 0.07});
        case 'velvet': {
            const s = new Sheet(0.8, 0.8, ppm * 2);
            return s.each((x, y, q) => {
                const n = at(clouds(), x / 0.8, y / 0.8), g = pick(grit(), x / 0.8, y / 0.8), k = 1 + n * 0.045 + g * 0.035;
                q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(0.5 + n * 0.05 + g * 0.1); q.q = clamp01(0.8 - n * 0.1);
            }).raster();
        }
        case 'corduroy': {
            const w = 0.0055, n = 72, s = new Sheet(w * n, w * n, ppm, {min: 576, nx: n});
            return s.each((x, y, q) => {
                const u = Math.abs((x / w) % 1 - 0.5) * 2, h = Math.sqrt(Math.max(0, 1 - u * u)), g = at(fine(), (x / s.mx) * 2, (y / s.my) * 5), k = (0.7 + 0.36 * h) * (1 + g * 0.05 + at(clouds(), x / s.mx, y / s.my) * 0.04);
                q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = 0.05 + 0.85 * h; q.q = 0.92;
            }).raster();
        }
        case 'knit': {
            // columns of V-shaped stitches
            const w = 0.009, n = 36, h = 0.0075, k2 = 42, s = new Sheet(w * n, h * k2, ppm, {min: 504, nx: n, ny: k2});
            return s.each((x, y, q) => {
                const a = x / w, i = Math.floor(a), u = (a - i - 0.5) * 2, au = Math.abs(u), t = y / h - (1 - au) * 0.95, b = t - Math.floor(t), across = Math.sqrt(Math.max(0, 1 - ((au - 0.5) * 2) ** 2)), l = 0.72 + 0.28 * Math.sin(b * Math.PI), z = across * l, id = i * 77 + (((Math.floor(t) % k2) + k2) % k2);
                const k = (0.68 + 0.38 * z) * (1 + hash2(id, 2) * 0.03 + at(fine(), (x / s.mx) * 3, (y / s.my) * 3) * 0.05);
                q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = 0.05 + 0.9 * z; q.q = 0.97;
            }).raster();
        }
        case 'boucle': return tufts(c, 0.4, 0.0048, 9000, ppm * 3, 0.16);
        case 'smooth': {
            const s = new Sheet(0.4, 0.4, ppm * 2);
            return s.each((x, y, q) => {
                const k = 1 + pick(grit(), x / 0.4, y / 0.4) * 0.025 + at(clouds(), x / 0.4, y / 0.4) * 0.012;
                q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = 0.5 + pick(grit(), x / 0.4, y / 0.4) * 0.12; q.q = 0.88;
            }).raster();
        }
        default: return weave(light, c, 0.0026, 110, (i, j) => (i + j) % 2 === 0, {ppm, slub: 0.07});
    }
};
/** Curls or loops, thrown on until the ground is covered. */
function tufts(c: RGB, m: number, r: number, n: number, ppm: number, light: number, o: {grid?: boolean; long?: number} = {}): Raster {
    const s = new Sheet(m, m, ppm);
    s.each((_x, _y, q) => {
        q.r = c[0] * 0.66; q.g = c[1] * 0.66; q.b = c[2] * 0.66; q.h = 0; q.q = 1;
    });
    const g = Math.round(Math.sqrt(n));
    for (let i = 0; i < (o.grid ? g * g : n); i++) {
        const x = o.grid ? ((i % g) + 0.5 + hash2(i, 1) * 0.22) * (m / g) : hash(i, 1) * m, y = o.grid ? (Math.floor(i / g) + 0.5 + hash2(i, 2) * 0.22) * (m / g) : hash(i, 2) * m, k0 = 1 + hash2(i, 3) * light, top = 0.45 + 0.5 * hash(i, 4), a = r * (0.8 + 0.4 * hash(i, 5)) * (o.long ?? 1.25);
        s.stamp(x, y, a, r * (0.75 + 0.3 * hash(i, 6)), hash(i, 7) * 6.3, (u, v, q) => {
            const d = u * u + v * v, z = Math.sqrt(1 - d), k = k0 * (0.72 + 0.34 * z);
            q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = top * (0.55 + 0.45 * z);
            return true;
        });
    }
    return s.raster();
}

export const leather = (_: Params, color: string, ppm: number): Raster => {
    // a net of creases between small cushions
    const c = rgb(color), m = 0.5, n = 88, cw = m / n, s = new Sheet(m, m, ppm * 3, {min: 640}), X = new Float32Array(n * n), Y = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
        X[i] = 0.5 + hash2(i, 1) * 0.42;
        Y[i] = 0.5 + hash2(i, 2) * 0.42;
    }
    return s.each((x, y, q) => {
        const a = x / cw, b = y / cw, i0 = Math.floor(a), j0 = Math.floor(b);
        let f1 = 9, f2 = 9;
        for (let j = j0 - 1; j <= j0 + 1; j++) {
            for (let i = i0 - 1; i <= i0 + 1; i++) {
                const k = (((j % n) + n) % n) * n + (((i % n) + n) % n), dx = i + X[k]! - a, dy = j + Y[k]! - b, d = dx * dx + dy * dy;
                if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
            }
        }
        const e = smooth(0, 0.3, Math.sqrt(f2) - Math.sqrt(f1)), t = at(clouds(), x / m, y / m), k = (0.86 + 0.16 * e) * (1 + t * 0.055);
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(0.25 + 0.55 * e + t * 0.05); q.q = clamp01(0.62 - 0.16 * e + t * 0.05);
    }).raster();
};

export const carpet = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), lively = Number(p.variation);
    switch (p.pile) {
        case 'loop': return tufts(c, 0.8, 0.0052, 13000, ppm * 2.4, 0.06 + 0.22 * lively, {grid: true, long: 1.05});
        case 'shag': return tufts(c, 1.2, 0.0042, 17000, ppm * 2, 0.08 + 0.18 * lively, {long: 5});
        case 'sisal': return weave(mix(c, [255, 255, 255], 0.12), mix(c, [40, 28, 14], 0.14), 0.0075, 72, (i, j) => (i + j) % 2 === 0, {ppm: ppm * 2, slub: 0.05 + 0.12 * lively, rough: 1});
        default: {
            const tiles = p.pile === 'tiles', m = tiles ? 2 : 1.6, s = new Sheet(m, m, ppm * 1.8);
            return s.each((x, y, q) => {
                const g = pick(grit(), x / 0.8, y / 0.8), f = at(fine(), x / 0.4, y / 0.4), n = at(clouds(), x / m, y / m), i = Math.floor(x * 2) + Math.floor(y * 2) * 4;
                let k = 1 + g * 0.09 + f * 0.045 + n * 0.05 * lively, h = 0.5 + g * 0.2 + f * 0.15;
                if (tiles) {
                    // laid in turn along and across: the pile throws the light differently
                    const e = Math.min((x * 2) % 1, 1 - ((x * 2) % 1), (y * 2) % 1, 1 - ((y * 2) % 1)) / 2;
                    k *= (1 + (((x * 2) | 0) + ((y * 2) | 0) & 1 ? 0.045 : -0.045) * (0.5 + lively) + hash2(i, 3) * 0.02) * (0.86 + 0.14 * smooth(0, 0.004, e));
                    h *= 0.6 + 0.4 * smooth(0, 0.004, e);
                }
                q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(h); q.q = 1;
            }).raster();
        }
    }
};

export const rug = (p: Params, color: string, ppm: number): Raster => {
    const c = rgb(color), d = rgb(String(p.second)), z = Number(p.size), n = Math.max(1, Math.round(1.2 / z)), kind = String(p.motif), mx = n * z, my = kind === 'kilim' ? n * z * 1.5 : mx, s = new Sheet(mx, my, ppm * 1.8, {nx: n * 2, ny: n * 2}), third = mix(c, d, 0.45);
    const knot = Math.max(0.006, s.px * 1.6);
    return s.each((x, y, q) => {
        // drawn in whole knots, so slanted lines get their little steps
        const kx = (Math.floor(x / knot) + 0.5) * knot, ky = (Math.floor(y / knot) + 0.5) * knot, wob = kind === 'berber' ? at(swell(), y / my, x / mx) * 0.02 : 0, u = (((kx / z + wob) % 1) + 1) % 1, v = ky / z;
        const a = Math.abs(u - 0.5), b = Math.abs((v % 1) - 0.5);
        let k = 0, t = 0;
        if (kind === 'berber') {
            const e = Math.abs(a + b - 0.5), f = a + b;
            k = e < 0.035 || (f < 0.09) ? 1 : 0;
        } else if (kind === 'stripes') {
            const w = v % 1;
            k = w < 0.34 ? 1 : w > 0.44 && w < 0.48 ? 1 : 0;
            t = w > 0.6 && w < 0.72 ? 1 : 0;
        } else if (kind === 'check') {
            const s1 = u < 0.5 ? 1 : 0, s2 = v % 1 < 0.5 ? 1 : 0;
            k = s1 && s2 ? 1 : 0;
            t = s1 !== s2 ? 1 : 0;
        } else if (kind === 'zigzag') {
            const w = (((v + a * 0.9) % 0.5) + 0.5) % 0.5;
            k = w < 0.16 ? 1 : 0;
            t = w > 0.26 && w < 0.32 ? 1 : 0;
        } else {
            // bands: diamonds, a border, triangles
            const w = v % 1.5;
            if (w < 1) {
                const f = a * 1.15 + Math.abs(w - 0.5);
                k = f < 0.44 && f > 0.3 ? 1 : f < 0.12 ? 1 : 0;
                t = f < 0.22 && f >= 0.12 ? 1 : 0;
            } else if (w < 1.07 || w > 1.43) k = 1;
            else k = (((u * 4) % 1) > (w - 1.07) / 0.36 ? 1 : 0);
        }
        const o = k ? d : t ? third : c, g = pick(grit(), x / mx * 3, y / my * 3), f = at(fine(), (x / mx) * 3, (y / my) * 3), r = Math.sin((y / knot) * Math.PI * 2) * 0.03, m = 0.97 + g * 0.08 + f * 0.05 + r;
        q.r = o[0] * m; q.g = o[1] * m; q.b = o[2] * m; q.h = clamp01(0.5 + g * 0.15 + f * 0.15 + r * 3 + k * 0.08); q.q = 1;
    }).raster();
};

export const wicker = (p: Params, color: string, ppm: number): Raster => {
    // strands in pairs over and under upright rods
    const c = rgb(color), w = Number(p.size), rod = w * 4, nx = Math.max(4, Math.round(0.4 / rod / 2) * 2), ny = Math.max(6, Math.round(0.4 / w / 2) * 2), s = new Sheet(nx * rod, ny * w, ppm, {min: Math.min(768, ny * 9), nx, ny});
    return s.each((x, y, q) => {
        const j = Math.floor(y / w), v = (y / w - j) * 2 - 1, a = x / rod + (j & 1 ? 0.5 : 0) * 2, over = Math.cos(a * Math.PI), round = Math.sqrt(Math.max(0, 1 - v * v * 0.95)), h = round * (0.55 + 0.45 * over), id = j, g = at(fine(), x / s.mx, (y / s.my) * 6), hollow = smooth(-1, -0.45, over);
        const k = (0.42 + 0.62 * h) * (0.55 + 0.45 * hollow) * (1 + hash2(id, 2) * 0.1 + g * 0.09) + 0.08;
        q.r = c[0] * k * 1.06; q.g = c[1] * k * 1.06; q.b = c[2] * k * 1.06; q.h = clamp01(0.05 + 0.9 * h); q.q = 0.66;
    }).raster();
};

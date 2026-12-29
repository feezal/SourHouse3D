// Crinkled paper: fine lying creases, no two alike.
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {at, clouds, grit, hash, pick, swell} from './noise.ts';
import {clamp01, rgb, Sheet} from './sheet.ts';

const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
/**
 * Gradient noise with nx × ny cells over the whole sheet, about −0.7…0.7. The tiles of noise.ts would have to be repeated dozens of
 * times for cells as flat as these, and one would see it.
 */
function flat(seed: number, nx: number, ny: number): (u: number, v: number) => number {
    const g = new Float32Array(nx * ny * 2);
    for (let i = 0; i < nx * ny; i++) {
        const a = hash(i, seed) * 2 * Math.PI;
        g[i * 2] = Math.cos(a);
        g[i * 2 + 1] = Math.sin(a);
    }
    const wrap = (i: number, n: number): number => ((i % n) + n) % n;
    return (u, v) => {
        const x = u * nx, y = v * ny, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
        const x0 = wrap(ix, nx), x1 = wrap(ix + 1, nx), r0 = wrap(iy, ny) * nx, r1 = wrap(iy + 1, ny) * nx;
        const dot = (i: number, dx: number, dy: number): number => g[i * 2]! * dx + g[i * 2 + 1]! * dy;
        const s = ease(fx), a = dot(r0 + x0, fx, fy), b = dot(r0 + x1, fx - 1, fy), c = dot(r1 + x0, fx, fy - 1), d = dot(r1 + x1, fx - 1, fy - 1);
        const p = a + (b - a) * s, q = c + (d - c) * s;
        return p + (q - p) * ease(fy);
    };
}

export const crinkled = (_: Params, color: string, ppm: number): Raster => {
    // as large as a whole lamp shade unrolled; along the creases fewer pixels do
    const c = rgb(color), w = 1.2, h = 1.45, s = new Sheet(w, h, ppm * 2.5, {ax: 0.6});
    const long = flat(5, 10, 150), short = flat(17, 24, 300), ridges = flat(41, 13, 210), folds = flat(29, 5, 36);
    return s.each((x, y, q) => {
        const u = x / w, v = y / h;
        // the creases do not lie quite level, and run into each other
        const lean = v + at(swell(), u, v) * 0.0045 + at(clouds(), u * 2, v) * 0.002;
        const a = 1 - Math.min(1, Math.abs(long(u, lean)) * 3.4), b = 1 - Math.min(1, Math.abs(short(u, lean)) * 3), f = folds(u, lean), g = pick(grit(), u * 3, v * 4);
        // thin valleys and, between them, thin ridges that catch the light: that tells paper from the grain of wood
        const e = 1 - Math.min(1, Math.abs(ridges(u, lean)) * 3.6), ridge = e * e * (0.7 - 0.5 * f);
        const valley = clamp01(a * a * (0.5 + 0.6 * f) + b * b * 0.4);
        const k = 1.0 - valley * 0.12 + ridge * 0.06 + f * 0.03 + g * 0.014;
        q.r = c[0] * k; q.g = c[1] * k; q.b = c[2] * k; q.h = clamp01(0.5 - valley * 0.5 + ridge * 0.5 + f * 0.1); q.q = 0.92;
    }).raster();
};

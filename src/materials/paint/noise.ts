// Random numbers and tileable noise. Everything is seeded, so a material looks the same on every machine and in every export.

/** A hash of up to three integers, 0…1. */
export function hash(a: number, b = 0, c = 0): number {
    let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca6b) ^ Math.imul((c | 0) + 0x1b873593, 0xc2b2ae35)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
/** the same, −1…1 */
export const hash2 = (a: number, b = 0, c = 0): number => hash(a, b, c) * 2 - 1;

export function rng(seed: number): () => number {
    let s = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) | 0;
    return () => {
        s = (s + 0x6d2b79f5) | 0;
        let z = Math.imul(s ^ (s >>> 15), 1 | s);
        z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
        return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
    };
}

const N = 256, MASK = N - 1;
export type NoiseTile = Float32Array;

/** Gradient noise with `cells` cells to the tile, `octaves` halving; mean 0, standard deviation 0.5 (so mostly −1…1). */
function build(seed: number, cells: number, octaves: number, gain: number): NoiseTile {
    const out = new Float32Array(N * N);
    let amp = 1;
    for (let o = 0; o < octaves && cells <= N / 2; o++, cells *= 2, amp *= gain) {
        const gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells);
        for (let i = 0; i < cells * cells; i++) {
            const a = hash(i, seed, o) * Math.PI * 2;
            gx[i] = Math.cos(a);
            gy[i] = Math.sin(a);
        }
        const step = cells / N;
        for (let y = 0; y < N; y++) {
            const fy = (y + 0.5) * step, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
            const r0 = iy * cells, r1 = ((iy + 1) % cells) * cells;
            for (let x = 0; x < N; x++) {
                const fx = (x + 0.5) * step, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10), jx = (ix + 1) % cells;
                const a = gx[r0 + ix]! * tx + gy[r0 + ix]! * ty, b = gx[r0 + jx]! * (tx - 1) + gy[r0 + jx]! * ty;
                const c = gx[r1 + ix]! * tx + gy[r1 + ix]! * (ty - 1), d = gx[r1 + jx]! * (tx - 1) + gy[r1 + jx]! * (ty - 1);
                const p = a + (b - a) * sx, q = c + (d - c) * sx;
                out[y * N + x]! += (p + (q - p) * sy) * amp;
            }
        }
    }
    return normalise(out);
}
function normalise(out: Float32Array): Float32Array {
    let m = 0, s = 0;
    for (const v of out) m += v;
    m /= out.length;
    for (const v of out) s += (v - m) ** 2;
    const k = 0.5 / (Math.sqrt(s / out.length) || 1);
    for (let i = 0; i < out.length; i++) out[i] = (out[i]! - m) * k;
    return out;
}
const cache = new Map<string, NoiseTile>();
const once = (key: string, make: () => NoiseTile): NoiseTile => {
    let t = cache.get(key);
    if (!t) cache.set(key, t = make());
    return t;
};
/** clouds: 4 cells to the period and finer */
export const clouds = (): NoiseTile => once('clouds', () => build(11, 4, 6, 0.55));
/** soft swellings only */
export const swell = (): NoiseTile => once('swell', () => build(23, 4, 2, 0.4));
/** even fine texture, no large forms: 32 cells to the period and finer */
export const fine = (): NoiseTile => once('fine', () => build(37, 32, 3, 0.7));
/** independent grains, flat distribution −1…1 */
export const grit = (): NoiseTile => once('grit', () => {
    const r = rng(53), t = new Float32Array(N * N);
    for (let i = 0; i < t.length; i++) t[i] = r() * 2 - 1;
    return t;
});

/** Bilinear sample; one unit = one period of the tile, so any integer number of units over a sheet stays seamless. */
export function at(t: NoiseTile, u: number, v: number): number {
    const x = u * N, y = v * N, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const x0 = ix & MASK, x1 = (ix + 1) & MASK, r0 = (iy & MASK) << 8, r1 = ((iy + 1) & MASK) << 8;
    const a = t[r0 | x0]!, c = t[r1 | x0]!;
    const p = a + (t[r0 | x1]! - a) * fx, q = c + (t[r1 | x1]! - c) * fx;
    return p + (q - p) * fy;
}
/** nearest sample, for grains */
export const pick = (t: NoiseTile, u: number, v: number): number => t[((Math.floor(v * N) & MASK) << 8) | (Math.floor(u * N) & MASK)]!;

// The sheet a material is painted on: colour, height and roughness as floats, in metres, seamless on both axes.
import type {Raster} from '../types.ts';

export type RGB = [number, number, number];
export const rgb = (hex: string): RGB => {
    const n = Number.parseInt(hex.slice(1), 16) || 0;
    return [n >> 16, (n >> 8) & 255, n & 255];
};
export const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
export const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
export const luma = (c: RGB): number => (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number): number => {
    const t = clamp01((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
/** How much of a pixel `px` wide, `d` from the middle of a line, is covered by the line `width` wide. */
export const covered = (d: number, width: number, px: number): number => {
    const h = width / 2, over = Math.min(h, d + px / 2) - Math.max(-h, d - px / 2);
    return over <= 0 ? 0 : over >= px ? 1 : over / px;
};
export const mod = (a: number, n: number): number => {
    const r = a % n;
    return r < 0 ? r + n : r;
};

const MAX = 1024;

/** What a painter fills in for one pixel. */
export interface Pixel { r: number; g: number; b: number; /** 0…1 of the relief */ h: number; /** roughness 0…1 */ q: number }

export class Sheet {
    readonly w: number;
    readonly h: number;
    /** metres of one repeat */
    readonly mx: number;
    readonly my: number;
    /** metres per pixel */
    readonly px: number;
    readonly py: number;
    readonly r: Float32Array;
    readonly g: Float32Array;
    readonly b: Float32Array;
    readonly z: Float32Array;
    readonly q: Float32Array;

    /** `min`: at least so many pixels on the shorter side, for small repeats (fabric);
     *  `nx`, `ny`: pieces side by side, each gets a whole number of pixels so that all joints look alike */
    constructor(mx: number, my: number, pxPerMetre: number, opts: {min?: number; ax?: number; nx?: number; ny?: number} = {}) {
        this.mx = mx;
        this.my = my;
        // painted coarser for a phone: also what is small, but a thread keeps its five pixels
        const k = Math.max(1, (opts.min ?? 128) * (pxPerMetre < 200 ? 0.72 : 1) / (Math.min(mx, my) * pxPerMetre));
        const px = (m: number, a: number, n: number) => {
            const want = Math.min(MAX, Math.max(4, m * pxPerMetre * k * a)), each = Math.min(Math.round(want / n), Math.floor(MAX / n));
            return each >= 5 ? each * n : Math.round(want);
        };
        this.w = px(mx, opts.ax ?? 1, opts.nx ?? 1);
        this.h = px(my, 1, opts.ny ?? 1);
        this.px = mx / this.w;
        this.py = my / this.h;
        const n = this.w * this.h;
        this.r = new Float32Array(n);
        this.g = new Float32Array(n);
        this.b = new Float32Array(n);
        this.z = new Float32Array(n);
        this.q = new Float32Array(n);
    }

    /** Every pixel, by its place in metres (x to the right, y down the picture). */
    each(f: (x: number, y: number, p: Pixel) => void): this {
        const {w, h, px, py, r, g, b, z, q} = this;
        const p: Pixel = {r: 0, g: 0, b: 0, h: 0, q: 0};
        for (let j = 0, i = 0; j < h; j++) {
            const y = (j + 0.5) * py;
            for (let k = 0; k < w; k++, i++) {
                p.r = r[i]!; p.g = g[i]!; p.b = b[i]!; p.h = z[i]!; p.q = q[i]!;
                f((k + 0.5) * px, y, p);
                r[i] = p.r; g[i] = p.g; b[i] = p.b; z[i] = p.h; q[i] = p.q;
            }
        }
        return this;
    }

    /**
     * One thing lying on the sheet (pebble, leaf, blade, chip): an ellipse with half axes a, b, turned by `turn`. `f` gets the place
     * in it (s, t: −1…1 along the axes) and fills in the pixel, its height already absolute; what lies lower than what
     * is there stays hidden. `f` returns false where there is nothing.
     */
    stamp(cx: number, cy: number, a: number, b: number, turn: number, f: (s: number, t: number, p: Pixel) => boolean): void {
        const {w, h, px, py, r, g, b: bl, z, q} = this;
        const c = Math.cos(turn), s = Math.sin(turn);
        const ex = Math.hypot(a * c, b * s), ey = Math.hypot(a * s, b * c);
        const x0 = Math.floor((cx - ex) / px), x1 = Math.ceil((cx + ex) / px), y0 = Math.floor((cy - ey) / py), y1 = Math.ceil((cy + ey) / py);
        for (let j = y0; j <= y1; j++) {
            const dy = (j + 0.5) * py - cy, row = (((j % h) + h) % h) * w;
            for (let k = x0; k <= x1; k++) {
                const dx = (k + 0.5) * px - cx;
                const u = (dx * c + dy * s) / a, v = (dy * c - dx * s) / b;
                if (u * u + v * v > 1) continue;
                const i = row + (((k % w) + w) % w);
                PX.r = r[i]!; PX.g = g[i]!; PX.b = bl[i]!; PX.h = z[i]!; PX.q = q[i]!;
                if (!f(u, v, PX) || PX.h < z[i]!) continue;
                r[i] = PX.r; g[i] = PX.g; bl[i] = PX.b; z[i] = PX.h; q[i] = PX.q;
            }
        }
    }

    /** `shade`: how much hollows are darkened (0…1), a cheap contact shadow: compared with the height around, `radius` in metres. */
    hollow(shade: number, radius: number): this {
        const {w, h, z, r, g, b} = this;
        const rx = Math.max(1, Math.round(radius / this.px)), ry = Math.max(1, Math.round(radius / this.py));
        const mean = blur(z, w, h, rx, ry);
        for (let i = 0; i < z.length; i++) {
            const k = 1 + shade * Math.max(-1, Math.min(0.35, z[i]! - mean[i]!));
            r[i]! *= k;
            g[i]! *= k;
            b[i]! *= k;
        }
        return this;
    }

    raster(): Raster {
        const n = this.w * this.h, color = new Uint8ClampedArray(n * 4), height8 = new Uint8ClampedArray(n), roughness8 = new Uint8ClampedArray(n);
        const {r, g, b, z, q} = this;
        for (let i = 0, o = 0; i < n; i++, o += 4) {
            color[o] = r[i]!;
            color[o + 1] = g[i]!;
            color[o + 2] = b[i]!;
            color[o + 3] = 255;
            height8[i] = z[i]! * 255;
            roughness8[i] = q[i]! * 255;
        }
        return {width: this.w, height: this.h, color, height8, roughness8, metres: [this.mx, this.my]};
    }
}
const PX: Pixel = {r: 0, g: 0, b: 0, h: 0, q: 0};

/** a box blur that wraps around */
function blur(z: Float32Array, w: number, h: number, rx: number, ry: number): Float32Array {
    const a = new Float32Array(z.length), b = new Float32Array(z.length);
    const nx = 2 * rx + 1, ny = 2 * ry + 1;
    for (let y = 0; y < h; y++) {
        const o = y * w;
        let s = 0;
        for (let k = -rx; k <= rx; k++) s += z[o + mod(k, w)]!;
        for (let x = 0; x < w; x++) {
            a[o + x] = s / nx;
            s += z[o + ((x + rx + 1) % w)]! - z[o + mod(x - rx, w)]!;
        }
    }
    const sums = new Float32Array(w);
    for (let k = -ry; k <= ry; k++) {
        const o = mod(k, h) * w;
        for (let x = 0; x < w; x++) sums[x]! += a[o + x]!;
    }
    for (let y = 0; y < h; y++) {
        const o = y * w, add = ((y + ry + 1) % h) * w, sub = mod(y - ry, h) * w;
        for (let x = 0; x < w; x++) {
            b[o + x] = sums[x]! / ny;
            sums[x]! += a[add + x]! - a[sub + x]!;
        }
    }
    return b;
}

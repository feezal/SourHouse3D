// How pieces (planks, tiles, stones, bricks) are laid. A layout says for a place which piece lies there and where in the piece
// one is; it repeats seamlessly over `mx` × `my`.
import {hash, hash2, rng} from './noise.ts';
import {mod} from './sheet.ts';

export interface Cell {
    /** the piece, the same on both sides of the sheet's edge */
    id: number;
    /** place in the piece in metres, along (0…w) and across (0…h) its own direction */
    u: number; v: number;
    w: number; h: number;
    /** metres to the edge of the piece, which is the middle of the joint */
    d: number;
}
export interface Layout {
    mx: number;
    my: number;
    find(x: number, y: number, c: Cell): void;
    /** equal steps across and down the sheet, if there are any */
    nx?: number;
    ny?: number;
}
export const cell = (): Cell => ({id: 0, u: 0, v: 0, w: 1, h: 1, d: 0});
/** how many pieces of this size make a repeat of about `target` metres, a multiple of `step` */
export const count = (size: number, target: number, step = 1): number => Math.max(step, Math.round(target / size / step) * step);

const rect = (c: Cell): void => {
    c.d = Math.min(c.u, c.w - c.u, c.v, c.h - c.v);
};

/** Rows of pieces; `cuts[r]` = ascending starts of the pieces of row r within 0…mx (the last one runs over the edge). */
function fromCuts(mx: number, heights: number[], cuts: number[][]): Layout {
    const tops: number[] = [0];
    for (const h of heights) tops.push(tops.at(-1)! + h);
    const my = tops.at(-1)!, even = heights.every(h => Math.abs(h - heights[0]!) < 1e-9);
    const starts: number[] = [0];
    for (const c of cuts) starts.push(starts.at(-1)! + c.length);
    return {
        mx, my, ...(even ? {ny: heights.length} : {}),
        find(x, y, c) {
            let r = 0;
            if (even) r = Math.min(heights.length - 1, Math.floor(y / heights[0]!));
            else while (r < heights.length - 1 && y >= tops[r + 1]!) r++;
            const row = cuts[r]!, n = row.length;
            let k = n - 1;
            for (let i = 0; i < n; i++) {
                if (x < row[i]!) {
                    k = i - 1;
                    break;
                }
            }
            const wrapped = k < 0;
            if (wrapped) k = n - 1;
            const from = row[k]! - (wrapped ? mx : 0), to = k === n - 1 ? row[0]! + (wrapped ? 0 : mx) : row[k + 1]!;
            c.id = starts[r]! + k;
            c.u = x - from;
            c.v = y - tops[r]!;
            c.w = to - from;
            c.h = heights[r]!;
            rect(c);
        },
    };
}

/** Pieces of one size, each row shifted by `shift` of a piece against the one before. */
export function rows(w: number, h: number, o: {shift?: number; target?: number; targetY?: number} = {}): Layout {
    const shift = o.shift ?? 0, step = shift ? Math.round(1 / Math.min(shift, 1 - shift)) : 1;
    const nx = count(w, o.target ?? 2.4), ny = count(h, o.targetY ?? o.target ?? 2.4, step), mx = nx * w;
    const cuts = Array.from({length: ny}, (_, r) => Array.from({length: nx}, (_, i) => (i + mod(r * shift, 1)) * w));
    return {...fromCuts(mx, Array<number>(ny).fill(h), cuts), nx: nx * step};
}

/** Rows (h wide) of pieces (w long) with ends at random, as floors are laid: lengths vary by `spread`, ends of neighbouring rows keep apart. */
export function planks(h: number, w: number, o: {seed?: number; spread?: number; mx?: number; my?: number; group?: number} = {}): Layout {
    const mx = Math.max(o.mx ?? 2.4, w), group = o.group ?? 1, ny = count(h, o.my ?? 2.2, group), n = Math.max(1, Math.round(mx / w));
    const r = rng(o.seed ?? 7), spread = o.spread ?? 0.25;
    const cuts: number[][] = [];
    for (let row = 0; row < ny; row++) {
        let best: number[] = [], score = -1;
        for (let k = 0; k < 14; k++) {
            const part = Array.from({length: n}, () => 1 + (r() * 2 - 1) * spread), sum = part.reduce((a, b) => a + b, 0);
            let at = r() * mx;
            const list = part.map(p => mod(at += (p / sum) * mx, mx)).toSorted((a, b) => a - b);
            let near = mx;
            // the last row meets the first one again
            for (const [other, weight] of [[cuts[row - 1], 1], [cuts[row - 2], 1.8], [row === ny - 1 ? cuts[0] : undefined, 1]] as const) {
                for (const a of other ?? []) for (const b of list) near = Math.min(near, weight * Math.min(Math.abs(a - b), mx - Math.abs(a - b)));
            }
            if (near > score) [best, score] = [list, near];
        }
        cuts.push(best);
    }
    return fromCuts(mx, Array<number>(ny).fill(h), cuts);
}

/** Courses of different heights with stones of different lengths (natural stone walls). */
export function courses(size: number, o: {seed?: number; mx?: number; my?: number; ratio?: number; spread?: number} = {}): Layout {
    const mx = o.mx ?? 2.4, my = o.my ?? 2.4, r = rng(o.seed ?? 3), ny = Math.max(2, Math.round(my / size)), spread = o.spread ?? 0.35;
    const part = Array.from({length: ny}, () => 1 + (r() * 2 - 1) * spread), sum = part.reduce((a, b) => a + b, 0);
    const heights = part.map(p => (p / sum) * my);
    const cuts = heights.map(h => {
        const n = Math.max(2, Math.round(mx / (h * (o.ratio ?? 2)))), l = Array.from({length: n}, () => 0.55 + r()), s = l.reduce((a, b) => a + b, 0);
        let at = r() * mx;
        return l.map(p => mod(at += (p / s) * mx, mx)).toSorted((a, b) => a - b);
    });
    return fromCuts(mx, heights, cuts);
}

/** Rows whose cuts are given as fractions of a period, repeated (brick bonds). */
export function pattern(period: number, h: number, rowsOf: number[][], target = 2.4): Layout {
    const nx = count(period, target), ny = count(h, target, rowsOf.length);
    const cuts = Array.from({length: ny}, (_, r) => Array.from({length: nx}, (_, i) => rowsOf[r % rowsOf.length]!.map(c => (i + c) * period)).flat());
    return {...fromCuts(nx * period, Array<number>(ny).fill(h), cuts), nx: nx * 4};
}

/** Squares standing on their corners. */
export function diagonal(w: number, target = 2.4): Layout {
    const D = w * Math.SQRT2, n = count(D, target), m = n * D;
    return {
        mx: m, my: m, nx: n, ny: n,
        find(x, y, c) {
            const a = (x + y) / D, b = (x - y) / D, i = Math.floor(a), j = Math.floor(b);
            c.id = mod(i + j, 2 * n) * 2 * n + mod(i - j, 2 * n);
            c.u = (a - i) * w;
            c.v = (b - j) * w;
            c.w = c.h = w;
            rect(c);
        },
    };
}

/** Herringbone, the zigzag along the sheet's edges: pieces at 45°. The length is laid as a multiple of the width. */
export function herringbone(w: number, l: number, o: {target?: number; straight?: boolean} = {}): Layout {
    const n = Math.max(2, Math.round(l / w));
    if (o.straight) {
        // pieces along the edges (paving): the smallest straight repeat is 2 n widths
        const s = 2 * n * w, k = count(s, o.target ?? 2.4), m = k * s, N = 2 * n * k;
        return {mx: m, my: m, nx: N, ny: N, find: (x, y, c) => herring(x / w, y / w, n, w, c, (i, j) => mod(i, N) * N + mod(j, N))};
    }
    const L = n * w, px = L * Math.SQRT2, py = w * Math.SQRT2, nx = count(px, o.target ?? 2.4), ny = count(py, o.target ?? 2.4);
    const mx = nx * px, my = ny * py;
    return {
        mx, my, nx, ny,
        find(x, y, c) {
            // turned by 45°: (w, w) becomes one step down the sheet, (L, −L) one step across
            const a = (x + y) / Math.SQRT2 / w, b = (y - x) / Math.SQRT2 / w;
            herring(a, b, n, w, c, (i, j) => {
                // the same piece one repeat further on: a step across = (n, −n), a step down = (1, 1)
                const down = i + j, across = i - j;
                return mod(across, 2 * n * nx) * (2 * ny) + mod(down, 2 * ny);
            });
        },
    };
}
/** a, b in widths. Row k: a lying piece from k to k + n, then n standing ones. */
function herring(a: number, b: number, n: number, w: number, c: Cell, id: (i: number, j: number) => number): void {
    const k = Math.floor(b), m = Math.floor((a - k) / (2 * n)), r = a - k - m * 2 * n;
    if (r < n) {
        const i = k + m * 2 * n;
        c.u = r * w;
        c.v = (b - k) * w;
        c.id = id(i, k) * 2;
    } else {
        // standing: column i, its top end at row top − n + 1
        const col = Math.floor(r - n), i = k + m * 2 * n + n + col, top = k + col - n + 1;
        c.u = (b - top) * w;
        c.v = (r - n - col) * w;
        c.id = id(i, top) * 2 + 1;
    }
    c.w = n * w;
    c.h = w;
    rect(c);
}

/** Chevron: pieces cut at 45°, meeting in straight lines that run down the sheet. */
export function chevron(w: number, l: number, target = 2.4): Layout {
    const col = l / Math.SQRT2, step = w * Math.SQRT2, nx = count(2 * col, target), ny = count(step, target), mx = 2 * nx * col, my = ny * step;
    return {
        mx, my, nx: 2 * nx, ny,
        find(x, y, c) {
            const i = Math.min(2 * nx - 1, Math.floor(x / col)), a = x - i * col, s = i % 2 ? y - (col - a) : y - a, k = Math.floor(s / step);
            c.id = i * ny + mod(k, ny);
            c.u = a * Math.SQRT2;
            c.v = (s - k * step) / Math.SQRT2;
            c.w = l;
            c.h = w;
            c.d = Math.min(c.v, w - c.v, a, col - a);
        },
    };
}

/** Squares of n pieces, in turn lying and standing. */
export function basket(w: number, l: number, target = 2.4): Layout {
    const n = Math.max(2, Math.round(l / w)), s = n * w, k = count(s, target, 2), m = k * s;
    return {
        mx: m, my: m, nx: k * n, ny: k * n,
        find(x, y, c) {
            const i = Math.min(k - 1, Math.floor(x / s)), j = Math.min(k - 1, Math.floor(y / s)), a = x - i * s, b = y - j * s, lying = (i + j) % 2 === 0;
            c.u = lying ? a : b;
            const v = lying ? b : a, p = Math.min(n - 1, Math.floor(v / w));
            c.v = v - p * w;
            c.w = s;
            c.h = w;
            c.id = (i * k + j) * n + p;
            rect(c);
        },
    };
}

/** Hexagons with a corner up; w = from flat side to flat side. `round`: discs in the same places. */
export function hexagons(w: number, round = false, target = 2.4): Layout {
    const h = w * Math.sqrt(3) / 2, nx = count(w, target), ny = count(h, target, 2), mx = nx * w, my = ny * h;
    return {
        mx, my, nx: nx * 2, ny,
        find(x, y, c) {
            let best = Infinity, bi = 0, bj = 0, bx = 0, by = 0;
            const j0 = Math.floor(y / h);
            for (let j = j0; j <= j0 + 1; j++) {
                const off = mod(j, 2) ? 0.5 : 0, i = Math.round(x / w - off), dx = x - (i + off) * w, dy = y - j * h, q = dx * dx + dy * dy;
                if (q < best) [best, bi, bj, bx, by] = [q, i, j, dx, dy];
            }
            c.id = mod(bj, ny) * nx + mod(bi, nx);
            c.u = bx + w / 2;
            c.v = by + w * 0.58;
            c.w = w;
            c.h = w * 1.16;
            const ax = Math.abs(bx), ay = Math.abs(by);
            c.d = round ? w / 2 - Math.sqrt(best) : w / 2 - Math.max(ax, ax * 0.5 + ay * (Math.sqrt(3) / 2));
        },
    };
}

/** Octagons with small squares on their corners between them; the squares have odd ids. */
export function octagons(w: number, target = 2.4): Layout {
    const n = count(w, target), m = n * w, cut = w * 0.29;
    return {
        mx: m, my: m, nx: n, ny: n,
        find(x, y, c) {
            const i = Math.floor(x / w), j = Math.floor(y / w), a = x - i * w, b = y - j * w;
            const ci = Math.round(x / w), cj = Math.round(y / w), e = Math.abs(x - ci * w) + Math.abs(y - cj * w) - cut;
            if (e < 0) {
                c.id = (mod(ci, n) * n + mod(cj, n)) * 2 + 1;
                c.u = x - ci * w + cut;
                c.v = y - cj * w + cut;
                c.w = c.h = 2 * cut;
                c.d = -e / Math.SQRT2;
            } else {
                c.id = (mod(i, n) * n + mod(j, n)) * 2;
                c.u = a;
                c.v = b;
                c.w = c.h = w;
                c.d = Math.min(a, w - a, b, w - b, e / Math.SQRT2);
            }
        },
    };
}

/** Rectangles of several sizes in a block that repeats: [x, y, w, h] in units; the block is turned into a sheet of about `target`. */
export function blocks(unit: number, bw: number, bh: number, list: readonly (readonly [number, number, number, number])[], target = 2.4): Layout {
    const nx = count(bw * unit, target), ny = count(bh * unit, target);
    const map = new Int16Array(bw * bh), ox = new Int8Array(bw * bh), oy = new Int8Array(bw * bh);
    list.forEach(([x, y, w, h], k) => {
        for (let j = 0; j < h; j++) {
            for (let i = 0; i < w; i++) {
                const at = ((y + j) % bh) * bw + ((x + i) % bw);
                map[at] = k;
                ox[at] = i;
                oy[at] = j;
            }
        }
    });
    return {
        mx: nx * bw * unit, my: ny * bh * unit, nx: nx * bw, ny: ny * bh,
        find(x, y, c) {
            const a = x / unit, b = y / unit, i = Math.floor(a), j = Math.floor(b), at = mod(j, bh) * bw + mod(i, bw), k = map[at]!, [, , w, h] = list[k]!;
            const x0 = i - ox[at]!, y0 = j - oy[at]!;
            c.id = (mod(Math.floor(y0 / bh), ny) * nx + mod(Math.floor(x0 / bw), nx)) * list.length + k;
            c.u = (a - x0) * unit;
            c.v = (b - y0) * unit;
            c.w = w * unit;
            c.h = h * unit;
            rect(c);
        },
    };
}

/** Broken slabs: cells around scattered points. `jitter` 0 = a grid, 1 = wild; `stretch` > 1 makes them wider than high. */
export function polygons(size: number, o: {seed?: number; jitter?: number; target?: number; stretch?: number} = {}): Layout {
    const sx = size * (o.stretch ?? 1), nx = Math.max(3, Math.round((o.target ?? 2.4) / sx)), ny = Math.max(4, Math.round((o.target ?? 2.4) / size / 2) * 2), mx = nx * sx, my = ny * size;
    const jit = (o.jitter ?? 0.8) / 2, seed = o.seed ?? 5;
    const X = new Float32Array(nx * ny), Y = new Float32Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) {
        X[i] = 0.5 + hash2(i, seed, 1) * jit;
        Y[i] = 0.5 + hash2(i, seed, 2) * jit;
    }
    // the 15 points around a grid field stay the same for all of its pixels
    const qx = new Float64Array(15), qy = new Float64Array(15), ids = new Int32Array(15);
    let lastX = NaN, lastY = NaN;
    return {
        mx, my,
        find(x, y, c) {
            const gx = Math.floor(x / sx), gy = Math.floor(y / size);
            if (gx !== lastX || gy !== lastY) {
                lastX = gx;
                lastY = gy;
                for (let j = gy - 1, k = 0; j <= gy + 1; j++) {
                    const row = mod(j, ny), off = row % 2 ? 0.5 : 0;
                    for (let i = gx - 2; i <= gx + 2; i++, k++) {
                        const p = row * nx + mod(i, nx);
                        ids[k] = p;
                        qx[k] = (i + off + X[p]!) * sx;
                        qy[k] = (j + Y[p]!) * size;
                    }
                }
            }
            let best = Infinity, b = 0;
            for (let k = 0; k < 15; k++) {
                const dx = qx[k]! - x, dy = qy[k]! - y, q = dx * dx + dy * dy;
                if (q < best) {
                    best = q;
                    b = k;
                }
            }
            const id = ids[b]!, bx = qx[b]! - x, by = qy[b]! - y;
            let d = Infinity;
            for (let i = 0; i < 15; i++) {
                if (i === b) continue;
                const ox = qx[i]! - x, oy = qy[i]! - y, dx = ox - bx, dy = oy - by, e = (ox * ox + oy * oy - best) / (2 * Math.sqrt(dx * dx + dy * dy));
                if (e < d) d = e;
            }
            c.id = id;
            c.u = sx / 2 - bx;
            c.v = size / 2 - by;
            c.w = sx;
            c.h = size;
            c.d = d;
        },
    };
}

/** a piece's own random numbers */
export const pieceTone = (id: number, seed: number): number => (hash(id, seed, 1) + hash(id, seed, 2) - 1);

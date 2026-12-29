// Stone, ceramics and concrete: the surface of one piece, and pieces laid with joints (tiles, slabs, bricks, setts).
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {basket, blocks, cell, courses, diagonal, herringbone, hexagons, octagons, pattern, planks, polygons, rows, type Cell, type Layout} from './layouts.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, covered, luma, mix, rgb, Sheet, smooth, type Pixel, type RGB} from './sheet.ts';
import {board, ringWidth, timber} from './timber.ts';

/**
 * Colours the pixel at (x, y) metres in a piece; a, b are the piece's own shifts into the noise. Sets p.h to a small unevenness around 0
 * (−1…1) and may change p.q. All noise periods divide 2.4 m, so a surface without joints repeats there.
 */
export type Surface = (x: number, y: number, a: number, b: number, p: Pixel, c?: Cell) => void;

const put = (p: Pixel, c: RGB, k: number): void => {
    p.r = c[0] * k; p.g = c[1] * k; p.b = c[2] * k;
};
/** a line where the noise passes zero: 1 on it, 0 further than `w` away */
const vein = (n: number, w: number): number => {
    const v = 1 - Math.abs(n) / w;
    return v > 0 ? v * v : 0;
};

export const surfaces = {
    /** even body with a breath of cloud: porcelain, painted concrete stone */
    porcelain: (c: RGB, k = 1): Surface => (x, y, a, b, p) => {
        const n = at(clouds(), x / 1.2 + a, y / 1.2 + b) * 0.028 + at(fine(), x / 0.6 + b, y / 0.6 + a) * 0.02 + pick(grit(), x / 0.4 + a, y / 0.4) * 0.012;
        put(p, c, 1 + n * k);
        p.h = n * 2;
    },
    glaze: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        const n = at(swell(), x / 0.4 + a, y / 0.4 + b);
        put(p, c, 1 + n * (0.012 + 0.05 * lively));
        // a hand-made glaze is not flat: it is the light on it that shows
        p.h = n * (0.15 + 1.2 * lively);
        p.q += n * 0.03 * lively;
    },
    concrete: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        const big = at(clouds(), x / 2.4 + a, y / 2.4 + b), mid = at(clouds(), x / 0.8 + b, y / 0.8 + a), small = at(fine(), x / 0.4 + a, y / 0.4 + b);
        const n = (big * 0.075 + mid * 0.045) * (0.3 + lively * 1.1) + small * 0.018 + pick(grit(), x / 0.6 + a, y / 0.6 + b) * 0.012;
        const pore = pick(grit(), x / 1.2 + 0.37, y / 1.2 + 0.11) > 0.994 ? 0.12 : 0;
        put(p, c, 1 + n - pore);
        p.h = small * 0.35 - pore * 4;
        p.q += n * 0.5;
    },
    /** warped veins on a clouded ground; `dark` marbles get light veins */
    marble: (c: RGB, k: number): Surface => {
        const dark = luma(c) < 0.45, line: RGB = dark ? mix(c, [226, 220, 208], 0.75) : mix(c, [104, 104, 110], 0.62), cloud = dark ? mix(c, [120, 112, 104], 0.18) : mix(c, [150, 151, 156], 0.4);
        return (x, y, a, b, p) => {
            const wx = at(swell(), x / 2.4 + a, y / 2.4 + b), wy = at(clouds(), x / 1.2 + b + 0.37, y / 1.2 + a + 0.71);
            // the veins run in one direction, slanted, and are drawn out along it; a warp of several sizes frays them
            const s = (x + y) / 2.4 + a, t = (x - y) / 2.4 + b, bend = wx * 0.1 + wy * 0.014;
            const big = at(swell(), s + bend, t + bend * 0.5), wide = at(swell(), s * 2 + bend * 1.6 + 0.3, t + bend + 0.1), thin = at(swell(), s * 3 - bend * 2.2, t + bend * 1.8);
            const strength = smooth(-0.5, 0.5, at(swell(), x / 1.2 + b, y / 1.2 + a));
            const v = vein(big, 0.05) * 0.5 + vein(wide, 0.07) * 0.8 * strength + vein(wide - 0.4, 0.05) * 0.3 + vein(thin, 0.05) * 0.22 * (1 - strength);
            const fog = clamp01(0.5 * vein(wide, 0.6) * strength + 0.12 + wx * 0.3) * 0.5, m = Math.min(1, v * k);
            for (const i of [0, 1, 2] as const) {
                const g = c[i] + (cloud[i] - c[i]) * fog, o = g + (line[i] - g) * m;
                if (i === 0) p.r = o; else if (i === 1) p.g = o; else p.b = o;
            }
            p.h = 0;
        };
    },
    granite: (c: RGB, grain: number): Surface => {
        const dark = luma(c) < 0.3;
        return (x, y, a, b, p) => {
            const f = Math.max(1, Math.round(0.0094 * 2.4 / grain) ) / 2.4;
            const n = at(grit(), x * f + a, y * f + b), m = at(grit(), x * f * 2 + b, y * f * 2 + a), big = at(clouds(), x / 1.2 + a, y / 1.2 + b);
            let k = 1 + n * 0.14 + m * 0.1 + big * 0.025;
            if (n + m * 0.6 < -0.75) k *= dark ? 0.7 : 0.5;
            if (n - m * 0.5 > 0.85) k *= dark ? 1.9 : 1.22;
            put(p, c, k);
            p.r *= 1 + m * 0.03; p.b *= 1 - m * 0.03;
            p.h = n * 0.3;
        };
    },
    sandstone: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        // layers of the sediment, bent a little
        const w = at(swell(), x / 1.2 + a, y / 1.2 + b), band = at(clouds(), x / 2.4 + a + w * 0.05, y / 0.4 + b + w * 0.25), g = pick(grit(), x / 0.5 + a, y / 0.5 + b), r = at(fine(), x / 0.8 + b, y / 0.8 + a);
        put(p, c, 1 + band * 0.07 * (0.4 + lively) + g * 0.045 + r * 0.03);
        p.g *= 1 - band * 0.015;
        p.b *= 1 - band * 0.02;
        p.h = r * 0.8 + g * 0.2;
    },
    slate: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        // it splits in thin plates: flat steps with sharp rims
        const n = at(clouds(), x / 0.8 + a, y / 0.8 + b) * 2.4, f = n - Math.floor(n), s = at(fine(), x / 0.8 + b, y / 0.3 + a);
        const rim = f > 0.9 ? 1 : 0;
        put(p, c, 1 + (Math.floor(n) * 0.018 + s * 0.05) * (0.5 + lively) + rim * 0.06);
        const rust = Math.max(0, at(clouds(), x / 1.2 + b, y / 1.2 + a) - 0.5) * 0.2 * lively;
        p.r *= 1 + rust; p.b *= 1 - rust * 0.5;
        p.h = Math.floor(n) * 0.35 + f * 0.15 + s * 0.25;
        p.q += rim * -0.08;
    },
    travertine: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        const w = at(swell(), x / 2.4 + a, y / 1.2 + b), band = at(clouds(), x / 2.4 + a, y / 0.3 + b + w * 0.12), hole = at(clouds(), x / 0.8 + b, y / 0.1 + a + w * 0.36);
        const h = hole > 0.95 + band * 0.25 ? Math.min(1, (hole - 0.95 - band * 0.25) * 5) : 0;
        put(p, c, 1 + band * 0.06 * (0.5 + lively) - h * 0.2);
        p.b *= 1 - band * 0.02;
        p.h = -h * 2;
        p.q += h * 0.2;
    },
    /** cast concrete stone: grains of the facing layer */
    cast: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        const g = pick(grit(), x / 0.9 + a, y / 0.9 + b), n = at(fine(), x / 0.6 + a, y / 0.6 + b), m = at(clouds(), x / 1.2 + b, y / 1.2 + a);
        put(p, c, 1 + g * 0.075 + n * 0.04 + m * 0.05 * (0.4 + lively));
        p.h = g * 0.5 + n * 0.5;
    },
    clay: (c: RGB, lively: number): Surface => (x, y, a, b, p) => {
        const n = at(clouds(), x / 0.4 + a, y / 0.4 + b), g = pick(grit(), x / 0.7 + b, y / 0.7 + a), f = at(fine(), x / 0.4 + b, y / 0.4 + a);
        put(p, c, 1 + n * 0.055 * (0.5 + lively) + g * 0.03 + f * 0.035);
        p.b *= 1 - n * 0.04;
        p.h = f * 0.7 + n * 0.5;
    },
};
type Kind = keyof typeof surfaces;
export const surface = (kind: Kind, color: string, lively: number): Surface => {
    const c = rgb(color);
    switch (kind) {
        case 'marble': return surfaces.marble(c, 0.55 + lively);
        case 'granite': return surfaces.granite(c, 0.004);
        default: return surfaces[kind](c, lively);
    }
};

/** A surface without joints. */
export function slab(f: Surface, ppm: number, o: {metres?: number; roughness: number; flat?: number; grain?: number} = {roughness: 0.5}): Raster {
    const m = o.metres ?? 2.4, s = new Sheet(m, m, ppm);
    return s.each((x, y, p) => {
        p.q = o.roughness;
        f(x, y, 0, 0, p);
        p.h = clamp01(0.5 + p.h * (o.grain ?? 0.4) * 0.5);
        p.q = clamp01(p.q);
    }).raster();
}

export interface PiecesOptions {
    ppm: number;
    joint: number;
    jointColor: RGB;
    roughness: number;
    /** differences between the pieces, 0…1 */
    lively: number;
    /** how far the edge is rounded off, metres */
    round?: number;
    /** unevenness of the surface as a share of the relief */
    grain?: number;
    /** height of the joint, share of the relief */
    bottom?: number;
    /** how crooked the edges are, metres */
    crooked?: number;
    /** the piece is domed (setts, handmade tiles), share of the relief */
    dome?: number;
    /** pieces lie a little higher or lower or askew, share of the relief */
    uneven?: number;
    fill?: string;
    /** more per pixel, after the surface */
    extra?: (c: Cell, p: Pixel) => void;
}
const GRASS: RGB = [96, 118, 62], SAND: RGB = [176, 160, 132];
/** Pieces of a surface with joints between them. */
export function pieces(l: Layout, f: Surface, o: PiecesOptions): Raster {
    const s = new Sheet(l.mx, l.my, o.ppm, l), c = cell(), px = (s.px + s.py) / 2, half = o.joint / 2, round = Math.max(o.round ?? 0.002, 1e-4), grain = o.grain ?? 0.15, bottom = o.bottom ?? 0.1, uneven = o.uneven ?? 0.05, dome = o.dome ?? 0;
    const grass = o.fill === 'grass', fill: RGB = grass ? GRASS : o.fill === 'sand' ? mix(SAND, o.jointColor, 0.7).map(v => v * 0.86) as RGB : o.jointColor, crooked = o.crooked ?? 0;
    // one repeat of the crookedness has to fit the sheet
    const kx = Math.max(1, Math.round(l.mx / 0.35)) / l.mx, ky = Math.max(1, Math.round(l.my / 0.35)) / l.my;
    // what is the same all over a piece
    let last = -1, a = 0, b = 0, tone = 1, warm = 0, lift = 0, tiltU = 0, tiltV = 0;
    return s.each((x, y, p) => {
        l.find(x, y, c);
        // the edge only ever draws back from the joint; were it to cross the middle, a line of stone would run along the joint
        const d = crooked ? c.d - crooked * clamp01(0.5 + 0.6 * at(clouds(), x * kx, y * ky)) : c.d, id = c.id;
        const on = 1 - covered(d, o.joint, px);
        const g = pick(grit(), x * 1.7, y * 1.7);
        let jr = fill[0], jg = fill[1], jb = fill[2], jh = bottom;
        if (o.fill === 'grass' || o.fill === 'sand') {
            const k = 1 + g * (grass ? 0.28 : 0.12);
            jr *= k; jg *= k; jb *= k;
            jh += g * (grass ? 0.12 : 0.05) + (grass ? 0.18 : 0);
        } else {
            const k = 1 + g * 0.03;
            jr *= k; jg *= k; jb *= k;
        }
        if (on > 0) {
            if (id !== last) {
                last = id;
                a = hash(id, 1);
                b = hash(id, 2);
                tone = 1 + (hash2(id, 3) * 0.6 + hash2(id, 4) * 0.4) * 0.2 * o.lively;
                warm = hash2(id, 5) * 0.016 * o.lively;
                lift = hash2(id, 6) * 0.5;
                tiltU = hash2(id, 7);
                tiltV = hash2(id, 8);
            }
            p.q = o.roughness;
            // in the piece's own measure, so it runs on over the edge of the sheet and turns with the piece
            f(c.u, c.v, a, b, p, c);
            const e = smooth(0, round, d - half), tilt = uneven ? (lift + tiltU * (c.u / c.w - 0.5) + tiltV * (c.v / c.h - 0.5)) * uneven : 0;
            const u = (c.u / c.w - 0.5) * 2, v = (c.v / c.h - 0.5) * 2, bulge = dome ? dome * (1 - 0.5 * (u * u + v * v)) : 0;
            const top = clamp01(1 - uneven * 0.6 - grain * 0.35 - dome * 0.1 + tilt + p.h * grain * 0.5 + bulge * 0.5 - dome * 0.5);
            p.r *= tone * (1 + warm); p.g *= tone; p.b *= tone * (1 - warm * 1.4);
            o.extra?.(c, p);
            const h = bottom + (top - bottom) * e, shade = 0.86 + 0.14 * e;
            p.r = jr + (p.r * shade - jr) * on; p.g = jg + (p.g * shade - jg) * on; p.b = jb + (p.b * shade - jb) * on;
            p.h = jh + (h - jh) * on;
            p.q = clamp01(0.92 + (p.q - 0.92) * on);
        } else {
            p.r = jr; p.g = jg; p.b = jb; p.h = jh; p.q = 0.95;
        }
    }).raster();
}

/** The layout of tiles, slabs and mosaics from their parameters. */
export function tileLayout(p: Params, target = 2.4): Layout {
    const w = Number(p.width), h = Number(p.height ?? p.width), big = Math.max(w, h), t = Math.max(big < 0.06 ? 0.6 : big < 0.12 ? 1.2 : target, big * 2);
    switch (p.format) {
        case 'hexagon': return hexagons(w, false, t);
        case 'penny': return hexagons(w, true, t);
        case 'octagon': return octagons(w, t);
        case 'herringbone': return herringbone(Math.min(w, h), Math.max(big, Math.min(w, h) * 2), {target: t});
        case 'basket': return basket(Math.min(w, h), Math.max(big, Math.min(w, h) * 2), t);
        default:
    }
    switch (p.bond) {
        case 'half': return rows(w, h, {shift: 0.5, target: t});
        case 'third': return rows(w, h, {shift: 1 / 3, target: Math.max(t, h * 3)});
        case 'wild': return planks(h, w, {mx: Math.max(t, w * 3), my: t, spread: 0});
        case 'diagonal': return diagonal(w, t);
        case 'roman': return blocks(0.2, 6, 6, ROMAN, Math.max(2.4, target));
        default: return rows(w, h, {target: t});
    }
}
/** The "French pattern": slabs of 60 × 40, 40 × 40, 40 × 20 and 20 × 20 cm in a block of 1.2 × 1.2 m. */
const ROMAN = [
    [0, 0, 2, 3], [2, 0, 2, 2], [4, 0, 2, 1], [4, 1, 2, 2], [2, 2, 1, 1], [3, 2, 1, 2], [0, 3, 2, 2], [2, 3, 1, 1],
    [4, 3, 2, 3], [2, 4, 2, 2], [0, 5, 2, 1],
] as const;

const finePpm = (p: Params, ppm: number): number => {
    const big = Math.max(Number(p.width), Number(p.height ?? 0));
    return big < 0.06 ? ppm * 3.4 : big < 0.12 ? ppm * 1.8 : big < 0.25 ? ppm * 1.3 : ppm;
};
export const tilesOf = (kind: Kind, roughness: number, o: Partial<PiecesOptions> = {}) => (p: Params, color: string, ppm: number): Raster =>
    pieces(tileLayout(p), surface(kind, color, Number(p.variation)), {
        ppm: finePpm(p, ppm), joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), roughness, lively: Number(p.variation), round: 0.0025, uneven: 0.02, grain: 0.1, ...o,
    });

/** Glazed tiles: rounded rims, for lively ones waves and differences in the glaze. */
export const ceramic = (p: Params, color: string, ppm: number): Raster => tilesOf('glaze', 0.14, {
    round: Math.min(0.005, Math.min(Number(p.width), Number(p.height)) * 0.12), uneven: 0.04 + 0.22 * Number(p.variation), grain: 0.05 + 0.2 * Number(p.variation) ** 2,
})(p, color, ppm);

export const woodTiles = (p: Params, color: string, ppm: number): Raster => {
    const t = timber('oak', color), l = tileLayout(p), ring = Math.max(0.006, 2.4 / ppm), lively = Number(p.variation);
    return pieces(l, (_x, _y, _a, _b, q, c) => {
        if (!c) return;
        const along = c.w >= c.h;
        board(t, c.id, along ? c.u : c.v, along ? c.v - c.h / 2 : c.u - c.w / 2, ring, lively * 0.7, q);
    }, {ppm: ppm * 1.2, joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), roughness: 0.55, lively: lively * 0.4, round: 0.0015, grain: 0.1});
};

/** Terrazzo: chips of stone, ground flat. */
export const terrazzo = (p: Params, color: string, ppm: number): Raster => {
    const base = rgb(color), chip = Number(p.chip), l = tileLayout(p), c = cell(), s = new Sheet(l.mx, l.my, ppm * 1.5, l), joint = rgb(String(p.jointColor)), half = Number(p.joint) / 2;
    const mixes: Record<string, RGB[]> = {
        natural: [[236, 232, 224], [203, 190, 170], [150, 138, 124], [118, 112, 106], [176, 158, 134], [88, 82, 78]], mono: [[242, 241, 238], [40, 40, 42], [130, 130, 131]],
        colourful: [[196, 120, 92], [98, 126, 112], [222, 184, 112], [92, 108, 134], [238, 234, 226], [70, 66, 66]],
    };
    const set = mixes[String(p.mix)] ?? mixes.natural!;
    s.each((x, y, q) => {
        const k = 1 + pick(grit(), x * 1.6, y * 1.6) * 0.025;
        q.r = base[0] * k; q.g = base[1] * k; q.b = base[2] * k; q.h = 0.5; q.q = 0.3;
    });
    // sizes as they come out of a crusher: many small ones, few big ones
    const area = l.mx * l.my, n = Math.min(30000, Math.round((area / (chip * chip)) * 0.95));
    for (let i = 0; i < n; i++) {
        const r = chip * (0.14 + 0.5 * hash(i, 11) ** 2.4), o = set[Math.floor(hash(i, 12) * set.length)]!, corners = 4 + Math.floor(hash(i, 13) * 3), turn = hash(i, 14) * 6.3, k = 0.93 + 0.14 * hash(i, 15), flat = 0.6 + 0.4 * hash(i, 16);
        s.stamp(hash(i, 17) * l.mx, hash(i, 18) * l.my, r * 1.25, r * 1.25 * flat, turn, (u, v, q) => {
            const w = Math.atan2(v, u) + hash2(i, 19), seg = (Math.PI * 2) / corners, m = w - Math.round(w / seg) * seg, edge = 0.78 / Math.cos(m), d = Math.sqrt(u * u + v * v), on = clamp01((edge - d) * r * 1.25 / s.px + 0.5);
            if (on <= 0) return false;
            q.r += (o[0] * k - q.r) * on; q.g += (o[1] * k - q.g) * on; q.b += (o[2] * k - q.b) * on; q.q = 0.26;
            return true;
        });
    }
    return s.each((x, y, q) => {
        l.find(x, y, c);
        const on = Number(p.joint) > 0 ? 1 - covered(c.d, half * 2, s.px) : 1, tone = 1 + hash2(c.id, 3) * 0.1 * Number(p.variation);
        q.r = joint[0] + (q.r * tone - joint[0]) * on; q.g = joint[1] + (q.g * tone - joint[1]) * on; q.b = joint[2] + (q.b * tone - joint[2]) * on;
        q.h = 0.2 + 0.6 * on; q.q = 0.9 + (q.q - 0.9) * on;
    }).raster();
};

/** Ornaments of cement tiles: how much of the second colour is at (u, v), each −1…1 from the middle of the tile; `e`: softness. */
const ornaments: ((u: number, v: number, e: number) => number)[] = [
    // star with eight points and corner quarters
    (u, v, e) => {
        const a = Math.abs(u), b = Math.abs(v), sq = Math.max(a, b), di = (a + b) / Math.SQRT2, star = Math.min(sq, di), core = Math.hypot(u, v), corner = Math.hypot(1 - a, 1 - b);
        return Math.max(edge(0.62 - star, e) - edge(0.3 - core, e) + edge(0.16 - core, e), edge(0.34 - corner, e) - edge(0.2 - corner, e));
    },
    // quatrefoil in a frame of arcs
    (u, v, e) => {
        const a = Math.abs(u), b = Math.abs(v), leaf = Math.min(Math.hypot(a - 0.36, b), Math.hypot(a, b - 0.36)), corner = Math.hypot(1 - a, 1 - b);
        return Math.max(edge(0.4 - leaf, e) - edge(0.24 - leaf, e), edge(0.58 - corner, e) - edge(0.46 - corner, e), edge(0.16 - Math.hypot(u, v), e));
    },
    // overlapping circles
    (u, v, e) => {
        const a = Math.abs(u), b = Math.abs(v), d = Math.hypot(1 - a, 1 - b), f = Math.hypot(1 - a, 1 + b), g = Math.hypot(1 + a, 1 - b), in3 = Math.min(1.41 - d, 1.41 - Math.min(f, g));
        return Math.max(edge(in3 - 0.02, e) * edge(Math.abs(a - b) + 0.1 - 0.02, e) * (Math.min(f, g) < 1.41 ? 1 : 0), edge(0.1 - Math.hypot(u, v), e));
    },
    (u, v, e) => edge(u + v, e),
    // petals towards the corners, a ring in the middle
    (u, v, e) => {
        const a = Math.abs(u), b = Math.abs(v), s = (a + b) / Math.SQRT2, t = (a - b) / Math.SQRT2, petal = 0.21 * Math.sin(clamp01((s - 0.12) / 1.05) * Math.PI) - Math.abs(t), side = 0.13 * Math.sin(clamp01((Math.max(a, b) - 0.3) / 0.7) * Math.PI) - Math.min(a, b);
        return Math.max(edge(petal, e), edge(side, e) * 0.55);
    },
];
const edge = (d: number, e: number): number => clamp01(d / e + 0.5);
export const cement = (p: Params, color: string, ppm: number): Raster => {
    const w = Number(p.width), base = rgb(color), second = rgb(String(p.second)), l = rows(w, w, {target: Math.max(1.6, w * 6)}), at0 = ['star', 'quatrefoil', 'circles', 'cube', 'petals'].indexOf(String(p.motif)), fresh = surfaces.porcelain(base, 1.6);
    const q2 = mix(second, base, 0.35), e = (2 * 1.4 * 2.4) / Math.min(1024, l.mx * ppm * 1.8) / w * (l.mx / 2.4);
    return pieces(l, fresh, {
        ppm: ppm * 1.8, joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), roughness: 0.7, lively: Number(p.variation) * 0.6, round: 0.001, grain: 0.1,
        extra: (c, q) => {
            const u = (c.u / w) * 2 - 1, v = (c.v / w) * 2 - 1, kind = at0 < 0 ? Math.floor(hash(c.id, 41) * ornaments.length) : at0;
            const col = at0 < 0 && hash(c.id, 42) > 0.6 ? q2 : second, k = ornaments[kind]!(u, v, e) * 0.94, swap = at0 < 0 && hash(c.id, 43) > 0.7 ? 1 - k : k;
            const f = 1 + pick(grit(), c.u * 4, c.v * 4) * 0.03;
            q.r += (col[0] * f - q.r) * swap; q.g += (col[1] * f - q.g) * swap; q.b += (col[2] * f - q.b) * swap;
        },
    });
};

export const slabStone = (kind: Kind, roughness: number) => (p: Params, color: string, ppm: number): Raster =>
    slab(kind === 'granite' ? surfaces.granite(rgb(color), Number(p.grain ?? 0.004)) : surface(kind, color, Number(p.variation ?? 0.5)), ppm * (kind === 'granite' ? 1.7 : 1.2), {roughness, metres: kind === 'granite' ? 1.2 : 2.4});

// ——— walls ———

const FORMATS: Record<string, [number, number]> = {df: [0.24, 0.052], nf: [0.24, 0.071], '2df': [0.24, 0.113], long: [0.49, 0.04]};
export const bricks = (kind: 'clay' | 'clinker') => (p: Params, color: string, ppm: number): Raster => {
    const [lw, lh] = FORMATS[String(p.format)] ?? FORMATS.nf!, joint = Number(p.joint), w = lw + joint, h = lh + joint, header = w / 2, lively = Number(p.variation);
    const clinker = kind === 'clinker';
    const lay = ((): Layout => {
        switch (p.bond) {
            case 'third': return rows(w, h, {shift: 1 / 3});
            case 'wild': return planks(h, w * 0.8, {mx: Math.round(2.4 / w) * w, my: 2.4, spread: 0.3});
            case 'stack': return rows(w, h);
            case 'block': return pattern(w, h, [[0], [0.25, 0.75]]);
            // stretcher and header in turn; the header stands over the middle of the stretcher
            case 'flemish': return pattern(w + header, h, [[0, 2 / 3], [0.5, 0.5 + 2 / 3 - 1].toSorted((a, b) => a - b)]);
            default: return rows(w, h, {shift: 0.5});
        }
    })();
    return pieces(lay, surface('clay', color, lively), {
        ppm: ppm * 1.4, joint, jointColor: rgb(String(p.jointColor)), roughness: clinker ? 0.62 : 0.93, lively: lively * 1.3, round: clinker ? 0.004 : 0.007, crooked: clinker ? 0.0015 : 0.004,
        grain: clinker ? 0.18 : 0.35, uneven: 0.16, bottom: 0.22,
        // fired at the edge of the kiln: some bricks are much darker, bluish for clinker
        extra: (c, q) => {
            const f = hash(c.id, 51), k = f > 1 - 0.22 * lively ? 0.34 * lively : 0;
            if (!k) return;
            const e = k * (0.75 + 0.25 * Math.sin((c.u / c.w) * Math.PI));
            q.r *= 1 - e * (clinker ? 1.15 : 0.95); q.g *= 1 - e * 0.85; q.b *= 1 - e * (clinker ? 0.45 : 0.8);
        },
    });
};

export const stoneWall = (p: Params, color: string, ppm: number): Raster => {
    const size = Number(p.size), lively = Number(p.variation), style = String(p.style), slips = style === 'slips', c = rgb(color);
    const lay = style === 'rubble' ? polygons(size, {stretch: 1.35, jitter: 0.85, target: Math.max(2.4, size * 7)}) : courses(size, {ratio: slips ? 5 : 1.9, mx: 2.4, my: Math.max(2.4, size * 8), spread: slips ? 0.25 : 0.35});
    return pieces(lay, luma(c) < 0.4 ? surfaces.slate(c, lively) : surfaces.sandstone(c, lively), {
        ppm: ppm * 1.2, joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), roughness: 0.92, lively: lively * 1.4, round: slips ? 0.004 : 0.022, crooked: slips ? 0.003 : 0.013, grain: slips ? 0.25 : 0.3, uneven: slips ? 0.75 : 0.35, bottom: 0.05, fill: 'mortar',
    });
};

export const exposedConcrete = (p: Params, color: string, ppm: number): Raster => {
    const lively = Number(p.variation), w = Number(p.width), h = Number(p.height), f = surface('concrete', color, lively);
    if (p.formwork === 'boards') {
        const lay = planks(w, 2.4, {mx: 4.8, my: 2.4, spread: 0.2}), s = new Sheet(lay.mx, lay.my, ppm, {ax: 0.7}), c = cell(), t = {...timber('spruce', color), late: rgb(color).map(v => v * 0.8) as RGB, spread: 0.35, knots: 0.35}, ring = ringWidth(s);
        const own: Pixel = {r: 0, g: 0, b: 0, h: 0, q: 0};
        // the print of the boards: their grain and their edges stand in the concrete
        return s.each((x, y, q) => {
            lay.find(x, y, c);
            q.q = 0.85;
            f(x, y, 0, 0, q);
            board(t, c.id, c.u, c.v - c.h / 2, ring, lively, own);
            const e = 1 - smooth(0, 0.004 + s.py, c.d), k = 0.55, lift = hash2(c.id, 6);
            q.r += (own.r - q.r) * k; q.g += (own.g - q.g) * k; q.b += (own.b - q.b) * k;
            const d = 1 - e * 0.22;
            q.r *= d; q.g *= d; q.b *= d;
            q.h = clamp01(0.5 + lift * 0.2 + own.h * 0.16 + e * 0.22);
        }).raster();
    }
    const lay = rows(w, h, {target: Math.max(2.4, Math.max(w, h) * 2)});
    return pieces(lay, f, {
        ppm, joint: 0.004, jointColor: rgb(color).map(v => v * 0.55) as RGB, roughness: 0.82, lively: lively * 0.6, round: 0.003, grain: 0.1, uneven: 0.03, bottom: 0.45,
        extra: (c, q) => {
            // the holes of the formwork ties, on a quarter of the panel
            const u = Math.min(c.u, c.w - c.u) - Math.min(0.31, c.w / 4), v = Math.min(c.v, c.h - c.v) - Math.min(0.31, c.h / 4), d = Math.hypot(u, v), hole = 1 - smooth(0.011, 0.0155, d);
            if (hole <= 0) return;
            const k = 1 - hole * 0.55;
            q.r *= k; q.g *= k; q.b *= k;
        },
    });
};

export const facadePanels = (p: Params, color: string, ppm: number): Raster => pieces(
    rows(Number(p.width), Number(p.height), {target: Math.max(2.4, Number(p.width) * 2)}), surfaces.porcelain(rgb(color), 1.4),
    {ppm, joint: Number(p.joint), jointColor: [28, 28, 29], roughness: 0.75, lively: Number(p.variation), round: 0.001, grain: 0.04, uneven: 0.04, bottom: 0},
);

// ——— paving ———

const SLABS: Record<string, Kind> = {concrete: 'cast', granite: 'granite', sandstone: 'sandstone', slate: 'slate', travertine: 'travertine'};
export const slabs = (p: Params, color: string, ppm: number): Raster => {
    const stone = String(p.stone), natural = stone === 'sandstone' || stone === 'slate';
    return pieces(tileLayout(p), surface(SLABS[stone] ?? 'cast', color, Number(p.variation)), {
        ppm: ppm * 1.1, joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), fill: String(p.fill), roughness: 0.86, lively: Number(p.variation), round: natural ? 0.006 : 0.004, crooked: natural ? 0.004 : 0, grain: natural ? 0.45 : 0.22, uneven: 0.12, bottom: 0.15,
    });
};
export const flagstones = (p: Params, color: string, ppm: number): Raster => {
    const size = Number(p.size), c = rgb(color), lively = Number(p.variation);
    return pieces(polygons(size, {jitter: 0.95, stretch: 1.12, target: Math.max(2.8, size * 6)}), luma(c) < 0.42 ? surfaces.slate(c, lively) : surfaces.sandstone(c, lively), {
        ppm: ppm * 1.1, joint: Number(p.joint), jointColor: rgb(String(p.jointColor)), fill: String(p.fill), roughness: 0.88, lively: lively * 1.2, round: 0.008, crooked: 0.007, grain: 0.35, uneven: 0.2, bottom: 0.1,
    });
};
/** Setts in arcs: columns of arches, each course a bow of stones. */
function arcs(size: number): Layout {
    const n = 10, chord = n * size * 0.92, R = chord / Math.SQRT2, mx = Math.max(2, Math.round(2.6 / chord)) * chord, ny = Math.max(8, Math.round(2.4 / size)), my = ny * size, half = Math.PI / 4;
    return {
        mx, my,
        find(x, y, c) {
            const col = Math.floor(x / chord), a = x - (col + 0.5) * chord, bow = Math.sqrt(Math.max(0, R * R - a * a)), s = (y - R + bow) / size, k = Math.floor(s), w = Math.asin(Math.max(-1, Math.min(1, a / R)));
            // stones across the bow; every other course is shifted by half a stone
            const m = n + 1, g = ((w + half) / (2 * half)) * m + (k & 1 ? 0.5 : 0), i = Math.floor(g), ww = (2 * half * R) / m;
            c.id = (((k % ny) + ny) % ny) * 4096 + col * 64 + i;
            c.u = (g - i) * ww;
            c.v = (s - k) * size * (bow / R);
            c.w = ww;
            c.h = size * (bow / R);
            c.d = Math.min(c.u, ww - c.u, c.v, c.h - c.v, a + chord / 2, chord / 2 - a);
        },
    };
}
export const cobbles = (p: Params, color: string, ppm: number): Raster => {
    const size = Number(p.size), lively = Number(p.variation), wild = p.pattern === 'wild';
    const lay = p.pattern === 'arcs' ? arcs(size) : wild ? polygons(size, {jitter: 0.6, stretch: 1.15, target: Math.max(2, size * 12)}) : planks(size, size * 1.15, {mx: Math.max(2, size * 14), my: Math.max(2, size * 14), spread: 0.22});
    return pieces(lay, surfaces.granite(rgb(color), 0.006), {
        ppm: ppm * 1.4, joint: size * 0.12, jointColor: luma(rgb(color)) < 0.4 ? [84, 81, 77] : [112, 107, 98], fill: String(p.fill), roughness: 0.84, lively: lively * 1.4, round: size * (wild ? 0.3 : 0.17), crooked: size * 0.06, grain: 0.14, uneven: 0.2, dome: wild ? 0.6 : 0.35, bottom: 0.05,
    });
};
export const clinkerPaving = (p: Params, color: string, ppm: number): Raster => {
    const joint = Number(p.joint), w = 0.1 + joint, l = 0.2 + 2 * joint, lively = Number(p.variation);
    const lay = p.pattern === 'half' ? rows(l, w, {shift: 0.5, target: 2}) : p.pattern === 'basket' ? basket(w, l, 2) : herringbone(w, l, {target: 2});
    return pieces(lay, surface('clay', color, lively), {
        ppm: ppm * 1.4, joint, jointColor: [130, 118, 100], fill: String(p.fill), roughness: 0.84, lively: lively * 1.4, round: 0.006, crooked: 0.002, grain: 0.3, uneven: 0.2, bottom: 0.05,
    });
};
const MIXED = [
    [0, 0, 3, 2], [3, 0, 2, 2], [5, 0, 1, 2], [6, 0, 2, 2], [8, 0, 3, 2], [11, 0, 1, 2], [0, 2, 2, 2], [2, 2, 3, 2], [5, 2, 3, 2], [8, 2, 2, 2], [10, 2, 2, 2],
    [0, 4, 1, 2], [1, 4, 3, 2], [4, 4, 2, 2], [6, 4, 3, 2], [9, 4, 1, 2], [10, 4, 2, 2],
] as const;
export const pavers = (p: Params, color: string, ppm: number): Raster => {
    const l = Number(p.width), joint = Number(p.joint), lively = Number(p.variation), o: PiecesOptions = {
        ppm: ppm * 1.3, joint, jointColor: [128, 122, 112], fill: String(p.fill), roughness: 0.93, lively, round: 0.007, grain: 0.3, uneven: 0.12, bottom: 0.05,
    }, face = surface('cast', color, lively);
    if (p.pattern === 'grid') return grassGrid(l, face, o);
    if (p.pattern === 'bone') return pieces(bones(l), face, o);
    if (p.pattern === 'mixed') return pieces(blocks(l / 3, 12, 6, MIXED), face, {...o, lively: lively * 1.5});
    return pieces(p.pattern === 'herringbone' ? herringbone(l / 2, l, {target: 2.2}) : rows(l, l / 2, {shift: 0.5, target: 2.2}), face, o);
};
/** Interlocking stones, wider at both ends; rows of them hook into each other. */
function bones(l: number): Layout {
    const h = l * 0.82, base = rows(l, h, {shift: 0.5, target: 2.2}), ny = Math.round(base.my / h), nx = Math.round(base.mx / l), cut = l * 0.085;
    // the horizontal joint is a wave of slanted steps: up over the ends, down in the middle
    const wave = (x: number): number => {
        const t = (((x / l) % 1) + 1) % 1, d = Math.min(t, 1 - t);
        return (smoothstep((d - 0.15) / 0.12) - 0.5) * 2 * cut * 0.5;
    };
    const smoothstep = (v: number): number => clamp01(v);
    return {
        mx: base.mx, my: base.my,
        find(x, y, c) {
            let r = Math.floor(y / h), top = 0, bottom = 0;
            // a joint belongs to the row under it: odd joints are shifted by half a stone
            const line = (k: number): number => k * h + wave(x + (k & 1 ? l / 2 : 0)) * 1;
            if (y < line(r)) r--;
            else if (y >= line(r + 1)) r++;
            top = line(r); bottom = line(r + 1);
            const s = x / l + (r & 1 ? 0.5 : 0) + 0.25, i = Math.floor(s);
            c.id = (((r % ny) + ny) % ny) * nx + (((i % nx) + nx) % nx);
            c.u = (s - i) * l; c.v = y - top; c.w = l; c.h = bottom - top;
            c.d = Math.min(c.u, l - c.u, (y - top) * 0.85, (bottom - y) * 0.85);
        },
    };
}
function grassGrid(l: number, face: Surface, o: PiecesOptions): Raster {
    // stones of 60 × 40 cm with rounded holes full of grass
    const u = Math.max(0.08, l / 2), lay = rows(6 * u, 4 * u, {shift: 0.5, target: Math.max(2.4, 12 * u)});
    return pieces(lay, face, {...o, fill: 'mortar', joint: Math.max(0.004, o.joint), extra: (c, q) => {
        const s = 1.5 * u, i = Math.floor(c.u / s), j = Math.floor((c.v - ((i & 1) ? s / 2 : 0) + s) / s), a = c.u - (i + 0.5) * s, b = c.v - ((i & 1) ? s / 2 : 0) - (j - 0.5) * s;
        const cv = c.v - b, inside = cv - s * 0.36 > 0.02 && cv + s * 0.36 < c.h - 0.02 ? 1 : 0, r = Math.max(Math.abs(a), Math.abs(b)) * 0.55 + (Math.abs(a) + Math.abs(b)) * 0.36;
        const on = inside * (1 - smooth(s * 0.32, s * 0.36, r));
        if (on <= 0) return;
        const g = pick(grit(), c.u * 1.9 + c.id * 0.31, c.v * 1.9), k = 0.8 + g * 0.3;
        q.r += (GRASS[0] * k - q.r) * on; q.g += (GRASS[1] * k - q.g) * on; q.b += (GRASS[2] * k - q.b) * on;
        q.h = q.h * (1 - on);
    }});
}

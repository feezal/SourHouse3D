// Wood. A board is a cut through a trunk: the distance to the heart gives the year rings, which run straight at the sides of
// a board and in arches ("cathedrals") where the cut comes close to the heart. Fibres and pores lie on top.
import {species, type Species} from '../sets/wood.ts';
import type {Params} from '../params.ts';
import type {Raster} from '../types.ts';
import {basket, cell, chevron, herringbone, planks, rows, type Layout} from './layouts.ts';
import {at, clouds, fine, grit, hash, hash2, pick, swell} from './noise.ts';
import {clamp01, covered, luma, rgb, Sheet, smooth, type Pixel, type RGB} from './sheet.ts';

export interface Timber extends Species { base: RGB; late: RGB }

/** The species in the given colour: the grain keeps its share of darkness. */
export function timber(id: unknown, color: string): Timber {
    const s = species[String(id)] ?? species.oak!, own = rgb(s.color), dark = rgb(s.dark), base = rgb(color);
    const late = base.map((c, i) => c * Math.min(1, dark[i]! / Math.max(1, own[i]!))) as RGB;
    // stain and paint cover the drawing of the wood: the further from its own colour, and the lighter, the more
    const lb = luma(base) || 0.01, lo = luma(own), hue = Math.hypot((base[0] - base[2]) / 255 / lb - (own[0] - own[2]) / 255 / lo, ((base[1] - base[0]) / 255 / lb - (own[1] - own[0]) / 255 / lo) * 2);
    const cover = Math.max(clamp01((lb - lo) * 2.2), clamp01(hue - 0.7)) * 0.6;
    return {...s, knots: s.knots * (1 - cover * 1.4), base, late: late.map((c, i) => c + (base[i]! - c) * cover) as RGB};
}

/**
 * The surface of board `id` at u along and v across the grain (metres, v from its middle), into p.r/g/b and p.h (−1…1, relief of
 * the grain). `ring`: the width of a year ring, not finer than the pixels allow.
 */
export function board(t: Timber, id: number, u: number, v: number, ring: number, lively: number, p: Pixel): void {
    const o = id === last.id && t === last.t && lively === last.lively ? last : (last = sawn(t, id, lively)), {a, b, c} = o;
    const warp = at(swell(), u / 2.6 + a * 9, v / 0.7 + b * 9);
    const depth = o.depth + o.slope * u + warp * o.bend, w = v - o.side + warp * 0.012;
    let heart = Math.sqrt(w * w + depth * depth * o.stretch) + at(clouds(), u / 1.7 + b * 7, v / 0.3 + a * 7) * 0.0035;
    let knot = 0;
    for (const [x, y, size] of o.knots) {
        const ku = u - x, kv = v - y, q = (ku * ku * 0.45 + kv * kv) / (size * size);
        if (q > 60) continue;
        heart += 0.02 * Math.exp(-q / 9);
        knot = Math.max(knot, Math.exp(-q * q * 0.6), 0.35 * Math.exp(-q / 5));
    }
    const r = heart / ring, n = Math.floor(r), f = r - n;
    // early wood is light and darkens slowly; the late wood is a line, some years stronger than others
    const line = f < 0.82 ? f * f * f * 1.2 : 0.66 * (1 - (f - 0.82) / 0.18);
    const year = 0.55 + 0.9 * YEARS[(n + o.year) & 1023]!;
    const streak = at(fine(), u / 1.6 + a * 5, v / 0.11 + b * 5), broad = at(clouds(), u / 3.1 + c * 5, v / 0.24 + a * 3);
    let k = t.grain * (line * year * 0.95 - 0.2) + streak * 0.11 + broad * 0.13 * (0.5 + lively);
    if (t.pores > 0) {
        const pore = at(grit(), u / 3.4 + b * 3, v / 0.19 + c * 3);
        if (pore > 0.45) k += (pore - 0.45) * 0.7 * t.pores * (0.45 + line);
    }
    const m = k < -0.35 ? -0.35 : k > 1.1 ? 1.1 : k;
    p.r = (t.base[0] + (t.late[0] - t.base[0]) * m) * o.r;
    p.g = (t.base[1] + (t.late[1] - t.base[1]) * m) * o.g;
    p.b = (t.base[2] + (t.late[2] - t.base[2]) * m) * o.bl;
    if (knot > 0.02) {
        const d = knot * 0.5;
        p.r *= 1 - d * 0.75;
        p.g *= 1 - d * 0.9;
        p.b *= 1 - d;
    }
    p.h = -m;
}
const YEARS = Float32Array.from({length: 1024}, (_, i) => hash(i, 31));
/** What is the same all over one board; pixels of a board come one after the other, so the last one is kept. */
function sawn(t: Timber, id: number, lively: number) {
    const a = hash(id, 1), b = hash(id, 2), c = hash(id, 3);
    // quarter-sawn boards lie far from the heart, flat-sawn ones close to it
    const flat = c < t.figure;
    // each board has its own tone, a little warmer or cooler
    const tone = 1 + (hash2(id, 5) * 0.6 + hash2(id, 6) * 0.4) * t.spread * lively * 0.42, warm = hash2(id, 7) * lively * 0.025;
    const knots: [number, number, number][] = [];
    for (let k = 0; k < 2; k++) if (hash(id, k, 21) < t.knots) knots.push([0.15 + hash(id, k, 22) * 1.9, hash2(id, k, 23) * 0.055, 0.004 + hash(id, k, 24) ** 2 * 0.012]);
    return {
        id, t, lively, a, b, c, knots, side: (a - 0.5) * (flat ? 0.05 : 0.3), depth: (flat ? 0.028 : 0.2) + (b - 0.5) * 0.02, slope: hash2(id, 4) * 0.03,
        bend: flat ? 0.026 : 0.012, stretch: flat ? 1.8 : 1, year: Math.floor(a * 1000), r: tone * (1 + warm), g: tone, bl: tone * (1 - warm * 1.5),
    };
}
let last = sawn({de: '', en: '', color: '', dark: '', grain: 0, figure: 0, pores: 0, knots: 0, spread: 0, base: [0, 0, 0], late: [0, 0, 0]}, -1, 0);
export const ringWidth = (s: Sheet, want = 0.006): number => Math.max(want, s.py * 2.4);

export interface FloorOptions {
    /** the open or bevelled joint between two boards, metres */
    groove: number;
    /** depth of the groove as a share of the relief */
    deep?: number;
    grain?: number;
    roughness: number;
    lively: number;
    ppm: number;
    ax?: number;
    /** cuts into the board across its width: returns a height factor 0…1 (ribbed decking) */
    profile?: (v: number, h: number) => number;
    /** something on top (screws) */
    extra?: (s: Sheet, l: Layout) => void;
    dark?: number;
}
/** Boards laid in some pattern. */
export function boards(l: Layout, t: Timber, o: FloorOptions): Raster {
    const s = new Sheet(l.mx, l.my, o.ppm, {ax: o.ax ?? 1, ny: l.ny ?? 1}), c = cell(), ring = ringWidth(s), px = Math.max(s.px * 0.6, s.py), half = o.groove / 2;
    const strength = Math.min(1, (3.2 * o.groove) / px), grain = o.grain ?? 0.18, dark = o.dark ?? 0.3, deep = o.deep ?? 0.8;
    s.each((x, y, p) => {
        l.find(x, y, c);
        board(t, c.id, c.u, c.v - c.h / 2, ring, o.lively, p);
        const joint = covered(c.d, o.groove, px), edge = smooth(0, half * 2 + px, c.d);
        let h = 0.85 + p.h * grain * 0.5;
        if (o.profile) {
            const f = o.profile(c.v, c.h);
            h *= f;
            const shade = 0.72 + 0.28 * f;
            p.r *= shade; p.g *= shade; p.b *= shade;
        }
        const g = 1 - joint * (1 - dark);
        p.q = clamp01(o.roughness - p.h * 0.1 + (1 - g) * 0.3 + hash2(c.id, 9) * 0.03);
        p.r *= g; p.g *= g; p.b *= g;
        p.h = h * (1 - deep * (1 - edge) * strength);
    });
    o.extra?.(s, l);
    return s.raster();
}

function floorLayout(p: Params): Layout {
    const w = Number(p.width), len = Number(p.length);
    switch (p.pattern) {
        case 'deck': return planks(w, len, {mx: Math.max(2.4, len * 3), my: 2.1, spread: 0.4});
        case 'strip': return planks(w, len, {mx: Math.max(2.4, len * 4), my: 2.1, spread: 0.3});
        case 'english': return rows(len, w, {shift: 0.5, target: Math.max(2, len * 3), targetY: 2.1});
        case 'herringbone': return herringbone(w, len, {target: Math.max(2, len * 2)});
        case 'chevron': return chevron(w, len, Math.max(2, len * 2));
        case 'basket': return basket(w, len, 2.1);
        case 'mosaic': return basket(w, len, 1.3);
        default: return planks(w, len, {mx: Math.min(6, len * 2), my: Math.max(2.1, w * 9), spread: 0.18});
    }
}
export const parquet = (p: Params, color: string, ppm: number): Raster => {
    const mosaic = p.pattern === 'mosaic', slanted = p.pattern === 'herringbone' || p.pattern === 'chevron';
    return boards(floorLayout(p), timber(p.species, color), {
        ppm: mosaic ? ppm * 1.5 : ppm, groove: p.bevel ? 0.003 : 0.0008, deep: p.bevel ? 0.8 : 0.3, roughness: 0.55, lively: Number(p.variation),
        dark: p.bevel ? 0.4 : 0.55, ax: slanted || mosaic || p.pattern === 'basket' ? 1 : 0.75,
    });
};
/** Laminate and vinyl: a print, so quieter, with hardly a joint. */
export const printed = (p: Params, color: string, ppm: number): Raster => boards(
    planks(Number(p.width), Number(p.length), {mx: Number(p.length) * 2, my: 2.1, spread: 0}), timber(p.species, color),
    {ppm, groove: 0.0012, deep: 0.6, roughness: 0.5, lively: Number(p.variation) * 0.8, dark: 0.5, ax: 0.75},
);

export const decking = (p: Params, color: string, ppm: number): Raster => {
    const w = Number(p.width), len = Number(p.length), ribs = Math.max(5, Math.round(w / 0.0125)), ribbed = p.surface === 'ribbed';
    const lay = planks(w, len, {mx: Math.min(6, len * 1.4), my: 2.1, spread: 0.1});
    return boards(lay, timber(p.species, color), {
        ppm: ppm * 1.4, groove: Math.max(0.002, Number(p.joint)), deep: 1, grain: 0.05, roughness: 0.8, lively: Number(p.variation), dark: 0.16, ax: 0.5,
        ...(ribbed ? {profile: (v: number, h: number) => 0.7 + 0.3 * smooth(-0.55, 0.35, Math.cos((v / h) * ribs * Math.PI * 2 + Math.PI))} : {}),
        ...(p.screws ? {extra: (s: Sheet, l: Layout) => {
            const n = Math.round(l.mx / 0.5);
            for (let y = 0; y < l.my - 1e-6; y += w) {
                for (let i = 0; i < n; i++) {
                    for (const side of [0.18, 0.82]) {
                        s.stamp(((i + 0.5) * l.mx) / n, y + side * w, 0.0052, 0.0052, 0, (a, b, q) => {
                            const k = 0.62 + 0.2 * (a * a + b * b);
                            q.r = 128 * k; q.g = 126 * k; q.b = 122 * k; q.h = Math.max(q.h, 0.7); q.q = 0.45;
                            return true;
                        });
                    }
                }
            }
        }} : {}),
    });
};

/** Panelling and cladding: boards with a profile, standing or lying. The sheet itself is turned, so the grain follows. */
export const panelling = (p: Params, color: string, ppm: number): Raster => {
    const w = Number(p.width), standing = p.direction === 'vertical', t = timber(p.species, color), lively = Number(p.variation), style = String(p.style);
    const slats = style === 'slats', gap = slats ? 0.013 : style === 'rhombus' ? 0.008 : 0;
    const pitch = w + gap, batten = style === 'board-batten';
    // panelling runs from the floor to the ceiling in one piece, slats and battens too
    const whole = slats || batten || (standing && style !== 'lap'), lay = planks(pitch, whole ? 5.2 : 2.6, {mx: 5.2, my: slats ? 1.2 : 2, spread: 0.2});
    const s = new Sheet(lay.mx, lay.my, ppm * (slats || pitch < 0.09 ? 1.5 : 1), {ax: slats ? 0.35 : 0.5, ny: lay.ny ?? 1}), c = cell(), ring = ringWidth(s);
    const tmp: Pixel = {r: 0, g: 0, b: 0, h: 0, q: 0};
    s.each((x, y, q) => {
        lay.find(x, y, c);
        const v = c.v, e = Math.min(v, pitch - v), end = whole ? 1 : smooth(0, 0.002 + s.px, c.u) * smooth(0, 0.002 + s.px, c.w - c.u);
        board(t, c.id, c.u, v - pitch / 2, ring, lively, q);
        let h = 0.9, k = 1;
        if (slats) {
            const on = clamp01((e - gap / 2) / s.py + 0.5), f = 0.1 * on + 0.9 * on * smooth(gap / 2, gap / 2 + 0.002, e);
            h = f * 0.95;
            const n = pick(grit(), x * 0.8, y * 3) * 6;
            q.r = (32 + n) * (1 - on) + q.r * on; q.g = (31 + n) * (1 - on) + q.g * on; q.b = (30 + n) * (1 - on) + q.b * on;
        } else if (style === 'rhombus') {
            const on = clamp01((e - gap / 2) / s.py + 0.5);
            h = on * (0.75 + 0.2 * smooth(gap / 2, gap / 2 + 0.006, e) - 0.12 * (v / pitch));
            k = 0.13 + 0.87 * on * (0.94 + 0.06 * end);
        } else if (style === 'lap') {
            // each board lies over the one below: its lower edge stands out and throws a shadow
            const f = v / pitch;
            h = 0.25 + 0.65 * f - 0.3 * smooth(1 - 0.004 / pitch, 1, f);
            k = 0.55 + 0.45 * smooth(0, 0.014, v);
        } else if (batten) {
            // a narrow board over the joint of two wide ones
            const over = 0.045, on = clamp01((over / 2 - e) / s.py + 0.5);
            if (on > 0) {
                board(t, Math.floor((y + pitch / 2) / pitch) % Math.round(lay.my / pitch) + 911, x, e, ring, lively, tmp);
                q.r += (tmp.r - q.r) * on; q.g += (tmp.g - q.g) * on; q.b += (tmp.b - q.b) * on;
            }
            h = 0.25 + 0.65 * on;
            k = on > 0.5 ? 1 : 0.62 + 0.38 * smooth(over / 2, over / 2 + 0.016, e);
        } else {
            const bevel = style === 'tongue' ? 0.0065 : 0.0012;
            h = 0.15 + 0.75 * smooth(0, bevel, e);
            k = (style === 'tongue' ? 0.5 : 0.62) + (style === 'tongue' ? 0.5 : 0.38) * smooth(0, bevel, e + s.py * 0.3);
        }
        if (!whole) {
            h *= 0.3 + 0.7 * end;
            k *= 0.55 + 0.45 * end;
        }
        q.r *= k; q.g *= k; q.b *= k;
        q.q = clamp01(0.72 - q.h * 0.06);
        q.h = clamp01(h);
    });
    return standing ? turned(s.raster()) : s.raster();
};

/** A quarter turn clockwise. */
export function turned(r: Raster): Raster {
    const {width: w, height: h} = r, color = new Uint8ClampedArray(r.color.length);
    const one = (a: Uint8ClampedArray | undefined): Uint8ClampedArray | undefined => a && new Uint8ClampedArray(a.length);
    const z = one(r.height8), q = one(r.roughness8);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = y * w + x, o = x * h + (h - 1 - y);
            for (let k = 0; k < 4; k++) color[o * 4 + k] = r.color[i * 4 + k]!;
            if (z) z[o] = r.height8![i]!;
            if (q) q[o] = r.roughness8![i]!;
        }
    }
    return {width: h, height: w, color, metres: [r.metres[1], r.metres[0]], ...(z ? {height8: z} : {}), ...(q ? {roughness8: q} : {})};
}

/** Wood of furniture: one veneer without joints, or glued staves. */
export const solidWood = (p: Params, color: string, ppm: number): Raster => {
    const t = timber(p.species, color), lively = Number(p.variation);
    if (p.cut === 'staves' || p.cut === 'butcher') {
        const lay = p.cut === 'staves' ? planks(0.045, 1.2, {mx: 2.4, my: 1.08, spread: 0.2}) : planks(0.04, 0.32, {mx: 1.6, my: 0.96, spread: 0.35});
        return boards(lay, t, {ppm: ppm * 1.7, groove: 0.0003, deep: 0.1, roughness: 0.6, lively: lively * 1.1, dark: 0.7});
    }
    // sheets of veneer side by side, each a mirror image of its neighbour, so the drawing runs on over the joint
    const even = {...t, spread: 0, knots: 0}, sheets = 4, w = 0.3, mx = 2.4, s = new Sheet(mx, sheets * w, ppm * 1.7, {ax: 0.8}), ring = ringWidth(s, 0.005);
    s.each((x, y, q) => {
        const i = Math.floor(y / w), v = (i % 2 ? (i + 1) * w - y : y - i * w), n = i >> 1;
        // along the grain the drawing turns back at half the sheet: seamless without a joint
        const near = Math.abs(x - mx / 2);
        board(even, 40 + n, near, v - w / 2, ring, lively, q);
        q.q = clamp01(0.6 - q.h * 0.1);
        q.h = 0.7 + q.h * 0.25;
    });
    return s.raster();
};

export const cork = (p: Params, color: string, ppm: number): Raster => {
    const base = rgb(color), size = Number(p.grain), s = new Sheet(1.2, 1.2, ppm * 1.7);
    s.each((x, y, q) => {
        const n = at(clouds(), x / 0.6, y / 0.6) * 0.02 + pick(grit(), x / 0.6, y / 0.6) * 0.05;
        q.r = base[0] * (0.97 + n); q.g = base[1] * (0.96 + n); q.b = base[2] * (0.95 + n);
        q.h = 0.5; q.q = 0.85;
    });
    const n = Math.min(26000, Math.round((1.44 / (size * size)) * 0.9));
    for (let i = 0; i < n; i++) {
        const a = size * (0.3 + 0.5 * hash(i, 3)), k = hash(i, 4), tone = k > 0.9 ? 0.72 : 0.9 + 0.22 * hash(i, 5);
        s.stamp(hash(i, 1) * 1.2, hash(i, 2) * 1.2, a, a * (0.5 + 0.4 * hash(i, 6)), hash(i, 7) * 3.2, (u, v, q) => {
            const f = 0.55 * (1 - smooth(0.6, 1, u * u + v * v));
            q.r += (base[0] * tone - q.r) * f; q.g += (base[1] * tone * 0.99 - q.g) * f; q.b += (base[2] * tone * 0.97 - q.b) * f;
            q.h = 0.5 + k * 0.4;
            return true;
        });
    }
    return s.raster();
};

export const osb = (_: Params, color: string, ppm: number): Raster => {
    const base = rgb(color), s = new Sheet(1.25, 1.25, ppm * 1.7);
    s.each((_x, _y, q) => {
        q.r = base[0] * 0.75; q.g = base[1] * 0.72; q.b = base[2] * 0.68; q.h = 0; q.q = 0.9;
    });
    for (let i = 0; i < 2600; i++) {
        const l = 0.025 + 0.05 * hash(i, 3), w = 0.004 + 0.011 * hash(i, 4), tone = 0.82 + 0.32 * hash(i, 5), o = hash(i, 8) * 9, lift = i / 2600;
        // strands of the faces lie mostly along the board
        s.stamp(hash(i, 1) * 1.25, hash(i, 2) * 1.25, l * 1.3, w * 1.3, hash2(i, 6) * hash(i, 7) * 1.5, (u, v, q) => {
            const e = Math.max(Math.abs(u), Math.abs(v)) * 1.3;
            if (e > 1) return false;
            const k = tone * (1 + at(fine(), (u * l) / 0.5 + o, (v * w) / 0.05 + o) * 0.1) * (e > 0.9 ? 0.86 : 1);
            q.r = base[0] * k; q.g = base[1] * k * 0.99; q.b = base[2] * k * 0.96;
            q.h = 0.2 + 0.7 * lift; q.q = 0.8;
            return true;
        });
    }
    return s.raster();
};

/** Marbled linoleum. */
export const linoleum = (_: Params, color: string, ppm: number): Raster => {
    const base = rgb(color), s = new Sheet(1.6, 1.6, ppm * 1.3);
    return s.each((x, y, q) => {
        const wx = at(swell(), x / 0.4, y / 0.4) * 0.04, n = at(clouds(), (x + wx) / 0.4, y / 0.2), m = at(fine(), x / 0.8, (y + wx) / 0.4);
        const k = 1 + n * 0.03 + (m > 0.35 ? (m - 0.35) * 0.22 : 0) - (m < -0.4 ? (-0.4 - m) * 0.2 : 0);
        q.r = base[0] * k; q.g = base[1] * k; q.b = base[2] * k; q.h = 0.5; q.q = 0.6;
    }).raster();
};

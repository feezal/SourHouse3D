// Where the plan is on the screen: plan metres ↔ pixels of the view. Pure.
import type {Pt} from '../model/types.ts';
import type {Bounds} from '../geom/vec.ts';

export interface Viewport {
    /** the plan point in the view's top left corner */
    x: number;
    y: number;
    /** pixels per metre */
    scale: number;
}

export const MIN_SCALE = 2;
export const MAX_SCALE = 4000;

export const toScreen = (v: Viewport, p: Pt): Pt => ({x: (p.x - v.x) * v.scale, y: (p.y - v.y) * v.scale});
export const toPlan = (v: Viewport, s: Pt): Pt => ({x: v.x + s.x / v.scale, y: v.y + s.y / v.scale});

export const panned = (v: Viewport, dx: number, dy: number): Viewport => ({x: v.x - dx / v.scale, y: v.y - dy / v.scale, scale: v.scale});

/** Zoom so that what is under the screen point `at` stays there. */
export function zoomed(v: Viewport, at: Pt, factor: number): Viewport {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
    return {x: v.x + at.x / v.scale - at.x / scale, y: v.y + at.y / v.scale - at.y / scale, scale};
}

/** A point that has to be in the picture, with what stands off it: `clear` metres and then `px` pixels along `out`. */
export interface Seen { p: Pt; out?: Pt; clear?: number; px?: number }
/** What is kept free along the edges, pixels. */
export interface Insets { left: number; top: number; right: number; bottom: number }
export interface Size { w: number; h: number }

const place = (q: Seen, scale: number): Pt => {
    const off = q.out ? (q.clear ?? 0) * scale + (q.px ?? 0) : 0;
    return {x: q.p.x * scale + (q.out?.x ?? 0) * off, y: q.p.y * scale + (q.out?.y ?? 0) * off};
};
/** Where all of it lies at a scale, pixels from the plan's origin. */
export function extent(list: readonly Seen[], scale: number): Bounds {
    const b = {minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
    for (const q of list) {
        const {x, y} = place(q, scale);
        b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y);
    }
    return b;
}
/** In a small view the free edges give way first. */
function inner(size: Size, e: Insets): {x: number; y: number; w: number; h: number} {
    const kx = Math.min(1, (size.w * 0.4) / (e.left + e.right || 1)), ky = Math.min(1, (size.h * 0.4) / (e.top + e.bottom || 1));
    return {x: e.left * kx, y: e.top * ky, w: size.w - (e.left + e.right) * kx, h: size.h - (e.top + e.bottom) * ky};
}

/** The largest scale at which everything fits: what stands off in pixels does not shrink, so there is no formula. */
function scaleFor(list: readonly Seen[], w: number, h: number, max: number): number {
    const fits = (s: number): boolean => { const b = extent(list, s); return b.maxX - b.minX <= w && b.maxY - b.minY <= h; };
    if (fits(max)) return max;
    let lo = MIN_SCALE, hi = max;
    for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
    return lo;
}

/** Everything in the middle, as large as it gets. */
export function fitted(list: readonly Seen[], size: Size, insets: Insets, maxScale = 220): Viewport {
    const r = inner(size, insets), scale = scaleFor(list, r.w, r.h, maxScale), b = extent(list, scale);
    return {x: ((b.minX + b.maxX) / 2 - r.x - r.w / 2) / scale, y: ((b.minY + b.maxY) / 2 - r.y - r.h / 2) / scale, scale};
}

/** Is all of it in the view? */
export function shows(v: Viewport, list: readonly Seen[], size: Size, margin = 0): boolean {
    const b = extent(list, v.scale), x = v.x * v.scale, y = v.y * v.scale;
    return b.minX >= x + margin && b.maxX <= x + size.w - margin && b.minY >= y + margin && b.maxY <= y + size.h - margin;
}

/** The smallest change of the view that shows all of it: moved as far as needed, made smaller only when it has to be, never larger. */
export function holding(v: Viewport, list: readonly Seen[], size: Size, insets: Insets): Viewport {
    const r = inner(size, insets), scale = scaleFor(list, r.w, r.h, v.scale), b = extent(list, scale);
    const z = scale < v.scale ? zoomed(v, {x: size.w / 2, y: size.h / 2}, scale / v.scale) : v;
    const shift = (lo: number, hi: number, from: number, room: number): number => (lo < from ? lo - from : hi > from + room ? hi - from - room : 0);
    return {
        x: z.x + shift(b.minX, b.maxX, z.x * scale + r.x, r.w) / scale,
        y: z.y + shift(b.minY, b.maxY, z.y * scale + r.y, r.h) / scale, scale,
    };
}

/** On the way from one view to another: every point of the plan goes straight to its new place on the screen. */
export function between(from: Viewport, to: Viewport, t: number): Viewport {
    const scale = from.scale * (to.scale / from.scale) ** t;
    const k = Math.abs(to.scale / from.scale - 1) < 1e-6 ? t : (1 / scale - 1 / from.scale) / (1 / to.scale - 1 / from.scale);
    return {x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, scale};
}

/** The smallest step of 1, 2 or 5 times a power of ten that is at least `minPx` wide. */
export function niceStep(scale: number, minPx: number): number {
    const raw = minPx / scale;
    const pow = 10 ** Math.floor(Math.log10(raw));
    for (const k of [1, 2, 5, 10]) if (k * pow >= raw - 1e-12) return k * pow;
    return 10 * pow;
}

// Helpers for the artwork: numbers, smooth outlines, the lemon, letters as paths. Pure: no DOM.
import {createRequire} from 'node:module';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, '..');

// The colours. Ink and paper are the application's own text and surface tokens, so that the artwork belongs to it.
export const C = {
    ink: '#27272a', paper: '#ffffff', night: '#19191b', nightSurface: '#2a2a2c', chalk: '#f4f4f5',
    lemon: '#ffdc2e', zest: '#f2b90c', pith: '#fff6bf', leaf: '#4d7c0f', leafLight: '#84b62b', muted: '#63636b', mutedDark: '#a1a1aa', blue: '#0284c7',
};

export const f = n => String(Math.round(n * 100) / 100);
export const pt = (x, y) => `${f(x)} ${f(y)}`;
export const DEG = Math.PI / 180;
export const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

/** A closed smooth curve through the points (Catmull-Rom as cubic Béziers). */
export function smoothClosed(pts, tension = 1 / 6) {
    const n = pts.length;
    let d = `M${pt(...pts[0])}`;
    for (let i = 0; i < n; i++) {
        const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
        d += `C${pt(p1[0] + (p2[0] - p0[0]) * tension, p1[1] + (p2[1] - p0[1]) * tension)} ${pt(p2[0] - (p3[0] - p1[0]) * tension, p2[1] - (p3[1] - p1[1]) * tension)} ${pt(...p2)}`;
    }
    return d + 'Z';
}

/**
 * The outline of a lemon: an ellipse in polar form with a nipple at each end of the long axis.
 * `rot` in degrees; `nipR`, `nipL` are how far the ends stand out, `wR`, `wL` how wide they are (radians).
 */
export function lemonPoints({cx, cy, a, b, rot = 0, nipR = 0.16, nipL = 0.07, wR = 0.24, wL = 0.3, n = 72}) {
    const out = [];
    for (let i = 0; i < n; i++) {
        const t = (i / n) * 2 * Math.PI;
        const e = (a * b) / Math.hypot(b * Math.cos(t), a * Math.sin(t));
        const dR = Math.atan2(Math.sin(t), Math.cos(t)), dL = Math.atan2(Math.sin(t - Math.PI), Math.cos(t - Math.PI));
        const r = e + a * nipR * Math.exp(-((dR / wR) ** 2)) + a * nipL * Math.exp(-((dL / wL) ** 2));
        const x = r * Math.cos(t), y = r * Math.sin(t), c = Math.cos(rot * DEG), s = Math.sin(rot * DEG);
        out.push([cx + x * c - y * s, cy + x * s + y * c]);
    }
    return out;
}
export const lemonPath = o => smoothClosed(lemonPoints(o));

/** A leaf from `from` to `to`, `belly` wide (share of its length) on each side. */
export function leafPath(from, to, belly = 0.3, skew = 0.1) {
    const [x0, y0] = from, [x1, y1] = to, dx = x1 - x0, dy = y1 - y0, nx = -dy, ny = dx;
    const q = (t, s) => [x0 + dx * t + nx * s, y0 + dy * t + ny * s];
    return `M${pt(x0, y0)}C${pt(...q(0.2 + skew, belly * 1.15))} ${pt(...q(0.75, belly))} ${pt(x1, y1)}C${pt(...q(0.6, -belly * 0.9))} ${pt(...q(0.15, -belly * 0.75))} ${pt(x0, y0)}Z`;
}

// --- letters ---------------------------------------------------------------------------------------------------
// The fonts are not in the repository: the outlines are taken once and kept in letters.json. Only a text that is not in there yet
// needs the fonts: ARTWORK_FONTS names a folder with fonts/Barlow-*.ttf and opentype.js installed (docs/artwork.md).
const KEPT = join(ROOT, 'letters.json');
const kept = existsSync(KEPT) ? JSON.parse(readFileSync(KEPT, 'utf8')) : {};
const tools = process.env.ARTWORK_FONTS;
const fonts = {};
function font(name) {
    if (!tools) throw new Error(`"${name}" has no outlines for this text in letters.json: set ARTWORK_FONTS (docs/artwork.md)`);
    if (!fonts[name]) {
        const opentype = createRequire(join(tools, 'package.json'))('opentype.js');
        fonts[name] = opentype.loadSync(join(tools, 'fonts', `${name}.ttf`));
    }
    return fonts[name];
}
/** `text` in `face` with 1000 units an em, the baseline at y = 0: {d, width, cap, x} (cap: height of capitals). */
export function letters(text, face, tracking = 0) {
    const key = `${face}|${tracking}|${text}`;
    if (!kept[key]) {
        const ft = font(face), k = 1000 / ft.unitsPerEm;
        const path = ft.getPath(text, 0, 0, 1000, {kerning: true, letterSpacing: tracking / 1000});
        const box = path.getBoundingBox();
        kept[key] = {d: path.toPathData(1), width: Math.round(ft.getAdvanceWidth(text, 1000, {kerning: true, letterSpacing: tracking / 1000})), cap: Math.round((ft.tables.os2.sCapHeight || 700) * k), x0: Math.round(box.x1), x1: Math.round(box.x2)};
        writeFileSync(KEPT, JSON.stringify(kept, null, 1));
    }
    return kept[key];
}

/**
 * The wordmark: "SourHouse" heavy, "3D" lighter. Returns the group's content for a cap height of `cap` px with its
 * left edge at 0 and its baseline at 0, and its width.
 */
export function wordmark(cap, {colour = C.ink, colour3d = colour, heavy = 'Barlow-SemiBold', light = 'Barlow-Regular', tracking = -6} = {}) {
    const a = letters('SourHouse', heavy, tracking), b = letters('3D', light, tracking);
    const k = cap / a.cap, gap = 22;
    const width = (a.x1 - a.x0 + gap + b.x1 - b.x0) * k;
    const g = `<g transform="scale(${f(k * 1000) / 1000})"><path transform="translate(${-a.x0} 0)" d="${a.d}" fill="${colour}"/><path transform="translate(${a.x1 - a.x0 + gap - b.x0} 0)" d="${b.d}" fill="${colour3d}"/></g>`;
    return {g, width, cap};
}
export function line(text, cap, {colour = C.muted, face = 'Barlow-Medium', tracking = 10} = {}) {
    const a = letters(text, face, tracking), k = cap / a.cap;
    return {g: `<path transform="scale(${f(k * 1000) / 1000}) translate(${-a.x0} 0)" d="${a.d}" fill="${colour}"/>`, width: (a.x1 - a.x0) * k, cap};
}

export const svg = (w, h, body, {vb = `0 0 ${w} ${h}`, attrs = ''} = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}" ${attrs}>${body}</svg>`;

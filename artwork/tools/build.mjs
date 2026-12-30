#!/usr/bin/env node
// Writes everything of the artwork that is a drawing: the SVG files in artwork/svg, the favicon of the page and the mascot of its
// about line. tools/raster.mjs makes the pictures (PNG, ICO, JPEG) from them. How to: docs/artwork.md
//   node artwork/tools/build.mjs
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {C, ROOT, f, line, svg, wordmark} from './lib.mjs';
import {DARK, LIGHT, guy, guyHead, guyTiny, mono} from './marks.mjs';

const REPO = join(ROOT, '..');
const MONO_L = mono(C.ink, C.paper), MONO_D = mono(C.chalk, C.night);
const CLAIM = ['Model your own house.', 'Exact as a plan, quick as a game.'];
/** what of the field of 512 the head fills */
const BOX = [78, 52, 356, 432];

const mark = t => guyHead(t);
/** for 24 to 48 px: a heavier line, no pores, and no room given away */
const small = t => `<svg viewBox="${f(BOX[0] + BOX[2] / 2 - 224)} ${f(BOX[1] + BOX[3] / 2 - 224)} 448 448" width="512" height="512">${guyHead(t, {outline: 20, pores: false, eyes: [46, 10, 14]})}</svg>`;
const place = (body, x, y, high, box = BOX) => `<svg x="${f(x)}" y="${f(y)}" width="${f(high * box[2] / box[3])}" height="${f(high)}" viewBox="${box.join(' ')}">${body}</svg>`;

/**
 * The icon on its tile: always the night tile, there lemon yellow carries best. `share`: how much of the tile the head takes.
 * `corner` 0 and `edge` false give the full square a system cuts its own shape from (iOS, Android's maskable icons).
 */
export function tile({share = 0.66, corner = 112, edge = true} = {}) {
    const k = share * 512 / BOX[3], w = BOX[2] * k, h = BOX[3] * k;
    const ground = edge ? `<rect x="2" y="2" width="508" height="508" rx="${corner}" fill="${C.ink}" stroke="#3b3b3e" stroke-width="4"/>` : `<rect width="512" height="512" rx="${corner}" fill="${C.ink}"/>`;
    return svg(512, 512, `${ground}<svg x="${f(256 - w / 2)}" y="${f(256 - h / 2)}" width="${f(w)}" height="${f(h)}" viewBox="${BOX.join(' ')}">${mark(DARK)}</svg>`);
}

/**
 * The favicon: one file for light and dark tabs, and for 16 px a drawing of its own. A picture's media queries ask about the picture
 * itself, so `max-width` tells how large it is shown.
 */
export function favicon() {
    const t = {...LIGHT, line: 'var(--o)', leaf: 'var(--l)'};
    const style = `:root{--o:${C.ink};--l:${C.leaf}}.s{display:none}@media (max-width:20px){.s{display:inline}.b{display:none}}`
        + `@media (prefers-color-scheme:dark){:root{--o:${C.lemon};--l:${C.leafLight}}.b{--o:transparent}}`;
    return svg(32, 32, `<style>${style}</style><svg class="s" viewBox="0 0 16 16">${guyTiny(t)}</svg><g class="b">${small(t)}</g>`, {vb: '0 0 512 512'});
}

export function lockup(t, kind) {
    const wm = wordmark(kind === 'beside' ? 44 : 38, {colour: t.line}), H = kind === 'beside' ? 104 : 150, mw = H * BOX[2] / BOX[3], pad = 8;
    if (kind === 'beside') {
        const gap = 26, W = mw + gap + wm.width;
        return svg(Math.ceil(W + 2 * pad), H + 2 * pad, `${place(mark(t), pad, pad, H)}<g transform="translate(${f(pad + mw + gap)} ${f(pad + H / 2 + wm.cap / 2)})">${wm.g}</g>`);
    }
    const W = Math.max(mw, wm.width), gap = 30;
    return svg(Math.ceil(W + 2 * pad), Math.ceil(H + gap + wm.cap + 2 * pad), `${place(mark(t), pad + (W - mw) / 2, pad, H)}<g transform="translate(${f(pad + (W - wm.width) / 2)} ${f(pad + H + gap + wm.cap)})">${wm.g}</g>`);
}

/** width and height of a JPEG, from its frame header */
function jpegSize(file) {
    const b = readFileSync(file);
    for (let at = 2; at < b.length;) {
        const kind = b[at + 1], size = b.readUInt16BE(at + 2);
        if (kind >= 0xc0 && kind <= 0xc2) return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
        at += 2 + size;
    }
    throw new Error(`${file} is no JPEG`);
}

/**
 * A banner: on a panel the name, the claim and all of the lemon-guy, beside it the shipped example house with its roof off, as
 * tools/capture.mjs took it with the application itself. `panel`: how wide the panel is, `cap`: the height of the capitals,
 * `scale`: of the figure, `crop`: what of the picture is shown: the middle of it as shares [x, y] of the picture, and how much of its width.
 */
export function banner(theme, {W = 1280, H = 640, panel = 480, cap = 46, top = 112, scale = 0.56, crop = [0.53, 0.5, 0.94]} = {}) {
    const t = theme === 'dark' ? DARK : LIGHT, ground = theme === 'dark' ? C.night : C.paper, edge = theme === 'dark' ? '#3b3b3e' : '#e4e4e7', muted = theme === 'dark' ? C.mutedDark : C.muted;
    const shot = join(ROOT, 'shots/storey.jpg'), [pw, ph] = jpegSize(shot), w = W - panel, cw = crop[2] * pw, ch = cw * H / w;
    if (ch > ph) throw new Error('the crop is higher than the picture');
    const cx = Math.min(Math.max(crop[0] * pw - cw / 2, 0), pw - cw), cy = Math.min(Math.max(crop[1] * ph - ch / 2, 0), ph - ch);
    let s = `<rect width="${W}" height="${H}" fill="${ground}"/>`;
    s += `<svg x="${panel}" y="0" width="${w}" height="${H}" viewBox="${f(cx)} ${f(cy)} ${f(cw)} ${f(ch)}" preserveAspectRatio="xMidYMid slice"><image href="../shots/storey.jpg" width="${pw}" height="${ph}"/></svg>`;
    const wm = wordmark(cap, {colour: t.line}), x = (panel - wm.width) / 2, small = cap * 0.37;
    s += `<g transform="translate(${f(x)} ${top})">${wm.g}</g>`;
    CLAIM.forEach((text, i) => (s += `<g transform="translate(${f(x + 1)} ${f(top + cap * 0.98 + i * small * 1.62)})">${line(text, small, {colour: muted}).g}</g>`));
    // he stands on the lower edge of the panel, in its middle (of the field of 760 × 600 he fills 44 to 752 and stands on 572)
    const floor = H - 30, fx = (panel - 708 * scale) / 2 - 44 * scale;
    s += `<svg x="${f(fx)}" y="${f(floor - 578 * scale)}" width="${f(760 * scale)}" height="${f(600 * scale)}" viewBox="0 0 760 600">${guy(t)}</svg>`;
    s += `<path d="M0 ${f(floor)}H${panel}" stroke="${edge}" stroke-width="2"/><path d="M${panel} 0V${H}" stroke="${edge}" stroke-width="2"/>`;
    return svg(W, H, s);
}
export const HEADER = {W: 1280, H: 460, panel: 470, cap: 44, top: 88, scale: 0.44, crop: [0.5, 0.47, 1]};

/** the mascot for the about line of the page, as a module: an inline picture follows no media query of a file, and needs none */
const mascotModule = () => `// Written by artwork/tools/build.mjs (docs/artwork.md): edit the drawing there, not here.
import {html} from 'lit';

/** The lemon-guy's head. He appears where the program says who it is, and nowhere in the working interface. */
export const mascot = html\`<svg class="mascot" viewBox="0 0 512 512" aria-hidden="true">${small(LIGHT)}</svg>\`;
`;

/** [SVG in artwork/, picture, size in px, {opaque: its ground when the picture has no transparency}]: what tools/raster.mjs makes */
export const PICTURES = [
    ['svg/icon-full.svg', 'public/icon-180.png', 180, {opaque: C.ink}],
    ['svg/icon.svg', 'public/icon-192.png', 192], ['svg/icon.svg', 'public/icon-512.png', 512],
    ['svg/icon-maskable.svg', 'public/icon-maskable-192.png', 192, {opaque: C.ink}], ['svg/icon-maskable.svg', 'public/icon-maskable-512.png', 512, {opaque: C.ink}],
    ['svg/icon.svg', 'desktop/build/icon.png', 1024], ['svg/mark-light.svg', 'desktop/build/mark.png', 1024],
    ...[16, 24, 32, 48].map(s => [`svg/small-${s === 48 ? 32 : s}.svg`, `desktop/build/small/${s}.png`, s]),
];
/** the sizes of favicon.ico, each from the drawing made for it */
export const ICO = [[16, 'svg/small-16.svg'], [32, 'svg/small-32.svg'], [48, 'svg/small-32.svg']];

if (process.argv[1] === new URL(import.meta.url).pathname) {
    const write = (path, text, root = ROOT) => { mkdirSync(join(root, path, '..'), {recursive: true}); writeFileSync(join(root, path), text + '\n'); };
    for (const [name, t] of [['light', LIGHT], ['dark', DARK], ['mono', MONO_L], ['mono-white', MONO_D]]) {
        write(`svg/mark-${name}.svg`, svg(512, 512, mark(t)));
        if (t.mono) continue;
        write(`svg/figure-${name}.svg`, svg(760, 600, guy(t)));
        write(`svg/lockup-beside-${name}.svg`, lockup(t, 'beside'));
        write(`svg/lockup-below-${name}.svg`, lockup(t, 'below'));
    }
    write('svg/small-16.svg', svg(16, 16, guyTiny(LIGHT)));
    write('svg/small-24.svg', svg(24, 24, guyTiny(LIGHT, 24)));
    write('svg/small-32.svg', svg(32, 32, small(LIGHT), {vb: '0 0 512 512'}));
    write('svg/icon.svg', tile());
    write('svg/icon-full.svg', tile({share: 0.7, corner: 0, edge: false}));
    // Android cuts a circle of 80 % out of it, and whatever else it likes
    write('svg/icon-maskable.svg', tile({share: 0.56, corner: 0, edge: false}));
    write('public/favicon.svg', favicon(), REPO);
    writeFileSync(join(REPO, 'src/ui/mascot.ts'), mascotModule());
    if (existsSync(join(ROOT, 'shots/storey.jpg'))) {
        for (const theme of ['light', 'dark']) {
            write(`out/social-${theme}.svg`, banner(theme));
            write(`out/header-${theme}.svg`, banner(theme, HEADER));
        }
    } else console.log('no shots/storey.jpg: the banners are left out (tools/capture.mjs takes it)');
}

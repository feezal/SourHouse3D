// Modular furniture in the outside sizes that are common in shops, built by our own code. Named by what it is: no maker's
// names or trademarks here, in the names or in the search words. Sizes from makers' buying guides, looked up in December 2026.
import type {ItemSize, ItemType, PlanPath} from '../types.ts';
import {Model, Plan, linePath, polyPath, rectPath, roundPath} from '../kit/index.ts';
import {
    BLACK, BOOKS, DECO, OAK, PINE, STEEL, WHITE, board, books, carcass, choice, doors, drawers, flag, front, handleParam, inset, joint, slots, split,
} from '../kit/cabinet.ts';
import {rail} from '../kit/clothes.ts';
import type {FrontOpts, FrontStyle, HandleKind, Span} from '../kit/cabinet.ts';

type Params = Record<string, number | string | boolean>;
type Preset = NonNullable<ItemType['sizes']>[number];
/** whole centimetres, as the shops name them (201 for 201.2); the size itself is exact */
const cm = (n: number): string => String(Math.round(n * 100));
const preset = (w: number, d: number, h: number, params?: Params): Preset => ({
    label: `${cm(w)} × ${cm(d)} × ${cm(h)}`, size: {w, d, h}, ...(params ? {params} : {}),
});

const named = (de: string, en: string, w: number, d: number, h: number, params: Params): Preset => ({label: {de, en}, size: {w, d, h}, params});

/* ---------- modular wardrobe ---------- */

/** Frames of 100, 75 and 50 cm that make up a width; another width gets frames stretched to fit it. */
export function wardrobeFrames(w: number, count: string): number[] {
    const n = Number(count);
    if (n > 0) return Array.from({length: n}, () => w / n);
    let q = Math.max(2, Math.round(w / 0.25));
    const out: number[] = [];
    while (q > 0) {
        // a rest of 25 cm does not exist: take a smaller frame now
        const take = q >= 6 || q === 4 ? 4 : q === 5 ? 3 : q;
        out.push(q === 6 ? 3 : take);
        q -= q === 6 ? 3 : take;
    }
    const sum = out.reduce((a, b) => a + b, 0);
    return out.map(x => x / sum * w);
}
const WARDROBE_H = [2.012, 2.364] as const;

function wardrobeInside(m: Model, x: Span, y: Span, z: Span, plan: string, i: number): void {
    const s = m.slot('inside'), front = z[1] - 0.03, w = x[1] - x[0], deep = z[1] - z[0] > 0.45;
    const kind = plan === 'mixed' ? ['hang', 'shelves', 'double'][i % 3]! : plan;
    const shelf = (at: number) => board(s, x, [at - 0.018, at], [z[0], front]);
    const drawer = (from: number, h: number) => {
        board(s, inset(x, 0.006), [from + 0.004, from + h - 0.004], [z[0] + 0.02, front - 0.016]);
        board(m.slot('front'), inset(x, 0.004), [from + 0.002, from + h - 0.012], [front - 0.016, front], 0.001);
    };
    const hang = (at: number, length: number, seed: number) =>
        rail(m, 'metal', x, at, (z[0] + z[1]) / 2, {slots: DECO, length, depth: deep ? 0.44 : 0.26, seed});
    const stack = (at: number, seed: number) => {
        // folded jumpers
        for (const [k, q] of split(inset(x, 0.04), w > 0.7 ? 3 : w > 0.45 ? 2 : 1, 0.04).entries()) {
            for (let j = 0; j < 2 + (seed + k) % 3; j++) {
                board(m.slot(DECO[(seed + k + j) % 3]!), inset(q, (j * 7 + seed) % 3 * 0.004), [at + j * 0.042, at + j * 0.042 + 0.038], [front - 0.3, front - 0.04 - j % 2 * 0.006]);
            }
        }
    };
    if (kind === 'empty') return;
    const top = y[1] - 0.32;
    shelf(top);
    if (kind === 'shelves') {
        for (let k = 0; k < 3; k++) drawer(y[0] + k * 0.2, 0.2);
        shelf(y[0] + 0.62);
        const free = split([y[0] + 0.62, top - 0.018], Math.max(2, Math.round((top - y[0] - 0.62) / 0.36)));
        free.forEach((q, k) => {
            if (k) shelf(q[0]);
            stack(q[0], i + k);
        });
    } else if (kind === 'double') {
        const half = (y[0] + top) / 2;
        hang(top - 0.07, half * 0.62, i + 1);
        shelf(half);
        hang(half - 0.07, half * 0.62, i + 2);
    } else {
        for (let k = 0; k < 2; k++) drawer(y[0] + k * 0.2, 0.2);
        shelf(y[0] + 0.42);
        hang(top - 0.07, top - y[0] - 0.75, i + 3);
    }
}

const WARDROBE_DOORS = {hinged: ['Drehtüren', 'Hinged doors'], sliding: ['Schiebetüren', 'Sliding doors'], none: ['Ohne Türen', 'No doors']} as Record<string, [string, string]>;
const WARDROBE_FRONT = {
    flat: ['Glatt', 'Flat'], frame: ['Rahmen', 'Framed'], panels: ['Vier Paneele', 'Four panels'], glass: ['Glas', 'Glass'], mirror: ['Spiegel', 'Mirror'],
} as Record<string, [string, string]>;

function wardrobeBuild({w, d, h}: ItemSize, p: Params) {
    const m = new Model(), kind = String(p.doors), style = String(p.front), foot = 0.06;
    const doorDepth = kind === 'hinged' ? 0.02 : kind === 'sliding' ? 0.08 : 0;
    const z: Span = [-d / 2, d / 2 - doorDepth], open = kind === 'none' || style === 'glass';
    let at = -w / 2;
    wardrobeFrames(w, String(p.frames)).forEach((fw, i) => {
        const x: Span = [at, at + fw];
        at += fw;
        board(m.slot('body'), inset(x, 0.018), [0, foot], [z[1] - 0.05, z[1] - 0.032]);
        const s = m.slot('body');
        board(s, [x[0], x[0] + 0.018], [0, h], z, 0.001);
        board(s, [x[1] - 0.018, x[1]], [0, h], z, 0.001);
        const ix = inset(x, 0.018);
        board(s, ix, [foot, foot + 0.018], z);
        board(s, ix, [h - 0.018, h], z);
        board(s, ix, [foot, h], [z[0], z[0] + 0.008]);
        if (open) wardrobeInside(m, ix, [foot + 0.018, h - 0.018], [z[0] + 0.008, z[1]], String(p.interior), i);
        if (kind !== 'hinged') return;
        const o: FrontOpts = {handle: p.handle as HandleKind, style: (style === 'panels' ? 'frame' : style) as FrontStyle, t: 0.018, length: 0.2};
        // doors are 50 (and 25) wide: a frame of 75 takes one of each
        const y: Span = [foot - 0.002, h], half = x[0] + (fw > 0.62 && fw < 0.88 ? fw * 2 / 3 : fw / 2);
        const leaves: [Span, 'left' | 'right'][] = fw <= 0.62 ? [[x, 'right']] : [[[x[0], half], 'right'], [[half, x[1]], 'left']];
        for (const [q, pull] of leaves) {
            if (style === 'panels') {
                split(y, 4).forEach((r, k) => front(m, q, r, z[1] + 0.002, {...o, style: 'flat', handle: k === 1 ? o.handle : 'none', gap: 0.002, pull, grip: 'high'}));
            } else front(m, q, y, z[1] + 0.002, {...o, pull});
        }
    });
    if (kind === 'sliding') {
        // pairs for 150 and 200 cm; the leaves run in two tracks
        const pairs = Math.max(1, Math.round(w / 1.9)), leaves = split([-w / 2, w / 2], pairs * 2);
        const metal = m.slot('metal');
        board(metal, [-w / 2, w / 2], [h - 0.045, h], [z[1], d / 2 - 0.004], 0.001);
        board(metal, [-w / 2, w / 2], [0.045, 0.06], [z[1], d / 2 - 0.004], 0.001);
        leaves.forEach((q, i) => {
            const back = z[1] + (i % 4 === 0 || i % 4 === 3 ? 0.044 : 0.008), t = 0.028;
            const x: Span = [q[0] + (i % 2 ? -0.02 : 0), q[1] + (i % 2 ? 0 : 0.02)], y: Span = [0.062, h - 0.047], fr = 0.022;
            for (const e of [[x[0], x[0] + fr], [x[1] - fr, x[1]]] as Span[]) board(metal, e, y, [back, back + t], 0.002);
            const n = style === 'flat' ? 1 : style === 'mirror' ? 2 : 4;
            const slot = style === 'glass' ? m.slot('glass', {glass: true}) : m.slot(style === 'mirror' ? 'mirror' : 'front');
            split(y, n).forEach((r, k) => {
                board(slot, inset(x, fr), [r[0] + (k ? 0.004 : 0.012), r[1] - (k === n - 1 ? 0.012 : 0.004)], [back + 0.008, back + t - 0.006], style === 'glass' ? 0 : 0.001);
                board(metal, inset(x, fr), [k ? r[0] - 0.004 : r[0], r[0] + (k ? 0.004 : 0.012)], [back, back + t - 0.002]);
            });
            board(metal, inset(x, fr), [y[1] - 0.012, y[1]], [back, back + t - 0.002]);
        });
    }
    return m.parts();
}
function wardrobeSymbol({w, d}: ItemSize, frames: number[], kind: string): PlanPath[] {
    const door = kind === 'sliding' ? 0.08 : kind === 'hinged' ? 0.02 : 0, s = new Plan().body(rectPath(0, 0, w, d)), f = d / 2 - door;
    if (door) s.line(linePath([-w / 2, f], [w / 2, f]));
    if (kind === 'sliding') s.line(linePath([-w / 2, d / 2 - door / 2], [w / 2, d / 2 - door / 2]));
    let at = -w / 2;
    frames.forEach((fw, i) => {
        if (i) s.line(linePath([at, -d / 2], [at, f]));
        // the rail and its hangers
        const y = (f - d / 2) / 2;
        s.line(linePath([at + 0.03, y], [at + fw - 0.03, y]));
        for (let x = at + 0.12; x < at + fw - 0.08; x += 0.14) s.line(linePath([x - 0.012, y - d * 0.3], [x + 0.012, y + d * 0.3]));
        at += fw;
    });
    return s.paths;
}

const wardrobeSizes: Preset[] = [
    ...[0.5, 0.75, 1].flatMap(w => [0.35, 0.58].flatMap(d => WARDROBE_H.map(h => preset(w, d, h, {doors: 'none'})))),
    ...[0.5, 0.75, 1, 1.5, 2, 2.5, 3].flatMap(w => [0.37, 0.6].flatMap(d => WARDROBE_H.map(h => preset(w, d, h, {doors: 'hinged'})))),
    ...[1.5, 2, 3].flatMap(w => WARDROBE_H.map(h => preset(w, 0.66, h, {doors: 'sliding'}))),
];

const wardrobe: ItemType = {
    id: 'wardrobe-modular', name: {de: 'Kleiderschrank, modular', en: 'Modular wardrobe'}, category: 'sleeping',
    keywords: ['schrank', 'kleiderschrank', 'wardrobe', 'closet', 'schiebetür'],
    size: {w: 2, d: 0.6, h: 2.364}, sizes: wardrobeSizes,
    min: {w: 0.5, d: 0.35, h: 2.012}, max: {w: 6, d: 0.66, h: 2.364}, mount: 'floor', snapBack: true, surface: 1,
    params: [
        choice('doors', 'Türen', 'Doors', WARDROBE_DOORS), choice('front', 'Front', 'Front', WARDROBE_FRONT), handleParam(),
        choice('frames', 'Korpusse', 'Frames', {auto: ['Automatisch', 'Automatic'], 1: ['1', '1'], 2: ['2', '2'], 3: ['3', '3'], 4: ['4', '4'], 5: ['5', '5'], 6: ['6', '6']}, 'auto'),
        choice('interior', 'Einrichtung', 'Interior', {
            mixed: ['Gemischt', 'Mixed'], hang: ['Stange', 'Rail'], double: ['Zwei Stangen', 'Two rails'], shelves: ['Böden und Schubladen', 'Shelves and drawers'], empty: ['Leer', 'Empty'],
        }),
    ],
    slots: slots('body', 'front', 'inside', 'handle', 'metal', 'glass', 'mirror', ...DECO),
    build: wardrobeBuild,
    symbol: (size, p) => wardrobeSymbol(size, wardrobeFrames(size.w, String(p.frames)), String(p.doors)),
};

const wardrobeCorner: ItemType = {
    id: 'wardrobe-modular-corner', name: {de: 'Eckschrank, modular', en: 'Modular corner wardrobe'}, category: 'sleeping',
    keywords: ['ecke', 'corner', 'kleiderschrank', 'begehbar'],
    // 110.5 = a 58 frame along the side wall and the 52.5 add-on unit; 88 = the same with a 35 frame
    size: {w: 1.105, d: 1, h: 2.364},
    sizes: WARDROBE_H.flatMap(h => [
        preset(1.105, 1, h, {unit: '58'}), preset(1.105, 0.75, h, {unit: '35'}), preset(0.875, 1, h, {unit: '58'}), preset(0.875, 0.75, h, {unit: '35'}),
    ]),
    resize: {w: false, d: false, h: false}, mount: 'floor', snapBack: true, surface: 1,
    params: [choice('unit', 'Tiefe des Anbaus', 'Depth of the add-on', {58: ['58 cm', '58 cm'], 35: ['35 cm', '35 cm']}, '58'), flag('doors', 'Tür am Korpus', 'Door on the frame'), handleParam()],
    slots: slots('body', 'front', 'inside', 'handle', 'metal', ...DECO),
    build({w, d, h}, p) {
        const m = new Model(), ud = Number(p.unit) / 100, fd = w - 0.525, body = m.slot('body'), foot = 0.06;
        // the frame stands along the left wall and opens to the right
        const x: Span = [-w / 2, -w / 2 + fd], z: Span = [-d / 2, d / 2];
        const door = p.doors ? 0.02 : 0;
        for (const q of [[z[0], z[0] + 0.018], [z[1] - 0.018, z[1]]] as Span[]) board(body, [x[0], x[1] - door], [0, h], q, 0.001);
        board(body, [x[0], x[0] + 0.008], [foot, h], z);
        for (const y of [foot, h - 0.018]) board(body, [x[0], x[1] - door], [y, y + 0.018], inset(z, 0.018));
        const len = d - 0.036;
        m.group({at: [x[0] + (fd - door) / 2, 0, 0], turn: -90}, () => wardrobeInside(m, [-len / 2, len / 2], [foot + 0.018, h - 0.018], [-(fd - door) / 2 + 0.01, (fd - door) / 2], 'mixed', 0));
        if (p.doors) m.group({at: [x[1] - door, 0, 0], turn: -90}, () => front(m, [-d / 2, d / 2 - ud], [foot, h], 0.002, {handle: p.handle as HandleKind, pull: 'left'}));
        // the add-on unit along the back wall: four shelves
        const ax: Span = [x[1], w / 2], az: Span = [-d / 2, -d / 2 + ud];
        board(body, [ax[1] - 0.018, ax[1]], [0, h], az, 0.001);
        board(body, ax, [foot, h], [az[0], az[0] + 0.008]);
        board(body, ax, [0, foot], [az[1] - 0.05, az[1] - 0.032]);
        for (const y of split([foot, h - 0.018], 5).map(q => q[0]).concat(h - 0.018)) board(body, [ax[0], ax[1] - 0.018], [y, y + 0.018], az, 0.001);
        return m.parts();
    },
    symbol({w, d}, p) {
        const ud = Number(p.unit) / 100, x = -w / 2 + w - 0.525, l = -w / 2, t = -d / 2;
        return new Plan().body(polyPath([[l, t], [w / 2, t], [w / 2, t + ud], [x, t + ud], [x, d / 2], [l, d / 2]]))
            .line(linePath([x, t], [x, t + ud]), linePath([(l + x) / 2, t + 0.03], [(l + x) / 2, d / 2 - 0.03])).paths;
    },
};

/* ---------- modular bookcase ---------- */

const BOOKCASE_DOORS = {
    none: ['Ohne', 'None'], glass: ['Glas', 'Glass'], panel: ['Paneel', 'Panel'], mixed: ['Paneel unten, Glas oben', 'Panel below, glass above'],
    low: ['Nur unten', 'Lower half only'],
} as Record<string, [string, string]>;
/** Bookcases of 80 with one of 40 where the width asks for it. */
function bookcaseUnits(w: number): number[] {
    const q = Math.max(1, Math.round(w / 0.4)), out = [...Array<number>(Math.floor(q / 2)).fill(2), ...(q % 2 ? [1] : [])];
    return out.map(x => x / q * w);
}
/** The bookcase below 202 (or 106); what is above it is the 35 cm extension unit. */
const bookcaseBase = (h: number): number => (h > 2.12 ? h - 0.35 : h);

function bookcaseUnit(m: Model, x: Span, y: Span, z: Span, shelves: number, seed: number, filled: boolean, plinth: number, thick = 1): void {
    const t = 0.02, body = m.slot('body');
    board(body, [x[0], x[0] + t], y, z, 0.001);
    board(body, [x[1] - t, x[1]], y, z, 0.001);
    const ix = inset(x, t);
    board(m.slot('back'), ix, [y[0] + plinth, y[1]], [z[0] + 0.004, z[0] + 0.008]);
    board(body, ix, [y[1] - t, y[1]], z);
    if (plinth) board(body, ix, [y[0], y[0] + plinth], [z[1] - 0.03, z[1] - 0.014]);
    split([y[0] + plinth, y[1] - t], shelves + 1).forEach((q, k) => {
        board(body, ix, [q[0], q[0] + t], [z[0] + 0.008, z[1] - (k && k !== 3 ? 0.012 : 0)]);
        if (filled) books(m, DECO, ix, [q[0] + t, q[1]], z[1] - 0.035, seed * 13 + k, 0.75, thick);
    });
}
const bookcaseShelves = (h: number): number => Math.max(1, Math.round((h - 0.1) / 0.36));

const bookcase: ItemType = {
    id: 'bookcase-modular', name: {de: 'Bücherregal, modular', en: 'Modular bookcase'}, category: 'living',
    keywords: ['regal', 'bücherregal', 'regal mit türen', 'bookcase', 'shelf', 'bücher', 'vitrine'],
    size: {w: 0.8, d: 0.28, h: 2.02},
    sizes: [
        ...[0.4, 0.8].flatMap(w => [1.06, 2.02, 2.37].map(h => preset(w, 0.28, h, {doors: 'none'}))),
        ...[2.02, 2.37].map(h => preset(0.4, 0.39, h, {doors: 'none'})),
        ...[1.2, 1.6, 2, 2.4].flatMap(w => [2.02, 2.37].map(h => preset(w, 0.28, h, {doors: 'none'}))),
        ...[0.4, 0.8, 1.6, 2.4].flatMap(w => [1.06, 2.02, 2.37].map(h => preset(w, 0.3, h, {doors: 'panel'}))),
        ...[0.4, 0.8].flatMap(w => [2.02, 2.37].map(h => preset(w, 0.41, h, {doors: 'mixed'}))),
        named('80 × 39 × 237', '80 × 39 × 237', 0.8, 0.39, 2.37, {doors: 'none'}),
        ...([[0.3, 'glass'], [0.3, 'mixed'], [0.41, 'panel'], [0.41, 'glass'], [0.41, 'low']] as const).map(([d, doors]) =>
            named(`80 × ${cm(d)} × 202, ${BOOKCASE_DOORS[doors]![0]}`, `80 × ${cm(d)} × 202, ${BOOKCASE_DOORS[doors]![1]}`, 0.8, d, 2.02, {doors})),
    ],
    min: {w: 0.4, d: 0.28, h: 1.06}, max: {w: 4, d: 0.41, h: 2.37}, mount: 'floor', snapBack: true, surface: 1,
    params: [choice('doors', 'Türen', 'Doors', BOOKCASE_DOORS), flag('books', 'Mit Büchern', 'With books', true)],
    slots: [...slots('body'), {id: 'back', label: {de: 'Rückwand', en: 'Back'}, finish: WHITE}, ...slots('front', 'glass', 'handle'), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), kind = String(p.doors), z: Span = [-d / 2, d / 2 - (kind === 'none' ? 0 : 0.02)], base = bookcaseBase(h);
        let at = -w / 2;
        bookcaseUnits(w).forEach((uw, i) => {
            const x: Span = [at, at + uw], filled = Boolean(p.books), thick = w > 1.3 ? 1.6 : 1;
            at += uw;
            const n = bookcaseShelves(base), full = filled && kind !== 'panel' && (w < 2.5 || i % 2 === 0);
            bookcaseUnit(m, x, [0, base], z, n, i + 1, full, 0.07, thick);
            if (h > base) bookcaseUnit(m, x, [base, h], z, 0, i + 31, full, 0, thick);
            if (kind === 'none') return;
            const o = {handle: 'knob' as const, t: 0.018, pairFrom: 0.5}, zf = z[1] + 0.002, half = 0.07 + (base - 0.07) / 2;
            if (kind === 'mixed' && base > 1.2) {
                doors(m, x, [0.07, half], zf, {...o, style: 'frame', grip: 'high'});
                doors(m, x, [half, base], zf, {...o, style: 'glass', grip: 'low'});
            } else if (kind === 'low') doors(m, x, [0.07, base > 1.2 ? half : base], zf, {...o, style: 'frame', grip: 'high'});
            else doors(m, x, [0.07, base], zf, {...o, style: kind === 'glass' ? 'glass' : 'frame', grip: 'mid'});
            if (h > base && kind !== 'low') doors(m, x, [base, h], zf, {...o, style: kind === 'panel' ? 'frame' : 'glass', grip: 'low'});
        });
        return m.parts();
    },
    symbol({w, d}, p) {
        const s = new Plan().body(rectPath(0, 0, w, d));
        let at = -w / 2;
        for (const u of bookcaseUnits(w).slice(0, -1)) s.line(linePath([at += u, -d / 2], [at, d / 2]));
        if (p.doors !== 'none') s.line(linePath([-w / 2, d / 2 - 0.02], [w / 2, d / 2 - 0.02]));
        return s.line(linePath([-w / 2, -d / 2 + 0.012], [w / 2, -d / 2 + 0.012])).paths;
    },
};

const bookcaseCorner: ItemType = {
    id: 'bookcase-modular-corner', name: {de: 'Eckbücherregal, modular', en: 'Modular corner bookcase'}, category: 'living',
    keywords: ['ecke', 'corner', 'bücherregal'],
    size: {w: 0.95, d: 0.95, h: 2.02}, sizes: [preset(0.95, 0.95, 2.02), preset(1.36, 1.36, 2.37)],
    min: {w: 0.68, d: 0.68, h: 1.06}, max: {w: 2.6, d: 2.6, h: 2.37}, mount: 'floor', snapBack: true, surface: 1,
    params: [flag('books', 'Mit Büchern', 'With books', true)],
    slots: [...slots('body'), {id: 'back', label: {de: 'Rückwand', en: 'Back'}, finish: WHITE}, ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), t = 0.28, base = bookcaseBase(h), n = bookcaseShelves(base), parts: [Span, number][] = [[[0, base], n]];
        if (h > base) parts.push([[base, h], 0]);
        for (const [y, shelves] of parts) {
            const plinth = y[0] ? 0 : 0.07;
            // the back wall's bookcase runs into the corner, the other one meets it at a right angle
            bookcaseUnit(m, [-w / 2, w / 2], y, [-d / 2, -d / 2 + t], shelves, 3, false, plinth);
            if (p.books) {
                split([y[0] + plinth, y[1] - 0.02], shelves + 1).forEach((q, k) => books(m, DECO, [-w / 2 + t + 0.01, w / 2 - 0.02], [q[0] + 0.02, q[1]], -d / 2 + t - 0.035, 40 + k, 0.75, w > 1.5 ? 2.6 : w > 1.2 ? 1.6 : 1));
            }
            m.group({at: [-w / 2 + t / 2, 0, t / 2], turn: -90}, () => bookcaseUnit(m, [-(d - t) / 2, (d - t) / 2], y, [-t / 2, t / 2], shelves, 9, Boolean(p.books), plinth, w > 1.5 ? 2.6 : w > 1.2 ? 1.6 : 1));
        }
        return m.parts();
    },
    symbol({w, d}) {
        const t = 0.28, l = -w / 2, b = -d / 2;
        return new Plan().body(polyPath([[l, b], [w / 2, b], [w / 2, b + t], [l + t, b + t], [l + t, d / 2], [l, d / 2]])).line(linePath([l, b + t], [l + t, b + t])).paths;
    },
};

/* ---------- cube shelf ---------- */

const K_OUT = 0.039, K_IN = 0.016, K_CELL = 0.335;
interface Grid { x: Span[]; y: Span[]; cell: number }
function cubeGrid(w: number, h: number): Grid {
    const cells = (l: number) => Math.max(1, Math.round((l - 2 * K_OUT + K_IN) / (K_CELL + K_IN)));
    const nx = cells(w), x = split(inset([-w / 2, w / 2], K_OUT), nx, K_IN), cell = x[0]![1] - x[0]![0];
    const inner = inset([0, h], K_OUT), rows = (inner[1] - inner[0] + K_IN) / (K_CELL + K_IN);
    // the TV unit: a row of cubes and a low open row on top
    if (rows - Math.floor(rows) > 0.25 && rows - Math.floor(rows) < 0.75 && rows > 1 && rows < 2) {
        const n = Math.floor(rows), cubes = n * (K_CELL + K_IN);
        return {x, y: [...split([inner[0], inner[0] + cubes - K_IN], n, K_IN), [inner[0] + cubes, inner[1]]], cell};
    }
    return {x, y: split(inner, Math.max(1, Math.round(rows)), K_IN), cell};
}
const CUBE_FILL = {
    none: ['Offen', 'Open'], doors: ['Türen', 'Doors'], drawers: ['Schubladen', 'Drawers'], boxes: ['Körbe', 'Baskets'], cloth: ['Stoffboxen', 'Fabric boxes'], shelves: ['Zwischenböden', 'Extra shelves'],
    mixed: ['Gemischt', 'Mixed'],
} as Record<string, [string, string]>;

/** A soft box that fills a cube: its front gives a little, a loop to pull it by. */
export function fabricBox(m: Model, slot: string, x: Span, y: Span, z: Span): void {
    const s = m.slot(slot), w = x[1] - x[0], h = y[1] - y[0], c = (x[0] + x[1]) / 2, t = 0.008;
    s.cushion([c, y[0], z[1] - 0.012], [w, h, 0.024], {r: 0.007, crown: 0.001, bulge: 0.005, div: [3, 3, 1], seg: 1});
    for (const q of [[x[0], x[0] + t], [x[1] - t, x[1]]] as Span[]) board(s, q, y, [z[0], z[1] - 0.014]);
    board(s, inset(x, t), y, [z[0], z[0] + t]);
    board(s, inset(x, t), [y[0], y[0] + t], [z[0] + t, z[1] - 0.014]);
    // the seam under the rim, and the loop
    board(s, inset(x, 0.004), [y[1] - 0.034, y[1] - 0.03], [z[1] - 0.004, z[1] + 0.0006]);
    s.bar([[c - 0.045, y[1] - 0.075, z[1] - 0.004], [c - 0.04, y[1] - 0.08, z[1] + 0.008], [c + 0.04, y[1] - 0.08, z[1] + 0.008], [c + 0.045, y[1] - 0.075, z[1] - 0.004]], 0.022, 0.004, {up: [0, 1, 0]});
}

const cubeShelf: ItemType = {
    id: 'cube-shelf', name: {de: 'Würfelregal', en: 'Cube shelving unit'}, category: 'living',
    keywords: ['regal', 'würfel', 'cube', 'shelf', 'raumteiler', 'schallplatten', 'sideboard', 'stoffbox', 'würfelbox'],
    size: {w: 0.77, d: 0.39, h: 1.47},
    sizes: ([[42, 41], [42, 77], [77, 41], [42, 112], [112, 42], [42, 147], [147, 42], [77, 77], [77, 112], [112, 77], [77, 147], [147, 77], [112, 112], [112, 147],
        [147, 112], [147, 147], [182, 182], [147, 60]] as Span[]).map(([w, h]) => preset(w / 100, 0.39, h / 100, {legs: false}))
        // with the 18 cm base
        .concat(([[77, 59], [147, 59], [77, 94], [147, 94]] as Span[]).map(([w, h]) => preset(w / 100, 0.39, h / 100, {legs: true}))),
    min: {w: 0.41, d: 0.39, h: 0.41}, max: {w: 1.82, d: 0.39, h: 1.82}, mount: 'floor', snapBack: true, surface: 1,
    params: [
        choice('inserts', 'Einsätze', 'Inserts', CUBE_FILL),
        choice('where', 'Einsätze wo', 'Inserts where', {all: ['Überall', 'Everywhere'], bottom: ['Unterste Reihe', 'Bottom row'], checker: ['Jedes zweite Fach', 'Every other cube']}, 'all'),
        flag('books', 'Mit Büchern', 'With books'), flag('legs', 'Untergestell', 'Base on legs'),
    ],
    slots: [...slots('body', 'front'), {id: 'basket', label: {de: 'Körbe', en: 'Baskets'}, finish: {material: 'wicker'}}, {id: 'cloth', label: {de: 'Stoffboxen', en: 'Fabric boxes'}, finish: {material: 'fabric', color: '#6d757b', params: {weave: 'plain'}}}, ...slots('handle', 'legs'), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), leg = p.legs ? 0.18 : 0, body = m.slot('body');
        const z: Span = [-d / 2, d / 2], r = 0.0015, all: Span = [-w / 2, w / 2], top = h - leg;
        if (leg) {
            const s = m.slot('legs');
            for (const x of [-1, 1]) {
                for (const q of [-1, 1]) board(s, x < 0 ? [-w / 2 + 0.01, -w / 2 + 0.03] : [w / 2 - 0.03, w / 2 - 0.01], [0, leg], q < 0 ? [z[0] + 0.01, z[0] + 0.03] : [z[1] - 0.03, z[1] - 0.01], 0.001);
            }
            for (const q of [[z[0] + 0.01, z[0] + 0.03], [z[1] - 0.03, z[1] - 0.01]] as Span[]) board(s, inset(all, 0.03), [leg - 0.02, leg], q);
            for (const x of [[-w / 2 + 0.01, -w / 2 + 0.03], [w / 2 - 0.03, w / 2 - 0.01]] as Span[]) board(s, x, [leg - 0.02, leg], inset(z, 0.03));
        }
        m.group({at: [0, leg, 0]}, () => {
            const g = cubeGrid(w, top);
            board(body, all, [0, K_OUT], z, r);
            board(body, all, [top - K_OUT, top], z, r);
            for (const q of [[-w / 2, -w / 2 + K_OUT], [w / 2 - K_OUT, w / 2]] as Span[]) board(body, q, inset([0, top], K_OUT), z, r);
            g.x.slice(1).forEach(q => board(body, [q[0] - K_IN, q[0]], inset([0, top], K_OUT), inset(z, 0.002)));
            g.y.slice(1).forEach(q => g.x.forEach(c => board(body, c, [q[0] - K_IN, q[0]], inset(z, 0.002))));
            g.y.forEach((y, j) => g.x.forEach((x, i) => {
                const seed = j * 7 + i * 3 + 1, cube = y[1] - y[0] > 0.28;
                const here = cube && (p.where === 'all' || (p.where === 'bottom' ? j === 0 : (i + j) % 2 === 0));
                const kind = !here ? 'none' : p.inserts === 'mixed' ? ['doors', 'none', 'drawers', 'boxes', 'none'][(i * 2 + j * 3) % 5]! : String(p.inserts);
                const zf = z[1] - 0.022, o: FrontOpts = {handle: 'knob', t: 0.016, gap: 0.004};
                if (kind === 'doors') front(m, x, y, zf, {...o, pull: i % 2 ? 'left' : 'right', grip: 'high'});
                else if (kind === 'drawers') drawers(m, x, y, zf, [1, 1], o);
                else if (kind === 'shelves') board(body, x, [(y[0] + y[1]) / 2 - 0.006, (y[0] + y[1]) / 2 + 0.006], inset(z, 0.01));
                else if (kind === 'cloth') fabricBox(m, 'cloth', inset(x, 0.004), [y[0], y[0] + Math.min(0.33, y[1] - y[0] - 0.004)], [z[0] + 0.004, z[1] - 0.012]);
                else if (kind === 'boxes') {
                    const s = m.slot('basket'), q = inset(x, 0.008), yy: Span = [y[0], y[0] + 0.3], f = z[1] - 0.02;
                    // a woven basket: rows of thick bands around an open box
                    const rows = w * h > 1.3 ? 3 : 6;
                    split(yy, rows).forEach((b, k) => {
                        board(s, q, [b[0] + 0.001, b[1] - 0.001], [f - 0.014 - (k % 2) * 0.002, f - (k % 2) * 0.002], rows > 3 ? 0.004 : 0);
                    });
                    for (const e of [[q[0], q[0] + 0.012], [q[1] - 0.012, q[1]]] as Span[]) board(s, e, yy, [z[0] + 0.03, f - 0.014]);
                    board(s, q, [yy[0], yy[0] + 0.2], [z[0] + 0.03, f - 0.014]);
                } else if (p.books && cube && (seed * 5) % 4) books(m, DECO, x, y, z[1] - 0.06, seed, 0.7);
            }));
        });
        return m.parts();
    },
    symbol({w, d, h}, p) {
        const g = cubeGrid(w, h - (p.legs ? 0.18 : 0)), s = new Plan().body(rectPath(0, 0, w, d));
        for (const q of g.x.slice(1)) s.line(linePath([q[0] - K_IN / 2, -d / 2], [q[0] - K_IN / 2, d / 2]));
        return s.paths;
    },
};

/* ---------- TV bench, chests, small shelves and tables, armchair ---------- */

const mediaBench: ItemType = {
    id: 'media-bench', name: {de: 'TV-Bank und Schrank, modular', en: 'Modular TV bench and cabinet'}, category: 'media',
    keywords: ['tv-bank', 'lowboard', 'sideboard', 'tv', 'schrank'],
    size: {w: 1.8, d: 0.42, h: 0.38},
    sizes: [...[0.6, 1.2, 1.8, 2.4].map(w => preset(w, 0.42, 0.38)), ...[0.6, 1.2, 1.8].map(w => preset(w, 0.42, 0.64)), ...[0.6, 1.2, 1.8].map(w => preset(w, 0.42, 1.92)),
        preset(0.6, 0.22, 0.38), preset(0.6, 0.22, 0.64), preset(1.2, 0.22, 0.64)],
    min: {w: 0.6, d: 0.2, h: 0.38}, max: {w: 3.6, d: 0.42, h: 1.92}, mount: 'floor', snapBack: true, surface: 1,
    params: [
        choice('fronts', 'Fronten', 'Fronts', {doors: ['Türen', 'Doors'], drawers: ['Schubladen', 'Drawers'], glass: ['Glastüren', 'Glass doors'], middle: ['Mitte offen', 'Open middle'], none: ['Offen', 'Open']}, 'middle'),
        handleParam('none'), flag('legs', 'Auf Füßen', 'On legs'),
    ],
    slots: slots('body', 'front', 'glass', 'handle', 'legs'),
    build({w, d, h}, p) {
        const m = new Model(), leg = p.legs ? 0.1 : 0, n = Math.max(1, Math.round(w / 0.6)), kind = String(p.fronts);
        const z: Span = [-d / 2, d / 2 - (kind === 'none' ? 0 : 0.02)], x = split([-w / 2, w / 2], n), rows = Math.max(1, Math.round((h - leg) / 0.36));
        if (leg) for (const q of [-1, 1]) for (const e of [z[0] + 0.05, z[1] - 0.05]) m.slot('legs').cylinder([q * (w / 2 - 0.06), 0, e], 0.012, leg, {top: 0.016});
        x.forEach((q, i) => {
            const inner = carcass(m, 'body', q, [leg, h], z, {r: 0.001});
            const open = kind === 'none' || (kind === 'middle' && n > 1 && i > 0 && i < n - 1);
            if (open || kind === 'glass') split(inner.y, open && rows === 1 ? 2 : rows).slice(1).forEach(y => board(m.slot('body'), inner.x, [y[0] - 0.009, y[0] + 0.009], inset(inner.z, 0.01)));
            if (open) return;
            const o: FrontOpts = {handle: p.handle as HandleKind, gap: 0.004};
            if (kind === 'drawers') drawers(m, q, [leg, h], z[1] + 0.002, h > 1 ? [3, 1, 1] : Array<number>(Math.max(1, Math.round((h - leg) / 0.32))).fill(1), o);
            else front(m, q, [leg, h], z[1] + 0.002, {...o, style: kind === 'glass' ? 'glass' : 'flat', pull: i % 2 ? 'left' : 'right', grip: h > 1 ? 'mid' : 'high'});
        });
        return m.parts();
    },
    symbol: ({w, d}) => unitSymbol(w, d, Math.max(1, Math.round(w / 0.6)), 0.02),
};
function unitSymbol(w: number, d: number, n: number, frontDepth: number): PlanPath[] {
    const s = new Plan().body(rectPath(0, 0, w, d));
    if (frontDepth) s.line(linePath([-w / 2, d / 2 - frontDepth], [w / 2, d / 2 - frontDepth]));
    for (const q of split([-w / 2, w / 2], n).slice(1)) s.line(linePath([q[0], -d / 2], [q[0], d / 2]));
    return s.paths;
}

const plainChest: ItemType = {
    id: 'chest-plain', name: {de: 'Kommode, grifflos', en: 'Chest of drawers, handleless'}, category: 'sleeping',
    keywords: ['kommode', 'schubladen', 'chest', 'drawers', 'dresser', 'nachttisch'],
    size: {w: 0.8, d: 0.48, h: 1}, sizes: [preset(0.4, 0.48, 0.55), preset(0.8, 0.48, 0.78), preset(0.8, 0.48, 1), preset(0.8, 0.48, 1.23), preset(1.6, 0.48, 0.78)],
    min: {w: 0.4, d: 0.4, h: 0.4}, max: {w: 2.4, d: 0.6, h: 1.4}, mount: 'floor', snapBack: true, surface: 1,
    slots: slots('body', 'front'),
    build({w, d, h}) {
        const m = new Model(), cols = Math.max(1, Math.round(w / 0.85)), rows = Math.max(1, Math.round((h - 0.08) / 0.235)), s = m.slot('body');
        const t = 0.03, z: Span = [-d / 2, d / 2], ix = inset([-w / 2, w / 2], t);
        // sides and top run past the fronts, which are gripped by their upper edge
        for (const q of [[-w / 2, ix[0]], [ix[1], w / 2]] as Span[]) board(s, q, [0, h - t], z, 0.001);
        board(s, [-w / 2, w / 2], [h - t, h], z, 0.0015);
        board(s, ix, [0.05, h - t], [z[0], z[0] + 0.006]);
        board(s, ix, [0, 0.05], [z[1] - 0.03, z[1] - 0.012]);
        split(ix, cols).forEach((x, c) => {
            if (c) board(s, [x[0] - 0.01, x[0] + 0.01], [0.05, h - t], [z[0], z[1] - 0.03]);
            split([0.05, h - t - 0.008], rows).forEach((y, r) => {
                const small = r === rows - 1 && rows > 4 && cols === 1;
                for (const q of small ? split(x, 2) : [x]) {
                    front(m, q, [y[0], y[1] - 0.014], z[1] - 0.022, {gap: 0.004});
                    joint(m, q, [y[1] - 0.03, y[1] + 0.002], z[1] - 0.026);
                }
            });
        });
        return m.parts();
    },
    symbol: ({w, d}) => unitSymbol(w, d, Math.max(1, Math.round(w / 0.85)), 0.02),
};

const countryChest: ItemType = {
    id: 'chest-country', name: {de: 'Kommode, Landhausstil', en: 'Chest of drawers, country style'}, category: 'sleeping',
    keywords: ['kommode', 'landhaus', 'schubladen', 'chest', 'dresser'],
    size: {w: 1.6, d: 0.5, h: 0.96}, sizes: [preset(1.08, 0.5, 0.96), preset(1.08, 0.5, 1.31), preset(1.6, 0.5, 0.96)],
    min: {w: 0.5, d: 0.35, h: 0.5}, max: {w: 2.2, d: 0.6, h: 1.5}, mount: 'floor', snapBack: true, surface: 1,
    slots: slots('body', 'front', {top: WHITE, handle: BLACK}),
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), post = 0.045, foot = 0.13, top = h - 0.022, z: Span = [-d / 2 + 0.01, d / 2 - 0.02];
        m.slot('top').slab([0, top, 0], [w, 0.022, d], {corner: 0.008, r: 0.006});
        const bx: Span = [-w / 2 + 0.02, w / 2 - 0.02];
        for (const x of [bx[0], bx[1] - post]) for (const q of [z[0], z[1] - post]) board(s, [x, x + post], [0, top], [q, q + post], 0.003);
        const ix = inset(bx, post);
        for (const q of [[bx[0] + 0.008, bx[0] + 0.026], [bx[1] - 0.026, bx[1] - 0.008]] as Span[]) board(s, q, [foot, top], inset(z, post));
        board(s, ix, [foot, top], [z[0], z[0] + 0.01]);
        const cols = w > 1.3 ? 2 : 1, bar = 0.022, rows = Math.max(1, Math.round((h - 0.2) / 0.25));
        // a frame of rails, the fronts lie inside it; the uppermost row is narrower
        const heights = [...Array<number>(rows - 1).fill(1.35), 1], sum = heights.reduce((a, b) => a + b), room = top - foot - bar * (rows + 1);
        let y = foot;
        board(s, ix, [y, y += bar], [z[1] - 0.03, z[1] - 0.002], 0.001);
        heights.forEach((share, r) => {
            const hh = room * share / sum, n = r === rows - 1 && cols === 1 ? 2 : r === rows - 1 ? 4 : cols;
            split(ix, n, bar).forEach((x, k) => {
                if (k) board(s, [x[0] - bar, x[0]], [y, y + hh], [z[1] - 0.03, z[1] - 0.002]);
                const c = (x[0] + x[1]) / 2, off = n <= 2 && x[1] - x[0] > 0.5 ? (x[1] - x[0]) * 0.27 : 0, fy: Span = inset([y, y + hh], 0.0015);
                joint(m, x, [y, y + hh], z[1] - 0.007);
                board(m.slot('front'), inset(x, 0.0015), fy, [z[1] - 0.024, z[1] - 0.006], 0.002);
                for (const q of off ? [-off, off] : [0]) m.slot('handle').handle([c + q, (fy[0] + fy[1]) / 2, z[1] - 0.006], 'knob');
            });
            y += hh;
            board(s, ix, [y, y += bar], [z[1] - 0.03, z[1] - 0.002], 0.001);
        });
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(rectPath(0, 0, w - 0.05, d - 0.05)).paths,
};

const sideTable: ItemType = {
    id: 'table-side-square', name: {de: 'Beistelltisch, quadratisch', en: 'Side table, square'}, category: 'living',
    keywords: ['couchtisch', 'beistelltisch', 'coffee table', 'side table'],
    size: {w: 0.55, d: 0.55, h: 0.45}, sizes: [preset(0.55, 0.55, 0.45), preset(0.9, 0.55, 0.45)],
    min: {w: 0.35, d: 0.35, h: 0.3}, max: {w: 1.4, d: 0.9, h: 0.75}, mount: 'floor', surface: 1,
    slots: slots({top: WHITE, legs: WHITE}),
    build({w, d, h}) {
        const m = new Model();
        m.slot('top').box([0, h - 0.05, 0], [w, 0.05, d], {r: 0.002});
        for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('legs').box([x * (w / 2 - 0.025), 0, z * (d / 2 - 0.025)], [0.05, h - 0.05, 0.05], {r: 0.002});
        // the coffee table has a shelf below
        if (w > 0.7) m.slot('top').box([0, 0.14, 0], [w - 0.1, 0.016, d - 0.02], {r: 0.002});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(...[-1, 1].flatMap(x => [-1, 1].map(y => rectPath(x * (w / 2 - 0.025), y * (d / 2 - 0.025), 0.05, 0.05)))).paths,
};
const floatingShelf: ItemType = {
    id: 'wall-shelf-floating', name: {de: 'Wandboard, schwebend', en: 'Floating wall shelf'}, category: 'living',
    keywords: ['wandboard', 'wandregal', 'wall shelf'],
    size: {w: 1.1, d: 0.26, h: 0.05}, sizes: [preset(1.1, 0.26, 0.05), preset(1.9, 0.26, 0.05), preset(1.9, 0.3, 0.05)],
    min: {w: 0.3, d: 0.15, h: 0.03}, max: {w: 2.5, d: 0.35, h: 0.08}, mount: 'wall', snapBack: true, elevation: 1.4, surface: 1,
    slots: slots({top: WHITE}),
    build({w, d, h}) {
        const m = new Model();
        m.slot('top').box([0, 0, 0], [w, h, d], {r: 0.002});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).paths,
};

const pineShelf: ItemType = {
    id: 'shelf-pine', name: {de: 'Kiefernregal', en: 'Pine shelving unit'}, category: 'storage',
    keywords: ['regal', 'kiefer', 'keller', 'vorrat', 'pine', 'shelf'],
    size: {w: 0.89, d: 0.3, h: 1.79},
    sizes: [preset(0.89, 0.3, 1.24), preset(0.89, 0.3, 1.79), preset(0.89, 0.3, 2.26), preset(0.89, 0.5, 1.79), preset(1.74, 0.3, 1.79), preset(1.74, 0.5, 1.79), preset(2.59, 0.3, 1.79)],
    min: {w: 0.48, d: 0.3, h: 1.24}, max: {w: 4.3, d: 0.5, h: 2.26}, mount: 'floor', snapBack: true, surface: 1,
    slots: slots({body: PINE, metal: STEEL}),
    build({w, d, h}) {
        const m = new Model(), s = m.slot('body'), n = Math.max(1, Math.round((w - 0.04) / 0.85)), pw = 0.032, pd = 0.044;
        const xs = Array.from({length: n + 1}, (_, i) => -w / 2 + pw / 2 + i * (w - pw) / n);
        for (const x of xs) {
            for (const z of [-1, 1]) board(s, [x - pw / 2, x + pw / 2], [0, h], z < 0 ? [-d / 2, -d / 2 + pd] : [d / 2 - pd, d / 2], 0.002);
            for (const y of [0.1, h * 0.36, h * 0.66, h - 0.1]) board(s, [x - pw / 2 + 0.006, x + pw / 2 - 0.006], [y - 0.02, y + 0.02], inset([-d / 2, d / 2], pd));
        }
        const rows = Math.round(h / 0.4), planks = d > 0.4 ? 5 : 3;
        for (let i = 0; i < n; i++) {
            const x: Span = [xs[i]! + pw / 2 + 0.002, xs[i + 1]! - pw / 2 - 0.002];
            for (const q of split([0.14, h - 0.05], rows - 1).map(r => r[0]).concat(h - 0.05)) for (const z of split(inset([-d / 2, d / 2], 0.004), planks, 0.002)) board(s, x, [q - 0.018, q], z);
            // the steel cross at the back
            for (const f of [-1, 1]) m.slot('metal').tube([[f < 0 ? x[0] : x[1], h * 0.25, -d / 2 + 0.006], [f < 0 ? x[1] : x[0], h * 0.75, -d / 2 + 0.006]], 0.003, {sides: 4});
        }
        return m.parts();
    },
    symbol: ({w, d}) => unitSymbol(w, d, Math.max(1, Math.round((w - 0.04) / 0.85)), 0),
};

const bentwoodArmchair: ItemType = {
    id: 'armchair-bentwood', name: {de: 'Schwingsessel', en: 'Bentwood armchair'}, category: 'living',
    keywords: ['sessel', 'schwingsessel', 'armchair', 'lesesessel'],
    size: {w: 0.68, d: 0.82, h: 1}, sizes: [preset(0.68, 0.82, 1)], resize: {w: false, d: false, h: false}, mount: 'floor',
    slots: [{id: 'frame', label: {de: 'Gestell', en: 'Frame'}, finish: OAK}, {id: 'fabric', label: {de: 'Polster', en: 'Cushion'}, finish: {material: 'fabric', color: '#d9d2c3'}}],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('frame'), side = w / 2 - 0.03;
        for (const x of [-side, side]) {
            // one bent strip: along the floor, up at the front and back as the armrest
            s.bar(roundPath([[x, 0.012, -d / 2 + 0.05], [x, 0.012, d / 2 - 0.06], [x, 0.54, d / 2 - 0.11], [x, 0.5, -d / 2 + 0.16]], 0.11, 7), 0.06, 0.024, {crease: 50});
        }
        // the seat's strips run from the front edge up to the head, the cushion follows them
        const line = roundPath([[0, 0.36, d / 2 - 0.02], [0, 0.29, -0.13], [0, h - 0.045, -d / 2 + 0.035]], 0.26, 10);
        for (const x of [-0.235, 0.235]) s.bar(line.map(q => [x, q[1], q[2]]), 0.045, 0.02, {crease: 50});
        for (const [y, z] of [[0.34, d / 2 - 0.14], [0.45, -0.21], [0.76, -0.31]] as Span[]) board(s, [-side, side], [y - 0.045, y], [z - 0.012, z + 0.012], 0.003);
        const across = (x: number) => 0.02 + 0.05 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x) * 2, 6)));
        const legs = line.slice(1).map((q, i) => Math.hypot(q[1] - line[i]![1], q[2] - line[i]![2])), length = legs.reduce((q, r) => q + r, 0);
        const on = (v: number): Span => {
            let rest = Math.min(1, Math.max(0, v)) * length, i = 0;
            while (i < legs.length - 1 && rest > legs[i]!) rest -= legs[i++]!;
            const t = rest / legs[i]!;
            return [line[i]![1] + (line[i + 1]![1] - line[i]![1]) * t, line[i]![2] + (line[i + 1]![2] - line[i]![2]) * t];
        };
        m.slot('fabric').surface(12, 48, (u, v) => {
            const q = on(v), a = on(v - 0.04), b = on(v + 0.04), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const rib = 0.01 * Math.abs(Math.sin(v * Math.PI * 7)), end = Math.min(1, Math.min(v, 1 - v) * 18);
            const t = 0.012 + (across(u - 0.5) + rib) * Math.sqrt(end);
            return [(0.5 - u) * 0.54, q[0] - (b[1] - a[1]) / l * t, q[1] + (b[0] - a[0]) / l * t];
        }, {thickness: 0.03});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.05)).soft(rectPath(0, 0.02, w - 0.14, d - 0.1, 0.05)).line(linePath([-w / 2 + 0.07, -d / 2 + 0.24], [w / 2 - 0.07, -d / 2 + 0.24])).paths,
};

export const modular: ItemType[] = [
    wardrobe, wardrobeCorner, bookcase, bookcaseCorner, cubeShelf, mediaBench, plainChest, countryChest, sideTable, floatingShelf, pineShelf, bentwoodArmchair,
].map(x => ({...x, flatpack: true}));

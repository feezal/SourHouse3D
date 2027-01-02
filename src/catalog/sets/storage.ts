// Storage without a brand: wardrobes, chests, sideboards, shelves, the hall, the cellar.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, SlotSpec} from '../types.ts';
import {Model, Plan, ellipsePath, linePath, metal, painted, plastic, rectPath, roundPath, wood} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import {
    BLACK, BOOKS, DECO, GLASS, FRONT, FRONT_STYLES, OAK, WHITE, board, books, carcass, choice, doors, drawers, flag, front, handleParam, inset, random, shares, slots, split,
} from '../kit/cabinet.ts';
import type {FrontOpts, FrontStyle, HandleKind, Span} from '../kit/cabinet.ts';
import {CLOTHES, HANGERS, WEAR, dressHooks, fillOn, hookSymbol} from '../kit/clothes.ts';
import type {Choice, Fill, Wardrobe, Wear} from '../kit/clothes.ts';
import {fabricBox} from './modular.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const floor = {category: 'storage', mount: 'floor', snapBack: true} as const;
/** whole centimetres, as the shops name them (201 for 201.2); the size itself is exact */
const cm = (n: number): string => String(Math.round(n * 100));
const sizes = (d: number, h: number, ...w: number[]): NonNullable<ItemType['sizes']> => w.map(x => ({label: `${cm(x)} × ${cm(d)} × ${cm(h)}`, size: {w: x, d, h}}));
/** ready-made pieces that are more than a size */
const kitted = (...list: [string, string, ItemSize, Params][]): NonNullable<ItemType['sizes']> => list.map(([de, en, size, params]) => ({label: {de, en}, size, params}));
const look = (p: Params): FrontOpts => ({style: p.front as FrontStyle, handle: p.handle as HandleKind});
const count = (id: string, de: string, en: string, value: number, min: number, max: number) => ({id, label: {de, en}, type: 'number' as const, default: value, min, max, step: 1});
const plan = ({w, d}: ItemSize, cells = 1, frontDepth: number = FRONT) => {
    const s = new Plan().body(rectPath(0, 0, w, d));
    if (frontDepth) s.line(linePath([-w / 2, d / 2 - frontDepth], [w / 2, d / 2 - frontDepth]));
    for (const q of split([-w / 2, w / 2], cells).slice(1)) s.line(linePath([q[0], -d / 2], [q[0], d / 2 - frontDepth]));
    return s.paths;
};
const LEGS = choice('base', 'Unterbau', 'Base', {legs: ['Füße', 'Legs'], plinth: ['Sockel', 'Plinth'], metal: ['Metallgestell', 'Metal frame']});
/** Legs, plinth or frame below a cabinet; returns the height it takes. */
function under(m: Model, {w, d}: ItemSize, kind: string, leg = 0.14): number {
    if (kind === 'plinth') {
        board(m.slot('body'), inset([-w / 2, w / 2], 0.01), [0, 0.06], [-d / 2 + 0.01, d / 2 - 0.05]);
        return 0.06;
    }
    const s = m.slot('legs'), [x, z] = [w / 2 - 0.07, d / 2 - 0.06];
    if (kind === 'metal') {
        for (const q of [-1, 1]) s.bar([[q * (x + 0.05), 0.008, -z], [q * (x + 0.05), 0.008, z]], 0.02, 0.016).box([q * (x + 0.05), 0, -z], [0.02, leg, 0.02], {r: 0.001}).box([q * (x + 0.05), 0, z], [0.02, leg, 0.02], {r: 0.001});
        for (const q of [-1, 1]) board(s, inset([-w / 2, w / 2], 0.03), [leg - 0.02, leg], [q * z - 0.01, q * z + 0.01]);
        return leg;
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) s.leg([a * x, leg, b * z], [a * (x + 0.035), 0, b * (z + 0.02)], 0.018, 0.011);
    if (w > 1.7) for (const b of [-1, 1]) s.leg([0, leg, b * z], [0, 0, b * (z + 0.02)], 0.018, 0.011);
    return leg;
}

const wardrobe: ItemType = {
    ...floor, category: 'sleeping', id: 'wardrobe', name: {de: 'Kleiderschrank', en: 'Wardrobe'}, keywords: ['schrank', 'schlafzimmer', 'wardrobe', 'closet', 'schwebetürenschrank'],
    size: {w: 1.8, d: 0.6, h: 2.1}, flatpack: true, sizes: [...sizes(0.6, 2.1, 0.9, 1.35, 1.8, 2.25, 2.7), ...kitted(['117 × 50 × 190, Spiegel', '117 × 50 × 190, mirror', {w: 1.17, d: 0.5, h: 1.9}, {doors: 'hinged', mirror: 'middle'}])], min: {w: 0.45, d: 0.4, h: 1.5}, max: {w: 4, d: 0.8, h: 2.8}, surface: 1,
    params: [choice('doors', 'Türen', 'Doors', {hinged: ['Drehtüren', 'Hinged'], sliding: ['Schwebetüren', 'Sliding']}), choice('front', 'Front', 'Front', {flat: ['Glatt', 'Flat'], frame: ['Rahmen', 'Framed']}),
        choice('mirror', 'Spiegel', 'Mirror', {none: ['Ohne', 'None'], middle: ['Mitte', 'Middle'], all: ['Alle Türen', 'All doors']}), handleParam('bar')],
    slots: slots('body', 'front', 'handle', 'mirror', 'metal'),
    build({w, d, h}, p) {
        const m = new Model(), sliding = p.doors === 'sliding', dd = sliding ? 0.07 : FRONT + 0.002, z = d / 2 - dd, x: Span = [-w / 2, w / 2], top = h - 0.035;
        board(m.slot('body'), x, [top, h], [-d / 2, d / 2], 0.002);
        board(m.slot('body'), x, [0.07, top], [-d / 2, z], 0.001);
        board(m.slot('body'), inset(x, 0.02), [0, 0.07], [-d / 2 + 0.02, z - 0.02]);
        const n = sliding ? Math.max(2, Math.round(w / 0.95)) : Math.max(1, Math.round(w / 0.46)), y: Span = [0.06, top - 0.002];
        split(x, n).forEach((q, i) => {
            const mid = Math.abs(i - (n - 1) / 2) < (n % 2 ? 0.4 : 1), glass = p.mirror === 'all' || (p.mirror === 'middle' && mid);
            const o: FrontOpts = {...look(p), length: 0.3, ...(glass ? {style: 'mirror'} : {})};
            if (sliding) {
                const over: Span = [q[0] - (i ? 0.02 : 0), q[1] + (i < n - 1 ? 0.02 : 0)];
                front(m, over, y, z + (i % 2 ? 0.034 : 0.006), {...o, handle: 'none', t: 0.024, gap: 0});
                for (const e of [[over[0], over[0] + 0.018], [over[1] - 0.018, over[1]]] as Span[]) board(m.slot('metal'), e, y, [z + (i % 2 ? 0.036 : 0.008), z + (i % 2 ? 0.0605 : 0.0325)]);
            } else front(m, q, y, z + 0.002, {...o, pull: n % 2 && i === n - 1 ? 'left' : i % 2 ? 'left' : 'right'});
        });
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const f = d / 2 - (p.doors === 'sliding' ? 0.07 : 0.02), s = new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, f], [w / 2, f]), linePath([-w / 2 + 0.04, -0.01], [w / 2 - 0.04, -0.01]));
        for (let x = -w / 2 + 0.12; x < w / 2 - 0.08; x += 0.16) s.line(linePath([x - 0.012, -d * 0.32], [x + 0.012, d * 0.28]));
        return s.paths;
    },
};

const chest: ItemType = {
    ...floor, id: 'chest-of-drawers', name: {de: 'Kommode', en: 'Chest of drawers'}, keywords: ['kommode', 'schubladen', 'dresser', 'drawers'], surface: 1,
    size: {w: 0.9, d: 0.42, h: 0.85}, sizes: [...sizes(0.42, 0.85, 0.6, 0.9, 1.2), ...sizes(0.42, 1.15, 0.6)], min: {w: 0.3, d: 0.3, h: 0.4}, max: {w: 2, d: 0.6, h: 1.5},
    params: [count('rows', 'Schubladen übereinander', 'Rows of drawers', 4, 1, 7), frontParamOf('flat', 'frame'), LEGS, handleParam('knob')], slots: slots('body', 'front', 'handle', {legs: OAK}, 'top'),
    build(size, p) {
        const m = new Model(), {w, d, h} = size, y0 = under(m, size, String(p.base)), z = d / 2 - 0.004 - FRONT, top = h - 0.02, x: Span = [-w / 2, w / 2], cols = w > 1.05 ? 2 : 1;
        m.slot('top').box([0, top, 0], [w, 0.02, d], {r: 0.002});
        board(m.slot('body'), x, [y0, top], [-d / 2, z - 0.001], 0.001);
        for (const c of split(x, cols)) for (const y of split([y0, top], Math.round(Number(p.rows)))) {
            const o: FrontOpts = {...look(p), pull: 'middle'}, wide = c[1] - c[0] > 0.65 && p.handle === 'knob';
            front(m, c, y, z, {...o, handle: wide ? 'none' : (o.handle ?? 'none')});
            if (wide) for (const q of [-0.27, 0.27]) m.slot('handle').handle([(c[0] + c[1]) / 2 + q * (c[1] - c[0]), (y[0] + y[1]) / 2, z + FRONT], 'knob');
        }
        return m.parts();
    },
    symbol: size => plan(size, size.w > 1.05 ? 2 : 1),
};
function frontParamOf(...keys: string[]) {
    return choice('front', 'Front', 'Front', Object.fromEntries(keys.map(k => [k, FRONT_STYLES[k]!])));
}

/** Sideboard, highboard and glass cabinet are one thing in three heights. */
function board3(id: string, name: ItemType['name'], keywords: string[], size: ItemSize, more: Partial<ItemType>, layout: string): ItemType {
    return {
        ...floor, category: 'living', id, name, keywords, size, min: {w: 0.4, d: 0.3, h: 0.4}, max: {w: 3, d: 0.6, h: 2.2}, surface: 1,
        params: [choice('layout', 'Aufteilung', 'Layout', {
            mixed: ['Türen und Schubladen', 'Doors and drawers'], doors: ['Türen', 'Doors'], drawers: ['Schubladen', 'Drawers'], glass: ['Glas in der Mitte', 'Glass in the middle'], vitrine: ['Alles Glas', 'All glass'],
        }, layout), frontParamOf('flat', 'frame'), LEGS, handleParam('edge')],
        slots: slots({body: OAK}, 'front', 'handle', {legs: BLACK}, 'glass').concat(BOOKS),
        build(s, p) {
            const m = new Model(), {w, d, h} = s, y0 = under(m, s, String(p.base), h > 1.6 ? 0.1 : 0.15), z = d / 2 - FRONT, t = 0.022, x: Span = [-w / 2, w / 2], kind = String(p.layout);
            const inner = carcass(m, 'body', x, [y0, h], [-d / 2, d / 2], {t, r: 0.0015}), n = Math.max(1, Math.round((inner.x[1] - inner.x[0]) / 0.52)), o = look(p);
            split(inner.x, n).forEach((q, i) => {
                const mid = n > 2 ? i > 0 && i < n - 1 : i === n - 1, glass = kind === 'vitrine' || (kind === 'glass' && (n < 3 || mid));
                if (i) board(m.slot('body'), [q[0] - 0.009, q[0] + 0.009], inner.y, [-d / 2 + 0.012, z - 0.002]);
                const c: Span = [q[0], q[1]], pull = i % 2 ? 'left' as const : 'right' as const;
                if (glass) {
                    const rows = Math.max(1, Math.round((inner.y[1] - inner.y[0]) / 0.36));
                    split(inner.y, rows).forEach((y, k) => {
                        if (k) board(m.slot('body'), c, [y[0] - 0.008, y[0] + 0.008], [-d / 2 + 0.012, z - 0.02]);
                        if ((k + i) % 2) books(m, DECO, inset(c, 0.012), [y[0] + 0.008, y[1]], z - 0.06, i * 7 + k, 0.5, w * h > 2 ? 2.2 : 1);
                        else vases(m, c, y[0] + (k ? 0.008 : 0), 0, i * 5 + k, y[1] - y[0]);
                    });
                    front(m, c, inner.y, z, {...o, style: 'glass', pull, grip: h > 1.3 ? 'mid' : 'high'});
                } else if (kind === 'drawers' || (kind === 'mixed' && mid)) drawers(m, c, inner.y, z, Array<number>(Math.max(2, Math.round((h - y0) / 0.24))).fill(1), {...o, pull: p.handle === 'edge' ? 'top' : 'middle', length: 0.18});
                else front(m, c, inner.y, z, {...o, pull, grip: h > 1.3 ? 'mid' : 'high'});
            });
            return m.parts();
        },
        symbol: s => plan(s, Math.max(1, Math.round((s.w - 0.044) / 0.52))), ...more,
    };
}
/** A few vases and bowls on a shelf. */
function vases(m: Model, x: Span, y: number, z: number, seed: number, room: number): void {
    const rnd = random(seed), n = 1 + Math.floor(rnd() * 2);
    split(inset(x, 0.05), n).forEach((q, i) => {
        const h = Math.min(room * 0.7, 0.1 + rnd() * 0.12), r = Math.min(0.07, h * 0.4, (q[1] - q[0]) * 0.4);
        m.slot(DECO[(seed + i) % 3]!).lathe([(q[0] + q[1]) / 2, y, z], [[0, 0], [r * 0.6, 0], [r, h * 0.35], [r * 0.85, h * 0.6], [r * 0.4, h * 0.88], [r * 0.5, h], [r * 0.42, h], [r * 0.32, h * 0.88], [0, h * 0.8]], {seg: 12, crease: 50});
    });
}
const sideboard = board3('sideboard', {de: 'Sideboard', en: 'Sideboard'}, ['anrichte', 'kommode', 'wohnzimmer', 'buffet', 'sideboard'], {w: 1.6, d: 0.42, h: 0.75}, {
    flatpack: true, max: {w: 3, d: 0.6, h: 1.1}, sizes: [...sizes(0.42, 0.75, 1.2, 1.6, 2, 2.4), ...kitted(
        ['140 × 37 × 75, schlicht', '140 × 37 × 75, plain', {w: 1.4, d: 0.37, h: 0.75}, {layout: 'mixed', front: 'flat', base: 'plinth', handle: 'none'}],
        ['157 × 47 × 88, Landhaus', '157 × 47 × 88, country', {w: 1.57, d: 0.47, h: 0.88}, {layout: 'mixed', front: 'frame', base: 'legs', handle: 'knob'}])],
}, 'mixed');
const highboard = board3('highboard', {de: 'Highboard', en: 'Highboard'}, ['anrichte', 'vitrine', 'wohnzimmer', 'highboard'], {w: 1.1, d: 0.42, h: 1.35}, {sizes: sizes(0.42, 1.35, 0.6, 1.1, 1.6), max: {w: 2, d: 0.6, h: 1.6}}, 'glass');
const vitrine = board3('display-cabinet', {de: 'Vitrine', en: 'Display cabinet'}, ['glasschrank', 'geschirr', 'esszimmer', 'vitrine', 'cabinet'], {w: 0.95, d: 0.4, h: 1.95}, {flatpack: true, sizes: [...sizes(0.4, 1.95, 0.55, 0.95), ...kitted(['57 × 47 × 150, Metall', '57 × 47 × 150, metal', {w: 0.57, d: 0.47, h: 1.5}, {layout: 'vitrine', make: 'metal', base: 'legs', handle: 'knob'}])],
    max: {w: 1.6, d: 0.6, h: 2.3},
}, 'vitrine');
vitrine.params!.push(choice('make', 'Bauart', 'Made of', {wood: ['Holz', 'Wood'], metal: ['Metall', 'Metal']}));
vitrine.wears = (p): Record<string, Finish> => (p['make'] === 'metal' ? {body: painted('#3c4643'), front: painted('#3c4643'), handle: painted('#3c4643')} : {});

const bookcase: ItemType = {
    ...floor, category: 'living', id: 'bookcase', name: {de: 'Bücherregal', en: 'Bookcase'}, keywords: ['regal', 'bücher', 'wohnwand', 'shelf', 'raumteiler'], size: {w: 1.2, d: 0.32, h: 2}, sizes: sizes(0.32, 2, 0.6, 0.9, 1.2, 1.8, 2.4),
    min: {w: 0.3, d: 0.18, h: 0.5}, max: {w: 4, d: 0.5, h: 2.8}, surface: 1,
    params: [count('rows', 'Fächer übereinander', 'Shelves', 5, 1, 9), flag('back', 'Rückwand', 'Back', true), flag('books', 'Mit Büchern', 'With books', true)], slots: [...slots({body: OAK}), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), t = 0.024, inner = carcass(m, 'body', [-w / 2, w / 2], [0, h], [-d / 2, d / 2], {t, r: 0.0015, back: p.back ? 'body' : false}), n = Math.max(1, Math.round(w / 0.75)), rnd = random(5);
        const cells = split(inner.x, n);
        cells.slice(1).forEach(q => board(m.slot('body'), [q[0] - t / 2, q[0] + t / 2], inner.y, [-d / 2 + 0.012, d / 2 - 0.002]));
        split(inner.y, Math.round(Number(p.rows))).forEach((y, k) => cells.forEach((q, i) => {
            const c: Span = [q[0] + (i ? t / 2 : 0), q[1] - (i < n - 1 ? t / 2 : 0)];
            if (k) board(m.slot('body'), c, [y[0] - t / 2, y[0] + t / 2], [-d / 2 + 0.012, d / 2 - 0.002]);
            const from = y[0] + (k ? t / 2 : 0);
            if (!p.books || y[1] - from < 0.14) return;
            const many = w * h > 3.5;
            if (rnd() < 0.72) books(m, DECO, c, [from, y[1] - t / 2], d / 2 - 0.05, k * 9 + i, many ? 0.55 : 0.75, many ? 1.9 : 1.1);
            else vases(m, c, from, 0, k * 5 + i, y[1] - from);
        }));
        return m.parts();
    },
    symbol: size => plan(size, Math.max(1, Math.round(size.w / 0.75)), 0),
};
const wallShelf: ItemType = {
    category: 'storage', mount: 'wall', snapBack: true, id: 'wall-shelf', name: {de: 'Wandregal', en: 'Wall shelf'}, keywords: ['regal', 'wandboard', 'gewürzregal', 'shelf'], size: {w: 0.9, d: 0.22, h: 0.7}, min: {w: 0.2, d: 0.1, h: 0.025}, max: {w: 3, d: 0.4, h: 1.8}, elevation: 1.2, surface: 1,
    params: [count('boards', 'Böden', 'Boards', 3, 1, 6), choice('hold', 'Halterung', 'Brackets', {hidden: ['Unsichtbar', 'Hidden'], metal: ['Metallwinkel', 'Metal brackets'], side: ['Seitenteile', 'Side panels']}), flag('books', 'Mit Büchern', 'With books')], slots: [...slots('top', {metal: BLACK}), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), t = Math.min(0.024, h), n = h < 0.2 ? 1 : Math.round(Number(p.boards)), x: Span = p.hold === 'side' ? inset([-w / 2, w / 2], 0.02) : [-w / 2, w / 2];
        for (let i = 0; i < n; i++) {
            const y = n > 1 ? i * (h - t) / (n - 1) : h - t, room = n > 1 && i < n - 1 ? (h - t) / (n - 1) - t : 0;
            board(m.slot('top'), x, [y, y + t], [-d / 2, d / 2], 0.002);
            if (p.books && room > 0.14) books(m, DECO, inset(x, 0.06), [y + t, y + t + room], d / 2 - 0.03, i + 3, 0.6);
            if (p.hold === 'metal') for (const q of [-1, 1]) {
                const bx = q * (w / 2 - Math.min(0.12, w * 0.2));
                board(m.slot('metal'), [bx - 0.012, bx + 0.012], [y - Math.min(0.003, y), y + 0.0005], [-d / 2, d / 2 - 0.01]);
                board(m.slot('metal'), [bx - 0.012, bx + 0.012], [Math.max(0, y - 0.1), y], [-d / 2, -d / 2 + 0.004]);
            }
        }
        if (p.hold === 'side') for (const q of [[-w / 2, x[0]], [x[1], w / 2]] as Span[]) board(m.slot('top'), q, [0, h], [-d / 2, d / 2], 0.002);
        else if (n === 1 && h > t) board(m.slot('metal'), [-w * 0.35, w * 0.35], [0, h - t], [-d / 2, -d / 2 + 0.006], 0.001);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).paths,
};
const ladder: ItemType = {
    ...floor, id: 'industrial-shelf', name: {de: 'Regal mit Metallgestell', en: 'Metal-frame shelf'}, flatpack: true, keywords: ['regal', 'industrie', 'loft', 'metall', 'glasregal', 'shelf'], size: {w: 0.9, d: 0.35, h: 1.8},
    sizes: [...sizes(0.35, 1.8, 0.6, 0.9, 1.2), ...kitted(...([['51', 0.51, 1.75, 5], ['100', 1, 1.75, 5], ['100', 1, 0.93, 3]] as const).map(([n, w, h, rows]): [string, string, ItemSize, Params] =>
        [`${n} × 36 × ${cm(h)}, Glas`, `${n} × 36 × ${cm(h)}, glass`, {w, d: 0.36, h}, {boards: 'glass', rows}]))], min: {w: 0.3, d: 0.2, h: 0.5}, max: {w: 2.4, d: 0.6, h: 2.4}, surface: 1,
    params: [count('rows', 'Böden', 'Boards', 5, 2, 8), choice('boards', 'Aus', 'Made of', {wood: ['Holz', 'Wood'], glass: ['Glas', 'Glass']})], slots: slots('top', {metal: BLACK}),
    wears: (p): Record<string, Finish> => (p.boards === 'glass' ? {top: GLASS} : {}),
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), q = 0.022, n = Math.round(Number(p.rows));
        for (const x of [-1, 1]) for (const z of [-1, 1]) s.box([x * (w / 2 - q / 2), 0, z * (d / 2 - q / 2)], [q, h, q], {r: 0.001});
        for (let i = 0; i < n; i++) {
            const y = 0.12 + i * (h - 0.12 - 0.024) / (n - 1);
            for (const x of [-1, 1]) board(s, [x * (w / 2 - q / 2) - q / 2, x * (w / 2 - q / 2) + q / 2], [y - 0.018, y], inset([-d / 2, d / 2], q));
            board(p.boards === 'glass' ? m.slot('top', {glass: true}) : m.slot('top'), inset([-w / 2, w / 2], q + 0.001), p.boards === 'glass' ? [y, y + 0.007] : [y - 0.004, y + 0.02], inset([-d / 2, d / 2], 0.004), 0.0015);
            // glass lies on a rail in front and behind, the boards of wood carry themselves
            if (p.boards === 'glass') for (const z of [-1, 1]) board(s, inset([-w / 2, w / 2], q), [y - 0.018, y], [z * (d / 2 - q / 2) - 0.007, z * (d / 2 - q / 2) + 0.007]);
        }
        for (const f of [-1, 1]) s.tube([[f * (w / 2 - q), 0.14, -d / 2 + 0.006], [-f * (w / 2 - q), h - 0.05, -d / 2 + 0.006]], 0.003, {sides: 4});
        return m.parts();
    },
    symbol: size => plan(size, 1, 0),
};
const cellarRack: ItemType = {
    ...floor, id: 'storage-rack', name: {de: 'Lagerregal', en: 'Storage rack'}, keywords: ['keller', 'garage', 'schwerlastregal', 'vorrat', 'steckregal', 'rack'], size: {w: 1, d: 0.4, h: 1.8}, sizes: [...sizes(0.4, 1.8, 0.75, 1, 1.2, 1.8), ...sizes(0.6, 1.8, 1.2, 1.8)], min: {w: 0.5, d: 0.25, h: 0.8}, max: {w: 2.6, d: 0.9, h: 2.6}, surface: 1,
    params: [count('rows', 'Böden', 'Shelves', 5, 2, 7), flag('boxes', 'Mit Kisten', 'With boxes', true)], slots: [slot('metal', 'Gestell', 'Frame', metal('galvanised')), slot('top', 'Böden', 'Shelves', {material: 'osb'}), slot('box', 'Kisten', 'Boxes', plastic('#6f8796')), slot('carton', 'Kartons', 'Cartons', {material: 'paper', color: '#b98f60'})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), n = Math.round(Number(p.rows)), a = 0.035, rnd = random(3), step = (h - 0.1) / (n - 1);
        for (const x of [-1, 1]) for (const z of [-1, 1]) {
            board(s, x < 0 ? [-w / 2, -w / 2 + a] : [w / 2 - a, w / 2], [0, h], z < 0 ? [-d / 2, -d / 2 + 0.002] : [d / 2 - 0.002, d / 2]);
            board(s, x < 0 ? [-w / 2, -w / 2 + 0.002] : [w / 2 - 0.002, w / 2], [0, h], z < 0 ? [-d / 2, -d / 2 + a] : [d / 2 - a, d / 2]);
        }
        for (let i = 0; i < n; i++) {
            const y = 0.08 + i * step;
            for (const q of [[-d / 2 + 0.002, -d / 2 + 0.005], [d / 2 - 0.005, d / 2 - 0.002]] as Span[]) board(s, inset([-w / 2, w / 2], 0.003), [y - 0.04, y + 0.01], q);
            board(m.slot('top'), inset([-w / 2, w / 2], 0.004), [y - 0.008, y], inset([-d / 2, d / 2], 0.006));
            if (!p.boxes || i === n - 1) continue;
            split(inset([-w / 2, w / 2], 0.05), Math.max(1, Math.round(w / 0.42)), 0.03).forEach(q => {
                const k = rnd(), bh = Math.min(step - 0.08, 0.2 + rnd() * 0.12), bd = inset([-d / 2, d / 2], 0.03);
                if (k < 0.25 || bh < 0.08) return;
                if (k < 0.62) {
                    board(m.slot('box'), inset(q, 0.012), [y, y + bh - 0.02], inset(bd, 0.01), 0.006);
                    board(m.slot('box'), q, [y + bh - 0.025, y + bh], bd, 0.004);
                } else {
                    board(m.slot('carton'), inset(q, 0.01), [y, y + bh], bd, 0.001);
                    board(m.slot('top'), [(q[0] + q[1]) / 2 - 0.02, (q[0] + q[1]) / 2 + 0.02], [y + bh * 0.7, y + bh + 0.0008], inset(bd, -0.0008));
                }
            });
        }
        return m.parts();
    },
    symbol: size => plan(size, 1, 0),
};

/* ---------- hall ---------- */

export const shoes = (m: Model, x: number, y: number, z: number, id: string, s = 1): void => {
    // a pair, toes to the front: a sole and an upper drawn in towards the ankle
    for (const q of [-0.052, 0.052]) {
        m.slot('sole').slab([x + q * s, y, z], [0.09 * s, 0.018, 0.27 * s], {corner: 0.04 * s, r: 0});
        m.slot(id).box([x + q * s, y + 0.012, z + 0.035 * s], [0.084 * s, 0.05, 0.19 * s], {r: 0.022, seg: 1}).box([x + q * s, y + 0.012, z - 0.075 * s], [0.08 * s, 0.085, 0.11 * s], {r: 0.02, seg: 1});
    }
};
const shoeRack: ItemType = {
    ...floor, id: 'shoe-rack', name: {de: 'Schuhregal', en: 'Shoe rack'}, keywords: ['flur', 'diele', 'schuhe', 'garderobe', 'shoes'], size: {w: 0.8, d: 0.32, h: 0.5}, min: {w: 0.4, d: 0.25, h: 0.18}, max: {w: 1.2, d: 0.4, h: 1.4}, surface: 1,
    params: [count('rows', 'Böden', 'Shelves', 3, 1, 6), flag('shoes', 'Mit Schuhen', 'With shoes', true)], slots: [...slots({top: OAK}, {metal: BLACK}), slot('sole', 'Sohlen', 'Soles', {material: 'rubber', color: '#e8e4dc'}), slot('deco1', 'Schuhe 1', 'Shoes 1', {material: 'leather', color: '#6b4630'}), slot('deco2', 'Schuhe 2', 'Shoes 2', {material: 'fabric', color: '#d5d9da'})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), n = Math.round(Number(p.rows));
        for (const x of [-1, 1]) {
            const q = x * (w / 2 - 0.009);
            s.tube(roundPath([[q, 0, -d / 2 + 0.009], [q, h - 0.009, -d / 2 + 0.009], [q, h - 0.009, d / 2 - 0.009], [q, 0, d / 2 - 0.009]], 0.03), 0.009);
        }
        for (let i = 0; i < n; i++) {
            const y = n > 1 ? 0.08 + i * (h - 0.09 - 0.08) / (n - 1) : h - 0.03;
            for (const z of split(inset([-d / 2, d / 2], 0.004), 4, 0.02)) board(m.slot('top'), inset([-w / 2, w / 2], 0.018), [y, y + 0.014], z, 0.001);
            const pairs = Math.max(1, Math.floor((w - 0.06) / 0.25)), room = n > 1 ? (h - 0.17) / (n - 1) : 1;
            if (p.shoes && i < 2 && (room > 0.12 || i === n - 1) && i * pairs < 9) for (let k = 0; k < Math.min(3, pairs); k++) if ((i + k) % 3 !== 2 && i < n - 1) shoes(m, -w / 2 + 0.03 + (k + 0.5) * (w - 0.06) / pairs, y + 0.014, 0, (i + k) % 2 ? 'deco2' : 'deco1', 0.95);
        }
        return m.parts();
    },
    symbol: size => plan(size, 1, 0),
};
const shoeCabinet: ItemType = {
    ...floor, id: 'shoe-cabinet', flatpack: true, name: {de: 'Schuhschrank', en: 'Shoe cabinet'}, keywords: ['flur', 'diele', 'schuhkipper', 'schuhklappe', 'schuhe', 'shoes'], size: {w: 0.8, d: 0.22, h: 1.2}, sizes: [...sizes(0.22, 1.2, 0.5, 0.8, 1), ...sizes(0.22, 0.8, 0.8), ...kitted(['105 × 22 × 107', '105 × 22 × 107', {w: 1.05, d: 0.22, h: 1.07}, {base: 'plinth', rows: '2'}], ['88 × 30 × 122, auf Füßen', '88 × 30 × 122, on legs', {w: 0.88, d: 0.3, h: 1.22}, {base: 'legs', rows: '2', front: 'frame', handle: 'knob'}])], min: {w: 0.4, d: 0.16, h: 0.4}, max: {w: 1.6, d: 0.4, h: 2}, surface: 1,
    params: [choice('rows', 'Klappen übereinander', 'Rows of flaps', {auto: ['Nach der Höhe', 'By its height'], 1: ['1', '1'], 2: ['2', '2'], 3: ['3', '3'], 4: ['4', '4'], 5: ['5', '5']}, 'auto'), frontParamOf('flat', 'frame'), choice('base', 'Unterbau', 'Base', {plinth: ['Sockel', 'Plinth'], legs: ['Füße', 'Legs']}), handleParam('edge')], slots: slots('body', 'front', 'handle', {legs: WHITE}),
    build({w, d, h}, p) {
        const m = new Model(), z = d / 2 - FRONT - 0.004, x: Span = [-w / 2, w / 2], legs = p.base === 'legs' && h > 0.6, y0 = legs ? 0.2 : 0.06;
        board(m.slot('body'), x, [y0, h - 0.018], [-d / 2, z - 0.001], 0.001);
        board(m.slot('body'), x, [h - 0.018, h], [-d / 2, d / 2], 0.002);
        if (legs) for (const a of [-1, 1]) for (const b of [-d / 2 + 0.024, z - 0.024]) m.slot('legs').leg([a * (w / 2 - 0.024), y0 + 0.001, b], [a * (w / 2 - 0.024), 0, b], 0.022, 0.015, {square: true});
        else board(m.slot('body'), inset(x, 0.01), [0, 0.06], [-d / 2, z - 0.03]);
        for (const c of split(x, w > 0.9 ? 2 : 1)) drawers(m, c, [y0, h - 0.018], z, Array<number>(Number(p.rows) || Math.max(1, Math.round((h - y0 - 0.02) / 0.38))).fill(1), {...look(p), pull: 'top', length: 0.2});
        return m.parts();
    },
    symbol: size => plan(size, size.w > 0.9 ? 2 : 1),
};
/** Hooks along `x` on a panel whose face is at `z`; returns where things hang on them. */
export const hooks = (m: Model, x: Span, y: number, z: number, n: number): V3[] => split(x, n).map(q => {
    const c = (q[0] + q[1]) / 2;
    // a long row has its bends in fewer steps: what hangs on it costs more than it did
    m.slot('metal').tube(roundPath([[c, y + 0.03, z], [c, y - 0.02, z + 0.012], [c, y - 0.03, z + 0.045], [c, y + 0.005, z + 0.055]], 0.015, n > 8 ? 3 : 5), 0.005);
    return [c, y - 0.024, z + 0.04];
});
/** how far behind such a hook its panel is, and how far from the panel a coat on it comes: no further than the coats before these did */
const HOOKED = {back: 0.04, depth: 0.17};
const WORN: Wardrobe = {hanger: 'hanger', wire: 'metal'};
/** what hangs there, by the switch the piece always had and the choices beside it */
const worn = (p: Params, seed: number, within?: Span): Choice => ({fill: p.coats ? p.fill as Fill : 'none', wear: p.wear as Wear, seed, ...(within ? {within} : {})});
const bare = (p: Params): string[] => (p.coats ? [] : ['fill', 'wear']);
const rackHooks = ({w}: ItemSize): number => Math.max(2, Math.round(w / 0.16));
const coatRack: ItemType = {
    category: 'storage', mount: 'wall', snapBack: true, id: 'coat-rack', name: {de: 'Wandgarderobe', en: 'Wall coat rack'}, keywords: ['flur', 'diele', 'garderobe', 'haken', 'kleiderhaken', 'hooks'], size: {w: 0.9, d: 0.27, h: 0.3}, min: {w: 0.3, d: 0.1, h: 0.1}, max: {w: 2, d: 0.4, h: 1.6}, elevation: 1.6,
    params: [flag('coats', 'Mit Jacken', 'With coats', true), flag('shelf', 'Hutablage', 'Hat shelf', true), fillOn('full'), WEAR], silent: bare, slots: [...slots('top', {metal: BLACK}), HANGERS, ...CLOTHES],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), panel = 0.02, y = p.shelf ? h - 0.09 : h - 0.05;
        for (const q of split([0, h], Math.max(1, Math.round(h / 0.1)), 0.004)) board(m.slot('top'), [-w / 2, w / 2], q, [-d / 2, -d / 2 + panel], 0.0015);
        const at = hooks(m, inset([-w / 2, w / 2], 0.05), y, -d / 2 + panel, rackHooks(size));
        if (p.shelf) for (const q of split([-d / 2 + panel, d / 2], 4, 0.014)) board(m.slot('top'), [-w / 2, w / 2], [h - 0.02, h], q, 0.0015);
        else board(m.slot('metal'), [-0.03, 0.03], [h - 0.02, h - 0.012], [-d / 2 + panel, d / 2]);
        // coats hang down below the panel
        dressHooks(m, WORN, at, {...worn(p, 3), ...HOOKED, drop: 1.16});
        return m.parts();
    },
    symbol: (size, p) => {
        const {w, d} = size, s = new Plan().body(rectPath(0, 0, w, d)), xs = split(inset([-w / 2, w / 2], 0.05), rackHooks(size)).map(q => (q[0] + q[1]) / 2);
        s.paths.push(...hookSymbol(xs, -d / 2 + 0.02, {...worn(p, 3), depth: HOOKED.depth}));
        for (const x of xs) s.line(linePath([x, -d / 2], [x, -d / 2 + 0.08]));
        return s.paths;
    },
};
const coatStand: ItemType = {
    ...floor, snapBack: false, id: 'coat-stand', name: {de: 'Garderobenständer', en: 'Coat stand'}, keywords: ['flur', 'diele', 'garderobe', 'kleiderständer', 'coat'], size: {w: 0.5, d: 0.5, h: 1.75}, min: {w: 0.3, d: 0.3, h: 1.3}, max: {w: 0.8, d: 0.8, h: 2},
    params: [flag('coats', 'Mit Jacken', 'With coats'), fillOn('few'), WEAR], silent: bare, slots: [...slots({top: wood('beech')}, {metal: BLACK}), HANGERS, ...CLOTHES],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('top'), r = Math.min(w, d) / 2;
        s.cylinder([0, 0.1, 0], 0.02, h - 0.1, {top: 0.016});
        for (let i = 0; i < 4; i++) {
            const a = i * Math.PI / 2, [c, q] = [Math.cos(a) * w / 2, Math.sin(a) * d / 2];
            s.tube([[0, 0.24, 0], [c * 0.97, 0.012, q * 0.97]], 0.012);
            for (const [y, k, turn] of [[h - 0.16, 0.4, 0], [h - 0.42, 0.34, Math.PI / 4]] as V3[]) {
                const [e, f] = [Math.cos(a + turn) * w / 2 * k, Math.sin(a + turn) * d / 2 * k];
                s.tube([[0, y, 0], [e, y + 0.075, f]], 0.009).sphere([e, y + 0.065, f], 0.013, {seg: 10});
            }
        }
        // each on an arm of its own, its back to the post: two of them opposite each other, four all round
        const arms = p.fill === 'full' ? [1, 0, 3, 2] : [1, 3], out = r * 0.4 - 0.012;
        arms.forEach((arm, i) => m.group({turn: arm * 90 - 90}, () => dressHooks(m, WORN, [[0, h - 0.1, out]], {...worn(p, 5 + i), fill: p.coats ? 'full' : 'none', back: out - 0.024, depth: Math.min(0.17, r - 0.03), width: Math.min(0.4, r * 1.5), drop: h - 0.45})));
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(linePath([-w / 2, 0], [w / 2, 0]), linePath([0, -d / 2], [0, d / 2])).paths,
};
const unitHooks = ({w}: ItemSize): number => Math.max(3, Math.round(w / 0.18));
const hallBench: ItemType = {
    ...floor, id: 'hall-unit', name: {de: 'Garderobe mit Sitzbank', en: 'Hall stand with bench'}, keywords: ['flur', 'diele', 'garderobe', 'bank', 'schuhe', 'hall'], size: {w: 1, d: 0.38, h: 1.95}, min: {w: 0.6, d: 0.3, h: 1.6}, max: {w: 1.8, d: 0.5, h: 2.3},
    params: [flag('coats', 'Mit Jacken', 'With coats', true), fillOn('few'), WEAR], silent: bare, slots: [...slots({body: OAK}, {front: WHITE}, {metal: BLACK}), slot('cushion', 'Sitzpolster', 'Seat pad', {material: 'fabric', color: '#7b8a83'}), HANGERS, ...CLOTHES],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), seat = 0.45, x: Span = [-w / 2, w / 2], zb = -d / 2;
        const inner = carcass(m, 'body', x, [0.04, seat], [zb, d / 2], {t: 0.022, r: 0.0015});
        board(m.slot('body'), inset(x, 0.03), [0, 0.04], [zb + 0.02, d / 2 - 0.05]);
        const cells = split(inner.x, w > 0.8 ? 2 : 1), parts = shares(inner.y, [2, 1]);
        cells.forEach((q, i) => {
            if (i) board(m.slot('body'), [q[0] - 0.01, q[0] + 0.01], inner.y, inset(inner.z, 0.004));
            board(m.slot('body'), q, [parts[1]![0] - 0.009, parts[1]![0] + 0.009], [zb + 0.012, d / 2 - 0.022]);
            front(m, q, parts[1]!, d / 2 - FRONT - 0.002, {});
        });
        m.slot('cushion').cushion([0, seat, 0.012], [w - 0.02, 0.045, d - 0.05], {r: 0.015, crown: 0.008});
        for (const q of split([seat, h - 0.02], 11, 0.006)) board(m.slot('body'), x, q, [zb, zb + 0.018]);
        board(m.slot('body'), x, [h - 0.02, h], [zb, zb + Math.min(0.3, d * 0.75)], 0.002);
        // they end above the seat
        dressHooks(m, WORN, hooks(m, inset(x, 0.06), h - 0.22, zb + 0.018, unitHooks(size)), {...worn(p, 4, x), ...HOOKED, drop: h - 0.245 - seat - 0.07});
        return m.parts();
    },
    symbol: (size, p) => [
        ...plan(size, size.w > 0.8 ? 2 : 1, 0),
        ...hookSymbol(split(inset([-size.w / 2, size.w / 2], 0.06), unitHooks(size)).map(q => (q[0] + q[1]) / 2), -size.d / 2 + 0.018, {...worn(p, 4, [-size.w / 2, size.w / 2]), depth: HOOKED.depth}),
    ],
};

/* ---------- office, boxes ---------- */

const pedestal: ItemType = {
    ...floor, category: 'office', snapBack: false, id: 'drawer-unit', flatpack: true, name: {de: 'Rollcontainer', en: 'Drawer unit'}, keywords: ['büro', 'schreibtisch', 'container', 'schubladen', 'schubladenelement', 'papier', 'office'], size: {w: 0.42, d: 0.55, h: 0.58},
    sizes: [...sizes(0.55, 0.58, 0.42), ...kitted(
        ['40 × 47 × 56, drei Schubladen', '40 × 47 × 56, three drawers', {w: 0.4, d: 0.47, h: 0.56}, {rows: '3', castors: true, handle: 'none'}],
        ['36 × 58 × 70, fünf Schubladen', '36 × 58 × 70, five drawers', {w: 0.36, d: 0.58, h: 0.7}, {rows: '5', castors: false, handle: 'none'}],
        ['36 × 48 × 116, neun Schubladen', '36 × 48 × 116, nine drawers', {w: 0.36, d: 0.48, h: 1.16}, {rows: '9', castors: false, handle: 'none'}],
        ['67 × 48 × 66, flache Schubladen', '67 × 48 × 66, shallow drawers', {w: 0.67, d: 0.48, h: 0.66}, {rows: '6', castors: false, handle: 'none'}])],
    min: {w: 0.3, d: 0.35, h: 0.4}, max: {w: 0.8, d: 0.8, h: 1.3}, surface: 1,
    params: [choice('rows', 'Schubladen', 'Drawers', {auto: ['Nach der Höhe', 'By its height'], ...Object.fromEntries([3, 4, 5, 6, 7, 8, 9].map(n => [n, [String(n), String(n)] as [string, string]]))}, 'auto'), flag('castors', 'Auf Rollen', 'On castors', true), handleParam('bow')], slots: slots('body', 'front', 'handle', {legs: BLACK}),
    build({w, d, h}, p) {
        const m = new Model(), z = d / 2 - FRONT;
        if (p.castors) for (const x of [-1, 1]) for (const q of [-1, 1]) m.slot('legs').cylinder([x * (w / 2 - 0.05) - 0.011, 0.024, q * (d / 2 - 0.06)], 0.024, 0.022, {roll: 90, seg: 18});
        else board(m.slot('body'), inset([-w / 2, w / 2], 0.004), [0, 0.05], [-d / 2, z - 0.02]);
        board(m.slot('body'), [-w / 2, w / 2], [0.05, h], [-d / 2, z - 0.001], 0.002);
        drawers(m, [-w / 2, w / 2], [0.05, h - 0.004], z, p.rows === 'auto' ? [0.6, 1, 1, 1.4].slice(0, h > 0.5 ? 4 : 3) : Array<number>(Number(p.rows)).fill(1), {handle: p.handle as HandleKind, pull: 'middle'});
        return m.parts();
    },
    symbol: size => plan(size),
};
const filing: ItemType = {
    ...floor, category: 'office', id: 'filing-cabinet', flatpack: true, name: {de: 'Aktenschrank', en: 'Filing cabinet'}, keywords: ['büro', 'schiebetüren', 'sliding doors', 'ordner', 'akten', 'rollladenschrank', 'office', 'folders'], size: {w: 0.8, d: 0.42, h: 1.2}, sizes: [...sizes(0.42, 1.2, 0.8, 1.2), ...sizes(0.42, 1.95, 0.8, 1.2), ...kitted(['160 × 45 × 120, Schiebetüren', '160 × 45 × 120, sliding doors', {w: 1.6, d: 0.45, h: 1.2}, {kind: 'sliding'}])], min: {w: 0.4, d: 0.35, h: 0.7}, max: {w: 1.8, d: 0.6, h: 2.2}, surface: 1,
    params: [choice('kind', 'Türen', 'Doors', {open: ['Offen mit Ordnern', 'Open, with folders'], half: ['Unten Türen', 'Doors below'], doors: ['Türen', 'Doors'], sliding: ['Schiebetüren', 'Sliding doors']}, 'half')], slots: [...slots('body', 'front', 'handle'), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), z = d / 2 - FRONT, inner = carcass(m, 'body', [-w / 2, w / 2], [0.05, h], [-d / 2, z - 0.001], {t: 0.019, r: 0.001}), rows = split(inner.y, Math.max(1, Math.round((h - 0.05) / 0.37)));
        board(m.slot('body'), inset([-w / 2, w / 2], 0.01), [0, 0.05], [-d / 2 + 0.01, d / 2 - 0.04]);
        const slides = p.kind === 'sliding', closed = p.kind === 'doors' || slides ? rows.length : p.kind === 'half' ? Math.ceil(rows.length / 2) : 0, rnd = random(11);
        rows.forEach((y, k) => {
            if (k) board(m.slot('body'), inner.x, [y[0] - 0.01, y[0] + 0.01], [inner.z[0], z - 0.01]);
            if (k < closed) return;
            // ring binders: 8 cm backs with a label and a finger hole
            for (let x = inner.x[0] + 0.006; x + 0.08 < inner.x[1] - 0.004; x += 0.082) {
                if (rnd() < 0.12) continue;
                const s: Span = [x, x + 0.079], from = y[0] + (k ? 0.01 : 0);
                board(m.slot(DECO[rnd() < 0.75 ? 0 : 2]!), s, [from, Math.min(from + 0.315, y[1] - 0.012)], [z - 0.3, z - 0.012]);
                board(m.slot('deco2'), inset(s, 0.012), [from + 0.12, from + 0.26], [z - 0.012, z - 0.0113]);
            }
        });
        if (slides) {
            // two leaves on two tracks, the left one before the right one; each has a grip let into it
            const lap = 0.03, y: Span = [0.05, h];
            front(m, [0, w / 2], y, z, {t: 0.008});
            front(m, [-w / 2, lap], y, z + 0.0095, {t: 0.0085});
            for (const [x, face] of [[-w / 2 + 0.05, d / 2 - 0.0002], [w / 2 - 0.05, z + 0.0082]] as const) m.slot('handle').box([x, (0.05 + h) / 2 - 0.08, face], [0.022, 0.16, 0.001], {r: 0});
        } else if (closed) doors(m, [-w / 2, w / 2], [0.05, closed === rows.length ? h : rows[closed]![0]], z, {handle: 'bar', grip: h > 1.5 && closed === rows.length ? 'mid' : 'high'});
        // the size counts the doors' plane also where there are none
        else board(m.slot('body'), [-w / 2, w / 2], [h - 0.019, h], [z - 0.001, d / 2]);
        return m.parts();
    },
    symbol: size => plan(size),
};
const box: ItemType = {
    ...floor, snapBack: false, id: 'storage-box', flatpack: true, name: {de: 'Aufbewahrungsbox', en: 'Storage box'}, keywords: ['kiste', 'box', 'korb', 'karton', 'spielzeug', 'stoffbox', 'faltbox', 'klarsichtbox', 'crate'], size: {w: 0.4, d: 0.3, h: 0.25},
    sizes: [...sizes(0.3, 0.25, 0.4), ...kitted(
        ['33 × 38 × 33, Stoff', '33 × 38 × 33, fabric', {w: 0.33, d: 0.38, h: 0.33}, {kind: 'cloth'}], ['39 × 28 × 28, durchsichtig', '39 × 28 × 28, clear', {w: 0.39, d: 0.28, h: 0.28}, {kind: 'clear'}],
        ['57 × 39 × 42, durchsichtig', '57 × 39 × 42, clear', {w: 0.57, d: 0.39, h: 0.42}, {kind: 'clear'}])], min: {w: 0.12, d: 0.1, h: 0.08}, max: {w: 1.4, d: 0.8, h: 0.8}, surface: 1,
    params: [choice('kind', 'Art', 'Type', {crate: ['Holzkiste', 'Wooden crate'], lid: ['Box mit Deckel', 'Box with lid'], cloth: ['Stoffbox', 'Fabric box'], clear: ['Durchsichtig mit Deckel', 'Clear with lid']})],
    slots: [slot('box', 'Box', 'Box', wood('pine')), slot('lid', 'Deckel', 'Lid', {material: 'fabric', color: '#8d9a94'}), ...slots(...DECO)],
    wears: (p): Record<string, Finish> => (p.kind === 'cloth' ? {box: {material: 'fabric', color: '#7f8a86', params: {weave: 'plain'}}} : p.kind === 'clear' ? {box: GLASS, lid: plastic('#eef0ef')} : {}),
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('box');
        if (p.kind === 'lid') {
            board(m.slot('lid'), inset([-w / 2, w / 2], 0.004), [0, h - 0.02], inset([-d / 2, d / 2], 0.004), 0.004);
            m.slot('lid').box([0, h - Math.min(0.06, h * 0.3), 0], [w, Math.min(0.06, h * 0.3), d], {r: 0.004});
            return m.parts();
        }
        if (p.kind === 'cloth') {
            fabricBox(m, 'box', [-w / 2, w / 2], [0, h], [-d / 2, d / 2]);
            return m.parts();
        }
        if (p.kind === 'clear') {
            const g = m.slot('box', {glass: true}), x = inset([-w / 2, w / 2], 0.014), z = inset([-d / 2, d / 2], 0.014), top = h - 0.022, rnd = random(7);
            board(g, x, [0, 0.004], z);
            for (const q of [[x[0], x[0] + 0.004], [x[1] - 0.004, x[1]]] as Span[]) board(g, q, [0.004, top], z);
            for (const q of [[z[0], z[0] + 0.004], [z[1] - 0.004, z[1]]] as Span[]) board(g, inset(x, 0.004), [0.004, top], q);
            m.slot('lid').slab([0, top, 0], [w, h - top, d], {corner: 0.02, r: 0.005});
            for (const q of split(inset(x, 0.02), w > 0.45 ? 2 : 1, 0.015)) for (let y = 0.006, i = 0; y < top * 0.72; i++) {
                const t = 0.035 + rnd() * 0.03;
                m.slot(DECO[i % 3]!).box([(q[0] + q[1]) / 2, y, 0], [q[1] - q[0], t, z[1] - z[0] - 0.05 - rnd() * 0.02], {r: 0.01, seg: 1});
                y += t + 0.001;
            }
            return m.parts();
        }
        board(s, inset([-w / 2, w / 2], 0.01), [0, 0.01], inset([-d / 2, d / 2], 0.01));
        for (const y of split([0, h], Math.max(2, Math.round(h / 0.09)), 0.012)) {
            for (const q of [-1, 1]) {
                board(s, [-w / 2, w / 2], y, q < 0 ? [-d / 2, -d / 2 + 0.01] : [d / 2 - 0.01, d / 2], 0.001);
                board(s, q < 0 ? [-w / 2, -w / 2 + 0.01] : [w / 2 - 0.01, w / 2], y, inset([-d / 2, d / 2], 0.01), 0.001);
            }
        }
        for (const x of [-1, 1]) for (const z of [-1, 1]) s.box([x * (w / 2 - 0.02), 0, z * (d / 2 - 0.02)], [0.02, h - 0.004, 0.02], {r: 0});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(rectPath(0, 0, w - 0.02, d - 0.02)).paths,
};

export const storage: ItemType[] = [
    wardrobe, chest, sideboard, highboard, vitrine, bookcase, wallShelf, ladder, cellarRack, shoeRack, shoeCabinet, coatRack, coatStand, hallBench, pedestal, filing, box,
];

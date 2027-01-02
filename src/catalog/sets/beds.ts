// Beds with their bedding, bunk beds, cots, night tables.
import type {V3} from '../../geom/mesh.ts';
import {Model, Plan, fabric, lacquer, linePath, metal, painted, rectPath, surface, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const bodySlot = (finish: Finish): SlotSpec => ({id: 'frame', label: {de: 'Gestell', en: 'Frame'}, finish});
export const linen = (duvet: string, pillow = '#f1eee7'): SlotSpec[] => [
    {id: 'mattress', label: {de: 'Matratze', en: 'Mattress'}, finish: fabric('#eeece6', 'smooth')},
    {id: 'duvet', label: {de: 'Bettdecke', en: 'Duvet'}, finish: fabric(duvet, 'smooth')},
    {id: 'pillow', label: {de: 'Kissen', en: 'Pillows'}, finish: fabric(pillow, 'smooth')},
];
export const beddingParam: ParamSpec = {id: 'bedding', label: {de: 'Bettzeug', en: 'Bedding'}, type: 'boolean', default: true};

interface Lying { w: number; from: number; to: number; y: number; h: number; hang: number }

/** Mattress from the head `from` to the foot `to`, its underside at `y`, with a pillow and a duvet for each sleeper. */
export function mattress(m: Model, o: Lying, bedding: boolean): void {
    const {w, from, to, y, h, hang} = o, d = to - from, top = y + h;
    m.slot('mattress').cushion([0, y, (from + to) / 2], [w, h, d], {r: 0.035, crown: 0.008, bulge: 0.003, div: [4, 1, 4], seg: 2});
    if (!bedding) return;
    const n = w > 1.35 ? 2 : 1, half = w / n, small = d < 1.5;
    for (let i = 0; i < n; i++) {
        const x = -w / 2 + half * (i + 0.5), pw = Math.min(small ? 0.4 : 0.76, half - 0.08), pd = small ? 0.28 : 0.5;
        m.slot('pillow').pillow([x, top + 0.03, from + pd + 0.05], [pw, pd, small ? 0.09 : 0.19], {tilt: 77, turn: i ? 1.5 : -1.5});
    }
    // one duvet each, lying side by side: down over the outer edge, rounded off everywhere else
    const start = from + (small ? 0.45 : 0.62), end = to - 0.015, puff = small ? 0.035 : 0.062;
    for (let i = 0; i < n; i++) {
        const [left, right] = [n === 1 || i === 0, n === 1 || i === 1], x0 = -w / 2 + half * i, x1 = x0 + half;
        const across: {x: number; y: number; k: number}[] = [];
        const outer = (s: number, x: number) => [
            {x: x + s * 0.028, y: -hang, k: 0.1}, {x: x + s * 0.034, y: -hang * 0.55, k: 0.3}, {x: x + s * 0.026, y: -Math.min(0.018, hang * 0.3), k: 0.55}, {x: x - s * 0.012, y: 0.012, k: 0.75},
        ];
        const inner = (s: number, x: number) => [{x: x - s * 0.006, y: 0.002, k: 0}, {x: x - s * 0.002, y: 0.012, k: 0.35}, {x: x - s * 0.022, y: 0.012, k: 0.75}];
        across.push(...(left ? outer(-1, x0) : inner(-1, x0)));
        const [a, b] = [across.at(-1)!.x, right ? x1 - 0.012 : x1 - 0.022], cells = Math.max(5, Math.round((b - a) / 0.085));
        for (let c = 1; c < cells; c++) across.push({x: a + (b - a) * c / cells, y: 0.012, k: 1});
        across.push(...(right ? outer(1, x1) : inner(1, x1)).reverse());
        const nv = 26, seed = i * 2.7 + 0.6;
        m.slot('duvet').add(surface(across.length - 1, nv, (u, v) => {
            const c = across[Math.round(u * (across.length - 1))]!, j = Math.round(v * nv);
            // the rows run from the foot to the head: rounded edge, body, turned-back edge
            const s = j === 0 ? 0 : j === 1 ? 0.006 : j === nv ? 1 : j === nv - 1 ? 0.994 : 0.02 + 0.96 * (j - 2) / (nv - 4) * 0.999;
            const z = end + (start - end) * s, rim = j === 0 || j === nv ? 0 : j === 1 || j === nv - 1 ? 0.55 : 1;
            const [p, q] = [c.x * 9 + seed, z * 7 + seed * 2];
            const folds = 0.5 + 0.22 * Math.sin(p * 0.9 + Math.sin(q * 0.8) * 1.4) + 0.18 * Math.sin(q * 1.3 + Math.sin(p * 0.7) * 1.7) + 0.1 * Math.sin(p * 1.7 + q * 1.1);
            const lift = Math.max(0, c.k) * rim * puff * (0.35 + 0.95 * folds);
            const side = c.y < 0 ? 0.006 * Math.sin(z * 17 + seed) * (1 - c.k) : 0;
            return [c.x + (c.x > (x0 + x1) / 2 ? side : -side), top + Math.min(c.y, c.y * (rim || 0.9)) + (c.y > 0 ? lift : c.k * 0.02), z] as V3;
        }));
    }
}

export const mattressSymbol = (plan: Plan, w: number, from: number, to: number, bedding: boolean): Plan => {
    plan.soft(rectPath(0, (from + to) / 2, w, to - from, 0.03));
    if (!bedding) return plan;
    const n = w > 1.35 ? 2 : 1, half = w / n, small = to - from < 1.5, pd = small ? 0.28 : 0.5, start = from + (small ? 0.45 : 0.62);
    for (let i = 0; i < n; i++) {
        const x = -w / 2 + half * (i + 0.5);
        plan.line(rectPath(x, from + 0.06 + pd / 2, Math.min(small ? 0.4 : 0.76, half - 0.08), pd, 0.08));
        if (i) plan.line(linePath([x - half / 2, start], [x - half / 2, to]));
    }
    return plan.line(linePath([-w / 2, start], [w / 2, start]), linePath([-w / 2, start + 0.18], [w / 2, start + 0.18]));
};

const sizesOf = (add: ItemSize, ...ws: number[]) => ws.map(w => ({label: `${Math.round(w * 100)} × 200`, size: {w: w + add.w, d: 2 + add.d, h: add.h}}));

/** Low frame on legs; the headboard is slatted wood, a padded one or a plain board. `plain`: no headboard. */
function bed({w, d, h}: ItemSize, p: Params, noHead = false): Model {
    const m = new Model(), f = m.slot('frame'), rail = p.sides === 'wide' ? 0.068 : 0.025, head = noHead ? rail : 0.06, back = -d / 2, x = w / 2;
    const chest = p.under === 'chest', [low, high] = [chest ? 0.02 : 0.17, 0.33], soft = p.head === 'soft', s = soft ? m.slot('head') : f;
    for (const k of [-1, 1]) f.box([k * (x - rail / 2), low, head / 2], [rail, high - low, d - head], {r: 0.004});
    f.box([0, low, d / 2 - rail / 2], [w - 2 * rail, high - low, rail], {r: 0.004});
    if (noHead) f.box([0, low, back + head - rail / 2], [w - 2 * rail, high - low, rail], {r: 0.004});
    f.box([0, low + 0.02, head / 2], [w - 2 * rail, 0.03, d - head - 2 * rail], {r: 0});
    if (p.under === 'boxes') {
        // two on each long side, on the floor between the legs
        const len = d - head - 0.24, one = len / 2 - 0.006, z0 = back + head + 0.12;
        for (const k of [-1, 1]) for (const i of [0, 1]) {
            const z = z0 + len * (i + 0.5) / 2, deep = Math.min(w / 2 - 0.02, 0.65);
            f.box([k * (x - 0.012 - deep / 2), 0.012, z], [deep, low - 0.02, one], {r: 0.003});
            m.slot('grip', {finish: {material: 'paint', color: '#25262a'}}).box([k * (x - 0.0118), low - 0.04, z], [0.001, 0.022, 0.12], {r: 0});
        }
    }
    if (chest) f.box([0, 0, head / 2], [w - 0.06, low + 0.002, d - head - 0.06], {r: 0});
    for (const a of chest ? [] : [-1, 1]) {
        f.leg([a * (x - 0.06), low + 0.005, d / 2 - 0.06], [a * (x - 0.05), 0, d / 2 - 0.05], 0.027, 0.017);
        if (p.head !== 'slats') f.leg([a * (x - 0.06), low + 0.005, back + 0.1], [a * (x - 0.05), 0, back + 0.05], 0.027, 0.017);
    }
    if (w > 1.3 && !chest) f.leg([0, low + 0.02, 0], [0, 0, 0], 0.024);
    if (soft) {
        const n = Math.max(2, Math.round(w / 0.45));
        s.box([0, 0.1, back + 0.018], [w, h - 0.115, 0.036], {r: 0.012});
        for (let i = 0; i < n; i++) s.cushion([-x + w / n * (i + 0.5), 0.12, back + 0.044], [w / n - 0.003, h - 0.12, 0.07], {r: 0.028, crown: 0.002, bulge: 0.012, div: [3, 3, 1], seg: 2});
    } else if (p.head === 'slats') {
        for (const a of [-1, 1]) f.leg([a * (x - 0.021), h, back + 0.024], [a * (x - 0.021), 0, back + 0.03], 0.021, 0.017);
        f.box([0, h - 0.075, back + 0.03], [w - 0.05, 0.055, 0.024], {r: 0.008}).box([0, 0.4, back + 0.03], [w - 0.05, 0.05, 0.022], {r: 0.006});
        f.slats([0, 0.44, back + 0.03], [w - 0.12, h - 0.51, 0.012], Math.round((w - 0.12) / 0.075), 'x', {gap: 0.045, r: 0.003});
    } else if (p.head === 'board') {
        f.box([0, low, back + 0.025], [w, h - low, 0.03], {r: 0.008, tilt: 1});
    }
    mattress(m, {w: w - 2 * rail - 0.012, from: back + head + 0.005, to: d / 2 - rail - 0.006, y: 0.25, h: 0.2, hang: 0.085}, p.bedding === true);
    return m;
}

function boxSpring({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('frame'), back = -d / 2, head = 0.11, from = back + head, mid = (from + d / 2) / 2, n = w > 1.35 ? 2 : 1;
    f.box([0, 0.05, back + 0.03], [w, h - 0.06, 0.06], {r: 0.02});
    const c = Math.max(3, Math.round(w / 0.2));
    for (let i = 0; i < c; i++) f.cushion([-w / 2 + w / c * (i + 0.5), 0.07, back + 0.07], [w / c - 0.002, h - 0.07, 0.08], {r: 0.034, crown: 0.002, bulge: 0.01, div: [2, 2, 1], seg: 2});
    for (let i = 0; i < n; i++) f.box([-w / 2 + w / n * (i + 0.5), 0.1, mid], [w / n - 0.004, 0.24, d - head], {r: 0.018});
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('legs').cylinder([x * (w / 2 - 0.09), 0, mid + z * ((d - head) / 2 - 0.09)], 0.025, 0.105);
    // pocket-spring mattress in the bed's own cloth, topper in white
    for (let i = 0; i < n; i++) f.cushion([-w / 2 + w / n * (i + 0.5), 0.34, mid], [w / n - 0.004, 0.2, d - head - 0.01], {r: 0.03, crown: 0.004, bulge: 0.004, div: [2, 1, 3], seg: 2});
    mattress(m, {w: w - 0.03, from: from + 0.01, to: d / 2 - 0.02, y: 0.535, h: 0.075, hang: 0.1}, p.bedding === true);
    return m;
}

/** Two beds on top of each other, or one high one with room below. */
function bunk({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('frame'), post = 0.055, [x, z] = [w / 2 - post / 2, d / 2 - post / 2], upper = h - 0.42;
    for (const a of [-x, x]) for (const b of [-z, z]) f.box([a, 0, b], [post, h, post], {r: 0.006});
    for (const y of p.lower ? [0.2, upper] : [upper]) {
        for (const a of [-x, x]) f.box([a, y, 0], [0.028, 0.13, 2 * z], {r: 0.004});
        for (const b of [-z, z]) f.box([0, y, b], [2 * x, 0.13, 0.028], {r: 0.004});
        f.box([0, y + 0.02, 0], [w - 0.08, 0.02, d - 0.1], {r: 0});
        mattress(m, {w: w - 0.1, from: -z + 0.02, to: z - 0.02, y: y + 0.045, h: 0.13, hang: 0.02}, p.bedding === true);
    }
    // the ladder is on the front's right side, the guard rail leaves room for it
    const gap = 0.42, side = x;
    for (const y of [h - 0.09, h - 0.2]) {
        f.box([-x, y, 0], [0.022, 0.07, 2 * z], {r: 0.004});
        f.box([side, y, -gap / 2], [0.022, 0.07, 2 * z - gap], {r: 0.004});
        for (const b of [-z, z]) f.box([0, y, b], [2 * x, 0.07, 0.022], {r: 0.004});
    }
    f.box([side, upper, z - gap], [0.03, h - upper - 0.02, 0.045], {r: 0.004});
    const rungs = Math.max(3, Math.round(upper / 0.29));
    for (let i = 1; i < rungs; i++) f.box([side, i * upper / rungs + (p.lower && i === 1 ? 0.06 : 0), z - gap / 2], [0.032, 0.03, gap - 0.01], {r: 0.006});
    f.box([side, 0, z - gap], [0.032, upper, 0.045], {r: 0.004});
    if (p.lower) for (const b of [-z, z]) f.box([0, 0.5, b], [2 * x, 0.07, 0.022], {r: 0.004}).box([0, 0.62, b], [2 * x, 0.07, 0.022], {r: 0.004});
    return m;
}

function cot({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('frame'), t = 0.03, [x, z] = [w / 2 - t / 2, d / 2 - t / 2], foot = 0.12;
    for (const b of [-z, z]) {
        f.box([0, foot, b], [w, 0.05, t], {r: 0.006}).box([0, h - 0.05, b], [w, 0.05, t], {r: 0.012});
        for (const a of [-x, x]) f.box([a, 0, b], [0.04, h - 0.01, t], {r: 0.006});
        const n = Math.round((w - 0.1) / 0.075);
        for (let i = 1; i < n; i++) f.cylinder([-x + 2 * x * i / n, foot + 0.04, b], 0.0065, h - foot - 0.08, {seg: 6, edge: 0});
    }
    const n = Math.round(d / 0.078);
    for (const a of [-x, x]) {
        f.box([a, foot, 0], [0.022, 0.05, 2 * z], {r: 0.005}).box([a, h - 0.045, 0], [0.024, 0.04, 2 * z], {r: 0.01});
        for (let i = 1; i < n; i++) f.cylinder([a, foot + 0.04, -z + 2 * z * i / n], 0.0065, h - foot - 0.075, {seg: 6, edge: 0});
    }
    f.box([0, 0.27, 0], [w - 0.05, 0.02, d - 0.06], {r: 0});
    mattress(m, {w: w - 0.065, from: -z + 0.03, to: z - 0.03, y: 0.29, h: 0.1, hang: 0.01}, p.bedding === true);
    return m;
}

const headParam: ParamSpec = {
    id: 'head', label: {de: 'Kopfteil', en: 'Headboard'}, type: 'select', default: 'slats', options: [
        {value: 'slats', label: {de: 'Holzstäbe', en: 'Wooden slats'}}, {value: 'board', label: {de: 'Holzplatte', en: 'Wooden board'}},
        {value: 'soft', label: {de: 'Gepolstert', en: 'Padded'}},
    ],
};
const underParam: ParamSpec = {
    id: 'under', label: {de: 'Unter dem Bett', en: 'Under the bed'}, type: 'select', default: 'none', options: [
        {value: 'none', label: {de: 'Frei', en: 'Open'}}, {value: 'boxes', label: {de: 'Bettkästen', en: 'Storage boxes'}}, {value: 'chest', label: {de: 'Geschlossen, mit Stauraum', en: 'Closed, with storage'}},
    ],
};
const sidesParam: ParamSpec = {id: 'sides', label: {de: 'Rahmen', en: 'Frame'}, type: 'select', default: 'slim', options: [{value: 'slim', label: {de: 'Schmal', en: 'Slim'}}, {value: 'wide', label: {de: 'Breit', en: 'Wide'}}]};
const kitted = (...list: [number, ItemSize, string, string, Params][]) => list.map(([w, size, de, en, params]) => ({label: {de: `${w} × 200, ${de}`, en: `${w} × 200, ${en}`}, size, params}));
const bedSymbol = (head: number, slim: number) => ({w, d}: ItemSize, p: Params, side = p.sides === 'wide' ? 0.07 : slim) =>
    mattressSymbol(new Plan().body(rectPath(0, 0, w, d, 0.02)).line(linePath([-w / 2, -d / 2 + head], [w / 2, -d / 2 + head])), w - 2 * side, -d / 2 + head, d / 2 - side, p.bedding === true).paths;
const bedOf = (o: Pick<ItemType, 'id' | 'name' | 'size' | 'slots'> & Partial<ItemType>): ItemType => ({
    category: 'sleeping', mount: 'floor', snapBack: true, params: [headParam, beddingParam], min: {w: 0.8, d: 1.5, h: 0.75}, max: {w: 2.4, d: 2.4, h: 1.5},
    sizes: sizesOf({w: 0.06, d: 0.1, h: 0.95}, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2), surface: 0.5,
    build: (s, p) => bed(s, p).parts(), symbol: bedSymbol(0.065, 0.03), ...o, keywords: ['bett', 'bed', 'schlafzimmer', 'matratze', ...(o.keywords ?? [])],
});
const headSlot: SlotSpec = {id: 'head', label: {de: 'Polster', en: 'Padding'}, finish: fabric('#a5a49d', 'boucle')};

export const beds: ItemType[] = [
    bedOf({
        id: 'bed-double', flatpack: true, name: {de: 'Doppelbett', en: 'Double bed'}, keywords: ['doppelbett', 'ehebett', '180', '160', 'bettkasten', 'stauraum', 'polsterbett'], size: {w: 1.86, d: 2.1, h: 0.95},
        sizes: [...sizesOf({w: 0.06, d: 0.1, h: 0.95}, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2), ...kitted(
            [140, {w: 1.56, d: 2.09, h: 1}, 'Bettkästen', 'storage boxes', {head: 'board', under: 'boxes', sides: 'wide'}],
            [160, {w: 1.76, d: 2.09, h: 1}, 'Bettkästen', 'storage boxes', {head: 'board', under: 'boxes', sides: 'wide'}],
            [140, {w: 1.47, d: 2.12, h: 0.95}, 'gepolstert', 'padded', {head: 'soft', under: 'boxes', sides: 'slim'}],
            [160, {w: 1.66, d: 2.1, h: 0.95}, 'mit Stauraum', 'closed storage', {head: 'board', under: 'chest', sides: 'slim'}])],
        params: [headParam, underParam, sidesParam, beddingParam],
        slots: [bodySlot(wood()), headSlot, ...linen('#c9d0cc')],
    }),
    bedOf({
        id: 'bed-single', flatpack: true, name: {de: 'Einzelbett', en: 'Single bed'}, keywords: ['einzelbett', '90', '100', 'gästebett', 'jugendbett', 'bettkasten', 'stauraum'], size: {w: 0.96, d: 2.1, h: 0.85},
        sizes: [...sizesOf({w: 0.06, d: 0.1, h: 0.95}, 0.9, 1, 1.2, 1.4, 1.6, 1.8, 2), ...kitted([90, {w: 1.05, d: 2.09, h: 1}, 'Bettkästen', 'storage boxes', {head: 'board', under: 'boxes', sides: 'wide'}])],
        params: [{...headParam, default: 'board'} as ParamSpec, underParam, sidesParam, beddingParam], slots: [bodySlot(lacquer()), headSlot, ...linen('#8fa3b3')],
    }),
    bedOf({
        id: 'bed-low', name: {de: 'Bett ohne Kopfteil', en: 'Bed without headboard'}, keywords: ['futonbett', 'plattformbett', 'gästebett', 'futon'], size: {w: 1.46, d: 2.1, h: 0.62},
        sizes: sizesOf({w: 0.06, d: 0.1, h: 0.62}, 0.9, 1.2, 1.4, 1.6, 1.8), resize: {h: false}, params: [], slots: [bodySlot(wood('walnut')), ...linen('#ded6c8')],
        min: {w: 0.8, d: 1.8, h: 0.62}, max: {w: 2.4, d: 2.4, h: 0.62},
        build: s => bed(s, {head: '', bedding: true}, true).parts(), symbol: s => bedSymbol(0.03, 0.03)(s, {bedding: true}),
    }),
    bedOf({
        id: 'bed-boxspring', name: {de: 'Boxspringbett', en: 'Box-spring bed'}, keywords: ['boxspring', 'doppelbett', 'polsterbett'], size: {w: 1.8, d: 2.12, h: 1.12},
        sizes: sizesOf({w: 0, d: 0.12, h: 1.12}, 1, 1.2, 1.4, 1.6, 1.8, 2), min: {w: 0.9, d: 1.9, h: 0.85}, max: {w: 2.2, d: 2.35, h: 1.5}, params: [beddingParam],
        slots: [{id: 'frame', label: {de: 'Bezug', en: 'Cover'}, finish: fabric('#8d8a85')}, {id: 'legs', label: {de: 'Füße', en: 'Legs'}, finish: painted('#26262a')}, ...linen('#ebe5da')],
        build: (s, p) => boxSpring(s, p).parts(), symbol: bedSymbol(0.11, 0.015),
    }),
    bedOf({
        id: 'bed-bunk', kinds: true, name: {de: 'Etagenbett', en: 'Bunk bed'}, category: 'kids', keywords: ['etagenbett', 'stockbett', 'hochbett', 'kinderzimmer', 'bunk', 'loft'], size: {w: 1.02, d: 2.1, h: 1.65},
        sizes: [
            {label: 'Etagenbett 90 × 200', size: {w: 1.02, d: 2.1, h: 1.65}, params: {lower: true}}, {label: 'Halbhoch 90 × 200', size: {w: 1.02, d: 2.1, h: 1.3}, params: {lower: false}},
            {label: 'Hochbett 90 × 200', size: {w: 1.02, d: 2.1, h: 2.05}, params: {lower: false}}, {label: 'Hochbett 140 × 200', size: {w: 1.52, d: 2.1, h: 2.05}, params: {lower: false}},
        ],
        min: {w: 0.8, d: 1.7, h: 1.2}, max: {w: 1.62, d: 2.3, h: 2.3},
        params: [{id: 'lower', label: {de: 'Unteres Bett', en: 'Lower bed'}, type: 'boolean', default: true}, beddingParam],
        slots: [bodySlot(wood('pine')), ...linen('#9db5a5')],
        build: (s, p) => bunk(s, p).parts(),
        symbol: ({w, d}, p) => mattressSymbol(new Plan().body(rectPath(0, 0, w, d)), w - 0.1, -d / 2 + 0.05, d / 2 - 0.05, p.bedding === true)
            .line(...[0.12, 0.22, 0.32].map(z => linePath([w / 2 - 0.1, d / 2 - z], [w / 2, d / 2 - z]))).paths,
    }),
    bedOf({
        id: 'bed-cot', name: {de: 'Gitterbett', en: 'Cot'}, category: 'kids', keywords: ['gitterbett', 'babybett', 'kinderbett', 'crib'], size: {w: 0.66, d: 1.24, h: 0.85},
        sizes: [{label: '60 × 120', size: {w: 0.66, d: 1.24, h: 0.85}}, {label: '70 × 140', size: {w: 0.76, d: 1.44, h: 0.85}}],
        min: {w: 0.55, d: 1, h: 0.75}, max: {w: 0.85, d: 1.49, h: 1}, params: [beddingParam], slots: [bodySlot(wood('beech')), ...linen('#dcc6a8')],
        build: (s, p) => cot(s, p).parts(),
        symbol: ({w, d}, p) => mattressSymbol(new Plan().body(rectPath(0, 0, w, d)), w - 0.065, -d / 2 + 0.045, d / 2 - 0.045, p.bedding === true).paths,
    }),
    {
        id: 'night-table', name: {de: 'Nachttisch', en: 'Night table'}, category: 'sleeping', keywords: ['nachttisch', 'nachtkommode', 'nachtschrank', 'bedside'],
        size: {w: 0.45, d: 0.4, h: 0.5}, min: {w: 0.3, d: 0.28, h: 0.35}, max: {w: 0.7, d: 0.55, h: 0.7}, mount: 'floor', snapBack: true, surface: 1,
        params: [{
            id: 'front', label: {de: 'Aufteilung', en: 'Layout'}, type: 'select', default: 'open', options: [
                {value: 'open', label: {de: 'Schublade und Fach', en: 'Drawer and shelf'}}, {value: 'drawers', label: {de: 'Zwei Schubladen', en: 'Two drawers'}},
            ],
        }],
        slots: [{id: 'frame', label: {de: 'Korpus', en: 'Body'}, finish: wood()}, {id: 'front', label: {de: 'Fronten', en: 'Fronts'}, finish: lacquer('#ebe4d5')}, {id: 'legs', label: {de: 'Füße', en: 'Legs'}, finish: wood()}, {id: 'handles', label: {de: 'Griffe', en: 'Handles'}, finish: metal('brass')}],
        build: ({w, d, h}, p) => {
            const m = new Model(), b = m.slot('frame'), t = 0.018, y0 = 0.13, bh = h - y0, half = (bh - 2 * t) / 2;
            for (const y of [y0, h - t]) b.box([0, y, 0], [w, t, d], {r: 0.003});
            for (const s of [-1, 1]) b.box([s * (w / 2 - t / 2), y0 + t, 0], [t, bh - 2 * t, d], {r: 0});
            b.box([0, y0 + t, -d / 2 + 0.006], [w - 2 * t, bh - 2 * t, 0.008], {r: 0}).box([0, y0 + t + half - t / 2, 0], [w - 2 * t, t, d - 0.02], {r: 0.001});
            const rows = p.front === 'open' ? [1] : [0, 1];
            for (const k of rows) {
                const y = y0 + t + k * half + (k ? t / 2 : 0) + 0.002, fh = half - t / 2 - 0.004;
                m.slot('front').box([0, y, d / 2 - 0.013], [w - 2 * t - 0.005, fh, 0.018], {r: 0.002});
                m.slot('handles').handle([0, y + fh / 2, d / 2 - 0.004], 'knob');
            }
            for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('legs').leg([x * (w / 2 - 0.05), y0 + 0.004, z * (d / 2 - 0.05)], [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03)], 0.015, 0.009);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, d / 2 - 0.025] as P2, [w / 2, d / 2 - 0.025])).paths,
    },
];

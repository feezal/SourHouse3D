// Dining, coffee and side tables, desks.
import type {V3} from '../../geom/mesh.ts';
import {
    Model, Plan, ellipseOutline, ellipsePath, lacquer, linePath, painted, plain, plastic, polyPath, rectPath, roundPath, spline, superOutline, wood,
} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {board, drawers, front, inset} from '../kit/cabinet.ts';
import type {Span} from '../kit/cabinet.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const BLACK = painted('#26262a');
const top = (finish: Finish): SlotSpec => ({id: 'top', label: {de: 'Tischplatte', en: 'Top'}, finish});
const legs = (finish: Finish): SlotSpec => ({id: 'legs', label: {de: 'Gestell', en: 'Frame'}, finish});
const corners = (x: number, z: number): P2[] => [[-x, -z], [x, -z], [x, z], [-x, z]];

const frameParam = (def: string): ParamSpec => ({
    id: 'frame', label: {de: 'Gestell', en: 'Frame'}, type: 'select', default: def, options: [
        {value: 'tapered', label: {de: 'Vier Beine, konisch', en: 'Four tapered legs'}},
        {value: 'square', label: {de: 'Vier Beine, kantig', en: 'Four square legs'}},
        {value: 'sled', label: {de: 'Kufen', en: 'Sled'}},
        {value: 'cross', label: {de: 'X-Gestell', en: 'X frame'}},
    ],
});

/** What carries a rectangular top of the size `w` × `d` whose underside is at `y`. */
function frame(m: Model, kind: string, w: number, d: number, y: number): void {
    const s = m.slot('legs');
    if (kind === 'tapered' || kind === 'square') {
        const k = kind === 'square', inset = k ? 0.035 : 0.09, [x, z] = [w / 2 - inset, d / 2 - inset], rail = Math.min(0.07, y * 0.15);
        for (const [a, b] of corners(x, z)) {
            if (k) s.box([a, 0, b], [0.07, y, 0.07], {r: 0.004});
            else s.leg([a, y, b], [a + Math.sign(a) * 0.05, 0, b + Math.sign(b) * 0.05], 0.027, 0.014, {seg: 16});
        }
        for (const b of [-z, z]) s.box([0, y - rail, b * 0.985], [2 * x, rail, 0.02], {r: 0.002});
        for (const a of [-x, x]) s.box([a * 0.99, y - rail, 0], [0.02, rail, 2 * z], {r: 0.002});
        return;
    }
    const x = w / 2 - Math.min(0.32, w * 0.18), z = d / 2 - 0.08;
    for (const a of [-x, x]) {
        if (kind === 'sled') s.bar(roundPath([[a, y - 0.008, -z], [a, 0.01, -z], [a, 0.01, z], [a, y - 0.008, z]], 0.014, 2, true), 0.08, 0.02, {closed: true, r: 0.002});
        else {
            s.box([a, y - 0.012, 0], [0.09, 0.012, 2 * z], {r: 0.002});
            for (const k of [-1, 1]) s.bar([[a, 0, k * (z - 0.04)], [a, y - 0.006, -k * (z - 0.04)]], 0.075, 0.035, {r: 0.002});
        }
    }
    if (w > 1.2) s.box([0, y - 0.05, 0], [2 * x, 0.04, 0.025], {r: 0.002});
}

const BLOCK = 0.036;
function rectTable({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model();
    m.slot('top').slab([0, h - BLOCK, 0], [w, BLOCK, d], {corner: 0.012, r: 0.005});
    frame(m, String(p.frame), w, d, h - BLOCK);
    return m;
}

/** Two halves, and between them the leaves when it is pulled out. */
function extendTable({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), s = m.slot('top'), t = 0.028, leaves = p.extended ? Math.min(0.55, w * 0.3) : 0, half = (w - leaves) / 2;
    const y = h - t, gap = 0.0016;
    for (const k of [-1, 1]) s.box([k * (leaves / 2 + half / 2 + gap / 2), y, 0], [half - gap, t, d], {r: 0.003});
    if (leaves) s.box([0, y, 0], [leaves - gap, t, d], {r: 0.002});
    // the frame stays where it is: it belongs to the closed table
    const [x, z] = [w / 2 - 0.05, d / 2 - 0.05];
    const f = m.slot('legs');
    for (const [a, b] of corners(x, z)) f.leg([a, y, b], [a, 0, b], 0.034, 0.024, {square: true});
    for (const b of [-1, 1]) f.box([0, y - 0.075, b * (z - 0.005)], [2 * x, 0.075, 0.022], {r: 0.002});
    for (const a of [-1, 1]) f.box([a * (x - 0.005), y - 0.075, 0], [0.022, 0.075, 2 * z], {r: 0.002});
    return m;
}

/** A desk of boards: two sides, a rail behind, on one side drawers, on the other a shelf; without drawers at the side one lies under the top. */
function panelDesk(m: Model, {w, d, h}: ItemSize, p: Params) {
    const b = m.slot('body'), t = 0.02, y = h - t, z: Span = [-d / 2, d / 2], x: Span = [-w / 2, w / 2], hold = {slot: 'body', handleSlot: 'legs', handle: 'bow', length: 0.1} as const;
    board(m.slot('top'), x, [y, h], z, 0.002);
    for (const q of [[x[0], x[0] + t], [x[1] - t, x[1]]] as Span[]) board(b, q, [0, y], z, 0.0015);
    board(b, inset(x, t), [y - 0.28, y], [z[0], z[0] + 0.012]);
    if (p.drawers === 'none') {
        board(b, inset(x, t), [y - 0.115, y - 0.1], [z[0], z[1] - 0.03]);
        front(m, inset(x, t), [y - 0.1, y], z[1] - 0.03, hold);
        return m.parts();
    }
    m.group({mirror: p.drawers === 'left'}, () => {
        const bw = Math.min(0.36, w * 0.36), a = x[1] - bw;
        board(b, [a, a + t], [0, y], [z[0], z[1] - 0.004]);
        board(b, [a + t, x[1] - t], [0.03, 0.05], [z[0], z[1] - 0.03]);
        board(b, [a + t, x[1] - t], [0.03, y], [z[0], z[0] + 0.008]);
        // drawers above, an open compartment below
        const low = y * 0.42;
        board(b, [a + t, x[1] - t], [low, low + 0.018], [z[0], z[1] - 0.012]);
        drawers(m, [a + t, x[1] - t], [low + 0.02, y - 0.002], z[1] - 0.03, [1, 1.5, 1.9], hold);
        // the shelf over the knees, with room for a keyboard
        board(b, [x[0] + t, a], [y - 0.115, y - 0.1], [z[0] + 0.012, z[1] - 0.05]);
    });
    return m.parts();
}
/** A top on a slim unit of drawers, two legs at the other end. */
function unitDesk(m: Model, {w, d}: ItemSize, p: Params, y: number) {
    const k = p.drawers === 'left' ? -1 : 1, bw = Math.min(0.36, w * 0.36), z: Span = [-d / 2 + 0.01, d / 2 - 0.01], b = m.slot('body');
    const ends = p.drawers === 'none' ? [-1, 1] : [-k];
    for (const a of ends) for (const c of [-1, 1]) m.slot('legs').leg([a * (w / 2 - 0.07), y, c * (d / 2 - 0.07)], [a * (w / 2 - 0.045), 0, c * (d / 2 - 0.045)], 0.021, 0.014);
    if (p.drawers !== 'none') {
        const c = k * (w / 2 - bw / 2 - 0.005), x: Span = [c - bw / 2, c + bw / 2];
        board(b, x, [0.05, y], [z[0], z[1] - 0.02], 0.001);
        board(b, inset(x, 0.02), [0, 0.05], [z[0] + 0.02, z[1] - 0.05]);
        drawers(m, x, [0.05, y - 0.004], z[1] - 0.019, [0.7, 0.7, 1, 1, 1.25], {slot: 'body', gap: 0.007});
    }
    return m.parts();
}

const roundFrame: ParamSpec = {
    id: 'frame', label: {de: 'Gestell', en: 'Frame'}, type: 'select', default: 'legs', options: [
        {value: 'legs', label: {de: 'Vier Beine', en: 'Four legs'}}, {value: 'trumpet', label: {de: 'Säule auf Fußkreuz', en: 'Column on crossed feet'}},
        {value: 'column', label: {de: 'Lamellensäule', en: 'Slatted drum'}},
    ],
};
function roundTable({w, d, h}: ItemSize, p: Params, t = 0.03): Model {
    const m = new Model(), y = h - t, s = m.slot('legs'), r = Math.min(w, d) / 2, round = Math.abs(w - d) < 0.01;
    m.slot('top').extrude([0, y, 0], round ? ellipseOutline(w / 2, d / 2, 64) : superOutline(w, d, 2.35, 72), t, {r: 0.009});
    if (p.frame === 'trumpet') {
        // 'trumpet' is the name houses have stored for the one foot in the middle. It is a turned column: below, two feet cross and rise
        // to it, so that only their ends stand; above, two cleats cross under the top
        const k = Math.max(0.85, Math.min(1.3, r / 0.6)), [fw, fh, lift] = [0.085 * k, 0.07 * k, 0.025], y0 = lift + fh * 0.6, y1 = y - 0.033;
        for (const [len, turn] of [[w * 0.33, 0], [d * 0.33, 90]] as const) {
            const foot = Array.from({length: 13}, (_, i): V3 => {
                const v = i / 12, q = Math.sin(Math.PI * v), a = turn * Math.PI / 180, e = (2 * v - 1) * len;
                return [Math.cos(a) * e, fh / 2 * (0.55 + 0.45 * q) + lift * q * q, Math.sin(a) * e];
            });
            s.bar(foot, fw, fh, {r: 0.008, scale: v => 0.55 + 0.45 * Math.sin(Math.PI * v)});
            s.box([0, y1, 0], [turn ? 0.06 : w * 0.5, 0.034, turn ? d * 0.5 : 0.06], {r: 0.006});
        }
        const c = 0.056 * k, turned: P2[] = [[c * 1.5, y0], [c * 1.56, y0 + 0.02], [c * 1.1, y0 + 0.05], [c * 0.98, y0 + 0.07], [c * 1.12, y0 + (y1 - y0) * 0.38], [c * 0.9, y1 - 0.1], [c * 0.86, y1 - 0.05]];
        s.lathe([0, 0, 0], [[0, y0 - 0.03], [c * 1.5, y0 - 0.03], ...spline<P2>(turned, 4), [c * 1.25, y1 - 0.035], [c * 1.3, y1 + 0.004], [0, y1 + 0.004]], {seg: 28, crease: 40});
    } else if (p.frame === 'column') {
        const [a, b] = [Math.max(0.12, w * 0.24), Math.max(0.12, d * 0.24)], n = Math.round((a + b) * 45);
        s.extrude([0, 0, 0], ellipseOutline(a - 0.012, b - 0.012, 32), y, {r: 0.002});
        for (let i = 0; i < n; i++) {
            const g = 2 * Math.PI * i / n;
            s.leg([Math.cos(g) * a, y, Math.sin(g) * b], [Math.cos(g) * a, 0, Math.sin(g) * b], 0.011, 0.011, {seg: 6});
        }
    } else {
        for (const [a, b] of corners(1, 1)) {
            const at = (x: number, z: number): P2 => [a * x * 0.7071, b * z * 0.7071];
            const [t0, t1] = [at(w * 0.3, d * 0.3), at(w * 0.43, d * 0.43)];
            s.leg([t0[0], y, t0[1]], [t1[0], 0, t1[1]], Math.min(0.026, h * 0.045), Math.min(0.014, h * 0.028), {seg: 16});
            s.box([t0[0] / 2, y - 0.045, t0[1] / 2], [Math.hypot(...t0), 0.04, 0.022], {turn: Math.atan2(t0[1], t0[0]) * 180 / Math.PI, r: 0.002});
        }
    }
    return m;
}
const roundSymbol = ({w, d}: ItemSize) => new Plan().body(Math.abs(w - d) < 0.01 ? ellipsePath(0, 0, w / 2, d / 2) : polyPath(superOutline(w, d, 2.35, 72))).paths;
const rectSymbol = ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0, w, d, 0.012)).paths;

const WORDS = ['tisch', 'table'];
const table = (o: Omit<ItemType, 'mount' | 'surface'> & {mount?: ItemType['mount']}): ItemType =>
    ({mount: 'floor', surface: 1, ...o, keywords: [...WORDS, ...(o.keywords ?? [])]});
const sizes = (h: number, ...s: [number, number][]): NonNullable<ItemType['sizes']> => s.map(([w, d]) => ({label: `${Math.round(w * 100)} × ${Math.round(d * 100)}`, size: {w, d, h}}));

/** The device under the top of the purifier's table: its radius (a share of the width), its underside and its upper edge. The air leaves through the gap above it. */
const deviceOf = ({w, h}: ItemSize): {r: number; low: number; high: number} => {
    const high = h - 0.02 - 0.015;
    return {r: w * 0.415, low: high - h * 0.218, high};
};
/** A round table that carries a flat air purifier. The legs run up beside the device to the closed top and hold both, with a gap between them. */
function purifierTable(size: ItemSize): Model {
    const {w, d, h} = size, m = new Model(), k = d / w, {r, low, high} = deviceOf(size), under = h - 0.02, tall = high - low;
    m.slot('top').extrude([0, under, 0], ellipseOutline(w / 2, d / 2, 72), 0.02, {r: 0.006});
    const body = m.slot('body'), grille = m.slot('grille'), dark = m.slot('filter', {finish: plastic('#3a3b3d', 'matt')}), ribs = [low + tall * 0.3, high - tall * 0.14] as const, round = {seg: 64, squash: k, crease: 50};
    // a shallow bowl below, a rim above, and the dark filter behind the ribs between them
    body.lathe([0, 0, 0], [[0, low], [r * 0.72, low], [r * 0.86, low + tall * 0.035], [r * 0.95, low + tall * 0.12], [r * 0.99, low + tall * 0.22], [r, ribs[0]], [r - 0.012, ribs[0]]], round)
        .lathe([0, 0, 0], [[r - 0.012, ribs[1]], [r, ribs[1]], [r, high - 0.003], [r - 0.003, high], [r * 0.8, high], [r * 0.8, high - 0.004]], round);
    dark.lathe([0, 0, 0], [[r - 0.011, ribs[0] - 0.001], [r - 0.011, ribs[1] + 0.001]], round)
        // under the top one looks into the dark of the outlet, not through to the other side
        .lathe([0, 0, 0], [[r * 0.8, high - 0.002], [r * 0.7, high - 0.002], [r * 0.7, under + 0.001]], round);
    // a smooth field in the front carries the knob
    const field = 0.2, n = 84;
    for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n * 2 * Math.PI, off = Math.abs(a - Math.PI / 2);
        if (off > field) grille.box([Math.cos(a) * (r - 0.006), ribs[0], Math.sin(a) * (r - 0.006) * k], [0.011, ribs[1] - ribs[0], 0.007], {r: 0, turn: (i + 0.5) / n * 360});
    }
    const wide = field + 0.03, middle = (ribs[0] + ribs[1]) / 2, knob = Math.min(0.019, (ribs[1] - ribs[0]) * 0.36);
    body.surface(10, 1, (u, v) => {
        const a = Math.PI / 2 + (0.5 - u) * 2 * wide;
        return [Math.cos(a) * (r - 0.0005), ribs[0] - 0.001 + v * (ribs[1] - ribs[0] + 0.002), Math.sin(a) * (r - 0.0005) * k];
    });
    m.slot('control').cylinder([0, middle, r * k - 0.002], knob, 0.013, {tilt: -90, edge: 0.002, seg: 32});
    dark.box([0, middle + knob * 0.45, r * k + 0.0108], [0.002, knob * 0.4, 0.0008], {r: 0});
    for (let i = 0; i < 4; i++) {
        const a = (45 + i * 90) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a) * k;
        m.slot('legs').leg([c * (r + 0.01), under + 0.001, s * (r + 0.01)], [c * (w / 2 - 0.013), 0, s * (w / 2 - 0.013)], 0.015, 0.011, {seg: 16});
    }
    return m;
}

export const tables: ItemType[] = [
    table({
        id: 'table-dining', name: {de: 'Esstisch', en: 'Dining table'}, category: 'dining', keywords: ['esstisch', 'küchentisch', 'esszimmer', 'dining', 'quadratisch', 'square'],
        size: {w: 1.8, d: 0.9, h: 0.75}, sizes: sizes(0.75, [0.8, 0.8], [1.2, 0.8], [1.4, 0.9], [1.6, 0.9], [2, 1], [2.4, 1]).concat([{label: {de: '140 × 80, Höhe 105', en: '140 × 80, 105 high'}, size: {w: 1.4, d: 0.8, h: 1.05}, params: {frame: 'square'}}]),
        min: {w: 0.6, d: 0.6, h: 0.65}, max: {w: 3.6, d: 1.4, h: 1.1}, params: [frameParam('sled')], slots: [top(wood()), legs(BLACK)],
        build: (s, p) => rectTable(s, p).parts(), symbol: rectSymbol,
    }),
    table({
        id: 'table-square', name: {de: 'Esstisch, quadratisch', en: 'Dining table, square'}, category: 'dining', keywords: ['esstisch', 'quadratisch', 'square', 'küchentisch'],
        size: {w: 0.9, d: 0.9, h: 0.75}, sizes: sizes(0.75, [0.7, 0.7], [0.8, 0.8], [1, 1], [1.2, 1.2], [1.4, 1.4]),
        min: {w: 0.6, d: 0.6, h: 0.65}, max: {w: 1.8, d: 1.8, h: 1.1}, params: [frameParam('tapered')], slots: [top(wood()), legs(wood())],
        build: (s, p) => rectTable(s, p).parts(), symbol: rectSymbol,
    }),
    table({
        id: 'table-round', name: {de: 'Esstisch, rund', en: 'Dining table, round'}, category: 'dining', keywords: ['esstisch', 'rund', 'round'], modern: true,
        size: {w: 1.2, d: 1.2, h: 0.75}, sizes: sizes(0.75, [0.8, 0.8], [1, 1], [1.1, 1.1], [1.3, 1.3], [1.5, 1.5]).concat([{label: {de: '⌀ 103, Säule', en: '⌀ 103, drum foot'}, size: {w: 1.03, d: 1.03, h: 0.75}, params: {frame: 'column'}}]),
        min: {w: 0.6, d: 0.6, h: 0.65}, max: {w: 2, d: 2, h: 1.1}, params: [roundFrame], slots: [top(wood()), legs(wood())],
        build: (s, p) => roundTable(s, p).parts(), symbol: roundSymbol,
    }),
    table({
        id: 'table-oval', name: {de: 'Esstisch, oval', en: 'Dining table, oval'}, category: 'dining', keywords: ['esstisch', 'oval', 'bootsform'],
        size: {w: 2, d: 1.05, h: 0.75}, sizes: sizes(0.75, [1.6, 0.9], [1.8, 1], [2.2, 1.1], [2.4, 1.1]),
        min: {w: 1.2, d: 0.7, h: 0.65}, max: {w: 3.2, d: 1.5, h: 1.1}, params: [{...roundFrame, default: 'column'} as ParamSpec], slots: [top(wood('walnut')), legs(wood('walnut'))],
        build: (s, p) => roundTable(s, p).parts(), symbol: roundSymbol,
    }),
    table({
        id: 'table-extendable', name: {de: 'Ausziehtisch', en: 'Extending table'}, category: 'dining', keywords: ['esstisch', 'ausziehbar', 'ausziehtisch', 'extendable'],
        size: {w: 1.6, d: 0.9, h: 0.75}, min: {w: 0.9, d: 0.7, h: 0.65}, max: {w: 3.4, d: 1.2, h: 0.85},
        sizes: [
            {label: '160 × 90', size: {w: 1.6, d: 0.9, h: 0.75}, params: {extended: false}}, {label: '160 → 210', size: {w: 2.1, d: 0.9, h: 0.75}, params: {extended: true}},
            {label: '120 × 80', size: {w: 1.2, d: 0.8, h: 0.75}, params: {extended: false}}, {label: '120 → 160', size: {w: 1.6, d: 0.8, h: 0.75}, params: {extended: true}},
        ],
        params: [{id: 'extended', label: {de: 'Ausgezogen', en: 'Pulled out'}, type: 'boolean', default: false}], slots: [top(wood('beech')), legs(lacquer())],
        build: (s, p) => extendTable(s, p).parts(),
        symbol: ({w, d}, p) => {
            const l = p.extended ? Math.min(0.55, w * 0.3) / 2 : 0;
            return new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...(l ? [-l, l] : [0]).map(x => linePath([x, -d / 2], [x, d / 2]))).paths;
        },
    }),
    table({
        id: 'table-bar', name: {de: 'Stehtisch', en: 'Bar table'}, category: 'dining', keywords: ['bartisch', 'stehtisch', 'theke', 'high table'],
        size: {w: 0.7, d: 0.7, h: 1.05}, min: {w: 0.5, d: 0.5, h: 0.9}, max: {w: 1.2, d: 1.2, h: 1.15}, slots: [top(wood()), legs(BLACK)],
        build: ({w, d, h}) => {
            const m = new Model(), foot = Math.min(w, d) * 0.34;
            m.slot('top').extrude([0, h - 0.028, 0], ellipseOutline(w / 2, d / 2, 56), 0.028, {r: 0.008});
            m.slot('legs').cylinder([0, 0, 0], foot, 0.012, {edge: 0.004}).cylinder([0, 0.012, 0], 0.035, h - 0.05).cylinder([0, h - 0.04, 0], foot * 0.7, 0.012);
            return m.parts();
        },
        symbol: roundSymbol,
    }),
    table({
        id: 'table-coffee', name: {de: 'Couchtisch', en: 'Coffee table'}, category: 'living', modern: true, keywords: ['couchtisch', 'wohnzimmertisch', 'beistelltisch', 'coffee'],
        size: {w: 1.1, d: 0.6, h: 0.42}, min: {w: 0.5, d: 0.4, h: 0.28}, max: {w: 1.6, d: 1.1, h: 0.55},
        params: [{id: 'shelf', label: {de: 'Ablage', en: 'Shelf'}, type: 'boolean', default: true}], slots: [top(wood()), legs(wood())],
        build: ({w, d, h}, p) => {
            const m = new Model(), t = 0.025, [x, z] = [w / 2 - 0.075, d / 2 - 0.075], f = m.slot('legs');
            m.slot('top').slab([0, h - t, 0], [w, t, d], {corner: 0.07, r: 0.008});
            for (const [a, b] of corners(1, 1)) f.leg([a * x, h - t, b * z], [a * (x + 0.05), 0, b * (z + 0.05)], 0.019, 0.011);
            for (const b of [-z, z]) f.box([0, h - t - 0.035, b], [2 * x, 0.035, 0.018], {r: 0.002});
            for (const a of [-x, x]) f.box([a, h - t - 0.035, 0], [0.018, 0.035, 2 * z], {r: 0.002});
            if (p.shelf) {
                const y = h * 0.36, k = 0.05 * (1 - y / h);
                for (const b of [-1, 1]) f.tube([[-x - k, y, b * (z + k)], [x + k, y, b * (z + k)]], 0.007);
                m.slot('top').slats([0, y + 0.004, 0], [2 * x, 0.01, 2 * (z + k) + 0.02], Math.round(x * 2 / 0.05), 'x', {gap: 0.025, r: 0.002});
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.07)).paths,
    }),
    table({
        id: 'table-coffee-round', name: {de: 'Couchtisch-Set, rund', en: 'Coffee table set, round'}, category: 'living', keywords: ['couchtisch', 'rund', 'satztisch', 'nesting', 'beistelltisch'],
        size: {w: 1.15, d: 0.8, h: 0.42}, min: {w: 0.7, d: 0.5, h: 0.3}, max: {w: 1.7, d: 1.2, h: 0.55},
        slots: [top(wood('walnut')), {id: 'top2', label: {de: 'Kleine Platte', en: 'Small top'}, finish: plain('marble')}, legs(BLACK)],
        build: ({w, d, h}) => {
            const m = new Model(), f = m.slot('legs');
            const one = (slot: string, x: number, z: number, r: number, y: number) => {
                m.slot(slot).extrude([x, y - 0.02, z], ellipseOutline(r, r, 56), 0.02, {r: 0.006});
                const ring = (k: number, at: number): V3[] => Array.from({length: 40}, (_, i): V3 => [x + Math.cos(i * Math.PI / 20) * k, at, z + Math.sin(i * Math.PI / 20) * k]);
                f.tube(ring(r - 0.03, 0.007), 0.007, {closed: true, sides: 6});
                for (let i = 0; i < 3; i++) {
                    const a = (30 + i * 120) * Math.PI / 180, [c, s] = [x + Math.cos(a) * (r - 0.03), z + Math.sin(a) * (r - 0.03)];
                    f.tube([[c, 0.007, s], [c, y - 0.019, s]], 0.007);
                }
            };
            const r = Math.min(d / 2, w * 0.36), q = Math.min(r * 0.68, w * 0.26);
            one('top', -w / 2 + r, -d / 2 + r, r, h);
            one('top2', w / 2 - q, d / 2 - q, q, h - 0.07);
            return m.parts();
        },
        symbol: ({w, d}) => {
            const r = Math.min(d / 2, w * 0.36), q = Math.min(r * 0.68, w * 0.26);
            return new Plan().body(ellipsePath(w / 2 - q, d / 2 - q, q), ellipsePath(-w / 2 + r, -d / 2 + r, r)).paths;
        },
    }),
    table({
        id: 'table-side', name: {de: 'Beistelltisch', en: 'Side table'}, category: 'living', keywords: ['beistelltisch', 'tablett', 'tabletttisch', 'side table', 'tray table', 'rund'], flatpack: true,
        sizes: [{label: '⌀ 42 × 50', size: {w: 0.42, d: 0.42, h: 0.5}}, {label: '⌀ 45 × 53', size: {w: 0.45, d: 0.45, h: 0.53}}],
        size: {w: 0.42, d: 0.42, h: 0.5}, min: {w: 0.3, d: 0.3, h: 0.35}, max: {w: 0.7, d: 0.7, h: 0.7}, slots: [top(painted('#33503f')), legs(painted('#33503f'))],
        build: ({w, d, h}) => {
            const m = new Model(), r = w / 2, k = d / w, y = h - 0.028;
            m.slot('top').lathe([0, y, 0], [[0, 0], [r - 0.01, 0], [r - 0.003, 0.004], [r, 0.012], [r, 0.028], [r - 0.004, 0.028], [r - 0.005, 0.014], [r - 0.012, 0.005], [0, 0.005]], {seg: 48, squash: k});
            for (let i = 0; i < 3; i++) {
                const a = (90 + i * 120) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a) * k;
                m.slot('legs').leg([c * r * 0.62, y + 0.002, s * r * 0.62], [c * (r - 0.008), 0, s * (r - 0.008)], 0.009, 0.007, {seg: 10});
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w / 2 - 0.015, d / 2 - 0.015)).paths,
    }),
    table({
        id: 'table-air-purifier', name: {de: 'Beistelltisch mit Luftreiniger', en: 'Side table with air purifier'}, category: 'living',
        keywords: ['beistelltisch', 'luftreiniger', 'luftreinigertisch', 'luftfilter', 'filter', 'lüfter', 'feinstaub', 'pollen', 'rund', 'side table', 'air purifier', 'air cleaner', 'smart home'],
        size: {w: 0.54, d: 0.54, h: 0.55}, min: {w: 0.4, d: 0.4, h: 0.42}, max: {w: 0.75, d: 0.75, h: 0.75},
        slots: [
            top(wood('birch')), {id: 'legs', label: {de: 'Beine', en: 'Legs'}, finish: wood('birch')}, {id: 'body', label: {de: 'Gerät', en: 'Device'}, finish: plastic('#f1f0ec', 'matt')},
            {id: 'grille', label: {de: 'Lüftungsgitter', en: 'Air grilles'}, finish: plastic('#c9c8c3', 'matt')}, {id: 'control', label: {de: 'Drehregler', en: 'Control knob'}, finish: plastic('#f1f0ec')},
        ],
        build: size => purifierTable(size).parts(), airflow: size => {
            const {r, high} = deviceOf(size), gap = size.h - 0.02 - high;
            return {at: [0, high + gap / 2, 0], ring: [2 * r, 2 * r * size.d / size.w], height: gap};
        },
        symbol: size => {
            const {w, d} = size, {r} = deviceOf(size);
            return new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).dash(ellipsePath(0, 0, r, r * d / w)).paths;
        },
    }),
    table({
        id: 'table-console', name: {de: 'Konsolentisch', en: 'Console table'}, category: 'living', keywords: ['konsole', 'flur', 'diele', 'console'], snapBack: true,
        size: {w: 1.1, d: 0.32, h: 0.8}, min: {w: 0.6, d: 0.22, h: 0.65}, max: {w: 1.8, d: 0.5, h: 1}, slots: [top(wood()), legs(BLACK)],
        build: ({w, d, h}) => {
            const m = new Model(), [x, z] = [w / 2 - 0.01, d / 2 - 0.01], f = m.slot('legs');
            m.slot('top').box([0, h - 0.025, 0], [w, 0.025, d], {r: 0.003}).box([0, 0.16, 0], [w - 0.04, 0.02, d - 0.04], {r: 0.003});
            for (const [a, b] of corners(x, z)) f.box([a, 0, b], [0.02, h - 0.025, 0.02], {r: 0.002});
            for (const a of [-x, x]) f.box([a, 0.14, 0], [0.02, 0.02, 2 * z], {r: 0.002}).box([a, h - 0.045, 0], [0.02, 0.02, 2 * z], {r: 0.002});
            for (const b of [-z, z]) f.box([0, 0.14, b], [2 * x, 0.02, 0.02], {r: 0.002}).box([0, h - 0.045, b], [2 * x, 0.02, 0.02], {r: 0.002});
            return m.parts();
        },
        symbol: rectSymbol,
    }),
    table({
        id: 'desk', name: {de: 'Schreibtisch', en: 'Desk'}, category: 'office', modern: true, keywords: ['schreibtisch', 'büro', 'arbeitszimmer', 'desk', 'schülerschreibtisch', 'computertisch'], snapBack: true, flatpack: true,
        size: {w: 1.4, d: 0.65, h: 0.75}, min: {w: 0.7, d: 0.45, h: 0.6}, max: {w: 2.2, d: 1, h: 0.85},
        sizes: [
            ...sizes(0.75, [1, 0.5], [1.2, 0.6], [1.6, 0.8]).map(s => ({...s, params: {base: 'legs'}})),
            {label: {de: '105 × 50, mit Fächern', en: '105 × 50, with shelves'}, size: {w: 1.05, d: 0.5, h: 0.75}, params: {base: 'panels', drawers: 'left'}},
            {label: {de: '73 × 50, eine Schublade', en: '73 × 50, one drawer'}, size: {w: 0.73, d: 0.5, h: 0.75}, params: {base: 'panels', drawers: 'none'}},
            {label: {de: '140 × 60, Container', en: '140 × 60, drawer unit'}, size: {w: 1.4, d: 0.6, h: 0.73}, params: {base: 'unit', drawers: 'right'}},
        ],
        params: [{
            id: 'base', label: {de: 'Bauart', en: 'Construction'}, type: 'select', default: 'legs', options: [
                {value: 'legs', label: {de: 'Vier Beine', en: 'Four legs'}}, {value: 'panels', label: {de: 'Seitenwände', en: 'Side panels'}},
                {value: 'unit', label: {de: 'Platte auf Schubladenelement', en: 'Top on a drawer unit'}},
            ],
        }, {
            id: 'drawers', label: {de: 'Schubladen', en: 'Drawers'}, type: 'select', default: 'right', options: [
                {value: 'none', label: {de: 'Keine', en: 'None'}}, {value: 'left', label: {de: 'Links', en: 'Left'}}, {value: 'right', label: {de: 'Rechts', en: 'Right'}},
            ],
        }],
        slots: [top(wood()), legs(wood()), {id: 'body', label: {de: 'Schubladen', en: 'Drawers'}, finish: lacquer('#ebe4d5')}],
        // a plain desk of boards is white all over
        wears: (p): Record<string, Finish> => (p.base === 'legs' ? {} : {top: lacquer(), body: lacquer(), legs: p.base === 'unit' ? lacquer() : painted('#a9abad')}),
        build: (size, p) => {
            const {w, d, h} = size, m = new Model(), t = 0.028, y = h - t;
            if (p.base === 'panels') return panelDesk(m, size, p);
            m.slot('top').slab([0, y, 0], [w, t, d], {corner: p.base === 'unit' ? 0.004 : 0.02, r: p.base === 'unit' ? 0.002 : 0.005});
            if (p.base === 'unit') return unitDesk(m, size, p, y);
            frame(m, 'tapered', w, d, y);
            if (p.drawers !== 'none') {
                const bw = Math.min(0.42, w * 0.34), x = (p.drawers === 'left' ? -1 : 1) * (w / 2 - 0.125 - bw / 2), bh = 0.26, deep = d - 0.17, b = m.slot('body');
                b.box([x, y - bh, -0.005], [bw, bh, deep], {r: 0.003});
                for (const k of [0, 1]) {
                    b.box([x, y - bh + 0.004 + k * 0.128, deep / 2 + 0.002], [bw - 0.006, 0.124, 0.018], {r: 0.003});
                    m.slot('legs').handle([x, y - bh + 0.066 + k * 0.128, deep / 2 + 0.011], 'knob');
                }
            }
            return m.parts();
        },
        symbol: ({w, d}, p) => {
            const s = new Plan().body(rectPath(0, 0, w, d, 0.012)), k = p.drawers === 'left' ? -1 : 1;
            if (p.base !== 'legs' && p.drawers !== 'none') s.dash(linePath([k * (w / 2 - 0.36), -d / 2], [k * (w / 2 - 0.36), d / 2]));
            return s.paths;
        },
    }),
    table({
        id: 'desk-sit-stand', name: {de: 'Schreibtisch, höhenverstellbar', en: 'Sit-stand desk'}, category: 'office', keywords: ['schreibtisch', 'höhenverstellbar', 'stehschreibtisch', 'elektrisch', 'gaming', 'standing'], snapBack: true,
        size: {w: 1.6, d: 0.8, h: 0.74}, sizes: [{label: 'Sitzen', size: {w: 1.6, d: 0.8, h: 0.74}}, {label: 'Stehen', size: {w: 1.6, d: 0.8, h: 1.12}}, {label: '180 × 80', size: {w: 1.8, d: 0.8, h: 0.74}}, {label: {de: '160 × 80, tief gestellt', en: '160 × 80, set low'}, size: {w: 1.6, d: 0.8, h: 0.68}}],
        min: {w: 1, d: 0.6, h: 0.62}, max: {w: 2.2, d: 1, h: 1.28},
        slots: [top(wood()), legs(painted('#ecebe7')), {id: 'panel', label: {de: 'Bedienteil', en: 'Controls'}, finish: plastic('#2a2b2e')}],
        build: ({w, d, h}) => {
            const m = new Model(), y = h - 0.025, x = w / 2 - 0.2, f = m.slot('legs');
            m.slot('top').slab([0, y, 0], [w, 0.025, d], {corner: 0.03, r: 0.004});
            for (const a of [-x, x]) {
                f.box([a, 0, 0], [0.08, 0.03, d - 0.1], {r: 0.008}).box([a, 0.028, 0], [0.09, 0.53, 0.06], {r: 0.003});
                f.box([a, 0.5, 0], [0.075, y - 0.5 - 0.03, 0.045], {r: 0.002}).box([a, y - 0.035, 0], [0.09, 0.035, d - 0.16], {r: 0.004});
            }
            f.box([0, y - 0.045, 0], [2 * x, 0.04, 0.12], {r: 0.004});
            m.slot('panel').box([w / 2 - 0.2, y - 0.02, d / 2 - 0.035], [0.14, 0.02, 0.05], {r: 0.005});
            return m.parts();
        },
        symbol: rectSymbol,
    }),
];

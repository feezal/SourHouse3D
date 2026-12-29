// Seats and beds that change: a sofa made of sections, sofa beds, a day-bed, a wing armchair, a low bed that is turned over.
// The sizes are common ones from shops, the forms are our own.
import {Model, Plan, fabric, lacquer, linePath, painted, plain, polyPath, rectPath, spline, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {choice, flag, front, inset, split} from '../kit/cabinet.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, Params, SlotSpec} from '../types.ts';
import {beddingParam, linen, mattress, mattressSymbol} from './beds.ts';
import {sofaSize as size} from './seating.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const cover = (f: Finish) => slot('fabric', 'Bezug', 'Cover', f);
const pillows = (f: Finish) => slot('pillows', 'Kissen', 'Cushions', f);
const feet = (f: Finish) => slot('legs', 'Füße', 'Legs', f);
const SOFA = ['sofa', 'couch', 'wohnzimmer', 'polster'];

/* ---------- sofa of sections ---------- */

const SECTION = 0.93, ARM = 0.07;
function sections({w, d}: ItemSize, p: Params) {
    const l = p.arms === 'both' || p.arms === 'left' ? ARM : 0, r = p.arms === 'both' || p.arms === 'right' ? ARM : 0;
    const x0 = -w / 2 + l, x1 = w / 2 - r, n = Math.max(1, Math.round((x1 - x0) / SECTION)), cells = split([x0, x1], n);
    const chaise = p.chaise === 'left' ? 0 : p.chaise === 'right' ? n - 1 : -1;
    return {l, r, x0, x1, cells, chaise, front: chaise < 0 ? d / 2 : -d / 2 + Math.min(0.99, d - 0.3)};
}
const sofaSections: ItemType = {
    id: 'sofa-modular', name: {de: 'Modulsofa', en: 'Modular sofa'}, category: 'living',
    keywords: [...SOFA, 'modul', 'element', 'sitzelement', 'recamiere', 'chaiselongue', 'wohnlandschaft', 'sectional', 'chaise', 'tief'],
    size: {w: 2.85, d: 1.51, h: 0.83}, min: {w: 0.6, d: 0.8, h: 0.7}, max: {w: 4, d: 1.8, h: 1}, mount: 'floor', snapBack: true, surface: 0.4 / 0.83,
    sizes: [
        size(2.85, 1.51, 0.83, {chaise: 'right', arms: 'left'}), size(2.93, 0.99, 0.83, {chaise: 'none', arms: 'both'}), size(2, 0.99, 0.83, {chaise: 'none', arms: 'both'}),
        {...size(0.93, 0.99, 0.83, {chaise: 'none', arms: 'none'}), label: {de: 'Element 93 × 99 × 83', en: 'Section 93 × 99 × 83'}},
        {...size(0.93, 1.51, 0.83, {chaise: 'right', arms: 'none'}), label: {de: 'Recamiere 93 × 151 × 83', en: 'Chaise 93 × 151 × 83'}},
    ],
    params: [
        choice('chaise', 'Recamiere (von vorn gesehen)', 'Chaise (seen from the front)', {right: ['Rechts', 'Right'], left: ['Links', 'Left'], none: ['Ohne', 'None']}),
        choice('arms', 'Armlehnen (von vorn gesehen)', 'Arms (seen from the front)', {left: ['Links', 'Left'], right: ['Rechts', 'Right'], both: ['Beide', 'Both'], none: ['Ohne', 'None']}),
    ],
    slots: [cover(fabric('#b9ad9b', 'coarse')), pillows(fabric('#c9bfae', 'coarse')), feet(painted('#3a3a3c'))],
    build(s, p) {
        const m = new Model(), {l, r, cells, chaise, front: f} = sections(s, p), {w, d, h} = s, fab = m.slot('fabric'), b = -d / 2, low = 0.13, seat = 0.4, back = h - 0.15;
        cells.forEach(([a, c], i) => {
            const to = i === chaise ? d / 2 : f, x = (a + c) / 2, cw = c - a;
            fab.box([x, low, (b + to) / 2], [cw - 0.004, 0.1, to - b - 0.004], {r: 0.02});
            fab.cushion([x, low + 0.095, (b + 0.12 + to) / 2], [cw - 0.006, seat - low - 0.095, to - b - 0.124], {r: 0.05, crown: 0.022, bulge: 0.006, div: [3, 1, 3], seg: 2});
            fab.cushion([x, low + 0.02, b + 0.07], [cw - 0.004, back - low - 0.02, 0.14], {r: 0.04, crown: 0.004, bulge: 0.003, seg: 1});
            // the loose cushion stands higher than the back it leans on
            m.slot('pillows').cushion([x, seat - 0.015, b + 0.25], [cw - 0.05, h - seat + 0.012, 0.2], {tilt: 11, r: 0.075, crown: 0.03, bulge: 0.02, div: [3, 3, 1], seg: 2});
            for (const [q, z] of [[a, b + 0.08], [c, b + 0.08], [a, to - 0.08], [c, to - 0.08]] as P2[]) {
                const at = q === a ? q + (i ? 0.03 : 0.06) : q - (i < cells.length - 1 ? 0.03 : 0.06);
                m.slot('legs').cylinder([at, 0, z], 0.012, low + 0.002, {top: 0.014, seg: 12});
            }
        });
        for (const k of [l && -1, r && 1]) {
            if (!k) continue;
            const to = chaise === (k < 0 ? 0 : cells.length - 1) ? Math.min(f, d / 2) : f;
            fab.cushion([k * (w / 2 - ARM / 2), low, (b + to) / 2], [ARM, 0.6 - low, to - b], {r: 0.032, crown: 0.004, bulge: 0.002, div: [1, 2, 4], seg: 2});
        }
        return m.parts();
    },
    symbol(s, p) {
        const {l, r, cells, chaise, front: f} = sections(s, p), {w, d} = s, b = -d / 2, plan = new Plan();
        if (chaise < 0) plan.body(rectPath(0, 0, w, d, 0.04));
        else {
            const [a, c] = cells[chaise]!, left = chaise === 0, [near, far] = left ? [Math.min(a, -w / 2 + l), c] : [a, c];
            if (cells.length === 1) plan.body(rectPath(0, 0, w, d, 0.04));
            else plan.body(polyPath(left ? [[-w / 2, b], [w / 2, b], [w / 2, f], [far, f], [far, d / 2], [near, d / 2], [near, f], [-w / 2, f]]
                : [[-w / 2, b], [w / 2, b], [w / 2, f], [far, f], [far, d / 2], [near, d / 2], [near, f], [-w / 2, f]]));
        }
        cells.forEach(([a, c], i) => {
            const to = i === chaise ? d / 2 : f;
            plan.soft(rectPath((a + c) / 2, (b + 0.34 + to) / 2, c - a - 0.02, to - b - 0.36, 0.04)).line(rectPath((a + c) / 2, b + 0.24, c - a - 0.04, 0.17, 0.06));
        });
        if (l) plan.line(linePath([-w / 2 + l, b], [-w / 2 + l, f]));
        if (r) plan.line(linePath([w / 2 - r, b], [w / 2 - r, f]));
        return plan.paths;
    },
};

/* ---------- sofa bed and day-bed ---------- */

const open = flag('open', 'Als Bett ausgezogen', 'Pulled out as a bed');
const both = (w: number, h: number, shut: number, out: number): NonNullable<ItemType['sizes']> => [false, true].map(o => {
    const s = size(w, o ? out : shut, h, {open: o});
    return {...s, label: {de: `${s.label as string}, ${o ? 'Bett' : 'Sofa'}`, en: `${s.label as string}, ${o ? 'bed' : 'sofa'}`}};
});
/** Opened and shut again it is as deep as before. */
const pulled = (by: number, max: number): ItemType['resized'] => (s, from, to) =>
    (from['open'] === to['open'] ? s : {...s, d: Math.round((to['open'] ? Math.min(max, s.d + by) : Math.max(0.6, s.d - by)) * 1e4) / 1e4});

const OUT = 1.33;
const sofaBed: ItemType = {
    id: 'sofa-bed', name: {de: 'Schlafsofa', en: 'Sofa bed'}, category: 'living',
    keywords: [...SOFA, 'schlafsofa', 'schlafcouch', 'bettsofa', 'gästebett', 'sleeper', 'bed settee'],
    size: {w: 1.26, d: 0.76, h: 0.73}, min: {w: 0.8, d: 0.7, h: 0.65}, max: {w: 2.4, d: 2.4, h: 1}, mount: 'floor', snapBack: true, surface: 0.52,
    sizes: [...both(1.26, 0.73, 0.76, 2.09), ...both(2, 0.8, 0.9, 2.23)],
    params: [open, choice('arms', 'Armlehnen', 'Arms', {none: ['Ohne', 'None'], slim: ['Schmal', 'Slim']}), beddingParam], resized: pulled(OUT, 2.4), backStays: true,
    slots: [cover(fabric('#8b9296')), pillows(fabric('#7b8387')), feet(wood()), ...linen('#cfd6d4').slice(1)],
    build({w, d, h}, p) {
        const m = new Model(), fab = m.slot('fabric'), arm = p.arms === 'slim' ? 0.08 : 0, x: P2 = [-w / 2 + arm, w / 2 - arm], iw = x[1] - x[0], b = -d / 2;
        const seat = Math.min(0.4, h - 0.26), lie = p.open === true && d > 1.4, from = b + 0.16, n = w > 1.7 ? 2 : 1;
        fab.box([0, 0.09, b + 0.08], [iw, h - 0.17, 0.15], {r: 0.035});
        // three layers: the frame, the drawer that is pulled out, the mattress in as many pieces
        const parts = lie ? split([from, d / 2], 3) : [[from, d / 2] as P2];
        parts.forEach(([z0, z1], i) => {
            fab.box([0, 0.09, (z0 + z1) / 2], [iw - i * 0.012, seat - 0.25, z1 - z0], {r: 0.012});
            for (const q of split(x as [number, number], n)) fab.cushion([(q[0] + q[1]) / 2, seat - 0.165, (z0 + z1) / 2], [q[1] - q[0] - 0.004, 0.165, z1 - z0 - 0.003], {r: 0.035, crown: 0.014, bulge: 0.004, div: [4, 1, 3], seg: 2});
        });
        if (!lie || !p.bedding) {
            for (const q of split(x as [number, number], 2)) m.slot('pillows').cushion([(q[0] + q[1]) / 2, seat - 0.012, b + 0.235], [q[1] - q[0] - 0.012, h - seat + 0.01, 0.17], {tilt: 9, r: 0.06, crown: 0.02, bulge: 0.018, div: [4, 4, 1], seg: 2});
        } else {
            for (const q of split(x as [number, number], w > 1.1 ? 2 : 1)) {
                m.slot('pillow').pillow([(q[0] + q[1]) / 2, seat + 0.025, from + 0.52], [Math.min(0.7, q[1] - q[0] - 0.04), 0.46, 0.17], {tilt: 78});
            }
            m.slot('duvet').cushion([0, seat - 0.012, from + 0.62 + (d / 2 - from - 0.64) / 2], [iw - 0.03, 0.07, d / 2 - from - 0.66], {r: 0.032, crown: 0.02, bulge: 0.006, div: [6, 1, 6]});
            // what was the back stays up at the head
            fab.cushion([0, h - 0.1, b + 0.08], [iw, 0.1, 0.155], {r: 0.04, crown: 0.01});
        }
        for (const k of arm ? [-1, 1] : []) fab.cushion([k * (w / 2 - arm / 2), 0.09, b + Math.min(0.83, d) / 2], [arm, Math.min(0.5, h - 0.2), Math.min(0.83, d) - 0.004], {r: 0.034, crown: 0.004, bulge: 0.002, div: [1, 2, 4], seg: 2});
        for (const a of [-1, 1]) for (const z of [b + 0.09, d / 2 - 0.08]) m.slot('legs').cylinder([a * (iw / 2 - 0.09), 0, z], 0.017, 0.095, {top: 0.02, seg: 14});
        return m.parts();
    },
    symbol({w, d}, p) {
        const s = new Plan().body(rectPath(0, 0, w, d, 0.04)).line(linePath([-w / 2, -d / 2 + 0.16], [w / 2, -d / 2 + 0.16]));
        if (!(p.open && d > 1.4)) return s.soft(rectPath(0, 0.09, w - 0.06, d - 0.24, 0.04)).line(linePath([0, -d / 2 + 0.16], [0, d / 2 - 0.03])).paths;
        return mattressSymbol(s, w - 0.05, -d / 2 + 0.17, d / 2 - 0.02, p.bedding === true).paths;
    },
};

const dayBed: ItemType = {
    id: 'bed-day', name: {de: 'Tagesbett mit Schubladen', en: 'Day-bed with drawers'}, category: 'sleeping',
    keywords: ['bett', 'tagesbett', 'ausziehbett', 'gästebett', 'liege', 'sofa', 'jugendbett', 'daybed', 'trundle', 'guest bed'],
    size: {w: 2.09, d: 0.89, h: 0.83}, min: {w: 1.7, d: 0.75, h: 0.55}, max: {w: 2.3, d: 2.1, h: 1.2}, mount: 'floor', snapBack: true, surface: 0.5,
    sizes: [...both(2.09, 0.83, 0.89, 1.69), ...both(2.05, 0.58, 0.87, 1.68)],
    params: [open, choice('drawers', 'Schubladen', 'Drawers', {3: ['Drei', 'Three'], 2: ['Zwei', 'Two']}, '3'), choice('ends', 'Lehnen', 'Sides', {frame: ['Rahmen', 'Framed'], flat: ['Glatt', 'Flat']}), beddingParam],
    resized: pulled(0.8, 2.1), backStays: true,
    slots: [slot('frame', 'Gestell', 'Frame', lacquer()), slot('front', 'Schubladen', 'Drawers', lacquer()), slot('handle', 'Griffe', 'Handles', plain('metal')), pillows(fabric('#8c9c92')), ...linen('#dcd8cd')],
    build({w, d, h}, p) {
        const m = new Model(), f = m.slot('frame'), t = 0.045, lie = p.open === true && d > 1.4, b = -d / 2, shut = lie ? b + d / 2 + 0.03 : d / 2, x: P2 = [-w / 2, w / 2], base = 0.31;
        /** a side with posts, rails and panels set back into it */
        const end = (len: number, high: number, cells: number) => {
            const c = split([-len / 2 + 0.05, len / 2 - 0.05], cells, 0.05);
            if (p.ends === 'flat') {
                f.box([0, 0, 0], [len, high, t * 0.8], {r: 0.004});
                return;
            }
            for (const q of [-1, 1]) f.box([q * (len / 2 - 0.025), 0, 0], [0.05, high, t], {r: 0.004});
            f.box([0, high - 0.06, 0], [len - 0.1, 0.055, t * 0.86], {r: 0.004}).box([0, 0.06, 0], [len - 0.1, 0.05, t * 0.86], {r: 0.002});
            c.forEach(([a, e], i) => {
                f.box([(a + e) / 2, 0.11, 0], [e - a, high - 0.17, 0.012], {r: 0});
                if (i) f.box([a - 0.025, 0.11, 0], [0.05, high - 0.17, t * 0.8], {r: 0.002});
            });
        };
        const low = Math.min(h, Math.max(0.5, h - 0.12)), side = h > 0.7 ? h : low;
        m.group({at: [0, 0, b + t / 2]}, () => end(w, h, 4));
        for (const q of [-1, 1]) m.group({at: [q * (w / 2 - t / 2), 0, (b + t + shut) / 2], turn: 90}, () => end(shut - b - t, side, 1));
        // the drawers run under the bed; pulled out, the second half stands on them
        const z = d / 2 - 0.02, ix = inset(x as [number, number], lie ? t + 0.01 : t), n = Number(p.drawers) === 2 ? 2 : 3;
        for (const [zz, on] of lie ? [[shut - 0.02, false], [z, true]] as [number, boolean][] : [[z, true]] as [number, boolean][]) {
            f.box([0, base - 0.045, zz + 0.0], [ix[1] - ix[0], 0.05, 0.035], {r: 0.003});
            if (on) for (const q of split(ix, n)) front(m, q, [0.035, base - 0.05], zz - 0.016, {handle: 'knob', pull: 'middle', gap: 0.005});
        }
        if (lie) for (const q of [ix[0] + 0.012, ix[1] - 0.012]) f.box([q, 0.03, (shut + z) / 2], [0.024, base - 0.03, z - shut], {r: 0.002});
        f.box([0, base - 0.03, (b + d / 2) / 2], [ix[1] - ix[0] - 0.06, 0.02, d - 0.12], {r: 0});
        const from = b + t + 0.01, to = d / 2 - 0.02;
        m.group({at: [0, 0, (from + to) / 2], turn: -90}, () => mattress(m, {w: to - from, from: -w / 2 + t + 0.012, to: w / 2 - t - 0.012, y: base, h: 0.16, hang: 0.03}, p.bedding === true && lie));
        if (!lie && h > 0.7) {
            const c = split(inset(x as [number, number], t + 0.03), 3), ph = Math.min(0.42, h - base - 0.15);
            for (const [a, e] of c) m.slot('pillows').cushion([(a + e) / 2, base + 0.155, b + t + 0.13], [e - a - 0.02, ph, 0.17], {tilt: 12, r: 0.06, crown: 0.02, bulge: 0.02, div: [4, 4, 1], seg: 2});
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const lie = p.open === true && d > 1.4, s = new Plan().body(rectPath(0, 0, w, d)), t = 0.045;
        s.soft(rectPath(0, t / 2, w - 2 * t - 0.02, d - t - 0.03, 0.03)).line(linePath([-w / 2, -d / 2 + t], [w / 2, -d / 2 + t]));
        if (lie) s.line(linePath([-w / 2 + t, 0.03], [w / 2 - t, 0.03]), ...split([-d / 2 + t, d / 2], 2).map(([a, e]) => rectPath(-w / 2 + 0.34, (a + e) / 2, 0.48, e - a - 0.12, 0.08)));
        else for (const [a, e] of split([-w / 2 + t, w / 2 - t], 3)) s.line(rectPath((a + e) / 2, -d / 2 + 0.16, e - a - 0.05, 0.17, 0.06));
        return s.paths;
    },
};

/* ---------- wing armchair ---------- */

const wingChair: ItemType = {
    id: 'armchair-wing', name: {de: 'Ohrensessel', en: 'Wing armchair'}, category: 'living',
    keywords: ['sessel', 'ohrensessel', 'lesesessel', 'kaminsessel', 'großvatersessel', 'hochlehner', 'wing chair', 'reading chair'],
    size: {w: 0.82, d: 0.96, h: 1.01}, sizes: [size(0.82, 0.96, 1.01)], min: {w: 0.68, d: 0.8, h: 0.9}, max: {w: 1, d: 1.1, h: 1.25}, mount: 'floor', surface: 0.45,
    slots: [cover(fabric('#5e6b62')), feet(wood('walnut'))],
    build({w, d, h}) {
        const m = new Model(), fab = m.slot('fabric'), arm = 0.12, low = 0.16, seat = 0.45, b = -d / 2, f = d / 2, iw = w - 2 * arm, lean = 10;
        fab.box([0, low, 0.02], [w - 0.03, 0.14, d - 0.12], {r: 0.03});
        fab.cushion([0, 0.285, (b + 0.2 + f) / 2], [iw + 0.01, seat - 0.285, f - b - 0.2], {r: 0.05, crown: 0.03, bulge: 0.008});
        // the back, curved a little across, its top edge an arch
        const foot = b + 0.075 + (h - 0.28) * Math.tan(lean * Math.PI / 180), high = (h - 0.28) / Math.cos(lean * Math.PI / 180);
        m.group({at: [0, 0.28, foot - 0.03], tilt: lean}, () => {
            fab.cushion([0, 0, 0], [iw + 0.05, high - 0.028, 0.15], {r: 0.06, crown: 0.03, bulge: 0.012, div: [6, 5, 1], seg: 3});
        });
        for (const s of [-1, 1]) {
            const x = s * (w / 2 - arm / 2);
            fab.cushion([x, low + 0.02, 0.05], [arm, 0.6 - low - 0.02, d - 0.14], {r: 0.055, crown: 0.02, bulge: 0.004, div: [2, 2, 5], seg: 3});
            // the wing: a padded plate that grows out of the arm and follows the leaning back
            const top = h - 0.05, back = (y: number) => foot - 0.09 - (y - 0.28) * Math.tan(lean * Math.PI / 180);
            const line = spline<P2>([[back(0.5), 0.5], [foot + 0.26, 0.5], [foot + 0.21, 0.63], [foot + 0.15, 0.74], [foot + 0.12, 0.85], [foot + 0.03, top - 0.02], [back(top) + 0.03, top], [back(0.75), 0.75]], 5, true);
            fab.extrude([s * (w / 2 - 0.066), 0, 0], line, 0.085, {axis: 'x', r: 0.02, seg: 3, crease: 60, turn: s * 5});
            m.slot('legs').leg([s * (w / 2 - 0.09), low + 0.01, f - 0.13], [s * (w / 2 - 0.075), 0, f - 0.07], 0.021, 0.012);
            m.slot('legs').leg([s * (w / 2 - 0.12), low + 0.01, b + 0.16], [s * (w / 2 - 0.11), 0, b + 0.04], 0.021, 0.012);
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0.02, w, d - 0.04, 0.09)).soft(rectPath(0, 0.09, w - 0.24, d - 0.24, 0.05))
        .line(linePath([-w / 2 + 0.12, -d / 2 + 0.2], [w / 2 - 0.12, -d / 2 + 0.2]), ...[-1, 1].map(s => linePath([s * (w / 2 - 0.12), -d / 2 + 0.05], [s * (w / 2 - 0.12), d / 2 - 0.06]))).paths,
};

/* ---------- a low bed, turned over a half-high one ---------- */

const turnBed: ItemType = {
    id: 'bed-reversible', name: {de: 'Umdrehbares Kinderbett', en: 'Reversible children’s bed'}, category: 'kids',
    keywords: ['bett', 'kinderbett', 'hochbett', 'halbhochbett', 'halbhohes bett', 'umbaubett', 'spielbett', 'kinderzimmer', 'loft bed', 'mid sleeper', 'cabin bed'],
    size: {w: 0.99, d: 2.09, h: 1.16}, min: {w: 0.8, d: 1.7, h: 1}, max: {w: 1.3, d: 2.3, h: 1.4}, mount: 'floor', snapBack: true, surface: 0.8,
    sizes: ([[true, 'halbhoch', 'raised'], [false, 'niedrig', 'low']] as const).map(([up, de, en]) => ({label: {de: `90 × 200, ${de}`, en: `90 × 200, ${en}`}, size: {w: 0.99, d: 2.09, h: 1.16}, params: {up}})),
    params: [choice('stand', 'Leiter', 'Ladder', {front: ['Zum Fußende hin', 'Near the foot'], head: ['Zum Kopfende hin', 'Near the head']}), flag('up', 'Oben schlafen', 'Sleep on top', true), beddingParam],
    slots: [slot('frame', 'Gestell', 'Frame', wood('beech')), slot('panel', 'Latten', 'Slats', wood('beech')), ...linen('#9fb8b0')],
    build({w, d, h}, p) {
        const m = new Model(), f = m.slot('frame'), s = m.slot('panel'), post = 0.052, [x, z] = [w / 2 - post / 2, d / 2 - post / 2], ring = 0.33, up = p.up === true, y = up ? h - ring : 0;
        for (const a of [-x, x]) for (const b of [-z, z]) f.box([a, 0, b], [post, h, post], {r: 0.007});
        // the ring of boards around the bed; upside down it lies on the floor and the other end of the posts carries a rail
        const way = 0.42, k = p.stand === 'front' ? 1 : -1, bars = up ? [y + 0.012, y + ring - 0.07] : [0.02, ring - 0.07];
        const gap: P2 = k > 0 ? [z - way, z] : [-z, -z + way];
        for (const a of [-x, x]) for (const [i, yy] of bars.entries()) {
            const cut = up && a > 0 && i === 1, len = cut ? 2 * z - way : 2 * z - post;
            f.box([a, yy, cut ? -k * way / 2 : 0], [0.03, 0.06, len], {r: 0.005});
        }
        for (const b of [-z, z]) for (const yy of bars) f.box([0, yy, b], [2 * x - post, 0.06, 0.03], {r: 0.005});
        const py = bars[0]! + 0.06, ph = bars[1]! - py;
        // two slats between the rails on every side
        for (const [from, to] of split([py, py + ph], 2, 0.022).map(q => inset(q, 0.011))) {
            const at = from!, sh = to! - at;
            s.box([-x, at, 0], [0.018, sh, 2 * z - post], {r: 0.003});
            for (const b of [-z, z]) s.box([0, at, b], [2 * x - post, sh, 0.018], {r: 0.003});
            if (up) s.box([x, at, -k * way / 2], [0.018, sh, 2 * z - way - post], {r: 0.003});
        }
        // the far side: rails over the low bed, or a brace under the high one
        const rail = up ? [0.05] : [h - 0.075];
        for (const yy of rail) {
            for (const b of [-z, z]) f.box([0, yy, b], [2 * x - post, 0.055, 0.028], {r: 0.005});
            f.box([-x, yy, 0], [0.028, 0.055, 2 * z - post], {r: 0.005});
            if (!up) f.box([x, yy, 0], [0.028, 0.055, 2 * z - post], {r: 0.005});
        }
        if (up) {
            const mid = (gap[0] + gap[1]) / 2, inner = k > 0 ? gap[0] : gap[1];
            f.box([x, 0, inner], [0.034, h - 0.012, 0.045], {r: 0.005});
            for (let i = 1; i < 4; i++) f.box([x, i * y / 3.6 - 0.015, mid], [0.034, 0.032, way - 0.05], {r: 0.008});
        }
        const on = up ? y + 0.02 : 0.03;
        f.box([0, on - 0.004, 0], [2 * x - 0.03, 0.018, 2 * z - 0.03], {r: 0});
        mattress(m, {w: 2 * x - 0.05, from: -z + 0.03, to: z - 0.03, y: on + 0.015, h: 0.12, hang: 0.01}, p.bedding === true);
        return m.parts();
    },
    symbol({w, d}, p) {
        const s = mattressSymbol(new Plan().body(rectPath(0, 0, w, d)), w - 0.1, -d / 2 + 0.05, d / 2 - 0.05, p.bedding === true), k = p.stand === 'front' ? 1 : -1;
        if (p.up) s.line(...[0.12, 0.24, 0.36].map(q => linePath([w / 2 - 0.1, k * (d / 2 - q)], [w / 2, k * (d / 2 - q)])));
        return s.paths;
    },
};

export const lounge: ItemType[] = [sofaSections, sofaBed, wingChair, dayBed, turnBed].map(x => ({...x, flatpack: true}));

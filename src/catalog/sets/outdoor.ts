// Garden, terrace and drive: furniture, fire, play, sheds and roofs, bins, solar panels, vehicles.
import {MeshBuilder, type V3} from '../../geom/mesh.ts';
import {PANEL, leaning, sizeAt} from '../../geom/on-roof.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipseOutline, ellipsePath, fabric, lacquer, linePath, metal, painted, plain, plastic, polyPath, rectOutline, rectPath, roundPath, superOutline, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {DRIVE, DRIVES} from '../cars/card.ts';
import {port} from '../kit/services.ts';
import type {ItemSize, ItemType, ParamSpec, PlanPath, Port, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const count = (id: string, de: string, en: string, def: number, min: number, max: number, step = 1): ParamSpec => ({id, label: {de, en}, type: 'number', default: def, min, max, step, unit: ''});
const TEAK = wood('teak');
const LARCH = wood('larch');
const DARK = painted('#34373a');
const frame = (f: Finish): SlotSpec => slot('frame', 'Gestell', 'Frame', f);
const WOOD = (f: Finish): SlotSpec => slot('wood', 'Holz', 'Wood', f);
const CUSHION = (color = '#cfc8ba'): SlotSpec => slot('fabric', 'Polster', 'Cushions', fabric(color));
const SHARP = {r: 0};
const TAU = 2 * Math.PI;
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const span = (s: ItemSize, min: Partial<ItemSize>, max: Partial<ItemSize>): Pick<ItemType, 'size' | 'min' | 'max'> => ({size: s, min, max});
const near = (s: ItemSize, k = 1.25): Pick<ItemType, 'size' | 'min' | 'max'> => span(s, {w: s.w / k, d: s.d / k, h: s.h / k}, {w: s.w * k, d: s.d * k, h: s.h * k});
const boxy = ({w, d}: ItemSize): PlanPath[] => new Plan().body(rectPath(0, 0, w, d)).paths;
const round = ({w, d}: ItemSize): PlanPath[] => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).paths;

// ---- sitting outside ----

function gardenTable({w, d, h}: ItemSize): Model {
    const m = new Model(), t = 0.028, n = Math.max(3, Math.round(d / 0.095));
    m.slot('wood').slats([0, h - t, 0], [w, t, d], n, 'z', {gap: 0.006});
    const f = m.slot('frame'), x = w / 2 - 0.06, z = d / 2 - 0.06;
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.box([a * x, 0, b * z], [0.05, h - t, 0.05]);
    for (const b of [-1, 1]) f.box([0, h - t - 0.05, b * z], [w - 0.17, 0.05, 0.025], SHARP);
    for (const a of [-1, 1]) f.box([a * x, h - t - 0.05, 0], [0.025, 0.05, d - 0.17], SHARP);
    return m;
}
function gardenChair({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('frame'), seat = h * 0.48, arm = h * 0.72, t = 0.025, x = w / 2 - t / 2, z = d / 2 - t / 2, lean = 0.09;
    for (const s of [-1, 1]) {
        f.box([s * x, 0, z], [t, arm, t]).box([s * x, 0, -z + 0.06], [t, arm, t]).box([s * x, arm, 0], [t, 0.018, d], SHARP);
        f.bar([[s * (x - t), seat - 0.03, -z + 0.1], [s * (x - t), h - 0.02, -z + 0.1 - lean]], t, t);
        f.box([s * (x - t), seat - 0.03, 0.02], [t, t, d - 0.14], SHARP);
    }
    f.box([0, seat - 0.03, z - 0.03], [w - 0.1, t, t], SHARP).box([0, h - t, -z + 0.01], [w - 0.05, t, t], SHARP);
    const cloth = m.slot('cloth'), up = h - seat - 0.05, l = Math.hypot(up, lean);
    cloth.box([0, seat - 0.004, 0.03], [w - 0.09, 0.008, d - 0.15], {r: 0.003, seg: 1});
    cloth.box([0, seat + 0.02, -z + 0.1], [w - 0.09, l, 0.007], {r: 0.003, seg: 1, tilt: (Math.atan2(lean, up) * 360) / TAU});
    if (p.cushion) m.slot('fabric').cushion([0, seat + 0.004, 0.04], [w - 0.11, 0.05, d - 0.17]);
    return m;
}
function gardenBench({w, d, h}: ItemSize): Model {
    const m = new Model(), s = m.slot('wood'), x = w / 2 - 0.03, seat = 0.43, back = -d / 2, n = Math.round((w - 0.3) / 0.1);
    for (const a of [-1, 1]) {
        s.box([a * x, 0, d / 2 - 0.03], [0.06, 0.62, 0.06]).box([a * x, 0, back + 0.03], [0.06, h - 0.03, 0.05]);
        s.box([a * x, 0.62, 0.03], [0.06, 0.028, d - 0.06]).box([a * x, seat - 0.07, 0], [0.045, 0.06, d - 0.12]);
    }
    s.slats([0, seat - 0.01, 0.03], [w - 0.13, 0.022, d - 0.07], 6, 'z', {gap: 0.012});
    s.box([0, seat - 0.075, d / 2 - 0.045], [w - 0.12, 0.06, 0.025]);
    // the back: a rail below, one above, slats between
    s.box([0, seat + 0.06, back + 0.03], [w - 0.12, 0.05, 0.03]).box([0, h - 0.085, back + 0.03], [w, 0.085, 0.06], {r: 0.012});
    for (const i of range(n)) s.box([(i - (n - 1) / 2) * ((w - 0.2) / n), seat + 0.11, back + 0.03], [0.05, h - seat - 0.195, 0.018], SHARP);
    return m;
}
/** Low lounge seat of any width; one arm, two or none. */
function lounge({w, d, h}: ItemSize, p: Params): Model {
    if (p.frame === 'metal') return loungeMetal({w, d, h}, p);
    const m = new Model(), f = m.slot('wood'), arm = 0.09, sides = p.arms === 'none' ? [] : p.arms === 'left' ? [-1] : p.arms === 'right' ? [1] : [-1, 1];
    const x0 = -w / 2 + (sides.includes(-1) ? arm : 0), x1 = w / 2 - (sides.includes(1) ? arm : 0), mid = (x0 + x1) / 2, inner = x1 - x0, n = Math.max(1, Math.round(inner / 0.75)), each = inner / n, top = h - 0.06;
    f.box([0, 0.14, 0], [w, 0.08, d]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.box([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05)], [0.07, 0.14, 0.07]);
    for (const a of sides) {
        f.box([a * (w / 2 - arm / 2), 0.52, 0], [arm, 0.035, d]);
        for (const z of [-1, 1]) f.box([a * (w / 2 - arm / 2), 0.22, z * (d / 2 - 0.035)], [0.05, 0.3, 0.05]);
    }
    f.slats([0, 0.27, -d / 2 + 0.0125], [w, top - 0.27, 0.025], 3, 'y', {gap: 0.045});
    for (const i of range(n + 1)) f.box([-w / 2 + 0.03 + ((w - 0.06) * i) / n, 0.22, -d / 2 + 0.036], [0.05, top - 0.25, 0.022], SHARP);
    const lean = 8, thick = 0.14, rad = (lean / 360) * TAU;
    for (const i of range(n)) {
        const x = mid + (i - (n - 1) / 2) * each;
        m.slot('fabric').cushion([x, 0.22, 0.04], [each - 0.012, 0.17, d - 0.09]);
        m.slot('fabric').cushion([x, 0.38, -d / 2 + 0.05 + thick / 2 + (h - 0.38) * Math.sin(rad)], [each - 0.02, (h - 0.38 - (thick / 2) * Math.sin(rad)) / Math.cos(rad), thick], {tilt: lean});
    }
    return m;
}
/** The same seat on a slim frame of square tube, with thick cushions: the frame is hardly more than a line around them. */
function loungeMetal({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('wood'), t = 0.032, sides = p.arms === 'none' ? [] : p.arms === 'left' ? [-1] : p.arms === 'right' ? [1] : [-1, 1];
    const seat = 0.21, arm = Math.min(h - 0.08, 0.56), X = w / 2 - t / 2, Z = d / 2 - t / 2, top = h - 0.1;
    // a ring under the seat, legs at the corners, the back a second ring that stands
    for (const z of [-1, 1]) f.box([0, seat - t, z * Z], [w - 2 * t, t, t], SHARP);
    for (const a of [-1, 1]) {
        const armed = sides.includes(a);
        f.box([a * X, seat - t, 0], [t, t, d - 2 * t], SHARP).box([a * X, 0, Z], [t, armed ? arm : seat, t], SHARP).box([a * X, 0, -Z], [t, top, t], SHARP);
        if (armed) f.box([a * X, arm - t, 0], [t + 0.02, t * 0.7, d], {r: 0.004, seg: 1});
    }
    f.box([0, top - t, -Z], [w - 2 * t, t, t], SHARP);
    const n0 = Math.max(1, Math.round((w - 2 * t) / 1.1));
    for (const i of range(n0 - 1)) f.box([-w / 2 + ((i + 1) * w) / n0, seat, -Z], [t * 0.7, top - seat - t, t * 0.7], SHARP);
    const x0 = -w / 2 + (sides.includes(-1) ? t + 0.01 : 0), x1 = w / 2 - (sides.includes(1) ? t + 0.01 : 0), mid = (x0 + x1) / 2, n = Math.max(1, Math.round((w - 0.18) / 0.75)), each = (x1 - x0) / n;
    const lean = 9, thick = 0.17, rad = (lean / 360) * TAU, pad = 0.19;
    for (const i of range(n)) {
        const x = mid + (i - (n - 1) / 2) * each;
        m.slot('fabric').cushion([x, seat - 0.005, t / 2 + 0.005], [each - 0.01, pad, d - t - 0.03]);
        m.slot('fabric').cushion([x, seat + pad - 0.02, -d / 2 + t + 0.01 + thick / 2 + (h - seat - pad + 0.02) * Math.sin(rad)], [each - 0.02, (h - seat - pad + 0.02 - (thick / 2) * Math.sin(rad)) / Math.cos(rad), thick], {tilt: lean});
    }
    return m;
}
/** A low table to go with the lounge seats: a slatted top on a frame of wood, or on a slim one of square tube. */
function loungeTable({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('wood'), metal = p.frame === 'metal', t = metal ? 0.03 : 0.07, top = 0.022, X = w / 2 - t / 2 - (metal ? 0 : 0.02), Z = d / 2 - t / 2 - (metal ? 0 : 0.02);
    m.slot('top').slats([0, h - top, 0], [w, top, d], Math.max(3, Math.round(d / 0.09)), 'z', {gap: 0.005});
    for (const a of [-1, 1]) {
        for (const b of [-1, 1]) f.box([a * X, 0, b * Z], [t, h - top, t], SHARP);
        f.box([a * X, h - top - t, 0], [t, t, 2 * Z - t], SHARP).box([0, h - top - t, a * Z], [2 * X - t, t, t], SHARP);
        if (metal) f.box([a * X, 0, 0], [t, t * 0.6, 2 * Z - t], SHARP);
    }
    return m;
}
function lounger({w, d, h}: ItemSize): Model {
    const m = new Model(), f = m.slot('wood'), y = 0.27, back = d * 0.36, z = -d / 2 + back, pad = 0.06;
    // the height says how steep the back is: 0.34 = flat
    let angle = 0;
    for (const _ of range(12)) angle = Math.asin(Math.min(0.95, Math.max(0, (h - y - 0.3 * pad * Math.cos(angle)) / (back - 0.02))));
    const tilt = 90 - (angle * 360) / TAU;
    for (const a of [-1, 1]) {
        f.box([a * (w / 2 - 0.02), y - 0.06, 0], [0.04, 0.06, d]);
        for (const b of [d / 2 - 0.2, -d / 2 + 0.25]) f.box([a * (w / 2 - 0.02), 0, b], [0.04, y - 0.06, 0.06]);
    }
    f.slats([0, y - 0.02, back / 2], [w - 0.08, 0.02, d - back - 0.03], 13, 'z', {gap: 0.02});
    m.group({at: [0, y, z], tilt}, () => {
        f.slats([0, 0, -0.01], [w - 0.09, back - 0.01, 0.02], 7, 'y', {gap: 0.02});
        m.slot('fabric').cushion([0, 0, pad / 2], [w - 0.08, back - 0.03, pad]);
    });
    m.slot('fabric').cushion([0, y, back / 2 + 0.01], [w - 0.06, pad, d - back - 0.04]);
    return m;
}
function parasol({w, d, h}: ItemSize, p: Params): Model {
    const square = p.shape === 'square', n = square ? 4 : 8, wide = 1 / Math.cos(Math.PI / n), m = new Model(), c = m.slot('cloth', {doubleSided: true}), rise = Math.min(0.5, w * 0.16), top = h - 0.05;
    // the size goes from side to side, the corners stand out of an octagon's circle
    const corner = (i: number, r: number, y: number): V3 => { const a = ((i + 0.5) / n) * TAU; return [Math.cos(a) * r * wide * (w / 2), y, Math.sin(a) * r * wide * (d / 2)]; };
    const between = (a: V3, b: V3, u: number, y: number): V3 => [a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u];
    for (const i of range(n)) {
        // each panel hangs a little between its ribs
        c.surface(6, 8, (u, v) => between(corner(i, v, 0), corner(i + 1, v, 0), u, top - rise * v ** 0.92 - Math.sin(u * Math.PI) * v * 0.035));
        c.surface(6, 1, (u, v) => between(corner(i, 1, 0), corner(i + 1, 1, 0), u, top - rise - Math.sin(u * Math.PI) * 0.035 - (1 - v) * 0.14));
        m.slot('pole').tube([[0, top - 0.03, 0], corner(i, 0.985, top - rise - 0.02)], 0.008, {sides: 6});
        m.slot('pole').tube([[0, top - rise - 0.32, 0], corner(i, 0.5, top - rise * 0.53 - 0.03)], 0.006, {sides: 6});
    }
    m.slot('pole').cylinder([0, 0.05, 0], 0.024, h - 0.11).lathe([0, h - 0.06, 0], [[0, 0], [0.012, 0], [0.028, 0.02], [0.02, 0.045], [0, 0.06]], {seg: 14});
    m.slot('foot').lathe([0, 0, 0], [[0, 0], [0.25, 0], [0.25, 0.045], [0.22, 0.06], [0.04, 0.07], [0.036, 0.3], [0, 0.3]], {seg: 28});
    return m;
}

// ---- fire and water ----

function kettleGrill({w, d, h}: ItemSize): Model {
    const m = new Model(), r = Math.min(w, d) / 2, y = h - 0.05, low = y - r * 1.46, at = (a: number, k: number, v: number): V3 => [Math.cos(a) * r * k, v, Math.sin(a) * r * k];
    m.slot('body').lathe([0, low, 0], [[0, 0], [r * 0.45, r * 0.06], [r * 0.82, r * 0.3], [r * 0.99, r * 0.66], [r, r * 0.72], [r * 0.975, r * 0.725], [r * 0.975, r * 0.745], [r, r * 0.75], [r * 0.96, r * 0.95], [r * 0.7, r * 1.26], [r * 0.35, r * 1.42], [0, r * 1.46]], {seg: 36, crease: 60});
    m.slot('legs').tube([[-0.07, y - 0.012, 0], [-0.06, h - 0.009, 0], [0.06, h - 0.009, 0], [0.07, y - 0.012, 0]], 0.009);
    for (const a of [0.25, 0.583, 0.917]) m.slot('legs').leg(at(a * TAU, 0.6, low + r * 0.2), at(a * TAU, 0.93, 0), 0.012);
    m.slot('legs').cylinder([0, 0.2, 0], r * 0.7, 0.006, {seg: 24});
    for (const a of [0.583, 0.917]) { const q = at(a * TAU, 0.93, 0); m.slot('rubber').cylinder([q[0] - 0.0125, 0.075, q[2]], 0.075, 0.025, {roll: 90, seg: 18}); }
    return m;
}
function gasGrill({w, d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), bw = w * 0.56, y = h * 0.73, side = (w - bw - 0.02) / 2, hood = h - y;
    b.box([0, 0.08, -0.01], [bw, y - 0.26, d - 0.08]).box([0, y - 0.18, -0.01], [bw + 0.02, 0.18, d - 0.02], {r: 0.01});
    b.extrude([0, y, 0], [[-d / 2 + 0.03, 0], [d / 2 - 0.03, 0], [d / 2 - 0.05, hood * 0.4], [d / 2 - 0.17, hood * 0.96], [-d / 2 + 0.12, hood], [-d / 2 + 0.03, hood * 0.5]], bw + 0.02, {axis: 'x', r: 0.008});
    for (const a of [-1, 1]) {
        m.slot('steel').box([a * (bw / 2 + 0.01 + side / 2), y - 0.045, 0], [side, 0.035, d - 0.08], {r: 0.006});
        for (const z of [-1, 1]) m.slot('rubber').cylinder([a * (bw / 2 - 0.05) - 0.0125, 0.04, z * (d / 2 - 0.09)], 0.04, 0.025, {roll: 90, seg: 14});
        b.box([a * bw * 0.25, 0.11, d / 2 - 0.046], [bw * 0.47, y - 0.33, 0.012]);
        m.slot('steel').handle([a * 0.04, y - 0.38, d / 2 - 0.04], 'bar', 0.16, {vertical: true, out: 0.02});
    }
    for (const i of range(4)) m.slot('rubber').cylinder([(i - 1.5) * bw * 0.22, y - 0.095, d / 2 - 0.022], 0.021, 0.022, {tilt: -90, seg: 14});
    m.slot('steel').tube([[-bw * 0.36, y + hood * 0.3, d / 2 - 0.05], [-bw * 0.36, y + hood * 0.32, d / 2 - 0.01], [bw * 0.36, y + hood * 0.32, d / 2 - 0.01], [bw * 0.36, y + hood * 0.3, d / 2 - 0.05]], 0.008);
    return m;
}
function fireBowl({w, d, h}: ItemSize): Model {
    const m = new Model(), r = Math.min(w, d) / 2;
    m.slot('body').lathe([0, h * 0.25, 0], [[0, 0], [r * 0.5, h * 0.08], [r * 0.86, h * 0.4], [r, h * 0.72], [r, h * 0.75], [r * 0.97, h * 0.75], [r * 0.83, h * 0.45], [r * 0.48, h * 0.16], [0, h * 0.1]], {seg: 40});
    for (const i of range(3)) { const a = ((i + 0.25) / 3) * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; m.slot('body').leg([c * 0.5, h * 0.36, s * 0.5], [c * 0.72, 0, s * 0.72], 0.014); }
    for (const i of range(5)) { const a = (i / 5) * TAU; m.slot('logs').tube([[Math.cos(a) * r * 0.62, h * 0.52, Math.sin(a) * r * 0.62], [Math.cos(a + 2.6) * r * 0.16, h * 0.92, Math.sin(a + 2.6) * r * 0.16]], r * 0.085, {sides: 9}); }
    return m;
}
function hotTub({w, d, h}: ItemSize): Model {
    const m = new Model(), o = (k: number): P2[] => superOutline(w * k, d * k, 6, 48);
    m.slot('wood').extrude([0, 0, 0], o(0.97), h - 0.05, {holes: [o(0.87)]});
    m.slot('shell').extrude([0, h - 0.05, 0], o(1), 0.05, {r: 0.015, holes: [o(0.84)]});
    m.slot('shell').extrude([0, h * 0.35, 0], o(0.868), h * 0.65 - 0.05, {holes: [o(0.84)]}).extrude([0, h * 0.33, 0], o(0.868), 0.02);
    m.slot('water', {glass: true}).extrude([0, h - 0.13, 0], o(0.838), 0.01);
    return m;
}

// ---- play ----

function swing({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), f = m.slot('wood'), r = 0.045, x = w / 2 - 0.22, n = Number(p.seats);
    f.cylinder([-w / 2, h - r, 0], r, w, {roll: 90, seg: 14});
    for (const a of [-1, 1]) {
        for (const z of [-1, 1]) f.leg([a * x, h - r, z * 0.03], [a * (w / 2 - r), 0, z * (d / 2 - r)], r, r);
        f.cylinder([a * (x + 0.1), h * 0.42, d * 0.29], 0.03, d * 0.58, {tilt: 90, seg: 10});
    }
    for (const i of range(n)) {
        const c = (i - (n - 1) / 2) * ((2 * x - 0.3) / n), half = Math.min(0.21, x / n - 0.12);
        for (const a of [-1, 1]) m.slot('rope').tube([[c + a * half, 0.47, 0], [c + a * half, h - r, 0]], 0.007, {sides: 6});
        m.slot('seat').box([c, 0.45, 0], [half * 2 + 0.03, 0.025, 0.17], {r: 0.008});
    }
    return m;
}
function trampoline({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), y = Math.min(0.75, h * 0.35), at = (a: number, k: number, v: number): V3 => [Math.cos(a) * k * (w / 2), v, Math.sin(a) * k * (d / 2)], ring = (k: number, v: number): V3[] => range(40).map(i => at((i / 40) * TAU, k, v));
    m.slot('mat').extrude([0, y - 0.01, 0], ellipseOutline(w * 0.43, d * 0.43, 40), 0.008);
    m.slot('pad').extrude([0, y - 0.015, 0], ellipseOutline(w / 2, d / 2, 48), 0.025, {r: 0.01, holes: [ellipseOutline(w * 0.42, d * 0.42, 48)]});
    for (const i of range(4)) {
        const a = ((i + 0.5) / 4) * TAU, l = at(a - 0.28, 0.93, 0.021), r = at(a + 0.28, 0.93, 0.021);
        m.slot('steel').tube(roundPath([[l[0], y - 0.02, l[2]], l, r, [r[0], y - 0.02, r[2]]], 0.1), 0.021, {sides: 8});
    }
    m.slot('steel').tube(ring(0.95, y - 0.035), 0.02, {closed: true, sides: 8});
    if (p.net) {
        for (const i of range(8)) { const a = ((i + 0.5) / 8) * TAU; m.slot('pad').tube([at(a, 0.965, y), at(a, 0.965, h)], 0.018, {sides: 8}); }
        m.slot('steel').tube(ring(0.93, h - 0.03), 0.006, {closed: true, sides: 5});
        m.slot('net', {doubleSided: true, glass: true}).surface(40, 1, (u, v) => at(-u * TAU, 0.93, y + v * (h - 0.03 - y)));
    }
    return m;
}
function sandbox({w, d, h}: ItemSize): Model {
    const m = new Model(), f = m.slot('wood');
    for (const s of [-1, 1]) f.box([0, 0, s * (d / 2 - 0.02)], [w, h - 0.025, 0.04], SHARP).box([s * (w / 2 - 0.02), 0, 0], [0.04, h - 0.025, d - 0.08], SHARP);
    f.extrude([0, h - 0.025, 0], rectOutline(w, d, 0), 0.025, {holes: [rectOutline(w - 0.36, d - 0.36, 0)]});
    m.slot('sand').box([0, 0, 0], [w - 0.09, h * 0.62, d - 0.09], SHARP);
    m.slot('toys').lathe([w * 0.14, h * 0.62, d * 0.08], [[0, 0], [0.055, 0], [0.075, h * 0.37], [0.071, h * 0.37], [0.05, 0.01], [0, 0.01]], {seg: 20});
    return m;
}
function slide({w, d, h}: ItemSize): Model {
    const m = new Model(), f = m.slot('wood'), deck = h * 0.62, tw = Math.min(1, d * 0.36), z = -d / 2, run = d - tw, half = Math.min(0.24, w / 2 - 0.1);
    for (const a of [-1, 1]) for (const b of [0, 1]) f.box([a * (w / 2 - 0.04), 0, z + 0.04 + b * (tw - 0.08)], [0.08, h, 0.08]);
    f.slats([0, deck - 0.03, z + tw / 2], [w - 0.02, 0.03, tw], 8, 'z', {gap: 0.008});
    for (const a of [-1, 1]) f.slats([a * (w / 2 - 0.09), deck + 0.08, z + tw / 2], [0.022, h - deck - 0.12, tw - 0.16], 6, 'z', {gap: 0.05});
    for (const v of [0.25, 0.5, 0.75]) f.cylinder([-w / 2 + 0.06, deck * v, z + 0.04], 0.02, w - 0.12, {roll: 90, seg: 10});
    const way = (t: number): number => 0.17 + (deck - 0.17) * (1 - t) ** 1.15;
    m.slot('slide', {doubleSided: true}).surface(10, 16, (u, v) => { const c = (u - 0.5) * 2; return [c * half, way(1 - v) + Math.max(0, (Math.abs(c) - 0.75) / 0.25) * 0.14, z + tw + run * (1 - v)]; });
    m.slot('slide').box([0, 0, d / 2 - 0.12], [half * 1.6, 0.168, 0.06], SHARP);
    return m;
}

// ---- roofs and sheds ----

/** Posts, beams and a flat or slatted roof. */
function shelter({w, d, h}: ItemSize, p: Params, slatted: boolean): Model {
    const m = new Model(), f = m.slot('frame'), t = 0.12, n = Math.max(2, Math.ceil(d / 3.2) + 1), beam = 0.16, cover = slatted ? 0.1 : 0.05, y = h - cover, inset = slatted ? 0 : 0.12;
    for (const a of p.wall ? [1] : [-1, 1]) for (const i of range(n)) f.box([a * (w / 2 - inset - t / 2), 0, -d / 2 + inset + t / 2 + (i * (d - 2 * inset - t)) / (n - 1)], [t, y - beam, t]);
    for (const a of [-1, 1]) {
        f.box([a * (w / 2 - inset - t / 2), y - beam, 0], [t, beam, d - 2 * inset]);
        f.box([0, y - beam, a * (d / 2 - inset - t / 2)], [w - 2 * inset - 2 * t, beam, t]);
    }
    if (!slatted) {
        m.slot('roof').box([0, y, 0], [w, cover, d], {r: 0.004});
        return m;
    }
    const k = Math.max(3, Math.round(w / 0.3));
    for (const i of range(k)) f.box([-w / 2 + 0.02 + (i * (w - 0.04)) / (k - 1), y, 0], [0.04, cover, d], SHARP);
    if (p.shade) m.slot('cloth', {doubleSided: true}).surface(24, 1, (u, v) => [(u - 0.5) * (w - 0.3), y - 0.02 - Math.abs(Math.sin(u * Math.PI * 4)) * 0.12, (0.5 - v) * (d - 0.35)]);
    return m;
}
function shed({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), s = m.slot('wood'), trim = m.slot('trim'), roof = m.slot('roof'), over = 0.1, bw = w - 2 * over, bd = d - 2 * over, gable = p.roof === 'gable', rise = gable ? Math.min(0.7, w * 0.24) : Math.min(0.24, d * 0.1), t = 0.05, eave = h - rise - t, rows = Math.max(6, Math.round(eave / 0.135)), e = eave / rows;
    for (const i of range(rows)) for (const a of [-1, 1]) {
        s.box([0, i * e, a * (bd / 2 - 0.0125)], [bw, e - 0.006, 0.025], SHARP).box([a * (bw / 2 - 0.0125), i * e, 0], [0.025, e - 0.006, bd - 0.05], SHARP);
    }
    // behind the joints
    trim.box([0, 0, 0], [bw - 0.03, eave, bd - 0.03], SHARP);
    for (const a of [-1, 1]) for (const b of [-1, 1]) trim.box([a * (bw / 2 - 0.028), 0, b * (bd / 2 - 0.028)], [0.07, eave, 0.07], SHARP);
    if (gable) {
        const k = bw / w;
        s.extrude([0, eave, 0], [[-bw / 2, 0], [bw / 2, 0], [bw / 2, rise * (1 - k)], [0, rise], [-bw / 2, rise * (1 - k)]], bd, {axis: 'z'});
        roof.extrude([0, 0, 0], [[-w / 2, eave], [0, h - t], [w / 2, eave], [w / 2, eave + t], [0, h], [-w / 2, eave + t]], d, {axis: 'z'});
    } else {
        const k = over / d, low = eave + rise * k, high = eave + rise * (1 - k);
        s.extrude([0, 0, 0], [[-bd / 2, eave], [bd / 2, eave], [bd / 2, high], [-bd / 2, low]], bw, {axis: 'x'});
        roof.extrude([0, 0, 0], [[-d / 2, eave], [d / 2, h - t], [d / 2, h], [-d / 2, eave + t]], w, {axis: 'x'});
    }
    const wide = bw > 1.9, dw = Math.min(0.85, bw * 0.6), dh = Math.min(1.95, eave - 0.08), x = wide ? -bw * 0.2 : 0, front = bd / 2 + 0.012;
    trim.box([x, 0.01, front], [dw + 0.1, dh + 0.06, 0.024], SHARP);
    m.slot('door').box([x, 0.02, front + 0.008], [dw, dh, 0.024]);
    trim.handle([x + dw * 0.4, 1, front + 0.02], 'bar', 0.16, {vertical: true});
    if (wide) { trim.box([bw * 0.28, 1.05, front], [bw * 0.28, 0.6, 0.024], SHARP); m.slot('glass').box([bw * 0.28, 1.1, front + 0.008], [bw * 0.28 - 0.1, 0.5, 0.012], SHARP); }
    return m;
}
function greenhouse({w, d, h}: ItemSize): Model {
    const m = new Model(), f = m.slot('frame'), g = m.slot('glass', {glass: true}), t = 0.03, eave = h * 0.66, foot = 0.12, n = Math.max(2, Math.round(d / 0.65)), W = w / 2 - t / 2, D = d / 2 - t / 2, ridge = h - t;
    for (const a of [-1, 1]) {
        f.box([a * W, 0, 0], [t, foot, d], SHARP).box([a * W, eave - t, 0], [t, t, d], SHARP).box([0, 0, a * D], [w - 2 * t, foot, t], SHARP).box([0, eave - t, a * D], [w - 2 * t, t, t], SHARP);
        for (const i of range(n + 1)) {
            const z = -D + (2 * D * i) / n;
            f.box([a * W, foot, z], [t, eave - foot - t, t], SHARP).bar([[a * W, eave, z], [0, ridge, z]], t * 0.8, t * 0.8);
        }
        f.box([a * w * 0.17, foot, D], [t, eave - foot - t, t], SHARP);
        g.box([a * W, foot, 0], [0.004, eave - foot - t, d - 2 * t], SHARP).box([0, foot, a * D], [w - 2 * t, eave - foot - t, 0.004], SHARP);
        g.extrude([0, eave, a * D], [[-W, 0], [W, 0], [0, ridge - eave]], 0.004, {axis: 'z'});
        const pane = new MeshBuilder();
        pane.polygon([[a * W, eave, D], [a * W, eave, -D], [0, ridge, -D], [0, ridge, D]], {normal: [a * (ridge - eave), W, 0]});
        g.add(pane.build());
        m.slot('soil').box([a * (w / 2 - w * 0.17), 0, 0], [w * 0.26, 0.1, d - 0.14], SHARP);
    }
    f.box([0, h - t, 0], [t, t, d], SHARP);
    return m;
}

// ---- useful things ----

function binStore({w, d, h}: ItemSize): Model {
    const m = new Model(), n = Math.max(1, Math.round(w / 0.66)), f = m.slot('frame'), each = w / n;
    f.box([0, h - 0.04, 0], [w, 0.04, d]).box([0, 0, -d / 2 + 0.01], [w, h - 0.04, 0.02], SHARP);
    for (const i of range(n + 1)) f.box([-w / 2 + 0.02 + (i * (w - 0.04)) / n, 0, 0.01], [0.04, h - 0.04, d - 0.06], SHARP);
    for (const i of range(n)) {
        const x = -w / 2 + (i + 0.5) * each;
        m.slot('wood').slats([x, 0.05, d / 2 - 0.022], [each - 0.05, h - 0.12, 0.022], 10, 'y', {gap: 0.012});
        f.box([x + each * 0.33, h * 0.55, d / 2 - 0.0055], [0.012, 0.14, 0.011]);
    }
    return m;
}
function mailbox({w, d, h}: ItemSize): Model {
    const m = new Model(), b = Math.min(0.36, h * 0.35), s = m.slot('steel');
    s.box([0, 0, 0], [w * 0.7, 0.008, d]);
    for (const a of [-1, 1]) s.box([a * w * 0.2, 0.008, -0.02], [0.04, h - b, 0.03]);
    m.slot('body').box([0, h - b, 0], [w, b, d - 0.012], {r: 0.006}).box([0, h - 0.1, d / 2 - 0.006], [w * 0.8, 0.045, 0.01], {r: 0.003});
    s.cylinder([w * 0.36, h - b * 0.55, d / 2 - 0.007], 0.009, 0.006, {tilt: -90, seg: 12});
    return m;
}
/** What a field of this size is made of: the module, across and up the slope, and the gap between two. */
function modules({w, d, h}: ItemSize, p: Params): {cols: number; rows: number; gap: number; mw: number; mh: number} {
    const cols = Number(p.columns), rows = Number(p.rows), l = leaning(d, h).length;
    // whatever is typed, there is something left of the modules
    const gap = Math.min(Number(p.gap), (0.5 * w) / cols, (0.5 * l) / rows);
    return {cols, rows, gap, mw: (w - (cols - 1) * gap) / cols, mh: (l - (rows - 1) * gap) / rows};
}
/** the usual module for house roofs, upright */
const MODULE = {w: 1.134, l: 1.722}, GAP = 0.02;
const field = (cols: number, rows: number, pitch: number, m = MODULE, gap = GAP): ItemSize => {
    const {d, h} = sizeAt(rows * m.l + (rows - 1) * gap, ((90 - pitch) * Math.PI) / 180), mm = (v: number): number => Math.round(v * 1e4) / 1e4;
    return {w: mm(cols * m.w + (cols - 1) * gap), d: mm(d), h: mm(h)};
};
const number = (v: number, digits: number): {de: string; en: string} => ({de: v.toFixed(digits).replace('.', ','), en: v.toFixed(digits)});
/** Panels between front (low) and back (high): the size gives the slope, so they lie on any roof; 0.035 high = flat. */
function solar({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), cols = Number(p.columns), rows = Number(p.rows), t = PANEL, stand = p.mount === 'tilted', f = m.slot('frame');
    const {angle: a} = leaning(d, h), {gap, mw, mh} = modules({w, d, h}, p), pw = mw + gap, ph = mh + gap;
    m.group({at: [0, t * Math.sin(a), d / 2], tilt: (a * 360) / TAU}, () => {
        for (const i of range(cols)) for (const k of range(rows)) {
            const x = (i - (cols - 1) / 2) * pw, y = k * ph;
            f.extrude([x, y + mh / 2, -t / 2], rectOutline(mw, mh, 0), t, {axis: 'z', holes: [rectOutline(mw - 0.04, mh - 0.04, 0)]});
            m.slot('cells').box([x, y + 0.015, -0.01], [mw - 0.03, mh - 0.03, 0.008], SHARP);
            const nx = Math.max(2, Math.round(mw / 0.19)), ny = Math.max(2, Math.round(mh / 0.19)), fine = cols * rows <= 24;
            if (fine) {
                for (const q of range(nx - 1)) m.slot('lines').box([x + ((q + 1) / nx - 0.5) * (mw - 0.04), y + 0.02, -0.0055], [0.004, mh - 0.04, 0.001], SHARP);
                for (const q of range(ny - 1)) m.slot('lines').box([x, y + 0.018 + ((q + 1) / ny) * (mh - 0.04), -0.0055], [mw - 0.04, 0.004, 0.001], SHARP);
            }
        }
    });
    if (stand) for (const i of range(cols + 1)) {
        const x = Math.max(-w / 2 + 0.03, Math.min(w / 2 - 0.03, (i - cols / 2) * pw));
        f.box([x, 0, -0.02], [0.04, 0.03, d - 0.08], SHARP).box([x, 0.03, -d / 2 + 0.07], [0.04, Math.max(0.01, h - 0.12), 0.04], SHARP);
    }
    return m;
}
/** where the tap sits, and how far it reaches out in front */
const BARREL_TAP = 0.16;
function rainBarrel({w, d, h}: ItemSize): Model {
    const m = new Model(), r = Math.min(w, d) / 2, t = m.slot('hoops');
    m.slot('body').lathe([0, 0, 0], [[0, 0], [r * 0.82, 0], [r * 0.9, h * 0.1], [r * 0.985, h * 0.4], [r * 0.985, h * 0.6], [r * 0.9, h * 0.9], [r * 0.88, h - 0.04], [r, h - 0.04], [r, h - 0.01], [r * 0.9, h], [0, h]], {seg: 32, crease: 30});
    for (const v of [0.22, 0.78]) t.lathe([0, h * v, 0], [[r * 0.93, 0], [r * 0.97, 0], [r * 0.97, 0.03], [r * 0.93, 0.03], [r * 0.93, 0]], {seg: 32});
    // the tap: a round body with a wing on it and a spout bent down
    t.cylinder([0, BARREL_TAP, r * 0.86], 0.02, 0.022, {tilt: -90, seg: 12, edge: 0}).cylinder([0, BARREL_TAP, r * 0.86], 0.012, r * 0.14 - 0.012, {tilt: -90, seg: 10, edge: 0});
    t.tube(roundPath([[0, BARREL_TAP, r - 0.03], [0, BARREL_TAP, r - 0.002], [0, BARREL_TAP - 0.035, r - 0.002]], 0.018, 4), 0.0095, {sides: 10});
    t.cylinder([0, BARREL_TAP, r - 0.02], 0.007, 0.026, {seg: 8, edge: 0}).box([0, BARREL_TAP + 0.022, r - 0.02], [0.05, 0.009, 0.012], {r: 0.003, seg: 1});
    return m;
}
/** The room inside as a box as wide as its belly, and what goes in: a little less than the round body's volume. */
const barrelHolds = ({w, d, h}: ItemSize): number => Math.round((Math.PI * (Math.min(w, d) / 2) ** 2 * h * 0.87 * 1000) / 10) * 10;
function dryer({w, h}: ItemSize): Model {
    const m = new Model(), r = w / 2, top = h - 0.06, low = h * 0.72, s = m.slot('steel');
    s.cylinder([0, 0, 0], 0.024, h, {seg: 14});
    for (const a of range(4)) {
        const g = (a / 4) * TAU, at = (k: number, y: number, turn = 0): V3 => [Math.cos(g + turn) * r * k, y, Math.sin(g + turn) * r * k], arm = (k: number): number => low + (top - low) * k;
        s.tube([at(0.01, low), at(1, top)], 0.011, {sides: 8}).tube([at(0.01, h * 0.88), at(0.5, arm(0.5))], 0.008, {sides: 6});
        for (const i of range(7)) { const k = 0.4 + (0.58 * i) / 6; m.slot('line').tube([at(k, arm(k)), at(k, arm(k), TAU / 4)], 0.002, {sides: 3}); }
    }
    return m;
}

// ---- vehicles ----

/** Behind the rear wheel, as most have it: that of an electric car on the left, that of a plug-in hybrid on the right. */
function carPort(p: Params, {w, d, h}: ItemSize): Port | null {
    const a = p[DRIVE] === 'electric' ? 1 : p[DRIVE] === 'hybrid' ? -1 : 0;
    return a ? {at: [a * (w / 2 - 0.09), h * (p.body === 'van' ? 0.56 : 0.6) * 0.8, -d * 0.43], out: [a, 0, 0], slot: 'paint'} : null;
}
function car({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), L = d, tall = p.body === 'van' || p.body === 'suv', van = p.body === 'van', wr = Math.min(0.36, h * 0.22), zf = L * 0.31, zr = -L * 0.29, half = w / 2 - 0.09, belt = h * (van ? 0.56 : 0.6), y0 = h * 0.13;
    // the body seen from the side, front to the right: z along the car, y up
    const arch = (z: number): P2[] => range(9).map((i): P2 => { const a = Math.PI * (1 - i / 8); return [z + Math.cos(a) * wr * 1.14, Math.max(y0, wr + Math.sin(a) * wr * 1.12)]; });
    const s = m.slot('paint');
    s.extrude([0, 0, 0], [
        [-L / 2 + 0.06, y0 + 0.06], ...arch(zr), ...arch(zf), [L / 2 - 0.07, y0 + 0.04], [L / 2, y0 + 0.17], [L / 2 - 0.02, belt * 0.72], [L / 2 - 0.13, belt * 0.84],
        [L * 0.22, belt], [-L / 2 + 0.07, belt * 1.02], [-L / 2, belt * 0.8], [-L / 2 + 0.01, y0 + 0.2],
    ], half * 2, {axis: 'x', r: 0.07, seg: 3, crease: 28});
    // the cabin narrows towards the roof: front and back edge at the belt and at the roof
    const roof = h - 0.012, za = L * 0.215, zb = L * (van ? 0.1 : 0.045), zc = -L * (tall ? 0.4 : 0.27), zd = tall ? -L / 2 + 0.06 : -L * 0.42, foot = half - 0.03, head = half - 0.17, y1 = roof - 0.03, base = belt - 0.03;
    const lo: V3[] = [[-foot, base, za], [foot, base, za], [foot, base, zd], [-foot, base, zd]], hi: V3[] = [[-head, y1, zb], [head, y1, zb], [head, y1, zc], [-head, y1, zc]];
    for (const i of range(4)) {
        const k = (i + 1) % 4, out: V3 = ([[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]] as V3[])[i]!;
        m.slot('glass').surface(6, 6, (u, v) => {
            const q = [0, 1, 2].map(c => (lo[i]![c]! + (lo[k]![c]! - lo[i]![c]!) * u) * (1 - v) + (hi[i]![c]! + (hi[k]![c]! - hi[i]![c]!) * u) * v), bow = Math.sin(v * Math.PI) * 0.02 + (i % 2 ? 0 : Math.sin(u * Math.PI) * 0.05);
            return [q[0]! + out[0] * bow, q[1]!, q[2]! + out[2] * bow];
        });
    }
    s.slab([0, roof - 0.05, (zb + zc) / 2], [head * 2 + 0.05, 0.062, zb - zc + 0.12], {corner: 0.05, r: 0.03});
    for (const a of [-1, 1]) {
        const pillar = (z0: number, z1: number, wide: number): void => void s.bar([[a * (foot + 0.006), base, z0], [a * (head + 0.006), roof - 0.03, z1]], wide, 0.05, {up: [a, 0, 0]});
        pillar(za - 0.02, zb - 0.02, 0.05);
        pillar((zb + zc) / 2, (zb + zc) / 2, 0.07);
        pillar(zd + 0.06, zc + 0.05, tall ? 0.12 : 0.16);
        for (const z of [zf, zr]) {
            m.slot('rubber').lathe([a * (w / 2 - 0.25), wr, z], [[0, 0], [wr * 0.94, 0], [wr, 0.03], [wr, 0.17], [wr * 0.94, 0.195], [wr * 0.68, 0.195], [wr * 0.66, 0.165], [0, 0.165]], {roll: a * 90, seg: 30, crease: 30});
            for (const i of range(5)) m.group({at: [a * (w / 2 - 0.075), wr, z], tilt: i * 72}, () => m.slot('rims').box([0, 0, 0], [0.018, wr * 0.68, wr * 0.2], SHARP));
        }
        s.box([a * (w / 2 - 0.08), belt - 0.02, za - 0.13], [0.16, 0.13, 0.09], {r: 0.03});
        m.slot('lights').box([a * (half - 0.2), belt * 0.68, L / 2 - 0.065], [0.32, 0.1, 0.1], {r: 0.02});
        m.slot('tail').box([a * (half - 0.14), belt * 0.76, -L / 2 + 0.06], [0.24, 0.11, 0.1], {r: 0.02});
        for (const z of [(zb + zc) / 2 + 0.12, (zb + zc) / 2 - L * 0.17]) m.slot('trim').box([a * (half + 0.002), belt * 0.86, z], [0.018, 0.02, 0.16], {r: 0.005});
    }
    const port = carPort(p, {w, d, h});
    if (port) {
        m.slot('trim').box(port.at, [0.006, 0.14, 0.14], SHARP);
        s.box(port.at, [0.01, 0.128, 0.128], {r: 0.003});
    }
    m.slot('trim').box([0, y0 + 0.08, L / 2 - 0.045], [half * 1.3, 0.16, 0.06], {r: 0.02});
    for (const a of [-1, 1]) m.slot('plate').box([0, belt * 0.56, a * (L / 2 - 0.012)], [0.52, 0.11, 0.024], {r: 0.004});
    return m;
}
// ---- the list ----

const FRAMES = choice('frame', 'Gestell', 'Frame', [['wood', 'Holz', 'Wood'], ['metal', 'Schlankes Metallgestell', 'Slim metal frame']]);
/** on the metal frame: black tube and light grey cushions, as long as nobody chose otherwise */
const slim = (p: Params): Record<string, Finish> => (p.frame === 'metal' ? {wood: painted('#26282a'), fabric: fabric('#cfd0cd')} : {});

const out = (t: Omit<ItemType, 'category' | 'mount' | 'build'> & Partial<Pick<ItemType, 'mount' | 'category'>> & {make(s: ItemSize, p: Params): Model}): ItemType => {
    const {make, ...rest} = t;
    return {category: 'outdoor', mount: 'floor', ...rest, build: (s, p) => make(s, p).parts()};
};

export const outdoor: ItemType[] = [
    out({
        id: 'garden-table', name: {de: 'Gartentisch', en: 'Garden table'}, keywords: ['terrasse', 'tisch', 'patio'], ...span({w: 1.8, d: 0.9, h: 0.74}, {w: 0.6, d: 0.6, h: 0.4}, {w: 3, d: 1.2, h: 1.1}), surface: 1,
        slots: [WOOD(TEAK), frame(DARK)], make: gardenTable, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...range(5).map(i => linePath([-w / 2, ((i + 1) / 6 - 0.5) * d], [w / 2, ((i + 1) / 6 - 0.5) * d]))).paths,
    }),
    out({
        id: 'garden-chair', name: {de: 'Gartenstuhl', en: 'Garden chair'}, keywords: ['terrasse', 'stuhl', 'stapelstuhl', 'patio'], ...near({w: 0.58, d: 0.62, h: 0.88}), params: [flag('cushion', 'Polster', 'Cushion', false)],
        slots: [frame(DARK), slot('cloth', 'Bespannung', 'Sling', fabric('#5a5d5f')), CUSHION()], make: gardenChair, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.04)).line(rectPath(0, 0.04, w - 0.1, d - 0.14, 0.03), linePath([-w / 2 + 0.04, -d / 2 + 0.05], [w / 2 - 0.04, -d / 2 + 0.05])).paths,
    }),
    out({
        id: 'garden-bench', name: {de: 'Gartenbank', en: 'Garden bench'}, keywords: ['parkbank', 'bank', 'teak', 'park bench'], ...span({w: 1.5, d: 0.62, h: 0.9}, {w: 0.9, d: 0.55, h: 0.8}, {w: 2.4, d: 0.75, h: 1}), snapBack: true,
        slots: [WOOD(TEAK)], make: gardenBench, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(...range(4).map(i => linePath([-w / 2, -d / 2 + 0.1 + i * 0.12], [w / 2, -d / 2 + 0.1 + i * 0.12]))).paths,
    }),
    out({
        id: 'garden-lounge', name: {de: 'Loungesofa', en: 'Lounge sofa'}, keywords: ['lounge', 'terrasse', 'sofa', 'sessel', 'outdoor sofa'], ...span({w: 2, d: 0.85, h: 0.72}, {w: 0.75, d: 0.75, h: 0.65}, {w: 3.2, d: 1, h: 0.85}), snapBack: true,
        sizes: [{label: '1', size: {w: 0.9, d: 0.85, h: 0.72}}, {label: '2', size: {w: 1.68, d: 0.85, h: 0.72}}, {label: '3', size: {w: 2.4, d: 0.85, h: 0.72}}],
        params: [choice('arms', 'Armlehnen', 'Arms', [['both', 'Beide', 'Both'], ['left', 'Links', 'Left'], ['right', 'Rechts', 'Right'], ['none', 'Ohne', 'None']]), FRAMES],
        wears: slim, slots: [slot('wood', 'Gestell', 'Frame', TEAK), CUSHION('#d5cfc2')], make: lounge, symbol: ({w, d}) => { const n = Math.max(1, Math.round((w - 0.18) / 0.75)); return new Plan().body(rectPath(0, 0, w, d, 0.02)).soft(...range(n).map(i => rectPath((i - (n - 1) / 2) * ((w - 0.18) / n), 0.1, (w - 0.18) / n - 0.02, d - 0.26, 0.05))).paths; },
    }),
    out({
        id: 'garden-lounge-table', name: {de: 'Loungetisch', en: 'Lounge table'}, keywords: ['lounge', 'terrasse', 'couchtisch', 'beistelltisch', 'gartentisch', 'niedrig', 'coffee table', 'low table'], ...span({w: 1, d: 0.55, h: 0.34}, {w: 0.4, d: 0.4, h: 0.22}, {w: 1.8, d: 1, h: 0.5}), surface: 1,
        params: [FRAMES], wears: slim, slots: [slot('wood', 'Gestell', 'Frame', TEAK), slot('top', 'Platte', 'Top', TEAK)], make: loungeTable,
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...range(3).map(i => linePath([-w / 2, ((i + 1) / 4 - 0.5) * d], [w / 2, ((i + 1) / 4 - 0.5) * d]))).paths,
    }),
    out({
        id: 'sunlounger', name: {de: 'Sonnenliege', en: 'Sun lounger'}, keywords: ['liege', 'pool', 'sunbed'], ...span({w: 0.68, d: 1.98, h: 0.82}, {w: 0.6, d: 1.8, h: 0.34}, {w: 0.9, d: 2.2, h: 0.95}),
        slots: [WOOD(TEAK), CUSHION('#e8e4da')], make: lounger, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.03)).line(linePath([-w / 2, -d * 0.14], [w / 2, -d * 0.14])).paths,
    }),
    out({
        id: 'parasol', name: {de: 'Sonnenschirm', en: 'Parasol'}, keywords: ['schirm', 'schatten', 'terrasse', 'umbrella'], ...span({w: 3, d: 3, h: 2.6}, {w: 1.5, d: 1.5, h: 2}, {w: 5, d: 5, h: 3.2}), params: [choice('shape', 'Form', 'Shape', [['round', 'Achteckig', 'Octagonal'], ['square', 'Eckig', 'Square']])],
        slots: [slot('cloth', 'Bespannung', 'Canvas', fabric('#d9d2c3')), slot('pole', 'Mast', 'Pole', wood('ash')), slot('foot', 'Ständer', 'Base', painted('#4a4d50'))], make: parasol,
        symbol: ({w, d}, p) => { const n = p.shape === 'square' ? 4 : 8, k = 0.5 / Math.cos(Math.PI / n), pts = range(n).map((i): P2 => [Math.cos(((i + 0.5) / n) * TAU) * w * k, Math.sin(((i + 0.5) / n) * TAU) * d * k]); return new Plan().dash(polyPath(pts), ...pts.map(q => linePath([0, 0], q))).line(ellipsePath(0, 0, 0.25)).paths; },
    }),
    out({
        id: 'grill-kettle', name: {de: 'Kugelgrill', en: 'Kettle grill'}, keywords: ['grill', 'bbq', 'holzkohle', 'barbecue', 'charcoal'], ...near({w: 0.6, d: 0.6, h: 1}),
        slots: [slot('body', 'Kessel', 'Kettle', lacquer('#26282a', 'high')), slot('legs', 'Beine', 'Legs', metal('steel')), slot('rubber', 'Räder', 'Wheels', plastic('#2b2c2e', 'matt'))], make: kettleGrill, symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(linePath([-0.07, 0], [0.07, 0])).paths,
    }),
    out({
        id: 'grill-gas', name: {de: 'Gasgrill', en: 'Gas grill'}, keywords: ['grill', 'bbq', 'grillstation', 'barbecue'], ...near({w: 1.35, d: 0.6, h: 1.18}), snapBack: true,
        slots: [slot('body', 'Gehäuse', 'Body', painted('#2f3234')), slot('steel', 'Edelstahl', 'Steel', metal('steel')), slot('rubber', 'Regler und Räder', 'Knobs and wheels', plastic('#2b2c2e', 'matt'))], make: gasGrill, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d - 0.06, 0.02)).line(rectPath(0, 0, w * 0.56, d - 0.06)).paths,
    }),
    out({
        id: 'fire-bowl', name: {de: 'Feuerschale', en: 'Fire bowl'}, keywords: ['feuer', 'lagerfeuer', 'feuerkorb', 'fire pit'], ...near({w: 0.8, d: 0.8, h: 0.42}, 1.6),
        slots: [slot('body', 'Schale', 'Bowl', painted('#5c4336')), slot('logs', 'Holzscheite', 'Logs', {material: 'bark', color: '#6b5746'})], make: fireBowl, symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.42, d * 0.42), linePath([-w * 0.2, -w * 0.1], [w * 0.2, w * 0.1]), linePath([-w * 0.2, w * 0.1], [w * 0.2, -w * 0.1])).paths,
    }),
    out({
        id: 'hot-tub', name: {de: 'Whirlpool', en: 'Hot tub'}, keywords: ['badefass', 'spa'], ...near({w: 2.1, d: 2.1, h: 0.9}, 1.4),
        slots: [WOOD(wood('walnut', true)), slot('shell', 'Wanne', 'Shell', plastic('#e6e4de')), slot('water', 'Wasser', 'Water', {material: 'water', color: '#4fb0c4'})], make: hotTub, symbol: ({w, d}) => new Plan().body(polyPath(superOutline(w, d, 6, 48))).soft(polyPath(superOutline(w * 0.84, d * 0.84, 6, 48))).paths,
    }),
    out({
        id: 'swing', name: {de: 'Schaukel', en: 'Swing'}, keywords: ['kinder', 'spielplatz', 'playground'], ...span({w: 3, d: 2, h: 2.3}, {w: 2, d: 1.6, h: 1.8}, {w: 4.5, d: 2.6, h: 2.8}), params: [count('seats', 'Sitze', 'Seats', 2, 1, 3)],
        slots: [WOOD(LARCH), slot('rope', 'Seile', 'Ropes', fabric('#b59f7a')), slot('seat', 'Sitze', 'Seats', plastic('#c0452f'))], make: swing, symbol: ({w, d}, p) => { const n = Number(p.seats); return new Plan().dash(rectPath(0, 0, w, d)).line(linePath([-w / 2, 0], [w / 2, 0])).soft(...range(n).map(i => rectPath((i - (n - 1) / 2) * ((w - 0.74) / n), 0, 0.45, 0.17, 0.02))).paths; },
    }),
    out({
        id: 'trampoline', name: {de: 'Trampolin', en: 'Trampoline'}, keywords: ['kinder', 'spielplatz'], ...span({w: 3.05, d: 3.05, h: 2.6}, {w: 1.5, d: 1.5, h: 1.6}, {w: 4.6, d: 4.6, h: 3}), params: [flag('net', 'Netz', 'Net', true)],
        slots: [slot('pad', 'Randabdeckung', 'Pad', plastic('#3f7a56', 'matt')), slot('mat', 'Sprungtuch', 'Mat', fabric('#2a2b2d')), slot('steel', 'Gestell', 'Frame', metal('steel')), slot('net', 'Netz', 'Net', {material: 'glass-frosted', color: '#5d6264'})], make: trampoline, symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).soft(ellipsePath(0, 0, w * 0.42, d * 0.42)).paths,
    }),
    out({
        id: 'sandbox', name: {de: 'Sandkasten', en: 'Sandpit'}, keywords: ['kinder', 'sand', 'spielplatz', 'sandbox'], ...span({w: 1.5, d: 1.5, h: 0.28}, {w: 0.9, d: 0.9, h: 0.24}, {w: 3, d: 3, h: 0.5}),
        slots: [WOOD(LARCH), slot('sand', 'Sand', 'Sand', {material: 'sand'}), slot('toys', 'Eimer', 'Bucket', plastic('#c0452f'))], make: sandbox, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).soft(rectPath(0, 0, w - 0.36, d - 0.36)).paths,
    }),
    out({
        id: 'slide', name: {de: 'Spielturm mit Rutsche', en: 'Play tower with slide'}, keywords: ['kinder', 'rutsche', 'kletterturm', 'spielplatz', 'playground'], ...span({w: 1.1, d: 3.2, h: 2.1}, {w: 0.8, d: 2.4, h: 1.6}, {w: 1.6, d: 4.4, h: 3}),
        slots: [WOOD(LARCH), slot('slide', 'Rutsche', 'Slide', plastic('#3d7fa0'))], make: slide, symbol: ({w, d}) => { const t = Math.min(1, d * 0.36); return new Plan().body(rectPath(0, -d / 2 + t / 2, w, t)).soft(rectPath(0, t / 2, Math.min(0.48, w - 0.2), d - t, 0.03)).paths; },
    }),
    out({
        id: 'pergola', shelter: true, name: {de: 'Pergola', en: 'Pergola'}, keywords: ['terrassenüberdachung', 'laube', 'rankgerüst', 'arbour'], ...span({w: 3.5, d: 3, h: 2.5}, {w: 1.5, d: 1.5, h: 2.1}, {w: 8, d: 6, h: 3.5}), params: [flag('shade', 'Sonnensegel', 'Shade cloth', false), flag('wall', 'Links an der Hauswand', 'Left side on a wall', false)],
        slots: [frame(LARCH), slot('cloth', 'Segel', 'Cloth', fabric('#e6e0d2'))], make: (s, p) => shelter(s, p, true),
        symbol: ({w, d}) => { const n = Math.max(2, Math.round(w / 0.5)); return new Plan().dash(rectPath(0, 0, w, d), ...range(n - 1).map(i => linePath([-w / 2 + ((i + 1) * w) / n, -d / 2], [-w / 2 + ((i + 1) * w) / n, d / 2]))).paths; },
    }),
    out({
        id: 'carport', shelter: true, name: {de: 'Carport', en: 'Carport'}, keywords: ['auto', 'stellplatz', 'überdachung', 'unterstand', 'car'], ...span({w: 3.5, d: 5.5, h: 2.5}, {w: 2.4, d: 2, h: 2.2}, {w: 8, d: 9, h: 3.5}), sizes: [{label: '1 Auto', size: {w: 3.5, d: 5.5, h: 2.5}}, {label: '2 Autos', size: {w: 6, d: 5.5, h: 2.6}}],
        slots: [frame(LARCH), slot('roof', 'Dach', 'Roof', painted('#4a4d50'))], make: (s, p) => shelter(s, p, false), symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d), linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths,
    }),
    out({
        id: 'shed', name: {de: 'Gartenhaus', en: 'Garden shed'}, keywords: ['geräteschuppen', 'schuppen', 'laube'], ...span({w: 2.8, d: 2.2, h: 2.3}, {w: 1.2, d: 0.8, h: 1.8}, {w: 6, d: 5, h: 3.2}), params: [choice('roof', 'Dach', 'Roof', [['pent', 'Pultdach', 'Pent'], ['gable', 'Satteldach', 'Gable']])],
        slots: [WOOD(LARCH), slot('door', 'Tür', 'Door', wood('larch', true)), slot('trim', 'Rahmen', 'Trim', painted('#4b5050')), slot('roof', 'Dach', 'Roof', plain('roof-bitumen')), slot('glass', 'Fenster', 'Window', lacquer('#3c484e', 'high'))], make: shed,
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d)).line(p.roof === 'gable' ? linePath([0, -d / 2], [0, d / 2]) : linePath([-w / 2, -d / 2 + 0.1], [w / 2, -d / 2 + 0.1])).paths,
    }),
    out({
        id: 'greenhouse', name: {de: 'Gewächshaus', en: 'Greenhouse'}, keywords: ['glashaus', 'tomaten'], ...span({w: 2, d: 2.6, h: 2.2}, {w: 1.4, d: 1.2, h: 1.9}, {w: 4, d: 8, h: 3}),
        slots: [frame(painted('#5d6b62')), slot('glass', 'Glas', 'Glass', plain('glass')), slot('soil', 'Beete', 'Beds', {material: 'soil'})], make: greenhouse, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([0, -d / 2], [0, d / 2])).soft(rectPath(-w * 0.33, 0, w * 0.26, d - 0.14), rectPath(w * 0.33, 0, w * 0.26, d - 0.14)).paths,
    }),
    out({
        id: 'bin-store', name: {de: 'Mülltonnenbox', en: 'Bin store'}, keywords: ['müll', 'tonne', 'abfall', 'mülltonnenhaus', 'waste'], ...span({w: 1.95, d: 0.85, h: 1.25}, {w: 0.6, d: 0.62, h: 1.05}, {w: 3.4, d: 1.1, h: 1.5}), snapBack: true, slots: [WOOD(LARCH), frame(DARK)], make: binStore,
        // a compartment is 4 cm narrower than its share of the width: these take the bins of EN 840 with a hand's breadth of air
        sizes: [{label: '2 × 120 l', size: {w: 1.2, d: 0.68, h: 1.12}}, {label: '3 × 120 l', size: {w: 1.8, d: 0.68, h: 1.12}}, {label: '1 × 240 l', size: {w: 0.7, d: 0.85, h: 1.25}}, {label: '2 × 240 l', size: {w: 1.36, d: 0.85, h: 1.25}}, {label: '3 × 240 l', size: {w: 1.95, d: 0.85, h: 1.25}}, {label: '2 × 360 l', size: {w: 1.42, d: 0.98, h: 1.28}}],
        symbol: ({w, d}) => { const n = Math.max(1, Math.round(w / 0.66)); return new Plan().body(rectPath(0, 0, w, d)).line(...range(n - 1).map(i => linePath([-w / 2 + ((i + 1) * w) / n, -d / 2], [-w / 2 + ((i + 1) * w) / n, d / 2]))).paths; },
    }),
    out({
        id: 'mailbox', name: {de: 'Briefkasten', en: 'Mailbox'}, keywords: ['post', 'letterbox'], ...near({w: 0.4, d: 0.16, h: 1.2}, 1.5), slots: [slot('body', 'Kasten', 'Box', painted('#44484a')), slot('steel', 'Ständer', 'Post', metal('steel'))], make: mailbox, symbol: boxy,
    }),
    out({
        id: 'rain-barrel', name: {de: 'Regentonne', en: 'Rain barrel'}, keywords: ['regenwasser', 'tonne', 'garten', 'water butt'], ...near({w: 0.68, d: 0.68, h: 0.95}, 1.6), slots: [slot('body', 'Tonne', 'Barrel', plastic('#48604a', 'matt')), slot('hoops', 'Reifen und Hahn', 'Hoops and tap', painted('#3a3c3e'))], make: rainBarrel, symbol: round,
        facts: s => [{id: 'litres', label: {de: 'Inhalt', en: 'Capacity'}, value: {de: `${number(barrelHolds(s), 0).de} l`, en: `${number(barrelHolds(s), 0).en} l`}}],
        tech: {
            role: 'store', media: ['garden'], equipment: 'tank',
            ports: ({w, d, h}) => [{id: 'in', medium: 'garden', at: [0, h, 0], label: {de: 'Zulauf', en: 'Inlet'}}, {id: 'out', medium: 'garden', at: [0, BARREL_TAP - 0.035, Math.min(w, d) / 2], label: {de: 'Hahn', en: 'Tap'}}],
            tank: s => { const k = Math.min(s.w, s.d); return {litres: barrelHolds(s), body: {at: [0, 0, 0], size: [k, s.h - 0.04, k]}, top: [0, s.h, 0]}; },
        },
    }),
    out({
        id: 'laundry-tree', name: {de: 'Wäschespinne', en: 'Rotary clothes line'}, keywords: ['wäsche', 'trocknen', 'laundry', 'dryer'], ...span({w: 2.8, d: 2.8, h: 2.1}, {w: 1.8, d: 1.8, h: 1.7}, {w: 3.5, d: 3.5, h: 2.4}), slots: [slot('steel', 'Gestell', 'Frame', metal('steel')), slot('line', 'Leine', 'Line', plastic('#7d9a4c'))], make: dryer,
        symbol: ({w, d}) => new Plan().dash(...[1, 0.7, 0.45].map(k => polyPath([[(-w * k) / 2, 0], [0, (-d * k) / 2], [(w * k) / 2, 0], [0, (d * k) / 2]]))).line(linePath([-w / 2, 0], [w / 2, 0]), linePath([0, -d / 2], [0, d / 2])).paths,
    }),
    out({
        id: 'solar-panels', onRoof: true, name: {de: 'Solarmodule', en: 'Solar panels'}, keywords: ['photovoltaik', 'pv', 'solar', 'balkonkraftwerk', 'dach', 'roof'], ...span(field(3, 2, 30), {w: 0.6, d: 0.1, h: 0.035}, {w: 24, d: 12, h: 11}),
        sizes: [
            {label: '30°, 3 × 2', size: field(3, 2, 30), params: {columns: 3, rows: 2, mount: 'roof'}}, {label: '45°, 3 × 2', size: field(3, 2, 45), params: {columns: 3, rows: 2, mount: 'roof'}},
            {label: '15°, 4 × 1', size: field(4, 1, 15), params: {columns: 4, rows: 1, mount: 'tilted'}}, {label: '75°, 2 × 1', size: field(2, 1, 75, {w: 1.722, l: 1.134}), params: {columns: 2, rows: 1, mount: 'roof'}},
        ],
        params: [
            count('columns', 'Nebeneinander', 'Columns', 3, 1, 20), count('rows', 'Übereinander', 'Rows', 2, 1, 6), {...count('gap', 'Fuge', 'Gap', GAP, 0, 0.5, 0.005), unit: 'm'} as ParamSpec,
            count('power', 'Watt je Modul', 'Watts per module', 440, 50, 1000, 5), choice('mount', 'Aufbau', 'Mounting', [['roof', 'Auf dem Dach', 'On the roof'], ['tilted', 'Aufgeständert', 'On a stand']]),
        ],
        // more modules make the field larger, not the modules smaller
        resized: (s, from, to) => {
            if (['columns', 'rows', 'gap'].every(k => from[k] === to[k])) return s;
            const m = modules(s, from), {angle} = leaning(s.d, s.h);
            return field(Number(to.columns), Number(to.rows), 90 - (angle * 180) / Math.PI, {w: m.mw, l: m.mh}, Number(to.gap));
        },
        pull: {w: 'columns', d: 'rows'},
        facts: (s, p) => {
            const {cols, rows, mw, mh} = modules(s, p), n = cols * rows, a = number(mw, 2), b = number(mh, 2), kw = number((n * Number(p.power)) / 1000, 2);
            return [
                {id: 'modules', label: {de: 'Module', en: 'Modules'}, value: {de: String(n), en: String(n)}},
                {id: 'module', label: {de: 'Modulgröße', en: 'Module size'}, value: {de: `${a.de} × ${b.de} m`, en: `${a.en} × ${b.en} m`}},
                {id: 'kwp', label: {de: 'Leistung', en: 'Power'}, value: {de: `${kw.de} kWp`, en: `${kw.en} kWp`}},
            ];
        },
        slots: [frame(painted('#2f3133')), slot('cells', 'Zellen', 'Cells', lacquer('#1c2633', 'high')), slot('lines', 'Leiterbahnen', 'Lines', painted('#5b6672'))], make: solar,
        symbol: ({w, d}, p) => { const c = Number(p.columns), r = Number(p.rows); return new Plan().body(rectPath(0, 0, w, d)).line(...range(c - 1).map(i => linePath([-w / 2 + ((i + 1) * w) / c, -d / 2], [-w / 2 + ((i + 1) * w) / c, d / 2])), ...range(r - 1).map(i => linePath([-w / 2, -d / 2 + ((i + 1) * d) / r], [w / 2, -d / 2 + ((i + 1) * d) / r]))).paths; },
        // under the upper edge of the field, in its middle: there the cables go under the tiles
        tech: {role: 'source', media: ['power'], equipment: 'pv', ports: s => [port('out', 'power', [0, Math.max(0, s.h - 0.04), -s.d / 2 + 0.02], 'Zum Wechselrichter', 'To the inverter')]},
    }),
    out({
        id: 'car', kinds: true, category: 'vehicles', name: {de: 'Auto', en: 'Car'}, keywords: ['pkw', 'suv', 'kombi', 'garage', 'vehicle'], ...span({w: 1.95, d: 4.4, h: 1.5}, {w: 1.6, d: 3.4, h: 1.35}, {w: 2.2, d: 5.4, h: 2.1}),
        sizes: [{label: 'S', size: {w: 1.8, d: 3.7, h: 1.5}}, {label: 'SUV', size: {w: 2.05, d: 4.6, h: 1.68}, params: {body: 'suv'}}, {label: 'Van', size: {w: 2.1, d: 4.9, h: 1.95}, params: {body: 'van'}}],
        params: [choice('body', 'Bauform', 'Body', [['saloon', 'Limousine', 'Saloon'], ['suv', 'SUV / Kombi', 'SUV / estate'], ['van', 'Van', 'Van']]), DRIVES], port: (p, s) => carPort(p, s ?? {w: 1.95, d: 4.4, h: 1.5}),
        slots: [slot('paint', 'Lack', 'Paint', lacquer('#5d7386', 'high')), slot('glass', 'Scheiben', 'Windows', lacquer('#22282c', 'high')), slot('rubber', 'Reifen', 'Tyres', plain('rubber', '#28292b')), slot('rims', 'Felgen', 'Rims', metal('steel')), slot('lights', 'Scheinwerfer', 'Headlights', lacquer('#e4e8ea', 'high')), slot('tail', 'Rückleuchten', 'Tail lights', lacquer('#8f2623', 'high')), slot('trim', 'Zierteile', 'Trim', plastic('#2a2c2e', 'matt')), slot('plate', 'Kennzeichen', 'Number plate', plastic('#e9e9e4'))],
        make: car, symbol: ({w, d}) => new Plan().body(polyPath(superOutline(w - 0.1, d, 5, 40))).soft(rectPath(0, -d * 0.08, w * 0.72, d * 0.4, 0.1)).line(linePath([-w * 0.4, d * 0.22], [w * 0.4, d * 0.22])).paths,
    }),
];

// Furniture in the taste of the 1920s to 1960s: steel tube and leather, slim wooden legs, kidney tops, cone shades.
// Every piece is a design of our own of a general type, made from what it is for and what it is made of; none follows a particular
// piece of furniture, and the measures are those of sitting, lying and reaching.
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, Params, SlotSpec} from '../types.ts';
import {Model, Plan, ellipsePath, fabric, lacquer, leather, linePath, metal, plastic, polyPath, rectPath, roundPath, spline, wood} from '../kit/index.ts';
import type {P2, Shaper} from '../kit/index.ts';
import {DECO, BOOKS, board, books, carcass, choice, flag, inset, split} from '../kit/cabinet.ts';
import type {Span} from '../kit/cabinet.ts';
import {beddingParam, linen, mattress, mattressSymbol} from './beds.ts';

const RAD = Math.PI / 180;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const cover = (f: Finish) => slot('fabric', 'Bezug', 'Cover', f);
const frame = (f: Finish) => slot('legs', 'Gestell', 'Frame', f);
const feet = (f: Finish) => slot('legs', 'Füße', 'Legs', f);
const armPads = (f: Finish) => slot('arm', 'Armauflagen', 'Arm pads', f);
const BLACK = metal('black'), CHROME = metal('chrome'), BRASS = metal('brass');
const COGNAC = leather('#9a5a32'), DARK = leather('#2b2725');
const cm = (v: number): number => Math.round(v * 100);
type Sizes = NonNullable<ItemType['sizes']>;
const sized = (w: number, d: number, h: number, de = '', en = '', params?: Params): Sizes[number] => {
    const n = `${cm(w)} × ${cm(d)} × ${cm(h)}`;
    return {label: de ? {de: `${de}, ${n}`, en: `${en}, ${n}`} : n, size: {w, d, h}, ...(params ? {params} : {})};
};
/** Another width with and without what stands at the sides. */
const widened = (id: string, by: number, min: number): ItemType['resized'] => (s, from, to) =>
    (from[id] === to[id] ? s : {...s, w: Math.round(Math.max(min, s.w + (to[id] === true ? by : -by)) * 1e4) / 1e4});
const WORDS = ['mid-century', 'midcentury', 'moderne', 'retro'];

/**
 * A padded shell in one piece, seat and back: `line` is its middle from the front edge to the top as [z, y], `wide` its width
 * along that way (0…1). Across, its edges come a little towards whoever sits in it.
 */
function bentShell(s: Shaper, line: readonly P2[], wide: (v: number) => number, t: number, hollow = 0.014): void {
    const pts = spline<P2>(line, 4), n = pts.length - 1;
    s.surface(10, n, (u, v): V3 => {
        const i = Math.round(v * n), [z, y] = pts[i]!, a = 2 * u - 1;
        const [z0, y0] = pts[Math.max(0, i - 1)]!, [z1, y1] = pts[Math.min(n, i + 1)]!, l = Math.hypot(z1 - z0, y1 - y0) || 1;
        return [a * wide(v) / 2, y - (z1 - z0) / l * hollow * a * a, z + (y1 - y0) / l * hollow * a * a];
    }, {thickness: t});
}
/** A sheet of bent plywood with rounded corners; `f` gives its place for a (across) and b (along), both −1…1. */
function ply(s: Shaper, f: (a: number, b: number) => V3, t = 0.011): void {
    const q = 0.5, soft = (a: number, b: number): number => a * (1 - q + q * Math.sqrt(1 - b * b / 2));
    s.surface(10, 10, (u, v) => f(soft(2 * u - 1, 2 * v - 1), soft(2 * v - 1, 2 * u - 1)), {thickness: t});
}

/* ---------- chairs ---------- */

const CANT_ARMS = 0.08;
/** The tube carries the shell from below and ends there; with arms it goes on over them and round. */
function cantilever({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), arms = p.arms === true, r = 0.011, t = 0.034, seat = Math.min(0.46, h - 0.3), lean = 13, tube = m.slot('legs');
    const x = arms ? w / 2 - r : w / 2 - 0.04, z0 = -d / 2 + r, z1 = d / 2 - r, sw = arms ? w - 4 * r - 0.016 : w, under = seat - t - r - 0.002;
    const top = -d / 2 + t + 0.004, back = (y: number): number => top + (h - y) * Math.tan(lean * RAD), zb = back(seat);
    bentShell(m.slot('fabric'), [
        [d / 2 - 0.014, seat - 0.014], [d / 2 - 0.05, seat - 0.002], [d / 2 - 0.16, seat], [zb + 0.14, seat - 0.006], [zb + 0.05, seat + 0.012],
        [back(seat + 0.09) + 0.004, seat + 0.09], [back((seat + h) / 2), (seat + h) / 2], [back(h - 0.09), h - 0.09], [top, h - 0.004],
    ], v => sw * (1 - 0.06 * v ** 4), t);
    if (!arms) {
        // raked front legs, a runner closed at the back, and the ends under the seat
        const half = (s: number): V3[] => [[s * x, under, zb + 0.09], [s * x, under, z1 - 0.085], [s * x, r, z1], [s * x, r, z0]];
        tube.tube(roundPath([...half(-1), ...half(1).reverse()], 0.055, 6), r, {sides: 10});
        tube.tube([[-x, under, zb + 0.16], [x, under, zb + 0.16]], r * 0.9, {sides: 8});
        return m;
    }
    const arm = Math.min(0.67, h - 0.16), zf = z1 - 0.1, zr = zb + 0.11, zc = zb + 0.07;
    const half = (s: number): V3[] => [[s * x, r, z0], [s * x, r, z1], [s * x, arm, zf], [s * x, arm, zr], [s * x, under, zc]];
    tube.tube(roundPath([...half(-1), ...half(1).reverse()], 0.05, 6, true), r, {sides: 10, closed: true});
    const zl = z1 - (z1 - zf) * (under - r) / (arm - r);
    tube.tube([[-x, under, zl], [x, under, zl]], r * 0.9, {sides: 8});
    for (const s of [-1, 1]) m.slot('arm').box([s * x, arm + r - 0.003, (zf + zr) / 2], [0.04, 0.015, zf - zr - 0.07], {r: 0.006});
    return m;
}
const cantileverChair: ItemType = {
    id: 'chair-cantilever-shell', name: {de: 'Freischwinger, gepolstert', en: 'Cantilever chair, upholstered'}, category: 'dining', mount: 'floor', modern: true,
    keywords: ['stuhl', 'chair', 'freischwinger', 'schwingstuhl', 'stahlrohr', 'esszimmerstuhl', 'besucherstuhl', 'konferenzstuhl', 'armlehnstuhl', 'cantilever', 'steel tube', 'dining', ...WORDS],
    size: {w: 0.5, d: 0.58, h: 0.86}, min: {w: 0.44, d: 0.52, h: 0.78}, max: {w: 0.68, d: 0.68, h: 1},
    sizes: [sized(0.5, 0.58, 0.86, 'Ohne Armlehnen', 'Without arms', {arms: false}), sized(0.58, 0.58, 0.86, 'Mit Armlehnen', 'With arms', {arms: true})],
    params: [flag('arms', 'Armlehnen', 'Arms')], resized: widened('arms', CANT_ARMS, 0.44),
    slots: [cover(COGNAC), frame(CHROME), armPads(wood('walnut'))],
    build: (s, p) => cantilever(s, p).parts(),
    symbol({w, d}, p) {
        const a = p.arms === true ? 0.03 : 0, plan = new Plan().body(rectPath(0, 0, w - 2 * a, d, 0.04)).line(linePath([-w / 2 + a + 0.02, -d / 2 + 0.09], [w / 2 - a - 0.02, -d / 2 + 0.09]));
        if (a) for (const s of [-1, 1]) plan.body(rectPath(s * (w / 2 - 0.02), 0.04, 0.04, d * 0.55, 0.015));
        return plan.paths;
    },
};

/** Two sheets of bent plywood on a frame of tube: the rear legs go on up and carry the back. */
function plyChair({w, d, h}: ItemSize): Model {
    const m = new Model(), tube = m.slot('legs'), r = 0.009, t = 0.011, sy = Math.min(0.45, h - 0.28), u = sy - t - r - 0.001, xu = w / 2 - 0.065, xf = w / 2 - r - 0.004;
    const zf = d / 2 - 0.1, zr = -d / 2 + 0.15, bh = Math.min(0.2, (h - sy) * 0.5), lean = Math.tan(11 * RAD), zt = -d / 2 + 0.03;
    for (const s of [-1, 1]) {
        tube.tube(roundPath([[s * xf, 0, d / 2 - 0.045], [s * xu, u, zf], [s * xu, u, zr]], 0.045, 5), r, {sides: 10});
        tube.tube(roundPath([[s * xf, 0, -d / 2 + r + 0.004], [s * xu, u, zr], [s * (xu - 0.02), h - 0.03, zt + 0.03 * lean]], 0.07, 6), r, {sides: 10});
    }
    for (const z of [zf - 0.03, zr + 0.03]) tube.tube([[-xu, u, z], [xu, u, z]], r * 0.9, {sides: 8});
    const [sw, sd, zs] = [w - 0.03, d - 0.13, d / 2 - (d - 0.13) / 2];
    // the seat falls away at the front and rises a little to the back
    ply(m.slot('shell'), (a, b) => [a * sw / 2 * (1 - 0.05 * Math.max(0, b)), sy - 0.022 * Math.max(0, -b) ** 3 + 0.012 * Math.max(0, b) ** 2 + 0.006 * a * a - 0.006, zs - b * sd / 2], t);
    // the back is bent round the sitter, and stands in front of the tubes
    ply(m.slot('shell'), (a, b) => {
        const y = h - bh / 2 + b * bh / 2;
        return [a * (w / 2 - 0.004), y, zt + (h - y) * lean + 0.019 + 0.035 * a * a];
    }, t);
    return m;
}
const plywoodChair: ItemType = {
    id: 'chair-plywood', name: {de: 'Formholzstuhl', en: 'Bent plywood chair'}, category: 'dining', mount: 'floor', modern: true,
    keywords: ['stuhl', 'chair', 'formholz', 'sperrholz', 'schichtholz', 'stapelstuhl', 'esszimmerstuhl', 'küchenstuhl', 'stahlrohr', 'plywood', 'stacking chair', 'dining', ...WORDS],
    size: {w: 0.46, d: 0.52, h: 0.8}, min: {w: 0.4, d: 0.46, h: 0.72}, max: {w: 0.56, d: 0.6, h: 0.92},
    slots: [slot('shell', 'Sitz und Lehne', 'Seat and back', wood('beech')), frame(BLACK)],
    build: s => plyChair(s).parts(),
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0.06, w - 0.03, d - 0.13, 0.07)).body(rectPath(0, -d / 2 + 0.035, w, 0.05, 0.02)).paths,
};

/**
 * Seat and back are two upholstered pieces of their own, each quilted in channels that run from the front to the top; two tubes come
 * up behind and carry the back, the arms are open and end free. It stands on a star of five flat spokes.
 */
function swivel({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), bright = m.slot('legs'), dark = m.slot('frame'), fab = m.slot('fabric'), reach = Math.min(w, d) / 2 - 0.028, seat = 0.47, pad = 0.085, thick = 0.075, r = 0.009;
    for (let i = 0; i < 5; i++) {
        const a = (90 + i * 72) * RAD, [c, s] = [Math.cos(a) * reach, Math.sin(a) * reach];
        bright.bar([[c * 0.08, 0.1, s * 0.08], [c * 0.55, 0.09, s * 0.55], [c, 0.075, s]], 0.05, 0.018, {r: 0.005, scale: v => 1 - 0.4 * v});
        m.group({at: [c, 0, s], turn: i * 72 + 25}, () => {
            for (const x of [-0.02, 0.006]) dark.cylinder([x, 0.026, 0], 0.026, 0.014, {roll: 90, edge: 0.004, seg: 10});
            dark.cylinder([0, 0.04, 0], 0.008, 0.03, {seg: 8});
        });
    }
    const sw = Math.min(0.5, w - 0.14), sd = 0.46, front = Math.min(reach, 0.27), zc = front - sd / 2, under = seat - pad - 0.02, strips = split([-sw / 2, sw / 2], 4);
    bright.cylinder([0, 0.085, 0], 0.034, 0.05, {edge: 0.006}).cylinder([0, 0.13, 0], 0.024, 0.12).cylinder([0, 0.24, 0], 0.014, under - 0.27);
    dark.box([0, under - 0.03, 0.01], [0.22, 0.032, 0.24], {r: 0.01}).box([0, under, zc], [sw - 0.03, 0.02, sd - 0.03], {r: 0.008});
    for (const [a, c] of strips) fab.cushion([(a + c) / 2, seat - pad, zc], [c - a + 0.006, pad, sd], {r: 0.016, crown: 0.012, bulge: 0.002, div: [2, 1, 2], seg: 1});
    // the back takes the height and the depth that are left, and so leans more or less
    const yb = seat + 0.045, zb = zc - sd / 2 - 0.005, run = Math.max(0.02, zb - 0.026 + d / 2), rise = h - yb - 0.002, lean = Math.atan2(run, rise), len = Math.hypot(run, rise);
    m.group({at: [0, yb, zb], tilt: lean / RAD}, () => {
        for (const [a, c] of strips) fab.cushion([(a + c) / 2, 0, 0], [c - a + 0.006, len, thick], {r: 0.016, crown: 0.002, bulge: 0.012, div: [2, 3, 1], seg: 1});
    });
    const behind = (s: number): [number, number] => [yb + s * Math.cos(lean) - (thick / 2 + r - 0.004) * Math.sin(lean), zb - s * Math.sin(lean) - (thick / 2 + r - 0.004) * Math.cos(lean)];
    for (const x of [-0.11, 0.11]) bright.tube(roundPath([[x, under - 0.012, zc - 0.08], [x, under - 0.012, behind(-0.12)[1] - 0.012], [x, ...behind(0.1)], [x, ...behind(len * 0.62)]], 0.05, 6), r, {sides: 10});
    if (p.arms === true) for (const s of [-1, 1]) {
        const x = s * (sw / 2 + 0.036), top = seat + Math.min(0.2, (h - seat) * 0.5);
        bright.tube(roundPath([[s * (sw / 2 - 0.06), under - 0.012, front - 0.2], [x, under - 0.012, front - 0.2], [x, top, front - 0.17], [x, top, front - 0.43]], 0.045, 6), r, {sides: 10});
        m.slot('arm').box([x, top + r - 0.003, front - 0.31], [0.044, 0.02, 0.22], {r: 0.008});
    }
    return m;
}
const swivelChair: ItemType = {
    id: 'chair-swivel-leather', name: {de: 'Drehsessel, Leder und Metall', en: 'Swivel chair, leather and metal'}, category: 'office', mount: 'floor', modern: true,
    keywords: ['stuhl', 'chair', 'bürostuhl', 'drehstuhl', 'schreibtischstuhl', 'chefsessel', 'konferenzstuhl', 'leder', 'aluminium', 'hohe lehne', 'office chair', 'swivel', 'executive', 'leather', ...WORDS],
    size: {w: 0.64, d: 0.64, h: 0.92}, min: {w: 0.58, d: 0.6, h: 0.84}, max: {w: 0.74, d: 0.78, h: 1.3},
    sizes: [sized(0.64, 0.64, 0.92, 'Niedrige Lehne', 'Low back'), sized(0.64, 0.7, 1.18, 'Hohe Lehne', 'High back')],
    params: [flag('arms', 'Armlehnen', 'Arms', true)],
    slots: [cover(DARK), slot('legs', 'Metall', 'Metal', metal('aluminium')), armPads(DARK), slot('frame', 'Rollen und Mechanik', 'Castors and mechanism', plastic('#232427', 'matt'))],
    build: (s, p) => swivel(s, p).parts(),
    symbol({w, d}) {
        const plan = new Plan(), r = Math.min(w, d) / 2 - 0.028;
        for (let i = 0; i < 5; i++) plan.line(linePath([0, 0], [Math.cos((90 + i * 72) * RAD) * r, Math.sin((90 + i * 72) * RAD) * r]));
        const front = Math.min(r, 0.27), sw = Math.min(0.5, w - 0.14);
        return plan.body(rectPath(0, front - 0.23, sw, 0.46, 0.05), rectPath(0, (front - 0.46 - d / 2) / 2, sw, front - 0.46 + d / 2, 0.03)).paths;
    },
};

/* ---------- easy chairs ---------- */

/** An upholstered tub on two runners of tube that stay below it. */
function tubeChair({w, d, h}: ItemSize): Model {
    const m = new Model(), fab = m.slot('fabric'), low = 0.19, wall = 0.115, lean = 0.012, arm = Math.min(0.58, h - 0.08), r = 0.0125;
    const [rx, rz] = [w / 2 - wall / 2 - lean, d / 2 - wall / 2 - lean];
    const ring = spline<P2>([[-1, 1], [-1, 0.2], [-1, -0.55], [-0.82, -0.9], [-0.45, -1], [0.45, -1], [0.82, -0.9], [1, -0.55], [1, 0.2], [1, 1]], 4);
    fab.wrap(ring.map(([x, z]): P2 => [x * rx, z * rz]), {low: () => low, top: v => arm + (h - arm) * Math.max(0, Math.sin(Math.PI * v)) ** 3, wall, lean});
    fab.box([0, low, wall / 4], [w - wall - 0.02, 0.09, d - wall * 0.75], {r: 0.02});
    fab.cushion([0, low + 0.085, wall / 2 + 0.004], [w - 2 * wall - 0.012, 0.155, d - wall - 0.02], {r: 0.05, crown: 0.022, bulge: 0.008, div: [3, 1, 3], seg: 2});
    const x = w / 2 - 0.11, zf = d / 2 - 0.13, zb = -d / 2 + 0.14;
    for (const s of [-1, 1]) m.slot('legs').tube(roundPath([[s * x, low + 0.02, zf], [s * x, r, zf], [s * x, r, zb], [s * x, low + 0.02, zb]], 0.06, 6), r, {sides: 10});
    for (const z of [zf, zb]) m.slot('legs').tube([[-x, low - 0.04, z], [x, low - 0.04, z]], r * 0.9, {sides: 8});
    return m;
}
const tubeArmchair: ItemType = {
    id: 'armchair-tube', name: {de: 'Stahlrohrsessel', en: 'Steel tube armchair'}, category: 'living', mount: 'floor', modern: true, surface: 0.42 / 0.74,
    keywords: ['sessel', 'clubsessel', 'stahlrohr', 'kufen', 'ledersessel', 'cocktailsessel', 'armchair', 'club chair', 'steel tube', 'sled', ...WORDS],
    size: {w: 0.8, d: 0.8, h: 0.74}, min: {w: 0.7, d: 0.7, h: 0.66}, max: {w: 1, d: 0.95, h: 0.9},
    slots: [cover(DARK), frame(CHROME)],
    build: s => tubeChair(s).parts(),
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.14)).soft(rectPath(0, 0.06, w - 0.25, d - 0.14, 0.05)).paths,
};

/** Side frames of thin tube, each a closed figure of two legs, an arm and a rail; cushions lie on a pan between them. */
function sideFrames(m: Model, x: number, r: number, pts: (s: number) => V3[]): void {
    for (const s of [-1, 1]) m.slot('legs').tube(roundPath(pts(s * x), 0.035, 5, true), r, {sides: 10, closed: true});
}
function lounger({w, d, h}: ItemSize): Model {
    const m = new Model(), fab = m.slot('fabric'), r = 0.011, x = w / 2 - r - 0.001, bw = w - 0.1, zF = d / 2, zB = -d / 2, tilt = 8, y0 = 0.25, thick = 0.12;
    const sd = Math.min(0.5, d * 0.53), zs = zF - sd / 2 * Math.cos(tilt * RAD) - 0.002, arm = Math.min(0.54, h - 0.3);
    // the back takes what depth and height are left: its foot lies behind the seat, its top at the back above
    const fy = y0 + 0.02 * Math.cos(tilt * RAD) - (sd / 2 + 0.055) * Math.sin(tilt * RAD), fz = zs - (sd / 2 + 0.055) * Math.cos(tilt * RAD);
    const run = Math.max(0.05, fz - zB - 0.04), rise = h - fy - 0.01, lean = Math.atan2(run, rise) / RAD, len = Math.hypot(run, rise), l1 = len * 0.68;
    m.group({at: [0, y0, zs], tilt}, () => {
        m.slot('legs').box([0, -0.012, -0.01], [bw - 0.05, 0.012, sd], {r: 0.003});
        fab.cushion([0, 0, 0], [bw, thick, sd], {r: 0.045, crown: 0.018, bulge: 0.006, div: [3, 1, 3], seg: 2});
        m.group({at: [0, 0.02, -sd / 2 - 0.055], tilt: lean - tilt}, () => {
            m.slot('legs').box([0, 0.02, -0.062], [bw - 0.2, len - 0.12, 0.012], {r: 0.003});
            fab.cushion([0, 0, 0], [bw, l1, thick], {r: 0.045, crown: 0.004, bulge: 0.012, div: [3, 3, 1], seg: 2});
            fab.cushion([0, l1 - 0.012, 0.012], [bw - 0.05, len - l1 + 0.012, thick + 0.012], {r: 0.055, crown: 0.01, bulge: 0.016, div: [3, 2, 1], seg: 2});
        });
    });
    const front = (y: number): number => zF - 0.06 - 0.08 * y / arm, zr = zB + Math.min(0.36, d * 0.38), rear = (y: number): number => zB + 0.2 + (zr - zB - 0.2) * y / (arm - 0.03);
    const pan = (z: number): number => y0 - 0.012 - r + (z - zs) * Math.tan(tilt * RAD) - 0.002;
    sideFrames(m, x, r, q => [[q, 0.19, rear(0.19)], [q, arm - 0.03, zr], [q, arm, front(arm)], [q, pan(front(0.25)), front(0.25)]]);
    // the legs go on where the sides of the frame are straight, above its round corners
    for (const s of [-1, 1]) {
        m.slot('legs').tube([[s * x, 0.32, front(0.32)], [s * x, 0, front(0)]], r, {sides: 10}).tube([[s * x, 0.27, rear(0.27)], [s * x, 0, rear(0)]], r, {sides: 10});
        m.slot('arm').box([s * x, arm - 0.015 + r - 0.002, (front(arm) + zr) / 2], [0.052, 0.018, front(arm) - zr - 0.05], {r: 0.007, tilt: Math.atan2(0.03, front(arm) - zr) / RAD});
    }
    for (const z of [front(0.25) - 0.012, zs - sd / 2 + 0.05]) m.slot('legs').tube([[-x, pan(z), z], [x, pan(z), z]], r * 0.9, {sides: 8});
    return m;
}
const loungeChair: ItemType = {
    id: 'armchair-lounge', name: {de: 'Lounge-Sessel', en: 'Lounge chair'}, category: 'living', mount: 'floor', modern: true, surface: 0.38 / 0.96,
    keywords: ['sessel', 'loungesessel', 'lounge-sessel', 'relaxsessel', 'ruhesessel', 'lesesessel', 'ledersessel', 'hochlehner', 'lounge chair', 'easy chair', 'recliner', ...WORDS],
    size: {w: 0.76, d: 0.94, h: 0.96}, min: {w: 0.66, d: 0.84, h: 0.86}, max: {w: 0.9, d: 1.05, h: 1.08},
    slots: [cover(COGNAC), frame(BLACK), armPads(wood('walnut'))],
    build: s => lounger(s).parts(),
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w - 0.1, d, 0.05)).soft(rectPath(0, d * 0.2, w - 0.13, d * 0.52, 0.05))
        .line(linePath([-w / 2 + 0.07, -d * 0.12], [w / 2 - 0.07, -d * 0.12])).body(...[-1, 1].map(s => rectPath(s * (w / 2 - 0.026), 0.06, 0.052, d * 0.5, 0.015))).paths,
};
const footstool: ItemType = {
    id: 'footstool-lounge', name: {de: 'Fußhocker zum Lounge-Sessel', en: 'Footstool for the lounge chair'}, category: 'living', mount: 'floor', modern: true, surface: 1,
    keywords: ['hocker', 'fußhocker', 'fusshocker', 'fußbank', 'ottomane', 'loungesessel', 'footstool', 'ottoman', 'stool', ...WORDS],
    size: {w: 0.56, d: 0.46, h: 0.38}, min: {w: 0.44, d: 0.38, h: 0.32}, max: {w: 0.8, d: 0.6, h: 0.46},
    slots: [cover(COGNAC), frame(BLACK)],
    build({w, d, h}) {
        const m = new Model(), r = 0.011, x = w / 2 - 0.05, top = h - 0.12 - 0.012 - r, z = d / 2 - r;
        sideFrames(m, x, r, q => [[q, 0.1, -z + 0.02], [q, top, -z + 0.06], [q, top, z - 0.06], [q, 0.1, z - 0.02]]);
        // the legs go on where the sides of the frame are straight, above its round corners
        const y = (top + 0.1) / 2 + 0.01;
        for (const s of [-1, 1]) for (const k of [-1, 1]) m.slot('legs').tube([[s * x, y, k * (z - 0.02 - 0.04 * (y - 0.1) / (top - 0.1))], [s * x, 0, k * (z - 0.002)]], r, {sides: 10});
        for (const k of [-1, 1]) m.slot('legs').tube([[-x, top, k * (z - 0.12)], [x, top, k * (z - 0.12)]], r * 0.9, {sides: 8});
        m.slot('legs').box([0, h - 0.132, 0], [w - 0.04, 0.012, d - 0.04], {r: 0.003});
        m.slot('fabric').cushion([0, h - 0.12, 0], [w, 0.12, d], {r: 0.035, crown: 0.008, bulge: 0.004, div: [3, 1, 3], seg: 2});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.05)).soft(rectPath(0, 0, w - 0.06, d - 0.06, 0.04)).paths,
};

/* ---------- sofa and day-bed ---------- */

const seatsOf = (w: number): number => (w < 1.25 ? 1 : w < 1.85 ? 2 : w < 2.5 ? 3 : 4);
/** A base frame of wood on legs that taper and lean; the upholstered body lies on it, slim and without buttons. */
function slimSofa({w, d, h}: ItemSize): Model {
    const m = new Model(), fab = m.slot('fabric'), wd = m.slot('legs'), low = 0.2, rail = 0.045, arm = 0.085, b = -d / 2, f = d / 2, seat = 0.43, n = seatsOf(w);
    const armTop = Math.min(0.58, h - 0.14), x: Span = [-w / 2 + arm, w / 2 - arm];
    for (const z of [b + 0.06, f - 0.07]) wd.box([0, low - rail, z], [w - 0.1, rail, 0.03], {r: 0.004});
    const posts = w > 1.9 ? [-1, 0, 1] : [-1, 1];
    for (const k of posts) {
        wd.box([k * (w / 2 - 0.065), low - rail, (b + f) / 2 - 0.005], [0.03, rail, d - 0.13], {r: 0.004});
        for (const [z, out] of [[b + 0.06, -0.04], [f - 0.07, 0.035]] as P2[]) wd.leg([k * (w / 2 - 0.065), low - rail + 0.004, z], [k * (w / 2 - 0.045), 0, z + out], 0.019, 0.0105, {seg: 14});
    }
    fab.box([0, low, (b + f) / 2 - 0.004], [w - 0.012, 0.075, d - 0.02], {r: 0.016});
    fab.cushion([0, low + 0.03, b + 0.065], [w - 2 * arm + 0.01, h - 0.1 - low, 0.125], {r: 0.035, crown: 0.004, bulge: 0.003, seg: 1});
    for (const k of [-1, 1]) fab.cushion([k * (w / 2 - arm / 2), low + 0.02, (b + f) / 2 - 0.004], [arm, armTop - low - 0.02, d - 0.012], {r: 0.034, crown: 0.004, bulge: 0.003, div: [1, 2, 4], seg: 2});
    for (const [a, c] of split(x, n)) {
        fab.cushion([(a + c) / 2, low + 0.07, (b + 0.13 + f) / 2], [c - a - 0.004, seat - low - 0.07, f - b - 0.135], {r: 0.045, crown: 0.02, bulge: 0.006, div: [3, 1, 3], seg: 2});
        fab.cushion([(a + c) / 2, seat - 0.014, b + 0.225], [c - a - 0.02, h - seat + 0.01, 0.15], {tilt: 10, r: 0.055, crown: 0.022, bulge: 0.014, div: [3, 3, 1], seg: 2});
    }
    return m;
}
const sofa: ItemType = {
    id: 'sofa-slim', name: {de: 'Sofa auf schlanken Beinen', en: 'Sofa on slim legs'}, category: 'living', mount: 'floor', snapBack: true, modern: true, surface: 0.43 / 0.8,
    keywords: ['sofa', 'couch', 'zweisitzer', 'dreisitzer', 'wohnzimmer', 'polster', 'holzbeine', 'schrägbeine', 'skandinavisch', 'two-seater', 'three-seater', 'settee', 'scandinavian', ...WORDS],
    size: {w: 2.05, d: 0.82, h: 0.8}, min: {w: 0.78, d: 0.74, h: 0.72}, max: {w: 2.8, d: 0.95, h: 0.92},
    sizes: [sized(1.5, 0.82, 0.8, 'Zweisitzer', 'Two-seater'), sized(2.05, 0.82, 0.8, 'Dreisitzer', 'Three-seater'), sized(0.82, 0.82, 0.8, 'Sessel', 'Armchair')],
    slots: [cover(fabric('#6f7f6d', 'twill')), feet(wood('walnut'))],
    build: s => slimSofa(s).parts(),
    symbol({w, d}) {
        const plan = new Plan().body(rectPath(0, 0, w, d, 0.04)), x: Span = [-w / 2 + 0.085, w / 2 - 0.085];
        for (const [a, c] of split(x, seatsOf(w))) plan.soft(rectPath((a + c) / 2, 0.065, c - a - 0.02, d - 0.15, 0.04)).line(rectPath((a + c) / 2, -d / 2 + 0.2, c - a - 0.04, 0.14, 0.05));
        return plan.line(...x.map(q => linePath([q, -d / 2], [q, d / 2]))).paths;
    },
};

/** A frame of wood that stands out round a plain mattress; what one leans on are loose wedges. */
function dayBed({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), wd = m.slot('legs'), fab = m.slot('fabric'), low = 0.23, rail = 0.06, top = Math.min(0.42, h), b = -d / 2, f = d / 2;
    for (const z of [b + 0.0175, f - 0.0175]) wd.box([0, low, z], [w, rail, 0.035], {r: 0.005});
    for (const k of [-1, 1]) {
        wd.box([k * (w / 2 - 0.0175), low, 0], [0.035, rail, d - 0.07], {r: 0.005});
        for (const s of [-1, 1]) wd.leg([k * (w / 2 - 0.16), low + 0.004, s * (d / 2 - 0.09)], [k * (w / 2 - 0.12), 0, s * (d / 2 - 0.06)], 0.021, 0.011, {seg: 14});
    }
    wd.slats([0, low + 0.012, 0], [w - 0.07, 0.016, d - 0.07], Math.max(6, Math.round(w / 0.14)), 'x', {gap: 0.05, r: 0});
    fab.cushion([0, low + 0.03, 0], [w - 0.09, top - low - 0.03, d - 0.09], {r: 0.035, crown: 0.01, bulge: 0.004, div: [6, 1, 3], seg: 2});
    if (p.back !== 'none' && h > top + 0.1) {
        const rise = h - top, deep = Math.min(0.26, d * 0.34), wedge: P2[] = [[-deep / 2, 0], [deep / 2, 0], [deep / 2 - 0.02, 0.05], [-deep / 2 + 0.07, rise], [-deep / 2, rise - 0.03]];
        for (const [a, c] of split([-w / 2 + 0.06, w / 2 - 0.06], w > 1.5 ? 2 : 1, 0.012)) m.slot('pillows').extrude([(a + c) / 2, top - 0.004, b + 0.06 + deep / 2], wedge, c - a, {axis: 'x', r: 0.022, seg: 2, crease: 20});
    }
    return m;
}
const daybed: ItemType = {
    id: 'daybed-wood', name: {de: 'Tagesliege', en: 'Day-bed'}, category: 'living', mount: 'floor', snapBack: true, modern: true, surface: 0.42 / 0.66,
    keywords: ['liege', 'tagesliege', 'tagesbett', 'daybed', 'ruheliege', 'liegesofa', 'gästebett', 'couch', 'recamiere', 'day bed', 'couch bed', ...WORDS],
    size: {w: 1.96, d: 0.82, h: 0.66}, min: {w: 1.2, d: 0.7, h: 0.56}, max: {w: 2.2, d: 1, h: 0.76}, sizes: [sized(1.96, 0.82, 0.66), sized(2.06, 0.92, 0.66)],
    params: [choice('back', 'Rückenkissen', 'Back cushions', {wedge: ['Keilkissen', 'Wedges'], none: ['Ohne', 'None']})],
    slots: [slot('fabric', 'Matratze', 'Mattress', fabric('#b9b1a2', 'coarse')), slot('pillows', 'Keilkissen', 'Wedges', fabric('#a7542f', 'twill')), feet(wood('teak'))],
    build: (s, p) => dayBed(s, p).parts(),
    symbol({w, d}, p) {
        const plan = new Plan().body(rectPath(0, 0, w, d, 0.01)).soft(rectPath(0, 0, w - 0.09, d - 0.09, 0.03));
        if (p.back !== 'none') for (const [a, c] of split([-w / 2 + 0.06, w / 2 - 0.06], w > 1.5 ? 2 : 1, 0.012)) plan.line(rectPath((a + c) / 2, -d / 2 + 0.06 + Math.min(0.26, d * 0.34) / 2, c - a, Math.min(0.26, d * 0.34), 0.03));
        return plan.paths;
    },
};

/* ---------- sideboard, shelves, table, bed ---------- */

/** A round pull let into a sliding door. */
const pull = (m: Model, x: number, y: number, z: number): Shaper => m.slot('handle').lathe([x, y, z], [[0, 0.0015], [0.011, 0.0015], [0.013, 0.004], [0.018, 0.004], [0.018, 0], [0, 0]], {seg: 20, tilt: -90});
/** Two doors that slide past each other, in tracks one behind the other. */
function sliding(m: Model, x: Span, y: Span, z: number): void {
    const mid = (x[0] + x[1]) / 2, t = 0.014, lap = 0.012, at = (y[0] + y[1]) / 2;
    board(m.slot('front'), [x[0], mid + lap], y, [z - t, z], 0.001);
    board(m.slot('front'), [mid - lap, x[1]], y, [z - 2 * t - 0.003, z - t - 0.003], 0.001);
    pull(m, x[0] + 0.05, at, z);
    pull(m, x[1] - 0.05, at, z - t - 0.003);
}
const baysOf = (w: number, p: Params): number => (w < 1.25 ? 1 : p.fronts === 'drawers' || w > 2.3 ? 3 : 2);
const sideboard: ItemType = {
    id: 'sideboard-sliding', name: {de: 'Sideboard mit Schiebetüren', en: 'Sideboard with sliding doors'}, category: 'living', mount: 'floor', snapBack: true, modern: true, surface: 1,
    keywords: ['sideboard', 'anrichte', 'kommode', 'schiebetür', 'schiebetüren', 'lowboard', 'wohnzimmer', 'esszimmer', 'teak', 'nussbaum', 'credenza', 'sliding doors', 'buffet', ...WORDS],
    size: {w: 1.8, d: 0.45, h: 0.74}, min: {w: 0.8, d: 0.35, h: 0.55}, max: {w: 2.8, d: 0.6, h: 0.95},
    sizes: [sized(1.2, 0.45, 0.74, '', '', {fronts: 'doors'}), sized(1.8, 0.45, 0.74, '', '', {fronts: 'drawers'}), sized(2.2, 0.45, 0.74, '', '', {fronts: 'drawers'})],
    params: [choice('fronts', 'Aufteilung', 'Layout', {drawers: ['Schubladen in der Mitte', 'Drawers in the middle'], doors: ['Nur Schiebetüren', 'Sliding doors only']})],
    slots: [slot('body', 'Korpus', 'Carcass', wood('walnut')), slot('front', 'Fronten', 'Fronts', wood('walnut')), slot('handle', 'Griffmulden', 'Pulls', BRASS), feet(wood('walnut'))],
    build({w, d, h}, p) {
        const m = new Model(), legs = m.slot('legs'), foot = Math.min(0.18, h * 0.26), t = 0.02, n = baysOf(w, p), zf = d / 2 - 0.006;
        const inner = carcass(m, 'body', [-w / 2, w / 2], [foot, h], [-d / 2, d / 2], {t, r: 0.002});
        const bays = split(inner.x, n, t);
        for (const q of bays.slice(1)) board(m.slot('body'), [q[0] - t, q[0]], inner.y, [inner.z[0], zf - 0.034]);
        bays.forEach((q, i) => {
            if (n === 3 && i === 1 && p.fronts === 'drawers') {
                for (const y of split(inner.y, 3, 0.004)) {
                    board(m.slot('front'), inset(q, 0.002), y, [zf - 0.016, zf], 0.001);
                    pull(m, (q[0] + q[1]) / 2, (y[0] + y[1]) / 2, zf);
                }
            } else sliding(m, q, inner.y, zf);
        });
        // the base: a frame set back under the carcass, on legs that taper and lean out
        const [x, z] = [w / 2 - 0.11, d / 2 - 0.075];
        for (const k of [-1, 1]) legs.box([0, foot - 0.04, k * z], [2 * x + 0.03, 0.04, 0.026], {r: 0.003});
        for (const k of w > 2 ? [-1, 0, 1] : [-1, 1]) {
            legs.box([k * x, foot - 0.04, 0], [0.026, 0.04, 2 * z - 0.026], {r: 0.003});
            for (const s of [-1, 1]) legs.leg([k * x, foot - 0.036, s * z], [k * (x + 0.035), 0, s * (z + 0.02)], 0.018, 0.0105, {seg: 14});
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const plan = new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2 + 0.02, d / 2 - 0.04], [w / 2 - 0.02, d / 2 - 0.04]));
        for (const q of split([-w / 2 + 0.02, w / 2 - 0.02], baysOf(w, p), 0.02).slice(1)) plan.line(linePath([q[0] - 0.01, -d / 2], [q[0] - 0.01, d / 2 - 0.04]));
        return plan.paths;
    },
};

const railsOf = (w: number): number[] => {
    const n = Math.max(1, Math.round((w - 0.12) / 0.8));
    return Array.from({length: n + 1}, (_, i) => -w / 2 + 0.06 + i * (w - 0.12) / n);
};
const wallSystem: ItemType = {
    id: 'shelf-rails', name: {de: 'Wandregal an Schienen', en: 'Wall shelving on rails'}, category: 'storage', mount: 'wall', snapBack: true, elevation: 0.5, modern: true,
    keywords: ['regal', 'wandregal', 'regalsystem', 'schienenregal', 'hängeregal', 'bücherregal', 'wandschiene', 'konsolen', 'arbeitszimmer', 'wohnzimmer', 'shelf', 'shelving', 'wall system', 'rails', 'brackets', ...WORDS],
    size: {w: 1.72, d: 0.3, h: 1.5}, min: {w: 0.6, d: 0.2, h: 0.6}, max: {w: 3.4, d: 0.45, h: 2.2},
    sizes: [sized(0.92, 0.3, 1.5), sized(1.72, 0.3, 1.5), sized(2.52, 0.3, 1.86)],
    params: [flag('cabinet', 'Schrank mit Schiebetüren', 'Cabinet with sliding doors', true), flag('books', 'Mit Büchern', 'With books', true)],
    slots: [slot('top', 'Böden', 'Shelves', wood('walnut')), slot('metal', 'Schienen und Träger', 'Rails and brackets', BLACK), slot('body', 'Schrank', 'Cabinet', wood('walnut')), slot('front', 'Schiebetüren', 'Sliding doors', wood('walnut')), slot('handle', 'Griffmulden', 'Pulls', BRASS), ...BOOKS],
    build({w, d, h}, p) {
        const m = new Model(), t = 0.022, back = -d / 2, rails = railsOf(w), n = Math.max(2, Math.round((h - 0.1) / 0.36) + 1), first = 0.08, step = (h - t - first) / (n - 1), zs: Span = [back + 0.014, d / 2];
        const cab = p.cabinet === true && rails.length > 1 && step > 0.25, end = rails.length > 2 ? rails[1]! : w / 2 - 0.02;
        for (const x of rails) board(m.slot('metal'), [x - 0.011, x + 0.011], [0, h], [back, back + 0.014], 0.002);
        for (let i = 0; i < n; i++) {
            const y = first + i * step;
            board(m.slot('top'), [-w / 2, w / 2], [y, y + t], zs, 0.003);
            // a bracket under every shelf at every rail, deep at the wall and thin at its end
            for (const x of rails) m.slot('metal').extrude([x, 0, 0], [[back + 0.014, y], [d / 2 - 0.03, y], [d / 2 - 0.03, y - 0.008], [back + 0.014, y - 0.05]], 0.004, {axis: 'x'});
            if (i === n - 1) continue;
            if (cab && i === 0) {
                const inner = carcass(m, 'body', [-w / 2 + 0.02, end], [y + t, y + step], [zs[0], d / 2 - 0.01], {t: 0.018, r: 0.001});
                sliding(m, inner.x, inner.y, d / 2 - 0.014);
            }
            if (p.books === true) {
                rails.slice(0, -1).forEach((x, k) => {
                    const span: Span = [k === 0 ? -w / 2 + 0.03 : x + 0.03, k === rails.length - 2 ? w / 2 - 0.03 : rails[k + 1]! - 0.03];
                    if (cab && i === 0 && span[0] < end) return;
                    if ((i * 3 + k * 5) % 4 !== 1) books(m, DECO, span, [y + t, y + step], d / 2 - 0.03, i * 7 + k * 3 + 2, 0.35 + ((i + k) % 3) * 0.2);
                });
            }
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(...railsOf(w).map(x => linePath([x, -d / 2], [x, -d / 2 + 0.03]))).paths,
};

/** The outline of a kidney, in a square of ±1: two unequal lobes and a hollow in the long side at the front. */
function kidney(n = 56): P2[] {
    const raw = Array.from({length: n}, (_, i): P2 => {
        const a = 2 * Math.PI * i / n, r = (1 - 0.4 * Math.exp(-(((a - Math.PI / 2) / 0.62) ** 2))) * (1 + 0.1 * Math.cos(a));
        return [r * Math.cos(a) * 1.5, r * Math.sin(a)];
    });
    const xs = raw.map(q => q[0]), zs = raw.map(q => q[1]), [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    return raw.map(([x, z]): P2 => [(2 * x - x0 - x1) / (x1 - x0), (2 * z - z0 - z1) / (z1 - z0)]);
}
const KIDNEY = kidney(), STANDS: P2[] = [[-0.62, 0.3], [0.64, 0.28], [0.02, -0.62]];
const kidneyTable: ItemType = {
    id: 'table-kidney', name: {de: 'Nierentisch', en: 'Kidney table'}, category: 'living', mount: 'floor', modern: true, surface: 1,
    keywords: ['tisch', 'nierentisch', 'couchtisch', 'beistelltisch', 'wohnzimmertisch', 'cocktailtisch', 'dreibein', 'fünfziger', '50er', 'kidney', 'coffee table', 'side table', 'fifties', ...WORDS],
    size: {w: 1.05, d: 0.62, h: 0.48}, min: {w: 0.45, d: 0.32, h: 0.36}, max: {w: 1.5, d: 0.95, h: 0.65},
    sizes: [sized(1.05, 0.62, 0.48, 'Couchtisch', 'Coffee table'), sized(0.6, 0.4, 0.55, 'Beistelltisch', 'Side table')],
    slots: [slot('top', 'Platte', 'Top', lacquer('#23262a', 'high')), slot('edge', 'Kante', 'Edge', BRASS), feet(lacquer('#23262a', 'satin')), slot('caps', 'Fußkappen', 'Leg caps', BRASS)],
    build({w, d, h}) {
        const m = new Model(), t = 0.022, line = KIDNEY.map(([x, z]): P2 => [x * w / 2, z * d / 2]), k = Math.min(1, w / 1.05 + 0.25);
        m.slot('edge').extrude([0, h - t + 0.003, 0], line, t - 0.006, {r: 0.002});
        m.slot('top').extrude([0, h - t, 0], line.map(([x, z]): P2 => [x * (1 - 0.004 / (w / 2)), z * (1 - 0.004 / (d / 2))]), t, {r: 0.003});
        for (const [x, z] of STANDS) {
            const at: P2 = [x * w / 2, z * d / 2], l = Math.hypot(...at), out: P2 = [at[0] / l * 0.07 * k, at[1] / l * 0.07 * k], cap = 0.055;
            const on = (y: number): V3 => [at[0] * 0.8 + out[0] * (1 - y / (h - t)), y, at[1] * 0.8 + out[1] * (1 - y / (h - t))], wide = (y: number): number => 0.008 + 0.011 * y / (h - t);
            m.slot('legs').leg(on(h - t + 0.002), on(cap), wide(h - t), wide(cap), {seg: 14});
            m.slot('caps').leg(on(cap), on(0), wide(cap) + 0.0008, wide(0) + 0.0008, {seg: 14});
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(KIDNEY.map(([x, z]): P2 => [x * w / 2, z * d / 2]))).paths,
};

const NIGHT = 0.44;
const platformBed: ItemType = {
    id: 'bed-headboard-wide', name: {de: 'Bett mit breitem Kopfteil', en: 'Bed with a wide headboard'}, category: 'sleeping', mount: 'floor', snapBack: true, modern: true, surface: 0.46 / 0.86,
    keywords: ['bett', 'doppelbett', 'plattformbett', 'kopfteil', 'nachttisch', 'nachtkonsole', 'schlafzimmer', 'holzbett', 'bed', 'platform bed', 'headboard', 'bedroom', ...WORDS],
    size: {w: 2.54, d: 2.1, h: 0.86}, min: {w: 0.96, d: 1.96, h: 0.7}, max: {w: 3.1, d: 2.3, h: 1.1},
    sizes: [1.4, 1.6, 1.8].map(q => ({label: `${cm(q)} × 200`, size: {w: q + 0.06 + 2 * NIGHT, d: 2.1, h: 0.86}, params: {shelves: true}})),
    params: [flag('shelves', 'Nachtkonsolen am Kopfteil', 'Night shelves on the headboard', true), beddingParam], resized: widened('shelves', 2 * NIGHT, 0.96),
    slots: [slot('frame', 'Gestell und Kopfteil', 'Frame and headboard', wood('walnut')), slot('handle', 'Griffmulden', 'Pulls', BRASS), ...linen('#d9d2c3')],
    build({w, d, h}, p) {
        const m = new Model(), f = m.slot('frame'), side = p.shelves === true && w > 1.8 ? NIGHT : 0, fw = w - 2 * side, b = -d / 2, low = 0.2, head = 0.032;
        board(f, [-w / 2, w / 2], [low + 0.04, h], [b, b + head], 0.004);
        for (const k of [-1, 1]) board(f, [k * fw / 2 - (k > 0 ? 0.03 : 0), k * fw / 2 + (k < 0 ? 0.03 : 0)], [low, low + 0.1], [b + head, d / 2], 0.004);
        board(f, [-fw / 2 + 0.03, fw / 2 - 0.03], [low, low + 0.1], [d / 2 - 0.03, d / 2], 0.004);
        board(f, [-fw / 2 + 0.03, fw / 2 - 0.03], [low + 0.03, low + 0.05], [b + head, d / 2 - 0.03]);
        for (const k of fw > 1.3 ? [-1, 0, 1] : [-1, 1]) for (const s of [-1, 1]) {
            const [x, z] = [k * (fw / 2 - 0.14), s * (d / 2 - 0.2)];
            f.leg([x, low + 0.03, z], [x + k * 0.025, 0, z + s * 0.03], 0.022, 0.012, {seg: 14});
        }
        mattress(m, {w: fw - 0.07, from: b + head + 0.004, to: d / 2 - 0.036, y: low + 0.05, h: 0.2, hang: 0.04}, p.bedding === true);
        // a box with a drawer hangs on the headboard at either side
        if (side) for (const k of [-1, 1]) {
            const x: Span = k < 0 ? [-w / 2 + 0.03, -fw / 2 - 0.03] : [fw / 2 + 0.03, w / 2 - 0.03], y: Span = [0.33, 0.47], z: Span = [b + head, b + head + 0.36];
            board(f, x, y, [z[0], z[1] - 0.004], 0.002);
            board(f, inset(x, 0.006), inset(y, 0.006), [z[1] - 0.006, z[1]], 0.001);
            pull(m, (x[0] + x[1]) / 2, 0.4, z[1]);
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const side = p.shelves === true && w > 1.8 ? NIGHT : 0, fw = w - 2 * side, b = -d / 2, plan = new Plan().body(rectPath(0, b + 0.016, w, 0.032), rectPath(0, 0.016, fw, d - 0.032));
        if (side) for (const k of [-1, 1]) plan.body(rectPath(k * (w / 2 - 0.03 - (side - 0.06) / 2), b + 0.032 + 0.18, side - 0.06, 0.36));
        return mattressSymbol(plan, fw - 0.07, b + 0.036, d / 2 - 0.036, p.bedding === true).paths;
    },
};

/* ---------- lamps ---------- */

type Light = ReturnType<NonNullable<ItemType['light']>>;
const WARM = '#ffe2b8';
const bulb = slot('bulb', 'Leuchtmittel', 'Bulb', plastic('#fff3dc'));
/** A cone shade on its socket, standing on y = 0 and opening upwards; whoever uses it turns it where it shall look. */
function cone(m: Model, id: string, len: number, wide: number): void {
    m.slot('body').cylinder([0, -0.012, 0], 0.016, 0.03, {seg: 14});
    m.slot(id, {doubleSided: true}).lathe([0, 0, 0], [[0.019, 0], [0.024, len * 0.12], [wide * 0.62, len * 0.62], [wide, len], [wide - 0.002, len], [wide * 0.62 - 0.002, len * 0.62], [0.022, len * 0.12], [0.017, 0]], {seg: 28, crease: 50});
    m.slot('bulb', {glow: true}).sphere([0, len * 0.42, 0], Math.min(0.028, wide * 0.5), {seg: 12});
}
/** Three shades in a circle do not lie round its middle: the stem stands this far in front of the middle of the piece. */
const STEM = 0.047;
/** The three arms of the floor lamp: the height of each on the stem (share), the way it looks (degrees round), and how far its shade is turned down. */
const ARMS: [number, number, number][] = [[0.9, 0, 62], [0.8, 120, 118], [0.69, 240, 118]];
function coneFloor({w, d, h}: ItemSize): {m: Model; lights: V3[]} {
    const m = new Model(), b = m.slot('body'), k = Math.min(w / 0.49, d / 0.44), zs = STEM * k, reach = 0.11 * k, len = 0.15 * k, wide = 0.055 * k, lights: V3[] = [];
    b.cylinder([0, 0, zs], 0.13 * k, 0.022, {seg: 36, edge: 0.006}).cylinder([0, 0.02, zs], 0.009, h - 0.034, {seg: 12}).sphere([0, h - 0.028, zs], 0.014, {seg: 12});
    ARMS.forEach(([up, round, down], i) => {
        const y = h * up - 0.07;
        m.group({at: [0, y, zs], turn: round}, () => {
            b.tube(spline<V3>([[0, -0.01, 0], [0, 0.03, -reach * 0.45], [0, 0.03, -reach * 0.8], [0, 0.012, -reach]], 4), 0.006, {sides: 8});
            m.group({at: [0, 0.012, -reach], tilt: down}, () => cone(m, `shade${i ? i + 1 : ''}`, len, wide));
        });
        const a = round * RAD, out = reach + Math.sin(down * RAD) * len * 0.6;
        lights.push([Math.sin(a) * out, y + 0.012 + Math.cos(down * RAD) * len * 0.6, zs - Math.cos(a) * out]);
    });
    return {m, lights};
}
const shadeSlots = (...colours: string[]): SlotSpec[] => colours.map((c, i) => slot(`shade${i ? i + 1 : ''}`, colours.length > 1 ? `Schirm ${i + 1}` : 'Schirm', colours.length > 1 ? `Shade ${i + 1}` : 'Shade', lacquer(c, 'satin')));
const coneFloorLamp: ItemType = {
    id: 'lamp-floor-cones', name: {de: 'Tütenlampe, dreiarmig', en: 'Three-arm floor lamp with cone shades'}, category: 'lighting', mount: 'floor', modern: true,
    keywords: ['lampe', 'stehlampe', 'stehleuchte', 'tütenlampe', 'tütenleuchte', 'dreiarmig', 'dreiflammig', 'fünfziger', '50er', 'wohnzimmer', 'leselampe', 'floor lamp', 'cone shade', 'three-arm', 'fifties', ...WORDS],
    size: {w: 0.49, d: 0.44, h: 1.6}, min: {h: 1.2}, max: {h: 1.9}, resize: {w: false, d: false},
    slots: [...shadeSlots('#b8452f', '#d9a932', '#2f5d62'), slot('body', 'Gestell', 'Body', BRASS), bulb],
    build: s => coneFloor(s).m.parts(),
    symbol({w, d}) {
        const k = Math.min(w / 0.49, d / 0.44), zs = STEM * k, plan = new Plan().body(ellipsePath(0, zs, 0.13 * k));
        for (const [x, , z] of coneFloor({w, d, h: 1.6}).lights) plan.line(linePath([0, zs], [x, z])).body(ellipsePath(x, z, 0.05 * k));
        return plan.paths;
    },
    light: s => coneFloor(s).lights.map((position): Light[number] => ({position, kind: 'point', power: 0.4, color: WARM})),
};
const coneTableLamp: ItemType = {
    id: 'lamp-table-cone', name: {de: 'Tischleuchte mit Tütenschirm', en: 'Table lamp with a cone shade'}, category: 'lighting', mount: 'floor', modern: true,
    keywords: ['lampe', 'tischlampe', 'tischleuchte', 'tütenlampe', 'nachttischlampe', 'schreibtischlampe', 'leselampe', 'schwanenhals', 'fünfziger', '50er', 'table lamp', 'desk lamp', 'bedside', 'cone shade', 'gooseneck', 'fifties', ...WORDS],
    size: {w: 0.16, d: 0.3, h: 0.38}, min: {w: 0.12, d: 0.22, h: 0.26}, max: {w: 0.26, d: 0.5, h: 0.6},
    slots: [...shadeSlots('#2f5d62'), slot('body', 'Gestell', 'Body', BRASS), bulb],
    build({w, d, h}) {
        const m = new Model(), r = w / 2, z0 = -d / 2 + r, len = Math.min(0.16, d * 0.5), wide = Math.min(0.062, r - 0.004), down = 125;
        const end: V3 = [0, h - 0.04, d / 2 - len * Math.sin(down * RAD) - wide * Math.cos((180 - down) * RAD)];
        m.slot('body').lathe([0, 0, z0], [[0, 0], [r, 0], [r, 0.008], [r * 0.5, 0.02], [0.012, 0.03], [0, 0.03]], {seg: 32, crease: 40})
            .tube(roundPath([[0, 0.025, z0], [0, h - 0.006, z0], end], Math.max(0.012, Math.min(0.05, (end[2] - z0) * 0.6)), 6), 0.006, {sides: 8});
        m.group({at: end, tilt: down, turn: 180}, () => cone(m, 'shade', len, wide));
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(ellipsePath(0, -d / 2 + w / 2, w / 2)).line(linePath([0, -d / 2 + w / 2], [0, d / 2 - 0.1])).body(ellipsePath(0, d / 2 - 0.07, Math.min(0.062, w / 2 - 0.004))).paths,
    light: ({d, h}) => [{position: [0, h - 0.1, d / 2 - 0.09], kind: 'spot', power: 0.5, color: WARM}],
};
const biconePendant: ItemType = {
    id: 'lamp-pendant-bicone', name: {de: 'Pendelleuchte, Doppelkegel aus Opalglas', en: 'Pendant light, double cone of opal glass'}, category: 'lighting', mount: 'ceiling', modern: true, hangs: true,
    keywords: ['lampe', 'hängelampe', 'pendelleuchte', 'pendellampe', 'opalglas', 'milchglas', 'doppelkegel', 'esstisch', 'flur', 'fünfziger', '50er', 'pendant', 'opal glass', 'double cone', 'fifties', ...WORDS],
    size: {w: 0.3, d: 0.3, h: 1}, min: {w: 0.16, d: 0.16, h: 0.4}, max: {w: 0.6, d: 0.6, h: 3},
    sizes: [0.24, 0.3, 0.4].map(q => ({label: `⌀ ${cm(q)}`, size: {w: q, d: q, h: 1}})),
    slots: [slot('shade', 'Glas', 'Glass', {material: 'glass-frosted', color: '#fff6e6'}), slot('body', 'Fassung', 'Fitting', wood('teak')), slot('cable', 'Kabel', 'Cable', plastic('#1f1f20', 'matt')), bulb],
    build({w, d, h}) {
        const m = new Model(), r = w / 2, k = d / w, sh = Math.min(w * 1.05, h - 0.16), neck = Math.min(0.03, r * 0.3), cap = Math.min(0.07, sh * 0.25);
        // the lower cone is the short one, the upper one runs up into a neck of wood
        m.slot('shade', {glow: true}).lathe([0, 0, 0], [[0, 0.004], [r * 0.2, 0], [r * 0.96, sh * 0.34], [r, sh * 0.38], [r * 0.96, sh * 0.42], [neck + 0.004, sh]], {seg: 36, squash: k, crease: 30});
        m.slot('body').lathe([0, sh - 0.006, 0], [[0, 0], [neck + 0.008, 0], [neck + 0.002, cap * 0.7], [0.008, cap], [0, cap]], {seg: 20, squash: k, crease: 40});
        m.slot('cable').cylinder([0, sh + cap - 0.01, 0], 0.003, h - sh - cap - 0.01, {seg: 6});
        m.slot('body').cylinder([0, h - 0.025, 0], Math.min(0.045, r), 0.025, {seg: 20, squash: k});
        return m.parts();
    },
    symbol({w, d}) {
        const c = Math.SQRT1_2, [rx, ry] = [w / 2, d / 2];
        return new Plan().dash(ellipsePath(0, 0, rx, ry)).line(linePath([-rx * c, -ry * c], [rx * c, ry * c]), linePath([rx * c, -ry * c], [-rx * c, ry * c])).paths;
    },
    light: ({w, h}) => [{position: [0, Math.min(w * 1.05, h - 0.16) * 0.4, 0], kind: 'point', power: 0.9, color: WARM}],
};

export const modern: ItemType[] = [
    cantileverChair, plywoodChair, swivelChair, tubeArmchair, loungeChair, footstool, sofa, daybed, sideboard, kidneyTable, wallSystem, platformBed, coneFloorLamp, coneTableLamp, biconePendant,
];

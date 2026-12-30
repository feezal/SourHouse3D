// Refuse: the bins, containers, boxes and bags people put out, in the sizes usual in Germany, in Europe and in the USA. The measures are
// those of the general standards (EN 840 for the European ones); no maker's forms, no signs, no texts of towns.
import type {Finish} from '../../model/types.ts';
import {MeshBuilder, type MeshData} from '../../geom/mesh.ts';
import {Model, Plan, ellipsePath, linePath, metal, plastic, rectOutline, rectPath, spline, surface} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Motion} from '../../build/types.ts';
import type {ItemSize, ItemType, ParamSpec, PlanPath, SlotSpec, Waste, WasteKind} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][], def = options[0]![0]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: def, options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const SHARP = {r: 0};
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const mm = (w: number, d: number, h: number): ItemSize => ({w: w / 1000, d: d / 1000, h: h / 1000});
const DARK = '#3f4244', BLUE = '#1f5a9e', BROWN = '#6b4a2f', GREEN = '#2f6b3f', YELLOW = '#e2c21c';
/** moulded polyethylene: dull, with soft highlights */
const matt = (c: string): Finish => plastic(c, 'satin');
const INSIDE: Finish = {material: 'paint', color: '#17181a'};
const OPEN = flag('open', 'Deckel offen', 'Lid open', false);
/** A lid that turns up about its hinge at the back: modelled closed, so whoever animates the house can open it. */
const hinged = (p: Params, pivot: V3, degrees: number): {motion: Motion; pivot: V3; state: number} => ({motion: {type: 'tilt', turn: (-degrees * Math.PI) / 180}, pivot, state: p.open ? 1 : 0});
/** How much a bin of this size holds when one of `size` holds `litres`. */
const holds = (litres: number, of: ItemSize, s: ItemSize): number => Math.round((litres * s.w * s.d * s.h) / (of.w * of.d * of.h));
const KINDS: Record<string, WasteKind> = {residual: 'residual', paper: 'paper', bio: 'organic', packaging: 'packaging', glass: 'glass', other: 'other', trash: 'residual', recycling: 'packaging', yard: 'organic'};
const kindOf = (p: Params, usual: WasteKind = 'residual'): WasteKind => KINDS[String(p.waste ?? '').split('-')[0]!] ?? usual;
/** the body from the ground to the lid's hinge line, and the lid's middle */
const filled = (kind: WasteKind, litres: number, {w, d, h}: ItemSize, low: number, lid: number): Waste => ({kind, litres, body: {at: [0, low, 0], size: [w, h - lid - low, d]}, top: [0, h, 0]});

/** What goes in says the colours, of body and lid apart because every region has its own; a finish chosen by hand still wins. */
const WASTE: Record<string, {de: string; en: string; body?: string; lid?: string}> = {
    residual: {de: 'Restmüll', en: 'Residual waste'},
    paper: {de: 'Papier (blau)', en: 'Paper (blue)', body: BLUE, lid: BLUE},
    'paper-lid': {de: 'Papier (blauer Deckel)', en: 'Paper (blue lid)', lid: BLUE},
    'paper-green': {de: 'Papier (grün, blauer Deckel)', en: 'Paper (green, blue lid)', body: GREEN, lid: BLUE},
    bio: {de: 'Bio (braun)', en: 'Organic (brown)', body: BROWN, lid: BROWN},
    'bio-green': {de: 'Bio (grün)', en: 'Organic (green)', body: GREEN, lid: GREEN},
    'bio-lid': {de: 'Bio (brauner Deckel)', en: 'Organic (brown lid)', lid: BROWN},
    packaging: {de: 'Wertstoff (gelb)', en: 'Packaging (yellow)', body: YELLOW, lid: YELLOW},
    'packaging-lid': {de: 'Wertstoff (gelber Deckel)', en: 'Packaging (yellow lid)', lid: YELLOW},
    glass: {de: 'Glas (grün)', en: 'Glass (green)', body: GREEN, lid: '#d9dbd6'},
    other: {de: 'Sonstiges', en: 'Other'},
};
const waste = (ids = Object.keys(WASTE)): ParamSpec => choice('waste', 'Inhalt', 'Contents', ids.map(id => [id, WASTE[id]!.de, WASTE[id]!.en]));
const wears = (p: Params): Record<string, Finish> => {
    const w = WASTE[String(p.waste)];
    return {...(w?.body ? {body: matt(w.body)} : {}), ...(w?.lid ? {lid: matt(w.lid)} : {})};
};
/** A parameter that names a size: choosing another one gives the piece its measures. */
const sized = (id: string, de: string, en: string, unit: string, table: Record<string, ItemSize>, def: string): Pick<ItemType, 'size' | 'resized'> & {param: ParamSpec; table: Record<string, ItemSize>} => ({
    table, size: table[def]!, param: choice(id, de, en, Object.keys(table).map(k => [k, `${k} ${unit}`, `${k} ${unit}`]), def),
    resized: (s, from, to) => (from[id] === to[id] ? s : table[String(to[id])] ?? s),
});

// ---- how they are made ----

type Ring = {y: number; w: number; d: number; z?: number; r: number};
/** A skin from ring to ring, each a rounded rectangle with its middle at z: the tapered bodies of blow- and injection-moulded bins. Open above; `closed` gives it a bottom. */
function loft(rings: readonly Ring[], closed = true, seg = 4, inward = false): MeshData {
    const lines = rings.map(k => rectOutline(k.w, k.d, Math.max(0.004, Math.min(k.r, k.w / 2 - 0.002, k.d / 2 - 0.002)), seg)), n = lines[0]!.length, last = rings.length - 1;
    const b = new MeshBuilder();
    b.append(surface(n, last, (u, v) => { const j = Math.round(v * last), i = Math.round(u * n), q = lines[j]![(inward ? i : n - i) % n]!; return [q[0], rings[j]!.y, q[1] + (rings[j]!.z ?? 0)]; }));
    if (closed) b.polygon(lines[0]!.map((q): V3 => [q[0], rings[0]!.y, q[1] + (rings[0]!.z ?? 0)]), {normal: [0, inward ? 1 : -1, 0]});
    return b.build();
}
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const AXLE: Finish = {material: 'metal', color: '#8b9093'}, HUB: Finish = plastic('#4b4e50', 'matt');
/** A wheel on an axle along x: a rubber tyre, a plastic disc with spokes, its cap. `x`: its inner face, `out`: the side it looks to. */
function wheel(m: Model, x: number, y: number, z: number, r: number, out: number, wide = 0.045): void {
    const from = out > 0 ? x : x - wide, face = out > 0 ? x + wide : x - wide;
    m.slot('rubber').lathe([from, y, z], [[r * 0.7, 0], [r * 0.95, 0], [r, wide * 0.16], [r, wide * 0.84], [r * 0.95, wide], [r * 0.7, wide]], {roll: 90, seg: 20, crease: 40});
    m.slot('hub', {finish: HUB}).cylinder([from + wide * 0.12, y, z], r * 0.72, wide * 0.76, {roll: 90, seg: 16}).cylinder([out > 0 ? face - 0.004 : face - 0.004, y, z], r * 0.2, 0.008, {roll: 90, seg: 10});
    for (const i of range(5)) m.group({at: [face - out * 0.0045, y, z], tilt: i * 72}, () => m.slot('hub', {finish: HUB}).box([0, r * 0.16, 0], [0.007, r * 0.52, r * 0.2], SHARP));
}

// ---- on two wheels ----

/**
 * The bin of EN 840: a tapered body with a collar round its top that the truck's comb takes at the front, a recess for the axle at the back,
 * a bar to pull it by, and a lid with a skirt that lies over the collar. What is narrow is also steeper: the sizes are not one body scaled.
 * `us`: the roll-out cart, more slanted, with a steel bar at its front for the truck's arm, larger wheels and a higher lid.
 */
function wheeled({w, d, h}: ItemSize, p: Params, us = false): Model {
    const m = new Model(), b = m.slot('body'), back = -d / 2, t = clamp((w - 0.445) / 0.175), R = us ? Math.min(0.15, h * 0.125) : w > 0.6 ? 0.125 : 0.1;
    const lidT = us ? 0.075 : 0.05, rim = h - lidT, low = 0.05, wT = w - 0.06, wB = Math.min(wT * (0.86 - 0.06 * t), w - 0.18);
    const zb1 = back + 0.085, zf1 = d / 2 - 0.035, zb0 = zb1 + 0.02, zf0 = zf1 - (us ? d * 0.24 : 0.07 + 0.08 * t), rec = Math.min(0.07, d * 0.1);
    const s = (y: number): number => clamp((y - low) / (rim - low)), front = (y: number): number => lerp(zf0, zf1, s(y)), rear = (y: number): number => lerp(zb0, zb1, s(y)) + (y < 2 * R + 0.05 ? rec : 0), wide = (y: number): number => lerp(wB, wT, s(y));
    const ring = (y: number, grow = 0, r = 0.045): Ring => ({y, w: wide(y) + grow, d: front(y) - rear(y) + grow, z: (front(y) + rear(y)) / 2, r});
    b.add(loft([{...ring(low, -0.04, 0.03), y: 0.02}, ring(low), ring(2 * R + 0.04), ring(2 * R + 0.06), ring(lerp(low, rim, 0.6)), ring(rim - 0.045), ring(rim)], true, 5));
    // the collar, and at the front the lip with its ribs that the comb of the truck goes under
    const zc = (zf1 + 0.023 + zb1 - 0.01) / 2, dc = zf1 + 0.023 - zb1 + 0.01;
    b.extrude([0, rim - 0.055, zc], rectOutline(wT + 0.05, dc, 0.055), 0.055, {r: 0.012, holes: [rectOutline(wT - 0.025, dc - 0.07, 0.035)]});
    b.box([0, rim - 0.1, zf1 + 0.012], [wT * 0.84, 0.065, 0.011], {r: 0.004, seg: 1});
    for (const i of range(7)) b.box([(i - 3) * wT * 0.125, rim - 0.095, zf1 - 0.004], [0.007, 0.06, 0.03], SHARP);
    for (const a of [-1, 1]) for (const i of range(3)) b.box([a * (wT / 2 + 0.006), rim - 0.07, lerp(zb1, zf1, 0.25 + i * 0.25)], [0.022, 0.04, 0.007], SHARP);
    // a blank field for a label, the nest for a chip under the lip, and two shallow folds down the front
    const lean = (Math.atan2(zf1 - zf0, rim - low) * 180) / Math.PI, yl = lerp(low, rim, 0.58);
    b.box([0, yl, front(yl) - 0.002], [wT * 0.46, Math.min(0.16, h * 0.15), 0.007], {tilt: -lean, r: 0.004, seg: 1});
    b.cylinder([0, rim - 0.125, front(rim - 0.125) - 0.006], 0.017, 0.012, {tilt: -90 - lean, seg: 12});
    for (const a of [-1, 1]) b.bar([[a * wide(low + 0.03) * 0.37, low + 0.03, front(low + 0.03) - 0.004], [a * wide(rim - 0.11) * 0.37, rim - 0.11, front(rim - 0.11) - 0.004]], 0.035, 0.012, {up: [0, 0, 1]});
    // the bar at the back stands off the body on a bracket at each end; the lid's straps hold on to it
    const hy = rim + 0.008, hz = back + 0.02, hx = wT * 0.47;
    b.cylinder([-hx, hy, hz], us ? 0.02 : 0.016, 2 * hx, {roll: 90, seg: 12});
    for (const a of [-1, 1]) b.box([a * (hx - 0.012), rim - 0.055, back + 0.05], [0.028, 0.075, 0.095], {r: 0.006, seg: 1});
    const zw = back + R + 0.012;
    m.slot('axle', {finish: AXLE}).cylinder([-w / 2 + 0.03, R, zw], 0.011, w - 0.06, {roll: 90, seg: 8});
    // the housing the axle runs through, moulded on below the recess
    b.box([0, R - 0.04, (zw - 0.035 + rear(low) + 0.03) / 2], [wB + 0.01, 0.085, rear(low) + 0.03 - zw + 0.035], {r: 0.015, seg: 2});
    for (const a of [-1, 1]) {
        wheel(m, a * (w / 2 - 0.052), R, zw, R, a);
        // what keeps the wheel off the body
        b.box([a * (wB / 2 + 0.004), R - 0.03, zw], [0.03, 0.06, 0.06], {r: 0.006, seg: 1});
    }
    if (us) {
        const yb = h * 0.52, zb = front(yb);
        m.slot('steel').cylinder([-wide(yb) * 0.3, yb, zb + 0.02], 0.011, wide(yb) * 0.6, {roll: 90, seg: 10});
        for (const a of [-1, 1]) b.box([a * wide(yb) * 0.32, yb - 0.035, zb + 0.004], [0.035, 0.07, 0.045], {r: 0.006, seg: 1});
    }
    // the lid: a thin plate with a skirt over the collar, a raised field that is higher in its middle, grips at the front
    const lid = m.slot('lid', hinged(p, [0, hy, hz], 88)), zl = (d / 2 + back + 0.06) / 2, dl = d / 2 - back - 0.06, step = (lidT - 0.018) / 2;
    lid.extrude([0, rim - 0.02, zl], rectOutline(w, dl, 0.06), 0.024, {r: 0.006, holes: [rectOutline(w - 0.02, dl - 0.02, 0.05)]});
    lid.slab([0, rim + 0.004, zl], [w, 0.014, dl], {corner: 0.06, r: 0.005});
    lid.slab([0, rim + 0.016, zl + 0.008], [w - 0.1, step + 0.002, dl - 0.12], {corner: 0.065, r: Math.min(0.012, step * 0.8)});
    lid.slab([0, rim + 0.016 + step, zl + 0.012], [w - 0.21, step + 0.002, dl - 0.26], {corner: 0.07, r: Math.min(0.012, step * 0.8)});
    for (const a of [-1, 1]) {
        lid.box([a * w * 0.28, rim - 0.02, d / 2 - 0.02], [0.1, 0.03, 0.04], {r: 0.012, seg: 2});
        lid.box([a * wT * 0.21, rim - 0.012, back + 0.045], [0.05, 0.036, 0.085], {r: 0.008, seg: 1});
    }
    if (p.open) m.slot('inside', {finish: INSIDE}).box([0, rim - 0.003, zc], [wT - 0.03, 0.004, dc - 0.08], SHARP);
    return m;
}

// ---- on four wheels ----

function container({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), st = m.slot('steel'), round = p.lid === 'round', lidH = round ? Math.min(0.24, h * 0.16) : 0.075, rim = h - lidH, low = 0.24, CR = 0.1;
    const wT = w - 0.1, dT = d - 0.05, wB = w - 0.27, dB = d - 0.2, s = (y: number): number => clamp((y - low) / (rim - low)), ww = (y: number): number => lerp(wB, wT, s(y)), dd = (y: number): number => lerp(dB, dT, s(y));
    const ring = (y: number, grow = 0, r = 0.07): Ring => ({y, w: ww(y) + grow, d: dd(y) + grow, r});
    b.add(loft([{...ring(low, -0.06, 0.05), y: low - 0.025}, ring(low), ring(lerp(low, rim, 0.5)), ring(rim - 0.06), ring(rim)], true, 5));
    b.extrude([0, rim - 0.045, 0], rectOutline(wT + 0.045, dT + 0.045, 0.08), 0.045, {r: 0.01, holes: [rectOutline(wT - 0.03, dT - 0.03, 0.06)]});
    for (const a of [-1, 1]) for (const i of range(9)) b.box([(i - 4) * wT * 0.105, rim - 0.115, a * (dT / 2 + 0.002)], [0.012, 0.075, 0.036], SHARP);
    // ribs that stiffen the walls, moulded on
    const y0 = low + 0.04, y1 = rim - 0.07;
    for (const a of [-1, 1]) {
        for (const k of [-0.34, -0.12, 0.12, 0.34]) b.bar([[k * ww(y0), y0, a * (dd(y0) / 2 - 0.004)], [k * ww(y1), y1, a * (dd(y1) / 2 - 0.004)]], 0.06, 0.022, {up: [0, 0, a]});
        for (const k of [-0.22, 0.22]) b.bar([[a * (ww(y0) / 2 - 0.004), y0, k * dd(y0)], [a * (ww(y1) / 2 - 0.004), y1, k * dd(y1)]], 0.022, 0.06, {up: [0, 0, 1]});
        // the pin the truck lifts it by, on its plate; a bow to pull it by at each end of the front
        b.box([a * (wT / 2 - 0.004), rim - 0.33, 0.03], [0.03, 0.2, 0.22], {r: 0.008, seg: 1});
        st.cylinder([a * (w / 2 - 0.06), rim - 0.23, 0.03], 0.02, 0.06, {roll: 90 * a, seg: 12}).cylinder([a * (w / 2 - 0.012), rim - 0.23, 0.03], 0.03, 0.012, {roll: 90 * a, seg: 12});
        st.handle([a * (wT / 2 - 0.2), rim - 0.17, dT / 2 - 0.012], 'bar', 0.2, {out: 0.045, r: 0.008});
    }
    m.slot('plug', {finish: HUB}).cylinder([wB * 0.3, low + 0.03, dB / 2 - 0.008], 0.022, 0.02, {tilt: -90, seg: 10});
    // castors: a plate under the body, a fork, the wheel; the two at the front have a brake to step on
    for (const a of [-1, 1]) for (const z of [-1, 1]) {
        const x = a * (wB / 2 - 0.05), zz = z * (dB / 2 - 0.05);
        st.box([x, low - 0.034, zz], [0.11, 0.012, 0.1], SHARP).cylinder([x, low - 0.06, zz], 0.03, 0.028, {seg: 10});
        for (const q of [-1, 1]) st.box([x + q * 0.031, CR - 0.025, zz + 0.012], [0.005, low - CR - 0.03, 0.07], SHARP);
        wheel(m, x - 0.0225, CR, zz + 0.02, CR, 1);
        if (z > 0) st.box([x, CR + 0.085, zz + 0.075], [0.05, 0.01, 0.06], {tilt: -20, r: 0});
    }
    const lid = m.slot('lid', hinged(p, [0, rim, -d / 2 + 0.03], 80)), xs = [-0.36, -0.12, 0.12, 0.36].map(k => k * w);
    if (round) {
        const lh = lidH - 0.014, arc = (grow: number): P2[] => range(15).map((i): P2 => [(d / 2 - 0.004 + grow) * Math.cos((i / 14) * Math.PI), (lh + grow) * Math.sin((i / 14) * Math.PI)]);
        lid.extrude([0, rim, 0], arc(0), w - 0.06, {axis: 'x', r: 0.008, crease: 50});
        for (const x of xs) lid.extrude([x, rim, 0], arc(0.004), 0.07, {axis: 'x', crease: 50});
        lid.box([0, rim + 0.01, d / 2 - 0.012], [w * 0.3, 0.03, 0.03], {r: 0.008, seg: 1});
    } else {
        lid.extrude([0, rim - 0.02, 0], rectOutline(w - 0.03, d, 0.09), 0.026, {r: 0.006, holes: [rectOutline(w - 0.06, d - 0.03, 0.075)]});
        lid.slab([0, rim + 0.004, 0], [w - 0.03, 0.022, d], {corner: 0.09, r: 0.006});
        for (const x of xs) lid.box([x, rim + 0.022, 0], [0.1, lidH - 0.022, d - 0.2], {r: 0.012, seg: 2});
        lid.box([0, rim - 0.014, d / 2 - 0.014], [w * 0.3, 0.022, 0.028], {r: 0.006, seg: 1});
    }
    if (p.open) m.slot('inside', {finish: INSIDE}).box([0, rim - 0.003, 0], [wT - 0.04, 0.004, dT - 0.04], SHARP);
    return m;
}

// ---- bags, boxes, cans ----

const grid = (n: number): {cols: number; rows: number} => { const cols = Math.ceil(Math.sqrt(n)); return {cols, rows: Math.ceil(n / cols)}; };
/**
 * Tied sacks side by side: heavy below, gathered into folds towards the knot, a tuft above it. Each one hangs and leans its own way; the first
 * one is the tallest and stands straight, so one alone fills its size.
 */
function sacks({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), n = Number(p.count), {cols, rows} = grid(n), cw = w / cols, cd = d / rows, TAU = 2 * Math.PI;
    const girth = (y: number): number => (y < 0.04 ? (0.78 * y) / 0.04 : y < 0.14 ? lerp(0.78, 1, (y - 0.04) / 0.1) : y < 0.34 ? 1 : y < 0.8 ? 1 - 0.8 * ((y - 0.34) / 0.46) ** 1.5 : y < 0.87 ? lerp(0.2, 0.11, (y - 0.8) / 0.07) : lerp(0.11, 0.34, ((y - 0.87) / 0.13) ** 0.7));
    for (const i of range(n)) {
        const k = i === 0 ? 1 : 0.8 + ((i * 7) % 5) * 0.04, t = h * k, folds = 5 + ((i * 3) % 4), turn = i * 1.9, lean = i === 0 ? 0 : (((i * 5) % 7) - 3) * 0.05, x = -w / 2 + cw * ((i % cols) + 0.5), z = -d / 2 + cd * (Math.floor(i / cols) + 0.5);
        // as it falls, in a cell from -1 to 1: measured first, so that it fills its place whatever its folds are
        const at = (u: number, v: number): V3 => {
            const a = -u * TAU, deep = v < 0.3 ? 0.03 : v < 0.8 ? lerp(0.03, 0.3, ((v - 0.3) / 0.5) ** 1.4) : 0.34, wave = Math.sin(folds * a + turn + v * 2.4) * 0.6 + Math.sin((folds + 3) * a - turn * 1.7) * 0.4;
            const r = girth(v) * (1 + deep * wave), sag = v < 0.34 ? 1 : 1 - 0.08 * Math.max(0, Math.sin(a + turn)) * ((v - 0.34) / 0.66);
            return [lean * Math.max(0, v - 0.34) + Math.cos(a) * r, Math.max(0, (v - 0.04) / 0.96) * sag, Math.sin(a) * r];
        };
        const NU = 28, NV = 18, all = range(NU).flatMap(a => range(NV + 1).map(c => at(a / NU, c / NV))), lo = [0, 2].map(c => Math.min(...all.map(q => q[c]!))), hi = [0, 2].map(c => Math.max(...all.map(q => q[c]!))), tall = Math.max(...all.map(q => q[1]));
        m.slot('body').surface(NU, NV, (u, v) => { const q = at(u, v); return [x + (((q[0] - lo[0]!) / (hi[0]! - lo[0]!)) - 0.5) * cw, (q[1] / tall) * t, z + (((q[2] - lo[1]!) / (hi[1]! - lo[1]!)) - 0.5) * cd]; });
    }
    return m;
}
/** The bottle bank: a round body of two shells on a foot, throw-in holes behind rubber, an eye for the crane and the rod that opens its floor. */
function igloo({w, d, h}: ItemSize): Model {
    const m = new Model(), r = w / 2, top = h - 0.1, sq = d / w;
    const shape = spline<P2>([[r * 0.74, 0.1], [r * 0.9, top * 0.2], [r * 0.99, top * 0.38], [r, top * 0.5], [r * 0.97, top * 0.66], [r * 0.84, top * 0.82], [r * 0.6, top * 0.93], [r * 0.3, top * 0.985], [0.001, top]], 4);
    m.slot('body').lathe([0, 0, 0], [[r * 0.7, 0], [r * 0.74, 0.02], ...shape], {seg: 40, squash: sq, crease: 80});
    // the seam of the two shells, and the ring it stands on
    m.slot('body').lathe([0, top * 0.5 - 0.012, 0], [[r - 0.004, 0], [r + 0.008, 0.004], [r + 0.008, 0.02], [r - 0.004, 0.024]], {seg: 40, squash: sq});
    m.slot('steel').lathe([0, 0, 0], [[r * 0.71, 0], [r * 0.71, 0.03], [r * 0.66, 0.03], [r * 0.66, 0]], {seg: 28, squash: sq});
    for (const a of [-1, 1]) for (const x of [-1, 1]) {
        // on the round wall: turned to where the wall looks there
        const ang = x * 0.42, at: V3 = [Math.sin(ang) * r * 0.985, top * 0.64, a * Math.cos(ang) * r * 0.985 * sq], turn = (a > 0 ? -ang : Math.PI + ang) * (180 / Math.PI);
        m.group({at, turn}, () => {
            m.slot('trim').lathe([0, 0, -0.02], [[0.075, 0], [0.13, 0], [0.135, 0.028], [0.1, 0.04], [0.075, 0.03]], {tilt: -90, seg: 20});
            m.slot('hole', {finish: INSIDE}).cylinder([0, 0, 0.006], 0.078, 0.004, {tilt: -90, seg: 16});
            for (const i of range(4)) m.group({at: [0, 0, 0.0115], roll: i * 45}, () => m.slot('trim').box([0, -0.075, 0], [0.006, 0.15, 0.003], SHARP));
        });
    }
    const st = m.slot('steel');
    st.cylinder([0, top - 0.015, 0], 0.07, 0.03, {seg: 14}).cylinder([0, top, 0], 0.014, 0.06, {seg: 8});
    st.tube(range(12).map((i): V3 => [Math.cos((i / 12) * 2 * Math.PI) * 0.04, h - 0.052, Math.sin((i / 12) * 2 * Math.PI) * 0.04]), 0.011, {closed: true, sides: 6});
    st.tube([[0.1, top - 0.02, 0], [0.1, h - 0.04, 0], [0.16, h - 0.014, 0], [0.22, h - 0.04, 0]], 0.009, {sides: 6});
    return m;
}
/** The large container of streets in the south and the west of Europe: emptied from the side, opened with a bar for the foot. */
function street({w, d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), st = m.slot('steel'), lh = h * 0.27, hb = h - lh, wT = w - 0.1, dT = d - 0.04, wB = w - 0.22, dB = d - 0.18, low = 0.11;
    const s = (y: number): number => clamp((y - low) / (hb - low)), ww = (y: number): number => lerp(wB, wT, s(y)), dd = (y: number): number => lerp(dB, dT, s(y));
    b.add(loft([{y: low - 0.02, w: wB - 0.05, d: dB - 0.05, r: 0.05}, {y: low, w: wB, d: dB, r: 0.07}, {y: hb - 0.05, w: ww(hb - 0.05), d: dd(hb - 0.05), r: 0.08}, {y: hb, w: wT, d: dT, r: 0.08}], true, 5));
    b.extrude([0, hb - 0.05, 0], rectOutline(wT + 0.04, dT + 0.04, 0.09), 0.05, {r: 0.01, holes: [rectOutline(wT - 0.04, dT - 0.04, 0.07)]});
    const y0 = low + 0.05, y1 = hb - 0.08;
    for (const a of [-1, 1]) {
        for (const k of [-0.36, -0.18, 0, 0.18, 0.36]) b.bar([[k * ww(y0), y0, a * (dd(y0) / 2 - 0.004)], [k * ww(y1), y1, a * (dd(y1) / 2 - 0.004)]], 0.07, 0.024, {up: [0, 0, a]});
        // feet, the pin for the truck's arm on its plate, and the lever of the bar one steps on
        st.box([a * (wB / 2 - 0.2), 0, 0], [0.1, low - 0.02, dB - 0.1], SHARP);
        b.box([a * (wT / 2 - 0.005), hb - 0.42, 0], [0.035, 0.28, 0.3], {r: 0.01, seg: 1});
        st.cylinder([a * (w / 2 - 0.07), hb - 0.28, 0], 0.035, 0.07, {roll: 90 * a, seg: 12});
        st.bar([[a * wB * 0.33, 0.16, dB / 2 - 0.02], [a * wB * 0.33, 0.13, d / 2 - 0.02]], 0.012, 0.03);
    }
    st.cylinder([-wB * 0.33, 0.13, d / 2 - 0.018], 0.016, wB * 0.66, {roll: 90, seg: 10});
    const lid = m.slot('lid'), arc = (grow: number): P2[] => range(15).map((i): P2 => [(d / 2 - 0.003 + grow) * Math.cos((i / 14) * Math.PI), (lh - 0.006 + grow) * Math.sin((i / 14) * Math.PI) ** 0.8]);
    lid.extrude([0, hb, 0], arc(0), w - 0.04, {axis: 'x', r: 0.01, crease: 50});
    for (const k of [-0.33, 0, 0.33]) lid.extrude([k * w, hb, 0], arc(0.006), 0.09, {axis: 'x', crease: 50});
    st.handle([0, hb + 0.05, d / 2 - 0.075], 'bar', w * 0.4, {out: 0.05, r: 0.01});
    return m;
}
/** The small bin for the kitchen's scraps that is put at the kerb: a rim, a lid with a catch, a bail handle that locks it when it stands up. */
function caddy({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), hb = h - 0.045, back = -d / 2, zb = back + 0.03, zf = d / 2 - 0.012, zc = (zb + zf) / 2, dc = zf - zb;
    b.add(loft([{y: 0, w: w - 0.1, d: dc - 0.08, z: zc, r: 0.03}, {y: 0.012, w: w - 0.07, d: dc - 0.055, z: zc, r: 0.04}, {y: hb - 0.03, w: w - 0.035, d: dc - 0.02, z: zc, r: 0.045}, {y: hb, w: w - 0.03, d: dc - 0.015, z: zc, r: 0.045}], true, 5));
    b.extrude([0, hb - 0.022, zc], rectOutline(w - 0.006, dc + 0.008, 0.05), 0.022, {r: 0.005, holes: [rectOutline(w - 0.05, dc - 0.035, 0.04)]});
    for (const a of [-1, 1]) b.cylinder([a * (w / 2 - 0.012), hb - 0.06, zc], 0.014, 0.012, {roll: 90 * a, seg: 10});
    const lid = m.slot('lid', hinged(p, [0, hb, zb - 0.006], 95));
    lid.slab([0, hb, zc], [w, 0.012, dc + 0.02], {corner: 0.05, r: 0.004}).slab([0, hb + 0.011, zc + 0.004], [w - 0.07, 0.012, dc - 0.07], {corner: 0.045, r: 0.006});
    lid.box([0, hb - 0.012, d / 2 - 0.012], [w * 0.3, 0.026, 0.022], {r: 0.005, seg: 1}).cylinder([-w * 0.3, hb + 0.004, zb - 0.008], 0.009, w * 0.6, {roll: 90, seg: 8});
    if (p.open) m.slot('inside', {finish: INSIDE}).box([0, hb - 0.002, zc], [w - 0.07, 0.003, dc - 0.06], SHARP);
    else m.slot('handle').tube([[-w / 2 + 0.006, hb - 0.06, zc], [-w / 2 + 0.006, h - 0.02, zc + 0.01], [-w / 2 + 0.04, h - 0.008, zc + 0.012], [w / 2 - 0.04, h - 0.008, zc + 0.012], [w / 2 - 0.006, h - 0.02, zc + 0.01], [w / 2 - 0.006, hb - 0.06, zc]], 0.007, {sides: 8});
    return m;
}
/** An open box that tapers so that empty ones go into each other, with a rim to carry and to stack it by, ribs under it and a grip hole at each end. */
function box({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), t = 0.012, top = p.lid ? h - 0.022 : h, wB = w - 0.11, dB = d - 0.1, wT = w - 0.045, dT = d - 0.045;
    b.add(loft([{y: 0, w: wB - 0.02, d: dB - 0.02, r: 0.025}, {y: 0.01, w: wB, d: dB, r: 0.03}, {y: top - 0.03, w: wT, d: dT, r: 0.035}], true, 5));
    b.extrude([0, top - 0.036, 0], rectOutline(w, d, 0.04), 0.036, {r: 0.007, holes: [rectOutline(wT - 2 * t, dT - 2 * t, 0.03)]});
    b.add(loft([{y: 0.014, w: wB - 2 * t, d: dB - 2 * t, r: 0.022}, {y: top - 0.004, w: wT - 2 * t, d: dT - 2 * t, r: 0.03}], true, 5, true));
    for (const a of [-1, 1]) {
        m.slot('grip', {finish: INSIDE}).box([a * (wT / 2 - 0.004), top - 0.105, 0], [0.012, 0.035, d * 0.3], {r: 0.004, seg: 1});
        for (const k of [-0.32, -0.16, 0.16, 0.32]) b.box([k * w, top - 0.075, a * (dT / 2 + 0.002)], [0.008, 0.045, 0.02], SHARP);
        for (const k of [-0.3, 0.3]) b.box([a * (wT / 2 + 0.002), top - 0.075, k * d], [0.02, 0.045, 0.008], SHARP);
    }
    if (p.lid) m.slot('lid').slab([0, top - 0.004, 0], [w, 0.014, d], {corner: 0.04, r: 0.005}).slab([0, top + 0.008, 0], [w - 0.09, 0.014, d - 0.09], {corner: 0.035, r: 0.006});
    return m;
}
/** The round can of sheet steel: flutes down its wall, a rolled bead above and below them, a drop handle at each side, a loose lid with pressed rings. */
function can({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), R = w / 2 - 0.02, sq = (d / 2 - 0.02) / R, hb = p.lid ? h - 0.1 : h, low = R * 0.87, TAU = 2 * Math.PI, flutes = 28;
    const rad = (v: number): number => lerp(low, R, v), y0 = hb * 0.1, y1 = hb * 0.86;
    b.surface(flutes * 4, 10, (u, v) => {
        const a = -u * TAU, y = lerp(y0, y1, v), fade = Math.sin(Math.min(1, v * 6, (1 - v) * 6) * Math.PI * 0.5), r = rad(y / hb) - 0.006 * fade * (0.5 + 0.5 * Math.cos(flutes * a));
        return [Math.cos(a) * r, y, Math.sin(a) * r * sq];
    });
    b.lathe([0, 0, 0], [[0, 0.025], [low - 0.012, 0.025], [low - 0.012, 0], [low, 0], [rad(0.05) + 0.004, hb * 0.05], [rad(0.1), y0]], {seg: 36, squash: sq, crease: 50});
    b.lathe([0, 0, 0], [[rad(0.86), y1], [rad(0.9) + 0.005, hb * 0.9], [rad(0.94), hb * 0.94], [R, hb - 0.014], [R + 0.007, hb - 0.007], [R, hb], [R - 0.006, hb - 0.004], [rad(0.9) - 0.006, hb * 0.9], [low - 0.02, 0.03], [0, 0.03]], {seg: 36, squash: sq, crease: 50});
    for (const a of [-1, 1]) {
        b.box([a * (rad(0.78) - 0.002), hb * 0.75, 0], [0.012, 0.045, 0.1], {r: 0.003, seg: 1});
        b.tube([[a * rad(0.78), hb * 0.775, -0.04], [a * (rad(0.78) + 0.014), hb * 0.76, -0.045], [a * (rad(0.78) + 0.02), hb * 0.7, -0.04], [a * (rad(0.78) + 0.02), hb * 0.7, 0.04], [a * (rad(0.78) + 0.014), hb * 0.76, 0.045], [a * rad(0.78), hb * 0.775, 0.04]], 0.0045, {sides: 6});
    }
    if (p.lid) {
        const l = m.slot('lid');
        l.lathe([0, hb - 0.022, 0], [[R + 0.014, 0], [R + 0.016, 0.006], [R + 0.014, 0.034], [R * 0.86, 0.05], [R * 0.82, 0.062], [R * 0.6, 0.07], [R * 0.56, 0.082], [R * 0.2, 0.09], [0, 0.092], [0, 0.086], [R * 0.84, 0.044], [R + 0.008, 0.028], [R + 0.008, 0]], {seg: 36, squash: sq, crease: 40});
        l.tube([[-0.055, hb + 0.062, 0], [-0.05, h - 0.008, 0], [0.05, h - 0.008, 0], [0.055, hb + 0.062, 0]], 0.007, {sides: 6});
        for (const a of [-1, 1]) l.box([a * 0.055, hb + 0.064, 0], [0.03, 0.006, 0.03], SHARP);
    }
    return m;
}
/** The steel container a truck lifts over its cab by two sleeves at its sides: low in front, ribs of folded sheet, two plastic lids that fall to the front. */
function dumpster({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), bw = w - 0.26, front = h * 0.7, back = h - 0.05, z0 = -d / 2 + 0.03, z1 = d / 2 - 0.02, low = 0.1;
    b.extrude([0, 0, 0], [[z0, low], [z1 - 0.2, low], [z1, front * 0.8], [z1, front], [z0, back]], bw, {axis: 'x', r: 0.006});
    // folded ribs on every wall, a rim of angle iron round the top
    const top = (z: number): number => lerp(back, front, (z - z0) / (z1 - z0));
    for (const a of [-1, 1]) for (const k of [0.2, 0.5, 0.8]) { const z = lerp(z0, z1 - 0.2, k); b.box([a * (bw / 2 + 0.012), low + 0.05, z], [0.03, top(z) - low - 0.13, 0.07], {r: 0.004, seg: 1}); }
    for (const k of [-0.33, 0, 0.33]) b.box([k * bw, low + 0.05, z0 - 0.012], [0.08, back - low - 0.13, 0.03], {r: 0.004, seg: 1}).bar([[k * bw, low + 0.06, z1 - 0.185], [k * bw, front * 0.78, z1 + 0.008]], 0.08, 0.03, {up: [0, 0, 1]});
    for (const a of [-1, 1]) {
        b.bar([[a * (bw / 2 + 0.005), back - 0.03, z0], [a * (bw / 2 + 0.005), front - 0.03, z1]], 0.05, 0.06);
        // the sleeves for the forks, on gussets; skids below
        b.extrude([a * (w / 2 - 0.065), h * 0.4, 0], rectOutline(d * 0.72, 0.16, 0), 0.13, {axis: 'x', holes: [rectOutline(d * 0.72 - 0.024, 0.13, 0)]});
        m.slot('inside', {finish: INSIDE}).box([a * (w / 2 - 0.065), h * 0.4 - 0.055, 0], [0.1, 0.11, d * 0.72 - 0.01], SHARP);
        for (const k of [-0.25, 0.25]) b.box([a * (bw / 2 + 0.03), h * 0.4 - 0.2, k * d], [0.06, 0.13, 0.012], SHARP);
        b.box([a * (bw / 2 - 0.12), 0, -0.02], [0.1, low, d * 0.7], {r: 0.006, seg: 1});
        const lw = bw / 2 - 0.012, fall = Math.atan2(back - front, z1 - z0), l = Math.hypot(back - front, z1 - z0) + 0.05, at: V3 = [a * (bw / 4), back, z0];
        // each lid is thrown back by itself; the switch opens the right one
        m.group({at, tilt: (-fall * 180) / Math.PI - 90}, () => {
            const lid = m.slot('lid', hinged(a > 0 ? p : {}, at, 110));
            lid.box([0, -0.02, -0.02], [lw, l, 0.028], {r: 0.008, seg: 1});
            for (const k of [-0.3, 0, 0.3]) lid.box([k * lw, 0.04, -0.03], [0.07, l - 0.16, 0.022], {r: 0.008, seg: 1});
            lid.box([0, l - 0.09, -0.034], [lw * 0.4, 0.035, 0.03], {r: 0.006, seg: 1});
        });
    }
    m.slot('axle', {finish: AXLE}).cylinder([-bw / 2 - 0.01, back - 0.012, z0 - 0.004], 0.012, bw + 0.02, {roll: 90, seg: 8});
    b.box([0, front - 0.06, z1 + 0.002], [bw, 0.06, 0.016], SHARP);
    if (p.open) m.slot('inside', {finish: INSIDE}).box([bw / 4, front - 0.1, 0], [bw / 2 - 0.04, 0.004, d - 0.2], SHARP);
    return m;
}

// ---- the list ----

const piece = (t: Omit<ItemType, 'category' | 'mount' | 'build'> & {make(s: ItemSize, p: Params): Model}): ItemType => {
    const {make, ...rest} = t;
    return {category: 'outdoor', mount: 'floor', ...rest, build: (s, p) => make(s, p).parts()};
};
const lidded = ({w, d}: ItemSize): PlanPath[] => new Plan().body(rectPath(0, 0, w, d, 0.04)).line(linePath([-w / 2, -d / 2 + Math.min(0.1, d * 0.15)], [w / 2, -d / 2 + Math.min(0.1, d * 0.15)])).paths;
const BODY = (c = DARK): SlotSpec => slot('body', 'Tonne', 'Bin', matt(c)), LID = (c = DARK): SlotSpec => slot('lid', 'Deckel', 'Lid', matt(c)), WHEELS = slot('rubber', 'Räder', 'Wheels', matt('#222324')), STEEL = slot('steel', 'Beschläge', 'Fittings', metal('steel'));
/** tyre, disc and what joins two of them */
const ROLLING = ['rubber', 'hub', 'axle'];
const TWO = sized('litres', 'Größe', 'Size', 'l', {'60': mm(445, 520, 930), '80': mm(445, 520, 940), '120': mm(480, 550, 935), '240': mm(580, 730, 1070), '360': mm(620, 860, 1100)}, '240');
const FOUR = sized('litres', 'Größe', 'Size', 'l', {'660': mm(1370, 780, 1215), '770': mm(1370, 780, 1365), '1100': mm(1370, 1070, 1355)}, '1100');
const CART = sized('gallons', 'Größe', 'Size', 'gal', {'32': mm(500, 620, 970), '64': mm(630, 800, 1075), '96': mm(740, 900, 1115)}, '96');
const YARDS = sized('yards', 'Größe', 'Size', 'yd³', {'2': mm(1830, 890, 1070), '4': mm(1830, 1370, 1420), '6': mm(1830, 1680, 1780), '8': mm(1830, 2030, 2130)}, '4');

export const bins: ItemType[] = [
    piece({
        id: 'bin', name: {de: 'Mülltonne', en: 'Wheelie bin'}, snapBack: true, size: TWO.size, resized: TWO.resized, min: {w: 0.4, d: 0.45, h: 0.8}, max: {w: 1.3, d: 1, h: 1.4},
        keywords: ['müll', 'tonne', 'abfall', 'abfalltonne', 'restmüll', 'restmülltonne', 'papiertonne', 'blaue tonne', 'biotonne', 'braune tonne', 'gelbe tonne', 'wertstofftonne', 'müllgroßbehälter', '60 l', '80 l', '120 l', '240 l', '360 l', 'waste', 'trash', 'rubbish', 'garbage', 'recycling bin'],
        params: [TWO.param, waste(), OPEN], wears, slots: [BODY(), LID(), WHEELS], wheels: ROLLING, make: (s, p) => wheeled(s, p), symbol: lidded,
        waste: (s, p) => filled(kindOf(p), holds(Number(p.litres), TWO.table[String(p.litres)]!, s), s, 0.05, 0.09),
    }),
    piece({
        id: 'bin-container', name: {de: 'Müllcontainer', en: 'Four-wheeled bin'}, snapBack: true, size: FOUR.size, resized: FOUR.resized, min: {w: 1, d: 0.7, h: 1.05}, max: {w: 1.6, d: 1.3, h: 1.6},
        keywords: ['müll', 'container', 'abfall', 'rollcontainer', 'müllgroßbehälter', 'umleerbehälter', 'papiercontainer', 'restmüllcontainer', '660 l', '770 l', '1100 l', 'waste container', 'trash', 'communal bin'],
        params: [FOUR.param, choice('lid', 'Deckel', 'Lid', [['flat', 'Flach', 'Flat'], ['round', 'Rund', 'Round']]), waste(), OPEN], wears, slots: [BODY(), LID(), WHEELS, STEEL], wheels: ROLLING, make: container, symbol: lidded,
        waste: (s, p) => filled(kindOf(p), holds(Number(p.litres), FOUR.table[String(p.litres)]!, s), s, 0.2, p.lid === 'round' ? s.h * 0.19 : 0.09),
    }),
    piece({
        id: 'yellow-bag', name: {de: 'Gelber Sack', en: 'Yellow recycling bag'}, keywords: ['gelber sack', 'wertstoffsack', 'verpackung', 'müllsack', 'sack', 'müllbeutel', 'abfall', 'recycling bag', 'bin bag', 'trash bag', 'garbage bag'],
        size: mm(480, 450, 720), min: {w: 0.3, d: 0.3, h: 0.4}, max: {w: 2.4, d: 2, h: 1.1},
        params: [{id: 'count', label: {de: 'Anzahl', en: 'Number'}, type: 'number', default: 1, min: 1, max: 6, step: 1, unit: ''}],
        // more of them take more room, each stays as big as it was
        resized: (s, from, to) => { const a = grid(Number(from.count)), b = grid(Number(to.count)); return {w: Math.round((s.w / a.cols) * b.cols * 1e4) / 1e4, d: Math.round((s.d / a.rows) * b.rows * 1e4) / 1e4, h: s.h}; },
        slots: [slot('body', 'Sack', 'Bag', plastic('#e9d43c', 'high'))], make: sacks, waste: (s, p) => ({...filled('packaging', 90 * Number(p.count), s, 0, 0), bag: true}),
        symbol: ({w, d}, p) => { const {cols, rows} = grid(Number(p.count)); return new Plan().body(...range(Number(p.count)).map(i => ellipsePath(-w / 2 + (w / cols) * ((i % cols) + 0.5), -d / 2 + (d / rows) * (Math.floor(i / cols) + 0.5), w / cols / 2, d / rows / 2))).paths; },
    }),
    piece({
        id: 'glass-igloo', name: {de: 'Glascontainer (Iglu)', en: 'Bottle bank'}, keywords: ['glascontainer', 'altglas', 'altglascontainer', 'iglu', 'glas', 'wertstoffinsel', 'depotcontainer', 'bottle bank', 'glass recycling', 'igloo'],
        size: mm(1500, 1500, 1700), min: {w: 1.1, d: 1.1, h: 1.3}, max: {w: 2, d: 2, h: 2},
        params: [choice('glass', 'Für', 'For', [['green', 'Grünglas', 'Green glass'], ['brown', 'Braunglas', 'Brown glass'], ['white', 'Weißglas', 'Clear glass']])],
        wears: (p): Record<string, Finish> => (p.glass === 'brown' ? {body: matt(BROWN)} : p.glass === 'white' ? {body: matt('#e3e4e0')} : {}),
        slots: [slot('body', 'Behälter', 'Body', matt(GREEN)), slot('trim', 'Einwurf', 'Throw-in', matt('#26282a')), STEEL], make: igloo, waste: s => filled('glass', holds(2500, mm(1500, 1500, 1700), s), s, 0, 0.07),
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, 0.06)).paths,
    }),
    piece({
        id: 'bin-street', name: {de: 'Straßencontainer', en: 'Street container'}, snapBack: true, keywords: ['großcontainer', 'seitenlader', 'müllcontainer', 'sammelcontainer', 'wertstoffcontainer', 'container', 'müll', 'abfall', '2400 l', '3200 l', 'side loader', 'communal container', 'waste'],
        size: mm(1880, 1450, 1700), min: {w: 1.3, d: 1.1, h: 1.4}, max: {w: 2.4, d: 1.8, h: 2}, params: [waste(['residual', 'paper', 'paper-lid', 'bio', 'bio-lid', 'packaging', 'packaging-lid', 'glass'])], wears,
        slots: [slot('body', 'Behälter', 'Body', matt('#565b5e')), LID('#565b5e'), STEEL], make: street, symbol: lidded, waste: (s, p) => filled(kindOf(p), holds(3200, mm(1880, 1450, 1700), s), s, 0.1, s.h * 0.26),
    }),
    piece({
        id: 'food-caddy', name: {de: 'Bioeimer für die Abholung', en: 'Kerbside food caddy'}, snapBack: true, keywords: ['bioeimer', 'biomüll', 'vorsortierbehälter', 'küchenabfall', 'eimer', 'kompost', '23 l', 'food waste', 'caddy', 'kerbside', 'compost bin'],
        size: mm(320, 400, 405), min: {w: 0.2, d: 0.22, h: 0.22}, max: {w: 0.45, d: 0.5, h: 0.6}, params: [OPEN],
        slots: [slot('body', 'Eimer', 'Caddy', matt(BROWN)), LID(BROWN), slot('handle', 'Bügel', 'Handle', matt('#2a2b2d'))], make: caddy, symbol: lidded, waste: s => filled('organic', holds(23, mm(320, 400, 405), s), s, 0, 0.05),
    }),
    piece({
        id: 'recycling-box', name: {de: 'Wertstoffkiste', en: 'Recycling box'}, snapBack: true, keywords: ['wertstoffbox', 'sammelkiste', 'stapelkiste', 'altpapier', 'kiste', 'box', 'recycling', 'recycling bin', 'blue box', 'kerbside box', 'stackable', '55 l', '18 gal'],
        size: mm(590, 390, 340), sizes: [{label: '55 l', size: mm(590, 390, 340)}, {label: '18 gal', size: mm(660, 420, 330)}, {label: '14 gal', size: mm(540, 410, 330)}], min: {w: 0.3, d: 0.25, h: 0.2}, max: {w: 0.9, d: 0.7, h: 0.6},
        params: [flag('lid', 'Deckel', 'Lid', false)], slots: [slot('body', 'Kiste', 'Box', matt('#225ea6')), LID('#2a2b2d')], make: box, waste: s => filled('packaging', holds(55, mm(590, 390, 340), s), s, 0, 0),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.035)).line(rectPath(0, 0, w - 0.07, d - 0.07, 0.025)).paths,
    }),
    piece({
        id: 'bin-cart', name: {de: 'Rolltonne (USA)', en: 'Roll-out cart'}, snapBack: true, size: CART.size, resized: CART.resized, min: {w: 0.45, d: 0.55, h: 0.9}, max: {w: 0.8, d: 1, h: 1.3},
        keywords: ['mülltonne', 'amerikanische mülltonne', 'tonne', 'müll', 'usa', 'trash cart', 'garbage cart', 'trash can', 'garbage can', 'roll cart', 'toter', 'recycling cart', '32 gallon', '64 gallon', '96 gallon'],
        params: [CART.param, choice('waste', 'Inhalt', 'Contents', [['trash', 'Müll', 'Trash'], ['recycling', 'Recycling (blau)', 'Recycling (blue)'], ['yard', 'Gartenabfall (grün)', 'Yard waste (green)']]), OPEN],
        wears: (p): Record<string, Finish> => (p.waste === 'recycling' ? {body: matt(BLUE), lid: matt(BLUE)} : p.waste === 'yard' ? {body: matt(GREEN), lid: matt(GREEN)} : {}),
        slots: [BODY('#3a3d3c'), LID('#3a3d3c'), WHEELS, slot('steel', 'Bügel', 'Lift bar', metal('steel'))], wheels: ROLLING, make: (s, p) => wheeled(s, p, true), symbol: lidded,
        waste: (s, p) => filled(kindOf(p), holds(Math.round(Number(p.gallons) * 3.785), CART.table[String(p.gallons)]!, s), s, 0.05, 0.09),
    }),
    piece({
        id: 'trash-can', name: {de: 'Blechmülltonne', en: 'Metal trash can'}, keywords: ['mülleimer', 'mülltonne', 'blechtonne', 'zinktonne', 'aschentonne', 'verzinkt', 'tonne', 'usa', 'trash can', 'garbage can', 'dustbin', 'ash can', 'galvanized', '20 gallon', '31 gallon'],
        size: mm(520, 520, 690), sizes: [{label: '20 gal', size: mm(520, 520, 690)}, {label: '31 gal', size: mm(560, 560, 800)}], min: {w: 0.3, d: 0.3, h: 0.4}, max: {w: 0.8, d: 0.8, h: 1.1},
        params: [flag('lid', 'Deckel', 'Lid', true)], slots: [slot('body', 'Tonne', 'Can', {material: 'metal', color: '#a9b0b3'}), slot('lid', 'Deckel', 'Lid', {material: 'metal', color: '#a9b0b3'})], make: can, waste: (s, p) => filled('residual', holds(76, mm(520, 520, 690), s), s, 0, p.lid ? 0.1 : 0),
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.36, d * 0.36), linePath([-0.05, 0], [0.05, 0])).paths,
    }),
    piece({
        id: 'dumpster', name: {de: 'Absetzcontainer für Frontlader', en: 'Front-load dumpster'}, snapBack: true, size: YARDS.size, resized: YARDS.resized, min: {w: 1.2, d: 0.8, h: 0.9}, max: {w: 2.5, d: 2.2, h: 2.3},
        keywords: ['müllcontainer', 'gewerbecontainer', 'stahlcontainer', 'container', 'müll', 'usa', 'dumpster', 'front load', 'commercial waste', 'skip', '2 yard', '4 yard', '6 yard', '8 yard'],
        params: [YARDS.param, OPEN], slots: [slot('body', 'Behälter', 'Body', {material: 'metal-painted', color: '#2e5a3c'}), LID('#26282a')], make: dumpster, waste: (s, p) => filled('residual', holds(Math.round(Number(p.yards) * 764.6), YARDS.table[String(p.yards)]!, s), s, 0.08, s.h * 0.3),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w - 0.26, d), rectPath(-w / 2 + 0.065, 0, 0.13, d * 0.72), rectPath(w / 2 - 0.065, 0, 0.13, d * 0.72)).line(linePath([0, -d / 2], [0, d / 2])).paths,
    }),
];

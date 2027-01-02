// Pool and growing: filters, pumps, tanks for nutrient solution. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-pool` (catalog/groups.ts).
//
// Skimmer and inlet stand with their front at the water, let into the edge of the pool (catalog/at-water.ts puts them there). The lid of a
// tank hangs at its back edge, behind it a strip stays where the hoses go through. What grows stands higher than the size of its channel or
// table, as a lamp shines further than its foot.
import {PANEL, leaning} from '../../geom/on-roof.ts';
import type {V3} from '../../geom/mesh.ts';
import {Model, Plan, ellipsePath, linePath, metal, painted, plain, plastic, rectOutline, rectPath, roundPath, spline} from '../kit/index.ts';
import type {P2, SlotFlags} from '../kit/index.ts';
import {random} from '../kit/plants.ts';
import {alongX, alongZ, choice, flag, gauge, led, own, port, slot} from '../kit/services.ts';
import type {ItemSize, ItemType, ParamSpec, Params, TechPort, Text} from '../types.ts';
import {SIX, THREE, ZERO, digit} from './tech-irrigation.ts';

const TAU = Math.PI * 2, SHARP = {r: 0};
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const WHITE = plastic('#eef0ee'), BLACK = plastic('#2b2d2f', 'matt'), HOLE = plastic('#16181a', 'matt'), BLUE = plastic('#2f74a8');
const still = {resize: {w: false, d: false, h: false}};
const IN = (at: V3, de = 'Zulauf', en = 'Inlet') => port('in', 'garden', at, de, en);
const OUT = (at: V3, de = 'Ausgang', en = 'Outlet') => port('out', 'garden', at, de, en);
const litres = (v: number): Text => ({de: `${v.toLocaleString('de-DE')} l`, en: `${v.toLocaleString('en-GB')} l`});
const held = (v: number) => [{id: 'litres', label: {de: 'Inhalt', en: 'Capacity'}, value: litres(v)}];
const thing = (o: Omit<ItemType, 'category' | 'mount' | 'build'> & Partial<Pick<ItemType, 'mount'>> & {make(s: ItemSize, p: Params): Model}): ItemType => {
    const {make, ...rest} = o;
    return {category: 'outdoor', mount: 'floor', ...rest, ...(o.mount === 'wall' ? {snapBack: true} : {}), build: (s, p) => make(s, p).parts()};
};
/** A screwed ring that hands take hold of, upright; `at` is its middle at the lower end. */
function ribbed(m: Model, s: string, at: V3, r: number, h: number, n = 12): void {
    m.slot(s).extrude(at, range(n * 2).map((i): P2 => { const a = (i * Math.PI) / n, q = i % 2 ? r : r * 0.91; return [Math.cos(a) * q, Math.sin(a) * q]; }), h, {crease: 10});
}
/** The same round a pipe along x. */
const union = (m: Model, s: string, x: number, y: number, z: number, r: number, long: number): void => m.group({at: [x, y, z], roll: 90}, () => ribbed(m, s, [0, 0, 0], r, long));

// ---- at the edge of the pool ----

/** How far under the top of the skimmer the water stands: in the middle of its mouth. */
export const SKIMMER_WATER = 0.134;
/** How far what is seen of a skimmer stands out of the wall of the basin. */
export const SKIMMER_PROUD = 0.03;
/** How deep under the water the inlet sits. */
export const INLET_DEPTH = 0.3;
function skimmer({w, d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), dark = m.slot('dark'), my = h - SKIMMER_WATER, mw = 0.15, mh = 0.112, face = d / 2, zl = -0.02;
    // the lid in the paving over the basket: a collar, the lid in it, two holes to lift it
    b.lathe([0, h - 0.03, zl], [[0.082, 0], [w / 2, 0], [w / 2, 0.027], [w / 2 - 0.003, 0.03], [0.084, 0.03], [0.084, 0.022]], {seg: 40, crease: 30});
    const lid = m.slot('lid');
    lid.cylinder([0, h - 0.022, zl], 0.083, 0.0195, {seg: 40, edge: 0.0015});
    for (const r of [0.066, 0.046]) lid.lathe([0, h - 0.0026, zl], [[r - 0.003, 0], [r, 0], [r, 0.0016], [r - 0.003, 0.0016]], {seg: 40});
    for (const s of [-1, 1]) dark.cylinder([s * 0.027, h - 0.003, zl], 0.0085, 0.0008, {seg: 14, edge: 0});
    // the well under it
    b.lathe([0, 0, zl], [[0, 0], [0.06, 0], [0.066, 0.006], [0.07, 0.07], [0.08, 0.1], [0.085, h - 0.03], [0, h - 0.03]], {seg: 28, crease: 40});
    // the throat to the pool, open to the front, with a flap that swings in its mouth
    const t = 0.006, ring = (ow: number, oh: number, r: number): P2[] => rectOutline(ow, oh, r, 3);
    b.extrude([0, my, 0.07], ring(mw + 2 * t, mh + 2 * t, 0.014), face - 0.07 + 0.066, {axis: 'z', holes: [ring(mw, mh, 0.01)]});
    // in front of the basin's wall, or one would see its tiles in the mouth
    dark.extrude([0, my, face - SKIMMER_PROUD + 0.004], ring(mw + 0.004, mh + 0.004, 0.012), 0.004, {axis: 'z'});
    b.extrude([0, my - 0.006, face - 0.005], ring(w, mh + 0.058, 0.016), 0.01, {axis: 'z', r: 0.003, holes: [ring(mw, mh, 0.01).map(([x, y]): P2 => [x, y + 0.006])]});
    for (const x of [-1, 1]) for (const y of [-1, 1]) m.slot('steel').cylinder([x * (w / 2 - 0.011), my - 0.006 + y * (mh / 2 + 0.018), face - 0.001], 0.0042, 0.0018, {tilt: -90, seg: 10, edge: 0.0005});
    const flap = m.slot('flap');
    flap.box([0, my - mh / 2 + 0.006, face - 0.014], [mw - 0.008, 0.066, 0.004], {r: 0.0015, tilt: 6});
    alongX(m, 'flap', -mw / 2 - 0.002, mw / 2 + 0.002, my - mh / 2 + 0.008, face - 0.014, 0.0045, {seg: 10});
    // the pipe to the pump
    alongZ(m, 'body', 0, 0.05, -d / 2 + 0.012, zl - 0.04, 0.032, {seg: 20});
    alongZ(m, 'dark', 0, 0.05, -d / 2, -d / 2 + 0.014, 0.025, {seg: 20});
    return m;
}
function inlet({w, d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), y = h / 2, z = d / 2;
    b.lathe([0, y, z - 0.014], [[0.0165, 0], [w / 2, 0], [w / 2, 0.005], [w / 2 - 0.004, 0.0085], [0.0195, 0.01], [0.0165, 0.005]], {tilt: -90, seg: 32, crease: 50});
    // the ball in it points the jet somewhat down and aside
    m.slot('ball').sphere([0, y, z - 0.033], 0.018, {seg: 24, tilt: -90, from: -40});
    m.slot('ball').lathe([0, y, z - 0.005], [[0.0075, 0], [0.0105, 0], [0.01, 0.005], [0.0075, 0.005]], {tilt: -90, seg: 20});
    m.slot('dark').cylinder([0, y, z - 0.004], 0.0078, 0.0028, {tilt: -90, seg: 16, edge: 0});
    alongZ(m, 'body', 0, y, -d / 2, z - 0.006, 0.0165, {seg: 20});
    for (const i of range(3)) { const a = (i / 3) * TAU + Math.PI / 2; m.slot('steel').cylinder([Math.cos(a) * 0.0245, y + Math.sin(a) * 0.0245, z - 0.0075], 0.0024, 0.002, {tilt: -90, seg: 8, edge: 0.0005}); }
    return m;
}

// ---- pump and filter ----

const SUCTION = 0.165, PRESSURE = 0.028;
/** The motor lies to the left, in the middle the pump's round housing with the way out on top, to the right the pot with the basket under a clear lid. */
function poolPump({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), b = m.slot('housing'), dark = m.slot('dark'), y = 0.118, xl = -w / 2, r = 0.07, px = 0.16;
    // it stands on two cross feet and a beam
    for (const x of [-0.17, 0.02]) dark.box([x, 0, 0], [0.05, 0.022, d], {r: 0.006});
    dark.box([-0.07, 0.006, 0], [0.24, 0.02, 0.09], SHARP).box([-0.14, 0.02, 0], [0.07, 0.045, 0.1], SHARP).box([0.02, 0.018, 0], [0.04, 0.05, 0.09], SHARP);
    // the motor with its fins, behind it the fan under a slotted hood
    c.cylinder([xl + 0.06, y, 0], r - 0.008, 0.19, {roll: 90, seg: 32, edge: 0});
    for (const i of range(20)) { const a = (i * TAU) / 20; if (Math.sin(a) < 0.75) m.group({at: [xl + 0.066, y, 0], tilt: 90 - (a * 180) / Math.PI}, () => c.box([0.072, r - 0.011, 0], [0.144, 0.012, 0.0035], SHARP)); }
    c.lathe([xl, y, 0], [[0, 0], [r * 0.7, 0], [r * 0.94, 0.009], [r, 0.02], [r, 0.066], [0, 0.066]], {roll: 90, seg: 36});
    for (const k of [0.2, 0.42, 0.64]) dark.lathe([xl - 0.0004, y, 0], [[r * k, 0], [r * k + 0.0055, 0], [r * k + 0.0055, 0.002], [r * k, 0.002]].map(([a, e]): P2 => [a!, e!]), {roll: 90, seg: 20});
    // what switches it, on its back: a display, a light, two keys
    const top = y + r - 0.012;
    c.box([-0.135, top, 0], [0.15, 0.052, 0.105], {r: 0.012});
    const lid = top + 0.052;
    own(m, 'panel', HOLE).box([-0.135, lid - 0.001, 0.004], [0.1, 0.0022, 0.066], {r: 0.0008, seg: 1});
    own(m, 'display', plain('plastic', p.on ? '#a9d8e6' : '#3c4a50'), p.on ? {glow: true} : {}).box([-0.15, lid + 0.0011, -0.006], [0.056, 0.0006, 0.026], SHARP);
    for (const i of range(3)) c.cylinder([-0.168 + i * 0.018, lid + 0.0011, 0.023], 0.0055, 0.0015, {seg: 12, edge: 0.0005});
    led(m, Boolean(p.on)).cylinder([-0.103, lid + 0.0008, 0.004], 0.005, 0.0022, {seg: 14, edge: 0.0006});
    // the pump: flange with its screws, the housing like a snail, the way out upwards
    b.cylinder([-0.03, y, 0], 0.09, 0.016, {roll: 90, seg: 32, edge: 0});
    for (const i of range(6)) { const a = ((i + 0.5) * TAU) / 6; m.slot('steel').cylinder([-0.036, y + Math.sin(a) * 0.08, Math.cos(a) * 0.08], 0.006, 0.008, {roll: 90, seg: 6, edge: 0}); }
    b.lathe([-0.015, y, 0], [[0, 0], [0.084, 0], [0.088, 0.012], [0.088, 0.056], [0.078, 0.074], [0.05, 0.084], [0, 0.084]], {roll: 90, seg: 36, crease: 50});
    b.cylinder([PRESSURE, y + 0.05, 0], 0.03, h - y - 0.06, {seg: 20, edge: 0});
    ribbed(m, 'rings', [PRESSURE, h - 0.05, 0], 0.041, 0.034, 14);
    b.cylinder([PRESSURE, h - 0.02, 0], 0.0315, 0.02, {seg: 24, edge: 0.0015});
    dark.cylinder([PRESSURE, h - 0.0004, 0], 0.025, 0.0008, {seg: 20, edge: 0});
    // the pot, in it the basket
    const rim = 0.235;
    b.cylinder([0.06, 0.13, 0], 0.045, 0.06, {roll: 90, seg: 16, edge: 0});
    b.lathe([px, 0.022, 0], [[0, 0], [0.05, 0], [0.072, 0.02], [0.08, 0.06], [0.08, rim - 0.04], [0.092, rim - 0.036], [0.092, rim - 0.022], [0.071, rim - 0.022], [0.071, 0.14], [0, 0.14]], {seg: 32, crease: 40});
    m.slot('basket').lathe([px, 0.16, 0], [[0, 0], [0.052, 0], [0.06, 0.05], [0.064, 0.05], [0.064, 0.054], [0.056, 0.054], [0.049, 0.004], [0, 0.004]], {seg: 24, crease: 30});
    for (const i of range(10)) { const a = (i * TAU) / 10; m.slot('dark').box([px + Math.cos(a) * 0.034, 0.1638, Math.sin(a) * 0.034], [0.022, 0.0008, 0.005], {r: 0, turn: (a * 180) / Math.PI}); }
    m.slot('basket').tube([[px - 0.054, 0.21, 0], [px - 0.03, 0.222, 0], [px + 0.03, 0.222, 0], [px + 0.054, 0.21, 0]], 0.003, {sides: 6});
    m.slot('window', {glass: true}).lathe([px, rim - 0.001, 0], [[0.08, 0], [0.08, 0.006], [0.07, 0.016], [0.04, 0.022], [0, 0.0235]], {seg: 28, crease: 60});
    // the ring that holds the lid, with four grips
    m.slot('rings').lathe([px, rim - 0.008, 0], [[0.076, 0], [0.097, 0], [0.097, 0.014], [0.092, 0.019], [0.076, 0.019]], {seg: 28, crease: 40});
    for (const i of range(4)) m.group({at: [px, rim - 0.006, 0], turn: 45 + i * 90}, () => m.slot('rings').box([0.1, 0, 0], [0.018, 0.022, 0.03], {r: 0.004}));
    dark.box([px, 0, 0], [0.09, 0.03, 0.1], {r: 0.004});
    // the way in, and the plug to let the water out for the winter
    b.cylinder([px + 0.06, SUCTION, 0], 0.03, w / 2 - px - 0.06, {roll: 90, seg: 24, edge: 0.0015});
    union(m, 'rings', w / 2 - 0.036, SUCTION, 0, 0.041, 0.028);
    alongX(m, 'dark', w / 2 - 0.0006, w / 2 + 0.0002, SUCTION, 0, 0.025, {seg: 20, edge: 0});
    alongZ(m, 'rings', px, 0.06, 0.07, 0.092, 0.012, {seg: 8});
    // its cable
    dark.tube(spline<V3>([[-0.2, top + 0.02, -0.035], [-0.225, top, -0.07], [-0.232, 0.06, -0.085], [-0.24, 0.008, -0.088], [-0.262, 0.0055, -0.07]], 4), 0.005, {sides: 6});
    return m;
}

const VALVE = 0.665;
/** A ball full of sand, on it the valve with its lever that says which way the water goes. */
function sandFilter({w, h}: ItemSize): Model {
    const m = new Model(), t = m.slot('tank'), dark = m.slot('dark'), v = m.slot('valve'), r = w / 2;
    dark.lathe([0, 0, 0], [[0, 0], [0.185, 0], [0.19, 0.006], [0.182, 0.05], [0.165, 0.075], [0.16, 0.11], [0, 0.11]], {seg: 36, crease: 30});
    const R = r - 0.006, yc = 0.315, k = 0.235;
    t.lathe([0, 0, 0], [...range(13).map((i): P2 => { const a = (-64 + (i * 32) / 3) * (Math.PI / 180); return [R * Math.cos(a) ** 0.82, yc + (k / Math.sin((64 * Math.PI) / 180)) * Math.sin(a) * 0.98]; }), [0.105, yc + k + 0.012], [0.1, yc + k + 0.026], [0, yc + k + 0.026]], {seg: 40, crease: 40});
    // the seam where its halves meet
    t.lathe([0, yc - 0.011, 0], [[R - 0.01, 0], [r - 0.001, 0], [r, 0.003], [r, 0.019], [r - 0.001, 0.022], [R - 0.01, 0.022]], {seg: 40, crease: 30});
    // the clamp that holds the valve, with its two screws
    dark.lathe([0, yc + k + 0.018, 0], [[0.09, 0], [0.116, 0], [0.12, 0.006], [0.12, 0.022], [0.116, 0.028], [0.09, 0.028]], {seg: 32, crease: 30});
    for (const s of [-1, 1]) { dark.box([s * 0.122, yc + k + 0.02, 0], [0.03, 0.024, 0.026], {r: 0.003}); ribbed(m, 'knobs', [s * 0.126, yc + k + 0.044, 0], 0.014, 0.018, 7); }
    v.lathe([0, yc + k + 0.02, 0], [[0, 0], [0.092, 0], [0.092, 0.03], [0.075, 0.04], [0.072, 0.1], [0.088, 0.112], [0.09, 0.14], [0, 0.14]], {seg: 32, crease: 30});
    const lid = yc + k + 0.16;
    v.lathe([0, lid, 0], [[0, 0], [0.098, 0], [0.1, 0.004], [0.098, 0.018], [0.06, 0.026], [0, 0.026]], {seg: 32, crease: 30});
    for (const i of range(8)) { const a = ((i + 0.5) * TAU) / 8; m.slot('steel').cylinder([Math.cos(a) * 0.088, lid + 0.0175, Math.sin(a) * 0.088], 0.0052, 0.005, {seg: 6, edge: 0}); }
    // the places the lever can be put to
    for (const i of range(6)) m.group({turn: i * 60}, () => own(m, 'marks', i ? plain('plastic', '#dfe3e2') : plain('plastic', '#57b56a')).box([0, lid + 0.0235, 0.066], [0.03, 0.0015, 0.012], {r: 0, tilt: -12}));
    const hub = lid + 0.022;
    m.slot('lever').cylinder([0, hub, 0], 0.026, 0.026, {seg: 24, edge: 0.003}).box([0, hub + 0.018, 0.05], [0.03, 0.022, 0.14], {r: 0.008}).cylinder([0, hub + 0.02, 0], 0.014, h - hub - 0.02, {seg: 16, edge: 0.003});
    // pump to the left, pool to the right, drain to the back with a glass to see whether the water is clean
    for (const s of [-1, 1]) {
        v.cylinder([s * 0.05, VALVE, 0], 0.031, 0.125, {roll: s * 90, seg: 20, edge: 0});
        m.group({at: [s * 0.112, VALVE, 0], roll: s * 90}, () => ribbed(m, 'knobs', [0, 0, 0], 0.042, 0.032, 14));
        dark.cylinder([s * 0.1746, VALVE, 0], 0.025, 0.0008, {roll: s * 90, seg: 20, edge: 0});
    }
    v.cylinder([0, VALVE, -0.05], 0.031, 0.05, {tilt: 90, seg: 24, edge: 0});
    m.slot('window', {glass: true}).cylinder([0, VALVE, -0.1], 0.028, 0.045, {tilt: 90, seg: 24, edge: 0});
    v.cylinder([0, VALVE, -0.09], 0.02, 0.06, {tilt: 90, seg: 16, edge: 0});
    m.group({at: [0, VALVE, -0.14], tilt: 90}, () => ribbed(m, 'knobs', [0, 0, 0], 0.04, 0.03, 14));
    // the gauge in front says when it has to be rinsed
    alongZ(m, 'valve', 0, VALVE + 0.004, 0.06, 0.092, 0.008, {seg: 12});
    gauge(m, [0, VALVE + 0.004, 0.09], 0.033, 0.015, 130, 24);
    // where the sand is let out
    alongZ(m, 'dark', 0, 0.175, 0.17, 0.232, 0.026, {seg: 20});
    m.group({at: [0, 0.175, 0.225], tilt: -90}, () => ribbed(m, 'knobs', [0, 0, 0], 0.033, 0.018, 10));
    return m;
}

// ---- what warms and treats the water ----

/** What needs power besides letting the water through is switched there: shut off it still lets the water pass. */
const FEED = (at: V3): TechPort => ({...port('feed', 'power', at, 'Stromanschluss', 'Power supply'), gate: 'on'});
const ON = flag('on', 'Läuft', 'Running', false);
const display = (m: Model, on: boolean) => own(m, 'display', plain('plastic', on ? '#a9d8e6' : '#3c4a50'), on ? {glow: true} : {});

const HEAT_Y = [0.14, 0.24] as const;
/** A box with a large fan behind a grille, its two unions for the water on the right side. */
function poolHeatPump({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), on = Boolean(p.on), y0 = 0.03, front = d / 2 - 0.018, back = -d / 2, side = w / 2 - 0.045, cw = side + w / 2, cx = (side - w / 2) / 2;
    for (const x of [-0.3, 0.24]) dark.box([x, 0, 0], [0.07, y0 + 0.002, d - 0.02], {r: 0.005, seg: 1});
    c.box([cx, y0, (front + back) / 2], [cw, h - y0 - 0.012, front - back], {r: 0.014});
    c.slab([cx, h - 0.02, (front + back) / 2], [cw + 0.006, 0.02, front - back + 0.008], {corner: 0.02, r: 0.005});
    // the fan, in a round hollow behind rings
    const fx = -0.14, fy = y0 + (h - y0) * 0.49, r = 0.222;
    dark.cylinder([fx, fy, front - 0.004], r, 0.005, {tilt: -90, seg: 48, edge: 0});
    for (const i of range(5)) m.group({at: [fx, fy, front + 0.001], roll: i * 72 + 12}, () => m.slot('fan').extrude([0, 0, 0], [[-0.012, 0.03], [0.018, 0.03], [0.085, 0.17], [0.05, 0.196], [-0.03, 0.19], [-0.055, 0.15]], 0.003, {axis: 'z', crease: 30}));
    m.slot('fan').cylinder([fx, fy, front], 0.045, 0.01, {tilt: -90, seg: 24, edge: 0.003});
    c.lathe([fx, fy, front - 0.006], [[r - 0.004, 0], [r + 0.012, 0], [r + 0.012, 0.01], [r + 0.006, 0.017], [r - 0.004, 0.017]], {tilt: -90, seg: 48, crease: 30});
    for (const k of [0.3, 0.47, 0.64, 0.82]) dark.lathe([fx, fy, front + 0.0105], [[r * k - 0.0022, 0], [r * k + 0.0022, 0], [r * k + 0.0022, 0.004], [r * k - 0.0022, 0.004]], {tilt: -90, seg: 40, crease: 30});
    for (const i of range(4)) m.group({at: [fx, fy, front + 0.0095], roll: i * 45}, () => dark.box([0, -r, 0], [0.006, 2 * r, 0.004], SHARP));
    // the panel beside it: a display, a light, and a sun over waves
    const px = 0.25;
    own(m, 'joint', HOLE).box([px - 0.125, y0 + 0.02, front - 0.0006], [0.002, h - y0 - 0.06, 0.0016], SHARP);
    own(m, 'panel', HOLE).extrude([px + 0.01, h - 0.13, front - 0.001], rectOutline(0.17, 0.09, 0.01), 0.004, {axis: 'z', r: 0.001});
    display(m, on).box([px - 0.01, h - 0.147, front + 0.0011], [0.1, 0.042, 0.0008], SHARP);
    led(m, on).cylinder([px + 0.072, h - 0.126, front + 0.0006], 0.005, 0.0022, {tilt: -90, seg: 14, edge: 0.0005});
    const sign = m.slot('sign'), sy = 0.27;
    sign.cylinder([px, sy + 0.055, front - 0.0008], 0.022, 0.002, {tilt: -90, seg: 24, edge: 0});
    for (const i of range(8)) m.group({at: [px, sy + 0.055, front - 0.0008], roll: i * 45}, () => sign.box([0, 0.029, 0.001], [0.005, 0.013, 0.002], SHARP));
    for (const k of [0, 1]) sign.tube(range(17).map((i): V3 => [px + (i / 16 - 0.5) * 0.1, sy - 0.015 - k * 0.02 + Math.sin((i / 16) * TAU * 2) * 0.006, front]), 0.0028, {sides: 6});
    // fins behind and at the left end, where the air is drawn in
    for (const i of range(24)) dark.box([-0.4 + i * 0.027, y0 + 0.03, back + 0.0004], [0.012, h - y0 - 0.08, 0.0008], SHARP);
    for (const i of range(9)) dark.box([-w / 2 + 0.0004, y0 + 0.03, back + 0.045 + i * 0.03], [0.0008, h - y0 - 0.08, 0.013], SHARP);
    for (const [k, y] of HEAT_Y.entries()) {
        alongX(m, 'dark', side - 0.004, w / 2, y, k ? -0.05 : 0.05, 0.025, {seg: 20, edge: 0.0015});
        union(m, 'rings', side + 0.002, y, k ? -0.05 : 0.05, 0.041, 0.03);
    }
    dark.cylinder([side - 0.05, 0.1, back - 0.0], 0.012, 0.006, {tilt: -90, seg: 10, edge: 0});
    return m;
}

/** On a back plate: two pumps with a display over them, under each its canister on a shelf. */
function dosingUnit({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), on = Boolean(p.on), back = -d / 2, low = 0.215, front = d / 2 - 0.012;
    c.box([0, 0, back + 0.004], [w, h, 0.008], {r: 0.003});
    c.box([0, low, (back + front) / 2], [w - 0.01, h - low - 0.004, front - back], {r: 0.01});
    c.box([0, 0, 0], [w - 0.01, 0.01, d], {r: 0.003}).box([0, 0.009, d / 2 - 0.004], [w - 0.01, 0.022, 0.006], {r: 0.002});
    own(m, 'panel', HOLE).extrude([0, h - 0.052, front - 0.001], rectOutline(w - 0.05, 0.062, 0.008), 0.003, {axis: 'z', r: 0.001});
    display(m, on).box([-0.045, h - 0.072, front + 0.0007], [0.085, 0.04, 0.0008], SHARP);
    led(m, on).cylinder([0.1, h - 0.052, front + 0.0001], 0.0045, 0.0022, {tilt: -90, seg: 14, edge: 0.0005});
    for (const i of range(3)) c.cylinder([0.025 + i * 0.022, h - 0.052, front + 0.0001], 0.007, 0.0035, {tilt: -90, seg: 14, edge: 0.0008});
    for (const s of [-1, 1]) {
        const x = s * 0.072, lid = s < 0 ? 'red' : 'blue', py = low + 0.052, top = 0.187;
        // the head of a pump that squeezes its hose: a clear cap over three rollers
        m.slot('dark').cylinder([x, py, front - 0.002], 0.034, 0.005, {tilt: -90, seg: 28, edge: 0});
        for (const i of range(3)) { const a = (i * TAU) / 3 + 0.5; c.cylinder([x + Math.cos(a) * 0.017, py + Math.sin(a) * 0.017, front + 0.002], 0.008, 0.005, {tilt: -90, seg: 12, edge: 0.001}); }
        m.slot('window', {glass: true}).cylinder([x, py, front + 0.001], 0.035, 0.0095, {tilt: -90, seg: 28, edge: 0.002});
        // the canister: shoulders, a handle, a cap in the colour of what is in it, a label
        const b = m.slot(lid === 'red' ? 'canister' : 'canister2');
        b.box([x, 0.009, 0.004], [0.122, 0.135, 0.088], {r: 0.012});
        b.cylinder([x - 0.022, 0.135, 0.004], 0.022, 0.03, {seg: 20, edge: 0});
        b.tube(roundPath([[x + 0.048, 0.14, 0.004], [x + 0.046, 0.168, 0.004], [x + 0.006, 0.168, 0.004], [x + 0.002, 0.14, 0.004]], 0.012, 4), 0.007, {sides: 8});
        ribbed(m, lid, [x - 0.022, 0.16, 0.004], 0.021, 0.02, 12);
        own(m, 'paper', plain('plastic', '#f4f3ee')).box([x, 0.04, 0.0478], [0.084, 0.06, 0.0008], SHARP);
        m.slot(lid).box([x, 0.082, 0.0484], [0.084, 0.018, 0.0008], SHARP);
        for (const i of range(3)) own(m, 'ink', HOLE).box([x - 0.006 * i, 0.066 - i * 0.008, 0.0484], [0.06 - i * 0.012, 0.0028, 0.0008], SHARP);
        // up from the cap into the pump, and from there out to the side
        m.slot('hose').tube(spline<V3>([[x - 0.022, top - 0.01, 0.004], [x - 0.022, top + 0.008, 0.01], [x - 0.016, low + 0.006, 0.03]], 4), 0.0035, {sides: 6});
        m.slot('dark').cylinder([s * (w / 2 - 0.008), 0.25, 0.0], 0.0075, 0.008, {roll: s * 90, seg: 12, edge: 0.001});
    }
    return m;
}

const CELL = 0.05;
/** The control box, below it the clear cell with its plates that the water goes through. */
function chlorinator({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), on = Boolean(p.on), low = 0.13, back = -d / 2, front = d / 2 - 0.006, z = 0;
    c.extrude([0, (low + h) / 2, (back + front) / 2], rectOutline(w - 0.02, h - low, 0.018), front - back, {axis: 'z', r: 0.008});
    own(m, 'panel', HOLE).extrude([0, h - 0.072, front - 0.001], rectOutline(w - 0.05, 0.1, 0.01), 0.003, {axis: 'z', r: 0.001});
    display(m, on).box([-0.032, h - 0.092, front + 0.0007], [0.108, 0.05, 0.0008], SHARP);
    led(m, on).cylinder([0.06, h - 0.048, front + 0.0001], 0.0045, 0.0022, {tilt: -90, seg: 14, edge: 0.0005});
    for (const i of range(2)) c.cylinder([0.05 + i * 0.022, h - 0.088, front + 0.0001], 0.008, 0.0045, {tilt: -90, seg: 16, edge: 0.001});
    // bubbles: what comes out of the salt
    for (const [x, y, r] of [[-0.03, 0.034, 0.014], [0.0, 0.048, 0.009], [0.016, 0.026, 0.006]] as const) m.slot('sign').lathe([x, low + y, front - 0.0008], [[r - 0.0026, 0], [r, 0], [r, 0.0018], [r - 0.0026, 0.0018]], {tilt: -90, seg: 24, crease: 30});
    // the plate on the wall that carries both
    c.box([0, 0.012, back + 0.003], [0.1, low, 0.006], {r: 0.002});
    for (const s of [-1, 1]) dark.box([s * 0.04, CELL - 0.016, (back + z) / 2], [0.012, 0.032, z - back], SHARP);
    const r = 0.041, l = 0.066;
    m.slot('window', {glass: true}).cylinder([-l, CELL, z], r, 2 * l, {roll: 90, seg: 32, edge: 0});
    for (const i of range(6)) own(m, 'plate', metal('steel')).box([0, CELL - 0.026 + i * 0.0095, z], [2 * l - 0.006, 0.0022, 0.05 - Math.abs(i - 2.5) * 0.006], SHARP);
    for (const s of [-1, 1]) {
        m.slot('dark').cylinder([s * (l - 0.008), CELL, z], r + 0.004, 0.02, {roll: s * 90, seg: 32, edge: 0.002});
        m.slot('dark').cylinder([s * l, CELL, z], 0.025, w / 2 - l, {roll: s * 90, seg: 20, edge: 0.0015});
        m.group({at: [s * (l + 0.014), CELL, z], roll: s * 90}, () => ribbed(m, 'rings', [0, 0, 0], 0.038, 0.028, 14));
    }
    // the cable to its plates
    dark.cylinder([0, CELL + r - 0.006, z], 0.011, 0.016, {seg: 12, edge: 0.001}).tube([[0, CELL + r + 0.004, z], [0, low + 0.006, z]], 0.005, {sides: 8});
    return m;
}

// ---- the pool that stands on the lawn ----

const RAIL = 0.06;
/** the water's edge lies so far within the size, and so far under the rim */
export const POOL_WALL = 0.045;
export const POOL_FREE = 0.12;
const poolHolds = ({w, d, h}: ItemSize): number => Math.round((Math.PI * (w / 2 - POOL_WALL) * (d / 2 - POOL_WALL) * (h - POOL_FREE)) / 0.01) * 10;
const POOL_IN = -0.35, POOL_OUT = 0.35;
/** A wall of ribbed sheet with posts, a broad rim, inside a liner, and a ladder over it. */
function standingPool({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), ring = (a: number): P2[] => { const k = range(56).map(i => (i * TAU) / 56); return k.map((t): P2 => [Math.cos(t) * (w / 2 - a), Math.sin(t) * (d / 2 - a)]); }, rim = h - 0.035;
    m.slot('wall').extrude([0, 0, 0], ring(0.022), rim + 0.004, {holes: [ring(0.03)], crease: 30});
    m.slot('liner').extrude([0, 0.004, 0], ring(0.0295), rim - 0.004, {holes: [ring(POOL_WALL)], crease: 30}).extrude([0, 0.003, 0], ring(0.04), 0.012, {crease: 30});
    m.slot('water', {glass: true}).extrude([0, h - POOL_FREE - 0.006, 0], ring(POOL_WALL - 0.001), 0.006, {crease: 30});
    m.slot('rail').extrude([0, rim, 0], ring(0), 0.035, {r: 0.008, crease: 40, holes: [ring(RAIL + 0.02)]});
    m.slot('rail').extrude([0, 0, 0], ring(0.008), 0.03, {crease: 30, holes: [ring(0.028)]});
    const posts = Math.max(8, 2 * Math.round(((w + d) * Math.PI) / 4 / 0.95)), on = (a: number, out: number): P2 => [Math.cos(a) * (w / 2 - out), Math.sin(a) * (d / 2 - out)];
    for (const i of range(posts)) {
        const a = ((i + 0.5) * TAU) / posts, [x, z] = on(a, 0.016), turn = (Math.atan2(Math.sin(a) * w, Math.cos(a) * d) * 180) / Math.PI;
        m.slot('rail').box([x, 0, z], [0.028, rim + 0.004, 0.1], {r: 0.006, seg: 1, turn});
    }
    // ribs in the sheet between them
    for (const k of [0.25, 0.5, 0.75]) m.slot('wall').extrude([0, rim * k - 0.012, 0], ring(0.0165), 0.024, {crease: 30, holes: [ring(0.026)]});
    // behind: out through the lower fitting to the pump, back in through the upper one
    for (const [x, y] of [[POOL_IN, h * 0.62], [POOL_OUT, h * 0.34]] as const) {
        const z = poolBack({w, d, h}, x);
        alongZ(m, 'fittings', x, y, z, z + 0.075, 0.024, {seg: 20});
        m.group({at: [x, y, z + 0.022], tilt: -90}, () => ribbed(m, 'fittings', [0, 0, 0], 0.04, 0.02, 12));
        alongZ(m, 'dark', x, y, z - 0.0002, z + 0.0006, 0.019, {seg: 16, edge: 0});
    }
    if (p.ladder) {
        // in the free corner of its square, over the rim: steps outside and inside
        const a = Math.PI / 4, [x, z] = on(a, 0.03), s = m.slot('ladder'), out = 0.34, top = h + 0.32, half = 0.22;
        m.group({at: [x, 0, z], turn: (Math.atan2(Math.sin(a) * w, Math.cos(a) * d) * 180) / Math.PI}, () => {
            for (const q of [-1, 1]) s.tube(roundPath([[out, 0, q * half], [0.11, top, q * half], [-0.17, top, q * half], [-0.26, 0.016, q * half]], 0.09, 6), 0.018, {sides: 10});
            for (const [foot, head, n] of [[out, 0.11, Math.max(2, Math.round((h - 0.1) / 0.25))], [-0.26, -0.17, Math.max(2, Math.round((h - 0.1) / 0.25))]] as const) for (const i of range(n)) {
                const y = (h * (i + 1)) / (n + (foot > 0 ? 0 : 1)), t = y / top;
                s.box([foot + (head - foot) * t, y - 0.02, 0], [0.075, 0.022, 2 * half], {r: 0.004, seg: 1});
            }
            s.box([-0.01, h + 0.001, 0], [0.37, 0.02, 2 * half], {r: 0.004, seg: 1});
        });
    }
    return m;
}
/** where the outside of its fittings is, behind */
const poolBack = ({w, d}: ItemSize, x: number): number => Math.max(-d / 2, -(d / 2 - 0.016) * Math.sqrt(Math.max(0, 1 - (x / (w / 2 - 0.016)) ** 2)) - 0.04);

/** Black mats of thin pipes side by side, a thick one at each end. They lie flat, or lean as the roof does. */
function absorber({w, d, h}: ItemSize): Model {
    const m = new Model(), {angle: a, length: l} = leaning(d, h), t = 0.03, n = Math.max(6, Math.min(48, Math.round(l / 0.028)));
    m.group({at: [0, PANEL * Math.sin(a), d / 2], tilt: (a * 180) / Math.PI}, () => {
        // across its pipes: a wave with a pipe in every bow
        const long = w - 0.05, y = (i: number): number => 0.02 + ((l - 0.04) * i) / n, wave = range(n).flatMap((i): P2[] => [[-t * 0.28, y(i) + 0.001], [-t * 0.06, y(i + 0.28)], [-t * 0.06, y(i + 0.72)], [-t * 0.28, y(i + 1) - 0.001]]);
        m.slot('mat').extrude([0, 0, 0], [[-t * 0.85, y(n)], [-t * 0.85, y(0)], ...wave].map(([z, v]): P2 => [z!, v!]), long, {axis: 'x', crease: 25});
        for (const s of [-1, 1]) {
            m.slot('mat').cylinder([s * (w / 2 - 0.018), 0, -PANEL / 2], PANEL / 2, l, {seg: 16, edge: 0.001});
            // straps hold it
            m.slot('strap').box([s * w * 0.24, 0.006, -t * 0.03], [0.035, l - 0.012, 0.003], SHARP);
        }
        const c = m.slot('fittings');
        c.cylinder([-w / 2 + 0.018, 0, -PANEL / 2], PANEL / 2 + 0.0, 0.03, {seg: 16, edge: 0}).cylinder([w / 2 - 0.018, l - 0.03, -PANEL / 2], PANEL / 2, 0.03, {seg: 16, edge: 0});
    });
    return m;
}

// ---- what grows ----

/** One leaf of a lettuce: narrow below, broad and wavy above. It rises with `lean` (0 upright … 90 flat) and bends outwards. */
function leaf(m: Model, s: string, at: V3, yaw: number, long: number, wide: number, lean: number, bend: number, wave: number, phase: number, nu = 4, nv = 3): void {
    const c = Math.cos(yaw), q = Math.sin(yaw), rad = Math.PI / 180, spine: [number, number][] = [[0, 0]];
    for (const j of range(nv)) { const a = (lean + (bend * (j + 0.5)) / nv) * rad, [o, y] = spine[j]!; spine.push([o + (Math.sin(a) * long) / nv, y + (Math.cos(a) * long) / nv]); }
    m.slot(s, {doubleSided: true}).surface(nu, nv, (u, v) => {
        const j = Math.round(v * nv), x = (0.5 - u) * 2, [o, y] = spine[j]!, a = (lean + bend * v) * rad;
        const half = (wide / 2) * (0.24 + 0.76 * Math.sin(Math.min(1, v * 1.25) * 1.57) ** 1.4) * (v > 0.99 ? 0.72 : 1), edge = Math.abs(x);
        // hollow along the middle, the rim goes up and down
        const lift = edge * edge * half * 0.5 + Math.sin(x * 5.2 + phase + v * 4) * wave * edge * v, back = v > 0.99 ? -edge * edge * long * 0.16 : 0;
        const out = o + Math.sin(a) * back - Math.cos(a) * lift, up = y + Math.cos(a) * back + Math.sin(a) * lift;
        return [at[0] + c * out - q * x * half, at[1] + up, at[2] + q * out + c * x * half];
    });
}
/** A head of lettuce, open like a rosette: dark wavy leaves outside, light ones that stand up within. */
function lettuce(m: Model, at: V3, size: number, n: number, red: boolean, fine: boolean): void {
    const r = random(n * 37 + 5), turn = r() * TAU, outer = red ? 'red' : 'leaves';
    const ring = (slot: string, count: number, up: number, long: number, wide: number, lean: number, bend: number, wave: number, nu: number): void => {
        if (!fine) count--;
        for (const i of range(count)) leaf(m, slot, [at[0], at[1] + size * up, at[2]], turn + up * 9 + (i * TAU) / count + (r() - 0.5) * 0.35, size * long * (0.92 + r() * 0.16), size * wide, lean + (r() - 0.5) * 8, bend, size * wave, r() * 6, fine ? nu : 2, 3);
    };
    ring(outer, 6, 0, 1, 0.92, 52, 40, 0.1, 4);
    ring(outer, 5, 0.05, 0.92, 0.8, 33, 46, 0.1, 4);
    ring('young', 4, 0.1, 0.76, 0.66, 17, 44, 0.08, 4);
    ring('young', 3, 0.12, 0.54, 0.46, 2, 30, 0.04, 2);
}
/** Two seed leaves and the first two or three of its own. */
function seedling(m: Model, at: V3, size: number, n: number): void {
    const r = random(n * 53 + 11), turn = r() * TAU, tall = size * (0.4 + r() * 0.12), top: V3 = [at[0], at[1] + tall, at[2]];
    m.slot('young', {doubleSided: true}).cylinder(at, size * 0.022, tall + 0.002, {seg: 5, edge: 0});
    for (const i of range(2)) leaf(m, 'young', top, turn + i * Math.PI, size * 0.36, size * 0.24, 62, 24, 0, 0, 2, 3);
    for (const i of range(3)) leaf(m, 'leaves', [top[0], top[1] + 0.001, top[2]], turn + 1.3 + (i * TAU) / 3, size * (0.5 + r() * 0.12), size * 0.34, 22 + r() * 12, 40, size * 0.03, r() * 6, 2, 3);
}
/** What stands in the hole at `at`: a net pot with clay balls, and what was chosen to grow in it. `big`: how long the leaves get; `fine`: there are few of them. */
function planted(m: Model, at: V3, r: number, kind: string, n: number, big: number, fine: boolean): void {
    if (kind !== 'seedlings' && kind !== 'lettuce') return;
    m.slot('clay').cylinder([at[0], at[1] - 0.006, at[2]], r * 0.95, 0.004, {seg: 8, edge: 0});
    if (kind === 'seedlings') for (const i of range(fine ? 5 : 3)) { const a = (i * TAU) / 5 + n; m.slot('clay').sphere([at[0] + Math.cos(a) * r * 0.6, at[1] - 0.006, at[2] + Math.sin(a) * r * 0.6], r * 0.24, {seg: 5}); }
    if (kind === 'lettuce') lettuce(m, [at[0], at[1] - 0.004, at[2]], big, n, n % 4 === 2, fine);
    else seedling(m, [at[0], at[1] - 0.002, at[2]], big * 0.85, n);
}
const PLANTS: ParamSpec = choice('plants', 'Pflanzen', 'Plants', [['lettuce', 'Salat', 'Lettuce'], ['seedlings', 'Jungpflanzen', 'Seedlings'], ['none', 'Keine', 'None']]);
const GROWN = [slot('leaves', 'Blätter', 'Leaves', plain('paint', '#5f9a37')), slot('young', 'Junge Blätter', 'Young leaves', plain('paint', '#9cc653')), slot('red', 'Rote Blätter', 'Red leaves', plain('paint', '#8a3b45')), slot('clay', 'Blähton', 'Clay balls', plain('paint', '#a5633f'))];
const FRAME = metal('aluminium');

const STEP = 0.2, STAND = 0.8, CHANNEL = {d: 0.1, h: 0.07}, WIDE = 0.34;
/** A plant every 20 cm, the row in the middle of the channel. */
const places = (w: number): number[] => { const n = Math.max(1, Math.floor(w / STEP + 1e-6)); return range(n).map(i => (i - (n - 1) / 2) * STEP); };
/** How much lower the way out is than the way in: a finger's breadth on a metre, and never more than there is under it. */
const fall = (w: number): number => Math.min(0.014, w * 0.01);
const PROFILE = CHANNEL.h - 0.015;
function growChannel({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('channel'), end = m.slot('ends'), drop = fall(w), low = h - CHANNEL.h, cd = CHANNEL.d, long = w - 0.05;
    // all of it leans to the way out
    m.group({at: [0, low + 0.015 - drop / 2, 0], roll: (Math.asin(drop / w) * 180) / Math.PI}, () => {
        c.extrude([0, PROFILE / 2, 0], rectOutline(cd - 0.008, PROFILE - 0.002, 0.008, 3), long, {axis: 'x'});
        for (const s of [-1, 1]) {
            end.box([s * (long / 2 - 0.006), 0, 0], [0.026, PROFILE, cd], {r: 0.006});
            // ribs along its sides, as such a profile is drawn
            for (const y of [0.016, 0.032]) c.box([0, y, s * (cd / 2 - 0.0035)], [long - 0.02, 0.003, 0.002], SHARP);
            // the hose goes in at the upper end and out at the lower one
            m.slot('fittings').cylinder([s * (long / 2), PROFILE * 0.45, 0], 0.0125, 0.0245, {roll: s * 90, seg: 16, edge: 0.001}).cylinder([s * (long / 2 + 0.005), PROFILE * 0.45, 0], 0.0165, 0.007, {roll: s * 90, seg: 6, edge: 0.0008});
        }
        places(w).forEach((x, i) => {
            m.slot('pots').lathe([x, PROFILE - 0.0035, 0], [[0.0235, 0], [0.0305, 0], [0.0305, 0.0045], [0.029, 0.006], [0.0235, 0.006]], {seg: 16, crease: 30});
            m.slot('dark').cylinder([x, PROFILE - 0.002, 0], 0.024, 0.002, {seg: 16, edge: 0});
            planted(m, [x, PROFILE, 0], 0.024, String(p.plants), i, 0.125, w < 2.5);
        });
    });
    const f = m.slot('stand'), at = Math.max(0.1, w / 2 - 0.18), under = (x: number): number => low + 0.015 - drop / 2 - (x / w) * drop;
    if (!p.stand) {
        for (const x of [-at, at]) f.box([x, 0, 0], [0.03, under(x) + 0.002, cd - 0.012], SHARP);
        return m;
    }
    for (const x of [-at, at]) {
        // two legs that lean together, a foot across, a saddle the channel lies in
        const top = under(x);
        for (const s of [-1, 1]) f.leg([x, top - 0.012, s * 0.03], [x, 0.012, s * (d / 2 - 0.03)], 0.0125, 0.0125, {seg: 12});
        for (const s of [-1, 1]) m.slot('dark').cylinder([x, 0, s * (d / 2 - 0.022)], 0.022, 0.014, {seg: 14, edge: 0});
        f.tube([[x, 0.24, -(d / 2 - 0.03) * 0.79], [x, 0.24, (d / 2 - 0.03) * 0.79]], 0.008, {sides: 10});
        f.box([x, top - 0.02, 0], [0.034, 0.021, cd + 0.016], {r: 0.002}).box([x, top - 0.004, cd / 2 + 0.005], [0.034, 0.022, 0.005], SHARP).box([x, top - 0.004, -cd / 2 - 0.005], [0.034, 0.022, 0.005], SHARP);
    }
    for (const s of [-1, 1]) f.tube([[-at, 0.24, s * (d / 2 - 0.03) * 0.76], [at, 0.24, s * (d / 2 - 0.03) * 0.76]], 0.008, {sides: 10});
    return m;
}

const TRAY = 0.14, FITTING = 0.11, TABLE = 0.2;
const rows = (d: number): number[] => { const n = Math.max(1, Math.floor((d - 0.06) / 0.24)); return range(n).map(i => (i - (n - 1) / 2) * 0.25); };
const columns = (w: number): number[] => { const n = Math.max(1, Math.floor((w - 0.06) / 0.225)); return range(n).map(i => (i - (n - 1) / 2) * ((w - 0.08) / n)); };
function growTable({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), t = m.slot('tray'), y0 = h - TRAY, wall = 0.012, o = (dw: number, r: number): P2[] => rectOutline(w - dw, d - dw, r, 4);
    // the tray with a rim to take hold of, channels in its floor
    t.extrude([0, y0, 0], o(0.03, 0.03), 0.012);
    t.extrude([0, y0 + 0.004, 0], o(0.03, 0.03), TRAY - 0.008, {holes: [o(0.03 + 2 * wall, 0.022)]});
    t.extrude([0, h - 0.014, 0], o(0, 0.04), 0.014, {r: 0.004, holes: [o(0.03 + 2 * wall, 0.022)]});
    m.slot('solution', {glass: true}).extrude([0, y0 + 0.03, 0], o(0.03 + 2 * wall - 0.002, 0.021), 0.002);
    const n = Math.round(w / 0.1);
    for (const i of range(n)) t.box([(i - (n - 1) / 2) * ((w - 0.08) / n), y0 + 0.011, 0], [0.03, 0.009, d - 0.1], SHARP);
    // the water comes up through the low one and runs over into the high one, so it never stands higher
    const fx = w / 2 - FITTING, fz = -d / 2 + FITTING;
    for (const s of [-1, 1]) {
        const tall = s < 0 ? 0.03 : 0.09;
        m.slot('fittings').cylinder([s * fx, y0 + 0.008, fz], 0.0155, tall, {seg: 14, edge: 0});
        ribbed(m, 'fittings', [s * fx, y0 + 0.008 + tall, fz], 0.022, 0.018, 9);
        m.slot('fittings').cylinder([s * fx, y0 + 0.011, fz], 0.027, 0.006, {seg: 6, edge: 0}).cylinder([s * fx, y0 - 0.014, fz], 0.027, 0.015, {seg: 6, edge: 0}).cylinder([s * fx, y0 - 0.045, fz], 0.0125, 0.034, {seg: 14, edge: 0});
    }
    if (p.plants === 'seedlings' || p.plants === 'lettuce') {
        const [xs, zs] = [columns(w), rows(d)], fine = xs.length * zs.length < 13;
        xs.forEach((x, i) => zs.forEach((z, j) => {
            // where the pipes stand no pot does
            if (Math.abs(x) > fx - 0.075 && z < fz + 0.075) return;
            m.slot('pots').lathe([x, y0 + 0.0195, z], [[0.042, 0], [0.054, 0.09], [0.058, 0.09], [0.058, 0.1], [0.051, 0.1], [0.05, 0.092]], {seg: fine ? 16 : 10, crease: 30});
            planted(m, [x, y0 + 0.112, z], 0.051, String(p.plants), i * 3 + j, 0.135, fine);
        }));
    }
    const f = m.slot('stand'), lx = w / 2 - 0.05, lz = d / 2 - 0.05, post = 0.036;
    if (!p.stand) {
        for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('dark').box([x * lx, 0, z * lz], [0.05, y0 + 0.002, 0.05], {r: 0.005, seg: 1});
        return m;
    }
    for (const x of [-1, 1]) {
        for (const z of [-1, 1]) {
            f.box([x * lx, 0.012, z * lz], [post, y0 - 0.012, post], {r: 0.004, seg: 1});
            m.slot('dark').cylinder([x * lx, 0, z * lz], 0.022, 0.014, {seg: 14, edge: 0});
        }
        for (const y of [0.14, y0 - 0.036]) f.box([x * lx, y, 0], [0.026, 0.036, 2 * lz], {r: 0.003, seg: 1});
    }
    for (const z of [-1, 1]) f.box([0, y0 - 0.036, z * lz], [2 * lx, 0.036, 0.026], {r: 0.003, seg: 1});
    f.box([0, 0.14, -lz], [2 * lx, 0.036, 0.026], {r: 0.003, seg: 1});
    return m;
}
const tableHolds = ({w, d}: ItemSize): V3 => [w - 0.054, 0.085, d - 0.054];
const volume = (v: V3): number => v[0] * v[1] * v[2] * 1000;

// ---- the tank for the nutrient solution, and the pump in it ----

const WALL = 0.004, LID = 0.016, STRIP = 0.1, TAP = 0.05;
const tub = ({w, d, h}: ItemSize) => ({w, d: d - 0.012, top: h - LID, z: -0.006});
const inTank = (s: ItemSize): V3 => { const t = tub(s); return [t.w - 2 * WALL, t.top - WALL, t.d - 2 * WALL]; };
const tankHolds = (s: ItemSize): number => Math.round(volume(inTank(s)) / 5) * 5;
function nutrientTank(s: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), {w, h} = s, t = tub(s), front = t.z + t.d / 2, back = t.z - t.d / 2, rim = 0.03;
    const ring = (grow: number, r: number): P2[] => rectOutline(w - grow, t.d - grow, r, 4);
    b.extrude([0, 0, t.z], ring(0.016, 0.035), WALL + 0.001);
    b.extrude([0, 0.001, t.z], ring(0.016, 0.035), t.top - 0.002, {holes: [ring(0.016 + 2 * WALL, 0.031)]});
    // a broad rim, and a fold half way down so that it does not bulge
    b.extrude([0, t.top - rim, t.z], ring(0, 0.04), rim, {r: 0.003, holes: [ring(0.016 + 2 * WALL, 0.031)]});
    b.extrude([0, h * 0.3, t.z], ring(0.004, 0.039), 0.014, {r: 0.004, holes: [ring(0.016 + 2 * WALL, 0.031)]});
    m.slot('solution', {glass: true}).extrude([0, t.top * 0.72, t.z], ring(0.016 + 2 * WALL - 0.001, 0.031), 0.002);
    // the strip at the back with its two rings for hoses
    b.box([0, t.top - 0.002, back + STRIP / 2], [w - 0.004, LID - 0.002, STRIP - 0.002], {r: 0.003, seg: 1});
    for (const x of [-w * 0.3, 0]) {
        m.slot('rings').lathe([x, t.top + LID - 0.006, back + STRIP / 2], [[0.014, 0], [0.024, 0], [0.024, 0.004], [0.022, 0.006], [0.014, 0.006]], {seg: 24, crease: 40});
        m.slot('dark').cylinder([x, t.top + LID - 0.005, back + STRIP / 2], 0.0145, 0.002, {seg: 18, edge: 0});
    }
    // the lid, its middle raised, with a hollow to lift it
    const z0 = back + STRIP, ld = front - z0, f: SlotFlags = {motion: {type: 'tilt', turn: (-105 * Math.PI) / 180}, pivot: [0, t.top, z0], state: p.lid ? 1 : 0}, l = m.slot('lid', f);
    l.slab([0, t.top, z0 + ld / 2], [w, LID - 0.006, ld], {corner: 0.02, r: 0.003});
    l.slab([0, t.top + 0.008, z0 + ld / 2], [w - 0.07, LID - 0.008, ld - 0.06], {corner: 0.025, r: 0.003});
    l.box([0, t.top - 0.004, front + 0.001], [0.11, 0.012, 0.012], {r: 0.003});
    // how full it is can be read from outside: a clear strip with a scale
    const sx = -w / 2 + 0.085, sh = t.top - rim - 0.07, sy = 0.045;
    m.slot('scale').box([sx, sy, front - 0.009], [0.034, sh, 0.005], {r: 0.002, seg: 1});
    for (const i of range(9)) m.slot('dark').box([sx - (i % 2 ? 0.0065 : 0.0035), sy + (sh * (i + 1)) / 10 - 0.0008, front - 0.0068], [i % 2 ? 0.012 : 0.018, 0.003, 0.0006], SHARP);
    // what is in it: a seedling as its sign
    const k = Math.min(1, h / 0.38), mx = 0.03, my = t.top * 0.36, leafs = (side: number): P2[] => {
        const up = range(9).map((i): P2 => [i / 8, Math.sin((i / 8) * Math.PI) * 0.34]), low = range(7).map((i): P2 => [1 - (i + 1) / 8, -Math.sin(((i + 1) / 8) * Math.PI) * 0.2]), a = side > 0 ? 0.62 : 0.5, size = (side > 0 ? 0.085 : 0.068) * k;
        return [...up, ...low].map(([x, y]): P2 => [side * (x * Math.cos(a) - y * Math.sin(a)) * size, (x * Math.sin(a) + y * Math.cos(a)) * size]);
    };
    const zs = front - 0.0075;
    for (const side of [-1, 1]) m.slot('sign').extrude([mx, my + (side > 0 ? 0.052 : 0.036) * k, zs], leafs(side), 0.003, {axis: 'z', crease: 30});
    m.slot('sign').box([mx, my, zs], [0.007 * k, 0.062 * k, 0.003], SHARP).box([mx, my - 0.005 * k, zs], [0.09 * k, 0.006 * k, 0.003], SHARP);
    // the way out for a pump that stands beside it
    const vx = w * 0.36;
    alongZ(m, 'rings', vx, TAP, front - 0.014, front + 0.002, 0.021, {seg: 6});
    alongZ(m, 'rings', vx, TAP, front - 0.002, s.d / 2, 0.0135, {seg: 18});
    alongZ(m, 'dark', vx, TAP, s.d / 2 - 0.0006, s.d / 2 + 0.0002, 0.01, {seg: 16, edge: 0});
    return m;
}

/** Stands on the floor of a tank: it sucks the water in through its slotted foot and presses it out on top. */
function submersible({w, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('case'), dark = m.slot('dark'), r = w / 2 - 0.002;
    for (const i of range(4)) { const a = ((i + 0.5) * TAU) / 4; dark.cylinder([Math.cos(a) * 0.033, 0, Math.sin(a) * 0.033], 0.0095, 0.007, {top: 0.005, seg: 12, edge: 0.0005}); }
    m.slot('foot').cylinder([0, 0.005, 0], r, 0.005, {seg: 32, edge: 0.0015});
    dark.cylinder([0, 0.009, 0], r - 0.008, 0.024, {seg: 28, edge: 0});
    for (const i of range(18)) { const a = (i * TAU) / 18; m.slot('foot').box([Math.cos(a) * (r - 0.004), 0.009, Math.sin(a) * (r - 0.004)], [0.006, 0.024, 0.006], {r: 0, turn: (a * 180) / Math.PI}); }
    b.lathe([0, 0.032, 0], [[0, 0], [r, 0], [r, 0.004], [r - 0.004, 0.009], [r - 0.006, 0.04], [r - 0.012, 0.05], [0.014, 0.054], [0, 0.054]], {seg: 32, crease: 40});
    for (const i of range(12)) { const a = (i * TAU) / 12; b.box([Math.cos(a) * (r - 0.006), 0.042, Math.sin(a) * (r - 0.006)], [0.005, 0.03, 0.004], {r: 0, turn: (a * 180) / Math.PI}); }
    // the nipple for the hose, in steps
    const n = m.slot('nozzle');
    n.cylinder([0, 0.082, 0], 0.0165, 0.01, {seg: 6, edge: 0.001});
    n.lathe([0, 0.09, 0], [[0.0115, 0], [0.0125, 0.001], [0.0108, 0.0095], [0.0122, 0.0105], [0.0105, 0.019], [0.0118, 0.02], [0.0095, h - 0.09], [0.0075, h - 0.09], [0.0075, h - 0.096], [0, h - 0.096]], {seg: 20, crease: 20});
    dark.cylinder([0, h - 0.0065, 0], 0.0074, 0.001, {seg: 14, edge: 0});
    // the cable comes out on top and lies round the foot
    dark.cylinder([-0.026, 0.078, -0.012], 0.0055, 0.014, {seg: 10, edge: 0.001});
    dark.tube(roundPath([[-0.026, 0.088, -0.012], [-0.026, 0.102, -0.012], [-0.036, 0.102, -0.03], [-0.034, 0.05, -0.0345], [-0.0335, 0.006, -0.0355]], 0.012, 4), 0.003, {sides: 6});
    return m;
}

// ---- tower, tent and lamp ----

const TUB = 0.3, LEVELS = 8;
/** A round tub with the solution, out of it a column with pockets all round, three on each level. */
function growTower({w, h}: ItemSize, p: Params): Model {
    const m = new Model(), t = m.slot('tub'), c = m.slot('column'), R = w / 2, r = 0.075, top = h - 0.03, step = (top - TUB - 0.1) / LEVELS;
    t.lathe([0, 0, 0], [[0, 0], [R - 0.05, 0], [R - 0.04, 0.006], [R - 0.012, TUB - 0.04], [R, TUB - 0.036], [R, TUB - 0.02], [R - 0.006, TUB - 0.015], [0, TUB - 0.015]], {seg: 32, crease: 35});
    m.slot('lid').lathe([0, TUB - 0.016, 0], [[0, 0], [R - 0.012, 0], [R - 0.014, 0.012], [R - 0.03, 0.016], [0.1, 0.022], [0.09, 0.04], [0, 0.04]], {seg: 32, crease: 35});
    c.cylinder([0, TUB, 0], r - 0.004, top - TUB, {seg: 20, edge: 0});
    for (const i of range(LEVELS + 1)) c.lathe([0, TUB + 0.02 + i * step, 0], [[r - 0.008, 0], [r, 0.003], [r, 0.013], [r - 0.008, 0.016]], {seg: 20, crease: 30});
    m.slot('lid').lathe([0, top - 0.002, 0], [[0, 0], [r + 0.008, 0], [r + 0.008, 0.014], [r - 0.01, h - top + 0.002], [0, h - top + 0.002]], {seg: 20, crease: 35});
    for (const i of range(LEVELS)) for (const k of range(3)) m.group({at: [0, TUB + 0.045 + i * step, 0], turn: k * 120 + (i % 2) * 60}, () => {
        // a pocket leans out, and what grows in it goes on upright
        m.group({at: [0.052, 0, 0], roll: 42}, () => {
            c.lathe([0, 0, 0], [[0.022, 0], [0.034, 0.066], [0.036, 0.074], [0.028, 0.074], [0.026, 0.055]], {seg: 9, crease: 35});
            planted(m, [0, 0.066, 0], 0.027, String(p.plants), i * 3 + k, 0.088, false);
        });
    });
    // below at the side the way in from a pump that stands beside it, and the way out
    for (const [s, y] of [[-1, 0.2], [1, 0.05]] as const) {
        m.slot('fittings').cylinder([s * (R - 0.06), y, 0], 0.0125, 0.06, {roll: s * 90, seg: 14, edge: 0.001}).cylinder([s * (R - 0.034), y, 0], 0.02, 0.014, {roll: s * 90, seg: 6, edge: 0.001});
        m.slot('dark').cylinder([s * (R - 0.0006), y, 0], 0.009, 0.0008, {roll: s * 90, seg: 12, edge: 0});
    }
    return m;
}
const towerHolds = ({w}: ItemSize): V3 => [(w - 0.1) * 0.84, TUB - 0.06, (w - 0.1) * 0.84];

const SLEEVE = 0.0625;
const intake = ({w, h}: ItemSize): V3 => [-w / 2, Math.min(0.22, h * 0.14), -0.1];
const exhaust = ({w, h}: ItemSize): V3 => [w / 2, h - 0.24, 0];
/** Dark cloth over a frame, silver inside. Open, its front is rolled up under the roof. */
function growTent(s: ItemSize, p: Params): Model {
    const m = new Model(), {w, d, h} = s, cloth = m.slot('cloth'), lining = m.slot('lining'), f = m.slot('frame'), e = 0.02, x = w / 2 - e, z = d / 2 - e, k = 0.006;
    const skin = (at: V3, size: V3, way: 0 | 1 | 2, out: number): void => {
        cloth.box(at, size, SHARP);
        const [a, b] = [[...at] as V3, [...size] as V3];
        a[way] -= out * k * (way === 1 ? 0.5 : 0.75);
        b[way] = k * 0.75;
        for (const q of [0, 1, 2] as const) if (q !== way) { b[q] -= 0.004; if (q === 1) a[q] += 0.002; }
        lining.box(a, b, SHARP);
    };
    skin([0, 0, 0], [w, k, d], 1, -1);
    skin([0, h - k, 0], [w, k, d], 1, 1);
    for (const q of [-1, 1]) skin([q * (w / 2 - k / 2), 0, 0], [k, h, d], 0, q);
    skin([0, 0, -d / 2 + k / 2], [w, h, k], 2, -1);
    // poles along every edge, with corners they are plugged into
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
        f.tube([[a * x, k, b * z], [a * x, h - k, b * z]], 0.009, {sides: 8});
        for (const y of [e, h - e]) own(m, 'corner', BLACK).box([a * (x - 0.004), y - 0.017, b * (z - 0.004)], [0.034, 0.034, 0.034], {r: 0.004, seg: 1});
    }
    for (const y of [e, h - e]) for (const q of [-1, 1]) { f.tube([[-x, y, q * z], [x, y, q * z]], 0.009, {sides: 8}); f.tube([[q * x, y, -z], [q * x, y, z]], 0.009, {sides: 8}); }
    for (const q of [-1, 1]) f.tube([[-x, h - e - 0.01, q * d * 0.18], [x, h - e - 0.01, q * d * 0.18]], 0.008, {sides: 8});
    // what stays of the front: a strip at each side, below and above
    const edge = Math.min(0.07, w * 0.08), front = d / 2 - k / 2;
    for (const q of [-1, 1]) cloth.box([q * (w / 2 - edge / 2), 0, front], [edge, h, k], SHARP);
    cloth.box([0, 0, front], [w, 0.08, k], SHARP).box([0, h - 0.07, front], [w, 0.07, k], SHARP);
    const dw = w - 2 * edge, low = 0.08, high = h - 0.07;
    if (p.open) {
        cloth.cylinder([-dw / 2 + 0.01, high - 0.01, d / 2 - 0.048], 0.045, dw - 0.02, {roll: 90, seg: 18, edge: 0.004});
        for (const q of [-0.3, 0.3]) own(m, 'strap', plain('plastic', '#8cc152')).lathe([q * dw, high - 0.01, d / 2 - 0.048], [[0.043, 0], [0.0475, 0], [0.0475, 0.03], [0.043, 0.03]], {roll: 90, seg: 18, crease: 30});
    } else {
        cloth.box([0, low - 0.002, front - 0.002], [dw + 0.004, high - low + 0.004, k * 0.6], SHARP);
        // the zip goes up, over and down
        const zip = own(m, 'zip', plain('plastic', '#8cc152'));
        zip.tube(roundPath([[-dw / 2 + 0.02, low, front + 0.001], [-dw / 2 + 0.02, high - 0.02, front + 0.001], [dw / 2 - 0.02, high - 0.02, front + 0.001], [dw / 2 - 0.02, low, front + 0.001]], 0.09, 6), 0.0024, {sides: 5});
    }
    // sleeves for the air: in low on the left, out high on the right
    for (const [q, at] of [[-1, intake(s)], [1, exhaust(s)]] as const) {
        cloth.lathe([at[0] - q * 0.05, at[1], at[2]], [[SLEEVE - 0.004, 0], [SLEEVE, 0], [SLEEVE, 0.05], [SLEEVE - 0.004, 0.05]], {roll: q * 90, seg: 24, crease: 30});
        own(m, 'hole', HOLE).cylinder([at[0] - q * 0.008, at[1], at[2]], SLEEVE - 0.003, 0.003, {roll: q * 90, seg: 24, edge: 0});
        own(m, 'strap', plain('plastic', '#8cc152')).lathe([at[0] - q * 0.012, at[1], at[2]], [[SLEEVE - 0.001, 0], [SLEEVE + 0.0025, 0], [SLEEVE + 0.0025, 0.008], [SLEEVE - 0.001, 0.008]], {roll: q * 90, seg: 24, crease: 30});
    }
    return m;
}

const BOARD = 0.05;
/** A flat board of lights with fins on its back. Higher than that it hangs from the ceiling by four cords. */
function plantLamp({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), t = Math.min(h, BOARD), hangs = h > BOARD + 0.01;
    c.extrude([0, 0, 0], rectOutline(w, d, 0.02, 4), t * 0.42, {r: 0.002, holes: [rectOutline(w - 0.03, d - 0.03, 0.01, 3)]});
    c.extrude([0, t * 0.16, 0], rectOutline(w - 0.026, d - 0.026, 0.01, 3), t * 0.26);
    m.slot('light', {glow: true}).box([0, t * 0.07, 0], [w - 0.03, t * 0.1, d - 0.03], SHARP);
    const fins = Math.max(4, Math.round(w / 0.05));
    for (const i of range(fins)) { const x = ((i + 0.5) / fins - 0.5) * (w - 0.04); if (Math.abs(x) > 0.06) c.box([x, t * 0.4, 0], [0.004, t * 0.36, d - 0.05], SHARP); }
    m.slot('dark').box([0, t * 0.4, 0], [Math.min(0.1, w * 0.3), t * 0.6, Math.min(0.22, d * 0.5)], {r: 0.004, seg: 1});
    if (!hangs) return m;
    const cord = m.slot('cord'), hook = h - 0.024;
    for (const x of [-1, 1]) for (const z of [-1, 1]) cord.tube([[x * (w / 2 - 0.02), t * 0.3, z * (d / 2 - 0.02)], [x * 0.006, hook, z * 0.006]], 0.0018, {sides: 5});
    cord.tube(spline<V3>([[0, t * 0.9, -0.03], [0.02, t + (h - t) * 0.35, -0.03], [0.004, hook, -0.004]], 5), 0.003, {sides: 6});
    m.slot('dark').cylinder([0, h - 0.028, 0], 0.012, 0.018, {seg: 14, edge: 0.001}).cylinder([0, h - 0.011, 0], 0.045, 0.011, {seg: 24, edge: 0.003});
    return m;
}

// ---- small helpers beside a tank ----

/** Presses air through a thin hose to a stone in the tank. */
function airPump({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case');
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('dark').cylinder([x * (w / 2 - 0.024), 0, z * (d / 2 - 0.018)], 0.008, 0.008, {seg: 12, edge: 0.001});
    c.lathe([0, 0.006, 0], [[0, 0], [w / 2 - 0.008, 0], [w / 2, 0.006], [w / 2, 0.022], [w / 2 - 0.008, 0.045], [w / 2 - 0.022, h - 0.0115], [w / 2 - 0.032, h - 0.0075], [0, h - 0.0075]], {seg: 44, crease: 30, squash: (d - 0.012) / w});
    m.slot('dark').lathe([0, 0.026, 0], [[w / 2 - 0.004, 0], [w / 2 - 0.0005, 0], [w / 2 - 0.0008, 0.002], [w / 2 - 0.005, 0.002]], {seg: 44, squash: (d - 0.012) / w, crease: 30});
    m.slot('knob').cylinder([0.018, h - 0.009, 0], 0.0105, 0.009, {seg: 18, edge: 0.0015}).box([0.018, h - 0.0005, 0.005], [0.002, 0.0005, 0.007], SHARP);
    // three bubbles on its lid say what it makes
    for (const [x, z, r] of [[-0.024, 0.004, 0.0065], [-0.011, -0.006, 0.0042], [-0.01, 0.008, 0.003]] as const) m.slot('sign').cylinder([x, h - 0.0024, z], r, 0.0016, {seg: 16, edge: 0});
    led(m, Boolean(p.on)).cylinder([0, 0.018, d / 2 - 0.0075], 0.0028, 0.002, {tilt: -90, seg: 10, edge: 0.0004});
    alongZ(m, 'dark', -0.02, 0.018, -d / 2, -d / 2 + 0.02, 0.0032, {seg: 10, edge: 0});
    alongZ(m, 'dark', 0, 0.018, d / 2 - 0.007, d / 2, 0.0001, {seg: 4, edge: 0});
    m.slot('dark').tube(spline<V3>([[0.03, 0.012, -d / 2 + 0.014], [0.034, 0.006, -d / 2 + 0.006], [0.046, 0.0035, -d / 2 + 0.004]], 4), 0.003, {sides: 6});
    return m;
}

/** A pump that squeezes its hose, for a few drops at a time: in on the left, out on the right, both below. */
function dosingPump({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), low = 0.022, back = -d / 2, front = d / 2 - 0.022, y = low + 0.044;
    c.extrude([0, (low + h) / 2, (back + front) / 2], rectOutline(w, h - low, 0.01), front - back, {axis: 'z', r: 0.005});
    dark.cylinder([0, y, front - 0.002], 0.0335, 0.0045, {tilt: -90, seg: 32, edge: 0});
    m.slot('rings').cylinder([0, y, front + 0.001], 0.0085, 0.013, {tilt: -90, seg: 18, edge: 0.001});
    for (const i of range(3)) { const a = (i * TAU) / 3 + 0.5; m.group({at: [0, y, front + 0.002], roll: (-a * 180) / Math.PI}, () => m.slot('rings').box([0.01, -0.0035, 0.002], [0.022, 0.007, 0.004], SHARP)); c.cylinder([Math.cos(a) * 0.0185, y + Math.sin(a) * 0.0185, front + 0.001], 0.0068, 0.012, {tilt: -90, seg: 14, edge: 0.001}); }
    m.slot('window', {glass: true}).cylinder([0, y, front + 0.0015], 0.035, d / 2 - front - 0.0015, {tilt: -90, seg: 32, edge: 0.003});
    // the hose goes in, round over the rollers, and out again
    const z = front + 0.0075, r = 0.0275, bow = range(13).map((i): V3 => { const a = Math.PI + (i * -Math.PI) / 12; return [Math.cos(a) * r, y + Math.sin(a) * r, z]; });
    m.slot('hose').tube([[-DOSE, 0, z], [-DOSE, y - 0.006, z], ...bow, [DOSE, y - 0.006, z], [DOSE, 0, z]], 0.0036, {sides: 8});
    led(m, Boolean(p.on)).cylinder([w / 2 - 0.014, h - 0.011, front - 0.0006], 0.0028, 0.0016, {tilt: -90, seg: 10, edge: 0.0004});
    return m;
}
const DOSE = 0.0275;

/** A small meter on the wall with its two probes in a holder below it. */
function waterProbe({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), low = 0.062, back = -d / 2, front = d / 2 - 0.016, z = 0.014;
    c.extrude([0, (low + h) / 2, (back + front) / 2], rectOutline(w, h - low, 0.008), front - back, {axis: 'z', r: 0.004});
    own(m, 'panel', HOLE).extrude([0, low + 0.045, front - 0.001], rectOutline(w - 0.016, 0.052, 0.005), 0.003, {axis: 'z', r: 0.0008});
    display(m, true).box([-0.008, low + 0.0255, front + 0.0007], [0.058, 0.039, 0.0008], SHARP);
    // two readings under each other, each with the mark of its probe
    for (const [k, id] of ['red', 'blue'].entries()) {
        const y = low + 0.0475 - k * 0.018;
        m.slot(id).box([-0.03, y + 0.0005, front + 0.0013], [0.005, 0.01, 0.0005], SHARP);
        const ink = own(m, 'ink', HOLE), [a, b] = k ? [ZERO, SIX] : [SIX, THREE];
        digit(m, [-0.013, y, front + 0.0013], a, 0.55, ink);
        ink.box([-0.0075, y - 0.0003, front + 0.0013], [0.0016, 0.0016, 0.0005], SHARP);
        digit(m, [-0.002, y, front + 0.0013], b, 0.55, ink);
    }
    led(m, true).cylinder([0.033, low + 0.058, front + 0.0001], 0.0026, 0.002, {tilt: -90, seg: 10, edge: 0.0004});
    // the holder
    c.box([0, 0.036, back + 0.003], [0.07, low - 0.03, 0.006], {r: 0.002}).box([0, 0.036, (back + z) / 2 + 0.006], [0.07, 0.007, z - back + 0.012], {r: 0.002});
    for (const [k, id] of ['red', 'blue'].entries()) {
        const x = k ? 0.019 : -0.019;
        m.slot('dark').cylinder([x, 0.03, z], 0.0078, 0.026, {seg: 16, edge: 0.001}).cylinder([x, 0.055, z], 0.0035, 0.009, {seg: 10, edge: 0});
        m.slot(id).lathe([x, 0.044, z], [[0.007, 0], [0.0088, 0], [0.0088, 0.006], [0.007, 0.006]], {seg: 16, crease: 30});
        m.slot('tip', {glass: true}).lathe([x, 0, z], [[0, 0], [0.003, 0.0008], [0.0055, 0.005], [0.0055, 0.031], [0, 0.031]], {seg: 14, crease: 50});
        m.slot('steel').cylinder([x, 0.006, z], 0.002, 0.026, {seg: 8, edge: 0});
    }
    return m;
}

// ---- the types ----

const plantsAt = (p: Params): boolean => p.plants === 'lettuce' || p.plants === 'seedlings';
export const techPool: ItemType[] = [
    thing({
        id: 'pool-skimmer', name: {de: 'Skimmer', en: 'Pool skimmer'}, keywords: ['oberflächenabsauger', 'schwimmbad', 'ansaugung', 'beckenrand', 'swimming pool', 'surface skimmer'],
        size: {w: 0.2, d: 0.25, h: 0.3}, elevation: -0.296, ...still,
        slots: [slot('body', 'Gehäuse', 'Body', WHITE), slot('lid', 'Deckel', 'Lid', plastic('#e3e6e4')), slot('flap', 'Klappe', 'Flap', plastic('#c3d3da')), slot('steel', 'Schrauben', 'Screws', metal('steel')), slot('dark', 'Öffnungen', 'Openings', HOLE)],
        make: skimmer,
        symbol: ({w, d}) => new Plan().body(rectPath(0, d / 4 + 0.02, w * 0.84, d / 2 - 0.04), ellipsePath(0, -0.02, w / 2)).line(ellipsePath(0, -0.02, 0.083), linePath([-w / 2, d / 2 - 0.005], [w / 2, d / 2 - 0.005])).paths,
        tech: {role: 'store', media: ['garden'], equipment: 'pool-skimmer', meets: 'pool', ports: ({d}) => [OUT([0, 0.05, -d / 2], 'Zur Pumpe', 'To the pump')]},
    }),
    thing({
        id: 'pool-inlet', name: {de: 'Einlaufdüse', en: 'Pool inlet'}, keywords: ['einströmdüse', 'düse', 'rücklauf', 'schwimmbad', 'beckenwand', 'swimming pool', 'return jet', 'nozzle'],
        size: {w: 0.06, d: 0.05, h: 0.06}, elevation: -0.3, ...still,
        slots: [slot('body', 'Blende', 'Flange', WHITE), slot('ball', 'Düse', 'Nozzle', plastic('#d5dcdd')), slot('steel', 'Schrauben', 'Screws', metal('steel')), slot('dark', 'Öffnung', 'Opening', HOLE)],
        make: inlet,
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w * 0.55, d), rectPath(0, d / 2 - 0.007, w, 0.014)).line(linePath([-0.008, d / 2], [0, d / 2 - 0.012], [0.008, d / 2])).paths,
        tech: {role: 'store', media: ['garden'], equipment: 'pool-inlet', meets: 'pool', ports: ({d, h}) => [IN([0, h / 2, -d / 2], 'Vom Filter', 'From the filter')]},
    }),
    thing({
        id: 'pool-pump', name: {de: 'Poolpumpe', en: 'Pool pump'}, keywords: ['filterpumpe', 'umwälzpumpe', 'schwimmbadpumpe', 'pumpe', 'vorfilter', 'swimming pool', 'filter pump'],
        size: {w: 0.55, d: 0.25, h: 0.3}, ...still, params: [flag('on', 'Läuft', 'Running', false)], shown: {on: true},
        slots: [slot('case', 'Motor', 'Motor', plastic('#45525a')), slot('housing', 'Pumpengehäuse', 'Pump housing', BLACK), slot('rings', 'Verschraubungen', 'Unions', BLUE), slot('window', 'Klarer Deckel', 'Clear lid', plain('glass')), slot('basket', 'Korb', 'Basket', WHITE), slot('dark', 'Fuß und Öffnungen', 'Base and openings', HOLE), slot('steel', 'Schrauben', 'Screws', metal('steel'))],
        make: poolPump,
        symbol: ({w, d}) => new Plan().body(rectPath(-0.145, 0, 0.26, 0.14, 0.02), rectPath(0.02, 0, 0.09, 0.18, 0.02), rectPath(w / 2 - 0.035, 0, 0.07, 0.07), ellipsePath(0.16, 0, 0.095)).line(ellipsePath(0.16, 0, 0.076), ellipsePath(PRESSURE, 0, 0.031), rectPath(-0.17, 0, 0.05, d), rectPath(0.02, 0, 0.05, d)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'pump', gate: 'on', pump: true, ports: ({w, h}) => [IN([w / 2, SUCTION, 0], 'Saugseite', 'Suction side'), OUT([PRESSURE, h, 0], 'Druckseite', 'Pressure side')]},
    }),
    thing({
        id: 'sand-filter', name: {de: 'Sandfilter', en: 'Sand filter'}, keywords: ['sandfilteranlage', 'filterkessel', 'filteranlage', 'schwimmbad', 'mehrwegeventil', 'swimming pool', 'pool filter', 'multiport valve'],
        size: {w: 0.5, d: 0.5, h: 0.8}, ...still,
        slots: [slot('tank', 'Kessel', 'Tank', plastic('#6d93a8')), slot('valve', 'Ventil', 'Valve', BLACK), slot('lever', 'Hebel', 'Lever', plastic('#e3e6e4')), slot('knobs', 'Verschraubungen', 'Unions and knobs', BLUE), slot('window', 'Schauglas', 'Sight glass', plain('glass')), slot('dark', 'Fuß und Klemmring', 'Base and clamp', HOLE), slot('steel', 'Schrauben', 'Screws', metal('steel'))],
        make: sandFilter,
        symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2), rectPath(0, 0, 0.35, 0.062)).soft(ellipsePath(0, 0, 0.1)).line(rectPath(0, 0.05, 0.03, 0.14, 0.01)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'filter', ports: () => [IN([-0.175, VALVE, 0], 'Von der Pumpe', 'From the pump'), OUT([0.175, VALVE, 0], 'Zum Becken', 'To the pool')]},
    }),
    thing({
        id: 'nutrient-tank', name: {de: 'Nährstofftank', en: 'Nutrient tank'}, keywords: ['nährlösung', 'naehrstofftank', 'hydroponik', 'behälter', 'vorratstank', 'wassertank', 'hydroponics', 'reservoir'],
        size: {w: 0.6, d: 0.4, h: 0.38}, ...still, params: [flag('lid', 'Deckel offen', 'Lid open', false)],
        sizes: ([[0.6, 0.4, 0.38], [0.45, 0.35, 0.3], [0.8, 0.5, 0.41]] as const).map(([w, d, h]) => ({label: `${tankHolds({w, d, h})} l`, size: {w, d, h}})),
        slots: [slot('body', 'Behälter', 'Container', plastic('#3b4246', 'matt')), slot('lid', 'Deckel', 'Lid', plastic('#56616a', 'matt')), slot('sign', 'Zeichen', 'Sign', plastic('#8cc152')), slot('scale', 'Füllstandsstreifen', 'Level strip', plastic('#dde6d6')), slot('rings', 'Anschlüsse', 'Connections', plastic('#8b9499')), slot('solution', 'Nährlösung', 'Nutrient solution', plain('glass', '#8fc283')), slot('dark', 'Skala und Öffnungen', 'Scale and openings', HOLE)],
        make: nutrientTank, facts: s => held(tankHolds(s)),
        symbol: s => { const {w} = s, t = tub(s), back = t.z - t.d / 2; return new Plan().body(rectPath(0, t.z, w, t.d, 0.04)).line(linePath([-w / 2, back + STRIP], [w / 2, back + STRIP]), ellipsePath(-w * 0.3, back + STRIP / 2, 0.022), ellipsePath(0, back + STRIP / 2, 0.022), rectPath(w * 0.36, s.d / 2 - 0.008, 0.03, 0.016)).paths; },
        tech: {
            role: 'store', media: ['garden'], equipment: 'tank', ports: s => [IN([-s.w * 0.3, s.h, tub(s).z - tub(s).d / 2 + STRIP / 2], 'Rücklauf', 'Return'), OUT([s.w * 0.36, TAP, s.d / 2])],
            tank: s => ({litres: tankHolds(s), body: {at: [0, WALL, tub(s).z], size: inTank(s)}, top: [0, s.h, 0]}),
        },
    }),
    thing({
        id: 'grow-channel', name: {de: 'Pflanzrinne', en: 'Grow channel'}, keywords: ['hydroponik', 'growanlage', 'nft', 'anbaurinne', 'salat', 'kräuter', 'anzucht', 'hydroponics', 'lettuce', 'gully'],
        size: {w: 1.2, d: WIDE, h: STAND}, min: {w: 0.6}, max: {w: 3}, resize: {w: true, d: false, h: false}, params: [PLANTS, flag('stand', 'Mit Gestell', 'On a stand', true)],
        resized: (s, from, to) => (from.stand === to.stand ? s : {w: s.w, ...(to.stand ? {d: WIDE, h: STAND} : CHANNEL)}),
        slots: [slot('channel', 'Rinne', 'Channel', plastic('#f0f2ef')), slot('ends', 'Endkappen', 'End caps', plastic('#7f8c92')), slot('pots', 'Töpfe', 'Pots', BLACK), ...GROWN, slot('fittings', 'Anschlüsse', 'Connections', plastic('#8b9499')), slot('stand', 'Gestell', 'Stand', FRAME), slot('dark', 'Füße und Löcher', 'Feet and holes', HOLE)],
        make: growChannel,
        symbol: ({w}, p) => new Plan().body(rectPath(0, 0, w, CHANNEL.d, 0.01)).line(...places(w).map(x => ellipsePath(x, 0, 0.029))).soft(...(plantsAt(p) ? places(w).map(x => ellipsePath(x, 0, p.plants === 'lettuce' ? 0.085 : 0.045)) : [])).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'grow-bed', ports: ({w, h}) => { const y = h - CHANNEL.h + 0.015 + PROFILE * 0.45, drop = fall(w); return [IN([-w / 2, y, 0]), OUT([w / 2, y - drop, 0], 'Ablauf', 'Drain')]; }},
    }),
    thing({
        id: 'grow-table', name: {de: 'Ebbe-Flut-Tisch', en: 'Flood table'}, keywords: ['hydroponik', 'growanlage', 'fluttisch', 'pflanztisch', 'anzucht', 'salat', 'hydroponics', 'ebb and flow', 'lettuce'],
        size: {w: 1.2, d: 0.6, h: STAND}, min: {w: 0.6, d: 0.4}, max: {w: 2.4, d: 1.2}, resize: {w: true, d: true, h: false}, params: [PLANTS, flag('stand', 'Mit Gestell', 'On a stand', true)],
        resized: (s, from, to) => (from.stand === to.stand ? s : {...s, h: to.stand ? STAND : TABLE}),
        slots: [slot('tray', 'Wanne', 'Tray', plastic('#e6e9e5')), slot('solution', 'Nährlösung', 'Nutrient solution', plain('water', '#7fa67c')), slot('pots', 'Töpfe', 'Pots', BLACK), ...GROWN, slot('fittings', 'Anschlüsse', 'Connections', plastic('#8b9499')), slot('stand', 'Gestell', 'Stand', FRAME), slot('dark', 'Füße', 'Feet', HOLE)],
        make: growTable, facts: s => held(Math.round(volume(tableHolds(s)))),
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d, 0.04)).line(rectPath(0, 0, w - 0.05, d - 0.05, 0.025), ...[-1, 1].map(s => ellipsePath(s * (w / 2 - FITTING), -d / 2 + FITTING, 0.022)))
            .soft(...(plantsAt(p) ? columns(w).flatMap(x => rows(d).filter(z => Math.abs(x) <= w / 2 - FITTING - 0.075 || z >= -d / 2 + FITTING + 0.075).map(z => ellipsePath(x, z, p.plants === 'lettuce' ? 0.09 : 0.058))) : [])).paths,
        tech: {
            role: 'pass', media: ['garden'], equipment: 'grow-bed',
            ports: ({w, d, h}) => [IN([-w / 2 + FITTING, h - TRAY - 0.045, -d / 2 + FITTING]), OUT([w / 2 - FITTING, h - TRAY - 0.045, -d / 2 + FITTING], 'Ablauf', 'Drain')],
            tank: s => ({litres: Math.round(volume(tableHolds(s))), body: {at: [0, s.h - TRAY + 0.012, 0], size: tableHolds(s)}, top: [0, s.h, 0]}),
        },
    }),
    thing({
        id: 'submersible-pump', name: {de: 'Tauchpumpe', en: 'Submersible pump'}, keywords: ['umwälzpumpe', 'pumpe', 'zisternenpumpe', 'hydroponik', 'nährlösung', 'tankpumpe', 'immersion pump', 'hydroponics', 'sump pump'],
        size: {w: 0.1, d: 0.1, h: 0.12}, ...still, params: [flag('on', 'Läuft', 'Running', false)],
        slots: [slot('case', 'Gehäuse', 'Case', BLUE), slot('foot', 'Ansaugkorb', 'Strainer', BLACK), slot('nozzle', 'Schlauchanschluss', 'Hose connection', plastic('#d9dedf')), slot('dark', 'Kabel und Öffnungen', 'Cable and openings', HOLE)],
        make: submersible, symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2 - 0.002)).line(ellipsePath(0, 0, 0.0165), ellipsePath(0, 0, 0.0085)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'pump', gate: 'on', pump: true, meets: 'tank', ports: ({h}) => [OUT([0, h, 0], 'Druckseite', 'Pressure side')]},
    }),
    thing({
        id: 'pool-heat-pump', name: {de: 'Pool-Wärmepumpe', en: 'Pool heat pump'}, keywords: ['poolheizung', 'wärmepumpe', 'waermepumpe', 'schwimmbad', 'heizung', 'swimming pool', 'pool heater'],
        size: {w: 0.9, d: 0.35, h: 0.6}, ...still, params: [ON], shown: {on: true},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#dfe2e0')), slot('fan', 'Lüfterrad', 'Fan', plastic('#4a5358')), slot('sign', 'Zeichen', 'Sign', plastic('#e08a2e')), slot('rings', 'Verschraubungen', 'Unions', BLUE), slot('dark', 'Gitter und Füße', 'Grille and feet', HOLE)],
        make: poolHeatPump, symbol: ({w, d}) => new Plan().body(rectPath(-0.0225, -0.006, w - 0.045, d - 0.02, 0.015), ...[-1, 1].map(s => rectPath(w / 2 - 0.02, s * 0.05, 0.04, 0.05))).line(ellipsePath(-0.14, -0.006, 0.12), linePath([-0.37, d / 2 - 0.03], [0.09, d / 2 - 0.03])).paths,
        tech: {role: 'pass', media: ['garden', 'power'], equipment: 'heat-pump', ports: ({w, d}) => [IN([w / 2, HEAT_Y[0], 0.05], 'Vom Filter', 'From the filter'), OUT([w / 2, HEAT_Y[1], -0.05], 'Zum Becken', 'To the pool'), FEED([w / 2 - 0.095, 0.1, -d / 2])]},
    }),
    thing({
        id: 'dosing-unit', mount: 'wall', elevation: 1.1, name: {de: 'Dosieranlage', en: 'Dosing unit'}, keywords: ['ph', 'chlor', 'dosierung', 'dosierstation', 'wasserpflege', 'schwimmbad', 'swimming pool', 'chlorine', 'water treatment'],
        size: {w: 0.3, d: 0.12, h: 0.4}, ...still, params: [ON], shown: {on: true},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e6e9e8')), slot('canister', 'Kanister links', 'Left canister', plastic('#e9e6da')), slot('canister2', 'Kanister rechts', 'Right canister', plastic('#dfe7ec')), slot('red', 'Zeichen links', 'Left marks', plastic('#c8372d')), slot('blue', 'Zeichen rechts', 'Right marks', BLUE), slot('hose', 'Schläuche', 'Hoses', plastic('#c3d3da')), slot('window', 'Pumpendeckel', 'Pump covers', plain('glass')), slot('dark', 'Pumpen und Anschlüsse', 'Pumps and connections', HOLE)],
        make: dosingUnit, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...[-1, 1].flatMap(s => [rectPath(s * 0.072, 0.004, 0.12, 0.088, 0.012), ellipsePath(s * 0.072 - 0.022, 0.004, 0.02)])).paths,
        tech: {role: 'source', media: ['garden'], equipment: 'dosing-pump', gate: 'on', pump: true, ports: ({w}) => [port('out1', 'garden', [-w / 2, 0.25, 0], 'pH-Mittel', 'pH agent'), port('out2', 'garden', [w / 2, 0.25, 0], 'Chlor', 'Chlorine')]},
    }),
    thing({
        id: 'salt-chlorinator', mount: 'wall', elevation: 1.1, name: {de: 'Salzelektrolyse', en: 'Salt chlorinator'}, keywords: ['salzwasser', 'chlor', 'elektrolyse', 'elektrolysezelle', 'wasserpflege', 'schwimmbad', 'salt water', 'swimming pool', 'electrolysis'],
        size: {w: 0.25, d: 0.12, h: 0.35}, ...still, params: [ON], shown: {on: true},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e6e9e8')), slot('sign', 'Zeichen', 'Sign', BLUE), slot('rings', 'Verschraubungen', 'Unions', BLUE), slot('window', 'Zelle', 'Cell', plain('glass')), slot('dark', 'Anschlüsse', 'Connections', HOLE)],
        make: chlorinator, symbol: ({w, d}) => new Plan().body(rectPath(0, -0.003, w - 0.02, d - 0.006, 0.01)).line(rectPath(0, 0, w, 0.05), ...[-1, 1].map(s => rectPath(s * 0.094, 0, 0.028, 0.076))).paths,
        tech: {role: 'pass', media: ['garden', 'power'], equipment: 'salt-chlorinator', ports: ({w, d}) => [IN([-w / 2, CELL, 0], 'Vom Filter', 'From the filter'), OUT([w / 2, CELL, 0], 'Zum Becken', 'To the pool'), FEED([-0.06, 0.14, -d / 2])]},
    }),
    {
        ...thing({
            id: 'solar-absorber', name: {de: 'Solarabsorber', en: 'Solar absorber'}, keywords: ['poolheizung', 'solarheizung', 'absorbermatte', 'solarmatte', 'schwimmbad', 'dach', 'pool heating', 'solar mat', 'roof'],
            size: {w: 3, d: 1.2, h: PANEL}, min: {w: 0.6, d: 0.1, h: PANEL}, max: {w: 8, d: 5, h: 5},
            sizes: ([[3, 1.2], [3, 2.4], [6, 1.2]] as const).map(([w, d]) => ({label: {de: `${w} × ${d.toLocaleString('de-DE', {minimumFractionDigits: 2})} m`, en: `${w} × ${d.toFixed(2)} m`}, size: {w, d, h: PANEL}})),
            slots: [slot('mat', 'Matte', 'Mat', plain('rubber', '#1d2023')), slot('strap', 'Spannbänder', 'Straps', plastic('#4a5358')), slot('fittings', 'Anschlüsse', 'Connections', BLUE)],
            facts: ({w, d, h}) => { const v = w * leaning(d, h).length; return [{id: 'area', label: {de: 'Fläche', en: 'Area'}, value: {de: `${v.toLocaleString('de-DE', {maximumFractionDigits: 1})} m²`, en: `${v.toLocaleString('en-GB', {maximumFractionDigits: 1})} m²`}}]; },
            make: absorber, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...[-1, 1].map(s => linePath([s * (w / 2 - 0.036), -d / 2], [s * (w / 2 - 0.036), d / 2])), ...range(9).map(i => linePath([-w / 2 + 0.036, ((i + 1) / 10 - 0.5) * d], [w / 2 - 0.036, ((i + 1) / 10 - 0.5) * d]))).paths,
            // cold water in at the lower corner, warm water out at the upper one opposite
            tech: {role: 'pass', media: ['garden'], equipment: 'solar-absorber', ports: ({w, d, h}) => [IN([-w / 2 + 0.018, Math.min(h, 0.018), d / 2 - 0.004], 'Vom Filter', 'From the filter'), OUT([w / 2 - 0.018, Math.max(0, h - 0.018), -d / 2 + 0.004], 'Zum Becken', 'To the pool')]},
        }),
        onRoof: true,
    },
    thing({
        id: 'pool-above-ground', name: {de: 'Aufstellpool', en: 'Above-ground pool'}, keywords: ['schwimmbecken', 'schwimmbad', 'stahlwandpool', 'planschbecken', 'rundpool', 'baden', 'swimming pool', 'paddling pool', 'frame pool'],
        size: {w: 3.66, d: 3.66, h: 0.9}, min: {w: 2, d: 2, h: 0.5}, max: {w: 7.5, d: 5.5, h: 1.5}, params: [flag('ladder', 'Mit Leiter', 'With a ladder', true)],
        sizes: ([[3.05, 3.05, 0.76], [3.66, 3.66, 0.9], [4.57, 4.57, 1.07], [5.5, 3.66, 1.2]] as const).map(([w, d, h]) => ({label: {de: w === d ? `Ø ${w.toFixed(2).replace('.', ',')} m` : 'Oval', en: w === d ? `Ø ${w.toFixed(2)} m` : 'Oval'}, size: {w, d, h}})),
        slots: [slot('wall', 'Wand', 'Wall', painted('#8fa3ad')), slot('rail', 'Rand und Stützen', 'Rim and posts', plastic('#dfe3e2')), slot('liner', 'Folie', 'Liner', plastic('#4f9fbe')), slot('water', 'Wasser', 'Water', {material: 'water', color: '#4fb0c4'}), slot('ladder', 'Leiter', 'Ladder', metal('steel')), slot('fittings', 'Anschlüsse', 'Connections', plastic('#3a4246')), slot('dark', 'Öffnungen', 'Openings', HOLE)],
        make: standingPool, facts: s => held(poolHolds(s)),
        symbol: ({w, d}, p) => { const k = Math.SQRT1_2, x = k * (w / 2 - 0.03), y = k * (d / 2 - 0.03), t = (a: number, b: number): P2 => [x + k * (a - b), y + k * (a + b)]; return new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).soft(ellipsePath(0, 0, w / 2 - RAIL - 0.02, d / 2 - RAIL - 0.02)).line(...(p.ladder ? [-0.22, 0.22].map(q => linePath(t(-0.26, q), t(0.34, q))).concat([-0.2, 0.05, 0.2, 0.32].map(a => linePath(t(a, -0.22), t(a, 0.22)))) : [])).paths; },
        tech: {
            role: 'store', media: ['garden'], equipment: 'pool',
            ports: s => [IN([POOL_IN, s.h * 0.62, poolBack(s, POOL_IN)], 'Vom Filter', 'From the filter'), OUT([POOL_OUT, s.h * 0.34, poolBack(s, POOL_OUT)], 'Zur Pumpe', 'To the pump')],
            // the largest box of its height within the round wall would leave a third of the water out: it is as large as the pool, like a barrel's
            tank: s => ({litres: poolHolds(s), body: {at: [0, 0.015, 0], size: [s.w - 2 * POOL_WALL, s.h - 0.05, s.d - 2 * POOL_WALL]}, top: [0, s.h, 0]}),
        },
    }),
    thing({
        id: 'grow-tower', name: {de: 'Pflanzturm', en: 'Grow tower'}, keywords: ['hydroponik', 'growanlage', 'vertikal', 'erdbeeren', 'kräuter', 'salat', 'anzucht', 'hydroponics', 'vertical garden', 'lettuce'],
        size: {w: 0.5, d: 0.5, h: 1.6}, ...still, params: [PLANTS],
        slots: [slot('tub', 'Wanne', 'Tub', plastic('#56616a', 'matt')), slot('lid', 'Deckel', 'Lids', plastic('#7f8c92')), slot('column', 'Säule', 'Column', plastic('#f0f2ef')), ...GROWN, slot('fittings', 'Anschlüsse', 'Connections', plastic('#8b9499')), slot('dark', 'Öffnungen', 'Openings', HOLE)],
        make: growTower, facts: s => held(Math.round(volume(towerHolds(s)) / 5) * 5),
        symbol: ({w}, p) => new Plan().body(ellipsePath(0, 0, w / 2)).line(ellipsePath(0, 0, 0.075)).soft(...range(6).map(i => ellipsePath(Math.cos((i * TAU) / 6) * 0.13, Math.sin((i * TAU) / 6) * 0.13, plantsAt(p) ? 0.07 : 0.036))).paths,
        tech: {
            role: 'pass', media: ['garden'], equipment: 'grow-bed', ports: ({w}) => [IN([-w / 2, 0.2, 0]), OUT([w / 2, 0.05, 0], 'Ablauf', 'Drain')],
            tank: s => ({litres: Math.round(volume(towerHolds(s)) / 5) * 5, body: {at: [0, 0.01, 0], size: towerHolds(s)}, top: [0, s.h, 0]}),
        },
    }),
    thing({
        id: 'grow-tent', name: {de: 'Anzuchtzelt', en: 'Grow tent'}, keywords: ['growbox', 'gewächszelt', 'pflanzzelt', 'anzucht', 'hydroponik', 'indoor', 'propagation tent', 'hydroponics', 'grow box'],
        size: {w: 1.2, d: 1.2, h: 2}, min: {w: 0.6, d: 0.6, h: 1.2}, max: {w: 3, d: 3, h: 2.4}, params: [flag('open', 'Vorn offen', 'Open in front', true)],
        sizes: ([[0.6, 0.6, 1.6], [0.8, 0.8, 1.6], [1.2, 1.2, 2], [2.4, 1.2, 2]] as const).map(([w, d, h]) => ({label: `${w * 100} × ${d * 100}`, size: {w, d, h}})),
        slots: [slot('cloth', 'Zeltstoff', 'Cloth', {material: 'fabric', color: '#2b2e31'}), slot('lining', 'Innenseite', 'Lining', plain('metal', '#d5dadc')), slot('frame', 'Gestänge', 'Poles', metal('steel'))],
        make: growTent, symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d)).line(rectPath(0, 0, w - 0.08, d - 0.08), ...(p.open ? [] : [linePath([-w / 2, d / 2 - 0.02], [w / 2, d / 2 - 0.02])])).dash(linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([w / 2, -d / 2], [-w / 2, d / 2])).paths,
        tech: {role: 'pass', media: ['air'], equipment: 'grow-tent', ports: s => [port('supply', 'air', intake(s), 'Zuluft', 'Supply air'), port('exhaust', 'air', exhaust(s), 'Abluft', 'Exhaust air')]},
    }),
    thing({
        id: 'plant-lamp', mount: 'ceiling', name: {de: 'Pflanzenleuchte', en: 'Plant lamp'}, keywords: ['pflanzenlampe', 'wachstumslampe', 'growlampe', 'anzucht', 'lampe', 'licht', 'led', 'grow light', 'grow lamp', 'hydroponics'],
        size: {w: 0.6, d: 0.6, h: 0.6}, min: {w: 0.2, d: 0.2, h: 0.03}, max: {w: 1.2, d: 1.2, h: 2.5},
        sizes: ([[0.6, 0.6, 0.6], [1, 0.3, 0.6], [0.3, 0.3, 0.6]] as const).map(([w, d, h]) => ({label: {de: `${w * 100} × ${d * 100}, abgehängt`, en: `${w * 100} × ${d * 100}, hanging`}, size: {w, d, h} as ItemSize})).concat([{label: {de: '60 × 60, an der Decke', en: '60 × 60, on the ceiling'}, size: {w: 0.6, d: 0.6, h: BOARD}}]),
        slots: [slot('case', 'Kühlkörper', 'Heat sink', FRAME), slot('light', 'Leuchtfläche', 'Light', {material: 'glass-frosted', color: '#fff3e6'}), slot('cord', 'Seile', 'Cords', plastic('#3a4246', 'matt')), slot('dark', 'Netzteil', 'Power unit', BLACK)],
        make: plantLamp, symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d, 0.02)).line(linePath([-w / 2, -d / 2], [w / 2, d / 2]), linePath([w / 2, -d / 2], [-w / 2, d / 2])).paths,
        light: () => [{position: [0, -0.05, 0], kind: 'point', power: 1.1, color: '#fff1e2'}],
        tech: {role: 'sink', media: ['power'], equipment: 'plant-lamp'},
    }),
    // what it presses into the solution belongs to the circle of that, so its hose is one of those and ends at the tank
    thing({
        id: 'air-pump', name: {de: 'Luftpumpe', en: 'Air pump'}, keywords: ['membranpumpe', 'belüfter', 'sauerstoff', 'luftstein', 'aquarium', 'hydroponik', 'aerator', 'air stone', 'hydroponics'],
        size: {w: 0.12, d: 0.08, h: 0.07}, ...still, params: [ON],
        slots: [slot('case', 'Gehäuse', 'Case', BLUE), slot('knob', 'Regler', 'Knob', plastic('#d9dedf')), slot('sign', 'Zeichen', 'Sign', plastic('#e9eff1')), slot('dark', 'Füße und Anschlüsse', 'Feet and connections', HOLE)],
        make: airPump, symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2 - 0.006)).line(ellipsePath(0.018, 0, 0.0105), linePath([-0.02, -d / 2 + 0.006], [-0.02, -d / 2])).paths,
        tech: {role: 'source', media: ['garden'], equipment: 'air-pump', gate: 'on', pump: true, ports: ({d}) => [OUT([-0.02, 0.018, -d / 2], 'Luftschlauch', 'Air hose')]},
    }),
    thing({
        id: 'dosing-pump', mount: 'wall', elevation: 1, name: {de: 'Dosierpumpe', en: 'Dosing pump'}, keywords: ['schlauchpumpe', 'peristaltikpumpe', 'dünger', 'nährstoffe', 'ph', 'hydroponik', 'peristaltic pump', 'fertiliser', 'hydroponics'],
        size: {w: 0.1, d: 0.08, h: 0.12}, ...still, params: [ON],
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e6e9e8')), slot('rings', 'Rotor', 'Rotor', BLUE), slot('window', 'Klarer Deckel', 'Clear cover', plain('glass')), slot('hose', 'Schlauch', 'Hose', plastic('#e3ddc8')), slot('dark', 'Pumpenkammer', 'Chamber', HOLE)],
        make: dosingPump, symbol: ({w, d}) => new Plan().body(rectPath(0, -0.011, w, d - 0.022, 0.005), rectPath(0, d / 2 - 0.012, 0.07, 0.024, 0.008)).line(...[-1, 1].map(s => ellipsePath(s * DOSE, d / 2 - 0.0145, 0.004))).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'dosing-pump', gate: 'on', pump: true, ports: ({d}) => [IN([-DOSE, 0, d / 2 - 0.0145], 'Aus der Flasche', 'From the bottle'), OUT([DOSE, 0, d / 2 - 0.0145])]},
    }),
    thing({
        id: 'water-probe', mount: 'wall', elevation: 1, name: {de: 'Sonde für pH und Leitwert', en: 'Probe for pH and EC'}, keywords: ['ph-messgerät', 'ec-messgerät', 'leitfähigkeit', 'messsonde', 'elektrode', 'sensor', 'nährlösung', 'pool', 'conductivity', 'ph meter', 'ec meter'],
        size: {w: 0.1, d: 0.06, h: 0.14}, ...still,
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e6e9e8')), slot('red', 'pH', 'pH', plastic('#c8372d')), slot('blue', 'Leitwert', 'EC', BLUE), slot('tip', 'Messspitzen', 'Tips', plain('glass')), slot('steel', 'Elektroden', 'Electrodes', metal('steel')), slot('dark', 'Sonden', 'Probes', HOLE)],
        make: waterProbe, symbol: ({w, d}) => new Plan().body(rectPath(0, -0.008, w, d - 0.016, 0.006)).line(...[-1, 1].map(s => ellipsePath(s * 0.019, 0.014, 0.008))).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'water-probe'},
    }),
];

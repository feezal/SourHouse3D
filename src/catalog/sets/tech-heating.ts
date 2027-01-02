// Gas and heating: gas entry and meter, boiler, tanks, manifolds. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-heating` (catalog/groups.ts).
// What takes one medium and gives another (a boiler) keeps in the sense of the lines: it both takes and gives, and drives what it gives.
import {Model, Plan, ellipseOutline, ellipsePath, linePath, metal, painted, plain, plastic, polyPath, rectOutline, rectPath, roundPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {BLUE, BRASS, COPPER, DARK, GAS_WALL, GAS_YELLOW, RED, STEEL, WALL, WHITE, ZINC, alongX, alongZ, choice, clamp, counter, fitting, flag, gauge, led, lever, number, own, port, portsIn, service, signInFront, slot, turning} from '../kit/services.ts';
import type {ItemSize, ItemType, Params, TechPort} from '../types.ts';
import type {V3} from '../../geom/mesh.ts';
import {PANEL, leaning, sizeAt} from '../../geom/on-roof.ts';

const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const FLAME = plain('plastic', '#4a9dff'), TIP = plain('plastic', '#ffb347');

const ENTRY: ItemSize = {w: 0.15, d: 0.2, h: 0.3};
function gasEntry(m: Model, p: Params): void {
    const back = -ENTRY.d / 2, z = back + GAS_WALL, y = 0.05;
    // out of the wall, up through the main cock and the pressure regulator
    own(m, 'seal', DARK).lathe([0, y, back], [[0, 0], [0.05, 0], [0.05, 0.007], [0.034, 0.013], [0, 0.013]], {tilt: -90, seg: 26});
    m.slot('pipe').tube(roundPath([[0, y, back + 0.004], [0, y, z], [0, 0.11, z]], 0.032, 6), 0.0165, {sides: 14});
    m.slot('body').cylinder([0, 0.078, z], 0.024, 0.016, {seg: 6}).sphere([0, 0.088, z], 0.0255, {seg: 18}).cylinder([0, 0.13, z], 0.024, 0.016, {seg: 6});
    alongZ(m, 'body', 0, 0.113, z + 0.02, z + 0.049, 0.0105, {seg: 6});
    lever(m, 'lever', [0, 0.113, z + 0.049], 0.074, 0, turning([0, 0.113, z + 0.049], -Math.PI / 2, p['open'] === true));
    // two shells bolted together, a spring in the dome in front
    const r = 0.213;
    m.slot('regulator').lathe([0, r, z - 0.04], [[0, 0], [0.03, 0], [0.058, 0.014], [0.066, 0.03], [0.075, 0.032], [0.075, 0.046], [0.066, 0.048], [0.05, 0.062], [0.026, 0.07], [0.022, 0.074], [0.022, 0.1], [0, 0.1]], {tilt: -90, seg: 32});
    own(m, 'dark', DARK).cylinder([0, r, z + 0.058], 0.0205, back + ENTRY.d - (z + 0.058), {tilt: -90, seg: 18, edge: 0.004});
    for (const i of range(8)) {
        const a = (i + 0.5) * Math.PI / 4;
        own(m, 'steel', STEEL).cylinder([Math.cos(a) * 0.0702, r + Math.sin(a) * 0.0702, z + 0.004], 0.0042, 0.006, {tilt: -90, seg: 6, edge: 0});
    }
    m.slot('body').cylinder([0, 0.272, z], 0.022, 0.016, {seg: 6});
    m.slot('pipe').cylinder([0, 0.284, z], 0.0135, 0.016, {seg: 14, edge: 0.0006});
}

const METER: ItemSize = {w: 0.33, d: 0.165, h: 0.24}, NOZZLE = 0.125;
function gasMeter(m: Model, p: Params): void {
    // two pressed shells and the seam between them
    for (const s of [-1, 1]) m.slot('case').extrude([0, 0.1, s * 0.036], rectOutline(0.316, 0.192, 0.05, 6), 0.072, {axis: 'z', r: 0.024, seg: 4});
    m.slot('case').extrude([0, 0.1, 0], rectOutline(0.33, 0.2, 0.052, 6), 0.008, {axis: 'z', r: 0.0015, seg: 1});
    for (const x of [-NOZZLE, NOZZLE]) {
        m.slot('case').cylinder([x, 0.185, 0], 0.024, 0.02, {top: 0.019, seg: 18, edge: 0});
        m.slot('body').cylinder([x, 0.202, 0], 0.0235, 0.024, {seg: 6});
        m.slot('pipe').cylinder([x, 0.224, 0], 0.0145, 0.016, {seg: 14, edge: 0.0006});
    }
    // the counter in the upper middle, a plate with a code below it
    m.slot('index').box([0, 0.122, 0.071], [0.15, 0.056, 0.019], {r: 0.005});
    counter(m, [0, 0.155, 0.081], 0.108, 0.02, 8, 3);
    own(m, 'paper', plain('plastic', '#f7f6f1')).box([0, 0.128, 0.0806], [0.108, 0.013, 0.0008], {r: 0}).box([0, 0.046, 0.0718], [0.09, 0.04, 0.001], {r: 0});
    for (const i of range(13)) own(m, 'dark', DARK).box([-0.036 + i * 0.006, 0.052, 0.0727], [i % 3 ? 0.0022 : 0.004, 0.018, 0.0003], {r: 0});
    own(m, 'arrow', plain('plastic', '#4b5054')).extrude([0, 0.205, 0], [[-0.03, -0.006], [0.008, -0.006], [0.008, -0.014], [0.03, 0], [0.008, 0.014], [0.008, 0.006], [-0.03, 0.006]], 0.001);
    // it hangs on a bracket
    for (const x of [-0.1, 0.1]) own(m, 'bracket', ZINC).box([x, 0.09, (-METER.d / 2 - 0.066) / 2], [0.03, 0.06, METER.d / 2 - 0.066], {r: 0});
    if (p['reader'] === true) {
        // it is pushed into the groove under the last wheel
        m.slot('reader').box([0.038, 0.096, 0.071], [0.058, 0.032, 0.022], {r: 0.004});
        m.slot('reader').tube([[0.038, 0.098, 0.074], [0.038, 0.03, 0.076], [0.05, 0.012, 0.07], [0.05, 0, 0.06]], 0.0022, {sides: 5});
        led(m, true).box([0.054, 0.108, 0.082], [0.008, 0.0035, 0.0006], {r: 0});
    }
}

/** A row of small flames in front of the soot of a window, about x. */
function flames(m: Model, x0: number, y: number, z: number, count: number): void {
    for (const i of range(count)) {
        const x = x0 + (i - (count - 1) / 2) * 0.0225, k = i % 2 ? 1 : 0.84, drop = (s: number): P2[] => [[-0.0085 * s, 0], [0.0085 * s, 0], [0.0078 * s, 0.012 * s], [0.0035 * s, 0.026 * s], [0, 0.05 * s], [-0.0035 * s, 0.026 * s], [-0.0078 * s, 0.012 * s]];
        m.slot('flame', {glow: true, finish: FLAME}).extrude([x, y, z], drop(k), 0.0008, {axis: 'z'});
        m.slot('flame', {glow: true, finish: TIP}).extrude([x, y + 0.012 * k, z + 0.0007], drop(k * 0.55), 0.0006, {axis: 'z'});
    }
}

/** the pipes under a boiler, from the left, as it is usual: where, and the ring that tells which is which */
const UNDER: [id: string, share: number, color: string][] = [['flow', -0.36, RED], ['hot', -0.18, RED], ['gas', 0, '#e0b400'], ['cold', 0.18, BLUE], ['return', 0.36, BLUE]];
const boilerZ = (d: number): number => -d / 2 + 0.06;
function boiler({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), y0 = 0.07, top = h - 0.055, front = d / 2 - 0.005, on = p['on'] === true, c = m.slot('case'), panel = y0 + 0.03;
    // rounded only in front, one sheet from the wall to the front
    c.extrude([0, y0, -0.0025], rectOutline(w, d - 0.005, [0.009, 0.009, 0.035, 0.035], 4), top - y0, {r: 0.006, seg: 2});
    // the flue goes up: one pipe in the other
    m.slot('flue').cylinder([0, top - 0.004, -d / 2 + 0.13], 0.066, 0.014, {seg: 24, edge: 0}).lathe([0, top + 0.008, -d / 2 + 0.13], [[0.05, 0], [0.05, 0.047], [0.047, 0.047], [0.047, 0.01], [0.031, 0.01], [0.031, 0.047], [0.028, 0.047], [0.028, 0.004], [0, 0.004]], {seg: 22});
    // the flap with display and knobs
    own(m, 'dark', DARK).box([0, panel + 0.105, front - 0.0005], [w * 0.86, 0.0025, 0.0016], {r: 0});
    m.slot('panel').extrude([0, panel + 0.05, front + 0.0005], rectOutline(w * 0.8, 0.078, 0.012, 4), 0.004, {axis: 'z', r: 0.001, seg: 1});
    m.slot('screen', {glow: true}).box([0, panel + 0.026, front + 0.002], [w * 0.26, 0.048, 0.0014], {r: 0});
    for (const [i, x, wide] of [[0, -0.05, 0.03], [1, -0.05, 0.02], [2, 0.03, 0.045]] as const) own(m, 'digit', plain('plastic', '#dff1ff')).box([w * x * 1.4, panel + (i === 1 ? 0.036 : 0.052), front + 0.0033], [wide, 0.0045, 0.0004], {r: 0});
    for (const s of [-1, 1]) {
        const x = s * w * 0.28, a = s * 35 * Math.PI / 180;
        m.slot('knob').cylinder([x, panel + 0.05, front], 0.021, 0.005, {tilt: -90, edge: 0.0015, seg: 20});
        own(m, 'needle', DARK).bar([[x, panel + 0.05, front + 0.0049], [x + Math.sin(a) * 0.017, panel + 0.05 + Math.cos(a) * 0.017, front + 0.0049]], 0.003, 0.0006);
    }
    // the window one sees the burner through
    const fy = y0 + (top - y0) * 0.56, [fw, fh] = [0.15, 0.076];
    m.slot('panel').extrude([0, fy, front + 0.0015], rectOutline(fw + 0.026, fh + 0.026, 0.028, 5), 0.007, {axis: 'z', r: 0.0015, seg: 1, holes: [rectOutline(fw, fh, 0.018, 5)]});
    own(m, 'soot', plain('plastic', '#0d0e10')).box([0, fy - fh / 2, front - 0.0002], [fw, fh, 0.001], {r: 0});
    if (on) flames(m, 0, fy - fh / 2 + 0.006, front + 0.001, 6);
    led(m, on).cylinder([w * 0.36, panel + 0.05, front + 0.0018], 0.0035, 0.0014, {tilt: -90, edge: 0, seg: 12});
    for (const [id, x, color] of UNDER) {
        const big = id === 'flow' || id === 'return', at: V3 = [x * w, 0, boilerZ(d)];
        m.slot(id === 'gas' ? 'gas' : 'pipe').cylinder(at, big ? 0.0115 : 0.0095, y0 + 0.004, {seg: 12, edge: 0});
        own(m, 'nut', BRASS).cylinder([at[0], 0.04, at[2]], big ? 0.0195 : 0.0165, 0.016, {seg: 6});
        own(m, `ring-${id}`, plain('plastic', color)).cylinder([at[0], 0.024, at[2]], big ? 0.014 : 0.012, 0.009, {seg: 12, edge: 0});
    }
    return m;
}
const boilerPorts = ({w, d}: ItemSize): TechPort[] => {
    const at = (id: string): V3 => [UNDER.find(u => u[0] === id)![1] * w, 0, boilerZ(d)];
    return [
        port('gas', 'gas', at('gas'), 'Gas', 'Gas'), port('flow', 'heat', at('flow'), 'Heizung Vorlauf', 'Heating flow'), port('return', 'heat', at('return'), 'Heizung Rücklauf', 'Heating return'),
        port('cold', 'water', at('cold'), 'Kaltwasser', 'Cold water'), port('hot', 'water', at('hot'), 'Warmwasser', 'Hot water'),
    ];
};

/** insulation all round, feet and lid; the rest holds water */
const INSULATION = 0.06;
const inner = ({w, d, h}: ItemSize): {w: number; d: number; h: number; y: number} => ({w: w - 2 * INSULATION, d: d - 2 * INSULATION, h: h - 0.24, y: 0.1});
const litresOf = (s: ItemSize): number => { const i = inner(s); return Math.round(Math.PI / 4 * i.w * i.d * i.h * 1000 / 10) * 10; };
const HOT: [string, number, number, string][] = [['cold', -0.27, 0, BLUE], ['return', -0.1, 0, BLUE], ['flow', 0.1, 0, RED], ['hot', 0.27, 0, RED]];
/** a buffer has its pipes at the sides behind: the source on the left, the house on the right */
const SIDE: [string, number, number, string][] = [['in-flow', -1, 0.8, RED], ['in-return', -1, 0.16, BLUE], ['out-flow', 1, 0.8, RED], ['out-return', 1, 0.16, BLUE]];
const sideAt = ({w, d, h}: ItemSize, s: number, k: number, out: number): V3 => [s * (w / 2 * 0.72 + out * 0.7), h * k, -(d / 2 * 0.72 + out * 0.7)];
/** gauges and flange stand out in front of the jacket by this much, twice */
const OUT = 0.009;
function tank(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), r = w / 2, squash = (d - 2 * OUT) / w, buffer = p['kind'] === 'buffer', up = buffer ? 0 : 0.05, top = h - up, c = m.slot('case');
    for (const i of range(3)) { const a = Math.PI / 2 + i * 2.0944; own(m, 'foot', DARK).cylinder([Math.cos(a) * r * 0.7, 0, Math.sin(a) * r * 0.7 * squash - OUT], 0.022, 0.03, {seg: 12}); }
    own(m, 'dark', DARK).lathe([0, 0.022, -OUT], [[0, 0], [r * 0.95, 0], [r * 0.95, 0.03], [0, 0.03]], {seg: 40, squash});
    c.lathe([0, 0.045, -OUT], [[0, 0], [r - 0.012, 0], [r, 0.012], [r, top - 0.11], [r - 0.006, top - 0.1], [0, top - 0.1]], {seg: 44, squash});
    m.slot('lid').lathe([0, top - 0.06, -OUT], [[0, 0], [r, 0], [r, 0.02], [r - 0.012, 0.04], [r * 0.8, 0.056], [0, 0.06]], {seg: 44, squash});
    // where the jacket is closed
    own(m, 'seam', plastic('#83898c', 'matt')).box([-r * 0.5, 0.06, r * squash * 0.866 - OUT - 0.001], [0.005, top - 0.135, 0.004], {r: 0, turn: 30});
    const front = d / 2 - 2 * OUT;
    if (buffer) {
        for (const k of [0.2, 0.42, 0.64, 0.84]) gauge(m, [0, h * k, front - 0.004], Math.min(0.036, r * 0.14), 0.02, 130 - k * 110);
        for (const [, s, k, color] of SIDE) {
            const a = sideAt(size, s, k, -0.02), b = sideAt(size, s, k, 0.03), e = sideAt(size, s, k, 0.055);
            own(m, `ring-${color === RED ? 'red' : 'blue'}`, plain('plastic', color)).tube([sideAt(size, s, k, 0.002), sideAt(size, s, k, 0.012)], 0.034, {sides: 18});
            m.slot('pipe').tube([a, e], 0.0145, {sides: 12});
            own(m, 'nut', BRASS).tube([sideAt(size, s, k, 0.012), b], 0.024, {sides: 6});
        }
        return m;
    }
    // the flange for cleaning, the thermometer, the pipes in the lid
    const fr = Math.min(0.1, r * 0.34);
    m.slot('lid').lathe([0, h * 0.2, front - 0.02], [[0, 0], [fr, 0], [fr, 0.03], [fr - 0.008, 0.038], [0, 0.038]], {tilt: -90, seg: 28});
    gauge(m, [0, h * 0.7, front - 0.004], Math.min(0.038, r * 0.14), 0.013, 60);
    for (const [, x, z, color] of HOT) {
        own(m, `ring-${color === RED ? 'red' : 'blue'}`, plain('plastic', color)).cylinder([x * w, top - 0.008, z], 0.028, 0.013, {seg: 18});
        own(m, 'nut', BRASS).cylinder([x * w, top + 0.004, z], 0.021, 0.018, {seg: 6});
        m.slot('pipe').cylinder([x * w, top + 0.01, z], 0.0125, h - top - 0.01, {seg: 14, edge: 0.0006});
    }
    return m;
}
function tankPorts(size: ItemSize, p: Params): TechPort[] {
    if (p['kind'] === 'buffer') {
        const names: Record<string, [string, string]> = {'in-flow': ['Vorlauf vom Erzeuger', 'Flow from the source'], 'in-return': ['Rücklauf zum Erzeuger', 'Return to the source'], 'out-flow': ['Vorlauf zur Heizung', 'Flow to the heating'], 'out-return': ['Rücklauf von der Heizung', 'Return from the heating']};
        return SIDE.map(([id, s, k]) => port(id, 'heat', sideAt(size, s, k, 0.055), ...names[id]!));
    }
    const names: Record<string, [string, string]> = {cold: ['Kaltwasser', 'Cold water'], hot: ['Warmwasser', 'Hot water'], flow: ['Heizung Vorlauf', 'Heating flow'], return: ['Heizung Rücklauf', 'Heating return']};
    return HOT.map(([id, x, z]) => port(id, id === 'cold' || id === 'hot' ? 'water' : 'heat', [x * size.w, size.h, z], ...names[id]!));
}

const STEP = 0.05, REST = 0.3;
const circuitsOf = (p: Params): number => Math.max(2, Math.min(12, Math.round(Number(p['circuits']))));
/** heights of the two bars, and how far each is in front of the wall: the pipes of the upper one pass behind the lower */
const bars = ({h, d}: ItemSize) => ({up: h * 0.78, low: h * 0.42, zu: d * -0.136, zl: d * 0.136});
/** how far apart the circuits are; what is squeezed together below its usual width still has some room for them */
const apart = (w: number, n: number): number => Math.max(w - REST, w * 0.3) / n;
const circuitX = (w: number, n: number, i: number): number => -w / 2 + Math.min(0.155, w * 0.42) + apart(w, n) * (i + 0.5);
function manifold(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), n = circuitsOf(p), {up, low, zu, zl} = bars(size), back = -d / 2, end = w / 2 - 0.045;
    for (const x of [-w / 2 + 0.128, w / 2 - 0.085]) own(m, 'rail', ZINC).box([x, low - 0.05, back + 0.002], [0.026, h - low + 0.05, 0.004], {r: 0})
        .box([x, up - 0.004, (back + zu) / 2], [0.016, 0.008, zu - back], {r: 0}).box([x, low - 0.004, (back + zl) / 2], [0.016, 0.008, zl - back], {r: 0});
    for (const [y, z, color, id] of [[up, zu, RED, 'flow-handle'], [low, zl, BLUE, 'return-handle']] as const) {
        m.slot('bar').cylinder([-w / 2 + 0.085, y, z], 0.0165, end + w / 2 - 0.085, {roll: 90, seg: 14, edge: 0});
        // a ball valve with its handle and a thermometer where the pipe comes in, a drain at the other end
        alongX(m, 'pipe', -w / 2, -w / 2 + 0.03, y, z, 0.0125, {seg: 12, edge: 0});
        alongX(m, 'nuts', -w / 2 + 0.018, -w / 2 + 0.038, y, z, 0.0205, {seg: 6, edge: 0});
        m.slot('nuts').sphere([-w / 2 + 0.055, y - 0.02, z], 0.02, {seg: 12});
        alongX(m, 'nuts', -w / 2 + 0.07, -w / 2 + 0.09, y, z, 0.0205, {seg: 6, edge: 0});
        alongZ(m, 'nuts', -w / 2 + 0.055, y, z + 0.014, z + 0.03, 0.007, {seg: 6, edge: 0});
        own(m, id, plastic(color)).box([-w / 2 + 0.055, y - 0.007, z + 0.032], [0.056, 0.014, 0.0085], {r: 0.0025, seg: 1});
        alongX(m, 'nuts', end - 0.006, w / 2 - 0.012, y, z, 0.0105, {seg: 10, edge: 0});
        own(m, 'cap', DARK).cylinder([w / 2 - 0.014, y, z], 0.0125, 0.014, {roll: 90, seg: 12, edge: 0});
        own(m, `${id}-knob`, plastic(color)).cylinder([w / 2 - 0.028, y + 0.008, z], 0.009, 0.02, {seg: 8, edge: 0});
        gauge(m, [-w / 2 + 0.112, y, z + 0.012], 0.019, 0.01, color === RED ? 40 : 110, 16);
    }
    for (const i of range(n)) {
        const x = circuitX(w, n, i), wide = Math.min(1, apart(w, n) / STEP), r = 0.008 * Math.min(1, wide), seg = n > 8 ? 6 : 8;
        // flow: a clear flow meter on top; return: the actuator with its light
        own(m, 'topmeter', plain('glass'), {glass: true}).cylinder([x, up + 0.022, zu], 0.0085 * wide, h - up - 0.03, {seg, edge: 0});
        own(m, 'float', plain('plastic', RED)).cylinder([x, up + 0.012, zu], 0.0095 * wide, 0.018, {seg, edge: 0});
        own(m, 'cap', DARK).cylinder([x, h - 0.01, zu], 0.0095 * wide, 0.01, {seg, edge: 0});
        m.slot('actuator').lathe([x, low + 0.014, zl], [[0.0195 * wide, 0], [0.0195 * wide, 0.047], [0.015 * wide, 0.052], [0, 0.052]], {seg: seg + (n > 8 ? 2 : 4)});
        led(m, true, '#4aa3ff').box([x, low + 0.048, zl + 0.0188 * wide], [0.006, 0.005, 0.0014], {r: 0});
        for (const [y, z] of [[up, zu], [low, zl]] as const) {
            m.slot('hose').tube([[x, 0, z], [x, y - 0.012, z]], r, {sides: seg, caps: false});
            m.slot('nuts').cylinder([x, y - 0.04, z], 0.0135 * wide, 0.026, {seg: 6, edge: 0});
        }
    }
    return m;
}
function manifoldPorts(size: ItemSize, p: Params): TechPort[] {
    const n = circuitsOf(p), {up, low, zu, zl} = bars(size), {w} = size;
    return [port('flow', 'heat', [-w / 2, up, zu], 'Vorlauf', 'Flow'), port('return', 'heat', [-w / 2, low, zl], 'Rücklauf', 'Return'), ...range(n).flatMap(i => {
        const x = circuitX(w, n, i), k = i + 1;
        return [port(`flow${k}`, 'heat', [x, 0, zu], `Heizkreis ${k} Vorlauf`, `Circuit ${k} flow`), port(`return${k}`, 'heat', [x, 0, zl], `Heizkreis ${k} Rücklauf`, `Circuit ${k} return`)];
    })];
}

const PUMP: ItemSize = {w: 0.13, d: 0.13, h: 0.18};
function pump(m: Model, p: Params): void {
    const back = -PUMP.d / 2, z = back + WALL, y = 0.09, on = p['on'] === true;
    for (const s of [-1, 1]) {
        m.slot('pipe').cylinder([0, s < 0 ? 0 : 0.158, z], 0.014, 0.022, {seg: 14, edge: 0.0006});
        own(m, 'nut', BRASS).cylinder([0, s < 0 ? 0.014 : 0.145, z], 0.0265, 0.021, {seg: 6});
        clamp(m, [0, s < 0 ? 0.0132 : 0.1668, z], 0.014, back, true);
    }
    // the cast body with the wheel inside, the motor in front of it
    m.slot('body').cylinder([0, 0.032, z], 0.02, 0.116, {seg: 16}).lathe([0, y, z - 0.026], [[0, 0], [0.03, 0], [0.044, 0.01], [0.047, 0.022], [0.047, 0.044], [0.042, 0.05], [0, 0.05]], {tilt: -90, seg: 28});
    own(m, 'steel', STEEL).cylinder([0, y, z + 0.022], 0.039, 0.022, {tilt: -90, seg: 28});
    m.slot('motor').extrude([0, y, (z + 0.04 + 0.056) / 2], rectOutline(0.13, 0.098, 0.03, 6), 0.056 - (z + 0.04), {axis: 'z', r: 0.007, seg: 2});
    own(m, 'dark', DARK).cylinder([0, y, 0.055], 0.037, 0.0022, {tilt: -90, seg: 30, edge: 0.0005});
    led(m, on).extrude([0, y, 0.0574], ellipseOutline(0.034, 0.034, 32), 0.0012, {axis: 'z', holes: [ellipseOutline(0.0305, 0.0305, 32)]});
    m.slot('knob').cylinder([0, y, 0.056], 0.019, 0.009, {tilt: -90, seg: 22, edge: 0.002});
    own(m, 'dark', DARK).box([0, y + 0.006, 0.065], [0.003, 0.011, 0.0004], {r: 0});
    own(m, 'cable', plain('rubber')).cylinder([-0.046, 0.026, 0.036], 0.0065, 0.02, {seg: 10});
}

const HEAT: ItemSize = {w: 0.11, d: 0.08, h: 0.1};
function heatMeter(m: Model): void {
    const y = 0.022, back = -HEAT.d / 2, z = back + WALL;
    // the measuring pipe with its unions, and the neck the calculator sits on
    alongX(m, 'body', -0.026, 0.026, y, z, 0.0165, {seg: 18});
    for (const s of [-1, 1]) {
        const at = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
        alongX(m, 'body', ...at(0.024, 0.039), y, z, 0.0205, {seg: 6});
        alongX(m, 'pipe', ...at(0.037, 0.055), y, z, 0.0115, {seg: 14, edge: 0.0006});
        clamp(m, [s * 0.042, y, z], 0.0115, back);
    }
    m.slot('body').cylinder([0, y + 0.012, z], 0.013, 0.014, {seg: 8});
    // the calculator looks to the front
    m.slot('case').box([0, 0.042, 0.004], [0.084, 0.058, 0.066], {r: 0.006});
    const front = 0.037;
    own(m, 'dark', DARK).extrude([0, 0.077, front + 0.0003], rectOutline(0.066, 0.028, 0.004, 3), 0.001, {axis: 'z'});
    m.slot('screen').box([0, 0.066, front + 0.0008], [0.058, 0.022, 0.0009], {r: 0});
    for (const i of range(6)) for (const q of [0.0705, 0.077, 0.0835]) own(m, 'digit', plain('plastic', '#4c5a50')).box([-0.0225 + i * 0.009, q - 0.0006, front + 0.0015], [0.0055, 0.0013, 0.0003], {r: 0});
    own(m, 'button', plastic('#d97b2b')).cylinder([0.026, 0.053, front - 0.0002], 0.0055, 0.0026, {tilt: -90, edge: 0.0008, seg: 18});
    for (const [l, q] of [[0.03, 0.056], [0.022, 0.05]] as const) own(m, 'dark', DARK).box([-0.032 + l / 2, q, front - 0.0001], [l, 0.0018, 0.0004], {r: 0});
    // two feelers: one sits in this pipe, the other goes to the second one
    for (const [s, color, id] of [[-1, RED, 'feeler-flow'], [1, BLUE, 'feeler-return']] as const) {
        const x = s * 0.0475;
        m.slot('cable').tube(roundPath(s < 0 ? [[-0.041, 0.06, 0.022], [-0.05, 0.06, 0.026], [-0.05, 0.02, 0.026]] : [[0.041, 0.06, 0.01], [x + 0.001, 0.06, 0.008], [x - 0.016, y + 0.028, z], [x - 0.016, y + 0.016, z]], 0.008, 4), 0.0016, {sides: 6});
        if (s < 0) { own(m, id, plain('plastic', color)).cylinder([-0.05, 0.016, 0.026], 0.0034, 0.012, {seg: 10, edge: 0.0005}); own(m, 'steel', STEEL).cylinder([-0.05, 0, 0.026], 0.0024, 0.017, {seg: 10, edge: 0.0005}); }
        else own(m, id, plain('plastic', color)).cylinder([x - 0.016, y + 0.0155, z], 0.0036, 0.01, {seg: 10, edge: 0.0005});
    }
}

const VESSEL: ItemSize = {w: 0.3, d: 0.3, h: 0.35};
/** what fits between the two shells */
const vesselHolds = ({w, d, h}: ItemSize): number => Math.round(Math.PI / 4 * w * d * (h - 0.05) * 0.84 * 1000);
function vessel(m: Model): void {
    const back = -VESSEL.d / 2, y0 = 0.04, r = 0.146;
    // two deep-drawn shells and the seam where the membrane is held
    const shell = range(21).map((i): P2 => { const t = i / 10 - 1, u = Math.sign(t) * (1 - (1 - Math.abs(t)) ** 1.7); return [r * (1 - Math.abs(u) ** 2.7) ** (1 / 2.7), 0.15 + 0.15 * u]; });
    m.slot('case').lathe([0, y0, 0], shell, {seg: 36, crease: 60});
    own(m, 'seam', ZINC).lathe([0, y0 + 0.142, 0], [[r - 0.001, 0], [0.15, 0.001], [0.15, 0.015], [r - 0.001, 0.016]], {seg: 36});
    // the water side below, the valve of the cushion of gas above
    own(m, 'nut', BRASS).cylinder([0, 0.018, 0], 0.0195, 0.026, {seg: 6});
    m.slot('pipe').cylinder([0, 0, 0], 0.0125, 0.03, {seg: 14, edge: 0.0006});
    own(m, 'dark', DARK).cylinder([0, 0.334, 0], 0.013, 0.016, {seg: 16, edge: 0.003});
    // what it says on it, and the bracket it hangs on
    own(m, 'paper', plain('plastic', '#f4f3ee')).surface(12, 1, (u, v) => { const a = (68 + u * 44) * Math.PI / 180; return [-Math.cos(a) * (r + 0.0008), y0 + 0.158 + 0.006 + v * 0.03, Math.sin(a) * (r + 0.0008)]; });
    for (const [q, a0, a1] of [[0.183, 73, 99], [0.175, 73, 91], [0.167, 73, 104]] as const) own(m, 'print', DARK).surface(6, 1, (u, v) => { const a = (a0 + u * (a1 - a0)) * Math.PI / 180; return [-Math.cos(a) * (r + 0.0014), y0 + q + v * 0.003, Math.sin(a) * (r + 0.0014)]; });
    for (const y of [0.075, 0.268]) own(m, 'bracket', ZINC).box([0, y, back + 0.0075 + 0.006], [0.05, 0.03, 0.027], {r: 0.001, seg: 1});
    own(m, 'bracket', ZINC).box([0, 0.06, back + 0.0015], [0.06, 0.255, 0.003], {r: 0});
}

const OIL: ItemSize = {w: 1.6, d: 0.72, h: 1.65};
/** feet below, necks and pipes above */
const OIL_FOOT = 0.06, OIL_TOP = 0.13;
const oilHolds = ({w, d, h}: ItemSize): number => Math.round((w - 0.04) * (d - 0.04) * (h - OIL_FOOT - OIL_TOP) * 0.96 * 1000 / 50) * 50;
function oilTank({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('tank'), low = OIL_FOOT, high = h - OIL_TOP, bands = Math.max(2, Math.min(5, Math.round((high - low) / 0.36))), pitch = (high - low) / bands, hoop = 0.03;
    for (const s of [-1, 1]) own(m, 'foot', DARK).box([s * (w / 2 - 0.2), 0, 0], [0.12, low + 0.02, d - 0.06], {r: 0});
    // blown in one piece, bulging between the hoops that hold it together
    c.extrude([0, low, 0], rectOutline(w - 0.06, d - 0.06, 0.1, 4), high - low, {r: 0.03, seg: 2});
    for (const i of range(bands)) c.extrude([0, low + i * pitch + hoop / 2, 0], rectOutline(w - 0.02, d - 0.02, 0.11, 5), pitch - hoop, {r: 0.035, seg: 3});
    for (const i of range(bands - 1)) m.slot('hoop').extrude([0, low + (i + 1) * pitch - hoop / 2 + 0.002, 0], rectOutline(w, d - 0.008, 0.11, 5), hoop - 0.004, {r: 0});
    // the necks on its back, the pipe one fills it through and the one that lets the air out
    const necks = w > 1.2 ? [-0.34, -0.1, 0.14, 0.36] : w > 0.8 ? [-0.3, 0.02, 0.34] : [-0.24, 0.24], top = high - 0.004;
    for (const x of necks) own(m, 'cap', DARK).lathe([x * w, top + 0.026, 0], [[0, 0], [0.06, 0], [0.06, 0.02], [0.054, 0.026], [0, 0.026]], {seg: 16});
    for (const x of necks) c.cylinder([x * w, top, 0], 0.052, 0.03, {seg: 16, edge: 0});
    const first = necks[0]! * w, last = necks.at(-1)! * w, y = h - 0.03;
    m.slot('pipe').tube(roundPath([[first, top + 0.04, 0], [first, y, 0], [last, y, 0], [last, top + 0.04, 0]], 0.05, 5), 0.025, {sides: 14});
    own(m, 'dark-red', plastic('#a8342b')).cylinder([(first + last) / 2 - 0.022, y, 0], 0.03, 0.044, {roll: 90, seg: 16});
    // the glass one reads the level from. It shows none: whoever knows it writes it beside the tank
    const gx = Math.min(w / 2 - 0.16, 0.5), g0 = low + 0.09, g1 = high - 0.09;
    own(m, 'scale', plain('plastic', '#f6f5f0')).box([gx, g0, d / 2 - 0.006], [0.07, g1 - g0, 0.007], {r: 0});
    for (const i of range(11)) own(m, 'dark', DARK).box([gx + (i % 5 ? 0.026 : 0.02), g0 + 0.02 + i * (g1 - g0 - 0.04) / 10, d / 2 - 0.0022], [i % 5 ? 0.012 : 0.024, 0.006, 0.0006], {r: 0});
    own(m, 'sight', plain('plastic', '#a9bcc4')).box([gx - 0.008, g0 + 0.03, d / 2 - 0.0018], [0.016, g1 - g0 - 0.06, 0.003], {r: 0});
    for (const y of [g0 + 0.016, g1 - 0.034]) own(m, 'cap', DARK).box([gx - 0.008, y, d / 2 - 0.0016], [0.026, 0.018, 0.0036], {r: 0});
    return m;
}

const PELLET: ItemSize = {w: 0.65, d: 0.9, h: 1.4};
/** the room behind it for the flue and the pipes, where the store for the day begins, and how high the boiler in front of it is */
const BEHIND = 0.14, STORE = {front: 0.02, y: 0.62}, DECK = 1.02;
const pelletPipe = (id: 'flow' | 'return'): V3 => [id === 'flow' ? -0.24 : -0.13, 1.08, -PELLET.d / 2 + WALL];
const PELLETS = {w: PELLET.w - 0.1, h: 1.34 - STORE.y, d: STORE.front + PELLET.d / 2 - BEHIND - 0.04};
function pelletBoiler(m: Model, p: Params): void {
    const {w, d, h} = PELLET, on = p['on'] === true, back = -d / 2 + BEHIND, front = d / 2 - 0.012, c = m.slot('case');
    for (const x of [-0.26, 0.26]) for (const z of [back + 0.06, front - 0.06]) own(m, 'foot', DARK).cylinder([x, 0, z], 0.022, 0.04, {seg: 10, edge: 0});
    // behind stands the store for the day, in front of it the lower boiler
    c.box([0, 0.03, (back + STORE.front) / 2], [w, h - 0.06, STORE.front - back], {r: 0.01});
    c.box([0, 0.03, (STORE.front + front) / 2 - 0.01], [w, DECK - 0.03, front - STORE.front + 0.02 - 0.012], {r: 0.01});
    m.slot('door').box([0, h - 0.034, (back + STORE.front) / 2 + 0.01], [w - 0.03, 0.034, STORE.front - back - 0.05], {r: 0.01});
    m.slot('door').box([0, h - 0.062, STORE.front - 0.004], [0.16, 0.02, 0.022], {r: 0.006});
    // a window shows how many pellets are left
    const wy = DECK + 0.055, wh = h - 0.1 - wy, ww = 0.2;
    own(m, 'dark', DARK).extrude([0, wy + wh / 2, STORE.front + 0.0015], rectOutline(ww + 0.03, wh + 0.03, 0.018, 3), 0.006, {axis: 'z', holes: [rectOutline(ww, wh, 0.01, 3)]});
    own(m, 'soot', plain('plastic', '#2a2724')).box([0, wy, STORE.front - 0.0002], [ww, wh, 0.001], {r: 0});
    const heap = (x: number): number => wh * (0.62 + 0.12 * Math.cos(x * 22 + 0.6)), tones = ['#c9a06a', '#b98d57', '#d8b380'];
    own(m, 'pellet-0', plain('plastic', tones[1])).extrude([0, wy, STORE.front + 0.0008], [[-ww / 2, 0], [ww / 2, 0], ...range(9).map((i): P2 => [ww / 2 - i * ww / 8, heap(ww / 2 - i * ww / 8)])], 0.0008, {axis: 'z'});
    for (const r of range(7)) for (const i of range(7)) {
        const q = (i * 5 + r * 8 + r * r) % 11, x = (i - 3 + (r % 2 ? 0.3 : -0.2)) * 0.028, y = wy + 0.01 + r * 0.021, a = (q * 33 - 80) * Math.PI / 180, long = 0.012;
        if (y - wy > heap(x) - 0.004 || Math.abs(x) > ww / 2 - long - 0.002) continue;
        own(m, `pellet-${q % 3 ? 2 : 1}`, plain('plastic', tones[q % 3 ? 2 : 0])).bar([[x - Math.cos(a) * long, y - Math.sin(a) * long * 0.7, STORE.front + 0.002], [x + Math.cos(a) * long, y + Math.sin(a) * long * 0.7, STORE.front + 0.002]], 0.0095, 0.0015 + (q % 4) * 0.0004);
    }
    // the front: display, the door of the fire with its window, the drawer for the ash
    const door = m.slot('door'), z = front - 0.006;
    door.extrude([0, 0.55, z], rectOutline(w - 0.05, 0.5, 0.014, 3), 0.02, {axis: 'z', r: 0.004, seg: 1});
    door.extrude([0, 0.18, z], rectOutline(w - 0.05, 0.2, 0.014, 3), 0.02, {axis: 'z', r: 0.004, seg: 1});
    m.slot('door').extrude([0, 0.905, z - 0.002], rectOutline(w - 0.05, 0.16, 0.014, 3), 0.014, {axis: 'z', r: 0.004, seg: 1});
    m.slot('screen', {glow: true}).box([-0.09, 0.86, front - 0.0015], [0.19, 0.094, 0.0016], {r: 0});
    for (const [x, y, l, t] of [[-0.145, 0.925, 0.05, 0.012], [-0.14, 0.9, 0.06, 0.005], [-0.14, 0.885, 0.06, 0.005], [-0.14, 0.87, 0.04, 0.005]] as const) own(m, 'digit', plain('plastic', '#dff1ff')).box([x, y, front + 0.0001], [l, t, 0.0004], {r: 0});
    for (const i of range(5)) own(m, 'level', plain('plastic', '#e0a04a')).box([-0.066 + i * 0.016, 0.872, front + 0.0001], [0.011, 0.014 + 0.013 * ((i * 3) % 5), 0.0004], {r: 0});
    own(m, 'knob', plastic('#c9cccb')).cylinder([0.12, 0.905, front - 0.0015], 0.027, 0.011, {tilt: -90, edge: 0.002, seg: 18});
    led(m, on).cylinder([0.21, 0.905, front - 0.0015], 0.006, 0.0022, {tilt: -90, edge: 0, seg: 14});
    const fy = 0.6, [fw, fh] = [0.22, 0.13], fz = z + 0.01;
    own(m, 'dark', DARK).extrude([0, fy, fz + 0.001], rectOutline(fw + 0.04, fh + 0.04, 0.02, 3), 0.006, {axis: 'z', holes: [rectOutline(fw, fh, 0.012, 3)]});
    own(m, 'soot', plain('plastic', '#0d0e10')).box([0, fy - fh / 2, fz], [fw, fh, 0.0008], {r: 0});
    if (on) for (const i of range(8)) {
        const k = [1.5, 2.1, 1.7, 2.3, 1.9, 2.2, 1.5, 1.9][i]!, x = (i - 3.5) * 0.024, tongue = (s: number): P2[] => [[-0.0095 * s, 0], [0.0095 * s, 0], [0.0085 * s, 0.012 * s], [0.004 * s, 0.027 * s], [0.001 * s, 0.05 * s], [-0.0045 * s, 0.027 * s], [-0.0085 * s, 0.012 * s]];
        m.slot('flame', {glow: true, finish: plain('plastic', '#f0802a')}).extrude([x, fy - fh / 2 + 0.004, fz + 0.0008 + (i % 2) * 0.0003], tongue(k), 0.0006, {axis: 'z'});
        m.slot('flame', {glow: true, finish: plain('plastic', '#ffd060')}).extrude([x, fy - fh / 2 + 0.004, fz + 0.0017], tongue(k * 0.55), 0.0005, {axis: 'z'});
    }
    for (const [x, y, l] of [[0.25, 0.47, 0.16], [0, 0.24, 0.2]] as const) m.slot('handle').handle([x, y, z + 0.0095], 'bow', l, {vertical: x > 0, out: 0.007, r: 0.0045});
    // behind: the flue goes up, flow and return beside it
    const fx = 0.15, flue = -d / 2 + 0.072;
    m.slot('flue').tube(roundPath([[fx, 0.86, back + 0.12], [fx, 0.86, flue], [fx, h, flue]], 0.085, 6), 0.065, {sides: 22});
    own(m, 'collar', ZINC).cylinder([fx, 1.0, flue], 0.071, 0.02, {seg: 18, edge: 0});
    for (const [id, y, color] of [['flow', 0.94, RED], ['return', 0.34, BLUE]] as const) {
        const [x, top, pz] = pelletPipe(id);
        m.slot('pipe').tube(roundPath([[x, y, back + 0.01], [x, y, pz], [x, top, pz]], 0.03, 5), 0.0145, {sides: 12});
        own(m, `ring-${id}`, plain('plastic', color)).cylinder([x, top - 0.05, pz], 0.0175, 0.014, {seg: 14, edge: 0});
        own(m, 'nut', BRASS).cylinder([x, top - 0.032, pz], 0.022, 0.018, {seg: 6});
    }
}

// ---- collectors on the roof ----

/** One collector, upright, and the joint to the next. */
const PANE = {w: 1.19, l: 2, gap: 0.02}, DEEP = 0.09;
const collectors = (n: number, pitch: number, w = PANE.w, l = PANE.l): ItemSize => {
    const {d, h} = sizeAt(l, (90 - pitch) * Math.PI / 180), r = (v: number): number => Math.round(v * 1e4) / 1e4;
    return {w: r(n * w + (n - 1) * PANE.gap), d: r(d), h: r(h)};
};
const paneWidth = (w: number, n: number): number => Math.max(w * 0.5 / n, (w - (n - 1) * PANE.gap) / n);
const panesOf = (p: Params): number => Math.max(1, Math.min(10, Math.round(Number(p['columns']))));
/**
 * It lies in its box as solar panels do in theirs, so it takes over the pitch of a roof the same way: its face is the upper side, its front edge low. The
 * trough under the frame is as deep as the box leaves room for, and ends where it would reach out of it: on a level surface there is none.
 */
function solarThermal({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), n = panesOf(p), {angle: a, length: l} = leaning(d, h), pw = paneWidth(w, n), tubes = p['kind'] === 'tubes', t = PANEL;
    const up = Math.tan(a), deep = Math.min(DEEP - t, 0.15 * l * up, 0.15 * l / Math.max(1e-3, up)), low = deep * up, high = deep / Math.max(1e-3, up);
    m.group({at: [0, t * Math.sin(a), d / 2], tilt: a * 180 / Math.PI}, () => {
        for (const i of range(n)) {
            const x = (i - (n - 1) / 2) * (pw + PANE.gap), f = m.slot('frame');
            if (deep > 0.004 && !tubes) own(m, 'trough', ZINC).box([x, low, -t - deep / 2 + 0.002], [pw - 0.03, l - low - high, deep + 0.004], {r: 0});
            if (!tubes) {
                f.extrude([x, l / 2, -t / 2], rectOutline(pw, l, 0.012, 2), t, {axis: 'z', holes: [rectOutline(pw - 0.05, l - 0.05, 0)]});
                // One dark blue sheet, with the faint lines of the pipe welded behind it. No pane over it: it would mirror the sky and turn
                // the collector grey, and by its dark face one knows it
                m.slot('absorber').box([x, 0.02, -t + 0.006], [pw - 0.044, l - 0.04, 0.008], {r: 0});
                const k = Math.max(4, Math.min(14, Math.round(pw / 0.11)));
                for (const q of range(k)) own(m, 'weld', plain('metal-painted', '#33475f')).box([x + ((q + 0.5) / k - 0.5) * (pw - 0.06), 0.03, -t + 0.0102], [0.005, l - 0.06, 0.0006], {r: 0});
                continue;
            }
            // vacuum tubes in a row, hung into the box that gathers the heat
            const box = Math.min(0.15, l * 0.2), end = l - Math.min(high, l * 0.1), k = Math.max(3, Math.min(18, Math.round(pw / 0.072))), r = Math.min(t / 2, pw / k * 0.42), many = k * n > 60;
            f.box([x, end - box, -(t + deep) / 2], [pw, box + (l - end) * (deep < 0.004 ? 1 : 0), t + deep], many ? {r: 0} : {r: 0.006, seg: 1});
            f.box([x, l - 0.03, -t / 2], [pw - 0.06, 0.03, t], {r: 0});
            f.box([x, 0, -t / 2], [pw, 0.045, t], many ? {r: 0} : {r: 0.004, seg: 1});
            for (const s of [-1, 1]) f.box([x + s * (pw / 2 - 0.012), 0.03, -t + 0.004], [0.022, l - 0.06, 0.008], {r: 0});
            for (const q of range(k)) {
                const tx = x + ((q + 0.5) / k - 0.5) * (pw - 0.05);
                m.slot('absorber').lathe([tx, 0.03, -t / 2], [[r, 0], [r, end - box - 0.02]], {seg: many ? 6 : 12});
                if (!many) own(m, 'shine', plain('metal-painted', '#6f8fb0')).box([tx - r * 0.35, 0.05, -t / 2 + r * 0.86], [r * 0.3, end - box - 0.06, r * 0.1], {r: 0});
            }
        }
        // the pipes leave at the upper corners
        for (const s of [-1, 1]) {
            own(m, 'hose', plain('rubber', '#26282b')).cylinder([s * (w / 2 - 0.06), l - 0.05, -t + 0.014], 0.012, 0.05, {seg: 10, edge: 0});
        }
    });
    if (p['mount'] === 'tilted') for (const i of range(n + 1)) {
        const x = Math.max(-w / 2 + 0.03, Math.min(w / 2 - 0.03, (i - n / 2) * (pw + PANE.gap))), s = own(m, 'stand', metal('aluminium')), y1 = Math.max(0.01, h - t * Math.cos(a) - 0.02), z1 = -d / 2 + t * Math.sin(a) + 0.02;
        s.bar([[x, 0.015, d / 2 - 0.06], [x, 0.015, -d / 2 + 0.02]], 0.03).bar([[x, 0.015, z1 + 0.015], [x, y1, z1 + 0.015]], 0.03);
    }
    return m;
}

const flame = (x: number, y: number, s: number): string => polyPath([[x, y - s], [x + s * 0.55, y + s * 0.1], [x + s * 0.36, y + s * 0.8], [x - s * 0.36, y + s * 0.8], [x - s * 0.55, y + s * 0.1]]);
export const techHeating: ItemType[] = [
    service({
        id: 'gas-entry', name: {de: 'Gas-Hausanschluss', en: 'Gas service entry'}, keywords: ['gasanschluss', 'hauptabsperreinrichtung', 'gashahn', 'gasdruckregler', 'haupthahn', 'gas main', 'gas cock', 'regulator'], elevation: 0.6,
        ...fitting(ENTRY, gasEntry), params: [flag('open', 'Offen', 'Open', true)],
        slots: [slot('pipe', 'Rohr', 'Pipe', GAS_YELLOW), slot('body', 'Armatur', 'Body', BRASS), slot('regulator', 'Druckregler', 'Regulator', painted('#b9bcba')), slot('lever', 'Hebel', 'Lever', plastic('#e8b800'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, -d * 0.35, w * 0.3, d * 0.3), ellipsePath(0, -d * 0.08, w / 2, d * 0.2)).line(ellipsePath(0, -d * 0.08, w * 0.12), linePath([0, d * 0.12], [0, d / 2])).paths,
        tech: {role: 'source', media: ['gas'], equipment: 'gas-entry', gate: 'open', ports: portsIn(ENTRY, () => [port('out', 'gas', [0, ENTRY.h, -ENTRY.d / 2 + GAS_WALL], 'Ausgang zum Zähler', 'Outlet to the meter')])},
    }),
    service({
        id: 'gas-meter', name: {de: 'Gaszähler', en: 'Gas meter'}, keywords: ['gasuhr', 'balgengaszähler', 'gasverbrauch', 'zähler', 'consumption'], elevation: 1,
        ...fitting(METER, gasMeter), params: [flag('reader', 'Auslesegerät', 'Reading head', false)],
        slots: [slot('case', 'Gehäuse', 'Case', painted('#c8cbc7')), slot('index', 'Zählwerk', 'Counter case', plastic('#eceae4')), slot('body', 'Verschraubung', 'Unions', BRASS), slot('pipe', 'Rohranschluss', 'Pipe ends', GAS_YELLOW), slot('reader', 'Auslesegerät', 'Reading head', DARK)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, d * 0.2)).line(ellipsePath(-w * NOZZLE / METER.w, 0, d * 0.13), ellipsePath(w * NOZZLE / METER.w, 0, d * 0.13), rectPath(0, d * 0.32, w * 0.36, d * 0.16)).paths,
        tech: {role: 'pass', media: ['gas'], equipment: 'gas-meter', ports: portsIn(METER, () => [port('in', 'gas', [-NOZZLE, METER.h, 0], 'Eingang', 'Inlet'), port('out', 'gas', [NOZZLE, METER.h, 0], 'Ausgang', 'Outlet')])},
    }),
    service({
        id: 'gas-boiler', name: {de: 'Gastherme', en: 'Gas boiler'}, keywords: ['therme', 'gasheizung', 'brennwertgerät', 'brennwerttherme', 'kombitherme', 'heizkessel', 'brenner', 'combi boiler', 'condensing boiler', 'burner'], elevation: 1.1,
        size: {w: 0.44, d: 0.35, h: 0.72}, min: {w: 0.36, d: 0.26, h: 0.58}, max: {w: 0.7, d: 0.6, h: 1.1}, params: [flag('on', 'Ein', 'On', true)],
        slots: [slot('case', 'Gehäuse', 'Case', painted('#f3f3ef')), slot('panel', 'Bedienfeld und Fenster', 'Panel and window', plastic('#3d4247')), slot('screen', 'Anzeige', 'Display', plain('screen', '#23405a')), slot('knob', 'Drehknöpfe', 'Knobs', plastic('#d5d7d5')), slot('flue', 'Abgasrohr', 'Flue', WHITE), slot('pipe', 'Rohre', 'Pipes', COPPER), slot('gas', 'Gasrohr', 'Gas pipe', GAS_YELLOW)],
        build: (s, p) => boiler(s, p).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.03)).line(flame(0, d * 0.06, d * 0.26), ellipsePath(0, -d * 0.36, d * 0.09)).paths,
        tech: {role: 'store', media: ['gas', 'heat', 'water'], equipment: 'gas-boiler', gate: 'on', pump: true, ports: boilerPorts, sign: signInFront},
    }),
    service({
        id: 'storage-tank', name: {de: 'Warmwasserspeicher', en: 'Hot-water tank'}, keywords: ['speicher', 'pufferspeicher', 'puffer', 'warmwasser', 'boiler', 'heizung', 'cylinder', 'buffer tank', 'hot water'], mount: 'floor',
        size: {w: 0.65, d: 0.65, h: 1.7}, min: {w: 0.4, d: 0.4, h: 0.7}, max: {w: 1.3, d: 1.3, h: 2.4},
        sizes: ([['klein', 'small', 0.6, 1.05], ['mittel', 'medium', 0.65, 1.4], ['groß', 'large', 0.75, 1.8]] as const).map(([de, en, w, h]) => ({label: {de: `${litresOf({w, d: w, h})} l, ${de}`, en: `${litresOf({w, d: w, h})} l, ${en}`}, size: {w, d: w, h}})),
        params: [choice('kind', 'Art', 'Kind', [['hot-water', 'Warmwasser', 'Hot water'], ['buffer', 'Puffer für die Heizung', 'Buffer for the heating']])],
        wears: (p): Record<string, ReturnType<typeof plastic>> => (p['kind'] === 'buffer' ? {case: plastic('#5f6f7d', 'matt')} : {}),
        facts: s => [{id: 'litres', label: {de: 'Inhalt, etwa', en: 'Volume, about'}, value: {de: `${litresOf(s)} l`, en: `${litresOf(s)} l`}}],
        slots: [slot('case', 'Dämmung', 'Jacket', plastic('#eceeec', 'matt')), slot('lid', 'Deckel', 'Lid', plastic('#33373b', 'matt')), slot('pipe', 'Rohre', 'Pipes', COPPER)],
        build: (s, p) => tank(s, p).parts(),
        symbol: ({w, d}, p) => {
            const plan = new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.4, d * 0.4));
            return p['kind'] === 'buffer' ? plan.line(...SIDE.slice(0, 1).concat(SIDE.slice(2, 3)).map(([, s]) => ellipsePath(s * w * 0.42, -d * 0.42, 0.03))).paths : plan.line(...HOT.map(([, x, z]) => ellipsePath(x * w, z, Math.min(0.03, w * 0.045)))).paths;
        },
        tech: {
            role: 'store', media: ['water', 'heat'], equipment: 'storage-tank', ports: tankPorts, sign: signInFront,
            tank: s => { const i = inner(s); return {litres: litresOf(s), body: {at: [0, i.y, 0], size: [i.w, i.h, i.d]}, top: [0, s.h, 0]}; },
        },
    }),
    service({
        id: 'heating-manifold', name: {de: 'Heizkreisverteiler', en: 'Heating manifold'}, keywords: ['verteiler', 'fußbodenheizung', 'heizkreis', 'stellantrieb', 'underfloor heating', 'actuator', 'circuit'], elevation: 0.4,
        size: {w: REST + 6 * STEP, d: 0.11, h: 0.45}, min: {w: 0.38, d: 0.1, h: 0.38}, max: {w: 1.3, d: 0.115, h: 0.7},
        sizes: [4, 6, 8, 10, 12].map(n => ({label: {de: `${n} Heizkreise`, en: `${n} circuits`}, size: {w: Math.round((REST + n * STEP) * 1e4) / 1e4, d: 0.11, h: 0.45}, params: {circuits: n}})),
        params: [number('circuits', 'Heizkreise', 'Circuits', 6, 2, 12)],
        resized: (s, from, to) => ({...s, w: Math.round((s.w + (circuitsOf(to) - circuitsOf(from)) * STEP) * 1e4) / 1e4}),
        slots: [slot('bar', 'Verteilerbalken', 'Bars', metal('steel')), slot('nuts', 'Verschraubungen', 'Unions', BRASS), slot('pipe', 'Rohranschluss', 'Pipe ends', COPPER), slot('actuator', 'Stellantriebe', 'Actuators', WHITE), slot('hose', 'Heizkreise', 'Circuits', plastic('#e4e1da'))],
        build: (s, p) => manifold(s, p).parts(),
        symbol: (s, p) => {
            const n = circuitsOf(p), {w, d} = s;
            return new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, -d * 0.18], [w / 2 - 0.045, -d * 0.18]), linePath([-w / 2, d * 0.1], [w / 2 - 0.045, d * 0.1]), ...range(n).map(i => ellipsePath(circuitX(w, n, i), d * 0.1, Math.min(0.016, apart(w, n) * 0.36)))).paths;
        },
        tech: {role: 'pass', media: ['heat'], equipment: 'heating-manifold', ports: manifoldPorts},
    }),
    service({
        id: 'circulation-pump', name: {de: 'Umwälzpumpe', en: 'Circulation pump'}, keywords: ['heizungspumpe', 'zirkulationspumpe', 'pumpe', 'heating pump', 'pump'], elevation: 0.9,
        ...fitting(PUMP, pump), params: [flag('on', 'Ein', 'On', true)],
        slots: [slot('body', 'Pumpengehäuse', 'Pump body', painted('#3c4a56')), slot('motor', 'Motor', 'Motor', plastic('#4a5a66')), slot('knob', 'Regler', 'Control', plastic('#d9dcda')), slot('pipe', 'Rohranschluss', 'Pipe ends', COPPER)],
        symbol: ({w, d}) => { const r = Math.min(w, d) * 0.4; return new Plan().body(rectPath(0, 0, w, d, w * 0.1)).line(ellipsePath(0, 0, r), polyPath([[-r * 0.87, r * 0.5], [r * 0.87, r * 0.5], [0, -r]])).paths; },
        tech: {role: 'pass', media: ['heat'], equipment: 'pump', gate: 'on', pump: true, ports: portsIn(PUMP, () => [port('in', 'heat', [0, 0, -PUMP.d / 2 + WALL], 'Zulauf', 'Inlet'), port('out', 'heat', [0, PUMP.h, -PUMP.d / 2 + WALL], 'Ablauf', 'Outlet')])},
    }),
    service({
        id: 'heat-meter', name: {de: 'Wärmemengenzähler', en: 'Heat meter'}, keywords: ['wärmezähler', 'wmz', 'heizkosten', 'verbrauch', 'zähler', 'thermal energy meter', 'consumption'], elevation: 0.913,
        ...fitting(HEAT, heatMeter), slots: [slot('body', 'Armatur', 'Body', BRASS), slot('pipe', 'Rohranschluss', 'Pipe ends', COPPER), slot('case', 'Rechenwerk', 'Calculator', WHITE), slot('screen', 'Anzeige', 'Display', plain('plastic', '#b4c2af')), slot('cable', 'Fühlerkabel', 'Feeler cables', plain('rubber'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d * 0.36), rectPath(0, d * 0.05, w * 0.76, d * 0.82, w * 0.05)).line(rectPath(0, d * 0.2, w * 0.5, d * 0.24), linePath([-w * 0.26, -d * 0.14], [w * 0.26, -d * 0.14])).paths,
        tech: {role: 'pass', media: ['heat'], equipment: 'heat-meter', ports: portsIn(HEAT, () => [port('in', 'heat', [-HEAT.w / 2, 0.022, -HEAT.d / 2 + WALL], 'Zulauf', 'Inlet'), port('out', 'heat', [HEAT.w / 2, 0.022, -HEAT.d / 2 + WALL], 'Ablauf', 'Outlet')])},
    }),
    service({
        id: 'expansion-vessel', name: {de: 'Ausdehnungsgefäß', en: 'Expansion vessel'}, keywords: ['membranausdehnungsgefäß', 'mag', 'druckausgleich', 'druckausgleichsgefäß', 'heizung', 'pressure vessel', 'expansion tank'], elevation: 1,
        ...fitting(VESSEL, vessel, {to: 2.2}), params: [choice('kind', 'Für', 'For', [['heating', 'Heizung', 'Heating'], ['water', 'Trinkwasser', 'Drinking water']])],
        sizes: ([[0.27, 0.3], [0.3, 0.35], [0.35, 0.46], [0.41, 0.53]] as const).map(([w, h]) => ({label: {de: `${vesselHolds({w, d: w, h})} l`, en: `${vesselHolds({w, d: w, h})} l`}, size: {w, d: w, h}})),
        wears: (p): Record<string, ReturnType<typeof plastic>> => (p['kind'] === 'water' ? {case: painted('#e9ecee')} : {}),
        facts: s => [{id: 'litres', label: {de: 'Inhalt, etwa', en: 'Volume, about'}, value: {de: `${vesselHolds(s)} l`, en: `${vesselHolds(s)} l`}}],
        slots: [slot('case', 'Behälter', 'Vessel', painted('#b5302a')), slot('pipe', 'Rohranschluss', 'Pipe end', COPPER)],
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(linePath([-w / 2, 0], [w / 2, 0]), ellipsePath(0, 0, w * 0.05, d * 0.05)).paths,
        // a dead end: it takes up what the water gains when it warms, and nothing runs to it or through it
        tech: {role: 'pass', media: ['heat', 'water'], equipment: 'expansion-vessel', ports: (_, p) => [port('in', p['kind'] === 'water' ? 'water' : 'heat', [0, 0, 0], 'Anschluss', 'Connection')]},
    }),
    // oil and pellets have no lines: what is known of these two is how full they are
    service({
        id: 'oil-tank', name: {de: 'Öltank', en: 'Oil tank'}, keywords: ['heizöl', 'heizöltank', 'ölheizung', 'kellertank', 'batterietank', 'heating oil', 'fuel tank'], mount: 'floor', snapBack: true,
        size: OIL, min: {w: 0.6, d: 0.5, h: 0.9}, max: {w: 2.6, d: 1.2, h: 2.1},
        sizes: ([[0.78, 0.72, 1.65], [1.1, 0.72, 1.65], [1.6, 0.72, 1.65], [2.1, 0.72, 1.65]] as const).map(([w, d, h]) => ({label: {de: `${oilHolds({w, d, h})} l`, en: `${oilHolds({w, d, h})} l`}, size: {w, d, h}})),
        facts: s => [{id: 'litres', label: {de: 'Inhalt, etwa', en: 'Volume, about'}, value: {de: `${oilHolds(s)} l`, en: `${oilHolds(s)} l`}}],
        slots: [slot('tank', 'Behälter', 'Tank', plastic('#d8d3b8', 'matt')), slot('hoop', 'Bandagen', 'Hoops', ZINC), slot('pipe', 'Füllleitung', 'Filling pipe', ZINC)],
        build: s => oilTank(s).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.1)).line(...(w > 1.2 ? [-0.34, -0.1, 0.14, 0.36] : w > 0.8 ? [-0.3, 0.02, 0.34] : [-0.24, 0.24]).map(x => ellipsePath(x * w, 0, 0.06)), linePath([-w * 0.24, 0], [w * 0.24, 0])).paths,
        tech: {
            role: 'store', media: [], equipment: 'oil-tank', sign: signInFront,
            tank: s => ({litres: oilHolds(s), body: {at: [0, OIL_FOOT, 0], size: [s.w - 0.04, s.h - OIL_FOOT - OIL_TOP, s.d - 0.04]}, top: [0, s.h, 0]}),
        },
    }),
    service({
        id: 'pellet-boiler', name: {de: 'Pelletkessel', en: 'Pellet boiler'}, keywords: ['pelletheizung', 'pellets', 'holzheizung', 'holzpellets', 'heizkessel', 'biomasse', 'pelletofen', 'wood pellets', 'biomass'], mount: 'floor', snapBack: true,
        ...fitting(PELLET, pelletBoiler), params: [flag('on', 'Ein', 'On', true)],
        slots: [slot('case', 'Gehäuse', 'Case', painted('#dcdedc')), slot('door', 'Türen und Deckel', 'Doors and lid', painted('#3e454b')), slot('screen', 'Anzeige', 'Display', plain('screen', '#23405a')), slot('handle', 'Griffe', 'Handles', metal('steel')), slot('flue', 'Abgasrohr', 'Flue', metal('steel')), slot('pipe', 'Rohre', 'Pipes', COPPER)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, d * 0.078, w, d * 0.844, w * 0.03)).line(linePath([-w / 2, d * 0.022], [w / 2, d * 0.022]), flame(0, d * 0.25, d * 0.13), ellipsePath(w * 0.23, -d * 0.42, d * 0.072)).paths,
        tech: {
            role: 'store', media: ['heat'], equipment: 'pellet-boiler', gate: 'on', pump: true, sign: signInFront,
            ports: portsIn(PELLET, () => [port('flow', 'heat', pelletPipe('flow'), 'Heizung Vorlauf', 'Heating flow'), port('return', 'heat', pelletPipe('return'), 'Heizung Rücklauf', 'Heating return')]),
            // the store for the day
            tank: s => { const k = [s.w / PELLET.w, s.h / PELLET.h, s.d / PELLET.d] as const, size: V3 = [PELLETS.w * k[0], PELLETS.h * k[1], PELLETS.d * k[2]]; return {litres: Math.round(size[0] * size[1] * size[2] * 100) * 10, body: {at: [0, STORE.y * k[1], (STORE.front - 0.02 - PELLETS.d / 2) * k[2]], size}, top: [0, s.h, (STORE.front - PELLETS.d / 2) * k[2]]}; },
        },
    }),
    // at home on the roof, where it is part of how the house looks; a guest in the heating
    {
        id: 'solar-thermal', category: 'outdoor', mount: 'floor', onRoof: true, name: {de: 'Solarkollektoren', en: 'Solar-thermal collectors'},
        keywords: ['solarthermie', 'sonnenkollektor', 'flachkollektor', 'röhrenkollektor', 'vakuumröhren', 'warmwasser', 'solar', 'dach', 'solar thermal', 'flat plate', 'evacuated tube', 'roof'],
        size: collectors(2, 30), min: {w: 0.5, d: 0.1, h: PANEL}, max: {w: 14, d: 4, h: 4},
        sizes: [[1, 30], [2, 30], [2, 45], [3, 45]].map(([n, pitch]) => ({label: `${pitch}°, ${n} × 1`, size: collectors(n!, pitch!), params: {columns: n!}})),
        params: [choice('kind', 'Bauart', 'Type', [['flat', 'Flachkollektor', 'Flat plate'], ['tubes', 'Vakuumröhren', 'Evacuated tubes']]), number('columns', 'Nebeneinander', 'Columns', 2, 1, 10), choice('mount', 'Aufbau', 'Mounting', [['roof', 'Auf dem Dach', 'On the roof'], ['tilted', 'Aufgeständert', 'On a stand']])],
        // more collectors make the field wider, not the collectors narrower
        resized: (s, from, to) => { const n = panesOf(to), pw = paneWidth(s.w, panesOf(from)); return panesOf(from) === n ? s : {...s, w: Math.round((n * pw + (n - 1) * PANE.gap) * 1e4) / 1e4}; },
        pull: {w: 'columns'},
        facts: (s, p) => {
            const n = panesOf(p), {length} = leaning(s.d, s.h), m2 = (n * paneWidth(s.w, n) * length).toFixed(1);
            return [{id: 'area', label: {de: 'Fläche', en: 'Area'}, value: {de: `${m2.replace('.', ',')} m²`, en: `${m2} m²`}}];
        },
        slots: [slot('frame', 'Rahmen', 'Frame', painted('#8b9094')), slot('absorber', 'Absorber', 'Absorber', plastic('#16243a', 'high'))],
        build: (s, p) => solarThermal(s, p).parts(),
        symbol: ({w, d}, p) => {
            const n = panesOf(p), pw = paneWidth(w, n), x = (i: number): number => (i - (n - 1) / 2) * (pw + PANE.gap), k = p['kind'] === 'tubes' ? 8 : 0;
            return new Plan().body(...range(n).map(i => rectPath(x(i), 0, pw, d))).line(...range(n).flatMap(i => (k ? range(k).map(q => linePath([x(i) + ((q + 0.5) / k - 0.5) * pw, -d * 0.42], [x(i) + ((q + 0.5) / k - 0.5) * pw, d / 2])) : [rectPath(x(i), 0, pw * 0.88, d * 0.92)]))).paths;
        },
        // under the upper edge, at its two corners: there the pipes go under the tiles
        tech: {role: 'source', media: ['heat'], equipment: 'solar-thermal', ports: s => ([['return', -1, 'Rücklauf zum Kollektor', 'Return to the collector'], ['flow', 1, 'Vorlauf vom Kollektor', 'Flow from the collector']] as const)
            .map(([id, x, de, en]) => port(id, 'heat', [x * (s.w / 2 - 0.06), Math.max(0, s.h - 0.04), -s.d / 2 + 0.02], de, en))},
    },
];

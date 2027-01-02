// Drinking water in the house: entry, meter, filter, valves. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-water` (catalog/groups.ts).
// Mounted as they come, meter, valve and filter have their pipe at one height (0.935 m): one straight pipe joins them.
import {ellipseOutline, metal, painted, plain, plastic, Plan, ellipsePath, linePath, polyPath, rectOutline, rectPath, roundPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {ALARM, BLUE, BRASS, COPPER, DARK, LIT, RED, WALL, WHITE, alongX, alongZ, choice, clamp, counter, fitting, flag, gauge, handWheel, led, lever, own, port, portsIn, service, slot, turning} from '../kit/services.ts';
import type {ItemSize, ItemType, Params} from '../types.ts';
import type {Model} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';

const body = slot('body', 'Armatur', 'Body', BRASS), pipe = slot('pipe', 'Rohranschluss', 'Pipe ends', COPPER);
const through = (w: number, y: number, z: number) => () => [port('in', 'water', [-w / 2, y, z], 'Zulauf', 'Inlet'), port('out', 'water', [w / 2, y, z], 'Ablauf', 'Outlet')];
/** Union nut and pipe end on both sides, from the body's half width to the end of the piece. */
function unions(m: Model, w: number, half: number, y: number, z: number, nut = 0.019, r = 0.011): void {
    for (const s of [-1, 1]) {
        const at = (a: number, b: number): [number, number] => (s < 0 ? [-b, -a] : [a, b]);
        alongX(m, 'body', ...at(half - 0.002, half + 0.018), y, z, nut, {seg: 6});
        alongX(m, 'pipe', ...at(half + 0.014, w / 2), y, z, r, {seg: 14, edge: 0.0006});
    }
}

const ENTRY: ItemSize = {w: 0.12, d: 0.16, h: 0.12};
function entry(m: Model, p: Params): void {
    const y = 0.06, back = -ENTRY.d / 2, z = back + WALL;
    // the seal in the wall, the pipe of the waterworks and the stop valve on it
    own(m, 'seal', DARK).lathe([0, y, back], [[0, 0], [0.058, 0], [0.058, 0.006], [0.05, 0.01], [0.03, 0.012], [0, 0.012]], {tilt: -90, seg: 28});
    own(m, 'mains', plastic('#24292f')).cylinder([0, y, back], 0.02, 0.03, {tilt: -90, seg: 20});
    m.slot('body').sphere([0, y - 0.027, z], 0.027, {seg: 18}).cylinder([0, y, z + 0.018], 0.021, 0.024, {tilt: -90, seg: 6}).cylinder([0, y, z + 0.04], 0.0125, 0.018, {tilt: -90, seg: 6});
    alongX(m, 'body', 0.012, 0.042, y, z, 0.021, {seg: 6});
    alongX(m, 'pipe', 0.036, 0.06, y, z, 0.0125, {seg: 14, edge: 0.0006});
    alongZ(m, 'steel', 0, y, z + 0.05, 0.066, 0.0045, {seg: 8, edge: 0});
    handWheel(m, 'wheel', [0, y, 0.073], 0.058, turning([0, y, 0.073], 1.5 * Math.PI, p['open'] === true));
}

const METER: ItemSize = {w: 0.19, d: 0.08, h: 0.11};
function meter(m: Model, p: Params): void {
    const y = 0.035, back = -METER.d / 2;
    m.slot('body').lathe([0, 0, 0], [[0, 0], [0.022, 0], [0.031, 0.006], [0.0375, 0.018], [0.0375, 0.062], [0.034, 0.07], [0, 0.07]], {seg: 28});
    for (const s of [-1, 1]) m.slot('body').cylinder([s < 0 ? -0.062 : 0.025, y, 0], s < 0 ? 0.0155 : 0.02, 0.037, {roll: 90, top: s < 0 ? 0.02 : 0.0155, seg: 14, edge: 0});
    unions(m, METER.w, 0.062, y, 0, 0.021, 0.0125);
    // the counter lies on top: a coloured ring (blue for cold water), the dial under glass
    m.slot('ring').lathe([0, 0.068, 0], [[0, 0], [0.0385, 0], [0.0395, 0.003], [0.0395, 0.034], [0.0375, 0.038], [0.0345, 0.038], [0.0345, 0.034], [0, 0.034]], {seg: 32});
    own(m, 'dial', plain('plastic', '#f6f5f0')).cylinder([0, 0.1018, 0], 0.0342, 0.001, {edge: 0, seg: 28});
    counter(m, [0, 0.1028, -0.012], 0.044, 0.0105, 8, 3, true);
    // the small star that shows the least trickle, and two pointers for the litres
    const star: P2[] = Array.from({length: 12}, (_, i) => { const a = i * Math.PI / 6, r = i % 2 ? 0.0032 : 0.0075; return [Math.cos(a) * r + 0.012, Math.sin(a) * r + 0.011]; });
    own(m, 'wheel', plain('plastic', RED), {work: {part: 'wheel'}}).extrude([0, 0.1032, 0], star, 0.001);
    for (const x of [-0.016, -0.002]) {
        own(m, 'dial-ring', DARK).extrude([x, 0.1028, 0.012], ellipseOutline(0.0062, 0.0062, 16), 0.0004, {holes: [ellipseOutline(0.0054, 0.0054, 16)]});
        own(m, 'needle', plain('plastic', RED)).box([x + 0.001, 0.103, 0.0105], [0.0011, 0.0006, 0.007], {r: 0, turn: 35});
    }
    m.slot('glass', {glass: true}).cylinder([0, 0.1052, 0], 0.0344, 0.0012, {edge: 0, seg: 28});
    if (p['reader'] === true) {
        // a clip over a part of the glass, with its aerial cable and light
        const half = Array.from({length: 13}, (_, i): P2 => [Math.cos(i * Math.PI / 12) * 0.0392, -0.002 - Math.sin(i * Math.PI / 12) * 0.037]);
        m.slot('reader').extrude([0, 0.095, 0], half, 0.015, {r: 0.002});
        led(m, true).box([0.02, 0.1095, -0.012], [0.007, 0.0008, 0.0035], {r: 0});
    }
    for (const x of [-0.082, 0.082]) clamp(m, [x, y, 0], 0.0125, back);
}

const FILTER: ItemSize = {w: 0.19, d: 0.12, h: 0.33};
function filter(m: Model): void {
    const y = 0.205, back = -FILTER.d / 2, z = back + WALL;
    unions(m, FILTER.w, 0.05, y, z, 0.021, 0.0125);
    alongX(m, 'body', -0.05, 0.05, y, z, 0.018);
    // the head, the clear cup with its sieve, the drain below
    const c = 0.002;
    m.slot('body').cylinder([0, y, z], 0.026, 0.02, {tilt: -90});
    m.slot('head').lathe([0, 0.163, c], [[0, 0], [0.04, 0], [0.042, 0.003], [0.042, 0.02], [0.036, 0.028], [0.036, 0.06], [0.04, 0.066], [0.04, 0.076], [0, 0.076]], {seg: 28});
    m.slot('glass', {glass: true}).lathe([0, 0.036, c], [[0, 0], [0.02, 0], [0.032, 0.012], [0.036, 0.03], [0.036, 0.13], [0, 0.13]], {seg: 28});
    m.slot('sieve').lathe([0, 0.05, c], [[0, 0], [0.018, 0], [0.018, 0.115], [0, 0.115]], {seg: 18});
    for (let i = 0; i < 4; i++) own(m, 'cage', WHITE).lathe([0, 0.052 + i * 0.03, c], [[0.018, 0], [0.0205, 0], [0.0205, 0.004], [0.018, 0.004]], {seg: 18});
    m.slot('head').lathe([0, 0.02, c], [[0, 0], [0.013, 0], [0.013, 0.012], [0.019, 0.016], [0.019, 0.024], [0, 0.024]], {seg: 16});
    m.slot('body').cylinder([0, 0, c], 0.0085, 0.022, {top: 0.0085, seg: 12});
    m.slot('knob').box([0, 0.0235, c + 0.02], [0.03, 0.008, 0.014], {r: 0.003});
    // the pressure reducer: a cap one turns, and the gauge that shows what is left
    m.slot('body').cylinder([0, 0.236, c], 0.032, 0.016, {seg: 24});
    m.slot('knob').lathe([0, 0.25, c], [[0, 0], [0.034, 0], [0.034, 0.05], [0.029, 0.066], [0.02, 0.08], [0, 0.08]], {seg: 24});
    for (let i = 0; i < 12; i++) m.slot('knob').box([Math.cos(i * Math.PI / 6) * 0.034, 0.255, c + Math.sin(i * Math.PI / 6) * 0.034], [0.003, 0.042, 0.004], {r: 0, turn: i * 30});
    m.slot('body').cylinder([0, 0.21, c + 0.03], 0.006, 0.016, {tilt: -90});
    gauge(m, [0, 0.21, 0.046], 0.025, 0.014, 55);
    for (const x of [-0.082, 0.082]) clamp(m, [x, y, z], 0.0125, back);
}

const VALVE: ItemSize = {w: 0.15, d: 0.09, h: 0.1};
function valve(m: Model, p: Params): void {
    const y = 0.025, back = -VALVE.d / 2, z = back + WALL, open = p['open'] === true;
    m.slot('body').lathe([-0.03, y, z], [[0, 0], [0.016, 0], [0.0205, 0.008], [0.023, 0.018], [0.023, 0.042], [0.0205, 0.052], [0.016, 0.06], [0, 0.06]], {roll: 90, seg: 20});
    unions(m, VALVE.w, 0.028, y, z);
    for (const x of [-0.062, 0.062]) clamp(m, [x, y, z], 0.011, back);
    if (p['drive'] !== 'motor') {
        alongZ(m, 'body', 0, y, z + 0.016, z + 0.042, 0.0095, {seg: 6});
        lever(m, 'lever', [0, y, z + 0.0425], 0.075, 90, turning([0, y, z + 0.0425], -Math.PI / 2, open));
        return;
    }
    // the drive sits on the neck of the valve; its pointer shows how it stands
    m.slot('body').cylinder([0, y + 0.018, z], 0.011, 0.012, {seg: 6});
    m.slot('case').box([0, 0.051, 0], [0.098, 0.041, 0.09], {r: 0.008});
    own(m, 'dark', DARK).cylinder([0.018, 0.0915, 0], 0.024, 0.0025, {seg: 24}).box([0, 0.0505, 0], [0.099, 0.0016, 0.0902], {r: 0});
    alongX(m, 'cable', -0.062, -0.047, 0.07, 0, 0.008, {seg: 8});
    const flags = {motion: {type: 'hinge' as const, turn: -Math.PI / 2}, pivot: [0.018, 0.093, 0] as [number, number, number], state: open ? 1 : 0};
    m.slot('lever', flags).box([0.018, 0.093, 0], [0.008, 0.007, 0.04], {r: 0.002});
    led(m, true, open ? LIT : ALARM).box([-0.028, 0.078, 0.0447], [0.016, 0.0045, 0.001], {r: 0});
}

const LEAK: ItemSize = {w: 0.07, d: 0.07, h: 0.025};
function leak(m: Model): void {
    m.slot('case').lathe([0, 0.002, 0], [[0, 0], [0.031, 0], [0.0345, 0.004], [0.035, 0.012], [0.033, 0.0195], [0.028, 0.0225], [0, 0.023]], {seg: 36});
    own(m, 'dark', DARK).lathe([0, 0.0068, 0], [[0.0344, 0], [0.0353, 0], [0.0353, 0.0014], [0.0344, 0.0014]], {seg: 36});
    for (let i = 0; i < 3; i++) own(m, 'contact', metal('steel')).cylinder([Math.cos(i * 2.094) * 0.024, 0, Math.sin(i * 2.094) * 0.024], 0.0032, 0.003, {seg: 10, edge: 0.0005});
    // a drop
    const drop: P2[] = [[0, -0.0205], ...Array.from({length: 13}, (_, i): P2 => { const a = (-30 + i * 20) * Math.PI / 180; return [Math.cos(a) * 0.0115, 0.003 + Math.sin(a) * 0.0115]; })];
    m.slot('drop').extrude([0, 0.0244, -0.001], drop, 0.0008);
    led(m, true).cylinder([0, 0.0235, 0.021], 0.002, 0.0012, {edge: 0, seg: 10});
}

const SOFTENER: ItemSize = {w: 0.35, d: 0.5, h: 0.6};
function softener(m: Model): void {
    const back = -SOFTENER.d / 2, front = SOFTENER.d / 2, w = SOFTENER.w;
    own(m, 'dark', DARK).box([0, 0, 0], [w - 0.03, 0.03, SOFTENER.d - 0.03], {r: 0});
    // one body: the salt in front under its sloping lid, the control head behind
    m.slot('body').extrude([0, 0, 0], [[back, 0.018], [front - 0.012, 0.018], [front, 0.034], [front, 0.345], [front - 0.006, 0.36], [0.002, 0.425], [-0.012, 0.44], [-0.05, 0.535], [-0.066, 0.548], [back + 0.012, 0.548], [back, 0.536]], w, {axis: 'x', r: 0.014, seg: 3, crease: 50});
    const slope = Math.atan2(0.425 - 0.36, front - 0.006 - 0.002) * 180 / Math.PI, mid: V3 = [0, 0.3935, (front - 0.006 + 0.002) / 2];
    m.slot('lid').slab([mid[0], mid[1] - 0.004, mid[2]], [w - 0.03, 0.02, 0.236], {corner: 0.022, r: 0.006, tilt: -slope});
    own(m, 'dark', DARK).box([0, 0.345, front - 0.0015], [0.1, 0.009, 0.003], {r: 0.001});
    // the head looks up at whoever stands in front of it
    const lean = Math.atan2(0.038, 0.095) * 180 / Math.PI;
    m.group({at: [0, 0.4875, -0.031], tilt: lean}, () => {
        own(m, 'dark', DARK).extrude([0, 0, 0.0005], rectOutline(0.2, 0.066, 0.012, 4), 0.003, {axis: 'z', r: 0.001, seg: 1});
        m.slot('screen', {glow: true}).box([-0.03, -0.022, 0.002], [0.11, 0.044, 0.0012], {r: 0});
        for (const [y, l] of [[0.009, 0.05], [-0.002, 0.075], [-0.013, 0.036]] as const) own(m, 'digit', plain('plastic', '#dff1ff')).box([-0.078 + l / 2, y, 0.0032], [l, 0.0042, 0.0004], {r: 0});
        for (const x of [0.048, 0.072]) own(m, 'button', plastic('#8f9698')).cylinder([x, -0.006, 0.0016], 0.0075, 0.002, {tilt: -90, edge: 0.0006, seg: 16});
        led(m, true).cylinder([0.06, 0.018, 0.0016], 0.0028, 0.0012, {tilt: -90, edge: 0, seg: 12});
    });
    // a drop on the front
    const drop: P2[] = [[0, 0.036], ...Array.from({length: 15}, (_, i): P2 => { const a = (24 - i * 16.3) * Math.PI / 180; return [Math.cos(a) * 0.02, Math.sin(a) * 0.02 - 0.006]; })];
    m.slot('drop').extrude([0, 0.215, front], drop, 0.0016, {axis: 'z', r: 0.0006, seg: 1});
    // the connections behind the head, hard and soft
    const z = back + WALL;
    m.slot('fitting').box([0, 0.544, z], [0.19, 0.022, 0.06], {r: 0.004});
    for (const [x, color, id] of [[-0.06, RED, 'ring-hard'], [0.06, BLUE, 'ring-soft']] as const) {
        m.slot('fitting').cylinder([x, 0.562, z], 0.0195, 0.016, {seg: 6});
        own(m, id, plain('plastic', color)).cylinder([x, 0.577, z], 0.0145, 0.006, {seg: 16, edge: 0});
        m.slot('pipe').cylinder([x, 0.57, z], 0.0125, 0.03, {seg: 14, edge: 0.0006});
    }
}

const LIFT: ItemSize = {w: 0.5, d: 0.4, h: 0.35};
/** the inside of the tank */
const SUMP = {w: 0.4, d: 0.34, h: 0.17, y: 0.02};
function lifting(m: Model): void {
    const t = m.slot('tank'), x0 = 0.02, top = 0.205;
    // a black tank with ribs, its rim bolted to the lid
    t.extrude([x0, 0, 0], rectOutline(0.43, 0.37, 0.05, 5), top, {r: 0.012, seg: 2});
    for (const s of [-1, 1]) for (const x of [-0.13, -0.045, 0.045, 0.13]) t.box([x0 + x, 0.01, s * 0.187], [0.016, top - 0.03, 0.026], {r: 0});
    t.extrude([x0, top - 0.02, 0], rectOutline(0.46, 0.4, 0.06, 6), 0.014, {r: 0.004, seg: 2});
    // the round cover one looks in through
    m.slot('lid').lathe([0.125, top - 0.008, 0.055], [[0, 0], [0.088, 0], [0.088, 0.014], [0.083, 0.019], [0.03, 0.021], [0.028, 0.03], [0, 0.03]], {seg: 32});
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) * Math.PI / 3; own(m, 'bolt', metal('steel')).cylinder([0.125 + Math.cos(a) * 0.075, top + 0.01, 0.055 + Math.sin(a) * 0.075], 0.006, 0.006, {seg: 6, edge: 0}); }
    // the motor of the pump stands on it, with fins for the heat
    const mx = -0.085, mz = 0.05, motor = m.slot('motor');
    motor.cylinder([mx, top - 0.008, mz], 0.082, 0.02, {seg: 26, edge: 0.001}).cylinder([mx, top + 0.01, mz], 0.062, 0.09, {seg: 20, edge: 0}).lathe([mx, top + 0.1, mz], [[0, 0], [0.07, 0], [0.07, 0.024], [0.058, 0.04], [0, 0.045]], {seg: 28});
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; motor.box([mx + Math.cos(a) * 0.064, top + 0.014, mz + Math.sin(a) * 0.064], [0.014, 0.084, 0.0045], {r: 0, turn: i * 22.5}); }
    led(m, true).box([mx, top + 0.116, mz + 0.0698], [0.014, 0.005, 0.0016], {r: 0});
    // what comes in from the left, the thinner pipe it is pushed up through, and the cable
    const pipe = m.slot('pipe'), y = 0.125;
    alongX(m, 'pipe', -0.25, -0.18, y, 0, 0.055, {seg: 24});
    alongX(m, 'pipe', -0.222, -0.196, y, 0, 0.064, {seg: 24, edge: 0.003});
    pipe.cylinder([0.07, top - 0.008, -0.12], 0.04, 0.03, {seg: 20, edge: 0}).cylinder([0.07, top + 0.02, -0.12], 0.027, 0.125, {seg: 18, edge: 0.0006});
    own(m, 'sleeve', plain('rubber', '#232527')).cylinder([0.07, top + 0.05, -0.12], 0.034, 0.05, {seg: 18, edge: 0});
    for (const h of [0.056, 0.084]) own(m, 'clip', metal('steel')).cylinder([0.07, top + h, -0.12], 0.0352, 0.008, {seg: 18, edge: 0});
    own(m, 'cable', plain('rubber')).tube(roundPath([[mx - 0.05, top + 0.125, mz - 0.03], [mx - 0.06, top + 0.125, -0.15], [mx - 0.06, 0.342, -0.16]], 0.03, 5), 0.006, {sides: 8});
}

const arrow = (x: number, s: number): string => polyPath([[x - s, -s], [x + s, 0], [x - s, s]]);
export const techWater: ItemType[] = [
    service({
        id: 'water-entry', name: {de: 'Wasser-Hausanschluss', en: 'Water service entry'}, keywords: ['hausanschluss', 'hauptabsperrventil', 'haupthahn', 'wasseranschluss', 'absperrhahn', 'main stop valve', 'mains', 'stopcock'], elevation: 0.4,
        ...fitting(ENTRY, entry), params: [flag('open', 'Offen', 'Open', true)], slots: [body, pipe, slot('steel', 'Spindel', 'Spindle', metal('steel')), slot('wheel', 'Handrad', 'Hand wheel', plastic(BLUE))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, w * 0.1)).line(ellipsePath(0, d * 0.2, w * 0.3, d * 0.2), linePath([0, -d / 2], [0, -d * 0.1], [w / 2, -d * 0.1])).paths,
        tech: {role: 'source', media: ['water'], equipment: 'water-entry', gate: 'open', ports: portsIn(ENTRY, () => [port('out', 'water', [ENTRY.w / 2, 0.06, -ENTRY.d / 2 + WALL], 'Ausgang ins Haus', 'Outlet to the house')])},
    }),
    service({
        id: 'water-meter', name: {de: 'Wasserzähler', en: 'Water meter'}, keywords: ['wasseruhr', 'wasserverbrauch', 'zähler', 'water gauge', 'consumption'], elevation: 0.9,
        ...fitting(METER, meter), params: [flag('reader', 'Auslesegerät', 'Reading head', false)],
        slots: [body, pipe, slot('ring', 'Zählwerk', 'Counter case', plastic(BLUE)), slot('glass', 'Glas', 'Glass', plain('glass')), slot('reader', 'Auslesegerät', 'Reading head', DARK)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d * 0.36), ellipsePath(0, 0, w * 0.21, d / 2)).line(rectPath(0, -d * 0.12, w * 0.22, d * 0.16), arrow(w * 0.38, d * 0.09)).paths,
        tech: {role: 'pass', media: ['water'], equipment: 'water-meter', ports: portsIn(METER, through(METER.w, 0.035, 0))},
    }),
    service({
        id: 'water-filter', name: {de: 'Hauswasserstation', en: 'Filter with pressure reducer'}, keywords: ['wasserfilter', 'filter', 'druckminderer', 'rückspülfilter', 'feinfilter', 'water filter', 'pressure regulator'], elevation: 0.73,
        ...fitting(FILTER, filter), slots: [body, pipe, slot('head', 'Filterkopf', 'Filter head', plastic('#3a3f45')), slot('glass', 'Filtertasse', 'Filter cup', plain('glass')), slot('sieve', 'Sieb', 'Sieve', metal('steel')), slot('knob', 'Druckminderer und Ablass', 'Reducer and drain', plastic(BLUE))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, -d / 2 + d * 0.33, w, d * 0.24), ellipsePath(0, d * 0.02, w * 0.23, d * 0.36)).dash(linePath([0, -d * 0.34], [0, d * 0.38])).paths,
        tech: {role: 'pass', media: ['water'], equipment: 'water-filter', ports: portsIn(FILTER, through(FILTER.w, 0.205, -FILTER.d / 2 + WALL))},
    }),
    service({
        id: 'valve', name: {de: 'Absperrventil', en: 'Shut-off valve'}, keywords: ['kugelhahn', 'absperrhahn', 'motorventil', 'ventil', 'hahn', 'ball valve', 'motor valve', 'stopcock'], elevation: 0.91,
        ...fitting(VALVE, valve), params: [choice('drive', 'Antrieb', 'Drive', [['lever', 'Hebel', 'Lever'], ['motor', 'Motor', 'Motor']]), flag('open', 'Offen', 'Open', true)],
        slots: [body, pipe, slot('lever', 'Hebel', 'Lever', plastic(RED)), slot('case', 'Motorgehäuse', 'Motor case', WHITE), slot('cable', 'Kabel', 'Cable', plain('rubber'))],
        symbol: ({w, d}, p) => {
            const plan = new Plan().body(rectPath(0, 0, w, d * 0.36), polyPath([[-w * 0.24, -d * 0.36], [w * 0.24, d * 0.36], [w * 0.24, -d * 0.36], [-w * 0.24, d * 0.36]]));
            return (p['drive'] === 'motor' ? plan.line(rectPath(0, 0, w * 0.2, d * 0.3)) : plan.line(linePath([0, 0], [0, d / 2]))).paths;
        },
        tech: {role: 'pass', media: ['water'], equipment: 'valve', gate: 'open', ports: portsIn(VALVE, through(VALVE.w, 0.025, -VALVE.d / 2 + WALL))},
    }),
    service({
        id: 'leak-sensor', name: {de: 'Wassermelder', en: 'Leak sensor'}, keywords: ['wassersensor', 'leckage', 'lecksensor', 'überschwemmung', 'wasserschaden', 'water sensor', 'flood', 'leakage'], mount: 'floor',
        ...fitting(LEAK, leak), slots: [slot('case', 'Gehäuse', 'Case', WHITE), slot('drop', 'Tropfen', 'Drop', plastic('#3f8fd6'))],
        symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(polyPath([[0, -w * 0.24], [w * 0.14, w * 0.06], [0, w * 0.2], [-w * 0.14, w * 0.06]])).paths,
        tech: {role: 'sink', media: ['water'], equipment: 'leak-sensor'},
    }),
    service({
        id: 'water-softener', name: {de: 'Enthärtungsanlage', en: 'Water softener'}, keywords: ['weichwasseranlage', 'wasserenthärter', 'entkalkungsanlage', 'kalk', 'salz', 'ionentauscher', 'softening', 'limescale', 'salt'], mount: 'floor', snapBack: true,
        ...fitting(SOFTENER, softener), slots: [slot('body', 'Gehäuse', 'Body', WHITE), slot('lid', 'Salzdeckel', 'Salt lid', plastic('#8fa3b3')), slot('screen', 'Anzeige', 'Display', plain('screen', '#23405a')), slot('drop', 'Tropfen', 'Drop', plastic('#3f8fd6')), slot('fitting', 'Anschlussblock', 'Connection block', BRASS), pipe],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, w * 0.06)).line(linePath([-w / 2, -d * 0.06], [w / 2, -d * 0.06]), polyPath([[0, d * 0.06], [w * 0.14, d * 0.24], [0, d * 0.34], [-w * 0.14, d * 0.24]])).paths,
        tech: {role: 'pass', media: ['water'], equipment: 'water-softener', ports: portsIn(SOFTENER, () => [port('in', 'water', [-0.06, SOFTENER.h, -SOFTENER.d / 2 + WALL], 'Hartes Wasser', 'Hard water'), port('out', 'water', [0.06, SOFTENER.h, -SOFTENER.d / 2 + WALL], 'Weiches Wasser', 'Soft water')])},
    }),
    // waste water is none of the media a line can carry: what it has for the lines is its supply
    service({
        id: 'lifting-unit', name: {de: 'Hebeanlage', en: 'Lifting unit'}, keywords: ['abwasserhebeanlage', 'fäkalienhebeanlage', 'abwasser', 'rückstau', 'pumpe', 'schmutzwasser', 'sewage', 'waste water', 'macerator', 'pump'], mount: 'floor',
        ...fitting(LIFT, lifting), slots: [slot('tank', 'Behälter', 'Tank', plastic('#3b3f43', 'matt')), slot('lid', 'Deckel', 'Lid', plastic('#56606a')), slot('motor', 'Motor', 'Motor', painted('#2f5f8a')), slot('pipe', 'Rohre', 'Pipes', plastic('#a3a7a8', 'matt'))],
        symbol: ({w, d}) => new Plan().body(rectPath(w * 0.04, 0, w * 0.92, d, w * 0.1)).line(ellipsePath(-w * 0.17, d * 0.125, w * 0.14, d * 0.175), ellipsePath(w * 0.25, d * 0.1375, w * 0.17, d * 0.21), linePath([-w / 2, -d * 0.13], [-w * 0.42, -d * 0.13]), linePath([-w / 2, d * 0.13], [-w * 0.42, d * 0.13])).paths,
        tech: {
            role: 'sink', media: ['power'], equipment: 'lifting-unit', ports: portsIn(LIFT, () => [port('feed', 'power', [-0.145, 0.342, -0.16], 'Stromanschluss', 'Power supply')]),
            tank: s => { const k = [s.w / LIFT.w, s.h / LIFT.h, s.d / LIFT.d] as const, size: V3 = [SUMP.w * k[0], SUMP.h * k[1], SUMP.d * k[2]]; return {litres: Math.round(size[0] * size[1] * size[2] * 1000), body: {at: [0.02 * k[0], SUMP.y * k[1], 0], size}, top: [0, s.h, 0]}; },
        },
    }),
];

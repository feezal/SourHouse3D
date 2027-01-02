// Garden watering: taps, valve boxes, sprinklers, pumps. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-irrigation` (catalog/groups.ts).
//
// What belongs in the ground has a negative elevation (catalog/tech.ts `sunkBy`): its box reaches from the lower end of what is buried up to
// what looks out. What turns while it waters is made of slots of its own, so whoever animates the house can turn it: `head` of the impact
// sprinkler about the upright through the piece's middle, `tube` and `jets` of the oscillating one about the line along x at TUBE of its height.
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, arcPath, ellipsePath, linePath, metal, plain, plastic, polyPath, rectOutline, rectPath, roundPath, spline} from '../kit/index.ts';
import type {P2, SlotFlags} from '../kit/index.ts';
import {gauge, lever, turning} from '../kit/services.ts';
import type {ItemSize, ItemType, ParamSpec, Params, PlanPath, SlotSpec, Tech, TechPort, Text} from '../types.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on = false): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const count = (id: string, de: string, en: string, def: number, min: number, max: number): ParamSpec => ({id, label: {de, en}, type: 'number', default: def, min, max, step: 1, unit: ''});
const metres = (id: string, de: string, en: string, def: number, min: number, max: number): ParamSpec => ({id, label: {de, en}, type: 'number', default: def, min, max, step: 0.1, unit: 'm'});
const SECTOR = (def: number): ParamSpec => ({id: 'sector', label: {de: 'Sektor', en: 'Sector'}, type: 'number', default: def, min: 40, max: 360, step: 5, unit: '°'});
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const SHARP = {r: 0};
const BLACK = plastic('#2b2d2f', 'matt'), BRASS = metal('brass'), STEEL = metal('steel');
const fixed = {resize: {w: false, d: false, h: false}};
const port = (id: string, de: string, en: string, medium: TechPort['medium'], at: V3, gate?: string): TechPort => ({id, medium, at, label: {de, en}, ...(gate ? {gate} : {})});
const IN = (at: V3, medium: TechPort['medium'] = 'garden'): TechPort => port('in', 'Zulauf', 'Inlet', medium, at);
const OUT = (at: V3, medium: TechPort['medium'] = 'garden'): TechPort => port('out', 'Ausgang', 'Outlet', medium, at);
const thing = (o: Omit<ItemType, 'category' | 'mount' | 'build'> & Partial<Pick<ItemType, 'mount'>> & {make(s: ItemSize, p: Params): Model}): ItemType => {
    const {make, ...rest} = o;
    return {category: 'outdoor', mount: 'floor', ...rest, ...(o.mount === 'wall' ? {snapBack: true} : {}), build: (s, p) => make(s, p).parts()};
};
const number = (v: number, digits = 1): Text => {
    const f = (l: string) => v.toLocaleString(l, {minimumFractionDigits: 0, maximumFractionDigits: digits});
    return {de: f('de-DE'), en: f('en-GB')};
};
const inUnit = (v: number, unit: string, digits?: number): Text => { const n = number(v, digits); return {de: `${n.de} ${unit}`, en: `${n.en} ${unit}`}; };

// ---- what a sprinkler wets ----

type Spray = ReturnType<NonNullable<Tech['spray']>>;
function wetted(s: Spray): number {
    return 'reach' in s ? (Math.PI * s.reach ** 2 * (s.to - s.from)) / 360 : s.size[0] * s.size[1];
}
/** Clockwise from the front, as the plan is seen: +y is the front, x to the right. */
function wetEdge(s: Spray): string {
    if (!('reach' in s)) return rectPath(s.at[0], s.at[2] + s.size[1] / 2, s.size[0], s.size[1]);
    const [x, , y] = s.at;
    if (s.to - s.from >= 359.9) return ellipsePath(x, y, s.reach);
    return `${arcPath(x, y, s.reach, s.from + 90, s.to + 90)}L${x} ${y}z`;
}
/** The parts of a type that every sprinkler has: it takes the garden's water at one port, and says what it wets. */
function sprinkler(at: (s: ItemSize) => V3, spray: NonNullable<Tech['spray']>, body: (s: ItemSize) => Plan): Pick<ItemType, 'tech' | 'facts' | 'symbol'> {
    return {
        tech: {role: 'sink', media: ['garden'], equipment: 'sprinkler', ports: s => [port('in', 'Schlauchanschluss', 'Hose connection', 'garden', at(s))], spray},
        facts: (s, p) => [{id: 'wetted', label: {de: 'Bewässerte Fläche', en: 'Watered area'}, value: inUnit(wetted(spray(s, p)), 'm²')}],
        symbol: (s, p): PlanPath[] => body(s).wet(wetEdge(spray(s, p))).paths,
    };
}

// ---- fittings ----

/** The ribs of a screwed ring that hands take hold of; `at` is its middle at the lower end, upright. */
function ribbed(m: Model, s: string, at: V3, r: number, h: number, n = 10): void {
    m.slot(s).extrude(at, range(n * 2).map((i): P2 => { const a = (i * Math.PI) / n, q = i % 2 ? r : r * 0.9; return [Math.cos(a) * q, Math.sin(a) * q]; }), h, {crease: 10});
}

/**
 * An electric valve for the ground: water goes along z, from the back to the front. A body with a flanged lid held by screws, on it the coil
 * with its two wires and a small lever for opening it by hand.
 */
function solenoid(m: Model, at: V3, long: number, on: boolean, fine: boolean): void {
    const [x, y, z] = at, axis = y + 0.024, b = m.slot('body'), cz = z + 0.016, pivot: V3 = [x, y + 0.092, cz];
    const ends = (make: (e: number) => void): void => { for (const e of [-1, 1]) m.group({at: [x, axis, z + e * (long / 2 - 0.0115)], tilt: 90}, () => make(e)); };
    if (fine) {
        b.cylinder([x, axis, z - long / 2], 0.0165, long, {tilt: -90, seg: 16, edge: 0});
        ends(() => ribbed(m, 'body', [0, -0.0115, 0], 0.024, 0.023, 8));
        for (const e of [-1, 1]) m.slot('dark').cylinder([x, axis, z + e * (long / 2 - 0.0008)], 0.013, 0.001, {tilt: e * -90, seg: 16, edge: 0});
        b.lathe([x, y + 0.004, z], [[0, 0], [0.017, 0], [0.028, 0.012], [0.031, 0.034], [0.031, 0.047], [0, 0.047]], {seg: 24});
        b.cylinder([x, y + 0.05, z], 0.04, 0.011, {seg: 28});
        b.lathe([x, y + 0.0605, z], [[0, 0], [0.04, 0], [0.04, 0.007], [0.034, 0.009], [0.028, 0.017], [0, 0.0195]], {seg: 28, crease: 50});
        // the coil stands over the way out
        m.slot('coil').cylinder([x, y + 0.078, cz], 0.0125, 0.052, {seg: 18, edge: 0.003}).cylinder([x, y + 0.078, cz], 0.0155, 0.01, {seg: 6, edge: 0.001});
        b.cylinder([x, y + 0.078, z - 0.014], 0.009, 0.015, {seg: 10, edge: 0});
    } else {
        ends(e => b.cylinder([0, e > 0 ? -0.0115 : -0.0235, 0], 0.023, 0.035, {seg: 6, edge: 0}));
        b.cylinder([x, y + 0.004, z], 0.022, 0.048, {top: 0.031, seg: 8, edge: 0}).cylinder([x, y + 0.05, z], 0.04, 0.02, {seg: 12, edge: 0}).cylinder([x, y + 0.069, z], 0.029, 0.0105, {seg: 8, edge: 0});
        m.slot('coil').cylinder([x, y + 0.078, cz], 0.0125, 0.052, {seg: 8, edge: 0});
    }
    const n = fine ? 6 : 3;
    for (const i of range(n)) {
        const a = ((i + 0.5) * 2 * Math.PI) / n, p: V3 = [x + Math.cos(a) * 0.0345, y + 0.068, z + Math.sin(a) * 0.0345];
        if (fine) m.slot('steel').cylinder(p, 0.0042, 0.0055, {seg: 6, edge: 0});
        else m.slot('steel').box(p, [0.0075, 0.0055, 0.0075], SHARP);
    }
    m.slot('lever', {motion: {type: 'hinge', turn: -Math.PI / 2}, pivot, state: on ? 1 : 0}).box([x + 0.018, y + 0.089, cz], [0.036, 0.006, 0.009], {r: fine ? 0.002 : 0});
}

// ---- the tap on the wall ----

const TAP_Y = 0.06, TAP_OUT = 0.044;
function outdoorTap({d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), back = -d / 2;
    b.lathe([0, TAP_Y, back], [[0, 0], [0.0275, 0], [0.0275, 0.002], [0.022, 0.007], [0.012, 0.009]], {tilt: -90, seg: 28});
    b.cylinder([0, TAP_Y, back], 0.0105, 0.05, {tilt: -90, seg: 16, edge: 0});
    // a hexagon for the spanner, and the round body with the ball in it
    b.extrude([0, TAP_Y, -0.029], range(6).map((i): P2 => [Math.cos((i * Math.PI) / 3) * 0.0165, Math.sin((i * Math.PI) / 3) * 0.0165]), 0.012, {axis: 'z', r: 0.0015, crease: 20});
    b.lathe([0, TAP_Y, -0.024], [[0.012, 0], [0.0165, 0.006], [0.0185, 0.014], [0.0185, 0.03], [0.0165, 0.038], [0.012, 0.043]], {tilt: -90, seg: 24});
    b.cylinder([0, TAP_Y + 0.014, 0], 0.0095, 0.02, {seg: 16, edge: 0.001}).cylinder([0, TAP_Y + 0.024, 0], 0.0125, 0.005, {seg: 6, edge: 0.0008});
    b.tube(roundPath([[0, TAP_Y, 0.012], [0, TAP_Y, TAP_OUT], [0, 0.03, TAP_OUT]], 0.02, 8), 0.0118, {sides: 16});
    b.cylinder([0, 0.0285, TAP_OUT], 0.0155, 0.01, {seg: 6, edge: 0.001});
    // the hose connection screwed to it, with the nipple a coupling clicks on
    ribbed(m, 'hose', [0, 0.0145, TAP_OUT], 0.0175, 0.0155, 14);
    m.slot('hose').lathe([0, 0, TAP_OUT], [[0.0065, 0], [0.0085, 0.001], [0.0085, 0.006], [0.007, 0.0075], [0.007, 0.0095], [0.0105, 0.0115], [0.0105, 0.0148]], {seg: 18});
    m.slot('dark').cylinder([0, -0.0002, TAP_OUT], 0.0066, 0.002, {seg: 14, edge: 0});
    const pivot: V3 = [0, TAP_Y + 0.034, 0], top = h - TAP_Y - 0.034;
    const s = m.slot('handle', {motion: {type: 'hinge', turn: -Math.PI / 2}, pivot, state: p.open ? 1 : 0});
    // wings to both sides: across the pipe it is closed, along it open
    s.cylinder(pivot, 0.0125, top, {seg: 18, edge: 0.002});
    const wing: P2[] = [[-0.035, 0.001], [-0.032, -0.0055], [-0.022, -0.0065], [0, -0.0095], [0.022, -0.0065], [0.032, -0.0055], [0.035, 0.001], [0.032, 0.0055], [0.022, 0.0065], [0, 0.0095], [-0.022, 0.0065], [-0.032, 0.0055]];
    s.extrude([0, pivot[1] + 0.001, 0], wing, 0.011, {r: 0.002, crease: 50});
    return m;
}

// ---- the controller ----

export const [ZERO, SIX, THREE] = ['1110111', '1101111', '1011011'];
/** Seven strokes make a digit; `at` is the middle of its lowest one. */
export function digit(m: Model, [x, y, z]: V3, on: string, k = 1, ink = m.slot('ink')): void {
    [[0, 0.0202, 1], [-1, 0.0108, 0], [1, 0.0108, 0], [0, 0.0097, 1], [-1, 0.0003, 0], [1, 0.0003, 0], [0, -0.0008, 1]].forEach(([s, dy, lies], i) => {
        if (on[i] === '1') ink.box([x + s! * 0.0038 * k, y + dy! * k, z], lies ? [0.0068 * k, 0.0016 * k, 0.0003] : [0.0016 * k, 0.0088 * k, 0.0003], SHARP);
    });
}

function controller({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), back = -d / 2, low = 0.014, face = d / 2 - 0.009, n = Number(p.stations);
    c.extrude([0, low + (h - low) / 2, back + (d - 0.009) / 2], rectOutline(w, h - low, 0.016), d - 0.009, {axis: 'z', r: 0.005});
    // where the cables go in from below
    for (const x of [-0.05, 0.03, 0.055]) m.slot('dark').cylinder([x, 0, 0], 0.009, low + 0.003, {seg: 14, edge: 0.001});
    const dark = m.slot('panel'), my = low + (h - low) * 0.56;
    dark.extrude([0, my, face + 0.001], rectOutline(w - 0.022, (h - low) * 0.74, 0.009), 0.004, {axis: 'z', r: 0.001});
    const z = face + 0.003;
    // time and station on the display, below it the keys
    m.slot('screen', {glow: true}).box([-0.043, my - 0.002, z], [0.074, 0.04, 0.0012], SHARP);
    const ink = m.slot('ink'), dy = my + 0.006;
    for (const [x, on] of [[-0.069, ZERO], [-0.056, SIX], [-0.037, THREE], [-0.024, ZERO]] as const) digit(m, [x, dy, z + 0.0012], on);
    for (const y of [0.0055, 0.0135]) ink.box([-0.0465, dy + y, z + 0.0012], [0.0018, 0.0018, 0.0003], SHARP);
    for (const i of range(3)) m.slot('keys').box([-0.068 + i * 0.025, my - 0.029, z], [0.019, 0.011, 0.0035], {r: 0.0015, seg: 1});
    // the dial, with a mark
    const kx = 0.046, ky = my + 0.004;
    m.slot('keys').lathe([kx, ky, z], [[0.027, 0], [0.027, 0.0015], [0.0225, 0.002], [0.021, 0.0068], [0.0195, 0.0078], [0, 0.0078]], {tilt: -90, seg: 32, crease: 45});
    dark.box([kx, ky + 0.007, z + 0.0076], [0.0022, 0.011, 0.0006], SHARP);
    for (const i of range(9)) { const a = ((i * 40 - 70) * Math.PI) / 180; m.slot('keys').box([kx + Math.cos(a) * 0.031, ky + Math.sin(a) * 0.031 - 0.0008, z], [0.0016, 0.0016, 0.0008], SHARP); }
    // a light per station
    for (const i of range(n)) m.slot('led', {glow: true}).cylinder([(i - (n - 1) / 2) * 0.02, low + 0.0115, face - 0.0005], 0.0028, 0.0022, {tilt: -90, seg: 10, edge: 0.0006});
    return m;
}

// ---- the valve box ----

const LID = 0.018, FLOOR = 0.09, WATER = 0.12;
/** 0.40 up to three valves, then a hand's width for each more */
const boxWide = (valves: number): number => 0.4 + Math.max(0, valves - 3) * 0.1;
const valveX = (w: number, n: number, i: number): number => (i - (n - 1) / 2) * Math.min(0.105, (w - 0.09) / n);
const GATES = range(6).map(i => `open${i + 1}`);
function valveBox({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('case'), n = Number(p.valves), rim = h - LID, wall = 0.007;
    const ring = (y: number, high: number, grow: number, hole: number): void => { b.extrude([0, y, 0], rectOutline(w - grow, d - grow, 0.03, 2), high, {holes: [rectOutline(w - hole, d - hole, 0.02, 2)]}); };
    ring(0, rim - 0.012, 0.03, 0.03 + 2 * wall);
    ring(rim - 0.03, 0.03, 0.006, 0.03 + 2 * wall);
    // upright ribs outside
    for (const s of [-1, 1]) {
        for (const i of range(4)) b.box([(i - 1.5) * (w - 0.09) / 3, 0, s * (d / 2 - 0.011)], [0.008, rim - 0.03, 0.01], SHARP);
        for (const i of range(2)) b.box([s * (w / 2 - 0.011), 0, (i - 0.5) * 0.15], [0.01, rim - 0.03, 0.008], SHARP);
    }
    m.slot('gravel').extrude([0, 0.002, 0], rectOutline(w - 0.038, d - 0.038, 0.02, 2), FLOOR - 0.002);
    // one pipe along the back feeds all of them
    const zi = -0.092, last = valveX(w, n, n - 1);
    m.slot('pipe').cylinder([-w / 2 + 0.001, WATER, zi], 0.014, last + w / 2 + 0.016, {roll: 90, seg: 12, edge: 0});
    m.slot('pipe').cylinder([-w / 2 + 0.03, WATER, zi], 0.02, 0.03, {roll: 90, seg: 8, edge: 0});
    for (const i of range(n)) {
        const x = valveX(w, n, i);
        m.slot('pipe').cylinder([x, WATER, zi], 0.013, 0.04, {tilt: -90, seg: 6, edge: 0}).cylinder([x, WATER, 0.05], 0.014, d / 2 - 0.051, {tilt: -90, seg: 6, edge: 0});
        solenoid(m, [x, WATER - 0.024, 0], 0.12, Boolean(p[GATES[i]!]), false);
        // the two wires come together at the back
        const top: V3 = [x, WATER - 0.024 + 0.126, 0.016];
        m.slot('wires').tube(spline<V3>([top, [x + 0.012, top[1] + 0.016, -0.03], [x + 0.02, WATER + 0.03, -0.1], [x + 0.06, WATER + 0.02, -0.112]], 3), 0.0025, {sides: 3});
    }
    m.slot('wires').tube([[valveX(w, n, 0), WATER + 0.02, -0.112], [w / 2 - 0.02, WATER + 0.022, -0.112]], 0.005, {sides: 6});
    // the lid, with raised ribs against slipping, a hole to lift it and a screw
    const back = -d / 2 + 0.006, l = m.slot('lid', {motion: {type: 'tilt', turn: (-105 * Math.PI) / 180}, pivot: [0, rim, back], state: p.lid ? 1 : 0});
    l.slab([0, rim, 0], [w, LID - 0.0035, d], {corner: 0.032, r: 0.004});
    const lw = w - 0.07, rows = 7;
    for (const i of range(rows)) {
        const z = (i - (rows - 1) / 2) * ((d - 0.08) / (rows - 1)), short = Math.abs(i - (rows - 1) / 2) < 1.5;
        for (const s of short ? [-1, 1] : [0]) l.box([s * (lw / 4 + 0.03), rim + LID - 0.005, z], [short ? lw / 2 - 0.06 : lw, 0.005, 0.011], SHARP);
    }
    l.box([0, rim + LID - 0.005, 0], [0.1, 0.0035, 0.075], {r: 0.0015, seg: 1});
    m.slot('steel', {motion: {type: 'tilt', turn: (-105 * Math.PI) / 180}, pivot: [0, rim, back], state: p.lid ? 1 : 0}).cylinder([0, rim + LID - 0.004, 0], 0.009, 0.004, {seg: 6, edge: 0});
    m.slot('dark', {motion: {type: 'tilt', turn: (-105 * Math.PI) / 180}, pivot: [0, rim, back], state: p.lid ? 1 : 0}).box([0, rim + LID - 0.004, d / 2 - 0.017], [0.04, 0.0008, 0.012], SHARP);
    return m;
}

// ---- sprinklers ----

const RISE = 0.09;
/** Let into the lawn: what is seen is its cap; with water on it the riser comes up, with the nozzle on it. */
function popup({h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), rotor = p.kind === 'rotor', up = {motion: {type: 'slide', by: [0, RISE, 0]}, pivot: [0, 0, 0], state: p.up ? 1 : 0} satisfies SlotFlags, r = rotor ? 0.0165 : 0.0085, nozzle = rotor ? 0.0195 : 0.0125;
    b.lathe([0, 0, 0], [[0, 0], [0.0125, 0], [0.0125, 0.011], [0.018, 0.013], [0.0215, 0.02], [0.0235, h - 0.022]], {seg: 10});
    // the cap one screws on, with grips round it and the hole for the riser
    b.lathe([0, h - 0.022, 0], [[0.0235, 0], [0.028, 0], [0.028, 0.0175], [0.0265, 0.0195], [nozzle + 0.0012, 0.0195], [nozzle + 0.0012, 0.004], [0, 0.004]], {seg: 16, crease: 30});
    for (const i of range(9)) { const a = (i * 2 * Math.PI) / 9; b.box([Math.cos(a) * 0.028, h - 0.021, Math.sin(a) * 0.028], [0.004, 0.0155, 0.005], {r: 0, turn: (a * 180) / Math.PI}); }
    m.slot('riser', up).cylinder([0, h - RISE - 0.004, 0], r, RISE - 0.008, {seg: 8, edge: 0});
    const top = m.slot('nozzle', up);
    if (rotor) {
        // a turning head under a rubber cover, one jet to the front
        top.lathe([0, h - 0.021, 0], [[0.0165, 0], [nozzle, 0.001], [nozzle, 0.019], [0.0175, 0.021], [0, 0.021]], {seg: 16, crease: 40});
        m.slot('dark', up).box([0, h - 0.0145, nozzle - 0.0022], [0.0095, 0.009, 0.003], SHARP).box([0, h - 0.0004, 0.006], [0.003, 0.0006, 0.014], SHARP);
    } else {
        top.lathe([0, h - 0.0135, 0], [[0.0085, 0], [0.0115, 0.001], [0.0115, 0.0065], [0.0095, 0.0072], [0.0095, 0.0088], [nozzle, 0.0095], [nozzle, 0.0125], [0.0105, 0.0135], [0, 0.0135]], {seg: 10, crease: 40});
        m.slot('dark', up).cylinder([0, h - 0.0004, 0], 0.003, 0.0006, {seg: 6, edge: 0});
    }
    return m;
}

const HOSE_Y = 0.155;
/** On a spike: a head of brass that an arm strikes on, beat by beat. */
function impact({d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), foot = 0.128;
    // two crossed blades to push into the ground, over them the step for the shoe
    const blade: P2[] = [[-0.0015, 0], [0.0015, 0], [0.013, foot], [-0.013, foot]];
    b.extrude([0, 0, 0], blade, 0.0035, {axis: 'z'}).extrude([0, 0, 0], blade, 0.0035, {axis: 'x'});
    b.box([0, foot - 0.001, 0], [0.085, 0.006, 0.026], {r: 0});
    b.cylinder([0, foot, 0], 0.0145, 0.054, {seg: 12, edge: 0, top: 0.0125});
    // the hose comes from behind
    b.cylinder([0, HOSE_Y, 0], 0.0095, d / 2 - 0.028, {tilt: 90, seg: 10, edge: 0});
    m.slot('hose').cylinder([0, HOSE_Y, -d / 2 + 0.034], 0.0145, 0.022, {tilt: 90, seg: 10, edge: 0}).cylinder([0, HOSE_Y, -d / 2 + 0.012], 0.0085, 0.012, {tilt: 90, seg: 10, edge: 0});
    const y = foot + 0.054, s = m.slot('head', {work: {part: 'head'}});
    s.cylinder([0, y, 0], 0.0155, 0.011, {seg: 6, edge: 0}).cylinder([0, y + 0.011, 0], 0.0115, 0.028, {seg: 8, edge: 0});
    // the barrel looks up to the front
    const from: V3 = [0, y + 0.024, -0.006], a = (27 * Math.PI) / 180, along = (l: number, up = 0): V3 => [0, from[1] + Math.sin(a) * l + Math.cos(a) * up, from[2] + Math.cos(a) * l - Math.sin(a) * up];
    s.tube([from, along(0.074)], 0.0098, {sides: 8}).tube([along(0.072), along(0.085)], 0.0125, {sides: 6}).tube([along(0.084), along(0.115)], 0.0078, {sides: 7, scale: t => 1 - 0.25 * t});
    m.slot('dark').tube([along(0.11), along(0.1155)], 0.0045, {sides: 5});
    // the bridge that holds the arm's axle, and the spring on it
    const top = h - 0.006, low = y + 0.036;
    for (const q of [-1, 1]) s.bar([[q * 0.0145, low - 0.012, -0.002], [q * 0.0145, top, -0.002]], 0.0045, 0.009, {up: [0, 0, 1]});
    s.box([0, top - 0.003, -0.002], [0.034, 0.006, 0.011], SHARP).cylinder([0, top, -0.002], 0.0055, 0.006, {seg: 6, edge: 0});
    const turns = 4, sh = top - 0.012 - low;
    m.slot('spring').lathe([0, low + 0.01, -0.002], range(turns * 2 + 1).map((i): P2 => [i % 2 ? 0.0092 : 0.0066, (i / (turns * 2)) * sh]), {seg: 6, crease: 80});
    // the arm in the middle of its swing: the spoon that the jet strikes, the weight behind
    m.group({at: [0, low + 0.0075, -0.002], turn: -52}, () => {
        s.bar([[0, 0, -0.092], [0, 0, 0.012], [0, 0.012, 0.1]], 0.007, 0.0065, {up: [0, 1, 0]});
        s.box([0, -0.006, -0.1], [0.018, 0.017, 0.026], {r: 0});
        s.box([0.003, 0.002, 0.107], [0.0035, 0.024, 0.026], {r: 0, turn: 22});
        s.cylinder([0, -0.004, 0], 0.0095, 0.009, {seg: 10, edge: 0});
    });
    return m;
}

const TUBE = 0.6;
/** Lies on the lawn on two skids; the bent tube with its row of jets rocks to and fro. */
function oscillating({w, d, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), y = h * TUBE, r = 0.0065, x1 = w / 2 - 0.022, x0 = -w / 2 + 0.088;
    for (const x of [x0 - 0.02, x1]) {
        b.tube(roundPath([[x, 0.014, -d / 2 + r], [x, r, -d / 2 + 0.018], [x, r, d / 2 - 0.018], [x, 0.014, d / 2 - r]], 0.012, 1), r, {sides: 5});
        b.bar([[x, r, -0.034], [x, y - 0.006, -0.002]], 0.012, 0.008, {up: [1, 0, 0]}).bar([[x, r, 0.034], [x, y - 0.006, 0.002]], 0.012, 0.008, {up: [1, 0, 0]});
    }
    b.tube([[x0 - 0.02, r, 0.036], [x1, r, 0.036]], 0.0045, {sides: 3}).tube([[x0 - 0.02, r, -0.036], [x1, r, -0.036]], 0.0045, {sides: 3});
    b.cylinder([x1 - 0.008, y, 0], 0.0125, 0.03, {roll: 90, seg: 6, edge: 0});
    // the drive, with the wheel one sets the width at, and the hose's end
    m.slot('drive').box([-w / 2 + 0.057, y - 0.029, 0], [0.056, 0.056, 0.052], {r: 0.008, seg: 1});
    b.cylinder([-w / 2 + 0.084, y, 0], 0.0195, 0.012, {roll: 90, seg: 10, edge: 0});
    m.slot('hose').cylinder([-w / 2 + 0.012, y, 0], 0.0145, 0.02, {roll: 90, seg: 8, edge: 0}).cylinder([-w / 2, y, 0], 0.0085, 0.012, {roll: 90, seg: 6, edge: 0});
    const from = x0 + 0.006, to = x1 - 0.006, bow = h - y - 0.0125, at = (t: number): V3 => [from + (to - from) * t, y + Math.sin(Math.PI * t) * bow, 0], n = 8;
    m.slot('tube', {work: {part: 'tube'}}).tube(range(8).map(i => at(i / 7)), 0.0085, {sides: 6});
    for (const i of range(n)) { const t = 0.08 + (0.84 * i) / (n - 1), q = at(t); m.slot('jets', {work: {part: 'tube'}}).box([q[0], q[1] + 0.0065, 0], [0.0062, 0.006, 0.0062], {r: 0, roll: (0.5 - t) * -46}); }
    return m;
}

// ---- the hose in its box ----

function hoseReel({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), back = -d / 2, z0 = back + 0.045, deep = d - 0.045 - 0.012, zm = z0 + deep / 2, y0 = 0.075, bh = h - y0 - 0.055;
    // the bracket at the wall it swings on
    dark.box([0, 0.09, back + 0.006], [0.12, h - 0.17, 0.012], SHARP).cylinder([0, 0.1, back + 0.028], 0.013, h - 0.19, {seg: 14});
    for (const y of [0.115, h - 0.13]) dark.box([0, y, back + 0.03], [0.05, 0.026, 0.05], SHARP);
    // the shell: flat below, round over the drum
    const shell = (grow: number): P2[] => { const a = w / 2 - grow, b = bh / 2 - grow; return range(40).map((i): P2 => { const t = (i * 2 * Math.PI) / 40, cs = Math.cos(t), sn = Math.sin(t), k = sn < 0 ? 2 / 5 : 2 / 2.6; return [Math.sign(cs) * a * Math.abs(cs) ** k, Math.sign(sn) * b * Math.abs(sn) ** k]; }); };
    c.extrude([0, y0 + bh / 2, zm], shell(0), deep, {axis: 'z', r: 0.03, seg: 3, crease: 50});
    // a joint all round where the two halves meet, and the round plate over the drum's end
    dark.extrude([0, y0 + bh / 2, zm], shell(-0.0015), 0.005, {axis: 'z', crease: 50});
    const front = z0 + deep, cy = y0 + bh * 0.53;
    dark.lathe([0, cy, front - 0.003], [[0.148, 0], [0.148, 0.007], [0.142, 0.009], [0, 0.009]], {tilt: -90, seg: 32});
    m.slot('accent').lathe([0, cy, front + 0.004], [[0.118, 0], [0.118, 0.0035], [0.106, 0.0035], [0.106, 0]], {tilt: -90, seg: 32});
    for (const i of range(6)) m.group({at: [0, cy, front + 0.0055], roll: i * 60}, () => c.box([0, 0.04, 0], [0.012, 0.055, 0.002], SHARP));
    c.cylinder([0, cy, front + 0.004], 0.032, 0.008, {tilt: -90, seg: 20, edge: 0.003});
    // to carry it by
    dark.tube(roundPath([[-0.095, y0 + bh - 0.02, zm], [-0.085, h - 0.0125, zm], [0.085, h - 0.0125, zm], [0.095, y0 + bh - 0.02, zm]], 0.03, 5), 0.0125, {sides: 12});
    // the guide the hose comes out of, below it the hose's end with a coupling that keeps it from slipping in
    const gx = w * 0.27, gz = zm + 0.02;
    dark.box([gx, y0 - 0.022, gz], [0.1, 0.05, 0.075], {r: 0.008, seg: 1});
    m.slot('hose').tube([[gx, 0.03, gz], [gx, y0 - 0.02, gz]], 0.0125, {sides: 12});
    m.slot('accent').cylinder([gx, 0, gz], 0.016, 0.036, {seg: 14, edge: 0.002}).cylinder([gx, 0.036, gz], 0.0195, 0.007, {seg: 14, edge: 0.001});
    // on the other side the short piece that goes to the tap
    const tx = -w * 0.3;
    m.slot('hose').tube(spline<V3>([[tx, y0 + 0.02, back + 0.07], [tx, 0.045, back + 0.068], [tx - 0.02, 0.02, back + 0.062], [tx - 0.06, 0.017, back + 0.055]], 4), 0.0095, {sides: 10});
    m.slot('accent').cylinder([tx - 0.055, 0.017, back + 0.055], 0.0145, 0.03, {roll: -90, seg: 14, edge: 0.001});
    return m;
}

// ---- the pump ----

const PUMP_Y = 0.115;
/** A jet pump: the motor under its hood to the left, the pump's round housing to the right, suction in front of it, pressure above. */
function gardenPump(m: Model, {w, d, h}: ItemSize): Model {
    const c = m.slot('case'), dark = m.slot('dark'), st = m.slot('housing'), y = PUMP_Y, r = 0.075, xl = -w / 2, xm = 0.055;
    // feet: a plate with two rails
    dark.box([-0.03, 0.012, 0], [0.24, 0.01, d - 0.04], SHARP);
    for (const s of [-1, 1]) dark.box([-0.03, 0, s * (d / 2 - 0.014)], [0.26, 0.024, 0.028], {r: 0.006});
    for (const x of [-0.11, 0.045]) dark.box([x, 0.02, 0], [0.026, 0.035, 0.11], SHARP);
    // the motor with its cooling fins, behind it the fan under a slotted hood
    c.cylinder([xl + 0.05, y, 0], r - 0.007, xm - xl - 0.06, {roll: 90, seg: 32, edge: 0});
    for (const i of range(18)) { const a = (i * 2 * Math.PI) / 18; if (Math.sin(a) < 0.8) m.group({at: [xl + 0.052, y, 0], tilt: 90 - (a * 180) / Math.PI}, () => c.box([(xm - xl - 0.072) / 2, r - 0.009, 0], [xm - xl - 0.072, 0.011, 0.003], SHARP)); }
    c.lathe([xl, y, 0], [[0, 0], [r * 0.74, 0], [r * 0.96, 0.01], [r, 0.02], [r, 0.056], [0, 0.056]], {roll: 90, seg: 32});
    for (const i of range(7)) dark.box([xl + 0.0006, y - 0.0395 + i * 0.0125, 0], [0.002, 0.005, 2 * Math.sqrt(Math.max(0, 0.05 ** 2 - (i * 0.0125 - 0.037) ** 2))], SHARP);
    // the box with the switch on top
    c.box([-0.075, y + r - 0.012, 0], [0.13, 0.05, 0.075], {r: 0.01});
    m.slot('switch').box([-0.075, y + r + 0.004, 0.036], [0.034, 0.022, 0.006], {r: 0.002});
    // the pump: a ring that clamps it to the motor, and a housing with a round shoulder
    st.cylinder([xm - 0.012, y, 0], r + 0.012, 0.014, {roll: 90, seg: 36, edge: 0.003});
    st.lathe([xm, y, 0], [[0, 0], [r + 0.006, 0], [r + 0.006, 0.055], [r - 0.004, 0.076], [r - 0.024, 0.088], [0.03, 0.093], [0, 0.093]], {roll: 90, seg: 32, crease: 60});
    dark.cylinder([xm + 0.09, y, 0], 0.029, 0.03, {roll: 90, seg: 6, edge: 0.002}).cylinder([xm + 0.115, y, 0], 0.0205, w / 2 - xm - 0.115, {roll: 90, seg: 16, edge: 0.001});
    const px = xm + 0.04;
    dark.cylinder([px, y + r - 0.004, 0], 0.029, 0.026, {seg: 6, edge: 0.002}).cylinder([px, y + r + 0.02, 0], 0.0205, 0.028, {seg: 16, edge: 0.001});
    // a plug to fill it, and to drain it
    dark.cylinder([xm + 0.062, y - 0.05, 0.058], 0.01, 0.014, {tilt: -90, seg: 6, edge: 0.001});
    // the handle from the motor's end to the pump
    dark.tube(roundPath([[-0.16, y + r - 0.012, 0], [-0.16, h - 0.011, 0], [0.04, h - 0.011, 0], [0.052, y + r + 0.004, 0]], 0.03, 4), 0.011, {sides: 10});
    // its cable
    dark.tube(spline<V3>([[-0.12, y + r + 0.01, -0.034], [-0.13, y + r - 0.005, -0.075], [-0.14, 0.06, -0.09], [-0.15, 0.006, -0.093], [-0.19, 0.005, -0.09]], 3), 0.0042, {sides: 5});
    return m;
}

// ---- the tank ----

const PALLET = 0.15, FRAME = 0.011;
function palletTank({w, d, h}: ItemSize): Model {
    const m = new Model(), wood = m.slot('pallet'), t = 0.022;
    // the pallet: nine blocks, boards under and over them
    for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) wood.box([x * (w / 2 - 0.07), t, z * (d / 2 - 0.05)], [0.14, PALLET - 3 * t, 0.1], SHARP);
    for (const z of [-1, 0, 1]) wood.box([0, 0, z * (d / 2 - 0.05)], [w, t, 0.1], SHARP).box([0, PALLET - 2 * t, z * (d / 2 - 0.05)], [w, t, 0.1], SHARP);
    for (const i of range(7)) wood.box([(i - 3) * ((w - 0.12) / 6), PALLET - t, 0], [0.12, t, d], SHARP);
    // the bottle inside the cage
    const iw = w - 0.07, id = d - 0.07, y0 = PALLET + 0.012, top = h - 0.045;
    m.slot('body').box([0, y0, 0], [iw, top - y0, id], {r: 0.06, seg: 3});
    m.slot('body').cylinder([0, top - 0.008, 0], 0.095, 0.018, {seg: 24, edge: 0});
    m.slot('cap').cylinder([0, top + 0.008, 0], 0.08, h - top - 0.008, {seg: 24, edge: 0.004});
    for (const i of range(4)) m.group({turn: i * 45 + 22}, () => m.slot('cap').box([0, h - 0.008, 0], [0.13, 0.007, 0.008], SHARP));
    // the cage: bars round it, bars up and down
    const cage = m.slot('cage'), cw = w - 2 * FRAME, cd = d - 2 * FRAME, loop = rectOutline(cw, cd, 0.06, 2), high = top - 0.01;
    for (const [i, v] of [0.012, 0.2, 0.4, 0.6, 0.8, 1].entries()) cage.tube(loop.map(([x, z]): V3 => [x, PALLET + (high - PALLET) * v, z]), i === 0 || i === 5 ? FRAME : 0.0085, {closed: true, sides: 5});
    const post = (x: number, z: number): void => { cage.tube([[x, PALLET, z], [x, high, z]], 0.0085, {sides: 4}); };
    const nx = Math.round((w - 0.2) / 0.16), nz = Math.round((d - 0.2) / 0.16);
    for (const i of range(nx + 1)) for (const s of [-1, 1]) if (s < 0 || Math.abs(i - nx / 2) > 0.6) post((i / nx - 0.5) * (w - 0.18), s * cd / 2);
    for (const i of range(nz + 1)) for (const s of [-1, 1]) post(s * cw / 2, (i / nz - 0.5) * (d - 0.18));
    for (const s of [-1, 1]) cage.tube([[s * w * 0.2, high, -cd / 2], [s * w * 0.2, top + 0.007, -cd / 2 + 0.07], [s * w * 0.2, top + 0.007, cd / 2 - 0.07], [s * w * 0.2, high, cd / 2]], 0.0085, {sides: 5});
    // a plate to write on
    m.slot('plate').box([w * 0.22, PALLET + (high - PALLET) * 0.62, d / 2 - 0.004], [w * 0.26, 0.2, 0.004], SHARP);
    // the tap in front, low in a recess
    const vy = tapY, vz = d / 2;
    m.slot('valve').cylinder([0, vy, id / 2 - 0.01], 0.045, 0.02, {tilt: -90, seg: 18, edge: 0}).cylinder([0, vy, id / 2], 0.031, vz - id / 2 - 0.018, {tilt: -90, seg: 18, edge: 0});
    ribbedFront(m, 'cap', [0, vy, vz - 0.022], 0.038, 0.022);
    m.slot('cap').box([0, vy + 0.03, vz - 0.034], [0.016, 0.03, 0.012], {r: 0.002}).box([0.028, vy + 0.056, vz - 0.034], [0.085, 0.012, 0.018], {r: 0.004});
    return m;
}
const tapY = PALLET + 0.075;
function ribbedFront(m: Model, s: string, at: V3, r: number, h: number): void {
    m.group({at, tilt: -90}, () => ribbed(m, s, [0, 0, 0], r, h, 10));
}
const TANKS: {label: string; litres: number; size: ItemSize}[] = [{label: '1000 l', litres: 1000, size: {w: 1.2, d: 1, h: 1.16}}, {label: '600 l', litres: 600, size: {w: 1.2, d: 0.8, h: 1.01}}];
const inside = (s: ItemSize): V3 => [s.w - 0.07, s.h - 0.045 - PALLET - 0.012, s.d - 0.07];
const room = (s: ItemSize): number => inside(s).reduce((a, b) => a * b, 1);
/** The usual ones hold what is written on them; one of another size as much as its box has room for. */
const held = (s: ItemSize): number => TANKS.find(t => t.size.w === s.w && t.size.d === s.d && t.size.h === s.h)?.litres ?? Math.round((room(s) / room(TANKS[0]!.size)) * 100) * 10;

// ---- the sensor ----

function soilSensor({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), above = h - 0.12;
    // two blades that measure in the ground
    dark.extrude([0, 0, 0], [[-0.011, 0.012], [-0.008, 0], [-0.005, 0.012], [-0.004, 0.1], [0.004, 0.1], [0.005, 0.012], [0.008, 0], [0.011, 0.012], [0.011, above + 0.01], [-0.011, above + 0.01]], 0.003, {axis: 'z'});
    c.extrude([0, above + 0.042, 0], rectOutline(0.022, 0.084, 0.006), 0.011, {axis: 'z', r: 0.003});
    // its head, leaning back a little, with a small solar cell
    c.lathe([0, above + 0.076, 0], [[0, 0], [0.0095, 0], [w / 2, 0.022], [w / 2, 0.036], [w / 2 - 0.003, 0.0405], [0, 0.0405]], {seg: 28, squash: d / w});
    m.slot('cell').cylinder([0, h - 0.0036, 0], w / 2 - 0.0045, 0.0036, {seg: 24, edge: 0.0008});
    m.slot('led', {glow: true}).cylinder([0, above + 0.066, 0.005], 0.0022, 0.0016, {tilt: -90, seg: 10, edge: 0.0004});
    return m;
}

// ---- under the tap ----

/** So far from the wall the water leaves an outdoor tap; what is screwed under one has its inlet there. */
const UNDER_TAP = 0.109;
/** What hangs under a tap is held off the wall by an arm with a plate. */
function holder(m: Model, y: number, back: number, to: number): void {
    m.slot('dark').box([0, y - 0.018, back + 0.003], [0.036, 0.036, 0.006], {r: 0.002}).box([0, y - 0.006, (back + to) / 2], [0.014, 0.012, to - back], {r: 0.002});
}
/** The end a hose is clicked on, looking down; `y` is its upper end. */
function nipple(m: Model, x: number, y: number, z: number): void {
    m.slot('hose').lathe([x, 0, z], [[0.0065, 0], [0.0085, 0.001], [0.0085, 0.006], [0.007, 0.0075], [0.007, 0.0095], [0.0105, 0.0115], [0.0105, y]], {seg: 18});
    m.slot('dark').cylinder([x, -0.0002, z], 0.0066, 0.002, {seg: 14, edge: 0});
}

const TIMER: ItemSize = {w: 0.12, d: 0.16, h: 0.15};
/** A box with a display and a dial, screwed under the tap by a ring, the hose below it. */
function tapTimer({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), z = UNDER_TAP - d / 2, front = d / 2 - 0.008, back = -0.022, y0 = 0.026, y1 = h - 0.028, my = (y0 + y1) / 2;
    c.extrude([0, my, (front + back) / 2], rectOutline(w, y1 - y0, 0.02), front - back, {axis: 'z', r: 0.008});
    holder(m, my, -d / 2, back + 0.003);
    // the ring one turns by hand, with the hole the tap goes into
    m.slot('hose').cylinder([0, y1 - 0.002, z], 0.014, 0.01, {seg: 18, edge: 0});
    ribbed(m, 'hose', [0, h - 0.022, z], 0.022, 0.022, 14);
    m.slot('dark').cylinder([0, h - 0.0008, z], 0.0135, 0.001, {seg: 18, edge: 0});
    nipple(m, 0, y0 + 0.004, z);
    const face = front - 0.0005;
    m.slot('panel').extrude([0, my, face], rectOutline(w - 0.014, y1 - y0 - 0.014, 0.014), 0.003, {axis: 'z', r: 0.001});
    const f = face + 0.0025;
    m.slot('screen', {glow: true}).box([-0.019, my - 0.006, f], [0.058, 0.034, 0.0012], SHARP);
    for (const [x, on] of [[-0.039, ZERO], [-0.028, SIX], [-0.0115, THREE], [-0.0005, ZERO]] as const) digit(m, [x, my + 0.002, f + 0.0012], on, 0.9);
    for (const y of [0.006, 0.0135]) m.slot('ink').box([-0.0198, my + y, f + 0.0012], [0.0016, 0.0016, 0.0003], SHARP);
    for (const i of range(2)) m.slot('keys').box([-0.033 + i * 0.027, my - 0.027, f], [0.02, 0.012, 0.003], {r: 0.0015, seg: 1});
    // the dial, and over it a light that says the water is on
    m.slot('keys').lathe([0.032, my - 0.007, f - 0.002], [[0.0165, 0], [0.0155, 0.0072], [0.0145, 0.008], [0, 0.008]], {tilt: -90, seg: 28, crease: 45});
    m.slot('panel').box([0.032, my - 0.0015, f + 0.0058], [0.002, 0.009, 0.0006], SHARP);
    m.slot('led', p.open ? {glow: true} : {finish: plastic('#4b5054')}).cylinder([0.032, my + 0.021, f - 0.0005], 0.0034, 0.0022, {tilt: -90, seg: 12, edge: 0.0006});
    return m;
}

const SPLIT: Record<string, number> = {2: 0.16, 4: 0.24};
const waysOut = (p: Params): number => (String(p.outlets) === '4' ? 4 : 2);
const wayX = (w: number, n: number, i: number): number => (i - (n - 1) / 2) * ((w - 0.04) / n);
/** One way in from above, two or four out below, each with a lever of its own. */
function distributor({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), z = UNDER_TAP - d / 2, y = 0.052, n = waysOut(p);
    b.cylinder([-w / 2, y, z], 0.0165, w, {roll: 90, seg: 20, edge: 0.003});
    holder(m, y, -d / 2, z - 0.01);
    b.cylinder([0, y, z], 0.0145, h - y - 0.018, {seg: 16, edge: 0});
    ribbed(m, 'hose', [0, h - 0.023, z], 0.021, 0.023, 14);
    m.slot('dark').cylinder([0, h - 0.0008, z], 0.013, 0.001, {seg: 18, edge: 0});
    for (const i of range(n)) {
        const x = wayX(w, n, i);
        b.cylinder([x, 0.024, z], 0.0135, y - 0.024, {seg: 16, edge: 0}).cylinder([x, y, z], 0.0125, 0.0225, {tilt: -90, seg: 16, edge: 0});
        nipple(m, x, 0.026, z);
        // along the pipe below it the lever is open, across it shut
        lever(m, 'lever', [x, y, z + 0.0205], 0.036, 0, turning([x, y, z + 0.0205], -Math.PI / 2, Boolean(p[GATES[i]!])));
    }
    return m;
}

// ---- the cart ----

/** A drum between two bent tubes, wheels behind, a handle to pull it by, a crank to wind it up. */
function hoseCart({w, d, h}: ItemSize): Model {
    const m = new Model(), f = m.slot('frame'), dark = m.slot('dark'), a = m.slot('accent'), t = 0.0125, x = w / 2 - 0.075, cy = 0.31, cz = 0.015, wz = -d / 2 + 0.095;
    for (const s of [-1, 1]) {
        f.tube(roundPath([[s * x, t, d / 2 - t], [s * x, cy, cz], [s * x, h - t, -d / 2 + t + 0.01]], 0.08, 4), t, {sides: 10});
        f.tube([[s * x, cy - 0.3 * (cy - t), cz + 0.3 * (d / 2 - t - cz)], [s * x, 0.095, wz]], t * 0.85, {sides: 8});
        // the wheels
        m.group({at: [s * (w / 2 - 0.0425), 0.095, wz], roll: 90}, () => {
            dark.lathe([0, -0.0175, 0], [[0.06, 0.003], [0.088, 0], [0.095, 0.006], [0.095, 0.029], [0.088, 0.035], [0.06, 0.032]], {seg: 24, crease: 40});
            a.cylinder([0, -0.0145, 0], 0.062, 0.029, {seg: 24, edge: 0});
        });
    }
    f.tube([[-x, h - t, -d / 2 + t + 0.01], [x, h - t, -d / 2 + t + 0.01]], t, {sides: 10}).tube([[-x, t, d / 2 - t], [x, t, d / 2 - t]], t, {sides: 10}).tube([[-w / 2 + 0.03, 0.095, wz], [w / 2 - 0.03, 0.095, wz]], 0.008, {sides: 8});
    dark.cylinder([-x + 0.05, h - t, -d / 2 + t + 0.01], 0.0165, 2 * x - 0.1, {roll: 90, seg: 14, edge: 0.003});
    // the drum: two discs with holes, on it the hose, turn beside turn
    const r = 0.17, half = x - 0.028;
    for (const s of [-1, 1]) {
        m.group({at: [s * half, cy, cz], roll: 90}, () => {
            a.lathe([0, -0.005, 0], [[0, 0], [r - 0.006, 0], [r, 0.003], [r, 0.007], [r - 0.006, 0.01], [0, 0.01]], {seg: 32, crease: 40});
            for (const i of range(6)) m.group({turn: i * 60}, () => dark.cylinder([0.105, s > 0 ? 0.0046 : -0.0056, 0], 0.026, 0.001, {seg: 12, edge: 0}));
        });
        f.cylinder([s > 0 ? half : -x - t, cy, cz], 0.018, x + t - half, {roll: 90, seg: 16, edge: 0.002});
    }
    const turns = 11, step = (2 * half - 0.008) / turns;
    m.slot('hose').lathe([-half + 0.004, cy, cz], [[0.05, 0], ...range(turns).flatMap(i => range(3).map((k): P2 => [0.126 + Math.sin(((k + 0.5) / 3) * Math.PI) * step * 0.5, (i + (k + 0.5) / 3) * step])), [0.05, 2 * half - 0.008]], {roll: 90, seg: 24, crease: 70});
    // its end hangs out in front, with a nozzle
    const ex = 0.06;
    m.slot('hose').tube(spline<V3>([[ex, cy + 0.03, cz + 0.13], [ex, cy - 0.06, cz + 0.16], [ex, 0.12, d / 2 - 0.045], [ex, 0.075, d / 2 - 0.04]], 5), 0.0095, {sides: 10});
    a.cylinder([ex, 0.03, d / 2 - 0.04], 0.011, 0.05, {top: 0.0155, seg: 14, edge: 0.001});
    // where the hose from the tap is clicked on, and the crank on the other side
    a.cylinder([-w / 2, cy, cz], 0.0135, w / 2 - x, {roll: 90, seg: 14, edge: 0.001});
    const kx = w / 2 - 0.045;
    f.cylinder([x, cy, cz], 0.009, kx - x + 0.006, {roll: 90, seg: 10, edge: 0});
    dark.bar([[kx, cy, cz], [kx, cy + 0.085, cz + 0.05]], 0.02, 0.01, {up: [1, 0, 0]}).cylinder([kx - 0.004, cy + 0.085, cz + 0.05], 0.011, w / 2 - kx + 0.004, {roll: 90, seg: 14, edge: 0.003});
    return m;
}

// ---- small ones for beds ----

const BURIED = 0.07, MICRO = 0.12;
/** A peg with a drip head on it, as it stands at the foot of a plant. */
function dripper({w, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body'), y = h - 0.03;
    b.cylinder([0, 0, 0], 0.0006, y + 0.002, {top: 0.0032, seg: 6, edge: 0});
    b.cylinder([0, y, 0], w / 2, 0.01, {seg: 14, edge: 0.001});
    m.slot('head').cylinder([0, y + 0.0095, 0], w / 2 - 0.001, 0.0125, {top: w / 2 - 0.0035, seg: 14, edge: 0.001});
    m.slot('hose').cylinder([0, y + 0.02, 0], 0.0032, h - y - 0.02, {seg: 8, edge: 0});
    m.slot('dark').cylinder([0, y + 0.004, w / 2 - 0.0012], 0.0022, 0.0012, {tilt: -90, seg: 8, edge: 0});
    return m;
}
/** A thin rod with a small head that sprays all round. */
function microSprayer({w, h}: ItemSize): Model {
    const m = new Model(), b = m.slot('body');
    b.extrude([0, 0, 0], [[-0.0006, 0], [0.0006, 0], [0.0055, MICRO - 0.02], [-0.0055, MICRO - 0.02]], 0.002, {axis: 'z'}).extrude([0, 0, 0], [[-0.0006, 0], [0.0006, 0], [0.0055, MICRO - 0.02], [-0.0055, MICRO - 0.02]], 0.002, {axis: 'x'});
    b.cylinder([0, MICRO - 0.022, 0], 0.0034, h - MICRO - 0.01, {seg: 8, edge: 0}).cylinder([0, MICRO - 0.022, 0], w / 2, 0.004, {seg: 14, edge: 0});
    // the thin hose goes in just over the ground
    m.slot('hose').cylinder([0, MICRO + 0.012, 0], 0.0032, w / 2, {tilt: 90, seg: 8, edge: 0});
    const y = h - 0.034;
    m.slot('head').cylinder([0, y, 0], 0.0058, 0.016, {seg: 12, edge: 0.0008});
    // the bridge over the jet, and the small plate it is thrown from
    for (const s of [-1, 1]) m.slot('head').box([s * 0.0072, y + 0.008, 0], [0.0022, h - y - 0.008, 0.004], SHARP);
    m.slot('head').cylinder([0, h - 0.005, 0], w / 2, 0.005, {seg: 14, edge: 0.0008}).cylinder([0, h - 0.0098, 0], 0.0008, 0.005, {top: 0.0055, seg: 10, edge: 0});
    return m;
}

/** On an arm in front of the wall, so that the rain gets at it: a cup with a slotted rim, in it the disc that swells. */
function rainSensor({w, d, h}: ItemSize): Model {
    const m = new Model(), c = m.slot('case'), dark = m.slot('dark'), r = w / 2, z = d / 2 - r, back = -d / 2;
    c.box([0, 0.012, back + 0.003], [0.046, 0.082, 0.006], {r: 0.002});
    for (const y of [0.024, 0.082]) m.slot('steel').cylinder([0, y, back + 0.0055], 0.0045, 0.0012, {tilt: -90, seg: 12, edge: 0.0004});
    c.box([0, 0.042, (back + z) / 2], [0.016, 0.02, z - back], {r: 0.003});
    // the body with battery and radio, over it the cup
    c.lathe([0, 0, z], [[0, 0], [0.02, 0], [0.0235, 0.004], [0.0235, 0.058], [r - 0.002, 0.07], [r, 0.074], [r, 0.082], [0, 0.082]], {seg: 32, crease: 40});
    dark.cylinder([0, 0.081, z], r - 0.007, h - 0.0935, {seg: 28, edge: 0});
    for (const i of range(14)) { const a = (i * 2 * Math.PI) / 14; c.box([Math.cos(a) * (r - 0.0045), 0.0755, z + Math.sin(a) * (r - 0.0045)], [0.006, h - 0.084, 0.005], {r: 0, turn: (a * 180) / Math.PI}); }
    c.lathe([0, h - 0.0125, z], [[r - 0.013, 0], [r, 0], [r, 0.01], [r - 0.0025, 0.0125], [r - 0.008, 0.0125], [r - 0.013, 0.004]], {seg: 32, crease: 40});
    m.slot('disc').cylinder([0, h - 0.0135, z], r - 0.012, 0.005, {seg: 24, edge: 0.001});
    // a drop says what it is for
    m.slot('sign').extrude([0, 0.03, z + 0.0228], range(18).map((i): P2 => { const a = (i / 18) * 2 * Math.PI, s = Math.sin(a), k = s > 0 ? 1 - 0.55 * s : 1; return [Math.cos(a) * 0.0062 * k, s * (s > 0 ? 0.0115 : 0.0062)]; }), 0.0014, {axis: 'z'});
    m.slot('led', {glow: true}).cylinder([0, 0.0105, z + 0.0222], 0.002, 0.0018, {tilt: -90, seg: 10, edge: 0.0004});
    return m;
}

// ---- pump on a vessel ----

const ON_VESSEL = 0.27;
/** The pump of the garden on a lying vessel that keeps the pressure, with a gauge and the switch that starts it when a tap is opened. */
function waterworks({w, d, h}: ItemSize): Model {
    const m = new Model(), v = m.slot('vessel'), dark = m.slot('dark'), r = 0.115, y = 0.14, z = 0;
    v.lathe([-w / 2, y, z], [[0, 0], [0.045, 0.002], [0.085, 0.018], [0.107, 0.045], [r, 0.085], [r, w - 0.085], [0.107, w - 0.045], [0.085, w - 0.018], [0.045, w - 0.002], [0, w]], {roll: 90, seg: 32, crease: 50});
    v.lathe([-0.006, y, z], [[r - 0.004, 0], [r + 0.003, 0], [r + 0.003, 0.012], [r - 0.004, 0.012]], {roll: 90, seg: 36, crease: 30});
    // its feet reach as wide as the pump is deep
    for (const x of [-0.14, 0.14]) for (const s of [-1, 1]) v.bar([[x, y - 0.06, s * 0.085], [x, 0.004, s * (d / 2 - 0.045)], [x, 0.004, s * d / 2]], 0.006, 0.045, {up: [1, 0, 0]});
    // the plate the pump stands on
    for (const x of [-0.13, 0.07]) v.box([x, y + r - 0.02, 0], [0.03, ON_VESSEL - y - r + 0.022, 0.13], SHARP);
    v.box([-0.03, ON_VESSEL - 0.006, 0], [0.27, 0.006, 0.17], SHARP);
    m.group({at: [0, ON_VESSEL, 0]}, () => void gardenPump(m, {w: 0.4, d: 0.2, h: h - ON_VESSEL}));
    // a braided hose from the pump down into the end of the vessel
    m.slot('hose').tube(spline<V3>([[0.125, ON_VESSEL + PUMP_Y + 0.04, 0.05], [0.17, ON_VESSEL + PUMP_Y + 0.03, 0.095], [0.232, ON_VESSEL + 0.03, 0.09], [0.236, y + 0.06, 0.04], [0.225, y, 0.0]], 5), 0.0115, {sides: 10});
    dark.cylinder([w / 2 - 0.03, y, 0], 0.02, 0.03, {roll: 90, seg: 6, edge: 0.001});
    // the switch that minds the pressure, and the gauge
    dark.cylinder([0.095, ON_VESSEL + PUMP_Y, 0.06], 0.009, 0.03, {tilt: -90, seg: 10, edge: 0}).box([-0.005, ON_VESSEL + 0.03, 0.095], [0.075, 0.055, 0.05], {r: 0.006});
    dark.box([-0.005, ON_VESSEL, 0.085], [0.03, 0.035, 0.02], SHARP);
    gauge(m, [0.095, ON_VESSEL + PUMP_Y, 0.088], 0.028, 0.014, 60, 24);
    return m;
}

// ---- the tank under the lawn ----

const SHAFT = {r: 0.34, hole: 0.3}, COVER = 0.05;
/** how much of it is below the shaft */
const belly = (h: number): number => h - 0.5;
const cisternHolds = (s: ItemSize): number => Math.round((Math.PI * (s.w / 2 - 0.05) ** 2 * (belly(s.h) - 0.1)) / 0.1) * 100;
function cistern({w, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), R = w / 2 - 0.03, t = 0.015, low = belly(h), rim = h - COVER + 0.012, seg = 36;
    // one shell, hollow: outside up to the rim of the shaft, inside down again
    b.lathe([0, 0, 0], [[0, 0], [R - 0.12, 0], [R - 0.03, 0.04], [R, 0.13], [R, low - 0.16], [R - 0.05, low - 0.04], [R * 0.62, low + 0.1], [SHAFT.r, low + 0.16], [SHAFT.r, rim], [SHAFT.hole, rim], [SHAFT.hole, low + 0.15], [R * 0.6, low + 0.085], [R - 0.06, low - 0.055], [R - t, low - 0.165], [R - t, 0.13], [R - 0.045, 0.055], [R - 0.12, t], [0, t]], {seg, crease: 35});
    // hoops round it and round the shaft
    for (const i of range(5)) b.lathe([0, 0.19 + (i * (low - 0.44)) / 4, 0], [[R - 0.005, 0], [w / 2, 0.015], [w / 2, 0.045], [R - 0.005, 0.06]], {seg, crease: 25});
    for (const y of [low + 0.24, low + 0.34]) b.lathe([0, y, 0], [[SHAFT.r - 0.004, 0], [SHAFT.r + 0.018, 0.01], [SHAFT.r + 0.018, 0.03], [SHAFT.r - 0.004, 0.04]], {seg: 28, crease: 25});
    for (const i of range(8)) { const a = ((i + 0.5) * Math.PI) / 4; m.group({turn: (a * 180) / Math.PI}, () => b.bar([[R - 0.06, low - 0.06, 0], [SHAFT.r + 0.01, low + 0.155, 0]], 0.04, 0.05)); }
    m.slot('water', {glass: true}).cylinder([0, low - 0.18, 0], R - t, 0.004, {seg: 40, edge: 0});
    // the pipe from the roof on one side, the way to the pump on the other
    for (const [s, y] of [[-1, low - 0.09], [1, 0.24]] as const) {
        m.slot('pipe').cylinder([s * (R - 0.1), y, 0], 0.055, w / 2 - R + 0.1, {roll: s * 90, seg: 24, edge: 0.002});
        m.slot('dark').cylinder([s * (w / 2 - 0.0008), y, 0], 0.046, 0.001, {roll: s * 90, seg: 24, edge: 0});
    }
    // the lid one can walk on
    const l = m.slot('lid', {motion: {type: 'tilt', turn: (-105 * Math.PI) / 180}, pivot: [0, rim, -SHAFT.r - 0.01], state: p.lid ? 1 : 0}), thick = h - rim;
    l.cylinder([0, rim, 0], SHAFT.r + 0.025, thick - 0.006, {seg: 32, edge: 0.008});
    for (const r of [0.33, 0.25, 0.17, 0.09]) l.lathe([0, h - 0.009, 0], [[r - 0.022, 0], [r, 0], [r, 0.009], [r - 0.022, 0.009]], {seg: 28, crease: 30});
    for (const i of range(6)) m.group({turn: i * 60 + 30}, () => l.box([0.2, h - 0.009, 0], [0.26, 0.0085, 0.02], SHARP));
    return m;
}

// ---- the types ----

const box = ({w, d}: ItemSize, r = 0.01): Plan => new Plan().body(rectPath(0, 0, w, d, r));
export const techIrrigation: ItemType[] = [
    thing({
        id: 'outdoor-tap', name: {de: 'Außenwasserhahn', en: 'Outdoor tap'}, keywords: ['wasserhahn', 'aussenwasserhahn', 'gartenwasserhahn', 'zapfhahn', 'zapfstelle', 'außenhahn', 'faucet', 'hose bib', 'spigot', 'garden tap'],
        mount: 'wall', elevation: 0.5, size: {w: 0.07, d: 0.13, h: 0.11}, ...fixed, params: [flag('open', 'Aufgedreht', 'Turned on')], shown: {open: true},
        slots: [slot('body', 'Hahn', 'Tap', BRASS), slot('handle', 'Griff', 'Handle', plastic('#2a5d9c')), slot('hose', 'Schlauchanschluss', 'Hose connection', plastic('#3a3d3f')), slot('dark', 'Öffnung', 'Opening', plastic('#16181a', 'matt'))],
        make: outdoorTap,
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, 0.0185), rectPath(0, -d / 4, 0.02, d / 2), ellipsePath(0, TAP_OUT, 0.017)).line(linePath([-0.0275, -d / 2 + 0.004], [0.0275, -d / 2 + 0.004]), linePath([-w / 2, 0], [w / 2, 0])).paths,
        tech: {role: 'pass', media: ['water', 'garden'], equipment: 'tap', gate: 'open', ports: ({d}) => [IN([0, TAP_Y, -d / 2], 'water'), OUT([0, 0, TAP_OUT])]},
    }),
    thing({
        id: 'irrigation-controller', name: {de: 'Bewässerungssteuerung', en: 'Irrigation controller'}, keywords: ['bewässerungscomputer', 'steuergerät', 'beregnungscomputer', 'zeitschaltuhr', 'smart home', 'sprinkler timer', 'watering computer'],
        mount: 'wall', elevation: 1.3, size: {w: 0.2, d: 0.06, h: 0.15}, ...fixed, params: [count('stations', 'Kreise', 'Zones', 4, 2, 8)],
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e9eae6')), slot('panel', 'Bedienfeld', 'Panel', plastic('#39434a', 'matt')), slot('screen', 'Anzeige', 'Display', plain('plastic', '#b9cdb4')), slot('ink', 'Ziffern', 'Digits', plastic('#1e2a22', 'matt')), slot('keys', 'Tasten und Drehknopf', 'Keys and dial', plastic('#d9dcd8')), slot('led', 'Leuchtanzeige', 'Indicator', plain('plastic', '#53c26b')), slot('dark', 'Kabeleinführung', 'Cable glands', BLACK)],
        make: controller, symbol: s => box(s).paths,
        tech: {role: 'sink', media: ['power'], equipment: 'irrigation-controller', ports: () => [port('in', 'Stromanschluss', 'Power supply', 'power', [-0.05, 0, 0])]},
    }),
    thing({
        id: 'solenoid-valve', name: {de: 'Magnetventil', en: 'Solenoid valve'}, keywords: ['ventil', 'bewässerungsventil', 'elektroventil', '24 v', 'irrigation valve', 'electric valve'],
        size: {w: 0.08, d: 0.12, h: 0.13}, ...fixed, params: [flag('open', 'Offen', 'Open')],
        slots: [slot('body', 'Ventil', 'Valve', plastic('#3d4144')), slot('coil', 'Spule', 'Coil', BLACK), slot('lever', 'Hebel', 'Lever', plastic('#c8542b')), slot('steel', 'Schrauben', 'Screws', STEEL), slot('wires', 'Kabel', 'Wires', plastic('#b3322c')), slot('dark', 'Öffnungen', 'Openings', plastic('#16181a', 'matt'))],
        make: ({d}, p) => {
            const m = new Model();
            solenoid(m, [0, 0, 0], d, Boolean(p.open), true);
            for (const s of [0, 1]) m.slot('wires').tube(spline<V3>([[s * 0.005, 0.126, 0.013], [s * 0.006 + 0.004, 0.122, -0.008], [0.026 + s * 0.005, 0.07, -0.048], [0.027 + s * 0.006, 0.01, -0.052], [0.031 + s * 0.005, 0.003, -0.03]], 5), 0.0016, {sides: 5});
            return m;
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, 0.044, d, 0.006), ellipsePath(0, 0, w / 2)).line(ellipsePath(0, 0.016, 0.0125)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'valve', gate: 'open', ports: ({d}) => [IN([0, 0.024, -d / 2]), OUT([0, 0.024, d / 2])]},
    }),
    thing({
        id: 'valve-box', name: {de: 'Ventilbox', en: 'Valve box'}, keywords: ['ventilkasten', 'ventilverteiler', 'magnetventile', 'bodenkasten', 'verteiler', 'manifold', 'irrigation valves'],
        elevation: -0.28, size: {w: 0.4, d: 0.28, h: 0.3}, ...fixed, resized: (s, from, to) => (from.valves === to.valves ? s : {...s, w: Math.round(boxWide(Number(to.valves)) * 1000) / 1000}),
        params: [count('valves', 'Ventile', 'Valves', 3, 1, 6), ...GATES.map((id, i) => flag(id, `Ventil ${i + 1} offen`, `Valve ${i + 1} open`)), flag('lid', 'Deckel offen', 'Lid open')], silent: p => GATES.slice(Number(p.valves)), shown: {lid: true},
        slots: [slot('case', 'Kasten', 'Box', plastic('#33383a', 'matt')), slot('lid', 'Deckel', 'Lid', plastic('#3f7348', 'matt')), slot('body', 'Ventile', 'Valves', plastic('#4b5053')), slot('coil', 'Spulen', 'Coils', BLACK), slot('lever', 'Hebel', 'Levers', plastic('#c8542b')), slot('pipe', 'Rohre', 'Pipes', plastic('#2a2c2e')), slot('wires', 'Kabel', 'Wires', plastic('#b3322c')), slot('gravel', 'Kies', 'Gravel', plain('gravel')), slot('steel', 'Schrauben', 'Screws', STEEL), slot('dark', 'Griffmulde', 'Finger hole', plastic('#16181a', 'matt'))],
        make: valveBox, opening: ({w, d}, p) => (p.lid ? rectOutline(w - 0.02, d - 0.02, 0.025, 3).map(([x, y]) => ({x, y})) : null),
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d, 0.03)).line(rectPath(0, 0, w - 0.04, d - 0.04, 0.02), ...range(Number(p.valves)).map(i => ellipsePath(valveX(w, Number(p.valves), i), 0, 0.03))).paths,
        tech: {
            role: 'pass', media: ['garden'], equipment: 'valve-box',
            ports: ({w, d}, p) => [IN([-w / 2, WATER, -0.092]), ...range(Number(p.valves)).map(i => port(`out${i + 1}`, `Ausgang ${i + 1}`, `Outlet ${i + 1}`, 'garden', [valveX(w, Number(p.valves), i), WATER, d / 2], GATES[i]))],
        },
    }),
    thing({
        id: 'sprinkler-popup', kinds: true, name: {de: 'Versenkregner', en: 'Pop-up sprinkler'}, keywords: ['regner', 'rasensprenger', 'sprinkler', 'sprühdüse', 'getrieberegner', 'beregnung', 'lawn sprinkler', 'rotor'],
        elevation: -0.096, size: {w: 0.06, d: 0.06, h: 0.1}, ...fixed, shown: {up: true},
        sizes: [{label: {de: 'Sprühdüse', en: 'Spray nozzle'}, size: {w: 0.06, d: 0.06, h: 0.1}, params: {kind: 'spray', reach: 4}}, {label: {de: 'Getrieberegner', en: 'Rotor'}, size: {w: 0.06, d: 0.06, h: 0.1}, params: {kind: 'rotor', reach: 9}}],
        params: [choice('kind', 'Art', 'Kind', [['spray', 'Sprühdüse', 'Spray nozzle'], ['rotor', 'Getrieberegner', 'Rotor']]), metres('reach', 'Wurfweite', 'Reach', 4, 1, 15), SECTOR(180), flag('up', 'Ausgefahren', 'Raised')],
        slots: [slot('body', 'Gehäuse', 'Body', BLACK), slot('riser', 'Steigrohr', 'Riser', plastic('#5a5f62')), slot('nozzle', 'Düse', 'Nozzle', plastic('#c9762c')), slot('dark', 'Öffnung', 'Opening', plastic('#16181a', 'matt'))],
        make: popup,
        ...sprinkler(() => [0, 0, 0], ({h}, p) => ({at: [0, h + RISE - 0.006, 0], reach: Number(p.reach), from: 0, to: Number(p.sector), rise: r2(Number(p.reach) * (p.kind === 'rotor' ? 0.22 : 0.26)), turns: p.kind === 'rotor'}), ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(ellipsePath(0, 0, w * 0.2))),
    }),
    thing({
        id: 'sprinkler-impact', name: {de: 'Impulsregner', en: 'Impact sprinkler'}, keywords: ['kreisregner', 'regner', 'rasensprenger', 'schlagregner', 'sprinkler', 'beregnung', 'lawn sprinkler', 'impulse'],
        elevation: -0.12, size: {w: 0.2, d: 0.2, h: 0.3}, ...fixed, params: [metres('reach', 'Wurfweite', 'Reach', 10, 5, 12.5), SECTOR(360)],
        slots: [slot('body', 'Erdspieß', 'Spike', BLACK), slot('head', 'Regnerkopf', 'Head', BRASS), slot('spring', 'Feder', 'Spring', STEEL), slot('hose', 'Schlauchanschluss', 'Hose connection', plastic('#c9762c')), slot('dark', 'Öffnung', 'Opening', plastic('#16181a', 'matt'))],
        make: impact,
        ...sprinkler(({d}) => [0, HOSE_Y, -d / 2], ({h}, p) => ({at: [0, h - 0.045, 0], reach: Number(p.reach), from: 0, to: Number(p.sector), rise: r2(Number(p.reach) * 0.22), turns: true}), ({w}) => new Plan().body(ellipsePath(0, 0, w * 0.3)).line(ellipsePath(0, 0, w * 0.1), linePath([0, w * 0.1], [0, w / 2]))),
    }),
    thing({
        id: 'sprinkler-oscillating', name: {de: 'Viereckregner', en: 'Oscillating sprinkler'}, keywords: ['regner', 'rasensprenger', 'rechteckregner', 'sprinkler', 'beregnung', 'lawn sprinkler'],
        size: {w: 0.45, d: 0.15, h: 0.1}, ...fixed, params: [metres('width', 'Breite der Fläche', 'Width of the area', 10, 4, 17), metres('length', 'Länge der Fläche', 'Length of the area', 14, 7, 20)],
        slots: [slot('body', 'Gestell', 'Frame', plastic('#3d4144')), slot('drive', 'Antrieb', 'Drive', plastic('#2a5d9c')), slot('tube', 'Regnerrohr', 'Tube', metal('aluminium')), slot('jets', 'Düsen', 'Jets', plastic('#e0a92e')), slot('hose', 'Schlauchanschluss', 'Hose connection', plastic('#c9762c'))],
        make: oscillating,
        ...sprinkler(({w, h}) => [-w / 2, h * TUBE, 0], ({h}, p) => ({at: [0, h, 0], size: [Number(p.width), Number(p.length)], rise: 2.5}), s => box(s, 0.02).line(linePath([-s.w / 2 + 0.09, 0], [s.w / 2 - 0.02, 0]))),
    }),
    thing({
        id: 'hose-reel', name: {de: 'Schlauchbox', en: 'Hose reel box'}, keywords: ['gartenschlauch', 'schlauchtrommel', 'schlauchaufroller', 'wandschlauchbox', 'garden hose', 'hose box'],
        mount: 'wall', elevation: 0.9, size: {w: 0.55, d: 0.25, h: 0.5}, ...fixed,
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#6f7a80')), slot('dark', 'Halter und Griff', 'Bracket and handle', BLACK), slot('accent', 'Zierring und Kupplungen', 'Ring and couplings', plastic('#c9762c')), slot('hose', 'Schlauch', 'Hose', plastic('#3f7a4a'))],
        make: hoseReel, symbol: ({w, d}) => new Plan().body(rectPath(0, 0.0165, w, d - 0.057, 0.04)).line(linePath([-0.06, -d / 2], [0.06, -d / 2]), linePath([0, -d / 2], [0, -d / 2 + 0.045])).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'hose-reel', ports: ({w, d}) => [IN([-w * 0.3 - 0.085, 0.017, -d / 2 + 0.055]), OUT([w * 0.27, 0, 0.0365])]},
    }),
    thing({
        id: 'garden-pump', name: {de: 'Gartenpumpe', en: 'Garden pump'}, keywords: ['pumpe', 'wasserpumpe', 'saugpumpe', 'brunnen', 'zisterne', 'jet pump', 'water pump', 'well'],
        size: {w: 0.4, d: 0.2, h: 0.28}, ...fixed, params: [flag('on', 'Läuft', 'Running')],
        slots: [slot('case', 'Motor', 'Motor', plastic('#35606b')), slot('housing', 'Pumpengehäuse', 'Pump housing', STEEL), slot('dark', 'Fuß, Griff und Anschlüsse', 'Base, handle and connections', BLACK), slot('switch', 'Schalter', 'Switch', plastic('#c0392b'))],
        make: z => gardenPump(new Model(), z), symbol: ({w, d}) => new Plan().body(rectPath(-0.06, 0, w - 0.13, d * 0.75, 0.02), rectPath(0.1, 0, 0.1, d * 0.86, 0.03)).line(rectPath(0.18, 0, 0.04, 0.04), ellipsePath(0.095, 0, 0.0205)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'pump', gate: 'on', pump: true, ports: ({w}) => [port('in', 'Saugseite', 'Suction side', 'garden', [w / 2, PUMP_Y, 0]), port('out', 'Druckseite', 'Pressure side', 'garden', [0.095, PUMP_Y + 0.123, 0])]},
    }),
    thing({
        id: 'water-tank', name: {de: 'Wassertank auf Palette', en: 'Pallet tank'}, keywords: ['ibc', 'container', 'wassercontainer', 'regenwassertank', 'regenwasser', 'tank', 'zisterne', 'rainwater', 'water tank'],
        size: TANKS[0]!.size, ...fixed, sizes: TANKS.map(({label, size}) => ({label, size})),
        slots: [slot('body', 'Behälter', 'Container', plastic('#e6e9e4')), slot('cage', 'Gitter', 'Cage', metal('aluminium')), slot('pallet', 'Palette', 'Pallet', {material: 'wood', params: {species: 'pine'}}), slot('cap', 'Deckel und Hahn', 'Cap and tap', BLACK), slot('valve', 'Auslauf', 'Outlet', plastic('#dfe2dd')), slot('plate', 'Schild', 'Plate', metal('aluminium'))],
        make: palletTank, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.06)).line(rectPath(0, 0, w - 0.1, d - 0.1, 0.05), ellipsePath(0, 0, 0.08), rectPath(0, d / 2 - 0.03, 0.07, 0.06)).paths,
        facts: s => [{id: 'litres', label: {de: 'Inhalt', en: 'Capacity'}, value: inUnit(held(s), 'l')}],
        tech: {
            role: 'store', media: ['garden'], equipment: 'tank', ports: ({d, h}) => [port('in', 'Einfüllöffnung', 'Filling opening', 'garden', [0, h, 0]), port('out', 'Auslauf', 'Outlet', 'garden', [0, tapY, d / 2])],
            tank: s => ({litres: held(s), body: {at: [0, PALLET + 0.012, 0], size: inside(s)}, top: [0, s.h, 0]}),
        },
    }),
    thing({
        id: 'soil-sensor', name: {de: 'Bodenfeuchtesensor', en: 'Soil moisture sensor'}, keywords: ['feuchtesensor', 'bodensensor', 'pflanzensensor', 'erdfeuchte', 'smart home', 'moisture', 'plant sensor'],
        elevation: -0.1, size: {w: 0.03, d: 0.03, h: 0.22}, ...fixed,
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#eceee9')), slot('dark', 'Messspitzen', 'Probes', plastic('#2f4638')), slot('cell', 'Solarzelle', 'Solar cell', plain('screen', '#1c2733')), slot('led', 'Leuchtanzeige', 'Indicator', plain('plastic', '#53c26b'))],
        make: soilSensor, symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(polyPath([[-w * 0.2, 0], [0, w * 0.2], [w * 0.2, 0], [0, -w * 0.2]])).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'soil-sensor'},
    }),
    thing({
        id: 'cistern', name: {de: 'Zisterne', en: 'Cistern'}, keywords: ['regenwassertank', 'regenwasserspeicher', 'erdtank', 'regenwasser', 'flachtank', 'rainwater', 'underground tank', 'water tank'],
        elevation: COVER - 2, size: {w: 2, d: 2, h: 2}, ...fixed, params: [flag('lid', 'Deckel offen', 'Lid open')], shown: {lid: true},
        sizes: [1.6, 2, 2.4].map(w => { const size = {w, d: w, h: 2}; return {label: inUnit(cisternHolds(size), 'l'), size}; }),
        slots: [slot('body', 'Behälter', 'Container', plastic('#3a4347', 'matt')), slot('lid', 'Deckel', 'Lid', plastic('#3f7348', 'matt')), slot('pipe', 'Anschlüsse', 'Connections', plastic('#b5683a')), slot('water', 'Wasser', 'Water', plain('glass', '#6fa9bd')), slot('dark', 'Öffnungen', 'Openings', plastic('#16181a', 'matt'))],
        make: cistern, opening: (_, p) => (p.lid ? range(28).map(i => ({x: Math.cos((i * Math.PI) / 14) * SHAFT.r, y: Math.sin((i * Math.PI) / 14) * SHAFT.r})) : null),
        facts: s => [{id: 'litres', label: {de: 'Inhalt', en: 'Capacity'}, value: inUnit(cisternHolds(s), 'l')}],
        // all but the lid is under the lawn
        symbol: ({w}) => new Plan().body(ellipsePath(0, 0, SHAFT.r + 0.025)).line(ellipsePath(0, 0, SHAFT.r - 0.06)).dash(ellipsePath(0, 0, w / 2)).paths,
        tech: {
            role: 'store', media: ['garden'], equipment: 'tank', ports: ({w, h}) => [IN([-w / 2, belly(h) - 0.09, 0]), OUT([w / 2, 0.24, 0])],
            // the largest box that stands in a round tank, so that no pump goes through its wall
            tank: s => { const k = s.w * 0.7; return {litres: cisternHolds(s), body: {at: [0, 0.015, 0], size: [k, belly(s.h) - 0.1, k]}, top: [0, s.h, 0]}; },
        },
    }),
    thing({
        id: 'tap-timer', name: {de: 'Bewässerungsuhr', en: 'Tap timer'}, keywords: ['bewässerungscomputer', 'zeitschaltuhr', 'wasserzeitschaltuhr', 'wasserhahn', 'smart home', 'watering timer', 'water timer', 'hose timer'],
        mount: 'wall', elevation: 0.3, size: TIMER, ...fixed, params: [flag('open', 'Offen', 'Open')], shown: {open: true},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e9eae6')), slot('panel', 'Bedienfeld', 'Panel', plastic('#39434a', 'matt')), slot('screen', 'Anzeige', 'Display', plain('plastic', '#b9cdb4')), slot('ink', 'Ziffern', 'Digits', plastic('#1e2a22', 'matt')), slot('keys', 'Tasten und Drehknopf', 'Keys and dial', plastic('#d9dcd8')), slot('hose', 'Anschlüsse', 'Connections', plastic('#c9762c')), slot('led', 'Leuchtanzeige', 'Indicator', plain('plastic', '#53c26b')), slot('dark', 'Wandhalter und Öffnungen', 'Bracket and openings', BLACK)],
        make: tapTimer, symbol: ({w, d}) => new Plan().body(rectPath(0, 0.025, w, d - 0.066, 0.015)).line(linePath([0, -d / 2], [0, -0.02]), ellipsePath(0, UNDER_TAP - d / 2, 0.02)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'valve', gate: 'open', ports: ({d, h}) => [IN([0, h, UNDER_TAP - d / 2]), OUT([0, 0, UNDER_TAP - d / 2])]},
    }),
    thing({
        id: 'tap-distributor', kinds: true, name: {de: 'Hahnverteiler', en: 'Tap distributor'}, keywords: ['verteiler', 'wasserverteiler', 'schlauchverteiler', 'y-verteiler', 'mehrwegeverteiler', 'wasserhahn', 'hose splitter', 'manifold'],
        mount: 'wall', elevation: 0.34, size: {w: SPLIT['2']!, d: 0.14, h: 0.1}, ...fixed, resized: (s, _, to) => ({...s, w: SPLIT[String(waysOut(to))]!}),
        sizes: [2, 4].map(n => ({label: {de: `${n} Ausgänge`, en: `${n} outlets`}, size: {w: SPLIT[n]!, d: 0.14, h: 0.1}, params: {outlets: String(n)}})),
        params: [choice('outlets', 'Ausgänge', 'Outlets', [['2', '2', '2'], ['4', '4', '4']]), ...range(4).map(i => flag(GATES[i]!, `Ausgang ${i + 1} offen`, `Outlet ${i + 1} open`))], silent: p => GATES.slice(waysOut(p), 4), shown: {open1: true},
        slots: [slot('body', 'Gehäuse', 'Body', BRASS), slot('lever', 'Hebel', 'Levers', plastic('#c8542b')), slot('hose', 'Anschlüsse', 'Connections', plastic('#3a3d3f')), slot('dark', 'Wandhalter und Öffnungen', 'Bracket and openings', BLACK)],
        make: distributor, symbol: ({w, d}, p) => { const z = UNDER_TAP - d / 2, n = waysOut(p); return new Plan().body(rectPath(0, z, w, 0.036, 0.006)).line(linePath([0, -d / 2], [0, z - 0.018]), ...range(n).map(i => ellipsePath(wayX(w, n, i), z, 0.0105))).paths; },
        tech: {role: 'pass', media: ['garden'], equipment: 'valve-box', ports: ({w, d, h}, p) => { const z = UNDER_TAP - d / 2, n = waysOut(p); return [IN([0, h, z]), ...range(n).map(i => port(`out${i + 1}`, `Ausgang ${i + 1}`, `Outlet ${i + 1}`, 'garden', [wayX(w, n, i), 0, z], GATES[i]))]; }},
    }),
    thing({
        id: 'hose-cart', name: {de: 'Schlauchwagen', en: 'Hose cart'}, keywords: ['gartenschlauch', 'schlauchtrommel', 'schlauchaufroller', 'schlauchhaspel', 'garden hose', 'hose reel', 'hose trolley'],
        size: {w: 0.45, d: 0.45, h: 0.75}, ...fixed,
        slots: [slot('frame', 'Gestell', 'Frame', metal('aluminium')), slot('accent', 'Trommel und Kupplungen', 'Drum and couplings', plastic('#c9762c')), slot('dark', 'Räder und Griffe', 'Wheels and grips', BLACK), slot('hose', 'Schlauch', 'Hose', plastic('#3f7a4a'))],
        make: hoseCart, symbol: ({w, d}) => new Plan().body(rectPath(0, 0.015, w - 0.2, 0.34, 0.01), ...[-1, 1].map(s => rectPath(s * (w / 2 - 0.0425), -d / 2 + 0.095, 0.035, 0.19, 0.01))).line(...range(4).map(i => linePath([(i - 1.5) * 0.05, -0.12], [(i - 1.5) * 0.05, 0.15])), linePath([-w / 2 + 0.075, -d / 2 + 0.02], [w / 2 - 0.075, -d / 2 + 0.02])).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'hose-reel', ports: ({w, d}) => [IN([-w / 2, 0.31, 0.015]), OUT([0.06, 0.03, d / 2 - 0.04])]},
    }),
    thing({
        id: 'dripper', name: {de: 'Tropfer', en: 'Dripper'}, keywords: ['tropfbewässerung', 'tropfbewaesserung', 'mikrobewässerung', 'tropfstelle', 'beet', 'kübel', 'drip irrigation', 'emitter'],
        elevation: -BURIED, size: {w: 0.02, d: 0.02, h: 0.12}, ...fixed,
        slots: [slot('body', 'Erdspieß', 'Spike', BLACK), slot('head', 'Tropfkopf', 'Head', plastic('#c9762c')), slot('hose', 'Schlauchanschluss', 'Hose connection', plastic('#6b4a34')), slot('dark', 'Öffnung', 'Opening', plastic('#16181a', 'matt'))],
        make: dripper, symbol: ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(ellipsePath(0, 0, w * 0.18)).paths,
        tech: {role: 'sink', media: ['garden'], equipment: 'dripper', ports: ({h}) => [port('in', 'Schlauchanschluss', 'Hose connection', 'garden', [0, h, 0])]},
    }),
    thing({
        id: 'micro-sprayer', name: {de: 'Sprühdüse', en: 'Micro-sprayer'}, keywords: ['mikrosprüher', 'nebeldüse', 'kleinflächendüse', 'mikrobewässerung', 'beet', 'regner', 'micro irrigation', 'mist', 'sprinkler'],
        elevation: -MICRO, size: {w: 0.02, d: 0.02, h: 0.3}, ...fixed, params: [metres('reach', 'Wurfweite', 'Reach', 1, 0.5, 2), SECTOR(360)],
        slots: [slot('body', 'Erdspieß', 'Spike', BLACK), slot('head', 'Düse', 'Nozzle', plastic('#c9762c')), slot('hose', 'Schlauchanschluss', 'Hose connection', plastic('#6b4a34'))],
        make: microSprayer,
        ...sprinkler(({d}) => [0, MICRO + 0.012, -d / 2], ({h}, p) => ({at: [0, h - 0.008, 0], reach: Number(p.reach), from: 0, to: Number(p.sector), rise: r2(Number(p.reach) * 0.15)}), ({w}) => new Plan().body(ellipsePath(0, 0, w / 2)).line(ellipsePath(0, 0, w * 0.2))),
    }),
    thing({
        id: 'rain-sensor', name: {de: 'Regensensor', en: 'Rain sensor'}, keywords: ['regenmelder', 'regenfühler', 'niederschlag', 'wetter', 'smart home', 'rain detector', 'weather'],
        mount: 'wall', elevation: 2, size: {w: 0.07, d: 0.1, h: 0.12}, ...fixed,
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#dfe2de')), slot('disc', 'Quellscheibe', 'Swelling disc', plastic('#b79a62', 'matt')), slot('sign', 'Zeichen', 'Sign', plastic('#2f74a8')), slot('steel', 'Schrauben', 'Screws', STEEL), slot('dark', 'Messraum', 'Inside', plastic('#2f4638')), slot('led', 'Leuchtanzeige', 'Indicator', plain('plastic', '#53c26b'))],
        make: rainSensor, symbol: ({w, d}) => new Plan().body(ellipsePath(0, d / 2 - w / 2, w / 2), rectPath(0, -d / 2 + 0.003, 0.046, 0.006)).line(linePath([0, -d / 2 + 0.006], [0, d / 2 - w]), ellipsePath(0, d / 2 - w / 2, w * 0.25)).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'rain-sensor'},
    }),
    thing({
        id: 'waterworks', name: {de: 'Hauswasserwerk', en: 'Domestic waterworks'}, keywords: ['hauswasserautomat', 'pumpe', 'druckkessel', 'druckbehälter', 'zisterne', 'brunnen', 'pressure pump', 'booster pump', 'pressure vessel', 'well'],
        size: {w: 0.5, d: 0.28, h: 0.55}, ...fixed, params: [flag('on', 'Läuft', 'Running')],
        slots: [slot('vessel', 'Druckkessel', 'Pressure vessel', {material: 'metal-painted', color: '#35606b'}), slot('case', 'Motor', 'Motor', plastic('#4b5458')), slot('housing', 'Pumpengehäuse', 'Pump housing', STEEL), slot('dark', 'Griff und Anschlüsse', 'Handle and connections', BLACK), slot('switch', 'Schalter', 'Switch', plastic('#c0392b')), slot('hose', 'Panzerschlauch', 'Braided hose', metal('steel'))],
        make: waterworks, symbol: ({w}) => new Plan().body(rectPath(0, 0, w, 0.236, 0.05), rectPath(-0.06, 0, 0.27, 0.15, 0.02), rectPath(0.1, 0, 0.1, 0.172, 0.03)).line(rectPath(0.18, 0, 0.04, 0.04), ellipsePath(0.095, 0, 0.0205)).paths,
        tech: {role: 'pass', media: ['garden'], equipment: 'pump', gate: 'on', pump: true, ports: () => [port('in', 'Saugseite', 'Suction side', 'garden', [0.2, ON_VESSEL + PUMP_Y, 0]), port('out', 'Druckseite', 'Pressure side', 'garden', [0.095, ON_VESSEL + PUMP_Y + 0.123, 0])]},
    }),
];
function r2(v: number): number { return Math.round(v * 100) / 100; }

// Ventilation: the unit that changes the air and keeps its heat, and the valves in the rooms. Generic shapes of our own; what each is for the
// lines is its `tech` (catalog/types.ts), and its home is the group `tech-air` (catalog/groups.ts).
import {Plan, ellipsePath, linePath, metal, painted, plain, plastic, rectOutline, rectPath} from '../kit/index.ts';
import type {Model} from '../kit/index.ts';
import {DARK, WHITE, ZINC, choice, fitting, flag, led, own, port, portsIn, service, signInFront, slot} from '../kit/services.ts';
import type {ItemSize, ItemType, Params} from '../types.ts';

const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);

const UNIT: ItemSize = {w: 0.6, d: 0.45, h: 0.75}, SPIGOT = 0.0625;
/** The four pipes on top from the left, with the colours ventilation drawings give them: fresh green, spent brown, into the rooms blue, out of them yellow. */
const AIRS: [id: string, x: number, color: string, de: string, en: string][] = [
    ['outdoor', -0.2175, '#4d9a57', 'Außenluft', 'Outdoor air'], ['exhaust', -0.0725, '#8a5a3c', 'Fortluft', 'Exhaust air'], ['supply', 0.0725, '#3f7fc4', 'Zuluft', 'Supply air'], ['extract', 0.2175, '#e0b52e', 'Abluft', 'Extract air'],
];
const SPIGOT_Z = -0.06;
function unit(m: Model, p: Params): void {
    const {w, d, h} = UNIT, back = -d / 2, front = d / 2, y0 = 0.035, top = h - 0.05, on = p['on'] === true;
    m.slot('case').box([0, y0, (back + front - 0.022) / 2], [w, top - y0, d - 0.022], {r: 0.008});
    // the front comes off as one: below it the exchanger, above it the two filters behind flaps one pulls
    m.slot('front').extrude([0, (y0 + top) / 2, front - 0.0125], rectOutline(w - 0.008, top - y0 - 0.008, 0.016, 4), 0.022, {axis: 'z', r: 0.006, seg: 2});
    for (const s of [-1, 1]) {
        const x = s * 0.145, y = top - 0.11;
        own(m, 'joint', plastic('#8d9294', 'matt')).extrude([x, y, front - 0.0014], rectOutline(0.226, 0.106, 0.016, 3), 0.001, {axis: 'z'});
        m.slot('flap').extrude([x, y, front - 0.0015], rectOutline(0.22, 0.1, 0.014, 3), 0.003, {axis: 'z'});
        own(m, 'dark', DARK).extrude([x, y + 0.026, front + 0.0001], rectOutline(0.07, 0.012, 0.006, 4), 0.0006, {axis: 'z'});
    }
    // slots, as on everything air goes through, and the display
    for (const i of range(7)) own(m, 'dark', DARK).extrude([0, y0 + 0.07 + i * 0.02, front - 0.0012], rectOutline(0.4 - Math.abs(i - 3) * 0.03, 0.006, 0), 0.0012, {axis: 'z'});
    own(m, 'dark', DARK).extrude([0, 0.385, front - 0.001], rectOutline(0.17, 0.062, 0.01, 3), 0.0022, {axis: 'z'});
    m.slot('screen', {glow: true}).box([-0.02, 0.362, front], [0.1, 0.046, 0.0008], {r: 0});
    for (const i of range(4)) own(m, 'digit', plain('plastic', '#dff1ff')).box([-0.055 + i * 0.016, 0.371, front + 0.0006], [0.01, 0.007 + i * 0.007, 0.0004], {r: 0});
    own(m, 'digit', plain('plastic', '#dff1ff')).box([0.014, 0.384, front + 0.0006], [0.02, 0.005, 0.0004], {r: 0});
    led(m, on).cylinder([0.055, 0.385, front], 0.0045, 0.0012, {tilt: -90, edge: 0, seg: 16});
    // the pipes, each with the ring that says what runs in it
    for (const [id, x, color] of AIRS) {
        m.slot('spigot').lathe([x, top + 0.008, SPIGOT_Z], [[SPIGOT, 0], [SPIGOT, 0.042], [SPIGOT - 0.003, 0.042], [SPIGOT - 0.003, 0]], {seg: 26});
        // wider than the pipe that is put on it, so it is seen then too
        own(m, `ring-${id}`, plain('plastic', color)).lathe([x, top - 0.002, SPIGOT_Z], [[0, 0], [SPIGOT + 0.0075, 0], [SPIGOT + 0.0075, 0.013], [SPIGOT + 0.006, 0.0145], [SPIGOT - 0.001, 0.0145]], {seg: 26});
        own(m, 'throat', plastic('#232527', 'matt')).cylinder([x, top + 0.004, SPIGOT_Z], SPIGOT - 0.0035, 0.002, {seg: 18, edge: 0});
    }
    // what the warm air leaves behind when it cools runs off below; beside it the cable
    own(m, 'drain', WHITE).cylinder([0.06, 0, -0.04], 0.016, y0 + 0.004, {seg: 14, edge: 0}).cylinder([0.06, 0.014, -0.04], 0.021, 0.012, {seg: 14, edge: 0});
    own(m, 'cable', plain('rubber')).cylinder([0.22, 0, -0.12], 0.0055, y0 + 0.004, {seg: 10, edge: 0}).cylinder([0.22, 0.018, -0.12], 0.011, y0 - 0.014, {seg: 6, edge: 0});
}

const VALVE: ItemSize = {w: 0.125, d: 0.125, h: 0.04};
/** Seen from below: a ring on the ceiling, and in its throat the disc one screws in or out to set how much air passes. */
function valve(m: Model, p: Params): void {
    const r = VALVE.w / 2, extract = p['kind'] === 'extract';
    m.slot('ring').lathe([0, 0, 0], [[0.043, 0.04], [0.043, 0.028], [0.0465, 0.0225], [0.0525, 0.0205], [0.058, 0.0235], [r, 0.0325], [r, 0.04]], {seg: 40, crease: 60});
    own(m, 'throat', plastic('#1d1f21', 'matt')).cylinder([0, 0.0385, 0], 0.0435, 0.0015, {seg: 32, edge: 0});
    own(m, 'stem', metal('steel')).cylinder([0, 0.012, 0], 0.003, 0.027, {seg: 8, edge: 0});
    // spent air is drawn in around a bulging cone, fresh air is thrown along the ceiling by a flat plate
    if (extract) m.slot('disc').lathe([0, 0, 0], [[0, 0], [0.012, 0.0008], [0.024, 0.004], [0.033, 0.0095], [0.0375, 0.016], [0.0375, 0.0185], [0.03, 0.024], [0, 0.026]], {seg: 36, crease: 50});
    else m.slot('disc').lathe([0, 0, 0], [[0, 0.0012], [0.01, 0.0012], [0.012, 0], [0.047, 0], [0.0505, 0.002], [0.0505, 0.0042], [0.046, 0.007], [0.02, 0.012], [0, 0.012]], {seg: 36, crease: 30});
}

export const techAir: ItemType[] = [
    service({
        id: 'ventilation-unit', name: {de: 'Lüftungsgerät', en: 'Ventilation unit'}, keywords: ['wohnraumlüftung', 'kwl', 'lüftungsanlage', 'wärmerückgewinnung', 'zentrale lüftung', 'kontrollierte wohnraumlüftung', 'heat recovery', 'mvhr', 'hrv', 'air handling'], elevation: 1.2,
        ...fitting(UNIT, unit, {from: 0.8}), params: [flag('on', 'Ein', 'On', true)],
        slots: [slot('case', 'Gehäuse', 'Case', painted('#e9eae6')), slot('front', 'Front', 'Front', painted('#f4f4f0')), slot('flap', 'Filterklappen', 'Filter flaps', plastic('#dfe2e1')), slot('screen', 'Anzeige', 'Display', plain('screen', '#23405a')), slot('spigot', 'Rohrstutzen', 'Spigots', ZINC)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(...AIRS.map(([, x]) => ellipsePath(x * w / UNIT.w, SPIGOT_Z * d / UNIT.d, SPIGOT * w / UNIT.w * 0.96, SPIGOT * d / UNIT.d * 0.96)), linePath([-w * 0.3, d * 0.22], [w * 0.3, d * 0.38]), linePath([-w * 0.3, d * 0.38], [w * 0.3, d * 0.22])).paths,
        tech: {
            role: 'store', media: ['air', 'power'], equipment: 'ventilation-unit', gate: 'on', pump: true, sign: signInFront,
            ports: portsIn(UNIT, () => [...AIRS.map(([id, x, , de, en]) => port(id, 'air', [x, UNIT.h, SPIGOT_Z], de, en)), port('feed', 'power', [0.22, 0, -0.12], 'Stromanschluss', 'Power supply')]),
        },
    }),
    service({
        id: 'air-valve', name: {de: 'Luftventil', en: 'Air valve'}, keywords: ['tellerventil', 'zuluftventil', 'abluftventil', 'lüftungsventil', 'lüftung', 'lüftungsgitter', 'luftauslass', 'air vent', 'disc valve', 'diffuser'], mount: 'ceiling',
        ...fitting(VALVE, valve, {from: 0.6, to: 2}), params: [choice('kind', 'Luft', 'Air', [['supply', 'Zuluft', 'Supply air'], ['extract', 'Abluft', 'Extract air']])],
        slots: [slot('ring', 'Ring', 'Ring', painted('#f4f4f1')), slot('disc', 'Teller', 'Disc', painted('#f4f4f1'))],
        symbol: ({w, d}, p) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.3, d * 0.3), ...(p['kind'] === 'extract' ? [linePath([-w * 0.14, 0], [w * 0.14, 0])] : [linePath([-w * 0.14, 0], [w * 0.14, 0]), linePath([0, -d * 0.14], [0, d * 0.14])])).paths,
        tech: {role: 'sink', media: ['air'], equipment: 'air-valve', ports: portsIn(VALVE, () => [port('duct', 'air', [0, VALVE.h, 0], 'Lüftungsrohr', 'Air duct')])},
    }),
];

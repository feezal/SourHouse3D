// Network: the way in from outside, switches, access points, sockets. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-network` (catalog/groups.ts).
// A jack is one port for both of its cables, the one that is laid behind it and the one that is plugged in. A cabinet is one thing for the
// lines: what is patched inside it is not drawn.
import {Model, Plan, arcPath, ellipseOutline, ellipsePath, linePath, painted, plain, plastic, rectOutline, rectPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {DARK, STEEL, WHITE, ZINC, choice, fitting, flag, led, number, own, place, port, portsIn, service, signInFront, slot, stretched} from '../kit/services.ts';
import type {ItemSize, ItemType, ParamSpec, Params, TechPort, Text} from '../types.ts';
import type {V3} from '../../geom/mesh.ts';

const LIGHT = plastic('#eceae4'), ANTHRACITE = painted('#34383d'), SILVER = painted('#c3c7c9');
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const ports = (values: readonly string[], usual: string): ParamSpec => ({id: 'ports', label: {de: 'Ports', en: 'Ports'}, type: 'select', default: usual, options: values.map(value => ({value, label: {de: value, en: value}}))});
const portsLabel = (n: string | number): Text => ({de: `${n} Ports`, en: `${n} ports`});
const lan = (i: number, at: V3): TechPort => port(`lan${i + 1}`, 'data', at, `LAN ${i + 1}`, `LAN ${i + 1}`);
/** Where n of them stand in a row of that width, about x. */
const row = (n: number, w: number, x = 0): number[] => range(n).map(i => x + ((i + 0.5) / n - 0.5) * w);

/** A network jack seen from the front: the hole with the notch for the clip, and its contacts. About its middle; `s` is its width. */
const HOLE: P2[] = [[-0.5, -0.4], [0.5, -0.4], [0.5, 0.16], [0.24, 0.16], [0.24, 0.4], [-0.24, 0.4], [-0.24, 0.16], [-0.5, 0.16]];
function jack(m: Model, x: number, y: number, z: number, s: number): void {
    own(m, 'jack', DARK).extrude([x, y, z], HOLE.map(([a, b]): P2 => [a * s, b * s]), 0.0008, {axis: 'z'});
    own(m, 'contact', plain('plastic', '#c9a24a')).box([x, y - s * 0.34, z + 0.0005], [s * 0.66, s * 0.16, 0.0004], {r: 0});
}

const ENTRY: ItemSize = {w: 0.12, d: 0.04, h: 0.16};
function lineEntry(m: Model): void {
    const back = -ENTRY.d / 2, front = ENTRY.d / 2, c = m.slot('case');
    // the duct from the street on the left, the cable into the house on the right, both from below
    m.slot('duct').cylinder([-0.03, 0, -0.002], 0.0065, 0.03, {seg: 14, edge: 0});
    own(m, 'gland', DARK).cylinder([-0.03, 0.006, -0.002], 0.0115, 0.01, {seg: 6}).cylinder([0.03, 0.006, -0.002], 0.0085, 0.01, {seg: 6}).cylinder([0.03, 0, -0.002], 0.004, 0.01, {seg: 10, edge: 0});
    c.box([0, 0.012, (back + front - 0.014) / 2], [0.114, 0.144, ENTRY.d - 0.014], {r: 0.004});
    c.extrude([0, 0.087, 0.0115], rectOutline(0.12, 0.146, 0.012, 5), 0.017, {axis: 'z', r: 0.004});
    // the part only the company opens is below the joint
    own(m, 'joint', plastic('#9a9c9b')).box([0, 0.0465, front - 0.0004], [0.11, 0.0012, 0.0014], {r: 0});
    own(m, 'screw', STEEL).cylinder([0, 0.03, front - 0.0006], 0.0042, 0.0012, {tilt: -90, edge: 0.0004, seg: 14});
    // the world outside: a globe
    const g = own(m, 'globe', plastic('#6a55b8')), at: V3 = [0, 0.101, front + 0.0001], ring = (rx: number, ry: number, t: number): void => void g.extrude(at, ellipseOutline(rx, ry, 32), 0.0008, {axis: 'z', holes: [ellipseOutline(rx - t, ry - t, 32)]});
    ring(0.026, 0.026, 0.0022);
    ring(0.0115, 0.0255, 0.0018);
    for (const [y, w] of [[-0.0125, 0.045], [0, 0.05], [0.0125, 0.045]] as const) g.box([0, 0.101 + y - 0.0009, front + 0.0001], [w, 0.0018, 0.0008], {r: 0});
    led(m, true).cylinder([0.044, 0.03, front - 0.0006], 0.0026, 0.0014, {tilt: -90, edge: 0, seg: 12});
}

const MODEM: ItemSize = {w: 0.14, d: 0.03, h: 0.14};
function modem(m: Model): void {
    const back = -MODEM.d / 2, front = MODEM.d / 2;
    // the green plug of the fibre and the network jack look down, out of a recess
    own(m, 'plug', plastic('#3c9a5f')).box([-0.035, 0, -0.002], [0.011, 0.016, 0.009], {r: 0.001});
    own(m, 'jack', DARK).box([0.02, 0.0045, -0.002], [0.016, 0.01, 0.013], {r: 0}).box([0.048, 0.0045, -0.002], [0.011, 0.01, 0.009], {r: 0});
    m.slot('case').extrude([0, 0.073, 0], rectOutline(0.14, 0.134, 0.018, 7), MODEM.d, {axis: 'z', r: 0.005});
    for (const x of range(9)) own(m, 'slit', DARK).box([(x - 4) * 0.008, 0.022, front - 0.0002], [0.0022, 0.018, 0.001], {r: 0});
    // four lights under each other, each with its little dash of print
    for (const i of range(4)) {
        led(m, true).cylinder([-0.046, 0.12 - i * 0.015, front - 0.0006], 0.0022, 0.0012, {tilt: -90, edge: 0, seg: 10});
        own(m, 'print', plastic('#9a9c9b')).box([-0.034 + (i % 2 ? 0 : 0.002), 0.1194 - i * 0.015, front], [i % 2 ? 0.01 : 0.014, 0.0018, 0.0008], {r: 0});
    }
    own(m, 'rest', DARK).box([0, 0.03, back + 0.001], [0.1, 0.08, 0.002], {r: 0});
}

/** how wide a switch with so many ports is */
const SWITCH: Record<string, number> = {5: 0.1, 8: 0.16, 16: 0.28, 24: 0.44};
const switchJacks = (w: number, n: number): {xs: number[]; s: number} => { const room = w - 0.022, xs = row(n, room, 0.006); return {xs, s: Math.min(0.0135, room / n * 0.84)}; };
function networkSwitch({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), n = Number(p['ports']), z = d / 2, {xs, s} = switchJacks(w, n), k = h / 0.028, y = h * 0.43;
    for (const x of [-1, 1]) for (const q of [-1, 1]) own(m, 'foot', DARK).cylinder([x * (w / 2 - 0.014), 0, q * (d / 2 - 0.016)], 0.006, 0.0022, {seg: 12, edge: 0.0005});
    m.slot('case').box([0, 0.0018, -0.0004], [w, h - 0.0018, d - 0.0008], {r: 0.002});
    m.slot('front').box([0, 0.0042, z - 0.0011], [w - 0.005, h - 0.0066, 0.0016], {r: 0.0005, seg: 1});
    for (const x of xs) {
        jack(m, x, y, z - 0.0003, s * Math.min(1, k));
        led(m, true).box([x, h * 0.79, z - 0.0004], [s * 0.34, 0.0016 * k, 0.0008], {r: 0});
    }
    led(m, true).cylinder([-w / 2 + 0.0095, h * 0.79 + 0.0008, z - 0.0004], 0.0012, 0.0008, {tilt: -90, edge: 0, seg: 8});
    // one that feeds what hangs on it says so with a line under its ports
    if (p['poe'] === true) own(m, 'poe', plain('plastic', '#e8a11c')).box([0.006, 0.0052, z - 0.0003], [w - 0.026, 0.0013 * k, 0.0006], {r: 0});
    const slits = Math.max(4, Math.round(w / 0.02));
    for (const i of range(slits)) own(m, 'slit', DARK).box([(i - (slits - 1) / 2) * (w * 0.7 / slits), h - 0.0004, -d * 0.08], [0.0022, 0.0004, d * 0.5], {r: 0});
    return m;
}

const DISC: ItemSize = {w: 0.2, d: 0.2, h: 0.035}, UPRIGHT: ItemSize = {w: 0.2, d: 0.035, h: 0.2};
const atWall = (p: Params): boolean => p['on'] === 'wall';
/** A flat bowl with a ring of light: it looks down from the ceiling, or to the front from a wall. */
function accessPoint(p: Params): Model {
    const m = new Model(), r = 0.1;
    m.group(atWall(p) ? {at: [0, 0.1, -0.0175], tilt: -90} : {at: [0, 0.035, 0], tilt: 180}, () => {
        own(m, 'foot', plastic('#a9adae')).cylinder([0, 0, 0], r * 0.8, 0.007, {seg: 40, edge: 0});
        m.slot('case').lathe([0, 0, 0], [[0, 0.005], [r * 0.9, 0.005], [r * 0.975, 0.0085], [r, 0.0145], [r * 0.985, 0.021], [r * 0.9, 0.0285], [r * 0.7, 0.0328], [r * 0.4, 0.0345], [0, 0.035]], {seg: 48});
        led(m, true, '#58a9ec').lathe([0, 0, 0], [[r * 0.43, 0.0335], [r * 0.475, 0.0335], [r * 0.475, 0.0348], [r * 0.43, 0.035]], {seg: 40});
    });
    return m;
}

const U = 0.04445, TEN = 0.254, NINETEEN = 0.483;
/** Jacks in a panel one unit high: in one row, or in two where they would not fit. */
function panelJacks(n: number, w: number): {x: number; y: number; s: number}[] {
    const room = w - 0.046, rows = room / n < 0.0155 ? 2 : 1, each = Math.ceil(n / rows), s = Math.min(0.0145, room / each * 0.86);
    return range(rows).flatMap(r => row(each, room).map(x => ({x, y: rows === 1 ? 0.0195 : r ? 0.0115 : 0.0305, s: rows === 1 ? s : Math.min(s, 0.0135)}))).slice(0, n);
}
function panelFront(m: Model, y: number, z: number, w: number, n: number): void {
    m.slot('panel').box([0, y, z - 0.001], [w, U - 0.0006, 0.002], {r: 0});
    const jacks = panelJacks(n, w), two = jacks.some(j => j.y > 0.03);
    for (const j of jacks) jack(m, j.x, y + j.y, z + 0.0004, j.s);
    own(m, 'paper', plain('plastic', '#f7f6f1')).box([0, y + (two ? 0.0198 : 0.0325), z + 0.0001], [w - 0.046, two ? 0.0028 : 0.0055, 0.0006], {r: 0});
    for (const s of [-1, 1]) own(m, 'hole', DARK).cylinder([s * (w / 2 - 0.0085), y + U / 2, z - 0.0002], 0.0032, 0.0008, {tilt: -90, edge: 0, seg: 10});
}
function patchPanel({w, d}: ItemSize, p: Params): Model {
    const m = new Model();
    panelFront(m, 0.0003, d / 2 - 0.0008, w, Number(p['ports']));
    // behind the front the tray the cables are tied to, on two brackets
    const c = m.slot('panel'), deep = d - 0.002;
    c.box([0, 0.006, d / 2 - 0.022], [w - 0.036, U - 0.012, 0.04], {r: 0});
    for (const s of [-1, 1]) c.box([s * (w / 2 - 0.0195), 0.002, 0], [0.002, U - 0.004, deep], {r: 0}).box([s * (w / 2 - 0.013), 0.002, -d / 2 + 0.001], [0.015, U - 0.004, 0.002], {r: 0});
    c.box([0, 0.004, -d * 0.12], [w - 0.038, 0.002, d * 0.62], {r: 0});
    for (const x of row(Math.max(2, Math.round(w / 0.06)), w - 0.06)) own(m, 'tie', DARK).box([x, 0.0055, -d * 0.3], [0.004, 0.006, 0.014], {r: 0});
    return m;
}

/** what a cabinet is higher than its units */
const SHELL = 0.0833;
const unitsOf = (p: Params): number => Math.max(4, Math.min(15, Math.round(Number(p['units']))));
function cabinet({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), t = 0.012, back = -d / 2, zd = d / 2 - 0.02, n = unitsOf(p), switches = Math.max(0, Math.min(2, Math.round(Number(p['switches']))));
    c.box([0, 0, back + 0.002], [w, h, 0.004], {r: 0});
    for (const s of [-1, 1]) c.box([s * (w / 2 - t / 2), 0, (back + zd) / 2], [t, h, zd - back], {r: 0.002}).box([0, s < 0 ? 0 : h - t, (back + zd) / 2], [w - 0.016, t, zd - back], {r: 0.002});
    for (const s of [-1, 1]) for (const i of range(6)) own(m, 'slit', DARK).box([s * w / 2, h * 0.14 + i * 0.011, 0], [0.0006, 0.005, d * 0.4], {r: 0});
    // rails, and on them from above: the panel, a guide for the cables, the switches; the sockets for their plugs at the bottom
    const wide = Math.min(w > 0.5 ? NINETEEN : TEN, w - 2 * t - 0.004), unit = (h - SHELL) / n, top = h - SHELL / 2, zi = zd - Math.min(0.06, d * 0.2), at = (u: number): number => top - (u + 1) * unit + (unit - U) / 2;
    for (const s of [-1, 1]) own(m, 'rail', ZINC).box([s * (wide / 2 - 0.008), 0.01, zi - 0.0045], [0.018, h - 0.02, 0.006], {r: 0}).box([s * (wide / 2 + 0.002), 0.01, (back + zi) / 2], [0.003, 0.016, zi - back], {r: 0});
    panelFront(m, at(0), zi, wide, 24);
    const sheet = (u: number, id: 'guide' | 'switch' | 'strip'): void => {
        const y = at(u), f = id === 'guide' ? m.slot('panel') : id === 'switch' ? m.slot('switch') : own(m, 'strip', SILVER);
        if (id === 'switch') f.box([0, y + 0.0006, zi - 0.05], [wide - 0.04, U - 0.0016, 0.1], {r: 0});
        f.box([0, y, zi - 0.001], [wide, U - 0.0006, 0.002], {r: 0});
        if (id === 'guide') return void own(m, 'brush', DARK).box([0, y + U * 0.3, zi + 0.0002], [wide - 0.07, U * 0.4, 0.006], {r: 0});
        if (id === 'strip') {
            f.box([0, y + 0.004, zi - 0.02], [wide - 0.05, U - 0.008, 0.044], {r: 0.002});
            for (const x of row(wide > 0.4 ? 7 : 3, wide - 0.1)) own(m, 'well', DARK).cylinder([x, y + U / 2, zi + 0.0016], 0.0165, 0.001, {tilt: -90, edge: 0, seg: 20});
            return;
        }
        const count = wide > 0.4 ? 24 : 8, room = wide - 0.07, xs = row(count, room, 0.008), s = Math.min(0.0135, room / count * 0.84);
        for (const x of xs) {
            jack(m, x, y + 0.018, zi + 0.0004, s);
            led(m, true).box([x, y + 0.0315, zi + 0.0002], [s * 0.4, 0.0022, 0.0008], {r: 0});
        }
    };
    sheet(1, 'guide');
    for (const i of range(switches)) if (2 + i < n) sheet(2 + i, 'switch');
    if (n > 2 + switches) sheet(n - 1, 'strip');
    // short cables from the panel over the guide into the switches
    if (switches) {
        const jacks = panelJacks(24, wide).filter((_, i) => (wide > 0.4 ? i % 3 === 0 : [0, 3, 6, 9, 13, 16, 19].includes(i))).slice(0, 7).toSorted((a, b) => a.x - b.x), y0 = at(0), y1 = at(2) + 0.018, count = wide > 0.4 ? 24 : 8, goal = row(count, wide - 0.07, 0.008);
        jacks.forEach((j, i) => {
            const to = goal[wide > 0.4 ? i * 3 : i]!;
            own(m, `patch-${i % 2}`, plastic(i % 2 ? '#3f78b5' : '#d9b23c')).tube([[j.x, y0 + j.y, zi], [j.x, y0 + j.y - 0.002, zi + 0.014], [(j.x + to) / 2, at(1) + U * 0.5, zi + 0.02], [to, y1 + 0.002, zi + 0.014], [to, y1, zi]], 0.0022, {sides: 5});
        });
    }
    // the door, hinged on the left
    const flags = {motion: {type: 'hinge' as const, turn: -1.9}, pivot: [-w / 2 + 0.002, 0, zd] as V3, state: p['open'] === true ? 1 : 0}, edge = Math.min(0.03, w * 0.09);
    m.slot('door', flags).extrude([0, h / 2, zd + 0.01], rectOutline(w - 0.003, h - 0.003, 0.005, 3), 0.02, {axis: 'z', r: 0.002, seg: 1, holes: [rectOutline(w - 2 * edge, h - 2 * edge, 0.006, 3)]});
    m.slot('pane', {...flags, glass: true}).box([0, edge - 0.003, zd + 0.009], [w - 2 * edge + 0.006, h - 2 * edge + 0.006, 0.004], {r: 0});
    m.slot('steel', {finish: STEEL, ...flags}).cylinder([w / 2 - edge / 2, h / 2, d / 2 - 0.0012], 0.0065, 0.0012, {tilt: -90, edge: 0.0003, seg: 16});
    return m;
}
/** All cables of the house come in through the top, behind the rails: two rows of twelve. */
const cabinetPorts = ({w, d, h}: ItemSize): TechPort[] => range(24).map(i => lan(i, [((i % 12) + 0.5) / 12 * (w - 0.08) - (w - 0.08) / 2, h, -d / 2 + 0.03 + Math.floor(i / 12) * 0.03]));

/** the 71 mm grid of flush boxes, like the sockets beside it */
const FRAME: ItemSize = {w: 0.081, d: 0.013, h: 0.081};
const socketJacks = (p: Params): number[] => (p['ports'] === '1' ? [0] : [-0.0125, 0.0125]);
function networkSocket(m: Model, p: Params): void {
    const back = -FRAME.d / 2, y = FRAME.h / 2;
    m.slot('case').extrude([0, y, back + 0.0045], rectOutline(0.081, 0.081, 0.004, 4), 0.009, {axis: 'z', r: 0.0015});
    // the jacks lie in a hood that looks down a little, over it a strip for their number
    m.slot('insert').box([0, y - 0.0272, back + 0.0088], [0.0545, 0.0545, 0.002], {r: 0.001}).box([0, y - 0.0175, back + 0.0102], [0.05, 0.024, 0.005], {r: 0.001});
    for (const x of socketJacks(p)) {
        jack(m, x, y - 0.0055, FRAME.d / 2 - 0.0004, 0.0135);
        own(m, 'paper', plain('plastic', '#d9dad6')).box([x, y + 0.0125, back + 0.0099], [0.014, 0.006, 0.0006], {r: 0});
    }
}

const NAS: Record<string, number> = {2: 0.105, 4: 0.17};
function nas({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), n = Number(p['bays']), z = d / 2, c = m.slot('case'), y0 = 0.008, bays = row(n, w - 0.024);
    for (const s of [-1, 1]) for (const q of [-1, 1]) own(m, 'foot', DARK).cylinder([s * (w / 2 - 0.02), 0, q * (d / 2 - 0.025)], 0.008, 0.01, {seg: 14, edge: 0.001});
    c.box([0, y0, -0.005], [w, h - y0, d - 0.01], {r: 0.006});
    m.slot('front').box([0, y0 + 0.004, z - 0.011], [w - 0.008, h - y0 - 0.008, 0.014], {r: 0.002});
    // a drive in each bay, upright, with a handle to pull it out by
    const each = (w - 0.024) / n, low = h * 0.24, tall = h * 0.68;
    for (const x of bays) {
        own(m, 'joint', plain('plastic', '#0d0e10')).box([x, low - 0.001, z - 0.0045], [each - 0.001, tall + 0.002, 0.001], {r: 0});
        m.slot('bay').box([x, low, z - 0.005], [each - 0.0035, tall, 0.0045], {r: 0.001, seg: 1}).box([x, low + tall * 0.08, z - 0.002], [each * 0.42, tall * 0.5, 0.002], {r: 0.0008, seg: 1});
        for (const i of range(4)) own(m, 'joint', plain('plastic', '#0d0e10')).box([x, low + tall * 0.68 + i * tall * 0.07, z - 0.0026], [each * 0.5, tall * 0.03, 0.0006], {r: 0});
        led(m, true).box([x, h * 0.16, z - 0.0042], [0.0075, 0.0026, 0.0008], {r: 0});
    }
    own(m, 'button', SILVER).cylinder([w / 2 - 0.016, h * 0.095, z - 0.0044], 0.0045, 0.0014, {tilt: -90, edge: 0.0004, seg: 16});
    // behind: the fan and the network jack
    const r = Math.min(w * 0.36, h * 0.3);
    own(m, 'grille', DARK).extrude([0, h * 0.6, -d / 2 + 0.0002], ellipseOutline(r, r, 28), 0.0006, {axis: 'z'});
    own(m, 'jack', DARK).box([-w * 0.24, h * 0.13, -d / 2 + 0.0002], [0.014, 0.012, 0.0006], {r: 0});
    return m;
}

const HUB: ItemSize = {w: 0.1, d: 0.1, h: 0.03};
function hub(m: Model): void {
    // the foot goes up through the light and carries the lid
    own(m, 'foot', DARK).slab([0, 0, 0], [0.084, 0.022, 0.084], {corner: 0.02, r: 0.001});
    m.slot('case').slab([0, 0.002, 0], [0.1, 0.0155, 0.1], {corner: 0.022, r: 0.003}).slab([0, 0.0185, 0], [0.1, 0.011, 0.1], {corner: 0.022, r: 0.0035});
    // the light runs all round between the two halves
    led(m, true, '#58a9ec').slab([0, 0.0165, 0], [0.0975, 0.003, 0.0975], {corner: 0.021, r: 0.0002});
    // a house on its lid
    const house: P2[] = [[-0.0155, 0.001], [0, 0.0155], [0.0155, 0.001], [0.0105, 0.001], [0.0105, -0.013], [-0.0105, -0.013], [-0.0105, 0.001]];
    m.slot('sign').extrude([0, 0.0295, 0.002], house.map(([a, b]): P2 => [a, -b]), 0.0005);
    own(m, 'jack', DARK).box([0.018, 0.0045, -0.0498], [0.0135, 0.0105, 0.0006], {r: 0});
}

/** The round plug behind what sits in a socket; the socket itself is on the wall behind it. */
function plug(m: Model, y: number, back: number, to: number): void {
    m.slot('case').cylinder([0, y, back], 0.0205, to - back, {tilt: -90, seg: 28, edge: 0.001});
}
const REPEATER: ItemSize = {w: 0.07, d: 0.07, h: 0.12};
function repeater(m: Model): void {
    const back = -REPEATER.d / 2, front = REPEATER.d / 2, c = m.slot('case'), low = 0.006, high = 0.094, z0 = back + 0.024;
    plug(m, 0.05, back, z0 + 0.004);
    c.extrude([0, (low + high) / 2, (z0 + front) / 2], rectOutline(0.058, high - low, 0.014, 5), front - z0, {axis: 'z', r: 0.005});
    // an antenna folded up at each side
    for (const s of [-1, 1]) {
        own(m, 'joint', DARK).cylinder([s * 0.0275, 0.03, 0.01], 0.0052, 0.0075, {roll: s * 90, seg: 14, edge: 0.0008});
        m.slot('antenna').box([s * 0.0325, 0.024, 0.01], [0.005, REPEATER.h - 0.024, 0.0125], {r: 0.0022, seg: 2});
    }
    // waves, as far as they reach, and a light under them
    const w = m.slot('sign');
    for (const r of [0.006, 0.0115, 0.017]) w.tube(range(9).map((i): V3 => { const a = (45 + i * 11.25) * Math.PI / 180; return [Math.cos(a) * r, 0.056 + Math.sin(a) * r, front + 0.0002]; }), 0.0011, {sides: 5});
    led(m, true, '#58a9ec').cylinder([0, 0.0545, front - 0.0008], 0.0024, 0.0014, {tilt: -90, edge: 0, seg: 12});
    own(m, 'button', SILVER).cylinder([0, 0.026, front - 0.0006], 0.0052, 0.0012, {tilt: -90, edge: 0.0004, seg: 18});
    own(m, 'jack', DARK).box([0, low - 0.0006, 0.008], [0.0135, 0.001, 0.0105], {r: 0});
    // its foot is where the jack looks down
    c.box([0, 0, 0.008], [0.022, 0.008, 0.018], {r: 0.0015});
    own(m, 'jack', DARK).box([0, -0.0002, 0.008], [0.0135, 0.0008, 0.0105], {r: 0});
}
const POWERLINE: ItemSize = {w: 0.07, d: 0.05, h: 0.13};
function powerline(m: Model): void {
    const back = -POWERLINE.d / 2, front = POWERLINE.d / 2, c = m.slot('case'), z0 = back + 0.012, y = 0.078;
    plug(m, y, back, z0 + 0.004);
    c.extrude([0, 0.066, (z0 + front) / 2], rectOutline(0.07, 0.128, 0.012, 5), front - z0, {axis: 'z', r: 0.004});
    c.box([0, 0, 0.004], [0.04, 0.006, 0.022], {r: 0.0015});
    // the socket it takes up is given back in front: a round hollow with two holes and the earth
    c.lathe([0, y, front - 0.002], [[0.0205, 0], [0.0255, 0], [0.0255, 0.0012], [0.0245, 0.002], [0.0205, 0.002]], {tilt: -90, seg: 36, crease: 30});
    own(m, 'well', plastic('#cfcfca')).cylinder([0, y, front - 0.0008], 0.0208, 0.001, {tilt: -90, seg: 36, edge: 0});
    for (const s of [-1, 1]) {
        own(m, 'jack', DARK).cylinder([s * 0.0095, y, front - 0.0002], 0.0027, 0.0006, {tilt: -90, seg: 12, edge: 0});
        own(m, 'contact', STEEL).box([0, y + s * 0.0185 - 0.0015, front - 0.0002], [0.005, 0.003, 0.0012], {r: 0});
    }
    // three lights: power, mains, network; each with its mark
    for (const i of range(3)) {
        led(m, true).cylinder([(i - 1) * 0.014, 0.034, front - 0.0008], 0.0021, 0.0014, {tilt: -90, edge: 0, seg: 10});
        own(m, 'print', plastic('#9a9c9b')).box([(i - 1) * 0.014, 0.0265, front - 0.0004], [0.006, 0.0012, 0.0007], {r: 0});
    }
    own(m, 'jack', DARK).box([0, -0.0002, 0.004], [0.0135, 0.0008, 0.0115], {r: 0});
}

const MINI: ItemSize = {w: 0.12, d: 0.12, h: 0.04};
function miniComputer(m: Model): void {
    const z = MINI.d / 2;
    own(m, 'foot', DARK).slab([0, 0, 0], [0.1, 0.004, 0.1], {corner: 0.02, r: 0.001});
    m.slot('case').slab([0, 0.003, 0], [0.12, 0.037, 0.12], {corner: 0.016, r: 0.004});
    for (const i of range(9)) for (const s of [-1, 1]) own(m, 'slit', DARK).box([s * 0.0598, 0.011, (i - 4) * 0.009], [0.0008, 0.016, 0.0036], {r: 0});
    // in front: two sockets, one for a headphone, the button with its light
    const f = z - 0.0005;
    for (const x of [-0.036, -0.018]) own(m, 'jack', DARK).box([x, 0.0175, f], [0.0125, 0.0052, 0.0009], {r: 0});
    own(m, 'jack', DARK).box([0.0, 0.0188, f], [0.0085, 0.0028, 0.0009], {r: 0}).cylinder([0.014, 0.02, f], 0.0021, 0.0009, {tilt: -90, edge: 0, seg: 12});
    own(m, 'button', SILVER).cylinder([0.04, 0.02, f], 0.0058, 0.001, {tilt: -90, edge: 0.0003, seg: 20});
    led(m, true).lathe([0.04, 0.02, f], [[0.0062, 0], [0.0072, 0], [0.0072, 0.0008], [0.0062, 0.0008]], {tilt: -90, seg: 24});
    // behind: power, two screens, the network
    for (const [x, w, h] of [[0.02, 0.015, 0.0055], [0, 0.015, 0.0055], [0.038, 0.009, 0.009]] as const) own(m, 'jack', DARK).box([x, 0.014, -f], [w, h, 0.0009], {r: 0});
    m.group({turn: 180}, () => jack(m, 0.032, 0.019, f - 0.0002, 0.0145));
    // on its lid a round mark of our own
    m.slot('sign').lathe([0, 0.0395, 0], [[0.0165, 0], [0.019, 0], [0.019, 0.0005], [0.0165, 0.0005]], {seg: 32}).box([0, 0.0395, 0], [0.012, 0.0005, 0.012], {r: 0});
}

/** Two units high, made to lie in a rack: the front with its drives, the lid with its seam, jacks behind. */
const SERVER: ItemSize = {w: 0.44, d: 0.6, h: 0.088};
const SERVER_LAN = [0.05, 0.074] as const;
function server(m: Model): void {
    const {w, d, h} = SERVER, z = d / 2, c = m.slot('case');
    c.box([0, 0, -0.011], [w, h - 0.0015, d - 0.022], {r: 0});
    c.box([0, h - 0.002, -0.06], [w - 0.002, 0.002, d - 0.12], {r: 0});
    own(m, 'grille', DARK).box([0, 0.003, z - 0.023], [w - 0.03, h - 0.006, 0.006], {r: 0});
    // ears with a handle and its screws
    for (const s of [-1, 1]) {
        m.slot('front').box([s * (w / 2 - 0.0095), 0, z - 0.0125], [0.019, h, 0.021], {r: 0.002, seg: 1});
        m.slot('front').box([s * (w / 2 - 0.0095), 0.016, z - 0.0025], [0.005, h - 0.032, 0.005], {r: 0.0015, seg: 1});
        for (const y of [0.0075, h - 0.0075]) own(m, 'screw', STEEL).cylinder([s * (w / 2 - 0.0135), y, z - 0.0025], 0.0032, 0.0012, {tilt: -90, seg: 10, edge: 0.0003});
    }
    // twelve drives in three rows of four
    const dw = (w - 0.046) / 4, dh = (h - 0.008) / 3;
    for (const i of range(4)) for (const j of range(3)) {
        const x = -w / 2 + 0.023 + (i + 0.5) * dw, y = 0.004 + j * dh;
        m.slot('bay').box([x, y + 0.001, z - 0.0165], [dw - 0.003, dh - 0.002, 0.012], {r: 0.001, seg: 1});
        own(m, 'grille', DARK).box([x - 0.006, y + dh * 0.28, z - 0.0102], [dw * 0.62, dh * 0.44, 0.0008], {r: 0});
        m.slot('front').box([x + dw / 2 - 0.0165, y + 0.004, z - 0.0108], [0.009, dh - 0.008, 0.0025], {r: 0.0006, seg: 1});
        led(m, true).box([x + dw / 2 - 0.0065, y + dh * 0.5, z - 0.0104], [0.0032, 0.0032, 0.0008], {r: 0});
    }
    // the button to switch it on, in the right ear
    own(m, 'button', SILVER).cylinder([w / 2 - 0.0095, h - 0.008, z - 0.0026], 0.0036, 0.0012, {tilt: -90, edge: 0.0003, seg: 14});
    // behind: two power units, a row of slots, the network
    m.group({turn: 180}, () => {
        for (const x of [-0.17, -0.1]) { m.slot('bay').box([x, 0.008, z - 0.001], [0.062, h - 0.018, 0.0015], {r: 0}); own(m, 'grille', DARK).cylinder([x - 0.008, 0.044, z + 0.0002], 0.019, 0.0004, {tilt: -90, seg: 20, edge: 0}).box([x + 0.02, 0.032, z + 0.0002], [0.011, 0.02, 0.0004], {r: 0}); }
        for (const i of range(5)) own(m, 'slit', DARK).box([0.02 + i * 0.035, 0.04, z - 0.0002], [0.026, 0.0125 + 0.02, 0.0004], {r: 0});
        for (const x of SERVER_LAN) jack(m, x, 0.02, z - 0.0004, 0.0145);
    });
}

const UPS: ItemSize = {w: 0.14, d: 0.36, h: 0.22}, OUTLETS = 4;
const upsOutlet = (i: number): V3 => [-0.03 + (i % 2) * 0.06, 0.12 + Math.floor(i / 2) * 0.05, -UPS.d / 2];
/** It stands upright like a small computer: a display in front, its battery behind a flap, the sockets at its back. */
function ups(m: Model): void {
    const {w, d, h} = UPS, z = d / 2, c = m.slot('case');
    for (const x of [-1, 1]) for (const q of [-1, 1]) own(m, 'foot', DARK).cylinder([x * (w / 2 - 0.024), 0, q * (z - 0.04)], 0.011, 0.008, {seg: 14, edge: 0.001});
    c.box([0, 0.006, -0.01], [w, h - 0.006, d - 0.02], {r: 0.004});
    m.slot('front').box([0, 0.006, z - 0.011], [w, h - 0.006, 0.022], {r: 0.008});
    own(m, 'panel', plain('plastic', '#0d0e10')).extrude([0, h - 0.058, z - 0.001], rectOutline(0.098, 0.062, 0.008, 4), 0.002, {axis: 'z', r: 0.0006});
    // a battery, nearly full
    const sign = led(m, true, '#58c26b'), f = z + 0.0006, y = h - 0.058;
    for (const [x, yy, ww, hh] of [[-0.006, 0.0115, 0.056, 0.0022], [-0.006, -0.0137, 0.056, 0.0022], [-0.033, -0.0137, 0.0022, 0.0274], [0.021, -0.0137, 0.0022, 0.0274], [0.0245, -0.006, 0.005, 0.012]] as const) sign.box([x, y + yy, f], [ww, hh, 0.0006], {r: 0});
    for (const i of range(3)) sign.box([-0.0225 + i * 0.0145, y - 0.0085, f], [0.0112, 0.017, 0.0006], {r: 0});
    own(m, 'button', SILVER).lathe([0, h - 0.11, z - 0.0012], [[0, 0], [0.0095, 0], [0.0095, 0.001], [0.0078, 0.0024], [0, 0.0024]], {tilt: -90, seg: 24, crease: 30});
    for (const i of range(7)) own(m, 'slit', DARK).box([0, 0.026 + i * 0.0105, z - 0.0005], [0.092, 0.0042, 0.0009], {r: 0});
    for (const s of [-1, 1]) for (const i of range(8)) own(m, 'slit', DARK).box([s * (w / 2 - 0.0001), 0.05, -0.12 + i * 0.016], [0.0008, 0.11, 0.0055], {r: 0});
    // behind: four outlets, the way in, the network
    m.group({turn: 180}, () => {
        const b = z - 0.0005;
        for (const i of range(OUTLETS)) { const [x, yy] = upsOutlet(i); own(m, 'jack', DARK).box([-x, yy - 0.011, b], [0.03, 0.022, 0.0009], {r: 0}); for (const k of [-1, 0, 1]) own(m, 'contact', plain('plastic', '#c9a24a')).box([-x + k * 0.007, yy - 0.003 + (k ? 0 : 0.004), b + 0.0008], [0.0018, 0.005, 0.0003], {r: 0}); }
        own(m, 'jack', DARK).box([-0.03, 0.047, b], [0.032, 0.026, 0.0009], {r: 0});
        for (const k of [-1, 0, 1]) own(m, 'contact', plain('plastic', '#c9a24a')).box([-0.03 + k * 0.008, k ? 0.0545 : 0.0605, b + 0.0008], [0.0022, 0.006, 0.0003], {r: 0});
        jack(m, 0.032, 0.06, b, 0.0145);
    });
}

const SAT: ItemSize = {w: 0.2, d: 0.05, h: 0.12}, SAT_Z = 0.006;
const satIn = (i: number): number => (i - 2) * 0.034;
const satOut = (p: Params, i: number): number => { const n = Number(p['outputs']); return (i - (n - 1) / 2) * Math.min(0.034, 0.176 / n); };
/** A box of metal on the wall: cables from the dish above, one cable for each receiver below. */
function multiswitch(m: Model, p: Params): void {
    const {w, d, h} = SAT, back = -d / 2, front = d / 2, low = 0.018, c = m.slot('case');
    c.box([0, 0.012, back + 0.0015], [w, h - 0.024, 0.003], {r: 0.001, seg: 1});
    c.extrude([0, h / 2, (back + front) / 2 + 0.001], rectOutline(w - 0.022, h - 2 * low, 0.006, 3), d - 0.004, {axis: 'z', r: 0.002});
    for (const s of [-1, 1]) for (const y of [0.03, h - 0.03]) own(m, 'screw', STEEL).cylinder([s * (w / 2 - 0.0055), y, back + 0.0026], 0.0035, 0.0014, {tilt: -90, seg: 10, edge: 0.0004});
    // screwed sockets, each with a nut round it
    const socket = (x: number, up: boolean, colour?: string): void => {
        const y = up ? h - low - 0.001 : low + 0.001, roll = up ? 0 : 180;
        own(m, 'thread', plain('metal', '#c9b26a')).cylinder([x, y, SAT_Z], 0.0047, low + 0.001, {roll, seg: 14, edge: 0.0005});
        own(m, 'thread', plain('metal', '#c9b26a')).cylinder([x, y, SAT_Z], 0.0072, 0.005, {roll, seg: 6, edge: 0});
        own(m, 'jack', DARK).cylinder([x, up ? h - 0.0006 : 0.0006, SAT_Z], 0.003, 0.0008, {roll, seg: 10, edge: 0});
        own(m, `mark-${colour ?? 'paper'}`, plain('plastic', colour ?? '#e9eae6')).box([x, up ? h - low - 0.0125 : low + 0.005, front - 0.0012], [0.014, 0.0075, 0.0008], {r: 0});
    };
    range(4).forEach(i => socket(satIn(i), true, ['#2b2d2f', '#3c9a5f', '#c8372d', '#d9b23c'][i]));
    socket(satIn(4), true);
    for (const i of range(Number(p['outputs']))) socket(satOut(p, i), false);
    // a dish, and the light
    const s = m.slot('sign'), at: V3 = [-0.014, h / 2, front - 0.0012];
    s.tube(range(9).map((i): V3 => { const a = (160 + i * 13.75) * Math.PI / 180; return [at[0] + 0.004 + Math.cos(a) * 0.019, at[1] + 0.006 + Math.sin(a) * 0.019, at[2] + 0.0004]; }), 0.0016, {sides: 5});
    s.bar([[at[0] - 0.006, at[1] - 0.004, at[2] + 0.0004], [at[0] + 0.008, at[1] + 0.01, at[2] + 0.0004]], 0.0018, 0.0012).cylinder([at[0] + 0.0085, at[1] + 0.0105, at[2] - 0.0004], 0.0027, 0.0014, {tilt: -90, seg: 12, edge: 0});
    led(m, true).cylinder([0.055, h / 2, front - 0.0014], 0.0026, 0.0012, {tilt: -90, edge: 0, seg: 12});
}

const box = (...lines: ((s: ItemSize) => string)[]) => (s: ItemSize) => new Plan().body(rectPath(0, 0, s.w, s.d)).line(...lines.map(l => l(s))).paths;
const waves = (x: number, y: number, r: number): string[] => [0.42, 0.72, 1].map(k => arcPath(x, y, r * k, -135, -45));
/** Parameter and facts of whatever carries the house's Wi-Fi. Nobody counts walls here, and the panel says so. */
export const REACH: ParamSpec = {id: 'reach', label: {de: 'Reichweite', en: 'Reach'}, type: 'number', default: 10, min: 3, max: 25, step: 0.5, unit: 'm'};
export const reachFacts: NonNullable<ItemType['facts']> = () => [{id: 'reach-note', label: {de: 'Kreis im Plan', en: 'Circle on the plan'}, value: {de: 'nur gedacht, ohne Wände', en: 'an illustration, no walls counted'}}];

const network = (o: Omit<ItemType, 'category' | 'mount'> & {mount?: ItemType['mount']}): ItemType => ({...service(o), category: 'media'});
export const techNetwork: ItemType[] = [
    network({
        id: 'line-entry', name: {de: 'Glasfaser- und Telefonanschluss', en: 'Line entry point'}, keywords: ['internet', 'glasfaser', 'telefon', 'hausanschluss', 'hausübergabepunkt', 'dsl', 'kabelanschluss', 'provider', 'fibre', 'fiber', 'telephone', 'broadband'], elevation: 1.2,
        ...fitting(ENTRY, lineEntry, {to: 2}), slots: [slot('case', 'Gehäuse', 'Case', LIGHT), slot('duct', 'Leitung von draußen', 'Line from outside', plastic('#e07b2c'))],
        symbol: box(({d}) => ellipsePath(0, 0, d * 0.36), ({d}) => linePath([-d * 0.36, 0], [d * 0.36, 0]), ({d}) => linePath([0, -d * 0.36], [0, d * 0.36])),
        tech: {role: 'source', media: ['data'], equipment: 'line-entry', sign: signInFront, ports: portsIn(ENTRY, () => [port('out', 'data', [0.03, 0, -0.002], 'Ausgang ins Haus', 'Into the house')])},
    }),
    network({
        id: 'modem', name: {de: 'Glasfasermodem', en: 'Fibre modem'}, keywords: ['modem', 'glasfaser', 'internet', 'ont', 'ftth', 'dsl', 'fibre', 'fiber', 'broadband'], elevation: 1.2,
        ...fitting(MODEM, modem), slots: [slot('case', 'Gehäuse', 'Case', WHITE)],
        symbol: box(({w, d}) => linePath([-w * 0.3, d * 0.22], [-w * 0.1, d * 0.22]), ({w, d}) => linePath([-w * 0.42, -d * 0.1], [w * 0.42, -d * 0.1])),
        tech: {role: 'pass', media: ['data'], equipment: 'modem', sign: signInFront, ports: portsIn(MODEM, () => [port('wan', 'data', [-0.035, 0, -0.002], 'WAN', 'WAN'), port('lan1', 'data', [0.02, 0.0045, -0.002], 'LAN 1', 'LAN 1')])},
    }),
    network({
        id: 'network-switch', name: {de: 'Switch', en: 'Network switch'}, keywords: ['netzwerkswitch', 'verteiler', 'netzwerkverteiler', 'lan', 'poe', 'ethernet', 'hub'], mount: 'floor', elevation: 0.75,
        size: {w: SWITCH['8']!, d: 0.1, h: 0.028}, min: {w: 0.08, d: 0.07, h: 0.02}, max: {w: 0.5, d: 0.35, h: 0.05},
        sizes: Object.entries(SWITCH).map(([n, w]) => ({label: portsLabel(n), size: {w, d: 0.1, h: 0.028}, params: {ports: n}})),
        params: [ports(['5', '8', '16', '24'], '8'), flag('poe', 'Speist Geräte (PoE)', 'Powers devices (PoE)', false)],
        resized: (s, from, to) => ({...s, w: r4(s.w * SWITCH[String(to['ports'])]! / SWITCH[String(from['ports'])]!)}),
        slots: [slot('case', 'Gehäuse', 'Case', ANTHRACITE), slot('front', 'Front', 'Front', SILVER)],
        build: (s, p) => networkSwitch(s, p).parts(),
        symbol: box(({w, d}) => linePath([-w * 0.28, -d * 0.14], [w * 0.28, -d * 0.14]), ({w, d}) => linePath([w * 0.16, -d * 0.28], [w * 0.28, -d * 0.14], [w * 0.16, 0]), ({w, d}) => linePath([-w * 0.28, d * 0.2], [w * 0.28, d * 0.2]), ({w, d}) => linePath([-w * 0.16, d * 0.06], [-w * 0.28, d * 0.2], [-w * 0.16, d * 0.34])),
        tech: {role: 'pass', media: ['data'], equipment: 'switch', ports: ({w, d, h}, p) => switchJacks(w, Number(p['ports'])).xs.map((x, i) => lan(i, [x, h * 0.43, d / 2]))},
    }),
    network({
        id: 'access-point', kinds: true, name: {de: 'WLAN-Access-Point', en: 'Wi-Fi access point'}, keywords: ['wlan', 'wifi', 'wi-fi', 'accesspoint', 'funk', 'mesh', 'antenne', 'wireless'], mount: 'ceiling', snapBack: true, hangs: true,
        size: DISC, sizes: [{label: {de: 'An der Decke', en: 'On the ceiling'}, size: DISC, params: {on: 'ceiling'}}, {label: {de: 'An der Wand', en: 'On a wall'}, size: UPRIGHT, params: {on: 'wall'}}],
        min: {w: 0.12, d: 0.02, h: 0.02}, max: {w: 0.35, d: 0.35, h: 0.35},
        params: [choice('on', 'Montage', 'Mounting', [['ceiling', 'Decke', 'Ceiling'], ['wall', 'Wand', 'Wall']]), REACH],
        // from above, as the catalogue looks at things, one on the ceiling shows only its back
        shown: {on: 'wall'},
        resized: (s, from, to) => (atWall(from) === atWall(to) ? s : {w: s.w, d: s.h, h: s.d}), facts: reachFacts,
        slots: [slot('case', 'Gehäuse', 'Case', WHITE)],
        build: (s, p) => stretched(accessPoint(p).parts(), atWall(p) ? UPRIGHT : DISC, s),
        symbol: (s, p) => (atWall(p) ? new Plan().body(rectPath(0, 0, s.w, s.d, s.d * 0.3)).line(...waves(0, s.d * 0.5, s.w * 0.2)) : new Plan().body(ellipsePath(0, 0, s.w / 2, s.d / 2)).line(...waves(0, s.d * 0.2, Math.min(s.w, s.d) * 0.36))).paths,
        tech: {
            role: 'pass', media: ['data'], equipment: 'access-point', sign: signInFront, reach: p => Number(p['reach']),
            ports: (s, p) => [port('uplink', 'data', atWall(p) ? place([0, 0.1, -0.0175], UPRIGHT, s) : [0, s.h, 0], 'Uplink', 'Uplink')],
        },
    }),
    network({
        id: 'patch-panel', name: {de: 'Patchfeld', en: 'Patch panel'}, keywords: ['patchpanel', 'verteilerfeld', 'rangierfeld', 'netzwerk', 'lan', 'rack', 'ethernet'], elevation: 1.5,
        size: {w: TEN, d: 0.1, h: 0.044}, min: {w: 0.2, d: 0.06, h: 0.04}, max: {w: 0.5, d: 0.2, h: 0.09},
        sizes: [['8', TEN, '10″'], ['12', TEN, '10″'], ['24', NINETEEN, '19″']].map(([n, w, inch]) => ({label: {de: `${inch}, ${n} Ports`, en: `${inch}, ${n} ports`}, size: {w: w as number, d: 0.1, h: 0.044}, params: {ports: n as string}})),
        params: [ports(['8', '12', '24'], '12')],
        slots: [slot('panel', 'Blech', 'Sheet metal', SILVER)],
        build: (s, p) => stretched(patchPanel(s, p).parts(), {...s, h: U}, s),
        symbol: box(({w, d}) => linePath([-w / 2, d * 0.28], [w / 2, d * 0.28]), ...[-0.3, -0.1, 0.1, 0.3].map(k => ({w, d}: ItemSize) => linePath([k * w, d * 0.28], [k * w, d / 2]))),
        tech: {role: 'pass', media: ['data'], equipment: 'patch-panel', sign: signInFront, ports: ({w, d, h}, p) => panelJacks(Number(p['ports']), w).map((j, i) => lan(i, [j.x, (j.y + 0.0003) * h / U, d / 2]))},
    }),
    network({
        id: 'network-cabinet', name: {de: 'Netzwerkschrank', en: 'Network cabinet'}, keywords: ['serverschrank', 'rack', 'wandgehäuse', 'netzwerkverteiler', 'switch', 'patchfeld', '10 zoll', '19 zoll', 'server cabinet'], elevation: 1.5,
        size: {w: 0.312, d: 0.3, h: 0.35}, min: {w: 0.29, d: 0.15, h: 0.26}, max: {w: 0.8, d: 0.8, h: 0.95},
        sizes: ([['10″', 0.312, 0.3, 6, 1], ['10″', 0.312, 0.3, 9, 1], ['19″', 0.6, 0.45, 9, 1], ['19″', 0.6, 0.45, 12, 2]] as const).map(([inch, w, d, units, switches]) => ({label: {de: `${inch}, ${units} HE`, en: `${inch}, ${units} U`}, size: {w, d, h: r4(SHELL + units * U)}, params: {units, switches}})),
        params: [number('units', 'Höheneinheiten', 'Height units', 6, 4, 15), number('switches', 'Switches', 'Switches', 1, 0, 2), flag('open', 'Tür offen', 'Door open', false)],
        resized: (s, from, to) => ({...s, h: r4(s.h + (unitsOf(to) - unitsOf(from)) * U)}),
        slots: [slot('case', 'Gehäuse', 'Case', ANTHRACITE), slot('door', 'Türrahmen', 'Door frame', ANTHRACITE), slot('pane', 'Türscheibe', 'Door pane', plain('glass', '#8f9aa3')), slot('panel', 'Patchfeld', 'Patch panel', SILVER), slot('switch', 'Switches', 'Switches', painted('#5a6470'))],
        build: (s, p) => cabinet(s, p).parts(),
        symbol: box(({w, d}) => linePath([-w / 2, d / 2 - 0.02], [w / 2, d / 2 - 0.02]), ({w, d}) => linePath([-w * 0.28, -d * 0.1], [w * 0.28, -d * 0.1]), ({w, d}) => linePath([w * 0.16, -d * 0.22], [w * 0.28, -d * 0.1], [w * 0.16, d * 0.02])),
        tech: {role: 'pass', media: ['data'], equipment: 'network-cabinet', sign: signInFront, ports: cabinetPorts},
    }),
    network({
        id: 'network-socket', name: {de: 'Netzwerkdose', en: 'Network socket'}, keywords: ['lan-dose', 'datendose', 'netzwerksteckdose', 'rj45', 'lan', 'ethernet', 'wall jack'], elevation: 0.26,
        ...fitting(FRAME, networkSocket), resize: {w: false, d: false, h: false}, params: [ports(['1', '2'], '2')],
        slots: [slot('case', 'Rahmen', 'Frame', WHITE), slot('insert', 'Einsatz', 'Insert', WHITE)],
        symbol: box(({w, d}) => linePath([-w * 0.2, d / 2], [0, -d / 2], [w * 0.2, d / 2])),
        tech: {role: 'pass', media: ['data'], equipment: 'network-socket', sign: signInFront, ports: portsIn(FRAME, p => socketJacks(p).map((x, i) => lan(i, [x, FRAME.h / 2 - 0.0055, FRAME.d / 2])))},
    }),
    network({
        id: 'nas', name: {de: 'Netzwerkspeicher', en: 'Network storage'}, keywords: ['nas', 'festplatte', 'datensicherung', 'backup', 'server', 'medienserver', 'file server', 'media server'], mount: 'floor', elevation: 0.75,
        size: {w: NAS['4']!, d: 0.23, h: 0.19}, min: {w: 0.08, d: 0.15, h: 0.12}, max: {w: 0.3, d: 0.35, h: 0.3},
        sizes: Object.entries(NAS).map(([n, w]) => ({label: {de: `${n} Festplatten`, en: `${n} drives`}, size: {w, d: 0.23, h: 0.19}, params: {bays: n}})),
        params: [{id: 'bays', label: {de: 'Festplatten', en: 'Drives'}, type: 'select', default: '4', options: Object.keys(NAS).map(value => ({value, label: {de: value, en: value}}))}],
        resized: (s, from, to) => ({...s, w: r4(s.w * NAS[String(to['bays'])]! / NAS[String(from['bays'])]!)}),
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#2a2b2e', 'matt')), slot('front', 'Front', 'Front', plastic('#1b1c1e')), slot('bay', 'Einschübe', 'Drive bays', plastic('#3b3e42'))],
        build: (s, p) => nas(s, p).parts(),
        symbol: box(({w, d}) => linePath([-w / 2, d / 2 - 0.02], [w / 2, d / 2 - 0.02]), ({w, d}) => ellipsePath(0, -d * 0.06, Math.min(w, d) * 0.26), ({w, d}) => ellipsePath(0, -d * 0.06, Math.min(w, d) * 0.07)),
        tech: {role: 'sink', media: ['data'], equipment: 'nas', ports: ({w, d, h}) => [port('lan', 'data', [-w * 0.24, h * 0.13 + 0.006, -d / 2], 'LAN', 'LAN')]},
    }),
    network({
        id: 'smart-home-hub', name: {de: 'Smart-Home-Zentrale', en: 'Smart home hub'}, keywords: ['smart home', 'gateway', 'zentrale', 'bridge', 'hub', 'zigbee', 'funk', 'hausautomation', 'home automation'], mount: 'floor', elevation: 0.75,
        ...fitting(HUB, hub), slots: [slot('case', 'Gehäuse', 'Case', WHITE), slot('sign', 'Zeichen', 'Sign', plastic('#8d9498'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, w * 0.2)).line(linePath([-w * 0.22, 0], [0, -d * 0.24], [w * 0.22, 0]), linePath([-w * 0.14, -d * 0.04], [-w * 0.14, d * 0.2], [w * 0.14, d * 0.2], [w * 0.14, -d * 0.04])).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'hub', ports: portsIn(HUB, () => [port('lan', 'data', [0.018, 0.01, -0.05], 'LAN', 'LAN')])},
    }),
    network({
        id: 'wifi-repeater', name: {de: 'WLAN-Repeater', en: 'Wi-Fi repeater'}, keywords: ['wlan', 'wifi', 'wi-fi', 'verstärker', 'wlan-verstärker', 'mesh', 'funk', 'range extender', 'wireless'], elevation: 0.25,
        ...fitting(REPEATER, repeater), resize: {w: false, d: false, h: false}, params: [REACH], facts: reachFacts,
        slots: [slot('case', 'Gehäuse', 'Case', WHITE), slot('antenna', 'Antennen', 'Antennas', plastic('#d6d7d3')), slot('sign', 'Zeichen', 'Sign', plastic('#8d9498'))],
        symbol: s => new Plan().body(rectPath(0, 0.012, s.w, s.d - 0.024, 0.01), rectPath(0, -s.d / 2 + 0.012, 0.04, 0.024)).line(...waves(0, s.d * 0.36, s.w * 0.36)).paths,
        tech: {role: 'pass', media: ['data'], equipment: 'access-point', reach: p => Number(p['reach']), ports: portsIn(REPEATER, () => [lan(0, [0, 0, 0.008])])},
    }),
    network({
        id: 'powerline-adapter', name: {de: 'Powerline-Adapter', en: 'Powerline adapter'}, keywords: ['stromnetz', 'dlan', 'netzwerk über strom', 'steckdose', 'internet', 'mains network', 'homeplug', 'ethernet'], elevation: 0.222,
        ...fitting(POWERLINE, powerline), resize: {w: false, d: false, h: false}, slots: [slot('case', 'Gehäuse', 'Case', WHITE)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0.006, w, d - 0.012, 0.008), rectPath(0, -d / 2 + 0.006, 0.04, 0.012)).line(linePath([-w * 0.26, 0.006], [-w * 0.1, -0.004], [w * 0.1, 0.016], [w * 0.26, 0.006])).paths,
        tech: {role: 'pass', media: ['data'], equipment: 'powerline-adapter', ports: portsIn(POWERLINE, () => [lan(0, [0, 0, 0.004])])},
    }),
    network({
        id: 'mini-computer', name: {de: 'Mini-Computer', en: 'Mini computer'}, keywords: ['mini-pc', 'einplatinenrechner', 'kleinrechner', 'server', 'hausautomation', 'smart home', 'rechner', 'mini pc', 'home server', 'thin client'], mount: 'floor', elevation: 0.75,
        ...fitting(MINI, miniComputer), slots: [slot('case', 'Gehäuse', 'Case', plastic('#4a4f54', 'matt')), slot('sign', 'Zeichen', 'Sign', plastic('#8d9498'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, w * 0.13)).line(ellipsePath(0, 0, w * 0.15), linePath([-w * 0.36, d * 0.4], [w * 0.14, d * 0.4])).paths,
        tech: {role: 'sink', media: ['data'], equipment: 'computer', ports: portsIn(MINI, () => [port('lan', 'data', [-0.032, 0.019, -MINI.d / 2], 'LAN', 'LAN')])},
    }),
    network({
        id: 'rack-server', name: {de: 'Server', en: 'Rack server'}, keywords: ['rack', 'serverschrank', '19 zoll', 'einschub', 'rechner', 'hausautomation', 'home server', 'rackmount'], mount: 'floor',
        ...fitting(SERVER, server), resize: {w: false, d: false, h: false}, slots: [slot('case', 'Gehäuse', 'Case', SILVER), slot('front', 'Front', 'Front', ANTHRACITE), slot('bay', 'Einschübe', 'Drive bays', plastic('#4a4f54'))],
        symbol: box(({w, d}) => linePath([-w / 2, d / 2 - 0.03], [w / 2, d / 2 - 0.03]), ...[-0.25, 0, 0.25].map(k => ({w, d}: ItemSize) => linePath([k * w, d / 2 - 0.03], [k * w, d / 2])), ({w, d}) => linePath([-w * 0.3, -d * 0.1], [w * 0.3, -d * 0.1]), ({w}) => linePath([-w * 0.3, 0], [w * 0.3, 0])),
        tech: {role: 'sink', media: ['data'], equipment: 'server', ports: portsIn(SERVER, () => SERVER_LAN.map((x, i) => lan(i, [-x, 0.02, -SERVER.d / 2])))},
    }),
    network({
        id: 'ups', name: {de: 'Unterbrechungsfreie Stromversorgung', en: 'Uninterruptible power supply'}, keywords: ['usv', 'notstrom', 'batterie', 'akku', 'stromausfall', 'ups', 'battery backup', 'power failure'], mount: 'floor',
        ...fitting(UPS, ups), resize: {w: false, d: false, h: false}, slots: [slot('case', 'Gehäuse', 'Case', plastic('#2a2b2e', 'matt')), slot('front', 'Front', 'Front', plastic('#1b1c1e'))],
        symbol: box(({w, d}) => linePath([-w / 2, d / 2 - 0.022], [w / 2, d / 2 - 0.022]), ({w}) => linePath([w * 0.1, -w * 0.5], [-w * 0.16, w * 0.06], [w * 0.16, -w * 0.06], [-w * 0.1, w * 0.5])),
        tech: {
            role: 'pass', media: ['data', 'power'], equipment: 'ups',
            ports: portsIn(UPS, () => [port('in', 'power', [0.03, 0.06, -UPS.d / 2], 'Netz', 'Mains'), port('lan', 'data', [-0.032, 0.06, -UPS.d / 2], 'LAN', 'LAN'), ...range(OUTLETS).map(i => port(`out${i + 1}`, 'power', upsOutlet(i), `Ausgang ${i + 1}`, `Outlet ${i + 1}`))]),
        },
    }),
    network({
        id: 'sat-multiswitch', name: {de: 'Sat-Multischalter', en: 'Satellite multiswitch'}, keywords: ['multischalter', 'satellit', 'satellitenfernsehen', 'sat-verteiler', 'antenne', 'koaxial', 'fernsehen', 'sat', 'coax', 'lnb'], elevation: 1.5,
        ...fitting(SAT, multiswitch), resize: {w: false, d: false, h: false}, params: [{id: 'outputs', label: {de: 'Teilnehmer', en: 'Outputs'}, type: 'select', default: '4', options: ['4', '6', '8'].map(value => ({value, label: {de: value, en: value}}))}],
        slots: [slot('case', 'Gehäuse', 'Case', SILVER), slot('sign', 'Zeichen', 'Sign', plastic('#4a5358'))],
        symbol: box(...range(5).map(i => () => ellipsePath(satIn(i), SAT_Z, 0.006))),
        tech: {
            role: 'pass', media: ['data'], equipment: 'multiswitch', sign: signInFront,
            ports: portsIn(SAT, p => [...range(4).map(i => port(`sat${i + 1}`, 'data', [satIn(i), SAT.h, SAT_Z], `Satellit ${i + 1}`, `Satellite ${i + 1}`)), port('aerial', 'data', [satIn(4), SAT.h, SAT_Z], 'Antenne', 'Aerial'),
                ...range(Number(p['outputs'])).map(i => port(`out${i + 1}`, 'data', [satOut(p, i), 0, SAT_Z], `Teilnehmer ${i + 1}`, `Output ${i + 1}`))]),
        },
    }),
];

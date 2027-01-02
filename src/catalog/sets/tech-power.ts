// Electricity and energy: service head, distribution, meters, storage. Generic shapes of our own; what each is for the lines is its
// `tech` (catalog/types.ts), and its home is the group `tech-power` (catalog/groups.ts).
// Nothing is wired inside a cabinet, and a meter shows no reading: whoever knows the values writes them beside it.
import {Model, Plan, ellipseOutline, ellipsePath, linePath, metal, painted, plain, plastic, polyPath, rectOutline, rectPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {ALARM, DARK, RED, STEEL, WHITE, ZINC, choice, counter, fitting, flag, led, number, own, port, portsIn, service, signInFront, slot, stretched} from '../kit/services.ts';
import type {ItemSize, ItemType, Params, TechPort} from '../types.ts';
import type {V3} from '../../geom/mesh.ts';

const GREY = plastic('#c9cccb'), LIGHT = plastic('#eceae4');
const CABLE = plain('rubber', '#1d1e20');
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
/** A plate that looks to the front, its lower edge at `y`. */
const face = (m: Model, s: ReturnType<Model['slot']>, x: number, y: number, w: number, h: number, back: number, front: number, corner = 0.004, r = 0.001): void =>
    void s.extrude([x, y + h / 2, (back + front) / 2], rectOutline(w, h, corner, 4), front - back, {axis: 'z', r});
/** The flash of a warning sign, about its middle, one unit high. */
const BOLT: P2[] = [[0.1, 0.5], [-0.22, -0.06], [0, -0.04], [-0.1, -0.5], [0.24, 0.1], [0.02, 0.08]];
const bolt = (x: number, y: number, h: number): string => polyPath(BOLT.map(([a, b]): P2 => [x + a * h, y - b * h]));

const HEAD: ItemSize = {w: 0.22, d: 0.13, h: 0.36};
function serviceHead(m: Model): void {
    const back = -HEAD.d / 2;
    // the cable from the street comes up through the big gland, the one to the cabinet leaves above
    m.slot('cable').cylinder([0, 0, -0.01], 0.021, 0.08, {seg: 16, edge: 0});
    own(m, 'dark', DARK).lathe([0, 0.024, -0.01], [[0, 0], [0.026, 0], [0.036, 0.022], [0.036, 0.046], [0, 0.046]], {seg: 20});
    m.slot('case').box([0, 0.062, (back + 0.03) / 2], [0.21, 0.255, 0.03 - back], {r: 0.006});
    m.slot('lid').box([0, 0.112, 0.042], [0.22, 0.204, 0.046], {r: 0.012}).box([0, 0.066, 0.036], [0.186, 0.05, 0.03], {r: 0.006});
    own(m, 'dark', DARK).box([0, 0.107, 0.03], [0.206, 0.006, 0.03], {r: 0});
    for (const x of [-0.09, 0.09]) for (const y of [0.134, 0.294]) {
        own(m, 'screw', plastic('#8c9193')).cylinder([x, y, 0.063], 0.0085, 0.002, {tilt: -90, edge: 0.0006, seg: 14});
        own(m, 'dark', DARK).box([x, y - 0.0008, 0.065], [0.011, 0.0016, 0.0004], {r: 0, turn: 0});
    }
    // sealed by the network operator
    own(m, 'seal', plain('plastic', '#b23a2c')).cylinder([0.09, 0.274, 0.0635], 0.005, 0.0015, {tilt: -90, edge: 0, seg: 12});
    const tri: P2[] = [[-0.043, -0.032], [0.043, -0.032], [0, 0.043]], grow = (k: number): P2[] => tri.map(([a, b]) => [a * k, (b + 0.002) * k]);
    own(m, 'dark', DARK).extrude([0, 0.214, 0.0653], grow(1), 0.0008, {axis: 'z'});
    own(m, 'sign', plain('plastic', '#f2c200')).extrude([0, 0.214, 0.0658], grow(0.84), 0.0008, {axis: 'z'});
    own(m, 'dark', DARK).extrude([0, 0.209, 0.0663], BOLT.map(([a, b]): P2 => [a * 0.044, b * 0.044]), 0.0008, {axis: 'z'});
    own(m, 'dark', DARK).lathe([0, 0.314, -0.01], [[0, 0], [0.026, 0], [0.026, 0.014], [0.018, 0.026], [0, 0.026]], {seg: 18});
    m.slot('cable').cylinder([0, 0.33, -0.01], 0.0125, 0.03, {seg: 12, edge: 0});
}

const METER: ItemSize = {w: 0.18, d: 0.13, h: 0.32};
/** The bars of a printed code, all over a width. */
function bars(m: Model, x: number, y: number, w: number, h: number, z: number): void {
    for (const i of range(13)) own(m, 'dark', DARK).box([x - w / 2 + (i + 0.5) * w / 13, y, z], [w / 13 * (i % 3 ? 0.35 : 0.7), h, 0.0004], {r: 0});
}
function meter(m: Model, p: Params): void {
    const back = -METER.d / 2, front = METER.d / 2, paper = plain('plastic', '#f7f6f1');
    // below the terminals under their cover, above the works
    m.slot('cover').box([0, 0.012, (back + front - 0.012) / 2], [0.172, 0.07, METER.d - 0.012], {r: 0.006});
    for (const x of [-0.05, 0.05]) own(m, 'cable', CABLE).cylinder([x, 0, -0.01], 0.0085, 0.02, {seg: 12, edge: 0}).cylinder([x, 0.0055, -0.01], 0.013, 0.008, {seg: 6});
    for (const x of [-0.068, 0.068]) own(m, 'screw', STEEL).cylinder([x, 0.041, front - 0.0125], 0.0055, 0.002, {tilt: -90, edge: 0.0005, seg: 12});
    if (p['kind'] === 'disc') {
        m.slot('case').box([0, 0.08, (back + 0.004) / 2], [0.18, 0.24, 0.004 - back], {r: 0.008});
        // the hood: a frame with a large window
        const hole = rectOutline(0.14, 0.15, 0.012, 4).map(([a, b]): P2 => [a, b + 0.018]);
        m.slot('case').extrude([0, 0.2, (front - 0.002) / 2], rectOutline(0.18, 0.24, 0.022, 5), front + 0.002, {axis: 'z', r: 0.006, seg: 2, holes: [hole]});
        const name = own(m, 'paper', paper);
        name.box([0, 0.2, 0.004], [0.142, 0.094, 0.034], {r: 0}).box([0, 0.142, 0.004], [0.142, 0.038, 0.034], {r: 0});
        own(m, 'dark', DARK).box([0, 0.178, 0.004], [0.142, 0.024, 0.006], {r: 0});
        counter(m, [0, 0.264, 0.0386], 0.1, 0.02, 7, 1);
        for (const [y, w] of [[0.232, 0.07], [0.222, 0.09], [0.157, 0.05]] as const) own(m, 'dark', DARK).box([0, y, 0.0382], [w, 0.0022, 0.0004], {r: 0});
        // the disc in its slot, with the mark one counts
        own(m, 'disc', metal('aluminium'), {work: {part: 'disc'}}).cylinder([0, 0.1885, 0.004], 0.0525, 0.0022, {edge: 0, seg: 40});
        own(m, 'mark', plain('plastic', RED), {work: {part: 'disc'}}).box([0, 0.1883, 0.0555], [0.012, 0.0026, 0.0024], {r: 0});
        m.slot('glass', {glass: true}).box([0, 0.142, front - 0.008], [0.142, 0.152, 0.002], {r: 0});
        led(m, false).cylinder([0.055, 0.15, 0.0382], 0.0025, 0.001, {tilt: -90, edge: 0, seg: 10});
        if (p['reader'] === true) {
            // a clip over the window: it sees the mark pass
            m.slot('reader').box([0, 0.166, front - 0.007], [0.062, 0.034, 0.007], {r: 0.003});
            led(m, true).box([0.02, 0.181, front - 0.0002], [0.008, 0.003, 0.0006], {r: 0});
            m.slot('reader').tube([[-0.031, 0.183, front - 0.0045], [-0.079, 0.183, front - 0.0045], [-0.083, 0.175, front - 0.0045], [-0.083, 0.02, front - 0.0045]], 0.002, {sides: 5});
        }
        return;
    }
    m.slot('case').box([0, 0.08, 0], [0.18, 0.24, METER.d], {r: 0.01});
    face(m, own(m, 'dark', DARK), 0, 0.214, 0.146, 0.074, front - 0.004, front + 0.0006, 0.006);
    face(m, m.slot('screen'), 0, 0.224, 0.13, 0.052, front, front + 0.0012, 0.002, 0);
    // bars of a display that says nothing readable
    for (const i of range(7)) own(m, 'digit', plain('plastic', '#5b6a5e')).box([-0.042 + i * 0.014, 0.238, front + 0.001], [0.0085, 0.0025, 0.0005], {r: 0}).box([-0.042 + i * 0.014, 0.249, front + 0.001], [0.0085, 0.0025, 0.0005], {r: 0});
    face(m, own(m, 'paper', paper), -0.03, 0.108, 0.088, 0.09, front - 0.002, front + 0.0005, 0.003, 0);
    bars(m, -0.03, 0.114, 0.074, 0.018, front + 0.0004);
    for (const [y, w] of [[0.184, 0.06], [0.174, 0.074], [0.164, 0.05], [0.147, 0.066]] as const) own(m, 'dark', DARK).box([-0.067 + w / 2, y, front + 0.0004], [w, 0.0022, 0.0004], {r: 0});
    // the optical port, the light that blinks with the energy, the button
    const [px, py] = [0.052, 0.166];
    own(m, 'steel', STEEL).extrude([px, py, front + 0.0004], ellipseOutline(0.0165, 0.0165, 28), 0.0016, {axis: 'z', holes: [ellipseOutline(0.012, 0.012, 28)]});
    for (const x of [-0.0045, 0.0045]) own(m, 'dark', DARK).cylinder([px + x, py, front - 0.0002], 0.003, 0.001, {tilt: -90, edge: 0, seg: 12});
    led(m, true, ALARM).cylinder([px, 0.198, front - 0.0004], 0.003, 0.0014, {tilt: -90, edge: 0, seg: 10});
    own(m, 'button', plastic('#3a6ea5')).cylinder([px, 0.122, front - 0.001], 0.0085, 0.003, {tilt: -90, edge: 0.0008, seg: 18});
    if (p['reader'] === true) {
        m.slot('reader').cylinder([px, py, front - 0.002], 0.0165, 0.013, {tilt: -90, edge: 0.0025, seg: 28});
        m.slot('reader').tube([[px, py - 0.015, front + 0.005], [px, py - 0.06, front + 0.005], [px + 0.004, py - 0.085, front + 0.002], [px + 0.004, 0.004, front + 0.002]], 0.0025, {sides: 5});
        led(m, true, '#4aa3ff').cylinder([px, py + 0.006, front + 0.0106], 0.0025, 0.0008, {tilt: -90, edge: 0, seg: 10});
    }
}

/** height without the rows, and what each row adds */
const FRAME_H = 0.2, ROW = 0.13, TE = 0.0175;
const rowsOf = (p: Params): number => Math.max(1, Math.min(4, Math.round(Number(p['rows']))));
function board({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), rows = rowsOf(p), z0 = -d / 2, zd = d / 2 - 0.018, c = m.slot('case'), rim = 0.014;
    c.box([0, 0, z0 + 0.003], [w, h, 0.006], {r: 0});
    for (const s of [-1, 1]) c.box([s * (w / 2 - rim / 2), 0, (z0 + zd) / 2], [rim, h, zd - z0], {r: 0.003}).box([0, s < 0 ? 0 : h - rim, (z0 + zd) / 2], [w - 0.02, rim, zd - z0], {r: 0.003});
    const pitch = (h - FRAME_H) / rows, y0 = FRAME_H / 2, bh = Math.min(0.085, pitch * 0.66), n = Math.max(6, Math.floor((w - 0.09) / TE)), te = Math.min(TE, (w - 0.07) / n), zi = zd - 0.022;
    // the cover plate with what looks out of it
    m.slot('plate').box([0, rim, zi - 0.003], [w - 2 * rim, h - 2 * rim, 0.006], {r: 0});
    for (const r of range(rows)) {
        const y = y0 + (rows - 1 - r + 0.5) * pitch, x0 = -n * te / 2;
        own(m, 'dark', DARK).box([0, y - bh * 0.32, zi], [n * te + 0.006, bh * 0.64, 0.001], {r: 0});
        // first a residual-current switch, then the breakers; the last places are free
        const free = r === rows - 1 && rows > 1 ? 3 : r === 0 && rows === 1 ? 1 : 0;
        const wide = (k: number, count: number, id: string, finish = LIGHT) => own(m, id, finish).box([x0 + (k + count / 2) * te, y - bh * 0.27, zi + 0.0045], [count * te - 0.0008, bh * 0.54, 0.007], {r: 0});
        wide(0, 4, 'breaker');
        own(m, 'toggle', plastic('#2b4c7e')).box([x0 + 1.3 * te, y - bh * 0.02, zi + 0.0115], [te * 1.9, bh * 0.2, 0.009], {r: 0.001, seg: 1});
        own(m, 'test', plain('plastic', '#e3a21a')).box([x0 + 3.2 * te, y, zi + 0.009], [te * 0.55, te * 0.55, 0.003], {r: 0});
        for (let k = 4; k < n - free; k++) {
            wide(k, 1, 'breaker');
            own(m, 'toggle-dark', DARK).box([x0 + (k + 0.5) * te, y + bh * 0.02, zi + 0.0115], [te * 0.76, bh * 0.2, 0.009], {r: 0});
        }
        if (free) wide(n - free, free, 'blank', plastic('#dedcd5'));
        own(m, 'paper', plain('plastic', '#fbfaf6')).box([0, y - bh * 0.32 - 0.017, zi + 0.0005], [n * te, 0.011, 0.001], {r: 0});
    }
    // the door, hinged on the left, clear in its middle
    const pivot: V3 = [-w / 2 + 0.002, 0, zd], flags = {motion: {type: 'hinge' as const, turn: -1.9}, pivot, state: p['open'] === true ? 1 : 0}, edge = 0.03;
    m.slot('door', flags).extrude([0, h / 2, (zd + d / 2) / 2 + 0.0005], rectOutline(w - 0.004, h - 0.004, 0.006, 3), 0.017, {axis: 'z', r: 0.003, seg: 2, holes: [rectOutline(w - 2 * edge, h - 2 * edge, 0.006, 3)]});
    m.slot('pane', {...flags, glass: true}).box([0, edge - 0.003, d / 2 - 0.009], [w - 2 * edge + 0.006, h - 2 * edge + 0.006, 0.003], {r: 0});
    m.slot('door', flags).box([w / 2 - edge / 2, h / 2 - 0.022, d / 2 - 0.002], [0.011, 0.044, 0.006], {r: 0.002});
    return m;
}
/** Six ways out for each row, in the top where the cables go up; those of the upper row next to the wall. */
const boardPorts = ({w, d, h}: ItemSize, p: Params): TechPort[] => {
    const rows = rowsOf(p);
    return [port('in', 'power', [-w * 0.36, 0, 0], 'Zuleitung', 'Feed'), ...range(rows * 6).map(i =>
        port(`out${i + 1}`, 'power', [((i % 6) + 0.5) / 6 * (w - 0.05) - (w - 0.05) / 2, h, -d / 2 + (Math.floor(i / 6) + 0.5) / rows * (d - 0.02)], `Abgang ${i + 1}`, `Outlet ${i + 1}`))];
};

const ACTUATOR: ItemSize = {w: 0.072, d: 0.06, h: 0.09};
/** each channel switches by itself */
const CHANNELS = range(4).map(i => `on${i + 1}`);
const channelsOf = (p: Params): number => Math.max(1, Math.min(4, Math.round(Number(p['channels']))));
function actuator(m: Model, p: Params): void {
    const {w, d} = ACTUATOR, n = channelsOf(p);
    onRail(m, w, d, 8);
    m.slot('front').box([0, 0.0575, 0.0302], [w - 0.004, 0.0055, 0.0008], {r: 0});
    for (const i of range(n)) {
        const x = (i - (n - 1) / 2) * w / Math.max(n, 2.6);
        own(m, 'button', plastic('#8f9698')).box([x, 0.0285, 0.0302], [0.0115, 0.0115, 0.0022], {r: 0.001, seg: 1});
        led(m, p[CHANNELS[i]!] === true).box([x, 0.046, 0.0302], [0.007, 0.0045, 0.0012], {r: 0});
    }
}

const MICRO: ItemSize = {w: 0.25, d: 0.04, h: 0.2};
/** two modules and the house, side by side under it */
const LEADS: [id: string, x: number][] = [['pv1', -0.075], ['pv2', -0.03], ['house', 0.07]];
function microInverter(m: Model): void {
    const back = -MICRO.d / 2, front = MICRO.d / 2, y0 = 0.052, h = MICRO.h - y0, c = m.slot('case');
    // a flat cast box with ears to screw it to a rail, ribs for the heat and a plain field for the label
    face(m, c, 0, y0, 0.206, h, back + 0.004, front - 0.009, 0.014, 0.004);
    for (const s of [-1, 1]) for (const y of [y0 + 0.03, y0 + h - 0.03]) {
        c.extrude([s * 0.108, y, back + 0.002], rectOutline(0.034, 0.03, 0.007, 3), 0.004, {axis: 'z', r: 0.001, seg: 1});
        own(m, 'screw', STEEL).cylinder([s * 0.114, y, back + 0.004], 0.0055, 0.0035, {tilt: -90, edge: 0.0006, seg: 6});
    }
    for (const i of range(13)) {
        const x = (i - 6) * 0.0148, low = Math.abs(i - 6) < 4 ? y0 + 0.074 : y0 + 0.012;
        c.box([x, low, front - 0.0055], [0.0038, y0 + h - 0.012 - low, 0.011], {r: 0});
    }
    const paper = own(m, 'paper', plain('plastic', '#dfe1df'));
    paper.box([0, y0 + 0.014, front - 0.0088], [0.094, 0.05, 0.0008], {r: 0});
    for (const [y, w] of [[0.052, 0.05], [0.042, 0.074], [0.034, 0.062]] as const) own(m, 'dark', DARK).box([-0.039 + w / 2, y0 + y, front - 0.0083], [w, 0.0024, 0.0003], {r: 0});
    bars(m, 0.018, y0 + 0.018, 0.046, 0.01, front - 0.0083);
    led(m, true).cylinder([-0.066, y0 + 0.022, front - 0.0092], 0.0036, 0.0016, {tilt: -90, edge: 0, seg: 12});
    for (const [id, x] of LEADS) {
        const ac = id === 'house';
        m.slot('cable').cylinder([x, y0 - 0.012, -0.002], ac ? 0.0125 : 0.0095, 0.016, {seg: 12, edge: 0.001});
        m.slot('cable').cylinder([x, 0.02, -0.002], ac ? 0.006 : 0.0038, 0.03, {seg: 10, edge: 0});
        // the plugs: slim ones to the modules, a thick one to the house
        if (ac) own(m, 'plug', plastic('#3a3d40', 'matt')).cylinder([x, 0, -0.002], 0.0135, 0.026, {seg: 14, edge: 0.0015}).cylinder([x, 0.008, -0.002], 0.0155, 0.01, {seg: 10, edge: 0});
        else own(m, 'plug', plastic('#3a3d40', 'matt')).cylinder([x, 0, -0.002], 0.0062, 0.028, {seg: 12, edge: 0.0008}).cylinder([x, 0.004, -0.002], 0.0085, 0.009, {seg: 12, edge: 0.0008});
    }
}

/** the step where the terminals of everything on a rail are */
const LOW = 0.011;
/** The stepped case of all that is clipped on a rail, `w` wide, its terminals above and below. */
function onRail(m: Model, w: number, d: number, clamps: number): void {
    const back = -d / 2;
    m.slot('case').extrude([0, 0, 0], [[back + 0.004, 0], [LOW, 0], [LOW, 0.0225], [0.03, 0.0245], [0.03, 0.0655], [LOW, 0.0675], [LOW, 0.09], [back + 0.004, 0.09]], w, {axis: 'x', r: Math.min(0.001, w * 0.05), seg: 1});
    own(m, 'rail', ZINC).box([0, 0.0275, back + 0.0035], [w - 0.002, 0.035, 0.007], {r: 0});
    for (const i of range(clamps)) for (const y of [0.0115, 0.0785]) {
        const x = -w / 2 + (i + 0.5) * w / clamps;
        own(m, 'dark', DARK).cylinder([x, y, LOW - 0.0002], 0.0031, 0.0006, {tilt: -90, edge: 0, seg: 10});
        own(m, 'steel', STEEL).box([x, y - 0.0005, LOW + 0.0003], [0.0046, 0.001, 0.0003], {r: 0});
    }
}

const MANAGER: ItemSize = {w: 0.09, d: 0.06, h: 0.09};
function energyManager(m: Model): void {
    const {w, d} = MANAGER, z = 0.03;
    onRail(m, w, d, 9);
    // a display with a day's curve: what is made above, what is used below it
    face(m, own(m, 'dark', DARK), -0.0075, 0.0272, 0.066, 0.0362, z - 0.001, z + 0.0002, 0.002, 0);
    m.slot('screen', {glow: true}).box([-0.0075, 0.0292, z], [0.061, 0.0322, 0.0006], {r: 0});
    for (const i of range(11)) {
        const x = -0.0345 + i * 0.0054, sun = Math.max(0.0012, 0.0145 * Math.sin(Math.PI * (i - 0.6) / 9.6)), use = 0.003 + 0.0045 * Math.abs(Math.sin(i * 1.9));
        own(m, 'sun', plain('plastic', '#f2b632'), {glow: true}).box([x, 0.0425, z + 0.0006], [0.0036, sun, 0.0002], {r: 0});
        own(m, 'use', plain('plastic', '#52b6e8'), {glow: true}).box([x, 0.0418 - use, z + 0.0006], [0.0036, use, 0.0002], {r: 0});
    }
    for (const i of range(3)) led(m, true).cylinder([0.0355, 0.0585 - i * 0.0085, z - 0.0002], 0.0017, 0.0008, {tilt: -90, edge: 0, seg: 10});
    own(m, 'button', plastic('#8f9698')).cylinder([0.0355, 0.033, z - 0.0002], 0.0033, 0.0012, {tilt: -90, edge: 0.0004, seg: 14});
    // the network socket on the lower step
    own(m, 'steel', STEEL).box([0.031, 0.0015, LOW + 0.0055], [0.0165, 0.0145, 0.011], {r: 0});
    own(m, 'dark', DARK).box([0.031, 0.0038, LOW + 0.0109], [0.012, 0.0085, 0.0004], {r: 0}).box([0.031, 0.012, LOW + 0.0109], [0.0055, 0.002, 0.0004], {r: 0});
}

const TEN = 0.018, SUB: Omit<ItemSize, 'w'> = {d: 0.06, h: 0.09};
const tens = (p: Params): number => Math.max(1, Math.min(4, Math.round(Number(p['modules']))));
function subMeter(m: Model, n: number): void {
    const w = n * TEN, z = 0.03, sw = Math.min(w - 0.005, 0.05);
    onRail(m, w, SUB.d, n * 2);
    m.slot('front').box([0, 0.0605, z], [w - 0.0012, 0.0035, 0.0006], {r: 0});
    // the display, the light that blinks with the energy, a button
    face(m, own(m, 'dark', DARK), 0, 0.0425, sw + 0.002, 0.0155, z - 0.001, z + 0.0002, 0.001, 0);
    m.slot('screen').box([0, 0.0437, z], [sw, 0.013, 0.0005], {r: 0});
    const digits = n === 1 ? 4 : 6, step = (sw - 0.003) / digits;
    for (const i of range(digits)) for (const y of [0.0462, 0.0502, 0.0542]) own(m, 'digit', plain('plastic', '#4c5a50')).box([-sw / 2 + 0.0015 + (i + 0.5) * step, y - 0.0003, z + 0.0005], [step * 0.56, 0.0009, 0.0002], {r: 0});
    led(m, true, ALARM).cylinder([-w / 2 + 0.005, 0.0335, z - 0.0002], 0.0016, 0.0008, {tilt: -90, edge: 0, seg: 10});
    own(m, 'button', plastic('#8f9698')).cylinder([w / 2 - 0.0055, 0.0335, z - 0.0002], 0.0026, 0.0012, {tilt: -90, edge: 0.0004, seg: 12});
    if (n > 1) bars(m, 0, 0.0315, Math.min(0.014, w * 0.36), 0.0045, z + 0.0001);
}

const JUNCTION: ItemSize = {w: 0.085, d: 0.04, h: 0.085};
function junctionBox(m: Model): void {
    const back = -JUNCTION.d / 2, mid = JUNCTION.h / 2, c = m.slot('case');
    face(m, c, 0, 0.005, 0.075, 0.075, back, 0.012, 0.009, 0.0015);
    // soft entries on all four sides, stepped so that they fit any cable
    for (const turn of [0, 90, 180, 270]) m.group({at: [0, mid, -0.003], roll: turn}, () => void m.slot('entry').lathe([0, 0.0365, 0], [[0, 0], [0.0115, 0], [0.0115, 0.0025], [0.0088, 0.0028], [0.0084, 0.0045], [0.0062, 0.0047], [0.0058, 0.006], [0, 0.006]], {seg: 20}));
    // the lid, closed with a quarter turn at each corner
    face(m, m.slot('lid'), 0, 0.0035, 0.078, 0.078, 0.0125, 0.02, 0.011, 0.002);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
        const at = [x * 0.0305, mid + y * 0.0305] as const;
        own(m, 'screw', plastic('#8c9193')).cylinder([...at, 0.0192], 0.0045, 0.0012, {tilt: -90, edge: 0.0004, seg: 14});
        own(m, 'dark', DARK).box([at[0], at[1] - 0.0005, 0.0204], [0.0062, 0.001, 0.0003], {r: 0});
    }
    own(m, 'mark', plain('plastic', '#8c9193')).extrude([0, mid, 0.0202], BOLT.map(([a, b]): P2 => [a * 0.026, b * 0.026]), 0.0006, {axis: 'z'});
}

const CHANGE: ItemSize = {w: 0.2, d: 0.12, h: 0.3};
function changeover(m: Model, p: Params): void {
    const back = -CHANGE.d / 2, backup = p['backup'] === true, z = 0.026, py = 0.165;
    face(m, m.slot('case'), 0, 0.02, 0.2, 0.26, back, 0.008, 0.01, 0.003);
    face(m, m.slot('lid'), 0, 0.022, 0.196, 0.256, 0.0095, z, 0.014, 0.005);
    for (const x of [-0.084, 0.084]) for (const y of [0.038, 0.262]) own(m, 'screw', plastic('#8c9193')).cylinder([x, y, z - 0.0005], 0.0065, 0.002, {tilt: -90, edge: 0.0006, seg: 14});
    // in from below: the grid on the left, the other source on the right; to the house above
    for (const [x, y, up] of [[-0.055, 0, false], [0.055, 0, false], [0, 0.28, true]] as const) {
        own(m, 'gland', DARK).cylinder([x, y + (up ? 0 : 0.008), -0.022], 0.0175, 0.014, {seg: 6, edge: 0.001});
        m.slot('cable').cylinder([x, y, -0.022], 0.0095, 0.02, {seg: 12, edge: 0});
    }
    // the plate behind the handle, with the marks of the positions: one stroke, none, two
    m.slot('plate').extrude([0, py, z + 0.0008], rectOutline(0.136, 0.136, 0.012, 4), 0.002, {axis: 'z', r: 0.0006, seg: 1});
    const ink = own(m, 'dark', DARK), mark = (way: number, strokes: number) => {
        const a = way * Math.PI / 180, x = Math.cos(a) * 0.056, y = py + Math.sin(a) * 0.056;
        if (!strokes) ink.extrude([x, y, z + 0.002], ellipseOutline(0.0055, 0.0075, 18), 0.0008, {axis: 'z', holes: [ellipseOutline(0.0033, 0.0052, 18)]});
        for (const i of range(strokes)) ink.box([x + (i - (strokes - 1) / 2) * 0.0065, y - 0.0075, z + 0.002], [0.0026, 0.015, 0.0008], {r: 0});
    };
    mark(135, 1);
    mark(90, 0);
    mark(45, 2);
    const pivot: V3 = [0, py, z + 0.002], flags = {motion: {type: 'tilt' as const, axis: [0, 0, 1] as V3, turn: -Math.PI / 2}, pivot, state: backup ? 1 : 0};
    own(m, 'knob', DARK).cylinder(pivot, 0.036, 0.007, {tilt: -90, edge: 0.0015, seg: 28});
    m.slot('handle', flags).cylinder([0, py, z + 0.008], 0.028, 0.008, {tilt: -90, edge: 0.0015, seg: 24});
    // the grip points to where it stands: up to the left for the grid
    const a = Math.PI * 0.75, turned = (o: P2[]): P2[] => o.map(([q, r]) => [q * Math.cos(a) - r * Math.sin(a), q * Math.sin(a) + r * Math.cos(a)]);
    m.slot('handle', flags).extrude([0, py, (z + 0.014 + 0.06) / 2], turned(rectOutline(0.084, 0.021, 0.0095, 5)), 0.06 - z - 0.014, {axis: 'z', r: 0.003, seg: 2});
    own(m, 'tip', plain('plastic', '#f4f3ee'), flags).extrude([0, py, 0.0602], turned(rectOutline(0.024, 0.004, 0.0015, 2).map(([q, r]): P2 => [q + 0.026, r])), 0.0006, {axis: 'z'});
    // which one carries the house
    led(m, !backup).cylinder([-0.03, 0.062, z - 0.0005], 0.006, 0.003, {tilt: -90, edge: 0.001, seg: 16});
    led(m, backup, '#f2a52c').cylinder([0.03, 0.062, z - 0.0005], 0.006, 0.003, {tilt: -90, edge: 0.001, seg: 16});
}

export const techPower: ItemType[] = [
    service({
        id: 'service-head', name: {de: 'Hausanschlusskasten', en: 'Service head'}, keywords: ['hausanschluss', 'hak', 'stromanschluss', 'netzanschluss', 'panzersicherung', 'mains connection', 'service fuse', 'cutout'], elevation: 1,
        ...fitting(HEAD, serviceHead, {to: 2}), slots: [slot('case', 'Gehäuse', 'Case', GREY), slot('lid', 'Deckel', 'Lid', plastic('#b9bdbc')), slot('cable', 'Kabel', 'Cable', CABLE)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(bolt(0, 0, d * 0.72)).paths,
        tech: {role: 'source', media: ['power'], equipment: 'service-head', sign: signInFront, ports: portsIn(HEAD, () => [port('out', 'power', [0, HEAD.h, -0.01], 'Ausgang zum Zähler', 'Outlet to the meter')])},
    }),
    service({
        id: 'electricity-meter', name: {de: 'Stromzähler', en: 'Electricity meter'}, keywords: ['zähler', 'smart meter', 'smartmeter', 'drehstromzähler', 'ferraris', 'stromverbrauch', 'energy meter', 'power meter', 'consumption'], elevation: 1.2,
        ...fitting(METER, meter), params: [choice('kind', 'Bauart', 'Type', [['digital', 'Digital', 'Digital'], ['disc', 'Mit Drehscheibe', 'With a disc']]), flag('reader', 'Lesekopf', 'Reading head', false)],
        wears: (p): Record<string, ReturnType<typeof plastic>> => (p['kind'] === 'disc' ? {case: plastic('#25272a', 'high'), cover: plastic('#1e2022', 'high')} : {}),
        slots: [slot('case', 'Gehäuse', 'Case', LIGHT), slot('cover', 'Klemmendeckel', 'Terminal cover', GREY), slot('screen', 'Anzeige', 'Display', plain('plastic', '#a9b8a6')), slot('glass', 'Glas', 'Glass', plain('glass')), slot('reader', 'Lesekopf', 'Reading head', DARK)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(ellipsePath(0, 0, d * 0.32), bolt(0, 0, d * 0.42)).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'electricity-meter', sign: signInFront, ports: portsIn(METER, () => [port('in', 'power', [-0.05, 0, -0.01], 'Vom Netz', 'From the grid'), port('out', 'power', [0.05, 0, -0.01], 'Zum Haus', 'To the house')])},
    }),
    service({
        id: 'distribution-board', name: {de: 'Unterverteilung', en: 'Distribution board'}, keywords: ['sicherungskasten', 'sicherungen', 'verteiler', 'kleinverteiler', 'fi-schalter', 'leitungsschutzschalter', 'fuse box', 'consumer unit', 'breaker panel'], elevation: 1.4,
        size: {w: 0.31, d: 0.11, h: FRAME_H + 2 * ROW}, min: {w: 0.2, d: 0.08, h: 0.33}, max: {w: 0.6, d: 0.2, h: 1},
        sizes: [1, 2, 3, 4].map(n => ({label: {de: n === 1 ? 'Eine Reihe' : `${n} Reihen`, en: n === 1 ? 'One row' : `${n} rows`}, size: {w: 0.31, d: 0.11, h: Math.round((FRAME_H + n * ROW) * 1e4) / 1e4}, params: {rows: n}})),
        params: [number('rows', 'Reihen', 'Rows', 2, 1, 4), flag('open', 'Tür offen', 'Door open', false)],
        resized: (s, from, to) => ({...s, h: Math.round((s.h + (rowsOf(to) - rowsOf(from)) * ROW) * 1e4) / 1e4}),
        slots: [slot('case', 'Gehäuse', 'Case', WHITE), slot('door', 'Türrahmen', 'Door frame', WHITE), slot('pane', 'Türscheibe', 'Door pane', plain('glass', '#8f9aa3')), slot('plate', 'Abdeckung', 'Cover', LIGHT)],
        build: (s, p) => board(s, p).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).soft(polyPath([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2]])).line(linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'distribution-board', sign: signInFront, ports: boardPorts},
    }),
    service({
        id: 'switch-actuator', name: {de: 'Schaltaktor', en: 'Switching actuator'}, keywords: ['aktor', 'relais', 'hutschiene', 'reiheneinbaugerät', 'knx', 'schalter', 'relay', 'din rail', 'smart home'], elevation: 1.4,
        ...fitting(ACTUATOR, actuator, {to: 3}), params: [number('channels', 'Kanäle', 'Channels', 4, 1, 4), ...CHANNELS.map((id, i) => flag(id, `Kanal ${i + 1} ein`, `Channel ${i + 1} on`, true))], silent: p => CHANNELS.slice(channelsOf(p)),
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#dcdedb')), slot('front', 'Streifen', 'Stripe', plastic('#e07b2c'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w * 0.36, 0], [-w * 0.14, 0], [w * 0.16, -d * 0.26]), linePath([w * 0.14, 0], [w * 0.36, 0])).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'switch-actuator', sign: signInFront, ports: portsIn(ACTUATOR, p => [
            port('in', 'power', [0, 0, 0], 'Zuleitung', 'Feed'), ...range(channelsOf(p)).map(i => ({...port(`out${i + 1}`, 'power', [(i - (channelsOf(p) - 1) / 2) * 0.018, ACTUATOR.h, 0], `Kanal ${i + 1}`, `Channel ${i + 1}`), gate: CHANNELS[i]!})),
        ])},
    }),
    service({
        id: 'micro-inverter', name: {de: 'Mikrowechselrichter', en: 'Micro-inverter'}, keywords: ['modulwechselrichter', 'balkonkraftwerk', 'wechselrichter', 'photovoltaik', 'pv', 'solar', 'balcony power plant', 'plug-in solar'], elevation: 1.2,
        ...fitting(MICRO, microInverter), slots: [slot('case', 'Gehäuse', 'Case', painted('#4a4f54')), slot('cable', 'Kabel', 'Cables', CABLE)],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2], [w / 2, -d / 2])).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'inverter', sign: signInFront, ports: portsIn(MICRO, () => LEADS.map(([id, x]) => port(id, 'power', [x, 0, -0.002], ...({pv1: ['Modul 1', 'Module 1'], pv2: ['Modul 2', 'Module 2'], house: ['Hausnetz', 'House supply']} as Record<string, [string, string]>)[id]!)))},
    }),
    service({
        id: 'energy-manager', name: {de: 'Energiemanager', en: 'Energy manager'}, keywords: ['energiemanagement', 'hems', 'überschussladen', 'lastmanagement', 'messgerät', 'hutschiene', 'energy management', 'load management', 'din rail'], elevation: 1.4,
        ...fitting(MANAGER, energyManager, {to: 3}), slots: [slot('case', 'Gehäuse', 'Case', plastic('#dcdedb')), slot('screen', 'Anzeige', 'Display', plain('screen', '#16232e'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w * 0.36, d * 0.24], [-w * 0.16, -d * 0.02], [w * 0.06, d * 0.1], [w * 0.36, -d * 0.28])).paths,
        tech: {role: 'sink', media: ['power', 'data'], equipment: 'energy-manager', sign: signInFront, ports: portsIn(MANAGER, () => [port('feed', 'power', [-0.02, 0, 0], 'Messung und Versorgung', 'Measuring and supply'), port('data', 'data', [0.031, 0.008, LOW + 0.011], 'Netzwerk', 'Network')])},
    }),
    service({
        id: 'sub-meter', name: {de: 'Zwischenzähler', en: 'Sub-meter'}, keywords: ['stromzähler', 'hutschienenzähler', 'energiezähler', 'zähler', 'wallbox', 'messen', 'hutschiene', 'energy meter', 'power meter', 'din rail'], elevation: 1.4,
        size: {w: 2 * TEN, ...SUB}, min: {w: TEN, d: 0.042, h: 0.063}, max: {w: 0.216, d: 0.18, h: 0.27},
        sizes: [1, 2, 4].map(n => ({label: {de: n === 1 ? '1 Teilung' : `${n} Teilungen`, en: n === 1 ? '1 module' : `${n} modules`}, size: {w: n * TEN, ...SUB}, params: {modules: n}})),
        params: [number('modules', 'Teilungen', 'Modules', 2, 1, 4)], resized: (s, from, to) => ({...s, w: Math.round(s.w * tens(to) / tens(from) * 1e4) / 1e4}),
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#dcdedb')), slot('front', 'Streifen', 'Stripe', plastic('#3a6ea5')), slot('screen', 'Anzeige', 'Display', plain('plastic', '#b4c2af'))],
        build: (s, p) => { const m = new Model(), n = tens(p); subMeter(m, n); return stretched(m.parts(), {w: n * TEN, ...SUB}, s); },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(ellipsePath(0, 0, Math.min(w, d) * 0.32), bolt(0, 0, Math.min(w, d) * 0.42)).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'electricity-meter', sign: signInFront, ports: s => [port('in', 'power', [0, 0, 0], 'Zuleitung', 'Feed'), port('out', 'power', [0, s.h, 0], 'Zum Verbraucher', 'To the load')]},
    }),
    service({
        id: 'junction-box', name: {de: 'Abzweigdose', en: 'Junction box'}, keywords: ['verteilerdose', 'klemmdose', 'feuchtraumdose', 'aufputzdose', 'abzweigkasten', 'connection box'], elevation: 2.2,
        ...fitting(JUNCTION, junctionBox, {to: 2.5}), slots: [slot('case', 'Dose', 'Box', GREY), slot('lid', 'Deckel', 'Lid', GREY), slot('entry', 'Einführungen', 'Entries', plastic('#9a9ea0', 'matt'))],
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, 0], [w / 2, 0]), ellipsePath(0, 0, d * 0.16)).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'junction-box', ports: portsIn(JUNCTION, () => {
            const y = JUNCTION.h / 2, x = JUNCTION.w / 2;
            return [port('left', 'power', [-x, y, -0.003], 'Links', 'Left'), port('right', 'power', [x, y, -0.003], 'Rechts', 'Right'), port('up', 'power', [0, 2 * y, -0.003], 'Oben', 'Top'), port('down', 'power', [0, 0, -0.003], 'Unten', 'Bottom')];
        })},
    }),
    service({
        id: 'changeover-switch', name: {de: 'Netzumschalter', en: 'Changeover switch'}, keywords: ['umschalter', 'notstrom', 'ersatzstrom', 'netzumschaltung', 'netztrennung', 'notstromumschalter', 'aggregat', 'transfer switch', 'backup', 'generator'], elevation: 1.4,
        ...fitting(CHANGE, changeover), params: [flag('backup', 'Auf Ersatzstrom', 'On backup supply', false)],
        slots: [slot('case', 'Gehäuse', 'Case', GREY), slot('lid', 'Deckel', 'Lid', LIGHT), slot('plate', 'Schild', 'Plate', plastic('#e9b824')), slot('handle', 'Griff', 'Handle', plastic(RED)), slot('cable', 'Kabel', 'Cables', CABLE)],
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w * 0.28, d * 0.4], [-w * 0.28, d * 0.2]), linePath([w * 0.28, d * 0.4], [w * 0.28, d * 0.2]), linePath([0, -d * 0.4], [0, -d * 0.2], [(p['backup'] === true ? 1 : -1) * w * 0.28, d * 0.2])).paths,
        tech: {role: 'pass', media: ['power'], equipment: 'changeover-switch', sign: signInFront, ports: portsIn(CHANGE, () => [
            {...port('grid', 'power', [-0.055, 0, -0.022], 'Vom Netz', 'From the grid'), unless: 'backup'}, {...port('backup', 'power', [0.055, 0, -0.022], 'Vom Ersatzstrom', 'From the backup supply'), gate: 'backup'},
            port('house', 'power', [0, CHANGE.h, -0.022], 'Zum Haus', 'To the house'),
        ])},
    }),
];

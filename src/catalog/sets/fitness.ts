// What a room to train in is furnished with: machines for endurance, a bench and a rack with a barbell, small weights, and what hangs on wall and ceiling.
// Generic designs in the measures such things have; a barbell is 2.2 m long with sleeves of 50 mm, its large plates measure 45 cm.
// A machine looks to the front (+z): there are its console and its flywheel, and the person gets on from behind.
import {Model, Plan, ellipsePath, fabric, leather, linePath, metal, painted, plain, plastic, rectOutline, rectPath, roundPath, spline, wood} from '../kit/index.ts';
import type {P2, Shaper} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {ItemSize, ItemType, ParamSpec, Params, PlanPath, SlotSpec, Text} from '../types.ts';

const slot = (id: string, de: string, en: string, finish: SlotSpec['finish']): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, def = false): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: def});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, d, e]) => ({value, label: {de: d, en: e}}))});
const ROOM = flag('room', 'Platz zum Trainieren im Plan zeigen', 'Show the room to train on the plan');
/** a measure as people write it: 2,24 × 1,12 m */
const metres = (a: number, b: number): Text => {
    const en = `${a.toFixed(2)} × ${b.toFixed(2)} m`;
    return {de: en.replaceAll('.', ','), en};
};
const fact = (id: string, de: string, en: string, value: Text) => ({id, label: {de, en}, value});
const roomFact = (a: number, b: number) => fact('room', 'Platz zum Trainieren', 'Room to train', metres(a, b));
const mm = (v: number): number => Math.round(v * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const rad = Math.PI / 180;

const DARK = plastic('#17181a', 'matt'), SCREEN = plain('screen'), CHROME = metal('chrome');
const FRAME = slot('frame', 'Rahmen', 'Frame', painted('#4b4f55')), CASE = slot('case', 'Verkleidung', 'Housing', plastic('#767b82', 'satin')), GRIPS = slot('grips', 'Griffe', 'Grips', plain('rubber', '#1d1d1f'));
const PAD = slot('pad', 'Polster', 'Upholstery', leather('#1c1c1e')), STEEL = slot('steel', 'Stangen', 'Bars', CHROME), PLATES = slot('plates', 'Hantelscheiben', 'Weight plates', plain('rubber', '#202022'));

/** A round thing whose axis lies across (x), by its middle. */
const across = (sh: Shaper, c: V3, r: number, t: number, o: {seg?: number; edge?: number} = {}): Shaper => sh.cylinder([c[0] - t / 2, c[1], c[2]], r, t, {roll: 90, ...o});
/** how far a leaning panel reaches: up, and to the side it leans to */
const reach = (height: number, thick: number, lean: number): number => height * Math.cos(lean * rad) + thick / 2 * Math.sin(lean * rad);
/**
 * A console: a flat case with dark glass in its face. It looks at the person behind it (−z) and leans away from them; `top`: the middle of
 * where its highest edge is.
 */
function consoleOf(m: Model, top: V3, w: number, height: number, lean = 30): void {
    const T = 0.034;
    m.group({at: [top[0], top[1] - reach(height, T, lean), top[2] - height * Math.sin(lean * rad)], tilt: -lean}, () => {
        m.slot('case').box([0, 0, 0], [w, height, T], {r: 0.008});
        m.slot('screen', {finish: SCREEN}).box([0, height * 0.3, -T / 2 - 0.0015], [w * 0.74, height * 0.56, 0.003], {r: 0});
    });
}
/** A foot across the machine: a bar with rubber ends, on the floor. */
function foot(m: Model, z: number, w: number, deep = 0.07): void {
    m.slot('frame').box([0, 0.008, z], [w - 0.03, 0.04, deep - 0.012], {r: 0.008});
    for (const s of [-1, 1]) m.slot('dark', {finish: DARK}).box([s * (w / 2 - 0.02), 0, z], [0.04, 0.054, deep], {r: 0.012});
}

/* ---------- barbell ---------- */

/** a barbell for men: its length, its shaft, its sleeves, and a plate of 20 kg */
const BAR = 2.2, SHAFT = 0.014, SLEEVE = 0.025, SLEEVE_LEN = 0.415, PLATE = 0.225, PLATE_T = 0.052, BAR_KG = 20, PLATE_KG = 20;
/** across a plate from its bore outwards, through its thickness: a web between a hub and a thick rim */
const PLATE_SECTION: P2[] = [[0.0238, 0.01], [0.165, 0.01], [0.178, 0], [0.221, 0], [PLATE, 0.004], [PLATE, PLATE_T - 0.004], [0.221, PLATE_T], [0.178, PLATE_T], [0.165, PLATE_T - 0.01], [0.0238, PLATE_T - 0.01]];
/** A barbell along x with its middle at `at`; `plates` on either side, held by a collar. A shorter one keeps its sleeves as long as it can. */
function barbell(m: Model, at: V3, length: number, plates: number): void {
    const sleeve = Math.min(SLEEVE_LEN, length * 0.19), steel = m.slot('steel');
    across(steel, at, SHAFT, length - 2 * sleeve + 0.01, {seg: 10, edge: 0});
    for (const mirror of [false, true]) m.group({at, mirror}, () => {
        const x = length / 2 - sleeve;
        steel.cylinder([x - 0.031, 0, 0], 0.036, 0.03, {roll: 90, seg: 16, edge: 0.004}).cylinder([x, 0, 0], SLEEVE, sleeve, {roll: 90, seg: 14, edge: 0.002});
        const n = Math.min(plates, Math.floor((sleeve - 0.05) / (PLATE_T + 0.002)));
        for (let i = 0; i < n; i++) m.slot('plates').lathe([x + 0.002 + i * (PLATE_T + 0.002), 0, 0], PLATE_SECTION, {roll: 90, seg: 32, crease: 30});
        if (n) m.slot('dark', {finish: DARK}).cylinder([x + 0.004 + n * (PLATE_T + 0.002), 0, 0], 0.04, 0.034, {roll: 90, seg: 14, edge: 0.004});
    });
}
const platesOf = (p: Params): number => clamp(Math.round(Number(p.plates) || 0), 0, 4);
const loadFact = (p: Params) => {
    const kg = `${BAR_KG + 2 * platesOf(p) * PLATE_KG} kg`;
    return fact('load', 'Gewicht der Langhantel', 'Weight of the barbell', {de: kg, en: kg});
};
const PLATE_PARAM: ParamSpec = {id: 'plates', label: {de: 'Scheiben je Seite (20 kg)', en: 'Plates a side (20 kg)'}, type: 'number', default: 2, min: 0, max: 4, step: 1, unit: ''};
/** plates as the plan shows them: lines across the bar's ends */
function barbellPlan(s: Plan, z: number, length: number, plates: number): Plan {
    const sleeve = Math.min(SLEEVE_LEN, length * 0.19);
    s.line(rectPath(0, z, length, 2 * SHAFT));
    for (const k of [-1, 1]) for (let i = 0; i < plates; i++) s.body(rectPath(k * (length / 2 - sleeve + 0.028 + i * (PLATE_T + 0.002)), z, PLATE_T, 2 * PLATE, 0.008));
    return s;
}

/* ---------- rowing machine ---------- */

/** behind the rail's end for the back that leans out, and beside it for the elbows */
const ROW_BEHIND = 0.5, ROW_BESIDE = 0.25;
const laid = (s: ItemSize, p: Params): {L: number; H: number} => (p.upright === true ? {L: s.h, H: s.d} : {L: s.d, H: s.h});
function rowingMachine(size: ItemSize, p: Params): Model {
    const {w} = size, {L, H} = laid(size, p), m = new Model(), F = L / 2;
    const make = (): void => {
        const frame = m.slot('frame'), dark = m.slot('dark', {finish: DARK}), R = clamp(H * 0.3, 0.16, 0.3), zc = F - R - 0.02, yc = R + 0.03, railY = clamp(H * 0.31, 0.2, 0.3);
        foot(m, F - 0.035, w);
        for (const s of [-1, 1]) across(dark, [s * (w / 2 - 0.07), 0.036, F - 0.026], 0.024, 0.024, {seg: 12});
        // the flywheel runs in a closed disc; what one sets the resistance with sits on its side
        across(m.slot('case'), [0, yc, zc], R, 0.15, {seg: 40, edge: 0.03});
        across(dark, [0, yc, zc], R * 0.66, 0.16, {seg: 32, edge: 0.012});
        across(m.slot('case'), [0, yc, zc], R * 0.2, 0.172, {seg: 20, edge: 0.01});
        frame.box([0, 0.02, (zc - R / 2 + F - 0.03) / 2], [0.09, 0.05, F - 0.03 - zc + R / 2]);
        // the rail, and what carries its end
        const z1 = zc - R * 0.55, z0 = -F + 0.02, zf = zc - R - 0.09;
        m.slot('rail').box([0, railY - 0.05, (z1 + z0) / 2], [0.085, 0.05, z1 - z0], {r: 0.006});
        frame.bar([[0, yc * 0.5, zc - R * 0.3], [0, railY - 0.055, z1 - 0.06], [0, railY - 0.055, Math.max(zf - 0.2, z0 + 0.05)]], 0.06, 0.04);
        foot(m, -F + 0.03, Math.min(w, 0.36), 0.06);
        frame.box([0, 0.04, -F + 0.03], [0.05, railY - 0.085, 0.045]);
        // foot boards with heel cups and straps, and the handle in its rest before them
        for (const s of [-1, 1]) m.group({at: [s * 0.122, railY - 0.1, zf], tilt: -42}, () => {
            dark.box([0, 0, 0], [0.105, 0.31, 0.016], {r: 0.006}).box([0, 0, -0.034], [0.105, 0.03, 0.052], {r: 0.008});
            m.slot('grips').box([0, 0.19, -0.014], [0.115, 0.04, 0.02], {r: 0.006});
        });
        frame.box([0, railY - 0.1, zf - 0.02], [0.3, 0.03, 0.03]);
        const hy = railY + 0.26, hz = zf + 0.13, grip = Math.min(0.46, w - 0.04);
        across(m.slot('grips'), [0, hy, hz], 0.016, grip, {seg: 10, edge: 0.004});
        across(dark, [0, hy, hz], 0.021, 0.08, {seg: 10, edge: 0.004});
        for (const s of [-1, 1]) frame.tube([[s * 0.05, railY - 0.04, zf + 0.06], [s * 0.05, hy - 0.03, hz - 0.012], [s * 0.05, hy - 0.024, hz + 0.02]], 0.008);
        dark.bar([[0, hy, hz], [0, yc + R * 0.55, zc - R * 0.78]], 0.024, 0.004);
        // the console on its arm
        const cz = zc - R * 0.55, cy = Math.max(H, yc + R + 0.12);
        frame.tube(roundPath([[0, yc + R * 0.5, zc - R * 0.2], [0, cy - 0.12, cz + 0.11], [0, cy - 0.1, cz + 0.03]], 0.05), 0.016);
        consoleOf(m, [0, cy, cz + 0.055], 0.2, 0.13, 25);
        // the seat on its carriage, where one sits down
        const zs = Math.max(z0 + 0.2, zf - 0.5);
        dark.box([0, railY, zs], [0.15, 0.03, 0.2], {r: 0.006});
        for (const s of [-1, 1]) dark.box([s * 0.05, railY - 0.045, zs], [0.012, 0.05, 0.2], {r: 0.004});
        m.slot('seat').cushion([0, railY + 0.028, zs], [0.3, 0.055, 0.26], {r: 0.022, crown: 0.004, bulge: 0.008});
    };
    // stored it stands on the end with the flywheel, its underside to the wall
    if (p.upright === true) m.group({at: [0, F, -H / 2], tilt: -90}, make);
    else make();
    return m;
}
function rowingSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, {L, H} = laid(size, p), F = d / 2, s = new Plan();
    if (p.upright === true) return s.body(rectPath(0, 0, w, d, 0.02)).line(rectPath(0, 0, 0.15, d - 0.04, 0.02), rectPath(0, 0, 0.085, d - 0.1)).paths;
    const R = clamp(H * 0.3, 0.16, 0.3), zc = F - R - 0.02, zf = zc - R - 0.09, zs = Math.max(-F + 0.22, zf - 0.5);
    s.body(rectPath(0, F - 0.035, w, 0.07, 0.012), rectPath(0, -F + 0.03, Math.min(w, 0.36), 0.06, 0.012), rectPath(0, zc, 0.16, 2 * R, 0.04));
    s.line(rectPath(0, (zc - R * 0.55 - F + 0.02) / 2, 0.085, zc - R * 0.55 + F - 0.02), rectPath(-0.122, zf - 0.1, 0.105, 0.22, 0.01), rectPath(0.122, zf - 0.1, 0.105, 0.22, 0.01));
    s.soft(rectPath(0, zs, 0.3, 0.26, 0.05)).line(rectPath(0, zf + 0.13, Math.min(0.46, w - 0.04), 0.034, 0.016));
    if (p.room) s.dash(rectPath(0, -ROW_BEHIND / 2, w + 2 * ROW_BESIDE, L + ROW_BEHIND));
    return s.paths;
}

/* ---------- treadmill ---------- */

/** the motor's hood before the belt; folded: how much lower the deck's end stands than the deck is long, and how much shorter the frame on the floor is than the console is high */
const HOOD = 0.45, TIP = 0.36, BASE = 0.42, HINGE = 0.12, DECK = 0.14;
/** behind the belt, so that whoever falls is carried off it and not against a wall, and beside it */
const RUN_BEHIND = 2, RUN_BESIDE = 0.5;
interface Mill { D: number; Hc: number; F: number; Ld: number; deck: number; belt: number; base: number }
/** Its measures as it stands in use, whatever state it is in: length, console height, the front, the deck behind the hood, and the frame that stays on the floor. */
function millOf({w, d, h}: ItemSize, p: Params): Mill {
    const folded = p.folded === true, D = Math.max(folded ? h + TIP : d, HOOD + 0.4), Hc = folded ? Math.min(h, d + BASE) : h, deck = w - 0.11;
    return {D, Hc, F: (folded ? d : D) / 2, Ld: D - HOOD, deck, belt: Math.max(0.2, deck - 0.25), base: folded ? Math.max(0.1, d - HOOD) : clamp(Hc - BASE - HOOD, 0.1, D - HOOD - 0.1)};
}
function treadmill(size: ItemSize, p: Params): Model {
    const {w} = size, folded = p.folded === true, {Hc, F, Ld, deck, belt, base} = millOf(size, p), m = new Model(), frame = m.slot('frame'), cover = m.slot('case'), dark = m.slot('dark', {finish: DARK});
    const zH = F - HOOD, sx = w / 2 - 0.026;
    // the frame on the floor: two rails, tied behind, with rollers to tip it away
    for (const s of [-1, 1]) {
        frame.box([s * sx, 0, (F + zH - base) / 2], [0.052, 0.05, F - zH + base], {r: 0.008});
        across(dark, [s * sx, 0.034, F - 0.03], 0.03, 0.056, {seg: 12});
    }
    frame.box([0, 0.004, zH - base + 0.026], [w - 0.06, 0.04, 0.052], {r: 0.006});
    cover.box([0, 0.025, F - HOOD / 2], [w - 0.104, 0.21, HOOD], {r: 0.06});
    // two masts carry the console and the rails one holds on to
    const zm = F - 0.2, ty = Hc - 0.2;
    for (const s of [-1, 1]) {
        frame.bar([[s * sx, 0.04, F - 0.3], [s * sx, ty, zm]], 0.052, 0.075, {r: 0.012});
        m.slot('grips').tube(roundPath([[s * sx, ty - 0.03, zm], [s * sx, ty - 0.09, zm - 0.12], [s * (sx - 0.004), ty - 0.12, zm - 0.42]], 0.08), 0.02, {sides: 10});
    }
    cover.box([0, ty - 0.08, zm], [w - 0.02, 0.09, 0.09], {r: 0.02});
    consoleOf(m, [0, Hc, zm + 0.1], w - 0.1, 0.25, 32);
    across(m.slot('grips'), [0, ty - 0.055, zm - 0.1], 0.016, w - 0.16, {seg: 10});
    // the red key that stops the belt
    m.slot('stop', {finish: plastic('#c3271d', 'satin')}).cylinder([0, ty - 0.03, zm - 0.02], 0.022, 0.014, {tilt: 58, seg: 14});
    for (const s of [-1, 1]) frame.tube([[s * (w / 2 - 0.1), ty - 0.05, zm - 0.03], [s * (w / 2 - 0.1), ty - 0.055, zm - 0.1]], 0.011);
    // the deck: it lies behind the hood, or stands folded up between the masts
    let lean = 0;
    if (folded) {
        // as steep as it takes for its end to stand as high as the piece is; steeper where it would otherwise reach out behind the frame on the floor
        let sin = 0.97;
        for (let i = 0; i < 8; i++) sin = clamp((Ld + HOOD - TIP - HINGE - DECK / 2 * Math.sqrt(1 - sin * sin)) / Ld, 0.3, 0.999);
        for (let i = 0; i < 40 && (Ld - 0.04) * Math.sqrt(1 - sin * sin) + 0.115 * sin > base; i++) sin = Math.min(0.9999, sin + 0.002);
        lean = Math.asin(sin) / rad;
    }
    m.group({at: [0, HINGE, zH], tilt: -lean}, () => {
        for (const s of [-1, 1]) cover.box([s * (deck / 2 - 0.06), -DECK / 2, -Ld / 2], [0.12, DECK, Ld], {r: 0.02});
        cover.box([0, -DECK / 2, -Ld + 0.035], [deck - 0.1, DECK - 0.01, 0.07], {r: 0.02});
        dark.box([0, -DECK / 2 + 0.012, -Ld / 2], [deck - 0.2, DECK - 0.04, Ld - 0.06], {r: 0});
        m.slot('belt').box([0, DECK / 2 - 0.034, -Ld / 2 + 0.02], [belt, 0.038, Ld - 0.12], {r: 0.012, seg: 2});
        for (const s of [-1, 1]) dark.box([s * (deck / 2 - 0.06), -DECK / 2 - 0.045, -Ld + 0.07], [0.05, 0.05, 0.06], {r: 0.01});
    });
    if (folded) {
        // what holds it up: a strut from the frame on the floor
        const at = (y: number, z: number): V3 => [0, HINGE + y * Math.cos(lean * rad) - z * Math.sin(lean * rad), zH + y * Math.sin(lean * rad) + z * Math.cos(lean * rad)];
        frame.tube([[0, 0.03, zH - base + 0.03], at(-DECK / 2, -Ld * 0.42)], 0.014);
    }
    return m;
}
function treadmillSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, {F, Ld, deck, belt} = millOf(size, p), s = new Plan(), zH = F - HOOD, zm = F - 0.2;
    if (p.folded === true) {
        s.body(rectPath(0, 0, w, d, 0.02)).line(rectPath(0, zH - 0.2, deck, 0.36, 0.02), rectPath(0, zH - 0.2, belt, 0.3));
    } else {
        s.body(rectPath(0, zH - Ld / 2, deck, Ld, 0.03), rectPath(0, F - HOOD / 2, w - 0.1, HOOD, 0.06)).soft(rectPath(0, zH - Ld / 2 + 0.02, belt, Ld - 0.12, 0.01));
        if (p.room) s.dash(rectPath(0, -RUN_BEHIND / 2, w + 2 * RUN_BESIDE, d + RUN_BEHIND));
    }
    for (const k of [-1, 1]) s.body(rectPath(k * (w / 2 - 0.026), zm - 0.18, 0.052, 0.5, 0.02));
    return s.line(rectPath(0, zm + 0.02, w - 0.1, 0.16, 0.02)).paths;
}

/* ---------- exercise bike ---------- */

/** the free area standards ask for around a machine one trains on: beside and behind it */
const FREE = 0.6;
const UPRIGHT: ItemSize = {w: 0.55, d: 1.02, h: 1.38}, CYCLE: ItemSize = {w: 0.55, d: 1.2, h: 1.18};
const same = (a: ItemSize, b: ItemSize): boolean => Math.abs(a.w - b.w) + Math.abs(a.d - b.d) + Math.abs(a.h - b.h) < 1e-4;
/** a saddle seen from above, its nose to the front */
const SADDLE: P2[] = spline<P2>([[0, 0.14], [0.03, 0.09], [0.05, 0.01], [0.105, -0.07], [0.095, -0.125], [0, -0.14], [-0.095, -0.125], [-0.105, -0.07], [-0.05, 0.01], [-0.03, 0.09]], 3, true);
function saddle(m: Model, at: V3, wide: number): void {
    m.slot('saddle').extrude([at[0], at[1] - 0.05, at[2]], SADDLE.map(([x, z]): P2 => [x * wide, z]), 0.05, {r: 0.007, crease: 80});
    m.slot('dark', {finish: DARK}).box([at[0], at[1] - 0.07, at[2] - 0.02], [0.05, 0.025, 0.12]);
}
/** Cranks on an axle across the machine at `at`, a pedal on each, one forward and down. */
function cranks(m: Model, at: V3, out: number, arm = 0.17, turn = 35): void {
    const steel = m.slot('steel'), dark = m.slot('dark', {finish: DARK});
    across(steel, at, 0.014, 2 * out + 0.02, {seg: 10});
    for (const s of [-1, 1]) {
        const a = (turn + (s > 0 ? 0 : 180)) * rad, end: V3 = [at[0] + s * out, at[1] - arm * Math.sin(a), at[2] + arm * Math.cos(a)];
        steel.bar([[at[0] + s * out, at[1], at[2]], end], 0.014, 0.028, {r: 0.005});
        across(steel, [end[0] + s * 0.02, end[1], end[2]], 0.007, 0.05, {seg: 8});
        dark.box([end[0] + s * 0.058, end[1] - 0.012, end[2]], [0.09, 0.024, 0.1], {r: 0.006});
        m.slot('grips').box([end[0] + s * 0.058, end[1] + 0.008, end[2] + 0.01], [0.1, 0.038, 0.03], {r: 0.005});
    }
}
function exerciseBike(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), frame = m.slot('frame'), dark = m.slot('dark', {finish: DARK}), F = d / 2;
    foot(m, F - 0.035, w);
    foot(m, -F + 0.035, w * 0.86);
    for (const s of [-1, 1]) across(dark, [s * (w / 2 - 0.07), 0.034, F - 0.024], 0.022, 0.024, {seg: 12});
    if (p.form === 'cycle') {
        // a heavy wheel one sees, between the blades of a fork; the frame is one bent beam
        const R = clamp(h * 0.2, 0.17, 0.24), az = F - R - 0.045, ay = R + 0.05, bb: V3 = [0, 0.31, az - R - 0.2], head: V3 = [0, h - 0.42, az - 0.1], sy = clamp(h * 0.8, 0.7, 1.05);
        across(m.slot('steel'), [0, ay, az], R, 0.022, {seg: 40, edge: 0.004});
        across(m.slot('case'), [0, ay, az], R - 0.04, 0.034, {seg: 32, edge: 0.006});
        across(dark, [0, ay, az], 0.03, 0.13, {seg: 12});
        frame.box([0, 0.02, 0], [0.06, 0.04, d - 0.12]);
        frame.bar(roundPath([[0, 0.05, -F + 0.06], [0, bb[1], bb[2] - 0.02], head, [0, head[1] + 0.09, head[2] - 0.02]], 0.12, 4), 0.055, 0.08, {r: 0.014});
        for (const s of [-1, 1]) frame.bar([[s * 0.048, head[1] - 0.06, head[2] - 0.01], [s * 0.048, ay, az]], 0.012, 0.045, {r: 0.004});
        frame.bar([[0, 0.05, F - 0.06], [0, bb[1] - 0.06, bb[2] + 0.14]], 0.05, 0.05, {r: 0.01});
        m.slot('case').bar([[0.066, bb[1], bb[2] - 0.05], [0.066, ay, az - R * 0.3]], 0.03, 0.17, {r: 0.014});
        cranks(m, bb, 0.1);
        // saddle and handlebar on square posts, each set with a knob
        const sz = Math.max(bb[2] - (sy - 0.32) * 0.3, -F + 0.155);
        frame.bar([[0, bb[1] + 0.02, bb[2] - 0.03], [0, sy - 0.26, sz + 0.055]], 0.05, 0.06, {r: 0.01});
        m.slot('steel').bar([[0, sy - 0.3, sz + 0.065], [0, sy - 0.07, sz]], 0.034, 0.04);
        saddle(m, [0, sy, sz - 0.01], 0.8);
        const top = h - 0.11, hz = head[2] - 0.03;
        m.slot('steel').box([0, head[1] + 0.05, hz], [0.034, top - head[1] - 0.05, 0.04]);
        for (const [y, z] of [[sy - 0.26, sz + 0.07], [head[1] + 0.07, hz + 0.015]] as const) dark.cylinder([0, y, z], 0.02, 0.04, {tilt: -90, seg: 10});
        m.slot('grips').tube(roundPath([[-0.19, top + 0.04, hz + 0.18], [-0.21, top, hz + 0.06], [-0.21, top, hz - 0.01], [0.21, top, hz - 0.01], [0.21, top, hz + 0.06], [0.19, top + 0.04, hz + 0.18]], 0.04, 4), 0.015, {sides: 10});
        m.slot('steel').tube(roundPath([[-0.07, top, hz - 0.01], [-0.07, top + 0.01, hz + 0.16], [0.07, top + 0.01, hz + 0.16], [0.07, top, hz - 0.01]], 0.04, 4), 0.011);
        consoleOf(m, [0, h, hz + 0.1], 0.12, 0.085, 35);
        dark.box([0, top - 0.01, hz + 0.04], [0.03, h - top - 0.05, 0.05]);
        return m;
    }
    // everything that turns is inside one housing; a mast for the console, a post for the saddle
    const L = clamp(d * 0.62, 0.4, 0.72), Hh = clamp(h * 0.38, 0.34, 0.56), zc = F - 0.06 - L / 2, sy = clamp(h * 0.7, 0.7, 1.05);
    m.slot('case').extrude([0, 0, 0], rectOutline(L, Hh, [Hh * 0.5, Hh * 0.42, Hh * 0.3, Hh * 0.46], 7).map(([z, y]): P2 => [zc + z, 0.055 + Hh / 2 + y]), 0.16, {axis: 'x', r: 0.03});
    frame.box([0, 0.015, 0], [0.07, 0.045, d - 0.12]);
    cranks(m, [0, 0.055 + Hh * 0.45, zc - L * 0.08], 0.1);
    const sz = Math.max(zc - L * 0.32 - (sy - Hh) * 0.28, -F + 0.155);
    frame.bar([[0, Hh - 0.08, zc - L * 0.3], [0, sy - 0.3, sz + 0.065]], 0.05, 0.06, {r: 0.012});
    m.slot('steel').tube([[0, sy - 0.34, sz + 0.075], [0, sy - 0.06, sz]], 0.017);
    dark.cylinder([0, sy - 0.31, sz + 0.075], 0.02, 0.04, {tilt: -90, seg: 10});
    saddle(m, [0, sy, sz - 0.01], 1.12);
    const top = h - 0.17, mz = zc + L * 0.3;
    frame.bar(roundPath([[0, Hh - 0.06, mz - 0.03], [0, top - 0.2, mz + 0.05], [0, top, mz + 0.03]], 0.1, 4), 0.05, 0.06, {r: 0.012});
    m.slot('grips').tube(roundPath([[-0.16, top + 0.06, mz - 0.2], [-0.22, top - 0.02, mz - 0.1], [-0.2, top - 0.05, mz + 0.03], [0.2, top - 0.05, mz + 0.03], [0.22, top - 0.02, mz - 0.1], [0.16, top + 0.06, mz - 0.2]], 0.05, 4), 0.016, {sides: 10});
    consoleOf(m, [0, h, mz + 0.1], 0.17, 0.2, 28);
    return m;
}
function bikeSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, F = d / 2, s = new Plan().body(rectPath(0, F - 0.035, w, 0.07, 0.012), rectPath(0, -F + 0.035, w * 0.86, 0.07, 0.012));
    if (p.form === 'cycle') s.body(rectPath(0, 0, 0.07, d - 0.1, 0.02), rectPath(0, F - 0.27, 0.05, 0.44, 0.02)).line(rectPath(0, F - 0.42, 0.44, 0.04, 0.015));
    else s.body(rectPath(0, F - 0.06 - d * 0.31, 0.16, d * 0.62, 0.05)).line(rectPath(0, F - 0.2, 0.44, 0.04, 0.015));
    s.soft(`M0 ${mm(-F + 0.16 + 0.28)}C0.06 ${mm(-F + 0.36)} 0.13 ${mm(-F + 0.3)} 0.1 ${mm(-F + 0.17)}Q0 ${mm(-F + 0.13)} -0.1 ${mm(-F + 0.17)}C-0.13 ${mm(-F + 0.3)} -0.06 ${mm(-F + 0.36)} 0 ${mm(-F + 0.44)}z`);
    for (const k of [-1, 1]) s.line(rectPath(k * 0.16, k * 0.1 + F - d * 0.5, 0.09, 0.1, 0.01));
    if (p.room) s.dash(rectPath(0, -FREE / 2, w + 2 * FREE, d + FREE));
    return s.paths;
}

/* ---------- cross trainer ---------- */

interface Stride { pin: V3; roller: V3; plate: V3; top: V3; low: V3 }
/** Where the moving parts of one side are: the crank's pin, the roller at the beam's other end, the plate one stands on, and both ends of the arm one pulls. */
function strideOf({w, d, h}: ItemSize, s: number): Stride & {zc: number; yc: number; pivot: V3} {
    const F = d / 2, zc = F - 0.33, yc = 0.33, a = (s > 0 ? 40 : 220) * rad, beam = clamp(d - 0.62, 0.5, 1.1), x = s * Math.min(0.14, w / 2 - 0.1);
    const pin: V3 = [x, yc + 0.19 * Math.sin(a), zc + 0.19 * Math.cos(a)], roller: V3 = [x, 0.125, pin[2] - Math.sqrt(beam * beam - (pin[1] - 0.125) ** 2)];
    const on = (t: number): V3 => [x, roller[1] + (pin[1] - roller[1]) * t, roller[2] + (pin[2] - roller[2]) * t];
    const pivot: V3 = [s * (w / 2 - 0.1), clamp(h * 0.62, 0.8, 1.1), zc + 0.02], swing = Math.cos(a) * 0.11;
    return {pin, roller, plate: on(0.3), zc, yc, pivot, top: [s * (w / 2 - 0.03), h, pivot[2] - 0.2 - swing], low: [pivot[0], 0.46, pivot[2] - 0.1 + swing * 1.6]};
}
function crossTrainer(size: ItemSize): Model {
    const {w, d, h} = size, m = new Model(), frame = m.slot('frame'), dark = m.slot('dark', {finish: DARK}), steel = m.slot('steel'), F = d / 2;
    const {zc, yc, pivot} = strideOf(size, 1);
    foot(m, F - 0.035, w);
    foot(m, -F + 0.035, w * 0.8);
    for (const s of [-1, 1]) across(dark, [s * (w / 2 - 0.07), 0.034, F - 0.024], 0.022, 0.024, {seg: 12});
    frame.box([0, 0.015, 0], [0.08, 0.05, d - 0.12]);
    m.slot('case').extrude([0, 0, 0], rectOutline(0.6, 0.56, [0.26, 0.24, 0.2, 0.27], 8).map(([z, y]): P2 => [zc + z, 0.05 + 0.28 + y]), 0.15, {axis: 'x', r: 0.03});
    across(steel, [0, yc, zc], 0.014, 0.3, {seg: 10});
    // the mast with the console, and fixed grips before it
    const top = clamp(h - 0.24, 0.9, 1.6), mz = zc + 0.04;
    frame.bar(roundPath([[0, yc + 0.22, zc + 0.08], [0, pivot[1], mz], [0, top - 0.06, mz - 0.04]], 0.1, 4), 0.055, 0.07, {r: 0.014});
    consoleOf(m, [0, top + 0.09, mz + 0.06], 0.2, 0.2, 30);
    m.slot('grips').tube(roundPath([[-0.12, top - 0.03, mz - 0.2], [-0.14, top - 0.1, mz - 0.06], [0.14, top - 0.1, mz - 0.06], [0.12, top - 0.03, mz - 0.2]], 0.04, 4), 0.015, {sides: 10});
    across(steel, pivot.map((v, i) => (i ? v : 0)) as V3, 0.017, w - 0.16, {seg: 10});
    // the rails the rollers run on
    const z0 = -F + 0.06, z1 = zc - 0.36, rx = Math.min(0.14, w / 2 - 0.1);
    for (const s of [-1, 1]) steel.tube([[s * rx, 0.075, z0], [s * rx, 0.075, z1]], 0.019, {sides: 10});
    frame.box([0, 0.03, z1], [2 * rx + 0.06, 0.05, 0.04]);
    for (const s of [-1, 1]) {
        const k = strideOf(size, s);
        across(m.slot('case'), [s * 0.086, yc, zc], 0.23, 0.014, {seg: 36, edge: 0.004});
        steel.bar([[s * 0.1, yc, zc], [s * 0.1, k.pin[1], k.pin[2]]], 0.014, 0.034, {r: 0.005});
        across(steel, [(k.pin[0] + s * 0.1) / 2, k.pin[1], k.pin[2]], 0.012, Math.abs(k.pin[0] - s * 0.1) + 0.04, {seg: 8});
        frame.bar([k.pin, k.roller], 0.04, 0.05, {r: 0.01});
        across(dark, k.roller, 0.032, 0.036, {seg: 16});
        m.slot('pedals').box([k.plate[0] + s * 0.01, k.plate[1] + 0.025, k.plate[2]], [0.16, 0.022, 0.38], {r: 0.008}).box([k.plate[0] + s * 0.01, k.plate[1] + 0.04, k.plate[2] + 0.18], [0.16, 0.03, 0.02], {r: 0.006});
        frame.box([k.plate[0], k.plate[1] + 0.01, k.plate[2]], [0.05, 0.03, 0.2]);
        // the arm turns about the mast: its grip above, a rod to the beam below
        frame.tube(roundPath([k.low, k.pivot, [k.top[0], k.top[1] - 0.3, k.top[2] + 0.02]], 0.1, 4), 0.017);
        m.slot('grips').tube([[k.top[0], k.top[1] - 0.31, k.top[2] + 0.02], k.top], 0.02, {sides: 10});
        const link: V3 = [k.pin[0], k.roller[1] + (k.pin[1] - k.roller[1]) * 0.78 + 0.02, k.roller[2] + (k.pin[2] - k.roller[2]) * 0.78];
        steel.tube([k.low, [k.low[0], link[1], link[2]]], 0.012);
        across(steel, [(k.low[0] + link[0]) / 2, link[1], link[2]], 0.01, Math.abs(k.low[0] - link[0]) + 0.03, {seg: 8});
    }
    return m;
}
function crossSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, F = d / 2, s = new Plan().body(rectPath(0, F - 0.035, w, 0.07, 0.012), rectPath(0, -F + 0.035, w * 0.8, 0.07, 0.012), rectPath(0, F - 0.33, 0.16, 0.6, 0.06));
    for (const k of [-1, 1]) {
        const x = strideOf(size, k);
        s.line(linePath([x.roller[0], -F + 0.06], [x.roller[0], F - 0.69]), rectPath(x.top[0], x.top[2], 0.04, 0.04, 0.02)).soft(rectPath(x.plate[0] + k * 0.01, x.plate[2], 0.16, 0.38, 0.02));
    }
    s.line(rectPath(0, F - 0.26, 0.2, 0.12, 0.02));
    if (p.room) s.dash(rectPath(0, -FREE / 2, w + 2 * FREE, d + FREE));
    return s.paths;
}

/* ---------- weight bench ---------- */

/** the pad, the seat's length, and how far the posts of the rack stand over the seat; beside a barbell to load it, beside a bench for the arms, and before it to get up */
const PAD_T = 0.065, PAD_R = 0.022, SEAT = 0.36, RACK_RISE = 0.74, LOAD = 0.5, ARMS = 0.6, BEFORE = 0.6;
const BENCH: ItemSize = {w: 0.6, d: 1.3, h: 0.45};
interface Bench { seat: number; zH: number; Lb: number; pad: number; back: number }
const backOf = (p: Params): number => clamp(Number(p.back) || 0, 0, 85);
/** how far it stands over its seat: the raised back, or the posts of the rack */
function riseOf(d: number, p: Params): number {
    const a = backOf(p) * rad, Lb = d - 0.085 - SEAT;
    // the pad's edge is round: on its corner it stands a little lower
    return Math.max(Lb * Math.sin(a) + PAD_T * Math.cos(a) - PAD_T - PAD_R * (Math.sin(a) + Math.cos(a) - 1), p.rack === true ? RACK_RISE : 0);
}
function benchOf({w, d, h}: ItemSize, p: Params): Bench {
    const zH = d / 2 - 0.085 - SEAT;
    return {seat: Math.max(0.25, h - riseOf(d, p)), zH, Lb: zH + d / 2, pad: p.rack === true ? 0.29 : clamp(w * 0.48, 0.2, 0.32), back: backOf(p)};
}
function weightBench(size: ItemSize, p: Params): Model {
    const {w, d} = size, {seat, zH, Lb, pad, back} = benchOf(size, p), m = new Model(), frame = m.slot('frame'), rack = p.rack === true, by = seat - PAD_T - 0.02, R = -d / 2;
    const U = rack ? clamp(w / 2 - 0.5, 0.3, 0.58) : 0, rear = rack ? 2 * U + 0.06 : w;
    // one beam on two feet
    frame.box([0, by - 0.06, 0], [0.06, 0.06, d - 0.06]);
    foot(m, R + 0.035, rear);
    foot(m, -R - 0.035, Math.min(w, 0.4));
    frame.bar([[0, 0.04, R + 0.035], [0, by - 0.03, R + 0.1]], 0.06, 0.06).bar([[0, 0.04, -R - 0.035], [0, by - 0.03, -R - 0.12]], 0.06, 0.06);
    // the seat, and the back that is set at an angle on a strut
    frame.box([0, by - 0.004, zH + 0.02 + SEAT / 2], [pad * 0.7, 0.028, SEAT - 0.06], {r: 0.004});
    m.slot('pad').box([0, seat - PAD_T, zH + 0.015 + SEAT / 2], [pad * 0.94, PAD_T, SEAT], {r: PAD_R});
    m.group({at: [0, seat - PAD_T, zH], tilt: 90 - back}, () => {
        frame.box([0, 0.06, -0.012], [pad * 0.7, Lb - 0.14, 0.028], {r: 0.004});
        m.slot('pad').box([0, 0, PAD_T / 2], [pad, Lb, PAD_T], {r: PAD_R});
    });
    if (back > 3) {
        const t = Lb * 0.62, a = back * rad;
        m.slot('steel').tube([[0, by - 0.03, zH - t * 0.72], [0, seat - PAD_T - 0.02 * Math.cos(a) + t * Math.sin(a), zH - t * Math.cos(a) - 0.02 * Math.sin(a)]], 0.013);
    }
    m.slot('steel').box([0, by - 0.045, zH - Lb * 0.45], [0.066, 0.03, Lb * 0.5], {r: 0.003});
    if (!rack) return m;
    // two posts with hooks behind the head, and the barbell in them
    const zU = R + 0.19, hook = seat + 0.5, top = seat + RACK_RISE;
    for (const s of [-1, 1]) {
        frame.box([s * U, 0, R + 0.23], [0.06, 0.045, 0.46], {r: 0.008}).box([s * U, 0.04, zU], [0.055, top - 0.04, 0.055], {r: 0.006});
        frame.bar([[s * U, 0.04, R + 0.42], [s * U, top * 0.42, zU + 0.02]], 0.03, 0.03);
        for (const y of [hook, hook - 0.32]) frame.box([s * U, y - 0.03, zU + 0.055], [0.05, 0.012, 0.075], {r: 0.003}).box([s * U, y - 0.03, zU + 0.086], [0.05, 0.05, 0.012], {r: 0.003});
    }
    frame.box([0, top * 0.5, zU - 0.01], [2 * U, 0.04, 0.03], {r: 0.006});
    barbell(m, [0, hook - 0.0195 + SHAFT, zU + 0.058], w, platesOf(p));
    return m;
}
function benchSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, {zH, Lb, pad, back} = benchOf(size, p), rack = p.rack === true, R = -d / 2, U = rack ? clamp(w / 2 - 0.5, 0.3, 0.58) : 0, s = new Plan();
    const lies = Lb * Math.cos(back * rad) + PAD_T * Math.sin(back * rad);
    s.body(rectPath(0, R + 0.035, rack ? 2 * U + 0.06 : w, 0.07, 0.012), rectPath(0, -R - 0.035, Math.min(w, 0.4), 0.07, 0.012));
    s.soft(rectPath(0, zH + 0.015 + SEAT / 2, pad * 0.94, SEAT, 0.03), rectPath(0, zH - lies / 2, pad, lies, 0.03));
    if (rack) {
        for (const k of [-1, 1]) s.body(rectPath(k * U, R + 0.23, 0.06, 0.46, 0.01));
        barbellPlan(s, R + 0.248, w, platesOf(p));
    }
    if (p.room) s.dash(rack ? rectPath(0, BEFORE / 2, w + 2 * LOAD, d + BEFORE) : rectPath(0, BEFORE / 2, pad + 2 * ARMS + 0.3, d + BEFORE));
    return s.paths;
}

/* ---------- power rack ---------- */

const RACK: ItemSize = {w: BAR, d: 1.35, h: 2.2}, STAND: ItemSize = {w: BAR, d: 1.2, h: 1.8}, POST = 0.06, CAGE = 1.24;
/** the frame's own width: with a barbell in it the piece is as wide as that */
const cageOf = (w: number, p: Params): number => (p.bar === false ? w : clamp(w - 0.8, 0.7, CAGE));
function powerRack(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), frame = m.slot('frame'), steel = m.slot('steel'), cage = cageOf(w, p), x = cage / 2 - POST / 2 - 0.01, F = d / 2, stand = p.form === 'stand';
    // the front posts stand back from the front: the plates of a bar in its hooks reach that far
    const zf = stand ? F - 0.62 : F - 0.16, zr = -F + POST / 2, by = clamp(h - 0.72, 0.9, 1.45), bz = stand ? zf + 0.075 : zf - 0.075, k = stand ? 1 : -1;
    for (const s of [-1, 1]) {
        frame.box([s * x, 0, 0], [POST + 0.02, 0.05, d], {r: 0.008}).box([s * x, 0.04, zf], [POST, h - 0.04, POST], {r: 0.006});
        if (stand) frame.bar([[s * x, 0.04, zr + 0.2], [s * x, h * 0.45, zf - 0.02]], 0.04, 0.04);
        else {
            frame.box([s * x, 0.04, zr], [POST, h - 0.04, POST], {r: 0.006}).box([s * x, h - POST, (zf + zr) / 2], [POST, POST, zf - zr], {r: 0.006});
            // bars that catch what is dropped
            steel.tube([[s * x, 0.82, zr], [s * x, 0.82, zf]], 0.016, {sides: 10});
        }
        // hooks for the bar, and below them arms that catch it
        frame.box([s * x, by - 0.03, bz], [0.05, 0.014, 0.1], {r: 0.003}).box([s * x, by - 0.03, bz + k * 0.045], [0.05, 0.055, 0.012], {r: 0.003});
        if (stand) frame.box([s * x, 0.78, zf + 0.3], [0.05, 0.05, 0.55], {r: 0.006});
        // holes up the posts, a hand apart
        for (let y = 0.3; y < h - 0.12; y += 0.1) m.slot('dark', {finish: DARK}).box([s * x, y, zf + POST / 2 - 0.0005], [0.018, 0.018, 0.002], {r: 0}).box([s * (x + POST / 2 - 0.0005), y, zf], [0.002, 0.018, 0.018], {r: 0});
    }
    frame.box([0, 0, zr + 0.01], [cage - POST, 0.05, POST + 0.02], {r: 0.008});
    if (stand) frame.box([0, h * 0.42, zf], [cage - POST, 0.05, 0.04], {r: 0.006});
    else frame.box([0, h - POST, zr], [cage - POST, POST, POST], {r: 0.006});
    // the bar one pulls oneself up on
    across(m.slot('grips'), [0, h - 0.02, zf], 0.017, cage - POST - 0.004, {seg: 12, edge: 0});
    if (p.bar !== false) barbell(m, [0, by - 0.0175 + SHAFT, bz], w, platesOf(p));
    return m;
}
function rackSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, cage = cageOf(w, p), x = cage / 2 - POST / 2 - 0.01, F = d / 2, stand = p.form === 'stand', zf = stand ? F - 0.62 : F - 0.16, s = new Plan();
    for (const k of [-1, 1]) {
        s.body(rectPath(k * x, 0, POST + 0.02, d, 0.01)).line(rectPath(k * x, zf, POST, POST));
        if (!stand) s.line(rectPath(k * x, -F + POST / 2, POST, POST));
    }
    s.body(rectPath(0, -F + POST / 2, cage - POST, POST + 0.02)).line(linePath([-x, zf], [x, zf]));
    if (p.bar !== false) barbellPlan(s, stand ? zf + 0.075 : zf - 0.075, w, platesOf(p));
    if (p.room) s.dash(rectPath(0, stand ? 0.5 : 0.25, Math.max(w, BAR) + 2 * LOAD, d + (stand ? 1 : 0.5)));
    return s.paths;
}

/* ---------- dumbbells ---------- */

const hex = (r: number): P2[] => Array.from({length: 6}, (_, i): P2 => [r * Math.cos((i + 0.5) * 60 * rad), r * Math.sin((i + 0.5) * 60 * rad)]);
/** A dumbbell with six-sided heads, lying along z with the middle of its handle at `at`. */
function dumbbell(m: Model, at: V3, r: number, head: number): void {
    m.slot('steel').cylinder([at[0], at[1], at[2] - 0.066], 0.0155, 0.132, {tilt: -90, seg: 10, edge: 0});
    for (const s of [-1, 1]) m.slot('dumbbells').extrude([at[0], at[1], at[2] + s * (0.062 + head / 2)], hex(r), head, {axis: 'z', r: 0.006, seg: 1});
}
/** A kettlebell standing on `at`. */
function kettlebell(m: Model, at: V3, r: number): void {
    const sh = m.slot('dumbbells'), ring = r * 0.62, top = at[1] + r * 1.82;
    sh.sphere([at[0], at[1] - r * 0.12, at[2]], r, {seg: 18, from: -62, to: 90});
    sh.tube(roundPath([[at[0] - ring, at[1] + r * 1.5, at[2]], [at[0] - ring * 1.06, top + r * 0.62, at[2]], [at[0] + ring * 1.06, top + r * 0.62, at[2]], [at[0] + ring, at[1] + r * 1.5, at[2]]], r * 0.45, 5), r * 0.19, {sides: 8});
}
interface Shelves { n: number; gap: number; upper: V3; lower: V3; bells: number }
function shelvesOf({w, d, h}: ItemSize): Shelves {
    const n = clamp(Math.floor((w - 0.13) / 0.17), 2, 9);
    return {n, gap: (w - 0.13) / n, upper: [0, h - 0.23, -d / 2 + 0.2], lower: [0, h * 0.47, d / 2 - 0.2], bells: clamp(Math.floor((w - 0.2) / 0.25), 1, 6)};
}
const sizeOfBell = (i: number, n: number): number => 0.043 + 0.038 * (n > 1 ? i / (n - 1) : 0);
function dumbbellRack(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), frame = m.slot('frame'), {n, gap, upper, lower, bells} = shelvesOf(size), sx = w / 2 - 0.025;
    for (const s of [-1, 1]) {
        frame.box([s * sx, 0, 0], [0.05, 0.04, d], {r: 0.008}).box([s * sx, 0.035, -d / 2 + 0.035], [0.05, h - 0.035, 0.05], {r: 0.006});
        frame.bar([[s * sx, 0.035, d / 2 - 0.06], [s * sx, lower[1] - 0.02, lower[2] - 0.02], [s * sx, upper[1], upper[2] + 0.02]], 0.04, 0.04);
        frame.box([s * sx, upper[1] - 0.035, (-d / 2 + 0.035 + upper[2] + 0.02) / 2], [0.04, 0.04, upper[2] + 0.02 + d / 2 - 0.035]);
    }
    // two trays that lean to the front; the light ones lie above
    [upper, lower].forEach((at, tier) => m.group({at, tilt: -14}, () => {
        for (const z of [-0.1, 0.1]) frame.box([0, -0.03, z], [w - 0.06, 0.03, 0.045], {r: 0.004});
        for (const s of [-1, 1]) frame.box([s * (w / 2 - 0.045), -0.034, 0], [0.024, 0.03, 0.24], {r: 0.004});
        frame.box([0, -0.03, 0.128], [w - 0.06, 0.05, 0.012], {r: 0.003});
        if (p.dumbbells !== false) for (let i = 0; i < n; i++) {
            const r = sizeOfBell(tier * n + i, 2 * n);
            dumbbell(m, [(i - (n - 1) / 2) * gap, r * Math.cos(30 * rad) - 0.002, 0], r, 0.035 + r * 0.62);
        }
    }));
    frame.box([0, 0.03, 0.04], [w - 0.06, 0.02, d * 0.5], {r: 0.004});
    if (p.kettlebells !== false) for (let i = 0; i < bells; i++) kettlebell(m, [(i - (bells - 1) / 2) * (w - 0.2) / bells, 0.05, 0.04], 0.07 + 0.03 * (bells > 1 ? i / (bells - 1) : 0));
    return m;
}
function dumbbellSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, {n, gap, upper, lower} = shelvesOf(size), s = new Plan().body(rectPath(0, 0, w, d, 0.02));
    for (const at of [upper, lower]) s.line(linePath([-w / 2 + 0.05, at[2] - 0.1], [w / 2 - 0.05, at[2] - 0.1]), linePath([-w / 2 + 0.05, at[2] + 0.1], [w / 2 - 0.05, at[2] + 0.1]));
    if (p.dumbbells !== false) [upper, lower].forEach((at, tier) => {
        for (let i = 0; i < n; i++) {
            const r = sizeOfBell(tier * n + i, 2 * n), x = (i - (n - 1) / 2) * gap, head = 0.035 + r * 0.62;
            for (const k of [-1, 1]) s.soft(rectPath(x, at[2] + k * (0.062 + head / 2), 2 * r, head, 0.008));
        }
    });
    return s.paths;
}

/* ---------- wall bars ---------- */

/** how far the bar to pull oneself up on stands out before the rungs, and the room below it */
const PULL = 0.5, HANG = 1.2;
interface Bars { deep: number; n: number; gap: number; low: number }
function barsOf({d, h}: ItemSize, p: Params): Bars {
    const n = Math.max(3, Math.round((h - 0.22) / 0.15) + 1), low = 0.13;
    return {deep: p.bar === true ? clamp(d - PULL, 0.1, 0.3) : d, n, gap: (h - low - 0.09) / (n - 1), low};
}
function wallBars(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, {deep, n, gap, low} = barsOf(size, p), m = new Model(), B = -d / 2, side = m.slot('frame'), rungs = m.slot('rungs'), back = Math.min(0.12, deep), zr = B + back * 0.55;
    for (const s of [-1, 1]) {
        side.box([s * (w / 2 - 0.02), 0, B + back / 2], [0.04, h - 0.2, back], {r: 0.006});
        // the top rung stands out before the others, on a nose of the sides
        side.extrude([s * (w / 2 - 0.02), 0, 0], [[B, h - 0.24], [B + back, h - 0.24], [B + deep, h - 0.13], [B + deep, h], [B, h]], 0.04, {axis: 'x', r: 0.004});
        for (const y of [0.25, h - 0.3]) m.slot('dark', {finish: DARK}).box([s * (w / 2 - 0.02), y, B + back - 0.001], [0.016, 0.016, 0.003], {r: 0});
    }
    for (let i = 0; i < n; i++) {
        const last = i === n - 1;
        rungs.cylinder([-w / 2 + 0.03, low + i * gap, last ? B + deep - 0.045 : zr], 0.0185, w - 0.06, {roll: 90, seg: 12, squash: 1.18, edge: 0});
    }
    if (p.bar !== true) return m;
    // hung into the top: two arms with struts, and a bar with grips across them
    const steel = m.slot('steel'), F = d / 2 - 0.018, ax = w / 2 - 0.052;
    for (const s of [-1, 1]) {
        steel.bar([[s * ax, h - 0.05, B + deep - 0.02], [s * ax, h - 0.03, F]], 0.03, 0.03).bar([[s * ax, h - 0.62, B + back], [s * ax, h - 0.06, F - 0.12]], 0.025, 0.025);
        steel.box([s * ax, h - 0.68, B + back], [0.05, 0.12, 0.006], {r: 0.002});
    }
    across(steel, [0, h - 0.032, F], 0.016, w, {seg: 12});
    for (const s of [-1, 1]) across(m.slot('grips'), [s * (w / 2 - 0.2), h - 0.032, F], 0.018, 0.16, {seg: 12, edge: 0.003});
    return m;
}
function wallBarsSymbol(size: ItemSize, p: Params): PlanPath[] {
    const {w, d} = size, {deep} = barsOf(size, p), B = -d / 2, s = new Plan();
    for (const k of [-1, 1]) s.body(rectPath(k * (w / 2 - 0.02), B + deep / 2, 0.04, deep));
    s.body(rectPath(0, B + Math.min(0.12, deep) * 0.55, w - 0.08, 0.037, 0.018), rectPath(0, B + deep - 0.045, w - 0.08, 0.037, 0.018));
    if (p.bar === true) {
        for (const k of [-1, 1]) s.line(linePath([k * (w / 2 - 0.052), B + deep], [k * (w / 2 - 0.052), d / 2 - 0.018]));
        s.body(rectPath(0, d / 2 - 0.018, w, 0.036, 0.018));
    }
    if (p.room) s.dash(rectPath(0, B + (d + HANG) / 2, w + 0.4, d + HANG));
    return s.paths;
}

/* ---------- punch bag ---------- */

/** what it hangs on: hook, swivel and chains; and the room to move round it */
const CHAINS = 0.45, ROUND = 1.2;
function punchBag(size: ItemSize): Model {
    const {w, d, h} = size, m = new Model(), r = Math.min(w, d) / 2 - 0.003, len = Math.max(0.3, h - CHAINS), steel = m.slot('steel'), k = d / w;
    // filled and heavy: the bottom bulges, a strap is sewn round the top
    const bag: P2[] = [[0, 0], [r * 0.8, 0.004], [r * 0.96, 0.03], [r, 0.09], [r, len - 0.05], [r * 0.97, len - 0.012], [r * 0.86, len], [0, len + 0.012]];
    m.slot('bag').lathe([0, 0, 0], bag, {seg: 36, squash: k, crease: 50});
    m.slot('straps').lathe([0, len - 0.13, 0], [[r - 0.002, 0], [r + 0.003, 0.004], [r + 0.003, 0.056], [r - 0.002, 0.06]], {seg: 36, squash: k});
    for (const y of [len * 0.33, len * 0.66]) m.slot('straps').lathe([0, y, 0], [[r - 0.002, 0], [r + 0.0015, 0.002], [r + 0.0015, 0.006], [r - 0.002, 0.008]], {seg: 36, squash: k});
    const ring: V3 = [0, h - 0.17, 0];
    for (let i = 0; i < 4; i++) {
        const a = (45 + i * 90) * rad, at: V3 = [r * 0.8 * Math.cos(a), len - 0.02, r * 0.8 * Math.sin(a) * k];
        m.slot('straps').box([at[0], len - 0.1, at[2] * 1.16], [0.035, 0.1, 0.006], {turn: 45 + i * 90 + 90, r: 0.002});
        steel.tube([[at[0] * 1.02, len - 0.01, at[2] * 1.02], [at[0] * 0.5, (len + ring[1]) / 2, at[2] * 0.5], ring], 0.0045, {sides: 6});
    }
    // ring, swivel and the hook in the ceiling
    steel.tube(roundPath([[0, ring[1] - 0.02, -0.02], [0, ring[1] - 0.02, 0.02], [0, ring[1] + 0.03, 0.02], [0, ring[1] + 0.03, -0.02]], 0.018, 4, true), 0.005, {closed: true, sides: 6});
    steel.cylinder([0, ring[1] + 0.03, 0], 0.012, 0.05, {seg: 10}).tube([[0, ring[1] + 0.075, 0], [0, h - 0.012, 0]], 0.005, {sides: 6}).cylinder([0, h - 0.012, 0], 0.05, 0.012, {seg: 20});
    return m;
}

/* ---------- mat ---------- */

function mat(size: ItemSize): Model {
    const {w, d, h} = size, m = new Model();
    m.slot('mat').slab([0, 0, 0], [w, h, d], {corner: Math.min(0.02, w / 4), r: Math.min(0.004, h / 3)});
    return m;
}

const KEYS = ['fitness', 'fitnessgerät', 'fitnessgeraet', 'sportgerät', 'sportgeraet', 'training', 'home gym', 'gym', 'exercise', 'workout'];
const cardio = ['ausdauer', 'cardio', 'kardio', 'endurance'], weights = ['kraft', 'krafttraining', 'kraftsport', 'gewichte', 'hantel', 'hanteln', 'strength', 'weights', 'weightlifting'];
const folded = (id: string, sizes: (s: ItemSize, to: boolean) => ItemSize): ItemType['resized'] => (s, from, to) => (from[id] === to[id] ? s : sizes(s, to[id] === true));
/** Another form comes in its own size, unless the person has given this one a size of their own. */
const reformed = (sizes: Record<string, ItemSize>) => (s: ItemSize, from: Params, to: Params): ItemSize =>
    (from.form !== to.form && same(s, sizes[String(from.form)] ?? s) ? sizes[String(to.form)] ?? s : s);

export const fitness: ItemType[] = [
    {
        id: 'rowing-machine', category: 'living', mount: 'floor', name: {de: 'Rudergerät', en: 'Rowing machine'},
        keywords: [...KEYS, ...cardio, 'rudern', 'rudermaschine', 'ruderergometer', 'ruderbank', 'rower', 'rowing', 'row'],
        size: {w: 0.52, d: 2.1, h: 0.9}, min: {w: 0.42, d: 0.7, h: 0.7}, max: {w: 0.7, d: 2.5, h: 2.5},
        params: [flag('upright', 'Hochkant abgestellt', 'Stored upright'), ROOM],
        // standing on its end it is as high as it was long
        resized: folded('upright', s => ({w: s.w, d: s.h, h: s.d})), silent: p => (p.upright === true ? ['room'] : []),
        facts: (s, p) => (p.upright === true ? [] : [roomFact(s.w + 2 * ROW_BESIDE, s.d + ROW_BEHIND)]),
        slots: [FRAME, slot('rail', 'Schiene', 'Rail', metal('aluminium')), CASE, slot('seat', 'Sitz', 'Seat', plastic('#1b1c1e', 'matt')), GRIPS],
        build: (s, p) => rowingMachine(s, p).parts(), symbol: rowingSymbol,
    },
    {
        id: 'treadmill', category: 'living', mount: 'floor', name: {de: 'Laufband', en: 'Treadmill'},
        keywords: [...KEYS, ...cardio, 'laufen', 'joggen', 'walking', 'laufbänder', 'running', 'run', 'jogging'],
        size: {w: 0.86, d: 1.85, h: 1.42}, min: {w: 0.65, d: 0.85, h: 1.1}, max: {w: 1.05, d: 2.3, h: 2},
        params: [flag('folded', 'Zusammengeklappt', 'Folded up'), ROOM],
        resized: folded('folded', (s, to) => (to ? {w: s.w, d: mm(Math.max(0.85, s.h - BASE)), h: mm(s.d - TIP)} : {w: s.w, d: mm(s.h + TIP), h: mm(s.d + BASE)})), silent: p => (p.folded === true ? ['room'] : []),
        facts: (s, p) => {
            const {Ld, belt} = millOf(s, p);
            return [fact('belt', 'Lauffläche', 'Running surface', metres(Ld - 0.12, belt)), ...(p.folded === true ? [] : [roomFact(s.w + 2 * RUN_BESIDE, s.d + RUN_BEHIND)])];
        },
        slots: [FRAME, CASE, slot('belt', 'Laufgurt', 'Belt', plain('rubber', '#1a1a1b')), GRIPS],
        build: (s, p) => treadmill(s, p).parts(), symbol: treadmillSymbol,
    },
    {
        id: 'exercise-bike', category: 'living', mount: 'floor', name: {de: 'Heimtrainer', en: 'Exercise bike'}, kinds: true,
        keywords: [...KEYS, ...cardio, 'ergometer', 'fahrradergometer', 'fahrradtrainer', 'fahrrad', 'indoor cycle', 'indoorcycle', 'indoor bike', 'speedbike', 'spinning', 'radfahren', 'hometrainer', 'stationary bike', 'bike', 'cycling'],
        size: UPRIGHT, min: {w: 0.48, d: 0.85, h: 1.05}, max: {w: 0.7, d: 1.4, h: 1.6},
        sizes: [{label: {de: 'Heimtrainer', en: 'Upright bike'}, size: UPRIGHT, params: {form: 'upright'}}, {label: {de: 'Indoor-Cycle', en: 'Indoor cycle'}, size: CYCLE, params: {form: 'cycle'}}],
        params: [choice('form', 'Bauart', 'Kind', [['upright', 'Heimtrainer, Schwungrad verkleidet', 'Upright, flywheel enclosed'], ['cycle', 'Indoor-Cycle, Schwungrad offen', 'Indoor cycle, open flywheel']]), ROOM],
        resized: reformed({upright: UPRIGHT, cycle: CYCLE}), facts: s => [roomFact(s.w + 2 * FREE, s.d + FREE)],
        slots: [FRAME, CASE, slot('saddle', 'Sattel', 'Saddle', leather('#1b1b1d')), STEEL, GRIPS],
        build: (s, p) => exerciseBike(s, p).parts(), symbol: bikeSymbol,
    },
    {
        id: 'cross-trainer', category: 'living', mount: 'floor', name: {de: 'Crosstrainer', en: 'Cross trainer'},
        keywords: [...KEYS, ...cardio, 'heimtrainer', 'ellipsentrainer', 'elliptical', 'stepper', 'cross-trainer'],
        size: {w: 0.66, d: 1.56, h: 1.64}, min: {w: 0.55, d: 1.25, h: 1.45}, max: {w: 0.8, d: 1.9, h: 1.85},
        params: [ROOM], facts: s => [roomFact(s.w + 2 * FREE, s.d + FREE)],
        slots: [FRAME, CASE, slot('pedals', 'Trittflächen', 'Foot plates', plastic('#1b1c1e', 'matt')), STEEL, GRIPS],
        build: s => crossTrainer(s).parts(), symbol: crossSymbol,
    },
    {
        id: 'weight-bench', category: 'living', mount: 'floor', name: {de: 'Hantelbank', en: 'Weight bench'},
        keywords: [...KEYS, ...weights, 'bankdrücken', 'bankdruecken', 'drückerbank', 'flachbank', 'schrägbank', 'schraegbank', 'trainingsbank', 'langhantel', 'hantelablage', 'bench press', 'barbell', 'incline bench'],
        size: BENCH, min: {w: 0.4, d: 1.1, h: 0.38}, max: {w: BAR, d: 1.5, h: 1.45},
        params: [
            {id: 'back', label: {de: 'Rückenlehne', en: 'Backrest'}, type: 'number', default: 0, min: 0, max: 85, step: 5, unit: '°'},
            flag('rack', 'Ablage mit Langhantel', 'Rack with barbell'), PLATE_PARAM, ROOM,
        ],
        silent: p => (p.rack === true ? [] : ['plates']),
        // with the rack it is as wide as the barbell; its height is that of the seat and what stands over it
        resized: (s, from, to) => ({w: from.rack === to.rack ? s.w : to.rack === true ? BAR : BENCH.w, d: s.d, h: mm(s.h - riseOf(s.d, from) + riseOf(s.d, to))}),
        facts: (s, p) => {
            const {seat, pad} = benchOf(s, p), height = `${seat.toFixed(2)} m`;
            return [fact('seat', 'Sitzhöhe', 'Seat height', {de: height.replace('.', ','), en: height}), ...(p.rack === true ? [loadFact(p), roomFact(s.w + 2 * LOAD, s.d + BEFORE)] : [roomFact(pad + 2 * ARMS + 0.3, s.d + BEFORE)])];
        },
        slots: [FRAME, PAD, STEEL, PLATES],
        build: (s, p) => weightBench(s, p).parts(), symbol: benchSymbol,
    },
    {
        id: 'power-rack', category: 'living', mount: 'floor', name: {de: 'Power-Rack', en: 'Power rack'}, kinds: true,
        keywords: [...KEYS, ...weights, 'kniebeugenständer', 'kniebeugenstaender', 'kniebeuge', 'squat rack', 'squat stand', 'powerrack', 'käfig', 'kraftstation', 'langhantel', 'langhantelständer', 'klimmzugstange', 'klimmzug', 'barbell', 'rack', 'cage', 'pull-up bar', 'chin-up'],
        size: RACK, min: {w: 1, d: 1, h: 1.6}, max: {w: 2.4, d: 1.8, h: 2.45},
        sizes: [{label: {de: 'Power-Rack', en: 'Power rack'}, size: RACK, params: {form: 'rack'}}, {label: {de: 'Kniebeugenständer', en: 'Squat stand'}, size: STAND, params: {form: 'stand'}}],
        params: [choice('form', 'Bauart', 'Kind', [['rack', 'Power-Rack, vier Pfosten', 'Power rack, four posts'], ['stand', 'Kniebeugenständer, zwei Pfosten', 'Squat stand, two posts']]), flag('bar', 'Langhantel', 'Barbell', true), PLATE_PARAM, ROOM],
        silent: p => (p.bar === false ? ['plates'] : []),
        resized: (s, from, to) => {
            const r = reformed({rack: RACK, stand: STAND})(s, from, to);
            return from.bar === to.bar ? r : {...r, w: to.bar === false ? cageOf(r.w, from) : BAR};
        },
        facts: (s, p) => [...(p.bar === false ? [] : [loadFact(p)]), roomFact(Math.max(s.w, BAR) + 2 * LOAD, s.d + (p.form === 'stand' ? 1 : 0.5))],
        slots: [FRAME, STEEL, PLATES, GRIPS],
        build: (s, p) => powerRack(s, p).parts(), symbol: rackSymbol,
    },
    {
        id: 'dumbbell-rack', category: 'living', mount: 'floor', snapBack: true, name: {de: 'Hantelständer', en: 'Dumbbell rack'},
        keywords: [...KEYS, ...weights, 'kurzhantel', 'kurzhanteln', 'hantelset', 'hantelablage', 'hantelregal', 'kettlebell', 'kettlebells', 'kugelhantel', 'kugelhanteln', 'dumbbell', 'dumbbells', 'free weights'],
        size: {w: 1.1, d: 0.55, h: 0.9}, min: {w: 0.5, d: 0.48, h: 0.75}, max: {w: 2, d: 0.7, h: 1.1},
        params: [flag('dumbbells', 'Kurzhanteln', 'Dumbbells', true), flag('kettlebells', 'Kettlebells unten', 'Kettlebells below', true)],
        slots: [FRAME, slot('dumbbells', 'Hanteln', 'Weights', plain('rubber', '#1f1f21')), STEEL],
        build: (s, p) => dumbbellRack(s, p).parts(), symbol: dumbbellSymbol,
    },
    {
        id: 'wall-bars', category: 'living', mount: 'wall', elevation: 0, backStays: true, name: {de: 'Sprossenwand', en: 'Wall bars'},
        keywords: [...KEYS, 'sprossen', 'turnwand', 'kletterwand', 'gymnastik', 'turnen', 'klimmzugstange', 'klimmzug', 'klimmzüge', 'stall bars', 'swedish ladder', 'gymnastics', 'pull-up bar', 'chin-up'],
        size: {w: 0.9, d: 0.16, h: 2.3}, min: {w: 0.6, d: 0.12, h: 1.6}, max: {w: 1.3, d: 0.95, h: 2.8},
        params: [flag('bar', 'Klimmzugstange obenauf', 'Pull-up bar on top'), ROOM],
        resized: folded('bar', (s, to) => ({...s, d: mm(to ? s.d + PULL : Math.max(0.12, s.d - PULL))})), facts: s => [roomFact(s.w + 0.4, s.d + HANG)],
        slots: [slot('frame', 'Wangen', 'Sides', wood('beech')), slot('rungs', 'Sprossen', 'Rungs', wood('beech')), STEEL, GRIPS],
        build: (s, p) => wallBars(s, p).parts(), symbol: wallBarsSymbol,
    },
    {
        id: 'punch-bag', category: 'living', mount: 'ceiling', hangs: true, name: {de: 'Boxsack', en: 'Punch bag'},
        keywords: [...KEYS, 'boxen', 'sandsack', 'kickboxen', 'kampfsport', 'boxing', 'punching bag', 'heavy bag', 'martial arts'],
        size: {w: 0.35, d: 0.35, h: 1.65}, min: {w: 0.25, d: 0.25, h: 1}, max: {w: 0.5, d: 0.5, h: 2.5},
        sizes: [[100, 0.33], [120, 0.35], [150, 0.35], [180, 0.36]].map(([cm, w]) => ({label: {de: `Sack ${cm} cm`, en: `Bag ${cm} cm`}, size: {w: w!, d: w!, h: mm(cm! / 100 + CHAINS)}})),
        params: [ROOM],
        facts: s => {
            const long = `${(s.h - CHAINS).toFixed(2)} m`;
            return [fact('bag', 'Länge des Sacks', 'Length of the bag', {de: long.replace('.', ','), en: long}), roomFact(s.w + 2 * ROUND, s.d + 2 * ROUND)];
        },
        slots: [slot('bag', 'Sack', 'Bag', leather('#1d1d1f')), slot('straps', 'Gurte', 'Straps', fabric('#101011', 'smooth')), slot('steel', 'Ketten', 'Chains', CHROME)],
        build: s => punchBag(s).parts(),
        symbol: (s, p) => {
            const plan = new Plan().body(ellipsePath(0, 0, s.w / 2, s.d / 2)).line(ellipsePath(0, 0, 0.05));
            return (p.room ? plan.dash(ellipsePath(0, 0, s.w / 2 + ROUND, s.d / 2 + ROUND)) : plan).paths;
        },
    },
    {
        id: 'exercise-mat', category: 'living', mount: 'floor', name: {de: 'Trainingsmatte', en: 'Exercise mat'},
        keywords: [...KEYS, 'gymnastikmatte', 'yogamatte', 'yoga', 'turnmatte', 'bodenmatte', 'fitnessmatte', 'sportmatte', 'pilates', 'matte', 'yoga mat', 'gym mat', 'floor mat'],
        size: {w: 0.61, d: 1.83, h: 0.006}, min: {w: 0.4, d: 0.8, h: 0.003}, max: {w: 2.5, d: 4, h: 0.1},
        sizes: [
            {label: {de: 'Yogamatte 183 × 61', en: 'Yoga mat 183 × 61'}, size: {w: 0.61, d: 1.83, h: 0.006}}, {label: {de: 'Gymnastikmatte 190 × 80', en: 'Gym mat 190 × 80'}, size: {w: 0.8, d: 1.9, h: 0.015}},
            {label: {de: 'Bodenmatte 200 × 100', en: 'Floor mat 200 × 100'}, size: {w: 1, d: 2, h: 0.04}},
        ],
        slots: [slot('mat', 'Matte', 'Mat', plain('rubber', '#4a6f8a'))],
        build: s => mat(s).parts(), symbol: s => new Plan().soft(rectPath(0, 0, s.w, s.d, Math.min(0.02, s.w / 4))).paths,
    },
];

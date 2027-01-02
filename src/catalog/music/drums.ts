// A drum kit as a drummer sets it up: the bass drum in the middle with its pedal, the toms on it, snare and hi-hat to the left, the floor
// tom and the ride to the right, a stool behind. The drums have the sizes they are sold in, by their diameter and depth in inches.
//
// The kit looks to the front (+z) with the bass drum's head; the drummer sits behind it. His left is +x.
import {Model, ellipsePath, linePath, plastic, rectPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Params, PlanPath} from '../types.ts';
import {fitted, remembered} from './skin.ts';
import type {Fitted} from './skin.ts';

const INCH = 0.0254, rad = Math.PI / 180;
const RUBBER = plastic('#141415', 'matt'), FELT = plastic('#d8d2c4', 'matt');

/** a drum by its diameter and depth in inches, and where the middle of its upper head is */
type Placed = [diameter: number, depth: number, x: number, y: number, z: number];
/** a cymbal by its diameter in inches, its middle, and where its stand has its foot */
type Cymbal = [diameter: number, x: number, y: number, z: number, footX: number, footZ: number];
export interface Kit {
    /** the bass drum: diameter, depth, and where it stands across the kit */
    bass: [number, number, number];
    toms: Placed[]; floor: Placed; snare: Placed;
    hat: [diameter: number, x: number, y: number, z: number];
    cymbals: Cymbal[];
    stool: P2;
}
export const KITS: Record<string, Kit> = {
    // 22" bass drum, toms of 10" and 12", a floor tom of 16", crash and ride
    standard: {
        bass: [22, 16, -0.1], toms: [[10, 8, 0.07, 0.84, 0.1], [12, 9, -0.27, 0.84, 0.09]], floor: [16, 16, -0.6, 0.64, -0.33], snare: [14, 5.5, 0.2, 0.63, -0.26], hat: [14, 0.56, 0.87, -0.2],
        cymbals: [[16, 0.4, 1.2, 0.3, 0.44, 0.36], [20, -0.64, 1.02, 0.1, -0.74, 0.16]], stool: [0.1, -0.7],
    },
    // 18" bass drum, one tom of 12", a floor tom of 14", one cymbal: what fits a small room and a small car
    compact: {
        bass: [18, 14, -0.08], toms: [[12, 8, -0.04, 0.75, 0.09]], floor: [14, 14, -0.5, 0.62, -0.3], snare: [14, 5, 0.18, 0.62, -0.24], hat: [14, 0.5, 0.86, -0.18],
        cymbals: [[18, -0.52, 1, 0.1, -0.62, 0.14]], stool: [0.08, -0.66],
    },
};

/** A drum standing on its lower head at the origin: shell, two heads, two hoops, and lugs from hoop to hoop. */
function drum(m: Model, r: number, depth: number, lugs: number, o: {wood?: boolean; seg?: number} = {}): void {
    const seg = o.seg ?? 28, hoop = o.wood ? 0.038 : 0.022, out = o.wood ? 0.012 : 0.008, rims = m.slot(o.wood ? 'shell' : 'hardware');
    m.slot('shell').lathe([0, 0, 0], [[r, hoop * 0.5], [r, depth - hoop * 0.5]], {seg});
    m.slot('heads').lathe([0, 0, 0], [[r - 0.002, depth - 0.003], [0, depth - 0.003]], {seg}).lathe([0, 0, 0], [[0, 0.003], [r - 0.002, 0.003]], {seg});
    for (const [y, k] of [[depth, -1], [0, 1]] as const) rims.lathe([0, 0, 0], [[r + out, y + k * hoop], [r + out, y], [r - 0.003, y], [r - 0.003, y + k * 0.004]].map(([q, v]): P2 => [q!, v!])[k < 0 ? 'slice' : 'toReversed'](), {seg, crease: 40});
    for (let i = 0; i < lugs; i++) {
        const a = (i + 0.5) * 360 / lugs;
        m.slot('hardware').box([(r + 0.006) * Math.cos(a * rad), hoop * 0.6, (r + 0.006) * Math.sin(a * rad)], [0.016, depth - hoop * 1.2, 0.012], {turn: a + 90, r: 0});
    }
}
/** A cymbal lying on its edge's plane at the origin, its cup up. */
function cymbal(m: Model, r: number): void {
    const d = r * 0.1, cup = r * 0.22, high = r * 0.1 + 0.008, t = 0.0016;
    m.slot('cymbals').lathe([0, 0, 0], [[r, 0], [r * 0.62, d * 0.5], [cup, d], [cup * 0.55, d + high * 0.8], [0.005, d + high], [0.005, d + high - t], [cup, d - t], [r - 0.003, -0.0004], [r, 0]], {seg: 24, crease: 35});
}
/** Three legs and a shaft in two pieces up to `top`; what it carries sits there. */
function tripod(m: Model, x: number, z: number, top: number, reach: number, o: {hub?: number; turn?: number} = {}): V3[] {
    const hw = m.slot('hardware'), hub = o.hub ?? Math.min(0.3, top * 0.45), feet: V3[] = [];
    for (let i = 0; i < 3; i++) {
        const a = ((o.turn ?? 90) + i * 120) * rad, foot: V3 = [x + reach * Math.cos(a), 0.012, z + reach * Math.sin(a)];
        hw.tube([[x, hub, z], foot], 0.008, {sides: 6}).tube([[x, hub * 0.38, z], [x + reach * 0.55 * Math.cos(a), hub * 0.47, z + reach * 0.55 * Math.sin(a)]], 0.005, {sides: 5});
        m.slot('rubber', {finish: RUBBER}).sphere([foot[0], 0, foot[2]], 0.014, {seg: 6});
        feet.push(foot);
    }
    const low = Math.min(top - 0.02, Math.max(hub + 0.04, top * 0.62));
    hw.cylinder([x, hub * 0.3, z], 0.0125, low - hub * 0.3, {seg: 8, edge: 0}).cylinder([x, low - 0.01, z], 0.009, top - low + 0.01, {seg: 8, edge: 0}).cylinder([x, low - 0.02, z], 0.017, 0.03, {seg: 8, edge: 0.003});
    return feet;
}
/** A pedal: its heel at `at`, its toe `long` further to the front, where two posts carry the axle. */
function pedal(m: Model, at: V3, long: number): void {
    const hw = m.slot('hardware'), [x, , z] = at;
    hw.box([x, 0, z + long / 2], [0.1, 0.006, long], {r: 0});
    hw.bar([[x, 0.02, z + 0.01], [x, 0.075, z + long - 0.05]], 0.08, 0.008);
    for (const k of [-1, 1]) hw.cylinder([x + k * 0.052, 0, z + long - 0.03], 0.007, 0.2, {seg: 6, edge: 0});
    hw.cylinder([x - 0.058, 0.19, z + long - 0.03], 0.006, 0.116, {roll: 90, seg: 6, edge: 0}).bar([[x, 0.078, z + long - 0.055], [x, 0.185, z + long - 0.035]], 0.014, 0.004);
}

interface Made { fit: Fitted; symbol: PlanPath[] }
function make(p: Params): Made {
    const kit = KITS[String(p.kit)] ?? KITS.standard!, m = new Model(), left = p.left === true, hw = m.slot('hardware'), rubber = m.slot('rubber', {finish: RUBBER});
    const circles: [PlanPath['style'], number, number, number][] = [], lines: P2[][] = [], boxes: [number, number, number, number][] = [];
    /** a drum whose upper head has its middle at `top`, leaning to the drummer by `tilt` */
    const hung = (d: Placed, tilt: number, lugs: number): {r: number; depth: number; top: V3} => {
        const r = d[0] * INCH / 2, depth = d[1] * INCH, top: V3 = [d[2], d[3], d[4]];
        m.group({at: top, tilt}, () => m.group({at: [0, -depth, 0]}, () => drum(m, r, depth, lugs)));
        circles.push(['body', top[0], top[2] + depth * Math.sin(tilt * rad) / 2, r + 0.008]);
        return {r, depth, top};
    };
    m.group({mirror: left}, () => {
        // the bass drum lies: its batter head to the drummer, spurs in front keep it from rolling
        const br = kit.bass[0] * INCH / 2, bd = kit.bass[1] * INCH, bx = kit.bass[2], cy = br + 0.014;
        m.group({at: [bx, cy, bd], tilt: 90}, () => drum(m, br, bd, 8, {wood: true, seg: 36}));
        boxes.push([bx, bd / 2, 2 * br + 0.024, bd]);
        for (const k of [-1, 1]) {
            const foot: V3 = [bx + k * (br + 0.13), 0.01, bd + 0.05];
            hw.tube([[bx + k * br * 0.96, cy - br * 0.22, bd - 0.1], foot], 0.007, {sides: 6});
            rubber.sphere([foot[0], 0, foot[2]], 0.013, {seg: 6});
            lines.push([[bx + k * br, bd - 0.1], [foot[0], foot[2]]]);
        }
        pedal(m, [bx, 0, -0.29], 0.3);
        boxes.push([bx, -0.14, 0.1, 0.3]);
        // the beater waits a hand's breadth before the head
        hw.tube([[bx, 0.19, -0.02], [bx, cy - 0.02, -0.075]], 0.004, {sides: 5});
        m.slot('felt', {finish: FELT}).cylinder([bx, cy - 0.02, -0.1], 0.024, 0.045, {tilt: -90, seg: 10});

        // the toms hang on a post that stands on the bass drum
        const post: V3 = [bx + (kit.toms.length > 1 ? 0 : 0.1), cy + br, bd * 0.42], high = kit.toms[0]![3] - 0.13;
        hw.cylinder([post[0], post[1] - 0.01, post[2]], 0.011, high - post[1] + 0.01, {seg: 8, edge: 0}).box([post[0], post[1] - 0.004, post[2]], [0.07, 0.014, 0.05], {r: 0.003});
        for (const t of kit.toms) {
            const {r, depth, top} = hung(t, 20, 6), hold: V3 = [top[0] + Math.sign(post[0] - top[0] || 1) * r * 0.6, top[1] - depth * 0.55, top[2] + depth * 0.32];
            hw.tube([[post[0], high, post[2]], [hold[0], high, post[2]], hold], 0.007, {sides: 6});
        }
        // the floor tom on three legs
        const f = hung(kit.floor, 0, 8);
        for (let i = 0; i < 3; i++) {
            const a = (30 + i * 120) * rad, c = Math.cos(a), s = Math.sin(a), q = f.r + 0.02;
            hw.tube([[f.top[0] + q * c, f.top[1] - 0.1, f.top[2] + q * s], [f.top[0] + q * c, 0.14, f.top[2] + q * s], [f.top[0] + (q + 0.05) * c, 0.012, f.top[2] + (q + 0.05) * s]], 0.006, {sides: 6});
            hw.box([f.top[0] + (q - 0.008) * c, f.top[1] - f.depth * 0.62, f.top[2] + (q - 0.008) * s], [0.03, 0.05, 0.022], {turn: a / rad + 90, r: 0.002});
            rubber.sphere([f.top[0] + (q + 0.05) * c, 0, f.top[2] + (q + 0.05) * s], 0.014, {seg: 6});
        }
        // the snare in the basket of its stand, a little towards the drummer
        const sn = hung(kit.snare, 5, 8), under = sn.top[1] - sn.depth - 0.012;
        lines.push(...tripod(m, sn.top[0], sn.top[2], under - 0.04, 0.2, {turn: 30}).map((q): P2[] => [[sn.top[0], sn.top[2]], [q[0], q[2]]]));
        for (let i = 0; i < 3; i++) {
            const a = (90 + i * 120) * rad, c = Math.cos(a), s = Math.sin(a), q = sn.r + 0.004;
            hw.tube([[sn.top[0], under - 0.05, sn.top[2]], [sn.top[0] + q * c, under + 0.004 - q * s * 0.087, sn.top[2] + q * s], [sn.top[0] + q * c, under + 0.03 - q * s * 0.087, sn.top[2] + q * s]], 0.006, {sides: 6});
        }
        if (p.sticks !== false) m.group({at: sn.top, tilt: 5}, () => {
            for (const [a, b] of [[[-0.15, -0.05], [0.16, 0.12]], [[-0.13, 0.1], [0.15, -0.14]]] as [P2, P2][]) m.slot('sticks').tube([[a[0], 0.008, a[1]], [b[0], 0.008, b[1]]], 0.0075, {sides: 6, scale: t => 1 - 0.5 * t * t});
        });
        lines.push([[sn.top[0] - 0.15, sn.top[2] - 0.05], [sn.top[0] + 0.16, sn.top[2] + 0.12]], [[sn.top[0] - 0.13, sn.top[2] + 0.1], [sn.top[0] + 0.15, sn.top[2] - 0.14]]);

        // the hi-hat: two cymbals on a rod that a pedal pulls
        const [hd, hx, hy, hz] = kit.hat, hr = hd * INCH / 2;
        lines.push(...tripod(m, hx, hz, hy - 0.03, 0.22, {turn: -90, hub: 0.28}).map((q): P2[] => [[hx, hz], [q[0], q[2]]]));
        m.group({at: [hx, hy, hz], tilt: 180}, () => cymbal(m, hr));
        m.group({at: [hx, hy + 0.012, hz]}, () => cymbal(m, hr));
        hw.cylinder([hx, hy - 0.04, hz], 0.0035, 0.16, {seg: 6, edge: 0}).cylinder([hx, hy + 0.048, hz], 0.012, 0.022, {seg: 8});
        pedal(m, [hx, 0, hz - 0.33], 0.3);
        circles.push(['line', hx, hz, hr]);
        boxes.push([hx, hz - 0.18, 0.1, 0.3]);

        // the cymbals on stands of their own, leaning to the drummer
        for (const [d, x, y, z, fx, fz] of kit.cymbals) {
            const r = d * INCH / 2, elbow: V3 = [fx, y - 0.16, fz];
            lines.push(...tripod(m, fx, fz, elbow[1], 0.24, {turn: fx < x ? 150 : 30}).map((q): P2[] => [[fx, fz], [q[0], q[2]]]));
            // an arm from the stand's top out to where the cymbal hangs
            hw.tube([elbow, [x, y - 0.012, z]], 0.006, {sides: 6}).cylinder([fx, elbow[1] - 0.02, fz], 0.016, 0.04, {seg: 8, edge: 0.003});
            m.group({at: [x, y, z], tilt: 14}, () => {
                cymbal(m, r);
                m.slot('felt', {finish: FELT}).cylinder([0, r * 0.2, 0], 0.018, 0.012, {seg: 8});
                hw.cylinder([0, -0.02, 0], 0.0035, r * 0.2 + 0.055, {seg: 6, edge: 0});
            });
            circles.push(['line', x, z, r]);
            lines.push([[fx, fz], [x, z]]);
        }
        // the stool
        const [sx, sz] = kit.stool;
        lines.push(...tripod(m, sx, sz, 0.46, 0.23, {turn: 90, hub: 0.24}).map((q): P2[] => [[sx, sz], [q[0], q[2]]]));
        m.slot('seat').cylinder([sx, 0.45, sz], 0.165, 0.075, {seg: 24, edge: 0.022});
        circles.push(['soft', sx, sz, 0.165]);
    });
    const fit = fitted(m.parts()), k = left ? -1 : 1, plan: PlanPath[] = [];
    const X = (x: number): number => k * x + fit.shift[0], Z = (z: number): number => z + fit.shift[2];
    for (const [x, z, w, d] of boxes) plan.push({style: 'body', d: rectPath(X(x), Z(z), w, d, 0.01)});
    for (const line of lines) plan.push({style: 'line', d: linePath(...line.map(([x, z]): P2 => [X(x), Z(z)]))});
    for (const style of ['soft', 'body', 'line'] as const) for (const [s, x, z, r] of circles) if (s === style) plan.push({style, d: ellipsePath(X(x), Z(z), r)});
    return {fit, symbol: plan};
}
const known = remembered(make);
export const drumKit = (p: Params): Made => known({kit: p.kit ?? 'standard', left: p.left === true, sticks: p.sticks !== false});

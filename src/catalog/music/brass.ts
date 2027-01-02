// Trumpet and trombone. Their tubes run as they do in the real thing: a trumpet's from the mouthpiece along the top to the tuning slide in
// front, back below into the third valve, out of the first and round the bow behind into the bell; a trombone's down the slide and back,
// then over the tuning bow behind the player's head into the bell.
//
// An instrument is made as it stands on a peg in its bell: y from the bell's rim upwards (`along` counts the other way, from the
// mouthpiece's end), x across it (`side`), z towards the valves' buttons (`up`).
import {Model, linePath, plastic, polyPath} from '../kit/index.ts';
import type {GroupPose, P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Params, PlanPath} from '../types.ts';
import {boundsOf, fitted, remembered, through} from './skin.ts';
import type {Fitted} from './skin.ts';

const rad = Math.PI / 180;
const PEARL = plastic('#efe9dc', 'high'), RUBBER = plastic('#151516', 'matt');
/** What the plan draws of an instrument: lines along its tubes, outlines of bell and valves, where it is made. */
type Drawn = [style: PlanPath['style'], pts: V3[], closed: boolean];

/** Half a circle of tube: from `from` round `mid` in the plane of `from`, `mid` and `to`, which lies opposite. */
function bow(from: V3, to: V3, out: V3, n = 8): V3[] {
    const mid: V3 = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], a: V3 = [from[0] - mid[0], from[1] - mid[1], from[2] - mid[2]];
    const r = Math.hypot(...a), l = Math.hypot(...out) || 1;
    return Array.from({length: n + 1}, (_, i): V3 => {
        const t = Math.PI * i / n, c = Math.cos(t), s = Math.sin(t) * r / l;
        return [mid[0] + a[0] * c + out[0] * s, mid[1] + a[1] * c + out[1] * s, mid[2] + a[2] * c + out[2] * s];
    });
}
/** A bell that opens downwards at the origin: its outside by (height over the rim, radius), its inside as far as one looks into it. */
function bell(m: Model, at: V3, flare: readonly P2[], depth: number, seg: number): void {
    const inner = flare.filter(([h]) => h <= depth).toReversed().map(([h, r]): P2 => [Math.max(0.001, r - 0.0012), h + 0.0008]);
    m.slot('brass').lathe(at, [...flare.map(([h, r]): P2 => [r, h]), [0, inner[0]![1]], ...inner, [flare[0]![1], 0]], {seg, crease: 50});
}
/** A mouthpiece whose rim is at `at`, its shank pointing down. */
function mouthpiece(m: Model, at: V3, rim: number, length: number): void {
    const k = rim / 0.0138, y = (v: number): number => v * length / 0.09;
    m.slot('trim').lathe([at[0], at[1] - length, at[2]], [[0.0048 * k, 0], [0.0058 * k, y(0.045)], [0.0064 * k, y(0.058)], [0.009 * k, y(0.064)], [0.0125 * k, y(0.07)], [rim, y(0.08)], [rim, y(0.087)], [rim * 0.95, y(0.09)],
        [rim * 0.62, y(0.09)], [rim * 0.58, y(0.084)], [0.002, y(0.072)]], {seg: 12, crease: 50});
}
/** A stand: three legs, a shaft, and a peg the bell sits on, whose rim is then at the height `rim`. */
function pegStand(m: Model, rim: number, reach: number, peg: [radius: number, height: number], drawn: Drawn[]): void {
    // slimmer than the bell all the way up: it carries the bell on its felt, and never comes through the brass
    const st = m.slot('stand'), hub = Math.min(0.09, rim * 0.5);
    for (let i = 0; i < 3; i++) {
        const a = (90 + i * 120) * rad, foot: V3 = [reach * Math.cos(a), 0.008, reach * Math.sin(a)];
        st.tube([[0, hub, 0], foot], Math.max(0.006, reach * 0.034), {sides: 6});
        m.slot('pads').sphere([foot[0], 0, foot[2]], Math.max(0.009, reach * 0.05), {seg: 8});
        drawn.push(['line', [[0, 0, 0], [foot[0], 0, foot[2]]], false]);
    }
    st.cylinder([0, hub - 0.015, 0], Math.max(0.012, reach * 0.06), rim - hub + 0.015, {seg: 10, edge: 0});
    // the peg is felted where the bell lies on it
    m.slot('pads').cylinder([0, rim - 0.004, 0], peg[0], peg[1], {top: peg[0] * 0.19, seg: 16, edge: 0.003});
}

/* ---------- trumpet ---------- */

const T_LEN = 0.48, T_TOP = 0.115, T_LOW = 0.03, T_LEAD = 0.026, T_BELL = -0.026, VALVES = [0.215, 0.25, 0.285];
const T_FLARE: P2[] = [[0, 0.0615], [0.006, 0.05], [0.015, 0.0395], [0.03, 0.03], [0.05, 0.0235], [0.08, 0.0185], [0.12, 0.0148], [0.17, 0.012], [0.23, 0.01], [0.3, 0.0085], [0.36, 0.0075]];
function trumpet(m: Model, drawn: Drawn[]): void {
    const p = (along: number, side: number, up: number): V3 => [side - T_BELL, T_LEN - along, up - T_TOP], brass = m.slot('brass'), trim = m.slot('trim');
    const tube = (path: V3[], r: number, o: {scale?: (t: number) => number} = {}): void => {
        brass.tube(path, r, {sides: 8, ...o});
        drawn.push(['line', path, false]);
    };
    bell(m, p(T_LEN, T_BELL, T_TOP), T_FLARE, 0.13, 24);
    // out of the first valve backwards, round the bow, and forwards into the bell
    tube([...bow(p(0.12, T_BELL, T_TOP), p(0.12, T_BELL, T_LOW), [0, 1, 0]), p(0.19, T_BELL, T_LOW), p(0.207, -0.02, T_LOW), p(0.215, -0.012, T_LOW)], 0.0075, {scale: t => 1 - 0.2 * t});
    // the leadpipe, the tuning slide in front, and back into the third valve
    tube([p(0.058, T_LEAD, T_TOP), p(0.4, T_LEAD, T_TOP), ...bow(p(0.4, T_LEAD, T_TOP), p(0.4, T_LEAD, T_LOW), [0, -1, 0]).slice(1), p(0.31, T_LEAD, T_LOW), p(0.293, 0.02, T_LOW), p(0.285, 0.012, T_LOW)], 0.0058);
    trim.cylinder(p(0.095, T_LEAD, T_TOP), 0.0078, 0.04, {seg: 10});
    for (const [up, from] of [[T_TOP, 0.345], [T_LOW, 0.345]] as const) trim.cylinder(p(from, T_LEAD, up), 0.0072, 0.02, {seg: 10});
    mouthpiece(m, p(0, T_LEAD, T_TOP), 0.0138, 0.088);
    // the valves: casings with caps, stems and buttons
    VALVES.forEach(at => {
        brass.cylinder(p(at, 0, 0.004), 0.0165, 0.122, {tilt: -90, seg: 14, edge: 0.001});
        trim.cylinder(p(at, 0, -0.004), 0.0178, 0.01, {tilt: -90, seg: 14, edge: 0}).cylinder(p(at, 0, 0.124), 0.0178, 0.011, {tilt: -90, seg: 14, edge: 0});
        trim.cylinder(p(at, 0, 0.135), 0.0032, 0.03, {tilt: -90, seg: 6, edge: 0}).cylinder(p(at, 0, 0.163), 0.0115, 0.006, {tilt: -90, seg: 12, edge: 0});
        m.slot('pearl', {finish: PEARL}).cylinder(p(at, 0, 0.1685), 0.0085, 0.002, {tilt: -90, seg: 12, edge: 0});
        const box: P2[] = [[-0.0178, -0.004], [0.0178, -0.004], [0.0178, 0.171], [-0.0178, 0.171]];
        drawn.push(['body', box.map(([x, z]) => p(at, x, z)), true], ['body', box.map(([x, z]) => p(at + x, 0, z)), true]);
    });
    // their slides: the first backwards, the third forwards with its ring, the second out to the side
    tube([p(0.215, -0.013, 0.09), ...bow(p(0.152, -0.013, 0.09), p(0.152, -0.013, 0.055), [0, 1, 0], 6), p(0.215, -0.013, 0.055)], 0.0058);
    tube([p(0.285, 0.013, 0.09), ...bow(p(0.385, 0.013, 0.09), p(0.385, 0.013, 0.055), [0, -1, 0], 6), p(0.285, 0.013, 0.055)], 0.0058);
    tube([p(0.25, -0.012, 0.085), ...bow(p(0.25, -0.036, 0.085), p(0.25, -0.036, 0.06), [-1, 0, 0], 6), p(0.25, -0.012, 0.06)], 0.0055);
    brass.tube(Array.from({length: 9}, (_, i): V3 => p(0.345 + 0.011 * Math.cos(i * Math.PI / 4), 0.013, 0.107 + 0.011 * Math.sin(i * Math.PI / 4))), 0.0016, {sides: 5});
    brass.tube([p(0.2, -0.013, 0.09), p(0.185, -0.013, 0.1), p(0.19, -0.013, 0.112)], 0.0016, {sides: 5});
    // what holds leadpipe and bell together, and the hook for the little finger
    for (const at of [0.14, 0.355]) brass.tube([p(at, T_LEAD, T_TOP), p(at, T_BELL, T_TOP)], 0.0028, {sides: 6});
    brass.tube([p(0.305, T_LEAD, T_TOP + 0.005), p(0.31, T_LEAD, T_TOP + 0.022), p(0.325, T_LEAD, T_TOP + 0.026), p(0.335, T_LEAD, T_TOP + 0.018)], 0.0017, {sides: 5});
    const axis = p(T_LEN, T_BELL, T_TOP);
    drawn.push(['body', Array.from({length: 20}, (_, i): V3 => [axis[0] + 0.0615 * Math.cos(i * Math.PI / 10), 0, axis[2] + 0.0615 * Math.sin(i * Math.PI / 10)]), true]);
    drawn.push(['body', [...T_FLARE.map(([h, r]): V3 => [axis[0], h, axis[2] + r]), ...T_FLARE.toReversed().map(([h, r]): V3 => [axis[0], h, axis[2] - r])], true]);
    drawn.push(['line', [p(0, T_LEAD, T_TOP), p(0.06, T_LEAD, T_TOP)], false]);
}

/* ---------- trombone ---------- */

const B_LEN = 1.172, B_RIM = 0.56, B_BELL = -0.11, B_IN = 0.045, B_OUT = 0.14;
const B_FLARE: P2[] = [[0, 0.1025], [0.008, 0.085], [0.02, 0.066], [0.04, 0.049], [0.07, 0.037], [0.11, 0.029], [0.17, 0.0225], [0.25, 0.0175], [0.35, 0.0135], [0.475, 0.0105]];
function trombone(m: Model, drawn: Drawn[]): void {
    const p = (along: number, side: number, up = 0): V3 => [side - B_BELL, B_LEN - along, up], brass = m.slot('brass'), trim = m.slot('trim');
    const tube = (on: typeof brass, path: V3[], r: number, o: {scale?: (t: number) => number} = {}): void => {
        on.tube(path, r, {sides: 8, ...o});
        drawn.push(['line', path, false]);
    };
    bell(m, p(B_RIM, B_BELL), B_FLARE, 0.17, 32);
    // from the bell over the tuning bow and down to where the slide is put on
    tube(brass, [...bow(p(0.085, B_BELL), p(0.085, B_IN), [0, 1, 0], 10), p(0.39, B_IN)], 0.0105, {scale: t => 1 - 0.27 * Math.min(1, t * 1.6)});
    for (const side of [B_BELL, B_IN]) trim.cylinder(p(0.125, side), 0.0118, 0.03, {seg: 10});
    trim.cylinder(p(0.415, B_IN), 0.0105, 0.035, {seg: 10});
    // the slide: inner tubes that shine, outer ones that run on them, and the bow with its bumper at the end
    tube(trim, [p(0.39, B_IN), p(0.46, B_IN)], 0.0066);
    tube(trim, [p(0.4, B_OUT), p(0.46, B_OUT)], 0.0066);
    tube(brass, [p(0.45, B_OUT), p(1.11, B_OUT), ...bow(p(1.11, B_OUT), p(1.11, B_IN), [0, -1, 0], 10).slice(1), p(0.45, B_IN)], 0.0076);
    for (const side of [B_IN, B_OUT]) brass.cylinder(p(0.47, side), 0.0096, 0.024, {seg: 10});
    brass.tube([p(0.487, B_IN), p(0.487, B_OUT)], 0.006, {sides: 8}).tube([p(0.425, B_IN), p(0.425, B_OUT)], 0.0058, {sides: 8});
    m.slot('rubber', {finish: RUBBER}).cylinder(p(1.172, (B_IN + B_OUT) / 2), 0.007, 0.014, {seg: 8});
    trim.cylinder(p(0.405, B_OUT), 0.0095, 0.03, {seg: 10});
    mouthpiece(m, p(0.325, B_OUT), 0.0195, 0.08);
    // two stays between the bell and the tube beside it
    for (const [at, r] of [[0.2, 0.0125], [0.36, 0.0185]] as const) brass.tube([p(at, B_IN), p(at, B_BELL + r)], 0.004, {sides: 6});
    const axis = p(B_RIM, B_BELL);
    drawn.push(['body', Array.from({length: 24}, (_, i): V3 => [axis[0] + 0.1025 * Math.cos(i * Math.PI / 12), axis[1], 0.1025 * Math.sin(i * Math.PI / 12)]), true]);
    drawn.push(['body', [...B_FLARE.map(([h, r]): V3 => [axis[0] + r, axis[1] + h, 0]), ...B_FLARE.toReversed().map(([h, r]): V3 => [axis[0] - r, axis[1] + h, 0])], true]);
    drawn.push(['body', [...B_FLARE.map(([h, r]): V3 => [axis[0], axis[1] + h, r]), ...B_FLARE.toReversed().map(([h, r]): V3 => [axis[0], axis[1] + h, -r])], true]);
}

/* ---------- as they are kept ---------- */

export type BrassKind = 'trumpet' | 'trombone';
export type BrassKept = 'stand' | 'lying' | 'wall';
interface Kit { fit: Fitted; symbol: PlanPath[] }

function make(kind: BrassKind, kept: BrassKept): Kit {
    const m = new Model(), drawn: Drawn[] = [], own: Drawn[] = [];
    const build = kind === 'trumpet' ? trumpet : trombone;
    let poses: GroupPose[] = [{}];
    const laid = (turn: number): GroupPose[] => [{roll: -90}, {turn}], lower = (a: GroupPose[], b: GroupPose[]): GroupPose[] => (height(build, a) < height(build, b) ? a : b);
    if (kept === 'stand') {
        // a trombone's slide reaches far below its bell: the peg stands that high
        const rim = kind === 'trumpet' ? 0.1 : B_LEN - B_RIM + 0.035;
        poses = [{at: [0, rim - (kind === 'trumpet' ? 0 : B_LEN - B_RIM), 0]}];
        pegStand(m, rim, kind === 'trumpet' ? 0.14 : 0.27, kind === 'trumpet' ? [0.032, 0.11] : [0.055, 0.16], own);
    } else if (kind === 'trumpet') {
        // laid down it rests on the rim of its bell and on the bow behind; on the wall its buttons are up
        const dip = Math.atan2(0.0615 - 0.0075, 0.4) / rad;
        poses = kept === 'wall' ? [laid(90), laid(-90)].find(q => through(q[0]!, through(q[1]!, [[0, 0, 1]]))[0]![1] > 0)! : [{roll: -(90 + dip)}];
    } else {
        // flat on the rim of its bell and on its slide: it lies as askew as that makes it. Of the two ways to turn it the lower one is the one
        // that rests. On the wall it hangs by its slide, the bell below
        poses = kept === 'wall' ? [{roll: -90}] : lower(laid(67.7), laid(112.3));
    }
    posed(m, poses, () => build(m, drawn));
    if (kept === 'wall') {
        const under = kind === 'trumpet' ? [[0.13, 0, T_TOP - 0.0135], [0.372, 0, T_TOP - 0.0135]].map(([a, x, u]): V3 => [x! - T_BELL, T_LEN - a!, u! - T_TOP]) : [0.56, 1].map((a): V3 => [B_OUT - B_BELL - 0.0136, B_LEN - a, 0]);
        hooks(m, poses.reduceRight((q, pose) => through(pose, q), under), own);
    }
    const fit = fitted(m.parts()), flat = (q: V3): P2 => [q[0] + fit.shift[0], q[2] + fit.shift[2]];
    const all = [...drawn.map(([style, pts, closed]): Drawn => [style, poses.reduceRight((q, pose) => through(pose, q), pts), closed]), ...own];
    return {fit, symbol: all.map(([style, pts, closed]) => ({style, d: closed ? polyPath(pts.map(flat)) : linePath(...pts.map(flat))}))};
}
function posed(m: Model, poses: readonly GroupPose[], make: () => void): void {
    if (!poses.length) make();
    else m.group(poses[0]!, () => posed(m, poses.slice(1), make));
}
function height(build: (m: Model, drawn: Drawn[]) => void, poses: GroupPose[]): number {
    const m = new Model();
    posed(m, poses, () => build(m, []));
    const {min, max} = boundsOf(m.parts());
    return max[1] - min[1];
}
/** Two pegs out of a rail on the wall, which the instrument lies on: `under` is where they carry it. */
function hooks(m: Model, under: readonly V3[], drawn: Drawn[]): void {
    const {min, max} = boundsOf(m.parts()), st = m.slot('stand'), back = min[2] - 0.022, y = under[0]![1], xs = under.map(q => q[0]);
    st.box([(xs[0]! + xs[1]!) / 2, y - 0.015, back + 0.006], [Math.abs(xs[1]! - xs[0]!) + 0.09, 0.03, 0.012], {r: 0.003});
    for (const x of xs) {
        const front = Math.min(max[2], under[0]![2] + 0.045) + 0.012;
        st.tube([[x, y, back + 0.008], [x, y, front], [x, y + 0.02, front + 0.01]], 0.006, {sides: 6});
        drawn.push(['line', [[x, 0, back], [x, 0, front + 0.01]], false]);
    }
    drawn.push(['body', [[Math.min(...xs) - 0.045, 0, back], [Math.max(...xs) + 0.045, 0, back], [Math.max(...xs) + 0.045, 0, back + 0.012], [Math.min(...xs) - 0.045, 0, back + 0.012]], true]);
}
const known = remembered(p => make(p.kind as BrassKind, p.kept as BrassKept));
export const keptBrass = (kind: BrassKind, p: Params, wall = false): Kit => known({kind, kept: wall ? 'wall' : p.kept === 'lying' ? 'lying' : 'stand'});

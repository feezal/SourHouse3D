// A didgeridoo, and the music stand that goes with every instrument.
import {Model, linePath, polyPath, rectPath} from '../kit/index.ts';
import type {GroupPose, P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Params, PlanPath} from '../types.ts';
import {Skin, boundsOf, circle, fitted, remembered, through} from './skin.ts';
import type {Fitted} from './skin.ts';

const rad = Math.PI / 180;
interface Made { fit: Fitted; symbol: PlanPath[] }

/* ---------- didgeridoo ---------- */

/** A branch hollowed out by termites is never straight: where its middle is at the share `t` of its length from the wide end, and how thick it is there. */
const middle = (t: number, len: number): V3 => [0.02 * Math.sin(2.1 * Math.PI * t + 0.4) * (1 - t * 0.3), t * len, 0.012 * Math.sin(3.3 * Math.PI * t + 1.1)];
const thick = (t: number): number => 0.021 + 0.027 * (1 - t) ** 1.7 + 0.002 * Math.sin(9 * t + 1);
/** The painted bands: from, to (shares of the length), and whether it is one of the narrow light ones. */
const BANDS: [number, number, boolean][] = [[0.05, 0.062, true], [0.07, 0.13, false], [0.138, 0.15, true], [0.44, 0.452, true], [0.46, 0.52, false], [0.528, 0.54, true], [0.8, 0.812, true], [0.82, 0.86, false], [0.868, 0.88, true]];

function didgeridoo(m: Model, len: number, bands: boolean): void {
    const N = 26, ring = (t: number, r: number): V3[] => circle(middle(t, len), r, 12);
    // one skin from inside the wide end round its rim, up the outside and into the mouth
    m.slot('wood').add(new Skin().loft([ring(0.1, thick(0.1) - 0.011), ring(0, thick(0) - 0.009), ...Array.from({length: N + 1}, (_, i) => ring(i / N, thick(i / N))), ring(1, 0.0145), ring(0.96, 0.0145)]).build({crease: 50}));
    const top = middle(1, len), r = thick(1);
    m.slot('wax').lathe([top[0], top[1] - 0.004, top[2]], [[r - 0.002, 0], [r + 0.004, 0.003], [r + 0.005, 0.013], [r + 0.001, 0.021], [0.017, 0.023], [0.0145, 0.017]], {seg: 12, crease: 50});
    if (bands) for (const [from, to, fine] of BANDS) {
        const q = (t: number, out: number): V3[] => ring(t, thick(t) + out), mid = (from + to) / 2;
        m.slot(fine ? 'lines' : 'bands').add(new Skin().loft([q(from, -0.003), q(from, 0.0012), q(mid, 0.0012), q(to, 0.0012), q(to, -0.003)]).build({crease: 50}));
    }
}
function makeDidgeridoo(p: Params): Made {
    const len = Math.min(1.8, Math.max(0.9, Number(p.length) || 1.3)), kept = String(p.kept), m = new Model(), drawn: [PlanPath['style'], V3[], boolean][] = [];
    const pose: GroupPose = kept === 'stand' ? {at: [0, 0.03, 0.02], tilt: 9} : {roll: 90};
    m.group(pose, () => didgeridoo(m, len, p.bands !== false));
    const side = (k: number): V3[] => Array.from({length: 14}, (_, i): V3 => { const t = i / 13, c = middle(t, len); return kept === 'stand' ? [c[0] + k * thick(t), c[1], c[2]] : [c[0], c[1], c[2] + k * thick(t)]; });
    const inPose = (pts: V3[]): V3[] => through(pose, pts), st = m.slot('stand');
    if (kept === 'stand') {
        // a foot of wood with a hollow for the wide end, and a fork on a post that takes the tube
        const [hold] = inPose([middle(0.5, len)]) as [V3], back = hold[2] - thick(0.5) - 0.022, g = thick(0.5) + 0.012;
        st.slab([0, 0, -0.04], [0.26, 0.03, 0.3], {corner: 0.03, r: 0.004}).cylinder([hold[0], 0.02, back], 0.011, hold[1] - 0.02, {seg: 8, edge: 0});
        st.tube([[hold[0] - g, hold[1], hold[2] + 0.02], [hold[0] - g, hold[1], back], [hold[0] + g, hold[1], back], [hold[0] + g, hold[1], hold[2] + 0.02]], 0.008, {sides: 6});
        drawn.push(['body', [[-0.13, 0, -0.19], [0.13, 0, -0.19], [0.13, 0, 0.11], [-0.13, 0, 0.11]], true]);
        drawn.push(['body', inPose(circle(middle(0, len), thick(0), 16)), true], ['soft', inPose([...side(1), ...side(-1).toReversed()]), true]);
    } else {
        if (kept === 'wall') {
            // two pegs out of the wall, with a lip in front
            const {min} = boundsOf(m.parts()), back = min[2] - 0.03;
            for (const t of [0.2, 0.74]) {
                const [c] = inPose([middle(t, len)]) as [V3], y = c[1] - thick(t) - 0.008;
                st.box([c[0], y - 0.05, back + 0.007], [0.05, 0.11, 0.014], {r: 0.004}).tube([[c[0], y, back + 0.01], [c[0], y, c[2] + thick(t) + 0.012], [c[0], y + 0.03, c[2] + thick(t) + 0.02]], 0.008, {sides: 6});
                drawn.push(['line', [[c[0], 0, back], [c[0], 0, c[2] + thick(t) + 0.02]], false], ['body', [[c[0] - 0.025, 0, back], [c[0] + 0.025, 0, back], [c[0] + 0.025, 0, back + 0.014], [c[0] - 0.025, 0, back + 0.014]], true]);
            }
        }
        drawn.push(['body', inPose([...side(1), ...side(-1).toReversed()]), true]);
        if (p.bands !== false) for (const [from, to, fine] of BANDS) if (!fine) for (const t of [from, to]) drawn.push(['line', inPose([side(1), side(-1)].map(() => middle(t, len)).map((c, i): V3 => [c[0], c[1], c[2] + (i ? -1 : 1) * thick(t)])), false]);
    }
    const fit = fitted(m.parts()), flat = (q: V3): P2 => [q[0] + fit.shift[0], q[2] + fit.shift[2]];
    return {fit, symbol: drawn.map(([style, pts, closed]) => ({style, d: closed ? polyPath(pts.map(flat)) : linePath(...pts.map(flat))}))};
}
const didges = remembered(makeDidgeridoo);
export const keptDidgeridoo = (p: Params, wall = false): Made => didges({length: Number(p.length) || 1.3, bands: p.bands !== false, kept: wall ? 'wall' : p.kept === 'lying' ? 'lying' : 'stand'});

/* ---------- music stand ---------- */

/** the desk: what a double page of sheet music needs, and how far it leans back */
const DESK: P2 = [0.5, 0.34], LEAN = 18;
function makeStand(p: Params): Made {
    const edge = Math.min(1.4, Math.max(0.5, Number(p.height) || 1)), m = new Model(), st = m.slot('stand'), plan: PlanPath[] = [];
    const hub = Math.min(0.3, edge * 0.4), reach = 0.27, feet: V3[] = [];
    for (let i = 0; i < 3; i++) {
        const a = (90 + i * 120) * rad, foot: V3 = [reach * Math.cos(a), 0.008, reach * Math.sin(a)];
        st.tube([[0, hub, 0], foot], 0.007, {sides: 6}).tube([[0, hub * 0.35, 0], [foot[0] * 0.55, hub * 0.46, foot[2] * 0.55]], 0.004, {sides: 5});
        m.slot('pads').sphere([foot[0], 0, foot[2]], 0.011, {seg: 6});
        feet.push(foot);
    }
    const mid = Math.max(hub + 0.05, edge * 0.62), top = edge + DESK[1] * 0.45;
    st.cylinder([0, hub * 0.28, 0], 0.011, mid - hub * 0.28, {seg: 8, edge: 0}).cylinder([0, mid - 0.01, 0], 0.0075, top - mid + 0.01, {seg: 8, edge: 0}).cylinder([0, mid - 0.025, 0], 0.015, 0.035, {seg: 8, edge: 0.003});
    // the desk leans back on the tube; its ledge carries the sheets
    m.group({at: [0, edge, 0.045], tilt: LEAN}, () => {
        m.slot('desk').box([0, 0, 0], [DESK[0], DESK[1], 0.004], {r: 0.001}).box([0, -0.004, 0.024], [DESK[0], 0.006, 0.05], {r: 0.001}).box([0, 0, 0.047], [DESK[0], 0.016, 0.003], {r: 0});
        st.box([0, DESK[1] * 0.3, -0.016], [0.05, 0.08, 0.03], {r: 0.004});
        if (p.sheets !== false) for (const k of [-1, 1]) m.slot('sheets').box([k * 0.107, 0.002, 0.004], [0.21, 0.297, 0.0016], {r: 0});
    });
    const fit = fitted(m.parts()), X = fit.shift[0], Z = fit.shift[2], deep = DESK[1] * Math.sin(LEAN * rad);
    for (const f of feet) plan.push({style: 'line', d: linePath([X, Z], [f[0] + X, f[2] + Z])});
    plan.push({style: 'body', d: rectPath(X, Z + 0.045 + 0.024 - deep / 2, DESK[0], deep + 0.05, 0.004)}, {style: 'line', d: linePath([X - DESK[0] / 2, Z + 0.045], [X + DESK[0] / 2, Z + 0.045])});
    return {fit, symbol: plan};
}
const stands = remembered(makeStand);
export const musicStand = (p: Params): Made => stands({height: Number(p.height) || 1, sheets: p.sheets !== false});

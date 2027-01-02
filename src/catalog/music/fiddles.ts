// A cello or a double bass as it is kept in a room: in a stand, leaning on a wall on its end pin, or laid on its side.
import {Model, linePath, polyPath, roundPath} from '../kit/index.ts';
import type {GroupPose, P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Params, PlanPath} from '../types.ts';
import {boundsOf, fitted, remembered, through} from './skin.ts';
import type {Fitted} from './skin.ts';
import {BASS, CELLO, bow, fiddle, scaled, shapeOf} from './strings.ts';
import type {Fiddle, Shape} from './strings.ts';

export type Kept = 'stand' | 'wall' | 'side';
/** the sizes an instrument is made in, as a share of the one its table describes */
/** the ids are written with a hyphen, as a slash parts the choices wherever they are listed */
export const SIZES: Record<'cello' | 'bass', [string, number][]> = {cello: [['4-4', 1], ['3-4', 0.92], ['1-2', 0.86], ['1-4', 0.77]], bass: [['3-4', 1], ['4-4', 1.045], ['1-2', 0.92], ['1-4', 0.85]]};
export function fiddleOf(kind: 'cello' | 'bass', p: Params): Fiddle {
    const k = SIZES[kind].find(([id]) => id === p.size)?.[1] ?? 1;
    return scaled(kind === 'cello' ? CELLO : BASS, k);
}

const rad = Math.PI / 180;
/** What is seen of points from above: the outline around them all. */
function hull(pts: readonly V3[]): V3[] {
    const p = pts.toSorted((a, b) => a[0] - b[0] || a[2] - b[2]), turn = (o: V3, a: V3, b: V3): number => (a[0] - o[0]) * (b[2] - o[2]) - (a[2] - o[2]) * (b[0] - o[0]);
    const half = (list: V3[]): V3[] => {
        const out: V3[] = [];
        for (const q of list) {
            while (out.length >= 2 && turn(out.at(-2)!, out.at(-1)!, q) <= 0) out.pop();
            out.push(q);
        }
        return out.slice(0, -1);
    };
    return [...half(p), ...half(p.toReversed())];
}
/** how far an instrument leans back in its stand and at a wall, in degrees */
const IN_STAND = 9, AT_WALL = 13;

interface Kit { fit: Fitted; symbol: PlanPath[] }
function make(kind: 'cello' | 'bass', p: Params): Kit {
    const f = fiddleOf(kind, p), s = shapeOf(f), kept = (p.kept ?? 'stand') as Kept, withBow = p.bow === true, m = new Model(), r = f.ribs / 2, big = f.lower / 0.44;
    const lines: [PlanPath['style'], V3[], boolean][] = [];
    let pose: GroupPose;
    if (kept === 'stand') {
        const up = kind === 'cello' ? 0.16 : 0.13, zm = -(r + f.arch[1] + 0.04), xa = 0.46 * f.lower / 2;
        pose = {at: [0, up, 0], tilt: IN_STAND};
        const i = s.outline.findIndex(q => q[0] >= xa), [a, b] = [s.outline[i - 1]!, s.outline[i]!], ya = a[1] + (b[1] - a[1]) * (xa - a[0]) / (b[0] - a[0]) - 0.011;
        const yn = f.body + f.neck * 0.5, back = s.board(f.neck * 0.5 / Math.cos(s.lean * rad))[2] - f.board[0] * 1.45, g = f.board[0] * 0.75 + 0.014;
        const yb = f.body * 0.84, xb = f.upper / 2 + 0.07;
        m.group(pose, () => {
            fiddle(m, s, {pin: 0.025});
            const st = m.slot('stand'), pad = m.slot('pads');
            st.tube([[0, -0.05, zm], [0, yn, zm]], 0.012, {sides: 10}).tube([[-xa, ya, zm], [xa, ya, zm]], 0.009);
            for (const k of [-1, 1]) {
                st.tube([[k * xa, ya, zm], [k * xa, ya, r * 0.2]], 0.008);
                pad.tube(roundPath([[k * xa, ya, r * 0.2 - 0.02], [k * xa, ya, r + 0.045], [k * xa, ya + 0.05, r + 0.06]], 0.02, 3), 0.0105, {sides: 6});
            }
            // a fork holds the neck
            st.tube([[0, yn, zm], [0, yn, back - 0.014]], 0.008);
            pad.tube(roundPath([[-g, yn, back + f.board[0] * 1.1], [-g, yn, back - 0.014], [g, yn, back - 0.014], [g, yn, back + f.board[0] * 1.1]], 0.014, 3), 0.008, {sides: 6});
            if (withBow) st.tube(roundPath([[0, yb, zm], [xb, yb, zm], [xb, yb, zm + 0.035], [xb, yb + 0.02, zm + 0.04]], 0.01, 3), 0.005);
        });
        // three legs carry the mast: two to the front, one to the back
        const [hub, hook] = through(pose, [[0, -0.04, zm], [xb, yb, zm + 0.03]]) as [V3, V3];
        const feet: V3[] = [[0, 0.012, hub[2] - 0.15 * big], [-0.21 * big, 0.012, hub[2] + 0.3 * big], [0.21 * big, 0.012, hub[2] + 0.3 * big]];
        for (const foot of feet) {
            m.slot('stand').tube([hub, foot], 0.011, {sides: 8});
            m.slot('pads').sphere([foot[0], 0, foot[2]], 0.016, {seg: 8});
            lines.push(['line', [hub, foot], false]);
        }
        if (withBow) {
            bow(m, f, [hook[0], hook[1] + 0.03, hook[2] + 0.012], {tilt: 180});
            lines.push(['line', [[hook[0], 0, hook[2] - 0.012], [hook[0], 0, hook[2] + 0.03]], false]);
        }
    } else if (kept === 'wall') {
        pose = {at: [0, 0.2, 0], tilt: AT_WALL};
        m.group(pose, () => fiddle(m, s, {pin: kind === 'cello' ? 0.1 : 0.07}));
        if (withBow) {
            // its bow leans on the wall beside it
            const {min} = boundsOf(m.parts()), x = f.lower / 2 + 0.07, z = min[2] + (f.bow + 0.03) * Math.sin(10 * rad) + 0.024;
            bow(m, f, [x, 0.02, z], {tilt: 10, turn: 180});
            lines.push(['line', [[x, 0, z], [x, 0, min[2] + 0.02]], false]);
        }
    } else {
        // on its side it rests on both bouts: the narrower upper one lets the neck sink a little
        const dip = Math.atan2(f.lower / 2 - f.upper / 2, 0.61 * f.body) / rad;
        pose = {roll: 90 + dip};
        m.group(pose, () => fiddle(m, s, {pin: 0.025}));
        if (withBow) {
            const {min, max} = boundsOf(m.parts()), x = (min[0] + max[0]) / 2 - f.bow / 2, z = max[2] + 0.07;
            bow(m, f, [x, 0.008, z], {roll: 90});
            lines.push(['line', [[x, 0, z], [x + f.bow, 0, z]], false]);
        }
    }
    const fit = fitted(m.parts());
    // the plan shows it from above as it stands: both plates, its profile, neck and head
    const inPose = (pts: V3[]): V3[] => through(pose, pts);
    const loop = (z: (x: number, y: number) => number, pts: readonly P2[]): V3[] => [...pts.map(([x, y]): V3 => [x, y, z(x, y)]), ...pts.slice(1, -1).reverse().map(([x, y]): V3 => [-x, y, z(-x, y)])];
    const headTop = s.nut[1] + f.head * Math.cos(s.headLean * rad), headBack = s.nut[2] - f.head * Math.sin(s.headLean * rad), wn = f.board[0] / 2, we = f.board[1] / 2, end = s.board(f.board[2]);
    const top = inPose(loop(() => r, s.rim)), around = hull([...top, ...inPose(loop(() => -r, s.outline)), ...inPose([...s.rim.map(([, y]): V3 => [0, y, s.top(0, y)]), ...s.rim.map(([, y]): V3 => [0, y, -s.back(0, y)])])]);
    const shapes: [PlanPath['style'], V3[], boolean][] = [
        ['body', around, true], ...(kept === 'side' ? [] : [['line', top, true] as [PlanPath['style'], V3[], boolean]]),
        ['soft', inPose([[-we, end[1], end[2]], [we, end[1], end[2]], [wn, s.nut[1], s.nut[2]], [wn * 0.8, headTop, headBack], [-wn * 0.8, headTop, headBack], [-wn, s.nut[1], s.nut[2]]]), true],
        ...(kept === 'side' ? [['soft', inPose([[0, end[1], end[2]], [0, s.nut[1], s.nut[2]], [0, headTop, headBack + f.scroll * 1.2], [0, headTop, headBack], [0, s.nut[1], s.nut[2] - f.board[0]], [0, f.body, 0]]), true] as [PlanPath['style'], V3[], boolean]] : []),
        ['line', inPose([[-f.bridge[1] / 2, s.bridge[1], s.bridge[2]], [f.bridge[1] / 2, s.bridge[1], s.bridge[2]]]), false],
        ['line', inPose([[0, s.bridge[1], s.bridge[2]], [0, s.tailTop[1], s.tailTop[2]], [0, 0, r]]), false],
        ...lines,
    ];
    const flat = (q: V3): P2 => [q[0] + fit.shift[0], q[2] + fit.shift[2]];
    return {fit, symbol: shapes.map(([style, pts, closed]) => ({style, d: closed ? polyPath(pts.map(flat)) : linePath(...pts.map(flat))}))};
}
const known = {cello: remembered(p => make('cello', p)), bass: remembered(p => make('bass', p))};
export const keptFiddle = (kind: 'cello' | 'bass', p: Params): Kit => known[kind]({size: p.size ?? '', kept: p.kept ?? 'stand', bow: p.bow === true});
export const shapeOfFiddle = (kind: 'cello' | 'bass', p: Params): Shape => shapeOf(fiddleOf(kind, p));

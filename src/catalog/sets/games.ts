// Games one plays standing: a billiard table and table football. Their measures are those of the real things, as both have to fit a room.
import {MeshBuilder, norm3} from '../../geom/mesh.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import {Model, Plan, ellipseOutline, ellipsePath, fabric, lacquer, linePath, metal, plastic, polyPath, rectOutline, rectPath, roundPath, wood} from '../kit/index.ts';
import type {P2, Shaper} from '../kit/index.ts';
import type {ItemSize, ItemType, ParamSpec, Params, SlotSpec, Text} from '../types.ts';

const slot = (id: string, de: string, en: string, finish: SlotSpec['finish']): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, def: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: def});
/** a measure as people write it: 2,24 × 1,12 m */
const metres = (a: number, b: number): Text => {
    const en = `${a.toFixed(2)} × ${b.toFixed(2)} m`;
    return {de: en.replaceAll('.', ','), en};
};
const DARK = plastic('#151517', 'matt'), WHITE = plastic('#f4f1e6', 'high');

/* ---------- billiards ---------- */

/** from the nose of a cushion to the outside of the table, and how much of that is cushion */
const RIM = 0.15, CUSHION = 0.05;
/** the rail stands this much over the cloth; the cloth lies on a bed this thick */
const RAIL = 0.04, BED = 0.02, APRON = 0.19;
/** a cue, and so the room a player needs behind every cushion */
const CUE = 1.45;
const BALL = 0.028575, CAROM_BALL = 0.03075;

interface Pocket { c: P2; r: number; /** where the cushions that lead to it begin, along its rails from its middle (at a corner: from the corner of the field): at the wood and at the nose */ back: number; nose: number; corner?: [number, number] }
interface Table { L: number; W: number; bed: number; pockets: Pocket[] }

function tableOf({w, d, h}: ItemSize, p: Params): Table {
    const L = w - 2 * RIM, W = d - 2 * RIM, pockets: Pocket[] = [];
    if (p.kind !== 'carom') {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) pockets.push({c: [sx * (L / 2 + 0.02), sz * (W / 2 + 0.02)], r: 0.062, back: 0.043, nose: 0.085, corner: [sx, sz]});
        for (const sz of [-1, 1]) pockets.push({c: [0, sz * (W / 2 + 0.04)], r: 0.058, back: 0.057, nose: 0.07});
    }
    return {L, W, bed: h - RAIL, pockets};
}

/** Points on a circle from one point of it to another, by the way that passes `via`. */
function arc(c: P2, from: P2, to: P2, via: P2, n: number): P2[] {
    const a0 = Math.atan2(from[1] - c[1], from[0] - c[0]), a1 = Math.atan2(to[1] - c[1], to[0] - c[0]), r = Math.hypot(from[0] - c[0], from[1] - c[1]);
    let sweep = ((a1 - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (Math.cos(a0 + sweep / 2) * via[0] + Math.sin(a0 + sweep / 2) * via[1] < 0) sweep -= 2 * Math.PI;
    return Array.from({length: n + 1}, (_, i): P2 => (i === 0 ? from : i === n ? to : [c[0] + r * Math.cos(a0 + sweep * i / n), c[1] + r * Math.sin(a0 + sweep * i / n)]));
}
/**
 * The line where cloth and wood meet, a rectangle, with the pockets: `out` goes round them on the wood's side (the hole in the rail),
 * otherwise on the cloth's (the bed with its bites). Both share their corners, so nothing shows between them.
 */
function edge(t: Table, out: boolean): P2[] {
    const a = t.L / 2 + CUSHION, b = t.W / 2 + CUSHION, k = out ? 1 : -1, pts: P2[] = [];
    if (!t.pockets.length) return rectOutline(2 * a, 2 * b);
    const corner = (sx: number, sz: number): void => {
        const q = t.pockets.find(x => x.corner?.[0] === sx && x.corner[1] === sz)!, e = a - Math.abs(q.c[0]), s = Math.sqrt(q.r * q.r - e * e);
        const onX: P2 = [sx * (a - e - s), sz * b], onZ: P2 = [sx * a, sz * (b - e - s)], [from, to] = sx * sz > 0 ? [onZ, onX] : [onX, onZ];
        pts.push(...arc(q.c, from, to, [k * sx, k * sz], out ? 12 : 6));
    };
    const side = (sz: number): void => {
        const q = t.pockets.find(x => !x.corner && Math.sign(x.c[1]) === sz)!, s = Math.sqrt(q.r * q.r - (b - Math.abs(q.c[1])) ** 2);
        pts.push(...arc(q.c, [sz * s, sz * b], [-sz * s, sz * b], [0, k * sz], 8));
    };
    corner(-1, -1);
    side(-1);
    corner(1, -1);
    corner(1, 1);
    side(1);
    corner(-1, 1);
    return pts;
}

/** across a cushion: how far it is from the wood, and how high over the cloth. Top, nose, and the face the ball meets */
const SECTION: P2[] = [[0, RAIL], [CUSHION - 0.005, RAIL - 0.003], [CUSHION, RAIL - 0.008], [0.028, 0]];
/** A cushion from `from` to `to` along the wood; `inward` looks to the field. Its nose begins later and ends sooner by `cut`: the way into a pocket, or the mitre of a corner. */
function cushion(from: P2, to: P2, inward: P2, y: number, cut: [number, number]): MeshData {
    const b = new MeshBuilder(), len = Math.hypot(to[0] - from[0], to[1] - from[1]), u: P2 = [(to[0] - from[0]) / len, (to[1] - from[1]) / len];
    const at = (end: 0 | 1, [t, up]: P2): V3 => {
        const s = end ? len - cut[1] * t / CUSHION : cut[0] * t / CUSHION;
        return [from[0] + u[0] * s + inward[0] * t, y + up, from[1] + u[1] * s + inward[1] * t];
    };
    for (let i = 0; i + 1 < SECTION.length; i++) {
        const [p, q] = [SECTION[i]!, SECTION[i + 1]!], n: P2 = [-(q[1] - p[1]), q[0] - p[0]];
        b.polygon([at(0, p), at(1, p), at(1, q), at(0, q)], {normal: norm3([inward[0] * n[0], n[1], inward[1] * n[0]]), axes: {u: [u[0], 0, u[1]], v: [inward[0], 0, inward[1]]}});
    }
    for (const end of [0, 1] as const) {
        const k = end ? 1 : -1, c = cut[end];
        b.polygon([...SECTION, [0, 0] as P2].map(q => at(end, q)), {normal: norm3([k * u[0] * CUSHION + inward[0] * c, 0, k * u[1] * CUSHION + inward[1] * c])});
    }
    return b.build();
}

/** A ball resting on `at`; a striped one is white with a band, and lies as it came to rest. */
function ball(m: Model, at: V3, r: number, color: string, stripe = false, lie: [number, number] = [0, 0]): void {
    const of = (c: string): Shaper => m.slot('balls', {finish: c === WHITE.color ? WHITE : plastic(c, 'high')});
    if (!stripe) {
        of(color).sphere(at, r, {seg: color === WHITE.color ? 16 : 12});
        return;
    }
    const ring = (deg: number): P2 => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)];
    m.group({at: [at[0], at[1] + r, at[2]], tilt: lie[0], roll: lie[1]}, () => {
        of(color).lathe([0, 0, 0], [-32, -11, 11, 32].map(ring), {seg: 12, crease: 60});
        for (const k of [-1, 1]) of(WHITE.color!).lathe([0, 0, 0], (k < 0 ? [-90, -62, -32] : [32, 62, 90]).map(ring).map(([x, y]): P2 => [Math.max(0, x), y]), {seg: 12, crease: 60});
    });
}
const SOLIDS = ['#f2c417', '#1f4fa8', '#cf2a24', '#5a2d82', '#ef7a1a', '#1d7a46', '#7a2226'];
/** the numbers of the balls in a rack, row by row from its point */
const RACK = [1, 11, 6, 4, 8, 13, 14, 3, 10, 7, 2, 12, 5, 15, 9];
/** where the point of the rack lies, and where the white ball waits */
const spots = (t: Table): {foot: number; head: P2} => ({foot: t.L / 4, head: [-t.L / 4, t.W * 0.06]});
/** the middle line of the triangle round the balls */
function rackLine(t: Table): P2[] {
    const x = spots(t).foot, far = 4 * BALL * Math.sqrt(3), mid = x + far * 2 / 3, k = 1 + (BALL + 0.006) / (4 * BALL / Math.sqrt(3));
    return ([[x, 0], [x + far, 4 * BALL], [x + far, -4 * BALL]] as P2[]).map(([a, b]) => [mid + (a - mid) * k, b * k]);
}

function cue(m: Model, mid: P2, turn: number, y: number): void {
    const R = 0.0145, r = (s: number): number => R - (R - 0.0062) * s, a = turn * Math.PI / 180;
    const at = (s: number): V3 => [mid[0] + (s - 0.5) * CUE * Math.cos(a), y + r(s), mid[1] + (s - 0.5) * CUE * Math.sin(a)];
    const piece = (sh: Shaper, s0: number, s1: number): Shaper => sh.tube([at(s0), at(s1)], r(s0), {sides: 8, scale: v => r(s0 + (s1 - s0) * v) / r(s0)});
    piece(m.slot('cues', {finish: lacquer('#1d1a19', 'satin')}), 0, 0.02);
    piece(m.slot('cues', {finish: wood('walnut')}), 0.02, 0.42);
    piece(m.slot('cues', {finish: wood('maple')}), 0.42, 0.982);
    piece(m.slot('balls', {finish: WHITE}), 0.982, 0.994);
    piece(m.slot('cues', {finish: plastic('#3f6f9c', 'matt')}), 0.994, 1);
}

function billiardTable(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, t = tableOf(size, p), {L, W, bed, pockets} = t, m = new Model(), under = bed - BED, low = under - APRON;
    m.slot('frame').extrude([0, under, 0], rectOutline(w, d, 0.045, 6), h - under, {r: 0.006, holes: [edge(t, true)]});
    m.slot('cloth').extrude([0, under, 0], edge(t, false), BED);
    const hole = (q: Pocket): P2[] => ellipseOutline(q.r, q.r, 20).map(([x, z]): P2 => [q.c[0] + x, q.c[1] + z]);
    m.slot('body').extrude([0, low, 0], rectOutline(w - 0.05, d - 0.05, 0.025, 4), APRON, {holes: pockets.map(hole)})
        .extrude([0, low - 0.022, 0], rectOutline(w - 0.03, d - 0.03, 0.035, 4), 0.03, {r: 0.006});
    // what a ball falls into: dark, and closed below so that nobody looks through the table
    const cup = m.slot('pockets', {finish: DARK});
    for (const q of pockets) {
        // its rim lies a little under the cloth and reaches under it, so the cloth's edge is all one sees of the bed
        cup.lathe([q.c[0], 0, q.c[1]], [[q.r + 0.002, bed - 0.004], [q.r - 0.003, bed - 0.004], [q.r - 0.003, bed - 0.1], [0, bed - 0.1]], {seg: 20});
        cup.lathe([q.c[0], low, q.c[1]], [[0, 0], [q.r + 0.003, 0]], {seg: 20});
    }
    // cushions: between the pockets, or all round with mitred corners
    const cloth = m.slot('cloth'), [a, b] = [L / 2 + CUSHION, W / 2 + CUSHION], c = pockets.find(q => q.corner), s = pockets.find(q => !q.corner);
    const gap = c ? c.nose + CUSHION - c.back : CUSHION, start = c ? CUSHION + c.back : 0;
    for (const k of [-1, 1]) {
        cloth.add(cushion([k * a, -k * (b - start)], [k * a, k * (b - start)], [-k, 0], bed, [gap, gap]));
        if (!s) cloth.add(cushion([k * (a - start), k * b], [-k * (a - start), k * b], [0, -k], bed, [gap, gap]));
        else for (const e of [-1, 1]) {
            const ends: [P2, P2] = [[e * k * (a - start), k * b], [e * k * s.back, k * b]], cuts: [number, number] = [gap, s.nose - s.back];
            cloth.add(cushion(ends[e > 0 ? 0 : 1], ends[e > 0 ? 1 : 0], [0, -k], bed, e > 0 ? cuts : [cuts[1], cuts[0]]));
        }
    }
    // the sights: three between two pockets, so that a quarter of the field can be read off the rail
    const sights = m.slot('sights', {finish: lacquer('#efe8d6', 'high')}), dot = (x: number, z: number, along: boolean): void => {
        const [i, j] = along ? [0.011, 0.006] : [0.006, 0.011];
        sights.extrude([x, h - 0.0004, z], [[-i, 0], [0, -j], [i, 0], [0, j]], 0.001);
    };
    for (const k of [-1, 1]) {
        for (let i = -3; i <= 3; i++) if (i || !s) dot(i * L / 8, k * (W / 2 + CUSHION + 0.05), true);
        for (let i = -1; i <= 1; i++) dot(k * (L / 2 + CUSHION + 0.05), i * W / 4, false);
    }
    // legs: square and tapered, as heavy as what they carry; a long table has two more
    const legs = m.slot('body'), [x, z] = [w / 2 - 0.118, d / 2 - 0.118];
    for (const i of w > 3.05 ? [-1, 0, 1] : [-1, 1]) for (const k of [-1, 1]) {
        legs.leg([i * x, low - 0.02, k * z], [i * x, 0.012, k * z], 0.078, 0.054, {square: true});
        m.slot('pockets', {finish: DARK}).cylinder([i * x, 0, k * z], 0.036, 0.014, {seg: 12, edge: 0});
    }
    if (!p.balls) return m;
    const lies: [number, number][] = [[20, 65], [80, -15], [-40, 30], [65, 50], [10, -70], [-75, 20], [35, -40]];
    if (p.kind === 'carom') {
        ball(m, [-L / 4, bed, W * 0.08], CAROM_BALL, WHITE.color!);
        ball(m, [-L / 4, bed, -W * 0.08], CAROM_BALL, '#f2c417');
        ball(m, [L / 4, bed, 0], CAROM_BALL, '#cf2a24');
    } else {
        const {foot, head} = spots(t);
        let n = 0;
        for (let row = 0; row < 5; row++) for (let i = 0; i <= row; i++) {
            const no = RACK[n++]!, at: V3 = [foot + row * BALL * Math.sqrt(3), bed, (i - row / 2) * 2 * BALL];
            ball(m, at, BALL, no === 8 ? DARK.color! : SOLIDS[(no - 1) % 8]!, no > 8, lies[no - 9]);
        }
        ball(m, [head[0], bed, head[1]], BALL, WHITE.color!);
        m.slot('pockets', {finish: DARK}).bar(roundPath(rackLine(t).map(([i, j]): V3 => [i, bed + 0.014, j]), BALL + 0.006, 4, true), 0.007, 0.028, {closed: true});
    }
    // two cues, laid down along a cushion where they are in nobody's way
    cue(m, [-0.03, -W / 2 + 0.075], 1.2, bed);
    cue(m, [0.05, -W / 2 + 0.125], 178, bed);
    return m;
}

function billiardSymbol(size: ItemSize, p: Params): Plan {
    const {w, d} = size, t = tableOf(size, p), {L, W} = t, s = new Plan().body(rectPath(0, 0, w, d, 0.045)).soft(rectPath(0, 0, L, W));
    s.line(...t.pockets.map(q => ellipsePath(q.c[0], q.c[1], q.r)));
    for (const k of [-1, 1]) {
        for (let i = -3; i <= 3; i++) if (i || p.kind === 'carom') s.line(ellipsePath(i * L / 8, k * (W / 2 + 0.1), 0.008));
        for (let i = -1; i <= 1; i++) s.line(ellipsePath(k * (L / 2 + 0.1), i * W / 4, 0.008));
    }
    if (p.balls && p.kind !== 'carom') s.line(polyPath(rackLine(t)), ellipsePath(...spots(t).head, BALL));
    if (p.balls && p.kind === 'carom') s.line(ellipsePath(-L / 4, W * 0.08, CAROM_BALL), ellipsePath(-L / 4, -W * 0.08, CAROM_BALL), ellipsePath(L / 4, 0, CAROM_BALL));
    // a cue behind every point of the cushions: the room the game needs
    if (p.room) s.dash(rectPath(0, 0, L + 2 * CUE, W + 2 * CUE, CUE));
    return s;
}

/* ---------- table football ---------- */

/** how far a rod with its handle stands out of the cabinet, and a rod's other end */
const OUT = 0.275, STUB = 0.15, GRIP = 0.115;
/** the cabinet: its long walls, its ends with the goals, the walls over the field, and all of it */
const WALL = 0.035, END = 0.1, OVER = 0.12, CABINET = 0.33;
/** what stands on the ends: the counters */
const COUNTER = 0.03;
/** the rods from one goal to the other: whose they are (1: the team that stands in front) and how many figures they carry */
const RODS: [team: 1 | -1, figures: number][] = [[1, 1], [1, 2], [-1, 3], [1, 5], [-1, 5], [1, 3], [-1, 2], [-1, 1]];
/** a figure is this tall, and its rod goes through its chest */
const CHEST = 0.074;
const FIGURE: P2[] = [[0, 0], [0.0075, 0], [0.0085, 0.005], [0.0062, 0.024], [0.0068, 0.046], [0.0108, 0.066], [0.011, 0.08], [0.0045, 0.088], [0.0074, 0.097], [0, 0.106]];

interface Kicker { B: number; FL: number; FW: number; top: number; field: number; low: number; rod: number; rods: {x: number; team: 1 | -1; at: number[]}[] }
function kickerOf({w, d, h}: ItemSize): Kicker {
    const B = d - 2 * OUT, FL = w - 2 * END, FW = B - 2 * WALL, top = h - COUNTER, field = top - OVER;
    const rods = RODS.map(([team, n], i) => {
        const gap = n === 5 ? FW * 0.176 : n === 3 ? FW * 0.27 : FW * 0.36;
        return {x: -FL / 2 + FL * (i + 0.5) / 8, team, at: Array.from({length: n}, (_, k) => (k - (n - 1) / 2) * gap)};
    });
    return {B, FL, FW, top, field, low: top - CABINET, rod: field + CHEST + 0.008, rods};
}

function tableFootball(size: ItemSize, p: Params): Model {
    const {w, d} = size, k = kickerOf(size), {B, FL, FW, top, field, low} = k, m = new Model(), body = m.slot('body');
    for (const s of [-1, 1]) {
        body.box([0, low, s * (B / 2 - WALL / 2)], [w, CABINET, WALL], {r: 0.004});
        // an end: a block with the goal through it, and a board that closes it outside
        const goal: P2[] = [[-0.1, field], [0.1, field], [0.1, field + 0.085], [-0.1, field + 0.085]];
        body.extrude([s * (w / 2 - 0.012 - (END - 0.012) / 2), 0, 0], [[-FW / 2, low], [FW / 2, low], [FW / 2, top], [-FW / 2, top]], END - 0.012, {axis: 'x', holes: [goal]});
        body.box([s * (w / 2 - 0.006), low, 0], [0.012, CABINET, FW], {r: 0.002});
        m.slot('dark', {finish: DARK}).box([s * (w / 2 - 0.014), field, 0], [0.003, 0.085, 0.2], {r: 0});
        // the counter: ten beads on a wire, pushed to one side
        const team = m.slot(s < 0 ? 'team-a' : 'team-b'), x = s * (w / 2 - END / 2);
        m.slot('rods').tube([[x, top + 0.018, -0.13], [x, top + 0.018, 0.13]], 0.0025, {sides: 6});
        for (const e of [-1, 1]) body.box([x, top - 0.001, e * 0.135], [0.012, COUNTER + 0.001, 0.012], {r: 0.002, seg: 1});
        for (let i = 0; i < 10; i++) team.box([x, top + 0.009, -s * (0.118 - i * 0.0205)], [0.018, 0.018, 0.017], {r: 0});
    }
    body.box([0, low, 0], [FL, 0.02, FW], {r: 0});
    m.slot('field').box([0, field - 0.012, 0], [FL, 0.012, FW], {r: 0});
    // the lines lie on the field like paint
    const lines = m.slot('lines', {finish: WHITE}), T = 0.0006, line = (x: number, z: number, lx: number, lz: number): void => void lines.box([x, field, z], [lx, T, lz], {r: 0});
    line(0, 0, 0.006, FW);
    lines.extrude([0, field, 0], ellipseOutline(0.09, 0.09, 28), T, {holes: [ellipseOutline(0.084, 0.084, 28)]});
    for (const s of [-1, 1]) {
        const [deep, wide] = [Math.min(0.16, FL * 0.14), Math.min(0.38, FW * 0.56)];
        line(s * (FL / 2 - deep), 0, 0.006, wide);
        for (const e of [-1, 1]) line(s * (FL / 2 - deep / 2), e * wide / 2, deep, 0.006);
    }
    lines.sphere([0.012, field, 0.03], 0.0172, {seg: 12});
    // the rods, each with its handle on its team's side, and the figures hanging on them
    const rods = m.slot('rods'), grips = m.slot('handles');
    for (const r of k.rods) {
        const s = r.team, z = (q: number): number => s * q, figures = m.slot(s > 0 ? 'team-a' : 'team-b');
        rods.tube([[r.x, k.rod, z(d / 2 - GRIP + 0.01)], [r.x, k.rod, z(-B / 2 - STUB + 0.01)]], 0.008, {sides: 8});
        grips.lathe([r.x, k.rod, z(d / 2 - GRIP)], [[0, 0], [0.019, 0], [0.0155, 0.018], [0.0168, 0.104], [0.011, GRIP], [0, GRIP]], {seg: 10, tilt: -90 * s});
        grips.tube([[r.x, k.rod, z(-B / 2 - STUB + 0.022)], [r.x, k.rod, z(-B / 2 - STUB)]], 0.011, {sides: 8});
        // where a rod goes through a wall it runs in a bush
        for (const e of [-1, 1]) grips.tube([[r.x, k.rod, e * (B / 2 - 0.002)], [r.x, k.rod, e * (B / 2 + 0.007)]], 0.017, {sides: 8});
        for (const at of r.at) figures.lathe([r.x, k.rod - CHEST, at], FIGURE, {seg: 8, squash: 1.65, crease: 50});
    }
    // legs at the corners, tied at both ends, on feet that can be turned level
    const legs = m.slot('legs'), L = 0.085;
    for (const a of [-1, 1]) {
        for (const e of [-1, 1]) {
            legs.box([a * (w / 2 - L / 2), 0.014, e * (B / 2 - L / 2)], [L, low - 0.014, L], {r: 0.004});
            m.slot('dark', {finish: DARK}).cylinder([a * (w / 2 - L / 2), 0, e * (B / 2 - L / 2)], 0.028, 0.016, {seg: 12, edge: 0});
        }
        legs.box([a * (w / 2 - L / 2), low * 0.36, 0], [0.022, 0.1, B - 2 * L + 0.01], {r: 0.003});
    }
    void p;
    return m;
}

function footballSymbol(size: ItemSize): Plan {
    const {w, d} = size, k = kickerOf(size), {B, FL, FW} = k, s = new Plan().body(rectPath(0, 0, w, B, 0.01)).soft(rectPath(0, 0, FL, FW));
    s.line(linePath([0, -FW / 2], [0, FW / 2]), ellipsePath(0, 0, 0.09));
    for (const r of k.rods) {
        s.line(linePath([r.x, r.team * (d / 2 - GRIP)], [r.x, -r.team * (B / 2 + STUB)]));
        s.body(rectPath(r.x, r.team * (d / 2 - GRIP / 2), 0.036, GRIP, 0.012), ...r.at.map(z => rectPath(r.x, z, 0.02, 0.036, 0.008)));
    }
    return s;
}

const fieldFact = (id: string, de: string, en: string, a: number, b: number) => ({id, label: {de, en}, value: metres(a, b)});

export const games: ItemType[] = [
    {
        id: 'billiard-table', category: 'living', mount: 'floor', name: {de: 'Billardtisch', en: 'Billiard table'}, surface: 0.95,
        keywords: ['billard', 'billiard', 'pool', 'poolbillard', 'pooltisch', 'karambol', 'karambolage', 'snooker', 'queue', 'spieltisch', 'hobbyraum', 'partykeller', 'billiards', 'pool table', 'carom', 'cue', 'games room'],
        size: {w: 2.54, d: 1.42, h: 0.8}, min: {w: 1.9, d: 1.1, h: 0.74}, max: {w: 3.9, d: 2.1, h: 0.88},
        sizes: [
            {label: {de: 'Pool 7 ft', en: 'Pool, 7 ft'}, size: {w: 2.28, d: 1.29, h: 0.8}, params: {kind: 'pool'}},
            {label: {de: 'Pool 8 ft', en: 'Pool, 8 ft'}, size: {w: 2.54, d: 1.42, h: 0.8}, params: {kind: 'pool'}},
            {label: {de: 'Pool 9 ft', en: 'Pool, 9 ft'}, size: {w: 2.84, d: 1.57, h: 0.8}, params: {kind: 'pool'}},
            {label: {de: 'Karambol 2,10 m', en: 'Carom, 2.10 m'}, size: {w: 2.4, d: 1.35, h: 0.8}, params: {kind: 'carom'}},
            {label: {de: 'Karambol 2,84 m', en: 'Carom, 2.84 m'}, size: {w: 3.14, d: 1.72, h: 0.8}, params: {kind: 'carom'}},
        ],
        params: [
            {id: 'kind', label: {de: 'Art', en: 'Kind'}, type: 'select', default: 'pool', options: [
                {value: 'pool', label: {de: 'Pool, sechs Taschen', en: 'Pool, six pockets'}}, {value: 'carom', label: {de: 'Karambol, ohne Taschen', en: 'Carom, no pockets'}},
            ]},
            flag('balls', 'Kugeln und Queues', 'Balls and cues', true),
            flag('room', 'Platz zum Spielen im Plan zeigen', 'Show the room to play on the plan', false),
        ],
        facts: (s, p) => {
            const {L, W} = tableOf(s, p);
            return [fieldFact('field', 'Spielfläche', 'Playing field', L, W), fieldFact('play', `Platz zum Spielen (Queue ${String(CUE).replace('.', ',')} m)`, `Room to play (cue ${CUE} m)`, L + 2 * CUE, W + 2 * CUE)];
        },
        slots: [slot('cloth', 'Tuch', 'Cloth', fabric('#1c7a4c', 'smooth')), slot('frame', 'Rahmen', 'Rails', wood('walnut')), slot('body', 'Korpus und Beine', 'Body and legs', wood('walnut'))],
        build: (s, p) => billiardTable(s, p).parts(), symbol: (s, p) => billiardSymbol(s, p).paths,
    },
    {
        id: 'table-football', category: 'living', mount: 'floor', name: {de: 'Tischkicker', en: 'Table football'},
        keywords: ['kicker', 'kickertisch', 'tischfußball', 'tischfussball', 'tischkicker', 'fußball', 'fussball', 'krökeln', 'wuzzeln', 'töggeli', 'spieltisch', 'hobbyraum', 'partykeller', 'foosball', 'table soccer', 'football table', 'games room'],
        size: {w: 1.4, d: 1.3, h: 0.93}, min: {w: 1.2, d: 1.15, h: 0.85}, max: {w: 1.6, d: 1.45, h: 0.98},
        facts: s => [fieldFact('cabinet', 'Korpus ohne Stangen', 'Cabinet without rods', s.w, s.d - 2 * OUT), fieldFact('field', 'Spielfeld', 'Field', s.w - 2 * END, s.d - 2 * OUT - 2 * WALL)],
        slots: [
            slot('body', 'Korpus', 'Cabinet', wood('beech')), slot('legs', 'Beine', 'Legs', wood('beech')), slot('field', 'Spielfeld', 'Field', plastic('#2f8a4f', 'matt')),
            slot('team-a', 'Mannschaft vorn', 'Team in front', plastic('#c9322b')), slot('team-b', 'Mannschaft hinten', 'Team behind', plastic('#2458b0')),
            slot('rods', 'Stangen', 'Rods', metal('chrome')), slot('handles', 'Griffe', 'Handles', plastic('#1b1b1d', 'matt')),
        ],
        build: (s, p) => tableFootball(s, p).parts(), symbol: s => footballSymbol(s).paths,
    },
];

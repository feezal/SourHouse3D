// Cello and double bass: one set of parts in two true proportions. The measures are those of a 4/4 cello and a 3/4 bass (the size nearly
// every bass has); other sizes are the same instrument a little smaller or larger.
//
// An instrument is made where it would hang by its scroll: y from the lower edge of its body upwards, z from the middle of its ribs to the
// front (the top with the f-holes), x across.
import {plastic, spline} from '../kit/index.ts';
import type {Model} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {V3} from '../../geom/mesh.ts';
import {Skin} from './skin.ts';

export interface Fiddle {
    /** the body: its length, its widths across the lower bout, the waist and the upper bout, the height of its ribs, and how far top and back are arched */
    body: number; lower: number; waist: number; upper: number; ribs: number; arch: [top: number, back: number];
    /** shoulders that fall away to the neck, as a bass has them, not the round ones of a cello */
    sloping: boolean;
    /** from the body's upper edge to the nut, the sounding length of a string, and pegbox with scroll */
    neck: number; string: number; head: number;
    /** how high the fingerboard's upper side stands over the edge of the top where the neck begins */
    over: number;
    /** the fingerboard: its width at the nut and at its end, its length, and the radius it is rounded with */
    board: [nut: number, end: number, length: number, radius: number];
    /** the bridge: height, width, thickness; and how far apart the strings lie on it */
    bridge: [height: number, width: number, thick: number]; spacing: number;
    /** from the bridge to the tailpiece, and the tailpiece's width above */
    after: number; tail: number;
    /** the thinnest and the thickest string, as radii */
    gauge: [number, number];
    /** the scroll's radius; wooden pegs or the brass machines of a bass */
    scroll: number; machines: boolean;
    /** the hair of its bow from frog to tip */
    bow: number;
}
export const CELLO: Fiddle = {
    body: 0.755, lower: 0.44, waist: 0.24, upper: 0.342, ribs: 0.118, arch: [0.026, 0.022], sloping: false, neck: 0.28, string: 0.695, head: 0.2, over: 0.034,
    board: [0.032, 0.064, 0.585, 0.062], bridge: [0.09, 0.092, 0.009], spacing: 0.0155, after: 0.118, tail: 0.078, gauge: [0.0006, 0.0011], scroll: 0.034, machines: false, bow: 0.715,
};
export const BASS: Fiddle = {
    body: 1.11, lower: 0.66, waist: 0.37, upper: 0.505, ribs: 0.2, arch: [0.042, 0.02], sloping: true, neck: 0.435, string: 1.06, head: 0.275, over: 0.055,
    board: [0.043, 0.09, 0.87, 0.09], bridge: [0.165, 0.155, 0.014], spacing: 0.027, after: 0.19, tail: 0.11, gauge: [0.001, 0.0018], scroll: 0.052, machines: true, bow: 0.75,
};
/** The same instrument in another size: everything but the strings' thickness and the bow goes with it. */
export function scaled(f: Fiddle, k: number): Fiddle {
    const s = (v: number): number => v * k, all = <T extends number[]>(v: T): T => v.map(s) as T;
    return {...f, body: s(f.body), lower: s(f.lower), waist: s(f.waist), upper: s(f.upper), ribs: s(f.ribs), arch: all(f.arch), neck: s(f.neck), string: s(f.string), head: s(f.head), over: s(f.over), board: all(f.board),
        bridge: all(f.bridge), spacing: s(f.spacing), after: s(f.after), tail: s(f.tail), scroll: s(f.scroll), bow: f.bow * (0.6 + 0.4 * k)};
}

const DARK: Finish = plastic('#0d0c0b', 'matt'), HAIR: Finish = plastic('#e9e2d0', 'matt');
const rad = Math.PI / 180;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** The plates stand out over the ribs by this much, and are this thick at their edge. */
const OVER = 0.004, EDGE = 0.0035;

/** Half of the body's outline, from the middle of its lower edge up to the neck: x outwards, y upwards. It has a corner above and below the waist. */
export function outlineOf(f: Fiddle): P2[] {
    const a = f.lower / 2, b = f.upper / 2, c = f.waist / 2, L = f.body, heel = f.board[0] * 0.78;
    const low: P2 = [0.9 * a, 0.392 * L], up: P2 = [0.95 * b, 0.668 * L], d1 = low[0] - c, d2 = up[0] - c;
    const lower: P2[] = [[0, 0], [0.3 * a, 0.004 * L], [0.58 * a, 0.022 * L], [0.8 * a, 0.058 * L], [0.94 * a, 0.11 * L], [a, 0.18 * L], [0.985 * a, 0.25 * L], [0.93 * a, 0.31 * L], [0.875 * a, 0.352 * L], [0.868 * a, 0.374 * L], low];
    const middle: P2[] = [low, [c + 0.45 * d1, 0.408 * L], [c + 0.12 * d1, 0.445 * L], [c, 0.52 * L], [c + 0.1 * d2, 0.6 * L], [c + 0.42 * d2, 0.648 * L], up];
    const upper: P2[] = f.sloping
        ? [up, [0.95 * b, 0.69 * L], [b, 0.735 * L], [0.96 * b, 0.79 * L], [0.85 * b, 0.85 * L], [0.68 * b, 0.906 * L], [0.47 * b, 0.952 * L], [0.27 * b, 0.985 * L], [heel, L]]
        : [up, [0.93 * b, 0.69 * L], [0.975 * b, 0.73 * L], [b, 0.79 * L], [0.97 * b, 0.86 * L], [0.86 * b, 0.925 * L], [0.66 * b, 0.968 * L], [0.4 * b, 0.992 * L], [heel, L]];
    const out: P2[] = [];
    for (const [part, per] of [[lower, 2], [middle, 3], [upper, 2]] as const) for (const p of spline<P2>(part, per)) {
        const last = out.at(-1);
        if (last && Math.hypot(last[0] - p[0], last[1] - p[1]) < 1e-6) continue;
        // a curve through points may turn back a little: rows of the plates must not
        out.push([Math.max(0, p[0]), Math.max(last?.[1] ?? 0, p[1])]);
    }
    // both halves meet on the axis above as they do below: the skin is closed
    out.push([0, L]);
    return out;
}
/** The outline further out by `by`, point for point. */
function outer(pts: readonly P2[], by: number): P2[] {
    let high = -Infinity;
    return pts.map((p, i): P2 => {
        const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        // at the two ends it only goes on along the axis, so the halves meet
        const q: P2 = i === 0 ? [0, p[1] - by] : i === pts.length - 1 ? [p[0], p[1] + by] : [p[0] + (b[1] - a[1]) / l * by, p[1] - (b[0] - a[0]) / l * by];
        return [q[0], high = Math.max(high, q[1])];
    });
}

/** How far a plate has risen: `t` from its middle (0) to its edge (1), `s` along the body. */
const risen = (t: number, s: number): number => Math.cos(Math.min(1, t) * Math.PI / 2) ** 1.7 * Math.sin(Math.PI * Math.min(1, Math.max(0, s))) ** 0.55;

/** Everything one has to know of an instrument to put strings, bridge and stand to it. */
export interface Shape {
    f: Fiddle;
    outline: P2[];
    /** the plates' outline */
    rim: P2[];
    /** how high the top lies over the ribs' middle at a place, and the back under it (a positive number) */
    top(x: number, y: number): number;
    back(x: number, y: number): number;
    /** bridge and nut: where the strings cross them, at the instrument's middle */
    bridge: V3; nut: V3;
    /** how far the neck leans back, and the head behind it, in degrees */
    lean: number; headLean: number;
    /** the highest point of the fingerboard along its length, from the nut (0) down */
    board(along: number): V3;
    /** the lowest point of the tailpiece's upper end */
    tailTop: V3;
    /** the total length from the lower edge to the top of the scroll */
    length: number;
}
export function shapeOf(f: Fiddle): Shape {
    const outline = outlineOf(f), rim = outer(outline, OVER), L = f.body;
    const half = (y: number): number => {
        if (y <= rim[0]![1]) return 0;
        for (let i = 1; i < rim.length; i++) if (y <= rim[i]![1]) {
            const [a, b] = [rim[i - 1]!, rim[i]!];
            return b[1] - a[1] < 1e-9 ? b[0] : lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]));
        }
        return rim.at(-1)![0];
    };
    // a plate is level at its edge, rises in a hollow and is round over its middle; along its length it is full early and stays so
    const rise = (x: number, y: number): number => { const w = half(y); return risen(w > 1e-6 ? Math.abs(x) / w : 1, y / L); };
    const top = (x: number, y: number): number => f.ribs / 2 + EDGE + f.arch[0] * rise(x, y), back = (x: number, y: number): number => f.ribs / 2 + EDGE + f.arch[1] * rise(x, y);
    // the strings run from the nut to the bridge; its place follows from their length
    // the strings run from the nut to the bridge, whose place follows from their length. The fingerboard aims a finger's breadth under them
    // there and stands over the top's edge by a given measure: so the neck leans back, and the nut lies behind the top
    const nutY = L + f.neck, edgeZ = f.ribs / 2 + EDGE + f.over;
    let by = nutY - f.string, bz = 0, nutZ = edgeZ;
    for (let i = 0; i < 6; i++) {
        bz = top(0, by) + f.bridge[0];
        nutZ = edgeZ - f.neck * (bz - f.bridge[0] * 0.075 - edgeZ) / (L - by);
        by = nutY - Math.sqrt(Math.max(0, f.string ** 2 - (bz - nutZ) ** 2));
    }
    const lean = Math.atan2(bz - f.bridge[0] * 0.075 - nutZ, nutY - by) / rad;
    const board = (along: number): V3 => [0, nutY - along * Math.cos(lean * rad), nutZ - 0.0012 + along * Math.sin(lean * rad)];
    const tailY = by - f.after;
    return {f, outline, rim, top, back, bridge: [0, by, bz], nut: [0, nutY, nutZ], lean, headLean: lean + 13, board, tailTop: [0, tailY, bz - f.after * 0.24], length: L + f.neck + f.head};
}

/** A point of a frame that leans back by `tilt` about `o`: x across, y along it, z out of its front. */
const inFrame = (o: V3, tilt: number) => (x: number, y: number, z: number): V3 => [o[0] + x, o[1] + y * Math.cos(tilt * rad) + z * Math.sin(tilt * rad), o[2] - y * Math.sin(tilt * rad) + z * Math.cos(tilt * rad)];

/** An f-hole as an outline on the top: for the right half; the left one is its mirror image. `u0`, `u1`: how far out its upper and its lower eye lie. */
function fHole(u0: number, u1: number, yTop: number, len: number): {stem: P2[]; eyes: [P2, number][]} {
    const d = u1 - u0, at = (u: number, y: number): P2 => [u0 + u * d, yTop - y * len];
    const line = spline<P2>([at(0, 0.1), at(0.1, 0.015), at(0.3, 0.07), at(0.37, 0.3), at(0.5, 0.5), at(0.63, 0.7), at(0.7, 0.93), at(0.9, 0.985), at(1, 0.9)], 3);
    const wide = (t: number): number => len * (0.013 + 0.02 * Math.sin(Math.PI * ease(t)) ** 1.5);
    const sides: [P2[], P2[]] = [[], []];
    line.forEach((p, i) => {
        const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, h = wide(i / (line.length - 1));
        sides[0].push([p[0] + (b[1] - a[1]) / l * h, p[1] - (b[0] - a[0]) / l * h]);
        sides[1].push([p[0] - (b[1] - a[1]) / l * h, p[1] + (b[0] - a[0]) / l * h]);
    });
    return {stem: [...sides[0], ...sides[1].reverse()], eyes: [[at(0, 0.1), len * 0.04], [at(1, 0.9), len * 0.054]]};
}

export interface Made { strings?: boolean; pin: number }
/** The instrument itself, in the slots `body`, `fittings`, `bridge`, `strings`, `brass`. `pin`: how far its end pin is out. */
export function fiddle(m: Model, s: Shape, o: Made): void {
    const {f, outline, rim} = s, L = f.body, r = f.ribs / 2, n = outline.length;
    const body = new Skin();
    // the plates: a grid between the two halves of the outline, finer towards the edge where the hollow is
    const C = 8, us = Array.from({length: C + 1}, (_, i) => -Math.cos(Math.PI * i / C));
    for (const [side, arch] of [[1, f.arch[0]], [-1, f.arch[1]]] as const) {
        const at = (j: number, i: number): V3 => [rim[j]![0] * us[i]!, rim[j]![1], side * (r + EDGE + (i % C ? arch * risen(Math.abs(us[i]!), rim[j]![1] / L) : 0))];
        for (let j = 0; j + 1 < n; j++) for (let i = 0; i < C; i++) {
            if (side > 0) body.quad(at(j, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i));
            else body.quad(at(j, i + 1), at(j, i), at(j + 1, i), at(j + 1, i + 1));
        }
        // the edge of the plate, down to the ribs
        for (const k of [1, -1]) for (let j = 0; j + 1 < n; j++) {
            const e = (q: number): V3 => [k * rim[q]![0], rim[q]![1], side * (r + EDGE)], w = (q: number): V3 => [k * outline[q]![0], outline[q]![1], side * r];
            if (k * side > 0) body.quad(e(j), w(j), w(j + 1), e(j + 1));
            else body.quad(w(j), e(j), e(j + 1), w(j + 1));
        }
    }
    for (const k of [1, -1]) for (let j = 0; j + 1 < n; j++) {
        const p = (q: number, z: number): V3 => [k * outline[q]![0], outline[q]![1], z];
        if (k > 0) body.quad(p(j, r), p(j, -r), p(j + 1, -r), p(j + 1, r));
        else body.quad(p(j, -r), p(j, r), p(j + 1, r), p(j + 1, -r));
    }
    const wood = m.slot('body'), dark = m.slot('holes', {finish: DARK}), fit = m.slot('fittings');
    wood.add(body.build({crease: 36}));

    // the f-holes lie on the top, their notches level with the bridge
    const len = 0.18 * L, holes = new Skin(), hole = fHole(0.41 * f.waist / 2, 0.88 * f.waist / 2, s.bridge[1] + len * 0.5, len);
    const on = (p: P2, k: number): V3 => [k * p[0], p[1], s.top(p[0], p[1]) + 0.0012];
    for (const k of [1, -1]) {
        const h = hole.stem.length / 2;
        for (let i = 0; i + 1 < h; i++) {
            const [a, b, c, d] = [hole.stem[i]!, hole.stem[i + 1]!, hole.stem[2 * h - 2 - i]!, hole.stem[2 * h - 1 - i]!];
            if (k > 0) holes.quad(on(a, k), on(b, k), on(c, k), on(d, k));
            else holes.quad(on(a, k), on(d, k), on(c, k), on(b, k));
        }
        for (const [c, q] of hole.eyes) for (let i = 0; i < 10; i++) {
            const p = (j: number): P2 => [c[0] + q * Math.cos(j * Math.PI / 5), c[1] + q * Math.sin(j * Math.PI / 5)];
            if (k > 0) holes.tri(on(c, k), on(p(i), k), on(p(i + 1), k));
            else holes.tri(on(c, k), on(p(i + 1), k), on(p(i), k));
        }
    }
    dark.add(holes.build({crease: 80}));

    // fingerboard: flat below, round above, wider towards its end
    const [wn, we, bl, br] = f.board, edge = wn * 0.22, neckT = wn * 0.95;
    const string = inFrame(s.nut, s.lean), bw = (along: number): number => lerp(wn, we, along / bl);
    const boardRing = (along: number): V3[] => {
        const w = bw(along) / 2, cam = w * w / (2 * br);
        return ([[-w, -cam - edge], [w, -cam - edge], [w, -cam], [w / 2, -cam / 4], [0, 0], [-w / 2, -cam / 4], [-w, -cam]] as P2[]).map(([x, z]) => string(x, -along, z - 0.0012));
    };
    fit.add(new Skin().loft([boardRing(0), boardRing(bl)]).build({crease: 50}));
    // the neck under it: a slim round back that grows into the heel at the body
    const under = (along: number): number => { const w = bw(along) / 2; return w * w / (2 * br) + edge; };
    const neck = new Skin(), rings: V3[][] = [];
    const toBody = (s.nut[1] - L) / Math.cos(s.lean * rad), heelDeep = string(0, -toBody, -under(toBody))[2] + r;
    for (const t of [0, 0.3, 0.55, 0.72, 0.82, 0.9, 0.96, 1.005]) {
        const along = t * toBody, w = bw(along) / 2 - 0.0015, deep = lerp(neckT, heelDeep, ease((t - 0.62) / 0.38) ** 1.6);
        rings.push(Array.from({length: 9}, (_, i): V3 => {
            const a = Math.PI * i / 8;
            return string(w * Math.cos(a), -along, -under(along) + 0.001 - deep * Math.sin(a) ** 0.85);
        }));
    }
    neck.loft(rings);
    // the head: a pegbox that tapers, and the scroll that rolls forward over it
    const head = inFrame(s.nut, s.headLean), R = f.scroll, box = f.head - R * 0.84, deep = neckT * 1.5, w0 = wn / 2 + 0.002, w1 = w0 * 0.74;
    const boxRing = (t: number): V3[] => {
        const w = lerp(w0, w1, t), d = lerp(deep, deep * 0.82, t), y = t * box - 0.004;
        return [head(-w, y, 0), head(w, y, 0), head(w, y, -d * 0.8), head(w * 0.6, y, -d), head(-w * 0.6, y, -d), head(-w, y, -d * 0.8)];
    };
    neck.loft([boxRing(0), boxRing(0.5), boxRing(1)]);
    wood.add(neck.build({crease: 42}));
    dark.box(head(0, box * 0.1, -0.004), [w0 * 1.25, box * 0.78, 0.005], {tilt: s.headLean, r: 0});
    // the scroll winds one and a half times round its eye, narrower in the hand and wider at the eye
    const scroll = new Skin(), cz = -deep * 0.82 + R, cy = box, b = Math.LN2 / (2 * Math.PI), coil: V3[][] = [];
    const turns = 1.55 * 360;
    for (let a = 0; a <= turns + 1e-6; a += 20) {
        const q = R * Math.exp(-b * a * rad), th = q * 0.4, w = lerp(w1, w1 * 1.32, a / turns), dir: P2 = [Math.sin(a * rad), -Math.cos(a * rad)];
        const p = (x: number, rr: number): V3 => head(x, cy + dir[0] * rr, cz + dir[1] * rr);
        coil.push([p(-w, q), p(w, q), p(w, q - th), p(-w, q - th)]);
    }
    scroll.loft(coil);
    const eye = R * Math.exp(-b * turns * rad) * 0.72, ew = w1 * 1.42;
    scroll.loft([-1, 1].map(k => Array.from({length: 10}, (_, i): V3 => head(k * ew, cy + eye * Math.cos(i * Math.PI / 5), cz + eye * Math.sin(i * Math.PI / 5)))));
    wood.add(scroll.build({crease: 40}));
    fit.box(head(0, -0.002, -0.006), [wn + 0.002, 0.008, 0.009], {tilt: s.headLean, r: 0.001});

    // what tunes the strings: wooden pegs, or the machines of a bass with their keys
    m.group({at: s.nut, tilt: s.headLean}, () => {
        [0.16, 0.38, 0.6, 0.82].forEach((t, i) => {
            const side = i % 2 ? 1 : -1, w = lerp(w0, w1, t), y = t * box, z = -lerp(deep, deep * 0.82, t) * 0.5;
            if (!f.machines) {
                fit.cylinder([-side * (w + 0.006), y, z], R * 0.13, 2 * w + 0.012 + R * 0.5, {roll: side * 90, seg: 8, top: R * 0.17, edge: 0});
                fit.sphere([side * (w + R * 0.95), y, z + R * 0.176], R * 0.42, {squash: 0.42, tilt: 90, seg: 8});
                return;
            }
            const brass = m.slot('brass');
            fit.cylinder([-w - 0.002, y, z], R * 0.13, 2 * w + 0.004, {roll: 90, seg: 8, edge: 0});
            brass.cylinder([side * (w + 0.003), y, z], R * 0.24, 0.007, {roll: side * 90, seg: 10, edge: 0});
            brass.tube([[side * (w + 0.012), y - R * 0.3, z], [side * (w + 0.012), y - R * 0.3, z - deep * 0.5 - R * 0.55]], 0.0035, {sides: 6});
            brass.sphere([side * (w + 0.012), y - R * 0.3 - R * 0.28, z - deep * 0.5 - R * 0.85], R * 0.3, {squash: 0.35, roll: 90, seg: 8});
        });
        if (f.machines) for (const k of [-1, 1]) m.slot('brass').box([k * (lerp(w0, w1, 0.5) + 0.001), box * 0.06, -deep * 0.72], [0.003, box * 0.86, deep * 0.5], {r: 0});
    });

    // the bridge stands on the top with two feet, and is cut out between and beside them
    const [bh, bwid, bt] = f.bridge, by = s.bridge[1], foot = s.top(bwid * 0.38, by) - 0.0015, total = s.bridge[2] - foot;
    const halfBridge: P2[] = [[0, 0.28], [0.14, 0.24], [0.24, 0.1], [0.27, 0], [0.5, 0], [0.5, 0.09], [0.38, 0.17], [0.36, 0.27], [0.47, 0.33], [0.48, 0.42], [0.36, 0.47], [0.34, 0.58], [0.44, 0.66], [0.4, 0.86], [0.3, 0.955], [0.15, 0.99]];
    const whole: P2[] = [...halfBridge, [0, 1], ...halfBridge.slice(1).reverse().map(([x, z]): P2 => [-x, z])], shape = whole.map(([x, z]): P2 => [x * bwid, foot + z * total]);
    m.slot('bridge').extrude([0, by - bt / 2, 0], shape, bt, {r: 0.001, crease: 30});
    void bh;

    // the tailpiece hangs between the bridge and the lower edge, wide above
    const t0 = s.tailTop, t1: V3 = [0, L * 0.018, r + EDGE + f.ribs * 0.08], along = Math.hypot(t1[1] - t0[1], t1[2] - t0[2]), tail = inFrame(t0, Math.atan2(t1[2] - t0[2], t0[1] - t1[1]) / rad);
    const tailRing = (t: number): V3[] => {
        const w = lerp(f.tail, f.tail * 0.42, ease(t * 0.9) ** 0.8) / 2, cam = w * 0.22, th = f.tail * 0.09;
        return ([[-w, -cam - th], [w, -cam - th], [w, -cam], [w / 2, -cam / 4], [0, 0], [-w / 2, -cam / 4], [-w, -cam]] as P2[]).map(([x, z]) => tail(x, -t * along, z));
    };
    fit.add(new Skin().loft([0, 0.3, 0.65, 1].map(tailRing)).build({crease: 50}));
    fit.box([0, -0.001, r - 0.004], [f.tail * 0.5, 0.008, EDGE + 0.012], {r: 0.001});
    fit.tube([tail(0, -along + 0.01, -f.tail * 0.1), [0, 0.003, r + EDGE + 0.006], [0, -0.004, r * 0.75]], 0.0018, {sides: 5});

    // the end pin: a socket in the lower rib, a rod, a rubber tip
    fit.cylinder([0, -f.ribs * 0.22, 0], f.ribs * 0.07, f.ribs * 0.22 + 0.01, {top: f.ribs * 0.11, seg: 10, edge: 0});
    m.slot('strings').cylinder([0, -o.pin, 0], 0.005, o.pin, {seg: 8, edge: 0});
    m.slot('tip', {finish: plastic('#141414', 'matt')}).sphere([0, -o.pin - 0.006, 0], 0.011, {seg: 8});

    if (o.strings === false) return;
    for (let i = 0; i < 4; i++) {
        const k = i - 1.5, g = lerp(f.gauge[1], f.gauge[0], i / 3), x = k * f.spacing, peg = 0.16 + 0.22 * [1, 0, 2, 3][i]!;
        m.slot('strings').tube([
            head(k * wn * 0.12, peg * box, -deep * 0.45), head(k * wn * 0.21, 0.004, 0.0015 + g), [x, by, s.bridge[2] - x * x / (2 * f.board[3]) + g],
            tail(k * f.tail * 0.19, -0.012, 0.002),
        ], g, {sides: 5});
    }
}

/** A bow from its screw (at the origin) along y to its tip; its hair looks to +z. */
export function bow(m: Model, f: Fiddle, at: V3, pose: {tilt?: number; roll?: number; turn?: number} = {}): void {
    const len = f.bow, heavy = f.machines ? 1.25 : 1;
    m.group({at, ...pose}, () => {
        const stick = m.slot('bow'), fit = m.slot('fittings');
        const line = spline<V3>([[0, 0, -0.02 * heavy], [0, len * 0.3, -0.014], [0, len * 0.62, -0.009], [0, len * 0.9, -0.012], [0, len, -0.02]], 3);
        stick.tube(line, 0.0045 * heavy, {sides: 6, scale: t => 1 - 0.45 * t});
        fit.box([0, 0.012, -0.012 * heavy], [0.012 * heavy, 0.048 * heavy, 0.024 * heavy], {r: 0.002});
        m.slot('strings').cylinder([0, -0.016, -0.02 * heavy], 0.0055 * heavy, 0.018, {seg: 8});
        stick.box([0, len - 0.022, -0.011], [0.009, 0.024, 0.022], {r: 0.002});
        m.slot('hair', {finish: HAIR}).box([0, 0.05 * heavy, 0], [0.011 * heavy, len - 0.05 * heavy - 0.004, 0.0016], {r: 0});
    });
}


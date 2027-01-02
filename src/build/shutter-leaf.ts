// The leaves of hinged shutters and the iron they hang on. In the model of the opening (build/openings.ts), closed; which of their faces
// looks where is told at the head of geom/shutters.ts.
import {alongGrain, extrude, roundedBox} from '../catalog/kit/shapes.ts';
import type {P2, Shaper} from '../catalog/kit/index.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {BATTEN, HALF_HEART, type HingedShutters, LEAF, type ShutterLeaf, boarding, heartOf, leafAt} from '../geom/shutters.ts';
import type {Finish} from '../model/types.ts';

/** Forged and painted black. */
export const IRON: Finish = {material: 'metal-painted', color: '#2b2c2e'};
/** Where a leaf hangs in the model, and to which side it goes from there. */
export interface LeafSeat { x: number; z: number; to: 1 | -1 }
export type Range = readonly [number, number];

/** the strip of wood over the joint of a pair, on the outside */
const STRIP = {wide: 0.036, thick: 0.01};
/** the edges of boards are taken off: that is what shows each of them */
const EDGE = 0.0035;
/** strap on the leaf, pin in the wall */
const STRAP = 0.004, PIN = 0.006, KNUCKLE = 0.0095;

/** Grain along the piece, which is the way it was extruded; `n` cuts each from another place of the wood. */
const grainUp = (m: MeshData, n: number): MeshData => {
    const uvs = m.uvs.slice();
    for (let i = 0; i < uvs.length; i += 2) [uvs[i], uvs[i + 1]] = [m.uvs[i + 1]! + n * 0.61, m.uvs[i]! + n * 0.385];
    return {...m, uvs};
};
/** One sawn piece between these planes, its long edges taken off. 28 triangles: a house has hundreds. */
export function plank(s: Shaper, x: Range, y: Range, z: Range, along: 'x' | 'y', n: number, edge = EDGE): void {
    const [w, h, d] = [x[1] - x[0], y[1] - y[0], z[1] - z[0]], cx = (x[0] + x[1]) / 2, cy = (y[0] + y[1]) / 2, cz = (z[0] + z[1]) / 2;
    const section = (a: number, b: number): P2[] => {
        const c = Math.min(edge, a / 3, b / 3), p = a / 2, q = b / 2;
        return [[-p + c, -q], [p - c, -q], [p, -q + c], [p, q - c], [p - c, q], [-p + c, q], [-p, q - c], [-p, -q + c]];
    };
    if (along === 'y') s.add(grainUp(extrude(section(w, d), h), n), [cx, y[0], cz]);
    else s.add(grainUp(extrude(section(d, h), w, {axis: 'x'}), n), [cx, cy, cz]);
}

/** The wood of one leaf. `heart`: how high it is wanted. */
export function shutterLeaf(s: Shaper, h: HingedShutters, l: ShutterLeaf, seat: LeafSeat, heart: number | undefined): void {
    const ends = [seat.x + seat.to * l.dx0, seat.x + seat.to * l.dx1], x: Range = [Math.min(...ends), Math.max(...ends)], y: Range = [h.y0, h.y1], z: Range = [seat.z + l.dz0, seat.z + l.dz1];
    const seed = l.index * 7;
    if (h.style === 'panel' || h.style === 'louvre') framed(s, h.style, x, y, z, seed);
    else {
        const cut = h.style === 'heart' ? heartOf(h, heart) : null;
        boarded(s, x, y, z, seed, cut && cut.height > 0.005 ? cut : null);
    }
    if (h.leaves.length > 1 && l.index === 1) {
        const at = seat.x + seat.to * l.dx1;
        plank(s, [at - STRIP.wide / 2, at + STRIP.wide / 2], y, [z[0] - STRIP.thick, z[0]], 'y', seed + 5, 0.003);
    }
}

/** Stiles and rails; slats in the upper third and raised panels below, or slats all over. */
function framed(s: Shaper, style: 'panel' | 'louvre', x: Range, y: Range, z: Range, seed: number): void {
    const w = x[1] - x[0], h = y[1] - y[0], stile = Math.min(0.07, w / 5), rail = Math.min(0.08, h / 9), foot = Math.min(0.11, h / 7);
    // one that is as wide as a door has a post in the middle
    const cols = Math.max(1, Math.round(w / 0.62)), field = (w - (cols + 1) * stile) / cols;
    const post = (i: number): number => x[0] + i * (stile + field);
    plank(s, [x[0], x[0] + stile], y, z, 'y', seed);
    plank(s, [x[1] - stile, x[1]], y, z, 'y', seed + 1);
    /** the fields between the rails, from below */
    const inner = h - rail - foot, rows: [low: number, high: number, slats: boolean][] = [];
    const low = y[0] + foot, high = y[1] - rail;
    if (style === 'louvre') {
        const n = h > 1 ? 2 : 1, each = (inner - (n - 1) * rail) / n;
        for (let i = 0; i < n; i++) rows.push([low + i * (each + rail), low + i * (each + rail) + each, true]);
    } else {
        const slats = Math.min(inner * 0.36, 0.62), below = inner - slats - rail, n = below > 0.56 ? 2 : 1, each = (below - (n - 1) * rail) / n;
        for (let i = 0; i < n; i++) rows.push([low + i * (each + rail), low + i * (each + rail) + each, false]);
        rows.push([high - slats, high, true]);
    }
    const across: Range = [x[0] + stile, x[1] - stile];
    plank(s, across, [y[0], low], z, 'x', seed + 2);
    plank(s, across, [high, y[1]], z, 'x', seed + 3);
    rows.slice(0, -1).forEach((r, i) => plank(s, across, [r[1], r[1] + rail], z, 'x', seed + 4 + i));
    const mid = (z[0] + z[1]) / 2;
    for (const [a, b, slats] of rows) for (let c = 0; c < cols; c++) {
        const left = post(c) + stile, cx = left + field / 2;
        if (c > 0) plank(s, [post(c), left], [a, b], z, 'y', seed + 8 + c);
        if (slats) louvres(s, cx, field, a, b, mid, seed);
        else {
            s.box([cx, a, mid], [field, b - a, 0.012], {r: 0});
            // raised in the middle, on both faces
            const rim = Math.min(0.035, field / 5, (b - a) / 5), size: V3 = [field - 2 * rim, b - a - 2 * rim, 0.026];
            s.add(alongGrain(roundedBox(size, 0.007, 1), ...size), [cx, a + rim, mid]);
        }
    }
}
/** Slats that lie over each other: air comes through, looks and rain do not. Their outer edge is the lower one. */
function louvres(s: Shaper, cx: number, w: number, y0: number, y1: number, z: number, seed: number): void {
    const lean = 55, n = Math.max(1, Math.round((y1 - y0) / 0.034)), pitch = (y1 - y0) / n, thick = 0.007;
    const c = Math.cos((lean * Math.PI) / 180), d = Math.sin((lean * Math.PI) / 180), deep = (LEAF - 0.002 - thick * d) / c;
    for (let i = 0; i < n; i++) {
        const y = y0 + (i + 0.5) * pitch, m = roundedBox([w, thick, deep], 0), t = m.positions.slice(), q = m.normals.slice(), uvs = m.uvs.slice();
        for (const a of [t, q]) for (let k = 0; k < a.length; k += 3) {
            const [v, u] = [a[k + 1]! - (a === t ? thick / 2 : 0), a[k + 2]!];
            a[k + 1] = v * c + u * d;
            a[k + 2] = u * c - v * d;
        }
        for (let k = 0; k < uvs.length; k += 2) uvs[k] = uvs[k]! + (seed + i) * 0.61;
        s.add({...m, positions: t, normals: q, uvs}, [cx, y, z]);
    }
}

/** Upright boards on battens, which are on the side of the house: open, one sees them. */
function boarded(s: Shaper, x: Range, y: Range, z: Range, seed: number, heart: {height: number; middle: number} | null): void {
    const w = x[1] - x[0], h = y[1] - y[0], n = Math.max(2, Math.round(w / 0.115)), each = w / n, cx = (x[0] + x[1]) / 2;
    for (let i = 0; i < n; i++) {
        const b: Range = [x[0] + i * each, x[0] + (i + 1) * each], half = heart ? heart.height * HALF_HEART[8]![0] : 0;
        if (!heart || b[1] <= cx - half + 1e-4 || b[0] >= cx + half - 1e-4) plank(s, b, y, z, 'y', seed + i);
        else for (const p of boardAround(b, y, cx, heart)) s.add(grainOf(extrude(p.outline, z[1] - z[0], {axis: 'z', r: EDGE, seg: 1, ...(p.holes ? {holes: p.holes} : {})}), seed + i), [0, 0, (z[0] + z[1]) / 2]);
    }
    boarding(w, h).battens.forEach(([a, b], i) => plank(s, [x[0] + 0.035, x[1] - 0.035], [y[0] + a, y[0] + b], [z[1] - 0.001, z[1] + BATTEN], 'x', seed + 20 + i, 0.006));
}
/** A flat piece whose grain runs up. */
const grainOf = (m: MeshData, n: number): MeshData => {
    const uvs = m.uvs.slice();
    for (let i = 0; i < uvs.length; i += 2) if (Math.abs(m.normals[(i / 2) * 3 + 2]!) > 0.5) [uvs[i], uvs[i + 1]] = [m.uvs[i + 1]! + n * 0.61, m.uvs[i]! + n * 0.385];
    return {...m, uvs};
};

/** What the heart leaves of one board: the board with a hole or a notch in it, or a piece below and one above. */
export function boardAround([a, b]: Range, [y0, y1]: Range, cx: number, {height, middle}: {height: number; middle: number}): {outline: P2[]; holes?: P2[][]}[] {
    // the upper and the lower edge of the heart from left to right, each with points where the board ends
    const wide = HALF_HEART[8]![0], chain = (half: typeof HALF_HEART): P2[] => {
        const right = half.map(([x, y]): P2 => [cx + (x / wide) * wide * height, middle + y * height]), all = [...right.slice(1).map(([x, y]): P2 => [2 * cx - x, y]).toReversed(), ...right];
        const at = (x: number): P2 | null => {
            const i = all.findIndex((p, k) => k > 0 && all[k - 1]![0] < x && p[0] >= x);
            if (i < 1) return null;
            const [p, q] = [all[i - 1]!, all[i]!];
            return [x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])];
        };
        const [l, r] = [at(a), at(b)];
        return [...(l ? [l] : []), ...all.filter(p => p[0] > a + 1e-5 && p[0] < b - 1e-5), ...(r ? [r] : [])];
    };
    const top = chain(HALF_HEART.slice(0, 9)), low = chain(HALF_HEART.slice(8).toReversed());
    const l = cx - wide * height < a + 1e-5, r = cx + wide * height > b - 1e-5;
    // where the two edges meet there is one point, not two
    const closed = (p: P2[]): P2[] => p.filter((q, i) => { const o = p[(i + p.length - 1) % p.length]!; return Math.hypot(q[0] - o[0], q[1] - o[1]) > 1e-5; });
    if (l && r) return [{outline: closed([[a, y0], [b, y0], ...low.toReversed()])}, {outline: closed([...top, [b, y1], [a, y1]])}];
    if (r) return [{outline: closed([[a, y0], [b, y0], ...low.toReversed(), ...top, [b, y1], [a, y1]])}];
    if (l) return [{outline: closed([[a, y0], [b, y0], [b, y1], [a, y1], ...top, ...low.toReversed()])}];
    return [{outline: [[a, y0], [b, y0], [b, y1], [a, y1]], holes: [closed([...low, ...top.toReversed()])]}];
}

/** Heights of the hinges: at the battens, or at the upper and the lower rail. */
function hingeHeights(h: HingedShutters, l: ShutterLeaf): number[] {
    const tall = h.y1 - h.y0;
    if (h.style === 'boards' || h.style === 'heart') return boarding(l.dx1 - l.dx0, tall).battens.map(([a, b]) => h.y0 + (a + b) / 2);
    return [h.y0 + Math.min(0.11, tall / 7) / 2, h.y1 - Math.min(0.08, tall / 9) / 2];
}
/** Straps on the face that looks out when it is closed, with the eyes that go over the pins. */
export function shutterStraps(s: Shaper, h: HingedShutters, l: ShutterLeaf, seat: LeafSeat): void {
    const boards = h.style === 'boards' || h.style === 'heart', w = l.dx1 - l.dx0, long = boards ? Math.min(0.5, w * 0.78) : Math.min(0.22, w * 0.45);
    const z = seat.z + l.dz0 - STRAP, high = 0.032;
    for (const y of hingeHeights(h, l)) {
        // it gets narrower to its end, which is round
        const shape: P2[] = [[0, -high / 2], [long - 0.02, -high / 3], [long - 0.006, -high / 5], [long, 0], [long - 0.006, high / 5], [long - 0.02, high / 3], [0, high / 2]];
        s.add(extrude(shape.map(([x, v]): P2 => [seat.x + seat.to * x, y + v]), STRAP, {axis: 'z'}), [0, 0, z + STRAP / 2]);
        // cranked from the pin to the leaf
        if (l.dz0 > 0) s.box([seat.x + seat.to * 0.004, y - high / 2, seat.z + (l.dz0 - STRAP) / 2], [0.006, high, l.dz0], {r: 0});
        s.cylinder([seat.x, y - high / 2, seat.z], KNUCKLE, high, {seg: 10, edge: 0});
    }
}
/** What stays at the wall: the pins, and a catch below each leaf that holds it open. `f`: x of the model against u of the wall. */
export function shutterFittings(s: Shaper, h: HingedShutters, l: ShutterLeaf, f: number): void {
    const at = (q: {u: number; out: number}, y: number): V3 => [q.u * f, y, -q.out], side = l.side * f, x = l.hinge.u * f, z = -l.hinge.out;
    for (const y of hingeHeights(h, l)) {
        s.cylinder([x, y - 0.034, z], PIN, 0.062, {seg: 8, edge: 0});
        s.box([x + side * 0.008, y - 0.034, z + 0.045], [0.022, 0.014, 0.1], {r: 0});
    }
    const wide = 0.026, dx = l.dx0 + (l.dx1 - l.dx0) * 0.78, front = l.dz1 + 0.007, y = h.y0 - 0.007;
    s.bar([at(leafAt(l, l.turn, dx, l.dz0 - 0.075), y), at(leafAt(l, l.turn, dx, front), y)], 0.012, 0.005);
    const [p, q] = [leafAt(l, l.turn, dx - wide / 2, front), leafAt(l, l.turn, dx + wide / 2, front)];
    s.bar([at(p, y + 0.018), at(q, y + 0.018)], 0.004, 0.045);
}

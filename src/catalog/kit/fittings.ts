// Water and heat: taps, showers, bowls, hobs, the face of an oven. Used by the kitchen and bath sets.
import {MeshBuilder} from '../../geom/mesh.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {Model} from './model.ts';
import {board, inset} from './cabinet.ts';
import type {Span} from './cabinet.ts';
import {ellipseOutline, rectOutline, roundPath, smooth} from './shapes.ts';
import type {P2} from './shapes.ts';

const D = Math.PI / 180;

/** A single-lever tap standing at `at`, its spout to the front. */
export function tap(m: Model, slot: string, at: V3, o: {h?: number; reach?: number; neck?: 'swan' | 'low'} = {}): void {
    const s = m.slot(slot), [x, y, z] = at, h = o.h ?? 0.3, reach = o.reach ?? 0.2;
    s.cylinder(at, 0.026, 0.006).cylinder([x, y + 0.006, z], 0.019, Math.min(0.09, h * 0.6));
    if (o.neck === 'low') {
        // washbasins: a stout body with a flat spout, the lever on top
        s.cylinder([x, y, z], 0.021, h);
        s.bar([[x, y + h * 0.72, z], [x, y + h * 0.62, z + reach]], 0.03, 0.016, {r: 0.005});
        s.box([x, y + h + 0.004, z + 0.02], [0.018, 0.008, 0.085], {tilt: -14, r: 0.003});
        return;
    }
    const arc: V3[] = [[x, y + 0.05, z]];
    const r = reach / 2;
    for (let a = 180; a >= -20; a -= 20) arc.push([x, y + h - r + r * Math.sin(a * D), z + r + r * Math.cos(a * D)]);
    s.tube(arc, 0.0105, {sides: 10});
    s.tube([[x + 0.015, y + 0.055, z], [x + 0.045, y + 0.062, z], [x + 0.1, y + 0.092, z]], 0.005);
}
/** A mixer on the wall (its middle), for tubs and showers. */
export function wallMixer(m: Model, slot: string, at: V3, w = 0.27): void {
    const s = m.slot(slot), [x, y, z] = at;
    s.tube([[x - w / 2, y, z + 0.055], [x + w / 2, y, z + 0.055]], 0.021, {sides: 14});
    for (const q of [-1, 1]) s.tube([[x + q * 0.075, y, z], [x + q * 0.075, y, z + 0.05]], 0.026, {sides: 14});
    for (const q of [-1, 1]) s.tube([[x + q * (w / 2 - 0.035), y, z + 0.055], [x + q * (w / 2 + 0.004), y, z + 0.055]], 0.0245, {sides: 14});
}
/** Rain head, riser, mixer and hand shower on the wall at z; `y` is the shower's floor. */
export function showerSet(m: Model, slot: string, at: V3, height = 2.1): void {
    const s = m.slot(slot), [x, y, z] = at, my = y + 1.05, top = y + height;
    wallMixer(m, slot, [x, my, z]);
    s.tube(roundPath([[x, my, z + 0.055], [x, top, z + 0.055], [x, top, z + 0.42]], 0.05, 6), 0.0105, {sides: 10});
    s.tube([[x, top - 0.2, z], [x, top - 0.2, z + 0.055]], 0.009);
    s.cylinder([x, top - 0.045, z + 0.4], 0.125, 0.01, {seg: 32}).cylinder([x, top - 0.036, z + 0.4], 0.016, 0.034);
    s.tube([[x + 0.02, my + 0.5, z + 0.06], [x + 0.02, my + 0.66, z + 0.1]], 0.012);
    s.cylinder([x + 0.02, my + 0.64, z + 0.1], 0.05, 0.018, {tilt: -65});
    const hose: V3[] = [];
    for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        hose.push([x + 0.05 + 0.1 * Math.sin(t * Math.PI), my + 0.02 + 0.48 * t - 0.42 * Math.sin(t * Math.PI) * (1 - t * 0.5), z + 0.07]);
    }
    s.tube(hose, 0.006);
}

/** An open box with rounded corners hanging below `y`: a sink's bowl or a shower drain. */
export function bowl(m: Model, slot: string, at: V3, size: [number, number], depth: number, o: {corner?: number; wall?: number; drain?: string; oval?: boolean} = {}): P2[] {
    const [w, d] = size, wall = o.wall ?? 0.003, c = o.corner ?? 0.035, [x, y, z] = at;
    const line = (by: number): P2[] => (o.oval ? ellipseOutline(w / 2 + by, d / 2 + by, 32) : rectOutline(w + 2 * by, d + 2 * by, c + by, 4));
    m.slot(slot).extrude([x, y - depth, z], line(wall), depth, {holes: [line(0)]}).extrude([x, y - depth, z], line(0.001), 0.004);
    if (o.drain) m.slot(o.drain).cylinder([x, y - depth + 0.004, z], 0.032, 0.003, {seg: 20}).cylinder([x, y - depth + 0.007, z], 0.014, 0.003);
    return line(0).map(([a, b]): P2 => [a + x, b + z]);
}

/** Where the zones of a hob are: x, z, radius for a glass of w × d. */
export function hobZones(w: number, d: number): [number, number, number][] {
    const a = w / 2, b = d / 2, big = Math.min(0.105, d * 0.21), small = big * 0.74;
    const four: [number, number, number][] = [[-a + big + 0.05, b - big - 0.07, big], [-a + big + 0.05, -b + small + 0.04, small], [a - big - 0.05, -b + big + 0.04, big], [a - big - 0.05, b - small - 0.07, small]];
    return w > 0.72 ? [...four, [0, -0.01, big * 1.15]] : w < 0.4 ? [[0, b - big - 0.07, Math.min(big, a - 0.03)], [0, -b + small + 0.04, small]] : four;
}
/** A hob lying on `y`. */
export function hob(m: Model, at: V3, w: number, d: number, kind: 'glass' | 'gas', o: {glass: string; marks: string; metal: string}): void {
    const [x, y, z] = at, zones = hobZones(w, d);
    if (kind === 'glass') {
        m.slot(o.glass).slab([x, y, z], [w, 0.006, d], {corner: 0.008, r: 0.001});
        const s = m.slot(o.marks);
        for (const [zx, zz, r] of zones) {
            s.extrude([x + zx, y + 0.006, z + zz], ellipseOutline(r, r, 36), 0.0006, {holes: [ellipseOutline(r - 0.0022, r - 0.0022, 36)]});
            for (const t of [0, 90]) s.box([x + zx, y + 0.006, z + zz], [0.03, 0.0006, 0.0016], {r: 0, turn: t});
        }
        // the touch controls
        for (let i = 0; i < 5; i++) s.box([x + (i - 2) * 0.034, y + 0.006, z + d / 2 - 0.028], [0.012, 0.0006, 0.003], {r: 0});
        return;
    }
    m.slot(o.metal).slab([x, y, z], [w, 0.008, d], {corner: 0.012, r: 0.002});
    const iron = m.slot(o.glass);
    for (const [zx, zz, r] of zones) {
        iron.cylinder([x + zx, y + 0.008, z + zz], r * 0.42, 0.014, {seg: 16, edge: 0}).cylinder([x + zx, y + 0.022, z + zz], r * 0.36, 0.006, {seg: 16, edge: 0.001});
        const a = r * 1.12;
        for (const t of [0, 90]) iron.box([x + zx, y + 0.036, z + zz], [a * 2, 0.009, 0.009], {r: 0, turn: t});
        for (const q of [-1, 1]) {
            iron.box([x + zx + q * a, y + 0.008, z + zz], [0.01, 0.037, a * 2], {r: 0});
            iron.box([x + zx, y + 0.036, z + zz + q * a], [a * 2, 0.009, 0.01], {r: 0});
        }
    }
    for (let i = 0; i < zones.length; i++) m.slot(o.metal).cylinder([x + (i - (zones.length - 1) / 2) * 0.05, y + 0.008, z + d / 2 - 0.032], 0.017, 0.022, {seg: 12});
}

/** The face of an oven (or, with `micro`, of a microwave) on the plane z: controls above, a window in the door, a bar to pull. */
export function ovenFace(m: Model, x: Span, y: Span, z: number, o: {metal: string; glass: string; marks: string; handle: string; window: string; knobs?: number; micro?: boolean}): void {
    const t = 0.02, face = z + t, w = x[1] - x[0], cx = (x[0] + x[1]) / 2;
    if (o.micro) {
        const door: Span = [x[0], x[1] - Math.min(0.13, w * 0.24)];
        board(m.slot(o.glass), inset(door, 0.0015), y, [z, face], 0.0015);
        board(m.slot(o.window), [door[0] + 0.045, door[1] - 0.05], inset(y, 0.05), [face, face + 0.0008]);
        const p: Span = [door[1] + 0.0015, x[1]], pc = (p[0] + p[1]) / 2;
        board(m.slot(o.metal), p, y, [z, face], 0.0015);
        board(m.slot(o.glass), inset(p, 0.016), [y[1] - 0.065, y[1] - 0.025], [face, face + 0.0008]);
        m.slot(o.handle).cylinder([pc, y[0] + (y[1] - y[0]) * 0.42, face], 0.02, 0.018, {tilt: -90, seg: 20});
        m.slot(o.handle).handle([door[1] - 0.025, (y[0] + y[1]) / 2, face], 'bar', (y[1] - y[0]) * 0.72, {vertical: true});
        return;
    }
    const strip = Math.min(0.1, (y[1] - y[0]) * 0.2), door: Span = [y[0], y[1] - strip - 0.003];
    board(m.slot(o.metal), x, [y[1] - strip, y[1]], [z, face], 0.0015);
    const cy = y[1] - strip / 2, n = o.knobs ?? 2;
    board(m.slot(o.glass), [cx - 0.055, cx + 0.055], [cy - 0.018, cy + 0.018], [face, face + 0.001]);
    board(m.slot(o.marks), [cx - 0.026, cx + 0.026], [cy - 0.007, cy + 0.007], [face + 0.001, face + 0.0014]);
    for (let i = 0; i < n; i++) {
        // half of them left of the display, half right
        const side = i < n / 2 ? -1 : 1, k = side < 0 ? n / 2 - 1 - i : i - n / 2;
        const kx = cx + side * (0.115 + Math.max(0, k) * Math.min(0.065, (w / 2 - 0.15) / Math.max(1, n / 2 - 0.5)));
        m.slot(o.handle).cylinder([kx, cy, face], 0.019, 0.022, {tilt: -90, seg: 20, top: 0.017});
    }
    board(m.slot(o.glass), x, door, [z, face], 0.0015);
    board(m.slot(o.window), inset(x, w * 0.14), [door[0] + (door[1] - door[0]) * 0.16, door[1] - (door[1] - door[0]) * 0.24], [face, face + 0.0008]);
    m.slot(o.handle).handle([cx, door[1] - 0.045, face], 'bar', w * 0.84, {out: 0.036, r: 0.008});
}

/** A smooth skin over rings of the same number of points, from the bottom up; counter-clockwise from above looks outwards. */
export function loft(rings: readonly (readonly V3[])[], o: {inside?: boolean; bottom?: boolean; top?: boolean} = {}): MeshData {
    const b = new MeshBuilder(), n = rings[0]!.length, out = new MeshBuilder();
    let v = 0;
    rings.forEach((ring, j) => {
        if (j) v += Math.hypot(...[0, 1, 2].map(k => ring[0]![k]! - rings[j - 1]![0]![k]!));
        let u = 0;
        for (let i = 0; i <= n; i++) {
            const p = ring[i % n]!, q = ring[(i + n - 1) % n]!;
            if (i) u += Math.hypot(p[0] - q[0], p[2] - q[2]);
            b.vertex(p, [0, 1, 0], u, v);
        }
    });
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, c = a + n + 1;
        if (o.inside) {
            b.triangle(a, a + 1, c + 1);
            b.triangle(a, c + 1, c);
        } else {
            b.triangle(a, c + 1, a + 1);
            b.triangle(a, c, c + 1);
        }
    }
    out.append(smooth(b.build()));
    if (o.bottom) out.polygon(rings[0]!, {normal: [0, o.inside ? 1 : -1, 0]});
    if (o.top) out.polygon(rings.at(-1)!, {normal: [0, 1, 0]});
    return out.build();
}
/** An outline as a ring for `loft`, scaled and shifted. */
export const ringAt = (line: readonly P2[], y: number, sx = 1, sz = sx, z = 0): V3[] => line.map(([a, b]): V3 => [a * sx, y, b * sz + z]);

/** Straight at the back, round to the front: WCs, bidets, seats. Its middle is the middle of its size. */
export function dOutline(w: number, d: number, straight = 0.42, corner = 0.03): P2[] {
    const a = w / 2, z0 = -d / 2, zs = z0 + d * straight, out: P2[] = [];
    for (let i = 0; i <= 24; i++) {
        const t = Math.PI * i / 24;
        out.push([a * Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.86), zs + (d / 2 - zs) * Math.pow(Math.sin(t), 0.92)]);
    }
    const c = Math.min(corner, a / 2);
    for (const [cx, from] of [[-a + c, 180], [a - c, 270]] as P2[]) for (let i = 0; i <= 4; i++) {
        const t = (from + i * 22.5) * D;
        out.push([cx + c * Math.cos(t), z0 + c + c * Math.sin(t)]);
    }
    return out;
}

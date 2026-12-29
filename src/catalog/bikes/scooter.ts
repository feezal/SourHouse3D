// The two scooters. Their bodies are skins over a few sections, as sheet metal and fairings are: the classic one a
// rounded shell with a leg shield that arches over the front mudguard, a bench and chrome; the modern one a pointed nose
// with its lamps, a stepped seat, a windscreen and a dark lower part. Shapes of our own that show the kind, no maker's.
//
// Coordinates as in layout.ts: z forward from the rear axle, y up, x to the rider's left.
import {Model, lacquer, lathe, plastic, spline, surface} from '../kit/index.ts';
import type {Shaper} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemPart, Params} from '../types.ts';
import {standing} from './entry.ts';
import {scooterLayout} from './layout.ts';
import type {P2, ScooterKind, ScooterLayout, V3} from './layout.ts';

const RAD = Math.PI / 180;
const LENS = lacquer('#f1f4f2', 'high'), RED = lacquer('#a81b19', 'high'), AMBER = lacquer('#e08a1c', 'high'), PLATE = plastic('#ecece8'), DARK = plastic('#17181a', 'satin'), MIRROR: Finish = {material: 'metal', params: {kind: 'chrome'}};
/** a point of a rounded outline: 2 is an ellipse, more is boxier */
const round = (a: number, n: number): P2 => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** (2 / n), Math.sign(s) * Math.abs(s) ** (2 / n)]; };

/** A closed skin over sections: `rows` are smoothed, `at` says where the point of a row at an angle is. */
function skin<T extends number[]>(rows: readonly T[], nu: number, per: number, at: (row: T, a: number) => V3): ReturnType<typeof surface> {
    const fine = spline(rows, per);
    return surface(nu, fine.length - 1, (u, v) => at(fine[Math.round(v * (fine.length - 1))]!, 2 * Math.PI * u - Math.PI / 2));
}

class Scooter {
    readonly m = new Model();
    readonly l: ScooterLayout;
    readonly k: ScooterKind;
    readonly classic: boolean;
    readonly w: number;
    constructor(l: ScooterLayout) {
        this.l = l;
        this.k = l.kind;
        this.classic = l.kind.look === 'classic';
        this.w = l.kind.wheelbase;
    }
    slot(id: string): Shaper { return this.m.slot(id); }
    fixed(id: string, finish: Finish): Shaper { return this.m.slot(id, {finish}); }

    parts(): ItemPart[] {
        standing(this.m, this.l, () => {
            this.wheel(this.l.rear, this.k.wheels[1], false);
            this.wheel(this.l.front, this.k.wheels[0], true);
            this.front();
            this.floor();
            this.body();
            this.seat();
            this.bars();
            this.tail();
            this.stand();
        });
        return this.m.parts();
    }

    wheel(c: P2, [d, wide]: P2, front: boolean): void {
        const R = d / 2, t = wide / 2, rimR = this.classic ? 0.127 : 0.165, h = (R - rimR) / 2, rc = R - h, at: V3 = [0, c[1], c[0]], turned = {roll: 90};
        const prof: P2[] = [];
        for (let i = 0; i <= 12; i++) { const a = (-126 + 21 * i) * RAD, [x, y] = round(a, 2.6); prof.push([rc + h * x, t * y]); }
        this.slot('rubber').add(lathe(prof, 48, {crease: 60}), at, turned);
        const hw = t * 0.72, rims = this.slot('rims');
        if (this.classic) {
            // a pressed steel wheel with a bright cap
            rims.add(lathe([[rimR + 0.012, hw], [rimR, hw], [rimR - 0.012, hw * 0.7], [rimR * 0.62, hw * 0.55], [0.03, hw * 0.75], [0, hw * 0.75]], 32, {crease: 50}), at, turned);
            rims.add(lathe([[0, -hw * 0.75], [0.03, -hw * 0.75], [rimR * 0.62, -hw * 0.55], [rimR - 0.012, -hw * 0.7], [rimR, -hw], [rimR + 0.012, -hw]], 32, {crease: 50}), at, turned);
            for (const a of [-1, 1]) this.slot('trim').sphere([a * hw * 0.74, c[1], c[0]], 0.05, {squash: 1, from: 20, seg: 14, roll: a * 90});
            return;
        }
        rims.add(lathe([[rimR + 0.012, hw], [rimR, hw], [rimR - 0.018, hw * 0.6], [rimR - 0.022, 0], [rimR - 0.018, -hw * 0.6], [rimR, -hw], [rimR + 0.012, -hw]], 40, {crease: 50}), at, turned);
        rims.cylinder([-0.035, c[1], c[0]], 0.042, 0.07, {roll: 90, seg: 14});
        for (let i = 0; i < 5; i++) this.m.group({at, tilt: i * 72 + (front ? 0 : 36)}, () => rims.bar([[0, 0.03, 0], [0, rimR - 0.014, 0.02]], 0.034, 0.022, {up: [1, 0, 0], r: 0.006}));
        if (front) {
            // the brake disc and its caliper
            this.slot('steel').add(lathe([[0.1, 0.0015], [0.06, 0.0015], [0.06, -0.0015], [0.1, -0.0015], [0.1, 0.0015]], 28, {crease: 30}), [0.05, c[1], c[0]], turned);
            this.slot('trim').box([0.062, c[1] - 0.02, c[0] - 0.09], [0.035, 0.06, 0.04], {r: 0.008, seg: 1});
        }
    }

    /** the steering column: from the front axle (or before it) up to the handlebar */
    private column(k: number): P2 {
        const {l} = this, low: P2 = this.classic ? [this.w + 0.04, l.front[1] + 0.06] : l.front;
        return [low[0] + (l.bar[0] - low[0]) * k, low[1] + (l.bar[1] - low[1]) * k];
    }

    front(): void {
        const {l, k, w} = this, paint = this.slot('paint'), [fd, ft] = k.wheels[0], rf = fd / 2;
        // the mudguard: deep and round on the classic one, a slim one on the modern
        const gap = this.classic ? 0.028 : 0.02, hw = ft / 2 + (this.classic ? 0.03 : 0.016), skirt = this.classic ? 0.1 : 0.035, [from, to] = this.classic ? [-12, 196] : [18, 150];
        paint.surface(18, 10, (u, v) => {
            const deg = from + (to - from) * u, a = (0.5 - v) * Math.PI, end = Math.max(0.2, Math.min(1, Math.sin(Math.PI * u) * 2.6)) ** 0.6, r = rf + gap - skirt * end * (1 - Math.cos(a)) ** 1.3;
            return [hw * (0.45 + 0.55 * end) * Math.sin(a), l.front[1] + r * Math.sin(deg * RAD), l.front[0] + r * Math.cos(deg * RAD)];
        }, {thickness: 0.003});
        if (this.classic) {
            paint.tube([[0, this.column(0.16)[1], this.column(0.16)[0]], [0, this.column(0.72)[1], this.column(0.72)[0]]], 0.03, {sides: 12});
            // the leg shield: its middle follows the column down to the mudguard, its sides sweep back to the floor
            const half = (v: number): number => 0.235 - 0.02 * (1 - v) ** 2 - 0.13 * v ** 2.4;
            const mid = (v: number): P2 => [w - 0.15 + (l.bar[0] + 0.06 - (w - 0.15)) * v ** 0.8, 0.5 + 0.44 * v], edge = (v: number): P2 => [w - 0.4 + (l.bar[0] - 0.02 - (w - 0.4)) * v ** 1.6, 0.185 + 0.74 * v];
            const sheet = (s: number, v: number): V3 => { const q = Math.abs(s) ** 2.2, a = mid(v), b = edge(v); return [half(v) * s, a[1] + (b[1] - a[1]) * q, a[0] + (b[0] - a[0]) * q]; };
            paint.surface(20, 16, (u, v) => sheet(2 * u - 1, v), {thickness: 0.01});
            // bright beading round its edge, and a strip down its middle
            const rim: V3[] = [];
            for (let i = 0; i <= 16; i++) rim.push(sheet(-1, i / 16));
            for (let i = 1; i < 20; i++) rim.push(sheet(-1 + i / 10, 1));
            for (let i = 16; i >= 0; i--) rim.push(sheet(1, i / 16));
            this.slot('trim').tube(rim.map(([x, y, z]): V3 => [x, y, z - 0.004]), 0.006, {sides: 6});
            this.slot('trim').tube(Array.from({length: 9}, (_, i): V3 => { const [x, y, z] = sheet(0, 0.1 + i * 0.09); return [x, y, z + 0.004]; }), 0.008, {sides: 6});
            for (const a of [-1, 1]) { const [x, y, z] = sheet(a * 0.86, 0.6); this.fixed('amber', AMBER).sphere([x, y - 0.02, z + 0.03], 0.024, {squash: 0.7, seg: 10}); }
            return;
        }
        // the fork's legs
        const dir: P2 = [l.bar[0] - l.front[0], l.bar[1] - l.front[1]], len = Math.hypot(...dir), on = (d: number, x: number): V3 => [x, l.front[1] + (dir[1] / len) * d, l.front[0] + (dir[0] / len) * d];
        for (const a of [-1, 1]) {
            this.slot('trim').tube([on(-0.02, a * 0.08), on(0.2, a * 0.08)], 0.023, {sides: 10});
            this.slot('steel').tube([on(0.19, a * 0.08), on(0.42, a * 0.08)], 0.017, {sides: 10});
        }
        // the nose: sections from the floor up, each a rounded outline that reaches forward most at the lamps
        const rows: [number, number, number, number][] = [[0.2, 0.17, -0.335, -0.44], [0.4, 0.2, -0.31, -0.455], [0.52, 0.225, -0.2, -0.46], [0.63, 0.215, -0.075, -0.46], [0.75, 0.175, -0.2, -0.45], [0.87, 0.125, -0.31, -0.44], [0.94, 0.09, -0.355, -0.43]];
        const ring = ([y, hx, zf, zb]: number[], a: number): V3 => { const [c, s] = round(a, 2.4), mz = (zf! + zb!) / 2, hz = (zf! - zb!) / 2; return [-hx! * c * (s > 0 ? 1 - 0.22 * s * s : 1), y!, w + mz + hz * s]; };
        paint.add(skin(rows, 28, 4, ring));
        paint.cylinder([0, 0.93, w - 0.39], 0.075, 0.02, {seg: 16});
        // lamps to both sides of a dark middle, and the indicators under them
        for (const a of [-1, 1]) {
            this.fixed('lens', LENS).sphere([a * 0.088, 0.565, w - 0.14], 0.064, {squash: 0.8, seg: 14});
            this.fixed('amber', AMBER).sphere([a * 0.17, 0.48, w - 0.26], 0.03, {squash: 0.8, seg: 10});
        }
        this.slot('trim').sphere([0, 0.55, w - 0.125], 0.05, {squash: 0.7, seg: 12});
    }

    floor(): void {
        const {w} = this, from = 0.4, to = w - (this.classic ? 0.39 : 0.42), len = to - from, mid = (from + to) / 2;
        this.slot('paint').box([0, 0.15, mid], [this.classic ? 0.42 : 0.4, 0.045, len + 0.06], {r: 0.02, seg: 2});
        if (this.classic) {
            this.slot('floor').box([0, 0.194, mid], [0.16, 0.006, len - 0.02], {r: 0.002, seg: 1});
            for (const x of [-0.16, -0.115, 0.115, 0.16]) this.slot('trim').box([x, 0.194, mid], [0.014, 0.008, len + 0.02], {r: 0.003, seg: 1});
        } else {
            this.slot('floor').box([0, 0.194, mid], [0.36, 0.006, len - 0.02], {r: 0.002, seg: 1});
            for (const a of [-1, 1]) this.slot('trim').box([a * 0.19, 0.125, mid + 0.02], [0.04, 0.065, len + 0.16], {r: 0.018, seg: 2});
        }
    }

    body(): void {
        const {k} = this, b = k.body / 2;
        // sections from the tail forward: [z, half width, underside, top, how boxy]
        const rows: number[][] = this.classic
            ? [[-k.tail + 0.012, 0.03, 0.44, 0.5, 2], [-0.27, 0.1, 0.37, 0.56, 2.2], [-0.19, 0.19, 0.3, 0.62, 2.4], [-0.07, 0.27, 0.22, 0.67, 2.6], [0.08, b, 0.17, 0.695, 2.7], [0.22, b - 0.025, 0.16, 0.7, 2.6], [0.35, 0.2, 0.165, 0.685, 2.6], [0.47, 0.15, 0.165, 0.66, 3], [0.5, 0.14, 0.17, 0.64, 3], [0.504, 0.02, 0.4, 0.42, 3]]
            : [[-k.tail + 0.02, 0.04, 0.66, 0.75, 2.6], [-0.29, 0.1, 0.57, 0.785, 3], [-0.19, 0.165, 0.47, 0.79, 3.2], [-0.04, 0.23, 0.36, 0.77, 3.4], [0.16, b, 0.27, 0.735, 3.4], [0.36, 0.2, 0.2, 0.69, 3.4], [0.5, 0.16, 0.17, 0.66, 3.6], [0.54, 0.15, 0.17, 0.63, 3.6], [0.544, 0.02, 0.4, 0.42, 3]];
        this.slot('paint').add(skin(rows, 32, 4, ([z, hw, lo, hi, n], a) => { const [c, s] = round(a, n!); return [hw! * c, (lo! + hi!) / 2 + ((hi! - lo!) / 2) * s, z!]; }));
        if (this.classic) {
            // louvres in the cowl over the engine
            for (let i = 0; i < 4; i++) this.slot('trim').box([-b + 0.012, 0.36, -0.02 + i * 0.045], [0.012, 0.11, 0.012], {r: 0.004, seg: 1, tilt: -12});
            this.slot('steel').tube([[-0.13, 0.15, 0.34], [-0.17, 0.14, 0.1], [-0.17, 0.15, -0.06]], 0.032, {sides: 10});
            return;
        }
        // the engine and its drive on the left, the silencer on the right, a dark belly
        this.slot('trim').add(skin([[-0.12, 0.1, 0.16, 0.36, 3], [0.1, 0.19, 0.14, 0.3, 3], [0.36, 0.17, 0.11, 0.24, 3], [0.5, 0.06, 0.13, 0.22, 3]], 16, 3, ([z, hw, lo, hi, n], a) => { const [c, s] = round(a, n!); return [hw! * c, (lo! + hi!) / 2 + ((hi! - lo!) / 2) * s, z!]; }));
        this.slot('steel').box([0.125, 0.2, 0.12], [0.07, 0.15, 0.42], {r: 0.035, seg: 3});
        this.slot('steel').tube([[-0.16, 0.2, 0.3], [-0.19, 0.24, 0.08], [-0.2, 0.33, -0.24]], 0.02, {sides: 8});
        this.slot('trim').tube([[-0.19, 0.25, 0.06], [-0.2, 0.335, -0.26]], 0.058, {sides: 12, scale: t => (t < 0.08 || t > 0.92 ? 0.7 : 1)});
        this.slot('steel').box([-0.252, 0.27, -0.1], [0.008, 0.07, 0.2], {r: 0.003, seg: 1, tilt: 15});
    }

    seat(): void {
        const {k} = this, s = this.slot('seat');
        if (this.classic) {
            s.cushion([0, k.seat - 0.115, 0.16], [0.31, 0.115, 0.62], {r: 0.045, crown: 0.012});
            // a bright rack behind the bench
            const y = 0.665;
            this.slot('trim').tube(spline([[-0.1, y, -0.14], [-0.12, y + 0.02, -0.22], [-0.07, y + 0.02, -k.tail + 0.04], [0.07, y + 0.02, -k.tail + 0.04], [0.12, y + 0.02, -0.22], [0.1, y, -0.14]] as V3[], 4), 0.007, {sides: 6});
            for (const z of [-0.2, -0.26]) this.slot('trim').tube([[-0.11, y + 0.02, z], [0.11, y + 0.02, z]], 0.005, {sides: 5});
            return;
        }
        s.cushion([0, k.seat - 0.12, 0.28], [0.3, 0.12, 0.42], {r: 0.04, crown: 0.01});
        s.cushion([0, k.seat - 0.04, -0.07], [0.27, 0.095, 0.34], {r: 0.04, crown: 0.01});
        // the grab rail round the tail
        this.slot('trim').tube(spline([[-0.15, 0.775, 0.02], [-0.17, 0.8, -0.14], [-0.1, 0.81, -k.tail + 0.05], [0.1, 0.81, -k.tail + 0.05], [0.17, 0.8, -0.14], [0.15, 0.775, 0.02]] as V3[], 4), 0.011, {sides: 8});
    }

    bars(): void {
        const {l, k} = this, [z, y] = l.bar, paint = this.slot('paint'), bright = this.slot(this.classic ? 'trim' : 'steel');
        const col = this.column(0.72);
        if (this.classic) {
            // the headset: a rounded casting with the lamp in its front
            paint.box([0, y - 0.07, z + 0.02], [0.2, 0.125, 0.25], {r: 0.06, seg: 4});
            paint.tube([[0, col[1], col[0]], [0, y - 0.03, z]], 0.034, {sides: 12});
            paint.tube([[-0.2, y, z - 0.012], [-0.08, y, z], [0.08, y, z], [0.2, y, z - 0.012]], 0.024, {sides: 10});
            bright.lathe([0, y - 0.008, z + 0.125], [[0.058, 0], [0.068, 0.012], [0.064, 0.022], [0.056, 0.024]], {tilt: -90, seg: 20});
            this.fixed('lens', LENS).lathe([0, y - 0.008, z + 0.125], [[0.058, 0.021], [0.035, 0.03], [0, 0.033]], {tilt: -90, seg: 20});
            bright.cylinder([0, y + 0.052, z - 0.02], 0.036, 0.008, {seg: 16, tilt: 14});
        } else {
            paint.box([0, y - 0.06, z], [0.26, 0.09, 0.13], {r: 0.035, seg: 3});
            this.fixed('dark', DARK).box([0, y + 0.03, z - 0.02], [0.15, 0.012, 0.07], {r: 0.004, seg: 1, tilt: 25});
            paint.tube([[0, 0.93, this.w - 0.39], [0, y - 0.04, z]], 0.04, {sides: 12});
            // the windscreen
            this.m.slot('screen', {glass: true, doubleSided: true}).surface(10, 6, (u, v) => { const s = 2 * u - 1, wide = 0.15 - 0.05 * v; return [wide * s, y + 0.035 + 0.14 * v, z + 0.075 - 0.07 * v - 0.05 * s * s]; }, {thickness: 0.004});
        }
        const end = k.bar / 2;
        for (const a of [-1, 1]) {
            bright.tube([[a * 0.12, y, z - 0.004], [a * (end - 0.11), y, z - 0.03]], 0.0115, {sides: 8});
            this.slot('floor').tube([[a * (end - 0.125), y, z - 0.028], [a * end, y, z - 0.05]], 0.0175, {sides: 12});
            bright.tube([[a * (end - 0.15), y - 0.004, z + 0.012], [a * (end - 0.12), y - 0.006, z + 0.03], [a * (end - 0.005), y - 0.008, z - 0.005]], 0.005, {sides: 6});
            if (this.classic) bright.sphere([a * (end - 0.005), y - 0.016, z - 0.005], 0.008, {seg: 8});
            // the mirrors
            const [mx, my, mz] = l.mirror;
            bright.tube(spline([[a * 0.17, y, z], [a * 0.2, y + 0.07, z + 0.02], [a * (mx - 0.03), my - 0.05, mz + 0.012], [a * mx, my - 0.01, mz + 0.012]] as V3[], 4), 0.005, {sides: 6});
            this.m.group({at: [a * mx, my, mz], turn: a * 10}, () => {
                (this.classic ? bright : this.slot('trim')).sphere([0, -0.05, 0.006], 0.05, {squash: 0.36, seg: 16});
                this.fixed('mirror', MIRROR).cylinder([0, 0, -0.012], this.classic ? 0.043 : 0.042, 0.002, {tilt: 90, seg: 16});
            });
        }
    }

    tail(): void {
        const {k} = this, back = -k.tail;
        if (this.classic) {
            this.fixed('tail', RED).box([0, 0.445, back + 0.02], [0.07, 0.055, 0.04], {r: 0.014, seg: 2});
            this.fixed('plate', PLATE).box([0, 0.31, back + 0.045], [0.13, 0.115, 0.004], {r: 0, tilt: -8});
            this.slot('paint').box([0, 0.3, back + 0.06], [0.15, 0.15, 0.012], {r: 0.004, seg: 1, tilt: -8});
            for (const a of [-1, 1]) this.fixed('amber', AMBER).sphere([a * 0.15, 0.5, -0.22], 0.024, {squash: 0.8, seg: 10});
            return;
        }
        this.fixed('tail', RED).box([0, 0.68, back + 0.02], [0.2, 0.045, 0.04], {r: 0.014, seg: 2});
        for (const a of [-1, 1]) this.fixed('amber', AMBER).box([a * 0.125, 0.63, back + 0.045], [0.06, 0.03, 0.035], {r: 0.01, seg: 1});
        // the number plate on its arm over the wheel
        this.slot('trim').box([0, 0.5, back + 0.07], [0.1, 0.17, 0.02], {r: 0.006, seg: 1, tilt: -24});
        this.fixed('plate', PLATE).box([0, 0.44, back + 0.012], [0.18, 0.14, 0.004], {r: 0, tilt: -14});
        this.slot('trim').box([0, 0.43, back + 0.019], [0.2, 0.16, 0.008], {r: 0.004, seg: 1, tilt: -14});
    }

    stand(): void {
        const {l} = this, s = this.slot('steel'), a = l.lean * RAD, ground = (x: number): number => l.about + (x * Math.sin(a) - l.about) / Math.cos(a);
        if (l.pose === 'stand') for (const side of [-1, 1]) s.tube([[side * 0.07, 0.15, 0.46], [side * 0.13, 0.008, 0.4], [side * 0.15, 0.008, 0.37]], 0.011, {sides: 8});
        else s.tube([[0.14, 0.15, 0.56], [0.25, ground(0.25) + 0.008, 0.5], [0.27, ground(0.27) + 0.008, 0.47]], 0.01, {sides: 8});
    }
}

/** The parts of a scooter with these parameters, as it stands in its item. */
export function buildScooter(kind: ScooterKind, p: Params): ItemPart[] {
    return new Scooter(scooterLayout(kind, p)).parts();
}

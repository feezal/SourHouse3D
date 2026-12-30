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
const WHITE = plastic('#e8e5da', 'satin'), LENS = lacquer('#f1f4f2', 'high'), RED = lacquer('#a81b19', 'high'), AMBER = lacquer('#e08a1c', 'high'), PLATE = plastic('#ecece8'), DARK = plastic('#17181a', 'satin'), MIRROR: Finish = {material: 'metal', params: {kind: 'chrome'}};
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
            for (const a of [-1, 1]) {
                const p = (deg: number): P2 => { const [x, y] = round(deg * RAD, 2.6); return [rc + (h + 0.0008) * x, a * (t + 0.0008) * y]; };
                this.fixed('white', WHITE).add(lathe(a > 0 ? [p(74), p(88), p(104)] : [p(104), p(88), p(74)], 48, {crease: 60}), at, turned);
            }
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

    /** The apron as a bent sheet: s from the right edge (−1) to the left (1), v from its foot to its top. Its middle arches over the mudguard, its sides sweep back to the floor. */
    private sheet(s: number, v: number): V3 {
        const {l, w} = this;
        if (this.classic) {
            const half = 0.235 - 0.02 * (1 - v) ** 2 - 0.13 * v ** 2.4, q = Math.abs(s) ** 2.2;
            const mid: P2 = [w - 0.15 + (l.bar[0] + 0.06 - (w - 0.15)) * v ** 0.8, 0.5 + 0.44 * v], edge: P2 = [w - 0.4 + (l.bar[0] - 0.02 - (w - 0.4)) * v ** 1.6, 0.185 + 0.74 * v];
            return [half * s, mid[1] + (edge[1] - mid[1]) * q, mid[0] + (edge[0] - mid[0]) * q];
        }
        return [0, 0, 0];
    }
    /** A piece lying on the apron: from s0 to s1, between a lower and an upper line that may rise towards the side. */
    private onApron(slot: Shaper, s0: number, s1: number, low: P2, high: P2, out = 0.005, n = 6): void {
        // from the right to the left, or the piece would look inwards
        const [a, b] = s0 < s1 ? [s0, s1] : [s1, s0], flip = s0 > s1;
        slot.surface(n, 4, (u, v) => {
            const s = a + (b - a) * u, t = flip ? 1 - u : u, lo = low[0] + (low[1] - low[0]) * t, hi = high[0] + (high[1] - high[0]) * t, p = this.sheet(s, lo + (hi - lo) * v);
            return [p[0], p[1], p[2] + out];
        }, {thickness: out + 0.004});
    }

    front(): void {
        const {l, k, w} = this, paint = this.slot('paint'), trim = this.slot('trim'), [fd, ft] = k.wheels[0], rf = fd / 2;
        // the mudguard: deep and round on the classic one, close to the tyre on the modern
        const gap = this.classic ? 0.028 : 0.018, hw = ft / 2 + (this.classic ? 0.03 : 0.02), skirt = this.classic ? 0.1 : 0.055, [from, to] = this.classic ? [-12, 196] : [8, 172];
        const guard = (deg: number, a: number, lift = 0): V3 => {
            const u = (deg - from) / (to - from), end = Math.max(0.2, Math.min(1, Math.sin(Math.PI * u) * 2.6)) ** 0.6, r = rf + gap + lift - skirt * end * (1 - Math.cos(a)) ** 1.3;
            return [hw * (0.45 + 0.55 * end) * Math.sin(a), l.front[1] + r * Math.sin(deg * RAD), l.front[0] + r * Math.cos(deg * RAD)];
        };
        paint.surface(20, 10, (u, v) => guard(from + (to - from) * u, (0.5 - v) * Math.PI), {thickness: 0.003});
        if (this.classic) paint.surface(20, 16, (u, v) => this.sheet(2 * u - 1, v), {thickness: 0.01});
        const edgeOf = (n: number, back: number): V3[] => {
            const rim: V3[] = [];
            for (let i = 0; i <= n; i++) rim.push(this.sheet(-1, i / n));
            for (let i = 1; i < 20; i++) rim.push(this.sheet(-1 + i / 10, 1));
            for (let i = n; i >= 0; i--) rim.push(this.sheet(1, i / n));
            return rim.map(([x, y, z]): V3 => [x, y, z - back]);
        };
        if (this.classic) {
            paint.tube([[0, this.column(0.16)[1], this.column(0.16)[0]], [0, this.column(0.72)[1], this.column(0.72)[0]]], 0.03, {sides: 12});
            // bright beading round the shield's edge, a crest on the mudguard, and the horn's grille under a strip
            trim.tube(edgeOf(16, 0.004), 0.006, {sides: 6});
            trim.tube(Array.from({length: 8}, (_, i) => guard(52 + i * 9, 0, 0.004 + 0.012 * Math.sin((Math.PI * i) / 7))), 0.006, {sides: 6});
            for (const a of [-1, 1]) {
                this.onApron(trim, a * 0.05, a * 0.3, [0.3, 0.3], [0.5, 0.5], 0.006, 5);
                for (let i = 0; i < 5; i++) this.onApron(this.fixed('dark', DARK), a * 0.08, a * 0.26, [0.325 + i * 0.034, 0.325 + i * 0.034], [0.343 + i * 0.034, 0.343 + i * 0.034], 0.008, 4);
            }
            trim.tube(Array.from({length: 6}, (_, i): V3 => { const [x, y, z] = this.sheet(0, 0.54 + i * 0.07); return [x, y, z + 0.004]; }), 0.008, {sides: 6});
            for (const a of [-1, 1]) { const [x, y, z] = this.sheet(a * 0.86, 0.6); this.fixed('amber', AMBER).sphere([x, y - 0.02, z + 0.012], 0.024, {squash: 0.6, seg: 10}); trim.cylinder([x, y - 0.002, z + 0.002], 0.027, 0.01, {tilt: -90, seg: 12}); }
            // the spare wheel behind the shield, where it was carried
            const at: V3 = [0, 0.52, w - 0.455], R = fd / 2, h = (R - 0.127) / 2, prof: P2[] = [];
            for (let i = 0; i <= 12; i++) { const a = (-126 + 21 * i) * RAD, [x, y] = round(a, 2.6); prof.push([R - h + h * x, (ft / 2) * y]); }
            this.slot('rubber').add(lathe(prof, 40, {crease: 60}), at, {tilt: 90});
            this.slot('rims').add(lathe([[0, -0.03], [0.04, -0.03], [0.127 * 0.62, -0.018], [0.115, -0.024], [0.127, -0.033], [0.139, -0.033]], 28, {crease: 50}), at, {tilt: 90});
            trim.sphere([0, at[1] - 0.045, at[2] - 0.024], 0.045, {squash: 0.5, seg: 12});
            return;
        }
        // the fork's legs under dark covers
        const dir: P2 = [l.bar[0] - l.front[0], l.bar[1] - l.front[1]], len = Math.hypot(...dir), on = (d: number, x: number): V3 => [x, l.front[1] + (dir[1] / len) * d, l.front[0] + (dir[0] / len) * d];
        for (const a of [-1, 1]) {
            trim.tube([on(-0.02, a * 0.085), on(0.2, a * 0.085)], 0.024, {sides: 10});
            this.slot('steel').tube([on(0.19, a * 0.085), on(0.4, a * 0.085)], 0.017, {sides: 10});
        }
        // The apron is a body of its own: seen from above an arrowhead whose point is the ridge of its face and whose barbs
        // reach round the knees. Levels from the floor up: [y, half width, where it is widest, how far the face stands before that, the back].
        const levels: number[][] = [[0.19, 0.19, -0.425, 0.05, 0.03], [0.36, 0.228, -0.415, 0.1, 0.035], [0.52, 0.252, -0.405, 0.22, 0.04], [0.65, 0.242, -0.4, 0.285, 0.04], [0.78, 0.195, -0.4, 0.2, 0.04], [0.88, 0.135, -0.405, 0.1, 0.035], [0.93, 0.1, -0.41, 0.05, 0.03]];
        const fine = spline(levels, 4), top = fine.length - 1;
        const hull = (v: number, a: number, out = 0): V3 => {
            const f = v * top, i = Math.min(top - 1, Math.floor(f)), t = f - i, [y, hx, zc, df, db] = fine[i]!.map((q, j) => q + (fine[i + 1]![j]! - q) * t), c = Math.cos(a), sn = Math.sin(a);
            // between an ellipse and a triangle: flanks nearly straight, the ridge and the barbs rounded
            const x = (hx! + out) * (sn > 0 ? 0.42 * c + 0.58 * Math.sign(c) * (1 - sn) ** 0.9 : Math.sign(c) * Math.abs(c) ** 0.7);
            return [-x, y!, w + zc! + (sn > 0 ? (df! + out) * sn : (db! + out) * sn)];
        };
        paint.surface(36, top, (u, v) => hull(v, 2 * Math.PI * u - Math.PI / 2));
        paint.surface(8, 2, (u, v) => { const p = hull(1, 2 * Math.PI * u - Math.PI / 2), q: V3 = [0, 0.935, w - 0.4]; return [q[0] + (p[0] - q[0]) * (1 - v), q[1] + (p[1] - q[1]) * (1 - v), q[2] + (p[2] - q[2]) * (1 - v)]; });
        /** a piece let into the apron's face: between two angles from the ridge and two heights that may rise to the side */
        const inlay = (slot: Shaper, side: number, from: number, to: number, low: P2, high: P2, n = 6): void => {
            slot.surface(n, 3, (u, v) => {
                const t = side > 0 ? u : 1 - u, deg = from + (to - from) * t, lo = low[0] + (low[1] - low[0]) * t, hi = high[0] + (high[1] - high[0]) * t;
                return hull(lo + (hi - lo) * v, (90 + side * deg) * RAD, 0.004);
            }, {thickness: 0.006});
        };
        for (const a of [-1, 1]) {
            // headlamps that rise to the sides under a dark brow, indicators at the barbs
            inlay(this.fixed('lens', LENS), a, 9, 52, [0.5, 0.56], [0.585, 0.66], 7);
            inlay(trim, a, 6, 58, [0.585, 0.66], [0.61, 0.685], 7);
            inlay(this.fixed('amber', AMBER), a, 60, 80, [0.5, 0.52], [0.56, 0.6], 4);
        }
        inlay(trim, 1, -9, 9, [0.44, 0.44], [0.7, 0.7], 4);
        inlay(trim, 1, -34, 34, [0.2, 0.2], [0.3, 0.3], 8);
        paint.cylinder([0, 0.9, l.bar[0] + 0.02], 0.085, 0.03, {seg: 18});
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
        const {k} = this, b = k.body / 2, paint = this.slot('paint'), trim = this.slot('trim');
        const ring = ([z, hw, lo, hi, n]: number[], a: number, x = 0): V3 => { const [c, s] = round(a, n!); return [x + hw! * c, (lo! + hi!) / 2 + ((hi! - lo!) / 2) * s, z!]; };
        if (this.classic) {
            // a slim spine under the bench that falls to the tail light, and a round cowl to each side of it
            paint.add(skin([[-k.tail + 0.03, 0.035, 0.42, 0.475, 2.2], [-0.24, 0.085, 0.36, 0.555, 2.4], [-0.13, 0.125, 0.3, 0.635, 2.6], [0.04, 0.15, 0.21, 0.69, 2.8], [0.24, 0.15, 0.17, 0.7, 2.8], [0.42, 0.135, 0.165, 0.68, 3], [0.5, 0.125, 0.17, 0.64, 3], [0.504, 0.02, 0.4, 0.42, 3]], 28, 4, ring));
            // sections of a cowl from its point at the back: [z, middle, half width, middle height, half height]
            const cowl: number[][] = [[-0.25, 0.1, 0.012, 0.44, 0.02], [-0.19, 0.125, 0.07, 0.43, 0.11], [-0.06, 0.16, 0.122, 0.415, 0.19], [0.1, 0.172, b - 0.172, 0.41, 0.215], [0.24, 0.165, 0.118, 0.41, 0.2], [0.33, 0.145, 0.08, 0.415, 0.15], [0.375, 0.125, 0.012, 0.42, 0.03]];
            for (const a of [-1, 1]) {
                paint.add(skin(cowl, 24, 4, ([z, xc, rx, yc, ry], t) => { const [c, s] = round(t, 2.35); return [a * xc! + rx! * c, yc! + ry! * s, z!]; }));
                // a bright line along its waist
                trim.tube(spline(cowl.slice(1, -1).map(([z, xc, rx, yc]): V3 => [a * (xc! + rx! + 0.002), yc! + 0.03, z!]), 4), 0.0045, {sides: 6});
            }
            // louvres over the engine, its kick starter and the silencer
            for (let i = 0; i < 5; i++) trim.box([-b + 0.006, 0.3, 0.02 + i * 0.04], [0.012, 0.085, 0.011], {r: 0.004, seg: 1, tilt: -14});
            this.slot('steel').tube([[-0.13, 0.15, 0.36], [-0.17, 0.14, 0.14], [-0.17, 0.15, -0.04]], 0.032, {sides: 10});
            this.slot('steel').tube([[-0.2, 0.2, 0.36], [-0.25, 0.22, 0.34], [-0.26, 0.34, 0.27]], 0.008, {sides: 6});
            this.slot('floor').tube([[-0.255, 0.335, 0.275], [-0.275, 0.36, 0.26]], 0.012, {sides: 8});
            return;
        }
        // sections from the tail forward: [z, half width, underside, top, how boxy]; the tail rises
        paint.add(skin([[-k.tail + 0.02, 0.05, 0.67, 0.75, 3], [-0.3, 0.11, 0.6, 0.79, 3.4], [-0.2, 0.17, 0.5, 0.795, 3.6], [-0.04, 0.235, 0.39, 0.775, 3.8], [0.16, b, 0.3, 0.735, 3.8], [0.36, 0.2, 0.21, 0.69, 3.6], [0.5, 0.16, 0.17, 0.66, 3.6], [0.54, 0.15, 0.17, 0.63, 3.6], [0.544, 0.02, 0.4, 0.42, 3]], 32, 4, ring));
        // a dark band where the side panels meet the belly, the belly itself, engine and drive on the left, the silencer on the right
        for (const a of [-1, 1]) trim.tube(spline([[a * 0.12, 0.6, -0.31], [a * 0.19, 0.5, -0.2], [a * 0.248, 0.41, -0.03], [a * (b + 0.002), 0.34, 0.16], [a * 0.215, 0.27, 0.34], [a * 0.19, 0.22, 0.46]] as V3[], 4), 0.011, {sides: 6});
        trim.add(skin([[-0.12, 0.1, 0.17, 0.4, 3], [0.1, 0.2, 0.14, 0.33, 3], [0.36, 0.18, 0.11, 0.25, 3], [0.5, 0.06, 0.13, 0.22, 3]], 16, 3, ring));
        this.slot('steel').add(skin([[-0.07, 0.035, 0.14, 0.3, 3], [0, 0.04, 0.12, 0.33, 2.6], [0.2, 0.038, 0.14, 0.31, 3], [0.4, 0.035, 0.17, 0.3, 3], [0.47, 0.02, 0.2, 0.27, 2.4]], 14, 3, (row, a) => ring(row, a, 0.135)));
        trim.box([0.14, 0.33, 0.2], [0.07, 0.085, 0.2], {r: 0.025, seg: 2});
        this.slot('steel').tube([[0.165, 0.27, 0.02], [0.17, 0.56, -0.09]], 0.012, {sides: 8});
        this.fixed('dark', DARK).tube([[0.165, 0.33, -0.003], [0.17, 0.52, -0.075]], 0.026, {sides: 10});
        this.slot('steel').tube([[-0.16, 0.2, 0.3], [-0.19, 0.24, 0.1], [-0.2, 0.3, -0.1]], 0.02, {sides: 8});
        trim.tube([[-0.19, 0.25, 0.08], [-0.205, 0.35, -0.27]], 0.06, {sides: 12, scale: t => (t < 0.08 || t > 0.92 ? 0.7 : 1)});
        this.slot('steel').box([-0.262, 0.27, -0.1], [0.008, 0.075, 0.22], {r: 0.003, seg: 1, tilt: 16});
    }

    seat(): void {
        const {k} = this, s = this.slot('seat'), trim = this.slot('trim');
        const ring = ([z, hw, lo, hi]: number[], a: number): V3 => { const [c, t] = round(a, 3.4); return [hw! * c, (lo! + hi!) / 2 + ((hi! - lo!) / 2) * t, z!]; };
        if (this.classic) {
            // a bench, narrow between the knees and wide behind, with a strap for the one who sits behind
            const y = k.seat;
            s.add(skin([[-0.2, 0.06, y - 0.085, y - 0.05], [-0.17, 0.14, y - 0.105, y - 0.012], [-0.04, 0.168, y - 0.11, y], [0.14, 0.158, y - 0.11, y - 0.004], [0.32, 0.125, y - 0.105, y - 0.012], [0.44, 0.1, y - 0.1, y - 0.03], [0.47, 0.03, y - 0.08, y - 0.06]], 24, 4, ring));
            this.slot('floor').tube(Array.from({length: 13}, (_, i): V3 => { const [c, t] = round((Math.PI * i) / 12, 3.4); return [-0.168 * c, y - 0.055 + 0.058 * t, 0.06]; }), 0.012, {section: [[-0.014, -0.002], [0.014, -0.002], [0.014, 0.002], [-0.014, 0.002]]});
            trim.tube(spline([[0.1, y - 0.108, 0.45], [0.14, y - 0.11, 0.3], [0.17, y - 0.112, 0.1], [0.175, y - 0.112, -0.06], [0.14, y - 0.108, -0.18], [0, y - 0.1, -0.215], [-0.14, y - 0.108, -0.18], [-0.175, y - 0.112, -0.06], [-0.17, y - 0.112, 0.1], [-0.14, y - 0.11, 0.3], [-0.1, y - 0.108, 0.45]] as V3[], 3), 0.005, {sides: 6});
            return;
        }
        // one seat in two steps
        const y = k.seat;
        s.add(skin([[-0.33, 0.06, y + 0.01, y + 0.04], [-0.29, 0.125, y - 0.01, y + 0.062], [-0.12, 0.15, y - 0.03, y + 0.07], [-0.01, 0.152, y - 0.05, y + 0.062], [0.07, 0.155, y - 0.08, y + 0.012], [0.2, 0.155, y - 0.09, y], [0.38, 0.135, y - 0.095, y - 0.008], [0.49, 0.1, y - 0.1, y - 0.03], [0.52, 0.03, y - 0.08, y - 0.06]], 24, 4, ring));
        // the grab rail round the tail
        trim.tube(spline([[-0.16, y - 0.01, 0.0], [-0.185, y + 0.025, -0.16], [-0.12, y + 0.04, -k.tail + 0.035], [0.12, y + 0.04, -k.tail + 0.035], [0.185, y + 0.025, -0.16], [0.16, y - 0.01, 0.0]] as V3[], 4), 0.011, {sides: 8});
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
        const {k} = this, back = -k.tail, trim = this.slot('trim');
        if (this.classic) {
            // a round light in a bright housing on the spine's end, the number plate under it
            trim.box([0, 0.415, back + 0.03], [0.085, 0.085, 0.06], {r: 0.03, seg: 3});
            this.fixed('tail', RED).sphere([0, 0.43, back + 0.028], 0.027, {seg: 12});
            this.fixed('plate', PLATE).box([0, 0.285, back + 0.03], [0.13, 0.115, 0.004], {r: 0, tilt: -10});
            this.slot('paint').box([0, 0.275, back + 0.04], [0.15, 0.145, 0.012], {r: 0.004, seg: 1, tilt: -10});
            for (const a of [-1, 1]) { this.fixed('amber', AMBER).sphere([a * 0.135, 0.475, -0.235], 0.024, {squash: 0.8, seg: 10}); trim.tube([[a * 0.09, 0.5, -0.225], [a * 0.125, 0.5, -0.232]], 0.008, {sides: 6}); }
            // a bright rack behind the bench
            const y = 0.66;
            trim.tube(spline([[-0.09, y - 0.02, -0.16], [-0.12, y + 0.02, -0.21], [-0.07, y + 0.02, back + 0.055], [0.07, y + 0.02, back + 0.055], [0.12, y + 0.02, -0.21], [0.09, y - 0.02, -0.16]] as V3[], 4), 0.007, {sides: 6});
            for (const z of [-0.215, -0.25]) trim.tube([[-0.11, y + 0.02, z], [0.11, y + 0.02, z]], 0.005, {sides: 5});
            return;
        }
        // a strip of light across the tail with the indicators at its ends
        this.fixed('tail', RED).box([0, 0.69, back + 0.022], [0.15, 0.04, 0.044], {r: 0.014, seg: 2});
        for (const a of [-1, 1]) this.m.group({at: [a * 0.105, 0.685, back + 0.045], turn: a * 34}, () => this.fixed('amber', AMBER).box([0, 0, 0], [0.085, 0.03, 0.03], {r: 0.01, seg: 1}));
        // the number plate on its arm over the wheel
        trim.box([0, 0.5, back + 0.075], [0.1, 0.19, 0.02], {r: 0.006, seg: 1, tilt: -24});
        this.fixed('plate', PLATE).box([0, 0.44, back + 0.012], [0.18, 0.14, 0.004], {r: 0, tilt: -14});
        trim.box([0, 0.43, back + 0.019], [0.2, 0.16, 0.008], {r: 0.004, seg: 1, tilt: -14});
        // the rear mudguard close over the tyre
        const [rd, rt] = k.wheels[1], rr = rd / 2 + 0.02;
        trim.surface(10, 6, (u, v) => { const deg = 95 + 80 * u, a = (0.5 - v) * Math.PI, r = rr - 0.03 * (1 - Math.cos(a)); return [(rt / 2 + 0.015) * Math.sin(a), this.l.rear[1] + r * Math.sin(deg * RAD), r * Math.cos(deg * RAD)]; }, {thickness: 0.003});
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

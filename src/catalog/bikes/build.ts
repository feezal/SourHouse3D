// A bicycle's shape from its table (layout.ts): one set of parts for all kinds. Thin tubes in their right places make a
// bicycle, so every tube runs between the points the geometry gives, and the detail is where one looks: the wheels with
// crossed spokes, the chain on its sprockets, the cockpit with levers and cables, saddle, lamps, stand.
//
// Everything is made upright in the layout's coordinates (z forward from the rear axle, y up, x to the rider's left) and
// put where the bicycle stands by `standing`.
import {loft} from '../kit/fittings.ts';
import {Model, extrude, lathe, plastic, lacquer, rectOutline, roundPath, spline} from '../kit/index.ts';
import type {Shaper} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemPart, Params} from '../types.ts';
import {standing} from './entry.ts';
import {CARGO, bikeLayout, hoodTop} from './layout.ts';
import type {BikeKind, BikeLayout, P2, V3} from './layout.ts';

const RAD = Math.PI / 180;
/** A point of the side view in space, this far to the left. */
type Q = Readonly<P2>;
const S = (q: Q, x = 0): V3 => [x, q[1], q[0]];
const mix = (a: Q, b: Q, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const go = (a: Q, d: Q, k: number): P2 => [a[0] + d[0] * k, a[1] + d[1] * k];
const unit = (a: Q, b: Q): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
/** On a circle of the side view: degrees from the front over the top. */
const polar = (c: Q, r: number, deg: number): P2 => [c[0] + r * Math.cos(deg * RAD), c[1] + r * Math.sin(deg * RAD)];
const arc = (c: Q, r: number, from: number, to: number, n: number, x = 0): V3[] => Array.from({length: n + 1}, (_, i) => S(polar(c, r, from + ((to - from) * i) / n), x));
const circle = (r: number, n: number, c: Q = [0, 0]): P2[] => Array.from({length: n}, (_, i) => polar(c, r, (i * 360) / n));

// what nobody chooses
const CHAIN: Finish = {material: 'metal', params: {kind: 'steel'}, color: '#6f7172'}, ROTOR: Finish = {material: 'metal', params: {kind: 'steel'}};
const LENS = lacquer('#f1f4f2', 'high'), RED = lacquer('#a81b19', 'high'), AMBER = lacquer('#e08a1c', 'high'), REFLEX = lacquer('#d6d9d8', 'matt');
const CABLE = plastic('#18191a', 'matt'), BLACK = plastic('#1b1c1e', 'satin'), SCREEN = lacquer('#0d1a21', 'high'), BOTTLE = plastic('#dfe3e4', 'satin');

class Bike {
    readonly m = new Model();
    readonly l: BikeLayout;
    readonly k: BikeKind;
    /** half the width between the dropouts, rear and front */
    readonly rearHalf: number;
    readonly frontHalf: number;
    /** where the chain runs */
    readonly line: number;
    constructor(l: BikeLayout) {
        this.l = l;
        this.k = l.kind;
        this.rearHalf = l.geo.wheel < 0.55 ? 0.055 : this.k.motor ? 0.074 : 0.068;
        this.frontHalf = this.k.fork === 'suspension' ? Math.max(0.058, l.geo.tyre / 2 + 0.03) : Math.max(0.05, l.geo.tyre / 2 + 0.024);
        this.line = this.k.motor ? 0.052 : l.geo.wheel < 0.55 ? 0.04 : 0.046;
    }
    slot(id: string): Shaper { return this.m.slot(id); }
    fixed(id: string, finish: Finish): Shaper { return this.m.slot(id, {finish}); }
    /** a straight tube, thinner or thicker at its end */
    rod(s: Shaper, a: V3, b: V3, r: number, to = r, sides?: number): void {
        s.tube([a, b], r, {scale: t => 1 + (to / r - 1) * t, ...(sides ? {sides} : {})});
    }

    parts(): ItemPart[] {
        standing(this.m, this.l, () => {
            this.wheel(this.l.rear, false);
            this.wheel(this.l.front, true);
            this.frame();
            if (this.k.frame === 'cargo') this.cargo();
            else this.fork();
            this.cockpit();
            this.seat();
            this.drive();
            this.brakes();
            if (this.k.guards) this.guards();
            if (this.k.rack) this.rack();
            if (this.k.lights) this.lights();
            this.stand();
            if (this.k.motor) this.motor();
            if (this.k.bottle) this.bottle();
            if (this.l.has.basket) this.basket();
            if (this.l.has.childSeat) this.childSeat();
            if (this.l.has.lock) this.lock();
        });
        return this.m.parts();
    }

    wheel(c: P2, front: boolean): void {
        const {l, k} = this, g = l.geo, R = front ? l.rf : l.r, t = g.tyre / 2, rc = R - t, at = S(c), turned = {roll: 90};
        // the tyre: round, with a flatter crown that carries the tread
        const prof: P2[] = [];
        for (let i = 0; i <= 12; i++) {
            const a = (-128 + (256 * i) / 12) * RAD, crown = k.tread === 'slick' ? 0 : Math.max(0, Math.cos(a) - 0.72) * (k.tread === 'knob' ? 0.012 : 0.008);
            prof.push([rc + (t + crown) * Math.cos(a), t * Math.sin(a)]);
        }
        const seg = R > 0.3 ? 60 : 44;
        this.slot('rubber').add(lathe(prof, seg, {crease: 60}), at, turned);
        if (k.tread === 'knob') {
            const n = 36, s = this.slot('rubber');
            for (let i = 0; i < n; i++) for (const [side, shift] of [[0, 0], [-1, 0.5], [1, 0.5]] as const) {
                const lean = side * 48, rad = rc + t * Math.cos(lean * RAD) + 0.001;
                this.m.group({at, tilt: ((i + shift) * 360) / n}, () => s.box([side * t * Math.sin(lean * RAD), rad, 0], side ? [0.011, 0.005, 0.017] : [0.02, 0.0045, 0.011], {r: 0, roll: lean}));
            }
        }
        if (k.reflex === 'stripe') for (const a of [-1, 1]) {
            const p = (deg: number): P2 => [rc + (t + 0.0007) * Math.cos(deg * RAD), a * (t + 0.0007) * Math.sin(deg * RAD)];
            this.fixed('reflex', REFLEX).add(lathe(a > 0 ? [p(72), p(96)] : [p(96), p(72)], seg, {crease: 60}), at, turned);
        }
        // the rim, deeper on a racing bike
        const hw = Math.max(0.0095, t * 0.62), r2 = rc - t * 0.66, deep = k.bars === 'drop' ? 0.034 : R < 0.26 ? 0.014 : 0.02, r1 = r2 - deep;
        this.slot('rims').add(lathe([[r2 + 0.006, hw], [r2, hw], [r1 + deep * 0.3, hw * 0.78], [r1, 0], [r1 + deep * 0.3, -hw * 0.78], [r2, -hw], [r2 + 0.006, -hw]], seg, {crease: 50}), at, turned);
        // the hub: a gear hub at the rear and a dynamo at the front are thick
        const half = (front ? this.frontHalf : this.rearHalf) - 0.004, fat = front ? k.lights && !k.motor : k.gears === 'hub';
        const fl = front ? 0.03 : 0.027, fr = fat ? 0.046 : 0.026, br = fat ? 0.04 : 0.014, off = front ? 0 : k.gears === 'hub' || k.gears === 'single' ? 0 : 0.008;
        this.slot(k.bright === 'black' ? 'parts' : 'steel').add(lathe([[0.006, -half], [0.011, -half + 0.004], [0.011, -fl - 0.006], [fr, -fl - 0.002], [fr, -fl + 0.002], [br, -fl + 0.01], [br, fl - 0.01], [fr, fl - 0.002], [fr, fl + 0.002], [0.011, fl + 0.006], [0.011, half - 0.004], [0.006, half]], 12, {crease: 40}), [off, at[1], at[2]], turned);
        // spokes, crossed: each leaves the flange along its rim and meets the rim a few holes further on
        const n = k.spokes, per = n / 2, cross = (n >= 28 ? 3 : 2) * (360 / per), steel = this.slot('steel');
        for (let j = 0; j < n; j++) {
            const side = j % 2 ? 1 : -1, i = Math.floor(j / 2), rim = (j * 360) / n, hub = rim + (i % 2 ? cross : -cross);
            steel.tube([S(polar(c, fr - 0.004, hub), off + side * fl), S(polar(c, r1 + 0.003, rim), side * 0.003)], 0.0011, {sides: 3, caps: false});
        }
        if (k.reflex === 'spokes') for (const deg of [35, 215]) this.m.group({at, tilt: deg}, () => this.fixed('amber', AMBER).box([0, R * 0.42, 0], [0.007, Math.min(0.09, R * 0.34), 0.028], {r: 0.003, seg: 1}));
        // the axle's ends
        for (const a of [-1, 1]) this.slot('steel').cylinder([a * (half + 0.004), at[1], at[2]], 0.009, 0.012, {roll: a * 90, seg: 8});
    }

    /** where the seat stays leave the seat tube: lower on frames of today */
    private stayTop(): P2 {
        const {l, k} = this, low = k.bars === 'drop' || k.fork === 'suspension' ? 0.1 : 0.035;
        return go(l.seatTop, unit(l.seatTop, l.bb), k.frame === 'diamond' || k.frame === 'cargo' ? low : k.frame === 'fold' ? 0.2 : 0.06);
    }

    frame(): void {
        const {l, k} = this, g = l.geo, paint = this.slot('paint'), small = g.wheel < 0.55, fat = k.motor || k.fork === 'suspension';
        const seatR = small ? 0.014 : fat ? 0.0175 : 0.016, headR = small ? 0.02 : fat ? 0.027 : 0.023, down = unit(l.seatTop, l.bb);
        // seat tube and head tube
        paint.tube([S(l.bb), S(go(l.seatTop, down, -0.006))], seatR, {sides: 12});
        paint.tube([S(go(l.headLow, l.axis, 0.004)), S(go(l.headTop, l.axis, -0.004))], headR, {sides: 14});
        for (const [p, d] of [[l.headTop, -1], [l.headLow, 1]] as const) this.slot(k.bright === 'black' ? 'parts' : 'steel').tube([S(go(p, l.axis, d * 0.002)), S(go(p, l.axis, d * 0.012))], headR + 0.002, {sides: 14});
        // the bottom bracket's shell
        paint.cylinder([-0.036, l.bb[1], l.bb[0]], k.motor ? 0.02 : 0.022, 0.072, {roll: 90, seg: 14});
        const headAt = (k2: number): P2 => go(l.headTop, l.axis, g.head[1] * k2);
        if (k.frame === 'diamond' || k.frame === 'cargo') {
            const top = go(l.seatTop, down, small ? 0.05 : 0.04), topR = small ? 0.014 : fat ? 0.019 : 0.0165, downR = small ? 0.017 : k.bars === 'drop' ? 0.023 : fat ? 0.026 : 0.021;
            paint.tube([S(go(top, unit(top, headAt(0.25)), seatR * 0.5)), S(headAt(0.25))], topR, {sides: 12});
            if (k.motor?.battery !== 'tube') paint.tube([S(headAt(0.74)), S(l.bb)], downR, {sides: 12, section: circle(downR, 12).map(([a, b]): P2 => [a, b * 1.18])});
        } else if (k.frame === 'fold') {
            // one beam with the hinge it folds at in its middle
            const from = headAt(0.55), to = go(l.bb, down, -0.15), mid = mix(from, to, 0.48), d = unit(from, to);
            paint.tube([S(from), S(to)], 0.03, {section: rectOutline(0.05, 0.072, 0.022, 3)});
            this.slot('parts').tube([S(go(mid, d, -0.022)), S(go(mid, d, 0.022))], 0.03, {section: rectOutline(0.058, 0.082, 0.02, 3)});
            this.slot('steel').tube([S(go(mid, d, -0.01), 0.032), S(go(mid, d, 0.07), 0.036)], 0.006, {sides: 6});
        } else if (k.frame === 'step') {
            // two tubes that swing down side by side
            const low = roundPath([S(headAt(0.76)), S([l.bb[0] + 0.21, l.bb[1] + 0.12]), S(go(l.bb, down, -0.03))], 0.3, 8);
            const high = roundPath([S(headAt(0.2)), S([l.bb[0] + 0.2, l.bb[1] + 0.33]), S(go(l.bb, down, -0.3))], 0.26, 8);
            paint.tube(low, 0.019, {sides: 12}).tube(high, 0.0145, {sides: 10});
        } else {
            // one thick tube, flat at its sides
            const path = roundPath([S(headAt(0.55)), S([l.bb[0] + 0.27, l.bb[1] + 0.17]), S([l.bb[0] + 0.02, l.bb[1] + 0.07])], 0.34, 9);
            paint.tube(path, 0.03, {section: rectOutline(0.052, 0.078, 0.022, 3)});
        }
        // the rear triangle
        const hx = this.rearHalf, stay = this.stayTop(), csR = small ? 0.008 : 0.0105, ssR = small ? 0.0065 : 0.0078;
        for (const a of [-1, 1]) {
            paint.tube(roundPath([S(go(l.bb, [-1, 0], 0.01), a * 0.024), S(mix(l.bb, l.rear, 0.4), a * (hx - 0.012)), S(l.rear, a * hx)], 0.2, 4), csR, {scale: t => 1 - 0.22 * t, sides: 8});
            paint.tube(roundPath([S(stay, a * 0.013), S(mix(stay, l.rear, 0.3), a * (hx - 0.016)), S(l.rear, a * hx)], 0.2, 4), ssR, {sides: 8});
            paint.cylinder([a * hx - 0.003, l.rear[1], l.rear[0]], 0.017, 0.006, {roll: 90, seg: 10});
        }
        const br = mix(stay, l.rear, 0.3);
        if (!k.motor && k.brakes === 'rim') paint.tube([S(br, -hx + 0.02), S(br, hx - 0.02)], 0.006, {sides: 6});
    }

    /** the crown's middle on the steering axis, the top of the blades and half the fork's width */
    private crown(): {on: P2; top: P2; fh: number} {
        const {l, k} = this, on = go(l.headLow, l.axis, 0.016);
        return {on, top: k.fork === 'suspension' ? go(on, l.fore, l.geo.rake) : on, fh: this.frontHalf};
    }

    fork(): void {
        const {l, k} = this, paint = this.slot('paint'), {on, top, fh} = this.crown(), dark = this.slot(k.bright === 'black' || k.motor ? 'parts' : 'paint');
        if (k.fork === 'suspension') {
            const legs = Math.hypot(l.front[0] - top[0], l.front[1] - top[1]), bare = legs * 0.3;
            dark.tube(roundPath([S(top, -fh), S(go(on, l.fore, 0.004), -0.02), S(go(on, l.fore, 0.004), 0.02), S(top, fh)], 0.03, 3), 0.018, {sides: 10});
            for (const a of [-1, 1]) {
                this.slot('steel').tube([S(top, a * fh), S(go(top, l.axis, bare + 0.01), a * fh)], 0.0155, {sides: 12});
                dark.tube([S(go(top, l.axis, bare), a * fh), S(go(l.front, l.axis, 0.022), a * fh)], 0.021, {sides: 12, scale: t => (t > 0.85 ? 0.82 : 1)});
            }
            // the brace over the tyre
            const at = go(go(top, l.axis, bare + 0.025), l.fore, 0.03);
            dark.tube(roundPath([S(go(top, l.axis, bare + 0.03), -fh), S(at, -fh * 0.55), S(at, fh * 0.55), S(go(top, l.axis, bare + 0.03), fh)], 0.03, 3), 0.012, {sides: 8});
            return;
        }
        paint.tube([S(on, -fh), S(on, fh)], 0.014, {sides: 10});
        const bend = go(mix(on, l.front, 0.55), l.fore, -l.geo.rake * 0.62);
        for (const a of [-1, 1]) {
            const path = k.fork === 'curved' ? spline([S(on, a * fh), S(bend, a * fh), S(mix(bend, l.front, 0.6), a * fh), S(l.front, a * fh)], 4) : [S(on, a * fh), S(l.front, a * fh)];
            paint.tube(path, k.bars === 'drop' ? 0.016 : 0.0135, {scale: t => 1 - 0.38 * t, sides: 10});
            paint.cylinder([a * fh - 0.003, l.front[1], l.front[0]], 0.014, 0.006, {roll: 90, seg: 10});
        }
    }

    cockpit(): void {
        const {l, k} = this, parts = this.slot('parts'), grips = this.slot('saddle'), mast = k.frame === 'fold', quill = k.bars === 'city' || k.bars === 'high';
        // spacers or a quill, the stem and its clamp
        parts.tube([S(l.headTop), S(go(l.steerer, l.axis, quill ? -0.012 : -0.022))], quill ? 0.0125 : 0.017, {sides: 12});
        // a folding bike's long mast folds down at its foot
        if (mast) parts.tube([S(go(l.headTop, l.axis, -0.014)), S(go(l.headTop, l.axis, -0.06))], 0.024, {sides: 12}).tube([S(go(l.headTop, l.axis, -0.04), 0.02), S(go(l.headTop, l.axis, -0.11), 0.026)], 0.005, {sides: 6});
        parts.tube([S(l.steerer), S(l.clamp)], quill ? 0.013 : 0.016, {sides: 10});
        parts.tube([S(l.clamp, -0.024), S(l.clamp, 0.024)], quill ? 0.017 : 0.021, {sides: 12});
        const drop = k.bars === 'drop', half = l.bar, other = half.slice(1).map(([x, y, z]): V3 => [-x, y, z]).reverse();
        const path = drop ? [...roundPath(other, 0.04, 4), ...roundPath(half, 0.04, 4)] : roundPath([...other, ...half], 0.05, 4);
        parts.tube(path, 0.0111, {sides: 8});
        for (const a of [-1, 1]) {
            const side = (p: V3): V3 => [a * p[0], p[1], p[2]], end = half.at(-1)!, before = half.at(-2)!;
            const len = Math.hypot(end[0] - before[0], end[1] - before[1], end[2] - before[2]), d: V3 = [(end[0] - before[0]) / len, (end[1] - before[1]) / len, (end[2] - before[2]) / len];
            const back = (by: number, up = 0, fwd = 0): V3 => side([end[0] - d[0] * by, end[1] - d[1] * by + up, end[2] - d[2] * by + fwd]);
            if (drop) {
                // tape from the tops round the drops, and the hoods with their levers
                grips.tube(roundPath(half.slice(1), 0.04, 4).map(side), 0.0135, {sides: 10});
                const hood = half[3]!;
                parts.tube([side([hood[0], hood[1] + 0.004, hood[2] - 0.03]), side([hood[0], hood[1] + 0.022, hood[2] + 0.02]), side([hood[0], l.clamp[1] + hoodTop - 0.012, hood[2] + 0.05])], 0.017, {sides: 10, scale: t => 1 - 0.3 * t});
                parts.tube([side([hood[0], hood[1] + 0.012, hood[2] + 0.052]), side([hood[0] + 0.004, hood[1] - 0.05, hood[2] + 0.062]), side([hood[0] + 0.008, hood[1] - 0.11, hood[2] + 0.04])], 0.006, {sides: 6});
                continue;
            }
            const grip = Math.min(0.125, len * 0.95);
            grips.tube([back(grip), back(0.004)], 0.0162, {sides: 12}).tube([back(0.012), back(0)], 0.0178, {sides: 12});
            // the brake lever on its clamp, in front of the grip
            parts.tube([back(grip + 0.022), back(grip + 0.006)], 0.0155, {sides: 10});
            parts.tube([back(grip + 0.014, -0.006, 0.014), back(grip - 0.01, -0.01, 0.036), back(grip - 0.1, -0.012, 0.03)], 0.0052, {sides: 6});
            if (a < 0 && k.gears !== 'single') parts.box(back(grip + 0.048, -0.03, 0.004), [0.034, 0.024, 0.036], {r: 0.006, seg: 1});
            if (a > 0 && k.bell) this.slot('steel').sphere(back(grip + 0.06, -0.01), 0.024, {from: 0, seg: 12});
            if (a > 0 && k.motor) this.slot('battery').box(back(grip + 0.035, 0.006), [0.03, 0.02, 0.045], {r: 0.005, seg: 1});
        }
        // cables in a bow before the head tube
        const lever = (a: number): V3 => { const e = half.at(-1)!, b = half.at(-2)!; return [a * (e[0] - 0.13), (e[1] + b[1]) / 2 - 0.004, e[2] + (b[2] - e[2]) * 0.8 + 0.02]; };
        const {top, fh} = this.crown(), head = l.headTop, bow = drop ? 0.07 : 0.11;
        const ends: [number, V3][] = [[1, S(go(top, l.axis, 0.05), fh * 0.9)], [-1, S(go(go(l.headLow, l.axis, -0.05), [-1, 0], 0.02), -0.022)]];
        if (!drop && k.frame !== 'cargo' && k.frame !== 'fold' && !(k.brakes === 'rim' && k.gears === 'hub')) for (const [a, to] of ends) {
            const from = lever(a);
            this.fixed('cable', CABLE).tube(spline([from, [from[0] * 0.7, from[1] - 0.02, head[0] + bow + 0.03], [from[0] * 0.25, head[1] - 0.03, head[0] + bow], [to[0] * 1.1, (head[1] + to[1]) / 2 - 0.02, (head[0] + to[2]) / 2 + bow * 0.6], to], 4), 0.0026, {sides: 5});
        }
        if (k.motor) {
            // the display over the stem
            const at = S(mix(l.steerer, l.clamp, 0.6));
            this.m.group({at: [0, at[1] + 0.022, at[2]], tilt: 24}, () => {
                this.slot('battery').box([0, 0, 0], [0.088, 0.014, 0.06], {r: 0.006, seg: 2});
                this.fixed('screen', SCREEN).box([0, 0.0135, 0], [0.07, 0.0012, 0.044], {r: 0});
            });
        }
    }

    seat(): void {
        const {l, k} = this, g = l.geo, parts = this.slot('parts'), small = g.wheel < 0.55, f = small ? 0.82 : 1;
        parts.tube([S(go(l.seatTop, unit(l.seatTop, l.bb), 0.02)), S(l.post)], small ? 0.012 : 0.0136, {sides: 10});
        parts.tube([S(go(l.seatTop, unit(l.seatTop, l.bb), 0.012)), S(go(l.seatTop, unit(l.seatTop, l.bb), -0.006))], small ? 0.0175 : 0.0195, {sides: 12});
        const [wide, long, deep] = k.saddle === 'city' ? [0.2, 0.255, 0.05] : k.saddle === 'race' ? [0.135 * f, 0.265 * f, 0.03] : [0.15 * f, 0.265 * f, 0.036], zc = l.post[0] - 0.012, top = g.saddle;
        // its width from the back to the nose
        const knots: P2[] = k.saddle === 'city' ? [[0, 0.62], [0.1, 0.96], [0.24, 1], [0.48, 0.7], [0.68, 0.34], [0.86, 0.2], [1, 0.1]] : [[0, 0.55], [0.08, 0.92], [0.2, 1], [0.42, 0.66], [0.6, 0.34], [0.8, 0.24], [1, 0.11]];
        const width = (u: number): number => {
            const i = Math.max(1, knots.findIndex(q => q[0] >= u)), [a, b] = [knots[i - 1]!, knots[i]!], t = (u - a[0]) / (b[0] - a[0] || 1), s = t * t * (3 - 2 * t);
            return (wide / 2) * (a[1] + (b[1] - a[1]) * s);
        };
        // the top falls to its sides; the underside is flat
        const rim = (u: number): number => top - 0.01 * u * u - deep, along = (u: number): number => zc - long * 0.52 + u * long;
        this.slot('saddle').surface(16, 8, (u, v) => {
            const a = (v - 0.5) * Math.PI;
            return [width(u) * Math.sin(a), rim(u) + deep * (1 - (1 - Math.cos(a)) ** 1.6), along(u)];
        }).surface(16, 2, (u, v) => [width(u) * (1 - 2 * v), rim(u), along(u)]);
        const steel = this.slot('steel'), y = l.post[1] + 0.012;
        parts.box([0, l.post[1] - 0.004, l.post[0]], [0.04, 0.028, 0.05], {r: 0.006, seg: 1});
        for (const a of [-1, 1]) {
            steel.tube([[a * 0.03, y + 0.01, zc - long * 0.36], [a * 0.022, y, zc - 0.05], [a * 0.022, y, zc + 0.05], [a * 0.008, y + 0.012, zc + long * 0.4]], 0.0035, {sides: 5});
            // a city saddle rides on two springs
            if (k.saddle === 'city') steel.cylinder([a * 0.058, top - deep - 0.05, zc - long * 0.36], 0.017, 0.05, {seg: 10}).tube([[a * 0.058, top - deep - 0.048, zc - long * 0.36], [a * 0.03, y + 0.004, zc - long * 0.3]], 0.004, {sides: 5});
        }
    }

    /** the chain's way: [z, y] round both sprockets, through the derailleur if there is one */
    private chainPath(front: number, rear: number): P2[] {
        const {l, k} = this, a = l.rear, b = l.bb, d = unit(a, b), dist = Math.hypot(b[0] - a[0], b[1] - a[1]), k1 = -(front - rear) / dist, k2 = Math.sqrt(1 - k1 * k1);
        const up = Math.atan2(d[1] * k1 + d[0] * k2, d[0] * k1 - d[1] * k2) / RAD, lo = Math.atan2(d[1] * k1 - d[0] * k2, d[0] * k1 + d[1] * k2) / RAD;
        const ring = (c: P2, r: number, from: number, to: number, n: number): P2[] => Array.from({length: n + 1}, (_, i) => polar(c, r, from + ((to - from) * i) / n));
        if (k.gears !== 'derailleur' && k.gears !== 'double') return [...ring(b, front, up, lo, 14), ...ring(a, rear, lo, up - 360, 10)];
        const [guide, tension] = this.pulleys(rear), rp = 0.021;
        // under the tension pulley, in front of the guide pulley, and up round the sprocket from below
        return [...ring(b, front, up, -92, 12), ...ring(tension, rp, -90, -200, 5), ...ring(guide, rp, -20, 70, 4), ...ring(a, rear, 285, up, 9)];
    }
    private pulleys(rear: number): [P2, P2] {
        const guide: P2 = [this.l.rear[0] + 0.012, this.l.rear[1] - rear - 0.04];
        return [guide, [guide[0] + 0.04, guide[1] - 0.085]];
    }

    drive(): void {
        const {l, k} = this, g = l.geo, x = -this.line, steel = this.slot('steel'), parts = this.slot('parts'), ringSlot = this.slot(k.bright === 'black' ? 'parts' : 'steel');
        const derailleur = k.gears === 'derailleur' || k.gears === 'double', rear = derailleur ? k.sprocket * 0.62 : k.sprocket;
        // the chainring with its teeth, unless a case hides them
        const teeth = Math.round((k.ring * 2 * Math.PI) / 0.0127);
        const outline = k.chainguard ? circle(k.ring, 28) : Array.from({length: teeth * 2}, (_, i): P2 => polar([0, 0], k.ring + (i % 2 ? 0.0035 : -0.002), (i * 180) / teeth));
        const holes = k.chainguard || k.motor ? [] : Array.from({length: 5}, (_, i) => circle(k.ring * 0.21, 8, polar([0, 0], k.ring * 0.6, i * 72 + 36)));
        ringSlot.add(extrude(outline, 0.003, {axis: 'x', holes, crease: 80}), [x, l.bb[1], l.bb[0]]);
        if (k.gears === 'double') ringSlot.add(extrude(circle(k.ring * 0.7, 24), 0.003, {axis: 'x'}), [x + 0.009, l.bb[1], l.bb[0]]);
        // cranks and pedals
        steel.cylinder([-l.pedals[0][0] + 0.04, l.bb[1], l.bb[0]], 0.0095, 2 * l.pedals[0][0] - 0.08, {roll: 90, seg: 8});
        for (const [i, p] of l.pedals.entries()) {
            const a = i ? -1 : 1, cx = p[0] - a * 0.056;
            ringSlot.bar([[cx, l.bb[1], l.bb[0]], [cx, p[1], p[2]]], 0.026, 0.012, {up: [1, 0, 0], r: 0.004});
            ringSlot.cylinder([cx - 0.007, l.bb[1], l.bb[0]], 0.02, 0.014, {roll: 90, seg: 12});
            this.fixed('black', BLACK).box([p[0], p[1] - 0.011, p[2]], [0.092, 0.022, g.crank < 0.13 ? 0.06 : 0.075], {r: 0.004, seg: 1});
            for (const s of [-1, 1]) this.fixed('amber', AMBER).box([p[0], p[1] - 0.007, p[2] + s * (g.crank < 0.13 ? 0.031 : 0.0385)], [0.05, 0.014, 0.003], {r: 0});
        }
        // sprockets
        const at: V3 = [x, l.rear[1], l.rear[0]];
        if (derailleur) {
            const n = 5, small = 0.024, prof: P2[] = [[0.014, -0.02]];
            for (let i = 0; i < n; i++) { const r = small + ((k.sprocket - small) * i) / (n - 1), y = -0.02 + i * 0.008; prof.push([r, y], [r, y + 0.004]); }
            prof.push([0.014, 0.021]);
            steel.add(lathe(prof, 22, {crease: 30}), at, {roll: 90});
            const [guide, tension] = this.pulleys(rear), cage = x - 0.004;
            parts.box([cage - 0.012, guide[1] + 0.012, guide[0] - 0.012], [0.03, 0.04, 0.045], {r: 0.008, seg: 1});
            parts.tube([S(l.rear, cage - 0.012), S(go(guide, [0, 1], 0.03), cage - 0.012)], 0.007, {sides: 6});
            for (const a of [-1, 1]) parts.bar([S(guide, cage + a * 0.006), S(tension, cage + a * 0.006)], 0.016, 0.002, {up: [1, 0, 0]});
            for (const p of [guide, tension]) parts.cylinder([cage - 0.003, p[1], p[0]], 0.019, 0.006, {roll: 90, seg: 12});
            if (k.gears === 'double') parts.box([x + 0.002, l.bb[1] + k.ring + 0.004, l.bb[0] - 0.03], [0.022, 0.03, 0.07], {r: 0.004, seg: 1});
        } else steel.cylinder([x - 0.0015, l.rear[1], l.rear[0]], rear, 0.003, {roll: 90, seg: 20});
        const chain = this.chainPath(k.ring - 0.0015, rear - 0.0015).map(p => S(p, x));
        this.fixed('chain', CHAIN).bar(chain, 0.008, 0.0062, {closed: true, up: [1, 0, 0]});
        if (k.chainguard) {
            // a closed case on the city bike, a cover over the upper run on the others
            const full = k.frame === 'step' || g.wheel < 0.55, rr = rear + 0.022, rf = k.ring + 0.02, flat = (c: P2, r: number, from: number, to: number, n: number): P2[] => Array.from({length: n + 1}, (_, i) => polar(c, r, from + ((to - from) * i) / n));
            const shape = full ? [...flat(l.bb, rf, 95, -95, 14), ...flat(l.rear, rr, 265, 95, 10)] : [...flat(l.bb, rf, 96, -62, 12), ...flat([l.rear[0] + 0.03, l.rear[1]], rr, 205, 96, 6)];
            this.slot('guards').add(extrude(shape, 0.016, {axis: 'x', r: 0.005, seg: 2}), [x - 0.012, 0, 0]);
        }
    }

    brakes(): void {
        const {l, k} = this, g = l.geo, parts = this.slot('parts'), {fh} = this.crown();
        if (k.brakes === 'disc') {
            const r = g.wheel > 0.72 || k.motor ? 0.09 : 0.08;
            for (const [c, half, deg] of [[l.front, this.frontHalf, 168], [l.rear, this.rearHalf, 62]] as [P2, number, number][]) {
                const x = half - 0.014;
                this.fixed('rotor', ROTOR).add(extrude(circle(r, 28), 0.002, {axis: 'x', holes: [circle(r - 0.022, 20)]}), [x, c[1], c[0]]);
                for (let i = 0; i < 6; i++) this.fixed('rotor', ROTOR).tube([S(polar(c, 0.018, i * 60), x), S(polar(c, r - 0.02, i * 60 + 28), x)], 0.004, {sides: 4, caps: false});
                const at = polar(c, r - 0.012, deg);
                this.m.group({at: S(at, x + 0.002), tilt: -(deg - 90)}, () => parts.box([0, -0.012, 0], [0.034, 0.036, 0.062], {r: 0.007, seg: 1}));
            }
            return;
        }
        // rim brakes: two arms over the tyre, and their pads at the rim
        const rimAt = l.r - g.tyre * 0.95, stay = this.stayTop(), small = g.wheel < 0.55;
        const places: [P2, P2, number, number][] = [[l.front, unit(l.front, this.crown().on), fh, 1]];
        if (k.gears !== 'hub') places.push([l.rear, unit(l.rear, stay), this.rearHalf * (small ? 0.62 : 0.56), -1]);
        for (const [c, d, half, dir] of places) {
            const fore: P2 = [d[1] * dir, -d[0] * dir], p = (along: number, out = 0.02): P2 => go(go(c, d, along), fore, out);
            for (const a of [-1, 1]) {
                parts.tube([S(p(rimAt - 0.035), a * half * 0.95), S(p(l.r + 0.03), a * (g.tyre / 2 + 0.014))], 0.005, {sides: 6});
                this.fixed('black', BLACK).box(S(p(rimAt - 0.006, 0.012), a * (g.tyre * 0.31 + 0.012)), [0.012, 0.012, 0.05], {r: 0.002, seg: 1, tilt: 90 - Math.atan2(d[1], d[0]) / RAD});
            }
            parts.tube([S(p(l.r + 0.03), -(g.tyre / 2 + 0.014)), S(p(l.r + 0.03), g.tyre / 2 + 0.014)], 0.003, {sides: 5});
        }
    }

    guards(): void {
        const {l} = this, g = l.geo, s = this.slot('guards'), w = g.tyre + 0.014, steel = this.slot('steel');
        const section: P2[] = [];
        for (let i = 0; i <= 4; i++) { const u = i / 2 - 1; section.push([(u * w) / 2, -0.011 * u * u]); }
        for (let i = 4; i >= 0; i--) { const u = i / 2 - 1; section.push([(u * w) / 2 * 0.97, -0.011 * u * u - 0.0018]); }
        for (const [c, from, to, stays, half] of [[l.front, 52, 205, [188], this.frontHalf], [l.rear, -4, 188, [165, 40], this.rearHalf]] as [P2, number, number, number[], number][]) {
            const start = from * RAD, rg = (c === l.front ? l.rf : l.r) + 0.016;
            s.tube(arc(c, rg, from, to, Math.round((to - from) / 7)), w / 2, {section, up: [0, Math.sin(start), Math.cos(start)], crease: 50});
            for (const deg of stays) for (const a of [-1, 1]) steel.tube([S(polar(c, rg - 0.004, deg), a * (w / 2 - 0.004)), S(c, a * (half + 0.004))], 0.0022, {sides: 4, caps: false});
        }
        // the rear light on the mudguard
        this.m.group({at: S(l.rear), tilt: 60}, () => this.fixed('tail', RED).box([0, l.r + 0.014, 0], [0.05, 0.026, 0.04], {r: 0.006, seg: 1}));
    }

    rack(): void {
        const {l, k} = this, parts = this.slot('parts'), y = l.rack - 0.005, z0 = -l.r * 0.62, z1 = l.r * 0.42, x = 0.065, hx = this.rearHalf + 0.006;
        parts.tube(roundPath([[-x, y, z0], [x, y, z0], [x, y, z1], [-x, y, z1]], 0.025, 3, true), 0.005, {closed: true, sides: 6});
        for (const z of [z0 * 0.55, 0, z1 * 0.5]) parts.tube([[-x, y, z], [x, y, z]], 0.004, {sides: 5});
        const stay = this.stayTop(), onStay = mix(stay, l.rear, 0.12);
        for (const a of [-1, 1]) {
            for (const z of [z0 * 0.72, 0.02, z1 * 0.8]) parts.tube([[a * x, y, z], S(go(l.rear, [0, 1], 0.03), a * hx)], 0.0045, {sides: 6});
            parts.tube([[a * x * 0.8, y, z1], S(onStay, a * 0.022)], 0.004, {sides: 5});
        }
        if (k.motor?.battery === 'rack') this.slot('battery').box([0, y - 0.078, (z0 + z1) / 2 + 0.01], [0.118, 0.07, z1 - z0 - 0.06], {r: 0.014, seg: 2});
        else if (k.bars === 'city') this.slot('steel').tube([[-0.04, y + 0.012, z1 - 0.01], [-0.04, y + 0.01, z0 + 0.04], [0.04, y + 0.01, z0 + 0.04], [0.04, y + 0.012, z1 - 0.01]], 0.0035, {sides: 5});
    }

    lights(): void {
        const {l, k} = this, {on, top} = this.crown(), box = this.box(), at: P2 = k.frame === 'cargo' ? [box.z1 + 0.012, CARGO.top - 0.07] : go(go(k.fork === 'suspension' ? top : on, l.fore, 0.052), [0, 1], 0.012), body = this.slot(k.bright === 'chrome' ? 'steel' : 'parts');
        if (k.frame !== 'cargo') body.tube([S(go(on, l.fore, 0.012)), S(at)], 0.005, {sides: 5});
        body.lathe(S(at), [[0, 0], [0.016, 0], [0.029, 0.026], [0.032, 0.046], [0.029, 0.05]], {tilt: -90, seg: 16});
        this.fixed('lens', LENS).lathe(S(at), [[0.029, 0.049], [0.018, 0.051], [0, 0.052]], {tilt: -90, seg: 16});
    }

    /** how high the ground is here, seen from the leaning bicycle */
    private ground(x: number): number {
        const a = this.l.lean * RAD;
        return this.l.about + (x * Math.sin(a) - this.l.about) / Math.cos(a);
    }

    stand(): void {
        const {l, k} = this, s = this.slot(k.bright === 'chrome' ? 'steel' : 'parts'), down = l.pose === 'stand';
        if (k.stand === 'none') return;
        if (k.stand === 'twin') {
            // a cargo bike stands on wide legs under its box
            const wide = k.frame === 'cargo', m: V3 = wide ? [0, CARGO.floor - 0.06, this.box().z0 + 0.1] : [0, l.bb[1] - 0.03, l.bb[0] - 0.075], out = wide ? 0.21 : 0.135;
            s.box([0, m[1] - 0.012, m[2]], [0.06, 0.024, 0.04], {r: 0.004, seg: 1});
            for (const a of [-1, 1]) s.tube(down ? roundPath([[a * 0.02, m[1], m[2]], [a * 0.06, m[1] - 0.08, m[2] - 0.01], [a * out, this.ground(a * out) + 0.007, m[2] - 0.03]], 0.05, 3) : [[a * 0.02, m[1], m[2]], [a * 0.05, m[1] + 0.02, m[2] - 0.12], [a * 0.075, l.r * 0.86, m[2] - 0.27]], 0.007, {sides: 6});
            return;
        }
        const m: V3 = k.stand === 'rear' ? [this.rearHalf + 0.004, l.r - 0.035, 0.085] : [0.028, l.bb[1] - 0.028, l.bb[0] - 0.07], long = Math.min(0.32, m[1] + 0.02);
        s.box([m[0], m[1] - 0.012, m[2]], [0.022, 0.03, 0.05], {r: 0.004, seg: 1});
        const x = m[0] + Math.min(0.15, long * 0.5), foot: V3 = down ? [x, this.ground(x) + 0.006, m[2] - 0.03] : [m[0] + 0.006, m[1] + 0.012, m[2] - long];
        s.tube([[m[0] + 0.006, m[1], m[2]], foot], 0.008, {sides: 8, scale: t => 1 - 0.2 * t});
        if (down) s.tube([[foot[0] - 0.012, foot[1] - 0.001, foot[2] - 0.012], [foot[0] + 0.014, foot[1] - 0.001, foot[2] + 0.014]], 0.0065, {sides: 6});
    }

    motor(): void {
        const {l, k} = this, b = l.bb, body = this.slot('battery'), headAt = (t: number): P2 => go(l.headTop, l.axis, l.geo.head[1] * t);
        // the motor's housing round the bottom bracket, reaching up to the down tube
        const blob: P2[] = [];
        for (let i = 0; i < 24; i++) { const a = i * 15, r = 0.068 + 0.05 * Math.max(0, Math.cos((a - 38) * RAD)) ** 3; blob.push(polar([0, 0], r, a)); }
        body.add(extrude(blob, 0.094, {axis: 'x', r: 0.014, seg: 2}), [0, b[1] + 0.012, b[0] + 0.012]);
        this.slot('paint').add(extrude(blob.map(([z, y]): P2 => [z * 0.55, y * 0.55]), 0.102, {axis: 'x', r: 0.004, seg: 1}), [0, b[1] + 0.018, b[0] + 0.022]);
        if (k.motor!.battery === 'tube') {
            // the down tube is the battery's case; its cover lies in the tube's underside
            const from = headAt(0.72), to: P2 = [b[0] + 0.045, b[1] + 0.06], d = unit(from, to), under: P2 = [-d[1], d[0]];
            this.slot('paint').tube([S(from), S(to)], 0.04, {section: rectOutline(0.066, 0.088, 0.024, 3)});
            body.tube([S(go(go(from, d, 0.1), under, -0.012)), S(go(go(to, d, -0.07), under, -0.012))], 0.03, {section: rectOutline(0.054, 0.07, 0.02, 3)});
        }
        // the charging socket under its cap
        const at = l.socket!;
        this.fixed('black', BLACK).cylinder([at[0] - 0.004, at[1], at[2]], 0.012, 0.007, {roll: -90, seg: 12});
    }

    /** where a cargo bike's box stands: from behind the steering column to behind the front wheel */
    private box(): {z0: number; z1: number} {
        return {z0: this.l.headLow[0] + 0.16, z1: this.l.front[0] - this.l.rf - 0.07};
    }

    /** What a cargo bike has before its rider: a low beam to a front wheel far ahead, steered by a rod, and the box on the beam. */
    cargo(): void {
        const {l} = this, paint = this.slot('paint'), parts = this.slot('parts'), {z0, z1} = this.box(), fh = this.frontHalf, low = CARGO.floor - 0.035;
        const up: P2 = [-Math.cos(70 * RAD), Math.sin(70 * RAD)], crown = go(l.front, up, l.rf + 0.05), foot = go(crown, up, 0.02);
        paint.tube(roundPath([S(go(l.headLow, l.axis, -0.01)), S([l.headLow[0] + 0.07, low]), S([l.front[0] - l.rf - 0.2, low]), S(foot)], 0.09, 5), 0.03, {section: rectOutline(0.056, 0.064, 0.022, 3)});
        paint.tube([S(l.bb), S([l.headLow[0] + 0.07, low])], 0.024, {sides: 12});
        // the front wheel's own head tube and fork
        paint.tube([S(go(crown, up, 0.012)), S(go(crown, up, 0.14))], 0.025, {sides: 14});
        paint.tube([S(crown, -fh), S(crown, fh)], 0.014, {sides: 10});
        for (const a of [-1, 1]) {
            paint.tube([S(crown, a * fh), S(l.front, a * fh)], 0.0145, {scale: t => 1 - 0.3 * t, sides: 10});
            paint.cylinder([a * fh - 0.003, l.front[1], l.front[0]], 0.014, 0.006, {roll: 90, seg: 10});
        }
        // the rod that takes the steering to the front
        this.slot('steel').tube(roundPath([S(go(l.headLow, l.axis, 0.03), 0.05), [0.09, low - 0.03, l.headLow[0] + 0.14], [0.09, low - 0.03, l.front[0] - l.rf - 0.22], S(go(crown, up, -0.04), fh)], 0.05, 3), 0.007, {sides: 6});
        // the box: its walls lean outwards, a bright rim round its top, a bench across it
        const box = this.slot('box'), zc = (z0 + z1) / 2, long = z1 - z0, ring = (k: number, y: number, inset = 0): V3[] => rectOutline(CARGO.low + (CARGO.wide - CARGO.low) * k - inset * 2, long - 0.08 * (1 - k) - inset * 2, 0.05, 3).map(([x, z]): V3 => [x, y, z + zc]);
        box.add(loft([ring(0, CARGO.floor), ring(1, CARGO.top)], {bottom: true})).add(loft([ring(1, CARGO.top, 0.016), ring(0.06, CARGO.floor + 0.02, 0.016)], {inside: true, bottom: true}));
        parts.tube(ring(1, CARGO.top - 0.004, 0.008), 0.012, {closed: true, sides: 6});
        box.box([0, CARGO.floor + 0.16, z0 + 0.14], [CARGO.low + 0.05, 0.02, 0.2], {r: 0.006, seg: 1});
        for (const z of [z0 + 0.12, z1 - 0.12]) parts.tube([[-CARGO.low / 2 + 0.03, low + 0.03, z], [CARGO.low / 2 - 0.03, low + 0.03, z]], 0.012, {sides: 8});
    }

    bottle(): void {
        const {l} = this, b = l.bb, head = go(l.headTop, l.axis, l.geo.head[1] * 0.74), d = unit(b, head), up: P2 = [-d[1], d[0]], on = (along: number, off: number): V3 => S(go(go(b, d, along), up, off));
        this.fixed('bottle', BOTTLE).tube([on(0.17, 0.058), on(0.33, 0.058), on(0.345, 0.058)], 0.036, {sides: 12, scale: t => (t > 0.94 ? 0.6 : 1)});
        this.fixed('black', BLACK).tube([on(0.345, 0.058), on(0.375, 0.058)], 0.015, {sides: 8});
        for (const a of [-1, 1]) this.slot('parts').tube([on(0.15, 0.024), [a * 0.03, on(0.2, 0.05)[1], on(0.2, 0.05)[2]], [a * 0.036, on(0.3, 0.07)[1], on(0.3, 0.07)[2]]], 0.003, {sides: 5});
    }

    basket(): void {
        const {l, k} = this, small = l.geo.wheel < 0.55, f = small ? 0.8 : 1, h = small ? 0.14 : 0.21, top = l.clamp[1] + 0.005, zc = l.clamp[0] + 0.17 * f + 0.02, s = this.slot('basket');
        const ring = (kk: number, y: number, inset = 0): V3[] => rectOutline((0.32 + 0.06 * kk) * f - inset * 2, (0.2 + 0.06 * kk) * f - inset * 2, 0.05 * f, 3).map(([x, z]): V3 => [x, y, z + zc]);
        if (k.leather) {
            // woven
            const rings = [0, 0.35, 0.7, 1].map(t => ring(t, top - h + t * h)), inner = [1, 0.5, 0.06].map(t => ring(t, top - h + t * h, 0.008));
            s.add(loft(rings, {bottom: true})).add(loft([...inner].reverse(), {inside: true, bottom: true}));
            s.tube(ring(1, top - 0.004, 0.004), 0.008, {closed: true, sides: 6});
        } else {
            const low = ring(0, top - h), high = ring(1, top);
            s.tube(high, 0.004, {closed: true, sides: 5}).tube(low, 0.003, {closed: true, sides: 4}).tube(ring(0.5, top - h / 2), 0.002, {closed: true, sides: 4});
            low.forEach((p, i) => s.tube([p, high[i]!], 0.002, {sides: 4, caps: false}));
            for (let i = -2; i <= 2; i++) s.tube([[i * 0.05 * f, top - h, zc - 0.1 * f], [i * 0.05 * f, top - h, zc + 0.1 * f]], 0.002, {sides: 4, caps: false});
        }
        for (const a of [-1, 1]) this.slot('parts').tube([S(l.clamp, a * 0.03), [a * 0.05, top - 0.03, zc - 0.1 * f - 0.03 * f]], 0.004, {sides: 5});
    }

    childSeat(): void {
        const {l} = this, y = l.rack, shell = this.slot('seat'), pad = this.slot('pad'), o = {r: 0.03, seg: 2};
        shell.box([0, y + 0.01, -0.03], [0.3, 0.07, 0.3], o);
        this.m.group({at: [0, y + 0.06, -0.16], tilt: 9}, () => {
            shell.box([0, 0, 0], [0.32, l.seatBack - y - 0.058, 0.04], {r: 0.02, seg: 2});
            pad.box([0, 0.03, 0.026], [0.22, 0.26, 0.022], {r: 0.01, seg: 1});
        });
        pad.box([0, y + 0.078, -0.01], [0.23, 0.022, 0.22], {r: 0.01, seg: 1});
        for (const a of [-1, 1]) {
            shell.box([a * 0.165, y + 0.05, -0.04], [0.03, 0.15, 0.27], {r: 0.014, seg: 1});
            this.m.group({at: [a * 0.168, y + 0.05, 0.1], tilt: -14}, () => shell.box([0, -0.33, 0], [0.024, 0.34, 0.085], {r: 0.01, seg: 1}).box([a * 0.02, -0.335, 0.01], [0.07, 0.02, 0.11], {r: 0.008, seg: 1}));
        }
        this.slot('parts').tube([[0, y + 0.03, 0.1], S(go(l.seatTop, unit(l.seatTop, l.bb), 0.08))], 0.009, {sides: 6});
    }

    lock(): void {
        const {l, k} = this, g = l.geo;
        if (k.frame === 'diamond' || k.frame === 'cargo') {
            // a folding lock in its holder on the seat tube
            const d = unit(l.bb, l.seatTop), at = go(go(l.bb, d, 0.2), [d[1], -d[0]], 0.038);
            this.fixed('black', BLACK).box(S(at), [0.04, 0.1, 0.062], {r: 0.008, seg: 1, tilt: 90 - g.seat[0]});
            return;
        }
        // a frame lock: a ring round the rear tyre at the seat stays
        const d = unit(l.rear, this.stayTop()), c = go(l.rear, d, l.r - g.tyre / 2), r = g.tyre / 2 + 0.024, ring: V3[] = [];
        for (let i = 0; i < 16; i++) { const a = (i / 16) * 2 * Math.PI; ring.push(S(go(c, d, r * Math.sin(a)), r * Math.cos(a))); }
        this.fixed('black', BLACK).tube(ring, 0.006, {closed: true, sides: 6});
        this.m.group({at: S(go(c, d, r - 0.012)), tilt: 90 - Math.atan2(d[1], d[0]) / RAD}, () => this.fixed('black', BLACK).box([0, 0, 0], [0.1, 0.036, 0.04], {r: 0.008, seg: 1}));
    }
}

/** The parts of a bicycle with these parameters, as it stands in its item. */
export function buildBike(kind: BikeKind, p: Params): ItemPart[] {
    return new Bike(bikeLayout(kind, p)).parts();
}

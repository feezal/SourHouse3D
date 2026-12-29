// Gaming chairs, from one that hardly shows it to one nobody takes for anything else.
import type {MeshData, V3} from '../../geom/mesh.ts';
import {MeshBuilder, norm3} from '../../geom/mesh.ts';
import {r4} from '../../geom/vec.ts';
import {Model, Plan, fabric, leather, linePath, metal, painted, plastic, polyPath, rectPath, smooth, spline, superOutline} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemPart, ItemSize, ItemType, ParamSpec, Params} from '../types.ts';

const step = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const bump = (x: number, at: number, w: number): number => Math.exp(-(((x - at) / w) ** 2));

/* ---------- a sewn pad ---------- */

interface Slit { u: number; v: number; a: number; b: number }
interface PadSpec {
    /** half the width at v, and the length */
    half(v: number): number;
    length: number;
    /** squareness of the outline's corners */
    corner: number;
    /** openings right of the middle; the same are on the left */
    slits: Slit[];
    /** how far the front and the back stand out from the pad's middle surface */
    front(u: number, v: number): number;
    back(u: number, v: number): number;
    middle(u: number, v: number): number;
    /** where panels meet, across (u, both sides) and lengthwise (v) */
    seams: number[];
    cross: number[];
    rim: number;
    slot(u: number, v: number, front: boolean): string;
}
/** Two skins, front and back, that meet all round and in the openings: x across, y along, z to the front. u −1…1, v 0…1. */
class Pad {
    readonly spec: PadSpec;
    private us: number[];
    private vs: number[];
    private wide: number;
    constructor(spec: PadSpec) {
        this.spec = spec;
        const {length: L, rim, slits, seams, cross} = spec, W = this.wide = spec.half(0.5);
        const near = [0, 0.14, 0.45, 1], inner = [0, 0.014];
        // the lines that must be there first, then what fills the gaps
        const lines = (must: number[], fill: number[], least: number): number[] => {
            const out = [...new Set(must.map(r4))].sort((a, b) => a - b).filter((x, i, all) => i === 0 || x - all[i - 1]! > 2e-3);
            for (const f of fill) if (out.every(x => Math.abs(x - f) > least)) out.push(f);
            return out.sort((a, b) => a - b);
        };
        const right = [...near.map(k => 1 - k * rim / W), ...seams.flatMap(s => [s - 0.035, s, s + 0.035]), ...slits.flatMap(h => inner.flatMap(k => [h.u - h.a - k / W, h.u + h.a + k / W]))];
        this.us = lines([...right, ...right.map(u => -u), 0], Array.from({length: 17}, (_, i) => i / 8 - 1), 0.07);
        this.vs = lines([...near.flatMap(k => [k * rim / L, 1 - k * rim / L]), ...cross.flatMap(c => [c - 0.012, c, c + 0.012]), ...slits.flatMap(h => inner.flatMap(k => [h.v - h.b - k / L, h.v + h.b + k / L]))],
            Array.from({length: 21}, (_, i) => i / 20), 0.027);
    }
    /** a point of the skin */
    at(u0: number, v0: number, front: boolean): V3 {
        const {slits, length: L, corner, rim} = this.spec, W = this.wide;
        let u = u0, v = v0, d = Math.min((1 - Math.abs(u)) * W, v * L, (1 - v) * L) / rim;
        for (const h of slits) for (const s of [-1, 1]) {
            // the opening is a block of the net, pressed into a rounded shape with its surroundings
            const p = (u0 - s * h.u) / h.a, q = (v0 - h.v) / h.b, m = Math.max(Math.abs(p), Math.abs(q));
            d = Math.min(d, Math.max((Math.abs(p) - 1) * h.a * W, (Math.abs(q) - 1) * h.b * L) / 0.03);
            if (m > 2 || m < 1e-6) continue;
            const f = 1 + (m / (Math.abs(p) ** 2.6 + Math.abs(q) ** 2.6) ** (1 / 2.6) - 1) * (m <= 1 ? 1 : 2 - m);
            u = s * h.u + p * f * h.a;
            // its outer end lies lower
            v = h.v + (q * f - 0.55 * s * p * f * (m <= 1 ? 1 : 2 - m)) * h.b;
        }
        const q = 2 * v - 1, m = Math.max(Math.abs(u), Math.abs(q));
        if (m > 1e-6) {
            const f = 1 + (m / (Math.abs(u) ** corner + Math.abs(q) ** corner) ** (1 / corner) - 1) * m ** 4;
            u *= f;
            v = (q * f + 1) / 2;
        }
        const e = Math.sqrt(1 - (1 - Math.min(1, Math.max(0, d))) ** 2);
        return [u * this.spec.half(v), v * L, this.spec.middle(u, v) + e * (front ? this.spec.front(u, v) : -this.spec.back(u, v))];
    }
    parts(): Map<string, MeshData> {
        const {us, vs} = this, {slits, slot} = this.spec, n = vs.length, all = new MeshBuilder(), faces = new Map<string, number[]>();
        for (const front of [true, false]) {
            const base = all.vertexCount;
            for (const u of us) for (const v of vs) {
                const p = this.at(u, v, front);
                all.vertex(p, [0, 0, 1], p[0], p[1]);
            }
            for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < n - 1; j++) {
                const u = (us[i]! + us[i + 1]!) / 2, v = (vs[j]! + vs[j + 1]!) / 2;
                if (slits.some(h => Math.abs(Math.abs(u) - h.u) < h.a && Math.abs(v - h.v) < h.b)) continue;
                const a = base + i * n + j, b = a + n, name = slot(u, v, front), list = faces.get(name) ?? faces.set(name, []).get(name)!;
                // cut from the corners towards the middle, so that no corner is folded
                for (const t of (u * (v - 0.5) < 0 ? [[a, b, a + 1], [b, b + 1, a + 1]] : [[a, b, b + 1], [a, b + 1, a + 1]]) as [number, number, number][]) {
                    const tri = front ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]];
                    all.triangle(tri[0]!, tri[1]!, tri[2]!);
                    list.push(...tri);
                }
            }
        }
        // the light runs on over a change of colour, so the normals are those of the whole
        const whole = smooth(all.build()), out = new Map<string, MeshData>();
        for (const [name, list] of faces) {
            const to = new Map<number, number>(), order: number[] = [];
            const indices = Uint32Array.from(list, i => {
                if (!to.has(i)) {
                    to.set(i, order.length);
                    order.push(i);
                }
                return to.get(i)!;
            });
            const pick = (a: Float32Array, k: number) => Float32Array.from(order.flatMap(i => [...a.subarray(i * k, i * k + k)]));
            out.set(name, {positions: pick(whole.positions, 3), normals: pick(whole.normals, 3), uvs: pick(whole.uvs, 2), indices});
        }
        return out;
    }
    /** along a seam, a little proud of the cover */
    line(u: number, from = 0.02, to = 0.98): V3[] {
        return Array.from({length: 15}, (_, i): V3 => {
            const p = this.at(u, from + (to - from) * i / 14, true);
            return [p[0], p[1], p[2] + 0.0008];
        });
    }
    /** all round, where the two skins meet */
    edge(): V3[] {
        const out: V3[] = [], n = 11;
        for (let i = 0; i < n; i++) out.push(this.at(-1 + 2 * i / n, 0, true));
        for (let i = 0; i < n; i++) out.push(this.at(1, i / n, true));
        for (let i = 0; i < n; i++) out.push(this.at(1 - 2 * i / n, 1, true));
        for (let i = 0; i < n; i++) out.push(this.at(-1, 1 - i / n, true));
        return out;
    }
}

/* ---------- the chairs ---------- */

interface Make {
    /** half the width of the back at these heights (0…1) */
    back: P2[];
    length: number;
    /** the side bolsters of the back at these heights: how far they stand out */
    wings: P2[];
    slits: Slit[];
    /** of the seat, with its sides */
    seat: {w: number; d: number; side: number};
    corner: number;
    seam: number;
    cross: number[];
    /** from the middle of the base to the middle of a castor */
    reach: number;
    foot: number;
    pad: V3;
    second(u: number, v: number, front: boolean, seat: boolean): boolean;
}
const along = (list: readonly P2[]) => {
    const fine = spline<number[]>(list, 8);
    return (v: number): number => {
        const i = fine.findIndex(p => p[0]! >= v);
        if (i <= 0) return fine[i < 0 ? fine.length - 1 : 0]![1]!;
        const [a, b] = [fine[i - 1]!, fine[i]!];
        return a[1]! + (b[1]! - a[1]!) * (v - a[0]!) / (b[0]! - a[0]! || 1);
    };
};

/** What the size is that these parameters ask for, and the parts of it. The rest is stretched from there. */
interface Made { parts: ItemPart[]; min: V3; max: V3; sit: number; tilt: number }
const made = new Map<string, Made>();
function make(name: string, o: Make, p: Params): Made {
    const sit = Number(p.seat), tilt = Number(p.tilt), key = JSON.stringify([name, sit, tilt, p.arms, p.cushions]), old = made.get(key);
    if (old) return old;
    const m = new Model(), frame = m.slot('frame'), base = m.slot('base'), seams = m.slot('seams'), wing = along(o.wings), half = along(o.back);

    // five arms on twin castors
    for (let i = 0; i < 5; i++) {
        const a = (90 + i * 72) * Math.PI / 180, [c, s] = [Math.cos(a), Math.sin(a)], q = (r: number, y: number): V3 => [c * r, y, s * r];
        base.bar(spline<V3>([q(0.02, 0.118), q(o.reach * 0.35, 0.116), q(o.reach * 0.72, 0.098), q(o.reach + 0.012, 0.076)], 4), o.foot, 0.032, {r: 0.011, scale: t => 1 - 0.42 * t});
        base.cylinder(q(o.reach, 0.06), 0.02, 0.022, {edge: 0.004, seg: 12});
        m.group({at: q(o.reach, 0), turn: i * 72 + 25}, () => {
            for (const x of [-0.027, 0.007]) frame.cylinder([x, 0.03, 0], 0.03, 0.02, {roll: 90, edge: 0.006, seg: 11});
            frame.box([0, 0.036, 0], [0.014, 0.026, 0.034], {r: 0});
        });
    }
    base.cylinder([0, 0.092, 0], 0.043, 0.055, {top: 0.036, edge: 0.008});
    // the gas spring in its three sleeves, then the plate with its levers
    const under = sit - 0.135, room = under - 0.145;
    [0.031, 0.026, 0.021].forEach((r, i) => frame.cylinder([0, 0.145 + room * i / 3, 0], r, room / 3 + 0.004, {edge: 0.002}));
    frame.box([0, under - 0.012, -0.015], [0.17, 0.045, 0.25], {r: 0.012}).slab([0, under + 0.03, 0], [o.seat.w * 0.74, 0.018, o.seat.d * 0.78], {corner: 0.05, r: 0.006});
    frame.tube([[-0.07, under + 0.012, 0.03], [-o.seat.w * 0.45, under + 0.008, 0.05], [-o.seat.w * 0.52, under, 0.05]], 0.006);

    // the seat: its front falls over the knees' edge
    const place = (pad: Pad, put: (q: V3) => V3, seat: boolean): void => {
        for (const [slot, mesh] of pad.parts()) {
            const b = new MeshBuilder();
            b.append(mesh, put, n => (seat ? norm3([n[0], n[2], -n[1]]) : n));
            m.slot(slot).add(b.build());
        }
        for (const s of [-1, 1]) seams.tube(pad.line(s * o.seam).map(put), 0.0023, {sides: 4});
        seams.tube(pad.edge().map(put), 0.0028, {sides: 4, closed: true});
    };
    const groove = (u: number, v: number, list: number[]): number => 0.007 * bump(Math.abs(u), o.seam, 0.03) + (Math.abs(u) < o.seam ? 0.0055 * list.reduce((s, c) => s + bump(v, c, 0.011), 0) : 0);
    const slotOf = (seat: boolean) => (u: number, v: number, front: boolean): string => (o.second(u, v, front, seat) ? 'second' : 'fabric');
    const zBack = -o.seat.d / 2 + 0.035, seatCross = [0.36, 0.66];
    const seat = new Pad({
        half: v => o.seat.w / 2 * (1 - 0.05 * step(0.55, 1, v)), length: o.seat.d, corner: 4.5, slits: [], seams: [o.seam], cross: seatCross, rim: 0.05,
        middle: (u, v) => -0.045 * (1 - Math.min(1, v / 0.24)) ** 2 + 0.012 * u * u,
        front: (u, v) => 0.05 + 0.012 * (1 - Math.min(1, Math.abs(u) / o.seam) ** 2) - 0.012 * step(0.5, 1, v) - groove(u, v, seatCross) + o.seat.side * step(o.seam, o.seam + 0.24, Math.abs(u)) * step(-0.1, 0.35, v),
        back: () => 0.045, slot: slotOf(true),
    });
    place(seat, q => [q[0], sit - 0.056 + q[2], 0.02 + o.seat.d / 2 - q[1]], true);

    const back = new Pad({
        half, length: o.length, corner: o.corner, slits: o.slits, seams: [o.seam], cross: o.cross, rim: 0.04,
        // in at the small of the back, a little forward at the head, and round the shoulders
        middle: (u, v) => 0.022 * bump(v, 0.24, 0.17) + 0.02 * step(0.7, 1, v) + 0.5 * wing(v) * u * u,
        front: (u, v) => 0.038 + 0.01 * (1 - Math.min(1, Math.abs(u) / o.seam) ** 2) - groove(u, v, o.cross) + wing(v) * step(o.seam, o.seam + 0.26, Math.abs(u)),
        back: (u, v) => 0.034 - 0.008 * bump(Math.abs(u), o.seam, 0.04) - 0.004 * step(0.9, 1, v), slot: slotOf(false),
    });
    const foot: V3 = [0, sit - 0.045, zBack + 0.012];
    m.group({at: foot, tilt}, () => {
        place(back, q => q, false);
        if (o.slits.length) for (const s of [-1, 1]) for (const h of o.slits) {
            // a hard rim in each opening
            const rim = Array.from({length: 20}, (_, i): V3 => {
                const a = i / 20 * 2 * Math.PI, [x, y] = [Math.cos(a), Math.sin(a)], k = Math.max(Math.abs(x), Math.abs(y));
                return back.at(s * h.u + x / k * h.a * 1.001, h.v + y / k * h.b * 1.001, true);
            });
            frame.tube(rim, 0.0065, {closed: true, sides: 6});
        }
        if (!p.cushions) return;
        const soft = m.slot('cushions'), front = (v: number) => back.at(0, v, true), neck = front(0.855), low = front(0.2), w = half(0.8);
        soft.pillow([0, neck[1] - 0.075, neck[2] + 0.018], [Math.min(0.29, w * 1.45), 0.15, 0.085]).pillow([0, low[1] - 0.09, low[2] + 0.022], [half(0.2) * 1.12, 0.19, 0.1]);
        // the neck cushion's band runs through the openings and round the back
        const h = o.slits[0];
        if (h) frame.bar([-1, -0.5, 0, 0.5, 1].map(t => {
            const q = back.at((h.u - h.a) * t, h.v, false);
            return [q[0], q[1], q[2] - 0.003] as V3;
        }), 0.022, 0.003);
    });

    // brackets with their round covers hold the back
    const bx = Math.max(half(0.04), o.seat.w / 2 * 0.95) + 0.008;
    for (const s of [-1, 1]) {
        frame.cylinder([s * bx + 0.012, foot[1] + 0.07, zBack - 0.005], 0.046, 0.024, {roll: 90, edge: 0.007, seg: 22});
        frame.bar(spline<V3>([[s * (bx - 0.09), under + 0.035, 0], [s * (bx - 0.005), under + 0.04, -0.06], [s * bx, foot[1] + 0.02, zBack + 0.03], [s * bx, foot[1] + 0.07, zBack]], 3), 0.016, 0.07, {r: 0.005, up: [0, 0, -1]});
        frame.cylinder([s * (half(0.1) - 0.02) + (s < 0 ? -(bx - half(0.1)) : 0), foot[1] + 0.07, zBack - 0.005], 0.024, bx - half(0.1) + 0.02, {roll: 90, edge: 0, seg: 12});
        if (!p.arms) continue;
        const x = s * (o.seat.w / 2 + 0.03), [pw, ph, pd] = o.pad;
        frame.bar(spline<V3>([[s * 0.12, under + 0.02, 0.02], [x - s * 0.04, under + 0.018, 0.02], [x, under + 0.05, 0.02], [x, under + 0.1, 0.02]], 3), 0.05, 0.02, {r: 0.007, up: [0, 0, 1]});
        frame.slab([x, under + 0.08, 0.02], [0.032, 0.165, 0.075], {corner: 0.014, r: 0.005}).slab([x, under + 0.23, 0.02], [0.022, 0.09, 0.055], {corner: 0.01, r: 0.003});
        frame.slab([x, under + 0.312, 0.02], [0.07, 0.014, 0.16], {corner: 0.02, r: 0.004});
        frame.extrude([x, under + 0.324, 0.03], superOutline(pw, pd, 4), ph, {r: 0.011, seg: 2});
    }

    const parts = m.parts(), min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const q of parts) q.mesh.positions.forEach((v, i) => {
        min[i % 3] = Math.min(min[i % 3]!, v);
        max[i % 3] = Math.max(max[i % 3]!, v);
    });
    const out = {parts, min, max, sit, tilt};
    // whoever pulls at the seat's height asks for a new one with every centimetre
    if (made.size > 40) made.clear();
    made.set(key, out);
    return out;
}
const span = (x: Made): ItemSize => ({w: x.max[0] - x.min[0], h: x.max[1] - x.min[1], d: x.max[2] - x.min[2]});
/** From where it was modelled to its place in a box of this size. */
const into = (x: Made, {w, d, h}: ItemSize): {k: V3; put(q: V3): V3} => {
    const s = span(x), k: V3 = [w / s.w, h / s.h, d / s.d];
    return {k, put: q => [(q[0] - x.min[0]) * k[0] - w / 2, (q[1] - x.min[1]) * k[1], (q[2] - x.min[2]) * k[2] - d / 2]};
};

const params = (arms: boolean, cushions: boolean, seat: number): ParamSpec[] => [
    {id: 'seat', label: {de: 'Sitzhöhe', en: 'Seat height'}, type: 'number', default: seat, min: 0.42, max: 0.54, step: 0.01, unit: 'm'},
    {id: 'tilt', label: {de: 'Lehne geneigt', en: 'Back tilted'}, type: 'number', default: 10, min: 0, max: 60, step: 5, unit: '°'},
    {id: 'arms', label: {de: 'Armlehnen', en: 'Arms'}, type: 'boolean', default: arms},
    {id: 'cushions', label: {de: 'Nacken- und Lendenkissen', en: 'Neck and lumbar cushions'}, type: 'boolean', default: cushions},
];
const WORDS = ['stuhl', 'chair', 'sitz', 'gaming', 'gamingstuhl', 'gamingsessel', 'gaming stuhl', 'gaming chair', 'zocken', 'zockerstuhl', 'bürostuhl', 'drehstuhl', 'schreibtischstuhl', 'racing', 'rennsitz', 'schalensitz', 'computer', 'pc', 'swivel', 'office chair'];
interface Look { main: Finish; second: Finish; seams: Finish; cushions: Finish; base: Finish }
function chair(id: string, de: string, en: string, more: string[], o: Make, look: Look, cushions: boolean, sit: number): ItemType {
    const list = params(true, cushions, sit), usual = Object.fromEntries(list.map(p => [p.id, (p as {default: number | boolean}).default]));
    const s = span(make(id, o, usual)), size: ItemSize = {w: Math.round(s.w * 100) / 100, d: Math.round(s.d * 100) / 100, h: Math.round(s.h * 100) / 100};
    const by = (k: number) => ({w: r4(size.w * k), d: r4(size.d * k), h: r4(size.h * k)});
    return {
        id, name: {de, en}, category: 'office', mount: 'floor', keywords: [...WORDS, ...more], size, min: by(0.85), max: {w: r4(size.w * 1.15), d: 1.4, h: 1.6}, params: list,
        slots: [
            {id: 'fabric', label: {de: 'Bezug', en: 'Cover'}, finish: look.main}, {id: 'second', label: {de: 'Zweite Farbe', en: 'Second colour'}, finish: look.second},
            {id: 'seams', label: {de: 'Nähte', en: 'Seams'}, finish: look.seams}, {id: 'cushions', label: {de: 'Kissen', en: 'Cushions'}, finish: look.cushions},
            {id: 'base', label: {de: 'Fußkreuz', en: 'Base'}, finish: look.base}, {id: 'frame', label: {de: 'Kunststoff', en: 'Plastic'}, finish: plastic('#232427', 'matt')},
        ],
        // a seat that goes up lifts the back, and one that is laid down is longer; what was stretched stays so
        resized: (was, from, to) => {
            const [a, b] = [span(make(id, o, {...usual, ...from})), span(make(id, o, {...usual, ...to}))];
            return {w: r4(was.w * b.w / a.w), d: r4(was.d * b.d / a.d), h: r4(was.h * b.h / a.h)};
        },
        build: (box, p) => {
            const x = make(id, o, p), {k, put} = into(x, box);
            return x.parts.map(q => {
                const b = new MeshBuilder();
                b.append(q.mesh, put, n => norm3([n[0] / k[0], n[1] / k[1], n[2] / k[2]]));
                return {...q, mesh: b.build()};
            });
        },
        symbol: (box, p) => {
            const x = make(id, o, p), {k, put} = into(x, box), on = (a: number, b: number): P2 => {
                const q = put([a, 0, b]);
                return [q[0], q[2]];
            };
            const plan = new Plan(), mid = on(0, 0.02), zb = -o.seat.d / 2 + 0.035, lean = Math.sin(x.tilt * Math.PI / 180) * o.length, top = o.back.at(-1)![1];
            for (let i = 0; i < 5; i++) {
                const a = (90 + i * 72) * Math.PI / 180;
                plan.line(linePath(on(0, 0), on(Math.cos(a) * (o.reach + 0.02), Math.sin(a) * (o.reach + 0.02))));
            }
            if (p.arms) for (const s of [-1, 1]) {
                const q = on(s * (o.seat.w / 2 + 0.03), 0.03);
                plan.soft(rectPath(q[0], q[1], o.pad[0] * k[0], o.pad[2] * k[2], 0.03));
            }
            plan.body(rectPath(mid[0], mid[1], o.seat.w * k[0], o.seat.d * k[2], 0.08));
            // the back from above: its foot, and its top further out
            const wide = Math.max(...o.back.map(q => q[1]));
            return plan.body(polyPath([on(-wide, zb + 0.07), on(-wide, zb - 0.03), on(-top, zb - lean - 0.03), on(top, zb - lean - 0.03), on(wide, zb - 0.03), on(wide, zb + 0.07)])).paths;
        },
    };
}

const seatSides = (u: number, seam: number): boolean => Math.abs(u) > seam;
export const gaming: ItemType[] = [
    chair('chair-gaming-plain', 'Gaming-Stuhl, schlicht', 'Gaming chair, plain', ['dezent', 'schlank', 'klein', 'subtle', 'compact'], {
        back: [[0, 0.22], [0.22, 0.22], [0.45, 0.231], [0.66, 0.236], [0.82, 0.218], [0.92, 0.195], [1, 0.178]], length: 0.79, wings: [[0, 0.02], [0.3, 0.03], [0.62, 0.026], [0.85, 0.008], [1, 0.004]],
        slits: [], seat: {w: 0.52, d: 0.51, side: 0.022}, corner: 3.4, seam: 0.62, cross: [0.4, 0.72], reach: 0.3, foot: 0.05, pad: [0.09, 0.026, 0.25],
        second: (u, v, front, seat) => front && !seat && v > 0.72 && Math.abs(u) < 0.62,
    }, {main: fabric('#4b4e53', 'twill'), second: fabric('#4b4e53', 'twill'), seams: fabric('#36383c', 'smooth'), cushions: fabric('#3d4045', 'velvet'), base: painted('#26272a')}, false, 0.46),
    chair('chair-gaming-sport', 'Gaming-Stuhl, sportlich', 'Gaming chair, sporty', ['schalensitz', 'bucket seat', 'gurt'], {
        back: [[0, 0.232], [0.18, 0.226], [0.4, 0.24], [0.58, 0.266], [0.7, 0.258], [0.82, 0.196], [0.92, 0.172], [1, 0.16]], length: 0.85, wings: [[0, 0.04], [0.25, 0.055], [0.42, 0.045], [0.6, 0.066], [0.74, 0.04], [0.86, 0.012], [1, 0.006]],
        slits: [{u: 0.34, v: 0.75, a: 0.19, b: 0.036}], seat: {w: 0.56, d: 0.52, side: 0.045}, corner: 4, seam: 0.6, cross: [0.3, 0.42, 0.54], reach: 0.32, foot: 0.055, pad: [0.1, 0.028, 0.26],
        second: (u, v, front, seat) => front && Math.abs(u) > 0.6 && (seat || (v > 0.12 && v < 0.735)),
    }, {main: leather('#1f2023'), second: leather('#a3262b'), seams: fabric('#a3262b', 'smooth'), cushions: leather('#1f2023'), base: painted('#1f2022')}, true, 0.47),
    chair('chair-gaming-large', 'Gaming-Stuhl, groß und auffällig', 'Gaming chair, large and bold', ['breit', 'hoch', 'xl', 'auffällig', 'schwarz weiß', 'bold', 'big and tall'], {
        back: [[0, 0.27], [0.18, 0.262], [0.38, 0.268], [0.54, 0.3], [0.68, 0.302], [0.79, 0.25], [0.88, 0.205], [1, 0.19]], length: 0.9, wings: [[0, 0.055], [0.22, 0.078], [0.4, 0.055], [0.6, 0.092], [0.74, 0.062], [0.86, 0.03], [1, 0.012]],
        slits: [{u: 0.35, v: 0.755, a: 0.2, b: 0.04}], seat: {w: 0.61, d: 0.55, side: 0.065}, corner: 5, seam: 0.58, cross: [0.28, 0.4, 0.52, 0.64], reach: 0.355, foot: 0.066, pad: [0.105, 0.03, 0.28],
        // white wings, and a white band over the head
        second: (u, v, front, seat) => (seat ? front && seatSides(u, 0.58) : front ? (Math.abs(u) > 0.58 && v > 0.09 && v < 0.75) || v > 0.93 : Math.abs(u) > 0.58 && v > 0.28 && v < 0.75),
    }, {main: leather('#1b1c1e'), second: leather('#eeeeec'), seams: fabric('#e4e4e2', 'smooth'), cushions: leather('#1b1c1e'), base: metal('aluminium')}, true, 0.48),
];

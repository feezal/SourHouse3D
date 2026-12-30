// Sofas, armchairs, chairs, stools.
import type {V3} from '../../geom/mesh.ts';
import {
    Model, Plan, arcPath, ellipseOutline, ellipsePath, fabric, leather, linePath, metal, painted, plastic, polyPath, rectPath, roundPath,
    spline, superOutline, wood,
} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;

const cover = (finish: Finish): SlotSpec => ({id: 'fabric', label: {de: 'Bezug', en: 'Cover'}, finish});
const pillowSlot = (finish: Finish): SlotSpec => ({id: 'pillows', label: {de: 'Zierkissen', en: 'Scatter cushions'}, finish});
const legSlot = (finish: Finish): SlotSpec => ({id: 'legs', label: {de: 'Füße', en: 'Legs'}, finish});
const BLACK = painted('#26262a');

const pillowsParam = (on: boolean): ParamSpec => ({id: 'pillows', label: {de: 'Zierkissen', en: 'Scatter cushions'}, type: 'boolean', default: on});
const armsParam: ParamSpec = {
    id: 'arms', label: {de: 'Armlehnen', en: 'Arms'}, type: 'select', default: 'soft', options: [
        {value: 'soft', label: {de: 'Weich', en: 'Soft'}}, {value: 'slim', label: {de: 'Schmal', en: 'Slim'}},
        {value: 'wide', label: {de: 'Breit', en: 'Wide'}}, {value: 'level', label: {de: 'Gerade, so hoch wie der Rücken', en: 'Straight, level with the back'}},
        {value: 'rolled', label: {de: 'Gerollt, mit Husse', en: 'Rolled, with a loose cover'}},
    ],
};
const pulledParam: ParamSpec = {id: 'bed', label: {de: 'Als Bett ausgezogen', en: 'Pulled out as a bed'}, type: 'boolean', default: false};
const cm = (v: number): number => Math.round(v * 100);
const RAD = Math.PI / 180;
/** width × depth × height, as the shops write it */
export const sofaSize = (w: number, d: number, h: number, params?: Params): NonNullable<ItemType['sizes']>[number] =>
    ({label: `${cm(w)} × ${cm(d)} × ${cm(h)}`, size: {w, d, h}, ...(params ? {params} : {})});
const sideParam = (de: string, en: string): ParamSpec => ({
    id: 'side', label: {de, en}, type: 'select', default: 'right', options: [
        {value: 'left', label: {de: 'Links (von vorn gesehen)', en: 'Left (seen from the front)'}},
        {value: 'right', label: {de: 'Rechts (von vorn gesehen)', en: 'Right (seen from the front)'}},
    ],
});

// ---- sofas ----

const LEG = 0.12, SEAT = 0.44, FRAME = 0.15, DEEP = 0.95;
const armWidth = (p: Params): number => ({slim: 0.1, soft: 0.17, wide: 0.24, level: 0.16, rolled: 0.22})[String(p.arms)] ?? 0.17;
const split = (a: number, b: number, n: number): [number, number][] =>
    Array.from({length: n}, (_, i) => [a + (b - a) * i / n, a + (b - a) * (i + 1) / n]);
const mirrored = (p: Params) => (ps: P2[]): P2[] => (p.side === 'left' ? ps.map(([x, y]) => [-x, y]) : ps);

/** An arm from the back `z0` to the front `z1`, `x` its middle. */
function sofaArm(m: Model, x: number, z0: number, z1: number, w: number, top: number, r = 0.055): void {
    m.slot('fabric').cushion([x, LEG, (z0 + z1) / 2], [w, top - LEG, z1 - z0], {r: Math.min(r, w * 0.45), crown: r < 0.05 ? 0.004 : 0.012, bulge: 0.006, div: [1, 2, 4], seg: 2});
}
/** An arm that ends in a roll turned outwards; it reaches down to the floor, like the cover over it. */
function rolledArm(m: Model, x: number, z0: number, z1: number, w: number, top: number, side: number): void {
    const s = m.slot('fabric'), r = w * 0.4, y = top - r, long = z1 - z0;
    s.cushion([x - side * 0.0225, 0.05, (z0 + z1) / 2], [w - 0.045, y - 0.05, long - 0.012], {r: 0.03, crown: 0.004, bulge: 0.004, div: [1, 2, 4], seg: 2});
    s.lathe([x + side * w * 0.1, y, z0 + 0.002], [[0, 0], [r * 0.8, 0], [r * 0.96, 0.012], [r, 0.035], [r, long - 0.045], [r * 0.95, long - 0.018], [r * 0.78, long - 0.004], [0, long - 0.004]], {seg: 28, tilt: -90, crease: 50});
}
/** The loose cover down to the floor, with a fold at the corners and between the seats. */
function skirt(m: Model, w: number, z0: number, z1: number, seats: number): void {
    const s = m.slot('fabric'), n = seats, each = w / n;
    for (let i = 0; i < n; i++) s.box([-w / 2 + each * (i + 0.5), 0.006, z1 - 0.012], [each - 0.006, LEG + 0.03, 0.012], {r: 0.004});
    for (const x of [-1, 1]) s.box([x * (w / 2 - 0.007), 0.006, (z0 + z1) / 2], [0.012, LEG + 0.03, z1 - z0 - 0.03], {r: 0.004});
    s.box([0, 0, (z0 + z1) / 2], [w - 0.06, LEG, z1 - z0 - 0.06], {r: 0});
}
/** A seat cushion between x0…x1 and z0…z1. */
function seat(m: Model, x0: number, x1: number, z0: number, z1: number): void {
    m.slot('fabric').cushion([(x0 + x1) / 2, SEAT - 0.17, (z0 + z1) / 2], [x1 - x0 - 0.004, 0.185, z1 - z0 - 0.004], {r: 0.045, crown: 0.022, bulge: 0.007});
}
/** A back cushion standing on the seat, leaning against a frame at z = 0 of its group. */
function backCushion(m: Model, x0: number, x1: number, h: number): void {
    m.slot('fabric').cushion([(x0 + x1) / 2, SEAT - 0.012, 0.17], [x1 - x0 - 0.006, (h - SEAT + 0.012) / Math.cos(0.17) - 0.02, 0.19], {
        tilt: 9.5, r: 0.07, crown: 0.028, bulge: 0.022, div: [4, 4, 1], seg: 2,
    });
}
function sofaLegs(m: Model, pts: P2[]): void {
    for (const [x, z] of pts) m.slot('legs').leg([x, LEG + 0.005, z], [x, 0, z], 0.017, 0.011);
}
/** The panel behind the cushions. */
function backFrame(m: Model, at: V3, size: V3): void {
    const along = size[0] > size[2];
    m.slot('fabric').cushion(at, size, {r: 0.05, crown: 0.006, bulge: 0.003, seg: 2, div: along ? [5, 1, 1] : [1, 1, 5]});
}

const sofaBody = (d: number, chaise: boolean): number => (chaise ? Math.min(DEEP, d - 0.3) : d);
const chaiseWidth = (inner: number): number => Math.min(0.95, inner * 0.48);

/** Straight, or with a recamiere on the right (mirrored for the left). */
function sofa(size: ItemSize, p: Params, seats: number, chaise = false): Model {
    const m = new Model(), {w, d, h} = size;
    const body = sofaBody(d, chaise), back = -d / 2, front = back + body;
    const arm = armWidth(p), x0 = -w / 2 + arm, x1 = w / 2 - arm, level = p.arms === 'level', rolled = p.arms === 'rolled';
    const armTop = level ? h - 0.004 : rolled ? Math.min(0.66, h - 0.12) : Math.min(0.6, h - 0.17);
    m.group({mirror: p.side === 'left'}, () => {
        const fab = m.slot('fabric'), lounge = chaise ? chaiseWidth(x1 - x0) : 0;
        fab.box([0, LEG, (back + front) / 2 + 0.02], [x1 - x0 + 0.04, FRAME + 0.01, body - 0.07], {r: 0.02});
        if (chaise) fab.box([x1 - lounge / 2, LEG, d / 4], [lounge - 0.01, FRAME + 0.01, d / 2 - 0.012], {r: 0.025});
        backFrame(m, [0, LEG, back + 0.07], [level ? w - 2 * arm : w - 0.02, h - (level ? 0.004 : 0.13) - LEG, 0.14]);
        for (const k of [-1, 1]) {
            if (rolled) rolledArm(m, k < 0 ? x0 - arm / 2 : x1 + arm / 2, back + 0.015, front - 0.005, arm, armTop, k);
            else sofaArm(m, k < 0 ? x0 - arm / 2 : x1 + arm / 2, back + (level ? 0.002 : 0.015), front - 0.005, arm, armTop, level ? 0.028 : 0.055);
        }
        const cuts = split(x0, x1 - lounge, seats);
        for (const [a, b] of cuts) seat(m, a, b, back + 0.13, front);
        if (chaise) seat(m, x1 - lounge, x1, back + 0.13, d / 2);
        // the part pulled out from below closes the corner
        if (chaise && p.bed) {
            const bw = x1 - lounge - x0;
            fab.box([x0 + bw / 2, 0.05, (front + d / 2) / 2], [bw - 0.012, 0.2, d / 2 - front - 0.014], {r: 0.015});
            seat(m, x0, x1 - lounge, front, d / 2);
        }
        m.group({at: [0, 0, back + 0.06]}, () => {
            for (const [a, b] of [...cuts, ...(chaise ? split(x1 - lounge, x1, 1) : [])]) {
                // a back that is one with the frame, as high as the arms
                if (level) fab.cushion([(a + b) / 2, SEAT - 0.03, 0.12], [b - a - 0.004, h - SEAT + 0.026, 0.19], {r: 0.045, crown: 0.006, bulge: 0.01, div: [4, 2, 1], seg: 2});
                else backCushion(m, a, b, h);
            }
        });
        if (p.pillows) {
            const s = m.slot('pillows'), z = back + 0.42, q = Math.min(0.4, h - SEAT);
            s.pillow([x0 + 0.24, SEAT + 0.005, z], [q, q, 0.14], {tilt: 25, turn: 14});
            if (seats > 2 || chaise) s.pillow([x1 - 0.28, SEAT + 0.005, z + 0.01], [0.48, q * 0.8, 0.13], {tilt: 26, turn: -8});
        }
        const i = 0.07;
        const feet: P2[] = [[-w / 2 + i, back + i], [w / 2 - i, back + i], [-w / 2 + i, front - i], [w / 2 - i, front - i]];
        if (chaise) feet.push([x1 - lounge + i, d / 2 - i], [x1 - i, d / 2 - i]);
        if (w > 1.9) feet.push([0, back + i], ...(chaise ? [] : [[0, front - i] as P2]));
        if (rolled) skirt(m, w - 0.09, back + 0.02, front - 0.004, seats);
        else sofaLegs(m, feet);
        if (rolled && chaise) sofaLegs(m, [[x1 - lounge + i, d / 2 - i], [x1 - i, d / 2 - i]]);
    });
    return m;
}
function sofaSymbol(size: ItemSize, p: Params, seats: number, chaise = false) {
    const {w, d} = size, side = mirrored(p), k = p.side === 'left' ? -1 : 1, body = sofaBody(d, chaise), back = -d / 2, front = back + body;
    const arm = armWidth(p), x0 = -w / 2 + arm, x1 = w / 2 - arm, lounge = chaise ? chaiseWidth(x1 - x0) : 0;
    const plan = new Plan();
    if (chaise) {
        plan.body(polyPath(side([[-w / 2, back], [w / 2, back], [w / 2, front], [x1, front], [x1, d / 2], [x1 - lounge, d / 2], [x1 - lounge, front], [-w / 2, front]])));
    } else plan.body(rectPath(0, 0, w, d, 0.05));
    for (const [a, b] of split(x0, x1 - lounge, seats)) plan.soft(rectPath(k * (a + b) / 2, back + (body + 0.24) / 2, b - a - 0.01, body - 0.28, 0.04));
    if (chaise) plan.soft(rectPath(k * (x1 - lounge / 2), back + (d + 0.24) / 2, lounge - 0.01, d - 0.28, 0.04));
    if (chaise && p.bed) {
        const bw = x1 - lounge - x0;
        plan.body(rectPath(k * (x0 + bw / 2), (front + d / 2) / 2, bw, d / 2 - front)).soft(rectPath(k * (x0 + bw / 2), (front + d / 2) / 2, bw - 0.03, d / 2 - front - 0.03, 0.04));
    }
    return plan.line(linePath(...side([[x0, back], [x0, front]])), linePath(...side([[x1, back], [x1, front]])),
        linePath(...side([[x0, back + 0.25], [x1, back + 0.25]]))).paths;
}

const SOFA_WORDS = ['sofa', 'couch', 'polster', 'wohnzimmer', 'settee'];
/** a loose cover belongs to the rolled arms */
const COVERED = ['hussensofa', 'landhaussofa', 'slipcover'];
function sofaType(id: string, de: string, en: string, w: number, seats: number, slots: SlotSpec[], sizes: NonNullable<ItemType['sizes']>): ItemType {
    return {
        id, name: {de, en}, category: 'living', flatpack: true, keywords: [...SOFA_WORDS, ...COVERED],
        size: {w, d: DEEP, h: 0.84}, sizes, min: {w: seats * 0.55 + 0.3, d: 0.8, h: 0.64}, max: {w: seats * 1.1 + 0.5, d: 1.2, h: 1.05},
        mount: 'floor', snapBack: true, surface: SEAT / 0.84, params: [armsParam, pillowsParam(true)], slots,
        build: (s, p) => sofa(s, p, seats).parts(),
        symbol: (s, p) => sofaSymbol(s, p, seats),
    };
}
function chaiseType(id: string, de: string, en: string, w: number, seats: number, slots: SlotSpec[], sizes: NonNullable<ItemType['sizes']>): ItemType {
    return {
        id, name: {de, en}, category: 'living', flatpack: true, keywords: [...SOFA_WORDS, 'recamiere', 'récamière', 'chaiselongue', 'chaise', 'ottomane', 'ecksofa', 'schlafsofa', 'schlafcouch', 'ecksofa mit schlaffunktion', 'sofa bed'],
        size: {w, d: 1.62, h: 0.84}, sizes, min: {w: seats * 0.55 + 0.9, d: 1.35, h: 0.7}, max: {w: seats * 1.1 + 1.5, d: 2.1, h: 1.05},
        mount: 'floor', snapBack: true, surface: SEAT / 0.84, params: [sideParam('Recamiere', 'Chaise'), armsParam, pulledParam, pillowsParam(true)], slots,
        build: (s, p) => sofa(s, p, seats, true).parts(),
        symbol: (s, p) => sofaSymbol(s, p, seats, true),
    };
}

/** L-shaped: the long side at the back, the short one on the right (mirrored for the left). */
function cornerLayout({w, d}: ItemSize, p: Params) {
    const arm = armWidth(p), back = -d / 2, right = w / 2, x0 = -w / 2 + arm, seam = right - DEEP, zs = back + DEEP, z1 = d / 2 - arm;
    return {
        arm, back, right, x0, seam, zs, z1,
        long: split(x0, seam, Math.max(1, Math.round((seam - x0) / 0.95))), short: split(zs, z1, Math.max(1, Math.round((z1 - zs) / 0.95))),
    };
}
function cornerSofa(size: ItemSize, p: Params): Model {
    const m = new Model(), {w, d, h} = size, {arm, back, right, x0, seam, zs, z1, long, short} = cornerLayout(size, p);
    const armTop = Math.min(0.6, h - 0.17), panel = h - 0.13 - LEG;
    m.group({mirror: p.side === 'left'}, () => {
        const fab = m.slot('fabric');
        fab.box([(x0 + right) / 2, LEG, back + DEEP / 2 + 0.02], [right - x0 - 0.03, FRAME + 0.01, DEEP - 0.07], {r: 0.02});
        fab.box([right - DEEP / 2 + 0.015, LEG, (zs + z1) / 2], [DEEP - 0.06, FRAME + 0.01, z1 - zs + 0.06], {r: 0.02});
        backFrame(m, [0, LEG, back + 0.07], [w - 0.01, panel, 0.14]);
        backFrame(m, [right - 0.07, LEG, 0], [0.14, panel, d - 0.01]);
        sofaArm(m, -w / 2 + arm / 2, back + 0.015, zs - 0.005, arm, armTop);
        m.group({at: [right - DEEP / 2, 0, d / 2 - arm / 2], turn: 90}, () => sofaArm(m, 0, -DEEP / 2 + 0.015, DEEP / 2 - 0.005, arm, armTop));
        for (const [a, b] of long) seat(m, a, b, back + 0.13, zs);
        seat(m, seam, right - 0.13, back + 0.13, zs);
        for (const [a, b] of short) seat(m, seam, right - 0.13, a, b);
        m.group({at: [0, 0, back + 0.06]}, () => {
            for (const [a, b] of long) backCushion(m, a, b, h);
            backCushion(m, seam, right - 0.3, h);
        });
        // the short side is the same thing turned: its x runs down the plan
        m.group({at: [right - 0.06, 0, 0], turn: 90}, () => {
            for (const [a, b] of short) backCushion(m, a, b, h);
            backCushion(m, back + 0.32, zs, h);
        });
        if (p.pillows) {
            const s = m.slot('pillows'), q = Math.min(0.4, h - SEAT);
            s.pillow([x0 + 0.24, SEAT + 0.005, back + 0.42], [q, q, 0.14], {tilt: 25, turn: 14});
            s.pillow([right - 0.52, SEAT + 0.005, back + 0.52], [q, q, 0.14], {tilt: 25, turn: 45});
        }
        const i = 0.07;
        sofaLegs(m, [[-w / 2 + i, back + i], [-w / 2 + i, zs - i], [0, back + i], [right - i, back + i], [right - i, d / 2 - i], [seam + i, d / 2 - i], [seam, zs - i]]);
    });
    return m;
}
function cornerSymbol(size: ItemSize, p: Params) {
    const {w, d} = size, {back, right, x0, seam, zs, z1, long, short} = cornerLayout(size, p), side = mirrored(p), k = p.side === 'left' ? -1 : 1;
    const plan = new Plan().body(polyPath(side([[-w / 2, back], [right, back], [right, d / 2], [seam, d / 2], [seam, zs], [-w / 2, zs]])));
    const mid = (DEEP - 0.25) / 2, deep = DEEP - 0.27;
    for (const [a, b] of long) plan.soft(rectPath(k * (a + b) / 2, zs - mid, b - a - 0.01, deep, 0.04));
    for (const [a, b] of [[back + 0.25, zs] as const, ...short]) plan.soft(rectPath(k * (seam + mid), (a + b) / 2, deep, b - a - 0.01, 0.04));
    return plan.line(linePath(...side([[x0, back], [x0, zs]])), linePath(...side([[seam, z1], [right, z1]]))).paths;
}

// ---- armchairs ----

/** A bucket: one bent shell with a loose seat cushion. */
function tubChair({w, d, h}: ItemSize): Model {
    const m = new Model(), fab = m.slot('fabric'), low = 0.17, wall = 0.075, lean = 0.055;
    // half an oval round the back, straight on to the front; the line runs from the right front round to the left one
    const [rx, rz] = [w / 2 - wall / 2, d / 2 - wall / 2];
    const ring = spline<P2>([[-1, 1], [-1, 0.35], [-0.93, -0.45], [-0.55, -0.93], [0, -1], [0.55, -0.93], [0.93, -0.45], [1, 0.35], [1, 1]], 4);
    fab.wrap(ring.map(([x, z]): P2 => [x * rx, z * rz]), {low: () => low, top: t => 0.56 + (h - 0.56) * Math.sin(Math.PI * t) ** 1.6, wall, lean});
    fab.extrude([0, low, 0.02], superOutline(w - 0.18, d - 0.12, 4), 0.1, {r: 0.03});
    fab.cushion([0, 0.25, 0.045], [w - 0.24, 0.19, d - 0.18], {r: 0.055, crown: 0.03, bulge: 0.012});
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('legs').leg([x * w * 0.3, low + 0.01, z * d * 0.3], [x * w * 0.38, 0, z * d * 0.38], 0.016, 0.01);
    return m;
}

/** Wooden frame with two loose cushions. */
function easyChair({w, d, h}: ItemSize): Model {
    const m = new Model(), frame = m.slot('legs'), fab = m.slot('fabric'), arm = 0.58;
    for (const s of [-1, 1]) {
        const x = s * (w / 2 - 0.026);
        frame.leg([x, arm - 0.015, d / 2 - 0.12], [x, 0, d / 2 - 0.05], 0.017, 0.012);
        frame.leg([x, arm - 0.035, -d / 2 + 0.24], [x, 0, -d / 2 + 0.03], 0.017, 0.012);
        const top = spline<P2>([[d / 2 - 0.02, -0.006], [d / 2 - 0.2, 0.006], [0, -0.002], [-d / 2 + 0.2, -0.026], [-d / 2 + 0.12, -0.034]], 4);
        frame.bar(top.map(([z, y]): V3 => [x, arm + y, z]), 0.052, 0.022, {r: 0.008, scale: t => 1 - 0.35 * t});
        frame.bar([[x, 0.3, d / 2 - 0.1], [x, 0.24, -d / 2 + 0.15]], 0.022, 0.045, {r: 0.005});
    }
    for (const [y, z] of [[0.3, d / 2 - 0.1], [0.25, -d / 2 + 0.2]] as const) frame.bar([[-w / 2 + 0.026, y, z], [w / 2 - 0.026, y, z]], 0.022, 0.04, {r: 0.005});
    const tilt = 19, len = (h - 0.26) / Math.cos(tilt * Math.PI / 180) - 0.02;
    m.group({at: [0, 0.26, -d / 2 + Math.sin(tilt * Math.PI / 180) * len + 0.02], tilt}, () => {
        for (const s of [-1, 1]) frame.bar([[s * (w / 2 - 0.09), 0, 0], [s * (w / 2 - 0.09), len, 0]], 0.028, 0.02, {r: 0.006});
        frame.slats([0, 0.14, 0], [w - 0.2, len - 0.15, 0.014], 5, 'y', {gap: 0.07, r: 0.005});
        fab.cushion([0, 0.1, 0.075], [w - 0.13, len - 0.12, 0.12], {r: 0.05, crown: 0.02, bulge: 0.014, div: [5, 5, 2]});
    });
    fab.cushion([0, 0.27, 0.05], [w - 0.11, 0.14, d - 0.24], {tilt: 5, r: 0.05, crown: 0.02, bulge: 0.012});
    return m;
}

// ---- chairs ----

const chairSymbol = (round: number) => ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0.01, w * 0.94, d - 0.02, round))
    .line(linePath([-w * 0.45, -d / 2 + 0.07], [w * 0.45, -d / 2 + 0.07])).paths;

/** Turned legs, an upholstered seat and a bent top rail that embraces the back. */
function woodChair({w, d, h}: ItemSize): Model {
    const m = new Model(), frame = m.slot('frame'), sy = 0.45, bx = w / 2 - 0.045, fx = w / 2 - 0.02;
    const [zf, zb] = [d / 2 - 0.035, -d / 2 + 0.085];
    for (const s of [-1, 1]) {
        frame.leg([s * fx, sy + 0.005, zf], [s * fx, 0, d / 2 - 0.02], 0.016, 0.011);
        frame.tube(spline<V3>([[s * bx, 0, -d / 2 + 0.02], [s * bx, 0.42, zb], [s * bx, h - 0.05, -d / 2 + 0.03]], 6), 0.0165,
            {scale: t => 0.72 + 0.38 * Math.sin(Math.PI * Math.min(1, t * 1.15)), sides: 10});
        frame.bar([[s * fx, sy - 0.045, zf], [s * bx, sy - 0.045, zb]], 0.018, 0.05, {r: 0.004});
    }
    for (const [z, x] of [[zf, fx], [zb, bx]] as const) frame.bar([[-x, sy - 0.045, z], [x, sy - 0.045, z]], 0.018, 0.05, {r: 0.004});
    // the top rail embraces the back
    const rail = spline<V3>([[-w / 2 + 0.012, h - 0.053, -d / 2 + 0.1], [-bx + 0.01, h - 0.05, -d / 2 + 0.034], [0, h - 0.046, -d / 2 + 0.012],
        [bx - 0.01, h - 0.05, -d / 2 + 0.034], [w / 2 - 0.012, h - 0.053, -d / 2 + 0.1]], 5);
    frame.bar(rail, 0.021, 0.092, {r: 0.009, scale: t => 0.6 + 0.4 * Math.max(0, Math.sin(Math.PI * t)) ** 0.6});
    m.slot('fabric').cushion([0, sy - 0.022, 0.025], [w - 0.02, 0.05, d - 0.1], {r: 0.02, crown: 0.012, bulge: 0.004, div: [5, 1, 5]});
    return m;
}

/**
 * A plastic shell that is folded more than moulded: a seat with low rims, a short bend with a slot across it, and a back as wide at its
 * top as the seat. It is screwed to two steel flats, and these lie across a frame of square wood.
 */
function shellChair({w, d, h}: ItemSize): Model {
    const m = new Model(), sy = 0.44, t = 0.007, lean = Math.tan(11 * RAD), zt = -d / 2 + 0.016, corner = 0.05, PER = 3;
    const back = (y: number): number => zt + (h - y) * lean, zb = back(sy), bars: P2[] = [[d / 2 - 0.155, sy - 0.004], [zb + 0.125, sy - 0.012]];
    // the middle line from the front edge to where the corners of the back begin, as [z, y]; the slot lies between the two points after the bend
    const ctl: P2[] = [
        [d / 2 - 0.004, sy - 0.034], [d / 2 - 0.022, sy - 0.007], [d / 2 - 0.07, sy + 0.003], ...bars, [zb + 0.066, sy - 0.007], [zb + 0.024, sy + 0.02],
        [back(sy + 0.068) + 0.002, sy + 0.068], [back(sy + 0.112), sy + 0.112], [back((sy + h) / 2 + 0.03), (sy + h) / 2 + 0.03], [back(h - corner), h - corner],
    ];
    const rows = spline<P2>(ctl, PER).map(([z, y]): V3 => [z, y, 0]), slot = 7 * PER;
    // the corners at the top are quarter circles
    for (let k = 1; k <= 4; k++) {
        const a = k / 4 * Math.PI / 2, y = h - corner + (corner - 0.003) * Math.sin(a);
        rows.push([back(y), y, corner * (1 - Math.cos(a))]);
    }
    const n = rows.length - 1, nu = 10, wide = w - 0.012;
    m.slot('shell').surface(nu, n, (u, v) => {
        const j = Math.round(v * n), [z, y, cut] = rows[j]!, s = 2 * u - 1, up = Math.max(0, Math.min(1, (y - sy - 0.015) / 0.09)), rim = Math.abs(s) ** 4;
        // the front corners are cut round too; the rims rise beside the seat and come forward beside the back
        const front = 0.035 * (1 - Math.sqrt(1 - Math.max(0, 1 - j / PER) ** 2));
        return [s * (wide / 2 - cut - front), y + (1 - up) * (0.005 * s * s + 0.028 * rim * Math.min(1, j / 4)), z + up * (0.012 * s * s + 0.04 * rim)];
    }, {thickness: t, open: (i, j) => j >= slot && j < slot + PER && i >= 2 && i < nu - 2});
    // the frame: two rails that fall to the back as the seat does, a leg at each end, the rear ones raked
    const x = w / 2 - 0.042, [[zf, yf], [zr, yr]] = bars as [P2, P2], under = (z: number): number => yr + (yf - yr) * (z - zr) / (zf - zr) - t - 0.005;
    const [z0, z1] = [d / 2 - 0.075, -d / 2 + 0.135], legs = m.slot('legs');
    for (const z of [zf, zr]) m.slot('metal').box([0, under(z), z], [2 * x + 0.026, 0.006, 0.032], {r: 0.0015});
    for (const s of [-1, 1]) {
        legs.bar([[s * x, under(z0 + 0.016) - 0.019, z0 + 0.016], [s * x, under(z1 - 0.016) - 0.019, z1 - 0.016]], 0.026, 0.04, {r: 0.003});
        legs.leg([s * x, under(z0) - 0.008, z0], [s * (x + 0.012), 0, d / 2 - 0.03], 0.013, 0.01, {square: true});
        legs.leg([s * x, under(z1) - 0.008, z1], [s * (x + 0.012), 0, -d / 2 + 0.024], 0.013, 0.01, {square: true});
    }
    return m;
}

/** Upholstered dining chair, its bent back running out into low arms. */
function softChair({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), fab = m.slot('fabric'), sy = 0.48, low = sy - 0.06, arms = p.arms === true, sweep = arms ? 112 : 62;
    fab.cushion([0, sy - 0.1, 0.03], [w - 0.07, 0.1, d - 0.09], {r: 0.04, crown: 0.02, bulge: 0.012});
    const line = Array.from({length: 23}, (_, i): P2 => {
        const a = (-90 + (i / 22 - 0.5) * 2 * sweep) * Math.PI / 180;
        return [Math.cos(a) * (w / 2 - 0.024), Math.sin(a) * (d / 2 - 0.024)];
    });
    fab.wrap(line, {wall: 0.048, lean: 0.045, low: () => low, top: t => {
        const end = Math.abs(2 * t - 1);
        return arms ? h - (h - low - 0.24) * Math.min(1, Math.max(0, end * 1.45 - 0.4)) ** 1.3 : h - 0.1 * end ** 3;
    }});
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('legs').leg([x * w * 0.33, sy - 0.09, z * d * 0.3 + 0.02], [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.02)], 0.012, 0.008);
    return m;
}

/**
 * Cantilever chair of one length of steel tube: two skids, up at the front and leaning in, back under the seat, and up again into a bow
 * that is the grip. Seat and back are pads of their own, laid on the tube.
 */
function cantilever({w, d, h}: ItemSize): Model {
    const m = new Model(), tube = m.slot('legs'), pad = m.slot('fabric'), r = 0.011, sy = 0.485, thick = 0.05, yu = sy - thick + 0.002 - r, tilt = 13;
    const x0 = w / 2 - r, x1 = w / 2 - 0.05, x2 = x1 - 0.035, z0 = -d / 2 + r, z1 = d / 2 - r, lean = Math.tan(tilt * RAD), at = (y: number): number => z0 + (h - r - y) * lean;
    // the front legs lean as the back does
    const half = (s: number): V3[] => [[s * x0, r, z0], [s * x0, r, z1], [s * x1, yu, z1 - (yu - r) * lean], [s * x1, yu, at(yu)], [s * x2, h - r, z0]];
    tube.tube(roundPath([...half(-1), ...half(1).reverse()], 0.06, 6), r, {sides: 10});
    for (const z of [z1 - (yu - r) * lean - 0.08, at(yu) + 0.09]) tube.tube([[-x1, yu, z], [x1, yu, z]], r * 0.9, {sides: 8});
    const sw = 2 * x1 + 0.07, back = at(yu) + 0.045;
    pad.cushion([0, yu + r - 0.002, (d / 2 - 0.02 + back) / 2], [sw, thick, d / 2 - 0.02 - back], {r: 0.02, crown: 0.01, bulge: 0.003, div: [4, 1, 4]});
    // the back pad leaves the bow free above it
    const ph = Math.min(0.3, (h - sy) * 0.6), low = h - 0.06 - ph, deep = 0.04;
    pad.cushion([0, low, at(low) + (r + deep / 2 - 0.003) / Math.cos(tilt * RAD)], [sw - 0.03, ph / Math.cos(tilt * RAD), deep], {tilt, r: 0.018, crown: 0.004, bulge: 0.004, div: [4, 4, 1]});
    return m;
}

function officeChair({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), sy = 0.48, base = m.slot('metal'), frame = m.slot('frame'), reach = Math.min(w, d) / 2 - 0.03;
    for (let i = 0; i < 5; i++) {
        const a = (90 + i * 72) * Math.PI / 180, [c, s] = [Math.cos(a) * reach, Math.sin(a) * reach];
        base.bar(spline<V3>([[c * 0.06, 0.115, s * 0.06], [c * 0.5, 0.1, s * 0.5], [c, 0.068, s]], 4), 0.045, 0.03, {r: 0.01, scale: t => 1 - 0.45 * t});
        m.group({at: [c, 0, s], turn: i * 72 + 20}, () => {
            for (const x of [-0.021, 0.005]) frame.cylinder([x, 0.029, 0], 0.029, 0.016, {roll: 90, edge: 0.005, seg: 10});
            frame.sphere([0, 0.036, 0], 0.017, {seg: 8});
        });
    }
    base.cylinder([0, 0.1, 0], 0.028, 0.14).cylinder([0, 0.23, 0], 0.016, 0.17);
    frame.box([0, sy - 0.1, -0.02], [0.2, 0.04, 0.26], {r: 0.012}).extrude([0, sy - 0.065, 0.03], superOutline(0.48, 0.46, 3.4), 0.03, {r: 0.01});
    m.slot('fabric').cushion([0, sy - 0.05, 0.03], [0.5, 0.075, 0.48], {r: 0.035, crown: 0.018, bulge: 0.006});
    // a mesh back in a frame, bent round the spine
    const low = sy + 0.08, back = -d / 2 + 0.065;
    const at = (s: number, t: number): V3 => [
        s * 0.23 * (1 - 0.2 * t ** 3) * (0.88 + 0.12 * Math.min(1, t * 4)), low + (h - 0.012 - low) * t,
        back + 0.07 * s * s + 0.05 * Math.sin(Math.PI * Math.min(1, (1 - t) * 1.25)) - 0.05 * t,
    ];
    m.slot('mesh', {doubleSided: true}).surface(10, 12, (u, v) => at(2 * u - 1, v));
    const rim: V3[] = [];
    for (let i = 0; i < 8; i++) rim.push(at(-1 + i / 4, 0));
    for (let i = 0; i < 8; i++) rim.push(at(1, i / 8));
    for (let i = 0; i < 8; i++) rim.push(at(1 - i / 4, 1));
    for (let i = 0; i < 8; i++) rim.push(at(-1, 1 - i / 8));
    frame.tube(rim, 0.012, {closed: true, sides: 8});
    const spine = (t: number): V3 => {
        const q = at(0, t);
        return [0, q[1], q[2] - 0.022];
    };
    frame.bar(spline<V3>([[0, sy - 0.08, -0.12], [0, sy - 0.055, back + 0.02], spine(0.12), spine(0.35), spine(0.62)], 4), 0.05, 0.022, {r: 0.008});
    frame.cushion([0, spine(0.22)[1], spine(0.28)[2] + 0.02], [0.32, 0.1, 0.03], {r: 0.014, crown: 0, bulge: 0.004, div: [3, 2, 1]});
    if (p.arms) for (const s of [-1, 1]) {
        const x = s * (w / 2 - 0.045);
        frame.tube(roundPath([[s * 0.16, sy - 0.085, 0], [x, sy - 0.085, 0], [x, sy + 0.19, -0.02]], 0.05), 0.014);
        frame.slab([x, sy + 0.185, 0.02], [0.09, 0.028, 0.26], {corner: 0.035, r: 0.01});
    }
    return m;
}

function barStool({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), back = p.back === true, sy = back ? h - 0.24 : h, legs = m.slot('legs'), fab = m.slot('fabric');
    const at = (x: number, z: number, y: number): V3 => {
        const k = 1 - y / sy, spread = (half: number, top: number) => top + (half - 0.012 - top) * k;
        return [x * spread(w / 2, w * 0.31), y, z * spread(d / 2, d * 0.3)];
    };
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [x, z] of corners) legs.leg(at(x, z, sy - 0.062), at(x, z, 0), 0.0105);
    legs.tube(corners.map(([x, z]) => at(x, z, 0.27)), 0.008, {closed: true});
    legs.extrude([0, sy - 0.074, 0], superOutline(w * 0.86, d * 0.84, 3), 0.014, {r: 0.003});
    fab.cushion([0, sy - 0.062, 0], [w * 0.92, 0.062, d * 0.9], {r: 0.024, crown: 0.012, bulge: 0.008, div: [4, 1, 4]});
    if (back) {
        const low = sy + 0.05;
        const line = Array.from({length: 17}, (_, i): P2 => {
            const a = (-90 + (i / 16 - 0.5) * 140) * Math.PI / 180;
            return [Math.cos(a) * (w / 2 - 0.016), Math.sin(a) * (d / 2 - 0.016)];
        });
        fab.wrap(line, {wall: 0.032, lean: 0.015, low: t => low + 0.03 * Math.abs(2 * t - 1) ** 2, top: t => h - (h - low) * 0.35 * Math.abs(2 * t - 1) ** 3});
        for (const x of [-1, 1]) legs.tube([[x * w * 0.2, sy - 0.045, -d * 0.32], [x * w * 0.22, sy + 0.1, -d * 0.42]], 0.008);
    }
    return m;
}

const chair = (o: Omit<ItemType, 'category' | 'mount'> & {category?: ItemType['category']}): ItemType =>
    ({category: 'dining', mount: 'floor', ...o, keywords: ['stuhl', 'chair', 'sitz', ...(o.keywords ?? [])]});
const armsSwitch: ParamSpec = {id: 'arms', label: {de: 'Armlehnen', en: 'Arms'}, type: 'boolean', default: true};

export const seating: ItemType[] = [
    sofaType('sofa-2', 'Sofa, Zweisitzer', 'Sofa, two-seater', 1.72, 2, [cover(fabric('#7f8c84')), pillowSlot(fabric('#d8cdb9')), legSlot(wood())],
        [sofaSize(1.72, DEEP, 0.84, {arms: 'soft'}), sofaSize(1.77, 0.88, 0.66, {arms: 'level', pillows: false}), sofaSize(1.79, 0.88, 0.88, {arms: 'rolled'}), sofaSize(1.9, 0.95, 0.83, {arms: 'wide'})]),
    sofaType('sofa-3', 'Sofa, Dreisitzer', 'Sofa, three-seater', 2.3, 3, [cover(fabric('#b8b0a3')), pillowSlot(fabric('#a65f3e')), legSlot(wood())],
        [sofaSize(2.3, DEEP, 0.84, {arms: 'soft'}), sofaSize(2.18, 0.88, 0.88, {arms: 'rolled'}), sofaSize(2.27, 0.95, 0.83, {arms: 'wide'})]),
    chaiseType('sofa-2-chaise', 'Zweisitzer mit Recamiere', 'Two-seater with chaise', 2.3, 1, [cover(fabric('#64727e')), pillowSlot(fabric('#d9d2c4')), legSlot(BLACK)],
        [sofaSize(2.3, 1.62, 0.84, {bed: false}), {label: {de: '230 × 151 × 86, Sofa', en: '230 × 151 × 86, sofa'}, size: {w: 2.3, d: 1.51, h: 0.86}, params: {bed: false}},
            {label: {de: '230 × 151 × 86, Bett', en: '230 × 151 × 86, bed'}, size: {w: 2.3, d: 1.51, h: 0.86}, params: {bed: true}}]),
    chaiseType('sofa-3-chaise', 'Dreisitzer mit Recamiere', 'Three-seater with chaise', 2.96, 2, [cover(fabric('#cbc4b7')), pillowSlot(fabric('#5f6f63')), legSlot(BLACK)], [sofaSize(2.96, 1.62, 0.84), sofaSize(2.85, 1.51, 0.83, {arms: 'slim'})]),
    {
        id: 'sofa-corner', name: {de: 'Ecksofa', en: 'Corner sofa'}, category: 'living', keywords: [...SOFA_WORDS, 'eckcouch', 'wohnlandschaft', 'sectional'],
        size: {w: 2.75, d: 2.2, h: 0.84}, min: {w: 2, d: 1.75, h: 0.7}, max: {w: 4, d: 3.6, h: 1.05}, mount: 'floor', snapBack: true, surface: SEAT / 0.84,
        params: [sideParam('Kurze Seite', 'Short side'), armsParam, pillowsParam(true)],
        slots: [cover(fabric('#8d8a85')), pillowSlot(fabric('#c9a45c')), legSlot(BLACK)],
        build: (s, p) => cornerSofa(s, p).parts(), symbol: cornerSymbol,
    },
    {
        id: 'armchair', name: {de: 'Sessel', en: 'Armchair'}, category: 'living', keywords: ['sessel', 'polstersessel', 'armchair', 'einsitzer'],
        size: {w: 0.98, d: 0.92, h: 0.84}, min: {w: 0.8, d: 0.8, h: 0.7}, max: {w: 1.3, d: 1.1, h: 1.05}, mount: 'floor', surface: SEAT / 0.84,
        params: [armsParam, pillowsParam(false)], slots: [cover(fabric('#b8b0a3')), pillowSlot(fabric('#a65f3e')), legSlot(wood())],
        build: (s, p) => sofa(s, p, 1).parts(), symbol: (s, p) => sofaSymbol(s, p, 1),
    },
    {
        id: 'armchair-shell', name: {de: 'Schalensessel', en: 'Tub chair'}, category: 'living', keywords: ['sessel', 'cocktailsessel', 'loungesessel', 'tub chair', 'club'],
        size: {w: 0.78, d: 0.76, h: 0.78}, min: {w: 0.65, d: 0.65, h: 0.7}, max: {w: 0.95, d: 0.9, h: 0.95}, mount: 'floor',
        slots: [cover(fabric('#56695c', 'velvet')), legSlot(wood('walnut'))],
        build: s => tubChair(s).parts(),
        symbol: ({w, d}) => new Plan().body(`M${-w / 2} ${d / 2}V0A${w / 2} ${d / 2} 0 0 1 ${w / 2} 0V${d / 2}z`).soft(rectPath(0, 0.045, w - 0.24, d - 0.18, 0.14)).paths,
    },
    {
        id: 'armchair-wood', name: {de: 'Sessel mit Holzgestell', en: 'Easy chair, wooden frame'}, category: 'living', modern: true, keywords: ['sessel', 'loungesessel', 'easy chair', 'holz'],
        size: {w: 0.7, d: 0.8, h: 0.8}, min: {w: 0.6, d: 0.7, h: 0.72}, max: {w: 0.9, d: 0.95, h: 1.05}, mount: 'floor',
        slots: [cover(fabric('#d8d0c2')), {id: 'legs', label: {de: 'Gestell', en: 'Frame'}, finish: wood('walnut')}],
        build: s => easyChair(s).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.04)).soft(rectPath(0, 0.06, w - 0.1, d - 0.18, 0.05))
            .line(linePath([-w / 2 + 0.05, -d / 2 + 0.2], [w / 2 - 0.05, -d / 2 + 0.2])).paths,
    },
    {
        id: 'pouf', name: {de: 'Pouf', en: 'Pouf'}, category: 'living', keywords: ['pouf', 'puff', 'hocker', 'sitzhocker', 'fußhocker'],
        size: {w: 0.55, d: 0.55, h: 0.38}, min: {w: 0.35, d: 0.35, h: 0.25}, max: {w: 1.2, d: 1.2, h: 0.5}, mount: 'floor', surface: 1,
        slots: [{id: 'fabric', label: {de: 'Bezug', en: 'Cover'}, finish: leather('#94562f')}],
        build: ({w, d, h}) => {
            const m = new Model(), s = m.slot('fabric'), top = h - 0.005;
            const profile = spline<P2>([[0, 0], [w * 0.36, 0], [w * 0.47, h * 0.2], [w / 2 - 0.006, h * 0.5], [w * 0.47, h * 0.82], [w * 0.36, h * 0.965], [w * 0.15, top], [0, top - 0.004]], 3)
                .map(([r, y]): P2 => [Math.max(0, r), Math.max(0, y)]);
            s.lathe([0, 0, 0], profile, {seg: 36, squash: d / w, crease: 60});
            const seam = profile.filter(([r], i) => r > w * 0.045 && i > 3);
            for (let i = 0; i < 8; i++) {
                const a = i * Math.PI / 4;
                s.tube(seam.map(([r, y]): V3 => [Math.cos(a) * r, y, Math.sin(a) * r * d / w]), 0.0035, {caps: false});
            }
            s.cylinder([0, top - 0.007, 0], w * 0.06, 0.012, {squash: d / w, edge: 0.004});
            return m.parts();
        },
        symbol: ({w, d}) => {
            const plan = new Plan().body(ellipsePath(0, 0, w / 2, d / 2));
            for (let i = 0; i < 4; i++) {
                const [c, s] = [Math.cos(i * Math.PI / 4) * w / 2, Math.sin(i * Math.PI / 4) * d / 2];
                plan.line(linePath([-c, -s], [c, s]));
            }
            return plan.paths;
        },
    },
    {
        id: 'ottoman', name: {de: 'Polsterhocker', en: 'Ottoman'}, category: 'living', flatpack: true, sizes: [sofaSize(0.6, 0.4, 0.44), sofaSize(0.8, 0.6, 0.43)], keywords: ['hocker', 'fußhocker', 'ottoman'],
        size: {w: 0.8, d: 0.6, h: 0.43}, min: {w: 0.4, d: 0.4, h: 0.35}, max: {w: 1.6, d: 1.2, h: 0.5}, mount: 'floor', surface: 1,
        slots: [cover(fabric('#b8b0a3')), legSlot(wood())],
        build: ({w, d, h}) => {
            const m = new Model();
            m.slot('fabric').box([0, LEG, 0], [w - 0.02, h - LEG - 0.15, d - 0.02], {r: 0.02}).cushion([0, h - 0.17, 0], [w, 0.17, d], {r: 0.045, crown: 0.02, bulge: 0.007});
            sofaLegs(m, [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [x! * (w / 2 - 0.06), z! * (d / 2 - 0.06)]));
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.05)).soft(rectPath(0, 0, w - 0.08, d - 0.08, 0.04)).paths,
    },
    chair({
        id: 'chair-wood', name: {de: 'Holzstuhl', en: 'Wooden chair'}, keywords: ['esszimmerstuhl', 'küchenstuhl', 'dining'], modern: true,
        size: {w: 0.5, d: 0.5, h: 0.78}, min: {w: 0.42, d: 0.42, h: 0.7}, max: {w: 0.62, d: 0.6, h: 1},
        slots: [{id: 'frame', label: {de: 'Gestell', en: 'Frame'}, finish: wood()}, {id: 'fabric', label: {de: 'Sitz', en: 'Seat'}, finish: leather('#46301f')}],
        build: s => woodChair(s).parts(), symbol: chairSymbol(0.05),
    }),
    chair({
        id: 'chair-shell', name: {de: 'Schalenstuhl', en: 'Shell chair'}, keywords: ['esszimmerstuhl', 'kunststoffstuhl', 'dining'],
        size: {w: 0.48, d: 0.53, h: 0.82}, min: {w: 0.42, d: 0.46, h: 0.74}, max: {w: 0.6, d: 0.62, h: 0.95},
        slots: [{id: 'shell', label: {de: 'Schale', en: 'Shell'}, finish: plastic('#e9e7e2')}, legSlot(wood('beech')), {id: 'metal', label: {de: 'Sitzträger', en: 'Seat supports'}, finish: BLACK}],
        build: s => shellChair(s).parts(), symbol: chairSymbol(0.05),
    }),
    chair({
        id: 'chair-soft', name: {de: 'Polsterstuhl', en: 'Upholstered chair'}, keywords: ['esszimmerstuhl', 'armlehnstuhl', 'dining', 'polster'],
        size: {w: 0.57, d: 0.58, h: 0.82}, min: {w: 0.46, d: 0.48, h: 0.75}, max: {w: 0.7, d: 0.7, h: 1}, params: [armsSwitch],
        slots: [cover(fabric('#8a6f5a', 'velvet')), legSlot(BLACK)],
        build: (s, p) => softChair(s, p).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, w * 0.36)).soft(rectPath(0, 0.04, w - 0.14, d - 0.14, 0.14)).paths,
    }),
    chair({
        id: 'chair-cantilever', name: {de: 'Freischwinger', en: 'Cantilever chair'}, keywords: ['esszimmerstuhl', 'schwingstuhl', 'stahlrohr', 'dining'],
        size: {w: 0.48, d: 0.58, h: 0.84}, min: {w: 0.42, d: 0.5, h: 0.75}, max: {w: 0.6, d: 0.68, h: 1.05},
        slots: [{id: 'fabric', label: {de: 'Bespannung', en: 'Cover'}, finish: leather('#262524')}, {id: 'legs', label: {de: 'Gestell', en: 'Frame'}, finish: metal('chrome')}],
        build: s => cantilever(s).parts(), symbol: chairSymbol(0.03),
    }),
    chair({
        id: 'chair-office', category: 'office', name: {de: 'Bürostuhl', en: 'Office chair'}, keywords: ['drehstuhl', 'schreibtischstuhl', 'swivel'],
        size: {w: 0.66, d: 0.66, h: 1.02}, min: {w: 0.6, d: 0.6, h: 0.9}, max: {w: 0.75, d: 0.75, h: 1.25}, params: [armsSwitch],
        slots: [
            cover(fabric('#4a4d52')), {id: 'mesh', label: {de: 'Rückennetz', en: 'Mesh back'}, finish: fabric('#5b5f66', 'coarse')},
            {id: 'frame', label: {de: 'Kunststoff', en: 'Plastic'}, finish: plastic('#2a2b2e', 'matt')}, {id: 'metal', label: {de: 'Fußkreuz', en: 'Base'}, finish: metal('aluminium')},
        ],
        build: (s, p) => officeChair(s, p).parts(),
        symbol: ({w, d}) => {
            const plan = new Plan();
            for (let i = 0; i < 5; i++) plan.line(linePath([0, 0], [Math.cos((90 + i * 72) * Math.PI / 180) * w / 2, Math.sin((90 + i * 72) * Math.PI / 180) * d / 2]));
            return plan.body(rectPath(0, 0.03, 0.5, 0.48, 0.12)).line(arcPath(0, 0.12, d * 0.6, 235, 305)).paths;
        },
    }),
    chair({
        id: 'bar-stool', name: {de: 'Barhocker', en: 'Bar stool'}, keywords: ['tresenhocker', 'barstuhl', 'theke', 'stool'],
        size: {w: 0.44, d: 0.44, h: 0.89}, min: {w: 0.36, d: 0.36, h: 0.6}, max: {w: 0.55, d: 0.55, h: 1.1},
        params: [{id: 'back', label: {de: 'Lehne', en: 'Backrest'}, type: 'boolean', default: true}],
        slots: [cover(leather('#94562f')), legSlot(BLACK)],
        build: (s, p) => barStool(s, p).parts(),
        symbol: ({w, d}) => new Plan().line(rectPath(0, 0, w, d, 0.02)).body(rectPath(0, 0, w * 0.9, d * 0.88, 0.12)).paths,
    }),
    {
        id: 'stool', name: {de: 'Hocker', en: 'Stool'}, category: 'dining', keywords: ['hocker', 'stool', 'schemel', 'holzhocker'],
        size: {w: 0.38, d: 0.38, h: 0.45}, min: {w: 0.28, d: 0.28, h: 0.3}, max: {w: 0.5, d: 0.5, h: 0.7}, mount: 'floor', surface: 1,
        slots: [{id: 'seat', label: {de: 'Sitz', en: 'Seat'}, finish: wood()}, legSlot(wood())],
        build: ({w, d, h}) => {
            const m = new Model(), legs = m.slot('legs');
            m.slot('seat').extrude([0, h - 0.03, 0], ellipseOutline(w * 0.46, d * 0.46), 0.03, {r: 0.01});
            const at = (x: number, z: number, y: number): V3 => {
                const k = 1 - y / h, spread = (s: number) => s * 0.23 + (s / 2 - 0.012 - s * 0.23) * k;
                return [x * spread(w), y, z * spread(d)];
            };
            for (const x of [-1, 1]) for (const z of [-1, 1]) legs.leg(at(x, z, h - 0.025), at(x, z, 0), 0.0165, 0.011);
            for (const s of [-1, 1]) legs.tube([at(-1, s, 0.16), at(1, s, 0.16)], 0.008).tube([at(s, -1, 0.2), at(s, 1, 0.2)], 0.008);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w * 0.46, d * 0.46)).paths,
    },
    {
        id: 'bench', name: {de: 'Sitzbank', en: 'Bench'}, category: 'dining', keywords: ['bank', 'esszimmerbank', 'bench', 'garderobenbank'],
        size: {w: 1.5, d: 0.38, h: 0.46}, min: {w: 0.7, d: 0.28, h: 0.35}, max: {w: 2.8, d: 0.55, h: 0.55}, mount: 'floor', surface: 1,
        params: [{id: 'cushion', label: {de: 'Polster', en: 'Cushion'}, type: 'boolean', default: false}],
        slots: [{id: 'seat', label: {de: 'Holz', en: 'Wood'}, finish: wood()}, legSlot(BLACK), cover(fabric('#b8b0a3'))],
        build: ({w, d, h}, p) => {
            const m = new Model(), top = p.cushion ? h - 0.045 : h, x1 = w / 2 - 0.16, z = d / 2 - 0.03;
            m.slot('seat').slab([0, top - 0.035, 0], [w, 0.035, d], {corner: 0.015, r: 0.005});
            for (const x of [-x1, x1]) m.slot('legs').bar(roundPath([[x, top - 0.043, -z], [x, 0.008, -z], [x, 0.008, z], [x, top - 0.043, z]], 0.012, 3, true), 0.05, 0.016, {closed: true, r: 0.003});
            m.slot('legs').bar([[-x1, top - 0.06, 0], [x1, top - 0.06, 0]], 0.04, 0.02, {r: 0.003});
            if (p.cushion) m.slot('fabric').cushion([0, top, 0], [w - 0.01, 0.045, d - 0.01], {r: 0.018, crown: 0.01, bulge: 0.003});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).paths,
    },
];

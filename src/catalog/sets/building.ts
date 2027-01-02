// What is built onto a house and belongs to its outside: chimney, awning, glazed porch and terrace roof, dish and aerial; and the plain
// block and cylinder for every shape the catalogue has no piece for. General types of our own, none after a maker's product.
import {MeshBuilder, type V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipseOutline, ellipsePath, fabric, linePath, metal, painted, plain, plastic, rectPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][], def = options[0]![0]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: def, options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const amount = (id: string, de: string, en: string, def: number, min: number, max: number, step: number, unit: 'm' | '°' | '%' | '' = ''): ParamSpec => ({id, label: {de, en}, type: 'number', default: def, min, max, step, unit});
const SHARP = {r: 0};
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const span = (s: ItemSize, min: Partial<ItemSize>, max: Partial<ItemSize>): Pick<ItemType, 'size' | 'min' | 'max'> => ({size: s, min, max});
/** places from a to b, both ends included, no further apart than `most` */
const spread = (a: number, b: number, most: number): number[] => { const n = Math.max(1, Math.ceil((b - a) / most - 1e-6)); return range(n + 1).map(i => a + ((b - a) * i) / n); };
const deg = (v: number): {de: string; en: string} => ({de: `${v.toFixed(1).replace('.', ',')}°`, en: `${v.toFixed(1)}°`});
const ZINC: Finish = {material: 'metal', color: '#8f979c'};
const WHITE = painted('#f1f1ee');
const SOOT: Finish = {material: 'paint', color: '#121212'};

// ---- block and cylinder ----

const FACES: [id: string, de: string, en: string][] = [['front', 'Vorn', 'Front'], ['back', 'Hinten', 'Back'], ['left', 'Links', 'Left'], ['right', 'Rechts', 'Right'], ['top', 'Oben', 'Top'], ['bottom', 'Unten', 'Bottom']];
/** Six faces, each a slot of its own; the texture begins at the lower left corner of each, in metres. */
function block({w, d, h}: ItemSize): Model {
    const m = new Model(), x = w / 2, z = d / 2;
    const face = (id: string, pts: V3[], normal: V3): void => { const b = new MeshBuilder(); b.polygon(pts, {normal, uvOrigin: pts[0]!}); m.slot(id).add(b.build()); };
    face('front', [[-x, 0, z], [x, 0, z], [x, h, z], [-x, h, z]], [0, 0, 1]);
    face('back', [[x, 0, -z], [-x, 0, -z], [-x, h, -z], [x, h, -z]], [0, 0, -1]);
    face('right', [[x, 0, z], [x, 0, -z], [x, h, -z], [x, h, z]], [1, 0, 0]);
    face('left', [[-x, 0, -z], [-x, 0, z], [-x, h, z], [-x, h, -z]], [-1, 0, 0]);
    face('top', [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]], [0, 1, 0]);
    face('bottom', [[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]], [0, -1, 0]);
    return m;
}
function cylinder({w, d, h}: ItemSize): Model {
    const m = new Model(), seg = 32, ring = ellipseOutline(w / 2, d / 2, seg);
    m.slot('side').lathe([0, 0, 0], [[w / 2, 0], [w / 2, h]], {seg, squash: d / w});
    for (const [id, y, n] of [['top', h, 1], ['bottom', 0, -1]] as const) {
        const b = new MeshBuilder();
        b.polygon(ring.map(([px, pz]): V3 => [px, y, pz]), {normal: [0, n, 0]});
        m.slot(id).add(b.build());
    }
    return m;
}

// ---- chimney ----

const CROWN = 0.06;
/** what stands above the masonry: the crown, and the pots, the plate or the hood on it */
const headOf = ({w}: ItemSize, p: Params): number => CROWN + (p.cap === 'plate' ? 0.155 : p.cap === 'hood' ? 0.09 + Math.min(0.16, w * 0.28) : 0.1);
function chimney(s: ItemSize, p: Params): Model {
    const {w, d, h} = s, m = new Model(), hb = Math.max(0.02, h - headOf(s, p)), n = Number(p.flues), top = hb + CROWN;
    const body = new MeshBuilder();
    body.box([-w / 2, 0, -d / 2], [w / 2, hb, d / 2]);
    m.slot('body').add(body.build());
    m.slot('cap').box([0, hb, 0], [w + 0.05, CROWN, d + 0.05], {r: 0.008});
    const r = Math.max(0.03, Math.min(0.085, (w - 0.06) / (2 * n) - 0.012, d / 2 - 0.05)), up = p.cap === 'none' ? 0.1 : 0.05;
    for (const i of range(n)) {
        const x = (i - (n - 1) / 2) * ((w - 0.06) / n);
        m.slot('flue').lathe([x, top, 0], [[r, 0], [r, up], [r - 0.014, up], [r - 0.014, 0]], {seg: 16});
        m.slot('soot', {finish: SOOT}).cylinder([x, top + up - 0.025, 0], r - 0.013, 0.004, {seg: 16});
    }
    if (p.cap === 'plate') {
        for (const a of [-1, 1]) for (const b of [-1, 1]) m.slot('hood').box([a * (w / 2 - 0.035), top, b * (d / 2 - 0.035)], [0.02, 0.14, 0.02], SHARP);
        m.slot('hood').box([0, top + 0.14, 0], [w + 0.04, 0.015, d + 0.04], {r: 0.004});
    } else if (p.cap === 'hood') {
        const rise = h - top - 0.09, a = w / 2 + 0.02, t = 0.012;
        for (const x of [-1, 1]) for (const b of [-1, 1]) m.slot('hood').box([x * (w / 2 - 0.035), top, b * (d / 2 - 0.035)], [0.02, 0.095, 0.02], SHARP);
        m.slot('hood').extrude([0, top + 0.09, 0], [[-a, 0], [-a + t * 1.6, 0], [0, rise - t], [a - t * 1.6, 0], [a, 0], [0, rise]], d + 0.04, {axis: 'z'});
    }
    return m;
}

// ---- awning ----

const CASE = {h: 0.15, d: 0.2}, BAR = 0.06;
/** How an awning of this size falls: the valance's height, the way of the front bar from the case to where it is when all is out, and the slope. */
function fall({d, h}: ItemSize, p: Params): {valance: number; from: P2; to: P2; slope: number} {
    const valance = p.valance === 'none' ? 0 : Math.min(0.22, h * 0.3);
    // [z, y] of the bar's middle
    const from: P2 = [-d / 2 + 0.03 + CASE.d + 0.03, h - CASE.h / 2 - 0.02], to: P2 = [d / 2 - 0.03, valance + BAR / 2];
    return {valance, from, to, slope: (Math.atan2(from[1] - to[1], to[0] - from[0]) * 180) / Math.PI};
}
/** The folding arms: shoulder under the case, hand at the bar, the elbow goes towards the middle as the bar comes in. Each arm hangs a little lower than the one before, so folded they lie one below the other. */
function awningArms(s: ItemSize, p: Params): {shoulder: V3; hand: V3; elbow: V3; length: number}[] {
    const {w, d, h} = s, {from, to} = fall(s, p), sy = h - CASE.h - 0.03, sz = -d / 2 + 0.03 + CASE.d - 0.05;
    const length = Math.hypot(to[0] - 0.03 - sz, to[1] - 0.005 - sy) / 2 + 0.015;
    return (w > 5 ? [-1, 0, 1] : [-1, 1]).map((a, k) => ({shoulder: [a * (w / 2 - 0.2), sy - k * 0.034, sz], hand: [a * (w / 2 - 0.2), from[1] - 0.005 - k * 0.034, from[0] - 0.03], elbow: [a > 0 ? -1 : 1, 0, 0], length}));
}
/** Its upper side when it is all out: the case, then the cloth down to the bar. */
function awningTop(s: ItemSize, p: Params): (z: number) => number {
    const {from, to} = fall(s, p);
    return z => (z <= -s.d / 2 + 0.03 + CASE.d ? s.h : from[1] + BAR / 2 + 0.01 + Math.min(1, Math.max(0, (z - from[0]) / (to[0] - from[0]))) * (to[1] - from[1]));
}
const out = (p: Params): number => Math.min(1, Math.max(0, Number(p.extension) / 100));
/**
 * Case and brackets stand still. The front bar with the valance slides out (`slide`, drawn in; its state is how far it is out), the cloth is drawn all out and rolls up
 * at the case (`roll`; its state is how far it is rolled IN), and the arms are drawn as they stand: who moves the awning turns their halves (`limb`).
 */
function awning(s: ItemSize, p: Params): Model {
    const {w, d, h} = s, m = new Model(), f = m.slot('frame'), {valance, from, to} = fall(s, p), e = out(p), back = -d / 2;
    f.box([0, h - CASE.h, back + 0.03 + CASE.d / 2], [w, CASE.h, CASE.d], {r: 0.03, seg: 3});
    for (const x of spread(-w / 2 + 0.25, w / 2 - 0.25, 2.4)) f.box([x, h - CASE.h - 0.04, back + 0.02], [0.08, CASE.h + 0.04, 0.04], SHARP);
    const travel: V3 = [0, to[1] - from[1], to[0] - from[0]], slides = {motion: {type: 'slide' as const, by: travel}, pivot: [0, from[1], from[0]] as V3, state: e};
    m.slot('frame', slides).box([0, from[1] - BAR / 2, from[0]], [w, BAR, 0.05], {r: 0.012, seg: 2});
    // the cloth and its valance, strip by strip: every second one is the other colour. The cloth begins where the bar is when it is in, so its front edge stays on the bar all the way
    const cw = w - 0.06, sw = Number(p.stripes), odd = (k: number): number => (k % 2 ? k : k + 1), n = sw > 0.01 ? Math.max(3, odd(Math.round(cw / sw))) : 1, each = cw / n;
    const top = BAR / 2 + 0.002, z0 = from[0], y0 = from[1] + top, z1 = to[0], y1 = to[1] + top, len = Math.hypot(z1 - z0, y1 - y0);
    const rolls = {doubleSided: true, motion: {type: 'roll' as const, by: [0, y0 - y1, z0 - z1] as V3}, pivot: [0, y0, z0] as V3, state: 1 - e};
    const lobes = Math.max(1, Math.round(each / 0.28)), vy = from[1] - BAR / 2 + 0.01;
    for (const i of range(n)) {
        const slot = i % 2 ? 'stripe' : 'cloth', xa = -cw / 2 + i * each;
        m.slot(slot, rolls).surface(1, 4, (u, v) => [xa + u * each, y0 + (y1 - y0) * v - Math.sin(v * Math.PI) * len * 0.008, z0 + (z1 - z0) * v]);
        if (valance > 0) m.slot(slot, {doubleSided: true, ...slides}).surface(lobes * (p.valance === 'wavy' ? 6 : 1), 1, (u, v) => [xa + u * each, vy - (1 - v) * (valance - (p.valance === 'wavy' ? 0.3 * valance * (1 - Math.abs(Math.sin(u * lobes * Math.PI))) : 0)), from[0] + 0.027]);
    }
    awningArms(s, p).forEach((arm, k) => {
        const S = arm.shoulder, H: V3 = [arm.hand[0] + travel[0] * e, arm.hand[1] + travel[1] * e, arm.hand[2] + travel[2] * e], far = Math.hypot(H[1] - S[1], H[2] - S[2]);
        // narrower than its arms are long: the elbow stays inside the width
        const off = Math.min(Math.sqrt(Math.max(0, arm.length ** 2 - (far / 2) ** 2)), S[0] ? w - 0.4 : w / 2 - 0.15), E: V3 = [S[0] + arm.elbow[0] * off, (S[1] + H[1]) / 2, (S[2] + H[2]) / 2];
        m.slot('frame', {limb: {arm: k, half: 0}, pivot: S}).bar([S, E], 0.05, 0.03);
        m.slot('frame', {limb: {arm: k, half: 1}, pivot: E}).bar([E, H], 0.045, 0.028).cylinder([E[0], E[1] - 0.02, E[2]], 0.028, 0.04, {seg: 10});
    });
    return m;
}

// ---- lean-to: glazed porch, terrace roof ----

/**
 * Slim profiles against a wall at its back: posts, a roof of glass or of a closed panel that falls to the front, and glazing between the posts where a side has some.
 * `wide`: a terrace roof, with stronger profiles and posts along its front.
 */
function leanTo({w, d, h}: ItemSize, p: Params, wide: boolean): Model {
    const m = new Model(), f = m.slot('frame'), glass = m.slot('glass', {glass: true}), solid = m.slot('panel');
    const T = wide ? 0.09 : 0.05, RH = wide ? 0.11 : 0.06, z0 = -d / 2, z1 = d / 2, k = Math.tan((Number(p.pitch) * Math.PI) / 180), X = w / 2 - T / 2;
    // the underside of the roof's glass
    const roofY = (z: number): number => h - 0.012 - (z - z0) * k, under = (z: number): number => roofY(z) - RH, yF = roofY(z1) - RH - 0.02, panel = Math.min(Number(p.panel), yF - 0.4);
    const sides = [...(p.left ? [-1] : []), ...(p.right ? [1] : [])], front = String(p.front);
    // the roof may stand out over the frame: it goes on falling to the front, and its edge profiles go with it
    const oL = Number(p.overLeft) || 0, oR = Number(p.overRight) || 0, oF = Number(p.overFront) || 0, mid = (oR - oL) / 2, wide2 = w + oL + oR, zE = z1 + oF;
    const rafters = [...spread(-X, X, wide ? 0.9 : 0.7), ...(oL > 0.05 ? [-X - oL] : []), ...(oR > 0.05 ? [X + oR] : [])];
    for (const x of rafters) f.bar([[x, roofY(z0) - RH / 2, z0 + 0.002], [x, roofY(zE) - RH / 2, zE - 0.002]], T, RH);
    f.box([mid, under(z0 + T) - 0.02, z0 + T / 2], [wide2 - 2 * T, RH + 0.02, T], SHARP).box([0, yF, z1 - T / 2], [w, RH + 0.02, T], SHARP);
    // the edge at the front of the roof, like a gutter: with no overhang it is the frame's own front beam
    if (oL + oR + oF > 0) f.box([mid, roofY(zE) - RH - 0.02, zE - T / 2], [wide2, RH + 0.02, T], SHARP);
    // a closed roof is a slot of its own, so the glass of a piece that had one comes back as it was
    (p.roof === 'solid' ? m.slot('cover') : m.slot('roof', {glass: true})).bar([[mid, roofY(z0) + 0.006, z0], [mid, roofY(zE) + 0.006, zE]], wide2 - 0.01, 0.012);
    for (const x of spread(-X, X, wide ? 3.6 : 99)) f.box([x, 0, z1 - T / 2], [T, yF, T], SHARP);
    for (const a of sides) f.box([a * X, 0, z0 + T / 2], [T, under(z0 + T / 2), T], SHARP);
    // one glazed stretch between two posts: a rail on the floor, a solid panel up to its height, glass above up to `top`
    const field = (along: 'x' | 'z', at: number, a: number, b: number, top: (t: number) => number, rail = 0.045): void => {
        if (b - a < 0.06) return;
        const mid = (a + b) / 2, put = (s: typeof f, y: number, hh: number, t: number): void => void s.box(along === 'x' ? [mid, y, at] : [at, y, mid], along === 'x' ? [b - a, hh, t] : [t, hh, b - a], SHARP);
        put(f, 0, rail, T * 0.8);
        let y = rail;
        if (panel > rail + 0.05) {
            put(solid, rail, panel - rail, 0.024);
            put(f, panel, rail, T * 0.8);
            y = panel + rail;
        }
        const outline: P2[] = [[a, y], [b, y], [b, top(b)], [a, top(a)]];
        glass.extrude(along === 'x' ? [0, 0, at] : [at, 0, 0], outline, 0.008, {axis: along === 'x' ? 'z' : 'x'});
    };
    const fields = (along: 'x' | 'z', at: number, a: number, b: number, top: (t: number) => number, most: number): void => {
        const at2 = spread(a, b, most);
        at2.slice(1, -1).forEach(t => void f.box(along === 'x' ? [t, 0, at] : [at, 0, t], [along === 'x' ? T * 0.7 : T * 0.8, top(t), along === 'x' ? T * 0.8 : T * 0.7], SHARP));
        at2.slice(1).forEach((t, i) => field(along, at, at2[i]! + (i ? T * 0.35 : 0), t - (i + 2 < at2.length ? T * 0.35 : 0), top));
    };
    for (const a of sides) fields('z', a * X, z0 + T, z1 - T, under, 1.15);
    if (front !== 'open') {
        const a = -w / 2 + T, b = w / 2 - T, zf = z1 - T / 2, flat = (): number => yF;
        if (front === 'glass') fields('x', zf, a, b, flat, 1.05);
        else {
            const dw = Math.min(0.96, b - a - 0.02), x0 = p.door === 'left' ? a : p.door === 'right' ? b - dw : -dw / 2, x1 = x0 + dw, head = yF - 2.06 > 0.22 ? 2.06 : yF;
            if (x0 - a > 0.08) { fields('x', zf, a, x0 - T, flat, 1.05); f.box([x0 - T / 2, 0, zf], [T, yF, T], SHARP); }
            if (b - x1 > 0.08) { fields('x', zf, x1 + T, b, flat, 1.05); f.box([x1 + T / 2, 0, zf], [T, yF, T], SHARP); }
            if (head < yF) {
                f.box([(x0 + x1) / 2, head, zf], [dw, 0.045, T * 0.8], SHARP);
                glass.box([(x0 + x1) / 2, head + 0.045, zf], [dw, yF - head - 0.045, 0.008], SHARP);
            }
            if (front === 'door') {
                const s = 0.06, t = 0.04, c = (x0 + x1) / 2, lw = dw - 0.012, lh = head - 0.012, low = panel > 0.11 ? panel : s;
                for (const q of [-1, 1]) f.box([c + q * (lw / 2 - s / 2), 0.006, zf], [s, lh, t], SHARP);
                f.box([c, 0.006, zf], [lw - 2 * s, s, t], SHARP).box([c, lh - s + 0.006, zf], [lw - 2 * s, s, t], SHARP);
                if (low > s) { solid.box([c, s, zf], [lw - 2 * s, low - s, 0.024], SHARP); f.box([c, low, zf], [lw - 2 * s, s, t], SHARP); }
                glass.box([c, low + (low > s ? s : 0), zf], [lw - 2 * s, lh - s - low - (low > s ? s : 0) + 0.006, 0.008], SHARP);
                const hx = c + (p.door === 'right' ? 1 : -1) * (lw / 2 - s / 2);
                m.slot('handle').handle([hx, 1.05, zf + t / 2], 'bar', 0.3, {vertical: true, out: 0.026});
            }
        }
    }
    return m;
}
const leanToSymbol = ({w, d}: ItemSize, p: Params, wide: boolean): Plan => {
    const T = wide ? 0.09 : 0.05, X = w / 2 - T / 2, oL = Number(p.overLeft) || 0, oR = Number(p.overRight) || 0, oF = Number(p.overFront) || 0, s = new Plan().dash(rectPath((oR - oL) / 2, oF / 2, w + oL + oR, d + oF));
    // nothing is seen through a closed roof: crossed, like every roof one stands under
    if (p.roof === 'solid') s.dash(linePath([-w / 2 - oL, -d / 2], [w / 2 + oR, d / 2 + oF]), linePath([-w / 2 - oL, d / 2 + oF], [w / 2 + oR, -d / 2]));
    for (const x of spread(-X, X, wide ? 3.6 : 99)) s.body(rectPath(x, d / 2 - T / 2, T, T));
    for (const a of [...(p.left ? [-1] : []), ...(p.right ? [1] : [])]) s.body(rectPath(a * X, 0, T * 0.6, d));
    if (p.front === 'glass') s.body(rectPath(0, d / 2 - T / 2, w, T * 0.6));
    else if (p.front !== 'open') {
        const a = -w / 2 + T, b = w / 2 - T, dw = Math.min(0.96, b - a - 0.02), x0 = p.door === 'left' ? a : p.door === 'right' ? b - dw : -dw / 2;
        if (x0 - a > 0.08) s.body(rectPath((a + x0) / 2 - T / 2, d / 2 - T / 2, x0 - a + T, T * 0.6));
        if (b - x0 - dw > 0.08) s.body(rectPath((b + x0 + dw) / 2 + T / 2, d / 2 - T / 2, b - x0 - dw + T, T * 0.6));
        if (p.front === 'door') s.line(linePath([x0, d / 2 - T / 2], [x0 + dw, d / 2 - T / 2]));
    }
    return s;
};
const SIDES: ParamSpec[] = [flag('left', 'Linke Seite verglast', 'Left side glazed', true), flag('right', 'Rechte Seite verglast', 'Right side glazed', true)];
const FRONTS: [string, string, string][] = [['door', 'Verglast mit Tür', 'Glazed with a door'], ['opening', 'Verglast mit Durchgang', 'Glazed with an opening'], ['glass', 'Ganz verglast', 'Glazed all over'], ['open', 'Offen', 'Open']];
const leanToParams = (wide: boolean): ParamSpec[] => [
    ...SIDES.map(s => ({...s, default: !wide}) as ParamSpec), choice('front', 'Vorderseite', 'Front', FRONTS, wide ? 'open' : 'door'),
    choice('door', 'Tür sitzt', 'Door is', [['middle', 'Mittig', 'In the middle'], ['left', 'Links', 'On the left'], ['right', 'Rechts', 'On the right']]),
    choice('roof', 'Dach', 'Roof', [['glass', 'Glas', 'Glass'], ['solid', 'Geschlossen', 'Solid']]),
    amount('panel', 'Brüstungsfeld bis', 'Solid panel up to', 0, 0, 1.2, 0.05, 'm'), amount('pitch', 'Dachneigung', 'Roof pitch', wide ? 7 : 9, 2, 25, 1, '°'),
    amount('overLeft', 'Dachüberstand links', 'Roof overhang left', 0, 0, 1, 0.05, 'm'), amount('overRight', 'Dachüberstand rechts', 'Roof overhang right', 0, 0, 1, 0.05, 'm'), amount('overFront', 'Dachüberstand vorn', 'Roof overhang front', 0, 0, 1, 0.05, 'm'),
];
const leanToSlots = (): SlotSpec[] => [
    slot('frame', 'Profile', 'Profiles', WHITE), slot('glass', 'Verglasung', 'Glazing', plain('glass')), slot('roof', 'Dachverglasung', 'Roof glazing', plain('glass-frosted', '#e6ecee')), slot('cover', 'Geschlossenes Dach', 'Solid roof', WHITE),
    slot('panel', 'Brüstungsfeld', 'Solid panel', plastic('#f1f1ee', 'matt')), slot('handle', 'Griff', 'Handle', metal('steel')),
];

// ---- dish and aerial ----

function dish({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), s = m.slot('mount'), r = w / 2, deep = w * 0.12, zt = -d / 2 + 0.06, yc = h - r - 0.02, zp = zt + 0.07 + w * 0.36, focus = d / 2 - zp - 0.03;
    s.cylinder([0, 0, zt], 0.022, h, {seg: 12});
    if (p.mount === 'mast') s.box([0, 0, zt], [0.12, 0.008, 0.12], SHARP);
    else for (const y of [0.03, Math.min(h - 0.1, 0.45)]) s.box([0, y, -d / 2 + 0.03], [0.09, 0.06, 0.06], SHARP);
    s.bar([[0, yc, zt], [0, yc, zp - 0.02]], 0.04, 0.04);
    m.group({at: [0, yc, zp], turn: Number(p.turn), tilt: Number(p.tilt) - 90}, () => {
        m.slot('dish').lathe([0, 0, 0], [[0, 0], [r * 0.4, deep * 0.16], [r * 0.72, deep * 0.52], [r, deep], [r - 0.004, deep + 0.006], [r * 0.72, deep * 0.52 + 0.008], [r * 0.4, deep * 0.16 + 0.008], [0, 0.008]], {seg: 28});
        s.cylinder([0, -0.03, 0], 0.035, 0.035, {seg: 10});
        // the arm from the lower rim to the focus, and the head there
        s.tube([[0, deep, r - 0.01], [0, focus - 0.02, r * 0.3]], 0.008, {sides: 6});
        m.slot('lnb').cylinder([0, focus - 0.07, r * 0.24], 0.026, 0.07, {seg: 10}).box([0, focus - 0.11, r * 0.3], [0.045, 0.05, 0.06], {r: 0.008, seg: 1});
    });
    return m;
}
function aerial({w, d, h}: ItemSize): Model {
    const m = new Model(), s = m.slot('mount'), y = h - 0.14, n = Math.max(4, Math.round(d / 0.16));
    s.cylinder([0, 0, 0], 0.02, h, {seg: 10}).box([0, y - 0.01, 0], [0.02, 0.02, d], SHARP);
    for (const i of range(n)) {
        const t = i / (n - 1), z = -d / 2 + 0.01 + t * (d - 0.02), l = i === 0 ? w : w * (0.62 - 0.22 * t);
        m.slot('rods').cylinder([-l / 2, y + 0.012, z], 0.004, l, {roll: 90, seg: 6});
    }
    // the reflector behind, and the folded dipole in front of it
    for (const v of [-0.12, 0.12]) m.slot('rods').cylinder([-w / 2, y + v, -d / 2 + 0.01], 0.004, w, {roll: 90, seg: 6});
    m.slot('rods').tube([[-w * 0.3, y + 0.012, -d / 2 + 0.17], [w * 0.3, y + 0.012, -d / 2 + 0.17], [w * 0.3, y + 0.012, -d / 2 + 0.2], [-w * 0.3, y + 0.012, -d / 2 + 0.2]], 0.004, {closed: true, sides: 6});
    m.slot('lnb').box([0, y - 0.05, -d / 2 + 0.185], [0.05, 0.05, 0.06], {r: 0.006, seg: 1});
    return m;
}

// ---- the list ----

const part = (t: Omit<ItemType, 'category' | 'mount' | 'build'> & Partial<Pick<ItemType, 'mount'>> & {make(s: ItemSize, p: Params): Model}): ItemType => {
    const {make, ...rest} = t;
    return {category: 'outdoor', mount: 'floor', ...rest, build: (s, p) => make(s, p).parts()};
};
const PLASTER: Finish = {material: 'plaster', color: '#eeebe3'};

export const building: ItemType[] = [
    part({
        id: 'chimney', inRoof: true, name: {de: 'Schornstein', en: 'Chimney'}, keywords: ['kamin', 'schornsteinkopf', 'schlot', 'esse', 'abgas', 'dach', 'flue', 'stack', 'roof'], ...span({w: 0.5, d: 0.5, h: 1.1}, {w: 0.24, d: 0.24, h: 0.3}, {w: 2.5, d: 2.5, h: 16}),
        params: [choice('cap', 'Abdeckung', 'Cap', [['plate', 'Abdeckplatte', 'Cover plate'], ['hood', 'Haube', 'Hood'], ['none', 'Ohne', 'None']]), amount('flues', 'Züge', 'Flues', 1, 1, 3, 1)],
        slots: [slot('body', 'Schornsteinkopf', 'Stack', plain('clinker')), slot('cap', 'Kranz', 'Crown', plain('concrete')), slot('hood', 'Abdeckung', 'Cap', metal('steel')), slot('flue', 'Züge', 'Flues', plain('ceramic', '#a9623f')), slot('flashing', 'Einfassung am Dach', 'Flashing at the roof', ZINC)],
        make: chimney, symbol: ({w, d}, p) => { const n = Number(p.flues), r = Math.max(0.03, Math.min(0.085, (w - 0.06) / (2 * n) - 0.012, d / 2 - 0.05)); return new Plan().body(rectPath(0, 0, w, d)).line(...range(n).map(i => ellipsePath((i - (n - 1) / 2) * ((w - 0.06) / n), 0, r))).paths; },
    }),
    part({
        id: 'awning', mount: 'wall', shelter: true, elevation: 2.05, name: {de: 'Markise', en: 'Awning'}, keywords: ['gelenkarmmarkise', 'kassettenmarkise', 'terrassenmarkise', 'sonnenschutz', 'volant', 'terrasse', 'balkon', 'sun shade', 'patio'],
        ...span({w: 4, d: 3, h: 1}, {w: 1.5, d: 1, h: 0.45}, {w: 7, d: 4, h: 2.6}),
        params: [amount('extension', 'Ausgefahren', 'Extended', 100, 0, 100, 5, '%'), amount('stripes', 'Streifenbreite', 'Stripe width', 0.12, 0, 0.6, 0.01, 'm'), choice('valance', 'Volant', 'Valance', [['straight', 'Gerade', 'Straight'], ['wavy', 'Gewellt', 'Scalloped'], ['none', 'Ohne', 'None']])],
        facts: (s, p) => [{id: 'slope', label: {de: 'Neigung', en: 'Slope'}, value: deg(fall(s, p).slope)}],
        slots: [slot('cloth', 'Tuch', 'Cloth', fabric('#ece6d6')), slot('stripe', 'Streifen', 'Stripes', fabric('#c9772f')), slot('frame', 'Kassette und Arme', 'Case and arms', WHITE)],
        make: awning, awning: (s, p) => ({state: out(p), travel: [0, fall(s, p).to[1] - fall(s, p).from[1], fall(s, p).to[0] - fall(s, p).from[0]], arms: awningArms(s, p), top: awningTop(s, p)}),
        symbol: (s, p) => { const {w, d} = s, e = Number(p.extension) / 100, {from, to} = fall(s, p), z = from[0] + (to[0] - from[0]) * e; return new Plan().body(rectPath(0, -d / 2 + 0.13, w, 0.2, 0.02)).dash(rectPath(0, (z - d / 2 + 0.23) / 2, w, z + d / 2 - 0.23), ...[-1, 1].map(a => linePath([a * (w / 2 - 0.2), -d / 2 + 0.2], [a * (w / 2 - 0.2), z]))).paths; },
    }),
    part({
        id: 'porch', snapBack: true, shelter: true, name: {de: 'Windfang', en: 'Glazed porch'}, keywords: ['hauseingang', 'eingangsverglasung', 'eingangsüberdachung', 'vorbau', 'wetterschutz', 'vordach', 'glasvorbau', 'entrance', 'wind shelter', 'canopy'],
        ...span({w: 2, d: 1.3, h: 2.5}, {w: 0.9, d: 0.5, h: 2.1}, {w: 4.5, d: 3, h: 3.4}), params: leanToParams(false), slots: leanToSlots(),
        make: (s, p) => leanTo(s, p, false), symbol: (s, p) => leanToSymbol(s, p, false).paths,
    }),
    part({
        id: 'terrace-roof', snapBack: true, shelter: true, name: {de: 'Terrassendach', en: 'Terrace roof'}, keywords: ['terrassenüberdachung', 'glasdach', 'überdachung', 'wintergarten', 'kaltwintergarten', 'veranda', 'patio roof', 'lean-to', 'conservatory'],
        ...span({w: 5, d: 3.5, h: 2.8}, {w: 2, d: 1.2, h: 2.2}, {w: 12, d: 6, h: 3.8}), params: leanToParams(true), slots: leanToSlots(),
        make: (s, p) => leanTo(s, p, true), symbol: (s, p) => leanToSymbol(s, p, true).paths,
    }),
    part({
        id: 'block', surface: 1, name: {de: 'Quader', en: 'Block'}, keywords: ['baukörper', 'kasten', 'klotz', 'sockel', 'pfeiler', 'podest', 'platte', 'stufe', 'box', 'cuboid', 'pier', 'plinth', 'slab'],
        ...span({w: 1, d: 0.5, h: 1}, {w: 0.005, d: 0.005, h: 0.005}, {w: 30, d: 30, h: 20}), slots: FACES.map(([id, de, en]) => slot(id, de, en, PLASTER)),
        make: block, symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).paths,
    }),
    part({
        id: 'cylinder', surface: 1, name: {de: 'Zylinder', en: 'Cylinder'}, keywords: ['säule', 'rundstütze', 'stütze', 'pfosten', 'rohr', 'baukörper', 'column', 'post', 'pillar', 'pipe'],
        ...span({w: 0.3, d: 0.3, h: 2.5}, {w: 0.01, d: 0.01, h: 0.005}, {w: 12, d: 12, h: 20}),
        slots: [slot('side', 'Mantel', 'Side', PLASTER), slot('top', 'Oben', 'Top', PLASTER), slot('bottom', 'Unten', 'Bottom', PLASTER)],
        make: cylinder, symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).paths,
    }),
];
/** they point somewhere: their box is the room they need, which they do not fill in every direction */
export const aerials: ItemType[] = [
    part({
        id: 'satellite-dish', mount: 'wall', elevation: 2.6, name: {de: 'Satellitenschüssel', en: 'Satellite dish'}, keywords: ['sat', 'satellitenantenne', 'parabolantenne', 'schüssel', 'antenne', 'fernsehen', 'tv', 'aerial'],
        ...span({w: 0.8, d: 0.82, h: 0.92}, {w: 0.4, d: 0.45, h: 0.5}, {w: 1.5, d: 1.5, h: 2.5}),
        params: [choice('mount', 'Befestigung', 'Mounting', [['wall', 'Wandhalter', 'Wall bracket'], ['mast', 'Mast mit Fuß', 'Mast with a foot']]), amount('tilt', 'Neigung nach oben', 'Tilted up by', 25, 0, 45, 1, '°'), amount('turn', 'Geschwenkt', 'Swivelled by', 0, -45, 45, 1, '°')],
        slots: [slot('dish', 'Spiegel', 'Dish', painted('#d6d8d9')), slot('mount', 'Halter', 'Bracket', metal('steel')), slot('lnb', 'Empfangskopf', 'Head', plastic('#b9bcbe', 'matt'))],
        make: dish, symbol: ({w, d}) => new Plan().body(rectPath(0, -d / 2 + 0.06, 0.09, 0.12)).line(linePath([0, -d / 2 + 0.1], [0, 0]), linePath([-w / 2, -d * 0.06], [-w * 0.3, 0.02], [w * 0.3, 0.02], [w / 2, -d * 0.06])).dash(linePath([0, 0.02], [0, d / 2])).paths,
        tech: {role: 'source', media: ['data'], equipment: 'satellite-dish'},
    }),
    part({
        id: 'tv-aerial', inRoof: {w: 0.04, d: 0.04}, name: {de: 'Fernsehantenne', en: 'TV aerial'}, keywords: ['antenne', 'dachantenne', 'antennenmast', 'mast', 'yagi', 'rundfunk', 'roof aerial', 'antenna'],
        ...span({w: 0.9, d: 1.3, h: 2}, {w: 0.4, d: 0.6, h: 0.6}, {w: 1.6, d: 2.6, h: 8}),
        slots: [slot('mount', 'Mast', 'Mast', metal('steel')), slot('rods', 'Stäbe', 'Rods', metal('aluminium')), slot('lnb', 'Anschlussdose', 'Junction box', plastic('#b9bcbe', 'matt')), slot('flashing', 'Einfassung am Dach', 'Flashing at the roof', ZINC)],
        make: aerial, symbol: ({w, d}) => { const n = Math.max(4, Math.round(d / 0.16)); return new Plan().body(ellipsePath(0, 0, 0.03)).line(linePath([0, -d / 2], [0, d / 2]), ...range(n).map(i => { const t = i / (n - 1), l = i === 0 ? w : w * (0.62 - 0.22 * t), z = -d / 2 + 0.01 + t * (d - 0.02); return linePath([-l / 2, z], [l / 2, z]); })).paths; },
        tech: {role: 'source', media: ['data'], equipment: 'tv-aerial'},
    }),
];

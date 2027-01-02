// What a garden party is set up with: pavilions and tents under cloth, the folding table and benches of a beer tent, a bar table.
// Their measures are those of the real things: one plans with them how many people have room and where the way through is.
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipseOutline, ellipsePath, fabric, linePath, metal, painted, plain, plastic, polyPath, rectOutline, rectPath, roundPath, wood} from '../kit/index.ts';
import type {P2, Shaper} from '../kit/index.ts';
import type {ItemSize, ItemType, ParamSpec, Params, SlotSpec, Text} from '../types.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, def = false): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: def});
const choice = (id: string, de: string, en: string, options: [string, string, string][], def = options[0]![0]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: def, options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const fact = (id: string, de: string, en: string, value: Text) => ({id, label: {de, en}, value});
const text = (en: string): Text => ({de: en.replaceAll('.', ','), en});
const metre = (v: number): Text => text(`${v.toFixed(2)} m`);
const metres = (a: number, b: number): Text => text(`${a.toFixed(2)} × ${b.toFixed(2)} m`);
const area = (v: number): Text => text(`${v.toFixed(1)} m²`);
const mm = (v: number): number => Math.round(v * 1e4) / 1e4;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);
const TAU = 2 * Math.PI;

/* ---------- cloth: roofs, valances, walls ---------- */

/**
 * A roof over a rectangle, `A` long and `D` across: a ridge of half the length `ridge` in its middle and hips down to the corners; with a ridge as
 * long as the roof it has gables. `top` < 1 ends it below the ridge, where a vent begins.
 */
interface Roof {
    A: number; D: number; ridge: number; eave: number; rise: number;
    /** its long side lies in depth */
    turned: boolean;
    /** the fields between two rafters, along and across: the cloth is held at the rafters and hangs between them */
    bays: [number, number];
    sag: number;
    /** how much its hips and ridges hang too, as a share of the rise: cloth drawn tight over a peak */
    hollow?: number;
    top?: number;
}
/** how high the roof's lines are on the way `v` from the eave to the ridge */
const lineOf = (r: Roof, v: number): number => r.eave + r.rise * (v - (r.hollow ?? 0) * Math.sin(Math.PI * Math.min(1, v)));
/** a bar under such a line from one point in plan to another, `below` it */
const rafter = (r: Roof, from: V3, to: V3, below: number, [v0, v1]: [number, number] = [0, 1]): V3[] => range(6).map((i): V3 => {
    const v = lerp(v0, v1, i / 5);
    return [lerp(from[0], to[0], v), lineOf(r, v) - below, lerp(from[2], to[2], v)];
});
const placed = (r: Pick<Roof, 'turned'>) => (a: number, y: number, k: number): V3 => (r.turned ? [k, y, a] : [a, y, k]);

function clothRoof(c: Shaper, r: Roof): void {
    const {A, D, ridge} = r, top = r.top ?? 1, at = placed(r);
    const y = (u: number, v: number, n: number): number => lineOf(r, top * v) - r.sag * Math.sin(Math.PI * v) * Math.abs(Math.sin(Math.PI * n * u)) ** 0.8;
    // every face looks up: the light falls on its upper side, whichever way round it was made
    const up = (other: boolean, f: (u: number, v: number) => V3) => (u: number, v: number): V3 => f(other !== r.turned ? 1 - u : u, v);
    for (const s of [-1, 1]) {
        c.surface(r.bays[0] * 8, 8, up(s < 0, (u, v) => at(lerp(lerp(-A / 2, A / 2, u), lerp(-ridge, ridge, u), v * top), y(u, v, r.bays[0]), s * D / 2 * (1 - v * top))));
        if (ridge < A / 2 - 1e-6) c.surface(r.bays[1] * 8, 8, up(s > 0, (u, v) => at(s * lerp(A / 2, ridge, v * top), y(u, v, r.bays[1]), lerp(-D / 2, D / 2, u) * (1 - v * top))));
    }
}

/** The strip that hangs down from an eave between two of its corners. It waves a little, more towards its hem, and only to the inside, so the roof keeps its measure. */
function valance(c: Shaper, from: V3, to: V3, drop: number, o: {amp: number; scallop?: number}): void {
    // its outside looks away from the middle
    const [a, b] = from[0] * to[2] - from[2] * to[0] > 0 ? [to, from] : [from, to];
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]), mid = [(a[0] + b[0]) / 2, (a[2] + b[2]) / 2], far = Math.hypot(mid[0]!, mid[1]!) || 1;
    const inward = [-mid[0]! / far, -mid[1]! / far], n = Math.max(1, Math.round(len / 0.42)), arcs = Math.max(1, Math.round(len / 0.5));
    c.surface(Math.min(120, n * 8), 2, (u, v) => {
        const k = 1 - v, w = TAU * n * u, held = Math.min(1, 12 * Math.min(u, 1 - u));
        const back = o.amp * k * held * (0.55 + 0.35 * Math.sin(w) + 0.1 * Math.sin(w * 2.3 + 1));
        const hem = drop * (o.scallop ? 1 - o.scallop * (1 - Math.abs(Math.sin(Math.PI * arcs * u))) : 1);
        return [lerp(a[0], b[0], u) + inward[0]! * back, a[1] - hem * k, lerp(a[2], b[2], u) + inward[1]! * back];
    });
}
const corners = (w: number, d: number): P2[] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
function valances(c: Shaper, w: number, d: number, y: number, drop: number, o: {amp: number; scallop?: number}): void {
    const q = corners(w, d);
    q.forEach((p, i) => valance(c, [p[0], y, p[1]], [q[(i + 1) % 4]![0], y, q[(i + 1) % 4]![1]], drop, o));
}

type Side = 'none' | 'closed' | 'window' | 'door';
const SIDES = ['back', 'left', 'right', 'front'] as const;
const WALLS: [string, string, string][] = [['none', 'Offen', 'Open'], ['closed', 'Geschlossen', 'Closed'], ['window', 'Mit Fenster', 'With windows'], ['door', 'Mit Eingang', 'With entrance']];
const wallParams = (def: Record<typeof SIDES[number], Side>): ParamSpec[] => [
    choice('back', 'Wand hinten', 'Wall at the back', WALLS, def.back), choice('left', 'Wand links', 'Wall on the left', WALLS, def.left),
    choice('right', 'Wand rechts', 'Wall on the right', WALLS, def.right), choice('front', 'Wand vorn', 'Wall in front', WALLS, def.front),
];
interface Wall {
    L: number; H: number; kind: Side;
    /** a gable: how high it is in its middle */
    peak?: number;
    bays: number;
    /** arched windows with bars, as a tent has them; otherwise one wide clear one a field */
    arched: boolean;
}
/** where a wall has its windows: their middles and their width */
function windowsOf(o: Pick<Wall, 'L' | 'bays' | 'arched'>): {x: number; w: number}[] {
    const bay = o.L / o.bays, w = o.arched ? Math.min(0.95, bay - 0.5) : Math.min(2.4, bay - 0.6);
    return w < 0.3 ? [] : range(o.bays).map(i => ({x: -o.L / 2 + (i + 0.5) * bay, w}));
}
const doorOf = (L: number): number => clamp(L * 0.45, 0.8, 2.2);
const SILL = 0.72, SHEET = 0.003;

/** A wall of cloth: it stands at `at` and looks the way `turn` says, its outside to the front. */
function wall(m: Model, at: V3, turn: number, o: Wall): void {
    if (o.kind === 'none') return;
    m.group({at, turn}, () => {
        const cloth = m.slot('walls'), {L, H} = o, a = L / 2, roof: P2[] = o.peak ? [[a, H], [0, o.peak], [-a, H]] : [[a, H], [-a, H]];
        if (o.kind === 'closed' && !o.peak) {
            // held at the eave and at the legs, loose between them
            const folds = Math.max(1, Math.round(L / 0.5));
            cloth.surface(Math.min(72, folds * 8), 4, (u, v) => {
                const held = Math.min(1, 10 * Math.min(u, 1 - u)) * Math.min(1, 3 * (1 - v)), w = TAU * folds * u;
                return [(0.5 - u) * L, v * H, -0.013 * held * (0.5 + 0.4 * Math.sin(w) + 0.1 * Math.sin(2.7 * w + 2))];
            }, {thickness: SHEET});
            return;
        }
        if (o.kind === 'door') {
            const dw = doorOf(L) / 2, dh = Math.min(2, H - (o.peak ? 0.1 : 0.28));
            cloth.extrude([0, 0, 0], [[-a, 0], [-dw, 0], [-dw, dh], [dw, dh], [dw, 0], [a, 0], ...roof], SHEET, {axis: 'z'});
            // its cloth, rolled up inside over the way in and held by two straps
            cloth.cylinder([-dw, dh + 0.04, -0.045], 0.042, 2 * dw, {roll: 90, seg: 10, edge: 0});
            for (const s of [-1, 1]) cloth.box([s * dw * 0.6, dh - 0.012, -0.045], [0.035, 0.105, 0.1], {r: 0.004, seg: 1});
            return;
        }
        const glass = m.slot('window', {glass: true}), panes = o.kind === 'window' ? windowsOf(o) : [];
        const holes = panes.map(({x, w}): P2[] => {
            if (!o.arched) {
                const h = clamp(H - 1.05, 0.4, 1);
                return rectOutline(w, h, 0.1, 4).map(([i, j]): P2 => [x + i, SILL + h / 2 + j]);
            }
            const r = w / 2, straight = clamp(H - 0.14 - r - SILL, 0.1, 0.62);
            return [[x - r, SILL], [x + r, SILL], ...range(11).map((i): P2 => [x + r * Math.cos(Math.PI * i / 10), SILL + straight + r * Math.sin(Math.PI * i / 10)])];
        });
        cloth.extrude([0, 0, 0], [[-a, 0], [a, 0], ...roof], SHEET, {axis: 'z', holes});
        panes.forEach(({x, w}, i) => {
            glass.extrude([0, 0, 0], holes[i]!, 0.001, {axis: 'z'});
            if (!o.arched) return;
            // the bars of such a window are strips of the wall's own cloth
            const r = w / 2, straight = clamp(H - 0.14 - r - SILL, 0.1, 0.62), bar = 0.024;
            cloth.box([x, SILL - 0.005, 0], [bar, straight + r + 0.01, SHEET + 0.002], {r: 0});
            for (const y of [SILL + straight / 2, SILL + straight]) cloth.box([x, y - bar / 2, 0], [w + 0.01, bar, SHEET + 0.002], {r: 0});
        });
    });
}

/** The walls of a rectangle under an eave: those on the left and right run in depth. `gable`: front and back go up to it. `inset`: how far behind the eave they hang, outside the legs and behind the valance. */
function walls(m: Model, w: number, d: number, H: number, p: Params, o: {bays: [number, number]; arched: boolean; gable?: number; inset: number}): void {
    const {inset} = o, [across, deep] = o.bays;
    wall(m, [0, 0, d / 2 - inset], 0, {L: w, H, kind: p.front as Side, bays: across, arched: o.arched, peak: o.gable});
    wall(m, [0, 0, -d / 2 + inset], 180, {L: w, H, kind: p.back as Side, bays: across, arched: o.arched, peak: o.gable});
    wall(m, [-w / 2 + inset, 0, 0], 90, {L: d, H, kind: p.left as Side, bays: deep, arched: o.arched});
    wall(m, [w / 2 - inset, 0, 0], 270, {L: d, H, kind: p.right as Side, bays: deep, arched: o.arched});
}
/** The same walls on the plan: a closed one is a bar, a window a line in it, an entrance a gap. */
function wallsSymbol(s: Plan, w: number, d: number, p: Params, o: {bays: [number, number]; arched: boolean}): void {
    const T = 0.05, side = (kind: Side, L: number, bays: number, piece: (from: number, to: number, t: number) => string): void => {
        if (kind === 'none') return;
        const cuts: [number, number][] = kind === 'door' ? [[-doorOf(L) / 2, doorOf(L) / 2]] : kind === 'window' ? windowsOf({L, bays, arched: o.arched}).map(({x, w: ww}) => [x - ww / 2, x + ww / 2]) : [];
        let from = -L / 2;
        for (const [a, b] of [...cuts, [L / 2, L / 2] as [number, number]]) {
            s.body(piece(from, a, T));
            if (kind === 'window' && a < b) s.line(piece(a, b, 0));
            from = b;
        }
    };
    const across = (z: number) => (from: number, to: number, t: number): string => (t ? rectPath((from + to) / 2, z, to - from, t) : linePath([from, z], [to, z]));
    const deep = (x: number) => (from: number, to: number, t: number): string => (t ? rectPath(x, (from + to) / 2, t, to - from) : linePath([x, from], [x, to]));
    side(p.front as Side, w, o.bays[0], across(d / 2 - T / 2));
    side(p.back as Side, w, o.bays[0], across(-d / 2 + T / 2));
    side(p.left as Side, d, o.bays[1], deep(-w / 2 + T / 2));
    side(p.right as Side, d, o.bays[1], deep(w / 2 - T / 2));
}

/* ---------- what holds a tent down ---------- */

const ANCHORS = choice('anchor', 'Sicherung', 'Held down by', [['none', 'Keine', 'Nothing'], ['weights', 'Gewichte an den Beinen', 'Weights at the legs'], ['ropes', 'Seile und Heringe', 'Ropes and pegs']]);
/** how far from its leg a peg is driven in */
const ROPE = 1.1;
interface Leg { x: number; z: number; /** the way out of the tent from here */ out: P2 }
/** The legs round a rectangle, `inset` inside it: `na` fields along x, `nd` in depth. */
function legsOf(w: number, d: number, inset: number, na: number, nd: number): Leg[] {
    const legs: Leg[] = [], x = w / 2 - inset, z = d / 2 - inset;
    for (const i of range(na + 1)) for (const s of [-1, 1]) {
        const end = i === 0 ? -1 : i === na ? 1 : 0, k = end ? Math.SQRT1_2 : 1;
        legs.push({x: -x + 2 * x * i / na, z: s * z, out: [end * k, s * k]});
    }
    for (const j of range(nd - 1)) for (const s of [-1, 1]) legs.push({x: s * x, z: -z + 2 * z * (j + 1) / nd, out: [s, 0]});
    return legs;
}
const pegOf = (l: Leg): P2 => [l.x + l.out[0] * ROPE, l.z + l.out[1] * ROPE];
function anchors(m: Model, legs: Leg[], w: number, d: number, eave: number, kind: unknown): void {
    if (kind === 'weights') {
        // slotted plates round each leg, pushed in as far as the roof reaches
        const plates = m.slot('weights', {finish: plastic('#38393b', 'matt')}), S = 0.34;
        for (const l of legs) for (const i of [0, 1]) plates.slab([clamp(l.x, -w / 2 + S / 2, w / 2 - S / 2), 0.006 + i * 0.045, clamp(l.z, -d / 2 + S / 2, d / 2 - S / 2)], [S - i * 0.02, 0.045, S - i * 0.02], {corner: 0.05, r: 0.006});
    }
    if (kind !== 'ropes') return;
    const ropes = m.slot('ropes', {finish: fabric('#d9d2bd', 'coarse')}), pegs = m.slot('pegs', {finish: metal('steel')});
    for (const l of legs) {
        const [x, z] = pegOf(l);
        ropes.tube([[l.x + l.out[0] * 0.03, eave - 0.06, l.z + l.out[1] * 0.03], [x, 0.05, z]], 0.006, {sides: 5});
        pegs.tube([[x + l.out[0] * 0.05, 0.12, z + l.out[1] * 0.05], [x - l.out[0] * 0.02, 0.008, z - l.out[1] * 0.02]], 0.008, {sides: 6});
    }
}
function anchorSymbol(s: Plan, legs: Leg[], kind: unknown): void {
    if (kind === 'ropes') for (const l of legs) s.line(linePath([l.x, l.z], pegOf(l)), ellipsePath(...pegOf(l), 0.035));
}
const shelterFacts = (passage: number, eave: number, w: number, d: number) => [
    fact('passage', 'Durchgangshöhe', 'Headroom', metre(passage)), fact('eave', 'Traufhöhe', 'Eave height', metre(eave)), fact('area', 'Überdachte Fläche', 'Covered area', area(w * d)),
];

/* ---------- the folding pavilion ---------- */

/** its legs, the lattice that folds between them, and the strip of cloth that hangs in front of it */
const LEG = 0.04, TRUSS = 0.45, DROP = 0.26;
interface Folding extends Roof { na: number; nd: number; passage: number; legs: Leg[] }
function foldingOf({w, d, h}: ItemSize): Folding {
    const A = Math.max(w, d), D = Math.min(w, d), turned = d > w, rise = Math.min(0.25 * D, h - 1.75), eave = h - rise;
    // a leg every three metres at most
    const fields = (l: number): number => Math.max(1, Math.ceil(l / 3.05 - 1e-6)), na = fields(w), nd = fields(d);
    return {A, D, ridge: (A - D) / 2, eave, rise, turned, bays: turned ? [nd, na] : [na, nd], sag: Math.min(0.12, 0.035 * Math.max(w / na, d / nd)), hollow: 0.09, na, nd, passage: eave - TRUSS - 0.02, legs: legsOf(w, d, 0.05, na, nd)};
}
function foldingPavilion(size: ItemSize, p: Params): Model {
    const {w, d} = size, r = foldingOf(size), {eave, rise, legs} = r, m = new Model(), f = m.slot('frame'), at = placed(r);
    const roof = m.slot('roof', {doubleSided: true});
    clothRoof(roof, r);
    valances(roof, w, d, eave, DROP, {amp: 0.024});
    for (const l of legs) {
        f.box([l.x, 0, l.z], [0.1, 0.006, 0.1], {r: 0}).box([l.x, 0.006, l.z], [LEG - 0.008, 1, LEG - 0.008], {r: 0.002, seg: 1});
        f.box([l.x, 0.9, l.z], [LEG, eave - 0.92, LEG], {r: 0.003, seg: 1}).box([l.x, eave - TRUSS - 0.03, l.z], [LEG + 0.016, 0.06, LEG + 0.016], {r: 0.004, seg: 1});
    }
    // the lattice between two legs: crosses of flat bars, one beside the other
    const lattice = (a: P2, b: P2, shift: P2): void => {
        const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5)), [top, low] = [eave - 0.06, eave - TRUSS];
        for (const i of range(n)) for (const s of [-1, 1]) {
            const [p0, p1] = [i / n, (i + 1) / n].map(t => [lerp(a[0], b[0], t) + s * shift[0] * 0.008, lerp(a[1], b[1], t) + s * shift[1] * 0.008]) as [P2, P2];
            f.bar([[p0[0], s > 0 ? top : low, p0[1]], [p1[0], s > 0 ? low : top, p1[1]]], 0.013, 0.028);
        }
    };
    const x = w / 2 - 0.05, z = d / 2 - 0.05;
    for (const i of range(r.na)) for (const s of [-1, 1]) lattice([-x + 2 * x * i / r.na, s * z], [-x + 2 * x * (i + 1) / r.na, s * z], [0, 1]);
    for (const j of range(r.nd)) for (const s of [-1, 1]) lattice([s * x, -z + 2 * z * j / r.nd], [s * x, -z + 2 * z * (j + 1) / r.nd], [1, 0]);
    // under the cloth: a bar from every leg up to the ridge, which the cloth lies on
    const peak = eave + rise - 0.035, along = r.turned ? d : w;
    for (const l of legs) {
        const a = r.turned ? l.z : l.x, onRidge = clamp(a / (along / 2 - 0.05), -1, 1) * r.ridge;
        f.bar(rafter(r, [l.x, 0, l.z], at(onRidge, 0, 0), 0.03), 0.024, 0.024);
    }
    if (r.ridge > 0.01) f.bar([at(-r.ridge, peak, 0), at(r.ridge, peak, 0)], 0.024, 0.024);
    for (const s of r.ridge > 0.01 ? [-1, 1] : [1]) f.box(at(s * r.ridge, peak - 0.04, 0), [0.07, 0.06, 0.07], {r: 0.006, seg: 1});
    walls(m, w, d, eave - 0.012, p, {bays: [r.na, r.nd], arched: false, inset: 0.028});
    anchors(m, legs, w, d, eave, p.anchor);
    return m;
}
/** a roof on the plan: its outline, hips and ridge dashed, as what is overhead is drawn */
function roofSymbol(s: Plan, w: number, d: number, r: Pick<Roof, 'ridge' | 'turned' | 'A'>, top = 1): Plan {
    const at = (a: number, k: number): P2 => (r.turned ? [k, a] : [a, k]), D = r.turned ? w : d, e = lerp(r.A / 2, r.ridge, top), c = D / 2 * (1 - top);
    s.dash(rectPath(0, 0, w, d));
    if (r.ridge < r.A / 2 - 1e-6) for (const i of [-1, 1]) for (const j of [-1, 1]) s.dash(linePath(at(i * r.A / 2, j * D / 2), at(i * e, j * c)));
    if (top < 1) s.dash(polyPath([at(-e, -c), at(e, -c), at(e, c), at(-e, c)]));
    else if (r.ridge > 0.01) s.dash(linePath(at(-r.ridge, 0), at(r.ridge, 0)));
    return s;
}
function foldingSymbol(size: ItemSize, p: Params): Plan {
    const {w, d} = size, r = foldingOf(size), s = roofSymbol(new Plan(), w, d, r);
    wallsSymbol(s, w, d, p, {bays: [r.na, r.nd], arched: false});
    s.body(...r.legs.map(l => rectPath(l.x, l.z, 0.07, 0.07)));
    anchorSymbol(s, r.legs, p.anchor);
    return s;
}

/* ---------- the party tent ---------- */

const TUBE = 0.019;
interface Tent extends Roof { nb: number; legs: Leg[]; across: number }
function tentOf({w, d, h}: ItemSize): Tent {
    const rise = Math.min(0.2 * w + 0.05, h - 1.6), nb = Math.max(1, Math.round(d / 2));
    return {A: d, D: w, ridge: d / 2, eave: h - rise, rise, turned: true, bays: [nb, 1], sag: 0.045, nb, legs: legsOf(w, d, 0.03, 1, nb), across: Math.max(1, Math.round(w / 2))};
}
function partyTent(size: ItemSize, p: Params): Model {
    const {w, d} = size, r = tentOf(size), {eave, rise, nb} = r, m = new Model(), f = m.slot('frame'), roof = m.slot('roof', {doubleSided: true});
    clothRoof(roof, r);
    // the tarpaulin reaches down over the eaves on both long sides
    for (const s of [-1, 1]) valance(roof, [s * w / 2, eave, -d / 2], [s * w / 2, eave, d / 2], 0.16, {amp: 0.008});
    const x = w / 2 - 0.03, z = d / 2 - 0.03, top = eave - 0.03, ridge = eave + rise - 0.04 - TUBE * rise / (w / 2);
    for (const i of range(nb + 1)) {
        const at = -z + 2 * z * i / nb;
        for (const s of [-1, 1]) {
            f.tube([[s * x, 0, at], [s * x, top, at], [0, ridge, at]], TUBE, {sides: 8});
            f.box([s * (w / 2 - 0.07), 0, clamp(at, -d / 2 + 0.07, d / 2 - 0.07)], [0.14, 0.006, 0.14], {r: 0});
        }
    }
    for (const s of [-1, 1]) f.tube([[s * x, top, -z], [s * x, top, z]], TUBE, {sides: 8});
    f.tube([[0, ridge, -z], [0, ridge, z]], TUBE, {sides: 8});
    walls(m, w, d, eave - 0.012, p, {bays: [r.across, nb], arched: true, gable: eave + rise - 0.012, inset: 0.01});
    anchors(m, r.legs, w, d, eave, p.anchor);
    return m;
}
function tentSymbol(size: ItemSize, p: Params): Plan {
    const {w, d} = size, r = tentOf(size), s = new Plan().dash(rectPath(0, 0, w, d), linePath([0, -d / 2], [0, d / 2]));
    wallsSymbol(s, w, d, p, {bays: [r.across, r.nb], arched: true});
    s.body(...r.legs.map(l => ellipsePath(l.x, l.z, 0.035)));
    anchorSymbol(s, r.legs, p.anchor);
    return s;
}

/* ---------- the garden pavilion ---------- */

/** how far the roof stands over its posts, and how much of the roof the vent takes */
const OVER = 0.1, VENT = 0.7, LANTERN = 0.44, AIR = 0.1;
interface Gazebo extends Roof { post: number; beam: number; passage: number; legs: Leg[]; na: number; nd: number; wood: boolean; upper?: Roof }
function gazeboOf({w, d, h}: ItemSize, p: Params): Gazebo {
    const A = Math.max(w, d), D = Math.min(w, d), turned = d > w, isWood = p.posts === 'wood', vent = p.vent === true, post = isWood ? 0.12 : 0.07, beam = isWood ? 0.16 : 0.09;
    const all = vent ? VENT + LANTERN : 1, rise = Math.min(0.185 * D, (h - 1.7 - (vent ? AIR : 0)) / all), eave = h - rise * all - (vent ? AIR : 0), ridge = (A - D) / 2;
    const fields = (l: number): number => (l > 4.6 ? 2 : 1), na = fields(w), nd = fields(d), sag = Math.min(0.07, 0.02 * D), hollow = 0.06;
    const upper: Roof | undefined = vent ? {A: 2 * (ridge + D / 2 * LANTERN), D: D * LANTERN, ridge, eave: eave + rise * VENT + AIR, rise: rise * LANTERN, turned, bays: [1, 1], sag: 0.015, hollow: 0.05} : undefined;
    return {A, D, ridge, eave, rise, turned, bays: turned ? [nd, na] : [na, nd], sag, hollow, top: vent ? VENT : 1, post, beam, passage: eave - 0.02 - beam, legs: legsOf(w, d, OVER + post / 2, na, nd), na, nd, wood: isWood, upper};
}
/** A curtain drawn back to its post and tied there: gathered under the beam, narrow at the tie, loose below it. `to` is the way along its side. */
function tiedCurtain(c: Shaper, at: P2, to: P2, top: number): void {
    const low = 0.03, tie = 0.42, side: P2 = [-to[1], to[0]];
    const wide = (v: number): number => (v > tie ? lerp(0.055, 0.19, ((v - tie) / (1 - tie)) ** 1.6) : lerp(0.1, 0.055, (v / tie) ** 0.7));
    const off = (v: number): number => (v > tie ? lerp(0.1, 0.26, ((v - tie) / (1 - tie)) ** 1.3) : lerp(0.15, 0.1, v / tie));
    c.surface(20, 8, (u, v) => {
        const a = -TAU * u, k = 1 + 0.16 * Math.sin(5 * a + 3 * v), i = off(v) + wide(v) * k * Math.cos(a), j = 0.045 * k * Math.sin(a);
        return [at[0] + to[0] * i + side[0] * j, lerp(low, top, v), at[1] + to[1] * i + side[1] * j];
    });
    c.surface(12, 1, (u, v) => {
        const a = -TAU * u, i = off(tie) + 0.062 * Math.cos(a), j = 0.054 * Math.sin(a);
        return [at[0] + to[0] * i + side[0] * j, lerp(low, top, tie) - 0.02 + v * 0.04, at[1] + to[1] * i + side[1] * j];
    });
}
function gardenPavilion(size: ItemSize, p: Params): Model {
    const {w, d} = size, r = gazeboOf(size, p), {eave, post, beam, legs} = r, m = new Model(), f = m.slot('frame'), at = placed(r);
    const roof = m.slot('roof', {doubleSided: true}), under = eave - 0.02 - beam, x = w / 2 - OVER - post / 2, z = d / 2 - OVER - post / 2;
    clothRoof(roof, r);
    valances(roof, w, d, eave, 0.17, {amp: 0.01, scallop: 0.32});
    for (const l of legs) {
        f.box([l.x, 0, l.z], [post, eave - 0.02, post], {r: r.wood ? 0.006 : 0.004, seg: 1});
        if (!r.wood) f.box([l.x, 0, l.z], [post + 0.08, 0.008, post + 0.08], {r: 0});
    }
    for (const s of [-1, 1]) f.box([0, under, s * z], [2 * x - post, beam, post - 0.01], {r: 0.003, seg: 1}).box([s * x, under, 0], [post - 0.01, beam, 2 * z - post], {r: 0.003, seg: 1});
    // a stay from every post to the beams it carries: what keeps the frame square
    const reach = r.wood ? 0.55 : 0.4, stay = r.wood ? 0.07 : 0.022;
    for (const l of legs) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as P2[]) {
        if (Math.abs(l.x + i * reach) > x + 1e-6 || Math.abs(l.z + j * reach) > z + 1e-6 || (i && Math.abs(Math.abs(l.z) - z) > 0.01) || (j && Math.abs(Math.abs(l.x) - x) > 0.01)) continue;
        f.bar([[l.x + i * post * 0.3, under - reach, l.z + j * post * 0.3], [l.x + i * reach, under + 0.01, l.z + j * reach]], stay, stay);
    }
    // under the cloth: hips up to the ring of the vent, or to the ridge
    const top = r.top ?? 1, e = lerp(r.A / 2, r.ridge, top), c = r.D / 2 * (1 - top), bar = r.wood ? 0.05 : 0.025, up = lineOf(r, top) - 0.02 - bar / 2;
    for (const i of [-1, 1]) for (const j of [-1, 1]) f.bar(rafter(r, at(i * r.A / 2, 0, j * r.D / 2), at(i * r.ridge, 0, 0), 0.02 + bar / 2, [0.05, top]), bar, bar);
    if (r.upper) {
        const u = r.upper, ring: V3[] = [at(-e, up, -c), at(e, up, -c), at(e, up, c), at(-e, up, c)];
        f.bar(ring, bar, bar, {closed: true});
        for (const q of ring) f.box([q[0], up, q[2]], [bar, u.eave - up + 0.01, bar], {r: 0});
        const cap = m.slot('roof', {doubleSided: true}), [uw, ud] = r.turned ? [u.D, u.A] : [u.A, u.D];
        clothRoof(cap, u);
        valances(cap, uw, ud, u.eave, 0.07, {amp: 0.004, scallop: 0.3});
        for (const i of [-1, 1]) for (const j of [-1, 1]) f.bar(rafter(u, at(i * u.A / 2 * 0.98, 0, j * u.D / 2 * 0.98), at(i * u.ridge, 0, 0), 0.016), 0.02, 0.02);
        if (u.ridge > 0.01) f.bar([at(-u.ridge, u.eave + u.rise - 0.02, 0), at(u.ridge, u.eave + u.rise - 0.02, 0)], 0.02, 0.02);
    } else if (r.ridge > 0.01) f.bar([at(-r.ridge, up, 0), at(r.ridge, up, 0)], bar, bar);
    if (p.curtains !== 'none') {
        const cloth = m.slot('curtain', {doubleSided: true});
        for (const l of legs) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as P2[]) {
            // only along the sides, and only where the next post is further than the curtain is wide
            if ((i && (Math.abs(Math.abs(l.z) - z) > 0.01 || Math.abs(l.x + i * 0.6) > x)) || (j && (Math.abs(Math.abs(l.x) - x) > 0.01 || Math.abs(l.z + j * 0.6) > z))) continue;
            tiedCurtain(cloth, [l.x, l.z], [i, j], under);
        }
    }
    return m;
}
function gazeboSymbol(size: ItemSize, p: Params): Plan {
    const r = gazeboOf(size, p), s = roofSymbol(new Plan(), size.w, size.d, r, r.top);
    s.body(...r.legs.map(l => rectPath(l.x, l.z, r.post + 0.02, r.post + 0.02)));
    if (p.curtains !== 'none') s.soft(...r.legs.map(l => ellipsePath(l.x, l.z, 0.13)));
    return s;
}

/* ---------- the wooden pavilion with six or eight corners ---------- */

/** the roof's overhang, the floor, and the knob on the roof */
const EAVES = 0.3, DECK = 0.12, KNOB = 0.2;
interface Arbour { n: number; roof: P2[]; posts: P2[]; floor: number; eave: number; peak: number; beam: number; passage: number; front: number }
const cornersOf = (p: Params): number => (p.sides === 'eight' ? 8 : 6);
function arbourOf({w, d, h}: ItemSize, p: Params): Arbour {
    const n = cornersOf(p), turn = n === 8 ? Math.PI / 8 : 0, unit = range(n).map((i): P2 => [Math.cos(turn + TAU * i / n), Math.sin(turn + TAU * i / n)]);
    const cx = Math.max(...unit.map(q => Math.abs(q[0]))), cz = Math.max(...unit.map(q => Math.abs(q[1]))), roof = unit.map(([i, j]): P2 => [i * w / 2 / cx, j * d / 2 / cz]);
    const half = Math.min(w, d) / 2, k = Math.max(0.5, (half - EAVES) / half), posts = roof.map(([i, j]): P2 => [i * k, j * k]);
    const floor = p.floor === true ? DECK : 0, peak = h - KNOB, rise = Math.min(0.58 * half, peak - 1.9), eave = peak - rise, beam = eave + rise * (1 - k) - 0.05;
    // the side one walks in by looks to the front
    const front = range(n).reduce((best, i) => (posts[i]![1] + posts[(i + 1) % n]![1] > posts[best]![1] + posts[(best + 1) % n]![1] + 1e-6 ? i : best), 0);
    return {n, roof, posts, floor, eave, peak, beam, passage: beam - 0.14 - floor, front};
}
function woodPavilion(size: ItemSize, p: Params): Model {
    const a = arbourOf(size, p), {n, posts, floor, eave, peak, beam} = a, m = new Model(), f = m.slot('wood'), roof = m.slot('roof');
    const P = 0.1, low = beam - 0.14, next = (i: number): number => (i + 1) % n;
    for (const i of range(n)) {
        const [q, t] = [a.roof[next(i)]!, a.roof[i]!];
        roof.surface(1, 1, (u, v) => [lerp(lerp(q[0], t[0], u), 0, v), lerp(eave, peak, v), lerp(lerp(q[1], t[1], u), 0, v)], {thickness: 0.035});
        // a batten over every hip, a rafter under it
        roof.bar([[t[0] * 0.985, lerp(eave, peak, 0.015) + 0.012, t[1] * 0.985], [0, peak + 0.012, 0]], 0.05, 0.03);
        const [x, z] = posts[i]!, [nx, nz] = posts[next(i)]!, turn = -Math.atan2(z, x) * 360 / TAU;
        f.bar([[x, beam - 0.09, z], [0, peak - 0.14, 0]], 0.05, 0.09);
        f.box([x, floor, z], [P, beam - floor, P], {r: 0.005, seg: 1, turn});
        f.bar([[x, low + 0.07, z], [nx, low + 0.07, nz]], 0.07, 0.14);
        const len = Math.hypot(nx - x, nz - z), [ux, uz] = [(nx - x) / len, (nz - z) / len], brace = Math.min(0.42, len * 0.3);
        for (const [bx, bz, s] of [[x, z, 1], [nx, nz, -1]] as [number, number, number][]) f.bar([[bx + s * ux * 0.03, low - brace, bz + s * uz * 0.03], [bx + s * ux * brace, low + 0.01, bz + s * uz * brace]], 0.045, 0.045);
        if (p.rail !== true || i === a.front) continue;
        // a parapet between two posts: two rails and a cross
        const [y0, y1] = [floor + 0.14, floor + 0.88], [e0, e1] = [0.05, len - 0.05].map(t2 => [x + ux * t2, z + uz * t2] as P2) as [P2, P2];
        for (const y of [y0, y1]) f.bar([[x, y, z], [nx, y, nz]], 0.045, 0.07);
        f.bar([[e0[0], y0 + 0.03, e0[1]], [e1[0], y1 - 0.03, e1[1]]], 0.03, 0.03).bar([[e0[0], y1 - 0.03, e0[1]], [e1[0], y0 + 0.03, e1[1]]], 0.03, 0.03);
        f.box([(x + nx) / 2, y0, (z + nz) / 2], [0.045, y1 - y0, 0.045], {r: 0.003, seg: 1, turn: -Math.atan2(uz, ux) * 360 / TAU});
    }
    roof.lathe([0, peak - 0.03, 0], [[0, 0], [0.09, 0], [0.075, 0.04], [0.03, 0.07], [0.03, 0.1], [0.055, 0.135], [0.06, 0.165], [0.04, 0.2], [0.012, 0.22], [0, KNOB + 0.03]], {seg: 12});
    if (floor) m.slot('deck').extrude([0, 0, 0], posts.map(([x, z]): P2 => [x * 1.045, z * 1.045]), floor, {r: 0.006});
    return m;
}
function arbourSymbol(size: ItemSize, p: Params): Plan {
    const a = arbourOf(size, p), s = new Plan().dash(polyPath(a.roof), ...a.roof.map(q => linePath(q, [0, 0])));
    if (a.floor) s.soft(polyPath(a.posts.map(([x, z]): P2 => [x * 1.045, z * 1.045])));
    if (p.rail === true) s.line(...range(a.n).filter(i => i !== a.front).map(i => linePath(a.posts[i]!, a.posts[(i + 1) % a.n]!)));
    return s.body(...a.posts.map(([x, z]) => ellipsePath(x, z, 0.06)));
}
/** regular it is as deep as its corners make it: a hexagon stands on two of them, an octagon on its sides */
const regular = (w: number, n: number): number => mm(n === 6 ? w * Math.sin(TAU / 6) : w);

/* ---------- the table and benches of a beer tent ---------- */

/** the boards, the square tube of the legs, and a piece folded up */
const BOARD = 0.028, STEEL = 0.022, PACK = 0.075;
/** a table and its seats as the real ones are; and what lies between a bench and the table's edge, so that knees have room and plates are in reach */
const TABLE = 0.77, SEAT = 0.48, BENCH = 0.25, KNEES = 0.13, BACK = 0.1, BACKED = 0.78;
/** a place at a bench takes this much of its length */
const PLACE = 0.55;
const benchesOf = (p: Params): number => (p.benches === 'none' ? 0 : p.benches === 'one' ? 1 : 2);
const benchDepth = (p: Params): number => BENCH + (p.back === true ? BACK : 0);
const packOf = (p: Params): number => PACK + (p.back === true ? 0.025 : 0);
const tableWidth = (s: ItemSize, p: Params): number => (p.folded === true ? s.d : Math.max(0.3, s.d - benchesOf(p) * (KNEES + benchDepth(p))));

/** A board on two folding loops of steel, `at` the middle of its underside's place on the floor. `back`: ±1, the side a backrest stands on. */
function trestle(m: Model, at: V3, L: number, width: number, h: number, back = 0, backTop = 0): void {
    const boards = m.slot('wood'), f = m.slot('frame'), [x, y, z] = at, inset = Math.min(0.3, L * 0.15), under = y + h - BOARD;
    boards.slats([x, under, z], [L, BOARD, width], width > 0.6 ? 3 : width > 0.3 ? 2 : 1, 'z', {gap: 0.002, r: 0.003});
    boards.box([x, under - 0.028, z], [0.07, 0.028, width - 0.05], {r: 0.003, seg: 1});
    for (const s of [-1, 1]) {
        const lx = x + s * (L / 2 - inset), [wide, narrow] = [(width - STEEL) / 2, Math.max(0.06, (width - 0.09) / 2)], top = under - STEEL / 2 - 0.004;
        boards.box([lx + s * 0.075, under - 0.028, z], [0.07, 0.028, width - 0.05], {r: 0.003, seg: 1});
        f.bar(roundPath([[lx, top, z - narrow], [lx, top, z + narrow], [lx, y + STEEL / 2, z + wide], [lx, y + STEEL / 2, z - wide]], 0.03, 3, true), STEEL, STEEL, {closed: true});
        const mid = y + h * 0.34, half = lerp(wide, narrow, (mid - y) / (top - y));
        f.bar([[lx, mid, z - half], [lx, mid, z + half]], STEEL * 0.8, STEEL * 0.8);
        // the stay that locks the legs open
        f.bar([[lx, mid, z], [lx - s * h * 0.42, under - 0.004, z]], 0.006, 0.02);
    }
    if (!back) return;
    const rear = z + back * width / 2, lean = BACK - 0.024;
    for (const i of [-1, 0, 1]) f.bar([[x + i * (L / 2 - inset), under - 0.02, rear - back * 0.012], [x + i * (L / 2 - inset), under + 0.1, rear + back * 0.004], [x + i * (L / 2 - inset), y + backTop - 0.03, rear + back * lean]], 0.028, 0.008);
    boards.box([x, y + backTop - 0.15, rear + back * (lean + 0.012)], [L, 0.15, 0.022], {r: 0.004, seg: 1});
}
/** The same piece folded: its legs lie flat under the board. */
function folded(m: Model, at: V3, L: number, width: number, legs: number, back: boolean): void {
    const boards = m.slot('wood'), f = m.slot('frame'), [x, y, z] = at, inset = Math.min(0.3, L * 0.15), up = y + PACK - BOARD, narrow = Math.max(0.06, (width - 0.09) / 2);
    boards.slats([x, up, z], [L, BOARD, width], width > 0.6 ? 3 : width > 0.3 ? 2 : 1, 'z', {gap: 0.002, r: 0.003});
    for (const s of [-1, 1]) {
        const hinge = x + s * (L / 2 - inset), foot = hinge - s * Math.min(legs, L / 2 - inset - 0.02), yy = up - 0.006 - STEEL / 2;
        f.bar(roundPath([[hinge, yy, z - narrow], [hinge, yy, z + narrow], [foot, yy, z + narrow], [foot, yy, z - narrow]], 0.03, 3, true), STEEL, STEEL, {closed: true});
        boards.box([hinge + s * 0.075, y, z], [0.07, up - y, width - 0.05], {r: 0.003, seg: 1});
    }
    boards.box([x, y, z], [0.07, up - y, width - 0.05], {r: 0.003, seg: 1});
    if (back) boards.box([x, y + PACK, z], [L, 0.022, 0.15], {r: 0.004, seg: 1});
}
function beerSet(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), n = benchesOf(p), tw = tableWidth(size, p), back = p.back === true, deep = benchDepth(p);
    if (p.folded === true) {
        folded(m, [0, 0, 0], w, tw, TABLE - 0.04, false);
        range(n).forEach(i => folded(m, [0, PACK, n === 2 ? (i ? 1 : -1) * Math.max(BENCH / 2, tw / 4) : 0], w, Math.min(BENCH, tw), SEAT - 0.04, back));
        return m;
    }
    // one bench stands in front; the table is then at the back of the set
    const table = n === 1 ? -d / 2 + tw / 2 : 0, seat = h * SEAT / TABLE;
    trestle(m, [0, 0, table], w, tw, h);
    for (const s of n === 2 ? [-1, 1] : n === 1 ? [1] : []) trestle(m, [0, 0, s * (d / 2 - deep + BENCH / 2)], w, BENCH, seat, back ? s : 0, h);
    return m;
}
function beerSymbol(size: ItemSize, p: Params): Plan {
    const {w, d} = size, n = benchesOf(p), tw = tableWidth(size, p), s = new Plan(), deep = benchDepth(p), boards = tw > 0.6 ? 3 : 2;
    if (p.folded === true) return s.body(rectPath(0, 0, w, d)).line(...range(n === 2 ? 1 : 0).map(() => linePath([-w / 2, 0], [w / 2, 0])), linePath([-w / 2, -d / 2], [w / 2, d / 2]));
    const table = n === 1 ? -d / 2 + tw / 2 : 0;
    s.body(rectPath(0, table, w, tw)).line(...range(boards - 1).map(i => linePath([-w / 2, table - tw / 2 + (i + 1) * tw / boards], [w / 2, table - tw / 2 + (i + 1) * tw / boards])));
    for (const k of n === 2 ? [-1, 1] : n === 1 ? [1] : []) {
        s.soft(rectPath(0, k * (d / 2 - deep + BENCH / 2), w, BENCH));
        if (p.back === true) s.body(rectPath(0, k * (d / 2 - 0.015), w, 0.03));
    }
    return s;
}
function beerBench(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), back = p.back === true;
    trestle(m, [0, 0, back ? BACK / 2 : 0], w, back ? d - BACK : d, back ? h * SEAT / BACKED : h, back ? -1 : 0, h);
    return m;
}

/* ---------- the bar table of a reception ---------- */

function partyTable(size: ItemSize, p: Params): Model {
    const {w, d, h} = size, m = new Model(), f = m.slot('frame'), covered = p.cover === true, lift = covered ? 0.004 : 0, T = 0.03, R = Math.min(w, d) / 2, foot = R * 0.9 - 0.02;
    m.slot('top').extrude([0, h - T - lift, 0], ellipseOutline(w / 2 - lift, d / 2 - lift, 40), T, {r: 0.006});
    f.cylinder([0, 0.1, 0], 0.028, h - T - lift - 0.1, {seg: 12, edge: 0});
    for (const i of range(4)) {
        const [c, s] = [Math.cos(TAU * i / 4), Math.sin(TAU * i / 4)];
        f.tube([[c * 0.02, 0.15, s * 0.02], [c * foot * 0.55, 0.06, s * foot * 0.55], [c * foot, 0.018, s * foot]], 0.014, {sides: 8});
        f.cylinder([c * foot, 0, s * foot], 0.02, 0.022, {seg: 8, edge: 0});
        f.bar([[c * 0.02, h - T - lift - 0.012, s * 0.02], [c * R * 0.6, h - T - lift - 0.012, s * R * 0.6]], 0.024, 0.02);
    }
    if (!covered) return m;
    // a stretch cover: round at the top, drawn in between the four feet, and tight over them
    const cover = m.slot('cover', {doubleSided: true}), e = 0.82, reach = foot + 0.024;
    cover.surface(48, 12, (u, v) => {
        const a = -TAU * u, [c, s] = [Math.cos(a), Math.sin(a)], low = reach / (Math.abs(c) ** e + Math.abs(s) ** e) ** (1 / e), k = 1 - 0.1 * Math.sin(Math.PI * v) ** 1.5;
        return [lerp(low * c, w / 2 * c, v ** 1.6) * k, lerp(0.004, h - 0.012, v), lerp(low * s, d / 2 * s, v ** 1.6) * k];
    });
    cover.extrude([0, h - 0.014, 0], ellipseOutline(w / 2, d / 2, 40), 0.014, {r: 0.005});
    return m;
}

/* ---------- the catalogue ---------- */

const PARTY = ['gartenparty', 'gartenfest', 'fest', 'feier', 'party', 'event', 'garden party'];
const TENT_WORDS = ['pavillon', 'pavillion', 'pavilion', 'zelt', 'gartenzelt', 'überdachung', 'sonnenschutz', 'regenschutz', 'gazebo', 'canopy', 'tent', 'shelter'];
const CLOTH = slot('roof', 'Dach', 'Roof', fabric('#f1efe8', 'smooth')), SIDE_WALLS = slot('walls', 'Seitenwände', 'Side walls', fabric('#f1efe8', 'smooth'));
const WINDOWS = slot('window', 'Fenster', 'Windows', plain('glass'));
const SPRUCE = wood('pine'), GREEN = painted('#3e6a4c');
const GAZEBO_3 = {w: 3, d: 3, h: 2.8};
const SET = (tw: number): ItemSize => ({w: 2.2, d: mm(tw + 2 * (KNEES + BENCH)), h: TABLE});
const BENCHES = choice('benches', 'Bänke', 'Benches', [['two', 'Zwei, beidseitig', 'Two, one on each side'], ['one', 'Eine, vorn', 'One, in front'], ['none', 'Keine, nur der Tisch', 'None, the table alone']]);
const BACKREST = flag('back', 'Bänke mit Rückenlehne', 'Benches with backrests');

export const party: ItemType[] = [
    {
        id: 'pavilion-folding', category: 'outdoor', mount: 'floor', shelter: true, name: {de: 'Faltpavillon', en: 'Pop-up gazebo'},
        keywords: [...PARTY, ...TENT_WORDS, 'faltzelt', 'klappzelt', 'klapppavillon', 'partyzelt', 'eventzelt', 'marktzelt', 'marktstand', 'flohmarkt', 'scherengitter', 'folding gazebo', 'pop-up tent', 'event tent', 'market stall', 'marquee'],
        size: {w: 3, d: 3, h: 3.2}, min: {w: 2, d: 2, h: 2.7}, max: {w: 8, d: 4.5, h: 3.8},
        sizes: [{label: '3 × 3 m', size: {w: 3, d: 3, h: 3.2}}, {label: '3 × 4,5 m', size: {w: 4.5, d: 3, h: 3.2}}, {label: '3 × 6 m', size: {w: 6, d: 3, h: 3.2}}],
        params: [...wallParams({back: 'none', left: 'none', right: 'none', front: 'none'}), ANCHORS],
        facts: s => { const r = foldingOf(s); return shelterFacts(r.passage, r.eave, s.w, s.d); },
        slots: [CLOTH, SIDE_WALLS, WINDOWS, slot('frame', 'Gestell', 'Frame', metal('aluminium'))],
        build: (s, p) => foldingPavilion(s, p).parts(), symbol: (s, p) => foldingSymbol(s, p).paths,
    },
    {
        id: 'party-tent', category: 'outdoor', mount: 'floor', shelter: true, name: {de: 'Partyzelt', en: 'Party tent'},
        keywords: [...PARTY, ...TENT_WORDS, 'festzelt', 'bierzelt', 'eventzelt', 'gartenzelt', 'lagerzelt', 'zeltfest', 'hochzeit', 'marquee', 'event tent', 'wedding'],
        size: {w: 4, d: 8, h: 2.85}, min: {w: 2.5, d: 2, h: 2.3}, max: {w: 8, d: 20, h: 4},
        sizes: [
            {label: '3 × 6 m', size: {w: 3, d: 6, h: 2.65}}, {label: '4 × 6 m', size: {w: 4, d: 6, h: 2.85}}, {label: '4 × 8 m', size: {w: 4, d: 8, h: 2.85}},
            {label: '5 × 10 m', size: {w: 5, d: 10, h: 3.05}}, {label: '6 × 12 m', size: {w: 6, d: 12, h: 3.25}},
        ],
        params: [...wallParams({back: 'closed', left: 'window', right: 'window', front: 'door'}), ANCHORS],
        facts: s => { const r = tentOf(s); return [fact('passage', 'Seitenhöhe', 'Height at the sides', metre(r.eave)), fact('area', 'Überdachte Fläche', 'Covered area', area(s.w * s.d))]; },
        slots: [CLOTH, SIDE_WALLS, WINDOWS, slot('frame', 'Gestänge', 'Poles', metal('steel'))],
        build: (s, p) => partyTent(s, p).parts(), symbol: (s, p) => tentSymbol(s, p).paths,
    },
    {
        id: 'pavilion-garden', category: 'outdoor', mount: 'floor', shelter: true, name: {de: 'Gartenpavillon', en: 'Garden gazebo'},
        keywords: [...PARTY, ...TENT_WORDS, 'gartenlaube', 'laube', 'metallpavillon', 'holzpavillon', 'terrassenpavillon', 'vorhänge', 'mückennetz', 'moskitonetz', 'insektenschutz', 'pergola', 'garden pavilion', 'mosquito net', 'curtains'],
        size: GAZEBO_3, min: {w: 2.4, d: 2.4, h: 2.5}, max: {w: 6, d: 6, h: 3.6},
        sizes: [{label: '3 × 3 m', size: GAZEBO_3}, {label: '3 × 4 m', size: {w: 4, d: 3, h: 2.8}}, {label: '3,65 × 3,65 m', size: {w: 3.65, d: 3.65, h: 2.95}}, {label: '4 × 4 m', size: {w: 4, d: 4, h: 3.05}}],
        params: [
            choice('posts', 'Pfosten', 'Posts', [['metal', 'Metall, schlank', 'Metal, slim'], ['wood', 'Holz, kräftig', 'Wood, sturdy']]), flag('vent', 'Dachhaube mit Lüftung', 'Vented top', true),
            choice('curtains', 'An den Pfosten', 'At the posts', [['none', 'Nichts', 'Nothing'], ['curtains', 'Vorhänge, zurückgebunden', 'Curtains, tied back'], ['net', 'Mückennetz, zurückgebunden', 'Mosquito net, tied back']]),
        ],
        wears: p => ({...(p.posts === 'wood' ? {frame: wood('larch')} : {}), ...(p.curtains === 'net' ? {curtain: plain('fabric-sheer')} : {})}),
        facts: (s, p) => { const r = gazeboOf(s, p); return shelterFacts(r.passage, r.eave, s.w, s.d); },
        slots: [slot('roof', 'Dach', 'Roof', fabric('#b8ae9b', 'coarse')), slot('frame', 'Gestell', 'Frame', painted('#3a3d40')), slot('curtain', 'Vorhänge', 'Curtains', fabric('#e7e1d3'))],
        build: (s, p) => gardenPavilion(s, p).parts(), symbol: (s, p) => gazeboSymbol(s, p).paths,
    },
    {
        id: 'pavilion-wood', category: 'outdoor', mount: 'floor', shelter: true, name: {de: 'Holzpavillon', en: 'Wooden gazebo'},
        keywords: [...PARTY, ...TENT_WORDS, 'gartenlaube', 'laube', 'gartenpavillon', 'sechseck', 'sechseckig', 'achteck', 'achteckig', 'salettl', 'teehaus', 'musikpavillon', 'hexagonal', 'octagonal', 'summerhouse', 'bandstand', 'arbour'],
        size: {w: 3.5, d: regular(3.5, 6), h: 3.35}, min: {w: 2.4, d: 2.1, h: 2.9}, max: {w: 6, d: 6, h: 4.5},
        params: [
            choice('sides', 'Grundriss', 'Plan', [['six', 'Sechseckig', 'Hexagonal'], ['eight', 'Achteckig', 'Octagonal']]),
            flag('rail', 'Brüstung', 'Parapet', true), flag('floor', 'Holzboden', 'Wooden floor', true),
        ],
        resized: (s, from, to) => (from.sides === to.sides ? s : {...s, d: regular(s.w, cornersOf(to))}),
        facts: (s, p) => { const a = arbourOf(s, p); return [fact('passage', 'Durchgangshöhe', 'Headroom', metre(a.passage)), fact('eave', 'Traufhöhe', 'Eave height', metre(a.eave))]; },
        slots: [slot('wood', 'Holz', 'Wood', wood('larch')), slot('roof', 'Dach', 'Roof', plain('roof-bitumen')), slot('deck', 'Boden', 'Floor', wood('larch'))],
        build: (s, p) => woodPavilion(s, p).parts(), symbol: (s, p) => arbourSymbol(s, p).paths,
    },
    {
        id: 'beer-set', category: 'outdoor', mount: 'floor', kinds: true, name: {de: 'Bierzeltgarnitur', en: 'Beer table set'},
        keywords: [...PARTY, 'biergarnitur', 'bierzeltgarnitur', 'festzeltgarnitur', 'festgarnitur', 'biertisch', 'bierbank', 'bierbänke', 'bierzelt', 'biergarten', 'klapptisch', 'klappbank', 'festzelt', 'beer bench', 'beer table', 'folding table', 'trestle table', 'picnic table'],
        size: SET(0.5), min: {w: 1.1, d: 0.4}, max: {w: 2.5, d: 1.8}, resize: {h: false},
        sizes: [
            {label: {de: 'Tisch 50 cm, zwei Bänke', en: 'Table 50 cm, two benches'}, size: SET(0.5), params: {benches: 'two', back: false, folded: false}},
            {label: {de: 'Tisch 70 cm, zwei Bänke', en: 'Table 70 cm, two benches'}, size: SET(0.7), params: {benches: 'two', back: false, folded: false}},
            {label: {de: 'Nur Tisch 50 cm', en: 'Table alone, 50 cm'}, size: {w: 2.2, d: 0.5, h: TABLE}, params: {benches: 'none', folded: false}},
            {label: {de: 'Nur Tisch 70 cm', en: 'Table alone, 70 cm'}, size: {w: 2.2, d: 0.7, h: TABLE}, params: {benches: 'none', folded: false}},
        ],
        params: [BENCHES, BACKREST, flag('folded', 'Zusammengeklappt und gestapelt', 'Folded up and stacked')],
        silent: p => (p.benches === 'none' ? ['back'] : []),
        // benches come and go beside the table, which keeps its width; folded up, the set is a stack as wide as its table
        resized: (s, from, to) => {
            if (['benches', 'back', 'folded'].every(k => from[k] === to[k])) return s;
            const tw = tableWidth(s, from), n = benchesOf(to);
            return to.folded === true ? {w: s.w, d: mm(tw), h: mm(PACK + (n ? packOf(to) : 0))} : {w: s.w, d: mm(tw + n * (KNEES + benchDepth(to))), h: from.folded === true ? TABLE : s.h};
        },
        facts: (s, p) => {
            const n = benchesOf(p), places = n * Math.max(1, Math.floor(s.w / PLACE + 1e-6));
            return [
                fact('table', 'Tischplatte', 'Table top', metres(s.w, tableWidth(s, p))),
                ...(n && p.folded !== true ? [fact('seat', 'Sitzhöhe', 'Seat height', metre(s.h * SEAT / TABLE)), fact('places', 'Sitzplätze', 'Seats', {de: String(places), en: String(places)})] : []),
            ];
        },
        slots: [slot('wood', 'Bretter', 'Boards', SPRUCE), slot('frame', 'Gestell', 'Frame', GREEN)],
        build: (s, p) => beerSet(s, p).parts(), symbol: (s, p) => beerSymbol(s, p).paths,
    },
    {
        id: 'beer-bench', category: 'outdoor', mount: 'floor', name: {de: 'Bierbank', en: 'Beer bench'},
        keywords: [...PARTY, 'bierbank', 'bierbänke', 'festzeltbank', 'festbank', 'klappbank', 'sitzbank', 'bierzeltgarnitur', 'biergarnitur', 'bierzelt', 'biergarten', 'beer bench', 'folding bench'],
        size: {w: 2.2, d: BENCH, h: SEAT}, min: {w: 1.1, d: 0.22}, max: {w: 2.5, d: 0.5}, resize: {h: false},
        params: [flag('back', 'Rückenlehne', 'Backrest')],
        resized: (s, from, to) => (from.back === to.back ? s : to.back === true ? {w: s.w, d: mm(s.d + BACK), h: BACKED} : {w: s.w, d: mm(Math.max(0.22, s.d - BACK)), h: SEAT}),
        facts: (s, p) => [fact('seat', 'Sitzhöhe', 'Seat height', metre(p.back === true ? s.h * SEAT / BACKED : s.h))],
        slots: [slot('wood', 'Bretter', 'Boards', SPRUCE), slot('frame', 'Gestell', 'Frame', GREEN)],
        build: (s, p) => beerBench(s, p).parts(),
        symbol: (s, p) => (p.back === true ? new Plan().soft(rectPath(0, BACK / 2, s.w, s.d - BACK)).body(rectPath(0, -s.d / 2 + 0.015, s.w, 0.03)) : new Plan().soft(rectPath(0, 0, s.w, s.d))).paths,
    },
    {
        id: 'party-table', category: 'outdoor', mount: 'floor', surface: 1, name: {de: 'Party-Stehtisch', en: 'Party bar table'},
        keywords: [...PARTY, 'stehtisch', 'husse', 'stehtischhusse', 'stretchhusse', 'bistrotisch', 'klappstehtisch', 'empfang', 'sektempfang', 'cocktail table', 'poseur table', 'high table', 'stretch cover'],
        size: {w: 0.8, d: 0.8, h: 1.1}, min: {w: 0.6, d: 0.6, h: 1}, max: {w: 1, d: 1, h: 1.2},
        sizes: [{label: 'Ø 70 cm', size: {w: 0.7, d: 0.7, h: 1.1}}, {label: 'Ø 80 cm', size: {w: 0.8, d: 0.8, h: 1.1}}, {label: 'Ø 85 cm', size: {w: 0.85, d: 0.85, h: 1.1}}],
        params: [flag('cover', 'Husse', 'Stretch cover')],
        slots: [slot('top', 'Platte', 'Top', plastic('#efeee8', 'matt')), slot('frame', 'Gestell', 'Frame', metal('steel')), slot('cover', 'Husse', 'Cover', fabric('#f4f2ec', 'smooth'))],
        build: (s, p) => partyTable(s, p).parts(),
        symbol: (s, p) => new Plan().body(ellipsePath(0, 0, s.w / 2, s.d / 2)).line(...(p.cover === true ? [polyPath([[0.9 * s.w / 2, 0], [0, 0.9 * s.d / 2], [-0.9 * s.w / 2, 0], [0, -0.9 * s.d / 2]])] : [linePath([-0.45 * s.w, 0], [0.45 * s.w, 0]), linePath([0, -0.45 * s.d], [0, 0.45 * s.d])])).paths,
    },
];

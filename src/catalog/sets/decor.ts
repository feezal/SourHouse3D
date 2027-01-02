// Curtains, rugs, pictures, mirrors, clocks, books, vases, stoves.
import type {V3} from '../../geom/mesh.ts';
import {
    Model, Plan, ellipseOutline, ellipsePath, fabric, lacquer, linePath, metal, painted, plain, polyPath, rectOutline, rectPath,
    spline, wood,
} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {DECO, random} from '../kit/cabinet.ts';
import type {Finish} from '../../model/types.ts';
import {leant, printed, shifted} from '../hang.ts';
import type {Frame, Hung, ItemPart, ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][], def = options[0]![0]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: def, options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const BLACK = painted('#26262a');
const thin = ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0, w, d)).paths;
const round = ({w, d}: ItemSize) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).paths;

// ---- textiles ----

const GATHERED = 0.24;
/** Two curtains on a rod (or one), drawn as closed; `closed` 0 = pushed together at the ends. */
function curtain({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), closed = Math.min(1, Math.max(0, Number(p.closed))), one = p.panels === 'one', pw = one ? w - 0.1 : (w - 0.1) / 2;
    const y = h - 0.03, hem = 0.015, z = 0, waves = Math.min(18, Math.max(3, Math.round(pw / 0.15))), top = y - 0.035;
    for (const s of one ? [-1] : [-1, 1]) {
        const moves = {motion: {type: 'gather', to: GATHERED} as const, pivot: [s * (w / 2 - 0.05), 0, 0] as V3, state: 1 - closed};
        m.slot(p.sheer ? 'sheer' : 'fabric', {doubleSided: true, ...moves}).drape([s * (w / 2 - 0.05 - pw / 2), hem, z], [pw, top - hem, d - 0.01], waves, {thickness: 0});
        for (let i = 0; i < waves; i++) {
            const x = s * (w / 2 - 0.05) - s * pw * (i + 0.5) / waves;
            m.slot('rod', moves).lathe([x - 0.004, y, z], [[0.0195, 0], [0.0225, 0], [0.0225, 0.008], [0.0195, 0.008], [0.0195, 0]], {roll: 90, seg: 14});
        }
    }
    const rod = m.slot('rod');
    rod.cylinder([-w / 2 + 0.03, y, z], 0.0125, w - 0.06, {roll: 90});
    for (const s of [-1, 1]) {
        rod.sphere([s * (w / 2 - 0.022), y - 0.022, z], 0.022, {seg: 14});
        rod.cylinder([s * (w / 2 - 0.075), y, -d / 2 + 0.005], 0.007, d / 2 - 0.005, {tilt: -90}).cylinder([s * (w / 2 - 0.075), y, -d / 2], 0.025, 0.007, {tilt: -90});
    }
    return m;
}
function curtainSymbol({w, d}: ItemSize, p: Params) {
    const closed = Number(p.closed), one = p.panels === 'one', full = one ? w - 0.1 : (w - 0.1) / 2, pw = full * (GATHERED + (1 - GATHERED) * closed);
    const plan = new Plan().dash(linePath([-w / 2, 0], [w / 2, 0])), n = Math.min(18, Math.max(3, Math.round(full / 0.15))) * 6, amp = (d - 0.01) / 2;
    for (const s of one ? [-1] : [-1, 1]) {
        plan.line(linePath(...Array.from({length: n + 1}, (_, i): P2 => [s * (w / 2 - 0.05 - pw * i / n), Math.sin(i / 6 * 2 * Math.PI) * amp])));
    }
    return plan.paths;
}

const fringe = (m: Model, w: number, d: number, side: number) => {
    const n = Math.round(d / 0.03);
    for (let i = 0; i < n; i++) m.slot('fringe').box([side * (w / 2 - 0.02), 0.001, -d / 2 + d * (i + 0.5) / n], [0.04, 0.003, 0.008], {r: 0});
};

// ---- on the wall ----

/** A frame of four mitred strips around an opening, profile `t` wide, `d` deep, its back at the wall. */
function frameOf(m: Model, w: number, h: number, d: number, t: number): void {
    const s: P2[] = [[-t / 2, -d / 2], [t / 2, -d / 2], [t / 2, d / 2 - 0.002], [t / 2 - 0.002, d / 2], [-t / 2 + 0.002, d / 2], [-t / 2, d / 2 - 0.002]];
    const [x, y] = [w / 2 - t / 2, h / 2 - t / 2];
    m.slot('frame').tube([[-x, y + h / 2, 0], [x, y + h / 2, 0], [x, h / 2 - y, 0], [-x, h / 2 - y, 0]], t / 2, {closed: true, section: s, up: [0, 0, 1]});
}
const clip = (pts: P2[], w: number, h: number): P2[] => pts.map(([x, y]) => [Math.max(-w / 2, Math.min(w / 2, x)), Math.max(0, Math.min(h, y))]);
/** Quiet abstract motifs of a few flat shapes; `w` × `h` is the paper, its lower edge at y = 0 of the group. */
function motif(m: Model, kind: string, w: number, h: number): void {
    const lay = (slot_: string, pts: P2[], level: number) => m.slot(slot_).extrude([0, 0, 0.0006 + level * 0.0004], clip(pts, w, h), 0.0004, {axis: 'z'});
    const disc = (x: number, y: number, r: number): P2[] => ellipseOutline(r, r, 40).map(([a, b]) => [a + x, b + y]);
    const u = Math.min(w, h);
    if (kind === 'hills') {
        lay('art2', disc(w * 0.17, h * 0.68, u * 0.13), 0);
        const hill = (base: number, amp: number, ph: number): P2[] => [[-w / 2, 0], [w / 2, 0], ...Array.from({length: 25}, (_, i): P2 => [w / 2 - w * i / 24, h * (base + amp * Math.sin(i / 24 * 5 + ph))])];
        lay('art3', hill(0.42, 0.07, 1.2), 1);
        lay('art1', hill(0.27, 0.06, 3.4), 2);
        lay('art2', hill(0.13, 0.035, 0.3), 3);
    } else if (kind === 'arches') {
        const arch = (x: number, y: number, r: number, foot: number): P2[] => [[x - r, foot], [x + r, foot], ...Array.from({length: 21}, (_, i): P2 => [x + r * Math.cos(Math.PI * i / 20), y + r * Math.sin(Math.PI * i / 20)])];
        const y = h * 0.42;
        ['art1', 'paper', 'art2', 'paper', 'art3'].forEach((s, i) => lay(s, arch(0, y, u * (0.36 - i * 0.065), h * 0.18), i));
        lay('art3', disc(w * 0.22, h * 0.85, u * 0.055), 0);
    } else if (kind === 'shapes') {
        lay('art3', disc(-w * 0.12, h * 0.62, u * 0.24), 0);
        lay('art1', spline<P2>([[-w * 0.32, h * 0.2], [w * 0.05, h * 0.14], [w * 0.34, h * 0.3], [w * 0.22, h * 0.5], [-w * 0.05, h * 0.42], [-w * 0.26, h * 0.4]], 6, true), 1);
        lay('art2', disc(w * 0.2, h * 0.72, u * 0.09), 2);
        lay('art2', [[-w * 0.36, h * 0.1], [w * 0.36, h * 0.1], [w * 0.36, h * 0.112], [-w * 0.36, h * 0.112]], 0);
    } else if (kind === 'lines') {
        for (let i = 0; i < 9; i++) {
            const y = h * (0.16 + i * 0.075), t = h * 0.016;
            const top = Array.from({length: 25}, (_, k): P2 => [-w * 0.38 + w * 0.76 * k / 24, y + Math.exp(-(((k - 9 - i * 0.7) / 4) ** 2)) * h * 0.09]);
            lay(i % 4 === 1 ? 'art2' : 'art1', [...top, ...top.map(([a, b]): P2 => [a, b - t]).reverse()], 0);
        }
    }
}
const MOTIFS: [string, string, string][] = [['hills', 'Hügel', 'Hills'], ['arches', 'Bögen', 'Arches'], ['shapes', 'Formen', 'Shapes'], ['lines', 'Linien', 'Lines'], ['none', 'Leer', 'Blank']];
const STYLES: [string, string, string][] = [['frame', 'Mit Rahmen', 'Framed'], ['poster', 'Poster ohne Rahmen', 'Poster without a frame'], ['canvas', 'Leinwand', 'Canvas']];
const PICTURE_PARAMS = [choice('style', 'Ausführung', 'Style', STYLES), flag('mat', 'Passepartout', 'Mat', true)];
/** The frame's width, the mat's width, and what of the picture is seen. */
function pictureField({w, h}: {w: number; h: number}, p: Params): {t: number; mat: number; y: number; field: {w: number; h: number}} {
    const framed = p.style === 'frame', t = framed ? Math.min(0.022, w * 0.06) : 0, mat = p.mat && p.style !== 'canvas' ? Math.min(w, h) * 0.11 : 0;
    // the sheet reaches 2 mm under the frame
    const under = framed ? 0.002 : 0;
    return {t, mat, y: t - under + mat, field: {w: w - 2 * (t - under + mat), h: h - 2 * (t - under + mat)}};
}
function picture({w, d, h}: ItemSize, p: Params, hung?: Hung): ItemPart[] {
    const m = new Model(), {t, mat, y, field} = pictureField({w, h}, p);
    let z: number;
    if (p.style === 'frame') {
        frameOf(m, w, h, d, t);
        const [iw, ih] = [field.w + 2 * mat, field.h + 2 * mat];
        // a little behind the frame's front, but in a very flat one still before the backing
        z = Math.max(d / 2 - 0.009, -d / 2 + 0.0098);
        m.slot('frame').box([0, y - mat, -d / 2 + 0.003], [iw, ih, 0.004], {r: 0});
        m.slot(mat ? 'mat' : 'paper').box([0, y - mat, z - 0.003], [iw, ih, 0.003], {r: 0});
    } else if (p.style === 'poster') {
        z = -d / 2 + 0.003;
        m.slot(mat ? 'mat' : 'paper').box([0, 0, -d / 2 + 0.001], [w, h, 0.002], {r: 0});
    } else {
        z = d / 2 - 0.0025;
        m.slot('paper').box([0, 0, -0.0015], [w, h, d - 0.003], {r: 0.001});
    }
    if (hung) return [...m.parts(), printed('paper', [0, y, z + 0.001], field, hung)];
    m.group({at: [0, y, z]}, () => {
        if (mat) m.slot('paper').box([0, 0, 0.0001], [field.w, field.h, 0.0008], {r: 0});
        motif(m, String(p.motif), field.w, field.h);
    });
    return m.parts();
}
/** x, y, w, h as shares of the wall */
const GALLERY = [[0, 0.3, 0.4, 0.7, 'arches'], [0, 0, 0.4, 0.3, 'lines'], [0.4, 0.52, 0.34, 0.48, 'shapes'], [0.4, 0, 0.34, 0.52, 'hills'], [0.74, 0.6, 0.26, 0.4, 'lines'], [0.74, 0, 0.26, 0.6, 'arches']] as const;
function gallery({w, h}: {w: number; h: number}, p: Params): Frame[] {
    const g = 0.04;
    return GALLERY.map(([x, y, a, b]) => {
        const size = {w: a * (w + g) - g, h: b * (h + g) - g};
        return {x: -w / 2 + x * (w + g) + size.w / 2, y: y * (h + g), ...size, field: pictureField(size, p).field};
    });
}
/** What stands on a picture ledge: x and w as shares of its length, its height in metres, the motif. */
const LEANING = [[0.02, 0.3, 0.4, 'arches'], [0.24, 0.21, 0.27, 'lines'], [0.52, 0.4, 0.3, 'hills'], [0.68, 0.3, 0.4, 'shapes']] as const;
const LEAN = 5, LIP = 0.012;
function onLedge({w, h}: ItemSize, p: Params): Frame[] {
    const few = w < 0.8, list = LEANING.slice(0, few ? 2 : 4), at = few ? 1.9 : 1, y = Math.min(0.012, h * 0.3), each = Number(p.count);
    // each a little further forward than its neighbour, so they overlap as they do at home
    return list.slice(0, each).map(([x, k, high]) => {
        const size = {w: Math.min(k, w * 0.46), h: high};
        return {x: Math.min(w / 2 - size.w / 2 - 0.01, -w / 2 + x * at * w + size.w / 2 + 0.01), y, ...size, field: pictureField(size, {...p, style: 'frame'}).field};
    });
}
const leaning = (d: number, i: number): number => -d / 2 + 0.047 + (i % 2) * 0.026;
const artSlots = (a: string, b: string, c: string): SlotSpec[] => [
    slot('frame', 'Rahmen', 'Frame', wood()), slot('mat', 'Passepartout', 'Mat', plain('paper', '#f6f4ee')), slot('paper', 'Hintergrund', 'Background', plain('paper', '#ece4d4')),
    slot('art1', 'Farbe 1', 'Colour 1', plain('paper', a)), slot('art2', 'Farbe 2', 'Colour 2', plain('paper', b)), slot('art3', 'Farbe 3', 'Colour 3', plain('paper', c)),
];

// ---- fire ----

/** A few flames, `w` wide and `h` high, on logs. */
function fire(m: Model, w: number, d: number, h: number): void {
    const rnd = random(7);
    for (const [x, z, turn] of [[-0.06, 0.03, 80], [0.07, -0.02, 100], [0, 0, 65]] as const) m.slot('logs').cylinder([x * w * 2 - Math.sin(turn * Math.PI / 180) * w * 0.3, z > 0.02 ? 0.03 : 0.03 + Math.abs(x) * 0.02, z * d * 3], Math.min(0.03, h * 0.1), w * 0.6, {roll: 90, turn: turn - 90, seg: 10});
    for (let i = 0; i < 6; i++) {
        const x = (i / 5 - 0.5) * w * 0.62, k = 1 - Math.abs(i - 2.5) / 4.2, r = Math.min(w * 0.055, h * 0.1) * (0.8 + rnd() * 0.5), fh = h * k * (0.65 + rnd() * 0.35), z = (rnd() - 0.5) * d * 0.35, bend = (rnd() - 0.5) * r * 0.5;
        const path = spline<V3>([[x, 0.02, z], [x + bend * 0.4, 0.02 + fh * 0.35, z], [x - bend * 0.5, 0.02 + fh * 0.7, z], [x + bend * 0.3, 0.02 + fh, z]], 4);
        m.slot(i % 2 ? 'fire' : 'fire2', {glow: true}).tube(path, r, {sides: 8, scale: t => Math.max(0.02, Math.sin(Math.PI * Math.min(1, (t + 0.12) * 0.9)) ** 0.8 * (1 - t * 0.35))});
    }
}
const fireSlots = [slot('logs', 'Holz', 'Logs', wood('oak-smoked')), slot('fire', 'Feuer', 'Fire', plain('plastic', '#f58a2c')), slot('fire2', 'Feuer hell', 'Bright fire', plain('plastic', '#ffc65a'))];
const FIRE_LIGHT = '#ff9a4a';

function stove({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), top = Math.min(1.12, h - 0.02), low = 0.42, winH = 0.44, front = d / 2 - 0.02;
    const roundBody = p.shape === 'round', corner = roundBody ? Math.min(w, d) * 0.42 : 0.03;
    b.slab([0, 0, 0], [w * 0.92, 0.03, d * 0.9], {corner, r: 0.004});
    b.slab([0, 0.03, 0], [w - 0.02, low - 0.03, d - 0.02], {corner, r: 0.004});
    b.slab([0, low + winH, 0], [w - 0.02, top - 0.04 - low - winH, d - 0.02], {corner, r: 0.004}).slab([0, top - 0.035, 0], [w, 0.035, d], {corner: corner + 0.01, r: 0.006});
    // the firebox: back and side posts, a pane round the front
    const o = rectOutline(w - 0.02, d - 0.02, corner, 8), cut = roundBody ? -d * 0.02 : d / 2 - 0.09, wall = 0.03;
    const [ox, ix] = [w / 2 - 0.01, w / 2 - 0.01 - wall];
    b.extrude([0, low, 0], [[-ox, cut], ...o.filter(([, z]) => z < cut - 0.001), [ox, cut], [ix, cut], [w / 2 - 0.05, -d / 2 + 0.05], [-(w / 2 - 0.05), -d / 2 + 0.05], [-ix, cut]], winH, {crease: 30});
    const pane = o.filter(([, z]) => z > cut).sort((a, c) => a[0] - c[0]);
    if (roundBody) m.slot('glass', {glass: true, doubleSided: true}).surface(pane.length - 1, 1, (u, v) => {
        const [x, z] = pane[Math.round(u * (pane.length - 1))]!;
        return [x * 0.99, low + v * winH, z * 0.99];
    });
    else {
        b.extrude([0, low + winH / 2, front], rectOutline(w - 0.03, winH), 0.02, {axis: 'z', holes: [rectOutline(w - 0.13, winH - 0.09, 0.012)]});
        m.slot('glass', {glass: true}).box([0, low + 0.045, front], [w - 0.12, winH - 0.09, 0.004], {r: 0});
        for (const s of [-1, 1]) b.box([s * (w / 2 - 0.02), low, front - 0.03], [0.018, winH, 0.08], {r: 0});
    }
    if (p.fire) m.group({at: [0, low + 0.005, roundBody ? 0.03 : 0]}, () => fire(m, w * 0.62, d * 0.6, winH * 0.72));
    m.slot('metal').handle([w * 0.36, low + winH * 0.5, roundBody ? d * 0.33 : front + 0.01], 'bar', 0.2, {vertical: true, out: 0.022, r: 0.006});
    if (h > top + 0.05) b.cylinder([0, top, -d * 0.1], 0.075, h - top, {seg: 24}).cylinder([0, top, -d * 0.1], 0.085, 0.03).cylinder([0, h - 0.015, -d * 0.1], 0.11, 0.015);
    return m;
}

function fireplace({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), b = m.slot('body'), oh = Math.min(0.42, h * 0.42), ow = w * 0.68, y = h * 0.2;
    b.extrude([0, h / 2 - 0.03, -0.01], rectOutline(w - 0.06, h - 0.06), d - 0.02, {axis: 'z', r: 0.002, holes: [rectOutline(ow, oh).map(([a, c]): P2 => [a, c + y + oh / 2 - h / 2 + 0.03])]});
    m.slot('inside').box([0, y, -d / 2 + 0.012], [ow + 0.02, oh, 0.01], {r: 0}).box([0, y, 0], [ow, 0.012, d - 0.04], {r: 0});
    b.box([0, h - 0.06, 0], [w, 0.06, d], {r: 0.004}).box([0, 0, 0], [w, 0.05, d], {r: 0.004});
    const [x0, z] = [ow / 2, d / 2 - 0.016];
    m.slot('trim').bar([[-x0, y, z], [x0, y, z], [x0, y + oh, z], [-x0, y + oh, z]], 0.012, 0.012, {closed: true});
    if (p.fire) m.group({at: [0, y + 0.012, 0]}, () => {
        m.group({at: [-ow * 0.24, 0, 0]}, () => fire(m, ow * 0.5, d * 0.5, oh * 0.6));
        m.group({at: [ow * 0.24, 0, 0], mirror: true}, () => fire(m, ow * 0.5, d * 0.5, oh * 0.68));
    });
    m.slot('glass', {glass: true}).box([0, y + 0.004, z - 0.008], [ow - 0.004, oh - 0.008, 0.004], {r: 0});
    return m;
}

const decor_ = (o: Omit<ItemType, 'category' | 'mount'> & Partial<Pick<ItemType, 'category' | 'mount'>>): ItemType => ({category: 'decor', mount: 'floor', ...o});
const BOOKS = [slot(DECO[0]!, 'Bücher 1', 'Books 1', plain('paper', '#c8bfae')), slot(DECO[1]!, 'Bücher 2', 'Books 2', plain('paper', '#5f6f63')), slot(DECO[2]!, 'Bücher 3', 'Books 3', plain('paper', '#a65f3e'))];
const rugSizes = (...s: [number, number][]) => s.map(([w, d]) => ({label: `${Math.round(w * 100)} × ${Math.round(d * 100)}`, size: {w, d, h: 0.012}}));

export const decor: ItemType[] = [
    decor_({
        id: 'curtain', name: {de: 'Vorhang', en: 'Curtains'}, keywords: ['vorhang', 'gardine', 'store', 'fenster', 'curtain', 'drapes'], mount: 'wall', snapBack: true, fromWall: true, elevation: 0.02,
        size: {w: 2, d: 0.13, h: 2.4}, min: {w: 0.6, d: 0.08, h: 0.6}, max: {w: 8, d: 0.2, h: 5},
        params: [
            {id: 'closed', label: {de: 'Zugezogen', en: 'Drawn'}, type: 'number', default: 0, min: 0, max: 1, step: 0.05, unit: ''},
            choice('panels', 'Schals', 'Panels', [['two', 'Zwei', 'Two'], ['one', 'Einer', 'One']]), flag('sheer', 'Transparent', 'Sheer', false),
        ],
        slots: [slot('fabric', 'Stoff', 'Fabric', fabric('#cdc3b2')), slot('sheer', 'Gardine', 'Sheer', plain('fabric-sheer')), slot('rod', 'Stange', 'Rod', BLACK)],
        build: (s, p) => curtain(s, p).parts(), symbol: curtainSymbol,
    }),
    decor_({
        id: 'rug', name: {de: 'Teppich', en: 'Rug'}, keywords: ['teppich', 'läufer', 'vorleger', 'rug', 'carpet'], surface: 1, size: {w: 2.3, d: 1.6, h: 0.012},
        sizes: rugSizes([0.8, 1.5], [1.2, 1.7], [1.7, 1.2], [2.4, 1.7], [3, 2], [3.5, 2.5], [2.5, 0.8]), min: {w: 0.4, d: 0.4, h: 0.005}, max: {w: 6, d: 5, h: 0.05},
        params: [flag('fringe', 'Fransen', 'Fringe', true)], slots: [slot('fabric', 'Teppich', 'Rug', plain('rug')), slot('fringe', 'Fransen', 'Fringe', fabric('#e8e0cf', 'smooth'))],
        build: ({w, d, h}, p) => {
            const m = new Model(), k = p.fringe ? 0.035 : 0;
            m.slot('fabric').slab([0, 0, 0], [w - 2 * k, h, d], {corner: 0.04, r: h * 0.4});
            if (p.fringe) for (const s of [-1, 1]) fringe(m, w, d, s);
            return m.parts();
        },
        symbol: ({w, d}, p) => {
            const k = p.fringe ? 0.035 : 0, plan = new Plan().soft(rectPath(0, 0, w - 2 * k, d, 0.012)).line(rectPath(0, 0, w - 2 * k - 0.16, d - 0.16));
            if (k) for (const s of [-1, 1]) plan.line(linePath(...Array.from({length: Math.round(d / 0.05) + 1}, (_, i): P2 => [s * (w / 2 - (i % 2 ? 0 : k)), -d / 2 + 0.02 + (d - 0.04) * i / Math.round(d / 0.05)])));
            return plan.paths;
        },
    }),
    decor_({
        id: 'rug-round', name: {de: 'Teppich, rund', en: 'Rug, round'}, keywords: ['teppich', 'rund', 'hochflor', 'jute', 'rug'], surface: 1, size: {w: 1.6, d: 1.6, h: 0.015}, min: {w: 0.5, d: 0.5, h: 0.005}, max: {w: 4, d: 4, h: 0.05},
        slots: [slot('fabric', 'Teppich', 'Rug', {material: 'carpet', color: '#c3ab80', params: {pile: 'sisal'}})],
        build: ({w, d, h}) => {
            const m = new Model();
            m.slot('fabric').extrude([0, 0, 0], ellipseOutline(w / 2, d / 2, 72), h, {r: h * 0.45});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().soft(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w / 2 - 0.06, d / 2 - 0.06)).paths,
    }),
    decor_({
        id: 'picture', name: {de: 'Bild', en: 'Picture'}, keywords: ['bild', 'poster', 'bilderrahmen', 'kunst', 'wandbild', 'picture', 'art'], mount: 'wall', snapBack: true, elevation: 1.25, size: {w: 0.5, d: 0.025, h: 0.7},
        sizes: ([[0.21, 0.3], [0.3, 0.4], [0.5, 0.7], [0.61, 0.91], [0.7, 1], [0.7, 0.5], [1, 0.7], [1.4, 1]] as const).map(([w, h]) => ({label: `${Math.round(w * 100)} × ${Math.round(h * 100)}`, size: {w, d: 0.025, h}})),
        min: {w: 0.1, d: 0.015, h: 0.1}, max: {w: 2.5, d: 0.06, h: 2}, params: [choice('motif', 'Motiv', 'Motif', MOTIFS), ...PICTURE_PARAMS],
        slots: artSlots('#5f6f63', '#c17a4f', '#a9b5a8'), build: (s, p, hung) => picture(s, p, hung?.[0]), symbol: thin,
        frames: (s, p) => [{x: 0, y: 0, w: s.w, h: s.h, field: pictureField(s, p).field}], onlyMotif: ['motif', 'art1', 'art2', 'art3'],
    }),
    decor_({
        id: 'picture-set', name: {de: 'Bilderwand', en: 'Picture wall'}, keywords: ['bilder', 'galerie', 'poster', 'gallery'], mount: 'wall', snapBack: true, elevation: 1.05, size: {w: 1.5, d: 0.025, h: 1.05}, min: {w: 0.8, d: 0.015, h: 0.55}, max: {w: 3, d: 0.05, h: 2},
        params: PICTURE_PARAMS, slots: artSlots('#3f5468', '#c9a45c', '#c98d74'), frames: gallery, onlyMotif: ['art1', 'art2', 'art3'],
        build: (size, p, hung) => {
            const m = new Model(), own: ItemPart[] = [];
            gallery(size, p).forEach((f, i) => {
                for (const part of picture({w: f.w, d: size.d, h: f.h}, {...p, motif: GALLERY[i]![4]}, hung?.[i])) {
                    if (part.picture) own.push(shifted(part, [f.x, f.y, 0]));
                    else m.slot(part.slot).add(part.mesh, [f.x, f.y, 0]);
                }
            });
            return [...m.parts(), ...own];
        },
        symbol: thin,
    }),
    decor_({
        id: 'picture-ledge', name: {de: 'Bilderleiste', en: 'Picture ledge'}, keywords: ['bild', 'bilder', 'bilderregal', 'bilderleiste', 'wandregal', 'wandboard', 'picture shelf', 'ledge', 'gewürzregal'], mount: 'wall', snapBack: true, elevation: 1.3, surface: 0.2, flatpack: true,
        size: {w: 1.15, d: 0.12, h: 0.07}, sizes: ([0.55, 1.15] as const).map(w => ({label: `${Math.round(w * 100)} × 12`, size: {w, d: 0.12, h: 0.07}})), min: {w: 0.3, d: 0.06, h: 0.04}, max: {w: 2.4, d: 0.25, h: 0.15},
        params: [choice('count', 'Bilder', 'Pictures', [['3', 'Drei', 'Three'], ['4', 'Vier', 'Four'], ['2', 'Zwei', 'Two'], ['0', 'Keine', 'None']]), flag('mat', 'Passepartout', 'Mat', true)],
        slots: [slot('body', 'Leiste', 'Ledge', plain('lacquer', '#f1f0ec')), ...artSlots('#46626a', '#c98a55', '#b9b19c')], frames: onLedge, onlyMotif: ['art1', 'art2', 'art3'],
        build: (size, p, hung) => {
            const {w, d, h} = size, m = new Model(), b = m.slot('body'), own: ItemPart[] = [], t = Math.min(0.012, h * 0.3);
            b.box([0, 0, 0], [w, t, d], {r: 0.0015}).box([0, 0, -d / 2 + t / 2], [w, h, t], {r: 0.0015}).box([0, 0, d / 2 - LIP / 2], [w, Math.min(0.035, h), LIP], {r: 0.0015});
            onLedge(size, p).forEach((f, i) => {
                const at: V3 = [f.x, f.y, leaning(d, i)];
                for (const part of picture({w: f.w, d: 0.018, h: f.h}, {...p, style: 'frame', motif: LEANING[i]![3]}, hung?.[i])) {
                    if (part.picture) own.push(leant(part, at, LEAN));
                    else m.slot(part.slot).add(part.mesh, at, {tilt: LEAN});
                }
            });
            return [...m.parts(), ...own];
        },
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2 - LIP], [w / 2, d / 2 - LIP]), ...onLedge({w, d, h: 0.07}, p).map((f, i) => rectPath(f.x, leaning(d, i), f.w, 0.016))).paths,
    }),
    decor_({
        id: 'mirror', name: {de: 'Spiegel', en: 'Mirror'}, keywords: ['spiegel', 'garderobenspiegel', 'ganzkörperspiegel', 'mirror'], mount: 'wall', snapBack: true, elevation: 0.6, size: {w: 0.6, d: 0.03, h: 1.4}, sizes: [[0.6, 1.4], [0.65, 1.5], [0.4, 1.5], [0.8, 0.6]].map(([w, h]) => ({label: `${Math.round(w! * 100)} × ${Math.round(h! * 100)}`, size: {w: w!, d: 0.03, h: h!}})), min: {w: 0.15, d: 0.015, h: 0.2}, max: {w: 3, d: 0.08, h: 2.6},
        slots: [slot('mirror', 'Spiegel', 'Mirror', plain('mirror')), slot('frame', 'Rahmen', 'Frame', BLACK)],
        build: ({w, d, h}) => {
            const m = new Model();
            frameOf(m, w, h, d, 0.018);
            m.slot('mirror').box([0, 0.016, -d * 0.1], [w - 0.032, h - 0.032, d * 0.6], {r: 0});
            return m.parts();
        },
        symbol: thin,
    }),
    decor_({
        id: 'mirror-round', name: {de: 'Spiegel, rund', en: 'Mirror, round'}, keywords: ['spiegel', 'rund', 'mirror'], mount: 'wall', snapBack: true, elevation: 1.2, size: {w: 0.7, d: 0.035, h: 0.7}, sizes: [0.5, 0.7, 0.8, 1].map(w => ({label: `⌀ ${Math.round(w * 100)}`, size: {w, d: 0.035, h: w}})), min: {w: 0.2, d: 0.02, h: 0.2}, max: {w: 1.6, d: 0.08, h: 1.8},
        slots: [slot('mirror', 'Spiegel', 'Mirror', plain('mirror')), slot('frame', 'Rahmen', 'Frame', metal('brass'))],
        build: ({w, d, h}) => {
            const m = new Model(), t = 0.008;
            m.slot('mirror').extrude([0, h / 2, -d * 0.1], ellipseOutline(w / 2 - 0.004, h / 2 - 0.004, 64), d * 0.6, {axis: 'z'});
            m.slot('frame').tube(ellipseOutline(w / 2 - t / 2, h / 2 - t / 2, 64).map(([x, y]): V3 => [x, y + h / 2, 0]), t / 2, {closed: true, up: [0, 0, 1], section: rectOutline(t, d, 0.0015, 1)});
            return m.parts();
        },
        symbol: thin,
    }),
    decor_({
        id: 'wall-clock', name: {de: 'Wanduhr', en: 'Wall clock'}, keywords: ['uhr', 'wanduhr', 'clock'], mount: 'wall', snapBack: true, elevation: 1.8, size: {w: 0.34, d: 0.05, h: 0.34}, min: {w: 0.15, d: 0.02, h: 0.15}, max: {w: 1.2, d: 0.1, h: 1.2},
        slots: [slot('case', 'Gehäuse', 'Case', wood('walnut')), slot('face', 'Zifferblatt', 'Face', lacquer('#f4f2ec', 'matt')), slot('hands', 'Zeiger', 'Hands', BLACK), slot('second', 'Sekundenzeiger', 'Second hand', painted('#b1634a'))],
        build: ({w, d, h}) => {
            const m = new Model(), z = d / 2, k = h / w, r = w / 2;
            const ring = (s: string, a: number, b: number, from: number, to: number) => m.slot(s).lathe([0, h / 2, 0], [[b, from], [a, from], [a, to - 0.003], [a - 0.003, to], [b, to], [b, from]], {tilt: -90, seg: 56, squash: k});
            ring('case', r, r - 0.012, -z, z);
            m.slot('face').cylinder([0, h / 2, -z + 0.003], r - 0.011, d - 0.018, {tilt: -90, seg: 48, squash: k, edge: 0});
            const face = z - 0.0148, hand = (s: string, deg: number, l: number, t: number, level: number, tail = 0.12) =>
                m.group({at: [0, h / 2, face + level], roll: deg}, () => m.slot(s).box([0, -l * tail, 0.001], [t, l * (1 + tail), 0.0015], {r: 0}));
            for (let i = 0; i < 12; i++) m.group({at: [0, h / 2, face], roll: i * 30}, () => m.slot('hands').box([0, r * (i % 3 ? 0.83 : 0.76), 0.0005], [w * (i % 3 ? 0.008 : 0.016), r * (i % 3 ? 0.07 : 0.14), 0.001], {r: 0}));
            hand('hands', 304, r * 0.5, w * 0.026, 0.001);
            hand('hands', 48, r * 0.74, w * 0.017, 0.003);
            hand('second', 190, r * 0.78, w * 0.005, 0.005, 0.2);
            m.slot('hands').cylinder([0, h / 2, face], w * 0.024, 0.009, {tilt: -90});
            return m.parts();
        },
        symbol: thin,
    }),
    decor_({
        id: 'books', name: {de: 'Bücherreihe', en: 'Row of books'}, keywords: ['bücher', 'buch', 'books'], elevation: 0.75, size: {w: 0.4, d: 0.19, h: 0.27}, min: {w: 0.08, d: 0.14, h: 0.2}, max: {w: 2, d: 0.25, h: 0.35}, slots: BOOKS,
        build: ({w, d, h}) => {
            const m = new Model(), rnd = random(Math.round(w * 100));
            let x = -w / 2, i = Math.floor(rnd() * 3), bh = h;
            while (x < w / 2 - 0.0005) {
                let t = 0.016 + rnd() * 0.03;
                if (w / 2 - x - t < 0.016) t = w / 2 - x;
                if (rnd() < 0.45) i = (i + 1 + Math.floor(rnd() * 2)) % 3;
                if (x > -w / 2) bh = rnd() < 0.5 ? bh : h * (0.72 + rnd() * 0.28);
                const deep = x === -w / 2 ? d : d * (0.8 + 0.2 * bh / h);
                m.slot(DECO[i]!).box([x + t / 2, 0, d / 2 - deep / 2], [t - 0.0008, bh, deep], {r: 0.0015, seg: 1});
                x += t;
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(...[0.2, 0.35, 0.6, 0.8].map(k => linePath([-w / 2 + w * k, -d / 2], [-w / 2 + w * k, d / 2]))).paths,
    }),
    decor_({
        id: 'vase', name: {de: 'Vase', en: 'Vase'}, keywords: ['vase', 'zweige', 'trockenblumen', 'keramik'], elevation: 0.75, size: {w: 0.3, d: 0.3, h: 0.62}, min: {w: 0.12, d: 0.12, h: 0.2}, max: {w: 0.8, d: 0.8, h: 1.6},
        params: [flag('twigs', 'Zweige', 'Twigs', true)], slots: [slot('vase', 'Vase', 'Vase', plain('ceramic', '#d8cdb9')), slot('twigs', 'Zweige', 'Twigs', wood('oak-smoked')), slot('buds', 'Knospen', 'Buds', plain('paper', '#efe6d2'))],
        build: ({w, d, h}, p) => {
            const m = new Model(), vh = p.twigs ? h * 0.42 : h, r = p.twigs ? w * 0.27 : w / 2, k = d / w, t = Math.min(0.004, r * 0.06);
            const out = spline<P2>([[r * 0.55, 0], [r * 0.86, vh * 0.12], [r, vh * 0.36], [r * 0.82, vh * 0.62], [r * 0.38, vh * 0.82], [r * 0.34, vh * 0.92], [r * 0.46, vh]], 5);
            m.slot('vase').lathe([0, 0, 0], [[0, 0], ...out, ...out.slice(12).map(([a, y]): P2 => [a - t, y - 0.0005]).reverse(), [0, vh * 0.42]], {seg: 36, squash: k, crease: 42});
            if (p.twigs) {
                const rnd = random(11);
                for (let i = 0; i < 7; i++) {
                    // the first four reach the edges of the size, the others stand between them
                    const a = i < 4 ? 0.35 + i * Math.PI / 2 : i * 2.4, reach = i < 4 ? 1.06 : 0.55 + rnd() * 0.3, top = i === 0 ? h - 0.008 : h * (0.74 + rnd() * 0.22), e: P2 = [Math.cos(a) * (w / 2 - 0.012) * reach, Math.sin(a) * (d / 2 - 0.012) * reach];
                    const path = spline<V3>([[e[0] * 0.05, vh * 0.45, e[1] * 0.05], [e[0] * 0.18, vh * 0.98, e[1] * 0.18], [e[0] * 0.55, vh + (top - vh) * 0.5, e[1] * 0.5], [e[0], top, e[1]]], 4);
                    m.slot('twigs').tube(path, 0.0024, {sides: 5, scale: q => 1 - 0.6 * q});
                    for (let j = 5; j < path.length; j++) {
                        const q = path[j]!, b = 0.006 + rnd() * 0.004;
                        m.slot('buds').sphere([q[0] + (j % 2 ? 1 : -1) * 0.004, q[1] - b, q[2]], b, {seg: 6, squash: 1.35});
                    }
                }
            }
            return m.parts();
        },
        symbol: round,
    }),
    decor_({
        id: 'bowl', name: {de: 'Schale', en: 'Bowl'}, keywords: ['schale', 'schüssel', 'obst', 'bowl'], elevation: 0.75, size: {w: 0.32, d: 0.32, h: 0.09}, min: {w: 0.08, d: 0.08, h: 0.03}, max: {w: 0.6, d: 0.6, h: 0.25},
        params: [flag('fruit', 'Obst', 'Fruit', true)], slots: [slot('bowl', 'Schale', 'Bowl', wood('walnut')), slot('fruit', 'Obst', 'Fruit', plain('wax', '#b8433a')), slot('fruit2', 'Obst 2', 'Fruit 2', plain('wax', '#a9b04a'))],
        build: ({w, d, h}, p) => {
            const m = new Model(), r = w / 2, k = d / w, rim = p.fruit ? h * 0.78 : h;
            const out = spline<P2>([[r * 0.42, 0], [r * 0.72, rim * 0.22], [r * 0.93, rim * 0.62], [r, rim]], 4);
            m.slot('bowl').lathe([0, 0, 0], [[0, 0], ...out, ...out.map(([a, y]): P2 => [a * 0.965, Math.max(rim * 0.12, y)]).reverse(), [0, rim * 0.12]], {seg: 40, squash: k, crease: 42});
            const f = r * 0.29;
            if (p.fruit) [[0, 0], [0.5, 0.1], [-0.42, 0.28], [-0.1, -0.5], [0.2, 0.5]].forEach(([x, z], i) =>
                m.slot(i % 2 ? 'fruit2' : 'fruit').sphere([x! * r, i ? rim * 0.24 : h - 2 * f * 0.92, z! * r * k], f, {seg: 14, squash: 0.92}));
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.3, d * 0.3)).paths,
    }),
    decor_({
        id: 'candles', name: {de: 'Kerzen', en: 'Candles'}, keywords: ['kerze', 'kerzen', 'windlicht', 'candle'], elevation: 0.75, size: {w: 0.26, d: 0.18, h: 0.19}, min: {w: 0.15, d: 0.1, h: 0.1}, max: {w: 0.5, d: 0.35, h: 0.4},
        slots: [slot('wax', 'Wachs', 'Wax', plain('wax')), slot('tray', 'Tablett', 'Tray', BLACK), slot('flame', 'Flamme', 'Flame', plain('plastic', '#ffc65a'))],
        build: ({w, d, h}) => {
            const m = new Model(), r = Math.min(w * 0.13, d * 0.2);
            m.slot('tray').slab([0, 0, 0], [w, 0.008, d], {corner: d * 0.48, r: 0.003});
            for (const [x, z, k] of [[-0.24, -0.05, 1], [0.05, -0.12, 0.68], [0.26, 0.1, 0.45]] as const) {
                const y = 0.008 + (h - 0.044) * k;
                m.slot('wax').lathe([x * w, 0.008, z * d], [[0, 0], [r, 0], [r, y - 0.012], [r - 0.004, y - 0.008], [r - 0.008, y - 0.011], [0, y - 0.013]], {seg: 24, crease: 50});
                m.slot('tray').cylinder([x * w, y - 0.006, z * d], 0.001, 0.012, {seg: 5, edge: 0});
                m.slot('flame', {glow: true}).lathe([x * w, y + 0.004, z * d], spline<P2>([[0, 0], [0.0045, 0.007], [0.0035, 0.018], [0, 0.031]], 3).map(([a, b]): P2 => [Math.max(0, a), b]), {seg: 10});
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, d * 0.48)).line(ellipsePath(-0.24 * w, -0.05 * d, w * 0.13), ellipsePath(0.05 * w, -0.12 * d, w * 0.13), ellipsePath(0.26 * w, 0.1 * d, w * 0.13)).paths,
        light: ({w, d, h}) => [{position: [-0.1 * w, h, -0.05 * d], kind: 'point', power: 0.06, color: FIRE_LIGHT}],
    }),
    decor_({
        id: 'basket', name: {de: 'Korb', en: 'Basket'}, keywords: ['korb', 'wäschekorb', 'decken', 'rattan', 'basket'], size: {w: 0.42, d: 0.42, h: 0.4}, min: {w: 0.2, d: 0.2, h: 0.15}, max: {w: 0.7, d: 0.7, h: 0.7},
        params: [flag('blanket', 'Wolldecke', 'Blanket', true)], slots: [slot('basket', 'Geflecht', 'Weave', plain('wicker')), slot('blanket', 'Decke', 'Blanket', fabric('#d5cab6', 'knit'))],
        build: ({w, d, h}, p) => {
            const m = new Model(), r = w / 2, k = d / w, s = m.slot('basket'), rim = p.blanket ? h - 0.05 : h;
            s.lathe([0, 0, 0], [[0, 0], [r * 0.74, 0], [r * 0.8, 0.012], [r * 0.93, rim * 0.5], [r - 0.014, rim - 0.012], [r - 0.026, rim - 0.012], [r * 0.9, rim * 0.5], [r * 0.76, 0.02], [0, 0.02]], {seg: 36, squash: k, crease: 40});
            s.tube(ellipseOutline(r - 0.012, (r - 0.012) * k, 40).map(([x, z]): V3 => [x, rim - 0.012, z]), 0.012, {closed: true});
            for (const g of [-1, 1]) s.tube(spline<V3>([[-0.06, rim * 0.78, g * (r - 0.012) * k], [-0.045, rim * 0.9, g * (r - 0.004) * k], [0.045, rim * 0.9, g * (r - 0.004) * k], [0.06, rim * 0.78, g * (r - 0.012) * k]], 4), 0.006);
            if (p.blanket) {
                const b = m.slot('blanket');
                b.cushion([-0.02 * w, rim - 0.12, 0], [r * 1.3, 0.13, r * 1.15 * k], {r: 0.05, crown: 0.03, bulge: 0.02, turn: 20});
                b.cushion([0.03 * w, rim - 0.06, 0], [r * 1.15, h - rim + 0.06, r * 0.95 * k], {r: 0.035, crown: 0.02, bulge: 0.02, turn: -12});
            }
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w / 2 - 0.025, d / 2 - 0.025)).paths,
    }),
    decor_({
        id: 'stove', category: 'living', name: {de: 'Kaminofen', en: 'Wood stove'}, keywords: ['kaminofen', 'ofen', 'schwedenofen', 'holzofen', 'kamin', 'stove'], snapBack: true, size: {w: 0.52, d: 0.46, h: 2.5}, min: {w: 0.42, d: 0.38, h: 1.1}, max: {w: 0.8, d: 0.6, h: 4},
        params: [choice('shape', 'Form', 'Shape', [['round', 'Rund', 'Round'], ['square', 'Eckig', 'Square']]), flag('fire', 'Feuer', 'Fire', true)],
        slots: [slot('body', 'Korpus', 'Body', painted('#2d2d2f')), slot('glass', 'Scheibe', 'Pane', plain('glass', '#7c8286')), slot('metal', 'Griff', 'Handle', metal('steel')), ...fireSlots],
        build: (s, p) => stove(s, p).parts(),
        symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d, p.shape === 'round' ? Math.min(w, d) * 0.44 : 0.03)).line(ellipsePath(0, -d * 0.1, 0.075)).paths,
        light: ({d}) => [{position: [0, 0.6, d / 2 + 0.05], kind: 'point', power: 0.5, color: FIRE_LIGHT}],
    }),
    decor_({
        id: 'fireplace', category: 'living', name: {de: 'Kamin', en: 'Fireplace'}, keywords: ['kamin', 'gaskamin', 'elektrokamin', 'ethanol', 'fireplace'], snapBack: true, surface: 1, size: {w: 1.4, d: 0.35, h: 1.1}, min: {w: 0.8, d: 0.25, h: 0.75}, max: {w: 2.4, d: 0.7, h: 1.6},
        params: [flag('fire', 'Feuer', 'Fire', true)],
        slots: [slot('body', 'Verkleidung', 'Surround', plain('paint', '#ecebe5')), slot('inside', 'Brennraum', 'Firebox', painted('#232325')), slot('trim', 'Rahmen', 'Trim', BLACK), slot('glass', 'Scheibe', 'Pane', plain('glass')), ...fireSlots],
        build: (s, p) => fireplace(s, p).parts(),
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(polyPath([[-w * 0.34, d / 2], [-w * 0.28, -d / 2 + 0.06], [w * 0.28, -d / 2 + 0.06], [w * 0.34, d / 2]])).paths,
        light: ({d, h}) => [{position: [0, h * 0.4, d / 2 + 0.05], kind: 'point', power: 0.6, color: FIRE_LIGHT}],
    }),
];

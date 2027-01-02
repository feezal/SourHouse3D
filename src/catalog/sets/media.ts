// Television, projection, sound, computers.
import type {V3} from '../../geom/mesh.ts';
import {
    Model, Plan, arcPath, ellipseOutline, ellipsePath, fabric, lacquer, linePath, metal, painted, plain, plastic, rectOutline, rectPath,
    roundPath, spline, wood,
} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {Finish} from '../../model/types.ts';
import {leant, shining} from '../hang.ts';
import {port} from '../kit/services.ts';
import type {Frame, Hung, ItemPart, ItemSize, ItemType, ParamSpec, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
/** It takes data at one place (local). */
const takes = (equipment: string, at: (s: ItemSize) => V3): Pick<ItemType, 'tech'> => ({tech: {role: 'sink', media: ['data'], equipment, ports: s => [port('lan', 'data', at(s), 'LAN', 'LAN')]}});
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const SCREEN = slot('screen', 'Bildschirm', 'Screen', plain('screen', '#0f1114'));
const CASE = plastic('#1d1e20', 'matt');
const box = ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0, w, d, Math.min(0.01, d / 4)));

// ---- television ----

/** 16:9 with the bezel. */
const tvSize = (inch: number): {w: number; h: number} => ({w: Math.round((inch * 0.0254 * 0.8716 + 0.012) * 1000) / 1000, h: Math.round((inch * 0.0254 * 0.4903 + 0.018) * 1000) / 1000});
const INCHES = [32, 43, 50, 55, 65, 75, 85, 98];

/** A flat screen: its glass (the middle of the lower edge of its front) and how far it leans back. */
interface Glass { at: V3; w: number; h: number; tilt?: number }
type Hangs = readonly (Hung | undefined)[] | undefined;
/** Switched off the glass is all there is. The picture of one that is on lies this far before it, so the glass steps back by as much. */
const BEFORE = 0.0005;
const glass = (m: Model, {at: [x, y, z], w, h}: Glass, on: Hangs, thick = 0.0012): void => void m.slot('screen').box([x, y, z - thick / 2 - (on ? BEFORE : 0)], [w, h, thick], {r: 0});
const shown = (g: Glass, on: Hangs): ItemPart[] => (!on?.[0] ? [] : g.tilt ? [leant(shining('screen', [0, 0, 0], g, on[0]), g.at, g.tilt)] : [shining('screen', g.at, g, on[0])]);
/**
 * What makes a piece with one screen something that can be switched on. It lights its surroundings a little, a large one more; from
 * well before it, or the wall behind it would be the brightest of all, with its own shadow as a dark frame.
 */
const screen = (of: (s: ItemSize) => Glass): Pick<ItemType, 'display' | 'device' | 'frames' | 'light'> => ({
    display: true, device: true,
    frames: s => { const {at, w, h, tilt = 0} = of(s), a = tilt * Math.PI / 180; return [{x: at[0], y: at[1], z: at[2] - Math.sin(a) * h / 2, w, h: h * Math.cos(a), field: {w, h}}] satisfies Frame[]; },
    light: s => { const {at, w, h} = of(s); return [{position: [at[0], at[1] + h / 2, at[2] + 0.35 + 0.7 * h], kind: 'point', power: Math.round(25 * Math.sqrt(w * h)) / 100, color: '#b9cdf5', diameter: h}]; },
});

/** The panel with its back at z = `back`, standing on `y`. */
const glassOf = (w: number, h: number, y: number, back: number, deep: number): Glass => ({at: [0, y + 0.013, back + deep + 0.0008], w: w - 0.01, h: h - 0.018});
function panel(m: Model, w: number, h: number, y: number, back: number, deep: number, on: Hangs): void {
    const c = m.slot('case'), thin = 0.012, z = back + deep;
    c.box([0, y, z - thin / 2], [w, h, thin], {r: 0.003});
    c.box([0, y + h * 0.1, back + (deep - thin) / 2 + 0.001], [w * 0.62, h * 0.55, deep - thin + 0.002], {r: Math.min(0.012, (deep - thin) / 2.2)});
    glass(m, glassOf(w, h, y, back, deep), on);
}
const wallGlass = ({w, d, h}: ItemSize): Glass => glassOf(w, h, 0, -d / 2 + 0.012, d - 0.0128);
const tvWall = ({w, d, h}: ItemSize, on: Hangs): Model => {
    const m = new Model();
    panel(m, w, h, 0, -d / 2 + 0.012, d - 0.0128, on);
    m.slot('case').box([0, h * 0.3, -d / 2 + 0.008], [Math.min(0.4, w * 0.5), h * 0.35, 0.016], {r: 0.002});
    return m;
};
const FEET = 0.065;
const standGlass = ({w, h}: ItemSize): Glass => glassOf(w, h - FEET, FEET, -0.035, 0.05);
const tvStand = ({w, d, h}: ItemSize, on: Hangs): Model => {
    const m = new Model(), c = m.slot('case');
    panel(m, w, h - FEET, FEET, -0.035, 0.05, on);
    for (const s of [-1, 1]) {
        const x = s * w * 0.36;
        for (const k of [-1, 1]) c.bar(roundPath([[x, FEET + 0.03, 0], [x, FEET - 0.01, k * 0.01], [x + s * 0.02, 0.005, k * (d / 2 - 0.004)]], 0.02, 3), 0.022, 0.008, {r: 0.002});
    }
    return m;
};

// ---- projection ----

const HOUSING = 0.085, BAR = 0.03, BORDER = 0.045;
/** width : height of the white area */
const FORMATS: Record<string, number> = {'16:9': 16 / 9, '21:9': 2.35, '16:10': 1.6, '4:3': 4 / 3};
/** The white area of the lowered screen. The black above it hangs the picture at a good height. */
function whiteArea({w, d, h}: ItemSize, p: Params): {w: number; h: number; y: number; z: number} {
    const pw = Math.max(0.1, w - 0.09 - 2 * BORDER), ph = Math.min(pw / (FORMATS[String(p.format)] ?? 16 / 9), h - HOUSING - BAR - BORDER - 0.01);
    return {w: pw, h: Math.max(0.02, ph), y: BAR + BORDER + ph / 2, z: d * 0.12 + 0.0016};
}
/** Motorised, drawn all the way down; `closed` 0 = rolled up, like a shutter. The height is the one of the lowered screen. */
function projectionScreen({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), z = d * 0.12, state = 1 - Math.min(1, Math.max(0, Number(p.closed)));
    m.slot('case').extrude([0, h - HOUSING, 0], rectOutline(d, HOUSING, 0.018).map(([a, y]): P2 => [a, y + HOUSING / 2]), w, {axis: 'x', r: 0.002});
    const top = h - HOUSING + 0.02, low = BAR, drop = h - HOUSING - low, cw = w - 0.09, pivot: V3 = [0, top, z];
    const bar = m.slot('case', {motion: {type: 'slide', by: [0, drop, 0]}, pivot, state}).cylinder([-cw / 2, low - BAR + 0.012, z], 0.012, cw, {roll: 90, seg: 12});
    for (const s of [-1, 1]) bar.cylinder([s * (cw / 2 + (s > 0 ? 0 : 0.012)), low - BAR + 0.012, z], 0.014, 0.012, {roll: 90, seg: 12});
    const by: V3 = [0, drop, 0], cloth = {motion: {type: 'roll' as const, by}, pivot, state};
    m.slot('border', {doubleSided: true, ...cloth}).box([0, low - 0.012, z], [cw, top - low + 0.012, 0.0008], {r: 0});
    const white = whiteArea({w, d, h}, p);
    m.slot('screen', cloth).box([0, white.y - white.h / 2, z + 0.0012], [white.w, white.h, 0.0008], {r: 0});
    return m;
}
const mm = (v: number): number => Math.round(v * 1000) / 1000;
/** The whole screen for a white area this wide. */
const screenFor = (pw: number, format: string): ItemSize => ({w: mm(pw + 0.09 + 2 * BORDER), d: 0.09, h: mm(pw / FORMATS[format]! + HOUSING + BAR + BORDER + 0.26)});
/** as they are sold: by the diagonal of the white area */
const screenSize = (inch: number, format = '16:9'): {label: string; size: ItemSize; params: Params} => {
    const k = FORMATS[format]!;
    return {label: format === '16:9' ? `${inch}″` : `${inch}″ ${format}`, size: screenFor(inch * 0.0254 * k / Math.hypot(k, 1), format), params: {format}};
};
const metres = (v: number): {de: string; en: string} => ({de: v.toFixed(2).replace('.', ','), en: v.toFixed(2)});

/** Usual projectors for the living room need 1.2 to 1.6 times the picture's width as distance, short throw ones 0.5, those below the picture 0.25. */
const THROW: ParamSpec = {id: 'throw', label: {de: 'Projektionsverhältnis', en: 'Throw ratio'}, type: 'number', default: 1.5, min: 0.2, max: 5, step: 0.05, unit: ''};
/** the lens of `beamer`, which stands on y */
const lensOf = (w: number, h: number, d: number, y: number): V3 => [w * 0.18, y + h * 0.52, d / 2 - 0.006];
const ceilingBody = (w: number): number => Math.min(0.14, w * 0.33);
function beamer(m: Model, w: number, h: number, d: number, y: number): void {
    const c = m.slot('case');
    c.slab([0, y, 0], [w, h, d - 0.012], {corner: 0.035, r: 0.012});
    const front = d / 2 - 0.006, lx = lensOf(w, h, d, y)[0];
    m.slot('dark').cylinder([lx, y + h * 0.52, front - 0.03], Math.min(0.036, h * 0.38), 0.03, {tilt: -90, edge: 0.004, seg: 24});
    m.slot('lens').sphere([lx, y + h * 0.52 - 0.021, front - 0.012], 0.021, {seg: 16, squash: 1});
    m.slot('dark').slats([-w * 0.24, y + h * 0.25, front + 0.0002], [w * 0.3, h * 0.5, 0.002], 6, 'y', {r: 0});
    for (const s of [-1, 1]) m.slot('dark').slats([s * (w / 2 + 0.0002), y + h * 0.28, -d * 0.08], [0.002, h * 0.44, d * 0.4], 12, 'z', {r: 0});
}

// ---- sound ----

/** A cone driver in the front at z, with its ring. */
function driver(m: Model, x: number, y: number, z: number, r: number): void {
    m.slot('ring').lathe([x, y, z], [[r, -0.002], [r, 0.003], [r * 0.93, 0.004], [r * 0.88, 0.001]], {tilt: -90, seg: 28});
    m.slot('cone').lathe([x, y, z], [[r * 0.94, 0.0005], [r * 0.86, 0.0032], [r * 0.76, 0.0008], [r * 0.34, 0.0002], [r * 0.3, 0.0025], [r * 0.18, 0.006], [0, 0.0072]], {tilt: -90, seg: 28, crease: 25});
}
function speaker({w, d, h}: ItemSize, tower: boolean): Model {
    const m = new Model(), base = tower ? 0.03 : 0, z = d / 2 - 0.008;
    if (tower) {
        m.slot('cone').slab([0, 0.01, 0], [w, 0.02, d], {corner: 0.02, r: 0.004});
        for (const x of [-1, 1]) for (const k of [-1, 1]) m.slot('ring').cylinder([x * (w / 2 - 0.025), 0, k * (d / 2 - 0.025)], 0.01, 0.012);
    }
    m.slot('case').box([0, base, -0.004], [tower ? w - 0.03 : w, h - base, d - 0.008], {r: 0.006});
    const r = (tower ? w - 0.03 : w) * 0.39, tweeter = h - (tower ? 0.09 : h * 0.2);
    driver(m, 0, tweeter, z, tower ? 0.032 : r * 0.45);
    for (const y of tower ? [h - 0.09 - 0.05 - r, h - 0.09 - 0.06 - 3 * r, h - 0.09 - 0.07 - 5 * r] : [h * 0.2 + r * 0.95]) if (y > base + r) driver(m, 0, y, z, r);
    return m;
}

// ---- computers ----

const monitorGlass = ({w, d, h}: ItemSize): Glass => { const ph = Math.min(h * 0.8, w * 0.6); return {at: [0, h - ph + 0.014, d * 0.08 + 0.0073], w: w - 0.012, h: ph - 0.02}; };
function monitor({w, d, h}: ItemSize, on: Hangs): Model {
    const m = new Model(), c = m.slot('case'), ph = Math.min(h * 0.8, w * 0.6), y = h - ph, z = d * 0.08;
    c.box([0, y, z], [w, ph, 0.014], {r: 0.004}).box([0, y + ph * 0.2, z - 0.02], [w * 0.5, ph * 0.55, 0.03], {r: 0.012});
    glass(m, monitorGlass({w, d, h}), on, 0.001);
    c.slab([0, 0, 0], [Math.min(0.25, w * 0.5), 0.01, d], {corner: 0.02, r: 0.003});
    c.box([0, 0.006, -d * 0.24], [0.05, y + ph * 0.55, 0.018], {r: 0.006}).box([0, y + ph * 0.4, (z - d * 0.24) / 2], [0.05, 0.05, z + d * 0.24], {r: 0.005});
    return m;
}

/** how far a laptop's lid leans back (degrees) */
const OPEN = 17;
const laptopOf = ({d, h}: ItemSize): {deep: number; z: number; len: number; foot: V3} => {
    const deep = d - 0.065, z = d / 2 - deep / 2;
    return {deep, z, len: h / Math.cos(OPEN * Math.PI / 180) - 0.012, foot: [0, 0.009, z - deep / 2 + 0.002]};
};
const laptopGlass = (s: ItemSize): Glass => {
    const {len, foot} = laptopOf(s), a = OPEN * Math.PI / 180, [up, out] = [0.012, 0.0036];
    return {at: [0, foot[1] + up * Math.cos(a) + out * Math.sin(a), foot[2] + out * Math.cos(a) - up * Math.sin(a)], w: s.w - 0.012, h: len - 0.018, tilt: OPEN};
};

function piano({w, d, h}: ItemSize, p: Params): Model {
    const m = new Model(), c = m.slot('case'), back = -d / 2, t = 0.035, deep = d * 0.58, key = 0.72;
    for (const s of [-1, 1]) {
        c.box([s * (w / 2 - t / 2), 0, back + deep / 2], [t, h - 0.02, deep], {r: 0.004});
        c.box([s * (w / 2 - t / 2), key - 0.09, d / 2 - (d - deep) / 2 - 0.01], [t, 0.15, d - deep + 0.02], {r: 0.008});
        c.leg([s * (w / 2 - t / 2), key - 0.085, d / 2 - 0.04], [s * (w / 2 - t / 2), 0, d / 2 - 0.04], 0.017, 0.014, {square: true});
        c.box([s * (w / 2 - t / 2), 0, d / 2 - d * 0.24], [t, 0.05, d * 0.48], {r: 0.004});
    }
    c.box([0, h - 0.025, back + deep / 2], [w, 0.025, deep + 0.015], {r: 0.006});
    c.box([0, key + 0.05, back + deep - 0.03], [w - 2 * t, h - key - 0.075, 0.02], {r: 0.002}).box([0, 0.1, back + deep - 0.04], [w - 2 * t, key - 0.17, 0.02], {r: 0.002});
    c.box([0, 0, back + deep - 0.03], [w - 2 * t, 0.1, 0.03], {r: 0.002}).box([0, 0.05, back + 0.01], [w - 2 * t, h - 0.08, 0.02], {r: 0});
    c.box([0, key - 0.075, back + deep + (d - deep) / 2 - 0.02], [w - 2 * t, 0.055, d - deep + 0.03], {r: 0.004});
    // 52 white keys, the black ones in their groups of two and three
    const kw = w - 2 * t - 0.07, zk = d / 2 - 0.1, n = 52, one = kw / n;
    m.slot('keys').slats([0, key - 0.02, zk], [kw, 0.022, 0.15], n, 'x', {gap: 0.0012, r: 0});
    for (const s of [-1, 1]) c.box([s * (kw / 2 + 0.018), key - 0.02, zk], [0.032, 0.03, 0.15], {r: 0.003});
    for (let i = 0; i < n - 1; i++) if (![1, 4].includes(i % 7)) m.slot('sharps').box([-kw / 2 + one * (i + 1), key, zk - 0.027], [0.011, 0.012, 0.095], {r: 0});
    if (p.lid) c.box([0, key + 0.045, back + deep + 0.003], [w - 2 * t - 0.004, 0.14, 0.012], {r: 0.004, tilt: 8});
    c.box([0, h - 0.18, back + deep - 0.008], [w * 0.5, 0.02, 0.03], {r: 0.003});
    for (const x of [-0.07, 0, 0.07]) m.slot('metal').bar([[x, 0.05, back + deep - 0.04], [x, 0.045, back + deep + 0.05]], 0.022, 0.008, {r: 0.003});
    return m;
}

const media_ = (o: Omit<ItemType, 'category' | 'mount'> & Partial<Pick<ItemType, 'category' | 'mount'>>): ItemType => ({category: 'media', mount: 'floor', ...o});
const TV_WORDS = ['fernseher', 'tv', 'television', 'oled', 'bildschirm', 'smart tv'];
const [t55, t32, t98] = [tvSize(55), tvSize(32), tvSize(98)];

export const media: ItemType[] = [
    media_({
        id: 'tv-wall', name: {de: 'Fernseher an der Wand', en: 'TV, wall-mounted'}, keywords: [...TV_WORDS, 'wandhalterung'], mount: 'wall', staysUp: true, snapBack: true, elevation: 0.95,
        size: {...t55, d: 0.07}, sizes: INCHES.map(i => ({label: `${i}″`, size: {...tvSize(i), d: 0.07}})), min: {...t32, d: 0.05}, max: {...t98, d: 0.12},
        slots: [SCREEN, slot('case', 'Gehäuse', 'Case', CASE)], build: (s, _, on) => [...tvWall(s, on).parts(), ...shown(wallGlass(s), on)], ...screen(wallGlass),
        symbol: s => box(s).line(linePath([-s.w / 2 + 0.03, s.d / 2 - 0.014], [s.w / 2 - 0.03, s.d / 2 - 0.014])).paths,
        ...takes('television', s => [s.w * 0.12, s.h * 0.34, -s.d / 2 + 0.012]),
    }),
    media_({
        id: 'tv-stand', name: {de: 'Fernseher mit Standfuß', en: 'TV on its stand'}, keywords: [...TV_WORDS, 'standfuß'], snapBack: true,
        size: {w: t55.w, h: t55.h + FEET, d: 0.26}, sizes: INCHES.map(i => ({label: `${i}″`, size: {w: tvSize(i).w, h: tvSize(i).h + FEET, d: 0.26}})),
        min: {w: t32.w, h: t32.h + FEET, d: 0.18}, max: {w: t98.w, h: t98.h + FEET, d: 0.4},
        slots: [SCREEN, slot('case', 'Gehäuse', 'Case', CASE)], build: (s, _, on) => [...tvStand(s, on).parts(), ...shown(standGlass(s), on)], ...screen(standGlass),
        symbol: ({w, d}) => new Plan().line(linePath([-w * 0.36, -d / 2], [-w * 0.36, d / 2]), linePath([w * 0.36, -d / 2], [w * 0.36, d / 2])).body(rectPath(0, -0.01, w, 0.05, 0.01)).paths,
        ...takes('television', s => [s.w * 0.12, FEET + (s.h - FEET) * 0.24, -0.035]),
    }),
    media_({
        id: 'projection-screen', name: {de: 'Leinwand, motorisiert', en: 'Projection screen, motorised'}, keywords: ['leinwand', 'beamer', 'projektion', 'heimkino', 'motorleinwand', 'projector screen'],
        mount: 'wall', snapBack: true, elevation: 0.8, hangs: true, size: screenSize(100).size,
        sizes: [...[84, 92, 100, 110, 120, 135].map(i => screenSize(i)), screenSize(100, '21:9'), screenSize(115, '21:9')], min: {w: 1.2, d: 0.08, h: 0.7}, max: {w: 4.2, d: 0.14, h: 3},
        params: [
            {id: 'format', label: {de: 'Format', en: 'Format'}, type: 'select', default: '16:9', options: Object.keys(FORMATS).map(f => ({value: f, label: {de: f, en: f}}))},
            {id: 'closed', label: {de: 'Ausgefahren', en: 'Lowered'}, type: 'number', default: 1, min: 0, max: 1, step: 0.05, unit: ''},
        ],
        picture: whiteArea,
        // another format keeps the width
        resized: (s, from, to) => from.format === to.format ? s : {...s, h: mm(s.h + (s.w - 0.09 - 2 * BORDER) * (1 / FORMATS[String(to.format)]! - 1 / FORMATS[String(from.format)]!))},
        facts: (s, p) => {
            const {w, h} = whiteArea(s, p), a = metres(w), b = metres(h), inch = String(Math.round(Math.hypot(w, h) / 0.0254));
            return [
                {id: 'white', label: {de: 'Bildfläche', en: 'Picture area'}, value: {de: `${a.de} × ${b.de} m`, en: `${a.en} × ${b.en} m`}},
                {id: 'diagonal', label: {de: 'Diagonale', en: 'Diagonal'}, value: {de: `${inch}″`, en: `${inch}″`}},
            ];
        },
        slots: [slot('case', 'Kasten', 'Housing', painted('#ecebe7')), slot('screen', 'Tuch', 'Cloth', fabric('#f4f4f2', 'smooth')), slot('border', 'Rand', 'Border', fabric('#151516', 'smooth'))],
        build: (s, p) => projectionScreen(s, p).parts(),
        symbol: s => box(s).dash(linePath([-s.w / 2 + 0.045, s.d * 0.12], [s.w / 2 - 0.045, s.d * 0.12])).paths,
    }),
    media_({
        id: 'projector-ceiling', name: {de: 'Beamer an der Decke', en: 'Projector, ceiling-mounted'}, keywords: ['beamer', 'projektor', 'heimkino', 'projector', 'deckenhalterung'], mount: 'ceiling',
        size: {w: 0.4, d: 0.32, h: 0.4}, min: {w: 0.25, d: 0.2, h: 0.2}, max: {w: 0.6, d: 0.55, h: 1.2}, params: [THROW], resize: {w: false, d: false}, lens: ({w, d}) => lensOf(w, ceilingBody(w), d, 0),
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#eceae5')), slot('dark', 'Blenden', 'Trim', CASE), slot('lens', 'Objektiv', 'Lens', plain('screen', '#22304a')), slot('mount', 'Halterung', 'Mount', painted('#ecebe7'))],
        build: ({w, d, h}) => {
            const m = new Model(), c = m.slot('mount'), bh = ceilingBody(w);
            beamer(m, w, bh, d, 0);
            c.cylinder([0, h - 0.015, 0], 0.055, 0.015).cylinder([0, bh + 0.02, 0], 0.016, h - bh - 0.03);
            c.cylinder([0, bh + 0.006, 0], 0.045, 0.018);
            for (const a of [45, 135, 225, 315]) c.bar([[0, bh + 0.01, 0], [Math.cos(a * Math.PI / 180) * w * 0.36, bh + 0.004, Math.sin(a * Math.PI / 180) * d * 0.36]], 0.018, 0.005);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d, 0.035), ellipsePath(w * 0.18, d / 2 - 0.03, 0.03)).paths,
    }),
    media_({
        id: 'projector', name: {de: 'Beamer', en: 'Projector'}, keywords: ['beamer', 'projektor', 'heimkino', 'projector', 'kurzdistanz'], elevation: 0.5,
        size: {w: 0.4, d: 0.32, h: 0.15}, min: {w: 0.12, d: 0.12, h: 0.08}, max: {w: 0.6, d: 0.55, h: 0.22}, params: [THROW], resize: {w: false, d: false}, lens: ({w, d, h}) => lensOf(w, h - 0.012, d, 0.012),
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#eceae5')), slot('dark', 'Blenden', 'Trim', CASE), slot('lens', 'Objektiv', 'Lens', plain('screen', '#22304a'))],
        build: ({w, d, h}) => {
            const m = new Model();
            beamer(m, w, h - 0.012, d, 0.012);
            for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('dark').cylinder([x * (w / 2 - 0.045), 0, z * (d / 2 - 0.045)], 0.012, 0.014);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.035)).line(ellipsePath(w * 0.18, d / 2 - 0.03, 0.03)).paths,
    }),
    media_({
        id: 'soundbar', name: {de: 'Soundbar', en: 'Soundbar'}, keywords: ['soundbar', 'lautsprecher', 'heimkino'], mount: 'wall', snapBack: true, elevation: 0.8,
        size: {w: 1.1, d: 0.11, h: 0.07}, min: {w: 0.5, d: 0.07, h: 0.045}, max: {w: 1.6, d: 0.16, h: 0.14},
        slots: [slot('case', 'Gehäuse', 'Case', CASE), slot('grille', 'Bespannung', 'Grille', fabric('#2b2c2f', 'coarse'))],
        build: ({w, d, h}) => {
            const m = new Model();
            m.slot('grille').extrude([0, h / 2, 0], rectOutline(d, h - 0.004, 0.022), w - 0.012, {axis: 'x', r: 0.003});
            for (const s of [-1, 1]) m.slot('case').extrude([s * (w / 2 - 0.004), h / 2, 0], rectOutline(d, h, 0.024), 0.008, {axis: 'x', r: 0.002});
            m.slot('case').slab([0, h - 0.003, 0], [w * 0.16, 0.003, d * 0.55], {corner: 0.02, r: 0.001});
            return m.parts();
        },
        symbol: s => box(s).paths,
    }),
    media_({
        id: 'speaker-floor', name: {de: 'Standlautsprecher', en: 'Floor speaker'}, keywords: ['lautsprecher', 'box', 'standbox', 'hifi', 'speaker'], size: {w: 0.24, d: 0.32, h: 1}, min: {w: 0.18, d: 0.2, h: 0.75}, max: {w: 0.4, d: 0.5, h: 1.4},
        slots: [slot('case', 'Gehäuse', 'Cabinet', wood('walnut')), slot('cone', 'Membran', 'Cones', plastic('#26272a', 'matt')), slot('ring', 'Ringe', 'Rings', metal('aluminium'))],
        build: s => speaker(s, true).parts(), symbol: s => box(s).line(arcPath(0, s.d / 2, s.w * 0.3, 180, 360)).paths,
    }),
    media_({
        id: 'speaker-shelf', name: {de: 'Regallautsprecher', en: 'Bookshelf speaker'}, keywords: ['lautsprecher', 'box', 'hifi', 'speaker'], elevation: 0.7, size: {w: 0.18, d: 0.24, h: 0.3}, min: {w: 0.12, d: 0.12, h: 0.18}, max: {w: 0.3, d: 0.35, h: 0.5},
        slots: [slot('case', 'Gehäuse', 'Cabinet', wood('walnut')), slot('cone', 'Membran', 'Cones', plastic('#26272a', 'matt')), slot('ring', 'Ringe', 'Rings', metal('aluminium'))],
        build: s => speaker(s, false).parts(), symbol: s => box(s).line(arcPath(0, s.d / 2, s.w * 0.3, 180, 360)).paths,
    }),
    media_({
        id: 'speaker-smart', name: {de: 'Smarter Lautsprecher', en: 'Smart speaker'}, keywords: ['sprachassistent', 'lautsprecher', 'smart speaker'], elevation: 0.75, size: {w: 0.12, d: 0.12, h: 0.16}, min: {w: 0.08, d: 0.08, h: 0.05}, max: {w: 0.2, d: 0.2, h: 0.3},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#e8e6e1')), slot('grille', 'Bespannung', 'Grille', fabric('#b9b8b4', 'knit')), slot('glow', 'Leuchtring', 'Light ring', plain('plastic', '#7fd0ea'))],
        build: ({w, d, h}) => {
            const m = new Model(), r = w / 2, k = d / w;
            m.slot('case').cylinder([0, 0, 0], r * 0.88, 0.008, {squash: k, seg: 32});
            m.slot('grille').lathe([0, 0.005, 0], [[r * 0.9, 0], [r, 0.012], [r, h - 0.03], [r * 0.95, h - 0.016]], {seg: 36, squash: k, crease: 50});
            m.slot('case').lathe([0, h - 0.014, 0], [[r * 0.95, 0.002], [r * 0.9, 0.012], [r * 0.82, 0.014], [0, 0.014]], {seg: 36, squash: k, crease: 50});
            m.slot('glow', {glow: true}).tube(ellipseOutline(r * 0.84, r * 0.84 * k, 36).map(([x, z]): V3 => [x, h - 0.0015, z]), 0.0015, {closed: true});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.4, d * 0.4)).paths,
    }),
    media_({
        id: 'turntable', name: {de: 'Plattenspieler', en: 'Turntable'}, keywords: ['plattenspieler', 'vinyl', 'schallplatte', 'hifi', 'record player'], elevation: 0.75, size: {w: 0.43, d: 0.36, h: 0.13}, min: {w: 0.36, d: 0.3, h: 0.1}, max: {w: 0.55, d: 0.45, h: 0.18},
        slots: [slot('case', 'Zarge', 'Plinth', wood('walnut')), slot('record', 'Platte', 'Record', plain('screen', '#17171a')), slot('label', 'Etikett', 'Label', plain('paper', '#c1953c')), slot('metal', 'Tonarm', 'Tonearm', metal('aluminium')), slot('dark', 'Füße', 'Feet', plain('rubber'))],
        build: ({w, d, h}) => {
            const m = new Model(), top = h - 0.05, x = -w * 0.11, r = Math.min(0.15, d * 0.43), alu = m.slot('metal');
            m.slot('case').box([0, 0.022, 0], [w, top - 0.022, d], {r: 0.004});
            for (const a of [-1, 1]) for (const b of [-1, 1]) m.slot('dark').cylinder([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.05)], 0.022, 0.024);
            alu.cylinder([x, top, 0], r * 1.01, 0.016, {seg: 48});
            m.slot('record').cylinder([x, top + 0.016, 0], r, 0.0025, {seg: 48, edge: 0.0008});
            m.slot('label').cylinder([x, top + 0.0184, 0], r * 0.33, 0.0006, {seg: 32, edge: 0});
            alu.cylinder([x, top + 0.018, 0], 0.0035, 0.012);
            const px = w / 2 - 0.05, pz = -d / 2 + 0.07;
            alu.cylinder([px, top, pz], 0.026, 0.014).cylinder([px, top + 0.012, pz], 0.013, 0.03);
            alu.tube(spline<V3>([[px + 0.006, top + 0.036, pz - 0.05], [px, top + 0.035, pz], [px - 0.004, top + 0.032, pz + 0.12], [px - 0.045, top + 0.027, pz + 0.2]], 5), 0.0042);
            alu.cylinder([px + 0.005, top + 0.026, pz - 0.055], 0.013, 0.022, {tilt: 90});
            m.slot('dark').box([px - 0.05, top + 0.0195, pz + 0.208], [0.016, 0.012, 0.028], {turn: 28, r: 0.002});
            alu.cylinder([px - 0.045, top, pz], 0.0045, h - top);
            m.slot('dark').cylinder([-w / 2 + 0.03, top, d / 2 - 0.035], 0.013, 0.008);
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.005)).line(ellipsePath(-w * 0.11, 0, Math.min(0.15, d * 0.43)), ellipsePath(-w * 0.11, 0, 0.05), linePath([w / 2 - 0.05, -d / 2 + 0.07], [w / 2 - 0.095, d / 2 - 0.09])).paths,
    }),
    media_({
        id: 'av-receiver', name: {de: 'Verstärker', en: 'Amplifier'}, keywords: ['receiver', 'verstärker', 'hifi', 'av-receiver', 'blu-ray', 'amplifier'], elevation: 0.4, size: {w: 0.43, d: 0.36, h: 0.16}, min: {w: 0.2, d: 0.2, h: 0.05}, max: {w: 0.5, d: 0.5, h: 0.22},
        slots: [slot('case', 'Gehäuse', 'Case', CASE), slot('front', 'Front', 'Front', metal('aluminium')), slot('screen', 'Anzeige', 'Display', plain('screen'))],
        build: ({w, d, h}) => {
            const m = new Model(), z = d / 2 - 0.02, f = m.slot('front'), c = m.slot('case'), y = h / 2 + 0.005;
            c.box([0, 0.012, -0.012], [w - 0.006, h - 0.014, d - 0.028], {r: 0.002}).slats([0, h - 0.0025, -0.02], [w * 0.8, 0.0025, d * 0.6], 16, 'x', {r: 0});
            f.box([0, 0.012, z - 0.004], [w, h - 0.012, 0.012], {r: 0.003});
            for (const s of [-1, 1]) f.cylinder([s * w * 0.38, y, z], Math.min(0.03, h * 0.24), 0.02, {tilt: -90, edge: 0.003});
            m.slot('screen', {glow: true}).box([0, y - h * 0.02, z + 0.0022], [w * 0.4, h * 0.26, 0.001], {r: 0});
            for (let i = 0; i < 6; i++) f.cylinder([(i - 2.5) * w * 0.07, 0.034, z], 0.005, 0.005, {tilt: -90});
            for (const a of [-1, 1]) for (const b of [-1, 1]) c.cylinder([a * (w / 2 - 0.05), 0, b * (d / 2 - 0.06)], 0.02, 0.014);
            return m.parts();
        },
        symbol: s => box(s).paths,
        ...takes('av-receiver', s => [s.w * 0.3, s.h * 0.45, -s.d / 2 + 0.002]),
    }),
    media_({
        id: 'game-console', name: {de: 'Spielkonsole', en: 'Game console'}, keywords: ['konsole', 'spielkonsole', 'gaming'], elevation: 0.45, size: {w: 0.11, d: 0.27, h: 0.4}, min: {w: 0.06, d: 0.15, h: 0.2}, max: {w: 0.2, d: 0.35, h: 0.45},
        slots: [slot('case', 'Schale', 'Shell', plastic('#eceae5')), slot('dark', 'Kern', 'Core', plastic('#1b1c1e', 'high')), slot('glow', 'Licht', 'Light', plain('plastic', '#6fb4f2'))],
        build: ({w, d, h}) => {
            const m = new Model();
            m.slot('dark').box([0, 0.012, 0], [w * 0.52, h - 0.03, d - 0.02], {r: 0.008}).cylinder([0, 0, 0], w * 0.45, 0.014, {squash: 1});
            for (const s of [-1, 1]) {
                m.slot('case').surface(6, 8, (u, v) => {
                    const z = (0.5 - u) * d * s * -1, y = 0.008 + v * (h - 0.008), bow = 1 - (2 * v - 1) ** 2;
                    return [s * (w / 2 - 0.018 * bow - 0.004 * (2 * u - 1) ** 2), y, -z * (1 - 0.06 * bow)];
                }, {thickness: 0.004});
                m.slot('glow', {glow: true}).box([s * w * 0.262, 0.05, d / 2 - 0.012], [0.003, h - 0.1, 0.006], {r: 0});
            }
            return m.parts();
        },
        symbol: s => box(s).paths,
        ...takes('game-console', s => [0, 0.05, -s.d / 2 + 0.01]),
    }),
    media_({
        id: 'monitor', category: 'office', name: {de: 'Monitor', en: 'Monitor'}, keywords: ['bildschirm', 'monitor', 'computer', 'büro', 'display'], elevation: 0.75, size: {w: 0.61, d: 0.2, h: 0.5},
        sizes: [{label: '24″', size: {w: 0.54, d: 0.2, h: 0.46}}, {label: '27″', size: {w: 0.61, d: 0.2, h: 0.5}}, {label: '32″', size: {w: 0.72, d: 0.22, h: 0.55}}, {label: '34″ Ultrawide', size: {w: 0.82, d: 0.24, h: 0.46}}, {label: '49″ Ultrawide', size: {w: 1.2, d: 0.3, h: 0.48}}],
        min: {w: 0.4, d: 0.15, h: 0.36}, max: {w: 1.3, d: 0.35, h: 0.75}, slots: [SCREEN, slot('case', 'Gehäuse', 'Case', plastic('#2a2b2e', 'matt'))],
        build: (s, _, on) => [...monitor(s, on).parts(), ...shown(monitorGlass(s), on)], ...screen(monitorGlass),
        symbol: ({w, d}) => new Plan().soft(rectPath(0, 0, Math.min(0.25, w * 0.5), d, 0.02)).body(rectPath(0, d * 0.06, w, 0.03, 0.005)).paths,
    }),
    media_({
        id: 'computer', category: 'office', name: {de: 'PC', en: 'Desktop PC'}, keywords: ['computer', 'rechner', 'tower', 'gaming', 'server', 'nas'], size: {w: 0.21, d: 0.45, h: 0.46}, min: {w: 0.08, d: 0.18, h: 0.18}, max: {w: 0.3, d: 0.6, h: 0.65},
        slots: [slot('case', 'Gehäuse', 'Case', plastic('#2a2b2e', 'matt')), slot('window', 'Scheibe', 'Window', plain('glass', '#7c8286')), slot('glow', 'Licht', 'Light', plain('plastic', '#7fd0ea')), slot('inner', 'Innenleben', 'Inside', plastic('#17181a'))],
        build: ({w, d, h}) => {
            const m = new Model(), c = m.slot('case'), z = d / 2;
            const y0 = 0.02, x = w / 2;
            c.box([-x + 0.004, y0, 0], [0.008, h - y0, d - 0.01], {r: 0.002}).box([0, h - 0.012, 0], [w, 0.012, d - 0.01], {r: 0.003}).box([0, y0, 0], [w, 0.09, d - 0.01], {r: 0.002}).box([0, y0, -z + 0.009], [w - 0.004, h - y0 - 0.004, 0.008], {r: 0});
            c.box([0, y0, z - 0.012], [w, h - y0, 0.01], {r: 0.003}).slats([0, y0 + 0.04, z - 0.005], [w * 0.8, h - y0 - 0.08, 0.008], 18, 'y', {r: 0});
            m.slot('window', {glass: true}).box([x - 0.002, y0 + 0.092, 0], [0.004, h - y0 - 0.108, d - 0.04], {r: 0});
            const i = m.slot('inner');
            i.box([-x + 0.014, 0.12, -0.02], [0.01, h - 0.15, d * 0.72], {r: 0}).box([-0.01, h * 0.42, -0.03], [w * 0.6, 0.045, d * 0.6], {r: 0.004});
            for (const k of [0, 1]) {
                const y = 0.13 + (h - 0.16) * (0.25 + 0.5 * k), r = Math.min((h - 0.16) * 0.22, w * 0.42);
                m.slot('glow', {glow: true}).lathe([0, y, z - 0.05], [[r, 0], [r, 0.02], [r - 0.006, 0.02], [r - 0.006, 0]], {tilt: -90, seg: 24});
            }
            for (const a of [-1, 1]) for (const b of [-1, 1]) c.cylinder([a * (x - 0.03), 0, b * (z - 0.05)], 0.018, 0.022);
            return m.parts();
        },
        symbol: s => box(s).paths,
        ...takes('computer', s => [0, s.h * 0.62, -s.d / 2 + 0.005]),
    }),
    media_({
        id: 'laptop', category: 'office', name: {de: 'Laptop', en: 'Laptop'}, keywords: ['laptop', 'notebook', 'computer'], elevation: 0.75, size: {w: 0.32, d: 0.29, h: 0.21}, min: {w: 0.25, d: 0.24, h: 0.17}, max: {w: 0.4, d: 0.36, h: 0.27},
        slots: [SCREEN, slot('case', 'Gehäuse', 'Case', metal('aluminium')), slot('keys', 'Tasten', 'Keys', plastic('#232427', 'matt'))],
        ...screen(laptopGlass),
        build: ({w, d, h}, _, on) => {
            const m = new Model(), c = m.slot('case'), {deep, z, len, foot} = laptopOf({w, d, h});
            c.slab([0, 0, z], [w, 0.014, deep], {corner: 0.014, r: 0.004});
            for (let r = 0; r < 5; r++) m.slot('keys').slats([0, 0.0138, z - deep * 0.32 + r * deep * 0.105], [w * 0.82, 0.0018, deep * 0.085], r === 4 ? 7 : 13, 'x', {gap: 0.003, r: 0});
            c.box([0, 0.0136, z + deep * 0.33], [w * 0.34, 0.001, deep * 0.24], {r: 0});
            m.group({at: foot, tilt: OPEN}, () => {
                c.extrude([0, len / 2, 0], rectOutline(w, len, 0.012), 0.006, {axis: 'z', r: 0.002});
                glass(m, {at: [0, 0.012, 0.0036], w: w - 0.012, h: len - 0.018}, on, 0.0008);
            });
            return [...m.parts(), ...shown(laptopGlass({w, d, h}), on)];
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0.03, w, d - 0.065, 0.012)).line(rectPath(0, 0, w * 0.82, d * 0.32), linePath([-w / 2, -d / 2 + 0.02], [w / 2, -d / 2 + 0.02])).paths,
    }),
    media_({
        id: 'piano', name: {de: 'Klavier', en: 'Upright piano'}, keywords: ['klavier', 'piano', 'instrument', 'musik', 'e-piano'], snapBack: true, surface: 1, size: {w: 1.5, d: 0.6, h: 1.15}, min: {w: 1.35, d: 0.5, h: 0.95}, max: {w: 1.6, d: 0.7, h: 1.35},
        params: [flag('lid', 'Deckel offen', 'Lid open', true)],
        slots: [slot('case', 'Gehäuse', 'Case', lacquer('#1b1b1d', 'high')), slot('keys', 'Weiße Tasten', 'White keys', plastic('#f3f1ea')), slot('sharps', 'Schwarze Tasten', 'Black keys', plastic('#17171a', 'matt')), slot('metal', 'Pedale', 'Pedals', metal('brass'))],
        build: (s, p) => piano(s, p).parts(),
        symbol: ({w, d}) => {
            const plan = new Plan().body(rectPath(0, 0, w, d)).soft(rectPath(0, d / 2 - 0.1, w - 0.14, 0.15)), kw = w - 0.14;
            for (let i = 1; i < 26; i++) plan.line(linePath([-kw / 2 + kw * i / 26, d / 2 - 0.175], [-kw / 2 + kw * i / 26, d / 2 - 0.025]));
            return plan.line(linePath([-w / 2, -d / 2 + d * 0.58], [w / 2, -d / 2 + d * 0.58])).paths;
        },
    }),
];

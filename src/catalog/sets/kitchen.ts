// The kitchen as modules that line up without a gap: worktop at 91 cm, 60 cm deep, plinth 10 cm, fronts in one plane.
// Wall units hang at 144 cm, so a 72 cm one ends where the tall units end (216 cm). And the utility room.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, PlanPath, SlotSpec} from '../types.ts';
import {Model, Plan, ellipsePath, linePath, polyPath, rectOutline, rectPath, roundPath} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {
    CHROME, DARKGLASS, DECO, FRONT, FRONT_STYLES, STEEL, WHITE, board, carcass, choice, doors, drawers, flag, front,
    handleParam, inset, slots, split,
} from '../kit/cabinet.ts';
import type {FrontOpts, FrontStyle, HandleKind, Span} from '../kit/cabinet.ts';
import {bowl, hob, hobZones, ovenFace, tap} from '../kit/fittings.ts';

type Params = Record<string, number | string | boolean>;

export const WORKTOP = {height: 0.91, thickness: 0.038, depth: 0.6} as const;
export const WALL_UNIT_AT = 1.44;
export const TALL = 2.16;
const PLINTH = 0.1, OVERHANG = 0.02;

/** whole centimetres, as the shops name them (201 for 201.2); the size itself is exact */
const cm = (n: number): string => String(Math.round(n * 100));
const widths = (list: number[], d: number, h: number): NonNullable<ItemType['sizes']> => list.map(w => ({label: `${cm(w)} cm`, size: {w, d, h}}));
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const worktopSlot = slot('worktop', 'Arbeitsplatte', 'Worktop', {material: 'wood', params: {species: 'oak', cut: 'staves'}});
const base = slots('body', 'front', 'plinth', 'handle').concat(worktopSlot);
const glassSlot = slot('screen', 'Schwarzglas', 'Black glass', DARKGLASS);
const windowSlot = slot('window', 'Sichtfenster', 'Window', {material: 'screen', color: '#2c2a28'});
const marksSlot = slot('marks', 'Anzeigen', 'Markings', {material: 'plastic', color: '#c9ced1'});
const steelSlot = slot('steel', 'Edelstahl', 'Steel', STEEL);
const appliance = [glassSlot, windowSlot, marksSlot, steelSlot];
const FACE = {metal: 'steel', glass: 'screen', marks: 'marks', handle: 'steel', window: 'window'};
const HOB = {glass: 'screen', marks: 'marks', metal: 'steel'};
const frontParams = [choice('front', 'Front', 'Front', {flat: FRONT_STYLES['flat']!, frame: FRONT_STYLES['frame']!}), handleParam('bar')];
const floor = {category: 'kitchen', mount: 'floor', snapBack: true, surface: 1} as const;
const baseSize = (w: number): ItemSize => ({w, d: WORKTOP.depth, h: WORKTOP.height});
const limits = (min: number, max: number) => ({min: {w: min, d: 0.4, h: 0.75}, max: {w: max, d: 1, h: 1.1}});
const look = (p: Params): FrontOpts => ({style: p.front as FrontStyle, handle: p.handle as HandleKind});

/** Carcass, plinth and worktop; gives back where the fronts go. */
function baseUnit(m: Model, {w, d, h}: ItemSize, o: {holes?: P2[][]; open?: boolean; plinth?: string; bare?: boolean} = {}): {x: Span; y: Span; z: number} {
    const x: Span = [-w / 2, w / 2], y: Span = [PLINTH, h - WORKTOP.thickness], z = d / 2 - OVERHANG - FRONT;
    // ends are sharp and full, so that two worktops side by side read as one
    m.slot('worktop').extrude([0, h - WORKTOP.thickness, 0], rectOutline(w, d), WORKTOP.thickness, o.holes ? {holes: o.holes} : {});
    if (!o.bare) {
        carcass(m, 'body', x, y, [-d / 2, z - 0.001], {top: false, r: 0});
        board(m.slot(o.plinth ?? 'plinth'), x, [0, PLINTH], [z - 0.06, z - 0.044]);
        for (const q of [[x[0], x[0] + 0.016], [x[1] - 0.016, x[1]]] as Span[]) board(m.slot(o.plinth ?? 'plinth'), q, [0, PLINTH], [-d / 2 + 0.05, z - 0.06]);
    }
    return {x, y, z};
}
function counterSymbol({w, d}: ItemSize): Plan {
    return new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2 - OVERHANG], [w / 2, d / 2 - OVERHANG]));
}

const kitchenBase: ItemType = {
    ...floor, id: 'kitchen-base', name: {de: 'Unterschrank', en: 'Base unit'}, keywords: ['küche', 'unterschrank', 'küchenzeile', 'schubladen', 'base cabinet', 'kitchen'],
    size: baseSize(0.6), sizes: widths([0.3, 0.4, 0.45, 0.5, 0.6, 0.8, 0.9, 1, 1.2], WORKTOP.depth, WORKTOP.height), ...limits(0.15, 1.2),
    params: [choice('fronts', 'Aufteilung', 'Layout', {
        drawers: ['Drei Auszüge', 'Three drawers'], mixed: ['Schublade und Tür', 'Drawer and door'], doors: ['Türen', 'Doors'], two: ['Zwei Auszüge', 'Two drawers'], open: ['Offen', 'Open'],
    }), ...frontParams],
    slots: base,
    build(size, p) {
        const m = new Model(), {x, y, z} = baseUnit(m, size), o = look(p), kind = String(p.fronts);
        const wide: FrontOpts = {...o, length: Math.min(0.32, size.w * 0.45), pull: 'top'};
        if (kind === 'drawers') drawers(m, x, y, z, [1, 2, 2], wide);
        else if (kind === 'two') drawers(m, x, y, z, [1, 1], wide);
        else if (kind === 'open') {
            for (const q of split(y, 3).slice(1)) board(m.slot('body'), inset(x, 0.018), [q[0], q[0] + 0.018], [-size.d / 2 + 0.012, z - 0.02]);
        } else {
            const top = y[1] - (y[1] - y[0]) / 5;
            if (kind === 'mixed') for (const q of split(x, size.w > 0.75 ? 2 : 1)) front(m, q, [top, y[1]], z, {...o, pull: 'middle', length: Math.min(0.2, (q[1] - q[0]) * 0.5)});
            doors(m, x, kind === 'mixed' ? [y[0], top] : y, z, {...o, grip: 'high'});
        }
        return m.parts();
    },
    symbol: size => counterSymbol(size).paths,
};

/** Bowls of a sink unit, as plan rectangles x, z, w, d. */
function sinkBowls(w: number, d: number, kind: string): [number, number, number, number][] {
    const bd = Math.min(0.4, d - 0.2), z = 0.02;
    if (kind === 'double') {
        const bw = Math.min(0.36, (w - 0.14) / 2);
        return [[-bw / 2 - 0.015, z, bw, bd], [bw / 2 + 0.015, z, bw, bd]];
    }
    const bw = Math.min(kind === 'drainer' ? 0.38 : 0.5, w - 0.1);
    return [[kind === 'drainer' ? -w / 2 + bw / 2 + 0.07 : 0, z, bw, bd]];
}
const kitchenSink: ItemType = {
    ...floor, id: 'kitchen-sink', name: {de: 'Spülenschrank', en: 'Sink unit'}, keywords: ['küche', 'spüle', 'becken', 'wasserhahn', 'armatur', 'sink', 'tap'],
    size: baseSize(0.8), sizes: widths([0.5, 0.6, 0.8, 0.9, 1, 1.2], WORKTOP.depth, WORKTOP.height), ...limits(0.45, 1.4),
    params: [choice('sink', 'Becken', 'Bowl', {single: ['Ein Becken', 'Single'], drainer: ['Mit Abtropffläche', 'With drainer'], double: ['Doppelbecken', 'Double']}), ...frontParams],
    slots: [...base, slot('sink', 'Spüle', 'Sink', STEEL), slot('tap', 'Armatur', 'Tap', CHROME)],
    build(size, p) {
        const m = new Model(), {w, d, h} = size, bowls = sinkBowls(w, d, String(p.sink)), rim = 0.018;
        const holes = bowls.map(([bx, bz, bw, bd]) => bowl(m, 'sink', [bx, h + 0.0015, bz], [bw, bd], 0.19, {drain: 'tap'}));
        const {x, y, z} = baseUnit(m, size, {holes});
        const [l, r] = [Math.min(...bowls.map(b => b[0] - b[2] / 2)) - rim, Math.max(...bowls.map(b => b[0] + b[2] / 2)) + rim];
        const right = p.sink === 'drainer' ? Math.max(r, w / 2 - 0.05) : r, depth = bowls[0]![3] + 2 * rim, bz = bowls[0]![1];
        const plate = rectOutline(right - l, depth, 0.04, 4).map(([a, b]): P2 => [a + (l + right) / 2, b + bz]);
        m.slot('sink').extrude([0, h, 0], plate, 0.002, {holes});
        if (right > r) for (let i = 0; i < 6; i++) m.slot('sink').box([r + 0.03 + (right - r - 0.05) * i / 5.6, h + 0.002, bz], [0.006, 0.003, depth * 0.72], {r: 0});
        tap(m, 'tap', [(l + r) / 2, h, bz - depth / 2 - 0.035], {h: 0.32, reach: 0.21});
        // no drawer behind the bowl: a blind front, doors below
        doors(m, x, y, z, {...look(p), grip: 'high'});
        return m.parts();
    },
    symbol(size, p) {
        const bowls = sinkBowls(size.w, size.d, String(p.sink)), s = counterSymbol(size);
        for (const [x, z, w, d] of bowls) s.soft(rectPath(x, z, w, d, 0.04)).line(ellipsePath(x, z, 0.02));
        const x = bowls.reduce((a, b) => a + b[0], 0) / bowls.length, back = bowls[0]![1] - bowls[0]![3] / 2 - 0.05;
        return s.line(ellipsePath(x, back, 0.02), linePath([x, back], [x, back + 0.17])).paths;
    },
};

const HOB_KIND = {glass: ['Induktion', 'Induction'], gas: ['Gas', 'Gas']} as Record<string, [string, string]>;
const hobSize = (w: number, d: number): [number, number] => [Math.min(w - 0.02, w > 0.85 ? 0.8 : 0.58), Math.min(0.51, d - 0.08)];
function hobSymbol(s: Plan, w: number, d: number): Plan {
    const [hw, hd] = hobSize(w, d);
    s.line(rectPath(0, 0, hw, hd, 0.01));
    for (const [x, z, r] of hobZones(hw, hd)) s.line(ellipsePath(x, z, r));
    return s;
}
const kitchenHob: ItemType = {
    ...floor, id: 'kitchen-hob', name: {de: 'Kochfeld mit Backofen', en: 'Hob with oven'}, keywords: ['küche', 'herd', 'backofen', 'kochfeld', 'ceran', 'induktion', 'gasherd', 'cooker', 'oven', 'hob'],
    size: baseSize(0.6), sizes: widths([0.6, 0.8, 0.9], WORKTOP.depth, WORKTOP.height), ...limits(0.6, 1.2),
    params: [choice('hob', 'Kochfeld', 'Hob', HOB_KIND), flag('oven', 'Backofen darunter', 'Oven below', true), ...frontParams],
    slots: [...base, ...appliance],
    build(size, p) {
        const m = new Model(), {x, y, z} = baseUnit(m, size), [hw, hd] = hobSize(size.w, size.d), o = look(p);
        hob(m, [0, size.h, 0], hw, hd, p.hob as 'glass' | 'gas', HOB);
        if (p.oven) {
            const side = (size.w - 0.596) / 2, top = y[1] - 0.005, from = top - 0.595;
            ovenFace(m, [-0.298, 0.298], [from, top], z - 0.002, FACE);
            front(m, x, [y[0], from - 0.002], z, {...o, pull: 'middle', length: 0.2});
            if (side > 0.03) for (const q of [[x[0], x[0] + side], [x[1] - side, x[1]]] as Span[]) front(m, q, [from - 0.002, y[1]], z, {...o, handle: 'none', style: 'flat'});
        } else drawers(m, x, y, z, [1, 2, 2], {...o, length: Math.min(0.32, size.w * 0.45), pull: 'top'});
        return m.parts();
    },
    symbol: size => hobSymbol(counterSymbol(size), size.w, size.d).paths,
};

const dishwasher: ItemType = {
    ...floor, id: 'dishwasher', name: {de: 'Geschirrspüler', en: 'Dishwasher'}, keywords: ['küche', 'spülmaschine', 'geschirrspüler', 'dishwasher'],
    size: baseSize(0.6), sizes: widths([0.45, 0.6], WORKTOP.depth, WORKTOP.height), ...limits(0.45, 0.6),
    params: [choice('panel', 'Bauart', 'Type', {built: ['Vollintegriert', 'Fully integrated'], steel: ['Edelstahlfront', 'Steel front']}), ...frontParams],
    slots: [...base, ...appliance],
    build(size, p) {
        const m = new Model(), {x, y, z} = baseUnit(m, size), o: FrontOpts = {...look(p), pull: 'top', length: size.w * 0.55};
        if (p.panel === 'built') front(m, x, y, z, o);
        else {
            const strip = y[1] - 0.11;
            front(m, x, [y[0], strip], z, {...o, slot: 'steel', style: 'flat', handle: 'bar', handleSlot: 'steel'});
            front(m, x, [strip, y[1]], z, {slot: 'steel'});
            board(m.slot('screen'), [-0.05, 0.05], [strip + 0.035, strip + 0.075], [z + FRONT, z + FRONT + 0.001]);
            for (const q of [-1, 1]) for (const k of [0.1, 0.13, 0.16]) m.slot('marks').cylinder([q * k, strip + 0.055, z + FRONT], 0.005, 0.002, {tilt: -90});
        }
        return m.parts();
    },
    symbol: size => counterSymbol(size).line(linePath([-size.w / 2, -size.d / 2], [size.w / 2, size.d / 2 - OVERHANG]), linePath([size.w / 2, -size.d / 2], [-size.w / 2, size.d / 2 - OVERHANG])).paths,
};

/** The L of a corner unit in the back left corner: legs of depth `t`. */
const ell = (w: number, d: number, t: number): P2[] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, -d / 2 + t], [-w / 2 + t, -d / 2 + t], [-w / 2 + t, d / 2], [-w / 2, d / 2]];

const kitchenCorner: ItemType = {
    ...floor, id: 'kitchen-corner', name: {de: 'Eckunterschrank', en: 'Corner base unit'}, keywords: ['küche', 'ecke', 'karussell', 'l-küche', 'corner'],
    size: {w: 0.9, d: 0.9, h: WORKTOP.height}, sizes: [0.9, 1, 1.05].map(w => ({label: `${cm(w)} × ${cm(w)}`, size: {w, d: w, h: WORKTOP.height}})),
    min: {w: 0.8, d: 0.8, h: 0.75}, max: {w: 1.3, d: 1.3, h: 1.1}, params: frontParams, slots: base,
    build({w, d, h}, p) {
        const m = new Model(), t = WORKTOP.depth, y: Span = [PLINTH, h - WORKTOP.thickness], f = t - OVERHANG - FRONT, body = m.slot('body');
        m.slot('worktop').extrude([0, h - WORKTOP.thickness, 0], ell(w, d, t), WORKTOP.thickness);
        body.extrude([0, y[0], 0], ell(w, d, f - 0.001), y[1] - y[0]);
        m.slot('plinth').extrude([0, 0, 0], ell(w, d, f - 0.044), PLINTH);
        // a folding pair: one leaf on each leg, the handle on one of them
        const o = look(p), z = -d / 2 + f, x = -w / 2 + f;
        front(m, [x + FRONT + 0.001, w / 2], y, z, {...o, pull: 'right', grip: 'high'});
        const len = d / 2 - (z + FRONT + 0.001);
        m.group({at: [x, 0, (d / 2 + z + FRONT + 0.001) / 2], turn: -90}, () => front(m, [-len / 2, len / 2], y, 0, {...o, handle: 'none'}));
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(ell(w, d, WORKTOP.depth))).line(linePath(...ell(w, d, WORKTOP.depth - OVERHANG).slice(2, 5))).paths,
};

const kitchenIsland: ItemType = {
    ...floor, snapBack: false, id: 'kitchen-island', name: {de: 'Kücheninsel', en: 'Kitchen island'}, keywords: ['küche', 'kochinsel', 'insel', 'theke', 'tresen', 'island', 'bar'],
    size: {w: 1.8, d: 0.95, h: WORKTOP.height}, sizes: ([[1.2, 0.9], [1.8, 0.95], [2.4, 1], [2.8, 1.2]] as Span[]).map(([w, d]) => ({label: `${cm(w)} × ${cm(d)}`, size: {w, d, h: WORKTOP.height}})),
    min: {w: 0.8, d: 0.6, h: 0.75}, max: {w: 4, d: 1.6, h: 1.1},
    params: [choice('built', 'Eingebaut', 'Built in', {none: ['Nichts', 'Nothing'], hob: ['Kochfeld', 'Hob'], sink: ['Spüle', 'Sink']}),
        choice('sides', 'Seiten', 'Sides', {body: ['Korpus', 'Carcass'], waterfall: ['Platte bis zum Boden', 'Waterfall']}), flag('seats', 'Überstand zum Sitzen', 'Overhang for stools', true), ...frontParams],
    slots: [...base, ...appliance, slot('sink', 'Spüle', 'Sink', STEEL), slot('tap', 'Armatur', 'Tap', CHROME)],
    build(size, p) {
        const m = new Model(), {w, d, h} = size, o = look(p), back = p.seats && d > 0.85 ? Math.min(0.3, d - 0.6) : OVERHANG;
        const wz = (d / 2 - OVERHANG - 0.56 / 2), holes = p.built === 'sink' ? [bowl(m, 'sink', [0, h + 0.001, wz], [0.5, 0.4], 0.19, {drain: 'tap'})] : [];
        m.slot('worktop').extrude([0, h - WORKTOP.thickness, 0], rectOutline(w, d), WORKTOP.thickness, {holes});
        const side = p.sides === 'waterfall' ? WORKTOP.thickness : OVERHANG, y: Span = [PLINTH, h - WORKTOP.thickness], z = d / 2 - OVERHANG - FRONT, zb = -d / 2 + back;
        const x = inset([-w / 2, w / 2], side);
        if (p.sides === 'waterfall') for (const q of [[-w / 2, x[0]], [x[1], w / 2]] as Span[]) board(m.slot('worktop'), q, [0, y[1]], [-d / 2, d / 2]);
        board(m.slot('body'), x, holes.length ? [y[0], h - 0.24] : y, [zb, z - 0.001]);
        if (holes.length) {
            for (const q of [[zb, zb + 0.018], [z - 0.02, z - 0.002]] as Span[]) board(m.slot('body'), x, y, q);
            for (const q of [[x[0], x[0] + 0.018], [x[1] - 0.018, x[1]]] as Span[]) board(m.slot('body'), q, y, [zb, z - 0.002]);
            tap(m, 'tap', [0, h, wz - 0.245], {h: 0.32, reach: 0.2});
        }
        board(m.slot('plinth'), inset(x, 0.04), [0, PLINTH], [zb + 0.04, z - 0.044]);
        const cols = split(x, Math.max(1, Math.round((x[1] - x[0]) / 0.75)));
        for (const q of cols) drawers(m, q, y, z, [1, 2, 2], {...o, length: 0.28, pull: 'top'});
        if (p.built === 'hob') hob(m, [0, h, wz + 0.01], w > 1.5 ? 0.8 : 0.58, 0.51, 'glass', HOB);
        return m.parts();
    },
    symbol({w, d}, p) {
        const s = new Plan().body(rectPath(0, 0, w, d)), z = d / 2 - OVERHANG - 0.28;
        if (p.built === 'hob') for (const [x, y, r] of hobZones(w > 1.5 ? 0.8 : 0.58, 0.51)) s.line(ellipsePath(x, y + z, r));
        if (p.built === 'sink') s.soft(rectPath(0, z, 0.5, 0.4, 0.04)).line(ellipsePath(0, z, 0.02));
        if (p.seats && d > 0.85) s.dash(linePath([-w / 2, -d / 2 + Math.min(0.3, d - 0.6)], [w / 2, -d / 2 + Math.min(0.3, d - 0.6)]));
        return s.paths;
    },
};

const kitchenTall: ItemType = {
    ...floor, id: 'kitchen-tall', name: {de: 'Hochschrank', en: 'Tall unit'}, keywords: ['küche', 'hochschrank', 'backofen', 'einbaukühlschrank', 'vorrat', 'apothekerschrank', 'tall', 'larder', 'oven'],
    size: {w: 0.6, d: WORKTOP.depth, h: TALL}, sizes: widths([0.3, 0.4, 0.5, 0.6], WORKTOP.depth, TALL), min: {w: 0.3, d: 0.4, h: 1.4}, max: {w: 0.9, d: 0.7, h: 2.6},
    params: [choice('content', 'Inhalt', 'Contents', {
        oven: ['Backofen und Mikrowelle', 'Oven and microwave'], fridge: ['Einbaukühlschrank', 'Built-in fridge'], larder: ['Vorrat', 'Larder'], coffee: ['Backofen und Kaffeevollautomat', 'Oven and coffee machine'],
    }), ...frontParams],
    slots: [...slots('body', 'front', 'plinth', 'handle'), ...appliance],
    build({w, d, h}, p) {
        const m = new Model(), x: Span = [-w / 2, w / 2], z = d / 2 - OVERHANG - FRONT, y: Span = [PLINTH, h], o = look(p);
        // its front stands in the plane of the base units; the depth counts to the worktop's edge as for them
        for (const q of [[x[0], x[0] + 0.018], [x[1] - 0.018, x[1]]] as Span[]) board(m.slot('body'), q, y, [-d / 2, z - 0.001]);
        board(m.slot('body'), inset(x, 0.018), y, [-d / 2, z - 0.02]);
        board(m.slot('body'), x, [h - 0.018, h], [-d / 2, z + FRONT + 0.002]);
        board(m.slot('plinth'), x, [0, PLINTH], [-d / 2 + 0.02, z - 0.044]);
        const top = h - 0.018, kind = w < 0.55 && p.content !== 'fridge' ? 'larder' : String(p.content);
        if (kind === 'larder' || kind === 'fridge') {
            // the joint lies level with the worktop, or at the freezer's height
            const joint = kind === 'fridge' ? PLINTH + (top - PLINTH) * 0.36 : Math.min(WORKTOP.height - WORKTOP.thickness, h * 0.5);
            doors(m, x, [PLINTH, joint], z, {...o, grip: 'high'});
            doors(m, x, [joint, top], z, {...o, grip: 'low'});
            return m.parts();
        }
        const oven = PLINTH + 0.62, hw = Math.min(0.298, w / 2 - 0.002), high = oven + 0.6, second = high + 0.4;
        drawers(m, x, [PLINTH, oven], z, [1, 1], {...o, pull: 'top', length: 0.3});
        ovenFace(m, [-hw, hw], [oven + 0.002, high - 0.003], z - 0.002, FACE);
        if (kind === 'oven') ovenFace(m, [-hw, hw], [high, second - 0.002], z - 0.002, {...FACE, micro: true});
        else {
            board(m.slot('screen'), [-hw, hw], [high, second - 0.002], [z - 0.002, z + FRONT], 0.0015);
            const f = z + FRONT, c = (high + second) / 2;
            board(m.slot('steel'), [-hw, hw], [high, high + 0.05], [f, f + 0.006], 0.002);
            board(m.slot('steel'), [-0.045, 0.045], [c - 0.005, c + 0.1], [f, f + 0.045], 0.006);
            for (const q of [-0.014, 0.014]) m.slot('steel').cylinder([q, c - 0.03, f + 0.028], 0.005, 0.03);
            board(m.slot('marks'), [-0.05, 0.05], [second - 0.05, second - 0.03], [f, f + 0.0006]);
        }
        doors(m, x, [second, top], z, {...o, grip: 'low'});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2 - OVERHANG], [w / 2, d / 2 - OVERHANG]), linePath([-w / 2, -d / 2], [w / 2, d / 2 - OVERHANG])).paths,
};

const wallCabinet = {category: 'kitchen', mount: 'wall', snapBack: true, elevation: WALL_UNIT_AT, surface: 1} as const;
const kitchenWall: ItemType = {
    ...wallCabinet, id: 'kitchen-wall', name: {de: 'Hängeschrank', en: 'Wall unit'}, keywords: ['küche', 'oberschrank', 'hängeschrank', 'wall cabinet'],
    size: {w: 0.6, d: 0.37, h: 0.72}, sizes: [...widths([0.3, 0.4, 0.45, 0.5, 0.6, 0.8, 0.9, 1], 0.37, 0.72), ...[0.36, 0.9].flatMap(h => [0.6, 0.8].map(w => ({label: `${cm(w)} × 37 × ${cm(h)}`, size: {w, d: 0.37, h}})))],
    min: {w: 0.2, d: 0.2, h: 0.3}, max: {w: 1.2, d: 0.6, h: 1.2},
    params: [choice('door', 'Tür', 'Door', {doors: ['Drehtür', 'Hinged'], flap: ['Klappe', 'Lift-up'], open: ['Offen', 'Open']}), choice('front', 'Front', 'Front', FRONT_STYLES), handleParam('bar')],
    slots: [...slots('body', 'front', 'handle', 'glass'), slot('deco1', 'Gläser', 'Glasses', {material: 'ceramic', color: '#5f7e92'}), slot('deco2', 'Geschirr', 'Crockery', {material: 'ceramic', color: '#ece6da'})],
    build({w, d, h}, p) {
        const m = new Model(), open = p.door === 'open', x: Span = [-w / 2, w / 2], z = d / 2 - (open ? 0 : FRONT), seen = open || p.front === 'glass';
        const inner = carcass(m, 'body', x, [0, h], [-d / 2, z - (open ? 0 : 0.001)], {r: 0});
        if (seen) {
            const n = Math.max(1, Math.round(h / 0.34));
            split(inner.y, n).forEach((q, k) => {
                if (k) board(m.slot('body'), inner.x, [q[0] - 0.009, q[0] + 0.009], inset(inner.z, 0.012));
                crockery(m, inner.x, q[0] + (k ? 0.009 : 0), (inner.z[0] + inner.z[1]) / 2, k + 1);
            });
        }
        const o = look(p);
        if (p.door === 'flap') front(m, x, [0, h], z, {...o, pull: 'bottom', length: w * 0.4});
        else if (!open) doors(m, x, [0, h], z, {...o, grip: 'low'});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d)).dash(linePath([-w / 2, -d / 2], [w / 2, d / 2])).paths,
};
/** Plates, bowls and glasses, so that an open cupboard is not bare. */
function crockery(m: Model, x: Span, y: number, z: number, seed: number): void {
    let at = x[0] + 0.1;
    for (let i = 0; at < x[1] - 0.06; i++) {
        const s = m.slot(DECO[1]!);
        if ((i + seed) % 3 === 0) s.lathe([at, y, z], [[0, 0], [0.05, 0], [0.105, 0.05], [0.1, 0.05], [0, 0.045]], {seg: 18});
        else if ((i + seed) % 3 === 1) for (const q of [-0.07, 0.03]) m.slot(DECO[0]!).lathe([at, y, z + q], [[0, 0], [0.032, 0], [0.04, 0.09], [0.037, 0.09], [0.03, 0.006], [0, 0.006]], {seg: 12});
        else s.lathe([at, y, z], [[0, 0], [0.04, 0], [0.07, 0.07], [0.066, 0.07], [0.036, 0.006], [0, 0.006]], {seg: 16});
        at += 0.2;
    }
}

const kitchenWallCorner: ItemType = {
    ...wallCabinet, id: 'kitchen-wall-corner', name: {de: 'Eckhängeschrank', en: 'Corner wall unit'}, keywords: ['küche', 'ecke', 'oberschrank', 'corner'],
    size: {w: 0.6, d: 0.6, h: 0.72}, sizes: [0.72, 0.9].map(h => ({label: `60 × 60 × ${cm(h)}`, size: {w: 0.6, d: 0.6, h}})), min: {w: 0.55, d: 0.55, h: 0.3}, max: {w: 0.9, d: 0.9, h: 1.2},
    params: frontParams, slots: slots('body', 'front', 'handle'),
    build({w, d, h}, p) {
        const m = new Model(), t = 0.37, f = t - FRONT;
        // a slanting door between the ends of the neighbours
        const a: P2 = [w / 2, -d / 2 + f], b: P2 = [-w / 2 + f, d / 2], len = Math.hypot(a[0] - b[0], a[1] - b[1]);
        m.slot('body').extrude([0, 0, 0], [[-w / 2, -d / 2], [w / 2, -d / 2], a, b, [-w / 2, d / 2]], h);
        m.group({at: [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], turn: -Math.atan2(b[1] - a[1], a[0] - b[0]) * 180 / Math.PI}, () => {
            front(m, inset([-len / 2, len / 2], 0.012), [0, h], 0.001, {...look(p), pull: 'left', grip: 'low'});
        });
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().dash(polyPath([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, -d / 2 + 0.37], [-w / 2 + 0.37, d / 2], [-w / 2, d / 2]])).paths,
};

const hood: ItemType = {
    id: 'kitchen-hood', name: {de: 'Dunstabzug', en: 'Extractor hood'}, category: 'kitchen', keywords: ['küche', 'dunstabzugshaube', 'esse', 'extractor', 'cooker hood'],
    size: {w: 0.6, d: 0.48, h: 0.72}, sizes: widths([0.6, 0.8, 0.9], 0.48, 0.72), min: {w: 0.5, d: 0.3, h: 0.3}, max: {w: 1.2, d: 0.6, h: 1.4},
    mount: 'wall', snapBack: true, elevation: 1.56,
    params: [choice('kind', 'Bauart', 'Type', {chimney: ['Kaminhaube', 'Chimney'], slant: ['Schräghaube', 'Slanted'], pyramid: ['Pyramide', 'Pyramid']})],
    slots: [steelSlot, glassSlot, slot('lamp', 'Beleuchtung', 'Lamps', {material: 'plastic', color: '#fff3dc'}), slot('filter', 'Fettfilter', 'Filter', {material: 'metal', color: '#8d9193', params: {kind: 'aluminium'}})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('steel'), cw = 0.26, cd = 0.26;
        const lamps = (y: number, z: number) => [-1, 1].forEach(q => m.slot('lamp', {glow: true}).cylinder([q * w * 0.34, y - 0.002, z], 0.026, 0.004, {seg: 16}));
        if (p.kind === 'slant') {
            // black glass leaning over the hob, the flue behind it
            m.group({at: [0, 0.03, d / 2 - 0.03], tilt: 42}, () => {
                m.slot('screen').box([0, 0, 0], [w, Math.min(0.5, (h - 0.08) * 0.95), 0.028], {r: 0.004});
                board(m.slot('steel'), [-0.06, 0.06], [0.05, 0.053], [0.014, 0.0155]);
            });
            s.extrude([0, 0, 0], [[-d / 2, 0], [d / 2 - 0.08, 0], [d / 2 - 0.08, 0.03], [-d / 2 + 0.13, h * 0.5], [-d / 2, h * 0.5]], w - 0.02, {axis: 'x'});
            board(s, [-cw / 2, cw / 2], [h * 0.45, h], [-d / 2, -d / 2 + 0.24], 0.002);
            lamps(0, 0);
            return m.parts();
        }
        const flat = p.kind === 'pyramid' ? 0.05 : 0.055, z: Span = [-d / 2, d / 2];
        board(s, [-w / 2, w / 2], [0, flat], z, 0.002);
        if (p.kind === 'pyramid') {
            const y = Math.min(0.28, h * 0.45), low: P2[] = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], high: P2[] = [[-cw / 2, -d / 2], [cw / 2, -d / 2], [cw / 2, -d / 2 + cd], [-cw / 2, -d / 2 + cd]];
            for (let i = 1; i < 4; i++) {
                const j = (i + 1) % 4, [a, b, c, e] = [low[i]!, low[j]!, high[j]!, high[i]!];
                s.mesh.polygon([[a[0], flat, a[1]], [e[0], y, e[1]], [c[0], y, c[1]], [b[0], flat, b[1]]]);
            }
            board(s, [-cw / 2, cw / 2], [y, h], [-d / 2, -d / 2 + cd]);
        } else board(s, [-cw / 2, cw / 2], [flat, h], [-d / 2, -d / 2 + cd], 0.002);
        for (const q of [[-w / 2 + 0.05, -0.004], [0.004, w / 2 - 0.05]] as Span[]) board(m.slot('filter'), q, [-0.001, 0.002], [-d / 2 + 0.05, d / 2 - 0.12]);
        lamps(0, d / 2 - 0.06);
        board(m.slot('screen'), [-0.07, 0.07], [flat * 0.3, flat * 0.7], [d / 2, d / 2 + 0.001]);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d)).dash(rectPath(0, -d / 2 + 0.13, 0.26, 0.26)).paths,
    light: ({w, d}) => [-1, 1].map(q => ({position: [q * w * 0.34, -0.02, d / 2 - 0.06] as [number, number, number], kind: 'spot' as const, power: 0.25, color: '#fff0d8'})),
};
const hoodIsland: ItemType = {
    id: 'kitchen-hood-island', name: {de: 'Inselhaube', en: 'Island hood'}, category: 'kitchen', keywords: ['küche', 'dunstabzug', 'kochinsel', 'extractor', 'island'],
    size: {w: 0.9, d: 0.6, h: 0.9}, min: {w: 0.5, d: 0.4, h: 0.4}, max: {w: 1.4, d: 0.8, h: 2}, mount: 'ceiling',
    slots: hood.slots.filter(s => s.id !== 'screen'),
    build({w, d, h}) {
        const m = new Model(), s = m.slot('steel');
        s.slab([0, 0, 0], [w, 0.055, d], {corner: 0.01});
        board(s, [-0.16, 0.16], [0.055, h], [-0.14, 0.14], 0.002);
        for (const q of split(inset([-w / 2, w / 2], 0.13), 2, 0.008)) board(m.slot('filter'), q, [-0.001, 0.002], inset([-d / 2, d / 2], 0.1));
        for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('lamp', {glow: true}).cylinder([x * (w / 2 - 0.065), -0.002, z * (d / 2 - 0.1)], 0.026, 0.004, {seg: 16});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d)).dash(rectPath(0, 0, 0.32, 0.28)).paths,
    light: () => [{position: [0, -0.03, 0], kind: 'spot', power: 0.6, color: '#fff0d8'}],
};

const rangeCooker: ItemType = {
    ...floor, id: 'range-cooker', name: {de: 'Standherd', en: 'Range cooker'}, keywords: ['küche', 'herd', 'gasherd', 'landhausherd', 'range', 'stove', 'cooker'],
    size: baseSize(0.9), sizes: widths([0.5, 0.6, 0.9, 1], WORKTOP.depth, WORKTOP.height), ...limits(0.5, 1.2),
    params: [choice('hob', 'Kochfeld', 'Hob', {gas: HOB_KIND['gas']!, glass: HOB_KIND['glass']!})],
    slots: [slot('body', 'Gehäuse', 'Housing', STEEL), ...appliance],
    build({w, d, h}, p) {
        const m = new Model(), z = d / 2 - OVERHANG - FRONT, gas = p.hob === 'gas', top = gas ? h - 0.045 : h - 0.007;
        board(m.slot('body'), [-w / 2, w / 2], [0.09, top], [-d / 2, z - 0.003], 0.002);
        for (const x of [-1, 1]) for (const q of [-1, 1]) m.slot('steel').cylinder([x * (w / 2 - 0.05), 0, q * (d / 2 - 0.1)], 0.02, 0.09);
        hob(m, [0, top, 0], w, d - 0.03, gas ? 'gas' : 'glass', HOB);
        const x = split(inset([-w / 2, w / 2], 0.002), w > 0.8 ? 2 : 1, 0.004), low = 0.27;
        for (const [i, q] of x.entries()) ovenFace(m, q, [low, top - 0.003], z - 0.002, {...FACE, knobs: i ? 2 : 4});
        front(m, [-w / 2, w / 2], [0.09, low - 0.002], z, {slot: 'body', handle: 'bar', handleSlot: 'steel', length: w * 0.7, pull: 'middle'});
        return m.parts();
    },
    symbol: ({w, d}) => {
        const s = new Plan().body(rectPath(0, 0, w, d));
        for (const [x, z, r] of hobZones(w, d - 0.03)) s.line(ellipsePath(x, z, r), ellipsePath(x, z, r * 0.4));
        return s.paths;
    },
};

const fridge: ItemType = {
    id: 'fridge', name: {de: 'Kühl-Gefrier-Kombination', en: 'Fridge freezer'}, category: 'kitchen', keywords: ['küche', 'kühlschrank', 'gefrierschrank', 'fridge', 'freezer', 'refrigerator'],
    size: {w: 0.6, d: 0.65, h: 1.86}, sizes: [{label: '55 × 85', size: {w: 0.55, d: 0.6, h: 0.85}}, {label: '60 × 145', size: {w: 0.6, d: 0.65, h: 1.45}}, {label: '60 × 186', size: {w: 0.6, d: 0.65, h: 1.86}}, {label: '70 × 203', size: {w: 0.7, d: 0.67, h: 2.03}}],
    min: {w: 0.45, d: 0.5, h: 0.5}, max: {w: 0.8, d: 0.8, h: 2.1}, mount: 'floor', snapBack: true, surface: 1,
    params: [choice('freezer', 'Gefrierfach', 'Freezer', {bottom: ['Unten', 'Below'], top: ['Oben', 'Above'], none: ['Ohne', 'None']})],
    slots: [slot('body', 'Gehäuse', 'Housing', {material: 'lacquer', color: '#8f9396'}), slot('front', 'Türen', 'Doors', STEEL), slot('handle', 'Griffe', 'Handles', CHROME)],
    build({w, d, h}, p) {
        const m = new Model(), x: Span = [-w / 2, w / 2], z = d / 2 - 0.06, base = 0.04;
        board(m.slot('body'), x, [base, h], [-d / 2, z - 0.006], 0.004);
        board(m.slot('body'), inset(x, 0.02), [0, base], [-d / 2 + 0.03, z - 0.03]);
        const door = (y: Span, up: boolean) => {
            const [a, b] = inset(y, 0.003);
            m.slot('front').box([0, a!, z + 0.029], [w, b! - a!, 0.058], {r: 0.01});
            const len = Math.min(0.5, (b! - a!) * 0.55);
            m.slot('handle').handle([-w / 2 + 0.05, up ? a! + len / 2 + 0.03 : b! - len / 2 - 0.03, d / 2 - 0.002], 'bar', len, {vertical: true, r: 0.007});
        };
        const cut = p.freezer === 'none' || h < 1 ? 0 : p.freezer === 'top' ? h - Math.min(0.48, h * 0.27) : base + (h - base) * 0.36;
        if (cut) {
            door([base, cut], false);
            door([cut, h], true);
        } else door([base, h], false);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, d / 2 - 0.06], [w / 2, d / 2 - 0.06]), ...snowflake(0, -0.03, Math.min(w, d) * 0.18)).paths,
};
const snowflake = (x: number, y: number, r: number): string[] => [30, 90, 150].map(a => {
    const [c, s] = [Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r];
    return linePath([x - c, y - s], [x + c, y + s]);
});

const sideBySide: ItemType = {
    id: 'fridge-side-by-side', name: {de: 'Side-by-Side-Kühlschrank', en: 'Side-by-side fridge'}, category: 'kitchen', keywords: ['küche', 'kühlschrank', 'amerikanisch', 'french door', 'fridge', 'side by side'],
    size: {w: 0.91, d: 0.74, h: 1.79}, min: {w: 0.75, d: 0.6, h: 1.6}, max: {w: 1.2, d: 0.85, h: 2.1}, mount: 'floor', snapBack: true, surface: 1,
    params: [choice('kind', 'Bauart', 'Type', {side: ['Zwei Türen', 'Two doors'], french: ['French Door', 'French door']}), flag('dispenser', 'Wasserspender', 'Water dispenser', true)],
    slots: [slot('body', 'Gehäuse', 'Housing', {material: 'lacquer', color: '#7f8386'}), slot('front', 'Türen', 'Doors', STEEL), slot('handle', 'Griffe', 'Handles', CHROME), glassSlot, marksSlot],
    build({w, d, h}, p) {
        const m = new Model(), x: Span = [-w / 2, w / 2], z = d / 2 - 0.07, french = p.kind === 'french', cut = french ? 0.66 : 0.04, mid = french ? 0 : -w * 0.06;
        board(m.slot('body'), x, [0.04, h], [-d / 2, z - 0.006], 0.004);
        board(m.slot('body'), inset(x, 0.02), [0, 0.04], [-d / 2 + 0.03, z - 0.03]);
        const plate = (q: Span, y: Span) => m.slot('front').box([(q[0] + q[1]) / 2, y[0] + 0.003, z + 0.034], [q[1] - q[0] - 0.005, y[1] - y[0] - 0.006, 0.068], {r: 0.008});
        plate([x[0], mid], [cut, h]);
        plate([mid, x[1]], [cut, h]);
        const f = d / 2 - 0.002;
        for (const q of [-0.045, 0.045]) m.slot('handle').handle([mid + q, french ? cut + 0.42 : 1.05, f], 'bar', french ? 0.7 : 0.9, {vertical: true, out: 0.026, r: 0.008});
        if (french) for (const y of [[0.04, 0.35], [0.35, cut]] as Span[]) {
            plate(x, y);
            m.slot('handle').handle([0, y[1] - 0.06, f], 'bar', w * 0.8, {out: 0.026, r: 0.008});
        }
        if (p.dispenser) {
            const c = (x[0] + mid) / 2, y = french ? cut + 0.35 : 1.02;
            board(m.slot('screen'), [c - 0.09, c + 0.09], [y, y + 0.32], [f, f + 0.003], 0.001);
            board(m.slot('marks'), [c - 0.05, c + 0.05], [y + 0.27, y + 0.285], [f + 0.003, f + 0.0036]);
            m.slot('handle').cylinder([c, y + 0.17, f + 0.002], 0.012, 0.05, {squash: 0.7});
            board(m.slot('handle'), [c - 0.07, c + 0.07], [y + 0.012, y + 0.018], [f, f + 0.018]);
        }
        return m.parts();
    },
    symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([-w / 2, d / 2 - 0.07], [w / 2, d / 2 - 0.07]),
        linePath([p.kind === 'french' ? 0 : -w * 0.06, d / 2 - 0.07], [p.kind === 'french' ? 0 : -w * 0.06, d / 2]), ...snowflake(0, -0.03, 0.12)).paths,
};

/* ---------- what stands on the worktop ---------- */

const onTop = {category: 'kitchen', mount: 'floor', elevation: WORKTOP.height, snapBack: true} as const;
const microwave: ItemType = {
    ...onTop, id: 'microwave', name: {de: 'Mikrowelle', en: 'Microwave'}, keywords: ['küche', 'mikrowelle', 'microwave'], surface: 1,
    size: {w: 0.49, d: 0.37, h: 0.28}, min: {w: 0.4, d: 0.28, h: 0.22}, max: {w: 0.6, d: 0.5, h: 0.4}, slots: appliance,
    build({w, d, h}) {
        const m = new Model(), z = d / 2 - 0.021;
        board(m.slot('steel'), [-w / 2, w / 2], [0.01, h], [-d / 2, z], 0.004);
        for (const x of [-1, 1]) for (const q of [-1, 1]) m.slot('screen').cylinder([x * (w / 2 - 0.04), 0, q * (d / 2 - 0.05)], 0.012, 0.01);
        ovenFace(m, [-w / 2, w / 2], [0.01, h], z, {...FACE, micro: true});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(linePath([w / 2 - 0.12, d / 2], [w / 2 - 0.12, d / 2 - 0.05])).paths,
};
const coffee: ItemType = {
    ...onTop, id: 'coffee-machine', name: {de: 'Kaffeemaschine', en: 'Coffee machine'}, keywords: ['küche', 'kaffee', 'espresso', 'vollautomat', 'siebträger', 'coffee'], surface: 1,
    size: {w: 0.28, d: 0.42, h: 0.36}, min: {w: 0.18, d: 0.25, h: 0.28}, max: {w: 0.45, d: 0.55, h: 0.5},
    params: [choice('kind', 'Bauart', 'Type', {auto: ['Vollautomat', 'Fully automatic'], lever: ['Siebträger', 'Portafilter'], filter: ['Filtermaschine', 'Filter']})],
    slots: [slot('body', 'Gehäuse', 'Housing', {material: 'plastic', color: '#26282b'}), steelSlot, glassSlot, marksSlot, slot('glass', 'Glas', 'Glass', {material: 'glass'}), slot('coffee', 'Kaffee', 'Coffee', {material: 'plastic', color: '#2b1a10'})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), st = m.slot('steel'), f = d / 2;
        const drip = (depth: number) => {
            board(s, [-w / 2, w / 2], [0, 0.05], [-d / 2, f], 0.006);
            for (let i = 0; i < 9; i++) board(st, [-w / 2 + 0.03 + i * (w - 0.066) / 8, -w / 2 + 0.036 + i * (w - 0.066) / 8], [0.05, 0.053], [f - depth, f - 0.015]);
        };
        if (p.kind === 'filter') {
            board(s, [-w / 2, w / 2], [0, 0.035], [-d / 2, f], 0.006);
            board(s, [-w / 2, w / 2], [0.035, h], [-d / 2, -d / 2 + d * 0.36], 0.01);
            board(s, [-w / 2, w / 2], [h * 0.62, h], [-d / 2 + d * 0.3, f - 0.02], 0.01);
            const r = Math.min(w * 0.4, d * 0.27), z = f - r - 0.025, jh = h * 0.42;
            m.slot('coffee').cylinder([0, 0.04, z], r * 0.93, jh * 0.5, {seg: 24});
            m.slot('glass', {glass: true}).lathe([0, 0.037, z], [[0, 0], [r * 0.95, 0], [r, jh * 0.35], [r * 0.72, jh], [r * 0.68, jh], [r * 0.96, jh * 0.35], [0, 0.003]], {seg: 24});
            s.tube(roundPath([[r * 0.7, 0.03 + jh, z], [r + 0.03, 0.03 + jh, z], [r + 0.03, 0.09, z], [r * 0.9, 0.08, z]], 0.02), 0.007);
            return m.parts();
        }
        if (p.kind === 'lever') {
            drip(d * 0.5);
            board(st, [-w / 2, w / 2], [0.05, h - 0.02], [-d / 2, f - d * 0.45], 0.006);
            board(st, [-w / 2, w / 2], [h * 0.66, h - 0.02], [f - d * 0.46, f - 0.05], 0.006);
            st.cylinder([0, h * 0.58, f - 0.13], 0.034, h * 0.09, {seg: 24}).cylinder([0, h * 0.53, f - 0.13], 0.032, h * 0.05, {seg: 24});
            s.tube([[0, h * 0.555, f - 0.1], [0, h * 0.54, f + 0.0]], 0.013, {sides: 10});
            st.tube(roundPath([[w * 0.36, h * 0.66, f - 0.12], [w * 0.36, h * 0.5, f - 0.1], [w * 0.4, h * 0.25, f - 0.06]], 0.03), 0.004);
            for (const x of [-0.6, 0, 0.6]) m.slot('screen').cylinder([x * w * 0.5, h * 0.8, f - 0.05], x ? 0.012 : 0.022, 0.006, {tilt: -90, seg: 20});
            for (const x of [-1, 1]) st.tube([[x * (w / 2 - 0.01), h - 0.004, -d / 2 + 0.02], [x * (w / 2 - 0.01), h - 0.004, f - d * 0.46]], 0.004);
            return m.parts();
        }
        drip(d * 0.34);
        board(s, [-w / 2, w / 2], [0.05, h], [-d / 2, f - d * 0.36], 0.008);
        board(s, [-w / 2, w / 2], [h * 0.64, h], [f - d * 0.37, f - 0.03], 0.008);
        board(m.slot('screen'), inset([-w / 2, w / 2], 0.02), [h * 0.7, h * 0.94], [f - 0.03, f - 0.028]);
        board(m.slot('marks'), [-0.035, 0.035], [h * 0.8, h * 0.88], [f - 0.028, f - 0.0275]);
        board(st, [-0.04, 0.04], [h * 0.4, h * 0.66], [f - d * 0.37, f - d * 0.18], 0.005);
        for (const x of [-0.013, 0.013]) st.cylinder([x, h * 0.35, f - d * 0.24], 0.005, h * 0.06);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).line(rectPath(0, d * 0.3, w * 0.8, d * 0.3, 0.01)).paths,
};
const kettle: ItemType = {
    ...onTop, snapBack: false, id: 'kettle', name: {de: 'Wasserkocher', en: 'Kettle'}, keywords: ['küche', 'wasserkocher', 'kettle'],
    size: {w: 0.22, d: 0.16, h: 0.25}, min: {w: 0.16, d: 0.12, h: 0.18}, max: {w: 0.28, d: 0.2, h: 0.32}, slots: [steelSlot, slot('handle', 'Griff', 'Handle', {material: 'plastic', color: '#26282b'})],
    build({w, d, h}) {
        const m = new Model(), r = d / 2, x = -w / 2 + r, k = h - 0.02;
        m.slot('handle').cylinder([x, 0, 0], r, 0.018, {seg: 28});
        m.slot('steel').lathe([x, 0.02, 0], [[0, 0], [r * 0.96, 0], [r * 0.98, k * 0.1], [r * 0.72, k * 0.88], [r * 0.7, k * 0.9], [0, k * 0.93]], {seg: 28});
        m.slot('handle').cylinder([x, h - 0.022, 0], 0.014, 0.022);
        m.slot('handle').tube(roundPath([[x + r * 0.7, k * 0.85, 0], [w / 2 - 0.009, k * 0.9, 0], [w / 2 - 0.009, k * 0.25, 0], [x + r * 0.9, k * 0.2, 0]], 0.035), 0.009, {sides: 10});
        m.slot('steel').extrude([x - r * 0.72, k * 0.74, 0], [[0.02, -0.022], [-0.022, 0], [0.02, 0.022]], k * 0.17);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(ellipsePath(-w / 2 + d / 2, 0, d / 2)).line(linePath([-w / 2 + d, 0], [w / 2, 0])).paths,
};
const toaster: ItemType = {
    ...onTop, id: 'toaster', name: {de: 'Toaster', en: 'Toaster'}, keywords: ['küche', 'toaster'], size: {w: 0.3, d: 0.18, h: 0.19}, min: {w: 0.2, d: 0.14, h: 0.15}, max: {w: 0.42, d: 0.3, h: 0.24},
    slots: [steelSlot, slot('inside', 'Schlitze', 'Slots', {material: 'plastic', color: '#1d1d1f'})],
    build({w, d, h}) {
        const m = new Model();
        board(m.slot('inside'), inset([-w / 2, w / 2], 0.015), [0, 0.02], inset([-d / 2, d / 2], 0.012));
        m.slot('steel').box([-0.006, 0.012, 0], [w - 0.012, h - 0.012, d], {r: 0.028});
        for (const z of [-0.026, 0.026]) board(m.slot('inside'), [-w * 0.38, w * 0.34], [h - 0.002, h + 0.0005], [z - 0.013, z + 0.013]);
        m.slot('inside').box([w / 2 - 0.012, h * 0.62, 0], [0.024, 0.014, 0.04]);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.03)).line(rectPath(0, -0.026, w * 0.72, 0.026), rectPath(0, 0.026, w * 0.72, 0.026)).paths,
};

/* ---------- laundry and utility room ---------- */

const machineSlots = [
    slot('body', 'Gehäuse', 'Housing', WHITE), slot('ring', 'Türring', 'Door ring', CHROME), slot('glass', 'Bullauge', 'Porthole', {material: 'screen', color: '#2a2f33'}), marksSlot, glassSlot,
];
function machine(m: Model, w: number, d: number, h: number, kind: 'washer' | 'dryer'): void {
    const f = d / 2 - 0.045, body = m.slot('body'), strip = h - 0.13;
    board(body, [-w / 2, w / 2], [0.015, h], [-d / 2, f], 0.006);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.slot('screen').cylinder([x * (w / 2 - 0.05), 0, z * (d / 2 - 0.09)], 0.02, 0.016);
    // joints: the lid, the panel, the flap of the lint filter
    board(m.slot('marks'), inset([-w / 2, w / 2], 0.004), [strip - 0.002, strip], [f, f + 0.0006]);
    board(m.slot('marks'), [w / 2 - 0.16, w / 2 - 0.04], [0.05, 0.052], [f, f + 0.0006]);
    board(m.slot('marks'), [w / 2 - 0.16, w / 2 - 0.04], [0.13, 0.132], [f, f + 0.0006]);
    if (kind === 'washer') board(body, [-w / 2 + 0.02, -w / 2 + 0.2], [strip + 0.018, h - 0.02], [f, f + 0.006], 0.003);
    else board(body, [w / 2 - 0.2, w / 2 - 0.02], [strip + 0.018, h - 0.02], [f, f + 0.006], 0.003);
    m.slot('ring').cylinder([0, strip + 0.065, f], 0.03, 0.022, {tilt: -90, seg: 28});
    const dx = kind === 'washer' ? 0.17 : -0.17;
    board(m.slot('screen'), [dx - 0.07, dx + 0.07], [strip + 0.035, strip + 0.095], [f, f + 0.0015]);
    board(m.slot('marks'), [dx - 0.02, dx + 0.02], [strip + 0.055, strip + 0.075], [f + 0.0015, f + 0.002]);
    const cy = strip * 0.53, r = Math.min(0.17, w * 0.29);
    m.slot('ring').lathe([0, cy, f], [[r, 0], [r * 1.28, 0], [r * 1.26, 0.022], [r * 1.05, 0.034], [r * 0.93, 0.024], [r * 0.93, 0]], {tilt: -90, seg: 40});
    // the glass bulges inwards on a washer, it lies flat on a dryer
    m.slot('glass').lathe([0, cy, f], kind === 'washer' ? [[r * 0.94, 0.02], [r * 0.7, 0.012], [r * 0.6, 0.004], [0, 0.002]] : [[r * 0.94, 0.02], [r * 0.9, 0.026], [0, 0.028]], {tilt: -90, seg: 32});
    m.slot('ring').box([r * 1.12, cy - 0.035, f + 0.03], [0.02, 0.07, 0.014], {r: 0.005});
}
const machineSymbol = ({w, d}: ItemSize): PlanPath[] => new Plan().body(rectPath(0, 0, w, d, 0.01)).line(ellipsePath(0, 0, Math.min(w, d) * 0.34), linePath([-w / 2, d / 2 - 0.045], [w / 2, d / 2 - 0.045])).paths;
const laundry = {category: 'laundry', mount: 'floor', snapBack: true} as const;
const washer: ItemType = {
    ...laundry, id: 'washing-machine', name: {de: 'Waschmaschine', en: 'Washing machine'}, keywords: ['waschmaschine', 'hauswirtschaft', 'waschen', 'washer', 'laundry'], surface: 1,
    size: {w: 0.6, d: 0.6, h: 0.85}, sizes: [{label: '60 × 60', size: {w: 0.6, d: 0.6, h: 0.85}}, {label: '60 × 45', size: {w: 0.6, d: 0.45, h: 0.85}}], min: {w: 0.45, d: 0.4, h: 0.7}, max: {w: 0.7, d: 0.7, h: 0.95},
    slots: machineSlots,
    build({w, d, h}) {
        const m = new Model();
        machine(m, w, d, h, 'washer');
        return m.parts();
    },
    symbol: machineSymbol,
};
const dryer: ItemType = {
    ...washer, id: 'dryer', name: {de: 'Wäschetrockner', en: 'Tumble dryer'}, keywords: ['trockner', 'wäsche', 'dryer', 'laundry'],
    build({w, d, h}) {
        const m = new Model();
        machine(m, w, d, h, 'dryer');
        return m.parts();
    },
};
const laundryTower: ItemType = {
    ...laundry, id: 'laundry-tower', name: {de: 'Waschmaschine und Trockner', en: 'Washer and dryer, stacked'}, keywords: ['waschturm', 'waschmaschine', 'trockner', 'stack', 'laundry'], surface: 1,
    size: {w: 0.6, d: 0.6, h: 1.72}, min: {w: 0.45, d: 0.4, h: 1.5}, max: {w: 0.7, d: 0.7, h: 1.95}, slots: machineSlots,
    build({w, d, h}) {
        const m = new Model(), one = (h - 0.02) / 2;
        machine(m, w, d, one, 'washer');
        board(m.slot('body'), [-w / 2, w / 2], [one, one + 0.02], [-d / 2, d / 2 - 0.045], 0.002);
        m.group({at: [0, one + 0.02, 0]}, () => machine(m, w, d, one, 'dryer'));
        return m.parts();
    },
    symbol: machineSymbol,
};
const utilitySink: ItemType = {
    ...laundry, id: 'utility-sink', name: {de: 'Ausgussbecken', en: 'Utility sink'}, keywords: ['hauswirtschaft', 'ausguss', 'waschbecken', 'keller', 'utility', 'sink'],
    size: {w: 0.6, d: 0.5, h: 1.1}, min: {w: 0.4, d: 0.4, h: 1.08}, max: {w: 0.8, d: 0.6, h: 1.3},
    slots: [...slots('body', 'front', 'handle'), slot('basin', 'Becken', 'Basin', {material: 'ceramic'}), slot('tap', 'Armatur', 'Tap', CHROME)],
    build({w, d, h}) {
        const m = new Model(), rim = 0.85, in0 = [w - 0.07, d - 0.13] as [number, number];
        const hole = bowl(m, 'basin', [0, rim, 0.03], in0, 0.26, {corner: 0.05, wall: 0.01, drain: 'tap'});
        m.slot('basin').extrude([0, rim - 0.03, 0], rectOutline(w, d, 0.02), 0.032, {holes: [hole], r: 0.004});
        const y: Span = [0.06, rim - 0.03], z: Span = [-d / 2 + 0.01, d / 2 - 0.035], x = inset([-w / 2, w / 2], 0.012);
        carcass(m, 'body', x, y, z, {top: false, r: 0});
        board(m.slot('body'), x, [0, 0.06], [z[1] - 0.05, z[1] - 0.034]);
        doors(m, x, y, z[1], {handle: 'bar', grip: 'high', pairFrom: 0.5});
        board(m.slot('basin'), [-w / 2 + 0.02, w / 2 - 0.02], [rim, rim + 0.05], [-d / 2, -d / 2 + 0.012], 0.003);
        tap(m, 'tap', [0, rim + 0.002, -d / 2 + 0.034], {h: h - rim - 0.0125, reach: 0.2});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).soft(rectPath(0, 0.03, w - 0.07, d - 0.13, 0.05)).line(ellipsePath(0, 0.03, 0.02)).paths,
};
const basket: ItemType = {
    ...laundry, snapBack: false, id: 'laundry-basket', name: {de: 'Wäschekorb', en: 'Laundry basket'}, keywords: ['wäsche', 'korb', 'laundry', 'hamper'],
    size: {w: 0.42, d: 0.32, h: 0.55}, min: {w: 0.25, d: 0.2, h: 0.25}, max: {w: 0.7, d: 0.5, h: 0.7},
    slots: [slot('basket', 'Korb', 'Basket', {material: 'wicker'}), slot('cloth', 'Wäsche', 'Laundry', {material: 'fabric', color: '#dfe3e6'})],
    build({w, d, h}) {
        const m = new Model(), o = rectOutline(w - 0.012, d - 0.012, 0.06), i = rectOutline(w - 0.03, d - 0.03, 0.05), s = m.slot('basket');
        s.extrude([0, 0, 0], o, h - 0.02, {holes: [i], crease: 40}).extrude([0, 0, 0], i, 0.01);
        s.extrude([0, h - 0.022, 0], rectOutline(w, d, 0.065), 0.022, {holes: [rectOutline(w - 0.036, d - 0.036, 0.048)], r: 0.005});
        m.slot('cloth').cushion([0, h * 0.55, 0], [w - 0.04, h * 0.45 - 0.02, d - 0.04], {crown: 0.06});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.06)).line(rectPath(0, 0, w - 0.04, d - 0.04, 0.05)).paths,
};
const airer: ItemType = {
    ...laundry, snapBack: false, id: 'clothes-airer', name: {de: 'Wäscheständer', en: 'Clothes airer'}, keywords: ['wäsche', 'trocknen', 'wäscheständer', 'drying rack'],
    size: {w: 1.8, d: 0.55, h: 0.95}, min: {w: 1, d: 0.4, h: 0.7}, max: {w: 2.2, d: 0.7, h: 1.2}, params: [flag('clothes', 'Mit Wäsche', 'With laundry')],
    slots: [slot('frame', 'Gestell', 'Frame', {material: 'metal', params: {kind: 'white'}}), slot('cloth', 'Wäsche', 'Laundry', {material: 'fabric', color: '#8fa5b5'})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('frame'), y = h - 0.008, a = w * 0.27, r = 0.008;
        const side = d / 2 - r;
        for (const z of [-side, side]) s.tube([[-w / 2 + r, y, z], [w / 2 - r, y, z]], r);
        for (const x of [-w / 2 + r, -a, a, w / 2 - r]) s.tube([[x, y, -side], [x, y, side]], r);
        for (let i = 1; i < 9; i++) s.tube([[-w / 2 + r, y, -side + i * 2 * side / 9], [w / 2 - r, y, -side + i * 2 * side / 9]], 0.002, {sides: 4});
        // crossed legs
        for (const q of [-1, 1]) s.tube(roundPath([[q * a, y, -side], [-q * a * 0.9, r, -side], [-q * a * 0.9, r, side], [q * a, y, side]], 0.02), r);
        if (p.clothes) for (const [z, x, cw, ch] of [[-0.12, -0.45, 0.4, 0.5], [0, 0.1, 0.5, 0.42], [0.12, -0.2, 0.35, 0.55], [0.06, 0.62, 0.3, 0.36]] as [number, number, number, number][]) {
            const cx = x * w / 1.8;
            m.slot('cloth').bar([[cx, h - ch, z - 0.012], [cx, h - 0.01, z - 0.006], [cx, h - 0.01, z + 0.006], [cx, h - ch * 0.9, z + 0.012]], cw, 0.004);
        }
        return m.parts();
    },
    symbol({w, d}) {
        const s = new Plan().body(rectPath(0, 0, w, d));
        for (let i = 1; i < 6; i++) s.line(linePath([-w / 2, -d / 2 + i * d / 6], [w / 2, -d / 2 + i * d / 6]));
        return s.paths;
    },
};
const ironing: ItemType = {
    ...laundry, snapBack: false, id: 'ironing-board', name: {de: 'Bügelbrett', en: 'Ironing board'}, keywords: ['bügeln', 'bügeleisen', 'ironing'],
    size: {w: 1.3, d: 0.4, h: 0.92}, min: {w: 0.9, d: 0.3, h: 0.7}, max: {w: 1.6, d: 0.5, h: 1.05},
    slots: [slot('cover', 'Bezug', 'Cover', {material: 'fabric', color: '#7d94a6'}), slot('frame', 'Gestell', 'Frame', {material: 'metal', params: {kind: 'white'}})],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('frame'), line: P2[] = [];
        // blunt on the right, a rounded nose on the left
        for (let i = 0; i <= 24; i++) {
            const t = i / 24, x = -w / 2 + t * w, half = d / 2 * Math.min(1, Math.pow(Math.sin(Math.min(1, t * 1.7) * Math.PI / 2), 0.7)) * (t > 0.96 ? 1 - (t - 0.96) * 3 : 1);
            line.push([x, half]);
        }
        m.slot('cover').extrude([0, h - 0.03, 0], [...line, ...line.slice(1).map(([x, z]): P2 => [x, -z]).reverse()], 0.03, {r: 0.008});
        for (const [a, b, z] of [[-0.32, 0.36, 0.08], [0.34, -0.34, 0.05]] as [number, number, number][]) {
            for (const q of [-z, z]) s.tube([[a * w, h - 0.03, q], [b * w, 0.012, q * 1.6]], 0.01);
            s.tube([[b * w, 0.012, -d * 0.42], [b * w, 0.012, d * 0.42]], 0.012);
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(`M${-w / 2} 0C${-w / 2} ${-d * 0.4} ${-w * 0.2} ${-d / 2} 0 ${-d / 2}L${w / 2} ${-d / 2}L${w / 2} ${d / 2}L0 ${d / 2}C${-w * 0.2} ${d / 2} ${-w / 2} ${d * 0.4} ${-w / 2} 0z`).paths,
};

export const kitchen: ItemType[] = [
    kitchenBase, kitchenSink, kitchenHob, dishwasher, kitchenCorner, kitchenIsland, kitchenTall, kitchenWall, kitchenWallCorner, hood, hoodIsland, rangeCooker,
    fridge, sideBySide, microwave, coffee, kettle, toaster, washer, dryer, laundryTower, utilitySink, basket, airer, ironing,
];

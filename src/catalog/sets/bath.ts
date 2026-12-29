// The bathroom: basins, WC, tubs, showers, mirrors, towel radiators. Heights as they are installed in Germany.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, SlotSpec} from '../types.ts';
import {Model, Plan, ellipseOutline, ellipsePath, linePath, polyPath, rectOutline, rectPath, superOutline} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {CHROME, FRONT, FRONT_STYLES, MIRROR, OAK, WHITE, board, choice, doors, drawers, flag, front, handleParam, inset, slots, split} from '../kit/cabinet.ts';
import type {FrontOpts, FrontStyle, HandleKind, Span} from '../kit/cabinet.ts';
import {bowl, dOutline, loft, ringAt, showerSet, tap, wallMixer} from '../kit/fittings.ts';

/** whole centimetres, as the shops name them (201 for 201.2); the size itself is exact */
const cm = (n: number): string => String(Math.round(n * 100));
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const ceramic = slot('ceramic', 'Keramik', 'Ceramic', {material: 'ceramic'});
const metal = slot('tap', 'Armatur', 'Fittings', CHROME);
const acrylic = slot('ceramic', 'Wanne', 'Tub', {material: 'ceramic'});
const glass = slot('glass', 'Glas', 'Glass', {material: 'glass'});
const mirror = slot('mirror', 'Spiegel', 'Mirror', MIRROR);
const led = slot('lamp', 'Beleuchtung', 'Lamps', {material: 'plastic', color: '#fff4e2'});
const floor = {category: 'bath', mount: 'floor', snapBack: true} as const;
const flat = (list: [number, number][], h: number): NonNullable<ItemType['sizes']> => list.map(([w, d]) => ({label: `${cm(w)} × ${cm(d)}`, size: {w, d, h}}));

const washbasin: ItemType = {
    ...floor, id: 'washbasin', name: {de: 'Waschbecken', en: 'Washbasin'}, keywords: ['bad', 'waschtisch', 'waschbecken', 'handwaschbecken', 'gäste-wc', 'basin', 'sink'],
    size: {w: 0.6, d: 0.48, h: 0.85}, sizes: flat([[0.36, 0.25], [0.45, 0.35], [0.55, 0.45], [0.6, 0.48], [0.8, 0.48]], 0.85),
    min: {w: 0.34, d: 0.22, h: 0.75}, max: {w: 1.3, d: 0.6, h: 1},
    params: [choice('under', 'Darunter', 'Below', {siphon: ['Siphon', 'Trap'], half: ['Halbsäule', 'Half pedestal'], pedestal: ['Standsäule', 'Pedestal']}), choice('shape', 'Form', 'Shape', {round: ['Rund', 'Rounded'], square: ['Eckig', 'Square']})],
    slots: [ceramic, metal],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('ceramic'), small = d < 0.34, bd = d - (small ? 0.1 : 0.17), bw = w - (small ? 0.12 : 0.1), bz = (d - bd) / 2 - 0.035;
        const outer = p.shape === 'square' ? rectOutline(w, d, [0.01, 0.01, 0.02, 0.02], 5) : dOutline(w, d, 0.5, 0.012);
        const hole = bowl(m, 'ceramic', [0, h, bz], [bw, bd], 0.11, {corner: p.shape === 'square' ? 0.04 : bd * 0.42, wall: 0.006, drain: 'tap'});
        s.extrude([0, h - 0.045, 0], outer, 0.045, {holes: [hole], r: 0.008});
        // its underside draws in towards the wall
        s.add(loft([ringAt(outer, h - 0.15, 0.62, 0.56, -d * 0.2), ringAt(outer, h - 0.12, 0.8, 0.78, -d * 0.1), ringAt(outer, h - 0.036, 0.985, 0.985, 0)], {bottom: true}));
        tap(m, 'tap', [0, h, bz - bd / 2 - (small ? 0.024 : 0.045)], {h: small ? 0.1 : 0.13, reach: Math.min(0.14, bd * 0.5), neck: 'low'});
        const z = -d / 2 + Math.min(0.15, d * 0.36);
        if (p.under === 'siphon') {
            const c = m.slot('tap');
            c.cylinder([0, h - 0.36, z], 0.032, 0.12).cylinder([0, h - 0.26, z], 0.016, 0.12);
            c.tube([[0, h - 0.29, z], [0, h - 0.29, -d / 2 + 0.002]], 0.016).cylinder([0, h - 0.29, -d / 2 + 0.002], 0.035, 0.006, {tilt: -90});
            for (const x of [-0.08, 0.08]) c.tube([[x, h - 0.32, -d / 2 + 0.002], [x, h - 0.32, -d / 2 + 0.04], [x, h - 0.12, -d / 2 + 0.04]], 0.007);
        } else {
            const low = p.under === 'half' ? h * 0.5 : 0, o = dOutline(Math.min(0.2, w * 0.4), Math.min(0.24, d * 0.56), 0.4, 0.01), dz = -d / 2 + Math.min(0.24, d * 0.56) / 2;
            s.add(loft([ringAt(o, low, low ? 0.7 : 1.12, low ? 0.7 : 1, low ? dz - 0.03 : dz), ringAt(o, low + 0.04, low ? 0.92 : 1.02, low ? 0.9 : 0.96, low ? dz - 0.01 : dz), ringAt(o, h - 0.25, 0.92, 0.9, dz - 0.01), ringAt(o, h - 0.13, 1.1, 1, dz)], {bottom: true}));
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const small = d < 0.34, bd = d - (small ? 0.1 : 0.17), z = (d - bd) / 2 - 0.035;
        return new Plan().body(polyPath(p.shape === 'square' ? rectOutline(w, d, 0.015) : dOutline(w, d, 0.5, 0.012)))
            .soft(p.shape === 'square' ? rectPath(0, z, w - 0.1, bd, 0.04) : ellipsePath(0, z, w / 2 - 0.05, bd / 2)).line(ellipsePath(0, z, 0.018), linePath([0, -d / 2 + 0.05], [0, z - 0.03])).paths;
    },
};

const basinCount = (w: number): number => (w >= 1.15 ? 2 : 1);
const vanity: ItemType = {
    ...floor, id: 'vanity', name: {de: 'Waschtisch mit Unterschrank', en: 'Vanity unit'}, keywords: ['bad', 'waschtisch', 'doppelwaschtisch', 'unterschrank', 'aufsatzbecken', 'vanity'],
    size: {w: 0.8, d: 0.48, h: 0.86}, sizes: flat([[0.6, 0.48], [0.8, 0.48], [1, 0.48], [1.2, 0.48], [1.4, 0.5]], 0.86), min: {w: 0.45, d: 0.38, h: 0.75}, max: {w: 2, d: 0.6, h: 1},
    params: [choice('basin', 'Becken', 'Basin', {inset: ['Eingelassen', 'Inset'], bowl: ['Aufsatzbecken', 'Countertop bowl']}), choice('stand', 'Unterbau', 'Base', {wall: ['Hängend', 'Wall-hung'], floor: ['Stehend', 'Standing']}),
        choice('front', 'Front', 'Front', {flat: FRONT_STYLES['flat']!, frame: FRONT_STYLES['frame']!}), handleParam('edge')],
    slots: [...slots('body', 'front', 'handle', {top: OAK}), ceramic, metal],
    build({w, d, h}, p) {
        const m = new Model(), n = basinCount(w), vessel = p.basin === 'bowl', bh = vessel ? 0.12 : 0, counter = h - bh, t = vessel ? 0.03 : 0.018, z = d / 2 - 0.008 - FRONT;
        const cells = split([-w / 2, w / 2], n), bd = d - 0.17, holes: P2[][] = [];
        for (const c of cells) {
            const x = (c[0] + c[1]) / 2;
            if (vessel) {
                const r = Math.min(0.2, d / 2 - 0.045), o = superOutline(r * 2.2, r * 1.75, 2.6, 36), s = m.slot('ceramic'), bz = 0.045;
                m.group({at: [x, 0, bz]}, () => {
                    s.add(loft([ringAt(o, counter, 0.66), ringAt(o, counter + 0.025, 0.82), ringAt(o, counter + bh * 0.7, 0.97), ringAt(o, h, 1)], {bottom: true}));
                    s.add(loft([ringAt(o, counter + 0.02, 0.55), ringAt(o, counter + 0.035, 0.76), ringAt(o, counter + bh * 0.7, 0.92), ringAt(o, h, 0.965)], {inside: true, bottom: true}));
                    s.extrude([0, h - 0.002, 0], o, 0.003, {holes: [o.map(([a, b]): P2 => [a * 0.965, b * 0.965])]});
                    m.slot('tap').cylinder([0, counter + 0.02, 0], 0.024, 0.004);
                });
                tap(m, 'tap', [x, counter, bz - r * 0.875 - 0.03], {h: 0.24, reach: 0.15, neck: 'low'});
            } else {
                holes.push(bowl(m, 'ceramic', [x, h, 0.035], [Math.min(0.56, c[1] - c[0] - 0.1), bd], 0.11, {corner: 0.05, wall: 0.006, drain: 'tap'}));
                tap(m, 'tap', [x, h, -d / 2 + 0.06], {h: 0.13, reach: 0.13, neck: 'low'});
            }
        }
        m.slot(vessel ? 'top' : 'ceramic').extrude([0, counter - t, 0], rectOutline(w, d, vessel ? 0 : 0.006, 2), t, {holes, r: 0.003});
        const y: Span = [p.stand === 'floor' ? 0.07 : 0.32, counter - t], x: Span = inset([-w / 2, w / 2], 0.004), body = m.slot('body');
        for (const q of [[x[0], x[0] + 0.018], [x[1] - 0.018, x[1]]] as Span[]) board(body, q, y, [-d / 2, z - 0.001], 0.001);
        board(body, inset(x, 0.018), [y[0], y[0] + 0.018], [-d / 2, z - 0.001]);
        board(body, inset(x, 0.018), y, [z - 0.02, z - 0.003]);
        if (p.stand === 'floor') board(body, x, [0, 0.07], [-d / 2 + 0.02, z - 0.04]);
        for (const c of split(x, w > 1.05 ? 2 : 1)) drawers(m, c, y, z, [1, 1], {style: p.front as FrontStyle, handle: p.handle as HandleKind, pull: 'top', length: Math.min(0.4, (c[1] - c[0]) * 0.5)});
        return m.parts();
    },
    symbol({w, d}, p) {
        const s = new Plan().body(rectPath(0, 0, w, d));
        for (const c of split([-w / 2, w / 2], basinCount(w))) {
            const x = (c[0] + c[1]) / 2;
            s.soft(p.basin === 'bowl' ? ellipsePath(x, 0.045, 0.21, 0.17) : rectPath(x, 0.035, Math.min(0.56, c[1] - c[0] - 0.1), d - 0.17, 0.05)).line(ellipsePath(x, 0.035, 0.018), linePath([x, -d / 2 + 0.05], [x, 0]));
        }
        return s.paths;
    },
};

function wcBowl(m: Model, w: number, d: number, h: number, hung: boolean, z0: number): void {
    const o = dOutline(w, d, 0.4, 0.02), s = m.slot('ceramic'), rim = h - 0.04;
    s.add(loft(hung
        ? [ringAt(o, 0.075, 0.5, 0.42, z0 - d * 0.28), ringAt(o, 0.1, 0.66, 0.6, z0 - d * 0.19), ringAt(o, rim * 0.62, 0.86, 0.86, z0 - d * 0.065), ringAt(o, rim - 0.05, 0.97, 0.98, z0 - 0.005), ringAt(o, rim, 0.98, 0.985, z0)]
        : [ringAt(o, 0, 0.72, 0.78, z0 - d * 0.08), ringAt(o, 0.03, 0.7, 0.76, z0 - d * 0.09), ringAt(o, rim * 0.55, 0.78, 0.82, z0 - d * 0.075), ringAt(o, rim - 0.06, 0.96, 0.97, z0 - 0.008), ringAt(o, rim, 0.98, 0.985, z0)],
    {bottom: true, top: true}));
}
const WC_PARAMS = [choice('kind', 'Bauart', 'Type', {hung: ['Wandhängend', 'Wall-hung'], stand: ['Stand-WC mit Spülkasten', 'Close-coupled']}), flag('open', 'Deckel offen', 'Lid open')];
const toilet: ItemType = {
    ...floor, id: 'toilet', name: {de: 'WC', en: 'Toilet'}, keywords: ['bad', 'toilette', 'klo', 'wc', 'toilet', 'loo'],
    size: {w: 0.36, d: 0.54, h: 0.43}, sizes: [{label: '36 × 54', size: {w: 0.36, d: 0.54, h: 0.43}, params: {kind: 'hung'}}, {label: '38 × 66', size: {w: 0.38, d: 0.66, h: 0.43}, params: {kind: 'stand'}}],
    min: {w: 0.33, d: 0.46, h: 0.38}, max: {w: 0.42, d: 0.75, h: 0.52}, params: WC_PARAMS,
    slots: [ceramic, slot('seat', 'Sitz', 'Seat', {material: 'plastic', color: '#f7f7f5'}), metal],
    build({w, d, h}, p) {
        const m = new Model(), hung = p.kind === 'hung', tank = hung ? 0 : 0.17, bd = d - tank, z0 = tank / 2;
        wcBowl(m, w, bd, h, hung, z0);
        const o = dOutline(w, bd - 0.03, 0.36, 0.04), z = z0 + 0.015, seat = m.slot('seat');
        const hole = superOutline(w * 0.6, bd * 0.56, 2.4, 28).map(([a, b]): P2 => [a, b + bd * 0.06]);
        seat.extrude([0, h - 0.038, z], o, 0.017, {holes: p.open ? [hole] : [], r: 0.005});
        if (p.open) {
            m.group({at: [0, h - 0.02, z0 - bd / 2 + 0.05], tilt: -94}, () => seat.extrude([0, 0, (bd - 0.03) / 2], o, 0.018, {r: 0.006}));
            m.slot('tap').extrude([0, h - 0.0398, z], hole, 0.0005);
        } else seat.extrude([0, h - 0.019, z], o, 0.019, {r: 0.006});
        for (const x of [-0.075, 0.075]) m.slot('tap').tube([[x - 0.02, h - 0.018, z0 - bd / 2 + 0.032], [x + 0.02, h - 0.018, z0 - bd / 2 + 0.032]], 0.01);
        if (hung) {
            // the flush plate on the wall above
            m.slot('seat').box([0, 0.98, -d / 2 + 0.006], [0.246, 0.164, 0.012], {r: 0.003});
            m.slot('tap').box([-0.045, 1, -d / 2 + 0.013], [0.13, 0.124, 0.004], {r: 0.001}).box([0.068, 1, -d / 2 + 0.013], [0.082, 0.124, 0.004], {r: 0.001});
        } else {
            m.slot('ceramic').box([0, h - 0.03, -d / 2 + 0.085], [w, 0.36, 0.165], {r: 0.025}).box([0, h + 0.33, -d / 2 + 0.088], [w + 0.004, 0.03, 0.172], {r: 0.01});
            m.slot('ceramic').box([0, 0.1, -d / 2 + 0.1], [w * 0.66, h - 0.12, 0.19], {r: 0.02});
            m.slot('tap').cylinder([0, h + 0.36, -d / 2 + 0.088], 0.02, 0.005, {seg: 24});
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const tank = p.kind === 'stand' ? 0.17 : 0, o = dOutline(w, d - tank, 0.4, 0.02).map(([a, b]): P2 => [a, b + tank / 2]), s = new Plan();
        if (tank) s.body(rectPath(0, -d / 2 + tank / 2, w, tank, 0.02));
        return s.body(polyPath(o)).soft(ellipsePath(0, tank / 2 + d * 0.05, w * 0.32, (d - tank) * 0.31)).paths;
    },
};
const bidet: ItemType = {
    ...floor, id: 'bidet', name: {de: 'Bidet', en: 'Bidet'}, keywords: ['bad', 'bidet'], size: {w: 0.36, d: 0.54, h: 0.4}, min: {w: 0.33, d: 0.46, h: 0.36}, max: {w: 0.42, d: 0.66, h: 0.48}, slots: [ceramic, metal],
    build({w, d, h}) {
        const m = new Model(), o = dOutline(w, d, 0.4, 0.02), s = m.slot('ceramic'), z = 0.035, i = superOutline(w * 0.74, d * 0.62, 2.4, 32).map(([a, b]): P2 => [a, b + z]);
        s.add(loft([ringAt(o, 0.05, 0.5, 0.42, -d * 0.28), ringAt(o, 0.08, 0.66, 0.6, -d * 0.19), ringAt(o, h * 0.55, 0.86, 0.86, -d * 0.065), ringAt(o, h - 0.05, 0.98, 0.98, -0.004), ringAt(o, h - 0.01, 1, 1)], {bottom: true}));
        s.extrude([0, h - 0.012, 0], o, 0.012, {holes: [i], r: 0.004});
        const c = superOutline(w * 0.74, d * 0.62, 2.4, 32);
        s.add(loft([ringAt(c, h - 0.13, 0.4, 0.4, z), ringAt(c, h - 0.12, 0.62, 0.62, z), ringAt(c, h - 0.06, 0.92, 0.92, z), ringAt(c, h, 1, 1, z)], {inside: true, bottom: true}));
        m.slot('tap').cylinder([0, h - 0.129, z], 0.022, 0.004);
        // the bowl hangs clear of the floor; its bolts do not
        s.box([0, 0, -d / 2 + 0.02], [w * 0.36, h * 0.4, 0.04], {r: 0.008});
        tap(m, 'tap', [0, h, -d / 2 + 0.05], {h: 0.12, reach: 0.11, neck: 'low'});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(dOutline(w, d, 0.4, 0.02))).soft(ellipsePath(0, 0.035, w * 0.37, d * 0.31)).line(ellipsePath(0, 0.035, 0.018), linePath([0, -d / 2 + 0.05], [0, -d / 2 + 0.16])).paths,
};
const urinal: ItemType = {
    id: 'urinal', name: {de: 'Urinal', en: 'Urinal'}, category: 'bath', keywords: ['bad', 'pissoir', 'urinal'], size: {w: 0.32, d: 0.33, h: 0.56}, min: {w: 0.28, d: 0.26, h: 0.45}, max: {w: 0.42, d: 0.42, h: 0.8},
    mount: 'wall', snapBack: true, elevation: 0.55, slots: [ceramic, metal],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('ceramic'), n = 9, rings: P2[] = dOutline(w, d, 0.3, 0.03);
        // deep at the lip, drawn in above it and below
        const depth = (t: number) => (t < 0.5 ? 0.45 + 0.55 * Math.sin(t * Math.PI) : 1 - 0.62 * Math.pow((t - 0.5) * 2, 0.7));
        const ring = (t: number, k: number) => {
            const f = depth(t), sx = (t < 0.4 ? 0.6 + t : 1 - (t - 0.4) * 0.14) * k;
            return ringAt(rings, t * h, sx, f * k, -d / 2 + d * f / 2);
        };
        s.add(loft(Array.from({length: n}, (_, i) => ring(i / (n - 1), 1)), {bottom: true, top: true}));
        // the opening: a darker hollow lying on the slanting front
        const lip = 0.5, z = -d / 2 + d;
        m.group({at: [0, h * lip + 0.006, z - 0.012], tilt: 38}, () => {
            const o = superOutline(w * 0.74, h * 0.46, 2.6, 32).map(([a, b]): P2 => [a, b + h * 0.23]);
            s.extrude([0, 0, 0], o, 0.02, {axis: 'z', r: 0.008, holes: [o.map(([a, b]): P2 => [a * 0.86, h * 0.23 + (b - h * 0.23) * 0.9])]});
        });
        m.slot('tap').cylinder([0, h - 0.05, -d / 2 + 0.04], 0.012, 0.05);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(dOutline(w, d, 0.3, 0.03))).soft(ellipsePath(0, d * 0.08, w * 0.34, d * 0.3)).paths,
};

/* ---------- tubs ---------- */

/** The hollow of a tub under its rim: a sloping skin and the floor. */
function hollow(m: Model, line: P2[], h: number, depth: number, x = 0, z = 0): void {
    m.group({at: [x, 0, z]}, () => m.slot('ceramic').add(loft([
        ringAt(line, h - depth, 0.74, 0.66), ringAt(line, h - depth + 0.02, 0.81, 0.76), ringAt(line, h - depth * 0.6, 0.88, 0.86), ringAt(line, h - 0.02, 0.985, 0.98), ringAt(line, h, 1),
    ], {inside: true, bottom: true})));
}
const bathtub: ItemType = {
    ...floor, id: 'bathtub', name: {de: 'Badewanne', en: 'Bathtub'}, keywords: ['bad', 'wanne', 'badewanne', 'bathtub'],
    size: {w: 1.7, d: 0.75, h: 0.57}, sizes: flat([[1.6, 0.7], [1.7, 0.75], [1.8, 0.8], [1.9, 0.9]], 0.57), min: {w: 1.2, d: 0.65, h: 0.4}, max: {w: 2.2, d: 1.3, h: 0.7},
    params: [choice('mixer', 'Armatur', 'Mixer', {side: ['Lange Seite', 'Long side'], end: ['Kurze Seite', 'Short side'], none: ['Ohne', 'None']}), flag('screen', 'Duschabtrennung', 'Shower screen')],
    slots: [acrylic, slot('apron', 'Verkleidung', 'Apron', WHITE), metal, glass],
    build({w, d, h}, p) {
        const m = new Model(), rim = 0.05, i = superOutline(w - 2 * rim, d - 2 * rim, 5, 56);
        m.slot('ceramic').extrude([0, h - 0.035, 0], rectOutline(w, d, 0.012), 0.035, {holes: [i], r: 0.008});
        hollow(m, i, h, Math.min(0.44, h - 0.06));
        const a = m.slot('apron'), x = inset([-w / 2, w / 2], 0.012), z = inset([-d / 2, d / 2], 0.012);
        for (const q of [[z[0], z[0] + 0.01], [z[1] - 0.01, z[1]]] as Span[]) board(a, x, [0, h - 0.035], q);
        for (const q of [[x[0], x[0] + 0.01], [x[1] - 0.01, x[1]]] as Span[]) board(a, q, [0, h - 0.035], z);
        m.slot('tap').cylinder([0, h - 0.13, -d / 2 + rim + 0.026], 0.032, 0.012, {tilt: -84, seg: 24}).cylinder([0, h - Math.min(0.44, h - 0.06), 0], 0.03, 0.004, {seg: 20});
        if (p.mixer !== 'none') m.group(p.mixer === 'end' ? {at: [-w / 2, 0, 0], turn: -90} : {at: [0, 0, -d / 2]}, () => {
            wallMixer(m, 'tap', [0, h + 0.17, 0]);
            m.slot('tap').bar([[0, h + 0.165, 0.05], [0, h + 0.145, 0.19]], 0.034, 0.018, {r: 0.005});
        });
        if (p.screen) {
            m.slot('glass', {glass: true}).box([-w / 2 + 0.42, h, d / 2 - 0.03], [0.8, 1.4, 0.006], {r: 0});
            board(m.slot('tap'), [-w / 2 + 0.005, -w / 2 + 0.022], [h, h + 1.4], [d / 2 - 0.04, d / 2 - 0.02], 0.001);
        }
        return m.parts();
    },
    symbol: ({w, d}, p) => new Plan().body(rectPath(0, 0, w, d, 0.012)).soft(rectPath(0, 0, w - 0.1, d - 0.1, 0.16)).line(ellipsePath(0, 0, 0.02),
        ...(p.mixer === 'side' ? [rectPath(0, -d / 2 + 0.05, 0.27, 0.04, 0.01)] : p.mixer === 'end' ? [rectPath(-w / 2 + 0.05, 0, 0.04, 0.27, 0.01)] : [])).paths,
};
const freeTub: ItemType = {
    ...floor, snapBack: false, id: 'bathtub-free', name: {de: 'Freistehende Badewanne', en: 'Freestanding bathtub'}, keywords: ['bad', 'wanne', 'freistehend', 'oval', 'bathtub'],
    size: {w: 1.7, d: 0.8, h: 0.58}, sizes: flat([[1.5, 0.75], [1.7, 0.8], [1.8, 0.85]], 0.58), min: {w: 1.3, d: 0.65, h: 0.45}, max: {w: 2.1, d: 1.1, h: 0.75},
    params: [flag('mixer', 'Standarmatur', 'Floor-standing mixer', true)], slots: [acrylic, metal],
    build({w, d, h}, p) {
        const m = new Model(), o = superOutline(w, d, 2.5, 56), s = m.slot('ceramic'), k = 0.94;
        s.add(loft([ringAt(o, 0, 0.8, 0.72), ringAt(o, 0.02, 0.815, 0.735), ringAt(o, h * 0.5, 0.88, 0.85), ringAt(o, h - 0.03, 0.99, 0.985), ringAt(o, h - 0.006, 1)], {bottom: true}));
        s.extrude([0, h - 0.008, 0], o, 0.008, {holes: [o.map(([a, b]): P2 => [a * k, b * k])], r: 0.003});
        hollow(m, o.map(([a, b]): P2 => [a * k, b * k]), h, h - 0.13);
        m.slot('tap').cylinder([0, 0.131, 0], 0.03, 0.004, {seg: 20});
        if (p.mixer) {
            // beside the tub at its back, the spout over the rim
            const z = -d / 2 + 0.02, x = w * 0.36;
            m.slot('tap').cylinder([x, 0, z], 0.04, 0.012, {seg: 24});
            m.slot('tap').tube([[x, 0.01, z], [x, h + 0.28, z]], 0.017, {sides: 14});
            m.group({at: [x, h + 0.14, z]}, () => tap(m, 'tap', [0, 0, 0], {h: 0.24, reach: 0.22}));
        }
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(superOutline(w, d, 2.5, 56))).soft(polyPath(superOutline(w * 0.92, d * 0.86, 2.5, 48))).line(ellipsePath(0, 0, 0.02)).paths,
};
const cornerTub: ItemType = {
    ...floor, id: 'bathtub-corner', name: {de: 'Eckbadewanne', en: 'Corner bathtub'}, keywords: ['bad', 'wanne', 'eckwanne', 'whirlpool', 'corner'],
    size: {w: 1.4, d: 1.4, h: 0.57}, sizes: flat([[1.3, 1.3], [1.4, 1.4], [1.5, 1.5]], 0.57), min: {w: 1.2, d: 1.2, h: 0.45}, max: {w: 1.7, d: 1.7, h: 0.7}, slots: [acrylic, slot('apron', 'Verkleidung', 'Apron', WHITE), metal],
    build({w, d, h}) {
        const m = new Model(), o = quadrant(w, d, 0.32), c = (k: number): P2[] => o.map(([a, b]): P2 => [-w * 0.09 + (a + w * 0.09) * k, -d * 0.09 + (b + d * 0.09) * k]);
        const i = c(0.84);
        m.slot('ceramic').extrude([0, h - 0.035, 0], o, 0.035, {holes: [i], r: 0.008});
        m.slot('apron').extrude([0, 0, 0], c(0.985), h - 0.035, {holes: [c(0.96)]});
        const centred = i.map(([a, b]): P2 => [a + w * 0.09, b + d * 0.09]);
        hollow(m, centred, h, 0.43, -w * 0.09, -d * 0.09);
        m.slot('tap').cylinder([-w * 0.09, h - 0.43, -d * 0.09], 0.03, 0.004);
        m.group({at: [-w / 2 + 0.19, h, -d / 2 + 0.19], turn: -45}, () => tap(m, 'tap', [0, 0, 0], {h: 0.16, reach: 0.17, neck: 'low'}));
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(polyPath(quadrant(w, d, 0.32))).soft(ellipsePath(-w * 0.09, -d * 0.09, w * 0.36, d * 0.36)).line(ellipsePath(-w * 0.09, -d * 0.09, 0.02)).paths,
};
/** Square in the back left corner, a quarter circle towards the room; `straight` is the share of the sides before it. */
function quadrant(w: number, d: number, straight: number): P2[] {
    const [rx, rz] = [w * (1 - straight), d * (1 - straight)], out: P2[] = [[-w / 2, -d / 2], [w / 2, -d / 2]];
    for (let i = 0; i <= 16; i++) {
        const a = Math.PI / 2 * i / 16;
        out.push([w / 2 - rx + rx * Math.cos(a), d / 2 - rz + rz * Math.sin(a)]);
    }
    out.push([-w / 2, d / 2]);
    return out;
}

/* ---------- showers ---------- */

const shower: ItemType = {
    ...floor, id: 'shower', name: {de: 'Dusche', en: 'Shower'}, keywords: ['bad', 'dusche', 'duschkabine', 'walk-in', 'viertelkreis', 'shower'],
    size: {w: 1.2, d: 0.9, h: 2.1}, sizes: flat([[0.8, 0.8], [0.9, 0.9], [1, 1], [1.2, 0.8], [1.2, 0.9], [1.4, 0.9], [1.6, 0.9]], 2.1), min: {w: 0.7, d: 0.7, h: 1.9}, max: {w: 2.4, d: 1.8, h: 2.4},
    params: [choice('kind', 'Abtrennung', 'Enclosure', {
        walkin: ['Walk-in', 'Walk-in'], corner: ['Eckkabine', 'Corner'], quadrant: ['Viertelkreis', 'Quadrant'], niche: ['Nische', 'Alcove'], none: ['Ohne', 'None'],
    }), choice('frame', 'Rahmen', 'Frame', {slim: ['Schmal', 'Slim'], bars: ['Sprossen', 'Grid']}), choice('tray', 'Boden', 'Floor', {tray: ['Duschwanne', 'Tray'], flush: ['Bodengleich mit Rinne', 'Level with a drain']})],
    slots: [slot('tray', 'Duschwanne', 'Tray', {material: 'ceramic'}), glass, slot('frame', 'Profile', 'Profiles', CHROME), metal],
    build({w, d, h}, p) {
        const m = new Model(), y = p.tray === 'tray' ? 0.03 : 0.004, gh = h - 0.1, quad = p.kind === 'quadrant', line = quad ? quadrant(w, d, 0.35) : rectOutline(w, d, 0.004, 1);
        const inner = line.map(([a, b]): P2 => [a * 0.92, b * 0.9]);
        if (p.tray === 'tray') {
            m.slot('tray').extrude([0, 0, 0], line, y, {holes: [inner], r: 0.004}).extrude([0, 0, 0], inner, y - 0.01);
            m.slot('tap').cylinder([0, y - 0.01, quad ? -d * 0.1 : 0], 0.055, 0.005, {seg: 28});
        } else {
            m.slot('tray').extrude([0, 0, 0], line, y);
            board(m.slot('tap'), [-w * 0.38, w * 0.38], [y, y + 0.002], [-d / 2 + 0.06, -d / 2 + 0.13], 0.0005);
        }
        showerSet(m, 'tap', [quad || p.kind === 'corner' ? -w * 0.05 : 0, y, -d / 2], h - y);
        const g = m.slot('glass', {glass: true}), f = m.slot('frame');
        // a pane along x (or, turned, along z) with its profiles
        const pane = (from: Span, z: number, o: {post?: boolean; handle?: 'left' | 'right'} = {}) => {
            board(g, from, [y + 0.006, gh], [z - 0.004, z + 0.004]);
            board(f, [from[0], from[0] + 0.014], [y, gh], [z - 0.011, z + 0.011], 0.001);
            if (o.post) board(f, [from[1] - 0.014, from[1]], [y, gh], [z - 0.011, z + 0.011], 0.001);
            if (o.handle) for (const s of [-1, 1]) {
                const hx = o.handle === 'left' ? from[0] + 0.07 : from[1] - 0.07;
                m.group({at: [hx, 1.05, z], turn: s < 0 ? 180 : 0}, () => f.handle([0, 0, 0.004], 'bar', 0.24, {vertical: true, out: 0.034, r: 0.007}));
            }
            if (p.frame === 'bars') {
                board(f, from, [gh - 0.02, gh], [z - 0.011, z + 0.011]);
                for (let i = 1; i < 4; i++) board(f, from, [y + (gh - y) * i / 4 - 0.009, y + (gh - y) * i / 4 + 0.009], [z - 0.009, z + 0.009]);
                const n = Math.max(2, Math.round((from[1] - from[0]) / 0.42));
                for (const q of split(from, n).slice(1)) board(f, [q[0] - 0.009, q[0] + 0.009], [y, gh], [z - 0.009, z + 0.009]);
            }
        };
        const zf = d / 2 - 0.014;
        if (p.kind === 'walkin') {
            // one pane on the open side, held by a bar to the back wall
            m.group({at: [w / 2 - 0.014, 0, 0], turn: -90}, () => pane([-d / 2, d / 2], 0));
            f.tube([[w / 2 - 0.014, gh - 0.02, zf], [-w / 2 + 0.01, gh - 0.02, zf]], 0.008);
        } else if (p.kind === 'niche') {
            const cut = -w / 2 + Math.max(w - 0.75, w * 0.4);
            pane([-w / 2, cut], zf);
            pane([cut + 0.004, w / 2], zf, {post: true, handle: 'left'});
        } else if (p.kind === 'corner') {
            pane([-w / 2, 0], zf);
            pane([0.004, w / 2 - 0.02], zf, {handle: 'right'});
            m.group({at: [w / 2 - 0.014, 0, 0], turn: -90}, () => pane([-d / 2, d / 2 - 0.02], 0, {post: true}));
        } else if (quad) {
            // it follows the rounded edge from wall to wall
            const o = quadrant(w - 0.028, d - 0.028, 0.35).slice(1).map(([a, b]): P2 => [a, b]);
            g.surface(o.length - 1, 1, (u, v) => {
                const q = o[Math.round((1 - u) * (o.length - 1))]!;
                return [q[0], y + 0.006 + v * (gh - y - 0.006), q[1]];
            }, {thickness: 0.006});
            for (const at of [0.012, gh - 0.02]) f.bar(o.map(q => [q[0], y + at, q[1]]), 0.02, 0.024, {crease: 50});
            for (const k of [0, 5, 13, o.length - 1]) f.cylinder([o[k]![0], y, o[k]![1]], 0.009, gh - y);
            for (const k of [8, 10]) f.tube([[o[k]![0] + 0.02, 0.95, o[k]![1] + 0.02], [o[k]![0] + 0.02, 1.15, o[k]![1] + 0.02]], 0.007);
        }
        return m.parts();
    },
    symbol({w, d}, p) {
        const quad = p.kind === 'quadrant', o = quad ? quadrant(w, d, 0.35) : rectOutline(w, d), s = new Plan().body(polyPath(o));
        if (p.tray === 'tray') s.line(linePath([-w / 2, -d / 2], [quad ? w * 0.24 : w / 2, quad ? d * 0.24 : d / 2]), ...(quad ? [] : [linePath([w / 2, -d / 2], [-w / 2, d / 2])]), ellipsePath(0, 0, 0.045));
        else s.line(rectPath(0, -d / 2 + 0.095, w * 0.76, 0.07));
        if (p.kind === 'walkin') s.line(linePath([w / 2 - 0.02, -d / 2], [w / 2 - 0.02, d / 2]));
        if (p.kind === 'corner') s.line(linePath([-w / 2, d / 2 - 0.02], [w / 2 - 0.02, d / 2 - 0.02], [w / 2 - 0.02, -d / 2]));
        if (p.kind === 'niche') s.line(linePath([-w / 2, d / 2 - 0.02], [w / 2, d / 2 - 0.02]));
        return s.line(ellipsePath(0, -d / 2 + 0.4, 0.125)).paths;
    },
};

/* ---------- on the wall ---------- */

const wall = {category: 'bath', mount: 'wall', snapBack: true} as const;
const mirrorLight = ({w, d, h}: ItemSize) => [{position: [0, h * 0.8, d / 2 + 0.08] as [number, number, number], kind: 'point' as const, power: 0.3 + Math.min(0.4, w * 0.3), color: '#fff1dc'}];
const bathMirror: ItemType = {
    ...wall, id: 'bath-mirror', name: {de: 'Badspiegel mit Licht', en: 'Illuminated mirror'}, keywords: ['bad', 'spiegel', 'licht', 'mirror', 'led'], elevation: 1.1,
    size: {w: 0.8, d: 0.035, h: 0.7}, min: {w: 0.3, d: 0.02, h: 0.3}, max: {w: 2, d: 0.08, h: 1.4}, params: [choice('shape', 'Form', 'Shape', {square: ['Eckig', 'Rectangular'], round: ['Rund', 'Round']})], slots: [mirror, led, slot('frame', 'Rahmen', 'Frame', CHROME)],
    build({w, d, h}, p) {
        const m = new Model(), o = (by: number): P2[] => (p.shape === 'round' ? ellipseOutline(w / 2 - by, h / 2 - by, 56) : rectOutline(w - 2 * by, h - 2 * by, 0.01, 3)), at: [number, number, number] = [0, h / 2, 0];
        m.slot('frame').extrude([0, h / 2, -0.003], o(0.02), d - 0.006, {axis: 'z'});
        m.slot('mirror').extrude([0, h / 2, d / 2 - 0.003], o(0), 0.006, {axis: 'z', r: 0.001});
        // a frosted band of light a little inside the edge
        m.slot('lamp', {glow: true}).extrude([at[0], at[1], d / 2 + 0.0003], o(0.03), 0.0006, {axis: 'z', holes: [o(0.045)]});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).paths, light: mirrorLight,
};
const mirrorCabinet: ItemType = {
    ...wall, id: 'mirror-cabinet', name: {de: 'Spiegelschrank', en: 'Mirror cabinet'}, keywords: ['bad', 'spiegelschrank', 'alibert', 'mirror', 'cabinet'], elevation: 1.15,
    size: {w: 0.8, d: 0.16, h: 0.7}, sizes: [0.6, 0.8, 1, 1.2].map(w => ({label: `${cm(w)} cm`, size: {w, d: 0.16, h: 0.7}})), min: {w: 0.4, d: 0.1, h: 0.4}, max: {w: 1.8, d: 0.25, h: 1},
    slots: [...slots('body'), mirror, led],
    build({w, d, h}) {
        const m = new Model(), z = d / 2 - 0.02, top = h - 0.03;
        board(m.slot('body'), [-w / 2, w / 2], [0, top], [-d / 2, z - 0.002], 0.001);
        board(m.slot('body'), [-w / 2, w / 2], [top, h], [-d / 2, d / 2], 0.002);
        board(m.slot('lamp', {glow: true}), inset([-w / 2, w / 2], 0.03), [top - 0.004, top], [d / 2 - 0.016, d / 2 - 0.004]);
        for (const q of split([-w / 2, w / 2], Math.max(1, Math.round(w / 0.4)))) front(m, q, [0, top - 0.004], z, {style: 'mirror', slot: 'body', t: 0.018});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().dash(rectPath(0, 0, w, d)).paths, light: mirrorLight,
};
const towelRadiator: ItemType = {
    ...wall, id: 'towel-radiator', name: {de: 'Handtuchheizkörper', en: 'Towel radiator'}, keywords: ['bad', 'heizung', 'heizkörper', 'handtuch', 'towel', 'radiator'], elevation: 0.35,
    size: {w: 0.6, d: 0.1, h: 1.45}, sizes: ([[0.5, 0.78], [0.5, 1.2], [0.6, 1.45], [0.6, 1.76]] as Span[]).map(([w, h]) => ({label: `${cm(w)} × ${cm(h)}`, size: {w, d: 0.1, h}})),
    min: {w: 0.3, d: 0.06, h: 0.6}, max: {w: 1, d: 0.16, h: 2}, params: [flag('towel', 'Mit Handtuch', 'With towel', true)],
    slots: [slot('radiator', 'Heizkörper', 'Radiator', {material: 'metal', params: {kind: 'white'}}), metal, slot('towel', 'Handtuch', 'Towel', {material: 'fabric', color: '#8aa0a6'})],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('radiator'), z = d / 2 - 0.028, r = 0.011;
        for (const x of [-1, 1]) s.box([x * (w / 2 - 0.016), 0, z], [0.032, h, 0.036], {r: 0.01});
        // the bars come in groups with room for towels between them
        const groups = Math.max(2, Math.round(h / 0.36)), step = 0.04;
        for (const [i, g] of split([0.03, h - 0.03], groups, 0.09).entries()) {
            const n = Math.max(2, Math.floor((g[1] - g[0]) / step));
            for (let k = 0; k < n; k++) s.tube([[-w / 2 + 0.03, g[0] + r + k * (g[1] - g[0] - 2 * r) / (n - 1), z + 0.006], [w / 2 - 0.03, g[0] + r + k * (g[1] - g[0] - 2 * r) / (n - 1), z + 0.006]], r, {caps: false});
            if (i === groups - 1 && p.towel) {
                const y = g[0] + 0.012, l = Math.min(0.5, y - 0.02);
                m.slot('towel').bar([[-w * 0.08, y - l, z + 0.026], [-w * 0.08, y, z + 0.026], [-w * 0.08, y + 0.018, z + 0.012], [-w * 0.08, y + 0.018, z - 0.006], [-w * 0.08, y - 0.02, z - 0.014], [-w * 0.08, y - l * 0.84, z - 0.014]], w * 0.62, 0.008, {crease: 60});
            }
        }
        for (const x of [-1, 1]) for (const y of [0.12, h - 0.12]) m.slot('tap').tube([[x * (w / 2 - 0.016), y, -d / 2], [x * (w / 2 - 0.016), y, z]], 0.011);
        m.slot('tap').cylinder([w / 2 - 0.016, 0.001, z], 0.014, 0.03);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, d * 0.2, w, d * 0.6, 0.01)).line(linePath([-w / 2 + 0.03, d * 0.2], [w / 2 - 0.03, d * 0.2])).paths,
};
const towelRail: ItemType = {
    ...wall, id: 'towel-rail', name: {de: 'Handtuchhalter', en: 'Towel rail'}, keywords: ['bad', 'handtuch', 'stange', 'towel'], elevation: 0.75, size: {w: 0.6, d: 0.08, h: 0.5}, min: {w: 0.25, d: 0.05, h: 0.3}, max: {w: 1, d: 0.14, h: 0.8},
    slots: [metal, slot('towel', 'Handtuch', 'Towel', {material: 'fabric', color: '#e4ded2'})],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('tap'), y = h - 0.025, z = d / 2 - 0.016;
        s.tube([[-w / 2, y, z], [w / 2, y, z]], 0.009);
        for (const x of [-1, 1]) s.tube([[x * (w / 2 - 0.03), y, z], [x * (w / 2 - 0.03), y, -d / 2]], 0.008).cylinder([x * (w / 2 - 0.03), y, -d / 2], 0.025, 0.008, {tilt: -90});
        m.slot('towel').bar([[0, 0, z + 0.013], [0, y, z + 0.013], [0, y + 0.018, z + 0.004], [0, y + 0.018, z - 0.004], [0, y, z - 0.013], [0, h * 0.2, z - 0.013]], w * 0.62, 0.006, {crease: 60});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, d * 0.25, w, d * 0.4, 0.01)).paths,
};
const paper: ItemType = {
    ...wall, id: 'toilet-accessories', name: {de: 'WC-Papier und Bürste', en: 'Toilet roll and brush'}, keywords: ['bad', 'wc', 'klopapier', 'bürste', 'toilet roll'], elevation: 0.3, size: {w: 0.36, d: 0.13, h: 0.45}, min: {w: 0.3, d: 0.1, h: 0.4}, max: {w: 0.5, d: 0.18, h: 0.6},
    slots: [metal, slot('roll', 'Papier', 'Paper', {material: 'paper', color: '#f7f6f2'}), slot('cup', 'Becher', 'Holder', {material: 'glass-frosted'})],
    build({w, d, h}) {
        const m = new Model(), s = m.slot('tap'), x = -w / 2 + 0.065, z = d / 2 - 0.056;
        m.slot('roll').lathe([x + 0.05, h - 0.075, z], [[0.02, 0], [0.055, 0], [0.055, 0.1], [0.02, 0.1], [0.02, 0]], {roll: -90, seg: 28});
        s.tube([[x - 0.06, h - 0.075, z], [x + 0.065, h - 0.075, z]], 0.006).tube([[x + 0.06, h - 0.075, z], [x + 0.06, h - 0.012, z], [x + 0.06, h - 0.012, -d / 2]], 0.006).cylinder([x + 0.06, h - 0.024, -d / 2], 0.024, 0.008, {tilt: -90});
        const bx = w / 2 - 0.05;
        m.slot('cup').cylinder([bx, 0, z], 0.045, 0.14, {seg: 24, edge: 0.004});
        s.cylinder([bx, 0.13, z], 0.047, 0.014).tube([[bx, 0.14, z], [bx, h - 0.02, z]], 0.007).sphere([bx, h - 0.03, z], 0.012, {seg: 10});
        s.tube([[bx, 0.137, z - 0.04], [bx, 0.137, -d / 2]], 0.008);
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(-w / 2 + 0.06, 0, 0.11, d, 0.01), ellipsePath(w / 2 - 0.05, d / 2 - 0.056, 0.045)).paths,
};
const bathCabinet: ItemType = {
    ...wall, id: 'bath-cabinet', name: {de: 'Badhochschrank', en: 'Tall bathroom cabinet'}, keywords: ['bad', 'hochschrank', 'schrank', 'cabinet'], elevation: 0.32, surface: 1,
    size: {w: 0.35, d: 0.33, h: 1.6}, min: {w: 0.25, d: 0.15, h: 0.4}, max: {w: 0.7, d: 0.45, h: 2}, params: [choice('front', 'Front', 'Front', {flat: FRONT_STYLES['flat']!, frame: FRONT_STYLES['frame']!, mirror: ['Spiegel', 'Mirror']}), handleParam('bar')],
    slots: [...slots('body', 'front', 'handle'), mirror],
    build({w, d, h}, p) {
        const m = new Model(), z = d / 2 - FRONT, o: FrontOpts = {style: p.front as FrontStyle, handle: p.handle as HandleKind};
        board(m.slot('body'), [-w / 2, w / 2], [0, h], [-d / 2, z - 0.001], 0.001);
        if (h > 1) {
            doors(m, [-w / 2, w / 2], [0, h * 0.42], z, {...o, style: p.front === 'mirror' ? 'flat' : o.style, grip: 'high'});
            doors(m, [-w / 2, w / 2], [h * 0.42, h], z, {...o, grip: 'low'});
        } else doors(m, [-w / 2, w / 2], [0, h], z, {...o, grip: 'low'});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2 - FRONT], [w / 2, d / 2 - FRONT])).paths,
};

export const bath: ItemType[] = [
    washbasin, vanity, toilet, bidet, urinal, bathtub, freeTub, cornerTub, shower, bathMirror, mirrorCabinet, bathCabinet, towelRadiator, towelRail, paper,
];

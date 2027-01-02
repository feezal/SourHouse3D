// The small pieces of a household in the common sizes of shops: tables that fold and nest, stools, trolleys, rails, boxes for toys.
// All of them are plain forms of our own.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, SlotSpec} from '../types.ts';
import {Model, Plan, fabric, lacquer, linePath, painted, plain, plastic, rectPath, roundPath, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import {DECO, FRONT, MIRROR, board, choice, flag, front, handleParam, inset, random, slots, split} from '../kit/cabinet.ts';
import {CLOTHES, HANGERS, WEAR, dressRail, fillOn, railSymbol} from '../kit/clothes.ts';
import type {Fill, Wear} from '../kit/clothes.ts';
import type {FrontStyle, HandleKind, Span} from '../kit/cabinet.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const cm = (v: number): number => Math.round(v * 100);
const sizes = (...list: [number, number, number][]): NonNullable<ItemType['sizes']> => list.map(([w, d, h]) => ({label: `${cm(w)} × ${cm(d)} × ${cm(h)}`, size: {w, d, h}}));
const floor = {mount: 'floor', snapBack: true} as const;
const free = {mount: 'floor', snapBack: false} as const;
const wheel = slot('wheel', 'Rollen', 'Castors', plain('rubber', '#3a3b3d'));
const SIDES = [-1, 1] as const;
const flat = ({w, d}: ItemSize) => new Plan().body(rectPath(0, 0, w, d)).paths;
/** four castors under w × d, inside its outline */
const castors = (m: Model, w: number, d: number, r: number): void => {
    for (const a of SIDES) for (const b of SIDES) m.slot('wheel').cylinder([a * (w / 2 - r) - 0.009, r, b * (d / 2 - r)], r, 0.018, {roll: 90, seg: 16});
};

/* ---------- tables ---------- */

/** One table inside the other: each is lower and narrower than the one before, and is drawn a little to the front. */
const nested = ({w, d, h}: ItemSize, p: Record<string, unknown>) => Array.from({length: p.count === '3' ? 3 : 2}, (_, i) => {
    const by = i * 0.055, out = p.out ? i * d * 0.16 : 0;
    // drawn out they stay within the size, so the inner ones are shorter
    return {w: w - by * 2, h: h - i * 0.05, from: -d / 2 + (i ? 0.03 : 0) + out, to: d / 2 - (p.out ? (p.count === '3' ? 2 - i : 1 - i) * d * 0.16 : i * 0.004)};
});
const nest: ItemType = {
    ...free, id: 'table-nest', name: {de: 'Satztische', en: 'Nest of tables'}, category: 'living', surface: 1,
    keywords: ['couchtisch', 'beistelltisch', 'satztisch', 'tischset', 'wohnzimmertisch', 'coffee table', 'nesting tables'],
    size: {w: 0.9, d: 0.5, h: 0.5}, sizes: sizes([0.9, 0.5, 0.5], [0.55, 0.4, 0.45]), min: {w: 0.4, d: 0.3, h: 0.35}, max: {w: 1.4, d: 0.9, h: 0.65},
    params: [choice('count', 'Tische', 'Tables', {2: ['Zwei', 'Two'], 3: ['Drei', 'Three']}, '2'), flag('out', 'Vorgezogen', 'Drawn out')],
    slots: [slot('top', 'Platten', 'Tops', wood()), slot('legs', 'Gestell', 'Frame', painted('#2b2c2e'))],
    build(size, p) {
        const m = new Model(), q = 0.016;
        for (const t of nested(size, p)) {
            const z = (t.from + t.to) / 2, d = t.to - t.from, s = m.slot('legs');
            m.slot('top').slab([0, t.h - 0.02, z], [t.w, 0.02, d], {corner: 0.012, r: 0.003});
            for (const a of SIDES) {
                const x: Span = a < 0 ? [-t.w / 2 + 0.006, -t.w / 2 + 0.006 + q] : [t.w / 2 - 0.006 - q, t.w / 2 - 0.006];
                for (const e of [t.from + 0.006, t.to - 0.006 - q]) board(s, x, [0, t.h - 0.02], [e, e + q], 0.0015);
                board(s, x, [t.h - 0.036, t.h - 0.02], [t.from + 0.006 + q, t.to - 0.006 - q]);
                board(s, x, [0, 0.012], [t.from + 0.006 + q, t.to - 0.006 - q]);
            }
        }
        return m.parts();
    },
    symbol: (size, p) => {
        const s = new Plan().body(rectPath(0, 0, size.w, size.d));
        for (const t of nested(size, p).slice(1)) s.line(rectPath(0, (t.from + t.to) / 2, t.w, t.to - t.from));
        return s.paths;
    },
};

const LEAF = 0.63;
const up = (leaves: unknown): number => (leaves === 'both' ? 2 : leaves === 'one' ? 1 : 0);
const gateleg: ItemType = {
    ...free, id: 'table-gateleg', name: {de: 'Klapptisch', en: 'Gateleg table'}, category: 'dining', surface: 1,
    keywords: ['esstisch', 'küchentisch', 'klapptisch', 'ausklappbar', 'platzsparend', 'kleine küche', 'drop leaf', 'folding table', 'dining'],
    size: {w: 0.89, d: 0.8, h: 0.74}, min: {w: 0.2, d: 0.6, h: 0.65}, max: {w: 2, d: 1, h: 0.8},
    sizes: ([['none', 'Zugeklappt', 'Folded', 0.26], ['one', 'Halb offen', 'One leaf up', 0.89], ['both', 'Offen', 'Both leaves up', 1.52]] as const)
        .map(([leaves, de, en, w]) => ({label: {de: `${de}, ${cm(w)} × 80`, en: `${en}, ${cm(w)} × 80`}, size: {w, d: 0.8, h: 0.74}, params: {leaves}})),
    params: [choice('leaves', 'Klappen oben', 'Leaves up', {none: ['Keine', 'None'], one: ['Eine', 'One'], both: ['Beide', 'Both']}, 'one'), flag('drawers', 'Schubladen', 'Drawers')],
    resized: (s, from, to) => ({...s, w: Math.round(Math.max(0.2, s.w + (up(to['leaves']) - up(from['leaves'])) * LEAF) * 1e4) / 1e4}),
    slots: [slot('top', 'Platte', 'Top', wood('birch')), slot('legs', 'Gestell', 'Frame', wood('birch')), slot('front', 'Schubladen', 'Drawers', lacquer())],
    build({w, d, h}, p) {
        const m = new Model(), t = 0.022, n = up(p.leaves), s = m.slot('legs'), top = m.slot('top');
        // the middle keeps about its width, the leaves take the rest
        const mid = n ? Math.min(0.26, w * 0.45) : w, leaf = n ? (w - mid) / n : Math.min(LEAF, h - 0.1), c = n === 1 ? -w / 2 + mid / 2 : 0, hang = Math.min(n ? leaf : LEAF, h - 0.1);
        const body = mid - (n === 2 ? 0 : n === 1 ? t + 0.004 : 2 * t + 0.008), at = c + (n === 1 ? (t + 0.004) / 2 : 0);
        top.slab([at, h - t, 0], [body - 0.002, t, d], {corner: 0.004, r: 0.002});
        for (const a of SIDES) {
            const raised = n === 2 || (n === 1 && a > 0), edge = at + a * body / 2;
            if (raised) top.slab([edge + a * leaf / 2, h - t, 0], [leaf, t, d], {corner: 0.006, r: 0.002});
            else board(top, a > 0 ? [edge + 0.004, edge + 0.004 + t] : [edge - 0.004 - t, edge - 0.004], [h - hang, h - 0.001], [-d / 2, d / 2], 0.002);
            if (!raised) continue;
            // the gate that carries the leaf stands out from the middle
            const x = edge + a * leaf * 0.62;
            s.box([x, 0, 0], [0.04, h - t, 0.04], {r: 0.002});
            for (const y of [0.09, h - t - 0.07]) s.box([(x + edge) / 2 - a * 0.02, y, 0], [Math.abs(x - edge) - 0.02, 0.045, 0.022], {r: 0.002});
        }
        const bw = Math.max(0.08, body - 0.03), q = 0.036;
        for (const a of SIDES) for (const b of SIDES) s.box([at + a * (bw / 2 - q / 2), 0, b * (d / 2 - 0.05)], [q, h - t, q], {r: 0.002});
        for (const b of SIDES) for (const y of [0.09, h - t - 0.07]) s.box([at, y, b * (d / 2 - 0.05)], [bw - 2 * q, 0.05, 0.022], {r: 0.001});
        for (const a of SIDES) for (const y of [0.09, h - t - 0.07]) s.box([at + a * (bw / 2 - q / 2), y, 0], [0.022, 0.05, d - 0.1 - q], {r: 0.001});
        if (p.drawers) {
            const x: Span = [at - bw / 2 + q + 0.002, at + bw / 2 - q - 0.002], y: Span = [0.17, h - t - 0.09];
            board(m.slot('legs'), x, y, [-d / 2 + 0.07, d / 2 - 0.07]);
            for (const r of split(y, 3)) {
                board(m.slot('front'), inset(x, 0.002), inset(r, 0.003), [d / 2 - 0.07, d / 2 - 0.052], 0.001);
                m.slot('front').sphere([(x[0] + x[1]) / 2, (r[0] + r[1]) / 2, d / 2 - 0.046], 0.012, {seg: 12});
            }
        }
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const n = up(p.leaves), mid = Math.min(0.26, w * 0.45), s = new Plan().body(rectPath(0, 0, w, d));
        const at = n === 2 ? [-mid / 2, mid / 2] : n === 1 ? [-w / 2 + mid] : [-w / 2 + 0.026, w / 2 - 0.026];
        return s.line(...at.map(x => linePath([x, -d / 2], [x, d / 2]))).paths;
    },
};

/* ---------- mirror, screen, cube ---------- */

const standingMirror: ItemType = {
    ...floor, id: 'mirror-standing', name: {de: 'Standspiegel', en: 'Standing mirror'}, category: 'sleeping',
    keywords: ['spiegel', 'ankleidespiegel', 'ganzkörperspiegel', 'garderobe', 'schlafzimmer', 'full length mirror', 'floor mirror'],
    size: {w: 0.4, d: 0.45, h: 1.67}, sizes: sizes([0.4, 0.45, 1.67], [0.6, 0.5, 1.8]), min: {w: 0.3, d: 0.3, h: 1.2}, max: {w: 1, d: 0.7, h: 2.1},
    params: [flag('rail', 'Kleiderstange hinten', 'Clothes rail behind', true)], slots: [slot('mirror', 'Spiegel', 'Mirror', MIRROR), slot('frame', 'Rahmen', 'Frame', wood())],
    build({w, d, h}, p) {
        // the glass leans back in the front pair of legs, the back pair holds it
        const m = new Model(), f = m.slot('frame'), q = 0.026, lean = d * 0.4, front = d / 2 - q / 2, apex = front - lean, top = h - q / 2;
        for (const a of SIDES) {
            const x = a * (w / 2 - q / 2);
            f.bar([[x, 0, front], [x, h, apex]], q, q, {r: 0.003});
            f.bar([[x - a * q, 0, -d / 2 + q / 2], [x - a * q, h * 0.93, apex - q - 0.004]], q * 0.8, q, {r: 0.003});
        }
        const z = (y: number) => front - lean * y / h, low = 0.14;
        for (const y of [low, top]) f.bar([[-w / 2 + q, y, z(y)], [w / 2 - q, y, z(y)]], q * 0.9, q, {r: 0.002});
        f.bar([[-w / 2 + 2 * q, 0.2, -d / 2 + q / 2 + 0.02], [w / 2 - 2 * q, 0.2, -d / 2 + q / 2 + 0.02]], 0.018, 0.018);
        if (p.rail) f.tube([[-w / 2 + q, h * 0.86, z(h * 0.86) - 0.05], [w / 2 - q, h * 0.86, z(h * 0.86) - 0.05]], 0.009, {sides: 10});
        const tilt = Math.atan2(lean, h) * 180 / Math.PI, len = Math.hypot(top - low, z(top) - z(low)) - q;
        m.group({at: [0, low + q / 2, z(low + q / 2)], tilt}, () => {
            m.slot('mirror').box([0, 0, 0.002], [w - 2 * q, len, 0.006], {r: 0});
            f.box([0, 0, -0.004], [w - 2 * q, len, 0.005], {r: 0});
        });
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).line(linePath([-w / 2, d / 2 - 0.03], [w / 2, d / 2 - 0.03])).paths,
};

/** Panels in a zigzag, as wide together as the size says. */
const zigzag = ({w, d}: ItemSize, n: number): P2[] => Array.from({length: n + 1}, (_, i): P2 => [-w / 2 + 0.012 + (w - 0.024) * i / n, (i % 2 ? -1 : 1) * (d / 2 - 0.014)]);
const panels = (w: number): number => Math.max(2, Math.round(w / 0.5));
const screen: ItemType = {
    ...free, id: 'room-divider', name: {de: 'Paravent', en: 'Folding screen'}, category: 'living',
    keywords: ['raumteiler', 'raumtrenner', 'sichtschutz', 'trennwand', 'umkleide', 'spanische wand', 'room divider', 'privacy screen'],
    size: {w: 2, d: 0.3, h: 1.85}, sizes: sizes([1.2, 0.3, 1.7], [1.6, 0.3, 1.7], [2, 0.3, 1.85]), min: {w: 0.7, d: 0.1, h: 1}, max: {w: 3.2, d: 0.6, h: 2.2},
    slots: [slot('frame', 'Rahmen', 'Frame', wood('pine')), slot('fabric', 'Bespannung', 'Covering', fabric('#ece7db'))],
    build(size) {
        const m = new Model(), f = m.slot('frame'), {h} = size, line = zigzag(size, panels(size.w)), t = 0.022;
        for (let i = 1; i < line.length; i++) {
            const [a, b] = [line[i - 1]!, line[i]!], len = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = -Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
            m.group({at: [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2], turn}, () => {
                const x: Span = [-len / 2 + 0.003, len / 2 - 0.003], z: Span = [-t / 2, t / 2];
                for (const e of [[x[0], x[0] + 0.028], [x[1] - 0.028, x[1]]] as Span[]) board(f, e, [0, h], z, 0.002);
                for (const y of [0.09, h * 0.5, h - 0.034]) board(f, inset(x, 0.028), [y, y + 0.03], [-t / 2 + 0.002, t / 2 - 0.002], 0.001);
                board(m.slot('fabric'), inset(x, 0.026), [0.1, h - 0.03], [-0.004, 0.004]);
            });
        }
        return m.parts();
    },
    symbol: size => {
        const line = zigzag(size, panels(size.w)), s = new Plan().body(rectPath(0, 0, size.w, size.d));
        return s.line(...line.slice(1).map((b, i) => linePath(line[i]!, b))).paths;
    },
};

const cube: ItemType = {
    id: 'wall-cube', name: {de: 'Wandwürfel', en: 'Wall cube'}, category: 'living', mount: 'wall', snapBack: true, elevation: 1.3, surface: 1,
    keywords: ['hängeschrank', 'wandregal', 'wandschrank', 'würfel', 'kasten', 'wall cabinet', 'box shelf'],
    size: {w: 0.35, d: 0.25, h: 0.35}, sizes: sizes([0.35, 0.25, 0.35], [0.35, 0.35, 0.35], [0.7, 0.25, 0.35], [0.35, 0.25, 0.7]), min: {w: 0.2, d: 0.15, h: 0.2}, max: {w: 1.2, d: 0.45, h: 1.2},
    params: [choice('door', 'Tür', 'Door', {none: ['Offen', 'Open'], flat: ['Glatt', 'Flat'], frame: ['Rahmen', 'Framed'], glass: ['Glas', 'Glass']}), handleParam('none')],
    slots: [...slots('body', 'front', 'handle', 'glass'), ...slots(...DECO)],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('body'), t = 0.016, shut = p.door !== 'none', face = shut ? d / 2 - FRONT : d / 2, x: Span = [-w / 2, w / 2], z: Span = [-d / 2, face];
        for (const q of [[x[0], x[0] + t], [x[1] - t, x[1]]] as Span[]) board(s, q, [0, h], z, 0.001);
        for (const q of [[0, t], [h - t, h]] as Span[]) board(s, inset(x, t), q, z, 0.001);
        board(s, inset(x, t), [t, h - t], [-d / 2, -d / 2 + 0.006]);
        const rows = split([t, h - t], Math.max(1, Math.round(h / 0.4)));
        rows.slice(1).forEach(r => board(s, inset(x, t), [r[0] - t / 2, r[0] + t / 2], [-d / 2 + 0.006, face - 0.004]));
        if (!shut || p.door === 'glass') rows.forEach((r, i) => {
            const y = r[0] + (i ? t / 2 : 0), k = Math.min(0.05, w * 0.14, (r[1] - y) * 0.3);
            m.slot('deco1').lathe([-w * 0.16, y, 0], [[k * 0.7, 0], [k, k * 1.2], [k * 0.5, k * 2.2], [k * 0.45, k * 2.6], [0, k * 2.6]], {seg: 20, crease: 50});
            m.slot('deco3').lathe([w * 0.17, y, 0.02], [[k * 0.5, 0], [k * 1.1, k * 0.8], [k, k * 0.85], [0, k * 0.2]], {seg: 20, crease: 50});
        });
        if (shut) split(x, w > 0.6 ? 2 : 1).forEach((q, i) => front(m, q, [0, h], face, {style: p.door as FrontStyle, handle: p.handle as HandleKind, pull: i ? 'left' : 'right', grip: 'low'}));
        return m.parts();
    },
    symbol: flat,
};

/* ---------- children ---------- */

const kidsTable: ItemType = {
    ...free, id: 'table-kids', name: {de: 'Kindertisch', en: 'Children’s table'}, category: 'kids', surface: 1, keywords: ['spieltisch', 'maltisch', 'kinderzimmer', 'tisch', 'play table'],
    size: {w: 0.76, d: 0.5, h: 0.5}, sizes: sizes([0.76, 0.5, 0.5], [0.6, 0.6, 0.48]), min: {w: 0.45, d: 0.4, h: 0.38}, max: {w: 1.2, d: 0.9, h: 0.62},
    slots: [slot('top', 'Platte', 'Top', lacquer()), slot('legs', 'Beine', 'Legs', wood('beech'))],
    build({w, d, h}) {
        const m = new Model(), t = 0.02, s = m.slot('legs');
        m.slot('top').slab([0, h - t, 0], [w, t, d], {corner: 0.05, r: 0.006});
        for (const a of SIDES) for (const b of SIDES) s.leg([a * (w / 2 - 0.06), h - t, b * (d / 2 - 0.06)], [a * (w / 2 - 0.035), 0, b * (d / 2 - 0.035)], 0.021, 0.015);
        for (const b of SIDES) s.box([0, h - t - 0.045, b * (d / 2 - 0.062)], [w - 0.12, 0.045, 0.018], {r: 0.002});
        for (const a of SIDES) s.box([a * (w / 2 - 0.062), h - t - 0.045, 0], [0.018, 0.045, d - 0.12], {r: 0.002});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.05)).paths,
};
const kidsChair: ItemType = {
    ...free, id: 'chair-kids', name: {de: 'Kinderstuhl', en: 'Children’s chair'}, category: 'kids', surface: 0.52, keywords: ['stuhl', 'kinderzimmer', 'kleinkind', 'maltisch', 'kids chair'],
    size: {w: 0.29, d: 0.3, h: 0.55}, sizes: sizes([0.29, 0.3, 0.55], [0.32, 0.33, 0.6]), min: {w: 0.25, d: 0.25, h: 0.45}, max: {w: 0.42, d: 0.42, h: 0.75},
    slots: [slot('seat', 'Sitz und Lehne', 'Seat and back', lacquer()), slot('legs', 'Beine', 'Legs', wood('beech'))],
    build({w, d, h}) {
        const m = new Model(), y = h * 0.52, s = m.slot('legs');
        m.slot('seat').slab([0, y - 0.018, 0.006], [w - 0.012, 0.018, d - 0.04], {corner: 0.05, r: 0.006});
        for (const a of SIDES) {
            s.leg([a * (w / 2 - 0.04), y - 0.018, d / 2 - 0.045], [a * (w / 2 - 0.0135), 0, d / 2 - 0.0135], 0.017, 0.0135);
            s.leg([a * (w / 2 - 0.04), y - 0.018, -d / 2 + 0.055], [a * (w / 2 - 0.0135), 0, -d / 2 + 0.0135], 0.017, 0.0135);
            s.leg([a * (w / 2 - 0.05), h - 0.03, -d / 2 + 0.015], [a * (w / 2 - 0.05), y - 0.004, -d / 2 + 0.05], 0.01, 0.012);
            s.box([a * (w / 2 - 0.044), y - 0.05, 0.005], [0.016, 0.032, d - 0.12], {r: 0.002});
        }
        // the back is one bent board
        const b = 9, bend = 0.018, low = h - 0.11;
        m.slot('seat').wrap(Array.from({length: b + 1}, (_, i): P2 => {
            const u = i / b * 2 - 1;
            return [u * (w / 2 - 0.004), -d / 2 + 0.008 + bend * u * u];
        }), {low: () => low, top: () => h, wall: 0.012});
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.05)).line(linePath([-w / 2 + 0.03, -d / 2 + 0.03], [w / 2 - 0.03, -d / 2 + 0.03])).paths,
};

const toyCells = ({w, h}: ItemSize) => {
    const cols = Math.max(1, Math.round(w / 0.48)), rows = Math.max(1, Math.round((h - 0.03) / 0.24));
    return {cols, rows};
};
const toys: ItemType = {
    ...floor, id: 'toy-storage', name: {de: 'Spielzeugregal mit Boxen', en: 'Toy storage with boxes'}, category: 'kids', surface: 1,
    keywords: ['spielzeug', 'aufbewahrung', 'boxen', 'kisten', 'kinderzimmer', 'ordnung', 'regal', 'schubladen', 'bausteine', 'toy storage', 'bins'],
    size: {w: 0.99, d: 0.44, h: 0.56}, sizes: sizes([0.99, 0.44, 0.56], [0.93, 0.44, 0.52], [0.46, 0.3, 1.45], [0.99, 0.44, 0.94]), min: {w: 0.35, d: 0.25, h: 0.28}, max: {w: 2, d: 0.55, h: 1.6},
    params: [choice('mix', 'Boxen', 'Boxes', {low: ['Flache und hohe', 'Low and high ones'], high: ['Nur hohe', 'High ones only']}), flag('filled', 'Gefüllt', 'Filled', true)],
    slots: [slot('body', 'Gestell', 'Frame', wood('birch')), slot('box', 'Boxen', 'Boxes', plastic('#eceae4')), slot('accent', 'Boxen, jede dritte', 'Boxes, every third', plastic('#8fa9a4')), ...slots(...DECO)],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), b = m.slot('body'), t = 0.018, {cols, rows} = toyCells(size), rnd = random(9), many = cols * rows > 8;
        const cells = split([-w / 2 + t / 2, w / 2 - t / 2], cols);
        for (const x of [-w / 2, ...cells.slice(1).map(c => c[0] - t / 2), w / 2 - t]) board(b, [x, x + t], [0, h - t], [-d / 2, d / 2 - 0.004], 0.0015);
        board(b, [-w / 2, w / 2], [h - t, h], [-d / 2, d / 2], 0.002);
        for (const c of cells) board(b, inset(c, t / 2), [0.03, 0.03 + t], [-d / 2, d / 2 - 0.02]);
        for (const c of cells) board(b, inset(c, t / 2), [0.03 + t, h - t], [-d / 2, -d / 2 + 0.005]);
        let k = 0;
        cells.forEach((c, i) => {
            const x = inset(c, t / 2 + 0.007), levels = split([0.05, h - t - 0.012], rows).reverse();
            levels.forEach((y, r) => {
                const parts: Span[] = p.mix === 'low' && r === i % 2 && y[1] - y[0] > 0.17 ? split(y, 2) : [y];
                for (const q of parts) {
                    const s = m.slot(k++ % 3 === 1 ? 'accent' : 'box'), low = q[0] + 0.004, high = q[1] - 0.026, z: Span = [-d / 2 + 0.02, d / 2 - 0.012], e = 0.006;
                    // a tub that narrows downwards, hanging by its rim
                    const cx = (x[0] + x[1]) / 2, half = (x[1] - x[0]) / 2;
                    board(s, x, [high, high + 0.01], [z[1] - 0.016, z[1]], many ? 0 : 0.001);
                    for (const a of SIDES) board(s, a < 0 ? [x[0], x[0] + 0.014] : [x[1] - 0.014, x[1]], [high, high + 0.01], [z[0], z[1] - 0.016]);
                    board(s, [cx - half + 0.014, cx + half - 0.014], [low, high], [z[1] - 0.014 - e, z[1] - 0.014], many ? 0 : 0.001);
                    for (const a of SIDES) board(s, a < 0 ? [cx - half + 0.014, cx - half + 0.014 + e] : [cx + half - 0.014 - e, cx + half - 0.014], [low, high], [z[0], z[1] - 0.014 - e]);
                    board(s, [cx - half + 0.014 + e, cx + half - 0.014 - e], [low, low + e], [z[0], z[1] - 0.014 - e]);
                    if (!p.filled) continue;
                    for (const u of split([cx - half + 0.03, cx + half - 0.03], 4)) {
                        const size = Math.min(u[1] - u[0], 0.08) * (0.7 + rnd() * 0.3);
                        m.slot(DECO[Math.floor(rnd() * 3)]!).box([(u[0] + u[1]) / 2, high - size * 0.75, z[1] - 0.08 - rnd() * 0.05], [size, size, size], {r: 0, turn: rnd() * 80});
                    }
                }
            });
        });
        return m.parts();
    },
    symbol: size => {
        const s = new Plan().body(rectPath(0, 0, size.w, size.d));
        for (const c of split([-size.w / 2, size.w / 2], toyCells(size).cols).slice(1)) s.line(linePath([c[0], -size.d / 2], [c[0], size.d / 2]));
        return s.paths;
    },
};

/* ---------- to step on, to roll, to hang ---------- */

const step: ItemType = {
    ...free, id: 'step-stool', name: {de: 'Tritthocker', en: 'Step stool'}, category: 'kitchen', surface: 1, keywords: ['tritt', 'trittleiter', 'stufen', 'hocker', 'küche', 'bad', 'kinder', 'steps'],
    size: {w: 0.43, d: 0.39, h: 0.5}, sizes: sizes([0.43, 0.39, 0.5], [0.4, 0.3, 0.25]), min: {w: 0.3, d: 0.24, h: 0.2}, max: {w: 0.6, d: 0.6, h: 0.75},
    slots: [slot('top', 'Stufen', 'Steps', wood('beech')), slot('legs', 'Gestell', 'Frame', wood('beech'))],
    build({w, d, h}) {
        const m = new Model(), n = h > 0.34 ? 2 : 1, t = 0.022, s = m.slot('legs'), top = m.slot('top'), deep = n === 1 ? d : d * 0.62;
        top.slab([0, h - t, -d / 2 + deep / 2], [w, t, deep], {corner: 0.02, r: 0.004});
        const x = w / 2 - 0.035, back = -d / 2 + 0.02, fore = -d / 2 + deep - 0.03;
        for (const a of SIDES) {
            s.leg([a * x, h - t, back + 0.02], [a * (w / 2 - 0.016), 0, back], 0.017, 0.016, {square: true});
            s.leg([a * x, h - t, fore], [a * (w / 2 - 0.016), 0, d / 2 - 0.016], 0.017, 0.016, {square: true});
            for (const y of n === 2 ? [h * 0.2] : []) s.box([a * (x + 0.01), y, 0], [0.018, 0.03, d - 0.09], {r: 0.002});
        }
        for (const z of [back + 0.016, fore - 0.004]) s.box([0, h - t - 0.045, z], [2 * x - 0.02, 0.04, 0.018], {r: 0.002});
        if (n === 2) {
            const y = h * 0.48;
            top.slab([0, y - t, d / 2 - d * 0.26], [w - 0.09, t, d * 0.5], {corner: 0.015, r: 0.004});
            for (const a of SIDES) s.box([a * (x - 0.012), y - t - 0.035, 0], [0.02, 0.035, d - 0.13], {r: 0.002});
        }
        return m.parts();
    },
    symbol: ({w, d, h}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).line(...(h > 0.34 ? [linePath([-w / 2, -d / 2 + d * 0.62], [w / 2, -d / 2 + d * 0.62])] : [])).paths,
};

const trolley: ItemType = {
    ...free, id: 'trolley', name: {de: 'Rollwagen', en: 'Trolley'}, category: 'kitchen', surface: 1,
    keywords: ['servierwagen', 'küchenwagen', 'beistellwagen', 'badwagen', 'wagen', 'rollen', 'ablage', 'trolley', 'cart', 'utility'],
    size: {w: 0.45, d: 0.35, h: 0.77}, sizes: sizes([0.45, 0.35, 0.77], [0.6, 0.4, 0.85]), min: {w: 0.3, d: 0.25, h: 0.5}, max: {w: 1.1, d: 0.6, h: 1},
    params: [choice('top', 'Oben', 'Top', {tray: ['Schale', 'Tray'], board: ['Holzplatte', 'Wooden board']}), flag('filled', 'Gefüllt', 'Filled', true)],
    slots: [slot('metal', 'Gestell', 'Frame', painted('#dfe3e0')), slot('top', 'Holzplatte', 'Wooden board', wood('beech')), wheel, ...slots(...DECO)],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), r = 0.028, q = 0.018, x: Span = [-w / 2, w / 2], z: Span = [-d / 2, d / 2], rnd = random(4);
        castors(m, w, d, r);
        const flatTop = p.top === 'board', levels = [2 * r + 0.03, (2 * r + 0.03 + h - 0.09) / 2, h - 0.09];
        for (const a of SIDES) for (const b of SIDES) s.box([a * (w / 2 - q / 2), 2 * r - 0.006, b * (d / 2 - q / 2)], [q, h - 2 * r + 0.006 - (flatTop ? 0.022 : 0), q], {r: 0.003});
        levels.forEach((y, i) => {
            if (i === 2 && flatTop) {
                m.slot('top').slab([0, h - 0.022, 0], [w, 0.022, d], {corner: 0.02, r: 0.004});
                return;
            }
            const ix = inset(x, 0.004), iz = inset(z, 0.004), rim = 0.07;
            board(s, ix, [y, y + 0.004], iz);
            for (const e of [[ix[0], ix[0] + 0.003], [ix[1] - 0.003, ix[1]]] as Span[]) board(s, e, [y + 0.004, y + rim], iz);
            for (const e of [[iz[0], iz[0] + 0.003], [iz[1] - 0.003, iz[1]]] as Span[]) board(s, inset(ix, 0.003), [y + 0.004, y + rim], e);
            if (!p.filled) return;
            for (const u of split(inset(x, 0.045), Math.max(2, Math.round(w / 0.13)), 0.015)) {
                const k = (u[1] - u[0]) / 2 * 0.85, tall = i === 2 ? 0.08 : 0.1 + rnd() * 0.1, c = m.slot(DECO[Math.floor(rnd() * 3)]!), at: V3 = [(u[0] + u[1]) / 2, y + 0.004, (rnd() - 0.5) * d * 0.25];
                if (rnd() < 0.5) c.lathe(at, [[k * 0.9, 0], [k * 0.9, tall * 0.7], [k * 0.35, tall * 0.85], [k * 0.35, tall], [0, tall]], {seg: 16, crease: 50});
                else c.box(at, [k * 1.8, tall * 0.8, Math.min(0.12, d * 0.4)], {r: 0.004});
            }
        });
        return m.parts();
    },
    symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d, 0.02)).line(rectPath(0, 0, w - 0.04, d - 0.04, 0.015)).paths,
};

const hanging: ItemType = {
    ...floor, id: 'clothes-rack', name: {de: 'Kleiderständer', en: 'Clothes rack'}, category: 'sleeping',
    keywords: ['kleiderstange', 'garderobenständer', 'rollgarderobe', 'garderobe', 'ankleide', 'flur', 'schlafzimmer', 'clothes rail', 'garment rack'],
    size: {w: 1.11, d: 0.51, h: 1.6}, sizes: sizes([0.99, 0.46, 1.52], [1.11, 0.51, 1.26], [1.11, 0.51, 1.6], [1.11, 0.51, 1.75]), min: {w: 0.6, d: 0.35, h: 1.1}, max: {w: 2, d: 0.7, h: 2.1},
    params: [flag('filled', 'Mit Kleidung', 'With clothes', true), flag('shelf', 'Ablage unten', 'Shelf below', true), fillOn('full'), WEAR], silent: p => (p.filled ? [] : ['fill', 'wear']),
    slots: [slot('metal', 'Gestell', 'Frame', painted('#2b2c2e')), slot('top', 'Ablage', 'Shelf', wood()), wheel, HANGERS, ...CLOTHES],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), r = 0.012, k = 0.025, y = 2 * k + r, x = w / 2 - r;
        castors(m, w + 2 * (k - r), d, k);
        for (const a of SIDES) {
            s.tube([[a * x, y, -d / 2 + r], [a * x, y, d / 2 - r]], r, {sides: 12});
            for (const b of SIDES) s.cylinder([a * x, 2 * k - 0.012, b * (d / 2 - k)], 0.006, 0.02);
        }
        s.tube(roundPath([[-x, y, 0], [-x, h - r, 0], [x, h - r, 0], [x, y, 0]], 0.06, 5), r, {sides: 12});
        s.tube([[-x, y, 0], [x, y, 0]], r * 0.8, {sides: 10});
        if (p.shelf) m.slot('top').slats([0, y + r, 0], [2 * x - 0.03, 0.014, d - 0.06], 5, 'z', {gap: 0.02});
        if (p.filled) dressRail(m, {hanger: 'hanger', wire: 'metal'}, [-x + 0.06, x - 0.06], h - r, 0, {...racked(p), width: Math.min(0.46, d - 0.03), drop: h - r - y - (p.shelf ? 0.05 : 0.02), r});
        return m.parts();
    },
    symbol: ({w, d}, p) => [
        ...new Plan().body(rectPath(0, 0, w, d, 0.02)).line(linePath([-w / 2 + 0.03, 0], [w / 2 - 0.03, 0])).paths,
        ...(p.filled ? railSymbol([-w / 2 + 0.072, w / 2 - 0.072], 0, {...racked(p), width: Math.min(0.46, d - 0.03)}) : []),
    ],
};
const racked = (p: Record<string, unknown>) => ({fill: p.fill as Fill, wear: p.wear as Wear, seed: 6});

const wineCells = ({w, h}: ItemSize) => ({cols: Math.max(1, Math.round((w - 0.02) / 0.105)), rows: Math.max(1, Math.round((h - 0.02) / 0.105))});
const wine: ItemType = {
    ...floor, id: 'wine-rack', name: {de: 'Weinregal', en: 'Wine rack'}, category: 'kitchen', surface: 1, keywords: ['flaschenregal', 'weinflaschen', 'flaschen', 'keller', 'vorrat', 'bottle rack'],
    size: {w: 0.44, d: 0.24, h: 0.86}, sizes: sizes([0.44, 0.24, 0.44], [0.44, 0.24, 0.86], [0.86, 0.24, 0.86]), min: {w: 0.22, d: 0.2, h: 0.22}, max: {w: 1.1, d: 0.35, h: 1.2},
    params: [flag('filled', 'Mit Flaschen', 'With bottles', true)],
    slots: [slot('body', 'Gestell', 'Frame', wood('pine')), slot('bottle', 'Flaschen', 'Bottles', {material: 'plastic', color: '#24372b'}), slot('cap', 'Kapseln', 'Caps', {material: 'plastic', color: '#7a2f35'})],
    build(size, p) {
        const {w, d, h} = size, m = new Model(), b = m.slot('body'), q = 0.018, {cols, rows} = wineCells(size), rnd = random(2);
        const xs = Array.from({length: cols + 1}, (_, i) => -w / 2 + (w - q) * i / cols), ys = Array.from({length: rows + 1}, (_, i) => (h - q) * i / rows);
        for (const z of [[-d / 2 + 0.02, -d / 2 + 0.038], [d / 2 - 0.038, d / 2 - 0.02]] as Span[]) for (const x of xs) board(b, [x, x + q], [0, h], z);
        for (const y of ys) for (const z of [[-d / 2, -d / 2 + 0.02], [d / 2 - 0.02, d / 2]] as Span[]) board(b, [-w / 2, w / 2], [y, y + q], z);
        const room = Math.min(xs[1]! - xs[0]!, ys[1]! - ys[0]!) - q, r = Math.min(0.038, room / 2 - 0.004), seg = cols * rows > 70 ? 6 : cols * rows > 40 ? 7 : 10, len = Math.min(0.29, d);
        if (p.filled) for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
            if (rnd() < 0.22) continue;
            // neck to the front, inside the depth
            const at: V3 = [(xs[i]! + xs[i + 1]! + q) / 2, ys[k]! + q + r, -d / 2 + 0.002];
            m.slot('bottle').lathe(at, [[r, 0], [r, len * 0.62], [0.014, len * 0.76], [0.013, len * 0.84]], {tilt: -90, seg, crease: 50});
            m.slot('cap').lathe([at[0], at[1], at[2] + len * 0.84], [[0.0145, 0], [0.0145, len * 0.14], [0, len * 0.14]], {tilt: -90, seg, crease: 30});
        }
        return m.parts();
    },
    symbol: size => {
        const s = new Plan().body(rectPath(0, 0, size.w, size.d)), {cols} = wineCells(size);
        for (const c of split([-size.w / 2, size.w / 2], cols).slice(1)) s.line(linePath([c[0], -size.d / 2], [c[0], size.d / 2]));
        return s.paths;
    },
};
export const household: ItemType[] = [nest, gateleg, standingMirror, screen, cube, kidsTable, kidsChair, toys, step, trolley, hanging, wine].map(x => ({...x, flatpack: true}));

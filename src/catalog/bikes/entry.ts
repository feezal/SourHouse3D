// The catalogue's entry of a two-wheeler: what can be chosen, its size as it stands, its plan symbol. All of it follows from
// the tables (layout.ts) and is there at once; only the shape is fetched, and until then a plain stand-in is shown.
import type {Finish} from '../../model/types.ts';
import {Model, Plan, ellipsePath, lacquer, leather, linePath, metal, painted, plain, plastic, polyPath, fabric, rectPath, wood} from '../kit/index.ts';
import type {ItemPart, ItemSize, ItemType, ParamSpec, Params, PlanPath, SlotSpec, Text} from '../types.ts';
import {CARGO, FRAME_ID, KINDS, PLACES, POSE, THINGS, bikeLayout, isBike, placed, scooterLayout, thingSize} from './layout.ts';
import type {BikeLayout, Kind, Option, P2, Pose, ScooterKind, ScooterLayout, Stance, Thing, V3} from './layout.ts';

const t = (de: string, en: string): Text => ({de, en});
const POSES: Record<Pose, Text> = {
    stand: t('Auf dem Ständer', 'On its stand'), side: t('Auf dem Seitenständer', 'On its side stand'), lean: t('An eine Wand gelehnt', 'Leaning on a wall'), upright: t('Aufrecht', 'Upright'),
};
const OPTIONS: Record<Option, Text> = {basket: t('Korb', 'Basket'), childSeat: t('Kindersitz', 'Child seat'), lock: t('Schloss', 'Lock')};
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const DARK = '#1f2022';

function params(k: Kind): ParamSpec[] {
    const out: ParamSpec[] = [];
    if (isBike(k) && k.sizes.length > 1) out.push({id: FRAME_ID, label: k.sizeLabel, type: 'select', default: k.size, options: k.sizes.map(g => ({value: g.id, label: g.label}))});
    if (k.poses.length > 1) out.push({id: POSE, label: t('Abgestellt', 'Parked'), type: 'select', default: k.poses[0]!, options: k.poses.map(p => ({value: p, label: !isBike(k) && p === 'stand' ? t('Auf dem Hauptständer', 'On its centre stand') : POSES[p]}))});
    if (isBike(k)) for (const o of k.options) out.push({id: o, label: OPTIONS[o], type: 'boolean', default: false});
    return out;
}

function slots(k: Kind): SlotSpec[] {
    if (!isBike(k)) {
        const classic = k.look === 'classic';
        return [
            slot('paint', 'Lack', 'Paint', {material: 'car-paint', color: k.paint, params: {kind: classic ? 'solid' : 'metallic'}}),
            slot('trim', classic ? 'Zierteile' : 'Verkleidung unten', classic ? 'Trim' : 'Lower fairing', classic ? metal('chrome') : plastic('#26282b', 'matt')),
            slot('seat', 'Sitzbank', 'Seat', leather(classic ? '#6b4a34' : '#1d1e20')),
            slot('floor', classic ? 'Trittbrett' : 'Trittbrett und Griffe', classic ? 'Floor mat' : 'Floor and grips', plain('rubber', '#232426')),
            slot('rims', 'Felgen', 'Rims', classic ? lacquer('#e8e4d8', 'high') : lacquer('#26282b', 'satin')),
            slot('rubber', 'Reifen', 'Tyres', plain('rubber', '#232425')),
            slot('steel', 'Metall', 'Metal', metal(classic ? 'chrome' : 'aluminium')),
            ...(classic ? [] : [slot('screen', 'Windschild', 'Windscreen', {material: 'glass', color: '#2a3034', params: {opacity: 0.45}})]),
        ];
    }
    const black = k.bright === 'black';
    return [
        slot('paint', 'Rahmen', 'Frame', lacquer(k.paint, 'high')),
        ...(k.guards || k.chainguard ? [slot('guards', 'Schutzbleche', 'Mudguards', k.painted ? lacquer(k.paint, 'high') : k.bright === 'chrome' ? metal('chrome') : plastic(DARK, 'satin'))] : []),
        slot('parts', 'Anbauteile', 'Components', black ? lacquer(DARK, 'satin') : metal(k.bright)),
        slot('rims', 'Felgen', 'Rims', black ? lacquer('#232426', 'satin') : metal(k.bright === 'chrome' ? 'steel' : k.bright)),
        slot('steel', 'Metall', 'Metal', metal('steel')),
        slot('rubber', 'Reifen', 'Tyres', plain('rubber', '#232425')),
        slot('saddle', 'Sattel und Griffe', 'Saddle and grips', leather(k.leather ?? '#1c1d1f')),
        ...(k.motor ? [slot('battery', 'Akku und Motor', 'Battery and motor', plastic('#1b1c1e', 'satin'))] : []),
        ...(k.frame === 'cargo' ? [slot('box', 'Transportkiste', 'Box', wood('birch'))] : []),
        ...(k.options.includes('basket') ? [slot('basket', 'Korb', 'Basket', k.leather ? plain('wicker') : metal('black'))] : []),
        ...(k.options.includes('childSeat') ? [slot('seat', 'Kindersitz', 'Child seat', plastic('#42464b', 'satin')), slot('pad', 'Sitzpolster', 'Seat pad', fabric('#b4472f'))] : []),
    ];
}

export const layoutOf = (k: Kind, p: Params): BikeLayout | ScooterLayout => (isBike(k) ? bikeLayout(k, p) : scooterLayout(k, p));

/** Everything made inside is where the two-wheeler stands: `make` works upright, from the rear axle's foot. */
export function standing(m: Model, s: Stance, make: () => void): void {
    m.group({at: [s.shift[0], s.about, s.shift[1]], roll: s.lean}, () => m.group({at: [0, -s.about, 0]}, make));
}

/** Wheels and a bar of its size: what is shown for the moment until the shape is there. */
function standIn(k: Kind, p: Params): ItemPart[] {
    const m = new Model(), l = layoutOf(k, p), top = isBike(k) ? l.size.h : (l as ScooterLayout).bar[1];
    standing(m, l, () => {
        for (const [z, y] of [l.rear, l.front]) m.slot('rubber').cylinder([-0.02, y, z], y, 0.04, {roll: 90, seg: 24});
        m.slot('paint').box([0, l.rear[1], (l.rear[0] + l.front[0]) / 2], [0.05, top * 0.45, l.front[0] * 0.8], {r: 0.02});
        m.slot('paint').box([0, top - 0.06, l.front[0] - 0.3], [isBike(k) ? (l as BikeLayout).geo.bar : (l as ScooterLayout).kind.bar, 0.04, 0.04], {r: 0.015});
    });
    return m.parts();
}

/** A line of the plan as a strip this wide. */
function strip(line: P2[], w: number): string {
    const side = (k: number): P2[] => line.map((p, i): P2 => {
        const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [p[0] - ((b[1] - a[1]) / l) * w * k, p[1] + ((b[0] - a[0]) / l) * w * k];
    });
    return polyPath([...side(0.5), ...side(-0.5).reverse()]);
}

function bikeSymbol(l: BikeLayout, at: (p: V3) => P2): PlanPath[] {
    const p = new Plan(), g = l.geo, k = l.kind, sin = Math.abs(Math.sin((l.lean * Math.PI) / 180));
    const flat = (q: P2, x = 0): P2 => at([x, q[1], q[0]]);
    for (const [z, r] of [[0, l.r], [g.wheelbase, l.rf]] as const) { const c = at([0, r, z]); p.body(ellipsePath(c[0], c[1], r * sin + g.tyre / 2, r)); }
    p.line(linePath(flat(l.rear), flat(l.bb), flat(l.headTop), flat(l.clamp)), linePath(flat(l.seatTop), flat(l.headTop)));
    for (const [i, q] of l.pedals.entries()) {
        const c = at(q);
        p.line(linePath(flat(l.bb), at([q[0] - (i ? -0.05 : 0.05), l.bb[1], l.bb[0]]))).body(strip([[c[0] - 0.045, c[1]], [c[0] + 0.045, c[1]]], 0.07));
    }
    if (k.frame === 'cargo') {
        const z0 = l.headLow[0] + 0.16, z1 = l.front[0] - l.rf - 0.07, c = (x: number, z: number, y = CARGO.top): P2 => at([x, y, z]), h = CARGO.wide / 2, b = CARGO.low / 2;
        p.body(polyPath([c(-h, z0), c(h, z0), c(h, z1), c(-h, z1)])).line(polyPath([c(-b, z0 + 0.04, CARGO.floor), c(b, z0 + 0.04, CARGO.floor), c(b, z1 - 0.04, CARGO.floor), c(-b, z1 - 0.04, CARGO.floor)]));
    }
    if (k.rack) p.line(strip([at([0, l.rack, -l.r * 0.62]), at([0, l.rack, l.r * 0.42])], 0.13));
    const sw = k.saddle === 'city' ? 0.2 : k.saddle === 'race' ? 0.135 : 0.15, sz = l.post[0] - 0.01;
    p.soft(polyPath(([[-0.5, -0.13], [-0.42, -0.06], [-0.13, 0.06], [-0.1, 0.14], [0.1, 0.14], [0.13, 0.06], [0.42, -0.06], [0.5, -0.13], [0.25, -0.15], [-0.25, -0.15]] as P2[]).map(([x, z]) => at([x * sw, g.saddle, sz + z]))));
    if (l.has.childSeat) {
        const c = (x: number, z: number): P2 => at([x, l.rack + 0.25, z]);
        p.soft(polyPath([c(-0.19, -0.2), c(0.19, -0.2), c(0.19, 0.16), c(0.12, 0.22), c(-0.12, 0.22), c(-0.19, 0.16)])).line(linePath(c(-0.17, -0.14), c(0.17, -0.14)));
    }
    if (l.has.basket) {
        const c = (x: number, z: number): P2 => at([x, l.clamp[1] - 0.1, l.clamp[0] + 0.17 + z]);
        p.line(polyPath([c(-0.16, -0.13), c(0.16, -0.13), c(0.19, 0.13), c(-0.19, 0.13)]), linePath(c(-0.16, -0.13), c(0.19, 0.13)), linePath(c(0.16, -0.13), c(-0.19, 0.13)));
    }
    // the handlebar in its true width: what decides whether one gets past
    const half = l.bar.map(q => at(q)), other = l.bar.map(([x, y, z]) => at([-x, y, z])).reverse();
    p.body(strip([...other, ...half.slice(1)], 0.024), strip(half.slice(-2), 0.036), strip(other.slice(0, 2), 0.036));
    return p.paths;
}

/** The body of a scooter from above, one side from the tail to the nose: [x, z from the rear axle]. */
export function scooterPlan(k: ScooterKind): P2[] {
    const b = k.body / 2, w = k.wheelbase, classic = k.look === 'classic';
    return classic
        ? [[0, -k.tail], [0.07, -k.tail + 0.01], [0.15, -0.26], [b - 0.04, -0.1], [b, 0.08], [b - 0.02, 0.26], [0.2, 0.42], [0.21, w - 0.52], [0.235, w - 0.38], [0.2, w - 0.3], [0.1, w - 0.2], [0, w - 0.15]]
        : [[0, -k.tail], [0.09, -k.tail + 0.02], [0.17, -0.2], [b - 0.03, 0.02], [b, 0.2], [b - 0.02, 0.4], [0.2, 0.5], [0.2, w - 0.5], [0.22, w - 0.36], [0.19, w - 0.3], [0.1, w - 0.15], [0, w - 0.1]];
}

function scooterSymbol(l: ScooterLayout, at: (p: V3) => P2): PlanPath[] {
    const p = new Plan(), k = l.kind, half = scooterPlan(k), sin = Math.abs(Math.sin((l.lean * Math.PI) / 180)), [f] = k.wheels;
    const c = at([0, f[0] / 2, k.wheelbase]);
    p.body(ellipsePath(c[0], c[1], (f[0] / 2) * sin + f[1] / 2 + 0.015, f[0] / 2 + 0.02));
    p.body(polyPath([...half.map(([x, z]) => at([x, 0.4, z])), ...half.map(([x, z]) => at([-x, 0.4, z])).reverse()]));
    const seat: P2[] = [[0.09, -0.3], [0.15, -0.1], [0.14, 0.25], [0.08, 0.38]];
    p.soft(polyPath([...seat.map(([x, z]) => at([x, k.seat, z])), ...seat.map(([x, z]) => at([-x, k.seat, z])).reverse()]));
    const bar = (x: number, dz = 0): P2 => at([x, l.bar[1], l.bar[0] + dz]), b = k.bar / 2;
    p.body(strip([bar(-b, -0.05), bar(-b + 0.13, 0), bar(b - 0.13, 0), bar(b, -0.05)], 0.05));
    for (const a of [-1, 1]) { const m = at([a * l.mirror[0], l.mirror[1], l.mirror[2]]); p.body(ellipsePath(m[0], m[1], 0.055, 0.03)).line(linePath(bar(a * 0.2), m)); }
    return p.paths;
}

export interface Shape { build(p: Params): ItemPart[] }
const metres = (v: number): Text => ({de: `${v.toFixed(2).replace('.', ',')} m`, en: `${v.toFixed(2)} m`});

/** The catalogue's entry. `shape`: its real parts; without it, `fetch` is asked to bring them, and wheels with a bar stand in. */
export function bikeEntry(k: Kind, shape?: Shape, fetch?: () => Promise<void>): ItemType {
    const own = layoutOf(k, {}).size, blocks = new Map<string, ItemPart[]>();
    const wait = (p: Params): ItemPart[] => {
        void fetch?.();
        const key = JSON.stringify(p);
        let b = blocks.get(key);
        if (!b) blocks.set(key, b = standIn(k, p));
        return b;
    };
    const scale = (s: ItemSize, p: Params): [number, number, number] => { const n = layoutOf(k, p).size; return [s.w / n.w, s.h / n.h, s.d / n.d]; };
    return {
        id: k.id, name: k.name, category: 'vehicles', mount: 'floor',
        keywords: [...(isBike(k) ? ['fahrrad', 'rad', 'velo', 'bike', 'bicycle', 'zweirad', 'fahrradschuppen'] : ['zweirad', 'motorrad', 'garage', 'two-wheeler']), ...k.keywords],
        size: own, resize: {w: false, d: false, h: false}, oneSize: true, slots: slots(k), params: params(k),
        // its size is what it takes as it stands: another frame, or leaning, and it is another
        resized: (_s, _from, to) => layoutOf(k, to).size,
        facts: (_s, p) => {
            const l = layoutOf(k, p);
            return isBike(k) ? [
                {id: 'bar', label: t('Lenkerbreite', 'Handlebar width'), value: metres((l as BikeLayout).geo.bar)},
                {id: 'wheelbase', label: t('Radstand', 'Wheelbase'), value: metres((l as BikeLayout).geo.wheelbase)},
                {id: 'saddle', label: t('Sattelhöhe', 'Saddle height'), value: metres((l as BikeLayout).geo.saddle)},
            ] : [
                {id: 'bar', label: t('Lenkerbreite', 'Handlebar width'), value: metres(k.bar)},
                {id: 'mirrors', label: t('Breite über die Spiegel', 'Width over the mirrors'), value: metres(k.mirrors[0])},
                {id: 'wheelbase', label: t('Radstand', 'Wheelbase'), value: metres(k.wheelbase)},
                {id: 'seat', label: t('Sitzhöhe', 'Seat height'), value: metres(k.seat)},
            ];
        },
        build: (s, p) => {
            const built = shape ? shape.build(p) : wait(p), f = scale(s, p);
            // a bicycle from before the kinds, or a file from elsewhere, may have another size
            return f.every(v => Math.abs(v - 1) < 1e-6) ? built : built.map(q => ({...q, mesh: {...q.mesh, positions: q.mesh.positions.map((v, i) => v * f[i % 3]!)}}));
        },
        symbol: (s, p) => {
            const l = layoutOf(k, p), [fx, , fz] = scale(s, p), at = (q: V3): P2 => { const r = placed(l, q); return [r[0] * fx, r[2] * fz]; };
            return isBike(k) ? bikeSymbol(l as BikeLayout, at) : scooterSymbol(l as ScooterLayout, at);
        },
        ...(shape || !fetch ? {} : {load: fetch}),
    };
}

const THING_SLOTS: Record<string, SlotSpec[]> = {
    'bike-trailer': [
        slot('frame', 'Gestell', 'Frame', metal('aluminium')), slot('fabric', 'Verdeck', 'Cover', fabric('#b23b2f')), slot('tub', 'Wanne', 'Tub', fabric('#2a2c2f')),
        slot('window', 'Fenster', 'Windows', {material: 'glass', color: '#cfd8da', params: {opacity: 0.3}}), slot('rims', 'Felgen', 'Rims', metal('aluminium')), slot('rubber', 'Reifen', 'Tyres', plain('rubber', '#232425')),
    ],
    'kick-scooter': [
        slot('paint', 'Rahmen', 'Frame', lacquer('#2b2d31', 'satin')), slot('deck', 'Trittfläche und Griffe', 'Deck and grips', plain('rubber', '#1c1d1f')), slot('steel', 'Metall', 'Metal', metal('aluminium')),
        slot('rubber', 'Reifen', 'Tyres', plain('rubber', '#232425')),
    ],
    'bike-rack': [slot('steel', 'Gestell', 'Frame', metal('galvanised'))],
    'bike-hook': [slot('steel', 'Halter', 'Bracket', painted('#29292a')), slot('pad', 'Haken', 'Hook', plain('rubber', '#1c1d1f'))],
};

function thingSymbol(x: Thing, {w, d}: ItemSize, p: Params): PlanPath[] {
    const plan = new Plan();
    if (x.id === 'bike-trailer') {
        for (const a of [-1, 1]) plan.body(rectPath(a * 0.37, -0.28, 0.05, 0.5, 0.02));
        plan.body(rectPath(0, -0.26, 0.6, 0.86, 0.06)).soft(rectPath(0, -0.14, 0.5, 0.5, 0.04)).line(linePath([-0.3, -0.64], [0.3, -0.64]), linePath([0.3, 0.1], [0.33, 0.3], [0.12, 0.6], [0.06, 0.7]));
    } else if (x.id === 'kick-scooter') {
        plan.body(rectPath(0, 0.45, 0.05, 0.216, 0.02), rectPath(0, -0.45, 0.05, 0.216, 0.02), rectPath(0, -0.07, 0.15, 0.62, 0.03)).soft(rectPath(0, -0.07, 0.12, 0.54, 0.02));
        plan.line(linePath([0, 0.24], [0, 0.42])).body(rectPath(0, 0.24, 0.46, 0.024, 0.01), rectPath(-0.175, 0.24, 0.11, 0.036, 0.012), rectPath(0.175, 0.24, 0.11, 0.036, 0.012));
    } else if (x.places) {
        const n = Math.round((w - x.places.ends) / x.places.each);
        plan.body(rectPath(0, -0.18, w, 0.04), rectPath(0, 0.18, w, 0.04));
        for (let i = 0; i < n; i++) for (const a of [-1, 1]) { const at = -w / 2 + x.places.ends / 2 + (i + 0.5) * x.places.each + a * 0.035; plan.line(linePath([at, -0.18], [at, 0.18])); }
    } else plan.body(rectPath(0, -d / 2 + 0.008, w, 0.016)).line(linePath([0, -d / 2], [0, d / 2 - 0.01])).soft(ellipsePath(0, d / 2 - 0.03, 0.014, 0.03));
    void p;
    return plan.paths;
}

/** The catalogue's entry of a trailer, a kick scooter, a rack or a hook. `shape` and `fetch` as for the two-wheelers; a block stands in. */
export function thingEntry(x: Thing, shape?: Shape, fetch?: () => Promise<void>): ItemType {
    let block: ItemPart[] | undefined;
    const sized = (s: ItemSize, p: Params, parts: ItemPart[]): ItemPart[] => {
        const n = thingSize(x, p), f = [s.w / n.w, s.h / n.h, s.d / n.d];
        return f.every(v => Math.abs(v - 1) < 1e-6) ? parts : parts.map(q => ({...q, mesh: {...q.mesh, positions: q.mesh.positions.map((v, i) => v * f[i % 3]!)}}));
    };
    const wait = (p: Params): ItemPart[] => {
        void fetch?.();
        if (x.places) { const n = thingSize(x, p), m = new Model(); m.slot(THING_SLOTS[x.id]![0]!.id).box([0, 0, 0], [n.w, n.h, n.d], {r: 0.01}); return m.parts(); }
        if (!block) { const m = new Model(); m.slot(THING_SLOTS[x.id]![0]!.id).box([0, 0, 0], [x.size.w, x.size.h, x.size.d], {r: 0.02}); block = m.parts(); }
        return block;
    };
    return {
        id: x.id, name: x.name, category: 'vehicles', mount: x.mount, ...(x.elevation === undefined ? {} : {elevation: x.elevation}), ...(x.mount === 'wall' ? {snapBack: true} : {}),
        keywords: ['zweirad', ...x.keywords], size: thingSize(x, {}), resize: {w: false, d: false, h: false}, slots: THING_SLOTS[x.id]!,
        ...(x.places ? {
            params: [{id: PLACES, label: t('Stellplätze', 'Places'), type: 'number' as const, default: x.places.usual, min: 2, max: 10, step: 1, unit: '' as const}],
            // more places make it longer, not the places narrower
            resized: (_s: ItemSize, _from: Params, to: Params) => thingSize(x, to), pull: {w: PLACES},
        } : {oneSize: true as const}),
        build: (s, p) => sized(s, p, shape ? shape.build(p) : wait(p)),
        symbol: (s, p) => thingSymbol(x, s, p),
        ...(shape || !fetch ? {} : {load: fetch}),
    };
}

/** Where the charging plug of an e-bike or a kick scooter goes in, in the item: a cable from a socket ends here. Others have none. */
export function socketOf(id: string, p: Params = {}): V3 | undefined {
    const k = KINDS.find(x => x.id === id), thing = THINGS.find(x => x.id === id);
    if (thing) return thing.socket;
    if (!k || !isBike(k)) return undefined;
    const l = bikeLayout(k, p);
    return l.socket && placed(l, l.socket);
}

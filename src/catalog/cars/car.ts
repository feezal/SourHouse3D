// From the data of a car to its parts in the catalogue: skin, wheels, cabin, mirrors, and what the plan shows.
import {MeshBuilder, type MeshData, type V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, lacquer, linePath, metal, plain, plastic, polyPath, rectOutline, type P2} from '../kit/index.ts';
import type {ItemPart, ItemSize, ItemType, PlanPath, SlotSpec} from '../types.ts';
import {PLATE, bodyField, cabinField, curve, leave, net, type Boxes, type Field, type Net} from './body.ts';
import {cut, type Piece} from './cut.ts';
import type {CarData, CarSlot, CutSlot, Pair, Region} from './types.ts';

const DARK: Finish = {material: 'plastic', color: '#17181a', params: {gloss: 'matt'}};
const HOUSING: Finish = {material: 'lacquer', color: '#16191c', params: {gloss: 'high'}};
/** how far a front door opens */
const OPEN = 65;

const slots = (c: CarData): SlotSpec[] => ([
    ['paint', 'Lack', 'Paint', {material: 'car-paint', color: c.paint}],
    ['glass', 'Scheiben', 'Windows', {material: 'glass', color: '#1b2226', params: {opacity: 0.62}}],
    ['trim', 'Anbauteile', 'Trim', plastic('#26282b', 'matt')],
    ['rims', 'Felgen', 'Rims', c.rim.dark ? lacquer('#3a3d41', 'high') : metal('aluminium')],
    ['rubber', 'Reifen', 'Tyres', plain('rubber', '#28292b')],
    ['seats', 'Sitze', 'Seats', {material: 'leather', color: '#34363a'}],
    ['lights', 'Scheinwerfer', 'Headlights', lacquer('#eef3f6', 'high')],
    ['tail', 'Rückleuchten', 'Tail lights', lacquer('#a01e1c', 'high')],
    ['plate', 'Kennzeichen', 'Number plate', plastic('#ecece8')],
] as [CarSlot, string, string, Finish][]).map(([id, de, en, finish]) => ({id, label: {de, en}, finish}));

interface Skin { body: Field; cabin: Field; pieces: Piece[]; lining: Net[]; keep: ((p: V3[]) => boolean)[] }

const regionsOf = (c: CarData): Region[] => [...panes(c, 'screen'), ...panes(c, 'back'), ...c.regions];

function skin(c: CarData): Skin {
    const L = c.length, H = c.height, half = c.width / 2, body = bodyField(c), cabin = cabinField(c), {under, deck} = c.body;
    const top = Math.max(...deck.map(p => p[1]));
    const bodyBox: Boxes = {in: [[0, under + 0.28, 0.5], [half - 0.42, Math.max(under + 0.3, top - 0.36), L - 0.5]], out: [[0, under - 0.06, -0.04], [half + 0.06, top + 0.08, L + 0.04]]};
    const s = curve(c.cabin.screen), r = curve(c.cabin.back), low = c.cabin.side[0]![0], y = low + 0.16;
    const cabinBox: Boxes = {in: [[0, low - 0.02, s(y)[0] + 0.35], [0.3, y, r(y)[0] - 0.3]], out: [[0, low - 0.1, s(low)[0] - 0.05], [half + 0.05, H + 0.05, r(low)[0] + 0.05]]};
    const b = net(body, bodyBox, [10, 16, 66]), k = net(cabin, cabinBox, [8, 11, 34]);
    // what is well inside the other one is not seen
    const keep = [(p: V3[]) => p.some(q => cabin(...q) > -0.04), (p: V3[]) => p.some(q => body(...q) > -0.02)];
    const arches = c.axles.map((a): Region => ({of: 'body', on: 'side', slot: 'none', shape: ring(a.q, a.tyre.r, a.tyre.r + c.arch.gap)}));
    const lips = c.arch.lip ? c.axles.map((a): Region => ({of: 'body', on: 'side', slot: 'trim', shape: ring(a.q, a.tyre.r, a.tyre.r + c.arch.gap + c.arch.lip!)})) : [];
    const own = (of: Region['of']) => regionsOf(c).filter(q => q.of === of);
    const skinned = cut(b, [...own('body'), ...lips, ...arches], L, keep[0]!);
    // what one sees of it through the windows is no paint
    for (const p of skinned) if (cabin(...[0, 1, 2].map(k => p.c.reduce((s, q) => s + q.p[k]!, 0) / p.c.length) as V3) < -0.03) p.slot = 'gap';
    return {body, cabin, lining: [net(body, bodyBox, [4, 7, 24]), net(cabin, cabinBox, [4, 6, 14])], keep, pieces: [...skinned, ...cut(k, own('cabin'), L, keep[1]!)]};
}
/** Windscreen or rear window with its dark rim. Its edges follow the bow of the glass; a flat one is drawn from above, a steep one from ahead or behind. */
function panes(c: CarData, which: 'screen' | 'back'): Region[] {
    const k = c.cabin, s = which === 'screen' ? 1 : -1, p = k.panes[which], line = curve(k[which]), side = curve(k.side), taper = curve(k.taper), bow = k.bow[s > 0 ? 0 : 1], wide = Math.max(...k.side.map(v => v[1]));
    const flat = Math.abs(line(p.low)[0] - line(p.high)[0]) > p.high - p.low;
    const edge = (y: number, inset: number): V3[] => Array.from({length: 7}, (_, i) => {
        const end = side(y)[0] - taper(line(y)[0])[0] - inset, x = i ? (end * i) / 6 : -0.1, q = line(y)[0] + s * bow * (Math.abs(x) / wide) ** 2.2;
        return [x, y, q];
    });
    const shape = (out: number): Pair[] => [...edge(p.low - out, p.side - out), ...edge(p.high + out, p.side - out).reverse()].map(([x, y, q]): Pair => (flat ? [q, x] : [x, y]));
    const on = flat ? 'top' : s > 0 ? 'front' : 'rear';
    return [{of: 'cabin', on, slot: 'housing', shape: shape(p.rim), r: 0.03}, {of: 'cabin', on, slot: 'glass', shape: shape(0), r: 0.03}];
}
const ring = (q: number, y: number, r: number, n = 40): P2[] => Array.from({length: n}, (_, i): P2 => [q + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)]);

/** Adds a triangle or a flat piece on both sides of the car; `q` becomes the item's depth. */
function both(b: MeshBuilder, L: number, c: readonly {p: V3; n: V3}[], flip = false): void {
    for (const side of [1, -1]) {
        const i = c.map(({p, n}) => b.vertex([p[0] * side, p[1], L / 2 - p[2]], [n[0] * side, n[1], -n[2]], p[2], p[1]));
        for (let k = 1; k + 1 < i.length; k++) {
            if (side > 0 !== flip) b.triangle(i[0]!, i[k]!, i[k + 1]!);
            else b.triangle(i[0]!, i[k + 1]!, i[k]!);
        }
    }
}

/** Half the car's width at `q` and height `y`, or 0. */
function wideAt(f: Field, c: CarData, q: number, y: number): number {
    return f(0, y, q) > 0 ? 0 : leave(f, [0, y, q], [c.width / 2 + 0.2, y, q])[0];
}

function wheels(m: Model, c: CarData, f: Field): void {
    const L = c.length;
    for (const a of c.axles) {
        const {r, w, rim} = a.tyre, z = L / 2 - a.q, big = r + c.arch.gap + 0.0015;
        for (const side of [1, -1]) {
            m.group({at: [side * (a.track / 2), r, z], roll: side * 90}, () => {
                // y now runs outwards
                const t = w / 2, d = r - rim;
                m.slot('rubber').lathe([0, 0, 0], [[rim - 0.01, -t + 0.01], [rim + d * 0.35, -t], [r - 0.025, -t + 0.006], [r, -t + 0.03], [r, t - 0.03], [r - 0.02, t], [rim, t - 0.008], [rim - 0.012, t - 0.03]], {seg: 32, crease: 35});
                const metal = m.slot('rims');
                metal.lathe([0, 0, 0], [[rim - 0.012, t - 0.05], [rim + 0.004, t - 0.01], [rim - 0.012, t - 0.008], [rim - 0.022, t - 0.04]], {seg: 32, crease: 35});
                m.slot('dark', {finish: DARK}).lathe([0, 0, 0], [[rim - 0.022, t - 0.04], [rim - 0.03, -t * 0.3]], {seg: 32, crease: 35});
                m.slot('dark', {finish: DARK}).cylinder([0, -t * 0.3, 0], rim - 0.02, 0.004, {seg: 24, edge: 0});
                m.slot('disc', {finish: {material: 'metal', params: {kind: 'steel'}}}).cylinder([0, -t * 0.28, 0], rim * 0.72, 0.02, {seg: 28, edge: 0});
                metal.cylinder([0, t - 0.085, 0], rim * 0.24, 0.055, {seg: 20, top: rim * 0.17, edge: 0.004});
                const n = c.rim.spokes, legs = c.rim.twin ? [-1, 1] : [0];
                for (let i = 0; i < n; i++) for (const e of legs) {
                    const wide = rim * (c.rim.twin ? 0.17 : 0.22), u = (2 * Math.PI * i) / n, v = u + (e * 0.62 * Math.PI) / n * 0.62;
                    const from: V3 = [Math.sin(u + e * 0.12) * rim * 0.16, t - 0.052, Math.cos(u + e * 0.12) * rim * 0.16], to: V3 = [Math.sin(v) * (rim - 0.014), t - 0.03, Math.cos(v) * (rim - 0.014)];
                    metal.bar([from, to], wide, 0.026, {up: [0, 1, 0]});
                }
            });
            // the dark inside of the arch, from the skin inwards
            const b = new MeshBuilder(), n = 36, start = Math.asin(Math.max(-1, Math.min(1, (c.body.under - r) / big)));
            for (let i = 0; i <= n; i++) {
                const u = start + ((Math.PI - 2 * start) * i) / n, q = a.q + Math.cos(u) * big, y = r + Math.sin(u) * big, x = (wideAt(f, c, q, Math.max(y, c.body.under + 0.02)) || c.width / 2 - 0.08) + 0.002;
                const at = (v: number): V3 => [side * v, y, L / 2 - q], nn: V3 = [0, -Math.sin(u), Math.cos(u)];
                b.vertex(at(x), nn);
                b.vertex(at(c.width / 2 - 0.4), nn);
                if (i) {
                    const k = 2 * i;
                    if (side > 0) { b.triangle(k - 2, k, k + 1); b.triangle(k - 2, k + 1, k - 1); }
                    else { b.triangle(k - 2, k + 1, k); b.triangle(k - 2, k - 1, k + 1); }
                }
            }
            b.polygon(Array.from({length: n + 1}, (_, i): V3 => {
                const u = start + ((Math.PI - 2 * start) * i) / n;
                return [side * (c.width / 2 - 0.4), r + Math.sin(u) * big, z - Math.cos(u) * big];
            }), {normal: [side, 0, 0]});
            m.slot('dark', {finish: DARK}).add(b.build());
        }
    }
}

function cabinInside(m: Model, c: CarData): void {
    const z = (q: number): number => c.length / 2 - q, half = c.width / 2, floor = m.slot('dark', {finish: DARK}), seats = m.slot('seats');
    const from = c.dash.q;
    floor.box([0, c.body.under + 0.01, z(c.length / 2)], [2 * half - 0.8, 0.1, c.length - 0.7], {r: 0});
    floor.box([0, c.body.under + 0.005, z((c.axles[0].q + c.axles[1].q) / 2)], [2 * half - 0.2, 0.2, c.axles[1].q - c.axles[0].q - 2 * (c.axles[1].tyre.r + c.arch.gap) - 0.04], {r: 0});
    // the dashboard, from the windscreen's foot to the wheel
    const s = curve(c.cabin.screen)(c.dash.y)[0] + 0.06;
    floor.box([0, c.dash.y - 0.3, z((s + from) / 2)], [2 * half - 0.3, 0.3, from - s], {r: 0.06, seg: 2});
    floor.box([0, c.seats[0]!.y - 0.12, z((from + c.seats[0]!.q) / 2)], [0.22, 0.2, c.seats[0]!.q - from + 0.1], {r: 0.03, seg: 1});
    m.group({at: [half * 0.42, c.dash.y - 0.02, z(from + 0.13)], tilt: -24}, () => {
        const w = Array.from({length: 24}, (_, i): V3 => [0.18 * Math.cos((i / 12) * Math.PI), 0.18 * Math.sin((i / 12) * Math.PI), 0]);
        floor.tube(w, 0.015, {closed: true, sides: 6}).box([0, -0.05, 0], [0.34, 0.07, 0.03], {r: 0.01, seg: 1});
    });
    for (const row of c.seats) for (const x of row.bench ? [0] : [-half * 0.42, half * 0.42]) {
        const w = row.bench ? 2 * half - 0.5 : 0.5;
        seats.box([x, row.y - 0.17, z(row.q - 0.27)], [w, 0.17, 0.52], {r: 0.05, seg: 1});
        m.group({at: [x, row.y - 0.05, z(row.q)], tilt: 18}, () => {
            seats.box([0, 0, 0], [w * 0.94, row.back, 0.12], {r: 0.05, seg: 1});
            for (const h of row.bench ? [-0.42, 0.42] : [0]) seats.box([h, row.back + 0.03, 0.01], [0.26, 0.16, 0.09], {r: 0.04, seg: 1});
        });
    }
}

/** How far behind the car's end a plate has to be so that no part of it is in the body. */
function plateAt(f: Field, L: number, y: number, end: number): number {
    const back = (v: number): number => { const q = leave(f, [0, v, L / 2], [0, v, end > 0 ? -0.1 : L + 0.1])[2]; return end > 0 ? q : L - q; };
    return Math.max(0, Math.min(...[0, 0.03, 0.055, 0.08, 0.11].map(d => back(y + d))) - PLATE);
}

/** Everything of a car at its own size. */
function build(c: CarData): ItemPart[] {
    const L = c.length, m = new Model(), {body, cabin, pieces, lining, keep} = skin(c);
    const by = new Map<CutSlot, MeshBuilder>();
    for (const p of pieces) {
        let b = by.get(p.slot);
        if (!b) by.set(p.slot, b = new MeshBuilder());
        both(b, L, p.c);
    }
    for (const [slot, b] of by) {
        if (slot === 'gap') m.slot('gap', {finish: DARK}).add(b.build());
        else if (slot === 'housing') m.slot('housing', {finish: HOUSING}).add(b.build());
        else m.slot(slot, slot === 'glass' ? {glass: true} : {}).add(b.build());
    }
    // what one sees of the skin from inside: dark, a little further in, and open where the windows are
    const inner = new MeshBuilder(), open = regionsOf(c).filter(r => r.of === 'cabin' && r.slot === 'glass').map((r): Region => ({...r, slot: 'none'}));
    const q0 = c.cabin.screen[0]![1], q1 = c.cabin.back[0]![1], floor = c.seats[0]!.y - 0.1;
    const seen = [(p: V3[]) => keep[0]!(p) && p.every(q => q[1] > floor && q[2] > q0 && q[2] < q1 && q[0] > 0.3), keep[1]!];
    lining.forEach((n, i) => {
        for (const p of cut(n, i ? open : [], L, seen[i]!)) both(inner, L, p.c.map(q => ({p: [Math.max(0, q.p[0] - q.n[0] * 0.03), q.p[1] - q.n[1] * 0.03, q.p[2] - q.n[2] * 0.03] as V3, n: [-q.n[0], -q.n[1], -q.n[2]] as V3})), true);
    });
    m.slot('dark', {finish: DARK}).add(inner.build());

    wheels(m, c, body);
    cabinInside(m, c);

    const [mw, mh, md] = c.mirror.size, z = L / 2 - c.mirror.q, x = c.mirrors / 2 - mw / 2, foot = wideAt(cabin, c, c.mirror.q, c.mirror.y) || wideAt(body, c, c.mirror.q, c.mirror.y) || c.width / 2 - 0.1;
    for (const a of [-1, 1]) {
        m.slot('paint').box([a * x, c.mirror.y, z], [mw, mh, md], {r: Math.min(mh, md) * 0.42, seg: 4, turn: a * 8});
        m.slot('housing', {finish: HOUSING}).extrude([a * x, c.mirror.y + mh * 0.18, z - md / 2 - 0.002], rectOutline(mw * 0.76, mh * 0.64, mh * 0.2).map(([u, v]): P2 => [u, v + mh * 0.32]), 0.005, {axis: 'z', turn: a * 8});
        m.slot('trim').box([a * (foot + x) / 2, c.mirror.y - 0.012, z + 0.01], [Math.max(0.04, x - foot + 0.06), 0.035, 0.07], {r: 0.012, seg: 1});
        for (const d of c.doors) {
            const [q, y] = d.handle, w = wideAt(body, c, q, y);
            if (w) m.slot('paint').box([a * (w + 0.008), y - 0.013, L / 2 - q], [0.03, 0.026, 0.2], {r: 0.011, seg: 2});
        }
        if (c.rails) {
            const {from, to, x: rx} = c.rails, on = (q: number, up: number): V3 => {
                const p = leave(cabin, [rx, c.cabin.side[0]![0] + 0.2, q], [rx, c.height + 0.1, q]);
                return [a * rx, p[1] + up, L / 2 - q];
            };
            m.slot('trim').bar(Array.from({length: 13}, (_, i) => on(from + ((to - from) * i) / 12, i % 12 ? 0.028 : 0.002)), 0.032, 0.024, {r: 0.008});
        }
    }
    for (const [y, end] of [[c.plates.front, 1], [c.plates.rear, -1]] as const) {
        m.slot('plate').box([0, y, end * (L / 2 - PLATE / 2 - plateAt(body, L, y, end))], [0.52, 0.11, PLATE], {r: 0.004, seg: 1});
    }
    return m.parts();
}

/** The outline from above, over all heights, front to back on the right-hand side: [x, z]. */
function outline(c: CarData): P2[] {
    const f = bodyField(c), n = 56, L = c.length, heights = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].filter(y => y < c.cabin.side[0]![0] + 0.05);
    const out: P2[] = [];
    for (let i = 0; i <= n; i++) {
        const q = (L / 2) * (1 - Math.cos((Math.PI * i) / n)), x = Math.max(...heights.map(y => wideAt(f, c, Math.max(0.004, Math.min(L - 0.004, q)), y)));
        out.push([x, L / 2 - q]);
    }
    return out;
}

function symbol(c: CarData): PlanPath[] {
    const L = c.length, p = new Plan(), right = outline(c), other = (s: readonly P2[]): P2[] => s.map(([x, z]): P2 => [-x, z]), [mw, , md] = c.mirror.size;
    const mirrors = [-1, 1].map(a => polyPath(rectOutline(mw, md, 0.03, 3).map(([x, z]): P2 => [x + a * (c.mirrors / 2 - mw / 2), z + L / 2 - c.mirror.q])));
    p.body(...mirrors, polyPath([...right, ...other(right).reverse()]));
    // the glass: a ring around the roof
    const k = c.cabin, side = curve(k.side), screen = curve(k.screen), back = curve(k.back), taper = curve(k.taper), low = k.side[0]![0], high = low + (c.height - low) * 0.72;
    const around = (y: number): string => {
        const f = screen(y)[0], r = back(y)[0], at = (q: number): number => side(y)[0] - taper(q)[0], line: P2[] = [];
        for (let i = 0; i <= 5; i++) line.push([(at(f + k.bow[0]) * i) / 5, L / 2 - f - k.bow[0] * (i / 5) ** 2.2]);
        for (let i = 1; i < 6; i++) { const q = f + k.bow[0] + ((r - k.bow[1] - f - k.bow[0]) * i) / 6; line.push([at(q), L / 2 - q]); }
        for (let i = 5; i >= 0; i--) line.push([(at(r - k.bow[1]) * i) / 5, L / 2 - r + k.bow[1] * (i / 5) ** 2.2]);
        return polyPath([...line, ...other(line).reverse()]);
    };
    p.soft(around(low + 0.06)).body(around(high));
    // doors: how far they reach when they stand open
    const wide = (q: number): number => right.reduce((s, v) => (Math.abs(L / 2 - q - v[1]) < Math.abs(L / 2 - q - s[1]) ? v : s))[0];
    for (const d of c.doors) for (const a of [-1, 1]) {
        const x = wide(d.from), long = d.to - d.from, z = L / 2 - d.from, on = (deg: number): P2 => [a * (x + long * Math.sin((deg * Math.PI) / 180)), z - long * Math.cos((deg * Math.PI) / 180)];
        p.dash(linePath([a * x, z], ...Array.from({length: 11}, (_, i) => on(OPEN * (1 - i / 10)))));
    }
    return p.paths;
}
/** With both front doors wide open. */
const openWidth = (c: CarData): number => c.width + 2 * (c.doors[0]!.to - c.doors[0]!.from) * Math.sin((OPEN * Math.PI) / 180);

const scaled = (m: MeshData, k: V3): MeshData => ({...m, positions: m.positions.map((v, i) => v * k[i % 3]!)});
const metres = (v: number): {de: string; en: string} => ({de: `${v.toFixed(2).replace('.', ',')} m`, en: `${v.toFixed(2)} m`});

export function carType(c: CarData): ItemType {
    const own: ItemSize = {w: c.mirrors, d: c.length, h: c.height};
    // a car has one size: it is built once, and drawn once, when it is first asked for
    let parts: ItemPart[] | undefined, paths: PlanPath[] | undefined;
    return {
        id: c.id, name: c.name, category: 'vehicles', mount: 'floor', keywords: ['auto', 'pkw', 'car', 'garage', 'stellplatz', ...c.keywords],
        size: own, min: own, max: own, resize: {w: false, d: false, h: false}, oneSize: true, slots: slots(c),
        facts: () => [
            {id: 'width', label: {de: 'Breite ohne Spiegel', en: 'Width without mirrors'}, value: metres(c.width)},
            {id: 'doors', label: {de: 'Breite mit offenen Türen', en: 'Width with doors open'}, value: metres(openWidth(c))},
            {id: 'wheelbase', label: {de: 'Radstand', en: 'Wheelbase'}, value: metres(c.axles[1].q - c.axles[0].q)},
        ],
        build: s => {
            parts ??= build(c);
            const k: V3 = [s.w / own.w, s.h / own.h, s.d / own.d];
            // only a file from elsewhere can ask for another size
            return k.every(v => Math.abs(v - 1) < 1e-6) ? parts : parts.map(p => ({...p, mesh: scaled(p.mesh, k)}));
        },
        symbol: () => paths ??= symbol(c),
    };
}

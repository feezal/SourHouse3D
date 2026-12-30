// From the data of a car to its parts in the catalogue: skin, wheels, cabin, mirrors, and what the plan shows.
import {MeshBuilder, type V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, linePath, plain, polyPath, rectOutline, roundPath, type P2} from '../kit/index.ts';
import type {ItemPart, ItemType, PlanPath} from '../types.ts';
import {OPEN, carEntry, type Card, type Drive} from './card.ts';
import {PLATE, archEdge, bodyField, cabinField, curve, leave, net, normalAt, refine, type Boxes, type Field, type Net} from './body.ts';
import {cut, part, type Piece} from './cut.ts';
import type {CarData, CutSlot, Flap, Pair, Region, WheelDesign} from './types.ts';

const DARK: Finish = {material: 'plastic', color: '#17181a', params: {gloss: 'matt'}};
const CABIN: Finish = {material: 'plastic', color: '#303236', params: {gloss: 'satin'}};
const HOUSING: Finish = {material: 'lacquer', color: '#16191c', params: {gloss: 'high'}};
const MIRROR: Finish = {material: 'metal', params: {kind: 'chrome'}};
const AMBER: Finish = {material: 'lacquer', color: '#e58a1c', params: {gloss: 'high'}};
const LENS: Finish = {material: 'glass', color: '#eef5f6', params: {opacity: 0.13}};
const DISC: Finish = {material: 'metal', color: '#8d9093', params: {kind: 'steel'}};
const BARREL: Finish = {material: 'metal', color: '#4a4d50', params: {kind: 'aluminium'}};
/** how far the light on the skin may be off between two points of its net, as a sine: the net is made finer where it is more */
const FINE = 0.07;
/** what the skin is cut into that nobody chooses */
const FIXED: Partial<Record<CutSlot, Finish>> = {gap: DARK, housing: HOUSING, mirror: MIRROR, amber: AMBER, lens: LENS};
interface Skin { body: Field; cabin: Field; pieces: Piece[]; lining: Net[]; keep: ((p: V3[]) => boolean)[]; frame?: (p: V3) => number; tub: Region[] }

/** Negative in what stands of an open car's cabin: the windscreen and its frame. */
function frameOf(c: CarData): (p: V3) => number {
    const k = c.cabin, screen = curve(k.screen), wide = Math.max(...k.side.map(p => p[1]));
    return ([x, y, q]) => q - screen(y)[0] - k.bow[0] * Math.min(1.1, Math.abs(x) / wide) ** 2.2 - c.open!.frame;
}

/** What a joint, a pane and a strip always are, unless the car says otherwise. */
function usual(r: Region): Region {
    if (r.depth !== undefined) return r;
    if (r.slot === 'gap' && r.line) return {...r, depth: 0.005, lip: 0.003};
    if (r.slot === 'glass' && r.of === 'cabin' && r.on === 'side') return {...r, depth: 0.004, lip: 0.004, rim: 'trim'};
    return r;
}
const regionsOf = (c: CarData): Region[] => [...panes(c, 'screen'), ...panes(c, 'back'), ...c.regions.map(usual)];
const round = (q: number, y: number, w: number, h: number): Pair[] => [[q, y - h], [q + w, y - h], [q + w, y + h], [q - w, y + h], [q - w, y - h], [q, y - h]];

function skin(c: CarData, open: boolean, drive: Drive): Skin {
    const L = c.length, H = c.height, half = c.width / 2, body = bodyField(c), full = cabinField(c), {under, deck} = c.body;
    const frame = c.open ? frameOf(c) : undefined, cabin: Field = open && frame ? (x, y, q) => Math.max(full(x, y, q), frame([x, y, q])) : full;
    const top = Math.max(...deck.map(p => p[1]));
    const bodyBox: Boxes = {in: [[0, under + 0.28, 0.5], [half - 0.42, Math.max(under + 0.3, top - 0.36), L - 0.5]], out: [[0, under - 0.06, -0.04], [half + 0.06, top + 0.08, L + 0.04]]};
    const s = curve(c.cabin.screen), r = curve(c.cabin.back), low = c.cabin.side[0]![0], y = low + 0.16;
    const cabinBox: Boxes = {in: [[0, low - 0.02, s(y)[0] + 0.35], [0.3, y, r(y)[0] - 0.3]], out: [[0, low - 0.1, s(low)[0] - 0.05], [half + 0.05, H + 0.05, r(low)[0] + 0.05]]};
    const b = refine(body, net(body, bodyBox, [9, 16, 56]), FINE), k = refine(full, net(full, cabinBox, [7, 9, 24]), FINE);
    // what is well inside the other one is not seen
    const keep = [(p: V3[]) => p.some(q => cabin(...q) > -0.04), (p: V3[]) => p.some(q => body(...q) > -0.02)];
    const arches = c.axles.flatMap((a): Region[] => {
        const big = a.tyre.r + c.arch.gap, at = (r: number, n = 28): Pair[] => ring(a.q, a.tyre.r, r, n).map(([q, y]): Pair => {
            const k = archEdge(r, q - a.q, y - a.tyre.r, c.arch.square) / r;
            return [a.q + (q - a.q) * k, a.tyre.r + (y - a.tyre.r) * k];
        });
        return [
            ...(c.arch.lip ? [{of: 'body', on: 'side', slot: 'trim', shape: at(big + c.arch.lip)} as const] : []),
            {of: 'body', on: 'side', slot: 'none', shape: at(big, 56)},
        ];
    });
    const handles = c.doors.map((d): Region => ({of: 'body', on: 'side', slot: 'same', shape: round(...d.handle, 0.1, 0.03).slice(1), r: 0.028, depth: 0.012, lip: 0.014}));
    const lines = (c.body.lines ?? []).map((l): Region => {
        const y = curve(l.at), n = Math.ceil((l.to - l.from) / 0.15);
        return {of: 'body', on: 'side', slot: 'same', line: Array.from({length: n + 1}, (_, i): Pair => [l.from + ((l.to - l.from) * i) / n, y(l.from + ((l.to - l.from) * i) / n)[0]]), width: 0.006};
    });
    const flaps = (drive === 'hybrid' ? [c.filler, c.port] : [c.filler]).map((f): Region => ({of: 'body', on: 'side', slot: 'gap', only: f.side, line: round(f.q, f.y, 0.068, 0.062), r: 0.022, width: 0.004, depth: 0.004, lip: 0.002}));
    // the opening over the seats, its edge rolled in
    const tub: Region[] = open && c.open ? [{of: 'body', on: 'top', slot: 'same', shape: c.open.tub, r: c.open.r, depth: 0.03, lip: 0.03}, {of: 'body', on: 'top', slot: 'none', shape: c.open.tub, r: c.open.r}] : [];
    const own = (of: Region['of']) => regionsOf(c).filter(q => q.of === of);
    const skinned = cut(b, [...lines, ...own('body'), ...handles, ...flaps, ...arches, ...tub], L, keep[0]!, body);
    // what one sees of it through the windows is no paint
    const mid = (p: Piece): V3 => [0, 1, 2].map(k => p.c.reduce((s, q) => s + q.p[k]!, 0) / p.c.length) as V3;
    // …and under an open car's windscreen the top of the dashboard is seen, as far as the opening over the seats
    const dash = tub.length ? Math.min(...c.open!.tub.map(p => p[0])) + 0.06 : 0;
    for (const p of skinned) {
        const at = mid(p);
        if (cabin(...at) < -0.03 || (at[2] < dash && p.slot === 'paint' && full(...at) < -0.03)) p.slot = 'gap';
    }
    let roof = cut(k, own('cabin'), L, keep[1]!, full);
    if (frame) {
        const {in: stands, out: hood} = part(roof, frame);
        for (const p of hood) if (p.slot === 'paint') p.slot = 'hood';
        roof = open ? stands : [...stands, ...hood];
    }
    return {body, cabin: full, lining: [net(body, bodyBox, [3, 6, 20]), net(full, cabinBox, [4, 6, 14])], keep, pieces: [...skinned, ...roof], ...(open && frame ? {frame} : {}), tub};
}
/** Windscreen or rear window with its dark rim. Its edges follow the bow of the glass; a flat one is drawn from above, a steep one from ahead or behind. */
function panes(c: CarData, which: 'screen' | 'back'): Region[] {
    const k = c.cabin, s = which === 'screen' ? 1 : -1, p = k.panes[which], line = curve(k[which]), side = curve(k.side), taper = curve(k.taper), bow = k.bow[s > 0 ? 0 : 1], wide = Math.max(...k.side.map(v => v[1]));
    const flat = Math.abs(line(p.low)[0] - line(p.high)[0]) > p.high - p.low;
    const edge = (y: number, inset: number): V3[] => Array.from({length: 9}, (_, i) => {
        const end = side(y)[0] - taper(line(y)[0])[0] - inset, x = i ? (end * i) / 8 : -0.1, q = line(y)[0] + s * bow * (Math.abs(x) / wide) ** 2.2;
        return [x, y, q];
    });
    const shape = (out: number): Pair[] => [...edge(p.low - out, p.side - out), ...edge(p.high + out, p.side - out).reverse()].map(([x, y, q]): Pair => (flat ? [q, x] : [x, y]));
    const on = flat ? 'top' : s > 0 ? 'front' : 'rear';
    // the glass lies a little deeper than the body around it, in a black seal
    return [{of: 'cabin', on, slot: 'housing', shape: shape(p.rim + 0.006), r: 0.03, depth: 0.004, lip: 0.004, rim: 'trim'}, {of: 'cabin', on, slot: 'glass', shape: shape(0), r: 0.03}];
}
const ring = (q: number, y: number, r: number, n = 40): P2[] => Array.from({length: n}, (_, i): P2 => [q + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)]);

/** A mesh in which points that are the same are one: the pieces of the skin come one by one, each with its own corners. */
class Sewn {
    readonly mesh = new MeshBuilder();
    readonly at: V3[] = [];
    #known = new Map<string, number>();
    vertex(p: V3, n: V3, u: number, v: number): number {
        const key = `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)},${Math.round(n[0] * 200)},${Math.round(n[1] * 200)},${Math.round(n[2] * 200)}`;
        let i = this.#known.get(key);
        if (i === undefined) {
            this.#known.set(key, i = this.mesh.vertex(p, n, u, v));
            this.at.push(p);
        }
        return i;
    }
}
/** Adds a triangle or a flat piece on both sides of the car, or on one; `q` becomes the item's depth. */
function both(b: Sewn, L: number, c: readonly {p: V3; n: V3}[], flip = false, only?: 1 | -1): void {
    for (const side of only ? [only] : [1, -1]) {
        const i = c.map(({p, n}) => b.vertex([p[0] * side, p[1], L / 2 - p[2]], [n[0] * side, n[1], -n[2]], p[2], p[1]));
        for (let k = 1; k + 1 < i.length; k++) {
            // a sliver that became next to nothing when its corners were sewn to their neighbours
            const [o, u, v] = [b.at[i[0]!]!, b.at[i[k]!]!, b.at[i[k + 1]!]!], e = [u[0] - o[0], u[1] - o[1], u[2] - o[2]], f = [v[0] - o[0], v[1] - o[1], v[2] - o[2]];
            if (Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!) < 2e-7) continue;
            if (side > 0 !== flip) b.mesh.triangle(i[0]!, i[k]!, i[k + 1]!);
            else b.mesh.triangle(i[0]!, i[k + 1]!, i[k]!);
        }
    }
}

/** Half the car's width at `q` and height `y`, or 0. */
function wideAt(f: Field, c: CarData, q: number, y: number): number {
    return f(0, y, q) > 0 ? 0 : leave(f, [0, y, q], [c.width / 2 + 0.2, y, q])[0];
}

/** The openings of a wheel's face between its spokes, around its middle; `R` is where the face ends. */
function openings(design: WheelDesign, R: number): P2[][] {
    const deg = Math.PI / 180, out: P2[][] = [];
    /** between two radii, from one angle to another at each of them */
    const window = (at: number, ri: number, ro: number, wi: number, wo: number): void => {
        const pts: V3[] = [], n = Math.max(1, Math.round(wo / 14));
        for (let i = 0; i <= n; i++) { const a = (at - wo / 2 + (wo * i) / n) * deg; pts.push([Math.sin(a) * ro, Math.cos(a) * ro, 0]); }
        const k = Math.max(1, Math.round(wi / 20));
        for (let i = k; i >= 0; i--) { const a = (at - wi / 2 + (wi * i) / k) * deg; pts.push([Math.sin(a) * ri, Math.cos(a) * ri, 0]); }
        out.push(roundPath(pts, Math.min(0.012, (ro - ri) * 0.2, wi * deg * ri * 0.35), 2, true).map(([x, y]): P2 => [x, y]));
    };
    const ro = R - 0.016;
    if (design === 'twin') for (let i = 0; i < 5; i++) {
        window(i * 72 + 36, R * 0.37, ro, 36, 55);
        window(i * 72, R * 0.52, ro, 5, 6.5);
    } else if (design === 'star') for (let i = 0; i < 5; i++) window(i * 72 + 36, R * 0.42, ro, 30, 57);
    else if (design === 'multi') for (let i = 0; i < 10; i++) window(i * 36 + 18, R * 0.36, ro, 20, 29.5);
    else for (let i = 0; i < 5; i++) window(i * 72 + 36, R * 0.7, ro, 30, 34);
    return out;
}

/** A wheel lying on its inner side: y runs outwards. `brake`: with disc and caliper, the caliper on this side (±1). */
function wheel(m: Model, tyre: CarData['axles'][0]['tyre'], design: WheelDesign, brake?: {finish: Finish; side: number}): void {
    const {r, w, rim} = tyre, t = w / 2, d = r - rim;
    const tread: P2[] = [[r - 0.01, -t + 0.016], [r, -t + 0.044]];
    for (const y of [0]) tread.push([r, y - 0.008], [r - 0.006, y - 0.004], [r - 0.006, y + 0.004], [r, y + 0.008]);
    tread.push([r, t - 0.044], [r - 0.01, t - 0.016]);
    m.slot('rubber').lathe([0, 0, 0], [[rim - 0.006, -t + 0.02], [rim + 0.012, -t + 0.004], [rim + d * 0.5, -t], [r - 0.032, -t + 0.004], ...tread, [r - 0.032, t - 0.004], [rim + d * 0.5, t], [rim + 0.012, t - 0.004], [rim - 0.006, t - 0.02]], {seg: 24, crease: 50});
    const metal = m.slot('rims'), dark = m.slot('dark', {finish: DARK});
    // the lip of the rim and its barrel, which one sees between the spokes
    metal.lathe([0, 0, 0], [[rim - 0.004, t - 0.02], [rim + 0.007, t - 0.012], [rim + 0.007, t - 0.005], [rim, t - 0.001], [rim - 0.01, t - 0.005], [rim - 0.016, t - 0.03]], {seg: 24, crease: 40});
    m.slot('barrel', {finish: BARREL}).lathe([0, 0, 0], [[rim - 0.016, t - 0.03], [rim - 0.028, -t * 0.55]], {seg: 24});
    dark.cylinder([0, -t * 0.55, 0], rim - 0.026, 0.004, {seg: 24, edge: 0});
    if (brake) {
        m.slot('disc', {finish: DISC}).cylinder([0, -0.016, 0], rim * 0.68, 0.026, {seg: 24, edge: 0}).cylinder([0, 0.01, 0], rim * 0.36, t - 0.05, {seg: 14, edge: 0});
        m.slot('caliper', {finish: brake.finish}).box([0, -0.03, brake.side * rim * 0.58], [rim * 0.7, 0.075, rim * 0.3], {r: 0.014, seg: 1});
    }
    const face = rim - 0.012, n = 32;
    metal.extrude([0, t - 0.04, 0], Array.from({length: n}, (_, i): P2 => [Math.sin((2 * Math.PI * i) / n) * face, Math.cos((2 * Math.PI * i) / n) * face]), 0.024, {holes: openings(design, face), crease: 50});
    metal.cylinder([0, t - 0.018, 0], rim * 0.2, 0.012, {seg: 20, top: rim * 0.16, edge: 0.003});
    // the emblem on the hub, lying
    m.group({at: [0, t - 0.0065, -rim * 0.05], tilt: -90}, () => emblem(m, [0, 0, 0], rim * 0.12));
    if (design !== 'aero') for (let i = 0; i < 5; i++) dark.cylinder([Math.sin(i * 1.2566 + 0.63) * rim * 0.28, t - 0.018, Math.cos(i * 1.2566 + 0.63) * rim * 0.28], 0.009, 0.006, {seg: 6, edge: 0});
}

function wheels(m: Model, c: CarData, f: Field, design: WheelDesign): void {
    const L = c.length, caliper: Finish = {material: 'lacquer', color: c.caliper ?? '#3b3d40', params: {gloss: 'high'}};
    c.axles.forEach((a, axle) => {
        const {r} = a.tyre, z = L / 2 - a.q, big = r + c.arch.gap + 0.0015;
        for (const side of [1, -1]) {
            // the caliper sits behind the front axle and ahead of the rear one
            m.group({at: [side * (a.track / 2), r, z], roll: side * 90}, () => wheel(m, a.tyre, design, {finish: caliper, side: axle ? 1 : -1}));
            // the dark inside of the arch, from the skin inwards
            const b = new MeshBuilder(), n = 36, start = Math.asin(Math.max(-1, Math.min(1, (c.body.under - r) / big)));
            for (let i = 0; i <= n; i++) {
                const u = start + ((Math.PI - 2 * start) * i) / n, far = archEdge(big, Math.cos(u), Math.sin(u), c.arch.square), q = a.q + Math.cos(u) * far, y = r + Math.sin(u) * far, x = (wideAt(f, c, q, Math.max(y, c.body.under + 0.02)) || c.width / 2 - 0.08) - 0.001;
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
                const u = start + ((Math.PI - 2 * start) * i) / n, far = archEdge(big, Math.cos(u), Math.sin(u), c.arch.square);
                return [side * (c.width / 2 - 0.4), r + Math.sin(u) * far, z - Math.cos(u) * far];
            }), {normal: [side, 0, 0]});
            m.slot('dark', {finish: DARK}).add(b.build());
        }
    });
}

function cabinInside(m: Model, c: CarData): void {
    const z = (q: number): number => c.length / 2 - q, half = c.width / 2, floor = m.slot('dark', {finish: DARK}), trim = m.slot('cabin', {finish: CABIN}), seats = m.slot('seats');
    const from = c.dash.q, first = c.seats[0]!;
    floor.box([0, c.body.under + 0.01, z(c.length / 2)], [2 * half - 0.8, 0.1, c.length - 0.7], {r: 0});
    floor.box([0, c.body.under + 0.005, z((c.axles[0].q + c.axles[1].q) / 2)], [2 * half - 0.2, 0.2, c.axles[1].q - c.axles[0].q - 2 * (c.axles[1].tyre.r + c.arch.gap) - 0.04], {r: 0});
    // the dashboard, from the windscreen's foot to the wheel, with the hood over the dials and a screen in the middle
    const s = curve(c.cabin.screen)(c.dash.y)[0] + 0.06, x = half * 0.42;
    trim.box([0, c.dash.y - 0.3, z((s + from) / 2)], [2 * half - 0.3, 0.3, from - s], {r: 0.06, seg: 3});
    trim.box([x, c.dash.y - 0.03, z(from - 0.13)], [0.38, 0.085, 0.24], {r: 0.035, seg: 1});
    m.slot('housing', {finish: HOUSING}).box([0, c.dash.y - 0.075, z(from + 0.012)], [0.3, 0.15, 0.014], {r: 0.006, seg: 1, tilt: -12});
    // the tunnel between the seats and an armrest on it
    trim.box([0, first.y - 0.14, z((from + first.q) / 2)], [0.22, 0.2, first.q - from + 0.1], {r: 0.03, seg: 1});
    seats.box([0, first.y + 0.06, z(first.q - 0.24)], [0.2, 0.06, 0.34], {r: 0.025, seg: 2});
    m.group({at: [x, c.dash.y - 0.04, z(from + 0.15)], tilt: -24}, () => {
        const w = Array.from({length: 24}, (_, i): V3 => [0.185 * Math.cos((i / 12) * Math.PI), 0.185 * Math.sin((i / 12) * Math.PI), 0]);
        trim.tube(w, 0.016, {closed: true, sides: 8}).box([0, -0.035, -0.012], [0.35, 0.05, 0.024], {r: 0.01, seg: 1}).box([0, -0.17, -0.012], [0.05, 0.16, 0.024], {r: 0.01, seg: 1});
        trim.box([0, -0.07, -0.04], [0.13, 0.12, 0.06], {r: 0.03, seg: 2}).cylinder([0, -0.03, -0.16], 0.035, 0.14, {tilt: 90, seg: 8});
    });
    c.seats.forEach((row, i) => {
        for (const sx of row.bench ? [0] : [-x, x]) {
            const w = row.bench ? 2 * half - 0.5 : 0.5, heads = row.bench ? [-w * 0.32, 0, w * 0.32] : [0];
            seats.box([sx, row.y - 0.17, z(row.q - 0.27)], [w, 0.17, 0.52], {r: 0.05, seg: 1});
            // the bolsters at the cushion's sides
            for (const e of [-1, 1]) seats.box([sx + e * (w / 2 - 0.04), row.y - 0.1, z(row.q - 0.27)], [0.08, 0.13, 0.46], {r: 0.035, seg: 1});
            m.group({at: [sx, row.y - 0.05, z(row.q)], tilt: 18}, () => {
                seats.box([0, 0, 0], [w * 0.96, row.back * 0.66, 0.13], {r: 0.05, seg: 1});
                seats.box([0, row.back * 0.5, 0.004], [w * (row.bench ? 0.94 : 0.84), row.back * 0.5, 0.11], {r: 0.05, seg: 1});
                if (!row.bench) for (const e of [-1, 1]) seats.box([e * (w / 2 - 0.05), 0.06, -0.035], [0.08, row.back * 0.6, 0.1], {r: 0.035, seg: 1});
                for (const h of heads) {
                    seats.box([h, row.back + 0.045, 0.012], [0.25, 0.17, 0.1], {r: 0.045, seg: 1});
                    for (const e of [-0.05, 0.05]) floor.cylinder([h + e, row.back - 0.02, 0.012], 0.006, 0.08, {seg: 6, edge: 0});
                }
            });
        }
        // behind the last row the boot is covered
        const end = curve(c.cabin.back)(row.y + row.back * 0.7)[0] - 0.12;
        if (i === c.seats.length - 1 && end - row.q > 0.3) floor.box([0, row.y + row.back * 0.7, z((row.q + 0.16 + end) / 2)], [2 * half - 0.42, 0.02, end - row.q - 0.16], {r: 0});
    });
}

/**
 * Our own emblem: half a slice of lemon, its rind above and five segments under it, bright on a dark ground. It belongs to no
 * maker; `r` is its radius, and it stands on its straight edge, facing the front.
 */
function emblem(m: Model, at: V3, r: number, pose: {tilt?: number; turn?: number} = {}): void {
    const arc = (radius: number, from: number, to: number, n: number): P2[] => Array.from({length: n + 1}, (_, i): P2 => {
        const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
        return [Math.cos(a) * radius, Math.sin(a) * radius];
    });
    m.group({at, ...pose}, () => {
        m.slot('housing', {finish: HOUSING}).extrude([0, 0, 0], arc(r, 0, 180, 14), 0.004, {axis: 'z'});
        const bright = m.slot('mirror', {finish: MIRROR});
        bright.extrude([0, 0, 0.003], [...arc(r, 0, 180, 14), ...arc(r * 0.84, 180, 0, 14)], 0.004, {axis: 'z'});
        for (let i = 0; i < 5; i++) bright.extrude([0, 0, 0.003], [[Math.cos(((18 + i * 36) * Math.PI) / 180) * r * 0.1, r * 0.06 + Math.sin(((18 + i * 36) * Math.PI) / 180) * r * 0.1], ...arc(r * 0.74, i * 36 + 5, i * 36 + 31, 3).map(([x, y]): P2 => [x, y + r * 0.03])], 0.004, {axis: 'z'});
    });
}

/** Two wipers at rest on the windscreen, and one on the rear window where the car has it. */
function wipers(m: Model, c: CarData, cabin: Field): void {
    const k = c.cabin, L = c.length, side = curve(k.side), taper = curve(k.taper), arm = m.slot('dark', {finish: DARK});
    const one = (which: 'screen' | 'back', from: number, to: number): void => {
        const line = curve(k[which]), p = k.panes[which], s = which === 'screen' ? 1 : -1, wide = side(p.low)[0] - taper(line(p.low)[0])[0] - p.side;
        /** on the glass, lifted off it */
        const on = (x: number, y: number, lift: number): {p: V3; n: V3} => {
            const q = line(y)[0], a = leave(cabin, [x * wide, y, q + s * 0.5], [x * wide, y, q - s * 0.7]), n = normalAt(cabin, a);
            return {p: [a[0] + n[0] * lift, a[1] + n[1] * lift, L / 2 - a[2] - n[2] * lift], n: [n[0], n[1], -n[2]]};
        };
        const y = p.low + 0.03, blade = Array.from({length: 7}, (_, i) => on(from + ((to - from) * i) / 6, y + 0.012 * Math.sin((Math.PI * i) / 6), 0.02));
        arm.bar(blade.map(v => v.p), 0.012, 0.03, {up: blade[0]!.n, r: 0.004});
        arm.tube([on(from + 0.02, p.low - 0.012, 0.012).p, on(from + (to - from) * 0.3, y - 0.01, 0.04).p, on(from + (to - from) * 0.55, y, 0.045).p], 0.007, {sides: 6});
        arm.sphere(on(from + 0.02, p.low - 0.012, 0).p, 0.02, {seg: 8});
    };
    one('screen', -0.04, 0.78);
    one('screen', -0.94, -0.2);
    if (c.rearWiper) one('back', -0.03, 0.5);
}

/** How far behind the car's end a plate has to be so that no part of it is in the body. */
function plateAt(f: Field, L: number, y: number, end: number): number {
    const back = (v: number): number => { const q = leave(f, [0, v, L / 2], [0, v, end > 0 ? -0.1 : L + 0.1])[2]; return end > 0 ? q : L - q; };
    return Math.max(0, Math.min(...[0, 0.03, 0.055, 0.08, 0.11].map(d => back(y + d))) - PLATE);
}

/** The body of a car at its own size, with all that is fixed to it. */
function shell(c: CarData, open = false, drive: Drive = 'fuel'): {parts: ItemPart[]; body: Field} {
    const L = c.length, m = new Model(), {body, cabin, pieces, lining, keep, frame, tub} = skin(c, open, drive);
    const by = new Map<CutSlot, Sewn>();
    for (const p of pieces) {
        let b = by.get(p.slot);
        if (!b) by.set(p.slot, b = new Sewn());
        both(b, L, p.c, false, p.side);
    }
    for (const [slot, b] of by) {
        const fixed = FIXED[slot];
        if (fixed) m.slot(slot, slot === 'lens' ? {finish: fixed, glass: true} : {finish: fixed}).add(b.mesh.build());
        else m.slot(slot, slot === 'glass' ? {glass: true} : {}).add(b.mesh.build());
    }
    // what one sees of the skin from inside: dark, a little further in, and open where the windows are
    const inner = new Sewn(), glazed = regionsOf(c).filter(r => r.of === 'cabin' && r.slot === 'glass').map((r): Region => ({of: r.of, on: r.on, slot: 'none', ...(r.shape ? {shape: r.shape} : {}), ...(r.r ? {r: r.r} : {})}));
    const q0 = c.cabin.screen[0]![1], q1 = c.cabin.back[0]![1], floor = c.seats[0]!.y - 0.1;
    const seen = [(p: V3[]) => keep[0]!(p) && p.every(q => q[1] > floor && q[2] > q0 && q[2] < q1 && q[0] > 0.3), keep[1]!];
    // a windscreen that stands alone is a frame one can see the thickness of
    const thick = frame ? 0.05 : 0.03;
    lining.forEach((n, i) => {
        let all = cut(n, i ? glazed : tub.slice(1), L, seen[i]!);
        if (i && frame) {
            // what stands of an open car's cabin is as thick as skin and lining are apart, and closed along its edge
            const cutOff = part(all, frame), rim = new Sewn();
            all = cutOff.in;
            for (const [a, b] of cutOff.edge) {
                const far = (q: {p: V3; n: V3}): {p: V3; n: V3} => ({p: [q.p[0] - q.n[0] * thick, q.p[1] - q.n[1] * thick, q.p[2] - q.n[2] * thick], n: q.n});
                // seen from both sides; a piece runs clockwise seen from outside, as the net's do
                const fa = far(a), fb = far(b), u = [b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]], v = [fa.p[0] - a.p[0], fa.p[1] - a.p[1], fa.p[2] - a.p[2]];
                const n: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n) || 1, out: V3 = [-n[0] / l, -n[1] / l, -n[2] / l], back: V3 = [n[0] / l, n[1] / l, n[2] / l];
                both(rim, L, [a, b, fb, fa].map(q => ({p: q.p, n: out})));
                both(rim, L, [fa, fb, b, a].map(q => ({p: q.p, n: back})));
            }
            m.slot('trim').add(rim.mesh.build());
        }
        const deep = i ? thick : 0.03;
        for (const p of all) both(inner, L, p.c.map(q => ({p: [Math.max(0, q.p[0] - q.n[0] * deep), q.p[1] - q.n[1] * deep, q.p[2] - q.n[2] * deep] as V3, n: [-q.n[0], -q.n[1], -q.n[2]] as V3})), true);
    });
    m.slot('dark', {finish: DARK}).add(inner.mesh.build());

    cabinInside(m, c);
    wipers(m, c, cabin);

    const [mw, mh, md] = c.mirror.size, z = L / 2 - c.mirror.q, x = c.mirrors / 2 - mw / 2, foot = wideAt(cabin, c, c.mirror.q, c.mirror.y) || wideAt(body, c, c.mirror.q, c.mirror.y) || c.width / 2 - 0.1;
    for (const a of [-1, 1]) {
        m.slot('paint').box([a * x, c.mirror.y, z], [mw, mh, md], {r: Math.min(mh, md) * 0.42, seg: 4, turn: a * 8});
        m.slot('mirror', {finish: MIRROR}).extrude([a * x, c.mirror.y + mh * 0.18, z - md / 2 - 0.002], rectOutline(mw * 0.8, mh * 0.68, mh * 0.2).map(([u, v]): P2 => [u, v + mh * 0.32]), 0.005, {axis: 'z', turn: a * 8});
        m.slot('trim').box([a * (foot + x) / 2, c.mirror.y - 0.012, z + 0.01], [Math.max(0.04, x - foot + 0.06), 0.035, 0.07], {r: 0.012, seg: 1});
        for (const d of c.doors) {
            const [q, y] = d.handle, w = wideAt(body, c, q, y);
            if (w) m.slot('paint').box([a * (w + 0.003), y - 0.012, L / 2 - q], [0.02, 0.024, 0.19], {r: 0.009, seg: 2});
        }
        if (c.rails) {
            const {from, to, x: rx} = c.rails, on = (q: number, up: number): V3 => {
                const p = leave(cabin, [rx, c.cabin.side[0]![0] + 0.2, q], [rx, c.height + 0.1, q]);
                return [a * rx, p[1] + up, L / 2 - q];
            };
            m.slot('bright').bar(Array.from({length: 13}, (_, i) => on(from + ((to - from) * i) / 12, i % 12 ? 0.028 : 0.002)), 0.032, 0.024, {r: 0.008});
        }
    }
    for (const [y, end] of [[c.plates.front, 1], [c.plates.rear, -1]] as const) {
        m.slot('plate').box([0, y, end * (L / 2 - PLATE / 2 - plateAt(body, L, y, end))], [0.52, 0.11, PLATE], {r: 0.004, seg: 1});
    }
    for (const [y, end] of [[c.badge?.front, 1], [c.badge?.rear, -1]] as const) {
        if (y === undefined) continue;
        // on the skin, leaning as it leans there; its ground lies on it
        const p = leave(body, [0, y, L / 2], [0, y, end > 0 ? -0.1 : L + 0.1]), n = normalAt(body, p);
        emblem(m, [0, y + n[1] * 0.004, L / 2 - p[2] - n[2] * 0.004], 0.05, {tilt: Math.atan2(n[1], Math.abs(n[2])) * (180 / Math.PI), turn: end > 0 ? 0 : 180});
    }
    if (c.exhaust && drive !== 'electric') for (const x of c.exhaust.x) {
        const {y, r} = c.exhaust, end = leave(body, [x, Math.max(y, c.body.under + 0.04), L - 0.7], [x, Math.max(y, c.body.under + 0.04), L + 0.1])[2] + 0.012;
        m.group({at: [x, y, L / 2 - end + 0.14], tilt: 90}, () => {
            m.slot('mirror', {finish: MIRROR}).lathe([0, 0, 0], [[r, 0], [r, 0.134], [r - 0.002, 0.14], [r - 0.005, 0.138]], {seg: 16});
            m.slot('dark', {finish: DARK}).lathe([0, 0, 0], [[r - 0.005, 0.138], [r - 0.005, 0.02], [0, 0.02]], {seg: 16});
        });
    }
    if (c.awning) {
        // where the roof turns down to the side, on the right: the side of the sliding door
        const {from, to} = c.awning, y = c.height - 0.1, q = (from + to) / 2, x = leave(cabin, [0, y, q], [c.width / 2 + 0.2, y, q])[0];
        m.slot('rims').box([-(x + 0.035), y - 0.05, L / 2 - q], [0.09, 0.1, to - from], {r: 0.03, seg: 2});
        m.slot('trim').box([-(x + 0.035), y - 0.045, L / 2 - from + 0.01], [0.1, 0.09, 0.03], {r: 0.02, seg: 1}).box([-(x + 0.035), y - 0.045, L / 2 - to - 0.01], [0.1, 0.09, 0.03], {r: 0.02, seg: 1});
    }
    if (c.spare !== undefined) {
        // the spare wheel on the tail door: the body ends where it begins
        const tyre = c.axles[1].tyre, spare = new Model();
        spare.group({at: [0, c.spare, -L / 2 + tyre.w / 2], tilt: 90}, () => wheel(spare, tyre, c.rim.design));
        for (const p of spare.parts()) m.slot(p.slot === 'rubber' ? 'spare' : p.slot, p.slot === 'rubber' ? {finish: plain('rubber', '#242526')} : p.finish ? {finish: p.finish} : {}).add(p.mesh);
    }
    if (c.fin !== undefined) {
        const y = leave(cabin, [0, c.cabin.side[0]![0] + 0.2, c.fin], [0, c.height + 0.1, c.fin])[1];
        m.slot('paint').extrude([0, y - 0.006, L / 2 - c.fin], [[0.085, 0], [-0.08, 0], [-0.08, 0.026], [-0.05, 0.042], [-0.01, 0.036], [0.05, 0.014]], 0.036, {axis: 'x', r: 0.005, seg: 1});
    }
    return {parts: m.parts(), body};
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
const cm = (v: number): number => Math.round(v * 100) / 100, mm = (v: number): number => Math.round(v * 1000) / 1000 + 0;
/** The middle of a flap on the skin and which way the skin looks there, as the item has it. */
function onSkin(c: CarData, f: Flap): Card['ports']['electric'] {
    const body = bodyField(c), side = f.side === 'left' ? 1 : -1, p = leave(body, [0.4, f.y, f.q], [c.width / 2 + 0.1, f.y, f.q]), n = normalAt(body, p);
    return [side * mm(p[0]), mm(p[1]), mm(c.length / 2 - p[2]), side * mm(n[0]), mm(n[1]), mm(-n[2])];
}
/** What the catalogue knows of a car before its shape is there. */
export function cardOf(c: CarData): Card {
    const marks = [c.rim.dark ? 'dark' as const : null, c.bright === 'chrome' ? 'chrome' as const : null, c.open ? 'open' as const : null, c.electric === 'only' ? 'electric' as const : null].filter(m => m !== null);
    return {
        id: c.id, name: c.name, keywords: c.keywords, length: c.length, width: c.width, mirrors: c.mirrors, height: c.height,
        wheelbase: cm(c.axles[1].q - c.axles[0].q), door: cm(c.doors[0]!.to - c.doors[0]!.from), paint: c.paint, wheels: c.rim.design,
        ports: {electric: onSkin(c, c.filler), hybrid: onSkin(c, c.port)}, ...(marks.length ? {marks} : {}),
    };
}
/** The catalogue's entry of a car with its shape. */
export function carType(c: CarData): ItemType {
    // a car has one size: its body is built once, when it is first asked for, and each kind of wheels once
    const bodies = new Map<string, ReturnType<typeof shell>>(), sets = new Map<string, ItemPart[]>();
    let paths: PlanPath[] | undefined;
    return carEntry(cardOf(c), {
        build: (design, open, drive) => {
            const form = `${open}|${drive}`, key = `${design}|${form}`;
            let all = sets.get(key);
            if (!all) {
                let body = bodies.get(form);
                if (!body) bodies.set(form, body = shell(c, open, drive));
                const m = new Model();
                wheels(m, c, body.body, design);
                sets.set(key, all = [...body.parts, ...m.parts()]);
            }
            return all;
        },
        symbol: () => paths ??= symbol(c),
    });
}

// Trees, shrubs, flowers and house plants, all grown from code: the seed gives every one its own shape.
// A crown = lumpy balls at the ends of the branches (so that one does not look through) covered with sprays of leaves.
import type {Finish} from '../../model/types.ts';
import {MeshBuilder, norm3, type MeshData, type V3} from '../../geom/mesh.ts';
import {Model, Plan, ellipsePath, linePath, plain, polyPath, rectPath, wood} from '../kit/index.ts';
import type {P2} from '../kit/index.ts';
import {candleScale, choosePerches, flamesOf, treeCandles, type Perch} from '../kit/tree-candles.ts';
import {blade, bloom, core, direction, limb, mix3, perennial, random, spike, spray, spread, stalk, type FlowerKind, type Rnd} from '../kit/plants.ts';
import {CANDLES, CANDLE_LIGHT} from '../types.ts';
import type {ItemPart, ItemSize, ItemType, ParamSpec, PlanPath, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const leaf = (color: string, kind = 'small'): Finish => ({material: 'foliage', color, params: {leaf: kind}});
const matt = (color: string): Finish => ({material: 'paint', color});
const bark = (color: string): Finish => ({material: 'bark', color});
const LEAVES = (color: string, kind?: string): SlotSpec => slot('leaves', 'Laub', 'Leaves', leaf(color, kind));
const TRUNK = (color: string): SlotSpec => slot('trunk', 'Stamm', 'Trunk', bark(color));
const POT = (f: Finish = matt('#b5714e')): SlotSpec => slot('pot', 'Topf', 'Pot', f);
const SOIL = slot('soil', 'Erde', 'Soil', {material: 'soil'});
const SEED: ParamSpec = {id: 'seed', label: {de: 'Wuchs', en: 'Shape'}, type: 'number', default: 1, min: 1, max: 99, step: 1, unit: ''};
const share = (id: string, de: string, en: string, def: number, min: number, max: number): ParamSpec => ({id, label: {de, en}, type: 'number', default: def, min, max, step: 0.05, unit: ''});
const DENSITY = share('density', 'Dichte', 'Density', 0.8, 0.3, 1);

// ---- putting a plant together ----

/** Where the triangles of a plant go, by slot. Everything but wood and pots is seen from both sides. */
type Grow = Record<string, MeshBuilder>;
const HARD = new Set(['trunk', 'pot', 'soil']);

/** Whatever has grown is brought to exactly the size asked for: from `y0` up to the top, over the whole width and depth. `hang` adds what has a size of its own. */
function grown(size: ItemSize, y0: number, make: (at: (slot: string) => MeshBuilder) => void, pot?: Model, narrow = 1, hang?: (fit: (p: V3) => V3, parts: ItemPart[]) => ItemPart[]): ItemPart[] {
    const all: Grow = {};
    make(s => all[s] ??= new MeshBuilder());
    const parts = Object.entries(all).filter(([, b]) => !b.empty).map(([s, b]) => ({slot: s, mesh: b.build()}));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) for (let i = 0; i < p.mesh.positions.length; i++) {
        lo[i % 3] = Math.min(lo[i % 3]!, p.mesh.positions[i]!);
        hi[i % 3] = Math.max(hi[i % 3]!, p.mesh.positions[i]!);
    }
    const k = [(size.w * narrow) / (hi[0]! - lo[0]!), (size.h - y0) / hi[1]!, (size.d * narrow) / (hi[2]! - lo[2]!)], mid = [(lo[0]! + hi[0]!) / 2, 0, (lo[2]! + hi[2]!) / 2];
    const place = (p: V3): V3 => [(p[0] - mid[0]!) * k[0]!, y0 + Math.max(0, p[1]) * k[1]!, (p[2] - mid[2]!) * k[2]!];
    const fit = (m: MeshData): MeshData => ({...m, positions: m.positions.map((v, i) => (i % 3 === 1 ? y0 + Math.max(0, v) * k[1]! : (v - mid[i % 3]!) * k[i % 3]!))});
    const out = [...(pot?.parts() ?? []), ...parts.map((p): ItemPart => ({slot: p.slot, mesh: fit(p.mesh), ...(HARD.has(p.slot) ? {} : {doubleSided: true})}))];
    return hang?.(place, out) ?? out;
}
const seedOf = (p: Params): Rnd => random(Number(p.seed ?? 1) * 17 + 3);
const lift = (n: V3, by: number): V3 => norm3([n[0], n[1] + by, n[2]]);

interface Ball { at: V3; r: V3 }
/** Sprays over some balls, evenly; what lies deep inside another ball is left out. `hang` lets them droop. */
function cover(b: MeshBuilder, r: Rnd, balls: readonly Ball[], centre: V3, count: number, size: number, o: {tips?: number; hang?: number; second?: MeshBuilder; share?: number} = {}): void {
    const areas = balls.map(x => x.r[0] * x.r[1] + x.r[0] * x.r[2] + x.r[1] * x.r[2]), all = areas.reduce((s, a) => s + a, 0);
    balls.forEach((ball, k) => {
        core(b, r, ball.at, [ball.r[0] * 0.9, ball.r[1] * 0.9, ball.r[2] * 0.9], 9, 6);
        const n = Math.round((count * areas[k]!) / all), turn = r() * 6;
        for (let i = 0; i < n; i++) {
            const d = direction(i, n, -1, turn), stands = r() < 0.55, out = stands ? 0.9 + r() * 0.12 : 0.88 + r() * 0.12, at: V3 = [ball.at[0] + d[0] * ball.r[0] * out, ball.at[1] + d[1] * ball.r[1] * out, ball.at[2] + d[2] * ball.r[2] * out];
            if (balls.some((x, j) => j !== k && Math.hypot((at[0] - x.at[0]) / x.r[0], (at[1] - x.at[1]) / x.r[1], (at[2] - x.at[2]) / x.r[2]) < 0.8)) continue;
            // the light sees the whole crown and the ball, not the single leaf
            const whole = norm3([at[0] - centre[0], at[1] - centre[1], at[2] - centre[2]]), soft = lift(norm3(mix3(d, whole, 0.28)), 0.14);
            // some lie on the crown, the others stand out of it: they make its outline
            const wild = stands ? 2.6 : 0.8, lean = norm3([d[0] + (r() - 0.5) * wild, d[1] + (r() - 0.5) * wild + 0.25 - (o.hang ?? 0), d[2] + (r() - 0.5) * wild]);
            const to = o.second && r() < (o.share ?? 0) * Math.max(0, 0.35 + 0.75 * d[1] + 0.35 * whole[1]) ? o.second : b;
            spray(to, r, at, lean, spread(r, size * 1.15, 0.28), soft, o.tips ?? 3);
        }
    });
}
/** A bent way from a to b. */
function bent(r: Rnd, a: V3, b: V3, by: number, n = 3): V3[] {
    return Array.from({length: n + 1}, (_, i) => {
        const t = i / n, w = Math.sin(t * Math.PI) * by, p = mix3(a, b, t);
        return i && i < n ? [p[0] + (r() - 0.5) * w * 2, p[1] + w * 0.4, p[2] + (r() - 0.5) * w * 2] : p;
    });
}

interface Crown {
    /** where the crown begins, as a share of the height */
    from: number;
    balls: number;
    /** size of the balls ÷ of the crown */
    ball: number;
    trunk: number;
    sprays: number; spray: number;
    hang?: number;
    /** 0 = as an egg, 1 = widest at the top */
    top?: number;
    fruit?: {count: number; radius: number};
    blossom?: number;
}
/** A tree with a round crown on a trunk that forks. Drawn 1 high, then brought to size. */
function broadleaf(size: ItemSize, p: Params, c: Crown): ItemPart[] {
    const r = seedOf(p), {w, d, h} = size, from = Number(p.trunk ?? c.from), R: V3 = [w / 2, (h * (1 - from)) / 2, d / 2], mid: V3 = [0, h * from + R[1], 0], dense = Number(p.density ?? 0.8);
    return grown(size, 0, at => {
        const trunk = at('trunk'), leaves = at('leaves'), n = c.balls, balls: Ball[] = [];
        for (let i = 0; i < n; i++) {
            const dir = direction(i, n, -0.62, r() * 0.7), k = 1 - c.ball, up = dir[1] * (1 - 0.15 * r()), wide = 1 + (c.top ?? 0) * up * 0.4 - (1 - (c.top ?? 0)) * Math.max(0, up) * 0.12, s = spread(r, c.ball, 0.16);
            balls.push({at: [mid[0] + dir[0] * R[0] * k * wide, mid[1] + up * R[1] * k, mid[2] + dir[2] * R[2] * k * wide], r: [R[0] * s, R[1] * s * 1.02, R[2] * s]});
        }
        balls.push({at: [mid[0], mid[1] + R[1] * 0.08, mid[2]], r: [R[0] * 0.56, R[1] * 0.6, R[2] * 0.56]});
        const t = c.trunk * h, fork: V3 = [(r() - 0.5) * w * 0.06, h * from * 0.92, (r() - 0.5) * d * 0.06];
        limb(trunk, [[0, -0.02, 0], [fork[0] * 0.1, h * 0.03, 0], [fork[0] * 0.5 + (r() - 0.5) * t, h * from * 0.5, fork[2] * 0.5], fork, [fork[0] * 1.4, h * (from + (1 - from) * 0.45), fork[2] * 1.4]], t, t * 0.42, 8);
        limb(trunk, [[0, -0.02, 0], [0, h * 0.05, 0]], t * 1.45, t * 0.7, 8);
        balls.slice(0, n).forEach((b, i) => { if (i % 2 === 0 || b.at[1] < mid[1]) limb(trunk, bent(r, [fork[0], fork[1] - h * 0.02 * (i % 3), fork[2]], b.at, w * 0.05), t * 0.5, t * 0.14, 5); });
        cover(leaves, r, balls, mid, c.sprays * (0.35 + 0.8 * dense), Math.min(w, d) * c.spray * (1.12 - 0.15 * dense), {
            hang: c.hang, ...(c.blossom && p.season !== 'summer' ? {second: at('blossom'), share: c.blossom} : {second: at('young'), share: 0.62}),
        });
        if (c.fruit && p.fruit !== false) {
            for (let i = 0; i < c.fruit.count; i++) {
                const b = balls[Math.floor(r() * n)]!, dir = direction(i, c.fruit.count, -0.8), a: V3 = [b.at[0] + dir[0] * b.r[0] * 1.03, b.at[1] + dir[1] * b.r[1] * 1.03, b.at[2] + dir[2] * b.r[2] * 1.03];
                core(at('fruit'), r, a, [c.fruit.radius, c.fruit.radius, c.fruit.radius], 5, 3);
            }
        }
    });
}

/** The plan shows the candles where they are, and asks at every change of the drawing: a tree is not grown anew for that. */
const candlePlaces = new Map<string, V3[]>();
const candleKey = (s: ItemSize, p: Params): string => [s.w, s.d, s.h, p.seed, p.density, p.trunk, p.candles].join();
/** Spruce, fir, column: whorls of drooping boughs around a straight trunk. */
function conifer(size: ItemSize, p: Params, o: {from: number; droop: number; rows: number; column?: boolean}): ItemPart[] {
    const r = seedOf(p), {w, h} = size, from = Number(p.trunk ?? o.from), dense = Number(p.density ?? 0.8), rows = Math.round(o.rows * (0.75 + 0.35 * dense)), perches: Perch[] = [];
    return grown(size, 0, at => {
        const leaves = at('leaves'), young = at('young'), y0 = h * from, H = h - y0;
        limb(at('trunk'), [[0, -0.02, 0], [0, h * 0.4, 0], [0, h * 0.96, 0]], h * 0.018, h * 0.004, 7);
        const wide = (t: number): number => (o.column ? (w / 2) * Math.min(1, Math.sin(Math.min(1, t * 1.06) * Math.PI) ** 0.42) : (w / 2) * ((1 - t) ** 0.88 * 0.97 + 0.03) * Math.min(1, 0.72 + t * 4));
        // the dark inside
        const ring: number[][] = [];
        for (let k = 0; k <= 7; k++) {
            const t = k / 7, q = wide(Math.min(0.99, t)) * (k === 7 ? 0.05 : 0.62);
            ring.push(Array.from({length: 9}, (_, i) => { const a = (i / 8) * 6.2832; return leaves.vertex([Math.cos(a) * q, y0 + H * t * 0.97, Math.sin(a) * q], norm3([Math.cos(a), 0.3, Math.sin(a)]), (i / 8) * 6.28 * q, H * t); }));
        }
        for (let k = 0; k < 7; k++) for (let i = 0; i < 8; i++) {
            const [a, b, c, d] = [ring[k]![i]!, ring[k]![i + 1]!, ring[k + 1]![i + 1]!, ring[k + 1]![i]!];
            leaves.triangle(a, c, b);
            leaves.triangle(a, d, c);
        }
        for (let k = 0; k < rows; k++) {
            const t = o.column ? (k + 0.3) / rows : 1 - ((rows - k) / rows) ** 1.12, q = wide(t), step = H / rows, n = Math.max(4, Math.round((o.column ? 11 : 6 + 11 * (1 - t)) * (0.6 + 0.5 * dense)));
            for (let i = 0; i < n; i++) {
                const a = (i / n) * 6.283 + k * 1.1 + r() * 0.3, c = Math.cos(a), s = Math.sin(a), l = spread(r, q, o.column ? 0.1 : 0.2), y = y0 + H * t * 0.97 + step * (o.column ? 0.2 : 0.95) * (r() - 0.5);
                const soft = norm3([c, 0.5, s]);
                if (o.column) {
                    spray(r() < 0.3 ? young : leaves, r, [c * l * 0.95, y, s * l * 0.95], norm3([c, 0.35 + (r() - 0.5) * 0.6, s]), w * 0.42, soft, 3);
                    continue;
                }
                // a bough: a long leaf-shaped sheet, folded along its spine, whose edge is fringed
                const b = r() < 0.28 ? young : leaves, half = Math.min(q * 0.38, step * 1.3) * (0.7 + 0.5 * r()) + 0.03, drop = l * o.droop, fold = half * 0.35, inner = l * 0.18;
                const P = (x: number, z: number, dy: number): V3 => [c * x - s * z, y - drop * ((x / l) ** 1.6) + dy, s * x + c * z];
                const V = (x: number, z: number, dy: number): number => b.vertex(P(x, z, dy), norm3(mix3(soft, [-s * z / half, 0.6, (c * z) / half], 0.3)), x, z);
                // the spine is straight from 0.6 to 1 of the bough: a candle there stands on it, neither above nor in it
                const s0 = P(l * 0.6, 0, 0), s1 = P(l, 0, 0);
                if (t < 0.95) for (const f of [0.92, 0.82, 0.72]) perches.push({at: mix3(s0, s1, (f - 0.6) / 0.4), bough: k * 100 + i, out: Math.min(1, (l * f) / (q * 1.1))});
                const spine = [V(inner, 0, 0), V(l * 0.6, 0, 0), V(l, 0, 0)] as const;
                for (const g of [-1, 1]) {
                    const e = [V(l * 0.3, g * half * 0.75, -fold), V(l * 0.42, g * half * 0.55, -fold * 0.6), V(l * 0.6, g * half, -fold * 1.2), V(l * 0.72, g * half * 0.5, -fold * 0.6), V(l * 0.88, g * half * 0.55, -fold)] as const;
                    const f = (x: number, m: number, z: number): void => { if (g < 0) b.triangle(x, m, z); else b.triangle(x, z, m); };
                    f(spine[0], spine[1], e[0]); f(e[0], spine[1], e[1]); f(e[1], spine[1], e[2]); f(e[2], spine[1], e[3]); f(e[3], spine[1], spine[2]); f(e[3], spine[2], e[4]);
                }
            }
        }
        for (let i = 0; i < 4; i++) blade(young, [0, h * 0.93, 0], i * 1.57, 12, h * 0.07, h * 0.02, 5, 2);
    }, undefined, 1, (fit, parts) => {
        const count = Math.round(Number(p.candles ?? 0));
        if (count < 1) return parts;
        const green = parts.filter(x => x.slot !== 'trunk').map(x => x.mesh), places = choosePerches(perches.map(x => ({...x, at: fit(x.at)})), count, green, size);
        candlePlaces.set(candleKey(size, p), places);
        const gleam = {at: flamesOf(places, size), reach: 0.127 * candleScale(size.h)};
        return [...parts.map(x => (x.slot === 'trunk' ? x : {...x, gleam})), ...treeCandles(places, size)];
    });
}

/** A feathered palm leaf along an arc. */
function frond(b: MeshBuilder, r: Rnd, at: V3, yaw: number, lean: number, length: number, width: number, bend: number, pairs = 9): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), rad = Math.PI / 180, step = length / pairs;
    let q = at;
    for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1), a = (lean + bend * t) * rad, dir: V3 = [Math.sin(a) * c, Math.cos(a), Math.sin(a) * s], next: V3 = [q[0] + dir[0] * step, q[1] + dir[1] * step, q[2] + dir[2] * step];
        const up = norm3([-Math.cos(a) * c, Math.sin(a) + 0.25, -Math.cos(a) * s]);
        if (t > 0.12) for (const g of [-1, 1]) {
            const l = width * Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI) ** 0.6 * spread(r, 1, 0.08), tip: V3 = [q[0] - s * g * l + dir[0] * l * 0.55, q[1] + dir[1] * l * 0.55 - l * 0.45, q[2] + c * g * l + dir[2] * l * 0.55];
            const [i0, i1, i2] = [b.vertex(q, up, 0, 0), b.vertex([q[0] + dir[0] * step * 0.62, q[1] + dir[1] * step * 0.62, q[2] + dir[2] * step * 0.62], up, step, 0), b.vertex(tip, up, step, l)];
            if (g > 0) b.triangle(i0, i2, i1); else b.triangle(i0, i1, i2);
        }
        const w = 0.02 * length * (1 - t * 0.8) * 0.5, v = [b.vertex([q[0] + s * w, q[1], q[2] - c * w], up), b.vertex([q[0] - s * w, q[1], q[2] + c * w], up, 0, 2 * w), b.vertex(next, up, step, w)] as const;
        b.triangle(v[0], v[1], v[2]);
        q = next;
    }
}

// ---- shrubs, flowers, pots ----

/** A bush: some balls close to the ground. */
function bush(size: ItemSize, p: Params, o: {balls: number; sprays: number; spray: number; blossom?: number; flowers?: number; even?: boolean}): ItemPart[] {
    const r = seedOf(p), {w, d, h} = size, dense = Number(p.density ?? 0.8);
    return grown(size, 0, at => {
        const balls: Ball[] = o.even ? [{at: [0, h * 0.5, 0], r: [w / 2, h * 0.52, d / 2]}] : Array.from({length: o.balls}, (_, i): Ball => {
            const a = i * 2.4 + r(), q = 0.52 * Math.sqrt((i + 0.3) / o.balls), s = spread(r, 0.52, 0.18), top = h * (1 - 0.45 * q) * spread(r, 0.92, 0.1);
            return {at: [Math.cos(a) * q * w * 0.5, top * 0.52, Math.sin(a) * q * d * 0.5], r: [w * 0.5 * s * 1.15, top * 0.5, d * 0.5 * s * 1.15]};
        });
        const some = o.blossom && p.bloom !== false;
        cover(at('leaves'), r, balls, [0, h * 0.4, 0], o.sprays * (0.4 + 0.75 * dense), Math.min(w, d, h * 1.4) * o.spray, some ? {second: at('blossom'), share: o.blossom!} : {second: at('young'), share: o.even ? 0.1 : 0.25});
        if (o.flowers && p.bloom !== false) for (let i = 0; i < o.flowers; i++) {
            const b = balls[i % balls.length]!, n = direction(i, o.flowers, -0.25), a: V3 = [b.at[0] + n[0] * b.r[0] * 1.02, b.at[1] + n[1] * b.r[1] * 1.02, b.at[2] + n[2] * b.r[2] * 1.02], s = Math.min(w, h) * 0.1;
            core(at('blossom'), r, a, [s, s * 0.72, s], 7, 4);
        }
    });
}
/** Several perennials close together. */
function clump(size: ItemSize, p: Params, kind: FlowerKind, o: {plants: number; leaves?: number; heads?: number; width: number; head?: number}): ItemPart[] {
    const r = seedOf(p), {w, d, h} = size;
    return grown(size, 0, at => {
        for (let i = 0; i < o.plants; i++) {
            const a = i * 2.4, q = o.plants > 1 ? Math.sqrt((i + 0.35) / o.plants) * 0.34 : 0;
            perennial({leaves: at('leaves'), petals: at('blossom'), eye: at('eye')}, r, [Math.cos(a) * w * q, 0, Math.sin(a) * d * q], p.bloom === false ? 'none' : kind, {height: spread(r, h, 0.08), spread: (Math.min(w, d) * 1.1) / Math.sqrt(o.plants), leaves: o.leaves, heads: o.heads, width: o.width, head: o.head});
        }
    });
}
/** The pot: `r` = radius at its rim. */
function pot(m: Model, r: number, h: number, square = false): number {
    if (square) {
        m.slot('pot').box([0, 0, 0], [r * 2, h, r * 2], {r: 0.008});
        m.slot('soil').box([0, h - 0.004, 0], [r * 2 - 0.03, 0.006, r * 2 - 0.03], {r: 0});
        return h;
    }
    m.slot('pot').lathe([0, 0, 0], [[0, 0], [r * 0.7, 0], [r * 0.97, h * 0.82], [r, h * 0.83], [r, h], [r * 0.9, h], [r * 0.88, h * 0.86], [0, h * 0.86]], {seg: 28, crease: 30});
    m.slot('soil').cylinder([0, h * 0.865, 0], r * 0.88, 0.008, {seg: 20});
    return h * 0.87;
}
function potted(size: ItemSize, share_: number, potH: number, make: (at: (slot: string) => MeshBuilder) => void, square = false): ItemPart[] {
    const m = new Model(), y = pot(m, (Math.min(size.w, size.d) / 2) * share_, potH, square);
    return grown(size, y, make, m);
}

// ---- on the plan ----

/** A crown from above: an outline of bows, and some branches. */
export function crownSymbol({w, d}: ItemSize, p: Params, o: {lobes?: number; branches?: number; spiky?: boolean} = {}): PlanPath[] {
    const r = seedOf(p), n = o.lobes ?? 13, pts = Array.from({length: n}, (_, i): P2 => {
        const a = (i / n) * 6.2832, k = 0.9 - 0.05 * r();
        return [Math.cos(a) * (w / 2) * k, Math.sin(a) * (d / 2) * k];
    });
    const plan = new Plan();
    if (o.spiky) plan.body(polyPath(pts.flatMap((q, i): P2[] => { const a = ((i + 0.5) / n) * 6.2832; return [[q[0] * 1.1, q[1] * 1.1], [Math.cos(a) * w * 0.4, Math.sin(a) * d * 0.4]]; })));
    else plan.body(`M${pts[0]!.map(v => v.toFixed(3)).join(' ')}${pts.map((q, i) => {
        const e = pts[(i + 1) % n]!, s = Math.hypot(e[0] - q[0], e[1] - q[1]) * 0.56;
        return `A${s.toFixed(3)} ${s.toFixed(3)} 0 0 1 ${e[0].toFixed(3)} ${e[1].toFixed(3)}`;
    }).join('')}z`);
    const b = o.branches ?? 6;
    for (let i = 0; i < b; i++) { const a = (i / b) * 6.2832 + r() * 0.5, k = 0.28 + 0.12 * r(); plan.line(linePath([0, 0], [Math.cos(a) * w * k, Math.sin(a) * d * k])); }
    if (b) plan.line(ellipsePath(0, 0, Math.min(w, d) * 0.03));
    return plan.paths;
}
const tuft = (size: ItemSize, p: Params): PlanPath[] => crownSymbol(size, p, {lobes: 9, branches: 0});
const pottedSymbol = (k: number, square = false) => (size: ItemSize, p: Params): PlanPath[] => {
    const r = (Math.min(size.w, size.d) / 2) * k;
    return [...crownSymbol(size, p, {lobes: 9, branches: 5}), ...new Plan().line(square ? rectPath(0, 0, r * 2, r * 2) : ellipsePath(0, 0, r)).paths];
};

// ---- the plants ----

const plant = (t: Omit<ItemType, 'category' | 'mount'> & Partial<Pick<ItemType, 'mount'>>): ItemType => ({category: 'plants', mount: 'floor', ...t});
const tree = (id: string, de: string, en: string, size: ItemSize, words: string[], c: Crown, slots: SlotSpec[], more: Partial<ItemType> = {}): ItemType => plant({
    id, name: {de, en}, keywords: ['baum', 'tree', 'garten', ...words], size, min: {w: size.w * 0.4, d: size.d * 0.4, h: size.h * 0.4}, max: {w: size.w * 2.4, d: size.d * 2.4, h: size.h * 2.4},
    params: [SEED, DENSITY, share('trunk', 'Stammhöhe', 'Trunk height', c.from, 0.18, 0.6), ...(c.fruit ? [{id: 'fruit', label: {de: 'Früchte', en: 'Fruit'}, type: 'boolean', default: true} as const] : [])],
    slots, build: (s, p) => broadleaf(s, p, c), symbol: (s, p) => crownSymbol(s, p), ...more,
});
const YOUNG = (color: string, kind?: string): SlotSpec => slot('young', 'Junge Blätter', 'Young leaves', leaf(color, kind));
const BLOOM = (color: string): SlotSpec => slot('blossom', 'Blüten', 'Blossom', matt(color));
const EYE = slot('eye', 'Blütenmitte', 'Flower centre', matt('#cf9f2e'));
const GREEN = (color = '#5f7c3f'): SlotSpec => slot('leaves', 'Blätter', 'Leaves', matt(color));
const BLOOMS: ParamSpec = {id: 'bloom', label: {de: 'Blüht', en: 'In bloom'}, type: 'boolean', default: true};
const minmax = (s: ItemSize, k = 2): Pick<ItemType, 'min' | 'max'> => ({min: {w: s.w / k, d: s.d / k, h: s.h / k}, max: {w: s.w * k, d: s.d * k, h: s.h * k}});

const spruce = (s: ItemSize, p: Params): ItemPart[] => conifer(s, p, {from: 0.06, droop: 0.3, rows: 21});
/** What makes a conifer one that can have candles: how many there are is a parameter, so they are part of the tree and go where it goes. */
const christmas = (candles: number): Pick<ItemType, 'params' | 'slots' | 'build' | 'symbol' | 'light' | 'lamp'> => ({
    params: [SEED, DENSITY, share('trunk', 'Stammhöhe', 'Trunk height', 0.06, 0.02, 0.4), {id: CANDLES, label: {de: 'Kerzen', en: 'Candles'}, type: 'number', default: candles, min: 0, max: 60, step: 1, unit: ''}],
    slots: [LEAVES('#3f5a3a', 'needle'), YOUNG('#557049', 'needle'), TRUNK('#6b4f3e'), slot('candle', 'Kerzen', 'Candles', {material: 'wax', color: '#efe4cb'}), slot('clip', 'Kerzenhalter', 'Candle holders', {material: 'metal', params: {metal: 'brass'}}), slot('flame', 'Flammen', 'Flames', {material: 'plastic', color: '#f3d9a0'})],
    build: spruce,
    symbol: (s, p) => {
        const paths = crownSymbol(s, p, {spiky: true, lobes: 14, branches: 7});
        if (!(Number(p[CANDLES] ?? 0) >= 1)) return paths;
        const key = candleKey(s, p);
        if (!candlePlaces.has(key)) spruce(s, p);
        const r = 0.02 * candleScale(s.h);
        return [...paths, ...new Plan().line(...(candlePlaces.get(key) ?? []).map(q => ellipsePath(q[0], q[2], r))).paths];
    },
    // One light for all: it shines into the room from the middle of the tree, and what the candles do to the boughs is drawn there (`gleam`).
    light: (s, p = {}) => {
        const n = Number(p[CANDLES] ?? 0);
        return n < 1 ? [] : [{position: [0, s.h * 0.45, 0], kind: 'point', power: Math.min(0.5, 0.07 + 0.008 * n), color: CANDLE_LIGHT, diameter: Math.min(s.w, s.d) * 0.4}];
    },
    lamp: {id: CANDLES, slots: ['candle', 'clip', 'flame']},
});

export const plants: ItemType[] = [
    tree('tree-broadleaf', 'Laubbaum', 'Broadleaf tree', {w: 5.5, d: 5.5, h: 7.5}, ['linde', 'ahorn', 'eiche', 'buche', 'laubbaum', 'oak', 'maple', 'beech'],
        {from: 0.26, balls: 8, ball: 0.43, trunk: 0.021, sprays: 880, spray: 0.068}, [LEAVES('#567335'), YOUNG('#7a9548'), TRUNK('#6b5746')],
        {sizes: [{label: 'Klein', size: {w: 3, d: 3, h: 4.5}}, {label: 'Mittel', size: {w: 5.5, d: 5.5, h: 7.5}}, {label: 'Groß', size: {w: 9, d: 9, h: 13}}]}),
    tree('tree-fruit', 'Apfelbaum', 'Apple tree', {w: 3.6, d: 3.6, h: 3.8}, ['obstbaum', 'apfel', 'fruit', 'apple'],
        {from: 0.3, balls: 7, ball: 0.44, trunk: 0.024, sprays: 640, spray: 0.078, top: 0.6, fruit: {count: 34, radius: 0.05}}, [LEAVES('#5f7b3b'), YOUNG('#7f994f'), slot('fruit', 'Früchte', 'Fruit', matt('#b9382c')), TRUNK('#6f5f50')]),
    tree('tree-blossom', 'Zierkirsche', 'Flowering cherry', {w: 4, d: 4, h: 4.5}, ['kirsche', 'kirschblüte', 'blüte', 'magnolie', 'cherry', 'sakura'],
        {from: 0.3, balls: 10, ball: 0.42, trunk: 0.02, sprays: 780, spray: 0.085, top: 0.8, blossom: 0.95}, [slot('leaves', 'Blütenwolken', 'Clouds of blossom', leaf('#d9a3b4')), slot('blossom', 'Helle Blüten', 'Light blossom', leaf('#f0d3dc')), TRUNK('#5c4a42')]),
    tree('tree-birch', 'Birke', 'Birch', {w: 3.6, d: 3.6, h: 9}, ['birke', 'birch'],
        {from: 0.24, balls: 13, ball: 0.36, trunk: 0.011, sprays: 690, spray: 0.115, hang: 0.9}, [LEAVES('#728c43'), YOUNG('#93aa5a'), TRUNK('#d8d4ca')]),
    tree('tree-ball', 'Kugelbaum', 'Globe tree', {w: 2.4, d: 2.4, h: 3.8}, ['kugelahorn', 'kugelrobinie', 'hochstamm', 'globe', 'maple'],
        {from: 0.44, balls: 9, ball: 0.62, trunk: 0.017, sprays: 960, spray: 0.074}, [LEAVES('#4e6e36'), YOUNG('#6d8d47'), TRUNK('#77695b')]),
    tree('tree-maple-red', 'Japanischer Ahorn', 'Japanese maple', {w: 2.6, d: 2.6, h: 2.6}, ['fächerahorn', 'ahorn', 'rot', 'maple', 'acer'],
        {from: 0.2, balls: 10, ball: 0.38, trunk: 0.022, sprays: 700, spray: 0.1,}, [LEAVES('#84352c'), YOUNG('#a5503b'), TRUNK('#6b5746')]),
    plant({
        id: 'tree-spruce', name: {de: 'Fichte', en: 'Spruce'}, keywords: ['nadelbaum', 'tanne', 'weihnachtsbaum', 'fichte', 'conifer', 'fir', 'christmas'], size: {w: 3.8, d: 3.8, h: 8}, ...minmax({w: 3.8, d: 3.8, h: 8}),
        ...christmas(0),
    }),
    plant({
        id: 'tree-christmas', name: {de: 'Weihnachtsbaum', en: 'Christmas tree'}, keywords: ['weihnachtsbaum', 'christbaum', 'tannenbaum', 'baumkerzen', 'kerzen', 'lichterkette', 'weihnachten', 'christmas', 'candles', 'fairy lights'],
        size: {w: 1.4, d: 1.4, h: 2.15}, min: {w: 0.6, d: 0.6, h: 0.9}, max: {w: 3.5, d: 3.5, h: 6}, ...christmas(20),
    }),
    plant({
        id: 'tree-column', name: {de: 'Säulenzypresse', en: 'Column cypress'}, keywords: ['zypresse', 'thuja', 'säule', 'eibe', 'lebensbaum', 'cypress', 'yew'], size: {w: 0.9, d: 0.9, h: 3.5}, ...minmax({w: 0.9, d: 0.9, h: 3.5}, 3),
        params: [SEED, DENSITY], slots: [LEAVES('#46613a', 'needle'), YOUNG('#5b7646', 'needle'), TRUNK('#6b4f3e')],
        build: (s, p) => conifer(s, p, {from: 0.02, droop: 0, rows: 26, column: true}), symbol: (s, p) => crownSymbol(s, p, {spiky: true, lobes: 10, branches: 0}),
    }),
    plant({
        id: 'tree-palm', name: {de: 'Palme', en: 'Palm tree'}, keywords: ['palme', 'hanfpalme', 'mediterran', 'palm'], size: {w: 2.8, d: 2.8, h: 4}, ...minmax({w: 2.8, d: 2.8, h: 4}), params: [SEED],
        slots: [slot('leaves', 'Wedel', 'Fronds', matt('#5d7a41')), slot('young', 'Junge Wedel', 'Young fronds', matt('#7c9450')), TRUNK('#8a7358')], symbol: (s, p) => crownSymbol(s, p, {spiky: true, lobes: 11, branches: 11}),
        build: (s, p) => {
            const r = seedOf(p), top = s.h * 0.76, x = (r() - 0.5) * s.w * 0.12;
            return grown(s, 0, at => {
                limb(at('trunk'), [[0, -0.02, 0], [x * 0.2, top * 0.3, 0], [x * 0.7, top * 0.7, 0], [x, top, 0]], s.h * 0.036, s.h * 0.026, 9);
                for (let i = 0; i < 24; i++) frond(at(i % 3 ? 'leaves' : 'young'), r, [x, top, 0], i * 2.4 + r() * 0.3, 8 + i * 3.4, spread(r, s.w * 0.72, 0.1), s.w * 0.13, 66, 18);
            });
        },
    }),
    plant({
        id: 'shrub', name: {de: 'Strauch', en: 'Shrub'}, keywords: ['busch', 'strauch', 'hecke', 'bush'], size: {w: 1.4, d: 1.4, h: 1.3}, ...minmax({w: 1.4, d: 1.4, h: 1.3}, 3), params: [SEED, DENSITY],
        slots: [LEAVES('#5a7639'), YOUNG('#789048')], build: (s, p) => bush(s, p, {balls: 7, sprays: 330, spray: 0.17}), symbol: (s, p) => crownSymbol(s, p, {lobes: 11, branches: 5}),
    }),
    plant({
        id: 'shrub-ball', name: {de: 'Buchskugel', en: 'Box ball'}, keywords: ['buchsbaum', 'buchs', 'kugel', 'formschnitt', 'boxwood', 'topiary'], size: {w: 0.7, d: 0.7, h: 0.65}, ...minmax({w: 0.7, d: 0.7, h: 0.65}, 2.5), params: [SEED],
        slots: [LEAVES('#4c6b34'), YOUNG('#5f7d3e')], build: (s, p) => bush(s, p, {balls: 1, sprays: 300, spray: 0.14, even: true}), symbol: ({w, d}) => new Plan().body(ellipsePath(0, 0, w / 2, d / 2)).line(ellipsePath(0, 0, w * 0.32, d * 0.32)).paths,
    }),
    plant({
        id: 'shrub-hydrangea', name: {de: 'Hortensie', en: 'Hydrangea'}, keywords: ['hortensie', 'blüte', 'hydrangea', 'flower'], size: {w: 1.1, d: 1.1, h: 1}, ...minmax({w: 1.1, d: 1.1, h: 1}), params: [SEED, DENSITY, BLOOMS],
        slots: [LEAVES('#587a3f', 'large'), YOUNG('#6f8e4a', 'large'), BLOOM('#8c93c4')], build: (s, p) => bush(s, p, {balls: 6, sprays: 240, spray: 0.2, flowers: 20}), symbol: (s, p) => crownSymbol(s, p, {lobes: 11, branches: 5}),
    }),
    plant({
        id: 'shrub-flowering', name: {de: 'Rhododendron', en: 'Rhododendron'}, keywords: ['rhododendron', 'azalee', 'flieder', 'rosenstrauch', 'blüte', 'azalea', 'lilac'], size: {w: 1.6, d: 1.6, h: 1.4}, ...minmax({w: 1.6, d: 1.6, h: 1.4}, 2.5), params: [SEED, DENSITY, BLOOMS],
        slots: [LEAVES('#45653a', 'large'), YOUNG('#5d7d45', 'large'), slot('blossom', 'Blüten', 'Blossom', leaf('#c76a9b'))], build: (s, p) => bush(s, p, {balls: 7, sprays: 460, spray: 0.14, blossom: 0.4}), symbol: (s, p) => crownSymbol(s, p, {lobes: 11, branches: 5}),
    }),
    plant({
        id: 'lavender', name: {de: 'Lavendel', en: 'Lavender'}, keywords: ['lavendel', 'staude', 'kräuter', 'lavender'], size: {w: 0.6, d: 0.6, h: 0.6}, ...minmax({w: 0.6, d: 0.6, h: 0.6}), params: [SEED, BLOOMS],
        slots: [GREEN('#7f8f70'), BLOOM('#7a68b2'), EYE], build: (s, p) => clump(s, p, 'spike', {plants: 5, leaves: 20, heads: 13, width: 0.012, head: 0.022}), symbol: tuft,
    }),
    plant({
        id: 'flowers', name: {de: 'Blühstaude', en: 'Flowering perennial'}, keywords: ['blume', 'staude', 'margerite', 'aster', 'sonnenhut', 'flower', 'daisy'], size: {w: 0.6, d: 0.6, h: 0.65}, ...minmax({w: 0.6, d: 0.6, h: 0.65}), params: [SEED, BLOOMS],
        slots: [GREEN(), BLOOM('#e9e4d8'), EYE], build: (s, p) => clump(s, p, 'daisy', {plants: 4, leaves: 14, heads: 9, width: 0.04, head: 0.04}), symbol: tuft,
    }),
    plant({
        id: 'tulips', name: {de: 'Tulpen', en: 'Tulips'}, keywords: ['tulpe', 'frühling', 'blume', 'tulip', 'spring'], size: {w: 0.4, d: 0.4, h: 0.4}, ...minmax({w: 0.4, d: 0.4, h: 0.4}), params: [SEED, BLOOMS],
        slots: [GREEN('#6d8a55'), BLOOM('#cf4438')], build: (s, p) => clump(s, p, 'tulip', {plants: 9, leaves: 4, heads: 1, width: 0.045, head: 0.032}), symbol: tuft,
    }),
    plant({
        id: 'grass-ornamental', name: {de: 'Ziergras', en: 'Ornamental grass'}, keywords: ['gras', 'chinaschilf', 'pampasgras', 'lampenputzergras', 'miscanthus', 'pampas'], size: {w: 1.1, d: 1.1, h: 1.5}, ...minmax({w: 1.1, d: 1.1, h: 1.5}), params: [SEED, {...BLOOMS, label: {de: 'Wedel', en: 'Plumes'}}],
        slots: [GREEN('#8d9a5c'), slot('blossom', 'Wedel', 'Plumes', matt('#d8cbb0'))], symbol: (s, p) => crownSymbol(s, p, {spiky: true, lobes: 16, branches: 0}),
        build: (s, p) => {
            const r = seedOf(p);
            return grown(s, 0, at => {
                for (let i = 0; i < 190; i++) { const a = i * 2.4, q = Math.sqrt(r()) * s.w * 0.1; blade(at('leaves'), [Math.cos(a) * q, 0, Math.sin(a) * q], a + r(), 3 + r() * 26, spread(r, s.h * 1.02, 0.22), 0.016, 55 + r() * 45, 5, 0.3); }
                if (p.bloom !== false) for (let i = 0; i < 16; i++) {
                    const a = i * 2.4, q = 0.2 * s.w * Math.sqrt((i + 1) / 16), top: V3 = [Math.cos(a) * q, s.h * spread(r, 0.8, 0.08), Math.sin(a) * q];
                    stalk(at('leaves'), [top[0] * 0.2, 0, top[2] * 0.2], top, 0.014);
                    spike(at('blossom'), r, [top[0], top[1] - s.h * 0.06, top[2]], norm3([Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25]), s.h * 0.24, 0.034);
                }
            });
        },
    }),
    plant({
        id: 'fern', name: {de: 'Farn', en: 'Fern'}, keywords: ['farn', 'schatten', 'fern'], size: {w: 0.9, d: 0.9, h: 0.6}, ...minmax({w: 0.9, d: 0.9, h: 0.6}), params: [SEED], slots: [GREEN('#5c8040')], symbol: (s, p) => crownSymbol(s, p, {spiky: true, lobes: 12, branches: 0}),
        build: (s, p) => { const r = seedOf(p); return grown(s, 0, at => { for (let i = 0; i < 18; i++) frond(at('leaves'), r, [0, 0, 0], i * 2.4, 14 + i * 2.4, spread(r, s.w * 0.62, 0.15), s.w * 0.1, 70, 18); }); },
    }),
    plant({
        id: 'bamboo', name: {de: 'Bambus', en: 'Bamboo'}, keywords: ['bambus', 'sichtschutz', 'bamboo'], size: {w: 1.2, d: 0.8, h: 2.8}, ...minmax({w: 1.2, d: 0.8, h: 2.8}, 2.5), params: [SEED, DENSITY],
        slots: [GREEN('#7d9a4c'), slot('trunk', 'Halme', 'Canes', matt('#a5a861'))], symbol: (s, p) => crownSymbol(s, p, {spiky: true, lobes: 14, branches: 0}),
        build: (s, p) => {
            const r = seedOf(p), n = Math.round(16 * (0.5 + 0.6 * Number(p.density)));
            return grown(s, 0, at => {
                for (let i = 0; i < n; i++) {
                    const a = i * 2.4, q = Math.sqrt((i + 0.4) / n) * 0.32, x = Math.cos(a) * q * s.w, z = Math.sin(a) * q * s.d, h = spread(r, s.h * 0.9, 0.12), bx = (r() - 0.5) * 0.3 + x * 0.5, bz = (r() - 0.5) * 0.2 + z * 0.4, on = (t: number): V3 => [x + bx * t * t, h * t, z + bz * t * t];
                    limb(at('trunk'), [on(0), on(0.35), on(0.7), on(1)], 0.012, 0.004, 5);
                    for (let k = 0; k < 24; k++) blade(at('leaves'), on(0.2 + 0.8 * (k / 23)), k * 2.4 + r(), 45 + r() * 40, spread(r, 0.27, 0.3), 0.045, 40, 2, 0.3);
                }
            });
        },
    }),
    plant({
        id: 'reed', name: {de: 'Schilf', en: 'Reeds'}, keywords: ['teich', 'rohrkolben', 'schilf', 'reed', 'cattail', 'pond'], size: {w: 0.7, d: 0.7, h: 1.6}, ...minmax({w: 0.7, d: 0.7, h: 1.6}), params: [SEED, {...BLOOMS, label: {de: 'Rohrkolben', en: 'Cattails'}}],
        slots: [GREEN('#76904e'), slot('blossom', 'Kolben', 'Cattails', matt('#6b4630'))], symbol: tuft,
        build: (s, p) => {
            const r = seedOf(p);
            return grown(s, 0, at => {
                for (let i = 0; i < 44; i++) { const a = i * 2.4, q = Math.sqrt(r()) * s.w * 0.3; blade(at('leaves'), [Math.cos(a) * q, 0, Math.sin(a) * q], a + r(), 2 + r() * 8, spread(r, s.h * 0.85, 0.2), 0.02, 14 + r() * 20, 3); }
                if (p.bloom !== false) for (let i = 0; i < 6; i++) { const a = i * 2.4 + 1, q = s.w * 0.2 * Math.sqrt((i + 1) / 6), h = spread(r, s.h * 0.95, 0.08); limb(at('leaves'), [[Math.cos(a) * q, 0, Math.sin(a) * q], [Math.cos(a) * q, h, Math.sin(a) * q]], 0.005, 0.002, 4); limb(at('blossom'), [[Math.cos(a) * q, h * 0.8, Math.sin(a) * q], [Math.cos(a) * q, h * 0.93, Math.sin(a) * q]], 0.014, 0.013, 7); }
            });
        },
    }),
    plant({
        id: 'water-lily', name: {de: 'Seerosen', en: 'Water lilies'}, keywords: ['teich', 'seerose', 'pond', 'lily'], size: {w: 1, d: 0.9, h: 0.09}, ...minmax({w: 1, d: 0.9, h: 0.09}), params: [SEED, BLOOMS],
        slots: [GREEN('#54783f'), BLOOM('#efdfe4'), EYE], symbol: ({w, d}) => new Plan().body(ellipsePath(-w * 0.2, -d * 0.1, w * 0.28, d * 0.3), ellipsePath(w * 0.24, d * 0.15, w * 0.24, d * 0.26)).paths,
        build: (s, p) => {
            const r = seedOf(p);
            return grown(s, 0, at => {
                for (let i = 0; i < 13; i++) {
                    const a = i * 2.4, q = Math.sqrt((i + 0.3) / 13) * 0.42, x = Math.cos(a) * q, z = Math.sin(a) * q, R = spread(r, 0.105, 0.25), y = 0.004 + i * 0.0008, t = r() * 6, b = at('leaves'), c = b.vertex([x, y, z], [0, 1, 0]);
                    const e = Array.from({length: 13}, (_, k) => { const f = t + 0.2 + (k / 12) * 5.9; return b.vertex([x + Math.cos(f) * R, y + 0.004 * (k % 2), z + Math.sin(f) * R], [0, 1, 0], Math.cos(f) * R, Math.sin(f) * R); });
                    for (let k = 0; k < 12; k++) b.triangle(c, e[k + 1]!, e[k]!);
                    if (p.bloom !== false && i % 5 === 1) for (const [w, cup] of [[0.055, 0.45], [0.042, 0.95]] as const) bloom(at('blossom'), r, [x, y + 0.012, z], [0, 1, 0], w, 8, cup, cup > 0.9 ? at('eye') : undefined);
                }
                blade(at('leaves'), [0.1, 0.02, 0], 0, 0, 0.05, 0.004, 5, 1);
            });
        },
    }),
    // ---- in pots ----
    plant({
        id: 'pot-olive', name: {de: 'Olivenbaum im Topf', en: 'Olive tree in a pot'}, keywords: ['olive', 'kübel', 'mediterran', 'terrasse', 'zitrone', 'planter'], size: {w: 0.9, d: 0.9, h: 1.8}, ...minmax({w: 0.9, d: 0.9, h: 1.8}, 1.8), params: [SEED, DENSITY],
        slots: [LEAVES('#7d8a63'), YOUNG('#97a37a'), TRUNK('#7d7264'), POT(), SOIL], symbol: pottedSymbol(0.45),
        build: (s, p) => {
            const m = new Model(), y = pot(m, Math.min(s.w, s.d) * 0.23, Math.min(0.42, s.h * 0.23)), inner = broadleaf({...s, h: s.h - y}, p, {from: 0.42, balls: 8, ball: 0.44, trunk: 0.017, sprays: 330, spray: 0.13});
            return [...m.parts(), ...inner.map(x => ({...x, mesh: {...x.mesh, positions: x.mesh.positions.map((v, i) => (i % 3 === 1 ? v + y : v))}}))];
        },
    }),
    plant({
        id: 'pot-box', name: {de: 'Buchs im Kübel', en: 'Box in a planter'}, keywords: ['buchs', 'eingang', 'kübel', 'formschnitt', 'topiary'], size: {w: 0.5, d: 0.5, h: 0.95}, ...minmax({w: 0.5, d: 0.5, h: 0.95}), params: [SEED],
        slots: [LEAVES('#4c6b34'), YOUNG('#5f7d3e'), POT({material: 'concrete', color: '#5a5c5e'}), SOIL], symbol: pottedSymbol(0.72, true),
        build: (s, p) => {
            const m = new Model(), y = pot(m, Math.min(s.w, s.d) * 0.36, s.h * 0.46, true) - 0.02, inner = bush({...s, h: s.h - y}, p, {balls: 1, sprays: 260, spray: 0.15, even: true});
            return [...m.parts(), ...inner.map(x => ({...x, mesh: {...x.mesh, positions: x.mesh.positions.map((v, i) => (i % 3 === 1 ? v + y : v))}}))];
        },
    }),
    plant({
        id: 'pot-monstera', name: {de: 'Monstera', en: 'Monstera'}, keywords: ['zimmerpflanze', 'fensterblatt', 'monstera', 'house plant'], size: {w: 0.9, d: 0.9, h: 1.1}, ...minmax({w: 0.9, d: 0.9, h: 1.1}, 1.8), params: [SEED],
        slots: [slot('leaves', 'Blätter', 'Leaves', {material: 'plastic', color: '#3f6b3a'}), slot('stems', 'Stiele', 'Stems', matt('#6f8a4c')), POT(plain('ceramic', '#e8e4dc')), SOIL], symbol: pottedSymbol(0.36),
        build: (s, p) => {
            const r = seedOf(p);
            return potted(s, 0.36, Math.min(0.3, s.h * 0.27), at => {
                for (let i = 0; i < 17; i++) {
                    const a = i * 2.4 + r() * 0.4, t = i / 16, out = s.w * (0.3 - 0.2 * t) * spread(r, 1, 0.2), y = s.h * spread(r, 0.2 + 0.48 * t, 0.08), top: V3 = [Math.cos(a) * out, y, Math.sin(a) * out], mid: V3 = [top[0] * 0.35, y * 0.72, top[2] * 0.35];
                    limb(at('stems'), [[top[0] * 0.05, 0, top[2] * 0.05], mid, top], 0.007, 0.004, 5);
                    monsteraLeaf(at('leaves'), top, a, spread(r, s.w * 0.27, 0.15), 8 + r() * 26);
                }
            });
        },
    }),
    plant({
        id: 'pot-ficus', name: {de: 'Birkenfeige', en: 'Weeping fig'}, keywords: ['zimmerpflanze', 'ficus', 'benjamini', 'geigenfeige', 'fig', 'house plant'], size: {w: 0.8, d: 0.8, h: 1.7}, ...minmax({w: 0.8, d: 0.8, h: 1.7}, 1.6), params: [SEED, DENSITY],
        slots: [LEAVES('#4f7a3c'), YOUNG('#6b9148'), TRUNK('#8b7f70'), POT(plain('wicker', '#b58d5b')), SOIL], symbol: pottedSymbol(0.45),
        build: (s, p) => {
            const m = new Model(), y = pot(m, Math.min(s.w, s.d) * 0.22, Math.min(0.34, s.h * 0.2)), inner = broadleaf({...s, h: s.h - y}, p, {from: 0.24, balls: 10, ball: 0.38, trunk: 0.011, sprays: 380, spray: 0.15, hang: 0.5});
            return [...m.parts(), ...inner.map(x => ({...x, mesh: {...x.mesh, positions: x.mesh.positions.map((v, i) => (i % 3 === 1 ? v + y : v))}}))];
        },
    }),
    plant({
        id: 'pot-palm', name: {de: 'Kentiapalme', en: 'Kentia palm'}, keywords: ['zimmerpflanze', 'palme', 'kentia', 'areca', 'palm', 'house plant'], size: {w: 1.2, d: 1.2, h: 1.7}, ...minmax({w: 1.2, d: 1.2, h: 1.7}, 1.6), params: [SEED],
        slots: [slot('leaves', 'Wedel', 'Fronds', matt('#4f7a40')), POT(plain('ceramic', '#54585a')), SOIL], symbol: pottedSymbol(0.3),
        build: (s, p) => { const r = seedOf(p); return potted(s, 0.3, Math.min(0.34, s.h * 0.2), at => { for (let i = 0; i < 13; i++) frond(at('leaves'), r, [0, 0, 0], i * 2.4 + r() * 0.3, 4 + i * 2.6, spread(r, s.h * 0.95, 0.12), s.w * 0.2, 62, 20); }); },
    }),
    plant({
        id: 'pot-snake', name: {de: 'Bogenhanf', en: 'Snake plant'}, keywords: ['zimmerpflanze', 'sansevieria', 'schwiegermutterzunge', 'house plant'], size: {w: 0.34, d: 0.34, h: 0.8}, ...minmax({w: 0.34, d: 0.34, h: 0.8}, 1.8), params: [SEED],
        slots: [slot('leaves', 'Blätter', 'Leaves', {material: 'plastic', color: '#557048'}), slot('young', 'Blattränder', 'Leaf edges', {material: 'plastic', color: '#a9a862'}), POT(plain('ceramic', '#e8e4dc')), SOIL], symbol: pottedSymbol(0.8),
        build: (s, p) => { const r = seedOf(p); return potted(s, 0.86, Math.min(0.22, s.h * 0.28), at => { for (let i = 0; i < 15; i++) { const a = i * 2.4, q = Math.sqrt((i + 0.3) / 15) * 0.055, l = spread(r, s.h * 0.62 * (1.1 - 0.4 * (i / 15)), 0.1), o: V3 = [Math.cos(a) * q, 0, Math.sin(a) * q]; blade(at('leaves'), o, a + r(), 4 + (i / 15) * 10, l, 0.05, 6, 5, 0.6); blade(at('young'), [o[0] * 0.98, 0, o[2] * 0.98], a + r() * 0.01, 4 + (i / 15) * 10, l * 0.995, 0.064, 6, 5, 0.6); } }); },
    }),
    plant({
        id: 'pot-succulent', name: {de: 'Sukkulente', en: 'Succulent'}, keywords: ['zimmerpflanze', 'echeveria', 'aloe', 'agave', 'fensterbank', 'house plant'], size: {w: 0.16, d: 0.16, h: 0.15}, ...minmax({w: 0.16, d: 0.16, h: 0.15}, 3), params: [SEED],
        slots: [GREEN('#7f9c84'), POT(), SOIL], symbol: pottedSymbol(0.8),
        build: (s, p) => { const r = seedOf(p); return potted(s, 0.88, s.h * 0.55, at => { for (let i = 0; i < 26; i++) { const t = i / 26; blade(at('leaves'), [0, 0, 0], i * 2.4 + r() * 0.1, 8 + t * 62, s.w * (0.3 + 0.28 * t), s.w * 0.17, -14, 3, 0.62); } }); },
    }),
    plant({
        id: 'pot-cactus', name: {de: 'Kaktus', en: 'Cactus'}, keywords: ['zimmerpflanze', 'kaktus', 'cactus', 'house plant'], size: {w: 0.26, d: 0.2, h: 0.5}, ...minmax({w: 0.26, d: 0.2, h: 0.5}, 3), params: [],
        slots: [slot('body', 'Kaktus', 'Cactus', matt('#5f8459')), POT(), SOIL], symbol: pottedSymbol(0.8),
        build: s => {
            const m = new Model(), ph = s.h * 0.27, y = pot(m, Math.min(s.w, s.d) / 2, ph) - 0.01, H = s.h - y, R = Math.min(s.w, s.d) * 0.22, b = m.slot('body');
            const rib = (at: V3, r: number, h: number): void => { b.surface(40, 10, (u, v) => { const a = u * 2 * Math.PI, k = r * (v < 0.75 ? 1 : Math.sqrt(Math.max(0, 1 - ((v - 0.75) / 0.25) ** 2))) * (0.86 + 0.14 * Math.cos(a * 10)); return [at[0] - Math.cos(a) * k, at[1] + h * v, at[2] + Math.sin(a) * k]; }); };
            rib([0, y, 0], R, H);
            const ax = s.w / 2 - R * 0.5;
            for (const g of [-1, 1]) {
                const ay = y + H * (g > 0 ? 0.36 : 0.26);
                b.tube([[0, ay, 0], [g * ax * 0.8, ay, 0], [g * ax, ay + R * 0.4, 0], [g * ax, ay + R, 0]], R * 0.45);
                rib([g * ax, ay + R * 0.7, 0], R * 0.5, H * 0.3);
            }
            return m.parts();
        },
    }),
    plant({
        id: 'pot-flowers', name: {de: 'Blumentopf', en: 'Potted flowers'}, keywords: ['blumentopf', 'geranie', 'petunie', 'balkon', 'geranium', 'flower pot'], size: {w: 0.38, d: 0.38, h: 0.5}, ...minmax({w: 0.38, d: 0.38, h: 0.5}), params: [SEED, BLOOMS],
        slots: [LEAVES('#5f8241', 'large'), YOUNG('#78984d', 'large'), BLOOM('#c8436a'), POT(), SOIL], symbol: pottedSymbol(0.75),
        build: (s, p) => {
            const m = new Model(), y = pot(m, Math.min(s.w, s.d) * 0.38, s.h * 0.46) - 0.02, inner = bush({...s, h: s.h - y}, p, {balls: 4, sprays: 130, spray: 0.24, flowers: 18});
            return [...m.parts(), ...inner.map(x => ({...x, mesh: {...x.mesh, positions: x.mesh.positions.map((v, i) => (i % 3 === 1 ? v + y : v))}}))];
        },
    }),
    plant({
        id: 'window-box', name: {de: 'Blumenkasten', en: 'Window box'}, keywords: ['balkonkasten', 'blumenkasten', 'geranien', 'balkon', 'planter', 'balcony'], size: {w: 0.8, d: 0.24, h: 0.42}, min: {w: 0.3, d: 0.16, h: 0.3}, max: {w: 3, d: 0.6, h: 0.8}, snapBack: true, params: [SEED, BLOOMS],
        slots: [LEAVES('#5f8241', 'large'), YOUNG('#78984d', 'large'), BLOOM('#c8433a'), POT(plain('plastic', '#6a5346')), SOIL], symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d * 0.8, 0.02)).soft(...Array.from({length: Math.max(2, Math.round(w / 0.2))}, (_, i, n = Math.max(2, Math.round(w / 0.2))) => ellipsePath(-w / 2 + ((i + 0.5) * w) / n, 0, Math.min(w / n / 2, d / 2), d / 2))).paths,
        build: (s, p) => boxOf(s, p, s.h * 0.45, 'pot'),
    }),
    plant({
        id: 'planter', name: {de: 'Pflanztrog', en: 'Planter trough'}, keywords: ['pflanzkübel', 'trog', 'terrasse', 'sichtschutz', 'gräser', 'planter', 'trough'], size: {w: 1.2, d: 0.45, h: 1.5}, min: {w: 0.4, d: 0.3, h: 0.5}, max: {w: 4, d: 1.2, h: 2.5}, params: [SEED],
        slots: [GREEN('#83945a'), POT({material: 'metal-painted', color: '#45484a'}), SOIL], symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).soft(rectPath(0, 0, w - 0.06, d - 0.06)).paths,
        build: (s, p) => {
            const m = new Model(), ph = Math.min(0.5, s.h * 0.4), r = seedOf(p);
            m.slot('pot').box([0, 0, 0], [s.w, ph, s.d], {r: 0.004});
            m.slot('soil').box([0, ph - 0.002, 0], [s.w - 0.05, 0.006, s.d - 0.05], {r: 0});
            const n = Math.min(12, Math.max(2, Math.round(s.w / 0.26)));
            return grown(s, ph, at => { for (let i = 0; i < n * 60; i++) { const x = ((Math.floor(i / 60) + 0.5) / n - 0.5) * s.w * 0.9; blade(at('leaves'), [x + (r() - 0.5) * 0.1, 0, (r() - 0.5) * 0.14], r() * 6.3, 2 + r() * 14, spread(r, s.h * 0.62, 0.22), 0.011, 25 + r() * 45, 4, 0.3); } }, m);
        },
    }),
    plant({
        id: 'raised-bed', name: {de: 'Hochbeet', en: 'Raised bed'}, keywords: ['hochbeet', 'gemüse', 'kräuter', 'garten', 'vegetable', 'raised bed'], size: {w: 1.6, d: 0.8, h: 1.1}, min: {w: 0.6, d: 0.5, h: 0.6}, max: {w: 4, d: 1.4, h: 1.6}, params: [SEED],
        slots: [slot('frame', 'Holz', 'Wood', wood('larch')), slot('leaves', 'Gemüse', 'Vegetables', matt('#6f9446')), slot('young', 'Salat', 'Lettuce', matt('#93ac52')), slot('blossom', 'Früchte', 'Fruit', matt('#c33d2c')), slot('stems', 'Stäbe', 'Canes', matt('#a5a861')), SOIL], symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).soft(rectPath(0, 0, w - 0.08, d - 0.08)).line(...[-0.25, 0, 0.25].map(k => linePath([w * k, -d / 2 + 0.06], [w * k, d / 2 - 0.06]))).paths,
        build: (s, p) => {
            const m = new Model(), bh = Math.min(0.78, s.h * 0.7), f = m.slot('frame'), n = Math.max(3, Math.round(bh / 0.13)), e = bh / n, r = seedOf(p);
            for (let i = 0; i < n; i++) {
                for (const g of [-1, 1]) {
                    f.box([0, i * e, g * (s.d / 2 - 0.0125)], [s.w, e - 0.004, 0.025], {r: 0});
                    f.box([g * (s.w / 2 - 0.0125), i * e, 0], [0.025, e - 0.004, s.d - 0.05], {r: 0});
                }
            }
            m.slot('soil').box([0, bh - 0.06, 0], [s.w - 0.05, 0.02, s.d - 0.05], {r: 0});
            return grown(s, bh - 0.05, at => {
                const cols = Math.min(9, Math.max(3, Math.round(s.w / 0.27))), rows = Math.min(3, Math.max(2, Math.round(s.d / 0.3)));
                for (let i = 0; i < cols; i++) for (let k = 0; k < rows; k++) {
                    const q: V3 = [((i + 0.5) / cols - 0.5) * (s.w - 0.1), 0, ((k + 0.5) / rows - 0.5) * (s.d - 0.1)], kind = Math.floor((i / cols) * 3);
                    if (kind === 0) for (let j = 0; j < 15; j++) blade(at('young'), q, j * 2.4, 18 + j * 3.6, 0.12, 0.1, 25, 3, 0.65);
                    else if (kind === 1) perennial({leaves: at('leaves'), petals: at('leaves')}, r, q, 'none', {height: 0.26, spread: 0.24, leaves: 16, width: 0.03});
                    else {
                        const h = (s.h - bh) * 0.96;
                        limb(at('stems'), [q, [q[0], h, q[2]]], 0.006, 0.006, 4);
                        for (let j = 0; j < 14; j++) blade(at('leaves'), [q[0], h * (0.12 + 0.8 * (j / 14)), q[2]], j * 2.4, 55, 0.14, 0.075, 50, 3, 0.5);
                        for (let j = 0; j < 5; j++) core(at('blossom'), r, [q[0] + Math.cos(j * 2.4) * 0.06, h * (0.2 + 0.14 * j), q[2] + Math.sin(j * 2.4) * 0.06], [0.026, 0.024, 0.026], 6, 4);
                    }
                }
                // so that it fills the box to its edges whatever has grown
                for (const g of [-1, 1]) blade(at('young'), [g * (s.w / 2 - 0.012), 0, g * (s.d / 2 - 0.012)], g > 0 ? 0.785 : 3.93, 80, 0.017, 0.004, 0, 1);
            }, m);
        },
    }),
];

/** One leaf of a Monstera: a heart with deep cuts. */
function monsteraLeaf(b: MeshBuilder, at: V3, yaw: number, size: number, droop: number): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), a = (droop * Math.PI) / 180, n = norm3([c * Math.sin(a), Math.cos(a), s * Math.sin(a)]);
    const P = (x: number, z: number): V3 => { const y = -Math.abs(z) * 0.16 - x * x * 0.35 / size; return [at[0] + c * x * Math.cos(a) - s * z, at[1] - Math.sin(a) * x + y, at[2] + s * x * Math.cos(a) + c * z]; };
    const V = (x: number, z: number): number => b.vertex(P(x * size, z * size), norm3([n[0] - s * z * 0.8, n[1], n[2] + c * z * 0.8]), x * size, z * size);
    for (const g of [-1, 1]) {
        const tri = (x: number, m: number, z: number): void => { if (g < 0) b.triangle(x, m, z); else b.triangle(x, z, m); };
        const spine = [0, 0.2, 0.42, 0.64, 0.84, 1].map(x => V(x, 0));
        // lobes from the stalk to the tip, with cuts between them that end halfway to the middle
        const tips = [[-0.16, 0.2, -0.04, 0.44], [0.08, 0.49, 0.24, 0.5], [0.33, 0.49, 0.48, 0.45], [0.57, 0.42, 0.7, 0.34], [0.78, 0.27, 0.92, 0.13]] as const;
        let cut: number | null = null;
        tips.forEach(([x0, z0, x1, z1], i) => {
            const p = V(x0, g * z0), q = V(x1, g * z1), next = i < 4 ? V((x1 + tips[i + 1]![0]) / 2 - 0.06, g * z1 * 0.5) : null;
            const root = cut ?? spine[0]!;
            tri(root, q, p);
            tri(root, spine[i + 1]!, q);
            if (cut !== null) tri(spine[i]!, spine[i + 1]!, cut);
            if (next !== null) tri(spine[i + 1]!, next, q);
            cut = next;
        });
    }
}
/** A long box with a bush of flowers along it. */
function boxOf(s: ItemSize, p: Params, ph: number, name: string): ItemPart[] {
    const m = new Model(), n = Math.min(9, Math.max(2, Math.round(s.w / 0.2)));
    m.slot(name).box([0, 0, 0], [s.w * 0.98, ph, s.d * 0.8], {r: 0.006});
    m.slot('soil').box([0, ph - 0.002, 0], [s.w * 0.98 - 0.03, 0.005, s.d * 0.8 - 0.03], {r: 0});
    const r = seedOf(p);
    return grown(s, ph - 0.02, at => {
        const balls: Ball[] = Array.from({length: n}, (_, i) => { const h = spread(r, (s.h - ph) * 0.5, 0.15); return {at: [((i + 0.5) / n - 0.5) * s.w, h, 0], r: [(s.w / n) * 0.62, h, s.d * 0.46]}; });
        cover(at('leaves'), r, balls, [0, 0, 0], Math.min(420, n * 34), 0.1, {second: at('young'), share: 0.25});
        if (p.bloom !== false) balls.forEach(b => { for (let i = 0; i < 7; i++) { const d = direction(i, 7, 0.05, r() * 6); core(at('blossom'), r, [b.at[0] + d[0] * b.r[0], b.at[1] + d[1] * b.r[1] * 1.02, b.at[2] + d[2] * b.r[2]], [0.032, 0.024, 0.032], 6, 4); } });
    }, m);
}

/** Trees and shrubs by species (garden-plants.ts) took their place. */
const RETIRED = new Set('tree-broadleaf tree-fruit tree-blossom tree-birch tree-ball tree-maple-red tree-spruce tree-column shrub shrub-ball shrub-hydrangea shrub-flowering lavender flowers tulips grass-ornamental fern bamboo reed water-lily'.split(' '));
for (const p of plants) if (RETIRED.has(p.id)) p.retired = true;

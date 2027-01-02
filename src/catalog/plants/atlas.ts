// The sheet all leaves and flowers of the garden are cut from: twigs with leaves, needles, flower heads, each in a square of its own, painted
// by this code. A crown is some hundred small cards with a twig on each: with a shape cut out of every card it has leaves, gaps and a fine
// outline, which no number of triangles a phone can draw would give. One sheet for all plants, so whole gardens are drawn in a few calls.
// Pure: runs in a worker, in Node and in tests.
//
// What is in a pixel: R how bright (128 = the colour of the finish), G how much of it is not leaf but twig or the middle of a flower,
// B which of these (0 twig, 255 the yellow in a flower), A the shape. The colour comes from the finish, so one sheet does for all species.

/** The squares, in the order they have on the sheet, from the bottom left. */
export const CELLS = [
    'ovate', 'fine', 'round', 'maple', 'palmate', 'oak', 'pinnate', 'glossy',
    'narrow', 'hang', 'hangnarrow', 'tiny', 'flat', 'spruce', 'pine', 'scale',
    'mass', 'needlemass', 'blossom', 'panicle', 'mophead', 'truss', 'rose', 'umbel',
    'magnolia', 'bells', 'berries', 'catkins', 'ivy', 'vine', 'fern', 'clover',
    'daisy', 'spikes', 'globe', 'tulip', 'lily', 'iris', 'bigleaf', 'grassblades',
    'plume', 'foxtail', 'lavender', 'cushion', 'kale', 'lettuce', 'tomato', 'waterlily',
    'wisteria', 'clematis', 'reedmace', 'bamboo', 'sword', 'lobed', 'strawberry', 'herb',
    'bough', 'boughmaple', 'boughround', 'sprucebough', 'firbough',
] as const;
export type Cell = (typeof CELLS)[number];
/** squares in a row */
export const ROW = 8;
/** a rim around each square stays empty, so that neighbours do not show from afar */
const RIM = 0.03;
const nr = new Map<Cell, number>(CELLS.map((c, i) => [c, i]));
/** Where a square lies on the sheet, 0…1: left, bottom, width. */
export function cellAt(c: Cell): [number, number, number] {
    const i = nr.get(c)!;
    return [(i % ROW + RIM) / ROW, (Math.floor(i / ROW) + RIM) / ROW, (1 - 2 * RIM) / ROW];
}

/** The same of a square that is laid edge to edge over a body: further from its rim, for in small copies of the sheet the neighbours shine in. */
export function bodyAt(c: 'mass' | 'needlemass'): [number, number, number] {
    const [u, v, q] = cellAt(c), m = 0.13;
    return [u + q * m, v + q * m, q * (1 - 2 * m)];
}

/** How much of its square a twig of leaves covers. */
export const FILL: Partial<Record<Cell, number>> = {
    ovate: 0.27, fine: 0.22, round: 0.36, maple: 0.33, palmate: 0.33, oak: 0.23, pinnate: 0.26, glossy: 0.26, narrow: 0.19, tiny: 0.16, flat: 0.11, spruce: 0.12, pine: 0.2, scale: 0.25, ivy: 0.4, vine: 0.5, bough: 0.21, boughmaple: 0.28, boughround: 0.23, sprucebough: 0.25, firbough: 0.27,
};
/** What covers little is drawn larger, so that every crown closes. */
export const thinness = (c: Cell): number => Math.min(1.7, (0.33 / (FILL[c] ?? 0.33)) ** 0.8);

type P = readonly [number, number];
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
function seeded(seed: number): () => number {
    let a = (seed * 2654435761) >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** What a painted point is: brightness, and whether it is twig or the heart of a flower. Null: nothing there. */
type Dab = (u: number, v: number) => number | null;
type Ink = 'leaf' | 'twig' | 'heart';

/** One square while it is painted, twice as fine as it will be. x to the right, y up, both 0…1; a twig comes in at the middle below. */
class Square {
    readonly n: number;
    readonly lum: Float32Array;
    readonly ink: Uint8Array;
    readonly there: Uint8Array;
    readonly r: () => number;
    constructor(n: number, seed: number) {
        this.n = n;
        this.lum = new Float32Array(n * n);
        this.ink = new Uint8Array(n * n);
        this.there = new Uint8Array(n * n);
        this.r = seeded(seed + 11);
    }
    /** A shape in its own axes: u along `angle` (0 = up, clockwise) from `at`, 0…1 over `length`; v across, in the same measure. */
    shape(at: P, angle: number, length: number, reach: number, ink: Ink, dab: Dab): void {
        const {n} = this, s = Math.sin(angle), c = Math.cos(angle), R = length * reach, m: P = [at[0] + s * length * 0.5, at[1] + c * length * 0.5], code = ink === 'leaf' ? 0 : ink === 'twig' ? 1 : 2;
        const x0 = Math.max(0, Math.floor((m[0] - R) * n)), x1 = Math.min(n - 1, Math.ceil((m[0] + R) * n)), y0 = Math.max(0, Math.floor((m[1] - R) * n)), y1 = Math.min(n - 1, Math.ceil((m[1] + R) * n));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const dx = (x + 0.5) / n - at[0], dy = (y + 0.5) / n - at[1], l = dab((dx * s + dy * c) / length, (dx * c - dy * s) / length);
            if (l === null) continue;
            const i = y * n + x;
            this.lum[i] = l;
            this.ink[i] = code;
            this.there[i] = 1;
        }
    }
    line(a: P, b: P, w0: number, w1: number, ink: Ink = 'twig', light = 1): void {
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
        if (l < 1e-5) return;
        this.shape(a, Math.atan2(dx, dy), l, 0.5 + Math.max(w0, w1) / l, ink, (u, v) => (u < 0 || u > 1 || Math.abs(v) * l > (w0 + (w1 - w0) * u) / 2 ? null : light * (1 + (v * l) / Math.max(w0, 1e-5) * 0.5)));
    }
    /** A leaf with its stalk at `at`. `wide`: width ÷ length; `belly`: where it is widest; `tip` > 1: drawn out; `teeth`: along each edge. */
    leaf(at: P, angle: number, length: number, o: {wide?: number; belly?: number; tip?: number; teeth?: number; lobes?: number; light?: number; ink?: Ink; fold?: number; veins?: number} = {}): void {
        const {wide = 0.55, belly = 0.4, tip = 1.3, teeth = 0, lobes = 0, fold = 0.13, veins = 7} = o, light = (o.light ?? 1) * (0.84 + this.r() * 0.34), side = this.r() < 0.5 ? 1 : -1, bend = (this.r() - 0.5) * 0.22;
        this.shape(at, angle, length, 0.5 + wide * 0.5, o.ink ?? 'leaf', (u, v0) => {
            if (u < 0 || u > 1) return null;
            const v = v0 - bend * u * (1 - u) * 2;
            let w = (wide / 2) * (u < belly ? Math.sin((u / belly) * Math.PI / 2) ** 0.75 : Math.cos(((u - belly) / (1 - belly)) * Math.PI / 2) ** tip);
            if (teeth) w *= 0.9 + 0.14 * ((u * teeth) % 1);
            if (lobes) w *= 0.74 + 0.36 * Math.sin(u * lobes * TAU);
            const a = Math.abs(v);
            if (a > w) return null;
            const rib = a < 0.018 ? 1.2 : 1, vein = veins && Math.abs(((u - a * 0.7) * veins) % 1 - 0.5) < 0.07 ? 1.07 : 1;
            return light * rib * vein * (1 + (v > 0 ? side : -side) * fold) * (1 - 0.22 * (a / w) ** 4);
        });
    }
    /** A leaf like a hand: fingers of (angle, length, width). */
    hand(at: P, angle: number, length: number, fingers: readonly (readonly [number, number, number])[], teeth = 0, web = 0.3): void {
        const light = 0.86 + this.r() * 0.3, dirs = fingers.map(([a, l, w]) => [Math.sin(a), Math.cos(a), l, w] as const);
        this.shape(at, angle, length, 1.05, 'leaf', (u, v) => {
            let best = -1, rib = false;
            for (const [s, c, l, w] of dirs) {
                const t = (u * c + v * s) / l, q = Math.abs(u * -s + v * c);
                if (t < 0 || t > 1) continue;
                let k = w * (t < 0.45 ? 0.62 + 0.38 * Math.sin((t / 0.45) * Math.PI / 2) : Math.cos(((t - 0.45) / 0.55) * Math.PI / 2) ** 0.9);
                if (teeth) k *= 0.86 + 0.2 * ((t * teeth) % 1);
                if (q < k) { best = Math.max(best, 1 - q / k); rib ||= q < 0.014; }
            }
            if (best < 0 && Math.hypot(u - 0.08, v) > web) return null;
            return light * (rib ? 1.2 : 0.92 + 0.14 * Math.max(0, best));
        });
    }
    /** A flower seen from above or a little from the side. */
    flower(at: P, radius: number, petals: number, o: {squash?: number; turn?: number; wide?: number; heart?: number; light?: number; notch?: number} = {}): void {
        const turn = o.turn ?? this.r() * TAU, squash = o.squash ?? 0.7 + this.r() * 0.3, lean = this.r() * TAU, light = (o.light ?? 1) * (0.9 + this.r() * 0.2), wide = o.wide ?? 0.95, heart = o.heart ?? 0.2, cl = Math.cos(lean), sl = Math.sin(lean);
        const at2: P = [at[0], at[1] - radius];
        for (const ink of ['leaf', 'heart'] as const) this.shape(at2, 0, radius * 2, 0.55, ink, (u, v) => {
            const x0 = v * 2, y0 = u * 2 - 1, x = x0 * cl + y0 * sl, y = (y0 * cl - x0 * sl) / squash, d = Math.hypot(x, y);
            if (ink === 'heart') return d < heart ? 1.05 - d : null;
            const a = (((Math.atan2(x, y) + turn) / TAU) * petals % 1 + 1) % 1 - 0.5, edge = Math.cos(a * Math.PI * wide) ** 0.45 - (o.notch && Math.abs(a) < 0.08 ? o.notch : 0);
            return d > edge ? null : light * (0.78 + 0.26 * d) * (1 - Math.abs(a) * 0.3);
        });
    }
    /** Leaves along a twig, left and right in turn, smaller towards the end; and one at the end. */
    twig(from: P, angle: number, length: number, count: number, size: number, leaf: (at: P, angle: number, size: number) => void, o: {spread?: number; curve?: number; width?: number; taper?: number; start?: number} = {}): P[] {
        const {spread = 0.95, curve = (this.r() - 0.5) * 0.5, width = 0.011, taper = 0.45, start = 0.12} = o, way: P[] = [from];
        let p = from;
        for (let i = 1; i <= 8; i++) {
            const a = angle + curve * (i / 8), q: P = [p[0] + Math.sin(a) * length / 8, p[1] + Math.cos(a) * length / 8];
            this.line(p, q, width * (1 - 0.6 * (i - 1) / 8), width * (1 - 0.6 * i / 8));
            way.push(p = q);
        }
        for (let i = 0; i < count; i++) {
            const t = start + (1 - start) * (i / count), k = t * 8, j = Math.min(7, Math.floor(k)), a = way[j]!, b = way[j + 1]!, at: P = [a[0] + (b[0] - a[0]) * (k - j), a[1] + (b[1] - a[1]) * (k - j)];
            leaf(at, angle + curve * t + (i % 2 ? 1 : -1) * spread * (1 - 0.35 * t) * (0.8 + 0.4 * this.r()), size * (1 - taper * t) * (0.85 + 0.3 * this.r()));
        }
        leaf(p, angle + curve, size * (1 - taper));
        return way;
    }
    /** A spray: a twig with side twigs, all of them in leaf. */
    spray(leaf: (at: P, angle: number, size: number) => void, size: number, o: {arms?: number; perArm?: number; length?: number; open?: number; arm?: number} = {}): void {
        const {arms = 6, perArm = 6, length = 0.72, open = 0.95, arm = 0.42} = o;
        for (let k = 0; k < arms; k++) {
            const t = 0.08 + 0.72 * (k / arms), a = (k % 2 ? 1 : -1) * open * (1 - 0.45 * t) * (0.85 + 0.3 * this.r());
            this.twig([0.5 + Math.sin(a) * 0.01, 0.02 + t * length], a, arm * (1 - 0.3 * t) * (0.85 + 0.25 * this.r()), perArm, size, leaf, {curve: -a * 0.35, width: 0.007, taper: 0.3, start: 0.2});
        }
        this.twig([0.5, 0.01], 0, length, perArm + 3, size, leaf, {curve: (this.r() - 0.5) * 0.15, width: 0.012, start: 0.15});
    }
    needles(from: P, angle: number, length: number, count: number, size: number, spread: number, width = 0.009, light = 1): void {
        const way = this.twig(from, angle, length, 0, 0, () => undefined, {width: 0.012});
        for (let i = 0; i < count; i++) {
            const t = (i + this.r()) / count * 8, j = Math.min(7, Math.floor(t)), a = way[j]!, b = way[j + 1]!, s = i % 2 ? 1 : -1, at: P = [a[0] + (b[0] - a[0]) * (t - j), a[1] + (b[1] - a[1]) * (t - j)];
            const q = angle + s * spread * (0.55 + 0.6 * this.r()), l = size * (0.75 + 0.4 * this.r()) * (1 - 0.35 * (i / count));
            this.line(at, [at[0] + Math.sin(q) * l, at[1] + Math.cos(q) * l], width, width * 0.45, 'leaf', light * (0.8 + 0.45 * this.r()));
        }
    }
}

const MAPLE = [[0, 1, 0.19], [0.85, 0.86, 0.17], [-0.85, 0.86, 0.17], [1.75, 0.5, 0.12], [-1.75, 0.5, 0.12]] as const;
const PALM = [[0, 1, 0.1], [0.55, 0.95, 0.095], [-0.55, 0.95, 0.095], [1.1, 0.78, 0.085], [-1.1, 0.78, 0.085], [1.75, 0.5, 0.06], [-1.75, 0.5, 0.06]] as const;
const IVY = [[0, 1, 0.24], [0.95, 0.7, 0.2], [-0.95, 0.7, 0.2], [2, 0.42, 0.17], [-2, 0.42, 0.17]] as const;
const VINE = [[0, 1, 0.3], [0.9, 0.86, 0.28], [-0.9, 0.86, 0.28], [1.9, 0.6, 0.24], [-1.9, 0.6, 0.24]] as const;

function pinnate(s: Square, at: P, angle: number, length: number, pairs: number, wide: number): void {
    const end: P = [at[0] + Math.sin(angle) * length * 0.8, at[1] + Math.cos(angle) * length * 0.8];
    s.line(at, end, 0.008, 0.004, 'leaf', 0.9);
    for (let i = 0; i < pairs; i++) for (const k of [-1, 1]) {
        const t = 0.18 + 0.72 * (i / pairs), l = length * 0.36 * Math.sin((0.25 + 0.62 * (i / pairs)) * Math.PI) ** 0.5;
        s.leaf([at[0] + (end[0] - at[0]) * t, at[1] + (end[1] - at[1]) * t], angle + k * (1.15 - 0.25 * t), l, {wide, tip: 1.2, teeth: 7, veins: 0});
    }
    s.leaf(end, angle, length * 0.3, {wide, tip: 1.2, teeth: 7, veins: 0});
}
/** Many small flowers in a shape: `inside` says how far in a point is, 0…1. */
function heads(s: Square, count: number, radius: number, petals: number, inside: (x: number, y: number) => number, o: Parameters<Square['flower']>[3] = {}): void {
    const spots: [number, number, number][] = [];
    for (let i = 0; i < count * 12 && spots.length < count; i++) {
        const x = s.r(), y = s.r(), d = inside(x, y);
        if (d <= 0) continue;
        spots.push([x, y, d]);
    }
    // those at the rim lie below
    for (const [x, y, d] of spots.toSorted((a, b) => a[2] - b[2])) s.flower([x, y], radius * (0.8 + 0.4 * s.r()), petals, {...o, light: (o.light ?? 1) * (0.72 + 0.34 * Math.min(1, d * 1.6))});
}
const disc = (cx: number, cy: number, r: number, k = 1) => (x: number, y: number): number => 1 - Math.hypot(x - cx, (y - cy) / k) / r;
/** A cone of flowers that stands on a stem. */
const cone = (y0: number, y1: number, w: number) => (x: number, y: number): number => {
    const t = (y - y0) / (y1 - y0);
    return t < 0 || t > 1 ? 0 : 1 - Math.abs(x - 0.5) / (w * Math.sin(Math.min(1, t * 4) * Math.PI / 2) * (1 - t) ** 0.6 + 0.012);
};
function leafOn(s: Square, o: Parameters<Square['leaf']>[3]): (at: P, a: number, l: number) => void {
    return (at, a, l) => s.leaf(at, a, l, o);
}
function blades(s: Square, count: number, width: number, o: {spread?: number; from?: number; to?: number; light?: number} = {}): void {
    const {spread = 0.9, from = 0.55, to = 0.98} = o;
    for (let i = 0; i < count; i++) {
        const k = (i * 0.618 + 0.13) % 1 * 2 - 1, l = (from + (to - from) * s.r()) * (1 - 0.25 * Math.abs(k)), x0 = 0.5 + k * 0.1, lean = k * spread * 0.55, light = (o.light ?? 1) * (0.72 + 0.5 * s.r());
        let p: P = [x0, 0.005];
        for (let j = 0; j < 9; j++) {
            const t = (j + 1) / 9, a = lean * (0.25 + 1.5 * t * t), q: P = [p[0] + Math.sin(a) * l / 9, p[1] + Math.cos(a) * l / 9];
            s.line(p, q, width * (1 - 0.1 * t) * (1 - t * t * 0.7 + 0.12), width * (1 - ((j + 1) / 9) ** 2 * 0.88), 'leaf', light);
            p = q;
        }
    }
}
function strand(s: Square, strands: number, size: number, o: Parameters<Square['leaf']>[3], spread: number): void {
    for (let k = 0; k < strands; k++) {
        const x = 0.14 + 0.72 * ((k + 0.5) / strands) + (s.r() - 0.5) * 0.06, l = 0.95 - 0.5 * s.r() * (k % 2);
        // it hangs: the twig comes in below, at the base of the card, which looks down
        s.twig([0.5 + (x - 0.5) * 0.45, 0], Math.atan2((x - 0.5) * 0.65, l), l, Math.round(20 * l), size, leafOn(s, o), {spread, curve: -(x - 0.5) * 0.9, width: 0.006, taper: 0.2, start: 0.03});
    }
}

const PAINT: Record<Cell, (s: Square) => void> = {
    ovate: s => s.spray(leafOn(s, {wide: 0.58, belly: 0.4, tip: 1.3, teeth: 11}), 0.17, {arms: 7, perArm: 6}),
    fine: s => s.spray(leafOn(s, {wide: 0.66, belly: 0.33, tip: 1.5, teeth: 7, veins: 4}), 0.105, {arms: 9, perArm: 9, arm: 0.46}),
    round: s => s.spray(leafOn(s, {wide: 0.9, belly: 0.36, tip: 0.95, teeth: 13}), 0.2, {arms: 6, perArm: 4}),
    maple: s => s.spray((at, a, l) => s.hand(at, a, l, MAPLE, 4, 0.34), 0.2, {arms: 6, perArm: 3, open: 1.1}),
    palmate: s => s.spray((at, a, l) => s.hand(at, a, l, PALM, 6, 0.14), 0.19, {arms: 7, perArm: 4, open: 1.15}),
    // whole boughs, for trees so large that a single twig would be as long as a person
    bough: s => s.spray((at, a, l) => s.leaf(at, a, l, {wide: 0.6, belly: 0.45, veins: 0}), 0.085, {arms: 11, perArm: 11, length: 0.82, arm: 0.46}),
    boughround: s => s.spray((at, a, l) => s.leaf(at, a, l, {wide: 0.85, belly: 0.36, veins: 0}), 0.085, {arms: 11, perArm: 9, length: 0.82, arm: 0.46}),
    boughmaple: s => s.spray((at, a, l) => s.hand(at, a, l, MAPLE, 0, 0.3), 0.095, {arms: 11, perArm: 8, length: 0.82, arm: 0.45}),
    sprucebough: s => { for (let k = 0; k < 17; k++) { const t = k / 17, a = (k % 2 ? 1 : -1) * 0.9 * (1 - 0.25 * t); s.needles([0.5, 0.01 + t * 0.8], a, 0.56 * (1 - 0.74 * t), 74, 0.05, 0.8, 0.016, 0.72 + 0.5 * s.r()); } s.needles([0.5, 0], 0, 0.95, 120, 0.05, 0.8, 0.016, 1.1); },
    firbough: s => { for (let k = 0; k < 13; k++) { const t = k / 13, a = (k % 2 ? 1 : -1) * 0.98 * (1 - 0.3 * t); s.needles([0.5, 0.01 + t * 0.76], a, 0.54 * (1 - 0.66 * t), 62, 0.062, 1.2, 0.017, 0.72 + 0.5 * s.r()); } s.needles([0.5, 0], 0, 0.93, 90, 0.062, 1.2, 0.017, 1.1); },
    oak: s => s.spray(leafOn(s, {wide: 0.66, belly: 0.62, tip: 0.55, lobes: 3.6}), 0.18, {arms: 6, perArm: 5}),
    pinnate: s => { for (const [a, t] of [[-1, 0.06], [1.05, 0.14], [-0.75, 0.3], [0.7, 0.4], [0.05, 0.45]] as const) pinnate(s, [0.5, t], a, 0.5, 5, 0.36); s.line([0.5, 0], [0.5, 0.5], 0.014, 0.008); },
    glossy: s => { for (const [x, y, a, n] of [[0.5, 0.04, -0.85, 5], [0.5, 0.12, 0.85, 5], [0.5, 0.3, -0.55, 5], [0.5, 0.34, 0.6, 5], [0.5, 0.3, 0, 7]] as const) s.twig([x, y], a, 0.34, n, 0.25, leafOn(s, {wide: 0.38, belly: 0.5, tip: 0.9, fold: 0.2, veins: 0}), {taper: 0.2}); s.line([0.5, 0], [0.5, 0.35], 0.014, 0.01); },
    narrow: s => s.spray(leafOn(s, {wide: 0.2, belly: 0.4, tip: 1.3, veins: 0}), 0.24, {arms: 7, perArm: 6, open: 0.8}),
    hang: s => strand(s, 5, 0.085, {wide: 0.68, belly: 0.33, tip: 1.5, teeth: 6, veins: 0}, 0.9),
    hangnarrow: s => strand(s, 6, 0.15, {wide: 0.15, belly: 0.35, tip: 1.3, veins: 0}, 0.5),
    tiny: s => s.spray(leafOn(s, {wide: 0.62, belly: 0.5, tip: 0.8, veins: 0}), 0.068, {arms: 13, perArm: 11, arm: 0.44}),
    flat: s => { for (let k = 0; k < 9; k++) { const t = k / 9, a = (k % 2 ? 1 : -1) * 0.95 * (1 - 0.4 * t); s.needles([0.5, 0.03 + t * 0.62], a, 0.42 * (1 - 0.5 * t), 46, 0.062, 1.15, 0.011); } s.needles([0.5, 0], 0, 0.9, 80, 0.062, 1.15, 0.011); },
    spruce: s => { for (let k = 0; k < 13; k++) { const t = k / 13, a = (k % 2 ? 1 : -1) * 1.02 * (1 - 0.3 * t); s.needles([0.5, 0.02 + t * 0.78], a, 0.5 * (1 - 0.72 * t), 64, 0.045, 0.9, 0.0085, k % 3 ? 1 : 1.12); } s.needles([0.5, 0], 0, 0.95, 110, 0.045, 0.85, 0.0085); },
    pine: s => { for (const [a, l] of [[-0.9, 0.34], [0.9, 0.34], [-0.45, 0.5], [0.45, 0.5], [0, 0.62]] as const) { const e: P = [0.5 + Math.sin(a) * l, 0.02 + Math.cos(a) * l]; s.line([0.5, 0.02], e, 0.014, 0.01); for (let i = 0; i < 90; i++) { const t = 0.35 + 0.65 * s.r(), q = a + (s.r() - 0.5) * 2.5, f: P = [0.5 + (e[0] - 0.5) * t, 0.02 + (e[1] - 0.02) * t], n = 0.15 + 0.1 * s.r(); s.line(f, [f[0] + Math.sin(q) * n, f[1] + Math.cos(q) * n], 0.0075, 0.004, 'leaf', 0.72 + 0.55 * s.r()); } } },
    scale: s => { const fan = (at: P, a: number, l: number, depth: number): void => { const e: P = [at[0] + Math.sin(a) * l, at[1] + Math.cos(a) * l]; s.line(at, e, 0.021, 0.013, 'leaf', 0.78 + 0.4 * s.r()); if (!depth) return; for (let i = 0; i < 6; i++) { const t = 0.15 + 0.85 * (i / 6); fan([at[0] + (e[0] - at[0]) * t, at[1] + (e[1] - at[1]) * t], a + (i % 2 ? 1 : -1) * 0.62, l * 0.46 * (1 - 0.35 * t), depth - 1); } }; for (const a of [-0.62, 0.62, -0.3, 0.3, 0]) fan([0.5, 0], a, 0.72 - Math.abs(a) * 0.2, 2); },
    mass: s => { s.lum.fill(0.5); s.there.fill(1); for (let i = 0; i < 900; i++) s.leaf([s.r(), s.r()], s.r() * TAU, 0.1 + 0.05 * s.r(), {wide: 0.6, light: 0.55 + 0.5 * (i / 900), veins: 0}); },
    needlemass: s => { s.lum.fill(0.45); s.there.fill(1); for (let i = 0; i < 4500; i++) { const a = s.r() * TAU, p: P = [s.r(), s.r()], l = 0.05 + 0.04 * s.r(); s.line(p, [p[0] + Math.sin(a) * l, p[1] + Math.cos(a) * l], 0.011, 0.005, 'leaf', (0.5 + 0.55 * (i / 4500)) * (0.8 + 0.4 * s.r())); } },
    blossom: s => { s.twig([0.5, 0], 0, 0.9, 0, 0, () => undefined, {width: 0.014}); s.line([0.5, 0.25], [0.24, 0.6], 0.01, 0.006); s.line([0.5, 0.35], [0.78, 0.66], 0.01, 0.006); heads(s, 46, 0.085, 5, (x, y) => Math.max(1 - Math.abs(x - 0.5) / 0.2, disc(0.3, 0.55, 0.2)(x, y), disc(0.72, 0.6, 0.2)(x, y)) * (y > 0.08 && y < 0.92 ? 1 : 0), {heart: 0.17, wide: 0.9}); },
    panicle: s => { s.line([0.5, 0], [0.5, 0.95], 0.016, 0.006); heads(s, 230, 0.032, 4, cone(0.12, 0.98, 0.27), {heart: 0}); },
    mophead: s => heads(s, 130, 0.075, 4, disc(0.5, 0.5, 0.42), {heart: 0.1, wide: 0.75, squash: 0.95}),
    truss: s => { heads(s, 26, 0.13, 5, disc(0.5, 0.52, 0.38, 0.9), {heart: 0.12, wide: 0.7, squash: 0.85}); },
    rose: s => { s.line([0.5, 0], [0.5, 0.3], 0.02, 0.016, 'twig'); for (let k = 0; k < 5; k++) { const r = 0.44 - k * 0.075; s.flower([0.5, 0.54], r, [7, 6, 5, 4, 3][k]!, {heart: 0, wide: 0.62, squash: 0.96, turn: k * 1.1, light: 1.08 - k * 0.09}); } },
    umbel: s => { for (let i = 0; i < 15; i++) { const a = (i / 14 - 0.5) * 1.5, e: P = [0.5 + Math.sin(a) * 0.5, 0.15 + Math.cos(a) * 0.5]; s.line([0.5, 0.1], e, 0.01, 0.006, 'twig'); } heads(s, 260, 0.03, 5, (x, y) => 1 - Math.hypot((x - 0.5) / 0.47, (y - 0.68) / 0.22), {heart: 0.1}); },
    magnolia: s => { s.line([0.5, 0], [0.5, 0.25], 0.03, 0.03, 'twig'); for (const [a, l] of [[-0.62, 0.66], [0.62, 0.66], [-0.34, 0.76], [0.34, 0.76], [0, 0.8]] as const) s.leaf([0.5, 0.16], a, l, {wide: 0.46, belly: 0.62, tip: 0.6, veins: 0, fold: 0.06}); },
    bells: s => { s.twig([0.5, 0], 0, 0.92, 0, 0, () => undefined, {width: 0.016, curve: 0.1}); for (let i = 0; i < 34; i++) { const t = 0.08 + 0.86 * (i / 34), a = (i % 2 ? 1 : -1) * (0.8 + 0.7 * s.r()); s.leaf([0.5, t], a, 0.17, {wide: 0.42, belly: 0.75, tip: 0.5, veins: 0}); s.flower([0.5 + Math.sin(a) * 0.15, t + Math.cos(a) * 0.15], 0.06, 4, {heart: 0, wide: 0.8}); } },
    berries: s => { for (let i = 0; i < 60; i++) { const a = s.r() * TAU, d = Math.sqrt(s.r()) * 0.36, e: P = [0.5 + Math.sin(a) * d, 0.48 + Math.cos(a) * d * 0.8]; if (i < 24) s.line([0.5, 0.95], e, 0.01, 0.008, 'twig'); const l = 0.8 + 0.35 * s.r(); s.shape([e[0], e[1] - 0.055], 0, 0.11, 0.55, 'leaf', (u, v) => { const q = Math.hypot(u - 0.5, v); return q > 0.5 ? null : l * (1.1 - q * 0.9 + (Math.hypot(u - 0.68, v + 0.16) < 0.09 ? 0.6 : 0)); }); } },
    catkins: s => { for (let k = 0; k < 7; k++) { const x = 0.16 + 0.11 * k, l = 0.5 + 0.4 * s.r(); for (let i = 0; i < 46; i++) s.line([x, 1 - (i / 46) * l], [x + (s.r() - 0.5) * 0.1, 1 - (i / 46) * l - 0.02], 0.014, 0.01, 'leaf', 0.8 + 0.4 * s.r()); } },
    ivy: s => { s.spray((at, a, l) => s.hand(at, a, l, IVY, 0, 0.26), 0.2, {arms: 8, perArm: 4, open: 1.1}); },
    vine: s => { s.spray((at, a, l) => s.hand(at, a, l, VINE, 5, 0.4), 0.25, {arms: 6, perArm: 3, open: 1.15}); },
    fern: s => { s.line([0.5, 0], [0.5, 0.97], 0.018, 0.005, 'leaf', 0.8); for (let i = 0; i < 26; i++) for (const k of [-1, 1]) { const t = i / 26, l = 0.47 * Math.sin(Math.min(1, 0.28 + t * 2.4) * Math.PI / 2) * (1 - t) ** 0.8 + 0.02, at: P = [0.5, 0.06 + t * 0.9], a = k * (1.35 - 0.35 * t); s.line(at, [at[0] + Math.sin(a) * l, at[1] + Math.cos(a) * l], 0.007, 0.004, 'leaf', 0.9); for (let j = 0; j < 9; j++) for (const m of [-1, 1]) { const q = (j + 0.5) / 9 * l; s.leaf([at[0] + Math.sin(a) * q, at[1] + Math.cos(a) * q], a + m * 1.1, (0.035 * (1 - j / 11) + 0.006) * (1 - 0.45 * t), {wide: 0.5, veins: 0}); } } },
    clover: s => { for (let i = 0; i < 60; i++) { const a = s.r() * TAU, d = Math.sqrt(s.r()) * 0.4; s.leaf([0.5 + Math.sin(a) * d * 0.9, 0.5 + Math.cos(a) * d * 0.9], a + (s.r() - 0.5), 0.13, {wide: 0.8, belly: 0.55, tip: 0.7, veins: 0}); } },
    daisy: s => { s.line([0.5, 0], [0.5, 0.5], 0.016, 0.014, 'twig'); s.flower([0.5, 0.5], 0.46, 15, {heart: 0.27, wide: 0.92, squash: 0.97}); },
    spikes: s => { for (const [x, h] of [[0.5, 0.98], [0.28, 0.8], [0.72, 0.84]] as const) { s.line([0.5 + (x - 0.5) * 0.5, 0], [x, h], 0.012, 0.006, 'twig'); for (let i = 0; i < 80; i++) { const t = 0.3 + 0.7 * (i / 80), w = 0.075 * (1 - t) ** 0.35, k = (s.r() - 0.5) * 2; s.flower([0.5 + (x - 0.5) * (0.5 + 0.5 * t) + k * w, t * h], 0.034 * (1.2 - 0.6 * t), 4, {heart: 0, light: 1.05 - 0.25 * Math.abs(k)}); } } },
    globe: s => { for (let i = 0; i < 320; i++) { const a = s.r() * TAU, d = 0.44 * Math.sqrt(s.r()); s.flower([0.5 + Math.sin(a) * d, 0.5 + Math.cos(a) * d], 0.042, 6, {heart: 0.1, wide: 0.99, light: 1.12 - 0.5 * (d / 0.44) ** 3}); } },
    tulip: s => { s.line([0.5, 0], [0.5, 0.42], 0.03, 0.028, 'twig', 1.1); for (const [a, l] of [[-0.3, 0.55], [0.3, 0.55], [0, 0.58]] as const) s.leaf([0.5, 0.38], a, l, {wide: 0.58, belly: 0.42, tip: 0.8, veins: 0, fold: 0.05}); },
    lily: s => { s.line([0.5, 0], [0.5, 0.5], 0.02, 0.016, 'twig'); s.flower([0.5, 0.56], 0.43, 6, {heart: 0.13, wide: 1, squash: 0.9}); },
    iris: s => { s.line([0.5, 0], [0.5, 0.4], 0.022, 0.02, 'twig'); for (const [a, l, w] of [[-0.55, 0.42, 0.55], [0.55, 0.42, 0.55], [0, 0.55, 0.62], [-2.1, 0.36, 0.7], [2.1, 0.36, 0.7], [3.14, 0.34, 0.75]] as const) s.leaf([0.5, 0.42], a, l, {wide: w, belly: 0.62, tip: 0.5, veins: 0}); },
    bigleaf: s => s.leaf([0.5, 0.02], 0, 0.95, {wide: 0.72, belly: 0.42, tip: 1.05, veins: 10, fold: 0.1}),
    grassblades: s => blades(s, 42, 0.018, {from: 0.74}),
    plume: s => { s.line([0.5, 0], [0.5, 0.5], 0.012, 0.01, 'twig'); for (let i = 0; i < 620; i++) { const t = s.r(), y = 0.28 + 0.68 * t, k = s.r() * 2 - 1, w = 0.24 * Math.sin(Math.min(1, t * 2 + 0.15) * Math.PI / 2) * (1 - t) ** 0.55 + 0.01, x = 0.5 + k * w; s.line([0.5 + k * w * 0.35, y - 0.06], [x, y + 0.03], 0.007, 0.004, 'leaf', 0.75 + 0.45 * s.r()); } },
    foxtail: s => { s.line([0.5, 0], [0.5, 0.5], 0.016, 0.014, 'twig'); for (let i = 0; i < 520; i++) { const t = s.r(), y = 0.38 + 0.55 * t, a = (s.r() - 0.5) * 2.4, w = 0.13 * Math.sin((0.12 + 0.82 * t) * Math.PI) ** 0.5; s.line([0.5, y], [0.5 + Math.sin(a) * w * 1.6, y + Math.cos(a) * w * 0.8], 0.007, 0.003, 'leaf', 0.72 + 0.5 * s.r()); } },
    lavender: s => { for (let k = 0; k < 9; k++) { const x = 0.1 + 0.1 * k, h = 0.72 + 0.26 * s.r(); s.line([0.5 + (x - 0.5) * 0.6, 0], [x, h], 0.009, 0.007, 'twig', 1.1); for (let i = 0; i < 24; i++) { const t = i / 24; s.leaf([x + (i % 2 ? 1 : -1) * 0.006 - (x - 0.5) * 0.4 * (1 - t) * 0.3, h - 0.27 * (1 - t)], (i % 2 ? 1 : -1) * 0.7, 0.045 * (1.15 - 0.6 * t), {wide: 0.6, veins: 0}); } } },
    cushion: s => { for (let i = 0; i < 330; i++) { const x = s.r(), y = s.r() * 0.8; if (y > 0.25 + 0.5 * Math.sin(x * Math.PI)) continue; s.leaf([x, y], (s.r() - 0.5) * 2.4, 0.08, {wide: 0.35, veins: 0, light: 0.7 + 0.5 * y}); } },
    kale: s => { for (const [a, l] of [[-1.15, 0.5], [1.15, 0.5], [-0.65, 0.68], [0.65, 0.68], [0, 0.85]] as const) s.leaf([0.5, 0.04], a, l, {wide: 0.72, belly: 0.62, tip: 0.5, teeth: 9, veins: 6, fold: 0.08}); },
    lettuce: s => { for (let k = 0; k < 9; k++) { const a = (k / 8 - 0.5) * 2.5; s.leaf([0.5, 0.05], a, 0.72 - 0.16 * Math.abs(a) + 0.08 * s.r(), {wide: 0.75, belly: 0.72, tip: 0.4, teeth: 12, veins: 5, light: 1.1 - 0.08 * (k % 3)}); } },
    tomato: s => { for (const [a, t] of [[-1, 0.06], [1.05, 0.18], [-0.8, 0.36], [0.7, 0.46], [0, 0.5]] as const) { const e: P = [0.5 + Math.sin(a) * 0.36, t + Math.cos(a) * 0.36]; s.line([0.5, t], e, 0.01, 0.006, 'leaf', 0.9); for (let i = 0; i < 7; i++) s.leaf([0.5 + (e[0] - 0.5) * (0.25 + 0.75 * i / 6), t + (e[1] - t) * (0.25 + 0.75 * i / 6)], i === 6 ? a : a + (i % 2 ? 1 : -1) * 0.95, 0.19, {wide: 0.55, lobes: 2.6, tip: 1.1, veins: 0}); } s.line([0.5, 0], [0.5, 0.55], 0.018, 0.01, 'leaf', 0.9); },
    waterlily: s => { const cut = 0.22; s.shape([0.5, 0.04], 0, 0.92, 0.55, 'leaf', (u, v) => { const x = v, y = u - 0.5, d = Math.hypot(x, y), a = Math.atan2(x, -y); return d > 0.5 || Math.abs(a) < cut ? null : 1 + 0.1 * Math.cos(a * 11) - 0.3 * Math.max(0, d - 0.44) * 8; }); },
    wisteria: s => { s.line([0.5, 0], [0.5, 0.95], 0.012, 0.005, 'twig'); heads(s, 210, 0.04, 5, cone(0.02, 0.99, 0.2), {heart: 0, wide: 0.8}); },
    clematis: s => s.flower([0.5, 0.5], 0.47, 6, {heart: 0.2, wide: 0.98, squash: 0.97}),
    reedmace: s => { blades(s, 9, 0.022, {spread: 0.35, from: 0.75}); for (const [x, h] of [[0.42, 0.86], [0.56, 0.95]] as const) { s.line([0.5, 0], [x, h], 0.012, 0.01, 'leaf', 0.95); s.line([x, h - 0.24], [x, h - 0.04], 0.045, 0.045, 'twig', 0.8); } },
    bamboo: s => s.spray(leafOn(s, {wide: 0.17, belly: 0.3, tip: 1.2, veins: 0}), 0.25, {arms: 7, perArm: 4, open: 1.15}),
    sword: s => blades(s, 9, 0.055, {spread: 0.6, from: 0.7}),
    lobed: s => { for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.5, d = 0.32 + 0.14 * s.r(); s.line([0.5, 0.02], [0.5 + Math.sin(a) * d, 0.06 + Math.cos(a) * d], 0.009, 0.007, 'leaf', 0.85); s.hand([0.5 + Math.sin(a) * d, 0.06 + Math.cos(a) * d], a, 0.27, [[0, 1, 0.2], [0.75, 0.95, 0.19], [-0.75, 0.95, 0.19], [1.5, 0.8, 0.17], [-1.5, 0.8, 0.17]], 4, 0.3); } },
    strawberry: s => { for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.5, d = 0.3 + 0.12 * s.r(), e: P = [0.5 + Math.sin(a) * d, 0.05 + Math.cos(a) * d]; s.line([0.5, 0.02], e, 0.01, 0.008, 'leaf', 0.85); for (const q of [-1.25, 1.25, 0]) s.leaf(e, a + q, 0.22, {wide: 0.75, belly: 0.5, tip: 0.75, teeth: 7}); } },
    herb: s => s.spray(leafOn(s, {wide: 0.3, belly: 0.5, tip: 0.8, veins: 0}), 0.085, {arms: 11, perArm: 13, open: 0.55, arm: 0.5}),
};

export interface Sheet { size: number; /** the sheet and its smaller copies, RGBA, the lowest row first */ levels: Uint8Array[] }

/** How much of a square is there when it is cut at half. */
function coverage(d: Uint8Array, size: number, x0: number, y0: number, n: number, k: number): number {
    let c = 0;
    for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) if (d[(y * size + x) * 4 + 3]! * k >= 127.5) c++;
    return c / (n * n);
}

/** Paints the sheet, `size` dots wide. The smaller copies keep as much leaf as the large one has: otherwise crowns would grow thin from afar. */
export function paintSheet(size = 2048): Sheet {
    const n = size / ROW, out = new Uint8Array(size * size * 4);
    for (let i = 0; i < out.length; i += 4) out[i] = 118;
    CELLS.forEach((cell, k) => {
        const s = new Square(n * 2, k + 1), x0 = (k % ROW) * n, y0 = Math.floor(k / ROW) * n, rim = Math.ceil(n * RIM * 0.5), full = cell === 'mass' || cell === 'needlemass';
        PAINT[cell](s);
        // the drawing lies inside the rim
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            let lum = 0, twig = 0, heart = 0, c = 0;
            const u = ((x + 0.5) / n - RIM) / (1 - 2 * RIM), v = ((y + 0.5) / n - RIM) / (1 - 2 * RIM);
            for (const [a, b] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
                const sx = Math.floor((u + a / n) * s.n), sy = Math.floor((v + b / n) * s.n);
                if (sx < 0 || sy < 0 || sx >= s.n || sy >= s.n) { if (!full) continue; }
                const i = clamp(sy, 0, s.n - 1) * s.n + clamp(sx, 0, s.n - 1);
                if (!s.there[i]) continue;
                c++;
                lum += s.lum[i]!;
                if (s.ink[i] === 1) twig++;
                if (s.ink[i] === 2) heart++;
            }
            if (!c || (!full && (x < rim || y < rim || x >= n - rim || y >= n - rim))) continue;
            const o = ((y0 + y) * size + x0 + x) * 4, other = twig + heart;
            out[o] = clamp((lum / c) * 128, 0, 255);
            out[o + 1] = (other / c) * 255;
            out[o + 2] = other ? (heart / other) * 255 : 0;
            out[o + 3] = (c / 4) * 255;
        }
    });
    const levels = [out], want = CELLS.map((_, k) => coverage(out, size, (k % ROW) * n, Math.floor(k / ROW) * n, n, 1));
    for (let m = size / 2; m >= 1; m /= 2) {
        const from = levels.at(-1)!, d = new Uint8Array(m * m * 4);
        for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
            const i = (y * m + x) * 4;
            for (let c = 0; c < 4; c++) d[i + c] = (from[(y * 2 * m * 2 + x * 2) * 4 + c]! + from[(y * 2 * m * 2 + x * 2 + 1) * 4 + c]! + from[((y * 2 + 1) * m * 2 + x * 2) * 4 + c]! + from[((y * 2 + 1) * m * 2 + x * 2 + 1) * 4 + c]!) / 4;
        }
        levels.push(d);
    }
    for (let l = 1; l < levels.length; l++) {
        const m = size >> l, q = m / ROW;
        if (q < 2) break;
        CELLS.forEach((_, k) => {
            const x0 = (k % ROW) * q, y0 = Math.floor(k / ROW) * q;
            let lo = 0.5, hi = 6;
            for (let t = 0; t < 9; t++) { const mid = (lo + hi) / 2; if (coverage(levels[l]!, m, x0, y0, q, mid) < want[k]!) lo = mid; else hi = mid; }
            for (let y = y0; y < y0 + q; y++) for (let x = x0; x < x0 + q; x++) { const i = (y * m + x) * 4 + 3; levels[l]![i] = Math.min(255, levels[l]![i]! * hi); }
        });
    }
    return {size, levels};
}

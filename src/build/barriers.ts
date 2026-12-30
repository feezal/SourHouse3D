// Fences, hedges, railings and glass along a line. The line of the document is the middle of the thing, so a railing on
// a balcony stands exactly on the edge it was drawn on; posts stand on every corner and at even distances between.
import type {Barrier, Finish} from '../model/types.ts';
import type {V3} from '../geom/mesh.ts';
import {MeshBuilder, norm3} from '../geom/mesh.ts';
import type {FootPiece} from '../geom/foot-lines.ts';
import {gapRange, spreadBars, type GapRange} from '../geom/bars.ts';
import {offsetRing, runsOf, type Run} from '../geom/outside.ts';
import {deg, leftOf, mul, add, sub, norm, dot, dist, nearestOnSegment} from '../geom/vec.ts';
import {Model} from '../catalog/kit/index.ts';
import {random, spray, spread} from '../catalog/kit/plants.ts';
import type {Pt} from '../model/types.ts';
import type {Part} from './types.ts';

/** The looks of each kind; the first one is the default. */
export const BARRIER_STYLES: Record<Barrier['kind'], {id: string; name: {de: string; en: string}}[]> = {
    fence: [
        {id: 'pickets', name: {de: 'Lattenzaun', en: 'Picket fence'}}, {id: 'slats', name: {de: 'Querlatten', en: 'Horizontal slats'}},
        {id: 'privacy', name: {de: 'Sichtschutz', en: 'Privacy fence'}}, {id: 'mesh', name: {de: 'Stabmatten', en: 'Welded mesh'}},
        {id: 'ranch', name: {de: 'Koppelzaun', en: 'Paddock fence'}}, {id: 'gabion', name: {de: 'Gabionen', en: 'Gabions'}},
    ],
    hedge: [{id: 'cut', name: {de: 'Geschnitten', en: 'Trimmed'}}, {id: 'loose', name: {de: 'Freiwachsend', en: 'Natural'}}],
    railing: [
        {id: 'bars', name: {de: 'Stäbe', en: 'Upright bars'}}, {id: 'rails', name: {de: 'Querstäbe', en: 'Horizontal rails'}},
        {id: 'glazed', name: {de: 'Glasfelder', en: 'Glass panels'}}, {id: 'boards', name: {de: 'Holzbretter', en: 'Wooden boards'}},
        {id: 'panel', name: {de: 'Geschlossene Platten', en: 'Solid panels'}},
    ],
    glass: [{id: 'clamps', name: {de: 'Glasklemmen', en: 'Glass clamps'}}, {id: 'handrail', name: {de: 'Mit Handlauf', en: 'With handrail'}}],
};
const FALLBACK: Record<Barrier['kind'], Finish> = {
    fence: {material: 'wood', params: {species: 'larch'}}, hedge: {material: 'foliage'},
    railing: {material: 'metal-painted', color: '#3a3c3e'}, glass: {material: 'metal', params: {kind: 'steel'}},
};
const STEEL: Finish = {material: 'metal-painted', color: '#4b4f50'};
const GLASS: Finish = {material: 'glass'};

/** x positions of posts over a length: at both ends and evenly between, no further apart than `most`. */
export function posts(length: number, most: number): number[] {
    const n = Math.max(1, Math.ceil(length / most - 1e-6));
    return Array.from({length: n + 1}, (_, i) => (length * i) / n);
}

/** how wide a bar, a horizontal rail and a picket is; the post of a railing; how far down a railing's bars and rails begin */
const BAR = 0.012, RAIL = 0.014, PICKET = 0.075, POST = 0.04, FOOT = 0.09, HAND = 0.03, FIELD = 1.5;

/** Where the bars of one field begin. Without a wish: about 12 cm from middle to middle, as railings are sold. */
function barsIn(from: number, to: number, gap: number | undefined): number[] {
    if (gap !== undefined) return spreadBars(from, to, BAR, gap);
    const n = Math.ceil((to - from) / 0.122) - 1;
    return Array.from({length: Math.max(0, n)}, (_, i) => from + ((to - from) * (i + 1)) / (n + 1) - BAR / 2);
}
/** Where the horizontal rails of a railing begin, from below. */
function railsIn(h: number, gap: number | undefined): number[] {
    if (gap !== undefined) {
        const low = Math.min(FOOT, gap);
        return [low, ...spreadBars(low + RAIL, h - HAND, RAIL, gap)];
    }
    const n = Math.max(2, Math.round((h - 0.12) / 0.13));
    return Array.from({length: n}, (_, i) => FOOT + (i * (h - 0.16)) / n);
}
function picketsIn(length: number, gap: number | undefined): number[] {
    if (gap !== undefined) return spreadBars(0, length, PICKET, gap);
    const n = Math.max(1, Math.round((length - 0.05) / (PICKET + 0.05))), g = (length - n * PICKET) / (n + 1);
    return Array.from({length: n}, (_, i) => g + i * (PICKET + g));
}
const styleOf = (b: Pick<Barrier, 'kind' | 'style'>): string => b.style ?? BARRIER_STYLES[b.kind][0]!.id;

/** What `Barrier.barGap` is the distance of; null where it means nothing. */
export function barsOf(b: Pick<Barrier, 'kind' | 'style'>): 'bars' | 'rails' | 'pickets' | null {
    const style = styleOf(b);
    return b.kind === 'railing' && (style === 'bars' || style === 'rails') ? style : b.kind === 'fence' && style === 'pickets' ? style : null;
}
/** The clear gaps as they are built. */
export function barrierGaps(b: Barrier): GapRange | null {
    const kind = barsOf(b), out: number[] = [];
    const between = (from: number, to: number, at: readonly number[], w: number): void => {
        [...at, to].forEach((x, i) => out.push(Math.max(0, x - (i ? at[i - 1]! + w : from))));
    };
    if (!kind) return null;
    if (kind === 'rails') between(0, Math.max(0.05, b.height) - HAND, railsIn(Math.max(0.05, b.height), b.barGap), RAIL);
    else for (const {length} of runsOf(b)) {
        if (kind === 'pickets') between(0, length, picketsIn(length, b.barGap), PICKET);
        else {
            const each = length / (posts(length, FIELD).length - 1), to = each - POST / 2;
            if (to > POST / 2) between(POST / 2, to, barsIn(POST / 2, to, b.barGap), BAR);
        }
    }
    return gapRange(out);
}

export function barrierParts(b: Barrier, floor: number): Part[] {
    const y = floor + b.elevation, h = Math.max(0.05, b.height), style = styleOf(b), runs = runsOf(b);
    if (!runs.length) return [];
    if (b.kind === 'hedge') return hedge(b, y, h, style === 'loose');
    const m = new Model(), sharp = {r: 0};
    const box = (slot: string, x: [number, number], v: [number, number], z: [number, number], flags = {}): void => {
        if (x[1] - x[0] > 1e-3 && v[1] - v[0] > 1e-3) m.slot(slot, flags).box([(x[0] + x[1]) / 2, v[0], (z[0] + z[1]) / 2], [x[1] - x[0], v[1] - v[0], z[1] - z[0]], sharp);
    };
    const corner = new Set<string>();
    const post = (r: Run, x: number, slot: string, w: number, top: number, foot = -0.05, cap = 0): void => {
        // two runs share the post in their corner
        const at = `${(r.a.x + r.u.x * x).toFixed(3)},${(r.a.y + r.u.y * x).toFixed(3)}`;
        if (corner.has(at)) return;
        corner.add(at);
        box(slot, [x - w / 2, x + w / 2], [foot, top], [-w / 2, w / 2]);
        if (cap) box(slot, [x - w / 2 - cap, x + w / 2 + cap], [top, top + 0.012], [-w / 2 - cap, w / 2 + cap]);
    };
    /** upright pieces side by side in a field, evenly */
    const row = (from: number, to: number, w: number, gap: number, each: (x0: number, x1: number, i: number) => void): void => {
        const n = Math.max(1, Math.round((to - from - gap) / (w + gap))), g = (to - from - n * w) / (n + 1);
        for (let i = 0; i < n; i++) each(from + g + i * (w + g), from + g + i * (w + g) + w, i);
    };
    runs.forEach((r, k) => {
        const last = k === runs.length - 1 && !b.closed, L = r.length;
        m.group({at: [r.a.x, y, r.a.y], turn: deg(Math.atan2(r.u.y, r.u.x))}, () => {
            const fields = (most: number, make: (x0: number, x1: number) => void): void => {
                const at = posts(L, most);
                for (let i = 0; i + 1 < at.length; i++) make(at[i]!, at[i + 1]!);
            };
            if (b.kind === 'fence') {
                switch (style) {
                    case 'slats': case 'privacy': {
                        for (const x of posts(L, 1.8)) post(r, x, 'main', 0.09, h, -0.05, 0.008);
                        const solid = style === 'privacy', w = solid ? 0.14 : 0.07, gap = solid ? 0.004 : 0.022, room = h - 0.06 - (solid ? 0.04 : 0), n = Math.max(1, Math.round((room + gap) / (w + gap))), each = (room + gap) / n;
                        fields(1.8, (a, c) => {
                            for (let i = 0; i < n; i++) box('main', [a + 0.045, c - 0.045], [0.05 + i * each, 0.05 + i * each + each - gap], [-0.012, 0.012]);
                            if (solid) box('main', [a + 0.045, c - 0.045], [h - 0.05, h - 0.01], [-0.03, 0.03]);
                        });
                        break;
                    }
                    case 'mesh':
                        for (const x of posts(L, 2.5)) post(r, x, 'steel', 0.05, h + 0.03, -0.05);
                        fields(2.5, (a, c) => {
                            row(a, c, 0.006, 0.05, (x0, x1) => box('steel', [x0, x1], [0.03, h], [-0.003, 0.003]));
                            for (let v = 0.05; v < h; v += 0.2) for (const z of [-0.006, 0.006]) box('steel', [a, c], [v, v + 0.007], [z - 0.003, z + 0.003]);
                        });
                        break;
                    case 'ranch': {
                        for (const x of posts(L, 2.4)) post(r, x, 'main', 0.11, h, -0.05);
                        const n = Math.max(2, Math.round(h / 0.45));
                        for (let i = 0; i < n; i++) { const v = h * ((i + 0.75) / (n + 0.05)); box('main', [0, L], [v - 0.11, v], [0.055, 0.083]); }
                        break;
                    }
                    case 'gabion':
                        fields(2, (a, c) => {
                            box('stones', [a + 0.006, c - 0.006], [-0.05, h - 0.01], [-0.14, 0.14]);
                            for (const z of [-0.148, 0.148]) {
                                row(a, c, 0.006, 0.1, (x0, x1) => box('steel', [x0, x1], [-0.02, h], [z - 0.003, z + 0.003]));
                                for (let v = 0.02; v < h + 0.01; v += 0.1) box('steel', [a, c], [v - 0.003, v + 0.003], [z - 0.004, z + 0.004]);
                            }
                            row(a, c, 0.006, 0.1, (x0, x1) => box('steel', [x0, x1], [h - 0.006, h], [-0.148, 0.148]));
                        });
                        break;
                    default: {
                        for (const x of posts(L, 1.8)) post(r, x, 'main', 0.08, h - 0.08, -0.05);
                        for (const v of [h * 0.2, h * 0.76]) box('main', [0, L], [v - 0.035, v + 0.035], [0.04, 0.066]);
                        const s = m.slot('main'), t = 0.02;
                        const w = PICKET;
                        for (const x of picketsIn(L, b.barGap)) {
                            s.extrude([x + w / 2, 0.05, 0.076], [[-w / 2, 0], [w / 2, 0], [w / 2, h - 0.09], [0, h - 0.05], [-w / 2, h - 0.09]], t, {axis: 'z', r: 0});
                        }
                    }
                }
                return;
            }
            if (b.kind === 'railing') {
                const wood = style === 'boards', w = wood ? 0.07 : POST, most = style === 'glazed' || style === 'panel' ? 1.2 : FIELD;
                for (const x of posts(L, most)) post(r, x, 'main', w, h - 0.03, 0);
                // the handrail runs through; at a corner it covers the post
                box('main', [k || b.closed ? -0.024 : -w / 2, last ? L + w / 2 : L + 0.024], [h - 0.03, h], wood ? [-0.045, 0.045] : [-0.024, 0.024]);
                fields(most, (a, c) => {
                    const x0 = a + w / 2, x1 = c - w / 2;
                    if (style === 'glazed') {
                        box('glass', [x0 + 0.03, x1 - 0.03], [0.08, h - 0.08], [-0.005, 0.005], {glass: true});
                        for (const x of [x0, x1 - 0.045]) for (const v of [0.16, h - 0.2]) box('main', [x, x + 0.045], [v, v + 0.045], [-0.013, 0.013]);
                    } else if (style === 'panel') {
                        // a sheet in the railing's own finish between the posts, as on older balconies
                        box('main', [x0 + 0.012, x1 - 0.012], [0.07, h - 0.07], [-0.006, 0.006]);
                        for (const v of [0.05, h - 0.09]) box('main', [x0, x1], [v, v + 0.03], [-0.014, 0.014]);
                    } else if (style === 'rails') {
                        for (const v of railsIn(h, b.barGap)) box('main', [x0, x1], [v, v + RAIL], [-0.007, 0.007]);
                    } else if (wood) {
                        for (const v of [0.12, h - 0.16]) box('main', [x0, x1], [v, v + 0.06], [-0.035, -0.008]);
                        row(x0, x1, 0.12, 0.02, (p, q) => box('main', [p, q], [0.07, h - 0.05], [-0.008, 0.012]));
                    } else {
                        box('main', [x0, x1], [0.08, 0.105], [-0.0125, 0.0125]);
                        for (const x of barsIn(x0, x1, b.barGap)) box('main', [x, x + BAR], [0.105, h - HAND], [-0.006, 0.006]);
                    }
                });
                return;
            }
            const rail = style === 'handrail';
            fields(1.3, (a, c) => {
                box('glass', [a + 0.008, c - 0.008], [0.03, h - (rail ? 0.03 : 0)], [-0.008, 0.008], {glass: true});
                for (const x of [a + (c - a) * 0.2, a + (c - a) * 0.8]) box('main', [x - 0.025, x + 0.025], [0, 0.11], [-0.022, 0.022]);
            });
            if (rail) box('main', [0, L], [h - 0.035, h], [-0.021, 0.021]);
        });
    });
    const main = b.finish ?? FALLBACK[b.kind];
    const finish: Record<string, Finish> = {main, steel: style === 'mesh' && b.finish && b.finish.material !== 'wood' ? b.finish : STEEL, glass: GLASS, stones: b.finish && b.finish.material !== 'wood' ? b.finish : {material: 'gravel', color: '#96948f', params: {size: 0.08, shape: 'crushed'}}};
    return m.parts().map((p, i): Part => ({
        key: `barrier:${b.id}:${p.slot}:${i}`, ref: {kind: 'barrier', id: b.id, part: p.slot}, levelId: b.levelId, role: p.glass ? 'glass' : 'barrier', mesh: p.mesh, finish: finish[p.slot]!,
    }));
}

/** The line moved to the left by d, corners mitred. */
function beside(pts: readonly Pt[], closed: boolean, d: number): Pt[] {
    if (closed) return offsetRing(pts, d);
    return pts.map((p, i) => {
        const u = i ? norm(sub(p, pts[i - 1]!)) : norm(sub(pts[1]!, p)), v = i + 1 < pts.length ? norm(sub(pts[i + 1]!, p)) : u, a = leftOf(u), c = leftOf(v);
        return add(p, mul(add(a, c), d / Math.max(0.35, 1 + dot(a, c))));
    });
}

/** Trimmed or free: a body that keeps one from looking through, and sprays of leaves all over it. */
function hedge(b: Barrier, y: number, h: number, loose: boolean): Part[] {
    const m = new MeshBuilder(), half = Math.min(0.3, 0.14 + h * 0.16), closed = (b.closed ?? false) && b.points.length > 2, deep = 0.05, r = random(b.points.length * 7 + Math.round(h * 100));
    const pts = b.points.filter((p, i) => i === 0 || dist(p, b.points[i - 1]!) > 0.01), n = pts.length, sides = [beside(pts, closed, half - deep), beside(pts, closed, -(half - deep))] as const;
    const count = closed ? n : n - 1, low = y - 0.05, high = y + h - deep;
    const quad = (a: V3, c: V3, d: V3, e: V3, normal: V3): void => m.polygon([a, c, d, e], {normal});
    const area = runsOf(b).reduce((s, x) => s + x.length, 0) * (2 * h + 2 * half), size = Math.max(loose ? 0.24 : 0.17, Math.sqrt(area / 2600) * 1.25), each = (size * size) * 0.62;
    const cover = (o: V3, u: V3, v: V3, w: number, t: number, normal: V3): void => {
        const k = Math.round((w * t) / each);
        for (let i = 0; i < k; i++) {
            // evenly, but in no pattern: a low-discrepancy sequence
            const s = ((i + 0.5) * 0.7548777 + r() * 0.05) % 1, q = ((i + 0.5) * 0.5698403 + r() * 0.05) % 1, out = loose ? r() * 0.13 * Math.min(1, h) : r() * 0.035;
            const at: V3 = [o[0] + u[0] * w * s + v[0] * t * q + normal[0] * out, o[1] + u[1] * w * s + v[1] * t * q + normal[1] * out, o[2] + u[2] * w * s + v[2] * t * q + normal[2] * out];
            const lean: V3 = [normal[0] + (r() - 0.5) * 0.8, normal[1] + r() * 0.6, normal[2] + (r() - 0.5) * 0.8], l = Math.hypot(...lean);
            spray(m, r, at, [lean[0] / l, lean[1] / l, lean[2] / l], spread(r, size, 0.25), normal[1] > 0.5 ? normal : [normal[0] * 0.94, 0.34, normal[2] * 0.94]);
        }
    };
    for (let i = 0; i < count; i++) {
        const j = (i + 1) % n, [la, lb, ra, rb] = [sides[0][i]!, sides[0][j]!, sides[1][i]!, sides[1][j]!], u = norm(sub(pts[j]!, pts[i]!)), s = leftOf(u), len = dist(pts[i]!, pts[j]!);
        const P = (p: Pt, v: number): V3 => [p.x, v, p.y], U: V3 = [u.x, 0, u.y], left: V3 = [s.x, 0, s.y], right: V3 = [-s.x, 0, -s.y];
        quad(P(la, low), P(lb, low), P(lb, high), P(la, high), left);
        quad(P(ra, low), P(rb, low), P(rb, high), P(ra, high), right);
        quad(P(la, high), P(lb, high), P(rb, high), P(ra, high), [0, 1, 0]);
        cover(P(la, y), U, [0, 1, 0], dist(la, lb), h - deep, left);
        cover(P(ra, y), U, [0, 1, 0], dist(ra, rb), h - deep, right);
        cover(P(ra, high), U, left, len, 2 * (half - deep), [0, 1, 0]);
        for (const [end, go] of [[i === 0 && !closed, -1], [i === count - 1 && !closed, 1]] as const) if (end) {
            const [p, q] = go < 0 ? [la, ra] : [lb, rb], normal: V3 = [u.x * go, 0, u.y * go];
            quad(P(p, low), P(q, low), P(q, high), P(p, high), normal);
            cover(P(q, y), left, [0, 1, 0], 2 * (half - deep), h - deep, normal);
        }
    }
    return [{key: `barrier:${b.id}:foliage`, ref: {kind: 'barrier', id: b.id, part: 'foliage'}, levelId: b.levelId, role: 'barrier', mesh: m.build(), finish: b.finish ?? FALLBACK.hedge, doubleSided: true}];
}

/** The same along a foot line that rises and falls: built level, then every point is lifted by as much as the foot below it. */
export function followingParts(b: Barrier, chains: readonly (readonly FootPiece[])[]): Part[] {
    const all = new Map<string, {part: Part; mesh: MeshBuilder}>();
    for (const chain of chains) {
        if (!chain.length) continue;
        const first = chain[0]!, round = chains.length === 1 && b.closed === true && dist(first.a, chain.at(-1)!.b) < 1e-6;
        const near = (x: number, z: number): {lift: number; along: Pt; rise: number} => {
            let best = {d: Infinity, lift: 0, along: {x: 1, y: 0}, rise: 0};
            for (const {a, b: c, za, zb} of chain) {
                const q = nearestOnSegment({x, y: z}, a, c), l = dist(a, c);
                if (q.d < best.d - 1e-9) best = {d: q.d, lift: za + (zb - za) * q.t, along: norm(sub(c, a)), rise: (zb - za) / l};
            }
            return best;
        };
        for (const part of barrierParts({...b, points: round ? chain.map(p => p.a) : [first.a, ...chain.map(p => p.b)], closed: round, elevation: 0}, 0)) {
            let o = all.get(part.key);
            if (!o) all.set(part.key, o = {part, mesh: new MeshBuilder()});
            const {positions: p, normals: n, uvs, indices} = part.mesh, base = o.mesh.vertexCount;
            for (let i = 0; i < p.length / 3; i++) {
                const [x, y, z] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!], ny = n[i * 3 + 1]!, at = near(x, z);
                o.mesh.vertex([x, y + at.lift, z], norm3([n[i * 3]! - ny * at.rise * at.along.x, ny, n[i * 3 + 2]! - ny * at.rise * at.along.y]), uvs[i * 2]!, uvs[i * 2 + 1]!);
            }
            for (let i = 0; i < indices.length; i += 3) o.mesh.triangle(base + indices[i]!, base + indices[i + 1]!, base + indices[i + 2]!);
        }
    }
    return [...all.values()].map(({part, mesh}) => ({...part, mesh: mesh.build()}));
}

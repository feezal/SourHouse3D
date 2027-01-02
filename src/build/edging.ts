// What an area is bordered with, piece by piece along its outline: kerbs, a strip of steel, a row of setts, bricks, timber, boulders. Every piece is as
// wide as the border and wedge-shaped where the outline bends, as a gardener sets them.
import type {EdgingStyle, Pt, Zone} from '../model/types.ts';
import {MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import {add, cross, dist, dot, leftOf, lerp, mul, norm, sub} from '../geom/vec.ts';
import {random} from '../catalog/kit/plants.ts';

interface Row { /** how long a piece is; 0: it is bent along the whole side */ long: number; gap: number; /** its upper edges are broken by */ bevel: number; /** and it is off by, at most */ wild: number }
const ROWS: Record<EdgingStyle, Row> = {
    kerb: {long: 1, gap: 0.003, bevel: 0.006, wild: 0}, steel: {long: 0, gap: 0, bevel: 0.001, wild: 0}, setts: {long: 0.11, gap: 0.009, bevel: 0.011, wild: 0.007}, clinker: {long: 0.125, gap: 0.008, bevel: 0.004, wild: 0.002},
    sleepers: {long: 1.2, gap: 0.004, bevel: 0.008, wild: 0.003}, boards: {long: 0, gap: 0, bevel: 0.003, wild: 0}, stones: {long: 0.34, gap: 0.01, bevel: 0, wild: 0.3}, gabion: {long: 0.16, gap: 0.006, bevel: 0.02, wild: 0.02},
};
/** A place between two stations of the two edges of the border. */
interface Across { l: Pt; r: Pt }
/** One piece: its cross-section drawn along the places, with closed ends. */
function bar(m: MeshBuilder, at: readonly Across[], top: (p: Pt) => number, foot: (p: Pt) => number, bevel: number, up = 0, along = 0): void {
    const n = at.length, width = dist(at[0]!.l, at[0]!.r), k = Math.min(0.3, bevel / Math.max(1e-6, width));
    const rings = at.map(({l, r}): V3[] => {
        const tl = top(l) + up, tr = top(r) + up, a = lerp(l, r, k), b = lerp(r, l, k);
        return [[l.x, foot(l), l.y], [l.x, tl - bevel, l.y], [a.x, tl, a.y], [b.x, tr, b.y], [r.x, tr - bevel, r.y], [r.x, foot(r), r.y]];
    });
    const s = [along];
    for (let i = 1; i < n; i++) s.push(s[i - 1]! + dist(lerp(at[i]!.l, at[i]!.r, 0.5), lerp(at[i - 1]!.l, at[i - 1]!.r, 0.5)));
    // round the section, for a texture that runs on over the edge
    const v = [0];
    for (let j = 1; j < 6; j++) { const a = rings[0]![j - 1]!, b = rings[0]![j]!; v.push(v[j - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); }
    const out = at.map(({l, r}) => { const d = norm(sub(l, r)); return [d.x, d.y] as const; });
    for (let j = 0; j < 5; j++) {
        const nx = [1, 0.7, 0, -0.7, -1][j]!, ny = [0, 0.7, 1, 0.7, 0][j]!;
        const ids = rings.map((g, i) => [g[j]!, g[j + 1]!].map((p, q) => m.vertex(p, norm3([out[i]![0] * nx, ny, out[i]![1] * nx]), s[i], v[j + q])));
        for (let i = 0; i + 1 < n; i++) { const [a, b] = ids[i]!, [c, d] = ids[i + 1]!; m.triangle(a!, b!, c!); m.triangle(b!, d!, c!); }
    }
    for (const end of [0, n - 1]) {
        const g = rings[end]!, o = out[end]!, back = end === 0 ? 1 : -1, normal: V3 = [o[1] * back, 0, -o[0] * back], ids = g.map((p, j) => m.vertex(p, normal, [0, 0, k, 1 - k, 1, 1][j]! * width, p[1]));
        for (let j = 1; j < 5; j++) if (end) m.triangle(ids[0]!, ids[j]!, ids[j + 1]!); else m.triangle(ids[0]!, ids[j + 1]!, ids[j]!);
    }
}
/** A boulder: a ball that has been out in the weather. */
function boulder(m: MeshBuilder, c: Pt, y: number, size: V3, turn: number, r: () => number): void {
    const N = 9, M = 5, co = Math.cos(turn), si = Math.sin(turn), ph = [r() * 6, r() * 6, r() * 6], rows: number[][] = [];
    const point = (i: number, j: number): V3 => {
        const a = i / N * Math.PI * 2, b = j / M * Math.PI * 0.62, k = 1 + 0.13 * Math.sin(2 * a + ph[0]!) * Math.sin(b) + 0.07 * Math.sin(3 * a + ph[1]!) * Math.sin(b) + 0.06 * Math.cos(2 * b + ph[2]!), x = Math.sin(b) ** 0.8 * Math.cos(a) * size[0] * k, z = Math.sin(b) ** 0.8 * Math.sin(a) * size[2] * k;
        return [c.x + x * co - z * si, y + (Math.cos(b) * k + 0.36) * size[1] / 1.36, c.y + x * si + z * co];
    };
    for (let j = 0; j <= M; j++) rows.push(Array.from({length: N}, (_, i) => {
        const p = point(i, j), e = 0.05, u = point(i + e, j), w = point(i, Math.max(0.02, j) + e), q = point(i, Math.max(0.02, j)), d = [u[0] - q[0], u[1] - q[1], u[2] - q[2]], f = [w[0] - q[0], w[1] - q[1], w[2] - q[2]];
        const nn: V3 = [d[1]! * f[2]! - d[2]! * f[1]!, d[2]! * f[0]! - d[0]! * f[2]!, d[0]! * f[1]! - d[1]! * f[0]!], away = nn[0] * (p[0] - c.x) + nn[1] * (p[1] - y) + nn[2] * (p[2] - c.y);
        return m.vertex(p, j ? norm3(away < 0 ? [-nn[0], -nn[1], -nn[2]] : nn) : [0, 1, 0], p[0] + p[1] * 0.3, p[2] + p[1]);
    }));
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const a = rows[j]![i]!, b = rows[j]![(i + 1) % N]!, d = rows[j + 1]![i]!, e = rows[j + 1]![(i + 1) % N]!;
        if (j) m.triangle(a, b, d);
        m.triangle(b, e, d);
    }
}

const SHARP = Math.cos(22 * Math.PI / 180);
/** The outline cut at its corners: each side, bent or not, with the two edges of a border on it, mitred where sides meet. */
function sidesOf(ring: readonly Pt[], width: number): Across[][] {
    const n = ring.length, dir = ring.map((p, i) => norm(sub(ring[(i + 1) % n]!, p))), sharp = ring.map((_, i) => dot(dir[(i + n - 1) % n]!, dir[i]!) < SHARP);
    const at = ring.map((p, i): Across => { const a = leftOf(dir[(i + n - 1) % n]!), b = leftOf(dir[i]!), o = mul(add(a, b), width / 2 / Math.max(0.3, 1 + dot(a, b))); return {l: add(p, o), r: sub(p, o)}; });
    const first = Math.max(0, sharp.indexOf(true)), out: Across[][] = [[at[first]!]];
    for (let k = 1; k <= n; k++) {
        const i = (first + k) % n;
        out.at(-1)!.push(at[i]!);
        if (sharp[i] && k < n) out.push([at[i]!]);
    }
    return out;
}
/** A side cut into pieces as near to that length as comes out even. `phase`: the next course lies over the joints of this one. */
function piecesOf(side: readonly Across[], long: number, gap: number, phase = 0): Across[][] {
    const s = [0];
    for (let i = 1; i < side.length; i++) s.push(s[i - 1]! + dist(lerp(side[i]!.l, side[i]!.r, 0.5), lerp(side[i - 1]!.l, side[i - 1]!.r, 0.5)));
    const total = s.at(-1)!, n = Math.max(1, Math.round(total / long)), e = total / n;
    const place = (x: number): Across => { let i = 1; while (i < s.length - 1 && s[i]! < x) i++; const t = (x - s[i - 1]!) / Math.max(1e-9, s[i]! - s[i - 1]!); return {l: lerp(side[i - 1]!.l, side[i]!.l, t), r: lerp(side[i - 1]!.r, side[i]!.r, t)}; };
    const cuts = phase && n > 1 ? [0, ...Array.from({length: n}, (_, i) => (i + 0.5) * e), total] : Array.from({length: n + 1}, (_, i) => i * e);
    return cuts.slice(1).map((b, i) => { const a = cuts[i]!, lo = a + (i ? gap / 2 : 0), hi = b - (i < cuts.length - 2 ? gap / 2 : 0); return [place(lo), ...side.filter((_, k) => s[k]! > lo + 0.01 && s[k]! < hi - 0.01), place(hi)]; });
}

export interface Ends { /** height of its top at a place */ top(p: Pt): number; foot(p: Pt): number; /** nothing is set there: a house, another border */ skip(p: Pt): boolean }
/** The border of an area as it is set, flat on the ground. */
export function edgingMesh(z: Pick<Zone, 'id' | 'polygon'>, style: EdgingStyle, width: number, e: Ends): MeshBuilder {
    const m = new MeshBuilder(), row = ROWS[style], r = random([...z.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 99991, 3));
    for (const side of sidesOf(z.polygon, width)) {
        const bent = row.long === 0, long = bent ? 1 : style === 'stones' ? Math.max(0.14, width * 1.2) : row.long;
        let along = 0;
        for (const piece of piecesOf(side, long, row.gap)) {
            const a = piece[0]!, b = piece.at(-1)!, mid = lerp(lerp(a.l, a.r, 0.5), lerp(b.l, b.r, 0.5), 0.5), l = dist(lerp(a.l, a.r, 0.5), lerp(b.l, b.r, 0.5)), from = along;
            along += l;
            if (e.skip(mid) || l < 0.01) continue;
            if (style === 'stones') {
                const h = (e.top(mid) - e.foot(mid)) * (0.75 + 0.5 * r()), d = sub(b.l, a.l);
                boulder(m, add(mid, mul(leftOf(norm(d)), (r() - 0.5) * width * 0.12)), e.foot(mid), [l * (0.5 + 0.1 * r()), h, width / 2 * (0.85 + 0.25 * r())], Math.atan2(d.y, d.x) + (r() - 0.5) * 0.5, r);
                continue;
            }
            const off = (): number => (r() - 0.5) * row.wild, moved = row.wild && piece.length === 2 ? piece.map(({l: p, r: q}) => { const u = norm(sub(q, p)); return {l: add(p, mul(u, off())), r: add(q, mul(u, off()))}; }) : piece;
            // a piece of wood has its grain somewhere else than the next one
            bar(m, style === 'kerb' || bent ? piece : moved, e.top, e.foot, row.bevel, off() * 0.7, bent ? from : r() * 7);
        }
    }
    return m;
}
/** The wall of a raised bed of planks, or of bent sheet. */
export function raisedMesh(z: Pick<Zone, 'id' | 'polygon'>, style: 'boards' | 'steel', width: number, e: Ends): {walls: MeshBuilder; posts: MeshBuilder} {
    const walls = new MeshBuilder(), posts = new MeshBuilder(), inwards = z.polygon.reduce((s, p, i) => s + cross(p, z.polygon[(i + 1) % z.polygon.length]!), 0) > 0 ? -1 : 1, PLANK = 0.145;
    sidesOf(z.polygon, width).forEach((side, k) => {
        const high = e.top(side[0]!.l) - Math.min(...side.map(a => e.foot(a.l))), n = style === 'steel' ? 1 : Math.max(1, Math.round(high / PLANK)), h = high / n, top = e.top(side[0]!.l);
        for (let i = 0; i < n; i++) {
            const hi = top - i * h, lo = (p: Pt): number => (i === n - 1 ? Math.min(hi - 0.01, e.foot(p)) - 0.1 : hi - h + 0.004);
            // at a corner one plank runs through, in the next course the other
            bar(walls, side, () => hi, lo, style === 'steel' ? 0.002 : 0.004, 0, k * 1.7 + i * 2.3);
        }
        if (style === 'steel') return;
        for (const piece of piecesOf(side, 1.2, 0).map(p => p[0]!)) {
            const d = mul(norm(sub(piece.l, piece.r)), inwards), at = add(lerp(piece.l, piece.r, 0.5), mul(d, width / 2 + 0.035)), u = leftOf(d), c = (x: number, y: number): Pt => add(at, add(mul(d, x * 0.035), mul(u, y * 0.035)));
            bar(posts, [{l: c(-1, -1), r: c(1, -1)}, {l: c(-1, 1), r: c(1, 1)}], () => top - 0.02, p => e.foot(p) - 0.1, 0.003);
        }
    });
    return {walls, posts};
}

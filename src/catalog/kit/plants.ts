// Greenery from code: leaves, sprays of leaves for crowns and hedges, flowers, tufts. Used by the plants of the catalogue
// and by the flower beds, meadows and hedges outside. No pictures with holes: a leaf has the shape of a leaf.
// Everything is meant to be seen from both sides (`doubleSided`). The normals do not follow each leaf but the shape the
// plant has as a whole — that is what makes a crown look round and soft instead of like crumpled paper.
import {MeshBuilder, norm3, type V3} from '../../geom/mesh.ts';
import {random} from './cabinet.ts';

export {random};
export type Rnd = () => number;
const add3 = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const spread = (r: Rnd, v: number, by: number): number => v * (1 + (r() * 2 - 1) * by);
/** Evenly spread directions, `i` of `n`; from = lowest y (−1 = the whole ball). */
export function direction(i: number, n: number, from = -1, turn = 0): V3 {
    const y = 1 - ((i + 0.5) / n) * (1 - from), r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + turn;
    return [Math.cos(a) * r, y, Math.sin(a) * r];
}
function sideways(n: V3, angle: number): [V3, V3] {
    const s = norm3(Math.abs(n[1]) > 0.9 ? cross(n, [1, 0, 0]) : cross([0, 1, 0], n)), t = cross(n, s), c = Math.cos(angle), k = Math.sin(angle);
    return [add3([s[0] * c, s[1] * c, s[2] * c], t, k), add3([t[0] * c, t[1] * c, t[2] * c], s, -k)];
}

/** A blade or long leaf: from `at` in direction `yaw`, rising with `lean` (0 upright … 90 flat) and bending over by `bend` degrees. 2·seg − 1 triangles. */
export function blade(b: MeshBuilder, at: V3, yaw: number, lean: number, length: number, width: number, bend = 40, seg = 3, belly = 0.4): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), side: V3 = [-s, 0, c], rad = Math.PI / 180;
    let p = at, prev: [number, number] | null = null;
    for (let i = 0; i <= seg; i++) {
        const t = i / seg, w = i === seg ? 0 : (width / 2) * (t < belly ? 0.55 + 0.45 * (t / belly) : 1 - 0.8 * ((t - belly) / (1 - belly)) ** 2);
        const a = (lean + bend * t) * rad, n = norm3([-Math.cos(a) * c * 0.5, 0.75 + Math.sin(a) * 0.4, -Math.cos(a) * s * 0.5]);
        if (i === seg) {
            b.triangle(prev![0], prev![1], b.vertex(p, n, length * t, 0));
            break;
        }
        const l = b.vertex(add3(p, side, -w), n, length * t, -w), r = b.vertex(add3(p, side, w), n, length * t, w);
        if (prev) { b.triangle(prev[0], prev[1], r); b.triangle(prev[0], r, l); }
        prev = [l, r];
        const q = (lean + bend * (t + 0.5 / seg)) * rad;
        p = [p[0] + (Math.sin(q) * c * length) / seg, p[1] + (Math.cos(q) * length) / seg, p[2] + (Math.sin(q) * s * length) / seg];
    }
}

/**
 * A spray of leaves: a small ragged star that lies across `n`, dished, with `tips` leaves (`tips` · 2 triangles).
 * `soft` = the normal used for the light.
 */
export function spray(b: MeshBuilder, r: Rnd, at: V3, n: V3, size: number, soft: V3, tips = 4): void {
    // its front has to look to where the crown looks: seen from behind the light would turn round, and leaves go black
    if (n[0] * soft[0] + n[1] * soft[1] + n[2] * soft[2] < 0) n = [-n[0], -n[1], -n[2]];
    const [u, v] = sideways(n, r() * 6.28), k = tips * 2, ou = r() * 1.2, ov = r() * 1.2, ring: number[] = [];
    const c = b.vertex(add3(at, n, size * 0.12), soft, ou, ov);
    for (let i = 0; i < k; i++) {
        const a = ((i + (r() - 0.5) * 0.5) / k) * 6.283, l = i % 2 ? size * (0.2 + 0.08 * r()) : size * (0.42 + 0.16 * r()), x = Math.cos(a) * l, y = Math.sin(a) * l;
        ring.push(b.vertex(add3(add3(add3(at, u, x), v, y), n, i % 2 ? 0.05 * size : -size * 0.14), norm3(mix3(soft, norm3(add3(add3([0, 0, 0], u, x), v, y)), 0.22)), ou + x, ov + y));
    }
    for (let i = 0; i < k; i++) b.triangle(c, ring[i]!, ring[(i + 1) % k]!);
}

/** A lumpy ball that fills a crown from within, so that one does not look through it. */
export function core(b: MeshBuilder, r: Rnd, at: V3, radius: V3, seg = 7, rows = 4): void {
    const ids: number[][] = [], turn = r() * 6;
    for (let j = 0; j <= rows; j++) {
        const la = (j / rows - 0.5) * Math.PI, row: number[] = [];
        for (let i = 0; i <= seg; i++) {
            const a = ((i % seg) / seg) * 6.283 + turn, k = 0.88 + 0.12 * Math.sin(i % seg * 2.7 + j * 1.9);
            const d: V3 = [Math.cos(la) * Math.cos(a), Math.sin(la), Math.cos(la) * Math.sin(a)];
            row.push(b.vertex([at[0] + d[0] * radius[0] * k, at[1] + d[1] * radius[1] * k, at[2] + d[2] * radius[2] * k], norm3([d[0], d[1] + 0.15, d[2]]), (i / seg) * radius[0] * 6.28, la * radius[1]));
        }
        ids.push(row);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
        const [p, q, s, t] = [ids[j]![i]!, ids[j]![i + 1]!, ids[j + 1]![i + 1]!, ids[j + 1]![i]!];
        if (j > 0) b.triangle(p, s, q);
        if (j < rows - 1) b.triangle(p, t, s);
    }
}

/** A round stem through points, thinner towards the end. */
export function limb(b: MeshBuilder, path: readonly V3[], r0: number, r1: number, seg = 6): void {
    const rows: number[][] = [];
    let run = 0;
    path.forEach((p, k) => {
        const d = norm3(add3(path[Math.min(path.length - 1, k + 1)]!, path[Math.max(0, k - 1)]!, -1)), [u, v] = sideways(d, 0), t = k / (path.length - 1), r = r0 + (r1 - r0) * t;
        if (k) run += Math.hypot(...add3(p, path[k - 1]!, -1));
        rows.push(Array.from({length: seg + 1}, (_, i) => {
            const a = (i / seg) * 6.2832, n = add3(add3([0, 0, 0], u, Math.cos(a)), v, Math.sin(a));
            return b.vertex(add3(p, n, r), n, (i / seg) * 6.28 * r0, run);
        }));
    });
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < seg; i++) {
        const [p, q, s, t] = [rows[k]![i]!, rows[k]![i + 1]!, rows[k + 1]![i + 1]!, rows[k + 1]![i]!];
        b.triangle(p, q, s);
        b.triangle(p, s, t);
    }
}

/** An open flower that looks along n: petals around a middle. `petals` · 2 triangles (and 5 for the middle in `eye`). */
export function bloom(b: MeshBuilder, r: Rnd, at: V3, n: V3, radius: number, petals = 5, cup = 0.25, eye?: MeshBuilder): void {
    const [u, v] = sideways(n, r() * 6), k = petals * 2, m = b.vertex(at, n, 0, 0), ring: number[] = [];
    for (let i = 0; i < k; i++) {
        const a = (i / k) * 6.283, l = i % 2 ? radius * 0.55 : radius;
        ring.push(b.vertex(add3(add3(add3(at, u, Math.cos(a) * l), v, Math.sin(a) * l), n, radius * cup * (i % 2 ? 0.6 : 1)), norm3(add3(n, [0, 0.5, 0])), Math.cos(a) * l, Math.sin(a) * l));
    }
    for (let i = 0; i < k; i++) b.triangle(m, ring[i]!, ring[(i + 1) % k]!);
    if (!eye) return;
    const e = eye.vertex(add3(at, n, radius * 0.3), n), er = Array.from({length: 5}, (_, i) => eye.vertex(add3(add3(add3(at, u, Math.cos(i * 1.2566) * radius * 0.3), v, Math.sin(i * 1.2566) * radius * 0.3), n, radius * 0.14), n));
    for (let i = 0; i < 5; i++) eye.triangle(e, er[i]!, er[(i + 1) % 5]!);
}
/** A flower spike (lavender, salvia, foxglove): a slim double cone. 12 triangles. */
export function spike(b: MeshBuilder, r: Rnd, at: V3, dir: V3, length: number, radius: number): void {
    const [u, v] = sideways(dir, r() * 6), rows = [0.25, 1].map((_, j) => Array.from({length: 4}, (_, i) => {
        const a = i * 1.5708 + j * 0.78, n = add3(add3([0, 0, 0], u, Math.cos(a)), v, Math.sin(a)), t = j ? 0.62 : 0.12, w = radius * (j ? 0.75 : 1);
        return b.vertex(add3(add3(at, dir, length * t), n, w), norm3(add3(n, [0, 0.4, 0])), a * radius, length * t);
    }));
    const top = b.vertex(add3(at, dir, length), dir), low = rows[0]!, high = rows[1]!;
    for (let i = 0; i < 4; i++) {
        const k = (i + 1) % 4;
        b.triangle(low[i]!, low[k]!, high[i]!);
        b.triangle(low[k]!, high[k]!, high[i]!);
        b.triangle(high[i]!, high[k]!, top);
    }
}
/** A stalk: a thin three-cornered blade from a to c. */
export function stalk(b: MeshBuilder, a: V3, c: V3, width = 0.005): void {
    const n: V3 = [0, 1, 0], w = width / 2;
    for (const s of [[w, 0], [0, w]] as const) b.triangle(b.vertex([a[0] - s[0], a[1], a[2] - s[1]], n), b.vertex([a[0] + s[0], a[1], a[2] + s[1]], n, width), b.vertex(c, n, 0, 0.1));
}

export type FlowerKind = 'daisy' | 'spike' | 'ball' | 'tulip' | 'none';
/**
 * One perennial or tuft on `at`: leaves in a tuft, and `heads` flowers above them.
 * `leaves`, `petals`, `eye` = where the triangles go.
 */
export function perennial(
    o: {leaves: MeshBuilder; petals: MeshBuilder; eye?: MeshBuilder}, r: Rnd, at: V3, kind: FlowerKind,
    size: {height: number; spread: number; leaves?: number; heads?: number; width?: number; head?: number},
): void {
    const {height: h, spread: w} = size, count = size.leaves ?? 9, heads = kind === 'none' ? 0 : size.heads ?? 5;
    const upright = kind === 'spike' || kind === 'tulip', long = Math.hypot(h * (heads ? 0.62 : 0.95), w * 0.5);
    for (let i = 0; i < count; i++) {
        const yaw = i * 2.4 + r(), inner = i / count;
        blade(o.leaves, [at[0] + Math.cos(yaw) * w * 0.08, at[1], at[2] + Math.sin(yaw) * w * 0.08], yaw, 8 + inner * (upright ? 26 : 38), spread(r, long, 0.22), spread(r, size.width ?? 0.04, 0.25), 30 + inner * 55, 3);
    }
    for (let i = 0; i < heads; i++) {
        const a = i * 2.4 + r() * 0.8, d = w * 0.42 * Math.sqrt((i + 0.4) / heads), top: V3 = [at[0] + Math.cos(a) * d, at[1] + spread(r, h, 0.13) * (1 - 0.18 * (d / (w * 0.42))), at[2] + Math.sin(a) * d];
        const steep = kind === 'spike' ? 0.5 : 1.4, out = norm3([Math.cos(a) * d * steep, h * 0.7, Math.sin(a) * d * steep]), foot: V3 = [at[0] + Math.cos(a) * d * 0.25, at[1], at[2] + Math.sin(a) * d * 0.25];
        const head = size.head ?? 0.035;
        if (kind === 'spike') {
            const l = h * 0.38;
            stalk(o.leaves, foot, top, 0.008);
            spike(o.petals, r, add3(top, out, -l), out, l, head * 0.5);
            continue;
        }
        stalk(o.leaves, foot, top, 0.009);
        if (kind === 'ball') core(o.petals, r, top, [head, head * 0.85, head], 6, 3);
        else if (kind === 'tulip') bloom(o.petals, r, add3(top, out, -head * 0.6), out, head, 3, 1.5);
        else bloom(o.petals, r, top, norm3([out[0] + (r() - 0.5) * 0.5, out[1], out[2] + (r() - 0.5) * 0.5]), spread(r, head, 0.2), 6, 0.12, o.eye);
    }
}
/** Where plants stand: evenly spread over the box, in no order one could see; `gap` = the usual distance. */
export function* scatter(box: {minX: number; minY: number; maxX: number; maxY: number}, gap: number, r: Rnd): Generator<{x: number; y: number}> {
    const dy = gap * 0.866;
    for (let y = box.minY + dy / 2, k = 0; y < box.maxY; y += dy, k++) {
        for (let x = box.minX + (k % 2 ? gap : gap / 2); x < box.maxX + gap / 2; x += gap) yield {x: x + (r() - 0.5) * gap * 0.75, y: y + (r() - 0.5) * gap * 0.75};
    }
}

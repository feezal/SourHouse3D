// The shapes behind the kit (see index.ts). Each function returns a mesh around its own origin; the `Shaper` places it.
import {MeshBuilder, norm3} from '../../geom/mesh.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';

export type P2 = [number, number];
const RAD = Math.PI / 180;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Smooth normals across everything that touches, whatever face it was made with. */
export function smooth(m: MeshData): MeshData {
    const sums = new Map<string, V3>();
    const keys: string[] = [];
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
        const k = `${Math.round(p[i]! * 2e4)},${Math.round(p[i + 1]! * 2e4)},${Math.round(p[i + 2]! * 2e4)}`;
        keys.push(k);
        if (!sums.has(k)) sums.set(k, [0, 0, 0]);
    }
    const at = (i: number): V3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [m.indices[t]!, m.indices[t + 1]!, m.indices[t + 2]!];
        const n = cross(sub(at(b), at(a)), sub(at(c), at(a)));
        for (const i of [a, b, c]) {
            const s = sums.get(keys[i]!)!;
            s[0] += n[0];
            s[1] += n[1];
            s[2] += n[2];
        }
    }
    const normals = new Float32Array(p.length);
    keys.forEach((k, i) => normals.set(norm3(sums.get(k)!), i * 3));
    return {...m, normals};
}

const autoSeg = (r: number): number => (r < 0.013 ? 1 : r < 0.05 ? 2 : 3);

/** Bottom centre at the origin. `div` subdivides the flat parts (for bending), `warp` moves the finished points. */
export function roundedBox(size: V3, r = 0.004, seg = autoSeg(r), div: V3 = [1, 1, 1], warp?: (p: V3) => V3): MeshData {
    const b = new MeshBuilder();
    const half: V3 = [size[0] / 2, size[1] / 2, size[2] / 2];
    const rr = Math.max(0, Math.min(r, half[0], half[1], half[2]));
    const inner = half.map(h => h - rr) as V3;
    const samples = (axis: number): {c: number; a: number}[] => {
        const out: {c: number; a: number}[] = [], n = Math.max(1, Math.round(div[axis]!));
        if (rr > 0) for (let s = 0; s < seg; s++) out.push({c: -inner[axis]!, a: -45 + 45 * s / seg});
        // a side that is nothing but rounding has no flat part
        if (inner[axis]! < 1e-6) out.push({c: 0, a: 0});
        else for (let s = 0; s <= n; s++) out.push({c: inner[axis]! * (2 * s / n - 1), a: 0});
        if (rr > 0) for (let s = 1; s <= seg; s++) out.push({c: inner[axis]!, a: 45 * s / seg});
        return out;
    };
    const grids = [samples(0), samples(1), samples(2)];
    for (let k = 0; k < 3; k++) {
        const i = (k + 1) % 3, j = (k + 2) % 3;
        const gi = grids[i]!, gj = grids[j]!;
        for (const s of [1, -1]) {
            const base = b.vertexCount;
            for (const u of gi) for (const v of gj) {
                const n: V3 = [0, 0, 0];
                n[i] = Math.tan(u.a * RAD);
                n[j] = Math.tan(v.a * RAD);
                n[k] = s;
                const nn = norm3(n);
                const p: V3 = [0, 0, 0];
                p[i] = u.c + rr * nn[i]!;
                p[j] = v.c + rr * nn[j]!;
                p[k] = s * inner[k]! + rr * nn[k]!;
                p[1] += half[1];
                const tu = u.c + rr * u.a * RAD, tv = v.c + rr * v.a * RAD;
                // u along the face, v up it; floors: u = x, v = z (as geom/mesh faceAxes does)
                const uv: P2 = k === 0 ? [-s * tv, tu + half[1]] : k === 1 ? [tv, tu] : [s * tu, tv + half[1]];
                b.vertex(warp ? warp(p) : p, nn, uv[0], uv[1]);
            }
            const nj = gj.length;
            for (let a = 0; a < gi.length - 1; a++) for (let c = 0; c < nj - 1; c++) {
                const q = base + a * nj + c;
                if (s > 0) {
                    b.triangle(q, q + nj, q + nj + 1);
                    b.triangle(q, q + nj + 1, q + 1);
                } else {
                    b.triangle(q, q + nj + 1, q + nj);
                    b.triangle(q, q + 1, q + nj + 1);
                }
            }
        }
    }
    return warp ? smooth(b.build()) : b.build();
}

/** Wood grain runs along u, so u follows the longest side of a board: posts and tall doors upright, drawers across. */
export function alongGrain(m: MeshData, w: number, h: number, d: number): MeshData {
    if (w >= h && w >= d) return m;
    const uvs = m.uvs.slice();
    for (let i = 0; i < uvs.length / 2; i++) {
        const level = Math.abs(m.normals[i * 3 + 1]!) > 0.7;
        if (level ? d > w : h > (Math.abs(m.normals[i * 3]!) > 0.7 ? d : w)) [uvs[i * 2], uvs[i * 2 + 1]] = [uvs[i * 2 + 1]!, -uvs[i * 2]!];
    }
    return {...m, uvs};
}

export interface CushionOpts {
    /** radius of the edges */
    r?: number;
    /** how much the top stands up in the middle; part of the height */
    crown?: number;
    /** how much the sides stand out in the middle; part of width and depth */
    bulge?: number;
    /** the underside bulges as well (loose cushions) */
    under?: number;
    div?: V3;
    seg?: number;
}

/** A filled box: the size is the overall one, so neighbours touch in the middle and part at their corners. */
export function cushion(size: V3, o: CushionOpts = {}): MeshData {
    const low = Math.min(size[0], size[1], size[2]);
    const r = Math.min(o.r ?? low * 0.28, low / 2);
    const crown = o.crown ?? size[1] * 0.14, bulge = o.bulge ?? 0.008, under = o.under ?? 0;
    const body: V3 = [size[0] - 2 * bulge, size[1] - crown - under, size[2] - 2 * bulge];
    const div = o.div ?? [Math.min(6, Math.max(3, Math.round(size[0] / 0.18))), 1, Math.min(6, Math.max(3, Math.round(size[2] / 0.18)))];
    const [hx, hy, hz] = [body[0] / 2, body[1] / 2, body[2] / 2];
    const soft = (t: number) => 1 - t * t;
    return roundedBox(body, r, o.seg ?? Math.max(2, autoSeg(r)), div, p => {
        const tx = p[0] / hx, ty = p[1] / hy - 1, tz = p[2] / hz;
        const lift = soft(tx) * soft(tz);
        return [
            p[0] + bulge * tx * soft(ty) * soft(tz),
            p[1] + under + (ty > 0 ? crown * lift * ty : under * lift * ty),
            p[2] + bulge * tz * soft(ty) * soft(tx),
        ];
    });
}

/** A scatter cushion standing on its lower edge, face to +Z: pointed corners, a seam all round. */
export function pillow(size: V3, n = 9): MeshData {
    const [w, h, d] = size;
    const b = new MeshBuilder();
    const t = (i: number) => Math.sin((i / n - 0.5) * Math.PI);
    for (const s of [1, -1]) {
        const half = new MeshBuilder();
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
            const u = t(i), v = t(j);
            const fat = Math.pow(Math.max(0, (1 - Math.abs(u) ** 2.4) * (1 - Math.abs(v) ** 2.4)), 0.6);
            const x = w / 2 * u * (1 - 0.07 * (1 - v * v) * u * u), y = h / 2 * v * (1 - 0.07 * (1 - u * u) * v * v);
            half.vertex([x, y + h / 2, s * d / 2 * fat], [0, 0, s], s * x, y);
        }
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const q = i * (n + 1) + j, r = q + n + 1;
            if (s > 0) {
                half.triangle(q, r, r + 1);
                half.triangle(q, r + 1, q + 1);
            } else {
                half.triangle(q, r + 1, r);
                half.triangle(q, q + 1, r + 1);
            }
        }
        b.append(smooth(half.build()));
    }
    return b.build();
}

/** Is this 2D ring counter-clockwise (x right, y up)? */
const area2 = (r: readonly P2[]): number => r.reduce((s, p, i) => {
    const q = r[(i + 1) % r.length]!;
    return s + p[0] * q[1] - q[0] * p[1];
}, 0) / 2;

interface EdgeEnds { p: P2; n: P2; miter: P2; u: number }
/** The two ends of every edge with their normals: shared where the outline is smooth, split where it has a corner. */
function ringEdges(ring: readonly P2[], crease: number, closed = true): [EdgeEnds, EdgeEnds][] {
    const n = ring.length, edges = closed ? n : n - 1;
    const nor: P2[] = [];
    for (let i = 0; i < edges; i++) {
        const a = ring[i]!, b = ring[(i + 1) % n]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        nor.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]);
    }
    const cos = Math.cos(crease * RAD);
    let u = 0;
    const end = (i: number, edge: number, at: number): EdgeEnds => {
        const own = nor[edge]!;
        const prev = closed || i > 0 ? nor[(i - 1 + edges) % edges]! : own;
        const next = closed || i < edges ? nor[i % edges]! : own;
        const d = prev[0] * next[0] + prev[1] * next[1];
        const s: P2 = [prev[0] + next[0], prev[1] + next[1]], l = Math.hypot(s[0], s[1]) || 1;
        const k = 1 / Math.max(0.35, l / 2);
        return {p: ring[i]!, n: d > cos ? [s[0] / l, s[1] / l] : own, miter: [s[0] / l * k, s[1] / l * k], u: at};
    };
    return nor.map((_, i) => {
        const j = (i + 1) % n, a = end(i, i, u);
        u += Math.hypot(ring[j]![0] - ring[i]![0], ring[j]![1] - ring[i]![1]);
        return [a, end(closed ? j : i + 1, i, u)];
    });
}

export interface ExtrudeOpts {
    /** 'y' (default): the outline is (x, z), it stands on y = 0. 'z': outline (x, y), thickness centred on z. 'x': outline (z, y), centred on x */
    axis?: 'x' | 'y' | 'z';
    /** rounding of the two rims */
    r?: number;
    seg?: number;
    holes?: P2[][];
    /** outline corners flatter than this are shaded smooth, degrees */
    crease?: number;
}

/** A plate of any outline with softened rims. */
export function extrude(outline: readonly P2[], h: number, o: ExtrudeOpts = {}): MeshData {
    const b = new MeshBuilder();
    const r = Math.min(o.r ?? 0, h / 2), seg = r > 0 ? o.seg ?? autoSeg(r) : 0, crease = o.crease ?? 38;
    const rings = [area2(outline) >= 0 ? [...outline] : [...outline].reverse(),
        ...(o.holes ?? []).map(x => (area2(x) < 0 ? [...x] : [...x].reverse()))];
    // one side of the profile: inset, height, how far the normal leans to the end
    const prof: {inset: number; t: number; lean: number}[] = [];
    for (let s = 0; s <= seg; s++) {
        const a = seg ? 90 * (1 - s / seg) * RAD : 0;
        prof.push({inset: r * (1 - Math.cos(a)), t: r * (1 - Math.sin(a)), lean: -Math.sin(a)});
    }
    for (let s = prof.length - 1; s >= 0; s--) prof.push({inset: prof[s]!.inset, t: h - prof[s]!.t, lean: -prof[s]!.lean});
    const caps: P2[][] = [];
    for (const ring of rings) {
        const edges = ringEdges(ring, crease);
        caps.push(edges.map(([e]) => [e.p[0] - e.miter[0] * r, e.p[1] - e.miter[1] * r]));
        for (const ends of edges) {
            const base = b.vertexCount;
            for (const q of prof) for (const e of ends) {
                const c = Math.sqrt(1 - q.lean * q.lean);
                b.vertex([e.p[0] - e.miter[0] * q.inset, e.p[1] - e.miter[1] * q.inset, q.t], [e.n[0] * c, e.n[1] * c, q.lean], e.u, q.t);
            }
            for (let k = 0; k < prof.length - 1; k++) {
                const q = base + k * 2;
                b.triangle(q, q + 1, q + 3);
                b.triangle(q, q + 3, q + 2);
            }
        }
    }
    const lift = (ring: P2[], t: number): V3[] => ring.map(p => [p[0], p[1], t]);
    for (const [t, n] of [[0, -1], [h, 1]] as const) {
        b.polygon(lift(caps[0]!, t), {holes: caps.slice(1).map(c => lift(c, t)), normal: [0, 0, n], axes: {u: [1, 0, 0], v: [0, 1, 0]}});
    }
    const axis = o.axis ?? 'y', out = new MeshBuilder();
    if (axis === 'y') out.append(b.build(), p => [p[0], p[2], p[1]], n => [n[0], n[2], n[1]], true);
    else if (axis === 'z') out.append(b.build(), p => [p[0], p[1], p[2] - h / 2]);
    else out.append(b.build(), p => [p[2] - h / 2, p[1], p[0]], n => [n[2], n[1], n[0]], true);
    return out.build();
}

/** Turned round the y axis: profile [radius, y] from the bottom up along the outside (and back down for the inside). */
export function lathe(profile: readonly P2[], seg = 20, o: {crease?: number; /** depth ÷ width */ squash?: number} = {}): MeshData {
    const b = new MeshBuilder(), k = o.squash ?? 1;
    for (const [lo, hi] of ringEdges(profile, o.crease ?? 38, false)) {
        const base = b.vertexCount, mean = Math.max(lo.p[0], hi.p[0]);
        for (let i = 0; i <= seg; i++) {
            const a = 2 * Math.PI * i / seg, c = Math.cos(a), s = Math.sin(a);
            for (const e of [lo, hi]) {
                b.vertex([e.p[0] * c, e.p[1], e.p[0] * s * k], norm3([e.n[0] * c * k, e.n[1], e.n[0] * s]), mean * a, e.u);
            }
        }
        for (let i = 0; i < seg; i++) {
            const q = base + i * 2;
            if (lo.p[0] > 1e-6) b.triangle(q, q + 3, q + 2);
            if (hi.p[0] > 1e-6) b.triangle(q, q + 1, q + 3);
        }
    }
    return b.build();
}

/** A straight or tapered round post with softened rims. */
export function cylinder(r: number, h: number, o: {top?: number; edge?: number; seg?: number; squash?: number} = {}): MeshData {
    const t = o.top ?? r, e = Math.min(o.edge ?? 0.002, h / 2, r * 0.9, t * 0.9);
    const c = e * 0.3;
    const prof: P2[] = e > 0
        ? [[0, 0], [r - e, 0], [r - c, c], [r, e], [t, h - e], [t - c, h - c], [t - e, h], [0, h]]
        : [[0, 0], [r, 0], [t, h], [0, h]];
    return lathe(prof, o.seg ?? (r < 0.015 ? 8 : r < 0.05 ? 14 : r < 0.2 ? 24 : 40), {crease: 50, ...(o.squash ? {squash: o.squash} : {})});
}

export function sphere(r: number, o: {seg?: number; squash?: number; from?: number; to?: number} = {}): MeshData {
    const seg = o.seg ?? 16, rows = Math.max(4, Math.round(seg / 2));
    const from = o.from ?? -90, to = o.to ?? 90, k = o.squash ?? 1;
    const prof: P2[] = [], low = Math.sin(from * RAD);
    for (let i = 0; i <= rows; i++) {
        const a = (from + (to - from) * i / rows) * RAD;
        prof.push([Math.max(0, r * Math.cos(a)), r * k * (Math.sin(a) - low)]);
    }
    return lathe(prof, seg, {crease: 60});
}

export interface SweepOpts {
    closed?: boolean;
    /** half width and half height of an oval; or any outline (counter-clockwise, x sideways, y up) */
    section?: P2[];
    sides?: number;
    /** scale of the section along the path, 0…1 → factor */
    scale?: (t: number) => number;
    crease?: number;
    caps?: boolean;
    /** which way the section's y axis looks where the path starts */
    up?: V3;
}

/** A tube (or any section) along a path. Sharp corners are mitred; round them first with `roundPath`. */
export function sweep(path: readonly V3[], radius: number, o: SweepOpts = {}): MeshData {
    const b = new MeshBuilder();
    const sides = o.sides ?? (radius < 0.006 ? 6 : radius < 0.02 ? 8 : 12);
    const section: P2[] = o.section ?? Array.from({length: sides}, (_, i): P2 => {
        const a = 2 * Math.PI * i / sides;
        return [radius * Math.cos(a), radius * Math.sin(a)];
    });
    const n = path.length, closed = o.closed ?? false;
    if (n < 2) return b.build();
    const dir = (i: number): V3 => norm3(sub(path[(i + 1) % n]!, path[i]!));
    const ins = path.map((_, i) => (i > 0 ? dir(i - 1) : closed ? dir(n - 1) : dir(0)));
    const outs = path.map((_, i) => (i < n - 1 || closed ? dir(i) : dir(n - 2)));
    const tan = path.map((_, i) => norm3([ins[i]![0] + outs[i]![0], ins[i]![1] + outs[i]![1], ins[i]![2] + outs[i]![2]]));
    // carry the frame along without twisting it
    let up: V3 = o.up ?? (Math.abs(tan[0]![1]) > 0.9 ? [0, 0, -1] : [0, 1, 0]);
    const edges = ringEdges(section, o.crease ?? (o.section ? 38 : 100));
    const rings = closed ? n + 1 : n, per = edges.length * 2;
    let along = 0, before = 0;
    for (let i = 0; i < rings; i++) {
        const k = i % n, t = tan[k]!, p = path[k]!;
        if (i > 0) along += dist(p, path[i - 1]!);
        // by way of the straight piece: from corner to corner of a rectangle the direction turns by 90°
        for (const q of i > 0 ? [ins[k]!, t] : [t]) {
            const d = dot(up, q);
            up = norm3([up[0] - q[0] * d, up[1] - q[1] * d, up[2] - q[2] * d]);
        }
        const side = cross(up, t), f = o.scale?.(i / (rings - 1)) ?? 1;
        // stretch across the bend so a mitred corner keeps its thickness
        const turn = sub(outs[k]!, ins[k]!), tl = Math.hypot(...turn), bend = dot(ins[k]!, outs[k]!);
        const across: V3 = tl > 1e-6 ? [turn[0] / tl, turn[1] / tl, turn[2] / tl] : [0, 0, 0];
        const grow = 1 / Math.max(0.3, dot(t, outs[k]!)) - 1;
        // a sharp corner gets two rings in the same place, each with the normals of its own straight piece
        const lights = bend < 0.88 ? [ins[k]!, outs[k]!] : [t];
        const base = b.vertexCount;
        for (const l of lights) {
            const e0 = dot(up, l), lup = norm3([up[0] - l[0] * e0, up[1] - l[1] * e0, up[2] - l[2] * e0]), lside = cross(lup, l);
            for (const ends of edges) for (const e of ends) {
                const v: V3 = [0, 1, 2].map(j => (side[j]! * e.p[0] + up[j]! * e.p[1]) * f) as V3, g = dot(v, across) * grow;
                b.vertex([p[0] + v[0] + across[0] * g, p[1] + v[1] + across[1] * g, p[2] + v[2] + across[2] * g],
                    norm3([0, 1, 2].map(j => lside[j]! * e.n[0] + lup[j]! * e.n[1]) as V3), along, e.u);
            }
        }
        if (i > 0) for (let e = 0; e < edges.length; e++) {
            const q = before + e * 2, r = base + e * 2;
            b.triangle(q, q + 1, r + 1);
            b.triangle(q, r + 1, r);
        }
        before = base + (lights.length - 1) * per;
    }
    if (!closed && (o.caps ?? true)) {
        const m = b.build();
        for (const [i, s, from] of [[0, -1, 0], [n - 1, 1, before]] as const) {
            const t = tan[i]!;
            const ring = edges.map((_, e): V3 => {
                const q = (from + e * 2) * 3;
                return [m.positions[q]!, m.positions[q + 1]!, m.positions[q + 2]!];
            });
            b.polygon(ring, {normal: [t[0] * s, t[1] * s, t[2] * s]});
        }
    }
    return b.build();
}

export interface WrapOpts {
    /** lower and upper edge along the line, t = 0…1 */
    low(t: number): number;
    top(t: number): number;
    wall: number;
    /** how far the top leans out over the foot, along the line's normal */
    lean?: number;
}

/**
 * A padded wall along an open line in plan (x, z), rounded all round: tub chairs, bent backrests, headboards.
 * Walking the line, the top leans along the normal (dz, −dx) of the direction (dx, dz): outwards when the back runs from −X over −Z to +X.
 */
export function wrap(line: readonly P2[], o: WrapOpts): MeshData {
    const n = line.length, r = o.wall / 2, lean = o.lean ?? 0;
    const rows: {p: P2; n: P2; t: number; s: number}[] = [];
    line.forEach((p, i) => {
        const a = line[Math.max(0, i - 1)]!, b = line[Math.min(n - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const d: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], nor: P2 = [d[1], -d[0]], t = i / (n - 1);
        const cap = (end: number) => [0, 25, 50, 72, 90].slice(1).map(g => {
            const q = r * Math.sin(g * RAD) * end;
            return {p: [p[0] + d[0] * q, p[1] + d[1] * q] as P2, n: nor, t, s: Math.cos(g * RAD)};
        });
        if (i === 0) rows.push(...cap(-1).reverse());
        rows.push({p, n: nor, t, s: 1});
        if (i === n - 1) rows.push(...cap(1));
    });
    // the section: up the outside, over the top, down the inside, round the foot
    const loop: {across: number; end: 0 | 1; y: number}[] = [];
    for (let k = 0; k <= 4; k++) loop.push({across: Math.cos(k * 45 * RAD), end: 1, y: Math.sin(k * 45 * RAD) - 1});
    for (let k = 4; k <= 8; k++) loop.push({across: Math.cos(k * 45 * RAD), end: 0, y: Math.sin(k * 45 * RAD) + 1});
    loop.push(loop[0]!);
    const b = new MeshBuilder();
    let u = 0;
    rows.forEach((q, i) => {
        if (i) u += Math.hypot(q.p[0] - rows[i - 1]!.p[0], q.p[1] - rows[i - 1]!.p[1]);
        const lo = o.low(q.t) + r * (1 - q.s), hi = o.top(q.t) - r * (1 - q.s);
        let v = 0, last: P2 | undefined;
        for (const e of loop) {
            const y = (e.end ? hi : lo) + r * e.y * q.s, off = e.across * r * q.s + lean * ((y - lo) / Math.max(0.01, hi - lo) - 1);
            if (last) v += Math.hypot(off - last[0], y - last[1]);
            last = [off, y];
            b.vertex([q.p[0] + q.n[0] * off, y, q.p[1] + q.n[1] * off], [0, 1, 0], u, v);
        }
    });
    const w = loop.length;
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < w - 1; j++) {
        const q = i * w + j;
        b.triangle(q, q + w + 1, q + w);
        b.triangle(q, q + 1, q + w + 1);
    }
    return smooth(b.build());
}

export interface SurfaceOpts {
    /** give it a back side this far behind the front */
    thickness?: number;
    /** an opening in the sheet: the field i, j of the nu × nv is left out */
    open?: (i: number, j: number) => boolean;
}

/** Any bent sheet: f(u, v) for u, v in 0…1; its front looks along ∂u × ∂v. With `thickness` it is a closed shell. */
export function surface(nu: number, nv: number, f: (u: number, v: number) => V3, o: SurfaceOpts = {}): MeshData {
    const grid: V3[][] = Array.from({length: nu + 1}, (_, i) => Array.from({length: nv + 1}, (_, j) => f(i / nu, j / nv)));
    const front = new MeshBuilder();
    let ul = 0;
    const mid = Math.floor(nv / 2);
    for (let i = 0; i <= nu; i++) {
        if (i) ul += dist(grid[i]![mid]!, grid[i - 1]![mid]!);
        let vl = 0;
        for (let j = 0; j <= nv; j++) {
            if (j) vl += dist(grid[i]![j]!, grid[i]![j - 1]!);
            front.vertex(grid[i]![j]!, [0, 1, 0], ul, vl);
        }
    }
    const w = nv + 1;
    const there = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nu && j < nv && !o.open?.(i, j);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const q = i * w + j;
        if (!there(i, j)) continue;
        front.triangle(q, q + w, q + w + 1);
        front.triangle(q, q + w + 1, q + 1);
    }
    const m = smooth(front.build());
    const th = o.thickness;
    if (!th) return m;
    const b = new MeshBuilder();
    b.append(m);
    const back = new Float32Array(m.positions.length);
    for (let i = 0; i < back.length; i++) back[i] = m.positions[i]! - m.normals[i]! * th;
    b.append({...m, positions: back}, undefined, n => [-n[0], -n[1], -n[2]], true);
    const get = (a: Float32Array, i: number): V3 => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!];
    const rim: number[] = [];
    for (let i = 0; i < nu; i++) rim.push(i * w);
    for (let j = 0; j < nv; j++) rim.push(nu * w + j);
    for (let i = nu; i > 0; i--) rim.push(i * w + nv);
    for (let j = nv; j > 0; j--) rim.push(j);
    // with openings every edge that has the sheet on one side only gets a wall
    const edges: [number, number][] = o.open ? [] : rim.map((a, k) => [a, rim[(k + 1) % rim.length]!]);
    if (o.open) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const q = i * w + j;
        if (!there(i, j)) continue;
        if (!there(i, j - 1)) edges.push([q, q + w]);
        if (!there(i + 1, j)) edges.push([q + w, q + w + 1]);
        if (!there(i, j + 1)) edges.push([q + w + 1, q + 1]);
        if (!there(i - 1, j)) edges.push([q + 1, q]);
    }
    let l = 0;
    edges.forEach(([a, c]) => {
        const [a0, c0, a1, c1] = [get(m.positions, a), get(m.positions, c), get(back, a), get(back, c)];
        const n = norm3(cross(sub(a1, a0), sub(c0, a0)));
        const len = dist(a0, c0), q = b.vertexCount;
        if (len < 1e-7) return;
        b.vertex(a0, n, l, 0);
        b.vertex(c0, n, l + len, 0);
        b.vertex(c1, n, l + len, th);
        b.vertex(a1, n, l, th);
        b.triangle(q, q + 2, q + 1);
        b.triangle(q, q + 3, q + 2);
        l += len;
    });
    return b.build();
}

// ---- outlines and paths ----

/** Centred on the origin. `r` one radius or one per corner, from (−,−) round over (+,−), (+,+), (−,+). */
export function rectOutline(w: number, d: number, r: number | [number, number, number, number] = 0, seg = 5): P2[] {
    const rs = typeof r === 'number' ? [r, r, r, r] : r;
    const out: P2[] = [];
    ([[-1, -1, 180], [1, -1, 270], [1, 1, 0], [-1, 1, 90]] as const).forEach(([sx, sy, a0], i) => {
        const q = Math.min(rs[i]!, w / 2, d / 2);
        if (q < 1e-5) {
            out.push([sx * w / 2, sy * d / 2]);
            return;
        }
        for (let s = 0; s <= seg; s++) {
            const a = (a0 + 90 * s / seg) * RAD;
            const p: P2 = [sx * (w / 2 - q) + q * Math.cos(a), sy * (d / 2 - q) + q * Math.sin(a)];
            const last = out.at(-1);
            if (!last || Math.hypot(last[0] - p[0], last[1] - p[1]) > 1e-6) out.push(p);
        }
    });
    const [f, l] = [out[0]!, out.at(-1)!];
    if (out.length > 3 && Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) out.pop();
    return out;
}

export function ellipseOutline(rx: number, ry = rx, seg = 40): P2[] {
    return Array.from({length: seg}, (_, i): P2 => [rx * Math.cos(2 * Math.PI * i / seg), ry * Math.sin(2 * Math.PI * i / seg)]);
}

/** Between circle/ellipse (n = 2) and rectangle (n → ∞): soft modern table tops. */
export function superOutline(w: number, d: number, n = 3, seg = 48): P2[] {
    return Array.from({length: seg}, (_, i): P2 => {
        const a = 2 * Math.PI * i / seg, c = Math.cos(a), s = Math.sin(a);
        return [Math.sign(c) * w / 2 * Math.abs(c) ** (2 / n), Math.sign(s) * d / 2 * Math.abs(s) ** (2 / n)];
    });
}

/** Rounds the corners of a path of straight pieces. */
export function roundPath(pts: readonly V3[], r: number, seg = 5, closed = false): V3[] {
    const n = pts.length, out: V3[] = [];
    pts.forEach((p, i) => {
        if (!closed && (i === 0 || i === n - 1)) {
            out.push(p);
            return;
        }
        const a = pts[(i - 1 + n) % n]!, c = pts[(i + 1) % n]!;
        const da = norm3(sub(a, p)), dc = norm3(sub(c, p));
        const ang = Math.acos(Math.max(-1, Math.min(1, dot(da, dc))));
        if (ang > Math.PI - 0.02) {
            out.push(p);
            return;
        }
        const cut = Math.min(r / Math.tan(ang / 2), dist(a, p) * 0.49, dist(c, p) * 0.49);
        const s: V3 = [p[0] + da[0] * cut, p[1] + da[1] * cut, p[2] + da[2] * cut];
        const e: V3 = [p[0] + dc[0] * cut, p[1] + dc[1] * cut, p[2] + dc[2] * cut];
        // a rational quadratic with this weight is the exact arc
        const w = Math.sin(ang / 2);
        for (let k = 0; k <= seg; k++) {
            const t = k / seg, x = (1 - t) ** 2, y = 2 * w * t * (1 - t), z = t * t, q = x + y + z;
            out.push([0, 1, 2].map(j => (s[j]! * x + p[j]! * y + e[j]! * z) / q) as V3);
        }
    });
    return out;
}

/** A smooth curve through the points (Catmull-Rom), of any dimension. */
export function spline<T extends number[]>(pts: readonly T[], per = 5, closed = false): T[] {
    const n = pts.length, out: T[] = [], at = (i: number): T => (closed ? pts[(i + n) % n]! : pts[Math.max(0, Math.min(n - 1, i))]!);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        for (let k = 0; k < per; k++) {
            const t = k / per;
            out.push(b.map((_, j) => 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t
                + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t ** 3)) as T);
        }
    }
    if (!closed) out.push([...pts[n - 1]!] as T);
    return out;
}

// Where a body has room: things as they stand on the floor, seen from above, and the way around them.
import type {MeshData} from '../geom/mesh.ts';
import type {Pt} from '../model/types.ts';

/** half the width of whoever walks */
export const BODY = 0.2;
const CELL = 0.04, STEP = 0.1;

/** Where the middle of a body cannot be, in the thing's own coordinates. */
export interface Print { x: number; z: number; w: number; h: number; cells: Uint8Array }

/** A mesh and where it is (a matrix as three.js has it, columns first). */
export interface Piece { mesh: MeshData; matrix?: readonly number[] }

/** What a thing takes away between two heights, a body's width around it. `solid`: what is closed all round counts as full. */
export function footprint(pieces: readonly Piece[], from: number, to: number, solid: boolean): Print | null {
    const pts: number[] = [];
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const put = (x: number, z: number): void => {
        pts.push(x, z);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    };
    type V = readonly [number, number, number];
    const cut = (poly: V[], y: number, above: boolean): V[] => poly.flatMap((a, i) => {
        const b = poly[(i + 1) % poly.length]!, ina = above ? a[1] >= y : a[1] <= y, inb = above ? b[1] >= y : b[1] <= y, out: V[] = ina ? [a] : [];
        if (ina !== inb) {
            const t = (y - a[1]) / (b[1] - a[1]);
            out.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]);
        }
        return out;
    });
    for (const {mesh: m, matrix: k} of pieces) {
        const P = m.positions;
        const at = (i: number): V => {
            const j = m.indices[i]! * 3, x = P[j]!, y = P[j + 1]!, z = P[j + 2]!;
            return k ? [k[0]! * x + k[4]! * y + k[8]! * z + k[12]!, k[1]! * x + k[5]! * y + k[9]! * z + k[13]!, k[2]! * x + k[6]! * y + k[10]! * z + k[14]!] : [x, y, z];
        };
        for (let i = 0; i < m.indices.length; i += 3) {
            const a = at(i), b = at(i + 1), c = at(i + 2), low = Math.min(a[1], b[1], c[1]), high = Math.max(a[1], b[1], c[1]);
            if (high < from || low > to) continue;
            const poly = low >= from && high <= to ? [a, b, c] : cut(cut([a, b, c], from, true), to, false);
            for (let k = 1; k + 1 < poly.length; k++) {
                const u = poly[0]!, v = poly[k]!, w = poly[k + 1]!;
                const long = Math.max(Math.hypot(v[0] - u[0], v[2] - u[2]), Math.hypot(w[0] - u[0], w[2] - u[2]), Math.hypot(w[0] - v[0], w[2] - v[2]));
                const n = Math.max(1, Math.ceil(long / CELL));
                for (let s = 0; s <= n; s++) for (let q = 0; s + q <= n; q++) put(u[0] + ((v[0] - u[0]) * s + (w[0] - u[0]) * q) / n, u[2] + ((v[2] - u[2]) * s + (w[2] - u[2]) * q) / n);
            }
        }
    }
    if (!pts.length) return null;
    const pad = BODY + 2 * CELL, x = x0 - pad, z = z0 - pad, w = Math.ceil((x1 + pad - x) / CELL) + 1, h = Math.ceil((z1 + pad - z) / CELL) + 1;
    const own = new Uint8Array(w * h), cells = new Uint8Array(w * h);
    for (let i = 0; i < pts.length; i += 2) own[Math.round((pts[i + 1]! - z) / CELL) * w + Math.round((pts[i]! - x) / CELL)] = 1;
    if (solid) {
        const out = new Uint8Array(w * h), todo = [0];
        out[0] = 1;
        while (todo.length) {
            const i = todo.pop()!, cx = i % w;
            for (const j of [cx > 0 ? i - 1 : -1, cx < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !out[j] && !own[j]) { out[j] = 1; todo.push(j); }
        }
        for (let i = 0; i < own.length; i++) if (!out[i]) own[i] = 1;
    }
    const r = Math.ceil(BODY / CELL), disc: number[] = [];
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) * CELL <= BODY) disc.push(j * w + i);
    for (let i = 0; i < own.length; i++) if (own[i]) for (const d of disc) cells[i + d] = 1;
    return {x, z, w, h, cells};
}
export function covers(p: Print, x: number, z: number): boolean {
    const i = Math.round((x - p.x) / CELL), j = Math.round((z - p.z) / CELL);
    return i >= 0 && j >= 0 && i < p.w && j < p.h && p.cells[j * p.w + i] === 1;
}

type Free = (x: number, y: number) => boolean;

/** The nearest place with room around p; of two the one nearer to `from`. */
export function nearestFree(p: Pt, from: Pt, free: Free, reach = 2.5): Pt | null {
    if (free(p.x, p.y)) return p;
    let best: Pt | null = null, score = Infinity;
    for (let r = STEP; r <= reach && r < score; r += STEP) for (let k = 0; k < 32; k++) {
        const x = p.x + r * Math.cos(k * Math.PI / 16), y = p.y + r * Math.sin(k * Math.PI / 16), s = r + 0.25 * Math.hypot(x - from.x, y - from.y);
        if (s < score && free(x, y)) { score = s; best = {x, y}; }
    }
    return best;
}

/** The way out of a surface on the plan, on the side of whoever looks at it; from what lies flat (a table) simply towards them. */
export function towards(p: Pt, normal: {x: number; z: number}, from: Pt): Pt {
    const to = {x: from.x - p.x, y: from.y - p.y}, n = {x: normal.x, y: normal.z}, l = Math.hypot(n.x, n.y);
    if (l < 0.5) {
        const d = Math.hypot(to.x, to.y) || 1;
        return {x: to.x / d, y: to.y / d};
    }
    const s = (n.x * to.x + n.y * to.y < 0 ? -1 : 1) / l;
    return {x: n.x * s, y: n.y * s};
}
/** how far from a thing one stands to look at it, how far from a bare wall (nearer it is only a colour), and what is too near */
const VIEW = 1.3, WALL = 2, NOSE = 0.6;
/** Where to stand to look at a place on something; `out`: away from its surface. In a small room less far away, before a sofa beside it. */
export function viewing(p: Pt, out: Pt, from: Pt, free: Free, wall = false): Pt {
    const at = (d: number): Pt => ({x: p.x + out.x * d, y: p.y + out.y * d});
    const off = (x: number, y: number): number => (x - p.x) * out.x + (y - p.y) * out.y;
    // nobody walks backwards because they clicked the wall before them
    for (let d = wall ? Math.max(VIEW, Math.min(WALL, off(from.x, from.y))) : VIEW; d >= NOSE; d -= 0.1) if (free(at(d).x, at(d).y)) return at(d);
    return nearestFree(at(VIEW), from, (x, y) => off(x, y) >= NOSE && free(x, y)) ?? nearestFree(at(NOSE), from, free) ?? from;
}
/** The direction to look in where nothing is right before the eye: the present one, else the one nearest to it with a view. */
export function openWay(yaw: number, sight: (yaw: number) => number): number {
    if (sight(yaw) >= 0.9) return yaw;
    let best = yaw, far = 0;
    for (let k = 1; k <= 12; k++) for (const s of [1, -1]) {
        const a = yaw + s * k * Math.PI / 12, d = sight(a);
        if (d >= 1.5) return a;
        if (d > far) { far = d; best = a; }
    }
    return best;
}

/** Is the straight line free? */
export function clear(a: Pt, b: Pt, free: Free): boolean {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05);
    for (let i = 1; i <= n; i++) if (!free(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
    return true;
}

/** The corners of the shortest way from a to b, b last; null when there is none within reach. */
export function wayTo(a: Pt, b: Pt, free: Free, most = 25_000): Pt[] | null {
    if (clear(a, b, free)) return [b];
    // cells around a, numbered
    const key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048;
    const gi = Math.round((b.x - a.x) / STEP), gj = Math.round((b.y - a.y) / STEP), goal = key(gi, gj);
    const cost = new Map<number, number>([[key(0, 0), 0]]), from = new Map<number, number>(), known = new Map<number, boolean>(), done = new Set<number>();
    const heap: [number, number, number][] = [[0, 0, 0]];
    const push = (e: [number, number, number]): void => {
        let i = heap.push(e) - 1;
        while (i > 0) {
            const up = (i - 1) >> 1;
            if (heap[up]![0] <= heap[i]![0]) break;
            [heap[up], heap[i]] = [heap[i]!, heap[up]!];
            i = up;
        }
    };
    const pop = (): [number, number, number] => {
        const top = heap[0]!, last = heap.pop()!;
        if (heap.length) {
            heap[0] = last;
            for (let i = 0; ;) {
                let k = 2 * i + 1;
                if (k >= heap.length) break;
                if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++;
                if (heap[i]![0] <= heap[k]![0]) break;
                [heap[k], heap[i]] = [heap[i]!, heap[k]!];
                i = k;
            }
        }
        return top;
    };
    const open = (i: number, j: number): boolean => {
        const k = key(i, j);
        let v = known.get(k);
        if (v === undefined) known.set(k, v = k === goal || free(a.x + i * STEP, a.y + j * STEP));
        return v;
    };
    while (heap.length && done.size < most) {
        const [, i, j] = pop(), k = key(i, j);
        if (done.has(k)) continue;
        done.add(k);
        if (k === goal) {
            const cells: Pt[] = [b];
            for (let c = from.get(k); c !== undefined; c = from.get(c)) cells.push({x: a.x + (Math.floor(c / 4096) - 2048) * STEP, y: a.y + ((c % 4096) - 2048) * STEP});
            cells.reverse();
            // only the corners
            const way: Pt[] = [];
            for (let at = 0; at < cells.length - 1;) {
                let to = cells.length - 1;
                while (to > at + 1 && !clear(cells[at]!, cells[to]!, free)) to--;
                way.push(cells[to]!);
                at = to;
            }
            return way;
        }
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            if ((!di && !dj) || Math.abs(i + di) > 2000 || Math.abs(j + dj) > 2000 || !open(i + di, j + dj)) continue;
            // not across a corner
            if (di && dj && (!open(i + di, j) || !open(i, j + dj))) continue;
            const n = key(i + di, j + dj), c = cost.get(k)! + (di && dj ? Math.SQRT2 : 1);
            if (c >= (cost.get(n) ?? Infinity)) continue;
            cost.set(n, c);
            from.set(n, k);
            push([c + Math.hypot(gi - i - di, gj - j - dj), i + di, j + dj]);
        }
    }
    return null;
}

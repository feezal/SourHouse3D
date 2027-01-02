// The ground out of a scan of a garden: the lowest points in cells, without trees, cars and the house, thinned to as few heights as tell the same.
import type {Pt} from '../model/types.ts';
import {Net} from './triangulate.ts';
import {cross, rad, nearestOnSegment, pointInPolygon, sub} from './vec.ts';

export const CELL = 0.25;
/** as exact as a phone scans, and as many heights as the ground takes without becoming slow */
export const NEAR = 0.03, MOST = 400;
/** two cells side by side belong to one ground as long as no more than this lies between them (m) */
const STEP = 0.16;
/** smaller pieces are no ground (m²), nor is what stands over all around it by this */
const PIECE = 2, OVER = 1.1;

/** Where the scan lies on the plan: its middle at x, y, turned (degrees, clockwise), and lifted. */
export interface ScanPlace { x: number; y: number; rotation: number }
export interface ScanGround {
    spots: {x: number; y: number; z: number}[];
    /** how far the ground between these heights is from what was scanned: of 95 % of the cells, and at most */
    off: number; most: number;
    /** what the heights cover, and of that what nothing was scanned of (m²); the same as rows of cells */
    area: number; missing: number;
    holes: {x: number; y: number; w: number}[];
    /** lifted by this to fit the house, or the heights that were measured; `by`: after which of them */
    lift: number; by: 'spots' | 'house' | 'middle';
}
export interface ScanAsk {
    place: ScanPlace;
    /** the middle of the scan among its points */
    middle: Pt;
    houses: readonly (readonly Pt[])[];
    /** the ground at the house */
    ground: number;
    /** heights somebody measured */
    known: readonly {x: number; y: number; z: number}[];
    /** typed: higher than it came out by itself */
    lift?: number;
}

const toRing = (p: Pt, r: readonly Pt[]): number => r.reduce((m, a, i) => Math.min(m, nearestOnSegment(p, a, r[(i + 1) % r.length]!).d), Infinity);
const middleOf = (v: number[]): number => v.toSorted((a, b) => a - b)[v.length >> 1]!;

export function scanGround(points: Float32Array, {place, middle, houses, ground, known, lift: typed = 0}: ScanAsk): ScanGround | null {
    const co = Math.cos(rad(place.rotation)), si = Math.sin(rad(place.rotation)), n = points.length / 3;
    const X = (i: number): number => place.x + (points[i * 3]! - middle.x) * co - (points[i * 3 + 1]! - middle.y) * si, Y = (i: number): number => place.y + (points[i * 3]! - middle.x) * si + (points[i * 3 + 1]! - middle.y) * co;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) { const x = X(i), y = Y(i); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (!(x1 > x0)) return null;
    // a whole village in one file: larger cells
    const size = Math.max(CELL, Math.sqrt(((x1 - x0) * (y1 - y0)) / 400_000)), W = Math.ceil((x1 - x0) / size) + 1, H = Math.ceil((y1 - y0) / size) + 1, N = W * H;
    const cell = (i: number): number => Math.floor((Y(i) - y0) / size) * W + Math.floor((X(i) - x0) / size);

    // the lowest three of each cell: one alone may be a reflection that lies under the ground
    const low = new Float32Array(N * 3).fill(Infinity), count = new Uint16Array(N);
    for (let i = 0; i < n; i++) {
        const k = cell(i) * 3, z = points[i * 3 + 2]!;
        if (count[k / 3]! < 65535) count[k / 3]!++;
        if (z < low[k]!) { low[k + 2] = low[k + 1]!; low[k + 1] = low[k]!; low[k] = z; } else if (z < low[k + 1]!) { low[k + 2] = low[k + 1]!; low[k + 1] = z; } else if (z < low[k + 2]!) low[k + 2] = z;
    }
    // then the middle of all that lies just over that, with its place, so that noise and slope do not pull it down
    const sx = new Float64Array(N), sy = new Float64Array(N), sz = new Float64Array(N), sn = new Uint32Array(N);
    const floor = (k: number): number => (count[k]! >= 12 ? low[k * 3 + 2]! : low[k * 3]!);
    for (let i = 0; i < n; i++) {
        const k = cell(i), z = points[i * 3 + 2]!, f = floor(k);
        if (z < f - 0.03 || z > f + 0.1) continue;
        sx[k]! += X(i); sy[k]! += Y(i); sz[k]! += z; sn[k]!++;
    }
    const z = new Float32Array(N).fill(NaN);
    for (let k = 0; k < N; k++) {
        if (!sn[k]) continue;
        sx[k]! /= sn[k]!; sy[k]! /= sn[k]!;
        const p = {x: sx[k]!, y: sy[k]!};
        if (houses.some(r => pointInPolygon(p, r) || toRing(p, r) < 0.12)) continue;
        z[k] = sz[k]! / sn[k]!;
    }

    // pieces that hang together without a step
    const piece = new Int32Array(N).fill(-1), sizes: number[] = [], beside = (k: number): number[] => { const x = k % W; return [x ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W].filter(j => j >= 0 && j < N); };
    for (let s = 0; s < N; s++) {
        if (piece[s]! >= 0 || Number.isNaN(z[s]!)) continue;
        const id = sizes.length, todo = [s];
        let many = 0;
        piece[s] = id;
        while (todo.length) {
            const k = todo.pop()!;
            many++;
            for (const j of beside(k)) if (piece[j]! < 0 && !Number.isNaN(z[j]!) && Math.abs(z[j]! - z[k]!) <= STEP * size / CELL) { piece[j] = id; todo.push(j); }
        }
        sizes.push(many);
    }
    // a roof, a car, a crown: higher than everything around it
    const edge = sizes.map(() => 0), over = sizes.map(() => 0);
    for (let k = 0; k < N; k++) {
        const p = piece[k]!;
        if (p < 0) continue;
        // a roof hangs over, and under its edge nothing was seen: a little further on
        const x = k % W, y = (k - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (let far = 1; far <= 4; far++) {
            const a = x + dx * far, b = y + dy * far;
            if (a < 0 || b < 0 || a >= W || b >= H) break;
            const j = b * W + a, q = piece[j]!;
            if (q === p) break;
            if (q < 0 || sizes[q]! * size * size < PIECE) continue;
            edge[p]!++;
            if (z[k]! - z[j]! > OVER) over[p]!++;
            break;
        }
    }
    const largest = sizes.indexOf(Math.max(...sizes)), good = sizes.map((s, p) => p === largest || (s * size * size >= PIECE && !(edge[p]! > 3 && over[p]! > 0.8 * edge[p]!)));
    const keep: number[] = [];
    for (let k = 0; k < N; k++) if (piece[k]! >= 0 && good[piece[k]!]) keep.push(k); else z[k] = NaN;
    if (keep.length < 4) return null;

    // as high as the house says, or better what was measured
    const at = (p: Pt): number => { const k = Math.floor((p.y - y0) / size) * W + Math.floor((p.x - x0) / size); return k >= 0 && k < N && p.x >= x0 && p.x <= x1 ? z[k]! : NaN; };
    const seen = known.map(p => p.z - at(p)).filter(Number.isFinite), wall = seen.length ? [] : keep.filter(k => houses.some(r => toRing({x: sx[k]!, y: sy[k]!}, r) < 1)).map(k => z[k]!);
    const by = seen.length ? 'spots' : wall.length > 3 ? 'house' : 'middle', lift = (by === 'spots' ? middleOf(seen) : ground - middleOf(by === 'house' ? wall : keep.map(k => z[k]!))) + typed;

    // the outline of it all, and then wherever the ground between the heights is most wrong one more
    const net = new Net(), taken = new Set<number>(), spots: {x: number; y: number; z: number}[] = [], take = (k: number): void => { if (taken.has(k)) return; taken.add(k); net.add({x: sx[k]!, y: sy[k]!}, z[k]!); spots.push({x: sx[k]!, y: sy[k]!, z: z[k]!}); };
    const sorted = keep.toSorted((a, b) => sx[a]! - sx[b]! || sy[a]! - sy[b]!), P = (k: number): Pt => ({x: sx[k]!, y: sy[k]!}), half = (list: readonly number[]): number[] => { const out: number[] = []; for (const k of list) { while (out.length > 1 && cross(sub(P(out.at(-1)!), P(out.at(-2)!)), sub(P(k), P(out.at(-2)!))) <= 0) out.pop(); out.push(k); } return out.slice(0, -1); };
    const around = [...half(sorted), ...half(sorted.toReversed())], rough = around.filter((k, i) => { const a = P(around[(i + around.length - 1) % around.length]!), b = P(around[(i + 1) % around.length]!); return around.length < 8 || nearestOnSegment(P(k), a, b).d > 0.08 || i % 4 === 0; });
    for (const k of rough) take(k);
    const hull = rough.map(P), within = (p: Pt): boolean => pointInPolygon(p, hull), cells = keep.filter(k => !taken.has(k) && within(P(k)));
    /** beside a wall a cell may be off by one place, or the edge would take all the heights there are */
    const steep = new Set(cells.filter(k => beside(k).some(j => Math.abs(z[j]! - z[k]!) > STEP * size / CELL)));
    const wrong = (k: number): {off: number; of: string} => {
        const {corners, shares} = net.find(P(k)), real = corners.map(c => net.z[c]!), h = real[0]! * shares[0] + real[1]! * shares[1] + real[2]! * shares[2];
        let off = Math.abs(h - z[k]!);
        if (steep.has(k) && off > NEAR) { const x = k % W, near = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1].map(d => k + d).filter(j => j >= 0 && j < N && Math.abs(j % W - x) < 2 && !Number.isNaN(z[j]!)).map(j => z[j]!), a = Math.min(z[k]!, ...near), b = Math.max(z[k]!, ...near); off = h < a ? a - h : h > b ? h - b : 0; }
        return {off, of: corners.toSorted((a, b) => a - b).join()};
    };
    let offs: number[] = [];
    for (let pass = 0; pass < 60; pass++) {
        const worst = new Map<string, {k: number; off: number}>();
        offs = [];
        for (const k of cells) { if (taken.has(k)) continue; const {off, of} = wrong(k); offs.push(off); if (off > NEAR && off > (worst.get(of)?.off ?? 0)) worst.set(of, {k, off}); }
        const next = [...worst.values()].toSorted((a, b) => b.off - a.off).slice(0, Math.max(0, Math.min(MOST - spots.length, 8 + Math.floor(spots.length / 3))));
        if (!next.length) break;
        for (const x of next) take(x.k);
    }
    offs.sort((a, b) => a - b);

    // where nothing is known of the ground, within what is covered: the house is no gap
    const holes: ScanGround['holes'] = [];
    let missing = 0, covered = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const p = {x: x0 + (x + 0.5) * size, y: y0 + (y + 0.5) * size}, k = y * W + x;
        if (!within(p) || houses.some(r => pointInPolygon(p, r) || toRing(p, r) < 0.3)) continue;
        covered++;
        if (!Number.isNaN(z[k]!) || beside(k).some(j => !Number.isNaN(z[j]!))) continue;
        missing++;
        const last = holes.at(-1);
        if (last && Math.abs(last.y - (p.y - size / 2)) < 1e-6 && Math.abs(last.x + last.w - (p.x - size / 2)) < 1e-6) last.w += size; else holes.push({x: p.x - size / 2, y: p.y - size / 2, w: size});
    }
    return {spots: spots.map(s => ({...s, z: s.z + lift})), off: offs[Math.floor(offs.length * 0.95)] ?? 0, most: offs.at(-1) ?? 0, area: covered * size * size, missing: missing * size * size, holes, lift, by};
}

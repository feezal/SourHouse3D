// The plan symbol of an imported model: what one sees from above, as outlines at a few heights.
import type {Pt} from '../../model/types.ts';

export interface Contour { style: 'body' | 'line'; points: Pt[] }
interface Solid { positions: Float32Array; indices: Uint32Array }

const CELLS = 72;

/** The highest point over each cell, in unit coordinates (x and z −½…½, y 0…1); −1 where there is nothing. */
function heights(parts: readonly Solid[], nx: number, nz: number): Float32Array {
    const h = new Float32Array(nx * nz).fill(-1);
    const put = (i: number, j: number, y: number) => {
        if (i < 0 || j < 0 || i >= nx || j >= nz) return;
        const k = j * nx + i;
        if (y > h[k]!) h[k] = y;
    };
    for (const {positions: p, indices: t} of parts) {
        const X = (v: number) => (p[v * 3]! + 0.5) * nx - 0.5, Z = (v: number) => (p[v * 3 + 2]! + 0.5) * nz - 0.5;
        for (let k = 0; k < t.length; k += 3) {
            const a = t[k]!, b = t[k + 1]!, c = t[k + 2]!;
            const ax = X(a), az = Z(a), ay = p[a * 3 + 1]!, bx = X(b), bz = Z(b), by = p[b * 3 + 1]!, cx = X(c), cz = Z(c), cy = p[c * 3 + 1]!;
            put(Math.min(nx - 1, Math.round(ax)), Math.min(nz - 1, Math.round(az)), ay);
            put(Math.min(nx - 1, Math.round(bx)), Math.min(nz - 1, Math.round(bz)), by);
            put(Math.min(nx - 1, Math.round(cx)), Math.min(nz - 1, Math.round(cz)), cy);
            const den = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
            if (Math.abs(den) < 1e-9) continue;
            const x0 = Math.ceil(Math.min(ax, bx, cx)), x1 = Math.floor(Math.max(ax, bx, cx));
            const z0 = Math.ceil(Math.min(az, bz, cz)), z1 = Math.floor(Math.max(az, bz, cz));
            for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
                const u = ((i - ax) * (cz - az) - (cx - ax) * (j - az)) / den;
                const v = ((bx - ax) * (j - az) - (i - ax) * (bz - az)) / den;
                if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) put(i, j, ay + u * (by - ay) + v * (cy - ay));
            }
        }
    }
    return h;
}

/** Outlines of the cells that are set, along the cells' edges. */
function trace(on: (i: number, j: number) => boolean, nx: number, nz: number): Pt[][] {
    const next = new Map<number, number[]>(), W = nx + 1;
    const edge = (a: number, b: number) => {
        const l = next.get(a);
        if (l) l.push(b);
        else next.set(a, [b]);
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (!on(i, j)) continue;
        const p = j * W + i;
        if (!on(i, j - 1)) edge(p, p + 1);
        if (!on(i + 1, j)) edge(p + 1, p + 1 + W);
        if (!on(i, j + 1)) edge(p + 1 + W, p + W);
        if (!on(i - 1, j)) edge(p + W, p);
    }
    const loops: Pt[][] = [];
    for (const [start, list] of next) {
        while (list.length > 0) {
            const loop: Pt[] = [];
            let at = start;
            do {
                loop.push({x: (at % W) / nx - 0.5, y: Math.floor(at / W) / nz - 0.5});
                const to = next.get(at)?.pop();
                if (to === undefined) break;
                at = to;
            } while (at !== start);
            if (loop.length >= 4) loops.push(loop);
        }
    }
    return loops;
}

/** Douglas–Peucker on an open line; `sx`, `sy` bring the unit coordinates to real proportions. */
function thin(p: readonly Pt[], eps: number, sx: number, sy: number): Pt[] {
    if (p.length < 3) return [...p];
    const a = p[0]!, b = p.at(-1)!, dx = (b.x - a.x) * sx, dy = (b.y - a.y) * sy, l = Math.hypot(dx, dy);
    let far = 0, at = 0;
    for (let i = 1; i < p.length - 1; i++) {
        const x = (p[i]!.x - a.x) * sx, y = (p[i]!.y - a.y) * sy;
        const d = l > 1e-9 ? Math.abs(dx * y - dy * x) / l : Math.hypot(x, y);
        if (d > far) { far = d; at = i; }
    }
    return far <= eps ? [a, b] : [...thin(p.slice(0, at + 1), eps, sx, sy).slice(0, -1), ...thin(p.slice(at), eps, sx, sy)];
}

export function contours(parts: readonly Solid[], w: number, d: number): Contour[] {
    const long = Math.max(w, d) || 1, nx = Math.max(4, Math.round((CELLS * w) / long)), nz = Math.max(4, Math.round((CELLS * d) / long));
    const h = heights(parts, nx, nz);
    const out: Contour[] = [];
    let before = Infinity;
    for (const [level, style] of [[-0.5, 'body'], [0.35, 'line'], [0.62, 'line'], [0.88, 'line']] as const) {
        const count = h.reduce((s, y) => s + (y > level ? 1 : 0), 0);
        // the same outline again says nothing
        if (count === 0 || count > before * 0.94) continue;
        before = count;
        for (const loop of trace((i, j) => i >= 0 && j >= 0 && i < nx && j < nz && h[j * nx + i]! > level, nx, nz)) {
            if (loop.length < 10 && style === 'line') continue;
            const half = loop.length >> 1, eps = (1.05 * long) / CELLS;
            const points = [...thin(loop.slice(0, half + 1), eps, w, d).slice(0, -1), ...thin([...loop.slice(half), loop[0]!], eps, w, d).slice(0, -1)];
            if (points.length >= 3) out.push({style, points});
        }
    }
    // the leaves of a tree would give hundreds of islands
    if (out.length <= 40) return out;
    return out.toSorted((a, b) => b.points.length - a.points.length).slice(0, 40).toSorted((a, b) => (a.style === b.style ? 0 : a.style === 'body' ? -1 : 1));
}

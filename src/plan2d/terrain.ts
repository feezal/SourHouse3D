// The ground on the plan: typed heights with the surveyor's triangle, lines of the same height, and arrows the way it falls.
import {normalOf, type Ground, type Place} from '../geom/terrain.ts';
import {dist, lerp, pointInPolygon} from '../geom/vec.ts';
import type {Pt} from '../model/types.ts';
import {n, seg} from './svg.ts';

/** nobody reads a fall of less than this, and a smaller patch has no room for the arrow */
const LEAST_FALL = 0.01, PATCH = 3, APART = 5, MOST = 10;

export interface Contour { z: number; /** every fourth is drawn stronger */ main: boolean; lines: [Pt, Pt][] }
/** the triangles somebody's numbers made; a lone height has only what runs out around it */
function drawn(g: Ground): Ground['surface'] {
    const {points, tris} = g.surface, {hull} = g;
    if (hull.length < 3) return g.surface;
    return {points, tris: tris.filter((_, i) => { const k = i - (i % 3), [a, b, c] = [points[tris[k]!]!, points[tris[k + 1]!]!, points[tris[k + 2]!]!]; return pointInPolygon({x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3}, hull); })};
}
export function contoursOf(g: Ground, step: number): Contour[] {
    const {points, tris} = drawn(g), out = new Map<number, [Pt, Pt][]>();
    for (let i = 0; i < tris.length; i += 3) {
        const c = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!], lo = Math.min(...c.map(p => p.z)), hi = Math.max(...c.map(p => p.z));
        for (let k = Math.ceil(lo / step - 1e-9); k * step < hi - 1e-9; k++) {
            const z = k * step, on: Pt[] = [];
            c.forEach((p, j) => {
                const q = c[(j + 1) % 3]!;
                // a corner at that height belongs to the side above it: it is met once, not twice
                if (p.z >= z !== q.z >= z) on.push(lerp(p, q, (z - p.z) / (q.z - p.z)));
            });
            if (on.length === 2 && dist(on[0]!, on[1]!) > 1e-4) out.set(k, [...(out.get(k) ?? []), [on[0]!, on[1]!]]);
        }
    }
    return [...out].toSorted((a, b) => a[0] - b[0]).map(([k, lines]) => ({z: k * step, main: k % 4 === 0, lines}));
}

export interface Fall { p: Pt; /** downhill, one long */ dir: Pt; /** 0.08 = 8 % */ share: number }
export function fallsOf(g: Ground): Fall[] {
    const {points, tris} = drawn(g), all: (Fall & {size: number})[] = [];
    for (let i = 0; i < tris.length; i += 3) {
        const [a, b, c] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!] as [Place, Place, Place], m = normalOf(a, b, c), flat = Math.hypot(m.x, m.y), share = flat / m.z;
        const size = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
        // what a bank falls is said where it is chosen; the plan draws its hatching
        const at = {x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3};
        if (share >= LEAST_FALL && size >= PATCH && Math.abs(g.height(at) - g.before(at)) < 0.02) all.push({p: {x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3}, dir: {x: m.x / flat, y: m.y / flat}, share, size});
    }
    const out: Fall[] = [];
    for (const f of all.toSorted((a, b) => b.size - a.size)) if (out.length < MOST && out.every(o => dist(o.p, f.p) > APART)) out.push(f);
    return out;
}
/** Banks as every site plan has them: strokes from the upper edge down, a long one and a short one in turn. */
export function hatching(g: Ground): string {
    let d = '';
    for (const {banks} of g.pads.values()) for (const run of banks) {
        let left = 0, k = 0;
        run.forEach((b, i) => {
            const c = run[i + 1];
            if (!c) return;
            const top = (x: typeof b): Pt => (x.fall > 0 ? x.edge : x.foot), low = (x: typeof b): Pt => (x.fall > 0 ? x.foot : x.edge), long = Math.max(dist(top(b), top(c)), dist(low(b), low(c)));
            for (; left < long; left += 0.35, k++) {
                const s = left / long, p = lerp(top(b), top(c), s), q = lerp(low(b), low(c), s);
                if (dist(p, q) > 0.12) d += seg(p, k % 2 ? lerp(p, q, 0.45) : q);
            }
            left -= long;
            if (Math.abs(b.fall) > 0.04) d += seg(b.foot, c.foot);
        });
    }
    return d;
}
export function arrow({p, dir}: Fall): string {
    const tip = {x: p.x + dir.x * 0.8, y: p.y + dir.y * 0.8}, tail = {x: p.x - dir.x * 0.8, y: p.y - dir.y * 0.8}, wing = (s: number): Pt => ({x: tip.x - dir.x * 0.3 + dir.y * 0.16 * s, y: tip.y - dir.y * 0.3 - dir.x * 0.16 * s});
    return seg(tail, tip) + `M${n(wing(1).x)} ${n(wing(1).y)}L${n(tip.x)} ${n(tip.y)}L${n(wing(-1).x)} ${n(wing(-1).y)}`;
}

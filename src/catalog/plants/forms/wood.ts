// Trunks and boughs. Each new bough begins at the place of the wood that is there already from which its way is shortest, and rises from it:
// so a tree forks as trees do, instead of having all its boughs at one point.
import {MeshBuilder, norm3, type V3} from '../../../geom/mesh.ts';
import {limb} from '../../kit/plants.ts';
import {add, far, mix, sub, type Node, type Rnd} from './leaves.ts';

export class Wood {
    readonly mesh = new MeshBuilder();
    readonly nodes: Node[] = [];
    readonly #r: Rnd;
    constructor(r: Rnd) {
        this.#r = r;
    }
    /** Along `path`, thinner from r0 to r1. `seg` 0: it is there to grow from, but not drawn. `from`: the first node new wood may begin at. */
    limb(path: readonly V3[], r0: number, r1: number, seg: number, from = 0): void {
        if (seg) limb(this.mesh, path, r0, r1, seg);
        const n = path.length - 1;
        for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
            const t = (i + k / 4) / n;
            if (t >= from) this.nodes.push({at: mix(path[i]!, path[i + 1]!, k / 4), r: r0 + (r1 - r0) * t, way: norm3(sub(path[i + 1]!, path[i]!))});
        }
        this.nodes.push({at: path[n]!, r: r1, way: norm3(sub(path[n]!, path[n - 1]!))});
    }
    /** A trunk that stands in the ground: it grows wider towards its roots, most in the last two hand's breadths, and goes on above without an edge. `fine`: 0 has no foot, 2 a round one. */
    trunk(path: readonly V3[], r0: number, r1: number, seg: number, fine: 0 | 1 | 2, from = 0): void {
        this.limb(path, r0, r1, 0, from);
        if (!seg) return;
        const n = path.length - 1, [a, b] = [path[0]!, path[1]!], tall = b[1] - a[1], total = path[n]![1] - a[1], lows = (fine === 2 ? [0, 0.7, 1.8, 3.6, 6.5] : fine === 1 ? [0, 2.5] : [0]).map(k => k * r0).filter(y => y < tall * 0.8);
        const rings = [...lows.map(y => mix(a, b, y / tall)), ...path.slice(1)], rows = rings.map((p, i) => {
            const d = norm3(sub(rings[Math.min(rings.length - 1, i + 1)]!, rings[Math.max(0, i - 1)]!)), u = norm3([d[1], -d[0], 0]), v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]], up = p[1] - a[1];
            const foot = fine ? 0.55 * Math.exp(-up / (r0 * 1.9)) : 0, r = r0 + (r1 - r0) * (up / total), lean = foot * 0.5;
            return Array.from({length: seg + 1}, (_, k) => {
                // roots begin where the trunk stands out a little
                const w = (k / seg) * 6.2832, e = r * (1 + foot * (1 + 0.28 * Math.cos(w * 3 + 1))), c = Math.cos(w), s = Math.sin(w), out: V3 = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s];
                return this.mesh.vertex(add(p, out, e), norm3([out[0], out[1] + lean, out[2]]), (k / seg) * 6.28 * r0, up);
            });
        });
        for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) {
            const [p, q, s, t] = [rows[i]![k]!, rows[i]![k + 1]!, rows[i + 1]![k + 1]!, rows[i + 1]![k]!];
            this.mesh.triangle(p, q, s);
            this.mesh.triangle(p, s, t);
        }
    }
    /** From the wood that is there to `to`. `rise`: how steeply it likes to go up, 0…1. Its thickness where it ends: `tip`. */
    reach(to: V3, o: {rise: number; tip: number; seg: number; bends?: number; wild?: number; most?: number}): void {
        let best: Node | null = null, least = Infinity;
        for (const n of this.nodes) {
            const d = far(n.at, to), flat = Math.hypot(n.at[0] - to[0], n.at[2] - to[2]), up = to[1] - n.at[1];
            // boughs rise: wood that lies too high for that is further away than it seems, and so is thin wood
            const cost = d + Math.max(0, flat * o.rise - up) * 1.6 + (n.r < o.tip * 1.15 ? d * 0.6 : 0);
            if (cost < least) { least = cost; best = n; }
        }
        if (!best) return;
        const r = this.#r, a = best.at, d = far(a, to), n = o.bends ?? 2, wild = (o.wild ?? 0.1) * d, r0 = Math.max(o.tip, Math.min(best.r * 0.72, o.tip + d * 0.022, o.most ?? 9)), path: V3[] = [a];
        for (let i = 1; i < n; i++) {
            const t = i / n, p = mix(a, to, t);
            // first out of the wood it comes from, then to where the light is
            path.push(add([p[0] + (r() - 0.5) * wild, p[1] + (r() - 0.5) * wild * 0.6 - d * 0.1 * Math.sin(t * Math.PI) * o.rise, p[2] + (r() - 0.5) * wild], best.way, d * 0.1 * Math.sin(t * Math.PI)));
        }
        path.push(to);
        this.limb(path, r0, o.tip, o.seg, 0.3);
    }
}

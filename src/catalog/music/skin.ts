// What the instruments need besides the kit: a skin of one's own points whose creases are found (the body of a cello, a scroll), the
// places of a piece that stands askew, and a piece whose size is what it takes as it stands.
import {Model} from '../kit/index.ts';
import type {GroupPose} from '../kit/index.ts';
import type {MeshData, V3} from '../../geom/mesh.ts';
import type {ItemPart, ItemSize} from '../types.ts';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Triangles over points of one's own. Where two faces meet flatter than `crease` the light runs over the edge, elsewhere it breaks; a closed
 * skin is turned outside out by itself. The grain of wood runs along `grain`.
 */
export class Skin {
    private pts: V3[] = [];
    private ids = new Map<string, number>();
    private tris: number[] = [];

    point(p: V3): number {
        const key = `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)},${Math.round(p[2] * 1e5)}`;
        let i = this.ids.get(key);
        if (i === undefined) this.ids.set(key, i = this.pts.push(p) - 1);
        return i;
    }
    tri(a: V3, b: V3, c: V3): this {
        const [i, j, k] = [this.point(a), this.point(b), this.point(c)];
        if (i !== j && j !== k && i !== k) this.tris.push(i, j, k);
        return this;
    }
    quad(a: V3, b: V3, c: V3, d: V3): this {
        return this.tri(a, b, c).tri(a, c, d);
    }
    /** Rings of as many points each, joined one to the next; `open`: the rings are lines, not loops. `caps`: both ends are closed by a fan. */
    loft(rings: readonly (readonly V3[])[], o: {open?: boolean; caps?: boolean} = {}): this {
        const n = rings[0]!.length, last = o.open ? n - 1 : n;
        for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < last; i++) {
            const j = (i + 1) % n;
            this.quad(rings[r]![i]!, rings[r]![j]!, rings[r + 1]![j]!, rings[r + 1]![i]!);
        }
        if (o.caps ?? !o.open) for (const [ring, flip] of [[rings[0]!, true], [rings.at(-1)!, false]] as const) {
            const mid = ring.reduce<V3>((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
            for (let i = 0; i < n; i++) {
                const [a, b] = [ring[i]!, ring[(i + 1) % n]!];
                if (flip) this.tri(mid, b, a);
                else this.tri(mid, a, b);
            }
        }
        return this;
    }
    build(o: {crease?: number; grain?: 0 | 1 | 2; flip?: boolean} = {}): MeshData {
        const {pts} = this, t = this.tris.slice(), count = t.length / 3, grain = o.grain ?? 1;
        const edges = new Map<number, number>();
        let volume = 0;
        for (let f = 0; f < count; f++) {
            const [a, b, c] = [t[f * 3]!, t[f * 3 + 1]!, t[f * 3 + 2]!];
            volume += dot(pts[a]!, cross(pts[b]!, pts[c]!));
            for (const [p, q] of [[a, b], [b, c], [c, a]] as const) edges.set(Math.min(p, q) * 1e6 + Math.max(p, q), (edges.get(Math.min(p, q) * 1e6 + Math.max(p, q)) ?? 0) + 1);
        }
        const closed = [...edges.values()].every(k => k === 2);
        if (o.flip ?? (closed && volume < 0)) for (let f = 0; f < count; f++) [t[f * 3 + 1], t[f * 3 + 2]] = [t[f * 3 + 2]!, t[f * 3 + 1]!];
        const normals: V3[] = [], units: V3[] = [], around: number[][] = pts.map(() => []);
        for (let f = 0; f < count; f++) {
            const n = cross(sub(pts[t[f * 3 + 1]!]!, pts[t[f * 3]!]!), sub(pts[t[f * 3 + 2]!]!, pts[t[f * 3]!]!)), l = Math.hypot(...n) || 1;
            normals.push(n);
            units.push([n[0] / l, n[1] / l, n[2] / l]);
            for (let k = 0; k < 3; k++) around[t[f * 3 + k]!]!.push(f);
        }
        const cos = Math.cos((o.crease ?? 38) * Math.PI / 180), [ua, ub] = grain === 1 ? [0, 2] : grain === 0 ? [1, 2] : [0, 1];
        const positions: number[] = [], out: number[] = [], uvs: number[] = [], indices: number[] = [], seen = new Map<string, number>();
        for (let f = 0; f < count; f++) for (let k = 0; k < 3; k++) {
            const i = t[f * 3 + k]!, n: V3 = [0, 0, 0];
            for (const g of around[i]!) if (dot(units[g]!, units[f]!) >= cos) for (let q = 0; q < 3; q++) n[q]! += normals[g]![q]!;
            const l = Math.hypot(...n) || 1, u: V3 = [n[0] / l, n[1] / l, n[2] / l], key = `${i}|${Math.round(u[0] * 50)},${Math.round(u[1] * 50)},${Math.round(u[2] * 50)}`;
            let at = seen.get(key);
            if (at === undefined) {
                seen.set(key, at = positions.length / 3);
                positions.push(...pts[i]!);
                out.push(...u);
                // across the grain: whichever of the two other axes the face lies along
                uvs.push(pts[i]![grain]!, Math.abs(units[f]![ua]!) > Math.abs(units[f]![ub]!) ? pts[i]![ub]! : pts[i]![ua]!);
            }
            indices.push(at);
        }
        return {positions: new Float32Array(positions), normals: new Float32Array(out), uvs: new Float32Array(uvs), indices: new Uint32Array(indices)};
    }
}

/** A round section of `n` points about `c`, square to the axis y. */
export const circle = (c: V3, r: number, n: number, squash = 1): V3[] => Array.from({length: n}, (_, i): V3 => {
    const a = 2 * Math.PI * i / n;
    return [c[0] + r * Math.cos(a), c[1], c[2] + r * squash * Math.sin(a)];
});

/** Where points of a group end up: the plan symbol of a piece that leans is drawn from the same pose as its shape. */
export function through(pose: GroupPose, pts: readonly V3[]): V3[] {
    const m = new Model(), flat = new Float32Array(pts.flat());
    m.group(pose, () => m.slot('x').add({positions: flat, normals: new Float32Array(flat.length), uvs: new Float32Array(pts.length * 2), indices: new Uint32Array([0, 0, 0])}));
    const p = m.parts()[0]!.mesh.positions;
    return pts.map((_, i): V3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]);
}

export interface Bounds { min: V3; max: V3 }
export function boundsOf(parts: readonly ItemPart[]): Bounds {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) p.mesh.positions.forEach((v, i) => {
        if (v < min[i % 3]!) min[i % 3] = v;
        if (v > max[i % 3]!) max[i % 3] = v;
    });
    return {min, max};
}

/** A piece as it stands: its parts moved to where an item has them, the size that makes, and by how much they were moved (for its symbol). */
export interface Fitted { parts: ItemPart[]; size: ItemSize; shift: V3 }
/** The size of what was built, to the millimetre, with its middle over the item's and its underside on the floor. */
export function fitted(parts: ItemPart[]): Fitted {
    const {min, max} = boundsOf(parts), mm = (v: number): number => Math.ceil(v * 1000 - 1e-6) / 1000;
    const shift: V3 = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2];
    return {
        parts: parts.map(p => ({...p, mesh: {...p.mesh, positions: p.mesh.positions.map((v, i) => v + shift[i % 3]!)}})),
        size: {w: mm(max[0] - min[0]), d: mm(max[2] - min[2]), h: mm(max[1] - min[1])}, shift,
    };
}
/** Remembers what was made for a set of parameters: a drum kit is not built again for every question about its size. */
export function remembered<T>(make: (p: Record<string, number | string | boolean>) => T): (p: Record<string, number | string | boolean>) => T {
    const known = new Map<string, T>();
    return p => {
        const key = JSON.stringify(Object.keys(p).sort().map(k => [k, p[k]]));
        let x = known.get(key);
        if (x === undefined) known.set(key, x = make(p));
        return x;
    };
}

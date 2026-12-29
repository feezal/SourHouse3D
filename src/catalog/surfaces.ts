// What can be seen of each surface of a thing, and where on it: for those who only have the name, and a name like "Material__93" says nothing.
import type {MeshData} from '../geom/mesh.ts';
import type {ItemType} from './types.ts';

export interface SurfaceFact {
    slot: string;
    /** of all that can be seen of the thing, 0…1 */
    share: number;
    /** between these shares of its height nearly all of it lies, 0 = the floor */
    low: number;
    high: number;
    /** between these shares of its depth, 0 = the back */
    back: number;
    front: number;
    /** its own look is a picture and no colour */
    picture: boolean;
}

/** points across a view of the thing */
const N = 72;
const BINS = 40;
const facts = new WeakMap<ItemType, SurfaceFact[]>();

/** Biggest first; surfaces that cannot be seen at all are left out. Looked at from the four sides and from above, in its usual size. Empty until its model is there. For things without moving parts, as imported ones are. */
export function seenSurfaces(type: ItemType): SurfaceFact[] {
    const known = facts.get(type);
    if (known) return known;
    const {w, d, h} = type.size, slots = type.slots.map(s => s.id), parts = type.build(type.size, {}).filter(p => slots.includes(p.slot));
    const area = slots.map(() => 0), tall = slots.map(() => new Float64Array(BINS)), deep = slots.map(() => new Float64Array(BINS));
    const bin = (v: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(v * BINS)));
    // [across, up, towards the eye] of a point, and the size of the view
    type View = {to: (m: MeshData, i: number) => [number, number, number]; w: number; h: number; at: (u: number, v: number, z: number) => [number, number]};
    const X = (m: MeshData, i: number) => m.positions[i * 3]! / w + 0.5, Y = (m: MeshData, i: number) => m.positions[i * 3 + 1]! / h, Z = (m: MeshData, i: number) => m.positions[i * 3 + 2]! / d + 0.5;
    const views: View[] = [
        {to: (m, i) => [X(m, i), Y(m, i), Z(m, i)], w, h, at: (_, v, z) => [v, z]},
        {to: (m, i) => [X(m, i), Y(m, i), 1 - Z(m, i)], w, h, at: (_, v, z) => [v, 1 - z]},
        {to: (m, i) => [Z(m, i), Y(m, i), X(m, i)], w: d, h, at: (u, v) => [v, u]},
        {to: (m, i) => [Z(m, i), Y(m, i), 1 - X(m, i)], w: d, h, at: (u, v) => [v, u]},
        {to: (m, i) => [X(m, i), Z(m, i), Y(m, i)], w, h: d, at: (_, v, z) => [z, v]},
    ];
    for (const view of views) {
        const near = new Float32Array(N * N).fill(-Infinity), who = new Int32Array(N * N).fill(-1);
        for (const p of parts) {
            const slot = slots.indexOf(p.slot), {mesh} = p, at = (i: number) => view.to(mesh, i);
            for (let k = 0; k < mesh.indices.length; k += 3) {
                const a = at(mesh.indices[k]!), b = at(mesh.indices[k + 1]!), c = at(mesh.indices[k + 2]!);
                const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
                if (Math.abs(den) < 1e-12) continue;
                const u0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) * N - 0.5)), u1 = Math.min(N - 1, Math.floor(Math.max(a[0], b[0], c[0]) * N - 0.5));
                const v0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) * N - 0.5)), v1 = Math.min(N - 1, Math.floor(Math.max(a[1], b[1], c[1]) * N - 0.5));
                for (let j = v0; j <= v1; j++) for (let i = u0; i <= u1; i++) {
                    const x = (i + 0.5) / N, y = (j + 0.5) / N;
                    const s = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den, t = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den;
                    if (s < -1e-9 || t < -1e-9 || s + t > 1 + 1e-9) continue;
                    const z = s * a[2] + t * b[2] + (1 - s - t) * c[2], q = j * N + i;
                    if (z > near[q]!) { near[q] = z; who[q] = slot; }
                }
            }
        }
        const one = view.w * view.h;
        for (let q = 0; q < who.length; q++) {
            const slot = who[q]!;
            if (slot < 0) continue;
            const [y, z] = view.at(((q % N) + 0.5) / N, (Math.floor(q / N) + 0.5) / N, near[q]!);
            area[slot]! += one;
            tall[slot]![bin(y)]! += one;
            deep[slot]![bin(z)]! += one;
        }
    }
    const total = area.reduce((s, v) => s + v, 0);
    const out = slots.map((slot, i): SurfaceFact => {
        const [low, high] = spread(tall[i]!, area[i]!), [back, front] = spread(deep[i]!, area[i]!);
        return {slot, share: total ? area[i]! / total : 0, low, high, back, front, picture: parts.some(p => p.slot === slot && p.picture)};
    }).filter(f => f.share > 0).toSorted((a, b) => b.share - a.share);
    facts.set(type, out);
    return out;
}
/** Where nearly all of it lies: a stray corner does not make a table top reach the floor. */
function spread(bins: Float64Array, all: number): [number, number] {
    let low = 0, high = BINS, sum = 0;
    while (low < BINS - 1 && (sum += bins[low]!) < all * 0.03) low++;
    sum = 0;
    while (high > low + 1 && (sum += bins[high - 1]!) < all * 0.03) high--;
    return [low / BINS, high / BINS];
}

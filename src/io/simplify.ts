// Fewer triangles for furniture where a file has a budget (feezal draws the house on wall tablets).
import type {MeshData} from '../geom/mesh.ts';

type Simplifier = (mesh: MeshData, error: number) => MeshData;

export async function simplifier(): Promise<Simplifier> {
    const {MeshoptSimplifier: s} = await import('three/addons/libs/meshopt_simplifier.module.js');
    await s.ready;
    return (mesh, error) => {
        if (mesh.indices.length < 36) return mesh;
        // `error` is in metres; pieces smaller than it would vanish, so something always stays
        const [indices] = s.simplify(mesh.indices, mesh.positions, 3, Math.ceil(mesh.indices.length / 48) * 3, error, ['ErrorAbsolute', 'Prune', 'Permissive']);
        return indices.length > 0 && indices.length < mesh.indices.length ? compact(mesh, indices) : mesh;
    };
}

/** Only the vertices that are still used. */
function compact(m: MeshData, indices: Uint32Array): MeshData {
    const map = new Map<number, number>(), out = new Uint32Array(indices.length);
    indices.forEach((v, i) => {
        let k = map.get(v);
        if (k === undefined) map.set(v, (k = map.size));
        out[i] = k;
    });
    const pick = (a: Float32Array, n: number): Float32Array => {
        const r = new Float32Array(map.size * n);
        for (const [from, to] of map) for (let k = 0; k < n; k++) r[to * n + k] = a[from * n + k]!;
        return r;
    };
    return {positions: pick(m.positions, 3), normals: pick(m.normals, 3), uvs: pick(m.uvs, 2), indices: out};
}

/**
 * Foliage: many small things that hang together with nothing. Merging vertices cannot thin those, so only a share of them stays,
 * each a little bigger, and the crown keeps its density. Null when the mesh is not of that kind, or has fewer than `least` of them.
 */
export function scatter(m: MeshData, share: number, least = 100): MeshData | null {
    const vertices = m.positions.length / 3, parent = new Uint32Array(vertices);
    const root = (i: number): number => {
        while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
        return i;
    };
    // faces of one leaf may only share the place of a corner, not the vertex
    const at = new Map<string, number>();
    for (let i = 0; i < vertices; i++) {
        const k = [0, 1, 2].map(a => Math.round(m.positions[3 * i + a]! * 1e4)).join();
        parent[i] = at.get(k) ?? i;
        if (parent[i] === i) at.set(k, i);
    }
    const {indices} = m, triangles = indices.length / 3;
    for (let t = 0; t < triangles; t++) {
        const a = root(indices[3 * t]!);
        parent[root(indices[3 * t + 1]!)] = a;
        parent[root(indices[3 * t + 2]!)] = root(a);
    }
    const pieces = new Map<number, number[]>();
    for (let t = 0; t < triangles; t++) {
        const r = root(indices[3 * t]!);
        (pieces.get(r) ?? pieces.set(r, []).get(r)!).push(t);
    }
    // the body of a hedge is in pieces too, but in bigger ones: those stay
    const areas = new Map(Array.from(pieces, ([r, p]) => [r, p.reduce((n, t) => n + areaOf(m, t), 0)]));
    const leaf = 4 * (Array.from(areas.values()).toSorted((a, b) => a - b)[areas.size >> 1] ?? 0);
    const isLeaf = (r: number, p: number[]): boolean => p.length <= 24 && areas.get(r)! <= leaf;
    const small = Array.from(pieces).filter(([r, p]) => isLeaf(r, p));
    if (small.length < least || small.reduce((n, [, p]) => n + p.length, 0) < triangles / 2) return null;

    const positions = m.positions.slice(), keep: number[] = [], grow = Math.min(1.8, share ** -0.5);
    let due = 0;
    for (const [r, piece] of pieces) {
        const loose = isLeaf(r, piece);
        if (loose) {
            due += share;
            if (due < 1) continue;
            due--;
        }
        const own = piece.flatMap(t => [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!]);
        keep.push(...own);
        if (!loose) continue;
        const used = new Set(own), c = [0, 0, 0];
        for (const v of used) for (let a = 0; a < 3; a++) c[a]! += m.positions[3 * v + a]! / used.size;
        for (const v of used) for (let a = 0; a < 3; a++) positions[3 * v + a] = c[a]! + (m.positions[3 * v + a]! - c[a]!) * grow;
    }
    return compact({...m, positions}, Uint32Array.from(keep));
}

function areaOf(m: MeshData, t: number): number {
    const p = (k: number, a: number): number => m.positions[3 * m.indices[3 * t + k]! + a]!;
    const [ux, uy, uz] = [0, 1, 2].map(a => p(1, a) - p(0, a)) as [number, number, number];
    const [vx, vy, vz] = [0, 1, 2].map(a => p(2, a) - p(0, a)) as [number, number, number];
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}

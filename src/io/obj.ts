// Meshes → OBJ + MTL, in centimetres. Pure.
import type {MeshData, V3} from '../geom/mesh.ts';

export interface ObjPart {
    mesh: MeshData;
    /** `g` line; the default says nothing */
    group?: string;
    material: ObjMaterial;
    /** texture coordinates in repeats, v up */
    uvs?: Float32Array;
}
export interface ObjMaterial {
    name: string;
    /** #rrggbb */
    color: string;
    opacity: number;
    shine: number;
    /** file name in the same folder */
    map?: string;
}

const f = (v: number): string => String(Math.round(v * 1e4) / 1e4 + 0);

export function writeObj(parts: readonly ObjPart[], library: string): {obj: string; mtl: string} {
    const lines = [`mtllib ${library}`], materials = new Map<string, ObjMaterial>();
    let v0 = 1, t0 = 1, n0 = 1;
    for (const p of parts) {
        const {positions, normals, indices} = p.mesh;
        if (indices.length === 0) continue;
        materials.set(p.material.name, p.material);
        lines.push(`g ${p.group ?? 'model'}`, `usemtl ${p.material.name}`);
        // equal points and normals are written once: the file is half as long
        const share = (a: Float32Array, n: number, scale: number, key: string): {at: number[]; size: number} => {
            const seen = new Map<string, number>(), at: number[] = [];
            for (let i = 0; i < a.length; i += n) {
                let s = key;
                for (let k = 0; k < n; k++) s += ` ${f(a[i + k]! * scale)}`;
                let q = seen.get(s);
                if (q === undefined) {
                    q = seen.size;
                    seen.set(s, q);
                    lines.push(s);
                }
                at.push(q);
            }
            return {at, size: seen.size};
        };
        const v = share(positions, 3, 100, 'v'), n = share(normals, 3, 1, 'vn'), t = p.uvs ? share(p.uvs, 2, 1, 'vt') : null;
        const corner = (i: number): string => `${v0 + v.at[i]!}/${t ? t0 + t.at[i]! : ''}/${n0 + n.at[i]!}`;
        for (let i = 0; i < indices.length; i += 3) {
            const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
            // rounding may have closed a very small triangle
            if (v.at[a] === v.at[b] || v.at[b] === v.at[c] || v.at[a] === v.at[c]) continue;
            lines.push(`f ${corner(a)} ${corner(b)} ${corner(c)}`);
        }
        v0 += v.size;
        n0 += n.size;
        t0 += t?.size ?? 0;
    }
    const mtl = [...materials.values()].map(m => {
        const c = parseInt(m.color.slice(1), 16), kd = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map(x => f(x / 255)).join(' '), ks = f(m.shine * 0.5);
        return `newmtl ${m.name}\nKa ${kd}\nKd ${kd}\nKs ${ks} ${ks} ${ks}\nNs ${f(4 + m.shine * 96)}\nillum ${m.shine > 0.05 ? 2 : 1}\nd ${f(m.opacity)}\n${m.map ? `map_Kd ${m.map}\n` : ''}`;
    }).join('\n');
    return {obj: `${lines.join('\n')}\n`, mtl};
}

/** Two specks that stretch a model to the given box: other programs scale a model to its bounding box. */
export function corners(min: V3, max: V3): MeshData {
    const e = 0.0004, p: number[] = [];
    for (const [q, s] of [[min, 1], [max, -1]] as const) p.push(q[0], q[1], q[2], q[0] + s * e, q[1], q[2] + s * e, q[0], q[1] + s * e, q[2]);
    return {positions: Float32Array.from(p), normals: Float32Array.from({length: 18}, (_, i) => (i % 3 === 1 ? 1 : 0)), uvs: new Float32Array(12), indices: Uint32Array.from([0, 1, 2, 3, 4, 5])};
}

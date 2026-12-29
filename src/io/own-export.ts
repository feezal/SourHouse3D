// Pictures of the person's own on their way into a file of another program. Pure; the browser reads the pixels (pictures.ts).
import {isOwn, type OwnPicture} from '../catalog/types.ts';
import type {Part} from '../build/types.ts';
import type {MeshData} from '../geom/mesh.ts';
import type {GlbImage} from './glb.ts';

export interface Pixels { width: number; height: number; /** RGBA, sRGB, row 0 is the top */ data: Uint8ClampedArray }
export interface OwnSource {
    /** a file every program can read; null: it is not there */
    image(p: OwnPicture): Promise<GlbImage | null>;
    pixels(p: OwnPicture, longest: number): Promise<Pixels | null>;
}
/** One picture may lie on papers of several colours. */
export const ownKey = (p: OwnPicture): string => `${p.id}${p.under}`;

/** Dots across the longer side, and triangles for all pictures together: what a wall tablet takes for a little decoration. */
const DOTS = 40, MOST = 40_000;
/**
 * For a format without textures: the picture as a grid of coloured points, blurred like one seen from across the room.
 * `mesh` is the printed sheet, four corners, from the lower left one round.
 */
export function mosaic(mesh: MeshData, p: Pixels, dots = DOTS): {mesh: MeshData; colors: number[]} {
    const {positions: q, uvs: t} = mesh, side = (a: number, b: number): number => Math.hypot(q[a * 3]! - q[b * 3]!, q[a * 3 + 1]! - q[b * 3 + 1]!, q[a * 3 + 2]! - q[b * 3 + 2]!);
    const w = side(0, 1), h = side(1, 2), nx = Math.max(1, Math.round(dots * Math.min(1, w / h))), ny = Math.max(1, Math.round(dots * Math.min(1, h / w)));
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], colors: number[] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const a = i / nx, b = j / ny, mix = (s: Float32Array, n: number, k: number): number =>
            (s[k]! * (1 - a) + s[n + k]! * a) * (1 - b) + (s[3 * n + k]! * (1 - a) + s[2 * n + k]! * a) * b;
        for (const k of [0, 1, 2]) positions.push(mix(q, 3, k));
        normals.push(...mesh.normals.subarray(0, 3));
        const u = mix(t, 2, 0), v = mix(t, 2, 1);
        uvs.push(u, v);
        colors.push(...sample(p, u, 1 - v));
        if (i < nx && j < ny) {
            const o = j * (nx + 1) + i;
            indices.push(o, o + 1, o + nx + 2, o, o + nx + 2, o + nx + 1);
        }
    }
    // a mirrored piece has its corners the other way round
    if (mesh.indices[1] !== 1) for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2]!, indices[i + 1]!];
    return {mesh: {positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices)}, colors};
}
function sample({width: w, height: h, data}: Pixels, u: number, v: number): number[] {
    const x = Math.min(w - 1, Math.max(0, u * w - 0.5)), y = Math.min(h - 1, Math.max(0, v * h - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y);
    const x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), a = x - x0, b = y - y0;
    return [0, 1, 2].map(k => Math.round((data[(y0 * w + x0) * 4 + k]! * (1 - a) + data[(y0 * w + x1) * 4 + k]! * a) * (1 - b) + (data[(y1 * w + x0) * 4 + k]! * (1 - a) + data[(y1 * w + x1) * 4 + k]! * a) * b));
}
/** Reads what a house shows, once each, and says how fine it may be drawn. */
export async function mosaics(parts: readonly Part[], own: OwnSource | undefined): Promise<(part: Part, mesh: MeshData) => {mesh: MeshData; colors: number[]} | null> {
    const seen = new Map<string, Pixels>(), all = own ? parts.filter(p => isOwn(p.picture)) : [], dots = Math.max(6, Math.min(DOTS, Math.floor(Math.sqrt(MOST / 2 / Math.max(1, all.length)))));
    for (const {picture: p} of all) {
        if (!isOwn(p) || seen.has(ownKey(p))) continue;
        const px = await own!.pixels(p, dots * 2);
        if (px) seen.set(ownKey(p), px);
    }
    return (part, mesh) => {
        const px = isOwn(part.picture) ? seen.get(ownKey(part.picture)) : undefined;
        return px ? mosaic(mesh, px, dots) : null;
    };
}

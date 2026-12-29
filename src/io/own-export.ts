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
    /** a part of it, on its paper, scaled down until its longer side has at most `longest` pixels */
    cut(p: OwnPicture, part: Cut, longest: number): Promise<GlbImage | null>;
}
/** whole pixels of a picture, from its upper left corner */
export interface Cut { x: number; y: number; w: number; h: number }
/** One picture may lie on papers of several colours. */
export const ownKey = (p: OwnPicture): string => `${p.id}${p.under}`;

/** What feezal reads: so many different images in a house, and their longer side in pixels (MOST_PICTURES, PICTURE_TIERS there). */
const IMAGES = 8, SIDE = 512;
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
/** The part of a picture that all its sheets together show. The rest stays at home, and the pixels go to what is seen. */
function seenOf(p: OwnPicture, sheets: readonly Part[]): Cut {
    let [u0, v0, u1, v1] = [1, 1, 0, 0];
    for (const {mesh: {uvs}} of sheets) for (let i = 0; i < uvs.length; i += 2) {
        [u0, u1] = [Math.min(u0, uvs[i]!), Math.max(u1, uvs[i]!)];
        [v0, v1] = [Math.min(v0, 1 - uvs[i + 1]!), Math.max(v1, 1 - uvs[i + 1]!)];
    }
    // the coordinates have seven digits: 300.0001 is 300
    const span = (a: number, b: number, n: number): [number, number] => {
        const from = Math.min(n - 1, Math.max(0, Math.floor(a * n + 0.01)));
        return [from, Math.max(1, Math.min(n, Math.ceil(b * n - 0.01)) - from)];
    };
    const [x, w] = span(u0, u1, p.width), [y, h] = span(v0, v1, p.height);
    return {x, y, w, h};
}
const areaOf = ({mesh: {positions: q}}: Part): number => {
    const side = (a: number, b: number): number => Math.hypot(...[0, 1, 2].map(k => q[a * 3 + k]! - q[b * 3 + k]!));
    return side(0, 1) * side(1, 2);
};

export interface Print {
    mesh: MeshData;
    colors: number[];
    /** as an image too: which one, and where its vertices are in it, v downwards. Not there: the coloured points are all there is */
    image?: {index: number; uv: Float32Array};
}
/**
 * The pictures for feezal. Every one is a grid of coloured points, how fine depends on how many there are; the largest ones are images as well, and their
 * points then show the image where a reader knows images, and their colours where it does not.
 */
export async function prints(parts: readonly Part[], own: OwnSource | undefined): Promise<{images: GlbImage[]; print(part: Part, mesh: MeshData): Print | null}> {
    const hung = new Map<string, {p: OwnPicture; sheets: Part[]}>(), images: GlbImage[] = [];
    for (const part of own ? parts : []) if (isOwn(part.picture)) {
        const key = ownKey(part.picture);
        (hung.get(key) ?? hung.set(key, {p: part.picture, sheets: []}).get(key)!).sheets.push(part);
    }
    const all = [...hung.values()].reduce((s, h) => s + h.sheets.length, 0), dots = Math.max(6, Math.min(DOTS, Math.floor(Math.sqrt(MOST / 2 / Math.max(1, all)))));
    const size = (h: {sheets: Part[]}): number => h.sheets.reduce((s, x) => s + areaOf(x), 0);
    const seen = new Map<string, {px: Pixels; image?: {index: number; cut: Cut}}>();
    for (const [key, h] of [...hung].toSorted((a, b) => size(b[1]) - size(a[1]))) {
        const px = await own!.pixels(h.p, dots * 2);
        if (!px) continue;
        const cut = seenOf(h.p, h.sheets), image = images.length < IMAGES ? await own!.cut(h.p, cut, SIDE) : null;
        seen.set(key, {px, ...(image ? {image: {index: images.push(image) - 1, cut}} : {})});
    }
    return {images, print: (part, mesh) => {
        const p = isOwn(part.picture) ? part.picture : null, s = p && seen.get(ownKey(p));
        if (!p || !s) return null;
        const grid = mosaic(mesh, s.px, dots);
        if (!s.image) return grid;
        const {index, cut} = s.image;
        return {...grid, image: {index, uv: grid.mesh.uvs.map((v, i) => (i % 2 ? ((1 - v) * p.height - cut.y) / cut.h : (v * p.width - cut.x) / cut.w))}};
    }};
}

// A small writer for binary glTF 2.0: a node tree with extras, indexed triangles, optional vertex colours, textures and
// one morph target. Pure, runs in Node.
import type {MeshData, V3} from '../geom/mesh.ts';
import {linear, rgb} from './meshes.ts';

export interface GlbMaterial {
    name: string;
    color?: string;
    opacity?: number;
    roughness?: number;
    metalness?: number;
    doubleSided?: boolean;
    /** index into `images` */
    image?: number;
    emissive?: string;
    /** its image shines by itself: a screen */
    shines?: boolean;
}
export interface GlbPrimitive {
    mesh: MeshData;
    /** sRGB 0…255, three per vertex */
    colors?: Uint8Array;
    material: number;
    /** with a texture: the UVs, already in repeats */
    uvs?: Float32Array;
    /** where every vertex is when the part has moved all the way */
    moved?: Float32Array;
    /** more triangles between the same vertices, each with a texture: they follow as primitives of their own after all those of the node */
    sheets?: {
        /** where vertices are in the pictures, 0…1, v downwards, by the number of the first of them; ascending */
        uvs: readonly {first: number; uv: Float32Array}[];
        faces: readonly {material: number; indices: Uint32Array}[];
    };
}
export interface GlbNode {
    name: string;
    extras?: object;
    translation?: V3;
    /** there, but not to be seen: glTF's own way is a scale of 0 */
    away?: boolean;
    /** radians about +Y */
    rotationY?: number;
    primitives?: GlbPrimitive[];
    /** quantized: the node itself brings its mesh back to metres, not the one its mesh hangs from. Only without children */
    framed?: boolean;
    /** how far the morph target is applied, 0…1 */
    weight?: number;
    children?: GlbNode[];
}
export interface GlbImage { bytes: Uint8Array; mime: string }
export interface GlbStats { triangles: number; vertices: number; drawCalls: number; bytes: number }

const align = (n: number): number => (n + 3) & ~3;

export function writeGlb(root: GlbNode, materials: readonly GlbMaterial[], o: {images?: readonly GlbImage[]; /** the images end at their edges instead of being repeated */ clamp?: boolean; quantize?: boolean} = {}): {glb: Uint8Array<ArrayBuffer>; stats: GlbStats} {
    const chunks: Uint8Array[] = [];
    let length = 0;
    const views: object[] = [], accessors: object[] = [], meshes: object[] = [], nodes: Record<string, unknown>[] = [];
    const stats: GlbStats = {triangles: 0, vertices: 0, drawCalls: 0, bytes: 0};

    const view = (data: ArrayBufferView, more: object = {}): number => {
        const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        views.push({buffer: 0, byteOffset: length, byteLength: bytes.length, ...more});
        chunks.push(bytes);
        length += bytes.length;
        const pad = align(length) - length;
        if (pad) chunks.push(new Uint8Array(pad));
        length += pad;
        return views.length - 1;
    };
    const accessor = (a: object): number => accessors.push(a) - 1;
    const VERTEX = {target: 34962}, INDEX = {target: 34963};
    const floats = (data: Float32Array, type: 'VEC2' | 'VEC3', bounds = false): number => accessor({
        bufferView: view(data, VERTEX), componentType: 5126, count: data.length / (type === 'VEC2' ? 2 : 3), type, ...(bounds ? range(data) : {}),
    });

    interface Written { attributes: Record<string, number>; material: number; indices: number }
    const faces = (indices: Uint32Array, n: number): number => {
        stats.triangles += indices.length / 3;
        stats.drawCalls++;
        const wide = n > 65535;
        return accessor({bufferView: view(wide ? indices : Uint16Array.from(indices), INDEX), componentType: wide ? 5125 : 5123, count: indices.length, type: 'SCALAR'});
    };
    /** The vertices are shared with the primitive they lie in; only the few that have a place in a picture say so (a sparse accessor). */
    const sheets = (p: GlbPrimitive, on: Written): Written[] => {
        if (!p.sheets) return [];
        const {uvs} = p.sheets, count = uvs.reduce((s, u) => s + u.uv.length / 2, 0), at = new Uint32Array(count), uv = new Uint16Array(count * 2);
        let k = 0;
        for (const u of uvs) for (let i = 0; i < u.uv.length / 2; i++, k++) {
            at[k] = u.first + i;
            for (const c of [0, 1]) uv[k * 2 + c] = Math.round(Math.min(1, Math.max(0, u.uv[i * 2 + c]!)) * 65535);
        }
        const n = p.mesh.positions.length / 3, TEXCOORD_0 = accessor({
            componentType: 5123, normalized: true, count: n, type: 'VEC2',
            sparse: {count, indices: {bufferView: view(at), componentType: 5125}, values: {bufferView: view(uv)}},
        });
        return p.sheets.faces.map(f => ({attributes: {...on.attributes, TEXCOORD_0}, material: f.material, indices: faces(f.indices, n)}));
    };

    const primitive = (p: GlbPrimitive, frame: {min: V3; scale: number} | null): Written & {targets?: object[]} => {
        const {positions, normals, indices} = p.mesh, n = positions.length / 3, attributes: Record<string, number> = {};
        if (frame) {
            // 16-bit positions in the mesh's box, 8-bit normals (KHR_mesh_quantization): half the size
            const q = new Uint16Array(n * 4), lo = [65535, 65535, 65535], hi = [0, 0, 0], qn = new Int8Array(n * 4);
            for (let i = 0; i < n; i++) {
                for (let k = 0; k < 3; k++) {
                    const v = Math.max(0, Math.min(65535, Math.round((positions[i * 3 + k]! - frame.min[k]!) / frame.scale)));
                    q[i * 4 + k] = v;
                    lo[k] = Math.min(lo[k]!, v);
                    hi[k] = Math.max(hi[k]!, v);
                    qn[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, normals[i * 3 + k]!)) * 127);
                }
            }
            attributes['POSITION'] = accessor({bufferView: view(q, {...VERTEX, byteStride: 8}), componentType: 5123, count: n, type: 'VEC3', min: lo, max: hi});
            attributes['NORMAL'] = accessor({bufferView: view(qn, {...VERTEX, byteStride: 4}), componentType: 5120, normalized: true, count: n, type: 'VEC3'});
        } else {
            attributes['POSITION'] = floats(positions, 'VEC3', true);
            attributes['NORMAL'] = floats(normals, 'VEC3');
        }
        if (p.uvs) attributes['TEXCOORD_0'] = floats(p.uvs, 'VEC2');
        if (p.colors) {
            const c = new Uint8Array(n * 4);
            for (let i = 0; i < n; i++) {
                for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.round(linear(p.colors[i * 3 + k]! / 255) * 255);
                c[i * 4 + 3] = 255;
            }
            attributes['COLOR_0'] = accessor({bufferView: view(c, {...VERTEX, byteStride: 4}), componentType: 5121, normalized: true, count: n, type: 'VEC4'});
        }
        stats.vertices += n;
        return {
            attributes, material: p.material, indices: faces(indices, n),
            ...(p.moved ? {targets: [{POSITION: floats(p.moved.map((v, i) => v - positions[i]!), 'VEC3', true)}]} : {}),
        };
    };

    const node = (d: GlbNode): number => {
        const out: Record<string, unknown> = {name: d.name}, index = nodes.push(out) - 1, children: number[] = [];
        if (d.extras) out['extras'] = d.extras;
        if (d.translation) out['translation'] = d.translation;
        if (d.away) out['scale'] = [0, 0, 0];
        if (d.rotationY) out['rotation'] = [0, Math.sin(d.rotationY / 2), 0, Math.cos(d.rotationY / 2)];
        const prims = (d.primitives ?? []).filter(p => p.mesh.indices.length > 0);
        if (prims.length) {
            let frame: {min: V3; scale: number} | null = null;
            if (o.quantize && !prims.some(p => p.moved)) {
                const boxes = prims.map(p => range(p.mesh.positions));
                const min = [0, 1, 2].map(k => Math.min(...boxes.map(b => b.min[k]!))) as V3, max = [0, 1, 2].map(k => Math.max(...boxes.map(b => b.max[k]!)));
                frame = {min, scale: (Math.max(...max.map((v, k) => v - min[k]!)) || 1) / 65535};
            }
            const morph = prims.some(p => p.moved);
            const written = prims.map(p => primitive(p, frame)), primitives = [...written, ...prims.flatMap((p, i) => sheets(p, written[i]!))];
            const mesh = meshes.push({name: d.name, primitives, ...(morph ? {weights: [d.weight ?? 0]} : {})}) - 1;
            const metres = frame ? {translation: frame.min, scale: [frame.scale, frame.scale, frame.scale]} : {};
            if (d.framed) Object.assign(out, metres);
            children.push(nodes.push({name: `${d.name}#mesh`, mesh, ...(d.framed ? {} : metres)}) - 1);
        }
        for (const c of d.children ?? []) children.push(node(c));
        if (children.length) out['children'] = children;
        return index;
    };
    node(root);

    const images = (o.images ?? []).map(i => ({bufferView: view(i.bytes), mimeType: i.mime}));
    const json: Record<string, unknown> = {
        asset: {version: '2.0', generator: 'SourHouse3D'},
        ...(o.quantize ? {extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization']} : {}),
        scene: 0, scenes: [{nodes: [0]}], nodes,
        materials: materials.map(m => ({
            name: m.name,
            pbrMetallicRoughness: {
                baseColorFactor: [...rgb(m.color ?? '#ffffff').map(linear), m.opacity ?? 1], metallicFactor: m.metalness ?? 0, roughnessFactor: m.roughness ?? 0.9,
                ...(m.image === undefined || m.shines ? {} : {baseColorTexture: {index: m.image}}),
            },
            ...(m.shines && m.image !== undefined ? {emissiveFactor: [1, 1, 1], emissiveTexture: {index: m.image}} : {}),
            ...(m.emissive ? {emissiveFactor: rgb(m.emissive).map(linear)} : {}),
            ...(m.doubleSided ? {doubleSided: true} : {}), ...((m.opacity ?? 1) < 0.99 ? {alphaMode: 'BLEND'} : {}),
        })),
        ...(images.length ? {images, samplers: [{magFilter: 9729, minFilter: 9987, wrapS: o.clamp ? 33071 : 10497, wrapT: o.clamp ? 33071 : 10497}], textures: images.map((_, source) => ({source, sampler: 0}))} : {}),
        ...(meshes.length ? {meshes, accessors, bufferViews: views, buffers: [{byteLength: length}]} : {}),
    };
    const text = new TextEncoder().encode(JSON.stringify(json)), jsonLength = align(text.length);
    const glb = new Uint8Array(20 + jsonLength + (length ? 8 + length : 0)), dv = new DataView(glb.buffer);
    [0x46546c67, 2, glb.length, jsonLength, 0x4e4f534a].forEach((v, i) => dv.setUint32(i * 4, v, true));
    glb.fill(0x20, 20, 20 + jsonLength);
    glb.set(text, 20);
    if (length) {
        dv.setUint32(20 + jsonLength, length, true);
        dv.setUint32(24 + jsonLength, 0x004e4942, true);
        let at = 28 + jsonLength;
        for (const c of chunks) {
            glb.set(c, at);
            at += c.length;
        }
    }
    stats.bytes = glb.length;
    return {glb, stats};
}

function range(p: Float32Array): {min: number[]; max: number[]} {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
        const k = i % 3, v = p[i]!;
        if (v < min[k]!) min[k] = v;
        if (v > max[k]!) max[k] = v;
    }
    return {min, max};
}

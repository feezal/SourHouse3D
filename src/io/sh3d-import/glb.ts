// GLB → the same raw parts an OBJ gives: triangles per material, in the file's own space, plus its pictures.
import {BufferAttribute, Color, Matrix3, Mesh, SRGBColorSpace, Vector3, type BufferGeometry, type MeshStandardMaterial} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {strFromU8} from 'fflate';
import type {MtlMaterial} from './obj.ts';
import type {Raw} from './model.ts';

interface Json {
    images?: {bufferView?: number; mimeType?: string}[];
    textures?: {source?: number}[];
    bufferViews?: {byteOffset?: number; byteLength: number}[];
    materials?: {name?: string; pbrMetallicRoughness?: {baseColorTexture?: {index: number}}}[];
}
/** The pictures as they lie in the file: our own decoder makes them small. */
function picturesOf(bytes: Uint8Array): {files: Map<string, Uint8Array>; ofMaterial: (string | undefined)[]} {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), length = view.getUint32(12, true);
    const json = JSON.parse(strFromU8(bytes.subarray(20, 20 + length))) as Json, start = 20 + length + 8;
    const files = new Map<string, Uint8Array>();
    json.images?.forEach((img, i) => {
        const v = img.bufferView === undefined ? undefined : json.bufferViews?.[img.bufferView];
        if (v) files.set(`image-${i}`, bytes.slice(start + (v.byteOffset ?? 0), start + (v.byteOffset ?? 0) + v.byteLength));
    });
    return {files, ofMaterial: (json.materials ?? []).map(m => {
        const t = m.pbrMetallicRoughness?.baseColorTexture?.index, source = t === undefined ? undefined : json.textures?.[t]?.source;
        return source !== undefined && files.has(`image-${source}`) ? `image-${source}` : undefined;
    })};
}

export async function readGlb(bytes: Uint8Array): Promise<{raw: Raw; files: Map<string, Uint8Array>}> {
    const {files, ofMaterial} = picturesOf(bytes);
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    // the loader must not decode the pictures: a worker has no <img>, and we do it ourselves
    loader.register(parser => ({name: 'no-pictures', loadTexture: () => Promise.resolve(null as never), parser}));
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '');
    gltf.scene.updateMatrixWorld(true);
    const parts: Raw['parts'] = [], materials = new Map<string, MtlMaterial>(), names = new Map<unknown, string>();
    gltf.scene.traverse(o => {
        if (!(o instanceof Mesh)) return;
        const mesh = o as Mesh<BufferGeometry, MeshStandardMaterial | MeshStandardMaterial[]>;
        const m = Array.isArray(mesh.material) ? mesh.material[0]! : mesh.material;
        const index = gltf.parser.associations.get(m)?.materials ?? -1;
        let name = names.get(index);
        if (name === undefined) {
            name = m.name || `material ${names.size + 1}`;
            while (materials.has(name)) name += ' ';
            names.set(index, name);
            const c = new Color().copy(m.color ?? new Color(1, 1, 1)).getRGB({r: 0, g: 0, b: 0}, SRGBColorSpace), map = ofMaterial[index];
            const see = m.transparent ? m.opacity : 1;
            materials.set(name, {
                color: [c.r, c.g, c.b], opacity: see, specular: m.metalness > 0.5 ? 0 : 1 - (m.roughness ?? 1), shininess: 100 * (1 - (m.roughness ?? 1)), ...(map ? {map} : {}),
            });
        }
        const g = mesh.geometry, pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), uv = g.getAttribute('uv');
        if (!pos) return;
        const n = pos.count, positions = new Float32Array(n * 3), normals = nrm ? new Float32Array(n * 3) : null, uvs = uv ? new Float32Array(n * 2) : null;
        const v = new Vector3(), turn = new Matrix3().getNormalMatrix(mesh.matrixWorld);
        for (let i = 0; i < n; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).toArray(positions, i * 3);
            if (normals) v.fromBufferAttribute(nrm!, i).applyMatrix3(turn).normalize().toArray(normals, i * 3);
            // glTF counts v downwards
            if (uvs) uvs.set([uv!.getX(i), 1 - uv!.getY(i)], i * 2);
        }
        const idx = g.getIndex() ?? new BufferAttribute(Uint32Array.from({length: n}, (_, i) => i), 1);
        const indices = Uint32Array.from(idx.array);
        if (mesh.matrixWorld.determinant() < 0) for (let k = 0; k + 2 < indices.length; k += 3) [indices[k + 1], indices[k + 2]] = [indices[k + 2]!, indices[k + 1]!];
        parts.push({material: name, positions, normals, uvs, indices});
    });
    return {raw: {parts, materials}, files};
}

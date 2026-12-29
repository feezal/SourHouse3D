// The house as an ordinary GLB for Blender, viewers and game engines: one node per thing, real materials with their pictures,
// doors and shutters as they stand.
import {zlibSync} from 'fflate';
import type {HouseModel, Part} from '../build/types.ts';
import {MeshBuilder} from '../geom/mesh.ts';
import {rad} from '../geom/vec.ts';
import {isOwn} from '../catalog/types.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import type {Raster} from '../materials/types.ts';
import {COLLECTION} from '../model/doc.ts';
import type {EntityBase, Finish, HomeDoc, Id, Item, Opening} from '../model/types.ts';
import {itemName, nameOf, openingName} from './entities.ts';
import {writeGlb, type GlbImage, type GlbMaterial, type GlbNode, type GlbPrimitive, type GlbStats} from './glb.ts';
import {append} from './meshes.ts';
import {ownKey, type OwnSource} from './own-export.ts';

export type Encode = (r: Raster) => Promise<GlbImage>;
const PX = 200;

/** `own`: with the pictures of the person's own; without it their frames are empty. */
export async function modelGlb(doc: HomeDoc, model: HouseModel, encode: Encode = pngImage, own?: OwnSource): Promise<{glb: Uint8Array<ArrayBuffer>; stats: GlbStats}> {
    const materials: GlbMaterial[] = [], images: GlbImage[] = [], known = new Map<string, number>(), painted = new Map<string, {image: number; metres: [number, number]} | null>();
    const paint = async (f: Finish): Promise<{image: number; metres: [number, number]} | null> => {
        const key = JSON.stringify([f.material, f.color, f.params]);
        if (!painted.has(key)) {
            const r = materialDef(f.material).paint?.(f, PX);
            painted.set(key, r ? {image: images.push(await encode(r)) - 1, metres: r.metres} : null);
        }
        return painted.get(key)!;
    };
    const hung = new Map<string, number | null>();
    const ownImage = async (p: Part): Promise<number | null> => {
        if (!own || !isOwn(p.picture)) return null;
        const key = ownKey(p.picture);
        if (!hung.has(key)) {
            const i = await own.image(p.picture);
            hung.set(key, i ? images.push(i) - 1 : null);
        }
        return hung.get(key)!;
    };
    const material = async (p: Part): Promise<number> => {
        const mine = await ownImage(p), look = finishLook(p.finish), glass = p.role === 'glass', key = JSON.stringify([p.finish.material, p.finish.color, p.finish.params, glass, p.doubleSided, mine]);
        const have = known.get(key);
        if (have !== undefined) return have;
        const picture = glass ? null : mine !== null ? {image: mine} : await paint(p.finish);
        const m: GlbMaterial = {
            name: mine === null ? materialDef(p.finish.material).name.en : 'Picture', color: picture ? '#ffffff' : look.color, roughness: look.roughness, metalness: look.metalness,
            opacity: glass && look.opacity === 1 ? 0.25 : look.opacity, ...(p.doubleSided ? {doubleSided: true} : {}), ...(picture ? {image: picture.image} : {}),
        };
        known.set(key, materials.push(m) - 1);
        return materials.length - 1;
    };

    const levels: GlbNode[] = [];
    for (const level of doc.levels) {
        const things = new Map<string, Part[]>();
        for (const p of model.parts) if (p.levelId === level.id) things.set(`${p.ref.kind}:${p.ref.id}`, [...(things.get(`${p.ref.kind}:${p.ref.id}`) ?? []), p]);
        const children: GlbNode[] = [];
        for (const parts of things.values()) {
            const {kind, id} = parts[0]!.ref, e = (doc[COLLECTION[kind]] as unknown as Record<Id, EntityBase>)[id];
            const by = new Map<number, {b: MeshBuilder; uv: number[]}>();
            for (const p of parts) {
                const m = await material(p), at = by.get(m) ?? {b: new MeshBuilder(), uv: []}, metres = (await paint(p.finish))?.metres ?? [1, 1];
                by.set(m, at);
                append(at.b, p);
                // metres → repeats, turned like in the 3D view; glTF counts v from the picture's top
                const c = Math.cos(rad(p.finish.rotation ?? 0)), s = Math.sin(rad(p.finish.rotation ?? 0)), {uvs} = p.mesh;
                if (await ownImage(p) !== null) {
                    for (let i = 0; i < uvs.length; i += 2) at.uv.push(uvs[i]!, 1 - uvs[i + 1]!);
                    continue;
                }
                for (let i = 0; i < uvs.length; i += 2) at.uv.push((c * uvs[i]! + s * uvs[i + 1]!) / metres[0], 1 - (c * uvs[i + 1]! - s * uvs[i]!) / metres[1]);
            }
            const name = !e ? kind : kind === 'item' ? itemName(e as Item) : kind === 'opening' ? openingName(e as Opening) : nameOf(kind, e);
            children.push({
                name, extras: {kind, id, ...(e?.props ? {properties: e.props} : {})},
                primitives: [...by].map(([m, x]): GlbPrimitive => ({mesh: x.b.build(), material: m, ...(materials[m]!.image === undefined ? {} : {uvs: Float32Array.from(x.uv)})})),
            });
        }
        levels.push({name: level.name, extras: {kind: 'level', id: level.id, elevation: level.elevation}, children});
    }
    return writeGlb({name: doc.name || 'house', children: levels}, materials, {images});
}

/** A PNG without a browser: RGB, one filter per row. */
export async function pngImage(r: Raster): Promise<GlbImage> {
    return {bytes: png(r), mime: 'image/png'};
}
export function png({width: w, height: h, color}: Pick<Raster, 'width' | 'height' | 'color'>): Uint8Array<ArrayBuffer> {
    const raw = new Uint8Array(h * (w * 3 + 1));
    for (let y = 0, o = 0; y < h; y++) {
        // "sub": each pixel as the difference from its left neighbour
        raw[o++] = 1;
        for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) raw[o++] = color[(y * w + x) * 4 + k]! - (x ? color[(y * w + x - 1) * 4 + k]! : 0);
    }
    const head = new Uint8Array(13), dv = new DataView(head.buffer);
    dv.setUint32(0, w);
    dv.setUint32(4, h);
    head.set([8, 2, 0, 0, 0], 8);
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlibSync(raw, {level: 6})), chunk('IEND', new Uint8Array())];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    let c = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) {
        c ^= out[i]!;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    dv.setUint32(8 + data.length, ~c >>> 0);
    return out;
}

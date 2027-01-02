// The house as an ordinary GLB for Blender, viewers and game engines: one node per thing, real materials with their pictures,
// doors and shutters as they stand.
import {GROUND_ID, groundPart} from '../build/terrain.ts';
import type {HouseModel, Part} from '../build/types.ts';
import {MeshBuilder} from '../geom/mesh.ts';
import {rad} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {isOwn} from '../catalog/types.ts';
import {finishLook, materialDef} from '../materials/index.ts';
import type {Raster} from '../materials/types.ts';
import {COLLECTION} from '../model/doc.ts';
import type {EntityBase, EntityKind, Finish, HomeDoc, Id, Item, Line, Opening} from '../model/types.ts';
import {itemName, lineName, nameOf, openingName} from './entities.ts';
import {writeGlb, type GlbImage, type GlbMaterial, type GlbNode, type GlbPrimitive, type GlbStats} from './glb.ts';
import {append} from './meshes.ts';
import {ownKey, type OwnSource} from './own-export.ts';
import {png} from './png.ts';

export {png};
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
        const mine = await ownImage(p), look = finishLook(p.finish), glass = p.role === 'glass', key = JSON.stringify([p.finish.material, p.finish.color, p.finish.params, glass, p.doubleSided, mine, p.screen]);
        const have = known.get(key);
        if (have !== undefined) return have;
        const picture = glass ? null : mine !== null ? {image: mine} : await paint(p.finish);
        const m: GlbMaterial = {
            name: mine === null ? materialDef(p.finish.material).name.en : 'Picture', color: picture ? (p.screen ? '#000000' : '#ffffff') : look.color, roughness: look.roughness, metalness: look.metalness,
            opacity: glass && look.opacity === 1 ? 0.25 : look.opacity, ...(p.doubleSided ? {doubleSided: true} : {}), ...(picture ? {image: picture.image} : {}), ...(p.screen && mine !== null ? {shines: true} : {}),
        };
        known.set(key, materials.push(m) - 1);
        return materials.length - 1;
    };

    const levels: GlbNode[] = [], soil = groundPart(doc), all = soil ? [...model.parts, soil.part] : model.parts;
    for (const level of doc.levels) {
        const things = new Map<string, Part[]>();
        for (const p of all) if (p.levelId === level.id) things.set(`${p.ref.kind}:${p.ref.id}`, [...(things.get(`${p.ref.kind}:${p.ref.id}`) ?? []), p]);
        const children: GlbNode[] = [];
        for (const parts of things.values()) {
            const {id} = parts[0]!.ref, kind = parts[0]!.ref.kind as EntityKind, e = (doc[COLLECTION[kind]] as unknown as Record<Id, EntityBase>)[id];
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
            const name = id === GROUND_ID ? t('io.ground') : !e ? kind : kind === 'item' ? itemName(e as Item) : kind === 'opening' ? openingName(e as Opening) : kind === 'line' ? lineName(e as Line) : nameOf(kind, e);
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

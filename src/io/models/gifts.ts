// A package out of what a house has: pieces of other packages as they are, imported models as GLB. Loaded with the dialog.
import {itemType} from '../../catalog/index.ts';
import {isOwn, type ItemType, type Picture} from '../../catalog/types.ts';
import {finishLook} from '../../materials/index.ts';
import type {Asset} from '../../model/types.ts';
import {openPackage, writePackage} from '../../packages/file.ts';
import {ASSET, FORMAT, type ModelDef, type PackageDef, type Surface} from '../../packages/format.ts';
import {getAsset} from '../assets.ts';
import {jpegImage} from '../browser-image.ts';
import {writeGlb, type GlbImage, type GlbMaterial, type GlbPrimitive} from '../glb.ts';
import {typeId} from '../sh3d-import/item-type.ts';

const mm = (m: number): number => Math.max(1, Math.round(m * 10_000) / 10);
/** as an id: small letters, digits and - */
export const slug = (s: string): string => s.toLowerCase().replaceAll('ß', 'ss').replaceAll('ä', 'ae').replaceAll('ö', 'oe').replaceAll('ü', 'ue').normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');

async function asGlb(type: ItemType): Promise<{glb: Uint8Array<ArrayBuffer>; surfaces: Surface[]}> {
    const images: GlbImage[] = [], materials: GlbMaterial[] = [], bySlot = new Map<string, number>(), primitives: GlbPrimitive[] = [], surfaces: Surface[] = [];
    for (const p of type.build(type.size, {})) {
        const slot = type.slots.find(s => s.id === p.slot), finish = slot?.finish ?? p.finish ?? {material: 'paint'}, own = p.picture && !isOwn(p.picture.image) ? p.picture.image as Picture : null;
        let m = bySlot.get(p.slot);
        if (m === undefined) {
            const look = finishLook(finish), image = own ? images.push(await jpegImage({width: own.width, height: own.height, color: own.data, metres: [1, 1]} as Parameters<typeof jpegImage>[0])) - 1 : undefined;
            m = materials.push({
                name: p.slot, color: own ? '#ffffff' : look.color, roughness: look.roughness, metalness: look.metalness, opacity: p.glass ? Math.min(look.opacity, 0.6) : 1,
                ...(p.doubleSided ? {doubleSided: true} : {}), ...(p.glow ? {emissive: '#ffffff'} : {}), ...(image === undefined ? {} : {image}),
            }) - 1;
            bySlot.set(p.slot, m);
            if (slot && slot.label.de !== p.slot) surfaces.push({id: p.slot, name: slot.label.de === slot.label.en ? slot.label.de : slot.label});
        }
        const mesh = p.picture && own ? p.picture.mesh : p.mesh;
        primitives.push({mesh: p.mesh, material: m, ...(own ? {uvs: Float32Array.from(mesh.uvs, (v, i) => (i % 2 ? 1 - v : v))} : {})});
    }
    return {glb: writeGlb({name: type.name.en, children: [{name: type.name.en, primitives}]}, materials, {images}).glb, surfaces};
}

export interface About { name: string; author: string; license: string; version: string }
/** Can it be given to somebody? Roofs and stairs of an imported house are no pieces. */
export const canGive = (a: Asset): boolean => {
    const x = itemType(typeId(a.id));
    return a.kind === 'model' && Boolean(x && !x.pending && !x.roof && !x.hole && x.build(x.size, {}).length);
};
export async function packAssets(list: readonly Asset[], about: About): Promise<{pack: PackageDef; bytes: Uint8Array<ArrayBuffer>}> {
    const models: ModelDef[] = [], files = new Map<string, Uint8Array>(), ids = new Set<string>();
    for (const a of list) {
        let model: ModelDef, glb: Uint8Array | undefined;
        const bytes = a.format === ASSET ? await getAsset(a.id) : undefined, was = bytes && openPackage(bytes), first = was?.pack?.models[0];
        if (first) {
            model = first;
            glb = first.glb ? was.files.get(first.glb) : undefined;
        } else {
            const x = itemType(typeId(a.id))!, made = await asGlb(x), {w, d, h} = x.size;
            glb = made.glb;
            model = {
                id: slug(a.name) || 'model', name: a.name.slice(0, 80), category: x.category, size: {width: mm(w), depth: mm(d), height: mm(h)}, resize: ['width', 'depth', 'height'],
                ...(x.mount === 'floor' ? {} : {place: x.mount}), ...(x.elevation ? {elevation: Math.round(x.elevation * 1000)} : {}), ...(made.surfaces.length ? {surfaces: made.surfaces.slice(0, 16)} : {}), glb: '',
            };
        }
        let {id} = model;
        for (let k = 2; ids.has(id); k++) id = `${model.id}-${k}`;
        ids.add(id);
        if (glb) files.set(`${id}.glb`, glb);
        models.push({...model, id, ...(glb ? {glb: `${id}.glb`} : {})});
    }
    const pack: PackageDef = {format: FORMAT, id: slug(about.name) || models[0]!.id, version: about.version, name: about.name, author: about.author, license: about.license, models};
    return {pack, bytes: writePackage(pack, files)};
}

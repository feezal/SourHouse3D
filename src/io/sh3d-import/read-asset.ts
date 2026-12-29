// The bytes of an asset, or a model file the user gives us → ModelData. Runs in the worker; GLB needs three.js's loader.
import {strFromU8, unzipSync} from 'fflate';
import type {Asset} from '../../model/types.ts';
import {r4} from '../../geom/vec.ts';
import {contentId} from '../content-id.ts';
import {openPackage} from '../../packages/file.ts';
import {ASSET, type PackageDef} from '../../packages/format.ts';
import {GlbError} from '../../packages/glb.ts';
import {packLone} from '../../packages/lone.ts';
import {readModel} from '../../packages/read-model.ts';
import {pieceOf} from '../../packages/type.ts';
import {ImportError} from './fault.ts';
import {categoryOf, isRoofName, packModel, type NewAsset} from './import.ts';
import {buildModel, readObj, type DecodePicture, type ModelData, type ModelMeta, type Raw} from './model.ts';

/** `pack`: a piece of a model package, and nothing but it; `data` is null when that is a recipe */
export interface Loaded { data: ModelData | null; meta: ModelMeta; pack?: PackageDef }

export async function readAsset(id: string, format: string, bytes: Uint8Array, decode?: DecodePicture): Promise<Loaded> {
    if (format === 'glb') {
        const {raw, files} = await (await import('./glb.ts')).readGlb(bytes);
        const data = await buildModel(raw, {}, files, decode, id);
        if (!data) throw new ImportError('model');
        return {data, meta: {}};
    }
    if (format === ASSET) {
        // the house may come from anywhere: the piece is looked at like a package
        const {pack, files} = openPackage(bytes), m = pack?.models[0];
        if (!m) throw new ImportError('model');
        const glb = m.glb ? files.get(m.glb) : undefined;
        return {pack: pack!, meta: {}, data: glb ? (await readModel({asset: {id} as Asset, model: m}, glb, decode)).data : null};
    }
    let zip: Record<string, Uint8Array>;
    try {
        zip = unzipSync(bytes);
    } catch (e) {
        throw new ImportError('zip', String(e));
    }
    const {'sourhouse.json': about, ...rest} = zip;
    const {obj, format: _format, ...meta} = JSON.parse(about ? strFromU8(about) : '{}') as ModelMeta & {obj?: string; format?: number};
    const files = new Map(Object.entries(rest));
    const raw = readObj(obj ?? '', files), data = raw && (await buildModel(raw, meta, files, decode, id));
    if (!data) throw new ImportError('model');
    return {data, meta};
}

const plain = (name: string): string => name.replace(/^.*[\\/]/, '');
const title = (file: string): string => plain(file).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Modell';

/** Files say nothing about their unit. A piece of furniture is between a few centimetres and some metres. */
export function unitOf(size: readonly number[], glb: boolean): number {
    const max = Math.max(...size);
    if (glb) return 1;
    return max > 1000 ? 0.001 : max > 12 ? 0.01 : 1;
}

async function lone(bytes: Uint8Array, label: string, decode?: DecodePicture): Promise<{pack?: NewAsset; right?: ImportError}> {
    try {
        const {pack, files} = packLone(bytes, label, categoryOf(label)), {bytes: own, asset, model} = pieceOf(pack, pack.models[0]!, files);
        return {pack: {asset, bytes: own, model: (await readModel({asset, model}, bytes, decode)).data, meta: {}, pack}};
    } catch (e) {
        if (!(e instanceof GlbError)) throw e;
        const right = new ImportError(`glb.${e.why}`, e.message);
        if (['outside', 'empty', 'large', 'small'].includes(e.why)) throw right;
        return {right};
    }
}

/** An OBJ (alone or in a ZIP with its materials and pictures) or a GLB that the user gives us. */
export async function importModel(name: string, bytes: Uint8Array, decode?: DecodePicture): Promise<NewAsset> {
    const glb = strFromU8(bytes.subarray(0, 4), true) === 'glTF';
    const label = title(name), meta: ModelMeta = {category: categoryOf(label), mount: 'floor', ...(isRoofName(label) ? {roof: true} : {})};
    let raw: Raw | null, files = new Map<string, Uint8Array>(), obj = '';
    if (glb) {
        const {pack, right} = await lone(bytes, label, decode);
        if (pack) return pack;
        // more than a package may have, or packed in a way only the large loader knows: it is taken as it is
        try {
            ({raw, files} = await (await import('./glb.ts')).readGlb(bytes));
        } catch {
            throw right;
        }
    } else {
        if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
            try {
                for (const [k, v] of Object.entries(unzipSync(bytes, {filter: f => /\.(obj|mtl|jpe?g|png)$/i.test(f.name) && !f.name.includes('__MACOSX')}))) files.set(plain(k), v);
            } catch (e) {
                throw new ImportError('zip', String(e));
            }
            obj = [...files.keys()].find(k => /\.obj$/i.test(k)) ?? '';
        } else {
            obj = plain(name);
            files.set(obj, bytes);
        }
        raw = readObj(obj, files);
    }
    if (!raw) throw new ImportError('model');
    const packed = glb ? bytes : packModel(obj, files, meta), id = contentId(packed);
    const data = await buildModel(raw, meta, files, decode, id);
    if (!data) throw new ImportError('model');
    const unit = unitOf(data.size, glb);
    const asset: Asset = {
        id, name: label, kind: 'model', format: glb ? 'glb' : 'obj-zip',
        size: [data.size[0], data.size[2], data.size[1]].map(v => Math.max(0.001, r4(v * unit))) as [number, number, number],
    };
    return {asset, bytes: packed, model: data, meta: glb ? {} : meta};
}

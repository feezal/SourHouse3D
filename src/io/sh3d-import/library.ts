// Furniture libraries (.sh3f): a ZIP with a properties file that lists the pieces, and their models.
import {strFromU8} from 'fflate';
import {r4} from '../../geom/vec.ts';
import {contentId} from '../content-id.ts';
import {pathPolygons} from './path.ts';
import {ImportError} from './fault.ts';
import {Archive} from './home-xml.ts';
import {categoryOf, isRoofName, modelFiles, packModel, type NewAsset} from './import.ts';
import {buildModel, readObj, type DecodePicture, type ModelMeta} from './model.ts';

/** Java properties: ISO-8859-1 with \uXXXX, a backslash at the end of a line goes on in the next. */
export function parseProperties(text: string): Map<string, string> {
    const out = new Map<string, string>();
    const plain = (s: string) => s.replace(/\\u([0-9a-f]{4})|\\(.)/gi, (_, u: string | undefined, c: string) =>
        (u ? String.fromCharCode(parseInt(u, 16)) : ({n: '\n', t: '\t', r: '\r', f: '\f'} as Record<string, string>)[c] ?? c));
    for (const line of text.replace(/\\\r?\n[ \t]*/g, '').split(/\r?\n/)) {
        const l = line.trimStart();
        if (!l || l[0] === '#' || l[0] === '!') continue;
        const m = /^((?:\\.|[^\\=:\s])+)\s*[=:]?\s*(.*)$/.exec(l);
        if (m) out.set(plain(m[1]!), plain(m[2]!));
    }
    return out;
}

export async function importLibrary(bytes: Uint8Array, language: string, decode?: DecodePicture, onProgress: (done: number, total: number) => void = () => {}): Promise<{assets: NewAsset[]; missing: number}> {
    const archive = new Archive(bytes);
    const read = (n: string) => {
        const b = archive.read(n);
        return b ? parseProperties(strFromU8(b, true)) : new Map<string, string>();
    };
    const main = read('PluginFurnitureCatalog.properties'), local = read(`PluginFurnitureCatalog_${language}.properties`);
    if (main.size === 0) throw new ImportError('empty');
    const numbers = [...main.keys()].flatMap(k => /^model#(\d+)$/.exec(k)?.[1] ?? []);
    const assets = new Map<string, NewAsset>();
    let missing = 0;
    for (const [i, n] of numbers.entries()) {
        const s = (key: string) => local.get(`${key}#${n}`) ?? main.get(`${key}#${n}`), num = (key: string) => Number(s(key) ?? NaN);
        const list = (key: string) => (s(key) ?? '').split(/\s+/).filter(Boolean).map(Number);
        onProgress(i, numbers.length);
        const src = modelFiles(archive, s('model')!.replace(/^\//, '')), raw = src && readObj(src.obj, src.files);
        const w = num('width') / 100, d = num('depth') / 100, h = num('height') / 100;
        if (!src || !raw || !(w > 0 && d > 0 && h > 0)) {
            missing++;
            continue;
        }
        const name = s('name') || src.obj.replace(/\.obj$/i, ''), rotation = list('modelRotation'), elevation = num('elevation') / 100;
        const [x, y, z] = [list('lightSourceX'), list('lightSourceY'), list('lightSourceZ')], colors = (s('lightSourceColor') ?? '').split(/\s+/);
        const words = `${name} ${main.get(`name#${n}`) ?? ''} ${main.get(`category#${n}`) ?? ''}`;
        const meta: ModelMeta = {
            category: x.length ? 'lighting' : categoryOf(words), mount: x.length && elevation > 1.7 ? 'ceiling' : 'floor',
            ...(rotation.length === 9 && rotation.every(Number.isFinite) ? {rotation} : {}), ...(elevation > 0 ? {elevation: r4(elevation)} : {}),
            // centimetres here, fractions in a home
            ...(x.length ? {lights: x.map((v, k) => ({x: r4(v / 100 / w), y: r4((y[k] ?? 0) / 100 / d), z: r4((z[k] ?? 0) / 100 / h), ...(/^#[0-9a-f]{6}$/i.test(colors[k] ?? '') ? {color: colors[k]!.toLowerCase()} : {})}))} : {}),
            ...(s('staircaseCutOutShape') ? {hole: pathPolygons(s('staircaseCutOutShape')!)} : {}), ...(isRoofName(name) ? {roof: true} : {}),
        };
        const packed = packModel(src.obj, src.files, meta), id = contentId(packed), data = await buildModel(raw, meta, src.files, decode, id);
        if (!data) {
            missing++;
            continue;
        }
        const creator = s('creator'), license = s('license') ?? main.get('license');
        assets.set(id, {bytes: packed, model: data, meta, asset: {id, name, kind: 'model', format: 'obj-zip', size: [r4(w), r4(d), r4(h)], ...(creator ? {creator} : {}), ...(license ? {license} : {})}});
        for (const f of archive.folder(archive.find(s('model')!.replace(/^\//, '')) ?? '')) archive.release(f);
        if (i % 8 === 7) await new Promise(go => setTimeout(go, 0));
    }
    return {assets: [...assets.values()], missing};
}

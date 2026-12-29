// Everything slow about foreign files happens here, so the house stays fluid meanwhile.
import {checkPieces} from '../../packages/check.ts';
import {openPackage, withoutFiles, writePackage} from '../../packages/file.ts';
import type {ModelDef, PackageDef} from '../../packages/format.ts';
import type {Problem} from '../../packages/read.ts';
import type {Asset} from '../../model/types.ts';
import {ImportError, type ImportFault} from './fault.ts';
import {importHome, type ImportedHome, type ImportOptions, type NewAsset} from './import.ts';
import {importLibrary} from './library.ts';
import type {ModelData} from './model.ts';
import {decodePicture} from './pictures.ts';
import {importModel, readAsset, type Loaded} from './read-asset.ts';

export type Job =
    | {id: number; what: 'home'; bytes: Uint8Array; options: Pick<ImportOptions, 'fileName' | 'names'>}
    | {id: number; what: 'library'; bytes: Uint8Array; language: string}
    | {id: number; what: 'model'; bytes: Uint8Array; name: string}
    /** a model package: `text` when it was pasted */
    | {id: number; what: 'package'; bytes: Uint8Array; language: 'de' | 'en'; text?: boolean}
    | {id: number; what: 'asset'; bytes: Uint8Array; asset: string; format: string};
export interface Results { home: ImportedHome; library: {assets: NewAsset[]; missing: number}; model: NewAsset; asset: Loaded; package: CheckedPackage }
/** `file`: the package as it is kept and passed on, without whatever else was in it */
export interface CheckedPackage { pack: PackageDef | null; problems: Problem[]; file?: Uint8Array<ArrayBuffer>; pieces: {asset: Asset; bytes: Uint8Array<ArrayBuffer>; model: ModelDef; triangles: number; data?: ModelData}[] }
export type Answer =
    | {id: number; progress: {phase: 'read' | 'walls' | 'models'; done: number; total: number}}
    | {id: number; result: Results[Job['what']]}
    | {id: number; error: string; fault?: ImportFault};

const scope = self as unknown as {onmessage: ((e: MessageEvent<Job>) => void) | null; postMessage(m: Answer, transfer?: Transferable[]): void};

/** What can be handed over without copying it. A picture may be shared by several models, so its buffer is taken once. */
function buffers(models: (ModelData | undefined)[], assets: NewAsset[] = []): Transferable[] {
    const out = new Set<Transferable>();
    for (const m of models) {
        for (const p of m?.parts ?? []) for (const a of [p.positions, p.normals, p.uvs, p.indices]) if (a) out.add(a.buffer as ArrayBuffer);
        for (const s of m?.slots ?? []) if (s.picture) out.add(s.picture.data.buffer as ArrayBuffer);
    }
    for (const a of assets) if (a.bytes.byteLength === a.bytes.buffer.byteLength) out.add(a.bytes.buffer as ArrayBuffer);
    return [...out];
}

async function run(job: Job): Promise<[Results[Job['what']], Transferable[]]> {
    let last = 0;
    const tell = (phase: 'read' | 'walls' | 'models', done: number, total: number) => {
        if (performance.now() - last < 60 && done !== 0) return;
        last = performance.now();
        scope.postMessage({id: job.id, progress: {phase, done, total}});
    };
    if (job.what === 'home') {
        const r = await importHome(job.bytes, {...job.options, decode: decodePicture, onProgress: tell});
        return [r, buffers(r.assets.map(a => a.model), r.assets)];
    }
    if (job.what === 'library') {
        const r = await importLibrary(job.bytes, job.language, decodePicture, (d, n) => tell('models', d, n));
        return [r, buffers(r.assets.map(a => a.model), r.assets)];
    }
    if (job.what === 'model') {
        const r = await importModel(job.name, job.bytes, decodePicture);
        return [r, buffers([r.model], [r])];
    }
    if (job.what === 'package') {
        const read = openPackage(job.bytes), {pack, problems, files} = job.text ? withoutFiles(read) : read;
        if (!pack) return [{pack, problems, pieces: []}, []];
        const seen = await checkPieces(pack, files, {decode: decodePicture, lang: job.language, tell: (d, n) => tell('models', d, n)}), all = [...problems, ...seen.problems];
        const pieces = seen.pieces.map(c => ({asset: c.piece.asset, model: c.piece.model, bytes: c.bytes, triangles: c.triangles, ...(c.data ? {data: c.data} : {})}));
        return [{pack: all.some(p => p.grave) ? null : pack, problems: all, file: writePackage(pack, files), pieces}, buffers(pieces.map(p => p.data))];
    }
    const r = await readAsset(job.asset, job.format, job.bytes, decodePicture);
    return [r, buffers([r.data ?? undefined])];
}

scope.onmessage = async ({data: job}) => {
    try {
        const [result, transfer] = await run(job);
        scope.postMessage({id: job.id, result}, transfer);
    } catch (e) {
        scope.postMessage({id: job.id, error: String(e instanceof Error ? e.message : e), ...(e instanceof ImportError ? {fault: e.fault} : {})});
    }
};

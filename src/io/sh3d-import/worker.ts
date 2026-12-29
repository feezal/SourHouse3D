// Everything slow about foreign files happens here, so the house stays fluid meanwhile.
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
    | {id: number; what: 'asset'; bytes: Uint8Array; asset: string; format: string};
export interface Results { home: ImportedHome; library: {assets: NewAsset[]; missing: number}; model: NewAsset; asset: Loaded }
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
    const r = await readAsset(job.asset, job.format, job.bytes, decodePicture);
    return [r, buffers([r.data])];
}

scope.onmessage = async ({data: job}) => {
    try {
        const [result, transfer] = await run(job);
        scope.postMessage({id: job.id, result}, transfer);
    } catch (e) {
        scope.postMessage({id: job.id, error: String(e instanceof Error ? e.message : e), ...(e instanceof ImportError ? {fault: e.fault} : {})});
    }
};

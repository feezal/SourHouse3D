// `.sourhouse`: a ZIP with `home.json`, `assets/<id>` and a small picture. Pure, runs in Node.
import {strFromU8, strToU8, unzipSync, zipSync, type Zippable} from 'fflate';
import type {HomeDoc, Id} from '../model/types.ts';
import {HomeError, readHome} from './validate.ts';

export const EXTENSION = '.sourhouse';
export const MIME = 'application/x-sourhouse';
/** unpacked; more is an accident or an attack */
export const LIMIT = 1024 * 1024 * 1024;

export class ZipError extends Error {
    readonly fault: 'zip' | 'size';
    constructor(fault: 'zip' | 'size', message: string) {
        super(message);
        this.fault = fault;
    }
}

export function unzip(bytes: Uint8Array, want: (name: string) => boolean = () => true): Record<string, Uint8Array> {
    let sum = 0;
    try {
        return unzipSync(bytes, {
            filter: f => {
                if (!want(f.name)) return false;
                sum += f.originalSize;
                if (sum > LIMIT) throw new ZipError('size', 'too big');
                return true;
            },
        });
    } catch (e) {
        if (e instanceof ZipError) throw e;
        throw new ZipError('zip', e instanceof Error ? e.message : String(e));
    }
}

export interface ProjectFile {
    doc: HomeDoc;
    problems: string[];
    assets: Map<Id, Uint8Array>;
}

/**
 * Only the assets the document names go in; `bytes` may miss some (then the file says so by their absence).
 * `when`: the date of the files in it, for a file that has to come out the same every time.
 */
export function packProject(doc: HomeDoc, bytes: ReadonlyMap<Id, Uint8Array>, picture?: Uint8Array, when?: Date): Uint8Array<ArrayBuffer> {
    const files: Zippable = {'home.json': [strToU8(JSON.stringify(doc, null, 1)), {level: 6}]};
    for (const id of Object.keys(doc.assets)) {
        const b = bytes.get(id);
        // models come zipped or as GLB, pictures are compressed
        if (b) files[`assets/${id}`] = [b, {level: 0}];
    }
    if (picture) files['thumbnail.png'] = [picture, {level: 0}];
    return zipSync(files, when ? {mtime: when} : {});
}

export function unpackProject(bytes: Uint8Array): ProjectFile {
    const files = unzip(bytes, n => n === 'home.json' || /^assets\/[^/]+$/.test(n));
    const home = files['home.json'];
    if (!home) throw new HomeError('home', 'no home.json');
    const {doc, problems} = parseHome(strFromU8(home));
    const assets = new Map<Id, Uint8Array>();
    for (const id of Object.keys(doc.assets)) {
        const b = files[`assets/${id}`];
        if (b) assets.set(id, b);
        else problems.push(`assets.${id}: no bytes`);
    }
    return {doc, problems, assets};
}

export function parseHome(json: string): {doc: HomeDoc; problems: string[]} {
    let data: unknown;
    try {
        data = JSON.parse(json);
    } catch {
        throw new HomeError('home', 'not JSON');
    }
    return readHome(data);
}

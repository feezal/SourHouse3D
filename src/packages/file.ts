// Package files: a ZIP with models.json and the GLB files beside it, or only the text of models.json. Which of the two is seen from the first
// bytes, not from the name. Pure, runs in Node and in a worker.
import {strFromU8, strToU8, unzipSync, zipSync, type Zippable} from 'fflate';
import {FORMAT, LIMITS, MANIFEST, both, type ModelDef, type PackageDef} from './format.ts';
import {findJson, readPackage, type Problem} from './read.ts';

export interface OpenPackage {
    pack: PackageDef | null;
    problems: Problem[];
    /** the GLB files the package names */
    files: Map<string, Uint8Array>;
}
const grave = (path: string, wrong: string, right: string): OpenPackage => ({pack: null, problems: [{path, wrong, right, grave: true}], files: new Map()});
const MB = 2 ** 20;
/** the same files give the same bytes, whenever they are packed */
const MTIME = new Date('1980-01-01T00:00:00');

export function openPackage(bytes: Uint8Array): OpenPackage {
    if (bytes.length > LIMITS.file) return grave('', `the file has ${Math.round(bytes.length / MB)} MB`, `at most ${LIMITS.file / MB} MB`);
    const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b;
    if (!zipped) return fromText(strFromU8(bytes));
    const names = new Map<string, number>();
    let count = 0;
    /** `most`: bytes unpacked. fflate gives no entry more room than the file says it needs, and that is asked here first. */
    const take = (want: (name: string) => boolean, most: number): Record<string, Uint8Array> => {
        let sum = 0;
        return unzipSync(bytes, {filter: f => {
            if (++count > LIMITS.entries * 2) throw new Error(`more than ${LIMITS.entries} files`);
            names.set(f.name, f.originalSize);
            if (!want(f.name)) return false;
            if ((sum += f.originalSize) > most) throw new Error(`${f.name.slice(0, 60)} is too large`);
            return true;
        }});
    };
    try {
        const text = take(n => n === MANIFEST, LIMITS.text)[MANIFEST];
        if (!text) {
            const deeper = [...names.keys()].find(n => n.endsWith(`/${MANIFEST}`));
            return grave(MANIFEST, 'the ZIP has no models.json', deeper ? `it lies in a folder (${deeper.slice(0, 80)}); pack the files, not the folder` : 'the description goes in as "models.json", at the top');
        }
        const read = fromText(strFromU8(text));
        if (!read.pack) return read;
        const wanted = new Map(read.pack.models.flatMap((m, i) => (m.glb ? [[m.glb, `models[${i}].glb`]] : [])));
        count = 0;
        // only what the text names is unpacked: what else is in there is nobody's business
        const files = new Map(Object.entries(take(n => wanted.has(n), LIMITS.unpacked)));
        for (const [n, path] of wanted) if (!files.has(n)) read.problems.push({path, wrong: `"${n}" is not in the ZIP`, right: `there are ${[...names.keys()].filter(x => /\.glb$/i.test(x)).slice(0, 10).join(', ') || 'no GLB files in it'}`, grave: true});
        for (const n of names.keys()) if (n !== MANIFEST && !wanted.has(n) && !n.endsWith('/')) read.problems.push({path: n.slice(0, 80), wrong: 'no model uses this file, it is ignored', right: 'leave it out', grave: false});
        return read.problems.some(p => p.grave) ? {...read, pack: null} : {...read, files};
    } catch (e) {
        return grave('', `the ZIP cannot be read: ${e instanceof Error ? e.message : String(e)}`, 'an ordinary ZIP with models.json and the GLB files in it');
    }
}
function fromText(text: string): OpenPackage {
    if (text.length > LIMITS.text) return grave('', `the text has ${Math.round(text.length / MB)} MB`, `at most ${LIMITS.text / MB} MB`);
    let data: unknown;
    try {
        data = JSON.parse(findJson(text));
    } catch (e) {
        return grave('', `it is no JSON: ${e instanceof Error ? e.message.slice(0, 160) : ''}`, `one JSON object that starts with {"format": "${FORMAT}"; without comments and without commas before a closing bracket`);
    }
    const {pack, problems} = readPackage(data), out: OpenPackage = {pack, problems, files: new Map()};
    return out;
}
/** A text cannot bring files along. */
export function withoutFiles(o: OpenPackage): OpenPackage {
    const missing = (o.pack?.models ?? []).flatMap((m, i): Problem[] => (m.glb && !o.files.has(m.glb) ? [{path: `models[${i}].glb`, wrong: `"${m.glb}" is not here: a text has no files with it`, right: 'a ZIP with models.json and the GLB file in it', grave: true}] : []));
    return missing.length ? {...o, pack: null, problems: [...o.problems, ...missing]} : o;
}

export function writePackage(pack: PackageDef, files: ReadonlyMap<string, Uint8Array> = new Map()): Uint8Array<ArrayBuffer> {
    const text = strToU8(`${JSON.stringify(pack, null, files.size ? 1 : 2)}\n`) as Uint8Array<ArrayBuffer>;
    if (!files.size) return text;
    const zip: Zippable = {[MANIFEST]: [text, {level: 6, mtime: MTIME}]};
    for (const [n, b] of files) zip[n] = [b, {level: 6, mtime: MTIME}];
    return zipSync(zip);
}
/**
 * One piece as a house keeps it: a package with only that in it. Without the version of the package, so that a piece that is the same in the next
 * version is the same for the house too.
 */
export function writePiece(pack: PackageDef, m: ModelDef, glb?: Uint8Array): Uint8Array<ArrayBuffer> {
    const own: PackageDef = {format: FORMAT, id: pack.id, author: pack.author, license: pack.license, ...(pack.source ? {source: pack.source} : {}), models: [m.glb ? {...m, glb: 'model.glb'} : m]};
    return glb ? writePackage(own, new Map([['model.glb', glb]])) : strToU8(JSON.stringify(own)) as Uint8Array<ArrayBuffer>;
}
export const versionOf = (p: PackageDef): string => p.version ?? '1.0.0';
export const packageName = (p: PackageDef): {de: string; en: string} => both(p.name ?? (p.models.length === 1 ? p.models[0]!.name : p.id));
/** < 0: a is older */
export function compareVersions(a: string, b: string): number {
    const [x, y] = [a, b].map(v => v.split('.').map(Number)) as [number[], number[]];
    return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
}

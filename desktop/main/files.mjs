// Files on disk. The page never names a path: it gets a number for each file that the person has chosen, dropped or opened with the program,
// and only behind such a number something is read or written. The numbers outlive a restart, so that "save" still knows its file.
import {randomUUID} from 'node:crypto';
import {existsSync, statSync} from 'node:fs';
import {open, readFile, realpath, rename, rm, stat, writeFile} from 'node:fs/promises';
import {basename, dirname, extname, isAbsolute, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readJson, writeJson} from './store.mjs';

export const HOUSE = '.sourhouse';
/** what is a house; only these are among the recent files */
const HOUSES = [HOUSE, '.sh3d'];
/** What a double click, "open with" and a second start may hand over. A package of models is looked at and then installed: nothing one goes on with or saves into. */
const HANDED = [...HOUSES, '.sourmodel'];
/** as src/io/project-file.ts: more is an accident or an attack */
const LARGEST = 1024 * 1024 * 1024;
const REMEMBERED = 300, RECENT = 10;

/** Linux hands over addresses: file:///home/… */
function named(a) {
    if (!/^file:/i.test(a)) return a;
    try {
        return fileURLToPath(a);
    } catch {
        return '';
    }
}
/** The files among the arguments of a start. Chromium's own switches begin with a dash. */
export function filesOf(args, cwd) {
    return args.map(named).filter(a => a && !a.startsWith('-') && HANDED.includes(extname(a).toLowerCase())).map(a => resolve(cwd, a)).filter(f => {
        try {
            return statSync(f).isFile();
        } catch {
            return false;
        }
    });
}

/** What a dialog gives back has the right ending; `added`: nobody has been asked whether such a file may be replaced. */
export function withEnding(path, ending = HOUSE) {
    return extname(path).toLowerCase() === ending ? {path, added: false} : {path: path + ending, added: true};
}

export class Files {
    #file;
    /** number → path, the one used last at the end */
    #known = new Map();
    #recent = [];
    /** told when the list of recent files has changed */
    changed = () => {};

    constructor(folder) {
        this.#file = join(folder, 'files.json');
        const {known, recent} = readJson(this.#file);
        if (known && typeof known === 'object') for (const [id, path] of Object.entries(known)) if (typeof path === 'string' && isAbsolute(path)) this.#known.set(id, path);
        if (Array.isArray(recent)) this.#recent = recent.filter(p => typeof p === 'string' && isAbsolute(p)).slice(0, RECENT);
    }
    #keep() {
        try {
            writeJson(this.#file, {known: Object.fromEntries(this.#known), recent: this.#recent});
        } catch (e) {
            // it is a comfort: without it "save" asks for a place once more
            console.error('the list of files could not be kept:', e.code ?? e.name);
        }
    }
    /** The person has pointed at this file. The same file has the same number. */
    grant(path) {
        const id = [...this.#known].find(([, p]) => p === path)?.[0] ?? randomUUID();
        this.#known.delete(id);
        this.#known.set(id, path);
        for (const old of [...this.#known.keys()].slice(0, -REMEMBERED)) this.#known.delete(old);
        this.#keep();
        return {id, name: basename(path)};
    }
    path(id) {
        const path = typeof id === 'string' ? this.#known.get(id) : undefined;
        if (!path) throw new Error('nobody has chosen this file');
        return path;
    }
    get recent() {
        return this.#recent.filter(p => existsSync(p));
    }
    /** Something was opened or saved; a house stands among the recent ones from now on. */
    used(path) {
        if (!HOUSES.includes(extname(path).toLowerCase())) return;
        this.#recent = [path, ...this.#recent.filter(p => p !== path)].slice(0, RECENT);
        this.#keep();
        this.changed();
    }
    forgetRecent() {
        this.#recent = [];
        this.#keep();
        this.changed();
    }
    async read(id) {
        const path = this.path(id), s = await stat(path);
        if (!s.isFile()) throw new Error('that is no file');
        if (s.size > LARGEST) throw new Error('too big');
        const bytes = await readFile(path);
        return {name: basename(path), bytes, modified: Math.floor(s.mtimeMs)};
    }
    /** Only houses are written. Beside the file first and then over it: a full disk or a crash leaves the old one as it was. */
    async write(id, bytes) {
        const chosen = this.path(id);
        if (extname(chosen).toLowerCase() !== HOUSE) throw new Error('only houses are saved');
        if (!(bytes instanceof Uint8Array)) throw new Error('that is nothing to write');
        // behind a link the file itself is meant, not the link
        const path = await realpath(chosen).catch(() => chosen), old = await stat(path).catch(() => null);
        const beside = join(dirname(path), `.${basename(path)}.${process.pid}.new`);
        try {
            const f = await open(beside, 'wx', old ? old.mode & 0o777 : 0o666);
            try {
                await f.writeFile(bytes);
                await f.sync();
            } finally {
                await f.close();
            }
            await rename(beside, path);
        } catch (e) {
            await rm(beside, {force: true}).catch(() => undefined);
            // a folder in which nothing new may be made, though the file may be changed
            if (!old || !['EACCES', 'EPERM', 'EROFS', 'EEXIST'].includes(e.code)) throw e;
            await writeFile(path, bytes);
        }
        return {name: basename(chosen), modified: Math.floor((await stat(path)).mtimeMs)};
    }
}

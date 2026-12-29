// The browser's database: projects with their current document, dated versions, the bytes of assets.
// Everything that belongs together is written in ONE transaction, so a crash leaves either the old state or the new one.
import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import {newId} from '../model/doc.ts';
import type {Step} from '../model/store.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {size, surplusVersions} from './versions.ts';

export interface ProjectInfo {
    id: Id;
    name: string;
    created: number;
    saved: number;
    /** counts the saves; who wants to write has to know the last one (two windows) */
    rev: number;
    /** names the very save, so a repeated one is recognised */
    stamp: string;
    /** the stamps before it: what a window left in localStorage although its save had arrived is known by them */
    past?: string[];
    /** the save the optional server has: nothing is on its way when it is this one */
    server?: {rev: number; stamp: string};
}
export interface VersionInfo { projectId: Id; time: number; name: string }
export interface AssetRow { id: Id; bytes: Uint8Array<ArrayBuffer>; added: number }
/** The file on disk a project was opened from or saved to. */
export interface HandleRow { projectId: Id; handle: FileSystemFileHandle; modified: number }

interface Schema extends DBSchema {
    projects: {key: Id; value: ProjectInfo};
    /** `steps`: the last undo steps. In the same record, so they always belong to this document, and what they share with it is stored once. */
    docs: {key: Id; value: {id: Id; doc: HomeDoc; steps?: readonly Step[]}};
    versions: {key: [Id, number]; value: VersionInfo & {doc: HomeDoc}};
    assets: {key: Id; value: AssetRow};
    handles: {key: Id; value: HandleRow};
}

/** A database that does not answer (a browser that is stuck, another window that blocks it) is as good as none: nobody may wait for ever. */
export class NoAnswer extends Error {}
export const PATIENCE = 12_000;
export function patient<T>(work: Promise<T>, ms = PATIENCE): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new NoAnswer('the database does not answer')), ms)))])
        .finally(() => clearTimeout(timer));
}

let opening: Promise<IDBPDatabase<Schema>> | null = null;
/** it did not answer: until then nobody waits for it again, or the start would add up one wait after the other */
let deadUntil = 0;
export function db(): Promise<IDBPDatabase<Schema>> {
    if (Date.now() < deadUntil) return Promise.reject(new NoAnswer('the database does not answer'));
    opening ??= patient(openDB<Schema>('sourhouse', 1, {
        upgrade(d) {
            d.createObjectStore('projects', {keyPath: 'id'});
            d.createObjectStore('docs', {keyPath: 'id'});
            d.createObjectStore('versions', {keyPath: ['projectId', 'time']});
            d.createObjectStore('assets', {keyPath: 'id'});
            d.createObjectStore('handles', {keyPath: 'projectId'});
        },
        // a newer version of the app in another window wants to upgrade: let it; the next access opens again
        blocking(_now, _next, e) {
            (e.target as IDBDatabase).close();
            opening = null;
        },
        terminated() {
            opening = null;
        },
    }), 6000).catch((e: unknown) => {
        opening = null;
        if (e instanceof NoAnswer) deadUntil = Date.now() + 9000;
        throw e;
    });
    return opening;
}

export const all = (projectId: Id): IDBKeyRange => IDBKeyRange.bound([projectId, 0], [projectId, Infinity]);

/** so many undo steps outlive a reload */
export const STEPS = 30;

export interface SaveJob {
    id: Id;
    doc: HomeDoc;
    /** the save this document is based on; null = never saved */
    base: number | null;
    stamp: string;
    /** keep the state that is replaced as a version, however young the last version is */
    keep?: boolean;
    /** the way back from `doc`; without it the stored one is dropped */
    steps?: readonly Step[];
    /** `doc` was made from the stored state by this step (known only by name): the way back goes on through that state */
    step?: string;
}
export type SaveResult = {ok: true; rev: number} | {ok: false; info: ProjectInfo};

/** Writes only when nobody else has written since `base`. */
export async function saveProject({id, doc, base, stamp, keep, steps, step}: SaveJob): Promise<SaveResult> {
    const tx = (await db()).transaction(['projects', 'docs', 'versions'], 'readwrite', {durability: 'strict'});
    const projects = tx.objectStore('projects'), docs = tx.objectStore('docs'), versions = tx.objectStore('versions');
    try {
        const info = await projects.get(id), now = Date.now();
        // the same save again (the window closed while it ran, and the next one repeated it)
        if (info?.stamp === stamp) return {ok: true, rev: info.rev};
        // `info` missing although it was saved: deleted in another window while this one worked on; then it comes back
        if (info && info.rev !== base) return {ok: false, info};
        let back = steps;
        if (info) {
            const row = await docs.get(id), old = row?.doc;
            if (row && step !== undefined) back = [...(Array.isArray(row.steps) ? row.steps : []), {doc: row.doc, label: step}].slice(-STEPS);
            const times = (await versions.getAllKeys(all(id))).map(k => k[1]);
            const last = times.at(-1) ?? 0;
            // a lot went at once: the state before that is what one will want back
            const shrunk = old !== undefined && size(doc) < size(old) * 0.8;
            if (old && info.saved > last && (keep || shrunk || info.saved - last > 5 * 60_000)) {
                await versions.put({projectId: id, time: info.saved, name: info.name, doc: old});
                times.push(info.saved);
                for (const t of surplusVersions(times, now)) await versions.delete([id, t]);
            }
        }
        const rev = (info?.rev ?? base ?? 0) + 1;
        await docs.put({id, doc, ...(back?.length ? {steps: back} : {})});
        await projects.put({...(info ?? {id, created: now}), name: doc.name, saved: Math.max(now, (info?.saved ?? 0) + 1), rev, stamp,
            past: [...(info?.past ?? []), ...(info ? [info.stamp] : [])].slice(-50)});
        await tx.done;
        return {ok: true, rev};
    } catch (e) {
        try {
            tx.abort();
        } catch { /* it already is */ }
        await tx.done.catch(() => undefined);
        throw e;
    }
}

/** Everything of it is on the server. */
export const sent = (p: ProjectInfo): boolean => p.server?.stamp === p.stamp;
export async function markSent(id: Id, server: {rev: number; stamp: string}): Promise<void> {
    const tx = (await db()).transaction('projects', 'readwrite'), info = await tx.store.get(id);
    if (info) await tx.store.put({...info, server});
    await tx.done;
}
export interface FromServer { doc: HomeDoc; rev: number; stamp: string; at: number; created: number }
/**
 * The state of the server takes the place of the one here, which stays as a version. Only when nothing here is unknown to the server;
 * with `copy` what is here goes on under that id first (both have changed), in the same transaction: nothing is ever in no place.
 */
export async function takeOver(id: Id, from: FromServer, copy?: {id: Id; name?: string}): Promise<boolean> {
    const tx = (await db()).transaction(['projects', 'docs', 'versions'], 'readwrite', {durability: 'strict'});
    const projects = tx.objectStore('projects'), docs = tx.objectStore('docs'), versions = tx.objectStore('versions');
    try {
        const info = await projects.get(id), row = await docs.get(id), now = Date.now();
        if (info && !sent(info) && !copy) {
            await tx.done;
            return false;
        }
        if (copy && info && row) {
            const name = copy.name ?? info.name;
            await docs.put({...row, id: copy.id, doc: {...row.doc, name}});
            await projects.put({id: copy.id, name, created: now, saved: now, rev: 1, stamp: newId('save')});
        } else if (info && row) {
            const times = (await versions.getAllKeys(all(id))).map(k => k[1]);
            if (info.saved > (times.at(-1) ?? 0)) {
                await versions.put({projectId: id, time: info.saved, name: info.name, doc: row.doc});
                for (const t of surplusVersions([...times, info.saved], now)) await versions.delete([id, t]);
            }
        }
        await docs.put({id, doc: from.doc});
        await projects.put({
            id, name: from.doc.name, created: info?.created ?? from.created, saved: Math.max(from.at, (info?.saved ?? 0) + 1), rev: (info?.rev ?? 0) + 1, stamp: from.stamp,
            past: [...(info?.past ?? []), ...(info ? [info.stamp] : [])].slice(-50), server: {rev: from.rev, stamp: from.stamp},
        });
        await tx.done;
        return true;
    } catch (e) {
        try {
            tx.abort();
        } catch { /* it already is */ }
        await tx.done.catch(() => undefined);
        throw e;
    }
}

export async function loadProject(id: Id): Promise<{info: ProjectInfo; doc: unknown; steps?: unknown} | null> {
    const tx = (await db()).transaction(['projects', 'docs']);
    const [info, row] = await Promise.all([tx.objectStore('projects').get(id), tx.objectStore('docs').get(id)]);
    return info && row ? {info, doc: row.doc, steps: row.steps} : null;
}
export const projectInfo = async (id: Id): Promise<ProjectInfo | undefined> => (await db()).get('projects', id);

/** The last used first. */
export async function listProjects(): Promise<ProjectInfo[]> {
    return (await (await db()).getAll('projects')).toSorted((a, b) => b.saved - a.saved);
}

/** The youngest first. */
export async function listVersions(projectId: Id): Promise<VersionInfo[]> {
    const rows = await (await db()).getAll('versions', all(projectId));
    return rows.map(({time, name}) => ({projectId, time, name})).reverse();
}
export const loadVersion = async (projectId: Id, time: number): Promise<unknown> => (await (await db()).get('versions', [projectId, time]))?.doc;

export async function deleteProject(id: Id): Promise<void> {
    const tx = (await db()).transaction(['projects', 'docs', 'versions', 'handles'], 'readwrite', {durability: 'strict'});
    await Promise.all([
        tx.objectStore('projects').delete(id), tx.objectStore('docs').delete(id), tx.objectStore('versions').delete(all(id)), tx.objectStore('handles').delete(id), tx.done,
    ]);
}

/** Frees space when the disk is full: the older half of every project's versions. The projects themselves are never touched. */
export async function thinVersions(): Promise<number> {
    const tx = (await db()).transaction('versions', 'readwrite');
    const by = new Map<Id, [Id, number][]>();
    for (const k of await tx.store.getAllKeys()) by.set(k[0], [...(by.get(k[0]) ?? []), k]);
    let n = 0;
    for (const keys of by.values()) {
        for (const k of keys.slice(0, Math.ceil(keys.length / 2))) {
            await tx.store.delete(k);
            n++;
        }
    }
    await tx.done;
    return n;
}

/** Bytes nobody refers to any more: in no project, in no version, and not from today (something may be about to use them). */
export async function sweepAssets(): Promise<void> {
    const tx = (await db()).transaction(['docs', 'versions', 'assets'], 'readwrite');
    const assets = tx.objectStore('assets'), ids = new Set(await assets.getAllKeys());
    if (ids.size > 0) {
        const drop = (doc: HomeDoc) => {
            for (const id of Object.keys(doc.assets ?? {})) ids.delete(id);
        };
        for (let c = await tx.objectStore('docs').openCursor(); c && ids.size; c = await c.continue()) {
            drop(c.value.doc);
            for (const s of Array.isArray(c.value.steps) ? c.value.steps : []) if (s?.doc) drop(s.doc);
        }
        for (let c = await tx.objectStore('versions').openCursor(); c && ids.size; c = await c.continue()) drop(c.value.doc);
        for (const id of ids) {
            const row = await assets.get(id);
            if (row && Date.now() - row.added > 24 * 3600_000) await assets.delete(id);
        }
    }
    await tx.done;
}

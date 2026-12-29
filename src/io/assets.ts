// The bytes of imported models and pictures. The document only holds an `Asset` (name, size, format…) under the same id.
//
//   const asset = await putAsset(bytes, {name: 'Sofa', kind: 'model', format: 'glb'});   // stores the bytes
//   editor.store.update('…', d => void (d.assets[asset.id] = asset));                    // the project refers to them
//   const bytes = await getAsset(asset.id);
//
// The id is made from the content: the same file twice is one asset, in all projects together. Bytes no project and no version refers to
// are swept away after a day. When a project is opened, its bytes are there before the document is loaded.
import type {Asset, Id} from '../model/types.ts';
import {db} from './db.ts';

const memory = new Map<Id, Uint8Array<ArrayBuffer>>();
const listeners = new Set<(id: Id) => void>();
/** in memory only: the browser did not take them */
const homeless = new Set<Id>();

/** Two 53-bit hashes. crypto.subtle is missing on plain http, and nobody attacks their own house. */
export function contentId(bytes: Uint8Array): string {
    const hash = (seed: number): string => {
        let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
        for (const x of bytes) {
            a = Math.imul(a ^ x, 2654435761);
            b = Math.imul(b ^ x, 1597334677);
        }
        a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
        b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
        return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
    };
    return `asset-${hash(1)}${hash(2)}`;
}

/** Keeps the bytes and gives back the entry for `doc.assets`. In memory at once, in the database when the promise is done. */
export async function putAsset(bytes: Uint8Array, meta: Omit<Asset, 'id'>): Promise<Asset> {
    const id = contentId(bytes);
    await putBytes(id, bytes);
    return {...meta, id};
}
export async function putBytes(id: Id, bytes: Uint8Array): Promise<void> {
    const own = new Uint8Array(bytes);
    memory.set(id, own);
    try {
        await (await db()).put('assets', {id, bytes: own, added: Date.now()});
        homeless.delete(id);
    } catch (e) {
        // still there for this session and for a project file; the session tries again and tells the user (keepAssets)
        console.error('asset not stored', e);
        homeless.add(id);
    }
    for (const fn of Array.from(listeners)) fn(id);
}

export async function getAsset(id: Id): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const known = memory.get(id);
    if (known) return known;
    try {
        const row = await (await db()).get('assets', id);
        if (row) memory.set(id, row.bytes);
        return row?.bytes;
    } catch {
        return undefined;
    }
}
/** Tries once more to store what the browser did not take. False: some of these are still in memory only and gone with the page. */
export async function keepAssets(ids: Iterable<Id>): Promise<boolean> {
    let all = true;
    for (const id of ids) {
        if (!homeless.has(id)) continue;
        try {
            await (await db()).put('assets', {id, bytes: memory.get(id)!, added: Date.now()});
            homeless.delete(id);
        } catch {
            all = false;
        }
    }
    return all;
}
/** Without waiting: what is in memory. */
export const assetNow = (id: Id): Uint8Array<ArrayBuffer> | undefined => memory.get(id);
/** Gives back those that are not there. */
export async function loadAssets(ids: Iterable<Id>): Promise<Id[]> {
    const list = [...ids], got = await Promise.all(list.map(getAsset));
    return list.filter((_, i) => !got[i]);
}

/** Called with the id when bytes have arrived. */
export function onAssets(fn: (id: Id) => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

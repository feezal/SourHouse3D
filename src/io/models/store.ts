// The model packages that are installed on this device: kept in a database of their own, so that their pieces are in the catalogue of every house.
// Houses do not depend on it: what they show they have in themselves (catalog/installed.ts, carryModels).
import type {DBSchema} from 'idb';
import type {Editor} from '../../app/editor.ts';
import {itemType, registerItemType} from '../../catalog/index.ts';
import {setInstalled} from '../../catalog/installed.ts';
import type {Asset, Id} from '../../model/types.ts';
import {compareVersions, versionOf} from '../../packages/file.ts';
import type {PackageDef} from '../../packages/format.ts';
import {typeOf} from '../../packages/type.ts';
import {alsoFrom, putBytes} from '../assets.ts';
import {connection} from '../connection.ts';
import {contentId} from '../content-id.ts';
import {typeId} from '../sh3d-import/item-type.ts';
import type {CheckedPackage} from '../sh3d-import/worker.ts';

export interface Row {
    id: string;
    pack: PackageDef;
    /** of its models, in their order */
    assets: Asset[];
    /** the content of the file, and what the person's own server has of it as far as is known here ('' nothing) */
    file: Id;
    shared: Id;
    at: number;
}
interface Schema extends DBSchema {
    packages: {key: string; value: Row};
    pieces: {key: string; value: Uint8Array<ArrayBuffer>};
    files: {key: string; value: Uint8Array<ArrayBuffer>};
    /** removed here, and the server does not know yet: which file it had */
    gone: {key: string; value: Id};
}
const db = connection<Schema>('sourhouse-models', 1, d => {
    d.createObjectStore('packages', {keyPath: 'id'});
    for (const s of ['pieces', 'files', 'gone'] as const) d.createObjectStore(s);
});
/** bytes of this session, also those the browser did not take */
const pieces = new Map<Id, Uint8Array<ArrayBuffer>>(), files = new Map<string, Uint8Array<ArrayBuffer>>();
const rows = new Map<string, Row>(), gone = new Map<string, Id>();
const listeners = new Set<() => void>();

export const installed = (): Row[] => [...rows.values()].toSorted((a, b) => b.at - a.at);
export const installedRow = (id: string): Row | undefined => rows.get(id);
export const removals = (): ReadonlyMap<string, Id> => gone;
export function onInstalled(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

export type Step = 'new' | 'same' | 'newer' | 'older' | 'changed';
/** What a package is to the one of its id that is here. */
export function stepTo(pack: PackageDef, file: Id): Step {
    const was = rows.get(pack.id);
    if (!was) return 'new';
    if (was.file === file) return 'same';
    const by = compareVersions(versionOf(pack), versionOf(was.pack));
    return by > 0 ? 'newer' : by < 0 ? 'older' : 'changed';
}

function changed(editor: Editor): void {
    setInstalled([...rows.values()].flatMap(r => r.assets));
    for (const r of rows.values()) for (const [i, asset] of r.assets.entries()) {
        const model = r.pack.models[i];
        if (model && !itemType(typeId(asset.id))) registerItemType(typeOf({asset, pack: r.pack, model}, null));
    }
    editor.rebuild();
    for (const fn of Array.from(listeners)) fn();
}

/** Takes a package that has been checked, in the place of the one with its id. False: the browser did not keep it, it is there until the page is closed. */
export async function take(editor: Editor, c: CheckedPackage, shared: Id = ''): Promise<boolean> {
    const pack = c.pack!, bytes = c.file!, was = rows.get(pack.id);
    const row: Row = {id: pack.id, pack, assets: c.pieces.map(p => p.asset), file: contentId(bytes), shared: shared || (was?.shared ?? ''), at: Date.now()};
    for (const p of c.pieces) pieces.set(p.asset.id, p.bytes);
    files.set(pack.id, bytes);
    rows.set(pack.id, row);
    gone.delete(pack.id);
    changed(editor);
    try {
        await db.sure(async d => {
            const x = d.transaction(['packages', 'pieces', 'files', 'gone'], 'readwrite');
            const now = new Set(row.assets.map(a => a.id));
            void x.objectStore('packages').put(row);
            void x.objectStore('files').put(bytes, pack.id);
            void x.objectStore('gone').delete(pack.id);
            for (const p of c.pieces) void x.objectStore('pieces').put(p.bytes, p.asset.id);
            for (const a of was?.assets ?? []) if (!now.has(a.id)) void x.objectStore('pieces').delete(a.id);
            await x.done;
        });
        return true;
    } catch (e) {
        console.error('package not stored', e);
        return false;
    }
}
/** `tell`: the server has to hear of it too. Houses keep what they show, and the types stay until the page is closed: an undo may need them. */
export async function takeAway(editor: Editor, id: string, tell = true): Promise<void> {
    const row = rows.get(id);
    if (!row) return;
    rows.delete(id);
    files.delete(id);
    if (tell && row.shared) gone.set(id, row.shared);
    changed(editor);
    await db.sure(async d => {
        const x = d.transaction(['packages', 'pieces', 'files', 'gone'], 'readwrite');
        void x.objectStore('packages').delete(id);
        void x.objectStore('files').delete(id);
        for (const a of row.assets) void x.objectStore('pieces').delete(a.id);
        if (tell && row.shared) void x.objectStore('gone').put(row.shared, id);
        await x.done;
    }).catch((e: unknown) => console.error('package not removed', e));
}
export async function forgetRemoval(id: string): Promise<void> {
    gone.delete(id);
    await db.sure(d => d.delete('gone', id)).catch(() => undefined);
}
/** The server has this file of it now. */
export async function markShared(id: string, file: Id): Promise<void> {
    const row = rows.get(id);
    if (!row || row.shared === file) return;
    const now = {...row, shared: file};
    rows.set(id, now);
    await db.sure(d => d.put('packages', now)).catch(() => undefined);
}

const pieceBytes = async (id: Id): Promise<Uint8Array<ArrayBuffer> | undefined> => pieces.get(id) ?? db.sure(d => d.get('pieces', id)).catch(() => undefined);
export const packageFile = async (id: string): Promise<Uint8Array<ArrayBuffer> | undefined> => files.get(id) ?? db.sure(d => d.get('files', id)).catch(() => undefined);

/** Before the first house is shown. */
export async function startInstalled(editor: Editor): Promise<void> {
    alsoFrom(pieceBytes);
    // with the first use the bytes go to where the house has its others, so that it is whole when the package is gone
    const given = new Set<Id>();
    let seen: unknown = null;
    editor.store.subscribe(e => {
        const {assets} = editor.store.doc;
        if (e !== 'doc' || assets === seen) return;
        seen = assets;
        for (const r of rows.values()) for (const a of r.assets) {
            if (!assets[a.id] || given.has(a.id)) continue;
            given.add(a.id);
            void pieceBytes(a.id).then(b => (b ? putBytes(a.id, b) : void given.delete(a.id)));
        }
    });
    try {
        const [all, away, keys] = await db.sure(d => Promise.all([d.getAll('packages'), d.getAll('gone'), d.getAllKeys('gone')]), 2500);
        for (const r of all) rows.set(r.id, r);
        for (const [i, k] of keys.entries()) gone.set(k, away[i]!);
        if (all.length) changed(editor);
    } catch (e) {
        console.warn('installed models not read', e);
    }
}

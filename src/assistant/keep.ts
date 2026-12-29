// The conversations and what has not been sent yet, kept in this browser: a phone throws the page away while its camera is open.
// Every house has its own. A database apart from the houses: nothing of this gets into a file. The key is not in here.
import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import {listProjects, loadProject, patient} from '../io/db.ts';
import {newId} from '../model/doc.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import type {Photo} from './photos.ts';

export interface Draft { text: string; photos: Photo[] }
/** `head` and `said` are opaque: the chat's and the session's own business */
export interface Kept { head: unknown; said: unknown[]; photos: Photo[] }

export interface Keeper {
    /** The conversation about a house. `doc`: the document's own id, by which one of before is known, when there was only one for all houses. */
    load(house: Id, doc: Id): Promise<{kept: Kept | null; draft: Draft | null}>;
    /** Of `said` and `photos` only what is new is written: a conversation grows at its end. */
    save(house: Id, kept: Kept): Promise<void>;
    draft(draft: Draft): Promise<void>;
    clear(house: Id): Promise<void>;
    /** all of it is written */
    settled?(): Promise<unknown>;
}

/** What the browser keeps, and what of it the optional server has (see share.ts). */
export interface LocalKeeper extends Keeper {
    /** `rev`: the state of the server it came from or went into; `waits`: the server does not have it yet */
    peek(house: Id): Promise<{kept: Kept | null; rev: number; waits: boolean; stamp: string} | null>;
    /** the server has what bore this stamp */
    mark(house: Id, rev: number, stamp: string): Promise<void>;
    /** what the server has takes the place of what was here */
    take(house: Id, rev: number, kept: Kept | null): Promise<void>;
    waiting(): Promise<Id[]>;
    drop(house: Id): Promise<void>;
    /** gives the one conversation of before to its house, also when that is not open */
    adopt(): Promise<void>;
}

/** `head`: null when somebody has begun anew; that has to be told to the server too */
interface Row { own: string; at: number; head: unknown; rev?: number; stamp?: string; /** the stamp the server has */ there?: string }
interface Schema extends DBSchema {
    heads: {key: Id; value: Row};
    said: {key: [Id, number]; value: unknown};
    photos: {key: [Id, string]; value: Photo};
    draft: {key: string; value: unknown};
}
interface Before extends DBSchema {
    head: {key: string; value: unknown};
    said: {key: number; value: unknown};
    photos: {key: string; value: Photo};
}
const DAY = 86_400_000;
const of = (house: Id): IDBKeyRange => IDBKeyRange.bound([house], [house, []]);

/** The one conversation there was before every house had its own. */
async function before(doc: Id): Promise<{kept: Kept | null; draft: Draft; done(): Promise<void>; close(): void} | null> {
    const d = await patient(openDB<Before>('sourhouse-assistant', 1, {
        upgrade(x) {
            x.createObjectStore('head');
            x.createObjectStore('said');
            x.createObjectStore('photos', {keyPath: 'id'});
        },
    }), 6000);
    const row = await d.get('head', 'chat') as {head: {docId?: Id}} | undefined, text = await d.get('head', 'text') as string | undefined, held = await d.get('head', 'photos') as Photo[] | undefined;
    const mine = row?.head.docId === doc;
    if (!mine && !text && !held?.length) {
        d.close();
        return null;
    }
    return {
        kept: mine ? {head: row!.head, said: await d.getAll('said'), photos: await d.getAll('photos')} : null, draft: {text: text ?? '', photos: held ?? []},
        close: () => d.close(),
        async done() {
            const tx = d.transaction(['head', 'said', 'photos'], 'readwrite'), head = tx.objectStore('head');
            // about another house: it waits until that one is opened
            await Promise.all(mine ? [head.clear(), tx.objectStore('said').clear(), tx.objectStore('photos').clear()] : [head.delete('text'), head.delete('photos')]);
            await tx.done;
            d.close();
        },
    };
}

export function keeper(): LocalKeeper {
    let opening: Promise<IDBPDatabase<Schema>> | null = null;
    const db = () => opening ??= patient(openDB<Schema>('sourhouse-chats', 1, {
        upgrade(d) {
            for (const name of ['heads', 'said', 'photos', 'draft'] as const) d.createObjectStore(name);
        },
    }), 6000);
    // who writes: two windows with the same conversation must not mix theirs
    const own = `${Date.now()}-${Math.random()}`;
    /** the photos of the open one, as the page holds them */
    const shown = new Map<Id, Photo[]>();
    let written: {house: Id; said: unknown[]} = {house: '', said: []}, pictures: readonly Photo[] | null = null, last: Promise<unknown> = Promise.resolve(), swept = false;
    /** one after the other, and a write that fails (no room, private mode) takes nothing else with it */
    const queue = (work: () => Promise<void>): Promise<void> => {
        const next = last.then(work).catch((e: unknown) => {
            written = {house: '', said: []};
            pictures = null;
            console.warn('assistant: not kept', e);
        });
        last = next;
        return next;
    };
    const drop = async (house: Id): Promise<void> => {
        const tx = (await db()).transaction(['heads', 'said', 'photos'], 'readwrite');
        await Promise.all([tx.objectStore('heads').delete(house), tx.objectStore('said').delete(of(house)), tx.objectStore('photos').delete(of(house))]);
        await tx.done;
        if (written.house === house) written = {house: '', said: []};
    };
    /** Conversations about houses that are gone. After a while: a new house is only in the list once something is in it, and a deleted one may come back. */
    const sweep = async (): Promise<void> => {
        const known = new Set((await listProjects()).map(p => p.id)), d = await db();
        for (const house of await d.getAllKeys('heads')) if (!known.has(house) && Date.now() - (await d.get('heads', house))!.at > 30 * DAY) await drop(house);
    };
    const write = async (house: Id, {head, said, photos}: Kept, rev?: number): Promise<void> => {
        const tx = (await db()).transaction(['heads', 'said', 'photos'], 'readwrite');
        const heads = tx.objectStore('heads'), rows = tx.objectStore('said'), shelf = tx.objectStore('photos');
        const was = await heads.get(house), mine = written.house === house && was?.own === own;
        let from = 0;
        if (mine) while (from < written.said.length && from < said.length && written.said[from] === said[from]) from++;
        else await shelf.delete(of(house));
        await rows.delete(IDBKeyRange.bound([house, from], [house, []]));
        for (let i = from; i < said.length; i++) await rows.put(said[i], [house, i]);
        const there = new Set((await shelf.getAllKeys(of(house))).map(k => k[1]));
        for (const p of photos) if (!there.has(p.id)) await shelf.put(p, [house, p.id]);
        const stamp = newId('said');
        await heads.put({own, at: Date.now(), head, stamp, rev: rev ?? was?.rev ?? 0, there: rev === undefined ? was?.there ?? '' : stamp}, house);
        await tx.done;
        written = {house, said};
    };
    const read = async (house: Id): Promise<{row: Row; kept: Kept | null} | null> => {
        const tx = (await db()).transaction(['heads', 'said', 'photos']);
        const [row, said, photos] = await patient(Promise.all([tx.objectStore('heads').get(house), tx.objectStore('said').getAll(of(house)), tx.objectStore('photos').getAll(of(house))]), 6000);
        return row ? {row, kept: row.head === null ? null : {head: row.head, said, photos}} : null;
    };
    /** begun anew: only the row stays, until the server knows */
    const empty = async (house: Id, rev?: number): Promise<void> => {
        const was = await (await db()).get('heads', house);
        await drop(house);
        const stamp = newId('said');
        if (rev !== undefined || was?.rev) await (await db()).put('heads', {own, at: Date.now(), head: null, stamp, rev: rev ?? was!.rev!, there: rev === undefined ? '' : stamp}, house);
    };
    let adopted = false;
    return {
        async peek(house) {
            await last;
            const r = await read(house);
            // what this page has written is the same thing as what it holds, also for whoever compares
            return r && {kept: r.kept && written.house === house && r.row.own === own ? {...r.kept, said: written.said, photos: shown.get(house) ?? r.kept.photos} : r.kept,
                rev: r.row.rev ?? 0, waits: !r.row.stamp || r.row.stamp !== r.row.there, stamp: r.row.stamp ?? ''};
        },
        mark: (house, rev, stamp) => queue(async () => {
            const tx = (await db()).transaction('heads', 'readwrite'), row = await tx.store.get(house);
            // one from before the server had any bears no stamp yet
            const is = row?.stamp ?? newId('said');
            if (row) await tx.store.put({...row, rev, there: stamp || is, stamp: is}, house);
            await tx.done;
        }),
        take: (house, rev, kept) => queue(() => (kept ? write(house, kept, rev) : empty(house, rev))),
        async waiting() {
            await last;
            const d = await db(), out: Id[] = [];
            for (const house of await d.getAllKeys('heads')) {
                const row = (await d.get('heads', house))!;
                if (!row.stamp || row.stamp !== row.there) out.push(house);
            }
            return out;
        },
        drop: house => queue(() => drop(house)),
        adopt: () => queue(async () => {
            if (adopted) return;
            adopted = true;
            for (const p of await listProjects()) {
                const doc = ((await loadProject(p.id))?.doc as HomeDoc | undefined)?.id, old = doc ? await before(doc) : null;
                if (!old?.kept) {
                    old?.close();
                    continue;
                }
                if (!(await read(p.id))) await write(p.id, old.kept);
                if (old.draft.text || old.draft.photos.length) await (await db()).put('draft', old.draft.text, 'text').then(async () => (await db()).put('draft', old.draft.photos, 'photos'));
                return old.done();
            }
        }),
        async load(house, doc) {
            // what was just said about it may still be on its way
            await last;
            if (!swept) setTimeout(() => void queue(sweep), 20_000);
            swept = true;
            try {
                const d = await db();
                const found = await read(house), [text, held] = await patient(Promise.all([d.get('draft', 'text'), d.get('draft', 'photos')]), 6000);
                let kept = found?.kept ?? null, draft: Draft = {text: (text as string | undefined) ?? '', photos: (held as Photo[] | undefined) ?? []};
                const old = await before(doc);
                if (old) {
                    if (!draft.text && !draft.photos.length) draft = old.draft;
                    if (!kept && old.kept) await write(house, kept = old.kept);
                    await d.put('draft', draft.text, 'text');
                    await d.put('draft', draft.photos, 'photos');
                    await old.done();
                }
                return {kept, draft};
            } catch (e) {
                console.warn('assistant: nothing to go on with', e);
                return {kept: null, draft: null};
            }
        },
        save(house, {head, said, photos}) {
            const kept = {head, said: [...said], photos: [...photos]};
            shown.clear();
            shown.set(house, kept.photos);
            return queue(() => write(house, kept));
        },
        draft: ({text, photos}) => queue(async () => {
            const d = await db();
            // megabytes: not with every letter
            if (photos !== pictures) await d.put('draft', photos, 'photos');
            pictures = photos;
            await d.put('draft', text, 'text');
        }),
        clear: house => queue(() => empty(house)),
        settled: () => last,
    };
}

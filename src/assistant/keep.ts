// The conversations and what has not been sent yet, kept in this browser: a phone throws the page away while its camera is open.
// Every house has its own. A database apart from the houses: nothing of this gets into a file. The key is not in here.
import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import {listProjects, patient} from '../io/db.ts';
import type {Id} from '../model/types.ts';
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
}

interface Row { own: string; at: number; head: unknown }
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
async function before(doc: Id): Promise<{kept: Kept | null; draft: Draft; done(): Promise<void>} | null> {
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
        async done() {
            const tx = d.transaction(['head', 'said', 'photos'], 'readwrite'), head = tx.objectStore('head');
            // about another house: it waits until that one is opened
            await Promise.all(mine ? [head.clear(), tx.objectStore('said').clear(), tx.objectStore('photos').clear()] : [head.delete('text'), head.delete('photos')]);
            await tx.done;
            d.close();
        },
    };
}

export function keeper(): Keeper {
    let opening: Promise<IDBPDatabase<Schema>> | null = null;
    const db = () => opening ??= patient(openDB<Schema>('sourhouse-chats', 1, {
        upgrade(d) {
            for (const name of ['heads', 'said', 'photos', 'draft'] as const) d.createObjectStore(name);
        },
    }), 6000);
    // who writes: two windows with the same conversation must not mix theirs
    const own = `${Date.now()}-${Math.random()}`;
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
    const write = async (house: Id, {head, said, photos}: Kept): Promise<void> => {
        const tx = (await db()).transaction(['heads', 'said', 'photos'], 'readwrite');
        const heads = tx.objectStore('heads'), rows = tx.objectStore('said'), shelf = tx.objectStore('photos');
        const mine = written.house === house && (await heads.get(house))?.own === own;
        let from = 0;
        if (mine) while (from < written.said.length && from < said.length && written.said[from] === said[from]) from++;
        else await shelf.delete(of(house));
        await rows.delete(IDBKeyRange.bound([house, from], [house, []]));
        for (let i = from; i < said.length; i++) await rows.put(said[i], [house, i]);
        const there = new Set((await shelf.getAllKeys(of(house))).map(k => k[1]));
        for (const p of photos) if (!there.has(p.id)) await shelf.put(p, [house, p.id]);
        await heads.put({own, at: Date.now(), head}, house);
        await tx.done;
        written = {house, said};
    };
    return {
        async load(house, doc) {
            // what was just said about it may still be on its way
            await last;
            if (!swept) setTimeout(() => void queue(sweep), 20_000);
            swept = true;
            try {
                const d = await db();
                const [row, said, photos, text, held] = await patient(Promise.all([d.get('heads', house), d.getAll('said', of(house)), d.getAll('photos', of(house)), d.get('draft', 'text'), d.get('draft', 'photos')]), 6000);
                let kept: Kept | null = row ? {head: row.head, said, photos} : null, draft: Draft = {text: (text as string | undefined) ?? '', photos: (held as Photo[] | undefined) ?? []};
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
            return queue(() => write(house, kept));
        },
        draft: ({text, photos}) => queue(async () => {
            const d = await db();
            // megabytes: not with every letter
            if (photos !== pictures) await d.put('draft', photos, 'photos');
            pictures = photos;
            await d.put('draft', text, 'text');
        }),
        clear: house => queue(() => drop(house)),
    };
}

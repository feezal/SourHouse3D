// The conversation and what has not been sent yet, kept in this browser: a phone throws the page away while its camera is open.
// A database of its own beside the projects: none of it belongs to a house or gets into a file. The key is not in here.
import {openDB, type DBSchema, type IDBPDatabase} from 'idb';
import {patient} from '../io/db.ts';
import type {Photo} from './photos.ts';

export interface Draft { text: string; photos: Photo[] }
/** `head` and `said` are opaque: the chat's and the session's own business */
export interface Kept { head: unknown; said: unknown[]; photos: Photo[] }

export interface Keeper {
    load(): Promise<{kept: Kept | null; draft: Draft | null}>;
    /** Of `said` and `photos` only what is new is written: a conversation grows at its end. */
    save(kept: Kept): Promise<void>;
    draft(draft: Draft): Promise<void>;
    clear(): Promise<void>;
}

interface Schema extends DBSchema {
    head: {key: string; value: unknown};
    said: {key: number; value: unknown};
    photos: {key: string; value: Photo};
}

export function keeper(): Keeper {
    let opening: Promise<IDBPDatabase<Schema>> | null = null;
    const db = () => opening ??= patient(openDB<Schema>('sourhouse-assistant', 1, {
        upgrade(d) {
            d.createObjectStore('head');
            d.createObjectStore('said');
            d.createObjectStore('photos', {keyPath: 'id'});
        },
    }), 6000);
    // who writes: two windows with the same conversation must not mix theirs
    const own = `${Date.now()}-${Math.random()}`;
    let written: unknown[] = [], pictures: readonly Photo[] | null = null, last: Promise<unknown> = Promise.resolve();
    /** one after the other, and a write that fails (no room, private mode) takes nothing else with it */
    const queue = (work: () => Promise<void>): Promise<void> => {
        const next = last.then(work).catch((e: unknown) => {
            written = [];
            pictures = null;
            console.warn('assistant: not kept', e);
        });
        last = next;
        return next;
    };
    return {
        async load() {
            try {
                const tx = (await db()).transaction(['head', 'said', 'photos']), head = tx.objectStore('head');
                const [row, text, held, said, photos] = await patient(Promise.all([head.get('chat'), head.get('text'), head.get('photos'), tx.objectStore('said').getAll(), tx.objectStore('photos').getAll()]), 6000);
                return {kept: row ? {head: (row as {head: unknown}).head, said, photos} : null, draft: {text: (text as string | undefined) ?? '', photos: (held as Photo[] | undefined) ?? []}};
            } catch (e) {
                console.warn('assistant: nothing to go on with', e);
                return {kept: null, draft: null};
            }
        },
        save({head, said, photos}) {
            const all = [...said], files = [...photos];
            return queue(async () => {
                const tx = (await db()).transaction(['head', 'said', 'photos'], 'readwrite');
                const heads = tx.objectStore('head'), rows = tx.objectStore('said'), shelf = tx.objectStore('photos');
                const mine = (await heads.get('chat') as {own?: string} | undefined)?.own === own;
                let from = 0;
                if (mine) while (from < written.length && from < all.length && written[from] === all[from]) from++;
                else await shelf.clear();
                await rows.delete(IDBKeyRange.lowerBound(from));
                for (let i = from; i < all.length; i++) await rows.put(all[i], i);
                const there = new Set(await shelf.getAllKeys());
                for (const p of files) if (!there.has(p.id)) await shelf.put(p);
                await heads.put({own, head}, 'chat');
                await tx.done;
                written = all;
            });
        },
        draft: ({text, photos}) => queue(async () => {
            const d = await db();
            // megabytes: not with every letter
            if (photos !== pictures) await d.put('head', photos, 'photos');
            pictures = photos;
            await d.put('head', text, 'text');
        }),
        clear: () => queue(async () => {
            const tx = (await db()).transaction(['head', 'said', 'photos'], 'readwrite');
            await Promise.all([tx.objectStore('head').clear(), tx.objectStore('said').clear(), tx.objectStore('photos').clear()]);
            await tx.done;
            written = [];
            pictures = null;
        }),
    };
}

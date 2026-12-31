// The conversations and what has not been sent yet, kept in this browser: a phone throws the page away while its camera is open.
// Every house has its own. A database apart from the houses: nothing of this gets into a file. The key is not in here.
//
// What the page holds is what counts, the database follows. A write that fails takes nothing with it: the words stay in memory, go to the server from
// there (share.ts), and are written again a little later, when somebody comes back to the page, and with the next change.
// No words are thrown away because others take their place: they are set aside, beside the conversation, and can be had back for a month.
import type {DBSchema, IDBPDatabase} from 'idb';
import {connection, NoAnswer, patient} from '../io/connection.ts';
import {listProjects, loadProject} from '../io/db.ts';
import {newId} from '../model/doc.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import type {Photo} from './photos.ts';

export interface Draft { text: string; photos: Photo[] }
/** `head` and `said` are opaque: the chat's and the session's own business */
export interface Kept { head: unknown; said: unknown[]; photos: Photo[] }
/** What is neither in this browser nor on the server: the conversation, some of its photos, or what is just being written. */
export type Unkept = 'words' | 'photos' | 'draft';
/** a conversation that had to give way to another one */
export interface Aside { id: Id; at: number }

export interface Keeper {
    /** The conversation about a house. `doc`: the document's own id, by which one of before is known, when there was only one for all houses. */
    load(house: Id, doc: Id): Promise<{kept: Kept | null; draft: Draft | null}>;
    /** Of `said` and `photos` only what is new is written: a conversation grows at its end. Done when it is written, or when that has failed for now. */
    save(house: Id, kept: Kept): Promise<void>;
    draft(draft: Draft): Promise<void>;
    clear(house: Id): Promise<void>;
    unkept?(house: Id): Unkept | null;
    /** the last one set aside */
    aside?(house: Id): Promise<Aside | null>;
    /** The one set aside takes the place of the present one, which is set aside in turn. */
    swap?(house: Id, aside: Id): Promise<Kept | null>;
    /** a conversation that was set aside is not wanted any more */
    forget?(aside: Id): Promise<void>;
    /** tries at once to write what is not written */
    retry?(): Promise<void>;
    /** told when `unkept` may have changed; `found`: a conversation could be read that could not be read before */
    subscribe?(fn: (found: boolean) => void): () => void;
}

/** A state of a conversation. `stamp` names it, `trail` names those it was made from: so two states can be told to follow one another. */
export interface State { kept: Kept | null; rev: number; stamp: string; trail: readonly string[] }
/** What the browser keeps, and what of it the optional server has (see share.ts). */
export interface LocalKeeper extends Keeper {
    /** `rev`: the state of the server it came from or went into; `waits`: the server does not have it yet */
    peek(house: Id): Promise<State & {waits: boolean} | null>;
    /** the server has what bore this stamp */
    mark(house: Id, rev: number, stamp: string): Promise<void>;
    /** What the server has takes the place of what was here; `aside`: that is set aside. */
    take(house: Id, from: State, aside: boolean): Promise<void>;
    /** what is here goes on from the state the server has now */
    rebase(house: Id, rev: number): Promise<void>;
    waiting(): Promise<Id[]>;
    drop(house: Id): Promise<void>;
    /** gives the one conversation of before to its house, also when that is not open */
    adopt(): Promise<void>;
}

/** `head`: null when somebody has begun anew; that has to be told to the server too */
interface Row { at: number; head: unknown; rev?: number; stamp?: string; /** the stamp the server has */ there?: string; trail?: readonly string[] }
/** a photo whose original this browser cannot store as a file */
type Flat = Omit<Photo, 'original'> & {original: {bytes: ArrayBuffer; type: string}};
interface Schema extends DBSchema {
    heads: {key: Id; value: Row};
    said: {key: [Id, number]; value: unknown};
    photos: {key: [Id, string]; value: Photo | Flat};
    draft: {key: string; value: unknown};
}
interface Before extends DBSchema {
    head: {key: string; value: unknown};
    said: {key: number; value: unknown};
    photos: {key: string; value: Photo};
}
type Db = IDBPDatabase<Schema>;
/** A conversation in memory. */
interface Held {
    kept: Kept | null;
    stamp: string;
    there: string;
    rev: number;
    trail: readonly string[];
    at: number;
    /** what the database has of it, so that only what is new is written */
    base: {stamp: string; said: readonly unknown[]; photos: readonly Photo[]} | null;
    /** the state that was written, see `now` */
    stored: string;
    /** photos the database would not take */
    lacks: Id[];
    failed: boolean;
    /** the database could not be asked whether there is one */
    unread: boolean;
}
const DAY = 86_400_000, TRAIL = 200, AGAIN = [2000, 8000, 30_000, 60_000], ASIDE = 'aside/';
const of = (house: Id): IDBKeyRange => IDBKeyRange.bound([house], [house, []]);
const beside = (house: Id): string => `${ASIDE}${house}/`;
const besides = (house: Id): IDBKeyRange => IDBKeyRange.bound(beside(house), `${beside(house)}\uffff`);
const now = (h: Held): string => `${h.stamp}|${h.there}|${h.rev}`;
const unstored = (h: Held): boolean => h.stored !== now(h) || h.lacks.length > 0;
const blank = (): Held => ({kept: null, stamp: '', there: '', rev: 0, trail: [], at: Date.now(), base: null, stored: '||0', lacks: [], failed: false, unread: false});

/** All of it or nothing, also when a single thing is refused at once: what was asked for before that would be carried out all the same. */
async function whole<T>(tx: {done: Promise<void>; abort(): void}, work: () => Promise<T>): Promise<T> {
    tx.done.catch(() => undefined);
    try {
        const out = await work();
        await tx.done;
        return out;
    } catch (e) {
        try {
            tx.abort();
        } catch { /* it already is */ }
        // the reason why it was given up says more than that it was
        const why = await tx.done.then(() => null, (x: unknown) => x);
        throw e instanceof DOMException && e.name === 'AbortError' && why ? why : e;
    }
}
const bare = (p: Photo): Flat => ({...p, original: {bytes: new ArrayBuffer(0), type: p.original.type}});
const flat = async (p: Photo): Promise<Flat> => ({...p, original: {bytes: await patient(p.original.arrayBuffer()), type: p.original.type}});
const unflat = (p: Photo | Flat): Photo => (p.original instanceof Blob ? p as Photo : {...p, original: new Blob([p.original.bytes], {type: p.original.type})});

/** The bytes of a photo stand in what was said too. In the page they are one text for both; read from the database they would be two, a megabyte each. */
function once(said: readonly unknown[], photos: Photo[]): Photo[] {
    const long = new Map<number, string[]>(), look = (v: unknown): void => {
        if (typeof v === 'string') {
            if (v.length > 50_000) long.set(v.length, [...long.get(v.length) ?? [], v]);
        } else if (typeof v === 'object' && v !== null) for (const x of Object.values(v)) look(x);
    };
    look(said);
    for (const p of photos) p.data = long.get(p.data.length)?.find(x => x === p.data) ?? p.data;
    return photos;
}

/** The one conversation there was before every house had its own. */
async function before(doc: Id): Promise<{kept: Kept | null; draft: Draft; done(): Promise<void>; close(): void} | null> {
    const d = await connection<Before>('sourhouse-assistant', 1, x => {
        x.createObjectStore('head');
        x.createObjectStore('said');
        x.createObjectStore('photos', {keyPath: 'id'});
    })();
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
    const db = connection<Schema>('sourhouse-chats', 1, d => {
        for (const name of ['heads', 'said', 'photos', 'draft'] as const) d.createObjectStore(name);
    });
    const held = new Map<Id, Held>(), listeners = new Set<(found: boolean) => void>();
    /** the house the page shows */
    let open: Id = '';
    let last: Promise<unknown> = Promise.resolve(), swept = false, timer: ReturnType<typeof setTimeout> | undefined, tried = 0;
    const draft = {text: '', photos: [] as readonly Photo[], newText: false, newPhotos: false, failed: false};
    const emit = (found = false): void => {
        for (const fn of listeners) fn(found);
    };
    /** one after the other */
    const queue = (work: () => Promise<void>): Promise<void> => {
        const next = last.then(work).catch((e: unknown) => console.warn('assistant: not kept', e));
        last = next;
        return next;
    };
    const later = (): void => {
        timer ??= setTimeout(() => {
            timer = undefined;
            void again();
        }, AGAIN[Math.min(tried++, AGAIN.length - 1)]);
    };
    /** Everything that is not written yet. */
    const again = async (): Promise<void> => {
        clearTimeout(timer);
        timer = undefined;
        const h = held.get(open);
        if (h?.unread && !h.kept && !h.stamp) await find(open);
        for (const [house, x] of held) if (unstored(x)) void flush(house);
        await flushDraft();
    };
    if (typeof document !== 'undefined') {
        // the phone has ended the connection while the camera was open, or there is room again
        const back = (): void => {
            if (document.visibilityState !== 'visible') return;
            tried = 0;
            if (timer !== undefined) void again();
        };
        document.addEventListener('visibilitychange', back);
        addEventListener('pageshow', back);
    }

    // ---- the database

    const strip = async (d: Db, house: Id): Promise<void> => {
        const tx = d.transaction(['heads', 'said', 'photos'], 'readwrite');
        await whole(tx, () => Promise.all([tx.objectStore('heads').delete(house), tx.objectStore('said').delete(of(house)), tx.objectStore('photos').delete(of(house))]));
    };
    /** Conversations about houses that are gone, and those set aside. After a while: a new house is only in the list once something is in it, and a deleted one may come back. */
    const sweep = async (): Promise<void> => {
        const known = new Set((await listProjects()).map(p => p.id)), d = await db();
        for (const house of await d.getAllKeys('heads')) if (!known.has(house) && Date.now() - (await d.get('heads', house))!.at > 30 * DAY) await strip(d, house);
    };
    const write = async (d: Db, house: Id, h: Held, photos: readonly Photo[]): Promise<void> => {
        const tx = d.transaction(['heads', 'said', 'photos'], 'readwrite');
        const heads = tx.objectStore('heads'), rows = tx.objectStore('said'), shelf = tx.objectStore('photos');
        /** those set aside that are only earlier states of this one */
        const thin = async (trail: readonly string[]): Promise<void> => {
            for (const id of await heads.getAllKeys(besides(house.startsWith(ASIDE) ? house.split('/')[1]! : house))) {
                if (trail.includes(id.split('/')[2]!)) await Promise.all([heads.delete(id), rows.delete(of(id)), shelf.delete(of(id))]);
            }
        };
        await whole(tx, async () => {
            const was = await heads.get(house), is = was?.stamp ?? '', said = h.kept?.said ?? [];
            const mine = was !== undefined && h.base?.stamp === is;
            // Another window wrote this, or it could not be read when the page began: nobody here has seen it, and the server does not have it either
            if (was && !mine && was.head !== null && was.there !== is && is !== h.stamp && !h.trail.includes(is)) {
                const to = beside(house) + (is || newId('said'));
                for (const store of [rows, shelf]) {
                    const keys = await store.getAllKeys(of(house)), all = await store.getAll(of(house));
                    for (const [i, k] of keys.entries()) await (store as typeof rows).put(all[i], [to, k[1] as number]);
                }
                await thin(was.trail ?? []);
                await heads.put(was, to);
            }
            if (house.startsWith(ASIDE)) await thin(h.trail);
            let from = 0;
            if (mine) while (from < h.base!.said.length && from < said.length && h.base!.said[from] === said[from]) from++;
            if (!mine || !h.kept) await shelf.delete(of(house));
            await rows.delete(IDBKeyRange.bound([house, from], [house, []]));
            for (let i = from; i < said.length; i++) await rows.put(said[i], [house, i]);
            const there = new Set((await shelf.getAllKeys(of(house))).map(k => k[1]));
            // another conversation has a photo1 of its own
            for (const id of there) {
                const p = h.kept?.photos.find(x => x.id === id);
                if (p && h.base?.photos.includes(p)) continue;
                await shelf.delete([house, id]);
                there.delete(id);
            }
            for (const p of photos) if (!there.has(p.id)) await shelf.put(p, [house, p.id]);
            // begun anew, and no server has to be told
            if (!h.kept && !h.rev) await heads.delete(house);
            else await heads.put({at: h.at, head: h.kept ? h.kept.head : null, stamp: h.stamp, rev: h.rev, there: h.there, trail: h.trail}, house);
        });
    };
    /** The words first, then every photo by itself, in whatever way the browser takes it. What it does not take comes back. */
    const piecewise = async (house: Id, h: Held): Promise<Id[]> => {
        await db.sure(d => write(d, house, h, []), 12_000);
        h.base = {stamp: h.stamp, said: h.kept!.said, photos: h.kept!.photos};
        const lacks: Id[] = [];
        for (const p of h.kept!.photos) {
            let done = false;
            for (const as of [async () => p, () => flat(p), async () => bare(p)]) {
                try {
                    const it = await as();
                    await db.sure(d => {
                        const tx = d.transaction(['heads', 'photos'], 'readwrite'), shelf = tx.objectStore('photos');
                        return whole(tx, async () => {
                            if ((await tx.objectStore('heads').get(house))?.stamp !== h.stamp) throw new Error('another conversation has come');
                            if (await shelf.getKey([house, p.id]) === undefined) await shelf.put(it, [house, p.id]);
                        });
                    }, 12_000);
                    done = true;
                    break;
                } catch (e) {
                    console.warn('assistant: a photo cannot be kept like this', e);
                }
            }
            if (!done) lacks.push(p.id);
        }
        return lacks;
    };
    const flush = (house: Id): Promise<void> => queue(async () => {
        const h = held.get(house);
        if (!h || !unstored(h)) return;
        // it may go on while it is written
        const it = {...h}, before = unkept(house), photos = it.kept?.photos ?? [];
        try {
            let lacks: Id[] = [];
            try {
                await db.sure(d => write(d, house, it, photos), 12_000);
            } catch (e) {
                if (!photos.length) throw e;
                console.warn('assistant: not kept in one piece', e);
                lacks = await piecewise(house, it);
            }
            Object.assign(h, {base: it.kept || it.rev ? {stamp: it.stamp, said: it.kept?.said ?? [], photos} : null, stored: now(it), lacks, failed: false});
            if (lacks.length) later();
            else if (!unstored(h)) {
                tried = 0;
                if (house !== open && held.get(house) === h) held.delete(house);
            }
        } catch (e) {
            // whether some of it has arrived is not known
            Object.assign(h, {base: null, failed: true});
            console.warn('assistant: not kept', e);
            later();
        }
        if (before !== unkept(house) || h.failed) emit();
        // the words are safe now, so the field may be emptied there too
        if (!h.failed && draft.failed) await writeDraft();
    });
    const read = async (d: Db, house: Id): Promise<{row: Row; kept: Kept | null} | null> => {
        const tx = d.transaction(['heads', 'said', 'photos']);
        const [row, said, photos] = await Promise.all([tx.objectStore('heads').get(house), tx.objectStore('said').getAll(of(house)), tx.objectStore('photos').getAll(of(house))]);
        return row ? {row, kept: row.head === null ? null : {head: row.head, said, photos: once(said, photos.map(unflat))}} : null;
    };
    /** The conversation as the page has it, else as it lies in the database. */
    const have = async (house: Id): Promise<Held | null> => {
        const mine = (): Held | undefined => {
            const h = held.get(house);
            return h && (house === open || unstored(h)) ? h : undefined;
        };
        const h = mine();
        if (h) return h;
        const r = await db.sure(d => read(d, house), 6000), since = mine();
        if (since || !r) return since ?? null;
        const {row, kept} = r, x: Held = {
            ...blank(), kept, stamp: row.stamp ?? newId('said'), there: row.there ?? '', rev: row.rev ?? 0, at: row.at, base: {stamp: row.stamp ?? '', said: kept?.said ?? [], photos: kept?.photos ?? []},
            // one from before the server had any bears no stamp yet
            trail: row.stamp === undefined ? [''] : row.trail ?? [], stored: '',
        };
        if (row.stamp !== undefined) x.stored = now(x);
        held.set(house, x);
        return x;
    };
    /** Asks once more for what could not be read when the house was opened. */
    const find = async (house: Id): Promise<void> => {
        try {
            const r = await db.sure(d => read(d, house), 6000), h = held.get(house);
            if (!h || h.kept || h.stamp || house !== open) return;
            held.delete(house);
            if (r) await have(house);
            if (!held.has(house)) held.set(house, blank());
            emit(Boolean(r?.kept));
        } catch {
            later();
        }
    };
    const unkept = (house: Id): Unkept | null => {
        const h = held.get(house);
        if (h && h.stamp !== h.there && h.kept) {
            if (h.failed) return 'words';
            if (h.lacks.length) return 'photos';
        }
        return draft.failed && (draft.text || draft.photos.length) ? 'draft' : null;
    };

    // ---- what is being written

    const writeDraft = async (): Promise<void> => {
        if (!draft.newText && !draft.newPhotos) return;
        // it was sent, but the conversation it went into is only in this page: until that is kept the field stays as it was
        if (!draft.text && !draft.photos.length && held.get(open)?.failed) {
            draft.failed = true;
            return;
        }
        const {text, photos, newPhotos} = draft, was = draft.failed;
        const put = (all: readonly unknown[] | null): Promise<void> => db.sure(d => {
            const tx = d.transaction('draft', 'readwrite');
            return whole(tx, async () => {
                // megabytes: not with every letter
                if (all) await tx.store.put(all, 'photos');
                await tx.store.put(text, 'text');
            });
        }, 12_000);
        try {
            let all = true;
            await put(newPhotos ? photos : null).catch(async (e: unknown) => {
                if (!newPhotos || !photos.length) throw e;
                await put(await Promise.all(photos.map(p => flat(p).catch(() => bare(p))))).catch(async () => {
                    all = false;
                    await put(null);
                });
            });
            if (draft.text === text) draft.newText = false;
            if (all && draft.photos === photos) draft.newPhotos = false;
            draft.failed = !all;
        } catch (e) {
            draft.failed = true;
            console.warn('assistant: what is being written is not kept', e);
        }
        if (draft.failed) later();
        if (was || draft.failed) emit();
    };
    const flushDraft = (): Promise<void> => queue(writeDraft);

    // ---- what the page does

    /** the state after this one */
    const goOn = (h: Held, kept: Kept | null, trail: readonly string[] = h.stamp ? [...h.trail, h.stamp] : h.trail): void => {
        Object.assign(h, {trail: trail.slice(-TRAIL), stamp: newId('said'), kept, at: Date.now()});
    };
    const setAside = (house: Id, h: Held): void => {
        if (!h.kept?.said.length) return;
        const id = beside(house) + h.stamp;
        held.set(id, {...h, base: null, stored: '', failed: false, lacks: []});
        void flush(id);
    };
    const show = (house: Id): Held => {
        open = house;
        for (const [id, h] of held) if (id !== house && !unstored(h)) held.delete(id);
        const h = held.get(house) ?? blank();
        held.set(house, h);
        return h;
    };
    let adopting: Promise<void> | null = null;
    const adopt = async (): Promise<void> => {
        for (const p of await listProjects()) {
            const doc = ((await loadProject(p.id))?.doc as HomeDoc | undefined)?.id, old = doc ? await patient(before(doc)) : null;
            if (!old?.kept) {
                old?.close();
                continue;
            }
            if (!(await have(p.id))) {
                const h = blank();
                goOn(h, old.kept);
                held.set(p.id, h);
                await flush(p.id);
                if (h.failed || h.lacks.length) return old.close();
            }
            await oldDraft(old.draft);
            return draft.failed ? old.close() : old.done();
        }
    };
    /** The field of before, unless something is written in the one of now. */
    const oldDraft = async (old: Draft): Promise<void> => {
        if (draft.text || draft.photos.length || draft.newText || !(old.text || old.photos.length)) return;
        const [text, photos] = await db.sure(d => Promise.all([d.get('draft', 'text'), d.get('draft', 'photos')]), 6000);
        if (text || (photos as Photo[] | undefined)?.length) return;
        Object.assign(draft, {text: old.text, photos: old.photos, newText: true, newPhotos: true});
        await flushDraft();
    };
    return {
        async peek(house) {
            const h = await have(house);
            return h && {kept: h.kept, rev: h.rev, stamp: h.stamp, trail: h.trail, waits: h.stamp !== h.there};
        },
        async mark(house, rev, stamp) {
            const h = await have(house);
            if (!h) return;
            const was = unkept(house);
            // it may have gone on since
            Object.assign(h, {rev, there: stamp || h.stamp});
            if (was !== unkept(house)) emit();
            await flush(house);
        },
        async take(house, from, aside) {
            const h = await have(house) ?? blank();
            if (aside) setAside(house, h);
            const stamp = from.stamp || newId('said');
            Object.assign(h, {kept: from.kept, rev: from.rev, stamp, there: stamp, trail: from.trail, at: Date.now(), unread: false});
            held.set(house, h);
            await flush(house);
        },
        async rebase(house, rev) {
            const h = await have(house);
            if (!h) return;
            Object.assign(h, {rev, there: ''});
            await flush(house);
        },
        async waiting() {
            const out = new Set<Id>();
            for (const [house, h] of held) if (h.stamp !== h.there) out.add(house);
            try {
                await db.sure(async d => {
                    for (const house of await d.getAllKeys('heads')) {
                        const row = await d.get('heads', house);
                        if (row && !held.has(house) && (!row.stamp || row.stamp !== row.there)) out.add(house);
                    }
                }, 6000);
            } catch (e) {
                console.warn('assistant: not read', e);
            }
            return [...out].filter(id => !id.startsWith(ASIDE));
        },
        drop(house) {
            held.delete(house);
            return queue(() => db.sure(d => strip(d, house), 12_000));
        },
        adopt: () => adopting ??= adopt().catch((e: unknown) => {
            adopting = null;
            console.warn('assistant: the conversation of before', e);
        }),
        async load(house, doc) {
            // what was just said about it may still be on its way
            await patient(last, 6000).catch(() => undefined);
            if (!swept) setTimeout(() => void queue(sweep), 20_000);
            swept = true;
            let h: Held | undefined;
            try {
                await have(house);
                h = show(house);
            } catch (e) {
                console.warn('assistant: nothing to go on with', e);
                h = show(house);
                h.unread = !h.stamp;
                later();
            }
            if (!draft.newText && !draft.newPhotos) {
                try {
                    const [text, photos] = await db.sure(d => Promise.all([d.get('draft', 'text'), d.get('draft', 'photos')]), 6000);
                    if (!draft.newText && !draft.newPhotos) Object.assign(draft, {text: (text as string | undefined) ?? '', photos: ((photos as (Photo | Flat)[] | undefined) ?? []).map(unflat)});
                } catch (e) {
                    console.warn('assistant: what was being written cannot be read', e);
                }
            }
            if (!h.unread) {
                try {
                    const old = await patient(before(doc), 6000);
                    if (old) {
                        const fits = Boolean(old.kept && !h.kept && !h.stamp);
                        if (fits) goOn(h, old.kept);
                        await flush(house);
                        await oldDraft(old.draft);
                        if ((fits && unstored(h)) || draft.failed) old.close();
                        else await old.done();
                    }
                } catch (e) {
                    if (!(e instanceof NoAnswer)) console.warn('assistant: the conversation of before', e);
                }
            }
            return {kept: h.kept, draft: {text: draft.text, photos: [...draft.photos]}};
        },
        async save(house, {head, said, photos}) {
            const h = show(house);
            h.unread = false;
            goOn(h, {head, said: [...said], photos: [...photos]});
            // a database that hangs must not keep the server waiting
            await patient(flush(house), 3000).catch(() => undefined);
        },
        draft({text, photos}) {
            if (text !== draft.text) draft.newText = true;
            if (photos !== draft.photos && (photos.length || draft.photos.length)) draft.newPhotos = true;
            Object.assign(draft, {text, photos});
            return flushDraft();
        },
        async clear(house) {
            const h = await have(house).catch(() => null) ?? held.get(house) ?? blank();
            held.set(house, h);
            goOn(h, null);
            await patient(flush(house), 3000).catch(() => undefined);
        },
        unkept,
        async aside(house) {
            const all: Aside[] = [];
            for (const [id, h] of held) if (id.startsWith(beside(house))) all.push({id, at: h.at});
            await db.sure(async d => {
                for (const id of await d.getAllKeys('heads', besides(house))) if (!held.has(id)) all.push({id, at: (await d.get('heads', id))?.at ?? 0});
            }, 6000).catch(() => undefined);
            return all.toSorted((a, b) => b.at - a.at)[0] ?? null;
        },
        async swap(house, aside) {
            const [then, h] = await Promise.all([have(aside), have(house)]);
            if (!then?.kept) return null;
            const to = h ?? blank(), {kept, trail, stamp} = then;
            setAside(house, to);
            held.set(house, to);
            // the present one is no earlier state of it
            goOn(to, kept, [...trail, stamp]);
            await flush(house);
            // it is only given up there when it is written here
            if (!unstored(to)) await this.drop(aside);
            return kept;
        },
        forget(aside) {
            return this.drop(aside);
        },
        async retry() {
            tried = 0;
            await again();
        },
        subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
    };
}

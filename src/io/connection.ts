// A connection to a database of the browser that comes back by itself. A phone ends it while the page is in the background (the camera is open, another
// app is in front), and not every browser says so: then every access fails until somebody opens the database again.
import {openDB, unwrap, type DBSchema, type IDBPDatabase} from 'idb';

/** A database that does not answer (a browser that is stuck, another window that blocks it) is as good as none: nobody may wait for ever. */
export class NoAnswer extends Error {}
export const PATIENCE = 12_000;
export function patient<T>(work: Promise<T>, ms = PATIENCE): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return Promise.race([work, new Promise<never>((_, no) => (timer = setTimeout(() => no(new NoAnswer('the database does not answer')), ms)))])
        .finally(() => clearTimeout(timer));
}

/** Can it be the connection, and not what was to be stored? (No room is a `QuotaExceededError`, a thing that cannot be stored a `DataCloneError`.) */
const broken = (e: unknown): boolean =>
    e instanceof NoAnswer || (e instanceof DOMException && ['InvalidStateError', 'UnknownError', 'AbortError', 'TransactionInactiveError'].includes(e.name));

function alive(raw: IDBDatabase): boolean {
    try {
        // an empty transaction costs nothing, and a closed connection refuses it
        raw.transaction(raw.objectStoreNames[0]!);
        return true;
    } catch {
        return false;
    }
}

export interface Connection<S extends DBSchema> {
    /** a connection that was alive a moment ago */
    (): Promise<IDBPDatabase<S>>;
    /** Carries out `work`, and once more on a new connection when the old one broke. Only for what may be done twice. `ms`: so long an attempt is waited for. */
    sure<T>(work: (d: IDBPDatabase<S>) => Promise<T>, ms?: number): Promise<T>;
}

export function connection<S extends DBSchema>(name: string, version: number, upgrade: (d: IDBPDatabase<S>) => void): Connection<S> {
    let opening: Promise<IDBPDatabase<S>> | null = null;
    /** it did not answer: until then nobody waits for it again, or the start would add up one wait after the other */
    let deadUntil = 0;
    const open = (): Promise<IDBPDatabase<S>> => {
        const forget = (): void => { if (opening === mine) opening = null; };
        const mine: Promise<IDBPDatabase<S>> = patient(openDB<S>(name, version, {
            upgrade,
            // a newer version of the app in another window wants to upgrade: let it; the next access opens again
            blocking(_now, _next, e) {
                (e.target as IDBDatabase).close();
                forget();
            },
            terminated: () => forget(),
        }), 6000).catch((e: unknown) => {
            forget();
            if (e instanceof NoAnswer) deadUntil = Date.now() + 9000;
            throw e;
        });
        return mine;
    };
    const get = async (): Promise<IDBPDatabase<S>> => {
        if (Date.now() < deadUntil) throw new NoAnswer('the database does not answer');
        const asked = opening ??= open(), d = await asked;
        if (alive(unwrap(d) as unknown as IDBDatabase)) return d;
        if (opening === asked) opening = null;
        return opening ??= open();
    };
    return Object.assign(get, {
        async sure<T>(work: (d: IDBPDatabase<S>) => Promise<T>, ms?: number): Promise<T> {
            let used: IDBPDatabase<S> | undefined;
            const go = async (): Promise<T> => {
                used = await get();
                return ms === undefined ? work(used) : patient(work(used), ms);
            };
            try {
                return await go();
            } catch (e) {
                if (!broken(e)) throw e;
                const now = await opening?.catch(() => null);
                if (used && now === used) opening = null;
                // what still runs on it may come to its end
                used?.close();
                return go();
            }
        },
    });
}

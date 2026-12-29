// Breaks the browser's database the way phones and full disks do. Everything in here runs in the page.
import type {Page} from '@playwright/test';

export interface Faults {
    /** the browser has ended all connections and says nothing about it */
    cut(): void;
    /** 'none' works; 'all': nothing can be opened or stored; 'files': no Blob; 'photo2': nothing of that photo */
    mode: 'none' | 'all' | 'files' | 'photo2';
    /** so many transactions break off after they have begun */
    abort: number;
    /** the page is put away, and comes back */
    away(is: boolean): void;
}
declare global {
    interface Window { faults: Faults }
}
export const faulty = (page: Page): Promise<unknown> => page.addInitScript(() => {
    const all = new Set<IDBDatabase>(), {open} = IDBFactory.prototype, {transaction} = IDBDatabase.prototype, {put} = IDBObjectStore.prototype;
    let hidden = false;
    const f: Faults = window.faults = {
        mode: 'none', abort: 0,
        cut() {
            for (const d of all) d.close();
            all.clear();
        },
        away(is) {
            hidden = is;
            document.dispatchEvent(new Event('visibilitychange'));
        },
    };
    Object.defineProperty(document, 'visibilityState', {get: () => (hidden ? 'hidden' : 'visible')});
    IDBFactory.prototype.open = function (name, version) {
        const r = open.call(this, name, version);
        if (name === 'sourhouse-chats') r.addEventListener('success', () => all.add(r.result));
        return r;
    };
    IDBDatabase.prototype.transaction = function (...a) {
        if (f.mode === 'all' && this.name === 'sourhouse-chats') throw new DOMException('Connection to Indexed Database server lost', 'UnknownError');
        const tx = transaction.apply(this, a);
        if (f.abort > 0 && a[1] === 'readwrite' && this.name === 'sourhouse-chats') {
            f.abort--;
            setTimeout(() => { try { tx.abort(); } catch { /* it was quicker */ } });
            // it does not come to its end before that
            const hold = (): void => { try { tx.objectStore(tx.objectStoreNames[0]!).count().addEventListener('success', hold); } catch { /* over */ } };
            hold();
        }
        return tx;
    };
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
        const one = (v: unknown): boolean => typeof v === 'object' && v !== null && ((f.mode === 'files' && (v as {original?: unknown}).original instanceof Blob) || (f.mode === 'photo2' && (v as {id?: unknown}).id === 'photo2' && 'original' in v));
        if ((this.name === 'photos' || this.name === 'draft') && (one(value) || (Array.isArray(value) && value.some(one)))) throw new DOMException('a file cannot be stored', 'DataCloneError');
        return key === undefined ? put.call(this, value) : put.call(this, value, key);
    };
});

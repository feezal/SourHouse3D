// The conversation about a house, on the optional server beside the house, so that any device can go on with it. This browser keeps its own copy as
// before; here both are brought together. Rules:
//  - one answer at a time: before the model is asked, the conversation is held (`hold`), and said to be held again every few seconds. A device that has
//    gone away stops doing so, and after less than a minute another one may go on;
//  - it is written only by somebody who knows the state it replaces. Where the other side went on meanwhile, that one counts: two conversations
//    cannot be put together, the model would not know what it has said.
import type {Id} from '../model/types.ts';
import {newId} from '../model/doc.ts';
import {call, kindOfDevice, Unreachable} from '../io/server.ts';
import type {Sync} from '../io/sync.ts';
import {Packer} from './blobs.ts';
import type {Kept, LocalKeeper} from './keep.ts';

export interface Running { by: string; kind: string }
type There = {page: string; by: {name: string}; kind: string} | null;
/** `away`: there is nobody to ask, or the house is not there yet */
export type Said = 'ok' | 'changed' | 'running' | 'away';
export const AGAIN = 15_000;

/** This page, also after a reload: then it goes on with what it was holding itself. */
function token(): string {
    const make = () => `${newId('page')}.${newId('page')}`;
    try {
        const t = sessionStorage.getItem('sh.page') ?? make();
        sessionStorage.setItem('sh.page', t);
        return t;
    } catch {
        return make();
    }
}

export class Sharing {
    readonly #local: LocalKeeper;
    readonly #link: Pick<Sync, 'on' | 'remotes' | 'subscribe' | 'onChat'>;
    readonly #token = token();
    readonly #packer = new Packer();
    #house: Id = '';
    #last: Promise<unknown> = Promise.resolve();
    #listeners = new Set<(house: Id | null) => void>();
    /** went on elsewhere: they are looked at again when their house is opened */
    #left = new Set<Id>();
    #timer: ReturnType<typeof setTimeout> | undefined;

    constructor(local: LocalKeeper, link: Pick<Sync, 'on' | 'remotes' | 'subscribe' | 'onChat'>) {
        this.#local = local;
        this.#link = link;
        link.onChat(house => {
            for (const fn of this.#listeners) fn(house);
        });
        // a house that has just come to the server: what was said about it follows
        const soon = (): void => {
            if (!link.on || this.#timer !== undefined) return;
            this.#timer = setTimeout(() => {
                this.#timer = undefined;
                void this.#rest();
            }, 1500);
        };
        link.subscribe(soon);
        soon();
    }
    /** Told when a conversation may have changed there; null: whichever. */
    subscribe(fn: (house: Id | null) => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    has(house: Id): boolean {
        return this.#link.on && this.#link.remotes.some(r => r.id === house && !r.deleted);
    }
    /** one after the other: each says which state it knows */
    #queue<T>(work: () => Promise<T>, none: T): Promise<T> {
        const next = this.#last.then(work).catch((e: unknown) => {
            if (!(e instanceof Unreachable)) console.warn('assistant: not shared', e);
            return none;
        });
        this.#last = next;
        return next;
    }
    #at(house: Id): void {
        if (house !== this.#house) this.#packer.forget();
        this.#house = house;
    }
    async #rest(): Promise<void> {
        await this.#local.adopt();
        for (const house of await this.#local.waiting()) {
            if (!this.has(house) || this.#left.has(house)) continue;
            if (await this.push(house) === 'changed') {
                this.#left.add(house);
                for (const fn of this.#listeners) fn(house);
            }
        }
    }

    /** What was said here goes there. */
    push(house: Id): Promise<Said> {
        return this.#queue(() => this.#push(house), 'away');
    }
    async #push(house: Id): Promise<Said> {
        if (!this.has(house)) return 'away';
        const row = await this.#local.peek(house);
        if (!row?.waits) return 'ok';
        this.#at(house);
        const it = row.kept && await this.#packer.pack(row.kept), body = `{"base":${row.rev},"token":"${this.#token}","chat":${it ? it.text : 'null'}}`;
        // nothing was ever said there or here
        if (!it && !row.rev) return this.#local.mark(house, 0, row.stamp).then(() => 'ok');
        for (let i = 0; i < 3; i++) {
            const r = await call(`projects/${house}/chat`, {method: 'PUT', headers: {'content-type': 'application/json'}, body}, 120_000);
            const said = await r.json().catch(() => ({})) as {rev?: number; missing?: Id[]; error?: {type?: string}};
            if (r.ok) {
                await this.#local.mark(house, said.rev!, row.stamp);
                return 'ok';
            }
            if (r.status === 409) return said.error?.type === 'running' ? 'running' : 'changed';
            if (r.status !== 424 || !said.missing) throw new Error(`the conversation: ${r.status}`);
            for (const id of said.missing) {
                const up = await call(`assets/${id}`, {method: 'PUT', body: await it!.bytes.get(id)!()}, 600_000);
                if (!up.ok) throw new Error(`a picture of the conversation: ${up.status}`);
            }
        }
        return 'away';
    }
    /** Both sides are the same afterwards. `news`: what it is now, if the other side had gone on; `over`: words from here gave way to it. */
    async meet(house: Id): Promise<{running: Running | null; news?: Kept | null; over?: boolean} | null> {
        this.#left.delete(house);
        return this.#queue(async () => {
            if (!this.has(house)) return null;
            this.#at(house);
            const row = await this.#local.peek(house), have = row?.rev ?? 0;
            const r = await call(`projects/${house}/chat`, {headers: {'x-have': String(have)}}, 60_000);
            if (!r.ok) return null;
            const {rev, running: there, chat} = await r.json() as {rev: number; running: There; chat: unknown};
            const running = there && !this.#token.startsWith(`${there.page}.`) ? {by: there.by.name, kind: there.kind} : null;
            if (rev === have) {
                if (row?.waits && !running) await this.#push(house);
                return {running};
            }
            const news = chat === null ? null : await this.#packer.unpack(chat, async id => {
                const a = await call(`assets/${id}`, {}, 600_000);
                return a.ok ? new Uint8Array(await a.arrayBuffer()) : null;
            });
            await this.#local.take(house, rev, news);
            return {running, news, over: Boolean(row?.waits && row.kept)};
        }, null);
    }
    /** Only one device lets the model answer. */
    hold(house: Id): Promise<Said> {
        return this.#queue(async () => {
            if (!this.has(house)) return 'away';
            const base = (await this.#local.peek(house))?.rev ?? 0;
            const r = await call(`projects/${house}/chat/hold`, {method: 'POST', body: JSON.stringify({token: this.#token, base, kind: kindOfDevice()})}, 10_000);
            if (r.ok) return 'ok';
            const said = await r.json().catch(() => ({})) as {error?: {type?: string}};
            return r.status !== 409 ? 'away' : said.error?.type === 'running' ? 'running' : 'changed';
        }, 'away');
    }
    /** Begun anew, on all devices. After what is on its way: else that would come back. */
    async clear(house: Id): Promise<void> {
        await this.#queue(() => this.#local.clear(house), undefined);
        await this.push(house);
        this.release(house);
    }
    release(house: Id): void {
        void this.#queue(async () => {
            if (this.has(house)) await call(`projects/${house}/chat/hold`, {method: 'DELETE', headers: {'x-token': this.#token}});
        }, undefined);
    }
    /** The house goes on here as a copy, and what was said went along: the old place gets what the server has. */
    leave(house: Id): void {
        if (this.#link.on) void this.#local.drop(house);
    }
}

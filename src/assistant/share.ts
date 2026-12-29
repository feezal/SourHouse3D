// The conversation about a house, on the optional server beside the house, so that any device can go on with it. This browser keeps its own copy as
// before; here both are brought together. Rules:
//  - one answer at a time: before the model is asked, the conversation is held (`hold`), and said to be held again every few seconds. A device that has
//    gone away stops doing so, and after less than a minute another one may go on;
//  - it is written only by somebody who knows the state it replaces. Every state names those it was made from: when what is there is only an earlier
//    state of what is here (the answer to a write was lost while the camera was open), this one goes on. Where the other side really went on, that one
//    counts, because two conversations cannot be put together: the model would not know what it has said. What was only here is set aside (keep.ts);
//  - what could not be sent is sent again after a while, from what the page holds, also when this browser cannot store anything.
import type {Id} from '../model/types.ts';
import {newId} from '../model/doc.ts';
import {call, kindOfDevice, Unreachable} from '../io/server.ts';
import type {Sync} from '../io/sync.ts';
import {Packer} from './blobs.ts';
import type {Kept, LocalKeeper, State} from './keep.ts';

export interface Running { by: string; kind: string }
type There = {page: string; by: {name: string}; kind: string} | null;
/** `away`: there is nobody to ask, or the house is not there yet */
export type Said = 'ok' | 'changed' | 'running' | 'away';
export const AGAIN = 15_000;
const RETRY = [3000, 10_000, 30_000, 60_000];
/** what lies on the server; the names came later than the rest */
type Chat = {stamp?: string; trail?: string[]} | null;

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

/** Pictures the server does not have are named, so that whoever reads it does not wait for them. */
const lacking = (text: string, without: ReadonlySet<Id>): string => [...without].reduce((s, id) => s.replaceAll(`{"$blob":"${id}"`, `{"$blob":"","lost":"${id}"`), text);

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
    #retry: ReturnType<typeof setTimeout> | undefined;
    /** so many times in a row it could not be sent */
    #late = new Map<Id, number>();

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

    /** Is it taking longer than a moment to send what was said about this house? */
    late(house: Id): boolean {
        return this.has(house) && (this.#late.get(house) ?? 0) > 1;
    }
    #failed(house: Id): void {
        const n = this.#late.get(house) ?? 0;
        this.#late.set(house, n + 1);
        if (this.#retry) return;
        this.#retry = setTimeout(() => {
            this.#retry = undefined;
            void this.#rest();
        }, RETRY[Math.min(n, RETRY.length - 1)]);
    }

    /** What was said here goes there. */
    push(house: Id): Promise<Said> {
        return this.#queue(async () => {
            let done = false;
            try {
                const r = await this.#push(house);
                done = r !== 'away' || !this.has(house);
                return r;
            } finally {
                if (!done) this.#failed(house);
            }
        }, 'away');
    }
    async #push(house: Id): Promise<Said> {
        if (!this.has(house)) return 'away';
        /** pictures that cannot be sent: the words and the others go without them */
        const without = new Set<Id>();
        for (let i = 0, mended = 0; i < 6; i++) {
            const row = await this.#local.peek(house);
            if (!row?.waits) {
                this.#late.delete(house);
                return 'ok';
            }
            this.#at(house);
            const it = row.kept && await this.#packer.pack(row.kept);
            // nothing was ever said there or here
            if (!it && !row.rev) return this.#local.mark(house, 0, row.stamp).then(() => 'ok');
            const chat = it ? `${lacking(it.text, without).slice(0, -1)},"stamp":${JSON.stringify(row.stamp)},"trail":${JSON.stringify(row.trail.filter(Boolean))}}` : 'null';
            const r = await call(`projects/${house}/chat`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: `{"base":${row.rev},"token":"${this.#token}","chat":${chat}}`}, 120_000);
            const said = await r.json().catch(() => ({})) as {rev?: number; missing?: Id[]; error?: {type?: string}};
            if (r.ok) {
                this.#late.delete(house);
                await this.#local.mark(house, said.rev!, row.stamp);
                return 'ok';
            }
            if (r.status === 409) {
                if (said.error?.type === 'running') return 'running';
                if (mended++ > 1 || !(await this.#mend(house))) return 'changed';
                continue;
            }
            if (r.status !== 424 || !said.missing) throw new Error(`the conversation: ${r.status}`);
            for (const id of said.missing) {
                try {
                    const up = await call(`assets/${id}`, {method: 'PUT', body: await it!.bytes.get(id)!()}, 600_000);
                    if (!up.ok) throw new Error(`${up.status}`);
                } catch (e) {
                    if (e instanceof Unreachable) throw e;
                    console.warn('assistant: a picture cannot be sent', e);
                    without.add(id);
                }
            }
        }
        return 'away';
    }
    async #there(house: Id, have: number): Promise<{rev: number; running: There; chat: Chat; by: string} | null> {
        const r = await call(`projects/${house}/chat`, {headers: {'x-have': String(have)}}, 60_000);
        if (!r.ok) return null;
        return {by: '', ...await r.json() as {rev: number; running: There; chat: Chat; by?: string}};
    }
    #unpack(chat: Chat): Promise<Kept | null> {
        return chat === null ? Promise.resolve(null) : this.#packer.unpack(chat, async id => {
            const a = await call(`assets/${id}`, {}, 600_000);
            return a.ok ? new Uint8Array(await a.arrayBuffer()) : null;
        });
    }
    /** Is what lies there only an earlier state of what is here? Then nothing was said there that is not known here. */
    async #goesOn(mine: State, there: {rev: number; chat: Chat}): Promise<boolean> {
        if (!mine.kept) return false;
        // the server had it, and has lost it: ended by somebody it would bear a number
        if (there.chat === null) return there.rev === 0 && mine.rev > 0;
        if (there.chat.stamp !== undefined) return there.chat.stamp === mine.stamp || mine.trail.includes(there.chat.stamp);
        // written by a page from before the states had names. What is packed first comes back as the same thing
        await this.#packer.pack(mine.kept);
        const said = (await this.#unpack(there.chat))!.said;
        return said.length < mine.kept.said.length && said.every((x, i) => x === mine.kept!.said[i]);
    }
    /** The number of the state here is out of date. Is that all? Then what is here goes on from the one there. */
    async #mend(house: Id): Promise<boolean> {
        const mine = await this.#local.peek(house), there = mine && await this.#there(house, -1);
        if (!there || !(await this.#goesOn(mine, there))) return false;
        await this.#local.rebase(house, there.rev);
        return true;
    }
    /**
     * Both sides are the same afterwards. `news`: what it is now, if the other side had gone on; `over`: words from here gave way to it, and are set aside;
     * `by`: whose state it is.
     */
    async meet(house: Id): Promise<{running: Running | null; news?: Kept | null; over?: boolean; by?: string} | null> {
        this.#left.delete(house);
        const met = await this.#queue(async () => {
            if (!this.has(house)) return null;
            this.#at(house);
            const row = await this.#local.peek(house), have = row?.rev ?? 0, there = await this.#there(house, have);
            if (!there) return null;
            const running = there.running && !this.#token.startsWith(`${there.running.page}.`) ? {by: there.running.by.name, kind: there.running.kind} : null;
            const send = (): {running: Running | null; send: boolean} => ({running, send: !running});
            if (there.rev === have) return row?.waits ? send() : {running};
            if (row && await this.#goesOn(row, there)) {
                await this.#local.rebase(house, there.rev);
                return send();
            }
            if (row?.kept) await this.#packer.pack(row.kept);
            const news = await this.#unpack(there.chat), {stamp = '', trail = []} = there.chat ?? {};
            // something was said here while it was fetched
            const now = await this.#local.peek(house);
            // what is there was made from what is here; one without names at least begins with it
            const known = !now?.waits || !now.kept || trail.includes(now.stamp) || (!stamp && news !== null && now.kept.said.every((x, i) => x === news.said[i]));
            await this.#local.take(house, {kept: news, rev: there.rev, stamp, trail}, !known);
            this.#late.delete(house);
            return {running, news, over: !known, by: there.by};
        }, null);
        if (met && 'send' in met && met.send) await this.push(house);
        return met;
    }
    /** Only one device lets the model answer. */
    hold(house: Id): Promise<Said> {
        return this.#queue(async () => {
            if (!this.has(house)) return 'away';
            for (let mended = false; ; mended = true) {
                const base = (await this.#local.peek(house))?.rev ?? 0;
                const r = await call(`projects/${house}/chat/hold`, {method: 'POST', body: JSON.stringify({token: this.#token, base, kind: kindOfDevice()})}, 10_000);
                if (r.ok) return 'ok';
                const said = await r.json().catch(() => ({})) as {error?: {type?: string}};
                if (r.status !== 409) return 'away';
                if (said.error?.type === 'running') return 'running';
                if (mended || !(await this.#mend(house))) return 'changed';
            }
        }, 'away');
    }
    /** Begun anew, on all devices. After what is on its way: else that would come back. Done as soon as it is gone here; the server is told after that. */
    clear(house: Id): Promise<void> {
        const here = this.#queue(() => this.#local.clear(house), undefined);
        void this.push(house);
        this.release(house);
        return here;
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

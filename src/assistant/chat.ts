// The conversation: what the person said, what came back, the steps in between, and the loop that carries them out.
import type {Editor} from '../app/editor.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {levelOf} from '../model/doc.ts';
import {knownOf, news, overview, said, selectionText, type Known} from './describe.ts';
import {systemText} from './knowledge.ts';
import type {Aside, Draft, Keeper, Kept, Unkept} from './keep.ts';
import {pictureOfSvg, type Photo} from './photos.ts';
import {HOLDS, ProviderError, type Content, type Dump, type Hearing, type Provider, type Result, type Session, type Trouble, type Usage} from './provider.ts';
import type {About, Library} from './others.ts';
import {firstWrite, MATTERS, recap, sizeOf, TAKEN_BACK, tokensOf, type Way} from './recap.ts';
import {Refs} from './refs.ts';
import {AGAIN, type Running, type Sharing} from './share.ts';
import {t} from '../i18n/index.ts';
import {knownServer} from '../io/server.ts';
import {TOOLS, useTool, type Photograph, type Workplace} from './tools.ts';

export type StepState = 'coming' | 'running' | 'done' | 'partly' | 'failed';
export type Piece =
    | {kind: 'text'; text: string}
    | {kind: 'note'; text: string}
    | {kind: 'step'; id: string; tool: string; /** the model's own words for it, if it has any */ summary: string; state: StepState; picture?: string; /** another house was looked at */ about?: About; /** how long it took (ms) */ ms?: number; /** the short names of what it made or changed */ names?: string[]};
/** `lost`: the page was thrown away in the middle of it; `spent`: it has cost as much as the person wants to be asked at */
export type End = 'done' | 'spent' | 'stopped' | 'cut' | 'full' | 'refused' | 'long' | 'lost' | Trouble;
/** nothing is wrong with what was said, only the way was blocked: it can go on from there */
const RESUMABLE: readonly (End | undefined)[] = ['lost', 'spent', 'limit', 'offline', 'nonet', 'server', 'line', 'login', 'rate', 'busy', 'key', 'credit'];
/** the way itself was blocked, not the account */
const NO_WAY: readonly End[] = ['offline', 'nonet', 'server', 'line', 'login', 'rate', 'busy'];

/** Roughly how much the page held, in numbers only: things in the house, photos and the assistant's pictures in the conversation, and megabytes. */
export interface Load { things: number; photos: number; pictures: number; /** of photos and pictures */ said: number; /** of the 3D view, on the graphics card */ view?: number }
/**
 * Where an answer broke off. `anew`: the page was loaded anew in the middle of it, and nobody had left or reloaded it. That is all that is known: a phone does
 * so when it is short of memory, but a browser that crashed looks the same. `left`: somebody did. Else what the way to the model said.
 */
export interface Break { at: number; why: 'anew' | 'left' | Trouble; /** was the page on the screen? A phone takes one in the background much sooner */ front?: boolean; load?: Load }
const BREAKS = 20;
/** every so often a page that answers writes down that it is still there: so much of its time can be missing when it is thrown away */
const SIGN = 3000;

export interface Mine {
    who: 'me';
    id: number;
    text: string;
    photos: {id: string; name: string; thumb: string}[];
    /** where several people talk about the same house */
    by?: string;
    /** from here on the model knows nothing of what stands above but this */
    begins?: {way: 'recap' | 'new'; text: string};
}
/** One request to the model. */
export interface Round extends Usage { /** when it began */ at: number; /** how long it took */ ms: number }
export interface Answer {
    who: 'it';
    id: number;
    pieces: Piece[];
    /** undefined while it is going on */
    end?: End;
    /** what the provider said, for the curious */
    detail?: string;
    /** steps in the house, and the document after the last one */
    steps: number;
    after: HomeDoc | null;
    undone: boolean;
    usage: Usage;
    /** missing in answers from before they were kept */
    rounds?: Round[];
    /** how long it took altogether, tools included, without the pauses where it was broken off (ms) */
    ms?: number;
    /** missing where nothing broke off, and in answers from before it was kept */
    breaks?: Break[];
    /** it had cost so much when the person last said it may go on (dollars) */
    granted?: number;
    /** so many pieces belong to turns the model knows it has finished */
    solid: number;
}
export type Entry = Mine | Answer;

/** more rounds than any house needs; it is there so that a model that goes in circles does not do it on the person's bill */
const ROUNDS = 60;

/** Which house is open: a conversation belongs to one. The session of `io` is it; `cameFrom`: the open house went on as a copy of that one. */
export interface Where { readonly projectId: Id; readonly cameFrom: Id | null; subscribe(fn: () => void): () => void }
const byDocument = ({store}: Editor): Where => ({
    get projectId() { return store.doc.id; }, cameFrom: null, subscribe: fn => store.subscribe(e => { if (e === 'doc') fn(); }),
});

/** What is kept over a reload. Documents are not in here, only what they are recognised by. */
interface Memory { entries: Entry[]; usage: Usage; count: number; refs: unknown; known: string; /** missing in older ones */ seen?: Known | null; after: string; session: Dump['head'] }
/** What the next message costs at least, whichever way it goes on, in dollars. */
export interface Weight { tokens: number; costs: Record<Way, number>; /** nothing of what was said is at hand any more: all of it is paid for anew */ cold: boolean }
/** Going on with all of it is dear, because it was left for so long or another model is set; or the person has asked for the choice. */
export interface Pause extends Weight { why: 'time' | 'model' | 'asked' }
/** Is it the same house as before the reload? */
function mark(doc: HomeDoc | null): string {
    if (!doc) return '';
    // the order of the names inside may be another one after the way over the server
    const s = JSON.stringify(doc, (_, v: unknown) => (typeof v === 'object' && v !== null && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).toSorted(([a], [b]) => (a < b ? -1 : 1))) : v));
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
    return `${s.length}:${h}`;
}
/** A conversation that was ended here, as it was: it can be had back until something new is said, as long as the page is there. */
interface Ended { house: Id; entries: Entry[]; usage: Usage; count: number; refs: Refs; known: HomeDoc | null; session: Session | null; photos: [string, Photo][]; /** it is gone from this browser's database */ cleared: Promise<void> }
const NOTHING: Usage = {in: 0, out: 0, read: 0, write: 0};
const both = (a?: number, b?: number): number | undefined => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));
function sum(a: Usage, b: Usage): Usage {
    const long = both(a.long, b.long), usd = both(a.usd, b.usd);
    return {in: a.in + b.in, out: a.out + b.out, read: a.read + b.read, write: a.write + b.write, ...(long === undefined ? {} : {long}), ...(usd === undefined ? {} : {usd})};
}

/**
 * What this page is answering, for the case that the phone throws it away in the middle: it takes the memory of a page that needs much, and loads it anew
 * without a word. Whoever left or reloaded the page themselves has not lost anything unawares; that is told by `pagehide`, which does not come then.
 */
export interface Going { read(): Broken | null; write(b: Broken | null): void }
interface Broken { house: Id; id: number; at: number; /** so many times it has gone on by itself */ times: number; /** how long it had taken by then */ ms?: number; front?: boolean; load?: Load; /** the person has left or reloaded the page */ left?: true }
/** After so long somebody else may have gone on, or nobody is waiting any more; and a page that is thrown away once more is left alone: going on may be what it dies of. */
const SOON = 600_000, TIMES = 1;
const inPage = (): Going => {
    // a page that is left is told so before it is told that nobody sees it: what it writes down after that is not the last word
    let gone = false;
    const KEY = 'sh.answering', going: Going = {
        read() {
            try {
                return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Broken | null;
            } catch {
                return null;
            }
        },
        write(b) {
            if (gone) return;
            try {
                if (b) sessionStorage.setItem(KEY, JSON.stringify(b));
                else sessionStorage.removeItem(KEY);
            } catch { /* then it waits for a tap, as before */ }
        },
    };
    // kept in memory for the way back it is still going on
    if (typeof window !== 'undefined') {
        addEventListener('pagehide', e => {
            const b = e.persisted ? null : going.read();
            if (b) going.write({...b, left: true});
            gone = !e.persisted;
        });
    }
    return going;
};

export class Chat {
    entries: Entry[] = [];
    usage: Usage = NOTHING;
    readonly photos = new Map<string, Photo>();
    /** what is being written and has not been sent */
    draft: Draft = {text: '', photos: []};
    #keeper: Keeper | null;
    #editor: Editor;
    #provider: Provider;
    #photograph: Photograph;
    #session: Session | null = null;
    #refs = new Refs();
    #running: AbortController | null = null;
    #count = 0;
    /** the house as the model knows it */
    #known: HomeDoc | null = null;
    /** the same, line by line: this is there after a reload too. null: it has not been told anything yet */
    #seen: Known | null = null;
    #cold: ReturnType<typeof setTimeout> | undefined;
    /** the way that is taken when the person just goes on writing */
    way: Way = 'recap';
    /** the person wants to choose, although nothing makes it necessary */
    #wanted = false;
    /** An answer stops and asks when it has cost so much (dollars); 0: never. */
    readonly #ask: () => number;
    #where: Where;
    /** the house this conversation is about */
    #house: Id;
    #ending: Promise<void> | null = null;
    /** from one house to the next */
    #moving: Promise<void> | null = null;
    #woken = false;
    readonly #sharing: Sharing | null;
    readonly #library: Library | null;
    /** another device lets the model answer just now */
    elsewhere: Running | null = null;
    #ended: Ended | null = null;
    /** ended on another device: by whom, '' when nobody knows */
    endedBy: string | null = null;
    /** the conversation is being asked for */
    #asking = false;
    /** What is not kept although it was tried; `server`: it is in this browser, but does not get to the server. */
    unkept: Unkept | 'server' | null = null;
    /** so many states are on their way: what is not kept yet may be in a moment */
    #sending = 0;
    /** another state of this conversation, which had to give way */
    aside: Aside | null = null;
    #again: ReturnType<typeof setInterval> | undefined;
    #meeting: Promise<void> | null = null;
    #listeners = new Set<() => void>();
    #off: () => void;
    readonly #going: Going;
    #times = 0;
    /** while an answer is given: writes down how long it has taken so far */
    #clock: (() => void) | null = null;
    /** what the 3D view holds (MB), if somebody can say it */
    viewLoad: (() => number) | null = null;
    /** the page may have died of its start: nothing goes on by itself, until somebody asks for something */
    quiet = false;

    constructor(editor: Editor, provider: Provider, photograph: Photograph, keeper: Keeper | null = null, where: Where | null = null, sharing: Sharing | null = null, library: Library | null = null, ask: () => number = () => 0, going: Going = inPage()) {
        this.#going = going;
        this.#library = library;
        this.#ask = ask;
        this.#keeper = keeper;
        this.#editor = editor;
        this.#provider = provider;
        this.#photograph = photograph;
        this.#where = where ?? byDocument(editor);
        this.#house = this.#where.projectId;
        this.#sharing = sharing;
        const offs = [keeper?.subscribe?.(found => {
            this.#judge();
            // it could not be read when the house was opened
            if (found && this.#woken && !this.entries.length && !this.#running) void this.#load();
        }) ?? (() => undefined), sharing?.subscribe(house => { if (house === null || house === this.#house) void this.#meet(); }) ?? (() => undefined), this.#where.subscribe(() => this.#look()), editor.store.subscribe(e => {
            if (e === 'doc' || e === 'history') this.#tell();
        })];
        this.#off = () => {
            clearTimeout(this.#cold);
            offs.forEach(f => f());
        };
    }
    /** Another house has its own conversation. An answer that is going on is stopped cleanly, and can be gone on with where it belongs. */
    #look(): void {
        const {projectId, cameFrom} = this.#where;
        if (projectId === this.#house || this.#moving) return;
        if (cameFrom === this.#house) {
            this.#house = projectId;
            void this.#keep();
            if (this.#running) this.#sharing?.release(cameFrom);
            return this.#sharing?.leave(cameFrom);
        }
        const go = async (): Promise<void> => {
            this.stop();
            await this.#ending;
            this.#empty();
            if (this.#woken) await this.#load();
        };
        // at once when nothing is going on: nobody shall see what was said about the other one
        if (!this.#running) this.#empty();
        this.#moving = go().finally(() => {
            this.#moving = null;
            this.#look();
            this.#tell();
        });
    }
    /** Whoever looks shall know when something is not kept, but not of every moment that passes by itself. */
    #judge(): void {
        const now = this.#keeper?.unkept?.(this.#house) ?? (this.#sharing?.late(this.#house) && this.entries.length ? 'server' as const : null);
        if (now === this.unkept || (now && this.#sending)) return;
        this.unkept = now;
        this.#tell();
    }
    /** Writes and sends at once what is not kept. */
    async keepNow(): Promise<void> {
        const house = this.#house;
        await this.#keeper?.retry?.();
        await this.#sharing?.push(house);
        this.#judge();
    }
    async #lookAside(): Promise<void> {
        const house = this.#house, aside = await this.#keeper?.aside?.(house) ?? null;
        if (house !== this.#house || aside?.id === this.aside?.id) return;
        this.aside = aside;
        this.#tell();
    }
    /** The conversation that had to give way takes the place of this one, on all devices; this one is set aside in turn. */
    async swap(): Promise<void> {
        const {aside} = this, house = this.#house;
        if (!aside || this.busy || this.elsewhere) return;
        const kept = await this.#keeper?.swap?.(house, aside.id);
        if (kept && house === this.#house && !this.#running) {
            this.#ended = null;
            this.#empty();
            this.#show(kept);
            void this.#keep();
        }
        await this.#lookAside();
    }
    async forgetAside(): Promise<void> {
        if (this.aside) await this.#keeper?.forget?.(this.aside.id);
        await this.#lookAside();
    }
    #empty(): void {
        if (this.#house !== this.#where.projectId) {
            this.aside = null;
            this.unkept = null;
        }
        this.#house = this.#where.projectId;
        this.#session = null;
        this.#refs = new Refs();
        this.#known = null;
        this.#seen = null;
        this.way = 'recap';
        this.#wanted = false;
        clearTimeout(this.#cold);
        this.#count = 0;
        this.elsewhere = null;
        this.endedBy = null;
        this.entries = [];
        this.usage = NOTHING;
        this.photos.clear();
        this.#tell();
    }
    /** Goes on where the page was left. */
    async wake(): Promise<void> {
        this.#woken = true;
        await this.#moving;
        const broken = this.#going.read();
        await this.#load();
        if (!broken) return;
        this.#explain(broken);
        await this.#goOn(broken);
    }
    /** Keeps with the answer what is known of why it broke off, so that it can be told from a lost network later. */
    #explain(b: Broken): void {
        const last = this.entries.at(-1);
        if (b.house !== this.#house) return;
        // told once, whatever becomes of it
        this.#going.write(null);
        if (last?.who !== 'it' || last.id !== b.id || last.end !== 'lost') return;
        // the last words of the page are younger than what was kept after its last step
        last.ms = Math.max(last.ms ?? 0, b.ms ?? 0);
        this.#broke(last, {at: b.at, why: b.left ? 'left' : 'anew', ...(b.front === undefined ? {} : {front: b.front}), ...(b.load ? {load: b.load} : {})});
        void this.#keep();
        this.#tell();
    }
    #broke(a: Answer, b: Break): void {
        a.breaks = [...a.breaks ?? [], b].slice(-BREAKS);
    }
    /** Numbers only: nothing of what was said, and no names. */
    #weigh(): Load {
        let said = 0, pictures = 0;
        for (const p of this.photos.values()) said += p.data.length;
        for (const e of this.entries) if (e.who === 'it') for (const p of e.pieces) {
            if (p.kind !== 'step' || !p.picture) continue;
            pictures++;
            said += p.picture.length;
        }
        const view = this.viewLoad?.();
        return {things: Object.keys(this.#editor.store.doc.items).length, photos: this.photos.size, pictures, said: Math.round(said / 1e6), ...(view === undefined ? {} : {view: Math.round(view)})};
    }
    /** The page was thrown away while an answer was given: it goes on, as nobody has stopped it. */
    async #goOn(b: Broken | null): Promise<void> {
        const last = this.entries.at(-1);
        if (!b || b.left || this.quiet || b.house !== this.#house || b.times >= TIMES || Date.now() - b.at > SOON || last?.who !== 'it' || last.id !== b.id || last.end !== 'lost') return;
        this.#times = b.times + 1;
        await this.resume(last);
        this.#times = 0;
    }
    async #load(): Promise<void> {
        const house = this.#house, found = await this.#keeper?.load(house, this.#editor.store.doc.id);
        if (!found || house !== this.#house) return;
        // whoever was quicker than the database keeps what they have written
        if (found.draft && !this.draft.text && !this.draft.photos.length) this.draft = found.draft;
        if (found.kept && !this.entries.length) this.#show(found.kept);
        this.#tell();
        void this.#lookAside();
        this.#judge();
        await this.#meet();
    }
    #show(kept: Kept): void {
        const m = kept.head as Memory, doc = this.#editor.store.doc;
        {
            const now = mark(doc);
            this.entries = m.entries;
            this.usage = m.usage;
            this.#count = m.count;
            this.#refs = Refs.from(m.refs);
            this.#known = m.known === now ? doc : null;
            this.#seen = m.seen ?? null;
            for (const p of kept.photos) this.photos.set(p.id, p);
            this.#session = this.#provider.open({system: '', tools: []}, {head: m.session, said: kept.said});
            const {price} = this.#session, priced = (u: Usage): Usage => (u.usd === undefined && u.out ? {...u, usd: price(u)} : u);
            this.usage = priced(this.usage);
            for (const e of this.entries) if (e.who === 'it') e.usage = priced(e.usage);
            const last = this.entries.at(-1);
            if (last?.who === 'it') {
                if (m.after && m.after === now) last.after = doc;
                if (!last.end && !this.elsewhere) this.#close(last, 'lost');
            }
        }
        this.#wait();
    }
    /** The moment from which going on is dear comes by itself, while the page is open. */
    #wait(): void {
        clearTimeout(this.#cold);
        const rest = this.#lastAsked + HOLDS - Date.now();
        if (rest > 0) this.#cold = setTimeout(() => this.#tell(), rest);
    }
    /** when the model was asked last; 0: long ago, or nobody has kept it */
    get #lastAsked(): number {
        for (const e of this.entries.toReversed()) if (e.who === 'it' && e.rounds?.length) return e.rounds.at(-1)!.at;
        return 0;
    }
    /** How much the model has before it, in tokens. */
    get size(): number {
        return this.#session ? sizeOf(this.entries, this.#session.rounds()) : 0;
    }
    #weighed: {answer: Answer; doc: HomeDoc; tokens: number; fresh: number; recap: number} | null = null;
    /** null: nothing has been said that would weigh anything, or an answer is going on. */
    get weight(): Weight | null {
        const session = this.#session, last = this.entries.at(-1), {doc, levelId} = this.#editor.store;
        if (!session || last?.who !== 'it' || !last.end || last.end === 'full' || this.busy || this.elsewhere) return null;
        // it is asked at every stroke of a key
        if (this.#weighed?.answer !== last || this.#weighed.doc !== doc) {
            this.#weighed = {answer: last, doc, tokens: this.size, fresh: tokensOf(systemText().length + JSON.stringify(TOOLS).length + overview(doc, this.#refs, levelId).length), recap: tokensOf(this.#recap().length)};
        }
        const {tokens, fresh, recap} = this.#weighed, cold = session.switched || Date.now() - this.#lastAsked >= HOLDS;
        const cost = (n: number): number => session.price(firstWrite(n), true);
        return {tokens, cold, costs: {all: cold ? cost(tokens) : session.price({in: 0, out: 0, read: 3 * tokens, write: 0}, true), new: cost(fresh), recap: cost(fresh + recap)}};
    }
    /** Is a choice due before the next message? null: no, it just goes on. */
    get pause(): Pause | null {
        const w = this.weight;
        if (!w || !w.tokens) return null;
        if (this.#wanted) return {...w, why: 'asked'};
        return w.cold && w.costs.all - w.costs.recap >= MATTERS ? {...w, why: Date.now() - this.#lastAsked >= HOLDS ? 'time' : 'model'} : null;
    }
    /** Puts the choice before the person with this way chosen; `all`: they do not want it any more. */
    choose(way: Way): void {
        this.way = way === 'all' && this.#wanted ? 'recap' : way;
        this.#wanted = way !== 'all';
        this.#tell();
    }
    #recap(): string {
        return recap(this.entries, this.#editor.store.doc.notes?.length);
    }
    /** What was said on other devices comes here, and the other way round. Not while an answer is given here: then this is the place where it goes on. */
    #meet(): Promise<void> {
        const share = this.#sharing;
        if (!share || !this.#woken) return Promise.resolve();
        // what is heard while it is being fetched is asked for once more
        if (this.#meeting) {
            this.#once = true;
            return this.#meeting;
        }
        const once = async (): Promise<void> => {
            this.#once = false;
            if (this.#running) return;
            const house = this.#house, r = await share.meet(house);
            if (!r || house !== this.#house || this.#running) return;
            this.elsewhere = r.running;
            if (r.news !== undefined) {
                const running = r.running, talked = this.entries.length > 0;
                this.#empty();
                this.elsewhere = running;
                if (r.news) this.#show(r.news);
                else if (talked) this.endedBy = r.by ?? '';
                if (r.over && r.news) this.#editor.notify(t('ai.over'));
            }
            const last = this.entries.at(-1);
            if (last?.who === 'it' && !last.end && !this.elsewhere) this.#close(last, 'lost');
            this.#tell();
            if (r.over) void this.#lookAside();
            this.#judge();
        };
        const all = async (): Promise<void> => {
            do await once(); while (this.#once);
        };
        return this.#meeting = all().finally(() => (this.#meeting = null));
    }
    /** Before the model is asked: only one device at a time, and with all that was said before. */
    async #claim(): Promise<boolean> {
        const share = this.#sharing, house = this.#house;
        if (!share?.has(house)) return true;
        this.#asking = true;
        this.#tell();
        try {
            for (let i = 0; i < 4; i++) {
                const r = await share.hold(house);
                if (house !== this.#house) return false;
                if (r === 'ok' || r === 'away') return true;
                await this.#meeting;
                await this.#meet();
                if (r === 'running' && this.elsewhere) return false;
            }
            this.#editor.notify(t('ai.unreached'), 'error');
            return false;
        } finally {
            this.#asking = false;
            this.#tell();
        }
    }
    /** Somebody else has gone on, because nothing was heard from here for too long. */
    #yield(): void {
        this.#taken = true;
        this.stop();
    }
    #taken = false;
    #once = false;
    keepDraft(): void {
        void this.#keeper?.draft({...this.draft});
    }
    async #keep(): Promise<void> {
        if (!this.#keeper || !this.#session) return;
        this.#clock?.();
        const {head, said: words} = this.#session.dump(), last = this.entries.at(-1);
        const memory: Memory = {
            usage: this.usage, count: this.#count, refs: this.#refs.dump(), known: mark(this.#known), seen: this.#known ? knownOf(this.#known, this.#refs) : this.#seen, after: mark(last?.who === 'it' ? last.after : null), session: head,
            entries: this.entries.map(e => (e.who === 'it' ? {...e, after: null, pieces: e.pieces.map(p => ({...p}))} : e)),
        };
        const house = this.#house;
        const kept = {head: memory, said: [...words], photos: [...this.photos.values()]};
        this.#sending++;
        let r: Awaited<ReturnType<Sharing['push']>> | undefined;
        try {
            await this.#keeper.save(house, kept);
            r = await this.#sharing?.push(house);
        } finally {
            this.#sending--;
            this.#judge();
        }
        if (r !== 'changed' && r !== 'running') return;
        if (house === this.#house && this.#running) this.#yield();
        else void this.#meet();
    }
    /** photo1, photo2, …: the model calls them by these names, so none is given twice */
    nextPhoto(): string {
        let n = 0;
        for (const p of [...this.photos.values(), ...this.draft.photos]) n = Math.max(n, Number(p.id.slice(5)) || 0);
        return `photo${n + 1}`;
    }
    dispose(): void {
        this.stop();
        this.#off();
    }
    subscribe(fn: () => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    #tell(): void {
        for (const fn of this.#listeners) fn();
    }

    get busy(): boolean {
        return this.#running !== null || this.#asking;
    }
    stop(): void {
        this.#running?.abort();
    }
    /** A new conversation about this house. The one until now is gone everywhere, but can be had back here (`bringBack`). */
    reset(): void {
        if (this.elsewhere) return;
        this.stop();
        const house = this.#house, was = {house, entries: this.entries, usage: this.usage, count: this.#count, refs: this.#refs, known: this.#known, session: this.#session, photos: [...this.photos]};
        const cleared = (this.#sharing ? this.#sharing.clear(house) : this.#keeper?.clear(house)) ?? Promise.resolve();
        this.#ended = was.entries.length ? {...was, cleared} : null;
        this.#running = null;
        this.#empty();
    }
    /** Was a conversation about this house ended here a moment ago? */
    get canBringBack(): boolean {
        return this.#ended?.house === this.#house && !this.entries.length && !this.elsewhere && !this.busy;
    }
    /** The conversation that was ended goes on as if nothing had been, on all devices. */
    async bringBack(): Promise<void> {
        const was = this.#ended;
        // an answer that was stopped with it has to come to its end first
        await this.#ending;
        if (!was || was !== this.#ended || !this.canBringBack) return;
        this.#ended = null;
        this.endedBy = null;
        this.entries = was.entries;
        this.usage = was.usage;
        this.#count = was.count;
        this.#refs = was.refs;
        this.#known = was.known;
        this.#session = was.session;
        for (const [id, p] of was.photos) this.photos.set(id, p);
        this.#wait();
        this.#tell();
        await was.cleared;
        if (this.#session === was.session) void this.#keep();
    }

    /** The steps of an answer can be taken back together as long as nothing else has happened since. */
    canUndo(a: Answer): boolean {
        return a.end !== undefined && a.steps > 0 && !a.undone && a.after === this.#editor.store.doc && this.#editor.store.canUndo && !this.#editor.store.busy;
    }
    undo(a: Answer): void {
        if (!this.canUndo(a)) return;
        for (let i = 0; i < a.steps && this.#editor.store.canUndo; i++) this.#editor.store.undo();
        a.undone = true;
        void this.#keep();
        this.#tell();
    }

    /** `way`: how to go on where a choice is due (`pause`); by default as chosen before. */
    async send(text: string, photos: readonly Photo[] = [], way: Way = this.way): Promise<void> {
        if (this.#moving) await this.#moving;
        if (this.busy || this.elsewhere || (this.#sharing && !(await this.#claim()))) return;
        this.#ended = null;
        this.endedBy = null;
        photos = this.#named(photos);
        const answer: Answer = {who: 'it', id: ++this.#count, pieces: [], steps: 0, after: null, undone: false, usage: NOTHING, solid: 0};
        // another device may have gone on in the meantime, and then there is nothing to choose any more
        const was = this.#session, knew = this.#known, seen = this.#seen, begins = way !== 'all' && this.pause ? {way, text: way === 'recap' ? this.#recap() : ''} : undefined;
        this.way = 'recap';
        this.#wanted = false;
        const mine: Mine = {who: 'me', id: ++this.#count, text, photos: photos.map(({id, name, thumb}) => ({id, name, thumb})), ...(this.#sharing && knownServer()?.user?.name ? {by: knownServer()!.user!.name} : {}), ...(begins ? {begins} : {})};
        this.entries = [...this.entries, mine, answer];
        for (const p of photos) this.photos.set(p.id, p);
        const opening = {system: systemText(), tools: TOOLS};
        if (begins) {
            this.#session = this.#provider.open(opening);
            this.#known = this.#seen = null;
        }
        const session = this.#session ??= this.#provider.open(opening), from = session.mark();
        // another model or thoroughness was set in the meantime
        if (session.switched) session.adopt();
        this.draft = {text: '', photos: []};
        session.say(this.#words(text, photos, begins));
        const run = this.#run(session, answer);
        // after the conversation: at every moment the words are in one place or the other
        this.keepDraft();
        await run;
        // what was not answered is not dragged along: it would be refused again with every word that follows
        if (!TAKEN_BACK.includes(answer.end) || this.#session !== session) return;
        session.back(from);
        // what was changed in the part that is forgotten is told as news
        this.#known = knew;
        this.#seen = seen;
        // nobody has answered to the new beginning: the old conversation is still the one
        if (begins) {
            this.#session = was;
            delete mine.begins;
        }
        if (!this.draft.text && !this.draft.photos.length) {
            this.draft = {text, photos: [...photos]};
            this.keepDraft();
        }
        void this.#keep();
        this.#tell();
    }

    /** What was picked while another conversation was open may have a name this one has given already. */
    #named(photos: readonly Photo[]): readonly Photo[] {
        if (!photos.some(p => this.photos.has(p.id))) return photos;
        let n = Math.max(0, ...[...this.photos.keys()].map(id => Number(id.slice(5)) || 0));
        return photos.map(p => ({...p, id: `photo${++n}`}));
    }

    canResume(a: Answer): boolean {
        return !this.busy && !this.elsewhere && a === this.entries.at(-1) && RESUMABLE.includes(a.end);
    }
    /** The same answer, from where the way was blocked. */
    async resume(a: Answer): Promise<void> {
        if (!this.canResume(a)) return;
        if (this.#sharing) {
            if (!(await this.#claim())) return;
            // what is there now may have come from the other device
            const last = this.entries.at(-1);
            if (last?.who !== 'it' || !this.canResume(last)) return this.#sharing.release(this.#house);
            a = last;
        }
        const session = this.#session;
        if (!session) return;
        // with a house that is not as the model knows it, it has to look first: a step may have been taken whose result it never got
        if (this.#known !== this.#editor.store.doc) {
            session.say([{kind: 'text', text: '<state>\nThe connection broke while you were working. The house may contain more than you were told. Use read_house, then go on where you were.\n</state>'}]);
            this.#known = this.#editor.store.doc;
        }
        if (a.end === 'spent') a.granted = a.usage.usd ?? 0;
        else if (a.end && NO_WAY.includes(a.end)) this.#broke(a, {at: Date.now(), why: a.end as Trouble});
        delete a.end;
        delete a.detail;
        await this.#run(session, a);
    }

    get #here(): boolean {
        const {projectId, cameFrom} = this.#where;
        return projectId === this.#house || cameFrom === this.#house;
    }
    #place(): Workplace {
        return {editor: this.#editor, refs: this.#refs, levelId: this.#editor.store.levelId, photos: this.photos, photograph: this.#photograph, draw: pictureOfSvg, library: this.#library, still: () => this.#here};
    }
    /** What is left hanging is no longer going on. */
    #close(a: Answer, end: End): void {
        a.end = end;
        // what broke off in the middle will be said again; what was built stands
        if (RESUMABLE.includes(end)) a.pieces = a.pieces.filter((p, i) => i < a.solid || (p.kind === 'step' && (p.state === 'done' || p.state === 'partly')));
        for (const p of a.pieces) if (p.kind === 'step' && (p.state === 'coming' || p.state === 'running')) p.state = 'failed';
    }
    #run(session: Session, answer: Answer): Promise<void> {
        return this.#ending = this.#answer(session, answer);
    }
    async #answer(session: Session, answer: Answer): Promise<void> {
        const run = this.#running = new AbortController(), began = Date.now();
        let end: End;
        const house = this.#house;
        this.#taken = false;
        this.quiet = false;
        // it may be the second stretch of an answer
        const before = answer.ms ?? 0, clock = (): number => (answer.ms = before + Date.now() - began);
        const front = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden';
        const times = this.#times, here = (): void => {
            if (this.#running === run) this.#going.write({house, id: answer.id, at: Date.now(), times, ms: clock(), front: front(), load: this.#weigh()});
        };
        this.#times = 0;
        this.#clock = clock;
        here();
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', here, {signal: run.signal});
        const beat = setInterval(here, SIGN);
        clearInterval(this.#again);
        const again = this.#sharing && setInterval(() => void this.#sharing!.hold(this.#house).then(r => { if (this.#running === run && (r === 'changed' || r === 'running')) this.#yield(); }), AGAIN);
        if (again) this.#again = again;
        void this.#keep();
        this.#tell();
        try {
            end = await this.#loop(session, {...this.#place(), signal: run.signal}, answer, run.signal);
        } catch (e) {
            if (run.signal.aborted) end = 'stopped';
            else {
                end = e instanceof ProviderError ? e.why : 'other';
                answer.detail = e instanceof Error ? e.message : String(e);
                if (!(e instanceof ProviderError)) console.error('assistant', e);
            }
        }
        if (again) clearInterval(again);
        clearInterval(beat);
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', here);
        clock();
        if (this.#clock === clock) this.#clock = null;
        if (this.#running === run) this.#going.write(null);
        // the house was left, not the answer: it can go on when somebody comes back
        if (end === 'stopped' && (this.#taken || !this.#here)) end = 'lost';
        this.#close(answer, end);
        this.#wait();
        // another conversation has begun meanwhile: this one is not kept any more
        if (this.#running !== run) return;
        this.#running = null;
        if (this.#taken) return this.#meet();
        void this.#keep().then(() => this.#sharing?.release(house));
        this.#tell();
    }

    /** What the person says, with what they see while they say it. */
    #words(text: string, photos: readonly Photo[], begins?: Mine['begins']): Content[] {
        const {store} = this.#editor, doc = store.doc, out: Content[] = [];
        if (begins?.way === 'recap') {
            const there = [...this.photos.keys()].filter(id => !photos.some(p => p.id === id));
            out.push({kind: 'text', text: `<recap>\nThis conversation was left for a while and goes on now. Here is what was said, without the pictures, the results of your tools and your thoughts. What the person asked for, decided and corrected still holds. For the house only the state below counts: it is as it is now.${there.length ? ` The photos (${there.join(', ')}) are still there: look at one again with zoom_photo when it matters (x 0, y 0, w 1, h 1 is all of it).` : ''}\n\n${begins.text}\n</recap>`});
        }
        for (const p of photos) {
            out.push({kind: 'text', text: `${p.id} ${said(p.name)}${p.kind === 'picture' ? ` ${p.width}×${p.height}` : ' (PDF)'}:`});
            out.push(p.kind === 'pdf' ? {kind: 'pdf', data: p.data, name: p.id} : {kind: 'picture', data: p.data});
        }
        const state: string[] = [];
        if (this.#known !== doc) {
            const seen = this.#known ? knownOf(this.#known, this.#refs) : this.#seen, since = seen && news(doc, this.#refs, seen);
            if (since === null) state.push(...(seen ? ['The house has changed a lot since your last step. This is how it is now:'] : []), overview(doc, this.#refs, store.levelId));
            else if (since) state.push(`The person has changed the house since your last step. This is different now, everything else is as you know it:\n${since}`);
        }
        const level = levelOf(doc, store.levelId);
        state.push(`On the screen: storey ${this.#refs.name('level', store.levelId)} ${said(level?.name ?? '')}.`);
        if (store.selection.length) state.push(`Selected ("this"): ${selectionText(doc, this.#refs, store.selection)}.`);
        this.#known = doc;
        out.push({kind: 'text', text: `<state>\n${state.join('\n')}\n</state>`});
        out.push({kind: 'text', text: text.trim() || 'Build what is in the pictures.'});
        return out;
    }

    async #loop(session: Session, place: Workplace, answer: Answer, signal: AbortSignal): Promise<End> {
        for (let round = 0; round < ROUNDS; round++) {
            // only before a request: what has been asked for is paid for, so it is heard to its end
            if (this.#ask() > 0 && (answer.usage.usd ?? 0) - (answer.granted ?? 0) >= this.#ask()) return 'spent';
            const from = answer.pieces.length, at = Date.now(), turn = await session.turn(this.#hearing(answer, from, signal), signal);
            (answer.rounds ??= []).push({at, ms: Date.now() - at, ...turn.usage});
            answer.usage = sum(answer.usage, turn.usage);
            this.usage = sum(this.usage, turn.usage);
            this.#tell();
            if (turn.stop === 'refused' || turn.stop === 'full' || turn.stop === 'done') return turn.stop;
            if (!turn.calls.length) return 'cut';
            const results: Result[] = [];
            for (const c of turn.calls) {
                const step = answer.pieces.find(p => p.kind === 'step' && p.id === c.id) as Extract<Piece, {kind: 'step'}> | undefined;
                const say = (state: StepState): void => {
                    if (step) step.state = state;
                    this.#tell();
                };
                // every call gets its answer, also the ones that are not carried out any more: without it the conversation could not go on
                if (signal.aborted || turn.stop === 'cut') {
                    results.push({id: c.id, failed: true, content: [{kind: 'text', text: signal.aborted ? 'Not done: the person has stopped you.' : 'Not done: this was cut off because it was too long. Ask for less at once.'}]});
                    say('failed');
                    continue;
                }
                say('running');
                // so that the row is on the screen before the work begins
                await new Promise(go => setTimeout(go, 0));
                try {
                    const before = this.#editor.store.doc, began = Date.now(), done = await useTool(c.name, c.input, place);
                    if (step) step.ms = Date.now() - began;
                    if (done.made) {
                        // the person has done something in between: then the steps are no longer in one row
                        answer.steps = answer.after && answer.after !== before ? 1 : answer.steps + 1;
                        answer.after = this.#known = done.made;
                    }
                    if (step && done.names?.length) step.names = done.names;
                    if (step && done.picture) step.picture = done.picture;
                    if (step && done.about) step.about = done.about;
                    else if (step) delete step.about;
                    // a picture of another house would mislead it
                    if (!done.made && !this.#here) throw new Error('another house has been opened');
                    results.push({id: c.id, failed: done.failed, content: done.content});
                    say(done.failed ? 'failed' : done.partly ? 'partly' : 'done');
                } catch (e) {
                    console.error('assistant: tool failed', c.name, e);
                    results.push({id: c.id, failed: true, content: [{kind: 'text', text: 'the program could not do this'}]});
                    say('failed');
                }
            }
            session.answer(results);
            answer.solid = answer.pieces.length;
            void this.#keep();
            if (signal.aborted) return 'stopped';
        }
        return 'long';
    }

    #hearing(answer: Answer, from: number, signal: AbortSignal): Hearing {
        const add = (p: Piece): void => void answer.pieces.push(p);
        const heard = (): boolean => !signal.aborted;
        return {
            text: delta => {
                if (!heard()) return;
                const last = answer.pieces.at(-1);
                if (last?.kind === 'text' && answer.pieces.length > from) last.text += delta;
                else add({kind: 'text', text: delta});
                this.#tell();
            },
            note: text => {
                if (!heard()) return;
                add({kind: 'note', text});
                this.#tell();
            },
            call: (id, name, soFar) => {
                if (!heard()) return;
                const known = answer.pieces.find(p => p.kind === 'step' && p.id === id) as Extract<Piece, {kind: 'step'}> | undefined;
                const {summary, house} = (soFar ?? {}) as {summary?: unknown; house?: unknown}, words = typeof summary === 'string' ? summary : '';
                const about: {about?: About} = typeof house === 'string' && house ? {about: {what: 'going'}} : {};
                if (!known) add({kind: 'step', id, tool: name, summary: words, state: 'coming', ...about});
                else if (known.summary === words && Boolean(known.about) === Boolean(about.about)) return;
                else Object.assign(known, {summary: words}, about);
                this.#tell();
            },
            again: () => {
                answer.pieces.length = from;
                this.#broke(answer, {at: Date.now(), why: 'line'});
                this.#tell();
            },
        };
    }
}

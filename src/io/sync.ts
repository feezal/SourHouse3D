// The houses on the optional server. The browser's database stays the place where one works, also without a connection; the server has the
// copy all devices share. The rules:
//  - what was saved here goes there within a second or two, and names the state it was made from. A state nobody has seen is never replaced;
//  - what is new there comes here as soon as nothing is being done here: no unsaved change, no drag, no answer of the assistant;
//  - when both have changed, both stay: the state of the server keeps its place, what was made here goes on as a copy with a name that says so;
//  - without a connection everything goes on, and is caught up with later.
import type {Editor} from '../app/editor.ts';
import {fmtWhen, t} from '../i18n/index.ts';
import {newId} from '../model/doc.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {getAsset, loadAssets, putBytes} from './assets.ts';
import {sameName, tellApart} from './names.ts';
import {listProjects, loadProject, markSent, projectInfo, sent, takeOver, type FromServer, type ProjectInfo} from './db.ts';
import {call, findServer, kindOfDevice, knownServer, onServer, thisDevice, Unreachable, type Person} from './server.ts';
import type {Session} from './session.ts';
import {HomeError, readHome} from './validate.ts';

/** a house as the server lists it */
export interface Remote { id: Id; name: string; rev: number; stamp: string; at: number; saved: number; kind: string; by: Person; owner: Person; created: number;
    /** the sort of device it was begun on */
    from?: string;
    /** there is a conversation about it */
    talk?: boolean;
    deleted?: {at: number; by: Person} }
/** a house, wherever it lies */
export interface House { id: Id; name: string; saved: number; created: number;
    /** names the very state */
    key: string;
    /** who changed it last, and on what sort of device; '' = nobody knows */
    by: string; kind: string; from: string; owner: string; talk: boolean;
    /** it is in this browser */
    here: boolean }
/** Which of these houses to go on with? `names`: of those this device brought along when it met the server */
export interface Question { ids: Id[]; names: string[] | null }
export interface RemoteState { rev: number; at: number; by: Person; name: string }
/** of the open house: `none` no server; `out` not signed in; `refused` the server does not take it */
export type SyncState = 'none' | 'out' | 'offline' | 'sending' | 'sent' | 'refused';
interface Heard { type: string; project?: Remote; id?: Id; talk?: boolean }
type Refused = 'large' | 'damaged' | 'full';

const PAUSE = 1200, RETRY = [3000, 10_000, 30_000, 60_000], GONE = 'sh.gone', SAME = 'sh.same', MET = 'sh.met', BEGUN = Date.now();
/** the start waits so long for the server, then it begins with what is here */
const START = 2500;

const drawn = (d: HomeDoc): boolean => [d.walls, d.items, d.roofs, d.zones, d.stairs, d.barriers, d.lines, d.underlays, d.rooms].some(x => Object.keys(x ?? {}).length > 0);
const within = <T>(work: Promise<T>, ms: number): Promise<T | null> => Promise.race([work, new Promise<null>(go => setTimeout(() => go(null), ms))]);

export class Sync {
    readonly #editor: Editor;
    readonly #session: Session;
    #remotes = new Map<Id, Remote>();
    #last: {last: Id; at: number; device: string} | null = null;
    #listeners = new Set<() => void>();
    #timer: ReturnType<typeof setTimeout> | undefined;
    /** the whole list is wanted, not only what is to be sent */
    #whole = false;
    #running: Promise<void> | null = null;
    #failed = 0;
    #refused = new Map<Id, {stamp: string; why: Refused}>();
    /** the open house has something the server does not have */
    #waiting = false;
    #reached = true;
    #line: AbortController | null = null;
    #heard = 0;
    #talks = new Set<(house: Id | null) => void>();
    #offered = 0;
    #told = 0;
    /** for the list of houses, when it is opened: both sides had houses when they met, or two have the same name */
    question: Question | null = null;
    /** the houses in this browser, as of the last save */
    #here: ProjectInfo[] = [];
    /** the start opened another house than the one that was open here last */
    #instead: {id: Id; name: string} | null = null;
    /** when somebody last did something here */
    #used = Date.now();

    constructor(editor: Editor, session: Session) {
        this.#editor = editor;
        this.#session = session;
    }
    get on(): boolean {
        return knownServer()?.projects === true;
    }
    get state(): SyncState {
        const s = knownServer();
        if (!s || (!s.login && !s.projects)) return 'none';
        if (!s.projects) return 'out';
        const {projectId, stored} = this.#session;
        if (!stored) return 'none';
        if (this.#refused.has(projectId)) return 'refused';
        return !this.#waiting ? 'sent' : this.#reached ? 'sending' : 'offline';
    }
    /** what the server has; the deleted ones too, as long as they can be brought back */
    get remotes(): Remote[] {
        const gone = this.#gone();
        return this.on ? [...this.#remotes.values()].filter(r => !gone.some(g => g.id === r.id)) : [];
    }
    /** Everything there is, here or on the server, the last changed first. */
    houses(list: readonly ProjectInfo[] = this.#here, remotes = this.remotes): House[] {
        const there = new Map(remotes.map(r => [r.id, r])), user = knownServer()?.user?.name ?? '', kind = this.on ? kindOfDevice() : '';
        const here = list.map((p): House => {
            const r = there.get(p.id), mine = !r || !sent(p);
            return {id: p.id, name: p.name, saved: p.saved, created: r?.created ?? p.created, key: `${p.id} ${p.rev}`, by: mine ? user : r.by.name, kind: mine ? kind : r.kind,
                from: r ? r.from ?? r.kind : kind, owner: r ? r.owner.name : user, talk: r?.talk === true, here: true};
        });
        const only = remotes.filter(r => !r.deleted && !here.some(p => p.id === r.id)).map((r): House =>
            ({id: r.id, name: r.name, saved: r.saved, created: r.created, key: `${r.id} s${r.rev}`, by: r.by.name, kind: r.kind, from: r.from ?? r.kind, owner: r.owner.name, talk: r.talk === true, here: false}));
        return [...here, ...only].toSorted((a, b) => b.saved - a.saved);
    }
    /** what tells the house from others of the same name; '' = it is the only one */
    tag(id: Id = this.#session.projectId): string {
        return tellApart(this.houses(), fmtWhen).get(id) ?? '';
    }
    /** the name, with what tells it from others of that name */
    label(id: Id, name: string): string {
        const tag = this.tag(id);
        return tag ? t('io.tagged', {name, tag}) : name;
    }
    /** Houses with the name of the open one that this device has never had open, and that nobody here has been told of yet. */
    get strangers(): House[] {
        const all = this.houses(), open = this.#session.stored && all.find(h => h.id === this.#session.projectId);
        if (!this.on || !open || this.question) return [];
        const known = this.#known();
        return all.filter(h => !h.here && sameName(h.name, open.name) && !known.includes(h.id));
    }
    /** The person has seen these beside each other. */
    seen(ids: readonly Id[]): void {
        this.#known([...new Set([...this.#known(), ...ids])].slice(-200));
        this.#emit();
    }
    #known(set?: Id[]): Id[] {
        try {
            if (set) localStorage.setItem(SAME, JSON.stringify(set));
            return JSON.parse(localStorage.getItem(SAME) ?? '[]') as Id[];
        } catch {
            return set ?? [];
        }
    }
    /** Opens the list with a question: which of these is it to be? */
    ask(ids: Id[], names: string[] | null = null): void {
        this.question = {ids, names};
        this.#emit();
        this.#editor.run('file.projects');
    }
    subscribe(fn: () => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    /** Told when a conversation about a house may have changed on the server; null: any of them, the line was away. */
    onChat(fn: (house: Id | null) => void): void {
        this.#talks.add(fn);
    }
    #emit(): void {
        for (const fn of this.#listeners) fn();
    }

    // ---- when

    /** Before the first house is opened: which one is it, and is it up to date? The one this person worked on last, on whatever device. */
    async begin(mine: Id | null): Promise<Id | null> {
        const look = async (): Promise<Id | null> => {
            const s = await findServer();
            if (!s?.projects) return null;
            const info = mine ? await projectInfo(mine) : undefined;
            await this.#list();
            // what is only here comes first
            if (info && !sent(info)) return mine;
            const last = this.#last && (this.#last.device !== thisDevice() || !info) ? this.#last.last : null;
            const id = last && this.#remotes.has(last) && !this.#remotes.get(last)!.deleted ? last : mine;
            const there = id ? this.#remotes.get(id) : undefined;
            if (there && !there.deleted && there.rev > ((await projectInfo(there.id))?.server?.rev ?? 0)) await this.#pull(there);
            if (info && id !== mine) this.#instead = {id: info.id, name: info.name};
            return id;
        };
        return within(look().catch((e: unknown) => {
            if (!(e instanceof Unreachable)) console.error('server', e);
            return null;
        }), START);
    }
    run(): void {
        this.#session.subscribe(() => {
            void this.#refresh();
            if (this.#session.state === 'saved') this.#soon();
        });
        this.#editor.store.subscribe(() => (this.#used = Date.now()));
        onServer(() => {
            if (this.on) this.#now();
            else this.#line?.abort();
            this.#emit();
        });
        addEventListener('online', () => this.#now());
        addEventListener('focus', () => this.#back());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') this.#back();
            // a phone may be put away now: what was done goes out before the page is frozen
            else void this.#session.save().then(() => this.#now(false));
        });
        // where the line stays silent
        setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - this.#heard > 60_000) this.#now(); }, 60_000);
        const was = this.#instead, now = this.#remotes.get(this.#session.projectId);
        if (was && now && now.id !== was.id) {
            this.#editor.notify(t('io.instead', {name: this.label(now.id, now.name)}), 'info', {label: t('io.instead.back', {name: this.label(was.id, was.name)}), run: () => void this.open(was.id)});
        }
        this.#now();
    }
    #back(): void {
        if (this.#line && Date.now() - this.#heard > 40_000) this.#line.abort();
        this.#now();
    }
    #soon(): void {
        if (this.on) this.#timer ??= setTimeout(() => this.#now(false), PAUSE);
    }
    #now(whole = true): void {
        this.#whole ||= whole;
        clearTimeout(this.#timer);
        this.#timer = undefined;
        void this.sync();
    }
    /** Brings both sides together. One at a time, in all windows of this browser. */
    async sync(): Promise<void> {
        // the one that runs may have looked before the last change
        while (this.#running) await this.#running;
        if (!this.on) return;
        const whole = this.#whole;
        this.#whole = false;
        this.#running = this.#alone(() => this.#round(whole)).then(() => {
            this.#failed = 0;
            this.#reached = true;
            void this.#listen();
        }, (e: unknown) => {
            this.#whole ||= whole;
            if (e instanceof Unreachable) this.#reached = false;
            else console.error('sync', e);
            clearTimeout(this.#timer);
            this.#timer = setTimeout(() => this.#now(), RETRY[Math.min(this.#failed++, RETRY.length - 1)]);
        }).finally(() => (this.#running = null));
        await this.#running;
        await this.#refresh();
    }
    async #alone(work: () => Promise<void>): Promise<void> {
        if (!navigator.locks) return work();
        let begun = false;
        try {
            await navigator.locks.request('sourhouse-sync', {signal: AbortSignal.timeout(15_000)}, () => {
                begun = true;
                return work();
            });
        } catch (e) {
            // a window that was frozen in the middle holds it; the numbers of the states keep everything right without it too
            if (begun) throw e;
            await work();
        }
    }
    async #refresh(): Promise<void> {
        const {projectId: id, stored} = this.#session, info = stored ? await projectInfo(id).catch(() => undefined) : undefined;
        this.#waiting = Boolean(info && !sent(info));
        // in the middle of a drag nothing of it changes
        if (this.#session.state === 'saved') this.#here = await listProjects().catch(() => this.#here);
        if (info && this.#refused.get(id)?.stamp !== info.stamp) this.#refused.delete(id);
        this.#emit();
    }

    // ---- the round

    async #list(): Promise<void> {
        const r = await call('projects');
        if (!r.ok) throw new Error(`the list: ${r.status}`);
        const {projects, last} = await r.json() as {projects: Remote[]; last: {last: Id; at: number; device: string} | null};
        this.#remotes = new Map(projects.map(p => [p.id, p]));
        this.#last = last;
    }
    async #round(whole: boolean): Promise<void> {
        for (const g of this.#gone()) {
            const r = await call(`projects/${g.id}`, {method: 'DELETE', headers: {'x-base': String(g.rev)}});
            // somebody has gone on building in it: then it is not deleted, and is in the list again
            if (r.ok || [403, 404, 409].includes(r.status)) this.#gone(this.#gone().filter(x => x.id !== g.id));
        }
        if (whole) await this.#list();
        const first = whole && !this.#meeting(), brought: ProjectInfo[] = [];
        const open = this.#session.projectId;
        for (const p of (await listProjects()).toSorted((a, b) => Number(b.id === open) - Number(a.id === open))) {
            const there = this.#remotes.get(p.id);
            // not there at all, but it was: the server has lost it, or forgotten it after a month. Then this one may be the only copy
            if (!sent(p) || (whole && !there)) {
                try {
                    await this.#push(p.id);
                } catch (e) {
                    // one that cannot be read here either does not hold up the others
                    if (!(e instanceof HomeError)) throw e;
                    console.error('not sent', p.id, e);
                }
                if (!p.server && this.#remotes.has(p.id)) brought.push(p);
            }
            else if (there?.deleted) await this.#away(p, there.deleted.by);
            else if (there && there.rev > (p.server?.rev ?? 0)) await this.#pull(there);
        }
        // a model or picture that was not to be had when the house came may be there by now
        if (whole && this.#remotes.has(this.#session.projectId)) await this.#bytes(this.#editor.store.doc);
        this.#emit();
        if (first) {
            this.#meeting(true);
            const others = [...this.#remotes.values()].filter(r => !r.deleted && !brought.some(p => p.id === r.id && p.stamp === r.stamp));
            // that there is another one is said by the list, with pictures of both
            this.#offered = Date.now();
            if (brought.length && others.length) {
                this.#here = await listProjects();
                const all = this.houses(), first = all.find(h => h.id === open) ?? all.find(h => brought.some(p => p.id === h.id))!, at = (h: House) => (h === first ? 0 : sameName(h.name, first.name) ? 1 : 2);
                // the one that is open, those of the same name, and the last ones worked on; the others are in the list
                this.ask(all.toSorted((a, b) => at(a) - at(b)).slice(0, Math.max(4, all.filter(h => at(h) < 2).length)).map(h => h.id), brought.map(p => p.name));
            } else if (brought.length) this.#editor.notify(t('io.met.alone'), 'success');
        } else if (whole) this.#offer();
    }

    /** Have this browser and the server met before? */
    #meeting(done = false): boolean {
        try {
            if (done) localStorage.setItem(MET, '1');
            return localStorage.getItem(MET) !== null;
        } catch {
            return true;
        }
    }
    async #push(id: Id): Promise<void> {
        const p = await loadProject(id);
        if (!p) return;
        // A state with broken parts is refused, so that it does not take the place of a good one. Where there is none yet, the house goes
        // as this program shows it, or it would never come to the other devices
        const {info} = p, doc = info.server ? p.doc as HomeDoc : readHome(p.doc).doc;
        // nothing drawn yet: nobody misses it elsewhere
        const no = this.#refused.get(id);
        // a full disk may have been cleared since
        if ((no?.stamp === info.stamp && no.why !== 'full') || (!info.server && !drawn(doc))) return;
        let base = info.server?.rev ?? null;
        const without: Id[] = [];
        for (let i = 0; i < 6; i++) {
            const r = await call(`projects/${id}`, {method: 'PUT', headers: {'content-type': 'application/json'}, body: JSON.stringify({base, stamp: info.stamp, doc, without, saved: info.saved, kind: kindOfDevice(),
                // what lay here from before is only brought along, nobody is working on it
                worked: Boolean(info.server) || info.saved >= BEGUN})}, 120_000);
            const said = await r.json().catch(() => ({})) as {project?: Remote | null; missing?: Id[]; error?: {message?: string}};
            if (r.ok && said.project) {
                await markSent(id, {rev: said.project.rev, stamp: info.stamp});
                this.#remotes.set(id, said.project);
                this.#refused.delete(id);
                return;
            }
            if (r.status === 424 && said.missing) {
                for (const a of said.missing) {
                    const bytes = await getAsset(a);
                    if (!bytes) {
                        without.push(a);
                        continue;
                    }
                    const up = await call(`assets/${a}`, {method: 'PUT', body: bytes}, 600_000);
                    if (up.status === 413 || up.status === 507) return this.#refuse(info, up.status);
                    if (!up.ok) throw new Error(`asset: ${up.status}`);
                }
            } else if (r.status === 409) {
                const there = said.project ?? null;
                // else the answer to an earlier save did not arrive, or it was deleted there while somebody goes on building here
                if (there && !there.deleted && !info.past?.includes(there.stamp)) return this.#conflict(info, doc);
                base = there?.rev ?? null;
            } else if ([413, 422, 507].includes(r.status)) return this.#refuse(info, r.status, said.error?.message);
            else throw new Error(`sending: ${r.status}`);
        }
        throw new Error('sending: no end');
    }
    #refuse(info: ProjectInfo, status: number, message = ''): void {
        const why: Refused = status === 413 ? 'large' : status === 422 ? 'damaged' : 'full';
        console.error('the server does not take', info.id, status, message);
        const again = this.#refused.get(info.id)?.why === why;
        this.#refused.set(info.id, {stamp: info.stamp, why});
        if (!again) this.#editor.notify(t(`io.refused.${why}`, {name: info.name}), 'error');
    }

    async #fetch(id: Id, rev?: number, patience = 120_000): Promise<{doc: HomeDoc; project: Remote} | null> {
        const r = await call(`projects/${id}${rev === undefined ? '' : `/states/${rev}`}`, {}, patience);
        if (r.status === 404) return null;
        if (!r.ok) throw new Error(`reading: ${r.status}`);
        const {doc, project} = await r.json() as {doc: unknown; project: Remote};
        return {doc: readHome(doc).doc, project};
    }
    /** The house as it is on the server, with its models and pictures in this browser. */
    async #whatIsThere(id: Id): Promise<FromServer & {by: Person} | null> {
        const got = await this.#fetch(id);
        if (!got) return null;
        await this.#bytes(got.doc);
        const {rev, stamp, at, created, by} = got.project;
        return {doc: got.doc, rev, stamp, at, created, by};
    }
    async #bytes(doc: HomeDoc): Promise<void> {
        await this.bring(Object.keys(doc.assets));
    }
    /** Models and pictures come into this browser; no house changes by it. Gives back those that cannot be had. */
    async bring(ids: readonly Id[]): Promise<Id[]> {
        const gone: Id[] = [];
        for (const a of await loadAssets(ids)) {
            const r = this.on ? await call(`assets/${a}`, {}, 600_000) : null;
            // the server may not have them either: then their places stay empty, and the house says so when it is opened
            if (r?.ok) await putBytes(a, new Uint8Array(await r.arrayBuffer()));
            else gone.push(a);
        }
        return gone;
    }
    /** open, and more than an untouched lawn */
    #isOpen(id: Id): boolean {
        return id === this.#session.projectId && this.#session.stored;
    }
    async #pull(there: Remote): Promise<void> {
        const open = this.#isOpen(there.id);
        if (open && !this.#session.quiet) return this.#later();
        try {
            const from = await this.#whatIsThere(there.id);
            if (!from) return;
            if (this.#isOpen(there.id) && !this.#session.quiet) return this.#later();
            // false: something was saved here in the meantime. The next round sends it and finds out
            if (!(await takeOver(there.id, from))) return this.#later();
            await this.#session.follow(there.id);
            if (open && from.by.id !== knownServer()?.user?.id && from.by.name && Date.now() - this.#told > 600_000) {
                this.#told = Date.now();
                this.#editor.notify(t('io.changed.by', {name: from.doc.name, by: from.by.name}));
            }
        } catch (e) {
            // written by a newer version of the program: this page has to be loaded anew for it
            if (!(e instanceof HomeError)) throw e;
            if (open) this.#editor.notify(t('io.newer', {name: there.name}), 'error');
        }
    }
    #later(): void {
        this.#whole = true;
        this.#timer ??= setTimeout(() => this.#now(), 2000);
    }
    async #conflict(info: ProjectInfo, doc: HomeDoc): Promise<void> {
        const from = await this.#whatIsThere(info.id);
        if (!from) throw new Error('changed and gone');
        // both did the same
        if (JSON.stringify(from.doc) === JSON.stringify(readHome(doc).doc)) return markSent(info.id, {rev: from.rev, stamp: info.stamp});
        const copy = newId('project'), user = knownServer()?.user, at = fmtWhen(info.saved);
        const name = user ? t('io.copy.by', {name: info.name, by: user.name, at}) : t('io.copy.at', {name: info.name, at});
        const open = this.#isOpen(info.id);
        if (open ? !(await this.#session.part(from, copy, name)) : !(await takeOver(info.id, from, {id: copy, name}))) return this.#later();
        if (!open) await this.#session.follow(info.id);
        const other = from.by.name && from.by.id !== user?.id;
        this.#editor.notify(`${t(other ? 'io.conflict.by' : 'io.conflict', {name: info.name, by: from.by.name})} ${t(open ? 'io.conflict.open' : 'io.conflict.kept', {copy: name})}`, 'info',
            open ? {label: t('io.conflict.other'), run: () => void this.open(info.id)} : undefined);
        await this.#push(copy);
    }
    async #away(p: ProjectInfo, by: Person): Promise<void> {
        const open = p.id === this.#session.projectId;
        if (open && !this.#session.quiet) return this.#later();
        await this.#session.gone(p.id);
        if (open) this.#editor.notify(t(by.name ? 'io.gone.by' : 'io.gone', {name: p.name, by: by.name}));
    }
    /** Somebody comes back to a page that stayed open, and has worked on another house elsewhere since. */
    #offer(): void {
        const last = this.#last;
        if (!last || last.device === thisDevice() || last.last === this.#session.projectId || last.at < this.#used || last.at <= this.#offered || !this.#session.quiet) return;
        const there = this.#remotes.get(last.last);
        if (!there || there.deleted) return;
        this.#offered = last.at;
        this.#editor.notify(t('io.elsewhere', {name: this.label(there.id, there.name)}), 'info', {label: t('io.open'), run: () => void this.open(there.id)});
    }

    // ---- hearing of changes at once

    async #listen(): Promise<void> {
        if (this.#line || !this.on) return;
        const line = this.#line = new AbortController();
        try {
            const r = await call('events', {signal: line.signal});
            if (!r.ok) throw new Unreachable(`${r.status}`);
            const reader = r.body!.getReader(), words = new TextDecoder();
            this.#heard = Date.now();
            for (let rest = ''; ;) {
                const {done, value} = await reader.read();
                if (done) break;
                this.#heard = Date.now();
                const lines = (rest + words.decode(value, {stream: true})).split('\n');
                rest = lines.pop()!;
                for (const l of lines) if (l.startsWith('data: ')) this.#event(JSON.parse(l.slice(6)) as Heard);
            }
        } catch (e) {
            if (!line.signal.aborted && !(e instanceof Unreachable)) console.warn('the line to the server broke');
        }
        this.#line = null;
        if (this.on && document.visibilityState === 'visible') setTimeout(() => this.#now(), line.signal.aborted ? 0 : 3000);
    }
    #event(e: Heard): void {
        if (e.type === 'hello' || e.type === 'chat') {
            for (const fn of this.#talks) fn(e.id ?? null);
            // the list says which houses have a conversation; one that is on its way just now may be older than this news
            if (e.id && e.talk !== undefined && this.#remotes.get(e.id)?.talk !== e.talk) this.#later();
            // what happened between the list and the first word on the line
            if (e.type === 'hello') this.#now();
            return;
        }
        const known = e.project && this.#remotes.get(e.project.id);
        // the echo of what was sent from here
        if (e.project && known?.rev === e.project.rev && !known.deleted === !e.project.deleted) return;
        this.#now();
    }

    // ---- what somebody does in the list

    /** The house is in this browser afterwards, as new as can be had now; false when it cannot be had at all. */
    async have(id: Id): Promise<boolean> {
        const info = await projectInfo(id), there = this.#remotes.get(id);
        if (!this.on || !there || there.deleted || (info && !sent(info)) || this.#isOpen(id)) return Boolean(info);
        try {
            const from = await within(this.#whatIsThere(id), info ? 5000 : 60_000);
            if (from && (!info || from.rev > (info.server?.rev ?? 0))) await takeOver(id, from);
        } catch (e) {
            if (!info) console.error('fetching', e);
        }
        return Boolean(await projectInfo(id));
    }
    async open(id: Id): Promise<boolean> {
        if (!(await this.have(id))) {
            this.#editor.notify(t('io.away'), 'error');
            return false;
        }
        if (!(await this.#session.open(id))) return false;
        this.#used = Date.now();
        if (this.on && this.#remotes.has(id)) void call(`projects/${id}/opened`, {method: 'POST'}).catch(() => undefined);
        return true;
    }
    /** what was deleted here and is not yet deleted there */
    #gone(set?: {id: Id; rev: number}[]): {id: Id; rev: number}[] {
        try {
            if (set) localStorage.setItem(GONE, JSON.stringify(set));
            return JSON.parse(localStorage.getItem(GONE) ?? '[]') as {id: Id; rev: number}[];
        } catch {
            return set ?? [];
        }
    }
    /** Deletes here and there; there as soon as there is a connection. */
    async remove(id: Id): Promise<void> {
        const info = await projectInfo(id), rev = info?.server?.rev ?? this.#remotes.get(id)?.rev;
        if (rev !== undefined) this.#gone([...this.#gone(), {id, rev}]);
        if (info) await this.#session.remove(id);
        this.#emit();
        this.#now();
    }
    /** Asks the server for the whole list. */
    async renew(): Promise<void> {
        this.#whole = true;
        await this.sync();
    }
    async bringBack(id: Id): Promise<void> {
        const r = await call(`projects/${id}/restore`, {method: 'POST'});
        if (!r.ok) throw new Error(`bringing back: ${r.status}`);
        await this.renew();
    }
    async states(id: Id): Promise<RemoteState[]> {
        const r = await call(`projects/${id}/states`);
        return r.ok ? (await r.json() as {states: RemoteState[]}).states : [];
    }
    /** The document of a house on the server, or of one of its earlier states; with its bytes when it is to be opened. */
    async look(id: Id, rev?: number, bytes = false): Promise<HomeDoc | null> {
        const got = await this.#fetch(id, rev);
        if (got && bytes) await this.#bytes(got.doc);
        return got?.doc ?? null;
    }

    // ---- for somebody who only reads (the assistant, in another house than the open one). Nothing is fetched into the list, sent, taken over or
    // noted down by these, so nobody's house and nobody's place in it changes, and no news about the open house is swallowed

    /** The houses there are at this moment, without the deleted ones. `offline`: as last heard of; `out`: without those only the server has. */
    async survey(): Promise<{houses: House[]; state: 'all' | 'offline' | 'out'}> {
        const list = await listProjects(), known = knownServer();
        // a page that was loaded without a connection has not found its server
        let state: 'all' | 'offline' | 'out' = known === undefined && this.#meeting() ? 'offline' : known?.login && !known.user ? 'out' : 'all', {remotes} = this;
        if (this.on) {
            try {
                const r = await call('projects', {}, 10_000);
                if (!r.ok) throw new Unreachable(`${r.status}`);
                const gone = this.#gone();
                remotes = (await r.json() as {projects: Remote[]}).projects.filter(p => !gone.some(g => g.id === p.id));
            } catch (e) {
                if (!(e instanceof Unreachable)) throw e;
                state = this.on ? 'offline' : 'out';
                if (!this.on) remotes = [];
            }
        }
        const there = new Map(remotes.map(r => [r.id, r]));
        const mine = list.filter(p => !(sent(p) && there.get(p.id)?.deleted)).map(p => {
            const r = there.get(p.id);
            // renamed on another device, and not taken over here yet
            return r && sent(p) && r.rev > (p.server?.rev ?? 0) ? {...p, name: r.name, saved: r.saved} : p;
        });
        return {houses: this.houses(mine, remotes), state};
    }
    /**
     * The newest state of a house that can be had now, as a document of its own. What was changed here and is not sent yet is the newest for whoever sits here.
     * `old`: the server could not be asked, so there may be a newer one. Throws `HomeError` when it cannot be read; null: it is nowhere to be had.
     */
    async peek(id: Id): Promise<{doc: HomeDoc; stamp: string; old: boolean} | null> {
        const p = await loadProject(id);
        let old = false;
        if (this.on && !(p && !sent(p.info))) {
            try {
                const got = await this.#fetch(id, undefined, p ? 10_000 : 60_000);
                if (got?.project.deleted) return null;
                if (got) return {doc: got.doc, stamp: got.project.stamp, old};
            } catch (e) {
                if (e instanceof HomeError) throw e;
                if (!(e instanceof Unreachable)) console.error('reading', id, e);
                old = true;
            }
        } else old = !this.on && (p?.info.server !== undefined);
        return p && {doc: readHome(p.doc).doc, stamp: p.info.stamp, old};
    }
}

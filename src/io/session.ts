// The open project and its autosave. Losing somebody's house is the worst thing this program could do, so:
//  - every change is written within half a second, in one transaction, and older states stay as dated versions;
//  - when the page goes away, the document is also put into localStorage at once (a database write may not finish any more) and
//    picked up at the next start;
//  - a window only writes over the state it knows. A second window with the same house follows the first while it has nothing of its own;
//    when both have changed something, the later one goes on with a copy. Nothing is ever merged or dropped silently.
import type {Editor} from '../app/editor.ts';
import {onLanguage, t} from '../i18n/index.ts';
import {emptyHome, newId} from '../model/doc.ts';
import '../model/strings.ts';
import type {Step} from '../model/store.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {keepAssets, loadAssets} from './assets.ts';
import {patient} from './connection.ts';
import {deleteProject, listProjects, listVersions, loadProject, loadVersion, projectInfo, saveProject, STEPS, takeOver, thinVersions, type FromServer} from './db.ts';
import {HomeError, readHome, readSteps} from './validate.ts';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';
interface Rescue {
    id: Id;
    base: number | null;
    stamp: string;
    /** the save that was still running: when that one has arrived, this document comes right after it */
    after?: string;
    /** what was done since the last save, when that can be undone */
    step?: string;
    time: number;
    doc: HomeDoc;
}
interface Message { type: 'saved' | 'deleted'; id: Id; rev: number; from: string }

const DELAY = 400, LONGEST = 2000;
const RESCUE = 'sh.rescue.', LAST = 'sh.last', MINE = 'sh.project', LEVELS = 'sh.levels';

const local = (fn: (s: Storage) => void, which: 'localStorage' | 'sessionStorage' = 'localStorage'): void => {
    try {
        fn(window[which]);
    } catch { /* blocked or full */ }
};

const emptyFresh = (): HomeDoc => emptyHome(t('io.home'), t('level.ground'));
/** The house an editor is born with: nothing drawn, and the names `emptyHome` gives when it is told none. */
function untouchedStart(doc: HomeDoc): boolean {
    const born = emptyHome();
    return doc.name === born.name && doc.levels.length === 1 && doc.levels[0]!.name === born.levels[0]!.name
        && [doc.walls, doc.rooms, doc.items, doc.zones, doc.roofs, doc.underlays].every(x => !Object.keys(x ?? {}).length);
}

export class Session {
    readonly editor: Editor;
    readonly window = newId('window');
    #id: Id;
    #base: number | null = null;
    /** the document as it is in the database; the store hands out the same object until something changes */
    #clean: HomeDoc;
    #stamp = '';
    #saving = '';
    #stamped: HomeDoc | null = null;
    #timer: ReturnType<typeof setTimeout> | undefined;
    #since = 0;
    /** how often the saving was put off because of an open step */
    #waited = 0;
    #running: Promise<boolean> | null = null;
    #failed = false;
    /** the house is stored, but a model or a picture in it is not */
    #incomplete = false;
    /** saves that failed or did not answer; they may still have been made */
    readonly #lost = new Set<string>();
    /** what lies in localStorage for the open house from an earlier start and could not be stored yet */
    #held: string[] = [];
    /** the first save after opening keeps what was there, as a version */
    #keep = true;
    #channel: BroadcastChannel | null = null;
    #listeners = new Set<() => void>();
    #asked = false;
    #adopting = false;
    /** makes the open house once more; only while it is one of ours (empty or the demo) that was never saved */
    #fresh: (() => HomeDoc) | null = null;

    constructor(editor: Editor) {
        this.editor = editor;
        this.#id = newId('project');
        this.#clean = editor.store.doc;
    }

    /** The project's id in the database; not the document's. */
    get projectId(): Id {
        return this.#id;
    }
    /** false: a new, untouched house that is not in the list yet */
    get stored(): boolean {
        return this.#base !== null;
    }
    get dirty(): boolean {
        return this.editor.store.doc !== this.#clean;
    }
    get state(): SaveState {
        return this.#failed || this.#incomplete ? 'error' : this.#running ? 'saving' : this.dirty ? 'unsaved' : 'saved';
    }
    /** Nothing is being done here just now that another state of the house would disturb. */
    get quiet(): boolean {
        return !this.dirty && !this.editor.store.busy && !this.#running && !this.held?.();
    }
    /** somebody else is at work on the house here (the assistant); set by the shell */
    held: (() => boolean) | null = null;
    /** the open house went on as a copy of this one, because somebody else had changed it: what was said here goes along */
    cameFrom: Id | null = null;
    /** the project to begin with, when the server knows better than this browser */
    first: Id | null = null;
    /** Told whenever the state, the project or the list of projects has changed. */
    subscribe(fn: () => void): () => void {
        this.#listeners.add(fn);
        return () => this.#listeners.delete(fn);
    }
    #emit(): void {
        for (const fn of Array.from(this.#listeners)) fn();
    }

    async start(): Promise<void> {
        const {store} = this.editor;
        if (typeof BroadcastChannel !== 'undefined') {
            this.#channel = new BroadcastChannel('sourhouse');
            this.#channel.onmessage = (e: MessageEvent<Message>) => void this.#heard(e.data);
        }
        // the empty house of the start goes through the reconcilers too, so that "nothing has changed" is true;
        // the editor made it before anybody had asked for the language, so its names are made once more
        this.#adopt(this.#id, null, untouchedStart(store.doc) && !store.canUndo ? emptyFresh() : store.doc);
        this.#fresh = emptyFresh;
        const left = await this.#rescueAll();
        await this.#openLast();
        if (left.length) await this.#goOn(left);
        onLanguage(() => void this.#translate());
        store.subscribe(e => {
            if (e === 'doc' || e === 'history') this.#schedule();
            if (e === 'level') this.#rememberLevel();
        });
        addEventListener('pagehide', () => this.#leave());
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') this.#leave();
            else void this.#look();
        });
        addEventListener('focus', () => void this.#look());
        addEventListener('beforeunload', e => {
            // only when the browser refuses to keep something there is a reason to stop somebody from leaving
            if (this.#incomplete || (this.dirty && (this.#failed || !this.#rescue()))) e.preventDefault();
        });
    }

    #adopt(id: Id, base: number | null, doc: HomeDoc, steps: readonly Step[] = []): void {
        this.#adopting = true;
        this.editor.store.load(doc, steps);
        this.#id = id;
        const level = this.#levels()[id];
        if (level) this.editor.store.setLevel(level);
        this.#adopting = false;
        this.#settled(base);
    }
    /** What the store has now is what is stored. */
    #settled(base: number | null): void {
        this.#fresh = null;
        this.cameFrom = null;
        this.#base = base;
        this.#clean = this.editor.store.doc;
        this.#stamped = null;
        this.#failed = false;
        this.#incomplete = false;
        this.#held = [];
        this.#keep = true;
        clearTimeout(this.#timer);
        this.#timer = undefined;
        if (base !== null) this.#remember();
        this.#emit();
    }
    /** The storey one was on, by project. It is this browser's business, not the document's: looking around changes no house. */
    #levels(): Record<Id, Id> {
        let all: Record<Id, Id> = {};
        local(s => (all = JSON.parse(s.getItem(LEVELS) ?? '{}') as Record<Id, Id>));
        return all;
    }
    #rememberLevel(): void {
        if (this.#adopting) return;
        // the one used last at the end; a hundred are enough
        const {[this.#id]: _, ...rest} = this.#levels();
        local(s => s.setItem(LEVELS, JSON.stringify(Object.fromEntries([...Object.entries(rest).slice(-99), [this.#id, this.editor.store.levelId]]))));
    }
    #remember(): void {
        local(s => s.setItem(LAST, this.#id));
        local(s => s.setItem(MINE, this.#id), 'sessionStorage');
    }

    // ---- saving

    #schedule(): void {
        if (!this.dirty) {
            clearTimeout(this.#timer);
            this.#timer = undefined;
            return this.#emit();
        }
        if (this.#timer === undefined) this.#since = Date.now();
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => {
            this.#timer = undefined;
            // half a drag is nothing to keep; a step that stays open (a material card, or one that nobody ended) must not hold up the saving
            if (this.editor.store.busy && this.#waited++ < 5) this.#schedule();
            else {
                this.#waited = 0;
                void this.save();
            }
        }, Math.max(0, Math.min(DELAY, this.#since + LONGEST - Date.now())));
        this.#emit();
    }

    #stampFor(doc: HomeDoc): string {
        if (this.#stamped !== doc) {
            this.#stamped = doc;
            this.#stamp = newId('save');
        }
        return this.#stamp;
    }

    /** Writes what is not written yet. True when everything is in the database. */
    async save(): Promise<boolean> {
        while (this.#running) await this.#running;
        if (!this.dirty) return true;
        this.#running = this.#write();
        this.#emit();
        const ok = await this.#running;
        this.#running = null;
        this.#emit();
        if (ok && this.dirty) this.#schedule();
        return ok;
    }

    async #write(): Promise<boolean> {
        const doc = this.editor.store.doc, id = this.#id, stamp = this.#stampFor(doc);
        const job = {id, doc, base: this.#base, stamp, keep: this.#keep, steps: this.editor.store.steps(STEPS)};
        this.#saving = stamp;
        try {
            let r = await patient(saveProject(job)).catch(async (e: unknown) => {
                if (e instanceof DOMException && e.name === 'QuotaExceededError' && !this.#failed) {
                    // the house itself matters more than the way back; once, or a disk that stays full would eat all versions
                    await thinVersions();
                    return saveProject({...job, steps: []});
                }
                throw e;
            });
            // a save that was given up on has arrived after all: that was this window itself
            if (!r.ok && this.#lost.has(r.info.stamp)) r = await patient(saveProject({...job, base: r.info.rev}));
            let written = doc;
            if (!r.ok) {
                written = this.#renameFork();
                const copy = newId('project');
                r = await saveProject({id: copy, doc: written, base: null, stamp, steps: job.steps});
                if (!r.ok) return false;
                this.cameFrom = id;
                this.#id = copy;
                this.editor.notify(t('io.forked', {name: written.name}));
            }
            this.#lost.clear();
            this.#base = r.rev;
            this.#fresh = null;
            this.#keep = false;
            this.#clean = written;
            this.#failed = false;
            // unless the page is just going away with something newer
            if (this.editor.store.doc === written) {
                const old = [this.#slot(id), ...this.#held];
                this.#held = [];
                local(s => old.forEach(k => s.removeItem(k)));
            }
            this.#saving = '';
            this.#remember();
            this.#tell({type: 'saved', id: this.#id, rev: r.rev});
            await this.#keepAssets(written);
            if (!this.#asked) {
                this.#asked = true;
                // so that the browser does not clear it when space runs short
                void navigator.storage?.persist?.().catch(() => false);
            }
            return true;
        } catch (e) {
            console.error('saving failed', e);
            this.#lost.add(stamp);
            const first = !this.#failed;
            this.#failed = true;
            this.#rescue();
            if (first) this.#sayNoSave();
            clearTimeout(this.#timer);
            this.#timer = setTimeout(() => {
                this.#timer = undefined;
                void this.save();
            }, 10_000);
            return false;
        }
    }

    #sayNoSave(): void {
        this.editor.notify(t('io.noSave'), 'error', {label: t('file.save'), run: () => this.editor.run('file.save')});
    }
    /** The bytes of models and pictures are stored apart; without them the house comes back with holes. */
    async #keepAssets(doc: HomeDoc): Promise<void> {
        const was = this.#incomplete;
        this.#incomplete = !(await keepAssets(Object.keys(doc.assets)));
        if (this.#incomplete && !was) this.editor.notify(t('io.noAsset'), 'error', {label: t('file.save'), run: () => this.editor.run('file.save')});
    }

    /** Somebody else has written: this window goes on as a project of its own. */
    #renameFork(): HomeDoc {
        const {store} = this.editor;
        // inside a drag the name would be thrown away by the next preview; then the copy keeps the old name
        if (!store.busy) store.update(t('io.rename'), d => void (d.name = t('io.copy.window', {name: d.name})));
        return store.doc;
    }

    /** With a browser that stores nothing, a file on disk is as good. */
    savedAsFile(doc: HomeDoc): void {
        if (this.editor.store.doc !== doc) return;
        this.#incomplete = false;
        if (this.#failed) this.#clean = doc;
        this.#emit();
    }

    // ---- the page goes away

    #leave(): void {
        if (!this.dirty) return;
        this.#rescue();
        void this.save();
    }
    /** Each window has its own: two that cannot save must not take each other's place. */
    #slot(id: Id): string {
        return `${RESCUE}${id}.${this.window}`;
    }
    /** False: there is no room for it either. */
    #rescue(): boolean {
        const {doc} = this.editor.store;
        const after = this.#running && this.#saving, stamp = this.#stampFor(doc);
        const step = this.editor.store.steps(STEPS).find(s => s.doc === this.#clean);
        const r: Rescue = {id: this.#id, base: this.#base, stamp, ...(after && after !== stamp ? {after} : {}), ...(step ? {step: step.label} : {}), time: Date.now(), doc};
        let done = false;
        local(s => {
            s.setItem(this.#slot(this.#id), JSON.stringify(r));
            done = true;
            // this one came out of those
            for (const k of this.#held) s.removeItem(k);
            this.#held = [];
        });
        return done;
    }
    /** Does a house still wait in localStorage, of this window or another? */
    get rescues(): boolean {
        let any = false;
        local(s => {
            for (let i = 0; i < s.length; i++) any ||= s.key(i)!.startsWith(RESCUE);
        });
        return any;
    }
    /** What a window could only put into localStorage goes into the database. Gives back what does not go in, the oldest first. */
    async #rescueAll(): Promise<{key: string; r: Rescue}[]> {
        const keys: string[] = [];
        local(s => {
            for (let i = 0; i < s.length; i++) if (s.key(i)!.startsWith(RESCUE)) keys.push(s.key(i)!);
        });
        const found = keys.flatMap(key => {
            try {
                return [{key, r: JSON.parse(localStorage.getItem(key)!) as Rescue}];
            } catch (e) {
                console.error('rescue', key, e);
                return [];
            }
        }).toSorted((a, b) => a.r.time - b.r.time);
        const left: typeof found = [];
        for (const {key, r} of found) {
            try {
                const {doc} = readHome(r.doc), now = await projectInfo(r.id);
                // that save had arrived after all, and somebody has gone on from there
                if (now?.past?.includes(r.stamp)) {
                    localStorage.removeItem(key);
                    continue;
                }
                const base = now && now.stamp === r.after ? now.rev : r.base;
                const done = await saveProject({id: r.id, doc, base, stamp: r.stamp, keep: true, ...(r.step ? {step: r.step} : {})});
                if (!done.ok) {
                    const copy = {...doc, name: t('io.copy.rescued', {name: doc.name})};
                    await saveProject({id: newId('project'), doc: copy, base: null, stamp: r.stamp});
                    this.editor.notify(t('io.rescued', {name: copy.name}));
                }
                localStorage.removeItem(key);
            } catch (e) {
                // it stays for the next start
                console.error('rescue', key, e);
                if (!(e instanceof HomeError)) left.push({key, r});
            }
        }
        return left;
    }
    /** The browser still does not store: then the youngest of what was left is opened as it is, instead of an older state without a word. */
    async #goOn(left: readonly {key: string; r: Rescue}[]): Promise<void> {
        const {id, base} = left.at(-1)!.r, {doc} = readHome(left.at(-1)!.r.doc);
        await loadAssets(Object.keys(doc.assets));
        this.#adopt(id, base, doc);
        this.editor.arrive();
        // not equal to anything stored
        this.#clean = {...doc};
        this.#held = left.filter(x => x.r.id === id).map(x => x.key);
        await this.save();
    }

    // ---- other windows

    #tell(m: Omit<Message, 'from'>): void {
        this.#channel?.postMessage({...m, from: this.window} satisfies Message);
    }
    async #heard(m: Message): Promise<void> {
        if (m.from === this.window) return;
        this.#emit();
        if (m.id !== this.#id) return;
        if (m.type === 'deleted') {
            // it stays open here; the next change brings it back into the list
            this.#base = null;
            return;
        }
        await this.#look();
    }
    /** What the server had is in the database now: every window with this house takes it over. */
    async follow(id: Id): Promise<void> {
        const info = await projectInfo(id);
        if (info) this.#tell({type: 'saved', id, rev: info.rev});
        if (id === this.#id) await this.#look();
        this.#emit();
    }
    /**
     * The house was changed here and elsewhere, and both stay: what is open goes on as `copy`, the project gets the state of the server.
     * False: something is still being done, once more later.
     */
    async part(from: FromServer, copy: Id, name: string): Promise<boolean> {
        const id = this.#id, {store} = this.editor;
        if (store.busy || !(await this.save()) || id !== this.#id) return false;
        if (!(await takeOver(id, from, {id: copy}))) return false;
        this.cameFrom = id;
        this.#id = copy;
        this.#base = 1;
        this.#remember();
        this.#tell({type: 'saved', id, rev: from.rev});
        // a step like any other; what was typed in the meantime is in the store and is saved with it
        if (!store.busy) store.update(t('io.rename'), d => void (d.name = name));
        await this.save();
        return true;
    }
    /** Deleted on another device. What is open stays open; the next change brings it back. */
    async gone(id: Id): Promise<void> {
        await deleteProject(id);
        this.#tell({type: 'deleted', id, rev: 0});
        if (id === this.#id) this.#base = null;
        this.#emit();
    }
    /** Has another window gone on with this house? */
    async #look(): Promise<void> {
        while (this.#running) await this.#running;
        const id = this.#id;
        if (this.#base === null) return;
        const info = await projectInfo(id).catch(() => undefined);
        if (!info || info.rev <= (this.#base ?? 0) || id !== this.#id) return;
        if (this.dirty) return void this.save();
        const p = await loadProject(id).catch(() => null);
        if (!p || id !== this.#id || this.dirty) return;
        try {
            const {doc} = readHome(p.doc);
            await loadAssets(Object.keys(doc.assets));
            if (id !== this.#id || this.dirty) return;
            // somebody has just taken hold of something here: it is not pulled out of the hand
            if (this.editor.store.busy) return void setTimeout(() => void this.#look(), 500);
            this.editor.store.follow(doc);
            this.#settled(p.info.rev);
        } catch (e) {
            console.error('following', e);
        }
    }

    // ---- projects

    async #openLast(): Promise<void> {
        try {
            const wanted: (Id | null)[] = [];
            wanted.push(this.first);
            local(s => wanted.push(s.getItem(MINE)), 'sessionStorage');
            local(s => wanted.push(s.getItem(LAST)));
            const known = await listProjects();
            for (const id of [...wanted, ...known.map(p => p.id)]) {
                if (id && known.some(p => p.id === id) && (await this.#load(id))) return;
            }
        } catch (e) {
            console.error('no database', e);
            this.#sayNoSave();
        }
    }

    /** the house this window, or else this browser, had open last */
    get mine(): Id | null {
        let id: Id | null = null;
        local(s => (id = s.getItem(LAST)));
        local(s => (id = s.getItem(MINE) ?? id), 'sessionStorage');
        return id;
    }
    /** Loads the project, or its youngest readable version when the current state is damaged. */
    async #load(id: Id): Promise<boolean> {
        const p = await loadProject(id);
        if (!p) return false;
        let doc: HomeDoc | null = null, from: number | null = null, damaged = 0;
        try {
            const r = readHome(p.doc);
            damaged = r.problems.length;
            if (damaged) console.warn('left out', r.problems);
            doc = r.doc;
        } catch (e) {
            console.error('unreadable', id, e);
            // nothing is wrong with it: an older state would only confuse
            if (e instanceof HomeError && e.fault === 'newer') {
                this.editor.notify(t('io.newer', {name: p.info.name}), 'error');
                return false;
            }
            for (const v of await listVersions(id)) {
                try {
                    doc = readHome(await loadVersion(id, v.time)).doc;
                    from = v.time;
                    break;
                } catch { /* the one before */ }
            }
        }
        if (!doc) {
            this.editor.notify(t('io.unreadable'), 'error');
            return false;
        }
        // a version opens as a house of its own: the damaged state stays where it is
        const steps = from === null ? readSteps(p.steps, doc) : [];
        const missing = await loadAssets([...new Set([doc, ...steps.map(s => s.doc)].flatMap(d => Object.keys(d.assets)))]);
        // big models take their time, and the hand went on drawing in the house that is still open
        if (this.dirty && !(await this.#settle())) return false;
        if (from === null) {
            this.#adopt(id, p.info.rev, doc, steps);
            // the state as it was found becomes a version with the next save
            if (damaged) this.editor.notify(t('io.opened.problems', {name: doc.name, n: damaged}), 'error');
            const gone = missing.filter(x => doc.assets[x]).length;
            if (gone) this.editor.notify(t('io.assets.missing', {name: doc.name, n: gone}), 'error');
        } else {
            this.#adopt(newId('project'), null, doc);
            this.editor.notify(t('io.restored.version', {time: new Date(from).toLocaleString()}), 'error');
        }
        this.editor.arrive();
        return true;
    }

    #shown(): void {
        this.editor.setTool('select');
        this.editor.lookAt({to: 'fit'});
    }
    /** What is open is in the database, or stays open. */
    async #settle(): Promise<boolean> {
        this.editor.store.commit();
        if ((await this.save()) && !this.dirty) return true;
        this.#sayNoSave();
        return false;
    }

    async open(id: Id): Promise<boolean> {
        if (id === this.#id) return true;
        if (!(await this.#settle()) || !(await this.#load(id))) return false;
        this.#shown();
        return true;
    }

    /** A document from outside becomes a project of its own. `untouched`: only listed once something is changed. */
    async openNew(doc: HomeDoc, untouched = false): Promise<boolean> {
        if (!(await this.#settle())) return false;
        this.#adopt(newId('project'), null, doc);
        this.editor.arrive();
        if (!untouched) {
            // not equal to anything stored
            this.#clean = {...doc};
            await this.save();
        }
        this.#shown();
        return true;
    }
    async create(): Promise<boolean> {
        if (!(await this.openNew(emptyFresh(), true))) return false;
        this.#fresh = emptyFresh;
        // an empty lawn asks for a house, whatever was in the hand before
        if (this.editor.tools.has('house')) this.editor.setTool('house');
        return true;
    }
    async demo(): Promise<boolean> {
        const {demoHome} = await import('../model/demo.ts');
        if (!(await this.openNew(demoHome(), true))) return false;
        this.#fresh = demoHome;
        return true;
    }
    /** A house nobody has touched yet speaks the language that was just chosen: its storeys and rooms got their names from us. */
    #translate(): void {
        const {store} = this.editor;
        if (!this.#fresh || this.stored || this.dirty || store.busy) return;
        const level = store.doc.levels.findIndex(l => l.id === store.levelId), make = this.#fresh;
        this.#adopt(this.#id, null, make());
        this.#fresh = make;
        const there = store.doc.levels[level];
        if (there) store.setLevel(there.id);
    }
    duplicate(): Promise<boolean> {
        const {doc} = this.editor.store;
        return this.openNew({...doc, id: newId('home'), name: t('io.copy', {name: doc.name})});
    }

    /** A copy in the list; what is open stays open. */
    async copy(id: Id): Promise<void> {
        if (id === this.#id && !(await this.save())) return this.#sayNoSave();
        const p = await loadProject(id);
        if (!p) return;
        const {doc} = readHome(p.doc);
        await saveProject({id: newId('project'), doc: {...doc, id: newId('home'), name: t('io.copy', {name: doc.name})}, base: null, stamp: newId('save')});
        this.#emit();
    }

    async rename(name: string, id: Id = this.#id): Promise<void> {
        const clean = name.trim().slice(0, 120);
        if (!clean) return;
        if (id === this.#id) {
            if (clean !== this.editor.store.doc.name) this.editor.store.update(t('io.rename'), d => void (d.name = clean));
            await this.save();
            return;
        }
        const p = await loadProject(id);
        if (!p) return;
        const r = await saveProject({id, doc: {...(p.doc as HomeDoc), name: clean}, base: p.info.rev, stamp: newId('save')});
        if (r.ok) this.#tell({type: 'saved', id, rev: r.rev});
        this.#emit();
    }

    async remove(id: Id): Promise<void> {
        while (this.#running) await this.#running;
        await deleteProject(id);
        local(s => {
            for (const k of Object.keys(s)) if (k.startsWith(RESCUE + id)) s.removeItem(k);
        });
        this.#tell({type: 'deleted', id, rev: 0});
        if (id === this.#id) {
            this.#adopt(newId('project'), null, emptyFresh());
            this.#fresh = emptyFresh;
            this.editor.arrive();
            this.#shown();
        }
        this.#emit();
    }

    /** An older state of the open house. The present one is kept as a version, and the way back is an ordinary undo. */
    async restoreVersion(time: number): Promise<boolean> {
        const raw = await loadVersion(this.#id, time);
        return raw ? this.restoreState(raw) : false;
    }
    async restoreState(raw: unknown): Promise<boolean> {
        if (!(await this.#settle())) return false;
        const {doc} = readHome(raw);
        await loadAssets(Object.keys(doc.assets));
        this.#keep = true;
        this.editor.store.update(t('io.version.restore'), d => {
            for (const k of Object.keys(d)) if (!(k in doc)) delete (d as unknown as Record<string, unknown>)[k];
            Object.assign(d, doc, {id: d.id, name: d.name});
        });
        return this.save();
    }
}

// "My houses": everything this browser keeps, with a picture of each plan, and the earlier states of a house.
import {css, html, nothing} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {fmtWhen as when, t} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {ShElement, controls} from '../ui/base.ts';
import '../ui/icons.ts';
import {listProjects, listVersions, loadProject, loadVersion, type ProjectInfo, type VersionInfo} from './db.ts';
import {svgOfPlan} from './plan-picture.ts';
import {knownServer} from './server.ts';
import type {Session} from './session.ts';
import type {Remote, Sync} from './sync.ts';
import {readHome} from './validate.ts';

/** a house in the list, wherever it lies */
interface Entry { id: Id; name: string; saved: number; key: string; by: string[]; here: boolean }
/** an earlier state: one of the server has a number */
interface State { time: number; rev?: number; by?: string }

export class ProjectsDialog extends ShElement {
    static override properties = {
        list: {state: true}, versions: {state: true}, of: {state: true}, bin: {state: true}, picked: {state: true}, renaming: {state: true}, deleting: {state: true}, busy: {state: true},
    };
    static override styles = [controls, css`
        dialog { width: min(860px, calc(100vw - 32px)); height: min(620px, calc(100vh - 48px)); padding: 0; color: inherit; overflow: hidden; }
        dialog[open] { display: flex; flex-direction: column; animation: pop var(--sh-duration) var(--sh-ease); box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-5); border-bottom: 1px solid var(--sh-border); }
        header.sub { padding-left: var(--sh-space-3); }
        h2:focus-visible { box-shadow: none; }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1.2 var(--sh-font); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .grid { flex: 1; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); grid-auto-rows: max-content; gap: var(--sh-space-4); padding: var(--sh-space-5); }
        .house { border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); overflow: hidden; background: var(--sh-surface); display: flex; flex-direction: column;
            transition: border-color var(--sh-duration) var(--sh-ease); }
        .house:hover { border-color: var(--sh-border-strong); }
        .house.current { border-color: var(--sh-primary); }
        .open { display: block; width: 100%; text-align: left; }
        .open:focus-visible { box-shadow: inset 0 0 0 2px var(--sh-primary); border-radius: var(--sh-radius-lg) var(--sh-radius-lg) 0 0; }
        /* the plan is drawn as ink on paper, in the dark theme too */
        .paper { display: grid; place-items: center; height: 140px; padding: var(--sh-space-3); background: #fff; border-bottom: 1px solid var(--sh-border); color: #71717a; }
        .paper img { max-width: 100%; max-height: 100%; min-width: 0; min-height: 0; object-fit: contain; }
        .house .paper img { width: 100%; height: 116px; }
        .name { display: block; padding: var(--sh-space-2) var(--sh-space-3) 0; font: 600 var(--sh-font-lg) / 1.4 var(--sh-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .field { padding: var(--sh-space-1) var(--sh-space-2) 0; }
        .foot { display: flex; align-items: center; padding: 0 var(--sh-space-1) var(--sh-space-1) var(--sh-space-3); color: var(--sh-text-muted); font-size: var(--sh-font-sm); min-height: 36px; }
        .foot .grow { flex: 1; min-width: 0; line-height: 1.35; padding-bottom: var(--sh-space-1); overflow-wrap: anywhere; }
        .foot .btn { color: var(--sh-text-muted); }
        .foot .btn:hover { color: var(--sh-text); }
        .btn.danger { color: var(--sh-danger); font-weight: 500; }
        .new { display: grid; place-content: center; justify-items: center; gap: var(--sh-space-2); min-height: 212px; border: 1px dashed var(--sh-border-strong); border-radius: var(--sh-radius-lg);
            color: var(--sh-primary); font-weight: 500; }
        .new:hover { background: var(--sh-hover); }
        footer { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-5); border-top: 1px solid var(--sh-border); color: var(--sh-text-muted); }
        footer p { margin: 0; flex: 1; }
        .states { flex: 1; display: grid; grid-template-columns: 250px 1fr; min-height: 0; }
        .times { padding: var(--sh-space-2); border-right: 1px solid var(--sh-border); }
        .times button { display: block; width: 100%; height: var(--sh-control-md); padding: 0 var(--sh-space-3); text-align: left; border-radius: var(--sh-radius-md); }
        .times button:hover { background: var(--sh-hover); }
        .times button[aria-selected='true'] { background: var(--sh-primary-soft); color: var(--sh-primary); }
        .met { margin: 0; padding: var(--sh-space-4) var(--sh-space-5) 0; line-height: 1.45; }
        .times small { margin-left: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .house.gone { align-self: start; border-style: dashed; color: var(--sh-text-muted); }
        .states .paper { height: auto; min-height: 0; border: 0; padding: var(--sh-space-5); }
        .states .paper img { width: 100%; height: 100%; }
        .none { padding: var(--sh-space-6) var(--sh-space-5); color: var(--sh-text-muted); max-width: 460px; }
        @media (max-width: 640px) { .states { grid-template-columns: 150px 1fr; } footer { flex-wrap: wrap; justify-content: center; }
            footer p { flex: 1 0 100%; font-size: var(--sh-font-sm); }
            /* the houses come first where there is little room */
            .new { min-height: 56px; grid-auto-flow: column; align-items: center; } .paper { height: 110px; } .house .paper img { height: 86px; } }
    `];
    protected override watch = ['lang'] as const;
    declare session: Session;
    declare sync: Sync;
    /** the ways in from outside belong to the actions */
    declare list: ProjectInfo[] | null;
    declare of: Entry | null;
    declare versions: State[];
    declare picked: number | null;
    declare renaming: Id | null;
    declare deleting: Id | null;
    declare busy: boolean;
    /** the deleted ones are shown */
    declare bin: boolean;
    /** object URLs of the plans by project and save, or version */
    #pictures = new Map<string, string | null>();
    #off: (() => void) | undefined;

    constructor() {
        super();
        this.list = null;
        this.of = null;
        this.versions = [];
        this.picked = null;
        this.renaming = null;
        this.deleting = null;
        this.busy = false;
        this.bin = false;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        const offs = [this.session.subscribe(() => void this.#read()), this.sync.subscribe(() => this.requestUpdate())];
        this.#off = () => offs.forEach(f => f());
        void this.sync.sync();
        // what was changed a moment ago belongs into the list
        void this.session.save().finally(() => this.#read());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
        this.sync.met = null;
        for (const url of this.#pictures.values()) if (url) URL.revokeObjectURL(url);
        this.#pictures.clear();
    }
    protected override firstUpdated(): void {
        this.renderRoot.querySelector('dialog')!.showModal();
    }
    async #read(): Promise<void> {
        this.list = await listProjects().catch(() => []);
    }
    #close = (): void => this.remove();

    /** The picture for a key; drawn when it is first asked for, one after the other. */
    #queue: Promise<void> = Promise.resolve();
    #picture(key: string, load: () => Promise<unknown>): string | null {
        const known = this.#pictures.get(key);
        if (known !== undefined) return known;
        this.#pictures.set(key, null);
        this.#queue = this.#queue.then(async () => {
            if (!this.isConnected) return;
            try {
                const doc: HomeDoc = readHome(await load()).doc;
                this.#pictures.set(key, URL.createObjectURL(new Blob([svgOfPlan(doc)], {type: 'image/svg+xml'})));
                this.requestUpdate();
            } catch (e) {
                console.warn('no picture', key, e);
            }
            // the dialog stays quick to the hand with many houses
            await new Promise(go => setTimeout(go));
        });
        return null;
    }
    async #do(fn: () => Promise<unknown>, close = false): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            const ok = await fn();
            if (close && ok !== false) this.#close();
        } catch (e) {
            console.error(e);
            this.editor.notify(t('io.projects.failed'), 'error');
        } finally {
            this.busy = false;
        }
    }
    /** Those of the server hold what every device did; without it, what this browser remembers. */
    async #states(p: Entry): Promise<void> {
        const there = this.sync.remotes.some(r => r.id === p.id) ? await this.sync.states(p.id).catch(() => null) : null;
        this.versions = there?.map(v => ({time: v.at, rev: v.rev, by: v.by.name})) ?? await listVersions(p.id).catch(() => [] as VersionInfo[]);
        this.of = p;
        this.picked = this.versions[0]?.time ?? null;
    }
    #outside(id: string): void {
        this.#close();
        this.editor.run(id);
    }

    /** Everything there is, here or on the server, the last changed first. */
    #entries(): Entry[] {
        const who = (r?: Remote) => (r ? [r.by.name, r.kind].filter(Boolean) : []);
        const {remotes} = this.sync, there = new Map(remotes.map(r => [r.id, r]));
        const here = (this.list ?? []).map((p): Entry => ({id: p.id, name: p.name, saved: p.saved, key: `${p.id} ${p.rev}`, by: who(there.get(p.id)), here: true}));
        const only = remotes.filter(r => !r.deleted && !here.some(p => p.id === r.id)).map((r): Entry => ({id: r.id, name: r.name, saved: r.saved, key: `${r.id} s${r.rev}`, by: who(r), here: false}));
        return [...here, ...only].toSorted((a, b) => b.saved - a.saved);
    }
    #deleted(): Remote[] {
        return this.sync.remotes.filter(r => r.deleted && !this.list?.some(p => p.id === r.id)).toSorted((a, b) => b.deleted!.at - a.deleted!.at);
    }
    /** what is done to a house needs it here */
    async #with(p: Entry, fn: () => Promise<unknown>): Promise<unknown> {
        if (p.here || await this.sync.have(p.id)) return fn();
        this.editor.notify(t('io.away'), 'error');
        return false;
    }

    #house(p: Entry) {
        const current = p.id === this.session.projectId, picture = this.#picture(p.key, async () => (p.here ? (await loadProject(p.id))?.doc : this.sync.look(p.id)));
        const plan = html`<span class="paper">${picture ? html`<img src=${picture} alt="">` : nothing}</span>`;
        const icon = (name: string, label: string, run: () => void) =>
            html`<button class="btn sm" data-tip=${label} data-tip-side="end" aria-label="${label}: ${p.name}" @click=${run}><sh-icon name=${name} size="16"></sh-icon></button>`;
        const done = (e: Event) => {
            if (this.renaming !== p.id) return;
            this.renaming = null;
            const {value} = e.target as HTMLInputElement;
            void this.#do(() => this.#with(p, () => this.session.rename(value, p.id)));
        };
        return html`<article class="house ${current ? 'current' : ''}" data-id=${p.id}>
            ${this.renaming === p.id ? html`${plan}<div class="field"><input type="text" aria-label=${t('io.projects.rename')} .value=${p.name}
                    ${ref(el => el && queueMicrotask(() => (el as HTMLInputElement).select()))} @blur=${done}
                    @keydown=${(e: KeyboardEvent) => {
                        if (e.key === 'Enter') done(e);
                        if (e.key !== 'Escape') return;
                        e.preventDefault();
                        this.renaming = null;
                    }}></div>`
                : html`<button class="open" @click=${() => void this.#do(() => this.sync.open(p.id), true)}>${plan}<span class="name">${p.name}</span></button>`}
            <div class="foot">${this.deleting === p.id
                ? html`<span class="grow">${t(this.sync.on && knownServer()?.login ? 'io.projects.delete.all' : 'io.projects.delete.ask')}</span>
                    <button class="btn sm danger" id="delete" @click=${() => void this.#do(async () => {
                        await this.sync.remove(p.id);
                        this.deleting = null;
                    })}>${t('io.projects.delete')}</button>
                    <button class="btn sm" @click=${() => (this.deleting = null)}>${t('io.projects.keep')}</button>`
                : html`<span class="grow">${[current ? t('io.projects.current') : when(p.saved), ...p.by].join(' · ')}</span>
                    ${icon('edit', t('io.projects.rename'), () => (this.renaming = p.id))}
                    ${icon('copy', t('file.duplicate'), () => void this.#do(() => this.#with(p, () => this.session.copy(p.id))))}
                    ${icon('history', t('io.versions'), () => void this.#states(p))}
                    ${icon('trash', t('io.projects.delete'), () => (this.deleting = p.id))}`}
            </div>
        </article>`;
    }

    #houses() {
        return html`<header><h2 tabindex="-1" autofocus>${t('io.projects.title')}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            ${this.sync.met ? html`<p class="met">${t('io.met', {names: this.sync.met.join(', ')})}</p>` : nothing}
            <div class="grid scroll">
                <button class="new" id="new" @click=${() => void this.#do(() => this.session.create(), true)}><sh-icon name="plus" size="24"></sh-icon>${t('file.new')}</button>
                ${this.list ? this.#entries().map(p => this.#house(p)) : nothing}
                ${this.bin ? this.#deleted().map(r => html`<article class="house gone" data-id=${r.id}><span class="name">${r.name}</span>
                    <div class="foot"><span class="grow">${r.deleted!.by.name ? t('io.projects.gone.by', {at: when(r.deleted!.at), by: r.deleted!.by.name}) : when(r.deleted!.at)}</span>
                        <button class="btn sm" @click=${() => void this.#do(() => this.sync.bringBack(r.id))}>${t('io.projects.gone.back')}</button></div></article>`) : nothing}
            </div>
            <footer><p>${t(this.sync.on ? 'io.projects.where.server' : knownServer()?.login ? 'io.projects.where.out' : 'io.projects.where')} ${this.bin ? t('io.projects.gone.hint') : ''}</p>
                ${this.#deleted().length ? html`<button class="btn text" id="bin" aria-pressed=${this.bin} @click=${() => (this.bin = !this.bin)}><sh-icon name="trash"></sh-icon>${t('io.projects.gone')}</button>` : nothing}
                <button class="btn text" @click=${() => this.#outside('file.open')}><sh-icon name="folder"></sh-icon>${t('file.open')}</button>
                <button class="btn text" @click=${() => this.#outside('file.save')}><sh-icon name="download"></sh-icon>${t('file.save')}</button></footer>`;
    }

    #earlier(p: Entry) {
        const time = this.picked, rev = this.versions.find(v => v.time === time)?.rev;
        const picture = time === null ? null : this.#picture(`${p.id} v${time}`, () => (rev === undefined ? loadVersion(p.id, time) : this.sync.look(p.id, rev)));
        return html`<header class="sub">
                <button class="btn" id="back" aria-label=${t('io.projects.title')} @click=${() => (this.of = null)}><sh-icon name="back"></sh-icon></button>
                <h2>${t('io.versions.of', {name: p.name})}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            ${time === null ? html`<p class="none">${t('io.versions.none')}</p>` : html`
                <div class="states">
                    <div class="times scroll" role="listbox" aria-label=${t('io.versions')}>
                        ${this.versions.map(v => html`<button role="option" aria-selected=${v.time === time} @click=${() => (this.picked = v.time)}>${when(v.time)}${v.by ? html`<small>${v.by}</small>` : nothing}</button>`)}
                    </div>
                    <div class="paper">${picture ? html`<img src=${picture} alt="">` : nothing}</div>
                </div>
                <footer><p>${t('io.versions.hint')}</p>
                    <button class="btn primary" id="restore" ?disabled=${this.busy} @click=${() => void this.#do(async () =>
                        (await this.sync.open(p.id)) && (rev === undefined ? this.session.restoreVersion(time) : this.session.restoreState(await this.sync.look(p.id, rev, true))), true)}>${t('io.versions.restore')}</button></footer>`}`;
    }

    override render() {
        // the keys belong to the dialog while it is open
        return html`<dialog class="card" aria-label=${t('io.projects.title')} @close=${this.#close} @keydown=${(e: Event) => e.stopPropagation()}
            @pointerdown=${(e: Event) => e.target === e.currentTarget && this.#outsideCard(e as PointerEvent) && this.#close()}>
            ${this.of ? this.#earlier(this.of) : this.#houses()}</dialog>`;
    }
    #outsideCard(e: PointerEvent): boolean {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    }
}
customElements.define('sh-projects', ProjectsDialog);
declare global { interface HTMLElementTagNameMap { 'sh-projects': ProjectsDialog } }

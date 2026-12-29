// "My houses": everything this browser keeps, with a picture of each plan, and the earlier states of a house.
import {css, html, nothing} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {fmtWhen as when, t} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {PHONE, ShElement, controls} from '../ui/base.ts';
import {closeMenu, rowMenu} from '../ui/context-menu.ts';
import '../ui/icons.ts';
import {storeyArea} from '../geom/rooms.ts';
import {listProjects, listVersions, loadProject, loadVersion, type ProjectInfo, type VersionInfo} from './db.ts';
import {namesakes, tellApart} from './names.ts';
import {svgOfPlan} from './plan-picture.ts';
import {knownServer} from './server.ts';
import type {Session} from './session.ts';
import type {House, Question, Remote, Sync} from './sync.ts';
import {readHome} from './validate.ts';

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** What can be done to a house. Its buttons, its rows on a phone and its menu on right click all show this one list. */
interface Deed { id: string; icon: string; label: string; danger?: boolean; run(): void }
/** an earlier state: one of the server has a number */
interface State { time: number; rev?: number; by?: string }

export class ProjectsDialog extends ShElement {
    static override properties = {
        list: {state: true}, question: {state: true}, versions: {state: true}, of: {state: true}, bin: {state: true}, picked: {state: true}, renaming: {state: true}, deleting: {state: true}, more: {state: true}, busy: {state: true},
    };
    static override styles = [controls, css`
        dialog { width: min(860px, calc(100vw - 32px)); height: min(620px, calc(100vh - 48px)); padding: 0; color: inherit; overflow: hidden; }
        dialog[open] { display: flex; flex-direction: column; animation: pop var(--sh-duration) var(--sh-ease); box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-5); border-bottom: 1px solid var(--sh-border); }
        header.sub { padding-left: var(--sh-space-3); }
        h2:focus-visible { box-shadow: none; }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1.2 var(--sh-font); flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .body { flex: 1; min-height: 0; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); grid-auto-rows: max-content; gap: var(--sh-space-4); padding: var(--sh-space-5); }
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
        .name { display: flex; align-items: baseline; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3) 0; font: 600 var(--sh-font-lg) / 1.4 var(--sh-font); white-space: nowrap; }
        .name > span { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
        /* what tells it from the others of its name is never cut off before the name is */
        .tag { flex: none; max-width: 70%; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); background: var(--sh-hover); color: var(--sh-text); font: 500 var(--sh-font-sm) / 20px var(--sh-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .about { margin: 0; padding: var(--sh-space-1) var(--sh-space-3) 0; color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; flex: 1; }
        .about b { font-weight: 600; color: var(--sh-primary-text); }
        .field { padding: var(--sh-space-1) var(--sh-space-2) 0; }
        .foot { display: flex; align-items: center; justify-content: flex-end; gap: var(--sh-space-1); padding: 0 var(--sh-space-1) var(--sh-space-1) var(--sh-space-3); color: var(--sh-text-muted); font-size: var(--sh-font-sm); min-height: 36px; }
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
        .same { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sh-space-1) var(--sh-space-3); margin: var(--sh-space-4) var(--sh-space-5) 0; padding: var(--sh-space-1) var(--sh-space-1) var(--sh-space-1) var(--sh-space-3);
            background: var(--sh-surface-sub); border-radius: var(--sh-radius-md); }
        .same span { flex: 1; min-width: 160px; }
        .which .house { cursor: default; }
        .which .pick { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); padding: var(--sh-space-3); }
        .which .pick .primary { flex: 1 0 auto; }
        .grid.which { grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr)); }
        header.ask h2 { white-space: normal; }
        .times small { margin-left: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .house.gone { align-self: start; border-style: dashed; color: var(--sh-text-muted); }
        .states .paper { height: auto; min-height: 0; border: 0; padding: var(--sh-space-5); }
        .states .paper img { width: 100%; height: 100%; }
        .none { padding: var(--sh-space-6) var(--sh-space-5); color: var(--sh-text-muted); max-width: 460px; }
        @media (max-width: 720px) {
            dialog.card { width: 100vw; max-width: none; height: 100dvh; max-height: none; margin: 0; border: 0; border-radius: 0;
                padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
            header { padding: var(--sh-space-1) var(--sh-space-1) var(--sh-space-1) var(--sh-space-4); }
            header.sub { padding-left: var(--sh-space-1); }
            .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); }
            /* the picture above, the times below it, each on one line */
            .states { grid-template-columns: 1fr; grid-template-rows: minmax(0, 2fr) minmax(0, 3fr); }
            .states .paper { order: -1; padding: var(--sh-space-3); border-bottom: 1px solid var(--sh-border); }
            .times { border: 0; }
            .times button { height: var(--sh-touch); font-size: var(--sh-font-lg); }
            #restore { flex: 1; }
            .row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
            .row .open { display: grid; grid-template-columns: 104px minmax(0, 1fr); min-height: 96px; }
            .row .open:focus-visible { border-radius: var(--sh-radius-lg); }
            .row .paper { height: 100%; min-height: 96px; border: 0; padding: var(--sh-space-2); }
            .row .about { display: block; padding-bottom: var(--sh-space-2); font-size: var(--sh-font-md); }
            .row .acts, .row .sure { grid-column: 1 / -1; border-top: 1px solid var(--sh-border); }
            .act { display: flex; align-items: center; gap: var(--sh-space-3); width: 100%; height: 48px; padding: 0 var(--sh-space-4); font-size: var(--sh-font-lg); text-align: left; }
            .act:active { background: var(--sh-active); }
            /* what deletes stands apart */
            .act.danger { color: var(--sh-danger); border-top: 1px solid var(--sh-border); margin-top: var(--sh-space-2); height: 52px; }
            .sure { display: flex; flex-wrap: wrap; gap: var(--sh-space-3); padding: var(--sh-space-4); }
            .sure p { margin: 0; flex: 1 0 100%; font-size: var(--sh-font-lg); line-height: 1.45; }
            .sure .btn { flex: 1; font-size: var(--sh-font-lg); }
            footer { flex-wrap: wrap; justify-content: center; }
            footer p { flex: 1 0 100%; font-size: var(--sh-font-sm); }
            .grid { padding: var(--sh-space-4); }
            .met { padding: var(--sh-space-4) var(--sh-space-4) 0; font-size: var(--sh-font-lg); }
            .same { margin: var(--sh-space-4) var(--sh-space-4) 0; }
            /* the houses come first where there is little room */
            .new { min-height: 56px; grid-auto-flow: column; align-items: center; } .paper { height: 110px; } .house .paper img { height: 86px; }
            /* two of them have to be seen at once: the picture beside the words */
            .which .house { display: grid; grid-template-columns: 120px minmax(0, 1fr); grid-template-rows: auto 1fr auto; }
            .which .paper { grid-row: 1 / 3; height: auto; min-height: 104px; border: 0; padding: var(--sh-space-2); }
            .which .about { font-size: var(--sh-font-md); }
            .which .pick { grid-column: 1 / -1; }
            .which .btn { min-height: var(--sh-touch); }
        }
    `];
    protected override watch = ['lang'] as const;
    declare session: Session;
    declare sync: Sync;
    /** the ways in from outside belong to the actions */
    declare list: ProjectInfo[] | null;
    /** which one to go on with? null: the plain list */
    declare question: Question | null;
    declare of: House | null;
    declare versions: State[];
    declare picked: number | null;
    declare renaming: Id | null;
    declare deleting: Id | null;
    /** on a phone: the house whose actions are shown */
    declare more: Id | null;
    declare busy: boolean;
    /** the deleted ones are shown */
    declare bin: boolean;
    /** object URLs of the plans by project and save, or version */
    #pictures = new Map<string, string | null>();
    /** what is in them, by the same key */
    #sizes = new Map<string, {rooms: number; area: number}>();
    #off: (() => void) | undefined;

    constructor() {
        super();
        this.list = null;
        this.question = null;
        this.of = null;
        this.versions = [];
        this.picked = null;
        this.renaming = null;
        this.deleting = null;
        this.more = null;
        this.busy = false;
        this.bin = false;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        const offs = [this.session.subscribe(() => void this.#read()), this.sync.subscribe(() => { this.#asked(); this.requestUpdate(); })];
        const turned = () => this.requestUpdate();
        PHONE?.addEventListener('change', turned);
        offs.push(() => PHONE?.removeEventListener('change', turned));
        this.#off = () => offs.forEach(f => f());
        this.#asked();
        void this.sync.renew();
        // what was changed a moment ago belongs into the list
        void this.session.save().finally(() => this.#read());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
        this.#answered();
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
    /** a question that comes while the list is open is asked there */
    #asked(): void {
        if (!this.sync.question || this.question === this.sync.question) return;
        this.question = this.sync.question;
        this.of = null;
    }
    /** Whatever was chosen, or nothing: they have been seen beside each other. The list goes on saying that there are several. */
    #answered(): void {
        if (!this.question) return;
        this.sync.question = null;
        this.sync.seen(this.question.ids);
        this.question = null;
    }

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
                this.#sizes.set(key, {rooms: Object.values(doc.rooms).filter(r => !r.hidden).length, area: doc.levels.reduce((sum, l) => sum + storeyArea(doc, l.id).area, 0)});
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
    async #states(p: House): Promise<void> {
        const there = this.sync.remotes.some(r => r.id === p.id) ? await this.sync.states(p.id).catch(() => null) : null;
        this.versions = there?.map(v => ({time: v.at, rev: v.rev, by: v.by.name})) ?? await listVersions(p.id).catch(() => [] as VersionInfo[]);
        this.of = p;
        this.picked = this.versions[0]?.time ?? null;
    }
    #outside(id: string): void {
        this.#close();
        this.editor.run(id);
    }

    #deleted(): Remote[] {
        return this.sync.remotes.filter(r => r.deleted && !this.list?.some(p => p.id === r.id)).toSorted((a, b) => b.deleted!.at - a.deleted!.at);
    }
    /** what is done to a house needs it here */
    async #with(p: House, fn: () => Promise<unknown>): Promise<unknown> {
        if (p.here || await this.sync.have(p.id)) return fn();
        this.editor.notify(t('io.away'), 'error');
        return false;
    }

    #plan(p: House) {
        const picture = this.#picture(p.key, async () => (p.here ? (await loadProject(p.id))?.doc : this.sync.look(p.id)));
        return html`<span class="paper">${picture ? html`<img src=${picture} alt="">` : nothing}</span>`;
    }
    /** "zuletzt geändert von Anna am iPhone, heute, 16:03" */
    #changed(p: House): string {
        return t(`io.changed.${p.by && p.kind ? 'who.on' : p.by ? 'who' : p.kind ? 'on' : 'at'}`, {by: p.by, on: p.kind ? t(`io.on.${p.kind}`) : '', at: when(p.saved)});
    }
    #about(p: House) {
        return p.id === this.session.projectId ? html`<b>${t('io.projects.current')}</b> · ${this.#changed(p)}` : capital(this.#changed(p));
    }
    #name = (p: House, tag: string | undefined) => html`<span class="name"><span>${p.name}</span>${tag ? html`<span class="tag">${tag}</span>` : nothing}</span>`;
    #renamer(p: House) {
        const done = (e: Event) => {
            if (this.renaming !== p.id) return;
            this.renaming = null;
            const {value} = e.target as HTMLInputElement;
            void this.#do(() => this.#with(p, () => this.session.rename(value, p.id)));
        };
        return html`<div class="field"><input type="text" aria-label=${t('io.projects.rename')} .value=${p.name}
            ${ref(el => el && queueMicrotask(() => (el as HTMLInputElement).select()))} @blur=${done}
            @keydown=${(e: KeyboardEvent) => {
                if (e.key === 'Enter') done(e);
                if (e.key !== 'Escape') return;
                e.preventDefault();
                this.renaming = null;
            }}></div>`;
    }

    #deeds(p: House): Deed[] {
        return [
            {id: 'rename', icon: 'edit', label: t('io.projects.rename'), run: () => { this.renaming = p.id; this.more = null; }},
            {id: 'copy', icon: 'copy', label: t('file.duplicate'), run: () => { this.more = null; void this.#do(() => this.#with(p, () => this.session.copy(p.id))); }},
            {id: 'versions', icon: 'history', label: t('io.versions'), run: () => void this.#states(p)},
            // asked once more in the place of the buttons, which on a phone lie behind one
            {id: 'delete', icon: 'trash', label: t('io.projects.delete.this'), danger: true, run: () => { this.more = p.id; this.deleting = p.id; }},
        ];
    }
    /** the house whose menu is open */
    #asking: Id | null = null;
    #menu = (e: MouseEvent, p: House, called: string): void => {
        if (this.renaming === p.id || this.deleting === p.id) return;
        const line = ({id, icon, label, danger, run}: Deed) => ({id: `house.${id}`, icon, label, run, ...(danger ? {danger} : {})}), deeds = this.#deeds(p);
        this.#asking = p.id;
        rowMenu(this.editor, () => ({title: called, groups: [
            {entries: [{id: 'house.open', icon: 'folder', label: t('io.projects.open'), run: () => this.#go(p)}]},
            {entries: deeds.filter(d => !d.danger).map(line)}, {entries: deeds.filter(d => d.danger).map(line)},
        ]}), e, this.renderRoot.querySelector('dialog')!);
    };
    #go(p: House): void {
        void this.#do(() => this.sync.open(p.id), true);
    }
    /** another device may delete a house while its menu is open */
    protected override updated(): void {
        if (!this.#asking || this.sync.houses(this.list ?? []).some(p => p.id === this.#asking)) return;
        this.#asking = null;
        closeMenu();
    }

    /** On a phone: one house per row, and what can be done to it behind one button, each with its word. */
    #row(p: House, tag: string | undefined) {
        const called = tag ? t('io.tagged', {name: p.name, tag}) : p.name, more = this.more === p.id, there = this.sync.remotes.some(r => r.id === p.id);
        return html`<article class="house row ${p.id === this.session.projectId ? 'current' : ''}" data-id=${p.id} @contextmenu=${(e: MouseEvent) => this.#menu(e, p, called)}>
            ${this.renaming === p.id ? html`<div class="open">${this.#plan(p)}<div>${this.#renamer(p)}</div></div>`
                : html`<button class="open" @click=${() => this.#go(p)}>${this.#plan(p)}<span>${this.#name(p, tag)}<span class="about">${this.#about(p)}</span></span></button>
                    <button class="btn more" aria-expanded=${more} aria-label=${t('io.projects.more', {name: called})} @click=${() => { this.more = more ? null : p.id; this.deleting = null; }}><sh-icon name="more"></sh-icon></button>`}
            ${!more ? nothing : this.deleting === p.id ? html`<div class="sure" role="alertdialog" aria-label=${t('io.projects.delete')}>
                    <p>${t(there && knownServer()?.login ? 'io.projects.delete.sure.all' : there ? 'io.projects.delete.sure.back' : 'io.projects.delete.sure', {name: called})}</p>
                    <button class="btn outline" @click=${() => (this.deleting = null)}>${t('io.projects.keep')}</button>
                    <button class="btn outline danger" id="delete" @click=${() => void this.#do(async () => {
                        await this.sync.remove(p.id);
                        this.deleting = null;
                        this.more = null;
                    })}>${t('io.projects.delete')}</button></div>`
                : html`<div class="acts">${this.#deeds(p).map(d => html`<button class="act ${d.danger ? 'danger' : ''}" @click=${d.run}><sh-icon name=${d.icon}></sh-icon>${d.label}</button>`)}</div>`}
        </article>`;
    }

    #house(p: House, tag: string | undefined) {
        if (PHONE?.matches) return this.#row(p, tag);
        const current = p.id === this.session.projectId, plan = this.#plan(p), called = tag ? t('io.tagged', {name: p.name, tag}) : p.name;
        const button = ({icon, label, danger, run}: Deed) => {
            const word = danger ? t('io.projects.delete') : label;
            return html`<button class="btn sm" data-tip=${word} data-tip-side="end" aria-label="${word}: ${called}" @click=${run}><sh-icon name=${icon} size="16"></sh-icon></button>`;
        };
        return html`<article class="house ${current ? 'current' : ''}" data-id=${p.id} @contextmenu=${(e: MouseEvent) => this.#menu(e, p, called)}>
            ${this.renaming === p.id ? html`${plan}${this.#renamer(p)}`
                : html`<button class="open" @click=${() => this.#go(p)}>${plan}${this.#name(p, tag)}</button>`}
            <p class="about">${this.#about(p)}</p>
            <div class="foot">${this.deleting === p.id
                ? html`<span class="grow">${t(this.sync.on && knownServer()?.login ? 'io.projects.delete.all' : 'io.projects.delete.ask')}</span>
                    <button class="btn sm danger" id="delete" @click=${() => void this.#do(async () => {
                        await this.sync.remove(p.id);
                        this.deleting = null;
                    })}>${t('io.projects.delete')}</button>
                    <button class="btn sm" @click=${() => (this.deleting = null)}>${t('io.projects.keep')}</button>`
                : this.#deeds(p).map(button)}
            </div>
        </article>`;
    }

    #houses() {
        const all = this.sync.houses(this.list ?? []), tags = tellApart(all, when);
        return html`<header><h2 tabindex="-1" autofocus>${t('io.projects.title')}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            <div class="scroll body">
            ${this.list ? namesakes(all).map(g => html`<div class="same"><span>${t('io.same', {n: g.length, name: g[0]!.name.trim()})}</span>
                <button class="btn outline" @click=${() => (this.question = {ids: g.map(h => h.id), names: null})}>${t('io.same.compare')}</button></div>`) : nothing}
            <div class="grid">
                <button class="new" id="new" @click=${() => void this.#do(() => this.session.create(), true)}><sh-icon name="plus" size="24"></sh-icon>${t('file.new')}</button>
                ${this.list ? all.map(p => this.#house(p, tags.get(p.id))) : nothing}
                ${this.bin ? this.#deleted().map(r => html`<article class="house gone" data-id=${r.id}><span class="name"><span>${r.name}</span></span>
                    <div class="foot"><span class="grow">${r.deleted!.by.name ? t('io.projects.gone.by', {at: when(r.deleted!.at), by: r.deleted!.by.name}) : when(r.deleted!.at)}</span>
                        <button class="btn sm" @click=${() => void this.#do(() => this.sync.bringBack(r.id))}>${t('io.projects.gone.back')}</button></div></article>`) : nothing}
            </div></div>
            <footer><p>${t(this.sync.on ? 'io.projects.where.server' : knownServer()?.login ? 'io.projects.where.out' : 'io.projects.where')} ${this.bin ? t('io.projects.gone.hint') : ''}</p>
                ${this.#deleted().length ? html`<button class="btn text" id="bin" aria-pressed=${this.bin} @click=${() => (this.bin = !this.bin)}><sh-icon name="trash"></sh-icon>${t('io.projects.gone')}</button>` : nothing}
                <button class="btn text" @click=${() => this.#outside('file.open')}><sh-icon name="folder"></sh-icon>${t('file.open')}</button>
                <button class="btn text" @click=${() => this.#outside('file.save')}><sh-icon name="download"></sh-icon>${t('file.save')}</button></footer>`;
    }

    /** A few houses beside each other, with everything one knows them by. Nothing happens to any of them. */
    #which(q: Question) {
        const all = this.sync.houses(this.list ?? []), tags = tellApart(all, when), few = q.ids.flatMap(id => all.find(h => h.id === id) ?? []), two = few.length === 2;
        const size = (p: House) => {
            const s = this.#sizes.get(p.key);
            return s ? t(s.rooms === 0 ? 'io.has.none' : s.rooms === 1 ? 'io.has.room' : 'io.has.rooms', {n: s.rooms, area: Math.round(s.area)}) : '';
        };
        return html`<header class="ask"><h2 tabindex="-1" autofocus>${t('io.which')}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            <div class="scroll body">
            <p class="met">${q.names ? t(two && q.names.length === 1 ? 'io.met.two' : 'io.met', {names: q.names.map(name => t('io.quoted', {name})).join(', ')}) : few[0] ? t('io.same.differ', {n: few.length, name: few[0].name.trim()}) : nothing}</p>
            <div class="grid which">${few.map(p => html`<article class="house ${p.id === this.session.projectId ? 'current' : ''}" data-id=${p.id}>
                ${this.#plan(p)}${this.renaming === p.id ? this.#renamer(p) : this.#name(p, tags.get(p.id))}
                <p class="about">${this.#about(p)}<br>${[size(p), p.talk ? t('io.has.talk') : ''].filter(Boolean).join(' · ')}</p>
                <div class="pick"><button class="btn primary" @click=${() => void this.#do(() => this.sync.open(p.id), true)}>${t('io.which.this')}</button>
                    <button class="btn text" @click=${() => (this.renaming = p.id)}>${t('io.projects.rename')}</button></div></article>`)}</div></div>
            <footer><p>${t(two ? 'io.which.rest.two' : 'io.which.rest')}</p><button class="btn text" id="all" @click=${() => this.#answered()}>${t('io.which.all')}</button></footer>`;
    }

    #earlier(p: House) {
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
            ${this.of ? this.#earlier(this.of) : this.question && this.list ? this.#which(this.question) : this.#houses()}</dialog>`;
    }
    #outsideCard(e: PointerEvent): boolean {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    }
}
customElements.define('sh-projects', ProjectsDialog);
declare global { interface HTMLElementTagNameMap { 'sh-projects': ProjectsDialog } }

// "My houses": everything this browser keeps, with a picture of each plan, and the earlier states of a house.
import {css, html, nothing} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {language, t} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {ShElement, controls} from '../ui/base.ts';
import '../ui/icons.ts';
import {listProjects, listVersions, loadProject, loadVersion, type ProjectInfo, type VersionInfo} from './db.ts';
import {svgOfPlan} from './plan-picture.ts';
import type {Session} from './session.ts';
import {readHome} from './validate.ts';

/** "today, 14:20"; the year only when it is another one */
export function when(time: number, now = new Date()): string {
    const d = new Date(time), lang = language();
    const clock = d.toLocaleTimeString(lang, {hour: '2-digit', minute: '2-digit'});
    const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
    const day = days === 0 || days === 1
        ? new Intl.RelativeTimeFormat(lang, {numeric: 'auto'}).format(-days, 'day')
        : d.toLocaleDateString(lang, {day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : {year: 'numeric'})});
    return `${day}, ${clock}`;
}

export class ProjectsDialog extends ShElement {
    static override properties = {
        list: {state: true}, versions: {state: true}, of: {state: true}, picked: {state: true}, renaming: {state: true}, deleting: {state: true}, busy: {state: true},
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
        .foot .grow { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
        .states .paper { height: auto; min-height: 0; border: 0; padding: var(--sh-space-5); }
        .states .paper img { width: 100%; height: 100%; }
        .none { padding: var(--sh-space-6) var(--sh-space-5); color: var(--sh-text-muted); max-width: 460px; }
        @media (max-width: 640px) { .states { grid-template-columns: 150px 1fr; } footer p { display: none; } }
    `];
    protected override watch = ['lang'] as const;
    declare session: Session;
    /** the ways in from outside belong to the actions */
    declare list: ProjectInfo[] | null;
    declare of: ProjectInfo | null;
    declare versions: VersionInfo[];
    declare picked: number | null;
    declare renaming: Id | null;
    declare deleting: Id | null;
    declare busy: boolean;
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
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = this.session.subscribe(() => void this.#read());
        // what was changed a moment ago belongs into the list
        void this.session.save().finally(() => this.#read());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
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
    async #states(p: ProjectInfo): Promise<void> {
        this.versions = await listVersions(p.id).catch(() => []);
        this.of = p;
        this.picked = this.versions[0]?.time ?? null;
    }
    #outside(id: string): void {
        this.#close();
        this.editor.run(id);
    }

    #house(p: ProjectInfo) {
        const current = p.id === this.session.projectId, picture = this.#picture(`${p.id} ${p.rev}`, async () => (await loadProject(p.id))?.doc);
        const plan = html`<span class="paper">${picture ? html`<img src=${picture} alt="">` : nothing}</span>`;
        const icon = (name: string, label: string, run: () => void) =>
            html`<button class="btn sm" data-tip=${label} data-tip-side="end" aria-label="${label}: ${p.name}" @click=${run}><sh-icon name=${name} size="16"></sh-icon></button>`;
        const done = (e: Event) => {
            if (this.renaming !== p.id) return;
            this.renaming = null;
            void this.session.rename((e.target as HTMLInputElement).value, p.id);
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
                : html`<button class="open" @click=${() => void this.#do(() => this.session.open(p.id), true)}>${plan}<span class="name">${p.name}</span></button>`}
            <div class="foot">${this.deleting === p.id
                ? html`<span class="grow">${t('io.projects.delete.ask')}</span>
                    <button class="btn sm danger" id="delete" @click=${() => void this.#do(async () => {
                        await this.session.remove(p.id);
                        this.deleting = null;
                    })}>${t('io.projects.delete')}</button>
                    <button class="btn sm" @click=${() => (this.deleting = null)}>${t('io.projects.keep')}</button>`
                : html`<span class="grow">${current ? t('io.projects.current') : when(p.saved)}</span>
                    ${icon('edit', t('io.projects.rename'), () => (this.renaming = p.id))}
                    ${icon('copy', t('file.duplicate'), () => void this.#do(() => this.session.copy(p.id)))}
                    ${icon('history', t('io.versions'), () => void this.#states(p))}
                    ${icon('trash', t('io.projects.delete'), () => (this.deleting = p.id))}`}
            </div>
        </article>`;
    }

    #houses() {
        return html`<header><h2 tabindex="-1" autofocus>${t('io.projects.title')}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            <div class="grid scroll">
                <button class="new" id="new" @click=${() => void this.#do(() => this.session.create(), true)}><sh-icon name="plus" size="24"></sh-icon>${t('file.new')}</button>
                ${this.list?.map(p => this.#house(p))}
            </div>
            <footer><p>${t('io.projects.where')}</p>
                <button class="btn text" @click=${() => this.#outside('file.open')}><sh-icon name="folder"></sh-icon>${t('file.open')}</button>
                <button class="btn text" @click=${() => this.#outside('file.save')}><sh-icon name="download"></sh-icon>${t('file.save')}</button></footer>`;
    }

    #earlier(p: ProjectInfo) {
        const time = this.picked, picture = time === null ? null : this.#picture(`${p.id} v${time}`, () => loadVersion(p.id, time));
        return html`<header class="sub">
                <button class="btn" id="back" aria-label=${t('io.projects.title')} @click=${() => (this.of = null)}><sh-icon name="back"></sh-icon></button>
                <h2>${t('io.versions.of', {name: p.name})}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            ${time === null ? html`<p class="none">${t('io.versions.none')}</p>` : html`
                <div class="states">
                    <div class="times scroll" role="listbox" aria-label=${t('io.versions')}>
                        ${this.versions.map(v => html`<button role="option" aria-selected=${v.time === time} @click=${() => (this.picked = v.time)}>${when(v.time)}</button>`)}
                    </div>
                    <div class="paper">${picture ? html`<img src=${picture} alt="">` : nothing}</div>
                </div>
                <footer><p>${t('io.versions.hint')}</p>
                    <button class="btn primary" id="restore" ?disabled=${this.busy} @click=${() => void this.#do(async () =>
                        (await this.session.open(p.id)) && this.session.restoreVersion(time), true)}>${t('io.versions.restore')}</button></footer>`}`;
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

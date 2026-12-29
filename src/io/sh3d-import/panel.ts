// The two things an import shows: a small card while it runs, and what was taken over when somebody asks for it.
import {css, html, nothing} from 'lit';
import {t} from '../../i18n/index.ts';
import {ShElement, controls} from '../../ui/base.ts';
import type {ImportReport, Lost} from './import.ts';
import './strings.ts';

const KINDS = [
    ['levels', 'level'], ['walls', 'wall'], ['rooms', 'room'], ['doors', 'door'], ['windows', 'window'], ['stairs', 'stair'],
    ['furniture', 'piece'], ['lamps', 'lamp'], ['dimensions', 'dimension'],
] as const;
const counted = (r: ImportReport, few = false): string[] =>
    KINDS.filter(([k]) => r[k] > 0).slice(0, few ? 5 : undefined).map(([k, one]) => `${r[k]} ${t(`import.${r[k] === 1 ? one : k}`)}`);
export const summary = (r: ImportReport): string => counted(r, true).join(', ');

/** What became of the stairs, which are furniture there. */
export interface StairsMade { done: {name: string; told: string[]}[]; /** stayed furniture */ left: number; back(): void }

export class ImportPanel extends ShElement {
    static override properties = {file: {state: true}, share: {state: true}, report: {state: true}, stairs: {state: true}};
    static override styles = [controls, css`
        .run { position: fixed; left: 50%; top: 40%; transform: translate(-50%, -50%); z-index: 40; width: 320px; padding: var(--sh-space-4); display: grid; gap: var(--sh-space-3); }
        .run .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .bar { height: 4px; border-radius: var(--sh-radius-full); background: var(--sh-hover); overflow: hidden; }
        .bar i { display: block; height: 100%; background: var(--sh-primary); border-radius: inherit; transition: width 200ms linear; }
        .run .btn { justify-self: end; }
        dialog { width: 440px; max-width: calc(100vw - 32px); padding: var(--sh-space-5); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); background: var(--sh-surface);
            color: var(--sh-text); box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        h2 { margin: 0 0 var(--sh-space-3); font-size: var(--sh-font-xl); font-weight: 600; }
        h3 { margin: var(--sh-space-4) 0 var(--sh-space-1); font-size: var(--sh-font-sm); font-weight: 600; color: var(--sh-text-muted); }
        p, ul { margin: 0; }
        ul { padding-left: 18px; }
        li { margin: 2px 0; }
        ul + .btn { margin-top: var(--sh-space-2); }
        footer { display: flex; justify-content: flex-end; margin-top: var(--sh-space-5); }
    `];
    declare file: string | null;
    declare share: number;
    declare report: ImportReport | null;
    declare stairs: StairsMade | null;
    #cancel: (() => void) | null = null;

    constructor() {
        super();
        this.file = null;
        this.share = 0;
        this.report = null;
        this.stairs = null;
    }
    start(file: string, cancel: () => void): void {
        this.#cancel = cancel;
        this.share = 0;
        this.file = file;
    }
    stop(): void {
        this.file = null;
    }
    show(report: ImportReport, stairs: StairsMade | null = null): void {
        this.stairs = stairs;
        this.report = report;
        void this.updateComplete.then(() => this.renderRoot.querySelector('dialog')?.showModal());
    }

    override render() {
        const r = this.report, s = this.stairs;
        return html`${this.file === null ? nothing : html`<div class="run card" role="status">
                <span class="name">${t('import.running', {file: this.file})}</span>
                <div class="bar"><i style="width:${Math.round(this.share * 100)}%"></i></div>
                <button class="btn text" @click=${() => this.#cancel?.()}>${t('import.cancel')}</button>
            </div>`}
            ${/* the shell's shortcuts would swallow Esc */ r ? html`<dialog @close=${() => (this.report = null)} @keydown=${(e: Event) => e.stopPropagation()} @click=${(e: Event) => e.target === e.currentTarget && (e.currentTarget as HTMLDialogElement).close()}>
                <h2>${t('import.details')}</h2>
                <p>${counted(r).join(', ')}</p>
                ${r.joined || r.roofs || Object.keys(r.lost).length ? html`<h3>${t('import.good')}</h3><ul>
                    ${r.joined ? html`<li>${t('import.joined', {n: r.joined})}</li>` : nothing}
                    ${r.roofs ? html`<li>${t('import.roofs', {n: r.roofs})}</li>` : nothing}
                    ${(Object.entries(r.lost) as [Lost, number][]).map(([k, n]) => html`<li>${t(`import.lost.${k}`, {n})}</li>`)}
                </ul>` : nothing}
                ${s ? html`<h3>${t('import.stairs')}</h3>
                    ${s.done.length ? html`<p>${t(s.done.length === 1 ? 'import.stairs.one' : 'import.stairs.many', {n: s.done.length})}.</p>
                        <ul>${s.done.map(x => html`<li>${x.name || t('ui.stairs.one')}${x.told.length ? html`: ${x.told.join('. ')}` : nothing}</li>`)}</ul>
                        <button class="btn outline" id="stairs-back" @click=${() => {
                            s.back();
                            this.stairs = {...s, done: [], left: s.left + s.done.length};
                        }}>${t('import.stairs.back')}</button>` : nothing}
                    ${s.left ? html`<p>${t('import.stairs.left', {n: s.left})}</p>` : nothing}` : nothing}
                <footer><button class="btn primary" autofocus @click=${() => this.renderRoot.querySelector('dialog')?.close()}>${t('import.close')}</button></footer>
            </dialog>` : nothing}`;
    }
}
customElements.define('sh-import-panel', ImportPanel);

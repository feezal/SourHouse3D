// The settings for a person's own AI program: whether any may in, which ones, and what each may; and the one moment in which a new key is seen. The
// door itself is in the main process (desktop/main/mcp.mjs), what is behind it in src/mcp.
import {css, html, LitElement, nothing, type TemplateResult} from 'lit';
import {fmtWhen, t} from '../i18n/index.ts';
import type {KnownProgram, McpState, NewProgram} from '../mcp/contract.ts';
import {controls} from '../ui/base.ts';
import '../ui/icons.ts';
import {SETUPS, type Setup} from './mcp-setups.ts';
import './mcp-strings.ts';

type View = {is: 'list'} | {is: 'add'; setup: Setup; may: boolean; short: boolean} | {is: 'key'; setup: Setup; name: string; text: string; copied: boolean; laid: string};
const nameOf = (s: Setup): string => s.name ?? t(`mcp.kind.${s.kind}`);

export class McpDialog extends LitElement {
    static override properties = {state: {state: true}, view: {state: true}, busy: {state: true}, fault: {state: true}, sure: {state: true}};
    static override styles = [controls, css`
        dialog { width: min(560px, calc(100vw - 48px)); max-height: calc(100vh - 48px); padding: 0; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); background: var(--sh-surface); color: var(--sh-text); box-shadow: var(--sh-shadow-3); }
        dialog[open] { display: flex; flex-direction: column; }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-4); border-bottom: 1px solid var(--sh-border); }
        header.sub { padding-left: var(--sh-space-3); }
        h2 { flex: 1; margin: 0; font: 600 var(--sh-font-xl) / 1.3 var(--sh-font); }
        h3 { margin: 0; font: 600 var(--sh-font-md) / 1.5 var(--sh-font); }
        .body { display: flex; flex-direction: column; gap: var(--sh-space-3); padding: var(--sh-space-4); line-height: 1.5; min-height: 0; }
        p { margin: 0; }
        .quiet { color: var(--sh-text-muted); }
        small { font-size: var(--sh-font-sm); color: var(--sh-text-muted); overflow-wrap: anywhere; }
        .fault { color: var(--sh-danger); }
        .row { display: flex; align-items: center; justify-content: space-between; gap: var(--sh-space-3); }
        .row > :first-child { display: flex; flex-direction: column; min-width: 0; }
        .main b { font-weight: 600; }
        .switch { width: 32px; height: 18px; border-radius: 9px; background: var(--sh-border-strong); position: relative; transition: background var(--sh-duration) var(--sh-ease); flex: none; }
        .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--sh-surface); transition: transform var(--sh-duration) var(--sh-ease); }
        .switch[aria-checked='true'] { background: var(--sh-primary-fill); }
        .switch[aria-checked='true']::after { transform: translateX(14px); }
        ul { list-style: none; margin: 0; padding: 0; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); }
        ul li { padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-3) var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-1); }
        ul li + li { border-top: 1px solid var(--sh-border); }
        ul b { font-weight: 600; overflow-wrap: anywhere; }
        .options { display: flex; flex-wrap: wrap; gap: var(--sh-space-1) var(--sh-space-5); }
        .options label { display: inline-flex; align-items: center; gap: var(--sh-space-2); cursor: pointer; }
        .notes { display: flex; flex-direction: column; gap: var(--sh-space-1); padding: var(--sh-space-3); background: var(--sh-surface-sub); border-radius: var(--sh-radius-md); font-size: var(--sh-font-sm); }
        .kinds { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: var(--sh-space-2); }
        .kinds button { min-height: var(--sh-control-lg); padding: var(--sh-space-1) var(--sh-space-3); border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); text-align: left; }
        .kinds button:hover { background: var(--sh-hover); }
        .kinds button[aria-checked='true'] { border-color: var(--sh-primary); background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .field { display: flex; flex-direction: column; gap: var(--sh-space-1); font-weight: 600; }
        .field input { font-weight: 400; }
        pre { margin: 0; padding: var(--sh-space-3); background: var(--sh-surface-sub); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); font: 400 var(--sh-font-sm) / 1.5 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
        ol { margin: 0; padding-left: var(--sh-space-5); display: flex; flex-direction: column; gap: var(--sh-space-3); }
        ol .btn { margin: var(--sh-space-2) var(--sh-space-2) 0 0; }
        ol pre { margin-top: var(--sh-space-2); }
        footer { display: flex; align-items: center; justify-content: flex-end; gap: var(--sh-space-2); padding: 0 var(--sh-space-4) var(--sh-space-4); }
        footer .left { margin-right: auto; }
    `];
    declare state: McpState | null;
    declare view: View;
    declare busy: boolean;
    declare fault: string;
    /** the program that is asked about once more before it goes: its key cannot be brought back */
    declare sure: string;
    #look: ReturnType<typeof setInterval> | undefined;
    constructor() {
        super();
        this.state = null;
        this.view = {is: 'list'};
        this.busy = false;
        this.fault = '';
        this.sure = '';
    }
    override firstUpdated(): void {
        this.renderRoot.querySelector('dialog')!.showModal();
        void this.#ask(window.sourhouseDesktop.mcp('state'));
        // when a program asks for the first time that is to be seen here, and also that the address is free again
        this.#look = setInterval(() => { if (!this.busy && this.view.is === 'list') void window.sourhouseDesktop.mcp('state').then(s => (this.state = s)).catch(() => {}); }, 2000);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        clearInterval(this.#look);
    }
    async #ask(answer: Promise<McpState>): Promise<void> {
        this.busy = true;
        try {
            this.state = await answer;
        } catch (e) {
            console.error('mcp', e);
        } finally {
            this.busy = false;
        }
    }
    #change(id: string, patch: Partial<NewProgram>): void {
        void this.#ask(window.sourhouseDesktop.mcp('change', {id, ...patch}));
    }
    async #askFirst(id: string): Promise<void> {
        this.sure = id;
        await this.updateComplete;
        this.renderRoot.querySelector<HTMLElement>('[data-remove]')?.focus();
    }
    #choose(setup: Setup): void {
        this.view = {is: 'add', setup, may: this.view.is === 'add' ? this.view.may : true, short: setup.set === 'short'};
    }
    async #add(e: Event): Promise<void> {
        e.preventDefault();
        const v = this.view;
        if (this.busy || v.is !== 'add') return;
        this.busy = true;
        const {setup} = v, name = this.renderRoot.querySelector<HTMLInputElement>('#name')!.value.trim() || (setup.name ?? t('mcp.name.other'));
        try {
            const {key, state} = await window.sourhouseDesktop.mcp('add', {name, may: v.may ? 'change' : 'read', set: v.short ? 'short' : 'full'});
            this.state = state;
            this.view = {is: 'key', setup, name, text: setup.text?.({address: this.#address(state), key, between: state.between}) ?? key, copied: false, laid: ''};
        } catch (error) {
            console.error('mcp', error);
        } finally {
            this.busy = false;
        }
    }
    #address = (s: McpState): string => `http://127.0.0.1:${s.port}/mcp`;
    async #copy(): Promise<void> {
        const v = this.view;
        if (v.is !== 'key') return;
        this.fault = '';
        try {
            await navigator.clipboard.writeText(v.text);
            this.view = {...v, copied: true};
        } catch {
            this.fault = t('mcp.copy.failed');
        }
    }
    async #package(): Promise<void> {
        const v = this.view;
        if (v.is !== 'key') return;
        this.fault = '';
        try {
            const {name} = await window.sourhouseDesktop.mcp('package');
            this.view = {...v, laid: name};
        } catch {
            this.fault = t('mcp.package.failed');
        }
    }
    #close = (): void => this.remove();

    #switch = (id: string, on: boolean, name: string, press: () => void): TemplateResult =>
        html`<button class="switch" type="button" id=${id || nothing} role="switch" aria-label=${name} aria-checked=${on} ?disabled=${this.busy} @click=${press}></button>`;
    #when(at: number): string {
        if (!at) return t('mcp.never');
        if (Date.now() - at < 60_000) return t('mcp.last.now');
        return t('mcp.last', {when: fmtWhen(at)});
    }
    #program(p: KnownProgram): TemplateResult {
        return html`<li data-program=${p.id}><div class="row"><div><b>${p.name}</b><small>${this.#when(p.last)}</small></div>
                ${this.sure === p.id ? html`<button class="btn outline fault" data-remove ?disabled=${this.busy} @click=${() => void this.#ask(window.sourhouseDesktop.mcp('remove', p.id))} @blur=${() => (this.sure = '')}>${t('mcp.sure')}</button>`
                    : html`<button class="btn" aria-label=${t('mcp.remove', {name: p.name})} title=${t('mcp.remove', {name: p.name})} ?disabled=${this.busy} @click=${() => void this.#askFirst(p.id)}><sh-icon name="trash"></sh-icon></button>`}</div>
            <div class="options">
                <label title=${t('mcp.may.tip')}>${this.#switch('', p.may === 'change', t('mcp.may'), () => this.#change(p.id, {may: p.may === 'change' ? 'read' : 'change'}))}${t('mcp.may')}</label>
                <label title=${t('mcp.short.tip')}>${this.#switch('', p.set === 'short', t('mcp.short'), () => this.#change(p.id, {set: p.set === 'short' ? 'full' : 'short'}))}${t('mcp.short')}</label></div></li>`;
    }
    #list(s: McpState): TemplateResult {
        return html`<div class="body scroll">
                <p>${t('mcp.about')}</p>
                <div class="row main"><div><b>${t('mcp.on')}</b>${s.on && s.port ? html`<small id="address">${t('mcp.on.at', {address: this.#address(s)})}</small>` : nothing}</div>
                    ${this.#switch('on', s.on, t('mcp.on'), () => void this.#ask(window.sourhouseDesktop.mcp('on', !s.on)))}</div>
                ${s.on && s.error ? html`<p class="fault" role="alert">${t(`mcp.error.${s.error}`)}</p>
                    ${s.error === 'taken' ? html`<div><button class="btn outline" id="port" ?disabled=${this.busy} @click=${() => void this.#ask(window.sourhouseDesktop.mcp('port'))}>${t('mcp.port')}</button></div>` : nothing}` : nothing}
                <div class="notes"><p>${t('mcp.data')}</p><p>${t('mcp.strange')}</p></div>
                ${s.on || s.programs.length ? html`<h3>${t('mcp.programs')}</h3>
                    ${s.programs.length ? html`<ul>${s.programs.map(p => this.#program(p))}</ul>` : html`<p class="quiet">${t('mcp.none')}</p>`}` : nothing}
            </div>
            <footer>${s.on ? html`<button class="btn ${s.programs.length ? 'outline' : 'primary'} left" id="add" ?disabled=${!s.port || this.busy} @click=${() => this.#choose(SETUPS[0]!)}>${t('mcp.add')}</button>` : nothing}
                <button class="btn text" @click=${this.#close}>${t('mcp.close')}</button></footer>`;
    }
    #adding(v: View & {is: 'add'}): TemplateResult {
        return html`<form style="display: contents" @submit=${(e: Event) => void this.#add(e)}><div class="body scroll">
                <h3 id="which">${t('mcp.which')}</h3>
                <div class="kinds" role="radiogroup" aria-labelledby="which">${SETUPS.map(s => html`<button type="button" role="radio" data-kind=${s.kind} aria-checked=${s === v.setup} @click=${() => this.#choose(s)}>${nameOf(s)}</button>`)}</div>
                <label class="field">${t('mcp.name')}<input id="name" type="text" maxlength="60" autocomplete="off" spellcheck="false" placeholder=${v.setup.name ?? t('mcp.name.other')}></label>
                <div class="row"><div><span>${t('mcp.may')}</span><small>${t('mcp.may.tip')}</small></div>${this.#switch('may', v.may, t('mcp.may'), () => (this.view = {...v, may: !v.may}))}</div>
                <div class="row"><div><span>${t('mcp.short')}</span><small>${t('mcp.short.tip')}</small></div>${this.#switch('short', v.short, t('mcp.short'), () => (this.view = {...v, short: !v.short}))}</div>
            </div>
            <footer><button class="btn text" type="button" @click=${() => (this.view = {is: 'list'})}>${t('mcp.back')}</button><button class="btn primary" id="create" ?disabled=${this.busy}>${t('mcp.create')}</button></footer></form>`;
    }
    #key(v: View & {is: 'key'}): TemplateResult {
        const copy = html`<button class="btn ${v.setup.text ? 'primary' : 'outline'}" id="copy" @click=${() => void this.#copy()}><sh-icon name=${v.copied ? 'check' : 'copy'}></sh-icon>${t(v.copied ? 'mcp.copied' : 'mcp.copy')}</button>`;
        return html`<div class="body scroll">
                ${v.setup.text ? html`<p>${t(`mcp.how.${v.setup.kind}`)}</p><pre id="text">${v.text}</pre><div>${copy}</div>`
                    : html`<ol><li>${t('mcp.how.claude-desktop.1')}<br><button class="btn outline" id="package" @click=${() => void this.#package()}>${t('mcp.package')}</button>${v.laid ? html`<small role="status">${t('mcp.package.there', {name: v.laid})}</small>` : nothing}</li>
                        <li>${t('mcp.how.claude-desktop.2')}<pre id="text">${v.text}</pre>${copy}</li></ol>`}
                ${this.fault ? html`<p class="fault" role="alert">${this.fault}</p>` : nothing}
                <p class="quiet">${t('mcp.once')}</p>
            </div>
            <footer><button class="btn text" id="done" @click=${() => { this.fault = ''; this.view = {is: 'list'}; }}>${t('mcp.done')}</button></footer>`;
    }
    override render() {
        const v = this.view, title = v.is === 'list' ? t('mcp.title') : v.is === 'add' ? t('mcp.add').replace(/\s*…$/, '') : t('mcp.set.title', {name: v.name});
        return html`<dialog aria-label=${title} @close=${this.#close} @keydown=${(e: Event) => e.stopPropagation()}>
            <header><h2 tabindex="-1" autofocus>${title}</h2><button class="btn" aria-label=${t('mcp.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            ${this.state === null ? nothing : v.is === 'list' ? this.#list(this.state) : v.is === 'add' ? this.#adding(v) : this.#key(v)}
        </dialog>`;
    }
}
if (!customElements.get('sh-mcp')) customElements.define('sh-mcp', McpDialog);

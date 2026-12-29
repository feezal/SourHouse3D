// Connecting to a server of one's own: an address, and what that means. Signing in comes afterwards by itself, as in the browser (ui/sign-in.ts).
import {css, html, nothing} from 'lit';
import {LitElement} from 'lit';
import {t} from '../i18n/index.ts';
import {session} from '../io/index.ts';
import {controls} from '../ui/base.ts';
import '../ui/icons.ts';
import {server} from './index.ts';

export class ServerDialog extends LitElement {
    static override properties = {busy: {state: true}, why: {state: true}};
    static override styles = [controls, css`
        dialog { width: min(480px, calc(100vw - 48px)); padding: 0; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); background: var(--sh-surface); color: var(--sh-text); box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-4); border-bottom: 1px solid var(--sh-border); }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1.3 var(--sh-font); }
        form { display: flex; flex-direction: column; gap: var(--sh-space-3); padding: var(--sh-space-4); font-size: var(--sh-font-md); line-height: 1.5; }
        p { margin: 0; }
        .quiet { color: var(--sh-text-muted); }
        label { font-weight: 600; display: flex; flex-direction: column; gap: var(--sh-space-1); }
        input { font: inherit; font-weight: 400; color: inherit; height: var(--sh-control-lg); padding: 0 var(--sh-space-2); background: var(--sh-surface-sub); border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); user-select: text; }
        input:focus { border-color: var(--sh-primary); }
        .at { font-weight: 600; overflow-wrap: anywhere; }
        .fault { color: var(--sh-danger); }
        footer { display: flex; justify-content: flex-end; gap: var(--sh-space-2); }
    `];
    declare busy: boolean;
    declare why: string;
    constructor() {
        super();
        this.busy = false;
        this.why = '';
    }
    override firstUpdated(): void {
        this.renderRoot.querySelector('dialog')!.showModal();
        this.renderRoot.querySelector('input')?.focus();
    }
    /** Everything the page knows of a server it learnt at its start: it begins anew. */
    async #anew(): Promise<void> {
        await session()?.save();
        location.reload();
    }
    async #connect(e: Event): Promise<void> {
        e.preventDefault();
        if (this.busy) return;
        this.busy = true;
        this.why = '';
        const r = await window.sourhouseDesktop.connect(this.renderRoot.querySelector('input')!.value).catch(() => ({why: 'away'} as const));
        if ('why' in r) {
            this.why = r.why;
            this.busy = false;
            return;
        }
        // to be asked again which house to go on with, and to sign in by itself; what was deleted at another server is none of this one's business
        if (r.another) for (const k of ['sh.met', 'sh.gone', 'sh.same']) localStorage.removeItem(k);
        localStorage.removeItem('sh.signin.left');
        sessionStorage.removeItem('sh.signin.tried');
        await this.#anew();
    }
    async #leave(): Promise<void> {
        this.busy = true;
        await window.sourhouseDesktop.disconnect();
        await this.#anew();
    }
    #close = (): void => this.remove();

    override render() {
        const close = html`<button class="btn text" type="button" @click=${this.#close}>${t('desktop.server.close')}</button>`;
        return html`<dialog aria-label=${t('desktop.server.title')} @close=${this.#close} @keydown=${(e: Event) => e.stopPropagation()}>
            <header><h2>${t('desktop.server.title')}</h2><button class="btn" aria-label=${t('desktop.server.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            ${server ? html`<form @submit=${(e: Event) => e.preventDefault()}><p class="at">${t('desktop.server.at', {address: server})}</p><p class="quiet">${t('desktop.server.leaves')}</p>
                    <footer>${close}<button class="btn outline" id="leave" type="button" ?disabled=${this.busy} @click=${() => void this.#leave()}>${t('desktop.server.leave')}</button></footer></form>`
                : html`<form @submit=${(e: Event) => void this.#connect(e)}><p>${t('desktop.server.about')}</p>
                    <label>${t('desktop.server.address')}<input id="address" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://"></label>
                    ${this.why ? html`<p class="fault" role="alert">${t(`desktop.server.why.${this.why}`)}</p>` : nothing}
                    <p class="quiet">${t('desktop.server.brings')}</p>
                    <footer>${close}<button class="btn primary" id="connect" ?disabled=${this.busy}>${t('desktop.server.connect')}</button></footer></form>`}
        </dialog>`;
    }
}
if (!customElements.get('sh-server')) customElements.define('sh-server', ServerDialog);

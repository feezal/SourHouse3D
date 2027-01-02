// Short notes at the lower edge of the canvas. Never a dialog: they pass by themselves.
import {css, html} from 'lit';
import {repeat} from 'lit/directives/repeat.js';
import type {Toast} from '../app/editor.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';

interface Shown extends Toast { key: number }

export class Toasts extends ShElement {
    static override properties = {list: {state: true}};
    static override styles = [controls, css`
        :host { position: absolute; left: calc(var(--mid, 0.5) * 100%); bottom: var(--sh-space-4); transform: translateX(-50%); z-index: 15; display: flex; flex-direction: column; width: max-content;
            align-items: center; gap: var(--sh-space-2); pointer-events: none; }
        .toast { pointer-events: auto; display: flex; align-items: center; gap: var(--sh-space-3); min-height: var(--sh-control-lg); padding: var(--sh-space-1) var(--sh-space-2) var(--sh-space-1) var(--sh-space-4);
            background: var(--sh-text); color: var(--sh-surface); border-radius: var(--sh-radius-full); box-shadow: var(--sh-shadow-2); animation: rise 180ms var(--sh-ease); max-width: min(560px, calc(var(--room, 1) * 100vw - 120px)); }
        :host-context([data-theme='dark']) .toast { background: var(--sh-surface); color: var(--sh-text); border: 1px solid var(--sh-border-strong); }
        .toast.error sh-icon { color: var(--sh-danger); }
        .toast span { padding-right: var(--sh-space-2); }
        .toast .btn { color: inherit; font-weight: 600; border-radius: var(--sh-radius-full); padding: 0 var(--sh-space-3); }
        .toast .btn:hover { background: rgba(127, 127, 127, 0.3); }
    `];
    protected override watch = ['toast'] as const;
    declare list: Shown[];
    #n = 0;

    constructor() {
        super();
        this.list = [];
    }
    /** what was said while the program was starting: that a house was rescued, that nothing can be stored */
    protected override firstUpdated(): void {
        void this.updateComplete.then(() => this.changed());
    }
    protected override changed(): void {
        const toast = this.editor.toast;
        if (!toast) return;
        const shown = {...toast, key: ++this.#n};
        // at most two, and a newer one of the same kind takes the older one's place
        this.list = [...this.list.filter(x => x.kind !== shown.kind || !!x.action !== !!shown.action).slice(-1), shown];
        setTimeout(() => (this.list = this.list.filter(x => x !== shown)), toast.kind === 'error' ? (toast.action ? 15_000 : 8000) : toast.action ? 7000 : 3500);
    }

    override render() {
        return repeat(this.list, x => x.key, x => html`<div class="toast ${x.kind}" role="status">
            ${x.kind === 'info' ? '' : html`<sh-icon name=${x.kind === 'error' ? 'info' : 'check'}></sh-icon>`}<span>${x.text}</span>
            ${[x.action, x.other].map(a => (a ? html`<button class="btn" @click=${() => { a.run(); this.list = this.list.filter(y => y !== x); }}>${a.label}</button>` : ''))}
        </div>`);
    }
}
customElements.define('sh-toasts', Toasts);
declare global { interface HTMLElementTagNameMap { 'sh-toasts': Toasts } }

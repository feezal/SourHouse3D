// Which house is open: its name with what tells it from another one of that name, as the way to all houses; and a line that says so when
// there is another one of the name that this device has never shown.
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {session, sync} from '../io/index.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';

class OfHouses extends ShElement {
    protected override watch = ['store:doc', 'lang'] as const;
    #name = '';
    #offs: (() => void)[] = [];
    override connectedCallback(): void {
        super.connectedCallback();
        for (const x of [session(), sync()]) if (x) this.#offs.push(x.subscribe(() => this.requestUpdate()));
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#offs.splice(0)) off();
    }
    protected override changed(e: string): void {
        // the document changes with every pointer move of a drag
        const {name} = this.editor.store.doc;
        if (e === 'store:doc' && name === this.#name) return;
        this.#name = name;
        this.requestUpdate();
    }
}

/** The name of the open house as a button that leads to all of them. `short`: only what tells it apart, beside a field that has the name. */
export class OpenHouse extends OfHouses {
    static override properties = {short: {type: Boolean}};
    static override styles = [controls, css`
        :host { display: flex; min-width: 0; }
        .btn { min-width: 0; gap: var(--sh-space-1); }
        .btn b { font: 600 var(--sh-font-xl) / 1.2 var(--sh-font); overflow: hidden; text-overflow: ellipsis; }
        .tag { flex: 0 1 auto; min-width: 48px; max-width: 200px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); background: var(--sh-hover); font: 500 var(--sh-font-sm) / 20px var(--sh-font); overflow: hidden; text-overflow: ellipsis; }
        @media (max-width: 720px) and (pointer: coarse) { .btn { min-width: var(--sh-control-lg); } }
        :host(:not([short])) .btn { min-height: var(--sh-touch); }
        sh-icon { color: var(--sh-text-muted); }
        @media (max-width: 720px) { :host([short]) .tag { max-width: 84px; } }
    `];
    declare short: boolean;
    constructor() {
        super();
        this.short = false;
    }
    override render() {
        const {name} = this.editor.store.doc, tag = sync()?.tag() ?? '', full = tag ? t('io.tagged', {name, tag}) : name;
        return html`<button class="btn" id="my-houses" data-tip=${t('io.projects.title')} aria-label="${t('ui.house.open', {name: full})}" @click=${() => this.editor.run('file.projects')}>
            ${this.short ? nothing : html`<b>${name}</b>`}${tag ? html`<span class="tag">${tag}</span>` : nothing}<sh-icon name="chevron-down" size="16"></sh-icon></button>`;
    }
}
customElements.define('sh-open-house', OpenHouse);

/** Stays until somebody has looked or put it away: which house is which has to be known before one goes on building. */
export class Namesakes extends OfHouses {
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        div { display: flex; align-items: center; justify-content: center; gap: var(--sh-space-2); padding: var(--sh-space-1) var(--sh-space-2) var(--sh-space-1) var(--sh-space-3); background: var(--sh-primary-soft);
            border-bottom: 1px solid var(--sh-border); font-size: var(--sh-font-sm); line-height: 1.4; }
        .btn { flex: none; }
        @media (max-width: 720px) { .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); } span { flex: 1; } }
    `];
    override render() {
        const s = sync(), id = session()?.projectId, others = s?.strangers ?? [];
        if (!s || !id || !others.length) return nothing;
        const ids = others.map(h => h.id), open = s.label(id, this.editor.store.doc.name), [first] = others;
        return html`<div role="status"><span>${t(others.length === 1 ? 'io.same.one' : 'io.same.more', {open, n: others.length, other: s.label(first!.id, first!.name)})}</span>
            <button class="btn outline" id="compare" @click=${() => s.ask([id, ...ids])}>${t('io.same.compare')}</button>
            <button class="btn" id="later" aria-label=${t('ui.close')} @click=${() => s.seen(ids)}><sh-icon name="close" size="16"></sh-icon></button></div>`;
    }
}
customElements.define('sh-namesakes', Namesakes);
declare global { interface HTMLElementTagNameMap { 'sh-open-house': OpenHouse; 'sh-namesakes': Namesakes } }

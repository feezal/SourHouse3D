// The side panel of the paint tool: what is chosen here is what the next click paints. Several things that are selected get it at once.
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {Finish} from '../model/types.ts';
import {ShElement, controls, getPrefs} from './base.ts';
import type {FinishEvent} from './material-picker.ts';
import {Painting, putOn, surfaceFor, surfaceLabel, surfacesSelected, wornBy} from './painting.ts';
import type {Surface} from '../model/commands/index.ts';
import {brushOf, paintWith} from './start.ts';
import './icons.ts';
import './material-picker.ts';

const ALIKE: ReadonlySet<string> = new Set();

export class MaterialsPanel extends ShElement {
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-right: 1px solid var(--sh-border); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-2) var(--sh-space-2) 0 var(--sh-space-3); }
        h2 { margin: 0; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        sh-material-picker { flex: 1; }
        .for { display: flex; align-items: center; gap: var(--sh-space-2); margin: var(--sh-space-2) var(--sh-space-3) 0; padding: var(--sh-space-1) var(--sh-space-1) var(--sh-space-1) var(--sh-space-3);
            border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); }
        .for span { flex: 1; min-width: 0; }
        .for small { display: block; color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.3; }
    `];
    protected override watch = ['tool', 'lang', 'store:selection', 'store:doc'] as const;
    #finish: Finish = getPrefs().recentFinishes[0] ?? {...DEFAULTS.wallInside};
    /** what is tried on the selected things: one step until the hand goes elsewhere */
    #painting: {on: Surface['id']; painting: Painting} | null = null;

    override connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener('pointerdown', this.#elsewhere, true);
        // opening the panel takes up the brush
        // (once the frame has drawn: the tool change it causes must not fall into the frame's own update)
        queueMicrotask(() => {
            if (this.isConnected && this.editor && !brushOf(this.editor)) paintWith(this.editor, this.#finish);
        });
    }
    override disconnectedCallback(): void {
        window.removeEventListener('pointerdown', this.#elsewhere, true);
        this.#end();
        super.disconnectedCallback();
    }
    protected override changed(e: Parameters<ShElement['changed']>[0]): void {
        if (e === 'store:selection') this.#end();
        super.changed(e);
    }
    #elsewhere = (e: Event) => {
        if (!e.composedPath().includes(this)) this.#end();
    };
    #end(): void {
        this.#painting?.painting.end();
        this.#painting = null;
    }

    #chosen(e: FinishEvent): void {
        this.#finish = e.detail;
        paintWith(this.editor, e.detail);
        const s = surfaceFor(surfacesSelected(this.editor), e.detail);
        if (s) {
            // a floor chosen after a wall colour is another step, on other surfaces
            if (this.#painting?.on !== s.id) {
                this.#end();
                this.#painting = {on: s.id, painting: new Painting(this.editor, putOn(s.refs))};
            }
            this.#painting.painting.choose(e.detail, e.patch);
        }
        this.requestUpdate();
    }

    override render() {
        this.#finish = brushOf(this.editor) ?? this.#finish;
        const list = surfacesSelected(this.editor), on = list.find(s => s.id === this.#painting?.on) ?? list[0];
        const worn = on && wornBy(this.editor.store.doc, on);
        return html`
            <header><h2>${t('ui.materials')}</h2>
                <button class="btn" aria-label=${t('ui.close')} title=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}>
                    <sh-icon name="close"></sh-icon></button></header>
            ${on ? html`<div class="for" data-for=${on.id}><span><small>${t('ui.paint.for')}</small>${surfaceLabel(on)}</span>
                <button class="btn sm" data-act="drop-selection" aria-label=${t('ui.paint.drop')} data-tip=${t('ui.paint.drop')} @click=${() => this.editor.store.select([])}><sh-icon name="close" size="16"></sh-icon></button></div>` : nothing}
            <sh-material-picker .finish=${worn ? worn.finish : this.#finish} .differs=${worn ? worn.differs : ALIKE} use="wall" uses @sh-finish=${this.#chosen}></sh-material-picker>`;
    }
}
customElements.define('sh-materials-panel', MaterialsPanel);
declare global { interface HTMLElementTagNameMap { 'sh-materials-panel': MaterialsPanel } }

// The side panel of the paint tool: what is chosen here is what the next click paints.
import {css, html} from 'lit';
import {t} from '../i18n/index.ts';
import {DEFAULTS} from '../model/doc.ts';
import type {Finish} from '../model/types.ts';
import {ShElement, controls, getPrefs} from './base.ts';
import {brushOf, paintWith} from './start.ts';
import './icons.ts';
import './material-picker.ts';

export class MaterialsPanel extends ShElement {
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-right: 1px solid var(--sh-border); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-2) var(--sh-space-2) 0 var(--sh-space-3); }
        h2 { margin: 0; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        sh-material-picker { flex: 1; }
    `];
    protected override watch = ['tool', 'lang'] as const;
    #finish: Finish = getPrefs().recentFinishes[0] ?? {...DEFAULTS.wallInside};

    override connectedCallback(): void {
        super.connectedCallback();
        // opening the panel takes up the brush
        // (once the frame has drawn: the tool change it causes must not fall into the frame's own update)
        queueMicrotask(() => {
            if (this.isConnected && this.editor && !brushOf(this.editor)) paintWith(this.editor, this.#finish);
        });
    }

    override render() {
        this.#finish = brushOf(this.editor) ?? this.#finish;
        return html`
            <header><h2>${t('ui.materials')}</h2>
                <button class="btn" aria-label=${t('ui.close')} title=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}>
                    <sh-icon name="close"></sh-icon></button></header>
            <sh-material-picker .finish=${this.#finish} use="wall" uses @sh-finish=${(e: CustomEvent<Finish>) => {
                this.#finish = e.detail;
                paintWith(this.editor, e.detail);
                this.requestUpdate();
            }}></sh-material-picker>`;
    }
}
customElements.define('sh-materials-panel', MaterialsPanel);
declare global { interface HTMLElementTagNameMap { 'sh-materials-panel': MaterialsPanel } }

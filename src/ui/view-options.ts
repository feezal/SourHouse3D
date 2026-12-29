// What the views show: storeys, walls, roof, furniture, and the time of day.
import {css, html} from 'lit';
import {t} from '../i18n/index.ts';
import type {Settings} from '../app/editor.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';
import './sun.ts';

type Shown = 'showRoof' | 'showCeilings' | 'showFurniture' | 'showDimensions' | 'showGrid' | 'showFloors';

export class ViewOptions extends ShElement {
    static override styles = [controls, css`
        :host { display: block; padding: var(--sh-space-3); }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        p { margin: var(--sh-space-2) 0 0; font: 400 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        h4:first-child { margin-top: 0; }
        /* the words differ a lot in length ("Alle", "Aufgefächert"): each gets its own width plus a share of the rest */
        .seg.fill button { flex: 1 1 auto; padding: 0 var(--sh-space-2); }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips.walk { margin-top: var(--sh-space-2); }
        .chip { height: 28px; padding: 0 var(--sh-space-3) 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border);
            display: inline-flex; align-items: center; gap: var(--sh-space-1); color: var(--sh-text-muted);
            transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
        @media (max-width: 720px) and (pointer: coarse) { .chip { height: var(--sh-control-lg); } }
        .chip:hover { background: var(--sh-hover); }
        .chip[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
    `];
    protected override watch = ['settings', 'lang'] as const;

    #seg<K extends 'levels' | 'wallView' | 'quality'>(key: K, values: readonly Settings[K][], prefix: string) {
        const s = this.editor.settings;
        return html`<div class="seg fill" role="radiogroup" data-key=${key}>${values.map(v => html`<button role="radio" data-value=${String(v)}
            aria-checked=${s[key] === v} @click=${() => this.editor.set({[key]: v} as Partial<Settings>)}>${t(`${prefix}.${String(v)}`)}</button>`)}</div>`;
    }
    #chip(key: Shown, label: string) {
        const on = this.editor.settings[key];
        return html`<button class="chip" data-key=${key} aria-pressed=${on} @click=${() => this.editor.set({[key]: !on})}>
            <sh-icon name=${on ? 'eye' : 'eye-off'} size="16"></sh-icon>${t(label)}</button>`;
    }

    override render() {
        const s = this.editor.settings;
        return html`
            <h4>${t('ui.view.levels')}</h4>
            ${this.#seg('levels', ['current', 'all', 'exploded'], 'ui.view.levels')}
            <div class="chips walk"><button class="chip" data-key="walk" aria-pressed=${s.camera === 'walk'} data-tip="${t('ui.view.walk')}  N" @click=${() => this.editor.walk()}>
                <sh-icon name="walk" size="16"></sh-icon>${t('ui.view.walk')}</button></div>
            <h4>${t('ui.view.walls')}</h4>
            ${this.#seg('wallView', ['auto', 'cut', 'full'], 'ui.view.walls')}
            <h4>${t('ui.view.show')}</h4>
            <div class="chips">
                ${this.#chip('showRoof', 'ui.view.roof')}${this.#chip('showCeilings', 'ui.view.ceilings')}${this.#chip('showFurniture', 'ui.view.furniture')}
                ${this.#chip('showFloors', 'ui.view.floors')}${this.#chip('showDimensions', 'ui.view.dimensions')}${this.#chip('showGrid', 'ui.view.grid')}
            </div>
            <h4>${t('ui.view.daylight')}</h4>
            <sh-daylight .editor=${this.editor}></sh-daylight>
            <h4>${t('ui.view.quality')}</h4>
            ${this.#seg('quality', ['low', 'medium', 'high'], 'ui.view.quality')}
            ${this.editor.eased ? html`<p>${t('ui.view.eased')}</p>` : ''}`;
    }
}
customElements.define('sh-view-options', ViewOptions);
declare global { interface HTMLElementTagNameMap { 'sh-view-options': ViewOptions } }

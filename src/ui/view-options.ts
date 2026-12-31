// What the views show: storeys, walls, roof, furniture, and the time of day.
import {css, html} from 'lit';
import {t} from '../i18n/index.ts';
import type {Settings} from '../app/editor.ts';
import {PHONE, ShElement, controls, inspectorShown} from './base.ts';
import './icons.ts';
import './sun.ts';

type Shown = 'showCeilings' | 'showFurniture' | 'showDimensions' | 'showGrid' | 'showFloors';

export class ViewOptions extends ShElement {
    static override styles = [controls, css`
        :host { display: block; padding: var(--sh-space-3); }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        p { margin: var(--sh-space-2) 0 0; font: 400 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        h4:first-child { margin-top: 0; }
        /* the words differ a lot in length ("Alle", "Aufgefächert"): each gets its own width plus a share of the rest */
        .seg.fill button { flex: 1 1 auto; padding: 0 var(--sh-space-2); }
        /* four with two words each: two rows of two */
        .seg[data-key='wallView'] { display: grid; grid-template-columns: 1fr 1fr; }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips.walk { margin-top: var(--sh-space-2); }
        .chip { height: 28px; padding: 0 var(--sh-space-3) 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border);
            display: inline-flex; align-items: center; gap: var(--sh-space-1); color: var(--sh-text-muted);
            transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
        @media (max-width: 720px) and (pointer: coarse) { .chip { height: var(--sh-control-lg); } }
        .chip:hover { background: var(--sh-hover); }
        .chip[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
    `];
    protected override watch = ['settings', 'lang', 'prefs'] as const;

    #seg<K extends 'levels' | 'wallView' | 'showRoof' | 'quality'>(key: K, values: readonly Settings[K][], prefix: string) {
        const s = this.editor.settings;
        return html`<div class="seg fill" role="radiogroup" data-key=${key}>${values.map(v => html`<button role="radio" data-value=${String(v)}
            aria-checked=${s[key] === v} @click=${() => this.editor.set({[key]: v} as Partial<Settings>)}>${t(`${prefix}.${String(v)}`)}</button>`)}</div>`;
    }
    #chip(key: Shown, label: string) {
        const on = this.editor.settings[key];
        return html`<button class="chip" data-key=${key} aria-pressed=${on} @click=${() => this.editor.set({[key]: !on})}>
            <sh-icon name=${on ? 'eye' : 'eye-off'} size="16"></sh-icon>${t(label)}</button>`;
    }

    /** the ways back to a panel that was closed; a phone has other ways */
    #panels() {
        const {actions} = this.editor, reset = actions.get('view.panels.reset');
        const run = (id: string) => () => { this.editor.run(id); this.requestUpdate(); };
        return html`<h4>${t('dock.panels')}</h4><div class="chips">
            ${['view.inspector', 'view.assistant', 'view.catalog', 'view.materials'].map(id => {
                const a = actions.get(id), on = id === 'view.inspector' ? inspectorShown(this.editor) : a?.checked?.() ?? false;
                return a && html`<button class="chip" data-key=${id} aria-pressed=${on} @click=${run(id)}><sh-icon name=${on ? 'eye' : 'eye-off'} size="16"></sh-icon>${t(a.label)}</button>`;
            })}
            ${reset?.enabled?.() ? html`<button class="chip" data-key="view.panels.reset" @click=${run('view.panels.reset')}><sh-icon name="undo" size="16"></sh-icon>${t(reset.label)}</button>` : ''}</div>`;
    }

    override render() {
        const s = this.editor.settings, all = this.editor.actions.get('edit.showAll');
        return html`
            <h4>${t('ui.view.levels')}</h4>
            ${this.#seg('levels', ['current', 'all', 'exploded'], 'ui.view.levels')}
            <div class="chips walk"><button class="chip" data-key="walk" aria-pressed=${s.camera === 'walk'} data-tip="${t('ui.view.walk')}  N" @click=${() => this.editor.walk()}>
                <sh-icon name="walk" size="16"></sh-icon>${t('ui.view.walk')}</button>
                <button class="chip" data-key="lock" aria-pressed=${s.locked} data-tip=${t('lock.what')} @click=${() => this.editor.run('building.lock')}>
                    <sh-icon name=${s.locked ? 'lock' : 'unlock'} size="16"></sh-icon>${t(s.locked ? 'lock.is' : 'lock.on')}</button></div>
            <h4>${t('ui.view.walls')}</h4>
            ${this.#seg('wallView', ['full', 'half', 'auto', 'cut'], 'ui.view.walls')}
            <h4>${t('ui.view.roof')}</h4>
            ${this.#seg('showRoof', [true, 'sheer', false], 'ui.view.roof')}
            <h4>${t('ui.view.show')}</h4>
            <div class="chips">
                ${this.#chip('showCeilings', 'ui.view.ceilings')}${this.#chip('showFurniture', 'ui.view.furniture')}
                ${this.#chip('showFloors', 'ui.view.floors')}${this.#chip('showDimensions', 'ui.view.dimensions')}${this.#chip('showGrid', 'ui.view.grid')}
                ${all?.enabled?.() ? html`<button class="chip" data-key="all-on" @click=${() => { this.editor.run('edit.showAll'); this.requestUpdate(); }}><sh-icon name="eye-off" size="16"></sh-icon>${t('edit.showAll')}</button>` : ''}
            </div>
            ${PHONE?.matches ? '' : this.#panels()}
            <h4>${t('ui.view.daylight')}</h4>
            <sh-daylight .editor=${this.editor}></sh-daylight>
            <h4>${t('ui.view.quality')}</h4>
            ${this.#seg('quality', ['low', 'medium', 'high'], 'ui.view.quality')}
            ${this.editor.eased ? html`<p>${t('ui.view.eased')}</p>` : ''}`;
    }
}
customElements.define('sh-view-options', ViewOptions);
declare global { interface HTMLElementTagNameMap { 'sh-view-options': ViewOptions } }

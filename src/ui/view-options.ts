// What the views show: storeys, walls, roof, furniture, and the time of day.
import {css, html} from 'lit';
import {t, tx} from '../i18n/index.ts';
import type {Settings} from '../app/editor.ts';
import {AGES} from '../catalog/plants/ages.ts';
import {speciesOf} from '../catalog/sets/garden-plants.ts';
import {CATEGORIES, signOf} from '../catalog/tech.ts';
import {hasTerrain} from '../geom/terrain.ts';
import {LOCK_ICONS} from '../model/actions.ts';
import {LOCKS} from '../model/lock.ts';
import {PHONE, ShElement, controls, inspectorShown} from './base.ts';
import {amounts, isNone, toggleFlow, toggleLines, toggleThings} from './tech-view.ts';
import './icons.ts';
import './sun.ts';

type Shown = 'showCeilings' | 'showFurniture' | 'showDimensions' | 'showGrid' | 'showFloors' | 'showPlantNames' | 'showTerrain';

export class ViewOptions extends ShElement {
    static override styles = [controls, css`
        :host { display: block; padding: var(--sh-space-3); }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        p { margin: var(--sh-space-2) 0 0; font: 400 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        h4:first-child { margin-top: 0; }
        /* the words differ a lot in length ("Alle", "Aufgefächert"): each gets its own width plus a share of the rest */
        .seg.fill button { flex: 1 1 auto; padding: 0 var(--sh-space-2); }
        /* four with two words each: two rows of two */
        .seg[data-key='wallView'], .seg[data-key='plantAge'] { display: grid; grid-template-columns: 1fr 1fr; }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips.walk { margin-top: var(--sh-space-2); }
        .chip { height: 28px; padding: 0 var(--sh-space-3) 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border);
            display: inline-flex; align-items: center; gap: var(--sh-space-1); color: var(--sh-text-muted);
            transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
        @media (max-width: 720px) and (pointer: coarse) { .chip { height: var(--sh-control-lg); } }
        .piece { width: 14px; height: 4px; border-radius: 2px; margin: 0 var(--sh-space-1); }
        .chip:hover { background: var(--sh-hover); }
        .chip[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
    `];
    protected override watch = ['settings', 'lang', 'prefs'] as const;

    #seg<K extends 'levels' | 'wallView' | 'showRoof' | 'quality' | 'plantAge' | 'contourStep'>(key: K, values: readonly Settings[K][], prefix: string) {
        const s = this.editor.settings;
        return html`<div class="seg fill" role="radiogroup" data-key=${key}>${values.map(v => html`<button role="radio" data-value=${String(v)}
            aria-checked=${s[key] === v} @click=${() => this.editor.set({[key]: v} as Partial<Pick<Settings, K>>)}>${t(`${prefix}.${String(v)}`)}</button>`)}</div>`;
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
            ${['view.inspector', 'view.assistant', 'view.catalog', 'view.materials', 'view.quantities'].map(id => {
                const a = actions.get(id), on = id === 'view.inspector' ? inspectorShown(this.editor) : a?.checked?.() ?? false;
                return a && html`<button class="chip" data-key=${id} aria-pressed=${on} @click=${run(id)}><sh-icon name=${on ? 'eye' : 'eye-off'} size="16"></sh-icon>${t(a.label)}</button>`;
            })}
            ${reset?.enabled?.() ? html`<button class="chip" data-key="view.panels.reset" @click=${run('view.panels.reset')}><sh-icon name="undo" size="16"></sh-icon>${t(reset.label)}</button>` : ''}</div>`;
    }

    /** Building services one by one, and the view in which one of them stands out: only what the house has, or what is not as usual. */
    #tech() {
        const {shownLines, hiddenTech, flow} = this.editor.settings, has = amounts(this.editor.store.doc);
        const chips = (key: string, title: string, ids: typeof CATEGORIES, on: (id: typeof CATEGORIES[number]['id']) => boolean, run: typeof toggleLines) => !ids.length ? '' : html`<h4>${t(title)}</h4><div class="chips">${ids.map(({id, name}) => html`
            <button class="chip" data-key="${key}-${id}" aria-pressed=${on(id)} @click=${() => run(this.editor, id)}>${key === 'flow' ? html`<i class="piece" style="background: var(--sh-medium-${signOf(id)})"></i>` : html`<sh-icon name=${on(id) ? 'eye' : 'eye-off'} size="16"></sh-icon>`}${tx(name)}</button>`)}</div>`;
        return html`${chips('lines', 'ui.tech.lines.head', CATEGORIES.filter(c => has.get(c.id)!.lines), id => shownLines.includes(id), toggleLines)}
            ${chips('things', 'ui.tech.things.head', CATEGORIES.filter(c => has.get(c.id)!.things || hiddenTech.includes(c.id)), id => !hiddenTech.includes(id), toggleThings)}
            ${chips('flow', 'ui.flow', CATEGORIES.filter(c => !isNone(has.get(c.id)!) || flow === c.id), id => flow === id, toggleFlow)}`;
    }

    override render() {
        const s = this.editor.settings, {lock} = this.editor, all = this.editor.actions.get('edit.showAll'), sloping = hasTerrain(this.editor.store.doc);
        return html`
            <h4>${t('ui.view.levels')}</h4>
            ${this.#seg('levels', ['current', 'all', 'exploded'], 'ui.view.levels')}
            <div class="chips walk"><button class="chip" data-key="walk" aria-pressed=${s.camera === 'walk'} data-tip="${t('ui.view.walk')}  N" @click=${() => this.editor.walk()}>
                <sh-icon name="walk" size="16"></sh-icon>${t('ui.view.walk')}</button>
                </div>
            ${this.editor.lockable ? html`<h4>${t('lock.name')}</h4>
            <div class="seg fill" role="radiogroup" aria-label=${t('lock.name')} data-key="lock">${LOCKS.map(x => html`<button role="radio" data-value=${x} aria-checked=${lock === x} data-tip=${t(`lock.what.${x}`)}
                @click=${() => this.editor.setLock(x)}><sh-icon name=${LOCK_ICONS[x]} size="16"></sh-icon>${t(`lock.step.${x}`)}</button>`)}</div>` : ''}
            <h4>${t('ui.view.walls')}</h4>
            ${this.#seg('wallView', ['full', 'half', 'auto', 'cut'], 'ui.view.walls')}
            <h4>${t('ui.view.roof')}</h4>
            ${this.#seg('showRoof', [true, 'sheer', false], 'ui.view.roof')}
            <h4>${t('ui.view.show')}</h4>
            <div class="chips">
                ${this.#chip('showCeilings', 'ui.view.ceilings')}${this.#chip('showFurniture', 'ui.view.furniture')}
                ${this.#chip('showFloors', 'ui.view.floors')}${this.#chip('showDimensions', 'ui.view.dimensions')}${this.#chip('showGrid', 'ui.view.grid')}${Object.values(this.editor.store.doc.items).some(speciesOf) || s.showPlantNames ? this.#chip('showPlantNames', 'ui.view.plantNames') : ''}${sloping ? this.#chip('showTerrain', 'ui.view.terrain') : ''}
                ${all?.enabled?.() ? html`<button class="chip" data-key="all-on" @click=${() => { this.editor.run('edit.showAll'); this.requestUpdate(); }}><sh-icon name="eye-off" size="16"></sh-icon>${t('edit.showAll')}</button>` : ''}
            </div>
            ${sloping && s.showTerrain ? html`<h4>${t('ui.view.contours')}</h4>${this.#seg('contourStep', [0.1, 0.25, 0.5, 1], 'ui.view.contours')}` : ''}
            ${s.plantAge !== 'planted' || Object.values(this.editor.store.doc.items).some(speciesOf) ? html`<h4>${t('ui.view.plants')}</h4>${this.#seg('plantAge', AGES, 'ui.view.plants')}` : ''}
            ${this.#tech()}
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

// The line at the bottom: what the tool expects now, and the few switches one wants while drawing.
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {ShElement, TOUCH, controls, getPrefs, handheld, setPrefs} from './base.ts';
import type {LengthUnit} from './parse.ts';
import {KEY, touchHint} from './touch-hints.ts';
import './icons.ts';

export class StatusBar extends ShElement {
    static override styles = [controls, css`
        :host { display: flex; align-items: center; gap: var(--sh-space-2); height: var(--sh-status); padding: 0 var(--sh-space-2) 0 var(--sh-space-3);
            background: var(--sh-surface); border-top: 1px solid var(--sh-border); font-size: var(--sh-font-sm); color: var(--sh-text-muted); }
        @media (max-width: 720px) { #snap { font-size: 0; gap: 0; } }
        @media (max-width: 720px) and (pointer: coarse) { :host { height: var(--sh-control-lg); padding-right: 0; } .hint { white-space: normal !important; line-height: 1.25; max-height: 2.5em; } .sw { height: var(--sh-control-lg) !important; min-width: var(--sh-control-lg); justify-content: center; } }
        .hint { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hint kbd { padding: 2px 4px; }
        .hint b { font-weight: 500; color: var(--sh-text); }
        .sw { height: 20px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-sm); display: inline-flex; align-items: center; gap: var(--sh-space-1); color: var(--sh-text-muted); }
        .sw:hover { background: var(--sh-hover); color: var(--sh-text); }
        .sw[aria-pressed='true'] { color: var(--sh-primary-text); }
        .sw[aria-pressed='false'] { text-decoration: line-through; opacity: 0.7; }
    `];
    protected override watch = ['tool', 'overlay', 'settings', 'lang', 'prefs', 'store:level'] as const;
    #hint = '';

    protected override changed(e: string): void {
        // the overlay changes with every pointer move; the hint only now and then
        if (e === 'overlay' && this.#now() === this.#hint) return;
        this.requestUpdate();
    }

    #now(): string {
        return this.editor.viewHint ?? this.editor.tool?.hint?.() ?? '';
    }

    override render() {
        const s = this.editor.settings;
        this.#hint = this.#now();
        const units: LengthUnit[] = ['m', 'cm', 'mm'];
        // "Klick: nächste Ecke · 4,2 ↵: Länge" — the part before a colon is the key, set off from what it does
        const said = s.camera === 'walk' ? t('ui.status.walk') : this.#hint || t('ui.status.ready');
        const parts = (TOUCH?.matches ? touchHint(said) || touchHint(t('ui.status.ready')) : said).split(' · ').map(x => {
            const i = x.indexOf(': ');
            if (i <= 0 || i >= 24) return html`${x}`;
            const key = x.slice(0, i);
            // a key gets the look of a key, a gesture ("Ziehen", "Klick") stays a word
            return html`${KEY.test(key) ? html`<kbd>${key}</kbd>` : html`<b>${key}</b>`} ${x.slice(i + 2)}`;
        });
        return html`
            <span class="hint" id="hint">${parts.map((x, i) => html`${i ? html`<span aria-hidden="true">  ·  </span>` : nothing}${x}`)}</span>
            ${s.plantAge === 'planted' ? nothing : html`<button class="sw" id="plant-age" aria-pressed="true" title=${t('ui.view.plants.back')} @click=${() => this.editor.set({plantAge: 'planted'})}>
                <sh-icon name="undo" size="16"></sh-icon>${t(`ui.status.plants.${s.plantAge}`)}</button>`}
            ${this.editor.lock === 'all' && handheld() ? nothing : html`<button class="sw" id="snap" aria-pressed=${s.snap} title="${t('ui.view.snap')} (Alt)" @click=${() => this.editor.set({snap: !s.snap})}>
                <sh-icon name="magnet" size="16"></sh-icon>${t('ui.view.snap')}</button>`}
            <button class="sw" id="unit" data-tip=${t('ui.units')} data-tip-side="up-end" aria-label=${t('ui.units')} @click=${() => setPrefs({unit: units[(units.indexOf(getPrefs().unit) + 1) % 3]!})}>
                <sh-icon name="dimension" size="16"></sh-icon><span id="unit-name">${getPrefs().unit}</span></button>`;
    }
}
customElements.define('sh-status-bar', StatusBar);
declare global { interface HTMLElementTagNameMap { 'sh-status-bar': StatusBar } }

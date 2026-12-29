// "?": every key that does something, grouped. Read from the actions, so it is never out of date.
import {css, html} from 'lit';
import type {Action} from '../app/editor.ts';
import {language, t} from '../i18n/index.ts';
import {ShElement, controls, shortcutLabel} from './base.ts';
import './icons.ts';

const ORDER: Action['group'][] = ['tool', 'edit', 'object', 'view', 'level', 'file', 'help'];

export class Shortcuts extends ShElement {
    static override styles = [controls, css`
        :host { position: fixed; inset: 0; z-index: 100; display: grid; place-items: center; background: var(--sh-scrim); animation: fade var(--sh-duration) var(--sh-ease); }
        @keyframes fade { from { opacity: 0; } }
        .box { width: min(820px, calc(100vw - 32px)); max-height: min(640px, calc(100vh - 48px)); display: flex; flex-direction: column; box-shadow: var(--sh-shadow-3);
            animation: pop var(--sh-duration) var(--sh-ease); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-3) var(--sh-space-5); border-bottom: 1px solid var(--sh-border); }
        h2 { margin: 0; font: 600 var(--sh-font-xl) / 1 var(--sh-font); }
        .cols { columns: 3 220px; column-gap: var(--sh-space-6); padding: var(--sh-space-4) var(--sh-space-5) var(--sh-space-5); }
        section { break-inside: avoid; margin-bottom: var(--sh-space-4); }
        h3 { margin: 0 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.6 var(--sh-font); color: var(--sh-text-muted); }
        .row { display: flex; align-items: center; justify-content: space-between; gap: var(--sh-space-3); min-height: 26px; }
        /* a help that cuts its own words helps nobody: long names take a second line */
        .row span:first-child { min-width: 0; padding: 3px 0; line-height: 1.25; overflow-wrap: anywhere; }
        .keys { display: flex; gap: 3px; flex: none; }
    `];
    protected override watch = ['lang', 'actions'] as const;

    #close = () => this.dispatchEvent(new CustomEvent('sh-close'));
    override connectedCallback(): void {
        super.connectedCallback();
        this.addEventListener('pointerdown', this.#close);
    }

    override render() {
        const lang = language();
        const keys = (s: string) => html`<span class="keys">${s.split('|').map(k => html`<kbd>${shortcutLabel(k, lang)}</kbd>`)}</span>`;
        const groups = ORDER.map(g => ({g, list: [...this.editor.actions.values()].filter(a => a.group === g && a.shortcut)})).filter(x => x.list.length);
        const draw: [string, string][] = [
            [lang === 'de' ? '4,2 ↵' : '4.2 ↵', 'ui.help.draw.type'], ['Tab', 'ui.help.draw.next'], ['Shift', 'ui.help.draw.hold'], ['Alt', 'ui.help.draw.nosnap'], ['Escape', 'ui.help.draw.cancel'],
        ];
        return html`<div class="box card" role="dialog" aria-label=${t('ui.shortcuts')} @pointerdown=${(e: Event) => e.stopPropagation()}>
            <header><h2>${t('ui.shortcuts')}</h2>
                <button class="btn" aria-label=${t('ui.close')} @click=${this.#close}><sh-icon name="close"></sh-icon></button></header>
            <div class="cols scroll">
                <section><h3>${t('ui.help.group.draw')}</h3>
                    ${draw.map(([k, label]) => html`<div class="row"><span>${t(label)}</span>${keys(k)}</div>`)}</section>
                ${groups.map(({g, list}) => html`<section><h3>${t(`ui.help.group.${g}`)}</h3>
                    ${list.map(a => html`<div class="row"><span>${t(a.label)}</span>${keys(a.shortcut!)}</div>`)}</section>`)}
            </div>
        </div>`;
    }
}
customElements.define('sh-shortcuts', Shortcuts);
declare global { interface HTMLElementTagNameMap { 'sh-shortcuts': Shortcuts } }

// Ctrl+K: one field for every command, tool, piece of furniture and material, in both languages.
import {css, html, nothing} from 'lit';
import {allItemTypes} from '../catalog/index.ts';
import {allMaterials} from '../materials/index.ts';
import {language, t} from '../i18n/index.ts';
import {ShElement, controls, shortcutLabel} from './base.ts';
import {RAIL, optionsOf} from './rail.ts';
import {chooseFinish} from './painting.ts';
import {placeItem} from './start.ts';
import './icons.ts';

interface Entry { group: string; label: string; hay: string; icon: string; hint?: string; disabled?: boolean; run(): void }

const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');

export class Palette extends ShElement {
    static override properties = {query: {state: true}, cursor: {state: true}};
    static override styles = [controls, css`
        :host { position: fixed; inset: 0; z-index: 100; display: flex; justify-content: center; align-items: flex-start; padding-top: 14vh; background: var(--sh-scrim);
            animation: fade var(--sh-duration) var(--sh-ease); }
        @keyframes fade { from { opacity: 0; } }
        .box { width: min(560px, calc(100vw - 32px)); max-height: 62vh; display: flex; flex-direction: column; overflow: hidden; box-shadow: var(--sh-shadow-3);
            animation: pop var(--sh-duration) var(--sh-ease); }
        .field { display: flex; align-items: center; gap: var(--sh-space-3); padding: 0 var(--sh-space-4); border-bottom: 1px solid var(--sh-border); color: var(--sh-text-muted); }
        .field input { height: 52px; background: none; border: 0; padding: 0; font-size: var(--sh-font-xl); }
        .field input:hover, .field input:focus { border: 0; background: none; }
        .list { padding: var(--sh-space-1); }
        .head { padding: var(--sh-space-2) var(--sh-space-3) var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .row { display: flex; align-items: center; gap: var(--sh-space-3); width: 100%; height: 36px; padding: 0 var(--sh-space-3); border-radius: var(--sh-radius-md); text-align: left; }
        .row .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .row.cursor { background: var(--sh-primary-soft); }
        .row:disabled { opacity: 0.4; }
        .row sh-icon { color: var(--sh-text-muted); --sh-icon-accent: var(--sh-primary); }
        .empty { padding: var(--sh-space-5); text-align: center; color: var(--sh-text-muted); }
    `];
    protected override watch = ['lang'] as const;
    declare query: string;
    declare cursor: number;

    constructor() {
        super();
        this.query = '';
        this.cursor = 0;
    }
    override firstUpdated(): void {
        this.renderRoot.querySelector('input')?.focus();
    }

    #entries(): Entry[] {
        const {editor} = this;
        const lang = language();
        const out: Entry[] = [];
        for (const entry of RAIL) {
            const name = t(entry.label);
            const kinds = entry.groups?.flatMap(g => g.kinds) ?? [];
            if (!kinds.length && !entry.panel) {
                out.push({group: 'ui.search.tools', label: name, hay: name, icon: entry.icon, hint: shortcutLabel(editor.actions.get(entry.action)?.shortcut, lang),
                    run: () => editor.setTool(entry.tools[0]!)});
            }
            for (const kind of kinds) {
                const label = t(kind.label);
                out.push({group: 'ui.search.tools', label, hay: `${label} ${name} ${kind.id}`, icon: kind.icon, hint: name, run: () => editor.setTool(kind.tool, optionsOf(kind))});
            }
        }
        for (const a of editor.actions.values()) {
            // tools are listed with their kinds above
            if (a.group === 'tool' || a.id === 'view.palette') continue;
            const label = t(a.label);
            out.push({group: 'ui.search.commands', label, hay: `${label} ${a.id} ${a.words ? t(a.words) : ''}`, icon: a.icon ?? 'chevron-right', hint: shortcutLabel(a.shortcut, lang),
                disabled: !(a.enabled?.() ?? true), run: () => editor.run(a.id)});
        }
        for (const x of allItemTypes()) {
            out.push({group: 'ui.search.items', label: x.name[lang], hay: `${x.name.de} ${x.name.en} ${x.keywords?.join(' ') ?? ''} ${x.id}`, icon: 'item',
                hint: t(`ui.cat.${x.category}`), run: () => placeItem(editor, x.id)});
        }
        for (const m of allMaterials()) {
            out.push({group: 'ui.materials', label: m.name[lang], hay: `${m.name.de} ${m.name.en} ${m.keywords?.join(' ') ?? ''} ${m.id}`, icon: 'paint',
                hint: t(`ui.mat.${m.category}`), run: () => chooseFinish(editor, {material: m.id})});
        }
        return out;
    }
    #found(): Entry[] {
        const words = fold(this.query).split(/\s+/).filter(Boolean);
        const all = this.#entries();
        if (!words.length) return all.filter(e => e.group === 'ui.search.tools' || e.group === 'ui.search.commands').slice(0, 60);
        const scored = all.map(e => {
            const hay = fold(e.hay), label = fold(e.label);
            if (!words.every(w => hay.includes(w))) return null;
            return {e, score: label.startsWith(words[0]!) ? 0 : label.includes(words[0]!) ? 1 : 2};
        }).filter(x => x !== null);
        return scored.sort((a, b) => a.score - b.score).slice(0, 50).map(x => x.e);
    }
    #close(): void {
        this.dispatchEvent(new CustomEvent('sh-close'));
    }
    #run(e: Entry | undefined): void {
        if (!e || e.disabled) return;
        this.#close();
        e.run();
    }
    #key(e: KeyboardEvent, list: Entry[]): void {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            this.cursor = (this.cursor + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(1, list.length);
            e.preventDefault();
            void this.updateComplete.then(() => this.renderRoot.querySelector('.cursor')?.scrollIntoView({block: 'nearest'}));
        } else if (e.key === 'Enter') this.#run(list[this.cursor]);
        else if (e.key === 'Escape') this.#close();
        else return;
        e.stopPropagation();
    }

    override render() {
        const found = this.#found();
        // grouped in the order of the first hit of each group, so the best match stays on top
        const groups = [...new Set(found.map(e => e.group))];
        const ordered = groups.flatMap(g => found.filter(e => e.group === g));
        return html`<div class="box card" role="dialog" aria-label=${t('ui.search')} @pointerdown=${(e: Event) => e.stopPropagation()}>
            <div class="field"><sh-icon name="search"></sh-icon>
                <input type="text" spellcheck="false" placeholder=${t('ui.search.placeholder')} .value=${this.query}
                    @input=${(e: InputEvent) => { this.query = (e.target as HTMLInputElement).value; this.cursor = 0; }} @keydown=${(e: KeyboardEvent) => this.#key(e, ordered)}></div>
            <div class="list scroll" role="listbox">
                ${ordered.length === 0 ? html`<div class="empty">${t('ui.search.empty')}</div>` : nothing}
                ${ordered.map((e, i) => html`${i === 0 || ordered[i - 1]!.group !== e.group ? html`<div class="head">${t(e.group)}</div>` : nothing}
                    <button class="row ${i === this.cursor ? 'cursor' : ''}" role="option" aria-selected=${i === this.cursor} ?disabled=${e.disabled}
                        @pointermove=${() => (this.cursor = i)} @click=${() => this.#run(e)}>
                        <sh-icon name=${e.icon}></sh-icon><span class="grow">${e.label}</span>
                        ${e.hint ? (e.group === 'ui.search.commands' || e.hint.length < 4 ? html`<kbd>${e.hint}</kbd>` : html`<span class="muted">${e.hint}</span>`) : nothing}
                    </button>`)}
            </div>
        </div>`;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.addEventListener('pointerdown', this.#outside);
    }
    #outside = () => this.#close();
}
customElements.define('sh-palette', Palette);
declare global { interface HTMLElementTagNameMap { 'sh-palette': Palette } }

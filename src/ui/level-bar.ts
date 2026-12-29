// The storeys as a small section through the house: the roof on top, the storeys stacked, the ground as a line.
import {css, html, nothing} from 'lit';
import {language, t} from '../i18n/index.ts';
import {goToStorey} from '../model/actions.ts';
import {setLevelHeight} from '../model/commands/index.ts';
import type {Level} from '../model/types.ts';
import {addLevelHere, removeLevelHere, sees3d, seesWhole} from './actions.ts';
import {ShElement, controls, dismissable, shortcutLabel} from './base.ts';
import {rowMenu} from './context-menu.ts';
import {menuOf} from './menus.ts';
import './icons.ts';
import './number-field.ts';

/** "Erdgeschoss" → "EG", "1. Obergeschoss" → "1.OG", "Keller" → "KG", "Level 2" → "L2", anything else → its first letters. */
export function levelCode(name: string): string {
    const n = name.trim();
    const m = /^(\d+)\.?\s*(.*)$/.exec(n);
    const word = (m ? m[2]! : n).toLowerCase();
    const known: [RegExp, string][] = [
        [/^erd/, 'EG'], [/^ober/, 'OG'], [/^dach/, 'DG'], [/^keller|^unter/, 'KG'],
        // an English name gets an English short name
        [/^ground/, 'GF'], [/^upper|^first/, '1F'], [/^attic|^loft/, 'Attic'], [/^basement|^cellar/, 'B'],
        [/^garage/, 'GA'], [/^spitz/, 'SB'],
    ];
    // told apart by a number at the end, as Sweet Home 3D names them
    const own = known.find(([re]) => re.test(word))?.[1], last = /^\D*\D(\d+)$/.exec(n)?.[1];
    if (last) return `${own ?? n[0]!.toUpperCase()}${last}`;
    const code = own ?? (/^[A-ZÄÖÜ]{2,3}$/.test(n) ? n : n.slice(0, 2).toUpperCase());
    return m && m[2] ? `${m[1]}.${code}` : code || '–';
}

export class LevelBar extends ShElement {
    static override properties = {open: {state: true}};
    static override styles = [controls, css`
        :host { position: absolute; right: var(--sh-space-3); top: var(--sh-space-3); z-index: 5; display: flex; flex-direction: column; align-items: stretch;
            width: 52px; padding: var(--sh-space-1); background: var(--sh-glass); backdrop-filter: blur(12px); border: 1px solid var(--sh-border);
            border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-1); }
        .roof { height: 26px; display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text); --sh-icon-accent: var(--sh-primary); }
        .roof:hover { background: var(--sh-hover); }
        .roof[aria-pressed='false'] { color: var(--sh-text-muted); opacity: 0.5; --sh-icon-accent: currentColor; }
        .roof svg { width: 36px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; stroke-linecap: round; }
        .roof svg .a { stroke: var(--sh-icon-accent); }
        .level { position: relative; height: 34px; border-radius: var(--sh-radius-sm); font: 600 var(--sh-font-sm) / 1 var(--sh-font); letter-spacing: 0.02em;
            color: var(--sh-text-muted); border: 1px solid var(--sh-border-strong); margin-top: -1px; display: grid; place-items: center;
            transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
        .level:hover { background: var(--sh-hover); color: var(--sh-text); }
        .level[aria-checked='true'] { background: var(--sh-primary-fill); border-color: var(--sh-primary-fill); color: var(--sh-on-primary); z-index: 1; }
        .whole, .fan { height: 28px; display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text-muted); }
        .whole { margin-top: var(--sh-space-1); }
        .whole:hover, .fan:hover { background: var(--sh-hover); color: var(--sh-text); }
        .whole[aria-pressed='true'], .fan[aria-pressed='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .lock { height: 28px; margin-top: var(--sh-space-1); display: grid; place-items: center; border-radius: var(--sh-radius-md); color: var(--sh-text-muted); }
        .lock:hover { background: var(--sh-hover); color: var(--sh-text); }
        .lock[aria-pressed='true'] { background: var(--sh-primary-fill); color: var(--sh-on-primary); }
        /* a click went through the locked building: here is why nothing came of it */
        .lock.nudge { animation: nudge 420ms var(--sh-ease); }
        @keyframes nudge { 25% { transform: translateX(-4px); } 50% { transform: translateX(4px); } 75% { transform: translateX(-2px); } }
        @media (prefers-reduced-motion: reduce) { .lock.nudge { animation: none; } }
        .ground { height: 5px; margin: 0 -1px; border-top: 1.5px solid var(--sh-text);
            background: repeating-linear-gradient(135deg, var(--sh-text-muted) 0 1px, transparent 1px 5px); opacity: 0.7; }
        .add { height: 20px; display: grid; place-items: center; color: var(--sh-text-muted); border-radius: var(--sh-radius-sm); opacity: 0;
            transition: opacity var(--sh-duration) var(--sh-ease); }
        :host(:hover) .add, .add:focus-visible, :host([open]) .add { opacity: 1; }
        .add:hover { background: var(--sh-hover); color: var(--sh-primary-text); }
        @media (max-width: 720px) and (pointer: coarse) {
            .roof, .level, .whole, .fan, .lock, .add { height: var(--sh-control-lg); }
            /* nothing hovers here */
            .add { opacity: 1; }
        }
        .pop { position: absolute; right: calc(100% + 8px); width: 248px; padding: var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-2);
            animation: pop var(--sh-duration) var(--sh-ease); }
        .pop .row { display: flex; gap: var(--sh-space-1); }
        .pop .row .btn { flex: 1; }
        .pop .meta { display: flex; justify-content: space-between; color: var(--sh-text-muted); font-size: var(--sh-font-sm); padding: 0 var(--sh-space-1); }
        .danger:hover:not(:disabled) { color: var(--sh-danger); }
    `];
    protected override watch = ['store:doc', 'store:level', 'settings', 'lang', 'prefs', 'held'] as const;
    declare open: boolean;
    protected override changed(e: string): void {
        if (e !== 'held') return this.requestUpdate();
        const at = this.renderRoot.querySelector<HTMLElement>('.lock');
        at?.classList.remove('nudge');
        void at?.offsetWidth;
        at?.classList.add('nudge');
    }
    #off: (() => void) | null = null;
    #top = 0;

    constructor() {
        super();
        this.open = false;
    }
    /** The card of the current storey with its name ready to be typed over. */
    rename(): void {
        const at = this.renderRoot.querySelector<HTMLElement>('.level[aria-checked="true"]');
        if (!this.open && at) this.#show(at);
        void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('#level-name')?.select());
    }
    #show(at: HTMLElement): void {
        this.#top = at.offsetTop;
        this.open = true;
        this.toggleAttribute('open', true);
        this.#off = dismissable(this, this.#close);
    }
    #menu(level: Level, e: MouseEvent): void {
        const {store} = this.editor;
        rowMenu(this.editor, () => {
            if (!store.doc.levels.some(l => l.id === level.id)) return null;
            return menuOf(this.editor, undefined, 'storey');
        }, e, undefined, () => store.levelId === level.id || goToStorey(store, level.id));
    }
    #close = () => {
        this.#off?.();
        this.#off = null;
        this.open = false;
        this.toggleAttribute('open', false);
    };
    #press(level: Level, e: Event): void {
        const {store} = this.editor;
        if (store.levelId !== level.id) {
            this.#close();
            return goToStorey(store, level.id);
        }
        // the house was closed: the click opened it. The next one asks for the storey's measures
        const opened = this.editor.lookInto();
        if (this.open || (opened && sees3d(this.editor))) return this.#close();
        this.#show(e.currentTarget as HTMLElement);
    }
    #rename(level: Level, e: Event): void {
        const name = (e.target as HTMLInputElement).value.trim();
        if (name && name !== level.name) this.editor.store.update(t('ui.level.rename'), d => void (d.levels.find(l => l.id === level.id)!.name = name));
    }

    override render() {
        const {store, settings} = this.editor;
        const levels = [...store.doc.levels].reverse();
        const current = levels.find(l => l.id === store.levelId);
        const lang = language(), d = store.doc, whole = seesWhole(this.editor);
        const built = [d.walls, d.roofs, d.items].some(x => Object.keys(x).length > 0);
        const fmt = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toLocaleString(lang, {minimumFractionDigits: 2, maximumFractionDigits: 2})} m`;
        return html`
            <button class="roof" aria-pressed=${settings.showRoof} data-tip=${t(settings.showRoof ? 'ui.level.roof.off' : 'ui.level.roof')} data-tip-side="left" aria-label=${t('ui.level.roof')}
                @click=${() => this.editor.set({showRoof: !settings.showRoof})}>
                <svg viewBox="0 0 36 16"><path class="a" d="M1.5 13.500h4.500L18 3l12 10.500h4.500"/></svg></button>
            <button class="add" id="add-above" data-tip=${t('ui.level.above')} data-tip-side="left" aria-label=${t('ui.level.above')} @click=${() => addLevelHere(this.editor, 'above')}>
                <sh-icon name="plus" size="16"></sh-icon></button>
            <div role="radiogroup" aria-label=${t('ui.view.levels')} style="display: contents">
            ${levels.map((l, i) => html`
                ${i > 0 && l.elevation < -0.01 && levels[i - 1]!.elevation >= -0.01 ? html`<div class="ground"></div>` : nothing}
                <button class="level" role="radio" data-level=${l.id} aria-checked=${l.id === store.levelId} data-tip="${l.name} · ${fmt(l.elevation)}" data-tip-side="left" aria-expanded=${this.open && l.id === store.levelId}
                    @click=${(e: Event) => this.#press(l, e)} @contextmenu=${(e: MouseEvent) => this.#menu(l, e)}>${levelCode(l.name)}</button>
                ${i === levels.length - 1 && l.elevation >= -0.01 ? html`<div class="ground"></div>` : nothing}`)}
            </div>
            <button class="add" id="add-below" data-tip=${t('ui.level.below')} data-tip-side="left" aria-label=${t('ui.level.below')} @click=${() => addLevelHere(this.editor, 'below')}>
                <sh-icon name="plus" size="16"></sh-icon></button>
            ${built ? html`<button class="whole" aria-pressed=${whole} aria-label=${t('ui.view.whole')} data-tip="${t('ui.view.whole')}  ${shortcutLabel('Shift+Home', lang)}" data-tip-side="left"
                @click=${() => { this.#close(); this.editor.run('view.whole'); }}><sh-icon name="whole" size="20"></sh-icon></button>` : nothing}
            ${levels.length > 1 ? html`<button class="fan" aria-pressed=${settings.levels === 'exploded'} aria-label=${t('ui.level.fan')} data-tip=${t(settings.levels === 'exploded' ? 'ui.level.fan.off' : 'ui.level.fan')} data-tip-side="left"
                @click=${() => this.editor.fan()}><sh-icon name="layers" size="18"></sh-icon></button>` : nothing}
            ${built || settings.locked ? html`<button class="lock" aria-pressed=${settings.locked} aria-label=${t('lock.on')} data-tip="${t(settings.locked ? 'lock.off' : 'lock.on')}  ${shortcutLabel('Ctrl+Shift+L', lang)}" data-tip-side="left"
                @click=${() => { this.#close(); this.editor.run('building.lock'); }}><sh-icon name=${settings.locked ? 'lock' : 'unlock'} size="18"></sh-icon></button>` : nothing}
            ${this.open && current ? html`<div class="pop card" style="top: ${Math.max(0, this.#top - 12)}px">
                <input type="text" id="level-name" aria-label=${t('ui.level.rename')} .value=${current.name} @change=${(e: Event) => this.#rename(current, e)}
                    @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}>
                <sh-number wide id="level-height" label=${t('ui.level.height')} unit="m" min="1.5" max="6" .value=${current.height}
                    @sh-begin=${() => store.begin(t('ui.level.height'))}
                    @sh-preview=${(e: CustomEvent<number>) => store.preview(d => setLevelHeight(d, current.id, e.detail))}
                    @sh-commit=${(e: CustomEvent<number>) => {
                        if (store.busy) { store.preview(d => setLevelHeight(d, current.id, e.detail)); store.commit(); }
                        else store.update(t('ui.level.height'), d => setLevelHeight(d, current.id, e.detail));
                    }}
                    @sh-cancel=${() => store.cancel()}></sh-number>
                <div class="meta"><span>${t('ui.level.elevation')}</span><span class="num">${fmt(current.elevation)}</span></div>
                <div class="row">
                    <button class="btn outline" @click=${() => addLevelHere(this.editor, 'above')}><sh-icon name="chevron-up" size="16"></sh-icon>${t('ui.level.add')}</button>
                    <button class="btn danger" title=${t('ui.level.delete')} aria-label=${t('ui.level.delete')} style="flex: none" ?disabled=${store.doc.levels.length < 2}
                        @click=${() => { this.#close(); removeLevelHere(this.editor); }}><sh-icon name="trash"></sh-icon></button>
                </div>
            </div>` : nothing}`;
    }
}
customElements.define('sh-level-bar', LevelBar);
declare global { interface HTMLElementTagNameMap { 'sh-level-bar': LevelBar } }

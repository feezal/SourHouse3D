// The storeys as a small section through the house: the roof on top, the storeys stacked, the ground as a line.
// Beside it slides out what is on a storey: its rooms, each one click to step into. It comes when the pointer rests on a storey,
// and with a click (or a tap, or the left arrow key) on the current one, then together with the storey's measures.
import {css, html, nothing} from 'lit';
import {fmtArea, language, t} from '../i18n/index.ts';
import {goToStorey} from '../model/actions.ts';
import {setLevelHeight} from '../model/commands/index.ts';
import type {Id, Level} from '../model/types.ts';
import {addLevelHere, removeLevelHere, sees3d, seesWhole} from './actions.ts';
import {ShElement, controls, dismissable, shortcutLabel} from './base.ts';
import {rowMenu} from './context-menu.ts';
import {menuOf} from './menus.ts';
import {placeAt, placesOn, type Place} from './places.ts';
import './icons.ts';
import './number-field.ts';

/** The pointer rests before the rooms come, and may cut a corner before they go; from one storey to the next it is quicker. Milliseconds. */
const REST = 220, OVER = 110, LEAVE = 280;
/** between the card and the edge of the drawing */
const EDGE = 12;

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
    static override properties = {open: {state: true}, peek: {state: true}};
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
        /* there is something to slide out here */
        .level[aria-haspopup] .hint { position: absolute; left: 0; top: 50%; margin-top: -6px; opacity: 0.7; }
        .card { position: absolute; right: calc(100% + 8px); width: 272px; max-width: calc(100vw - 124px); padding: var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-2);
            animation: slide var(--sh-duration) var(--sh-ease); }
        @keyframes slide { from { opacity: 0; transform: translateX(8px); } }
        .card > * { flex: none; }
        .title { display: flex; justify-content: space-between; align-items: center; gap: var(--sh-space-2); min-height: var(--sh-control-md); padding: 0 var(--sh-space-2); border: 1px solid transparent; }
        .title b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .places { flex: 0 1 auto; min-height: 66px; margin: 0 calc(-1 * var(--sh-space-1)); overscroll-behavior: contain; }
        .places.few { min-height: 0; }
        .place { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; min-height: 30px; padding: 0 var(--sh-space-2) 0 var(--sh-space-1); border-radius: var(--sh-radius-sm); text-align: left; }
        .place sh-icon { color: var(--sh-text-muted); --sh-icon-accent: var(--sh-primary); opacity: 0.6; }
        .place .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .place:hover, .place:focus-visible { background: var(--sh-hover); }
        .place:focus-visible { box-shadow: inset 0 0 0 2px var(--sh-primary); }
        .place:hover sh-icon { opacity: 1; }
        .place[aria-current] { background: var(--sh-primary-soft); color: var(--sh-primary-text); font-weight: 600; }
        .place[aria-current] sh-icon { color: inherit; opacity: 1; }
        .place[aria-current] .num { color: inherit; font-weight: 400; }
        .outside { padding: var(--sh-space-2) var(--sh-space-1) var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        .none { padding: 0 var(--sh-space-2); color: var(--sh-text-muted); }
        @media (max-width: 720px) and (pointer: coarse) { .place { min-height: var(--sh-touch); font-size: var(--sh-font-lg); } .places { min-height: 110px; } }
        .pop .row { display: flex; gap: var(--sh-space-1); }
        .pop .row .btn { flex: 1; }
        .pop .meta { display: flex; justify-content: space-between; color: var(--sh-text-muted); font-size: var(--sh-font-sm); padding: 0 var(--sh-space-1); }
        .danger:hover:not(:disabled) { color: var(--sh-danger); }
    `];
    protected override watch = ['store:doc', 'store:level', 'settings', 'lang', 'prefs', 'held', 'eye'] as const;
    /** the card with the current storey's measures was asked for */
    declare open: boolean;
    /** the storey whose rooms are shown because the pointer rests there */
    declare peek: Id | null;
    #timer: ReturnType<typeof setTimeout> | undefined;
    /** the room somebody walks in */
    #here: Id | null = null;
    protected override changed(e: string): void {
        if (e === 'eye') {
            const {eye, store} = this.editor, here = eye && placeAt(store.doc, store.levelId, eye.p);
            if (here === this.#here) return;
            this.#here = here;
            // nobody sees it: the next opening draws it anyway
            return this.open || this.peek ? this.requestUpdate() : undefined;
        }
        if (e !== 'held') return this.requestUpdate();
        const at = this.renderRoot.querySelector<HTMLElement>('.lock');
        at?.classList.remove('nudge');
        void at?.offsetWidth;
        at?.classList.add('nudge');
    }
    #off: (() => void) | null = null;

    constructor() {
        super();
        this.open = false;
        this.peek = null;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.addEventListener('pointerleave', this.#away);
        this.addEventListener('keydown', this.#key);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        clearTimeout(this.#timer);
        this.#off?.();
        this.#off = null;
        this.removeEventListener('pointerleave', this.#away);
        this.removeEventListener('keydown', this.#key);
    }
    protected override firstUpdated(): void {
        // from one row to the next the host itself hears nothing
        (this.renderRoot as ShadowRoot).addEventListener('pointerover', e => this.#over(e as PointerEvent));
    }
    /** What the pointer rests on. A finger does not hover, and whoever passes by with something in the hand wants nothing here. */
    #over = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse' || e.buttons) return;
        clearTimeout(this.#timer);
        const path = e.composedPath(), at = path.find((x): x is HTMLElement => x instanceof HTMLElement && x.dataset['level'] !== undefined);
        const inside = path.some(x => x instanceof HTMLElement && x.classList.contains('card'));
        if (this.open || inside) return;
        const id = at?.dataset['level'] ?? null;
        if (id === this.peek) return;
        this.#timer = setTimeout(() => (this.peek = id), !this.peek ? REST : id ? OVER : LEAVE);
    };
    #away = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(this.#timer);
        if (this.peek) this.#timer = setTimeout(() => (this.peek = null), LEAVE);
    };
    /** The card stands beside its storey, and inside the drawing whatever is in it. */
    protected override updated(): void {
        this.#place();
        // the field of the height grows a moment later, before anything is painted
        void this.renderRoot.querySelector('sh-number')?.updateComplete.then(() => this.#place());
    }
    #place(): void {
        const card = this.renderRoot.querySelector<HTMLElement>('.card'), id = card?.dataset['of'], stage = this.offsetParent;
        const at = [...this.renderRoot.querySelectorAll<HTMLElement>('.level')].find(x => x.dataset['level'] === id);
        if (!card || !at || !stage) return;
        const room = stage.clientHeight - 2 * EDGE;
        card.style.maxHeight = `${room}px`;
        card.style.top = `${Math.max(EDGE - this.offsetTop, Math.min(at.offsetTop - EDGE, room + EDGE - this.offsetTop - card.offsetHeight))}px`;
    }
    #enter(place: Place, e: MouseEvent): void {
        const store = this.editor.store, mouse = (e as PointerEvent).pointerType === 'mouse', at = store.doc.rooms[place.id] ?? store.doc.zones[place.id];
        store.setHover(null);
        // the pointer lies on the list still: the next room is one click away. Under a finger it would cover what one came to see
        this.#close();
        this.peek = mouse && at ? at.levelId : null;
        // with the keys one goes on from the storey; the space bar and the arrows of the walk are not for this row
        if (e.detail === 0) this.#level(at?.levelId)?.focus();
        else (e.currentTarget as HTMLElement).blur();
        this.editor.stepInto(place.id);
    }
    #rows(): HTMLElement[] {
        return [...this.renderRoot.querySelectorAll<HTMLElement>('.place')];
    }
    #intoRows(): void {
        void this.updateComplete.then(() => (this.#rows().find(x => x.hasAttribute('aria-current')) ?? this.#rows()[0])?.focus());
    }
    #level(id: Id | undefined): HTMLElement | undefined {
        return [...this.renderRoot.querySelectorAll<HTMLElement>('.level')].find(x => x.dataset['level'] === id);
    }
    /** ← from a storey into its rooms, ↑ ↓ among them, → back. */
    #key(e: KeyboardEvent): void {
        const at = e.composedPath()[0] as HTMLElement, level = at.dataset['level'];
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (level !== undefined && e.key === 'ArrowLeft') {
            clearTimeout(this.#timer);
            if (!this.open) {
                this.peek = level;
                this.#keep();
            }
            this.#intoRows();
        } else if (at.classList.contains('place') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            const all = this.#rows();
            all[(all.indexOf(at) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
        } else if (at.classList.contains('place') && e.key === 'ArrowRight') {
            this.#level(this.renderRoot.querySelector<HTMLElement>('.card')?.dataset['of'])?.focus();
            if (!this.open) this.#close();
        } else return;
        // on a walk the arrows are for the feet
        e.preventDefault();
        e.stopPropagation();
    }
    /** The card of the current storey with its name ready to be typed over. */
    rename(): void {
        if (!this.open) this.#show();
        void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLInputElement>('#level-name')?.select());
    }
    #show(): void {
        clearTimeout(this.#timer);
        this.peek = null;
        this.open = true;
        this.toggleAttribute('open', true);
        this.#keep();
    }
    /** Asked for, not only passed by: it stays until a press somewhere else or Esc, and the keys are its own, on a walk too. */
    #keep(): void {
        this.#off ??= dismissable(this, this.#close);
        this.toggleAttribute('data-keys', true);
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
        clearTimeout(this.#timer);
        this.open = false;
        this.peek = null;
        this.toggleAttribute('open', false);
        this.toggleAttribute('data-keys', false);
    };
    #press(level: Level, e: MouseEvent): void {
        const {store} = this.editor;
        if (store.levelId !== level.id) {
            // its rooms stay where the pointer has brought them
            const {peek} = this;
            this.#close();
            if (peek === level.id) this.peek = peek;
            return goToStorey(store, level.id);
        }
        // the house was closed: the click opened it. The next one asks for the storey's measures
        const opened = this.editor.lookInto();
        if (this.open || (opened && sees3d(this.editor))) return this.#close();
        this.#show();
        if (e.detail === 0) this.#intoRows();
    }
    #rename(level: Level, e: Event): void {
        const name = (e.target as HTMLInputElement).value.trim();
        if (name && name !== level.name) this.editor.store.update(t('ui.level.rename'), d => void (d.levels.find(l => l.id === level.id)!.name = name));
    }

    #places(level: Level) {
        const {store, settings} = this.editor, all = placesOn(store.doc, level.id), walking = settings.camera === 'walk';
        if (!all.length) return html`<div class="none">${t('ui.insp.norooms')}</div>`;
        const light = (x: Place | null) => {
            // from outside one sees which room is meant, where its storey is shown
            const kind = x && (store.doc.rooms[x.id] ? 'room' : 'zone');
            store.setHover(x && kind && !walking && level.id === store.levelId ? {kind, id: x.id} : null);
        };
        return html`<div class="places scroll ${all.length < 3 ? 'few' : ''}">${all.map((x, i) => html`
            ${x.outside && !all[i - 1]?.outside && i > 0 ? html`<div class="outside">${t('ui.level.outside')}</div>` : nothing}
            <button class="place" data-place=${x.id} aria-current=${walking && x.id === this.#here ? 'location' : nothing} @click=${(e: MouseEvent) => this.#enter(x, e)}
                @pointerenter=${() => light(x)} @pointerleave=${() => light(null)}>
                <sh-icon name=${walking && x.id === this.#here ? 'walk' : 'enter'} size="16"></sh-icon><span class="grow">${x.name}</span><span class="num muted">${fmtArea(x.area)}</span></button>`)}</div>`;
    }

    override render() {
        const {store, settings} = this.editor;
        const levels = [...store.doc.levels].reverse();
        const current = levels.find(l => l.id === store.levelId);
        const lang = language(), d = store.doc, whole = seesWhole(this.editor);
        const built = [d.walls, d.roofs, d.items].some(x => Object.keys(x).length > 0);
        const shown = this.open ? current : levels.find(l => l.id === this.peek);
        const {eye} = this.editor;
        this.#here = eye && placeAt(d, store.levelId, eye.p);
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
                <button class="level" role="radio" data-level=${l.id} aria-checked=${l.id === store.levelId} aria-label="${l.name}, ${fmt(l.elevation)}" aria-haspopup=${l.id === store.levelId ? 'dialog' : nothing} aria-expanded=${l.id === shown?.id}
                    @click=${(e: MouseEvent) => this.#press(l, e)} @contextmenu=${(e: MouseEvent) => this.#menu(l, e)}>${l.id === store.levelId ? html`<sh-icon class="hint" name="chevron-left" size="12"></sh-icon>` : nothing}${levelCode(l.name)}</button>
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
            ${shown && !this.open ? html`<div class="card" role="group" aria-label=${t('ui.level.rooms', {name: shown.name})} data-of=${shown.id}>
                <div class="title"><b>${shown.name}</b><span class="num muted">${fmt(shown.elevation)}</span></div>${this.#places(shown)}</div>` : nothing}
            ${this.open && current ? html`<div class="pop card" role="dialog" aria-label=${current.name} data-of=${current.id}>
                <input type="text" id="level-name" aria-label=${t('ui.level.rename')} .value=${current.name} @change=${(e: Event) => this.#rename(current, e)}
                    @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}>
                ${this.#places(current)}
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

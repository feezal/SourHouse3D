// The furniture catalogue: search, categories, tiles drawn as the piece's own plan symbol. Click or drag to place.
import {LitElement, css, html, nothing} from 'lit';
import type {PropertyValues} from 'lit';
import {unsafeSVG} from 'lit/directives/unsafe-svg.js';
import {catalogVersion, freshOf, resolveParams, sizesFor} from '../catalog/index.ts';
import {installedTurn, offeredTypes, want} from '../catalog/installed.ts';
import type {CatalogCategory, ItemSize, ItemType} from '../catalog/types.ts';
import {language, t, tx} from '../i18n/index.ts';
import {DRAG_TYPE} from '../plan2d/plan-view.ts';
import {renderThumbnail} from '../view3d/thumbs.ts';
import {ShElement, controls, getPrefs} from './base.ts';
import {forgetReplacing, replaceBy, replacing, stopReplacing} from './replacing.ts';
import {placeItem} from './start.ts';
import {titleOf} from './titles.ts';
import {rowMenu} from './context-menu.ts';
import {menuOfPiece} from './menus.ts';
import './icons.ts';

const ORDER: CatalogCategory[] = ['living', 'sleeping', 'dining', 'kitchen', 'bath', 'storage', 'office', 'media', 'lighting', 'kids', 'laundry', 'decor',
    'smarthome', 'plants', 'outdoor', 'vehicles'];
const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const symbols = new Map<string, string>();
/** The plan symbol of a type as SVG, fitted into a box; drawn once. */
export function symbolSvg(type: ItemType, size: ItemSize = freshOf(type).size): string {
    const key = `${type.id}|${type.fresh ? catalogVersion() : ''}|${size.w}|${size.d}|${size.h}`;
    const known = symbols.get(key);
    if (known) return known;
    let body = '';
    try {
        const paths = type.symbol?.(size, resolveParams(type, freshOf(type).params)) ?? [];
        body = paths.map(x => `<path class="${x.style}" d="${x.d}"/>`).join('');
    } catch (e) {
        console.error(`symbol of ${type.id}`, e);
    }
    if (!body) body = `<rect class="body" x="${-size.w / 2}" y="${-size.d / 2}" width="${size.w}" height="${size.d}" rx="${Math.min(size.w, size.d) * 0.06}"/>`;
    // all symbols at one scale, as on a plan — only what is larger than the window (or tiny) is fitted
    const pad = 0.08, need = Math.max((size.w + 2 * pad) / 2, size.d + 2 * pad);
    const h = Math.min(Math.max(need, 1.15), Math.max(need, 0.5) * 1.6), w = h * 2;
    const svg = `<svg viewBox="${-w / 2} ${-h / 2} ${w} ${h}" preserveAspectRatio="xMidYMid meet">${body}</svg>`;
    symbols.set(key, svg);
    return svg;
}

export const symbolCss = css`
    .sym svg { display: block; width: 100%; height: 100%; }
    .sym svg * { vector-effect: non-scaling-stroke; stroke: var(--sh-text); stroke-width: 1.1; stroke-linejoin: round; stroke-linecap: round; fill: none; }
    .sym svg .body { fill: var(--sh-surface); stroke-width: 1.4; }
    .sym svg .soft { fill: var(--sh-hover); stroke-width: 0.8; }
    .sym svg .line { stroke-width: 0.8; }
    .sym svg .dash { stroke-width: 0.8; stroke-dasharray: 3 2.5; stroke: var(--sh-text-muted); }
`;

const pictures = new Map<string, string | null>();
/** A piece's picture: its plan symbol at once, the rendered view as soon as the tile is seen and the picture is made. */
export class Thumb extends LitElement {
    static override properties = {type: {attribute: false}, url: {state: true}};
    static override styles = [symbolCss, css`
        :host { display: block; height: 76px; position: relative; pointer-events: none; }
        .sym { position: absolute; inset: 10px 4px; }
        img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; animation: in 200ms ease-out; }
        @keyframes in { from { opacity: 0; } }
    `];
    declare type: ItemType;
    declare url: string | null;
    #seen: IntersectionObserver | null = null;

    constructor() {
        super();
        this.url = null;
    }
    // a tile is reused for another piece when the list changes (a search): the picture has to follow the type
    protected override willUpdate(changed: PropertyValues): void {
        if (!changed.has('type')) return;
        this.#seen?.disconnect();
        this.#seen = null;
        const id = this.type?.id, key = this.type?.fresh ? `${id}|${catalogVersion()}` : id;
        this.url = pictures.get(key) ?? null;
        if (this.url || pictures.get(key) === null) return;
        this.#seen = new IntersectionObserver(entries => {
            if (!entries.some(e => e.isIntersecting)) return;
            this.#seen?.disconnect();
            // an installed model is read when somebody sees its tile; the type that comes then is a new one
            if (this.type.pending) return want(this.type);
            void renderThumbnail(id, 192).then(url => {
                pictures.set(key, url);
                if (this.type.id === id) this.url = url;
            });
        }, {rootMargin: '200px'});
        this.#seen.observe(this);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#seen?.disconnect();
    }
    override render() {
        return this.url ? html`<img src=${this.url} alt="" draggable="false">` : html`<div class="sym">${unsafeSVG(symbolSvg(this.type))}</div>`;
    }
}
customElements.define('sh-thumb', Thumb);

export class CatalogPanel extends ShElement {
    static override properties = {category: {state: true}, query: {state: true}, start: {}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-right: 1px solid var(--sh-border); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-2) var(--sh-space-2) 0 var(--sh-space-3); }
        h2 { margin: 0; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        .top { padding: var(--sh-space-2) var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .cats { display: flex; gap: var(--sh-space-1); overflow-x: auto; scrollbar-width: none; margin: 0 calc(-1 * var(--sh-space-3)); padding: 0 var(--sh-space-3);
            mask-image: linear-gradient(90deg, transparent, #000 12px, #000 calc(100% - 28px), transparent); }
        .cats::-webkit-scrollbar { display: none; }
        .cat { flex: none; }
        .cat { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        .cat:hover { background: var(--sh-hover); color: var(--sh-text); }
        .cat[aria-checked='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .body { flex: 1; padding: 0 var(--sh-space-3) var(--sh-space-3); }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-2); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        h4:first-child { margin-top: var(--sh-space-1); }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: var(--sh-space-2); }
        .tile { display: flex; flex-direction: column; gap: var(--sh-space-1); padding: var(--sh-space-2); border-radius: var(--sh-radius-md); border: 1px solid var(--sh-border);
            text-align: left; cursor: grab; min-width: 0; transition: border-color var(--sh-duration) var(--sh-ease), box-shadow var(--sh-duration) var(--sh-ease), transform var(--sh-duration) var(--sh-ease); }
        .tile:hover { border-color: var(--sh-border-strong); box-shadow: var(--sh-shadow-1); transform: translateY(-1px); }
        .tile[aria-pressed='true'] { border-color: var(--sh-primary); background: var(--sh-primary-soft); }
        .name { font-size: var(--sh-font-sm); line-height: 1.25; height: 2.5em; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
        .size { font-size: var(--sh-font-xs); color: var(--sh-text-muted); }
        .sizes { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: var(--sh-space-1); padding: 0 0 var(--sh-space-1); }
        .sizes button { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); font-size: var(--sh-font-xs); }
        .sizes button:hover { background: var(--sh-hover); }
        .swap { margin: 0 var(--sh-space-3); padding: var(--sh-space-2) var(--sh-space-3); border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); font-size: var(--sh-font-sm); line-height: 1.35; }
        .swap b { display: block; font-weight: 600; overflow-wrap: anywhere; }
        .swap .btn { margin-top: var(--sh-space-1); }
        .more { width: 100%; justify-content: flex-start; margin-bottom: var(--sh-space-1); color: var(--sh-text-muted); }
        .empty { padding: var(--sh-space-6) var(--sh-space-3); color: var(--sh-text-muted); text-align: center; }
    `];
    protected override watch = ['tool', 'lang', 'prefs', 'model', 'store:selection'] as const;
    #offer = '';
    /** the house changes all the time, what is offered hardly ever */
    protected override changed(e: string): void {
        if (e === 'model') {
            const now = `${catalogVersion()}|${installedTurn()}|${Object.keys(this.editor.store.doc.assets).length}`;
            if (now === this.#offer) return;
            this.#offer = now;
        }
        // what is selected matters only while it waits to be replaced
        if (e === 'store:selection' && !this.#swaps) return;
        this.requestUpdate();
    }
    #swaps = false;
    /** a panel that is closed takes the question with it */
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        if (this.#swaps) forgetReplacing(this.editor);
    }
    declare category: CatalogCategory | 'all' | 'flatpack';
    /** asked for from outside (the garden menu's trees): shown when it changes */
    declare start: string;
    declare query: string;

    constructor() {
        super();
        this.category = 'all';
        this.query = '';
    }
    protected override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        if (changed.has('start') && this.start) {
            this.category = this.start as CatalogCategory;
            this.query = '';
        }
    }
    override firstUpdated(): void {
        this.renderRoot.querySelector<HTMLInputElement>('input')?.focus({preventScroll: true});
    }
    protected override updated(changed: PropertyValues): void {
        super.updated(changed);
        // asked for from outside, the chosen kind may lie beyond the edge of the row: one has to see where one is
        if (changed.has('start') && this.start) this.renderRoot.querySelector<HTMLElement>('.cat[aria-checked="true"]')?.scrollIntoView({inline: 'center', block: 'nearest'});
    }

    #active(): string | undefined {
        const tool = this.editor.tool as {id: string; options?: {type?: string}} | null;
        return tool?.id === 'item' ? tool.options?.type : undefined;
    }
    /** what was opened for this goes with it */
    #leave(opened: boolean): void {
        if (opened) this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}));
    }
    /** While something waits to be replaced a click on a tile does that, and nothing is placed. */
    #successor(x: ItemType) {
        const {size} = freshOf(x), cm = (v: number) => Math.round(v * 100);
        return html`<button class="tile" style="cursor: pointer" data-item=${x.id} title=${tx(x.name)} @click=${() => this.#leave(replaceBy(this.editor, x.id))}>
            <sh-thumb .type=${x}></sh-thumb><div class="name">${tx(x.name)}</div><div class="size num">${cm(size.w)} × ${cm(size.d)} × ${cm(size.h)}</div></button>`;
    }
    #tile(x: ItemType, active: string | undefined) {
        if (this.#swaps) return this.#successor(x);
        const lang = language();
        const cm = (v: number) => Math.round(v * 100), {size} = freshOf(x), sizes = sizesFor(x);
        return html`<button class="tile" draggable="true" data-item=${x.id} aria-pressed=${active === x.id} title=${x.name[lang]}
            @click=${() => placeItem(this.editor, x.id)} @contextmenu=${(e: MouseEvent) => rowMenu(this.editor, () => menuOfPiece(this.editor, x), e)}
            @dragstart=${(e: DragEvent) => {
                e.dataTransfer?.setData(DRAG_TYPE, x.id);
                e.dataTransfer?.setData('text/plain', x.name[lang]);
                if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
                placeItem(this.editor, x.id);
            }}>
            <sh-thumb .type=${x}></sh-thumb>
            <div class="name">${x.name[lang]}</div>
            <div class="size num">${cm(size.w)} × ${cm(size.d)} × ${cm(size.h)}</div>
        </button>
        ${active === x.id && sizes.length ? html`<div class="sizes">${sizes.map(s => html`<button class="num"
            @click=${() => placeItem(this.editor, x.id, {size: s.size, ...(s.params ? {params: s.params} : {})})}>${tx(s.label)}</button>`)}</div>` : nothing}`;
    }

    override render() {
        const old = replacing(this.editor), all = offeredTypes(this.editor.store.doc);
        this.#swaps = old !== null;
        const cats = ORDER.filter(c => all.some(x => x.category === c));
        const words = fold(this.query).split(/\s+/).filter(Boolean);
        const active = this.#active();
        const together = this.category === 'flatpack';
        const match = (x: ItemType) => {
            const hay = fold(`${x.name.de} ${x.name.en} ${x.keywords?.join(' ') ?? ''} ${x.id} ${x.flatpack ? t('ui.catalog.flatpack.words') : ''}`);
            return words.every(w => hay.includes(w));
        };
        // who types WC means the thing of that name, not the washbasin that is found under it as well
        const rank = (x: ItemType) => {
            const name = fold(tx(x.name));
            return name.startsWith(words[0]!) ? 0 : name.includes(words[0]!) ? 1 : 2;
        };
        const list = words.length ? all.filter(match).sort((a, b) => rank(a) - rank(b)) : this.category === 'all' ? all : all.filter(x => together ? x.flatpack : x.category === this.category);
        const recent = getPrefs().recentItems.map(id => all.find(x => x.id === id)).filter(x => x !== undefined).slice(0, 4);
        // what comes flat-packed is a selection across the categories, so it keeps their headings
        const grouped = !words.length && (this.category === 'all' || together), shown = together ? list : all;
        return html`
            <header><h2>${t(old ? 'edit.replace' : 'ui.catalog')}</h2>
                <button class="btn" aria-label=${t('ui.close')} title=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}>
                    <sh-icon name="close"></sh-icon></button></header>
            ${old ? html`<div class="swap" data-replacing=${old.length}><b>${old.length > 1 ? t('edit.replace.many', {n: old.length}) : t('edit.replace.one', {name: titleOf(this.editor.store.doc, {kind: 'item', id: old[0]!}).name})}</b>
                ${t('edit.replace.hint')}<br><button class="btn outline" data-act="cancel-replace" @click=${() => this.#leave(stopReplacing(this.editor))}>${t('edit.replace.cancel')}</button></div>` : nothing}
            <div class="top">
                <input type="search" placeholder=${t('ui.catalog.search')} .value=${this.query} @input=${(e: InputEvent) => (this.query = (e.target as HTMLInputElement).value)}>
                <div class="cats" role="radiogroup" @wheel=${(e: WheelEvent) => {
                    // a mouse wheel turns the one row of categories sideways
                    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) (e.currentTarget as HTMLElement).scrollLeft += e.deltaY;
                }}>
                    <button class="cat" role="radio" aria-checked=${this.category === 'all' && !words.length} @click=${() => { this.category = 'all'; this.query = ''; }}>${t('ui.catalog.all')}</button>
                    ${cats.map(c => html`<button class="cat" role="radio" data-category=${c} aria-checked=${this.category === c && !words.length}
                        @click=${(e: Event) => { this.category = c; this.query = ''; (e.currentTarget as HTMLElement).scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'}); }}>${t(`ui.cat.${c}`)}</button>`)}
                    <button class="cat" role="radio" data-category="flatpack" aria-checked=${together && !words.length} title=${t('ui.catalog.flatpack.hint')}
                        @click=${(e: Event) => { this.category = 'flatpack'; this.query = ''; (e.currentTarget as HTMLElement).scrollIntoView({inline: 'center', block: 'nearest', behavior: 'smooth'}); }}>${t('ui.catalog.flatpack')}</button>
                </div>
            </div>
            <div class="body scroll">
                ${all.length === 0 ? html`<div class="empty">${t('ui.catalog.none')}</div>` : list.length === 0 ? html`<div class="empty">${t('ui.catalog.empty')}</div>` : nothing}
                ${words.length ? nothing : html`<button class="btn text more" id="models" @click=${() => this.editor.run('file.models')}><sh-icon name="plus" size="16"></sh-icon>${t('models.more')}</button>`}
                ${grouped && !together && recent.length ? html`<h4>${t('ui.catalog.recent')}</h4><div class="grid">${recent.map(x => this.#tile(x, undefined))}</div>` : nothing}
                ${grouped
                    ? cats.filter(c => shown.some(x => x.category === c)).map(c => html`<h4>${t(`ui.cat.${c}`)}</h4><div class="grid">${shown.filter(x => x.category === c).map(x => this.#tile(x, active))}</div>`)
                    : html`<div class="grid">${list.map(x => this.#tile(x, active))}</div>`}
            </div>`;
    }
}
customElements.define('sh-catalog-panel', CatalogPanel);
declare global { interface HTMLElementTagNameMap { 'sh-catalog-panel': CatalogPanel } }

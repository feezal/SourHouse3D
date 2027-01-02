// The catalogue: a table of contents of areas and groups, one long list per area, search. Tiles show the piece's picture. Click or drag to place.
import {LitElement, css, html, nothing} from 'lit';
import type {PropertyValues} from 'lit';
import {unsafeSVG} from 'lit/directives/unsafe-svg.js';
import {calledAs, catalogVersion, freshOf, itemType, resolveParams, sizesFor} from '../catalog/index.ts';
import type {Item} from '../model/types.ts';
import {installedTurn, offeredTypes, want} from '../catalog/installed.ts';
import {AREAS, areaOf, groupNamed, groupOf, placesNamed, placesOf, type Area, type AreaId, type Group, type Place} from '../catalog/groups.ts';
import {pointInPolygon} from '../geom/vec.ts';
import {MARKS, findItems, type Hit, type Mark} from '../catalog/search.ts';
import type {ItemSize, ItemType, Params} from '../catalog/types.ts';
import {language, t, tx} from '../i18n/index.ts';
import {DRAG_TYPE} from '../plan2d/plan-view.ts';
import {keyOf, kindsOf, pictureOf, pieceKey, presetOf, spreadOut} from '../catalog/spread.ts';
import {renderThumbnail} from '../view3d/thumbs.ts';
import {PHONE, ShElement, controls, getPrefs} from './base.ts';
import {forgetReplacing, replaceBy, replacing, stopReplacing} from './replacing.ts';
import {placeItem, placeLike, thingsIn} from './start.ts';
import {titleOf} from './titles.ts';
import {rowMenu} from './context-menu.ts';
import {menuOfPiece} from './menus.ts';
import './icons.ts';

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
    .sym svg .wet { stroke-width: 0.9; stroke-dasharray: 3 2.5; stroke: var(--sh-medium-garden); }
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
        const type = this.type, id = type?.id, key = type?.kind !== undefined ? keyOf(type) : type?.fresh ? `${id}|${catalogVersion()}` : id;
        this.url = pictures.get(key) ?? null;
        if (this.url || pictures.get(key) === null) return;
        this.#seen = new IntersectionObserver(entries => {
            if (!entries.some(e => e.isIntersecting)) return;
            this.#seen?.disconnect();
            // an installed model is read when somebody sees its tile; the type that comes then is a new one
            if (this.type.pending) return want(this.type);
            void renderThumbnail(id, 192, pictureOf(type)).then(url => {
                pictures.set(key, url);
                if (this.type === type || (this.type.id === id && this.type.kind === type.kind)) this.url = url;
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

/** Where somebody was in the catalogue: it comes back there when it is opened again, which on a phone is after every piece. */
/** besides the areas and the marks: what stands in the house */
const HOUSE = 'standing', FITS = 'fits';
type View = AreaId | Mark | typeof HOUSE | typeof FITS;
/** Where somebody is, as far as the selection says: a room or an area outside by its name, or a piece. */
interface Where { title: string; places: Place[]; piece?: ItemType }
const ZONE_PLACES: Partial<Record<string, Place[]>> = {lawn: ['garden'], meadow: ['garden'], soil: ['garden'], flowerbed: ['garden'], deck: ['terrace'], paving: ['terrace', 'entrance'], gravel: ['entrance', 'garden']};
interface Stand { area: View | null; query: string; scroll: number }
const stands = new WeakMap<object, Stand>();

export class CatalogPanel extends ShElement {
    static override properties = {area: {state: true}, query: {state: true}, at: {state: true}, start: {}, folded: {type: Boolean, reflect: true}, tall: {type: Boolean, reflect: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-right: 1px solid var(--sh-border); }
        header { display: flex; align-items: center; gap: var(--sh-space-1); padding: var(--sh-space-2) var(--sh-space-2) 0 var(--sh-space-3); }
        header h2 { flex: 1; }
        .peek, .holding { display: none; }
        h2 { margin: 0; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        .top { padding: var(--sh-space-2) var(--sh-space-3); display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .crumb { display: flex; align-items: center; gap: var(--sh-space-1); min-width: 0; }
        .crumb .back { height: var(--sh-control-sm); padding: 0 var(--sh-space-1); margin-left: calc(-1 * var(--sh-space-1)); border-radius: var(--sh-radius-sm); color: var(--sh-primary-text);
            display: inline-flex; align-items: center; gap: var(--sh-space-1); font-size: var(--sh-font-sm); flex: none; }
        .crumb .back:hover { background: var(--sh-hover); }
        .crumb b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .crumb span { color: var(--sh-text-muted); }
        .index { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chip { height: var(--sh-control-sm); padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); font-size: var(--sh-font-xs);
            display: inline-flex; align-items: center; gap: var(--sh-space-1); white-space: nowrap; }
        .chip:hover { background: var(--sh-hover); }
        .chip[aria-current='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); border-color: transparent; }
        .chip i { font-style: normal; color: var(--sh-text-muted); }
        .body { flex: 1; padding: 0 var(--sh-space-3) var(--sh-space-3); position: relative; }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-2); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); display: flex; justify-content: space-between; gap: var(--sh-space-2); }
        h4:first-child { margin-top: var(--sh-space-1); }
        /* the heading of the group one is in stays where it can be read */
        h3 { position: sticky; top: 0; z-index: 2; margin: 0 calc(-1 * var(--sh-space-3)) var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3); background: var(--sh-surface);
            border-bottom: 1px solid var(--sh-border); font: 600 var(--sh-font-sm) / 1.4 var(--sh-font); display: flex; justify-content: space-between; gap: var(--sh-space-2); }
        h3 span { font-weight: 400; color: var(--sh-text-muted); }
        section { padding-bottom: var(--sh-space-3); }
        /* also the last group can be brought to the top, where the index says one is */
        section:last-of-type { min-height: 100%; box-sizing: border-box; }
        .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: var(--sh-space-2); }
        .tile { position: relative; display: flex; flex-direction: column; gap: var(--sh-space-1); padding: var(--sh-space-2); border-radius: var(--sh-radius-md); border: 1px solid var(--sh-border);
            text-align: left; cursor: grab; min-width: 0; transition: border-color var(--sh-duration) var(--sh-ease), box-shadow var(--sh-duration) var(--sh-ease), transform var(--sh-duration) var(--sh-ease); }
        .tile:hover { border-color: var(--sh-border-strong); box-shadow: var(--sh-shadow-1); transform: translateY(-1px); }
        .tile[aria-pressed='true'] { border-color: var(--sh-primary); background: var(--sh-primary-soft); }
        .name { font-size: var(--sh-font-sm); line-height: 1.25; height: 2.5em; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; hyphens: auto; }
        .size { font-size: var(--sh-font-xs); color: var(--sh-text-muted); }
        .size.asked { color: var(--sh-primary-text); font-weight: 600; }
        .tag { position: absolute; top: var(--sh-space-1); right: var(--sh-space-1); z-index: 1; padding: 2px var(--sh-space-1); border-radius: var(--sh-radius-full); background: var(--sh-surface-sub);
            border: 1px solid var(--sh-border); color: var(--sh-text-muted); font-size: 10px; line-height: 1.2; pointer-events: none; }
        .tag.own { right: auto; left: var(--sh-space-1); }
        .sizes { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: var(--sh-space-1); padding: 0 0 var(--sh-space-1); }
        .sizes button { height: 24px; padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); font-size: var(--sh-font-xs); }
        .sizes button:hover { background: var(--sh-hover); }
        /* one row of what was taken last: as many as there is room for */
        .strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); grid-template-rows: auto; grid-auto-rows: 0; overflow: hidden; column-gap: var(--sh-space-2); }
        .mini { aspect-ratio: 1; border: 1px solid var(--sh-border); border-radius: var(--sh-radius-md); cursor: grab; overflow: hidden; min-width: 0; }
        .mini:hover { border-color: var(--sh-border-strong); box-shadow: var(--sh-shadow-1); }
        .mini sh-thumb { height: 100%; }
        nav { margin-top: var(--sh-space-3); }
        .fits { margin-bottom: var(--sh-space-1); }
        .fits .strip + h4 { margin-top: var(--sh-space-3); }
        .fits h4 span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .area { border-top: 1px solid var(--sh-border); padding: var(--sh-space-1) 0 var(--sh-space-2); }
        .area .t { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; height: var(--sh-control-md); margin: 0 calc(-1 * var(--sh-space-1)); padding: 0 var(--sh-space-1);
            width: calc(100% + 2 * var(--sh-space-1)); border-radius: var(--sh-radius-sm); font-weight: 600; text-align: left; }
        .area .t:hover { background: var(--sh-hover); }
        .area .t sh-icon { --sh-icon-accent: var(--sh-primary); }
        .area .t .n { margin-left: auto; font-weight: 400; color: var(--sh-text-muted); font-size: var(--sh-font-xs); display: inline-flex; align-items: center; }
        .area .g { display: flex; flex-wrap: wrap; column-gap: var(--sh-space-1); font-size: var(--sh-font-sm); line-height: 1.5; }
        .area .g button { border-radius: var(--sh-radius-xs); white-space: nowrap; }
        .area .g button:hover { color: var(--sh-primary-text); text-decoration: underline; }
        .area .g button:not(:last-child)::after { content: ' ·'; color: var(--sh-text-muted); }
        .swap { margin: 0 var(--sh-space-3); padding: var(--sh-space-2) var(--sh-space-3); border-radius: var(--sh-radius-md); background: var(--sh-primary-soft); font-size: var(--sh-font-sm); line-height: 1.35; }
        .swap b { display: block; font-weight: 600; overflow-wrap: anywhere; }
        .swap .btn { margin-top: var(--sh-space-1); }
        .link { color: var(--sh-primary-text); border-radius: var(--sh-radius-xs); }
        .link:hover { text-decoration: underline; }
        .more { width: 100%; justify-content: flex-start; margin-top: var(--sh-space-1); color: var(--sh-text-muted); }
        .empty { padding: var(--sh-space-6) var(--sh-space-3); color: var(--sh-text-muted); text-align: center; }
        /* a finger needs more than a pointer */
        @media (max-width: 720px) {
            .peek { display: flex; align-items: center; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-2) var(--sh-space-3); }
            .peek .strip { flex: 1; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); }
            .peek .btn { height: var(--sh-touch); min-width: var(--sh-touch); }
            .mini.held { border-color: var(--sh-primary); background: var(--sh-primary-soft); cursor: default; display: block; }
            .holding { display: block; padding: 0 var(--sh-space-3) var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
            .holding b { color: var(--sh-text); font-weight: 600; }
        }
        @media (max-width: 720px), (pointer: coarse) {
            .area .t { height: var(--sh-touch); font-size: var(--sh-font-lg); }
            /* the whole area is one key: its groups only say what is in it, and are chosen inside */
            .area { position: relative; padding-bottom: var(--sh-space-2); }
            .area .t::after { content: ''; position: absolute; inset: 0; }
            .area .g { font-size: var(--sh-font-md); color: var(--sh-text-muted); }
            .area .g button { pointer-events: none; }
            .area.marks .g { gap: var(--sh-space-2); padding-top: var(--sh-space-2); }
            .area.marks .g button { pointer-events: auto; height: 36px; padding: 0 var(--sh-space-3); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-full); color: var(--sh-text); }
            .area.marks .g button::after { content: none; }
            .chip, .crumb .back { height: 36px; padding: 0 var(--sh-space-3); font-size: var(--sh-font-md); }
            .sizes button { height: 36px; padding: 0 var(--sh-space-3); font-size: var(--sh-font-md); }
            .strip { grid-template-columns: repeat(auto-fill, minmax(52px, 1fr)); }
        }
    `];
    protected override watch = ['tool', 'lang', 'prefs', 'model', 'store:selection'] as const;
    #offer = '';
    /** the house changes all the time, what is offered hardly ever */
    protected override changed(e: string): void {
        if (e === 'model') {
            // what stands in the house is counted on the first page and listed on a page of its own
            const now = `${catalogVersion()}|${installedTurn()}|${Object.keys(this.editor.store.doc.assets).length}|${this.query || (this.area !== null && this.area !== HOUSE) || this.editor.store.doc.items === this.#items ? '' : ++this.#turn}`;
            if (now === this.#offer) return;
            this.#offer = now;
        }
        // what is selected matters only while it waits to be replaced
        if (e === 'store:selection' && !this.#swaps && this.area !== null && this.area !== FITS) return;
        this.requestUpdate();
    }
    #swaps = false;
    #items: unknown = null;
    #turn = 0;
    /** a panel that is closed takes the question with it, and leaves behind where it was */
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        if (this.#swaps) forgetReplacing(this.editor);
        if (this.editor) stands.set(this.editor, {area: this.area, query: this.query, scroll: this.#scrolled});
    }
    /** the area that is open, or one of the selections across all of them; null: the table of contents */
    declare area: View | null;
    /** asked for from outside (the garden menu's trees): a group or an area, shown when it changes */
    declare start: string;
    declare query: string;
    /** on a phone, while a piece is put down: only a strip with what is in hand and what was taken last */
    declare folded: boolean;
    /** on a phone: the sheet takes the whole height, for a search or a long list */
    declare tall: boolean;
    /** the group whose heading is at the top */
    declare at: string;
    /** how far the list is scrolled: asked when the panel is gone already */
    #scrolled = 0;
    /** where to go once the list is there: a group, or a place in the list */
    #goal: string | number | null = null;

    constructor() {
        super();
        this.area = null;
        this.query = '';
        this.at = '';
        this.folded = false;
        this.tall = false;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        const was = this.editor && stands.get(this.editor);
        if (!was || this.start) return;
        // what fitted the selection then is asked anew from the first page
        this.area = was.area === FITS ? null : was.area;
        this.query = was.query;
        this.#goal = was.scroll;
    }
    protected override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        if (changed.has('start') && this.start) this.#open(this.start);
        // unfolded again, the list is where it was left
        if (changed.has('folded') && !this.folded && changed.get('folded') === true && this.#goal === null) this.#goal = this.#scrolled;
    }
    override firstUpdated(): void {
        // on a phone the keyboard would come up over the list one wants to see
        if (!matchMedia('(pointer: coarse)').matches) this.renderRoot.querySelector<HTMLInputElement>('input')?.focus({preventScroll: true});
    }
    protected override updated(changed: PropertyValues): void {
        super.updated(changed);
        const goal = this.#goal, body = this.#scroller();
        if (goal === null || !body) return;
        this.#goal = null;
        if (typeof goal === 'number') body.scrollTop = goal;
        else {
            const section = this.renderRoot.querySelector<HTMLElement>(`section[data-group="${goal}"]`);
            body.scrollTop = section ? section.offsetTop : 0;
        }
        this.#seen();
    }
    #scroller = (): HTMLElement | null => this.renderRoot.querySelector<HTMLElement>('.body');
    /** an area, a selection across them, or a group: its area, at that group */
    #open(id: string | null, group?: string): void {
        const named = id === null ? undefined : groupNamed(id);
        this.area = named ? named.area : id as View | null;
        this.query = '';
        this.at = named?.id ?? group ?? '';
        this.#goal = named?.id ?? group ?? 0;
    }
    /** which group's heading is at the top of the list: the index shows where one is */
    #seen = (): void => {
        const body = this.#scroller();
        if (!body) return;
        this.#scrolled = body.scrollTop;
        let at = '';
        for (const s of this.renderRoot.querySelectorAll<HTMLElement>('section[data-group]')) if (s.offsetTop <= body.scrollTop + 8) at = s.dataset['group']!;
        this.at = at || this.renderRoot.querySelector<HTMLElement>('section[data-group]')?.dataset['group'] || '';
    };
    #key = (e: KeyboardEvent): void => {
        const input = this.renderRoot.querySelector<HTMLInputElement>('input'), inField = e.composedPath()[0] === input;
        if (e.key === '/' && !inField) {
            input?.focus();
            e.preventDefault();
        } else if (e.key === 'Escape' && inField && this.query) {
            // out of the search first; the next one is the program's: it lays down what is in hand, then puts the catalogue away
            this.query = '';
            e.stopPropagation();
        } else if (e.key.startsWith('Arrow') && !inField) this.#walk(e);
    };
    /** the arrow keys go from tile to tile as they lie */
    #walk(e: KeyboardEvent): void {
        const tiles = [...this.renderRoot.querySelectorAll<HTMLElement>('.tile')], i = tiles.indexOf(e.composedPath()[0] as HTMLElement);
        if (i < 0) return;
        const me = tiles[i]!.getBoundingClientRect(), mid = me.left + me.width / 2;
        let to: HTMLElement | undefined;
        if (e.key === 'ArrowRight') to = tiles[i + 1];
        else if (e.key === 'ArrowLeft') to = tiles[i - 1];
        else {
            const down = e.key === 'ArrowDown', rest = down ? tiles.slice(i + 1) : tiles.slice(0, i).reverse();
            const row = rest.find(x => (down ? x.getBoundingClientRect().top > me.bottom - 1 : x.getBoundingClientRect().bottom < me.top + 1));
            const top = row?.getBoundingClientRect().top;
            to = rest.filter(x => Math.abs(x.getBoundingClientRect().top - top!) < 2).sort((a, b) => Math.abs(a.getBoundingClientRect().left + a.getBoundingClientRect().width / 2 - mid) - Math.abs(b.getBoundingClientRect().left + b.getBoundingClientRect().width / 2 - mid))[0];
        }
        if (!to) return;
        to.focus();
        e.preventDefault();
    }

    /** What the selection says of where one is. Nothing when it says nothing: the catalogue does not guess. */
    #where(): Where | null {
        const {doc, selection} = this.editor.store, ref = selection.length === 1 ? selection[0]! : null;
        if (!ref) return null;
        if (ref.kind === 'room' && doc.rooms[ref.id]) return {title: doc.rooms[ref.id]!.name, places: placesNamed(doc.rooms[ref.id]!.name)};
        if (ref.kind === 'zone' && doc.zones[ref.id]) {
            const z = doc.zones[ref.id]!, named = z.name ? placesNamed(z.name) : [];
            return {title: z.name?.trim() || t(`ui.kind.${z.kind}`), places: named.length ? named : ZONE_PLACES[z.kind] ?? []};
        }
        const i = ref.kind === 'item' ? doc.items[ref.id] : undefined, piece = i && itemType(i.type);
        if (!i || !piece) return null;
        const room = Object.values(doc.rooms).find(r => r.levelId === i.levelId && pointInPolygon(i, r.polygon));
        return {title: i.name ?? tx(calledAs(piece, i.params)), places: room ? placesNamed(room.name) : [], piece};
    }
    /** What goes to these places, the groups taking turns, so the first few are of several kinds. */
    #fitting(all: readonly ItemType[], places: readonly Place[]): ItemType[] {
        const fits = all.filter(x => placesOf(x).some(p => places.includes(p))), out: ItemType[] = [];
        // the groups made for such a place before those of which only a piece or two goes there: in a bath the washbasin before a shelf
        const groups = AREAS.flatMap(a => a.groups), made = (g: Group) => (g.places.some(p => places.includes(p)) ? 0 : 1);
        const rows = groups.toSorted((a, b) => made(a) - made(b)).map(g => fits.filter(x => groupOf(x) === g)).filter(r => r.length);
        for (let i = 0; out.length < fits.length; i++) for (const r of rows) if (r[i]) out.push(r[i]!);
        return out;
    }
    /** Above the table of contents: what fits where one is. A suggestion, never instead of the contents. */
    #suggested(all: readonly ItemType[]) {
        const where = this.#where();
        if (!where) return nothing;
        // one row of pictures, like what was taken last: the contents below stay in sight
        const few = (list: ItemType[]) => html`<div class="strip">${list.slice(0, 8).map(x => this.#mini(x))}</div>`, piece = where.piece;
        if (piece) {
            const home = groupOf(piece), similar = all.filter(x => groupOf(x) === home && keyOf(x) !== keyOf(piece));
            // over what stands with its back to a wall there is room for a picture, a shelf, a lamp
            const above = piece.mount === 'floor' && piece.snapBack ? all.filter(x => x.mount === 'wall' && ['wall-decor', 'lamps', 'shelves'].includes(groupOf(x).id)) : [];
            return html`<div class="fits" data-fits="piece">
                ${above.length ? html`<h4><span>${t('ui.catalog.above', {name: where.title})}</span></h4>${few(above)}` : nothing}
                ${similar.length ? html`<h4><span>${t('ui.catalog.similar', {name: where.title})}</span><button class="link" data-act="similar" @click=${() => this.#open(home.id)}>${t('ui.catalog.all', {n: similar.length + 1})}</button></h4>${few(similar)}` : nothing}
            </div>`;
        }
        const fits = this.#fitting(all, where.places);
        if (!fits.length) return nothing;
        return html`<div class="fits" data-fits=${where.places.join(' ')}>
            <h4><span>${t('ui.catalog.fits', {name: where.title})}</span><button class="link" data-act="fits" @click=${() => { this.#fits = where; this.#open(FITS); }}>${t('ui.catalog.all', {n: fits.length})}</button></h4>
            ${few(fits)}</div>`;
    }
    /** the place whose things are listed */
    #fits: Where | null = null;

    #active(): string | undefined {
        const tool = this.editor.tool as {id: string; options?: {type?: string; params?: Params}} | null;
        return tool?.id === 'item' && tool.options?.type ? pieceKey(tool.options.type, tool.options.params) : undefined;
    }
    /** what was opened for this goes with it */
    #leave(opened: boolean): void {
        if (opened) this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}));
    }
    #drag(e: DragEvent, x: ItemType): void {
        e.dataTransfer?.setData(DRAG_TYPE, x.id);
        e.dataTransfer?.setData('text/plain', tx(x.name));
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
        placeItem(this.editor, x.id, presetOf(x));
    }
    /** While something waits to be replaced a click on a tile does that, and nothing is placed. */
    #take(x: ItemType, size?: NonNullable<ItemType['sizes']>[number]): void {
        if (this.#swaps) this.#leave(replaceBy(this.editor, x.id, presetOf(x)));
        else placeItem(this.editor, x.id, size ? {size: size.size, ...(size.params ? {params: size.params} : {})} : presetOf(x));
    }
    /** `preset`: the ready-made size somebody searched for; the tile shows it and a click takes the piece in it */
    #tile(x: ItemType, active: string | undefined, preset?: number) {
        const cm = (v: number) => Math.round(v * 100), {size} = freshOf(x), sizes = sizesFor(x), swaps = this.#swaps, asked = preset === undefined ? undefined : sizes[preset];
        return html`<button class="tile" style=${swaps ? 'cursor: pointer' : ''} draggable=${swaps ? 'false' : 'true'} data-item=${x.id} data-kind=${x.kind ?? nothing} aria-pressed=${!swaps && active === keyOf(x)} title=${tx(x.name)}
            @click=${() => this.#take(x, asked)} @contextmenu=${(e: MouseEvent) => (swaps ? undefined : rowMenu(this.editor, () => menuOfPiece(this.editor, x), e))}
            @dragstart=${(e: DragEvent) => (swaps ? e.preventDefault() : this.#drag(e, x))}>
            ${sizes.length > 1 && !asked ? html`<span class="tag">${t(x.kinds ? 'ui.catalog.kinds' : 'ui.catalog.sizes', {n: sizes.length})}</span>` : nothing}
            ${x.id.startsWith('asset:') ? html`<span class="tag own">${t('ui.catalog.own')}</span>` : nothing}
            <sh-thumb .type=${x}></sh-thumb>
            <div class="name" lang=${language()}>${tx(x.name)}</div>
            ${asked ? html`<div class="size num asked" data-size=${preset!}>${tx(asked.label)}</div>` : html`<div class="size num">${cm(size.w)} × ${cm(size.d)} × ${cm(size.h)}</div>`}
        </button>
        ${!swaps && active === keyOf(x) && sizes.length ? html`<div class="sizes">${sizes.map(s => html`<button class="num"
            @click=${() => placeItem(this.editor, x.id, {size: s.size, ...(s.params ? {params: s.params} : {})})}>${tx(s.label)}</button>`)}</div>` : nothing}`;
    }
    #mini(x: ItemType) {
        return html`<button class="mini" draggable=${this.#swaps ? 'false' : 'true'} data-item=${x.id} title=${tx(x.name)} aria-label=${tx(x.name)} @click=${() => this.#take(x)}
            @dragstart=${(e: DragEvent) => (this.#swaps ? e.preventDefault() : this.#drag(e, x))}><sh-thumb .type=${x}></sh-thumb></button>`;
    }
    /** The things of a group in the order they are shown: those at home here as the group lists them, models from outside, then its guests. */
    #of(group: Group, all: readonly ItemType[]): ItemType[] {
        const here = all.filter(x => groupOf(x) === group), order = (x: ItemType) => { const i = group.ids.indexOf(x.id); return i < 0 ? group.ids.length : i; };
        return [...here.toSorted((a, b) => order(a) - order(b)), ...group.guests.flatMap(id => all.filter(x => x.id === id))];
    }
    #sections(groups: readonly Group[], lists: Map<Group, ItemType[]>, active: string | undefined, path = false, presets?: Map<ItemType, number>) {
        return groups.filter(x => lists.get(x)?.length).map(x => html`<section data-group=${x.id}>
            <h3>${path ? `${tx(areaOf(x).name)} › ` : ''}${tx(x.name)}<span class="num">${lists.get(x)!.length}</span></h3>
            <div class="grid">${lists.get(x)!.map(i => this.#tile(i, active, presets?.get(i)))}</div></section>`);
    }
    #contents(all: readonly ItemType[]) {
        const recent = getPrefs().recentItems.map(id => all.find(x => keyOf(x) === id)).filter(x => x !== undefined);
        const count = (a: Area) => all.filter(x => areaOf(groupOf(x)) === a).length, here = thingsIn(this.editor.store.doc).length;
        return html`
            ${this.#suggested(all)}
            ${recent.length || here ? html`<h4>${recent.length ? t('ui.catalog.recent') : html`<span></span>`}${here ? html`<button class="link" data-act="house" title=${t('ui.catalog.house.hint')} @click=${() => this.#open(HOUSE)}>
                ${t('ui.catalog.house')} (${here})</button>` : nothing}</h4>` : nothing}
            ${recent.length ? html`<div class="strip" data-recent>${recent.map(x => this.#mini(x))}</div>` : nothing}
            <nav aria-label=${t('ui.catalog.overview')}>
                ${AREAS.map(a => html`<div class="area">
                    <button class="t" data-area=${a.id} @click=${() => this.#open(a.id)}><sh-icon name=${a.icon}></sh-icon>${tx(a.name)}<span class="n num">${count(a)}<sh-icon name="chevron-right" size="16"></sh-icon></span></button>
                    <div class="g">${a.groups.filter(x => this.#of(x, all).length).map(x => html`<button data-group=${x.id} @click=${() => this.#open(x.id)}>${tx(x.name)}</button>`)}</div>
                </div>`)}
                <div class="area marks">
                    <div class="g" style="padding-top: var(--sh-space-1)">${MARKS.map(k => html`<button data-mark=${k} title=${t(`ui.catalog.${k}.hint`)} @click=${() => this.#open(k)}>${t(`ui.catalog.${k}`)}</button>`)}</div>
                </div>
            </nav>
            <button class="btn text more" id="models" @click=${() => this.editor.run('file.models')}><sh-icon name="plus" size="16"></sh-icon>${t('models.more')}</button>`;
    }

    /** The strip that is left of the sheet while a piece is put down: what is in hand, what was taken last, and the way back. */
    #strip(all: readonly ItemType[]) {
        const active = this.#active(), held = all.find(x => keyOf(x) === active);
        const recent = getPrefs().recentItems.map(id => all.find(x => keyOf(x) === id)).filter(x => x !== undefined && x !== held) as ItemType[];
        const unfold = () => this.dispatchEvent(new CustomEvent('sh-unfold', {bubbles: true, composed: true}));
        return html`<div class="peek">
            <div class="strip">${held ? html`<span class="mini held" title=${tx(held.name)}><sh-thumb .type=${held}></sh-thumb></span>` : nothing}${recent.map(x => this.#mini(x))}</div>
            <button class="btn outline" data-act="unfold" @click=${unfold}><sh-icon name="chevron-up" size="16"></sh-icon>${t('ui.catalog')}</button>
            <button class="btn" aria-label=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}><sh-icon name="close"></sh-icon></button>
        </div>
        ${held ? html`<div class="holding"><b>${tx(held.name)}</b> ${t('ui.catalog.tap')}</div>` : nothing}`;
    }

    override render() {
        const old = replacing(this.editor), all = spreadOut(offeredTypes(this.editor.store.doc));
        this.#swaps = old !== null;
        if (this.folded && !old) return this.#strip(all);
        const active = this.#active(), searching = this.query.trim() !== '';
        const mark = MARKS.find(k => k === this.area), area = AREAS.find(a => a.id === this.area), house = this.area === HOUSE && !searching;
        this.#items = this.editor.store.doc.items;
        const things = house ? thingsIn(this.editor.store.doc).filter(x => itemType(x.like.type)?.retired || all.some(i => i.id === x.like.type)) : [];
        const hits = searching ? findItems(all, {text: this.query}, language()) : [];
        const fits = this.area === FITS && !searching ? this.#fits : null;
        const shown = searching ? hits.map(h => h.type) : mark ? all.filter(x => x[mark]) : fits ? all.filter(x => placesOf(x).some(p => fits.places.includes(p))) : all;
        const groups = area ? area.groups : AREAS.flatMap(a => a.groups);
        // in an area a thing is shown with its guests; a search and a selection across the areas show it once, at home
        const lists = new Map(groups.map(x => [x, area && !searching ? this.#of(x, all) : shown.filter(i => groupOf(i) === x)]));
        const index = groups.filter(x => lists.get(x)?.length);
        return html`
            <header><h2>${t(old ? 'edit.replace' : 'ui.catalog')}</h2>
                ${PHONE?.matches ? html`<button class="btn" data-act="tall" aria-label=${t(this.tall ? 'ui.catalog.lower' : 'ui.catalog.higher')} title=${t(this.tall ? 'ui.catalog.lower' : 'ui.catalog.higher')} aria-pressed=${this.tall}
                    @click=${() => (this.tall = !this.tall)}><sh-icon name=${this.tall ? 'chevron-down' : 'chevron-up'}></sh-icon></button>` : nothing}
                <button class="btn" aria-label=${t('ui.close')} title=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}>
                    <sh-icon name="close"></sh-icon></button></header>
            ${old ? html`<div class="swap" data-replacing=${old.length}><b>${old.length > 1 ? t('edit.replace.many', {n: old.length}) : t('edit.replace.one', {name: titleOf(this.editor.store.doc, {kind: 'item', id: old[0]!}).name})}</b>
                ${t('edit.replace.hint')}<br><button class="btn outline" data-act="cancel-replace" @click=${() => this.#leave(stopReplacing(this.editor))}>${t('edit.replace.cancel')}</button></div>` : nothing}
            <div class="top" @keydown=${this.#key}>
                <input type="search" placeholder=${t('ui.catalog.search')} aria-label=${t('ui.search')} .value=${this.query} @input=${(e: InputEvent) => { this.query = (e.target as HTMLInputElement).value; this.#goal = 0; }}
                    @focus=${() => { if (PHONE?.matches) this.tall = true; }}>
                ${(area || mark || house || fits) && !searching ? html`
                    <div class="crumb"><button class="back" data-act="overview" @click=${() => this.#open(null)}><sh-icon name="back" size="16"></sh-icon>${t('ui.catalog.overview')}</button>
                        <span>/</span><b>${area ? tx(area.name) : house ? t('ui.catalog.house') : fits ? t('ui.catalog.fits', {name: fits.title}) : t(`ui.catalog.${mark!}`)}</b></div>
                    ${index.length > 1 && !house ? html`<div class="index">${index.map(x => html`<button class="chip" data-jump=${x.id} aria-current=${this.at === x.id}
                        @click=${() => { this.#goal = x.id; this.at = x.id; this.requestUpdate(); }}>${mark || fits ? tx(x.name) : html`${tx(x.name)} <i class="num">${lists.get(x)!.length}</i>`}</button>`)}</div>` : nothing}` : nothing}
            </div>
            <div class="body scroll" @scroll=${this.#seen} @keydown=${this.#key}>
                ${all.length === 0 ? html`<div class="empty">${t('ui.catalog.none')}</div>` : (searching || mark) && shown.length === 0 ? html`<div class="empty">${t('ui.catalog.empty')}</div>` : nothing}
                ${house && !things.length ? html`<div class="empty">${t('ui.catalog.house.none')}</div>` : nothing}
                ${searching ? this.#found(hits, active) : house ? this.#standing(things) : area || mark || fits ? this.#sections(groups, lists, active, !area) : this.#contents(all)}
            </div>`;
    }
    /** What stands in the house, under the groups it belongs to: a click takes one more of it as it is. */
    #standing(things: readonly {like: Item; count: number}[]) {
        const cm = (v: number) => Math.round(v * 100), order: Group[] = [], of = (x: {like: Item}) => groupOf(itemType(x.like.type)!);
        for (const g of AREAS.flatMap(a => a.groups)) if (things.some(x => of(x) === g)) order.push(g);
        return order.map(g => html`<section data-group=${g.id}><h3>${tx(areaOf(g).name)} › ${tx(g.name)}<span class="num">${things.filter(x => of(x) === g).length}</span></h3>
            <div class="grid">${things.filter(x => of(x) === g).map(({like, count}) => {
                const type = itemType(like.type)!, name = like.name ?? tx(calledAs(type, like.params));
                return html`<button class="tile" style="cursor: pointer" data-item=${type.id} data-like=${like.id} title=${name} @click=${() => (this.#swaps ? this.#take(type) : placeLike(this.editor, like))}>
                    ${count > 1 ? html`<span class="tag num">${count}×</span>` : nothing}
                    <sh-thumb .type=${kindsOf(type).find(k => k.kind === like.params?.species) ?? type}></sh-thumb><div class="name" lang=${language()}>${name}</div><div class="size num">${cm(like.w)} × ${cm(like.d)} × ${cm(like.h)}</div></button>`;
            })}</div></section>`);
    }
    /** What a search found: the best first, and with them the others of their group, under its name. */
    #found(hits: readonly Hit[], active: string | undefined) {
        const order: Group[] = [], found = hits.map(h => h.type);
        for (const x of found) if (!order.includes(groupOf(x))) order.push(groupOf(x));
        const presets = new Map(hits.flatMap(h => (h.size === undefined ? [] : [[h.type, h.size] as const])));
        return this.#sections(order, new Map(order.map(x => [x, found.filter(i => groupOf(i) === x)])), active, true, presets);
    }
}
customElements.define('sh-catalog-panel', CatalogPanel);
declare global { interface HTMLElementTagNameMap { 'sh-catalog-panel': CatalogPanel } }

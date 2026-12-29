// The front of a piece made of columns and rows (catalog/grid.ts), as one sees it: click cells, or drag across several, and say what is in them.
import {css, html, nothing, svg} from 'lit';
import type {PropertyValues} from 'lit';
import {itemType, resolveParams, slotsOf} from '../catalog/index.ts';
import {MOST, NONE, addLine, dropLines, gridOf, setCells, type Cell, type Grid} from '../catalog/grid.ts';
import {language, t, tx} from '../i18n/index.ts';
import {finishLook} from '../materials/index.ts';
import {regridItem} from '../model/commands/index.ts';
import type {Id} from '../model/types.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';
import './number-field.ts';

/** what a cell holds, drawn into 100 × 60 */
const FACE: Record<string, string> = {
    flap: 'M38 12H62', lift: 'M38 48H62', drawer: 'M38 12H62', 'drawers-2': 'M0 30H100M42 9H58M42 39H58', 'drawers-3': 'M0 20H100M0 40H100M44 7H56M44 27H56M44 47H56',
    files: 'M38 10H62M40 24H60V36H40Z', 'door-left': 'M88 20V40M0 0L76 30L0 60', 'door-right': 'M12 20V40M100 0L24 30L100 60', glass: 'M20 44L44 16M40 48L70 12', shelf: 'M0 30H100', 'glass-shelf': 'M0 28H100M0 32H100',
    slanted: 'M0 22H100M0 52H100', 'pull-out': 'M0 40H100M0 46H100', back: '', open: 'M0 0L100 60M100 0L0 60', boards: 'M0 1H100M0 59H100', frame: '', closed: '',
};
const SEE_THROUGH = new Set(['open', 'boards', 'frame', NONE]);
const cm = (mm: number): string => (mm / 10).toLocaleString(language(), {maximumFractionDigits: 2});
const key = (r: number, c: number): string => `${r}:${c}`;
const inkOn = (color: string): string => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    return r! * 0.3 + g! * 0.59 + b! * 0.11 > 125 ? 'rgba(0, 0, 0, 0.62)' : 'rgba(255, 255, 255, 0.8)';
};

export class GridEditor extends ShElement {
    static override properties = {item: {}, picked: {state: true}, several: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; gap: var(--sh-space-2); }
        .front { display: grid; gap: 2px; overflow-x: auto; scrollbar-width: thin; padding: 3px; align-self: center; max-width: 100%; }
        .line { font-size: var(--sh-font-xs); color: var(--sh-text-muted); border-radius: var(--sh-radius-xs); min-height: 20px; font-variant-numeric: tabular-nums; }
        .line:hover { background: var(--sh-hover); color: var(--sh-text); }
        .cell { position: relative; min-width: 0; min-height: 0; border: 1px solid var(--sh-text-muted); border-radius: 2px; user-select: none; overflow: hidden; }
        .cell.none { border-style: dashed; opacity: 0.6; }
        .cell svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
        .cell path { fill: none; stroke: currentColor; stroke-width: 1.3; vector-effect: non-scaling-stroke; }
        .cell:hover { border-color: var(--sh-primary); }
        .cell[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--sh-surface) inset, 0 0 0 2px var(--sh-primary); border-color: var(--sh-primary); opacity: 1; z-index: 1; }
        .hint { font-size: var(--sh-font-xs); color: var(--sh-text-muted); }
        .bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sh-space-1); }
        .bar .hint { flex: 1 1 100px; }
        .do { display: grid; grid-template-columns: 1fr 1fr; gap: var(--sh-space-1); }
        .do .btn { padding: 0 var(--sh-space-1); font-size: var(--sh-font-sm); }
        label { display: flex; align-items: center; gap: var(--sh-space-2); }
        label span, .what { color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
        select { flex: 1; min-width: 0; height: var(--sh-control-md); font: inherit; color: inherit; background: var(--sh-surface-sub); border: 1px solid transparent; border-radius: var(--sh-radius-md); padding: 0 var(--sh-space-1); }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chips button { height: 24px; min-width: 34px; padding: 0 var(--sh-space-2); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-full); font-size: var(--sh-font-xs); font-variant-numeric: tabular-nums; }
        .chips button:hover { background: var(--sh-hover); }
        .chips button[aria-pressed='true'] { background: var(--sh-primary-soft); color: var(--sh-primary-text); border-color: var(--sh-primary); }
        .swatches { display: flex; flex-wrap: wrap; gap: 6px; }
        .swatch { width: 24px; height: 24px; border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border-strong); position: relative; display: inline-flex; align-items: center; justify-content: center; }
        .swatch[aria-pressed='true'], .swatch.on { box-shadow: 0 0 0 2px var(--sh-surface), 0 0 0 4px var(--sh-primary); }
        .swatch.piece { border-style: dashed; }
        .swatch input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
        .block { display: flex; flex-direction: column; gap: var(--sh-space-1); }
        @media (pointer: coarse) {
            .line { min-height: 40px; min-width: 40px; }
            select, .chips button, .do .btn { height: var(--sh-touch); min-width: var(--sh-touch); }
            .swatch { width: 40px; height: 40px; }
        }
    `];
    declare item: Id;
    /** 'row:column' */
    declare picked: ReadonlySet<string>;
    /** a tap adds to what is picked instead of taking its place */
    declare several: boolean;
    protected override watch = ['store:doc', 'lang'] as const;
    #from: [number, number] | null = null;
    #dragged = false;

    constructor() {
        super();
        this.item = '';
        this.picked = new Set();
        this.several = false;
    }
    protected override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        if (changed.has('item')) this.picked = new Set();
    }

    #state() {
        const x = this.editor.store.doc.items[this.item], type = x && itemType(x.type);
        if (!type?.grid) return null;
        const params = resolveParams(type, x!.params);
        return {x: x!, type, params, grid: gridOf(type, params), rules: type.grid.rules(params)};
    }
    #cells(g: Grid): [number, number][] {
        return [...this.picked].map(k => k.split(':').map(Number) as [number, number]).filter(([r, c]) => r < g.rows.length && c < g.cols.length);
    }
    #put(label: string, next: Grid | null): void {
        if (!next) return this.editor.notify(t('ui.grid.last'));
        this.editor.store.update(label, d => regridItem(d.items[this.item]!, next));
    }
    #fill(change: (c: Cell) => Cell, label: string): void {
        const s = this.#state();
        if (!s) return;
        const next = setCells(s.grid, this.#cells(s.grid), change);
        // empty lines at the rim have gone: what was picked is somewhere else now
        if (next && (next.rows.length < s.grid.rows.length || next.cols.length < s.grid.cols.length)) this.picked = new Set();
        this.#put(label, next);
    }
    #pick(e: MouseEvent, r: number, c: number): void {
        if (this.#dragged) return void (this.#dragged = false);
        const k = key(r, c), more = this.several || e.shiftKey || e.ctrlKey || e.metaKey;
        const next = new Set(more ? this.picked : []);
        if (!next.delete(k)) next.add(k);
        this.picked = next;
    }
    /** a mouse drags a frame over them; a finger scrolls */
    #down(e: PointerEvent, r: number, c: number): void {
        this.#dragged = false;
        this.#from = e.pointerType === 'mouse' && e.button === 0 ? [r, c] : null;
        if (this.#from) window.addEventListener('pointerup', () => { this.#from = null; }, {once: true});
    }
    #over(r: number, c: number): void {
        const a = this.#from;
        if (!a) return;
        this.#dragged = r !== a[0] || c !== a[1] || this.#dragged;
        if (!this.#dragged) return;
        const next = new Set<string>();
        for (let i = Math.min(a[0], r); i <= Math.max(a[0], r); i++) for (let k = Math.min(a[1], c); k <= Math.max(a[1], c); k++) next.add(key(i, k));
        this.picked = next;
    }

    override render() {
        const s = this.#state();
        if (!s) return nothing;
        const {x, type, params, grid: g, rules} = s, picked = this.#cells(g), panel = finishLook(x.finishes?.['panel'] ?? slotsOf(type, params).find(q => q.id === 'panel')!.finish).color;
        const R = g.rows.length, C = g.cols.length, k = Math.min(230 / g.cols.reduce((a, b) => a + b, 0), 260 / g.rows.reduce((a, b) => a + b, 0));
        const names = new Map(type.grid!.contents.map(c => [c.id, tx(c.name)])), nameOf = (c: Cell): string => names.get(c.is) ?? t('ui.grid.none');
        // a mirrored piece shows its last column on the left
        const at = (c: number): number => 2 + (x.mirrored ? C - 1 - c : c);
        const least = matchMedia('(pointer: coarse)').matches ? 40 : 26;
        const front = html`<div class="front" role="group" aria-label=${t('ui.grid')} style=${`grid-template-columns: auto ${(x.mirrored ? g.cols.toReversed() : g.cols).map(v => `${Math.max(least, Math.round(v * k))}px`).join(' ')};`
            + `grid-template-rows: auto ${g.rows.map(v => `${Math.max(least, Math.round(v * k))}px`).join(' ')}`}>
            ${g.cols.map((v, c) => html`<button class="line" data-col=${c} style="grid-row: 1; grid-column: ${at(c)}" title=${t('ui.grid.col.pick', {n: c + 1})} aria-label=${t('ui.grid.col.pick', {n: c + 1})}
                @click=${() => (this.picked = new Set(g.rows.map((_, r) => key(r, c))))}>${cm(v)}</button>`)}
            ${g.rows.map((v, r) => html`<button class="line" data-row=${r} style="grid-row: ${r + 2}; grid-column: 1" title=${t('ui.grid.row.pick', {n: r + 1})} aria-label=${t('ui.grid.row.pick', {n: r + 1})}
                @click=${() => (this.picked = new Set(g.cols.map((_, c) => key(r, c))))}>${cm(v)}</button>`)}
            ${g.cells.flatMap((row, r) => row.map((cell, c) => {
                const color = cell.color ?? panel, open = SEE_THROUGH.has(cell.is), name = t('ui.grid.cell', {row: r + 1, col: c + 1, what: nameOf(cell)});
                return html`<button class="cell ${cell.is === NONE ? 'none' : ''}" data-cell=${key(r, c)} title=${name} aria-label=${name} aria-pressed=${this.picked.has(key(r, c))}
                    style=${`grid-row: ${r + 2}; grid-column: ${at(c)};${open ? '' : ` background: ${color}; color: ${inkOn(color)}`}`}
                    @pointerdown=${(e: PointerEvent) => this.#down(e, r, c)} @pointerenter=${() => this.#over(r, c)} @click=${(e: MouseEvent) => this.#pick(e, r, c)}>
                    ${FACE[cell.is] ? svg`<svg viewBox="0 0 100 60" preserveAspectRatio="none"><path d=${FACE[cell.is]!}/></svg>` : nothing}</button>`;
            }))}
        </div>`;
        const bar = html`<div class="bar"><span class="hint">${t(least > 30 ? 'ui.grid.hint.touch' : 'ui.grid.hint')}</span>
            <button class="btn sm text" data-do="several" aria-pressed=${this.several} @click=${() => (this.several = !this.several)}>${t('ui.grid.several')}</button>
            <button class="btn sm text" data-do="all" @click=${() => (this.picked = new Set(g.cells.flatMap((row, r) => row.map((_, c) => key(r, c)))))}>${t('ui.grid.all')}</button></div>`;
        const depth = rules.free ? nothing : this.#chips(t('ui.grid.depth'), 'depth', rules.d, [Math.round((x.d * 1000 - rules.add) * 10) / 10], v => {
            this.editor.store.update(t('ui.grid.depth'), d => regridItem(d.items[this.item]!, g, v + rules.add));
        });
        if (!picked.length) return html`${front}${bar}${depth}`;

        const list = picked.map(([r, c]) => g.cells[r]![c]!), same = <T>(all: readonly T[]): T | undefined => (all.every(v => v === all[0]) ? all[0] : undefined), is = same(list.map(c => c.is)), color = same(list.map(c => c.color ?? ''));
        const cols = [...new Set(picked.map(p => p[1]))].sort((a, b) => a - b), rows = [...new Set(picked.map(p => p[0]))].sort((a, b) => a - b);
        const set = (line: 'cols' | 'rows', which: readonly number[], v: number): void =>
            this.#put(t(line === 'cols' ? 'ui.grid.col' : 'ui.grid.row'), {...g, [line]: g[line].map((q, i) => (which.includes(i) ? v : q))});
        const line = (what: 'cols' | 'rows', which: readonly number[]) => {
            const label = t(what === 'cols' ? 'ui.grid.col' : 'ui.grid.row'), now = which.map(i => g[what][i]!), id = what === 'cols' ? 'col-width' : 'row-height';
            return html`<div class="block">${rules.free ? html`<sh-number wide data-field=${id} label=${label} unit="m" .value=${same(now) === undefined ? undefined : now[0]! / 1000} .min=${MOST.least / 1000} .max=${MOST.largest / 1000}
                placeholder=${t('ui.insp.mixed')} @sh-commit=${(e: CustomEvent<number>) => set(what, which, Math.round(e.detail * 1e4) / 10)}></sh-number>` : nothing}
                ${this.#chips(rules.free ? '' : label, id, what === 'cols' ? rules.w : rules.h, now, v => set(what, which, v))}</div>`;
        };
        const drop = (what: 'cols' | 'rows', which: readonly number[]): void => {
            const next = dropLines(g, what, which);
            this.picked = new Set();
            this.#put(t(what === 'cols' ? 'ui.grid.col.drop' : 'ui.grid.row.drop'), next === g ? null : next);
        };
        // to the right as one sees it, and on top
        const addCol = (): void => this.#put(t('ui.grid.col.add'), addLine(g, 'cols', x.mirrored ? cols[0]! : cols.at(-1)!, !x.mirrored));
        const addRow = (): void => this.#put(t('ui.grid.row.add'), addLine(g, 'rows', rows[0]!, false));
        const paint = (c: string): void => this.#fill(q => (q.is === NONE ? q : {is: q.is, ...(c ? {color: c} : {})}), t('ui.grid.color'));
        const own = Boolean(color) && !rules.colors.some(q => q.color === color);
        return html`${front}${bar}
            <label><span>${t('ui.grid.content')}</span><select data-field="cell" aria-label=${t('ui.grid.content')} @change=${(e: Event) => {
                const v = (e.target as HTMLSelectElement).value;
                this.#fill(q => ({is: v, ...(q.color && v !== NONE ? {color: q.color} : {})}), t('ui.grid.content'));
            }}>${is === undefined ? html`<option value="" disabled .selected=${true}>${t('ui.insp.mixed')}</option>` : nothing}
                ${type.grid!.contents.map(c => html`<option value=${c.id} .selected=${c.id === is}>${tx(c.name)}</option>`)}<option value=${NONE} .selected=${is === NONE}>${t('ui.grid.none')}</option></select></label>
            <div class="block" data-field="cell-color"><span class="what">${t('ui.grid.color')}</span><div class="swatches">
                <button class="swatch piece" title=${t('ui.grid.color.piece')} aria-label=${t('ui.grid.color.piece')} aria-pressed=${color === ''} style="background: ${panel}" @click=${() => paint('')}></button>
                ${rules.colors.map(c => html`<button class="swatch" data-color=${c.color} title=${tx(c.name)} aria-label=${tx(c.name)} aria-pressed=${color === c.color} style="background: ${c.color}" @click=${() => paint(c.color)}></button>`)}
                <span class="swatch ${own ? 'on' : ''}" title=${t('ui.materials.custom')} style=${own ? `background: ${color!}` : nothing}>${own ? nothing : html`<sh-icon name="plus" size="16"></sh-icon>`}
                    <input type="color" aria-label=${t('ui.materials.custom')} .value=${color || panel} @change=${(e: Event) => paint((e.target as HTMLInputElement).value)}></span></div></div>
            ${line('cols', cols)}${line('rows', rows)}
            <div class="do">
                <button class="btn outline" data-do="col-add" ?disabled=${C >= MOST.cols} @click=${addCol}>${t('ui.grid.col.add')}</button>
                <button class="btn outline" data-do="col-drop" ?disabled=${cols.length >= C} @click=${() => drop('cols', cols)}>${t('ui.grid.col.drop')}</button>
                <button class="btn outline" data-do="row-add" ?disabled=${R >= MOST.rows} @click=${addRow}>${t('ui.grid.row.add')}</button>
                <button class="btn outline" data-do="row-drop" ?disabled=${rows.length >= R} @click=${() => drop('rows', rows)}>${t('ui.grid.row.drop')}</button>
            </div>${depth}`;
    }
    #chips(label: string, id: string, sizes: readonly number[], now: readonly number[], take: (v: number) => void) {
        return html`<div class="block" data-chips=${id}>${label ? html`<span class="what">${label}</span>` : nothing}<div class="chips">
            ${sizes.map(v => html`<button aria-pressed=${now.every(q => Math.abs(q - v) < 0.05)} data-size=${v} @click=${() => take(v)}>${cm(v)}</button>`)}</div></div>`;
    }
}
customElements.define('sh-grid-editor', GridEditor);
declare global { interface HTMLElementTagNameMap { 'sh-grid-editor': GridEditor } }

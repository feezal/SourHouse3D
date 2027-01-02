// The side panel "Mengen": what has to be ordered for the garden, as the document says it at this moment. Nothing in it is typed but the assumptions.
import {css, html, nothing, type TemplateResult} from 'lit';
import {finishLook} from '../materials/index.ts';
import {ASSUME, type AssumeKey} from '../geom/layers.ts';
import {DOUBT, SOILS, soilOf, TOPSOIL_LOOSE, type EarthResult, type MeasureHere} from '../geom/earthwork.ts';
import {quantities, STATE_NAMES, type Quantities, type Quantity} from '../geom/quantities.ts';
import {language, t, tx} from '../i18n/index.ts';
import {fmtQuantity, sectionsOf} from '../io/quantities.ts';
import {groundHeight} from '../geom/terrain.ts';
import {addSpot} from '../model/commands/index.ts';
import type {EntityRef, HomeDoc, Id} from '../model/types.ts';
import {inspectorShown, PHONE, ShElement, controls} from './base.ts';
import {lookAtGarden} from './garden-states.ts';
import {whereIs} from './places.ts';
import './icons.ts';
import './number-field.ts';

const KINDS = [['zone', 'zones'], ['barrier', 'barriers'], ['stair', 'stairs'], ['item', 'items'], ['line', 'lines']] as const;
const refsOf = (doc: HomeDoc, ids: readonly Id[]): EntityRef[] => ids.flatMap(id => KINDS.flatMap(([kind, of]) => (doc[of][id] ? [{kind, id}] : [])));

/** What the volumes of earth rest on, in a sentence. */
const soilNote = (doc: HomeDoc): string => {
    const f = (v: number): string => v.toLocaleString(language(), {maximumFractionDigits: 2});
    return t('quantities.loose', {soil: f(SOILS[soilOf(doc).kind].loose), top: f(TOPSOIL_LOOSE), a: f(DOUBT.measured * 100), b: f(DOUBT.scan * 100), c: f(DOUBT.estimated * 100)});
};

export class QuantitiesPanel extends ShElement {
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; width: var(--sh-panel); min-height: 0; background: var(--sh-surface); border-right: 1px solid var(--sh-border); }
        header { display: flex; align-items: center; justify-content: space-between; padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-1) var(--sh-space-3); }
        h2 { margin: 0; font: 600 var(--sh-font-lg) / 1 var(--sh-font); }
        h3 { margin: 0; padding: var(--sh-space-3) var(--sh-space-3) var(--sh-space-1); font: 600 var(--sh-font-sm) / 1.3 var(--sh-font); color: var(--sh-text-muted); }
        .scroll { flex: 1; min-height: 0; padding-bottom: var(--sh-space-3); }
        .line { display: grid; grid-template-columns: 1fr auto; gap: 0 var(--sh-space-2); width: 100%; padding: var(--sh-space-1) var(--sh-space-3); text-align: left; align-items: baseline; }
        button.line:hover, button.line:focus-visible { background: var(--sh-hover); }
        button.line[aria-pressed='true'] { background: var(--sh-primary-soft); }
        .line b { font-weight: 500; text-align: right; white-space: nowrap; }
        .line small { color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.35; }
        .line small.num { text-align: right; white-space: nowrap; }
        .line i { display: inline-block; width: 10px; height: 10px; margin-right: 6px; border-radius: 3px; border: 1px solid var(--sh-border-strong); vertical-align: -1px; }
        .line em { font: 500 var(--sh-font-xs) / 1.5 var(--sh-font); padding: 0 5px; margin-right: 6px; border-radius: var(--sh-radius-sm); background: var(--sh-hover); color: var(--sh-text-muted); }
        .line em.new, .line em.changed { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
        .soil { display: grid; gap: var(--sh-space-2); padding-bottom: var(--sh-space-2); }
        .soil select { font: inherit; height: var(--sh-control-md); width: 100%; border: 1px solid var(--sh-border-strong); border-radius: var(--sh-radius-md); background: var(--sh-surface); color: inherit; }
        .sum { border-top: 1px solid var(--sh-border); margin-top: 2px; font-weight: 600; }
        .sum b { font-weight: 600; }
        details { margin: var(--sh-space-3) 0 0; border-top: 1px solid var(--sh-border); padding: var(--sh-space-2) var(--sh-space-3) 0; }
        summary { cursor: pointer; font-weight: 500; padding: var(--sh-space-1) 0; }
        .assume { display: grid; gap: var(--sh-space-2); padding: var(--sh-space-2) 0; }
        .assume label { display: block; font-size: var(--sh-font-xs); color: var(--sh-text-muted); margin-bottom: 2px; }
        .empty, .note { margin: 0; padding: var(--sh-space-2) var(--sh-space-3); color: var(--sh-text-muted); }
        .note { font-size: var(--sh-font-xs); }
        footer { display: flex; gap: var(--sh-space-2); padding: var(--sh-space-2) var(--sh-space-3); border-top: 1px solid var(--sh-border); }
        footer .btn { flex: 1; }
        @media (max-width: 720px) and (pointer: coarse) { .line { padding-block: var(--sh-space-2); } }
    `];
    protected override watch = ['lang', 'store:doc', 'store:selection', 'earth'] as const;
    #known: {doc: HomeDoc; earth: EarthResult | null; list: Quantities} | null = null;
    #open = false;

    /** While something is pulled at, the numbers wait for the hand to let go: a large garden takes longer to count than a frame has. */
    #list(): Quantities {
        const {store, earth} = this.editor, known = this.#known;
        if (!known || ((known.doc !== store.doc || known.earth !== earth) && !store.busy)) this.#known = {doc: store.doc, earth, list: quantities(store.doc, {earth})};
        return this.#known!.list;
    }
    #show(r: Quantity): void {
        const {store} = this.editor;
        store.select(refsOf(store.doc, r.ids));
        this.editor.lookAt({to: 'selection'});
    }
    #assume(key: AssumeKey, v: number): void {
        this.editor.store.update(t('quantities.assumed'), d => {
            const own: Record<string, number> = {...d.site.assume};
            if (Math.abs(v - ASSUME[key].value) < 1e-9) delete own[key]; else own[key] = v;
            if (Object.keys(own).length) d.site.assume = own; else delete d.site.assume;
        });
    }
    #soil(): TemplateResult {
        const s = soilOf(this.editor.store.doc), set = (to: Partial<typeof s>): void => this.editor.store.update(t('quantities.soil'), d => { d.site.soil = {...soilOf(d), ...to}; });
        return html`<div class="soil"><div><label>${t('quantities.soil')}</label><select data-field="soil" aria-label=${t('quantities.soil')} @change=${(e: Event) => set({kind: (e.target as HTMLSelectElement).value as typeof s.kind})}>
                ${(['sand', 'loam', 'rock'] as const).map(k => html`<option value=${k} ?selected=${k === s.kind}>${tx(SOILS[k].name)}</option>`)}</select></div>
            <div><label>${t('quantities.topsoil')}</label><sh-number wide data-field="topsoil" label="" unit="m" aria-label=${t('quantities.topsoil')} .value=${s.topsoil} .min=${0} .max=${1} .step=${0.05} @sh-commit=${(e: CustomEvent<number>) => set({topsoil: e.detail})}></sh-number></div>
            <small class="muted">${soilNote(this.editor.store.doc)}</small>
            ${['asis.again', 'asis.drop'].filter(id => this.editor.actions.get(id)?.enabled?.()).map(id => html`<button class="btn outline" data-act=${id} @click=${() => this.editor.run(id)}>${t(id)}</button>`)}</div>`;
    }
    /** The heights that would make the earthwork most certain: a press leads there, and the height is typed. */
    #measure(at: MeasureHere): void {
        const {editor} = this, ref = at.id;
        lookAtGarden(editor, 'today');
        editor.set({correct: true});
        // the number is typed there
        if (!inspectorShown(editor) && !PHONE?.matches) editor.run('view.inspector');
        const {doc} = editor.store, kind = ref && doc.spots[ref] ? 'spot' : ref && doc.landlines[ref] ? 'landline' : null;
        if (kind) {
            editor.setTool('select');
            editor.store.select([{kind, id: ref!}]);
            return editor.lookAt({to: 'selection'});
        }
        // nobody gave a height here: one as the ground is drawn now, which changes nothing until another is typed
        let id = '';
        editor.setTool('select');
        editor.store.update(t('quantities.measure'), d => { id = addSpot(d, at, groundHeight(doc, at)); });
        editor.store.select([{kind: 'spot', id}]);
        editor.lookAt({to: 'selection'});
    }
    #here(): TemplateResult | typeof nothing {
        const places = this.editor.earth?.measure ?? [];
        if (!places.length) return nothing;
        const {doc} = this.editor.store, f = (v: number): string => v.toLocaleString(language(), {maximumFractionDigits: 0});
        return html`<section data-section="measure"><h3>${t('quantities.measure')}</h3><p class="note">${t('quantities.measure.why')}</p>
            ${places.map((p, i) => html`<button class="line" data-measure=${i} @click=${() => this.#measure(p)}><span>${i + 1}. ${whereIs(doc, p)}</span><b class="num">${t('quantities.measure.area', {area: f(p.area)})}</b></button>`)}</section>`;
    }
    #row(r: Quantity, chosen: ReadonlySet<Id>): TemplateResult {
        const more = [r.size && tx(r.size), r.was !== undefined && t('quantities.was', {amount: fmtQuantity(r.was, r.unit)}), r.note && tx(r.note)].filter(Boolean).join(' · ');
        return html`<button class="line" data-row=${r.key} data-group=${r.group} aria-pressed=${r.ids.length > 0 && r.ids.length === chosen.size && r.ids.every(id => chosen.has(id))} @click=${() => this.#show(r)}>
            <span>${r.state && r.group !== 'demolition' ? html`<em class=${r.state}>${tx(STATE_NAMES[r.state])}</em>` : nothing}${r.finish ? html`<i style="background: ${finishLook(r.finish).color}"></i>` : nothing}${tx(r.what)}</span><b class="num">${fmtQuantity(r.amount, r.unit)}</b>
            <small>${more}</small><small class="num">${r.also ? fmtQuantity(r.also.amount, r.also.unit) : r.order === undefined ? nothing : t('quantities.with', {amount: fmtQuantity(r.order, r.unit)})}</small></button>`;
    }

    override render() {
        const list = this.#list(), sections = sectionsOf(list), chosen = new Set(this.editor.store.selection.map(r => r.id));
        return html`
            <header><h2>${t('quantities.title')}</h2>
                <button class="btn" aria-label=${t('ui.close')} title=${t('ui.close')} @click=${() => this.dispatchEvent(new CustomEvent('sh-panel', {detail: null, bubbles: true, composed: true}))}>
                    <sh-icon name="close"></sh-icon></button></header>
            <div class="scroll">
                ${sections.length ? nothing : html`<p class="empty">${t('quantities.empty')}</p>`}
                ${sections.map(s => html`<section data-section=${s.id}><h3>${s.name}</h3>${s.rows.map(r => this.#row(r, chosen))}
                    ${s.sums.map(x => html`<div class="line sum" data-sum=${x.unit}><span>${t('quantities.sum')}</span><b class="num">${fmtQuantity(x.amount, x.unit)}</b>${x.order === undefined ? nothing : html`<small></small><small class="num">${t('quantities.with', {amount: fmtQuantity(x.order, x.unit)})}</small>`}</div>`)}</section>${s.id === 'earth' ? this.#here() : nothing}`)}
                ${!this.editor.store.doc.asIs ? sections.length ? html`<p class="note">${t('quantities.noearth')}</p><p class="note"><button class="btn outline" data-act="asis.record" @click=${() => this.editor.run('asis.record')}>${t('asis.record')}</button></p>` : nothing : nothing}
                ${list.assumed.length || this.editor.store.doc.asIs ? html`<details ?open=${this.#open} @toggle=${(e: Event) => (this.#open = (e.target as HTMLDetailsElement).open)}><summary>${t('quantities.assumed')}</summary><div class="assume">${this.editor.store.doc.asIs ? this.#soil() : nothing}
                    ${list.assumed.map(a => html`<div><label>${tx(a.name)}</label><sh-number wide data-field="assume-${a.key}" label="" unit=${a.unit} aria-label=${tx(a.name)} .value=${a.value} .min=${0} .max=${a.most} .step=${a.step} .decimals=${a.step < 0.01 ? 3 : 2}
                        @sh-commit=${(e: CustomEvent<number>) => this.#assume(a.key, e.detail)}></sh-number></div>`)}</div></details>` : nothing}
                ${sections.length ? html`<p class="note">${t('quantities.foot')}</p>` : nothing}
            </div>
            ${sections.length ? html`<footer>${(['file.export.quantities', 'file.print.quantities'] as const).map(id => html`<button class="btn outline" data-act=${id} @click=${() => this.editor.run(id)}>${t(`${id}.short`)}</button>`)}</footer>` : nothing}`;
    }
}
customElements.define('sh-quantities-panel', QuantitiesPanel);
declare global { interface HTMLElementTagNameMap { 'sh-quantities-panel': QuantitiesPanel } }

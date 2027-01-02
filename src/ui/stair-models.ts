// Imported stairs that are still furniture: the quiet line that says so when a house is opened, the dialog that shows what each would become,
// and the converting itself, which always says what is different afterwards.
import {css, html, nothing} from 'lit';
import type {Editor} from '../app/editor.ts';
import {catalogVersion, itemType} from '../catalog/index.ts';
import {stairLayoutOf, stairPreset} from '../geom/stairs.ts';
import {fmtLength, t, tx} from '../i18n/index.ts';
import {besideStair, isModelStair, modelStair, modelStairs, stairBehind, stairsFromModels, usualLook, stairLooks, type Converted, type ModelStair, type StairChoice, type Told, type Why} from '../model/commands/index.ts';
import type {EntityRef, HomeDoc, Id, Stair} from '../model/types.ts';
import {ShElement, controls} from './base.ts';
import './icons.ts';

/** Every stair of the house, ours and imported, under a name that tells it from the others. */
export function stairNames(doc: HomeDoc): Map<Id, string> {
    const level = (id: Id) => doc.levels.find(l => l.id === id)?.name ?? '';
    const all = [
        ...Object.values(doc.stairs).map(s => ({id: s.id, name: s.name ?? t('ui.stairs.one'), levelId: s.levelId, width: s.width})),
        ...Object.values(doc.items).filter(isModelStair).map(i => ({id: i.id, name: i.name ?? (itemType(i.type) ? tx(itemType(i.type)!.name) : t('ui.stairs.one')), levelId: i.levelId, width: Math.min(i.w, i.d)})),
    ];
    const ways: ((s: (typeof all)[number], i: number) => string)[] = [
        s => s.name, s => `${s.name} (${level(s.levelId)})`, s => `${s.name} (${level(s.levelId)}, ${fmtLength(s.width)})`, (s, i) => `${s.name} (${level(s.levelId)}, ${i + 1})`,
    ];
    return new Map(all.map((s, i) => {
        const way = ways.find(w => all.filter((o, k) => w(o, k) === w(s, i)).length === 1) ?? ways.at(-1)!;
        return [s.id, way(s, i)];
    }));
}
const area = ([w, d]: [number, number]): string => `${fmtLength(w)} × ${fmtLength(d)}`;
export const toldText = (x: Told): string =>
    x.what === 'floor' ? t('ui.stairs.told.floor', {from: fmtLength(x.from), to: fmtLength(x.to)})
    : x.what === 'short' ? t('ui.stairs.told.short', {rise: fmtLength(x.rise), floor: fmtLength(x.floor)})
    : x.what === 'size' ? t('ui.stairs.told.size', {from: area(x.from), to: area(x.to)}) : t('ui.stairs.told.steps');
export const whyText = (w: Why): string => t(`ui.stairs.why.${w}`);
/** "Zweimal viertelgewendelt, 14 Stufen, 0,90 m breit" */
export function formText(doc: HomeDoc, s: Stair): string {
    const p = stairPreset(s.preset);
    return t('ui.stairs.form', {form: p ? tx(p.name) : t('ui.insp.stair.custom'), n: stairLayoutOf(doc, s).facts.steps, width: fmtLength(s.width)});
}

/** Converts in one step to undo, selects a single one, and says what became different. */
export function convertStairs(editor: Editor, choices: readonly StairChoice[]): Converted[] {
    const {store} = editor, names = stairNames(store.doc);
    let done: Converted[] = [];
    store.update(t(choices.length === 1 ? 'stair.convert' : 'stair.convertAll'), d => void (done = stairsFromModels(d, choices)));
    if (!done.length) return done;
    const [one] = done, like = choices.find(c => c.item === one!.from.id)?.like, told = done.flatMap(c => c.told);
    const what = done.length === 1
        ? [t('ui.stairs.done.one', {name: names.get(one!.from.id) ?? ''}), ...(like ? [t('ui.stairs.done.like', {name: names.get(like.id) ?? ''})] : []), ...told.map(toldText)]
        : [t('ui.stairs.done', {n: done.length}), ...(told.some(x => x.what === 'floor') ? [t('ui.stairs.done.floor')] : [])];
    if (done.length === 1) store.select([one!.to]);
    editor.notify(`${what.join('. ')}.`, 'success', {label: t('ui.undo'), run: () => store.undo()});
    return done;
}

// ---- whether somebody was asked already: a matter of this device, never of the house -------------------------------------

const ASKED = 'sh.stairs.asked';
const asked = (): Id[] => {
    try {
        const v = JSON.parse(localStorage.getItem(ASKED) ?? '[]') as unknown;
        return Array.isArray(v) ? v.filter(x => typeof x === 'string') : [];
    } catch {
        return [];
    }
};
export function stairsAnswered(id: Id): void {
    try {
        localStorage.setItem(ASKED, JSON.stringify([...asked().filter(x => x !== id), id].slice(-200)));
    } catch { /* private mode: it is asked again next time */ }
}

export class StairHint extends ShElement {
    protected override watch = ['store:doc', 'model', 'lang', 'settings'] as const;
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        div { display: flex; align-items: center; justify-content: center; gap: var(--sh-space-2); padding: var(--sh-space-1) var(--sh-space-2) var(--sh-space-1) var(--sh-space-3); background: var(--sh-primary-soft);
            border-bottom: 1px solid var(--sh-border); font-size: var(--sh-font-sm); line-height: 1.4; }
        .btn { flex: none; }
        @media (max-width: 720px) { div { flex-wrap: wrap; justify-content: flex-end; } .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); } span { flex: 1 1 100%; } }
    `];
    #items: HomeDoc['items'] | null = null;
    #version = -1;
    #shut = false;
    #away: Id | null = null;
    #all: ModelStair[] = [];
    protected override changed(e: string): void {
        // the document changes with every pointer move of a drag, and hardly ever its stairs
        const {items} = this.editor.store.doc, version = catalogVersion();
        if (e !== 'lang' && this.#shut === (this.editor.lock === 'all') && this.#items === items && this.#version === version) return;
        this.requestUpdate();
    }
    override render() {
        const {doc} = this.editor.store;
        this.#items = doc.items;
        this.#version = catalogVersion();
        // it offers to change the house: that can wait until somebody may
        this.#shut = this.editor.lock === 'all';
        if (this.#shut) return nothing;
        if (this.#away === doc.id || asked().includes(doc.id)) return nothing;
        this.#all = modelStairs(doc);
        const n = this.#all.length, like = usualLook(doc);
        if (!n) return nothing;
        const text = t(n === 1 ? 'ui.stairs.hint.one' : 'ui.stairs.hint', {n});
        return html`<div role="status"><span>${text}${like ? ` ${t('ui.stairs.hint.like', {name: stairNames(doc).get(like.id) ?? ''})}` : ''}</span>
            <button class="btn outline" id="convert" @click=${() => {
                this.#answer();
                convertStairs(this.editor, this.#all.map(m => ({item: m.item, like})));
            }}>${t(n === 1 ? 'ui.stairs.hint.do.one' : 'ui.stairs.hint.do')}</button>
            <button class="btn" id="look" @click=${() => openStairs(this.editor)}>${t('ui.stairs.hint.look')}</button>
            <button class="btn" id="later" aria-label=${t('ui.stairs.hint.leave')} data-tip=${t('ui.stairs.hint.leave')} @click=${() => this.#answer()}><sh-icon name="close" size="16"></sh-icon></button></div>`;
    }
    #answer(): void {
        this.#away = this.editor.store.doc.id;
        stairsAnswered(this.#away);
        this.requestUpdate();
    }
}
customElements.define('sh-stair-hint', StairHint);

// ---- which ones, and what they look like ------------------------------------------------------------------------------

const OWN = 'own';
/** The choice of whose look a stair takes: its own or that of another. */
export function lookOptions(doc: HomeDoc, but: Id): [string, string][] {
    const names = stairNames(doc);
    return stairLooks(doc, but).map(r => [`${r.kind}:${r.id}`, names.get(r.id) ?? r.id]);
}
export const lookKey = (r: EntityRef | null): string => (r ? `${r.kind}:${r.id}` : OWN);
export function lookOf(doc: HomeDoc, key: string): EntityRef | null {
    const at = key.indexOf(':');
    if (at < 0) return null;
    const ref = {kind: key.slice(0, at), id: key.slice(at + 1)} as EntityRef;
    return stairBehind(doc, ref) ? ref : null;
}

export class StairsDialog extends ShElement {
    static override properties = {off: {state: true}, looks: {state: true}};
    protected override watch = ['store:doc', 'model', 'lang'] as const;
    static override styles = [controls, css`
        dialog { width: min(600px, calc(100vw - 32px)); max-height: calc(100vh - 48px); padding: 0; color: inherit; overflow: hidden; }
        dialog[open] { display: flex; flex-direction: column; box-shadow: var(--sh-shadow-3); }
        dialog::backdrop { background: var(--sh-scrim); }
        header { padding: var(--sh-space-4) var(--sh-space-5) var(--sh-space-3); border-bottom: 1px solid var(--sh-border); }
        h2 { margin: 0 0 var(--sh-space-1); font: 600 var(--sh-font-xl) / 1.2 var(--sh-font); }
        p { margin: 0; color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.45; }
        .list { flex: 1; min-height: 0; overflow: auto; }
        .stair { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 0 var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-5); border-bottom: 1px solid var(--sh-border); }
        .stair > input { width: 18px; height: 18px; margin: 1px 0 0; accent-color: var(--sh-primary); }
        .stair b { font-weight: 600; }
        .look { display: flex; align-items: center; gap: var(--sh-space-2); margin-top: var(--sh-space-2); font-size: var(--sh-font-sm); }
        .look select { flex: 1; min-width: 0; font: inherit; color: inherit; height: var(--sh-control-md); padding: 0 var(--sh-space-2); border: 1px solid transparent; border-radius: var(--sh-radius-md); background: var(--sh-surface-sub); }
        .look span { flex: none; min-width: 70px; }
        .all { padding: var(--sh-space-2) var(--sh-space-5); margin: 0; border-bottom: 1px solid var(--sh-border); }
        footer { display: flex; justify-content: flex-end; gap: var(--sh-space-2); padding: var(--sh-space-3) var(--sh-space-5); border-top: 1px solid var(--sh-border); }
        @media (max-width: 720px) { .btn, select { min-height: var(--sh-touch); } .stair > input { width: 24px; height: 24px; } }
    `];
    /** what the person changed; the rest follows from how sure the form is */
    declare off: Record<Id, boolean>;
    declare looks: Record<Id, string>;
    only: readonly Id[] | null = null;
    constructor() {
        super();
        this.off = {};
        this.looks = {};
    }
    open(only: readonly Id[] | null): void {
        this.only = only;
        this.off = {};
        this.looks = {};
        this.requestUpdate();
        void this.updateComplete.then(() => this.renderRoot.querySelector('dialog')?.showModal());
    }
    #close(): void {
        this.renderRoot.querySelector('dialog')?.close();
    }
    override render() {
        const {doc} = this.editor.store, names = stairNames(doc), usual = lookKey(usualLook(doc));
        const rows = Object.values(doc.items).filter(i => isModelStair(i) && !besideStair(doc, i) && (!this.only || this.only.includes(i.id))).map(i => ({i, m: modelStair(doc, i.id)}));
        const on = (m: ModelStair) => !(this.off[m.item] ?? (!m.sure && !this.only)), chosen = rows.flatMap(({m}) => (typeof m !== 'string' && on(m) ? [m] : []));
        const select = (id: Id, value: string, options: [string, string][], change: (v: string) => void) => html`<select id=${id} aria-label=${t('ui.stairs.look')} @change=${(e: Event) => change((e.target as HTMLSelectElement).value)}>
            <option value=${OWN} .selected=${value === OWN}>${t('ui.stairs.look.own')}</option>
            ${options.map(([k, label]) => html`<option value=${k} .selected=${k === value}>${t('ui.stairs.look.like', {name: label})}</option>`)}</select>`;
        const everyone = lookOptions(doc, ''), values = new Set(chosen.map(m => this.looks[m.item] ?? usual));
        return html`<dialog class="card" aria-label=${t('ui.stairs.title')} @keydown=${(e: Event) => e.stopPropagation()}>
            <header><h2>${t('ui.stairs.title')}</h2><p>${t('ui.stairs.about')}</p></header>
            ${rows.length > 1 && chosen.length > 1 ? html`<div class="look all"><span>${t('ui.stairs.look.all')}</span>${select('look-all', values.size === 1 ? [...values][0]! : OWN, everyone, v => {
                this.looks = Object.fromEntries(rows.map(({i}) => [i.id, v === `item:${i.id}` ? OWN : v]));
            })}</div>` : nothing}
            <div class="list">${rows.map(({i, m}) => (typeof m === 'string'
                ? html`<div class="stair" data-stair=${i.id}><input type="checkbox" disabled aria-label=${names.get(i.id)!}><div><b>${names.get(i.id)}</b><p>${whyText(m)}</p></div></div>`
                : html`<div class="stair" data-stair=${i.id}><input type="checkbox" aria-label=${names.get(i.id)!} .checked=${on(m)} @change=${(e: Event) => (this.off = {...this.off, [i.id]: !(e.target as HTMLInputElement).checked})}>
                    <div><b>${names.get(i.id)}</b><p>${t('ui.stairs.becomes', {form: formText(doc, m.stair)})}</p>
                        ${m.sure ? nothing : html`<p class="unsure">${t('ui.stairs.unsure')}</p>`}
                        ${m.told.map(x => html`<p>${toldText(x)}</p>`)}
                        <div class="look"><span>${t('ui.stairs.look')}</span>${select(`look-${i.id}`, this.looks[i.id] ?? usual, lookOptions(doc, i.id), v => (this.looks = {...this.looks, [i.id]: v}))}</div>
                    </div></div>`))}</div>
            <footer><button class="btn" id="cancel" @click=${() => this.#close()}>${t('ui.stairs.cancel')}</button>
                <button class="btn primary" id="go" ?disabled=${!chosen.length} @click=${() => {
                    this.#close();
                    stairsAnswered(doc.id);
                    convertStairs(this.editor, chosen.map(m => ({item: m.item, like: lookOf(doc, this.looks[m.item] ?? usual)})));
                }}>${t(chosen.length === 1 ? 'ui.stairs.go.one' : 'ui.stairs.go', {n: chosen.length})}</button></footer>
        </dialog>`;
    }
}
customElements.define('sh-stairs-dialog', StairsDialog);

let dialog: StairsDialog | null = null;
/** `only`: these; else all imported stairs of the house. */
export function openStairs(editor: Editor, only: readonly Id[] | null = null): void {
    if (!dialog?.isConnected) {
        dialog = document.createElement('sh-stairs-dialog');
        dialog.editor = editor;
        document.body.append(dialog);
    }
    dialog.open(only);
}
declare global { interface HTMLElementTagNameMap { 'sh-stair-hint': StairHint; 'sh-stairs-dialog': StairsDialog } }

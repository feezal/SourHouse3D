// Building services in the views: what the house has of each category, the commands that show and hide them and that begin a flow view, and
// the line above the drawing that says one is on. The storey bar slides out the same (level-bar.ts).
import {css, html, nothing} from 'lit';
import type {Action, Editor} from '../app/editor.ts';
import {techCategory} from '../catalog/groups.ts';
import {CATEGORIES, categoryOf, signOf, type TechCategory} from '../catalog/tech.ts';
import {gatesOf, stillOf} from '../geom/flow.ts';
import {lineLength} from '../geom/lines.ts';
import {itemName} from '../io/entities.ts';
import {gateWords, switchGate} from '../tools/tech.ts';
import {language, register, t, tx} from '../i18n/index.ts';
import type {HomeDoc, Id} from '../model/types.ts';
import {ShElement, controls, shortcutLabel} from './base.ts';
import './icons.ts';

// in the menu and in the search nothing else says what "Wasser" is about
register(Object.fromEntries(CATEGORIES.flatMap(({id, name}) => [
    [`ui.tech.lines.${id}`, {de: `Leitungen: ${name.de}`, en: `Lines: ${name.en}`}], [`ui.tech.things.${id}`, {de: `Geräte: ${name.de}`, en: `Devices: ${name.en}`}],
    [`ui.flow.${id}`, {de: `Flussansicht: ${name.de}`, en: `Flow view: ${name.en}`}],
])));

export interface Amount { things: number; lines: number; metres: number; /** hops through the air: they have no metres one could buy */ radio: number }
const counted = new WeakMap<object, ReadonlyMap<TechCategory, Amount>>();
/** What a house has of each category. */
export function amounts(doc: Pick<HomeDoc, 'items' | 'lines'>): ReadonlyMap<TechCategory, Amount> {
    const known = counted.get(doc);
    if (known) return known;
    const out = new Map(CATEGORIES.map(c => [c.id, {things: 0, lines: 0, metres: 0, radio: 0}]));
    for (const i of Object.values(doc.items)) {
        const c = techCategory(i.type);
        if (c) out.get(c)!.things++;
    }
    for (const l of Object.values(doc.lines)) {
        const c = categoryOf(l.medium);
        if (!c) continue;
        const a = out.get(c)!;
        a.lines++;
        if (l.kind === 'radio') a.radio++;
        else a.metres += lineLength(l);
    }
    // the storey bar asks with every step of a walk; a house in the middle of a change may still become another
    if (Object.isFrozen(doc)) counted.set(doc, out);
    return out;
}
export const isNone = (a: Amount): boolean => !a.things && !a.lines;
/** "24,5 m", or how many hops where there is nothing but those. */
export const linesText = (a: Amount): string => a.radio === a.lines ? t(a.radio === 1 ? 'ui.tech.radio' : 'ui.tech.radios', {n: a.radio})
    : `${a.metres.toLocaleString(language(), {maximumFractionDigits: a.metres < 10 ? 1 : 0})} m`;
export const thingsText = (n: number): string => t(n === 1 ? 'ui.tech.thing' : 'ui.tech.things', {n});

const turned = (list: readonly TechCategory[], id: TechCategory): TechCategory[] => list.includes(id) ? list.filter(c => c !== id) : [...list, id];
export const toggleLines = (editor: Editor, id: TechCategory): void => editor.set({shownLines: turned(editor.settings.shownLines, id)});
export const toggleThings = (editor: Editor, id: TechCategory): void => editor.set({hiddenTech: turned(editor.settings.hiddenTech, id)});
/** Whether the pipes and cables are to be seen, as far as the house has any. A house without: as the switches stand. */
export function linesSeen(editor: Editor, has = amounts(editor.store.doc)): 'all' | 'some' | 'none' {
    const {shownLines} = editor.settings, ids = CATEGORIES.map(c => c.id), own = ids.filter(id => has.get(id)!.lines), of = own.length ? own : ids, n = of.filter(id => shownLines.includes(id)).length;
    return n === of.length ? 'all' : n ? 'some' : 'none';
}
/** All pipes and cables on or off; when only some are shown, the others come too. */
export const toggleAllLines = (editor: Editor): void => editor.set({shownLines: linesSeen(editor) === 'all' ? [] : CATEGORIES.map(c => c.id)});
export const toggleFlow = (editor: Editor, id: TechCategory): void => editor.set({flow: editor.settings.flow === id ? 'off' : id});
/** From one category the house has something of to the next, and after the last one out again. */
export function nextFlow(editor: Editor): void {
    const has = amounts(editor.store.doc), {flow} = editor.settings, ids = CATEGORIES.map(c => c.id), at = flow === 'off' ? -1 : ids.indexOf(flow);
    const next = ids.find((id, i) => i > at && !isNone(has.get(id)!));
    if (!next && flow === 'off') return editor.notify(t('ui.tech.none'));
    editor.set({flow: next ?? 'off'});
}

export function techActions(editor: Editor): Action[] {
    const s = () => editor.settings, view = {group: 'view', icon: 'pipes'} as const;
    return [
        {...view, id: 'view.tech', label: 'ui.tech.lines', words: 'ui.tech.words', shortcut: 'Shift+T', checked: () => linesSeen(editor) === 'all', run: () => toggleAllLines(editor)},
        ...CATEGORIES.map(({id}): Action => ({...view, id: `view.tech.lines.${id}`, label: `ui.tech.lines.${id}`, words: 'ui.tech.words', checked: () => s().shownLines.includes(id), run: () => toggleLines(editor, id)})),
        ...CATEGORIES.map(({id}): Action => ({...view, id: `view.tech.things.${id}`, label: `ui.tech.things.${id}`, words: 'ui.tech.words', checked: () => !s().hiddenTech.includes(id), run: () => toggleThings(editor, id)})),
        {...view, id: 'view.flow.next', label: 'ui.flow.next', words: 'ui.flow.words', shortcut: 'Shift+F', run: () => nextFlow(editor)},
        ...CATEGORIES.map(({id}): Action => ({
            ...view, id: `view.flow.${id}`, label: `ui.flow.${id}`, words: 'ui.flow.words', enabled: () => s().flow === id || !isNone(amounts(editor.store.doc).get(id)!), checked: () => s().flow === id, run: () => toggleFlow(editor, id),
        })),
        {...view, id: 'view.flow.off', label: 'ui.flow.off', words: 'ui.flow.words', enabled: () => s().flow !== 'off', run: () => editor.set({flow: 'off'})},
    ];
}

/** Why the house is pale, and the way back. */
export class FlowLine extends ShElement {
    protected override watch = ['settings', 'lang', 'store:doc'] as const;
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        div { display: flex; align-items: center; justify-content: center; gap: var(--sh-space-2); padding: var(--sh-space-1) var(--sh-space-2) var(--sh-space-1) var(--sh-space-3); background: var(--sh-surface);
            border-bottom: 1px solid var(--sh-border); font-size: var(--sh-font-sm); line-height: 1.4; }
        /* a piece of such a line */
        i { flex: none; width: 22px; height: 4px; border-radius: 2px; }
        .btn { flex: none; }
        .drawn { color: var(--sh-text-muted); }
        .still { min-width: 0; }
        .do { color: var(--sh-primary-text); min-height: 0; height: 22px; padding: 0 var(--sh-space-2); }
        @media (max-width: 720px) and (pointer: coarse) { div { padding: 0 0 0 var(--sh-space-3); } .btn { min-height: var(--sh-touch); min-width: var(--sh-touch); } .do { height: auto; flex: none; } .what, .drawn { display: none; } .still { min-width: min-content; } }
    `];
    /** What is open is a part of the house, and goes to every device with it. */
    #open(thing: Id, gate: string): void {
        const go = (): void => switchGate(this.editor, thing, gate);
        if (this.editor.lock === 'all') this.editor.refuse(go);
        else go();
    }
    /** Much is shut or off at first: who sees nothing move reads why, and can change it here. */
    #still(flow: TechCategory): unknown {
        const {doc} = this.editor.store, s = stillOf(doc, flow);
        if (!s) return nothing;
        if (!('thing' in s)) return html`<span class="still" data-still=${s.why}>${t(s.why === 'giver' ? `ui.flow.still.giver.${flow}` : `ui.flow.still.${s.why}`)}</span>`;
        const gate = gatesOf(doc, s.thing).find(g => g.id === s.gate);
        return html`<span class="still" data-still=${s.why}>${t(gate?.port ? 'ui.flow.still.valves' : `ui.flow.still.${s.why}`, {name: itemName(doc.items[s.thing]!)})}</span>
            ${gate ? html`<button class="btn do" id="flow-open" @click=${() => this.#open(s.thing, s.gate)}>${gateWords(gate)}</button>` : nothing}`;
    }
    override render() {
        const {flow} = this.editor.settings;
        if (flow === 'off') return nothing;
        return html`<div role="status"><i style="background: var(--sh-medium-${signOf(flow)})"></i><span><span class="what">${t('ui.flow')}: </span><b>${tx(CATEGORIES.find(c => c.id === flow)!.name)}</b><span class="drawn"> · ${t('ui.flow.drawn')}</span></span>
            ${this.#still(flow)}
            <button class="btn" id="flow-off" aria-label=${t('ui.flow.off')} data-tip="${t('ui.flow.off')}  ${shortcutLabel('Escape', language())}" @click=${() => this.editor.set({flow: 'off'})}><sh-icon name="close" size="16"></sh-icon></button></div>`;
    }
}
customElements.define('sh-flow-line', FlowLine);
declare global { interface HTMLElementTagNameMap { 'sh-flow-line': FlowLine } }

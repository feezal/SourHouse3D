// The small fields next to the pointer. Typing a digit at any moment goes into the first one; Tab goes on, Enter is done.
import {LitElement, css, html, nothing} from 'lit';
import type {Editor} from '../app/editor.ts';
import {language, onLanguage, t} from '../i18n/index.ts';
import {parseMeasure, showMeasure} from './units.ts';
import type {Hud, HudField} from './types.ts';

const STARTS = /^[0-9.,\-(]$/;
const isField = (t: EventTarget | undefined): boolean =>
    t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
    || (t instanceof HTMLElement && t.isContentEditable);

/** What is tapped here is not tapped in the drawing below. */
const stay = (e: Event): void => e.stopPropagation();

export class ToolHud extends LitElement {
    static override properties = {editor: {attribute: false}, view: {type: String}, _edit: {state: true}, _bad: {state: true}};
    static override styles = css`
        :host { position: fixed; left: 0; top: 0; z-index: 20; pointer-events: none; font: 500 var(--sh-font-md) / 1.2 var(--sh-font); }
        .box {
            display: flex; flex-direction: column; gap: var(--sh-space-0); padding: var(--sh-space-1); width: max-content;
            background: var(--sh-surface); color: var(--sh-text); border: 1px solid var(--sh-border);
            border-radius: var(--sh-radius-md); box-shadow: var(--sh-shadow-2); pointer-events: none;
        }
        .fields { display: flex; gap: var(--sh-space-1); }
        .field {
            display: flex; align-items: baseline; gap: var(--sh-space-1); padding: var(--sh-space-0) var(--sh-space-2); min-height: 22px;
            border: 1px solid transparent; border-radius: var(--sh-radius-sm); font-variant-numeric: tabular-nums;
        }
        .field.fixed { background: var(--sh-primary-soft); }
        .field.edit { border-color: var(--sh-primary); background: var(--sh-surface); pointer-events: auto; }
        .field.bad { border-color: var(--sh-danger); }
        /* a finger has no keys: it taps the number it wants to type */
        @media (pointer: coarse) { .fields { flex-wrap: wrap; max-width: calc(100vw - 32px); } .field { pointer-events: auto; min-height: 36px; align-items: center; border-color: var(--sh-border); } }
        .label { color: var(--sh-text-muted); font-weight: 400; font-size: var(--sh-font-sm); }
        .value { font-size: var(--sh-font-lg); }
        .unit { color: var(--sh-text-muted); font-weight: 400; font-size: var(--sh-font-sm); }
        input {
            all: unset; font: 500 var(--sh-font-lg) / 1.2 var(--sh-font); font-variant-numeric: tabular-nums; color: var(--sh-text);
            min-width: 5ch; field-sizing: content; cursor: text;
        }
        input::selection { background: var(--sh-primary-soft); }
        .means { color: var(--sh-text-muted); font-size: var(--sh-font-sm); font-weight: 400; white-space: nowrap; }
        .note { padding: 0 var(--sh-space-2) var(--sh-space-0); color: var(--sh-text-muted); font-size: var(--sh-font-sm); font-weight: 400; }
    `;
    declare editor: Editor;
    declare view: '2d' | '3d';
    /** the field that is open, and its text */
    declare _edit: {id: string; text: string; select: boolean} | null;
    declare _bad: boolean;
    #off: (() => void)[] = [];
    /** the last `edit` request that was followed: a tool asks once per click */
    #asked: Hud | null = null;
    #frame = 0;

    constructor() {
        super();
        this.view = '2d';
        this._edit = null;
        this._bad = false;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        const key = (e: KeyboardEvent) => this.#key(e);
        window.addEventListener('keydown', key, {capture: true});
        this.#off = [() => window.removeEventListener('keydown', key, {capture: true}), onLanguage(() => this.requestUpdate())];
        this.updateComplete.then(() => {
            if (this.isConnected && this.editor) this.#off.push(this.editor.subscribe(e => {
                if (e === 'overlay' || e === 'tool') this.requestUpdate();
            }));
        });
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const f of this.#off) f();
        this.#off = [];
        cancelAnimationFrame(this.#frame);
    }

    /** Only one of the two views' HUDs is there: the one the pointer was in last. */
    get #hud(): Hud | null {
        if (!this.editor || (this.editor.lastPointer?.view ?? this.#onlyView) !== this.view) return null;
        return this.editor.hud;
    }
    get #onlyView(): '2d' | '3d' {
        return this.editor.settings.layout === '3d' ? '3d' : '2d';
    }

    #key(e: KeyboardEvent): void {
        if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey) return;
        const target = e.composedPath()[0];
        const mine = target instanceof Node && this.renderRoot.contains(target);
        if (!mine && isField(target)) return;
        const hud = this.#hud;
        if (!hud?.fields.length) return;
        const taken = () => {
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        if (this._edit) {
            if (e.key === 'Enter') {
                taken();
                if (this.#apply(hud)) {
                    this._edit = null;
                    this.editor.hud?.done?.();
                    this.editor.emit('overlay');
                }
            } else if (e.key === 'Tab') {
                taken();
                if (hud.swap) {
                    hud.swap();
                    this.editor.emit('overlay');
                    return;
                }
                const i = hud.fields.findIndex(f => f.id === this._edit!.id);
                if (this.#apply(hud)) {
                    // the number may have brought a field (the gap to the house) or taken one
                    const n = this.#hud?.fields.length ?? hud.fields.length;
                    this.#open((i + (e.shiftKey ? -1 : 1) + n) % n);
                }
            } else if (e.key === 'Escape') {
                taken();
                this._edit = null;
                this._bad = false;
                hud.cancel?.();
                this.editor.emit('overlay');
            } else if (!mine) {
                // the pointer moved the focus away: the text still belongs here
                this.renderRoot.querySelector('input')?.focus();
            } else e.stopImmediatePropagation();
            return;
        }
        if (e.altKey) return;
        if (e.key === 'Tab') {
            taken();
            const own = hud.fields.findIndex(f => f.id === hud.tab);
            this.#open(own >= 0 ? own : hud.fields.length > 1 && hud.fields[0]!.fixed ? 1 : 0);
        } else if (STARTS.test(e.key)) {
            taken();
            const f = hud.fields.find(x => !x.fixed) ?? hud.fields[0]!;
            this._edit = {id: f.id, text: e.key, select: false};
        } else if (e.key === 'Enter' && hud.fields.some(f => f.fixed) && hud.done) {
            taken();
            hud.done();
            this.editor.emit('overlay');
        }
    }

    #open(i: number, hud = this.#hud): void {
        const f = hud?.fields[i];
        if (f) this._edit = {id: f.id, text: showMeasure(f.value, f.unit, language(), true), select: true};
    }

    #parse(f: HudField): number | null {
        return parseMeasure(this._edit?.text ?? '', f.unit === 'm' ? 'length' : 'number');
    }

    #apply(hud: Hud): boolean {
        const edit = this._edit!;
        const f = hud.fields.find(x => x.id === edit.id);
        if (!f) return true;
        // untouched: nothing was typed, nothing is fixed
        if (edit.select && edit.text === showMeasure(f.value, f.unit, language(), true)) return true;
        const v = this.#parse(f);
        this._bad = v === null;
        if (v === null) return false;
        if (hud.set(f.id, v) === 'offered') return true;
        // what does not fit is taken as far as it goes; say so
        const now = this.editor.hud?.fields.find(x => x.id === f.id);
        if (now && f.unit === 'm' && Math.abs(Math.abs(now.value) - Math.abs(v)) > 6e-4) {
            this.editor.notify(t('hud.limited', {value: `${showMeasure(now.value, 'm', language())} m`}));
        }
        this.editor.emit('overlay');
        return true;
    }

    override willUpdate(): void {
        const hud = this.#hud;
        if (hud?.edit && this.#asked?.edit !== hud.edit) {
            const i = hud.fields.findIndex(f => f.id === hud.edit);
            if (i >= 0) this.#open(i, hud);
        }
        this.#asked = hud;
        if (this._edit && !hud?.fields.some(f => f.id === this._edit!.id)) this._edit = null;
        if (!this._edit) this._bad = false;
    }

    override render() {
        const hud = this.#hud;
        if (!hud || (!hud.fields.length && !hud.note) || (hud.quiet && !this._edit)) return nothing;
        return html`<div class="box" role="group" @pointerdown=${stay} @pointermove=${stay} @pointerup=${stay}>
            ${hud.fields.length ? html`<div class="fields">${hud.fields.map(f => this.#field(f))}</div>` : nothing}
            ${hud.note ? html`<div class="note">${hud.note}</div>` : nothing}
        </div>`;
    }

    #field(f: HudField) {
        const unit = f.unit ? html`<span class="unit">${f.unit}</span>` : nothing;
        const edit = this._edit?.id === f.id ? this._edit : null;
        if (!edit) {
            return html`<div class="field ${f.fixed ? 'fixed' : ''}" data-field=${f.id} @click=${() => this.#open(this.#hud?.fields.findIndex(x => x.id === f.id) ?? -1)}><span class="label">${f.label}</span>
                <span class="value">${showMeasure(f.value, f.unit, language())}</span>${unit}</div>`;
        }
        // "420" is read as centimetres: say so before Enter
        const v = this.#parse(f), plain = /^\s*\d*[.,]?\d*\s*$/.test(edit.text);
        const means = v !== null && f.unit === 'm' && (!plain || v !== Number(edit.text.replace(',', '.')))
            ? html`<span class="means">= ${showMeasure(v, 'm', language(), true)} m</span>` : unit;
        return html`<label class="field edit ${this._bad ? 'bad' : ''}" data-field=${f.id}><span class="label">${f.label}</span>
            <input .value=${edit.text} inputmode="decimal" autocomplete="off" spellcheck="false" aria-label=${f.label} aria-invalid=${this._bad}
                @input=${(e: Event) => {
                    this._edit = {...edit, text: (e.target as HTMLInputElement).value, select: false};
                    this._bad = false;
                }}>${means}</label>`;
    }

    override updated(): void {
        const input = this.renderRoot.querySelector('input');
        if (input && this._edit && this.shadowRoot?.activeElement !== input) {
            input.focus({preventScroll: true});
            if (this._edit.select) input.select();
            else input.setSelectionRange(input.value.length, input.value.length);
        }
        this.#place();
    }

    /** Beside the pointer, never under it, never outside the window. */
    #place(): void {
        const hud = this.#hud, box = this.renderRoot.querySelector<HTMLElement>('.box');
        if (!hud || !box) return;
        const p = this.editor.lastPointer;
        const x = hud.at?.x ?? p?.clientX ?? innerWidth / 2, y = hud.at?.y ?? p?.clientY ?? innerHeight / 2;
        const w = box.offsetWidth, h = box.offsetHeight, gap = 18;
        const left = hud.at ? x - w / 2 : x + gap + w > innerWidth - 8 ? x - gap - w : x + gap;
        const top = hud.at ? y - h / 2 : y + gap + h > innerHeight - 8 ? y - gap - h : y + gap;
        this.style.transform = `translate(${Math.round(Math.max(8, Math.min(left, innerWidth - w - 8)))}px, ${Math.round(Math.max(8, Math.min(top, innerHeight - h - 8)))}px)`;
    }
}
if (!customElements.get('sh-hud')) customElements.define('sh-hud', ToolHud);
declare global { interface HTMLElementTagNameMap { 'sh-hud': ToolHud } }

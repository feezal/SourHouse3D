// The number field: type ("4,2", "420cm", "3,8+0,365"), arrows, or pull the label sideways. The value is in the
// document's unit (metres, degrees); lengths are shown in the unit the user chose.
import {LitElement, css, html, nothing} from 'lit';
import {language} from '../i18n/index.ts';
import {controls, getPrefs, onPrefs} from './base.ts';
import {formatValue, parseLength, parseNumber, unitLabel} from './parse.ts';
import type {Unit} from './parse.ts';

/**
 * Events: `sh-begin` (a scrub starts), `sh-preview` (detail: value, while scrubbing), `sh-commit` (detail: value),
 * `sh-cancel` (a scrub was given up).
 */
export class NumberField extends LitElement {
    static override properties = {
        value: {type: Number}, unit: {}, label: {}, min: {type: Number}, max: {type: Number}, step: {type: Number},
        placeholder: {}, disabled: {type: Boolean}, wide: {type: Boolean, reflect: true}, count: {type: Boolean, reflect: true}, decimals: {type: Number}, draft: {state: true},
    };
    static override styles = [controls, css`
        :host { display: block; min-width: 0; }
        .box { display: flex; align-items: center; height: var(--sh-control-md); background: var(--sh-surface-sub); border: 1px solid transparent;
            border-radius: var(--sh-radius-md); transition: border-color var(--sh-duration) var(--sh-ease), background var(--sh-duration) var(--sh-ease); }
        @media (max-width: 720px) and (pointer: coarse) { .box { height: var(--sh-control-lg); } }
        .box:hover { border-color: var(--sh-border-strong); }
        .box:focus-within { border-color: var(--sh-primary); background: var(--sh-surface); }
        .box.bad { border-color: var(--sh-danger); }
        .label { flex: none; align-self: stretch; display: flex; align-items: center; padding: 0 var(--sh-space-1) 0 var(--sh-space-2); color: var(--sh-text-muted);
            font-size: var(--sh-font-sm); cursor: ew-resize; user-select: none; touch-action: none; white-space: nowrap; }
        :host([wide]) .label { flex: 1; }
        .label:hover { color: var(--sh-text); }
        input { flex: 1; min-width: 0; width: 100%; height: 100%; border: 0; background: none; padding: 0 2px 0 var(--sh-space-2); text-align: right;
            color: var(--sh-text); font: 500 var(--sh-font-md) / 1 var(--sh-font); font-variant-numeric: tabular-nums; }
        :host([wide]) input { flex: none; width: 76px; }
        :host([wide]) input:placeholder-shown { width: 106px; }
        input:focus { box-shadow: none; }
        input::placeholder { color: var(--sh-text-muted); font-family: var(--sh-font); letter-spacing: 0; }
        :host([count]) input { text-align: center; flex: none; width: 40px; padding: 0; }
        :host([count]) .label { flex: 1; cursor: default; }
        .step { flex: none; width: 26px; height: 26px; margin-right: 2px; border-radius: var(--sh-radius-sm); color: var(--sh-text-muted); font-size: var(--sh-font-lg); line-height: 1; }
        :host([count]) input:placeholder-shown { width: 92px; }
        :host([count]) .step.minus { order: 1; margin-right: 0; }
        :host([count]) input { order: 2; }
        :host([count]) .step:not(.minus) { order: 3; margin-right: 3px; }
        .step:hover:not(:disabled) { background: var(--sh-hover); color: var(--sh-text); }
        .step:disabled { opacity: 0.3; }
        .unit { flex: none; min-width: 22px; padding-right: var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-sm); }
    `];
    declare value: number | undefined;
    declare unit: Unit;
    declare label: string;
    declare min: number | undefined;
    declare max: number | undefined;
    declare step: number | undefined;
    declare placeholder: string;
    declare disabled: boolean;
    declare wide: boolean;
    /** a number of things, not a measure: shown with − and + */
    declare count: boolean;
    /** metres: at least this many decimals, so that a column of fields lines up */
    declare decimals: number | undefined;
    declare draft: string | null;
    #bad = false;
    #scrub: {x: number; start: number; moved: boolean} | null = null;
    #off: (() => void) | null = null;

    constructor() {
        super();
        this.unit = 'm';
        this.label = '';
        this.placeholder = '';
        this.disabled = false;
        this.wide = false;
        this.count = false;
        this.draft = null;
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#off = onPrefs(() => this.requestUpdate());
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#off?.();
        // gone from under the hand (another selection): nobody else would end the step
        if (this.#scrub?.moved) this.#emit('sh-cancel');
        this.#scrub = null;
    }

    #clamp(v: number): number {
        return Math.min(this.max ?? Infinity, Math.max(this.min ?? -Infinity, Math.round(v * 1e4) / 1e4 + 0));
    }
    #stepSize(e: {shiftKey: boolean; altKey: boolean}): number {
        const base = this.step ?? (this.unit === 'm' ? 0.01 : 1);
        return base * (e.shiftKey ? 10 : e.altKey ? 0.1 : 1);
    }
    #parse(text: string): number | null {
        return this.unit === 'm' ? parseLength(text, getPrefs().unit) : parseNumber(text);
    }
    #emit(type: string, value?: number): void {
        this.dispatchEvent(new CustomEvent(type, {detail: value, bubbles: true, composed: true}));
    }
    #shown(): string {
        return this.value === undefined || Number.isNaN(this.value) ? '' : formatValue(this.value, this.unit, getPrefs().unit, language(), this.decimals);
    }

    #commitDraft(): boolean {
        if (this.draft === null) return true;
        const text = this.draft.trim();
        const v = text === '' ? null : this.#parse(text);
        if (v === null) {
            // an emptied field goes back to what it was; nonsense stays to be corrected
            if (text === '') {
                this.draft = null;
                return true;
            }
            this.#bad = true;
            this.requestUpdate();
            return false;
        }
        this.#bad = false;
        this.draft = null;
        const next = this.#clamp(v);
        if (next !== this.value) this.#emit('sh-commit', next);
        return true;
    }

    #key = (e: KeyboardEvent) => {
        const input = e.currentTarget as HTMLInputElement;
        if (e.key === 'Enter') {
            if (this.#commitDraft()) input.select();
            e.preventDefault();
        } else if (e.key === 'Escape') {
            this.draft = null;
            this.#bad = false;
            input.blur();
            e.preventDefault();
            e.stopPropagation();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            // several things that differ: there is nothing to count from
            const from = (this.draft !== null ? this.#parse(this.draft) : null) ?? this.value;
            if (from === undefined) return;
            this.draft = null;
            this.#bad = false;
            const next = this.#clamp(from + (e.key === 'ArrowUp' ? 1 : -1) * this.#stepSize(e));
            if (next !== this.value) this.#emit('sh-commit', next);
        }
    };

    #bump(by: number): void {
        if (this.value === undefined) return;
        const next = this.#clamp(this.value + by * (this.step ?? 1));
        if (next !== this.value) this.#emit('sh-commit', next);
    }
    #down = (e: PointerEvent) => {
        if (this.disabled || e.button !== 0 || this.value === undefined) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        this.#scrub = {x: e.clientX, start: this.value, moved: false};
    };
    #move = (e: PointerEvent) => {
        const s = this.#scrub;
        if (!s) return;
        const dx = e.clientX - s.x;
        if (!s.moved) {
            if (Math.abs(dx) < 3) return;
            s.moved = true;
            this.#emit('sh-begin');
        }
        // two pixels a step: slow enough to stop on a number
        this.#emit('sh-preview', this.#clamp(s.start + Math.round(dx / 2) * this.#stepSize(e)));
    };
    #up = (e: PointerEvent) => {
        const s = this.#scrub;
        this.#scrub = null;
        if (!s) return;
        if (s.moved) this.#emit('sh-commit', this.#clamp(s.start + Math.round((e.clientX - s.x) / 2) * this.#stepSize(e)));
        else this.renderRoot.querySelector('input')?.select();
    };

    override render() {
        const text = this.draft ?? this.#shown();
        const preview = this.draft !== null && this.unit === 'm' ? this.#parse(this.draft) : null;
        return html`
            <div class="box ${this.#bad ? 'bad' : ''}">
                ${this.label ? html`<span class="label" @pointerdown=${this.#down} @pointermove=${this.#move} @pointerup=${this.#up}
                    @pointercancel=${() => { if (this.#scrub?.moved) this.#emit('sh-cancel'); this.#scrub = null; }}>${this.label}</span>` : nothing}
                <input type="text" inputmode="decimal" spellcheck="false" autocomplete="off" aria-label=${this.label} .value=${text}
                    placeholder=${this.placeholder} ?data-idle=${this.draft === null} ?disabled=${this.disabled}
                    title=${preview !== null ? `${formatValue(preview, 'm', getPrefs().unit, language())} ${getPrefs().unit}` : ''}
                    @focus=${(e: FocusEvent) => (e.target as HTMLInputElement).select()}
                    @input=${(e: InputEvent) => { this.draft = (e.target as HTMLInputElement).value; this.#bad = false; }}
                    @keydown=${this.#key}
                    @blur=${() => { if (!this.#commitDraft()) { this.draft = null; this.#bad = false; } }}>
                ${this.count ? html`<button class="step minus" tabindex="-1" aria-label="−" ?disabled=${this.disabled || this.value === undefined || (this.min !== undefined && (this.value ?? 0) <= this.min)} @click=${() => this.#bump(-1)}>−</button>
                    <button class="step" tabindex="-1" aria-label="+" ?disabled=${this.disabled || this.value === undefined || (this.max !== undefined && (this.value ?? 0) >= this.max)} @click=${() => this.#bump(1)}>+</button>`
                    : html`<span class="unit">${unitLabel(this.unit, getPrefs().unit)}</span>`}
            </div>`;
    }
}
customElements.define('sh-number', NumberField);
declare global { interface HTMLElementTagNameMap { 'sh-number': NumberField } }

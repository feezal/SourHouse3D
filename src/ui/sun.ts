// The time of day: a slider with the colours of the sky, in the view menu and behind the sun beside the compass.
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {ShElement, controls, dismissable} from './base.ts';
import './icons.ts';

export class Daylight extends ShElement {
    static override styles = [controls, css`
        :host { display: flex; align-items: center; gap: var(--sh-space-2); color: var(--sh-text-muted); }
        .time { width: 44px; text-align: right; color: var(--sh-text); }
        input[type='range'] { flex: 1; min-width: 0; appearance: none; height: 20px; background: none; margin: 0; cursor: pointer; }
        input[type='range']::-webkit-slider-runnable-track { height: 6px; border-radius: 3px;
            background: linear-gradient(90deg, var(--sh-sky-night) 0%, var(--sh-sky-night) 18%, var(--sh-sky-dawn) 27%, var(--sh-sky-day) 40%, var(--sh-sky-day) 62%, var(--sh-sky-dawn) 78%, var(--sh-sky-night) 90%); }
        input[type='range']::-moz-range-track { height: 6px; border-radius: 3px;
            background: linear-gradient(90deg, var(--sh-sky-night) 0%, var(--sh-sky-night) 18%, var(--sh-sky-dawn) 27%, var(--sh-sky-day) 40%, var(--sh-sky-day) 62%, var(--sh-sky-dawn) 78%, var(--sh-sky-night) 90%); }
        input[type='range']::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; margin-top: -5px; border-radius: 50%;
            background: var(--sh-surface); border: 1px solid var(--sh-border-strong); box-shadow: var(--sh-shadow-1); }
        input[type='range']::-moz-range-thumb { width: 14px; height: 14px; border-radius: 50%; background: var(--sh-surface);
            border: 1px solid var(--sh-border-strong); box-shadow: var(--sh-shadow-1); }
        @media (max-width: 720px) and (pointer: coarse) { input[type='range'] { height: var(--sh-control-lg); } }
        input[type='range']:focus-visible { box-shadow: none; }
        input[type='range']:focus-visible::-webkit-slider-thumb { box-shadow: var(--sh-focus); }
    `];
    protected override watch = ['settings', 'lang'] as const;

    override render() {
        const {time} = this.editor.settings, h = Math.floor(time), m = Math.round((time - h) * 60);
        return html`<sh-icon name=${isDay(time) ? 'sun' : 'moon'} size="16"></sh-icon>
            <input type="range" min="0" max="24" step="0.25" .value=${String(time)} aria-label=${t('ui.view.daylight')}
                @input=${(e: Event) => this.editor.set({time: Number((e.target as HTMLInputElement).value)})}>
            <span class="time num">${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</span>`;
    }
}
const isDay = (time: number): boolean => time > 6.5 && time < 19.5;

/** The round button; the slider opens above it and stays while one looks at the house. */
export class Sun extends ShElement {
    static override properties = {open: {state: true}};
    static override styles = [controls, css`
        :host { display: block; }
        .round { width: 40px; height: 40px; display: grid; place-items: center; border-radius: var(--sh-radius-full); cursor: pointer;
            background: var(--sh-surface); color: var(--sh-text); border: 1px solid var(--sh-border); box-shadow: var(--sh-shadow-1); }
        .round:hover, .round[aria-expanded='true'] { background: linear-gradient(var(--sh-primary-soft), var(--sh-primary-soft)) var(--sh-surface); color: var(--sh-primary-text); }
        .pop { position: absolute; left: 0; bottom: calc(100% + 20px); width: 260px; box-sizing: border-box; padding: var(--sh-space-3); }
    `];
    protected override watch = ['settings', 'lang'] as const;
    declare open: boolean;
    #off: (() => void) | null = null;

    constructor() {
        super();
        this.open = false;
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#close();
    }
    #close = (): void => {
        this.#off?.();
        this.#off = null;
        this.open = false;
    };
    #press(): void {
        if (this.open) return this.#close();
        this.open = true;
        this.#off = dismissable(this, this.#close);
    }

    override render() {
        return html`<button class="round" aria-expanded=${this.open} aria-label=${t('ui.view.daylight')} data-tip=${t('ui.view.daylight')} data-tip-side="up" @click=${() => this.#press()}>
                <sh-icon name=${isDay(this.editor.settings.time) ? 'sun' : 'moon'}></sh-icon></button>
            ${this.open ? html`<div class="pop card"><sh-daylight .editor=${this.editor}></sh-daylight></div>` : nothing}`;
    }
}
customElements.define('sh-daylight', Daylight);
customElements.define('sh-sun', Sun);
declare global { interface HTMLElementTagNameMap { 'sh-daylight': Daylight; 'sh-sun': Sun } }

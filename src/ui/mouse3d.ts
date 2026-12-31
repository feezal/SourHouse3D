// The 3D mouse at the page: read while there is one and the page is seen, handed to the view that is shown, and its settings.
import {css, html, nothing} from 'lit';
import type {Editor} from '../app/editor.ts';
import {DIRECTIONS, SPEED, findMouse3d, mouse3dSettings, pushOf, type Direction, type Mouse3dSettings, type Pad} from '../app/mouse3d.ts';
import {t} from '../i18n/index.ts';
import {sees3d} from './actions.ts';
import {ShElement, controls, getPrefs, onPrefs, setPrefs} from './base.ts';
import './icons.ts';
import {modalOpen} from './keyboard.ts';

export const mouse3d = (): Mouse3dSettings => mouse3dSettings(getPrefs().mouse3d);
export const setMouse3d = (patch: Partial<Mouse3dSettings>): void => setPrefs({mouse3d: {...mouse3d(), ...patch}});

/** what a button can do; '' = nothing */
const CHOICES = ['', 'view.fit', 'view.whole', 'view.walk', 'view.selection', 'view.roof', 'view.furniture', 'view.layout.toggle', 'edit.undo'];
/** so long after the last movement it is asked less often (ms) */
const IDLE = 1000, SELDOM = 60;

let there = false;
/** Nothing is asked before the browser has told of a device, and it tells only after the first movement or press. Gives back what ends it. */
export function installMouse3d(editor: Editor): () => void {
    let frame = 0, timer: ReturnType<typeof setTimeout> | undefined, moved = 0, held: readonly boolean[] | null = null;
    const pad = (): Pad | null => {
        try {
            return findMouse3d(navigator.getGamepads?.() ?? []);
        } catch {
            // a page around this one forbids it
            return null;
        }
    };
    const stop = (): void => {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        frame = 0;
        timer = undefined;
        held = null;
        editor.setCap(null);
    };
    const press = (i: number): void => {
        const s = mouse3d(), walks = editor.settings.camera === 'walk', id = s.buttons[i as 0 | 1];
        // in the middle of a drag only the look at things may change; behind a dialog nothing
        if (!id || modalOpen() || (editor.store.busy && id !== 'view.fit')) return;
        // from within, the house is seen from outside
        editor.run(walks && id === 'view.fit' ? 'view.whole' : id);
    };
    const tick = (): void => {
        const p = pad(), now = performance.now();
        frame = 0;
        timer = undefined;
        if (!p) return look();
        // it is there for every window that is seen: another program's work must not turn the house
        const ours = document.hasFocus(), push = ours ? pushOf(p.axes, mouse3d()) : null;
        editor.setCap(push && {push, view: sees3d(editor) ? '3d' : '2d', moves: mouse3d().moves});
        const down = [0, 1].map(i => p.buttons[i]?.pressed ?? false), before = held;
        held = down;
        if (push || down.some(Boolean)) moved = now;
        if (now - moved < IDLE) frame = requestAnimationFrame(tick);
        else timer = setTimeout(tick, SELDOM);
        if (ours && before) down.forEach((d, i) => { if (d && !before[i]) press(i); });
    };
    const look = (e?: Event): void => {
        const now = pad() !== null;
        if (now !== there) {
            there = now;
            editor.emit('cap');
        }
        if (now && !mouse3d().seen) {
            setMouse3d({seen: true});
            editor.notify(t('mouse3d.found'));
        }
        if (!now || document.hidden || !mouse3d().on) return stop();
        if (frame || timer !== undefined) return;
        // the press by which it made itself known counts; what is held when one comes back to the page does not
        if (e?.type === 'gamepadconnected') held = [false, false];
        moved = performance.now();
        frame = requestAnimationFrame(tick);
    };
    const offPrefs = onPrefs(() => look());
    window.addEventListener('gamepadconnected', look);
    window.addEventListener('gamepaddisconnected', look);
    document.addEventListener('visibilitychange', look);
    look();
    return () => {
        offPrefs();
        window.removeEventListener('gamepadconnected', look);
        window.removeEventListener('gamepaddisconnected', look);
        document.removeEventListener('visibilitychange', look);
        stop();
    };
}

/** In the menu "⋮", under what else is set once for this browser. Not there for whoever never had such a device. */
export class Mouse3dOptions extends ShElement {
    static override properties = {open: {state: true}};
    static override styles = [controls, css`
        :host { display: block; }
        .item { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; min-height: var(--sh-control-md); padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-sm); text-align: left; }
        .item:hover { background: var(--sh-hover); }
        .grow { flex: 1; min-width: 0; }
        .in { padding: 0 var(--sh-space-2) var(--sh-space-2); width: 264px; }
        h4 { margin: var(--sh-space-3) 0 var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        p { margin: var(--sh-space-1) 0 0; font: 400 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        .switch { width: 28px; height: 16px; border-radius: 8px; background: var(--sh-border-strong); position: relative; flex: none; transition: background var(--sh-duration) var(--sh-ease); }
        .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--sh-surface); transition: transform var(--sh-duration) var(--sh-ease); }
        [aria-checked='true'] > .switch { background: var(--sh-primary-fill); }
        [aria-checked='true'] > .switch::after { transform: translateX(12px); }
        .on { margin: 0 calc(-1 * var(--sh-space-2)); width: calc(100% + 2 * var(--sh-space-2)); }
        .line { display: flex; align-items: center; gap: var(--sh-space-2); }
        .line + .line { margin-top: var(--sh-space-1); }
        .line > span:first-child { width: 48px; flex: none; }
        input[type='range'] { flex: 1; min-width: 0; margin: 0; accent-color: var(--sh-primary); cursor: pointer; }
        .value { width: 48px; text-align: right; }
        select { flex: 1; min-width: 0; font: inherit; color: inherit; height: var(--sh-control-md); padding: 0 var(--sh-space-2); border: 1px solid transparent; border-radius: var(--sh-radius-md); background: var(--sh-surface-sub); }
        select:hover { border-color: var(--sh-border-strong); }
        option { background: var(--sh-surface); color: var(--sh-text); }
        .chips { display: flex; flex-wrap: wrap; gap: var(--sh-space-1); }
        .chip { height: 28px; padding: 0 var(--sh-space-3); border-radius: var(--sh-radius-full); border: 1px solid var(--sh-border); color: var(--sh-text-muted); }
        .chip:hover { background: var(--sh-hover); }
        .chip[aria-pressed='true'] { background: var(--sh-primary-soft); border-color: transparent; color: var(--sh-primary-text); }
    `];
    protected override watch = ['prefs', 'lang', 'cap'] as const;
    declare open: boolean;

    constructor() {
        super();
        this.open = false;
    }
    #reverse(d: Direction): void {
        const {reversed} = mouse3d();
        setMouse3d({reversed: reversed.includes(d) ? reversed.filter(x => x !== d) : [...reversed, d]});
    }
    #button(i: 0 | 1) {
        const {buttons} = mouse3d(), name = t(i ? 'mouse3d.button.right' : 'mouse3d.button.left');
        return html`<label class="line"><span>${name}</span><select data-button=${i} aria-label="${t('mouse3d.buttons')}: ${name}" @change=${(e: Event) => {
            const v = (e.target as HTMLSelectElement).value;
            setMouse3d({buttons: i ? [buttons[0], v] : [v, buttons[1]]});
        }}>${CHOICES.map(id => html`<option value=${id} .selected=${buttons[i] === id}>${t(id ? `mouse3d.do.${id}` : 'mouse3d.do.none')}</option>`)}</select></label>`;
    }

    override render() {
        const s = mouse3d();
        if (!s.seen) return nothing;
        return html`<button class="item" id="mouse3d" aria-expanded=${this.open} @click=${() => (this.open = !this.open)}><sh-icon name="mouse3d"></sh-icon><span class="grow">${t('mouse3d.name')}</span>
                <sh-icon name=${this.open ? 'chevron-up' : 'chevron-down'} size="16"></sh-icon></button>
            ${this.open ? html`<div class="in">
                <button class="item on" role="switch" data-key="on" aria-checked=${s.on} @click=${() => setMouse3d({on: !s.on})}><span class="grow">${t('mouse3d.on')}</span><span class="switch" aria-hidden="true"></span></button>
                ${there ? nothing : html`<p>${t('mouse3d.away')}</p>`}
                ${s.on ? html`
                    <h4>${t('mouse3d.speed')}</h4>
                    <div class="line"><input type="range" data-key="speed" min=${SPEED.min} max=${SPEED.max} step="0.05" .value=${String(s.speed)} aria-label=${t('mouse3d.speed')}
                        @input=${(e: Event) => setMouse3d({speed: Number((e.target as HTMLInputElement).value)})}><span class="value num">${Math.round(s.speed * 100)} %</span></div>
                    <h4>${t('mouse3d.moves')}</h4>
                    <div class="seg fill" role="radiogroup" data-key="moves" aria-label=${t('mouse3d.moves')}>${(['house', 'camera'] as const).map(x => html`<button role="radio" data-value=${x} aria-checked=${s.moves === x}
                        @click=${() => setMouse3d({moves: x})}>${t(`mouse3d.moves.${x}`)}</button>`)}</div>
                    <h4>${t('mouse3d.reverse')}</h4>
                    <div class="chips" data-key="reverse">${DIRECTIONS.map(d => html`<button class="chip" data-value=${d} aria-pressed=${s.reversed.includes(d)} @click=${() => this.#reverse(d)}>${t(`mouse3d.${d}`)}</button>`)}</div>
                    <h4>${t('mouse3d.buttons')}</h4>
                    ${this.#button(0)}${this.#button(1)}
                    <p>${t('mouse3d.driver')}</p>` : nothing}
            </div>` : nothing}`;
    }
}
customElements.define('sh-mouse3d', Mouse3dOptions);
declare global { interface HTMLElementTagNameMap { 'sh-mouse3d': Mouse3dOptions } }

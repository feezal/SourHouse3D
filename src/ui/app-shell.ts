// The frame: the bar, the tool rail, the two views, the panels beside them and the line below.
import {css, html, nothing} from 'lit';
import type {PropertyValues} from 'lit';
import {registerUiActions} from './actions.ts';
import {Awake, onKeyboard} from './phone.ts';
import {keeper} from '../assistant/keep.ts';
import {Sharing} from '../assistant/share.ts';
import {t} from '../i18n/index.ts';
import {NARROW, PHONE, ShElement, TIGHT, controls, getPrefs, inspectorShown, setPrefs, setSidePanel} from './base.ts';
import {installKeyboard} from './keyboard.ts';
import {installTooltips} from './tooltip.ts';
import './strings.ts';
import './tokens.ts';
import './sign-in.ts';
import './open-house.ts';
import {showBuilt} from './show-built.ts';
import './top-bar.ts';
import './tool-rail.ts';
import './level-bar.ts';
import './kind-strip.ts';
import './status-bar.ts';
import './toasts.ts';
import './welcome.ts';
import './palette.ts';
import './shortcuts.ts';
import './catalog-panel.ts';
import './materials-panel.ts';
import './inspector.ts';
import './assistant-panel.ts';
import {anthropic} from '../assistant/anthropic.ts';
import {Chat} from '../assistant/chat.ts';
import {readSettings} from '../assistant/settings.ts';
import {session, sync} from '../io/index.ts';
import '../plan2d/plan-view.ts';
import '../view3d/house-view.ts';

type Panel = 'catalog' | 'materials' | null;

export class AppShell extends ShElement {
    static override properties = {keyboard: {state: true}, panel: {state: true}, overlay: {state: true}, assistant: {state: true}};
    static override styles = [controls, css`
        :host { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) auto; height: 100vh; height: 100dvh; background: var(--sh-canvas); }
        .main { display: flex; min-height: 0; min-width: 0; }
        .stage { position: relative; flex: 1; min-width: 0; display: flex; }
        sh-plan, sh-view3d { min-width: 0; height: 100%; }
        sh-plan { flex: var(--split) 1 0; }
        sh-view3d { flex: calc(1 - var(--split)) 1 0; }
        .stage[data-layout='2d'] sh-view3d, .stage[data-layout='3d'] sh-plan { display: none; }
        /* alone it takes everything: a flex factor below 1 would leave the rest of the stage empty */
        .stage[data-layout='2d'] sh-plan, .stage[data-layout='3d'] sh-view3d { flex: 1; }
        nav { display: none; }
        @media (max-width: 720px) {
            :host { display: flex; flex-direction: column; background: var(--sh-surface); padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left); box-sizing: border-box; }
            .main { flex: 1; }
            nav { display: flex; flex: none; border-top: 1px solid var(--sh-border); padding-bottom: env(safe-area-inset-bottom); }
            nav button { flex: 1; height: 52px; border: 0; background: none; padding: 0; color: var(--sh-text-muted); font: 500 var(--sh-font-xs) / 1 var(--sh-font); display: flex; flex-direction: column; align-items: center;
                justify-content: center; gap: var(--sh-space-1); position: relative; -webkit-tap-highlight-color: transparent; }
            nav button[aria-selected='true'] { color: var(--sh-primary-text); }
            nav button.new::after { content: ''; position: absolute; top: 7px; left: calc(50% + 11px); width: 7px; height: 7px; border-radius: 50%; background: var(--sh-primary); }
            :host([typing]) nav { display: none; }
            :host([chat]) sh-top-bar, :host([chat]) sh-status-bar, :host([chat]) .main > :not(sh-assistant-panel, .stage), :host([chat]) .stage > :not(sh-toasts) { display: none; }
            /* only its notes are left, over the conversation */
            :host([chat]) .stage { position: absolute; inset: 0; z-index: 14; pointer-events: none; }
            .main { position: relative; }
            sh-catalog-panel, sh-materials-panel { position: absolute; left: var(--sh-rail); top: 0; bottom: 0; z-index: 12; width: calc(100% - var(--sh-rail)); box-shadow: var(--sh-shadow-2); }
            sh-inspector { position: absolute; left: 0; right: 0; bottom: 0; z-index: 14; width: auto; height: 46%; border-left: 0; border-top: 1px solid var(--sh-border);
                border-radius: var(--sh-radius-lg) var(--sh-radius-lg) 0 0; box-shadow: var(--sh-shadow-3); }
        }
        .divider { flex: none; width: 1px; background: var(--sh-border-strong); position: relative; z-index: 3; cursor: col-resize; touch-action: none; }
        .divider::after { content: ''; position: absolute; inset: 0 -5px; }
        .divider:hover, .divider.drag { background: var(--sh-primary); box-shadow: 0 0 0 1px var(--sh-primary); }
    `];
    protected override watch = ['settings', 'prefs', 'tool', 'lang', 'store:doc', 'store:selection'] as const;
    declare panel: Panel;
    declare overlay: 'palette' | 'shortcuts' | null;
    declare assistant: boolean;
    /** kept while the panel is closed: it may be building */
    #chat: Chat | null = null;
    /** how high the page is while a phone's keyboard lies over the rest */
    declare keyboard: {height: number; top: number} | null;
    #awake: Awake | null = null;
    #offPhone: (() => void)[] = [];
    /** something was built that has not been looked at */
    #unseen = false;
    #booted = false;
    #offKeys: (() => void) | null = null;
    #empty = true;
    #dragging = false;
    #onNarrow = () => this.requestUpdate();

    constructor() {
        super();
        this.panel = null;
        this.overlay = null;
        this.assistant = false;
        this.keyboard = null;
    }

    protected override willUpdate(changed: PropertyValues): void {
        super.willUpdate(changed);
        setSidePanel(this.panel !== null || this.assistant);
        if (this.editor && !this.#booted) {
            this.#booted = true;
            const shown = () => this.assistant;
            registerUiActions(this.editor, {
                openPalette: () => (this.overlay = 'palette'), openShortcuts: () => (this.overlay = 'shortcuts'),
                toggleAssistant: () => this.#toggleAssistant(), get assistant() { return shown(); },
            });
            this.#share();
            // a phone is for taking photos and talking about them: it begins with the assistant
            if (PHONE?.matches) this.#toggleAssistant();
            installTooltips();
            this.#offKeys = installKeyboard(this.editor, () => this.#closeOverlay());
            this.#empty = this.#isEmpty();
            // an empty lawn asks for a house: the first drag builds one
            // (after this update: a tool change inside it would ask for the next one at once)
            if (this.#empty && this.editor.tools.has('house')) queueMicrotask(() => this.editor.setTool('house'));
        }
    }
    override connectedCallback(): void {
        super.connectedCallback();
        this.#awake = new Awake();
        this.#offPhone.push(onKeyboard(h => { if (h?.height !== this.keyboard?.height || h?.top !== this.keyboard?.top) this.keyboard = h; }));
        NARROW?.addEventListener('change', this.#onNarrow);
        PHONE?.addEventListener('change', this.#onNarrow);
        TIGHT?.addEventListener('change', this.#onNarrow);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        NARROW?.removeEventListener('change', this.#onNarrow);
        PHONE?.removeEventListener('change', this.#onNarrow);
        TIGHT?.removeEventListener('change', this.#onNarrow);
        this.#offKeys?.();
        this.#awake?.dispose();
        for (const off of this.#offPhone.splice(0)) off();
        this.#chat?.dispose();
        this.#chat = null;
        this.#booted = false;
    }
    protected override changed(e: string): void {
        if (e === 'store:doc') {
            if (this.assistant && PHONE?.matches && !this.#unseen) {
                this.#unseen = true;
                this.requestUpdate();
            }
            // the document changes with every pointer move of a drag; the frame only cares whether there is a house
            const empty = this.#isEmpty();
            if (empty === this.#empty) return;
            this.#empty = empty;
            // a new, empty lawn asks for a house again
            if (empty && this.editor.tool?.id === 'select' && this.editor.tools.has('house')) queueMicrotask(() => this.editor.setTool('house'));
        }
        // only a narrow window cares about the selection: there the inspector comes with it
        if (e === 'store:selection' && !NARROW?.matches) return;
        if (e === 'tool') {
            // the catalogue stays while furnishing; another tool puts it away
            const id = this.editor.tool?.id;
            if (this.panel && id && !['select', 'item', 'paint'].includes(id)) this.panel = null;
            if (id === 'item' && !(this.editor.tool?.options as {type?: string} | undefined)?.type) this.panel = 'catalog';
            if (id === 'paint' && this.panel !== 'materials') this.panel = 'materials';
            // on a phone the catalogue covers the plan: a chosen piece puts it away
            if (id === 'item' && PHONE?.matches) this.panel = null;
        }
        this.requestUpdate();
    }

    readonly #keeper = keeper();
    /** also when the assistant is not opened: what was said on this device shall be found on the others */
    #sharing: Sharing | null = null;
    #share(): Sharing | null {
        const there = sync();
        return this.#sharing ??= there && new Sharing(this.#keeper, there);
    }
    #toggleAssistant(): void {
        if (!this.#chat) {
            const chat = this.#chat = new Chat(this.editor, anthropic(readSettings), (shot, w, h) => this.renderRoot.querySelector('sh-view3d')?.photograph(shot, w, h) ?? Promise.resolve(null), this.#keeper, session(), this.#share());
            // another device's state of the house waits until the answer is done
            const s = session();
            if (s) s.held = () => chat.busy;
            chat.subscribe(() => this.#awake?.want(chat.busy && (PHONE?.matches ?? false)));
            void chat.wake();
        }
        this.assistant = !this.assistant;
        if (!this.assistant) this.#unseen = false;
    }

    #isEmpty(): boolean {
        const d = this.editor.store.doc;
        return [d.walls, d.items, d.roofs, d.zones, d.stairs, d.barriers, d.underlays].every(x => Object.keys(x).length === 0);
    }
    #closeOverlay(): boolean {
        if (this.overlay) {
            this.overlay = null;
            return true;
        }
        // the largest thing on the screen has a key too: with nothing in hand and nothing selected, Esc puts the side panel away
        const id = this.editor.tool?.id;
        if (this.panel && (!id || id === 'select') && this.editor.store.selection.length === 0 && !this.editor.store.busy) {
            this.panel = null;
            return true;
        }
        return false;
    }
    /** the category the catalogue was asked to open at */
    #category = '';
    #setPanel(p: Panel): void {
        if (p !== 'catalog') this.#category = '';
        const was = this.panel;
        this.panel = p;
        // leaving the paint panel puts the brush down; whoever opens a panel has put down what was in hand, or it would go on drawing
        const hand = this.editor.tool?.id ?? 'select', fits = p === 'catalog' ? 'item' : p === 'materials' ? 'paint' : null;
        if (p ? hand !== 'select' && hand !== fits : was === 'materials' && hand === 'paint') this.editor.setTool('select');
    }
    #divide = (e: PointerEvent) => {
        const el = e.currentTarget as HTMLElement;
        if (e.type === 'pointerdown') {
            el.setPointerCapture(e.pointerId);
            this.#dragging = true;
            el.classList.add('drag');
        } else if (e.type === 'pointermove' && this.#dragging) {
            const r = el.parentElement!.getBoundingClientRect();
            const split = Math.min(0.8, Math.max(0.2, (e.clientX - r.left) / r.width));
            el.parentElement!.style.setProperty('--split', String(split));
        } else if (e.type !== 'pointermove' && this.#dragging) {
            this.#dragging = false;
            el.classList.remove('drag');
            setPrefs({split: Number(el.parentElement!.style.getPropertyValue('--split')) || 0.5});
        }
    };

    /** A phone shows one thing at a time. */
    #go(to: 'chat' | '2d' | '3d'): void {
        if ((to === 'chat') !== this.assistant) this.#toggleAssistant();
        if (to !== 'chat') this.editor.set({layout: to});
    }
    #tabs(shown: 'chat' | '2d' | '3d') {
        return html`<nav role="tablist" aria-label=${t('ui.view')}>
            ${([['chat', 'assistant', 'ai.name'], ['3d', 'cube', 'ui.layout.3d'], ['2d', 'plan', 'ui.layout.2d']] as const).map(([id, icon, label]) => html`
                <button role="tab" data-tab=${id} aria-selected=${shown === id} class=${id !== 'chat' && this.#unseen ? 'new' : ''} @click=${() => this.#go(id)}><sh-icon name=${icon} size="24"></sh-icon>${t(label)}</button>`)}</nav>`;
    }

    override render() {
        const {editor} = this;
        if (!editor) return nothing;
        // a phone has no room for two views
        const phone = PHONE?.matches ?? false;
        const layout = phone && editor.settings.layout === 'split' ? '2d' : editor.settings.layout;
        const prefs = getPrefs(), chat = phone && this.assistant;
        this.toggleAttribute('chat', chat);
        this.toggleAttribute('typing', phone && this.keyboard !== null);
        this.style.height = phone && this.keyboard !== null ? `${this.keyboard.height}px` : '';
        this.style.translate = phone && this.keyboard?.top ? `0 ${this.keyboard.top}px` : '';
        return html`
            <sh-top-bar .editor=${editor}></sh-top-bar>
            <div class="lines"><sh-sign-in .editor=${editor}></sh-sign-in><sh-namesakes .editor=${editor}></sh-namesakes></div>
            <div class="main" @sh-panel=${(e: CustomEvent<Panel>) => this.#setPanel(e.detail)} @sh-category=${(e: CustomEvent<string>) => { this.#category = e.detail; this.requestUpdate(); }}>
                <sh-tool-rail .editor=${editor} .panel=${this.panel}></sh-tool-rail>
                ${this.panel === 'catalog' ? html`<sh-catalog-panel .editor=${editor} .start=${this.#category}></sh-catalog-panel>` : nothing}
                ${this.panel === 'materials' ? html`<sh-materials-panel .editor=${editor}></sh-materials-panel>` : nothing}
                <div class="stage" data-layout=${layout} style="--split: ${prefs.split}; --mid: ${layout === 'split' ? prefs.split / 2 : 0.5}; --room: ${layout === 'split' ? prefs.split : 1}">
                    <sh-plan .editor=${editor}></sh-plan>
                    ${layout === 'split' ? html`<div class="divider" role="separator" aria-orientation="vertical" @pointerdown=${this.#divide} @pointermove=${this.#divide}
                        @pointerup=${this.#divide} @pointercancel=${this.#divide}></div>` : nothing}
                    <sh-view3d .editor=${editor}></sh-view3d>
                    <sh-level-bar .editor=${editor}></sh-level-bar>
                    <sh-kind-strip .editor=${editor}></sh-kind-strip>
                    ${this.#empty && !this.panel ? html`<sh-welcome .editor=${editor}></sh-welcome>` : nothing}
                    <sh-toasts .editor=${editor}></sh-toasts>
                </div>
                ${this.assistant && this.#chat ? html`<sh-assistant-panel ?phone=${phone} .editor=${editor} .chat=${this.#chat} @sh-assistant=${() => this.#toggleAssistant()} @sh-show=${(e: CustomEvent<number>) => { this.#go('3d'); showBuilt(editor, e.detail); }}></sh-assistant-panel>` : nothing}
                ${inspectorShown(editor) ? html`<sh-inspector .editor=${editor}></sh-inspector>` : nothing}
            </div>
            <sh-status-bar .editor=${editor}></sh-status-bar>
            ${phone ? this.#tabs(chat ? 'chat' : layout === '3d' ? '3d' : '2d') : nothing}
            ${this.overlay === 'palette' ? html`<sh-palette .editor=${editor} @sh-close=${() => (this.overlay = null)}></sh-palette>` : nothing}
            ${this.overlay === 'shortcuts' ? html`<sh-shortcuts .editor=${editor} @sh-close=${() => (this.overlay = null)}></sh-shortcuts>` : nothing}`;
    }
}
customElements.define('sh-app', AppShell);
declare global { interface HTMLElementTagNameMap { 'sh-app': AppShell } }

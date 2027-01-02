// The rail: few large picture tools; a flyout shows the kinds of one.
import {css, html, nothing} from 'lit';
import {language, t} from '../i18n/index.ts';
import {ShElement, controls, dismissable, shortcutLabel} from './base.ts';
import {RAIL, kindOf, optionsOf} from './rail.ts';
import type {Kind, RailTool} from './rail.ts';
import './icons.ts';

export class ToolRail extends ShElement {
    static override properties = {panel: {}, open: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; flex-direction: column; align-items: center; gap: 2px; width: var(--sh-rail); padding: var(--sh-space-1) 0;
            background: var(--sh-surface); border-right: 1px solid var(--sh-border); position: relative; z-index: 10; --sh-icon-accent: var(--sh-primary); }
        .tool { position: relative; width: 64px; height: 50px; border-radius: var(--sh-radius-md); display: flex; flex-direction: column; align-items: center;
            justify-content: center; gap: 2px; color: var(--sh-text); transition: background var(--sh-duration) var(--sh-ease); flex: none; }
        .tool span { font-size: var(--sh-font-xs); line-height: 1.1; color: var(--sh-text-muted); letter-spacing: -0.01em; text-align: center; max-width: 62px; }
        .tool.two { height: 60px; }
        .tool:hover { background: var(--sh-hover); }
        .tool[aria-pressed='true'] { background: var(--sh-primary-soft); }
        .tool[aria-pressed='true'] span { color: var(--sh-primary-text); font-weight: 500; }
        .sep { width: 28px; height: 1px; background: var(--sh-border); margin: var(--sh-space-1) 0; flex: none; }
        .fly { position: absolute; left: calc(100% + 8px); padding: var(--sh-space-2); width: min-content; min-width: 340px; box-sizing: border-box; overflow-y: auto; --sh-icon-stroke: 1.25; animation: fly var(--sh-duration) var(--sh-ease); }
        @keyframes fly { from { opacity: 0; transform: translateX(-6px); } }
        .fly h4 { margin: var(--sh-space-2) var(--sh-space-1) var(--sh-space-1); font: 500 var(--sh-font-xs) / 1.4 var(--sh-font); color: var(--sh-text-muted); }
        .fly h4:first-child { margin-top: var(--sh-space-1); }
        .kinds { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--sh-space-1); }
        .kind { height: 80px; padding: var(--sh-space-2) 2px var(--sh-space-1); border-radius: var(--sh-radius-md); display: flex; flex-direction: column; align-items: center;
            gap: var(--sh-space-1); font-size: var(--sh-font-xs); line-height: 1.2; text-align: center; color: var(--sh-text);
            border: 1px solid transparent; transition: background var(--sh-duration) var(--sh-ease); }
        .kind:hover { background: var(--sh-hover); }
        .kind[aria-checked='true'] { background: var(--sh-primary-soft); border-color: var(--sh-primary); }
        .kind small { color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
        @media (max-height: 760px) { .tool { height: 46px; } .tool.two { height: 56px; } }
        @media (max-width: 720px) { .tool, .tool.two { width: 44px; height: 40px; } .tool span { display: none; } .fly { width: min(340px, calc(100vw - 64px)); min-width: 0; } .sep { margin: 2px 0; } }
        @media (max-height: 700px) { .tool { height: 40px; } .tool, .tool.two { height: 40px; } .tool span { display: none; } }
    `];
    protected override watch = ['tool', 'settings', 'lang', 'prefs', 'actions'] as const;
    /** the side panel that is open, from the shell */
    declare panel: string | null;
    declare open: string | null;
    #last = new Map<string, Kind>();
    #off: (() => void) | null = null;
    #top = 0;

    constructor() {
        super();
        this.panel = null;
        this.open = null;
    }

    #close = () => {
        this.#off?.();
        this.#off = null;
        this.open = null;
    };
    #setTool(id: string, options: unknown, name: string): void {
        if (!this.editor.tools.has(id)) return this.editor.notify(t('ui.tool.soon', {name}));
        if (this.editor.settings.camera === 'walk') this.editor.set({camera: 'orbit'});
        this.editor.setTool(id, options);
    }
    #press(entry: RailTool, e: Event): void {
        // the next Enter or space belongs to the drawing, not to this button again
        (e.currentTarget as HTMLElement).blur();
        const was = this.open;
        this.#close();
        this.dispatchEvent(new CustomEvent('sh-panel', {detail: entry.panel ?? null, bubbles: true, composed: true}));
        if (entry.panel) return;
        if (!entry.groups) return this.#setTool(entry.tools[0]!, undefined, t(entry.label));
        const kind = this.#last.get(entry.id) ?? entry.groups[0]!.kinds[0]!;
        // a door or a window: as long as nobody chose, the wall one points at says which
        const open = entry.id === 'opening' && !this.#last.has(entry.id);
        if (!this.#active(entry)) this.#setTool(kind.tool, open ? undefined : optionsOf(kind), t(entry.label));
        if (was === entry.id) return;
        this.#top = (e.currentTarget as HTMLElement).offsetTop;
        this.open = entry.id;
        this.#off = dismissable(this, this.#close);
    }
    #pick(entry: RailTool, kind: Kind): void {
        if (kind.opens) {
            this.#close();
            this.dispatchEvent(new CustomEvent('sh-panel', {detail: kind.opens, bubbles: true, composed: true}));
            return;
        }
        if (kind.category) {
            // not a tool of its own: the catalogue, opened where these things are
            this.#close();
            this.dispatchEvent(new CustomEvent('sh-panel', {detail: 'catalog', bubbles: true, composed: true}));
            this.dispatchEvent(new CustomEvent('sh-category', {detail: kind.category, bubbles: true, composed: true}));
            return;
        }
        this.#last.set(entry.id, kind);
        this.#setTool(kind.tool, optionsOf(kind), t(kind.label));
        this.#close();
        (this.shadowRoot?.activeElement as HTMLElement | null)?.blur();
    }
    #active(entry: RailTool): boolean {
        if (entry.panel) return this.panel === entry.panel;
        // whoever walks holds no tool
        if (this.panel || this.editor.settings.camera === 'walk') return false;
        return entry.tools.includes(this.editor.tool?.id ?? '');
    }
    #current(entry: RailTool): Kind | undefined {
        const tool = this.editor.tool as ({id: string; options?: unknown} | null);
        if (!tool || !entry.tools.includes(tool.id)) return this.#last.get(entry.id);
        const last = this.#last.get(entry.id);
        if (entry.id === 'opening' && tool.options === undefined) return last;
        return tool.options === undefined && last?.tool === tool.id ? last : kindOf(entry, tool.id, tool.options);
    }
    #flyTop(entry: RailTool): number {
        const rows = entry.groups!.reduce((n, g) => n + Math.ceil(g.kinds.length / 4), 0);
        const height = rows * 84 + entry.groups!.length * 30 + 16;
        return Math.max(4, Math.min(this.#top - 8, this.offsetHeight - height - 8));
    }

    override render() {
        const lang = language();
        const open = RAIL.find(x => x.id === this.open);
        const current = open ? this.#current(open) ?? (open.id === 'opening' ? undefined : open.groups![0]!.kinds[0]!) : undefined;
        const cm = (m: number) => (m * 100).toLocaleString(lang, {maximumFractionDigits: 1});
        return html`
            ${RAIL.map((entry, i) => {
                const key = shortcutLabel(this.editor.actions.get(entry.action)?.shortcut, lang);
                return html`${i === 1 || i === 7 ? html`<span class="sep"></span>` : nothing}
                    <button class="tool ${entry.short ? 'two' : ''}" data-tool=${entry.id} aria-pressed=${this.#active(entry)}
                        aria-haspopup=${entry.groups ? 'true' : nothing} aria-label=${t(entry.label)} data-tip="${t(entry.label)}${key ? `  ${key}` : ''}" data-tip-side="right" aria-expanded=${this.open === entry.id || (!!entry.panel && this.panel === entry.panel)} @click=${(e: Event) => this.#press(entry, e)}>
                        <sh-icon name=${entry.icon} size="26"></sh-icon><span>${t(entry.short ?? entry.label)}</span>
                    </button>`;
            })}
            ${open ? html`<div class="fly card" style="top: ${this.#flyTop(open)}px; max-height: calc(100% - ${this.#flyTop(open) + 4}px)" role="radiogroup" aria-label=${t(open.label)}>
                ${open.groups!.map(g => html`<h4>${t(g.label)}</h4><div class="kinds">
                    ${g.kinds.map(kind => html`<button class="kind" role="radio" data-kind=${kind.id} data-tip=${kind.about ? t(kind.about) : nothing} aria-checked=${current?.id === kind.id} @click=${() => this.#pick(open, kind)}>
                        <sh-icon name=${kind.icon} size="36"></sh-icon>
                        <span>${t(kind.label)}${kind.metres ? html`<br><small class="num">${cm(kind.metres)} cm</small>` : nothing}</span>
                    </button>`)}</div>`)}
            </div>` : nothing}`;
    }
}
customElements.define('sh-tool-rail', ToolRail);
declare global { interface HTMLElementTagNameMap { 'sh-tool-rail': ToolRail } }

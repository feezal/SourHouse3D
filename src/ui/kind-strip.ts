// The kinds of the tool in hand as a strip of pictures over the views: whoever took the door tool by its key sees what
// the key runs through, and may click instead. Only for tools whose kinds are many and are met by key (doors, stairs).
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {ShElement, controls} from './base.ts';
import {RAIL, kindOf, optionsOf} from './rail.ts';
import './icons.ts';

const WITH_STRIP = ['opening', 'stair'];

export class KindStrip extends ShElement {
    static override styles = [controls, css`
        :host { position: absolute; left: 50%; top: var(--sh-space-3); transform: translateX(-50%); z-index: 6; max-width: calc(100% - 168px); }
        :host([hidden]) { display: none; }
        .strip { display: flex; align-items: center; gap: 1px; padding: 3px; background: var(--sh-glass); backdrop-filter: blur(12px); border: 1px solid var(--sh-border);
            border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-1); overflow-x: auto; scrollbar-width: none; --sh-icon-accent: var(--sh-primary); --sh-icon-stroke: 1.3;
            animation: pop var(--sh-duration) var(--sh-ease); }
        .strip::-webkit-scrollbar { display: none; }
        button { flex: none; width: 38px; height: 38px; border-radius: var(--sh-radius-md); display: grid; place-items: center; border: 1px solid transparent; color: var(--sh-text); }
        button:hover { background: var(--sh-hover); }
        button[aria-checked='true'] { background: var(--sh-primary-soft); border-color: var(--sh-primary); }
        @media (max-width: 720px) and (pointer: coarse) { button { width: var(--sh-control-lg); height: var(--sh-control-lg); } }
        .sep { flex: none; width: 1px; height: 22px; background: var(--sh-border); margin: 0 3px; }
        .name { flex: none; padding: 0 var(--sh-space-3) 0 var(--sh-space-2); font-size: var(--sh-font-sm); color: var(--sh-text-muted); white-space: nowrap; min-width: 96px; }
        .name kbd { margin-left: var(--sh-space-2); }
    `];
    protected override watch = ['tool', 'lang', 'settings'] as const;

    override render() {
        const tool = this.editor.tool as {id: string; options?: unknown; now?: unknown} | null;
        const entry = tool && this.editor.settings.camera !== 'walk' ? RAIL.find(x => WITH_STRIP.includes(x.id) && x.tools.includes(tool.id)) : undefined;
        this.toggleAttribute('hidden', !entry);
        if (!entry || !tool) return nothing;
        // without options the tool decides by itself (a door on an inner wall, a window on an outer one) and says what it would set down now
        const options = tool.now ?? tool.options, current = options === undefined ? undefined : kindOf(entry, tool.id, options);
        const key = this.editor.actions.get(entry.action)?.shortcut;
        return html`<div class="strip" role="radiogroup" aria-label=${t(entry.label)}>
            ${entry.groups!.map((g, i) => html`${i ? html`<span class="sep"></span>` : nothing}
                ${g.kinds.filter(k => !k.category).map(kind => html`<button role="radio" data-kind=${kind.id} aria-checked=${current?.id === kind.id}
                    aria-label=${t(kind.label)} data-tip="${t(kind.label)}${kind.about ? `: ${t(kind.about)}` : ''}" @click=${(e: Event) => {
                        // the next key belongs to the drawing again
                        (e.currentTarget as HTMLElement).blur();
                        this.editor.setTool(kind.tool, optionsOf(kind));
                    }}><sh-icon name=${kind.icon} size="28"></sh-icon></button>`)}`)}
            <span class="name" id="kind-name">${current ? t(current.label) : t(entry.label)}${key ? html`<kbd>${key}</kbd>` : nothing}</span>
        </div>`;
    }
}
customElements.define('sh-kind-strip', KindStrip);
declare global { interface HTMLElementTagNameMap { 'sh-kind-strip': KindStrip } }

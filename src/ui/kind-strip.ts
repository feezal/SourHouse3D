// The kinds of the tool in hand as a strip of pictures over the views: whoever took the door tool by its key sees what
// the key runs through, and may click instead. Only for tools whose kinds are many and are met by key (doors, stairs).
import {css, html, nothing} from 'lit';
import {t} from '../i18n/index.ts';
import {ShElement, controls} from './base.ts';
import {LineTool} from '../tools/line.ts';
import {RAIL, kindOf, optionsOf} from './rail.ts';
import './icons.ts';

const WITH_STRIP = ['opening', 'stair', 'line'];

export class KindStrip extends ShElement {
    static override styles = [controls, css`
        :host { position: absolute; left: 50%; top: var(--sh-space-3); transform: translateX(-50%); z-index: 6; max-width: calc(100% - 168px); }
        :host([hidden]) { display: none; }
        .strip { display: flex; align-items: center; gap: 1px; padding: 3px; background: var(--sh-glass); backdrop-filter: blur(12px); border: 1px solid var(--sh-border);
            border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-1); overflow-x: auto; scrollbar-width: none; --sh-icon-accent: var(--sh-primary); --sh-icon-stroke: 1.3;
            animation: pop var(--sh-duration) var(--sh-ease); }
        .strip::-webkit-scrollbar { display: none; }
        /* on a phone not all of them fit: the edge where it goes on fades */
        :host([more~='right']) .strip { mask-image: linear-gradient(to left, transparent, #000 36px); }
        :host([more~='left']) .strip { mask-image: linear-gradient(to right, transparent, #000 36px); }
        :host([more='left right']) .strip { mask-image: linear-gradient(to right, transparent, #000 36px, #000 calc(100% - 36px), transparent); }
        button { flex: none; width: 38px; height: 38px; border-radius: var(--sh-radius-md); display: grid; place-items: center; border: 1px solid transparent; color: var(--sh-text); }
        button:hover { background: var(--sh-hover); }
        button[aria-checked='true'] { background: var(--sh-primary-soft); border-color: var(--sh-primary); }
        @media (max-width: 720px) and (pointer: coarse) { button { width: var(--sh-control-lg); height: var(--sh-control-lg); } }
        .word { width: auto; padding: 0 var(--sh-space-3); font-size: var(--sh-font-sm); white-space: nowrap; }
        /* beside the rail and the storey bar there is no room for words on a phone: while one draws they stand below, where the thumb is */
        @media (max-width: 720px) {
            :host([laying]) { top: auto; bottom: 84px; max-width: calc(100% - var(--sh-space-4)); width: max-content; }
            :host([laying]) .strip { flex-wrap: wrap; justify-content: center; }
            :host([laying]) .name, :host([laying]) .sep { display: none; }
        }
        .word[disabled] { opacity: 0.4; }
        .sep { flex: none; width: 1px; height: 22px; background: var(--sh-border); margin: 0 3px; }
        .name { flex: none; padding: 0 var(--sh-space-3) 0 var(--sh-space-2); font-size: var(--sh-font-sm); color: var(--sh-text-muted); white-space: nowrap; min-width: 96px; }
        .name kbd { margin-left: var(--sh-space-2); }
        /* where there is room for it the name stays in sight, and the pictures go on under it */
        @media (min-width: 721px) {
            :host([more]) .name { position: sticky; right: -3px; line-height: 38px; background: var(--sh-surface); box-shadow: -8px 0 10px var(--sh-surface); }
            :host([more='right']) .strip { mask-image: none; }
            :host([more='left right']) .strip { mask-image: linear-gradient(to right, transparent, #000 36px); }
        }
    `];
    protected override watch = ['tool', 'lang', 'settings'] as const;

    #edges(): void {
        const s = this.renderRoot.querySelector('.strip');
        const more = s ? [s.scrollLeft > 4 ? 'left' : '', s.scrollWidth - s.clientWidth - s.scrollLeft > 4 ? 'right' : ''].filter(Boolean).join(' ') : '';
        if (more) this.setAttribute('more', more);
        else this.removeAttribute('more');
    }
    protected override updated(): void { this.#edges(); }

    override render() {
        const tool = this.editor.tool as {id: string; options?: unknown; now?: unknown} | null;
        const entry = tool && this.editor.settings.camera !== 'walk' ? RAIL.find(x => WITH_STRIP.includes(x.id) && x.tools.includes(tool.id)) : undefined;
        this.toggleAttribute('hidden', !entry);
        if (!entry || !tool) {
            this.removeAttribute('laying');
            return nothing;
        }
        // without options the tool decides by itself (a door on an inner wall, a window on an outer one) and says what it would set down now
        const options = tool.now ?? tool.options, current = options === undefined ? undefined : kindOf(entry, tool.id, options);
        const key = this.editor.actions.get(entry.action)?.shortcut;
        const line = tool instanceof LineTool ? tool : undefined;
        this.toggleAttribute('laying', !!line?.drawing);
        return html`<div class="strip" role="radiogroup" aria-label=${t(entry.label)} @scroll=${() => this.#edges()}>
            ${line?.drawing ? nothing : entry.groups!.map((g, i) => html`${i ? html`<span class="sep"></span>` : nothing}
                ${g.kinds.filter(k => !k.category && !k.opens).map(kind => html`<button role="radio" data-kind=${kind.id} aria-checked=${current?.id === kind.id}
                    aria-label=${t(kind.label)} data-tip="${t(kind.label)}${kind.about ? `: ${t(kind.about)}` : ''}" @click=${(e: Event) => {
                        // the next key belongs to the drawing again
                        (e.currentTarget as HTMLElement).blur();
                        this.editor.setTool(kind.tool, optionsOf(kind));
                    }}><sh-icon name=${kind.icon} size="28"></sh-icon></button>`)}`)}
            <span class="name" id="kind-name">${current ? t(current.label) : t(entry.label)}${key && !line?.drawing ? html`<kbd>${key}</kbd>` : nothing}</span>${line ? this.#laying(line) : nothing}
        </div>`;
    }

    /** While a line is laid: on the wall or in it, through what is in the way, a point back, done. All of it has a key as well; a finger has none. */
    #laying(tool: LineTool) {
        const press = (f: () => void) => (e: Event) => {
            (e.currentTarget as HTMLElement).blur();
            f();
        }, word = (id: string, f: () => void, tip = '') => html`<button class="word" data-act=${id} data-tip=${tip || nothing} @click=${press(f)}>${t(`tool.line.${id}`)}</button>`;
        return html`${tool.laid ? html`<span class="sep"></span>${(['on', 'in'] as const).map(l => html`<button class="word" role="radio" data-laid=${l} aria-checked=${tool.laid === l} data-tip="${t(`tool.line.${l}`)} (I)" @click=${press(() => tool.setLaid(l))}>${t(`tool.line.${l}`)}</button>`)}` : nothing}
            ${tool.drawing ? html`<span class="sep"></span>${tool.canGoThrough ? word('through', () => tool.through(), t('tool.line.through.about')) : nothing}${word('back', () => tool.back(), 'Esc')}${word('done', () => tool.finish(), 'Enter')}` : nothing}`;
    }
}
customElements.define('sh-kind-strip', KindStrip);
declare global { interface HTMLElementTagNameMap { 'sh-kind-strip': KindStrip } }

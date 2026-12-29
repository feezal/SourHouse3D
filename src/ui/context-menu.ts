// The menu on right click: one element for the views, the lists and the dialogs. What stands in it comes from menus.ts.
import {css, html, nothing} from 'lit';
import {LitElement} from 'lit';
import type {Editor} from '../app/editor.ts';
import {language, t} from '../i18n/index.ts';
import {controls, shortcutLabel} from './base.ts';
import {deepActive, isMenuKey} from './keyboard.ts';
import type {Menu, MenuEntry} from './menus.ts';
import './icons.ts';

export interface MenuPlace {
    x: number;
    y: number;
    /** opened with a key: the first entry is lit at once */
    keyboard?: boolean;
    /** a dialog that lies over everything takes the menu into itself: outside of it nothing can be pressed */
    inside?: ParentNode & Node;
}
const EDGE = 8;
let open: ContextMenu | null = null;

export const closeMenu = (): void => open?.close();

/** `make` is asked again whenever the house changes; null from it closes the menu. */
export function openMenu(editor: Editor, make: () => Menu | null, place: MenuPlace): void {
    closeMenu();
    const menu = make();
    if (!menu?.groups.length) return;
    (place.inside ?? document.body).append(open = Object.assign(new ContextMenu(), {editor, make, menu, place}));
}
/** For a list: `@contextmenu` of its rows. A finger held on a row drags or scrolls it and gets no menu; what is typed in keeps the browser's own.
 *  `take`: what a click on the row does; as in the views, what is pointed at is taken first. */
export function rowMenu(editor: Editor, make: () => Menu | null, e: MouseEvent, inside?: MenuPlace['inside'], take?: () => void): void {
    if ((e as PointerEvent).pointerType === 'touch' || e.composedPath()[0] instanceof HTMLInputElement) return;
    e.preventDefault();
    e.stopPropagation();
    const keyboard = !e.isTrusted || (e.button !== 2 && !e.ctrlKey), r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // the row may go away with what is taken
    take?.();
    openMenu(editor, make, {...(keyboard ? {x: r.left + Math.min(24, r.width / 2), y: r.bottom - 4, keyboard} : {x: e.clientX, y: e.clientY}), ...(inside ? {inside} : {})});
}

export class ContextMenu extends LitElement {
    static override properties = {menu: {state: true}, cursor: {state: true}};
    static override styles = [controls, css`
        :host { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; background: none; overflow: visible; outline: none; }
        .menu { position: static; min-width: 216px; max-width: min(340px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow-y: auto; scrollbar-width: thin; user-select: none; }
        .menu:focus-visible, .item:focus-visible { box-shadow: none; }
        .menu .item { height: 30px; }
        .menu .item:hover:not(:disabled) { background: none; }
        .menu .item.cursor:not(:disabled) { background: var(--sh-hover); }
        .item sh-icon { color: var(--sh-text-muted); --sh-icon-accent: var(--sh-primary); }
        .item .grow { overflow: hidden; text-overflow: ellipsis; }
        .item .note { color: var(--sh-text-muted); overflow: hidden; text-overflow: ellipsis; max-width: 120px; }
        .item kbd { margin-left: var(--sh-space-3); }
        .item .none { width: 18px; flex: none; }
        .title { padding: var(--sh-space-1) var(--sh-space-2); font-weight: 600; font-size: var(--sh-font-sm); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .menu .item.danger, .menu .item.danger sh-icon { color: var(--sh-danger); }
        .row { display: flex; }
        .menu .row .item { width: 30px; padding: 0; justify-content: center; }
        .menu .row .item sh-icon { color: var(--sh-text); }
    `];
    declare editor: Editor;
    declare menu: Menu;
    declare cursor: number;
    make: () => Menu | null = () => null;
    place: MenuPlace = {x: 0, y: 0};
    #offs: (() => void)[] = [];
    #before: Element | null = null;

    constructor() {
        super();
        this.menu = {title: '', groups: []};
        this.cursor = -1;
    }

    override connectedCallback(): void {
        super.connectedCallback();
        this.popover = 'manual';
        this.#before = deepActive();
        const {store} = this.editor, chosen = JSON.stringify(store.selection), settings = this.editor.settings, close = () => this.close();
        const on = (type: string, fn: (e: Event) => void) => {
            window.addEventListener(type, fn, {capture: true, passive: false});
            this.#offs.push(() => window.removeEventListener(type, fn, {capture: true}));
        };
        const mine = (e: Event) => e.composedPath().includes(this);
        on('pointerdown', e => {
            if (mine(e)) return;
            // the click that puts the menu away does nothing else to the house
            const eaten = ((e as PointerEvent).button === 0 && e.composedPath().some(x => x instanceof HTMLElement && (x.localName === 'sh-plan' || x.localName === 'sh-view3d')))
                // … nor to the dialog it lies in, which a press beside it closes
                || e.composedPath()[0] === this.place.inside;
            if (eaten) e.stopPropagation();
            this.close(eaten);
        });
        // some systems ask when the button goes down, some when it comes up, and then the menu lies there already
        on('contextmenu', e => {
            e.preventDefault();
            e.stopPropagation();
        });
        on('wheel', e => mine(e) || this.close());
        on('keydown', e => this.#key(e as KeyboardEvent));
        window.addEventListener('resize', close);
        window.addEventListener('blur', close);
        this.#offs.push(
            () => window.removeEventListener('resize', close), () => window.removeEventListener('blur', close),
            // another view, storey or tool, or something else selected: it is no longer about what it was opened on
            this.editor.subscribe(e => (e === 'tool' || e === 'camera' || (e === 'settings' && this.editor.settings !== settings)) && this.close()),
            store.subscribe(e => {
                if (e === 'level' || (e === 'selection' && JSON.stringify(store.selection) !== chosen)) return this.close();
                if (e !== 'doc') return;
                const now = this.make();
                if (now?.groups.length) this.menu = now;
                else this.close();
            }),
        );
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#offs.splice(0)) off();
        if (open === this) open = null;
    }
    protected override firstUpdated(): void {
        this.showPopover();
        const {x, y, keyboard} = this.place, w = this.offsetWidth, h = this.offsetHeight;
        // beside the pointer, on the other side where there is no room, and in any case inside the window
        const left = x + w > innerWidth - EDGE ? x - w : x, top = y + h > innerHeight - EDGE ? (y - h >= EDGE ? y - h : innerHeight - EDGE - h) : y;
        this.style.left = `${Math.max(EDGE, Math.min(left, innerWidth - EDGE - w))}px`;
        this.style.top = `${Math.max(EDGE, top)}px`;
        if (keyboard) this.#go(1);
        else this.renderRoot.querySelector<HTMLElement>('.menu')!.focus({preventScroll: true});
    }

    /** `back`: the focus goes to where it was; not after a press somewhere else, which takes it there. */
    close(back = true): void {
        if (!this.isConnected) return;
        this.remove();
        if (back && this.#before instanceof HTMLElement && this.#before.isConnected && this.#before !== document.body) this.#before.focus({preventScroll: true});
    }
    get #entries(): MenuEntry[] {
        return this.menu.groups.flatMap(g => g.entries);
    }
    #go(by: 1 | -1, from = this.cursor): void {
        const all = this.#entries, n = all.length;
        let i = from < 0 && by < 0 ? n : from;
        for (let k = 0; k < n; k++) {
            i = (i + by + n) % n;
            if (!all[i]!.disabled) break;
        }
        this.cursor = i;
        void this.updateComplete.then(() => this.renderRoot.querySelector<HTMLElement>('.cursor')?.focus());
    }
    #run(x: MenuEntry | undefined): void {
        if (!x || x.disabled) return;
        this.close();
        x.run();
    }
    /** While it is open every key is the menu's: Delete must not reach the house behind it. */
    #key(e: KeyboardEvent): void {
        // whoever knows the shortcut that stands in it may press it
        if ((e.ctrlKey || e.metaKey || e.altKey) && !['Control', 'Meta', 'Alt', 'Escape'].includes(e.key)) return this.close();
        e.stopImmediatePropagation();
        e.preventDefault();
        if (e.repeat && isMenuKey(e)) return;
        if (e.key === 'Escape' || e.key === 'Tab' || isMenuKey(e)) this.close();
        else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') this.#go(1);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') this.#go(-1);
        else if (e.key === 'Home') this.#go(1, -1);
        else if (e.key === 'End') this.#go(-1, -1);
        else if (e.key === 'Enter' || e.key === ' ') this.#run(this.#entries[this.cursor]);
    }

    override render() {
        const lang = language();
        let i = -1;
        const item = (x: MenuEntry, row: boolean) => {
            const at = ++i, on = x.checked;
            return html`<button class="item ${at === this.cursor ? 'cursor' : ''} ${x.danger ? 'danger' : ''}" role=${on === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked=${on ?? nothing}
                tabindex="-1" data-entry=${x.id} ?disabled=${x.disabled} aria-label=${row ? x.label : nothing} title=${row ? x.label : nothing}
                @pointermove=${() => { if (this.cursor !== at) this.cursor = at; }} @click=${() => this.#run(x)}>
                ${x.icon ? html`<sh-icon name=${x.icon} size="18"></sh-icon>` : html`<span class="none"></span>`}
                ${row ? nothing : html`<span class="grow">${x.label}</span>${x.note ? html`<span class="note">${x.note}</span>` : nothing}
                    ${on ? html`<sh-icon name="check" size="16"></sh-icon>` : nothing}${x.shortcut ? html`<kbd aria-hidden="true">${shortcutLabel(x.shortcut, lang)}</kbd>` : nothing}`}
            </button>`;
        };
        const {title, groups} = this.menu;
        return html`<div class="menu" role="menu" tabindex="-1" aria-label=${t('ui.menu.of', {name: title})} @pointerleave=${() => (this.cursor = -1)}>
            ${title ? html`<div class="title" role="presentation">${title}</div>` : nothing}
            ${groups.map((g, k) => html`${k ? html`<hr role="separator">` : nothing}
                <div role="group" aria-label=${g.head ?? nothing}>${g.head ? html`<div class="head" role="presentation">${g.head}</div>` : nothing}
                    ${g.row ? html`<div class="row" role="presentation">${g.entries.map(x => item(x, true))}</div>` : g.entries.map(x => item(x, false))}</div>`)}
        </div>`;
    }
}
customElements.define('sh-context-menu', ContextMenu);
declare global { interface HTMLElementTagNameMap { 'sh-context-menu': ContextMenu } }

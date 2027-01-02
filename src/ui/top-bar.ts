// The bar at the top: the house's name, undo, the layout, and the few menus.
import {css, html, nothing} from 'lit';
import {language, t} from '../i18n/index.ts';
import {NARROW, PHONE, ShElement, TOUCH, controls, dismissable, getPrefs, inspectorShown, setPrefs, shortcutLabel} from './base.ts';
import type {LengthUnit} from './parse.ts';
import {LICENCES, SOURCE, VERSION} from '../app/version.ts';
import {mascot} from './mascot.ts';
import {hasOwnPictures} from '../catalog/hang.ts';
import {session, sync} from '../io/index.ts';
import {knownServer, onServer} from '../io/server.ts';
import {leave} from './sign-in.ts';
import {ICONS} from './icons.ts';
import '../assistant/strings.ts';
import './open-house.ts';
import './mouse3d.ts';
import './view-options.ts';

let ruler: CanvasRenderingContext2D | null = null;
/** How wide the house's name is, so its field is as long as the name. */
function textWidth(text: string): number {
    ruler ??= document.createElement('canvas').getContext('2d');
    if (!ruler) return text.length * 8;
    ruler.font = `600 14px ${getComputedStyle(document.documentElement).getPropertyValue('--sh-font') || 'sans-serif'}`;
    // on a phone fields are 16 px high, see base.ts
    return Math.ceil(ruler.measureText(text).width * (PHONE?.matches ? 16 / 14 : 1));
}

const FILE_ICONS: Record<string, string> = {
    'file.new': 'plus', 'file.open': 'folder', 'file.projects': 'house', 'file.save': 'download', 'file.saveAs': 'download', 'file.duplicate': 'copy',
    'file.demo': 'house', 'file.share': 'share', 'file.import.sh3d': 'folder', 'file.export.feezal': 'cube', 'file.export.glb': 'cube', 'file.export.svg': 'plan', 'file.export.png': 'plan', 'file.print.quantities': 'list',
};

type Menu = 'view' | 'share' | 'more' | null;
/** the parts of a phone's menu, one open at a time */
type Part = 'house' | 'file' | 'view' | 'settings' | null;
const OF_HOUSE = ['file.projects', 'file.new', 'file.duplicate', 'file.demo'];

export class TopBar extends ShElement {
    static override properties = {menu: {state: true}, group: {state: true}};
    static override styles = [controls, css`
        :host { display: flex; align-items: center; gap: var(--sh-space-1); height: var(--sh-bar); padding: 0 var(--sh-space-2) 0 0;
            background: var(--sh-surface); border-bottom: 1px solid var(--sh-border); position: relative; z-index: 20; }
        .brand { width: var(--sh-rail); height: 100%; display: grid; place-items: center; flex: none; color: var(--sh-text); --sh-icon-accent: var(--sh-primary); }
        input.name { font: 600 var(--sh-font-lg) / 1 var(--sh-font); height: var(--sh-control-md); padding: 0 var(--sh-space-2); border: 1px solid transparent;
            border-radius: var(--sh-radius-md); background: none; color: var(--sh-text); min-width: 60px; max-width: 280px; }
        input.name:hover { background: var(--sh-hover); border-color: transparent; }
        input.name:focus { background: var(--sh-surface); border-color: var(--sh-primary); box-shadow: none; }
        .save { width: 16px; height: 16px; flex: none; display: grid; place-items: center; }
        .save::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--sh-success); opacity: 0.8; transition: background 200ms; }
        .save.unsaved::before, .save.saving::before, .save.sending::before { background: var(--sh-text-muted); animation: breathe 1s ease-in-out infinite alternate; }
        .save.out::before, .save.offline::before { background: var(--sh-warn); opacity: 1; }
        .save.error::before, .save.refused::before { background: var(--sh-danger); opacity: 1; }
        @keyframes breathe { to { opacity: 0.25; } }
        .switch { width: 28px; height: 16px; border-radius: 8px; background: var(--sh-border-strong); position: relative; flex: none; transition: background var(--sh-duration) var(--sh-ease); }
        .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: var(--sh-surface); transition: transform var(--sh-duration) var(--sh-ease); }
        [aria-checked='true'] > .switch { background: var(--sh-primary-fill); }
        [aria-checked='true'] > .switch::after { transform: translateX(12px); }
        .menu .item[role='menuitemcheckbox'][aria-checked='true'] { color: var(--sh-text); }
        .sep { width: 1px; height: 20px; background: var(--sh-border); margin: 0 var(--sh-space-2); flex: none; }
        .grow { flex: 1; }
        .mid { position: absolute; left: 50%; transform: translateX(-50%); }
        .search { gap: var(--sh-space-2); padding: 0 var(--sh-space-2) 0 var(--sh-space-3); color: var(--sh-text-muted); border: 1px solid var(--sh-border); }
        .search span { margin-right: var(--sh-space-4); }
        .anchor { position: relative; }
        .menu { top: calc(100% + 6px); right: 0; }
        .menu .note { max-width: 260px; padding: 0 var(--sh-space-2) var(--sh-space-2); color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.4; }
        .menu .row { display: flex; padding: var(--sh-space-1) var(--sh-space-2); }
        .state { margin: 0; padding: 0 var(--sh-space-3) var(--sh-space-2); max-width: 240px; color: var(--sh-text-muted); font-size: var(--sh-font-sm); line-height: 1.4; }
        .about, .about > div { display: flex; flex-wrap: wrap; gap: 0 var(--sh-space-3); }
        .about { flex-wrap: nowrap; align-items: center; padding: var(--sh-space-2) var(--sh-space-3); color: var(--sh-text-muted); font-size: var(--sh-font-xs); line-height: 1.6; user-select: text; }
        .about a { color: inherit; }
        /* the only place the lemon shows himself in the program: where it says who it is */
        .about .mascot { width: 32px; height: 32px; flex: none; margin-right: calc(-1 * var(--sh-space-1)); }
        @media (max-width: 720px) and (pointer: coarse) { .about { align-items: center; } .about a { display: inline-flex; min-width: var(--sh-control-lg); height: var(--sh-control-lg); align-items: center; } }
        /* what does not fit is scrolled in the menu; a menu that stuck out at the bottom pushed the whole page up */
        .menu.more, .menu.view { max-height: calc(100vh - 64px); overflow-y: auto; }
        .part { font-weight: 600; }
        .within { padding-left: var(--sh-space-3); }
        @media (max-width: 1100px) { .search span, .search kbd { display: none; } .search { padding: 0; border: 0; color: var(--sh-text); } .search sh-icon { --s: 20px !important; }
            .mid .word { display: none; } }
        @media (max-width: 720px) {
            #search, #view, #share, #inspector, .sep, #redo { display: none; }
            .anchor:has(#view), .anchor:has(#share) { display: none; }
            /* the tabs at the bottom do that */
            .mid, #assistant { display: none; }
            .menu.more { position: fixed; top: calc(var(--sh-bar) + env(safe-area-inset-top)); right: 4px; left: auto; width: min(340px, calc(100vw - 8px)); max-height: calc(100dvh - var(--sh-bar) - 64px); }
            input.name { max-width: 210px; height: var(--sh-control-lg); }
            .brand { width: var(--sh-rail); }
        }
    `];
    protected override watch = ['store:history', 'store:doc', 'store:selection', 'settings', 'lang', 'prefs', 'actions'] as const;
    declare menu: Menu;
    declare group: Part;
    #off: (() => void) | null = null;

    constructor() {
        super();
        this.menu = null;
        this.group = 'house';
    }
    /** for the shell's Esc */
    closeMenu(): boolean {
        if (!this.menu) return false;
        this.#toggle(null);
        return true;
    }
    #offSession: (() => void) | undefined;
    #offServer: (() => void) | undefined;
    #offSync: (() => void) | undefined;
    override connectedCallback(): void {
        super.connectedCallback();
        this.#offSync = sync()?.subscribe(() => this.requestUpdate());
        this.#offServer = onServer(() => this.requestUpdate());
        this.#offSession = session()?.subscribe(() => this.requestUpdate());
        NARROW?.addEventListener('change', this.#resized);
        PHONE?.addEventListener('change', this.#resized);
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        this.#offSession?.();
        this.#offServer?.();
        this.#offSync?.();
        NARROW?.removeEventListener('change', this.#resized);
        PHONE?.removeEventListener('change', this.#resized);
    }
    #resized = () => this.requestUpdate();
    #toggle(m: Menu): void {
        this.#off?.();
        this.#off = null;
        this.menu = this.menu === m ? null : m;
        this.group = 'house';
        if (this.menu) this.#off = dismissable(this, () => this.#toggle(null));
    }
    #rename(e: Event): void {
        const input = e.target as HTMLInputElement;
        const name = input.value.trim();
        if (!name) input.value = this.editor.store.doc.name;
        else if (name !== this.editor.store.doc.name) this.editor.store.update(t('ui.project.rename'), d => void (d.name = name));
    }
    #item(id: string, label: string, icon?: string) {
        const a = this.editor.actions.get(id);
        if (!a) return nothing;
        const checked = a.checked?.();
        return html`<button class="item" role=${checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked=${checked ?? nothing}
            ?disabled=${!(a.enabled?.() ?? true)} @click=${() => { this.#toggle(null); this.editor.run(id); }}>
            ${icon ? html`<sh-icon name=${icon}></sh-icon>` : nothing}<span class="grow">${label}</span>
            ${checked ? html`<sh-icon name="check" size="16"></sh-icon>` : a.shortcut && !TOUCH?.matches ? html`<kbd>${shortcutLabel(a.shortcut, language())}</kbd>` : nothing}
        </button>`;
    }

    #part(id: Exclude<Part, null>, icon: string, body: () => unknown) {
        const open = this.group === id;
        return html`<button class="item part" data-part=${id} aria-expanded=${open} @click=${() => (this.group = open ? null : id)}><sh-icon name=${icon}></sh-icon><span class="grow">${t(`ui.menu.${id}`)}</span>
            <sh-icon name=${open ? 'chevron-up' : 'chevron-down'} size="16"></sh-icon></button>${open ? html`<div class="within">${body()}</div>` : nothing}`;
    }

    /** Pictures of one's own are private: that they go along is said where it happens. */
    #pictures() {
        const {store, settings} = this.editor;
        return hasOwnPictures(store.doc) ? html`<button class="item" role="menuitemcheckbox" id="export-pictures" aria-describedby="export-pictures-note" aria-checked=${settings.exportPictures}
            @click=${() => this.editor.set({exportPictures: !settings.exportPictures})}>
            <sh-icon name="photo"></sh-icon><span class="grow">${t('ui.export.pictures')}</span><span class="switch" aria-hidden="true"></span></button>
            <div class="note" id="export-pictures-note">${t(settings.exportPictures ? 'ui.export.pictures.with' : 'ui.export.pictures.without')}</div>` : nothing;
    }

    override render() {
        const {store, settings} = this.editor;
        const lang = language();
        const layouts = [['2d', 'plan'], ['split', 'splitview'], ['3d', 'cube']] as const;
        // whatever the project lane registers, in its order; the exports last
        const all = [...this.editor.actions.values()].filter(a => a.group === 'file');
        const files = [...all.filter(a => !a.id.startsWith('file.export.')), ...all.filter(a => a.id.startsWith('file.export.'))];
        const here = session()?.state ?? 'saved', there = sync()?.state ?? 'none';
        // first whether it is safe here, then whether the other devices can have it
        const state = here !== 'saved' || there === 'none' ? here : there;
        const phone = PHONE?.matches ?? false, user = knownServer()?.user;
        const how = html`
                    <div class="head">${t('ui.theme')}</div>
                    <div class="row"><div class="seg fill" style="flex:1" role="radiogroup" data-key="theme">
                        ${(['light', 'dark', 'auto'] as const).map(x => html`<button role="radio" data-value=${x} aria-checked=${settings.theme === x}
                            @click=${() => this.editor.set({theme: x})}>${t(`ui.theme.${x}`)}</button>`)}</div></div>
                    <div class="head">${t('ui.units')}</div>
                    <div class="row"><div class="seg fill" style="flex:1" role="radiogroup" data-key="unit">
                        ${(['m', 'cm', 'mm'] as LengthUnit[]).map(x => html`<button role="radio" data-value=${x} aria-checked=${getPrefs().unit === x}
                            @click=${() => setPrefs({unit: x})}>${x}</button>`)}</div></div>
                    <div class="head">${t('ui.language')}</div>
                    <div class="row"><div class="seg fill" style="flex:1" role="radiogroup" data-key="language">
                        ${(['de', 'en'] as const).map(x => html`<button role="radio" data-value=${x} aria-checked=${lang === x}
                            @click=${() => this.editor.run(`view.language.${x}`)}>${x === 'de' ? 'Deutsch' : 'English'}</button>`)}</div></div>
                    <sh-mouse3d .editor=${this.editor}></sh-mouse3d>`;
        const shown = phone && settings.layout === 'split' ? '2d' : settings.layout;
        return html`
            <div class="brand" aria-hidden="true"><sh-icon name="house" size="24"></sh-icon></div>
            <input class="name" type="text" spellcheck="false" aria-label=${t('ui.project.rename')} .value=${store.doc.name}
                style="width: ${Math.min(280, textWidth(store.doc.name) + 20)}px" @input=${(e: Event) => { const i = e.target as HTMLInputElement; i.style.width = `${Math.min(280, textWidth(i.value) + 20)}px`; }}
                @change=${this.#rename} @keydown=${(e: KeyboardEvent) => (e.key === 'Enter' || e.key === 'Escape') && (e.target as HTMLInputElement).blur()}>
            <sh-open-house short .editor=${this.editor}></sh-open-house>
            <span class="save ${state}" id="save-state" role="status" data-tip=${t(`ui.save.${state}`)} aria-label=${t(`ui.save.${state}`)}></span>
            <span class="sep"></span>
            <button class="btn" id="undo" data-tip="${t('ui.undo')}${store.undoLabel ? `: ${store.undoLabel}` : ''}  ${shortcutLabel('Ctrl+Z', lang)}"
                aria-label=${t('ui.undo')} ?disabled=${!store.canUndo} @click=${() => store.undo()}><sh-icon name="undo"></sh-icon></button>
            <button class="btn" id="redo" data-tip="${t('ui.redo')}${store.redoLabel ? `: ${store.redoLabel}` : ''}  ${shortcutLabel('Ctrl+Shift+Z', lang)}"
                aria-label=${t('ui.redo')} ?disabled=${!store.canRedo} @click=${() => store.redo()}><sh-icon name="redo"></sh-icon></button>

            <div class="seg mid" role="radiogroup" aria-label=${t('ui.view')}>
                ${layouts.filter(([id]) => !phone || id !== 'split').map(([id, icon]) => html`<button role="radio" data-layout=${id} aria-checked=${shown === id}
                    data-tip=${id === 'split' ? t('ui.layout.split') : `${t(`ui.layout.${id}`)}  ${shortcutLabel('Tab', lang)}`}
                    @click=${() => this.editor.set({layout: id})}><sh-icon name=${icon} size="16"></sh-icon><span class="word">${t(`ui.layout.${id}`)}</span></button>`)}
            </div>

            <span class="grow"></span>
            <button class="btn" id="assistant" data-tip="${t('ai.open')}  ${shortcutLabel('Ctrl+I', lang)}" aria-label=${t('ai.name')} aria-pressed=${this.editor.actions.get('view.assistant')?.checked?.() ?? false}
                @click=${() => this.editor.run('view.assistant')}><sh-icon name="assistant"></sh-icon></button>
            <button class="btn search" id="search" @click=${() => this.editor.run('view.palette')} aria-label=${t('ui.search')}>
                <sh-icon name="search" size="16"></sh-icon><span>${t('ui.search')}</span><kbd>${shortcutLabel('Ctrl+K', lang)}</kbd></button>
            <div class="anchor">
                <button class="btn text" id="view" aria-haspopup="true" aria-expanded=${this.menu === 'view'} @click=${() => this.#toggle('view')}>
                    <sh-icon name="eye"></sh-icon>${t('ui.view')}</button>
                ${this.menu === 'view' ? html`<div class="menu view" style="width: 312px; padding: 0"><sh-view-options .editor=${this.editor}></sh-view-options></div>` : nothing}
            </div>
            ${files.length ? html`<div class="anchor">
                <button class="btn" id="share" data-tip=${t('ui.share')} aria-expanded=${this.menu === 'share'} aria-label=${t('ui.share')} aria-haspopup="true" @click=${() => this.#toggle('share')}>
                    <sh-icon name="folder"></sh-icon></button>
                ${this.menu === 'share' ? html`<div class="menu" role="menu">
                    ${files.map((a, i) => html`${i > 0 && a.id.startsWith('file.export.') !== files[i - 1]!.id.startsWith('file.export.') ? html`<hr>` : nothing}
                        ${this.#item(a.id, t(a.label), FILE_ICONS[a.id] ?? (a.icon && a.icon in ICONS ? a.icon : 'file'))}`)}
                    ${files.some(a => /^file\.export\.(svg|png|pdf)$/.test(a.id)) ? html`<button class="item" role="menuitemcheckbox" id="export-garden" aria-checked=${settings.exportGarden}
                        @click=${() => this.editor.set({exportGarden: !settings.exportGarden})}>
                        <sh-icon name="outside"></sh-icon><span class="grow">${t('ui.export.garden')}</span><span class="switch" aria-hidden="true"></span></button>` : nothing}
                    ${this.#pictures()}
                </div>` : nothing}
            </div>` : nothing}
            <div class="anchor">
                <button class="btn" id="more" data-tip=${t('ui.more')} data-tip-side="end" aria-expanded=${this.menu === 'more'} aria-label=${t('ui.more')} aria-haspopup="true" @click=${() => this.#toggle('more')}>
                    <sh-icon name="more"></sh-icon></button>
                ${this.menu === 'more' ? html`<div class="menu scroll more" role="menu" style="min-width: 248px">
                    ${phone ? html`${this.#item('view.palette', t('ui.search'), 'search')}<hr>
                        ${this.#part('house', 'house', () => OF_HOUSE.map(id => this.#item(id, t(id), FILE_ICONS[id])))}
                        ${this.#part('file', 'folder', () => html`${files.filter(a => !OF_HOUSE.includes(a.id)).map(a => this.#item(a.id, t(a.label), FILE_ICONS[a.id] ?? 'file'))}${this.#pictures()}`)}
                        ${this.#part('view', 'eye', () => html`<sh-view-options .editor=${this.editor} style="padding: var(--sh-space-2)"></sh-view-options>`)}
                        ${this.#part('settings', 'gear', () => how)}` : html`${how}<hr>`}
                    ${this.#item('help.models', t('help.models'), 'assistant')}
                    ${TOUCH?.matches ? nothing : this.#item('help.shortcuts', t('ui.shortcuts'), 'keyboard')}
                    ${user ? html`<hr><div class="head" id="who">${t('sign.who', {name: user.name})}</div>
                        ${there === 'none' ? nothing : html`<p class="state">${t(`ui.save.${state}`)}</p>`}
                        <button class="item" role="menuitem" id="sign-out" @click=${() => { this.#toggle(null); void leave().catch(() => this.editor.notify(t('sign.out.failed'), 'error')); }}><sh-icon name="back"></sh-icon><span class="grow">${t('sign.out')}</span></button>` : nothing}
                    <hr><div class="about" id="about">${mascot}<div><span>SourHouse3D ${VERSION}</span><a href=${LICENCES} target="_blank">${t('ui.licences')}</a>${SOURCE ? html`<a href=${SOURCE} target="_blank" rel="noopener">${t('ui.source')}</a>` : nothing}</div></div>
                </div>` : nothing}
            </div>
            <button class="btn" id="inspector" data-tip="${t('ui.inspector.toggle')}  ${shortcutLabel('Ctrl+.', lang)}" data-tip-side="end" aria-label=${t('ui.inspector.toggle')} aria-pressed=${inspectorShown(this.editor)}
                @click=${() => this.editor.run('view.inspector')}><sh-icon name="panel"></sh-icon></button>`;
    }
}
customElements.define('sh-top-bar', TopBar);
declare global { interface HTMLElementTagNameMap { 'sh-top-bar': TopBar } }

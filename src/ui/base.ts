// What every panel shares: the base element (redraws on editor, store and language events), the control styles
// and the user's own interface preferences.
import {LitElement, css} from 'lit';
import type {PropertyDeclarations, PropertyValues} from 'lit';
import type {Editor, EditorEvent} from '../app/editor.ts';
import type {StoreEvent} from '../model/store.ts';
import {onLanguage} from '../i18n/index.ts';
import type {Finish} from '../model/types.ts';
import type {LengthUnit} from './parse.ts';
import type {Spot} from './spot.ts';
import type {Layout, Sizes} from './dock.ts';
import type {Side} from './widths.ts';
import {MOUSE3D, type Mouse3dSettings} from '../app/mouse3d.ts';

/** The grammar: clickable things tint, selected things are blue, one primary button; focus is always visible. */
export const controls = css`
    :host { box-sizing: border-box; font: 400 var(--sh-font-md) / 1.4 var(--sh-font); color: var(--sh-text); }
    *, *::before, *::after { box-sizing: border-box; }
    button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; }
    button:disabled { cursor: default; }
    :focus { outline: none; }
    :focus-visible { box-shadow: var(--sh-focus); }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--sh-space-2); height: var(--sh-control-md);
        min-width: var(--sh-control-md); padding: 0 var(--sh-space-2); border-radius: var(--sh-radius-md); color: var(--sh-text);
        transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); white-space: nowrap; }
    .btn:hover:not(:disabled) { background: var(--sh-hover); }
    .btn:active:not(:disabled) { background: var(--sh-active); }
    .btn:disabled { opacity: 0.35; }
    .btn[aria-pressed='true'], .btn[aria-checked='true'], .btn.on { background: var(--sh-primary-soft); color: var(--sh-primary-text); }
    .btn.sm { height: var(--sh-control-sm); min-width: var(--sh-control-sm); padding: 0 var(--sh-space-1); border-radius: var(--sh-radius-sm); }
    .btn.text { padding: 0 var(--sh-space-3); }
    .btn.primary { background: var(--sh-primary-fill); color: var(--sh-on-primary); padding: 0 var(--sh-space-4); font-weight: 500; }
    .btn.primary:hover:not(:disabled) { background: var(--sh-primary-fill-hover); }
    .btn.outline { border: 1px solid var(--sh-border-strong); padding: 0 var(--sh-space-3); }
    sh-icon { flex: none; }
    .card { background: var(--sh-surface); border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-2); }
    .menu { position: absolute; z-index: 30; min-width: 208px; padding: var(--sh-space-1); background: var(--sh-surface);
        border: 1px solid var(--sh-border); border-radius: var(--sh-radius-lg); box-shadow: var(--sh-shadow-2);
        animation: pop var(--sh-duration) var(--sh-ease); }
    .menu .item { display: flex; align-items: center; gap: var(--sh-space-2); width: 100%; height: var(--sh-control-md); padding: 0 var(--sh-space-2);
        border-radius: var(--sh-radius-sm); text-align: left; white-space: nowrap; }
    .menu .item:hover:not(:disabled), .menu .item.cursor { background: var(--sh-hover); }
    .menu .item:disabled { opacity: 0.4; }
    .menu .item .grow { flex: 1; }
    .menu .item[aria-checked='true'] { color: var(--sh-primary-text); }
    .menu hr { border: 0; border-top: 1px solid var(--sh-border); margin: var(--sh-space-1) calc(-1 * var(--sh-space-1)); }
    .menu .head { padding: var(--sh-space-2) var(--sh-space-2) var(--sh-space-1); color: var(--sh-text-muted); font-size: var(--sh-font-xs); }
    kbd { font: 500 var(--sh-font-xs) / 1 var(--sh-font); color: var(--sh-text-muted); padding: 3px 5px; border-radius: var(--sh-radius-sm);
        border: 1px solid var(--sh-border); background: var(--sh-surface-sub); white-space: nowrap; }
    .seg { display: inline-flex; padding: 2px; gap: 2px; background: var(--sh-hover); border-radius: var(--sh-radius-md); }
    .seg button { height: 28px; min-width: 28px; padding: 0 var(--sh-space-3); border-radius: 6px; color: var(--sh-text-muted);
        display: inline-flex; align-items: center; justify-content: center; gap: var(--sh-space-1); white-space: nowrap;
        transition: background var(--sh-duration) var(--sh-ease), color var(--sh-duration) var(--sh-ease); }
    .seg button:hover { color: var(--sh-text); }
    .seg button[aria-checked='true'] { background: var(--sh-surface); color: var(--sh-text); box-shadow: var(--sh-shadow-1); }
    .seg.fill { display: flex; }
    .seg.fill button { flex: 1; padding: 0 var(--sh-space-1); }
    .muted { color: var(--sh-text-muted); }
    .num { font-variant-numeric: tabular-nums; }
    input[type='text'], input[type='search'] { font: inherit; color: inherit; height: var(--sh-control-md); width: 100%; padding: 0 var(--sh-space-2);
        background: var(--sh-surface-sub); border: 1px solid transparent; border-radius: var(--sh-radius-md); }
    input[type='text']:hover, input[type='search']:hover { border-color: var(--sh-border-strong); }
    input[type='text']:focus, input[type='search']:focus { border-color: var(--sh-primary); background: var(--sh-surface); box-shadow: none; }
    input::placeholder { color: var(--sh-text-muted); }
    .scroll { overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--sh-border-strong) transparent; }
    /* smaller type in a field makes an iPhone zoom in on it */
    @media (max-width: 720px) and (pointer: coarse) { input, select, textarea { font-size: 16px !important; } }
    /* on a phone everything is for thumbs, and there are no keys to press */
    @media (max-width: 720px) and (pointer: coarse) {
        .btn, .btn.sm { min-height: var(--sh-control-lg); min-width: var(--sh-control-lg); }
        .seg button { height: var(--sh-control-lg); min-width: var(--sh-control-lg); }
        .menu .item { height: var(--sh-touch); font-size: var(--sh-font-lg); }
        input[type='text'], input[type='search'] { height: var(--sh-control-lg); }
        kbd { display: none; }
    }
    @keyframes pop { from { opacity: 0; transform: translateY(-4px); } }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } }
`;

type Watch = EditorEvent | `store:${StoreEvent}` | 'lang' | 'prefs';

/** A Lit element with the editor; it redraws when one of the events it names happens. */
export class ShElement extends LitElement {
    static override properties: PropertyDeclarations = {editor: {attribute: false}};
    declare editor: Editor;
    /** which events redraw this element */
    protected watch: readonly Watch[] = [];
    #off: (() => void)[] = [];

    protected override willUpdate(changed: PropertyValues): void {
        if (changed.has('editor')) this.#subscribe();
    }
    override connectedCallback(): void {
        super.connectedCallback();
        if (this.editor) this.#subscribe();
    }
    override disconnectedCallback(): void {
        super.disconnectedCallback();
        for (const off of this.#off) off();
        this.#off = [];
    }
    /** an event arrived; default: redraw */
    protected changed(_e: Watch): void {
        this.requestUpdate();
    }
    #subscribe(): void {
        for (const off of this.#off) off();
        this.#off = [];
        const w = this.watch;
        if (w.includes('lang')) this.#off.push(onLanguage(() => this.changed('lang')));
        if (w.includes('prefs')) this.#off.push(onPrefs(() => this.changed('prefs')));
        if (!this.editor) return;
        this.#off.push(this.editor.subscribe(e => w.includes(e) && this.changed(e)));
        this.#off.push(this.editor.store.subscribe(e => w.includes(`store:${e}`) && this.changed(`store:${e}`)));
    }
}

/** Window widths at which the frame changes: the inspector comes with the selection; a phone gets one view and a sheet. */
export const NARROW = typeof matchMedia === 'function' ? matchMedia('(max-width: 1180px)') : null;
export const PHONE = typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : null;
/** Where a finger points: other words, and no shortcuts. */
export const TOUCH = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
/**
 * Is it a phone, however it is held? Lying on its side it is wider than the phone's frame, and a narrow window on a desk is no phone: a finger points, and the
 * frame is the phone's or the screen is small. A tablet counts as one only where its window or its screen is as small as that.
 */
export const handheld = (): boolean => !!TOUCH?.matches && (!!PHONE?.matches || Math.min(screen.width, screen.height) <= 720);
/** Now, and whenever it becomes one or is none any more. */
export function onHandheld(fn: (small: boolean) => void): void {
    fn(handheld());
    for (const q of [PHONE, TOUCH]) q?.addEventListener('change', () => fn(handheld()));
}
/** Is the inspector on screen? Asked for, and either there is room or there is something to show. */
/** Below this width there is no room for a side panel, two views and the inspector at once. */
export const TIGHT = typeof matchMedia === 'function' ? matchMedia('(max-width: 1500px)') : null;
let sidePanel = false, insisted = false;
const tellPrefs = (): void => { for (const fn of prefListeners) fn(); };
/** The shell says when other panels take width beside the drawing: on a tight window the inspector then gives its column to the views. */
export function setSidePanel(open: boolean): void {
    if (open === sidePanel) return;
    sidePanel = open;
    insisted = false;
    // whoever draws the inspector's button hears it like a preference; not inside the update that found it out
    queueMicrotask(tellPrefs);
}
/** Asked for although it had made room: then it comes, and the others get narrower. False if that was not why it is away. */
export function insistInspector(): boolean {
    if (!getPrefs().inspector || !sidePanel || insisted || !TIGHT?.matches || PHONE?.matches) return false;
    insisted = true;
    tellPrefs();
    return true;
}
export const inspectorShown = (editor: Editor): boolean =>
    getPrefs().inspector && !(sidePanel && !insisted && TIGHT?.matches) && (!NARROW?.matches || editor.store.selection.length > 0);

/** Calls `close` on a press outside `host`, and on Escape. Returns the remover. */
export function dismissable(host: Element, close: () => void): () => void {
    const down = (e: Event) => {
        if (!e.composedPath().includes(host)) close();
    };
    const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        e.preventDefault();
        close();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    return () => {
        window.removeEventListener('pointerdown', down, true);
        window.removeEventListener('keydown', key, true);
    };
}

/** How this person likes the interface; not part of the house, not part of the editor's settings. */
export interface Prefs {
    unit: LengthUnit;
    inspector: boolean;
    /** share of the plan in the split layout */
    split: number;
    /** of the panels, as far as they were pulled */
    widths: Partial<Record<Side, number>>;
    /** where the panels stand, if they were moved, and how they share that place */
    dock: Layout | null;
    dockSizes: Sizes;
    /** where the storey bar stands, if it was moved, and whether it is folded */
    levelBar: Spot | null;
    levelBarFolded: boolean;
    recentFinishes: Finish[];
    recentItems: string[];
    welcomed: boolean;
    /** read it with `mouse3d()` (ui/mouse3d.ts) */
    mouse3d: Mouse3dSettings;
}
const PREFS_KEY = 'sh.ui';
const DEFAULT_PREFS: Prefs = {unit: 'm', inspector: true, split: 0.5, widths: {}, dock: null, dockSizes: {}, levelBar: null, levelBarFolded: false, recentFinishes: [], recentItems: [], welcomed: false, mouse3d: MOUSE3D};
let prefs: Prefs = {...DEFAULT_PREFS};
try {
    prefs = {...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>)};
} catch { /* a broken or missing store: the defaults */ }
const prefListeners = new Set<() => void>();

export const getPrefs = (): Readonly<Prefs> => prefs;
export function setPrefs(patch: Partial<Prefs>): void {
    prefs = {...prefs, ...patch};
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch { /* private mode */ }
    for (const fn of prefListeners) fn();
}
export function onPrefs(fn: () => void): () => void {
    prefListeners.add(fn);
    return () => prefListeners.delete(fn);
}

export const sameFinish = (a: Finish | undefined, b: Finish | undefined): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function rememberFinish(f: Finish): void {
    setPrefs({recentFinishes: [f, ...prefs.recentFinishes.filter(x => !sameFinish(x, f))].slice(0, 8)});
}
export function rememberItem(type: string): void {
    setPrefs({recentItems: [type, ...prefs.recentItems.filter(x => x !== type)].slice(0, 8)});
}

/** 'Ctrl+Z' → '⌘Z' on a Mac, 'Strg+Z' in German. */
export function shortcutLabel(shortcut: string | undefined, lang: string): string {
    if (!shortcut) return '';
    const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
    const first = shortcut.split('|')[0]!;
    const names: Record<string, string> = {
        Ctrl: mac ? '⌘' : lang === 'de' ? 'Strg' : 'Ctrl', Shift: '⇧', Alt: mac ? '⌥' : 'Alt',
        Delete: lang === 'de' ? 'Entf' : 'Del', Backspace: '⌫', Escape: 'Esc', Enter: '↵', PageUp: lang === 'de' ? 'Bild ↑' : 'PgUp',
        PageDown: lang === 'de' ? 'Bild ↓' : 'PgDn', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: lang === 'de' ? 'Leertaste' : 'Space',
        Tab: '⇥', Home: lang === 'de' ? 'Pos1' : 'Home',
    };
    // ⇧ needs no plus: ⇧D, Strg+⇧Z
    return first.split('+').map(k => names[k] ?? k).join(mac ? '' : '+').replaceAll('⇧+', '⇧');
}

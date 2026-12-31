// The one place where keys become actions. Order: a field that is being typed in keeps its keys; Esc closes what is
// open, then cancels the tool; the tool gets the key; then the actions' shortcuts.
import type {Action, Editor} from '../app/editor.ts';

/** The key beside the right Ctrl, and what stands for it on keyboards without one. */
export const isMenuKey = (e: KeyboardEvent): boolean => e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey);

const NAMED: Record<string, string> = {Space: ' ', Plus: '+', Minus: '-'};

/** Does the event match 'Ctrl+Z', 'W', 'Shift+R', 'Delete|Backspace'? Ctrl also means ⌘. */
export function matchesShortcut(e: KeyboardEvent, shortcut: string): boolean {
    return shortcut.split('|').some(one => {
        const parts = one.split('+').map(s => s.trim());
        const key = NAMED[parts.at(-1)!] ?? parts.at(-1)!;
        // 'Ctrl++' splits into ['Ctrl', '', '']
        const wanted = key === '' ? '+' : key;
        const mods = new Set(parts.slice(0, -1).filter(Boolean));
        if (mods.has('Ctrl') !== (e.ctrlKey || e.metaKey) || mods.has('Alt') !== e.altKey) return false;
        const symbol = wanted.length === 1 && !/[a-z0-9 ]/i.test(wanted);
        // a symbol like '?' needs Shift on some keyboards and not on others
        if (!symbol && mods.has('Shift') !== e.shiftKey) return false;
        return wanted.length === 1 ? e.key.toUpperCase() === wanted.toUpperCase() : e.key === wanted;
    });
}

export function isTyping(e: Event): boolean {
    const el = e.composedPath()[0];
    if (!(el instanceof HTMLElement)) return false;
    if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
    return el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button', 'color'].includes(el.type);
}

export function actionFor(editor: Editor, e: KeyboardEvent): Action | undefined {
    let found: Action | undefined;
    for (const a of editor.actions.values()) {
        if (!a.shortcut || !matchesShortcut(e, a.shortcut)) continue;
        // a tool's key wins over a view toggle that happens to want the same letter
        if (a.group === 'tool') return a;
        found ??= a;
    }
    return found;
}

let pointerInView = false;
/** The focused element, through the shadow roots. */
export function deepActive(): Element | null {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
}
/**
 * Tab belongs to the views (their fields, Plan ↔ 3D) only while the pointer is over one, and never while a control shows
 * the keyboard's focus ring: everywhere else it walks the controls, as it does in every other program.
 */
function tabIsForViews(): boolean {
    const a = deepActive();
    if (a && a !== document.body && a.matches(':focus-visible')) return false;
    return pointerInView;
}

/**
 * Is a modal dialog open? Its keys do not come through here, except when the button that had the focus went away with a
 * change of the dialog's page: then they arrive at the page, and Delete must not reach the house behind the dialog, nor
 * Esc be taken from the dialog. The dialogs are appended to the body, each in its own shadow root.
 */
export const modalOpen = (): boolean => [...document.body.children].some(el => el.shadowRoot?.querySelector('dialog:modal'));

/** `closeOverlay` closes the topmost menu or dialog of the shell and says whether there was one; `menu` opens the one of what has the focus or is selected. */
export function installKeyboard(editor: Editor, closeOverlay: () => boolean, menu: () => void = () => {}): () => void {
    const down = (e: KeyboardEvent) => {
        // the pointer HUD of a view (and anything else that took the key in the capture phase) has had it
        if (e.defaultPrevented || e.isComposing || modalOpen()) return;
        // a field nobody is typing in (any more) has nothing to undo: that is the document's
        const field = e.composedPath()[0], history = (e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key);
        if (isTyping(e) && !(history && field instanceof HTMLElement && field.hasAttribute('data-idle'))) return;
        if (isMenuKey(e)) {
            e.preventDefault();
            if (!e.repeat) menu();
            return;
        }
        if (e.key === 'Escape') {
            if (!closeOverlay()) editor.cancel();
            e.preventDefault();
            return;
        }
        if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !tabIsForViews()) return;
        if (editor.tool?.key?.(e)) {
            e.preventDefault();
            return;
        }
        const a = actionFor(editor, e);
        if (!a) return;
        e.preventDefault();
        if (!e.repeat || a.group === 'edit' || a.group === 'object') editor.run(a.id);
    };
    const over = (e: PointerEvent) => {
        pointerInView = e.composedPath().some(el => el instanceof HTMLElement && (el.localName === 'sh-plan' || el.localName === 'sh-view3d'));
    };
    window.addEventListener('keydown', down);
    // in the capture phase: a view may keep its pointer events to itself
    window.addEventListener('pointermove', over, true);
    return () => {
        window.removeEventListener('keydown', down);
        window.removeEventListener('pointermove', over, true);
    };
}

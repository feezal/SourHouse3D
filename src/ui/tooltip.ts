// One hint for the whole interface: `data-tip="Name  Key"` on any element, in any shadow root. It comes after a moment,
// stays inside the window, goes on a press, and sets the key (after two spaces) as a key.
// `data-tip-side`: 'right' | 'left' | 'up' (default: below). An open menu's own button (`aria-expanded="true"`) shows none.

const DELAY = 450, GAP = 8, MARGIN = 8;
let tip: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let over: HTMLElement | null = null;
/** pressed: no hint again until the pointer has left */
let quiet: HTMLElement | null = null;

function target(e: Event): HTMLElement | null {
    for (const el of e.composedPath()) if (el instanceof HTMLElement && el.dataset['tip']) return el;
    return null;
}
function hide(): void {
    clearTimeout(timer);
    timer = undefined;
    tip?.classList.remove('on');
}
function show(el: HTMLElement): void {
    if (!el.isConnected || el.getAttribute('aria-expanded') === 'true') return;
    if (!tip) {
        tip = document.createElement('div');
        tip.id = 'sh-tip';
        tip.setAttribute('role', 'tooltip');
        document.body.append(tip);
    }
    const [text = '', key] = (el.dataset['tip'] ?? '').split(/ {2,}/);
    tip.replaceChildren(text);
    if (key) {
        const k = document.createElement('kbd');
        k.textContent = key;
        tip.append(k);
    }
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, side = el.dataset['tipSide'];
    let x = r.left + r.width / 2 - w / 2, y = r.bottom + GAP;
    if (side === 'right') [x, y] = [r.right + GAP, r.top + r.height / 2 - h / 2];
    else if (side === 'left') [x, y] = [r.left - GAP - w, r.top + r.height / 2 - h / 2];
    else if (side?.startsWith('up') || y + h > innerHeight - MARGIN) y = r.top - GAP - h;
    tip.style.left = `${Math.round(Math.min(innerWidth - MARGIN - w, Math.max(MARGIN, x)))}px`;
    tip.style.top = `${Math.round(Math.min(innerHeight - MARGIN - h, Math.max(MARGIN, y)))}px`;
    tip.classList.add('on');
}
function enter(el: HTMLElement | null, delay = DELAY): void {
    if (el === over) return;
    over = el;
    hide();
    if (quiet && el !== quiet) quiet = null;
    if (el && el !== quiet) timer = setTimeout(() => show(el), delay);
}

export const tooltipCss = `
#sh-tip { position: fixed; z-index: 1000; left: 0; top: 0; display: flex; align-items: center; gap: 6px; padding: 5px var(--sh-space-2); border-radius: var(--sh-radius-md);
    background: var(--sh-tip); color: var(--sh-on-tip); font: 500 var(--sh-font-xs) / 1.3 var(--sh-font); white-space: nowrap; pointer-events: none;
    box-shadow: var(--sh-shadow-1); opacity: 0; visibility: hidden; transition: opacity 80ms; }
#sh-tip.on { opacity: 1; visibility: visible; }
#sh-tip kbd { font: 500 10px / 1 var(--sh-font); padding: 2px 4px; border-radius: var(--sh-radius-sm); border: 1px solid var(--sh-on-tip); opacity: 0.75; }
`;

let installed = false;
export function installTooltips(): void {
    if (installed || typeof document === 'undefined') return;
    installed = true;
    const style = document.createElement('style');
    style.textContent = tooltipCss;
    document.head.append(style);
    // pointermove in the capture phase: it reaches us whatever a view does with its own pointer events
    document.addEventListener('pointermove', e => e.pointerType !== 'touch' && enter(target(e)), true);
    document.documentElement.addEventListener('mouseleave', () => enter(null));
    document.addEventListener('pointerdown', e => {
        quiet = target(e);
        hide();
    }, true);
    document.addEventListener('focusin', e => {
        // only a focus that shows its ring (the keyboard's) asks for the hint
        const el = target(e), first = e.composedPath()[0];
        if (el && first instanceof Element && first.matches(':focus-visible')) enter(el, 150);
    });
    document.addEventListener('focusout', () => enter(null));
    document.addEventListener('keydown', e => e.key === 'Escape' && hide(), true);
    addEventListener('blur', () => enter(null));
    addEventListener('scroll', hide, true);
}

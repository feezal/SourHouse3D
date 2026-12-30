// What a phone needs besides room: a screen that stays on while something is being built, and a page as high as what the keyboard leaves of it.

/** Keeps the screen on for as long as `wanted` says so. The system takes the lock away whenever the page is hidden. */
export class Awake {
    #lock: WakeLockSentinel | null = null;
    #wanted = false;
    #asking = false;
    #seen = () => void this.#hold();
    constructor() {
        document.addEventListener('visibilitychange', this.#seen);
    }
    want(on: boolean): void {
        if (on === this.#wanted) return;
        this.#wanted = on;
        void this.#hold();
    }
    dispose(): void {
        this.want(false);
        document.removeEventListener('visibilitychange', this.#seen);
    }
    async #hold(): Promise<void> {
        if (!this.#wanted) {
            await this.#lock?.release().catch(() => undefined);
            this.#lock = null;
            return;
        }
        if (this.#asking || document.visibilityState !== 'visible' || !('wakeLock' in navigator) || (this.#lock && !this.#lock.released)) return;
        this.#asking = true;
        try {
            this.#lock = await navigator.wakeLock.request('screen');
        } catch { /* low battery: then it goes dark, and the answer can be continued */ }
        this.#asking = false;
        if (!this.#wanted) void this.#hold();
    }
}

/** whether somebody is in a field for text, however deep it lies */
function writing(): boolean {
    let e = document.activeElement;
    while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement;
    return e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && !['button', 'checkbox', 'color', 'file', 'radio', 'range'].includes(e.type));
}

/**
 * On an iPhone the keyboard lies over the page instead of making it smaller, and the browser pushes the page up to show the field.
 * Other browsers make the page itself smaller; then it is known by how high the page was before, at the same width.
 * Tells how much is left to see and how far it was pushed, or null without a keyboard. Returns the remover.
 */
export function onKeyboard(tell: (left: {height: number; top: number} | null) => void): () => void {
    const v = window.visualViewport;
    if (!v) return () => undefined;
    const highest = new Map<number, number>();
    const look = () => {
        const page = window.innerHeight, before = Math.max(page, highest.get(window.innerWidth) ?? 0);
        highest.set(window.innerWidth, before);
        // zoomed in with two fingers it is smaller too, and that is no keyboard
        const open = v.scale < 1.05 && (page - v.height > 120 || (before - v.height > 120 && writing()));
        if (open && window.scrollY) window.scrollTo(0, 0);
        tell(open ? {height: Math.round(v.height), top: Math.round(v.offsetTop)} : null);
    };
    // what the event finds may still be on its way (a page that has its new height before the view has it): looked at again when it is still
    let again: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
        look();
        clearTimeout(again);
        again = setTimeout(look, 250);
    };
    look();
    v.addEventListener('resize', soon);
    v.addEventListener('scroll', soon);
    window.addEventListener('resize', soon);
    window.addEventListener('focusin', soon);
    window.addEventListener('focusout', soon);
    return () => {
        clearTimeout(again);
        v.removeEventListener('resize', soon);
        v.removeEventListener('scroll', soon);
        window.removeEventListener('resize', soon);
        window.removeEventListener('focusin', soon);
        window.removeEventListener('focusout', soon);
    };
}

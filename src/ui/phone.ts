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

/**
 * On an iPhone the keyboard lies over the page instead of making it smaller, and the browser pushes the page up to show the field.
 * Tells how much is left to see and how far it was pushed, or null without a keyboard. Returns the remover.
 */
export function onKeyboard(tell: (left: {height: number; top: number} | null) => void): () => void {
    const v = window.visualViewport;
    if (!v) return () => undefined;
    const look = () => {
        // zoomed in with two fingers it is smaller too, and that is no keyboard
        const open = v.scale < 1.05 && window.innerHeight - v.height > 120;
        if (open && window.scrollY) window.scrollTo(0, 0);
        tell(open ? {height: Math.round(v.height), top: Math.round(v.offsetTop)} : null);
    };
    v.addEventListener('resize', look);
    v.addEventListener('scroll', look);
    return () => {
        v.removeEventListener('resize', look);
        v.removeEventListener('scroll', look);
    };
}

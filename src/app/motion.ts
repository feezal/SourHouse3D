// Whoever told his device to move less sees the first picture of an animated GIF, until he lets it play all the same.
import type {Id} from '../model/types.ts';

const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
/** the pictures that play all the same, by their asset; until the page is closed */
const anyway = new Set<Id>();
const listeners = new Set<() => void>();
const tell = (): void => { for (const fn of Array.from(listeners)) fn(); };
calm?.addEventListener('change', tell);

export const isCalm = (): boolean => calm?.matches ?? false;
export const plays = (asset: Id): boolean => !isCalm() || anyway.has(asset);
export function playAnyway(asset: Id, on: boolean): void {
    if (on) anyway.add(asset);
    else anyway.delete(asset);
    tell();
}
export function onMotion(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

/** Pictures in a row at a slow, even pace: they come only as long as they are wanted, and none while nobody sees the page. */
export class Pace {
    readonly #next: (seconds: number) => void;
    readonly #rate: number;
    #timer: ReturnType<typeof setTimeout> | null = null;
    #frame = 0;
    #runs = false;
    constructor(rate: number, next: (seconds: number) => void) {
        this.#rate = rate;
        this.#next = next;
    }
    /** `on`: there is something to move. To be called as often as one likes. */
    run(on: boolean): void {
        if (on === this.#runs) return;
        this.#runs = on;
        if (on) {
            document.addEventListener('visibilitychange', this.#seen);
            this.#wait();
        } else {
            document.removeEventListener('visibilitychange', this.#seen);
            this.#stop();
        }
    }
    get runs(): boolean { return this.#runs; }
    readonly #seen = (): void => { if (document.hidden) this.#stop(); else this.#wait(); };
    #stop(): void {
        if (this.#timer !== null) clearTimeout(this.#timer);
        cancelAnimationFrame(this.#frame);
        this.#timer = null;
        this.#frame = 0;
    }
    #wait(): void {
        if (!this.#runs || this.#timer !== null || this.#frame || document.hidden) return;
        // a timer first and the screen's own beat then: asked for at every beat, the page would never rest
        this.#timer = setTimeout(() => {
            this.#timer = null;
            this.#frame = requestAnimationFrame(() => {
                this.#frame = 0;
                this.#next(performance.now() / 1000);
                this.#wait();
            });
        }, 1000 / this.#rate - 9);
    }
}

// An animated GIF as the pictures a screen shows one after the other: made smaller, no more of them in a second than are worth it, and none
// kept that has been given away. Pure.
import {Reel, Shrinker, readGif, stepsOf, within, type Gif} from '../io/gif.ts';

export class FilmStrip {
    readonly width: number;
    readonly height: number;
    readonly steps: readonly {frame: number; ms: number}[];
    #reel: Reel;
    #shrink: Shrinker;
    #at = 0;
    #round = 1;

    static of(bytes: Uint8Array, side: number, least: number): FilmStrip | null {
        const gif = readGif(bytes);
        return gif && new FilmStrip(bytes, gif, side, least);
    }
    constructor(bytes: Uint8Array, gif: Gif, side: number, least: number) {
        [this.width, this.height] = within(gif.w, gif.h, side);
        this.steps = stepsOf(gif.frames, least);
        this.#reel = new Reel(bytes, gif);
        this.#shrink = new Shrinker(gif.w, gif.h, this.width, this.height);
    }
    /** Bytes it holds, without the file. */
    get holds(): number {
        return this.#reel.holds;
    }
    /** The next picture, or null when it has been shown as often as the file wants. */
    next(used?: ArrayBuffer): {pixels: ArrayBuffer; width: number; height: number; ms: number; last: boolean} | null {
        const {width, height, steps} = this, {plays} = this.#reel.gif, n = width * height * 4;
        if (this.#at === steps.length) {
            if (this.#round >= plays) return null;
            this.#round++;
            this.#at = 0;
        }
        const {frame, ms} = steps[this.#at++]!, pixels = used?.byteLength === n ? used : new ArrayBuffer(n);
        this.#reel.show(frame);
        this.#shrink.run(this.#reel.pixels, new Uint8Array(pixels));
        return {pixels, width, height, ms, last: steps.length < 2 || (this.#at === steps.length && this.#round >= plays)};
    }
}

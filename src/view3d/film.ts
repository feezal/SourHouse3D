// A moving picture on a screen: one texture, and a few pictures ahead of the one it shows. A worker unpacks them; the same file on several
// screens is one film. It only goes on while somebody asks it to (`turn`): nobody looks, nothing is unpacked and nothing is drawn.
import {DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture} from 'three';
import type {Id} from '../model/types.ts';
import {getAsset} from '../io/assets.ts';
import type {FilmAsk, FilmTold} from './film-worker.ts';
import {WEAK} from '../app/weak.ts';

/** The longer side of what is shown, in pixels: about as many as a television has on the screen when one sits before it. */
export const FILM_SIDE = WEAK ? 384 : 640;
/** no more than 25 pictures in a second */
const LEAST = 40;
/** so many are unpacked before they are needed */
const AHEAD = 3;

let worker: Worker | null = null, last = 0;
const films = new Map<number, Film>();
function ask(a: FilmAsk, transfer: Transferable[] = []): void {
    if (!worker) {
        worker = new Worker(new URL('./film-worker.ts', import.meta.url), {type: 'module'});
        worker.onmessage = (e: MessageEvent<FilmTold>) => films.get(e.data.id)?.arrived(e.data.picture);
        worker.onerror = e => console.error('moving pictures', e.message);
    }
    worker.postMessage(a, transfer);
}

type Shown = NonNullable<FilmTold['picture']>;
export class Film {
    readonly asset: Id;
    texture: Texture | null = null;
    #id = ++last;
    #onChange: () => void;
    #ready: Shown[] = [];
    #asked = 0;
    #opened = false;
    /** when the next picture is due, by the clock of the frames; 0: at once */
    #due = 0;
    #now: Shown | null = null;
    #over = false;
    #ended = false;

    /** `onChange`: a picture has come that was waited for */
    constructor(asset: Id, onChange: () => void) {
        this.asset = asset;
        this.#onChange = onChange;
        films.set(this.#id, this);
    }
    async #open(): Promise<void> {
        this.#opened = true;
        const bytes = await getAsset(this.asset);
        if (this.#over) return;
        // its first picture is there anyway
        if (!bytes) return void (this.#opened = false);
        ask({kind: 'open', id: this.#id, bytes, side: FILM_SIDE, least: LEAST});
        this.#more();
    }
    #more(used?: ArrayBuffer): void {
        while (!this.#ended && !this.#over && this.#ready.length + this.#asked < AHEAD) {
            this.#asked++;
            ask({kind: 'next', id: this.#id, ...(used ? {used} : {})}, used ? [used] : []);
            used = undefined;
        }
    }
    arrived(p: Shown | null): void {
        this.#asked--;
        if (!p || p.last) this.#ended = true;
        const waited = !this.#ready.length;
        if (p) this.#ready.push(p);
        if (waited) this.#onChange();
    }
    /** Shows the picture that is due; true when it is another one than before. */
    turn(t: number): boolean {
        if (!this.#opened) void this.#open();
        const p = this.#ready[0];
        if (!p || t < this.#due - 4) return false;
        this.#ready.shift();
        // after a pause it goes on where it was, and does not run after the time that has passed
        this.#due = (t - this.#due > 250 ? t : this.#due) + p.ms;
        const was = this.#now;
        this.#now = p;
        this.#put(p);
        this.#more(was?.pixels);
        return true;
    }
    #put({pixels, width, height}: Shown): void {
        const data = new Uint8Array(pixels);
        if (this.texture) (this.texture as DataTexture).image = {data, width, height};
        else {
            const t = this.texture = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
            t.magFilter = LinearFilter;
            t.minFilter = LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = 4;
            t.colorSpace = SRGBColorSpace;
            t.flipY = true;
        }
        this.texture.needsUpdate = true;
    }
    /** How long until the next picture (ms); Infinity: it says itself when there is one, or there is none any more. */
    wait(t: number): number {
        return this.#ready.length ? Math.max(0, this.#due - t) : Infinity;
    }
    /** Bytes in the memory of the page for what is shown and what comes next. */
    get holds(): number {
        return [...this.#ready, ...(this.#now ? [this.#now] : [])].reduce((n, p) => n + p.width * p.height * 4, 0);
    }
    close(): void {
        this.#over = true;
        films.delete(this.#id);
        this.texture?.dispose();
        this.texture = null;
        this.#ready = [];
        worker?.postMessage({kind: 'close', id: this.#id} satisfies FilmAsk);
        if (!films.size) {
            // with its memory
            worker?.terminate();
            worker = null;
        }
    }
}

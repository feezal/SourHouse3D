// The person's own pictures on the walls: one texture each, as fine as the machine can hold with all of them together. Until its bytes
// are there a frame shows its paper; what nobody shows any more is let go at once.
import {CanvasTexture, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type MeshStandardMaterial, type Texture} from 'three';
import {BUILT_IN} from '../catalog/screen-picture.ts';
import type {OwnPicture} from '../catalog/types.ts';
import {onAssets} from '../io/assets.ts';
import {drawn} from '../io/pictures.ts';
import {freed} from '../io/read-picture.ts';
import {ownKey} from '../io/own-export.ts';
import type {Id} from '../model/types.ts';
import {Film} from './film.ts';
import {WEAK} from '../app/weak.ts';

/** Pixels of all pictures together: about 250 MB of a graphics card, or 60 on a phone. */
const ROOM = {strong: 48e6, weak: 12e6};
const SIDES = [2048, 1536, 1024, 768, 512, 384, 256] as const;
/** The longest side `n` pictures may have. */
export const pictureSide = (n: number, weak: boolean): number => SIDES.find(s => n * s * s * 0.75 <= ROOM[weak ? 'weak' : 'strong']) ?? 256;

interface Sheet { p: OwnPicture; side: number; texture: CanvasTexture | null; state: 'loading' | 'ready' | 'missing'; /** true: on a screen */ worn: Map<MeshStandardMaterial, boolean>; /** it moves on the screens that show it */ film?: Film }

export class OwnPictures {
    anisotropy = 8;
    #sheets = new Map<string, Sheet>();
    #onChange: () => void;
    #off: () => void;
    #hidden = false;
    #blank: DataTexture | null = null;
    #weak = WEAK;
    #power = 1;

    constructor(onChange: () => void) {
        this.#onChange = onChange;
        // one that comes later, from another device
        this.#off = onAssets(id => {
            for (const s of this.#sheets.values()) if (s.p.id === id && s.state === 'missing') void this.#load(s);
        });
    }
    get busy(): boolean {
        return [...this.#sheets.values()].some(s => s.state === 'loading');
    }

    get pixels(): number {
        return [...this.#sheets.values()].reduce((n, s) => n + (s.texture ? s.side * s.side * 0.75 : 0), 0);
    }

    /** `screen`: it shines by itself, and moves if it can */
    wear(m: MeshStandardMaterial, p: OwnPicture, screen = false): void {
        const key = ownKey(p);
        let s = this.#sheets.get(key);
        if (!s) {
            this.#sheets.set(key, s = {p, side: pictureSide(this.#sheets.size + 1, this.#weak), texture: null, state: 'loading', worn: new Map()});
            void this.#load(s);
        }
        s.worn.set(m, screen);
        if (screen && p.moves) s.film ??= new Film(p.id, this.#onFilm);
        this.#dress(m, s);
    }
    /** That material is gone. */
    drop(m: MeshStandardMaterial): void {
        for (const [key, s] of this.#sheets) {
            if (!s.worn.delete(m)) continue;
            if (s.film && ![...s.worn.values()].includes(true)) {
                s.film.close();
                delete s.film;
            }
            if (s.worn.size) continue;
            s.texture?.dispose();
            this.#sheets.delete(key);
        }
    }
    /** After changes: more pictures are coarser ones, fewer finer ones. */
    settle(): void {
        const side = pictureSide(this.#sheets.size, this.#weak);
        for (const s of this.#sheets.values()) {
            if (s.side === side) continue;
            const fine = s.side;
            s.side = side;
            // a small one is as fine as it gets already
            if (s.state === 'ready' && Math.max(s.p.width, s.p.height) > Math.min(fine, side)) void this.#load(s);
        }
    }
    /** The graphics card has forgotten everything, and the canvases are empty since they were handed to it. */
    reload(): void {
        for (const s of this.#sheets.values()) void this.#load(s);
    }

    async #load(s: Sheet): Promise<void> {
        const {side} = s;
        s.state = 'loading';
        const c = await drawn(s.p.id, side, s.p.under);
        if (this.#sheets.get(ownKey(s.p)) !== s) return void (c && freed(c));
        if (s.side !== side) {
            if (c) freed(c);
            return this.#load(s);
        }
        s.state = c ? 'ready' : 'missing';
        if (c) {
            const t = new CanvasTexture(c), old = s.texture;
            t.magFilter = LinearFilter;
            t.minFilter = LinearMipmapLinearFilter;
            t.generateMipmaps = true;
            t.anisotropy = this.anisotropy;
            t.colorSpace = SRGBColorSpace;
            // the graphics card has it now; the same once more in the computer's memory is what a phone has no room for
            t.onUpdate = () => freed(c);
            s.texture = t;
            this.#dressAll(s);
            old?.dispose();
        }
        this.#onChange();
    }
    // --- screens
    /** told when a moving picture that was waited for is there */
    onFilm: () => void = () => {};
    #onFilm = (): void => this.onFilm();
    /** How bright white is on a screen, beside daylight. */
    set power(v: number) {
        if (Math.abs(v - this.#power) < 1e-3) return;
        this.#power = v;
        for (const s of this.#sheets.values()) for (const [m, screen] of s.worn) if (screen) m.emissiveIntensity = v;
    }
    #filmed(id: Id): Sheet | undefined {
        return [...this.#sheets.values()].find(s => s.film && s.p.id === id);
    }
    /** Shows the pictures of these films that are due; gives back those that show another one than before. */
    turn(ids: Iterable<Id>, t: number): Id[] {
        return [...ids].filter(id => {
            const s = this.#filmed(id), before = s?.film!.texture;
            if (!s?.film!.turn(t)) return false;
            if (!before) this.#dressAll(s);
            return true;
        });
    }
    /** How long until one of them has another picture (ms). */
    wait(ids: Iterable<Id>, t: number): number {
        return Math.min(Infinity, ...[...ids].map(id => this.#filmed(id)?.film!.wait(t) ?? Infinity));
    }
    /** What a moving picture shows now; null: only its first one, which stands still. */
    showing(id: Id): Texture | null {
        return this.#hidden ? null : this.#filmed(id)?.film!.texture ?? null;
    }
    /** It is not to move any more: back to its first picture. */
    rewind(id: Id): boolean {
        const s = this.#filmed(id);
        if (!s?.film!.texture) return false;
        s.film!.close();
        s.film = new Film(id, this.#onFilm);
        this.#dressAll(s);
        return true;
    }
    /** Bytes of moving pictures in the memory of the page. */
    get moving(): number {
        return [...this.#sheets.values()].reduce((n, s) => n + (s.film?.holds ?? 0), 0);
    }

    #dressAll(s: Sheet): void {
        for (const m of s.worn.keys()) this.#dress(m, s);
    }
    #dress(m: MeshStandardMaterial, s: Sheet): void {
        if (s.worn.get(m)) {
            const own = this.#hidden && s.p.id !== BUILT_IN ? null : s.film?.texture ?? s.texture;
            if (!m.emissiveMap !== !own) m.needsUpdate = true;
            m.emissiveMap = own;
            m.emissive.set(own ? '#ffffff' : '#000000');
            m.emissiveIntensity = this.#power;
            return;
        }
        const map = !s.texture ? null : this.#hidden ? this.#empty() : s.texture;
        if (!m.map !== !map) m.needsUpdate = true;
        m.map = map;
        m.color = new Color(map && !this.#hidden ? '#ffffff' : s.p.under);
    }
    #empty(): DataTexture {
        if (!this.#blank) {
            this.#blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
            this.#blank.needsUpdate = true;
        }
        return this.#blank;
    }
    /** For a picture of the house that goes to somebody else: the frames are there, what is in them is not. */
    set hidden(on: boolean) {
        this.#hidden = on;
        for (const s of this.#sheets.values()) this.#dressAll(s);
    }
    dispose(): void {
        this.#off();
        for (const s of this.#sheets.values()) {
            s.texture?.dispose();
            s.film?.close();
        }
        this.#sheets.clear();
        this.#blank?.dispose();
    }
}

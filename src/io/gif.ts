// Animated GIFs, read by our own code: a phone's browser hands out no single frames, and all of them at once do not fit into its memory.
// Pure. First `readGif` lists the frames without unpacking any; then a `Reel` makes one after the other, with one canvas and nothing more.

export interface GifFrame {
    x: number; y: number; w: number; h: number;
    /** how long it is seen (ms) */
    ms: number;
    /** what becomes of it before the next one: 2 = its area is cleared, 3 = what was there before comes back, else it stays */
    disposal: number;
    /** the index that is see-through; -1: none */
    clear: number;
    interlaced: boolean;
    /** its colours in the file, three bytes each; `colors` 0: there are none */
    palette: number; colors: number;
    /** the size of the first codes, and where the packed pixels begin */
    code: number; at: number;
}
export interface Gif {
    w: number; h: number; frames: GifFrame[];
    /** how often it is shown; Infinity: again and again */
    plays: number;
}

export const isGif = (b: Uint8Array): boolean => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38;
/** what is said to take no time at all is shown as long as every browser shows it */
const UNSAID = 100;
/** a frame may stick out of the picture, but not by any amount: its pixels are unpacked before they are cut off */
const OUTSIDE = 4;

/** What is in the file; null: it is no GIF or has no frame in it. One that breaks off in the middle has the frames until there. */
export function readGif(b: Uint8Array): Gif | null {
    if (!isGif(b) || b.length < 13) return null;
    const u16 = (i: number): number => (b[i] ?? 0) | ((b[i + 1] ?? 0) << 8), frames: GifFrame[] = [];
    let w = u16(6), h = u16(8), at = 13, plays = 1;
    const table = (flags: number): [number, number] => {
        if (!(flags & 0x80)) return [0, 0];
        const n = 2 << (flags & 7), from = at;
        at += 3 * n;
        return at <= b.length ? [from, n] : [0, 0];
    };
    /** over the sub-blocks; false: the file ends before they do */
    const skip = (): boolean => {
        while (at < b.length) {
            const n = b[at]!;
            at += n + 1;
            if (!n) return true;
        }
        return false;
    };
    const all = table(b[10]!);
    let next = {ms: UNSAID, disposal: 0, clear: -1};
    while (at < b.length) {
        const kind = b[at++];
        if (kind === 0x21) {
            const label = b[at++];
            if (label === 0xf9 && b[at] === 4) {
                const flags = b[at + 1]!, cs = u16(at + 2);
                next = {ms: cs > 1 ? cs * 10 : UNSAID, disposal: (flags >> 2) & 7, clear: flags & 1 ? b[at + 4] ?? -1 : -1};
            } else if (label === 0xff && b[at] === 11 && /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(String.fromCharCode(...b.subarray(at + 1, at + 12))) && b[at + 12] === 3 && b[at + 13] === 1) {
                // so many times more after the first
                const n = u16(at + 14);
                plays = n ? n + 1 : Infinity;
            }
            if (!skip()) break;
        } else if (kind === 0x2c) {
            const f = {x: u16(at), y: u16(at + 2), w: u16(at + 4), h: u16(at + 6)}, flags = b[at + 8] ?? 0;
            at += 9;
            const [palette, colors] = flags & 0x80 ? table(flags) : all, code = b[at++] ?? 0, from = at, whole = skip();
            // some programs leave the size of the whole out
            w ||= f.x + f.w;
            h ||= f.y + f.h;
            if (f.w && f.h && code >= 1 && code <= 8 && from < b.length && f.w * f.h <= OUTSIDE * w * h) frames.push({...f, ...next, interlaced: (flags & 0x40) !== 0, palette, colors, code, at: from});
            next = {ms: UNSAID, disposal: 0, clear: -1};
            if (!whole) break;
        } else if (kind === 0x3b) break;
        // zeros between two blocks are harmless, anything else is not a GIF any more
        else if (kind !== 0) break;
    }
    return frames.length ? {w, h, frames, plays} : null;
}

const CODES = 4096;
const prefix = new Uint16Array(CODES), suffix = new Uint8Array(CODES), first = new Uint8Array(CODES), length = new Uint16Array(CODES);
/** Unpacks the pixels (LZW, codes of growing size, in sub-blocks) into `out`. Gives back how many there were: fewer when the data is broken. */
export function unpack(b: Uint8Array, at: number, code: number, out: Uint8Array): number {
    const clear = 1 << code, end = clear + 1;
    for (let i = 0; i < clear; i++) {
        suffix[i] = first[i] = i;
        length[i] = 1;
    }
    let size = code + 1, next = end + 1, old = -1, held = 0, bits = 0, left = 0, n = 0;
    while (n < out.length) {
        while (bits < size) {
            if (!left) {
                left = b[at++] ?? 0;
                if (!left) return n;
            }
            if (at >= b.length) return n;
            held |= b[at++]! << bits;
            bits += 8;
            left--;
        }
        const c = held & ((1 << size) - 1);
        held >>= size;
        bits -= size;
        if (c === clear) {
            size = code + 1;
            next = end + 1;
            old = -1;
            continue;
        }
        if (c === end) return n;
        if (old < 0) {
            if (c > end) return n;
            out[n++] = old = c;
            continue;
        }
        if (c > next || (c === next && next === CODES)) return n;
        if (next < CODES) {
            prefix[next] = old;
            suffix[next] = first[c === next ? old : c]!;
            first[next] = first[old]!;
            length[next] = length[old]! + 1;
            if (++next === 1 << size && size < 12) size++;
        }
        const long = length[c]!;
        for (let p = n + long - 1, x = c; p >= n; p--) {
            if (p < out.length) out[p] = suffix[x]!;
            x = prefix[x]!;
        }
        n = Math.min(out.length, n + long);
        old = c;
    }
    return n;
}

/** Where the rows of an interlaced frame go, one after the other. */
export function interlacedRows(h: number): Uint32Array {
    const rows = new Uint32Array(h);
    let k = 0;
    for (const [from, step] of [[0, 8], [4, 8], [2, 4], [1, 2]] as const) for (let y = from; y < h; y += step) rows[k++] = y;
    return rows;
}

/** The picture as it is after each frame. Only this one canvas is kept, and a second one if some frame wants back what was there before it. */
export class Reel {
    readonly gif: Gif;
    /** RGBA, not multiplied; nothing where no frame has drawn yet */
    readonly pixels: Uint8ClampedArray<ArrayBuffer>;
    #bytes: Uint8Array;
    #at = -1;
    #before: Uint8ClampedArray<ArrayBuffer> | null = null;
    #indices = new Uint8Array(0);

    constructor(bytes: Uint8Array, gif: Gif) {
        this.#bytes = bytes;
        this.gif = gif;
        this.pixels = new Uint8ClampedArray(gif.w * gif.h * 4);
    }
    /** Bytes it holds beside the file itself. */
    get holds(): number {
        return this.pixels.length + (this.#before?.length ?? 0) + this.#indices.length;
    }
    /** Every frame builds on those before it: going back begins anew. */
    show(i: number): void {
        if (i < this.#at) {
            this.pixels.fill(0);
            this.#at = -1;
        }
        while (this.#at < i) this.#next();
    }
    #next(): void {
        const {frames, w} = this.gif, was = frames[this.#at], f = frames[++this.#at]!;
        if (was?.disposal === 2) this.#rows(was, (from, to) => this.pixels.fill(0, from, to));
        else if (was?.disposal === 3 && this.#before) {
            const before = this.#before;
            this.#rows(was, (from, to) => this.pixels.set(before.subarray(from, to), from));
        }
        if (f.disposal === 3) (this.#before ??= new Uint8ClampedArray(this.pixels.length)).set(this.pixels);
        const n = f.w * f.h, b = this.#bytes;
        if (this.#indices.length < n) this.#indices = new Uint8Array(n);
        const got = unpack(b, f.at, f.code, this.#indices.subarray(0, n)), rows = f.interlaced ? interlacedRows(f.h) : null, px = this.pixels, wide = Math.min(f.w, w - f.x);
        for (let r = 0, i = 0; r < f.h && i < got; r++, i += f.w) {
            const y = f.y + (rows ? rows[r]! : r);
            if (y >= this.gif.h) continue;
            for (let x = 0, to = (y * w + f.x) * 4; x < wide && i + x < got; x++, to += 4) {
                const c = this.#indices[i + x]!;
                if (c === f.clear || c >= f.colors) continue;
                const from = f.palette + 3 * c;
                px[to] = b[from]!;
                px[to + 1] = b[from + 1]!;
                px[to + 2] = b[from + 2]!;
                px[to + 3] = 255;
            }
        }
    }
    /** Every row of a frame's area as a range of bytes. */
    #rows(f: GifFrame, fn: (from: number, to: number) => void): void {
        const {w, h} = this.gif, wide = Math.min(w, f.x + f.w) - f.x;
        if (wide > 0) for (let y = f.y; y < Math.min(h, f.y + f.h); y++) fn((y * w + f.x) * 4, (y * w + f.x + wide) * 4);
    }
}

/** What is shown one after the other: frames that follow each other faster than `least` ms are drawn over each other, and the whole takes as long as before. */
export function stepsOf(frames: readonly Pick<GifFrame, 'ms'>[], least: number): {frame: number; ms: number}[] {
    const out: {frame: number; ms: number}[] = [];
    let ms = 0;
    frames.forEach((f, frame) => {
        ms += f.ms;
        if (ms < least && frame < frames.length - 1) return;
        out.push({frame, ms});
        ms = 0;
    });
    // a last one that is over at once would be a flash
    const last = out.at(-1), before = out.at(-2);
    if (last && before && last.ms < least) {
        out.splice(-2, 2, {frame: last.frame, ms: last.ms + before.ms});
    }
    return out;
}

/** The size of a picture with its longer side at most `side` pixels. */
export function within(w: number, h: number, side: number): [number, number] {
    const k = Math.min(1, side / Math.max(w, h));
    return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}
/** Makes pictures of one size smaller, every pixel the mean of those it covers, on black. */
export class Shrinker {
    #from: [number, number];
    #to: [number, number];
    #line: Float32Array;
    #across: Spread;
    #down: Spread;
    constructor(w: number, h: number, tw: number, th: number) {
        this.#from = [w, h];
        this.#to = [tw, th];
        this.#line = new Float32Array(tw * 3);
        this.#across = spread(w, tw);
        this.#down = spread(h, th);
    }
    run(px: Uint8ClampedArray, out: Uint8Array): void {
        const [w] = this.#from, [tw, th] = this.#to, sum = this.#line, across = this.#across, down = this.#down;
        for (let y = 0; y < th; y++) {
            sum.fill(0);
            for (let k = down.at[y]!; k < down.at[y + 1]!; k++) {
                const row = down.from[k]! * w, wy = down.share[k]!;
                for (let x = 0, o = 0; x < tw; x++, o += 3) {
                    let r = 0, g = 0, b = 0;
                    for (let j = across.at[x]!, end = across.at[x + 1]!; j < end; j++) {
                        const i = (row + across.from[j]!) * 4, s = across.share[j]! * px[i + 3]!;
                        r += px[i]! * s;
                        g += px[i + 1]! * s;
                        b += px[i + 2]! * s;
                    }
                    sum[o]! += r * wy;
                    sum[o + 1]! += g * wy;
                    sum[o + 2]! += b * wy;
                }
            }
            for (let x = 0, o = 0, to = y * tw * 4; x < tw; x++, o += 3, to += 4) {
                out[to] = sum[o]! / 255 + 0.5;
                out[to + 1] = sum[o + 1]! / 255 + 0.5;
                out[to + 2] = sum[o + 2]! / 255 + 0.5;
                out[to + 3] = 255;
            }
        }
    }
}
interface Spread { at: Uint32Array; from: Uint32Array; share: Float32Array }
/** Which of `n` pixels each of `m` covers, and by which share of itself. */
function spread(n: number, m: number): Spread {
    const at = new Uint32Array(m + 1), from: number[] = [], share: number[] = [], k = n / m;
    for (let i = 0; i < m; i++) {
        for (let j = Math.floor(i * k + 1e-9); j < Math.min(n, (i + 1) * k - 1e-9); j++) {
            from.push(j);
            share.push((Math.min(j + 1, (i + 1) * k) - Math.max(j, i * k)) / k);
        }
        at[i + 1] = from.length;
    }
    return {at, from: Uint32Array.from(from), share: Float32Array.from(share)};
}

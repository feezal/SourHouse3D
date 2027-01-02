// Animated GIFs for the tests, written here: any frame may be smaller, see-through, interlaced, with colours of its own.
export interface GifOf {
    w: number; h: number;
    /** three numbers for each colour; as many colours as a power of two */
    palette?: number[];
    /** 0: again and again; undefined: once */
    loop?: number;
    frames: {x?: number; y?: number; w?: number; h?: number; /** rows from the top */ px: ArrayLike<number>; palette?: number[]; cs?: number; disposal?: number; clear?: number; interlaced?: boolean}[];
}
const u16 = (v: number): number[] => [v & 255, v >> 8];
const bitsOf = (palette: number[]): number => Math.max(1, Math.ceil(Math.log2(palette.length / 3)));

export function gifOf(g: GifOf): Uint8Array<ArrayBuffer> {
    const out: number[] = [...Buffer.from('GIF89a'), ...u16(g.w), ...u16(g.h), g.palette ? 0x80 | (bitsOf(g.palette) - 1) : 0, 0, 0, ...(g.palette ?? [])];
    if (g.loop !== undefined) out.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, ...u16(g.loop), 0);
    for (const f of g.frames) {
        const {x = 0, y = 0, w = g.w, h = g.h} = f, bits = Math.max(2, bitsOf(f.palette ?? g.palette ?? []));
        out.push(0x21, 0xf9, 4, ((f.disposal ?? 0) << 2) | (f.clear === undefined ? 0 : 1), ...u16(f.cs ?? 10), f.clear ?? 0, 0);
        out.push(0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), (f.palette ? 0x80 | (bitsOf(f.palette) - 1) : 0) | (f.interlaced ? 0x40 : 0), ...(f.palette ?? []), bits);
        let px = f.px;
        if (f.interlaced) {
            const rows = [[0, 8], [4, 8], [2, 4], [1, 2]].flatMap(([from, step]) => Array.from({length: Math.max(0, Math.ceil((h - from!) / step!))}, (_, i) => from! + i * step!));
            px = rows.flatMap(r => Array.from({length: w}, (_, i) => f.px[r * w + i]!));
        }
        const data = packed(px, bits);
        for (let i = 0; i < data.length; i += 255) {
            const part = data.subarray(i, i + 255);
            out.push(part.length);
            for (const b of part) out.push(b);
        }
        out.push(0);
    }
    out.push(0x3b);
    return Uint8Array.from(out);
}
/** LZW as the format wants it. */
function packed(px: ArrayLike<number>, bits: number): Uint8Array {
    const clear = 1 << bits, out: number[] = [];
    let size = bits + 1, next = clear + 2, held = 0, n = 0, known = new Map<number, number>();
    const put = (code: number): void => {
        held |= code << n;
        n += size;
        for (; n >= 8; n -= 8, held >>= 8) out.push(held & 255);
    };
    put(clear);
    let was = px[0]!;
    for (let i = 1; i < px.length; i++) {
        const key = was * 256 + px[i]!, code = known.get(key);
        if (code !== undefined) {
            was = code;
            continue;
        }
        put(was);
        if (next < 4096) {
            known.set(key, next);
            if (next++ === 1 << size) size++;
        } else {
            put(clear);
            known = new Map();
            size = bits + 1;
            next = clear + 2;
        }
        was = px[i]!;
    }
    put(was);
    put(clear + 1);
    if (n) out.push(held & 255);
    return Uint8Array.from(out);
}

/** A film somebody could have: a ball that jumps through a landscape of coloured noise, so that it does not pack well. */
export function largeGif(w: number, h: number, count: number, cs = 4, noise = 1): Uint8Array<ArrayBuffer> {
    const palette = Array.from({length: 256}, (_, i) => [i, (i * 5) & 255, 255 - i]).flat(), frames: GifOf['frames'] = [];
    for (let k = 0; k < count; k++) {
        const px = new Uint8Array(w * h), bx = w * (0.5 + 0.4 * Math.sin(k / 9)), by = h * (0.8 - 0.6 * Math.abs(Math.sin(k / 6)));
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = (x - bx) ** 2 + (y - by) ** 2 < (h / 8) ** 2 ? 255 : ((x >> 3) + (y >> 3) + k + (((x * 7919 + y * 104729 + k * 31) >> 4) & noise)) & 127;
        frames.push({px, cs});
    }
    return gifOf({w, h, palette, loop: 0, frames});
}

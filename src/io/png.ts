// Pixels → PNG, without a browser: RGB, one filter for all rows. Pure.
import {zlibSync} from 'fflate';

export function png({width: w, height: h, color}: {width: number; height: number; color: Uint8ClampedArray}): Uint8Array<ArrayBuffer> {
    const raw = new Uint8Array(h * (w * 3 + 1));
    for (let y = 0, o = 0; y < h; y++) {
        // "sub": each pixel as the difference from its left neighbour
        raw[o++] = 1;
        for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) raw[o++] = color[(y * w + x) * 4 + k]! - (x ? color[(y * w + x - 1) * 4 + k]! : 0);
    }
    const head = new Uint8Array(13), dv = new DataView(head.buffer);
    dv.setUint32(0, w);
    dv.setUint32(4, h);
    head.set([8, 2, 0, 0, 0], 8);
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlibSync(raw, {level: 6})), chunk('IEND', new Uint8Array())];
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    let c = 0xffffffff;
    for (let i = 4; i < 8 + data.length; i++) {
        c ^= out[i]!;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    dv.setUint32(8 + data.length, ~c >>> 0);
    return out;
}

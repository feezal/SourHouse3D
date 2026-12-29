// Raster of the material library → what the GPU gets: colour, normal map from the height, packed roughness. Pure.
import type {MaterialDef} from '../materials/types.ts';
import {finishLook} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';

export interface Maps {
    width: number;
    height: number;
    metres: [number, number];
    /** sRGB */
    color: Uint8Array;
    /** tangent space; +y towards the picture's top */
    normal?: Uint8Array;
    /** in the green channel, as three.js wants it */
    roughness?: Uint8Array;
}

export function finishMaps(def: MaterialDef, finish: Finish, pxPerMetre: number): Maps | null {
    const r = def.paint?.(finish, pxPerMetre);
    if (!r) return null;
    const {width: w, height: h} = r;
    const out: Maps = {width: w, height: h, metres: r.metres, color: new Uint8Array(r.color)};
    const relief = finishLook(finish).relief;
    if (r.height8 && relief) {
        const n = new Uint8Array(w * h * 4), z = r.height8;
        // metres of height per grey step over metres per pixel
        const kx = (relief / 255) / (r.metres[0] / w) / 2, ky = (relief / 255) / (r.metres[1] / h) / 2;
        for (let y = 0; y < h; y++) {
            const above = ((y + h - 1) % h) * w, below = ((y + 1) % h) * w, row = y * w;
            for (let x = 0; x < w; x++) {
                const dx = (z[row + ((x + 1) % w)]! - z[row + ((x + w - 1) % w)]!) * kx;
                const dy = (z[above + x]! - z[below + x]!) * ky;
                const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
                n[i] = 127.5 - dx * l;
                n[i + 1] = 127.5 - dy * l;
                n[i + 2] = 127.5 + l;
                n[i + 3] = 255;
            }
        }
        out.normal = n;
    }
    if (r.roughness8) {
        const q = new Uint8Array(w * h * 4);
        for (let i = 0; i < w * h; i++) {
            q[i * 4] = 255;
            q[i * 4 + 1] = r.roughness8[i]!;
            q[i * 4 + 2] = 255;
            q[i * 4 + 3] = 255;
        }
        out.roughness = q;
    }
    return out;
}

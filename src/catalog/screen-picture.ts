// What is on a television that nobody gave a picture: a morning at a mountain lake, computed here. No programme, no logo. Pure.

/** Stands for it where the id of an asset is expected. */
export const BUILT_IN = 'built-in:lake';
export const BUILT_IN_SIZE = {width: 640, height: 360} as const;

type Rgb = readonly [number, number, number];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth = (a: number, b: number, v: number): number => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** where the land ends and the water begins, as a share of the height */
const SHORE = 0.66;
/** ridges from the far to the near one: height of the line, how high its peaks are, how wide, roughness, colour */
const RIDGES: readonly (readonly [number, number, number, number, Rgb])[] = [
    [0.40, 0.17, 2.1, 0.9, [150, 178, 205]], [0.49, 0.13, 3.4, 2.3, [104, 142, 170]], [0.57, 0.09, 5.2, 4.1, [66, 108, 122]], [0.635, 0.05, 9, 5.7, [38, 76, 74]],
];
const ridge = (x: number, [base, high, wide, seed]: typeof RIDGES[number]): number =>
    base - high * (0.5 * Math.sin(x * wide + seed) + 0.27 * Math.abs(Math.sin(x * wide * 2.3 + seed * 3)) + 0.13 * Math.sin(x * wide * 5.1 + seed * 5) + 0.05 * Math.sin(x * wide * 13 + seed));
/** x, y, size, colours */
const BALLOONS: readonly (readonly [number, number, number, Rgb, Rgb])[] = [[0.42, 0.2, 0.062, [226, 92, 66], [250, 222, 160]], [1.32, 0.13, 0.036, [240, 178, 64], [250, 240, 214]]];

/** `x` from 0 to the width in heights, `y` from 0 to the shore. */
function above(x: number, y: number): Rgb {
    const sun = Math.hypot(x - 1.02, y - 0.34);
    let c = mix(mix([86, 146, 208], [186, 214, 226], smooth(0, 0.36, y)), [255, 226, 178], 0.75 * smooth(0.12, 0.46, y));
    c = mix(c, [255, 238, 196], 0.7 * Math.exp(-sun * sun * 22));
    c = mix(c, [255, 252, 236], smooth(0.05, 0.042, sun));
    for (const r of RIDGES) {
        const top = ridge(x, r), in_ = smooth(top - 0.0025, top + 0.0025, y);
        // mist lies in the valleys
        if (in_) c = mix(c, mix(r[4], [236, 226, 208], 0.55 * smooth(top, SHORE + 0.04, y)), in_);
    }
    for (const [bx, by, s, one, two] of BALLOONS) {
        const dx = (x - bx) / s, dy = (y - by) / s, wide = dy < 0 ? 1 : 1 - 0.62 * dy * dy;
        if (dy < 1.05 && Math.abs(dy) < 1.05) {
            const in_ = dy > 0 ? smooth(wide + 0.04, wide - 0.04, Math.abs(dx)) * smooth(1.05, 1, dy) : smooth(1.04, 0.96, Math.hypot(dx, dy));
            if (in_) c = mix(c, mix(Math.floor((dx / Math.max(0.2, Math.sqrt(Math.max(0.04, 1 - dy * dy * 0.8))) + 1) * 2.5) % 2 ? two : one, [40, 40, 70], 0.28 * smooth(-0.3, 1, dx)), in_);
        }
        if (Math.abs(dx) < 0.17 && dy > 1.28 && dy < 1.55) c = [96, 66, 44];
    }
    return c;
}

/** RGBA, sRGB, row 0 is the top. */
export function builtInPixels({width, height}: {width: number; height: number} = BUILT_IN_SIZE): Uint8ClampedArray<ArrayBuffer> {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        const y = (j + 0.5) / height, x = (i + 0.5) / height;
        let c: Rgb;
        if (y < SHORE) c = above(x, y);
        else {
            // the water shows it upside down, in ripples that grow towards the front
            const near = (y - SHORE) / (1 - SHORE), wave = Math.sin(260 * Math.sqrt(near + 0.02) + 3 * Math.sin(x * 7 + near * 9)) * near;
            c = mix(above(x + 0.012 * wave, Math.max(0, SHORE - (y - SHORE) * 1.15 - 0.016 * wave)), [28, 74, 96], 0.2 + 0.42 * near + 0.05 * wave);
        }
        out.set([c[0], c[1], c[2], 255], (j * width + i) * 4);
    }
    return out;
}

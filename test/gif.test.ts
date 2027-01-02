import {describe, expect, test} from 'vitest';
import {Reel, Shrinker, interlacedRows, isGif, readGif, stepsOf, within} from '../src/io/gif.ts';
import {FilmStrip} from '../src/view3d/film-strip.ts';
import {gifOf, largeGif, type GifOf} from './gif-kit.ts';

const RED = [255, 0, 0], GREEN = [0, 255, 0], BLUE = [0, 0, 255], WHITE = [255, 255, 255], PALETTE = [...RED, ...GREEN, ...BLUE, ...WHITE];
const LETTER: Record<string, string> = {'255,0,0,255': 'r', '0,255,0,255': 'g', '0,0,255,255': 'b', '255,255,255,255': 'w', '0,0,0,0': '.'};
const all = (n: number, v: number): number[] => Array.from({length: n}, () => v);
/** the picture after a frame, a letter for each pixel */
function seen(g: GifOf, ...at: number[]): string[] {
    const bytes = gifOf(g), reel = new Reel(bytes, readGif(bytes)!);
    return at.map(i => {
        reel.show(i);
        return Array.from({length: g.h}, (_, y) => Array.from({length: g.w}, (_, x) => LETTER[[...reel.pixels.subarray((y * g.w + x) * 4, (y * g.w + x) * 4 + 4)].join()] ?? '?').join('')).join('/');
    });
}

describe('a GIF is read', () => {
    test('size, times, rounds', () => {
        const g = readGif(gifOf({w: 3, h: 2, palette: PALETTE, loop: 0, frames: [{px: all(6, 0), cs: 7}, {px: all(6, 1), cs: 0}, {px: all(6, 1), cs: 1}, {px: all(6, 1), cs: 2}]}))!;
        expect([g.w, g.h, g.plays, g.frames.map(f => f.ms)]).toEqual([3, 2, Infinity, [70, 100, 100, 20]]);
        expect(readGif(gifOf({w: 1, h: 1, palette: PALETTE, frames: [{px: [0]}]}))!.plays).toBe(1);
        expect(readGif(gifOf({w: 1, h: 1, palette: PALETTE, loop: 2, frames: [{px: [0]}]}))!.plays).toBe(3);
    });
    test('every pixel, also where the codes grow and the table begins anew', () => {
        const w = 180, h = 120, palette = Array.from({length: 256}, (_, i) => [i, 255 - i, i ^ 85]).flat();
        let s = 7;
        const px = Uint8Array.from({length: w * h}, (_, i) => (i % 5 ? (s = (s * 1103515245 + 12345) & 0x7fffffff) >> 16 : i >> 8) & 255);
        const bytes = gifOf({w, h, palette, frames: [{px}]}), reel = new Reel(bytes, readGif(bytes)!);
        reel.show(0);
        expect(Array.from(px).findIndex((c, i) => reel.pixels[i * 4] !== c || reel.pixels[i * 4 + 1] !== 255 - c || reel.pixels[i * 4 + 3] !== 255)).toBe(-1);
        // one colour alone: every code is one that is not in the table yet
        expect(seen({w: 40, h: 1, palette: PALETTE, frames: [{px: all(40, 2)}]}, 0)).toEqual(['b'.repeat(40)]);
    });
    test('interlaced rows go where they belong', () => {
        expect([...interlacedRows(10)]).toEqual([0, 8, 4, 2, 6, 1, 3, 5, 7, 9]);
        const px = Array.from({length: 20}, (_, i) => Math.floor(i / 2) % 4);
        expect(seen({w: 2, h: 10, palette: PALETTE, frames: [{px, interlaced: true}]}, 0)).toEqual(seen({w: 2, h: 10, palette: PALETTE, frames: [{px}]}, 0));
    });
    test('see-through pixels leave what is there; a frame may have colours of its own', () => {
        expect(seen({w: 3, h: 1, palette: PALETTE, frames: [{px: [0, 0, 0]}, {px: [1, 3, 1], clear: 3}, {px: [0, 1, 1], palette: [...BLUE, ...WHITE], clear: 1}]}, 0, 1, 2)).toEqual(['rrr', 'grg', 'brg']);
    });
    test('what becomes of a frame: it stays, its area is cleared, or what was there comes back', () => {
        const next = (disposal: number) => seen({w: 4, h: 1, palette: PALETTE, frames: [{px: all(4, 0)}, {x: 1, w: 2, px: [1, 1], disposal}, {x: 3, w: 1, px: [2]}]}, 1, 2);
        expect(next(0)).toEqual(['rggr', 'rggb']);
        expect(next(1)).toEqual(['rggr', 'rggb']);
        expect(next(2)).toEqual(['rggr', 'r..b']);
        expect(next(3)).toEqual(['rggr', 'rrrb']);
    });
    test('going back begins anew', () => {
        expect(seen({w: 2, h: 1, palette: PALETTE, frames: [{px: [0, 3], clear: 3}, {px: [1, 1]}]}, 0, 1, 0)).toEqual(['r.', 'gg', 'r.']);
    });
    test('a frame that sticks out is cut off', () => {
        expect(seen({w: 3, h: 2, palette: PALETTE, frames: [{px: all(6, 0)}, {x: 2, y: 1, w: 3, h: 3, px: all(9, 1)}]}, 1)).toEqual(['rrr/rrg']);
    });
});

describe('broken files', () => {
    const good = gifOf({w: 20, h: 20, palette: PALETTE, loop: 0, frames: [0, 1, 2].map(c => ({px: Array.from({length: 400}, (_, i) => (i * i + c) % 4)}))});
    test('no GIF at all', () => {
        for (const b of [new Uint8Array(0), Uint8Array.from([1, 2, 3]), new TextEncoder().encode('GIF89a'), good.subarray(0, 30)]) expect(readGif(b)).toBeNull();
        expect([isGif(good), isGif(Uint8Array.from([0xff, 0xd8, 0xff]))]).toEqual([true, false]);
    });
    test('cut off anywhere, or with wrong bytes in it: never an exception, never outside of the picture', () => {
        const tried = (b: Uint8Array): void => {
            const g = readGif(b);
            if (!g || g.w * g.h > 1e6) return;
            const reel = new Reel(b, g);
            g.frames.forEach((_, i) => reel.show(i));
            expect(reel.pixels.length).toBe(g.w * g.h * 4);
        };
        for (let n = 0; n < good.length; n++) tried(good.subarray(0, n));
        let s = 1;
        for (let k = 0; k < 3000; k++) {
            const b = Uint8Array.from(good);
            for (let j = 0; j < 3; j++) b[13 + ((s = (s * 48271) % 2147483647) % (b.length - 13))] = (s >> 8) & 255;
            tried(b);
        }
    });
    test('a frame of 65535 × 65535 in a small file is not unpacked', () => {
        const b = gifOf({w: 2, h: 2, palette: PALETTE, frames: [{px: all(4, 0)}, {px: all(4, 1)}]}), at = b.lastIndexOf(0x2c);
        b.set([255, 255, 255, 255], at + 5);
        expect(readGif(b)!.frames).toHaveLength(1);
    });
});

test('no more than 25 pictures in a second, and the whole takes as long as before', () => {
    const steps = (...ms: number[]) => stepsOf(ms.map(v => ({ms: v})), 40).map(s => [s.frame, s.ms]);
    expect(steps(100, 40, 70)).toEqual([[0, 100], [1, 40], [2, 70]]);
    expect(steps(20, 20, 20, 20, 20)).toEqual([[1, 40], [4, 60]]);
    expect(steps(30)).toEqual([[0, 30]]);
    expect(steps(100, 10)).toEqual([[1, 110]]);
});
test('made smaller every pixel is the mean of those it covers, on black', () => {
    expect([within(800, 450, 640), within(300, 900, 640), within(100, 50, 640)]).toEqual([[640, 360], [213, 640], [100, 50]]);
    const px = new Uint8ClampedArray([200, 100, 0, 255, 100, 100, 0, 255, 0, 0, 200, 255, 0, 0, 200, 0]), out = new Uint8Array(4);
    new Shrinker(4, 1, 1, 1).run(px, out);
    expect([...out]).toEqual([75, 50, 50, 255]);
    const same = new Uint8Array(16);
    new Shrinker(4, 1, 4, 1).run(px, same);
    expect([...same]).toEqual([200, 100, 0, 255, 100, 100, 0, 255, 0, 0, 200, 255, 0, 0, 0, 255]);
});

describe('a strip of film', () => {
    test('goes round as often as the file says, and says which one is the last', () => {
        const of = (loop?: number) => FilmStrip.of(gifOf({w: 2, h: 1, palette: PALETTE, ...(loop === undefined ? {} : {loop}), frames: [{px: [0, 0]}, {px: [1, 1]}]}), 640, 40)!;
        const run = (s: FilmStrip, n: number) => Array.from({length: n}, () => { const p = s.next(); return p && `${new Uint8Array(p.pixels)[0] ? 'r' : 'g'}${p.last ? '!' : ''}`; });
        expect(run(of(), 3)).toEqual(['r', 'g!', null]);
        expect(run(of(1), 5)).toEqual(['r', 'g', 'r', 'g!', null]);
        expect(run(of(0), 5)).toEqual(['r', 'g', 'r', 'g', 'r']);
    });
    test('800 × 450 with 200 frames needs one canvas, not two hundred', () => {
        const bytes = largeGif(800, 450, 200), strip = FilmStrip.of(bytes, 640, 40)!;
        let used: ArrayBuffer | undefined;
        const from = performance.now();
        for (let i = 0; i < 210; i++) used = strip.next(used)!.pixels;
        console.info(`GIF 800 × 450, 200 frames: file ${(bytes.length / 1e6).toFixed(1)} MB, held for unpacking ${(strip.holds / 1e6).toFixed(1)} MB, a picture ${(used!.byteLength / 1e6).toFixed(2)} MB, ${((performance.now() - from) / 210).toFixed(1)} ms each; all frames unpacked would be ${200 * 800 * 450 * 4 / 1e6} MB`);
        expect([strip.width, strip.height, strip.steps.length]).toEqual([640, 360, 200]);
        expect(strip.holds).toBeLessThan(2e6);
    });
});

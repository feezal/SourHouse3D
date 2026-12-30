// The icons the page names are there, as large as their names say, and the drawing the tools write is the one that is checked in.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {describe, expect, it} from 'vitest';

const ROOT = join(import.meta.dirname, '..'), read = (path: string) => readFileSync(join(ROOT, path));
const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

describe('artwork', () => {
    it('the page names icons that exist, in the sizes it says', () => {
        const page = read('index.html').toString(), named = [...page.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="\.\/([^"]+)"/g)].map(m => m[1]!);
        expect(named).toEqual(['favicon.ico', 'favicon.svg', 'icon-180.png']);
        for (const name of named) expect(read(`public/${name}`).length, name).toBeGreaterThan(500);
        expect(size(read('public/icon-180.png'))).toEqual([180, 180]);
        const manifest = JSON.parse(read('public/manifest.json').toString()) as {icons: {src: string; sizes: string; purpose?: string}[]};
        for (const icon of manifest.icons) expect(size(read(`public/${icon.src.slice(2)}`)).join('x'), icon.src).toBe(icon.sizes);
        expect(manifest.icons.filter(i => i.purpose === 'maskable')).toHaveLength(2);
    });
    it('favicon.ico holds 16, 32 and 48 px', () => {
        const ico = read('public/favicon.ico');
        expect(Array.from({length: ico.readUInt16LE(4)}, (_, i) => ico[6 + 16 * i])).toEqual([16, 32, 48]);
    });
    it('the favicon follows light and dark, and has a drawing of its own for a tab', () => {
        const svg = read('public/favicon.svg').toString();
        expect(svg).toContain('prefers-color-scheme:dark');
        expect(svg).toContain('max-width:20px');
    });
    it('the desktop application has the pictures drawn for small sizes', () => {
        for (const s of [16, 24, 32, 48]) expect(size(read(`desktop/build/small/${s}.png`))).toEqual([s, s]);
        expect(size(read('desktop/build/mark.png'))).toEqual([1024, 1024]);
    });
    it('the social preview is 1280 × 640 and under 1 MB', () => {
        const png = read('docs/images/social-preview.png');
        expect(size(png)).toEqual([1280, 640]);
        expect(png.length).toBeLessThan(1_000_000);
    });
});

#!/usr/bin/env node
// Makes the pictures from the drawings, with the browser the tests use: the icons of the page and of the desktop application,
// favicon.ico, the header of the README for light and dark, and the social preview. After tools/build.mjs:
//   node artwork/tools/raster.mjs
import {chromium} from '@playwright/test';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {ico} from '../../desktop/scripts/icons.mjs';
import {launchOptions} from '../../scripts/browser.mjs';
import {HEADER, ICO, PICTURES} from './build.mjs';

const ROOT = join(import.meta.dirname, '..'), REPO = join(ROOT, '..');
const watchdog = setTimeout(() => { console.error('timed out'); process.exit(1); }, 170_000);
const browser = await chromium.launch({...launchOptions(), args: []});
/** the drawing at `width` × `height` px; `scale` more pixels than that */
async function picture(file, width, height, {opaque = '', scale = 1, jpeg = 0} = {}) {
    const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: scale});
    // as a file of its own, so that a drawing's own pictures are found beside it
    await page.goto(`file://${join(ROOT, file)}`);
    await page.addStyleTag({content: `svg { width: ${width}px; height: ${height}px; background: ${opaque || 'transparent'}; }`}).catch(() => undefined);
    await page.evaluate(([w, h]) => { const s = document.documentElement; s.setAttribute('width', w); s.setAttribute('height', h); return Promise.all([...document.images].map(i => i.decode?.())); }, [width, height]);
    await page.waitForTimeout(200);
    const data = await page.screenshot(jpeg ? {type: 'jpeg', quality: jpeg} : {omitBackground: !opaque});
    await page.close();
    return data;
}
const write = (path, data) => { mkdirSync(join(REPO, path, '..'), {recursive: true}); writeFileSync(join(REPO, path), data); console.log(path, data.length); };

for (const [from, to, size, how] of PICTURES) write(to, await picture(from, size, size, how));
const sizes = [];
for (const [size, from] of ICO) sizes.push([size, await picture(from, size, size)]);
write('public/favicon.ico', ico(sizes));
if (existsSync(join(ROOT, 'out/social-light.svg'))) {
    // shown about 830 px wide on GitHub: 1.5 times that stays sharp on a dense screen and small as a file
    for (const theme of ['light', 'dark']) write(`docs/images/header-${theme}.jpg`, await picture(`out/header-${theme}.svg`, HEADER.W, HEADER.H, {scale: 1.25, jpeg: 86}));
    write('docs/images/social-preview.png', await picture('out/social-light.svg', 1280, 640, {opaque: '#fff'}));
}
clearTimeout(watchdog);
await browser.close();

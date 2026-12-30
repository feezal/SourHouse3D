#!/usr/bin/env node
// The picture of the shipped example house for the banners, taken with the application itself: the ground floor in 3D from obliquely
// above, the roof and the upper storey off, and nothing of the application around it. With a dev server up:
//   node artwork/tools/capture.mjs <port>
import {chromium} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {launchOptions} from '../../scripts/browser.mjs';

// the bar of the storeys floats over the right edge of the view
const BAR = 76;
const port = process.argv[2] || 5173, out = join(import.meta.dirname, '../shots');
mkdirSync(out, {recursive: true});
const watchdog = setTimeout(() => { console.error('timed out'); process.exit(1); }, 110_000);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({viewport: {width: 1600, height: 1000}, deviceScaleFactor: 2, locale: 'en-GB', colorScheme: 'light'});
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
await page.goto(`http://localhost:${port}/`);
await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
await page.evaluate(async () => { await window.sourhouse.editor.run('file.demo'); });
await page.waitForTimeout(1200);
await page.evaluate(() => { const e = window.sourhouse.editor; e.set({layout: '3d'}); e.showWhole(); e.lookAt({to: 'fit'}); });
await page.waitForTimeout(2500);
await page.evaluate(() => { const e = window.sourhouse.editor; e.set({levels: 'current', showRoof: false}); e.lookAt({to: 'fit'}); });
// the textures of the ground and the trees come a moment after the house
await page.waitForTimeout(6000);
// everything in the view that is not the picture itself goes
const box = await page.evaluate(() => {
    const walk = root => { for (const el of root.querySelectorAll('*')) { if (el.matches('sh-view3d')) return el; const r = el.shadowRoot && walk(el.shadowRoot); if (r) return r; } return null; };
    const el = walk(document);
    for (const c of el.shadowRoot.children) if (!['CANVAS', 'STYLE'].includes(c.tagName)) c.style.visibility = 'hidden';
    const b = el.getBoundingClientRect();
    return {x: b.x, y: b.y, width: b.width, height: b.height};
});
await page.waitForTimeout(300);
await page.screenshot({path: join(out, 'storey.jpg'), type: 'jpeg', quality: 92, clip: {...box, width: box.width - BAR}});
clearTimeout(watchdog);
await browser.close();

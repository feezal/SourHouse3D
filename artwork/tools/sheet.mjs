#!/usr/bin/env node
// One sheet to look at everything that was made, as it lies in the repository: node artwork/tools/sheet.mjs <port> <out.png>
// (after build.mjs and raster.mjs, with a dev server up for the about line).
import {chromium} from '@playwright/test';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {makeIcons} from '../../desktop/scripts/icons.mjs';
import {launchOptions} from '../../scripts/browser.mjs';

const [port, target] = process.argv.slice(2), ROOT = join(import.meta.dirname, '..'), REPO = join(ROOT, '..'), OUT = join(ROOT, 'out');
mkdirSync(OUT, {recursive: true});
const watchdog = setTimeout(() => { console.error('timed out'); process.exit(1); }, 170_000);

// what the desktop application really gets
makeIcons(join(OUT, 'made'));
const ico = file => { const b = readFileSync(file); return Array.from({length: b.readUInt16LE(4)}, (_, i) => [b[6 + 16 * i] || 256, b.subarray(b.readUInt32LE(18 + 16 * i), b.readUInt32LE(18 + 16 * i) + b.readUInt32LE(14 + 16 * i))]); };
const icns = file => { const b = readFileSync(file), out = {}; for (let at = 8; at < b.length; at += b.readUInt32BE(at + 4)) out[b.toString('latin1', at, at + 4)] = b.subarray(at + 8, at + b.readUInt32BE(at + 4)); return out; };
const uri = (data, type = 'image/png') => `data:${type};base64,${Buffer.from(data).toString('base64')}`;
const file = path => uri(readFileSync(join(REPO, path)), path.endsWith('.jpg') ? 'image/jpeg' : path.endsWith('.svg') ? 'image/svg+xml' : 'image/png');
const win = new Map(ico(join(OUT, 'made/icon.ico'))), fav = new Map(ico(join(REPO, 'public/favicon.ico'))), house = new Map(ico(join(OUT, 'made/house.ico'))), mac = icns(join(OUT, 'made/icon.icns')), macHouse = icns(join(OUT, 'made/house.icns'));

const browser = await chromium.launch(launchOptions());
// favicon.svg as a tab shows it: small and large, light and dark
const tab = {};
for (const scheme of ['light', 'dark']) for (const size of [16, 32]) {
    const page = await browser.newPage({viewport: {width: size, height: size}, colorScheme: scheme});
    await page.setContent(`<body style="margin:0;background:transparent"><img src="${file('public/favicon.svg')}" width="${size}" height="${size}" style="display:block">`);
    await page.waitForTimeout(150);
    tab[`${scheme}${size}`] = await page.screenshot({omitBackground: true});
    await page.close();
}
// the about line of the page, in the menu at the top right
const about = {};
for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({viewport: {width: 1200, height: 800}, deviceScaleFactor: 2, locale: 'en-GB', colorScheme: scheme});
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => { await window.sourhouse.editor.run('file.demo'); });
    await page.waitForTimeout(1500);
    await page.locator('#more').click();
    await page.waitForTimeout(400);
    about[scheme] = await page.locator('.menu.more').screenshot();
    await page.close();
}

const img = (src, size, more = '') => `<img src="${src}" width="${size}" height="${size}" style="${more}">`;
const big = (src, size, k) => `<img src="${src}" width="${size * k}" height="${size * k}" style="image-rendering: pixelated">`;
const cell = (what, label) => `<figure>${what}<figcaption>${label}</figcaption></figure>`;
const both = body => `<div class="pair"><div class="light">${body}</div><div class="dark">${body}</div></div>`;
const smalls = [16, 32, 48].map(s => cell(img(uri(fav.get(s)), s), `${s}`)).join('') + [16, 32].map(s => cell(big(uri(fav.get(s)), s, s === 16 ? 8 : 4), `${s}, enlarged`)).join('');
const tabs = s => [16, 32].map(n => cell(img(uri(tab[`${s}${n}`]), n), `${n}`)).join('') + cell(big(uri(tab[`${s}16`]), 16, 8), '16, enlarged') + cell(big(uri(tab[`${s}32`]), 32, 4), '32, enlarged');
const bar = (pictures, label, more = '') => cell(`<div class="bar" style="${more}">${pictures}</div>`, label);
const html = `<!doctype html><meta charset="utf-8"><style>
    body { margin: 0; font: 13px/1.4 system-ui, sans-serif; width: 1800px; background: #fff; color: #27272a; }
    h1 { font-size: 22px; margin: 0; padding: 28px 40px 0; } h2 { font-size: 15px; margin: 0; padding: 26px 40px 6px; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; } .pair > div { padding: 18px 40px; display: flex; gap: 26px; align-items: flex-end; flex-wrap: wrap; }
    .light { background: #fff; color: #63636b; } .dark { background: #19191b; color: #a1a1aa; }
    figure { margin: 0; display: flex; flex-direction: column; gap: 8px; align-items: flex-start; } figcaption { font-size: 12px; }
    img { display: block; } .wide img { width: 820px; height: auto; border-radius: 6px; }
    .bar { display: flex; gap: 14px; align-items: center; padding: 8px 14px; border-radius: 10px; }
    .mask { overflow: hidden; width: 96px; height: 96px; } .mask img { width: 96px; height: 96px; }
    .about img { width: auto; height: 330px; border-radius: 8px; }
</style>
<h1>SourHouse3D: the artwork, as it is in the repository</h1>
<h2>Icon of the page: favicon.ico (16, 32, 48), each drawn for its size</h2>${both(smalls)}
<h2>favicon.svg as a tab shows it: left in a light browser, right in a dark one</h2><div class="pair"><div class="light">${tabs('light')}</div><div class="dark">${tabs('dark')}</div></div>
<h2>Touch icon (180, opaque), icon-192 and icon-512 (shown at 256)</h2>${both(cell(img(file('public/icon-180.png'), 180), 'icon-180.png, as iOS gets it') + cell(img(file('public/icon-180.png'), 90, 'border-radius: 22%'), 'as iOS shows it') + cell(img(file('public/icon-192.png'), 192), 'icon-192.png') + cell(img(file('public/icon-512.png'), 256), 'icon-512.png'))}
<h2>Android: the maskable icon, whole, and cut round, as a squircle and as a rounded square</h2>${both(cell(img(file('public/icon-maskable-512.png'), 96), 'whole') + ['50%', '38%', '18%'].map(r => cell(`<div class="mask" style="border-radius: ${r}">${img(file('public/icon-maskable-512.png'), 96)}</div>`, `radius ${r}`)).join(''))}
<h2>Windows: icon.ico (16 to 48 drawn for their size, from 64 the tile), and house.ico for a .sourhouse file</h2>${both(
    bar([16, 24, 32].map(s => img(uri(win.get(s)), s)).join(''), 'title bar, taskbar, list', 'background: #88888833') + [48, 64, 128].map(s => cell(img(uri(win.get(s)), s), `${s}`)).join('') + cell(img(uri(win.get(256)), 160), '256 at 160')
    + cell(big(uri(win.get(16)), 16, 6), '16, enlarged') + cell(big(uri(win.get(24)), 24, 4), '24, enlarged') + [16, 32, 48, 128].map(s => cell(img(uri(house.get(s)), s), `file ${s}`)).join(''))}
<h2>macOS: icon.icns (the tile with room around it; 16 and 32 drawn for their size), in a dock; house.icns</h2>${both(
    bar(img(uri(mac.ic08), 64) + img(uri(mac.ic07), 48), 'dock', 'background: #8888884d; border-radius: 18px') + cell(img(uri(mac.ic09), 160), '512 at 160') + cell(img(uri(mac.icp4), 16), '16') + cell(img(uri(mac.ic11), 32), '32') + cell(big(uri(mac.icp4), 16, 6), '16, enlarged') + cell(img(uri(macHouse.ic08), 128), 'file, 256 at 128') + cell(img(uri(macHouse.ic11), 32), 'file 32'))}
<h2>Linux: icons/&lt;size&gt;.png</h2>${both(bar([16, 24, 32, 48].map(s => img(file(`desktop/build/small/${s}.png`), s)).join(''), 'panel, list', 'background: #88888833') + cell(img(uri(readFileSync(join(OUT, 'made/icons/64x64.png'))), 64), '64') + cell(img(uri(readFileSync(join(OUT, 'made/icons/128x128.png'))), 128), '128') + cell(img(uri(readFileSync(join(OUT, 'made/icons/512x512.png'))), 160), '512 at 160'))}
<h2>Header of the README: light and dark</h2><div class="pair wide"><div class="light">${cell(`<img src="${file('docs/images/header-light.jpg')}">`, 'docs/images/header-light.jpg')}</div><div class="dark">${cell(`<img src="${file('docs/images/header-dark.jpg')}">`, 'docs/images/header-dark.jpg')}</div></div>
<h2>Social preview for GitHub, 1280 × 640, and the about line of the page (the end of the menu at the top right), light and dark</h2>
<div class="pair wide"><div class="light">${cell(`<img src="${file('docs/images/social-preview.png')}">`, 'docs/images/social-preview.png')}</div><div class="light about">${cell(`<img src="${uri(about.light)}">`, 'light')}${cell(`<img src="${uri(about.dark)}">`, 'dark')}</div></div>`;
writeFileSync(join(OUT, 'sheet.html'), html);
const page = await browser.newPage({viewport: {width: 1800, height: 1000}});
await page.goto(`file://${join(OUT, 'sheet.html')}`);
await page.waitForTimeout(500);
await page.screenshot({path: target, fullPage: true});
clearTimeout(watchdog);
await browser.close();

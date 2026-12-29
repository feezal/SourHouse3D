#!/usr/bin/env node
// A picture of the catalogue's contact sheet (dev/catalog.ts lists the options):
//   node scripts/catalog-shot.mjs <port> <out.png> 'set=seating&cols=5'
// SH_SHEET=parts.html: doors, windows and stairs instead (dev/parts.ts)
import {chromium} from '@playwright/test';
import {launchOptions} from './browser.mjs';

const [port, out, query = ''] = process.argv.slice(2);
const o = new URLSearchParams(query), cell = Number(o.get('cell') ?? 280), cols = Number(o.get('cols') ?? 5);
const watchdog = setTimeout(() => {
    console.error('timed out after 60 s');
    process.exit(1);
}, 60_000);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({viewport: {width: cols * (cell + 6) + 6, height: 600}});
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
page.on('console', m => m.type() === 'error' && console.log(m.text()));
await page.goto(`http://localhost:${port}/${process.env.SH_SHEET ?? 'catalog.html'}?${query}`);
await page.waitForSelector('body[data-ready]', {timeout: 50_000});
await page.screenshot({path: out, fullPage: true});
clearTimeout(watchdog);
await browser.close();

#!/usr/bin/env node
// A screenshot of the running app, for looking at one's own work:
//   node scripts/shot.mjs <port> <out.png> ['js run in the page, with `editor` in scope; may be async'] [WxH] [dark]
import {chromium} from '@playwright/test';
import {launchOptions} from './browser.mjs';

const [port, out, js = '', size = '1440x900', theme = 'light'] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const watchdog = setTimeout(() => {
    console.error('timed out after 45 s');
    process.exit(1);
}, 45_000);
const browser = await chromium.launch(launchOptions());
const page = await browser.newPage({viewport: {width, height}, locale: 'de-DE', colorScheme: theme});
page.on('pageerror', e => console.log('PAGE ERROR', e.message));
page.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text()));
await page.goto(`http://localhost:${port}/`);
await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
if (js) {
    const r = await page.evaluate(`(async () => { const editor = window.sourhouse.editor; ${js} })()`);
    if (r !== undefined) console.log(JSON.stringify(r));
}
await page.waitForTimeout(900);
await page.screenshot({path: out});
clearTimeout(watchdog);
await browser.close();

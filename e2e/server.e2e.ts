import http from 'node:http';
import type {AddressInfo} from 'node:net';
import {expect, test, type Browser, type Page} from '@playwright/test';
import {backend, fakeModel, type Asked, type Backend} from '../test/server-kit.ts';

// Everything real but the model: the server of server/, and in front of it what nginx does in life.
const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz';
const words = (text: string): string => ([
    ['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 10, output_tokens: 1}}}],
    ['content_block_start', {index: 0, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index: 0, delta: {type: 'text_delta', text}}], ['content_block_stop', {index: 0}],
    ['message_delta', {delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 5}}], ['message_stop', {}],
] as [string, object][]).map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');

interface Site { url: string; asked: Asked[]; b: Backend; stop(): Promise<void> }
async function site(pages: string): Promise<Site> {
    const m = await fakeModel((_, res) => { res.writeHead(200, {'content-type': 'text/event-stream'}); res.end(words('Hallo vom Server')); });
    const b = await backend({SH_UPSTREAM: m.url}), page = new URL(pages);
    const front = http.createServer((req, res) => {
        const api = req.url!.startsWith('/api/'), to = http.request({host: api ? '127.0.0.1' : page.hostname, port: api ? b.port : page.port, path: req.url, method: req.method, headers: api ? req.headers : {...req.headers, host: page.host}}, r => {
            res.writeHead(r.statusCode!, r.headers);
            r.pipe(res);
        });
        to.on('error', () => res.destroy());
        res.on('close', () => to.destroy());
        req.pipe(to);
    });
    await new Promise<void>(go => front.listen(0, go));
    return {url: `http://localhost:${(front.address() as AddressInfo).port}`, asked: m.asked, b, stop: async () => { front.closeAllConnections(); front.close(); m.stop(); await b.stop(); }};
}
let s: Site;
test.beforeEach(async ({baseURL}) => { s = await site(baseURL!); });
test.afterEach(() => s.stop());

async function desktop(browser: Browser, key: string): Promise<Page> {
    const page = await (await browser.newContext({locale: 'de-DE', viewport: {width: 1440, height: 900}})).newPage();
    await page.addInitScript(k => { if (k && !localStorage.getItem('sh.assistant')) localStorage.setItem('sh.assistant', JSON.stringify({key: k})); }, key);
    await page.goto(s.url);
    await page.locator('#assistant').first().click();
    return page;
}
const phone = async (browser: Browser): Promise<Page> => {
    const page = await (await browser.newContext({locale: 'de-DE', viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true})).newPage();
    await page.goto(s.url);
    return page;
};
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/server-${name}.png`}); };

test('the key moves from this browser to the server with one click, and the phone just works', async ({browser}) => {
    const page = await desktop(browser, KEY), panel = page.locator('sh-assistant-panel');
    await expect(panel.locator('#move-key')).toBeVisible();
    await shot(page, 'move');
    await panel.locator('#move-key').click();
    await expect(panel.locator('.move')).toBeHidden();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('sk-ant');
    await panel.locator('#setup').click();
    await expect(panel.locator('#key-there')).toContainText('„wxyz“');
    await shot(page, 'setup');

    const p = await phone(browser), chat = p.locator('sh-assistant-panel');
    await expect(chat.locator('textarea')).toBeVisible();
    await chat.locator('textarea').fill('Hallo');
    await chat.locator('#send').click();
    await expect(chat.locator('.it .text')).toHaveText('Hallo vom Server');
    expect(s.asked[0]!.headers['x-api-key']).toBe(KEY);
    await expect(chat.locator('.setup')).toBeHidden();
    await chat.locator('#setup').click();
    await shot(p, 'phone-setup');

    // away again, after a question: then no device has one
    await panel.locator('#drop-key').click();
    await expect(panel.locator('#drop-yes')).toBeVisible();
    await panel.locator('#drop-yes').click();
    await expect(panel.locator('#store-key')).toBeVisible();
    await shot(page, 'none');
    await p.reload();
    await expect(chat.locator('#store-key')).toBeVisible();
    await expect(chat.locator('#start')).toBeDisabled();
});
test('a new key goes to the server and never into the browser; what is no key is refused', async ({browser}) => {
    const page = await desktop(browser, ''), panel = page.locator('sh-assistant-panel');
    await panel.locator('#key').fill('oops');
    await panel.locator('#store-key').click();
    await expect(panel.locator('.fault')).toBeVisible();
    await panel.locator('#key').fill(KEY);
    await panel.locator('#key').press('Enter');
    await expect(panel.locator('#key-there')).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('for-tests-only');
    await panel.locator('#other-key').click();
    await panel.locator('#key').fill(KEY.replace('wxyz', 'abcd'));
    await panel.locator('#store-key').click();
    await expect(panel.locator('#key-there')).toContainText('„abcd“');
});
test('who wants to keep the key here is not asked again', async ({browser}) => {
    const page = await desktop(browser, KEY), panel = page.locator('sh-assistant-panel');
    await panel.locator('#keep-here').click();
    await expect(panel.locator('.move')).toBeHidden();
    await page.reload();
    if (!await panel.isVisible()) await page.locator('#assistant').first().click();
    await expect(panel.locator('textarea')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(panel.locator('.move')).toBeHidden();
    expect(await (await fetch(`${s.b.url}/api/status`, {headers: {'x-sourhouse': '1'}})).json()).toMatchObject({key: false});
});

// The conversation about a house on two devices, with the real server between them. The model is played by this file.
import {expect, test, type Browser, type BrowserContext, type Page} from '@playwright/test';
import type {ServerResponse} from 'node:http';
import type {Asked} from '../test/server-kit.ts';
import {site, words, type Site} from './server-site.ts';

const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz';
const PHONE = {viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'};
const tool = (name: string, input: unknown): string => ([
    ['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 10, output_tokens: 1}}}],
    ['content_block_start', {index: 0, content_block: {type: 'thinking', thinking: '', signature: ''}}], ['content_block_delta', {index: 0, delta: {type: 'thinking_delta', thinking: 'Erst die Wände'}}],
    ['content_block_delta', {index: 0, delta: {type: 'signature_delta', signature: 'EqQBsigned=='}}], ['content_block_stop', {index: 0}],
    ['content_block_start', {index: 1, content_block: {type: 'tool_use', id: `t${Math.random()}`, name, input: {}}}], ['content_block_delta', {index: 1, delta: {type: 'input_json_delta', partial_json: JSON.stringify(input)}}], ['content_block_stop', {index: 1}],
    ['message_delta', {delta: {stop_reason: 'tool_use', stop_sequence: null}, usage: {output_tokens: 5}}], ['message_stop', {}],
] as [string, object][]).map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');
const HOUSE = tool('change_house', {summary: 'Haus bauen', operations: [{op: 'house', x: 0, y: 0, width: 10, depth: 8}]});

let s: Site, script: (string | 'wait')[] = [], waiting: ServerResponse[] = [];
const open: BrowserContext[] = [];
test.beforeEach(async ({baseURL}) => {
    script = [];
    waiting = [];
    s = await site(baseURL!, true, (_: Asked, res) => {
        const next = script.shift() ?? words('Mehr nicht.');
        res.writeHead(200, {'content-type': 'text/event-stream'});
        if (next === 'wait') waiting.push(res);
        else res.end(next);
    }, {SH_HELD: '4000'});
});
test.afterEach(async () => {
    for (const c of open.splice(0)) await c.close();
    await s.stop();
});
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/chats-${name}.png`}); };
const signIn = async (page: Page, user = 'Anna') => {
    s.p.user = user;
    await page.goto(s.url);
    await expect.poll(() => page.request.get(`${s.url}/api/status`, {headers: {'x-sourhouse': '1'}}).then(r => r.json()).then((j: {user?: {name: string}}) => j.user?.name)).toBe(user);
    await expect(page.locator('sh-top-bar')).toBeAttached();
    await page.waitForLoadState('networkidle', {timeout: 1500}).catch(() => undefined);
};
const context = async (browser: Browser, phone = false): Promise<Page> => {
    const c = await browser.newContext({locale: 'de-DE', ...(phone ? PHONE : {})});
    open.push(c);
    return c.newPage();
};
const device = async (browser: Browser, user = 'Anna', phone = false): Promise<Page> => {
    const page = await context(browser, phone);
    await signIn(page, user);
    await giveKey(page);
    await talk(page);
    return page;
};
const panel = (page: Page) => page.locator('sh-assistant-panel');
/** the assistant open and ready, on a page that is just loaded */
const talk = async (page: Page) => {
    await page.reload();
    // the shell brings it along a moment after the editor
    await page.waitForFunction(() => window.sourhouse?.editor.actions.has('view.assistant'));
    if (!await panel(page).count()) await page.evaluate(() => window.sourhouse.editor.run('view.assistant'));
    const start = panel(page).locator('#start');
    await expect(panel(page).locator('#start:enabled, textarea').first()).toBeVisible();
    if (await start.count()) await start.click();
    await expect(panel(page).locator('textarea')).toBeVisible();
};
const giveKey = (page: Page) => page.request.put(`${s.url}/api/key`, {headers: {'x-sourhouse': '1'}, data: {key: KEY}});
const ask = async (page: Page, text: string) => {
    await panel(page).locator('textarea').fill(text);
    await panel(page).locator('#send').click();
};
const said = (page: Page) => panel(page).locator('.it .text');
const walls = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).length);
/** the messages of the nth request to the model */
const sent = (n: number) => (JSON.parse(s.asked[n]!.body) as {messages: unknown[]}).messages;

test('begun at the desk with a photo, gone on with on the phone, and back', async ({browser}) => {
    const a = await device(browser);
    script = [HOUSE, words('Das Haus steht.'), words('Gern, größer.'), words('Und wieder hier.')];
    const jpeg = Buffer.from(await a.evaluate(() => {
        const c = Object.assign(document.createElement('canvas'), {width: 1200, height: 900}), g = c.getContext('2d')!;
        for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 7} 60% 50%)`; g.fillRect(i * 31 % 1200, i * 17 % 900, 90, 70); }
        return c.toDataURL('image/jpeg', 0.9).split(',')[1]!;
    }), 'base64');
    await panel(a).locator('#files').setInputFiles({name: 'Skizze.jpg', mimeType: 'image/jpeg', buffer: jpeg});
    await expect(panel(a).locator('.box .thumb img')).toBeVisible();
    await ask(a, 'Bau ein Haus');
    await expect(said(a)).toHaveText('Das Haus steht.');
    const b = await device(browser, 'Ben', true);
    // Ben has not worked on it yet
    await b.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await b.locator('sh-projects article .open').click();
    await expect(said(b)).toHaveText('Das Haus steht.');
    await expect(panel(b).locator('.me .thumb img')).toBeVisible();
    await expect(panel(b).locator('.me .by')).toHaveText('Anna');
    await shot(b, 'phone');
    await ask(b, 'Mach es größer');
    await expect(said(b).last()).toHaveText('Gern, größer.');
    // word for word, with the photo and what the model thought
    const before = sent(1), now = sent(2);
    expect(now.slice(0, before.length)).toEqual(before);
    expect(JSON.stringify(before)).toContain('EqQBsigned==');
    expect(JSON.stringify(now.at(-1))).not.toContain('has changed the house');
    await expect(said(a).last()).toHaveText('Gern, größer.');
    await ask(a, 'Danke');
    await expect(said(b).last()).toHaveText('Und wieder hier.');
    // nothing of it is in the house itself
    const id = await a.evaluate(() => sessionStorage.getItem('sh.project')), house = await (await a.request.get(`${s.url}/api/projects/${id}`, {headers: {'x-sourhouse': '1'}})).text();
    expect(house).not.toContain('Bau ein Haus');
    expect(s.b.log()).not.toContain('Bau ein Haus');
    // begun anew: on both
    await panel(b).locator('#new').click();
    await expect(said(a)).toHaveCount(0);
    await talk(a);
    await a.waitForTimeout(800);
    await expect(said(a)).toHaveCount(0);
});
test('one answer at a time; and when that device is gone, another one goes on', async ({browser}) => {
    const a = await device(browser);
    script = [HOUSE, words('Eins.')];
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    const b = await device(browser);
    await expect(said(b)).toHaveText('Eins.');
    script = [HOUSE.replace('Haus bauen', 'Zweites Haus'), 'wait', words('Fertig auf dem anderen.')];
    await ask(a, 'Weiter');
    await expect.poll(() => waiting.length).toBe(1);
    await expect(panel(b).locator('.elsewhere')).toContainText('Anna, Computer');
    await expect(panel(b).locator('.step.done, .step.partly, .step.failed')).toHaveCount(2);
    await panel(b).locator('textarea').fill('Ich auch');
    await expect(panel(b).locator('#send')).toBeDisabled();
    await shot(b, 'elsewhere');
    // the power is gone: nothing says goodbye
    await a.context().setOffline(true);
    await expect(panel(b).locator('.go')).toBeVisible({timeout: 15_000});
    await expect(panel(b).locator('.elsewhere')).toHaveCount(0);
    await panel(b).locator('.go').click();
    await expect(said(b).last()).toHaveText('Fertig auf dem anderen.');
    await expect(panel(b).locator('textarea')).toHaveValue('Ich auch');
    await a.context().setOffline(false);
    await a.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(said(a).last()).toHaveText('Fertig auf dem anderen.', {timeout: 30_000});
    await expect(panel(a).locator('.elsewhere')).toHaveCount(0);
});
test('both send at the same moment: one is answered, the words of the other stay in the field', async ({browser}) => {
    const a = await device(browser);
    script = [HOUSE, words('Eins.')];
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    const b = await device(browser);
    await expect(said(b)).toHaveText('Eins.');
    script = ['wait', 'wait'];
    await panel(a).locator('textarea').fill('von A');
    await panel(b).locator('textarea').fill('von B');
    // a press that comes to nothing if the other one was faster: `locator.click` would wait for the button to come back, and send then
    const [sendA, sendB] = await Promise.all([a, b].map(p => panel(p).locator('#send').elementHandle()));
    await Promise.all([sendA, sendB].map(s => s!.evaluate(e => (e as HTMLElement).click())));
    await expect.poll(() => waiting.length).toBe(1);
    await a.waitForTimeout(700);
    expect(waiting).toHaveLength(1);
    waiting[0]!.end(words('Zwei.'));
    await expect(said(a).last()).toHaveText('Zwei.');
    await expect(said(b).last()).toHaveText('Zwei.');
    const left = [await panel(a).locator('textarea').inputValue(), await panel(b).locator('textarea').inputValue()];
    expect(left.filter(Boolean)).toHaveLength(1);
    await expect(panel(a).locator('.me')).toHaveCount(2);
    await expect(panel(b).locator('.me')).toHaveCount(2);
});
test('another house in the middle of an answer: it stops, and nothing of it gets into the other one', async ({browser}) => {
    const a = await device(browser);
    script = [HOUSE, words('Eins.'), 'wait'];
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    await ask(a, 'Weiter');
    await expect.poll(() => waiting.length).toBe(1);
    await expect(a.locator('sh-top-bar .save')).toHaveClass(/\bsent\b/);
    const first = await a.evaluate(() => sessionStorage.getItem('sh.project'));
    await a.evaluate(() => window.sourhouse.editor.run('file.new'));
    waiting[0]!.end(HOUSE);
    await a.waitForTimeout(800);
    expect(await walls(a)).toBe(0);
    await expect(panel(a).locator('.me')).toHaveCount(0);
    await a.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await a.locator(`sh-projects [data-id="${first}"] .open`).click();
    script = [words('Und fertig.')];
    await panel(a).locator('.go').click();
    await expect(said(a).last()).toHaveText('Und fertig.');
});
test('what was said on a device before comes along without opening the assistant', async ({browser}) => {
    const a = await context(browser);
    // as it was before there was a place for it: only this browser, with a key of its own
    await a.route('**/api/**', r => r.fulfill({status: 404, body: ''}));
    script = [HOUSE, words('Von früher.')];
    await a.route('https://api.anthropic.com/**', async r => {
        const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        return r.request().method() === 'OPTIONS' ? r.fulfill({status: 204, headers}) : r.fulfill({status: 200, headers, contentType: 'text/event-stream', body: script.shift()!});
    });
    await a.addInitScript(() => localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test'})));
    await a.goto(s.url);
    await a.waitForFunction(() => window.sourhouse?.editor);
    await a.evaluate(() => window.sourhouse.editor.run('view.assistant'));
    await expect(panel(a).locator('#start:enabled, textarea').first()).toBeVisible();
    if (await panel(a).locator('#start').count()) await panel(a).locator('#start').click();
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Von früher.');
    await a.waitForTimeout(1500);
    // and as the version before this one kept it
    await a.evaluate(() => new Promise<void>(ok => {
        const r = indexedDB.open('sourhouse-chats');
        r.addEventListener('success', () => {
            const store = r.result.transaction('heads', 'readwrite').objectStore('heads'), all = store.openCursor();
            all.addEventListener('success', () => {
                const c = all.result;
                if (!c) { r.result.close(); return ok(); }
                const {own, at, head} = c.value as Record<string, unknown>;
                c.update({own, at, head});
                c.continue();
            });
        });
    }));
    await a.unroute('**/api/**');
    await signIn(a);
    await expect(panel(a)).toHaveCount(0);
    await a.waitForTimeout(4000);
    const b = await device(browser);
    // it was only brought along, so it does not open by itself
    await b.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await b.locator('sh-projects article .open').click();
    await expect(said(b)).toHaveText('Von früher.');
});

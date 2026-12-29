// The conversation about a house on two devices, with the real server between them. The model is played by this file.
import {expect, test, type Browser, type BrowserContext, type Page} from '@playwright/test';
import type {ServerResponse} from 'node:http';
import type {Asked} from '../test/server-kit.ts';
import {faulty} from './keep-faults.ts';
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

let s: Site, script: (string | 'wait')[] = [], waiting: ServerResponse[] = [], overloaded = false;
const open: BrowserContext[] = [];
test.beforeEach(async ({baseURL}) => {
    script = [];
    waiting = [];
    overloaded = false;
    s = await site(baseURL!, true, (_: Asked, res) => {
        if (overloaded) {
            res.writeHead(529, {'content-type': 'application/json'});
            return void res.end('{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}');
        }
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
    await expect(page.locator('sh-top-bar')).toBeAttached();
    const tab = page.locator('nav [data-tab=chat]');
    if (await tab.count()) await tab.click();
    else if (!await panel(page).count()) await page.evaluate(() => window.sourhouse.editor.run('view.assistant'));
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
    await panel(b).locator('#setup').click();
    await panel(b).locator('#new').click();
    await expect(said(a)).toHaveCount(0);
    await expect(panel(a).locator('.past')).toHaveText('Ben hat das Gespräch auf einem anderen Gerät beendet. Zurückholen geht nur dort, solange die Seite noch offen ist.');
    await expect(panel(a).locator('#bring-back')).toHaveCount(0);
    await shot(a, 'gone');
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
test('ended by mistake: it can be had back, with its photo and for everybody', async ({browser}) => {
    const a = await device(browser);
    await expect(panel(a).locator('.intro')).toContainText('liegt auf dem Server');
    await expect(panel(a).locator('.intro')).not.toContainText('in diesem Browser');
    await shot(a, 'empty');
    script = [HOUSE, words('Das Haus steht.'), words('Es geht weiter.')];
    const jpeg = Buffer.from(await a.evaluate(() => Object.assign(document.createElement('canvas'), {width: 300, height: 200}).toDataURL('image/jpeg').split(',')[1]!), 'base64');
    await panel(a).locator('#files').setInputFiles({name: 'Skizze.jpg', mimeType: 'image/jpeg', buffer: jpeg});
    await expect(panel(a).locator('.box .thumb img')).toBeVisible();
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Das Haus steht.');
    const b = await device(browser, 'Anna', true);
    await expect(said(b)).toHaveText('Das Haus steht.');
    await shot(a, 'talk');
    // on the phone nothing in the header can end it
    await expect(panel(b).locator('header #new')).toHaveCount(0);
    await panel(b).locator('#setup').click();
    await expect(panel(b).locator('#new')).toBeVisible();
    await shot(b, 'phone-new');
    await panel(b).locator('#new').click();
    await expect(panel(b).locator('.past')).toContainText('für alle gelöscht');
    await shot(b, 'phone-ended');
    await expect(panel(a).locator('.past')).toHaveText('Das Gespräch wurde auf einem anderen Gerät beendet. Zurückholen geht nur dort, solange die Seite noch offen ist.');
    await panel(b).locator('#bring-back').click();
    await expect(said(b)).toHaveText('Das Haus steht.');
    await expect(said(a)).toHaveText('Das Haus steht.');
    await expect(panel(a).locator('.me .thumb img')).toBeVisible();
    await expect(panel(a).locator('.past')).toHaveCount(0);
    // it is stored again, and the model is told word for word what was said before
    await talk(b);
    await expect(said(b)).toHaveText('Das Haus steht.');
    const before = sent(1);
    await ask(a, 'Weiter');
    await expect(said(a).last()).toHaveText('Es geht weiter.');
    expect(sent(2).slice(0, before.length)).toEqual(before);
    // somebody who has begun something new does not get the old one on top of it
    await panel(a).locator('#new').click();
    await expect(panel(a).locator('#bring-back')).toBeVisible();
    await shot(a, 'ended');
    await a.evaluate(() => window.sourhouse.editor.set({theme: 'dark'}));
    if (process.env['SH_SHOTS']) await a.waitForTimeout(600);
    await shot(a, 'ended-dark');
    script = [words('Neu.')];
    await ask(b, 'Was anderes');
    await expect(said(a)).toHaveText('Neu.');
    await expect(panel(a).locator('#bring-back')).toHaveCount(0);
});
test('who is to blame when no answer comes: the own server, the device, or Anthropic', async ({browser}) => {
    const a = await device(browser);
    script = [HOUSE, words('Eins.')];
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    const end = panel(a).locator('.end');
    await s.b.stop(true);
    await ask(a, 'Weiter');
    await expect(end).toHaveText('Der Server dieser Seite ist gerade nicht erreichbar. Was du baust, bleibt auf diesem Gerät.', {timeout: 30_000});
    await shot(a, 'server-away');
    await a.context().setOffline(true);
    await panel(a).locator('.go').click();
    await expect(end).toContainText('Du bist offline.', {timeout: 30_000});
    await shot(a, 'offline');
    await a.context().setOffline(false);
    await s.again();
    overloaded = true;
    await panel(a).locator('.go').click();
    await expect(end).toContainText('Anthropic ist gerade überlastet', {timeout: 30_000});
    overloaded = false;
    script = [words('Zwei.')];
    await panel(a).locator('.go').click();
    await expect(said(a).last()).toHaveText('Zwei.');
});

/** a phone whose database can be broken (keep-faults.ts) */
const brittle = async (browser: Browser): Promise<Page> => {
    const page = await context(browser, true);
    await faulty(page);
    await signIn(page);
    await giveKey(page);
    await talk(page);
    return page;
};
const drawing = async (page: Page, hue = 0) => ({name: 'Skizze.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await page.evaluate(h => {
    const c = Object.assign(document.createElement('canvas'), {width: 600, height: 400}), g = c.getContext('2d')!;
    g.fillStyle = `hsl(${h} 60% 50%)`;
    g.fillRect(0, 0, 600, 400);
    return c.toDataURL('image/jpeg').split(',')[1]!;
}, hue), 'base64')});
const elsewhere = async (browser: Browser): Promise<Page> => {
    const b = await device(browser, 'Ben');
    await b.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await b.locator('sh-projects article .open').click();
    return b;
};

test('the phone ends the connection to its database while the camera is open: words and photo reach the other device', async ({browser}) => {
    const a = await brittle(browser);
    script = [HOUSE, 'wait', words('Und das Foto auch.')];
    await ask(a, 'Bau');
    await expect.poll(() => waiting.length).toBe(1);
    await a.evaluate(() => {
        window.faults.away(true);
        window.faults.cut();
        window.faults.away(false);
    });
    waiting[0]!.end(words('Das Haus steht.'));
    await expect(said(a)).toHaveText('Das Haus steht.');
    await a.evaluate(() => window.faults.cut());
    await panel(a).locator('#files').setInputFiles(await drawing(a));
    await expect(panel(a).locator('.box .thumb img')).toBeVisible();
    await ask(a, 'Mit Foto');
    await expect(said(a).last()).toHaveText('Und das Foto auch.');
    await expect(panel(a).locator('.kept')).toHaveCount(0);
    const b = await elsewhere(browser);
    await expect(said(b)).toHaveText(['Das Haus steht.', 'Und das Foto auch.']);
    await expect(panel(b).locator('.me .thumb img')).toBeVisible();
    await talk(a);
    await expect(said(a)).toHaveText(['Das Haus steht.', 'Und das Foto auch.']);
});
test('a browser that stores nothing at all: the server has everything, from the memory of the page', async ({browser}) => {
    const a = await brittle(browser);
    await a.evaluate(() => { window.faults.mode = 'all'; });
    script = [HOUSE, words('Eins.'), words('Zwei.')];
    await panel(a).locator('#files').setInputFiles(await drawing(a));
    await expect(panel(a).locator('.box .thumb img')).toBeVisible();
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    await ask(a, 'Weiter');
    await expect(said(a)).toHaveText(['Eins.', 'Zwei.']);
    const b = await elsewhere(browser);
    await expect(said(b)).toHaveText(['Eins.', 'Zwei.']);
    await expect(panel(b).locator('.me .thumb img')).toBeVisible();
    // it is in good hands, so nobody is alarmed
    await expect(panel(a).locator('.kept')).toHaveCount(0);
    await talk(a);
    await expect(said(a)).toHaveText(['Eins.', 'Zwei.']);
});
test('the answer to a write gets lost: what is here goes on, and is not taken for an old state', async ({browser}) => {
    const a = await brittle(browser);
    let lost = 0;
    await a.route('**/api/projects/*/chat', async r => {
        if (r.request().method() !== 'PUT' || lost >= 1) return r.fallback();
        lost++;
        await r.fetch();
        return r.abort();
    });
    script = [HOUSE, 'wait', words('Zwei.')];
    await ask(a, 'Bau');
    await expect.poll(() => waiting.length).toBe(1);
    await expect.poll(() => lost).toBe(1);
    waiting[0]!.end(words('Eins.'));
    await expect(said(a)).toHaveText('Eins.');
    await ask(a, 'Weiter');
    await expect(said(a)).toHaveText(['Eins.', 'Zwei.']);
    await expect(panel(a).locator('.kept')).toHaveCount(0);
    const b = await elsewhere(browser);
    await expect(said(b)).toHaveText(['Eins.', 'Zwei.']);
});
test('it went on on both sides: nothing is thrown away, and each state can be had back', async ({browser}) => {
    test.setTimeout(90_000);
    const a = await brittle(browser);
    script = [HOUSE, words('Eins.')];
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    const b = await elsewhere(browser);
    await expect(said(b)).toHaveText('Eins.');
    await a.route('**/api/projects/*/chat**', r => r.abort());
    script = [words('Nur auf dem Telefon.')];
    await ask(a, 'Hier');
    await expect(said(a).last()).toHaveText('Nur auf dem Telefon.');
    // the person is told that the other devices do not have it
    await expect(panel(a).locator('.unkept')).toContainText('noch nicht auf dem Server', {timeout: 20_000});
    await shot(a, 'late');
    script = [words('Auf dem Rechner.')];
    await ask(b, 'Dort');
    await expect(said(b).last()).toHaveText('Auf dem Rechner.');
    await a.unroute('**/api/projects/*/chat**');
    await panel(a).locator('#keep-now').click();
    await expect(said(a)).toHaveText(['Eins.', 'Auf dem Rechner.']);
    await expect(panel(a).locator('.unkept')).toHaveCount(0);
    await expect(panel(a).locator('.aside')).toContainText('Beiseitegelegt');
    await shot(a, 'aside');
    // also after a reload
    await talk(a);
    await panel(a).locator('#swap').click();
    await expect(said(a)).toHaveText(['Eins.', 'Nur auf dem Telefon.']);
    await expect(said(b)).toHaveText(['Eins.', 'Nur auf dem Telefon.']);
    await panel(a).locator('#swap').click();
    await expect(said(b)).toHaveText(['Eins.', 'Auf dem Rechner.']);
    await panel(a).locator('#forget').click();
    await expect(panel(a).locator('.aside')).toHaveCount(0);
    await talk(a);
    await expect(said(a)).toHaveText(['Eins.', 'Auf dem Rechner.']);
    await expect(panel(a).locator('.aside')).toHaveCount(0);
});
test('a picture the server does not take holds up neither the words nor the other pictures', async ({browser}) => {
    const a = await brittle(browser);
    let refused = '';
    await a.route('**/api/assets/*', r => {
        const id = r.request().url();
        refused ||= id;
        return id === refused ? r.fulfill({status: 500, contentType: 'application/json', body: '{}'}) : r.fallback();
    });
    script = [HOUSE, words('Eins.'), words('Zwei.')];
    await panel(a).locator('#files').setInputFiles([await drawing(a, 20), await drawing(a, 200)]);
    await expect(panel(a).locator('.box .thumb img')).toHaveCount(2);
    await ask(a, 'Bau');
    await expect(said(a)).toHaveText('Eins.');
    const b = await elsewhere(browser);
    await expect(said(b)).toHaveText('Eins.');
    await expect(panel(b).locator('.me .thumb')).toHaveCount(2);
    // and the model can go on there
    await ask(b, 'Weiter');
    await expect(said(b).last()).toHaveText('Zwei.');
    expect(JSON.stringify(sent(2))).not.toContain('"data":""');
});

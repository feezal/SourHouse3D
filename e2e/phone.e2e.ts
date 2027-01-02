import {expect, test, type Page, type Route} from '@playwright/test';
import {takesFiles} from './files-kit.ts';
import {faulty} from './keep-faults.ts';

// An iPhone 15 Pro Max, as far as Chromium can play one. The model is played by this file.
test.use({viewport: {width: 430, height: 932}, deviceScaleFactor: 3, hasTouch: true, isMobile: true});

const sse = (blocks: ({text: string} | {id: string; name: string; input: unknown})[]): string => {
    const events: [string, object][] = [['message_start', {message: {id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1200, output_tokens: 1}}}]];
    blocks.forEach((b, index) => {
        if ('text' in b) events.push(['content_block_start', {index, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index, delta: {type: 'text_delta', text: b.text}}]);
        else events.push(['content_block_start', {index, content_block: {type: 'tool_use', id: b.id, name: b.name, input: {}}}], ['content_block_delta', {index, delta: {type: 'input_json_delta', partial_json: JSON.stringify(b.input)}}]);
        events.push(['content_block_stop', {index}]);
    });
    events.push(['message_delta', {delta: {stop_reason: blocks.some(b => 'id' in b) ? 'tool_use' : 'end_turn', stop_sequence: null}, usage: {output_tokens: 900}}], ['message_stop', {}]);
    return events.map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');
};
const ROOM = {id: 't1', name: 'change_house', input: {summary: 'Wohnzimmer bauen', operations: [
    {op: 'room', x: 0.365, y: 0.365, width: 4.6, depth: 3.8, thickness: 0.365, name: 'Wohnzimmer', floor: {material: 'parquet', color: '#b07f4c'}}, {op: 'opening', type: 'window', at: [2.6, 4.35], width: 1.8},
    {op: 'item', type: 'sofa-3', at: [2.6, 1], back_to: 'top'}, {op: 'item', type: 'rug', at: [2.6, 2.4], facing: 'top'}]}};
const LOOK = {id: 't2', name: 'look', input: {view: 'eye', at: [2.6, 3.8], towards: [2.6, 0.4]}};

type Said = {role: string; content: unknown}[];
/** null: the line is dead; 'wait': nothing comes any more */
async function model(page: Page, script: (Parameters<typeof sse>[0] | null | 'wait')[]): Promise<Said[]> {
    const sent: Said[] = [];
    await page.route('https://api.anthropic.com/**', async (route: Route) => {
        const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
        const next = script.shift();
        if (next === 'wait') return;
        if (!next) return route.abort();
        sent.push((route.request().postDataJSON() as {messages: Said}).messages);
        return route.fulfill({status: 200, headers, contentType: 'text/event-stream', body: sse(next)});
    });
    return sent;
}
async function open(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test'})));
    takesFiles(page);
    await page.goto('/');
    await expect(page.locator('sh-assistant-panel textarea')).toBeVisible();
    return errors;
}
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/phone-${name}.png`}); };
const photo = async (page: Page) => ({name: 'image.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), {width: 5712, height: 4284}), g = c.getContext('2d')!;
    g.fillStyle = '#5b7a78';
    g.fillRect(0, 0, 5712, 2600);
    g.fillStyle = '#b07f4c';
    g.fillRect(0, 2600, 5712, 1684);
    return c.toDataURL('image/jpeg', 0.6).split(',')[1]!;
}), 'base64')});
const walls = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).length);

test('begins with the assistant, takes a photo, builds, and shows it', async ({page}) => {
    const sent = await model(page, [[ROOM], [LOOK], [{text: 'Das Zimmer steht: **4,60 × 3,80 m**, geschätzt nach dem Sofa.'}]]), errors = await open(page), panel = page.locator('sh-assistant-panel');
    await expect(page.locator('sh-top-bar')).toBeHidden();
    await shot(page, 'empty');
    // everything one taps is big enough, and no field makes the browser zoom
    for (const b of await panel.locator('button:visible').all()) expect((await b.boundingBox())!.height, await b.getAttribute('id') ?? '').toBeGreaterThanOrEqual(36);
    for (const id of ['#shoot', '#attach', '#send', '#setup']) expect((await panel.locator(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await panel.locator('textarea').evaluate(e => getComputedStyle(e).fontSize)).toBe('16px');
    expect(await panel.locator('#camera').getAttribute('capture')).toBe('environment');
    const chosen = page.waitForEvent('filechooser');
    await panel.locator('#shoot').tap();
    await (await chosen).setFiles(await photo(page));
    await expect(panel.locator('.box .thumb img')).toBeVisible({timeout: 20_000});
    await panel.locator('textarea').fill('Bau das Zimmer nach');
    await shot(page, 'draft');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text')).toContainText('4,60', {timeout: 50_000});
    await expect(panel.locator('.step.done')).toHaveCount(2);
    expect(JSON.stringify(sent[2])).not.toContain('look at the plan instead');
    await shot(page, 'done');
    await page.evaluate(() => window.sourhouse.editor.set({theme: 'dark'}));
    await page.waitForTimeout(300);
    await shot(page, 'done-dark');
    await page.evaluate(() => window.sourhouse.editor.set({theme: 'light'}));
    await panel.locator('.show').tap();
    await expect(page.locator('sh-view3d')).toBeVisible();
    await expect(page.locator('sh-top-bar')).toBeVisible();
    await page.waitForTimeout(1500);
    await shot(page, '3d');
    await page.locator('[data-tab="2d"]').tap();
    await expect(page.locator('sh-plan')).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, 'plan');
    await page.locator('[data-tab="chat"]').tap();
    await expect(panel.locator('.it .text')).toBeVisible();
    await panel.locator('#setup').tap();
    await shot(page, 'setup');
    expect(errors).toEqual([]);
});

test('keeps the photo, the words and the conversation when the browser throws the page away', async ({page}) => {
    test.setTimeout(120_000);
    const sent = await model(page, [[ROOM], [{text: 'Fertig.'}], [{text: 'Noch da.'}]]), errors = await open(page), panel = page.locator('sh-assistant-panel');
    await panel.locator('#files').setInputFiles([await photo(page), await photo(page)]);
    await expect(panel.locator('.box .thumb img')).toHaveCount(2, {timeout: 30_000});
    await panel.locator('textarea').fill('Bau das');
    await page.waitForTimeout(900);
    await page.reload();
    await expect(panel.locator('.box .thumb img')).toHaveCount(2);
    await expect(panel.locator('textarea')).toHaveValue('Bau das');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text')).toHaveText('Fertig.', {timeout: 40_000});
    await expect(panel.locator('.thumb')).toHaveCount(2);
    // the house is saved on its own time
    await expect.poll(() => page.locator('sh-top-bar #save-state').getAttribute('class')).toContain('saved');
    await page.waitForTimeout(500);
    await page.reload();
    await expect(panel.locator('.it .text')).toHaveText('Fertig.');
    await expect(panel.locator('.box .thumb')).toHaveCount(0);
    await panel.locator('textarea').fill('Bist du noch da?');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text').last()).toHaveText('Noch da.');
    // word for word what was said before, or the model's own thoughts would not count any more
    expect(sent[2]!.slice(0, 3)).toEqual(sent[1]);
    expect(JSON.stringify(sent[2]!.at(-1))).not.toContain('has changed the house');
    expect(await walls(page)).toBeGreaterThan(0);
    await panel.locator('#setup').tap();
    await panel.locator('#new').tap();
    await page.waitForTimeout(500);
    const left = await page.evaluate(() => new Promise<number[]>((ok, no) => {
        const r = indexedDB.open('sourhouse-chats');
        r.addEventListener('error', () => no(r.error!));
        r.addEventListener('success', () => {
            const tx = r.result.transaction(['said', 'photos']), counts = ['said', 'photos'].map(s => tx.objectStore(s).count());
            tx.addEventListener('complete', () => ok(counts.map(c => c.result)));
        });
    }));
    expect(left).toEqual([0, 0]);
    expect(errors).toEqual([]);
});

test('goes on after a reload in the middle, and after the line broke', async ({page}) => {
    test.setTimeout(120_000);
    const script: Parameters<typeof model>[1] = [[ROOM], 'wait'];
    await model(page, script);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    await panel.locator('textarea').fill('Bau das');
    await panel.locator('#send').tap();
    await expect(panel.locator('.step.done')).toHaveCount(1, {timeout: 40_000});
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(panel.locator('.end')).toContainText('unterbrochen');
    await shot(page, 'lost');
    // no line: the SDK tries a few times before it gives up
    await panel.locator('.go').first().tap();
    await expect(panel.locator('.end')).toContainText('abgerissen', {timeout: 40_000});
    script.push([{text: 'Jetzt fertig.'}]);
    await panel.locator('.go').first().tap();
    await expect(panel.locator('.it .text')).toHaveText('Jetzt fertig.', {timeout: 20_000});
    await expect(panel.locator('.it')).toHaveCount(1);
    await panel.locator('.undo').tap();
    expect(await walls(page)).toBe(0);
    expect(errors).toEqual([]);
});

/** What a thumb would miss: every button and field on the screen under 40 px, but for the letters on the compass. */
const small = (page: Page) => page.evaluate(() => {
    const out: string[] = [], look = (root: ParentNode) => {
        for (const e of root.querySelectorAll('*')) {
            if (e.shadowRoot) look(e.shadowRoot);
            if (!e.matches('button, a, select, textarea, input:not([type=file]), [role=button]') || e instanceof SVGElement || !e.checkVisibility({opacityProperty: true, visibilityProperty: true})) continue;
            // a field within a frame is as high as the frame
            const r = e.getBoundingClientRect(), high = (e.closest('.box:has(> input), .box:has(textarea)') ?? e).getBoundingClientRect().height, c = (e.closest('dialog, .menu') ?? document.documentElement).getBoundingClientRect();
            if (r.width && r.bottom > c.top && r.top < c.bottom && r.right > 0 && r.left < innerWidth && (r.width < 40 || high < 40)) out.push(`${e.id || e.className || e.tagName} "${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(high)}`);
        }
    };
    look(document.querySelector('sh-projects')?.shadowRoot ?? document);
    return out;
});
const themes = async (page: Page, name: string) => {
    if (!process.env['SH_SHOTS']) return;
    for (const theme of ['dark', 'light'] as const) {
        await page.evaluate(x => window.sourhouse.editor.set({theme: x}), theme);
        await page.waitForTimeout(400);
        await shot(page, `${name}-${theme}`);
    }
};
const HOUSE = {id: 'h1', name: 'change_house', input: {summary: 'Haus bauen', operations: [{op: 'house', x: 0, y: 0, width: 10, depth: 8}]}};

test('everything is made for thumbs: the tabs, the menu, the houses', async ({page}) => {
    test.setTimeout(120_000);
    await model(page, [[HOUSE], [{text: 'Das Haus steht.'}]]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel'), list = page.locator('sh-projects');
    await panel.locator('textarea').fill('Bau ein Haus');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text')).toHaveText('Das Haus steht.', {timeout: 40_000});
    expect.soft(await small(page), 'chat').toEqual([]);
    // it has a roof: that is what one wants to see
    await panel.locator('.show').tap();
    await expect(page.locator('sh-view3d')).toBeVisible();
    expect(await page.evaluate(() => [window.sourhouse.editor.settings.levels, window.sourhouse.editor.settings.showRoof])).toEqual(['all', true]);
    await expect(page.locator('#hint')).toContainText('Zwei Finger');
    await expect(page.locator('#hint')).not.toContainText(/Klick|Rad/);
    await page.waitForTimeout(1500);
    await themes(page, 'thumbs-3d');
    expect.soft(await small(page), '3d').toEqual([]);
    await page.locator('[data-tab="2d"]').tap();
    // what was built is there to be looked at; whoever wants to change it unlocks it
    await expect(page.locator('#hint')).toContainText('Alles gesperrt');
    await expect(page.locator('#hint')).not.toContainText(/Klick|Rad/);
    expect.soft(await small(page), 'locked plan').toEqual([]);
    await page.locator('sh-level-bar .lock').tap();
    await expect(page.locator('#hint')).toContainText('Tippen');
    await page.waitForTimeout(300);
    await themes(page, 'thumbs-plan');
    expect.soft(await small(page), 'plan').toEqual([]);
    const menu = page.locator('sh-top-bar .menu.more');
    await page.locator('#more').tap();
    await expect(menu.getByText('Meine Häuser')).toBeInViewport();
    await expect(menu.locator('kbd')).toHaveCount(0);
    // the whole menu at one glance
    await expect(menu.locator('[data-part=settings]')).toBeInViewport({ratio: 1});
    await themes(page, 'thumbs-menu');
    for (const part of ['file', 'view', 'settings']) {
        await menu.locator(`[data-part=${part}]`).tap();
        await page.waitForTimeout(150);
        await shot(page, `thumbs-menu-${part}`);
        expect.soft(await small(page), part).toEqual([]);
    }
    await menu.locator('[data-part=house]').tap();
    await menu.getByText('Meine Häuser').tap();
    await expect(list.locator('dialog')).toBeVisible();
    await list.locator('.more').first().tap();
    await list.getByText('Kopie anlegen').tap();
    await expect(list.locator('article')).toHaveCount(2);
    await page.waitForTimeout(500);
    expect(await list.locator('dialog').evaluate(e => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])).toEqual([430, 932]);
    await themes(page, 'thumbs-list');
    expect.soft(await small(page), 'list').toEqual([]);
    const copy = list.locator('article').filter({hasText: 'Kopie)'});
    await copy.locator('.more').tap();
    await themes(page, 'thumbs-acts');
    expect.soft(await small(page), 'actions').toEqual([]);
    await copy.getByRole('button', {name: 'Haus löschen'}).tap();
    await expect(copy.locator('.sure')).toContainText('(Kopie)“ endgültig löschen?');
    await themes(page, 'thumbs-sure');
    expect.soft(await small(page), 'sure').toEqual([]);
    await copy.getByRole('button', {name: 'Behalten'}).tap();
    await expect(list.locator('article')).toHaveCount(2);
    await copy.getByRole('button', {name: 'Haus löschen'}).tap();
    await copy.locator('#delete').tap();
    await expect(list.locator('article')).toHaveCount(1);
    await list.locator('.more').tap();
    await list.getByText('Frühere Stände').tap();
    await page.waitForTimeout(300);
    await shot(page, 'thumbs-states');
    expect.soft(await small(page), 'states').toEqual([]);
    await list.locator('#back').tap();
    await list.getByRole('button', {name: 'Schließen'}).tap();
    // a new house begins with its conversation, whatever was open before
    await page.locator('[data-tab="chat"]').tap();
    await panel.locator('#setup').tap();
    await expect(panel.locator('#start')).toBeVisible();
    expect.soft(await small(page), 'settings of the assistant').toEqual([]);
    await panel.locator('#my-houses').tap();
    await list.locator('#new').tap();
    await expect(list).toHaveCount(0);
    await expect(panel.locator('textarea')).toBeVisible();
    expect(errors).toEqual([]);
});

test('the storeys stand beside the card of an empty house', async ({page}) => {
    await page.goto('/');
    await page.locator('[data-tab="3d"]').tap();
    const card = (await page.locator('sh-welcome').boundingBox())!, bar = (await page.locator('sh-level-bar').boundingBox())!;
    expect(card.x + card.width).toBeLessThan(bar.x);
    expect(card.width).toBeGreaterThan(260);
    await shot(page, 'start');
});

test('passes the project on over the share sheet', async ({page}) => {
    await page.addInitScript(() => {
        Object.assign(navigator, {canShare: () => true, share: async (d: ShareData) => void Object.assign(window, {shared: [d.files![0]!.name, d.files![0]!.size]})});
    });
    await model(page, [[ROOM], [{text: 'Ja.'}]]);
    await open(page);
    const panel = page.locator('sh-assistant-panel');
    await expect(panel.locator('#pass')).toHaveCount(0);
    await panel.locator('textarea').fill('x');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text')).toHaveText('Ja.', {timeout: 40_000});
    await panel.locator('#pass').tap();
    await expect.poll(() => page.evaluate(() => (window as unknown as {shared?: unknown[]}).shared?.[0])).toBe('Mein Haus.sourhouse');
});

test('every house has its conversation, and the one from before there were several is found again', async ({page}) => {
    test.setTimeout(90_000);
    await model(page, [[ROOM], [{text: 'Erstes Haus.'}], [ROOM], [{text: 'Zweites Haus.'}]]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel'), said = panel.locator('.it .text');
    const ask = async (answer: string) => {
        await panel.locator('textarea').fill('Bau das');
        await panel.locator('#send').tap();
        await expect(said).toHaveText(answer, {timeout: 40_000});
        await expect.poll(() => page.locator('sh-top-bar #save-state').getAttribute('class')).toContain('saved');
        await page.waitForTimeout(500);
    };
    await ask('Erstes Haus.');
    // back to how it was kept before: one conversation, known by the document
    await page.evaluate(() => new Promise<void>((ok, no) => {
        const doc = window.sourhouse.editor.store.doc.id, a = indexedDB.open('sourhouse-chats');
        a.addEventListener('success', () => {
            const tx = a.result.transaction(['heads', 'said', 'photos'], 'readwrite'), head = tx.objectStore('heads').getAll(), words = tx.objectStore('said').getAll();
            for (const s of ['heads', 'said', 'photos']) tx.objectStore(s).clear();
            tx.addEventListener('complete', () => {
                a.result.close();
                const b = indexedDB.open('sourhouse-assistant', 1);
                b.addEventListener('success', () => {
                    const t = b.result.transaction(['head', 'said'], 'readwrite');
                    t.objectStore('head').put({own: 'x', head: {...(head.result[0] as {head: object}).head, docId: doc}}, 'chat');
                    words.result.forEach((w, i) => t.objectStore('said').put(w, i));
                    t.addEventListener('complete', () => { b.result.close(); ok(); });
                    t.addEventListener('error', () => no(t.error!));
                });
            });
        });
    }));
    await page.reload();
    await expect(said).toHaveText('Erstes Haus.');
    const first = await page.evaluate(() => sessionStorage.getItem('sh.project'));
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect(said).toHaveCount(0);
    await ask('Zweites Haus.');
    await page.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await page.locator(`sh-projects [data-id="${first}"] .open`).tap();
    await expect(said).toHaveText('Erstes Haus.');
    await page.reload();
    await expect(said).toHaveText('Erstes Haus.');
    expect(errors).toEqual([]);
});

test('says so when the conversation is kept nowhere, and stops saying it when it is', async ({page}) => {
    await faulty(page);
    await model(page, [[ROOM], [{text: 'Fertig.'}]]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    await page.evaluate(() => { window.faults.mode = 'all'; });
    await panel.locator('textarea').fill('Bau das');
    await panel.locator('#send').tap();
    await expect(panel.locator('.it .text')).toHaveText('Fertig.', {timeout: 40_000});
    await expect(panel.locator('.unkept')).toContainText('Das Gespräch ist noch nicht gespeichert. Lass die Seite bitte offen');
    expect((await panel.locator('#keep-now').boundingBox())!.height).toBeGreaterThanOrEqual(36);
    await shot(page, 'unkept');
    await page.evaluate(() => window.sourhouse.editor.set({theme: 'dark'}));
    await page.waitForTimeout(300);
    await shot(page, 'unkept-dark');
    await page.evaluate(() => {
        window.faults.mode = 'none';
        window.faults.away(true);
        window.faults.away(false);
    });
    await expect(panel.locator('.unkept')).toHaveCount(0);
    await expect.poll(() => page.locator('sh-top-bar #save-state').getAttribute('class')).toContain('saved');
    await page.reload();
    await expect(panel.locator('.it .text')).toHaveText('Fertig.');
    expect(errors).toEqual([]);
});

for (const [name, size] of [['whole', {width: 430, height: 740}], ['small', {width: 375, height: 600}], ['keyboard', {width: 430, height: 390}], ['small keyboard', {width: 375, height: 330}]] as const) {
    test(`what sends lies free of the tabs, however much is written and attached (${name})`, async ({page}) => {
        const full = {width: size.width, height: size.height < 500 ? 740 : size.height};
        // before the page is there: a page that gets lower while one writes has a keyboard
        await page.setViewportSize(full);
        const errors = await open(page), panel = page.locator('sh-assistant-panel');
        const small = {name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(() => {
            const c = Object.assign(document.createElement('canvas'), {width: 400, height: 300});
            c.getContext('2d')!.fillRect(0, 0, 400, 300);
            return c.toDataURL().split(',')[1]!;
        }), 'base64')};
        await panel.locator('#files').setInputFiles(Array.from({length: 7}, (_, i) => ({...small, name: `a${i}.png`})));
        await expect(panel.locator('.box .thumb img')).toHaveCount(7, {timeout: 20_000});
        await panel.locator('textarea').fill('Bitte ändere das Dach und den Balkon. '.repeat(40));
        // a keyboard that makes the page itself smaller, as some browsers have it
        await panel.locator('textarea').tap();
        await page.setViewportSize(size);
        if (size.height < 500) await expect(page.locator('nav')).toBeHidden();
        else await expect(page.locator('nav')).toBeVisible();
        const send = (await panel.locator('#send').boundingBox())!, end = size.height < 500 ? size.height : (await page.locator('nav').boundingBox())!.y;
        expect(send.y).toBeGreaterThan(0);
        expect(send.y + send.height).toBeLessThanOrEqual(end);
        expect((await panel.locator('textarea').boundingBox())!.height).toBeGreaterThanOrEqual(28);
        await shot(page, `send-${name}`);
        // the keyboard is gone: the tabs are back
        await page.setViewportSize(full);
        await expect(page.locator('nav')).toBeVisible();
        // no finger reaches another button there
        await panel.locator('#send').tap({trial: true});
        expect(errors).toEqual([]);
    });
}

test('an answer is stopped by holding, not by touching', async ({page}) => {
    await model(page, ['wait']);
    const errors = await open(page), panel = page.locator('sh-assistant-panel'), stop = panel.locator('#stop');
    await panel.locator('textarea').fill('Bau das Zimmer');
    await panel.locator('#send').tap();
    await expect(stop).toBeVisible();
    await stop.tap();
    await expect(panel.locator('.fine')).toContainText('Zum Anhalten gedrückt halten');
    const b = (await stop.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2, cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...at: [number, number][]) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: at.map(([x, y], id) => ({x, y, id}))});
    // a hand that takes the phone: it slips, or there is more than one finger
    await touch('touchStart', [x, y]);
    await touch('touchMove', [x - 30, y]);
    await page.waitForTimeout(1100);
    await touch('touchEnd');
    await expect(stop).toBeVisible();
    await touch('touchStart', [x, y]);
    await touch('touchStart', [x, y], [80, 300]);
    await page.waitForTimeout(1100);
    await touch('touchEnd');
    await expect(stop).toBeVisible();
    await touch('touchStart', [x, y]);
    await expect(stop).toHaveAttribute('data-held', '');
    await page.waitForTimeout(400);
    await expect(stop).toBeVisible();
    await shot(page, 'stop-held');
    await expect(panel.locator('.end')).toContainText('Angehalten', {timeout: 3000});
    await touch('touchEnd');
    await expect(panel.locator('#send')).toBeVisible();
    expect(errors).toEqual([]);
});

test('a page that was thrown away goes on by itself, and says so afterwards', async ({page}) => {
    test.setTimeout(120_000);
    const script: Parameters<typeof model>[1] = [[ROOM], 'wait'];
    await model(page, script);
    // a phone does not say goodbye to a page it needs the memory of
    await page.addInitScript(() => {
        for (const type of ['pagehide', 'visibilitychange']) addEventListener(type, e => { if (sessionStorage.getItem('gone')) e.stopImmediatePropagation(); }, true);
    });
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    const breaks = () => page.evaluate(() => JSON.stringify((document.querySelector('sh-app')!.renderRoot.querySelector('sh-assistant-panel') as unknown as {chat: {entries: {breaks?: unknown}[]}}).chat.entries.at(-1)!.breaks));
    await panel.locator('textarea').fill('Bau das');
    await panel.locator('#send').tap();
    await expect(panel.locator('.step.done')).toHaveCount(1, {timeout: 40_000});
    await page.waitForTimeout(1500);
    // it had been there for a while: soon after its start the next page would begin with less
    const gone = (minutes: number) => page.evaluate(m => {
        sessionStorage.setItem('gone', '1');
        sessionStorage.setItem('sh.start', String(Date.now() - m * 60_000));
    }, minutes);
    await gone(5);
    script.push([{text: 'Fertig.'}]);
    await page.reload();
    await expect(panel.locator('.it .text')).toHaveText('Fertig.', {timeout: 40_000});
    await expect(panel.locator('.anew')).toHaveText('Zwischendurch wurde die Seite von selbst neu geladen.');
    expect(JSON.parse(await breaks())).toEqual([{at: expect.any(Number), why: 'anew', front: true, load: {things: expect.any(Number), photos: 0, pictures: 0, said: 0, view: expect.any(Number)}}]);
    await shot(page, 'anew');
    // the person has reloaded it: it waits, and says nothing else than before
    await page.evaluate(() => sessionStorage.removeItem('gone'));
    script.push('wait');
    await panel.locator('textarea').fill('Und weiter');
    await panel.locator('#send').tap();
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(panel.locator('.end')).toHaveText('Hier wurde die Seite unterbrochen. Was schon gebaut ist, steht.');
    expect(JSON.parse(await breaks())).toMatchObject([{why: 'left'}]);
    // it dies of its start: the next one shows the conversation, goes on with nothing, and builds the house when it is wanted
    await expect(page.locator('sh-view3d')).toHaveCount(1);
    script.push('wait');
    await panel.locator('.go.primary').tap();
    await page.waitForTimeout(500);
    await gone(0);
    await page.reload();
    await expect(panel.locator('.light')).toContainText('erst einmal nur das Gespräch');
    await expect(panel.locator('.end')).toContainText('von selbst neu geladen');
    await themes(page, 'light-start');
    await expect(page.locator('sh-view3d')).toHaveCount(0);
    await page.locator('[data-tab="3d"]').tap();
    await expect(page.locator('sh-view3d')).toBeVisible();
    await page.locator('[data-tab="chat"]').tap();
    await expect(panel.locator('.light')).toHaveCount(0);
    expect(errors).toEqual([]);
});

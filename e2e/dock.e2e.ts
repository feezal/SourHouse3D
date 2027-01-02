import {expect, test, type Page} from '@playwright/test';

// The panels are carried to another place around the drawing, with the pointer or from the menu on their handle.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    await page.waitForTimeout(1200);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page, width = 1700, dock?: unknown): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({width, height: 900});
    await page.addInitScript(d => {
        if (sessionStorage.getItem('sh.e2e')) return;
        localStorage.clear();
        localStorage.setItem('sh.lang', 'de');
        if (d) localStorage.setItem('sh.ui', d);
        sessionStorage.setItem('sh.e2e', '1');
    }, dock === undefined ? '' : JSON.stringify({dock}));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    if (await ed<number>(page, 'return Object.keys(editor.store.doc.walls).length') === 0) await page.locator('sh-welcome #demo').click();
    await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBeGreaterThan(3);
    await ed(page, "editor.setTool('select'); editor.store.select([])");
    return errors;
}
const CHAT = 'sh-assistant-panel', PROPS = 'sh-inspector', STAGE = '.stage';
const box = async (page: Page, what: string) => {
    const b = (await page.locator(what).boundingBox())!;
    return {x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.x + b.width), bottom: Math.round(b.y + b.height)};
};
const knob = (page: Page, id: string) => page.locator(`[data-knob=${id}] > button`);
const way = async (page: Page, id: string, to: string): Promise<void> => {
    await knob(page, id).click();
    await page.locator(`[data-knob=${id}] [data-way="${to}"]`).click();
};
async function carry(page: Page, from: {x: number; y: number}, to: {x: number; y: number}, drop = true): Promise<void> {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6);
    if (drop) await page.mouse.up();
}
const middle = async (page: Page, id: string) => { const b = (await knob(page, id).boundingBox())!; return {x: b.x + b.width / 2, y: b.y + b.height / 2}; };

test('carried by its title and its handle: what one sees while carrying is where it goes, and a reload keeps it', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-top-bar #assistant').click();
    const was = await box(page, STAGE);
    expect(was.right).toBe((await box(page, CHAT)).x);

    // by the empty part of its title, to the left
    const c = await box(page, CHAT);
    await carry(page, {x: c.x + 150, y: c.y + 24}, {x: was.x + 60, y: 450}, false);
    const seen = await box(page, '.drop');
    await expect(page.locator('.ghost')).toContainText('Assistent');
    await shot(page, 'dock-carry-light');
    await page.mouse.up();
    expect(await box(page, CHAT)).toEqual(seen);
    expect((await box(page, CHAT)).x).toBe(68);
    expect((await box(page, STAGE)).x).toBe((await box(page, CHAT)).right);
    await expect(page.locator('.drop')).toHaveCount(0);

    // by its handle, below
    let s = await box(page, STAGE);
    await carry(page, await middle(page, 'chat'), {x: s.x + s.w / 2, y: s.bottom - 30});
    expect((await box(page, CHAT)).y).toBe((await box(page, STAGE)).bottom);
    await shot(page, 'dock-bottom-light');

    // Escape and the middle of the drawing leave it where it is
    s = await box(page, STAGE);
    const there = await box(page, CHAT);
    await carry(page, await middle(page, 'chat'), {x: s.x + 30, y: s.y + 200}, false);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ghost')).toHaveCount(0);
    await page.mouse.up();
    await carry(page, await middle(page, 'chat'), {x: s.x + s.w / 2, y: s.y + s.h / 2});
    expect(await box(page, CHAT)).toEqual(there);

    await page.reload();
    await page.locator('sh-top-bar #assistant').click();
    await expect.poll(() => box(page, CHAT)).toEqual(there);
    expect(errors).toEqual([]);
});

test('as tabs: one is seen, buttons and keys bring the other to the front, and the 3D view is not built anew', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-top-bar #assistant').click();
    await page.evaluate(() => {
        const root = document.querySelector('sh-app')!.shadowRoot!, w = window as never as Record<string, unknown>;
        const canvas = root.querySelector('sh-view3d')!.shadowRoot!.querySelector('canvas')!;
        w['kept'] = {canvas, chat: root.querySelector('sh-assistant-panel')};
        canvas.addEventListener('webglcontextlost', () => { w['lost'] = true; });
    });
    const camera = await ed<string>(page, 'return JSON.stringify(editor.settings.camera)');
    const i = await box(page, PROPS);
    await carry(page, await middle(page, 'chat'), {x: i.x + i.w / 2, y: i.y + i.h / 2});
    const tabs = page.locator('.panetabs [role=tab]');
    await expect(tabs).toHaveText(['Eigenschaften', 'Assistent']);
    await expect(page.locator(PROPS)).toBeHidden();
    await expect(page.locator(CHAT)).toBeVisible();
    await shot(page, 'dock-tabs-light');
    await tabs.first().click();
    await expect(page.locator(PROPS)).toBeVisible();
    await expect(page.locator(CHAT)).toBeHidden();
    // the button that opens the assistant brings it to the front, and only then closes it
    await page.locator('sh-top-bar #assistant').click();
    await expect(page.locator(CHAT)).toBeVisible();
    await page.keyboard.press('Control+.');
    await expect(page.locator(PROPS)).toBeVisible();
    await tabs.first().press('ArrowRight');
    await expect(page.locator(CHAT)).toBeVisible();
    // out of the tabs again, to the left
    const s = await box(page, STAGE);
    const tab = (await tabs.nth(1).boundingBox())!;
    await carry(page, {x: tab.x + 20, y: tab.y + 15}, {x: s.x + 40, y: 400});
    await expect(tabs).toHaveCount(0);
    await expect(page.locator(PROPS)).toBeVisible();
    expect(await page.evaluate(() => {
        const root = document.querySelector('sh-app')!.shadowRoot!, w = window as never as {kept: {canvas: Element; chat: Element}; lost?: boolean};
        return [w.kept.canvas === root.querySelector('sh-view3d')!.shadowRoot!.querySelector('canvas'), w.kept.chat === root.querySelector('sh-assistant-panel'), !w.lost];
    })).toEqual([true, true, true]);
    expect(await ed(page, 'return JSON.stringify(editor.settings.camera)')).toBe(camera);
    expect(errors).toEqual([]);
});

test('a conversation is moved while an answer is under way: draft, scroll position and answer stay', async ({page}) => {
    // the model is played here: nothing reaches a real one
    let go = (): void => {}, asked = 0;
    const gate = new Promise<void>(r => (go = r));
    const answer = (text: string): string => [
        ['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1, output_tokens: 1}}}],
        ['content_block_start', {index: 0, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index: 0, delta: {type: 'text_delta', text}}], ['content_block_stop', {index: 0}],
        ['message_delta', {delta: {stop_reason: 'end_turn', stop_sequence: null}, usage: {output_tokens: 9}}], ['message_stop', {}],
    ].map(([type, e]) => `event: ${type as string}\ndata: ${JSON.stringify({type, ...(e as object)})}\n\n`).join('');
    await page.route('https://api.anthropic.com/**', async route => {
        const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers});
        if (++asked === 2) await gate;
        return route.fulfill({status: 200, headers, contentType: 'text/event-stream', body: answer(asked === 1 ? Array.from({length: 60}, (_, i) => `Absatz ${i}`).join('\n\n') : 'Die zweite Antwort')});
    });
    const errors = await start(page);
    await page.evaluate(() => localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test'})));
    await page.locator('sh-top-bar #assistant').click();
    const chat = page.locator(CHAT), draft = chat.locator('textarea'), talk = chat.locator('.talk');
    await draft.fill('Erzähl');
    await draft.press('Enter');
    await expect(talk).toContainText('Absatz 59');
    await draft.fill('Weiter');
    await draft.press('Enter');
    await expect.poll(() => asked).toBe(2);
    await draft.fill('Noch nicht fertig');
    await talk.evaluate(e => { e.scrollTop = 200; });
    for (const to of ['left', 'tab-inspector', 'bottom', 'right']) {
        await way(page, 'chat', to);
        await expect(draft).toHaveValue('Noch nicht fertig');
        expect(await talk.evaluate(e => e.scrollTop)).toBe(200);
    }
    go();
    await expect(talk).toContainText('Die zweite Antwort');
    await expect(draft).toHaveValue('Noch nicht fertig');
    expect(errors).toEqual([]);
});

test('without dragging: the menu on the handle, with the keyboard, and the way back in the view menu', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar #assistant').click();
    const usual = [await box(page, CHAT), await box(page, PROPS), await box(page, STAGE)];
    await knob(page, 'chat').focus();
    await page.keyboard.press('Enter');
    const items = page.locator('[data-knob=chat] [role=menuitem]');
    await expect(items.first()).toBeFocused();
    await expect(items).toHaveText(['Nach links', 'Nach unten', 'Als Reiter zu „Eigenschaften“', 'Über „Eigenschaften“', 'Unter „Eigenschaften“', 'Rechts neben „Eigenschaften“', 'Schließen']);
    await shot(page, 'dock-menu-light');
    await page.keyboard.press('Escape');
    await expect(items).toHaveCount(0);
    await expect(knob(page, 'chat')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(items.first()).toBeFocused();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    // one above the other: they share the column, and the line between them is pulled like the others
    const p = await box(page, PROPS), c = await box(page, CHAT);
    expect([c.x, c.y, c.w]).toEqual([p.x, p.bottom, p.w]);
    const line = page.locator('.grip.flat');
    await expect(line).toHaveAttribute('aria-orientation', 'horizontal');
    await line.focus();
    await page.keyboard.press('ArrowUp');
    expect((await box(page, PROPS)).h).toBe(p.h - 16);
    await ed(page, "editor.set({theme: 'dark'})");
    await shot(page, 'dock-stacked-dark');

    // closed, and back again from the view menu
    await way(page, 'inspector', 'close');
    await expect(page.locator(PROPS)).toHaveCount(0);
    await page.locator('sh-top-bar #view').click();
    const view = page.locator('sh-view-options');
    await view.locator('[data-key="view.inspector"]').click();
    await expect(page.locator(PROPS)).toBeVisible();
    await shot(page, 'dock-view-menu-dark');
    // a menu with a lot in it stays within the window
    const menu = await view.locator('xpath=..').evaluate(e => ({bottom: e.getBoundingClientRect().bottom, window: innerHeight}));
    expect(menu.bottom).toBeLessThanOrEqual(menu.window);
    await view.locator('[data-key="view.panels.reset"]').click();
    expect([await box(page, CHAT), await box(page, PROPS), await box(page, STAGE)]).toEqual(usual);
    await expect(view.locator('[data-key="view.panels.reset"]')).toHaveCount(0);
});

test('the finish picker opens beside the properties, wherever they stand', async ({page}) => {
    await start(page);
    await way(page, 'inspector', 'left');
    expect((await box(page, PROPS)).x).toBe(68);
    await ed(page, "editor.set({layout: '3d'}); const w = Object.values(editor.store.doc.walls).find(w => w.levelId === editor.store.levelId); editor.store.select([{kind: 'wall', id: w.id}])");
    await page.locator(`${PROPS} [data-finish]`).first().click();
    const i = await box(page, PROPS), k = await box(page, `${PROPS} .picker`);
    expect(k.x).toBeGreaterThanOrEqual(i.right);
    expect(k.right).toBeLessThan(1700);
    await shot(page, 'dock-left-picker-light');
});

test('a small window keeps the drawing usable with everything below and beside it', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar #assistant').click();
    await way(page, 'chat', 'bottom');
    await page.setViewportSize({width: 1000, height: 640});
    const s = await box(page, STAGE);
    expect(s.w).toBeGreaterThanOrEqual(420);
    expect(s.h).toBeGreaterThanOrEqual(230);
    await shot(page, 'dock-small-light');
});

test('a broken arrangement falls back without a word, and a phone knows none', async ({page}) => {
    const errors = await start(page, 1700, {version: 1, left: [[{tabs: ['chat', 'chat'], active: 'chat'}]], right: 5});
    expect((await box(page, PROPS)).right).toBe(1700);
    expect((await box(page, PROPS)).w).toBe(288);
    await way(page, 'inspector', 'left');
    await page.setViewportSize({width: 390, height: 780});
    await expect(page.locator('.knob, .grip, .panetabs')).toHaveCount(0);
    await page.locator('nav [data-tab=chat]').click();
    expect((await box(page, CHAT)).w).toBe(390);
    expect(errors).toEqual([]);
});

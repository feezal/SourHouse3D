// The storey bar in the hand: carried, folded, remembered, and its list towards the side that has space.
import {expect, test, type Page} from '@playwright/test';

async function start(page: Page): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.setTool('select');
        editor.set({layout: '3d'});
    });
    await page.waitForTimeout(600);
}
const bar = (page: Page) => page.locator('sh-level-bar'), grip = (page: Page) => page.locator('sh-level-bar .mover'), card = (page: Page) => page.locator('sh-level-bar .card');
const level = (page: Page, code: string) => page.locator('sh-level-bar .level').filter({hasText: code});
const box = async (page: Page, what = 'sh-level-bar') => (await page.locator(what).first().boundingBox())!;
const current = (page: Page) => page.evaluate(() => { const s = window.sourhouse.editor.store; return s.doc.levels.find(l => l.id === s.levelId)!.name; });
/** by its grip, so far */
async function drag(page: Page, dx: number, dy: number): Promise<void> {
    const g = (await grip(page).boundingBox())!, x = g.x + g.width / 2, y = g.y + g.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx / 2, y + dy / 2, {steps: 3});
    await page.mouse.move(x + dx, y + dy, {steps: 3});
    await page.mouse.up();
}

test('carried by its grip, snapped to the edge, kept over a reload, and put back', async ({page}) => {
    await start(page);
    const stage = await box(page, '.stage'), usual = await box(page), was = await current(page);
    expect(stage.x + stage.width - usual.x - usual.width).toBeCloseTo(12, 0);
    await drag(page, -300, 120);
    const there = await box(page);
    expect([there.x - usual.x, there.y - usual.y]).toEqual([-300, 120]);
    expect([await current(page), await card(page).count()]).toEqual([was, 0]);
    // a press alone moves nothing, and Esc puts it back
    await grip(page).click();
    expect(await box(page)).toEqual(there);
    const g = (await grip(page).boundingBox())!;
    await page.mouse.move(g.x + 10, g.y + 5);
    await page.mouse.down();
    await page.mouse.move(g.x - 100, g.y + 60, {steps: 4});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect(await box(page)).toEqual(there);
    // beyond the edge it stays inside, at the edge
    await drag(page, -3000, 3000);
    const corner = await box(page);
    expect(corner.x - stage.x).toBeCloseTo(12, 0);
    expect(stage.y + stage.height - corner.y - corner.height).toBeCloseTo(12, 0);
    await page.reload();
    await start(page);
    const again = await box(page), after = await box(page, '.stage');
    expect([again.x - after.x, after.y + after.height - again.y - again.height].map(Math.round)).toEqual([12, 12]);
    // a lower window takes it along
    await page.setViewportSize({width: 1100, height: 520});
    await expect.poll(async () => { const a = await box(page), s = await box(page, '.stage'); return Math.round(s.y + s.height - a.y - a.height); }).toBe(12);
    await page.setViewportSize({width: 1280, height: 720});
    await grip(page).dblclick();
    await expect.poll(async () => { const a = await box(page), s = await box(page, '.stage'); return [s.x + s.width - a.x - a.width, a.y - s.y].map(Math.round); }).toEqual([12, 12]);
});

test('the list opens to the side with space, and the room is shown beside it', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await start(page);
    const inside = async () => {
        const c = (await card(page).boundingBox())!, s = await box(page, '.stage');
        expect(c.x).toBeGreaterThanOrEqual(s.x);
        expect(c.x + c.width).toBeLessThanOrEqual(s.x + s.width);
        expect(c.y).toBeGreaterThanOrEqual(s.y);
        expect(c.y + c.height).toBeLessThanOrEqual(s.y + s.height);
        return c;
    };
    await level(page, 'DG').hover();
    expect((await inside()).x).toBeLessThan((await box(page)).x);
    await page.mouse.move(600, 400);
    await expect(card(page)).toHaveCount(0);
    await drag(page, -3000, 3000);
    await level(page, 'DG').hover();
    const c = await inside();
    expect(c.x).toBeGreaterThan((await box(page)).x);
    await page.locator('sh-level-bar .place').filter({hasText: 'Eltern'}).click();
    await page.waitForTimeout(300);
    const left = await page.locator('sh-view3d').evaluate((v: HTMLElementTagNameMap['sh-view3d']) => {
        const {store} = window.sourhouse.editor, r = Object.values(store.doc.rooms).find(r => r.name === 'Eltern')!, y = store.doc.levels.find(l => l.id === r.levelId)!.elevation, own = v.getBoundingClientRect();
        return Math.min(...r.polygon.map(p => own.x + (v.rig.position.clone().set(p.x, y, p.y).project(v.rig.camera).x + 1) / 2 * own.width));
    });
    expect(left).toBeGreaterThan(c.x + c.width);
    // the keys go the other way round as well
    await level(page, 'DG').focus();
    await page.mouse.move(700, 200);
    await expect(card(page)).toHaveCount(0);
    await page.keyboard.press('ArrowRight');
    await expect(card(page)).toBeVisible();
});

test('folded it says the storey and the lock; with the keys and by search too', async ({page}) => {
    await start(page);
    await page.locator('sh-level-bar .fold').click();
    await expect(page.locator('sh-level-bar .now')).toHaveText('Erdgeschoss');
    expect((await box(page)).height).toBeLessThan(50);
    await expect(page.locator('sh-level-bar .lock')).toHaveCount(0);
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.setLock('building'); editor.run('level.up'); });
    await expect(page.locator('sh-level-bar .lock')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await start(page);
    const doc = await page.evaluate(() => JSON.stringify(window.sourhouse.editor.store.doc));
    await expect(page.locator('sh-level-bar .now')).toBeVisible();
    await page.locator('sh-level-bar .now').focus();
    await page.keyboard.press('Enter');
    await expect(level(page, 'EG')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('Geschossleiste einklappen');
    await page.keyboard.press('Enter');
    await expect(page.locator('sh-level-bar .now')).toBeVisible();
    // with the arrows it is moved, and everything goes back together
    await expect(grip(page)).toHaveAccessibleName('Geschossleiste verschieben');
    await grip(page).focus();
    const a = await box(page);
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('ArrowDown');
    const b = await box(page);
    expect(b.x).toBeLessThan(a.x);
    expect(b.y).toBeGreaterThan(a.y);
    await page.evaluate(() => window.sourhouse.editor.run('view.panels.reset'));
    await expect(level(page, 'EG')).toBeVisible();
    const s = await box(page, '.stage'), c = await box(page);
    expect([s.x + s.width - c.x - c.width, c.y - s.y].map(Math.round)).toEqual([12, 12]);
    expect(await page.evaluate(() => JSON.stringify(window.sourhouse.editor.store.doc))).toBe(doc);
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 780}, hasTouch: true, isMobile: true});
    test('it comes to rest at a side, and stays in reach over a sheet and when the phone is turned', async ({page}) => {
        await start(page);
        await page.locator('sh-app nav [data-tab="3d"]').tap();
        // on a phone everything is locked until somebody wants to change something
        await page.evaluate(() => window.sourhouse.editor.setLock('off'));
        await page.locator('sh-level-bar .fold').tap();
        const s = await box(page, '.stage');
        await drag(page, -90, 330);
        const a = await box(page);
        expect(Math.min(a.x - s.x, s.x + s.width - a.x - a.width)).toBeCloseTo(12, 0);
        expect(a.y).toBeGreaterThan(s.y + 250);
        await page.evaluate(() => { const {store} = window.sourhouse.editor; store.select([{kind: 'room', id: Object.values(store.doc.rooms)[0]!.id}]); });
        await expect(page.locator('sh-inspector')).toBeVisible();
        await expect.poll(async () => { const b = await box(page); return b.y + b.height - (await box(page, 'sh-inspector')).y; }).toBeLessThanOrEqual(0);
        await page.evaluate(() => window.sourhouse.editor.store.select([]));
        await expect.poll(async () => Math.round((await box(page)).y)).toBe(Math.round(a.y));
        await page.setViewportSize({width: 700, height: 390});
        await expect.poll(async () => { const b = await box(page), t = await box(page, '.stage'); return b.x >= t.x && b.y >= t.y && b.x + b.width <= t.x + t.width && b.y + b.height <= t.y + t.height; }).toBe(true);
        await expect(bar(page).locator('.now')).toBeVisible();
    });
    for (const [width, height] of [[390, 660], [430, 740]] as const) test(`with many storeys every switch is in it and in reach, ${width} × ${height}`, async ({page}) => {
        await page.setViewportSize({width, height});
        await start(page);
        await page.locator('sh-app nav [data-tab="3d"]').tap();
        // on a phone everything is locked until somebody wants to change something
        await page.evaluate(() => window.sourhouse.editor.setLock('off'));
        for (let i = 0; i < 5; i++) await page.evaluate(() => window.sourhouse.editor.run('level.add.above'));
        await expect.poll(() => bar(page).evaluate((e: HTMLElement) => {
            const own = e.getBoundingClientRect(), stage = e.offsetParent!.getBoundingClientRect(), root = e.shadowRoot!;
            const all = ['.roof', '.levels', '.walls', '.furnished', '.tech', '.whole', '.fan', '.lock', '.fold'].map(s => root.querySelector(s)!.getBoundingClientRect());
            return own.top >= stage.top && own.bottom <= stage.bottom && all.every((r, i) => r.height >= 24 && r.top >= (all[i - 1]?.bottom ?? own.top) - 0.5 && r.bottom <= own.bottom);
        })).toBe(true);
        await bar(page).locator('.walls').tap();
        expect(await page.evaluate(() => window.sourhouse.editor.settings.wallView)).toBe('full');
    });
});

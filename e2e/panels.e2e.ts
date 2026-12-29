import {expect, test, type Page} from '@playwright/test';

// The panels beside the drawing are pulled wider and narrower at their edge.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    await page.waitForTimeout(1500);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page, width = 1700): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.setViewportSize({width, height: 900});
    await page.addInitScript(() => {
        if (sessionStorage.getItem('sh.e2e')) return;
        localStorage.clear();
        localStorage.setItem('sh.lang', 'de');
        sessionStorage.setItem('sh.e2e', '1');
    });
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    if (await ed<number>(page, 'return Object.keys(editor.store.doc.walls).length') === 0) await page.locator('sh-welcome #demo').click();
    await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBeGreaterThan(3);
    await ed(page, "editor.setTool('select'); editor.store.select([])");
    return errors;
}
const width = async (page: Page, panel: string): Promise<number> => Math.round((await page.locator(panel).boundingBox())!.width);
const grip = (page: Page, side: string) => page.locator(`.grip[data-side=${side}]`);
async function pull(page: Page, side: string, by: number): Promise<void> {
    const b = (await grip(page, side).boundingBox())!, y = b.y + 300;
    await page.mouse.move(b.x, y);
    await page.mouse.down();
    for (let i = 1; i <= 5; i++) await page.mouse.move(b.x + (by * i) / 5, y);
    await page.mouse.up();
}

test('each panel is pulled at its edge, keeps its own width, and goes back with a double click', async ({page}) => {
    const errors = await start(page);
    await expect(grip(page, 'inspector')).toHaveCSS('cursor', 'col-resize');
    expect(await width(page, 'sh-inspector')).toBe(288);
    await pull(page, 'inspector', -120);
    expect(await width(page, 'sh-inspector')).toBe(408);
    await page.locator('sh-top-bar #assistant').click();
    expect(await width(page, 'sh-assistant-panel')).toBe(372);
    await pull(page, 'chat', -100);
    expect(await width(page, 'sh-assistant-panel')).toBe(472);
    expect(await width(page, 'sh-inspector')).toBe(408);
    await page.locator('sh-top-bar #assistant').click();
    await page.locator('sh-tool-rail [data-tool=item]').click();
    await pull(page, 'side', 90);
    expect(await width(page, 'sh-catalog-panel')).toBe(378);
    // the canvas has the size of its place: nothing is stretched
    const canvas = await page.locator('sh-view3d canvas').first().evaluate((c: HTMLCanvasElement) => ({drawn: c.width / c.height, shown: c.clientWidth / c.clientHeight, free: c.clientWidth - (c.getRootNode() as ShadowRoot).host.clientWidth}));
    expect(canvas.drawn).toBeCloseTo(canvas.shown, 2);
    expect(canvas.free).toBe(0);
    await shot(page, 'panels-wide-light');

    await page.reload();
    await expect.poll(() => width(page, 'sh-inspector').catch(() => 0)).toBe(408);
    await grip(page, 'inspector').dblclick({position: {x: 0, y: 300}, force: true});
    await expect.poll(() => width(page, 'sh-inspector')).toBe(288);
    await page.locator('sh-top-bar #assistant').click();
    expect(await width(page, 'sh-assistant-panel')).toBe(472);
    expect(errors).toEqual([]);
});

test('with the keyboard, and without pushing what is selected', async ({page}) => {
    await start(page);
    await ed(page, "editor.store.select([{kind: 'item', id: Object.values(editor.store.doc.items).find(i => i.levelId === editor.store.levelId).id}])");
    const before = await ed<string>(page, 'return JSON.stringify(editor.store.doc.items)'), g = grip(page, 'inspector');
    await expect(g).toHaveAttribute('role', 'separator');
    await expect(g).toHaveAttribute('aria-label', 'Breite: Eigenschaften');
    await g.focus();
    await page.keyboard.press('ArrowLeft');
    expect(await width(page, 'sh-inspector')).toBe(304);
    await expect(g).toHaveAttribute('aria-valuenow', '304');
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await width(page, 'sh-inspector')).toBe(368);
    await page.keyboard.press('Home');
    expect(await width(page, 'sh-inspector')).toBe(256);
    await ed(page, "editor.set({theme: 'dark'})");
    await shot(page, 'panels-narrow-dark');
    await page.keyboard.press('End');
    expect(await width(page, 'sh-inspector')).toBe(560);
    await page.keyboard.press('Enter');
    expect(await width(page, 'sh-inspector')).toBe(288);
    expect(await ed(page, 'return JSON.stringify(editor.store.doc.items)')).toBe(before);
});

test('the drawing keeps its place, also when the window shrinks, and the width comes back with the window', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar #assistant').click();
    await pull(page, 'chat', -2000);
    const stage = () => page.locator('.stage').boundingBox().then(b => Math.round(b!.width));
    expect(await stage()).toBeGreaterThanOrEqual(420);
    const chat = await width(page, 'sh-assistant-panel');
    expect(chat).toBeGreaterThan(700);
    await page.setViewportSize({width: 1000, height: 800});
    await expect.poll(stage).toBeGreaterThanOrEqual(420);
    await expect.poll(() => width(page, 'sh-assistant-panel')).toBeLessThan(chat);
    await page.setViewportSize({width: 1700, height: 900});
    await expect.poll(() => width(page, 'sh-assistant-panel')).toBe(chat);
});

test('a phone has nothing to pull', async ({page}) => {
    await start(page);
    await page.setViewportSize({width: 390, height: 780});
    await expect(page.locator('.grip')).toHaveCount(0);
    await page.locator('nav [data-tab=chat]').click();
    expect(await width(page, 'sh-assistant-panel')).toBe(390);
});

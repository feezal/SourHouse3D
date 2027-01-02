// What a pond and a pool are like under the water, and the deck that goes along with a pool.
import {expect, test, type Page} from '@playwright/test';

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => { window.sourhouse.editor.set({layout: '2d'}); });
    await page.locator('sh-plan').evaluate(v => (v as HTMLElement & {setViewport(v: object): void}).setViewport({x: -3, y: -2, scale: 60}));
    return errors;
}
/** drawn by hand, from corner to corner */
async function draw(page: Page, kind: string, a: [number, number], b: [number, number]): Promise<string> {
    await page.evaluate(kind => window.sourhouse.editor.setTool('zone', {kind}), kind);
    const at = (p: [number, number]) => page.locator('sh-plan').evaluate((v, [x, y]) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf({x: x!, y: y!}), p);
    const p = await at(a), q = await at(b);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, {steps: 3});
    await page.mouse.move(q.x, q.y, {steps: 3});
    await page.mouse.up();
    if (!await page.locator('sh-inspector').isVisible()) await page.evaluate(() => window.sourhouse.editor.run('view.inspector'));
    return await page.evaluate(() => window.sourhouse.editor.store.selection[0]!.id);
}
const section = (page: Page, id: string) => page.locator(`sh-inspector [data-section="${id}"]`);

test('a pond has zones, and their widths and depths are typed', async ({page}) => {
    const errors = await start(page);
    await draw(page, 'water', [0, 0], [6, 6]);
    const basin = section(page, 'basin');
    await expect(basin).toContainText('Zonen');
    await expect(basin.locator('[data-field="basin-deepest"]')).toHaveText('0,90 m');
    const before = await basin.locator('[data-field="basin-volume"]').textContent();
    const deep = basin.locator('[data-field="shelf-2-depth"] input');
    await deep.fill('1,2');
    await deep.press('Enter');
    await expect(basin.locator('[data-field="basin-deepest"]')).toHaveText('1,20 m');
    expect(await basin.locator('[data-field="basin-volume"]').textContent()).not.toBe(before);
    expect(errors).toEqual([]);
});

test('a pool gets a way in and a deck, and the deck goes along', async ({page}) => {
    const errors = await start(page), id = await draw(page, 'pool', [0, 0], [8, 4]), basin = section(page, 'basin');
    await basin.locator('select[data-field="basin-entry"], [data-field="basin-entry"] select').selectOption('roman');
    await expect(basin.locator('[data-field="basin-volume"]')).toContainText('m³');
    await basin.locator('select[data-field="surround"], [data-field="surround"] select').selectOption('deck');
    const box = () => page.evaluate(id => { const z = Object.values(window.sourhouse.editor.store.doc.zones).find(z => z.around?.pool === id); return z ? Math.round((Math.max(...z.polygon.map(p => p.x)) - Math.min(...z.polygon.map(p => p.x))) * 100) / 100 : 0; }, id);
    const first = await box();
    expect(first).toBeGreaterThan(11);
    await page.evaluate(id => window.sourhouse.editor.store.update('wider', d => { for (const p of d.zones[id]!.polygon) if (p.x > 4) p.x += 1; }), id);
    expect(await box()).toBeCloseTo(first + 1, 2);
    await page.evaluate(() => { const {store} = window.sourhouse.editor, z = Object.values(store.doc.zones).find(z => z.around)!; store.select([{kind: 'zone', id: z.id}]); });
    await expect(section(page, 'surround')).toContainText('Breite rundum');
    expect(errors).toEqual([]);
});

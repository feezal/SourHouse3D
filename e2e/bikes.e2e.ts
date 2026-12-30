import {expect, test} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';

// wide enough for the catalogue and the inspector side by side
test.use({viewport: {width: 1720, height: 950}});

// Bicycles and scooters of the catalogue: found by their kind, placed by a click, and as large as they stand.
test('a bicycle from the catalogue: found, placed, and as wide as it stands', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-welcome #demo').click();
    await expect(page.locator('sh-plan')).toBeVisible();
    const doc = () => page.evaluate(() => (window as unknown as {sourhouse: {editor: {store: {doc: unknown}}}}).sourhouse.editor.store.doc) as Promise<HomeDoc>;
    const bikes = async () => Object.values((await doc()).items).filter(i => i.type === 'ebike-trekking');

    if (!(await page.locator('sh-catalog-panel input').isVisible())) await page.locator('sh-tool-rail [data-tool=item]').click();
    await page.locator('sh-catalog-panel input').fill('Fahrrad');
    await expect(page.locator('sh-catalog-panel [data-item^=bike-], sh-catalog-panel [data-item^=ebike-], sh-catalog-panel [data-item=bicycle]')).toHaveCount(12);
    await page.locator('sh-catalog-panel input').fill('Roller');
    await expect(page.locator('sh-catalog-panel [data-item^=scooter-]')).toHaveCount(2);
    await page.locator('sh-catalog-panel input').fill('Pedelec');
    await expect(page.locator('sh-catalog-panel [data-item^=ebike-]')).toHaveCount(2);
    await page.locator('sh-catalog-panel [data-item=ebike-trekking]').click();
    const plan = (await page.locator('sh-plan').boundingBox())!;
    await page.mouse.move(plan.x + 60, plan.y + plan.height - 90, {steps: 4});
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(async () => (await bikes()).length).toBe(1);
    await page.keyboard.press('Escape');
    const bike = (await bikes())[0]!;
    await page.evaluate(id => (window as unknown as {sourhouse: {editor: {store: {select(r: object[]): void}}}}).sourhouse.editor.store.select([{kind: 'item', id}]), bike.id);

    // its shape is fetched when it is first needed: then it is no stand-in any more
    const triangles = () => page.evaluate(id => (window as unknown as {sourhouse: {editor: {model: {parts: {ref: {id: string}; mesh: {indices: {length: number}}}[]}}}}).sourhouse.editor.model.parts
        .filter(p => p.ref.id === id).reduce((s, p) => s + p.mesh.indices.length / 3, 0), bike.id);
    await expect.poll(triangles).toBeGreaterThan(10_000);
    const panel = page.locator('sh-inspector');
    await expect(panel).toContainText('Rahmengröße');
    await expect(panel).toContainText('Abgestellt');
    await expect(panel).toContainText('Kindersitz');
    await expect(panel.locator('[data-section=options] [data-field=bar]')).toHaveText('0,70 m');
    // on its stand it leans: the room it takes is what the plan and the measures show
    expect(bike).toMatchObject({w: 0.699, d: 1.918});
    // the bicycle that was in the demo house before the kinds is still one
    expect(Object.values((await doc()).items).some(i => i.type === 'bicycle')).toBe(true);
    expect(errors).toEqual([]);
});

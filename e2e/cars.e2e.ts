import {expect, test} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';

// wide enough for the catalogue and the inspector side by side
test.use({viewport: {width: 1720, height: 950}});

// The cars of the catalogue: found by what they are, placed by a click, one size, and the inspector says how wide they get.
test('a car from the catalogue: found, placed, painted, and never stretched', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-welcome #demo').click();
    await expect(page.locator('sh-plan')).toBeVisible();
    const doc = () => page.evaluate(() => (window as unknown as {sourhouse: {editor: {store: {doc: unknown}}}}).sourhouse.editor.store.doc) as Promise<HomeDoc>;
    const cars = async () => Object.values((await doc()).items).filter(i => i.type.startsWith('car-'));

    if (!(await page.locator('sh-catalog-panel input').isVisible())) await page.locator('sh-tool-rail [data-tool=item]').click();
    // found by kind: the estates in three sizes, the open ones
    await page.locator('sh-catalog-panel input').fill('Kombi');
    await expect(page.locator('sh-catalog-panel [data-item^=car-]')).toHaveCount(3);
    await page.locator('sh-catalog-panel input').fill('Cabrio');
    await expect(page.locator('sh-catalog-panel [data-item^=car-]')).toHaveCount(2);
    await page.locator('sh-catalog-panel input').fill('Kleinwagen');
    await page.locator('sh-catalog-panel [data-item=car-small-hatchback]').click();
    const plan = (await page.locator('sh-plan').boundingBox())!;
    await page.mouse.move(plan.x + 60, plan.y + plan.height - 90, {steps: 4});
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(async () => (await cars()).length).toBe(1);
    await page.keyboard.press('Escape');
    const car = (await cars())[0]!;
    await page.evaluate(id => (window as unknown as {sourhouse: {editor: {store: {select(r: object[]): void}}}}).sourhouse.editor.store.select([{kind: 'item', id}]), car.id);

    // its shape is fetched when it is first needed: then it is no block any more, and has the wheels one can choose
    const triangles = () => page.evaluate(id => (window as unknown as {sourhouse: {editor: {model: {parts: {ref: {id: string}; mesh: {indices: {length: number}}}[]}}}}).sourhouse.editor.model.parts
        .filter(p => p.ref.id === id).reduce((s, p) => s + p.mesh.indices.length / 3, 0), car.id);
    await expect.poll(triangles).toBeGreaterThan(20_000);
    const panel = page.locator('sh-inspector');
    await expect(panel).toContainText('Felgen');
    await expect(panel.locator('[data-section=options]')).toContainText('Breite ohne Spiegel');
    await expect(panel.locator('[data-field=width]').last()).toBeVisible();
    await expect(panel.locator('[data-section=options] [data-field=wheelbase]')).toHaveText('2,56 m');
    // the plan shows both open doors of each side
    await expect(page.locator('sh-plan path.dash')).not.toHaveCount(0);
    expect((await cars())[0]).toMatchObject({w: 1.98, d: 4.06, h: 1.48});
    expect(errors).toEqual([]);
});

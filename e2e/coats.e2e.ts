import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';

/** a garage of 8 × 6 m with two doors in its front and a window with a shutter at the back */
async function open(page: Page): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object): void};
        const {store} = window.sourhouse.editor;
        store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 8, h: 6}));
        store.update('things', d => {
            const on = (y: number) => Object.values(d.walls).find(w => w.levelId === store.levelId && Math.abs(w.a.y - y) < 0.5 && Math.abs(w.b.y - y) < 0.5)!.id;
            for (const [id, pos] of [['g1', 2], ['g2', 5.6]] as const) d.openings[id] = {id, wallId: on(6), kind: 'door', type: 'door-garage', pos, width: 2.5, height: 2.125, sill: 0};
            d.openings.w = {id: 'w', wallId: on(0), kind: 'window', type: 'window', pos: 3, width: 1.2, height: 1.2, sill: 0.9, sashes: 1, shutter: {kind: 'roller'}};
        });
    });
}
const openings = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc.openings);
const take = (page: Page, ...ids: string[]) => page.evaluate(ids => window.sourhouse.editor.store.select(ids.map(id => ({kind: 'opening' as const, id}))), ids);
const undo = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.undo());
const OAK = {material: 'wood', params: {species: 'oak-white'}};

test('a garage door in light wood is one press and one step; a colour of one\'s own is still there', async ({page}) => {
    await open(page);
    await take(page, 'g1');
    const row = page.locator('sh-inspector [data-finish=leaf]'), picker = page.locator('sh-inspector sh-material-picker');
    await expect(row).toContainText('Weiß');
    await row.click();
    await expect(picker.locator('[data-offer] span')).toHaveText(['Weiß', 'Hellgrau', 'Anthrazit', 'Braun', 'Holz hell', 'Golden Oak', 'Nussbaum', 'Holz dunkel']);
    await expect(picker.locator('[data-offer=white]')).toHaveAttribute('aria-checked', 'true');
    await picker.locator('[data-offer=wood-dark]').click();
    await picker.locator('[data-offer=wood-light]').click();
    expect((await openings(page)).g1!.leafColor).toEqual(OAK);
    await page.keyboard.press('Escape');
    await expect(row).toContainText('Holz hell');
    await undo(page);
    expect((await openings(page)).g1!.leafColor).toBeUndefined();
    await row.click();
    await picker.locator('.hex').fill('#123456');
    await picker.locator('.hex').press('Enter');
    await page.keyboard.press('Escape');
    expect((await openings(page)).g1!.leafColor).toBe('#123456');
});

test('two garage doors at once', async ({page}) => {
    await open(page);
    await take(page, 'g1', 'g2');
    await page.locator('sh-inspector [data-finish=leaf]').click();
    await page.locator('sh-inspector sh-material-picker [data-offer=golden-oak]').click();
    await page.keyboard.press('Escape');
    const all = await openings(page);
    expect(all.g1!.leafColor).toMatchObject({material: 'wood', color: '#a8692f'});
    expect(all.g2!.leafColor).toEqual(all.g1!.leafColor);
    await undo(page);
    expect((await openings(page)).g2!.leafColor).toBeUndefined();
});

test('a shutter has the usual colours and any other', async ({page}) => {
    await open(page);
    await take(page, 'w');
    const row = page.locator('sh-inspector [data-field=shutter-color]');
    await row.locator('[aria-label=Anthrazit]').click();
    expect((await openings(page)).w!.shutter).toEqual({kind: 'roller', color: '#3f4448'});
    await expect(row.locator('[aria-label=Anthrazit]')).toHaveAttribute('aria-checked', 'true');
    await row.locator('input[type=color]').evaluate((e: HTMLInputElement) => { e.value = '#ff0000'; e.dispatchEvent(new Event('input', {bubbles: true})); e.dispatchEvent(new Event('change', {bubbles: true})); });
    expect((await openings(page)).w!.shutter!.color).toBe('#ff0000');
});

test('on a phone the picker lies on the screen, and the house is seen above it', async ({page}) => {
    await page.setViewportSize({width: 430, height: 932});
    await open(page);
    await page.getByRole('tab', {name: '3D'}).or(page.locator('sh-app nav button', {hasText: '3D'})).first().click();
    await take(page, 'g1');
    await page.locator('sh-inspector [data-finish=leaf]').click();
    await page.locator('sh-inspector sh-material-picker [data-offer=wood-light]').click();
    const box = (await page.locator('sh-inspector .picker').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(430);
    expect(box.y).toBeGreaterThan(300);
    expect(box.y + box.height).toBeLessThanOrEqual(932);
    expect((await openings(page)).g1!.leafColor).toEqual(OAK);
});

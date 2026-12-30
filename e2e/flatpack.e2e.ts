// Furniture in the common sizes of shops: found together, pulled out to a bed, pictures of one's own on a ledge.
import {expect, test, type Page} from '@playwright/test';
import type {Item} from '../src/model/types.ts';
import {picture} from './picture-kit.ts';

const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => { if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`}); };
const item = (page: Page, id: string): Promise<Item> => page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!, id);

async function room(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.store.update('room', d => {
            const levelId = d.levels[0]!.id, c = [[0, 0], [6, 0], [6, 4.5], [0, 4.5]].map(([x, y]) => ({x: x!, y: y!}));
            c.forEach((a, i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.2}));
            d.items['bed'] = {id: 'bed', levelId, type: 'sofa-bed', x: 1.5, y: 0.48, elevation: 0, rotation: 0, w: 1.26, d: 0.76, h: 0.73};
            d.items['ledge'] = {id: 'ledge', levelId, type: 'picture-ledge', x: 4, y: 0.16, elevation: 1.3, rotation: 0, w: 1.15, d: 0.12, h: 0.07};
        });
        editor.set({layout: 'split', levels: 'current', showRoof: false});
        editor.setTool('select');
    });
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    return errors;
}
const select = (page: Page, id: string) => page.evaluate(id => window.sourhouse.editor.store.select([{kind: 'item', id}]), id);

test('what comes flat-packed is found together, by its own word and by what it is', async ({page}) => {
    const errors = await room(page);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel'), tiles = panel.locator('.tile'), all = await page.evaluate(async () => (await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as {allItemTypes(): unknown[]}).allItemTypes().length);
    await panel.locator('[data-mark=flatpack]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Mitnahmemöbel');
    for (const id of ['bookcase-modular', 'cube-shelf', 'sofa-bed', 'picture-ledge', 'basket-shelf']) await expect(panel.locator(`[data-item=${id}]`)).toHaveCount(1);
    await expect(panel.locator('[data-item=toilet]')).toHaveCount(0);
    await expect(panel.locator('.empty')).toHaveCount(0);
    expect(await tiles.count()).toBeLessThan(all / 2);
    await page.waitForTimeout(1500);
    await shot(page, 'flatpack-catalogue');
    for (const [word, id] of [['Ohrensessel', 'armchair-wing'], ['Drahtkorb', 'basket-shelf'], ['Schlafcouch', 'sofa-bed'], ['Tagesbett', 'bed-day'], ['Klapptisch', 'table-gateleg'], ['Raumteiler', 'room-divider'], ['Spielzeug', 'toy-storage'], ['Bettkasten', 'bed-double'], ['Mitnahmemöbel', 'cube-shelf']] as const) {
        await panel.locator('input').fill(word);
        await expect(panel.locator(`[data-item=${id}]`), word).toHaveCount(1);
    }
    expect(errors).toEqual([]);
});

test('a sofa bed is pulled out and pushed back by one switch, and is what it was', async ({page}) => {
    const errors = await room(page);
    await select(page, 'bed');
    const before = await item(page, 'bed'), pull = page.locator('sh-inspector').getByRole('switch', {name: 'Als Bett ausgezogen'});
    await pull.click();
    const out = await item(page, 'bed');
    expect(out.d).toBeCloseTo(2.09, 6);
    expect(out.w).toBe(before.w);
    // its back stays at the wall
    expect(out.y - out.d / 2).toBeCloseTo(before.y - before.d / 2, 6);
    await page.waitForTimeout(600);
    await shot(page, 'flatpack-sofa-bed');
    await pull.click();
    const shut = await item(page, 'bed');
    expect([shut.d, shut.y]).toEqual([before.d, before.y]);
    expect(errors).toEqual([]);
});

test('own pictures stand on a ledge', async ({page}) => {
    const errors = await room(page), panel = page.locator('sh-own-picture');
    await select(page, 'ledge');
    await expect(panel.locator('.wall button')).toHaveCount(3);
    // they are higher than the ledge itself: the choice shows them whole
    const wall = (await panel.locator('.wall').boundingBox())!;
    for (const b of await panel.locator('.wall button').all()) {
        const r = (await b.boundingBox())!;
        expect(r.y).toBeGreaterThan(wall.y - 1);
        expect(r.y + r.height).toBeLessThan(wall.y + wall.height + 1);
    }
    await panel.locator('#own-files').setInputFiles(await picture(page, 'see.jpg', {w: 1200, h: 900}));
    await expect(panel.locator('#own-crop')).toBeVisible();
    expect(Object.keys((await item(page, 'ledge')).pictures!)).toEqual(['0']);
    await page.waitForTimeout(600);
    await shot(page, 'flatpack-ledge');
    // nothing on it: nothing to choose
    await page.evaluate(() => window.sourhouse.editor.store.update('empty', d => void (d.items['ledge']!.params = {count: '0'})));
    await expect(panel.locator('.wall')).toHaveCount(0);
    expect(errors).toEqual([]);
});

import {expect, test, type Page} from '@playwright/test';

// Candles on a Christmas tree: one button in its panel, then a lamp with a name.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a conifer gets its candles with one click, and they have a name', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('tree', d => { d.items['t'] = {id: 't', levelId, type: 'tree-spruce', name: 'Weihnachtsbaum', x: 1, y: 1, elevation: 0, rotation: 0, w: 1.4, d: 1.4, h: 2.15}; });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 't'}]);
    });
    const panel = page.locator('sh-inspector'), box = panel.locator('[data-section=candles]');
    await box.getByRole('button', {name: 'Kerzen anbringen'}).click();
    await expect.poll(() => ed(page, "return editor.model.parts.filter(p => p.ref.id === 't').map(p => p.ref.part)")).toContain('flame');
    const name = box.getByLabel('Name', {exact: true});
    await expect(name).toHaveAttribute('placeholder', 'Licht Weihnachtsbaum');
    await expect(box.locator('[data-field=light]')).toBeVisible();
    await name.fill('Lichterkette');
    await name.press('Enter');
    expect(await ed(page, "return editor.store.doc.items.t.lightName")).toBe('Lichterkette');
    // lit in the evening, by itself: the 3D view has to make its shaders for it
    await ed(page, 'editor.set({time: 22})');
    await page.waitForTimeout(1200);
    await box.getByRole('button', {name: 'Kerzen abnehmen'}).click();
    await expect(box.getByRole('button', {name: 'Kerzen anbringen'})).toBeVisible();
    await expect(name).toHaveCount(0);
    expect(errors).toEqual([]);
});

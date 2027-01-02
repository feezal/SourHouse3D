import {expect, test, type Page} from '@playwright/test';

// The camera with a light: its lamp is switched and named in the panel by itself. The one for indoors pulls its head in.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('the light of an outdoor camera has its switch and its name, and the indoor camera hides its head', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('cameras', d => {
            d.items['out'] = {id: 'out', levelId, type: 'camera-light', name: 'Kamera Tür', x: 1, y: 1, elevation: 2.2, rotation: 0, w: 0.08, d: 0.11, h: 0.22};
            d.items['in'] = {id: 'in', levelId, type: 'camera-indoor', x: 2, y: 1, elevation: 0.75, rotation: 0, w: 0.09, d: 0.09, h: 0.19};
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 'out'}]);
    });
    const panel = page.locator('sh-inspector'), box = panel.locator('[data-section=own-lamp]');
    await expect(box.locator('h4')).toHaveText('Licht');
    await expect(panel.locator('[data-section=candles]')).toHaveCount(0);
    const name = box.getByLabel('Name', {exact: true});
    await expect(name).toHaveAttribute('placeholder', 'Licht Kamera Tür');
    await name.fill('Hoflicht');
    await name.press('Enter');
    expect(await ed(page, 'return editor.store.doc.items.out.lightName')).toBe('Hoflicht');
    await box.locator('[data-field=light]').click();
    expect(await ed(page, 'return editor.store.doc.items.out.light')).toMatchObject({on: false});
    // the other form comes in its own size and colour
    await panel.getByRole('button', {name: 'Kantige Säule'}).click();
    expect(await ed(page, 'const i = editor.store.doc.items.out; return [i.params.form, i.w, i.d, i.h]')).toEqual(['bar', 0.07, 0.1, 0.24]);
    // lit in the evening: the 3D view has to make its shaders for it
    await ed(page, "editor.store.update('on', d => { d.items.out.light = {on: true}; }); editor.set({time: 22})");
    await page.waitForTimeout(1200);

    await ed(page, "editor.store.select([{kind: 'item', id: 'in'}])");
    await expect(panel.locator('[data-section=own-lamp]')).toHaveCount(0);
    const state = () => ed<number[]>(page, "return editor.model.parts.filter(p => p.ref.id === 'in' && p.motion).map(p => p.state)");
    expect(new Set(await state())).toEqual(new Set([1]));
    await panel.locator('[data-field=privacy]').click();
    await expect.poll(async () => [...new Set(await state())]).toEqual([0]);
    await expect(panel.locator('[data-field=turn]')).toBeVisible();
    await panel.getByRole('button', {name: 'Kompakt'}).click();
    await expect(panel.locator('[data-field=turn]')).toHaveCount(0);
    expect(errors).toEqual([]);
});

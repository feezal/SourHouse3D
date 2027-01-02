// Hinged shutters: chosen in the panel, closed, a heart of a typed height, by command for several windows, and a hint where there is no room.
import {expect, test} from '@playwright/test';

test('hinged shutters with a heart of 12 cm, closed; then all windows open theirs', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(() => {
        const {editor} = window.sourhouse, {store} = editor, on = {levelId: store.levelId, thickness: 0.365};
        store.update('house', d => {
            const p = [[0, 0], [10, 0], [10, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
            p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, ...on, a, b: p[(i + 1) % 4]!}; });
            for (const [id, pos] of [['a', 2], ['b', 5], ['c', 6.4]] as const) d.openings[id] = {id, wallId: 'w2', kind: 'window', type: 'window', pos, width: 1, height: 1.4, sill: 0.9, sashes: 2, flipSide: true};
        });
        editor.set({layout: '3d'});
        store.select([{kind: 'opening', id: 'a'}]);
    });
    const shutter = (id: string) => page.evaluate(x => window.sourhouse.editor.store.doc.openings[x]!.shutter, id);
    const panel = page.locator('sh-inspector'), field = (id: string) => panel.locator(`[data-field=${id}]`);
    const type = async (id: string, v: string) => {
        const input = panel.locator(`input[data-field=${id}], [data-field=${id}] input`).first();
        await input.fill(v);
        await input.press('Enter');
    };
    await panel.locator('select[data-field=shutter-kind]').selectOption({label: 'Klappläden'});
    expect(await shutter('a')).toEqual({kind: 'hinged'});
    await expect(field('shutter-heart')).toHaveCount(0);
    await panel.locator('select[data-field=shutter-style]').selectOption({label: 'Bretter mit Herz'});
    await type('shutter-heart', '12 cm');
    await type('shutter', '100');
    expect(await shutter('a')).toEqual({kind: 'hinged', style: 'heart', heart: 0.12, closed: 1});
    await expect(panel.locator('[data-hint=shutter-meets], [data-hint=heart-small]')).toHaveCount(0);

    // no more than there is room for; a window that gets narrower keeps the measure and says so
    await type('shutter-heart', '45 cm');
    const most = (await shutter('a'))!.heart!;
    expect(most).toBeLessThan(0.4);
    await type('width', '0,5');
    await expect(panel.locator('[data-hint=heart-small]')).toBeVisible();
    expect((await shutter('a'))!.heart).toBe(most);
    await type('width', '1');
    await type('shutter-heart', '12 cm');

    // both at once by command; the two are so near to each other that their leaves meet
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'opening', id: 'b'}, {kind: 'opening', id: 'c'}]));
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('Klappläden');
    await page.locator('sh-palette .row', {hasText: 'Klappläden anbringen'}).click();
    expect([await shutter('b'), await shutter('c')]).toEqual([{kind: 'hinged'}, {kind: 'hinged'}]);
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'opening', id: 'b'}]));
    await expect(panel.locator('[data-hint=shutter-meets]')).toBeVisible();
    await page.evaluate(() => window.sourhouse.editor.store.select(['a', 'b', 'c'].map(id => ({kind: 'opening' as const, id}))));
    await page.evaluate(() => window.sourhouse.editor.run('shutter.close'));
    expect((await Promise.all(['a', 'b', 'c'].map(shutter))).map(s => s!.closed)).toEqual([1, 1, 1]);
    await page.evaluate(() => window.sourhouse.editor.run('shutter.open'));
    expect((await Promise.all(['a', 'b', 'c'].map(shutter))).map(s => s!.closed ?? 0)).toEqual([0, 0, 0]);
    await page.keyboard.press('Control+z');
    expect((await shutter('a'))!.closed).toBe(1);
    expect(errors).toEqual([]);
});

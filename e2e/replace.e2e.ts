import {expect, test, type Page} from '@playwright/test';
import type {Item} from '../src/model/types.ts';

// "Replace by …": from the inspector and from the palette, one piece and several, taken back in one step.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const item = (page: Page, id: string) => ed<Item>(page, `return editor.store.doc.items[${JSON.stringify(id)}]`);

test('two lamps become paper lamps, and stay the same lamps', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-welcome #demo').click();
    await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBeGreaterThan(3);
    await ed(page, `editor.setTool('select'); const r = Object.values(editor.store.doc.rooms).filter(r => r.auto && r.levelId === editor.store.levelId)[0];
        const x = r.polygon.reduce((s, p) => s + p.x, 0) / r.polygon.length, y = r.polygon.reduce((s, p) => s + p.y, 0) / r.polygon.length;
        editor.store.update('put', d => { for (const [id, by] of [['L', -0.5], ['R', 0.5]]) d.items[id] = {id, levelId: r.levelId, type: 'lamp-floor', name: 'Lampe ' + id, x: x + by, y, elevation: 0, rotation: 15, w: 0.3, d: 0.3, h: 1.3}; });
        editor.store.select([{kind: 'item', id: 'L'}])`);
    const was = await item(page, 'L'), panel = page.locator('sh-catalog-panel'), inspector = page.locator('sh-inspector');

    // called off: nothing has changed and the catalogue is gone again
    await inspector.getByRole('button', {name: 'Ersetzen durch …'}).click();
    await expect(panel.locator('[data-replacing="1"]')).toContainText('Lampe L');
    await panel.getByRole('button', {name: 'Abbrechen'}).click();
    await expect(panel).toHaveCount(0);
    expect(await item(page, 'L')).toEqual(was);

    // both, by the palette
    await ed(page, "editor.store.select([{kind: 'item', id: 'L'}, {kind: 'item', id: 'R'}])");
    await page.keyboard.press('Control+k');
    await page.keyboard.type('ersetzen durch');
    await page.keyboard.press('Enter');
    await expect(panel.locator('[data-replacing="2"]')).toContainText('2 Möbel');
    await panel.locator('input[type=search]').fill('papier');
    await panel.locator('[data-item="lamp-paper"]').click();
    await expect(panel).toHaveCount(0);
    for (const id of ['L', 'R']) expect(await item(page, id)).toMatchObject({id, name: `Lampe ${id}`, type: 'lamp-paper', rotation: 15, w: 0.22, d: 0.22, h: 1.4, elevation: 0, params: {shape: 'square'}});
    expect((await item(page, 'L')).x).toBe(was.x);
    if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/replace.png`});
    await ed(page, 'editor.store.undo()');
    expect(await item(page, 'L')).toEqual(was);
    expect((await item(page, 'R')).type).toBe('lamp-floor');

    // another selection means that it was not meant any more
    await ed(page, "editor.store.select([{kind: 'item', id: 'L'}])");
    await inspector.locator('[data-act="edit.replace"]').click();
    await expect(panel.locator('[data-replacing]')).toBeVisible();
    await ed(page, "editor.store.select([{kind: 'item', id: 'R'}])");
    await expect(panel.locator('[data-replacing]')).toHaveCount(0);
    expect(errors).toEqual([]);
});

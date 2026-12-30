import {expect, test, type Page} from '@playwright/test';
import {takesFiles} from './files-kit.ts';
import {stairHome} from '../test/stair-kit.ts';

const doc = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc);
const count = async (page: Page) => {
    const d = await doc(page);
    return [Object.keys(d.stairs).length, Object.values(d.items).filter(i => /^Treppe/.test(i.name ?? '')).length];
};
const undo = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.undo());
async function open(page: Page, n = 2): Promise<void> {
    takesFiles(page);
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    page.once('filechooser', c => void c.setFiles({name: 'Haus.sh3d', mimeType: 'application/octet-stream', buffer: Buffer.from(stairHome(n))}));
    await page.evaluate(() => void window.sourhouse.editor.run('file.import.sh3d'));
    await expect.poll(() => count(page)).toEqual([n, 0]);
}
/** The house as it was before this could be done: with its furniture, and nobody asked yet. */
async function old(page: Page, n = 2): Promise<void> {
    await open(page, n);
    await undo(page);
    await expect.poll(() => count(page)).toEqual([0, n]);
    await expect(page.locator('#save-state.saved')).toBeVisible();
    await page.evaluate(() => localStorage.removeItem('sh.stairs.asked'));
    await page.reload();
    await expect(page.locator('sh-stair-hint #convert')).toBeVisible();
}

test('an import has its stairs as stairs, says so, and gives the furniture back', async ({page}) => {
    await open(page);
    await expect(page.locator('sh-stair-hint #convert')).toHaveCount(0);
    await page.getByText('Details', {exact: true}).click();
    const report = page.locator('sh-import-panel dialog');
    await expect(report).toContainText('Treppe 1');
    await report.locator('#stairs-back').click();
    await expect.poll(() => count(page)).toEqual([0, 2]);
    await page.keyboard.press('Escape');
    // that was an answer: it is not asked again
    await expect(page.locator('sh-stair-hint #convert')).toHaveCount(0);
    await undo(page);
    await expect.poll(() => count(page)).toEqual([2, 0]);
});

test('a house from before is asked once, one click has them all, undo takes them back', async ({page}) => {
    await old(page);
    const hint = page.locator('sh-stair-hint');
    await expect(hint).toContainText('2 Treppen sind noch Möbel aus dem Import');
    await hint.getByRole('button', {name: 'Alle umwandeln'}).click();
    await expect.poll(() => count(page)).toEqual([2, 0]);
    await expect(hint.locator('#convert')).toHaveCount(0);
    await undo(page);
    await expect.poll(() => count(page)).toEqual([0, 2]);
    await expect(page.locator('#save-state.saved')).toBeVisible();
    await page.reload();
    await expect.poll(() => count(page)).toEqual([0, 2]);
    await page.waitForFunction(() => window.sourhouse.editor !== undefined);
    await expect(hint.locator('#convert')).toHaveCount(0);
});

test('left as they are, it changes nothing', async ({page}) => {
    await old(page);
    const before = await doc(page);
    await page.locator('sh-stair-hint #later').click();
    await expect(page.locator('sh-stair-hint #convert')).toHaveCount(0);
    expect(await doc(page)).toEqual(before);
});

test('in the window one chooses which, and whose look it takes', async ({page}) => {
    await old(page, 3);
    await page.locator('sh-stair-hint #look').click();
    const dialog = page.locator('sh-stairs-dialog dialog'), id = async (name: string) => Object.values((await doc(page)).items).find(i => i.name === name)!.id;
    const [one, two, three] = [await id('Treppe 1'), await id('Treppe 2'), await id('Treppe 3')];
    await expect(dialog.locator('.stair')).toHaveCount(4);
    await expect(dialog.locator('.stair').filter({hasText: 'Leiter'}).locator('input')).toBeDisabled();
    await page.evaluate(i => window.sourhouse.editor.store.update('x', d => {
        for (const s of ['oak']) d.items[i]!.finishes = {[s]: {material: 'marble', color: '#aabbcc'}};
    }), three);
    await dialog.locator(`[id="look-${one}"]`).selectOption(`item:${three}`);
    await dialog.locator(`.stair[data-stair="${two}"] input`).uncheck();
    await dialog.getByRole('button', {name: '2 Treppen umwandeln'}).click();
    await expect.poll(() => count(page)).toEqual([2, 1]);
    const made = Object.values((await doc(page)).stairs), look = (n: string) => made.find(s => s.name === n)!;
    expect(look('Treppe 1').treads).toEqual(look('Treppe 3').treads);
    expect(look('Treppe 1').style).toBe(look('Treppe 3').style);
});

test('one alone by the button in its panel, by the menu, and the look later on', async ({page}) => {
    await old(page);
    await page.locator('sh-stair-hint #later').click();
    const select = (kind: 'item' | 'stair', name: string) => page.evaluate(([k, n]) => {
        const {store} = window.sourhouse.editor, all = k === 'item' ? store.doc.items : store.doc.stairs;
        store.select([{kind: k as 'item', id: Object.values(all).find(x => x.name === n)!.id}]);
    }, [kind, name]);
    await select('item', 'Treppe 1');
    await page.getByRole('button', {name: 'In eigene Treppe umwandeln'}).click();
    await expect.poll(() => count(page)).toEqual([1, 1]);
    expect(await page.evaluate(() => window.sourhouse.editor.store.selection.map(r => r.kind))).toEqual(['stair']);
    await select('item', 'Treppe 2');
    await page.evaluate(() => void window.sourhouse.editor.run('stair.convert'));
    await expect.poll(() => count(page)).toEqual([2, 0]);
    const first = Object.values((await doc(page)).stairs).find(s => s.name === 'Treppe 1')!;
    await page.evaluate(id => window.sourhouse.editor.store.update('x', d => void (d.stairs[id]!.treads = {material: 'marble', color: '#aabbcc'})), first.id);
    await select('stair', 'Treppe 2');
    await page.locator('[data-field="stair-like"] select').selectOption(`stair:${first.id}`);
    await expect.poll(async () => Object.values((await doc(page)).stairs).find(s => s.name === 'Treppe 2')!.treads).toEqual({material: 'marble', color: '#aabbcc'});
});

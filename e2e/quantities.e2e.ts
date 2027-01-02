// "Mengen": the panel counts what is drawn, shows where it lies, and the table, the page and the panel say the same.
import {readFileSync} from 'node:fs';
import {expect, test, type Page} from '@playwright/test';

async function start(page: Page): Promise<void> {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, levelId = store.levelId;
        store.update('garden', d => {
            const rect = (x: number, y: number, w: number, h: number) => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
            d.zones['t'] = {id: 't', levelId, kind: 'paving', polygon: rect(0, 0, 4, 5), height: 0.02, finish: {material: 'paving-slabs'}};
            d.zones['b'] = {id: 'b', levelId, kind: 'flowerbed', polygon: rect(8, 0, 2, 2), height: 0.03, finish: {material: 'flower-bed'}, planting: [{species: 'lavender', share: 1}]};
        });
    });
}
const panel = (page: Page) => page.locator('sh-quantities-panel');

test('the panel counts, shows where it is, and goes along with the drawing', async ({page}) => {
    await start(page);
    await page.evaluate(() => window.sourhouse.editor.run('view.quantities'));
    const slabs = panel(page).locator('[data-group="paving"]');
    await expect(slabs).toContainText('20,00 m²');
    await expect(slabs).toContainText('21,00 m² mit Verschnitt');
    await expect(panel(page).locator('[data-section="base"]')).toContainText('8,00 t');
    await slabs.click();
    expect(await page.evaluate(() => window.sourhouse.editor.store.selection)).toEqual([{kind: 'zone', id: 't'}]);
    await page.evaluate(() => window.sourhouse.editor.run('view.inspector'));
    // cars on it: thicker; the section drawing is in the inspector
    const layers = page.locator('sh-inspector [data-section="layers"]');
    await expect(layers).toBeVisible();
    await layers.locator('select').selectOption('drive');
    await expect(panel(page).locator('[data-section="base"]')).toContainText('12,00 t');
    await panel(page).locator('summary').click();
    const waste = panel(page).locator('[data-field="assume-waste"] input');
    await waste.fill('10');
    await waste.press('Enter');
    await expect(slabs).toContainText('22,00 m² mit Verschnitt');
    await page.evaluate(() => window.sourhouse.editor.run('edit.undo'));
    await expect(slabs).toContainText('21,00 m² mit Verschnitt');
});

test('the table and the page have the rows of the panel', async ({page}) => {
    await start(page);
    await page.evaluate(() => window.sourhouse.editor.run('view.quantities'));
    await expect(panel(page).locator('[data-row]').first()).toBeVisible();
    const rows = await panel(page).locator('[data-row]').evaluateAll(all => all.map(x => [x.querySelector('span')!.textContent!.trim(), x.querySelector('b')!.textContent!.trim()] as const));
    expect(rows.length).toBeGreaterThan(4);
    const waiting = page.waitForEvent('download');
    await panel(page).locator('[data-act="file.export.quantities"]').click();
    const csv = readFileSync(await (await waiting).path(), 'utf8');
    for (const [what, amount] of rows) expect(csv).toMatch(new RegExp(`;${what};[^\\n]*;${amount.split(' ')[0]!.replaceAll('.', '')};`));
    await page.evaluate(() => { Object.defineProperty(HTMLIFrameElement.prototype, 'contentWindow', {get() { const w = (this as HTMLIFrameElement).contentDocument!.defaultView!; w.print = () => { document.body.dataset['printed'] = 'yes'; }; return w; }}); });
    await panel(page).locator('[data-act="file.print.quantities"]').click();
    await expect(page.locator('body')).toHaveAttribute('data-printed', 'yes');
    const paper = await page.evaluate(() => document.querySelector<HTMLIFrameElement>('iframe[data-print]')!.contentDocument!.body.textContent!);
    for (const [what, amount] of rows) { expect(paper).toContain(what); expect(paper).toContain(amount); }
});

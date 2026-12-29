// Windows with glazing bars: set down as a kind of their own, changed in the inspector, taken over by their likes.
import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

const windows = (page: Page) => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.openings).map(o => ({id: o.id, sashes: o.sashes, panes: o.panes})));

test('six panes in one sash, nine in three; the others take them over', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-top-bar [data-layout="2d"]').click();
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, on = {levelId: store.levelId, thickness: 0.365};
        store.update('house', d => {
            const p = [[0, 0], [10, 0], [10, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
            p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, ...on, a, b: p[(i + 1) % 4]!}; });
        });
    });
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    const at = (x: number, y: number) => page.evaluate(([px, py]) => {
        const v = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as unknown as HTMLElement & {viewport: {x: number; y: number; scale: number}};
        const r = v.getBoundingClientRect(), p = v.viewport;
        return {x: r.x + (px! - p.x) * p.scale, y: r.y + (py! - p.y) * p.scale};
    }, [x, y]);
    const put = async (kind: string, x: number) => {
        await page.keyboard.press('d');
        const button = page.locator(`sh-kind-strip [data-kind=${kind}]`);
        await button.click();
        const p = await at(x, 0);
        await page.mouse.move(p.x + 5, p.y);
        await page.mouse.move(p.x, p.y);
        await expect(button).toHaveAttribute('aria-checked', 'true');
        await page.mouse.click(p.x, p.y);
    };
    await put('window-bars-1', 2.5);
    const panel = page.locator('sh-inspector section[data-section=panes]');
    await expect(panel.locator('[data-panes="2x3"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await put('window-bars-3', 7);
    await expect(panel.locator('[data-field=panes-total]')).toHaveText('9');
    expect((await windows(page)).map(o => [o.sashes, o.panes])).toEqual([[1, [2, 3]], [3, [1, 3]]]);

    // a second one with three sashes, without bars
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.sourhouse.editor.store.update('x', d => {
        d.openings['plain'] = {id: 'plain', wallId: 'w2', kind: 'window', type: 'window', pos: 5, width: 1.76, height: 1.3, sill: 0.9, sashes: 3};
    }));
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.select([{kind: 'opening', id: Object.values(store.doc.openings).find(o => o.sashes === 3 && o.panes)!.id}]);
    });
    await panel.locator('[data-field=panes-all]').click();
    await expect(panel.locator('[data-field=panes-all]')).toHaveCount(0);
    expect((await windows(page)).map(o => [o.sashes, o.panes])).toEqual([[1, [2, 3]], [3, [1, 3]], [3, [1, 3]]]);
    await panel.locator('[data-panes="1x1"]').click();
    expect((await windows(page))[1]!.panes).toBeUndefined();
});

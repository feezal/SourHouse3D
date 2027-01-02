// Glass blocks: set down as a kind of window of their own, and made of a fixed window that is there.
import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';

const opening = (page: Page, id: string) => page.evaluate(x => window.sourhouse.editor.store.doc.openings[x], id);

test('glass blocks are placed; a fixed window becomes some and stays where and as large as it is', async ({page}) => {
    const errors: string[] = [];
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-top-bar [data-layout="split"]').click();
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, on = {levelId: store.levelId, thickness: 0.365};
        store.update('house', d => {
            const p = [[0, 0], [10, 0], [10, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
            p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, ...on, a, b: p[(i + 1) % 4]!}; });
            d.openings['fixed'] = {id: 'fixed', wallId: 'w0', kind: 'window', type: 'window-fixed', pos: 7, width: 0.7, height: 0.43, sill: 1.5, sashes: 1, boards: true, flipSide: true};
        });
    });
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    const p = await page.evaluate(() => {
        const v = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as unknown as HTMLElement & {viewport: {x: number; y: number; scale: number}};
        const r = v.getBoundingClientRect(), {x, y, scale} = v.viewport;
        return {x: r.x + (3 - x) * scale, y: r.y - y * scale};
    });
    await page.keyboard.press('d');
    const button = page.locator('sh-kind-strip [data-kind=window-blocks]');
    await button.click();
    await page.mouse.move(p.x + 5, p.y);
    await page.mouse.move(p.x, p.y);
    await expect(button).toHaveAttribute('aria-checked', 'true');
    await page.mouse.click(p.x, p.y);
    const panel = page.locator('sh-inspector'), blocks = panel.locator('section[data-section=blocks]');
    await expect(blocks.locator('[data-field=blocks-count]')).toHaveText('15 Steine');
    await expect(blocks.locator('[data-field=blocks-even]')).toBeVisible();
    await expect(panel.locator('[data-field=shutter-kind], [data-field=open], [data-field=sashes], section[data-section=panes]')).toHaveCount(0);
    expect(await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.openings).map(o => o.type).toSorted())).toEqual(['window-blocks', 'window-fixed']);

    await page.keyboard.press('Escape');
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'opening', id: 'fixed'}]));
    await panel.locator('select[data-field=type]').selectOption('window-blocks');
    expect(await opening(page, 'fixed')).toEqual({id: 'fixed', wallId: 'w0', kind: 'window', type: 'window-blocks', pos: 7, width: 0.7, height: 0.43, sill: 1.5, flipSide: true});
    await expect(blocks.locator('[data-hint=blocks-rest]').first()).toContainText('links und rechts je 5,5 cm Mörtel');
    await blocks.locator('[data-even="3x2"]').click();
    expect(await opening(page, 'fixed')).toMatchObject({pos: 7, width: 0.61, height: 0.41, sill: 1.5});
    await panel.locator('select[data-field=block-size]').selectOption('24x24');
    expect(await opening(page, 'fixed')).toMatchObject({width: 0.61, height: 0.41, blocks: {size: '24x24'}});
    await panel.locator('select[data-field=type]').selectOption('window-fixed');
    expect(await opening(page, 'fixed')).toMatchObject({type: 'window-fixed', pos: 7, width: 0.61, height: 0.41, sill: 1.5, sashes: 1});
    await page.waitForTimeout(800);
    expect(errors).toEqual([]);
});

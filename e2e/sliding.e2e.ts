// Sliding doors: found by a search, set down from the strip, changed in the panel, drawn in the plan, and walked through.
import {expect, test} from '@playwright/test';
import type {Page} from '@playwright/test';
import type {Opening} from '../src/model/types.ts';

const doors = (page: Page): Promise<Opening[]> => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.openings));

test('a pocket door from the search, its hint, a barn door from it, and through it on foot', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-top-bar [data-layout="2d"]').click();
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, {levelId} = store;
        store.update('house', d => {
            const p = [[0, 0], [8, 0], [8, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
            p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, levelId, thickness: 0.3, a, b: p[(i + 1) % 4]!}; });
            d.walls['in'] = {id: 'in', levelId, thickness: 0.115, a: {x: 0, y: 4}, b: {x: 8, y: 4}};
        });
    });
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);

    // by a word nobody has written on a button
    await page.keyboard.press('Control+k');
    await page.keyboard.type('Gleittür');
    await expect(page.getByText('In die Wand', {exact: true}).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('d');
    const strip = page.locator('sh-kind-strip');
    await strip.locator('[data-kind=door-pocket]').click();
    await expect(strip.locator('[aria-checked=true]')).toHaveAttribute('data-kind', 'door-pocket');
    const spot = await page.evaluate(() => {
        const v = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as unknown as HTMLElement & {viewport: {x: number; y: number; scale: number}};
        const r = v.getBoundingClientRect(), p = v.viewport;
        return {x: r.x + (2.5 - p.x) * p.scale, y: r.y + (4.03 - p.y) * p.scale};
    });
    await page.mouse.move(spot.x + 6, spot.y);
    await page.mouse.move(spot.x, spot.y);
    await page.mouse.click(spot.x, spot.y);
    const [o] = await doors(page);
    expect(o).toMatchObject({type: 'door-sliding', slide: {run: 'pocket'}, wallId: 'in'});
    // it runs to the longer piece of wall, towards b
    expect(o!.flipHinge).toBeFalsy();

    const panel = page.locator('sh-inspector'), hint = panel.locator('[data-hint^=slide-]');
    await expect(hint).toHaveCount(0);
    await expect(panel.locator('[data-field=flipSide]')).toHaveCount(0);
    await page.evaluate(id => window.sourhouse.editor.store.update('x', d => { d.openings[id]!.pos = 7.2; }), o!.id);
    await expect(hint).toHaveAttribute('data-hint', 'slide-corner');
    await expect(hint).toContainText('Die Tasche braucht neben der Tür');
    await panel.locator('[data-field=flipHinge]').click();
    await expect(hint).toHaveCount(0);

    await panel.locator('select[data-field=slide-run]').selectOption('barn');
    await panel.locator('select[data-field=slide-leaf]').selectOption('boards');
    expect((await doors(page))[0]).toMatchObject({slide: {run: 'barn', leaf: 'boards'}, width: 0.885, height: 2.01});
    await panel.locator('select[data-field=slide-run]').selectOption('covered');
    await panel.locator('select[data-field=slide-leaf]').selectOption('loft');
    await panel.locator('[data-field=sashes] [data-step="1"], [data-field=sashes] button').last().click();
    await expect(panel.locator('[data-field=slide-way]')).toBeVisible();
    await panel.locator('select[data-field=slide-way]').selectOption('behind');
    expect((await doors(page))[0]).toMatchObject({sashes: 2, slide: {run: 'covered', leaf: 'loft', telescope: true}});

    // closed it gives way to who comes
    await page.locator('sh-top-bar [data-layout="3d"]').click();
    await page.evaluate(() => window.sourhouse.editor.walk({p: {x: 7.2, y: 6.5}}));
    await page.waitForTimeout(1200);
    await page.evaluate(() => window.sourhouse.editor.eye?.steer({p: {x: 7.2, y: 6.2}, yaw: 0}));
    await page.keyboard.down('w');
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.eye?.p.y ?? 9), {timeout: 15000}).toBeLessThan(3);
    await page.keyboard.up('w');
    expect(errors).toEqual([]);
});

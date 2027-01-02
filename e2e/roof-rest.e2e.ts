// A roof that was set on the storey above its walls: the panel says so, and one click takes the walls up to it.
import {expect, test} from '@playwright/test';

test('a gable left open below a roof is named in the panel, and closed by the button', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.locator('sh-top-bar [data-layout="2d"]').click();
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, {levelId} = store;
        store.update('house', d => {
            const p = [[0, 0], [6, 0], [6, 4], [0, 4]].map(([x, y]) => ({x: x!, y: y!})), gable = {type: 'gable', pitch: 0} as const, slope = {type: 'slope', pitch: 40} as const;
            p.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, levelId, thickness: 0.3, a, b: p[(i + 1) % 4]!}; });
            d.levels.push({id: 'up', name: 'OG', elevation: 2.75, height: 2.5, slab: 0.25});
            d.roofs['r'] = {
                id: 'r', levelId: 'up', footprint: [{x: -0.15, y: -0.15}, {x: 6.15, y: -0.15}, {x: 6.15, y: 4.15}, {x: -0.15, y: 4.15}], edges: [slope, gable, slope, gable], eave: 0,
                thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'},
            };
        });
        store.select([{kind: 'roof', id: 'r'}]);
    });
    const hint = page.locator('[data-hint="roof-floats"]');
    await expect(hint).toContainText('bis zu 1,80 m offen');
    await page.getByRole('button', {name: 'Wände ans Dach anschließen'}).click();
    await expect(hint).toHaveCount(0);
    const roof = () => page.evaluate(() => { const {store} = window.sourhouse.editor, r = store.doc.roofs['r']!; return {eave: r.eave, ground: r.levelId === store.doc.levels[0]!.id}; });
    expect(await roof()).toEqual({eave: 2.75, ground: true});
    await page.keyboard.press('Control+z');
    await expect(hint).toBeVisible();
    expect(errors).toEqual([]);
});

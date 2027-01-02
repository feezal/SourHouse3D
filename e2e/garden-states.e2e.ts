// Today's garden and the plan: recorded, planned anew, compared, cut open, corrected, and counted in the table.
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
            d.zones['l'] = {id: 'l', levelId, kind: 'lawn', polygon: rect(8, 0, 6, 6), height: 0, finish: {material: 'grass'}};
            for (const [id, x, y, z] of [['a', -2, -2, 0], ['b', 16, -2, 0], ['c', 16, 8, -1], ['e', -2, 8, -1]] as const) d.spots[id] = {id, at: {x, y}, z, from: 'measured'};
        });
    });
}
const bar = (page: Page) => page.locator('sh-garden-states'), zones = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.zones).toSorted().join());

test('from recording to the table', async ({page}) => {
    await start(page);
    await expect(bar(page).locator('.bar')).toHaveCount(0);
    await page.evaluate(() => window.sourhouse.editor.run('view.quantities'));
    const panel = page.locator('sh-quantities-panel');
    await panel.locator('[data-act="asis.record"]').click();
    await expect(bar(page).locator('[data-view="plan"]')).toHaveAttribute('aria-checked', 'true');
    await page.evaluate(() => window.sourhouse.editor.store.update('plan', d => {
        delete d.zones['l'];
        d.zones['n'] = {id: 'n', levelId: window.sourhouse.editor.store.levelId, kind: 'paving', polygon: [{x: 8, y: 1}, {x: 13, y: 1}, {x: 13, y: 5}, {x: 8, y: 5}], height: 0.02, finish: {material: 'paving-slabs'}};
    }));
    const earth = panel.locator('[data-section="earth"]');
    await expect(earth).toContainText('m³ lose');
    await expect(earth).toContainText('Füllboden anliefern');
    await expect(panel.locator('[data-section="demolition"]')).toBeVisible();
    await expect(panel.locator('[data-section="paving"] em.new')).toHaveText('Neu');

    await bar(page).locator('[data-view="compare"]').click();
    await expect(page.locator('.l-change *').first()).toBeAttached();
    await expect(bar(page)).toContainText('entfällt');
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.cutLine = {a: {x: 10, y: -1}, b: {x: 10, y: 7}}; editor.emit('earth'); });
    const cut = page.locator('sh-ground-section [data-section="ground"]');
    await expect(cut).toContainText('8 m');
    await expect(cut.locator('path.today')).toHaveCount(1);
    await cut.locator('button').click();
    await expect(cut).toHaveCount(0);

    const waiting = page.waitForEvent('download');
    await panel.locator('[data-act="file.export.quantities"]').click();
    const csv = readFileSync(await (await waiting).path(), 'utf8');
    expect(csv).toContain('Erdarbeiten');
    expect(csv).toContain('m³ lose');
    for (const r of await earth.locator('[data-row]').evaluateAll(all => all.map(x => x.querySelector('b')!.textContent!.trim().split(' ')[0]!))) expect(csv).toContain(r);
});

test('today\'s garden is only looked at until it is corrected, and the plan goes along', async ({page}) => {
    await start(page);
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.run('asis.record'); editor.store.update('plan', d => { delete d.zones['l']; }); });
    await bar(page).locator('[data-view="today"]').click();
    expect(await zones(page)).toBe('l,t');
    expect(await page.evaluate(() => window.sourhouse.editor.lock)).toBe('all');
    await bar(page).locator('[data-act="asis.correct"]').click();
    expect(await page.evaluate(() => window.sourhouse.editor.lock)).toBe('off');
    await expect(bar(page)).toContainText('Du korrigierst den Bestand');
    await page.evaluate(() => window.sourhouse.editor.store.update('x', d => { d.zones['t']!.polygon[1]!.x = 4.5; d.zones['t']!.polygon[2]!.x = 4.5; }));
    await bar(page).locator('[data-view="plan"]').click();
    expect(await zones(page)).toBe('t');
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.zones['t']!.polygon[1]!.x)).toBe(4.5);
    await page.evaluate(() => window.sourhouse.editor.run('asis.drop'));
    await expect(bar(page).locator('.bar')).toHaveCount(0);
    expect(await zones(page)).toBe('t');
});

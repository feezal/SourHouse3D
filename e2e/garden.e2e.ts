import {expect, test, type Page} from '@playwright/test';

// Plants of the garden by species: found by their names, placed, given another form, taken back.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
async function open(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    return errors;
}

test('a juneberry is found, placed, grows with several trunks or one, and goes again', async ({page}) => {
    const errors = await open(page);
    await ed(page, "editor.set({layout: '2d'}); editor.run('view.catalog')");
    const panel = page.locator('sh-catalog-panel');
    await expect(panel).toBeVisible();
    await panel.locator('input[type=search]').fill('felsenb');
    const tile = panel.locator('[data-kind=amelanchier]');
    await expect(tile).toContainText('Felsenbirne');
    await tile.click();
    const plan = (await page.locator('sh-plan').boundingBox())!;
    await page.mouse.move(plan.x + plan.width / 2, plan.y + plan.height / 2, {steps: 4});
    await page.mouse.click(plan.x + plan.width / 2, plan.y + plan.height / 2);
    await expect.poll(() => ed(page, "return Object.values(editor.store.doc.items).map(i => [i.type, i.params.species, i.h])")).toEqual([['garden-tree', 'amelanchier', 1.5]]);
    await ed(page, "editor.setTool('select'); const i = Object.values(editor.store.doc.items)[0]; editor.store.select([{kind: 'item', id: i.id}])");
    await ed(page, "editor.run('view.catalog')");
    const insp = page.locator('sh-inspector');
    await expect(insp).toContainText('Felsenbirne');
    await expect(insp.locator('[data-field=botanical]')).toHaveText('Amelanchier lamarckii');
    await insp.getByRole('button', {name: 'Ausgewachsen', exact: true}).click();
    const now = () => ed(page, 'const i = Object.values(editor.store.doc.items)[0]; return [i.h, i.w, i.params.shape, i.params.species]');
    await expect.poll(now).toEqual([6, 4.5, 'usual', 'amelanchier']);
    await insp.getByLabel('Wuchsform').selectOption('high');
    await expect.poll(now).toEqual([6, 4.5, 'high', 'amelanchier']);
    await insp.getByLabel('Art', {exact: true}).selectOption('birch');
    await expect.poll(now).toEqual([18, 8, 'high', 'birch']);
    for (let i = 0; i < 4; i++) await ed(page, 'editor.store.undo()');
    await expect.poll(() => ed(page, 'return Object.keys(editor.store.doc.items).length')).toBe(0);
    expect(errors).toEqual([]);
});

test('the plan names the plants when asked to', async ({page}) => {
    const errors = await open(page);
    await ed(page, `editor.store.update('garden', d => { d.items.b = {id: 'b', levelId: editor.store.levelId, type: 'garden-shrub', params: {species: 'lilac'}, x: 0, y: 0, elevation: 0, rotation: 0, w: 3, d: 3, h: 4}; });
        editor.set({layout: '2d'}); editor.setTool('select')`);
    await expect(page.locator('sh-plan').getByText('Flieder')).toHaveCount(0);
    await ed(page, "editor.run('view.plantNames')");
    await expect(page.locator('sh-plan').getByText('Flieder')).toBeVisible();
    expect(errors).toEqual([]);
});

test('the garden is shown ten years older, the house keeps its measures', async ({page}) => {
    const errors = await open(page);
    await ed(page, `editor.store.update('garden', d => { d.items.b = {id: 'b', levelId: editor.store.levelId, type: 'garden-tree', params: {species: 'birch'}, x: 0, y: 0, elevation: 0, rotation: 0, w: 1.2, d: 1.2, h: 3}; });
        editor.set({layout: '3d'}); editor.setTool('select')`);
    await expect(page.locator('#plant-age')).toHaveCount(0);
    await page.getByRole('button', {name: 'Ansicht'}).first().click();
    await page.locator('sh-view-options').getByRole('radio', {name: 'In 10 Jahren'}).click();
    const age = page.locator('#plant-age');
    await expect(age).toContainText('Garten in 10 Jahren');
    expect(await ed(page, 'const b = editor.store.doc.items.b; return [b.w, b.d, b.h, editor.keep.plantAge ?? null]')).toEqual([1.2, 1.2, 3, null]);
    await page.keyboard.press('Escape');
    await age.click();
    await expect(age).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a hedge gets a species and a cut, a bed a mix; the bed comes apart and is put together again', async ({page}) => {
    const errors = await open(page);
    await ed(page, `editor.store.update('garden', d => { const levelId = editor.store.levelId;
        d.barriers.h = {id: 'h', levelId, kind: 'hedge', style: 'hedge', finish: {material: 'hedge'}, points: [{x: 0, y: 0}, {x: 8, y: 0}], height: 1.8, elevation: 0};
        d.zones.b = {id: 'b', levelId, kind: 'soil', height: 0, finish: {material: 'soil'}, polygon: [{x: 0, y: 2}, {x: 5, y: 2}, {x: 5, y: 4}, {x: 0, y: 4}]}; });
        editor.set({layout: 'split', showPlantNames: true}); editor.setTool('select'); editor.store.select([{kind: 'barrier', id: 'h'}])`);
    const insp = page.locator('sh-inspector'), plan = page.locator('sh-plan');
    await insp.getByLabel('Heckenpflanze').selectOption({label: 'Rotbuche'});
    await insp.getByLabel('Schnitt').selectOption({label: 'Trapez'});
    await expect.poll(() => ed(page, "const h = editor.store.doc.barriers.h; return [h.species, h.cut, h.finish ?? null]")).toEqual(['beech', 'trapeze', null]);
    await expect(plan.getByText(/^Rotbuche, \d+$/)).toBeVisible();
    await ed(page, "editor.store.select([{kind: 'zone', id: 'b'}])");
    await insp.getByLabel('Bepflanzung').selectOption({label: 'Sonnig und trocken'});
    await expect(plan.locator('.bed-plant').first()).toBeAttached();
    const total = Number(await insp.locator('[data-field=planting-total]').textContent());
    expect(total).toBeGreaterThan(20);
    await insp.getByRole('button', {name: 'In einzelne Pflanzen auflösen'}).click();
    const now = () => ed(page, "return [Object.keys(editor.store.doc.items).length, !!editor.store.doc.zones.b.planting]");
    await expect.poll(now).toEqual([total, false]);
    await ed(page, 'editor.store.undo()');
    await expect.poll(now).toEqual([0, true]);
    expect(errors).toEqual([]);
});

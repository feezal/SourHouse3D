import {expect, test, type Page} from '@playwright/test';

// A garden party: a tent and a pavilion say in the panel how high one walks in under them, get their walls side by side, and the tables of a beer tent give up benches and fold away. All of it is built in 3D by day and by night.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a pavilion gets walls and ropes, a tent its sizes, and a beer table set loses a bench and folds up', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('party', d => {
            const put = (id: string, type: string, x: number, y: number, w: number, dd: number, h: number, more: object = {}) => (d.items[id] = {id, levelId, type, x, y, elevation: 0, rotation: 0, w, d: dd, h, ...more});
            put('f', 'pavilion-folding', 2, 2, 3, 3, 3.2);
            put('t', 'party-tent', 8, 5, 4, 8, 2.85);
            put('g', 'pavilion-garden', 2, 8, 3, 3, 2.8);
            put('w', 'pavilion-wood', 14, 3, 3.5, 3.0311, 3.35);
            put('s', 'beer-set', 8, 4, 2.2, 1.26, 0.77, {rotation: 90});
            put('b', 'beer-bench', 2, 8, 2.2, 0.25, 0.48);
            put('p', 'party-table', 2, 2, 0.8, 0.8, 1.1);
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 'f'}]);
    });
    const panel = page.locator('sh-inspector'), size = (id: string) => ed<number[]>(page, `const i = editor.store.doc.items.${id}; return [i.w, i.d, i.h]`);
    const dashes = () => page.locator('sh-plan').evaluate(p => p.shadowRoot!.querySelectorAll('g.item path.dash').length);
    // on the plan a roof is dashed, as what is overhead is drawn: outline and hips of the two pavilions, outline and ridge of the tent, outline and hips of the wooden one
    await expect.poll(dashes).toBe(5 + 6 + 2 + 7);
    await expect(panel).toContainText('Faltpavillon');
    await expect(panel).toContainText('Durchgangshöhe');
    await expect(panel).toContainText('1,98 m');
    await expect(panel).toContainText('9,0 m²');
    await panel.getByRole('button', {name: '3 × 6 m'}).click();
    expect(await size('f')).toEqual([6, 3, 3.2]);
    await expect(panel).toContainText('18,0 m²');
    // a wall at the back and ropes: the measure stays that of the roof
    await panel.locator('select[data-field=back]').selectOption('closed');
    await panel.locator('select[data-field=left]').selectOption('window');
    await panel.locator('select[data-field=anchor]').selectOption('ropes');
    expect(await ed(page, 'return editor.store.doc.items.f.params')).toMatchObject({back: 'closed', left: 'window', anchor: 'ropes'});
    expect(await size('f')).toEqual([6, 3, 3.2]);

    await ed(page, "editor.store.select([{kind: 'item', id: 't'}])");
    await expect(panel).toContainText('Partyzelt');
    await expect(panel).toContainText('Seitenhöhe');
    await expect(panel).toContainText('32,0 m²');
    await panel.getByRole('button', {name: '5 × 10 m'}).click();
    expect(await size('t')).toEqual([5, 10, 3.05]);

    await ed(page, "editor.store.select([{kind: 'item', id: 'g'}])");
    await expect(panel).toContainText('Gartenpavillon');
    await panel.locator('select[data-field=curtains]').selectOption('net');
    await panel.locator('select[data-field=posts]').selectOption('wood');
    expect(await ed(page, 'return editor.store.doc.items.g.params')).toMatchObject({curtains: 'net', posts: 'wood'});

    await ed(page, "editor.store.select([{kind: 'item', id: 'w'}])");
    await expect(panel).toContainText('Holzpavillon');
    await panel.locator('select[data-field=sides]').selectOption('eight');
    expect(await size('w')).toEqual([3.5, 3.5, 3.35]);

    await ed(page, "editor.store.select([{kind: 'item', id: 's'}])");
    await expect(panel).toContainText('Bierzeltgarnitur');
    await expect(panel).toContainText('2,20 × 0,50 m');
    await expect(panel).toContainText('Sitzplätze');
    await panel.getByRole('button', {name: 'Tisch 70 cm, zwei Bänke'}).click();
    expect(await size('s')).toEqual([2.2, 1.46, 0.77]);
    await panel.locator('select[data-field=benches]').selectOption('one');
    expect(await size('s')).toEqual([2.2, 1.08, 0.77]);
    await expect(panel).toContainText('2,20 × 0,70 m');
    await panel.locator('button[data-field=folded]').click();
    expect(await size('s')).toEqual([2.2, 0.7, 0.15]);
    await panel.locator('button[data-field=folded]').click();
    expect(await size('s')).toEqual([2.2, 1.08, 0.77]);

    await ed(page, "editor.store.select([{kind: 'item', id: 'b'}])");
    await expect(panel).toContainText('Bierbank');
    await panel.locator('button[data-field=back]').click();
    expect(await size('b')).toEqual([2.2, 0.35, 0.78]);

    await ed(page, "editor.store.select([{kind: 'item', id: 'p'}])");
    await expect(panel).toContainText('Party-Stehtisch');
    await panel.locator('button[data-field=cover]').click();
    expect(await ed(page, 'return editor.store.doc.items.p.params.cover')).toBe(true);

    // all are built, and lit in the evening the 3D view has its shaders for them
    for (const id of 'ftgwsbp') expect(await ed<number>(page, `return editor.model.parts.filter(p => p.ref.id === '${id}').length`), id).toBeGreaterThan(0);
    await ed(page, 'editor.set({time: 22})');
    await page.waitForTimeout(1200);
    expect(errors).toEqual([]);
});

test('the catalogue has the pavilions with the garden buildings and the beer tables with the garden furniture', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    const panel = page.locator('sh-catalog-panel'), inGroup = (g: string) => panel.locator(`section[data-group=${g}] [data-item]`).evaluateAll(all => all.map(x => x.getAttribute('data-item')));
    await panel.locator('nav [data-group=garden-buildings]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Garten');
    expect(await inGroup('garden-buildings')).toEqual(expect.arrayContaining(['pergola', 'pavilion-garden', 'pavilion-wood', 'pavilion-folding', 'party-tent']));
    await expect(panel.locator('section[data-group=garden-buildings] [data-item=pavilion-folding]')).toContainText('Faltpavillon');
    expect(await inGroup('garden-furniture')).toEqual(expect.arrayContaining(['beer-set', 'beer-bench', 'party-table']));
    await expect(panel.locator('section[data-group=garden-furniture] [data-item=beer-set]')).toContainText('Bierzeltgarnitur');
});

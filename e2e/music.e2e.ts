import {expect, test, type Page} from '@playwright/test';

// A music room: the instruments come in the sizes they are made in and are not stretched; how one is kept changes the room it takes; all of it is built in 3D by day and by night.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a cello leans on the wall with its bow, a drum kit becomes a compact one, and nothing of it can be stretched', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId, cat = await import('/src/catalog/index.ts' as string);
        editor.store.update('music', d => {
            [[0, 0, 7, 0], [7, 0, 7, 5], [7, 5, 0, 5], [0, 5, 0, 0]].forEach(([ax, ay, bx, by], i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a: {x: ax!, y: ay!}, b: {x: bx!, y: by!}, thickness: 0.2}));
            const put = (id: string, type: string, x: number, y: number, more: object = {}) => { const t = cat.itemType(type); d.items[id] = {id, levelId, type, x, y, elevation: t.elevation ?? 0, rotation: 0, ...t.size, ...more}; };
            put('k', 'drum-kit', 2, 2);
            put('c', 'cello', 4, 1);
            put('b', 'double-bass', 5, 1);
            put('t', 'trumpet', 4, 3);
            put('p', 'trombone', 5, 3);
            put('d', 'didgeridoo', 6, 3);
            put('n', 'music-stand', 4.5, 2);
            put('x', 'trumpet-wall', 2, 0.18);
            put('y', 'trombone-wall', 4, 0.22);
            put('z', 'didgeridoo-wall', 5.6, 0.18);
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 'c'}]);
    });
    const panel = page.locator('sh-inspector'), size = (id: string) => ed<number[]>(page, `const i = editor.store.doc.items.${id}; return [i.w, i.d, i.h]`);
    await expect(panel).toContainText('Cello');
    await expect(panel).toContainText('Mensur');
    await expect(panel).toContainText('70 cm');
    const stood = await size('c');
    await panel.getByLabel('Abgestellt').selectOption({label: 'An die Wand gelehnt'});
    const leant = await size('c');
    expect(leant[1]!).toBeGreaterThan(0.3);
    expect(leant[2]!).toBeLessThan(stood[2]!);
    // with its bow beside it, it is wider
    await panel.locator('button[data-field=bow]').click();
    expect((await size('c'))[0]!).toBeGreaterThan(leant[0]! + 0.04);
    await panel.getByLabel('Abgestellt').selectOption({label: 'Auf die Seite gelegt'});
    expect((await size('c'))[0]!).toBeGreaterThan(1.2);
    expect((await size('c'))[2]!).toBeLessThan(0.5);
    // a smaller cello is smaller in every measure
    await panel.locator('select[aria-label="Größe"]').selectOption({label: '1/2'});
    await expect(panel).toContainText('60 cm');
    expect((await size('c'))[0]!).toBeLessThan(1.15);

    await ed(page, "editor.store.select([{kind: 'item', id: 'k'}])");
    await expect(panel).toContainText('Schlagzeug');
    await expect(panel).toContainText('22″ × 16″');
    const full = await size('k');
    await panel.locator('select[aria-label="Set"]').selectOption('compact');
    expect(await ed(page, 'return editor.store.doc.items.k.params.kit')).toBe('compact');
    expect((await size('k'))[0]!).toBeLessThan(full[0]! - 0.15);
    await expect(panel).toContainText('18″ × 14″');

    await ed(page, "editor.store.select([{kind: 'item', id: 'p'}])");
    await expect(panel).toContainText('Posaune');
    await panel.getByLabel('Abgestellt').selectOption({label: 'Hingelegt'});
    expect((await size('p'))[0]!).toBeGreaterThan(1.15);
    expect((await size('p'))[2]!).toBeLessThan(0.25);

    await ed(page, "editor.store.select([{kind: 'item', id: 'd'}])");
    await expect(panel).toContainText('Didgeridoo');
    await panel.locator('button[data-field=bands]').click();
    expect(await ed(page, 'return editor.store.doc.items.d.params.bands')).toBe(false);

    // all are built, and lit in the evening the 3D view has its shaders for them
    for (const id of 'kcbtpdnxyz') expect(await ed<number>(page, `return editor.model.parts.filter(p => p.ref.id === '${id}').length`), id).toBeGreaterThan(0);
    await ed(page, 'editor.set({time: 22})');
    await page.waitForTimeout(1200);
    expect(errors).toEqual([]);
});

test('the catalogue has a group Musikinstrumente with everything in it, the piano too', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    const panel = page.locator('sh-catalog-panel');
    await panel.locator('nav [data-group=music]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Möbel');
    await expect(panel.locator('section[data-group=music] h3')).toContainText('Musikinstrumente');
    const ids = await panel.locator('section[data-group=music] [data-item]').evaluateAll(all => all.map(x => x.getAttribute('data-item')));
    expect(ids).toEqual(['drum-kit', 'double-bass', 'cello', 'trumpet', 'trombone', 'didgeridoo', 'music-stand', 'trumpet-wall', 'trombone-wall', 'didgeridoo-wall', 'piano']);
    await expect(panel.locator('section[data-group=music] [data-item=drum-kit]')).toContainText('Schlagzeug');
});

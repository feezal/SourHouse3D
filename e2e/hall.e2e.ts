import {expect, test, type Page} from '@playwright/test';

// Coat racks and clothes rails in a hall: what hangs on them is a choice in the panel, the plan shows it, and a rack drawn before there was a choice keeps its switch.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a clothes rail on the wall is empty, holds a few things or is full; an older coat rack keeps its switch', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('hall', d => {
            [[0, 0, 6, 0], [6, 0, 6, 3], [6, 3, 0, 3], [0, 3, 0, 0]].forEach(([ax, ay, bx, by], i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a: {x: ax!, y: ay!}, b: {x: bx!, y: by!}, thickness: 0.2}));
            d.items['r'] = {id: 'r', levelId, type: 'clothes-rail-wall', x: 1.5, y: 0.1 + 0.275, elevation: 1.7, rotation: 0, w: 1, d: 0.55, h: 0.2};
            // as a house has it that was drawn before: the switch and nothing else
            d.items['c'] = {id: 'c', levelId, type: 'coat-rack', x: 3.5, y: 0.1 + 0.135, elevation: 1.6, rotation: 0, w: 0.9, d: 0.27, h: 0.3, params: {coats: true}};
            d.items['p'] = {id: 'p', levelId, type: 'coat-panel', x: 5, y: 0.1 + 0.14, elevation: 0.3, rotation: 0, w: 0.8, d: 0.28, h: 1.5};
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 'r'}]);
    });
    const panel = page.locator('sh-inspector');
    await expect(panel).toContainText('Kleiderstange für die Wand');
    await expect(panel).toContainText('Stange vor der Wand');
    await expect(panel).toContainText('27,5 cm');
    await expect(panel).toContainText('bis 1,25 m unter der Stange');
    const cloth = (id: string) => ed<number>(page, `return editor.model.parts.filter(p => p.ref.id === '${id}' && /:deco\\d/.test(p.key)).length`);
    // every stroke across the rail is a hanger
    const strokes = () => page.locator('sh-plan').evaluate(p => p.shadowRoot!.querySelectorAll('g.item path.line').length);
    await expect.poll(strokes).toBeGreaterThan(8);
    const few = await strokes();
    expect(await cloth('r')).toBeGreaterThan(0);
    await panel.locator('select[data-field=fill]').selectOption('full');
    expect(await ed(page, 'return editor.store.doc.items.r.params.fill')).toBe('full');
    await expect.poll(strokes).toBeGreaterThan(few + 3);
    await panel.locator('select[data-field=fill]').selectOption('none');
    await expect.poll(() => cloth('r')).toBe(0);
    await expect.poll(strokes).toBeLessThan(few);
    await panel.locator('select[data-field=wear]').selectOption('outer');
    await panel.locator('select[data-field=fill]').selectOption('few');
    await expect.poll(() => cloth('r')).toBeGreaterThan(0);

    // the older rack: with coats as it was, how full and what are new beside the switch, and gone with it
    await ed(page, "editor.store.select([{kind: 'item', id: 'c'}])");
    await expect(panel).toContainText('Wandgarderobe');
    await expect(panel).toContainText('Mit Jacken');
    await expect(panel.locator('select[data-field=fill]')).toHaveValue('full');
    expect(await cloth('c')).toBeGreaterThan(0);
    await panel.locator('button[data-field=coats]').click();
    expect(await ed(page, 'return editor.store.doc.items.c.params.coats')).toBe(false);
    await expect(panel.locator('select[data-field=fill]')).toHaveCount(0);
    await expect.poll(() => cloth('c')).toBe(0);

    // all of it is built, and lit in the evening
    expect(await ed<number>(page, "return editor.model.parts.filter(p => p.ref.id === 'p').length")).toBeGreaterThan(4);
    await ed(page, "editor.set({layout: '3d', time: 22})");
    await page.waitForTimeout(1200);
    expect(errors).toEqual([]);
});

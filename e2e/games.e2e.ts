import {expect, test, type Page} from '@playwright/test';

// A billiard table and table football in a room: their sizes are one click away, the panel says what a player needs, and both are built in 3D by day and by night.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a billiard table takes the sizes one can buy and shows the room to play; table football stands beside it', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('games', d => {
            [[0, 0, 8, 0], [8, 0, 8, 6], [8, 6, 0, 6], [0, 6, 0, 0]].forEach(([ax, ay, bx, by], i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a: {x: ax!, y: ay!}, b: {x: bx!, y: by!}, thickness: 0.2}));
            d.items['b'] = {id: 'b', levelId, type: 'billiard-table', x: 3, y: 3, elevation: 0, rotation: 0, w: 2.54, d: 1.42, h: 0.8};
            d.items['k'] = {id: 'k', levelId, type: 'table-football', x: 6.7, y: 1.6, elevation: 0, rotation: 90, w: 1.4, d: 1.3, h: 0.93};
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 'b'}]);
    });
    const panel = page.locator('sh-inspector');
    await expect(panel).toContainText('Billardtisch');
    await expect(panel).toContainText('Spielfläche');
    await expect(panel).toContainText('2,24 × 1,12 m');
    await expect(panel).toContainText('5,14 × 4,02 m');
    await panel.getByRole('button', {name: 'Pool 9 ft'}).click();
    expect(await ed(page, 'const i = editor.store.doc.items.b; return [i.w, i.d, i.h]')).toEqual([2.84, 1.57, 0.8]);
    await expect(panel).toContainText('2,54 × 1,27 m');
    await panel.getByRole('button', {name: 'Karambol 2,10 m'}).click();
    expect(await ed(page, 'const i = editor.store.doc.items.b; return [i.w, i.d, i.params.kind]')).toEqual([2.4, 1.35, 'carom']);
    await expect(panel).toContainText('2,10 × 1,05 m');
    // the room to play is a line on the plan, and only there when asked for
    const dashes = () => page.locator('sh-plan').evaluate(p => p.shadowRoot!.querySelectorAll('g.item path.dash').length);
    const before = await dashes();
    await panel.locator('button[data-field=room]').click();
    expect(await ed(page, 'return editor.store.doc.items.b.params.room')).toBe(true);
    await expect.poll(dashes).toBe(before + 1);

    await ed(page, "editor.store.select([{kind: 'item', id: 'k'}])");
    await expect(panel).toContainText('Tischkicker');
    await expect(panel).toContainText('Korpus ohne Stangen');
    await expect(panel).toContainText('1,40 × 0,75 m');
    // both are built, and lit in the evening the 3D view has its shaders for them
    expect(await ed<number>(page, "return editor.model.parts.filter(p => p.ref.id === 'b').length")).toBeGreaterThan(5);
    expect(await ed<number>(page, "return editor.model.parts.filter(p => p.ref.id === 'k').length")).toBeGreaterThan(5);
    await ed(page, 'editor.set({time: 22})');
    await page.waitForTimeout(1200);
    expect(errors).toEqual([]);
});

import {expect, test, type Page} from '@playwright/test';

// Deactivating furniture and garden things: seen and taken on the plan, gone from 3D, found again.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    // the light and the shadows settle first
    await page.waitForTimeout(1500);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => {
        if (sessionStorage.getItem('sh.e2e')) return;
        localStorage.clear();
        localStorage.setItem('sh.lang', 'de');
        sessionStorage.setItem('sh.e2e', '1');
    });
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    if (await ed<number>(page, 'return Object.keys(editor.store.doc.walls).length') === 0) await page.locator('sh-welcome #demo').click();
    await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBeGreaterThan(3);
    await ed(page, "editor.setTool('select'); editor.store.select([])");
    return errors;
}
/** the largest things on the floor of the current storey */
const things = (page: Page, n: number): Promise<string[]> => ed(page, `return Object.values(editor.store.doc.items).filter(i => i.levelId === editor.store.levelId && i.elevation < 0.1 && i.h > 0.3 && i.w * i.d < 4
    && Object.values(editor.store.doc.rooms).some(r => r.levelId === i.levelId && r.auto && i.x > Math.min(...r.polygon.map(p => p.x)) && i.x < Math.max(...r.polygon.map(p => p.x)) && i.y > Math.min(...r.polygon.map(p => p.y)) && i.y < Math.max(...r.polygon.map(p => p.y))))
    .sort((a, b) => b.w * b.d - a.w * a.d).slice(0, ${n}).map(i => i.id)`);
const select = (page: Page, ids: string[]) => ed(page, `editor.store.select(${JSON.stringify(ids.map(id => ({kind: 'item', id})))})`);
const built = (page: Page, id: string) => ed<boolean>(page, `return editor.model.parts.some(p => p.ref.id === ${JSON.stringify(id)})`);
const hidden = (page: Page) => ed<number>(page, 'return Object.values(editor.store.doc.items).filter(i => i.hidden).length');

test('one piece is deactivated in the panel, stays on the plan, is gone in 3D, and comes back', async ({page}) => {
    const errors = await start(page), panel = page.locator('sh-inspector');
    // one with nothing over its middle, where the pointer will take it
    const id = await ed<string>(page, `const all = Object.values(editor.store.doc.items).filter(i => i.levelId === editor.store.levelId);
        return ${JSON.stringify(await things(page, 12))}.find(id => { const i = editor.store.doc.items[id]; return all.every(o => o.id === id || Math.hypot(o.x - i.x, o.y - i.y) > Math.hypot(o.w, o.d) / 2 + 0.05); })`);
    await select(page, [id]);
    const own3d = page.locator('sh-view3d svg.overlay');
    await expect.poll(() => own3d.evaluate(e => e.querySelectorAll('*').length)).toBeGreaterThan(0);
    expect(await built(page, id)).toBe(true);
    await panel.getByRole('button', {name: 'Deaktivieren', exact: true}).click();
    await expect(panel.locator('[data-section=off]')).toContainText('Deaktiviert');
    await expect(page.locator('sh-plan g.off')).toHaveCount(1);
    expect(await built(page, id)).toBe(false);
    // no handle and no number of it is left standing in the empty place
    await expect.poll(() => own3d.evaluate(e => e.querySelectorAll('*').length)).toBe(0);
    await shot(page, 'off-one-light');

    // taken on the plan like everything else
    await ed(page, 'editor.store.select([])');
    const at = await page.evaluate(id => { const i = (window as never as {sourhouse: {editor: {store: {doc: {items: Record<string, {x: number; y: number}>}}}}}).sourhouse.editor.store.doc.items[id]!; return document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan')!.clientOf(i); }, id);
    await page.mouse.click(at.x, at.y);
    await expect.poll(() => ed(page, 'return editor.store.selection[0]?.id')).toBe(id);
    await panel.locator('[data-act=activate]').click();
    await expect(page.locator('sh-plan g.off')).toHaveCount(0);
    expect(await built(page, id)).toBe(true);
    expect(errors).toEqual([]);
});

test('several with the keyboard, the list of what is deactivated, and all back at once', async ({page}) => {
    await start(page);
    const ids = await things(page, 4), panel = page.locator('sh-inspector');
    await select(page, ids);
    await page.keyboard.press('Control+h');
    expect(await hidden(page)).toBe(4);
    await expect(panel.locator('[data-section=off]')).toContainText('bleibt im Plan');
    await expect(page.locator('sh-toasts')).toContainText('4 Dinge deaktiviert');
    await page.keyboard.press('Control+h');
    expect(await hidden(page)).toBe(0);
    await page.keyboard.press('Control+z');
    expect(await hidden(page)).toBe(4);

    await ed(page, 'editor.store.select([])');
    const list = panel.locator('[data-section=off-list]');
    await expect(list.locator('[data-off]')).toHaveCount(4);
    await list.scrollIntoViewIfNeeded();
    await shot(page, 'off-list-light');
    await ed(page, "editor.set({theme: 'dark'})");
    await shot(page, 'off-list-dark');
    await list.locator(`[data-on="${ids[0]}"]`).click();
    expect(await hidden(page)).toBe(3);
    await list.locator(`[data-off="${ids[1]}"]`).click();
    expect(await ed(page, 'return editor.store.selection[0]?.id')).toBe(ids[1]);
    await shot(page, 'off-selected-dark');

    // it is saved with the house
    await expect(page.locator('#save-state.saved')).toBeVisible();
    await page.waitForTimeout(700);
    await page.reload();
    await expect.poll(() => hidden(page).catch(() => -1)).toBe(3);
    await page.keyboard.press('Control+Shift+h');
    expect(await hidden(page)).toBe(0);
    await expect(list).toHaveCount(0);
});

test('from the command palette and the view menu, without the panel', async ({page}) => {
    await start(page);
    await select(page, await things(page, 2));
    const palette = page.locator('sh-palette');
    await page.keyboard.press('Control+k');
    await palette.locator('input').fill('deaktivieren');
    await page.keyboard.press('Enter');
    expect(await hidden(page)).toBe(2);
    await ed(page, "editor.set({layout: '3d'}); editor.store.select([])");
    await page.locator('#view').click();
    await page.locator('sh-view-options [data-key=all-on]').click();
    expect(await hidden(page)).toBe(0);
    await expect(page.locator('sh-view-options [data-key=all-on]')).toHaveCount(0);
});

test('garden things too: the lawn, the hedge, a tree', async ({page}) => {
    await start(page);
    const refs = await ed<{kind: string; id: string}[]>(page, `const d = editor.store.doc; editor.set({levels: 'all'}); const refs = [...Object.values(d.zones).slice(0, 2).map(z => ({kind: 'zone', id: z.id})), ...Object.values(d.barriers).filter(b => b.levelId === Object.values(d.zones)[0].levelId).slice(0, 1).map(b => ({kind: 'barrier', id: b.id}))];
        editor.store.setLevel(d.zones[refs[0].id].levelId); editor.store.select(refs); return refs;`);
    expect(refs.length).toBeGreaterThan(1);
    await ed(page, "editor.run('edit.hide'); editor.lookAt({to: 'fit'})");
    await expect(page.locator('sh-plan g.off')).toHaveCount(refs.length);
    expect(await ed(page, `return editor.model.parts.some(p => ${JSON.stringify(refs.map(r => r.id))}.includes(p.ref.id))`)).toBe(false);
    await shot(page, 'off-garden');
});

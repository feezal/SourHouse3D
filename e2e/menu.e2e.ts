import {expect, test, type Page} from '@playwright/test';

// The menus on right click, as a hand and as a keyboard use them, in the plan, in 3D and on the lists.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const menu = (page: Page) => page.locator('sh-context-menu [role=menu]');
const entry = (page: Page, id: string) => page.locator(`sh-context-menu [data-entry="${id}"]`);
const chosen = (page: Page) => ed<string[]>(page, 'return editor.store.selection.map(r => r.id)');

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
    await page.evaluate(async () => {
        const {editor} = window.sourhouse;
        const {demoHome} = await import('/src/model/demo.ts' as string) as {demoHome(): typeof editor.store.doc};
        editor.store.load(structuredClone(demoHome()));
        editor.setTool('select');
    });
    await page.waitForTimeout(900);
    return errors;
}
/** where a thing is in a view */
async function place(page: Page, view: 'sh-plan' | 'sh-view3d', ref: {kind: string; id: string}): Promise<{x: number; y: number}> {
    const ask = () => page.locator(view).evaluate((v, r) => (v as unknown as {placeOf(refs: unknown[]): {x: number; y: number} | null}).placeOf([r]), ref);
    // the 3D view may still be building the house
    await expect.poll(ask).not.toBeNull();
    return (await ask())!;
}
/** pieces of furniture in the rooms on the screen that stand apart from each other, the largest first */
const pieces = (page: Page) => ed<string[]>(page, `const s = editor.store, on = Object.values(s.doc.items).filter(i => i.levelId === s.levelId && i.x > 0 && i.x < 10 && i.y > 0 && i.y < 9 && i.w * i.d > 0.3 && i.elevation < 0.1 && i.h > 0.3);
    return on.filter(i => !on.some(o => o !== i && Math.hypot(o.x - i.x, o.y - i.y) < Math.max(o.w, o.d, i.w, i.d))).sort((a, b) => b.w * b.d - a.w * a.d).map(i => i.id)`);

test('plan: the menu of a thing takes it first, runs its commands and goes away', async ({page}) => {
    const errors = await start(page);
    const [a, b] = await pieces(page), at = await place(page, 'sh-plan', {kind: 'item', id: a!});
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await expect(menu(page)).toBeVisible();
    expect(await chosen(page)).toEqual([a]);
    await expect(entry(page, 'edit.duplicate')).toContainText('Duplizieren');
    const was = await ed<number>(page, `return editor.store.doc.items['${a}'].rotation`);
    await entry(page, 'edit.rotate').click();
    await expect(menu(page)).toHaveCount(0);
    expect(await ed<number>(page, `return editor.store.doc.items['${a}'].rotation`)).toBeCloseTo((was + 45) % 360, 3);
    // Esc, and the selection stays; a click beside it does nothing but close it
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    expect(await chosen(page)).toEqual([a]);
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await expect(menu(page)).toBeVisible();
    await page.mouse.click(at.x - 30, at.y - 60);
    await expect(menu(page)).toHaveCount(0);
    expect(await chosen(page)).toEqual([a]);
    // one of several keeps them all
    await ed(page, `editor.store.select(['${a}', '${b}'].map(id => ({kind: 'item', id})))`);
    const other = await place(page, 'sh-plan', {kind: 'item', id: b!});
    await page.mouse.click(other.x, other.y, {button: 'right'});
    await expect(menu(page)).toContainText('2 Elemente');
    expect(await chosen(page)).toHaveLength(2);
    await entry(page, 'edit.align.left').click();
    expect(await ed<string>(page, 'return editor.store.undoLabel')).toBe('Links ausrichten');
    // beside the house there is the menu of the ground: no thing, no delete
    const plan = (await page.locator('sh-plan').boundingBox())!;
    await ed(page, "editor.store.update('x', d => { d.zones = {}; d.barriers = {}; })");
    await page.mouse.click(plan.x + 24, plan.y + 24, {button: 'right'});
    await expect(entry(page, 'view.whole')).toBeVisible();
    await expect(entry(page, 'edit.delete')).toHaveCount(0);
    expect(await chosen(page)).toEqual([]);
    expect(errors).toEqual([]);
});

test('a drag with the right button moves the view and opens nothing, in both views', async ({page}) => {
    await start(page);
    const [a] = await pieces(page);
    for (const view of ['sh-plan', 'sh-view3d'] as const) {
        const from = await place(page, view, {kind: 'item', id: a!});
        await page.mouse.move(from.x, from.y);
        await page.mouse.down({button: 'right'});
        await page.mouse.move(from.x + 90, from.y + 20, {steps: 6});
        await page.waitForTimeout(80);
        await page.mouse.up({button: 'right'});
        await page.waitForTimeout(200);
        await expect(menu(page)).toHaveCount(0);
        expect(await chosen(page)).toEqual([]);
        if (view === 'sh-plan') expect((await place(page, view, {kind: 'item', id: a!})).x).toBeCloseTo(from.x + 90, 0);
    }
});

test('3D: a click with the right button opens the menu and leaves the camera alone; a drag turns it', async ({page}) => {
    const errors = await start(page);
    const eye = () => page.locator('sh-view3d').evaluate(v => { const {rig} = v as HTMLElementTagNameMap['sh-view3d']; return [...rig.position.toArray(), rig.yaw]; });
    const [a] = await pieces(page), at = await place(page, 'sh-view3d', {kind: 'item', id: a!}), before = await eye();
    await page.mouse.move(at.x, at.y);
    await page.mouse.down({button: 'right'});
    // a hand is never quite still
    await page.mouse.move(at.x + 2, at.y + 1);
    await page.mouse.up({button: 'right'});
    await expect(menu(page)).toBeVisible();
    expect(await chosen(page)).toHaveLength(1);
    expect(await eye()).toEqual(before);
    // the same entries as in the plan
    const in3d = await page.locator('sh-context-menu [data-entry]').evaluateAll(l => l.map(x => (x as HTMLElement).dataset['entry']));
    const ref = await ed<{kind: string; id: string}>(page, 'return editor.store.selection[0]');
    await page.keyboard.press('Escape');
    await ed(page, `editor.store.select([${JSON.stringify(ref)}])`);
    const flat = await place(page, 'sh-plan', ref);
    await page.mouse.click(flat.x, flat.y, {button: 'right'});
    const in2d = await page.locator('sh-context-menu [data-entry]').evaluateAll(l => l.map(x => (x as HTMLElement).dataset['entry']));
    expect(in2d.filter(x => x !== 'edit.below')).toEqual(in3d.filter(x => x !== 'edit.below'));
    await page.keyboard.press('Escape');
    await page.mouse.move(at.x, at.y);
    await page.mouse.down({button: 'right'});
    await page.mouse.move(at.x + 120, at.y, {steps: 5});
    await page.mouse.up({button: 'right'});
    await page.waitForTimeout(150);
    expect(Math.abs((await eye())[3]! - before[3]!)).toBeGreaterThan(0.1);
    await expect(menu(page)).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('nothing gets in the way of a drawing, nor on a walk', async ({page}) => {
    await start(page);
    const plan = (await page.locator('sh-plan').boundingBox())!, x = plan.x + 60, y = plan.y + 60;
    await ed(page, "editor.setTool('wall')");
    await page.mouse.click(x, y);
    await page.mouse.move(x + 120, y, {steps: 3});
    await page.mouse.click(x + 120, y, {button: 'right'});
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toHaveCount(0);
    expect(await ed(page, 'return editor.tool.id')).toBe('wall');
    await page.keyboard.press('Escape');
    await ed(page, "editor.setTool('select'); editor.set({camera: 'walk'})");
    await page.waitForTimeout(700);
    const view = (await page.locator('sh-view3d').boundingBox())!;
    await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2, {button: 'right'});
    await expect(menu(page)).toHaveCount(0);
});

test('with the keyboard: at the selection, arrows, Enter, and the focus comes back', async ({page}) => {
    await start(page);
    const [a] = await pieces(page), at = await place(page, 'sh-plan', {kind: 'item', id: a!});
    await page.mouse.click(at.x, at.y);
    expect(await chosen(page)).toEqual([a]);
    await page.keyboard.press('Shift+F10');
    const box = (await menu(page).boundingBox())!;
    expect(Math.min(Math.abs(box.x - at.x), Math.abs(box.x + box.width - at.x))).toBeLessThan(4);
    const lit = page.locator('sh-context-menu .cursor');
    await expect(lit).toHaveAttribute('data-entry', 'edit.duplicate');
    await expect(lit).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(lit).toHaveAttribute('data-entry', 'edit.delete');
    // a key of the house does nothing to it while the menu is open
    await page.keyboard.press('Delete');
    expect(await ed(page, `return !!editor.store.doc.items['${a}']`)).toBe(true);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    await expect(lit).toHaveAttribute('data-entry', 'edit.rotate');
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveCount(0);
    expect(await ed(page, 'return editor.store.undoLabel')).toBe('Drehen');
    expect(await page.locator('sh-plan').evaluate(v => (v.getRootNode() as ShadowRoot).activeElement === v)).toBe(true);
    await page.keyboard.press('ContextMenu');
    await expect(menu(page)).toBeVisible();
    // the name, wherever the menu was opened
    await entry(page, 'edit.rename').click();
    await expect(page.locator('sh-inspector header input.name')).toBeFocused();
    // where something is typed the key and the button are the browser's
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toHaveCount(0);
});

test('it goes away with what it is about, and stays inside the window', async ({page}) => {
    await start(page);
    const [a] = await pieces(page), at = await place(page, 'sh-plan', {kind: 'item', id: a!});
    const show = async () => {
        await page.mouse.click(at.x, at.y, {button: 'right'});
        await expect(menu(page)).toBeVisible();
    };
    await show();
    await page.mouse.wheel(0, 0.01);
    await page.mouse.move(at.x - 100, at.y - 100);
    await page.mouse.wheel(0, 1);
    await expect(menu(page)).toHaveCount(0);
    await show();
    await ed(page, "editor.set({layout: '2d'})");
    await expect(menu(page)).toHaveCount(0);
    await ed(page, "editor.set({layout: 'split'})");
    await page.waitForTimeout(200);
    // another device takes it away; something else that changes leaves the menu alone
    const now = await place(page, 'sh-plan', {kind: 'item', id: a!});
    await page.mouse.click(now.x, now.y, {button: 'right'});
    await ed(page, "editor.store.update('x', d => { d.name = 'Anders'; })");
    await expect(menu(page)).toBeVisible();
    await ed(page, `editor.store.update('x', d => { delete d.items['${a}']; })`);
    await expect(menu(page)).toHaveCount(0);
    const size = page.viewportSize()!;
    for (const [x, y] of [[size.width / 2 - 60, size.height - 40], [80, size.height - 40], [size.width - 320, size.height - 40]] as const) {
        await page.mouse.click(x, y, {button: 'right'});
        const b = (await menu(page).boundingBox())!;
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width).toBeLessThanOrEqual(size.width);
        expect(b.y + b.height).toBeLessThanOrEqual(size.height);
        await page.keyboard.press('Escape');
    }
});

test('lists: storeys, rooms and pieces of the catalogue', async ({page}) => {
    await start(page);
    const levels = page.locator('sh-level-bar .level');
    await levels.first().click({button: 'right'});
    const top = await levels.first().getAttribute('data-level');
    expect(await ed(page, 'return editor.store.levelId')).toBe(top);
    await expect(menu(page)).toBeVisible();
    await entry(page, 'level.rename').click();
    await expect(page.locator('#level-name')).toBeFocused();
    await page.keyboard.press('Escape');
    await levels.last().click();
    await page.locator('sh-inspector .room').first().click({button: 'right'});
    expect(await ed(page, 'return editor.store.selection[0].kind')).toBe('room');
    await expect(entry(page, 'view.materials')).toBeVisible();
    // the catalogue is a way of its own, also for the menu
    await entry(page, 'view.catalog').click();
    await expect(page.locator('sh-catalog-panel')).toBeVisible();
    // it is there already: the menu says "add furniture" and does not put it away
    await page.locator('sh-plan').evaluate(v => (v as HTMLElement).focus());
    await page.keyboard.press('Shift+F10');
    await entry(page, 'view.catalog').click();
    await expect(page.locator('sh-catalog-panel')).toBeVisible();
    await page.locator('sh-catalog-panel [data-area=furniture]').click();
    const tile = page.locator('sh-catalog-panel [data-item]').first(), type = await tile.getAttribute('data-item');
    await tile.click({button: 'right'});
    await entry(page, 'place').click();
    expect(await ed(page, 'return editor.tool.options.type')).toBe(type);
    await page.keyboard.press('Escape');
    // a field keeps the browser's own menu
    const own = await page.locator('sh-catalog-panel input').evaluate(el => el.dispatchEvent(new MouseEvent('contextmenu', {bubbles: true, composed: true, cancelable: true, button: 2})));
    expect(own).toBe(true);
});

test('what a menu offers is found in the palette or on the rail as well', async ({page}) => {
    await start(page);
    const [a] = await pieces(page), at = await place(page, 'sh-plan', {kind: 'item', id: a!});
    await page.mouse.click(at.x, at.y, {button: 'right'});
    const names = await page.locator('sh-context-menu [data-entry] .grow').allInnerTexts();
    expect(names.length).toBeGreaterThan(7);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    for (const name of names) {
        await page.locator('sh-palette input').fill(name);
        await expect(page.locator('sh-palette .row:not([disabled])').filter({hasText: name}).first()).toBeVisible();
    }
});

test('a deactivated thing says so in its menu, and is taken back from the list as well', async ({page}) => {
    await start(page);
    const [a] = await pieces(page), at = await place(page, 'sh-plan', {kind: 'item', id: a!});
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await expect(entry(page, 'edit.hide')).toContainText('Deaktivieren');
    await entry(page, 'edit.hide').click();
    expect(await ed(page, `return editor.store.doc.items['${a}'].hidden`)).toBe(true);
    await ed(page, 'editor.store.select([])');
    await page.locator(`sh-inspector [data-off="${a}"]`).click({button: 'right'});
    await expect(entry(page, 'edit.hide')).toContainText('Aktivieren');
    await expect(entry(page, 'edit.hide')).toHaveAttribute('role', 'menuitem');
    await entry(page, 'edit.hide').click();
    expect(await ed(page, `return editor.store.doc.items['${a}'].hidden ?? false`)).toBe(false);
});

test('my houses: the menu of a house offers what its buttons do, and Escape closes only the menu', async ({page}) => {
    await start(page);
    await ed(page, "editor.store.update('x', d => { d.name = 'Eins'; })");
    const dialog = page.locator('sh-projects'), houses = dialog.locator('.house');
    const open = async () => { await ed(page, "editor.run('file.projects')"); await expect(houses.first()).toBeVisible(); };
    await open();
    await houses.first().locator('.open').click({button: 'right'});
    await expect(menu(page)).toBeVisible();
    // the same deeds in the same order as the buttons on the card, which is the way without the menu
    const words = (await houses.first().locator('.foot .btn').evaluateAll(all => all.map(b => b.getAttribute('data-tip')!)));
    const offered = await page.locator('sh-context-menu [data-entry] .grow').allInnerTexts();
    expect(offered[0]).toBe('Öffnen');
    expect(offered.slice(1)).toEqual([...words.slice(0, -1), 'Haus löschen …']);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(dialog.locator('dialog')).toBeVisible();
    // a press beside the dialog puts away the menu first, then the dialog
    await houses.first().locator('.open').click({button: 'right'});
    await page.mouse.click(5, 300);
    await expect(menu(page)).toHaveCount(0);
    await expect(dialog.locator('dialog')).toBeVisible();

    await houses.first().locator('.open').click({button: 'right'});
    await entry(page, 'house.copy').click();
    await expect(houses).toHaveCount(2);
    const copy = dialog.locator('.house:not(.current)');
    await copy.locator('.open').focus();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    await expect(entry(page, 'house.open')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(copy.locator('input')).toBeFocused();
    await copy.locator('input').fill('Variante');
    await page.keyboard.press('Enter');
    await expect(copy.locator('.name')).toHaveText('Variante');
    // deleting is asked once more, where the button asks too
    await copy.locator('.open').click({button: 'right'});
    await entry(page, 'house.delete').click();
    await expect(houses).toHaveCount(2);
    await dialog.locator('#delete').click();
    await expect(houses).toHaveCount(1);
});

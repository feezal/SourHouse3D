// The catalogue as a table of contents: areas and groups in sight, one list per area, the place one was at kept.
import {expect, test, type Page} from '@playwright/test';

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => window.sourhouse.editor.run('file.demo'));
    await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).length)).toBeGreaterThan(3);
    return errors;
}
const held = (page: Page) => page.evaluate(() => (window.sourhouse.editor.tool as {options?: {type?: string}} | null)?.options?.type);
const top = (page: Page, group: string) => page.locator('sh-catalog-panel').evaluate((p, group) => {
    const b = p.shadowRoot!.querySelector('.body')!, s = p.shadowRoot!.querySelector<HTMLElement>(`section[data-group=${group}]`);
    return s ? Math.abs(s.offsetTop - b.scrollTop) : -1;
}, group);

test('every area and group is in sight at once, and a group opens its area where it begins', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    const panel = page.locator('sh-catalog-panel');
    await expect(panel.locator('h2')).toHaveText('Katalog');
    await expect(panel.locator('nav [data-area]')).toHaveCount(8);
    await expect(panel.locator('nav .area:not(.marks) [data-group]')).toHaveCount(46);
    // nothing of it lies beyond the sides of the panel
    const inside = await panel.evaluate(p => { const r = p.getBoundingClientRect(); return [...p.shadowRoot!.querySelectorAll('nav button')].every(b => { const x = b.getBoundingClientRect(); return x.left >= r.left && x.right <= r.right; }); });
    expect(inside).toBe(true);
    await expect(panel.locator('.tile')).toHaveCount(0);

    await panel.locator('nav [data-group=refuse]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Am Haus');
    await expect.poll(() => top(page, 'refuse')).toBeLessThan(2);
    await expect(panel.locator('[data-jump=refuse]')).toHaveAttribute('aria-current', 'true');
    await expect(panel.locator('section[data-group=refuse] h3')).toContainText('Müll & Wertstoffe');
    await expect(panel.locator('section[data-group=refuse] [data-item=bin]')).toBeVisible();
    // the chimney is no furniture, and it is here
    await expect(panel.locator('section[data-group=roof-facade] [data-item=chimney]')).toHaveCount(1);
    // a thing is shown in its second home too: the doorbell at the entrance
    await expect(panel.locator('section[data-group=entrance] [data-item=doorbell]')).toHaveCount(1);
    // the index does not scroll sideways
    expect(await panel.locator('.index').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true);
    await panel.locator('[data-jump=blocks]').click();
    await expect(panel.locator('[data-jump=blocks]')).toHaveAttribute('aria-current', 'true');
    await expect(panel.locator('[data-item=block]')).toBeVisible();

    // a piece is taken, with a ready-made size, and what was taken is first next time
    await panel.locator('[data-jump=refuse]').click();
    await expect(panel.locator('[data-item=bin-store] .tag')).toHaveText('6 Größen');
    await panel.locator('[data-item=bin-store]').click();
    expect(await held(page)).toBe('bin-store');
    await panel.locator('.sizes button').nth(3).click();
    await panel.locator('[data-act=overview]').click();
    await expect(panel.locator('[data-recent] [data-item]').first()).toHaveAttribute('data-item', 'bin-store');
    await expect(panel.locator('[data-recent] [data-item]').first()).toHaveAttribute('aria-label', 'Mülltonnenbox');
    expect(errors).toEqual([]);
});

test('the catalogue comes back where it was, the keys walk through it, and the search leads into the groups', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel');
    await panel.locator('nav [data-group=beds]').click();
    await expect.poll(() => top(page, 'beds')).toBeLessThan(2);
    await panel.locator('header button').click();
    await expect(panel).toHaveCount(0);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Möbel');
    await expect.poll(() => top(page, 'beds')).toBeLessThan(2);

    // arrow keys from tile to tile, Enter takes
    await panel.locator('[data-item=bed-double]').focus();
    await page.keyboard.press('ArrowRight');
    await expect(panel.locator('[data-item=bed-single]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowLeft');
    await expect(panel.locator('[data-item=bed-low]')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(panel.locator('[data-item=bed-double]')).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await held(page)).toBe('bed-double');

    // "/" goes to the search; what is found stands under its group, and Esc leaves the search first
    await page.keyboard.press('/');
    await expect(panel.locator('input')).toBeFocused();
    await page.keyboard.type('tonne');
    await expect(panel.locator('section[data-group=refuse] h3')).toContainText('Am Haus › Müll & Wertstoffe');
    await expect(panel.locator('[data-item=rain-barrel]')).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(panel.locator('input')).toHaveValue('');
    await expect(panel.locator('.crumb b')).toHaveText('Möbel');
    expect(errors).toEqual([]);
});

test('the search reads measures and places, and the command palette finds the same', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel');
    // every bed that comes in 180, each shown in that size and taken in it
    await panel.locator('input').fill('bett 180');
    await expect(panel.locator('.tile')).toHaveCount(5);
    await expect(panel.locator('.tile .size.asked')).toHaveText(['180 × 200', '180 × 200', '180 × 200', '180 × 200', '180 × 200']);
    await panel.locator('[data-item=bed-single]').click();
    expect(await page.evaluate(() => (window.sourhouse.editor.tool as {options?: {type?: string; size?: {w: number}}}).options)).toMatchObject({type: 'bed-single', size: {w: 1.86}});
    // what hangs on a wall is found by that, whatever it is called
    await panel.locator('input').fill('wand');
    const wall = await page.evaluate(async () => (await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as {allItemTypes(): {mount: string}[]}).allItemTypes().filter(t => t.mount === 'wall').length);
    expect(await panel.locator('.tile').count()).toBeGreaterThanOrEqual(wall);
    await expect(panel.locator('[data-item=picture]')).toHaveCount(1);
    // no van for somebody who wants solar panels
    await panel.locator('input').fill('pv');
    await expect(panel.locator('[data-item=solar-panels]')).toHaveCount(1);
    await expect(panel.locator('[data-item=car-van]')).toHaveCount(0);
    await panel.locator('input').fill('papierkorb');
    await expect(panel.locator('section[data-group=refuse] .tile').first()).toBeVisible();

    await page.locator('sh-plan').evaluate(v => (v as HTMLElement).focus());
    await page.keyboard.press('Control+k');
    await page.keyboard.type('boxspring 180');
    const row = page.locator('sh-palette .row').first();
    await expect(row).toContainText('Boxspringbett, 180 × 200');
    await expect(row).toContainText('Betten');
    await page.keyboard.press('Enter');
    expect(await held(page)).toBe('bed-boxspring');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('pv');
    await expect(page.locator('sh-palette .row', {hasText: 'Solarmodule'})).toHaveCount(1);
    await expect(page.locator('sh-palette .row', {hasText: 'Familienvan'})).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('what stands in the house can be taken again as it is, from the catalogue and from the piece itself', async ({page}) => {
    const errors = await start(page);
    const options = () => page.evaluate(() => (window.sourhouse.editor.tool as {options?: {type?: string; size?: {w: number; d: number; h: number}; params?: object; item?: {finishes?: object}}}).options);
    // a sofa in a colour and a size of its own
    const id = await page.evaluate(() => {
        const {store} = window.sourhouse.editor, sofa = Object.values(store.doc.items).find(i => i.type.startsWith('sofa'))!;
        store.update('paint', d => { d.items[sofa.id] = {...sofa, w: 2.41, finishes: {...sofa.finishes, fabric: {material: 'fabric', color: '#225577'}}}; });
        return sofa.id;
    });
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel');
    await expect(panel.locator('[data-act=house]')).toContainText('In diesem Haus (');
    await panel.locator('[data-act=house]').click();
    await expect(panel.locator('.crumb b')).toHaveText('In diesem Haus');
    const tile = panel.locator(`[data-like="${id}"]`);
    await expect(tile.locator('.size')).toContainText('241 × ');
    await tile.click();
    expect(await options()).toMatchObject({size: {w: 2.41}, item: {finishes: {fabric: {material: 'fabric', color: '#225577'}}}});
    await page.keyboard.press('Escape');

    // the same from the piece: in the inspector, and by its name in the command palette
    await page.evaluate(id => { window.sourhouse.editor.setTool('select'); window.sourhouse.editor.store.select([{kind: 'item', id}]); }, id);
    await page.locator('sh-top-bar #inspector').click();
    await page.locator('sh-inspector [data-act="edit.another"]').click();
    expect(await options()).toMatchObject({size: {w: 2.41}, item: {finishes: {fabric: {color: '#225577'}}}});
    await page.keyboard.press('Escape');
    await page.evaluate(id => window.sourhouse.editor.store.select([{kind: 'item', id}]), id);
    await page.locator('sh-plan').evaluate(v => (v as HTMLElement).focus());
    await page.keyboard.press('Control+k');
    await page.keyboard.type('noch eins');
    await expect(page.locator('sh-palette .row').first()).toContainText('Noch eins');
    await page.keyboard.press('Enter');
    expect(await options()).toMatchObject({size: {w: 2.41}});
    expect(errors).toEqual([]);
});

test('what fits the selected room or piece is suggested above the contents, and nothing where the name says nothing', async ({page}) => {
    const errors = await start(page);
    const pick = (what: string) => page.evaluate(what => {
        const {editor} = window.sourhouse, d = editor.store.doc, item = what.startsWith('item:');
        const found = item ? Object.values(d.items).find(x => x.type.startsWith(what.slice(5)))! : Object.values(d.rooms).find(x => x.name.includes(what))!;
        editor.setTool('select');
        editor.store.select([{kind: item ? 'item' : 'room', id: found.id}]);
    }, what);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel'), fits = panel.locator('.fits');
    await expect(fits).toHaveCount(0);
    await pick('Wohnen');
    await expect(fits).toHaveAttribute('data-fits', 'living dining kitchen');
    await expect(fits.locator('h4')).toContainText('Passt zu „Wohnen, Essen, Kochen“');
    await expect(fits.locator('[data-item=sofa-2]')).toHaveCount(1);
    // the contents are still there, below it
    await expect(panel.locator('nav [data-area]')).toHaveCount(8);
    await fits.locator('[data-act=fits]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Passt zu „Wohnen, Essen, Kochen“');
    await expect(panel.locator('[data-item=kitchen-base]')).toHaveCount(1);
    await expect(panel.locator('[data-item=toilet]')).toHaveCount(0);
    await panel.locator('[data-act=overview]').click();

    await pick('Bad');
    await expect(fits).toHaveAttribute('data-fits', 'bath');
    await expect(fits.locator('[data-item=washbasin]')).toHaveCount(1);
    await fits.locator('[data-item=washbasin]').click();
    expect(await held(page)).toBe('washbasin');
    await page.keyboard.press('Escape');

    // a piece: what goes on the wall above it, and what is like it
    await pick('item:sofa');
    await expect(fits).toHaveAttribute('data-fits', 'piece');
    await expect(fits.locator('h4').first()).toContainText('An die Wand über');
    await expect(fits.locator('[data-item=picture]')).toHaveCount(1);
    await fits.locator('[data-act=similar]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Möbel');
    await expect(panel.locator('[data-jump=sofas]')).toHaveAttribute('aria-current', 'true');
    await panel.locator('[data-act=overview]').click();

    // a name that says nothing: no guess
    await page.evaluate(() => { const {store} = window.sourhouse.editor, r = Object.values(store.doc.rooms).find(x => x.name.includes('Wohnen'))!; store.update('name', d => { d.rooms[r.id] = {...r, name: 'Zimmer 3'}; }); });
    await pick('Zimmer 3');
    await expect(fits).toHaveCount(0);
    await expect(panel.locator('nav [data-area]')).toHaveCount(8);
    expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 430, height: 932}, deviceScaleFactor: 2, hasTouch: true, isMobile: true});
    test('areas are keys for a finger, and after a piece is placed the catalogue opens where it was', async ({page}) => {
        const errors = await start(page);
        await page.locator('nav button', {hasText: 'Plan'}).click();
        // on a phone everything is locked until somebody wants to change something
        await page.evaluate(() => window.sourhouse.editor.setLock('off'));
        await page.locator('sh-tool-rail [data-tool=item]').tap();
        const panel = page.locator('sh-catalog-panel');
        await expect(panel.locator('nav [data-area]')).toHaveCount(8);
        for (const b of await panel.locator('nav [data-area]').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await panel.locator('nav [data-area=kitchen-bath]').tap();
        for (const b of await panel.locator('.chip, .crumb .back').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(36);
        await panel.locator('[data-jump=bath]').tap();
        await expect.poll(() => top(page, 'bath')).toBeLessThan(2);
        // a sheet from below: the plan stays in sight above it
        const plan = (await page.locator('sh-plan').boundingBox())!, sheet = (await panel.boundingBox())!;
        expect(sheet.y - plan.y).toBeGreaterThan(plan.height * 0.3);
        expect(sheet.y + sheet.height).toBeCloseTo(plan.y + plan.height, 0);
        // a chosen piece folds it to a strip: what is in hand, what was taken last, and the way back
        await panel.locator('[data-item=toilet]').tap();
        await expect(panel).toHaveAttribute('folded', '');
        expect(await held(page)).toBe('toilet');
        expect((await panel.boundingBox())!.height).toBeLessThan(120);
        await expect(panel.locator('.mini.held')).toHaveAttribute('title', 'WC');
        await expect(panel.locator('.holding')).toContainText('WC');
        for (const b of await panel.locator('.peek .btn').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        // it is put down by a tap into the plan, and the strip is still there for the next piece
        await page.touchscreen.tap(plan.x + plan.width / 2, plan.y + 150);
        await expect.poll(() => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.items).filter(i => i.type === 'toilet').length)).toBeGreaterThan(1);
        await expect(panel).toHaveAttribute('folded', '');
        await expect(page.locator('sh-inspector')).toHaveCount(0);
        await panel.locator('[data-recent] [data-item], .peek [data-item]').first().tap();
        expect(await held(page)).toBe('toilet');
        await page.keyboard.press('Escape');
        // unfolded it is where it was
        await panel.locator('[data-act=unfold]').tap();
        await expect(panel).not.toHaveAttribute('folded', '');
        await expect(panel.locator('.crumb b')).toHaveText('Küche & Bad');
        await expect.poll(() => top(page, 'bath')).toBeLessThan(2);
        await expect(panel.locator('[data-item=washbasin]')).toBeVisible();
        // the search takes the whole height, so what is found is not under the keyboard
        await panel.locator('input').tap();
        await expect(panel).toHaveAttribute('tall', '');
        await panel.locator('[data-act=tall]').tap();
        await expect(panel).not.toHaveAttribute('tall', '');
        expect(errors).toEqual([]);
    });
});

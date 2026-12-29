// Into a room with one click: from the list that slides out beside the storeys, from the inspector, the menu and the search.
import {expect, test, type Page} from '@playwright/test';

type View = HTMLElementTagNameMap['sh-view3d'];
async function start(page: Page, layout: '2d' | 'split' | '3d' = '3d'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.setTool('select');
        editor.set({layout});
    }, layout);
    await page.waitForTimeout(1200);
    return errors;
}
const eye = (page: Page) => page.locator('sh-view3d').evaluate(async (v: View) => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return [...v.rig.position.toArray(), v.rig.yaw, v.rig.pitch];
});
const settled = async (page: Page) => {
    let last = '';
    await expect.poll(async () => { const now = JSON.stringify(await eye(page)), same = now === last; last = now; return same; }, {intervals: [250], timeout: 15_000}).toBe(true);
};
const setting = (page: Page, key: 'camera' | 'layout' | 'levels') => page.evaluate(k => window.sourhouse.editor.settings[k], key);
/** the room one stands in, or null when nobody walks */
const inside = (page: Page) => page.evaluate(async () => {
    const {placeAt} = await import(/* @vite-ignore */ '/src/ui/places.ts' as string) as {placeAt(d: unknown, l: string, p: unknown): string | null};
    const {store, eye} = window.sourhouse.editor, id = eye && placeAt(store.doc, store.levelId, eye.p);
    return id ? (store.doc.rooms[id] ?? store.doc.zones[id])!.name : null;
});
const level = (page: Page, code: string) => page.locator('sh-level-bar .level', {hasText: code});
const card = (page: Page) => page.locator('sh-level-bar .card');
const place = (page: Page, name: string) => page.locator('sh-level-bar .place', {hasText: name});

test('the pointer rests on a storey and its rooms slide out; passing by shows nothing', async ({page}) => {
    const errors = await start(page);
    await settled(page);
    const before = await eye(page), bar = (await page.locator('sh-level-bar').boundingBox())!;
    // up and down across the bar, without a stop
    await page.evaluate(() => {
        const root = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-level-bar')!.shadowRoot!;
        (window as unknown as {cards: number}).cards = 0;
        new MutationObserver(all => { for (const m of all) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.classList.contains('card')) (window as unknown as {cards: number}).cards++; }).observe(root, {childList: true, subtree: true});
    });
    await page.mouse.move(bar.x + 20, bar.y - 5);
    await page.mouse.move(bar.x + 20, bar.y + bar.height + 20, {steps: 6});
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as {cards: number}).cards)).toBe(0);

    await level(page, 'DG').hover();
    await expect(card(page)).toBeVisible();
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId === window.sourhouse.editor.store.doc.levels[0]!.id)).toBe(true);
    await place(page, 'Eltern').click();
    await settled(page);
    expect([await setting(page, 'camera'), await inside(page)]).toEqual(['walk', 'Eltern']);
    // the list is still there: on with one click each, and it says where one is
    await expect(place(page, 'Eltern')).toHaveAttribute('aria-current', 'location');
    await place(page, 'Bad').click();
    await settled(page);
    expect(await inside(page)).toBe('Bad');
    await expect(page.locator('sh-level-bar [aria-current]')).toHaveCount(1);
    await expect(place(page, 'Bad')).toHaveAttribute('aria-current', 'location');
    await level(page, 'EG').hover();
    await place(page, 'Diele').click();
    await settled(page);
    expect(await inside(page)).toBe('Diele');
    await page.mouse.move(200, 400);
    await expect(card(page)).toHaveCount(0);
    // W walks, it is no wall
    const stood = await eye(page);
    await page.keyboard.down('w');
    await page.waitForTimeout(500);
    await page.keyboard.up('w');
    await settled(page);
    const went = await eye(page);
    expect(Math.hypot(went[0]! - stood[0]!, went[2]! - stood[2]!)).toBeGreaterThan(0.2);
    await page.keyboard.press('Escape');
    await settled(page);
    expect(await setting(page, 'camera')).toBe('orbit');
    (await eye(page)).forEach((v, i) => expect(v).toBeCloseTo(before[i]!, 2));
    expect(errors).toEqual([]);
});

test('choosing a storey is as quick as before, and a click on it again shows its measures with the rooms', async ({page}) => {
    await start(page);
    await level(page, 'DG').click();
    expect(await page.evaluate(() => { const s = window.sourhouse.editor.store; return s.doc.levels.find(l => l.id === s.levelId)!.name; })).toBe('Dachgeschoss');
    await expect(page.locator('sh-level-bar .pop')).toHaveCount(0);
    await level(page, 'DG').click();
    await expect(page.locator('sh-level-bar .pop #level-name')).toBeVisible();
    await expect(page.locator('sh-level-bar .pop .place')).not.toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-level-bar .pop')).toHaveCount(0);
});

test('with the keys: left into the rooms, down, Enter; on a walk the open list has the arrows and Esc', async ({page}) => {
    await start(page);
    await level(page, 'EG').focus();
    await page.keyboard.press('ArrowLeft');
    const focused = () => page.evaluate(() => {
        let a = document.activeElement;
        while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
        return a?.querySelector('.grow')?.textContent ?? a?.className ?? '';
    });
    await expect.poll(focused).toBe('Arbeiten');
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe('Diele');
    await page.keyboard.press('Enter');
    await settled(page);
    expect(await inside(page)).toBe('Diele');
    const stood = await eye(page);
    await page.keyboard.press('Enter');
    await expect.poll(focused).toBe('Diele');
    await page.keyboard.press('ArrowUp');
    expect(await focused()).toBe('Arbeiten');
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveCount(0);
    expect(await setting(page, 'camera')).toBe('walk');
    expect(await eye(page)).toEqual(stood);
    await page.keyboard.press('Escape');
    expect(await setting(page, 'camera')).toBe('orbit');
});

test('from the plan: by search, by the inspector and by the menu; also with the building locked', async ({page}) => {
    await start(page, '2d');
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('Eltern');
    await expect(page.locator('sh-palette .row').first()).toContainText('Dachgeschoss');
    await page.keyboard.press('Enter');
    await expect.poll(() => setting(page, 'layout')).toBe('3d');
    await settled(page);
    expect(await inside(page)).toBe('Eltern');
    await page.keyboard.press('Escape');
    expect(await setting(page, 'layout')).toBe('2d');

    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.set({layout: 'split'});
        editor.store.select([{kind: 'room', id: Object.values(editor.store.doc.rooms).find(r => r.name === 'Bad')!.id}]);
    });
    await page.locator('sh-inspector [data-act="view.enter"]').click();
    await settled(page);
    expect([await inside(page), await setting(page, 'layout')]).toEqual(['Bad', 'split']);
    await page.keyboard.press('Escape');
    await settled(page);

    await page.keyboard.press('Shift+F10');
    await page.locator('sh-context-menu [data-entry="view.enter"]').click();
    await settled(page);
    expect(await inside(page)).toBe('Bad');
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.sourhouse.editor.setLocked(true));
    await level(page, 'EG').hover();
    await place(page, 'Terrasse').click();
    await settled(page);
    expect(await inside(page)).toBe('Terrasse');
    expect(await page.evaluate(() => window.sourhouse.editor.locked)).toBe(true);
});

test('who wants less motion is there at once', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    await start(page);
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.stepInto(Object.values(editor.store.doc.rooms).find(r => r.name === 'Bad')!.id); });
    const a = await eye(page);
    await page.waitForTimeout(500);
    expect(await eye(page)).toEqual(a);
    expect(await inside(page)).toBe('Bad');
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 360, height: 640}, hasTouch: true, isMobile: true});
    test('a tap on the chosen storey opens the rooms, a tap goes in; many storeys and rooms fit', async ({page}) => {
        const errors = await start(page);
        await page.locator('sh-app nav [data-tab="3d"]').tap();
        await level(page, 'DG').tap();
        await expect(card(page)).toHaveCount(0);
        await level(page, 'DG').tap();
        await expect(card(page)).toBeVisible();
        const row = (await place(page, 'Eltern').boundingBox())!;
        expect(row.height).toBeGreaterThanOrEqual(44);
        await place(page, 'Eltern').tap();
        // out of the way of what one came to see
        await expect(card(page)).toHaveCount(0);
        await settled(page);
        expect(await inside(page)).toBe('Eltern');
        await page.locator('sh-view3d .walk').tap();
        await settled(page);
        expect(await setting(page, 'camera')).toBe('orbit');

        // from the panel of a room, which then makes way
        await page.evaluate(() => { const {store} = window.sourhouse.editor; store.select([{kind: 'room', id: Object.values(store.doc.rooms).find(r => r.name === 'Bad')!.id}]); });
        await page.locator('sh-inspector [data-act="view.enter"]').tap();
        await expect(page.locator('sh-inspector')).toHaveCount(0);
        await settled(page);
        expect(await inside(page)).toBe('Bad');
        await page.locator('sh-view3d .walk').tap();
        await settled(page);

        await page.evaluate(async () => {
            const {editor} = window.sourhouse, {store} = editor, id = store.doc.levels[0]!.id;
            for (let i = 0; i < 3; i++) editor.run('level.add.above');
            store.setLevel(id);
            const zone = Object.values(store.doc.zones).find(z => z.name === 'Terrasse')!;
            store.update('x', d => { for (let i = 0; i < 15; i++) d.rooms[`r${i}`] = {id: `r${i}`, levelId: id, name: `Zimmer mit langem Namen ${i}`, auto: false, polygon: zone.polygon.map(p => ({x: p.x + 40 + 20 * i, y: p.y})), floor: {material: 'paint'}, ceiling: {material: 'paint'}}; });
        });
        await level(page, 'EG').tap();
        const box = (await card(page).boundingBox())!, stage = (await page.locator('.stage').boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.y).toBeGreaterThanOrEqual(stage.y);
        expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height);
        await page.locator('sh-level-bar [data-place=r14]').scrollIntoViewIfNeeded();
        await expect(page.locator('sh-level-bar [data-place=r14]')).toBeInViewport();
        expect(errors).toEqual([]);
    });
});

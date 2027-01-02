import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

// Garden watering: the pieces stand rightly by themselves when they are put down, and what a sprinkler wets follows what is typed.
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, get = (path: string) => import(/* @vite-ignore */ path) as Promise<Record<string, (...a: unknown[]) => unknown>>;
        const [{emptyHome}, {addHouseBlock}] = [await get('/src/model/doc.ts'), await get('/src/model/commands/index.ts')];
        const doc = emptyHome!('Garten') as typeof editor.store.doc;
        addHouseBlock!(doc, {x: 0, y: 0, w: 8, h: 5}, {full: 1, knee: null, roof: 'none'});
        editor.store.load(doc);
        editor.set({layout: '2d', quality: 'low'} as never);
    });
    await expect(page.locator('sh-plan .p .wall-line').first()).toBeAttached();
    await page.locator('sh-plan').evaluate(v => (v as HTMLElement & {setViewport(v: object): void}).setViewport({x: -3, y: 1, scale: 70}));
    return errors;
}
const at = (page: Page, p: {x: number; y: number}) => page.locator('sh-plan').evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), p);
/** Takes a piece in the hand as the catalogue does, and puts it down on the plan. */
async function drop(page: Page, type: string, x: number, y: number) {
    await page.evaluate(async type => {
        const {placeItem} = await import(/* @vite-ignore */ '/src/ui/start.ts' as string) as {placeItem(e: unknown, type: string): void};
        placeItem(window.sourhouse.editor, type);
    }, type);
    const p = await at(page, {x, y});
    await page.mouse.move(p.x - 12, p.y + 12);
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => page.evaluate(type => { const {store} = window.sourhouse.editor; return store.selection.some(s => store.doc.items[s.id]?.type === type); }, type)).toBe(true);
    return page.evaluate(() => {
        const {store} = window.sourhouse.editor, i = store.doc.items[store.selection[0]!.id]!;
        return {id: i.id, type: i.type, x: i.x, y: i.y, elevation: i.elevation, rotation: i.rotation};
    });
}

test('a tap hangs on the outside of the wall, a sprinkler and a valve box sit in the lawn, and typing a reach draws it', async ({page}) => {
    const errors = await start(page), lawn = -0.15;
    const tap = await drop(page, 'outdoor-tap', 2, 5.12);
    expect([tap.type, tap.elevation]).toEqual(['outdoor-tap', 0.5]);
    // its back at the outside of the house, its spout to the garden
    expect(tap.y).toBeCloseTo(5 + 0.065, 2);
    expect(tap.rotation).toBeCloseTo(0);
    const box = await drop(page, 'valve-box', 4, 6.2);
    expect(box.elevation).toBeCloseTo(lawn - 0.28);
    const spike = await drop(page, 'sprinkler-impact', 6, 7);
    expect(spike.elevation).toBeCloseTo(lawn - 0.12);
    const popup = await drop(page, 'sprinkler-popup', 3.5, 7.5);
    expect(popup.elevation).toBeCloseTo(lawn - 0.096);

    // the sector is on the plan as far as the house lets the water, and the panel says how much that is
    const wet = page.locator(`sh-plan .item .wet`), panel = page.locator('sh-inspector');
    await expect(wet).toHaveCount(2);
    const wide = () => page.evaluate(() => Math.max(...[...document.querySelector('sh-app')!.shadowRoot!.querySelectorAll('sh-plan')].flatMap(p => [...p.shadowRoot!.querySelectorAll('.item .wet')]).map(e => (e as SVGPathElement).getBBox().height)));
    await expect(panel.locator('[data-field=wetted]')).toHaveText('21,9 m²');
    const reach = panel.locator('[data-field=reach] input');
    await reach.click();
    await reach.fill('6');
    await reach.press('Enter');
    await expect(panel.locator('[data-field=wetted]')).toHaveText('43,8 m²');
    expect(await page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!.params!['reach'], popup.id)).toBe(6);
    expect(await wide()).toBeGreaterThan(9.4);
    await shot(page, 'plan-popup');

    // dragged into the house it is let into the floor there, and back out into the lawn
    const a = await at(page, popup), b = await at(page, {x: 4, y: 3});
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 4});
    await page.mouse.move(b.x, b.y, {steps: 4});
    await page.mouse.up();
    const height = () => page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!.elevation, popup.id);
    expect(await height()).toBeCloseTo(-0.096);
    await page.keyboard.press('Control+z');
    expect(await height()).toBeCloseTo(lawn - 0.096);
    expect(errors).toEqual([]);
});

test('a valve box asks only for the valves it has, grows with them, and shows what is in it when its lid is up', async ({page}) => {
    const errors = await start(page), panel = page.locator('sh-inspector');
    const box = await drop(page, 'valve-box', 4, 6.2);
    await expect(panel.locator('[data-field=open3]')).toHaveCount(1);
    await expect(panel.locator('[data-field=open4]')).toHaveCount(0);
    const valves = panel.locator('[data-field=valves] input');
    await valves.click();
    await valves.fill('5');
    await valves.press('Enter');
    await expect(panel.locator('[data-field=open5]')).toHaveCount(1);
    expect(await page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!.w, box.id)).toBeCloseTo(0.6);
    await panel.locator('[data-field=lid]').click();
    expect(await page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!.params!['lid'], box.id)).toBe(true);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'} as never));
    await stands(page, 1000);
    expect(errors).toEqual([]);
});

test('the catalogue has the group, with a picture of each thing', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    const panel = page.locator('sh-catalog-panel');
    await panel.locator('nav [data-group=tech-irrigation]').click();
    const group = panel.locator('section[data-group=tech-irrigation]');
    await expect(group.locator('h3')).toContainText('Bewässerung');
    await expect(group.locator('[data-item]')).toHaveCount(20);
    await group.locator('[data-item=soil-sensor]').scrollIntoViewIfNeeded();
    await group.locator('[data-item=rain-barrel]').scrollIntoViewIfNeeded();
    await expect(group.locator('sh-thumb img, img')).toHaveCount(20, {timeout: 20_000});
    await panel.locator('[data-jump=tech-irrigation]').click();
    await shot(page, 'catalogue-light');
    await page.evaluate(() => window.sourhouse.editor.set({theme: 'dark'} as never));
    await shot(page, 'catalogue-dark');
    expect(errors).toEqual([]);
});

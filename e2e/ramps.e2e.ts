// Ramps: pulled out of the garage door, their numbers in the panel, and an old drive that was drawn as a roof.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {HomeDoc, Zone} from '../src/model/types.ts';

type W = Window & {sourhouse: {editor: Editor}};
const load = async (page: Page, name: string): Promise<void> => {
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async which => {
        const {editor} = (window as unknown as W).sourhouse;
        const {houses} = await import(/* @vite-ignore */ `${location.origin}/dev/houses.ts`) as {houses: Record<string, () => HomeDoc>};
        editor.set({layout: '2d'});
        editor.setTool('select');
        editor.store.load(houses[which]!());
        editor.store.setLevel(editor.store.doc.levels[1]!.id);
    }, name);
};
const ramp = (page: Page): Promise<Zone | undefined> => page.evaluate(() => Object.values((window as unknown as W).sourhouse.editor.store.doc.zones).find(z => z.slope));
/** a point of the plan on the screen */
const spot = (page: Page, x: number, y: number): Promise<{x: number; y: number}> => page.locator('sh-plan').evaluate((e, p) => {
    const r = e.getBoundingClientRect(), v = (e as HTMLElementTagNameMap['sh-plan']).viewport;
    return {x: r.x + (p.x - v.x) * v.scale, y: r.y + (p.y - v.y) * v.scale};
}, {x, y});
const field = (page: Page, id: string) => page.locator(`sh-inspector [data-field="${id}"]`);

test.use({locale: 'de-DE'});

test('out of the garage door to the street, and its rise typed', async ({page}) => {
    await load(page, 'drives');
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.actions.get('tool.ramp')!.run());
    // the house and the street in one picture; the plan may still be gliding to a view of its own
    await expect.poll(async () => {
        const was = await spot(page, 0, 20);
        await page.locator('sh-plan').evaluate(e => {
            const plan = e as HTMLElementTagNameMap['sh-plan'], r = plan.getBoundingClientRect(), scale = r.height / 24;
            plan.setViewport({x: 11 - r.width / 2 / scale, y: -1, scale});
        });
        const now = await spot(page, 0, 20);
        return Math.abs(now.y - was.y);
    }, {intervals: [300]}).toBeLessThan(0.01);
    const from = await spot(page, 11, 7.8), to = await spot(page, 11, 19.95);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, (from.y + to.y) / 2, {steps: 4});
    await page.mouse.move(to.x, to.y, {steps: 4});
    await page.mouse.up();
    const z = (await ramp(page))!;
    expect([z.height, z.slope!.high, z.slope!.rotation]).toEqual([0.02, 0.9, 0]);
    expect(Math.max(...z.polygon.map(p => p.y))).toBe(20);
    await expect(page.locator('sh-plan').getByText('7,1 %').first()).toBeVisible();
    await expect(page.locator('sh-inspector')).toContainText('Rampe');
    const rise = field(page, 'rise').locator('input');
    await rise.fill('10');
    await rise.press('Enter');
    const now = (await ramp(page))!;
    // both heights stay and so does the end at the garage
    expect([now.height, now.slope!.high]).toEqual([0.02, 0.9]);
    expect(Math.min(...now.polygon.map(p => p.y))).toBe(7.62);
    expect(Math.max(...now.polygon.map(p => p.y))).toBeCloseTo(7.62 + 8.8, 3);
    await field(page, 'slope').click();
    expect(await ramp(page)).toBeUndefined();
});
test('a drive that was drawn as a roof becomes a ramp with one click, and one undo brings it back', async ({page}) => {
    await load(page, 'old-drive');
    const count = (): Promise<[number, number]> => page.evaluate(() => { const {doc} = (window as unknown as W).sourhouse.editor.store; return [Object.keys(doc.roofs).length, Object.keys(doc.zones).length]; });
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.select([{kind: 'roof', id: 'drive'}]));
    await expect(page.locator('sh-inspector [data-hint="to-ramp"]')).toContainText('die 12 Stücke Erde');
    expect(await count()).toEqual([3, 13]);
    await field(page, 'to-ramp').click();
    expect(await count()).toEqual([2, 2]);
    await expect(field(page, 'high')).toBeVisible();
    await page.keyboard.press('Control+z');
    expect(await count()).toEqual([3, 13]);
});

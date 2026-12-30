// A wall that hangs: its lower edge in the panel, along the roof with one click, dashed on the plan.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {HomeDoc, Wall} from '../src/model/types.ts';

type W = Window & {sourhouse: {editor: Editor}};
const cheek = (page: Page): Promise<Wall> => page.evaluate(() => (window as unknown as W).sourhouse.editor.store.doc.walls['cheek-l']!);
/** is there one room that lies on both sides of the wall? */
const through = (page: Page): Promise<boolean> => page.evaluate(async () => {
    const {doc} = (window as unknown as W).sourhouse.editor.store;
    const {levelRooms} = await import(/* @vite-ignore */ `${location.origin}/src/geom/rooms.ts`) as typeof import('../src/geom/rooms.ts');
    const {left, right} = levelRooms(doc, doc.levels[1]!.id).sides.get('cheek-l')!;
    return left >= 0 && left === right;
});
const field = (page: Page, id: string) => page.locator(`sh-inspector [data-field="${id}"]`);
const dashed = (page: Page) => page.locator('sh-plan .wall-over');

test.use({locale: 'de-DE'});
test.beforeEach(async ({page}) => {
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse;
        const {houses} = await import(/* @vite-ignore */ `${location.origin}/dev/houses.ts`) as {houses: Record<string, () => HomeDoc>};
        editor.set({layout: '2d'});
        editor.setTool('select');
        editor.store.load(houses['bay']!());
        editor.store.setLevel(editor.store.doc.levels[1]!.id);
        editor.store.select([{kind: 'wall', id: 'cheek-l'}]);
    });
});

test('one click: the lower edge follows the roof, the passage goes, and undo brings it all back', async ({page}) => {
    expect(await through(page)).toBe(false);
    await expect(dashed(page)).toHaveCount(0);
    await field(page, 'hang-on-roof').click();
    expect(await cheek(page)).toMatchObject({base: 0.5111, baseB: 2.6102});
    await expect(dashed(page)).toHaveCount(1);
    expect(await through(page)).toBe(true);
    // it lies there now: nothing left to offer
    await expect(field(page, 'hang-on-roof')).toHaveCount(0);
    expect(await page.evaluate(() => Object.values((window as unknown as W).sourhouse.editor.store.doc.openings).filter(o => o.wallId === 'cheek-l').length)).toBe(0);
    await page.keyboard.press('Control+z');
    expect((await cheek(page)).base).toBeUndefined();
    expect(await through(page)).toBe(false);
});
test('typed into the panel, and back to the floor', async ({page}) => {
    const base = field(page, 'base').locator('input');
    await expect(page.locator('sh-inspector')).toContainText('Unterkante');
    await base.fill('1,2');
    await base.press('Enter');
    expect((await cheek(page)).base).toBe(1.2);
    await expect(dashed(page)).toHaveCount(1);
    await base.fill('0');
    await base.press('Enter');
    expect((await cheek(page)).base).toBeUndefined();
    await expect(dashed(page)).toHaveCount(0);
});

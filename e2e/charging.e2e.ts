// A wall box and a car: the cable goes in with a switch or a click on the plug, follows the car, and says by how much it is too short.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {Item} from '../src/model/types.ts';

type W = Window & {sourhouse: {editor: Editor}};
/** the end of the cable that is in the car, x and z; null: it hangs on the box */
const end = (page: Page): Promise<number[] | null> => page.evaluate(() => {
    const p = (window as unknown as W).sourhouse.editor.model!.parts.find(q => q.key === 'item:box:plug0:cable');
    return p ? [p.mesh.positions.at(-3)!, p.mesh.positions.at(-1)!] : null;
});
const change = (page: Page, id: string, to: Partial<Item>) => page.evaluate(([i, o]) => (window as unknown as W).sourhouse.editor.store.update('change', d => void Object.assign(d.items[i]!, o)), [id, to] as const);
const field = (page: Page, id: string) => page.locator(`sh-inspector [data-field="${id}"]`);
const hint = (page: Page) => page.locator('sh-inspector [data-hint=plug]');

test.use({locale: 'de-DE', viewport: {width: 1720, height: 950}});
test.beforeEach(async ({page}) => {
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(() => {
        const {editor} = (window as unknown as W).sourhouse, {store} = editor, levelId = store.levelId;
        editor.set({layout: 'split'});
        editor.setTool('select');
        store.update('yard', d => {
            for (const k of ['walls', 'items', 'openings', 'rooms', 'zones'] as const) d[k] = {};
            d.walls['w'] = {id: 'w', levelId, a: {x: -5, y: 0}, b: {x: 5, y: 0}, thickness: 0.3};
            d.items['box'] = {id: 'box', levelId, type: 'wallbox', x: 0, y: 0.26, elevation: 0.75, w: 0.32, d: 0.22, h: 0.75, rotation: 0};
            d.items['car'] = {id: 'car', levelId, type: 'car-electric-small', x: 0, y: 2.4, elevation: 0, w: 1.98, d: 4, h: 1.53, rotation: -90};
        });
        store.select([{kind: 'item', id: 'box'}]);
    });
});

test('switched on in the panel, the cable is in the car, follows it, and says when it is too short', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await expect(field(page, 'plugged')).toHaveAttribute('aria-checked', 'false');
    await field(page, 'plugged').click();
    await expect.poll(() => end(page)).not.toBeNull();
    await expect(field(page, 'plug-car')).toHaveText('Elektro-Kleinwagen');
    await expect(page.locator('sh-plan .cable')).toHaveCount(1);
    const before = (await end(page))!;

    await change(page, 'car', {x: 0.5});
    await expect.poll(async () => (await end(page))![0]! - before[0]!).toBeCloseTo(0.5, 2);

    // far away it hangs on the box again, and the way that is missing is drawn; the longer cable gets there
    await change(page, 'car', {x: -2.5});
    await expect(hint(page)).toContainText(/Das Kabel ist \d,\d\d\sm zu kurz für „Elektro-Kleinwagen“/);
    expect(await end(page)).toBeNull();
    await expect(page.locator('sh-plan')).toContainText('fehlen');
    await field(page, 'length').selectOption('7.5');
    await expect.poll(() => end(page)).not.toBeNull();
    await expect(hint(page)).toHaveCount(0);

    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.update('away', d => void delete d.items['car']));
    await expect(hint(page)).toContainText('Kein freies Auto mit Ladeanschluss in Reichweite');
    expect(errors).toEqual([]);
});

test('a click on the plug beside the box plugs in, on the plan and in 3D, and undo takes it back', async ({page}) => {
    const press = async (where: string) => {
        const at = page.locator(where);
        await expect(at).toHaveCount(1);
        // the camera may still be on its way
        let was = '', r = (await at.boundingBox())!;
        await expect.poll(async () => { const before = was; r = (await at.boundingBox())!; was = `${r.x.toFixed(1)} ${r.y.toFixed(1)}`; return was === before; }, {intervals: [150]}).toBe(true);
        await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
        await page.mouse.down();
        await page.mouse.up();
    };
    await press('sh-plan [data-handle="plug:0"]');
    await expect.poll(() => end(page)).not.toBeNull();
    await page.keyboard.press('Control+z');
    await expect.poll(() => end(page)).toBeNull();

    await page.evaluate(() => (window as unknown as W).sourhouse.editor.set({layout: '3d'}));
    await press('sh-view3d svg.overlay .handle.plug');
    await expect.poll(() => end(page)).not.toBeNull();
    await expect(field(page, 'plugged')).toHaveAttribute('aria-checked', 'true');
    await press('sh-view3d svg.overlay .handle.plug');
    await expect.poll(() => end(page)).toBeNull();
});

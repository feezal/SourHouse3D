// A stair in a plain rectangle: chosen from the forms, set down at a wall, its ends turned, its length typed and pulled.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {StairStrip} from '../src/geom/stairs.ts';

type W = Window & {sourhouse: {editor: Editor}};
const strip = (page: Page): Promise<StairStrip> => page.evaluate(async () => {
    const {stairStrip} = await import(/* @vite-ignore */ '/src/geom/stairs.ts' as string) as typeof import('../src/geom/stairs.ts');
    return stairStrip(Object.values((window as unknown as W).sourhouse.editor.store.doc.stairs)[0]!)!;
});
const box = (page: Page) => page.evaluate(async () => {
    const {stairLayoutOf} = await import(/* @vite-ignore */ '/src/geom/stairs.ts' as string) as typeof import('../src/geom/stairs.ts');
    const {doc} = (window as unknown as W).sourhouse.editor.store, o = stairLayoutOf(doc, Object.values(doc.stairs)[0]!).outline;
    return [Math.min(...o.map(p => p.x)), Math.min(...o.map(p => p.y)), Math.max(...o.map(p => p.x)), Math.max(...o.map(p => p.y))].map(v => Math.round(v * 1000) / 1000);
});
/** a point of the plan on the screen, once the plan has come to rest */
const on = (page: Page, x: number, y: number) => page.locator('sh-plan').evaluate(async (plan, p) => {
    const at = () => (plan as HTMLElementTagNameMap['sh-plan']).clientOf(p);
    let was = at();
    for (let rest = 0; rest < 5;) {
        await new Promise(requestAnimationFrame);
        const now = at();
        rest = Math.hypot(now.x - was.x, now.y - was.y) < 0.01 ? rest + 1 : 0;
        was = now;
    }
    return {x: was.x, y: was.y};
}, {x, y});

test('a stair with turned ends: placed, turned, typed and pulled', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse;
        const {emptyHome} = await import(/* @vite-ignore */ '/src/model/doc.ts' as string) as typeof import('../src/model/doc.ts');
        const {addHouseBlock} = await import(/* @vite-ignore */ '/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts');
        const doc = emptyHome();
        addHouseBlock(doc, {x: 0, y: 0, w: 10, h: 8}, {full: 2, knee: null});
        editor.set({layout: '2d'});
        editor.store.load(doc);
        editor.store.setLevel(doc.levels[0]!.id);
    });
    await page.locator('sh-tool-rail [data-tool=stair]').click();
    const kind = page.locator('sh-tool-rail [data-kind=stair-winder-ends]');
    await expect(kind).toContainText('Eingedreht');
    await expect(kind).toHaveAttribute('data-tip', 'Rechteckig, Stufen an Anfang und Ende gewendelt');
    await kind.click();
    const p = await on(page, 5, 0.7);
    await page.mouse.move(p.x, p.y, {steps: 4});
    await page.mouse.click(p.x, p.y);

    const panel = page.locator('sh-inspector'), end = (which: string, to: string) => panel.locator(`[data-field=stair-${which}] [data-end=${to}]`);
    await expect(end('bottom', 'right')).toHaveAttribute('aria-checked', 'true');
    const was = await box(page);
    expect(was[1]).toBeCloseTo(0.365, 3);
    for (const [b, t] of [['left', 'right'], ['left', 'straight'], ['straight', 'straight'], ['straight', 'left'], ['right', 'left'], ['right', 'right']] as const) {
        await end('bottom', b).click();
        await end('top', t).click();
        expect(await strip(page)).toMatchObject({bottom: b, top: t});
        expect(await box(page)).toEqual(was);
    }
    // mirrored, by the panel or by its key, it is climbed from the other side of the same rectangle
    await panel.locator('[data-field=mirror]').click();
    expect(await strip(page)).toMatchObject({bottom: 'left', top: 'left'});
    expect(await box(page)).toEqual(was);
    await page.keyboard.press('f');
    expect(await strip(page)).toMatchObject({bottom: 'right', top: 'right'});
    expect(await box(page)).toEqual(was);

    // the length stands at the stair: click, type, Enter
    const text = page.locator('sh-plan [data-handle="m:length"]');
    await expect(text).toHaveText('4,70 m');
    await on(page, 5, 1);
    const at = (await text.boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.keyboard.type('4,235');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await strip(page)).length).toBe(4.235);
    expect((await strip(page)).width).toBe(0.95);

    // and it is pulled at its side; the one at the wall stays
    const b = await box(page), from = await on(page, (b[0]! + b[2]!) / 2, b[3]!), to = await on(page, (b[0]! + b[2]!) / 2, b[3]! + 0.2);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, {steps: 5});
    await page.mouse.up();
    const now = await strip(page);
    expect(now.width).toBeGreaterThan(1.05);
    expect(now.length).toBe(4.235);
    expect((await box(page))[1]).toBeCloseTo(0.365, 3);
    // in the 3D view it is the same panel
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.set({layout: '3d'}));
    await end('top', 'left').click();
    expect(await strip(page)).toMatchObject({bottom: 'right', top: 'left', length: 4.235});
    expect(errors).toEqual([]);
});

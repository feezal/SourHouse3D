// Bent outlines: a path in a few clicks that swings by itself and opens at a door, its edging, a round raised bed, corners rounded and sides bent by hand.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';

type W = Window & {sourhouse: {editor: Editor}};
const zones = (page: Page) => page.evaluate(() => Object.values((window as unknown as W).sourhouse.editor.store.doc.zones));
const spot = (page: Page, x: number, y: number): Promise<{x: number; y: number}> => page.locator('sh-plan').evaluate((e, p) => {
    const r = e.getBoundingClientRect(), v = (e as HTMLElementTagNameMap['sh-plan']).viewport;
    return {x: r.x + (p.x - v.x) * v.scale, y: r.y + (p.y - v.y) * v.scale};
}, {x, y});
const start = async (page: Page, metres: number, phone = false): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => !!(window as unknown as W).sourhouse);
    if (phone) await page.locator('[data-tab="2d"]').click();
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse, {addRectangle} = await import(/* @vite-ignore */ `${location.origin}/src/model/commands/index.ts`) as typeof import('../src/model/commands/index.ts');
        editor.set({layout: '2d', showGrid: false, snap: false});
        editor.store.update('house', d => {
            addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 6, h: 5});
            const w = Object.values(d.walls).find(x => Math.min(x.a.y, x.b.y) > 4)!;
            d.openings['door'] = {id: 'door', wallId: w.id, kind: 'door', type: 'door-front', pos: 3, width: 1, height: 2.1, sill: 0};
        });
    });
    await expect.poll(async () => {
        const was = await spot(page, 0, 12);
        await page.locator('sh-plan').evaluate((e, m) => {
            const plan = e as HTMLElementTagNameMap['sh-plan'], r = plan.getBoundingClientRect(), scale = r.height / m;
            plan.setViewport({x: 3 - r.width / 2 / scale, y: 2, scale});
        }, metres);
        return Math.abs((await spot(page, 0, 12)).y - was.y);
    }, {intervals: [300]}).toBeLessThan(0.01);
    return errors;
};
const tool = (page: Page, id: string, options: Record<string, unknown>): Promise<void> => page.evaluate(([i, o]) => (window as unknown as W).sourhouse.editor.setTool(i as string, o), [id, options] as const);
const click = async (page: Page, x: number, y: number): Promise<void> => { const p = await spot(page, x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); };
const pull = async (page: Page, a: [number, number], b: [number, number]): Promise<void> => {
    const p = await spot(page, ...a), q = await spot(page, ...b);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move((p.x + q.x) / 2, (p.y + q.y) / 2, {steps: 4});
    await page.mouse.move(q.x, q.y, {steps: 4});
    await page.mouse.up();
};

test.use({locale: 'de-DE'});

test('a path swings from the door through two bends, gets setts beside it, and its width is typed', async ({page}) => {
    const errors = await start(page, 16);
    await tool(page, 'path', {kind: 'paving'});
    await click(page, 3, 5.2);
    await click(page, 3, 9);
    await click(page, 6, 11);
    await click(page, 6, 15);
    await page.keyboard.press('Enter');
    let [z] = await zones(page);
    expect(z!.shape).toMatchObject({kind: 'path', width: 1.2, start: 1.4});
    expect(z!.shape!.nodes).toHaveLength(4);
    expect(z!.shape!.nodes[1]!.radius).toBe(1.5);
    expect(z!.polygon.length).toBeGreaterThan(20);
    await page.locator('sh-inspector [data-field="edging"]').selectOption({label: 'Pflasterzeile'});
    [z] = await zones(page);
    expect(z).toMatchObject({edging: 'setts', border: {width: 0.11}});
    // one click on the number, typed, done
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse, {measuresOf} = await import(/* @vite-ignore */ `${location.origin}/src/model/commands/index.ts`) as typeof import('../src/model/commands/index.ts');
        const ref = editor.store.selection[0]!, all = measuresOf(editor.store.doc, ref);
        editor.store.update('w', d => all.find(m => m.id === 'width')!.set(d, 1.5));
        editor.store.update('r', d => measuresOf(editor.store.doc, ref).find(m => m.id === 'radius-1')!.set(d, 2));
    });
    [z] = await zones(page);
    expect(z!.shape).toMatchObject({width: 1.5});
    expect(z!.shape!.nodes[1]!.radius).toBe(2);
    expect(errors).toEqual([]);
});

test('a side is bent, a corner is rounded by a double click, and one undo each takes it back', async ({page}) => {
    const errors = await start(page, 16);
    await tool(page, 'zone', {kind: 'lawn'});
    await pull(page, [-3, 8], [5, 13]);
    let [z] = await zones(page);
    const at = z!.polygon, right = Math.max(...at.map(p => p.x)), top = Math.min(...at.map(p => p.y)), low = Math.max(...at.map(p => p.y)), left = Math.min(...at.map(p => p.x));
    const i = at.findIndex((p, k) => p.y === low && at[(k + 1) % 4]!.y === low), a = at[i]!, b = at[(i + 1) % 4]!, x = a.x + (b.x - a.x) * 0.72;
    await pull(page, [x, low], [x, low + 1]);
    [z] = await zones(page);
    expect(Math.abs(z!.shape!.nodes[i]!.bulge!)).toBeCloseTo(1, 0);
    expect(Math.max(...z!.polygon.map(p => p.y))).toBeGreaterThan(low + 0.8);
    // the plan makes room for the inspector
    let c = await spot(page, right, top);
    await expect.poll(async () => { const was = c; c = await spot(page, right, top); return Math.hypot(c.x - was.x, c.y - was.y); }, {intervals: [300]}).toBeLessThan(0.01);
    await page.mouse.dblclick(c.x, c.y);
    await expect.poll(async () => (await zones(page))[0]!.shape!.nodes.filter(n => n.radius).length).toBe(1);
    [z] = await zones(page);
    expect(z!.polygon.some(p => Math.hypot(p.x - right, p.y - top) < 0.1)).toBe(false);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    [z] = await zones(page);
    expect(z!.shape).toBeUndefined();
    expect(Math.min(...z!.polygon.map(p => p.x))).toBe(left);
    expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 780}});
    test('a round raised bed is drawn and built of another thing', async ({page}) => {
        const errors = await start(page, 22, true);
        await tool(page, 'zone', {kind: 'flowerbed', raised: true, form: 'round'});
        await pull(page, [1, 9], [4, 12]);
        const [z] = await zones(page);
        expect(z).toMatchObject({raised: true, edging: 'boards', height: 0.45});
        expect(z!.shape!.nodes.every(n => n.radius! > 1)).toBe(true);
        await page.evaluate(() => (window as unknown as W).sourhouse.editor.set({layout: '3d'}));
        await expect.poll(() => page.evaluate(async () => {
            const {HouseBuilder} = await import(/* @vite-ignore */ `${location.origin}/src/build/house.ts`) as typeof import('../src/build/house.ts');
            return new HouseBuilder().build((window as unknown as W).sourhouse.editor.store.doc).parts.filter(p => p.ref.kind === 'zone' && p.ref.part === 'border').length;
        })).toBe(2);
        expect(errors).toEqual([]);
    });
});

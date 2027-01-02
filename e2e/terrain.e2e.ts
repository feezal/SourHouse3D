// The heights of the ground: set on the plan, sloped as a whole, pulled in 3D, walked down, and undone.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';

type W = Window & {sourhouse: {editor: Editor}};
const doc = (page: Page) => page.evaluate(() => { const {doc: d} = (window as unknown as W).sourhouse.editor.store; return {spots: Object.values(d.spots), items: Object.values(d.items), lines: Object.values(d.landlines)}; });
/** the height of the ground as it is asked everywhere */
const at = (page: Page, x: number, y: number): Promise<number> => page.evaluate(async p => {
    const {groundHeight} = await import(/* @vite-ignore */ `${location.origin}/src/geom/terrain.ts`) as typeof import('../src/geom/terrain.ts');
    return groundHeight((window as unknown as W).sourhouse.editor.store.doc, p);
}, {x, y});
const spot = (page: Page, x: number, y: number): Promise<{x: number; y: number}> => page.locator('sh-plan').evaluate((e, p) => {
    const r = e.getBoundingClientRect(), v = (e as HTMLElementTagNameMap['sh-plan']).viewport;
    return {x: r.x + (p.x - v.x) * v.scale, y: r.y + (p.y - v.y) * v.scale};
}, {x, y});
const tool = (page: Page, mode: string): Promise<void> => page.evaluate(m => (window as unknown as W).sourhouse.editor.setTool('terrain', {mode: m}), mode);
const start = async (page: Page): Promise<string[]> => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse, {addRectangle} = await import(/* @vite-ignore */ `${location.origin}/src/model/commands/index.ts`) as typeof import('../src/model/commands/index.ts');
        editor.set({layout: '2d', showGrid: false, snap: false});
        editor.store.update('house', d => void addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8}));
        const {levelId} = editor.store;
        editor.store.update('garden', d => {
            d.barriers['f'] = {id: 'f', levelId, kind: 'fence', points: [{x: -3, y: 16}, {x: 11, y: 16}], height: 1, elevation: d.site.groundElevation, style: 'boards', finish: {material: 'wood', color: '#a0703f'}} as never;
            d.items['t'] = {id: 't', levelId, type: 'tree', x: 4, y: 14, elevation: d.site.groundElevation, rotation: 0, w: 2, d: 2, h: 4};
        });
    });
    await expect.poll(async () => {
        const was = await spot(page, 0, 20);
        await page.locator('sh-plan').evaluate(e => {
            const plan = e as HTMLElementTagNameMap['sh-plan'], r = plan.getBoundingClientRect(), scale = r.height / 30;
            plan.setViewport({x: 4 - r.width / 2 / scale, y: -6, scale});
        });
        return Math.abs((await spot(page, 0, 20)).y - was.y);
    }, {intervals: [300]}).toBeLessThan(0.01);
    return errors;
};
const click = async (page: Page, x: number, y: number): Promise<void> => { const p = await spot(page, x, y); await page.mouse.move(p.x, p.y); await page.mouse.click(p.x, p.y); };

test.use({locale: 'de-DE'});

test('a height is clicked and typed, tree and fence go along, one undo takes it back', async ({page}) => {
    const errors = await start(page);
    await tool(page, 'spot');
    await click(page, 4, 14);
    expect((await doc(page)).spots).toHaveLength(1);
    await page.keyboard.type('-1,20');
    await page.keyboard.press('Enter');
    const now = await doc(page);
    expect(now.spots[0]).toMatchObject({z: -1.2, from: 'estimated'});
    expect(await at(page, now.spots[0]!.at.x, now.spots[0]!.at.y)).toBeCloseTo(-1.2, 6);
    expect(now.items[0]!.elevation).toBeLessThan(-1.1);
    await expect(page.locator('sh-plan').getByText('−1,20').or(page.locator('sh-plan').getByText('-1,20')).first()).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    const back = await doc(page);
    expect(back.spots).toHaveLength(0);
    expect(back.items[0]!.elevation).toBe(-0.15);
    expect(errors).toEqual([]);
});

test('the plot is sloped in one pull, and one walks down it', async ({page}) => {
    test.setTimeout(60_000);
    const errors = await start(page);
    await tool(page, 'tilt');
    const a = await spot(page, 4, 9), b = await spot(page, 4, 19);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, (a.y + b.y) / 2, {steps: 3});
    await page.mouse.move(b.x, b.y, {steps: 3});
    await page.mouse.up();
    expect((await doc(page)).spots).toHaveLength(4);
    // five per cent over ten metres, unless somebody types something else
    expect(await at(page, 4, 19)).toBeCloseTo(-0.65, 2);
    await page.evaluate(() => { const {editor} = (window as unknown as W).sourhouse; editor.setTool('select'); editor.set({layout: '3d'}); editor.walk({p: {x: 4, y: 10}}); });
    const eye = (): Promise<{y: number; z: number}> => page.locator('sh-view3d').evaluate(v => { const {position: p} = (v as unknown as {rig: {position: {y: number; z: number}}}).rig; return {y: p.y, z: p.z}; });
    await page.waitForTimeout(1500);
    const top = await eye();
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.eye?.steer?.({p: {x: 6, y: 18}}));
    await page.waitForTimeout(800);
    const low = await eye();
    expect(low.z).toBeGreaterThan(top.z + 4);
    expect(top.y - low.y).toBeGreaterThan(0.25);
    expect(errors).toEqual([]);
});

test('a contour line by clicks, and its panel says where the height is from', async ({page}) => {
    const errors = await start(page);
    await tool(page, 'contour');
    await click(page, -2, 18);
    await page.keyboard.type('-0,8');
    await page.keyboard.press('Enter');
    await click(page, 4, 19);
    await click(page, 10, 18);
    await page.keyboard.press('Enter');
    const [line] = (await doc(page)).lines;
    expect(line!.points.map(p => p.z)).toEqual([-0.8, -0.8, -0.8]);
    await page.evaluate(id => { const {editor} = (window as unknown as W).sourhouse; editor.setTool('select'); editor.store.select([{kind: 'landline', id}]); }, line!.id);
    await expect(page.locator('sh-inspector')).toContainText('Höhenlinie');
    await page.locator('sh-inspector').getByText('Gemessen').click();
    expect((await doc(page)).lines[0]!.from).toBe('measured');
    expect(errors).toEqual([]);
});

test('walls hold the terrace, steps lead up to it, and both go along when it gets another height', async ({page}) => {
    test.setTimeout(60_000);
    const errors = await start(page);
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse, m = await import(/* @vite-ignore */ `${location.origin}/src/model/commands/index.ts`) as typeof import('../src/model/commands/index.ts'), {levelId} = editor.store;
        editor.store.update('slope', d => {
            d.items = {}; d.barriers = {};
            for (const s of m.slopedPlot(d, {x: 4, y: 9}, {x: 4, y: 21}, 2.4)) m.addSpot(d, s.at, s.z);
            d.zones['t'] = {id: 't', levelId, kind: 'paving', polygon: [{x: 2, y: 11}, {x: 6, y: 11}, {x: 6, y: 14}, {x: 2, y: 14}], height: -0.4, finish: {material: 'paving-slabs'}};
        });
        editor.store.select([{kind: 'zone', id: 't'}]);
    });
    const panel = page.locator('sh-inspector');
    await panel.getByRole('button', {name: 'Mit Mauer halten'}).click();
    expect((await page.evaluate(() => Object.values((window as unknown as W).sourhouse.editor.store.doc.barriers).map(b => b.kind))).every(k => k === 'wall')).toBe(true);
    await expect(panel).toContainText('Trockenmauer');
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.setTool('steps'));
    await click(page, 4, 16.5);
    await click(page, 4, 14);
    const facts = () => page.evaluate(async () => {
        const {stairLayoutOf} = await import(/* @vite-ignore */ `${location.origin}/src/geom/stairs.ts`) as typeof import('../src/geom/stairs.ts'), {doc: d} = (window as unknown as W).sourhouse.editor.store, l = stairLayoutOf(d, Object.values(d.stairs)[0]!);
        return {rise: l.rise, steps: l.facts.steps, top: l.base! + l.rise};
    });
    const was = await facts();
    expect(was.top).toBeCloseTo(-0.55, 3);
    await expect(panel).toContainText('Blockstufen');
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.select([{kind: 'zone', id: 't'}]));
    const high = panel.getByLabel('Höhe ab ±0,00');
    await high.fill('-0,10');
    await high.press('Enter');
    const now = await facts();
    expect(now.top).toBeCloseTo(-0.1, 3);
    expect(now.rise).toBeCloseTo(was.rise + 0.45, 3);
    // up the steps in 3D: from below onto the terrace
    await page.evaluate(() => { const {editor} = (window as unknown as W).sourhouse; editor.setTool('select'); editor.set({layout: '3d'}); editor.walk({p: {x: 4, y: 18}}); });
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.eye?.steer?.({yaw: 0}));
    await page.waitForTimeout(1500);
    const eye = (): Promise<{y: number; z: number}> => page.locator('sh-view3d').evaluate(v => { const {position: p} = (v as unknown as {rig: {position: {y: number; z: number}}}).rig; return {y: p.y, z: p.z}; });
    const low = await eye();
    await page.locator('sh-view3d').focus();
    await page.keyboard.down('w');
    await expect.poll(async () => (await eye()).z, {timeout: 15_000}).toBeLessThan(13);
    await page.keyboard.up('w');
    expect((await eye()).y - low.y).toBeGreaterThan(0.9);
    expect(errors).toEqual([]);
});

test('a terrace lies level in the slope; its height and its bank are typed', async ({page}) => {
    const errors = await start(page);
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse, m = await import(/* @vite-ignore */ `${location.origin}/src/model/commands/index.ts`) as typeof import('../src/model/commands/index.ts');
        editor.store.update('slope', d => { d.items = {}; d.barriers = {}; for (const s of m.slopedPlot(d, {x: 4, y: 9}, {x: 4, y: 21}, 2)) m.addSpot(d, s.at, s.z); });
        editor.setTool('zone', {kind: 'paving'});
    });
    const a = await spot(page, 2, 12), b = await spot(page, 6, 15);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 3});
    await page.mouse.move(b.x, b.y, {steps: 3});
    await page.mouse.up();
    const zone = () => page.evaluate(() => Object.values((window as unknown as W).sourhouse.editor.store.doc.zones).at(-1)!);
    await expect.poll(async () => (await zone())?.polygon.length).toBe(4);
    const z = await zone();
    await page.evaluate(id => { const {editor} = (window as unknown as W).sourhouse; editor.setTool('select'); editor.store.select([{kind: 'zone', id}]); }, z.id);
    const panel = page.locator('sh-inspector');
    await expect(panel).toContainText('Liegt eben');
    const high = panel.getByLabel('Höhe ab ±0,00');
    await high.fill('-0,50');
    await high.press('Enter');
    const bank = panel.getByLabel('Böschung 1 :');
    await bank.fill('3');
    await bank.press('Enter');
    expect(await zone()).toMatchObject({bank: 3, height: -0.35});
    // level under it, and a third as steep as it is wide beside it
    expect(await at(page, 2.5, 12.5)).toBeCloseTo(await at(page, 5.5, 14.5), 6);
    const edge = await at(page, 4, 15.3), out = await at(page, 4, 16.2);
    expect(edge - out).toBeCloseTo(0.3, 2);
    await panel.locator('select').first().selectOption({label: 'Folgt dem Gelände'});
    expect((await zone()).lie).toBe('follow');
    expect(errors).toEqual([]);
});

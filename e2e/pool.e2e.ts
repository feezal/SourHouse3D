import {expect, test, type Page} from '@playwright/test';

// Pool and growing: skimmer and inlet go into the edge of the pool by themselves, a pump to the bottom of its tank and along with it.
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`});
};
const LAWN = -0.15;
async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, get = (path: string) => import(/* @vite-ignore */ path) as Promise<Record<string, unknown>>;
        const [{emptyHome}, {addHouseBlock}, {ZONE_DEFAULTS}] = [await get('/src/model/doc.ts'), await get('/src/model/commands/index.ts'), await get('/src/geom/outside.ts')];
        const doc = (emptyHome as (name: string) => typeof editor.store.doc)('Garten'), levelId = doc.levels[0]!.id;
        (addHouseBlock as (...a: unknown[]) => void)(doc, {x: 0, y: 0, w: 8, h: 4}, {full: 1, knee: null, roof: 'none'});
        doc.zones['pool'] = {id: 'pool', levelId, kind: 'pool', polygon: [{x: 0, y: 7}, {x: 6, y: 7}, {x: 6, y: 10}, {x: 0, y: 10}], ...structuredClone((ZONE_DEFAULTS as Record<string, object>)['pool'])} as never;
        editor.store.load(doc);
        editor.set({layout: '2d', quality: 'low'} as never);
    });
    await expect(page.locator('sh-plan .p .wall-line').first()).toBeAttached();
    await page.locator('sh-plan').evaluate(v => (v as HTMLElement & {setViewport(v: object): void}).setViewport({x: -3, y: 4, scale: 80}));
    return errors;
}
const at = (page: Page, p: {x: number; y: number}) => page.locator('sh-plan').evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), p);
const where = (page: Page, type: string) => page.evaluate(type => { const i = Object.values(window.sourhouse.editor.store.doc.items).find(i => i.type === type)!; return {id: i.id, x: i.x, y: i.y, elevation: i.elevation, rotation: i.rotation}; }, type);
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
    return where(page, type);
}
async function drag(page: Page, from: {x: number; y: number}, to: {x: number; y: number}): Promise<void> {
    const [a, b] = [await at(page, from), await at(page, to)];
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 4});
    await page.mouse.move(b.x, b.y, {steps: 4});
    await page.mouse.up();
}

test('skimmer and inlet go into the edge of the pool, also when they are dragged to another side', async ({page}) => {
    const errors = await start(page), skimmer = await drop(page, 'pool-skimmer', 2, 7.3);
    // the basin begins half a rim within the edge; the front stands 3 cm out of it
    expect(skimmer.y).toBeCloseTo(7.205 - 0.125, 3);
    expect(skimmer.rotation).toBeCloseTo(0);
    expect(skimmer.elevation + 0.3).toBeCloseTo(LAWN + 0.034, 3);
    const inlet = await drop(page, 'pool-inlet', 4, 7.1);
    expect(inlet.elevation + 0.03).toBeCloseTo(LAWN - 0.4, 3);
    await drag(page, skimmer, {x: 5.8, y: 8.5});
    await expect.poll(async () => (await where(page, 'pool-skimmer')).rotation).toBeCloseTo(90);
    expect((await where(page, 'pool-skimmer')).x).toBeCloseTo(6 - 0.205 + 0.125, 3);
    await shot(page, 'pool-edge');
    // far from the water it stands in the lawn like everything that is let in
    await drag(page, await where(page, 'pool-skimmer'), {x: 8.5, y: 8.5});
    await expect.poll(async () => (await where(page, 'pool-skimmer')).elevation).toBeCloseTo(LAWN - 0.296, 3);
    expect(errors).toEqual([]);
});

test('a submersible pump goes to the bottom of the tank and along with it', async ({page}) => {
    const errors = await start(page), tank = await drop(page, 'nutrient-tank', 2, 5.5);
    const pump = await drop(page, 'submersible-pump', tank.x + 0.27, tank.y);
    expect(pump.elevation).toBeCloseTo(tank.elevation + 0.004, 3);
    expect(Math.abs(pump.x - tank.x)).toBeLessThan(0.25);
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await drag(page, {x: tank.x - 0.2, y: tank.y + 0.1}, {x: tank.x + 1.8, y: tank.y + 0.1});
    await expect.poll(async () => (await where(page, 'nutrient-tank')).x).toBeGreaterThan(tank.x + 1);
    const [t, p] = [await where(page, 'nutrient-tank'), await where(page, 'submersible-pump')];
    expect([p.x - t.x, p.y - t.y, p.elevation - t.elevation].map(v => Math.round(v * 1e3))).toEqual([pump.x - tank.x, pump.y - tank.y, 0.004].map(v => Math.round(v * 1e3)));
    // taken out of it, the pump stands on the ground
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await drag(page, p, {x: p.x + 2, y: p.y});
    await expect.poll(async () => (await where(page, 'submersible-pump')).elevation).toBeCloseTo(LAWN, 3);
    expect(errors).toEqual([]);
});

test('skimmer and inlet stay in the edge when the pool is moved and made longer, one step back each', async ({page}) => {
    const errors = await start(page), skimmer = await drop(page, 'pool-skimmer', 2, 7.1), inlet = await drop(page, 'pool-inlet', 5.8, 9.4);
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'zone', id: 'pool'}]));
    // by its middle
    await drag(page, {x: 3, y: 8.2}, {x: 4, y: 9.2});
    const corner = () => page.evaluate(() => { const [p] = window.sourhouse.editor.store.doc.zones['pool']!.polygon; return {x: p!.x, y: p!.y}; });
    await expect.poll(async () => (await corner()).x).toBeGreaterThan(0.5);
    const by = await corner(), moved = await where(page, 'pool-skimmer');
    expect([moved.x - skimmer.x, moved.y - skimmer.y]).toEqual([expect.closeTo(by.x, 3), expect.closeTo(by.y - 7, 3)]);
    expect((await where(page, 'pool-inlet')).y - inlet.y).toBeCloseTo(by.y - 7, 3);
    await shot(page, 'pool-moved');
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await where(page, 'pool-skimmer')).toEqual(skimmer);
    expect(await corner()).toEqual({x: 0, y: 7});
    // its right edge further out: the inlet goes with it, the skimmer stays
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'zone', id: 'pool'}]));
    await drag(page, {x: 6, y: 8.5}, {x: 7, y: 8.5});
    await expect.poll(async () => (await where(page, 'pool-inlet')).x).toBeGreaterThan(inlet.x + 0.5);
    expect(await where(page, 'pool-skimmer')).toEqual(skimmer);
    const wide = await page.evaluate(() => Math.max(...window.sourhouse.editor.store.doc.zones['pool']!.polygon.map(p => p.x)));
    expect((await where(page, 'pool-inlet')).x - inlet.x).toBeCloseTo(wide - 6, 3);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await where(page, 'pool-inlet')).toEqual(inlet);
    expect(errors).toEqual([]);
});

test('a pool that stands on the lawn takes them into its wall and along with it', async ({page}) => {
    const errors = await start(page), basin = await drop(page, 'pool-above-ground', 9, 8.5);
    expect(basin.elevation).toBeCloseTo(LAWN, 3);
    const skimmer = await drop(page, 'pool-skimmer', basin.x - 1.8, basin.y);
    // the mouth is at its water, the front stands in it
    expect(skimmer.elevation + 0.3).toBeCloseTo(LAWN + 0.9 - 0.12 + 0.134, 3);
    expect(skimmer.x).toBeCloseTo(basin.x - 1.83 + 0.045 + 0.03 - 0.125, 2);
    await shot(page, 'pool-above-ground');
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await drag(page, {x: basin.x + 0.4, y: basin.y + 0.5}, {x: basin.x + 1.4, y: basin.y + 0.9});
    await expect.poll(async () => (await where(page, 'pool-above-ground')).x).toBeGreaterThan(basin.x + 0.5);
    const [b, s] = [await where(page, 'pool-above-ground'), await where(page, 'pool-skimmer')];
    expect([s.x - b.x, s.y - b.y]).toEqual([expect.closeTo(skimmer.x - basin.x, 3), expect.closeTo(skimmer.y - basin.y, 3)]);
    expect(errors).toEqual([]);
});

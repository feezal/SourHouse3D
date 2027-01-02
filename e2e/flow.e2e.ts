import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

// The flow view in motion: what is open runs, what is shut says so, nothing is drawn while nothing runs, and who wants calm gets arrows.
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page, layout: '2d' | '3d', tapOpen: boolean): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async ({layout, tapOpen}) => {
        const {editor} = window.sourhouse, {installationsHouse} = await import(/* @vite-ignore */ '/dev/installations-house.ts' as string) as {installationsHouse(): typeof editor.store.doc};
        const doc = installationsHouse();
        doc.items['tap']!.params = {open: tapOpen};
        doc.items['tap']!.name = 'Gartenhahn';
        editor.store.load(doc);
        editor.store.setLevel(editor.store.doc.levels.find(l => l.elevation === 0)!.id);
        editor.set({layout, quality: 'low', flow: 'garden'} as never);
    }, {layout, tapOpen});
    if (layout === '2d') {
        await expect(page.locator('sh-plan .p .wall-line').first()).toBeAttached();
        await page.locator('sh-plan').evaluate(v => (v as HTMLElement & {setViewport(v: object): void}).setViewport({x: -3, y: 7, scale: 60}));
    } else await stands(page, 1000);
    return errors;
}
const tapIsOpen = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc.items['tap']!.params!['open']);
const dashes = (page: Page) => page.locator('sh-plan').evaluate(v => [...v.shadowRoot!.querySelectorAll('.run.head')].map(p => getComputedStyle(p).strokeDashoffset).join());
/** how many pictures the page asks for in two seconds */
const frames = (page: Page) => page.evaluate(async () => {
    const own = window.requestAnimationFrame.bind(window);
    let n = 0;
    window.requestAnimationFrame = f => { n++; return own(f); };
    await new Promise(r => setTimeout(r, 2000));
    window.requestAnimationFrame = own;
    return n;
});

test('a shut tap says why nothing runs; a click on it lets the water through hose and sprinklers, and the page rests without it', async ({page}) => {
    const errors = await start(page, '2d', false), line = page.locator('sh-flow-line'), rain = page.locator('sh-plan .rain');
    await expect(line).toContainText('wie gezeichnet');
    await expect(line).toContainText('„Gartenhahn“ ist zu');
    await expect(rain).toHaveCount(0);
    await page.waitForTimeout(600);
    expect(await frames(page)).toBeLessThan(3);
    await shot(page, 'flow-shut');

    // the thing itself is the switch
    const p = await page.locator('sh-plan').evaluate(v => { const {x, y} = window.sourhouse.editor.store.doc.items['tap']!; return (v as HTMLElement & {clientOf(p: object): {x: number; y: number}}).clientOf({x, y}); });
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.up();
    expect(await tapIsOpen(page)).toBe(true);
    await expect(line).not.toContainText('ist zu');
    await expect(rain.first()).toBeAttached();
    const before = await dashes(page);
    await expect.poll(() => dashes(page)).not.toBe(before);
    const moving = await frames(page);
    expect(moving).toBeGreaterThan(8);
    expect(moving).toBeLessThan(50);
    await shot(page, 'flow-open');

    // another valve, another zone
    const rains = () => page.evaluate(async () => {
        const {flowOf} = await import(/* @vite-ignore */ '/src/geom/flow.ts' as string) as {flowOf(d: unknown): {takes: Set<string>}};
        return [...flowOf(window.sourhouse.editor.store.doc).takes].filter(id => ['popup', 'impact', 'oscillating'].includes(id)).sort();
    });
    expect(await rains()).toEqual(['impact', 'popup']);
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'item', id: 'valve-box'}]));
    const panel = page.locator('sh-inspector');
    await panel.locator('[data-section=gates] [data-field=open3]').click();
    await panel.locator('[data-section=gates] [data-field=open1]').click();
    expect(await rains()).toEqual(['impact', 'oscillating']);

    // what hangs on it, each one click away
    const hangs = panel.locator('[data-section=hangs]');
    await expect(hangs.locator('[data-how=from] .room')).toHaveText(['Gartenhahn']);
    await expect(hangs.locator('[data-how=to] .room')).toHaveCount(3);
    await hangs.locator('[data-how=from] .room').click();
    expect(await page.evaluate(() => window.sourhouse.editor.store.selection.map(s => s.id))).toEqual(['tap']);
    expect(errors).toEqual([]);
});

test('the line above the drawing opens what is shut', async ({page}) => {
    const errors = await start(page, '2d', false);
    await page.locator('sh-flow-line #flow-open').click();
    expect(await tapIsOpen(page)).toBe(true);
    await expect(page.locator('sh-flow-line #flow-open')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('in 3D the water moves over a house that is not drawn again, and everything rests when the tap is shut', async ({page}) => {
    const errors = await start(page, '3d', true), view = page.locator('sh-view3d');
    const state = () => view.evaluate((v: HTMLElementTagNameMap['sh-view3d']) => ({...v.streams, pictures: v.drawn.runs}));
    await expect.poll(async () => (await state()).moves).toBe(true);
    const first = await state();
    expect(first.drops).toBeGreaterThan(200);
    expect(first.drops).toBeLessThanOrEqual(2000);
    await expect.poll(async () => (await state()).pictures).toBeGreaterThan(first.pictures + 3);
    const clip = {x: 200, y: 120, width: 700, height: 500}, one = await page.screenshot({clip});
    await page.waitForTimeout(400);
    expect((await page.screenshot({clip})).equals(one)).toBe(false);
    await shot(page, 'flow-3d');
    await page.evaluate(() => window.sourhouse.editor.store.update('zu', d => { d.items['tap']!.params = {open: false}; }));
    await expect.poll(async () => (await state()).moves).toBe(false);
    await page.waitForTimeout(1500);
    expect(await frames(page)).toBeLessThan(3);
    expect(errors).toEqual([]);
});

test.describe('who wants less to move', () => {
    test.use({contextOptions: {reducedMotion: 'reduce'}});
    test('sees arrows and still water', async ({page}) => {
        const errors = await start(page, '2d', true);
        await expect(page.locator('sh-plan .arrows path').first()).toBeAttached();
        await expect(page.locator('sh-plan .rain').first()).toBeHidden();
        await page.waitForTimeout(600);
        expect(await frames(page)).toBeLessThan(3);
        await shot(page, 'flow-calm');
        await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'} as never));
        await stands(page, 1000);
        const facts = await page.locator('sh-view3d').evaluate((v: HTMLElementTagNameMap['sh-view3d']) => v.streams);
        expect(facts).toMatchObject({moves: false, drops: 0, veils: 2});
        await page.waitForTimeout(1500);
        expect(await frames(page)).toBeLessThan(3);
        expect(errors).toEqual([]);
    });
});

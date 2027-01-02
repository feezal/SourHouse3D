// Ventilation: a unit from the catalogue's group, ducts from the line tool between its spigots and the valves in the ceiling, and the view in
// which only they stand out.
import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    await stands(page, 1200);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => {
        const {editor} = window.sourhouse;
        const {emptyHome} = await import(/* @vite-ignore */ '/src/model/doc.ts' as string) as typeof import('../src/model/doc.ts');
        const {addHouseBlock} = await import(/* @vite-ignore */ '/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts');
        const {itemType} = await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as typeof import('../src/catalog/index.ts');
        const doc = emptyHome('Lüftung'), levelId = doc.levels[0]!.id;
        addHouseBlock(doc, {x: 0, y: 0, w: 8, h: 6}, {full: 1, knee: null, roof: 'none'});
        const put = (id: string, type: string, x: number, y: number, elevation: number, more = {}) => { doc.items[id] = {id, levelId, type, x, y, rotation: 0, elevation, ...itemType(type)!.size, ...more}; };
        put('unit', 'ventilation-unit', 2, 0.365 + 0.225, 1.2);
        put('bath', 'air-valve', 2.5, 4.5, doc.levels[0]!.height - 0.04, {params: {kind: 'extract'}});
        put('bedroom', 'air-valve', 6.5, 3, doc.levels[0]!.height - 0.04);
        editor.store.load(doc);
        editor.setTool('select');
        editor.set({layout: '2d', camera: 'orbit', levels: 'current', showRoof: false, quality: 'low'});
    });
    return errors;
}

test('two ducts are drawn from the unit to two valves, hang at them, and stand out in the view of the ventilation', async ({page}) => {
    const errors = await start(page), plan = page.locator('sh-plan'), rail = page.locator('sh-tool-rail');
    const at = (x: number, y: number) => plan.evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
    const click = async (x: number, y: number) => {
        const p = await at(x, y);
        await page.mouse.move(p.x - 4, p.y + 2);
        await page.mouse.move(p.x, p.y, {steps: 3});
        await page.mouse.click(p.x, p.y);
    };
    const duct = async () => {
        await rail.locator('[data-tool=line]').click();
        await rail.getByText('Lüftungsrohr', {exact: true}).click();
        await expect.poll(() => page.evaluate(() => (window.sourhouse.editor.tool as {options?: {kind?: string}} | null)?.options?.kind)).toBe('duct');
    };
    await duct();
    // spigots of the unit: supply 7 cm right of its middle, extract 22 cm
    await click(2.0725, 0.53);
    await click(6.5, 3);
    await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.lines).length)).toBe(1);
    // a line that has arrived lets go of the tool
    await duct();
    await click(2.5, 4.5);
    await click(2.2175, 0.53);
    const ends = () => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.lines).map(l => `${l.medium} ${l.kind} ${l.diameter}: ${l.from?.item}.${l.from?.port} > ${l.to?.item}.${l.to?.port}`));
    await expect.poll(ends).toEqual(['air duct 0.125: unit.supply > bedroom.duct', 'air duct 0.125: bath.duct > unit.extract']);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // the tool has switched the ducts on; the card of the storey bar counts them and has the view
    expect(await page.evaluate(() => window.sourhouse.editor.settings.shownLines)).toContain('air');
    await shot(page, 'ducts-plan');
    await page.evaluate(() => window.sourhouse.editor.run('view.flow.air'));
    expect(await page.evaluate(() => window.sourhouse.editor.settings.flow)).toBe('air');
    await expect(plan.locator('.line.m-air')).toHaveCount(2);
    await shot(page, 'ducts-flow-plan');
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'}));
    await stands(page, 1000);
    await shot(page, 'ducts-flow-3d');
    expect(errors).toEqual([]);
});

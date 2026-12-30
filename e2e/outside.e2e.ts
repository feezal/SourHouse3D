import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Item} from '../src/model/types.ts';

// What is built onto the outside of a house, with a real mouse: a chimney from the catalogue goes into the roof it is put over, and the roof gets snow guards in its panel.
interface Win { sourhouse: {editor: {store: {doc: HomeDoc; load(d: HomeDoc): void; adopt(l: string, d: HomeDoc): void; derive: unknown; select(r: object[]): void; update(l: string, f: (d: HomeDoc) => void): void}; model: {parts: {key: string; ref: {id: string; part?: string}}[]}; set(p: object): void; setTool(id: string, o?: unknown): void}} }
const editor = <T>(page: Page, js: string): Promise<T> => page.evaluate(`(async () => { const editor = window.sourhouse.editor; ${js} })()`) as Promise<T>;
const chimney = async (page: Page): Promise<Item> => Object.values((await editor<HomeDoc>(page, 'return editor.store.doc')).items).find(i => i.type === 'chimney')!;
/** the pixel of a plan point, with the plan's corner at (-3, -3) and 50 px to the metre */
async function at(page: Page, x: number, y: number): Promise<[number, number]> {
    const r = await page.evaluate(() => {
        const plan = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as HTMLElement & {setViewport(v: object): void};
        plan.setViewport({x: -3, y: -3, scale: 50});
        const b = plan.getBoundingClientRect();
        return [b.left, b.top];
    });
    return [r[0]! + (x + 3) * 50, r[1]! + (y + 3) * 50];
}

test('a chimney put over the roof comes out of it and follows it; snow guards are a switch of the roof', async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto('/');
    await page.waitForFunction(() => (window as unknown as Win).sourhouse && document.querySelector('sh-app'));
    await editor(page, `
        const {Bench, carryOut} = await import('/src/assistant/operations.ts'), {Refs} = await import('/src/assistant/refs.ts'), {emptyHome} = await import('/src/model/doc.ts');
        editor.store.load(emptyHome());
        const b = new Bench(editor.store.doc, editor.store.doc.levels[0].id, new Refs(), (d, r) => editor.store.derive(d, r));
        carryOut(b, [{op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 1, attic_knee: 0.8, roof: 'gable', pitch: 40, ridge: 'horizontal'}]);
        editor.store.adopt('house', b.doc);
        editor.set({layout: 'plan'});`);
    await page.waitForTimeout(600);
    await editor(page, "editor.setTool('item', {type: 'chimney'})");
    const [x, y] = await at(page, 3, 2.5);
    await page.mouse.move(x - 30, y - 20);
    await page.mouse.move(x, y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(300);
    const c = await chimney(page), doc = await editor<HomeDoc>(page, 'return editor.store.doc'), roof = Object.values(doc.roofs)[0]!;
    expect(c).toBeTruthy();
    // it belongs to the roof's storey, begins in the roof and ends above it
    expect(c.levelId).toBe(roof.levelId);
    expect(c.elevation).toBeGreaterThan(1.5);
    expect(c.h).toBeGreaterThan(0.9);
    expect(await editor<boolean>(page, `return editor.model.parts.some(p => p.ref.id === ${JSON.stringify(c.id)} && p.ref.part === 'flashing')`)).toBe(true);
    // a steeper roof takes it up
    const top = c.elevation + c.h;
    await editor(page, "editor.store.update('pitch', d => { for (const e of Object.values(d.roofs)[0].edges) if (e.type === 'slope') e.pitch = 50; })");
    const steeper = await chimney(page);
    expect(steeper.elevation + steeper.h).toBeGreaterThan(top + 0.2);

    await editor(page, "editor.store.select([{kind: 'roof', id: Object.keys(editor.store.doc.roofs)[0]}])");
    const row = page.locator('sh-inspector [data-field=snowGuards]');
    await row.scrollIntoViewIfNeeded();
    await expect(row.getByRole('radio', {name: 'Ohne'})).toHaveAttribute('aria-checked', 'true');
    await row.getByRole('radio', {name: 'Gitter'}).click();
    expect(await editor<string>(page, 'return Object.values(editor.store.doc.roofs)[0].snowGuards')).toBe('lattice');
    await expect.poll(() => editor<boolean>(page, "return editor.model.parts.some(p => p.key.endsWith('snow'))")).toBe(true);
    await row.getByRole('radio', {name: 'Ohne'}).click();
    expect(await editor<boolean>(page, "return 'snowGuards' in Object.values(editor.store.doc.roofs)[0]")).toBe(false);
});

// A terrace on the roof of an annex: made with a click, ended beside the door of a dormer, walked onto, and the old roof fetched back.
import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Id} from '../src/model/types.ts';

/** a house with a steep roof and a dormer, and an annex under a lean-to roof before it */
async function open(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object, o: object): {roof: Id | null}};
        const {store} = window.sourhouse.editor;
        store.update('house', d => {
            const big = d.roofs[addHouseBlock(d, {x: 0, y: 0, w: 11, h: 8}, {full: 1, knee: 0.75, roof: 'gable', pitch: 42}).roof!]!, edge = big.footprint.findIndex((p, i) => p.y > 7.9 && big.footprint[(i + 1) % 4]!.y > 7.9), from = big.footprint[edge]!;
            d.dormers['left'] = {id: 'left', roofId: big.id, edge, along: Math.abs(2.8 - from.x), setback: 0.1, width: 2.4, eave: 1.6, kind: 'flat', pitch: 3, window: {width: 1.4, height: 1, sashes: 2}};
        });
        store.update('annex', d => void addHouseBlock(d, {x: 1, y: 8, w: 5, h: 3.2}, {full: 1, knee: null, roof: 'shed'}));
    });
    return errors;
}
const terrace = (page: Page) => page.evaluate(() => {
    const {doc} = window.sourhouse.editor.store, r = Object.values(doc.rooms).find(x => x.terrace?.roofId), xs = r?.polygon.map(p => p.x) ?? [];
    return r ? {id: r.id, from: Math.min(...xs), to: Math.max(...xs), guard: r.terrace!.guard?.kind, roofs: Object.keys(doc.roofs).length, storey: doc.levels.findIndex(l => l.id === r.levelId)} : null;
});
const type = async (page: Page, field: string, text: string): Promise<void> => {
    const input = page.locator(`sh-inspector sh-number[data-field="${field}"] input`);
    await input.fill(text);
    await input.press('Enter');
};

test('made from the panel of the roof, a door with its front raised, a part of it with the old roof beside it, and back', async ({page}) => {
    const errors = await open(page), panel = page.locator('sh-inspector');
    await page.evaluate(() => { const {store} = window.sourhouse.editor; store.select([{kind: 'roof', id: Object.values(store.doc.roofs).find(r => r.footprint.every(p => p.y > 7.9))!.id}]); });
    await panel.locator('[data-field="terrace.make"]').click();
    expect(await terrace(page)).toMatchObject({from: 1, to: 6, roofs: 2, storey: 1});
    await panel.locator('select[data-field=guard]').selectOption('glass');
    expect((await terrace(page))!.guard).toBe('glass');
    // one cannot get out yet: the panel offers the door, and the front is too low for it
    await expect(panel.locator('[data-hint=terrace-no-door]')).toBeVisible();
    await panel.locator('[data-door=left]').click();
    await expect(panel.locator('[data-hint=terrace-no-door]')).toHaveCount(0);
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'dormer', id: 'left'}]));
    await expect(panel.locator('[data-hint=door-low]')).toContainText('m');
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.dormers['left']!.eave)).toBe(1.6);
    await panel.getByRole('button', {name: /erhöhen/}).first().click();
    await expect(panel.locator('[data-hint=door-low]')).toHaveCount(0);
    // a typed width ends it there, the former roof goes on beside it
    const id = (await terrace(page))!.id;
    await page.evaluate(x => window.sourhouse.editor.store.select([{kind: 'room', id: x}]), id);
    await type(page, 'width', '2,65');
    expect(await terrace(page)).toMatchObject({from: 1, roofs: 3});
    expect((await terrace(page))!.to).toBeCloseTo(3.65, 3);
    await panel.getByRole('button', {name: 'Früheres Dach zurückholen'}).click();
    expect(await terrace(page)).toBeNull();
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.roofs).length)).toBe(2);
    await page.keyboard.press('Control+z');
    expect(await terrace(page)).toMatchObject({id, roofs: 3});
    expect(errors).toEqual([]);
});

test('one walks out of the dormer onto the terrace, and the glass holds', async ({page}) => {
    const errors = await open(page);
    await page.evaluate(async () => {
        const m = await import('/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts'), {editor} = window.sourhouse, {store} = editor;
        store.update('all', d => {
            m.makeTerrace(d, Object.values(d.roofs).find(r => r.footprint.every(p => p.y > 7.9))!.id, {guard: {kind: 'glass'}});
            m.setDormerDoor(d, 'left', true);
            m.raiseForDoor(d, 'left');
        });
        store.setLevel(store.doc.levels[1]!.id);
        editor.setTool('select');
        editor.set({layout: '3d'});
        editor.walk({p: {x: 2.8, y: 6}});
    });
    type View = HTMLElementTagNameMap['sh-view3d'];
    const view = page.locator('sh-view3d'), at = () => view.evaluate((v: View) => ({x: v.rig.position.x, y: v.rig.position.y, z: v.rig.position.z}));
    await expect.poll(async () => (await at()).y, {timeout: 20_000}).toBeCloseTo(2.75 + 1.65, 1);
    await expect.poll(async () => { const a = await at(); await page.waitForTimeout(300); const b = await at(); return Math.hypot(a.x - b.x, a.z - b.z); }, {timeout: 20_000}).toBe(0);
    // the eye looks down the plan, out of the door
    await view.evaluate((v: View) => { v.rig.yaw = Math.PI; v.rig.pitch = 0; v.invalidate(); });
    expect((await at()).z).toBeCloseTo(6, 0);
    await page.keyboard.down('w');
    await expect.poll(async () => (await at()).z, {timeout: 20_000}).toBeGreaterThan(9.5);
    await page.waitForTimeout(2500);
    await page.keyboard.up('w');
    const end = await at();
    // out on the terrace at the height of the attic, and not over the edge at 11.2
    expect(end.z).toBeLessThan(11.15);
    expect(end.y).toBeGreaterThan(2.75 + 1.4);
    expect(errors).toEqual([]);
});

test('clicked and pulled on the plan, and a cut in the slope', async ({page}) => {
    const errors = await open(page);
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.set({layout: '2d'}); editor.store.setLevel(editor.store.doc.levels[1]!.id); });
    // the annex lies below the picture of this storey
    await page.mouse.move(600, 130);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(800);
    const spot = (x: number, y: number) => page.locator('sh-plan').evaluate((v, p) => (v as unknown as {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
    const choose = (id: string) => page.evaluate(t => window.sourhouse.editor.setTool(t as never), id);
    // a click takes the whole roof
    await choose('terrace');
    const p = await spot(3, 10);
    await page.mouse.move(p.x, p.y);
    await page.mouse.click(p.x, p.y);
    expect(await terrace(page)).toMatchObject({from: 1, to: 6, roofs: 2});
    await page.keyboard.press('Control+z');
    expect(await terrace(page)).toBeNull();
    // pulled from the west end to about the edge of the door it ends beside that
    await page.evaluate(async () => { const m = await import('/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts'); window.sourhouse.editor.store.update('door', d => void m.setDormerDoor(d, 'left', true)); });
    await choose('terrace');
    const a = await spot(1, 8.05), b = await spot(3.68, 11.2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 5});
    await page.mouse.move(b.x, b.y, {steps: 5});
    await page.mouse.up();
    const t = (await terrace(page))!, edge = await page.evaluate(() => { const o = window.sourhouse.editor.store.doc.dormers['left']!; return 2.8 + o.window!.width / 2; });
    expect(t).toMatchObject({from: 1, roofs: 3});
    expect(t.to).toBeGreaterThan(edge);
    expect(t.to).toBeLessThan(edge + 0.25);
    // the cut is a piece of the roof rail; one click in the slope makes it, with floor, door and railing
    await page.keyboard.press('Escape');
    await page.locator('sh-tool-rail').getByRole('button', {name: /^Dach/}).first().click();
    await page.getByText('Dacheinschnitt', {exact: true}).first().click();
    const c = await spot(8.5, 6.5);
    await page.mouse.move(c.x, c.y);
    await page.mouse.click(c.x, c.y);
    const cut = await page.evaluate(() => { const {doc} = window.sourhouse.editor.store, d = Object.values(doc.dormers).find(x => x.kind === 'cut'); return d ? {id: d.id, room: Object.values(doc.rooms).some(r => r.terrace?.dormerId === d.id)} : null; });
    expect(cut).toMatchObject({room: true});
    await page.evaluate(id => window.sourhouse.editor.store.select([{kind: 'dormer', id}]), cut!.id);
    await type(page, 'depth', '2,2');
    expect(await page.evaluate(id => window.sourhouse.editor.store.doc.dormers[id]!.depth, cut!.id)).toBe(2.2);
    expect(errors).toEqual([]);
});

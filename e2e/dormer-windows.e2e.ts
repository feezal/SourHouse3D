// The windows of a dormer in the inspector: how many, where, and what the panel says when one does not fit.
import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';

test('two windows in one dormer, one shutter down, one moved, a foot under the roof', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object, o: object): void};
        const {store} = window.sourhouse.editor;
        store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8, roof: 'gable', pitch: 45}));
        store.update('dormer', d => {
            const roof = Object.values(d.roofs)[0]!, edge = roof.edges.findIndex((e, i) => e.type === 'slope' && roof.footprint[i]!.y > 7);
            d.dormers['d'] = {id: 'd', roofId: roof.id, edge, along: 5, setback: 0.3, width: 3, eave: 2.7, kind: 'gable', pitch: 45, window: {width: 1.8, height: 1, sashes: 2}};
        });
        store.select([{kind: 'dormer', id: 'd'}]);
    });
    const dormer = () => page.evaluate(() => window.sourhouse.editor.store.doc.dormers['d']!), panel = page.locator('sh-inspector');
    const type = async (field: string, text: string) => {
        const input = panel.locator(`sh-number[data-field=${field}] input`);
        await input.fill(text);
        await input.press('Enter');
    };
    await type('window-count', '2');
    await expect(panel.locator('section[data-section=window-2] h4')).toHaveText('Fenster 2');
    expect(await dormer()).toMatchObject({window: {width: 1.23, sashes: 2}, moreWindows: [{id: 'w2', width: 1.23}]});
    await type('window-width', '0,8');
    await type('window-width-2', '0,8');
    await panel.locator('select[data-field=shutter-kind-2]').selectOption('roller');
    await type('shutter-2', '100');
    expect(await dormer()).toMatchObject({window: {width: 0.8}, moreWindows: [{width: 0.8, shutter: {kind: 'roller', closed: 1}}]});
    expect((await dormer()).window!.shutter).toBeUndefined();

    // what was typed stays, and the panel says what is built instead
    await type('window-at-2', '1,2');
    await expect(panel.locator('[data-hint=window-limited-2]')).toContainText('passt es nicht in die Front');
    expect((await dormer()).moreWindows![0]!.at).toBe(1.2);
    await panel.locator('[data-field=window-spread]').click();
    await expect(panel.locator('[data-hint=window-limited-2]')).toHaveCount(0);

    await panel.locator('[data-field=foot]').click();
    expect((await dormer()).foot).toEqual({width: 0.75, pitch: 20});
    await panel.locator('[data-field=window-remove]').click();
    expect((await dormer()).window!.id).toBe('w2');
    expect((await dormer()).moreWindows).toBeUndefined();
});

type V3 = [number, number, number];
interface View extends HTMLElement { rig: {stop(): void; apply(): void; focus: number; yaw: number; pitch: number; forward(y: number, p: number): {x: number; y: number; z: number}; position: {set(x: number, y: number, z: number): void}; camera: {updateMatrixWorld(): void; position: {clone(): {set(x: number, y: number, z: number): {project(c: unknown): {x: number; y: number}}}}}} }
/** a point of the world on the page */
const screen = (page: Page, p: V3) => page.evaluate(([x, y, z]) => {
    const v = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-view3d') as View, c = v.rig.camera, b = v.getBoundingClientRect();
    c.updateMatrixWorld();
    const q = c.position.clone().set(x!, y!, z!).project(c);
    return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
}, p);

test('the window tool sets a window into the front of a dormer in 3D; it is taken by a click, slid, typed and deleted', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    const front = await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object, o: object): void};
        const {dormerFace} = await import('/src/geom/dormer-windows.ts' as string) as typeof import('../src/geom/dormer-windows.ts');
        const {editor} = window.sourhouse, {store} = editor;
        editor.set({layout: '3d'});
        store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8, roof: 'gable', pitch: 45}));
        store.update('dormer', d => {
            const roof = Object.values(d.roofs)[0]!, edge = roof.edges.findIndex((e, i) => e.type === 'slope' && roof.footprint[i]!.y > 7);
            d.dormers['d'] = {id: 'd', roofId: roof.id, edge, along: 5, setback: 0.3, width: 3, eave: 2.7, kind: 'gable', pitch: 45, window: {width: 0.9, height: 1, sashes: 1, at: -0.7}};
        });
        store.setLevel(Object.values(store.doc.roofs)[0]!.levelId);
        const f = dormerFace(store.doc, 'd')!;
        return {x: f.mid.x, y: f.mid.y, z: f.floor + 2.1};
    });
    await page.waitForTimeout(1500);
    // from the garden, a little from the side
    await page.evaluate(({x, y, z}) => {
        const {rig} = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-view3d') as View, want = [-1.5, -1, -9], l = Math.hypot(...want);
        rig.stop();
        rig.position.set(x + 1.5, z + 1, y + 9);
        rig.pitch = Math.asin(want[1]! / l);
        let best = -Infinity;
        for (let a = -Math.PI; a < Math.PI; a += 0.002) {
            const g = rig.forward(a, rig.pitch), k = g.x * want[0]! + g.y * want[1]! + g.z * want[2]!;
            if (k > best) [best, rig.yaw] = [k, a];
        }
        rig.focus = l;
        rig.apply();
    }, front);
    await page.waitForTimeout(600);
    const on = (u: number, up = 0) => screen(page, [front.x + u, front.z + up, front.y]), windows = () => page.evaluate(() => {
        const d = window.sourhouse.editor.store.doc.dormers['d']!;
        return [...(d.window ? [d.window] : []), ...(d.moreWindows ?? [])];
    });
    const chosen = () => page.evaluate(() => window.sourhouse.editor.store.selection.map(r => `${r.kind} ${r.id}`));

    await page.evaluate(() => window.sourhouse.editor.setTool('opening', {type: 'window', sashes: 1, width: 0.9}));
    const a = await on(0.74), b = await on(0.71);
    await page.mouse.move(a.x, a.y, {steps: 3});
    await page.mouse.move(b.x, b.y, {steps: 3});
    // the real one is there before the click, and its way to both corners
    await expect.poll(async () => (await windows()).length).toBe(2);
    await page.waitForTimeout(300);
    await page.mouse.down();
    await page.mouse.up();
    // where the pier at the corner is as wide as on the other side
    expect((await windows())[1]).toMatchObject({id: 'w2', at: 0.7, width: 0.9});
    expect(await chosen()).toEqual(['dormerWindow d:w2']);
    await expect(page.locator('sh-inspector')).toContainText('Fenster in der Gaube');

    // sides, sill and head can be pulled, and the window along the front
    await expect(page.locator('sh-view3d svg.overlay .handle.height')).toHaveCount(2);

    const c = await on(0.55, 0.2), e = await on(0.75, 0.2);
    await page.mouse.move(c.x, c.y, {steps: 2});
    await page.mouse.down();
    await page.mouse.move(e.x, e.y, {steps: 5});
    await page.mouse.up();
    expect((await windows())[1]!.at).toBeGreaterThan(0.75);
    expect((await windows())[0]!.at).toBe(-0.7);

    const first = await on(-0.55, 0.2);
    await page.mouse.click(first.x, first.y);
    expect(await chosen()).toEqual(['dormerWindow d:w1']);
    await page.keyboard.press('Delete');
    expect((await windows()).map(w => w.id)).toEqual(['w2']);
    // beside the window it is the dormer itself
    const wall = await on(-0.7, 0.1);
    // not the second half of a double click
    await page.waitForTimeout(500);
    await page.mouse.click(wall.x, wall.y);
    expect(await chosen()).toEqual(['dormer d']);
});

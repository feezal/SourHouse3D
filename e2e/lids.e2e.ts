// The storeys lifted apart, with a roof that is cut at the attic's floor: a real mouse meets both pieces where they are seen.
import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';
import {stands} from './still-kit.ts';

type View = HTMLElementTagNameMap['sh-view3d'];
/** the attic with the upper piece of the roof, and the upper storey with the eaves */
const UP = 7.2, LOW = 3.6;

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/test/lids-kit.ts' as string) as {house(): HomeDoc; furnish(d: HomeDoc): HomeDoc};
        editor.store.load(m.furnish(m.house()));
        editor.setTool('select');
        editor.set({layout: '3d', levels: 'all', showRoof: true, snap: false});
    });
    await stands(page, 800);
    await page.locator('sh-level-bar .fan').click();
    await stands(page, 1500);
    return errors;
}
/** where a point of the house is on the screen; `lift`: how much higher it is drawn */
const at = (page: Page, x: number, y: number, z: number, lift = UP) => page.locator('sh-view3d').evaluate((v: View, [x, y, z]) => {
    const {camera} = v.rig, r = v.getBoundingClientRect(), p = camera.position.clone().set(x!, y!, z!).project(camera);
    return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height};
}, [x, y + lift, z]);
/** a point on the slope towards the garden: 45°, and the tiles lie on 28 cm of roof */
const slope = (page: Page) => page.evaluate(() => {
    const {doc} = window.sourhouse.editor.store, r = doc.roofs.main!;
    return doc.levels.find(l => l.id === r.levelId)!.elevation + r.eave + r.thickness * Math.SQRT2;
});
const selected = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.selection.map(r => `${r.kind}:${r.id}`));

test('a click takes the roof, a dormer and a chimney up there; a dormer follows the hand', async ({page}) => {
    const errors = await start(page), eave = await slope(page), front = 9;
    const on = (x: number, z: number) => at(page, x, eave + front - z, z);
    const roof = await on(5, 5.6);
    await page.mouse.move(roof.x, roof.y);
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.hover?.id)).toBe('main');
    await page.mouse.click(roof.x, roof.y);
    expect(await selected(page)).toEqual(['roof:main']);
    // its handles lie on it: those at the eaves on the lower piece
    await expect(page.locator('sh-view3d g.handle.corner')).toHaveCount(4);
    const corner = await at(page, 10, eave, 9, LOW), marks = await page.locator('sh-view3d g.handle.corner').evaluateAll(all => all.map(g => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    expect(marks.length).toBe(4);
    expect(Math.min(...marks.map(([x, y]) => Math.hypot(x! - corner.x, y! - corner.y)))).toBeLessThan(60);
    // the tiles at the eaves are the same roof
    await page.keyboard.press('Escape');
    const low = await at(page, 5, eave + 0.7, 8.3, LOW);
    await page.mouse.click(low.x, low.y);
    expect(await selected(page)).toEqual(['roof:main']);

    const d = await page.evaluate(async () => {
        const m = await import(/* @vite-ignore */ '/src/geom/dormer-windows.ts' as string) as {dormerFace(d: HomeDoc, id: string): {mid: {x: number; y: number}; dormer: {eave: number}}};
        const {doc} = window.sourhouse.editor.store, f = m.dormerFace(doc, 'd1'), base = doc.levels.find(l => l.id === doc.roofs.main!.levelId)!.elevation;
        return {x: f.mid.x, y: base + f.dormer.eave, z: f.mid.y, along: doc.dormers.d1!.along};
    });
    // the little gable over its window; pulled at its roof, away from the handles
    const g = await at(page, d.x, d.y + 0.12, d.z), pull = await at(page, d.x - 0.5, d.y + 0.45, d.z - 1);
    await page.mouse.click(g.x, g.y);
    expect(await selected(page)).toEqual(['dormer:d1']);
    // pulled a metre along the eaves it is a metre further on, and still under the pointer
    const to = await at(page, d.x - 1.5, d.y + 0.45, d.z - 1);
    await page.mouse.move(pull.x, pull.y);
    await expect.poll(() => page.evaluate(() => { const p = window.sourhouse.editor.lastPointer; return [p?.hit?.id, p?.handle]; })).toEqual(['d1', null]);
    await page.mouse.down();
    await page.mouse.move((pull.x + to.x) / 2, (pull.y + to.y) / 2, {steps: 4});
    await page.mouse.move(to.x, to.y, {steps: 4});
    await page.mouse.up();
    const along = await page.evaluate(() => window.sourhouse.editor.store.doc.dormers.d1!.along);
    expect(Math.abs(along - d.along)).toBeGreaterThan(0.9);
    expect(Math.abs(along - d.along)).toBeLessThan(1.1);

    await page.keyboard.press('Escape');
    const c = await page.evaluate(() => { const {doc} = window.sourhouse.editor.store, i = doc.items.stack!; return {x: i.x, y: doc.levels.find(l => l.id === i.levelId)!.elevation + i.elevation + i.h - 0.03, z: i.y}; });
    const s = await at(page, c.x, c.y, c.z);
    await page.mouse.click(s.x, s.y);
    expect(await selected(page)).toEqual(['item:stack']);
    expect(errors).toEqual([]);
});

test('a dormer is put on the roof up there, under the pointer; the storey below is open', async ({page}) => {
    const errors = await start(page), eave = await slope(page);
    await page.evaluate(() => window.sourhouse.editor.setTool('dormer'));
    await stands(page, 500);
    expect(await page.evaluate(() => window.sourhouse.editor.settings.levels)).toBe('exploded');
    const p = await at(page, 5, eave + 1.5, 7.5);
    await page.mouse.move(p.x - 5, p.y);
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    const made = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.dormers).filter(d => d.id !== 'd1' && d.id !== 'd2').map(d => ({along: d.along, edge: d.edge})));
    expect(made).toHaveLength(1);
    expect(made[0]!.edge).toBe(2);
    expect(Math.abs(made[0]!.along - 5)).toBeLessThan(0.15);
    // the sofa stands in the upper storey, seen between the two pieces of the roof
    await page.evaluate(() => window.sourhouse.editor.setTool('select'));
    await page.locator('sh-view3d').evaluate((v: View) => {
        const pitch = -0.52, focus = 20, at = v.rig.position.clone().set(5, 8 - Math.sin(pitch) * focus, 5 + Math.cos(pitch) * focus);
        v.rig.fly({position: at, yaw: 0, pitch}, focus, 0);
        v.invalidate();
    });
    await stands(page, 1500);
    const sofa = await at(page, 5, 2.8 + 0.5, 1.9, 3.6);
    await page.mouse.move(sofa.x, sofa.y);
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.hover?.id)).toBe('sofa');
    expect(errors).toEqual([]);
});

test('with the roof switched off the dormers stand at their storey, where the mouse and the handles find them', async ({page}) => {
    const errors = await start(page);
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.store.setLevel(editor.store.doc.levels[1]!.id); editor.set({showRoof: false, wallView: 'full'}); });
    await stands(page, 1500);
    const w = await page.evaluate(async () => {
        const m = await import(/* @vite-ignore */ '/src/geom/dormer-windows.ts' as string) as {dormerFace(d: HomeDoc, id: string): {mid: {x: number; y: number}; floor: number; places: {built: {sill: number; height: number}}[]}};
        const f = m.dormerFace(window.sourhouse.editor.store.doc, 'd1'), b = f.places[0]!.built;
        return {x: f.mid.x + 0.25, y: f.floor + b.sill + b.height / 2, z: f.mid.y, sill: f.floor + b.sill};
    });
    // one storey up like its wall, not two like the roof
    const p = await at(page, w.x, w.y, w.z, 3.6);
    await page.mouse.move(p.x, p.y);
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.hover?.kind)).toBe('dormerWindow');
    await page.mouse.click(p.x, p.y);
    expect((await selected(page))[0]).toMatch(/^dormerWindow:d1/);
    const sill = await at(page, w.x - 0.25, w.sill, w.z, 3.6), marks = await page.locator('sh-view3d g.handle').evaluateAll(all => all.map(g => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
    expect(marks.length).toBeGreaterThan(0);
    expect(Math.min(...marks.map(([x, y]) => Math.hypot(x! - sill.x, y! - sill.y)))).toBeLessThan(40);
    expect(errors).toEqual([]);
});

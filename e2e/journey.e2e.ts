import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Pt} from '../src/model/types.ts';

// Whole journeys through the application, as a person makes them: by mouse and keyboard, on what is on the screen.
// The page's editor is only read, never told what to do.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(async () => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const doc = (page: Page) => ed<HomeDoc>(page, 'return editor.store.doc');
const level = (page: Page) => ed<string>(page, 'return editor.store.levelId');

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-welcome #demo')).toBeVisible();
    return errors;
}

/** Where a point of the plan is on the screen. */
async function at(page: Page, x: number, y: number): Promise<Pt> {
    const box = (await page.locator('sh-plan').boundingBox())!;
    const v = await page.locator('sh-plan').evaluate(e => ({...(e as unknown as {viewport: {x: number; y: number; scale: number}}).viewport}));
    return {x: box.x + (x - v.x) * v.scale, y: box.y + (y - v.y) * v.scale};
}
async function move(page: Page, x: number, y: number): Promise<void> {
    const p = await at(page, x, y);
    await page.mouse.move(p.x, p.y, {steps: 4});
}
async function click(page: Page, x: number, y: number): Promise<void> {
    await move(page, x, y);
    await page.mouse.down();
    await page.mouse.up();
}
/** The view stands still. */
async function calm(page: Page): Promise<void> {
    let last = '', still = 0;
    // on a busy machine a flight begins late: standing still once is not enough
    await expect.poll(async () => {
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const now = JSON.stringify(await at(page, 0, 0));
        still = now === last ? still + 1 : 0;
        last = now;
        return still;
    }, {intervals: [120]}).toBeGreaterThanOrEqual(3);
}
const spread = (list: number[]) => Math.max(...list) - Math.min(...list);

test('from an empty lawn to a furnished house of two storeys, exact to the millimetre', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-top-bar [data-layout="2d"]').click();
    await calm(page);

    // a house: one corner, two numbers
    await page.keyboard.press('h');
    const c = await ed<Pt>(page, 'const v = document.querySelector("sh-app").shadowRoot.querySelector("sh-plan"), r = v.getBoundingClientRect(), p = v.viewport; return {x: p.x + r.width / 2 / p.scale, y: p.y + r.height / 2 / p.scale}');
    const x0 = Math.round(c.x - 4), y0 = Math.round(c.y - 3);
    await click(page, x0, y0);
    await move(page, x0 + 5, y0 + 4);
    await page.keyboard.type('9,875');
    await page.keyboard.press('Tab');
    await page.keyboard.type('8,25');
    await page.keyboard.press('Enter');
    let d = await doc(page);
    expect(d.levels).toHaveLength(2);
    expect(Object.values(d.roofs)).toHaveLength(1);
    const ground = d.levels[0]!.id;
    const outer = Object.values(d.walls).filter(w => w.levelId === ground), t = outer[0]!.thickness;
    expect(outer).toHaveLength(4);
    expect(spread(outer.flatMap(w => [w.a.x, w.b.x])) + t).toBeCloseTo(9.875, 4);
    expect(spread(outer.flatMap(w => [w.a.y, w.b.y])) + t).toBeCloseTo(8.25, 4);
    const X = Math.min(...outer.map(w => w.a.x)) - t / 2, Y = Math.min(...outer.map(w => w.a.y)) - t / 2;
    expect(await level(page)).toBe(ground);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Home');
    await calm(page);

    // a partition from the north wall to the south wall: two rooms
    await page.keyboard.press('w');
    await click(page, X + 5, Y + 0.18);
    await click(page, X + 5, Y + 8.07);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    d = await doc(page);
    expect(Object.values(d.rooms).filter(r => r.levelId === ground)).toHaveLength(2);

    // a door between them, and a window whose width is typed
    await page.keyboard.press('d');
    await page.locator('sh-tool-rail [data-tool=opening]').click();
    if (!(await page.locator('sh-tool-rail [data-kind=door]').isVisible())) await page.locator('sh-tool-rail [data-tool=opening]').click();
    await page.locator('sh-tool-rail [data-kind=door]').click();
    await click(page, X + 5, Y + 6.5);
    await page.locator('sh-tool-rail [data-tool=opening]').click();
    await page.locator('sh-tool-rail [data-kind=window-2]').click();
    await click(page, X + 2.6, Y + 8.07);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await click(page, X + 2.6, Y + 8.07);
    await expect.poll(() => ed(page, 'return editor.store.selection[0]?.kind')).toBe('opening');
    const width = page.locator('sh-inspector [data-field=width] input');
    await width.fill('1,76');
    await width.press('Enter');
    d = await doc(page);
    expect(Object.values(d.openings).map(o => o.type).toSorted()).toEqual(['door', 'window']);
    expect(Object.values(d.openings).find(o => o.type === 'window')!.width).toBeCloseTo(1.76, 4);
    await page.keyboard.press('Escape');

    // a stair with winders in the right room
    await page.locator('sh-tool-rail [data-tool=stair]').click();
    await page.locator('sh-tool-rail [data-kind=stair-half-winder]').click();
    await click(page, X + 7.5, Y + 4.2);
    d = await doc(page);
    expect(Object.values(d.stairs)).toHaveLength(1);
    expect(Object.values(d.stairs)[0]!.preset).toBe('half-winder');
    await page.keyboard.press('Escape');

    // a sofa from the catalogue
    await page.locator('sh-tool-rail [data-tool=item]').click();
    await page.locator('sh-catalog-panel input').fill('Recamiere');
    await page.locator('sh-catalog-panel [data-item=sofa-3-chaise]').click();
    await click(page, X + 2.4, Y + 3);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    d = await doc(page);
    expect(Object.values(d.items).map(i => i.type)).toEqual(['sofa-3-chaise']);

    // hexagon tiles in the left room
    await page.locator('sh-tool-rail [data-tool=paint]').click();
    await page.locator('[data-material=tiles-hexagon]').click();
    await click(page, X + 4, Y + 6.8);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    d = await doc(page);
    expect(Object.values(d.rooms).filter(r => r.floor.material === 'tiles-hexagon')).toHaveLength(1);

    // the house gets deeper by the number on its east wall, and everything follows: the attic, the roof
    await click(page, X + 9.7, Y + 1.2);
    await expect.poll(() => ed(page, 'return editor.store.selection[0]?.kind')).toBe('wall');
    await page.locator('sh-plan .o-button').first().click();
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    d = await doc(page);
    for (const l of d.levels) {
        const walls = Object.values(d.walls).filter(w => w.levelId === l.id);
        expect(spread(walls.flatMap(w => [w.a.y, w.b.y])) - t, l.name).toBeCloseTo(8, 4);
    }
    expect(spread(Object.values(d.roofs)[0]!.footprint.map(p => p.y))).toBeCloseTo(8 + 2 * t, 4);
    expect(spread(Object.values(d.roofs)[0]!.footprint.map(p => p.x))).toBeCloseTo(9.875, 4);
    await page.keyboard.press('Escape');

    // upstairs, and the whole thing in 3D
    await page.keyboard.press('PageUp');
    expect(await level(page)).toBe(d.levels[1]!.id);
    await expect(page.locator('sh-inspector')).toContainText('Dachgeschoss');
    await page.locator('sh-top-bar [data-layout="3d"]').click();
    await page.waitForTimeout(800);
    await page.screenshot({path: test.info().outputPath('house.png')});

    // and all the way back
    while (await ed<boolean>(page, 'return editor.store.canUndo')) await page.keyboard.press('Control+z');
    expect(Object.keys((await doc(page)).walls)).toHaveLength(0);
    expect(errors).toEqual([]);
});

test('the example house: every storey, from above, from the garden and on foot', async ({page}) => {
    const errors = await start(page);
    await page.locator('sh-welcome #demo').click();
    await expect.poll(async () => Object.keys((await doc(page)).items).length).toBeGreaterThan(100);
    const d = await doc(page);
    for (const l of d.levels) {
        await page.locator('sh-level-bar .level', {hasText: l === d.levels[0] ? 'EG' : 'DG'}).click();
        expect(await level(page)).toBe(l.id);
        for (const r of Object.values(d.rooms).filter(x => x.levelId === l.id && x.auto)) await expect(page.locator('sh-inspector')).toContainText(r.name);
        for (const layout of ['2d', '3d']) {
            await page.locator(`sh-top-bar [data-layout="${layout}"]`).click();
            await page.waitForTimeout(700);
            await page.screenshot({path: test.info().outputPath(`${l.name}-${layout}.png`)});
        }
    }
    // every room of the list can be gone to
    for (const room of await page.locator('sh-inspector [data-room]').all()) {
        const id = await room.getAttribute('data-room');
        await room.click();
        expect(await ed(page, 'return editor.store.selection[0]?.id')).toBe(id);
        await page.keyboard.press('Escape');
    }
    // looking changes nothing
    expect(await doc(page)).toEqual(d);
    expect(errors).toEqual([]);
});

test('performance of the example house', async ({page}) => {
    test.setTimeout(120_000);
    await start(page);
    await page.locator('sh-welcome #demo').click();
    await expect.poll(async () => Object.keys((await doc(page)).items).length).toBeGreaterThan(100);
    await page.keyboard.press('Escape');
    const built = await ed<Record<string, number>>(page, `
        const {HouseBuilder} = await import('/src/build/house.ts');
        const time = (n, f) => { let best = Infinity; for (let i = 0; i < n; i++) { const t = performance.now(); f(); best = Math.min(best, performance.now() - t); } return Math.round(best * 10) / 10; };
        const doc = editor.store.doc, model = editor.model;
        const triangles = model.parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0);
        // one step of pulling the west wall: reshape, find the rooms, build what has changed
        const [{Store}, {moveWallLine}] = await Promise.all([import('/src/model/store.ts'), import('/src/model/commands/index.ts')]);
        const store = new Store(doc), builder = new HouseBuilder(), wall = Object.values(doc.walls).find(w => w.a.x < 0.2 && w.b.x < 0.2);
        builder.build(store.doc);
        const dragStepMs = time(15, () => { store.update('pull', d => void moveWallLine(d, [wall.id], 0.02)); builder.build(store.doc); });
        return {dragStepMs, parts: model.parts.length, triangles, items: Object.keys(doc.items).length, wholeModelMs: time(3, () => new HouseBuilder().build(doc))};`);
    // all pictures of the materials are painted
    await page.waitForTimeout(6000);

    const frames = async (what: () => Promise<void>): Promise<{fps: number; median: number; p95: number; worst: number; n: number}> => {
        await page.evaluate(() => {
            const w = window as unknown as {ticks: number[]; ticking: boolean};
            w.ticks = [];
            w.ticking = true;
            const tick = (t: number) => { w.ticks.push(t); if (w.ticking) requestAnimationFrame(tick); };
            requestAnimationFrame(tick);
        });
        await what();
        const ticks = await page.evaluate(() => {
            const w = window as unknown as {ticks: number[]; ticking: boolean};
            w.ticking = false;
            return w.ticks;
        });
        const gaps = ticks.slice(1).map((t, i) => t - ticks[i]!).toSorted((a, b) => a - b), pick = (q: number) => Math.round(gaps[Math.floor((gaps.length - 1) * q)]! * 10) / 10;
        return {fps: Math.round((gaps.length * 1000) / gaps.reduce((a, b) => a + b, 0)), median: pick(0.5), p95: pick(0.95), worst: pick(1), n: gaps.length};
    };

    // orbiting with everything on: roof, furniture, garden
    await page.locator('sh-top-bar [data-layout="3d"]').click();
    await ed(page, "editor.set({levels: 'all', showRoof: true, showCeilings: true, quality: 'high'})");
    await page.waitForTimeout(1500);
    const box = (await page.locator('sh-view3d').boundingBox())!, cx = box.x + box.width / 2;
    const orbit = await frames(async () => {
        await page.mouse.move(cx, box.y + 60);
        await page.mouse.down({button: 'right'});
        for (let i = 0; i < 120; i++) await page.mouse.move(cx + Math.sin(i / 19) * 260, box.y + 60 + (i % 40), {steps: 1});
        await page.mouse.up({button: 'right'});
    });

    // pulling the west wall in the plan, both views side by side
    const drag = async (layout: string) => {
        await page.locator(`sh-top-bar [data-layout="${layout}"]`).click();
        // the plan has its new width before it is asked to fit
        await calm(page);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Home');
        await page.waitForTimeout(700);
        await calm(page);
        const before = JSON.stringify((await doc(page)).walls), from = await at(page, 0.18, 3.6);
        await page.mouse.move(from.x, from.y);
        await page.screenshot({path: test.info().outputPath(`before-${layout}.png`)});
        const f = await frames(async () => {
            await page.mouse.down();
            for (let i = 0; i < 90; i++) await page.mouse.move(from.x - 40 * Math.sin((i / 90) * Math.PI * 0.8), from.y, {steps: 1});
            await page.mouse.up();
        });
        expect(JSON.stringify((await doc(page)).walls) !== before, `${layout}: the wall has moved`).toBe(true);
        // the numbers went with the drag; the line below says that typing one still corrects it
        const said = page.locator('sh-status-bar #hint').getByText(/korrigieren|correct/);
        await expect(said).toBeVisible();
        const moved = JSON.stringify((await doc(page)).walls);
        await page.keyboard.type('9');
        await expect(page.locator('sh-hud input').filter({visible: true})).toHaveCount(1);
        await page.keyboard.press('Enter');
        expect(JSON.stringify((await doc(page)).walls) !== moved, `${layout}: the number corrects`).toBe(true);
        // one step, and what is undone cannot be corrected any more
        await page.keyboard.press('Control+z');
        expect(JSON.stringify((await doc(page)).walls)).toBe(before);
        await expect(said).toHaveCount(0, {timeout: 1000});
        return f;
    };
    const wall2d = await drag('2d'), wallSplit = await drag('split');
    const renderer = await page.evaluate(() => {
        const g = document.createElement('canvas').getContext('webgl2')!, x = g.getExtension('WEBGL_debug_renderer_info');
        return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER));
    });
    console.log(JSON.stringify({renderer, built, orbit, wall2d, wallSplit}, null, 1));
    // far above what is wanted (a picture in 16 ms): only to notice when something breaks
    expect(built['wholeModelMs']).toBeLessThan(5000);
    expect(orbit.median).toBeLessThan(400);
    expect(wallSplit.median).toBeLessThan(800);
});

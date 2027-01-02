import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

// Pipes, hoses and cables that are in a house: seen at their place in both views, taken, moved, deleted, brought back, kept.
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    await stands(page, 1200);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};
type View = HTMLElementTagNameMap['sh-view3d'];

async function start(page: Page, layout: '2d' | 'split' | '3d'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, get = (path: string) => import(/* @vite-ignore */ path) as Promise<Record<string, (...a: unknown[]) => unknown>>;
        const [{emptyHome}, {addHouseBlock}] = [await get('/src/model/doc.ts'), await get('/src/model/commands/index.ts')] as [Record<string, (...a: unknown[]) => unknown>, Record<string, (...a: unknown[]) => unknown>];
        const doc = emptyHome!('Leitungen') as typeof editor.store.doc, levelId = doc.levels[0]!.id;
        addHouseBlock!(doc, {x: 0, y: 0, w: 8, h: 6}, {full: 1, knee: null, roof: 'none'});
        const add = (id: string, medium: string, kind: string, diameter: number, points: number[][], more = {}) => {
            doc.lines[id] = {id, levelId, medium, kind, diameter, points: points.map(([x, y, z]) => ({x, y, z})), ...more} as never;
        };
        add('hose', 'garden', 'hose', 0.026, [[1, 6.3, 0.5], [1, 6.3, -0.13], [1, 8, -0.13], [4, 8.6, -0.13], [6.5, 7.4, -0.13]]);
        add('drip', 'garden', 'drip', 0.016, [[1.5, 9.4, -0.14], [7, 9.4, -0.14], [7, 10, -0.14], [1.5, 10, -0.14]]);
        add('cable', 'power', 'cable', 0.012, [[0.4, 1, 0.3], [0.4, 0.4, 0.3], [5, 0.4, 0.3], [5, 0.4, 1.05]]);
        add('data', 'data', 'cable', 0.0075, [[0.45, 1.2, 0.3], [0.45, 0.45, 0.4], [6.8, 0.45, 0.4]]);
        add('wifi', 'data', 'radio', 0, [[6.8, 0.45, 0.4], [4, 4, 1]]);
        add('water', 'water', 'pipe', 0.022, [[0.6, 5, 0.1], [2.5, 5, 0.1], [2.5, 5, 2.4], [2.5, 3, 2.4]]);
        add('gas', 'gas', 'pipe', 0.028, [[0.4, 4, 1], [3.5, 4, 1]]);
        add('flow', 'heat', 'pipe', 0.018, [[4.5, 5, 0.05], [7, 5, 0.05], [7, 2, 0.05]], {role: 'flow'});
        add('duct', 'air', 'duct', 0.125, [[5.4, 1.5, 2.2], [7.5, 1.5, 2.2]]);
        add('wall', 'power', 'cable', 0.01, [[7.8, 1, 0.3], [7.8, 5, 0.3]]);
        editor.store.load(doc);
        editor.setTool('select');
        // pipes and cables are hidden until somebody wants to see them
        editor.set({layout, quality: 'low', shownLines: ['power', 'water', 'heating', 'data', 'garden', 'air']} as never);
    }, layout);
    if (layout !== '2d') await stands(page, 1000);
    return errors;
}
const ids = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.lines));
const points = (page: Page, id: string) => page.evaluate(id => window.sourhouse.editor.store.doc.lines[id]!.points.map(p => [p.x, p.y, p.z]), id);
const chosen = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.selection.map(s => `${s.kind} ${s.id}`).join());
const theme = (page: Page, name: 'light' | 'dark') => page.evaluate(name => window.sourhouse.editor.set({theme: name} as never), name);

test('on the plan a line is taken, moved as a whole, brought back and deleted; the panel names it', async ({page}) => {
    const errors = await start(page, '2d'), plan = page.locator('sh-plan');
    const at = (p: {x: number; y: number}) => plan.evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), p);
    await expect(plan.locator('.line.m-garden')).toHaveCount(2);
    await shot(page, 'plan-light');
    await theme(page, 'dark');
    await shot(page, 'plan-dark');
    await theme(page, 'light');
    const before = await points(page, 'gas'), a = await at({x: 1, y: 4}), b = await at({x: 1.6, y: 3.4});
    await page.mouse.click(a.x, a.y);
    await expect.poll(() => chosen(page)).toBe('line gas');
    await expect(page.locator('sh-inspector header')).toContainText('Leitung');
    await expect(page.locator('sh-inspector header')).toContainText('Gasrohr');
    await shot(page, 'plan-selected');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 4});
    await page.mouse.move(b.x, b.y, {steps: 4});
    await page.mouse.up();
    const after = await points(page, 'gas'), by = [after[0]![0]! - before[0]![0]!, after[0]![1]! - before[0]![1]!];
    expect(by[0]).toBeGreaterThan(0.3);
    expect(by[1]).toBeLessThan(-0.3);
    // as it is, its height too
    expect(after.map(p => p.map(v => +v!.toFixed(4)))).toEqual(before.map(([x, y, z]) => [x! + by[0]!, y! + by[1]!, z!].map(v => +v.toFixed(4))));
    await page.keyboard.press('Control+z');
    expect(await points(page, 'gas')).toEqual(before);
    // one that runs in a wall is there too
    const w = await at({x: 7.8, y: 3});
    await page.mouse.click(w.x, w.y);
    await expect.poll(() => chosen(page)).toBe('line wall');
    await page.keyboard.press('Delete');
    expect(await ids(page)).not.toContain('wall');
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toContain('wall');
    expect(errors).toEqual([]);
});

test('in 3D it lies at its height and is taken beside itself too', async ({page}) => {
    const errors = await start(page, '3d'), view = page.locator('sh-view3d');
    await shot(page, '3d-light');
    const at = (x: number, y: number, h: number) => view.evaluate((v: View, [x, y, h]) => {
        const {camera} = v.rig, p = camera.position.clone().set(x!, h!, y!).project(camera), r = v.getBoundingClientRect();
        return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height};
    }, [x, y, h]);
    const p = await at(2.5, 8.3, -0.13);
    await page.mouse.click(p.x, p.y + 3);
    await expect.poll(() => chosen(page)).toBe('line hose');
    await shot(page, '3d-selected');
    await page.keyboard.press('Delete');
    expect(await ids(page)).not.toContain('hose');
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toContain('hose');
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await theme(page, 'dark');
    await shot(page, '3d-dark');
    expect(errors).toEqual([]);
});

// Drawing. An empty garden and a house with one room, so nothing but the walls can be caught.
async function blank(page: Page, layout: '2d' | '3d'): Promise<string[]> {
    const errors = await start(page, layout);
    await page.evaluate(() => window.sourhouse.editor.store.update('bare', d => { d.lines = {}; }));
    return errors;
}
const take = (page: Page, medium: string, kind: string) => page.evaluate(o => window.sourhouse.editor.setTool('line', o as never), {medium, kind});
const only = (page: Page) => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.lines)[0]?.points.map(p => [p.x, p.y, p.z]) ?? []);

test('a hose is drawn on the plan with typed lengths, one piece is corrected at its number, and all of it is undone', async ({page}) => {
    const errors = await blank(page, '2d'), plan = page.locator('sh-plan');
    const at = (x: number, y: number) => plan.evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
    await page.keyboard.press('l');
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.tool?.id)).toBe('line');
    await take(page, 'garden', 'hose');
    const middle = await at(4, 3);
    await page.mouse.move(middle.x, middle.y);
    for (let i = 0; i < 8; i++) await page.mouse.wheel(0, 120);
    await expect.poll(() => at(4, 12).then(p => p.y)).toBeLessThan(840);
    const a = await at(1, 7.5), b = await at(3, 7.5);
    await page.mouse.move(a.x - 5, a.y);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.up();
    await page.mouse.move(b.x, b.y, {steps: 4});
    await page.keyboard.type('4,2');
    await page.keyboard.press('Enter');
    // on to the north: a piece with a right angle and a length of its own
    const c = await at(5.2, 9);
    await page.mouse.move(c.x, c.y, {steps: 4});
    await page.keyboard.type('3,3');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect.poll(() => ids(page).then(x => x.length)).toBe(1);
    const p = await only(page), long = (i: number) => Math.hypot(...[0, 1, 2].map(k => p[i + 1]![k]! - p[i]![k]!));
    expect(p).toHaveLength(3);
    expect(long(0)).toBeCloseTo(4.2, 4);
    expect(long(1)).toBeCloseTo(3.3, 4);
    await shot(page, 'plan-drawn');
    // what the number says is what it becomes
    const chip = (await plan.locator('svg text', {hasText: '4,20 m'}).first().boundingBox())!;
    await page.mouse.click(chip.x + chip.width / 2, chip.y + chip.height / 2);
    await page.keyboard.type('5');
    await page.keyboard.press('Enter');
    await expect.poll(async () => +(await only(page).then(p => Math.hypot(p[1]![0]! - p[0]![0]!, p[1]![1]! - p[0]![1]!))).toFixed(4)).toBe(5);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toEqual([]);
    expect(errors).toEqual([]);
});

test('in 3D a cable is laid on a wall, its height typed; it stays on the wall, and undo takes it away', async ({page}) => {
    const errors = await blank(page, '3d'), view = page.locator('sh-view3d');
    await view.evaluate((v: View) => v.rig.fly({position: v.rig.position.clone().set(4, 1.3, 5.4), yaw: 0, pitch: 0}, 3, 0));
    await stands(page, 600);
    const at = (x: number, y: number, h: number) => view.evaluate((v: View, [x, y, h]) => {
        const {camera} = v.rig, p = camera.position.clone().set(x!, h!, y!).project(camera), r = v.getBoundingClientRect();
        return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height};
    }, [x, y, h]);
    const face = 0.365, out = face + 0.005;
    await take(page, 'power', 'cable');
    const go = async (x: number, h: number) => {
        const p = await at(x, face, h);
        await page.mouse.move(p.x - 5, p.y - 4);
        await page.mouse.move(p.x, p.y, {steps: 3});
    };
    await go(3, 0.5);
    await page.mouse.down();
    await page.mouse.up();
    await go(4.5, 0.5);
    await page.mouse.down();
    await page.mouse.up();
    // up the wall: a digit would be the length, Tab is the height
    await go(4.5, 1.3);
    await page.keyboard.press('Tab');
    await page.keyboard.type('1,05');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect.poll(() => ids(page).then(x => x.length)).toBe(1);
    const p = await only(page);
    expect(p.length).toBeGreaterThanOrEqual(3);
    for (const q of p) expect(q[1]).toBeCloseTo(out, 4);
    expect(p[0]![2]).toBeCloseTo(p[1]![2]!, 4);
    expect(p.at(-1)![2]).toBeCloseTo(1.05, 4);
    await shot(page, '3d-laid');
    await page.keyboard.press('Control+z');
    expect(await ids(page)).toEqual([]);
    expect(errors).toEqual([]);
});

test('a cable on the walls goes along while a corner is pulled and the storey gets higher, and is back with one step each', async ({page}) => {
    const errors = await blank(page, '2d'), plan = page.locator('sh-plan');
    // along the north wall, whose inner face is at 0.365, round the corner and down the east wall to a switch
    await page.evaluate(() => window.sourhouse.editor.store.update('cable', d => {
        const levelId = d.levels[0]!.id, r = 0.01, y = 0.365 + r, x = 8 - 0.365 - r;
        d.lines['on'] = {id: 'on', levelId, medium: 'power', kind: 'cable', diameter: 2 * r, points: [{x: 1, y, z: 0.3}, {x: 1, y, z: 2.3}, {x, y, z: 2.3}, {x, y: 4, z: 2.3}, {x, y: 4, z: 1.05}]};
    }));
    const before = await points(page, 'on');
    const corner = await page.evaluate(() => {
        const {store} = window.sourhouse.editor, walls = Object.values(store.doc.walls), x = Math.max(...walls.flatMap(w => [w.a.x, w.b.x])), y = Math.min(...walls.flatMap(w => [w.a.y, w.b.y]));
        store.select([{kind: 'wall', id: walls.find(w => Math.abs(w.a.y - y) < 0.01 && Math.abs(w.b.y - y) < 0.01)!.id}]);
        return {x, y};
    });
    const at = (x: number, y: number) => plan.evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
    /** how far each point is from the face of the nearest wall */
    const off = () => page.evaluate(() => {
        const {doc} = window.sourhouse.editor.store;
        return doc.lines['on']!.points.map(p => Math.min(...Object.values(doc.walls).map(w => {
            const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
            return Math.abs(Math.abs(((w.b.x - w.a.x) * (p.y - w.a.y) - (w.b.y - w.a.y) * (p.x - w.a.x)) / l) - w.thickness / 2 - 0.01);
        })));
    });
    await shot(page, 'follow-before');
    const a = await at(corner.x, corner.y), b = await at(corner.x + 0.4, corner.y + 1.2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.keyboard.down('Alt');
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, {steps: 4});
    await page.mouse.move(b.x, b.y, {steps: 4});
    const during = await points(page, 'on');
    expect(during).not.toEqual(before);
    expect(Math.max(...await off())).toBeLessThan(0.001);
    await shot(page, 'follow-pulling');
    await page.mouse.up();
    await page.keyboard.up('Alt');
    const pulled = await points(page, 'on');
    expect(Math.max(...await off())).toBeLessThan(0.001);
    expect(pulled.map(p => p[2])).toEqual(before.map(p => p[2]));
    await shot(page, 'follow-pulled');
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, get = (path: string) => import(/* @vite-ignore */ path) as Promise<Record<string, (...a: unknown[]) => unknown>>, {setLevelHeight} = await get('/src/model/commands/index.ts');
        editor.store.update('higher', d => setLevelHeight!(d, d.levels[0]!.id, 2.8));
    });
    expect((await points(page, 'on')).map(p => p[2])).toEqual([0.3, 2.6, 2.6, 2.6, 1.05]);
    await page.evaluate(() => { window.sourhouse.editor.store.select([]); window.sourhouse.editor.set({layout: '3d'} as never); });
    await shot(page, 'follow-3d');
    await theme(page, 'dark');
    await shot(page, 'follow-3d-dark');
    await page.keyboard.press('Control+z');
    expect(await points(page, 'on')).toEqual(pulled);
    await page.keyboard.press('Control+z');
    expect(await points(page, 'on')).toEqual(before);
    expect(errors).toEqual([]);
});

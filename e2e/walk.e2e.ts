// In and out of the house on foot as a person does it: by the button beside the compass, by key, by search, by putting the figure down.
import {expect, test, type Page} from '@playwright/test';

type View = HTMLElementTagNameMap['sh-view3d'];
async function start(page: Page, layout: '2d' | 'split' | '3d' = 'split'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.setTool('select');
        editor.set({layout});
    }, layout);
    await page.waitForTimeout(1500);
    return errors;
}
/** after a few pictures: on a busy machine a flight begins later than one looks */
const eye = (page: Page) => page.locator('sh-view3d').evaluate(async (v: View) => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return [...v.rig.position.toArray(), v.rig.yaw, v.rig.pitch];
});
const setting = (page: Page, key: 'camera' | 'layout') => page.evaluate(k => window.sourhouse.editor.settings[k], key);
/** the room over a point, or none */
const roomAt = (page: Page, p: number[]) => page.evaluate(async ([x, , z]) => {
    const {pointInPolygon} = await import(/* @vite-ignore */ '/src/geom/vec.ts' as string) as {pointInPolygon(p: {x: number; y: number}, q: readonly {x: number; y: number}[]): boolean};
    const s = window.sourhouse.editor.store;
    return Object.values(s.doc.rooms).find(r => r.levelId === s.levelId && pointInPolygon({x: x!, y: z!}, r.polygon))?.name ?? null;
}, p);
/** a flight goes on for as many pictures as it needs, and a busy machine makes few of them in a second */
const settled = async (page: Page) => {
    let last = '';
    await expect.poll(async () => { const now = JSON.stringify(await eye(page)), same = now === last; last = now; return same; }, {timeout: 20_000, intervals: [250]}).toBe(true);
};
const same = (a: number[], b: number[]) => a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 2));

test('the button beside the compass leads in and back to the same view', async ({page}) => {
    const errors = await start(page), button = page.locator('sh-view3d .walk');
    await settled(page);
    const before = await eye(page);
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await settled(page);
    const p = await eye(page);
    expect(p[1]).toBeCloseTo(1.65, 1);
    // nothing is selected: the biggest room
    expect(await roomAt(page, p)).toBe('Wohnen, Essen, Kochen');
    await button.click();
    await settled(page);
    expect(await setting(page, 'camera')).toBe('orbit');
    same(before, await eye(page));
    expect(errors).toEqual([]);
});

test('N leads into the selected room, Esc and N lead out', async ({page}) => {
    await start(page);
    await settled(page);
    const before = await eye(page);
    await page.evaluate(() => {
        const s = window.sourhouse.editor.store;
        s.select([{kind: 'room', id: Object.values(s.doc.rooms).find(r => r.name === 'Arbeiten')!.id}]);
    });
    for (const out of ['Escape', 'n']) {
        await page.keyboard.press('n');
        await settled(page);
        expect(await setting(page, 'camera')).toBe('walk');
        expect(await roomAt(page, await eye(page))).toBe('Arbeiten');
        await page.keyboard.press(out);
        await settled(page);
        expect(await setting(page, 'camera')).toBe('orbit');
        same(before, await eye(page));
    }
});

test('from the plan alone the walk opens the 3D view and closes it again; search and view menu know it', async ({page}) => {
    await start(page, '2d');
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('gehen');
    await page.keyboard.press('Enter');
    await expect(page.locator('sh-view3d .walk')).toBeVisible();
    expect(await setting(page, 'camera')).toBe('walk');
    await settled(page);
    await page.keyboard.press('Escape');
    expect(await setting(page, 'layout')).toBe('2d');
    await page.locator('sh-top-bar').getByRole('button', {name: 'Ansicht'}).click();
    await page.locator('sh-view-options [data-key=walk]').click();
    expect([await setting(page, 'camera'), await setting(page, 'layout')]).toEqual(['walk', '3d']);
    // it does not come back by itself
    await page.reload();
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    expect(await setting(page, 'camera')).toBe('orbit');
});

test('the figure is put down on a floor, in the plan and in 3D', async ({page}) => {
    await start(page);
    await settled(page);
    const before = await eye(page), from = (await page.locator('sh-view3d .walk').boundingBox())!;
    const drag = async (x: number, y: number) => {
        await page.mouse.move(from.x + 20, from.y + 20);
        await page.mouse.down();
        await page.mouse.move(from.x + 60, from.y - 40, {steps: 4});
        await page.mouse.move(x, y, {steps: 6});
        await page.mouse.up();
        await expect.poll(() => setting(page, 'camera')).toBe('walk');
        await settled(page);
    };
    // in the hall
    const goal = await page.evaluate(() => {
        const r = Object.values(window.sourhouse.editor.store.doc.rooms).find(r => r.name === 'Diele')!.polygon;
        return {x: (Math.min(...r.map(p => p.x)) + Math.max(...r.map(p => p.x))) / 2, y: Math.min(...r.map(p => p.y)) + 0.9};
    });
    const onPlan = await page.locator('sh-plan').evaluate((e: HTMLElementTagNameMap['sh-plan'], g) => {
        const b = e.getBoundingClientRect(), v = e.viewport;
        return {x: b.x + (g.x - v.x) * v.scale, y: b.y + (g.y - v.y) * v.scale};
    }, goal);
    await drag(onPlan.x, onPlan.y);
    let p = await eye(page);
    expect(Math.hypot(p[0]! - goal.x, p[2]! - goal.y)).toBeLessThan(0.8);
    await page.keyboard.press('Escape');
    await settled(page);
    same(before, await eye(page));
    const in3d = await page.locator('sh-view3d').evaluate((v: View, g) => {
        const q = v.rig.camera.position.clone().set(g.x, 0, g.y).project(v.rig.camera), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, goal);
    await drag(in3d.x, in3d.y);
    p = await eye(page);
    expect(Math.hypot(p[0]! - goal.x, p[2]! - goal.y)).toBeLessThan(0.8);
    // back in the hand is the pointer
    expect(await page.evaluate(() => window.sourhouse.editor.tool?.id)).toBe('select');
});

/** is there a piece of furniture around this point, by its box, at the height of a knee */
const inItem = (page: Page, p: number[]) => page.evaluate(([x, , z]) => {
    const s = window.sourhouse.editor.store;
    return Object.values(s.doc.items).filter(i => {
        const a = -i.rotation * Math.PI / 180, dx = x! - i.x, dy = z! - i.y;
        return i.levelId === s.levelId && i.elevation < 0.3 && i.h > 0.3 && Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < i.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < i.d / 2;
    }).map(i => i.type);
}, p);
const sofaOf = (page: Page) => page.evaluate(() => { const i = Object.values(window.sourhouse.editor.store.doc.items).find(i => /sofa/.test(i.type))!; return {x: i.x, y: i.y}; });

test('furniture stops the walker; a click on it leads to its side', async ({page}) => {
    test.setTimeout(90_000);
    await start(page, '3d');
    await page.keyboard.press('n');
    await settled(page);
    const sofa = await sofaOf(page), from = await eye(page);
    expect(await inItem(page, from)).toEqual([]);
    // straight at the sofa from where one is, from everywhere around: never through it
    for (const turn of [0, 2, 4]) {
        await page.locator('sh-view3d').evaluate((v: View, [x, y, turn]) => {
            const p = v.rig.position;
            v.rig.yaw = Math.atan2(x! - p.x, -(y! - p.z)) + turn! * 0.15;
        }, [sofa.x, sofa.y, turn]);
        await page.keyboard.down('w');
        for (let i = 0; i < 10; i++) {
            await page.waitForTimeout(150);
            expect((await inItem(page, await eye(page))).filter(x => /sofa|table|tisch|shelf|bookcase/.test(x))).toEqual([]);
        }
        await page.keyboard.up('w');
    }
    // to the middle of the sofa: one stands beside it
    await page.locator('sh-view3d').evaluate((v: View, s) => {
        const p = v.rig.position;
        v.rig.yaw = Math.atan2(s.x - p.x, -(s.y - p.z));
        v.rig.pitch = -0.5;
        v.invalidate();
    }, sofa);
    await page.waitForTimeout(300);
    const at = await page.locator('sh-view3d').evaluate((v: View, g) => {
        const q = v.rig.camera.position.clone().set(g.x, 0.45, g.y).project(v.rig.camera), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, sofa);
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(400);
    await settled(page);
    expect((await inItem(page, await eye(page))).filter(x => /sofa/.test(x))).toEqual([]);
});

test('a click on the terrace leads through the door and its curtain', async ({page}) => {
    test.setTimeout(60_000);
    await start(page, '3d');
    await page.keyboard.press('n');
    await settled(page);
    // before the sliding door, beside its open half
    await page.evaluate(() => window.sourhouse.editor.eye!.steer({p: {x: 2.3, y: 7.8}}));
    await settled(page);
    const g = {x: 2.9, y: 10.2};
    const at = await page.locator('sh-view3d').evaluate(async (v: View, g) => {
        const p = v.rig.position;
        v.rig.yaw = Math.atan2(g.x - p.x, -(g.y - p.z));
        v.rig.pitch = -0.35;
        v.invalidate();
        await new Promise(r => setTimeout(r, 300));
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        const q = v.rig.camera.position.clone().set(g.x, 0, g.y).project(v.rig.camera), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, g);
    await page.mouse.click(at.x, at.y);
    await expect.poll(async () => (await eye(page))[2], {timeout: 15_000}).toBeGreaterThan(9);
    expect(await roomAt(page, await eye(page))).toBeNull();
});

test('the plan shows who walks, moves and turns them', async ({page}) => {
    await start(page);
    const eyeOnPlan = page.locator('sh-walk-eye .dot');
    await expect(eyeOnPlan).toHaveCount(0);
    await page.keyboard.press('n');
    await settled(page);
    await expect(eyeOnPlan).toBeVisible();
    const p = await eye(page), d = (await eyeOnPlan.boundingBox())!;
    const onPlan = (x: number, y: number) => page.locator('sh-plan').evaluate((e: HTMLElementTagNameMap['sh-plan'], [x, y]) => e.clientOf({x: x!, y: y!}), [x, y]);
    const at = await onPlan(p[0]!, p[2]!);
    expect(Math.hypot(d.x + d.width / 2 - at.x, d.y + d.height / 2 - at.y)).toBeLessThan(2);
    // into the study
    const goal = await page.evaluate(() => {
        const r = Object.values(window.sourhouse.editor.store.doc.rooms).find(r => r.name === 'Arbeiten')!.polygon;
        return {x: r.reduce((n, q) => n + q.x, 0) / r.length, y: r.reduce((n, q) => n + q.y, 0) / r.length};
    }), to = await onPlan(goal.x, goal.y);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, {steps: 8});
    await page.mouse.up();
    await settled(page);
    let q = await eye(page);
    expect(await roomAt(page, q)).toBe('Arbeiten');
    expect(q[1]).toBeCloseTo(1.65, 1);
    // the cone: look west
    const now = await onPlan(q[0]!, q[2]!), yaw = q[3]!;
    await page.mouse.move(now.x + 40 * Math.sin(yaw), now.y - 40 * Math.cos(yaw));
    await page.mouse.down();
    await page.mouse.move(now.x - 60, now.y - 5, {steps: 5});
    await page.mouse.move(now.x - 60, now.y, {steps: 2});
    await page.mouse.up();
    await settled(page);
    q = await eye(page);
    expect(Math.sin(q[3]!)).toBeLessThan(-0.99);
    expect(await setting(page, 'camera')).toBe('walk');
    await page.keyboard.press('Escape');
    await expect(eyeOnPlan).toHaveCount(0);
});

test('the sun beside the compass, the fan in the storey bar, and what the mouse does in 3D', async ({page}) => {
    await start(page, '3d');
    const view = (await page.locator('sh-view3d').boundingBox())!, before = await eye(page);
    await page.locator('sh-view3d sh-sun button').click();
    await page.locator('sh-sun input[type=range]').fill('20');
    expect(await page.evaluate(() => window.sourhouse.editor.settings.time)).toBe(20);
    same(before, await eye(page));
    // it stays while one works at the slider, and goes with a press beside it
    await expect(page.locator('sh-sun sh-daylight')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-sun sh-daylight')).toHaveCount(0);
    const fan = page.locator('sh-level-bar .fan');
    await fan.click();
    expect(await page.evaluate(() => window.sourhouse.editor.settings.levels)).toBe('exploded');
    await fan.click();
    expect(await page.evaluate(() => window.sourhouse.editor.settings.levels)).toBe('current');
    await settled(page);
    const x = view.x + view.width / 2, y = view.y + view.height / 2;
    await page.mouse.move(x, y);
    await expect(page.locator('sh-status-bar #hint')).toContainText('drehen');
    // 50 pixels upwards tip the view by a few degrees, not to the ground
    const a = await eye(page);
    await page.mouse.down();
    await page.mouse.move(x, y - 50, {steps: 10});
    await page.waitForTimeout(150);
    await page.mouse.up();
    await settled(page);
    const tipped = Math.abs((await eye(page))[4]! - a[4]!) * 180 / Math.PI;
    expect(tipped).toBeGreaterThan(4);
    expect(tipped).toBeLessThan(10);
});

test('a click on a wall leads before it, not to it, and turns to it', async ({page}) => {
    test.setTimeout(60_000);
    await start(page, '3d');
    await page.keyboard.press('n');
    await settled(page);
    const click = async (g: {x: number; y: number; z: number}) => {
        const at = await page.locator('sh-view3d').evaluate(async (v: View, g) => {
            v.rig.yaw = Math.atan2(g.x - v.rig.position.x, -(g.z - v.rig.position.z)) + 0.2;
            v.rig.pitch = 0;
            v.invalidate();
            await new Promise(r => setTimeout(r, 300));
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
            const q = v.rig.camera.position.clone().set(g.x, g.y, g.z).project(v.rig.camera), b = v.getBoundingClientRect();
            return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
        }, g);
        await page.mouse.click(at.x, at.y);
        await page.waitForTimeout(500);
        await settled(page);
        return eye(page);
    };
    // the back wall of the study, from its middle
    const room = await page.evaluate(() => {
        const s = window.sourhouse.editor.store, r = Object.values(s.doc.rooms).find(r => r.name === 'Arbeiten')!.polygon, xs = r.map(p => p.x), ys = r.map(p => p.y);
        return {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)};
    });
    await page.evaluate(r => window.sourhouse.editor.eye!.steer({p: {x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2}}), room);
    await settled(page);
    const goal = {x: room.x1, y: 2.2, z: (room.y0 + room.y1) / 2}, p = await click(goal);
    expect(room.x1 - p[0]!).toBeGreaterThan(0.6);
    const off = p[3]! - Math.atan2(goal.x - p[0]!, -(goal.z - p[2]!));
    expect(Math.cos(off)).toBeGreaterThan(0.95);
});

test('fanned out one looks from the side, and afterwards as before', async ({page}) => {
    await start(page, '3d');
    const v = (await page.locator('sh-view3d').boundingBox())!, x = v.x + v.width / 2, y = v.y + v.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, {steps: 4});
    await page.waitForTimeout(100);
    await page.mouse.up();
    await settled(page);
    const before = await eye(page), fan = page.locator('sh-level-bar .fan');
    await fan.click();
    await settled(page);
    expect((await eye(page))[4]!).toBeGreaterThan(-0.45);
    await fan.click();
    await settled(page);
    same(before, await eye(page));
});

for (const preset of ['quarter-landing', 'quarter-winder', 'winder-ends', 'half-landing', 'spiral'] as const) test(`one click on a stair leads to its other end, and W keeps to it: ${preset}`, async ({page}) => {
    test.setTimeout(90_000);
    const errors = await start(page, '3d');
    await page.evaluate(async preset => {
        const {editor} = window.sourhouse, {stairPreset} = await import(/* @vite-ignore */ '/src/geom/stairs.ts' as string) as typeof import('../src/geom/stairs.ts');
        const {demoHome} = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as typeof import('../src/model/demo.ts');
        const doc = structuredClone(demoHome()), low = {...doc.levels.find(l => l.elevation === 0)!, id: 'low'}, high = {...low, id: 'high', name: 'OG', elevation: 2.8};
        for (const list of [doc.walls, doc.openings, doc.items, doc.stairs, doc.roofs, doc.rooms, doc.zones, doc.barriers, doc.dormers, doc.roofWindows]) for (const id in list) delete (list as Record<string, unknown>)[id];
        doc.levels = [low, high];
        const c = [[0, 0], [12, 0], [12, 11], [0, 11]].map(([x, y]) => ({x: x!, y: y!}));
        for (const levelId of ['low', 'high']) c.forEach((a, i) => { doc.walls[levelId + i] = {id: levelId + i, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.365}; });
        const p = stairPreset(preset)!;
        doc.stairs.s = {id: 's', levelId: 'low', x: 5, y: 7.5, rotation: 0, preset, segments: p.segments(2.8, p.width), width: p.width, style: 'closed', railing: 'both', treads: {material: 'parquet'}};
        editor.store.load(doc);
        editor.store.setLevel('low');
    }, preset);
    await page.keyboard.press('n');
    await settled(page);
    const steps = await page.evaluate(async () => {
        const {stairLayoutOf} = await import(/* @vite-ignore */ '/src/geom/stairs.ts' as string) as typeof import('../src/geom/stairs.ts');
        const {doc} = window.sourhouse.editor.store, l = stairLayoutOf(doc, doc.stairs.s!);
        return {treads: l.steps.map(s => ({x: s.polygon.reduce((n, p) => n + p.x, 0) / s.polygon.length, y: s.z, z: s.polygon.reduce((n, p) => n + p.y, 0) / s.polygon.length})), line: l.walkingLine, outline: l.outline};
    });
    const put = async (x: number, y: number) => {
        await page.evaluate(p => window.sourhouse.editor.eye!.steer({p}), {x, y});
        await settled(page);
    };
    const click = async (g: {x: number; y: number; z: number}) => {
        const at = await page.locator('sh-view3d').evaluate(async (v: View, g) => {
            const p = v.rig.position;
            v.rig.yaw = Math.atan2(g.x - p.x, -(g.z - p.z));
            v.rig.pitch = Math.atan2(g.y - p.y, Math.hypot(g.x - p.x, g.z - p.z));
            v.invalidate();
            await new Promise(r => setTimeout(r, 300));
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
            const b = v.getBoundingClientRect();
            return {x: b.x + b.width / 2, y: b.y + b.height / 2};
        }, g);
        await page.mouse.click(at.x, at.y);
    };
    const height = async () => (await eye(page))[1]!;
    await put(5, 8.8);
    await click(steps.treads[1]!);
    await expect.poll(height, {timeout: 20_000}).toBeCloseTo(2.8 + 1.65, 1);
    await settled(page);
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId)).toBe('high');
    await click(steps.treads.at(-1)!);
    await expect.poll(height, {timeout: 20_000}).toBeCloseTo(1.65, 1);
    await settled(page);
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId)).toBe('low');
    // with W, straight on and never turning: up the first steps, and over no side of the stair
    await put(5, 8.3);
    await page.locator('sh-view3d').evaluate((v: View) => { v.rig.yaw = 0.25; });
    await page.keyboard.down('w');
    for (let i = 0; i < 12; i++) {
        await page.waitForTimeout(200);
        const [x, y, z] = await eye(page) as [number, number, number];
        const inside = steps.outline.reduce((odd, a, k) => {
            const b = steps.outline[(k + 1) % steps.outline.length]!;
            return (a.y > z) !== (b.y > z) && x < ((b.x - a.x) * (z - a.y)) / (b.y - a.y) + a.x ? !odd : odd;
        }, false);
        if (y > 1.65 + 0.3 && y < 1.65 + 2.6) expect(inside).toBe(true);
    }
    await page.keyboard.up('w');
    expect(await height()).toBeGreaterThan(1.65 + 0.3);
    expect(errors).toEqual([]);
});

test('on foot one sees at least 70 degrees to the sides, also in half a window', async ({page}) => {
    await start(page);
    await page.keyboard.press('n');
    await settled(page);
    const wide = () => page.evaluate(() => window.sourhouse.editor.eye!.fov * 180 / Math.PI);
    expect(await wide()).toBeGreaterThan(69);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'}));
    await settled(page);
    expect(await wide()).toBeGreaterThan(69);
    await page.keyboard.press('Escape');
    await settled(page);
    expect(await page.locator('sh-view3d').evaluate((v: View) => v.rig.camera.fov)).toBe(38);
});

/** a house on a slope: its garden is drawn one storey over the street and is bigger than the kitchen behind the garden door */
const onSlope = (page: Page) => page.evaluate(async () => {
    const {editor} = window.sourhouse, {emptyHome} = await import(/* @vite-ignore */ '/src/model/doc.ts' as string) as typeof import('../src/model/doc.ts');
    const {reconcileRooms} = await import(/* @vite-ignore */ '/src/geom/rooms.ts' as string) as typeof import('../src/geom/rooms.ts');
    const doc = emptyHome(), c = [[0, 0], [7, 0], [7, 8], [0, 8]].map(([x, y]) => ({x: x!, y: y!}));
    doc.site.groundElevation = -0.02;
    doc.levels = [{id: 'low', name: 'Untergeschoss', elevation: 0, height: 2.4, slab: 0.2}, {id: 'mid', name: 'Erdgeschoss', elevation: 2.6, height: 2.4, slab: 0.2}];
    for (const levelId of ['low', 'mid']) c.forEach((a, i) => { doc.walls[levelId + i] = {id: levelId + i, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.075}; });
    doc.openings.door = {id: 'door', wallId: 'mid0', kind: 'window', type: 'terrace', pos: 4.5, width: 2, height: 2.1, sill: 0.1, sashes: 2};
    reconcileRooms(doc, emptyHome());
    doc.rooms.garden = {id: 'garden', levelId: 'mid', name: 'Garten', auto: false, floor: {material: 'grass'}, ceiling: {material: 'paint'}, polygon: [{x: -0.1, y: -0.05}, {x: -0.1, y: -10}, {x: 7.1, y: -10}, {x: 7.1, y: -0.08}]};
    editor.store.load(doc);
    editor.store.setLevel('mid');
});
const storey = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.levelId);

test('from the garden through the big door into the kitchen, not into the cellar under it', async ({page}) => {
    const errors = await start(page, '3d');
    await onSlope(page);
    await page.keyboard.press('n');
    await settled(page);
    expect((await eye(page))[2]).toBeGreaterThan(0);
    for (const x of [4.2, 4.6, 5]) {
        await page.evaluate(x => window.sourhouse.editor.eye!.steer({p: {x, y: -1.2}, yaw: Math.PI}), x);
        await settled(page);
        await page.keyboard.down('w');
        await expect.poll(async () => (await eye(page))[2], {timeout: 15_000}).toBeGreaterThan(0.8);
        await page.keyboard.up('w');
        await settled(page);
        expect(await storey(page)).toBe('mid');
        expect((await eye(page))[1]).toBeCloseTo(2.6 + 1.65, 1);
    }
    // whoever is lost gets back into the house, and a storey button changes the storey
    await page.evaluate(() => window.sourhouse.editor.eye!.steer({p: {x: 2, y: -8}}));
    await settled(page);
    await page.locator('sh-view3d .home').click();
    await settled(page);
    expect((await eye(page))[2]).toBeGreaterThan(0);
    await page.locator('sh-level-bar [data-level=low]').click();
    await settled(page);
    expect(await storey(page)).toBe('low');
    expect((await eye(page))[1]).toBeCloseTo(1.65, 1);
    expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    test('a tap leads through the door, and the way back into the house is under the thumb', async ({page}) => {
        await start(page, '3d');
        await onSlope(page);
        await page.locator('sh-app nav [data-tab="3d"]').click();
        await page.evaluate(() => window.sourhouse.editor.walk({p: {x: 4.5, y: -4}}));
        await settled(page);
        const at = await page.locator('sh-view3d').evaluate(async (v: View) => {
            v.rig.yaw = Math.PI;
            v.rig.pitch = -0.2;
            v.invalidate();
            await new Promise(r => setTimeout(r, 400));
            const q = v.rig.camera.position.clone().set(4.5, 2.6, 2).project(v.rig.camera), b = v.getBoundingClientRect();
            return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
        });
        await page.touchscreen.tap(at.x, at.y);
        await expect.poll(async () => (await eye(page))[2], {timeout: 15_000}).toBeGreaterThan(1);
        await settled(page);
        expect(await storey(page)).toBe('mid');
        const home = (await page.locator('sh-view3d .home').boundingBox())!, bar = (await page.locator('sh-level-bar').boundingBox())!;
        expect(Math.min(home.width, home.height)).toBeGreaterThanOrEqual(40);
        expect(home.x + home.width).toBeLessThan(390);
        expect(home.x + home.width <= bar.x || home.y >= bar.y + bar.height).toBe(true);
        await page.locator('sh-view3d .home').tap();
        await settled(page);
        expect(await setting(page, 'camera')).toBe('walk');
    });
});

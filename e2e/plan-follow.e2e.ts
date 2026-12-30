// What one works on stays in the picture: typed sizes, wall chains, panels, the pointer at the edge.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';
import type {PlanView} from '../src/plan2d/plan-view.ts';

type W = Window & {sourhouse: {editor: Editor}};
test.use({locale: 'de-DE', viewport: {width: 1440, height: 900}});

const plan = (page: Page) => page.locator('sh-plan');
const view = (page: Page) => plan(page).evaluate(e => ({...(e as PlanView).viewport}));
const box = async (page: Page) => (await plan(page).boundingBox())!;
const doc = (page: Page): Promise<HomeDoc> => page.evaluate(() => (window as unknown as W).sourhouse.editor.store.doc);
/** The plan has done following: it stands still for a while and for several pictures. On a busy machine a time alone ends before the first of them. */
const settled = (page: Page) => plan(page).evaluate(async e => {
    const from = performance.now(), look = () => JSON.stringify([(e as PlanView).viewport, e.clientWidth, e.clientHeight]);
    for (let last = '', since = from, still = 0; still < 12 || performance.now() - since < 250 || performance.now() - from < 450;) {
        await new Promise(requestAnimationFrame);
        const now = look();
        if (now === last) still++;
        else [last, since, still] = [now, performance.now(), 0];
    }
});
/** Are the ends of all walls in the view? */
const inside = async (page: Page, margin = 0): Promise<boolean> => {
    const b = await box(page), pts = Object.values((await doc(page)).walls).flatMap(w => [w.a, w.b]);
    const at = await plan(page).evaluate((e, list) => list.map(p => (e as PlanView).clientOf(p)), pts);
    return at.length > 0 && at.every((p: Pt) => p.x > b.x + margin && p.x < b.x + b.width - margin && p.y > b.y + margin && p.y < b.y + b.height - margin);
};

test.beforeEach(async ({page}) => {
    await page.goto('/');
    await plan(page).waitFor();
    await settled(page);
});

test('an empty plan is wide enough for a house', async ({page}) => {
    const b = await box(page), v = await view(page);
    expect(b.width / v.scale).toBeGreaterThan(15.5);
});

test('a house of typed size stays in the picture, and is shown whole when it is done', async ({page}) => {
    const b = await box(page);
    await page.mouse.move(b.x + 60, b.y + b.height - 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 160, b.y + b.height - 150, {steps: 5});
    await page.mouse.up();
    await page.keyboard.press('Control+z');
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.setTool('house'));
    await page.mouse.click(b.x + 300, b.y + 500);
    await page.mouse.move(b.x + 330, b.y + 530, {steps: 3});
    await page.keyboard.type('14');
    await page.keyboard.press('Tab');
    await page.keyboard.type('12');
    await page.keyboard.press('Tab');
    await settled(page);
    expect(await inside(page)).toBe(true);
    await page.keyboard.press('Enter');
    await settled(page);
    expect(Object.keys((await doc(page)).walls).length).toBeGreaterThan(3);
    // with its chains
    expect(await inside(page, 30)).toBe(true);
});

test('a chain of typed walls: the end one goes on from is always there', async ({page}) => {
    const b = await box(page);
    await page.keyboard.press('w');
    await page.mouse.click(b.x + b.width - 160, b.y + 400);
    await page.mouse.move(b.x + b.width - 100, b.y + 400, {steps: 3});
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    await settled(page);
    expect(await inside(page, 20)).toBe(true);
    const walls = Object.values((await doc(page)).walls);
    expect(Math.max(...walls.map(w => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)))).toBeCloseTo(8, 0);
    // the next one is drawn from that end
    await expect(plan(page).locator('.overlay .o-line')).not.toHaveCount(0);
});

const load = (page: Page) => page.evaluate(async () => {
    const {planSeed} = await import(/* @vite-ignore */ `${location.origin}/e2e/plan-seed.ts`) as {planSeed: () => HomeDoc};
    const {editor} = (window as unknown as W).sourhouse;
    editor.setTool('select');
    editor.store.load(planSeed());
});

test('a panel takes room from the plan, not from the house', async ({page}) => {
    // below 1500 px the catalogue takes the inspector's place and the plan keeps its width
    await page.setViewportSize({width: 1520, height: 900});
    await load(page);
    await settled(page);
    const before = await view(page);
    await page.locator('sh-tool-rail').getByText('Katalog').click();
    await settled(page);
    expect(await inside(page, 40)).toBe(true);
    expect((await view(page)).scale).toBeLessThan(before.scale);
    // moved by hand: the middle stays, and what was in the picture too
    const b = await box(page);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.wheel(0, 120);
    await settled(page);
    await page.locator('sh-tool-rail').getByText('Katalog').click();
    await settled(page);
    expect(await inside(page)).toBe(true);
});

test('a wall dragged against the edge gets more ground, slowly, and the other side stays', async ({page}) => {
    await load(page);
    await settled(page);
    const b = await box(page), v = await view(page);
    const at = await plan(page).evaluate(e => (e as PlanView).clientOf({x: 9.85, y: 2}));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 20, at.y, {steps: 3});
    await page.mouse.move(b.x + b.width + 40, at.y, {steps: 5});
    await expect.poll(async () => (await view(page)).scale).toBeLessThan(v.scale * 0.95);
    expect((await view(page)).x).toBeCloseTo(v.x, 1);
    await page.mouse.up();
    await settled(page);
    expect(await inside(page)).toBe(true);
    expect((await doc(page)).walls['e']!.a.x).toBeGreaterThan(11);
});

test('a terrace at the edge of the split plan: calm inside it, an even pace against it, Esc puts the view back', async ({page}) => {
    await load(page);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.set({layout: 'split'}));
    await settled(page);
    const b = await box(page), v = await view(page), right = b.x + b.width;
    const at = await plan(page).evaluate(e => (e as PlanView).clientOf({x: 10.4, y: 2}));
    const size = () => page.evaluate(() => (window as unknown as W).sourhouse.editor.hud!.fields.map(f => f.value));
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.setTool('zone', {kind: 'paving'}));
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 20, at.y + 50, {steps: 4});
    await page.mouse.move(right - 5, at.y + 60, {steps: 6});
    const rest = await size();
    await page.waitForTimeout(1200);
    expect(await size()).toEqual(rest);
    expect(await view(page)).toEqual(v);
    // over the divider: it grows, by no more than two metres a second, and only to that side
    await page.mouse.move(right + 30, at.y + 60, {steps: 3});
    const since = Date.now();
    await expect.poll(async () => (await size())[0]).toBeGreaterThan(rest[0]! + 0.8);
    const now = await size();
    expect(now[0]! - rest[0]!).toBeLessThan(0.3 + ((Date.now() - since) / 1000) * 2);
    expect(now[1]).toBeCloseTo(rest[1]!, 1);
    // back inside it stops
    await page.mouse.move(right - 12, at.y + 60, {steps: 3});
    const still = await view(page);
    await page.waitForTimeout(500);
    expect(await view(page)).toEqual(still);
    await page.keyboard.press('Escape');
    await settled(page);
    expect((await view(page)).scale).toBeCloseTo(v.scale, 3);
    expect((await view(page)).x).toBeCloseTo(v.x, 3);
    await page.mouse.up();
    expect(Object.values((await doc(page)).zones).some(z => z.kind === 'paving' && z.polygon.some(p => p.x > 10.5))).toBe(false);
});

test('a typed length moves the plan by what is missing and leaves its scale, as long as the house fits', async ({page}) => {
    await load(page);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.set({layout: 'split'}));
    await settled(page);
    const before = await view(page);
    const longer = async (typed: string) => {
        const n = (await plan(page).locator('.dim-text', {hasText: /^1\d,\d\d$/}).first().boundingBox())!;
        await page.mouse.click(n.x + n.width / 2, n.y + n.height / 2);
        await page.keyboard.type(typed);
        await page.keyboard.press('Enter');
        await settled(page);
    };
    await longer('11,5');
    const wider = await view(page);
    expect(wider.scale).toBeCloseTo(before.scale, 5);
    expect(wider.x).toBeGreaterThan(before.x + 0.5);
    expect(await inside(page, 10)).toBe(true);
    await longer('18');
    expect((await view(page)).scale).toBeLessThan(before.scale);
    expect(await inside(page, 10)).toBe(true);
});

test('zoomed in on a corner the view stays where it is', async ({page}) => {
    await load(page);
    await settled(page);
    await plan(page).evaluate(e => (e as PlanView).setViewport({x: -0.5, y: -0.5, scale: 200}));
    await settled(page);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.update('x', d => { d.walls['e']!.a.x += 1; }));
    await settled(page);
    expect(await view(page)).toEqual({x: -0.5, y: -0.5, scale: 200});
});

test('what gave way for a tool comes back when the tool is put down', async ({page}) => {
    await load(page);
    await settled(page);
    const before = await view(page), b = await box(page);
    await page.keyboard.press('w');
    await page.mouse.click(b.x + b.width - 60, b.y + 500);
    await page.mouse.move(b.x + b.width - 30, b.y + 500, {steps: 3});
    await page.keyboard.type('6');
    await page.keyboard.press('Enter');
    await settled(page);
    const away = await view(page);
    expect(Math.abs(away.x - before.x)).toBeGreaterThan(0.5);
    // another wall is not wanted, nor is this one
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('v');
    await settled(page);
    const back = await view(page);
    expect(back.scale).toBeCloseTo(before.scale, 1);
    expect(back.x).toBeCloseTo(before.x, 1);
});

test('Home shows the house, a second press everything that was drawn, the next one the house again', async ({page}) => {
    await load(page);
    await page.evaluate(() => {
        const {editor} = (window as unknown as W).sourhouse;
        editor.set({layout: 'split'});
        editor.store.update('x', d => {
            d.zones['far'] = {id: 'far', levelId: 'eg', kind: 'lawn', finish: {material: 'grass'}, height: 0, polygon: [{x: -14, y: -9}, {x: 26, y: -9}, {x: 26, y: 24}, {x: -14, y: 24}]};
        });
    });
    await settled(page);
    const hint = page.locator('sh-status-bar #hint'), corner = async (x: number) => (await plan(page).evaluate((e, p) => (e as PlanView).clientOf(p), {x, y: 0})).x;
    await page.keyboard.press('Home');
    await settled(page);
    const house = await view(page), b = await box(page);
    expect(await corner(-14)).toBeLessThan(b.x);
    await expect(hint).toContainText('alles zeigen');
    await page.keyboard.press('Home');
    await settled(page);
    expect(await corner(-14)).toBeGreaterThanOrEqual(b.x);
    expect(await corner(26)).toBeLessThanOrEqual(b.x + b.width);
    await expect(hint).toContainText('zurück zum Haus');
    await page.keyboard.press('Home');
    await settled(page);
    expect((await view(page)).scale).toBeCloseTo(house.scale, 1);
    // whoever moves the plan in between begins anew
    await page.mouse.move(b.x + 200, b.y + 300);
    await page.mouse.wheel(0, 240);
    await settled(page);
    await expect(hint).not.toContainText('Pos1');
    await page.keyboard.press('Home');
    await settled(page);
    expect((await view(page)).scale).toBeCloseTo(house.scale, 1);
});

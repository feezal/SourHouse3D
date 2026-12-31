// A 3D mouse, made up: the browser's list of gamepads is ours. What a real one sends was measured once; see src/app/mouse3d.ts.
import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

type View = HTMLElementTagNameMap['sh-view3d'];
interface Fake { axes: number[]; pressed: boolean[]; asked: number }
declare global { interface Window { fake: Fake } }

const EMULATED = {id: 'Unknown Gamepad (Vendor: beef Product: 046d)', axes: [1, 1, 1, 1, 1, 1, 0, 0, 0, 3.29], buttons: [{pressed: true}, {pressed: true}, {pressed: false}, {pressed: false}]};
async function start(page: Page, layout: '2d' | 'split' | '3d' = '3d', device = true): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(({device, emulated}) => {
        window.fake = {axes: [0, 0, 0, 0, 0, 0], pressed: [false, false], asked: 0};
        navigator.getGamepads = () => {
            window.fake.asked++;
            const ours = {id: 'Six axes (Vendor: 256f Product: c635)', axes: window.fake.axes, buttons: window.fake.pressed.map(pressed => ({pressed}))};
            return [emulated, null, device ? ours : null, null] as unknown as Gamepad[];
        };
    }, {device, emulated: EMULATED});
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.setTool('select');
        editor.set({layout, quality: 'low'});
        window.dispatchEvent(new Event('gamepadconnected'));
    }, layout);
    if (layout !== '2d') await stands(page, 1000);
    return errors;
}
const push = (page: Page, axes: number[]) => page.evaluate(a => void (window.fake.axes = a), axes);
const REST = [0, 0, 0, 0, 0, 0];
async function press(page: Page, i: number) {
    await page.evaluate(i => void (window.fake.pressed = [i === 0, i === 1]), i);
    await page.waitForTimeout(200);
    await page.evaluate(() => void (window.fake.pressed = [false, false]));
    await page.waitForTimeout(100);
}
const eye = (page: Page) => page.locator('sh-view3d').evaluate((v: View) => ({p: v.rig.position.toArray(), yaw: v.rig.yaw, pitch: v.rig.pitch}));
const setting = (page: Page, key: 'camera' | 'layout') => page.evaluate(k => window.sourhouse.editor.settings[k], key);
const far = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));

test('from outside the cap turns and moves the house, and at rest nothing is drawn', async ({page}) => {
    const errors = await start(page), a = await eye(page);
    await push(page, [0.4, -0.5, 0, 0, 0, 0.7]);
    await expect.poll(async () => far((await eye(page)).p, a.p)).toBeGreaterThan(2);
    await push(page, REST);
    await stands(page, 600);
    const b = await eye(page);
    // the house turns clockwise: the camera the other way
    expect(Math.sin(b.yaw - a.yaw)).toBeLessThan(-0.05);
    expect(b.p[1]).toBeGreaterThan(0);
    // no picture is asked for by the view while the cap rests, only the device is looked at now and then
    const second = () => page.locator('sh-view3d').evaluate(async (v: View) => {
        let n = 0;
        const draw = v.rig.update.bind(v.rig);
        v.rig.update = dt => { n++; return draw(dt); };
        const from = window.fake.asked;
        await new Promise(go => setTimeout(go, 1000));
        v.rig.update = draw;
        return {frames: n, asked: window.fake.asked - from};
    });
    // the finishes of a house just opened are still being painted, and each of them is a picture
    let last = await second();
    for (let i = 0; i < 15 && last.frames; i++) last = await second();
    const {frames, asked} = last;
    expect(frames).toBe(0);
    expect(asked).toBeGreaterThan(3);
    expect(asked).toBeLessThan(25);
    expect(errors).toEqual([]);
});

test('an emulated device beside it, or alone, moves nothing and nothing is asked for', async ({page}) => {
    await start(page, '3d', false);
    const a = await eye(page), asked = await page.evaluate(() => window.fake.asked);
    await page.waitForTimeout(600);
    expect(await eye(page)).toEqual(a);
    expect(await page.evaluate(() => window.fake.asked)).toBe(asked);
    await page.locator('sh-top-bar #more').click();
    await expect(page.locator('sh-mouse3d')).toHaveCount(1);
    await expect(page.locator('sh-mouse3d #mouse3d')).toHaveCount(0);
});

test('a thing in the other hand follows the pointer while the house moves under it', async ({page}) => {
    await start(page);
    await page.evaluate(() => window.sourhouse.editor.set({levels: 'current', showRoof: false}));
    await stands(page, 800);
    // a piece that nothing stands before
    const at = await page.locator('sh-view3d').evaluate((v: View) => {
        const {editor} = window.sourhouse, one = Object.values(editor.store.doc.items).find(i => {
            const p = i.levelId === editor.store.levelId && i.w > 0.8 && i.elevation === 0 ? v.placeOf([{kind: 'item', id: i.id}]) : null;
            return p && p.x > 200 && p.x < 900 && p.y > 200 && p.y < 700 && v.at(new MouseEvent('move', {clientX: p.x, clientY: p.y})).hit?.id === i.id;
        })!;
        editor.store.select([{kind: 'item', id: one.id}]);
        return one.id;
    });
    await stands(page, 500);
    const where = () => page.evaluate(id => { const i = window.sourhouse.editor.store.doc.items[id]!; return [i.x, i.y]; }, at);
    const p = await page.locator('sh-view3d').evaluate((v: View, id) => v.placeOf([{kind: 'item', id}])!, at);
    const before = await where();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 30, p.y + 6, {steps: 5});
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.busy)).toBe(true);
    const pulled = await where();
    await push(page, [0.8, 0, 0, 0, 0, 0]);
    await expect.poll(async () => far(await where(), pulled)).toBeGreaterThan(0.3);
    await push(page, REST);
    await page.mouse.up();
    expect(await page.evaluate(() => window.sourhouse.editor.store.busy)).toBe(false);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await where()).toEqual(before);
});

test('on foot it walks and turns; the buttons lead in and out', async ({page}) => {
    const errors = await start(page);
    await press(page, 1);
    expect(await setting(page, 'camera')).toBe('walk');
    await stands(page, 900);
    const a = await eye(page);
    await push(page, [0, 0, 0, 0, 0, 0.8]);
    await expect.poll(async () => Math.abs(Math.sin((await eye(page)).yaw - a.yaw))).toBeGreaterThan(0.3);
    await push(page, REST);
    await stands(page);
    const b = await eye(page);
    // turned to the right, on the spot
    expect(far(b.p, a.p)).toBeLessThan(0.02);
    await push(page, [0.7, 0.7, 0, 0, 0, 0]);
    await expect.poll(async () => far((await eye(page)).p, a.p)).toBeGreaterThan(0.3);
    await push(page, REST);
    await stands(page);
    // still on the same floor
    expect((await eye(page)).p[1]).toBeCloseTo(a.p[1]!, 1);
    // "show the house" leads out
    await press(page, 0);
    expect(await setting(page, 'camera')).toBe('orbit');
    expect(errors).toEqual([]);
});

test('alone on the screen the plan is moved and zoomed', async ({page}) => {
    await start(page, '2d');
    const seen = () => page.locator('sh-plan').evaluate((e: HTMLElementTagNameMap['sh-plan']) => ({...e.viewport})), a = await seen();
    await push(page, [0.8, 0, 0, 0, 0, 0]);
    await expect.poll(async () => (await seen()).x).toBeLessThan(a.x - 0.5);
    await push(page, [0, 0, -0.8, 0, 0, 0]);
    await expect.poll(async () => (await seen()).scale).toBeGreaterThan(a.scale * 1.2);
    await push(page, REST);
    await page.waitForTimeout(100);
    const b = await seen();
    await page.waitForTimeout(300);
    expect(await seen()).toEqual(b);
});

test('its settings are in the menu, work at once and are kept', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar #more').click();
    const own = page.locator('sh-mouse3d');
    await own.locator('#mouse3d').click();
    if (process.env.SH_SHOTS) for (const theme of ['light', 'dark'] as const) {
        await page.evaluate(theme => window.sourhouse.editor.set({theme}), theme);
        await page.waitForTimeout(400);
        await page.screenshot({path: `${process.env.SH_SHOTS}/settings-${theme}.png`});
    }
    await own.locator('[data-key=reverse] [data-value=turn]').click();
    await own.locator('[data-key=speed]').fill('2');
    await own.locator('[data-button="1"]').selectOption('view.roof');
    const a = await eye(page);
    await push(page, [0, 0, 0, 0, 0, 0.6]);
    await expect.poll(async () => Math.sin((await eye(page)).yaw - a.yaw)).toBeGreaterThan(0.1);
    await push(page, REST);
    await press(page, 1);
    expect(await page.evaluate(() => window.sourhouse.editor.settings.showRoof)).toBe('sheer');
    // switched off: nothing moves, and its settings are still there to switch it on
    await own.locator('[data-key=on]').click();
    await stands(page, 600);
    const b = await eye(page);
    await push(page, [1, 1, 1, 1, 1, 1]);
    await page.waitForTimeout(400);
    expect(await eye(page)).toEqual(b);
    await page.reload();
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.locator('sh-top-bar #more').click();
    await own.locator('#mouse3d').click();
    await expect(own.locator('[data-key=on]')).toHaveAttribute('aria-checked', 'false');
    await own.locator('[data-key=on]').click();
    await expect(own.locator('[data-key=reverse] [data-value=turn]')).toHaveAttribute('aria-pressed', 'true');
    await expect(own.locator('[data-button="1"]')).toHaveValue('view.roof');
});

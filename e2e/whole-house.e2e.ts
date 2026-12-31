// The way back to the whole house: one click in the storey bar, from wherever one is.
import {expect, test, type Page} from '@playwright/test';

type View = HTMLElementTagNameMap['sh-view3d'];
async function start(page: Page, layout: '2d' | 'split' | '3d'): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.setTool('select');
        editor.set({layout});
    }, layout);
    await page.waitForTimeout(1000);
}
const shown = (page: Page) => page.evaluate(() => {
    const {levels, showRoof, camera, layout} = window.sourhouse.editor.settings;
    return {levels, showRoof, camera, layout};
});
const button = (page: Page) => page.locator('sh-level-bar .whole');
/** Where the ridge and the corners of the footprint are in the picture (−1…1), once the camera rests. */
async function framed(page: Page): Promise<number[][]> {
    const read = () => page.locator('sh-view3d').evaluate(async (v: View) => {
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        const {doc} = window.sourhouse.editor.store, {camera} = v.rig;
        const walls = Object.values(doc.walls).map(w => [w.a.x, doc.levels.find(l => l.id === w.levelId)!.elevation, w.a.y]);
        const parts = window.sourhouse.editor.model.parts.filter(p => p.role === 'roof');
        const roof = parts.flatMap(p => {
            const at = p.mesh.positions, out: number[][] = [];
            for (let i = 0; i < at.length; i += 3) out.push([at[i]!, at[i + 1]!, at[i + 2]!]);
            return out;
        });
        return [...walls, ...roof].map(([x, y, z]) => camera.position.clone().set(x!, y!, z!).project(camera).toArray().map(n => Math.round(n * 1000) / 1000));
    });
    let last = await read();
    await expect.poll(async () => {
        const now = await read(), same = JSON.stringify(now) === JSON.stringify(last);
        last = now;
        return same;
    }, {timeout: 20_000}).toBe(true);
    return last;
}
const inPicture = (points: number[][]) => {
    expect(points.length).toBeGreaterThan(20);
    expect(Math.max(...points.map(([x, y]) => Math.max(Math.abs(x!), Math.abs(y!))))).toBeLessThan(1);
};

test('lifted apart, roof off, zoomed in: one click shows the whole house, a storey leads back in', async ({page}) => {
    await start(page, '3d');
    const fan = page.locator('sh-level-bar .fan'), level = page.locator('sh-level-bar .level'), current = page.locator('sh-level-bar .level[aria-checked=true]');
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    await page.locator('sh-level-bar .roof').click({clickCount: 2});
    await fan.click();
    await page.locator('sh-view3d').hover();
    await page.mouse.wheel(0, -900);
    await page.waitForTimeout(400);
    await button(page).click();
    expect(await shown(page)).toEqual({levels: 'all', showRoof: true, camera: 'orbit', layout: '3d'});
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(fan).toHaveAttribute('aria-pressed', 'false');
    inPicture(await framed(page));
    // the storey that is current already: into it first, its measures with the next click
    await current.click();
    expect((await shown(page)).levels).toBe('current');
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('sh-level-bar .pop')).toHaveCount(0);
    await current.click();
    await expect(page.locator('sh-level-bar .pop')).toBeVisible();
    // another storey
    await button(page).click();
    await expect(page.locator('sh-level-bar .pop')).toHaveCount(0);
    await level.and(page.locator('[aria-checked=false]')).first().click();
    expect((await shown(page)).levels).toBe('current');
    // the fan gives back what was there
    await button(page).click();
    await fan.click();
    await fan.click();
    expect((await shown(page)).levels).toBe('all');
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
});

test('from the plan alone, by key and by search', async ({page}) => {
    await start(page, '2d');
    await button(page).click();
    expect(await shown(page)).toMatchObject({levels: 'all', layout: '3d'});
    await expect(page.locator('sh-view3d')).toBeVisible();
    inPicture(await framed(page));
    // a walk begun from the plan leads back to it by itself; the whole house does not
    await page.keyboard.press('Tab');
    await page.evaluate(() => window.sourhouse.editor.set({layout: '2d'}));
    await page.evaluate(() => window.sourhouse.editor.walk());
    await expect.poll(async () => (await shown(page)).layout).toBe('3d');
    await button(page).click();
    expect(await shown(page)).toEqual({levels: 'all', showRoof: true, camera: 'orbit', layout: '3d'});
    inPicture(await framed(page));
    await page.evaluate(() => window.sourhouse.editor.set({levels: 'current', layout: 'split'}));
    await page.keyboard.press('Shift+Home');
    expect(await shown(page)).toMatchObject({levels: 'all', layout: 'split'});
    await page.evaluate(() => window.sourhouse.editor.set({levels: 'exploded', showRoof: false}));
    await page.keyboard.press('Control+k');
    await page.keyboard.type('gesamt außen dach');
    await expect(page.locator('sh-palette')).toContainText('Ganzes Haus');
    await page.keyboard.press('Enter');
    expect(await shown(page)).toMatchObject({levels: 'all', showRoof: true});
});

test('a phone shows it in place of the plan', async ({page}) => {
    await page.setViewportSize({width: 430, height: 932});
    await start(page, 'split');
    // it begins with the assistant
    await page.locator('sh-app nav [data-tab="2d"]').click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    await button(page).click();
    await expect(page.locator('sh-view3d')).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('sh-app nav [data-tab="3d"]')).toHaveAttribute('aria-selected', 'true');
    inPicture(await framed(page));
});

test('the page and another house open whole, whatever was looked at before', async ({page}) => {
    const demo = async () => {
        await page.locator('sh-welcome #demo').click();
        await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).length)).toBeGreaterThan(3);
    };
    const look = () => page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.store.setLevel(editor.store.doc.levels.at(-1)!.id);
        editor.set({levels: 'current', showRoof: false, showFurniture: false, layout: '3d'});
    });
    const whole = async () => {
        await expect.poll(() => shown(page)).toEqual({levels: 'all', showRoof: true, camera: 'orbit', layout: '3d'});
        await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
        inPicture(await framed(page));
        expect(await page.evaluate(() => window.sourhouse.editor.settings.showFurniture)).toBe(false);
    };
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await demo();
    // an untouched demo is not kept
    await page.evaluate(() => window.sourhouse.editor.store.update('t', d => void (d.name = 'Testhaus')));
    await look();
    await page.waitForTimeout(1200);
    await page.reload();
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.doc.name)).toBe('Testhaus');
    await whole();
    await look();
    await page.evaluate(() => window.sourhouse.editor.set({showRoof: 'sheer'}));
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await demo();
    await whole();
});

// Empty rooms with one press: the button in the storey bar, on foot too, and what one takes in hand is never invisible.
import {expect, test, type Page} from '@playwright/test';

type View = HTMLElementTagNameMap['sh-view3d'];
/** a room with a sofa in its middle and a block beside it */
async function start(page: Page, layout: '2d' | 'split' | '3d' = '3d'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts');
        const store = editor.store, levelId = store.levelId;
        store.update('Test', d => {
            m.addHouseBlock(d, {x: 0, y: 0, w: 8, h: 6});
            const put = (id: string, type: string, x: number, y: number, w: number, dd: number, h: number) => { d.items[id] = {id, levelId, type, x, y, rotation: 0, w, d: dd, h, elevation: 0}; };
            put('sofa', 'sofa-3', 4, 3, 2.2, 0.95, 0.85);
            put('block', 'block', 6.8, 1.2, 0.4, 0.4, 2);
        });
        editor.setTool('select');
        editor.set({layout, camera: 'orbit', levels: 'current', showRoof: false});
        editor.lookAt({to: 'top'});
    }, layout);
    await page.waitForTimeout(1000);
    return errors;
}
/** what the pointer meets in the middle of a piece, in the 3D view from outside */
const met = async (page: Page, id: string) => {
    const at = await page.locator('sh-view3d').evaluate(async (v: View, id) => {
        for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        const i = window.sourhouse.editor.store.doc.items[id]!, q = v.rig.camera.position.clone().set(i.x, i.elevation + i.h * 0.45, i.y).project(v.rig.camera), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, id);
    await page.mouse.move(at.x - 1, at.y);
    await page.mouse.move(at.x, at.y);
    return page.evaluate(() => window.sourhouse.editor.lastPointer?.hit?.id);
};
/** how many pieces the plan draws */
const drawn = (page: Page) => page.locator('sh-plan').evaluate(async v => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return v.shadowRoot!.querySelectorAll('.l-item > g, .l-overhead > g').length;
});
const button = (page: Page) => page.locator('sh-level-bar .furnished');

test('the button hides the furniture and leaves the building, on the plan too', async ({page}) => {
    const errors = await start(page, 'split'), b = button(page), select = (ids: string[]) => page.evaluate(ids => window.sourhouse.editor.store.select(ids.map(id => ({kind: 'item' as const, id}))), ids);
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await expect(b).toHaveAccessibleName('Möbel verstecken');
    await expect(b).toHaveAttribute('data-tip', 'Möbel verstecken');
    // one switch on the screen, not two
    await expect(page.locator('sh-app').getByRole('button', {name: /^Möbel (ausblenden|einblenden|zeigen|verstecken)$/})).toHaveCount(1);
    expect([await met(page, 'sofa'), await met(page, 'block')]).toEqual(['sofa', 'block']);
    expect(await drawn(page)).toBe(2);
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
    await expect(b).toHaveAttribute('data-tip', 'Möbel verstecken');
    expect(await met(page, 'sofa')).not.toBe('sofa');
    expect(await met(page, 'block')).toBe('block');
    expect(await drawn(page)).toBe(1);
    // what is selected is seen all the same
    await select(['sofa']);
    expect(await met(page, 'sofa')).toBe('sofa');
    expect(await drawn(page)).toBe(2);
    await select([]);
    expect(await met(page, 'sofa')).not.toBe('sofa');
    expect(await drawn(page)).toBe(1);
    // "everything" is what one sees
    await page.keyboard.press('Control+a');
    expect(await page.evaluate(() => window.sourhouse.editor.store.selection.map(r => r.id).filter(id => id === 'sofa' || id === 'block'))).toEqual(['block']);
    await select([]);
    // the entry in the view menu is the same switch
    await page.evaluate(() => window.sourhouse.editor.run('view.furniture'));
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    expect(await met(page, 'sofa')).toBe('sofa');
    expect(errors).toEqual([]);
});

test('the folded bar says that the furniture is away, and brings it back', async ({page}) => {
    await start(page);
    const fold = page.locator('sh-level-bar .fold');
    await button(page).click();
    await fold.click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    await button(page).click();
    await expect(button(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.sourhouse.editor.settings.showFurniture)).toBe(true);
    await page.locator('sh-level-bar .now').click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
});

test('on foot one walks where the sofa was', async ({page}) => {
    const errors = await start(page), feet = () => page.evaluate(() => window.sourhouse.editor.eye!.p);
    const across = async () => {
        await page.evaluate(() => window.sourhouse.editor.eye!.steer({p: {x: 4, y: 4.8}, yaw: 0}));
        await page.waitForTimeout(200);
        await page.keyboard.down('w');
        // as far as it goes; a machine without a graphics card walks slowly, and before the first step nothing moves
        let was = {x: 0, y: 0};
        await expect.poll(async () => {
            const now = await feet(), stands = now.y < 4.7 && Math.hypot(now.x - was.x, now.y - was.y) < 0.002;
            was = now;
            return stands || now.y < 2.2;
        }, {intervals: [500], timeout: 40_000}).toBe(true);
        await page.keyboard.up('w');
        return feet();
    };
    await page.keyboard.press('n');
    await page.waitForTimeout(1500);
    // before it, or around it
    const there = await across();
    expect(there.y > 3 || Math.abs(there.x - 4) > 0.5).toBe(true);
    await button(page).click();
    const gone = await across();
    expect(gone.y).toBeLessThan(2.4);
    expect(gone.x).toBeCloseTo(4, 1);
    expect(errors).toEqual([]);
});

test('a photograph for the assistant shows everything', async ({page}) => {
    await start(page);
    const photo = () => page.locator('sh-view3d').evaluate(async (v: View) => {
        const c = Object.assign(document.createElement('canvas'), {width: 60, height: 40}), g = c.getContext('2d')!;
        g.drawImage(await createImageBitmap((await v.photograph({eye: [4, 1.6, 5.2], yaw: 0, pitch: -0.3, fov: 60}, 600, 400))!), 0, 0, 60, 40);
        return [...g.getImageData(0, 0, 60, 40).data];
    });
    const off = (a: number[], b: number[]) => a.reduce((n, v, i) => n + Math.abs(v - b[i]!), 0) / a.length;
    const all = await photo();
    await button(page).click();
    const away = await photo();
    await page.evaluate(() => window.sourhouse.editor.store.update('x', d => { delete d.items['sofa']; }));
    const none = await photo();
    expect(off(all, none)).toBeGreaterThan(3);
    expect(off(all, away)).toBeLessThan(1);
});

test('who takes a piece from the catalogue sees it, and the furniture again', async ({page}) => {
    await start(page);
    await button(page).click();
    await page.evaluate(() => window.sourhouse.editor.setTool('item', {type: 'chimney'}));
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => window.sourhouse.editor.setTool('item', {type: 'armchair'}));
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Die Möbel sind wieder eingeblendet.')).toBeVisible();
    await page.evaluate(() => window.sourhouse.editor.setTool('select'));
    expect(await met(page, 'sofa')).toBe('sofa');
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 360, height: 740}, hasTouch: true, isMobile: true});
    test('the button is in reach, also on foot, and the bar gives way where it is low', async ({page}) => {
        await start(page);
        await page.locator('[data-tab="3d"]').tap();
        await button(page).tap();
        await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
        for (const walk of [false, true]) {
            if (walk) await page.locator('sh-view3d .walk').tap();
            await page.waitForTimeout(800);
            const own = (await page.locator('sh-level-bar').boundingBox())!;
            expect((await button(page).boundingBox())!.height).toBeGreaterThanOrEqual(40);
            for (const other of ['sh-view3d .compass', 'sh-view3d sh-sun', 'sh-view3d .walk', ...(walk ? ['sh-view3d .home'] : [])]) {
                const b = (await page.locator(other).first().boundingBox())!;
                expect(b.x + b.width, other).toBeLessThanOrEqual(360);
                expect(own.x + own.width <= b.x || b.x + b.width <= own.x || own.y + own.height <= b.y || b.y + b.height <= own.y, other).toBe(true);
            }
        }
        // turned, everything in the bar is still inside it, and it inside the drawing
        await page.setViewportSize({width: 700, height: 390});
        await expect.poll(() => page.locator('sh-level-bar').evaluate((e: HTMLElement) => {
            const r = e.getBoundingClientRect(), s = e.offsetParent!.getBoundingClientRect(), last = e.shadowRoot!.querySelector('.fold')!.getBoundingClientRect();
            return r.top >= s.top && r.bottom <= s.bottom && last.bottom <= r.bottom;
        })).toBe(true);
        await button(page).tap();
        await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    });
});

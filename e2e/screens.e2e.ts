// A television on and off, with our own picture, with a photo and with a GIF that moves; and that nothing is drawn when nothing moves.
import {expect, test, type Locator, type Page} from '@playwright/test';
import type {Item} from '../src/model/types.ts';
import {gifOf, largeGif} from '../test/gif-kit.ts';
import {picture} from './picture-kit.ts';
import {stands} from './still-kit.ts';

const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => { if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`}); };
type View = HTMLElementTagNameMap['sh-view3d'];
const tv = (page: Page): Promise<Item> => page.evaluate(() => window.sourhouse.editor.store.doc.items['tv']!);
const panel = (page: Page): Locator => page.locator('sh-own-picture');
const power = (page: Page): Locator => page.locator('sh-inspector [data-field="light"]');
const drawn = (page: Page): Promise<{whole: number; screens: number}> => page.locator('sh-view3d').evaluate(v => ({...(v as View).drawn}));

/** red, green, blue for 0.2 s each, again and again */
const ball = {name: 'farben.gif', mimeType: 'image/gif', buffer: Buffer.from(gifOf({w: 64, h: 36, palette: [220, 30, 30, 30, 180, 40, 40, 70, 220, 0, 0, 0], loop: 0, frames: [0, 1, 2].map(c => ({px: new Uint8Array(64 * 36).fill(c), cs: 20}))}))};

async function room(page: Page, more: object = {}): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(more => {
        const {editor} = window.sourhouse;
        editor.store.update('room', d => {
            const levelId = d.levels[0]!.id, c = [[0, 0], [6, 0], [6, 5], [0, 5]].map(([x, y]) => ({x: x!, y: y!}));
            c.forEach((a, i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.2}));
            const put = (id: string, type: string, x: number, y: number, elevation: number, w: number, dd: number, h: number) => (d.items[id] = {id, levelId, type, x, y, elevation, rotation: 0, w, d: dd, h});
            put('tv', 'tv-wall', 3, 0.135, 1, 1.23, 0.07, 0.703);
            put('board', 'lowboard', 3, 0.33, 0, 1.8, 0.42, 0.45);
            put('plant', 'plant-pot', 4.4, 0.5, 0, 0.4, 0.4, 1);
        });
        editor.set({layout: '3d', levels: 'current', wallView: 'full', showRoof: false, ...more});
        editor.setTool('select');
    }, more);
    return errors;
}
const stand = async (page: Page, x = 3, y = 1.35, z = 2.6, yaw = 0, pitch = 0): Promise<void> => {
    await page.locator('sh-view3d').evaluate((v, [x, y, z, yaw, pitch]) => {
        const {rig} = v as View;
        rig.position.set(x!, y!, z!);
        Object.assign(rig, {yaw, pitch});
        rig.apply();
        (v as View).invalidate();
    }, [x, y, z, yaw, pitch]);
    await stands(page);
};
/** the colour in the middle of the screen, or beside it (metres) */
const color = async (page: Page, dx = 0, dy = 0): Promise<[number, number, number]> => {
    const at = await page.locator('sh-view3d').evaluate((v, [dx, dy]) => {
        const {camera} = (v as View).rig, p = camera.position.clone().set(3 + dx!, 1.35 + dy!, 0.17).project(camera), r = v.getBoundingClientRect();
        return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height};
    }, [dx, dy]);
    const image = (await page.screenshot({clip: {x: Math.round(at.x), y: Math.round(at.y), width: 1, height: 1}})).toString('base64');
    return page.evaluate(async image => {
        const img = new Image(), c = document.createElement('canvas'), g = c.getContext('2d')!;
        img.src = `data:image/png;base64,${image}`;
        await img.decode();
        g.drawImage(img, 0, 0);
        return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) as [number, number, number];
    }, image);
};
const nameOf = ([r, g, b]: number[]): string => { const top = Math.max(r!, g!, b!), low = Math.min(r!, g!, b!); return top < 70 ? 'black' : top - low < 40 ? 'grey' : top === r ? 'red' : top === g ? 'green' : 'blue'; };
/** the picture has settled: nothing is drawn any more, or only the screens */
const settled = async (page: Page): Promise<void> => {
    await expect.poll(async () => { const a = await drawn(page); await page.waitForTimeout(400); return (await drawn(page)).whole - a.whole; }, {timeout: 30_000}).toBe(0);
};
const select = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'item', id: 'tv'}]));

test('off it is black; on it shows our own picture, then a GIF that moves; off again nothing is drawn', async ({page}) => {
    const errors = await room(page);
    await stand(page);
    await select(page);
    await settled(page);
    expect(nameOf(await color(page))).toBe('black');
    await shot(page, '1-off');
    await power(page).click();
    expect((await tv(page)).light).toEqual({on: true});
    await expect.poll(async () => nameOf(await color(page, 0, -0.2))).not.toBe('black');
    await settled(page);
    await shot(page, '2-built-in');

    await panel(page).locator('#own-files').setInputFiles(ball);
    await expect.poll(async () => Object.values(await page.evaluate(() => window.sourhouse.editor.store.doc.assets)).map(a => [a.name, a.format, a.pixels])).toEqual([['farben.gif', 'gif', [64, 36]]]);
    // its bytes are kept as they came
    expect(await page.evaluate(async id => {
        const m = await import(/* @vite-ignore */ `${location.origin}/src/io/assets.ts`) as typeof import('../src/io/assets.ts');
        return [...await m.getAsset(id) ?? []];
    }, (await tv(page)).pictures![0]!.asset)).toEqual([...ball.buffer]);
    await settled(page);
    const got = new Set<string>();
    await expect.poll(async () => got.add(nameOf(await color(page))).size, {timeout: 20_000}).toBe(3);
    expect([...got].toSorted()).toEqual(['blue', 'green', 'red']);
    // only the screen is drawn, and only when its picture is another one
    const a = await drawn(page);
    await page.waitForTimeout(2000);
    const b = await drawn(page);
    expect(b.whole).toBe(a.whole);
    expect(b.screens - a.screens).toBeGreaterThanOrEqual(6);
    expect(b.screens - a.screens).toBeLessThanOrEqual(11);

    // turned away, hidden, off: nothing
    const quiet = async (): Promise<void> => {
        await settled(page);
        const c = await drawn(page);
        await page.waitForTimeout(900);
        expect(await drawn(page)).toEqual(c);
    };
    await stand(page, 3, 1.35, 2.6, Math.PI);
    await quiet();
    await stand(page);
    await expect.poll(async () => (await drawn(page)).screens).toBeGreaterThan(b.screens);
    await page.evaluate(() => window.sourhouse.editor.set({showFurniture: false}));
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await quiet();
    await page.evaluate(() => window.sourhouse.editor.set({showFurniture: true}));
    await select(page);
    await power(page).click();
    await quiet();
    expect(nameOf(await color(page))).toBe('black');
    expect((await tv(page)).pictures).toBeDefined();
    expect(errors).toEqual([]);
});

test('dropped on a television that is off, it goes on; what stands before it hides it; behind glass it moves too', async ({page}) => {
    const errors = await room(page);
    await stand(page);
    const at = await page.locator('sh-view3d').evaluate(v => { const r = v.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; });
    const data = await page.evaluateHandle(bytes => { const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(bytes)], 'farben.gif', {type: 'image/gif'})); return d; }, [...ball.buffer]);
    for (const type of ['dragover', 'drop']) await page.locator('sh-view3d').dispatchEvent(type, {dataTransfer: data, bubbles: true, composed: true, cancelable: true, clientX: at.x, clientY: at.y});
    await expect.poll(async () => (await tv(page)).light).toEqual({on: true});
    expect((await tv(page)).pictures![0]).toBeDefined();
    // a cupboard in front of its middle
    await page.evaluate(() => window.sourhouse.editor.store.update('cupboard', d => void (d.items['c'] = {id: 'c', levelId: d.levels[0]!.id, type: 'chest-of-drawers', x: 3, y: 1.2, elevation: 0.9, rotation: 0, w: 0.4, d: 0.4, h: 0.9})));
    await settled(page);
    const before = new Set<string>(), beside = new Set<string>();
    for (let i = 0; i < 12; i++) {
        before.add((await color(page)).join());
        beside.add(nameOf(await color(page, 0.5)));
    }
    await shot(page, '3-hidden-in-part');
    expect([[...before], beside.size]).toEqual([[expect.any(String)], 3]);
    // wholly behind a wall: nobody unpacks anything
    await page.evaluate(() => window.sourhouse.editor.store.update('wall', d => { d.items['c']!.w = 2.4; d.items['c']!.h = 1.4; d.items['c']!.elevation = 0.5; }));
    await settled(page);
    const a = await drawn(page);
    await page.waitForTimeout(700);
    expect(await drawn(page)).toEqual(a);
    // from the garden, through a window
    await page.evaluate(() => window.sourhouse.editor.store.update('window', d => {
        delete d.items['c'];
        d.openings['o'] = {id: 'o', kind: 'window', type: 'window', wallId: 'w2', pos: 3, width: 2, height: 1.6, sill: 0.6};
    }));
    await stand(page, 3, 1.4, 7);
    const seen = new Set<string>();
    await expect.poll(async () => seen.add(nameOf(await color(page))).size, {timeout: 20_000}).toBe(3);
    await shot(page, '3-through-a-window');
    expect(errors).toEqual([]);
});

test('with less motion it stands still until one lets it play', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    const errors = await room(page);
    await stand(page);
    await select(page);
    await panel(page).locator('#own-files').setInputFiles(ball);
    await expect.poll(async () => nameOf(await color(page))).toBe('red');
    await settled(page);
    const a = await drawn(page);
    await page.waitForTimeout(900);
    expect(await drawn(page)).toEqual(a);
    await expect(panel(page).locator('#own-play')).toHaveText('Trotzdem abspielen');
    await panel(page).locator('#own-play').click();
    await expect.poll(async () => (await drawn(page)).screens).toBeGreaterThan(a.screens + 3);
    await panel(page).locator('#own-play').click();
    await settled(page);
    await expect.poll(async () => nameOf(await color(page))).toBe('red');
    const b = await drawn(page);
    await page.waitForTimeout(900);
    expect(await drawn(page)).toEqual(b);
    expect(errors).toEqual([]);
});

test('a large GIF: few of its pictures are in memory; one that is too large stands still, with a word', async ({page}) => {
    test.setTimeout(120_000);
    const errors = await room(page);
    await stand(page);
    await select(page);
    const bytes = largeGif(800, 450, 200, 4, 0), more = [1, 2].map(i => ({id: `tv${i}`, x: 3 + (i === 1 ? -1.5 : 1.5)}));
    await panel(page).locator('#own-files').setInputFiles({name: 'gross.gif', mimeType: 'image/gif', buffer: Buffer.from(bytes)});
    await expect.poll(async () => (await tv(page)).pictures?.[0], {timeout: 20_000}).toBeDefined();
    // three of them share one film
    await page.evaluate(more => window.sourhouse.editor.store.update('more', d => { for (const m of more) d.items[m.id] = {...d.items['tv']!, ...m}; }), more);
    await settled(page);
    await shot(page, '5-gif-a');
    const a = await drawn(page);
    await page.waitForTimeout(3000);
    const b = await drawn(page), held = await page.locator('sh-view3d').evaluate(v => (v as View).filmBytes);
    await shot(page, '5-gif-b');
    console.info(`GIF of ${(bytes.length / 1e6).toFixed(1)} MB on three screens: ${(held / 1e6).toFixed(1)} MB of pictures held, ${((b.screens - a.screens) / 3).toFixed(1)} pictures a second`);
    expect(b.whole).toBe(a.whole);
    expect(held).toBeLessThanOrEqual(4 * 640 * 360 * 4);
    expect((b.screens - a.screens) / 3).toBeLessThanOrEqual(26);
    // 2100 × 2000 is more than a phone can unpack
    const huge = gifOf({w: 2100, h: 2000, palette: [0, 0, 0, 200, 40, 40], loop: 0, frames: [0, 1].map(c => ({px: new Uint8Array(2100 * 2000).fill(1 - c)}))});
    await panel(page).locator('#own-files').setInputFiles({name: 'riesig.gif', mimeType: 'image/gif', buffer: Buffer.from(huge)});
    await expect(page.getByText('„riesig.gif“ ist zu groß, um sich zu bewegen')).toBeVisible();
    await expect.poll(async () => { const p = (await tv(page)).pictures![0]!; return page.evaluate(id => window.sourhouse.editor.store.doc.assets[id]?.format, p.asset); }).toBe('jpg');
    expect(errors).toEqual([]);
});

test('looks: photo, evening, panel, context menu', async ({page}) => {
    test.skip(!SHOTS, 'only for the eye');
    await room(page);
    await stand(page, 2.6, 1.6, 4.2, -0.1, -0.08);
    await select(page);
    await power(page).click();
    await settled(page);
    await page.evaluate(() => window.sourhouse.editor.set({time: 21.9, day: 330}));
    await settled(page);
    await shot(page, '4-evening-built-in');
    await power(page).click();
    await settled(page);
    await shot(page, '4-evening-off');
    await page.evaluate(() => window.sourhouse.editor.set({time: 14, day: 172}));
    await panel(page).locator('#own-files').setInputFiles(await picture(page, 'foto.jpg', {w: 1200, h: 900}));
    await expect.poll(async () => (await tv(page)).pictures?.[0]).toBeDefined();
    await panel(page).locator('[data-value="whole"]').click();
    await settled(page);
    await shot(page, '6-photo-whole');
    await page.evaluate(() => window.sourhouse.editor.set({theme: 'dark'}));
    await settled(page);
    await shot(page, '6-photo-dark');
    const at = await page.locator('sh-view3d').evaluate(v => { const {camera} = (v as View).rig, p = camera.position.clone().set(3, 1.35, 0.17).project(camera), r = v.getBoundingClientRect(); return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height}; });
    await page.mouse.click(at.x, at.y, {button: 'right'});
    await expect(page.getByText('Ausschalten')).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, '7-menu');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.store.update('desk', d => {
            const levelId = d.levels[0]!.id, on = {light: {on: true}};
            d.items = {
                desk: {id: 'desk', levelId, type: 'desk', x: 3, y: 0.5, elevation: 0, rotation: 0, w: 1.6, d: 0.8, h: 0.74},
                m: {id: 'm', levelId, type: 'monitor', x: 2.7, y: 0.4, elevation: 0.74, rotation: 0, w: 0.61, d: 0.2, h: 0.5, ...on},
                l: {id: 'l', levelId, type: 'laptop', x: 3.4, y: 0.55, elevation: 0.74, rotation: -15, w: 0.32, d: 0.29, h: 0.21, ...on},
                s: {id: 's', levelId, type: 'tv-stand', x: 4.8, y: 0.4, elevation: 0.5, rotation: 0, w: 1.23, d: 0.26, h: 0.768, ...on},
            };
        });
        editor.set({theme: 'light'});
    });
    await stand(page, 3.4, 1.5, 2.6, 0, -0.18);
    await settled(page);
    await shot(page, '8-monitor-laptop');
});

test('looks: on a phone', async ({browser}) => {
    test.skip(!SHOTS, 'only for the eye');
    const context = await browser.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'de-DE'}), page = await context.newPage();
    await room(page);
    await page.locator('[data-tab="3d"]').tap();
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d', wallView: 'full', showRoof: false}));
    await stand(page, 3, 1.35, 3.6);
    await select(page);
    await power(page).tap();
    await settled(page);
    await shot(page, '9-phone');
    await panel(page).locator('#own-files').setInputFiles({...ball, buffer: Buffer.from(largeGif(320, 180, 20, 5, 0))});
    await expect.poll(async () => (await tv(page)).pictures?.[0]).toBeDefined();
    await settled(page);
    await shot(page, '9-phone-gif');
    await context.close();
});

// Pictures of the person's own on the wall, from the file to the picture in 3D, and to other devices and programs.
import {readFile} from 'node:fs/promises';
import {expect, test, type BrowserContext, type Locator, type Page} from '@playwright/test';
import {unzipSync} from 'fflate';
import type {HomeDoc} from '../src/model/types.ts';
import {PLACE, picture, type FileOf} from './picture-kit.ts';
import {site} from './server-site.ts';

const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => { if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`}); };
const doc = (page: Page): Promise<HomeDoc> => page.evaluate(() => window.sourhouse.editor.store.doc);
const panel = (page: Page): Locator => page.locator('sh-own-picture');

/** a room with a picture, a poster, a canvas and a wall of pictures */
async function room(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await build(page);
    return errors;
}
/** the image files in a GLB */
function imagesOf(glb: Buffer): Buffer[] {
    const n = glb.readUInt32LE(12), json = JSON.parse(glb.subarray(20, 20 + n).toString()) as {images?: {bufferView: number}[]; bufferViews: {byteOffset: number; byteLength: number}[]};
    return (json.images ?? []).map(i => json.bufferViews[i.bufferView]!).map(v => glb.subarray(28 + n + v.byteOffset, 28 + n + v.byteOffset + v.byteLength));
}
const build = (page: Page): Promise<void> => page.evaluate(() => {
    const {editor} = window.sourhouse;
    editor.store.update('room', d => {
        const levelId = d.levels[0]!.id, c = [[0, 0], [7, 0], [7, 5], [0, 5]].map(([x, y]) => ({x: x!, y: y!}));
        d.name = 'Bilderhaus';
        c.forEach((a, i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.2}));
        const put = (id: string, type: string, x: number, w: number, h: number, params = {}) => (d.items[id] = {id, levelId, type, x, y: 0.1125, elevation: 1.1, rotation: 0, w, d: 0.025, h, params});
        put('one', 'picture', 1.2, 0.5, 0.7);
        put('poster', 'picture', 2.2, 0.8, 0.6, {style: 'poster', mat: false});
        put('canvas', 'picture', 3.3, 0.8, 0.8, {style: 'canvas'});
        put('wall', 'picture-set', 5, 1.8, 1.2);
    });
    editor.set({layout: '3d', levels: 'current', wallView: 'full', showRoof: false});
    editor.setTool('select');
});
const select = (page: Page, id: string) => page.evaluate(id => window.sourhouse.editor.store.select([{kind: 'item', id}]), id);
/** in front of the north wall, `away` metres from it */
const stand = async (page: Page, x: number, y: number, away: number): Promise<void> => {
    await page.locator('sh-view3d').evaluate((v, [x, y, away]) => {
        const {rig} = v as HTMLElementTagNameMap['sh-view3d'];
        rig.position.set(x!, y!, 0.1 + away!);
        Object.assign(rig, {yaw: 0, pitch: 0});
        rig.apply();
        (v as unknown as {invalidate(): void}).invalidate();
    }, [x, y, away]);
    await page.waitForTimeout(900);
};
const onScreen = (page: Page, x: number, y: number, z: number) => page.locator('sh-view3d').evaluate((v, [x, y, z]) => {
    const {camera} = (v as HTMLElementTagNameMap['sh-view3d']).rig, p = camera.position.clone().set(x!, y!, z!).project(camera), r = v.getBoundingClientRect();
    return {x: r.x + ((p.x + 1) / 2) * r.width, y: r.y + ((1 - p.y) / 2) * r.height};
}, [x, y, z]);
/** which of red, green, blue, yellow a place on the wall looks like */
const colors = async (page: Page, places: [number, number][]): Promise<string[]> => {
    const image = (await page.screenshot()).toString('base64'), at = await Promise.all(places.map(([x, y]) => onScreen(page, x, y, 0.12)));
    return page.evaluate(async ([image, at]) => {
        const img = new Image();
        img.src = `data:image/png;base64,${image}`;
        await img.decode();
        const c = document.createElement('canvas'), g = c.getContext('2d')!;
        [c.width, c.height] = [img.width, img.height];
        g.drawImage(img, 0, 0);
        return at.map(({x, y}) => {
            const [r, gr, b] = g.getImageData(Math.round(x), Math.round(y), 1, 1).data as unknown as [number, number, number], top = Math.max(r, gr, b), low = Math.min(r, gr, b);
            return top - low < 40 ? 'grey' : r > 0.7 * top && gr > 0.7 * top ? 'yellow' : r === top ? 'red' : gr === top ? 'green' : 'blue';
        });
    }, [image, at] as const);
};
const drop = async (page: Page, target: Locator, files: FileOf[], at?: {x: number; y: number}): Promise<void> => {
    const data = await page.evaluateHandle(files => {
        const d = new DataTransfer();
        for (const f of files) d.items.add(new File([Uint8Array.from(f.bytes)], f.name, {type: f.type}));
        return d;
    }, files.map(f => ({name: f.name, type: f.mimeType, bytes: [...f.buffer]})));
    const more = {dataTransfer: data, bubbles: true, composed: true, cancelable: true, ...(at ? {clientX: at.x, clientY: at.y} : {})};
    await target.dispatchEvent('dragover', more);
    await target.dispatchEvent('drop', more);
};
/** another program puts a picture on the clipboard */
const copied = (page: Page, f: FileOf) => page.evaluate(async bytes => navigator.clipboard.write([new ClipboardItem({'image/png': new Blob([Uint8Array.from(bytes)], {type: 'image/png'})})]), [...f.buffer]);
const bytesOf = (page: Page, id: string): Promise<number[]> => page.evaluate(async id => {
    const m = await import(/* @vite-ignore */ `${location.origin}/src/io/assets.ts`) as typeof import('../src/io/assets.ts');
    return [...await m.getAsset(id) ?? []];
}, id);

test('a photo is hung: upright, without its place, undistorted; crop, whole, fitted frame; undo and reload', async ({page}) => {
    const errors = await room(page);
    await select(page, 'one');
    await expect(panel(page).locator('#own-choose')).toHaveText('Eigenes Bild …');
    await panel(page).locator('#own-files').setInputFiles(await picture(page, 'see.jpg', {w: 1200, h: 900, exif: true}));
    await expect.poll(async () => Object.values((await doc(page)).assets).map(a => [a.name, a.format, a.pixels])).toEqual([['see.jpg', 'jpg', [1200, 900]]]);
    const d = await doc(page), [id] = Object.keys(d.assets), text = Buffer.from(await bytesOf(page, id!)).toString('latin1');
    expect(text.length).toBeGreaterThan(1000);
    expect(text).not.toContain(PLACE);
    expect(text).not.toContain('Exif');
    expect([d.items['one']!.w, d.items['one']!.h]).toEqual([0.5, 0.7]);
    // seen: the four corners where they belong
    await stand(page, 1.2, 1.45, 1.6);
    const corners: [number, number][] = [[1.1, 1.6], [1.3, 1.6], [1.1, 1.3], [1.3, 1.3]];
    await expect.poll(() => colors(page, corners)).toEqual(['red', 'green', 'blue', 'yellow']);
    await shot(page, 'one-fill');
    // another part of it
    const crop = panel(page).locator('#own-crop'), box = (await crop.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 600, box.y + box.height / 2, {steps: 4});
    await page.mouse.up();
    expect((await doc(page)).items['one']!.pictures![0]).toMatchObject({x: 0});
    await expect.poll(() => colors(page, corners)).toEqual(['red', 'red', 'blue', 'blue']);
    await page.keyboard.press('Control+z');
    expect((await doc(page)).items['one']!.pictures![0]).toEqual({asset: id});
    await panel(page).locator('[data-value="whole"]').click();
    await stand(page, 1.2, 1.45, 1.6);
    expect(await colors(page, [[1.1, 1.5], [1.3, 1.5], [1.1, 1.4], [1.3, 1.4], [1.23, 1.67]])).toEqual(['red', 'green', 'blue', 'yellow', 'grey']);
    await shot(page, 'one-whole');
    await panel(page).locator('[data-value="fill"]').click();
    // the frame follows: the width as typed, the height says what it will be
    const keep = panel(page).locator('[data-keep="w"]');
    await expect(keep).toContainText('Breite bleibt');
    await shot(page, 'one-panel');
    await keep.click();
    const now = (await doc(page)).items['one']!;
    expect(now.w).toBe(0.5);
    expect(now.h).toBeLessThan(0.45);
    await expect(panel(page).locator('[data-keep]')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    expect((await doc(page)).items['one']!.h).toBe(0.7);
    // the same file elsewhere is the same asset, and it is offered
    await select(page, 'poster');
    await panel(page).locator('.again button').click();
    await select(page, 'canvas');
    await panel(page).locator('#own-files').setInputFiles(await picture(page, 'kopie.jpg', {w: 1200, h: 900, exif: true}));
    await expect.poll(async () => (await doc(page)).items['canvas']!.pictures).toEqual({0: {asset: id}});
    expect(Object.keys((await doc(page)).assets)).toEqual([id]);
    await stand(page, 2.6, 1.5, 2.8);
    await shot(page, 'three-day');
    await page.evaluate(() => window.sourhouse.editor.set({time: 21.5}));
    await page.waitForTimeout(900);
    await shot(page, 'three-evening');
    await page.evaluate(() => window.sourhouse.editor.set({time: 14}));
    // still there after a reload
    await expect(page.locator('sh-top-bar .save')).toHaveClass(/saved/);
    await page.waitForTimeout(700);
    await page.reload();
    await page.waitForFunction(() => window.sourhouse?.editor.store.doc.items['one']);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d', wallView: 'full', showRoof: false}));
    await stand(page, 1.2, 1.45, 1.6);
    await expect.poll(() => colors(page, corners)).toEqual(['red', 'green', 'blue', 'yellow']);
    // away with it: the motif again, the bytes stay for undo
    await select(page, 'one');
    await panel(page).locator('#own-remove').click();
    expect((await doc(page)).items['one']!.pictures).toBeUndefined();
    await expect(panel(page).locator('#own-crop')).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('see-through, very large, wrong and broken files', async ({page}) => {
    const errors = await room(page);
    await select(page, 'poster');
    const files = panel(page).locator('#own-files'), last = async () => Object.values((await doc(page)).assets).map(a => [a.format, a.pixels]);
    await files.setInputFiles(await picture(page, 'loch.png', {w: 600, h: 450, type: 'image/png', hole: true}));
    await expect.poll(last).toEqual([['png', [600, 450]]]);
    await stand(page, 2.2, 1.4, 1.5);
    expect(await colors(page, [[1.95, 1.6], [2.2, 1.4]])).toEqual(['red', 'grey']);
    await shot(page, 'hole');
    await files.setInputFiles(await picture(page, 'riesig.webp', {w: 7000, h: 3500, type: 'image/webp'}));
    await expect.poll(last, {timeout: 20_000}).toEqual([['jpg', [2048, 1024]]]);
    const before = await doc(page), toasts = page.locator('sh-toasts');
    for (const [f, say] of [
        [{name: 'brief.txt', mimeType: 'text/plain', buffer: Buffer.from('Hallo')}, 'kein Bild, das hier passt'],
        [{name: 'zeichnung.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="document.title=1"><rect width="9" height="9"/></svg>')}, 'kein Bild, das hier passt'],
        [{name: 'kaputt.jpg', mimeType: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])}, 'lässt sich nicht öffnen'],
        [{name: 'handy.heic', mimeType: 'image/heic', buffer: Buffer.from('ftypheic')}, 'HEIC kann dieser Browser nicht lesen'],
    ] as [FileOf, string][]) {
        await drop(page, panel(page), [f]);
        await expect(toasts).toContainText(say);
    }
    expect(await doc(page)).toEqual(before);
    expect(errors).toEqual([]);
});

test('dropped on the picture in 3D and pasted; a copied piece stays a copied piece', async ({page}) => {
    const errors = await room(page);
    await stand(page, 3.3, 1.5, 3);
    const view = page.locator('sh-view3d'), a = await picture(page, 'a.jpg', {w: 800, h: 600, mark: 'A'}), b = await picture(page, 'b.jpg', {w: 800, h: 600, mark: 'B'});
    await drop(page, view, [a], await onScreen(page, 3.3, 1.5, 0.12));
    await expect.poll(async () => Object.keys((await doc(page)).items['canvas']!.pictures ?? {})).toEqual(['0']);
    expect(Object.keys((await doc(page)).underlays)).toEqual([]);
    // onto one frame of the picture wall: the large one at the left is the first
    await drop(page, view, [b], await onScreen(page, 4.4, 1.95, 0.12));
    await expect.poll(async () => Object.keys((await doc(page)).items['wall']!.pictures ?? {})).toEqual(['0']);
    const name = async (id: string) => { const d = await doc(page), p = d.items[id]!.pictures?.[0]; return p && d.assets[p.asset]!.name; };
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await copied(page, await picture(page, 'c.png', {w: 800, h: 600, type: 'image/png', mark: 'C'}));
    await select(page, 'one');
    await page.keyboard.press('Control+v');
    await expect.poll(() => name('one')).toBeTruthy();
    // the button asks the clipboard, too
    await select(page, 'poster');
    await panel(page).locator('#own-paste').click();
    await expect.poll(() => name('poster')).toBeTruthy();
    expect((await doc(page)).items['poster']!.pictures).toEqual((await doc(page)).items['one']!.pictures);
    // copied in here: Ctrl+V means the piece
    const n = Object.keys((await doc(page)).items).length;
    await page.keyboard.press('Control+c');
    await page.keyboard.press('Control+v');
    await page.waitForFunction(() => window.sourhouse.editor.tool?.id === 'paste');
    const free = await onScreen(page, 3.3, 1.5, 1.5);
    await page.mouse.move(free.x, free.y, {steps: 3});
    await page.mouse.click(free.x, free.y);
    await expect.poll(async () => Object.keys((await doc(page)).items).length).toBe(n + 1);
    const d = await doc(page);
    expect(Object.values(d.items).filter(i => i.pictures?.[0]?.asset === d.items['poster']!.pictures![0]!.asset).length).toBe(3);
    expect(errors).toEqual([]);
});

test('several at once on the picture wall', async ({page}) => {
    const errors = await room(page);
    await select(page, 'wall');
    const files = await Promise.all([1, 2, 3, 4, 5, 6, 7].map(i => picture(page, `bild${i}.jpg`, i % 2 ? {w: 900, h: 600, mark: String(i)} : {w: 600, h: 900, mark: String(i)})));
    await panel(page).locator('#own-files').setInputFiles(files);
    await expect.poll(async () => Object.keys((await doc(page)).items['wall']!.pictures ?? {}).length).toBe(6);
    await expect(page.locator('sh-toasts')).toContainText('6 Rahmen');
    await stand(page, 5, 1.7, 2.2);
    await shot(page, 'wall-near');
    await panel(page).locator('.wall button').nth(3).click();
    await expect(panel(page).locator('.name')).toHaveText('bild4.jpg');
    await panel(page).locator('#own-remove').click();
    expect(Object.keys((await doc(page)).items['wall']!.pictures!)).toEqual(['0', '1', '2', '4', '5']);
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    expect((await doc(page)).items['wall']!.pictures).toBeUndefined();
    expect((await doc(page)).assets).toEqual({});
    await page.keyboard.press('Control+y');
    await stand(page, 3.5, 1.6, 4.6);
    await shot(page, 'wall-far');
    if (SHOTS) {
        await page.emulateMedia({colorScheme: 'dark'});
        await page.waitForTimeout(500);
        await shot(page, 'wall-dark');
    }
    // what the assistant is shown has empty frames; afterwards they are full again
    const seen = await page.locator('sh-view3d').evaluate(async v => {
        const b = await (v as HTMLElementTagNameMap['sh-view3d']).photograph({eye: [5, 1.7, 2.3], yaw: 0, pitch: 0, fov: 40}, 600, 400), i = await createImageBitmap(b!), c = document.createElement('canvas'), g = c.getContext('2d')!;
        [c.width, c.height] = [600, 400];
        g.drawImage(i, 0, 0);
        const {data} = g.getImageData(0, 0, 600, 400);
        let strong = 0;
        for (let k = 0; k < data.length; k += 4) if (Math.max(data[k]!, data[k + 1]!, data[k + 2]!) - Math.min(data[k]!, data[k + 1]!, data[k + 2]!) > 110) strong++;
        return strong;
    });
    expect(seen).toBeLessThan(200);
    await stand(page, 5, 1.7, 2.2);
    expect(await colors(page, [[4.3, 2.1]])).not.toEqual(['grey']);
    expect(errors).toEqual([]);
});

test('project file, exports with and without, and bytes that come late', async ({page}) => {
    test.slow();
    await page.addInitScript(() => { for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) delete (window as unknown as Record<string, unknown>)[k]; });
    await room(page);
    await select(page, 'one');
    await panel(page).locator('#own-files').setInputFiles(await picture(page, 'see.jpg', {w: 1000, h: 1400}));
    await expect.poll(async () => Object.keys((await doc(page)).assets).length).toBe(1);
    const [id] = Object.keys((await doc(page)).assets), bytes = Buffer.from(await bytesOf(page, id!));
    const get = async (action: string): Promise<Buffer> => {
        const coming = page.waitForEvent('download');
        await page.evaluate(a => window.sourhouse.editor.run(a), action);
        return readFile(await (await coming).path());
    };
    const file = await get('file.save'), glb = await get('file.export.glb'), sh3d = await get('file.export.sh3d'), feezal = await get('file.export.feezal');
    expect(Buffer.from(unzipSync(file)[`assets/${id}`]!).equals(bytes)).toBe(true);
    expect(glb.includes(bytes)).toBe(true);
    expect(Object.values(unzipSync(sh3d)).some(b => Buffer.from(b).equals(bytes))).toBe(true);
    // feezal gets a small one, drawn anew
    await expect(page.locator('sh-toasts')).toContainText('eigene Bilder inbegriffen');
    expect(feezal.includes(bytes)).toBe(false);
    const jpeg = imagesOf(feezal);
    expect(jpeg).toHaveLength(1);
    const [w, h] = await page.evaluate(async b => { const i = await createImageBitmap(new Blob([Uint8Array.from(b)])); return [i.width, i.height]; }, [...jpeg[0]!]);
    expect(Math.max(w!, h!)).toBe(512);
    if (SHOTS) for (const [n, b] of [['house.glb', glb], ['house.sh3d', sh3d], ['feezal.glb', feezal]] as const) await (await import('node:fs/promises')).writeFile(`${SHOTS}/${n}`, b);
    await page.locator('sh-top-bar #share').click();
    const pictures = page.locator('sh-top-bar #export-pictures');
    await expect(pictures).toHaveAttribute('aria-checked', 'true');
    const note = page.locator('sh-top-bar #export-pictures-note');
    await expect(note).toHaveText('Die Bilder stecken in der Datei: Wer sie bekommt, sieht sie.');
    await shot(page, 'menu');
    await pictures.click();
    await expect(note).toHaveText('Die Bilder bleiben hier, ihre Rahmen sind in der Datei leer.');
    await shot(page, 'menu-without');
    await page.keyboard.press('Escape');
    expect((await get('file.export.glb')).includes(bytes)).toBe(false);
    expect(Object.values(unzipSync(await get('file.export.sh3d'))).some(b => Buffer.from(b).equals(bytes))).toBe(false);
    const without = await get('file.export.feezal');
    expect(imagesOf(without)).toEqual([]);
    expect(without.length).toBeLessThan(feezal.length);

    // sweeping: named by an undo step or an earlier state it stays, otherwise it goes after a day
    const swept = await page.evaluate(async id => {
        const io = await import(/* @vite-ignore */ `${location.origin}/src/io/db.ts`) as typeof import('../src/io/db.ts'), {store} = window.sourhouse.editor, d = await io.db();
        const age = async (a: string) => { const r = (await d.get('assets', a))!; await d.put('assets', {...r, added: 0}); };
        store.update('down', x => { delete x.items['one']!.pictures; });
        await d.put('assets', {id: 'asset-nobody', bytes: new Uint8Array(3), added: 0});
        await new Promise(go => setTimeout(go, 1200));
        await age(id!);
        await io.sweepAssets();
        return [store.doc.assets[id!] === undefined, await d.count('assets', id!), await d.count('assets', 'asset-nobody')];
    }, id);
    expect(swept).toEqual([true, 1, 0]);

    // on a browser that has never seen it: the house first, the picture later
    const other = await page.context().browser()!.newContext({locale: 'de-DE'}), p2 = await other.newPage();
    await room(p2);
    await p2.evaluate(id => window.sourhouse.editor.store.update('hang', d => {
        d.assets[id!] = {id: id!, name: 'see.jpg', kind: 'image', format: 'jpg', pixels: [1000, 1400]};
        d.items['one']!.pictures = {0: {asset: id!}};
    }), id);
    await stand(p2, 1.2, 1.45, 1.6);
    const spots: [number, number][] = [[1.1, 1.6], [1.3, 1.6], [1.1, 1.3], [1.3, 1.3]];
    expect(await colors(p2, spots)).toEqual(['grey', 'grey', 'grey', 'grey']);
    await shot(p2, 'waiting');
    await p2.evaluate(async ([id, b]) => {
        const m = await import(/* @vite-ignore */ `${location.origin}/src/io/assets.ts`) as typeof import('../src/io/assets.ts');
        await m.putBytes(id as string, Uint8Array.from(b as number[]));
    }, [id!, [...bytes]] as const);
    await expect.poll(() => colors(p2, spots)).toEqual(['red', 'green', 'blue', 'yellow']);
    await other.close();
});

test('on another device, a phone, and back', async ({browser, baseURL}) => {
    const s = await site(baseURL!, true), open: BrowserContext[] = [];
    try {
        const device = async (more = {}): Promise<Page> => {
            const c = await browser.newContext({locale: 'de-DE', ...more});
            open.push(c);
            const page = await c.newPage();
            s.p.user = 'Anna';
            await page.goto(s.url);
            await page.waitForFunction(() => window.sourhouse?.editor, undefined, {timeout: 20_000});
            await page.waitForLoadState('networkidle', {timeout: 1500}).catch(() => undefined);
            return page;
        };
        const a = await device();
        await build(a);
        await select(a, 'one');
        await panel(a).locator('#own-files').setInputFiles(await picture(a, 'see.jpg', {w: 1000, h: 1400}));
        await expect.poll(async () => Object.keys((await doc(a)).assets).length).toBe(1);
        await expect(a.locator('sh-top-bar .save')).toHaveClass(/\bsent\b/);
        const [id] = Object.keys((await doc(a)).assets);
        const b = await device({viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'});
        await expect.poll(async () => (await doc(b)).items['one']?.pictures).toEqual({0: {asset: id}});
        expect(await bytesOf(b, id!)).toEqual(await bytesOf(a, id!));
        await b.locator('[data-tab="3d"]').tap();
        await b.evaluate(() => window.sourhouse.editor.set({layout: '3d', wallView: 'full', showRoof: false}));
        await stand(b, 1.2, 1.45, 2);
        // on a phone everything is locked until somebody wants to change something
        await b.evaluate(() => window.sourhouse.editor.setLock('off'));
        await select(b, 'one');
        await expect(panel(b).locator('#own-shoot')).toHaveText('Fotografieren');
        await b.waitForTimeout(600);
        await shot(b, 'phone');
        await panel(b).locator('#own-camera').setInputFiles(await picture(b, 'image.jpg', {w: 1600, h: 1200, exif: true, mark: 'P'}));
        await expect.poll(async () => Object.values((await doc(a)).assets).map(x => x.name), {timeout: 15_000}).toEqual(['image.jpg']);
        await stand(a, 1.2, 1.45, 1.6);
        await expect.poll(() => colors(a, [[1.1, 1.6], [1.3, 1.3]])).toEqual(['red', 'yellow']);
    } finally {
        for (const c of open) await c.close();
        await s.stop();
    }
});

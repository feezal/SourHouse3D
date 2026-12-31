import {expect, test, type Page} from '@playwright/test';
import {takesFiles} from './files-kit.ts';
import {strToU8} from 'fflate';
import {TABLE, library, sh3d} from '../test/sh3d-import-home.ts';

const ready = async (page: Page) => {
    takesFiles(page);
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
};
/** A hint with a button goes after seven seconds. Without a graphics card the first picture of the house takes longer than that, and nobody could press it. */
const hintsStay = (page: Page) => page.addInitScript(() => {
    const later = window.setTimeout.bind(window);
    window.setTimeout = ((run: () => void, ms?: number) => later(run, ms === 7000 ? 120_000 : ms)) as typeof window.setTimeout;
});
const pick = async (page: Page, action: string, name: string, bytes: Uint8Array) => {
    page.once('filechooser', c => void c.setFiles({name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes)}));
    await page.evaluate(id => void window.sourhouse.editor.run(id), action);
};
const doc = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc);

test('a Sweet Home 3D home opens, says what it did, and is whole after a reload', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await hintsStay(page);
    await ready(page);
    await pick(page, 'file.import.sh3d', 'Probe.sh3d', sh3d());
    await expect.poll(async () => Object.keys((await doc(page)).walls).length).toBe(6);
    await page.getByText('Details', {exact: true}).click();
    await expect(page.getByText('Was übernommen wurde')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Was übernommen wurde')).toBeHidden();
    const before = await doc(page);
    // saved, then read again from the browser's own store
    await expect(page.locator('#save-state.saved')).toBeVisible();
    await page.reload();
    await expect.poll(async () => Object.keys((await doc(page)).walls).length).toBe(6);
    expect(await doc(page)).toEqual(before);
    const table = before.items['table']!.type;
    const shown = () => page.evaluate(async type => {
        // the address the app itself loaded: after an edit the dev server adds a stamp to it, and that is another module
        const url = performance.getEntriesByType('resource').map(r => r.name).find(n => n.includes('/src/catalog/index.ts'))!;
        const {itemType} = await import(/* @vite-ignore */ url) as typeof import('../src/catalog/index.ts');
        const t = itemType(type);
        return t ? t.build({w: 1, d: 1, h: 1}, {}).length : -1;
    }, table);
    await expect.poll(shown).toBe(2);
    expect(errors).toEqual([]);
});

test('a dropped home opens too; a broken one says so', async ({page}) => {
    await ready(page);
    const drop = (name: string, bytes: number[]) => page.evaluate(({name, bytes}) => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], name));
        for (const type of ['dragover', 'drop']) window.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true}));
    }, {name, bytes});
    await drop('kaputt.sh3d', [1, 2, 3]);
    await expect(page.getByText('kaputt.sh3d')).toBeVisible();
    expect(Object.keys((await doc(page)).walls)).toEqual([]);
    await drop('Probe.sh3d', [...sh3d()]);
    await expect.poll(async () => Object.keys((await doc(page)).walls).length).toBe(6);
});

test('an OBJ is in the hand at once, a library in the catalogue', async ({page}) => {
    await ready(page);
    await pick(page, 'file.import.model', 'mein_tisch.obj', strToU8(TABLE));
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.tool?.id)).toBe('item');
    const plan = (await page.locator('sh-plan').boundingBox())!;
    await page.mouse.move(plan.x + plan.width / 2, plan.y + plan.height / 2, {steps: 4});
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(async () => Object.values((await doc(page)).items).map(i => [i.w, i.d, i.h])).toEqual([[2, 1, 1]]);
    await pick(page, 'file.import.model', 'lampen.sh3f', library());
    await expect.poll(async () => Object.values((await doc(page)).assets).map(a => a.name).toSorted()).toEqual(['Lampe', 'mein tisch']);
});

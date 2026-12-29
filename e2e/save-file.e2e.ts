import {readFile} from 'node:fs/promises';
import {expect, test, type Page} from '@playwright/test';

// Firefox, Safari and every page that is not on https have no file pickers: there saving is a download, opening a file field.
const open = async (page: Page) => {
    await page.addInitScript(() => {
        for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) delete (window as unknown as Record<string, unknown>)[k];
    });
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.update('wall', d => {
            d.name = 'Haus am See';
            d.walls.w = {id: 'w', levelId: store.levelId, a: {x: 0, y: 0}, b: {x: 4.3217, y: 0}, thickness: 0.2};
        });
    });
};

test('without a file picker, saving from the menu brings a file that opens again', async ({page}) => {
    await open(page);
    const coming = page.waitForEvent('download');
    await page.locator('sh-top-bar #share').click();
    await page.locator('sh-top-bar .menu button', {hasText: 'Als Datei speichern'}).click();
    const file = await coming;
    expect(file.suggestedFilename()).toBe('Haus am See.sourhouse');
    const path = await file.path();
    expect((await readFile(path)).subarray(0, 2).toString()).toBe('PK');

    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls))).toEqual([]);
    const chooser = page.waitForEvent('filechooser');
    await page.keyboard.press('Control+o');
    await (await chooser).setFiles({name: file.suggestedFilename(), mimeType: 'application/octet-stream', buffer: await readFile(path)});
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.doc.walls['w']?.b.x)).toBe(4.3217);
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.name)).toBe('Haus am See');
});

test('the two GLB exports have names of their own', async ({page}) => {
    await open(page);
    for (const [id, name] of [['file.export.feezal', 'Haus am See-feezal.glb'], ['file.export.glb', 'Haus am See.glb']] as const) {
        const coming = page.waitForEvent('download');
        await page.evaluate(id => window.sourhouse.editor.run(id), id);
        expect((await coming).suggestedFilename()).toBe(name);
    }
});

import {readFile} from 'node:fs/promises';
import {expect, test, type Page} from '@playwright/test';
import {takesFiles} from './files-kit.ts';

// Firefox, Safari and every page that is not on https have no file pickers: there saving is a download, opening a file field.
const open = async (page: Page) => {
    await page.addInitScript(() => {
        for (const k of ['showSaveFilePicker', 'showOpenFilePicker']) delete (window as unknown as Record<string, unknown>)[k];
    });
    takesFiles(page);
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
    // a field outside the page may be collected as garbage while somebody is choosing, and what was chosen is lost
    expect(await (await chooser).element().evaluate(e => e.isConnected)).toBe(true);
    await (await chooser).setFiles({name: file.suggestedFilename(), mimeType: 'application/octet-stream', buffer: await readFile(path)});
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.doc.walls['w']?.b.x)).toBe(4.3217);
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.name)).toBe('Haus am See');
    await expect(page.locator('body > input[type=file]')).toHaveCount(0);

    // also from a dialog, behind which nothing can be reached
    await page.evaluate(() => window.sourhouse.editor.run('file.models'));
    const again = page.waitForEvent('filechooser');
    await page.locator('sh-models #pick').click();
    await (await again).setFiles({name: 'x.sourmodel', mimeType: 'application/octet-stream', buffer: Buffer.from('nothing')});
    await expect(page.locator('sh-models')).toContainText('lässt sich nicht benutzen');
});

test('the two GLB exports have names of their own', async ({page}) => {
    await open(page);
    for (const [id, name] of [['file.export.feezal', 'Haus am See-feezal.glb'], ['file.export.glb', 'Haus am See.glb']] as const) {
        const coming = page.waitForEvent('download');
        await page.evaluate(id => window.sourhouse.editor.run(id), id);
        expect((await coming).suggestedFilename()).toBe(name);
    }
});

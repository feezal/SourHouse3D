// How far the bars of a railing stand apart, typed in the panel; and an imported railing, whose bars are fixed.
import {expect, test} from '@playwright/test';
import {takesFiles} from './files-kit.ts';
import {strToU8, zipSync} from 'fflate';
import {MTL, box} from '../test/sh3d-import-home.ts';

test('the bar gap is typed like every length, says what came of it, and warns quietly', async ({page}) => {
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app') !== null);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.update('x', d => void (d.barriers['b'] = {id: 'b', levelId: store.levelId, kind: 'railing', points: [{x: 0, y: 0}, {x: 3.6, y: 0}], height: 1, elevation: 0}));
        store.select([{kind: 'barrier', id: 'b'}]);
    });
    const row = page.locator('sh-inspector [data-field="bar-gap"]'), input = row.locator('input'), real = page.locator('sh-inspector [data-field="bar-gap-real"]'), hint = page.locator('sh-inspector [data-hint="bar-gap"]');
    const stored = () => page.evaluate(() => window.sourhouse.editor.store.doc.barriers['b']!.barGap);
    await expect(row).toContainText('Stababstand');
    await expect(real).toHaveCount(0);
    const type = async (text: string) => {
        await input.fill(text);
        await input.press('Enter');
    };
    await type('8 cm');
    expect(await stored()).toBe(0.08);
    await expect(real).toContainText('0,07');
    await expect(hint).toHaveCount(0);
    await type('25 cm');
    expect(await stored()).toBe(0.25);
    await expect(hint).toContainText('12 cm');
    // a slip of the pen is no thousand bars
    await type('0,0001');
    expect(await stored()).toBe(0.02);
    for (const was of [0.25, 0.08, undefined]) {
        await page.evaluate(() => window.sourhouse.editor.store.undo());
        expect(await stored()).toBe(was);
    }
});

test('an imported railing can be turned into one whose bars can be set', async ({page}) => {
    takesFiles(page);
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app') !== null);
    const xml = `<?xml version='1.0'?><home version='7200' name='x' wallHeight='250.0'><level id='l0' name='Unten' elevation='0' floorThickness='30' height='250' elevationIndex='0'/>
<pieceOfFurniture id='rail' level='l0' name='Geländer' model='1/r.obj' x='200' y='250' width='304' depth='5' height='100'/></home>`;
    const file = zipSync({'Home.xml': strToU8(xml), '1/r.obj': strToU8(`mtllib r.mtl\n${box(3, 1, 0.05, 'steel', 'bars', 0)}`), '1/r.mtl': strToU8(MTL)});
    page.once('filechooser', c => void c.setFiles({name: 'x.sh3d', mimeType: 'application/octet-stream', buffer: Buffer.from(file)}));
    await page.evaluate(() => void window.sourhouse.editor.run('file.import.sh3d'));
    await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items))).toEqual(['rail']);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.select([{kind: 'item', id: 'rail'}]);
    });
    await page.locator('sh-inspector [data-field="own-railing"]').click();
    await expect(page.locator('sh-inspector [data-field="bar-gap"]')).toContainText('Stababstand');
    const now = await page.evaluate(() => window.sourhouse.editor.store.doc);
    expect(Object.keys(now.items)).toEqual([]);
    expect(Object.values(now.barriers)[0]).toMatchObject({kind: 'railing', points: [{x: 0.5, y: 2.5}, {x: 3.5, y: 2.5}], height: 1});
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items))).toEqual(['rail']);
});

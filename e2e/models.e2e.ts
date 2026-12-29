import {readFileSync} from 'node:fs';
import {expect, test, type Page} from '@playwright/test';
import {testGlb} from '../test/packages-kit.ts';
import {site} from './server-site.ts';

// Model packages in the page: taken as text and as a file, there in every house, replaced, removed, passed on, and on a second device.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const guide = readFileSync(new URL('../docs/models/for-ai.md', import.meta.url), 'utf8'), example = (name: string): string => new RegExp(`^\`\`\`json ${name}\\n([\\s\\S]*?)^\`\`\``, 'm').exec(guide)![1]!;
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    await page.waitForTimeout(1500);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
    await page.emulateMedia({colorScheme: 'dark'});
    await page.waitForTimeout(400);
    await page.screenshot({path: `${SHOTS}/${name}-dark.png`});
    await page.emulateMedia({colorScheme: 'light'});
};
async function start(page: Page, url = '/'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto(url);
    await expect(page.locator('sh-app')).toBeVisible();
    await expect.poll(() => ed(page, "return editor.actions.has('file.models')")).toBe(true);
    return errors;
}
const dialog = (page: Page) => page.locator('sh-models');
async function paste(page: Page, text: string): Promise<void> {
    await ed(page, "editor.run('file.models')");
    await dialog(page).locator('#paste').click();
    await dialog(page).locator('textarea').fill(text);
    await dialog(page).locator('#look').click();
}
const mine = (page: Page) => ed<string[]>(page, "return Object.values(editor.store.doc.assets).filter(a => a.format === 'sourmodel').map(a => a.id)");
const drop = (page: Page, name: string, bytes: Uint8Array) => page.evaluate(([name, list]) => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(list as number[])], name as string));
    window.dispatchEvent(new DragEvent('drop', {dataTransfer: dt, bubbles: true, cancelable: true}));
}, [name, [...bytes]] as [string, number[]]);
const put = (page: Page) => ed<string>(page, `const a = editor.tool.options.type; let id = 'item-e2e';
    editor.store.update('x', d => { d.items[id] = {id, levelId: d.levels[0].id, type: a, x: 1, y: 1, rotation: 0, elevation: 0, w: 0.8, d: 0.3, h: 1.8}; }); editor.setTool('select'); editor.store.select([{kind: 'item', id}]); return id;`);

test('pasted text becomes a piece of every house, is replaced and removed, and houses keep theirs', async ({page}) => {
    const errors = await start(page);
    await paste(page, `Hier ist dein Regal:\n\n\`\`\`json\n${example('shelf')}\`\`\`\nViel Spaß!`);
    await expect(dialog(page).locator('.piece')).toContainText('Offenes Regal');
    await expect(dialog(page).locator('.piece')).toContainText('80 × 30 × 180 cm');
    await expect(dialog(page).locator('.piece sh-thumb img')).toBeVisible({timeout: 15_000});
    await shot(page, 'models-preview');
    await dialog(page).getByRole('button', {name: 'Installieren', exact: true}).click();
    await expect(dialog(page)).toHaveCount(0);
    await page.getByRole('button', {name: 'Aufstellen'}).click();
    await put(page);
    const [first] = await mine(page);
    expect(first).toBeTruthy();
    const inspector = page.locator('sh-inspector');
    await expect(inspector).toContainText('Böden');
    await expect(inspector.locator('sh-own-model')).toContainText('von Example · Lizenz CC0-1.0');
    await shot(page, 'models-inspector');

    // another house, after a new start: there without having been used
    await page.reload();
    await expect.poll(() => ed(page, 'return Object.keys(editor.store.doc.items).length')).toBe(1);
    await ed(page, "editor.run('file.new')");
    await expect.poll(() => ed(page, 'return Object.keys(editor.store.doc.items).length')).toBe(0);
    expect(await mine(page)).toEqual([]);

    // the next version, in which the shelf is wider
    const next = JSON.parse(example('shelf')) as {version: string; models: {size: {width: number}}[]};
    next.version = '1.1.0';
    next.models[0]!.size.width = 900;
    await paste(page, JSON.stringify(next));
    await expect(dialog(page).locator('#step')).toContainText('Ersetzt Version 1.0.0');
    await dialog(page).getByRole('button', {name: 'Aktualisieren', exact: true}).click();
    await expect(dialog(page)).toHaveCount(0);
    // back in the first house nothing has changed, and the new one is offered
    await ed(page, "editor.run('file.projects')");
    await page.locator('sh-projects .house:not(.current) .open').first().click();
    await expect.poll(() => mine(page)).toEqual([first]);
    await ed(page, "editor.store.select([{kind: 'item', id: 'item-e2e'}])");
    await inspector.locator('sh-own-model #take-newer').click();
    await expect.poll(() => mine(page)).not.toEqual([first]);
    expect(await mine(page)).toHaveLength(1);

    // removed: the house keeps the piece, also after a new start
    await ed(page, "editor.run('file.models')");
    await shot(page, 'models-list');
    await dialog(page).locator('[data-do=remove]').click();
    await dialog(page).locator('[data-do=sure]').click();
    await expect(dialog(page)).toContainText('Noch nichts installiert.');
    await page.waitForTimeout(800);
    await page.reload();
    await expect.poll(() => ed(page, "return editor.model.parts.filter(p => p.ref.id === 'item-e2e').length")).toBeGreaterThan(2);
    expect(errors).toEqual([]);
});

test('a GLB from a 3D program lands in this house, opens, and goes into all houses as a package', async ({page}) => {
    const errors = await start(page);
    await drop(page, 'Kleiner Schrank.glb', testGlb([{name: 'Korpus', at: [0, 0, -0.01], size: [0.8, 0.8, 0.38]}, {name: 'Tür', object: 'turns_100_door', at: [0, 0, 0.19], size: [0.8, 0.8, 0.02], origin: [-0.4, 0, 0.19]}]));
    await expect.poll(() => ed(page, 'return editor.tool.id')).toBe('item');
    await put(page);
    const inspector = page.locator('sh-inspector');
    await expect(inspector).toContainText('Geöffnet');
    await expect(inspector).toContainText('Korpus');
    await inspector.locator('sh-own-model #give').click();
    await dialog(page).locator('[name=author]').fill('Ada');
    await shot(page, 'models-give');
    const file = page.waitForEvent('download');
    await dialog(page).locator('#save-package').click();
    expect((await file).suggestedFilename()).toBe('kleiner-schrank.sourmodel');
    await dialog(page).locator('#give').click();
    await dialog(page).locator('#everywhere').click();
    await expect(dialog(page).locator('.piece')).toContainText('Kleiner Schrank');
    await dialog(page).locator('#install').click();
    await expect(dialog(page)).toHaveCount(0);
    await ed(page, "editor.run('file.new')");
    await expect.poll(() => ed(page, 'return Object.keys(editor.store.doc.items).length')).toBe(0);
    await page.reload();
    await expect.poll(() => ed(page, "return editor.actions.has('file.models')")).toBe(true);
    // its model is read when its tile is seen
    await ed(page, "editor.run('file.models')");
    await expect(dialog(page).locator('.pack sh-thumb img')).toBeVisible({timeout: 15_000});
    await expect(dialog(page).locator('.pack')).toContainText('von Ada · Lizenz CC0-1.0');
    expect(errors).toEqual([]);
});

test('a package with mistakes says what is wrong, for the AI to read, and the instructions are one click away', async ({page, context}) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await start(page);
    // anywhere in the page, like a picture
    await page.evaluate(text => {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        document.body.dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true}));
    }, example('table').replace('"wood"', '"wod"').replace('height - 22', 'hight - 22'));
    await expect(dialog(page)).toContainText('Dieses Paket lässt sich nicht benutzen');
    await expect(dialog(page).locator('.problems')).toContainText('did you mean');
    await shot(page, 'models-errors');
    await dialog(page).locator('#copy-errors').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('models[0].surfaces[0].material');
    await dialog(page).locator('#cancel').click();
    await dialog(page).getByRole('button', {name: 'Schließen'}).click();
    await page.locator('sh-top-bar #more').click();
    await page.locator('sh-top-bar').getByText('Möbel von einer KI bauen lassen …').click();
    await dialog(page).getByRole('button', {name: 'Anleitung für die KI kopieren'}).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(guide);
    await shot(page, 'models-guide');
    await page.setViewportSize({width: 390, height: 844});
    await shot(page, 'models-guide-phone');
    await dialog(page).locator('#back').click();
    await shot(page, 'models-list-phone');
});

test('installed on one device it is there on the other, and gone there when it is removed', async ({browser, baseURL}) => {
    const s = await site(baseURL!, false, undefined, {SH_OPEN: 'yes'}), a = await (await browser.newContext()).newPage(), b = await (await browser.newContext()).newPage();
    try {
        await start(a, s.url);
        await paste(a, example('table'));
        await dialog(a).locator('#install').click();
        const there = (page: Page) => ed<number>(page, "return fetch('api/models', {headers: {'x-sourhouse': '1'}}).then(r => r.json()).then(r => r.models.filter(m => !m.gone).length)");
        await expect.poll(() => there(a)).toBe(1);
        await start(b, s.url);
        await ed(b, "editor.run('file.models')");
        await expect(dialog(b).locator('.pack')).toContainText('Runder Beistelltisch');
        await expect(dialog(b)).toContainText('auf deinem Server');
        await dialog(b).locator('[data-do=remove]').click();
        await dialog(b).locator('[data-do=sure]').click();
        await expect.poll(() => there(b)).toBe(0);
        await a.reload();
        await expect.poll(() => ed(a, "return editor.actions.has('file.models')")).toBe(true);
        await ed(a, "editor.run('file.models')");
        await expect(dialog(a)).toContainText('Noch nichts installiert.');
    } finally {
        await a.context().close();
        await b.context().close();
        await s.stop();
    }
});

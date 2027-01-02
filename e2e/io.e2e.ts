import {readFile} from 'node:fs/promises';
import {expect, test, type Page} from '@playwright/test';
import {takesFiles} from './files-kit.ts';

const ready = async (page: Page) => {
    takesFiles(page);
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
};
const wall = (page: Page, x: number) => page.evaluate(x => {
    const {store} = window.sourhouse.editor;
    store.update('wall', d => void (d.walls[`w${x}`] = {id: `w${x}`, levelId: store.levelId, a: {x, y: 0}, b: {x, y: 4}, thickness: 0.2}));
}, x);
const walls = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).toSorted());
const name = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc.name);
const row = (page: Page) => page.evaluate(async () => {
    const open = indexedDB.open('sourhouse');
    const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
    const get = <T>(s: string) => new Promise<T[]>(go => {
        const r = db.transaction(s).objectStore(s).getAll();
        r.onsuccess = () => go(r.result as T[]);
    });
    const out = {projects: await get<{name: string; rev: number}>('projects'), docs: await get<{doc: {walls: object}}>('docs'), versions: await get<object>('versions')};
    db.close();
    return {projects: out.projects.map(p => [p.name, p.rev]), walls: out.docs.map(d => Object.keys(d.doc.walls).length).toSorted(), versions: out.versions.length};
});

test('a house survives a reload; an untouched one is not listed', async ({page}) => {
    await ready(page);
    expect((await row(page)).projects).toEqual([]);
    await wall(page, 1);
    await expect.poll(async () => (await row(page)).walls).toEqual([1]);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    expect(await walls(page)).toEqual(['w1']);
});

test('a change right before the page goes away is kept', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await expect.poll(async () => (await row(page)).walls).toEqual([1]);
    for (let i = 2; i < 7; i++) {
        // from the dev server the page is hundreds of files; reloaded while they are still on their way, the browser refuses some of the next ones
        await page.waitForLoadState('networkidle');
        await page.evaluate(i => {
            const {store} = window.sourhouse.editor;
            store.update('wall', d => void (d.walls[`w${i}`] = {id: `w${i}`, levelId: store.levelId, a: {x: i, y: 0}, b: {x: i, y: 4}, thickness: 0.2}));
            location.reload();
        }, i);
        await page.waitForFunction(i => document.querySelector('sh-app') !== null && window.sourhouse.editor.store.doc.walls[`w${i}`] !== undefined, i);
    }
    const r = await row(page);
    expect(r.projects.length).toBe(1);
    expect(r.walls).toEqual([6]);
    expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('sh.rescue')))).toEqual([]);
});

test('two windows: one follows the other; when both change something there are two houses', async ({page, context}) => {
    await ready(page);
    await wall(page, 1);
    await expect.poll(async () => (await row(page)).walls).toEqual([1]);
    const other = await context.newPage();
    await ready(other);
    expect(await walls(other)).toEqual(['w1']);
    await wall(other, 2);
    await expect.poll(() => walls(page)).toEqual(['w1', 'w2']);
    await wall(page, 3);
    await expect.poll(() => walls(other)).toEqual(['w1', 'w2', 'w3']);
    // at the same moment
    await Promise.all([wall(page, 4), wall(other, 5)]);
    await expect.poll(async () => (await row(page)).walls).toEqual([4, 4]);
    const both = [await walls(page), await walls(other)].map(w => w.join()).toSorted();
    expect(both).toEqual(['w1,w2,w3,w4', 'w1,w2,w3,w5']);
    expect((await name(page)) === (await name(other))).toBe(false);
});

test('new keeps the old one; the file goes out and comes back', async ({page}) => {
    await page.addInitScript(() => {
        // the download is what a test can catch
        delete (window as {showSaveFilePicker?: unknown}).showSaveFilePicker;
    });
    await ready(page);
    await wall(page, 1);
    const saved = page.waitForEvent('download');
    await page.evaluate(() => window.sourhouse.editor.run('file.save'));
    const file = await (await saved).path();
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => walls(page)).toEqual([]);
    expect((await row(page)).walls).toEqual([1]);
    const {readFileSync} = await import('node:fs');
    const bytes = [...readFileSync(file)];
    await page.evaluate(bytes => {
        const data = new DataTransfer();
        data.items.add(new File([new Uint8Array(bytes)], 'haus.sourhouse'));
        for (const type of ['dragover', 'drop']) window.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true}));
    }, bytes);
    await expect.poll(() => walls(page)).toEqual(['w1']);
    await expect.poll(async () => (await row(page)).walls).toEqual([1, 1]);
});

test('Ctrl+S and Ctrl+O without the file dialogs of Chromium: a download, and picking it again', async ({page}, info) => {
    await page.addInitScript(() => {
        delete (window as {showSaveFilePicker?: unknown}).showSaveFilePicker;
        delete (window as {showOpenFilePicker?: unknown}).showOpenFilePicker;
    });
    await ready(page);
    await wall(page, 1);
    await page.evaluate(() => window.sourhouse.editor.store.update('name', d => void (d.name = 'Am Hang 3')));
    const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
    expect(file.suggestedFilename()).toBe('Am Hang 3.sourhouse');
    const path = info.outputPath('haus.sourhouse');
    await file.saveAs(path);
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => walls(page)).toEqual([]);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
    await chooser.setFiles(path);
    await expect.poll(() => walls(page)).toEqual(['w1']);
    expect(await name(page)).toBe('Am Hang 3');
});

test('Ctrl+S with a file dialog asks once and then writes the same file', async ({page}) => {
    // no test can use the dialogs themselves; a file of the browser's own file system has the same handle
    await page.addInitScript(() => {
        const w = window as unknown as Record<string, unknown>, asked: string[] = [];
        w['asked'] = asked;
        const file = async () => (await navigator.storage.getDirectory()).getFileHandle('haus.sourhouse', {create: true});
        w['showSaveFilePicker'] = async () => (asked.push('save'), file());
        w['showOpenFilePicker'] = async () => (asked.push('open'), [await file()]);
    });
    const asked = () => page.evaluate(() => (window as unknown as {asked: string[]}).asked);
    const written = () => page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getFileHandle('haus.sourhouse', {create: true})).getFile()).lastModified);
    const toast = () => page.evaluate(() => window.sourhouse.editor.toast?.text ?? '');
    await ready(page);
    await wall(page, 1);
    await page.keyboard.press('Control+s');
    await expect.poll(toast).toContain('haus.sourhouse');
    const first = await written();
    await wall(page, 2);
    await page.keyboard.press('Control+s');
    await expect.poll(written).toBeGreaterThan(first);
    expect(await asked()).toEqual(['save']);
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => walls(page)).toEqual([]);
    await page.keyboard.press('Control+o');
    await expect.poll(() => walls(page)).toEqual(['w1', 'w2']);
    expect(await asked()).toEqual(['save', 'open']);
});

test('a reload comes back to the storey one was on', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.update('storey', d => void d.levels.push({...d.levels[0]!, id: 'upper', name: 'Oben', elevation: 2.75}));
        store.setLevel('upper');
    });
    await expect.poll(async () => (await row(page)).walls).toEqual([1]);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId)).toBe('upper');
    await page.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => walls(page)).toEqual([]);
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId)).not.toBe('upper');
});

test('my houses: copy, rename, delete, an earlier state back', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await expect.poll(async () => (await row(page)).walls).toEqual([1]);
    // the first save after a start keeps what was there
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await wall(page, 2);
    await expect.poll(async () => (await row(page)).versions).toBe(1);

    const open = () => page.evaluate(() => window.sourhouse.editor.run('file.projects'));
    const dialog = page.locator('sh-projects'), houses = dialog.locator('.house');
    await open();
    await expect(houses).toHaveCount(1);
    await expect(houses.locator('img')).toHaveCount(1);
    await houses.locator('.foot .btn').nth(1).click();
    await expect(houses).toHaveCount(2);
    const copy = dialog.locator('.house:not(.current)');
    await copy.locator('.foot .btn').nth(0).click();
    await copy.locator('input').fill('Variante');
    await copy.locator('input').press('Enter');
    await expect(copy.locator('.name')).toHaveText('Variante');
    await copy.locator('.open').click();
    await expect(dialog).toHaveCount(0);
    expect(await name(page)).toBe('Variante');

    // delete the open one: asked in place, and the other one is untouched
    await open();
    await dialog.locator('.house.current .foot .btn').nth(3).click();
    await dialog.locator('#delete').click();
    await expect(houses).toHaveCount(1);
    expect((await row(page)).walls).toEqual([2]);

    await houses.locator('.foot .btn').nth(2).click();
    await dialog.locator('#restore').click();
    await expect(dialog).toHaveCount(0);
    expect(await walls(page)).toEqual(['w1']);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await walls(page)).toEqual(['w1', 'w2']);
});

test('the example house goes out in every format', async ({page}) => {
    test.setTimeout(90_000);
    await ready(page);
    await page.evaluate(() => window.sourhouse.editor.run('file.demo'));
    // `run` does not wait, and an empty house has nothing to export
    await expect.poll(async () => (await walls(page)).length).toBeGreaterThan(5);
    // looking at the example does not put it into the list
    expect((await row(page)).projects).toEqual([]);
    const heads = {feezal: 'glTF', glb: 'glTF', sh3d: 'PK', svg: '<', png: '\x89PNG'};
    for (const [id, head] of Object.entries(heads)) {
        const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(id => window.sourhouse.editor.run(`file.export.${id}`), id)]);
        const bytes = await readFile(await file.path());
        expect(bytes.subarray(0, head.length).toString('latin1'), id).toBe(head);
        expect(bytes.length, id).toBeGreaterThan(20_000);
        if (process.env['SH_OUT']) await file.saveAs(`${process.env['SH_OUT']}/demo-${id}${file.suggestedFilename().replace(/^.*(\.\w+)$/, '$1')}`);
    }
});

const undoable = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.steps(99).map(s => Object.keys(s.doc.walls).length));

test('undo goes on after a reload, also for a change made right before it; what is not sound is dropped', async ({page}) => {
    await ready(page);
    for (let i = 1; i < 4; i++) await wall(page, i);
    await expect.poll(async () => (await row(page)).walls).toEqual([3]);
    await page.waitForFunction(() => !window.sourhouse.editor.store.busy);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    expect(await undoable(page)).toEqual([0, 1, 2]);
    await page.keyboard.press('Control+z');
    expect(await walls(page)).toEqual(['w1', 'w2']);
    await expect.poll(async () => (await row(page)).walls).toEqual([2]);

    await wall(page, 5);
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    expect(await walls(page)).toEqual(['w1', 'w2', 'w5']);
    await page.keyboard.press('Control+z');
    expect(await walls(page)).toEqual(['w1', 'w2']);
    await expect.poll(async () => (await row(page)).walls).toEqual([2]);

    // somebody's else step, and one with a broken wall: the house opens all the same
    for (const bad of ['foreign', 'broken']) {
        await page.evaluate(async bad => {
            const open = indexedDB.open('sourhouse');
            const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
            const tx = db.transaction('docs', 'readwrite'), all = tx.objectStore('docs').getAll();
            await new Promise(go => (all.onsuccess = go));
            const r = all.result[0] as {doc: {id: string; walls: object}; steps: unknown[]};
            r.steps = [{label: 'x', doc: bad === 'foreign' ? {...r.doc, id: 'other'} : {...r.doc, walls: {q: {id: 'q'}}}}];
            tx.objectStore('docs').put(r);
            await new Promise(go => (tx.oncomplete = go));
            db.close();
        }, bad);
        await page.reload();
        await page.waitForFunction(() => document.querySelector('sh-app') !== null);
        expect(await walls(page)).toEqual(['w1', 'w2']);
        expect(await undoable(page)).toEqual([]);
    }
});

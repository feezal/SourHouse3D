// Nobody loses work without being told: a browser that does not store, windows that close at the wrong moment, damaged data.
import {expect, test, type Page} from '@playwright/test';

const ready = async (page: Page) => {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null, undefined, {timeout: 30_000});
};
const again = async (page: Page) => {
    await page.reload();
    await page.waitForFunction(() => document.querySelector('sh-app') !== null, undefined, {timeout: 30_000});
};
const wall = (page: Page, x: number) => page.evaluate(x => {
    const {store} = window.sourhouse.editor;
    store.update('wall', d => void (d.walls[`w${x}`] = {id: `w${x}`, levelId: store.levelId, a: {x, y: 0}, b: {x, y: 4}, thickness: 0.2}));
}, x);
const walls = (page: Page) => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.walls).toSorted().join());
const toasts = (page: Page) => page.locator('sh-toasts');
const saved = (page: Page) => expect(page.locator('#save-state')).toHaveClass(/(^| )saved/);
/** switches that survive a reload: 'gone' = no database at all, 'silent' = it never answers, 'full' = nothing more goes in, 'files' = only models and pictures do not */
const faults = (page: Page) => page.addInitScript(() => {
    const on = (f: string) => localStorage.getItem('test.fault') === f;
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) {
        if (on('gone')) throw new DOMException('denied', 'SecurityError');
        const r = open.apply(this, a);
        if (on('silent')) for (const type of ['success', 'error', 'blocked', 'upgradeneeded']) r.addEventListener(type, e => e.stopImmediatePropagation());
        return r;
    };
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
        if (on('full') || (on('files') && this.name === 'assets')) throw new DOMException('full', 'QuotaExceededError');
        return put.apply(this, a);
    };
});
const fault = (page: Page, f: string) => page.evaluate(f => localStorage.setItem('test.fault', f), f);
const inDb = (page: Page, change: string) => page.evaluate(async change => {
    const open = indexedDB.open('sourhouse');
    const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
    const tx = db.transaction(['docs', 'versions'], 'readwrite'), all = tx.objectStore('docs').getAll();
    await new Promise(go => (all.onsuccess = go));
    const row = all.result[0];
    new Function('row', change)(row);
    tx.objectStore('docs').put(row);
    await new Promise(go => (tx.oncomplete = go));
    db.close();
}, change);

test.beforeEach(async ({page}) => {
    await page.addInitScript(() => {
        delete (window as {showSaveFilePicker?: unknown}).showSaveFilePicker;
    });
    await faults(page);
    page.on('dialog', d => void d.accept());
});

for (const f of ['gone', 'silent']) {
    test(`a browser without storage (${f}): the program starts, says so, and what was drawn survives a reload`, async ({page}) => {
        await ready(page);
        await fault(page, f);
        await again(page);
        await expect(toasts(page)).toContainText('nicht speichern');
        await wall(page, 1);
        await expect(page.locator('#save-state')).toHaveClass(/error/, {timeout: 20_000});
        const [file] = await Promise.all([page.waitForEvent('download'), toasts(page).getByRole('button', {name: 'Als Datei speichern'}).last().click()]);
        expect(file.suggestedFilename()).toContain('.sourhouse');
        await wall(page, 2);
        await again(page);
        expect(await walls(page)).toBe('w1,w2');
        // and when it stores again, everything goes in
        await fault(page, '');
        await again(page);
        expect(await walls(page)).toBe('w1,w2');
        await saved(page);
    });
}

test('the disk is full: the new state is opened again after a reload, not the older one that is stored', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await saved(page);
    await fault(page, 'full');
    await wall(page, 2);
    await expect(toasts(page)).toContainText('nicht speichern');
    await again(page);
    expect(await walls(page)).toBe('w1,w2');
    await expect(page.locator('#save-state')).toHaveClass(/error/);
    await wall(page, 3);
    await again(page);
    expect(await walls(page)).toBe('w1,w2,w3');
    await fault(page, '');
    await again(page);
    expect(await walls(page)).toBe('w1,w2,w3');
    await saved(page);
    const left = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('sh.rescue')));
    expect(left).toEqual([]);
    // nothing put aside is left behind: the houses, and what is installed and fetched for the catalogue, have a database each
    const names = await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name).toSorted());
    expect(names).toEqual(['sourhouse', 'sourhouse-models', 'sourhouse-sets']);
});

test('a picture the browser does not take: said at once, and stored when there is room again', async ({page}) => {
    await ready(page);
    await fault(page, 'files');
    const drop = () => page.evaluate(async () => {
        const c = document.createElement('canvas');
        c.width = c.height = 40;
        c.getContext('2d')!.fillRect(5, 5, 20, 20);
        const blob = await new Promise<Blob>(go => c.toBlob(b => go(b!)));
        const data = new DataTransfer();
        data.items.add(new File([blob], 'plan.png', {type: 'image/png'}));
        for (const type of ['dragover', 'drop']) window.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true}));
    });
    await drop();
    await expect(toasts(page)).toContainText('passt nicht mehr in den Speicher');
    await expect(page.locator('#save-state')).toHaveClass(/error/);
    await fault(page, '');
    await wall(page, 1);
    await saved(page);
    await again(page);
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.underlays).length)).toBe(1);
    await expect(toasts(page)).not.toContainText('fehlen');

    // the bytes are lost: said when the house is opened, and in the file
    await page.evaluate(async () => {
        const open = indexedDB.open('sourhouse');
        const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
        const tx = db.transaction('assets', 'readwrite');
        tx.objectStore('assets').clear();
        await new Promise(go => (tx.oncomplete = go));
        db.close();
    });
    await again(page);
    await expect(toasts(page)).toContainText('fehlen Modelle oder Bilder: 1');
    await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.sourhouse.editor.run('file.save'))]);
    await expect(toasts(page)).toContainText('ohne Modelle oder Bilder');
});

test('a reload in the middle of a drag', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await saved(page);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.begin('drag');
        store.preview(d => void (d.walls['w1']!.b.y = 7));
    });
    await again(page);
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.walls['w1']!.b.y)).toBe(7);
    await saved(page);
    await page.keyboard.press('Control+z');
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.walls['w1']!.b.y)).toBe(4);
});

test('damaged and newer houses', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await wall(page, 2);
    await saved(page);
    await inDb(page, 'row.doc.walls.w2.a = null; row.steps = []');
    await again(page);
    expect(await walls(page)).toBe('w1');
    await expect(toasts(page)).toContainText('beschädigte Teile');
    // a newer version wrote it: untouched, and no older state in its place
    await inDb(page, 'row.doc.format = "sourhouse/2"');
    await again(page);
    await expect(toasts(page)).toContainText('neueren Version');
    await wall(page, 5);
    await saved(page);
    const formats = await page.evaluate(async () => {
        const open = indexedDB.open('sourhouse');
        const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
        const all = db.transaction('docs').objectStore('docs').getAll();
        await new Promise(go => (all.onsuccess = go));
        db.close();
        return all.result.map((r: {doc: {format: string}}) => r.doc.format).toSorted();
    });
    expect(formats).toEqual(['sourhouse/1', 'sourhouse/2']);
});

test('files that are not what they say', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    const drop = (name: string, text: string) => page.evaluate(([name, text]) => {
        const data = new DataTransfer();
        data.items.add(new File([text!], name!));
        for (const type of ['dragover', 'drop']) window.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true}));
    }, [name, text]);
    for (const [name, text, why] of [
        ['a.sourhouse', 'nonsense', 'die Datei ist beschädigt'], ['b.json', '{"a": 1}', 'es ist kein Haus darin'],
        ['c.json', '{"format": "sourhouse/9"}', 'neueren Version'], ['d.sh3d', 'nonsense', 'lässt sich nicht'], ['e.png', 'nonsense', 'lässt sich nicht'], ['f.sourhouse', '', 'beschädigt'],
        ['g.glb', 'nonsense', 'lässt sich nicht'], ['h.pdf', 'nonsense', 'lässt sich nicht'], ['i.obj', 'nonsense', 'nicht'],
    ] as const) {
        await drop(name, text);
        await expect(toasts(page), name).toContainText(`„${name}“`, {timeout: 15_000});
        await expect(toasts(page), name).toContainText(why);
    }
    // not read at all: that alone would take the tab with it
    await page.evaluate(() => {
        const file = new File(['x'], 'j.sourhouse');
        Object.defineProperty(file, 'size', {value: 3e9});
        file.arrayBuffer = () => Promise.reject(new Error('it was read'));
        const data = new DataTransfer(), e = new DragEvent('drop', {dataTransfer: data, bubbles: true, cancelable: true});
        Object.defineProperty(e, 'dataTransfer', {value: {types: ['Files'], files: [file], items: []}});
        window.dispatchEvent(e);
    });
    await expect(toasts(page)).toContainText('„j.sourhouse“ lässt sich nicht öffnen: sie ist zu groß');
    expect(await walls(page)).toBe('w1');
});

test('two windows that cannot store keep both states', async ({page, context}) => {
    await ready(page);
    await wall(page, 1);
    await saved(page);
    const other = await context.newPage();
    await faults(other);
    await ready(other);
    await fault(page, 'full');
    await wall(page, 2);
    await wall(other, 3);
    await expect(page.locator('#save-state')).toHaveClass(/error/);
    await expect(other.locator('#save-state')).toHaveClass(/error/);
    await fault(page, '');
    await other.close();
    await again(page);
    const docs = await page.evaluate(async () => {
        const open = indexedDB.open('sourhouse');
        const db = await new Promise<IDBDatabase>(go => (open.onsuccess = () => go(open.result)));
        const all = db.transaction('docs').objectStore('docs').getAll();
        await new Promise(go => (all.onsuccess = go));
        db.close();
        return all.result.map((r: {doc: {walls: object}}) => Object.keys(r.doc.walls).join()).toSorted();
    });
    expect(docs).toEqual(['w1,w2', 'w1,w3']);
});

test('what is drawn while another house is still loading is kept', async ({page}) => {
    await ready(page);
    await wall(page, 1);
    await saved(page);
    await page.evaluate(async () => {
        // the very module the program runs with: the server puts a time behind the name of a file that was changed
        const {session} = await import(performance.getEntriesByType('resource').find(e => /\/src\/io\/index\.ts/.test(e.name))!.name) as {session(): {projectId: string; duplicate(): Promise<boolean>; open(id: string): Promise<boolean>}};
        const s = session(), {store} = window.sourhouse.editor, first = s.projectId;
        await s.duplicate();
        const copy = s.projectId, opened = s.open(first);
        // what was open is written, the other one is on its way out of the database
        for (let i = 0; i < 30; i++) await Promise.resolve();
        store.update('wall', d => void (d.walls['late'] = {id: 'late', levelId: store.levelId, a: {x: 9, y: 0}, b: {x: 9, y: 4}, thickness: 0.2}));
        await opened;
        if (s.projectId !== first) throw new Error('not opened');
        await s.open(copy);
    });
    expect(await walls(page)).toBe('late,w1');
});

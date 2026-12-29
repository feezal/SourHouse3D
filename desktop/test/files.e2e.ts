import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, statSync, utimesSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {answers, asked, choose, electron, FLAGS, HERE, launch, line, title, type App} from './kit.ts';

const count = ({page}: App) => page.evaluate(() => { const d = window.sourhouse.editor.store.doc; return Object.keys(d.walls).length + Object.keys(d.items).length; });
const name = ({page}: App) => page.evaluate(() => window.sourhouse.editor.store.doc.name);
const call = ({page}: App, to: string) => page.evaluate(to => window.sourhouse.editor.store.update('t', d => void (d.name = to)), to);
const houses = ({page}: App) => page.evaluate(() => new Promise<string[]>(done => {
    const r = indexedDB.open('sourhouse');
    r.onsuccess = () => { const q = r.result.transaction('projects').objectStore('projects').getAll(); q.onsuccess = () => { r.result.close(); done((q.result as {name: string}[]).map(p => p.name).toSorted()); }; };
}));

test('the example house, saved, opened again, and a second start hands its file to the window that is there', async () => {
    const a = await launch();
    await choose(a, 'file.demo');
    await expect.poll(() => count(a)).toBeGreaterThan(20);
    const size = await count(a), file = join(a.folder, 'Beispiel.sourhouse');
    // the system gives back what was typed, without the ending
    await answers(a, [file.replace('.sourhouse', '')]);
    await choose(a, 'file.save');
    await expect.poll(() => existsSync(file)).toBe(true);
    expect(readFileSync(file).subarray(0, 2).toString()).toBe('PK');
    await expect.poll(() => title(a)).toContain('– Beispiel.sourhouse – SourHouse3D');
    await expect.poll(() => title(a)).not.toContain('•');

    // changed: the file is behind, and Ctrl+S writes into it without a question
    await call(a, 'Umgebaut');
    await expect.poll(() => title(a)).toBe('• Umgebaut – Beispiel.sourhouse – SourHouse3D');
    const before = readFileSync(file);
    await a.page.keyboard.press('Control+s');
    await expect.poll(() => title(a)).toBe('Umgebaut – Beispiel.sourhouse – SourHouse3D');
    expect(readFileSync(file).equals(before)).toBe(false);

    // to an empty house, and back over the file: it is the house that is here, not a second one
    await choose(a, 'file.new');
    await expect.poll(() => count(a)).toBe(0);
    await answers(a, [file]);
    await choose(a, 'file.open');
    await expect.poll(() => name(a)).toBe('Umgebaut');
    expect(await count(a)).toBe(size);
    expect(await houses(a)).toEqual(['Umgebaut']);

    await choose(a, 'file.new');
    await expect.poll(() => count(a)).toBe(0);
    const second = spawnSync(electron, [HERE, ...FLAGS, `--user-data-dir=${a.profile}`, 'Beispiel.sourhouse'], {cwd: a.folder, timeout: 30_000});
    expect(second.status).toBe(0);
    await expect.poll(() => name(a)).toBe('Umgebaut');
    expect(a.app.windows()).toHaveLength(1);

    // changed by somebody else: a house of its own, and the one from before stays
    const later = statSync(file).mtimeMs / 1000 + 60;
    utimesSync(file, later, later);
    await choose(a, 'file.new');
    spawnSync(electron, [HERE, ...FLAGS, `--user-data-dir=${a.profile}`, file], {timeout: 30_000});
    await expect.poll(() => houses(a)).toEqual(['Umgebaut', 'Umgebaut']);
    await a.close();
});

test('started with a file, and what closing asks', async () => {
    const a = await launch(), file = join(a.folder, 'Haus am See.sourhouse');
    await choose(a, 'file.demo');
    await expect.poll(() => count(a)).toBeGreaterThan(20);
    await answers(a, [file]);
    await choose(a, 'file.saveAs');
    await expect.poll(() => title(a)).toContain('Haus am See.sourhouse');
    await a.close();
    expect(existsSync(file)).toBe(true);

    const other = await launch({files: ['Haus am See.sourhouse', 'gibt es nicht.sourhouse'], profile: join(a.profile, '../anderes')});
    await expect.poll(() => title(other)).toContain('Haus am See.sourhouse');
    await call(other, 'Neu');
    await expect.poll(() => title(other)).toContain('•');
    // cancel: it stays open. Then "leave the file as it is": the change is in the application all the same
    await answers(other, [2]);
    await other.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.close());
    await expect.poll(async () => (await asked(other)).length).toBe(1);
    expect((await asked(other))[0]).toMatchObject({message: 'Änderungen an „Neu“ auch in die Datei „Haus am See.sourhouse“ speichern?'});
    await other.page.waitForTimeout(300);
    expect(await name(other)).toBe('Neu');
    const old = readFileSync(file);
    await answers(other, [1]);
    await other.close();
    expect(readFileSync(file).equals(old)).toBe(true);

    const again = await launch({profile: other.profile});
    await expect.poll(() => name(again)).toBe('Neu');
    await expect.poll(() => title(again)).toBe('• Neu – Haus am See.sourhouse – SourHouse3D');
    await answers(again, [0]);
    await again.close();
    expect(readFileSync(file).equals(old)).toBe(false);
});

test('what cannot be written or read is said, and nothing is lost', async () => {
    const a = await launch();
    await choose(a, 'file.demo');
    await expect.poll(() => count(a)).toBeGreaterThan(20);
    await answers(a, [join(a.folder, 'nicht/da.sourhouse')]);
    await choose(a, 'file.save');
    await expect(a.page.locator('sh-toasts')).toContainText('nicht geklappt');
    const broken = join(a.folder, 'kaputt.sourhouse');
    writeFileSync(broken, 'PK nothing');
    await answers(a, [broken]);
    await choose(a, 'file.open');
    await expect(a.page.locator('sh-toasts')).toContainText('beschädigt');
    expect(await count(a)).toBeGreaterThan(20);
    // a number nobody was given
    expect(await a.page.evaluate(() => window.sourhouseDesktop.read('../../etc/passwd').then(() => 'read', () => 'refused'))).toBe('refused');
    expect(await line(a, 'file.save')).toMatchObject({label: 'Als Datei speichern', enabled: true});
    await a.close();
});

test('a file dropped onto the window belongs to the house afterwards, and stands among the recent ones', async () => {
    const a = await launch(), file = join(a.folder, 'Gezogen.sourhouse');
    await choose(a, 'file.demo');
    await expect.poll(() => count(a)).toBeGreaterThan(20);
    await answers(a, [file]);
    await choose(a, 'file.save');
    await expect.poll(() => existsSync(file)).toBe(true);
    const other = await launch({profile: join(a.profile, '../zweites')}), door = await other.page.context().newCDPSession(other.page);
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await door.send('Input.dispatchDragEvent', {type, x: 600, y: 400, data: {items: [], files: [file], dragOperationsMask: 1}});
    await expect.poll(() => title(other)).toBe('Beispielhaus – Gezogen.sourhouse – SourHouse3D');
    // it is written into without a question
    await call(other, 'Anders');
    await expect.poll(() => title(other)).toContain('•');
    const before = readFileSync(file);
    await choose(other, 'file.save');
    await expect.poll(() => title(other)).toBe('Anders – Gezogen.sourhouse – SourHouse3D');
    expect(readFileSync(file).equals(before)).toBe(false);
    await choose(other, 'file.new');
    await expect.poll(() => count(other)).toBe(0);
    await other.app.evaluate(({Menu}) => {
        for (const m of Menu.getApplicationMenu()!.items) for (const x of m.submenu?.items ?? []) for (const y of x.submenu?.items ?? []) if (y.label === 'Gezogen.sourhouse') y.click();
    });
    await expect.poll(() => name(other)).toBe('Anders');
    await other.close();
    await a.close();
});

// Packages of models from the disk, and with a server of one's own on every device: the real server of server/, on this machine.
import {spawnSync} from 'node:child_process';
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {site} from '../../e2e/server-site.ts';
import {answers, choose, electron, FLAGS, HERE, launch, type App} from './kit.ts';

const guide = readFileSync(join(HERE, '../docs/models/for-ai.md'), 'utf8'), SHELF = /^```json shelf\n([\s\S]*?)^```/m.exec(guide)![1]!;
const dialog = ({page}: App) => page.locator('sh-models');
const preview = async (a: App): Promise<void> => {
    await expect(dialog(a).locator('.piece')).toContainText('Offenes Regal');
    await expect(dialog(a).locator('.piece sh-thumb img')).toBeVisible({timeout: 15_000});
};
const install = async (a: App): Promise<void> => {
    await dialog(a).getByRole('button', {name: 'Installieren', exact: true}).click();
    await expect(dialog(a)).toHaveCount(0);
};
const house = ({page}: App) => page.evaluate(() => window.sourhouse.editor.store.doc.name);
const recent = (a: App) => a.app.evaluate(({Menu}) => {
    interface Line { label: string; submenu?: {items: Line[]} }
    const all = (list: Line[]): string[] => list.flatMap(x => [x.label, ...all(x.submenu?.items ?? [])]);
    return all(Menu.getApplicationMenu()!.items as unknown as Line[]).join('\n');
});

test('a double click on a package shows it before it is taken; it is no house and no recent file', async () => {
    const first = await launch(), file = join(first.folder, 'Regale.sourmodel');
    writeFileSync(file, SHELF);
    await first.close();

    // the program is started with it, and with a house beside it
    const a = await launch({files: ['Regale.sourmodel'], profile: first.profile}), before = await house(a);
    await preview(a);
    if (process.env['SH_SHOTS']) await a.page.screenshot({path: `${process.env['SH_SHOTS']}/desktop-package.png`});
    await install(a);
    expect(await house(a)).toBe(before);
    expect(await recent(a)).not.toContain('Regale');

    // and it runs already
    const second = spawnSync(electron, [HERE, ...FLAGS, `--user-data-dir=${a.profile}`, 'Regale.sourmodel'], {cwd: a.folder, timeout: 30_000});
    expect(second.status).toBe(0);
    await preview(a);
    await a.page.keyboard.press('Escape');
    await expect(dialog(a)).toHaveCount(0);
    // chosen in the program
    await answers(a, [file]);
    await choose(a, 'file.open');
    await preview(a);
    expect(await recent(a)).not.toContain('Regale');
    expect(readFileSync(file, 'utf8')).toBe(SHELF);
    expect(a.said.filter(x => x.startsWith('error'))).toEqual([]);
    await a.close();
});

test('what is installed here reaches the own server, and from there another computer; removed there it goes here', async () => {
    const s = await site('http://127.0.0.1:9', false, undefined, {SH_OPEN: 'yes'}), a = await launch(), b = await launch(), file = join(a.folder, 'Regale.sourmodel');
    writeFileSync(file, SHELF);
    await answers(a, [file]);
    await choose(a, 'file.open');
    await preview(a);
    await install(a);
    const known = () => a.page.evaluate(() => fetch('/api/models', {headers: {'x-sourhouse': '1'}}).then(r => r.json()).then((x: {models: {gone?: boolean}[]}) => x.models.map(m => m.gone ?? false))).catch(() => null);
    for (const x of [a, b]) {
        await choose(x, 'file.server');
        await x.page.locator('sh-server #address').fill(s.url);
        await x.page.locator('sh-server #connect').click();
        await expect.poll(() => x.page.evaluate(() => fetch('/api/status', {headers: {'x-sourhouse': '1'}}).then(r => r.json())).catch(() => null)).toMatchObject({projects: true});
        if (x === a) await expect.poll(known).toEqual([false]);
    }
    expect(existsSync(join(s.b.data, 'models')) && readdirSync(join(s.b.data, 'models')).length).toBeTruthy();
    // connecting starts the page anew, and what was opened before that is gone
    await expect(async () => {
        if (!await dialog(b).count()) await b.page.evaluate(() => window.sourhouse.editor.run('file.models'));
        await expect(dialog(b).locator('.pack')).toContainText('Offenes Regal', {timeout: 2000});
    }).toPass({timeout: 20_000});
    await dialog(b).locator('[data-do=remove]').click();
    await dialog(b).locator('[data-do=sure]').click();
    await expect.poll(known).toEqual([true]);
    await a.page.reload();
    await expect(a.page.locator('sh-top-bar')).toBeVisible();
    await a.page.evaluate(() => window.sourhouse.editor.run('file.models'));
    await expect(dialog(a)).toContainText('Noch nichts installiert.');
    expect([...a.said, ...b.said].filter(x => x.startsWith('error'))).toEqual([]);
    await a.close();
    await b.close();
    await s.stop();
});

// The finished application, as somebody starts it: SH_APP=<the program> npm run desktop:test -- packed
// Its binary takes no orders from Node any more (the fuses in electron-builder.yml), so it is looked at from outside, through Chromium's own door.
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium, expect, test, type Page} from '@playwright/test';
import {packProject} from '../../src/io/project-file.ts';
import {demoHome} from '../../src/model/demo.ts';
import {site} from '../../e2e/server-site.ts';
import {FLAGS, folderFor, GRAPHICS, HERE, started} from './kit.ts';

const program = process.env['SH_APP'] ?? '';
test.skip(!program, 'SH_APP names no program');

test('starts with a file, keeps the house, and takes a file from a second start', async () => {
    const folder = folderFor('packed'), profile = join(folder, 'profile'), one = join(folder, 'Haus Eins.sourhouse'), two = join(folder, 'Zwei.sourhouse');
    mkdirSync(profile);
    writeFileSync(one, packProject({...demoHome(), name: 'Eins'}, new Map()));
    writeFileSync(two, packProject({...demoHome(), name: 'Zwei'}, new Map()));
    const args = [...FLAGS, ...GRAPHICS, `--user-data-dir=${profile}`, '--lang=de'], door = join(profile, 'DevToolsActivePort');
    const name = (p: Page) => p.evaluate(() => window.sourhouse?.editor.store.doc.name);
    const start = async (file?: string): Promise<{p: ChildProcess; page: Page}> => {
        rmSync(door, {force: true});
        const p = spawn(program, [...args, '--remote-debugging-port=0', ...(file ? [file] : [])], {stdio: 'inherit'});
        started.push(p);
        await expect.poll(() => existsSync(door) && readFileSync(door, 'utf8').includes('\n'), {timeout: 40_000}).toBe(true);
        const browser = await chromium.connectOverCDP(`http://127.0.0.1:${readFileSync(door, 'utf8').split('\n')[0]}`);
        await expect.poll(() => browser.contexts()[0]?.pages().length).toBe(1);
        return {p, page: browser.contexts()[0]!.pages()[0]!};
    };
    const end = async (p: ChildProcess, page: Page) => {
        const over = new Promise(go => p.on('exit', go));
        // as "Quit" does. window.close() in the page would end it without a question, but the page never says that
        const door = await page.context().browser()!.newBrowserCDPSession();
        await door.send('Browser.close').catch(() => undefined);
        await over;
    };
    const a = await start(pathToFileURL(one).href);
    await expect.poll(() => name(a.page)).toBe('Eins');
    expect(await a.page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null)).toBe(true);
    const second = spawnSync(program, [...args, two], {timeout: 40_000});
    expect(second.status).toBe(0);
    await expect.poll(() => name(a.page)).toBe('Zwei');
    if (process.env['SH_SHOTS']) await a.page.screenshot({path: `${process.env['SH_SHOTS']}/desktop-packed.png`});
    await end(a.p, a.page);
    const b = await start();
    await expect.poll(() => name(b.page)).toBe('Zwei');
    // a package of models is shown, taken, and reaches a server of one's own
    const models = join(folder, 'Regale.sourmodel'), s = await site('http://127.0.0.1:9', false, undefined, {SH_OPEN: 'yes'}), dialog = b.page.locator('sh-models');
    writeFileSync(models, /^```json shelf\n([\s\S]*?)^```/m.exec(readFileSync(join(HERE, '../docs/models/for-ai.md'), 'utf8'))![1]!);
    expect(spawnSync(program, [...args, models], {timeout: 40_000}).status).toBe(0);
    await expect(dialog.locator('.piece')).toContainText('Offenes Regal');
    await dialog.locator('#install').click();
    await expect(dialog).toHaveCount(0);
    expect(await name(b.page)).toBe('Zwei');
    await b.page.evaluate(() => window.sourhouse.editor.run('file.server'));
    await b.page.locator('sh-server #address').fill(s.url);
    await b.page.locator('sh-server #connect').click();
    await expect.poll(() => b.page.evaluate(() => fetch('/api/models', {headers: {'x-sourhouse': '1'}}).then(r => r.json()).then((x: {models: unknown[]}) => x.models.length)).catch(() => 0)).toBe(1);
    await expect.poll(() => name(b.page)).toBe('Zwei');
    // no way in from the side: asked to be a Node it is the same program, and hands over to the one that runs
    const node = spawnSync(program, [...args, '-e', 'console.log("a Node")'], {env: {...process.env, ELECTRON_RUN_AS_NODE: '1'}, timeout: 40_000});
    expect(node.status).toBe(0);
    expect(node.stdout.toString()).not.toContain('a Node');
    await end(b.p, b.page);
    await s.stop();
});

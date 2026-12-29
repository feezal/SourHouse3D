// The finished application, as somebody starts it: SH_APP=<the program> npm run desktop:test -- packed
// Its binary takes no orders from Node any more (the fuses in electron-builder.yml), so it is looked at from outside, through Chromium's own door.
import {spawn, spawnSync, type ChildProcess} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium, expect, test, type Page} from '@playwright/test';
import {packProject} from '../../src/io/project-file.ts';
import {demoHome} from '../../src/model/demo.ts';
import {FLAGS, folderFor, GRAPHICS} from './kit.ts';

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
    // no way in from the side: asked to be a Node it is the same program, and hands over to the one that runs
    const node = spawnSync(program, [...args, '-e', 'console.log("a Node")'], {env: {...process.env, ELECTRON_RUN_AS_NODE: '1'}, timeout: 40_000});
    expect(node.status).toBe(0);
    expect(node.stdout.toString()).not.toContain('a Node');
    await end(b.p, b.page);
});

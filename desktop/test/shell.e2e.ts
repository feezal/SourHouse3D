import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {_electron, expect, test} from '@playwright/test';
import {ORDER} from '../../src/desktop/menu.ts';
import {answers, asked, choose, electron, FLAGS, folderFor, GRAPHICS, HERE, launch, line, type App} from './kit.ts';

const shot = async ({page}: App, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/desktop-${name}.png`}); };

test('the page has nothing of the system, and gets nothing from outside', async () => {
    const a = await launch();
    expect(a.page.url()).toBe('sourhouse://app/');
    expect(await a.page.evaluate(() => ['require', 'process', 'module', 'Buffer', 'electron', 'ipcRenderer'].filter(k => k in globalThis))).toEqual([]);
    const r = await a.page.evaluate(async () => {
        const no = (p: Promise<unknown>) => p.then(() => 'yes', () => 'no');
        const run = () => { try { return new Function('return "yes"')() as string; } catch { return 'no'; } };
        return {
            net: await no(fetch('https://example.org/')), file: await no(fetch('file:///etc/passwd')), up: (await fetch('/..%2f..%2fpackage.json')).status, away: (await fetch('/api/projects')).status,
            code: run(), popup: window.open('https://example.org/') === null, camera: await no(navigator.mediaDevices.getUserMedia({video: true})), secure: isSecureContext,
        };
    });
    expect(r).toEqual({net: 'no', file: 'no', up: 404, away: 404, code: 'no', popup: true, camera: 'no', secure: true});
    await a.page.evaluate(() => { location.href = 'https://example.org/'; });
    await a.page.waitForTimeout(300);
    expect(a.page.url()).toBe('sourhouse://app/');
    expect(await a.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().length)).toBe(1);
    await a.close();
});

test('the house in 3D, light and dark, in German and in English, and nothing complains', async () => {
    const a = await launch();
    await choose(a, 'file.demo');
    await expect.poll(() => a.page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items).length)).toBeGreaterThan(5);
    await a.page.waitForTimeout(4000);
    await shot(a, 'light');
    expect(await line(a, 'edit.undo')).toMatchObject({label: 'Rückgängig'});
    await choose(a, 'view.theme.dark');
    await choose(a, 'view.language.en');
    await expect.poll(() => line(a, 'edit.undo')).toMatchObject({label: 'Undo'});
    await expect.poll(() => a.app.evaluate(({nativeTheme}) => nativeTheme.shouldUseDarkColors)).toBe(true);
    await a.page.waitForTimeout(1500);
    await shot(a, 'dark');
    expect(a.said.filter(x => /^(error|warning):|Refused|Content.Security/.test(x) && !/GPU stall|swiftshader/i.test(x))).toEqual([]);
    await a.close();
    // language and look are known before the page is
    expect(JSON.parse(readFileSync(join(a.profile, 'settings.json'), 'utf8'))).toMatchObject({lang: 'en', theme: 'dark'});
});

test('the menu has every action there is, and names none that is gone', async () => {
    const a = await launch(), all = await a.page.evaluate(() => [...window.sourhouse.editor.actions.keys()]);
    const there = await a.app.evaluate(({Menu}, all) => all.filter(id => Menu.getApplicationMenu()!.getMenuItemById(id)), all);
    // the system has that one itself
    expect(all.filter(id => !there.includes(id))).toEqual(['help.about']);
    expect(Object.values(ORDER).flat().filter(e => typeof e === 'string' && e !== 'recent' && !all.includes(e))).toEqual([]);
    await a.close();
});

test('the window comes back as it was, and an old state that fits no screen does not hide it', async () => {
    const a = await launch();
    await a.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.setSize(900, 640));
    await a.page.waitForTimeout(400);
    await a.close();
    const b = await launch({profile: a.profile});
    expect(await b.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.getSize())).toEqual([900, 640]);
    await b.close();
    const file = join(a.profile, 'settings.json');
    writeFileSync(file, JSON.stringify({...JSON.parse(readFileSync(file, 'utf8')), window: {x: 90_000, y: 90_000, width: 900, height: 640}}));
    const c = await launch({profile: a.profile});
    expect(await c.app.evaluate(({BrowserWindow, screen}) => {
        const w = BrowserWindow.getAllWindows()[0]!.getBounds();
        return screen.getAllDisplays().some((d: {bounds: {x: number; y: number; width: number; height: number}}) => w.x < d.bounds.x + d.bounds.width && w.y < d.bounds.y + d.bounds.height);
    })).toBe(true);
    await c.close();
});

test('without WebGL it says what can be done, once', async () => {
    const off = ['--disable-gpu', '--disable-software-rasterizer', '--disable-3d-apis'];
    const a = await launch({graphics: off});
    await answers(a, [1]);
    // the question may have come before there was somebody to answer it: asked again, it is the same
    await a.page.evaluate(() => window.sourhouseDesktop.noGraphics());
    expect((await asked(a))[0]).toMatchObject({buttons: [expect.stringContaining('Selbst berechnen'), expect.any(String)]});
    await a.close();
    expect(JSON.parse(readFileSync(join(a.profile, 'settings.json'), 'utf8'))).toMatchObject({toldGraphics: true});
});

test('about, and the licences in a window without scripts', async () => {
    const a = await launch();
    await answers(a, [1]);
    const opened = a.app.waitForEvent('window');
    await a.page.evaluate(() => window.sourhouseDesktop.about());
    const w = await opened;
    await expect.poll(() => w.url()).toBe('sourhouse://app/licences.txt');
    expect((await asked(a))[0]).toMatchObject({message: 'SourHouse3D', detail: expect.stringContaining('Affero'), ...(process.platform === 'darwin' ? {} : {icon: expect.stringContaining('icon.png')})});
    // the house is closed, and the licences do not keep the program running
    await a.close();
});

test('closed before the page is up it goes at once, and does not wait for an answer', async () => {
    const profile = join(folderFor('early'), 'profile');
    const app = await _electron.launch({executablePath: electron, args: [HERE, ...FLAGS, ...GRAPHICS, `--user-data-dir=${profile}`], timeout: 30_000});
    await app.firstWindow();
    const over = app.waitForEvent('close'), begun = Date.now();
    await app.evaluate(({BrowserWindow}) => {
        const w = BrowserWindow.getAllWindows()[0]!;
        // as if the page took its time
        w.webContents.on('did-finish-load', () => { if (w.webContents.getURL().endsWith('.txt')) w.close(); });
        w.webContents.loadURL('sourhouse://app/licences.txt').catch(() => undefined);
    });
    await over;
    expect(Date.now() - begun).toBeLessThan(5000);
});

test('without a graphics card it computes the picture itself after a restart', async () => {
    const a = await launch({graphics: []});
    test.skip(await a.page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null), 'this machine has WebGL');
    await a.page.waitForTimeout(1500);
    // no empty half beside the plan, and no switch that does nothing
    expect(await a.page.evaluate(() => window.sourhouse.editor.settings.layout)).toBe('2d');
    await choose(a, 'view.layout.3d');
    await expect(a.page.locator('sh-toasts')).toContainText('Grafikkarte');
    expect(await a.page.evaluate(() => window.sourhouse.editor.settings.layout)).toBe('2d');
    await shot(a, 'no-webgl');
    // the new one would be out of our hands: only what it would be started with
    await a.app.evaluate(({app}) => { app.relaunch = (o?: {args?: string[]}) => void ((globalThis as unknown as {again: unknown}).again = o); });
    await answers(a, [0]);
    const over = a.app.waitForEvent('close');
    await a.page.evaluate(() => void window.sourhouseDesktop.noGraphics());
    await over;
    expect(JSON.parse(readFileSync(join(a.profile, 'settings.json'), 'utf8'))).toMatchObject({software: true});
    const b = await launch({profile: a.profile, graphics: []});
    expect(await b.page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null)).toBe(true);
    expect(await b.page.evaluate(() => window.sourhouse.editor.settings.layout)).toBe('split');
    await b.close();
});

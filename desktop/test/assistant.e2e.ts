import {existsSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {site, words} from '../../e2e/server-site.ts';
import {fakeModel} from '../../test/server-kit.ts';
import {answers, asked, choose, launch, type App} from './kit.ts';

const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz';
const panelOf = async ({page}: App) => {
    const panel = page.locator('sh-assistant-panel');
    if (!await panel.isVisible()) await page.locator('#assistant').first().click();
    return panel;
};
/** everything the page could find of it in its own stores */
const kept = ({page}: App) => page.evaluate(() => JSON.stringify({...localStorage}) + JSON.stringify({...sessionStorage}) + document.cookie);
const say = async (a: App, text: string) => {
    const panel = await panelOf(a);
    if (await panel.locator('#start').isVisible()) await panel.locator('#start').click();
    await panel.locator('textarea').fill(text);
    await panel.locator('#send').click();
    return panel;
};
const put = async (a: App) => {
    const panel = await panelOf(a);
    await panel.locator('#key').fill(KEY);
    await panel.locator('#key').press('Enter');
    return panel;
};

test('the key goes to the system, not to the page, and the question straight to the model', async () => {
    const m = await fakeModel((_, res) => { res.writeHead(200, {'content-type': 'text/event-stream'}); res.end(words('Hallo aus der App')); });
    const a = await launch({env: {SH_UPSTREAM: m.url}}), file = join(a.profile, 'assistant-key.json');
    // here the system has a place for it
    await a.app.evaluate(({safeStorage}) => void Object.assign(safeStorage, {
        getSelectedStorageBackend: () => 'gnome_libsecret', isAsyncEncryptionAvailable: () => Promise.resolve(true),
        encryptStringAsync: (x: string) => Promise.resolve(Buffer.from([...x].toReversed().join(''))), decryptStringAsync: (b: Buffer) => Promise.resolve({result: [...b.toString()].toReversed().join(''), shouldReEncrypt: false}),
    }));
    const panel = await put(a);
    await expect(panel.locator('#key-there')).toContainText('„wxyz“');
    expect(readFileSync(file, 'utf8')).not.toContain(KEY);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
    await expect((await say(a, 'Hallo')).locator('.it .text')).toHaveText('Hallo aus der App');
    expect(m.asked[0]!.headers['x-api-key']).toBe(KEY);
    // it is a program that asks, not a page of somebody's
    expect(m.asked[0]!.headers['origin']).toBeUndefined();
    expect(m.asked[0]!.headers['cookie']).toBeUndefined();
    // here nobody else counts what the key costs: the application does, and stops at the limit
    await a.page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem('sh.assistant.spent')!) as {month: string; usd: number};
        if (!(s.usd > 0)) throw new Error('nothing was counted');
        localStorage.setItem('sh.assistant.spent', JSON.stringify({...s, usd: 3}));
        localStorage.setItem('sh.assistant', JSON.stringify({...JSON.parse(localStorage.getItem('sh.assistant') ?? '{}') as object, month: 2}));
    });
    await expect((await say(a, 'Noch etwas')).locator('[role=alert]')).toBeVisible();
    expect(m.asked).toHaveLength(1);
    expect(await kept(a)).not.toContain('sk-ant');
    expect(await a.page.evaluate(() => fetch('/api/status').then(r => r.text()))).not.toContain('sk-ant');
    await a.close();
    m.stop();
});

test('without a keyring it says so, and the person decides', async () => {
    const m = await fakeModel((_, res) => { res.writeHead(200, {'content-type': 'text/event-stream'}); res.end(words('Da')); });
    const a = await launch({env: {SH_UPSTREAM: m.url}}), file = join(a.profile, 'assistant-key.json');
    await a.app.evaluate(({safeStorage}) => void Object.assign(safeStorage, {getSelectedStorageBackend: () => 'basic_text', isAsyncEncryptionAvailable: () => Promise.resolve(false)}));
    await answers(a, [2, 0]);
    let panel = await put(a);
    await expect.poll(async () => (await asked(a)).length).toBe(1);
    await expect(panel.locator('[role=alert]')).toContainText('nicht gespeichert');
    expect(existsSync(file)).toBe(false);
    // only until the end
    panel = await put(a);
    await expect(panel.locator('#key-there')).toBeVisible();
    expect(existsSync(file)).toBe(false);
    await expect((await say(a, 'Hallo')).locator('.it .text')).toHaveText('Da');
    await a.close();
    const b = await launch({profile: a.profile, env: {SH_UPSTREAM: m.url}});
    expect(await b.page.evaluate(() => fetch('/api/status').then(r => r.json()))).toMatchObject({key: false});
    await b.close();
    m.stop();
});

test('with a server of one\'s own: signed in in a window of its own, the houses go there and the assistant answers from there', async () => {
    const s = await site('http://127.0.0.1:9', true);
    s.p.user = null;
    const a = await launch();
    await a.page.evaluate(() => window.sourhouse.editor.store.update('t', d => { d.name = 'Aus der App'; d.walls['w1'] = {id: 'w1', levelId: d.levels[0]!.id, a: {x: 0, y: 0}, b: {x: 4, y: 0}, thickness: 0.2, material: ''} as never; }));
    await choose(a, 'file.server');
    const dialog = a.page.locator('sh-server');
    await dialog.locator('#address').fill('http://example.org');
    await dialog.locator('#connect').click();
    await expect(dialog.locator('[role=alert]')).toContainText('Ohne https');
    if (process.env['SH_SHOTS']) await a.page.screenshot({path: `${process.env['SH_SHOTS']}/desktop-server.png`});
    const opened = a.app.waitForEvent('window');
    await dialog.locator('#address').fill(s.url);
    await dialog.locator('#connect').click();
    const login = await opened;
    // the provider's page has nothing of ours
    await expect(login.locator('#Ben')).toBeVisible();
    expect(await login.evaluate(() => 'sourhouseDesktop' in globalThis)).toBe(false);
    await login.locator('#Ben').click();
    await expect.poll(() => a.app.windows().length).toBe(1);
    await expect(a.page.locator('sh-top-bar')).toBeVisible();
    // the first time one is asked which house to go on with, where there is more than one; here the one of the application goes over
    const there = () => a.page.evaluate(() => fetch('/api/projects', {headers: {'x-sourhouse': '1'}}).then(r => r.text()));
    await expect.poll(there).toContain('Aus der App');
    const panel = await put(a);
    await expect(panel.locator('#key-by')).toContainText('Ben');
    // the limit is the server's, for everybody who uses its key
    await panel.locator('#limit-month').fill('4,5');
    await panel.locator('#limit-month').blur();
    await expect.poll(() => a.page.evaluate(() => fetch('/api/status', {headers: {'x-sourhouse': '1'}}).then(r => r.json()))).toMatchObject({spent: {limit: 4.5}});
    await expect((await say(a, 'Hallo')).locator('.it .text')).toHaveText('Hallo vom Server');
    expect(s.asked[0]!.headers['x-api-key']).toBe(KEY);
    expect(existsSync(join(a.profile, 'assistant-key.json'))).toBe(false);
    expect(await kept(a)).not.toContain('sourhouse=');
    await a.close();

    // it stays signed in, and goes on without the server
    const b = await launch({profile: a.profile});
    await expect.poll(() => b.page.evaluate(() => fetch('/api/status', {headers: {'x-sourhouse': '1'}}).then(r => r.json()))).toMatchObject({user: {name: 'Ben'}});
    await s.stop();
    expect(await b.page.evaluate(() => window.sourhouse.editor.store.doc.name)).toBe('Aus der App');
    await choose(b, 'file.server');
    await b.page.locator('sh-server #leave').click();
    // the page loads anew when one leaves, and whoever asks in that moment gets no answer
    await expect.poll(() => b.page.evaluate(() => fetch('/api/status').then(r => r.json())).catch(() => null)).toMatchObject({login: false, key: false});
    await b.close();
});

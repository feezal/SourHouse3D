// A person's own AI program in the real application: the settings as somebody uses them, and the official client on the other side, by address and through the
// go-between. The checks at the door one by one: test/mcp-door.test.ts.
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {Client, StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {expect, test} from '@playwright/test';
import {choose, folderFor, HERE, launch, type App} from './kit.ts';

const PORT = Number(process.env['SH_MCP_PORT'] ?? 5523);
/** not the port of an application the person may have open */
const profile = (): string => {
    const at = join(folderFor('mcp'), 'profile');
    mkdirSync(at);
    writeFileSync(join(at, 'mcp.json'), JSON.stringify({on: false, port: PORT}));
    return at;
};
const shot = async ({page}: App, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/mcp-${name}.png`}); };
const example = async (a: App) => {
    await choose(a, 'file.demo');
    await expect.poll(() => a.page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items).length)).toBeGreaterThan(5);
};
const text = (r: unknown): string => (r as {content: {type: string; text?: string}[]}).content.map(c => c.text ?? `[${c.type}]`).join('\n');
const settings = async (a: App) => {
    await choose(a, 'file.programs');
    const d = a.page.locator('sh-mcp');
    await expect(d.locator('#on')).toBeVisible();
    return d;
};
const add = async (a: App, kind: string, name = '') => {
    const d = a.page.locator('sh-mcp');
    await d.locator('#add').click();
    await d.locator(`[data-kind=${kind}]`).click();
    if (name) await d.locator('#name').fill(name);
    await shot(a, `add-${kind}`);
    await d.locator('#create').click();
    const said = await d.locator('#text').innerText();
    await shot(a, `key-${kind}`);
    return said;
};
const byAddress = async (said: string): Promise<Client> => {
    const [address, header] = said.split('\n') as [string, string], client = new Client({name: 'test', version: '1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(address), {requestInit: {headers: {Authorization: header.replace('Authorization: ', '')}}}));
    return client;
};
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => await c.callTool({name, arguments: args});

test('switched on, a program added, and it reads, changes and looks; the person takes it back, forbids it, removes it', async () => {
    test.setTimeout(240_000);
    const a = await launch({profile: profile()});
    await example(a);
    await expect(fetch(`http://127.0.0.1:${PORT}/mcp`)).rejects.toThrow();
    const d = await settings(a);
    await shot(a, 'off');
    await d.locator('#on').click();
    await expect(d.locator('#address')).toContainText(`http://127.0.0.1:${PORT}/mcp`);
    await shot(a, 'on');
    const said = await add(a, 'http', 'Testprogramm');
    await d.locator('#copy').click();
    await expect(d.locator('#copy')).toHaveText('Kopiert');
    expect(await a.app.evaluate(({clipboard}) => clipboard.readText())).toBe(said);
    await d.locator('#done').click();
    await expect(d.locator('li')).toContainText('Testprogramm');
    await expect(d.locator('li')).toContainText('Noch nicht benutzt');

    expect((await fetch(`http://127.0.0.1:${PORT}/mcp`, {method: 'POST', body: '{}'})).status).toBe(401);
    const c = await byAddress(said), names = (await c.listTools()).tools.map(x => x.name);
    expect(names).toEqual(expect.arrayContaining(['read_house', 'change_house', 'look']));
    await expect(d.locator('li')).toContainText('Gerade benutzt');
    await shot(a, 'list');
    const house = /\bH\d+\b/.exec(text(await call(c, 'read_house')))![0];
    const count = () => a.page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items).length), before = await count();
    const item = /\bi\d+\b/.exec(text(await call(c, 'read_house')))![0];
    await call(c, 'change_house', {house, summary: 'Ein Möbel weg', operations: [{op: 'remove', targets: [item]}]});
    await expect.poll(count).toBeLessThan(before);
    await a.page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
    await shot(a, 'changed');
    await a.page.evaluate(() => window.sourhouse.editor.run('edit.undo'));
    await expect.poll(count).toBe(before);

    // nobody sees the window: the picture comes all the same, and afterwards the page is slowed down again
    const slow = () => a.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.webContents.getBackgroundThrottling());
    await a.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.hide());
    const looking = call(c, 'look', {view: 'house'});
    await expect.poll(slow).toBe(false);
    const picture = (await looking as {content: {type: string; data?: string}[]}).content.find(x => x.type === 'image')!;
    expect(picture.data!.length).toBeGreaterThan(20_000);
    if (process.env['SH_SHOTS']) writeFileSync(`${process.env['SH_SHOTS']}/mcp-look.jpg`, Buffer.from(picture.data!, 'base64'));
    await expect.poll(slow).toBe(true);
    await a.app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0]!.show());

    const e = await settings(a), may = e.getByRole('switch', {name: 'Darf ändern'});
    await may.click();
    await expect(may).toHaveAttribute('aria-checked', 'false');
    expect((await c.listTools()).tools.map(x => x.name)).not.toContain('change_house');
    await call(c, 'change_house', {house, summary: 'x', operations: [{op: 'remove', targets: [item]}]}).catch(() => null);
    expect(await count()).toBe(before);
    await e.getByRole('button', {name: '„Testprogramm“ entfernen'}).click();
    await expect(e.locator('li')).toHaveCount(1);
    await e.getByRole('button', {name: 'Zugriff beenden'}).click();
    await expect(e.locator('li')).toHaveCount(0);
    await expect(call(c, 'read_house')).rejects.toThrow();
    expect(a.said.filter(x => /Refused|Content.Security|sh3d_/.test(x))).toEqual([]);
    await a.page.keyboard.press('Escape');
    await a.close();
    await expect(fetch(`http://127.0.0.1:${PORT}/mcp`)).rejects.toThrow();
});

test('through the go-between, over a restart; and the package for Claude Desktop', async () => {
    test.setTimeout(240_000);
    const a = await launch({profile: profile()});
    await example(a);
    const d = await settings(a);
    await d.locator('#on').click();
    const {command, args, env} = (JSON.parse(await add(a, 'command')) as {mcpServers: {sourhouse3d: {command: string; args: string[]; env: Record<string, string>}}}).mcpServers.sourhouse3d;
    expect([command, args[0]]).toEqual(['node', join(a.profile, 'sourhouse3d-mcp.mjs')]);
    expect(readFileSync(args[0]!, 'utf8')).toBe(readFileSync(join(HERE, 'mcp/sourhouse3d-mcp.mjs'), 'utf8'));
    await d.locator('#done').click();

    const downloads = folderFor('downloads');
    await a.app.evaluate(({app, shell}, to) => {
        app.setPath('downloads', to);
        shell.showItemInFolder = () => {};
    }, downloads);
    const key = await add(a, 'claude-desktop');
    expect(key).toMatch(/^sh3d_[\w-]{43}$/);
    await d.locator('#package').click();
    await expect(d.locator('[role=status]')).toContainText('.mcpb');
    const name = /SourHouse3D-\S+\.mcpb/.exec(await d.locator('[role=status]').innerText())![0];
    expect(existsSync(join(downloads, name))).toBe(true);
    await shot(a, 'package');
    for (const kind of ['claude-code', 'chatgpt', 'lmstudio', 'vscode']) {
        await d.locator('#done').click();
        expect(await add(a, kind)).toContain(`127.0.0.1:${PORT}/mcp`);
    }
    await a.page.evaluate(() => window.sourhouse.editor.run('view.theme.dark'));
    await d.locator('#done').click();
    await shot(a, 'dark');
    await a.page.keyboard.press('Escape');

    const client = new Client({name: 'test', version: '1'});
    // it looks for the address where the application keeps its settings, and this one is a trial
    await client.connect(new StdioClientTransport({command: process.execPath, args, env: {...env, SOURHOUSE_FOLDER: a.profile}}));
    expect((await client.listTools()).tools.length).toBeGreaterThan(4);
    expect(text(await call(client, 'read_house'))).toMatch(/\bH\d+\b/);
    await a.close();
    expect(text(await call(client, 'read_house'))).toContain('not open');
    const b = await launch({profile: a.profile});
    expect(text(await call(client, 'read_house'))).toMatch(/\bH\d+\b/);
    await client.close();
    await b.close();
});

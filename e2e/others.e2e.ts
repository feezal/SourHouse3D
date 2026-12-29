// The assistant looks things up in another house while it works on the open one, with the real server and the browser's database. The model is
// played by this file: it asks for what a test wants to know, and what it was told is looked at.
import {expect, test, type Browser, type BrowserContext, type Page} from '@playwright/test';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {demoHome} from '../src/model/demo.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {site, words, type Site} from './server-site.ts';

const PHONE = {viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'};
const OURS = {'x-sourhouse': '1'};
const demo = (name: string): HomeDoc => {
    const d = structuredClone(demoHome());
    d.name = name;
    d.levels[0]!.name = 'Erdgeschoss';
    d.levels[1]!.name = 'Dachgeschoss';
    return d;
};
/** the calls of one turn, as the vendor streams them */
const calls = (...list: [string, unknown][]): string => ([
    ['message_start', {message: {id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 10, output_tokens: 1}}}],
    ...list.flatMap(([name, input], index) => [
        ['content_block_start', {index, content_block: {type: 'tool_use', id: `t${Math.random()}`, name, input: {}}}], ['content_block_delta', {index, delta: {type: 'input_json_delta', partial_json: JSON.stringify(input)}}], ['content_block_stop', {index}],
    ]),
    ['message_delta', {delta: {stop_reason: 'tool_use', stop_sequence: null}, usage: {output_tokens: 5}}], ['message_stop', {}],
] as [string, object][]).map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');

interface Sent { messages: {role: string; content: {type: string; content?: {type: string; text?: string}[]}[]}[] }
let s: Site, script: string[] = [], sent: Sent[] = [];
const open: BrowserContext[] = [];
test.beforeEach(async ({baseURL}) => {
    script = [];
    sent = [];
    s = await site(baseURL!, true);
});
test.afterEach(async () => {
    for (const c of open.splice(0)) await c.close();
    await s.stop();
});
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/others-${name}.png`}); };
const panel = (page: Page) => page.locator('sh-assistant-panel');
const step = (page: Page) => panel(page).locator('.step');
/** a browser with a key of its own, so that the model can be reached whatever becomes of the server */
async function device(browser: Browser, o: {phone?: boolean; dark?: boolean; server?: boolean; user?: string} = {}): Promise<Page> {
    const c = await browser.newContext({locale: 'de-DE', colorScheme: o.dark ? 'dark' : 'light', ...(o.phone ? PHONE : {})});
    open.push(c);
    const page = await c.newPage();
    await page.addInitScript(() => localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test', here: true})));
    await page.route('https://api.anthropic.com/**', async r => {
        const headers = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers});
        sent.push(r.request().postDataJSON() as Sent);
        return r.fulfill({status: 200, headers, contentType: 'text/event-stream', body: script.shift() ?? words('Fertig.')});
    });
    if (o.server === false) await page.route('**/api/**', r => r.fulfill({status: 404, body: ''}));
    s.p.user = o.user ?? 'Anna';
    await page.goto(s.url);
    if (o.server !== false) await expect.poll(() => page.request.get(`${s.url}/api/status`, {headers: OURS}).then(r => r.json()).then((j: {user?: {name: string}}) => j.user?.name)).toBe(s.p.user);
    await expect(page.locator('sh-top-bar')).toBeAttached();
    await page.waitForLoadState('networkidle', {timeout: 1500}).catch(() => undefined);
    await page.waitForFunction(() => window.sourhouse?.editor);
    return page;
}
/** somebody else's house, straight to the server */
async function put(page: Page, id: string, doc: HomeDoc, kind = 'Computer'): Promise<void> {
    const r = await page.request.put(`${s.url}/api/projects/${id}`, {headers: {...OURS, 'x-device': 'device-other'}, data: {base: null, stamp: `save-${id}`, doc, without: [], saved: Date.now() - 86_400_000, kind, worked: false}});
    expect(r.status(), await r.text()).toBe(200);
}
async function ask(page: Page, text: string, ...turns: string[]): Promise<string[]> {
    if (!await panel(page).count()) await page.evaluate(() => window.sourhouse.editor.run('view.assistant'));
    script = [...turns, words('Fertig.')];
    const n = await panel(page).locator('.it').count();
    await panel(page).locator('textarea').fill(text);
    await panel(page).locator('#send').click();
    await expect(panel(page).locator('.it').nth(n).locator('.text').last()).toHaveText('Fertig.', {timeout: 40_000});
    return sent.at(-1)!.messages.slice(1).flatMap(m => m.content).filter(c => c.type === 'tool_result').map(c => (c.content ?? []).map(x => x.text ?? `[${x.type}]`).join('\n'));
}
/** the first house of a device: small, and saved */
async function build(page: Page, name: string): Promise<void> {
    await page.evaluate(name => window.sourhouse.editor.store.update('t', d => void (d.name = name)), name);
    await ask(page, 'Bau ein Haus', calls(['change_house', {summary: 'Haus bauen', operations: [{op: 'house', x: 0, y: 0, width: 10, depth: 9, attic_knee: 0.5, pitch: 38}]}]));
    await expect(page.locator('sh-top-bar .save')).toHaveClass(/\b(sent|saved)\b/);
}
/** all the server keeps of a house, but for the conversation */
const files = (id: string): Record<string, string> => {
    const dir = (readdirSync(s.b.data, {recursive: true}) as string[]).find(f => f.endsWith(`${id}/project.json`))!.replace(/project\.json$/, '');
    return Object.fromEntries(readdirSync(join(s.b.data, dir), {withFileTypes: true}).filter(f => f.isFile() && !f.name.includes('chat')).map(f => [f.name, readFileSync(join(s.b.data, dir, f.name)).toString('base64')]));
};
/** what the browser's database holds, letter for letter */
const stored = (page: Page, id: string) => page.evaluate(id => new Promise<string>(ok => {
    const r = indexedDB.open('sourhouse');
    r.addEventListener('success', () => {
        const tx = r.result.transaction(['projects', 'docs', 'versions']), out: unknown[] = [];
        for (const name of ['projects', 'docs'] as const) tx.objectStore(name).get(id).addEventListener('success', e => out.push((e.target as IDBRequest).result));
        tx.objectStore('versions').getAllKeys().addEventListener('success', e => out.push(((e.target as IDBRequest).result as [string, number][]).filter(k => k[0] === id)));
        tx.addEventListener('complete', () => { r.result.close(); ok(JSON.stringify(out)); });
    });
}), id);
const attic = (page: Page) => page.evaluate(() => {
    const {doc} = window.sourhouse.editor.store, l = doc.levels.at(-1)!, on = <T extends {levelId: string}>(r: Record<string, T>) => Object.values(r).filter(x => x.levelId === l.id).length;
    return {height: l.height, walls: on(doc.walls), items: on(doc.items), rooms: Object.values(doc.rooms).filter(r => r.levelId === l.id).map(r => r.name).toSorted(), roofs: Object.values(doc.roofs).map(r => [r.eave, r.edges.find(e => e.type === 'slope')!.pitch])};
});

test('"as in that house": reads the attic of a house on the server, copies it, and leaves that house as it was', async ({browser}) => {
    const a = await device(browser), there = demo('Haus Müller');
    await put(a, 'project-mueller', there);
    await build(a, 'Neubau');
    const before = files('project-mueller'), asked: string[] = [];
    a.on('request', r => { if (r.url().includes('project-mueller')) asked.push(r.method()); });
    const undo = await a.evaluate(() => window.sourhouse.editor.store.undoLabel);
    const [outline, storey, plan] = await ask(a, 'Mach das Dachgeschoss so wie in Haus Müller', calls(['read_house', {house: 'Haus Müller'}]), calls(['read_house', {house: 'H1', level: 'Dachgeschoss'}], ['look', {view: 'plan', house: 'H1', level: 'Dachgeschoss'}])).then(r => r.slice(-3));
    expect(outline).toContain('## Storey H1:L2 "Dachgeschoss"');
    expect(storey).toMatch(/H1:w1 \([\s\S]*knee|H1:w1 \([\s\S]*eave 1 above/);
    expect(plan).toContain('[image]');
    await expect(step(a).nth(1)).toHaveText(/Haus „Haus Müller“ angesehen/);
    await expect(step(a).nth(2)).toHaveText(/Haus „Haus Müller“ angesehen: Dachgeschoss/);
    await expect(step(a).nth(3)).toHaveText(/Grundriss von Haus „Haus Müller“ angesehen: Dachgeschoss/);
    // only looked: nothing here has moved
    expect(await a.evaluate(() => window.sourhouse.editor.store.undoLabel)).toBe(undo);
    await shot(a, 'desktop-light');
    const was = await attic(a), [copied] = (await ask(a, 'Übernimm es', calls(['change_house', {summary: 'Dachgeschoss übernehmen', operations: [{op: 'copy_from', house: 'H1', from: 'Dachgeschoss', to: 'Dachgeschoss', replace: true, heights: true}]}]))).slice(-1);
    expect(copied).not.toContain('NOT DONE');
    const now = await attic(a), l = there.levels[1]!;
    expect(now).toMatchObject({height: l.height, walls: Object.values(there.walls).filter(w => w.levelId === l.id).length, items: Object.values(there.items).filter(w => w.levelId === l.id).length, rooms: Object.values(there.rooms).filter(w => w.levelId === l.id).map(r => r.name).toSorted()});
    await expect(step(a).last()).toContainText('Übernommen aus Haus „Haus Müller“');
    await shot(a, 'desktop-copied');
    await panel(a).locator('.undo').last().click();
    expect(await attic(a)).toEqual(was);
    // asked for, never written, opened or fetched into this browser
    expect(new Set(asked)).toEqual(new Set(['GET']));
    expect(files('project-mueller')).toEqual(before);
    expect(await stored(a, 'project-mueller')).toBe('[null,null,[]]'.replaceAll('null', 'null'));
    // another device goes on with the conversation when that house is gone
    await a.request.delete(`${s.url}/api/projects/project-mueller`, {headers: OURS});
    const b = await device(browser, {phone: true, dark: true});
    await expect(step(b)).toHaveCount(5);
    const [gone] = (await ask(b, 'Und das Bad?', calls(['read_house', {house: 'H1', level: 'Dachgeschoss'}]))).slice(-1);
    expect(gone).toContain('is not there any more');
    await expect(step(b).last()).toHaveText(/Haus „Haus Müller“ gibt es nicht mehr/);
    await shot(b, 'phone-dark-gone');
});

test('two houses of the same name, one of the wrong names, and a server that cannot be asked', async ({browser}) => {
    const a = await device(browser, {phone: true});
    await put(a, 'project-first1', demo('Zuhause'), 'iPhone');
    await put(a, 'project-second', demo('Zuhause'));
    await build(a, 'Neubau');
    const [both] = (await ask(a, 'Wie in Zuhause', calls(['read_house', {house: 'Zuhause'}]))).slice(-1);
    expect(both).toMatch(/2 other houses called "Zuhause"/);
    expect(both).toMatch(/H1 "Zuhause".*\n.*H2 "Zuhause"/);
    expect(both).toContain('iPhone');
    await expect(step(a).last()).toHaveText(/Mehrere Häuser heißen „Zuhause“/);
    await ask(a, 'Das vom iPhone', calls(['read_house', {house: 'H1', level: 'Dachgeschoss'}]));
    await expect(step(a).last()).toHaveText(/Haus „Zuhause \(.+\)“ angesehen: Dachgeschoss/);
    const doc = await a.evaluate(() => JSON.stringify(window.sourhouse.editor.store.doc));
    const [wrong] = (await ask(a, 'Die Wand dünner', calls(['change_house', {summary: 'Wand ändern', operations: [{op: 'set_wall', wall: 'H1:w1', thickness: 0.1}]}]))).slice(-1);
    expect(wrong).toContain('belongs to another house, "Zuhause", which is only read');
    expect(await a.evaluate(() => JSON.stringify(window.sourhouse.editor.store.doc))).toBe(doc);
    await shot(a, 'phone-light');
    // the line to the houses is gone: what is only there cannot be read, and it is said why
    await a.route('**/api/projects**', r => r.abort());
    const [away] = (await ask(a, 'Und das andere?', calls(['read_house', {house: 'H2'}]))).slice(-1);
    expect(away).toContain('cannot be had');
    expect(away).toContain('The server cannot be reached just now');
    // signed out: the same, for another reason
    await a.unroute('**/api/projects**');
    await a.context().clearCookies();
    const [out] = (await ask(a, 'Und jetzt?', calls(['read_house', {house: 'H2'}]))).slice(-1);
    expect(out).toContain('not signed in');
});

test('without a server: a house in this browser is read and not touched, and one that was deleted is said to be gone', async ({browser}) => {
    const a = await device(browser, {server: false, dark: true}), id = () => a.evaluate(() => sessionStorage.getItem('sh.project')!);
    await build(a, 'Altes Haus');
    await expect(a.locator('sh-top-bar .save')).toHaveClass(/\bsaved\b/);
    const old = await id();
    await a.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect(panel(a).locator('.it')).toHaveCount(0);
    await build(a, 'Neues Haus');
    await expect.poll(id).not.toBe(old);
    const before = await stored(a, old);
    expect(before).toContain('Altes Haus');
    const [none, list, read] = (await ask(a, 'Dach wie im alten Haus', calls(['read_house', {house: 'Haus Schmidt'}], ['list_houses', {}]), calls(['read_house', {house: 'Altes Haus', level: 'all'}]),
        calls(['change_house', {summary: 'Dach angleichen', operations: [{op: 'set_roof', roof: 'roof1', pitch: 38}, {op: 'copy_from', house: 'Altes Haus', from: 'L2', to: 'L2', replace: true}]}]))).slice(-4);
    expect(none).toContain('no house "Haus Schmidt"');
    expect(list).toMatch(/the open house.*"Neues Haus"[\s\S]*H1 "Altes Haus"/);
    expect(read).toContain('pitch 38°');
    await expect(step(a).filter({hasText: 'Kein Haus „Haus Schmidt“ gefunden'})).toHaveCount(1);
    await expect(step(a).filter({hasText: 'Liste deiner Häuser angesehen'})).toHaveCount(1);
    await shot(a, 'desktop-dark');
    expect(await stored(a, old)).toBe(before);
    await a.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await a.locator(`sh-projects [data-id="${old}"]`).getByRole('button', {name: /löschen/i}).click();
    await a.locator('sh-projects #delete').click();
    await expect(a.locator(`sh-projects [data-id="${old}"]`)).toHaveCount(0);
    await a.locator('sh-projects dialog').press('Escape');
    await a.reload();
    await a.waitForFunction(() => window.sourhouse?.editor);
    // the conversation comes back a moment after the page
    if (!await panel(a).count()) await a.evaluate(() => window.sourhouse.editor.run('view.assistant'));
    await expect(panel(a).locator('.it')).toHaveCount(2);
    const [gone] = (await ask(a, 'Noch mal', calls(['read_house', {house: 'H1'}]))).slice(-1);
    expect(gone).toContain('is not there any more');
});

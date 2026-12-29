// Two devices and the real server between them: every browser context is a device of its own.
import {expect, test, type Browser, type BrowserContext, type Page} from '@playwright/test';
import {site, type Site} from './server-site.ts';

let s: Site;
const open: BrowserContext[] = [];
test.beforeEach(async ({baseURL}) => { s = await site(baseURL!, true); });
test.afterEach(async () => {
    for (const c of open.splice(0)) await c.close();
    await s.stop();
});
const PHONE = {viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'};
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/sync-${name}.png`}); };
const signedIn = async (page: Page, user = 'Anna') => {
    s.p.user = user;
    await page.goto(s.url);
    await expect(page.locator('sh-top-bar')).toBeAttached();
    await expect.poll(() => page.request.get(`${s.url}/api/status`, {headers: {'x-sourhouse': '1'}}).then(r => r.json()).then((j: {user?: {name: string}}) => j.user?.name)).toBe(user);
    await expect(page.locator('sh-top-bar')).toBeAttached();
    await page.waitForFunction(() => window.sourhouse?.editor);
    // the last page of the way there and back
    await page.waitForLoadState('networkidle', {timeout: 1500}).catch(() => undefined);
};
const device = async (browser: Browser, user = 'Anna', phone = false): Promise<Page> => {
    const c = await browser.newContext({locale: 'de-DE', ...(phone ? PHONE : {})});
    open.push(c);
    const page = await c.newPage();
    await signedIn(page, user);
    return page;
};
/** builds a wall of that length, and gives the house a name */
const build = (page: Page, id: string, length: number, name?: string) => page.evaluate(([id, length, name]) => window.sourhouse.editor.store.update('t', d => {
    if (name) d.name = name;
    d.walls[id] = {id, levelId: d.levels[0]!.id, a: {x: 0, y: 0}, b: {x: length, y: 0}, thickness: 0.2, material: ''} as never;
}), [id, length, name] as const);
const walls = (page: Page) => page.evaluate(() => Object.fromEntries(Object.values(window.sourhouse?.editor.store.doc.walls ?? {}).map(w => [w.id, w.b.x])));
const name = (page: Page) => page.evaluate(() => window.sourhouse?.editor.store.doc.name);
const saved = (page: Page) => expect(page.locator('sh-top-bar .save')).toHaveClass(/\bsent\b/);
const list = async (page: Page) => {
    if (!await page.locator('sh-projects').count()) await page.evaluate(() => window.sourhouse.editor.run('file.projects'));
    await expect(page.locator('sh-projects dialog')).toBeVisible();
    return page.locator('sh-projects article');
};
/** a device that has built for itself, before there was a server */
const alone = async (browser: Browser, length: number, phone = false): Promise<Page> => {
    const c = await browser.newContext({locale: 'de-DE', ...(phone ? PHONE : {})});
    open.push(c);
    const page = await c.newPage();
    await page.route('**/api/**', r => r.fulfill({status: 404, body: ''}));
    await page.goto(s.url);
    await page.waitForFunction(() => window.sourhouse?.editor);
    await build(page, 'w1', length, 'Home');
    await page.waitForTimeout(1200);
    await page.unroute('**/api/**');
    return page;
};

test('from the desktop to the phone and back, without a button', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    const b = await device(browser, 'Anna', true);
    await expect.poll(() => name(b)).toBe('Testhaus');
    expect(await walls(b)).toEqual({w1: 4});
    await shot(b, 'phone');
    await build(b, 'w2', 6);
    await expect.poll(() => walls(a)).toEqual({w1: 4, w2: 6});
    await build(a, 'w3', 7);
    await expect.poll(() => walls(b)).toEqual({w1: 4, w2: 6, w3: 7});
    await saved(a);
    await expect(await list(a)).toHaveCount(1);
    await expect(a.locator('sh-projects footer p')).toContainText('auf dem Server');
});
test('two devices that both had a house of the same name: both stay, one can tell them apart, and chooses', async ({browser}) => {
    const a = await alone(browser, 4), b = await alone(browser, 9, true);
    await signedIn(a);
    await expect(a.locator('body')).toContainText('liegen jetzt auch auf dem Server');
    await signedIn(b);
    const houses = b.locator('sh-projects article');
    await expect(houses).toHaveCount(2);
    await expect(b.locator('sh-projects .met')).toContainText('Womit möchtest du weitermachen');
    await expect(houses.filter({hasText: 'iPhone'})).toHaveCount(1);
    await expect(houses.filter({hasText: 'Computer'})).toHaveCount(1);
    expect(await walls(b)).toEqual({w1: 9});
    await b.waitForTimeout(500);
    await shot(b, 'met');
    // the other device stays with its own, also over a new start
    await a.reload();
    await expect.poll(() => walls(a)).toEqual({w1: 4});
    await houses.filter({hasText: 'Computer'}).locator('.open').click();
    await expect.poll(() => walls(b)).toEqual({w1: 4});
    await build(b, 'w2', 6);
    await expect.poll(() => walls(a)).toEqual({w1: 4, w2: 6});
    await b.reload();
    await expect.poll(() => walls(b)).toEqual({w1: 4, w2: 6});
    await expect(b.locator('sh-projects')).toHaveCount(0);
});
test('the same house by its id, changed on both before they met: both stay', async ({browser}) => {
    const a = await alone(browser, 4);
    const state = await a.context().storageState({indexedDB: true});
    const c = await browser.newContext({locale: 'de-DE', storageState: state});
    open.push(c);
    const b = await c.newPage();
    await b.route('**/api/**', r => r.fulfill({status: 404, body: ''}));
    await b.goto(s.url);
    await expect.poll(() => walls(b)).toEqual({w1: 4});
    await build(b, 'w2', 9);
    await b.waitForTimeout(1200);
    await b.unroute('**/api/**');
    await a.route('**/api/**', r => r.fulfill({status: 404, body: ''}));
    await build(a, 'w3', 7);
    await a.waitForTimeout(1200);
    await a.unroute('**/api/**');
    await signedIn(a);
    await saved(a);
    await signedIn(b);
    await expect(b.locator('sh-projects article')).toHaveCount(2);
    expect(await walls(b)).toEqual({w1: 4, w2: 9});
    expect(await walls(a)).toEqual({w1: 4, w3: 7});
    expect(await name(b)).toMatch(/^Home \(Anna, /);
});
test('another house was worked on elsewhere: it opens, says so, and the way back is one click', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    const b = await device(browser);
    await expect.poll(() => name(b)).toBe('Testhaus');
    await b.evaluate(() => window.sourhouse.editor.run('file.new'));
    await expect.poll(() => walls(b)).toEqual({});
    await build(b, 'w1', 8, 'Gartenhaus');
    await saved(b);
    await a.reload();
    await expect.poll(() => name(a)).toBe('Gartenhaus');
    await a.getByRole('button', {name: 'Zurück zu „Testhaus“'}).click();
    await expect.poll(() => name(a)).toBe('Testhaus');
});
test('changed on both sides: both houses stay, and it is said', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    const b = await device(browser, 'Ben');
    await b.locator('#houses').click();
    await b.locator('sh-projects article .open').click();
    await expect.poll(() => name(b)).toBe('Testhaus');
    await b.context().setOffline(true);
    await build(b, 'mine', 9);
    await expect(b.locator('sh-top-bar .save')).toHaveClass(/offline/);
    await shot(b, 'offline');
    await build(a, 'yours', 5);
    await saved(a);
    await b.context().setOffline(false);
    await expect.poll(() => name(b), {timeout: 15_000}).toMatch(/^Testhaus \(Ben, /);
    await expect(b.locator('body')).toContainText('auch von Anna geändert');
    await shot(b, 'conflict');
    expect(await walls(b)).toEqual({w1: 4, mine: 9});
    expect(await walls(a)).toEqual({w1: 4, yours: 5});
    await saved(b);
    await expect(await list(b)).toHaveCount(2);
    await expect(await list(a)).toHaveCount(2);
});
test('without the server one goes on, also over a reload, and it is caught up with', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    await s.b.stop(true);
    await build(a, 'w2', 5);
    await expect(a.locator('sh-top-bar .save')).toHaveClass(/offline/);
    await a.reload();
    await expect.poll(() => walls(a)).toEqual({w1: 4, w2: 5});
    await s.again();
    await a.reload();
    await saved(a);
    const b = await device(browser);
    await expect.poll(() => walls(b)).toEqual({w1: 4, w2: 5});
});
test('a reload right after a change loses nothing and makes no copy', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    for (let i = 2; i < 6; i++) {
        await a.waitForTimeout(i * 300);
        await build(a, `w${i}`, i);
        await a.reload();
        await expect.poll(async () => Object.keys(await walls(a)).length).toBe(i);
    }
    await saved(a);
    await expect(await list(a)).toHaveCount(1);
});
test('deleted on one device: gone on the other, and can be brought back', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    const b = await device(browser);
    await expect.poll(() => name(b)).toBe('Testhaus');
    const houses = await list(a);
    await houses.first().locator('button[aria-label^="Löschen"]').click();
    await a.locator('sh-projects #delete').click();
    await expect(houses).toHaveCount(0);
    await expect(b.locator('body')).toContainText('gelöscht');
    await expect(await list(b)).toHaveCount(0);
    await a.locator('sh-projects #bin').click();
    await shot(a, 'bin');
    await a.locator('sh-projects article.gone button').click();
    await expect(a.locator('sh-projects article:not(.gone)')).toHaveCount(1);
    await expect(b.locator('sh-projects article:not(.gone)')).toHaveCount(1);
});
test('an empty house and the untouched demo do not go to the server', async ({browser}) => {
    const a = await device(browser);
    await a.locator('sh-welcome #demo').click();
    await expect.poll(async () => Object.keys(await walls(a)).length).toBeGreaterThan(3);
    await a.waitForTimeout(2500);
    const b = await device(browser, 'Ben');
    await expect(b.locator('sh-welcome')).toBeVisible();
    await b.waitForTimeout(500);
    await expect(b.locator('#houses')).toHaveCount(0);
});
test('an earlier state from another device can be had back', async ({browser}) => {
    const a = await device(browser);
    await build(a, 'w1', 4, 'Testhaus');
    await saved(a);
    const b = await device(browser);
    await expect.poll(() => name(b)).toBe('Testhaus');
    await b.evaluate(() => window.sourhouse.editor.store.update('t', d => { delete d.walls['w1']; }));
    await expect.poll(() => walls(a)).toEqual({});
    const houses = await list(b);
    await houses.first().locator('button[aria-label^="Frühere"]').click();
    await b.locator('sh-projects [role=option]').last().click();
    await b.waitForTimeout(400);
    await shot(b, 'states');
    await b.locator('sh-projects #restore').click();
    await expect.poll(() => walls(b)).toEqual({w1: 4});
    await expect.poll(() => walls(a)).toEqual({w1: 4});
});

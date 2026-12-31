import {expect, test, type Browser, type Page} from '@playwright/test';
import {site, type Site} from './server-site.ts';


const KEY = 'sk-ant-api03-for-tests-only-0123456789wxyz';

let s: Site;
test.beforeEach(async ({baseURL}) => { s = await site(baseURL!); });
test.afterEach(() => s.stop());

async function desktop(browser: Browser, key: string): Promise<Page> {
    const page = await (await browser.newContext({locale: 'de-DE', viewport: {width: 1440, height: 900}})).newPage();
    await page.addInitScript(k => { if (k && !localStorage.getItem('sh.assistant')) localStorage.setItem('sh.assistant', JSON.stringify({key: k})); }, key);
    await page.goto(s.url);
    await page.locator('#assistant').first().click();
    return page;
}
const phone = async (browser: Browser): Promise<Page> => {
    const page = await (await browser.newContext({locale: 'de-DE', viewport: {width: 430, height: 932}, isMobile: true, hasTouch: true})).newPage();
    await page.goto(s.url);
    return page;
};
const shot = async (page: Page, name: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/server-${name}.png`}); };

test('the key moves from this browser to the server with one click, and the phone just works', async ({browser}) => {
    const page = await desktop(browser, KEY), panel = page.locator('sh-assistant-panel');
    await expect(panel.locator('#move-key')).toBeVisible();
    await shot(page, 'move');
    await panel.locator('#move-key').click();
    await expect(panel.locator('.move')).toBeHidden();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('sk-ant');
    await panel.locator('#setup').click();
    await expect(panel.locator('#key-there')).toContainText('„wxyz“');
    await shot(page, 'setup');

    const p = await phone(browser), chat = p.locator('sh-assistant-panel');
    await expect(chat.locator('textarea')).toBeVisible();
    await chat.locator('textarea').fill('Hallo');
    await chat.locator('#send').click();
    await expect(chat.locator('.it .text')).toHaveText('Hallo vom Server');
    expect(s.asked[0]!.headers['x-api-key']).toBe(KEY);
    await expect(chat.locator('.setup')).toBeHidden();
    await chat.locator('#setup').click();
    await shot(p, 'phone-setup');

    // away again, after a question: then no device has one
    await panel.locator('#drop-key').click();
    await expect(panel.locator('#drop-yes')).toBeVisible();
    await panel.locator('#drop-yes').click();
    await expect(panel.locator('#store-key')).toBeVisible();
    await shot(page, 'none');
    await p.reload();
    // two pages paint their house at once here: without a graphics card that takes its time
    await expect(chat.locator('#store-key')).toBeVisible({timeout: 60_000});
    await expect(chat.locator('#start')).toBeDisabled();
});
test('a new key goes to the server and never into the browser; what is no key is refused', async ({browser}) => {
    const page = await desktop(browser, ''), panel = page.locator('sh-assistant-panel');
    await panel.locator('#key').fill('oops');
    await panel.locator('#store-key').click();
    await expect(panel.locator('.fault')).toContainText('beginnt mit „sk-ant-“');
    await panel.locator('#key').fill(KEY);
    await panel.locator('#key').press('Enter');
    await expect(panel.locator('#key-there')).toBeVisible();
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('for-tests-only');
    await panel.locator('#other-key').click();
    await panel.locator('#key').fill(KEY.replace('wxyz', 'abcd'));
    await panel.locator('#store-key').click();
    await expect(panel.locator('#key-there')).toContainText('„abcd“');
});
test('who wants to keep the key here is not asked again', async ({browser}) => {
    const page = await desktop(browser, KEY), panel = page.locator('sh-assistant-panel');
    await panel.locator('#keep-here').click();
    await expect(panel.locator('.move')).toBeHidden();
    await page.reload();
    if (!await panel.isVisible()) await page.locator('#assistant').first().click();
    await expect(panel.locator('textarea')).toBeVisible();
    await page.waitForTimeout(500);
    await expect(panel.locator('.move')).toBeHidden();
    expect(await (await fetch(`${s.b.url}/api/status`, {headers: {'x-sourhouse': '1'}})).json()).toMatchObject({key: false});
});

// The dimension chains by hand: hover, click, Tab, type, Enter.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {HomeDoc} from '../src/model/types.ts';

type W = Window & {sourhouse: {editor: Editor}};
const doc = (page: Page): Promise<HomeDoc> => page.evaluate(() => (window as unknown as W).sourhouse.editor.store.doc);
const hud = (page: Page) => page.locator('sh-plan sh-hud');
// The plan glides after a change and draws its texts anew: a place counts once it has stayed the same.
const number = async (page: Page, text: string): Promise<{x: number; y: number}> => {
    const at = () => page.locator('sh-plan .texts .dim-text', {hasText: text}).first().boundingBox();
    let last = await at();
    await expect.poll(async () => {
        const before = last;
        last = await at();
        return !!last && last.x === before?.x && last.y === before.y;
    }, {intervals: [60]}).toBe(true);
    return {x: last!.x + last!.width / 2, y: last!.y + last!.height / 2};
};
const cursor = (page: Page) => page.locator('sh-plan').evaluate(e => (e as HTMLElement).style.cursor);

test.beforeEach(async ({page}) => {
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const {editor} = (window as unknown as W).sourhouse;
        const {planSeed} = await import(/* @vite-ignore */ `${location.origin}/e2e/plan-seed.ts`) as {planSeed: () => HomeDoc};
        editor.set({layout: '2d'});
        editor.setTool('select');
        editor.store.load(planSeed());
    });
    await page.locator('sh-plan .texts .dim-text', {hasText: '10,00'}).waitFor();
    await page.waitForTimeout(150);
});
test.use({locale: 'de-DE'});

test('the whole width: click, number, Enter', async ({page}) => {
    const p = await number(page, '10,00');
    await page.mouse.move(p.x, p.y);
    await expect.poll(() => cursor(page)).toBe('pointer');
    // both walls light up before anything is pressed
    await expect(page.locator('sh-plan .measure .world path')).toHaveCount(2);
    await page.mouse.click(p.x, p.y);
    await expect(hud(page).locator('input')).toBeFocused();
    await expect(hud(page).locator('.note')).toHaveText('Rechts bewegt sich · Tab: links');
    await expect(page.locator('sh-plan .measure .moves')).toHaveCount(1);
    await page.keyboard.type('11,25');
    await page.keyboard.press('Enter');
    await expect(page.locator('sh-plan .texts .dim-text', {hasText: '11,25'})).toHaveCount(1);
    await expect(hud(page).locator('input')).toHaveCount(0);
    const d = await doc(page);
    expect(d.walls['e']!.a.x - d.walls['w']!.a.x).toBeCloseTo(11.25 - 0.365, 4);
    expect(d.walls['oe']!.a.x).toBeCloseTo(d.walls['e']!.a.x, 4);
    // one step back
    await page.keyboard.press('Control+z');
    expect((await doc(page)).walls['e']!.a.x).toBeCloseTo(10 - 0.1825, 4);
});

test('Tab changes the end that moves and keeps what was typed; Esc changes nothing', async ({page}) => {
    const p = await number(page, '10,00');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.type('10,5');
    await page.keyboard.press('Tab');
    await expect(hud(page).locator('.note')).toHaveText('Links bewegt sich · Tab: rechts');
    await expect(hud(page).locator('input')).toHaveValue('10,5');
    await page.keyboard.press('Enter');
    const d = await doc(page);
    expect(d.walls['w']!.a.x).toBeCloseTo(0.1825 - 0.5, 4);
    expect(d.walls['e']!.a.x).toBeCloseTo(10 - 0.1825, 4);

    const q = await number(page, '8,00');
    await page.mouse.click(q.x, q.y);
    await page.keyboard.type('9');
    await page.keyboard.press('Escape');
    await expect(hud(page).locator('input')).toHaveCount(0);
    expect((await doc(page)).walls).toEqual(d.walls);
});

test('a window grows, what is right of it shifts', async ({page}) => {
    const p = await number(page, '1,51');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.type('2,01');
    await page.keyboard.press('Enter');
    const d = await doc(page);
    expect(d.openings['win-office']!.width).toBeCloseTo(2.01, 4);
    expect(d.walls['hall-w']!.a.x).toBeCloseTo(4.5, 4);
    expect(d.walls['e']!.a.x).toBeCloseTo(10.5 - 0.1825, 4);
});

test('a drawn measure moves the partition; while drawing the numbers are left alone', async ({page}) => {
    const p = await number(page, '5,97');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.type('5,5');
    await page.keyboard.press('Enter');
    expect((await doc(page)).walls['kitchen']!.a.x).toBeCloseTo(0.365 + 5.5 + 0.0575, 4);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.setTool('wall'));
    const q = await number(page, '10,00');
    await page.mouse.move(q.x, q.y);
    await expect(page.locator('sh-plan .measure path')).toHaveCount(0);
    expect(await cursor(page)).not.toBe('pointer');
});

// Building services in the views: pipes and cables come when somebody wants to see them, devices go when somebody does not, category by category,
// from the storey bar, the menu and by key; and the flow view, in which one category stands out.
import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

type View = HTMLElementTagNameMap['sh-view3d'];

async function start(page: Page, layout: '2d' | 'split' | '3d', bare = false): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async ({layout, bare}) => {
        const {editor} = window.sourhouse;
        const {emptyHome} = await import(/* @vite-ignore */ '/src/model/doc.ts' as string) as typeof import('../src/model/doc.ts');
        const {addHouseBlock} = await import(/* @vite-ignore */ '/src/model/commands/index.ts' as string) as typeof import('../src/model/commands/index.ts');
        const doc = emptyHome('Haustechnik'), levelId = doc.levels[0]!.id;
        addHouseBlock(doc, {x: 0, y: 0, w: 8, h: 6}, {full: 1, knee: null, roof: 'none'});
        const add = (id: string, medium: string, points: number[][]) => {
            doc.lines[id] = {id, levelId, medium, kind: medium === 'power' || medium === 'data' ? 'cable' : 'pipe', diameter: 0.03, points: points.map(([x, y, z]) => ({x, y, z}))} as never;
        };
        if (!bare) {
            add('cable', 'power', [[1, 2, 0.3], [7, 2, 0.3]]);
            add('lan', 'data', [[1, 3, 0.3], [7, 3, 0.3]]);
            add('water', 'water', [[1, 4, 0.3], [7, 4, 0.3]]);
            doc.items['cabinet'] = {id: 'cabinet', levelId, type: 'meter-cabinet', x: 4, y: 1, rotation: 0, w: 0.55, d: 0.21, h: 1.1, elevation: 0};
        }
        editor.store.load(doc);
        editor.setTool('select');
        editor.set({layout, camera: 'orbit', levels: 'current', showRoof: false, quality: 'low'});
        editor.lookAt({to: 'top'});
    }, {layout, bare});
    if (layout !== '2d') await stands(page, 1000);
    return errors;
}
/** what the plan draws of the four */
const drawn = (page: Page) => page.locator('sh-plan').evaluate(async v => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    const has = (s: string) => !!v.shadowRoot!.querySelector(s);
    return [...['power', 'data', 'water'].filter(m => has(`.line.m-${m}`)), ...(has('.l-item > g, .l-overhead > g, .flow-edge') ? ['cabinet'] : [])].join(' ');
});
/** what the pointer meets at a place of the room, in the 3D view */
const met = async (page: Page, x: number, y: number, height = 0.3) => {
    const at = await page.locator('sh-view3d').evaluate(async (v: View, p) => {
        for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        const q = v.rig.camera.position.clone().set(p.x, p.height, p.y).project(v.rig.camera), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, {x, y, height});
    await page.mouse.move(at.x - 1, at.y);
    await page.mouse.move(at.x, at.y);
    return page.evaluate(() => window.sourhouse.editor.lastPointer?.hit?.id);
};
/** off the bar, so that its card does not lie over the house */
const away = async (page: Page) => {
    await page.locator('sh-plan').hover();
    await expect(page.locator('sh-level-bar .card')).toHaveCount(0);
};
const settings = (page: Page) => page.evaluate(() => { const {shownLines, hiddenTech, flow} = window.sourhouse.editor.settings; return {shownLines: [...shownLines], hiddenTech: [...hiddenTech], flow}; });
const button = (page: Page) => page.locator('sh-level-bar .tech');
const row = (page: Page, id: string) => page.locator(`sh-level-bar .kind[data-tech="${id}"]`);

test('from the bar: lines come and devices go, each category alone, in both views and for the pointer', async ({page}) => {
    const errors = await start(page, 'split');
    expect(await drawn(page)).toBe('cabinet');
    await expect(button(page)).toHaveAccessibleName('Leitungen zeigen (im Haus: 3, ausgeblendet)');
    await expect(button(page).locator('.dot')).toBeVisible();
    expect(await met(page, 5, 2)).not.toBe('cable');
    // the pointer rests, the card slides out
    await button(page).hover();
    await expect(row(page, 'power')).toBeVisible();
    await expect(row(page, 'power').locator('.lines')).toHaveText('6 m');
    await expect(row(page, 'air').locator('button:enabled')).toHaveCount(0);
    for (const [id, medium] of [['power', 'power'], ['data', 'data'], ['water', 'water']] as const) {
        const eye = row(page, id).locator('.lines');
        await eye.click();
        await expect(eye).toHaveAttribute('aria-pressed', 'true');
        expect(await drawn(page)).toBe(`${medium} cabinet`);
        await eye.click();
        expect(await drawn(page)).toBe('cabinet');
    }
    await row(page, 'power').locator('.things').click();
    expect(await drawn(page)).toBe('');
    await row(page, 'power').locator('.things').click();
    await row(page, 'power').locator('.lines').click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'mixed');
    await away(page);
    expect(await met(page, 5, 2)).toBe('cable');
    expect(await met(page, 5, 3)).not.toBe('lan');
    // the button itself: the others come too, then all go; devices are none of its business
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    expect(await drawn(page)).toBe('power data water cabinet');
    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    expect(await drawn(page)).toBe('cabinet');
    expect(errors).toEqual([]);
});

test('by key and from the menu; what is selected is seen all the same', async ({page}) => {
    const errors = await start(page, 'split');
    await page.keyboard.press('Shift+T');
    expect(await drawn(page)).toBe('power data water cabinet');
    await page.keyboard.press('Shift+T');
    expect(await drawn(page)).toBe('cabinet');
    await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'line', id: 'lan'}]));
    expect(await drawn(page)).toBe('data cabinet');
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    // the view menu
    await page.locator('sh-top-bar').getByRole('button', {name: 'Ansicht'}).click();
    await page.locator('[data-key="lines-water"]').click();
    expect((await settings(page)).shownLines).toEqual(['water']);
    await page.locator('[data-key="things-power"]').click();
    expect(await drawn(page)).toBe('water');
    await page.locator('[data-key="flow-data"]').click();
    expect((await settings(page)).flow).toBe('data');
    expect(errors).toEqual([]);
});

test('the flow view begins with its button and its key, is reached through what is in front, and ends with Escape', async ({page}) => {
    const errors = await start(page, 'split'), line = page.locator('sh-flow-line');
    await button(page).hover();
    await row(page, 'power').locator('.flow').click();
    await expect(line).toContainText('Flussansicht: Strom');
    expect(await drawn(page)).toBe('power cabinet');
    await expect(page.locator('sh-plan svg.sheet')).toHaveClass(/\bflows\b/);
    await away(page);
    expect(await met(page, 5, 2)).toBe('cable');
    await page.locator('sh-plan').hover();
    await page.keyboard.press('Shift+F');
    await expect(line).toContainText('Flussansicht: Wasser');
    await page.keyboard.press('Shift+F');
    await expect(line).toContainText('Flussansicht: Netzwerk');
    // after the last one the house has anything of comes none
    await page.keyboard.press('Shift+F');
    await expect(line).not.toContainText('Flussansicht');
    await page.keyboard.press('Shift+F');
    await expect(line).toContainText('Strom');
    await page.keyboard.press('Escape');
    expect(await settings(page)).toEqual({shownLines: [], hiddenTech: [], flow: 'off'});
    await page.keyboard.press('Shift+F');
    await line.getByRole('button').click();
    expect((await settings(page)).flow).toBe('off');
    expect(await drawn(page)).toBe('cabinet');
    expect(errors).toEqual([]);
});

test('with the keyboard alone: into the card, among its switches, and back', async ({page}) => {
    await start(page, '2d');
    const focused = () => page.locator('sh-level-bar').evaluate(b => { const a = b.shadowRoot!.activeElement; return `${a?.closest<HTMLElement>('.kind')?.dataset['tech'] ?? ''} ${(a as HTMLElement | null)?.dataset['col'] ?? a?.className.trim()}`; });
    await button(page).focus();
    await page.keyboard.press('ArrowLeft');
    await expect.poll(focused).toBe('power lines');
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe('power things');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowDown');
    expect(await focused()).toBe('water lines');
    await page.keyboard.press('Enter');
    expect((await settings(page)).shownLines).toEqual(['water']);
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe('water flow');
    await page.keyboard.press('ArrowRight');
    expect(await focused()).toBe(' tech');
    await expect(page.locator('sh-level-bar .card')).toHaveCount(0);
});

test('the folded bar has the button while something is not as usual', async ({page}) => {
    await start(page, '3d');
    await page.locator('sh-level-bar .fold').click();
    await expect(button(page)).toHaveCount(0);
    await page.keyboard.press('Shift+T');
    await expect(button(page)).toBeVisible();
    await button(page).click();
    await expect(button(page)).toHaveCount(0);
});

test('a house without any: the button is there and the card says where they come from', async ({page}) => {
    await start(page, '3d', true);
    await expect(button(page)).toHaveAccessibleName('Leitungen zeigen');
    await expect(button(page).locator('.dot')).toHaveCount(0);
    await button(page).hover();
    await expect(page.locator('sh-level-bar .card')).toContainText('noch keine Haustechnik');
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 780}, hasTouch: true, isMobile: true});
    test('a tap opens the card; every row is large enough, and it does all there is', async ({page}) => {
        const errors = await start(page, '3d');
        await page.locator('sh-app nav [data-tab="3d"]').tap();
        await button(page).tap();
        const card = page.locator('sh-level-bar .card');
        await expect(card).toBeVisible();
        const {rows, left, right} = await card.evaluate(c => ({rows: [...c.querySelectorAll('.kind')].map(r => r.getBoundingClientRect().height), left: c.getBoundingClientRect().left, right: c.getBoundingClientRect().right}));
        expect(rows).toHaveLength(6);
        for (const h of rows) expect(h).toBeGreaterThanOrEqual(40);
        expect([left >= 0, right <= 390]).toEqual([true, true]);
        await row(page, 'power').locator('.lines').tap();
        await row(page, 'power').locator('.things').tap();
        await row(page, 'water').locator('.flow').tap();
        expect(await settings(page)).toEqual({shownLines: ['power'], hiddenTech: ['power'], flow: 'water'});
        await expect(page.locator('sh-flow-line')).toContainText('Wasser');
        // out of the way of what one now wants to look at
        await expect(card).toHaveCount(0);
        await button(page).tap();
        await card.locator('.all').tap();
        expect((await settings(page)).shownLines).toHaveLength(6);
        await button(page).tap();
        await expect(card).toHaveCount(0);
        await page.locator('sh-flow-line button').tap();
        expect((await settings(page)).flow).toBe('off');
        expect(errors).toEqual([]);
    });
});

import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

// The house's network: its pieces in the catalogue, the circle around what sends, a hop through the air from device to device, and the way
// of a film from the street to the television in the flow view.
type Plan = HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}};

async function start(page: Page, layout: '2d' | '3d'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async layout => {
        const {networkHouse} = await import(/* @vite-ignore */ '/dev/network-house.ts' as string) as {networkHouse(): typeof window.sourhouse.editor.store.doc};
        const {editor} = window.sourhouse;
        editor.store.load(networkHouse());
        editor.store.setLevel(editor.store.doc.levels[1]!.id);
        editor.setTool('select');
        editor.set({layout, quality: 'low'} as never);
    }, layout);
    if (layout === '3d') await stands(page, 1000);
    else await expect(page.locator('sh-plan .p .wall-line').first()).toBeAttached();
    return errors;
}
const select = (page: Page, id: string | null) => page.evaluate(id => window.sourhouse.editor.store.select(id ? [{kind: 'item', id}] : []), id);

test('the catalogue has the network with a picture for every piece', async ({page}) => {
    const errors = await start(page, '2d');
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel');
    await panel.locator('input').fill('Netzwerk');
    for (const id of ['network-switch', 'network-cabinet', 'network-socket', 'nas']) {
        const card = panel.locator(`[data-item=${id}]`).first();
        await card.scrollIntoViewIfNeeded();
        await expect(card.locator('img')).toBeVisible();
    }
    expect(errors).toEqual([]);
});

test('the circle around an access point comes when it is selected and follows the typed reach', async ({page}) => {
    const errors = await start(page, '2d'), circle = page.locator('sh-plan .sends');
    await expect(circle).toHaveCount(0);
    await select(page, 'wifi');
    await expect(circle).toHaveCount(1);
    await expect(circle).toHaveAttribute('r', '6');
    const field = page.locator('sh-inspector').getByLabel('Reichweite');
    await field.click();
    await field.fill('3');
    await field.press('Enter');
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.doc.items['wifi']!.params!['reach'])).toBe(3);
    await expect(circle).toHaveAttribute('r', '3');
    await select(page, 'sofa');
    await expect(circle).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('a hop through the air is drawn by clicking one device and then the other, also one without a jack', async ({page}) => {
    const errors = await start(page, '2d');
    await page.evaluate(async () => {
        const {itemType} = await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as {itemType(id: string): {size: {w: number; d: number; h: number}}};
        const {store} = window.sourhouse.editor;
        store.update('away', d => {
            delete d.lines['hop'];
            d.items['plug'] = {id: 'plug', type: 'smart-plug', levelId: store.levelId, x: 7.5, y: 6, elevation: 0.3, rotation: 0, ...itemType('smart-plug').size} as never;
        });
    });
    const click = async (x: number, y: number) => {
        const p = await page.locator('sh-plan').evaluate((v, p) => (v as Plan).clientOf(p), {x, y});
        await page.mouse.move(p.x - 8, p.y - 8);
        await page.mouse.move(p.x, p.y, {steps: 3});
        await page.mouse.down();
        await page.mouse.up();
    };
    const ends = () => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.lines).filter(l => l.kind === 'radio').map(l => `${l.from?.item} ${l.to?.item}`).sort());
    const tablet = await page.evaluate(() => { const {x, y} = window.sourhouse.editor.store.doc.items['tablet']!; return {x, y}; });
    for (const to of [tablet, {x: 7.5, y: 6}]) {
        await page.evaluate(() => window.sourhouse.editor.setTool('line', {medium: 'data', kind: 'radio'} as never));
        await click(6, 3.4);
        await click(to.x, to.y);
    }
    await expect.poll(ends).toEqual(['wifi plug', 'wifi tablet']);
    expect(errors).toEqual([]);
});

test('the flow view leads from the street to the television over both storeys', async ({page}) => {
    const errors = await start(page, '3d');
    await page.evaluate(() => window.sourhouse.editor.set({flow: 'data', levels: 'all', showRoof: false} as never));
    await stands(page, 800);
    // what stands out is met by the pointer, also behind a wall
    const met = async (id: string) => {
        const at = await page.locator('sh-view3d').evaluate(async (v: HTMLElementTagNameMap['sh-view3d'], id) => {
            const {store} = window.sourhouse.editor, i = store.doc.items[id]!;
            store.setLevel(i.levelId);
            for (let k = 0; k < 20; k++) await new Promise(requestAnimationFrame);
            const level = store.doc.levels.find(l => l.id === i.levelId)!.elevation;
            const q = v.rig.camera.position.clone().set(i.x, level + i.elevation + i.h * 0.3, i.y).project(v.rig.camera), b = v.getBoundingClientRect();
            return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
        }, id);
        await page.mouse.move(at.x - 1, at.y);
        await page.mouse.move(at.x, at.y);
        return page.evaluate(() => window.sourhouse.editor.lastPointer?.hit?.id);
    };
    for (const id of ['modem', 'router', 'tv']) expect(await met(id), id).toBe(id);
    expect(errors).toEqual([]);
});

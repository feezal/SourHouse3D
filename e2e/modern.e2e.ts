// Furniture in the taste of the 1920s to 1960s: found together and by its words, and four rooms furnished with it.
import {writeFileSync} from 'node:fs';
import {expect, test, type Page} from '@playwright/test';
import {itemType} from '../src/catalog/index.ts';
import {modern} from '../src/catalog/sets/modern.ts';
import type {Item} from '../src/model/types.ts';

const SHOTS = process.env['SH_SHOTS'];
type Piece = [type: string, x: number, y: number, rotation: number, more?: Partial<Item>];
/** Living room and dining place above, study and bedroom below; walls 20 cm, so their faces lie 10 cm off the lines. */
const PIECES: Piece[] = [
    ['sofa-slim', 2.2, 0.51, 0], ['rug', 2.3, 1.75, 0], ['table-kidney', 2.2, 1.65, 0], ['armchair-lounge', 4.45, 1.9, 90], ['footstool-lounge', 3.55, 1.95, 90], ['armchair-tube', 0.75, 1.9, 270],
    ['sideboard-sliding', 2.2, 4.175, 180], ['lamp-table-cone', 1.55, 4.17, 180, {elevation: 0.74}], ['lamp-floor-cones', 5.4, 0.55, 0], ['daybed-wood', 5.49, 3.3, 90, {w: 1.96, d: 0.82}],
    ['shelf-rails', 0.25, 3.5, 270, {elevation: 0.5}],
    ['table-round', 8, 2.3, 0], ['chair-cantilever-shell', 8, 1.42, 0], ['chair-cantilever-shell', 8, 3.18, 180], ['chair-cantilever-shell', 8.88, 2.3, 90, {w: 0.58, params: {arms: true}}],
    ['chair-cantilever-shell', 7.12, 2.3, 270, {w: 0.58, params: {arms: true}}], ['lamp-pendant-bicone', 8, 2.3, 0, {elevation: 1.5}], ['sideboard-sliding', 8, 0.325, 0, {w: 1.2, params: {fronts: 'doors'}}],
    ['desk', 1.6, 4.925, 0], ['chair-swivel-leather', 1.6, 5.7, 180], ['lamp-table-cone', 1.05, 4.85, 0, {elevation: 0.75}], ['shelf-rails', 0.25, 6.6, 270, {elevation: 0.5, w: 0.92}],
    ['chair-plywood', 4.3, 5.3, 90], ['chair-plywood', 4.3, 6.1, 90], ['table-kidney', 3.4, 7.3, 0, {w: 0.6, d: 0.4, h: 0.55}],
    ['bed-headboard-wide', 7.5, 5.65, 0], ['lamp-table-cone', 6.45, 4.8, 0, {elevation: 0.47}], ['lamp-table-cone', 8.55, 4.8, 0, {elevation: 0.47}], ['armchair-wood', 9.2, 7.2, 150],
    ['sideboard-sliding', 7.2, 7.675, 180, {w: 1.2, params: {fronts: 'doors'}}],
];

const items = (): Omit<Item, 'levelId'>[] => PIECES.map(([type, x, y, rotation, more], i) => ({id: `p${i}`, type, x, y, elevation: 0, rotation, ...itemType(type)!.size, ...more}));

/** which way the pictures look, as the camera counts it */
const YAW = {living: -0.95, dining: 0.6, study: -0.9, bedroom: -0.75};

async function house(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(list => {
        const {editor} = window.sourhouse;
        editor.store.update('rooms', d => {
            const levelId = d.levels[0]!.id;
            const lines = [[0, 0, 10, 0], [10, 0, 10, 8], [10, 8, 0, 8], [0, 8, 0, 0], [0, 4.5, 10, 4.5], [6, 0, 6, 4.5], [5, 4.5, 5, 8]];
            lines.forEach(([ax, ay, bx, by], i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a: {x: ax!, y: ay!}, b: {x: bx!, y: by!}, thickness: 0.2}));
            for (const x of list) d.items[x.id] = {...x, levelId};
        });
        editor.set({layout: 'split', levels: 'current', showRoof: false});
        editor.setTool('select');
    }, items());
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    return errors;
}
/** A picture from where somebody stands in the house, for looking at the rooms. */
async function photo(page: Page, name: string, eye: [number, number, number], yaw: number, pitch = -0.12, fov = 62): Promise<void> {
    const data = await page.evaluate(async shot => {
        const view = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-view3d')!, blob = await view.photograph(shot, 1500, 940);
        if (!blob) return null;
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let text = '';
        for (const b of bytes) text += String.fromCharCode(b);
        return btoa(text);
    }, {eye, yaw, pitch, fov});
    expect(data, name).not.toBeNull();
    if (SHOTS) writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(data!, 'base64'));
}

test('the furniture of the twenties to the sixties is found together, and by the words for what it is', async ({page}) => {
    const errors = await house(page);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel'), tiles = panel.locator('.tile'), all = await page.evaluate(async () => (await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as {allItemTypes(): unknown[]}).allItemTypes().length);
    await expect(panel.locator('[data-mark=modern]')).toHaveText('Moderne & Mid-Century');
    await panel.locator('[data-mark=modern]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Moderne & Mid-Century');
    for (const x of modern) await expect(panel.locator(`[data-item=${x.id}]`), x.id).toHaveCount(1);
    await expect(panel.locator('[data-item=table-round]')).toHaveCount(1);
    await expect(panel.locator('[data-item=toilet]')).toHaveCount(0);
    expect(await tiles.count()).toBeLessThan(all / 4);
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({path: `${SHOTS}/catalogue.png`});
    for (const [word, id] of [['Freischwinger', 'chair-cantilever-shell'], ['Stahlrohr', 'armchair-tube'], ['Nierentisch', 'table-kidney'], ['Tütenlampe', 'lamp-floor-cones'], ['Schiebetüren', 'sideboard-sliding'],
        ['Chefsessel', 'chair-swivel-leather'], ['Tagesliege', 'daybed-wood'], ['Mid-Century', 'sofa-slim'], ['fünfziger', 'lamp-pendant-bicone'], ['Regalsystem', 'shelf-rails']] as const) {
        await panel.locator('input').fill(word);
        await expect(panel.locator(`[data-item=${id}]`), word).toHaveCount(1);
    }
    // a piece is taken from the group like any other
    await panel.locator('input').fill('');
    await expect(panel.locator('.crumb b')).toHaveText('Moderne & Mid-Century');
    await panel.locator('[data-item=table-kidney]').click();
    expect(await page.evaluate(() => (window.sourhouse.editor.tool as {options?: {type?: string}} | null)?.options?.type)).toBe('table-kidney');
    expect(errors).toEqual([]);
});

test('four rooms furnished with it stand in the house, in the plan and in 3D, and its lamps shine', async ({page}) => {
    const errors = await house(page);
    const lamps = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.items).filter(x => x.type.startsWith('lamp-')).length);
    expect(lamps).toBe(6);
    await page.waitForTimeout(1500);
    if (SHOTS) await page.screenshot({path: `${SHOTS}/rooms-plan.png`});
    await photo(page, 'room-living', [5.1, 1.55, 4.15], YAW.living);
    await photo(page, 'room-living-2', [0.7, 1.55, 4.1], 0.95);
    await photo(page, 'room-dining', [6.5, 1.55, 4.1], YAW.dining);
    await photo(page, 'room-study', [4.5, 1.55, 7.6], YAW.study);
    await photo(page, 'room-bedroom', [9.5, 1.55, 7.6], YAW.bedroom);
    expect(errors).toEqual([]);
});

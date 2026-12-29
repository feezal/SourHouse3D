// Furniture of columns and rows: built by clicks on the picture of its front, measured, and in the look of an add-on set of the server.
import {mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {site} from './server-site.ts';

const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => { if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`}); };
const EXAMPLE = /```json\n([\s\S]*?)```/.exec(readFileSync(join(import.meta.dirname, '../docs/addon-sets.md'), 'utf8'))![1]!;
const doc = (page: Page): Promise<HomeDoc> => page.evaluate(() => window.sourhouse.editor.store.doc);
const item = async (page: Page): Promise<Item> => Object.values((await doc(page)).items)[0]!;
const ready = (page: Page) => page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));

async function room(page: Page, address = '/'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && !/40[14]|502/.test(m.text()) && errors.push(m.text()));
    await page.goto(address);
    await ready(page);
    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.store.update('room', d => {
            const levelId = d.levels[0]!.id, c = [[0, 0], [6, 0], [6, 4.5], [0, 4.5]].map(([x, y]) => ({x: x!, y: y!}));
            c.forEach((a, i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.2}));
        });
        editor.set({layout: 'split', levels: 'current', showRoof: false});
    });
    await page.keyboard.press('Home');
    await page.waitForTimeout(700);
    return errors;
}
/** from the catalogue into the room, `label`: one of the ready-made ones */
async function place(page: Page, label?: string, size = '160 × 40 × 72'): Promise<void> {
    if (!(await page.locator('sh-catalog-panel input').isVisible())) await page.locator('sh-tool-rail [data-tool=item]').click();
    await page.locator('sh-catalog-panel input').fill('sideboard metall');
    await expect(page.locator('sh-catalog-panel [data-item=metal-modular] .size')).toHaveText(size);
    await page.locator('sh-catalog-panel [data-item=metal-modular]').click();
    if (label) await page.locator('sh-catalog-panel .sizes button', {hasText: label}).click();
    await page.waitForTimeout(400);
    const at = await page.locator('sh-plan').evaluate(v => {
        const r = v.getBoundingClientRect(), p = (v as HTMLElementTagNameMap['sh-plan']).viewport;
        return {x: r.x + (2.5 - p.x) * p.scale, y: r.y + (0.35 - p.y) * p.scale};
    });
    await page.mouse.move(at.x - 20, at.y + 20);
    await page.mouse.move(at.x, at.y, {steps: 4});
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: Object.keys(editor.store.doc.items)[0]!}]);
    });
    await page.locator('sh-catalog-panel header button').click();
    await expect(page.locator('sh-grid-editor')).toBeVisible();
}
const cell = (page: Page, k: string) => page.locator(`sh-grid-editor [data-cell="${k}"]`);
const fill = (page: Page, v: string) => page.locator('sh-grid-editor [data-field=cell]').selectOption(v);
const structure = async (page: Page): Promise<unknown> => (await item(page)).params!['grid'];

test('a sideboard, a stepped shelf and a room divider are built by clicks alone', async ({page}) => {
    const errors = await room(page);
    await place(page);
    expect(await structure(page)).toBe('400 800 400 / 200 drawer drawer drawer / 400 door-left shelf door-right');
    // a column more keeps the left end where it is
    const before = await item(page);
    await cell(page, '0:2').click();
    await page.locator('sh-grid-editor [data-do=col-add]').click();
    const wide = await item(page);
    expect(wide.w).toBeCloseTo(before.w + 0.4, 6);
    expect(wide.x - wide.w / 2).toBeCloseTo(before.x - before.w / 2, 3);
    // dragged across: four cells at once, and a colour of their own
    const a = (await cell(page, '0:2').boundingBox())!, b = (await cell(page, '1:3').boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {steps: 6});
    await page.mouse.up();
    await expect(page.locator('sh-grid-editor .cell[aria-pressed=true]')).toHaveCount(4);
    await fill(page, 'flap');
    await page.locator('sh-grid-editor [data-color="#93a08c"]').click();
    expect(await structure(page)).toBe('400 800 400 400 / 200 drawer drawer flap#93a08c flap#93a08c / 400 door-left shelf flap#93a08c flap#93a08c');
    await shot(page, 'sideboard');

    // steps: rows on top, cells left out
    await page.locator('sh-grid-editor [data-do=row-add]').click();
    await cell(page, '0:3').click();
    await fill(page, '-');
    await cell(page, '0:2').click();
    await fill(page, '-');
    await cell(page, '1:3').click();
    await fill(page, '-');
    expect(await structure(page)).toBe('400 800 400 400 / 200 drawer drawer - - / 200 drawer drawer flap#93a08c - / 400 door-left shelf flap#93a08c flap#93a08c');
    await shot(page, 'steps');
    // the whole top row gone: the piece is lower, not empty on top
    const high = (await item(page)).h;
    await page.locator('sh-grid-editor [data-row="0"]').click();
    await fill(page, '-');
    expect((await item(page)).h).toBeCloseTo(high - 0.2, 6);
    await page.keyboard.press('Control+z');
    expect((await item(page)).h).toBeCloseTo(high, 6);

    // a room divider: all open, one passage left out below
    await page.locator('sh-grid-editor [data-do=all]').click();
    await fill(page, 'open');
    await cell(page, '2:1').click();
    await fill(page, '-');
    expect(await structure(page)).toBe('400 800 400 400 / 200 open open open open / 200 open open open#93a08c open / 400 open - open#93a08c open#93a08c');
    await shot(page, 'divider');
    expect(errors).toEqual([]);
});

test('typed measures are kept to the millimetre, and a column can be pulled out', async ({page}) => {
    const errors = await room(page);
    await place(page, 'Highboard');
    const width = page.locator('sh-inspector sh-number[data-field=width] input');
    await width.fill('1,234');
    await width.press('Enter');
    expect((await item(page)).w).toBe(1.234);
    expect(await structure(page)).toMatch(/^617 617 \//);
    await cell(page, '1:0').click();
    const col = page.locator('sh-grid-editor sh-number[data-field=col-width] input');
    await col.fill('0,75');
    await col.press('Enter');
    expect((await item(page)).w).toBeCloseTo(1.367, 6);
    await page.locator('sh-grid-editor [data-chips=row-height] [data-size="600"]').click();
    expect(await structure(page)).toMatch(/\/ 600 glass glass \//);
    expect(errors).toEqual([]);
});

test('a set of the server adds a look; without the connection it is still there, and without the set the house is whole', async ({page, baseURL}) => {
    const s = await site(baseURL!, false, undefined, {SH_OPEN: 'yes'});
    try {
        mkdirSync(join(s.b.data, 'sets'));
        writeFileSync(join(s.b.data, 'sets', 'workshop.json'), process.env['SH_SET'] ? readFileSync(process.env['SH_SET'], 'utf8') : EXAMPLE);
        const errors = await room(page, s.url);
        await place(page, undefined, process.env['SH_SET'] ? '152 × 37 × 74' : '139 × 64 × 52');
        await page.waitForTimeout(800);
        await shot(page, 'set');
        if (process.env['SH_SET']) return;
        const made = await item(page);
        expect(made.params).toMatchObject({look: 'workshop-angle', grid: '900 450 / 450 shelf drawers-3'});
        expect(made.w).toBe(1.39);
        // a width its parts do not make: nothing changes, two are offered
        const width = page.locator('sh-inspector sh-number[data-field=width] input');
        await width.fill('1,5');
        await width.press('Enter');
        const toast = page.locator('sh-toasts .toast');
        await expect(toast).toContainText('1,500 m geht mit diesen Teilen nicht. Möglich:');
        expect((await item(page)).w).toBe(1.39);
        await toast.getByRole('button', {name: '1,840 m'}).click();
        expect((await item(page)).w).toBe(1.84);
        await expect(page.locator('sh-inspector select[data-field=look]')).toHaveValue('workshop-angle');
        await page.waitForTimeout(1200);

        // the server is away: the browser has kept it
        await s.b.stop(true);
        await page.reload();
        await ready(page);
        await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'item', id: Object.keys(window.sourhouse.editor.store.doc.items)[0]!}]));
        await expect(page.locator('sh-inspector select[data-field=look]')).toHaveValue('workshop-angle');
        await expect(page.locator('sh-inspector [data-hint=look]')).toHaveCount(0);

        // the set is gone: ours is shown, the house still says which one it was
        rmSync(join(s.b.data, 'sets'), {recursive: true});
        await s.again();
        await page.reload();
        await ready(page);
        await page.evaluate(() => window.sourhouse.editor.store.select([{kind: 'item', id: Object.keys(window.sourhouse.editor.store.doc.items)[0]!}]));
        await expect(page.locator('sh-inspector [data-hint=look]')).toContainText('gibt es auf diesem Gerät nicht');
        expect(await item(page)).toMatchObject({w: 1.84, params: {look: 'workshop-angle'}});
        expect(errors).toEqual([]);
    } finally {
        await s.stop();
    }
});

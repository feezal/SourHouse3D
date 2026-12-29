import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Item, Pt} from '../src/model/types.ts';

// An evening of furnishing, by mouse and keyboard only: a kitchen run along a wall, a television on its lowboard, a row of
// shelves, the copy of it upstairs, and everything undone again. The page's editor is only read.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;
const doc = (page: Page) => ed<HomeDoc>(page, 'return editor.store.doc');
const selected = (page: Page) => ed<string[]>(page, 'return editor.store.selection.map(r => r.id)');

async function at(page: Page, x: number, y: number): Promise<Pt> {
    return page.locator('sh-plan').evaluate((e, p) => {
        const r = e.getBoundingClientRect(), v = (e as unknown as {viewport: {x: number; y: number; scale: number}}).viewport;
        return {x: r.x + (p.x - v.x) * v.scale, y: r.y + (p.y - v.y) * v.scale};
    }, {x, y});
}
/** The view stands still. */
async function calm(page: Page): Promise<void> {
    let last = '', still = 0;
    // on a busy machine a flight begins late: standing still once is not enough
    await expect.poll(async () => {
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const now = JSON.stringify([await at(page, 0, 0), await at(page, 9, 9)]);
        still = now === last ? still + 1 : 0;
        last = now;
        return still;
    }, {intervals: [120]}).toBeGreaterThanOrEqual(3);
}
async function move(page: Page, x: number, y: number): Promise<void> {
    const p = await at(page, x, y);
    await page.mouse.move(p.x, p.y, {steps: 4});
}
async function click(page: Page, x: number, y: number): Promise<void> {
    await move(page, x, y);
    await page.mouse.down();
    await page.mouse.up();
}

test('furnishing: units dock, the television stands on its lowboard, a set goes upstairs, all of it undone', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-welcome #demo')).toBeVisible();
    await page.locator('sh-top-bar [data-layout="2d"]').click();
    await calm(page);

    // a house of 10 × 8 m
    const middle = await ed<Pt>(page, 'const v = document.querySelector("sh-app").shadowRoot.querySelector("sh-plan"), r = v.getBoundingClientRect(), p = v.viewport; return {x: p.x + r.width / 2 / p.scale, y: p.y + r.height / 2 / p.scale}');
    await page.keyboard.press('h');
    await click(page, middle.x - 4, middle.y - 3);
    await move(page, middle.x + 1, middle.y + 1);
    await page.keyboard.type('10');
    await page.keyboard.press('Tab');
    await page.keyboard.type('8');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Home');
    await calm(page);
    const start = await doc(page), ground = start.levels[0]!.id;
    const outer = Object.values(start.walls).filter(w => w.levelId === ground), t = outer[0]!.thickness;
    /** the inner faces of the west and the north wall */
    const X = Math.min(...outer.map(w => w.a.x)) + t / 2, Y = Math.min(...outer.map(w => w.a.y)) + t / 2;

    // a partition drawn to just before the south wall ends in it: two rooms
    await page.keyboard.press('w');
    await click(page, X + 5, Y - 0.1);
    await click(page, X + 5, Y + 8 - 2 * t - 0.03);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const wall = Object.values((await doc(page)).walls).find(w => w.levelId === ground && !outer.some(o => o.id === w.id))!;
    expect(Object.values((await doc(page)).rooms).filter(r => r.levelId === ground)).toHaveLength(2);
    const face = wall.a.x + wall.thickness / 2;

    const put = async (type: string, search: string, x: number, y: number): Promise<Item> => {
        const before = Object.keys((await doc(page)).items);
        if (!(await page.locator('sh-catalog-panel input').isVisible())) await page.locator('sh-tool-rail [data-tool=item]').click();
        await page.locator('sh-catalog-panel input').fill(search);
        await page.locator(`sh-catalog-panel [data-item=${type}]`).click();
        await click(page, x, y);
        const after = (await doc(page)).items, id = Object.keys(after).find(i => !before.includes(i));
        expect(id, type).toBeTruthy();
        return after[id!]!;
    };

    // the kitchen: the corner aimed a little into the partition stands before it, the next units dock edge to edge
    const corner = await put('kitchen-corner', 'Eckunterschrank', face + 0.4, Y + 0.4);
    expect(corner.x - corner.w / 2).toBeCloseTo(face, 3);
    expect(corner.y - corner.d / 2).toBeCloseTo(Y, 3);
    let right = corner.x + corner.w / 2;
    for (const [type, search] of [['kitchen-sink', 'Spüle'], ['dishwasher', 'Geschirrspüler'], ['kitchen-hob', 'Kochfeld']] as const) {
        const unit = await put(type, search, right + 0.36, Y + 0.33);
        expect(unit.x - unit.w / 2, type).toBeCloseTo(right, 3);
        expect(unit.y - unit.d / 2, type).toBeCloseTo(Y, 3);
        right = unit.x + unit.w / 2;
    }

    // the television goes on the lowboard, not through it
    const board = await put('media-bench', 'TV-Bank', X + 2.5, Y + 0.2);
    const tv = await put('tv-stand', 'Fernseher', X + 2.5, Y + 0.2);
    expect(tv.elevation).toBeCloseTo(board.h, 3);

    // three shelves along the west wall
    const shelves: Item[] = [];
    for (const y of [2, 3.2, 5]) shelves.push(await put('bookcase-modular', 'Bücherregal, modular', X + 0.15, Y + y));
    for (const s of shelves) expect(s.x - s.d / 2).toBeCloseTo(X, 3);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    // Shift collects them, also where a number of the first lies in the way; then equal gaps
    await click(page, shelves[0]!.x, shelves[0]!.y);
    await page.keyboard.down('Shift');
    for (const s of shelves.slice(1)) await click(page, s.x, s.y);
    await page.keyboard.up('Shift');
    expect((await selected(page)).toSorted()).toEqual(shelves.map(s => s.id).toSorted());
    await page.locator('sh-inspector button[aria-label="Gleiche Abstände übereinander"]').click();
    const row = Object.values((await doc(page)).items).filter(i => i.type === 'bookcase-modular').map(i => i.y).toSorted((a, b) => a - b);
    expect(row[1]! - row[0]!).toBeCloseTo(row[2]! - row[1]!, 3);

    // the same three upstairs, at the same place
    await page.keyboard.press('Control+c');
    await page.keyboard.press('PageUp');
    await page.keyboard.press('Control+v');
    const attic = start.levels[1]!.id, up = Object.values((await doc(page)).items).filter(i => i.levelId === attic);
    expect(up.map(i => i.y).toSorted((a, b) => a - b)).toEqual(row);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('Escape');
    await calm(page);

    // a number typed in the inspector is taken back by the next Ctrl+Z, with the cursor still in the field
    await click(page, board.x - board.w / 2 + 0.15, board.y + board.d / 2 - 0.06);
    expect(await selected(page)).toEqual([board.id]);
    const elevation = page.locator('sh-inspector [data-field=elevation] input');
    await elevation.fill('0,2');
    await elevation.press('Enter');
    expect((await doc(page)).items[board.id]!.elevation).toBeCloseTo(0.2, 4);
    await page.keyboard.press('Control+z');
    expect((await doc(page)).items[board.id]!.elevation).toBeCloseTo(0, 4);
    await page.keyboard.press('Escape');

    // all the way back to the bare house, and forward again to the same rooms and furniture
    const done = await doc(page);
    let steps = 0;
    while (Object.keys((await doc(page)).items).length || Object.keys((await doc(page)).walls).length > Object.keys(start.walls).length) {
        await page.keyboard.press('Control+z');
        expect(++steps).toBeLessThan(40);
    }
    expect(await doc(page)).toEqual(start);
    for (; steps; steps--) await page.keyboard.press('Control+y');
    expect(await doc(page)).toEqual(done);
    expect(errors).toEqual([]);
});

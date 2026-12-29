import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc} from '../src/model/types.ts';

/** a house of 10 × 8 m with a window in its front wall (y = 8), nothing selected */
async function open(page: Page): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object): void};
        const {editor} = window.sourhouse, {store} = editor;
        store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
        store.update('things', d => {
            const front = Object.values(d.walls).find(w => w.levelId === store.levelId && w.a.y > 7 && w.b.y > 7)!;
            d.openings.o = {id: 'o', wallId: front.id, kind: 'window', type: 'window', pos: Math.abs(front.a.x - 3), width: 2, height: 1.4, sill: 0.8};
            for (const [n, x] of [1, 3, 8].entries()) {
                d.items[`i${n}`] = {id: `i${n}`, levelId: store.levelId, type: 'bookcase-modular', x, y: 2 + n, elevation: 0, rotation: 0, w: 0.8, d: 0.28, h: 2.02};
            }
        });
        editor.setTool('select');
        editor.lookAt({to: 'fit'});
    });
}
const doc = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc);
const select = (page: Page, kind: 'item' | 'wall' | 'room') => page.evaluate(kind => {
    const {store} = window.sourhouse.editor, all = kind === 'item' ? store.doc.items : kind === 'wall' ? store.doc.walls : store.doc.rooms;
    store.select(Object.values(all).filter(x => x.levelId === store.levelId).map(x => ({kind, id: x.id})));
}, kind);

test('pieces align and get equal gaps by the buttons, each one undo step', async ({page}) => {
    await open(page);
    await select(page, 'item');
    await page.locator('sh-inspector [data-act="edit.align.top"]').click();
    expect(Object.values((await doc(page)).items).map(i => i.y)).toEqual([4, 4, 4]);
    await page.locator('sh-inspector [data-act="edit.distribute.x"]').click();
    expect(Object.values((await doc(page)).items).map(i => i.x)).toEqual([1, 4.5, 8]);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(Object.values((await doc(page)).items).map(i => [i.x, i.y])).toEqual([[1, 4], [3, 4], [8, 4]]);
});

test('one finish for all selected walls is one undo step', async ({page}) => {
    await open(page);
    await select(page, 'wall');
    const before = (await doc(page)).walls;
    await page.locator('sh-inspector [data-finish="inside"]').click();
    const other = page.locator('sh-inspector sh-material-picker [data-material][aria-checked=false]').first();
    const id = await other.getAttribute('data-material');
    await other.click();
    await page.keyboard.press('Escape');
    const now = await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        return Object.values(store.doc.walls).filter(w => w.levelId === store.levelId).map(w => [w.finishLeft?.material, w.finishRight?.material]);
    });
    expect(now).toHaveLength(4);
    for (const w of now) expect(w.filter(m => m === id)).toHaveLength(1);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect((await doc(page)).walls).toEqual(before);
});

/** The number the inspector calls the left gap. The window is 2 m from the west corner, much more from the east one. */
const leftGap = async (page: Page) => {
    const rows = page.locator('sh-inspector sh-number', {hasText: 'Abstand links'});
    return parseFloat((await rows.locator('input').inputValue()).replace(',', '.'));
};

test('the gaps of a window are left and right as they lie on the plan, whichever half of the wall was clicked', async ({page}) => {
    await open(page);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '2d'}));
    const box = await page.evaluate(() => {
        const find = (root: Document | ShadowRoot): Element | null => {
            for (const e of root.querySelectorAll('*')) {
                const x = e.localName === 'sh-plan' ? e : e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        return new Promise<{x: number; y: number}>(done => setTimeout(() => {
            const plan = find(document) as HTMLElement & {setViewport(v: object): void};
            plan.setViewport({x: -2, y: 4, scale: 100});
            const r = plan.getBoundingClientRect();
            done({x: r.x, y: r.y});
        }, 300));
    });
    const y = Object.values((await doc(page)).walls).find(w => w.a.y > 7 && w.b.y > 7)!.a.y;
    const click = (at: number) => page.mouse.click(box.x + 5.6 * 100, box.y + (at - 4) * 100);
    await click(y + 0.12);
    const outside = await leftGap(page);
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await click(y - 0.12);
    const inside = await leftGap(page);
    expect(outside).toBeLessThan(3);
    expect(inside).toBe(outside);
});

test('in 3D it is the side one looks from', async ({page}) => {
    await open(page);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'}));
    await page.waitForTimeout(1200);
    const picked = async () => page.evaluate(() => window.sourhouse.editor.store.selection[0]?.kind);
    const size = page.viewportSize()!;
    search: for (let y = 0.35; y < 0.8; y += 0.04) {
        for (let x = 0.2; x < 0.75; x += 0.05) {
            await page.mouse.click(size.width * x, size.height * y);
            if ((await picked()) === 'opening') break search;
        }
    }
    expect(await picked()).toBe('opening');
    expect(await leftGap(page)).toBeLessThan(3);
});

/** the house of `open` with two partitions, p1 in the middle of the long walls, and a door in it */
async function rooms(page: Page): Promise<void> {
    await open(page);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, levelId = store.levelId;
        store.update('partitions', d => {
            d.walls.p1 = {id: 'p1', levelId, a: {x: 5, y: 0.1825}, b: {x: 5, y: 7.8175}, thickness: 0.115};
            d.walls.p2 = {id: 'p2', levelId, a: {x: 5, y: 4}, b: {x: 9.8175, y: 4}, thickness: 0.115};
            d.openings.d = {id: 'd', wallId: 'p1', kind: 'door', type: 'door', pos: 2, width: 0.9, height: 2.01, sill: 0};
        });
    });
}
const RED = '#aa2222';
/** the walls of the storey: which of their sides are red */
const red = (page: Page) => page.evaluate(RED => {
    const {store} = window.sourhouse.editor;
    return Object.fromEntries(Object.values(store.doc.walls).filter(w => w.levelId === store.levelId)
        .map(w => [w.id, [w.finishLeft?.color === RED ? 'left' : '', w.finishRight?.color === RED ? 'right' : ''].filter(Boolean).join(' ')]));
}, RED);
const take = (page: Page, refs: object[]) => page.evaluate(refs => window.sourhouse.editor.store.select(refs as never), refs);
const firstRow = (page: Page) => page.locator('sh-inspector [data-finish]').first();
async function dye(page: Page, host: string, color = RED): Promise<void> {
    const hex = page.locator(`${host} sh-material-picker .hex`);
    await hex.fill(color);
    await hex.press('Enter');
}
const undo = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.undo());

test('walls caught with a frame on the plan all get the colour, on both sides, while it is pulled and as one step', async ({page}) => {
    await rooms(page);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '2d'}));
    await page.waitForTimeout(400);
    const box = await page.evaluate(() => {
        const plan = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as HTMLElement & {setViewport(v: object): void}, r = plan.getBoundingClientRect();
        plan.setViewport({x: -2, y: -1, scale: 70});
        return {x: r.x, y: r.y};
    });
    const at = (x: number, y: number) => [box.x + (x + 2) * 70, box.y + (y + 1) * 70] as const;
    await page.mouse.move(...at(-0.6, -0.5));
    await page.mouse.down();
    await page.mouse.move(...at(5, 5), {steps: 4});
    await page.mouse.move(...at(10.7, 8.6), {steps: 4});
    await page.mouse.up();
    const before = await doc(page);
    // furniture and the door are in the frame too
    await expect(page.locator('sh-inspector header .title')).toContainText('6 Wände');
    await expect(firstRow(page)).toContainText('Beide Seiten · 6 Wände');
    await firstRow(page).click();
    // the colour well of the browser, pulled: every step of it is on the walls at once
    const well = page.locator('sh-inspector sh-material-picker input[type=color]');
    for (const c of ['#112233', RED]) await well.evaluate((e: HTMLInputElement, c) => { e.value = c; e.dispatchEvent(new Event('input', {bubbles: true})); }, c);
    expect(Object.values(await red(page))).toEqual(Array(6).fill('left right'));
    await page.keyboard.press('Escape');
    await undo(page);
    expect((await doc(page)).walls).toEqual(before.walls);
});

test('one side at a time, and what differs says so', async ({page}) => {
    await rooms(page);
    await select(page, 'wall');
    await page.locator('sh-inspector [data-finish=outside]').click();
    await dye(page, 'sh-inspector');
    await page.keyboard.press('Escape');
    const now = await red(page);
    expect([now.p1, now.p2]).toEqual(['', '']);
    expect(Object.values(now).filter(x => x === 'left' || x === 'right')).toHaveLength(4);
    await expect(page.locator('sh-inspector [data-finish=outside]')).toContainText('4 von 6');
    await expect(page.locator('sh-inspector [data-finish=outside]')).not.toContainText('verschieden');
    // plaster outside, paint inside: neither is shown as if all had it
    await expect(page.locator('sh-inspector [data-finish=both] .what')).toContainText('verschieden');
    await expect(page.locator('sh-inspector [data-finish=both] i')).toHaveClass('mixed');
    await page.locator('sh-inspector [data-finish=both]').click();
    await expect(page.locator('sh-inspector sh-material-picker .hex')).toHaveValue('');
    await expect(page.locator('sh-inspector sh-material-picker [data-material][aria-checked=true]')).toHaveCount(0);
    // opened and closed: nothing has changed
    const before = await doc(page);
    await page.keyboard.press('Escape');
    expect(await doc(page)).toEqual(before);
});

test('of different walls the material one of them has can be chosen for all', async ({page}) => {
    await rooms(page);
    await page.evaluate(() => window.sourhouse.editor.store.update('x', d => {
        d.walls.p1!.finishLeft = d.walls.p1!.finishRight = {material: 'paint', color: '#aa2222'};
        d.walls.p2!.finishLeft = d.walls.p2!.finishRight = {material: 'tiles-ceramic'};
    }));
    await take(page, [{kind: 'wall', id: 'p1'}, {kind: 'wall', id: 'p2'}]);
    await firstRow(page).click();
    await page.locator('sh-inspector sh-material-picker [data-material=paint]').click();
    await page.keyboard.press('Escape');
    const {walls} = await doc(page);
    expect([walls.p1!, walls.p2!].flatMap(w => [w.finishLeft?.material, w.finishRight?.material])).toEqual(Array(4).fill('paint'));
    expect(walls.p1!.finishLeft).toEqual(walls.p2!.finishRight);
});

test('a wall among furniture and doors, and a wall with a room, can be painted', async ({page}) => {
    await rooms(page);
    await take(page, [{kind: 'wall', id: 'p2'}, {kind: 'item', id: 'i0'}, {kind: 'opening', id: 'd'}]);
    await firstRow(page).click();
    await dye(page, 'sh-inspector');
    await page.keyboard.press('Escape');
    expect((await red(page)).p2).toBe('left right');
    await undo(page);
    const west = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.rooms).find(r => r.polygon.every(p => p.x < 5.1))!.id);
    await take(page, [{kind: 'room', id: west}, {kind: 'wall', id: 'p2'}]);
    await expect(firstRow(page)).toContainText('Rund um die Räume · 5 Wände');
    await firstRow(page).click();
    await dye(page, 'sh-inspector');
    await page.keyboard.press('Escape');
    const now = await red(page);
    expect(now.p2).toBe('left right');
    // the partition keeps its colour on the side of the other rooms
    expect(['left', 'right']).toContain(now.p1);
    expect(Object.values(now).filter(Boolean)).toHaveLength(5);
});

test('all rooms: every wall face that looks into them, though a partition meets the long walls in their middle', async ({page}) => {
    await rooms(page);
    await select(page, 'room');
    await firstRow(page).click();
    await dye(page, 'sh-inspector');
    await page.keyboard.press('Escape');
    const now = await red(page);
    expect([now.p1, now.p2]).toEqual(['left right', 'left right']);
    expect(Object.values(now).filter(x => x === 'left' || x === 'right')).toHaveLength(4);
});

test('the material panel and the command palette paint what is selected', async ({page}) => {
    await rooms(page);
    const before = await doc(page);
    await select(page, 'wall');
    await page.locator('sh-tool-rail [data-tool=paint]').click();
    await expect(page.locator('sh-materials-panel [data-for=both]')).toContainText('Beide Seiten · 6 Wände');
    await dye(page, 'sh-materials-panel', '#223344');
    await dye(page, 'sh-materials-panel');
    expect(Object.values(await red(page))).toEqual(Array(6).fill('left right'));
    // a recent colour, one of the row above the materials
    await page.locator('sh-materials-panel [data-recent]').nth(1).click();
    expect(new Set(Object.values(await red(page)))).toEqual(new Set(['']));
    await page.locator('sh-materials-panel header button').click();
    expect((await doc(page)).walls).not.toEqual(before.walls);
    await undo(page);
    expect((await doc(page)).walls).toEqual(before.walls);

    await select(page, 'wall');
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('Wandfarbe');
    await page.keyboard.press('Enter');
    const {walls} = await doc(page);
    for (const w of Object.values(walls).filter(w => ['p1', 'p2'].includes(w.id))) expect([w.finishLeft?.material, w.finishRight?.material]).toEqual(['paint', 'paint']);
    // the first press with the brush lets the selection go
    await expect(page.locator('sh-materials-panel .for')).toHaveCount(1);
    await page.locator('sh-materials-panel [data-act=drop-selection]').click();
    await expect(page.locator('sh-materials-panel .for')).toHaveCount(0);
});

test('faces clicked in 3D are what is painted', async ({page}) => {
    await rooms(page);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '3d', wallView: 'full'}));
    await page.waitForTimeout(1200);
    const size = page.viewportSize()!, sel = () => page.evaluate(() => window.sourhouse.editor.store.selection);
    const found: string[] = [];
    for (let y = 0.3; y < 0.8 && found.length < 2; y += 0.05) for (let x = 0.2; x < 0.75 && found.length < 2; x += 0.05) {
        await page.mouse.click(size.width * x, size.height * y);
        const one = (await sel())[0];
        if (one?.kind !== 'wall' || !one.from || found.some(f => f.startsWith(`${one.id} `))) continue;
        found.push(`${one.id} ${one.from} ${x} ${y}`);
    }
    expect(found).toHaveLength(2);
    const [a, b] = found.map(f => f.split(' '));
    await page.mouse.click(size.width * Number(a![2]), size.height * Number(a![3]));
    await page.keyboard.down('Shift');
    await page.mouse.click(size.width * Number(b![2]), size.height * Number(b![3]));
    await page.keyboard.up('Shift');
    await expect(firstRow(page)).toContainText('Angeklickte Seiten · 2 Wände');
    await firstRow(page).click();
    await dye(page, 'sh-inspector');
    await page.keyboard.press('Escape');
    // of all storeys: what one sees of the whole house may well be a wall further up
    const now = Object.values((await doc(page)).walls).flatMap(w => [w.finishLeft?.color === RED ? [`${w.id} left`] : [], w.finishRight?.color === RED ? [`${w.id} right`] : []].flat());
    expect(now.sort()).toEqual([`${a![0]} ${a![1]}`, `${b![0]} ${b![1]}`].sort());
});

test('what several things share is edited together, kind by kind, and different values stay until one is typed', async ({page}) => {
    await rooms(page);
    await page.evaluate(() => window.sourhouse.editor.store.update('sizes', d => { d.items.i1!.h = 1.2; }));
    await select(page, 'item');
    const before = await doc(page), field = (kind: string, id: string) => page.locator(`sh-inspector [data-kind=${kind}] sh-number[data-field="${id}"] input`);
    const height = field('item', 'height');
    await expect(height).toHaveValue('');
    await expect(height).toHaveAttribute('placeholder', 'verschieden');
    await expect(field('item', 'width')).toHaveValue('0,80');
    // looked at, stepped at, left again: nothing has changed
    await height.focus();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Tab');
    expect(await doc(page)).toEqual(before);
    await height.fill('1,9');
    await height.press('Enter');
    expect(Object.values((await doc(page)).items).map(i => i.h)).toEqual([1.9, 1.9, 1.9]);
    // pulled at its name: live on all, and one step
    const name = page.locator('sh-inspector [data-kind=item] sh-number[data-field=width] .label'), at = (await name.boundingBox())!;
    await page.mouse.move(at.x + 20, at.y + 10);
    await page.mouse.down();
    await page.mouse.move(at.x + 60, at.y + 10, {steps: 5});
    const live = Object.values((await doc(page)).items).map(i => i.w);
    expect(live[0]).toBeGreaterThan(0.85);
    expect(new Set(live).size).toBe(1);
    await page.mouse.up();
    await undo(page);
    expect(Object.values((await doc(page)).items).map(i => i.w)).toEqual([0.8, 0.8, 0.8]);
    await undo(page);
    expect((await doc(page)).items).toEqual(before.items);
});

test('in a mixed selection each row says for whom it is, and a limit is not kept quiet', async ({page}) => {
    await rooms(page);
    await page.evaluate(() => window.sourhouse.editor.store.update('more', d => {
        const o = d.openings.o!;
        d.openings.round = {...o, id: 'round', type: 'window-round', pos: 6.5, width: 0.8, height: 0.8};
        d.openings.o2 = {...o, id: 'o2', wallId: 'p2', pos: 2.4, width: 1};
    }));
    await take(page, [...['o', 'round', 'o2'].map(id => ({kind: 'opening', id})), {kind: 'opening', id: 'd'}, {kind: 'wall', id: 'p1'}, {kind: 'wall', id: 'p2'}]);
    const panel = page.locator('sh-inspector');
    await expect(panel.locator('[data-kind=window] h4')).toHaveText('3 Fenster');
    await expect(panel.locator('[data-kind=wall] h4')).toHaveText('2 Wände');
    // the round one has no shutter
    await expect(panel.locator('[data-kind=window] .row', {hasText: 'Sonnenschutz'})).toContainText('2 von 3');
    await expect(panel.locator('[data-kind=all] .row', {hasText: 'Rahmen'})).toContainText('4 von 6');
    const width = panel.locator('[data-kind=window] sh-number[data-field=window-width] input');
    await width.fill('4,6');
    await width.press('Enter');
    await expect(page.locator('sh-toasts')).toContainText('passt das nicht ganz');
    const {openings} = await doc(page);
    expect(Math.min(...['o', 'round', 'o2'].map(id => openings[id]!.width))).toBeLessThan(4.6);
    expect(openings.d!.width).toBe(0.9);
});

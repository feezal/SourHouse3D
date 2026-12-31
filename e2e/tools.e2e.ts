import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Pt} from '../src/model/types.ts';

// the page's `editor`, as far as the tests need it
interface Win { sourhouse: {editor: {store: {doc: HomeDoc; levelId: string; selection: {kind: string; id: string}[]; undo(): void; update(l: string, f: (d: HomeDoc) => void): void}; tool: {id: string}; set(p: object): void; setTool(id: string, o?: unknown): void}} }

async function open(page: Page): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => (window as unknown as Win).sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({layout: '2d'}));
    await page.waitForTimeout(150);
    // the plan keeps its middle when it gets the whole width, a frame later: only then is its place known
    await page.evaluate(() => new Promise<void>(done => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))); }));
    await page.evaluate(() => {
        const find = (root: Document | ShadowRoot): Element | null => {
            for (const e of root.querySelectorAll('*')) {
                if (e.localName === 'sh-plan') return e;
                const x = e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        const plan = find(document) as HTMLElement & {setViewport(v: object): void};
        // 60 px a metre, the origin at 120/120 of the view
        plan.setViewport({x: -2, y: -2, scale: 60});
        Object.assign(window, {plan});
        // until the shell has its keyboard
        const editor = (window as unknown as {sourhouse: {editor: {actions: Map<string, unknown>; tool: {key?(e: KeyboardEvent): boolean}}}}).sourhouse.editor;
        if (!editor.actions.has('help.shortcuts')) window.addEventListener('keydown', e => !e.defaultPrevented && editor.tool.key?.(e));
    });
}
const doc = (page: Page) => page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.doc);
const walls = async (page: Page) => Object.values((await doc(page)).walls);
const tool = (page: Page, id: string, options?: unknown) => page.evaluate(([i, o]) => (window as unknown as Win).sourhouse.editor.setTool(i as string, o), [id, options]);
/** where a point of the plan is on the screen, once the view has come to rest */
const to = (page: Page, x: number, y: number) => page.evaluate(async p => {
    const {plan} = window as unknown as {plan: {clientOf(p: Pt): Pt}};
    let was = plan.clientOf(p), rest = 0;
    while (rest < 3) {
        await new Promise(requestAnimationFrame);
        const now = plan.clientOf(p);
        rest = Math.hypot(now.x - was.x, now.y - was.y) < 0.01 ? rest + 1 : 0;
        was = now;
    }
    return {x: was.x, y: was.y};
}, {x, y});
async function move(page: Page, x: number, y: number): Promise<void> {
    const p = await to(page, x, y);
    await page.mouse.move(p.x, p.y, {steps: 3});
}
async function click(page: Page, x: number, y: number): Promise<void> {
    await move(page, x, y);
    await page.mouse.down();
    await page.mouse.up();
}
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> {
    await move(page, ...a);
    await page.mouse.down();
    await move(page, ...b);
    await page.mouse.up();
}
/** clear width and depth of a rectangular house */
async function clear(page: Page): Promise<[number, number]> {
    const w = await walls(page), t = w[0]!.thickness;
    const xs = w.flatMap(x => [x.a.x, x.b.x]), ys = w.flatMap(x => [x.a.y, x.b.y]);
    return [Math.max(...xs) - Math.min(...xs) - t, Math.max(...ys) - Math.min(...ys) - t];
}
const length = (w: {a: Pt; b: Pt}) => Math.hypot(w.a.x - w.b.x, w.a.y - w.b.y);

test('a house by keyboard: every length exact, the loop closes', async ({page}) => {
    await open(page);
    await tool(page, 'wall');
    // the middle of the wall is drawn, so the numbers are axis lengths
    await page.keyboard.press('x');
    await click(page, 0, 0);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.type('8,365');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('6m20');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type('8,0+0,365');
    await page.keyboard.press('Enter');
    await click(page, 0.02, 0.03);
    const w = await walls(page);
    expect(w.map(x => Number(length(x).toFixed(4)))).toEqual([8.365, 6.2, 8.365, 6.2]);
    expect(w[3]!.b).toEqual(w[0]!.a);
    // the chain has ended: nothing hangs on the pointer
    await move(page, 4, 3);
    expect(await walls(page)).toHaveLength(4);
});

test('inside lengths: the clear measure is the typed one, the wall grows outwards', async ({page}) => {
    await open(page);
    await tool(page, 'wall', {thickness: 0.365});
    await click(page, 0, 0);
    for (const [key, n] of [['ArrowRight', '5'], ['ArrowDown', '4'], ['ArrowLeft', '5']] as const) {
        await page.keyboard.press(key);
        await page.keyboard.type(n);
        await page.keyboard.press('Enter');
    }
    await click(page, 0, 0);
    expect((await walls(page)).map(x => Number(length(x).toFixed(4)))).toEqual([5.365, 4.365, 5.365, 4.365]);
});

test('a room: 4,2 Tab 3,8 Enter is its clear size', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await click(page, 0, 0);
    await move(page, 1, 1);
    await page.keyboard.type('4,2');
    await page.keyboard.press('Tab');
    await page.keyboard.type('3,8');
    await page.keyboard.press('Enter');
    const [cw, cd] = await clear(page);
    expect(cw).toBeCloseTo(4.2, 4);
    expect(cd).toBeCloseTo(3.8, 4);
    // one step
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.undo());
    expect(await walls(page)).toHaveLength(0);
});

test('click a measure and type: the opposite wall comes along', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await drag(page, [0, 0], [5, 4]);
    expect(await walls(page)).toHaveLength(4);
    await tool(page, 'select');
    const top = (await walls(page)).find(w => Math.abs(w.a.y - w.b.y) < 1e-6 && w.a.y < 1)!;
    await click(page, 1.2, top.a.y);
    const label = page.locator('sh-plan .o-button').first();
    await label.click();
    await page.keyboard.type('6,5');
    await page.keyboard.press('Enter');
    const w = await walls(page);
    expect(w).toHaveLength(4);
    expect(new Set(w.map(x => length(x).toFixed(3))).size).toBe(2);
    expect((await clear(page)).some(n => Math.abs(n - 6.5) < 1e-3)).toBe(true);
});

test('drag a wall, then correct the way by typing', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await drag(page, [0, 0], [5, 4]);
    await tool(page, 'select');
    const right = (await walls(page)).find(w => Math.abs(w.a.x - w.b.x) < 1e-6 && w.a.x > 3)!;
    await drag(page, [right.a.x, 1.3], [right.a.x + 0.7, 1.3]);
    const width = async () => (await clear(page))[0];
    expect(await width()).toBeCloseTo(5.7, 3);
    // the box went with the drag, the possibility is said
    await expect(page.locator('sh-plan sh-hud .box')).toHaveCount(0);
    await expect(page.locator('sh-status-bar #hint')).toContainText('korrigieren');
    // the first number is the clear width, as one measures it
    await page.keyboard.type('6,25');
    await page.keyboard.press('Enter');
    expect(await width()).toBeCloseTo(6.25, 4);
    // still one step
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.undo());
    expect(await width()).toBeCloseTo(5, 4);
});

test('a door at a typed distance, furniture with its back to the wall', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await drag(page, [0, 0], [5, 4]);
    await tool(page, 'opening', {type: 'door'});
    await move(page, 2, -0.1);
    await page.keyboard.type('0,75');
    await page.keyboard.press('Enter');
    const d1 = await doc(page), door = Object.values(d1.openings)[0]!, wall = d1.walls[door.wallId]!;
    const s = {x: (wall.b.x - wall.a.x) / length(wall), y: (wall.b.y - wall.a.y) / length(wall)};
    const edges = [door.pos - door.width / 2, door.pos + door.width / 2].map(p => wall.a.x + s.x * p);
    expect([Math.min(...edges), 5 - Math.max(...edges)].some(x => Math.abs(x - 0.75) < 1e-3)).toBe(true);
    const type = await page.evaluate(async () => {
        const m = await import(/* @vite-ignore */ '/src/catalog/index.ts' as string) as {allItemTypes(): {id: string; snapBack?: boolean; mount: string}[]};
        return m.allItemTypes().find(x => x.snapBack && x.mount === 'floor')?.id;
    });
    test.skip(!type, 'no furniture in the catalogue yet');
    await tool(page, 'item', {type});
    await move(page, 2.5, 2);
    await click(page, 2.5, 3.6);
    const item = Object.values((await doc(page)).items)[0]!;
    expect(item.rotation).toBe(180);
    expect(item.y + item.d / 2).toBeCloseTo(4, 3);
});

test('a frame selects, Alt+drag copies, arrows nudge', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await drag(page, [0, 0], [5, 4]);
    await tool(page, 'select');
    await drag(page, [-1, -1], [6, 5]);
    const count = () => page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.selection.length);
    expect(await count()).toBe(4);
    const before = (await walls(page))[0]!.a;
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+ArrowDown');
    const after = (await walls(page))[0]!.a;
    expect(after.x - before.x).toBeCloseTo(0.01, 6);
    expect(after.y - before.y).toBeCloseTo(0.1, 6);
});

const box = (ps: Pt[]) => {
    const xs = ps.map(p => p.x), ys = ps.map(p => p.y);
    return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
};
const theRoof = async (page: Page) => Object.values((await doc(page)).roofs)[0]!;
/** the middle of a handle in the 3D view, on the page */
const handle3d = (page: Page, shape: string, i = 0) => page.evaluate(([s, n]) => {
    const find = (root: Document | ShadowRoot): Element | null => {
        for (const e of root.querySelectorAll('*')) {
            if (e.localName === 'sh-view3d') return e;
            const x = e.shadowRoot && find(e.shadowRoot);
            if (x) return x;
        }
        return null;
    };
    const r = find(document)!.shadowRoot!.querySelectorAll(`svg.overlay .handle.${s}`)[n as number]!.getBoundingClientRect();
    return {x: r.x + r.width / 2, y: r.y + r.height / 2};
}, [shape, i]);

test('a house in one drag, exact by typing, then pulled at its side', async ({page}) => {
    await open(page);
    await tool(page, 'house');
    await move(page, 0, 0);
    await page.mouse.down();
    await move(page, 8, 6);
    for (const v of ['10', '8,5', '3,55']) {
        await page.keyboard.type(v);
        await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.mouse.up();
    let r = await theRoof(page), d = await doc(page);
    expect(box(r.footprint)).toEqual([expect.closeTo(10, 4), expect.closeTo(8.5, 4)]);
    expect(d.levels).toHaveLength(2);
    expect(Object.keys(d.walls)).toHaveLength(8);
    expect(r.eave).toBeCloseTo(0.8, 4);
    // its right side: walls of both storeys and the roof go along, and the number typed is the length of the house
    await drag(page, [10, 4.25], [10.8, 4.25]);
    await page.keyboard.type('11,25');
    await page.keyboard.press('Enter');
    r = await theRoof(page);
    d = await doc(page);
    expect(box(r.footprint)[0]).toBeCloseTo(11.25, 4);
    for (const l of d.levels) {
        const w = Object.values(d.walls).filter(x => x.levelId === l.id), t = w[0]!.thickness;
        expect(box(w.flatMap(x => [x.a, x.b]))[0]! + t).toBeCloseTo(11.25, 4);
    }
});

test('in 3D: a house by mouse and numbers, eaves up a storey', async ({page}) => {
    await open(page);
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({layout: '3d'}));
    await page.waitForTimeout(400);
    await tool(page, 'house');
    await page.mouse.move(520, 560);
    await page.mouse.down();
    await page.mouse.move(760, 640, {steps: 4});
    await page.keyboard.type('9');
    await page.keyboard.press('Tab');
    await page.keyboard.type('7');
    await page.keyboard.press('Enter');
    await page.mouse.up();
    expect(box((await theRoof(page)).footprint)).toEqual([expect.closeTo(9, 4), expect.closeTo(7, 4)]);
    // the camera steps back
    await page.waitForTimeout(1500);
    const h = await handle3d(page, 'height', 0);
    await page.mouse.move(h.x, h.y);
    await page.mouse.down();
    await page.mouse.move(h.x, h.y - 40, {steps: 4});
    await page.mouse.up();
    await page.keyboard.type('6,3');
    await page.keyboard.press('Enter');
    const d = await doc(page);
    expect(d.levels).toHaveLength(3);
    expect((await theRoof(page)).eave).toBeCloseTo(0.8, 4);
    expect(Object.keys(d.walls)).toHaveLength(12);
});

test('in 3D: walls with exact lengths', async ({page}) => {
    await open(page);
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({layout: '3d'}));
    await page.waitForTimeout(400);
    await tool(page, 'wall');
    await page.keyboard.press('x');
    await page.mouse.move(500, 520);
    await page.mouse.down();
    await page.mouse.up();
    for (const [k, v] of [['ArrowRight', '5'], ['ArrowDown', '3,75']] as const) {
        await page.mouse.move(700, 600, {steps: 2});
        await page.keyboard.press(k);
        await page.keyboard.type(v);
        await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Escape');
    expect((await walls(page)).map(length).map(l => l.toFixed(4))).toEqual(['5.0000', '3.7500']);
});

test('outside and on the roof: terrace, fence, dormer, dimension, split', async ({page}) => {
    await open(page);
    await tool(page, 'house');
    await drag(page, [0, 0], [10, 8]);
    // the plan went close to the new house: room for the garden
    await to(page, 0, 0);
    await page.evaluate(() => (window as unknown as {plan: {setViewport(v: object): void}}).plan.setViewport({x: -2, y: -2, scale: 60}));
    await tool(page, 'barrier', {kind: 'fence'});
    await click(page, 0, 10);
    for (const [k, v] of [['ArrowRight', '5'], ['ArrowUp', '1,25']] as const) {
        await page.keyboard.press(k);
        await page.keyboard.type(v);
        await page.keyboard.press('Enter');
    }
    await page.keyboard.press('Enter');
    await tool(page, 'zone', {kind: 'deck'});
    await drag(page, [11, 1], [14, 4]);
    await tool(page, 'dormer', {kind: 'gable'});
    await click(page, 5.05, 1.5);
    await tool(page, 'measure');
    await click(page, 0, 0);
    await click(page, 10, 0);
    await click(page, 5, -1);
    await tool(page, 'split');
    await move(page, 7, 7.8);
    await page.keyboard.type('3');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const d = await doc(page), fence = Object.values(d.barriers)[0]!.points;
    expect(Math.hypot(fence[1]!.x - fence[0]!.x, fence[1]!.y - fence[0]!.y)).toBeCloseTo(5, 4);
    expect(Math.hypot(fence[2]!.x - fence[1]!.x, fence[2]!.y - fence[1]!.y)).toBeCloseTo(1.25, 4);
    expect(box(Object.values(d.zones)[0]!.polygon)).toEqual([expect.closeTo(3, 4), expect.closeTo(3, 4)]);
    // caught by the middle of the slope
    expect(Object.values(d.dormers)[0]!.along).toBeCloseTo(5, 4);
    const m = Object.values(d.dimensions)[0]!;
    expect(Math.hypot(m.a.x - m.b.x, m.a.y - m.b.y)).toBeCloseTo(10, 4);
    // three metres from the left inner corner, whichever way the wall was drawn
    const low = Object.values(d.walls).filter(w => w.levelId === d.levels[0]!.id && Math.abs(w.a.y - w.b.y) < 1e-6 && w.a.y > 4);
    expect(low).toHaveLength(2);
    const cut = low.flatMap(w => [w.a.x, w.b.x]).toSorted((a, b) => a - b)[1]!;
    expect(cut - low[0]!.thickness).toBeCloseTo(3, 4);
});

test('the 3D view opens for the stair after the house', async ({page}) => {
    await open(page);
    const levels = () => page.evaluate(() => (window as unknown as {sourhouse: {editor: {settings: {levels: string}}}}).sourhouse.editor.settings.levels);
    await tool(page, 'house');
    await drag(page, [0, 0], [10, 8]);
    expect(await levels()).toBe('all');
    await page.keyboard.press('t');
    expect(await levels()).toBe('current');
});

test('after a reload the 3D view still follows the tools; what was chosen by hand holds for this visit', async ({page}) => {
    await open(page);
    const levels = () => page.evaluate(() => (window as unknown as {sourhouse: {editor: {settings: {levels: string}}}}).sourhouse.editor.settings.levels);
    const reload = async () => {
        await page.reload();
        await page.waitForFunction(() => (window as unknown as Win).sourhouse && document.querySelector('sh-app'));
    };
    await tool(page, 'house');
    await drag(page, [0, 0], [10, 8]);
    expect(await levels()).toBe('all');
    await reload();
    await tool(page, 'roof');
    expect(await levels()).toBe('all');
    await page.keyboard.press('w');
    expect(await levels()).toBe('current');

    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({levels: 'all'}));
    await tool(page, 'roof');
    await page.keyboard.press('w');
    expect(await levels()).toBe('all');
    await reload();
    expect(await levels()).toBe('all');
    await page.keyboard.press('w');
    expect(await levels()).toBe('current');
});

test('Alt moves this one wall and leaves a house; the numbers go with the drag', async ({page}) => {
    await open(page);
    await tool(page, 'house');
    await drag(page, [0, 0], [10, 8]);
    await tool(page, 'select');
    const before = await doc(page), ground = before.levels[0]!.id;
    const right = Object.values(before.walls).find(w => w.levelId === ground && Math.abs(w.a.x - w.b.x) < 1e-6 && w.a.x > 5)!;
    await move(page, right.a.x, 3);
    await page.keyboard.down('Alt');
    await page.mouse.down();
    await move(page, right.a.x + 1, 3);
    const hud = page.locator('sh-plan sh-hud');
    await expect(hud).toContainText('nur diese Wand');
    await page.mouse.up();
    await expect(hud).not.toContainText('nur diese Wand');
    await page.keyboard.up('Alt');
    const after = await doc(page), mine = Object.values(after.walls).filter(w => w.levelId === ground);
    expect(mine).toHaveLength(4);
    const ends = mine.flatMap(w => [w.a, w.b]).map(p => `${p.x.toFixed(4)} ${p.y.toFixed(4)}`);
    expect(new Set(ends).size).toBe(4);
    expect(after.roofs).toEqual(before.roofs);
    expect(Math.max(...mine.map(w => w.a.x)) - right.a.x).toBeCloseTo(1, 1);
});

test('a number that is pulled at moves the thing; the one number of a small thing takes both sides', async ({page}) => {
    await open(page);
    await tool(page, 'room');
    await drag(page, [0, 0], [5, 4]);
    await tool(page, 'select');
    const right = (await walls(page)).find(w => Math.abs(w.a.x - w.b.x) < 1e-6 && w.a.x > 3)!;
    await click(page, right.a.x, 1.3);
    const metre = (await to(page, 1, 0)).x - (await to(page, 0, 0)).x;
    const b = (await page.locator('sh-plan .o-button').first().boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + metre, b.y + b.height / 2, {steps: 4});
    await page.mouse.up();
    expect((await clear(page))[0]).toBeCloseTo(6, 1);

    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.update('t', d => {
        d.items.i = {id: 'i', levelId: d.levels[0]!.id, type: 'bookcase-modular', x: 2.5, y: 2, elevation: 0, rotation: 0, w: 0.8, d: 0.28, h: 2.02};
    }));
    await click(page, 2.5, 2);
    await page.locator('sh-plan .o-button', {hasText: '×'}).click();
    await page.keyboard.type('1,2');
    await page.keyboard.press('Tab');
    await page.keyboard.type('0,4');
    await page.keyboard.press('Enter');
    expect((await doc(page)).items.i).toMatchObject({w: 1.2, d: 0.4});
});

test('opening the furniture puts down what was in hand', async ({page}) => {
    await open(page);
    await tool(page, 'house');
    await move(page, 4, 4);
    await expect(page.locator('sh-plan sh-hud .box')).toHaveCount(0);
    await drag(page, [0, 0], [10, 8]);
    await tool(page, 'stair');
    await move(page, 5, 4);
    await expect.poll(async () => Object.keys((await doc(page)).stairs).length).toBe(1);
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    await expect(page.locator('sh-catalog-panel')).toBeVisible();
    expect(Object.keys((await doc(page)).stairs)).toHaveLength(0);
    await expect(page.locator('sh-plan sh-hud .box')).toHaveCount(0);
});

test('a porch begun a good step beside the house shares its wall; a free block says how far off it stands', async ({page}) => {
    await open(page);
    await page.evaluate(() => (window as unknown as {plan: {setViewport(v: object): void}}).plan.setViewport({x: -6, y: -6, scale: 25}));
    await tool(page, 'house');
    await move(page, 0, 0);
    await page.mouse.down();
    await move(page, 8, 6);
    for (const v of ['11,49', '9,24']) {
        await page.keyboard.type(v);
        await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    await page.mouse.up();
    const before = Object.keys((await doc(page)).walls).length, bottom = Math.max(...(await theRoof(page)).footprint.map(p => p.y));
    await tool(page, 'house');
    await move(page, 2.5, bottom + 0.61);
    await page.mouse.down();
    await move(page, 5.7, bottom + 2.2);
    for (const v of ['4', '2,5']) {
        await page.keyboard.type(v);
        await page.keyboard.press('Tab');
    }
    await expect(page.locator('sh-hud').first()).toContainText(/angedockt|docked/);
    await page.keyboard.press('Enter');
    await page.mouse.up();
    expect(Object.keys((await doc(page)).walls)).toHaveLength(before + 3);
    // a good way off it stays free, and the gap can be read and typed
    await tool(page, 'house');
    await move(page, 8, bottom + 1.6);
    await page.mouse.down();
    await move(page, 10.5, bottom + 4);
    await expect(page.locator('sh-hud').first()).toContainText(/Abstand zum Haus|Gap to the house/);
    await page.mouse.up();
    expect(Object.keys((await doc(page)).walls)).toHaveLength(before + 7);
});

test('a floor material goes to the room under the stair, and the plan shows the floors while it is in hand', async ({page}) => {
    await open(page);
    await page.evaluate(() => (window as unknown as {plan: {setViewport(v: object): void}}).plan.setViewport({x: -3, y: -3, scale: 45}));
    await tool(page, 'house');
    await move(page, 0, 0);
    await page.mouse.down();
    await move(page, 8, 6);
    await page.mouse.up();
    await tool(page, 'stair', {preset: 'straight'});
    await click(page, 4, 5);
    const stair = Object.values((await doc(page)).stairs)[0]!, a = stair.rotation * Math.PI / 180;
    await tool(page, 'paint', {finish: {material: 'laminate'}});
    // a metre up from its first step
    await move(page, stair.x + Math.sin(a), stair.y - Math.cos(a));
    await expect(page.locator('sh-hud').first()).toContainText(/Alt: (Treppe|stair)/);
    await expect(page.locator('sh-plan .hover path')).toHaveCount(1);
    await page.mouse.down();
    await page.mouse.up();
    const d = await doc(page);
    expect(Object.values(d.rooms).some(r => r.floor.material === 'laminate')).toBe(true);
    expect(d.stairs[stair.id]!.treads).toEqual(stair.treads);
});

test('what is small on the screen is moved by its middle, and its handles do not jump', async ({page}) => {
    await open(page);
    await page.evaluate(() => {
        const {editor} = (window as unknown as Win).sourhouse, level = editor.store.levelId;
        editor.store.update('small things', d => {
            const on = {levelId: level};
            Object.assign(d.walls, {
                long: {id: 'long', ...on, a: {x: 0, y: 0}, b: {x: 8, y: 0}, thickness: 0.115},
                short: {id: 'short', ...on, a: {x: 0, y: 2}, b: {x: 0.5, y: 2}, thickness: 0.115},
            });
            Object.assign(d.openings, {door: {id: 'door', wallId: 'long', kind: 'door', type: 'door', pos: 2, width: 0.6, height: 2, sill: 0}});
            Object.assign(d.items, {shelf: {id: 'shelf', ...on, type: 'bookcase-modular', x: 3, y: 3, elevation: 0, rotation: 30, w: 0.6, d: 0.28, h: 2}});
            Object.assign(d.zones, {zone: {
                id: 'zone', ...on, kind: 'paving', height: 0.01, finish: {material: 'paving-concrete'},
                polygon: [{x: 0, y: 5}, {x: 0.4, y: 5}, {x: 0.4, y: 5.4}, {x: 0, y: 5.4}],
            }});
            Object.assign(d.barriers, {fence: {id: 'fence', ...on, kind: 'fence', points: [{x: 8, y: 6}, {x: 8.5, y: 6}], height: 1, elevation: 0}});
        });
    });
    await tool(page, 'select');
    await page.evaluate(() => (window as unknown as {plan: {setViewport(v: object): void}}).plan.setViewport({x: -2, y: -2, scale: 40}));
    const things = [['walls', 'wall', 'short', 0.25, 2], ['openings', 'opening', 'door', 2, 0], ['items', 'item', 'shelf', 3, 3], ['zones', 'zone', 'zone', 0.2, 5.2], ['barriers', 'barrier', 'fence', 8.25, 6]] as const;
    /** what of it is no place: lengths of its sides and its own sizes */
    const size = (o: unknown): number[] => {
        const x = o as {a?: Pt; b?: Pt; w?: number; d?: number; width?: number; polygon?: Pt[]; points?: Pt[]}, pts = x.polygon ?? x.points ?? (x.a && x.b ? [x.a, x.b] : []);
        return [x.w ?? 0, x.d ?? 0, x.width ?? 0, ...pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i]!.x, p.y - pts[i]!.y))];
    };
    const take = async (kind: string, id: string) => {
        await page.evaluate(r => (window as unknown as {sourhouse: {editor: {store: {select(s: object[]): void}}}}).sourhouse.editor.store.select([r]), {kind, id});
        await page.waitForTimeout(100);
    };
    for (const [map, kind, id, x, y] of things) {
        await take(kind, id);
        const get = async () => (await doc(page))[map][id], before = await get();
        await drag(page, [x + 0.07, y + 0.05], [x + 1.07, y + 1.05]);
        const moved = await get();
        expect(moved, id).not.toEqual(before);
        size(moved).forEach((v, i) => expect(v, `${id} keeps its size`).toBeCloseTo(size(before)[i]!, 4));
        await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.undo());
        // a handle taken beside its middle and pulled by a few pixels, without snapping: it changes by that and no more
        await take(kind, id);
        const grip = await page.evaluate(() => {
            const {plan} = window as unknown as {plan: {renderRoot: ShadowRoot}}, h = plan.renderRoot.querySelector('.o-handle')!.getBoundingClientRect();
            return {x: h.x + h.width / 2, y: h.y + h.height / 2};
        });
        await page.keyboard.down('Control');
        await page.mouse.move(grip.x + 3, grip.y + 2);
        await page.mouse.down();
        await page.mouse.move(grip.x + 6, grip.y + 5, {steps: 2});
        await page.mouse.move(grip.x + 8, grip.y + 5);
        const pulled = await get();
        size(pulled).forEach((v, i) => expect(Math.abs(v - size(before)[i]!), `${id} does not jump`).toBeLessThan(0.3));
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await page.keyboard.up('Control');
    }
});

test('a roof window is moved by its middle and keeps its width', async ({page}) => {
    await open(page);
    await tool(page, 'house');
    await drag(page, [0, 0], [10, 8]);
    await page.evaluate(() => {
        const {editor} = (window as unknown as Win).sourhouse;
        (editor.store as unknown as {setLevel(id: string): void}).setLevel(Object.values(editor.store.doc.roofs)[0]!.levelId);
    });
    await tool(page, 'roofwindow');
    await page.evaluate(() => (window as unknown as {plan: {setViewport(v: object): void}}).plan.setViewport({x: -3, y: -3, scale: 36}));
    await click(page, 3, 6.6);
    const win = async () => Object.values((await doc(page)).roofWindows)[0]!, before = await win();
    expect(before.id).toMatch(/^roofWindow-/);
    const c = await page.evaluate(() => {
        const o = (window as unknown as {sourhouse: {editor: {tool: {subject(): {outline: Pt[]}}}}}).sourhouse.editor.tool.subject().outline;
        return {x: (o[0]!.x + o[2]!.x) / 2, y: (o[0]!.y + o[2]!.y) / 2};
    });
    await drag(page, [c.x + 0.08, c.y + 0.08], [c.x + 1, c.y + 0.08]);
    const after = await win();
    expect(Math.abs(after.along - before.along)).toBeGreaterThan(0.6);
    expect(after).toMatchObject({width: before.width, height: before.height});
});

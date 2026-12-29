import {expect, test, type Page} from '@playwright/test';

// The locked building: furniture can be arranged, walls and stairs stay out of the way, in the plan, in 3D and on a phone.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor, {store} = editor; ${fn} })()`) as Promise<T>;
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (!SHOTS) return;
    // the light and the shadows settle first
    await page.waitForTimeout(1500);
    await page.screenshot({path: `${SHOTS}/${name}.png`});
};
const BUILT = "JSON.stringify([store.doc.levels, store.doc.walls, store.doc.openings, store.doc.rooms, store.doc.roofs, store.doc.stairs, store.doc.zones, store.doc.barriers])";

async function start(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => {
        if (sessionStorage.getItem('sh.e2e')) return;
        localStorage.clear();
        localStorage.setItem('sh.lang', 'de');
        sessionStorage.setItem('sh.e2e', '1');
    });
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    // a phone begins with the conversation, over the plan
    const plan = page.locator('nav [data-tab="2d"]');
    if (await plan.isVisible()) await plan.click();
    if (await ed<number>(page, 'return Object.keys(store.doc.walls).length') === 0) await page.locator('sh-welcome #demo').click();
    await expect.poll(() => ed<number>(page, 'return Object.keys(store.doc.walls).length')).toBeGreaterThan(3);
    await ed(page, "editor.setTool('select'); store.select([])");
    return errors;
}
interface Spot { x: number; y: number; id: string }
/** A place in a view where the pointer meets what is asked for, with some room around it. `what`: of the pointer `q`. */
const spot = (page: Page, view: 'sh-plan' | 'sh-view3d', what: string, near = 3): Promise<Spot> => page.evaluate(([view, what, near]) => {
    const {editor} = window.sourhouse as never as {editor: {store: {doc: never}}}, el = document.querySelector('sh-app')!.shadowRoot!.querySelector(view!)! as HTMLElement & {at(e: MouseEvent): unknown};
    const r = el.getBoundingClientRect(), good = new Function('q', 'doc', `return ${what}`) as (q: unknown, doc: unknown) => string | null | undefined;
    const see = (x: number, y: number) => good(el.at(new PointerEvent('pointermove', {clientX: x, clientY: y, pointerType: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse'})), editor.store.doc);
    for (let y = r.top + 70; y < r.bottom - 70; y += near + 3) for (let x = r.left + 80; x < r.right - 80; x += near + 3) {
        const id = see(x, y);
        if (id && [[near, 0], [-near, 0], [0, near], [0, -near]].every(([a, b]) => see(x + a!, y + b!) === id)) return {x, y, id};
    }
    throw new Error(`nowhere in ${view}: ${what}`);
}, [view, what, near] as const);
const WALL = "!q.handle && !q.hit && q.held?.kind === 'wall' ? q.held.id : null", SEAT = "!q.handle && q.hit?.kind === 'item' && doc.items[q.hit.id].elevation < 0.1 && doc.items[q.hit.id].w > 0.5 && !q.hit.locked ? q.hit.id : null";
const lock = (page: Page) => page.locator('sh-level-bar .lock');
const chosen = (page: Page) => ed<string[]>(page, 'return store.selection.map(r => r.id)');

for (const view of ['sh-plan', 'sh-view3d'] as const) {
    test(`${view}: walls are out of the way, furniture is not`, async ({page}) => {
        const errors = await start(page);
        await ed(page, `editor.set({layout: '${view === 'sh-plan' ? '2d' : '3d'}'})`);
        await page.waitForTimeout(800);
        await lock(page).click();
        await expect(lock(page)).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('sh-toasts')).toContainText('Gebäude gesperrt');
        await shot(page, `${view}-locked`);
        const was = await ed(page, `return ${BUILT}`), wall = await spot(page, view, WALL);

        // no light, no selection, no drag
        await page.mouse.move(wall.x, wall.y);
        await page.waitForTimeout(100);
        expect(await ed(page, 'return store.hover')).toBeNull();
        await page.mouse.click(wall.x, wall.y);
        expect(await chosen(page)).toEqual([]);
        await page.mouse.move(wall.x, wall.y);
        await page.mouse.down();
        await page.mouse.move(wall.x + 40, wall.y + 40, {steps: 5});
        await page.mouse.up();
        expect(await ed(page, `return ${BUILT}`)).toBe(was);
        expect(await ed(page, "return store.selection.every(r => r.kind === 'item' || r.kind === 'dimension')")).toBe(true);
        await ed(page, 'store.select([])');
        await page.waitForTimeout(600);

        // furniture as ever
        const piece = await spot(page, view, SEAT), at = () => ed<{x: number; y: number}>(page, `const i = store.doc.items['${piece.id}']; return {x: i.x, y: i.y}`), from = await at();
        await page.mouse.click(piece.x, piece.y);
        await expect.poll(() => chosen(page)).toEqual([piece.id]);
        await page.waitForTimeout(500);
        const grip = await spot(page, view, `!q.handle && q.hit?.id === '${piece.id}' ? q.hit.id : null`);
        await page.mouse.move(grip.x, grip.y);
        await page.mouse.down();
        await page.mouse.move(grip.x + 30, grip.y + 22, {steps: 6});
        await page.mouse.up();
        expect(await at()).not.toEqual(from);
        expect(await ed(page, `return ${BUILT}`)).toBe(was);
        await page.keyboard.press('Control+z');
        expect(await at()).toEqual(from);
        expect(await ed(page, 'return editor.locked')).toBe(true);
        expect(errors).toEqual([]);
    });
}

test('a new piece still finds the wall, a frame catches furniture only', async ({page}) => {
    await start(page);
    await ed(page, "editor.set({layout: '2d'}); editor.run('building.lock')");
    await page.waitForTimeout(600);
    const near = await ed<{x: number; y: number}>(page, `const w = Object.values(store.doc.walls).filter(w => w.levelId === store.levelId).sort((a, b) => Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y) - Math.hypot(a.b.x - a.a.x, a.b.y - a.a.y))[0];
        editor.setTool('item', {type: 'bookcase'}); const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), n = {x: (w.b.y - w.a.y) / l, y: -(w.b.x - w.a.x) / l}, k = w.thickness / 2 + 0.25;
        const p = s => ({x: w.a.x + (w.b.x - w.a.x) * 0.5 + n.x * k * s, y: w.a.y + (w.b.y - w.a.y) * 0.5 + n.y * k * s}), plan = document.querySelector('sh-app').shadowRoot.querySelector('sh-plan'); return plan.clientOf(p(1));`);
    await page.mouse.move(near.x, near.y, {steps: 3});
    expect(await ed(page, 'return editor.tool.id')).toBe('item');
    await page.mouse.click(near.x, near.y);
    // it stands with its back at the wall: its distance there is nothing
    await expect.poll(() => ed<number>(page, "return Object.values(store.doc.items).filter(i => i.type === 'bookcase').length")).toBeGreaterThan(0);
    expect(await ed(page, "const b = Object.values(store.doc.items).at(-1); return Object.values(store.doc.walls).some(w => { const l = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), d = Math.abs((b.x - w.a.x) * (w.b.y - w.a.y) - (b.y - w.a.y) * (w.b.x - w.a.x)) / l; return Math.abs(d - w.thickness / 2 - b.d / 2) < 0.002 || Math.abs(d - w.thickness / 2 - b.w / 2) < 0.002; })")).toBe(true);
    await ed(page, "editor.setTool('select'); store.select([])");
    const box = (await page.locator('sh-plan').boundingBox())!;
    await page.mouse.move(box.x + 70, box.y + 70);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 90, box.y + box.height - 60, {steps: 4});
    await page.mouse.up();
    const kinds = await ed<string[]>(page, 'return [...new Set(store.selection.map(r => r.kind))]');
    expect(kinds).toContain('item');
    expect(kinds.filter(k => k !== 'item' && k !== 'dimension')).toEqual([]);
});

test('it survives a reload, and a tool for walls ends it', async ({page}) => {
    await start(page);
    await page.keyboard.press('Control+Shift+L');
    await expect(lock(page)).toHaveAttribute('aria-pressed', 'true');
    await ed(page, "editor.set({theme: 'dark'})");
    await shot(page, 'overview-dark');
    // the example is kept once something of it was changed
    await ed(page, "store.update('x', d => { Object.values(d.items)[0].name = 'Meins'; })");
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(lock(page)).toHaveAttribute('aria-pressed', 'true');

    // selected from elsewhere: the panel as ever, no handle in the views, and Delete asks
    const wall = await ed<string>(page, "const w = Object.values(store.doc.walls).find(w => w.levelId === store.levelId); store.select([{kind: 'wall', id: w.id}]); return w.id;");
    await expect(page.locator('sh-inspector sh-number').first()).toBeVisible();
    expect(await ed(page, "return editor.tool.overlay().some(s => s.type === 'handle')")).toBe(false);
    await shot(page, 'wall-dark');
    await page.keyboard.press('Delete');
    await expect(page.locator('sh-toasts')).toContainText('Das Gebäude ist gesperrt.');
    await page.locator('sh-toasts').getByRole('button', {name: 'Entsperren'}).click();
    expect(await ed(page, `return [editor.locked, '${wall}' in store.doc.walls]`)).toEqual([false, true]);

    await page.keyboard.press('Control+Shift+L');
    await page.locator('sh-tool-rail [data-tool=wall]').click();
    expect(await ed(page, 'return [editor.locked, editor.tool.id]')).toEqual([false, 'wall']);
    await expect(page.locator('sh-toasts')).toContainText('Gebäude entsperrt');
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    test('the lock is at the storeys, and a tap on a wall takes nothing', async ({page}) => {
        const errors = await start(page);
        await lock(page).tap();
        await expect(lock(page)).toHaveAttribute('aria-pressed', 'true');
        const size = (await lock(page).boundingBox())!;
        expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(39);
        await page.waitForTimeout(500);
        await shot(page, 'phone-locked');
        // close enough that a finger can mean one wall
        await ed(page, "const w = Object.values(store.doc.walls).find(w => w.levelId === store.levelId); document.querySelector('sh-app').shadowRoot.querySelector('sh-plan').setViewport({x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2, scale: 80})");
        await page.waitForTimeout(300);
        const wall = await spot(page, 'sh-plan', WALL, 1);
        await page.touchscreen.tap(wall.x, wall.y);
        await page.waitForTimeout(400);
        expect(await chosen(page)).toEqual([]);
        await lock(page).tap();
        await page.waitForTimeout(400);
        await page.touchscreen.tap(wall.x, wall.y);
        await expect.poll(() => chosen(page)).toEqual([wall.id]);
        expect(errors).toEqual([]);
    });
});

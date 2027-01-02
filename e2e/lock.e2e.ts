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

test('everything locked on a desktop: one looks around, and a tool asks first', async ({page}) => {
    const errors = await start(page);
    const label = () => lock(page).getAttribute('data-lock');
    expect(await label()).toBe('off');
    await ed(page, "const i = Object.values(store.doc.items).find(i => i.levelId === store.levelId); store.select([{kind: 'item', id: i.id}])");
    await lock(page).click();
    expect(await label()).toBe('building');
    await lock(page).click();
    expect(await label()).toBe('all');
    expect(await chosen(page)).toEqual([]);
    await page.mouse.move(700, 20);
    await shot(page, 'desktop-all');
    const was = await ed(page, 'return JSON.stringify(store.doc)');
    for (const view of ['sh-plan', 'sh-view3d'] as const) {
        const any = await spot(page, view, "!q.handle && !q.hit && q.held?.kind === 'item' ? q.held.id : null"), seen = () => page.evaluate(WHERE, view), from = await seen();
        await page.mouse.click(any.x, any.y);
        expect(await chosen(page)).toEqual([]);
        await page.mouse.move(any.x, any.y);
        await page.mouse.down();
        await page.mouse.move(any.x + 60, any.y + 30, {steps: 5});
        await page.mouse.up();
        // the drag was for the view
        expect(await seen(), view).not.toBe(from);
        await page.mouse.click(any.x, any.y, {button: 'right'});
        await expect(page.locator('[role=menu]').getByText('Alles entsperren')).toBeVisible();
        await expect(page.locator('[role=menu]').getByText('Löschen')).toHaveCount(0);
        await page.keyboard.press('Escape');
    }
    for (const key of ['Delete', 'ArrowLeft', 'Control+a', 'Control+v', 'r']) await page.keyboard.press(key);
    expect(await ed(page, 'return JSON.stringify(store.doc)')).toBe(was);
    await expect(page.locator('sh-inspector #unlock')).toBeVisible();

    await page.locator('sh-tool-rail [data-tool=wall]').click();
    expect(await ed(page, 'return [editor.lock, editor.tool.id]')).toEqual(['all', 'select']);
    await page.keyboard.press('Escape');
    await page.locator('sh-toasts').getByRole('button', {name: 'Entsperren'}).first().click();
    expect(await ed(page, 'return [editor.lock, editor.tool.id]')).toEqual(['off', 'wall']);
    await page.keyboard.press('Escape');

    // the same three in the view menu
    await page.locator('sh-top-bar #view').click();
    const steps = page.locator('sh-view-options [data-key=lock] button');
    await expect(steps).toHaveText(['Aus', 'Gebäude', 'Alles']);
    await shot(page, 'view-menu');
    await steps.nth(1).click();
    expect(await label()).toBe('building');
    expect(errors).toEqual([]);
});

test('a desktop window that gets narrow in the middle of work stays as it is', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, "const i = Object.values(store.doc.items).find(i => i.levelId === store.levelId); store.select([{kind: 'item', id: i.id}]); return i.id");
    await page.setViewportSize({width: 600, height: 900});
    await page.waitForTimeout(300);
    expect(await chosen(page)).toEqual([id]);
    expect(await ed(page, 'return editor.lock')).toBe('off');
});

/** Where a view looks from, to tell whether it has moved. */
const WHERE = (view: string): string => {
    const el = document.querySelector('sh-app')!.shadowRoot!.querySelector(view)! as never as {viewport?: unknown; rig?: {position: {x: number; y: number; z: number}; yaw: number; pitch: number}};
    return JSON.stringify(el.rig ? [el.rig.position, el.rig.yaw, el.rig.pitch] : el.viewport);
};
/** Fingers on the glass, as the browser tells of them. */
async function fingers(page: Page, ways: {from: [number, number]; to: [number, number]}[], steps = 8): Promise<void> {
    const cdp = await page.context().newCDPSession(page), at = (k: number) => ways.map((w, id) => ({x: w.from[0] + (w.to[0] - w.from[0]) * k, y: w.from[1] + (w.to[1] - w.from[1]) * k, id}));
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: at(0)});
    for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: at(i / steps)});
        await page.waitForTimeout(16);
    }
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await cdp.detach();
    await page.waitForTimeout(500);
}

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true});
    test('the lock is at the storeys, and a tap on a wall takes nothing', async ({page}) => {
        const errors = await start(page);
        await ed(page, "editor.setLock('building')");
        await expect(lock(page)).toHaveAttribute('data-lock', 'building');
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
        await lock(page).tap();
        await expect(lock(page)).toHaveAttribute('data-lock', 'off');
        await page.waitForTimeout(400);
        await page.touchscreen.tap(wall.x, wall.y);
        await expect.poll(() => chosen(page)).toEqual([wall.id]);
        expect(errors).toEqual([]);
    });
    for (const [view, tab] of [['sh-view3d', '3d'], ['sh-plan', '2d']] as const) {
        test(`${view}: everything is locked from the start; fingers move the view and nothing else, until it is unlocked`, async ({page}) => {
            const errors = await start(page);
            await page.locator(`nav [data-tab="${tab}"]`).tap();
            await page.waitForTimeout(1200);
            await expect(lock(page)).toHaveAttribute('data-lock', 'all');
            await expect(page.locator('sh-tool-rail')).toHaveCount(0);
            await expect(page.locator('sh-toasts .toast')).toHaveCount(0);
            await shot(page, `${view}-phone-all`);
            const doc = () => ed<string>(page, 'return JSON.stringify(store.doc)'), was = await doc(), seen = () => page.evaluate(WHERE, view);
            const piece = await spot(page, view, "!q.handle && !q.hit && q.held?.kind === 'item' ? q.held.id : null");

            // turning the view says nothing about the lock
            let from = await seen();
            await fingers(page, [{from: [piece.x, piece.y], to: [piece.x + 70, piece.y + 50]}]);
            expect(await seen()).not.toBe(from);
            await expect(page.locator('sh-toasts .toast')).toHaveCount(0);
            from = await seen();
            await fingers(page, [{from: [170, 400], to: [130, 360]}, {from: [230, 460], to: [290, 520]}]);
            expect(await seen()).not.toBe(from);
            await expect(page.locator('sh-toasts .toast')).toHaveCount(0);

            // a tap does, once
            const tap = await spot(page, view, "!q.handle && !q.hit && q.held ? q.held.id : null");
            await page.touchscreen.tap(tap.x, tap.y);
            await expect(page.locator('sh-toasts')).toContainText('Alles ist gesperrt.');
            await shot(page, `${view}-phone-tapped`);
            await page.touchscreen.tap(tap.x, tap.y);
            await page.waitForTimeout(300);
            await expect(page.locator('sh-toasts .toast')).toHaveCount(1);
            expect([await chosen(page), await doc()]).toEqual([[], was]);

            await page.locator('sh-toasts').getByRole('button', {name: 'Entsperren'}).tap();
            await expect(lock(page)).toHaveAttribute('data-lock', 'off');
            await expect(page.locator('sh-tool-rail')).toBeVisible();
            await ed(page, "editor.lookAt({to: 'fit'})");
            await page.waitForTimeout(1200);
            const seat = await spot(page, view, SEAT, 2);
            await page.touchscreen.tap(seat.x, seat.y);
            await expect.poll(() => chosen(page)).toEqual([seat.id]);
            // its panel has come up from below
            await page.waitForTimeout(900);
            const grip = await spot(page, view, `!q.handle && q.hit?.id === '${seat.id}' ? q.hit.id : null`, 1);
            await fingers(page, [{from: [grip.x, grip.y], to: [grip.x + 34, grip.y + 26]}]);
            expect(await doc()).not.toBe(was);

            await page.waitForTimeout(1500);
            await page.reload();
            await expect.poll(() => ed<string>(page, 'return editor.lock')).toBe('off');
            expect(errors).toEqual([]);
        });
    }
    test('lying on its side it is still locked', async ({page}) => {
        await start(page);
        await page.locator('nav [data-tab="3d"]').tap();
        await page.setViewportSize({width: 844, height: 390});
        await page.waitForTimeout(1200);
        await expect(lock(page)).toHaveAttribute('data-lock', 'all');
        await expect(lock(page)).toBeInViewport({ratio: 1});
        await expect(page.locator('sh-tool-rail')).toHaveCount(0);
        // the house has the whole width
        expect(Math.round((await page.locator('sh-view3d').boundingBox())!.x)).toBe(0);
        await shot(page, 'phone-across');
        await ed(page, "editor.set({theme: 'dark'})");
        await shot(page, 'phone-across-dark');
        await page.setViewportSize({width: 390, height: 844});
        await page.waitForTimeout(1200);
        const at = await spot(page, 'sh-view3d', '!q.handle && !q.hit && q.held ? q.held.id : null');
        await page.touchscreen.tap(at.x, at.y);
        await expect(page.locator('sh-toasts')).toContainText('Alles ist gesperrt.');
        await shot(page, 'phone-dark');
    });
});

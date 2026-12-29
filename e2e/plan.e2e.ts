// The plan: what is drawn, how one moves around, what is under the pointer, what the tools are told.
import {expect, test, type Page} from '@playwright/test';
import type {Editor} from '../src/app/editor.ts';
import type {OverlayShape, PlanPointer} from '../src/tools/types.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';
import type {PlanView} from '../src/plan2d/plan-view.ts';

type W = Window & {sourhouse: {editor: Editor}; log: {type: string; e: PlanPointer}[]; plan: PlanView; seed: () => HomeDoc};

const settled = (page: Page): Promise<void> => page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

test.beforeEach(async ({page}) => {
    await page.goto('/');
    await page.locator('sh-plan').waitFor();
    await page.evaluate(async () => {
        const w = window as unknown as W;
        const {planSeed} = await import(/* @vite-ignore */ `${location.origin}/e2e/plan-seed.ts`) as {planSeed: () => HomeDoc};
        const find = (root: ParentNode): PlanView | null => {
            const hit = root.querySelector('sh-plan');
            if (hit) return hit;
            for (const el of root.querySelectorAll('*')) { const r = el.shadowRoot && find(el.shadowRoot); if (r) return r; }
            return null;
        };
        w.seed = planSeed;
        w.plan = find(document)!;
        const {editor} = w.sourhouse;
        editor.set({layout: '2d'});
        editor.store.load(planSeed());
        // a tool that only listens
        w.log = [];
        const note = (type: string) => (e: PlanPointer): void => { w.log.push({type, e}); };
        const shapes: OverlayShape[] = [];
        editor.registerTool({
            id: 'probe', cursor: 'crosshair', down: note('down'), move: note('move'), up: note('up'), doubleClick: note('doubleClick'),
            overlay: () => shapes, cancel: () => { w.log.push({type: 'cancel', e: {} as PlanPointer}); return true; },
        });
        Object.assign(w, {shapes});
        editor.setTool('probe');
        w.plan.fit();
    });
    await settled(page);
});

const client = (page: Page, p: Pt): Promise<Pt> => page.evaluate(q => (window as unknown as W).plan.clientOf(q), p);
const view = (page: Page) => page.evaluate(() => ({...(window as unknown as W).plan.viewport}));
const last = (page: Page) => page.evaluate(() => (window as unknown as W).log.at(-1));
const count = (page: Page, selector: string): Promise<number> => page.evaluate(s => (window as unknown as W).plan.renderRoot.querySelectorAll(s).length, selector);

test('draws every kind of thing of the level', async ({page}) => {
    expect(await count(page, '.wall-fill')).toBe(8);
    expect(await count(page, '.l-opening > g')).toBe(11);
    expect(await count(page, '.l-item > g')).toBeGreaterThan(12);
    expect(await count(page, '.l-overhead > g')).toBe(1);
    expect(await count(page, '.texts > g')).toBeGreaterThanOrEqual(5);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.setLevel('og'));
    await settled(page);
    expect(await count(page, '.l-below path')).toBe(1);
    // the merged roof and the window in it
    expect(await count(page, '.l-roof > g')).toBe(2);
    expect(await count(page, '.roof-ridge')).toBe(1);
    expect(await count(page, '.height-line')).toBeGreaterThanOrEqual(2);
});

test('the tools get exact points and what lies there', async ({page}) => {
    const at = async (p: Pt) => { const c = await client(page, p); await page.mouse.move(c.x, c.y); return (await last(page))!.e; };
    const e = await at({x: 1.6, y: 0.6});
    expect(e.p.x).toBeCloseTo(1.6, 1);
    expect(e.hit).toMatchObject({kind: 'item', id: 'desk'});
    expect((await at({x: 0.18, y: 7})).hit).toMatchObject({kind: 'wall', id: 'w'});
    expect((await at({x: 5.2, y: 0.18})).hit).toMatchObject({kind: 'opening', id: 'front'});
    expect((await at({x: 8, y: 2.2})).hit).toMatchObject({kind: 'room', id: 'r-bath'});
    expect((await at({x: 4.5, y: 1.6})).hit).toMatchObject({kind: 'stair', id: 'stair'});
});

test('the wheel zooms at the pointer, the middle button moves the plan', async ({page}) => {
    const p = {x: 3, y: 5}, c = await client(page, p), v0 = await view(page);
    await page.mouse.move(c.x, c.y);
    await page.mouse.wheel(0, -120);
    await settled(page);
    expect((await view(page)).scale).toBeGreaterThan(v0.scale);
    const c1 = await client(page, p);
    expect(Math.hypot(c1.x - c.x, c1.y - c.y)).toBeLessThan(1);
    await page.mouse.down({button: 'middle'});
    await page.mouse.move(c.x + 60, c.y + 40, {steps: 4});
    await page.mouse.up({button: 'middle'});
    const c2 = await client(page, p);
    expect([c2.x - c.x, c2.y - c.y]).toEqual([expect.closeTo(60 + c1.x - c.x, 1), expect.closeTo(40 + c1.y - c.y, 1)]);
    expect((await page.evaluate(() => (window as unknown as W).log.filter(x => x.type === 'down').length))).toBe(0);
});

test('handles and editable measures are pressed by their id', async ({page}) => {
    await page.evaluate(() => {
        const w = window as unknown as W & {shapes: OverlayShape[]};
        w.shapes.push(
            {type: 'handle', id: 'corner', p: {x: 1, y: 1}, shape: 'corner', style: 'accent'},
            {type: 'dimension', id: 'len', editable: true, a: {x: 1, y: 5}, b: {x: 5, y: 5}, style: 'measure'},
        );
        w.sourhouse.editor.emit('overlay');
    });
    await settled(page);
    let c = await client(page, {x: 1, y: 1});
    await page.mouse.move(c.x + 4, c.y);
    await page.mouse.down();
    expect((await last(page))).toMatchObject({type: 'down', e: {handle: 'corner'}});
    await page.mouse.move(c.x + 80, c.y + 30);
    expect((await last(page))!.e.handle).toBe('corner');
    await page.mouse.up();
    c = await client(page, {x: 3, y: 5});
    await page.mouse.click(c.x, c.y - 9);
    expect((await last(page))).toMatchObject({type: 'up', e: {handle: 'len'}});
});

test('two fingers move and zoom, and end what one finger had begun', async ({page}) => {
    const v0 = await view(page), c = await client(page, {x: 5, y: 4});
    await page.evaluate(({x, y}) => {
        const sheet = (window as unknown as W).plan.renderRoot.querySelector('svg.sheet')!;
        sheet.setPointerCapture = () => {};
        const fire = (type: string, id: number, px: number, py: number) => sheet.dispatchEvent(new PointerEvent(type, {pointerId: id, pointerType: 'touch', clientX: px, clientY: py, bubbles: true, button: 0}));
        fire('pointerdown', 1, x - 50, y);
        fire('pointerdown', 2, x + 50, y);
        fire('pointermove', 1, x - 100, y);
        fire('pointermove', 2, x + 100, y);
        fire('pointerup', 1, x - 100, y);
        fire('pointerup', 2, x + 100, y);
    }, c);
    const v1 = await view(page);
    expect(v1.scale / v0.scale).toBeCloseTo(2, 2);
    const c1 = await client(page, {x: 5, y: 4});
    expect(Math.hypot(c1.x - c.x, c1.y - c.y)).toBeLessThan(1);
    expect(await page.evaluate(() => (window as unknown as W).log.length)).toBe(0);
});

test('a drag changes only what it moves', async ({page}) => {
    const touched = await page.evaluate(async () => {
        const w = window as unknown as W, {store} = w.sourhouse.editor;
        const layers = w.plan.renderRoot.querySelectorAll('.l-item, .l-wall-fill, .l-opening, .l-zone, .l-floor');
        let n = 0;
        const o = new MutationObserver(list => { n += list.length; });
        for (const l of layers) o.observe(l, {childList: true, subtree: true});
        store.begin('move');
        store.preview(d => { d.items['desk']!.x += 0.3; });
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        store.commit();
        return n;
    });
    expect(touched).toBe(1);
});

test('hidden behind the 3D view it rests, and shows what changed when it comes back', async ({page}) => {
    const before = await view(page);
    await page.evaluate(() => { (window as unknown as W).plan.style.display = 'none'; });
    await settled(page);
    await page.evaluate(() => (window as unknown as W).sourhouse.editor.store.update('x', d => { delete d.items['desk']; }));
    await settled(page);
    const kept = await count(page, '.l-item > g');
    await page.evaluate(() => { (window as unknown as W).plan.style.display = ''; });
    await settled(page);
    await settled(page);
    expect(await count(page, '.l-item > g')).toBe(kept - 1);
    expect(await view(page)).toEqual(before);
});

test('a drag from the catalogue reaches the tool as a move and a click', async ({page}) => {
    const c = await client(page, {x: 8, y: 2});
    const types = await page.evaluate(({x, y}) => {
        const w = window as unknown as W, sheet = w.plan.renderRoot.querySelector('svg.sheet')!;
        const fire = (type: string, mime: string) => {
            const dataTransfer = new DataTransfer();
            dataTransfer.setData(mime, 'bookcase-modular');
            sheet.dispatchEvent(new DragEvent(type, {dataTransfer, clientX: x, clientY: y, bubbles: true, cancelable: true}));
        };
        // a file is not ours
        fire('dragover', 'text/plain');
        fire('drop', 'text/plain');
        fire('dragover', 'application/x-sourhouse-item');
        fire('drop', 'application/x-sourhouse-item');
        return w.log.map(l => l.type);
    }, c);
    expect(types).toEqual(['move', 'down', 'up']);
});

import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Item} from '../src/model/types.ts';

// Home cinema with a real mouse: screen on the wall, projector in front of it, the distance typed.
const thing = (page: Page, type: string) => page.evaluate(t => Object.values(window.sourhouse.editor.store.doc.items).find(i => i.type === t)!, type) as Promise<Item>;
const inPlan = (page: Page, x: number, y: number) => page.evaluate(async p => {
    const find = (root: Document | ShadowRoot): Element | null => {
        for (const e of root.querySelectorAll('*')) {
            if (e.localName === 'sh-plan') return e;
            const v = e.shadowRoot && find(e.shadowRoot);
            if (v) return v;
        }
        return null;
    };
    const plan = find(document) as unknown as {clientOf(p: {x: number; y: number}): {x: number; y: number}};
    let was = plan.clientOf(p), rest = 0;
    while (rest < 3) {
        await new Promise(requestAnimationFrame);
        const now = plan.clientOf(p);
        rest = Math.hypot(now.x - was.x, now.y - was.y) < 0.01 ? rest + 1 : 0;
        was = now;
    }
    return {x: was.x, y: was.y};
}, {x, y});
async function put(page: Page, type: string, x: number, y: number): Promise<void> {
    await page.evaluate(t => window.sourhouse.editor.setTool('item', {type: t}), type);
    const p = await inPlan(page, x, y);
    await page.mouse.move(p.x - 20, p.y + 20, {steps: 3});
    await page.mouse.move(p.x, p.y, {steps: 4});
    await page.mouse.down();
    await page.mouse.up();
}
const field = (page: Page, id: string) => page.locator(`sh-inspector [data-field="${id}"]`);

test('a projector finds the screen; distance and throw ratio give the picture; what is wrong is said', async ({page}) => {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object): void};
        const {editor} = window.sourhouse;
        editor.set({layout: 'split'});
        editor.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 8, h: 7}));
        editor.lookAt({to: 'fit'});
    });
    await page.waitForTimeout(600);
    await put(page, 'projection-screen', 4, 0.5);
    const screen = await thing(page, 'projection-screen');
    expect(screen.rotation).toBe(0);
    // from the side: it looks there, and the panel says it is at an angle
    await put(page, 'projector-ceiling', 6.6, 3.6);
    await expect(page.locator('sh-inspector [data-hint="skew"]')).toBeVisible();
    await expect(field(page, 'beam-on')).toBeVisible();
    await page.locator('sh-inspector [data-field="fit-screen"]').click();
    await expect(page.locator('sh-inspector .hint')).toHaveCount(0);
    const p = await thing(page, 'projector-ceiling');
    expect(p.rotation).toBeCloseTo(180, 3);
    // the panel's number: from 3 m a ratio of 1,5 gives 2 m
    const away = field(page, 'dist-screen').locator('input');
    await away.fill('3');
    await away.press('Enter');
    await expect(field(page, 'beam-width')).toHaveText('2,00 m');
    const ratio = field(page, 'throw').locator('input');
    await ratio.fill('1,2');
    await ratio.press('Enter');
    await expect(field(page, 'beam-width')).toHaveText('2,50 m');
    await expect(page.locator('sh-inspector [data-hint="too-wide"]')).toBeVisible();
    // dragged out of the house it stands on the ground
    const now = await thing(page, 'projector-ceiling'), a = await inPlan(page, now.x, now.y + 0.05), b = await inPlan(page, 8.9, now.y);
    await page.mouse.move(a.x, a.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, {steps: 8});
    await page.mouse.up();
    await expect(page.locator('sh-inspector [data-hint="no-ceiling"]')).toBeVisible();
    expect((await thing(page, 'projector-ceiling')).elevation).toBeLessThan(0);
});

test('the same in 3D: the click does what the preview shows, and a drag keeps it on the screen', async ({page}) => {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: HomeDoc, r: object): void};
        const {itemType} = await import('/src/catalog/index.ts' as string) as {itemType(id: string): {size: {w: number; d: number; h: number}}};
        const {editor} = window.sourhouse, {store} = editor;
        editor.set({layout: '3d'});
        store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 8, h: 7}));
        store.update('screen', d => void (d.items.s = {id: 's', levelId: store.levelId, type: 'projection-screen', x: 4, y: 0.41, elevation: 0.8, rotation: 0, ...itemType('projection-screen').size}));
        editor.lookAt({to: 'fit'});
        editor.setTool('item', {type: 'projector-ceiling'});
    });
    await page.waitForTimeout(1800);
    const box = (await page.locator('sh-view3d').boundingBox())!, x = box.x + box.width / 2, y = box.y + box.height * 0.55;
    await page.mouse.move(x - 30, y, {steps: 3});
    await page.mouse.move(x, y, {steps: 3});
    const shown = await thing(page, 'projector-ceiling');
    await page.mouse.down();
    await page.mouse.up();
    expect(await thing(page, 'projector-ceiling')).toEqual(shown);
    expect(shown.elevation + shown.h).toBeCloseTo(2.5, 3);
    await expect(field(page, 'dist-screen')).toBeVisible();
    await page.waitForTimeout(500);
    // grabbed at the thing itself
    const at = await page.evaluate(i => {
        const find = (root: Document | ShadowRoot): Element | null => {
            for (const e of root.querySelectorAll('*')) {
                if (e.localName === 'sh-view3d') return e;
                const v = e.shadowRoot && find(e.shadowRoot);
                if (v) return v;
            }
            return null;
        };
        const v = find(document) as unknown as HTMLElement & {rig: {camera: {updateMatrixWorld(): void; position: {clone(): {set(x: number, y: number, z: number): {project(c: unknown): {x: number; y: number}}}}}}}, c = v.rig.camera;
        c.updateMatrixWorld();
        const q = c.position.clone().set(i.x, i.elevation + 0.07, i.y).project(c), b = v.getBoundingClientRect();
        return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
    }, shown);
    await page.mouse.move(at.x, at.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(at.x + 90, at.y + 10, {steps: 6});
    await page.mouse.up();
    const now = await thing(page, 'projector-ceiling');
    expect(Math.hypot(now.x - shown.x, now.y - shown.y)).toBeGreaterThan(0.3);
    await expect(field(page, 'dist-screen')).toBeVisible();
    // it still looks at the middle of the white area; at an angle the farther side of the picture may well reach past it
    const off = await page.evaluate(async i => {
        const {beamOf} = await import('/src/catalog/projection.ts' as string) as {beamOf(d: HomeDoc, i: object): {hit: {x: number; y: number}; screen: {c: {x: number; y: number}} | null}};
        const b = beamOf(window.sourhouse.editor.store.doc, i);
        return b.screen ? Math.hypot(b.hit.x - b.screen.c.x, b.hit.y - b.screen.c.y) : Infinity;
    }, now);
    expect(off).toBeLessThan(0.01);
    await expect(page.locator('sh-inspector [data-hint="skew"]')).toBeVisible();
});

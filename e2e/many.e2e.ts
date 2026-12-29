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
    await page.locator('sh-inspector [data-finish="walls-inside"]').click();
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

// Up to the attic: a folding stair put on the ceiling of the hallway, folded up and climbed, and a hatch in the roof over the attic.
import {expect, test, type Page} from '@playwright/test';

type View = HTMLElementTagNameMap['sh-view3d'];
type Plan = HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}; setViewport(v: object): void};

async function start(page: Page, layout: '2d' | '3d', level: number, ladder = false): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.emulateMedia({reducedMotion: 'reduce'});
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(async ([layout, level, ladder]) => {
        const {editor} = window.sourhouse, kit = await import(/* @vite-ignore */ '/test/attic-kit.ts' as string) as typeof import('../test/attic-kit.ts'), doc = kit.loft();
        if (ladder) kit.withLadder(doc);
        editor.store.load(doc);
        editor.store.setLevel(doc.levels[level]!.id);
        editor.setTool('select');
        editor.set({layout});
    }, [layout, level, ladder] as const);
    await page.waitForTimeout(1000);
    return errors;
}
const spot = (page: Page, x: number, y: number) => page.locator('sh-plan').evaluate(async (e, p) => {
    const plan = e as Plan;
    plan.setViewport({x: 0, y: -1, scale: 70});
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    return plan.clientOf(p);
}, {x, y});
const doc = (page: Page) => page.evaluate(() => window.sourhouse.editor.store.doc);
const field = (page: Page, id: string) => page.locator(`sh-inspector [data-field="${id}"]`).first();

test('one click puts a folding stair into the middle of the hallway, a button folds it up and out', async ({page}) => {
    const errors = await start(page, '2d', 1);
    await page.evaluate(() => window.sourhouse.editor.setTool('stair', {preset: 'folding'}));
    const p = await spot(page, 7.2, 4.6);
    await page.mouse.move(p.x - 30, p.y, {steps: 3});
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.click(p.x, p.y);
    const placed = async () => Object.values((await doc(page)).stairs)[0]!;
    expect(await placed()).toMatchObject({preset: 'folding', y: 4.5, hatch: {length: 1.2, open: 1}});
    await field(page, 'fold').click();
    expect((await placed()).hatch!.open ?? 0).toBe(0);
    await field(page, 'fold').click();
    expect((await placed()).hatch!.open).toBe(1);
    await page.evaluate(() => { const s = window.sourhouse.editor.store; s.undo(); s.undo(); s.undo(); });
    expect(Object.keys((await doc(page)).stairs)).toEqual([]);
    expect(errors).toEqual([]);
});

test('on foot one gets up and down the ladder, and walks under it when it is folded up', async ({page}) => {
    test.setTimeout(150_000);
    const errors = await start(page, '3d', 1, true);
    const eye = () => page.locator('sh-view3d').evaluate(async (v: View) => {
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        return v.rig.position.toArray();
    });
    const settled = async () => {
        let last = '';
        await expect.poll(async () => { const now = JSON.stringify(await eye()), same = now === last; last = now; return same; }, {timeout: 20_000, intervals: [250]}).toBe(true);
    };
    const [low, high] = (await doc(page)).levels.slice(1).map(l => l.elevation) as [number, number];
    const put = async (x: number) => {
        await page.evaluate(x => window.sourhouse.editor.eye!.steer({p: {x, y: 4.5}}), x);
        await settled();
    };
    const click = async (to: [number, number, number]) => {
        const at = await page.locator('sh-view3d').evaluate(async (v: View, [x, y, z]) => {
            const p = v.rig.position;
            v.rig.yaw = Math.atan2(x - p.x, p.z - z);
            v.rig.pitch = Math.atan2(y - p.y, Math.hypot(x - p.x, z - p.z));
            v.invalidate();
            await new Promise(r => setTimeout(r, 300));
            for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
            const b = v.getBoundingClientRect();
            return {x: b.x + b.width / 2, y: b.y + b.height / 2};
        }, to);
        await page.mouse.click(at.x, at.y);
    };
    await page.keyboard.press('n');
    await settled();
    await put(4.9);
    const treads = await page.evaluate(async () => {
        const {stairLayoutOf} = await import(/* @vite-ignore */ '/src/geom/stairs.ts' as string) as typeof import('../src/geom/stairs.ts');
        const {doc} = window.sourhouse.editor.store, l = stairLayoutOf(doc, doc.stairs.fold!), s = doc.stairs.fold!;
        return l.steps.map(q => [s.x + q.number * l.facts.going + 0.03, q.z, 4.5] as [number, number, number]);
    });
    await click([treads[3]![0], low + treads[3]![1], 4.5]);
    await expect.poll(async () => (await eye())[1], {timeout: 20_000}).toBeCloseTo(high + 1.65, 1);
    await settled();
    expect(await page.evaluate(() => window.sourhouse.editor.store.levelId)).toBe((await doc(page)).levels[2]!.id);
    const last = treads.at(-1)!;
    await click([last[0], low + last[1], 4.5]);
    await expect.poll(async () => (await eye())[1], {timeout: 20_000}).toBeCloseTo(low + 1.65, 1);
    await settled();
    // folded up it is not in the way
    await page.evaluate(() => window.sourhouse.editor.store.update('up', d => { delete d.stairs.fold!.hatch!.open; }));
    await put(4.9);
    await page.locator('sh-view3d').evaluate((v: View) => { v.rig.yaw = Math.PI / 2; v.rig.pitch = 0; });
    await page.keyboard.down('w');
    await expect.poll(async () => (await eye())[0], {timeout: 20_000}).toBeGreaterThan(8.6);
    await page.keyboard.up('w');
    expect((await eye())[1]).toBeCloseTo(low + 1.65, 1);
    expect(errors).toEqual([]);
});

test('a hatch in the roof is put in on the plan of the attic, its sill counts from the floor there', async ({page}) => {
    const errors = await start(page, '2d', 2);
    await page.evaluate(() => window.sourhouse.editor.setTool('roofwindow', {type: 'hatch'}));
    const p = await spot(page, 5, 3.3);
    await page.mouse.move(p.x - 20, p.y, {steps: 3});
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.click(p.x, p.y);
    const x = async () => Object.values((await doc(page)).roofWindows)[0]!, up = 2.62;
    expect(await x()).toMatchObject({type: 'hatch', width: 0.45, height: 0.73, reveal: 'square'});
    expect((await x()).sill).toBeGreaterThan(up + 0.9);
    // selected in the attic, without going to another storey
    const now = await page.evaluate(() => ({at: window.sourhouse.editor.store.levelId, selected: window.sourhouse.editor.store.selection[0]?.kind}));
    expect(now).toEqual({at: (await doc(page)).levels[2]!.id, selected: 'roofWindow'});
    const sill = page.locator('sh-inspector [data-measure="sill"] input, sh-inspector [data-field="sill"] input').first();
    await sill.fill('1,3');
    await sill.press('Enter');
    expect((await x()).sill).toBeCloseTo(up + 1.3, 3);
    expect(errors).toEqual([]);
});

test('both are put in by hand in 3D too', async ({page}) => {
    test.setTimeout(90_000);
    const errors = await start(page, '3d', 1), top = (await doc(page)).levels[2]!.elevation;
    const aim = async (eye: [number, number, number], to: [number, number, number]) => page.locator('sh-view3d').evaluate(async (v: View, [e, a]) => {
        const d = a.map((q, i) => q - e[i]!) as [number, number, number], r = v.rig;
        r.position.set(...e);
        r.yaw = Math.atan2(d[0], -d[2]);
        r.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
        r.focus = Math.hypot(...d);
        v.invalidate();
        await new Promise(done => setTimeout(done, 300));
        for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
        const b = v.getBoundingClientRect();
        return {x: b.x + b.width / 2, y: b.y + b.height / 2};
    }, [eye, to] as [number[], number[]] as [[number, number, number], [number, number, number]]);
    const press = async (p: {x: number; y: number}) => {
        await page.mouse.move(p.x - 15, p.y, {steps: 3});
        await page.mouse.move(p.x, p.y, {steps: 3});
        await page.mouse.click(p.x, p.y);
    };
    await page.evaluate(() => window.sourhouse.editor.setTool('stair', {preset: 'folding'}));
    await page.waitForTimeout(800);
    await press(await aim([7, top + 8, 7], [7, top - 0.12, 4.5]));
    const [stair] = Object.values((await doc(page)).stairs);
    expect(stair).toMatchObject({preset: 'folding', y: 4.5});
    await page.evaluate(() => { const {editor} = window.sourhouse; editor.store.setLevel(editor.store.doc.levels[2]!.id); editor.setTool('roofwindow', {type: 'hatch'}); });
    await page.waitForTimeout(1500);
    await press(await aim([5, top + 5, -5], [5, top + 1.6, 3.2]));
    const [hatch] = Object.values((await doc(page)).roofWindows);
    expect(hatch).toMatchObject({type: 'hatch', reveal: 'square'});
    expect(hatch!.sill).toBeGreaterThan(2.62 + 0.3);
    expect(errors).toEqual([]);
});

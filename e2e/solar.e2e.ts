import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Item} from '../src/model/types.ts';

// Solar panels in 3D with a real mouse: put on the roof, dragged along it, pulled at a side; then the roof changes below them.
interface Win { sourhouse: {editor: {store: {doc: HomeDoc; selection: {id: string}[]; undo(): void; update(l: string, f: (d: HomeDoc) => void): void}; set(p: object): void; setTool(id: string, o?: unknown): void}} }
type V3 = [number, number, number];

const doc = (page: Page) => page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.doc);
const panels = async (page: Page): Promise<Item> => Object.values((await doc(page)).items).find(i => i.type === 'solar-panels')!;
/** real modules, and all of the field at one distance above the tiles: the slope of its box is the roof's */
async function lies(page: Page): Promise<{up: number; side: number}> {
    const d = await doc(page), i = await panels(page), r = Object.values(d.roofs)[0]!, xs = r.footprint.map(p => p.x), ys = r.footprint.map(p => p.y);
    const pitch = r.edges.find(e => e.type === 'slope')! as {pitch: number}, m = Math.tan((pitch.pitch * Math.PI) / 180), T = 0.035, c = Math.cos(Math.atan(m)), s = Math.sin(Math.atan(m));
    expect((i.h - T * c) / (i.d - T * s)).toBeCloseTo(m, 2);
    // the front half faces the garden: plan y grows towards it
    const front = i.y + i.d / 2, eave = Math.max(...ys) + r.overhang, tiles = r.eave + (Math.max(...ys) - front) * m, above = i.elevation - tiles;
    expect(above).toBeGreaterThan(0.05);
    expect(above).toBeLessThan(0.6);
    return {up: (eave - front) / c, side: i.x - i.w / 2 - Math.min(...xs)};
}

async function open(page: Page): Promise<void> {
    await page.goto('/');
    await page.waitForFunction(() => (window as unknown as Win).sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({layout: '3d'}));
    await page.waitForTimeout(400);
    await page.evaluate(() => {
        const find = (root: Document | ShadowRoot): Element | null => {
            for (const e of root.querySelectorAll('*')) {
                if (e.localName === 'sh-view3d') return e;
                const x = e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        Object.assign(window, {view3d: find(document)});
    });
    const tool = (id: string, options?: unknown) => page.evaluate(([i, o]) => (window as unknown as Win).sourhouse.editor.setTool(i as string, o), [id, options]);
    await tool('house');
    await page.mouse.move(520, 560);
    await page.mouse.down();
    await page.mouse.move(760, 640, {steps: 4});
    await page.keyboard.type('12');
    await page.keyboard.press('Tab');
    await page.keyboard.type('9');
    await page.keyboard.press('Enter');
    await page.mouse.up();
    await page.waitForTimeout(1500);
    // from the garden, higher than the ridge
    await page.evaluate(() => {
        const {view3d: v, sourhouse} = window as unknown as Win & {view3d: {rig: {stop(): void; apply(): void; position: {set(x: number, y: number, z: number): void}; yaw: number; pitch: number; focus: number; forward(y: number, p: number): {x: number; y: number; z: number}}}};
        const f = Object.values(sourhouse.editor.store.doc.roofs)[0]!.footprint, x = (Math.min(...f.map(p => p.x)) + Math.max(...f.map(p => p.x))) / 2, z = Math.max(...f.map(p => p.y));
        v.rig.stop();
        v.rig.position.set(x + 2, 13, z + 15);
        const want = [-2, -8, -17], l = Math.hypot(...want);
        v.rig.pitch = Math.asin(want[1]! / l);
        let best = -Infinity;
        for (let y = -Math.PI; y < Math.PI; y += 0.002) {
            const g = v.rig.forward(y, v.rig.pitch), k = g.x * want[0]! + g.y * want[1]! + g.z * want[2]!;
            if (k > best) [best, v.rig.yaw] = [k, y];
        }
        v.rig.focus = l;
        v.rig.apply();
    });
    await page.waitForTimeout(600);
    await tool('item', {type: 'solar-panels'});
}
/** a point of the world on the page */
const screen = (page: Page, p: V3) => page.evaluate(([x, y, z]) => {
    const v = (window as unknown as {view3d: HTMLElement & {rig: {camera: {updateMatrixWorld(): void; position: {clone(): {set(x: number, y: number, z: number): {project(c: unknown): {x: number; y: number}}}}}}}}).view3d, c = v.rig.camera;
    c.updateMatrixWorld();
    const q = c.position.clone().set(x!, y!, z!).project(c), b = v.getBoundingClientRect();
    return {x: b.x + ((q.x + 1) / 2) * b.width, y: b.y + ((1 - q.y) / 2) * b.height};
}, p);
/** a point of the roof's garden side: `along` from its left end, `into` from its wall */
async function onRoof(page: Page, along: number, into: number): Promise<{x: number; y: number}> {
    const d = await doc(page), r = Object.values(d.roofs)[0]!, base = d.levels.find(l => l.id === r.levelId)!.elevation;
    const slope = r.edges.find(e => e.type === 'slope') as {pitch: number}, x = Math.min(...r.footprint.map(p => p.x)) + along, y = Math.max(...r.footprint.map(p => p.y)) - into;
    return screen(page, [x, base + r.eave + into * Math.tan((slope.pitch * Math.PI) / 180), y]);
}
async function handle(page: Page, side: number): Promise<{x: number; y: number}> {
    // the overlay is drawn with the next frame only
    await expect(page.locator('sh-view3d svg.overlay .handle.edge')).not.toHaveCount(0);
    return page.evaluate(n => {
        const all = [...(window as unknown as {view3d: HTMLElement}).view3d.shadowRoot!.querySelectorAll('svg.overlay .handle.edge')].map(h => h.getBoundingClientRect()).map(r => ({x: r.x + r.width / 2, y: r.y + r.height / 2}));
        // 1: the one furthest to the right, 0: the highest
        return all.reduce((a, b) => (n ? b.x > a.x : b.y < a.y) ? b : a);
    }, side);
}

test('on the roof by mouse: put down, dragged, more modules by pulling, and they follow the roof', async ({page}) => {
    await open(page);
    let p = await onRoof(page, 3.5, 2.5);
    await page.mouse.move(p.x - 10, p.y, {steps: 3});
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    const first = await panels(page), roof = Object.values((await doc(page)).roofs)[0]!, x0 = Math.min(...roof.footprint.map(q => q.x));
    await lies(page);
    expect(Math.abs(first.x - x0 - 3.5)).toBeLessThan(0.3);
    await page.waitForTimeout(400);

    // its handles are where one sees it: the right one a module and a half further makes one or two more columns
    let h = await handle(page, 1);
    const edge = await onRoof(page, first.x - x0 + first.w / 2, 2.5);
    expect(Math.abs(h.x - edge.x)).toBeLessThan(40);
    expect(Math.abs(h.y - edge.y)).toBeLessThan(40);
    const further = await onRoof(page, first.x - x0 + first.w / 2 + 2.31, 2.5);
    await page.mouse.move(h.x, h.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(h.x + further.x - edge.x, h.y + further.y - edge.y, {steps: 5});
    await page.mouse.up();
    let now = await panels(page);
    expect(now.params).toMatchObject({columns: 5});
    expect(now.w).toBeCloseTo(5 * 1.134 + 4 * 0.02, 3);
    expect(now.x - now.w / 2).toBeCloseTo(first.x - first.w / 2, 2);
    await lies(page);

    // grabbed in the middle and pushed along the roof
    await page.waitForTimeout(400);
    p = await onRoof(page, now.x - x0 + 0.4, 2.3);
    const q = await onRoof(page, now.x - x0 + 1.9, 2.3);
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(q.x, q.y, {steps: 6});
    await page.mouse.up();
    const then = await panels(page);
    expect(then.x - now.x).toBeGreaterThan(1);
    expect(then.x - now.x).toBeLessThan(2);
    const was = await lies(page);

    // another pitch: the same distances
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.update('pitch', d => {
        for (const e of Object.values(d.roofs)[0]!.edges) if (e.type === 'slope') e.pitch = 28;
    }));
    const next = await lies(page);
    expect(next.up).toBeCloseTo(was.up, 2);
    expect(next.side).toBeCloseTo(was.side, 2);
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.undo());

    // rows from the panel: typed, and counted
    const rows = page.locator('sh-inspector sh-number[data-field="rows"] input');
    await rows.fill('1');
    await rows.press('Enter');
    now = await panels(page);
    expect(now.params).toMatchObject({rows: 1, columns: 5});
    await lies(page);
    await expect(page.locator('sh-inspector [data-field="kwp"]')).toContainText('2,20 kWp');
    h = await handle(page, 0);
    expect(h.y).toBeGreaterThan(0);
});

/** a point of the plan on the page */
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

for (const which of ['demo', 'own'] as const) for (const view of ['plan', '3d'] as const) {
    test(`${which} house, ${view}, every storey: the click does what the preview shows`, async ({page}) => {
        await open(page);
        if (which === 'demo') {
            await page.evaluate(() => (window as unknown as {sourhouse: {editor: {run(id: string): Promise<void>}}}).sourhouse.editor.run('file.demo'));
            await page.waitForTimeout(1500);
        }
        const levels = (await doc(page)).levels.map(l => l.id);
        expect(levels.length).toBeGreaterThan(1);
        for (const level of levels) {
            await page.evaluate(([l, v]) => {
                const e = (window as unknown as {sourhouse: {editor: {store: {setLevel(id: string): void; select(r: []): void; update(s: string, f: (d: HomeDoc) => void): void}; set(p: object): void}}}).sourhouse.editor;
                e.set({layout: v === 'plan' ? 'split' : '3d'});
                // room on the roof
                e.store.update('clear', d => { for (const i of Object.values(d.items)) if (i.type === 'solar-panels') delete d.items[i.id]; });
                e.store.select([]);
                e.store.setLevel(l!);
            }, [level, view]);
            await page.evaluate(() => (window as unknown as Win).sourhouse.editor.setTool('item', {type: 'solar-panels'}));
            await page.waitForTimeout(900);
            const d = await doc(page), main = Object.values(d.roofs).sort((a, b) => Math.max(...b.footprint.map(q => q.x)) - Math.min(...b.footprint.map(q => q.x)) - Math.max(...a.footprint.map(q => q.x)) + Math.min(...a.footprint.map(q => q.x)))[0]!;
            const xs = main.footprint.map(q => q.x), ys = main.footprint.map(q => q.y), x = Math.min(...xs) + 2.6, into = 2.4, y = Math.max(...ys) - into;
            const pitch = main.edges.find(e => e.type === 'slope') as {pitch: number}, base = d.levels.find(l => l.id === main.levelId)!.elevation;
            const p = view === 'plan' ? await inPlan(page, x, y) : await screen(page, [x, base + main.eave + into * Math.tan((pitch.pitch * Math.PI) / 180), y]);
            await page.mouse.move(p.x - 12, p.y - 5, {steps: 3});
            await page.mouse.move(p.x, p.y, {steps: 3});
            const shown = await panels(page);
            expect(shown.levelId).toBe(main.levelId);
            expect(shown.elevation).toBeGreaterThan(0.5);
            await page.mouse.down();
            await page.mouse.up();
            expect(await panels(page)).toEqual(shown);
            expect(await page.evaluate(() => (window as unknown as {sourhouse: {editor: {store: {levelId: string}}}}).sourhouse.editor.store.levelId)).toBe(main.levelId);
        }
    });
}

test('a dormer by mouse: pulled at its side and its height; a roof is taken by its verge from just beside it', async ({page}) => {
    await open(page);
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.setTool('dormer', {kind: 'gable'}));
    const p = await onRoof(page, 5, 1.2);
    await page.mouse.move(p.x - 10, p.y, {steps: 3});
    await page.mouse.move(p.x, p.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(400);
    const dormer = async () => Object.values((await doc(page)).dormers)[0]!;
    const first = await dormer();
    const h = await handle(page, 1), a = await onRoof(page, 6, 1.7), b = await onRoof(page, 6.6, 1.7);
    await page.mouse.move(h.x, h.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(h.x + b.x - a.x, h.y + b.y - a.y, {steps: 5});
    await page.mouse.up();
    const wide = await dormer();
    expect(Math.abs(wide.width - first.width - 0.6)).toBeLessThan(0.15);
    expect(wide).toMatchObject({eave: first.eave, setback: first.setback});
    await page.waitForTimeout(200);
    const up = await page.evaluate(() => {
        const r = (window as unknown as {view3d: HTMLElement}).view3d.shadowRoot!.querySelector('svg.overlay .handle.height')!.getBoundingClientRect();
        return {x: r.x + r.width / 2, y: r.y + r.height / 2};
    });
    await page.mouse.move(up.x, up.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.move(up.x, up.y - 12, {steps: 4});
    await page.mouse.up();
    const high = await dormer();
    expect(high.eave).toBeGreaterThan(wide.eave + 0.05);
    expect(high).toMatchObject({width: wide.width, setback: wide.setback});

    await page.keyboard.press('Escape');
    const d = await doc(page), roof = Object.values(d.roofs)[0]!, slope = (roof.edges.find(e => e.type === 'slope') as {pitch: number}).pitch * Math.PI / 180;
    const base = d.levels.find(l => l.id === roof.levelId)!.elevation, x = Math.min(...roof.footprint.map(q => q.x)) - roof.overhangGable, y = Math.max(...roof.footprint.map(q => q.y)) - 2;
    const verge = await screen(page, [x, base + roof.eave + 2 * Math.tan(slope) + roof.thickness / Math.cos(slope), y]);
    const chosen = () => page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.selection.map(s => s.id));
    await page.mouse.click(verge.x - 20, verge.y);
    expect(await chosen()).toEqual([]);
    await page.mouse.click(verge.x - 4, verge.y);
    expect(await chosen()).toEqual([roof.id]);
});

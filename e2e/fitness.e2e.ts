import {expect, test, type Page} from '@playwright/test';

// A room to train in: the machines say in the panel what room a person needs and draw it on demand, what folds away takes its other size, and all of it is built in 3D by day and by night.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

test('a treadmill folds up, a bench gets its rack with a barbell, and the room to train is a line on the plan', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.evaluate(() => {
        const {editor} = window.sourhouse, levelId = editor.store.levelId;
        editor.store.update('fitness', d => {
            [[0, 0, 8, 0], [8, 0, 8, 6], [8, 6, 0, 6], [0, 6, 0, 0]].forEach(([ax, ay, bx, by], i) => (d.walls[`w${i}`] = {id: `w${i}`, levelId, a: {x: ax!, y: ay!}, b: {x: bx!, y: by!}, thickness: 0.2}));
            const put = (id: string, type: string, x: number, y: number, w: number, dd: number, h: number, more: object = {}) => (d.items[id] = {id, levelId, type, x, y, elevation: 0, rotation: 180, w, d: dd, h, ...more});
            put('t', 'treadmill', 1.2, 1.6, 0.86, 1.85, 1.42);
            put('b', 'weight-bench', 3.2, 5.2, 0.6, 1.3, 0.45);
            put('r', 'rowing-machine', 3, 1.7, 0.52, 2.1, 0.9);
            put('c', 'exercise-bike', 4.2, 1.2, 0.55, 1.02, 1.38);
            put('x', 'cross-trainer', 5.4, 1.5, 0.66, 1.56, 1.64);
            put('p', 'power-rack', 6.6, 4.4, 2.2, 1.35, 2.2);
            put('d', 'dumbbell-rack', 1.2, 5.6, 1.1, 0.55, 0.9);
            put('s', 'punch-bag', 7, 1.2, 0.35, 0.35, 1.65, {elevation: 0.85});
            put('m', 'exercise-mat', 5, 3.2, 0.61, 1.83, 0.006);
            d.items['w'] = {id: 'w', levelId, type: 'wall-bars', x: 0.18, y: 3.5, elevation: 0, rotation: 270, w: 0.9, d: 0.16, h: 2.3};
        });
        editor.setTool('select');
        editor.store.select([{kind: 'item', id: 't'}]);
    });
    const panel = page.locator('sh-inspector'), size = (id: string) => ed<number[]>(page, `const i = editor.store.doc.items.${id}; return [i.w, i.d, i.h]`);
    await expect(panel).toContainText('Laufband');
    await expect(panel).toContainText('Lauffläche');
    await expect(panel).toContainText('1,28 × 0,50 m');
    await expect(panel).toContainText('Platz zum Trainieren');
    await expect(panel).toContainText('1,86 × 3,85 m');
    // the room to train is a line on the plan, and only there when asked for
    const dashes = () => page.locator('sh-plan').evaluate(p => p.shadowRoot!.querySelectorAll('g.item path.dash').length);
    const before = await dashes();
    await panel.locator('button[data-field=room]').click();
    expect(await ed(page, 'return editor.store.doc.items.t.params.room')).toBe(true);
    await expect.poll(dashes).toBe(before + 1);
    // folded up it is half as long and higher, needs no room to run, and unfolds to what it was
    await panel.locator('button[data-field=folded]').click();
    expect(await size('t')).toEqual([0.86, 1, 1.49]);
    await expect.poll(dashes).toBe(before);
    await expect(panel).not.toContainText('1,86 × 3,85 m');
    await panel.locator('button[data-field=folded]').click();
    expect(await size('t')).toEqual([0.86, 1.85, 1.42]);

    await ed(page, "editor.store.select([{kind: 'item', id: 'b'}])");
    await expect(panel).toContainText('Hantelbank');
    await expect(panel).toContainText('Sitzhöhe');
    await panel.locator('button[data-field=rack]').click();
    expect(await size('b')).toEqual([2.2, 1.3, 1.19]);
    await expect(panel).toContainText('Gewicht der Langhantel');
    await expect(panel).toContainText('100 kg');
    await expect(panel).toContainText('3,20 × 1,90 m');

    await ed(page, "editor.store.select([{kind: 'item', id: 'r'}])");
    await expect(panel).toContainText('Rudergerät');
    await panel.locator('button[data-field=upright]').click();
    expect(await size('r')).toEqual([0.52, 0.9, 2.1]);

    await ed(page, "editor.store.select([{kind: 'item', id: 'c'}])");
    await expect(panel).toContainText('Heimtrainer');
    await panel.getByRole('button', {name: 'Indoor-Cycle'}).click();
    expect(await ed(page, 'const i = editor.store.doc.items.c; return [i.w, i.d, i.h, i.params.form]')).toEqual([0.55, 1.2, 1.18, 'cycle']);

    await ed(page, "editor.store.select([{kind: 'item', id: 'p'}])");
    await expect(panel).toContainText('Power-Rack');
    await panel.getByRole('button', {name: 'Kniebeugenständer'}).click();
    expect(await ed(page, 'const i = editor.store.doc.items.p; return [i.w, i.d, i.h, i.params.form]')).toEqual([2.2, 1.2, 1.8, 'stand']);

    await ed(page, "editor.store.select([{kind: 'item', id: 'w'}])");
    await expect(panel).toContainText('Sprossenwand');
    await panel.locator('button[data-field=bar]').click();
    expect(await size('w')).toEqual([0.9, 0.66, 2.3]);
    // its back stays at the wall: it comes out to the front
    expect(await ed<number>(page, 'return editor.store.doc.items.w.x')).toBeCloseTo(0.43, 3);

    // all are built, and lit in the evening the 3D view has its shaders for them
    for (const id of 'tbrcxpdsmw') expect(await ed<number>(page, `return editor.model.parts.filter(p => p.ref.id === '${id}').length`), id).toBeGreaterThan(0);
    await ed(page, 'editor.set({time: 22})');
    await page.waitForTimeout(1200);
    expect(errors).toEqual([]);
});

test('the catalogue has a group Fitness beside Spiel & Hobby, with everything in it', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    await page.locator('sh-tool-rail').getByRole('button', {name: 'Katalog'}).click();
    const panel = page.locator('sh-catalog-panel');
    await panel.locator('nav [data-group=fitness]').click();
    await expect(panel.locator('.crumb b')).toHaveText('Möbel');
    await expect(panel.locator('section[data-group=fitness] h3')).toContainText('Fitness');
    const ids = await panel.locator('section[data-group=fitness] [data-item]').evaluateAll(all => all.map(x => x.getAttribute('data-item')));
    expect(ids).toEqual(['treadmill', 'exercise-bike', 'cross-trainer', 'rowing-machine', 'weight-bench', 'power-rack', 'dumbbell-rack', 'wall-bars', 'punch-bag', 'exercise-mat']);
    await expect(panel.locator('section[data-group=fitness] [data-item=rowing-machine]')).toContainText('Rudergerät');
});

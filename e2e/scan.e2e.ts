// Heights out of a made-up scan: the file, its place by two points, what was found, what is taken, and undo.
import {expect, test, type Page} from '@playwright/test';

/** PLY of a garden that falls 5 % away from a house of 10 × 8 m, scanned turned by 90° and 2 m too high, with a gap. */
function scan(): Buffer {
    const n = 120_000, body = Buffer.alloc(n * 15);
    let s = 7;
    const r = (): number => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < n; i++) {
        let x = -6 + 24 * r(), y = -4 + 24 * r();
        if (x > 12 && y > 14) { x = 4 * r(); y = 9 + 3 * r(); }
        const house = x > 0 && x < 10 && y > 0 && y < 8, z = (house ? 4 : -0.05 * Math.max(0, y - 8)) + 0.02 * (r() - 0.5) + 2;
        // turned: what runs to the right on the plan runs up in the file
        body.writeFloatLE(y, i * 15); body.writeFloatLE(x, i * 15 + 4); body.writeFloatLE(z, i * 15 + 8);
        body.set(house ? [170, 80, 60] : [90, 140 + 40 * r(), 70], i * 15 + 12);
    }
    return Buffer.concat([Buffer.from(`ply\nformat binary_little_endian 1.0\nelement vertex ${n}\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`), body]);
}
async function start(page: Page): Promise<void> {
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor, levelId = store.levelId, c = [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 8}, {x: 0, y: 8}];
        store.update('house', d => {
            c.forEach((a, i) => { d.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.3}; });
            for (const [id, x, y, z, from] of [['m', -5, 19, -0.55, 'measured'], ['e', 5, 15, -2, 'estimated']] as const) d.spots[id] = {id, at: {x, y}, z, from};
        });
    });
}
const card = (page: Page) => page.locator('sh-scan-card [data-card="scan"]');
const under = (page: Page) => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.underlays).map(u => ({x: u.x, y: u.y, rotation: u.rotation, hidden: u.hidden ?? false, width: u.width, height: u.height})));
async function click(page: Page, [x, y]: readonly [number, number]): Promise<void> {
    const at = await page.evaluate(p => (document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-plan') as unknown as {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
    await page.mouse.click(at.x, at.y);
}

test('a scan is laid on the plan by two points, and its heights are taken in one step', async ({page}) => {
    await start(page);
    const chooser = page.waitForEvent('filechooser');
    await page.evaluate(() => window.sourhouse.editor.setTool('scan'));
    await (await chooser).setFiles({name: 'Garten.ply', mimeType: 'application/octet-stream', buffer: scan()});
    await expect(card(page)).toBeVisible({timeout: 20_000});
    const [before] = await under(page);
    expect(before!.width).toBeCloseTo(24, 0);
    // two corners of the house, as they are in the picture and as they are on the plan
    await card(page).locator('[data-act="points"]').click();
    const first = await under(page).then(u => u[0]!);
    // in the file the plan's (x, y) is (y, x) and up is y: the picture shows plan x upwards and plan y to the right
    const inPicture = ([x, y]: readonly [number, number]): [number, number] => [first.x + (y - 8), first.y - (x - 6)];
    for (const p of [[0, 0], [10, 8]] as const) { await click(page, inPicture(p)); await click(page, p); }
    await expect(card(page)).toHaveAttribute('aria-busy', 'false');
    test.info().annotations.push({type: 'place', description: JSON.stringify(await under(page))});
    await expect(card(page).locator('[data-facts]')).toContainText('fehlen Daten');
    await page.screenshot({path: 'test-results/scan-card.png'});
    await card(page).locator('[data-act="take"]').click();
    await expect(card(page)).toHaveCount(0);
    const after = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.spots).map(s => ({...s.at, z: s.z, from: s.from, id: s.id})));
    expect(after.map(s => s.id)).toContain('m');
    expect(after.map(s => s.id)).not.toContain('e');
    const taken = after.filter(s => s.from === 'scan');
    expect(taken.length).toBeGreaterThan(5);
    // lifted to the height that was measured
    for (const s of taken) expect(Math.abs(s.z + 0.05 * Math.max(0, s.y - 8)), `${s.x} ${s.y} ${s.z}`).toBeLessThan(0.08);
    expect((await under(page))[0]!.hidden).toBe(true);
    await page.evaluate(() => window.sourhouse.editor.store.undo());
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.spots).toSorted().join())).toBe('e,m');
});

test('a file without points says so, and "Abbrechen" leaves nothing behind', async ({page}) => {
    await start(page);
    for (const [name, buffer, ok] of [['leer.xyz', Buffer.from('nothing here\n'), false], ['Garten.ply', scan(), true]] as const) {
        const chooser = page.waitForEvent('filechooser');
        await page.evaluate(() => void window.sourhouse.editor.run('scan.open'));
        await (await chooser).setFiles({name, mimeType: 'application/octet-stream', buffer});
        if (!ok) await expect(page.locator('sh-toasts')).toContainText('zu wenige Punkte');
    }
    await expect(card(page)).toBeVisible({timeout: 20_000});
    await card(page).locator('[data-act="cancel"]').click();
    expect(await under(page)).toEqual([]);
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.assets).length)).toBe(0);
});

test('"Hier messen" leads to the guessed height that says most; typed, it is measured and the list gets shorter', async ({page}) => {
    await start(page);
    await page.evaluate(() => {
        const {editor} = window.sourhouse, {store} = editor;
        editor.run('asis.record');
        store.update('plan', d => { d.zones['t'] = {id: 't', levelId: store.levelId, kind: 'paving', polygon: [{x: 2, y: 12}, {x: 8, y: 12}, {x: 8, y: 17}, {x: 2, y: 17}], height: 0, lie: 'level', finish: {material: 'paving-slabs'}}; });
        editor.run('view.quantities');
    });
    const list = page.locator('sh-quantities-panel [data-section="measure"]');
    await expect(list).toContainText('m vom Haus, auf dem Plan unten', {timeout: 15_000});
    await page.screenshot({path: 'test-results/scan-measure.png'});
    await list.locator('[data-measure="0"]').click();
    expect(await page.evaluate(() => window.sourhouse.editor.store.selection[0])).toMatchObject({kind: 'spot', id: 'e'});
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.asIs?.shows)).toBe(true);
    const height = page.locator('sh-inspector sh-number[data-field="z"] input');
    await height.fill('-0,4');
    await height.press('Enter');
    expect(await page.evaluate(() => window.sourhouse.editor.store.doc.spots['e'])).toMatchObject({z: -0.4, from: 'measured'});
    await expect(page.locator('sh-quantities-panel [data-measure]')).toHaveCount(0, {timeout: 15_000});
});

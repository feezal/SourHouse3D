import {readFile} from 'node:fs/promises';
import {expect, test, type Page} from '@playwright/test';
import {stands} from './still-kit.ts';

// The building services of the example house from one end to the other, as somebody goes through them who meets them for the first time: out of sight
// at first, shown, watered by opening the tap, one more sprinkler at the valve box, and out in the files for feezal and for the shop.
const SHOTS = process.env['SH_SHOTS'];
const shot = async (page: Page, name: string): Promise<void> => {
    if (SHOTS) await page.screenshot({path: `${SHOTS}/${name}.png`});
};
async function start(page: Page, layout: '2d' | '3d'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => localStorage.setItem('sh.lang', 'de'));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(layout => {
        window.sourhouse.editor.set({layout, quality: 'low'} as never);
        window.sourhouse.editor.run('file.demo');
    }, layout);
    await expect.poll(() => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.lines).length)).toBeGreaterThan(20);
    return errors;
}
/** the ids of the example are new each time */
const the = (page: Page, type: string) => page.evaluate(type => Object.values(window.sourhouse.editor.store.doc.items).find(i => i.type === type)!.id, type);
const count = (page: Page, css: string) => page.locator('sh-plan').evaluate((v, css) => v.shadowRoot!.querySelectorAll(css).length, css);
const at = (page: Page, x: number, y: number) => page.locator('sh-plan').evaluate((v, p) => (v as HTMLElement & {clientOf(p: {x: number; y: number}): {x: number; y: number}}).clientOf(p), {x, y});
const view = (page: Page, x: number, y: number, scale: number) => page.locator('sh-plan').evaluate((v, to) => (v as HTMLElement & {setViewport(v: object): void}).setViewport(to), {x, y, scale});
/** furniture is drawn with strokes called .line too */
const LINES = '.line:is(.m-power, .m-water, .m-garden, .m-gas, .m-heat, .m-data, .m-air)';
const row = (page: Page, id: string) => page.locator(`sh-level-bar .kind[data-tech="${id}"]`);
const wet = (page: Page) => page.evaluate(async () => {
    const {flowOf} = await import(/* @vite-ignore */ '/src/geom/flow.ts' as string) as {flowOf(d: unknown): {takes: Set<string>}}, {doc} = window.sourhouse.editor.store;
    return [...flowOf(doc).takes].filter(id => doc.items[id]?.type === 'sprinkler-popup').length;
});
const saved = async (page: Page, action: string) => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(id => window.sourhouse.editor.run(id), action)]);
    return {name: file.suggestedFilename(), bytes: await readFile(await file.path())};
};

test('the example house: the garden is shown, hidden and watered, gets one more sprinkler, and goes out as a file', async ({page}) => {
    test.setTimeout(120_000);
    const errors = await start(page, '2d');
    // it opens as quietly as a house without any of it
    await expect(page.locator('sh-plan .p .wall-line').first()).toBeAttached();
    expect(await count(page, LINES)).toBe(0);

    await page.locator('sh-level-bar .tech').hover();
    await row(page, 'garden').locator('.lines').click();
    await expect.poll(() => count(page, '.line.m-garden')).toBe(6);
    expect(await count(page, LINES)).toBe(6);
    await shot(page, 'plan-garden');
    const box = await the(page, 'valve-box'), tap = await the(page, 'outdoor-tap');
    await row(page, 'garden').locator('.things').click();
    await row(page, 'garden').locator('.lines').click();
    await expect.poll(() => count(page, LINES)).toBe(0);
    await row(page, 'garden').locator('.things').click();

    // what runs: nothing, and the line above says why and opens it
    await row(page, 'garden').locator('.flow').click();
    const line = page.locator('sh-flow-line');
    await expect(line).toContainText('„Außenwasserhahn“ ist zu');
    expect(await wet(page)).toBe(0);
    await line.locator('#flow-open').click();
    await expect(line).not.toContainText('ist zu');
    expect(await page.evaluate(id => window.sourhouse.editor.store.doc.items[id]!.params!['open'], tap)).toBe(true);
    expect(await wet(page)).toBe(2);
    await expect(page.locator('sh-plan .rain').first()).toBeAttached();
    await shot(page, 'plan-flow');

    // one more sprinkler, and a hose from the free outlet of the box: a typed length, then onto its connection
    await view(page, 7.5, 12, 110);
    await page.evaluate(async () => {
        const {placeItem} = await import(/* @vite-ignore */ '/src/ui/start.ts' as string) as {placeItem(e: unknown, type: string): void};
        placeItem(window.sourhouse.editor, 'sprinkler-popup');
    });
    const to = await at(page, 12.4, 12.9);
    await page.mouse.move(to.x - 12, to.y + 12);
    await page.mouse.move(to.x, to.y, {steps: 3});
    await page.mouse.down();
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.items).filter(i => i.type === 'sprinkler-popup').length)).toBe(4);
    await page.keyboard.press('Escape');
    const fresh = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.items).filter(i => i.type === 'sprinkler-popup').at(-1)!);
    const ports = (id: string) => page.evaluate(async id => {
        const {portsOf} = await import(/* @vite-ignore */ '/src/catalog/tech.ts' as string) as {portsOf(i: unknown): {id: string; at: number[]}[]};
        return Object.fromEntries(portsOf(window.sourhouse.editor.store.doc.items[id]).map(p => [p.id, {x: p.at[0]!, y: p.at[2]!}]));
    }, id);
    const out = (await ports(box))['out4']!, before = await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.lines));
    await page.keyboard.press('l');
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.tool?.id)).toBe('line');
    const click = async (x: number, y: number) => {
        const p = await at(page, x, y);
        await page.mouse.move(p.x - 6, p.y + 2);
        await page.mouse.move(p.x, p.y, {steps: 3});
        await page.mouse.down();
        await page.mouse.up();
    };
    await click(out.x, out.y);
    const away = await at(page, out.x + 0.01, out.y - 1.2);
    await page.mouse.move(away.x, away.y, {steps: 4});
    await page.keyboard.type('0,85');
    await page.keyboard.press('Enter');
    await click(fresh.x, fresh.y);
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(was => Object.keys(window.sourhouse.editor.store.doc.lines).filter(id => !was.includes(id)).length, before)).toBe(1);
    const hose = await page.evaluate(was => Object.values(window.sourhouse.editor.store.doc.lines).find(l => !was.includes(l.id))!, before);
    await shot(page, 'plan-hose');
    expect([hose.medium, hose.kind, hose.from, hose.to]).toEqual(['garden', 'hose', {item: box, port: 'out4'}, {item: fresh.id, port: 'in'}]);
    const long = hose.points.slice(1).map((p, i) => Math.hypot(p.x - hose.points[i]!.x, p.y - hose.points[i]!.y, p.z - hose.points[i]!.z));
    expect(long.some(l => Math.abs(l - 0.85) < 1e-4), JSON.stringify(long)).toBe(true);

    // its valve is a click in the box's panel
    await page.keyboard.press('Escape');
    await page.evaluate(id => { window.sourhouse.editor.setTool('select'); window.sourhouse.editor.store.select([{kind: 'item', id}]); }, box);
    await page.locator('sh-inspector [data-section=gates] [data-field=open4]').click();
    expect(await wet(page)).toBe(3);

    // the file for feezal says what the hose joins
    const glb = (await saved(page, 'file.export.feezal')).bytes, json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {nodes: {extras?: Record<string, unknown>}[]; scenes: {extras?: Record<string, unknown>}[]};
    const house = [...json.scenes, ...json.nodes].map(n => n.extras?.['installation']).find(Boolean) as {lines: {id: string; kind: string; length: number; from: unknown; to: unknown}[]};
    expect(house.lines).toHaveLength(before.length + 1);
    const told = house.lines.find(l => l.id === hose.id)!;
    expect([told.kind, told.from, told.to]).toEqual(['hose', {piece: box, port: 'out4'}, {piece: fresh.id, port: 'in'}]);
    expect(told.length).toBeCloseTo(long.reduce((s, l) => s + l, 0), 2);

    // and the list for the shop has one sprinkler more
    const list = await saved(page, 'file.export.material');
    expect(list.name).toBe('Beispielhaus Materialliste.csv');
    const text = list.bytes.toString('utf8');
    expect(text.startsWith('\uFEFFBereich;Bezeichnung;')).toBe(true);
    expect(text).toContain('Bewässerung & Pool;Versenkregner;;4;');
    expect(text).toMatch(/Bewässerung & Pool;Gartenschlauch;19;2;\d+,\d\r\n/);
    expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
    test.use({viewport: {width: 390, height: 780}, hasTouch: true, isMobile: true});
    test('the garden’s flow view from the card, and the tap opened above the house', async ({page}) => {
        const errors = await start(page, '3d');
        await page.locator('sh-app nav [data-tab="3d"]').tap();
        await stands(page, 1000);
        await page.locator('sh-level-bar .tech').tap();
        await expect(row(page, 'garden').locator('.lines .num')).toHaveText(/^\d+ m$/);
        await row(page, 'garden').locator('.flow').tap();
        // the card makes room for the house
        await expect(page.locator('sh-level-bar .card')).toHaveCount(0);
        const line = page.locator('sh-flow-line');
        await expect(line).toContainText('„Außenwasserhahn“ ist zu');
        await shot(page, 'phone-shut');
        await line.locator('#flow-open').tap();
        // everything is locked on a phone: it asks, and goes on with what was wanted
        await expect(line).toContainText('ist zu');
        await page.locator('sh-toasts').getByRole('button', {name: 'Entsperren'}).tap();
        await expect(line).not.toContainText('ist zu');
        expect(await wet(page)).toBe(2);
        const {right} = await line.evaluate(l => l.getBoundingClientRect());
        expect(right).toBeLessThanOrEqual(390);
        await stands(page, 800);
        await shot(page, 'phone-flow');
        expect(errors).toEqual([]);
    });
});

import {expect, test, type Page} from '@playwright/test';
import type {HomeDoc, Pt, Underlay} from '../src/model/types.ts';

interface Win { sourhouse: {editor: {store: {doc: HomeDoc; levelId: string; selection: {kind: string; id: string}[]; setLevel(id: string): void}; tool: {id: string}; run(id: string): void; set(p: object): void}} }
type Plan = HTMLElement & {clientOf(p: Pt): Pt};

/** The drawing on the test sheet, in its pixels: an outline whose upper wall is 8.52 m long. */
const SHEET = {w: 1600, h: 1200}, HOUSE = {x: 300, y: 250, w: 1000, h: 700}, LENGTH = 8.52;

async function open(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => (window as unknown as Win).sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => (window as unknown as Win).sourhouse.editor.set({layout: '2d'}));
    return errors;
}
const doc = (page: Page) => page.evaluate(() => (window as unknown as Win).sourhouse.editor.store.doc);
const underlays = async (page: Page): Promise<Underlay[]> => Object.values((await doc(page)).underlays);
const tool = (page: Page) => page.evaluate(() => (window as unknown as Win).sourhouse.editor.tool.id);
const run = (page: Page, id: string) => page.evaluate(i => (window as unknown as Win).sourhouse.editor.run(i), id);

/** Drops a file on the window, as from the desktop. */
async function drop(page: Page, name: string, base64: string): Promise<void> {
    await page.evaluate(async ([n, b]) => {
        const data = new DataTransfer(), bytes = Uint8Array.from(atob(b!), c => c.charCodeAt(0));
        data.items.add(new File([bytes], n!));
        const to = document.querySelector('sh-app')!;
        for (const type of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true, composed: true}));
    }, [name, base64]);
}
const drawing = (page: Page, turn = 0): Promise<string> => page.evaluate(([s, h, w]) => {
    const c = document.createElement('canvas');
    c.width = s.w;
    c.height = s.h;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, s.w, s.h);
    g.translate(h.x, h.y);
    g.rotate((w * Math.PI) / 180);
    g.lineWidth = 6;
    g.strokeRect(0, 0, h.w, h.h);
    g.strokeRect(24, 24, h.w - 48, h.h - 48);
    g.beginPath();
    g.moveTo(420, 24);
    g.lineTo(420, h.h - 24);
    g.moveTo(420, 330);
    g.lineTo(h.w - 24, 330);
    g.stroke();
    g.fillStyle = '#000';
    g.font = '34px sans-serif';
    g.fillText('Wohnen', 620, 520);
    g.fillText('8,52', 460, -24);
    return c.toDataURL('image/png').split(',')[1]!;
}, [SHEET, HOUSE, turn] as const);

/** where a pixel of the sheet is on the plan, and on the screen */
function onPlan(u: Underlay, px: number, py: number): Pt {
    const x = (px / SHEET.w - 0.5) * u.width, y = (py / SHEET.h - 0.5) * u.height, w = (u.rotation * Math.PI) / 180;
    return {x: u.x + x * Math.cos(w) - y * Math.sin(w), y: u.y + x * Math.sin(w) + y * Math.cos(w)};
}
async function pointAt(page: Page, p: Pt): Promise<void> {
    const at = await page.evaluate(q => {
        const find = (root: Document | ShadowRoot): Plan | null => {
            for (const e of root.querySelectorAll('*')) {
                if (e.localName === 'sh-plan') return e as Plan;
                const x = e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        return find(document)!.clientOf(q);
    }, p);
    await page.mouse.move(at.x, at.y, {steps: 4});
}
async function click(page: Page, p: Pt): Promise<void> {
    await pointAt(page, p);
    await page.mouse.down();
    await page.mouse.up();
}
async function layUnder(page: Page, turn = 0): Promise<void> {
    await drop(page, 'Erdgeschoss.png', await drawing(page, turn));
    await expect.poll(() => tool(page)).toBe('underlay');
    await expect(page.locator('sh-plan .plan-picture')).toBeVisible();
    await page.waitForTimeout(200);
}
const corner = (dx = 0, dy = 0, turn = 0): [number, number] => {
    const w = (turn * Math.PI) / 180;
    return [HOUSE.x + dx * Math.cos(w) - dy * Math.sin(w), HOUSE.y + dx * Math.sin(w) + dy * Math.cos(w)];
};

test('a dropped picture gets its scale from two clicks and a number, and a wall traced over it is exact', async ({page}) => {
    const errors = await open(page);
    await layUnder(page);
    let [u] = await underlays(page);
    expect(u).toMatchObject({name: 'Erdgeschoss', locked: true, opacity: 0.4});

    await click(page, onPlan(u!, ...corner()));
    await pointAt(page, onPlan(u!, ...corner(HOUSE.w)));
    await expect(page.locator('sh-loupe svg')).toBeVisible();
    await click(page, onPlan(u!, ...corner(HOUSE.w)));
    await expect(page.locator('sh-loupe svg')).toHaveCount(0);
    await page.keyboard.type('8,52');
    await page.keyboard.press('Enter');
    await expect.poll(() => tool(page)).toBe('select');
    [u] = await underlays(page);
    const a = onPlan(u!, ...corner()), b = onPlan(u!, ...corner(HOUSE.w));
    // the points are as exact as the pixels of the screen they were clicked on
    expect(Math.abs(b.x - a.x - LENGTH)).toBeLessThan(0.04);

    await page.waitForTimeout(100);
    await run(page, 'view.fit');
    await page.waitForTimeout(100);
    await run(page, 'tool.wall');
    await click(page, a);
    await pointAt(page, b);
    await page.keyboard.type('8,52');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    const walls = Object.values((await doc(page)).walls);
    expect(walls).toHaveLength(1);
    const w = walls[0]!;
    expect(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y)).toBeCloseTo(LENGTH, 4);
    expect(w.a.y).toBeCloseTo(w.b.y, 6);
    expect(errors).toEqual([]);
});

test('a crooked scan is set straight with one more click, moved when unlocked, faded, hidden and removed', async ({page}) => {
    const errors = await open(page);
    await layUnder(page, 2);
    let [u] = await underlays(page);
    await click(page, onPlan(u!, ...corner(0, 0, 2)));
    await click(page, onPlan(u!, ...corner(HOUSE.w, 0, 2)));
    await page.keyboard.type('852');
    await page.keyboard.press('Enter');
    await page.locator('sh-toasts button', {hasText: 'Gerade richten'}).click();
    [u] = await underlays(page);
    expect(Math.abs(u!.rotation - 358)).toBeLessThan(0.3);
    const a = onPlan(u!, ...corner(0, 0, 2)), b = onPlan(u!, ...corner(HOUSE.w, 0, 2));
    expect(Math.abs(b.y - a.y)).toBeLessThan(0.04);
    expect(Math.abs(b.x - a.x - LENGTH)).toBeLessThan(0.05);

    // locked: a drag over it does not take it along
    // not in its middle: there its width stands, as a button
    const middle = onPlan(u!, 900, 750), drag = async () => {
        await pointAt(page, middle);
        await page.mouse.down();
        await pointAt(page, {x: middle.x + 1, y: middle.y});
        await page.mouse.up();
    };
    await drag();
    expect((await underlays(page))[0]!.x).toBe(u!.x);
    await page.locator('sh-inspector [data-underlay]').click();
    await page.locator('sh-inspector [data-field="locked"]').click();
    await drag();
    expect((await underlays(page))[0]!.x).toBeCloseTo(u!.x + 1, 1);

    const opacity = page.locator('sh-inspector [data-field="opacity"] input');
    await opacity.fill('70');
    await opacity.press('Enter');
    expect((await underlays(page))[0]!.opacity).toBeCloseTo(0.7);
    await page.locator('sh-inspector [data-field="visible"]').click();
    await expect(page.locator('sh-plan .plan-picture')).toHaveCount(0);
    await page.locator('sh-inspector [data-field="visible"]').click();
    await expect(page.locator('sh-plan .plan-picture')).toHaveCount(1);
    await page.locator('sh-inspector [data-act="delete"]').click();
    const d = await doc(page);
    expect(d.underlays).toEqual({});
    expect(d.assets).toEqual({});
    expect(errors).toEqual([]);
});

test('a point of the picture is laid onto a corner of the house, and the sheet of the next storey follows', async ({page}) => {
    const errors = await open(page);
    // a wall from 0/0 to 8.52/0
    await page.evaluate(() => {
        const s = (window as unknown as {sourhouse: {editor: {store: {levelId: string; update(l: string, f: (d: HomeDoc) => void): void}}}}).sourhouse.editor.store;
        s.update('wall', d => { d.walls['w'] = {id: 'w', levelId: s.levelId, a: {x: 0, y: 0}, b: {x: 8.52, y: 0}, thickness: 0.2}; });
    });
    await layUnder(page);
    await page.keyboard.press('Escape');
    let [u] = await underlays(page);
    await run(page, 'underlay.place');
    await click(page, onPlan(u!, ...corner(0, HOUSE.h)));
    // a little beside the wall's end: it is caught there
    await click(page, {x: 0.03, y: -0.02});
    [u] = await underlays(page);
    const at = onPlan(u!, ...corner(0, HOUSE.h));
    expect(Math.min(...[{x: 0, y: 0}, {x: 0, y: 0.1}, {x: 0, y: -0.1}].map(q => Math.hypot(at.x - q.x, at.y - q.y)))).toBeLessThan(0.04);
    expect(await tool(page)).toBe('select');

    await run(page, 'level.add.above');
    await drop(page, 'Obergeschoss.png', await drawing(page));
    await expect.poll(async () => (await underlays(page)).length).toBe(2);
    const [, up] = await underlays(page);
    expect(up).toMatchObject({name: 'Obergeschoss', x: u!.x, y: u!.y, width: u!.width, height: u!.height});
    expect(up!.levelId).not.toBe(u!.levelId);
    expect(await tool(page)).toBe('select');
    expect(errors).toEqual([]);
});

test('a scan that is too large is made smaller', async ({page}) => {
    await open(page);
    await drop(page, 'gross.jpg', await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 6000;
        c.height = 3000;
        c.getContext('2d')!.fillRect(100, 100, 3000, 50);
        return c.toDataURL('image/jpeg').split(',')[1]!;
    }));
    const picture = page.locator('sh-plan .plan-picture');
    await expect(picture).toBeVisible();
    expect(await picture.evaluate(async e => {
        const b = await createImageBitmap(await (await fetch(e.getAttribute('href')!)).blob());
        return [b.width, b.height];
    })).toEqual([4096, 2048]);
});

/** Two A4 pages, a line and a word in a font that is not in the file. */
function pdf(): string {
    const page = (n: number): string => `0.5 w 60 60 700 400 re S BT /F1 40 Tf 100 ${n * 100} Td (Blatt ${n}) Tj ET`;
    const parts = [
        '<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 5 0 R]/Count 2>>',
        ...[1, 2].flatMap(n => [
            `<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Contents ${2 + 2 * n} 0 R/Resources<</Font<</F1 7 0 R>>>>>>`,
            `<</Length ${page(n).length}>>stream\n${page(n)}\nendstream`,
        ]),
        '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
    ];
    let s = '%PDF-1.4\n';
    const at = parts.map((p, i) => { const o = s.length; s += `${i + 1} 0 obj${p}endobj\n`; return o; });
    const xref = s.length;
    s += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${at.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${parts.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
    return Buffer.from(s, 'latin1').toString('base64');
}

test('a PDF asks for its page and comes at 1 : 100, without anything from the network', async ({page, baseURL}) => {
    const errors = await open(page), foreign: string[] = [];
    page.on('request', r => /^https?:/.test(r.url()) && !r.url().startsWith(baseURL!) && foreign.push(r.url()));
    await drop(page, 'Plan.pdf', pdf());
    const second = page.locator('sh-pdf-pages [data-page="2"]').first();
    await expect(second.locator('canvas[data-drawn]')).toBeVisible();
    await second.click();
    await expect.poll(() => tool(page)).toBe('underlay');
    await expect(page.locator('sh-plan .plan-picture')).toBeVisible();
    const [u] = await underlays(page), d = await doc(page);
    expect(u!.name).toBe('Plan · Seite 2');
    expect(u!.width).toBeCloseTo(29.7, 1);
    expect(u!.height).toBeCloseTo(20.99, 1);
    expect(d.assets[u!.assetId]).toMatchObject({kind: 'image', format: 'png'});
    expect(foreign).toEqual([]);
    expect(errors).toEqual([]);
});

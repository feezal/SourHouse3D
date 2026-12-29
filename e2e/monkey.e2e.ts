// Random hands on the running program: clicks, drags, keys, typed numbers, undo in the middle of a drag, storeys, layouts, themes.
// Always the same seeds. Longer: MONKEY=600 (steps) MONKEY_SEEDS=1,2,3 SH_PORT=… npx playwright test e2e/monkey.e2e.ts
import {expect, test, type Page} from '@playwright/test';
import {rng} from '../test/rng.ts';

const steps = Number(process.env['MONKEY'] ?? 120), seeds = (process.env['MONKEY_SEEDS'] ?? '1,2').split(',').map(Number);

interface State { busy: boolean; pressed: string; problems: string[]; buffers: number; textures: number; undo: number }
const state = (page: Page): Promise<State> => page.evaluate(async () => {
    const {readHome} = await import('/src/io/validate.ts' as string) as {readHome(d: unknown): {problems: string[]}};
    const {store, tool} = window.sourhouse.editor, gl = (window as unknown as {gl: {buffers: number; textures: number}}).gl;
    return {busy: store.busy, pressed: tool?.id ?? '', problems: readHome(JSON.parse(JSON.stringify(store.doc))).problems, ...gl, undo: store.steps(1000).length};
});

for (const seed of seeds) test(`${steps} random steps of a hand, seed ${seed}`, async ({page}) => {
    test.setTimeout(60_000 + steps * 1500);
    const r = rng(seed), int = (n: number) => Math.floor(r() * n), one = <T>(list: readonly T[]): T => list[int(list.length)]!;
    const errors: string[] = [], log: string[] = [];
    page.on('pageerror', e => errors.push(`${e.stack ?? e}`));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    page.on('dialog', d => void d.accept());
    page.on('download', d => void d.cancel());
    await page.addInitScript(() => {
        // what lies on the graphics card
        const gl = {buffers: 0, textures: 0}, p = WebGL2RenderingContext.prototype;
        (window as unknown as {gl: object}).gl = gl;
        for (const [make, drop, key] of [['createBuffer', 'deleteBuffer', 'buffers'], ['createTexture', 'deleteTexture', 'textures']] as const) {
            const a = p[make] as () => WebGLBuffer, b = p[drop] as (x: WebGLBuffer | null) => void;
            (p as unknown as Record<string, unknown>)[make] = function (this: WebGL2RenderingContext) { gl[key]++; return a.call(this); };
            (p as unknown as Record<string, unknown>)[drop] = function (this: WebGL2RenderingContext, x: WebGLBuffer | null) { if (x) gl[key]--; b.call(this, x); };
        }
        // headless Chromium never ends the drag of a selected text
        addEventListener('dragstart', e => e.preventDefault(), true);
        delete (window as {showSaveFilePicker?: unknown}).showSaveFilePicker;
        delete (window as {showOpenFilePicker?: unknown}).showOpenFilePicker;
    });
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
    if (seed % 2) await page.evaluate(() => window.sourhouse.editor.run('file.demo'));
    else await page.evaluate(async () => {
        const {addHouseBlock} = await import('/src/model/commands/index.ts' as string) as {addHouseBlock(d: unknown, r: object): void};
        window.sourhouse.editor.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8, rotation: 7.3}));
    });
    await page.waitForTimeout(800);
    // walks, dialogs of the system and what leaves the house are other tests' business
    const actions = await page.evaluate(() => [...window.sourhouse.editor.actions.values()].filter(a => a.group !== 'file' && a.group !== 'help' && !/walk/.test(a.id)).map(a => a.id));
    // mostly where the house is in plan and 3D, not at the panels
    const at = () => (r() < 0.8 ? {x: 120 + int(960), y: 160 + int(560)} : {x: 60 + int(1320), y: 70 + int(780)});
    const {mouse, keyboard} = page;
    const drag = async (inTheMiddle?: () => Promise<unknown>) => {
        const a = at(), b = {x: a.x + int(500) - 250, y: a.y + int(400) - 200}, n = 2 + int(6);
        await mouse.move(a.x, a.y);
        await mouse.down();
        for (let i = 1; i <= n; i++) {
            await mouse.move(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n);
            if (inTheMiddle && i === n >> 1) await inTheMiddle();
        }
        await mouse.up();
    };
    const keys = ['w', 'r', 'v', 'd', 'f', 'b', 'g', 't', 'm', 'Delete', 'Control+z', 'Control+Shift+z', 'Control+d', 'Control+c', 'Control+v', 'Control+a', 'Enter', 'Escape', 'Tab', 'PageUp', 'PageDown',
        'ArrowLeft', 'ArrowUp', 'Shift+ArrowRight', 'Backspace', 'Space', 'Control+PageUp', 'Control+PageDown', 'Shift+h', 'Home', '1', '2', '3', '?'];
    const moves: [string, () => Promise<unknown>][] = [
        ['click', async () => { const p = at(); await mouse.click(p.x, p.y); }],
        ['click', async () => { const p = at(); await keyboard.down('Shift'); await mouse.click(p.x, p.y); await keyboard.up('Shift'); }],
        ['double', async () => { const p = at(); await mouse.dblclick(p.x, p.y); }],
        ['right', async () => { const p = at(); await mouse.click(p.x, p.y, {button: 'right'}); }],
        ['drag', () => drag()], ['drag', () => drag()], ['drag', () => drag()],
        ['drag undo', () => drag(() => keyboard.press('Control+z'))],
        ['drag escape', () => drag(() => keyboard.press('Escape'))],
        ['drag delete', () => drag(() => keyboard.press('Delete'))],
        ['drag key', () => drag(() => keyboard.press(one(keys)))],
        ['drag action', () => { const a = one(actions); return drag(() => page.evaluate(a => window.sourhouse.editor.run(a), a)); }],
        ['wheel', async () => { const p = at(); await mouse.move(p.x, p.y); await mouse.wheel(0, int(600) - 300); }],
        ['key', () => keyboard.press(one(keys))], ['key', () => keyboard.press(one(keys))],
        ['type', async () => { for (const c of one(['3', '4,25', '0', '-1', '1200', '99999', '2*', 'abc'])) await keyboard.press(c === '*' ? 'Shift+*' : c); await keyboard.press(one(['Enter', 'Tab', 'Escape'])); }],
        ['tool', () => page.evaluate(([n]) => { const e = window.sourhouse.editor, l = [...e.tools.keys()]; e.setTool(l[n! % l.length]!); }, [int(1000)])],
        ['action', () => { const a = one(actions); log.push(a); return page.evaluate(a => window.sourhouse.editor.run(a), a); }],
        ['settings', () => page.evaluate(([l, t, s]) => window.sourhouse.editor.set({layout: (['2d', '3d', 'split'] as const)[l!]!, theme: (['light', 'dark'] as const)[t!]!, levels: (['current', 'all', 'exploded'] as const)[s!]!}), [int(3), int(2), int(3)])],
        ['select', () => page.evaluate(([n]) => {
            const {store} = window.sourhouse.editor, all = (['walls', 'openings', 'rooms', 'roofs', 'dormers', 'roofWindows', 'stairs', 'items', 'zones', 'barriers'] as const)
                .flatMap(k => Object.keys(store.doc[k]).map(id => ({kind: k.slice(0, -1) as 'wall', id})));
            if (all.length) store.select([all[n! % all.length]!]);
        }, [int(1e6)])],
    ];
    const tidy = async () => {
        await mouse.up();
        for (let i = 0; i < 4; i++) await keyboard.press('Escape');
        // the picker commits, a tool gives up: whatever was open is closed now
        await page.evaluate(() => window.sourhouse.editor.setTool('select'));
    };
    let first: State | null = null;
    const cdp = await page.context().newCDPSession(page);
    cdp.on('Debugger.paused', e => {
        errors.push(`hangs: ${e.callFrames.slice(0, 12).map(f => `${f.functionName} ${f.url.split('/').slice(-2).join('/')}:${f.location.lineNumber + 1}`).join(' < ')}`);
        console.log(errors.at(-1));
        void cdp.send('Debugger.resume').catch(() => undefined);
    });
    await cdp.send('Debugger.enable');
    for (let i = 0; i < steps; i++) {
        const [name, go] = one(moves);
        log.push(name);
        if (process.env['MONKEY_LOG']) console.log(i, name, log.at(-2));
        const from = Date.now();
        // a page that hangs says where
        const stuck = setTimeout(() => void cdp.send('Debugger.pause').catch(() => undefined), 8000);
        await go();
        clearTimeout(stuck);
        if (i % 10 === 9) {
            await tidy();
            const s = await state(page), what = `step ${i}, seed ${seed}: ${log.slice(-14).join(', ')}`;
            expect(errors, what).toEqual([]);
            expect(s.busy, what).toBe(false);
            expect(s.problems, what).toEqual([]);
        }
        expect(Date.now() - from, `step ${i} ${name}: ${log.slice(-14).join(', ')}`).toBeLessThan(6000);
        if (i % 200 === 199) {
            const s = await state(page);
            console.log(`seed ${seed}, step ${i + 1}: undo ${s.undo}, buffers ${s.buffers}, textures ${s.textures}`);
        }
        if (i === Math.min(60, steps >> 1)) first = await state(page);
    }
    // all the way back and forward again, then everything drawn once more: what is on the graphics card may not have grown without end
    const there = await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        while (store.canRedo) store.redo();
        const was = store.doc;
        while (store.canUndo) store.undo();
        while (store.canRedo) store.redo();
        return store.doc === was;
    });
    expect(there).toBe(true);
    await page.waitForTimeout(500);
    const last = await state(page);
    console.log(`seed ${seed}: undo ${last.undo}, buffers ${first!.buffers} → ${last.buffers}, textures ${first!.textures} → ${last.textures}`);
    expect(errors).toEqual([]);
});

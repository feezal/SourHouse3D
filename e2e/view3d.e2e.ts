import {expect, test, type Page} from '@playwright/test';

/** Draws nothing itself: a small house put into the document, the 3D view over the whole window. */
async function house(page: Page): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => {
        const {editor} = window.sourhouse;
        const doc = structuredClone(editor.store.doc), levelId = doc.levels[0]!.id;
        const c = [[0, 0], [8, 0], [8, 6], [0, 6]].map(([x, y]) => ({x: x!, y: y!}));
        c.forEach((a, i) => (doc.walls[`w${i}`] = {id: `w${i}`, levelId, a, b: c[(i + 1) % 4]!, thickness: 0.365}));
        doc.items.bookcase = {id: 'bookcase', levelId, type: 'bookcase-modular', x: 4, y: 3, elevation: 0, rotation: 0, w: 0.8, d: 0.28, h: 2.02};
        editor.store.load(doc);
        editor.setTool('select');
        const find = (r: ParentNode): HTMLElement | null => {
            for (const e of r.querySelectorAll<HTMLElement>('*')) {
                if (e.localName === 'sh-view3d') return e;
                const x = e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        const v = find(document)!;
        v.id = 'v';
        v.style.cssText = 'position:fixed;inset:0;z-index:1000';
    });
    await page.waitForTimeout(600);
    return errors;
}
/** where a world point is on the screen */
const at = (page: Page, x: number, y: number, z: number) => page.evaluate(([x, y, z]) => {
    const find = (r: ParentNode): HTMLElement | null => {
        for (const e of r.querySelectorAll<HTMLElement>('*')) {
            if (e.localName === 'sh-view3d') return e;
            const v = e.shadowRoot && find(e.shadowRoot);
            if (v) return v;
        }
        return null;
    };
    const {camera} = (find(document) as HTMLElementTagNameMap['sh-view3d']).rig;
    const p = camera.position.clone().set(x!, y!, z!).project(camera);
    return {x: ((p.x + 1) / 2) * innerWidth, y: ((1 - p.y) / 2) * innerHeight};
}, [x, y, z]);

test('shows the house, picks a piece of furniture and gives tools exact plan points', async ({page}) => {
    const errors = await house(page);
    const p = await at(page, 4, 1, 3.14);
    await page.mouse.move(p.x, p.y);
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.store.hover?.id)).toBe('bookcase');
    const q = await at(page, 3.5, 0, 3.6);
    await page.mouse.move(q.x, q.y);
    await expect.poll(() => page.evaluate(() => window.sourhouse.editor.lastPointer?.p.x ?? 0)).toBeCloseTo(3.5, 1);
    expect(await page.evaluate(() => window.sourhouse.editor.lastPointer?.p.y)).toBeCloseTo(3.6, 1);
    expect(errors).toEqual([]);
});

test('turns with the right button around what is under the pointer, zooms to it, flies to the top', async ({page}) => {
    await house(page);
    const before = await at(page, 4, 1, 3);
    await page.mouse.move(before.x, before.y);
    await page.mouse.down({button: 'right'});
    await page.mouse.move(before.x + 200, before.y, {steps: 6});
    await page.waitForTimeout(100);
    await page.mouse.up({button: 'right'});
    await page.waitForTimeout(300);
    const after = await at(page, 4, 1, 3);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(60);
    const a0 = await at(page, 0, 0, 0), b0 = await at(page, 8, 0, 6);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(500);
    const a1 = await at(page, 0, 0, 0), b1 = await at(page, 8, 0, 6);
    expect(Math.hypot(a1.x - b1.x, a1.y - b1.y)).toBeGreaterThan(1.2 * Math.hypot(a0.x - b0.x, a0.y - b0.y));
    await page.evaluate(() => window.sourhouse.editor.lookAt({to: 'top'}));
    await page.waitForTimeout(700);
    // like the plan: x to the right, y down
    const o = await at(page, 0, 0, 0), x = await at(page, 8, 0, 0), y = await at(page, 0, 0, 6);
    expect(x.x).toBeGreaterThan(o.x + 100);
    expect(Math.abs(x.y - o.y)).toBeLessThan(2);
    expect(y.y).toBeGreaterThan(o.y + 100);
});

test('walks with W and comes back with Esc', async ({page}) => {
    const errors = await house(page);
    await page.evaluate(() => window.sourhouse.editor.set({camera: 'walk'}));
    await page.waitForTimeout(900);
    const pos = () => page.evaluate(() => {
        const find = (r: ParentNode): HTMLElement | null => {
            for (const e of r.querySelectorAll<HTMLElement>('*')) {
                if (e.localName === 'sh-view3d') return e;
                const v = e.shadowRoot && find(e.shadowRoot);
                if (v) return v;
            }
            return null;
        };
        return (find(document) as HTMLElementTagNameMap['sh-view3d']).rig.position.toArray();
    });
    const a = await pos();
    await page.keyboard.down('w');
    // on a busy machine the flight into the room takes longer than its time
    await expect.poll(async () => { const b = await pos(); return Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!); }).toBeGreaterThan(0.2);
    await page.keyboard.up('w');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.sourhouse.editor.settings.camera)).toBe('orbit');
    expect(errors).toEqual([]);
});

test('the example house: storeys, a picture of it, a drop from the catalogue, and it moves smoothly', async ({page}) => {
    const errors = await house(page);
    const got = await page.evaluate(async () => {
        const {editor} = window.sourhouse, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
        const {demoHome} = await import('/src/model/demo.ts' as string) as {demoHome(): typeof editor.store.doc};
        const find = (r: ParentNode): HTMLElement | null => {
            for (const e of r.querySelectorAll<HTMLElement>('*')) {
                if (e.localName === 'sh-view3d') return e;
                const v = e.shadowRoot && find(e.shadowRoot);
                if (v) return v;
            }
            return null;
        };
        const view = find(document) as HTMLElementTagNameMap['sh-view3d'], {rig} = view;
        editor.store.load(structuredClone(demoHome()));
        await wait(1500);
        for (const levels of ['exploded', 'all', 'current'] as const) {
            editor.set({levels});
            editor.lookAt({to: 'fit'});
            await wait(500);
        }
        editor.store.setLevel(editor.store.doc.levels.at(-1)!.id);
        await wait(500);
        const shot = await view.screenshot(800, 500), picture = shot && await createImageBitmap(shot);

        const before = Object.keys(editor.store.doc.items).length, data = new DataTransfer(), r = view.getBoundingClientRect();
        editor.setTool('item', {type: 'armchair'});
        data.setData('application/x-sourhouse-item', 'armchair');
        const canvas = view.shadowRoot!.querySelector('canvas')!;
        for (const type of ['dragenter', 'dragover', 'drop']) {
            canvas.dispatchEvent(new DragEvent(type, {dataTransfer: data, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, composed: true, cancelable: true}));
            await wait(100);
        }
        const dropped = Object.keys(editor.store.doc.items).length - before;

        const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
        const card = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
        const frames: number[] = [];
        for (let i = 0, last = performance.now(); i < 80; i++) {
            await new Promise(requestAnimationFrame);
            rig.yaw += 0.01;
            view.invalidate();
            const now = performance.now();
            frames.push(now - last);
            last = now;
        }
        return {size: [picture?.width, picture?.height], dropped, card, frame: frames.toSorted((a, b) => a - b)[40]!};
    });
    expect(got.size).toEqual([800, 500]);
    expect(got.dropped).toBe(1);
    // software renderers draw, but not in time
    if (!/swiftshader|llvmpipe/i.test(got.card)) expect(got.frame).toBeLessThan(25);
    expect(errors).toEqual([]);
});

test('two fingers zoom', async ({page}) => {
    const errors = await house(page);
    const spread = async () => {
        const a = await at(page, 0, 0, 0), b = await at(page, 8, 0, 6);
        return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const before = await spread(), touch = await page.context().newCDPSession(page), {width, height} = page.viewportSize()!;
    const put = (type: 'touchStart' | 'touchMove' | 'touchEnd', d: number) => touch.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{x: width / 2 - d, y: height / 2, id: 1}, {x: width / 2 + d, y: height / 2, id: 2}],
    });
    await put('touchStart', 60);
    for (let d = 70; d <= 120; d += 10) await put('touchMove', d);
    await put('touchEnd', 0);
    await page.waitForTimeout(400);
    expect((await spread()) / before).toBeGreaterThan(1.5);
    expect(errors).toEqual([]);
});

test('fanned out, the whole house is in the picture; a number that is pulled at moves the wall', async ({page}) => {
    const errors = await house(page);
    const box = await page.evaluate(() => {
        const {editor} = window.sourhouse;
        editor.store.select([{kind: 'wall', id: 'w1'}]);
        return editor.store.doc.walls.w1!.a.x;
    });
    await page.waitForTimeout(500);
    const chip = (await page.locator('sh-view3d g.label.button').first().boundingBox())!, x = chip.x + chip.width / 2, y = chip.y + chip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 90, y + 10, {steps: 6});
    await page.mouse.up();
    expect(Math.abs(await page.evaluate(() => window.sourhouse.editor.store.doc.walls.w1!.a.x) - box)).toBeGreaterThan(0.3);

    await page.evaluate(async () => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.set({levels: 'all', showRoof: true});
    });
    await page.waitForTimeout(800);
    // somebody has turned the house: from now on the camera is theirs
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(500);
    await page.evaluate(() => window.sourhouse.editor.set({levels: 'exploded'}));
    await page.waitForTimeout(1800);
    const ridge = await page.evaluate(() => Math.max(...window.sourhouse.editor.model.parts.filter(p => p.ref.kind === 'roof').flatMap(p => {
        let top = 0;
        for (let i = 1; i < p.mesh.positions.length; i += 3) top = Math.max(top, p.mesh.positions[i]!);
        return top;
    })));
    const p = await at(page, 5, ridge + 3, 4);
    expect(p.y).toBeGreaterThan(0);
    expect(p.y).toBeLessThan(900);
    expect(errors).toEqual([]);
});

test('on foot: up the stair, and out through the front door', async ({page}) => {
    // the flight into a room takes as long as the machine needs for its pictures: without it one stands there at once
    await page.emulateMedia({reducedMotion: 'reduce'});
    const errors = await house(page);
    await page.evaluate(async () => {
        const {editor} = window.sourhouse, m = await import(/* @vite-ignore */ '/src/model/demo.ts' as string) as {demoHome(): Parameters<typeof editor.store.load>[0]};
        editor.store.load(m.demoHome());
        editor.set({camera: 'walk'});
        const find = (r: ParentNode): HTMLElement | null => {
            for (const e of r.querySelectorAll<HTMLElement>('*')) {
                if (e.localName === 'sh-view3d') return e;
                const v = e.shadowRoot && find(e.shadowRoot);
                if (v) return v;
            }
            return null;
        };
        Object.assign(window, {v: find(document)});
    });
    await page.waitForTimeout(900);
    const eye = () => page.evaluate(() => (window as unknown as {v: HTMLElementTagNameMap['sh-view3d']}).v.rig.position.toArray());
    const visit = (floor: number, x: number, y: number) => page.evaluate(([floor, x, y]) => {
        const {editor} = window.sourhouse, {doc} = editor.store, level = doc.levels.find(l => Math.abs(l.elevation - floor!) < 0.1)!;
        const inside = (p: readonly {x: number; y: number}[]) => p.reduce((odd, a, i) => {
            const b = p[(i + 1) % p.length]!;
            return (a.y > y!) !== (b.y > y!) && x! < ((b.x - a.x) * (y! - a.y)) / (b.y - a.y) + a.x ? !odd : odd;
        }, false);
        editor.lookAt({to: 'room', id: Object.values(doc.rooms).find(r => r.levelId === level.id && inside(r.polygon))!.id});
    }, [floor, x, y]);
    const walk = async (x: number, y: number) => {
        const p = await eye(), d = Math.hypot(x - p[0]!, y - p[2]!);
        await page.evaluate(yaw => { (window as unknown as {v: HTMLElementTagNameMap['sh-view3d']}).v.rig.yaw = yaw; }, Math.atan2(x - p[0]!, -(y - p[2]!)));
        await page.keyboard.down('w');
        await expect.poll(async () => { const q = await eye(); return Math.hypot(q[0]! - p[0]!, q[2]! - p[2]!); }, {timeout: 8000, intervals: [30]}).toBeGreaterThan(d - 0.12);
        await page.keyboard.up('w');
        await page.waitForTimeout(250);
    };
    await visit(0, 5.9, 1.2);
    await page.waitForTimeout(200);
    for (const [x, y] of [[5.9, 1.6], [5.9, 2.45], [4.4, 2.45], [3.75, 2.6], [3.7, 3.4], [4.3, 3.55], [5.8, 3.55]] as const) await walk(x, y);
    expect((await eye())[1]).toBeCloseTo(2.75 + 1.65, 1);
    expect(await page.evaluate(() => { const s = window.sourhouse.editor.store; return s.doc.levels.find(l => l.id === s.levelId)!.elevation; })).toBeCloseTo(2.75, 2);

    await visit(0, 6.1, -0.8);
    await page.waitForTimeout(200);
    for (const [x, y] of [[6.1, -0.7], [6.1, -4]] as const) await walk(x, y);
    expect((await eye())[2]).toBeLessThan(-3.5);
    expect(await page.evaluate(() => window.sourhouse.editor.store.hover)).toBeNull();
    expect(errors).toEqual([]);
});

test('a drag over a piece of furniture turns the house; only a selected piece is moved', async ({page}) => {
    await house(page);
    const place = () => page.evaluate(() => (({x, y}) => ({x, y}))(window.sourhouse.editor.store.doc.items.bookcase!));
    const drag = async (p: {x: number; y: number}) => {
        await page.mouse.move(p.x, p.y);
        await page.mouse.down();
        await page.mouse.move(p.x + 90, p.y + 20, {steps: 8});
        await page.mouse.up();
        await page.waitForTimeout(600);
    };
    const p = await at(page, 4, 1, 3.14), corner = await at(page, 0, 0, 0);
    await drag(p);
    expect(await place()).toEqual({x: 4, y: 3});
    const now = await at(page, 0, 0, 0);
    expect(Math.hypot(now.x - corner.x, now.y - corner.y)).toBeGreaterThan(20);
    const turned = await at(page, 4, 1, 3.14);
    await page.mouse.click(turned.x, turned.y);
    expect(await page.evaluate(() => window.sourhouse.editor.store.isSelected('item', 'bookcase'))).toBe(true);
    // beside the numbers and handles, on the piece itself
    const q = await at(page, 4.2, 1.5, 3.14);
    await drag(q);
    expect(await place()).not.toEqual({x: 4, y: 3});
});

/** the middle of the house on the screen */
const middle = (page: Page) => at(page, 4, 1, 3);
test('a turn begun on the lawn keeps the house in the picture', async ({page}) => {
    await house(page);
    for (const button of ['left', 'right'] as const) for (const [fx, fy] of [[0.2, 0.9], [0.9, 0.85], [0.1, 0.3]]) {
        await page.evaluate(() => window.sourhouse.editor.lookAt({to: 'fit'}));
        await page.waitForTimeout(600);
        const size = page.viewportSize()!, x = fx! * size.width, y = fy! * size.height, before = await middle(page);
        await page.mouse.move(x, y);
        expect(await page.evaluate(() => window.sourhouse.editor.store.hover)).toBeNull();
        await page.mouse.down({button});
        await page.mouse.move(x + 5, y);
        const begun = await middle(page);
        expect(Math.hypot(begun.x - before.x, begun.y - before.y)).toBeLessThan(6);
        await page.mouse.move(x + 300, y, {steps: 8});
        await page.waitForTimeout(100);
        await page.mouse.up({button});
        await page.waitForTimeout(200);
        const after = await middle(page);
        expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.25 * size.height);
    }
});

test('what is selected is seen although its wall gives way', async ({page}) => {
    await house(page);
    await page.evaluate(() => {
        const {editor} = window.sourhouse, s = editor.store, levelId = s.levelId;
        s.update('screen', d => {
            d.items.cloth = {id: 'cloth', levelId, type: 'projection-screen', x: 4, y: 5.76, elevation: 0.6, rotation: 180, w: 2.4, d: 0.1, h: 1.8};
            d.items.lens = {id: 'lens', levelId, type: 'projector-ceiling', x: 4, y: 2.2, elevation: 2.1, rotation: 0, w: 0.4, d: 0.32, h: 0.4};
        });
        editor.lookAt({to: 'fit'});
    });
    await page.waitForTimeout(900);
    // over the lowered south wall, in the middle of the cloth
    const hit = async () => {
        const p = await at(page, 4, 1.4, 5.7);
        await page.mouse.move(p.x + 3, p.y);
        await page.mouse.move(p.x, p.y);
        await page.waitForTimeout(150);
        return page.evaluate(() => window.sourhouse.editor.store.hover?.id);
    };
    expect(await hit()).not.toBe('cloth');
    for (const id of ['cloth', 'lens']) {
        await page.evaluate(id => window.sourhouse.editor.store.select([{kind: 'item', id}]), id);
        await expect.poll(hit).toBe('cloth');
    }
    await page.evaluate(() => window.sourhouse.editor.store.select([]));
    await expect.poll(hit).not.toBe('cloth');
});

test('the whole house stays in the picture when the pane becomes narrower', async ({page}) => {
    await house(page);
    const width = (w: string) => page.evaluate(w => {
        const find = (r: ParentNode): HTMLElement | null => {
            for (const e of r.querySelectorAll<HTMLElement>('*')) {
                if (e.localName === 'sh-view3d') return e;
                const x = e.shadowRoot && find(e.shadowRoot);
                if (x) return x;
            }
            return null;
        };
        const v = find(document) as HTMLElementTagNameMap['sh-view3d'];
        v.style.inset = `0 auto 0 0`;
        v.style.width = w;
        return new Promise<number>(r => setTimeout(() => {
            const {camera} = v.rig;
            r(Math.max(...[[0, 0], [8, 0], [8, 6], [0, 6]].map(([x, z]) => Math.abs(camera.position.clone().set(x!, 0, z!).project(camera).x))));
        }, 400));
    }, w);
    await page.evaluate(() => window.sourhouse.editor.lookAt({to: 'fit'}));
    await page.waitForTimeout(600);
    expect(await width('360px')).toBeLessThan(0.95);
    // whoever has chosen a view keeps it
    const p = await page.evaluate(() => innerHeight * 0.9);
    await page.mouse.move(180, p);
    await page.mouse.down();
    await page.mouse.move(260, p, {steps: 4});
    await page.waitForTimeout(100);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await width('150px')).toBeGreaterThan(1);
});

test('on foot the screen shows a picture, as large as the projector throws it', async ({page}) => {
    await house(page);
    const got = await page.evaluate(async () => {
        const {Cinema} = await import(/* @vite-ignore */ '/src/view3d/cinema.ts' as string) as typeof import('../src/view3d/cinema.ts');
        const doc = structuredClone(window.sourhouse.editor.store.doc), levelId = doc.levels[0]!.id, c = new Cinema();
        const sync = (on: boolean) => c.sync(doc, on, 1, () => true, () => 0);
        doc.items.lens = {id: 'lens', levelId, type: 'projector-ceiling', x: 4, y: 2.2, elevation: 2.1, rotation: 0, w: 0.4, d: 0.32, h: 0.4};
        const bare = [sync(true), c.group.children.length];
        doc.items.cloth = {id: 'cloth', levelId, type: 'projection-screen', x: 4, y: 5.76, elevation: 0.6, rotation: 180, w: 2.4, d: 0.1, h: 1.8};
        const lit = [sync(true), c.group.children.length, sync(true)];
        const m = c.group.children[0] as unknown as {geometry: {attributes: {position: {array: Float32Array}; uv: {array: Float32Array}}}}, p = m.geometry.attributes.position.array, uv = m.geometry.attributes.uv.array;
        // one looks south at it: west is on the right
        const west = p[0]! < p[p.length - 3]! ? uv[0] : uv[uv.length - 2];
        return {bare, lit, width: Math.abs(p[p.length - 3]! - p[0]!), z: p[2]!, west, off: [sync(false), c.group.children.length]};
    });
    expect(got.bare).toEqual([false, 0]);
    expect(got.lit).toEqual([true, 1, false]);
    expect(got.width).toBeGreaterThan(1.5);
    expect(got.width).toBeLessThan(3);
    expect(got.z).toBeLessThan(5.82);
    expect(got.west).toBe(1);
    expect(got.off).toEqual([true, 0]);
});

test('a hand that is quicker than the layout: the first press on a view that is back, and the end of a drag in one that is gone', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.evaluate(() => { window.sourhouse.editor.run('file.demo'); window.sourhouse.editor.set({layout: '3d'}); });
    await page.waitForTimeout(1000);
    const got = await page.evaluate(async () => {
        const {editor} = window.sourhouse, app = document.querySelector('sh-app')! as HTMLElement & {updateComplete: Promise<unknown>};
        const view = app.shadowRoot!.querySelector('sh-view3d')!, canvas = view.shadowRoot!.querySelector('canvas')!, out: Record<string, number> = {};
        const rest = () => new Promise(go => setTimeout(go, 300));
        const send = (type: string, x: number, y: number, buttons: number) =>
            canvas.dispatchEvent(new PointerEvent(type, {pointerId: 1, pointerType: 'mouse', isPrimary: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons, bubbles: true, composed: true}));
        // in one task, as when a press waits behind the change: no observer has run yet
        const layout = async (l: '2d' | '3d') => { editor.set({layout: l}); await app.updateComplete; await Promise.resolve(); };
        const r = view.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        send('pointerdown', x, y, 1);
        send('pointerup', x, y, 0);
        out.usual = editor.lastPointer!.pxPerM;
        await layout('2d');
        await rest();
        await layout('3d');
        out.shown = view.clientHeight;
        // somewhere else than before: the old ray would answer with the old place
        send('pointerdown', x + 120, y + 60, 1);
        send('pointerup', x + 120, y + 60, 0);
        out.back = editor.lastPointer!.pxPerM;
        const early = {...editor.lastPointer!.p};
        await rest();
        send('pointerdown', x + 120, y + 60, 1);
        send('pointerup', x + 120, y + 60, 0);
        out.off = Math.hypot(editor.lastPointer!.p.x - early.x, editor.lastPointer!.p.y - early.y);
        // a tool has the press, then the plan takes the whole window
        editor.setTool('wall');
        send('pointerdown', x, y, 1);
        await layout('2d');
        await rest();
        send('pointerup', x + 5, y + 5, 0);
        out.gone = editor.lastPointer!.pxPerM;
        editor.setTool('select');
        return out;
    });
    expect(got.usual).toBeGreaterThan(1);
    expect(got.shown, 'the view is there before the press').toBeGreaterThan(100);
    expect(got.back, 'just shown again').toBeGreaterThan(1);
    expect(got.off, 'and it is the place under the pointer').toBeLessThan(0.05);
    expect(got.gone, 'put away with the button down').toBeGreaterThan(1);
    expect(errors).toEqual([]);
});

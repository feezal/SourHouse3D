import {expect, test, type Page} from '@playwright/test';

// The shell from the outside: what a person clicks and types, checked in the document and on the screen.
const ed = <T>(page: Page, fn: string): Promise<T> => page.evaluate(`(() => { const editor = window.sourhouse.editor; ${fn} })()`) as Promise<T>;

async function start(page: Page, demo = true): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('sh.e2e')) {
            localStorage.clear();
            localStorage.setItem('sh.lang', 'de');
            sessionStorage.setItem('sh.e2e', '1');
        }
    });
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    if (demo) {
        // the lane that owns projects may open a house by itself; otherwise the welcome offers one
        if (await ed<number>(page, 'return Object.keys(editor.store.doc.walls).length') === 0) await page.locator('sh-welcome #demo').click();
        await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBeGreaterThan(3);
        await ed(page, "editor.setTool('select')");
    }
    return errors;
}

test('the welcome leads to a house, and the frame shows it', async ({page}) => {
    const errors = await start(page, false);
    const empty = await ed<boolean>(page, 'return Object.keys(editor.store.doc.walls).length === 0');
    if (empty) {
        await expect(page.locator('sh-welcome h1')).toHaveText('Zieh dein Haus auf');
        await page.locator('sh-welcome #demo').click();
    }
    await expect(page.locator('sh-welcome')).toHaveCount(0);
    await expect(page.locator('sh-level-bar .level')).not.toHaveCount(0);
    await expect(page.locator('sh-inspector [data-section=rooms] .room').first()).toBeVisible();
    expect(errors).toEqual([]);
});

test('layout, theme, language and unit', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar [data-layout="3d"]').click();
    await expect(page.locator('sh-plan')).toBeHidden();
    await expect(page.locator('sh-view3d')).toBeVisible();
    // Tab away from the views walks the controls and leaves the layout alone
    await page.keyboard.press('Tab');
    expect(await ed(page, 'return editor.settings.layout')).toBe('3d');
    expect(await page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.matches(':focus-visible') ?? false; })).toBe(true);
    // and with a ring on a control it keeps walking, wherever the pointer is
    await page.locator('sh-view3d').hover();
    await page.keyboard.press('Tab');
    expect(await ed(page, 'return editor.settings.layout')).toBe('3d');
    // over a view, with nothing focused, it is the views' key
    await page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; (a as HTMLElement | null)?.blur(); });
    await page.keyboard.press('Tab');
    expect(await ed(page, 'return editor.settings.layout')).toBe('2d');
    await expect(page.locator('sh-view3d')).toBeHidden();
    await page.locator('sh-top-bar [data-layout="split"]').click();

    await page.locator('sh-top-bar #more').click();
    await page.locator('sh-top-bar [data-key=theme] [data-value=dark]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.locator('sh-top-bar [data-key=language] [data-value=en]').click();
    await expect(page.locator('sh-tool-rail [data-tool=wall] span')).toHaveText('Wall');
    await page.locator('sh-top-bar [data-key=language] [data-value=de]').click();
    await page.locator('sh-top-bar [data-key=unit] [data-value=cm]').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-top-bar .menu')).toHaveCount(0);
    await expect(page.locator('sh-inspector [data-field=level-height] input')).toHaveValue('250');
    // the choice outlives a reload
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('sh-status-bar #unit')).toHaveText('cm');
});

test('a tool with kinds: the flyout chooses, Esc goes back', async ({page}) => {
    await start(page);
    await page.locator('sh-tool-rail [data-tool=wall]').click();
    await expect(page.locator('sh-tool-rail .fly')).toBeVisible();
    await page.locator('sh-tool-rail [data-kind=wall-inner]').click();
    await expect(page.locator('sh-tool-rail .fly')).toHaveCount(0);
    expect(await ed(page, 'return editor.tool.id')).toBe('wall');
    await expect(page.locator('sh-tool-rail [data-tool=wall]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('sh-status-bar #hint')).not.toBeEmpty();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    expect(await ed(page, 'return editor.tool.id')).toBe('select');
});

test('a typed measure changes the house; keys stay in the field', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, "const w = Object.values(editor.store.doc.walls).find(w => w.thickness < 0.2); editor.store.update('test', d => { d.walls[w.id].thickness = 0.115; }); editor.store.select([{kind: 'wall', id: w.id}]); return w.id");
    const field = page.locator('sh-inspector [data-field=thickness] input');
    await expect(field).toHaveValue('0,115');
    await field.fill('17,5cm');
    await field.press('Enter');
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.175);
    await field.fill('0,1+0,14');
    await field.press('Enter');
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.24);
    // a letter typed into a field is no shortcut
    await field.pressSequentially('w');
    expect(await ed(page, 'return editor.tool.id')).toBe('select');
    await field.press('Escape');
    await expect(field).toHaveValue(/^0,240?$/);
    // arrows step by a centimetre
    await field.press('ArrowUp');
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.25);
    await page.locator('sh-top-bar #undo').click();
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.24);
    await page.locator('sh-plan').hover();
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.115);
});

test('a finish is picked live and is one undo step', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, "const r = Object.values(editor.store.doc.rooms)[0]; editor.store.select([{kind: 'room', id: r.id}]); return r.id");
    await page.locator('sh-inspector [data-finish=floor]').click();
    const picker = page.locator('sh-inspector sh-material-picker');
    await expect(picker).toBeVisible();
    // three clicks, the last on a material the floor did not have
    const other = picker.locator('[data-material][aria-checked=false]');
    await other.nth(1).click();
    await other.nth(2).click();
    const second = other.first();
    const material = await second.getAttribute('data-material');
    await second.click();
    expect(await ed(page, `return editor.store.doc.rooms['${id}'].floor.material`)).toBe(material);
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    expect(await ed(page, 'return editor.store.busy')).toBe(false);
    await page.locator('sh-top-bar #undo').click();
    expect(await ed(page, `return editor.store.doc.rooms['${id}'].floor.material`)).not.toBe(material);
});

test('the catalogue finds a piece and hands it to the tool', async ({page}) => {
    await start(page);
    await page.locator('sh-tool-rail [data-tool=item]').click();
    const panel = page.locator('sh-catalog-panel');
    await expect(panel).toBeVisible();
    await panel.locator('input').fill('sofa');
    const tile = panel.locator('[data-item]').first();
    await expect(tile).toBeVisible();
    const type = await tile.getAttribute('data-item');
    await tile.click();
    expect(await ed(page, 'return editor.tool.id')).toBe('item');
    expect(await ed(page, 'return editor.tool.options?.type')).toBe(type);
    await panel.locator('header button').click();
    await expect(panel).toHaveCount(0);
});

test('search finds commands and furniture; the shortcut list opens with ?', async ({page}) => {
    await start(page);
    await page.locator('sh-plan').hover();
    await page.keyboard.press('Control+k');
    const palette = page.locator('sh-palette');
    await expect(palette).toBeVisible();
    await palette.locator('input').fill('dunkel');
    await page.keyboard.press('Enter');
    await expect(palette).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.keyboard.press('Control+k');
    await palette.locator('input').fill('krüppelwalm');
    await expect(palette.locator('.row').first()).toContainText('Krüppelwalm');
    await page.keyboard.press('Escape');
    await expect(palette).toHaveCount(0);
    await page.keyboard.press('?');
    await expect(page.locator('sh-shortcuts')).toBeVisible();
    await expect(page.locator('sh-shortcuts kbd').first()).toBeVisible();
    // no name is cut short: the longest ones take a second line
    expect(await page.locator('sh-shortcuts .row span:first-child').evaluateAll(list => list.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent))).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-shortcuts')).toHaveCount(0);
});

test('storeys: add, walk, rename, set the height, delete', async ({page}) => {
    await start(page);
    const before = await ed<number>(page, 'return editor.store.doc.levels.length');
    await page.locator('sh-level-bar').hover();
    await page.locator('sh-level-bar #add-above').click();
    expect(await ed(page, 'return editor.store.doc.levels.length')).toBe(before + 1);
    await expect(page.locator('sh-level-bar .level')).toHaveCount(before + 1);
    const active = page.locator('sh-level-bar .level[aria-checked=true]');
    await active.click();
    const name = page.locator('sh-level-bar #level-name');
    await name.fill('Studio');
    await name.press('Enter');
    expect(await ed(page, 'return editor.store.doc.levels.find(l => l.id === editor.store.levelId).name')).toBe('Studio');
    const height = page.locator('sh-level-bar #level-height input');
    await height.fill('2,75');
    await height.press('Enter');
    expect(await ed(page, 'return editor.store.doc.levels.find(l => l.id === editor.store.levelId).height')).toBe(2.75);
    await page.locator('sh-level-bar .danger').click();
    expect(await ed(page, 'return editor.store.doc.levels.length')).toBe(before);
    await expect(page.locator('sh-toasts .toast').last()).toBeVisible();
    await page.locator('sh-plan').hover();
    const lowest = await ed<string>(page, 'return editor.store.doc.levels[0].id');
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    expect(await ed(page, 'return editor.store.levelId')).toBe(lowest);
});

test('view options reach the settings', async ({page}) => {
    await start(page);
    await page.locator('sh-top-bar #view').click();
    const options = page.locator('sh-view-options');
    await options.locator('[data-key=wallView] [data-value=cut]').click();
    await options.locator('[data-key=showRoof] [data-value=sheer]').click();
    await expect(page.locator('sh-level-bar .roof')).toHaveAttribute('aria-pressed', 'mixed');
    await options.locator('[data-key=showRoof] [data-value=false]').click();
    await options.locator('input[type=range]').fill('20');
    expect(await ed(page, 'return [editor.settings.wallView, editor.settings.showRoof, editor.settings.time]')).toEqual(['cut', false, 20]);
    await expect(page.locator('sh-level-bar .roof')).toHaveAttribute('aria-pressed', 'false');
});

test('the roof in the storey bar: shown, see-through, hidden, and round again', async ({page}) => {
    await start(page);
    const roof = page.locator('sh-level-bar .roof'), now = () => ed(page, 'return editor.settings.showRoof'), tips = new Set<string | null>();
    for (const [state, pressed] of [[true, 'true'], ['sheer', 'mixed'], [false, 'false']] as const) {
        expect(await now()).toBe(state);
        await expect(roof).toHaveAttribute('aria-pressed', pressed);
        tips.add(await roof.getAttribute('data-tip'));
        await roof.click();
    }
    expect(tips.size).toBe(3);
    expect(await now()).toBe(true);
    await page.keyboard.press('Shift+D');
    expect(await now()).toBe('sheer');
});

test('the walls in the storey bar: whole, half, low, in line with the view menu, and out of a closed house into the storey', async ({page}) => {
    await start(page);
    const walls = page.locator('sh-level-bar .walls'), now = () => ed(page, 'return editor.settings.wallView'), tips = new Set<string | null>();
    // the house is closed: the first press opens it as well
    await page.evaluate(() => window.sourhouse.editor.showWhole());
    expect(await now()).toBe('auto');
    await walls.click();
    expect(await ed(page, 'return [editor.settings.wallView, editor.settings.levels]')).toEqual(['full', 'current']);
    for (const [state, name] of [['full', 'Volle Höhe'], ['half', 'Halb abgesenkt'], ['auto', 'Ganz abgesenkt']] as const) {
        expect(await now()).toBe(state);
        await expect(walls).toHaveAccessibleName(`Wände: ${name}`);
        await expect(walls).toHaveAttribute('data-walls', state);
        tips.add(await walls.getAttribute('data-tip'));
        await walls.click();
    }
    expect(tips.size).toBe(3);
    expect(await now()).toBe('full');
    await page.keyboard.press('Shift+W');
    expect(await now()).toBe('half');
    await page.locator('sh-top-bar #view').click();
    const step = (v: string) => page.locator(`sh-view-options [data-key=wallView] [data-value=${v}]`);
    await expect(step('half')).toHaveAttribute('aria-checked', 'true');
    // no word runs out of its button
    expect(await page.locator('sh-view-options [data-key=wallView] button').evaluateAll(all => all.every(b => b.scrollWidth <= b.clientWidth))).toBe(true);
    await step('cut').click();
    await expect(walls).toHaveAccessibleName('Wände: Alle geschnitten');
    await page.keyboard.press('Escape');
    await walls.click();
    expect(await now()).toBe('full');
    // it outlives a reload, and the search knows the steps; an example nobody has touched would not be there again
    await ed(page, "editor.store.update('Test', d => { d.name = 'Haus'; })");
    await page.waitForTimeout(1500);
    await page.keyboard.press('Control+k');
    await page.locator('sh-palette input').fill('Wände im Weg halb');
    await page.keyboard.press('Enter');
    expect(await now()).toBe('half');
    await page.reload();
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await expect.poll(now).toBe('half');
});

test('pulling a label changes the measure in one step', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, "const w = Object.values(editor.store.doc.walls).find(w => w.thickness < 0.2); editor.store.update('test', d => { d.walls[w.id].thickness = 0.115; }); editor.store.select([{kind: 'wall', id: w.id}]); return w.id");
    const label = page.locator('sh-inspector [data-field=thickness] .label');
    const box = (await label.boundingBox())!;
    await page.mouse.move(box.x + 10, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + box.height / 2, {steps: 3});
    await page.mouse.move(box.x + 30, box.y + box.height / 2, {steps: 3});
    expect(await ed(page, 'return editor.store.busy')).toBe(true);
    await page.mouse.up();
    // two pixels are a centimetre
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.215);
    expect(await ed(page, 'return editor.store.busy')).toBe(false);
    await page.locator('sh-top-bar #undo').click();
    expect(await ed(page, `return editor.store.doc.walls['${id}'].thickness`)).toBe(0.115);
});

test('the roof changes its form by a picture', async ({page}) => {
    await start(page);
    const id = await ed<string | null>(page, "const r = Object.values(editor.store.doc.roofs)[0]; if (!r) return null; editor.store.setLevel(r.levelId); editor.store.select([{kind: 'roof', id: r.id}]); return r.id");
    test.skip(id === null, 'the house at hand has no roof');
    await page.locator('sh-inspector [data-roof=hip]').click();
    expect(await ed(page, `return editor.store.doc.roofs['${id}'].edges.every(e => e.type === 'slope')`)).toBe(true);
    await expect(page.locator('sh-inspector [data-roof=hip]')).toHaveAttribute('aria-checked', 'true');
    const pitch = page.locator('sh-inspector [data-field=pitch-0] input');
    await pitch.fill('45');
    await pitch.press('Enter');
    expect(await ed(page, `return editor.store.doc.roofs['${id}'].edges[0].pitch`)).toBe(45);
});

test('downpipes are there when they are switched on, and a roof without a place for one says so', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, `
        const r = Object.values(editor.store.doc.roofs)[0];
        editor.store.update('t', d => { for (const x of Object.values(d.roofs)) delete x.downpipes; });
        editor.store.setLevel(r.levelId); editor.store.select([{kind: 'roof', id: r.id}]); return r.id`);
    const drawn = () => ed<boolean>(page, `return editor.model.parts.some(p => p.key === 'roof:${id}:r-downpipes')`);
    const pipes = page.locator('sh-inspector [data-field=downpipes]'), gutters = page.locator('sh-inspector [data-field=gutters]');
    await expect(pipes).toHaveAttribute('aria-checked', 'false');
    expect(await drawn()).toBe(false);
    await pipes.click();
    await expect(pipes).toHaveAttribute('aria-checked', 'true');
    expect(await drawn()).toBe(true);
    await page.locator('sh-top-bar #undo').click();
    await expect(pipes).toHaveAttribute('aria-checked', 'false');
    expect(await drawn()).toBe(false);
    await pipes.click();
    // without gutters there is nothing they could begin at
    await gutters.click();
    await expect(pipes).toHaveCount(0);
    expect(await drawn()).toBe(false);
    await gutters.click();
    await expect(page.locator('sh-inspector [data-hint=downpipes]')).toHaveCount(0);
    await ed(page, 'editor.store.update("t", d => { for (const k of Object.keys(d.openings)) delete d.openings[k]; for (const k of Object.keys(d.walls)) delete d.walls[k]; })');
    await expect(page.locator('sh-inspector [data-hint=downpipes]')).toBeVisible();
    expect(await drawn()).toBe(false);
});

test('no two actions want the same key', async ({page}) => {
    await start(page);
    const twice = await ed<string[]>(page, `
        const seen = new Map(), twice = [];
        for (const a of editor.actions.values()) for (const k of (a.shortcut ?? '').split('|').filter(Boolean)) {
            const key = k.split('+').map(s => s.trim().toLowerCase()).sort().join('+');
            // one key may mean two things only when they never apply together (R turns a selection, else it is a tool's)
            if (seen.has(key) && !(a.enabled && seen.get(key).enabled)) twice.push(k + ': ' + seen.get(key).id + ' / ' + a.id);
            seen.set(key, a);
        }
        return twice;`);
    expect(twice).toEqual([]);
});

test('the first house can be drawn right across the welcome card', async ({page}) => {
    await page.goto('/');
    const card = page.locator('sh-welcome');
    await expect(card).toBeVisible();
    const title = (await card.locator('h1').boundingBox())!, box = (await card.boundingBox())!;
    await page.mouse.move(title.x + 20, title.y + 10);
    await page.mouse.down();
    await page.mouse.move(title.x + 150, box.y + box.height + 60, {steps: 6});
    // it makes room as soon as something is drawn
    await expect(card).toBeHidden();
    await page.mouse.move(title.x + 260, box.y + box.height + 120, {steps: 6});
    await page.mouse.up();
    expect(await ed<number>(page, 'return Object.keys(editor.store.doc.roofs).length')).toBe(1);
});

test('the storey lists its roofs, and each can be taken there', async ({page}) => {
    await start(page);
    const id = await ed<string>(page, "const r = Object.values(editor.store.doc.roofs)[0]; editor.store.setLevel(r.levelId); editor.store.select([]); return r.id");
    await page.locator(`sh-inspector [data-roof-row="${id}"]`).click();
    expect(await ed(page, 'return editor.store.selection.map(s => [s.kind, s.id])')).toEqual([['roof', id]]);
});

test('the whole façade in one go, and the card stays off the 3D view', async ({page}) => {
    await start(page);
    await ed(page, "const w = Object.values(editor.store.doc.walls).find(w => w.thickness > 0.3); editor.store.setLevel(w.levelId); editor.store.select([{kind: 'wall', id: w.id}])");
    const rows = page.locator('sh-inspector [data-section=finishes] .fin');
    const outside = rows.filter({hasText: 'Außen'});
    await outside.click();
    const card = page.locator('sh-inspector .picker');
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!, view = (await page.locator('sh-view3d').boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(view.x);
    const other = card.locator('[data-material][aria-checked=false]').first();
    const material = await other.getAttribute('data-material');
    await other.click();
    await card.locator('#whole-room').click();
    await expect(card).toHaveCount(0);
    // every storey's outer walls have it on one side now
    const with_ = await ed<number[]>(page, `const walls = Object.values(editor.store.doc.walls).filter(w => w.thickness > 0.3);
        return [walls.filter(w => w.finishLeft?.material === '${material}' || w.finishRight?.material === '${material}').length, walls.length]`);
    expect(with_[0]).toBe(with_[1]);
    await page.locator('sh-top-bar #undo').click();
    expect(await ed(page, `return Object.values(editor.store.doc.walls).some(w => w.finishLeft?.material === '${material}' || w.finishRight?.material === '${material}')`)).toBe(false);
});

test('the garden menu has the terrace and leads to the plants', async ({page}) => {
    await start(page);
    await page.locator('sh-tool-rail [data-tool=outside]').click();
    await expect(page.locator('sh-tool-rail [data-kind=terrace-area]')).toBeVisible();
    await page.locator('sh-tool-rail [data-kind=plants]').click();
    const panel = page.locator('sh-catalog-panel');
    await expect(panel).toBeVisible();
    // the garden's area, at its trees: their heading is the first thing in the list
    await expect(panel.locator('.crumb b')).toHaveText('Garten');
    await expect(panel.locator('[data-jump=trees]')).toHaveAttribute('aria-current', 'true');
    await expect.poll(() => panel.evaluate(p => { const b = p.shadowRoot!.querySelector('.body')!, s = p.shadowRoot!.querySelector<HTMLElement>('section[data-group=trees]')!; return Math.abs(s.offsetTop - b.scrollTop) < 2; })).toBe(true);
    await expect(panel.locator('section[data-group=trees] [data-item=tree-birch]')).toBeVisible();
});

test('the kinds of the door tool are a strip of pictures, also when taken by key', async ({page}) => {
    await start(page);
    await page.locator('sh-plan').hover();
    await page.keyboard.press('d');
    const strip = page.locator('sh-kind-strip');
    await expect(strip.locator('[data-kind]')).toHaveCount(23);
    await page.keyboard.press('d');
    const type = await ed<string>(page, 'return editor.tool.options.type');
    await expect(strip.locator('[aria-checked=true]')).toHaveCount(1);
    await strip.locator('[data-kind=window-round]').click();
    expect(await ed(page, 'return editor.tool.options.type')).toBe('window-round');
    expect(type).not.toBe('window-round');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(strip).toBeHidden();
});

test('the laying of a floor is in sight, and a terrace keeps its word', async ({page}) => {
    await start(page);
    await ed(page, "const r = Object.values(editor.store.doc.rooms).find(r => r.floor.material === 'parquet') ?? Object.values(editor.store.doc.rooms)[0]; editor.store.setLevel(r.levelId); editor.store.select([{kind: 'room', id: r.id}])");
    await page.locator('sh-inspector [data-finish=floor]').click();
    const picker = page.locator('sh-inspector sh-material-picker');
    await picker.locator('[data-material=parquet]').click();
    // the typed widths come first in the card: no scrolling to reach them at 900 px height
    const first = picker.locator('.detail sh-number').first();
    await expect(first).toBeInViewport({ratio: 1});
    await page.keyboard.press('Escape');

    await page.locator('sh-tool-rail [data-tool=outside]').click();
    await page.locator('sh-tool-rail [data-kind=terrace-area]').click();
    expect(await ed(page, 'return editor.tool.options')).toEqual({kind: 'paving', name: 'Terrasse'});
});

test('storeys that differ only by their number have different short names', async ({page}) => {
    await start(page);
    const active = page.locator('sh-level-bar .level[aria-checked=true]');
    for (const [name, code] of [['Level 0', 'L0'], ['Level 1', 'L1'], ['Obergeschoss 2', 'OG2'], ['1. Obergeschoss', '1.OG'], ['Erdgeschoss', 'EG'], ['Galerie', 'GA']] as const) {
        await ed(page, `editor.store.update('name', d => { d.levels.find(l => l.id === editor.store.levelId).name = ${JSON.stringify(name)}; })`);
        await expect(active).toHaveText(code);
    }
});

test('the catalogue takes the inspector\'s place, not the views\'; Esc puts it away', async ({page}) => {
    await start(page);
    const plan = page.locator('sh-plan');
    const before = (await plan.boundingBox())!.width;
    await page.locator('sh-tool-rail [data-tool=item]').click();
    await expect(page.locator('sh-catalog-panel')).toBeVisible();
    await expect(page.locator('sh-inspector')).toHaveCount(0);
    await expect(page.locator('sh-top-bar #inspector')).toHaveAttribute('aria-pressed', 'false');
    // at 1440 the panel is as wide as the inspector was: the views do not move
    expect(Math.abs((await plan.boundingBox())!.width - before)).toBeLessThan(2);
    // a piece in hand: the first Esc lays it down, the next one closes the panel
    await page.locator('sh-catalog-panel [data-area=furniture]').click();
    await page.locator('sh-catalog-panel [data-item]').first().click();
    expect(await ed(page, 'return editor.tool.id')).toBe('item');
    await plan.hover();
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-catalog-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('sh-catalog-panel')).toHaveCount(0);
    await expect(page.locator('sh-inspector')).toBeVisible();
});

test('from the ground floor the main roof is two clicks from another form', async ({page}) => {
    await start(page);
    const found = await ed<boolean>(page, `const d = editor.store.doc, ground = d.levels.find(l => l.elevation >= -0.01);
        editor.store.setLevel(ground.id); editor.store.select([]); editor.set({showRoof: false});
        return Object.values(d.roofs).some(r => r.levelId !== ground.id)`);
    test.skip(!found, 'the house at hand has no roof above the ground floor');
    const row = page.locator('sh-inspector [data-section=roofs] [data-roof-row]').first();
    await row.click();
    const id = await ed<string>(page, 'return editor.store.selection[0].id');
    expect(await ed(page, `return [editor.settings.showRoof, editor.store.levelId === editor.store.doc.roofs['${id}'].levelId]`)).toEqual([true, true]);
    await page.locator('sh-inspector [data-roof=hip]').click();
    expect(await ed(page, `return editor.store.doc.roofs['${id}'].edges.every(e => e.type === 'slope')`)).toBe(true);
});

test('an empty start does not wear the last house\'s night', async ({page}) => {
    await start(page);
    await ed(page, "editor.set({time: 23, levels: 'exploded', theme: 'dark'})");
    await ed(page, "editor.run('file.new')");
    await expect.poll(() => ed<number>(page, 'return Object.keys(editor.store.doc.walls).length')).toBe(0);
    await page.reload();
    await expect(page.locator('sh-app')).toBeVisible();
    const empty = await ed<boolean>(page, 'return Object.keys(editor.store.doc.walls).length === 0');
    test.skip(!empty, 'the project lane brought a house back');
    // the look of the last house is gone (which storeys an empty house shows is the views' own choice), the person's taste stays
    expect(await ed(page, "return [editor.settings.time, editor.settings.levels === 'exploded', editor.settings.theme]")).toEqual([14, false, 'dark']);
});

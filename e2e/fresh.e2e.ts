import {expect, test, type Page} from '@playwright/test';

const ready = async (page: Page) => {
    await page.goto('/');
    await page.waitForFunction(() => document.querySelector('sh-app') !== null);
};
const run = (page: Page, id: string) => page.evaluate(id => window.sourhouse.editor.run(id), id);
const names = (page: Page) => page.evaluate(() => {
    const {doc} = window.sourhouse.editor.store;
    return [doc.name, ...doc.levels.map(l => l.name), ...Object.values(doc.rooms).map(r => r.name)].join(', ');
});

test('an untouched demo house follows the language, a changed one keeps its names', async ({page}) => {
    await ready(page);
    await run(page, 'file.demo');
    await expect.poll(() => names(page)).toContain('Erdgeschoss');
    await run(page, 'view.language.en');
    await expect.poll(() => names(page)).toContain('Ground floor');
    expect(await names(page)).not.toMatch(/geschoss|zimmer|Küche|Haus/);
    await page.evaluate(() => {
        const {store} = window.sourhouse.editor;
        store.update('name', d => void (d.levels[0]!.name = 'Mine'));
    });
    const mine = await names(page);
    await run(page, 'view.language.de');
    expect(await names(page)).toBe(mine);
});

test('a new house arms the house tool, whatever was in the hand and however empty the last one was', async ({page}) => {
    await ready(page);
    const tool = () => page.evaluate(() => window.sourhouse.editor.tool?.id);
    for (const before of ['select', 'wall']) {
        await page.evaluate(id => window.sourhouse.editor.setTool(id), before);
        await run(page, 'file.new');
        await expect.poll(tool).toBe('house');
    }
    await run(page, 'file.demo');
    await expect.poll(tool).toBe('select');
    await run(page, 'file.new');
    await expect.poll(tool).toBe('house');
});

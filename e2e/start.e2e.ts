import {expect, test} from '@playwright/test';

test('the app starts without errors', async ({page}) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    await page.goto('/');
    await expect(page.locator('sh-app')).toBeVisible();
    const gl = await page.evaluate(() => {
        const g = document.createElement('canvas').getContext('webgl2');
        const x = g?.getExtension('WEBGL_debug_renderer_info');
        return g ? String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : 'none';
    });
    console.log('renderer:', gl);
    expect(gl).not.toBe('none');
    expect(errors).toEqual([]);
});

test.describe('in an English browser', () => {
    test.use({locale: 'en-US'});
    test('the first house and its storey have English names', async ({page}) => {
        await page.goto('/');
        await expect(page.locator('sh-welcome h1')).toHaveText('Drag out your house');
        expect(await page.evaluate(() => { const {doc} = window.sourhouse.editor.store; return [doc.name, doc.levels[0]!.name]; })).toEqual(['My house', 'Ground floor']);
        await expect(page.locator('sh-level-bar .level').first()).toHaveText('GF');
    });
});

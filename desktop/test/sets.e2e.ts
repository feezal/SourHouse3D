// Add-on sets (docs/addon-sets.md) belong to a server: the application shows those of its own, and without one it asks nobody.
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {expect, test} from '@playwright/test';
import {site} from '../../e2e/server-site.ts';
import {choose, HERE, launch, type App} from './kit.ts';

/** the example of the documentation */
const SET = /```json\n([\s\S]*?)\n```/.exec(readFileSync(join(HERE, '../docs/addon-sets.md'), 'utf8'))![1]!;
const kept = ({page}: App) => page.evaluate(() => new Promise<string>(done => {
    const r = indexedDB.open('sourhouse-sets');
    r.onerror = () => done('none');
    r.onsuccess = () => {
        if (!r.result.objectStoreNames.contains('sets')) return done('none');
        const q = r.result.transaction('sets').objectStore('sets').get('all');
        q.onsuccess = () => { r.result.close(); done(String(q.result ?? 'nothing yet')); };
    };
}));
const asks = (a: App): string[] => {
    const list: string[] = [];
    a.page.on('request', r => { if (r.url().includes('/api/')) list.push(new URL(r.url()).pathname); });
    return list;
};
async function connect(a: App, url: string): Promise<void> {
    await choose(a, 'file.server');
    await a.page.locator('sh-server #address').fill(url);
    await a.page.locator('sh-server #connect').click();
    await expect.poll(() => a.page.evaluate(() => fetch('/api/status', {headers: {'x-sourhouse': '1'}}).then(r => r.json())).catch(() => null)).toMatchObject({projects: true});
}

test('a set of the own server arrives; one that has none is asked and has nothing; without a server nobody is asked', async () => {
    const alone = await launch(), first = asks(alone);
    await alone.page.reload();
    await expect(alone.page.locator('sh-top-bar')).toBeVisible();
    await expect.poll(() => first).toContain('/api/status');
    await alone.page.waitForTimeout(800);
    expect(first).not.toContain('/api/sets');
    expect(alone.said.filter(x => x.startsWith('error'))).toEqual([]);

    const s = await site('http://127.0.0.1:9', false, undefined, {SH_OPEN: 'yes'}), asked = asks(alone);
    await connect(alone, s.url);
    await expect.poll(() => asked).toContain('/api/sets');
    await expect.poll(() => kept(alone)).toBe('[]');
    mkdirSync(join(s.b.data, 'sets'));
    writeFileSync(join(s.b.data, 'sets/workshop.json'), SET);
    await alone.page.reload();
    await expect.poll(() => kept(alone)).toContain('workshop-angle');
    expect(alone.said.filter(x => x.startsWith('error') || x.includes('left out'))).toEqual([]);
    await alone.close();
    await s.stop();
});

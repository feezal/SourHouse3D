// What the browser keeps of a conversation, with a database that breaks. The real one, not a stand-in: only it closes and aborts as it does.
import {expect, test, type Page} from '@playwright/test';
import type {Kept, LocalKeeper} from '../src/assistant/keep.ts';
import type {Photo} from '../src/assistant/photos.ts';
import {faulty} from './keep-faults.ts';

declare global {
    interface Window { k: LocalKeeper; other: LocalKeeper; talk(n: number, photos?: number): Kept; photo(n: number): Photo; look(house?: string): Promise<{said: number; photos: string[]; draft: string; sizes: number[]} | null> }
}
/** a page with nothing but the keeper in it */
async function blank(page: Page): Promise<void> {
    await page.goto('/keeper');
    await page.evaluate(async () => {
        const {keeper} = await import('/src/assistant/keep.ts' as string) as {keeper(): LocalKeeper};
        const said: unknown[] = [], shelf: Photo[] = [];
        window.k = keeper();
        window.other = keeper();
        window.photo = n => shelf[n] ??= {id: `photo${n}`, name: 'a', kind: 'picture', data: 'abcd', width: 1, height: 1, thumb: '', original: new Blob(['x'.repeat(5000 + n)], {type: 'image/jpeg'})};
        window.talk = (n, photos = 0) => ({head: {n}, said: Array.from({length: n}, (_, i) => said[i] ??= {role: 'user', content: `word ${i}`}), photos: Array.from({length: photos}, (_, i) => window.photo(i + 1))});
        // what a page finds that is opened after this one
        window.look = async (house = 'h') => {
            const {kept, draft} = await keeper().load(house, 'doc');
            return kept && {said: kept.said.length, photos: kept.photos.map(p => p.id), draft: draft?.text ?? '', sizes: await Promise.all(kept.photos.map(async p => (await p.original.arrayBuffer()).byteLength))};
        };
    });
}
test.beforeEach(async ({page}) => {
    await faulty(page);
    await page.route('**/keeper', r => r.fulfill({contentType: 'text/html', body: '<!doctype html><title>x</title>'}));
    await blank(page);
});

test('the connection is closed after the first write: the next ones open it again', async ({page}) => {
    const r = await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        await window.k.save('h', window.talk(1));
        window.faults.cut();
        await window.k.save('h', window.talk(3, 2));
        const second = [window.k.unkept!('h'), await window.look()];
        window.faults.cut();
        await window.k.draft({text: 'half a sentence', photos: []});
        window.faults.cut();
        return [...second, (await window.look())!.draft, (await window.k.peek('h'))!.kept!.said.length];
    });
    expect(r).toEqual([null, {said: 3, photos: ['photo1', 'photo2'], draft: '', sizes: [5001, 5002]}, 'half a sentence', 3]);
    await blank(page);
    expect(await page.evaluate(() => window.look())).toMatchObject({said: 3, photos: ['photo1', 'photo2']});
});
test('a transaction that is broken off in the middle is done once more, and half of it never counts', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        await window.k.save('h', window.talk(2, 1));
        window.faults.abort = 1;
        await window.k.save('h', window.talk(4, 2));
        const once = await window.look();
        // both attempts: what was there before is still whole
        window.faults.abort = 1000;
        await window.k.save('h', window.talk(1));
        window.faults.abort = 0;
        return [once, await window.look(), (await window.k.peek('h'))!.kept!.said.length];
    })).toEqual([{said: 4, photos: ['photo1', 'photo2'], draft: '', sizes: [5001, 5002]}, {said: 4, photos: ['photo1', 'photo2'], draft: '', sizes: [5001, 5002]}, 1]);
});
test('a browser that stores nothing: the page has all of it, says so, and writes it when it can', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        window.faults.mode = 'all';
        await window.k.save('h', window.talk(3, 1));
        await window.k.draft({text: 'and now', photos: []});
        const p = await window.k.peek('h'), waits = await window.k.waiting();
        return [window.k.unkept!('h'), p!.kept!.said.length, p!.waits, waits];
    })).toEqual(['words', 3, true, ['h']]);
    // on the server it is in good hands too
    expect(await page.evaluate(async () => {
        await window.k.mark('h', 1, (await window.k.peek('h'))!.stamp);
        const there = window.k.unkept!('h');
        await window.k.save('h', window.talk(4, 1));
        return [there, window.k.unkept!('h')];
    })).toEqual(['draft', 'words']);
    // somebody comes back to the page
    await page.evaluate(() => {
        window.faults.mode = 'none';
        window.faults.away(true);
        window.faults.away(false);
    });
    await expect.poll(() => page.evaluate(() => window.k.unkept!('h'))).toBe(null);
    expect(await page.evaluate(() => window.look())).toEqual({said: 4, photos: ['photo1'], draft: 'and now', sizes: [5001]});
});
test('it is tried again by itself, also when nobody does anything', async ({page}) => {
    await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        window.faults.mode = 'all';
        await window.k.save('h', window.talk(3));
        window.faults.mode = 'none';
    });
    await expect.poll(() => page.evaluate(() => window.look()), {timeout: 6000}).toMatchObject({said: 3});
});
test('what was sent does not leave the field before the conversation is kept', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        await window.k.draft({text: 'Build it', photos: []});
        window.faults.mode = 'all';
        void window.k.save('h', window.talk(1));
        await window.k.draft({text: '', photos: []});
        window.faults.mode = 'none';
        return new Promise<string>(ok => {
            const r = indexedDB.open('sourhouse-chats');
            r.addEventListener('success', () => {
                const g = r.result.transaction('draft').objectStore('draft').get('text');
                g.addEventListener('success', () => ok(g.result as string));
            });
        });
    })).toBe('Build it');
    await page.evaluate(() => window.k.retry!());
    await expect.poll(() => page.evaluate(() => window.look())).toEqual({said: 1, photos: [], draft: '', sizes: []});
});
test('a browser that cannot store files stores the bytes', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        window.faults.mode = 'files';
        await window.k.draft({text: 'x', photos: [window.photo(1)]});
        await window.k.save('h', window.talk(2, 2));
        return [window.k.unkept!('h'), await window.look()];
    })).toEqual([null, {said: 2, photos: ['photo1', 'photo2'], draft: 'x', sizes: [5001, 5002]}]);
});
test('one photo that cannot be stored holds up neither the words nor the other photos', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        window.faults.mode = 'photo2';
        await window.k.save('h', window.talk(2, 3));
        const now = [window.k.unkept!('h'), await window.look()];
        await window.k.save('h', window.talk(5, 3));
        now.push(await window.look());
        window.faults.mode = 'none';
        await window.k.retry!();
        return [...now, window.k.unkept!('h'), await window.look()];
    })).toEqual(['photos', {said: 2, photos: ['photo1', 'photo3'], draft: '', sizes: [5001, 5003]}, {said: 5, photos: ['photo1', 'photo3'], draft: '', sizes: [5001, 5003]},
        null, {said: 5, photos: ['photo1', 'photo2', 'photo3'], draft: '', sizes: [5001, 5002, 5003]}]);
});
test('a conversation that could not be read at the start is not written over', async ({page}) => {
    await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        await window.k.save('h', window.talk(6, 1));
    });
    await blank(page);
    expect(await page.evaluate(async () => {
        window.faults.mode = 'all';
        const first = (await window.k.load('h', 'doc')).kept;
        // something new is said before the old words are there
        await window.k.save('h', {head: {}, said: ['new'], photos: []});
        window.faults.mode = 'none';
        await window.k.retry!();
        const now = await window.look(), aside = await window.k.aside!('h');
        const back = await window.k.swap!('h', aside!.id);
        return [first, now!.said, back!.said.length, (await window.look())!.said, (await window.k.aside!('h')) !== null];
    })).toEqual([null, 1, 6, 6, true]);
    await blank(page);
    // and when nothing was said, it simply appears
    expect(await page.evaluate(async () => {
        window.faults.mode = 'all';
        await window.k.load('h', 'doc');
        const found = new Promise<boolean>(ok => window.k.subscribe!(f => { if (f) ok(true); }));
        window.faults.mode = 'none';
        await window.k.retry!();
        return [await found, (await window.k.load('h', 'doc')).kept!.said.length];
    })).toEqual([true, 6]);
});
test('two windows of one browser: neither writes over what only the other one has', async ({page}) => {
    expect(await page.evaluate(async () => {
        await window.k.load('h', 'doc');
        await window.other.load('h', 'doc');
        await window.other.save('h', {head: {}, said: ['b1'], photos: [window.photo(1)]});
        await window.k.save('h', {head: {}, said: ['a1', 'a2'], photos: []});
        await window.other.save('h', {head: {}, said: ['b1', 'b2', 'b3'], photos: [window.photo(1)]});
        await window.k.save('h', {head: {}, said: ['a1', 'a2', 'a3'], photos: []});
        const now = (await window.look())!.said, aside = await window.k.aside!('h'), then = await window.k.swap!('h', aside!.id);
        return [now, then];
    })).toMatchObject([3, {said: ['b1', 'b2', 'b3'], photos: [{id: 'photo1'}]}]);
});

import {expect, test, type Page, type Route} from '@playwright/test';

// The model is played by this file: nothing here ever reaches a real one.
type Block = {type: 'text'; text: string} | {type: 'thinking'; thinking: string; signature: string} | {type: 'tool_use'; id: string; name: string; input: unknown};
interface Sent { model: string; messages: {role: string; content: {type: string; tool_use_id?: string; is_error?: boolean; content?: {type: string; text?: string; source?: {data: string}}[]; text?: string; source?: {media_type: string; data: string}}[]}[]; system: string; betas?: unknown }

function stream(blocks: Block[]): string {
    const tools = blocks.some(b => b.type === 'tool_use');
    const events: [string, object][] = [['message_start', {message: {id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 20000}}}]];
    blocks.forEach((b, index) => {
        if (b.type === 'text') events.push(['content_block_start', {index, content_block: {type: 'text', text: ''}}], ['content_block_delta', {index, delta: {type: 'text_delta', text: b.text}}]);
        else if (b.type === 'thinking') events.push(['content_block_start', {index, content_block: {type: 'thinking', thinking: '', signature: ''}}], ['content_block_delta', {index, delta: {type: 'thinking_delta', thinking: b.thinking}}], ['content_block_delta', {index, delta: {type: 'signature_delta', signature: b.signature}}]);
        else {
            events.push(['content_block_start', {index, content_block: {type: 'tool_use', id: b.id, name: b.name, input: {}}}]);
            for (const part of JSON.stringify(b.input).match(/[\s\S]{1,60}/g)!) events.push(['content_block_delta', {index, delta: {type: 'input_json_delta', partial_json: part}}]);
        }
        events.push(['content_block_stop', {index}]);
    });
    events.push(['message_delta', {delta: {stop_reason: tools ? 'tool_use' : 'end_turn', stop_sequence: null}, usage: {output_tokens: 900}}], ['message_stop', {}]);
    return events.map(([type, e]) => `event: ${type}\ndata: ${JSON.stringify({type, ...e})}\n\n`).join('');
}
async function model(page: Page, script: Block[][], sent: Sent[] = [], headers: Record<string, string>[] = []): Promise<Sent[]> {
    await page.route('https://api.anthropic.com/**', async (route: Route) => {
        const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors});
        sent.push(route.request().postDataJSON() as Sent);
        headers.push(await route.request().allHeaders());
        const next = script.shift();
        if (!next) return route.fulfill({status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({type: 'error', error: {type: 'authentication_error', message: 'invalid x-api-key'}})});
        return route.fulfill({status: 200, headers: cors, contentType: 'text/event-stream', body: stream(next)});
    });
    return sent;
}
async function open(page: Page, key = 'sk-ant-test'): Promise<string[]> {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(k => { if (k && !localStorage.getItem('sh.assistant')) localStorage.setItem('sh.assistant', JSON.stringify({key: k})); }, key);
    await page.goto('/');
    await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
    await page.locator('#assistant').first().click();
    return errors;
}
const step = (id: string, name: string, input: unknown): Block => ({type: 'tool_use', id, name, input});
const ROOM = [
    {op: 'room', x: 0.365, y: 0.365, width: 4.6, depth: 3.8, thickness: 0.365, name: 'Wohnzimmer', floor: {material: 'parquet', color: '#b07f4c'}, walls: {material: 'paint', color: '#e9e4d8'}, as: 'wz'},
    {op: 'set_room', room: 'wz', accents: [{side: 'top', finish: {material: 'paint', color: '#5b7a78'}}]},
    {op: 'opening', type: 'window', at: [2.6, 4.35], width: 1.8, height: 1.4, panes: [2, 3]},
    {op: 'opening', type: 'door', at: [5.15, 3.2]},
    {op: 'item', type: 'sofa-3', at: [2.6, 1], back_to: 'top', finishes: {fabric: {material: 'fabric', color: '#8a4b3c'}}},
    {op: 'item', type: 'table-coffee', at: [2.6, 2.2], facing: 'top'},
    {op: 'item', type: 'bookcase', at: [0.6, 2.4], back_to: 'left'},
];
/** what a phone would send: large, and not a JPEG */
const photo = (page: Page) => page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 4000;
    c.height = 3000;
    const g = c.getContext('2d')!;
    g.fillStyle = '#5b7a78';
    g.fillRect(0, 0, 4000, 1900);
    g.fillStyle = '#b07f4c';
    g.fillRect(0, 1900, 4000, 1100);
    g.fillStyle = '#8a4b3c';
    g.fillRect(900, 1300, 2200, 800);
    return c.toDataURL('image/png').split(',')[1]!;
});
const picture = async (page: Page, data: string) => page.evaluate(async d => {
    const i = new Image();
    i.src = `data:image/jpeg;base64,${d}`;
    await i.decode();
    const c = document.createElement('canvas');
    c.width = i.naturalWidth;
    c.height = i.naturalHeight;
    const g = c.getContext('2d')!;
    g.drawImage(i, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height).data, seen = new Set<number>();
    for (let k = 0; k < px.length; k += 404) seen.add((px[k]! >> 4) << 8 | (px[k + 1]! >> 4) << 4 | px[k + 2]! >> 4);
    return {w: c.width, h: c.height, colours: seen.size};
}, data);

test('builds a room from a photo, looks at it, and takes it back', async ({page}) => {
    const sent = await model(page, [
        [{type: 'thinking', thinking: 'Ich sehe mir den Boden genauer an.', signature: 's1'}, step('t1', 'zoom_photo', {photo: 'photo1', x: 0, y: 0.6, w: 0.5, h: 0.4})],
        [step('t2', 'change_house', {summary: 'Wohnzimmer mit Möbeln bauen', operations: ROOM})],
        [step('t3', 'look', {view: 'eye', at: [2.6, 3.8], towards: [2.6, 0.4]}), step('t4', 'look', {view: 'plan'}), step('t5', 'look', {view: 'house', side: 'bottom-left'})],
        [{type: 'text', text: 'Das Zimmer steht: **4,60 × 3,80 m**, geschätzt nach dem Sofa.\n\n- Eichenparkett\n- Wand hinter dem Sofa petrol'}],
    ]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    await panel.locator('#files').setInputFiles({name: 'zimmer.png', mimeType: 'image/png', buffer: Buffer.from(await photo(page), 'base64')});
    await expect(panel.locator('.box .thumb img')).toBeVisible();
    await panel.locator('textarea').fill('Bau das Zimmer nach');
    await panel.locator('textarea').press('Enter');
    await expect(panel.locator('.it .text')).toContainText('4,60 × 3,80 m', {timeout: 50_000});
    await expect(panel.locator('.note').first()).toHaveText('Ich sehe mir den Boden genauer an.');
    await expect(panel.locator('.step.done')).toHaveCount(5);
    if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/panel.png`});

    const first = sent[0]!.messages[0]!.content, sentPhoto = first.find(c => c.type === 'image')!;
    expect(sentPhoto.source!.media_type).toBe('image/jpeg');
    const size = await picture(page, sentPhoto.source!.data);
    expect(size.w * size.h).toBeLessThan(3_760_000);
    // the answer goes back as it came, and every call has its result
    expect(sent[1]!.messages[1]!.content[0]).toMatchObject({type: 'thinking', signature: 's1'});
    const results = sent[3]!.messages.at(-1)!.content;
    expect(results.map(r => [r.tool_use_id, r.is_error ?? false])).toEqual([['t3', false], ['t4', false], ['t5', false]]);
    for (const [i, r] of results.entries()) {
        const data = r.content!.find(c => c.type === 'image')!.source!.data, p = await picture(page, data);
        expect(p.colours).toBeGreaterThan(20);
        if (process.env['SH_SHOTS']) (await import('node:fs')).writeFileSync(`${process.env['SH_SHOTS']}/look-${i}.jpg`, Buffer.from(data, 'base64'));
    }
    const text = sent[2]!.messages.at(-1)!.content[0]!.content![0]!.text!;
    expect(text).not.toContain('NOT DONE');
    // the same instructions in every request, or nothing would be cached
    expect(new Set(sent.map(s => s.system)).size).toBe(1);
    expect(JSON.stringify(sent.map(s => s.messages))).not.toContain('sk-ant-test');

    const count = () => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items).length);
    expect(await count()).toBe(3);
    await panel.locator('.undo').click();
    expect(await count()).toBe(0);
    await expect(panel.locator('.end')).toHaveText('Zurückgenommen');
    expect(errors).toEqual([]);
});

test('looks at the house without moving the person\'s own view, also when only the plan is shown', async ({page}) => {
    // the first picture of the whole example house compiles and paints everything at once: slow where the graphics card is a borrowed one
    test.setTimeout(180_000);
    const eye = () => page.evaluate(() => {
        const {rig} = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-view3d')!;
        return [...rig.position.toArray(), rig.yaw, rig.pitch, rig.camera.fov, rig.camera.aspect].map(v => v.toFixed(4)).join();
    });
    const look = [step('a', 'look', {view: 'eye', at: [2, 2], towards: [5, 4], angle: 95}), step('b', 'look', {view: 'house', side: 'top-right'})];
    const again = look.map(b => ({...b, id: `${(b as {id: string}).id}2`})) as Block[];
    const sent = await model(page, [look, [{type: 'text', text: 'Eins'}], again, [{type: 'text', text: 'Zwei'}]]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    await page.evaluate(() => window.sourhouse.editor.run('file.demo'));
    await page.waitForTimeout(1500);
    const before = await eye();
    await panel.locator('textarea').fill('Schau');
    await panel.locator('#send').click();
    await expect(panel.locator('.it .text')).toHaveText('Eins', {timeout: 100_000});
    expect(await eye()).toBe(before);
    await page.evaluate(() => window.sourhouse.editor.set({layout: '2d'}));
    await panel.locator('textarea').fill('Noch einmal');
    await panel.locator('#send').click();
    await expect(panel.locator('.it .text').last()).toHaveText('Zwei', {timeout: 100_000});
    const shots = [sent[1]!, sent[3]!].flatMap(s => s.messages.at(-1)!.content.map(r => r.content!.find(c => c.type === 'image')!.source!.data));
    for (const [i, data] of shots.entries()) {
        const p = await picture(page, data);
        expect([p.w, p.h]).toEqual([1200, 800]);
        expect(p.colours).toBeGreaterThan(20);
        if (process.env['SH_SHOTS']) (await import('node:fs')).writeFileSync(`${process.env['SH_SHOTS']}/demo-${i}.jpg`, Buffer.from(data, 'base64'));
    }
    if (process.env['SH_SHOTS']) {
        await page.evaluate(() => window.sourhouse.editor.set({layout: '3d'}));
        await page.waitForTimeout(1500);
        await page.screenshot({path: `${process.env['SH_SHOTS']}/after.png`});
    }
    expect(errors).toEqual([]);
});

test('asks for a key first, keeps it out of the project, and says when it is not accepted', async ({page}) => {
    const headers: Record<string, string>[] = [];
    await model(page, [], [], headers);
    await open(page, '');
    const panel = page.locator('sh-assistant-panel');
    await expect(panel.locator('#start')).toBeDisabled();
    await panel.locator('#key').fill('sk-ant-secret');
    await panel.locator('[data-model="claude-sonnet-5-6"]').click();
    if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/setup.png`});
    await panel.locator('#start').click();
    if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/empty.png`});
    await panel.locator('textarea').fill('Hallo');
    await panel.locator('#send').click();
    await expect(panel.locator('.end.bad')).toContainText('nimmt den Schlüssel nicht an');
    expect(headers[0]!['authorization'] ?? headers[0]!['x-api-key']).toContain('sk-ant-secret');
    expect(await page.evaluate(() => JSON.stringify(window.sourhouse.editor.store.doc))).not.toContain('sk-ant-secret');
    // it can be tried again, and the key taken away again
    await panel.locator('.take').click();
    await panel.locator('#remove-key').click();
    expect(await page.evaluate(() => localStorage.getItem('sh.assistant'))).not.toContain('secret');
});

test('takes dropped files for itself and says what it cannot read', async ({page}) => {
    await open(page);
    const panel = page.locator('sh-assistant-panel');
    await page.evaluate(() => {
        const data = new DataTransfer();
        data.items.add(new File(['x'], 'IMG_1.heic', {type: 'image/heic'}));
        data.items.add(new File(['x'], 'brief.txt', {type: 'text/plain'}));
        data.items.add(new File(['%PDF-1.4'], 'plan.pdf', {type: 'application/pdf'}));
        const to = document.querySelector('sh-app')!.shadowRoot!.querySelector('sh-assistant-panel')!.shadowRoot!.querySelector('footer')!;
        for (const type of ['dragover', 'drop']) to.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true, cancelable: true, composed: true}));
    });
    await expect(panel.locator('.fault')).toHaveCount(2);
    await expect(panel.locator('.box .thumb')).toHaveText(/PDF/);
    expect(await page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.underlays).length)).toBe(0);
});

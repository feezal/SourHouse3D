import {expect, test, type Page, type Route} from '@playwright/test';

// The model is played by this file: nothing here ever reaches a real one.
type Block = {type: 'text'; text: string} | {type: 'thinking'; thinking: string; signature: string} | {type: 'tool_use'; id: string; name: string; input: unknown};
interface Sent { model: string; messages: {role: string; content: {type: string; tool_use_id?: string; is_error?: boolean; content?: {type: string; text?: string; source?: {data: string}}[]; text?: string; source?: {media_type: string; data: string}}[]}[]; system: unknown; betas?: unknown }

function stream(blocks: Block[], write = 20_000): string {
    const tools = blocks.some(b => b.type === 'tool_use');
    const events: [string, object][] = [['message_start', {message: {id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: {input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: write, cache_creation: {ephemeral_5m_input_tokens: 0, ephemeral_1h_input_tokens: write}}}}]];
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
async function model(page: Page, script: Block[][], sent: Sent[] = [], headers: Record<string, string>[] = [], write?: number): Promise<Sent[]> {
    await page.route('https://api.anthropic.com/**', async (route: Route) => {
        const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
        if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors});
        sent.push(route.request().postDataJSON() as Sent);
        headers.push(await route.request().allHeaders());
        const next = script.shift();
        if (!next) return route.fulfill({status: 401, headers: cors, contentType: 'application/json', body: JSON.stringify({type: 'error', error: {type: 'authentication_error', message: 'invalid x-api-key'}})});
        return route.fulfill({status: 200, headers: cors, contentType: 'text/event-stream', body: stream(next, write)});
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
    expect(new Set(sent.map(s => JSON.stringify(s.system))).size).toBe(1);
    expect(JSON.stringify(sent.map(s => s.messages))).not.toContain('sk-ant-test');

    const count = () => page.evaluate(() => Object.keys(window.sourhouse.editor.store.doc.items).length);
    expect(await count()).toBe(3);
    await panel.locator('.undo').click();
    expect(await count()).toBe(0);
    await expect(panel.locator('.end')).toHaveText('Zurückgenommen');
    expect(errors).toEqual([]);
});

test('looks things up in the catalogue and searches it before it builds, and a slot takes a colour alone', async ({page}) => {
    const sent = await model(page, [
        [step('t1', 'details', {ids: ['sofa-3', 'refuse', 'fabric']}), step('t2', 'find_items', {text: 'bett 180'})],
        [step('t3', 'change_house', {summary: 'Sofa aufstellen', operations: [ROOM[0], {op: 'item', type: 'sofa-3', at: [2.6, 1], back_to: 'top', finishes: {fabric: {color: '#8a4b3c'}}}]})],
        [{type: 'text', text: 'Das Sofa steht.'}],
    ]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    await panel.locator('textarea').fill('Ein rotes Sofa ins Wohnzimmer');
    await panel.locator('textarea').press('Enter');
    await expect(panel.locator('.it .text')).toContainText('Das Sofa steht.', {timeout: 50_000});
    await expect(panel.locator('.step.done')).toHaveCount(3);
    await expect(panel.locator('.step').nth(0)).toContainText('Schlägt im Katalog nach');
    await expect(panel.locator('.step').nth(1)).toContainText('Sucht im Katalog');
    if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/catalogue-steps.png`});

    // the instructions name every thing, and leave to `details` what is needed only while one is coloured or set
    const first = sent[0] as Sent & {tools: {name: string}[]}, system = JSON.stringify(first.system);
    expect(first.tools.map(x => x.name)).toEqual(expect.arrayContaining(['details', 'find_items', 'change_house']));
    expect(system).toContain('refuse: bin (Wheelie bin) 0.58×0.73×1.07 [litres,waste,open]');
    expect(system).not.toContain('frame,head,mattress,duvet,pillow');
    expect(new Set(sent.map(x => JSON.stringify(x.system))).size).toBe(1);
    const [details, found] = sent[1]!.messages.at(-1)!.content.map(r => r.content![0]!.text!);
    expect(details).toContain('sofa-3|Sofa, three-seater|');
    expect(details).toContain('### refuse\nbin|Wheelie bin|');
    expect(details).toContain('fabric|');
    expect(found).toContain('bed-double "Double bed"');
    expect(found).toContain('comes as 180 × 200');
    expect(sent[2]!.messages.at(-1)!.content[0]!.content![0]!.text).not.toMatch(/NOT DONE|LEFT OUT/);
    const sofa = await page.evaluate(() => Object.values(window.sourhouse.editor.store.doc.items)[0]!);
    expect(sofa.finishes!['fabric']).toMatchObject({material: 'fabric', color: '#8a4b3c'});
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
        expect([p.w, p.h]).toEqual([756, 504]);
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

for (const [name, size, dark] of [['desk', {width: 1440, height: 900}, false], ['dark', {width: 1440, height: 900}, true], ['phone', {width: 390, height: 844}, false]] as const) {
    test(`asks after a long pause how to go on, with one click or none (${name})`, async ({browser}) => {
        const context = await browser.newContext({viewport: size, locale: 'de-DE', colorScheme: dark ? 'dark' : 'light', hasTouch: name === 'phone', isMobile: name === 'phone'}), page = await context.newPage();
        const say = (text: string): Block[] => [{type: 'text', text}];
        const sent = await model(page, [say('Das Haus steht.'), say('Weiter geht es.'), say('Ganz neu.'), say('Mit allem.')], [], [], 300_000);
        const errors: string[] = [], shot = async (what: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/pause-${name}-${what}.png`}); };
        page.on('pageerror', e => errors.push(String(e)));
        await page.addInitScript(() => localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test'})));
        await page.goto('/');
        await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
        const panel = page.locator('sh-assistant-panel'), field = panel.locator('textarea'), card = panel.locator('.pause');
        if (name !== 'phone') await page.locator('#assistant').first().click();
        const later = async (hours: number) => {
            await page.clock.setSystemTime(Date.now() + hours * 3_600_000);
            // a stroke of a key is enough for it to be noticed; an open page notices by itself (test/assistant-chat.test.ts)
            await field.fill('x');
            await field.fill('');
        };
        await field.fill('Bau ein Haus');
        await panel.locator('#send').click();
        await expect(panel.locator('.it .text')).toHaveText('Das Haus steht.');
        await expect(panel.locator('.spent')).toContainText('ca. 2,42 $');
        await expect(card).toHaveCount(0);

        await later(2);
        await expect(card).toBeVisible();
        await expect(card.locator('.way')).toHaveText([/^\s*Mit Zusammenfassung weiter\s*ca\.\s0,\d\d\s\$/, /^\s*Neu beginnen\s*ca\.\s0,\d\d\s\$/, /^\s*Alles nochmal senden\s*ca\.\s2,5\d\s\$/]);
        await expect(card.locator('[aria-pressed="true"]')).toHaveAttribute('data-way', 'recap');
        await shot('card');
        // without words a click only chooses, and what is typed then goes that way
        await card.locator('[data-way="new"]').click();
        await expect(card.locator('[aria-pressed="true"]')).toHaveAttribute('data-way', 'new');
        expect(sent).toHaveLength(1);
        await card.locator('[data-way="recap"]').click();
        await field.fill('Und das Dach?');
        await expect(card).toBeVisible();
        if (name === 'phone') await panel.locator('#send').click();
        else await field.press('Enter');
        await expect(panel.locator('.it .text').last()).toHaveText('Weiter geht es.');
        await expect(card).toHaveCount(0);
        expect(sent[1]!.messages).toHaveLength(1);
        expect(JSON.stringify(sent[1]!.messages)).toContain('Bau ein Haus');
        await expect(panel.locator('.begins')).toHaveText('Ab hier mit Zusammenfassung');
        await panel.locator('.recap summary').click();
        await expect(panel.locator('.recap div')).toContainText('Person: Bau ein Haus');
        await expect(panel.locator('.me .bubble')).toHaveCount(2);
        await shot('after');

        // with words a click sends them that way at once
        await later(4);
        await field.fill('Etwas ganz anderes');
        await card.locator('[data-way="new"]').click();
        await expect(panel.locator('.it .text').last()).toHaveText('Ganz neu.');
        expect(JSON.stringify(sent[2]!.messages)).not.toContain('Bau ein Haus');
        await expect(panel.locator('.begins').last()).toHaveText('Hier neu begonnen');
        await later(6);
        await field.fill('Alles');
        await card.locator('[data-way="all"]').click();
        await expect(panel.locator('.it .text').last()).toHaveText('Mit allem.');
        expect(sent[3]!.messages).toHaveLength(3);
        await expect(panel.locator('.me .bubble')).toHaveCount(4);
        expect(errors).toEqual([]);
        await context.close();
    });
}

for (const {name, size, dark} of [{name: 'desk', size: {width: 1360, height: 860}, dark: false}, {name: 'dark', size: {width: 1360, height: 860}, dark: true}, {name: 'phone', size: {width: 390, height: 844}, dark: false}]) {
    test(`notes, model, size of the conversation and cost limits stand beside the field (${name})`, async ({browser}) => {
        const phone = name === 'phone', context = await browser.newContext({viewport: size, locale: 'de-DE', colorScheme: dark ? 'dark' : 'light', hasTouch: phone, isMobile: phone}), page = await context.newPage();
        const sent = await model(page, [[step('t1', 'change_house', {summary: 'Name und Notiz', operations: [{op: 'site', name: 'Haus'}, {op: 'note', text: 'Das Bad ist 2,40 m breit'}]})], [{type: 'text', text: 'Fertig.'}], [{type: 'text', text: 'Weiter.'}]], [], [], 300_000);
        const errors: string[] = [], shot = async (what: string) => { if (process.env['SH_SHOTS']) await page.screenshot({path: `${process.env['SH_SHOTS']}/costs-${name}-${what}.png`}); };
        page.on('pageerror', e => errors.push(String(e)));
        await page.addInitScript(() => { if (!localStorage.getItem('sh.assistant')) localStorage.setItem('sh.assistant', JSON.stringify({key: 'sk-ant-test'})); });
        await page.goto('/');
        await page.waitForFunction(() => window.sourhouse && document.querySelector('sh-app'));
        const panel = page.locator('sh-assistant-panel'), field = panel.locator('textarea[placeholder^="Was soll"]'), pop = panel.locator('.pop'), card = panel.locator('.pause');
        if (!phone) await page.locator('#assistant').first().click();
        await expect(panel.locator('#size')).toHaveCount(0);

        // the limits: an amount with a comma, and one that is none
        await panel.locator('#setup').click();
        await panel.locator('#limit-ask').fill('zwei');
        await panel.locator('#limit-ask').blur();
        await expect(panel.locator('.limits .fault')).toHaveText('Das ist kein Betrag.');
        await panel.locator('#limit-ask').fill('2,40');
        await panel.locator('#limit-ask').blur();
        await panel.locator('#limit-month').fill('4,5');
        await panel.locator('#limit-month').blur();
        await expect(panel.locator('.limits .fault')).toHaveCount(0);
        await expect(panel.locator('.limits')).toContainText('Diesen Monat bisher etwa 0,00');
        await panel.locator('.limits').scrollIntoViewIfNeeded();
        await shot('limits');
        await panel.locator('#start').click();

        await field.fill('Bau');
        await panel.locator('#send').click();
        await expect(panel.locator('.end')).toContainText('hat bisher etwa 2,42');
        expect(sent).toHaveLength(1);
        await shot('asks');
        await panel.locator('.go', {hasText: 'Weitermachen'}).click();
        await expect(panel.locator('.it .text')).toHaveText('Fertig.');

        // 302 100 of a million
        const ring = panel.locator('#size');
        await expect(ring).toHaveAttribute('aria-label', /Größe des Gesprächs: 30\s% von dem/);
        await ring.click();
        await expect(pop).toContainText('302.000 von 1.000.000 Token');
        await expect(pop.locator('#next-costs')).toContainText('ca.');
        await shot('size');
        await pop.locator('[data-begin="new"]').click();
        await expect(pop).toHaveCount(0);
        await expect(card.locator('[aria-pressed="true"]')).toHaveAttribute('data-way', 'new');
        await expect(card.locator('#pause')).toHaveText('Wie soll es weitergehen?');
        await card.locator('[data-way="all"]').click();
        await expect(card).toHaveCount(0);

        // the notes: what the assistant wrote, corrected, and one more
        await panel.locator('.notes summary').click();
        const note = panel.locator('[data-note="n1"]');
        await expect(note).toHaveValue('Das Bad ist 2,40 m breit');
        await note.fill('Das Bad ist 2,45 m breit');
        await note.blur();
        await panel.locator('#add-note').click();
        await panel.locator('#new-note').fill('Küche bleibt gelb');
        await panel.locator('#new-note').press('Enter');
        await expect(panel.locator('.jot')).toHaveCount(2);
        const notes = () => page.evaluate(() => window.sourhouse.editor.store.doc.notes?.map(n => n.text));
        expect(await notes()).toEqual(['Das Bad ist 2,45 m breit', 'Küche bleibt gelb']);
        await shot('notes');
        await page.evaluate(() => window.sourhouse.editor.store.undo());
        await expect(panel.locator('.jot')).toHaveCount(1);
        await panel.locator('.notes summary').click();

        // another model, with a conversation as large as that
        await panel.locator('#model').click();
        await shot('model');
        await pop.locator('[data-model="claude-sonnet-5-6"]').click();
        await page.keyboard.press('Escape');
        await expect(pop).toHaveCount(0);
        await expect(card.locator('#pause')).toContainText('Nach dem Umschalten');
        await shot('switch');
        // 4.86 dollars are spent, and 4.50 are allowed
        await field.fill('Und weiter');
        await card.locator('[data-way="recap"]').click();
        await expect(panel.locator('.end').last()).toContainText('Die Kostenbremse für diesen Monat ist erreicht');
        expect(sent).toHaveLength(2);
        await panel.locator('.take', {hasText: 'Einstellungen'}).click();
        await panel.locator('#limit-month').fill('');
        await panel.locator('#limit-month').blur();
        await panel.locator('#start').click();
        await panel.locator('.go', {hasText: 'Weitermachen'}).click();
        await expect(panel.locator('.it .text').last()).toHaveText('Weiter.');
        expect(sent[2]!.model).toBe('claude-sonnet-5-6');
        expect(JSON.stringify(sent[2]!.messages)).toContain('n1: Das Bad ist 2,45 m breit');
        // the notes are text fields too: what is sent is what stands in the field below them
        expect(JSON.stringify(sent[2]!.messages.at(-1))).toContain('Und weiter');
        expect(errors).toEqual([]);
        await context.close();
    });
}

test('lays a hose and cables between things, shows them, and sees them in its own pictures also when they are hidden', async ({page}) => {
    test.setTimeout(180_000);
    const house = [
        {op: 'house', x: 0, y: 0, width: 10, depth: 8, storeys: 1},
        {op: 'walls', points: [[5, 0.1825], [5, 7.8175]], thickness: 0.115}, {op: 'walls', points: [[5, 4], [9.8175, 4]], thickness: 0.115},
        {op: 'opening', type: 'door', at: [5, 2]}, {op: 'opening', type: 'door', at: [7.5, 4]}, {op: 'opening', type: 'door', at: [5, 6]}, {op: 'opening', type: 'window', at: [7.5, 8], width: 1.6},
        {op: 'item', type: 'outdoor-tap', at: [2, 8.3], back_to: 'top', as: 'tap'}, {op: 'item', type: 'sprinkler-impact', at: [14, 11], facing: 'bottom', as: 'sprinkler'},
        {op: 'item', type: 'distribution-board', at: [1, 6], back_to: 'left', as: 'board'}, {op: 'item', type: 'socket', at: [9, 1], back_to: 'right', as: 'far'},
        {op: 'item', type: 'water-meter', at: [1, 7], back_to: 'bottom', as: 'meter'}, {op: 'item', type: 'valve', at: [2, 7], back_to: 'bottom', as: 'valve'},
    ];
    const lines = [{op: 'line', medium: 'garden', from: 'i1', to: 'i2'}, {op: 'line', medium: 'power', from: 'i3', to: 'i4'}, {op: 'line', medium: 'water', from: 'i5', to: 'i6'}];
    const look = (id: string): Block => step(id, 'look', {view: 'eye', at: [4.5, 1], towards: [1, 7], angle: 90});
    const sent = await model(page, [
        [step('a', 'change_house', {summary: 'Haus', operations: house})], [{type: 'text', text: 'Steht'}],
        [step('b', 'change_house', {summary: 'Leitungen gelegt', operations: lines})], [look('c')], [{type: 'text', text: 'Liegt'}],
        [look('d')], [{type: 'text', text: 'Gesehen'}],
    ]);
    const errors = await open(page), panel = page.locator('sh-assistant-panel');
    const ask = async (text: string, answer: string): Promise<void> => {
        await panel.locator('textarea').fill(text);
        await panel.locator('#send').click();
        await expect(panel.locator('.it .text').last()).toHaveText(answer, {timeout: 100_000});
    };
    const shown = () => page.evaluate(() => [...window.sourhouse.editor.settings.shownLines].toSorted().join());
    await ask('Baue ein Haus', 'Steht');
    await ask('Lege einen Schlauch vom Außenwasserhahn zum Regner und schließe alles an', 'Liegt');
    const told = sent[3]!.messages.at(-1)!.content[0]!.content!.find(c => c.type === 'text')!.text!;
    expect(told).toMatch(/garden hose, .* from i1\/out to i2\/in/);
    expect(told).not.toMatch(/NOT DONE|LEFT OUT/);
    expect(await shown()).toBe('garden,power,water');
    if (process.env['SH_SHOTS']) {
        for (const theme of ['light', 'dark'] as const) for (const layout of ['2d', '3d'] as const) {
            await page.evaluate(s => { const {editor} = window.sourhouse; editor.set(s as never); editor.lookAt({to: 'fit'}); }, {theme, layout});
            await page.waitForTimeout(2500);
            await page.screenshot({path: `${process.env['SH_SHOTS']}/lines-${layout}-${theme}.png`});
        }
    }
    const photoOf = (s: Sent): string => s.messages.at(-1)!.content[0]!.content!.find(c => c.type === 'image')!.source!.data;
    await page.evaluate(() => window.sourhouse.editor.set({shownLines: []} as never));
    await ask('Schau noch einmal', 'Gesehen');
    const [open1, hidden] = [photoOf(sent[4]!), photoOf(sent[6]!)];
    if (process.env['SH_SHOTS']) for (const [name, data] of [['look-shown', open1], ['look-hidden', hidden]] as const) (await import('node:fs')).writeFileSync(`${process.env['SH_SHOTS']}/${name}.jpg`, Buffer.from(data, 'base64'));
    // the same picture: the person's own switches hide nothing from it
    const apart = await page.evaluate(async two => {
        const px = await Promise.all(two.map(async d => {
            const i = new Image();
            i.src = `data:image/jpeg;base64,${d}`;
            await i.decode();
            const c = new OffscreenCanvas(i.naturalWidth, i.naturalHeight), g = c.getContext('2d')!;
            g.drawImage(i, 0, 0);
            return g.getImageData(0, 0, c.width, c.height).data;
        }));
        let n = 0;
        for (let k = 0; k < px[0]!.length; k += 4) if (Math.abs(px[0]![k]! - px[1]![k]!) + Math.abs(px[0]![k + 1]! - px[1]![k + 1]!) + Math.abs(px[0]![k + 2]! - px[1]![k + 2]!) > 60) n++;
        return n / (px[0]!.length / 4);
    }, [open1, hidden]);
    expect(apart).toBeLessThan(0.002);
    expect(await shown()).toBe('');
    expect(errors).toEqual([]);
});

import {expect, test} from 'vitest';
import {PANELS, TABS, activate, arrange, competes, groupOf, looksSame, move, readLayout, resized, targetAt, usualLayout, type Layout, type PanelId, type Target} from '../src/ui/dock.ts';
import {STAGE} from '../src/ui/widths.ts';

const room = {w: 1600, h: 800}, all = new Set<PanelId>(PANELS);
const at = (l: Layout, open: ReadonlySet<PanelId> = all, r = room) => arrange(l, open, {}, {}, r);
const rect = (l: Layout, id: PanelId, open = all) => at(l, open).places.get(id)!.rect;

test('the usual arrangement: the catalogue on the left, the assistant and the properties on the right, the drawing between them', () => {
    const a = at(usualLayout());
    expect(a.places.get('side')!.rect).toEqual({x: 0, y: 0, w: 288, h: 800});
    expect(a.stage).toEqual({x: 288, y: 0, w: 1600 - 288 - 372 - 288, h: 800});
    expect(a.places.get('chat')!.rect.x).toBe(1600 - 288 - 372);
    expect(a.places.get('inspector')!.rect.x).toBe(1600 - 288);
    expect(a.seams.map(s => [s.key, s.drawing])).toEqual([['width:side', 'after'], ['width:chat', 'before'], ['width:inspector', 'none']]);
    expect(at(usualLayout(), new Set()).stage).toEqual({x: 0, y: 0, ...room});
});

test('a panel goes to every place, is there once, and the panels and the drawing cover the room without a gap', () => {
    const targets: Target[] = [{area: 'left'}, {area: 'right'}, {area: 'bottom', at: 'start'}, {area: 'bottom', at: 'end'}];
    for (const to of PANELS) for (const how of ['tab', 'above', 'below', 'before', 'after'] as const) targets.push({to, how});
    let seen = 0;
    const layouts = [usualLayout()], known = new Set<string>();
    while (layouts.length && seen < 400) {
        const l = layouts.shift()!;
        seen++;
        for (const id of PANELS) for (const target of targets) {
            const next = move(l, id, target);
            if (!next) continue;
            // what was moved can be read again, so nothing is lost or doubled
            expect(readLayout(JSON.parse(JSON.stringify(next)))).toEqual(next);
            for (const open of [all, new Set(PANELS.filter(p => p !== 'chat'))]) {
                const a = at(next, open);
                const area = a.stage.w * a.stage.h + a.tabs.reduce((s, x) => s + x.rect.w * x.rect.h, 0) + [...a.places.values()].filter(p => p.shown).reduce((s, p) => s + p.rect.w * p.rect.h, 0);
                expect(area).toBe(room.w * room.h);
                expect(a.stage.w).toBeGreaterThanOrEqual(STAGE);
                expect(a.stage.h).toBeGreaterThanOrEqual(200);
                expect(a.places.size).toBe(open.size);
            }
            const key = JSON.stringify(next);
            if (!known.has(key)) { known.add(key); layouts.push(next); }
        }
    }
    expect(known.size).toBeGreaterThan(50);
});

test('tabs share one place, and the one that was brought there is seen', () => {
    const l = move(usualLayout(), 'chat', {to: 'inspector', how: 'tab'})!, a = at(l);
    expect(a.tabs).toHaveLength(1);
    expect(a.tabs[0]!.active).toBe('chat');
    expect(a.places.get('chat')).toMatchObject({shown: true, rect: {y: TABS, h: 800 - TABS, w: 372}});
    expect(a.places.get('inspector')!.shown).toBe(false);
    expect(at(activate(l, 'inspector')).places.get('inspector')!.shown).toBe(true);
    // alone it needs no tabs, whichever was in front
    const lone = at(l, new Set<PanelId>(['inspector']));
    expect(lone.tabs).toHaveLength(0);
    expect(lone.places.get('inspector')).toMatchObject({shown: true, rect: {y: 0}});
});

test('a small window: the drawing keeps its place', () => {
    const a = at(usualLayout(), all, {w: 1050, h: 500});
    expect(a.stage.w).toBeGreaterThanOrEqual(STAGE - 1);
    const b = arrange(move(usualLayout(), 'chat', {area: 'bottom', at: 'end'})!, all, {}, {bottom: 5000}, {w: 1000, h: 500});
    expect(b.stage.h).toBeGreaterThanOrEqual(125);
});

test('edges: the height below, and how two panels share a column', () => {
    const low = move(usualLayout(), 'chat', {area: 'bottom', at: 'end'})!, h = at(low).seams.find(s => s.kind === 'height')!;
    expect(h).toMatchObject({way: -1, now: 280, axis: 'y'});
    expect(arrange(low, all, {}, resized({}, h, 400), room).places.get('chat')!.rect.h).toBe(400);
    expect(resized({bottom: 400}, h, null)).toEqual({});

    const column = move(usualLayout(), 'chat', {to: 'inspector', how: 'below'})!, s = at(column).seams.find(x => x.kind === 'share')!;
    expect(s).toMatchObject({now: 400, whole: 800, panels: ['inspector'], other: ['chat']});
    const sizes = resized({}, s, 500), then = arrange(column, all, {}, sizes, room);
    expect(then.places.get('inspector')!.rect.h).toBe(500);
    expect(then.places.get('chat')!.rect).toMatchObject({y: 500, h: 300});
    expect(arrange(column, all, {}, resized(sizes, then.seams.find(x => x.kind === 'share')!, null), room).places.get('chat')!.rect.h).toBe(400);
});

test('while one is pulled the others keep still, and it goes as far as they leave room', () => {
    const chat = at(usualLayout(), all, {w: 1200, h: 800}).seams.find(s => s.key === 'width:chat')!;
    expect(chat.max - chat.now).toBeLessThan(4);
    expect(at(usualLayout(), new Set<PanelId>(['side', 'chat']), {w: 1200, h: 800}).seams.find(s => s.key === 'width:chat')!.max).toBe(1200 - STAGE - 288);
    const held = new Map<PanelId, number>([['side', 288], ['chat', 500], ['inspector', 250]]);
    const a = arrange(usualLayout(), all, {}, {}, room, held);
    expect(['side', 'chat', 'inspector'].map(id => a.places.get(id as PanelId)!.rect.w)).toEqual([288, 500, 250]);
});

test('what was kept and is broken or older gives the usual arrangement without a word', () => {
    const good = move(usualLayout(), 'chat', {area: 'left'})!;
    expect(readLayout(good)).toEqual(good);
    for (const bad of [null, undefined, 7, 'x', [], {}, {...good, version: 0}, {...good, left: null}, {...good, left: [[]]}, {...good, right: [[{tabs: [], active: 'chat'}]]}, {...good, bottom: 'no'},
        {...good, bottom: [null]}, {...good, bottom: [{tabs: ['chat'], active: 'chat'}]}, {version: 1, left: [], right: [], bottom: []}, {...good, bottom: [{tabs: ['old'], active: 'old'}]}]) {
        expect(readLayout(bad)).toEqual(usualLayout());
    }
});

test('where the pointer is says where the panel would go', () => {
    const a = at(usualLayout()), s = a.stage, y = 400;
    expect(targetAt(a, 'chat', {x: s.x + 20, y})).toEqual({area: 'left'});
    expect(targetAt(a, 'side', {x: s.x + s.w - 20, y})).toEqual({area: 'right'});
    expect(targetAt(a, 'chat', {x: s.x + s.w / 2, y: 780})).toMatchObject({area: 'bottom'});
    // the middle of the drawing and the panel's own place leave everything as it is
    expect(targetAt(a, 'chat', {x: s.x + s.w / 2, y})).toBeNull();
    expect(targetAt(a, 'chat', {x: 1600 - 288 - 100, y})).toBeNull();
    expect(targetAt(a, 'chat', {x: 1600 - 144, y})).toEqual({to: 'inspector', how: 'tab'});
    expect(targetAt(a, 'chat', {x: 1600 - 144, y: 20})).toEqual({to: 'inspector', how: 'above'});
    expect(targetAt(a, 'chat', {x: 1600 - 144, y: 780})).toEqual({to: 'inspector', how: 'below'});
    // out of the tabs again
    const tabs = at(move(usualLayout(), 'chat', {to: 'inspector', how: 'tab'})!);
    expect(targetAt(tabs, 'chat', {x: 1590, y})).toEqual({to: 'inspector', how: 'after'});
    expect(targetAt(tabs, 'side', {x: 1500, y: 10})).toMatchObject({how: 'tab'});
});

test('the properties make room only for what takes width beside the drawing', () => {
    const chat = new Set<PanelId>(['chat']);
    expect(competes(usualLayout(), 'inspector', chat)).toBe(true);
    expect(competes(usualLayout(), 'inspector', new Set())).toBe(false);
    expect(competes(move(usualLayout(), 'chat', {to: 'inspector', how: 'tab'})!, 'inspector', chat)).toBe(false);
    expect(competes(move(usualLayout(), 'chat', {area: 'bottom', at: 'end'})!, 'inspector', chat)).toBe(false);
    expect(competes(move(usualLayout(), 'inspector', {area: 'bottom', at: 'end'})!, 'inspector', chat)).toBe(false);
});

test('a move nobody can see is none', () => {
    const l = usualLayout(), two = new Set<PanelId>(['chat', 'inspector']);
    expect(looksSame(at(l, two), at(move(l, 'side', {area: 'right'})!, two))).toBe(true);
    expect(looksSame(at(l), at(move(l, 'side', {area: 'right'})!))).toBe(false);
    expect(groupOf(l, 'chat').tabs).toEqual(['chat']);
    expect(rect(l, 'side').x).toBe(0);
});

import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock, addLevel, itemCorners} from '../src/model/commands/index.ts';
import {stairFactsOf, stairLayoutOf, stairStrip} from '../src/geom/stairs.ts';
import {boundsOf, pointInPolygon} from '../src/geom/vec.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

setLanguage('de');
function start(): Editor {
    const editor = new Editor();
    editor.store.addReconciler(reconcileRooms);
    registerTools(editor);
    editor.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8}));
    return editor;
}
const at = (editor: Editor, x: number, y: number): PlanPointer => {
    const wall = Object.values(editor.store.doc.walls).find(w => w.levelId === editor.store.levelId && w.a.x === w.b.x && Math.abs(w.a.x - x) < 0.2);
    return {
        p: {x, y}, hit: wall ? {kind: 'wall', id: wall.id} : null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60,
        shift: false, alt: false, ctrl: false, button: 0,
    };
};

describe('changing the tool', () => {
    const options: Record<string, unknown> = {item: {type: 'bookcase-modular'}, zone: {kind: 'deck'}, barrier: {kind: 'fence'}, paint: {finish: {material: 'paint', color: '#aa3322'}}};
    const ids = [...start().tools.keys()];
    const places: [number, number][] = [[5, 4], [0.18, 3], [5, 1.5]];
    const state = (e: Editor) => ({overlay: e.tool!.overlay?.() ?? [], hud: e.hud && {...e.hud, set: 0, done: 0, cancel: 0, swap: 0}});
    for (const a of ids) it(`${a} leaves nothing behind`, () => {
        for (const b of ids) for (const started of [false, true]) for (const [x, y] of places) {
            const e = start(), before = e.store.doc;
            e.setTool(b, options[b]);
            const clean = JSON.stringify(state(e));
            e.setTool(a, options[a]);
            e.pointer('move', at(e, x, y));
            if (started) {
                e.pointer('down', at(e, x, y));
                e.pointer('move', at(e, x + 1, y + 0.7));
            }
            e.setTool(b, options[b]);
            // what was clicked with the select tool stays selected
            if (a === 'select') e.store.select([]);
            expect([a, b, started, e.store.busy]).toEqual([a, b, started, false]);
            if (!started || !['opening', 'paint', 'dormer', 'roofwindow', 'split'].includes(a)) expect(e.store.doc).toEqual(before);
            expect(JSON.stringify(state(e))).toBe(clean);
        }
    });
    it('a cellar gets screed, and low windows under its ceiling', () => {
        const e = start();
        let cellar = '';
        e.store.update('cellar', d => void (cellar = addLevel(d, 'below')));
        const floors = (id: string) => Object.values(e.store.doc.rooms).filter(r => r.levelId === id).map(r => r.floor.material);
        expect([floors(cellar), floors(e.store.levelId)]).toEqual([['concrete'], ['parquet']]);
        const window = (level: string) => {
            e.store.setLevel(level);
            e.setTool('opening', {type: 'window', sashes: 1});
            for (const type of ['move', 'down', 'up'] as const) e.pointer(type, at(e, 0.18, 3));
            return Object.values(e.store.doc.openings).at(-1)!;
        };
        expect(window(cellar)).toMatchObject({width: 1, height: 0.6, sill: 1.7});
        expect(window(e.store.doc.levels[1]!.id).height).toBeGreaterThan(1);
    });
    it('Shift adds what lies below a number of the first, a plain click types in the number', () => {
        const e = start(), put = (x: number) => {
            e.setTool('item', {type: 'bookcase-modular'});
            e.pointer('move', at(e, x, 4));
            e.pointer('down', at(e, x, 4));
            e.pointer('up', at(e, x, 4));
            return Object.keys(e.store.doc.items).at(-1)!;
        };
        const a = put(4), b = put(6);
        e.setTool('select');
        const click = (more: Partial<PlanPointer>) => {
            for (const type of ['down', 'up'] as const) e.pointer(type, {...at(e, 6, 4), hit: {kind: 'item', id: b}, handle: 'm:height', ...more});
            return e.store.selection.map(r => r.id);
        };
        e.store.select([{kind: 'item', id: a}]);
        expect(click({})).toEqual([a]);
        expect(click({shift: true})).toEqual([a, b]);
    });
    it('furniture without a chosen piece shows nothing', () => {
        const e = start();
        e.setTool('stair');
        e.pointer('move', at(e, 5, 4));
        e.setTool('item');
        e.pointer('move', at(e, 5, 4));
        expect([e.store.busy, e.hud, e.tool!.overlay!()]).toEqual([false, null, []]);
        expect(Object.keys(e.store.doc.stairs)).toHaveLength(0);
    });
});

describe('what stands outside', () => {
    const put = (e: Editor, type: string, x: number, y: number) => {
        e.setTool('item', {type});
        e.pointer('move', at(e, x, y));
        e.pointer('up', at(e, x, y));
        return Object.values(e.store.doc.items).at(-1)!;
    };
    it('stands on the ground, inside on the floor; what is carried out steps down', () => {
        const e = start(), low = e.store.doc.site.groundElevation;
        expect(low).toBeLessThan(0);
        expect(put(e, 'tree-fruit', 14, 4).elevation).toBeCloseTo(low, 4);
        const inside = put(e, 'bookcase-modular', 5, 4);
        expect(inside.elevation).toBe(0);
        const from = {...at(e, 5, 4), hit: {kind: 'item' as const, id: inside.id}};
        e.pointer('move', from);
        e.pointer('down', from);
        e.pointer('move', at(e, 9, 4));
        e.pointer('move', at(e, 13, 6));
        e.pointer('up', at(e, 13, 6));
        expect(e.store.doc.items[inside.id]!.elevation).toBeCloseTo(low, 4);
    });
    it('a fence stands on the ground, a railing on the terrace', () => {
        const e = start(), low = e.store.doc.site.groundElevation;
        const line = (kind: string, y: number) => {
            e.setTool('barrier', {kind});
            for (const x of [12, 15]) for (const t of ['move', 'down', 'up'] as const) e.pointer(t, at(e, x, y));
            e.tool!.key!({key: 'Enter'} as KeyboardEvent);
            return Object.values(e.store.doc.barriers).at(-1)!;
        };
        expect(line('fence', 12).elevation).toBeCloseTo(low, 4);
        e.store.update('deck', d => { d.zones['z'] = {id: 'z', levelId: e.store.levelId, kind: 'deck', polygon: [{x: 11, y: 1}, {x: 16, y: 1}, {x: 16, y: 5}, {x: 11, y: 5}], height: 0.12, finish: {material: 'decking'}}; });
        expect(line('railing', 5).elevation).toBeCloseTo(low + 0.12, 4);
    });
    it('every new plant grows its own way', () => {
        const e = start(), seeds = new Set(Array.from({length: 8}, (_, i) => put(e, 'tree-fruit', 14 + i * 5, 4).params?.seed));
        expect(seeds.size).toBeGreaterThan(3);
    });
});

describe('small things on furniture', () => {
    const put = (e: Editor, type: string, x: number, y: number) => {
        e.setTool('item', {type});
        e.pointer('move', at(e, x, y));
        e.pointer('up', at(e, x, y));
        return Object.values(e.store.doc.items).at(-1)!;
    };
    it('a television and a lamp stand on the board under them, a monitor too; without one they keep their usual height', () => {
        const e = start(), board = put(e, 'media-bench', 5, 4), top = board.elevation + board.h;
        for (const type of ['tv-stand', 'lamp-table', 'monitor']) expect([type, put(e, type, 5, 4).elevation]).toEqual([type, top]);
        expect(put(e, 'tv-stand', 5, 6).elevation).toBe(0);
        expect(put(e, 'monitor', 8, 6).elevation).toBe(0.75);
    });
});

describe('set down', () => {
    const click = (e: Editor, x: number, y: number) => { for (const t of ['move', 'down', 'up'] as const) e.pointer(t, at(e, x, y)); };
    it('an opening is selected; its kind follows the wall until one is chosen, D runs through them', () => {
        const e = start();
        e.setTool('opening');
        click(e, 0.18, 3);
        const list = () => Object.values(e.store.doc.openings);
        expect(list().map(o => o.type)).toEqual(['door-front']);
        expect([e.tool!.id, e.store.selection[0]!.id]).toEqual(['select', list()[0]!.id]);
        e.setTool('opening');
        e.pointer('move', at(e, 0.18, 6));
        expect(list().map(o => o.type)).toEqual(['door-front', 'window']);
        expect(e.hud!.fields[0]!.label).toMatch(/innen|inside/);
        e.tool!.key!({key: 'd'} as KeyboardEvent);
        click(e, 0.18, 6);
        expect(list().map(o => o.type)).toEqual(['door-front', 'terrace']);
    });
    it('a terrace and a fence are selected', () => {
        const e = start();
        e.setTool('zone', {kind: 'deck'});
        e.pointer('move', at(e, 12, 1));
        e.pointer('down', at(e, 12, 1));
        e.pointer('move', at(e, 15, 4));
        e.pointer('up', at(e, 15, 4));
        expect([e.tool!.id, e.store.selection.map(r => r.kind)]).toEqual(['select', ['zone']]);
    });
    it('F mirrors a selected stair as it does while it is set down', () => {
        const e = start();
        e.setTool('stair', {preset: 'quarter-winder'});
        click(e, 4, 4);
        const angles = () => Object.values(e.store.doc.stairs)[0]!.segments.flatMap(s => (s.type === 'turn' ? [s.angle] : []));
        const was = angles();
        expect(e.tool!.key!({key: 'f'} as KeyboardEvent)).toBe(true);
        expect(angles()).toEqual(was.map(a => -a));
    });
    it('a stair with turned ends stands with its back to the wall, and turns its ends in place', () => {
        for (const [x, y, wall] of [[5, 0.6, 'minY'], [5, 7.4, 'maxY'], [0.6, 4, 'minX'], [9.4, 4, 'maxX']] as const) {
            const e = start();
            e.setTool('stair', {preset: 'winder-ends'});
            click(e, x, y);
            const s = () => Object.values(e.store.doc.stairs)[0]!, box = () => boundsOf(stairLayoutOf(e.store.doc, s()).outline)!, was = box();
            const room = boundsOf(Object.values(e.store.doc.rooms).find(r => r.levelId === e.store.levelId)!.polygon)!;
            expect(Math.abs(was[wall] - room[wall]), wall).toBeLessThan(2e-3);
            expect(stairFactsOf(e.store.doc, s()).hints).toEqual([]);
            // the first step is on the side of the room
            const foot = {x: s().x, y: s().y}, away = wall.endsWith('X') ? Math.abs(foot.x - room[wall]) : Math.abs(foot.y - room[wall]);
            expect(away, wall).toBeGreaterThan(0.4);
            expect(e.tool!.key!({key: 'f'} as KeyboardEvent)).toBe(true);
            expect(stairStrip(s())).toMatchObject({bottom: 'left', top: 'left'});
            const now = box();
            for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(now[k]).toBeCloseTo(was[k], 4);
        }
    });
    it('its length is typed while it is set down', () => {
        const e = start();
        e.setTool('stair', {preset: 'winder-ends'});
        e.pointer('move', at(e, 5, 4));
        expect(e.hud!.fields!.map(f => f.id)).toEqual(['length', 'width', 'rotation']);
        e.hud!.set!('length', 4.123);
        e.hud!.set!('width', 0.9);
        click(e, 5, 4);
        expect(stairStrip(Object.values(e.store.doc.stairs)[0]!)).toMatchObject({length: 4.123, width: 0.9, bottom: 'right', top: 'right'});
    });
    it('a stair finds a way up with headroom, and stays as it was turned by hand', () => {
        for (const [x, y] of [[5, 4], [3, 3], [2, 6], [7, 5]] as const) {
            const e = start();
            e.setTool('stair');
            click(e, x, y);
            const s = Object.values(e.store.doc.stairs)[0]!;
            expect([x, y, stairFactsOf(e.store.doc, s).hints.includes('headroom')]).toEqual([x, y, false]);
        }
        const e = start();
        e.setTool('stair');
        e.pointer('move', at(e, 5, 4));
        const was = Object.values(e.store.doc.stairs)[0]!.rotation;
        e.tool!.key!({key: 'r'} as KeyboardEvent);
        e.pointer('move', at(e, 5, 4));
        expect(Object.values(e.store.doc.stairs)[0]!.rotation).toBe((was + 90) % 360);
    });
    it('copies stand in a row along the wall and stay in the room', () => {
        const e = start(), level = e.store.levelId;
        registerModelActions(e);
        e.store.update('sofa', d => { d.items['s'] = {id: 's', levelId: level, type: 'sofa-3', x: 3, y: 8 - 0.365 - 0.475, elevation: 0, rotation: 180, w: 2.3, d: 0.95, h: 0.84}; });
        e.store.select([{kind: 'item', id: 's'}]);
        for (let i = 0; i < 3; i++) e.run('edit.duplicate');
        const all = Object.values(e.store.doc.items), room = Object.values(e.store.doc.rooms).find(r => r.levelId === level)!;
        expect(all).toHaveLength(4);
        for (const a of all) {
            expect(itemCorners(a).every(c => pointInPolygon({x: c.x + (a.x - c.x) * 0.02, y: c.y + (a.y - c.y) * 0.02}, room.polygon))).toBe(true);
            for (const b of all) if (a !== b) expect(Math.max(Math.abs(a.x - b.x) / 2.3, Math.abs(a.y - b.y) / 0.95)).toBeGreaterThan(0.99);
        }
        expect([all[1]!.y, Math.abs(all[1]!.x - 3)]).toEqual([all[0]!.y, expect.closeTo(2.3, 4)]);
        e.store.update('table', d => { d.items['t'] = {id: 't', levelId: level, type: 'stool', x: 1, y: 1, elevation: 0, rotation: 0, w: 0.4, d: 0.4, h: 0.45}; });
        e.store.select([{kind: 'item', id: 't'}]);
        e.run('edit.duplicate');
        const copy = e.store.selection[0]!.id;
        e.store.update('push', d => { d.items[copy]!.x = 1; d.items[copy]!.y = 1.6; });
        e.run('edit.duplicate');
        expect(e.store.doc.items[e.store.selection[0]!.id]).toMatchObject({x: 1, y: 2.2});
    });
    it('rooms count on every storey from one; everything selected says what it is', () => {
        const e = start();
        registerModelActions(e);
        expect(Object.values(e.store.doc.rooms).map(r => r.name)).toEqual(['Raum 1', 'Raum 1']);
        e.run('edit.selectAll');
        expect(e.toast?.text).toMatch(/4 Wände/);
    });
});

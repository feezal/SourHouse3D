// The short set of tools for small models (src/mcp/short.ts): rooms and sides instead of coordinates, and places that are worked out here.
import {beforeEach, describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {fault} from '../src/assistant/schema.ts';
import {intersectConvex} from '../src/geom/clip.ts';
import {area, boundsOf} from '../src/geom/vec.ts';
import {followThings, itemCorners} from '../src/model/commands/index.ts';
import {itemType} from '../src/catalog/index.ts';
import {openingPlace} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {hasMaterial} from '../src/materials/index.ts';
import type {Program} from '../src/mcp/contract.ts';
import {instructions} from '../src/mcp/guide.ts';
import {SHORT_TOOLS} from '../src/mcp/short.ts';
import {specsFor} from '../src/mcp/specs.ts';
import {Work} from '../src/mcp/work.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';

const SMALL: Program = {id: 'p1', name: 'LM Studio', may: 'change', set: 'short'};
let store: Store, told: string[], where: {projectId: string; cameFrom: null}, work: Work;
beforeEach(() => {
    store = new Store(emptyHome('Haus am See'));
    store.addReconciler(reconcileRooms);
    told = [];
    where = {projectId: 'one', cameFrom: null};
    work = new Work({
        editor: new Editor(store), where, library: null, photograph: async () => null, draw: async () => '', names: {all: async () => [], put: async () => undefined}, changed: (p, what) => void told.push(`${p.name}: ${what}`),
    });
});
const use = async (name: string, args: Record<string, unknown> = {}, program = SMALL) => {
    const r = await work.call(program, name, args);
    return {bad: r.failed, text: r.content.map(c => (c.kind === 'text' ? c.text : '')).join('\n')};
};
/** 10 × 8 outside: a living room on the left, a bath of 3 × 3 at the top right, a bedroom below it */
async function home() {
    await use('read_house');
    await use('build_house', {width: 10, depth: 8, roof: 'gable'});
    await use('split_room', {room: 'r1', side: 'right', size: 3, door: true, new_name: 'Bad'});
    await use('split_room', {room: 'Bad', side: 'bottom', size: 3, door: true, new_name: 'Schlafen'});
    await use('change_room', {room: 'r1', name: 'Wohnen'});
}
const named = (name: string) => Object.values(store.doc.rooms).find(r => r.name === name)!;
const items = () => Object.values(store.doc.items);

describe('the short set', () => {
    it('is short, has examples that can be carried out, and names only what there is', () => {
        expect(JSON.stringify(SHORT_TOOLS).length + instructions(SMALL).length).toBeLessThan(12000);
        for (const s of SHORT_TOOLS) {
            for (const example of s.description.match(/\{"[^}]*\}/g) ?? []) expect(fault(JSON.parse(example), s.input), s.name).toBeNull();
            for (const text of JSON.stringify(s.input).match(/walls and ceiling: [^"]*/g) ?? []) for (const m of text.replace('walls and ceiling: ', '').replace('; floor: ', ', ').split(', ')) expect(hasMaterial(m), m).toBe(true);
        }
        for (const id of ['sofa-3', 'toilet', 'washbasin', 'shower', 'bed-double', 'table-dining']) expect(itemType(id), id).toBeDefined();
    });
    it('gives a program that may only read nothing to change with', async () => {
        const may = specsFor({may: 'read', set: 'short'}).map(s => s.name);
        expect(may).toEqual(['read_house', 'read_room', 'find_things']);
        expect((await use('build_house', {width: 9, depth: 7}, {...SMALL, may: 'read'})).bad).toBe(true);
        expect(store.doc.walls).toEqual({});
    });
    it('changes only the house that was read last', async () => {
        expect((await use('build_house', {width: 9, depth: 7})).text).toMatch(/^NOT DONE yet[^]*no rooms[^]*call build_house again/);
        where.projectId = 'two';
        expect((await use('build_house', {width: 9, depth: 7})).text).toContain('has opened another house');
        await use('read_house');
        expect((await use('build_house', {width: 9, depth: 7})).bad).toBe(false);
        where.projectId = 'one';
        expect((await use('remove', {names: ['w1']})).bad).toBe(true);
    });
    it('builds, divides and reads a house', async () => {
        await home();
        expect(Object.values(store.doc.rooms).filter(r => r.levelId === store.levelId).map(r => r.name).toSorted()).toEqual(['Bad', 'Schlafen', 'Wohnen']);
        const all = (await use('read_house')).text, room = (await use('read_room', {room: 'bad'})).text;
        expect(all).toMatch(/r\d+ "Bad": [\d.]+ m², 3 wide × 4\.155 deep/);
        expect(room).toMatch(/top wall \(w\d+, outer wall\), default: no door or window/);
        expect(room).toMatch(/bottom wall .*o\d+ door/);
        expect((await use('read_room', {room: 'Ballsaal'})).text).toContain('the rooms are r');
    });
    it('finds a free place at a wall, and says when there is none', async () => {
        await home();
        for (const type of ['toilet', 'washbasin', 'shower']) expect((await use('add_thing', {type, room: 'Bad'})).text).toMatch(/^Done: i\d+ /);
        expect((await use('add_thing', {type: 'sofa-3', room: 'Wohnen', side: 'left'})).text).toContain('looks to the right');
        const before = store.doc, no = await use('add_thing', {type: 'bed-double', room: 'Bad', width: 4});
        expect(no).toMatchObject({bad: true, text: expect.stringContaining('there is no room for it') as string});
        expect(store.doc).toBe(before);
        // the side was the wrong one: it says which is right
        expect((await use('add_thing', {type: 'bed-double', room: 'Bad', side: 'left', width: 2.9})).text).toMatch(/no free place .* It would fit at the (top|right) wall/);
        expect((await use('add_thing', {type: 'sofa', room: 'Wohnen'})).text).toContain('sofa-2');
        // a trial leaves nothing behind: the names go on without a gap
        expect((await use('read_house')).text.match(/i\d+/g)).toEqual(expect.arrayContaining(['i1', 'i2', 'i3', 'i4']));
    });
    it('puts chairs around a table and a lamp on it', async () => {
        await home();
        await use('add_thing', {type: 'table-dining', room: 'Wohnen'});
        for (let i = 0; i < 4; i++) expect((await use('add_thing', {type: 'chair-wood', room: 'Wohnen', next_to: 'i1'})).bad).toBe(false);
        const [table, ...chairs] = items() as [ReturnType<typeof items>[number], ...ReturnType<typeof items>];
        expect(new Set(chairs.map(c => `${c.x} ${c.y}`)).size).toBe(4);
        for (const c of chairs) expect(Math.hypot(c.x - table.x, c.y - table.y)).toBeLessThan(1.3);
        // "next to" a chair at the table means the table too, and nobody sits in the middle of it
        const more = await use('add_thing', {type: 'chair-wood', room: 'Wohnen', next_to: 'i2'}), last = items().at(-1)!;
        if (!more.bad) expect(Math.hypot(last.x - table.x, last.y - table.y)).toBeLessThan(1.3);
        else expect(more.text).toContain('next to i1');
        expect((await use('add_thing', {type: 'chair-wood', room: 'Wohnen', x: table.x, y: table.y})).text).toMatch(/NOT DONE: .*next_to "i1"/);
        await use('add_thing', {type: 'lamp-table', room: 'Wohnen', on: 'i1'});
        expect(items().find(i => i.type === 'lamp-table')!.elevation).toBeCloseTo(table.h, 2);
    });
    it('moves by so much, and takes numbers that came as text', async () => {
        await home();
        await use('add_thing', {type: 'chair-wood', room: 'Wohnen', x: 3, y: 3});
        expect((await use('change_thing', {thing: 'i1', move_right: '-0,3', move_down: 0.2, color: ''})).bad).toBe(false);
        expect(items()[0]).toMatchObject({x: 2.7, y: 3.2});
        await use('add_opening', {type: 'window', room: 'Wohnen', side: 'top', width: 1, height: 0.6, sill: 1.4});
        const o = Object.values(store.doc.openings).find(x => x.type === 'window')!, x = openingPlace(o, store.doc.walls[o.wallId]!).p.x, name = /(o\d+) window/.exec((await use('read_room', {room: 'Wohnen'})).text)![1]!;
        expect(o).toMatchObject({width: 1, height: 0.6, sill: 1.4});
        expect((await use('change_opening', {opening: name, move_down: 0.4})).text).toContain('use move_right');
        await use('change_opening', {opening: name, move_right: 0.4});
        expect(openingPlace(store.doc.openings[o.id]!, store.doc.walls[o.wallId]!).p.x).toBeCloseTo(x + 0.4, 6);
    });
    it('puts windows and entrances into outer walls only', async () => {
        await home();
        const no = await use('add_opening', {type: 'window', room: 'Bad', side: 'left'});
        expect(no).toMatchObject({bad: true, text: expect.stringContaining('The outer walls of this room: top, right') as string});
        expect((await use('read_house')).text).toMatch(/"Bad".*outer walls: top, right;/);
        expect((await use('add_opening', {type: 'window-fixed', room: 'Bad', side: 'left', width: 0.8})).bad).toBe(false);
    });
    it('paints one wall of one room, and the outside', async () => {
        await home();
        await use('paint', {room: 'Schlafen', part: 'walls', side: 'left', color: '#1f3a5f'});
        const blue = Object.values(store.doc.walls).flatMap(w => [w.finishLeft, w.finishRight]).filter(f => f?.color === '#1f3a5f');
        expect(blue).toHaveLength(1);
        await use('paint', {room: 'Bad', part: 'floor', material: 'tiles-ceramic'});
        expect(named('Bad').floor.material).toBe('tiles-ceramic');
        expect((await use('paint', {room: 'outside', part: 'walls', color: '#fff2b0'})).bad).toBe(false);
        expect((await use('paint', {room: 'Bad', part: 'floor', material: 'tiles'})).text).toContain('tiles-ceramic');
    });
    it('divides by the size of the new room', async () => {
        await home();
        const r = await use('split_room', {room: 'Wohnen', side: 'left', size: 2.5, door: true, new_name: 'Büro'}), b = boundsOf(named('Büro').polygon)!;
        expect(r.bad, r.text).toBe(false);
        expect(b.maxX - b.minX).toBeCloseTo(2.5, 4);
        expect(b.minX).toBeLessThan(boundsOf(named('Wohnen').polygon)!.minX);
        expect((await use('split_room', {room: 'Bad', side: 'left', size: 3})).text).toMatch(/NOT DONE: a room of 3 at the left leaves nothing/);
    });
    it('does not take a misunderstanding for a wish', async () => {
        await home();
        const before = store.doc, b = boundsOf(named('Bad').polygon)!;
        // half a metre more, not half a metre
        expect((await use('change_room', {room: 'Bad', width: 0.5})).text).toMatch(/0\.5 m more would be 3\.5/);
        expect((await use('change_room', {room: 'Bad', width: b.maxX - b.minX})).text).toContain('already');
        expect((await use('add_thing', {type: 'toilet', room: 'Bad', width: 40})).text).toMatch(/All lengths are metres/);
        expect(store.doc).toBe(before);
        await use('change_room', {room: 'Bad', name: 'WC', width: b.maxX - b.minX});
        expect(store.doc.walls).toEqual(before.walls);
        // what is on something is there, whatever else is said; a type in capitals is the same type
        await use('add_thing', {type: 'Table-Dining', room: 'Wohnen'});
        const lamp = await use('add_thing', {type: 'lamp-table-cone', room: 'Wohnen', x: 1, y: 1, on: 'i1'}), [table, light] = items();
        expect(lamp.bad, lamp.text).toBe(false);
        expect(light!.elevation).toBeCloseTo(table!.h, 2);
        await use('add_thing', {type: 'lamp-table', room: 'Wohnen', next_to: 'i1'});
        expect(items().at(-1)!.elevation).toBeCloseTo(table!.h, 2);
        // an exact place stays, also when a side is named that is far away
        await use('add_thing', {type: 'chair-wood', room: 'Wohnen', x: 1.5, y: 6, side: 'right'});
        expect(items().at(-1)).toMatchObject({x: 1.5, y: 6});
    });
    it('takes no place for free where another thing stands, not for a plant either', async () => {
        await home();
        await use('add_thing', {type: 'desk', room: 'Schlafen', side: 'bottom'});
        for (const side of ['bottom', 'bottom', 'right']) await use('add_thing', {type: 'pot-ficus', room: 'Schlafen', side});
        const all = items();
        expect(all.length).toBeGreaterThan(2);
        for (const a of all) for (const b of all) if (a.id < b.id) {
            const both = intersectConvex(itemCorners(a), itemCorners(b));
            expect(both ? area(both) : 0, `${a.type} ${b.type}`).toBeLessThan(0.1);
        }
    });
    it('is one step to undo for each call, in the words of the person', async () => {
        await home();
        const before = store.doc;
        await use('split_room', {room: 'Wohnen', side: 'top', door: true, new_name: 'Küche'});
        expect(store.undoLabel).toBe('LM Studio: Wohnen | Küche');
        expect(told.at(-1)).toBe('LM Studio: Wohnen | Küche');
        store.undo();
        expect(store.doc.walls).toEqual(before.walls);
        await use('add_thing', {type: 'toilet', room: 'Bad'});
        expect(told.at(-1)).toMatch(/^LM Studio: \+ \S/);
    });
    it('tells what the person has changed in between', async () => {
        await home();
        await use('add_thing', {type: 'chair-wood', room: 'Wohnen', x: 3, y: 3});
        store.update('von Hand', d => { Object.values(d.items)[0]!.x = 3.5; });
        expect((await use('add_thing', {type: 'chair-wood', room: 'Wohnen', x: 5, y: 3})).text).toMatch(/has changed this:[^]*i1 chair-wood \(3\.5,3\)/);
    });
});

describe('connect', () => {
    it('joins two things with what both of them take, and says what is missing otherwise', async () => {
        store.addReconciler(followThings);
        await home();
        await use('add_thing', {type: 'water-meter', room: 'Bad', side: 'right'});
        await use('add_thing', {type: 'valve', room: 'Bad', side: 'right'});
        await use('add_thing', {type: 'socket', room: 'Wohnen', side: 'left'});
        const [meter, valve, socket] = ['water-meter', 'valve', 'socket'].map(t => store.doc.items[items().find(i => i.type === t)!.id]!), house = (await use('read_house')).text;
        const name = (type: string): string => new RegExp(`(i\\d+) ${type}`).exec(house)![1]!;
        const r = await use('connect', {from: name('water-meter'), to: name('valve')}), l = Object.values(store.doc.lines)[0]!;
        expect(r.text).toMatch(/^Done: ln1 water pipe, .* from i\d+\/out to i\d+\/in/);
        expect([l.from, l.to]).toEqual([{item: meter!.id, port: 'out'}, {item: valve!.id, port: 'in'}]);
        expect(told.at(-1)).toMatch(/LM Studio: \+ (Trinkwasser|Drinking water)/);
        const bad = await use('connect', {from: name('water-meter'), to: name('socket')});
        expect([bad.bad, bad.text]).toEqual([true, expect.stringContaining('takes water')]);
        expect(socket).toBeDefined();
        // it has a name to be taken away by
        expect((await use('read_house')).text).toMatch(/pipes and cables: ln1 water pipe from i\d+ to i\d+/);
        expect((await use('remove', {names: ['ln1']})).text).toContain('1 removed');
    });
    it('reaches what stands outside the rooms', async () => {
        await home();
        store.update('x', d => {
            const at = {levelId: d.levels[0]!.id, rotation: 0};
            d.items['tap'] = {id: 'tap', ...at, type: 'outdoor-tap', x: 2, y: 8.065, elevation: 0.5, w: 0.07, d: 0.13, h: 0.11};
            d.items['rain'] = {id: 'rain', ...at, type: 'sprinkler-impact', x: 4, y: 14, elevation: -0.27, w: 0.2, d: 0.2, h: 0.3};
        });
        const [, tap, rain] = /outside the rooms: (i\d+) outdoor-tap, (i\d+) sprinkler-impact/.exec((await use('read_house')).text)!;
        expect((await use('connect', {from: tap, to: rain})).text).toContain('garden hose');
        expect(Object.values(store.doc.lines)).toHaveLength(1);
    });
});

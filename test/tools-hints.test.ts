import {beforeEach, describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {stairPreset} from '../src/geom/stairs.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock, hiddenWindows} from '../src/model/commands/index.ts';
import {setLanguage} from '../src/i18n/index.ts';
import type {Item, OpeningType} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

let e: Editor;
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
/** the wall along the top, y near 0 */
const top = () => Object.values(e.store.doc.walls).find(w => w.levelId === e.store.levelId && Math.abs(w.a.y - w.b.y) < 1e-6 && w.a.y < 1)!;
const window = (id: string, x: number, more: object = {}, type: OpeningType = 'window'): void => {
    const w = top();
    e.store.update('window', d => void (d.openings[id] = {...openingDefaults(type), id, wallId: w.id, type, pos: Math.abs(x - w.a.x), width: 1, height: 1.3, sill: 0.9, ...more}));
};
const thing = (type: string, more: Partial<Item>): Item => ({id: 'i', levelId: e.store.levelId, type, x: 5, y: 0.7, elevation: 0, rotation: 0, ...itemType(type)!.size, ...more});

beforeEach(() => {
    setLanguage('de');
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
});

describe('furniture before a window', () => {
    it('a wardrobe before two windows hides both, one beside them none', () => {
        window('a', 4.3);
        window('b', 5.7);
        const tall = {w: 2, d: 0.6, h: 2.36};
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', tall))).toEqual(['a', 'b']);
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', {...tall, x: 8}))).toEqual([]);
        // in the middle of the room it hides nothing, and neither does a sliver of its side
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', {...tall, y: 3}))).toEqual([]);
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', {...tall, x: 7.1}))).toEqual([]);
    });
    it('what ends at the sill, curtains and lamps hide nothing', () => {
        window('a', 5);
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', {w: 1.6, d: 0.4, h: 0.95}))).toEqual([]);
        expect(hiddenWindows(e.store.doc, thing('curtain', {}))).toEqual([]);
        expect(hiddenWindows(e.store.doc, thing('wardrobe-modular', {w: 0.8, d: 0.4, h: 0.7, elevation: 1.4}))).toEqual(['a']);
    });
    it('it is said while the piece hangs on the pointer and while it is moved, and it is not refused', () => {
        window('a', 4.3);
        window('b', 5.7);
        e.setTool('item', {type: 'wardrobe-modular', size: {w: 2, d: 0.6, h: 2.36}});
        e.pointer('move', at(8, 4));
        expect(e.tool!.hud!()!.note).not.toContain('verdeckt');
        e.pointer('move', at(5, 0.7));
        expect(e.tool!.hud!()!.note).toContain('verdeckt 2 Fenster');
        e.pointer('up', at(5, 0.7));
        const i = Object.values(e.store.doc.items)[0]!, hit = {kind: 'item' as const, id: i.id};
        expect(i.y).toBeLessThan(0.8);
        e.pointer('down', at(i.x, i.y, {hit}));
        e.pointer('move', at(i.x + 1, i.y, {hit}));
        expect(e.tool!.hud!()!.note).toContain('verdeckt Fenster');
        e.cancel();
    });
});

describe('a floor material in the plan', () => {
    const under = (kind: 'stair' | 'item') => ({hit: {kind, id: 'x'}});
    beforeEach(() => e.store.update('stair', d => {
        d.stairs['x'] = {id: 'x', levelId: e.store.levelId, x: 5, y: 5, rotation: 0, preset: 'straight', width: 1, style: 'closed', segments: stairPreset('straight')!.segments(2.75, 1), railing: 'both', treads: {material: 'carpet'}};
        d.items['x'] = thing('wardrobe-modular', {id: 'x'});
    }));
    const room = () => Object.values(e.store.doc.rooms).find(r => r.levelId === e.store.levelId && r.auto)!;
    it('goes to the room under the sign of a stair, and says how the stair is meant', () => {
        e.setTool('paint', {finish: {material: 'laminate'}});
        e.pointer('move', at(5, 4, under('stair')));
        expect(e.store.hover).toEqual({kind: 'room', id: room().id, part: 'floor'});
        expect(e.tool!.hud!()!.note).toContain('Alt: Treppe');
        e.pointer('up', at(5, 4, under('stair')));
        expect(room().floor.material).toBe('laminate');
        expect(e.store.doc.stairs['x']!.treads.material).toBe('carpet');
    });
    it('Alt means the stair, 3D what is pointed at', () => {
        e.setTool('paint', {finish: {material: 'laminate'}});
        const before = room().floor.material;
        e.pointer('move', at(5, 4, {...under('stair')}));
        e.pointer('up', at(5, 4, {...under('stair'), alt: true}));
        expect(e.store.doc.stairs['x']!.treads.material).toBe('laminate');
        expect(room().floor.material).toBe(before);
        e.store.undo();
        e.pointer('move', at(5, 4, {hit: {kind: 'stair', id: 'x', part: 'treads'}, view: '3d'}));
        e.pointer('up', at(5, 4, {hit: {kind: 'stair', id: 'x', part: 'treads'}, view: '3d'}));
        expect(e.store.doc.stairs['x']!.treads.material).toBe('laminate');
    });
    it('laminate goes under furniture too, but a colour paints the furniture', () => {
        e.setTool('paint', {finish: {material: 'laminate'}});
        e.pointer('move', at(5, 4, under('item')));
        expect(e.store.hover?.kind).toBe('room');
        e.setTool('paint', {finish: {material: 'paint', color: '#336699'}});
        e.pointer('move', at(5, 4, under('item')));
        expect(e.store.hover?.kind).toBe('item');
        e.pointer('move', at(5, 4, under('stair')));
        expect(e.store.hover?.kind).toBe('stair');
    });
});

it('the door tool says which kind the wall under the pointer gets', () => {
    e.setTool('opening');
    expect(e.tool!.now).toBeUndefined();
    let told = 0;
    e.subscribe(x => void (x === 'tool' && told++));
    e.pointer('move', at(5, 0.1));
    expect(e.tool!.now).toEqual({type: 'door-front'});
    e.pointer('move', at(5.2, 0.1));
    expect(told).toBe(1);
});

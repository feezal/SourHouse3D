// Another piece in the place of one that is there: the same thing for whoever has its id.
import {beforeEach, describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {Editor} from '../src/app/editor.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import {replaced} from '../src/tools/replace.ts';

let e: Editor;
beforeEach(() => {
    e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
});
const put = (id: string, type: string, x: number, y: number, more: Partial<Item> = {}): void =>
    e.store.update('put', d => void (d.items[id] = {id, levelId: e.store.levelId, type, x, y, elevation: 0, rotation: 0, ...(itemType(type)?.size ?? {w: 0.3, d: 0.3, h: 1.3}), ...more}));
const swap = (id: string, type: string): Item => {
    const changed = replaced(e.store.doc, [id], type);
    expect(changed[0]?.id).toBe(id);
    e.store.update('swap', d => { for (const i of changed) d.items[i.id] = i; });
    return e.store.doc.items[id]!;
};
const wallFace = (): number => Math.min(...Object.values(e.store.doc.rooms).flatMap(r => r.polygon.map(p => p.y)));

describe('replacing a piece', () => {
    it('keeps id, name, place, storey, rotation and what a dashboard was told; the rest is new', () => {
        put('lamp', 'asset:gone', 3, 4, {rotation: 30, name: 'Lampe links', props: {device: 'x'}, finishes: {a: {material: 'paint'}}, light: {on: true}});
        const was = e.store.doc.items['lamp']!, now = swap('lamp', 'lamp-paper');
        expect(now).toMatchObject({id: 'lamp', name: 'Lampe links', x: 3, y: 4, rotation: 30, levelId: was.levelId, elevation: 0, props: {device: 'x'}, type: 'lamp-paper', w: 0.22, d: 0.22, h: 1.4, light: {on: true}});
        expect(now.params!['shape']).toBe('square');
        expect(now.finishes).toBeUndefined();
        e.store.undo();
        expect(e.store.doc.items['lamp']).toEqual(was);
    });
    it('is the same piece for feezal', async () => {
        put('lamp', 'lamp-floor', 3, 4);
        swap('lamp', 'lamp-paper');
        const {glb} = await feezalGlb(e.store.doc, new HouseBuilder().build(e.store.doc)), n = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true);
        const json = new TextDecoder().decode(glb.subarray(20, 20 + n));
        expect(json).toMatch(/"id":"lamp"[^{}]*"catalogId":"SourHouse3D#lamp-paper"/);
    });
    it('keeps its back at the wall', () => {
        const y = wallFace(), old = itemType('bookcase-modular') ?? itemType('desk')!;
        put('b', old.id, 4, y + old.size.d / 2);
        const now = swap('b', 'desk');
        expect(now.y - now.d / 2).toBeCloseTo(y, 3);
        expect(now.x).toBe(4);
    });
    it('stands on what the old one stood on, and carries what stood on that', () => {
        put('t', 'desk', 5, 4);
        const top = e.store.doc.items['t']!.h * (itemType('desk')!.surface ?? 1);
        put('l', 'lamp-table', 5, 4, {elevation: top});
        expect(swap('l', 'laptop').elevation).toBeCloseTo(top, 3);
        const t = swap('t', 'table-coffee');
        expect(e.store.doc.items['l']!.elevation).toBeCloseTo(t.h * (itemType('table-coffee')!.surface ?? 1), 3);
        // a wardrobe does not stand on a table
        expect(swap('l', 'chair-office').elevation).toBe(0);
    });
    it('goes to where such a thing belongs', () => {
        const y = wallFace(), level = e.store.doc.levels[0]!, wallThing = itemType('wall-shelf-floating')!;
        put('a', 'stool', 3, y + 0.4, {rotation: 90});
        const shelf = swap('a', wallThing.id);
        expect(shelf.y - shelf.d / 2).toBeCloseTo(y, 3);
        expect(shelf).toMatchObject({rotation: 0, elevation: wallThing.elevation});
        put('p', 'stool', 5, 4);
        const ceiling = swap('p', 'lamp-pendant');
        expect(ceiling.elevation + ceiling.h).toBeCloseTo(level.height, 2);
        expect(swap('p', 'stool').elevation).toBe(0);
    });
    it('takes several, a table and what stands on it among them', () => {
        put('t', 'desk', 5, 4);
        put('l', 'lamp-table', 5, 4, {elevation: 0.75});
        const list = replaced(e.store.doc, ['t', 'l'], 'table-side');
        expect(list.map(i => [i.id, i.type])).toEqual([['t', 'table-side'], ['l', 'table-side']]);
        expect(list[1]!.elevation).toBeCloseTo(0.5, 3);
    });
    it('says no to what does not exist', () => {
        put('a', 'stool', 3, 3);
        expect(replaced(e.store.doc, ['a'], 'no-such-thing')).toEqual([]);
        expect(replaced(e.store.doc, ['zz'], 'stool')).toEqual([]);
    });
});

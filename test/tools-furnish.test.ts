import {describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import type {Item} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import type {PlanPointer} from '../src/tools/types.ts';

function start(): Editor {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    registerTools(e);
    registerModelActions(e);
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    return e;
}
const at = (x: number, y: number, more: Partial<PlanPointer> = {}): PlanPointer =>
    ({p: {x, y}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: x * 60, clientY: y * 60, shift: false, alt: false, ctrl: false, button: 0, ...more});
const has = (e: Editor, id: string, type: string, x: number, y: number, more: Partial<Item> = {}): void =>
    e.store.update('put', d => void (d.items[id] = {id, levelId: e.store.levelId, type, x, y, elevation: 0, rotation: 0, ...itemType(type)!.size, ...more}));
const put = (e: Editor, type: string, x: number, y: number, more: Partial<PlanPointer> = {}): Item => {
    const before = new Set(Object.keys(e.store.doc.items));
    e.setTool('item', {type});
    e.pointer('move', at(x, y, more));
    e.pointer('up', at(x, y, more));
    return Object.values(e.store.doc.items).find(i => !before.has(i.id))!;
};
const drag = (e: Editor, id: string, to: {x: number; y: number}): void => {
    const i = e.store.doc.items[id]!, hit = {kind: 'item' as const, id};
    e.setTool('select');
    e.pointer('down', at(i.x, i.y, {hit}));
    e.pointer('move', at((i.x + to.x) / 2, (i.y + to.y) / 2, {hit}));
    e.pointer('move', at(to.x, to.y, {hit}));
    e.pointer('up', at(to.x, to.y, {hit}));
};

describe('chairs and tables', () => {
    it('four chairs around a round table look at it and stand crosswise', () => {
        const e = start();
        has(e, 'table', 'table-round', 5, 4);
        const got = [[5, 3.1], [5.95, 4.05], [5.04, 4.9], [4.1, 3.96]].map(([x, y]) => put(e, 'chair-wood', x!, y!));
        // the front is +y: north of the table that is towards it
        expect(got.map(c => c.rotation)).toEqual([0, 90, 180, 270]);
        for (const c of got) expect(Math.hypot(c.x - 5, c.y - 4)).toBeCloseTo(0.6 + 0.25 - 0.12, 3);
        expect(got.map(c => c.elevation)).toEqual([0, 0, 0, 0]);
    });
    it('along a long table they take equal places, across from each other, also when it stands askew', () => {
        const e = start();
        has(e, 'table', 'table-dining', 5, 4);
        const xs = [4.35, 5.05, 5.63].map(x => put(e, 'chair-wood', x, 3.3));
        expect(xs.map(c => c.x)).toEqual([4.4, 5, 5.6].map(v => expect.closeTo(v, 3)));
        expect(put(e, 'chair-wood', 4.44, 4.8)).toMatchObject({x: expect.closeTo(4.4, 3), rotation: 180});
        expect(put(e, 'chair-wood', 6.2, 4.05)).toMatchObject({y: expect.closeTo(4, 3), rotation: 90});
        const f = start();
        has(f, 'table', 'table-dining', 5, 4, {rotation: 30});
        expect(put(f, 'chair-wood', 5 + 0.75 * Math.sin(Math.PI / 6), 4 - 0.75 * Math.cos(Math.PI / 6)).rotation).toBeCloseTo(30, 3);
    });
    it('R and Alt overrule, a chair far off stays as it is, and one turned away by hand is not turned back', () => {
        const e = start();
        has(e, 'table', 'table-dining', 5, 4);
        expect(put(e, 'chair-wood', 6.2, 4, {alt: true}).rotation).toBe(0);
        expect(put(e, 'chair-wood', 7.5, 6.5).rotation).toBe(0);
        has(e, 'askew', 'chair-wood', 5, 3.3, {rotation: 20});
        drag(e, 'askew', {x: 5.3, y: 3.3});
        expect(e.store.doc.items.askew!.rotation).toBe(20);
        has(e, 'far', 'chair-wood', 2, 6);
        drag(e, 'far', {x: 5, y: 4.75});
        expect(e.store.doc.items.far!.rotation).toBe(180);
    });
});

describe('what stands on something', () => {
    it('a small lamp at the edge of a night table stays on it', () => {
        const e = start();
        has(e, 'bed', 'bed-double', 4, 3);
        has(e, 'night', 'night-table', 4 + 0.93 + 0.225, 2.15);
        const n = e.store.doc.items.night!;
        for (const x of [n.x - 0.2, n.x - 0.1, n.x, n.x + 0.2]) {
            const e2 = start();
            e2.store.update('same', d => { for (const i of Object.values(e.store.doc.items)) d.items[i.id] = {...i, levelId: e2.store.levelId}; });
            const lamp = put(e2, 'lamp-table', x, n.y + 0.1);
            expect(lamp.elevation).toBeCloseTo(n.h, 3);
            expect(Math.abs(lamp.x - n.x)).toBeLessThanOrEqual((n.w - lamp.w) / 2 + 1e-3);
        }
    });
    it('a lowboard pushed under a television lifts it, in one step', () => {
        const e = start();
        has(e, 'tv', 'tv-stand', 4, 2);
        has(e, 'chair', 'chair-wood', 4.5, 2);
        has(e, 'board', 'media-bench', 4, 5);
        drag(e, 'board', {x: 4, y: 2});
        const {tv, board, chair} = e.store.doc.items;
        expect(tv!.elevation).toBeCloseTo(board!.h, 3);
        expect(chair!.elevation).toBe(0);
        e.store.undo();
        expect(e.store.doc.items).toMatchObject({tv: {elevation: 0}, board: {y: 5}});
        const b2 = put(e, 'media-bench', 4, 2);
        expect(e.store.doc.items.tv!.elevation).toBeCloseTo(b2.h, 3);
    });
});

describe('copies and mirrored ones', () => {
    it('Ctrl+V hangs on the pointer until the click; Esc takes it back; the original and what stands on it stay', () => {
        const e = start();
        has(e, 'chest', 'sideboard', 3, 5);
        has(e, 'lamp', 'lamp-table', 3, 5, {elevation: 0.75});
        e.setTool('select');
        e.store.select([{kind: 'item', id: 'chest'}]);
        e.run('edit.copy');
        const before = e.store.doc;
        e.pointer('move', at(6, 5.5));
        e.run('edit.paste');
        e.pointer('move', at(7, 6));
        expect(Object.values(e.store.doc.items)).toHaveLength(3);
        e.cancel();
        expect(e.store.doc).toEqual(before);
        e.run('edit.paste');
        e.pointer('move', at(7, 6));
        e.pointer('up', at(7, 6));
        const copy = Object.values(e.store.doc.items).find(i => !before.items[i.id])!;
        expect(Math.hypot(copy.x - 7, copy.y - 6)).toBeLessThan(0.2);
        expect(e.store.doc.items).toMatchObject(before.items);
        expect(e.store.selection.map(r => r.id)).toEqual([copy.id]);
        expect(e.tool!.id).toBe('select');
        e.store.undo();
        expect(e.store.doc).toEqual(before);
    });
    it('several keep their order, to another storey they go to the same place', () => {
        const e = start();
        has(e, 'a', 'chair-wood', 3, 5);
        has(e, 'b', 'chair-wood', 4, 5.5);
        e.store.select([{kind: 'item', id: 'a'}, {kind: 'item', id: 'b'}]);
        e.run('edit.copy');
        e.pointer('move', at(6, 3));
        e.run('edit.paste');
        e.pointer('move', at(7, 3));
        e.pointer('up', at(7, 3));
        const [a, b] = e.store.selection.map(r => e.store.doc.items[r.id]!) as [Item, Item];
        expect([b.x - a.x, b.y - a.y]).toEqual([expect.closeTo(1, 3), expect.closeTo(0.5, 3)]);
        e.run('level.add.above');
        e.run('edit.paste');
        const up = Object.values(e.store.doc.items).filter(i => i.levelId === e.store.levelId);
        expect(up.map(i => [i.x, i.y]).toSorted()).toEqual([[3, 5], [4, 5.5]]);
    });
    it('mirroring a sofa with a chaise makes it the other one', () => {
        const e = start();
        has(e, 'sofa', 'sofa-3-chaise', 5, 4, {params: {side: 'right'}});
        e.store.select([{kind: 'item', id: 'sofa'}]);
        e.run('edit.mirror');
        expect(e.store.doc.items.sofa!.params!.side).toBe('left');
        expect(e.store.doc.items.sofa!.mirrored).toBeFalsy();
        has(e, 'arm', 'armchair-wood', 2, 4);
        e.store.select([{kind: 'item', id: 'arm'}]);
        e.run('edit.mirror');
        expect(e.store.doc.items.arm!.mirrored).toBe(true);
    });
});

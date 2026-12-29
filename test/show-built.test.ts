import {expect, test} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {itemType} from '../src/catalog/index.ts';
import {viewOf} from '../src/ui/show-built.ts';

const editor = () => {
    const e = new Editor();
    e.store.addReconciler(reconcileRooms);
    return e;
};
const wall = (e: Editor, id: string, ax: number, ay: number, bx: number, by: number, thickness = 0.3) => e.store.update('wall', d => void (d.walls[id] = {id, levelId: d.levels[0]!.id, a: {x: ax, y: ay}, b: {x: bx, y: by}, thickness}));

test('a house with a roof is shown whole, from outside; also when nobody knows any more what was built', () => {
    const e = editor(), before = e.store.doc;
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    expect(Object.keys(e.store.doc.roofs).length).toBeGreaterThan(0);
    expect(viewOf(e.store.doc, before)).toEqual({whole: true});
    expect(viewOf(e.store.doc, null)).toEqual({whole: true});
});
test('furniture and a partition in it are shown in their room', () => {
    const e = editor();
    e.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    let before = e.store.doc;
    const levelId = e.store.levelId, room = Object.values(before.rooms).find(r => r.levelId === levelId)!;
    e.store.update('sofa', d => void (d.items['i'] = {id: 'i', levelId, type: 'sofa-3', x: 5, y: 4, elevation: 0, rotation: 0, ...itemType('sofa-3')!.size}));
    expect(viewOf(e.store.doc, before)).toEqual({whole: false, levelId, roomId: room.id});
    before = e.store.doc;
    wall(e, 'p', 5, 0, 5, 8, 0.115);
    expect(viewOf(e.store.doc, before)).toMatchObject({whole: false, levelId});
});
test('a single room without a roof is seen from above', () => {
    const e = editor(), before = e.store.doc;
    wall(e, 'a', 0, 0, 4, 0);
    wall(e, 'b', 4, 0, 4, 3);
    wall(e, 'c', 4, 3, 0, 3);
    wall(e, 'd', 0, 3, 0, 0);
    expect(viewOf(e.store.doc, before)).toEqual({whole: false, levelId: e.store.levelId, roomId: Object.keys(e.store.doc.rooms)[0]});
});

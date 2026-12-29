import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {registerTools} from '../src/tools/index.ts';

function start(): Editor {
    const editor = new Editor();
    editor.store.addReconciler(reconcileRooms);
    registerTools(editor);
    editor.store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.8}));
    return editor;
}

describe('the 3D view follows the work', () => {
    it('closes the house for what is done outside and opens it for what is done inside', () => {
        const e = start();
        for (const [tool, options, levels] of [
            ['house', undefined, 'all'], ['stair', undefined, 'current'], ['roof', undefined, 'all'], ['wall', undefined, 'current'],
            ['zone', {kind: 'lawn'}, 'all'], ['item', {type: 'bookcase-modular'}, 'current'], ['dormer', undefined, 'all'],
            ['paint', {finish: {material: 'paint'}}, 'current'], ['paint', {finish: {material: 'roof-tiles'}}, 'all'], ['select', undefined, 'all'],
        ] as const) {
            e.setTool(tool, options);
            expect([tool, e.settings.levels]).toEqual([tool, levels]);
        }
    });
    it('opens for something selected in a room', () => {
        const e = start(), room = Object.values(e.store.doc.rooms).find(r => r.levelId === e.store.levelId)!;
        e.setTool('house');
        e.setTool('select');
        e.store.select([{kind: 'room', id: room.id}]);
        expect(e.settings.levels).toBe('current');
        e.store.select([{kind: 'roof', id: Object.keys(e.store.doc.roofs)[0]!}]);
        expect(e.settings.levels).toBe('all');
    });
    it('leaves alone what was chosen by hand, until a storey is picked', () => {
        const e = start();
        e.set({levels: 'all', showRoof: false});
        e.setTool('wall');
        expect(e.settings.levels).toBe('all');
        e.setTool('roof');
        expect(e.settings.showRoof).toBe(false);
        e.store.setLevel(e.store.doc.levels[1]!.id);
        expect(e.settings.levels).toBe('current');
        e.set({levels: 'exploded'});
        e.store.setLevel(e.store.doc.levels[0]!.id);
        expect(e.settings.levels).toBe('exploded');
    });
});

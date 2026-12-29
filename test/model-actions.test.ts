import {expect, test} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {stairLayoutOf, stairPreset} from '../src/geom/stairs.ts';
import {boundsOf} from '../src/geom/vec.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';

const start = () => {
    const e = new Editor();
    registerModelActions(e);
    e.store.update('block', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    return e;
};

test('select all, copy to the storey above, undo', () => {
    const e = start(), n = Object.keys(e.store.doc.walls).length;
    e.run('edit.selectAll');
    expect(e.store.selection).toHaveLength(4);
    e.run('edit.copy');
    e.run('level.up');
    e.run('edit.paste');
    expect(Object.keys(e.store.doc.walls)).toHaveLength(n + 4);
    const ref = e.store.selection[0]!;
    expect(e.store.doc.walls[ref.id]!.levelId).toBe(e.store.doc.levels[1]!.id);
    e.run('edit.undo');
    expect(Object.keys(e.store.doc.walls)).toHaveLength(n);
});

test('locked things stay, hidden ones come back', () => {
    const e = start();
    e.run('edit.selectAll');
    const before = Object.keys(e.store.doc.walls).length;
    e.run('edit.lock');
    e.run('edit.delete');
    expect(Object.keys(e.store.doc.walls)).toHaveLength(before);
    e.run('edit.lock');
    e.run('edit.hide');
    expect(e.store.selection).toHaveLength(0);
    e.run('edit.showAll');
    expect(Object.values(e.store.doc.walls).some(w => w.hidden)).toBe(false);
});

test('storeys are added next to the current one and shown', () => {
    const e = start();
    e.run('level.add.above');
    expect(e.store.doc.levels).toHaveLength(3);
    expect(e.store.levelId).toBe(e.store.doc.levels[1]!.id);
    e.run('level.delete');
    expect(e.store.doc.levels.map(l => l.elevation)).toEqual([0, 2.75]);
});

test('every action has its words', async () => {
    const e = start();
    const {t} = await import('../src/i18n/index.ts');
    for (const a of e.actions.values()) expect(t(a.label), a.id).not.toBe(a.label);
});

test('going to another storey lets go of what is on the old one, but not of a roof', () => {
    const e = start(), {store} = e;
    store.select([{kind: 'wall', id: Object.values(store.doc.walls).find(w => w.levelId === store.levelId)!.id}]);
    e.run('level.up');
    expect(store.selection).toHaveLength(0);
    const roof = Object.keys(store.doc.roofs)[0];
    if (roof) {
        store.select([{kind: 'roof', id: roof}]);
        e.run('level.down');
        expect(store.selection).toHaveLength(1);
    }
});

test('R turns a stair about its middle; at a wall and in a corner it stays there', () => {
    for (const [x, y, sides] of [[3, 3, []], [0, 3, ['minX']], [0, 0, ['minX', 'minY']]] as const) {
        const e = start(), {store} = e, t = Object.values(store.doc.walls)[0]!.thickness / 2, inner = {minX: Math.min(...Object.values(store.doc.walls).map(w => w.a.x)) + t, minY: Math.min(...Object.values(store.doc.walls).map(w => w.a.y)) + t};
        const box = () => boundsOf(stairLayoutOf(store.doc, store.doc.stairs.s!).outline)!, preset = stairPreset('quarter-winder')!;
        store.update('stair', d => void (d.stairs.s = {id: 's', levelId: store.levelId, x: 4, y: 4, rotation: 0, preset: preset.id, width: 0.9, style: 'closed', segments: preset.segments(2.75, 0.9), railing: 'both', treads: {material: 'parquet'}}));
        const b = box();
        store.update('there', d => { d.stairs.s!.x += inner.minX + x - b.minX; d.stairs.s!.y += inner.minY + y - b.minY; });
        store.select([{kind: 'stair', id: 's'}]);
        const first = box(), middle = [(first.minX + first.maxX) / 2, (first.minY + first.maxY) / 2];
        for (let i = 0; i < 4; i++) {
            e.run('edit.rotate');
            const now = box();
            expect(store.doc.stairs.s!.rotation).toBe((i + 1) * 90 % 360);
            for (const k of sides) expect(now[k]).toBeCloseTo(inner[k], 3);
            if (!sides.length) expect([(now.minX + now.maxX) / 2, (now.minY + now.maxY) / 2]).toEqual(middle.map(v => expect.closeTo(v, 3)));
        }
        expect(box()).toEqual({minX: expect.closeTo(first.minX, 3), minY: expect.closeTo(first.minY, 3), maxX: expect.closeTo(first.maxX, 3), maxY: expect.closeTo(first.maxY, 3)});
    }
});

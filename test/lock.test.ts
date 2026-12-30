// The locked building: what pointer and keys may take, and that nothing else is touched by it.
import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {holdKnees, remove} from '../src/model/commands/index.ts';
import {isBuilt} from '../src/model/lock.ts';
import type {EntityKind, EntityRef, HomeDoc} from '../src/model/types.ts';
import {registerTools} from '../src/tools/index.ts';
import {SelectTool} from '../src/tools/select.ts';
import type {PlanPointer} from '../src/tools/types.ts';
import {menuOf} from '../src/ui/menus.ts';
import {registerObjectActions} from '../src/ui/object-actions.ts';
import {exportHouse} from './io-house.ts';

setLanguage('de');
const start = (locked = true): Editor => {
    const e = new Editor();
    for (const r of [reconcileRooms, holdKnees]) e.store.addReconciler(r);
    registerModelActions(e);
    registerObjectActions(e);
    registerTools(e);
    e.store.load(structuredClone(exportHouse()));
    e.setTool('select');
    if (locked) e.setLocked(true);
    return e;
};
const KINDS = {wall: 'walls', opening: 'openings', room: 'rooms', roof: 'roofs', dormer: 'dormers', roofWindow: 'roofWindows', stair: 'stairs', zone: 'zones', barrier: 'barriers', item: 'items'} as const;
const one = (d: HomeDoc, kind: keyof typeof KINDS): EntityRef => ({kind, id: Object.keys(d[KINDS[kind]])[0]!});
const point = (o: Partial<PlanPointer>): PlanPointer => ({p: {x: 0, y: 0}, hit: null, handle: null, view: '2d', pxPerM: 60, clientX: 100, clientY: 100, shift: false, alt: false, ctrl: false, button: 0, ...o});
const click = (e: Editor, o: Partial<PlanPointer>): void => { e.pointer('down', point(o)); e.pointer('up', point(o)); };


describe('what is held', () => {
    it('everything that is built, for the select tool only', () => {
        const e = start(), {doc} = e.store;
        for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
            const r = one(doc, kind);
            if (r.id) expect(e.held(r), kind).toBe(kind !== 'item');
        }
        expect(e.held({kind: 'dimension', id: 'x'})).toBe(false);
        expect(e.held(null)).toBe(false);
        e.setTool('paint');
        expect(e.held(one(doc, 'wall'))).toBe(false);
        expect(e.locked).toBe(true);
        e.setTool('select');
        e.setLocked(false);
        expect(e.held(one(doc, 'wall'))).toBe(false);
    });
    it('is a setting of the device, kept for the next start, and not in the house', () => {
        const e = start(false), was = e.store.doc;
        e.run('building.lock');
        expect(e.store.doc).toBe(was);
        expect(e.store.canUndo).toBe(false);
        const next = new Editor();
        expect(next.locked).toBe(false);
        next.restore(JSON.parse(JSON.stringify(e.keep)));
        expect(next.locked).toBe(true);
    });
    it('undo, panels and the assistant change the building as ever', () => {
        const e = start(false), {store} = e, wall = one(store.doc, 'wall');
        store.update('x', d => void remove(d, [wall]));
        e.setLocked(true);
        store.undo();
        expect(store.doc.walls[wall.id]).toBeDefined();
        store.redo();
        expect(store.doc.walls[wall.id]).toBeUndefined();
        const b = new Bench(store.doc, store.levelId, new Refs(), (d, r) => store.derive(d, r)), id = Object.values(store.doc.walls).find(w => w.levelId === store.levelId)!.id;
        const r = carryOut(b, [{op: 'set_wall', wall: b.refs.name('wall', id), thickness: 0.3}]);
        expect(r.lines[0]).not.toContain('NOT DONE');
        expect(b.doc.walls[id]!.thickness).toBeCloseTo(0.3);
    });
});

describe('locking and unlocking', () => {
    it('lets go of what is built, and of the tool that builds', () => {
        const e = start(false);
        e.setTool('wall');
        e.setLocked(true);
        expect(e.tool?.id).toBe('select');
        e.setLocked(false);
        e.store.select([one(e.store.doc, 'wall'), one(e.store.doc, 'item')]);
        e.setLocked(true);
        expect(e.store.selection.map(r => r.kind)).toEqual(['item']);
    });
    it('a tool that builds unlocks and says so; the others leave the lock alone', () => {
        const e = start();
        for (const id of ['item', 'measure', 'paint', 'select']) {
            e.setTool(id);
            expect(e.tool?.id, id).toBe(id);
            expect(e.locked, id).toBe(true);
        }
        for (const id of ['house', 'wall', 'room', 'opening', 'stair', 'roof', 'dormer', 'roofwindow', 'zone', 'ramp', 'barrier', 'split']) {
            e.setLocked(true);
            e.setTool(id);
            expect(e.tool?.id, id).toBe(id);
            expect(e.locked, id).toBe(false);
            expect(e.toast?.text, id).toBe('Gebäude entsperrt');
        }
    });
    it('the letter R is pressed for a piece of furniture, not to begin a room', () => {
        const e = start();
        expect(e.tool!.key!({key: 'r'} as KeyboardEvent)).toBe(false);
        expect(e.tool?.id).toBe('select');
        expect(e.locked).toBe(true);
    });
});

describe('the select tool', () => {
    it('takes nothing where only the building is, and says where the lock is', () => {
        const e = start(), item = one(e.store.doc, 'item'), held = one(e.store.doc, 'wall');
        let told = 0;
        e.subscribe(x => { if (x === 'held') told++; });
        click(e, {held});
        expect(e.store.selection).toEqual([]);
        expect(told).toBe(1);
        click(e, {hit: item, held});
        expect(e.store.selection.map(r => r.id)).toEqual([item.id]);
        expect(told).toBe(1);
        expect(e.tool!.overlay!().some(s => s.type === 'handle')).toBe(true);
    });
    it('a wall that was selected elsewhere shows its measures, without handles, and is not dragged, nudged or deleted', () => {
        const e = start(), wall = one(e.store.doc, 'wall'), was = e.store.doc;
        e.store.select([wall]);
        const shapes = e.tool!.overlay!();
        expect(shapes.some(s => s.type === 'handle')).toBe(false);
        expect(shapes.some(s => s.type === 'dimension')).toBe(true);
        e.pointer('down', point({hit: wall}));
        e.pointer('move', point({hit: wall, p: {x: 1, y: 1}, clientX: 200, clientY: 200}));
        e.pointer('up', point({hit: wall, p: {x: 1, y: 1}, clientX: 200, clientY: 200}));
        e.store.select([wall]);
        e.tool!.key!({key: 'ArrowLeft'} as KeyboardEvent);
        for (const id of ['edit.delete', 'edit.cut', 'edit.rotate', 'edit.mirror']) e.run(id);
        expect(e.store.doc).toBe(was);
        expect(e.toast?.text).toBe('Das Gebäude ist gesperrt.');
        e.toast!.action!.run();
        e.run('edit.delete');
        expect(e.store.doc.walls[wall.id]).toBeUndefined();
    });
    it('a frame and "select all" take furniture only', () => {
        const e = start(), tool = e.tool as SelectTool;
        tool.down(point({p: {x: -50, y: -50}, clientX: 0, clientY: 0}));
        tool.move(point({p: {x: 50, y: 50}, clientX: 900, clientY: 900}));
        tool.up(point({p: {x: 50, y: 50}, clientX: 900, clientY: 900}));
        const kinds = (): EntityKind[] => [...new Set(e.store.selection.map(r => r.kind))].filter(k => k !== 'dimension');
        expect(kinds()).toEqual(['item']);
        e.run('edit.selectAll');
        expect(kinds()).toEqual(['item']);
        expect(e.store.selection.some(r => isBuilt(e.store.doc, r))).toBe(false);
    });
    it('the menu of the empty ground has the way out', () => {
        expect(menuOf(start()).groups.flatMap(g => g.entries.map(x => x.id))).toContain('building.lock');
    });
});

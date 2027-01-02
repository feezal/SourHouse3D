// The locked building: what pointer and keys may take, and that nothing else is touched by it.
import {describe, expect, it} from 'vitest';
import {Editor} from '../src/app/editor.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {setLanguage, t} from '../src/i18n/index.ts';
import {registerModelActions} from '../src/model/actions.ts';
import {holdKnees, remove} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {isBuilt} from '../src/model/lock.ts';
import type {EntityRef, HomeDoc, RefKind} from '../src/model/types.ts';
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
    if (locked) e.setLock('building');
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
        e.setLock('off');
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
        // on an empty lawn there is nothing to lock
        expect(next.locked).toBe(false);
        next.store.load(structuredClone(exportHouse()));
        expect(next.locked).toBe(true);
    });
    it('undo, panels and the assistant change the building as ever', () => {
        const e = start(false), {store} = e, wall = one(store.doc, 'wall');
        store.update('x', d => void remove(d, [wall]));
        e.setLock('building');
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
        e.setLock('building');
        expect(e.tool?.id).toBe('select');
        e.setLock('off');
        e.store.select([one(e.store.doc, 'wall'), one(e.store.doc, 'item')]);
        e.setLock('building');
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
            e.setLock('building');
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
        const kinds = (): RefKind[] => [...new Set(e.store.selection.map(r => r.kind))].filter(k => k !== 'dimension');
        expect(kinds()).toEqual(['item']);
        e.run('edit.selectAll');
        expect(kinds()).toEqual(['item']);
        expect(e.store.selection.some(r => isBuilt(e.store.doc, r))).toBe(false);
    });
    it('the menu of the empty ground has the way out', () => {
        expect(menuOf(start()).groups.flatMap(g => g.entries.map(x => x.id))).toContain('building.lock');
    });
});

/** The same on another day: only what is kept comes along. */
const nextStart = (e: Editor, phone: boolean, kept: object = JSON.parse(JSON.stringify(e.keep)) as object): Editor => {
    const n = start(false);
    n.restore(kept);
    n.followDevice(phone);
    return n;
};

describe('the three steps', () => {
    it('go round with the switch and its key, and each has a command of its own', () => {
        const e = start(false), steps: string[] = [], names: string[] = [];
        for (let i = 0; i < 3; i++) {
            names.push(t(e.actions.get('building.lock')!.label));
            e.run('building.lock');
            steps.push(e.lock);
        }
        expect(steps).toEqual(['building', 'all', 'off']);
        expect(names).toEqual(['Gebäude sperren', 'Alles sperren', 'Alles entsperren']);
        for (const x of ['all', 'building', 'off']) {
            e.run(`building.lock.${x}`);
            expect(e.lock).toBe(x);
            expect(e.actions.get(`building.lock.${x}`)!.checked!()).toBe(true);
        }
    });
    it('are taken over from the two there were: on becomes the building, off was no choice', () => {
        expect(nextStart(start(false), false, {locked: true, showGrid: false}).lock).toBe('building');
        expect(nextStart(start(false), true, {locked: true}).lock).toBe('building');
        expect(nextStart(start(false), false, {locked: false}).lock).toBe('off');
        expect(nextStart(start(false), true, {locked: false}).lock).toBe('all');
        expect(nextStart(start(false), false, {lock: 'nonsense'}).lock).toBe('off');
    });
});

describe('on a phone', () => {
    it('everything is locked until somebody chooses, and that stays', () => {
        const e = nextStart(start(false), true);
        expect(e.lock).toBe('all');
        expect(e.toast).toBeNull();
        expect('lock' in e.keep).toBe(false);
        e.setLock('off');
        expect(nextStart(e, true).lock).toBe('off');
        e.setLock('all');
        expect(nextStart(e, false).lock).toBe('all');
    });
    it('a window that becomes one in the middle of work is left alone, one nobody works in follows', () => {
        const idle = nextStart(start(false), false);
        idle.followDevice(true);
        expect(idle.lock).toBe('all');
        idle.followDevice(false);
        expect(idle.lock).toBe('off');
        const busy = nextStart(start(false), false), item = one(busy.store.doc, 'item');
        busy.store.select([item]);
        busy.followDevice(true);
        expect([busy.lock, busy.store.selection.length]).toEqual(['off', 1]);
        busy.store.select([]);
        busy.store.update('x', d => void (d.items[item.id]!.x += 1));
        busy.followDevice(true);
        expect(busy.lock).toBe('off');
    });
    it('a house that is begun by hand can be finished; the next one that is opened is locked', () => {
        const e = nextStart(start(false), true), house = structuredClone(exportHouse());
        e.store.load(emptyHome());
        expect(e.lock).toBe('off');
        e.setTool('house');
        expect(e.tool?.id).toBe('house');
        e.store.update('draw', d => void Object.assign(d, {walls: structuredClone(house.walls), levels: structuredClone(house.levels)}));
        e.setTool('select');
        expect(e.lock).toBe('off');
        e.store.load(house);
        e.arrive();
        expect(e.lock).toBe('all');
        // what the assistant builds on the lawn is locked like any other house
        e.store.load(emptyHome());
        e.setTool('select');
        e.store.update('build', d => void Object.assign(d, {walls: structuredClone(house.walls), levels: structuredClone(house.levels)}));
        expect(e.lock).toBe('all');
    });
});

describe('everything locked', () => {
    const shut = (): Editor => { const e = start(false); e.store.select([one(e.store.doc, 'item')]); e.setLock('all'); return e; };
    it('nothing is or comes in hand, whoever selects it', () => {
        const e = shut(), {store} = e;
        expect(store.selection).toEqual([]);
        for (const kind of Object.keys(KINDS) as (keyof typeof KINDS)[]) {
            const r = one(store.doc, kind);
            if (!r.id) continue;
            expect(e.held(r), kind).toBe(true);
            store.select([r]);
            expect(store.selection, kind).toEqual([]);
        }
        expect(e.held({kind: 'dimension', id: 'x'})).toBe(true);
        expect(e.tool!.overlay!()).toEqual([]);
    });
    it('no key, no command and no frame changes the house', () => {
        const e = shut(), {store} = e, was = store.doc, tool = e.tool as SelectTool;
        for (const key of ['ArrowLeft', 'r', 'f']) expect(tool.key!({key} as KeyboardEvent), key).toBe(false);
        for (const a of e.actions.values()) if (a.id.startsWith('edit.') || a.id.startsWith('level.')) e.run(a.id);
        tool.down(point({p: {x: -50, y: -50}, clientX: 0, clientY: 0}));
        tool.move(point({p: {x: 50, y: 50}, clientX: 900, clientY: 900}));
        tool.up(point({p: {x: 50, y: 50}, clientX: 900, clientY: 900}));
        expect(store.doc).toBe(was);
        expect(store.selection).toEqual([]);
        expect(e.lock).toBe('all');
    });
    it('a tool is not taken, but offered with the way to unlock', () => {
        const e = shut();
        for (const id of ['item', 'wall', 'paint', 'measure', 'house']) {
            e.setTool(id);
            expect(e.tool?.id, id).toBe('select');
            expect(e.toast?.text, id).toBe('Alles ist gesperrt.');
        }
        e.setTool('wall');
        e.toast!.action!.run();
        expect([e.lock, e.tool?.id]).toEqual(['off', 'wall']);
        e.setLock('all');
        expect(e.tool?.id).toBe('select');
    });
    it('a tap is explained once, not each time', () => {
        const e = shut(), held = one(e.store.doc, 'item');
        let nudged = 0, said = 0;
        e.subscribe(x => { if (x === 'held') nudged++; if (x === 'toast') said++; });
        for (let i = 0; i < 4; i++) click(e, {held});
        expect([nudged, said]).toEqual([4, 1]);
        click(e, {});
        expect(nudged).toBe(4);
    });
    it('undo takes back, also what the assistant did, and leaves it locked', () => {
        const e = shut(), {store} = e, id = one(store.doc, 'item').id;
        store.update('x', d => void delete d.items[id]);
        e.run('edit.undo');
        expect(store.doc.items[id]).toBeDefined();
        e.run('edit.redo');
        expect(store.doc.items[id]).toBeUndefined();
        expect(e.lock).toBe('all');
    });
    it('the menu has only what looks, and the way out', () => {
        const ids = menuOf(shut()).groups.flatMap(g => g.entries.map(x => x.id));
        expect(ids).toContain('building.lock');
        expect(ids.filter(id => /^(edit|tool|kind)\.|catalog|materials/.test(id))).toEqual([]);
        expect(menuOf(shut(), undefined, 'storey').groups.flatMap(g => g.entries.map(x => x.id)).filter(id => id.startsWith('level.'))).toEqual([]);
    });
});

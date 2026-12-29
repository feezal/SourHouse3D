import {beforeEach, describe, expect, it} from 'vitest';
import {addHouseBlock, facesOfRooms, finishAt, outsideOf, paintAll, plainWalls, sharedFinish, surfacesOf, type Surface} from '../src/model/commands/index.ts';
import {DEFAULTS, emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {Editor} from '../src/app/editor.ts';
import {Painting, chooseFinish, putOn, surfaceFor} from '../src/ui/painting.ts';
import {registerTools} from '../src/tools/index.ts';
import type {EntityRef, Finish, HomeDoc} from '../src/model/types.ts';

const RED: Finish = {material: 'paint', color: '#aa2222'}, BLUE: Finish = {material: 'paint', color: '#2222aa'}, TILES: Finish = {material: 'tiles-ceramic'};

/** 10 × 8 m; a partition right in the middle of the long walls (p1), another from it to the east (p2): three rooms */
let store: Store, L: string;
beforeEach(() => {
    store = new Store(emptyHome());
    store.addReconciler(reconcileRooms);
    store.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}));
    L = store.levelId;
    store.update('partitions', d => {
        d.walls.p1 = {id: 'p1', levelId: L, a: {x: 5, y: 0.1825}, b: {x: 5, y: 7.8175}, thickness: 0.115};
        d.walls.p2 = {id: 'p2', levelId: L, a: {x: 5, y: 4}, b: {x: 9.8175, y: 4}, thickness: 0.115};
        d.items.i = {id: 'i', levelId: L, type: 'bookcase-modular', x: 1, y: 2, elevation: 0, rotation: 0, w: 0.8, d: 0.28, h: 2};
    });
});
const walls = (doc = store.doc) => plainWalls(doc, L), ref = (id: string, from?: 'left' | 'right'): EntityRef => ({kind: 'wall', id, ...(from ? {part: from, from} : {})});
const rooms = () => Object.values(store.doc.rooms).filter(r => r.levelId === L);
const row = (sel: readonly EntityRef[], id: Surface['id']) => surfacesOf(store.doc, sel).find(s => s.id === id);
const names = (sel: readonly EntityRef[]) => surfacesOf(store.doc, sel).map(s => s.id);
const outer = () => walls().filter(w => outsideOf(store.doc, w)).map(w => ref(w.id)), all = () => walls().map(w => ref(w.id));

describe('which surfaces are meant', () => {
    it('walls: both sides of every one come first, outer walls and partitions alike', () => {
        expect(rooms()).toHaveLength(3);
        expect(names(all())).toEqual(['both', 'inside', 'outside']);
        const both = row(all(), 'both')!;
        expect(both.refs).toHaveLength(12);
        expect([both.count, both.total]).toEqual([6, 6]);
        const outside = row(all(), 'outside')!;
        expect([outside.count, outside.total, outside.refs.length]).toEqual([4, 6, 4]);
        expect(outside.refs.every(r => outsideOf(store.doc, store.doc.walls[r.id]!) === r.part)).toBe(true);
        // each face is in one of the two
        expect(row(all(), 'inside')!.refs.length + outside.refs.length).toBe(12);
        expect(names([ref('p1'), ref('p2')])).toEqual(['both']);
    });
    it('faces that were clicked in 3D come first, the half of a wall that was clicked on the plan says nothing', () => {
        const seen = [ref('p1', 'left'), ref('p2', 'right')];
        expect(names(seen)).toEqual(['chosen', 'both']);
        expect(row(seen, 'chosen')!.refs).toEqual([{kind: 'wall', id: 'p1', part: 'left'}, {kind: 'wall', id: 'p2', part: 'right'}]);
        expect(names([{...ref('p1'), part: 'left'}, {...ref('p2'), part: 'right'}])).toEqual(['both']);
        // one of them taken on the plan: that one with both sides
        expect(row([seen[0]!, ref('p2')], 'chosen')!.refs).toHaveLength(3);
    });
    it('one wall among other things can be painted too', () => {
        expect(names([ref('p1'), {kind: 'item', id: 'i'}])).toEqual(['both']);
        expect(names([{kind: 'item', id: 'i'}, {kind: 'item', id: 'i'}])).toEqual([]);
    });
    it('rooms: all walls around them, also the ones a partition meets in their middle', () => {
        const every = facesOfRooms(store.doc, rooms());
        // four outer walls from inside, both partitions from both sides
        expect(every).toHaveLength(8);
        for (const w of outer()) expect(every.some(r => r.id === w.id && r.part !== outsideOf(store.doc, store.doc.walls[w.id]!))).toBe(true);
    });
    it('rooms and walls: no face twice, and the far side of their walls stays as it is', () => {
        const west = rooms().find(r => Math.max(...r.polygon.map(p => p.x)) < 5.1)!, sel: EntityRef[] = [{kind: 'room', id: west.id}, ref('p1'), ref('p2')];
        expect(names(sel)).toEqual(['walls', 'floor', 'ceiling', 'both']);
        const faces = row(sel, 'walls')!.refs, key = (r: EntityRef) => `${r.id} ${r.part}`;
        expect(new Set(faces.map(key)).size).toBe(faces.length);
        // p1 bounds the room: only the side that looks into it; p2 stands elsewhere: both
        expect(faces.filter(r => r.id === 'p1')).toHaveLength(1);
        expect(faces.filter(r => r.id === 'p2')).toHaveLength(2);
    });
    it('a material goes to what it is made for', () => {
        const list = surfacesOf(store.doc, [...rooms().map((r): EntityRef => ({kind: 'room', id: r.id}))]);
        expect(surfaceFor(list, RED)!.id).toBe('walls');
        expect(surfaceFor(list, {material: 'parquet'})!.id).toBe('floor');
        expect(surfaceFor(surfacesOf(store.doc, all()), {material: 'facade-panels'})!.id).toBe('outside');
    });
});

describe('what they wear', () => {
    it('the same, partly the same, nothing in common', () => {
        expect(sharedFinish([RED, {...RED, color: '#AA2222'}]).differs.size).toBe(0);
        const colours = sharedFinish([RED, BLUE]);
        expect(colours.finish).toEqual({material: 'paint'});
        expect([...colours.differs]).toEqual(['color']);
        expect(sharedFinish([RED, TILES])).toEqual({finish: undefined, differs: new Set(['material'])});
        expect(sharedFinish([]).finish).toBeUndefined();
    });
    it('a wall nobody has painted looks as it is built', () => {
        const id = outer()[0]!.id;
        store.update('bare', d => { delete d.walls[id]!.finishLeft; delete d.walls[id]!.finishRight; });
        const side = outsideOf(store.doc, store.doc.walls[id]!)!;
        expect(finishAt(store.doc, {kind: 'wall', id, part: side})).toEqual(DEFAULTS.wallOutside);
        expect(finishAt(store.doc, {kind: 'wall', id, part: side === 'left' ? 'right' : 'left'})).toEqual(DEFAULTS.wallInside);
    });
    it('changing one thing about them leaves the rest different', () => {
        const refs: EntityRef[] = [{kind: 'wall', id: 'p1', part: 'left'}, {kind: 'wall', id: 'p2', part: 'left'}];
        const put = (f: Finish, patch?: object) => store.update('paint', d => paintAll(d, store.doc, refs, f, patch));
        store.update('start', d => { d.walls.p1!.finishLeft = {...RED, rotation: 90}; d.walls.p2!.finishLeft = {...BLUE}; });
        put({material: 'paint', color: '#ffffff'}, {color: '#ffffff'});
        expect(refs.map(r => finishAt(store.doc, r))).toEqual([{material: 'paint', color: '#ffffff', rotation: 90}, {material: 'paint', color: '#ffffff'}]);
        put(TILES);
        expect(refs.map(r => finishAt(store.doc, r))).toEqual([TILES, TILES]);
    });
});

describe('choosing for several things', () => {
    const colours = (doc: HomeDoc, refs: readonly EntityRef[]) => new Set(refs.map(r => finishAt(doc, r)?.color));
    function open(): Editor {
        const editor = new Editor(store);
        registerTools(editor);
        editor.setTool('select');
        return editor;
    }
    it('all while it is tried, one step in the end, and nothing at all when nothing was chosen', () => {
        const editor = open(), refs = row(all(), 'both')!.refs, before = store.doc;
        const idle = new Painting(editor, putOn(refs));
        idle.end();
        expect(store.doc).toBe(before);
        expect(store.undoLabel).not.toMatch(/Oberfl|Finish/);
        const p = new Painting(editor, putOn(refs));
        for (const color of ['#111111', '#222222', '#aa2222']) {
            p.choose({material: 'paint', color});
            expect(colours(store.doc, refs)).toEqual(new Set([color]));
        }
        p.end();
        store.undo();
        expect(store.doc).toEqual(before);
    });
    it('two changes in one step both stay', () => {
        const refs: EntityRef[] = [{kind: 'wall', id: 'p1', part: 'left'}, {kind: 'wall', id: 'p2', part: 'left'}];
        store.update('start', d => { d.walls.p1!.finishLeft = {...TILES, color: '#111111'}; d.walls.p2!.finishLeft = {...TILES, color: '#222222', rotation: 90}; });
        const p = new Painting(open(), putOn(refs));
        p.choose({material: TILES.material, color: '#333333'}, {color: '#333333'});
        p.choose({material: TILES.material, color: '#333333', rotation: 45}, {rotation: 45});
        p.end();
        expect(refs.map(r => finishAt(store.doc, r))).toEqual([0, 1].map(() => ({...TILES, color: '#333333', rotation: 45})));
    });
    it('undone in between, the next choice is a new step', () => {
        const refs = row(all(), 'both')!.refs, before = store.doc, p = new Painting(open(), putOn(refs));
        p.choose(RED);
        store.undo();
        expect(store.doc).toEqual(before);
        p.choose(BLUE);
        p.end();
        expect(colours(store.doc, refs)).toEqual(new Set([BLUE.color]));
        store.undo();
        expect(store.doc).toEqual(before);
    });
    it('a finish named while several things are selected goes onto them; with one or none it is only in the hand', () => {
        const editor = open(), sel = all();
        store.select(sel);
        chooseFinish(editor, RED);
        expect(store.selection).toHaveLength(6);
        expect(colours(store.doc, row(sel, 'both')!.refs)).toEqual(new Set([RED.color]));
        expect(editor.tool?.id).toBe('paint');
        const painted = store.doc;
        store.select([sel[0]!]);
        chooseFinish(editor, BLUE);
        expect(store.doc).toBe(painted);
        expect(store.selection).toHaveLength(0);
    });
});

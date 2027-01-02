import {describe, expect, it} from 'vitest';
import type {HomeDoc, Room, Wall} from '../src/model/types.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {countsAsLiving, reconcileRooms, roomFacts, storeyArea} from '../src/geom/rooms.ts';
import {area} from '../src/geom/vec.ts';
import {loop, wall} from './walls-kit.ts';
import {setLanguage} from '../src/i18n/index.ts';

setLanguage('de');

function house(walls: Wall[]): Store {
    const doc = emptyHome();
    const level = doc.levels[0]!.id;
    for (const w of walls) doc.walls[w.id] = {...w, levelId: level};
    const store = new Store(doc);
    store.addReconciler(reconcileRooms);
    store.load(doc);
    return store;
}
const rooms = (d: HomeDoc) => Object.values(d.rooms).toSorted((p, q) => area(q.polygon) - area(p.polygon));

describe('reconcileRooms', () => {
    it('finds the rooms of a loaded house and names them', () => {
        const s = house(loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4));
        const r = rooms(s.doc);
        expect(r.length).toBe(1);
        expect(r[0]!.name).toBe('Raum 1');
        expect(r[0]!.auto).toBe(true);
        expect(area(r[0]!.polygon)).toBeCloseTo(5.6 * 3.6, 6);
    });

    it('keeps id, name and finishes while a wall is dragged', () => {
        const ws = loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4);
        const s = house(ws);
        const id = rooms(s.doc)[0]!.id;
        s.update('name', d => {
            d.rooms[id]!.name = 'Wohnen';
            d.rooms[id]!.floor = {material: 'tiles-porcelain'};
        });
        s.update('pull', d => {
            d.walls[ws[0]!.id]!.b.x = 8;
            d.walls[ws[1]!.id]!.a.x = 8;
            d.walls[ws[1]!.id]!.b.x = 8;
            d.walls[ws[2]!.id]!.a.x = 8;
        });
        const r = rooms(s.doc);
        expect(r.length).toBe(1);
        expect(r[0]!.id).toBe(id);
        expect(r[0]!.name).toBe('Wohnen');
        expect(r[0]!.floor.material).toBe('tiles-porcelain');
        expect(area(r[0]!.polygon)).toBeCloseTo(7.6 * 3.6, 6);
    });

    it('keeps all four corners where a thin wall ends on the joint of two pieces of an outer wall', () => {
        // the outer wall above is divided at x = 4.0375, and the face of the partition at x = 4 lies exactly there, or a hair beside it
        for (const at of [4.0374, 4.0375, 4.0376, 3.9625, 3.9624, 3.9626]) for (const turned of [false, true]) {
            const outer = [wall(0.15, 0.15, at, 0.15, 0.3), wall(at, 0.15, 8, 0.15, 0.3), wall(8, 0.15, 8, 5, 0.3), wall(8, 5, 0.15, 5, 0.3), wall(0.15, 5, 0.15, 0.15, 0.3)];
            const thin = turned ? wall(4, 5, 4, 0.15, 0.075) : wall(4, 0.15, 4, 5, 0.075), found = rooms(house([...outer, thin]).doc);
            expect(found.map(r => r.polygon.length), `joint at ${at}`).toEqual([4, 4]);
            expect(area(found[0]!.polygon) + area(found[1]!.polygon)).toBeCloseTo((7.85 - 0.3 - 0.075) * (4.85 - 0.3), 3);
        }
    });

    it('gives a split room\'s name to the larger part and its floor to both', () => {
        const s = house(loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4));
        const id = rooms(s.doc)[0]!.id, level = s.doc.levels[0]!.id;
        s.update('name', d => {
            d.rooms[id]!.name = 'Wohnen';
            d.rooms[id]!.floor = {material: 'tiles-porcelain'};
            d.rooms[id]!.openCeiling = true;
        });
        const part = {...wall(2, 0, 2, 4, 0.1), levelId: level};
        s.update('cut', d => void (d.walls[part.id] = part));
        const r = rooms(s.doc);
        expect(r.map(x => x.name)).toEqual(['Wohnen', 'Raum 1']);
        expect(r[0]!.id).toBe(id);
        expect(r[1]!.floor.material).toBe('tiles-porcelain');
        expect(r[1]!.openCeiling).toBe(true);
        // and back: the larger room stays
        s.update('join', d => void delete d.walls[part.id]);
        expect(rooms(s.doc).map(x => x.name)).toEqual(['Wohnen']);
        expect(rooms(s.doc)[0]!.id).toBe(id);
    });

    it('leaves the rooms alone when something else changes, and hand-drawn rooms always', () => {
        const s = house(loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4));
        const level = s.doc.levels[0]!.id;
        s.update('terrace', d => void (d.rooms['terrace'] = {
            id: 'terrace', levelId: level, name: 'Terrasse', auto: false, floor: {material: 'decking'}, ceiling: {material: 'paint'},
            polygon: [{x: 6.2, y: 0}, {x: 9, y: 0}, {x: 9, y: 4}, {x: 6.2, y: 4}],
        }));
        const before = s.doc.rooms;
        s.update('rename', d => void (d.name = 'Haus'));
        expect(s.doc.rooms).toBe(before);
        s.update('open', d => void delete d.walls[Object.keys(d.walls)[0]!]);
        expect(Object.values(s.doc.rooms).map(r => r.name)).toEqual(['Terrasse']);
    });

    it('removes the openings of a wall that is deleted', () => {
        const ws = loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4);
        const s = house(ws);
        s.update('window', d => {
            d.openings['o1'] = {id: 'o1', wallId: ws[0]!.id, kind: 'window', type: 'window', pos: 2, width: 1, height: 1.2, sill: 0.9};
            d.openings['o2'] = {id: 'o2', wallId: ws[1]!.id, kind: 'door', type: 'door', pos: 2, width: 0.9, height: 2, sill: 0};
        });
        s.update('delete', d => void delete d.walls[ws[0]!.id]);
        expect(Object.keys(s.doc.openings)).toEqual(['o2']);
    });

    it('keeps each level\'s rooms apart', () => {
        const doc = emptyHome();
        doc.levels.push({id: 'up', name: 'OG', elevation: 2.75, height: 2.5, slab: 0.25});
        for (const w of loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4)) doc.walls[w.id] = {...w, levelId: doc.levels[0]!.id};
        for (const w of loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4)) doc.walls[w.id] = {...w, levelId: 'up'};
        const s = new Store(doc);
        s.addReconciler(reconcileRooms);
        s.load(doc);
        expect(rooms(s.doc).map(r => r.name).sort()).toEqual(['Raum 1', 'Raum 1']);
        expect(new Set(rooms(s.doc).map(r => r.levelId)).size).toBe(2);
    });

    it('is quick enough for every pointer move: 150 walls', () => {
        // a strip of 37 rooms, 149 walls
        const ws: Wall[] = [wall(0, 0, 0, 4, 0.3)];
        for (let i = 0; i < 37; i++) ws.push(wall(i * 3, 0, i * 3 + 3, 0, 0.3), wall(i * 3 + 3, 0, i * 3 + 3, 4, i === 36 ? 0.3 : 0.1), wall(i * 3 + 3, 4, i * 3, 4, 0.3), wall(i * 3 + 1, 0, i * 3 + 1, 1.5, 0.1));
        const s = house(ws);
        expect(rooms(s.doc).length).toBe(37);
        const id = ws[10]!.id;
        const t0 = performance.now();
        const N = 50;
        for (let i = 0; i < N; i++) s.update('drag', d => void (d.walls[id]!.b.y = 1 + i * 0.01));
        const ms = (performance.now() - t0) / N;
        console.log(`reconcile with 149 walls: ${ms.toFixed(2)} ms per change`);
        // loose, because the machine may be busy; a few milliseconds when it is not
        expect(ms).toBeLessThan(120);
    });
});

describe('the floor area of a storey', () => {
    const drawn = (levelId: string, id: string, x0: number, y0: number, x1: number, y1: number, more: Partial<Room> = {}): Room => ({
        id, levelId, name: id, auto: false, floor: {material: 'parquet'}, ceiling: {material: 'paint'},
        polygon: [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], ...more,
    });
    const WHOLE = 5.6 * 3.6;
    const withRooms = (...list: Parameters<typeof drawn> extends [string, ...infer R] ? R[] : never) => {
        const s = house(loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4)), level = s.doc.levels[0]!.id;
        s.update('draw', d => { for (const r of list) d.rooms[r[0]] = drawn(level, ...r); });
        return {doc: s.doc, area: storeyArea(s.doc, level)};
    };

    it('stays the same when a room is drawn inside another', () => {
        const {doc, area: a} = withRooms(['dining', 1, 1, 3, 3]);
        expect(roomFacts(doc, 'dining')!.area).toBeCloseTo(4, 6);
        expect(a.area).toBeCloseTo(WHOLE, 6);
        expect(a.livingArea).toBeCloseTo(WHOLE, 6);
    });
    it('does not count a terrace, not even one that touches the house', () => {
        const {doc, area: a} = withRooms(['terrace', 5.9, 0, 9, 4]);
        expect(a.area).toBeCloseTo(WHOLE, 6);
        expect(countsAsLiving(doc, doc.rooms['terrace']!)).toBe(false);
    });
    it('counts what lies on each other once', () => {
        expect(withRooms(['a', 1, 1, 3, 3], ['b', 2, 2, 4, 3]).area.area).toBeCloseTo(WHOLE, 6);
    });
    it('does what was said about living area; the floor is there all the same', () => {
        const {area: a} = withRooms(['store', 1, 1, 3, 3, {livingArea: false}]);
        expect(a.area).toBeCloseTo(WHOLE, 6);
        expect(a.livingArea).toBeCloseTo(WHOLE - 4, 6);
        expect(withRooms(['loggia', 7, 0, 9, 2, {livingArea: true}]).area.area).toBeCloseTo(WHOLE + 4, 6);
    });
    it('ignores a hidden one, inside and in the sum', () => {
        expect(withRooms(['x', 1, 1, 3, 3, {hidden: true}]).area.area).toBeCloseTo(WHOLE, 6);
    });
});

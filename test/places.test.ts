// Stepping into the rooms: which ones are offered, where one comes to stand, and that one stands on free floor there.
import {beforeAll, describe, expect, it} from 'vitest';
import {findRooms, reconcileRooms} from '../src/geom/rooms.ts';
import {stairHoleOf, stairLayoutOf} from '../src/geom/stairs.ts';
import {pointInPolygon, rotate, sub} from '../src/geom/vec.ts';
import {setLanguage} from '../src/i18n/index.ts';
import {demoHome} from '../src/model/demo.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item, Pt} from '../src/model/types.ts';
import {placeAt, placesOn} from '../src/ui/places.ts';
import {arrivalIn, arrivalOn, arriveIn} from '../src/view3d/arrive.ts';
import {Stroll} from './walk-kit.ts';

const never = () => false;
const ahead = (a: {p: Pt; yaw: number}, d: number): Pt => ({x: a.p.x + Math.sin(a.yaw) * d, y: a.p.y - Math.cos(a.yaw) * d});
const within = (i: Item, p: Pt): boolean => {
    const q = rotate(sub(p, i), -i.rotation);
    return Math.abs(q.x) < i.w / 2 && Math.abs(q.y) < i.d / 2;
};
let doc: HomeDoc;
beforeAll(() => {
    setLanguage('de');
    doc = demoHome();
});

describe('the spot', () => {
    it('in an L-shaped room one stands in the room and looks along one of its arms', () => {
        const l = [{x: 0, y: 0}, {x: 7, y: 0}, {x: 7, y: 2.5}, {x: 2.5, y: 2.5}, {x: 2.5, y: 7}, {x: 0, y: 7}];
        const a = arriveIn(l, never, never, [])!;
        for (let d = 0; d < 4; d += 0.2) expect(pointInPolygon(ahead(a, d), l), `${d}`).toBe(true);
    });
    it('of two equal views the one with the window is taken', () => {
        const room = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 3}, {x: 0, y: 3}];
        for (const [x, way] of [[6, 1], [0, -1]] as const) {
            const a = arriveIn(room, never, never, [], undefined, [{p: {x, y: 1.5}, width: 1.5}])!;
            expect(Math.sin(a.yaw) * way).toBeGreaterThan(0.7);
        }
        // … not when a cupboard stands before it
        const a = arriveIn(room, p => p.x > 4.5 && p.x < 5, never, [{x: 0, y: 1.5}], undefined, [{p: {x: 6, y: 1.5}, width: 1.5}])!, b = arriveIn(room, p => p.x > 4.5 && p.x < 5, never, [{x: 0, y: 1.5}])!;
        expect(a).toEqual(b);
    });
    it('in a room full of furniture on what is left of the floor', () => {
        const full = structuredClone(doc), room = Object.values(full.rooms).find(r => r.name === 'Arbeiten')!;
        const box = {x0: Math.min(...room.polygon.map(p => p.x)), y0: Math.min(...room.polygon.map(p => p.y)), x1: Math.max(...room.polygon.map(p => p.x)), y1: Math.max(...room.polygon.map(p => p.y))};
        const like = Object.values(full.items).find(i => i.type.startsWith('sofa'))!;
        for (const i of Object.values(full.items)) if (pointInPolygon(i, room.polygon)) delete full.items[i.id];
        // boxes from wall to wall, but for an aisle of 80 cm
        for (let k = 0, x = box.x0 + 0.4; x < box.x1; x += 0.8, k++) for (let y = box.y0 + 0.4; y < box.y1; y += 0.8) {
            if (Math.abs(x - box.x0 - 1.2) < 0.1) continue;
            const id = `box${k}-${y.toFixed(1)}`;
            full.items[id] = {...like, id, levelId: room.levelId, x, y, w: 0.8, d: 0.8, h: 0.9, elevation: 0, rotation: 0};
        }
        const a = arrivalIn(full, room)!;
        expect(a.p.x).toBeGreaterThan(box.x0 + 0.8);
        expect(a.p.x).toBeLessThan(box.x0 + 1.6);
        const s = new Stroll(full, room.levelId).enter({into: room.id});
        expect(Math.hypot(s.at.x - a.p.x, s.at.y - a.p.y)).toBeLessThan(0.3);
    });
});

describe('every place of the example house', () => {
    it('one stands in it on free floor, on its storey, beside furniture and stairs, with a view', () => {
        for (const l of doc.levels) for (const place of placesOn(doc, l.id)) {
            const s = new Stroll(doc, doc.levels[0]!.id).enter({into: place.id}), {levelId} = s.editor.store;
            expect(levelId, place.name).toBe(l.id);
            expect(placeAt(doc, levelId, s.at), place.name).toBe(place.id);
            const things = Object.values(doc.items).filter(i => i.levelId === l.id && !i.hidden && i.elevation < 1.6 && i.elevation + i.h > 0.1);
            expect(things.filter(i => within(i, s.at)).map(i => i.type), place.name).toEqual([]);
            const wells = Object.values(doc.stairs).map(x => (x.levelId === l.id ? stairLayoutOf(doc, x).outline : stairHoleOf(doc, x) ?? []));
            expect(wells.some(w => pointInPolygon(s.at, w)), place.name).toBe(false);
            const before = s.at;
            s.hold(0.5);
            expect(Math.hypot(s.at.x - before.x, s.at.y - before.y), `${place.name}: a step ahead`).toBeGreaterThan(0.3);
        }
    // every place builds the house once
    }, 90_000);
    it('from room to room, over the storeys, and out to the view one came from', () => {
        const first = doc.levels[0]!.id, s = new Stroll(doc, first);
        s.rig.position.set(20, 15, 20);
        s.rig.yaw = -0.8;
        const all = doc.levels.flatMap(l => placesOn(doc, l.id));
        s.enter({into: all[0]!.id});
        for (const x of [...all].reverse()) {
            s.walker.visit(x.id);
            s.go(1);
            expect(placeAt(doc, s.editor.store.levelId, s.at), x.name).toBe(x.id);
        }
        s.walker.leave();
        for (let i = 0; i < 60; i++) s.rig.update(1 / 60);
        expect(s.rig.position.toArray().map(v => Math.round(v))).toEqual([20, 15, 20]);
    });
    it('in the bedrooms the bed is in the picture', () => {
        for (const bed of Object.values(doc.items).filter(i => i.type.startsWith('bed-'))) {
            const room = Object.values(doc.rooms).find(r => r.levelId === bed.levelId && pointInPolygon(bed, r.polygon))!, a = arrivalIn(doc, room)!;
            const off = Math.atan2(bed.x - a.p.x, a.p.y - bed.y) - a.yaw;
            expect(Math.cos(off), room.name).toBeGreaterThan(Math.cos(0.75));
        }
    });
    it('on the terrace one looks at the house', () => {
        const zone = Object.values(doc.zones).find(z => z.name === 'Terrasse')!, a = arrivalOn(doc, zone)!;
        expect(pointInPolygon(a.p, zone.polygon)).toBe(true);
        expect(Math.cos(a.yaw)).toBeGreaterThan(0.5);
    });
});

describe('what is offered', () => {
    it('the rooms by name, then what lies outside; what has a name of its own only', () => {
        const [ground] = doc.levels, all = placesOn(doc, ground!.id);
        expect(all.length).toBeGreaterThan(5);
        const inside = all.filter(x => !x.outside).map(x => x.name);
        expect(inside).toEqual(inside.toSorted((a, b) => a.localeCompare(b, 'de', {numeric: true})));
        expect(all.slice(inside.length).map(x => x.name)).toEqual(['Garten', 'Terrasse']);
    });
    it('no shaft, unless somebody has named it', () => {
        const d = structuredClone(emptyHome()), levelId = d.levels[0]!.id;
        const wall = (id: string, a: Pt, b: Pt) => { d.walls[id] = {id, levelId, a, b, thickness: 0.1} as HomeDoc['walls'][string]; };
        wall('a', {x: 0, y: 0}, {x: 5, y: 0}); wall('b', {x: 5, y: 0}, {x: 5, y: 4}); wall('c', {x: 5, y: 4}, {x: 0, y: 4}); wall('d', {x: 0, y: 4}, {x: 0, y: 0});
        wall('e', {x: 4, y: 0}, {x: 4, y: 1}); wall('f', {x: 4, y: 1}, {x: 5, y: 1});
        expect(findRooms(Object.values(d.walls))).toHaveLength(2);
        reconcileRooms(d, emptyHome());
        expect(placesOn(d, levelId)).toHaveLength(1);
        Object.values(d.rooms).sort((a, b) => Math.abs(a.polygon[0]!.x - 4.5) - Math.abs(b.polygon[0]!.x - 4.5)).find(r => !placesOn(d, levelId).some(x => x.id === r.id))!.name = 'Speisekammer';
        expect(placesOn(d, levelId).map(x => x.name)).toContain('Speisekammer');
    });
});

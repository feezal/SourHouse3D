import {describe, expect, it} from 'vitest';
import {roofCover} from '../src/geom/roof.ts';
import {area} from '../src/geom/vec.ts';
import {demoHome} from '../src/model/demo.ts';
import type {HomeDoc, Pt, Room} from '../src/model/types.ts';
import {EYE, arrivalIn, arriveIn, eyeAt} from '../src/view3d/arrive.ts';

const room = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 3}, {x: 0, y: 3}];
const never = () => false;

describe('stepping into a room', () => {
    it('stands at the door and looks along the room', () => {
        const a = arriveIn(room, never, never, [{x: 0, y: 1.5}])!;
        expect(a.p.x).toBeLessThan(1);
        expect(Math.sin(a.yaw)).toBeGreaterThan(0.9);
    });
    it('not in the furniture, not with the nose at a cupboard', () => {
        // a cupboard across the room at x 3, a bed behind the door
        const tall = (p: {x: number}) => p.x > 3 && p.x < 3.5, low = (p: {x: number; y: number}) => p.x < 1.5 && p.y > 1.5;
        const a = arriveIn(room, tall, low, [{x: 0, y: 1.5}])!;
        expect(low(a.p) || tall(a.p)).toBe(false);
        const ahead = {x: a.p.x + Math.sin(a.yaw), y: a.p.y - Math.cos(a.yaw)};
        expect(tall(ahead)).toBe(false);
        expect(ahead.x > 0 && ahead.x < 6 && ahead.y > 0 && ahead.y < 3).toBe(true);
    });
    it('a room without a free spot has none', () => {
        expect(arriveIn(room, () => true, never, [])).toBeNull();
    });
});

describe('stepping into the rooms of a house', () => {
    const head = (doc: HomeDoc, r: Room, p: Pt) => (roofCover(doc, r.levelId).at(p) ?? Infinity) - doc.levels.find(l => l.id === r.levelId)!.elevation;
    it('upstairs one stands under the slope, not in the tiles', () => {
        const doc = demoHome(), top = doc.levels.at(-1)!, rooms = Object.values(doc.rooms).filter(r => r.levelId === top.id);
        expect(top.elevation).toBeGreaterThan(2);
        expect(rooms.length).toBeGreaterThan(3);
        for (const r of rooms) expect(head(doc, r, arrivalIn(doc, r)!.p), r.name).toBeGreaterThan(EYE + 0.14);
    });
    it('in a low attic one takes the highest place and stoops', () => {
        const doc = structuredClone(demoHome());
        for (const roof of Object.values(doc.roofs)) for (const e of roof.edges) if (e.type === 'slope') e.pitch = Math.min(e.pitch, 12);
        const top = doc.levels.at(-1)!, r = Object.values(doc.rooms).filter(x => x.levelId === top.id).toSorted((a, b) => area(b.polygon) - area(a.polygon))[0]!;
        const {p} = arrivalIn(doc, r)!, eye = eyeAt(doc, top.id, p, top.elevation);
        expect(head(doc, r, p)).toBeLessThan(EYE + 0.15);
        expect(eye).toBeLessThan(EYE);
        expect(eye).toBeLessThan(head(doc, r, p) - 0.15);
    });
    it('put down somewhere, one stands there', () => {
        const near = {x: 4.4, y: 1.3}, a = arriveIn(room, never, never, [{x: 0, y: 1.5}], near)!;
        expect(Math.hypot(a.p.x - near.x, a.p.y - near.y)).toBeLessThan(0.25);
    });
});

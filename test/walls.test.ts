import {describe, expect, it} from 'vitest';
import type {Pt, Wall} from '../src/model/types.ts';
import {wallOutlines} from '../src/geom/walls.ts';
import {findRooms, roomsOfGraph} from '../src/geom/rooms.ts';
import {wallGraph} from '../src/geom/walls.ts';
import {area, signedArea} from '../src/geom/vec.ts';

import {loop, wall} from './walls-kit.ts';

const near = (p: Pt, x: number, y: number) => {
    expect(p.x).toBeCloseTo(x, 6);
    expect(p.y).toBeCloseTo(y, 6);
};
const finite = (pts: Pt[]) => pts.every(p => Number.isFinite(p.x) && Number.isFinite(p.y));

describe('wallOutlines', () => {
    it('gives a free wall a rectangle with two caps', () => {
        const w = wall(0, 0, 4, 0, 0.2);
        const o = wallOutlines([w]).get(w.id)!;
        near(o.left[0]!, 0, -0.1);
        near(o.left[1]!, 4, -0.1);
        near(o.right[0]!, 0, 0.1);
        expect(o.joinedA || o.joinedB).toBe(false);
        expect(o.edges).toEqual(['left', 'end', 'right', 'end']);
        expect(area(o.polygon)).toBeCloseTo(0.8, 9);
    });

    it('mitres a right corner of two thicknesses on the meeting faces', () => {
        const u = wall(0, 0, 4, 0, 0.4), v = wall(4, 0, 4, 3, 0.2);
        const os = wallOutlines([u, v]), a = os.get(u.id)!, b = os.get(v.id)!;
        // u's left face is y = -0.2, v's left face (walking down) is x = 4.1
        near(a.left[1]!, 4.1, -0.2);
        near(a.right[1]!, 3.9, 0.2);
        near(b.left[0]!, 4.1, -0.2);
        near(b.right[0]!, 3.9, 0.2);
        expect(a.joinedB && b.joinedA).toBe(true);
        expect(a.joinedA || b.joinedB).toBe(false);
        // the two outlines tile the corner: together exactly the area of the L
        expect(area(a.polygon) + area(b.polygon)).toBeCloseTo(4.1 * 0.4 + 2.8 * 0.2, 6);
        expect(a.edges.filter(e => e === 'joint').length).toBe(2);
    });

    it('closes a rectangle whatever way the walls were drawn', () => {
        const ws = [wall(0, 0, 5, 0, 0.3), wall(5, 4, 5, 0, 0.3), wall(5, 4, 0, 4, 0.3), wall(0, 0, 0, 4, 0.3)];
        const os = wallOutlines(ws);
        let sum = 0;
        for (const o of os.values()) {
            expect(o.joinedA && o.joinedB).toBe(true);
            sum += area(o.polygon);
        }
        expect(sum).toBeCloseTo(5.3 * 4.3 - 4.7 * 3.7, 6);
    });

    it('stops a T joint at the face of the wall it runs into and leaves that wall alone', () => {
        const host = wall(0, 0, 6, 0, 0.4), part = wall(3, 0, 3, 3, 0.1);
        const os = wallOutlines([host, part]), p = os.get(part.id)!, h = os.get(host.id)!;
        near(p.left[0]!, 3.05, 0.2);
        near(p.right[0]!, 2.95, 0.2);
        expect(p.joinedA).toBe(true);
        expect(h.polygon.length).toBe(4);
        expect(h.joinedA || h.joinedB).toBe(false);
        expect(p.edges).toEqual(['left', 'end', 'right', 'joint']);
    });

    it('takes an end drawn to the face (not the axis) as a T joint too', () => {
        const host = wall(0, 0, 6, 0, 0.4), part = wall(3, 3, 3, 0.2, 0.1);
        const p = wallOutlines([host, part]).get(part.id)!;
        expect(p.joinedB).toBe(true);
        near(p.left[1]!, 2.95, 0.2);
    });

    it('lets three walls of different thickness share a corner without gap or overlap', () => {
        const ws = [wall(0, 0, 3, 0, 0.4), wall(0, 0, 0, 3, 0.3), wall(0, 0, -2, -2, 0.2)];
        const os = wallOutlines(ws);
        const pts = [...os.values()].flatMap(o => o.polygon);
        expect(finite(pts)).toBe(true);
        for (const o of os.values()) expect(o.joinedA).toBe(true);
        // every wedge corner is shared by exactly the two walls beside it
        near(os.get(ws[0]!.id)!.right[0]!, 0.15, 0.2);
        near(os.get(ws[1]!.id)!.left[0]!, 0.15, 0.2);
    });

    it('continues a collinear wall and shows the step between two thicknesses', () => {
        const u = wall(0, 0, 2, 0, 0.4), v = wall(2, 0, 5, 0, 0.2);
        const os = wallOutlines([u, v]), a = os.get(u.id)!, b = os.get(v.id)!;
        near(a.left[1]!, 2, -0.2);
        near(b.left[0]!, 2, -0.1);
        expect(a.edges.filter(e => e === 'end').length).toBe(3);
        expect(b.edges.filter(e => e === 'end').length).toBe(1);
        expect(area(a.polygon)).toBeCloseTo(0.8, 9);
    });

    it('bevels a very sharp corner instead of a long tip', () => {
        const u = wall(0, 0, 4, 0, 0.3), v = wall(0, 0, 4, 0.5, 0.3);
        const os = wallOutlines([u, v]);
        for (const o of os.values()) for (const p of o.polygon) expect(Math.hypot(p.x, p.y) < 4.5 && p.x > -0.8).toBe(true);
        expect([...os.values()].some(o => o.edges.filter(e => e === 'end').length === 2)).toBe(true);
    });

    it('keeps a wall shorter than its neighbours are thick in one piece', () => {
        const ws = [wall(0, 0, 3, 0, 0.4), wall(3, 0, 3, 0.05, 0.4), wall(3, 0.05, 6, 0.05, 0.4)];
        for (const o of wallOutlines(ws).values()) {
            expect(finite(o.polygon)).toBe(true);
            for (const p of o.polygon) expect(p.x > -0.5 && p.x < 6.5 && Math.abs(p.y) < 1).toBe(true);
        }
    });

    it('survives nonsense: zero length, doubles, zero thickness', () => {
        const ws = [wall(1, 1, 1, 1), wall(0, 0, 2, 0), wall(0, 0, 2, 0), wall(0, 0, 0, 2, 0), wall(2, 0, 0, 0)];
        const os = wallOutlines(ws);
        expect(os.size).toBe(5);
        for (const o of os.values()) expect(finite(o.polygon)).toBe(true);
    });

    it('offsets a curved wall on both sides and joins it at its ends', () => {
        const arc = wall(0, 0, 4, 0, 0.2, {sagitta: 2}), base = wall(4, 0, 0, 0, 0.2);
        const os = wallOutlines([arc, base]), o = os.get(arc.id)!;
        expect(o.axis.length).toBeGreaterThan(10);
        expect(o.left.length).toBe(o.axis.length);
        expect(o.length).toBeCloseTo(Math.PI * 2, 6);
        expect(o.joinedA && o.joinedB).toBe(true);
        // a half circle of radius 2 round (2, 0), bulging to the left (up the plan)
        const mid = o.axis[(o.axis.length - 1) / 2]!;
        near(mid, 2, -2);
        expect(area(o.polygon)).toBeCloseTo(Math.PI * 2 * 0.2, 1);
    });
});

describe('findRooms', () => {
    it('finds the inner outline of a rectangle', () => {
        const rooms = findRooms(loop([[0, 0], [5, 0], [5, 4], [0, 4]], 0.3));
        expect(rooms.length).toBe(1);
        expect(rooms[0]!.polygon.length).toBe(4);
        expect(signedArea(rooms[0]!.polygon)).toBeCloseTo(4.7 * 3.7, 6);
        expect(rooms[0]!.holes).toEqual([]);
    });

    it('splits at a partition with T joints and takes its thickness off', () => {
        const ws = [...loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4), wall(2, 0, 2, 4, 0.1)];
        const rooms = findRooms(ws);
        expect(rooms.map(r => +area(r.polygon).toFixed(4))).toEqual([+(3.75 * 3.6).toFixed(4), +(1.75 * 3.6).toFixed(4)]);
        expect(rooms.every(r => r.polygon.length === 4)).toBe(true);
    });

    it('finds four rooms where two walls cross without sharing a point', () => {
        const ws = [...loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.2), wall(3, 0, 3, 4, 0.1), wall(0, 2, 6, 2, 0.1)];
        const rooms = findRooms(ws);
        expect(rooms.length).toBe(4);
        for (const r of rooms) expect(area(r.polygon)).toBeCloseTo(2.85 * 1.85, 6);
    });

    it('goes round a wall that stands into the room and ignores an open plan', () => {
        const ws = [...loop([[0, 0], [5, 0], [5, 4], [0, 4]], 0.2), wall(0, 2, 2, 2, 0.1)];
        const rooms = findRooms(ws);
        expect(rooms.length).toBe(1);
        expect(area(rooms[0]!.polygon)).toBeCloseTo(4.8 * 3.8 - 1.9 * 0.1, 6);
        expect(findRooms([wall(0, 0, 5, 0), wall(5, 0, 5, 4), wall(5, 4, 0, 4)])).toEqual([]);
    });

    it('makes an island a hole: a free wall and a room in the room', () => {
        const ws = [...loop([[0, 0], [10, 0], [10, 8], [0, 8]], 0.2), wall(2, 2, 4, 2, 0.2), ...loop([[6, 3], [8, 3], [8, 5], [6, 5]], 0.2)];
        const rooms = findRooms(ws);
        expect(rooms.length).toBe(2);
        expect(rooms[0]!.holes.length).toBe(2);
        expect(rooms[0]!.holes.map(h => +area(h).toFixed(4)).sort()).toEqual([0.4, 4.84]);
        expect(area(rooms[1]!.polygon)).toBeCloseTo(1.8 * 1.8, 6);
    });

    it('says which room each wall face looks into, and gives the house outline', () => {
        const ws = [...loop([[0, 0], [6, 0], [6, 4], [0, 4]], 0.4), wall(2, 0, 2, 4, 0.1)];
        const r = roomsOfGraph(wallGraph(ws));
        // the loop runs clockwise on the plan: its left faces look outside
        expect(r.sides.get(ws[1]!.id)).toEqual({left: -1, right: 0});
        expect(r.sides.get(ws[3]!.id)).toEqual({left: -1, right: 1});
        expect(r.sides.get(ws[4]!.id)).toEqual({left: 0, right: 1});
        expect(r.exteriors.length).toBe(1);
        expect(area(r.exteriors[0]!)).toBeCloseTo(6.4 * 4.4, 6);
        expect(r.exteriors[0]!.length).toBe(4);
    });

    it('closes a room with a curved wall', () => {
        const rooms = findRooms([wall(0, 0, 4, 0, 0.2, {sagitta: 2}), wall(4, 0, 0, 0, 0.2)]);
        expect(rooms.length).toBe(1);
        expect(area(rooms[0]!.polygon)).toBeGreaterThan(4.5);
        expect(area(rooms[0]!.polygon)).toBeLessThan(Math.PI * 2);
    });

    it('does not make rooms of slivers between walls', () => {
        expect(findRooms(loop([[0, 0], [5, 0], [5, 0.15], [0, 0.15]], 0.2)).length).toBe(0);
    });

    it('keeps every room when a second block docks with thinner walls and leaves a stub in the corner', () => {
        // a 10 × 9 house, a garage with 24 cm walls beside it; its upper wall ends 6 cm from the house's corner
        const ws = [
            wall(0.1825, 0.1825, 9.8175, 0.1825, 0.365), wall(9.8175, 0.1825, 9.8175, 8.8175, 0.365), wall(9.8175, 8.8175, 0.1825, 8.8175, 0.365), wall(0.1825, 8.8175, 0.1825, 0.1825, 0.365),
            wall(9.8175, 0.12, 13.18, 0.12, 0.24), wall(13.18, 0.12, 13.18, 5.58, 0.24), wall(13.18, 5.58, 9.8175, 5.58, 0.24), wall(9.8175, 0.1825, 9.8175, 0.12, 0.24),
        ];
        const rooms = findRooms(ws);
        expect(rooms.length).toBe(2);
        expect(rooms[0]!.polygon).toEqual([{x: 0.365, y: 0.365}, {x: 9.635, y: 0.365}, {x: 9.635, y: 8.635}, {x: 0.365, y: 8.635}]);
        expect(rooms[1]!.polygon).toEqual([{x: 10, y: 0.24}, {x: 13.06, y: 0.24}, {x: 13.06, y: 5.46}, {x: 10, y: 5.46}]);
        for (const o of wallOutlines(ws).values()) expect(finite(o.polygon)).toBe(true);
    });

    it('closes near misses: an end beside a wall\'s end, an end short of the axis, walls lying on each other', () => {
        // the right wall starts 5 cm below the top wall's end and the bottom wall stops 8 cm short of the left wall's axis
        const a = findRooms([wall(0, 0, 5, 0, 0.3), wall(5, 0.05, 5, 4, 0.3), wall(5, 4, 0.08, 4, 0.3), wall(0, 4.1, 0, 0, 0.3)]);
        expect(a.length).toBe(1);
        expect(area(a[0]!.polygon)).toBeCloseTo(4.7 * 3.7, 1);
        // a wall drawn twice, and one that continues another while lying half over it
        const b = findRooms([...loop([[0, 0], [5, 0], [5, 4], [0, 4]], 0.3), wall(0, 0, 5, 0, 0.3), wall(2, 4, 8, 4, 0.3), wall(8, 4, 8, 0, 0.3), wall(8, 0, 5, 0, 0.3)]);
        expect(b.map(r => +area(r.polygon).toFixed(2))).toEqual([+(4.7 * 3.7).toFixed(2), +(2.7 * 3.7).toFixed(2)]);
    });

    it('never loses a room to rubbish drawn elsewhere', () => {
        // twelve rooms in a row; then walls at random in and around the last three
        const ws: Wall[] = [wall(0, 0, 0, 4, 0.3)];
        for (let i = 0; i < 12; i++) ws.push(wall(i * 3, 0, i * 3 + 3, 0, 0.3), wall(i * 3 + 3, 0, i * 3 + 3, 4, 0.1), wall(i * 3 + 3, 4, i * 3, 4, 0.3));
        expect(findRooms(ws).length).toBe(12);
        let seed = 7;
        const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let round = 0; round < 60; round++) {
            const junk: Wall[] = [];
            for (let k = 0; k < 1 + round % 5; k++) {
                const x = 27.5 + rnd() * 9, y = -1 + rnd() * 6, snap = rnd() < 0.5;
                // half of them start exactly on something, the others anywhere; short stubs, long ones, crossing ones
                const ax = snap ? Math.round(x / 3) * 3 : x, ay = snap ? (rnd() < 0.5 ? 0 : 4) : y;
                const len = rnd() < 0.3 ? rnd() * 0.2 : rnd() * 5, ang = rnd() < 0.5 ? Math.floor(rnd() * 4) * Math.PI / 2 : rnd() * 7;
                junk.push(wall(ax, ay, Math.min(40, Math.max(27.2, ax + Math.cos(ang) * len)), ay + Math.sin(ang) * len, [0.1, 0.24, 0.365, 0.5][Math.floor(rnd() * 4)]!));
            }
            const rooms = findRooms([...ws, ...junk]);
            // the nine rooms left of x = 27 are untouched
            const far = rooms.filter(r => r.polygon.every(p => p.x < 26.96));
            expect(far.length).toBe(9);
            for (const r of far) expect(Math.min(Math.abs(area(r.polygon) - 2.9 * 3.7), Math.abs(area(r.polygon) - 2.8 * 3.7))).toBeLessThan(1e-6);
            for (const r of rooms) expect(finite(r.polygon) && area(r.polygon) > 0.019).toBe(true);
            for (const o of wallOutlines([...ws, ...junk]).values()) expect(finite(o.polygon)).toBe(true);
        }
    });
});

import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {roomParts, slabParts} from '../src/build/rooms.ts';
import {roomFacts} from '../src/geom/rooms.ts';
import {planeAt, roofCover} from '../src/geom/roof.ts';
import {houses} from '../dev/houses.ts';

function meshArea(m: MeshData, flatOnly?: boolean): number {
    let a = 0;
    const p = m.positions;
    for (let i = 0; i < m.indices.length; i += 3) {
        const [i0, i1, i2] = [m.indices[i]! * 3, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3];
        const u = [p[i1]! - p[i0]!, p[i1 + 1]! - p[i0 + 1]!, p[i1 + 2]! - p[i0 + 2]!], v = [p[i2]! - p[i0]!, p[i2 + 1]! - p[i0 + 1]!, p[i2 + 2]! - p[i0 + 2]!];
        const c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        const l = Math.hypot(c[0]!, c[1]!, c[2]!);
        if (flatOnly === undefined || (Math.abs(c[1]!) / (l || 1) > 0.9999) === flatOnly) a += l / 2;
    }
    return a;
}
/** which way the triangles look: +1 up, −1 down, 0 mixed */
function facing(m: MeshData): number {
    let up = 0, down = 0;
    const p = m.positions;
    for (let i = 0; i < m.indices.length; i += 3) {
        const [i0, i1, i2] = [m.indices[i]! * 3, m.indices[i + 1]! * 3, m.indices[i + 2]! * 3];
        const c = (p[i1 + 2]! - p[i0 + 2]!) * (p[i2]! - p[i0]!) - (p[i1]! - p[i0]!) * (p[i2 + 2]! - p[i0 + 2]!);
        if (c > 0) up++;
        else down++;
    }
    return up && down ? 0 : up ? 1 : -1;
}
const TAN = Math.tan(40 * Math.PI / 180);

describe('rooms in 3D', () => {
    it('lays a floor that looks up and a flat ceiling that looks down', () => {
        const doc = houses['flat']!(), parts = new HouseBuilder().build(doc).parts;
        const room = Object.values(doc.rooms).find(r => r.levelId === doc.levels[0]!.id && r.polygon.length === 4)!;
        const floor = parts.find(p => p.key === `room:${room.id}:floor`)!, ceiling = parts.find(p => p.key === `room:${room.id}:ceiling`)!;
        const area = roomFacts(doc, room.id)!.area;
        expect(meshArea(floor.mesh)).toBeCloseTo(area, 4);
        expect(facing(floor.mesh)).toBe(1);
        expect(meshArea(ceiling.mesh)).toBeCloseTo(area, 4);
        expect(facing(ceiling.mesh)).toBe(-1);
        expect(ceiling.mesh.positions[1]).toBeCloseTo(2.5, 6);
        expect(floor.finish).toEqual(room.floor);
    });

    it('cuts the stair hole out of the floor and out of the ceiling below, also along a wall', () => {
        const doc = houses['flat']!();
        const level = doc.levels[1]!, room = Object.values(doc.rooms).find(r => r.levelId === level.id && r.polygon.some(p => p.x < 1))!;
        // a hole in the corner of the room, flush with two walls, reaching into the wall
        const hole = [{x: 0, y: 0.1825}, {x: 1.1825, y: 0.1825}, {x: 1.1825, y: 3.1825}, {x: 0, y: 3.1825}];
        const parts = roomParts(room, {level, cover: null, holes: [hole], holesAbove: [hole]});
        const area = roomFacts(doc, room.id)!.area;
        expect(meshArea(parts.find(p => p.role === 'floor')!.mesh)).toBeCloseTo(area - 3, 4);
        expect(meshArea(parts.find(p => p.role === 'ceiling')!.mesh)).toBeCloseTo(area - 3, 4);
    });

    it('slopes the ceiling under the roof and keeps it flat where the roof is higher', () => {
        const doc = houses['gable']!(), up = doc.levels[1]!, cover = roofCover(doc, up.id);
        const room = Object.values(doc.rooms).find(r => r.levelId === up.id && r.polygon.some(p => p.x < 1))!;
        const ceiling = new HouseBuilder().build(doc).parts.find(p => p.key === `room:${room.id}:ceiling`)!;
        const m = ceiling.mesh;
        for (let i = 0; i < m.positions.length; i += 3) {
            const q = {x: m.positions[i]!, y: m.positions[i + 2]!}, roof = Math.min(...cover.cells.map(c => planeAt(c.plane, q)));
            expect(m.positions[i + 1]!).toBeLessThanOrEqual(Math.min(roof, up.elevation + 2.5) + 1e-6);
            expect(m.positions[i + 1]!).toBeGreaterThan(Math.min(roof, up.elevation + 2.5) - 0.006);
        }
        // 3.76 m wide; flat between the two places where the roof is 2.5 m up
        const yFlat = 1.5 / TAN - 0.1825, flat = 3.76 * (7 - 2 * yFlat);
        expect(meshArea(m, true)).toBeCloseTo(flat, 3);
        expect(meshArea(m, false)).toBeCloseTo(2 * 3.76 * (yFlat - 0.1825) / Math.cos(40 * Math.PI / 180), 3);
        expect(facing(m)).toBe(-1);
    });

    it('measures a room under a roof: living area, volume, the 1 m and 2 m lines', () => {
        const doc = houses['gable']!(), up = doc.levels[1]!;
        const room = Object.values(doc.rooms).find(r => r.levelId === up.id && r.polygon.some(p => p.x < 1))!;
        const f = roomFacts(doc, room.id)!;
        const depth = 7 - 0.365, y2 = 1 / TAN - 0.1825, yFlat = 1.5 / TAN - 0.1825, h0 = 1 + TAN * 0.365;
        expect(f.area).toBeCloseTo(3.76 * depth, 6);
        expect(f.heightMin).toBeCloseTo(h0, 4);
        expect(f.heightMax).toBeCloseTo(2.5, 6);
        expect(f.livingArea).toBeCloseTo(3.76 * (depth - (y2 - 0.1825)), 4);
        expect(f.volume).toBeCloseTo(3.76 * (2.5 * (7 - 2 * yFlat) + 2 * (yFlat - 0.1825) * (h0 + 2.5) / 2), 3);
        expect(f.line1).toEqual([]);
        expect(f.line2.length).toBe(2);
        for (const l of f.line2) {
            expect(l.length).toBe(2);
            expect(Math.abs(l[0]!.x - l[1]!.x)).toBeCloseTo(3.76, 3);
            expect(Math.min(Math.abs(l[0]!.y - y2), Math.abs(l[0]!.y - (7 - y2)))).toBeLessThan(1e-3);
        }
        // a flat room: everything counts
        const flat = houses['flat']!(), r = Object.values(flat.rooms)[0]!;
        expect(roomFacts(flat, r.id)!.livingArea).toBeCloseTo(roomFacts(flat, r.id)!.area, 9);
        expect(roomFacts(flat, r.id)!.volume).toBeCloseTo(roomFacts(flat, r.id)!.area * 2.5, 9);
    });

    it('leaves a room that is open to the roof without a flat ceiling', () => {
        const doc = houses['gable']!(), up = doc.levels[1]!;
        const room = Object.values(doc.rooms).find(r => r.levelId === up.id && r.polygon.some(p => p.x < 1))!;
        const parts = roomParts({...room, openCeiling: true}, {level: up, cover: roofCover(doc, up.id), holes: [], holesAbove: []});
        const c = parts.find(p => p.role === 'ceiling')!;
        expect(meshArea(c.mesh, true)).toBeCloseTo(0, 6);
        expect(meshArea(c.mesh, false)).toBeCloseTo(3.76 * (7 - 0.365) / Math.cos(40 * Math.PI / 180), 3);
    });

    it('paints the sides of a stair hole like the ceiling it cuts, and lets them be picked as that ceiling', () => {
        const level = {id: 'up', elevation: 2.75, slab: 0.25};
        const outline = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 4}, {x: 0, y: 4}], hole = [{x: 1, y: 1}, {x: 2, y: 1}, {x: 2, y: 3}, {x: 1, y: 3}];
        const parts = slabParts(level, [outline], [hole], false, 'r-up', {finish: {material: 'paint', color: '#aabbcc'}, roomId: 'r-down'});
        const sides = parts.find(p => p.key === 'slab:up:holes')!;
        expect(sides.finish).toEqual({material: 'paint', color: '#aabbcc'});
        expect(sides.ref).toEqual({kind: 'room', id: 'r-down', part: 'ceiling'});
        expect(meshArea(sides.mesh)).toBeCloseTo(6 * 0.25, 6);
        // they look into the hole: the side at x = 1 looks towards +x
        expect(sides.mesh.normals.length).toBeGreaterThan(0);
        for (let i = 0; i < sides.mesh.positions.length; i += 3) {
            const x = sides.mesh.positions[i]!, nx = sides.mesh.normals[i]!;
            if (Math.abs(nx) > 0.5) expect(Math.sign(nx)).toBe(x < 1.5 ? 1 : -1);
        }
        const under = parts.find(p => p.key === 'slab:up')!;
        expect(under.finish.material).toBe('concrete');
        expect(meshArea(under.mesh)).toBeCloseTo(24 - 2, 6);
    });
});

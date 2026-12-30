import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {roomParts, slabParts} from '../src/build/rooms.ts';
import {roomFacts} from '../src/geom/rooms.ts';
import {planeAt, roofCover} from '../src/geom/roof.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {isOpenAbove} from '../src/geom/rooms.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {houses, HouseMaker} from '../dev/houses.ts';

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
    it('is not cut into slivers by a stair hole in another room', () => {
        const doc = houses['stair']!(), without = structuredClone(doc);
        delete without.stairs['s1'];
        const count = (d: HomeDoc, id: string, part: string) => new HouseBuilder().build(d).parts.find(p => p.key === `room:${id}:${part}`)!.mesh.indices.length / 3;
        const [ground, up] = doc.levels, right = (level: string) => Object.values(doc.rooms).filter(r => r.levelId === level && r.polygon.every(p => p.x > 4));
        expect(right(ground!.id).length).toBeGreaterThan(0);
        for (const r of right(up!.id)) expect(count(doc, r.id, 'floor')).toBe(count(without, r.id, 'floor'));
        for (const r of right(ground!.id)) expect(count(doc, r.id, 'ceiling')).toBe(count(without, r.id, 'ceiling'));
    });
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

    it('gives a stair hole sides only where it cuts a slab: none beyond the edge of the house or of a terrace drawn by hand', () => {
        const level = {id: 'up', elevation: 2.75, slab: 0.25}, lining = {finish: {material: 'paint'}, roomId: 'r-down'};
        const outline = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 4}, {x: 0, y: 4}], terrace = [{x: 6, y: 0}, {x: 9, y: 0}, {x: 9, y: 3}, {x: 6, y: 3}];
        const sides = (hole: {x: number; y: number}[], drawn = [terrace]) => slabParts(level, [outline], [hole], false, 'r-up', lining, [], drawn).find(p => p.key === 'slab:up:holes');
        const xs = (m: MeshData) => [...m.positions].filter((_, i) => i % 3 === 0), zs = (m: MeshData) => [...m.positions].filter((_, i) => i % 3 === 2);
        // in the terrace, all four sides
        expect(meshArea(sides([{x: 7, y: 1}, {x: 8, y: 1}, {x: 8, y: 2.5}, {x: 7, y: 2.5}])!.mesh)).toBeCloseTo(5 * 0.25, 6);
        // out over its front edge: the two long sides end there, and nothing hangs in the air before it
        const over = sides([{x: 7, y: 1}, {x: 8, y: 1}, {x: 8, y: 4.5}, {x: 7, y: 4.5}])!.mesh;
        expect(meshArea(over)).toBeCloseTo((1 + 2 + 2) * 0.25, 6);
        expect(Math.max(...zs(over))).toBeCloseTo(3, 6);
        // half beside the terrace
        const beside = sides([{x: 8.5, y: 1}, {x: 9.5, y: 1}, {x: 9.5, y: 2.5}, {x: 8.5, y: 2.5}])!.mesh;
        expect(meshArea(beside)).toBeCloseTo((0.5 + 1.5 + 0.5) * 0.25, 6);
        expect(Math.max(...xs(beside))).toBeCloseTo(9, 6);
        // from the house into the terrace: the two slabs are one floor
        expect(meshArea(sides([{x: 5, y: 1}, {x: 7, y: 1}, {x: 7, y: 2}, {x: 5, y: 2}])!.mesh)).toBeCloseTo(6 * 0.25, 6);
        // a stair that comes up beside everything cuts nothing
        expect(sides([{x: 10, y: 1}, {x: 11, y: 1}, {x: 11, y: 2.5}, {x: 10, y: 2.5}])).toBeUndefined();
        expect(sides([{x: 7, y: 1}, {x: 8, y: 1}, {x: 8, y: 2.5}, {x: 7, y: 2.5}], [])).toBeUndefined();
    });
    it('ends the edge of a terrace drawn by hand where a stair hole goes through it', () => {
        const up = {id: 'up', elevation: 2.75, height: 2.5, slab: 0.25}, polygon = [{x: 6, y: 0}, {x: 9, y: 0}, {x: 9, y: 3}, {x: 6, y: 3}];
        const terrace = {id: 't', levelId: 'up', name: 'Terrasse', polygon, auto: false, floor: {material: 'tiles-porcelain'}, ceiling: {material: 'paint'}};
        const edge = (holes: {x: number; y: number}[][]) => meshArea(roomParts(terrace, {level: up, cover: null, holes, holesAbove: []}).find(p => p.key === 'room:t:slab')!.mesh, false);
        const whole = edge([]);
        expect(whole).toBeCloseTo(12 * (0.25 - 0.004), 4);
        expect(edge([[{x: 7, y: 1}, {x: 8, y: 1}, {x: 8, y: 2.5}, {x: 7, y: 2.5}]])).toBeCloseTo(whole, 4);
        // one metre of the front edge is open, where the stair arrives
        expect(edge([[{x: 7, y: 1}, {x: 8, y: 1}, {x: 8, y: 4.5}, {x: 7, y: 4.5}]])).toBeCloseTo(11 * (0.25 - 0.004), 4);
    });
    it('leaves nothing over a massive stair that comes up at the edge of a terrace with parapets', () => {
        const m = new HouseMaker(), top = m.level('Oben');
        m.loop(m.ground, [[0, 0], [8, 0], [8, 6], [0, 6]]);
        m.loop(top, [[0, 0], [8, 0], [8, 6], [0, 6]]);
        // parapets that start at the house, around a terrace drawn by hand that ends before the stair does
        m.wall(top, 8, 0.05, 12, 0.05, 0.1, {height: 0.86});
        m.wall(top, 11.95, 0.05, 11.95, 3.95, 0.1, {height: 0.86});
        const doc = structuredClone(m.done()), e = doc.levels[1]!.elevation;
        doc.rooms['terrace'] = {id: 'terrace', levelId: top, name: 'Terrasse', polygon: [{x: 8.1825, y: 0}, {x: 12, y: 0}, {x: 12, y: 4}, {x: 8.1825, y: 4}], auto: false, floor: {material: 'tiles-porcelain'}, ceiling: {material: 'paint'}};
        doc.stairs['s'] = {id: 's', levelId: m.ground, x: 11.3, y: 5.4, rotation: 0, preset: 'straight', width: 1, segments: [{type: 'flight', length: 4}], style: 'solid', railing: 'none', treads: {material: 'wood'}};
        const model = new HouseBuilder().build(doc), hole = model.floorHoles[top]![0]!;
        expect(Math.max(...hole.map(p => p.y))).toBeGreaterThan(4.5);
        // over the steps, between the height of a head on the lower floor and the terrace, there is the stair and nothing else
        const found = new Set<string>();
        for (const p of model.parts) {
            const q = p.mesh.positions, at = p.node?.position ?? [0, 0, 0];
            for (let i = 0; i < p.mesh.indices.length; i += 3) {
                const c = [0, 1, 2].map(k => [0, 1, 2].reduce((s, j) => s + q[p.mesh.indices[i + j]! * 3 + k]! + at[k]!, 0) / 3);
                if (c[0]! > 10.81 && c[0]! < 11.79 && c[2]! > 1.41 && c[2]! < 4.86 && c[1]! > e - 0.6 && c[1]! < e + 0.1) found.add(p.ref.kind);
            }
        }
        expect([...found]).toEqual(['stair']);
        // and beyond the terrace no side of the hole stands in the air
        const sides = model.parts.find(p => p.key === `slab:${top}:holes`)!;
        expect(Math.max(...[...sides.mesh.positions].filter((_, i) => i % 3 === 2))).toBeCloseTo(4, 6);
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

describe('a room that is switched open', () => {
    const RED = {material: 'paint', color: '#cc3322'};
    const open = (doc: HomeDoc): HomeDoc => {
        for (const r of Object.values(doc.rooms)) Object.assign(r, {openCeiling: true, ceiling: RED});
        return doc;
    };
    const ceilings = (doc: HomeDoc, levelId: string) => new HouseBuilder().build(doc).parts.filter(p => p.role === 'ceiling' && p.ref.part === 'ceiling' && p.levelId === levelId);
    const heights = (m: MeshData) => [...new Set(Array.from(m.positions).filter((_, i) => i % 3 === 1).map(y => Math.round(y * 1000) / 1000))].toSorted((a, b) => a - b);
    const total = (doc: HomeDoc, levelId: string) => Object.values(doc.rooms).filter(r => r.levelId === levelId).reduce((s, r) => s + roomFacts(doc, r.id)!.area, 0);

    it('shows the slab of the storey above in its own finish, not raw concrete', () => {
        const doc = open(houses['gable']!()), low = doc.levels[0]!, list = ceilings(doc, low.id);
        expect(list.length).toBe(3);
        for (const c of list) {
            expect(c.finish).toEqual(RED);
            expect(heights(c.mesh)).toEqual([2.5]);
            expect(facing(c.mesh)).toBe(-1);
        }
        expect(list.reduce((s, c) => s + meshArea(c.mesh), 0)).toBeCloseTo(total(doc, low.id), 3);
        expect(Object.values(doc.rooms).filter(r => isOpenAbove(doc, r)).every(r => r.levelId === doc.levels[1]!.id)).toBe(true);
    });
    it('stays open to the roof on the storey under it', () => {
        const doc = open(houses['gable']!()), up = doc.levels[1]!;
        for (const c of ceilings(doc, up.id)) expect(meshArea(c.mesh, true)).toBeCloseTo(0, 6);
        const text = tell(doc, new Refs(), up.id).split('## Storey');
        expect(text[1]).not.toContain('open to the roof');
        expect(text[2]).toContain('open to the roof');
    });
    it('keeps the height it has: up to the slab, where that lies higher or lower than the ceiling would', () => {
        for (const dy of [0.4, -0.3]) {
            const doc = open(houses['flat']!());
            doc.levels[1]!.elevation += dy;
            for (const c of ceilings(doc, doc.levels[0]!.id)) expect(heights(c.mesh)).toEqual([Math.round((2.5 + dy) * 1000) / 1000]);
        }
    });
    it('has no ceiling where a stair goes up, nor where nothing lies above', () => {
        const m = new HouseMaker(), up = m.level('Oben');
        m.loop(m.ground, [[0, 0], [10, 0], [10, 6], [0, 6]]);
        m.loop(up, [[0, 0], [6, 0], [6, 6], [0, 6]]);
        const doc = open(m.done()), low = doc.levels[0]!, room = Object.values(doc.rooms).find(r => r.levelId === low.id)!;
        expect(isOpenAbove(doc, room)).toBe(true);
        const [c] = ceilings(doc, low.id), xs = c!.mesh.positions.filter((_, i) => i % 3 === 0);
        expect(Math.max(...xs)).toBeCloseTo(6.1825, 3);
        // the part beside it is not covered from above either: what is left of the lid lies on the walls
        const lid = new HouseBuilder().build(doc).parts.find(p => p.key === `lid:${low.id}`);
        expect(lid ? meshArea(lid.mesh) : 0).toBeLessThan(6);
        const parts = roomParts(room, {level: low, cover: null, holes: [], holesAbove: [], over: [{z: 2.5, outlines: [[{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 6}, {x: 0, y: 6}]], holes: [[{x: 1, y: 1}, {x: 2, y: 1}, {x: 2, y: 3}, {x: 1, y: 3}]]}]});
        expect(meshArea(parts.find(p => p.role === 'ceiling')!.mesh)).toBeCloseTo((6 - 0.1825) * (6 - 0.365) - 2, 3);
    });
    it('no slab lies over a parapet that starts at the house', () => {
        const m = new HouseMaker();
        m.loop(m.ground, [[0, 0], [6, 0], [6, 6], [0, 6]]);
        const doc = structuredClone(m.done()), low = doc.levels[0]!, like = Object.values(doc.walls)[0]!;
        doc.walls['parapet'] = {...like, id: 'parapet', a: {x: 0, y: 6}, b: {x: 0, y: 12}, thickness: 0.1, height: 0.9};
        const lids = new HouseBuilder().build(doc).parts.filter(p => p.key.startsWith(`lid:${low.id}`)), zs = lids.flatMap(p => [...p.mesh.positions].filter((_, i) => i % 3 === 2));
        expect(zs.length).toBeGreaterThan(0);
        expect(Math.max(...zs)).toBeLessThan(6.3);
    });
    it('has the floor of a room drawn by hand above it as its ceiling too', () => {
        const m = new HouseMaker(), up = m.level('Oben');
        m.loop(m.ground, [[0, 0], [6, 0], [6, 4], [0, 4]]);
        const doc = open(m.done());
        doc.rooms['deck'] = {id: 'deck', levelId: up, name: 'Terrasse', auto: false, polygon: [{x: -1, y: -1}, {x: 7, y: -1}, {x: 7, y: 5}, {x: -1, y: 5}], floor: RED, ceiling: RED};
        const parts = new HouseBuilder().build(doc).parts, [c] = ceilings(doc, doc.levels[0]!.id);
        expect(heights(c!.mesh)).toEqual([2.5]);
        // two faces in one plane would flicker
        const slab = parts.find(p => p.key === 'room:deck:slab')!.mesh,
            low = Math.min(...Array.from(slab.positions).filter((_, i) => i % 3 === 1));
        expect(low).toBeGreaterThan(2.502);
    });
    it('closes a normal room below a slab that hangs lower than its ceiling', () => {
        const doc = houses['flat']!();
        doc.levels[1]!.elevation -= 0.3;
        for (const c of ceilings(doc, doc.levels[0]!.id)) expect(heights(c.mesh)).toEqual([2.2]);
    });
});

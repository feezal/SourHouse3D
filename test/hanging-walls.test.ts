import {describe, expect, it} from 'vitest';
import {HouseMaker, houses} from '../dev/houses.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {wallParts, type WallSetting} from '../src/build/walls.ts';
import type {Part} from '../src/build/types.ts';
import {baseOnRoof, overRoof, roofLineAt} from '../src/geom/roofline.ts';
import {isCovered} from '../src/geom/overlap.ts';
import {levelRooms, reconcileRooms, roomFacts} from '../src/geom/rooms.ts';
import {wallOutlines} from '../src/geom/walls.ts';
import {readHome} from '../src/io/validate.ts';
import {wallPieces} from '../src/io/sh3d-walls.ts';
import {roofCover} from '../src/geom/roof.ts';
import {finishAt, hangOnRoof, measuresOf, mergeCollinear, mirror, setBase, splitWall} from '../src/model/commands/index.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Opening, Wall} from '../src/model/types.ts';
import {hangingPlan, outlinesOf} from '../src/plan2d/geometry.ts';
import {wall} from './walls-kit.ts';

const level = {id: 'l', elevation: 0, height: 2.5};
const plain: WallSetting = {level, cover: null, raise: false, roomLeft: true, roomRight: true, dropLeft: 0, dropRight: 0, openings: []};
const build = (w: Wall, more: Partial<WallSetting> = {}, others: Wall[] = []): Part[] => wallParts(wallOutlines([w, ...others]).get(w.id)!, {...plain, ...more});

/** What the closed surface holds, by the divergence theorem, and the sum of its area vectors: zero only when nothing is open. */
function solid(parts: readonly Part[]): {volume: number; open: number; low: number; high: number; down: number; least: number} {
    let volume = 0, down = 0, low = Infinity, high = -Infinity, least = Infinity;
    const sum = [0, 0, 0];
    for (const {mesh: m} of parts) for (let i = 0; i < m.indices.length; i += 3) {
        const [p, q, r] = [0, 1, 2].map(k => [0, 1, 2].map(j => m.positions[m.indices[i + k]! * 3 + j]!)) as [number[], number[], number[]];
        const u = q.map((v, j) => v - p[j]!), v = r.map((x, j) => x - p[j]!), c = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
        c.forEach((x, j) => { sum[j]! += x / 2; });
        volume += (p[0]! * c[0]! + p[1]! * c[1]! + p[2]! * c[2]!) / 6;
        least = Math.min(least, Math.hypot(...c) / 2);
        // the drawn normal looks the way the triangle does
        const n = m.indices[i]! * 3, along = c[0]! * m.normals[n]! + c[1]! * m.normals[n + 1]! + c[2]! * m.normals[n + 2]!;
        expect(along).toBeGreaterThan(-1e-9);
        if (c[1]! < -1e-9) down += -c[1]! / 2;
        for (const x of [p, q, r]) { low = Math.min(low, x[1]!); high = Math.max(high, x[1]!); }
    }
    return {volume, open: Math.hypot(...sum), low, high, down, least};
}

describe('the solid of a hanging wall', () => {
    it('is closed all around, with an underside', () => {
        const s = solid(build(wall(0, 0, 4, 0, 0.2, {base: 1})));
        expect(s.volume).toBeCloseTo(4 * 0.2 * 1.5, 1);
        expect(s.open).toBeLessThan(1e-5);
        expect(s.down).toBeCloseTo(0.8, 5);
        expect(s.low).toBeCloseTo(1, 2);
    });
    it('slopes from one end to the other', () => {
        const s = solid(build(wall(0, 0, 4, 0, 0.2, {base: 1, baseB: 2})));
        expect(s.volume).toBeCloseTo(4 * 0.2 * 1, 1);
        expect(s.open).toBeLessThan(1e-5);
        expect(s.down).toBeCloseTo(0.8, 5);
    });
    it('is a true triangle where the edges meet at the end, and ends where they cross', () => {
        const meet = solid(build(wall(0, 0, 4, 0, 0.2, {base: 0.5, baseB: 2.5}))), cross = solid(build(wall(0, 0, 4, 0, 0.2, {base: 0.5, baseB: 4.5})));
        expect(meet.volume).toBeCloseTo(4 * 2 / 2 * 0.2, 1);
        expect(cross.volume).toBeCloseTo(2 * 2 / 2 * 0.2, 1);
        for (const s of [meet, cross]) {
            expect(s.open).toBeLessThan(2e-3);
            expect(s.least).toBeGreaterThan(1e-7);
            expect(s.high).toBeLessThan(2.503);
        }
        const xs = build(wall(0, 0, 4, 0, 0.2, {base: 0.5, baseB: 4.5})).flatMap(p => [...p.mesh.positions].filter((_, i) => i % 3 === 0));
        expect(Math.max(...xs)).toBeLessThan(2.001);
    });
    it('ends in the middle when both ends are above the top, or is not there at all', () => {
        expect(build(wall(0, 0, 4, 0, 0.2, {base: 3}))).toEqual([]);
        expect(build(wall(0, 0, 4, 0, 0.2, {base: 2.5}))).toEqual([]);
        const w = wall(0, 0, 4, 0, 0.2, {height: 1, heightB: 3, base: 2});
        expect(solid(build(w)).volume).toBeCloseTo(2 * 1 / 2 * 0.2, 1);
    });
    it('bends', () => {
        const s = solid(build(wall(0, 0, 4, 0, 0.2, {sagitta: 0.8, base: 1, baseB: 1.8})));
        expect(s.open).toBeLessThan(1e-4);
        expect(s.volume).toBeGreaterThan(0.8);
    });
    it('leaves of a passage what there is of it, and lifts a window to its edge', () => {
        const hole = (more: Partial<Opening>): Opening => ({id: 'o', wallId: 'x', kind: 'opening', type: 'passage', pos: 2, width: 1, height: 2, sill: 0, ...more});
        const w = wall(0, 0, 4, 0, 0.2, {base: 1});
        const s = solid(build(w, {openings: [hole({})]}));
        expect(s.volume).toBeCloseTo((4 * 1.5 - 1) * 0.2, 1);
        expect(s.open).toBeLessThan(1e-5);
        expect(solid(build(w, {openings: [hole({height: 0.8})]})).volume).toBeCloseTo(1.2, 1);
        const m = new HouseMaker(), k = m.wall(m.ground, 0, 0, 4, 0, 0.2, {base: 1}), low = m.opening(k, 'window', 2, {sill: 0.5, height: 1.2}), gone = m.opening(k, 'door', 0.8, {height: 1.05, width: 0.8});
        const model = new HouseBuilder().build(m.done());
        expect(model.fitted.get(low.id)!.sill).toBeCloseTo(1.05, 6);
        expect(model.fitted.get(low.id)!.height).toBeCloseTo(0.65, 6);
        expect(model.fitted.get(gone.id)).toBeNull();
    });
    it('ends square at a corner with walls that stand, which do not know it', () => {
        const m = new HouseMaker(), ws = m.loop(m.ground, [[0, 0], [6, 0], [6, 4], [0, 4]]);
        const before = levelRooms(m.done(), m.ground), poly = JSON.stringify(before.rooms);
        const h = m.wall(m.ground, 0, 0, 3, 4, 0.1, {base: 2.1});
        const doc = {...m.doc, walls: {...m.doc.walls}};
        expect(JSON.stringify(levelRooms(doc, m.ground).rooms)).toBe(poly);
        expect(levelRooms(doc, m.ground).sides.get(h.id)).toEqual({left: 0, right: 0});
        expect(outlinesOf(doc, m.ground).get(ws[0]!.id)!.edges.length).toBe(outlinesOf(m.doc, m.ground).get(ws[0]!.id)!.edges.length);
    });
});

describe('rooms and a wall that hangs', () => {
    const two = (more: Partial<Wall> = {}): {doc: HomeDoc; id: string; m: HouseMaker} => {
        const m = new HouseMaker();
        m.loop(m.ground, [[0, 0], [8, 0], [8, 4], [0, 4]]);
        const {id} = m.wall(m.ground, 4, 0, 4, 4, 0.115, more);
        return {doc: m.done(), id, m};
    };
    it('goes through below it, without a strip', () => {
        expect(Object.values(two().doc.rooms)).toHaveLength(2);
        for (const more of [{base: 2}, {base: 0, baseB: 2}, {base: 0.5, baseB: 2}]) {
            const {doc, m} = two(more), {rooms} = levelRooms(doc, m.ground);
            expect(rooms).toHaveLength(1);
            expect(rooms[0]!.polygon).toHaveLength(4);
            expect(rooms[0]!.holes).toEqual([]);
            const [room] = Object.values(doc.rooms);
            expect(roomFacts(doc, room!.id)!.area).toBeCloseTo((8 - 0.365) * (4 - 0.365), 6);
        }
    });
    it('comes back when the wall stands again, and keeps the name of the larger room', () => {
        const {doc, id} = two();
        for (const r of Object.values(doc.rooms)) r.name = 'Zimmer';
        const step = (change: (d: HomeDoc) => void): HomeDoc => { const next = structuredClone(doc); change(next); reconcileRooms(next, doc); return next; };
        const one = step(d => setBase(d, id, {a: 1}));
        expect(Object.values(one.rooms).map(r => r.name)).toEqual(['Zimmer']);
        expect(Object.values(step(d => setBase(d, id, {a: 0})).rooms)).toHaveLength(2);
    });
    it('still ends at a lintel with the garden behind it, and has a floor below that', () => {
        const m = new HouseMaker(), ws = m.loop(m.ground, [[0, 0], [6, 0], [6, 4], [0, 4]]);
        ws[0]!.base = 2.2;
        const doc = m.done(), found = levelRooms(doc, m.ground);
        expect(found.rooms).toHaveLength(1);
        expect(found.exteriors).toHaveLength(1);
        const floor = new HouseBuilder().build(doc).parts.find(p => p.role === 'floor')!;
        expect(Math.min(...[...floor.mesh.positions].filter((_, i) => i % 3 === 2))).toBeCloseTo(-0.1825, 6);
    });
    it('is in nobody\'s window when it begins above it', () => {
        const m = new HouseMaker(), ws = m.loop(m.ground, [[0, 0], [6, 0], [6, 4], [0, 4]]), o = m.opening(ws[0]!, 'window', 3, {sill: 0.9, height: 1});
        const h = m.wall(m.ground, 3, 0, 3, 4, 0.1);
        expect(isCovered(m.done(), o)).toBe(false);
        const through = (more: Partial<Wall>): HomeDoc => ({...m.doc, walls: {...m.doc.walls, [h.id]: {...h, a: {x: 3, y: -0.5}, ...more}}});
        expect(isCovered(through({}), o)).toBe(true);
        expect(isCovered(through({base: 2}), o)).toBe(false);
    });
});

describe('the cheek of a bay over a lean-to', () => {
    const tan = Math.tan(48 * Math.PI / 180);
    it('finds the underside of the roof whose footprint ends at its face', () => {
        const doc = houses['bay']!(), w = doc.walls['cheek-l']!, line = roofLineAt(doc, w)!;
        expect(line.a).toBeCloseTo(0.5 + 0.01 * tan, 9);
        expect(line.b).toBeCloseTo(0.5 + 1.9 * tan, 9);
        expect(baseOnRoof(doc, w)).toEqual([0.5111, 2.6102]);
        // a wall far from any roof, and one that a roof cuts at its underside
        expect(baseOnRoof(doc, {...w, a: {x: 3.8, y: 2}, b: {x: 3.8, y: 7}})).toBeNull();
        expect(baseOnRoof(doc, {...w, a: {x: 1, y: 8.9}, b: {x: 1, y: 7.2}, toRoof: true})).toBeNull();
    });
    it('is a triangle, its passage gone, and the rooms are one', () => {
        const before = houses['bay']!(), doc = houses['cheeks']!(), up = doc.levels[1]!.id;
        expect(levelRooms(before, up).rooms.length).toBeGreaterThan(1);
        expect(levelRooms(doc, up).rooms).toHaveLength(1);
        expect(Object.values(doc.openings).filter(o => o.type === 'passage')).toEqual([]);
        const parts = new HouseBuilder().build(doc).parts.filter(p => p.ref.id === 'cheek-l');
        const s = solid(parts), e = doc.levels[1]!.elevation;
        // the lean-to was drawn 2.5 mm short of the wall's face: no sky through that slit
        expect(parts.some(p => p.key.endsWith(':seal'))).toBe(true);
        expect(s.open).toBeLessThan(2e-3);
        expect(s.low - e).toBeGreaterThan(0.5);
        expect(s.volume).toBeLessThan(1.89 * 2.11 / 2 * 0.075 + 1e-3);
    });
    it('looks outdoors over the roof and into the room on the other side', () => {
        const doc = houses['cheeks']!(), w = doc.walls['cheek-l']!;
        // from south to north: the lean-to in the west lies on its left
        expect([overRoof(doc, w, 'left'), overRoof(doc, w, 'right')]).toEqual([true, false]);
        expect(finishAt(doc, {kind: 'wall', id: w.id, part: 'left'})!.material).toBe('plaster');
        expect(finishAt(doc, {kind: 'wall', id: w.id, part: 'right'})!.material).toBe('paint');
    });
    it('is dashed on the plan where it is over the cut, and cut where it is not', () => {
        const doc = houses['cheeks']!(), {cut, over} = hangingPlan(outlinesOf(doc, doc.levels[1]!.id).get('cheek-l')!, 1.1);
        const y = 8.99 - (1.1 - 0.5111) / ((2.6102 - 0.5111) / 1.89);
        expect(Math.min(...cut[0]!.map(p => p.y))).toBeCloseTo(y, 3);
        expect(Math.max(...over[0]!.map(p => p.y))).toBeCloseTo(y, 3);
    });
    it('goes to Sweet Home 3D as a piece, not as a wall', () => {
        const doc = houses['cheeks']!(), l = doc.levels[1]!;
        expect(wallPieces(doc, l, roofCover(doc, l.id)).some(p => p.wall.id === 'cheek-l')).toBe(false);
    });
});

describe('the numbers', () => {
    const one = (more: Partial<Wall> = {}): {d: HomeDoc; w: Wall} => { const m = new HouseMaker(), w = m.wall(m.ground, 0, 0, 4, 0, 0.2, more); return {d: m.done(), w}; };
    it('are typed at the wall: one for a level edge, one per end for a slope', () => {
        const {d, w} = one(), of = (id: string) => measuresOf(d, {kind: 'wall', id: w.id}).find(m => m.id === id);
        expect(of('base')!.value).toBe(0);
        expect(of('base-b')).toBeUndefined();
        of('base')!.set(d, 1.2345);
        expect([w.base, w.baseB, of('base-b')!.value]).toEqual([1.2345, undefined, 1.2345]);
        of('base-b')!.set(d, 2);
        of('base')!.set(d, 0);
        expect([w.base, w.baseB]).toEqual([undefined, 2]);
        of('base-b')!.set(d, 0);
        expect('base' in w || 'baseB' in w).toBe(false);
    });
    it('are divided when the wall is, stay at their ends in a mirror and keep unequal walls apart', () => {
        const {d, w} = one({base: 1, baseB: 2}), [, id] = splitWall(d, w.id, 1)!;
        expect([w.base, w.baseB, d.walls[id]!.base, d.walls[id]!.baseB]).toEqual([1, 1.25, 1.25, 2]);
        expect(mergeCollinear(d, [w.id, id])).toBe(0);
        mirror(d, [{kind: 'wall', id: w.id}], 'x');
        expect([w.base, w.baseB]).toEqual([1, 1.25]);
        const e = one({base: 1}), [, k] = splitWall(e.d, e.w.id, 1)!;
        expect(e.d.walls[k]!.base).toBe(1);
        e.d.walls[k]!.base = 1.5;
        expect(mergeCollinear(e.d, [e.w.id, k])).toBe(0);
        e.d.walls[k]!.base = 1;
        expect(mergeCollinear(e.d, [e.w.id, k])).toBe(1);
        expect(e.w.base).toBe(1);
    });
    it('come back from a file, and a broken one costs nothing but itself', () => {
        const {d, w} = one({base: 1, baseB: 2}), back = readHome(JSON.parse(JSON.stringify(d)));
        expect(JSON.stringify(back)).toContain('"base":1,"baseB":2');
        const bad = readHome(JSON.parse(JSON.stringify({...d, walls: {[w.id]: {...w, base: 'x', baseB: -1}}})));
        expect(JSON.stringify(bad)).toContain(`"id":"${w.id}"`);
        expect(JSON.stringify(bad)).not.toContain('"base');
    });
    it('does nothing without a roof', () => {
        const {d, w} = one();
        expect(hangOnRoof(d, w.id)).toBe(false);
    });
    it('is understood and made by the assistant', () => {
        const store = new Store(houses['bay']!()), up = store.doc.levels[1]!.id;
        store.addReconciler(reconcileRooms);
        const b = new Bench(store.doc, up, new Refs(), (d, r) => store.derive(d, r)), name = b.refs.name('wall', 'cheek-l');
        expect(carryOut(b, [{op: 'set_wall', wall: name, base_on_roof: true}]).failed).toBe(0);
        expect(b.doc.walls['cheek-l']).toMatchObject({base: 0.5111, baseB: 2.6102});
        expect(tell(b.doc, b.refs, up)).toContain('hangs, lower edge 0.5111→2.6102');
        expect(carryOut(b, [{op: 'set_wall', wall: name, base: 1, base_to: 1}]).failed).toBe(0);
        expect(b.doc.walls['cheek-l']!.base).toBe(1);
        expect(b.doc.walls['cheek-l']!.baseB).toBeUndefined();
        expect(carryOut(b, [{op: 'set_wall', wall: name, base: 0}]).failed).toBe(0);
        expect(b.doc.walls['cheek-l']!.base).toBeUndefined();
    });
});

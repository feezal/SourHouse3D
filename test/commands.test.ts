import {describe, expect, test} from 'vitest';
import {produce} from 'immer';
import {emptyHome, newId} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, Item, Opening, Pt, Room, Stair, Wall} from '../src/model/types.ts';
import {area, dist, same} from '../src/geom/vec.ts';
import {findRooms, reconcileRooms} from '../src/geom/rooms.ts';
import * as c from '../src/model/commands/index.ts';

const L = (doc: HomeDoc, i = 0): Id => doc.levels[i]!.id;
const change = <T>(doc: HomeDoc, fn: (d: HomeDoc) => T): [HomeDoc, T] => {
    let r!: T;
    const next = produce(doc, d => {
        r = fn(d as HomeDoc);
    });
    return [next, r];
};
const house = (w = 10, h = 8, opts: c.BlockOptions = {}): HomeDoc => change(emptyHome(), d => c.addHouseBlock(d, {x: 0, y: 0, w, h}, opts))[0];
/** a wall by its middle */
const wallAt = (doc: HomeDoc, p: Pt, level = 0): Wall => Object.values(doc.walls).filter(w => w.levelId === L(doc, level))
    .toSorted((v, w) => dist(mid(v), p) - dist(mid(w), p))[0]!;
const mid = (w: Wall): Pt => ({x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2});
const opening = (wallId: Id, pos: number, more: Partial<Opening> = {}): Opening =>
    ({id: newId('opening'), wallId, kind: 'window', type: 'window', pos, width: 1, height: 1.2, sill: 0.9, ...more});
const item = (levelId: Id, x: number, y: number, more: Partial<Item> = {}): Item =>
    ({id: newId('item'), levelId, type: 'x', x, y, elevation: 0, rotation: 0, w: 1, d: 0.6, h: 1, ...more});
const world = (doc: HomeDoc, id: Id): Pt => {
    const o = doc.openings[id]!;
    return c.axisAt(doc.walls[o.wallId]!, o.pos).p;
};
const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
};
/** every wall is level or upright, every end meets another wall */
const sound = (doc: HomeDoc, level = 0) => {
    const walls = c.plainWalls(doc, L(doc, level));
    for (const w of walls) {
        expect(Math.min(Math.abs(w.a.x - w.b.x), Math.abs(w.a.y - w.b.y))).toBeLessThan(1e-9);
        expect(dist(w.a, w.b)).toBeGreaterThan(0.05);
        for (const p of [w.a, w.b]) {
            expect(walls.some(u => u.id !== w.id && (same(u.a, p) || same(u.b, p)
                || (p.x >= Math.min(u.a.x, u.b.x) - 0.01 && p.x <= Math.max(u.a.x, u.b.x) + 0.01 && p.y >= Math.min(u.a.y, u.b.y) - 0.01 && p.y <= Math.max(u.a.y, u.b.y) + 0.01)))).toBe(true);
        }
    }
};

describe('house block', () => {
    test('writes two storeys, eight walls and a roof on the outside', () => {
        const d = house();
        expect(d.levels.map(l => [l.name, l.elevation])).toEqual([[d.levels[0]!.name, 0], [d.levels[1]!.name, 2.75]]);
        expect(Object.keys(d.walls)).toHaveLength(8);
        const b = c.houseBounds(d, L(d))!;
        expect([b.minX, b.minY, b.maxX, b.maxY].map(v => Math.round(v * 1e4) / 1e4)).toEqual([0, 0, 10, 8]);
        expect(area(Object.values(d.roofs)[0]!.footprint)).toBeCloseTo(80);
        for (const w of Object.values(d.walls)) expect(c.outerSide(c.plainWalls(d, w.levelId), w)).toBe('left');
    });
    test('the eaves choose the storeys', () => {
        expect(c.shapeForHeight(2.6)).toEqual({full: 1, knee: null});
        expect(c.shapeForHeight(3.5)).toEqual({full: 1, knee: 0.75});
        expect(c.shapeForHeight(5.25)).toEqual({full: 2, knee: null});
        expect(c.shapeForHeight(6.25)).toEqual({full: 2, knee: 0.75});
    });
    test('leaves no stub in the corner when a block with thinner walls docks flush', () => {
        const [d, r] = change(house(10, 9), x => c.addHouseBlock(x, {x: 10, y: 0, w: 3.3, h: 5.7}, {knee: null, thickness: 0.24}));
        expect(r.walls).toHaveLength(3);
        for (const id of r.walls) expect(dist(d.walls[id]!.a, d.walls[id]!.b)).toBeGreaterThan(1);
        const areas = findRooms(Object.values(d.walls).filter(w => w.levelId === r.levels[0])).map(room => area(room.polygon)).toSorted((a, b) => a - b);
        expect(areas).toHaveLength(2);
        expect(areas[0]).toBeCloseTo(3.06 * 5.22, 2);
    });
    test('a second block shares the wall, builds nothing inside', () => {
        const [d, r] = change(house(), x => c.addHouseBlock(x, {x: 3, y: 8, w: 4, h: 2}, {knee: null}));
        expect(r.walls).toHaveLength(3);
        expect(r.shared).toHaveLength(1);
        sound(d);
        const [e, q] = change(house(), x => c.addHouseBlock(x, {x: 3, y: 6, w: 4, h: 4}, {knee: null}));
        expect(q.walls).toHaveLength(3);
        for (const id of q.walls) expect(mid(e.walls[id]!).y).toBeGreaterThan(7.6);
    });
});

describe('drawing', () => {
    test('a closed chain on its left faces', () => {
        const [d, r] = change(emptyHome(), x => c.addWallChain(x, L(x), [{x: 0, y: 0}, {x: 4, y: 0}, {x: 4, y: 3}, {x: 0, y: 3}, {x: 0, y: 0}], {line: 'left', thickness: 0.2}));
        expect(r.walls).toHaveLength(4);
        expect(d.walls[r.walls[0]!]!.a).toEqual({x: 0.1, y: 0.1});
    });
    test('rectangles side by side share a wall', () => {
        const d = change(emptyHome(), x => c.addRectangle(x, L(x), {x: 0, y: 0, w: 4, h: 3}))[0];
        const [e, r] = change(d, x => c.addRectangle(x, L(x), {x: 4.115, y: 0, w: 3, h: 3}));
        expect(r.walls).toHaveLength(3);
        expect(r.shared).toHaveLength(1);
        sound(e);
        const shorter = change(d, x => c.addRectangle(x, L(x), {x: 4.115, y: 1, w: 3, h: 4}))[0];
        // the part that sticks out beyond the shared wall is built
        expect(Object.keys(shorter.walls)).toHaveLength(8);
        sound(shorter);
    });
    test('an end at a face goes on to the axis; a crossed wall cuts the new one', () => {
        const [d, r] = change(house(), x => c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]));
        expect(d.walls[r.walls[0]!]!.a.y).toBeCloseTo(0.1825);
        const [e, q] = change(d, x => c.addWallChain(x, L(x), [{x: 0.365, y: 4}, {x: 9.635, y: 4}]));
        expect(q.walls).toHaveLength(2);
        sound(e);
    });
    test('split and merge are opposites', () => {
        const d = house(), w = wallAt(d, {x: 5, y: 0});
        const withDoor = change(d, x => void (x.openings.o = {...opening(w.id, 7), id: 'o'}))[0];
        const [e, ids] = change(withDoor, x => c.splitWall(x, w.id, 4)!);
        expect(e.openings.o).toMatchObject({wallId: ids[1], pos: 3});
        const [f, n] = change(e, x => c.mergeCollinear(x, ids));
        expect(n).toBe(1);
        expect(f.openings.o).toMatchObject({wallId: w.id, pos: 7});
        expect(f.walls[w.id]).toEqual(w);
    });
});

describe('moving a wall line', () => {
    test('a rectangle stays one, on every storey, with its roof', () => {
        const d = house(), east = wallAt(d, {x: 10, y: 4});
        const [e, r] = change(d, x => c.moveWallLine(x, [east.id], 1.5));
        expect(r).toMatchObject({delta: 1.5, clamped: false});
        for (const l of [0, 1]) {
            sound(e, l);
            expect(c.houseBounds(e, L(e, l))!.maxX).toBeCloseTo(11.5);
        }
        expect(Math.max(...Object.values(e.roofs)[0]!.footprint.map(p => p.x))).toBe(11.5);
        const f = change(d, x => c.moveWallLine(x, [east.id], 1.5, {scope: 'level'}))[0];
        expect(c.houseBounds(f, L(f, 1))!.maxX).toBeCloseTo(10);
    });
    test('walls of another thickness that are flush outside follow', () => {
        const d = change(house(), x => {
            for (const w of Object.values(x.walls)) if (w.levelId === L(x, 1)) c.setThickness(x, w.id, 0.24);
        })[0];
        expect(c.houseBounds(d, L(d, 1))!.maxX).toBeCloseTo(10);
        sound(d, 1);
        const e = change(d, x => c.moveWallLine(x, [wallAt(x, {x: 10, y: 4}).id], 1))[0];
        expect(c.houseBounds(e, L(e, 1))!.maxX).toBeCloseTo(11);
    });
    test('openings stay in the world when a moves, those in the moved wall go with it', () => {
        let d = house();
        const [north, west] = [wallAt(d, {x: 5, y: 0}), wallAt(d, {x: 0, y: 4})];
        const [o, p] = [opening(north.id, 3), opening(west.id, 2)];
        d = change(d, x => void Object.assign(x.openings, {[o.id]: o, [p.id]: p}))[0];
        const e = change(d, x => c.moveWallLine(x, [west.id], 1.25))[0];
        expect(dist(world(e, o.id), world(d, o.id))).toBeLessThan(1e-3);
        expect(world(e, p.id).x).toBeCloseTo(world(d, p.id).x - 1.25);
        expect(world(e, p.id).y).toBeCloseTo(world(d, p.id).y);
    });
    test('partitions and furniture follow; what stands elsewhere stays', () => {
        let d = change(house(), x => c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]))[0];
        const [at, off] = [item(L(d), 7, 0.665), item(L(d), 7, 4)];
        d = change(d, x => void Object.assign(x.items, {[at.id]: at, [off.id]: off}))[0];
        const e = change(d, x => c.moveWallLine(x, [wallAt(x, {x: 5, y: 0}).id], 1))[0];
        sound(e);
        expect(e.items[at.id]!.y).toBeCloseTo(-0.335);
        expect(e.items[off.id]!.y).toBe(4);
    });
    test('never through another wall', () => {
        const d = change(house(), x => c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]))[0];
        const [e, r] = change(d, x => c.moveWallLine(x, [wallAt(x, {x: 10, y: 4}).id], -9));
        expect(r.clamped).toBe(true);
        expect(r.delta).toBeCloseTo(-(9.8175 - 5 - 0.1825 - 0.0575 - 0.05));
        sound(e);
        const part = Object.values(d.walls).find(w => w.thickness === 0.115)!;
        for (const by of [20, -20]) sound(change(d, x => c.moveWallLine(x, [part.id], by))[0]);
    });
    test('an L stays an L', () => {
        const pts = [[0, 0], [10, 0], [10, 5], [5, 5], [5, 9], [0, 9]].map(([x, y]) => ({x: x!, y: y!}));
        const d = change(emptyHome(), x => c.addWallChain(x, L(x), pts, {closed: true, thickness: 0.3}))[0];
        for (const w of Object.values(d.walls)) for (const by of [-7, -1, 0.7, 3]) {
            const e = change(d, x => c.moveWallLine(x, [w.id], by))[0];
            sound(e);
            expect(Object.keys(e.walls).length).toBeGreaterThan(4);
            for (const [id, v] of Object.entries(e.walls)) {
                const o = d.walls[id]!;
                expect((v.b.x - v.a.x) * (o.b.x - o.a.x) + (v.b.y - v.a.y) * (o.b.y - o.a.y)).toBeGreaterThan(0);
            }
        }
    });
    test('pushed flush, the step of an L disappears, on every storey and in the roof', () => {
        const pts = [[0, 0], [10, 0], [10, 5], [5, 5], [5, 9], [0, 9]].map(([x, y]) => ({x: x!, y: y!}));
        const d = change(emptyHome(), x => {
            c.addWallChain(x, L(x), pts, {closed: true, thickness: 0.3, line: 'left'});
            c.addLevel(x, 'above');
            x.roofs.r = {
                id: 'r', levelId: L(x, 1), footprint: pts, edges: pts.map(() => ({type: 'slope', pitch: 30})), eave: 1, thickness: 0.2,
                overhang: 0.5, overhangGable: 0.3, covering: {material: 'x'},
            };
            x.dormers.d = {id: 'd', roofId: 'r', edge: 4, along: 2, setback: 1, width: 1, eave: 2, kind: 'shed', pitch: 10};
        })[0];
        const low = wallAt(d, {x: 7.5, y: 5});
        for (const by of [4, 3.97, 6]) {
            const [e, r] = change(d, x => c.moveWallLine(x, [low.id], by));
            expect(Math.abs(r.delta)).toBeCloseTo(4);
            sound(e);
            sound(e, 1);
            expect(c.plainWalls(e, L(e))).toHaveLength(5);
            expect(e.roofs.r!.footprint).toHaveLength(4);
            expect(area(e.roofs.r!.footprint)).toBeCloseTo(90);
            // the dormer at x = 3 above the old low edge is still there
            const a = e.roofs.r!.footprint[e.dormers.d!.edge]!;
            expect([a.x - e.dormers.d!.along, a.y]).toEqual([3, 9]);
        }
        expect(Object.keys(change(d, x => c.moveWallLine(x, [low.id], 3))[0].walls)).toHaveLength(12);
    });
    test('a slanted wall keeps its slant', () => {
        const pts = [[0, 0], [8, 0], [10, 6], [0, 6]].map(([x, y]) => ({x: x!, y: y!}));
        const d = change(emptyHome(), x => c.addWallChain(x, L(x), pts, {closed: true}))[0];
        const e = change(d, x => c.moveWallLine(x, [wallAt(x, {x: 5, y: 6}).id], 1.5))[0];
        expect(Object.values(e.walls).some(w => same(w.b, {x: 10.5, y: 7.5}))).toBe(true);
    });
    test('random plans survive random pulls, and undo restores them', () => {
        const rand = rng(7);
        for (let run = 0; run < 40; run++) {
            const s = new Store(house(8 + rand() * 6, 7 + rand() * 4));
            const rand0 = rand() * 2;
            s.update('x', x => void c.addWallChain(x, L(x), [{x: 3, y: 0.36}, {x: 3, y: 6.8}].map(p => ({x: p.x + rand0, y: p.y}))));
            s.update('y', x => void c.addWallChain(x, L(x), [{x: 0.36, y: 3 + rand()}, {x: 3 + rand0, y: 3}].map((p, _, q) => ({x: p.x, y: q[0]!.y}))));
            const start = s.doc;
            for (let k = 0; k < 6; k++) {
                const ids = Object.keys(s.doc.walls), id = ids[Math.floor(rand() * ids.length)]!;
                s.update('pull', x => void c.moveWallLine(x, [id], (rand() - 0.5) * 8));
                const [level, w] = [s.doc.levels.findIndex(l => l.id === s.doc.walls[id]!.levelId), s.doc.walls[id]!];
                if (level === 1) sound(s.doc, 1);
                expect(dist(w.a, w.b)).toBeGreaterThan(0.05);
            }
            while (s.undoLabel === 'pull') s.undo();
            expect(s.doc).toEqual(start);
        }
    });
});

describe('corners', () => {
    test('square: both walls move, right angles stay', () => {
        const d = house(), w = wallAt(d, {x: 5, y: 0});
        const [e, r] = change(d, x => c.moveCorner(x, {wallId: w.id, end: 'b'}, {x: 11, y: -1}));
        expect(r.p).toEqual({x: 11, y: -1});
        sound(e);
        sound(e, 1);
        expect(area(Object.values(e.roofs)[0]!.footprint)).toBeCloseTo((10 + 1.1825) * (8 + 1.1825), 2);
    });
    test('free: only the corner, on every storey', () => {
        const d = house(), w = wallAt(d, {x: 5, y: 0});
        const e = change(d, x => c.moveCorner(x, {wallId: w.id, end: 'b'}, {x: 11, y: -1}, {mode: 'free'}))[0];
        expect(Object.values(e.walls).filter(q => same(q.a, {x: 11, y: -1}) || same(q.b, {x: 11, y: -1}))).toHaveLength(4);
    });
});

describe('typed lengths', () => {
    test('inside, outside, axis', () => {
        const d = house(), w = wallAt(d, {x: 5, y: 0});
        expect(c.wallLength(d, w.id, 'inside')).toBeCloseTo(10 - 0.73);
        expect(c.wallLength(d, w.id, 'outside')).toBeCloseTo(10);
        for (const measure of ['inside', 'outside', 'axis'] as const) for (const anchor of ['a', 'b', undefined] as const) {
            const e = change(d, x => c.setWallLength(x, w.id, 7.3456, {measure, ...(anchor ? {anchor} : {})}))[0];
            expect(c.wallLength(e, w.id, measure)).toBeCloseTo(7.3456, 4);
            sound(e);
            if (anchor) expect(e.walls[w.id]![anchor]).toEqual(w[anchor]);
        }
    });
    test('a free end moves alone', () => {
        const [d, r] = change(emptyHome(), x => c.addWallChain(x, L(x), [{x: 0, y: 0}, {x: 3, y: 0}, {x: 3, y: 2}]));
        const e = change(d, x => c.setWallLength(x, r.walls[1]!, 4, {measure: 'axis'}))[0];
        expect(e.walls[r.walls[1]!]!.b).toEqual({x: 3, y: 4});
        const f = change(d, x => c.setWallLength(x, r.walls[0]!, 4, {measure: 'axis'}))[0];
        expect(f.walls[r.walls[0]!]).toMatchObject({a: {x: -1, y: 0}, b: {x: 3, y: 0}});
    });
    test('a partition gives way before the outer wall does', () => {
        const d = change(house(), x => {
            c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]);
            c.addWallChain(x, L(x), [{x: 0.365, y: 4}, {x: 5, y: 4}]);
        })[0];
        const w = wallAt(d, {x: 2.5, y: 4});
        const e = change(d, x => c.setWallLength(x, w.id, 4))[0];
        expect(c.wallLength(e, w.id)).toBeCloseTo(4, 4);
        expect(c.houseBounds(e, L(e))).toEqual(c.houseBounds(d, L(d)));
    });
    test('room sizes move the partition', () => {
        const d = change(house(), x => {
            c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]);
            const p = [[5.0575, 0.365], [9.635, 0.365], [9.635, 7.635], [5.0575, 7.635]].map(([a, b]) => ({x: a!, y: b!}));
            x.rooms.r = {id: 'r', levelId: L(x), name: '', auto: true, polygon: p, floor: {material: 'x'}, ceiling: {material: 'x'}} as Room;
        })[0];
        const e = change(d, x => c.setRoomSize(x, 'r', 'w', 4))[0];
        expect(wallAt(e, {x: 5, y: 4}).a.x).toBeCloseTo(9.635 - 4 - 0.0575);
        const f = change(d, x => c.setRoomSize(x, 'r', 'd', 8))[0];
        expect(c.houseBounds(f, L(f, 1))!.maxY).toBeCloseTo(8.73);
    });
});

describe('distances', () => {
    test('know where on the plan the neighbour is, however the wall was drawn', () => {
        for (const line of [[{x: 4, y: 0.365}, {x: 4, y: 7.635}], [{x: 4, y: 7.635}, {x: 4, y: 0.365}]]) {
            const [d, r] = change(house(), x => c.addWallChain(x, L(x), line));
            const id = Object.keys(d.walls).find(k => !(k in house().walls) && Math.abs(d.walls[k]!.a.x - 4) < 0.01 && Math.abs(d.walls[k]!.b.x - 4) < 0.01)!;
            expect(r).toBeDefined();
            const far = c.measuresOf(d, {kind: 'wall', id}).filter(m => m.distance);
            expect(far.toSorted((p, q) => p.away!.x - q.away!.x).map(m => [Math.round(m.away!.x), Math.round(m.value * 1e4) / 1e4])).toEqual([[-1, 3.5775], [1, 5.5775]]);
        }
    });
    test('a stair stands at a typed distance from the walls beside it; furniture is not asked', () => {
        const [d] = change(house(), x => {
            x.stairs.s = {id: 's', levelId: L(x), x: 3, y: 6, rotation: 0, preset: 'straight', width: 1, style: 'closed', railing: 'none', treads: {material: 'x'}, segments: [{type: 'flight', length: 3}]};
            const i = item(L(x), 1.6, 4);
            x.items[i.id] = i;
        });
        const of = (h: HomeDoc) => Object.fromEntries(c.measuresOf(h, {kind: 'stair', id: 's'}).filter(m => m.distance).map(m => [m.id, m.value]));
        expect(of(d)['dist-left']).toBeCloseTo(2.135);
        expect(of(d)['dist-front']).toBeCloseTo(1.635);
        const [e] = change(d, x => c.setDistance(x, {kind: 'stair', id: 's'}, 'left', 0.1));
        expect(e.stairs.s).toMatchObject({x: 0.965, y: 6});
        const [f] = change(e, x => c.setDistance(x, {kind: 'stair', id: 's'}, 'back', 0));
        expect(of(f)['dist-back']).toBeCloseTo(0);
        expect(f.stairs.s!.x).toBe(0.965);
    });
});

describe('storeys', () => {
    test('above: outside walls only, the roof goes up', () => {
        const d = change(house(10, 8, {knee: null}), x => c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]))[0];
        const [e, id] = change(d, x => c.addLevel(x, 'above'));
        expect(c.plainWalls(e, id)).toHaveLength(4);
        expect(Object.values(e.roofs)[0]!.levelId).toBe(id);
        const [f, ok] = change(e, x => c.removeLevel(x, id));
        expect(ok).toBe(true);
        expect(Object.values(f.roofs)[0]).toEqual(Object.values(d.roofs)[0]);
        expect(Object.keys(f.walls)).toHaveLength(5);
    });
    test('between two storeys, and a cellar', () => {
        const [d] = change(house(), x => c.addLevel(x, 'above', {of: L(x)}));
        expect(d.levels.map(l => l.elevation)).toEqual([0, 2.75, 5.5]);
        const [e] = change(d, x => c.addLevel(x, 'below'));
        expect(e.levels.map(l => l.elevation)).toEqual([-2.75, 0, 2.75, 5.5]);
        const [f] = change(e, x => c.setLevelHeight(x, L(x, 1), 3));
        expect(f.levels.map(l => l.elevation)).toEqual([-2.75, 0, 3.25, 6]);
        const [g] = change(f, x => c.removeLevel(x, L(x, 0)));
        expect(g.levels.map(l => l.elevation)).toEqual([0, 3.25, 6]);
    });
});

describe('the body of the house', () => {
    const cladding = {material: 'wood-cladding'}, plaster = {material: 'plaster'};
    /** 10 × 8 m, a porch in front of it and a garage beside it, each with a roof of its own */
    const annexes = (knee: number | null): HomeDoc => change(house(10, 8, {knee}), d => {
        for (const w of Object.values(d.walls)) w.finishLeft = plaster;
        const porch = c.addHouseBlock(d, {x: 4, y: 8, w: 2.6, h: 1.7}, {full: 1, knee: null, thickness: 0.24});
        c.addHouseBlock(d, {x: 10, y: 0, w: 3.3, h: 6}, {full: 1, knee: null, thickness: 0.24, roof: 'flat'});
        for (const id of porch.walls) d.walls[id]!.finishLeft = d.walls[id]!.finishRight = cladding;
        reconcileRooms(d, emptyHome());
    })[0];
    const closed = (doc: HomeDoc, id: Id) => {
        const walls = c.plainWalls(doc, id);
        expect(findRooms(walls)).toHaveLength(1);
        for (const w of walls) for (const p of [w.a, w.b]) expect(walls.filter(u => same(u.a, p) || same(u.b, p))).toHaveLength(2);
        return c.houseBounds(doc, id)!;
    };

    test('a cellar lies under the house, not under porch and garage, and is plain', () => {
        for (const knee of [0.75, null]) {
            const [d, id] = change(annexes(knee), x => c.addLevel(x, 'below'));
            const b = closed(d, id);
            for (const [v, to] of [[b.minX, 0], [b.minY, 0], [b.maxX, 10], [b.maxY, 8]] as const) expect(v).toBeCloseTo(to);
            expect(c.plainWalls(d, id)).toHaveLength(4);
            for (const w of c.plainWalls(d, id)) expect([w.finishLeft, w.finishRight]).toEqual([undefined, undefined]);
            // a second one below it is as big
            const [e, deeper] = change(d, x => c.addLevel(x, 'below'));
            expect(closed(e, deeper).maxX).toBeCloseTo(10);
        }
    });
    test('a storey above goes on with the facade of the house; the annexes keep their roofs', () => {
        const before = annexes(null), [d, id] = change(before, x => c.addLevel(x, 'above'));
        expect(closed(d, id).maxX).toBeCloseTo(10);
        for (const w of c.plainWalls(d, id)) expect([w.finishLeft, w.finishRight].filter(Boolean)).toEqual([plaster]);
        expect(Object.values(d.roofs).filter(r => r.levelId === id).map(r => Math.round(area(r.footprint)))).toEqual([80]);
        expect(Object.values(d.roofs).filter(r => r.levelId === L(d))).toHaveLength(2);
    });
    test('pulling up the roof of an annexe gives it a storey', () => {
        const d = annexes(null), garage = Object.values(d.roofs).find(r => Math.abs(area(r.footprint) - 3.3 * 6) < 0.5)!;
        const [e] = change(d, x => c.setEavesHeight(x, garage.id, 5.25)), top = e.roofs[garage.id]!.levelId;
        expect(top).toBe(L(e, 1));
        expect(c.houseBounds(e, top)!.maxX).toBeCloseTo(13.3);
    });
    test('without any roof everything is the house', () => {
        const [d, id] = change(change(annexes(null), x => void (x.roofs = {}))[0], x => c.addLevel(x, 'below'));
        expect(c.houseBounds(d, id)!.maxX).toBeCloseTo(13.3);
    });
});

describe('pulling the eaves', () => {
    const at = (doc: HomeDoc, h: number) => change(doc, x => c.setEavesHeight(x, Object.keys(x.roofs)[0]!, h));
    test('storeys come and go, the walls with them', () => {
        const d = house();
        for (const [h, levels, eave] of [[2.75 + 1.2, 2, 1.2], [5.2, 2, 2.5], [6.4, 3, 0.9], [2.4, 1, 2.5]] as const) {
            const [e] = at(d, h);
            expect(e.levels).toHaveLength(levels);
            const roof = Object.values(e.roofs)[0]!;
            expect(roof).toMatchObject({levelId: e.levels.at(-1)!.id, eave});
            expect(Object.keys(e.walls)).toHaveLength(levels * 4);
        }
        const back = at(at(d, 6.4)[0], 3.5)[0];
        expect(back.levels.map(l => [l.name, l.elevation])).toEqual(d.levels.map(l => [l.name, l.elevation]));
        expect(Object.values(back.roofs)).toEqual(Object.values(d.roofs).map(r => ({...r, levelId: back.levels[1]!.id})));
    });
    test('a storey with something in it stays', () => {
        const d = change(house(), x => void (x.items.i = {...item(L(x, 1), 3, 3), id: 'i'}))[0];
        const [e, r] = at(d, 2.5);
        expect(r.stoppedBy).toBe(1);
        expect(e.levels).toHaveLength(2);
        expect(Object.values(e.roofs)[0]!.eave).toBe(0.3);
    });
});

describe('roof forms', () => {
    test('switching goes there and back; the pitch survives', () => {
        const d = change(house(), x => c.setPitch(x, Object.keys(x.roofs)[0]!, 42))[0], id = Object.keys(d.roofs)[0]!;
        expect(c.roofKindOf(d.roofs[id]!)).toBe('gable');
        for (const kind of ['hip', 'halfhip', 'shed', 'mansard', 'flat'] as const) {
            const e = change(d, x => c.setRoofKind(x, id, kind))[0];
            expect(c.roofKindOf(e.roofs[id]!), kind).toBe(kind);
            if (kind === 'hip' || kind === 'halfhip') {
                const back = change(e, x => c.setRoofKind(x, id, 'gable'))[0].roofs[id]!;
                expect(back.edges).toEqual(d.roofs[id]!.edges);
                expect([back.mansard, back.flatTop]).toEqual([undefined, undefined]);
            }
        }
    });
    test('the ridge can be typed', () => {
        const d = house(), id = Object.keys(d.roofs)[0]!;
        const ridge = (x: HomeDoc) => c.measuresOf(x, {kind: 'roof', id}).find(m => m.id === 'ridge')!;
        expect(ridge(d).value).toBeCloseTo(0.75 + 4 * Math.tan((38 * Math.PI) / 180), 4);
        const e = change(d, x => ridge(d).set(x, 4.2))[0];
        expect(ridge(e).value).toBeCloseTo(4.2, 4);
    });
    test('rooms are found and their sizes typed through the store', () => {
        const s = new Store(house());
        s.addReconciler(reconcileRooms);
        s.update('p', x => void c.addWallChain(x, L(x), [{x: 5, y: 0.365}, {x: 5, y: 7.635}]));
        const rooms = () => Object.values(s.doc.rooms).filter(r => r.levelId === L(s.doc));
        expect(rooms()).toHaveLength(2);
        const id = rooms()[0]!.id;
        for (const m of ['width', 'depth']) for (const v of [3.2101, 6.5]) {
            s.update('w', x => c.measuresOf(s.doc, {kind: 'room', id}).find(q => q.id === m)!.set(x, v));
            expect(c.measuresOf(s.doc, {kind: 'room', id}).find(q => q.id === m)!.value).toBeCloseTo(v, 3);
        }
    });
});

describe('any thing', () => {
    test('a copy brings its windows; removing takes them', () => {
        const d0 = house(), w = wallAt(d0, {x: 5, y: 0}), o = opening(w.id, 3);
        const d = change(d0, x => void (x.openings[o.id] = o))[0];
        const [e, refs] = change(d, x => c.duplicate(x, [{kind: 'wall', id: w.id}]));
        expect(refs).toHaveLength(1);
        expect(c.openingsOf(e, refs[0]!.id)).toHaveLength(1);
        expect(change(e, x => c.remove(x, refs))[0]).toEqual(d);
        const [f, copy] = change(d, x => c.duplicate(x, [{kind: 'opening', id: o.id}]));
        expect(f.openings[copy[0]!.id]!.pos).toBeCloseTo(4.3);
    });
    test('mirroring twice and four quarter turns change nothing', () => {
        const d = change(house(), x => {
            const i = item(L(x), 3, 2, {rotation: 30});
            x.items[i.id] = i;
        })[0];
        const refs = [...Object.keys(d.walls).map(id => ({kind: 'wall' as const, id})), ...Object.keys(d.items).map(id => ({kind: 'item' as const, id})),
            ...Object.keys(d.roofs).map(id => ({kind: 'roof' as const, id}))];
        for (const axis of ['x', 'y'] as const) {
            const e = change(d, x => { c.mirror(x, refs, axis); c.mirror(x, refs, axis); })[0];
            expect(Object.values(e.items)[0]).toMatchObject({x: 3, y: 2, rotation: 30, mirrored: false});
            expect(e.walls).toEqual(d.walls);
        }
        const at = {x: 5, y: 4};
        const f = change(d, x => { for (let i = 0; i < 4; i++) c.turn(x, refs, 90, at); })[0];
        expect([f.walls, f.items]).toEqual([d.walls, d.items]);
    });
});

describe('measures', () => {
    const doc = change(house(), x => {
        const eg = L(x), part = c.addWallChain(x, eg, [{x: 5, y: 0.365}, {x: 5, y: 7.635}]).walls[0]!;
        const north = wallAt(x, {x: 5, y: 0}), slab = L(x, 1), roof = Object.keys(x.roofs)[0]!;
        for (const o of [opening(north.id, 2), opening(north.id, 7), opening(part, 3, {kind: 'door', sill: 0, height: 2})]) x.openings[o.id] = o;
        for (const i of [item(eg, 2, 0.7), item(eg, 3.6, 3, {rotation: 90}), item(eg, 7, 4, {rotation: 30})]) x.items[i.id] = i;
        x.dormers.d = {id: 'd', roofId: roof, edge: 0, along: 4, setback: 1, width: 2, eave: 2, kind: 'gable', pitch: 20};
        x.roofWindows.w = {id: 'w', roofId: roof, edge: 0, along: 7, sill: 1.2, width: 0.8, height: 1.2};
        x.stairs.s = {id: 's', levelId: eg, x: 8, y: 6, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 4}], width: 1, style: 'open', railing: 'none', treads: {material: 'x'}};
        x.zones.z = {id: 'z', levelId: eg, kind: 'deck', polygon: [{x: 0, y: 8}, {x: 5, y: 8}, {x: 5, y: 11}, {x: 0, y: 11}], finish: {material: 'x'}, height: 0};
        x.barriers.b = {id: 'b', levelId: slab, kind: 'fence', points: [{x: 20, y: 0}, {x: 25, y: 0}, {x: 25, y: 5}], height: 1, elevation: 0};
    })[0];
    const kinds = {wall: 'walls', opening: 'openings', item: 'items', roof: 'roofs', dormer: 'dormers', roofWindow: 'roofWindows', stair: 'stairs', zone: 'zones', barrier: 'barriers'} as const;

    test('what is typed is what is read, to 0.1 mm', () => {
        let n = 0;
        for (const [kind, rec] of Object.entries(kinds) as [keyof typeof kinds, (typeof kinds)[keyof typeof kinds]][]) for (const id of Object.keys(doc[rec])) {
            for (const m of c.measuresOf(doc, {kind, id})) {
                for (const by of m.unit === '' ? [1] : [0.1234, -0.0567, 0.3]) {
                    const value = Math.max(m.distance ? 0 : 0.02, m.value + by);
                    if (m.value + by < 0) continue;
                    const next = change(doc, d => m.set(d, value))[0];
                    const now = c.measuresOf(next, {kind, id}).find(q => q.id === m.id);
                    expect(now, `${kind} ${m.id}`).toBeDefined();
                    expect(Math.abs(now!.value - value), `${kind} ${m.id} ${m.value} → ${value}, got ${now!.value}`).toBeLessThan(1.01e-4);
                    n++;
                }
            }
        }
        expect(n).toBeGreaterThan(150);
    });
    test('a door measures to the corner and to the partition', () => {
        const [first, second] = Object.values(doc.openings).filter(o => o.kind === 'window') as [Opening, Opening];
        const read = (id: Id) => Object.fromEntries(c.measuresOf(doc, {kind: 'opening', id}).map(m => [m.id, m.value]));
        // the wall starts on the axis of the west wall, 0.1825 inside the outer face
        expect(read(first.id)['dist-a']).toBeCloseTo(2 - 0.5 - 0.1825);
        expect(read(first.id)['dist-b']).toBeCloseTo(5 - 0.0575 - 0.1825 - 2.5);
        expect(read(second.id)['dist-a']).toBeCloseTo(7 - 0.5 + 0.1825 - 5.0575);
    });
    test('the terrace at the wall follows it', () => {
        const e = change(doc, x => c.moveWallLine(x, [wallAt(x, {x: 5, y: 8}).id], 1))[0];
        expect(Math.min(...e.zones.z!.polygon.map(p => p.y))).toBe(9);
        expect(Math.max(...e.zones.z!.polygon.map(p => p.y))).toBe(11);
    });
});

describe('one wall alone (Alt)', () => {
    const only = (doc: HomeDoc, id: Id, delta: number) => change(doc, d => c.moveWallLine(d, [id], delta, {scope: 'walls'}))[0];
    const rooms = (doc: HomeDoc, level = 0) => findRooms(c.plainWalls(doc, L(doc, level))).length;
    /** a partition from north to south, and both outer walls cut where it meets them */
    const divided = (): HomeDoc => change(house(), d => {
        const north = wallAt(d, {x: 5, y: 0}).id, south = wallAt(d, {x: 5, y: 8}).id;
        const id = newId('wall'), at = (w: Wall) => ({x: 5, y: w.a.y});
        d.walls[id] = {id, levelId: L(d), a: at(d.walls[north]!), b: at(d.walls[south]!), thickness: 0.115};
        for (const w of [north, south]) c.splitWall(d, w, Math.abs(d.walls[w]!.a.x - 5));
    })[0];
    test('keeps the corners closed; the storey above and the roof stay', () => {
        const d = house(), east = wallAt(d, {x: 10, y: 4}), next = only(d, east.id, 0.6);
        expect(rooms(next)).toBe(1);
        sound(next);
        expect(Math.max(...c.plainWalls(next, L(d)).flatMap(w => [w.a.x, w.b.x]))).toBeCloseTo(east.a.x + 0.6, 6);
        expect(c.plainWalls(next, L(d, 1))).toEqual(c.plainWalls(d, L(d, 1)));
        expect(next.roofs).toEqual(d.roofs);
    });
    test('leaves the rest of its line, outwards and inwards, with the corner between them closed', () => {
        const d = divided();
        expect(rooms(d)).toBe(2);
        const west = wallAt(d, {x: 2.5, y: 0}), east = wallAt(d, {x: 7.5, y: 0});
        for (const delta of [0.5, -0.5]) {
            const next = only(d, west.id, delta);
            expect(rooms(next)).toBe(2);
            sound(next);
            expect(next.walls[east.id]).toEqual(d.walls[east.id]);
            expect(Math.abs(next.walls[west.id]!.a.y - west.a.y)).toBeCloseTo(0.5, 6);
        }
    });
    test('every scope leaves as many rooms as there were', () => {
        const d = divided();
        for (const w of c.plainWalls(d, L(d))) for (const scope of ['house', 'level', 'walls'] as const) for (const delta of [0.4, -0.4]) {
            const next = change(d, x => c.moveWallLine(x, [w.id], delta, {scope}))[0];
            expect([scope, delta, rooms(next), rooms(next, 1)]).toEqual([scope, delta, 2, 1]);
            sound(next);
        }
    });
});

describe('a stair beside a wall that moves', () => {
    const doc = house(), east = wallAt(doc, {x: 10, y: 4}), west = wallAt(doc, {x: 0, y: 4});
    const face = east.a.x - east.thickness / 2, start = west.a.x + west.thickness / 2;
    const stair = (x: number, more: Partial<Stair> = {}): Stair => ({
        id: 'stair', levelId: L(doc), x, y: 6, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 3.5}], width: 1, style: 'closed',
        railing: 'both', treads: {material: 'parquet'}, ...more,
    });
    const moved = (s: Stair, by: number, wall = east, extra: (d: HomeDoc) => void = () => {}): number => {
        const d = change(doc, x => { x.stairs[s.id] = s; extra(x); })[0], n = wall.a.y < wall.b.y ? 1 : -1;
        const e = change(d, x => c.moveWallLine(x, [wall.id], by * n))[0];
        expect(e.walls[wall.id]!.a.x - wall.a.x).toBeCloseTo(by, 4);
        return e.stairs[s.id]!.x - s.x;
    };
    test('follows when it touches the wall, both ways', () => {
        expect(moved(stair(face - 0.5), 1.5)).toBeCloseTo(1.5, 4);
        expect(moved(stair(face - 0.5), -1)).toBeCloseTo(-1, 4);
        expect(moved(stair(start + 0.5), -1.2, west)).toBeCloseTo(-1.2, 4);
    });
    test('stays when it stands free, is locked or is at another wall', () => {
        expect(moved(stair(face - 0.5 - 0.63), 1.5)).toBe(0);
        expect(moved(stair(face - 0.5, {locked: true}), 1.5)).toBe(0);
        expect(moved(stair(start + 0.5), 1.5)).toBe(0);
    });
    test('stays between two walls with the one that does not move', () => {
        const x = face - 1 - 0.0575;
        const partition = (d: HomeDoc) => void (d.walls['p'] = {...c.plainWalls(d, L(d))[0]!, id: 'p', thickness: 0.115, a: {x, y: east.a.y}, b: {x, y: east.b.y}});
        expect(moved(stair(face - 0.5), 1.5, east, partition)).toBe(0);
    });
});

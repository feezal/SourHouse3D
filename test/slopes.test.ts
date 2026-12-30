// Ramps and drives: one even plane, sides down to the ground, and everything that stands on or beside them.
import {strFromU8, unzipSync} from 'fflate';
import {produce} from 'immer';
import {describe, expect, test} from 'vitest';
import {houses} from '../dev/houses.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import type {Part} from '../src/build/types.ts';
import {plugOf, portOf} from '../src/catalog/charging.ts';
import {itemType} from '../src/catalog/index.ts';
import {loadCars} from '../src/catalog/sets/vehicles.ts';
import {groundHoles, slopeAt, standingHeight, ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {roofPreset} from '../src/geom/roof.ts';
import {levelRooms, reconcileRooms} from '../src/geom/rooms.ts';
import {isSloped, riseOf, slopeFrame, zoneArea} from '../src/geom/slope.ts';
import {area, rad} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {readHome} from '../src/io/validate.ts';
import {addHouseBlock, besideEnd, followSlopes, measuresOf, mirror, roofAsRamp, roofToRamp, setSloped, slopeFor, turn, turnSlope} from '../src/model/commands/index.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Pt, Zone, ZoneSlope} from '../src/model/types.ts';
import {washPaper} from '../src/plan2d/palette.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {Ground} from '../src/view3d/ground.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const G = emptyHome().site.groundElevation;
type Ramp = Zone & {slope: ZoneSlope};
/** 3 × 10 m, up to the top of the plan */
function ramp(d: HomeDoc, id: string, height: number, high: number, polygon = rect(0, 0, 3, 10), slope: Partial<ZoneSlope> = {}, more: Partial<Zone> = {}): Ramp {
    return d.zones[id] = {id, levelId: d.levels[0]!.id, kind: 'paving', polygon, finish: {...ZONE_DEFAULTS.paving.finish}, height, slope: {rotation: 0, high, ...slope}, ...more} as Ramp;
}
const flat = (d: HomeDoc, id: string, polygon: Pt[], height: number, more: Partial<Zone> = {}): void => {
    d.zones[id] = {id, levelId: d.levels[0]!.id, kind: 'paving', polygon, finish: {...ZONE_DEFAULTS.paving.finish}, height, ...more};
};
const build = (d: HomeDoc): Part[] => new HouseBuilder().build(d).parts;
const of = (d: HomeDoc, id: string): Part[] => build(d).filter(p => p.ref.id === id);
type V = [number, number, number];
const triangles = (parts: readonly Part[]): [V, V, V][] => parts.flatMap(({mesh: m}) => Array.from({length: m.indices.length / 3}, (_, i) =>
    [0, 1, 2].map(k => { const v = m.indices[i * 3 + k]! * 3; return [m.positions[v]!, m.positions[v + 1]!, m.positions[v + 2]!]; }) as [V, V, V]));
const normal = ([p, q, r]: [V, V, V]): V => {
    const u = q.map((v, i) => v - p[i]!), v = r.map((x, i) => x - p[i]!);
    return [(u[1]! * v[2]! - u[2]! * v[1]!) / 2, (u[2]! * v[0]! - u[0]! * v[2]!) / 2, (u[0]! * v[1]! - u[1]! * v[0]!) / 2];
};
/** The edges only one triangle has: a solid that is open below has them only at its foot. */
function rims(parts: readonly Part[]): [V, V][] {
    const key = (p: V): string => p.map(v => Math.round(v * 1e4)).join(), seen = new Map<string, [V, V]>();
    for (const t of triangles(parts)) for (let i = 0; i < 3; i++) {
        const a = t[i]!, b = t[(i + 1) % 3]!;
        if (!seen.delete(`${key(b)} ${key(a)}`)) seen.set(`${key(a)} ${key(b)}`, [a, b]);
    }
    return [...seen.values()];
}
const lies = (d: HomeDoc, id: string, x: number, y: number): number => {
    const z = d.zones[id] as Ramp, f = slopeFrame(z), t = -y;
    return G + z.height + ((z.slope.high - z.height) * (t - f.from)) / f.length;
};

describe('the plane', () => {
    test('rises evenly from its lower to its upper end, in per cent and degrees', () => {
        const d = emptyHome(), z = ramp(d, 'r', 0.1, 1.1), level = d.levels[0]!.id;
        expect(riseOf(z).percent).toBeCloseTo(10, 6);
        expect(riseOf(z).degrees).toBeCloseTo(5.711, 3);
        for (const [y, h] of [[9.99, 0.101], [5, 0.6], [0.01, 1.099]] as const) expect(standingHeight(d, level, {x: 1, y})).toBeCloseTo(G + h, 6);
        expect(zoneArea(z)).toBeCloseTo(30 * Math.hypot(1, 0.1), 6);
    });
    test('has a cross fall in the same plane', () => {
        const d = emptyHome(), level = d.levels[0]!.id;
        ramp(d, 'r', 0, 1, undefined, {cross: 2});
        expect(standingHeight(d, level, {x: 1.5, y: 5})).toBeCloseTo(G + 0.5, 6);
        expect(standingHeight(d, level, {x: 2.5, y: 5})).toBeCloseTo(G + 0.48, 6);
        expect(standingHeight(d, level, {x: 0.5, y: 5})).toBeCloseTo(G + 0.52, 6);
    });
    test('goes along when it is turned, and changes its cross fall when it is mirrored', () => {
        const d = emptyHome(), level = d.levels[0]!.id;
        ramp(d, 'r', 0, 1, undefined, {cross: 2});
        const h = standingHeight(d, level, {x: 2.5, y: 2});
        turn(d, [{kind: 'zone', id: 'r'}], 90);
        // about the middle (1.5, 5), clockwise
        expect(standingHeight(d, level, {x: 1.5 + 3, y: 5 + 1})).toBeCloseTo(h, 5);
        const e = emptyHome();
        ramp(e, 'r', 0, 1, undefined, {cross: 2});
        mirror(e, [{kind: 'zone', id: 'r'}], 'x');
        expect(standingHeight(e, e.levels[0]!.id, {x: 0.5, y: 2})).toBeCloseTo(h, 5);
        const f = emptyHome();
        ramp(f, 'r', 0, 1, undefined, {cross: 2});
        mirror(f, [{kind: 'zone', id: 'r'}], 'y');
        expect(standingHeight(f, f.levels[0]!.id, {x: 2.5, y: 8})).toBeCloseTo(h, 5);
    });
    test('water lies level', () => {
        const d = emptyHome();
        expect(isSloped({...ramp(d, 'r', 0, 1), kind: 'pool'})).toBe(false);
    });
});

describe('the solid', () => {
    const watertight = (d: HomeDoc, id: string): [V, V][] => {
        const parts = of(d, id).filter(p => ['surface', 'sides', 'border'].includes(p.ref.part!));
        for (const p of parts) for (let i = 0; i < p.mesh.indices.length; i += 3) {
            const n = normal(triangles([{...p, mesh: {...p.mesh, indices: p.mesh.indices.slice(i, i + 3)}}])[0]!), k = p.mesh.indices[i]! * 3;
            expect(Math.hypot(...n)).toBeGreaterThan(1e-9);
            expect(n[0] * p.mesh.normals[k]! + n[1] * p.mesh.normals[k + 1]! + n[2] * p.mesh.normals[k + 2]!).toBeGreaterThan(0);
        }
        return rims(parts);
    };
    test('over the ground it is closed down to its foot', () => {
        const d = emptyHome();
        ramp(d, 'r', 0.2, 1.2);
        const open = watertight(d, 'r');
        expect(open.length).toBeGreaterThan(0);
        for (const e of open) for (const p of e) expect(p[1]).toBeCloseTo(G - 0.06, 4);
        const top = of(d, 'r').find(p => p.ref.part === 'surface')!;
        for (const t of triangles([top])) for (const [x, y, z] of t) expect(y).toBeCloseTo(lies(d, 'r', x, z), 5);
        expect(top.mesh.normals[1]!).toBeCloseTo(1 / Math.hypot(1, 0.1), 5);
    });
    test('in the ground it has walls up to the lawn, which is dug away over it', () => {
        const d = emptyHome();
        ramp(d, 'r', -2.4, 0);
        // what is open is the head of the wall around the cut, a hair over the lawn
        for (const e of watertight(d, 'r')) for (const p of e) expect(Math.abs(p[1] - G - 0.0015)).toBeLessThan(0.0016);
        const sides = of(d, 'r').find(p => p.ref.part === 'sides')!;
        // seen from the ramp: the wall at x = 0 looks to the right
        const left = triangles([sides]).filter(t => t.every(p => Math.abs(p[0]) < 1e-6)), n = left.map(normal).reduce((s, v) => s + v[0], 0);
        expect(n).toBeCloseTo((10 * 2.4) / 2 + 10 * 0.003, 3);
        expect(groundHoles(d).reduce((s, r) => s + area(r), 0)).toBeCloseTo(30, 3);
    });
    test('that comes out of the ground changes from the one to the other at the same line', () => {
        const d = emptyHome();
        ramp(d, 'r', -1, 1);
        const open = watertight(d, 'r');
        for (const e of open) {
            const ys = e.map(p => p[1] - G);
            // the edge of the cut, the foot of the sides, or the 6 cm between them where they meet
            expect(ys.every(y => Math.abs(y - 0.0015) < 0.0016 || Math.abs(y + 0.06) < 1e-4)).toBe(true);
        }
        // the lawn stays where the ramp is over it
        const dug = groundHoles(d).reduce((s, r) => s + area(r), 0);
        expect(dug).toBeGreaterThan(15);
        expect(dug).toBeLessThan(15.5);
    });
    test('with a kerb, whatever the outline', () => {
        const d = emptyHome();
        ramp(d, 'r', -0.5, 0.8, [{x: 0, y: 0}, {x: 4, y: 1}, {x: 5, y: 9}, {x: 1, y: 8}], {rotation: 20, cross: 3}, {border: {width: 0.1, height: 0.05, finish: {material: 'concrete'}}});
        for (const e of watertight(d, 'r')) for (const p of e) expect(p[1]).toBeLessThan(lies(d, 'r', p[0], p[2]) + 2);
        expect(of(d, 'r').map(p => p.ref.part)).toEqual(['surface', 'border', 'sides']);
    });
    test('beside a sunken yard neither has a wall in the way', () => {
        const d = emptyHome();
        ramp(d, 'r', -2, 0);
        flat(d, 'yard', rect(0, 10, 3, 4), -2);
        const between = (id: string): number => triangles(of(d, id)).filter(t => t.every(p => Math.abs(p[2] - 10) < 1e-6)).reduce((s, t) => s + Math.hypot(...normal(t)), 0);
        expect(between('r')).toBeLessThan(1e-6);
        expect(between('yard')).toBeLessThan(1e-6);
        const alone = {...d, zones: {yard: d.zones['yard']!}};
        expect(triangles(of(alone, 'yard')).filter(t => t.every(p => Math.abs(p[2] - 10) < 1e-6)).length).toBeGreaterThan(0);
    });
    test('before a garage in the cellar it leaves the door free', () => {
        const d = emptyHome();
        d.levels.unshift(newLevel('KG', -2.75));
        for (const l of d.levels) rect(0, -8, 6, 8).forEach((a, i, c) => { const id = `${l.id}${i}`; d.walls[id] = {id, levelId: l.id, a, b: c[(i + 1) % 4]!, thickness: 0.3} as HomeDoc['walls'][string]; });
        reconcileRooms(d, emptyHome());
        const ground = d.levels[1]!.id;
        ramp(d, 'r', -2.6, 0, rect(1, 0.15, 3, 12), {rotation: 180}, {levelId: ground});
        const wall = triangles(of(d, 'r')).filter(t => t.every(p => Math.abs(p[2] - 0.15) < 1e-6));
        expect(wall).toEqual([]);
        // without a cellar there is earth
        const bare = {...d, levels: [d.levels[1]!]};
        expect(triangles(of(bare, 'r')).filter(t => t.every(p => Math.abs(p[2] - 0.15) < 1e-6)).length).toBeGreaterThan(0);
    });
});

describe('what is typed is kept', () => {
    const set = (d: HomeDoc, id: string, v: number): void => measuresOf(d, {kind: 'zone', id: 'r'}).find(m => m.id === id)!.set(d, v);
    const get = (d: HomeDoc, id: string): number => measuresOf(d, {kind: 'zone', id: 'r'}).find(m => m.id === id)!.value;
    test('heights: the rise follows', () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 1);
        set(d, 'high', 1.5);
        expect([get(d, 'height'), get(d, 'high'), get(d, 'run')]).toEqual([0, 1.5, 10]);
        expect(get(d, 'rise')).toBeCloseTo(15);
        // the lower end above the upper one: it turns round
        set(d, 'height', 2);
        expect([get(d, 'height'), get(d, 'high')]).toEqual([1.5, 2]);
        expect((d.zones['r'] as Ramp).slope.rotation).toBe(180);
        expect(standingHeight(d, d.levels[0]!.id, {x: 1, y: 9.999})).toBeCloseTo(G + 2, 3);
    });
    test('rise: it gets longer or shorter between the same heights', () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 1);
        set(d, 'rise', 20);
        expect(get(d, 'run')).toBeCloseTo(5, 4);
        expect([get(d, 'height'), get(d, 'high')]).toEqual([0, 1]);
        // the lower end stayed
        expect(Math.max(...d.zones['r']!.polygon.map(p => p.y))).toBe(10);
        set(d, 'pitch', 45);
        expect(get(d, 'run')).toBeCloseTo(1, 4);
        set(d, 'run', 4);
        expect(get(d, 'rise')).toBeCloseTo(25, 4);
    });
    test('the end at the house stays', () => {
        const d = emptyHome();
        addHouseBlock(d, {x: -2, y: -9, w: 8, h: 9}, {full: 1, knee: null});
        reconcileRooms(d, emptyHome());
        ramp(d, 'r', 0, 1);
        set(d, 'run', 6);
        expect(Math.min(...d.zones['r']!.polygon.map(p => p.y))).toBe(0);
    });
});

describe('beside and on it', () => {
    test('its ends find the sill of a door, another area, the ground', () => {
        const d = emptyHome();
        addHouseBlock(d, {x: -2, y: -9, w: 8, h: 9}, {full: 1, knee: null});
        reconcileRooms(d, emptyHome());
        const south = Object.values(d.walls).find(w => Math.abs(w.a.y - w.b.y) < 1e-6 && Math.abs(w.a.y) < 0.5)!, l = Math.abs(south.b.x - south.a.x);
        d.openings['gate'] = {id: 'gate', wallId: south.id, pos: l / 2, kind: 'door', type: 'door-garage', width: 2.5, height: 2.1, sill: 0};
        const level = d.levels[0]!.id, x = (south.a.x + south.b.x) / 2;
        expect(besideEnd(d, level, {x, y: 0}, {x: 0, y: -1})).toMatchObject({what: 'door', elevation: 0});
        expect(besideEnd(d, level, {x, y: 10}, {x: 0, y: 1})).toMatchObject({what: 'ground', elevation: G});
        flat(d, 'street', rect(-20, 10, 40, 5), 0.3);
        expect(besideEnd(d, level, {x, y: 10}, {x: 0, y: 1})).toMatchObject({what: 'area', elevation: G + 0.3});
        flat(d, 'r', rect(x - 1.25, 0, 2.5, 10), 0.02);
        setSloped(d, 'r', true);
        const z = d.zones['r'] as Ramp;
        // from the door (at the floor) up to the street, which lies higher here
        expect([z.height, z.slope.high, z.slope.rotation]).toEqual([expect.closeTo(-G, 4), 0.3, 180]);
        turnSlope(d, 'r', 180);
        expect(z.slope.rotation).toBe(0);
        setSloped(d, 'r', false);
        expect(d.zones['r']!.slope).toBeUndefined();
    });
    const put = (d: HomeDoc, id: string, type: string, x: number, y: number): void => {
        const level = d.levels[0]!.id;
        d.items[id] = {id, levelId: level, type, x, y, rotation: 0, elevation: standingHeight(d, level, {x, y}), ...itemType(type)!.size};
    };
    test('what has wheels leans with it, a plant stands upright', () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 2);
        put(d, 'car', 'bicycle', 1.5, 5);
        put(d, 'bin', 'shrub', 1.5, 8);
        const spread = (id: string): number => {
            // how much higher its front half lies than its rear half, over its length
            const ps = of(d, id).flatMap(p => [...Array(p.mesh.positions.length / 3).keys()].map(i => [p.mesh.positions[i * 3 + 1]!, p.mesh.positions[i * 3 + 2]!]));
            const low = (a: number, b: number): number => Math.min(...ps.filter(([, z]) => z! >= a && z! <= b).map(([y]) => y!)), zs = ps.map(p => p[1]!), z0 = Math.min(...zs), z1 = Math.max(...zs);
            return low(z0, z0 + (z1 - z0) / 2) - low(z0 + (z1 - z0) / 2, z1);
        };
        expect(Math.abs(spread('car'))).toBeGreaterThan(0.1);
        // the same shape as beside the ramp
        const mesh = of(d, 'bin').map(p => p.mesh), there = structuredClone(d);
        Object.assign(there.items['bin']!, {x: 9, elevation: G});
        expect(of(there, 'bin').map(p => p.mesh)).toEqual(mesh);
    });
    test('what stands on it goes up and down with it', () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 1);
        put(d, 'lamp', 'bicycle', 1.5, 5);
        const next = produce(d, x => { x.zones['r']!.slope!.high = 2; followSlopes(x, d); });
        expect(next.items['lamp']!.elevation).toBeCloseTo(G + 1, 4);
        const level = produce(d, x => { delete x.zones['r']!.slope; followSlopes(x, d); });
        expect(level.items['lamp']!.elevation).toBeCloseTo(G, 4);
        const moved = produce(d, x => { x.zones['r']!.slope!.high = 2; x.items['lamp']!.x = 1; followSlopes(x, d); });
        expect(moved.items['lamp']!.elevation).toBe(d.items['lamp']!.elevation);
    });
    test('a railing follows it when it is told to, with upright posts', () => {
        const d = emptyHome(), level = d.levels[0]!.id;
        ramp(d, 'r', 0, 1);
        d.barriers['b'] = {id: 'b', levelId: level, kind: 'railing', points: [{x: 0.1, y: 13}, {x: 0.1, y: -3}], height: 1, elevation: G};
        const heights = (): Map<number, number> => {
            const top = new Map<number, number>();
            for (const p of of(d, 'b')) for (let i = 0; i < p.mesh.positions.length; i += 3) { const z = Math.round(p.mesh.positions[i + 2]! * 2) / 2; top.set(z, Math.max(top.get(z) ?? -9, p.mesh.positions[i + 1]!)); }
            return top;
        };
        const before = heights();
        expect(Math.max(...before.values()) - Math.min(...before.values())).toBeLessThan(0.1);
        d.barriers['b']!.follows = true;
        const after = heights(), whole = [...before.values()][0]!;
        expect(after.get(13)!).toBeCloseTo(whole, 1);
        // it goes up to the end of the ramp, and stands on the ground beyond it
        expect(after.get(0)!).toBeCloseTo(whole + 1, 1);
        expect(after.get(-3)!).toBeCloseTo(whole, 1);
        for (const p of of(d, 'b')) for (let i = 0; i < p.mesh.normals.length; i += 3) expect(Math.hypot(p.mesh.normals[i]!, p.mesh.normals[i + 1]!, p.mesh.normals[i + 2]!)).toBeCloseTo(1, 4);
    });
    test('the plan shows its arrow and its rise', () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 1.25);
        const s = planScene(d, d.levels[0]!.id, {floors: true, dimensions: false, furniture: true, roof: false, below: true, wash: washPaper});
        expect(s.texts.find(x => x.key === 'ramp:r')!.lines[0]!.text).toMatch(/^12[.,]5 %$/);
    });
});

test('one walks from the street into the cellar garage, and into the one beside the house', () => {
    const d = houses['drives']!(), level = d.levels[1]!.id, street = d.site.groundElevation + 0.02;
    for (const [id, x, y, rotation] of [['down', 0.75, 8.1825, 180], ['up', 9.75, 7.62, 0]] as const) {
        const {beside: _, ...z} = slopeFor(d, level, rect(x, y, 2.5, 20 - y), rotation);
        d.zones[id] = {id, levelId: level, kind: 'paving', finish: {material: 'paving-slabs'}, ...z};
    }
    const ground = new Ground(d, build(d));
    for (const [id, x, end, floor] of [['down', 2, 6, -2.75], ['up', 11, 6, 0]] as const) {
        let y = street;
        for (let z = 21; z > end; z -= 0.05) {
            y = ground.at(x, z, y)?.y ?? NaN;
            if (z < 19.9 && z > 8.6) expect(y).toBeCloseTo(d.site.groundElevation + d.zones[id]!.height + (d.zones[id]!.slope!.high - d.zones[id]!.height) * (id === 'down' ? (z - 8.1825) / 11.8175 : (20 - z) / 12.38), 2);
        }
        expect(y).toBeCloseTo(floor, 2);
        for (let z = end; z < 21; z += 0.05) y = ground.at(x, z, y)?.y ?? NaN;
        expect(y).toBeCloseTo(street, 2);
    }
});
test('the assistant draws one with a field more, and reads its heights', () => {
    const store = new Store(emptyHome()), refs = new Refs(), b = new Bench(store.doc, store.doc.levels[0]!.id, refs, (d, r) => store.derive(d, r));
    const {lines} = carryOut(b, [{op: 'ground', kind: 'paving', points: [[0, 0], [3, 0], [3, 10], [0, 10]], height: 0, high: 0.8, up: 'top'}, {op: 'fence', kind: 'railing', points: [[0, 0], [0, 10]]}]);
    expect(lines[0]).toContain('ramp from 0 up to 0.8');
    const z = Object.values(b.doc.zones)[0] as Ramp;
    expect(Object.values(b.doc.barriers)[0]!.follows).toBe(true);
    expect([z.height, z.slope]).toEqual([0, {rotation: 0, high: 0.8}]);
    expect(tell(b.doc, refs)).toContain('ramp from 0 up to 0.8 towards top, 8 %');
});

describe('a flat roof that was drawn for a drive', () => {
    const RISE = 19.09 * Math.tan(rad(6.869));
    const drive = (): HomeDoc => {
        const d = emptyHome('t');
        addHouseBlock(d, {x: 0, y: 0, w: 8, h: 10}, {full: 1, knee: 0.75});
        const levelId = d.levels[0]!.id, footprint = rect(-2.4, -5, 2.4, 19.09);
        d.roofs['drive'] = {id: 'drive', levelId, footprint, eave: 0, thickness: 0.05, overhang: 0, overhangGable: 0, covering: {material: 'asphalt', color: '#5a5a5b'}, lining: {material: 'asphalt'}, gutters: false, ...roofPreset('shed', footprint, {eaveEdge: 2, pitch: 6.869})};
        for (let i = 0; i < 24; i++) flat(d, `soil${i}`, rect(-2.4, 14.09 - ((i + 1) * 19.09) / 24, 2.4, 19.09 / 24), ((i + 0.5) / 24) * RISE, {kind: 'soil', finish: {material: 'soil'}});
        reconcileRooms(d, emptyHome());
        return d;
    };
    test('becomes one ramp of the same plane, and only the steps under it go', () => {
        const d = drive(), top = (x: number, y: number): number => (14.09 - y) * Math.tan(rad(6.869));
        flat(d, 'bed', rect(-2.2, 2, 1, 1), 0.3, {kind: 'soil', finish: {material: 'soil'}, name: 'Beet'});
        flat(d, 'beside', rect(-5, 2, 2, 2), 0.3, {kind: 'soil', finish: {material: 'soil'}});
        flat(d, 'half', rect(-3.4, 5, 2, 0.5), 0.3, {kind: 'soil', finish: {material: 'soil'}});
        flat(d, 'lawn', rect(-20, -20, 40, 40), 0, {kind: 'lawn', finish: {material: 'grass'}});
        const made = roofAsRamp(d, 'drive')!;
        expect(made.soil.toSorted()).toEqual(Array.from({length: 24}, (_, i) => `soil${i}`).toSorted());
        const [id, ...more] = roofToRamp(d, 'drive');
        expect(more).toEqual([]);
        expect(d.roofs['drive']).toBeUndefined();
        expect(Object.keys(d.zones)).toEqual(['bed', 'beside', 'half', 'lawn', id]);
        const z = d.zones[id!] as Ramp;
        expect(z.finish).toEqual({material: 'asphalt', color: '#5a5a5b'});
        for (const [x, y] of [[-1, 14], [-0.5, 5], [-2, -4.9]] as const) expect(standingHeight(d, z.levelId, {x, y})).toBeCloseTo(top(x, y) + 0.05, 1);
        expect(riseOf(z).degrees).toBeCloseTo(6.869, 2);
    });
    test('a real roof does not', () => {
        const d = drive();
        for (const id in d.roofs) if (id !== 'drive') expect(roofAsRamp(d, id)).toBeNull();
    });
});

describe('files', () => {
    test('keep the slope; what is broken in it goes, the area stays', () => {
        const d = emptyHome();
        ramp(d, 'r', -0.5, 0.5, undefined, {cross: 1.5, sides: {material: 'plaster'}});
        const back = readHome(JSON.parse(JSON.stringify(d)));
        expect(back.problems).toEqual([]);
        expect(back.doc.zones['r']).toEqual(d.zones['r']);
        const odd = JSON.parse(JSON.stringify(d)) as {zones: Record<string, {slope: unknown}>};
        odd.zones['r']!.slope = {rotation: 'up'};
        const read = readHome(odd);
        expect(read.doc.zones['r']!.slope).toBeUndefined();
        expect(read.doc.zones['r']!.height).toBe(-0.5);
    });
    test('go to feezal and to Sweet Home 3D as one piece of the right height', async () => {
        const d = emptyHome();
        ramp(d, 'r', 0, 1, undefined, {}, {name: 'Einfahrt'});
        const model = new HouseBuilder().build(d), {glb} = await feezalGlb(d, model);
        const {nodes} = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {nodes: {name?: string; extras?: Record<string, unknown> & {pieces?: Record<string, unknown>[]}}[]};
        // the point that stands for it, on the surface
        const at = nodes.find(n => n.name === 'room:Einfahrt')!.extras!, c = at['centre'] as number[];
        expect(at['floorElevation']).toBeCloseTo(lies(d, 'r', c[0]!, c[2]!), 2);
        const piece = nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p['id'] === 'r')!;
        // from its foot in the ground up to its upper end
        expect((piece['size'] as number[])[1]).toBeCloseTo(1.06, 2);
        const xml = strFromU8(unzipSync(await sh3dFile(d, model, async () => ({bytes: new Uint8Array(8), mime: 'image/png'})))['Home.xml']!).replaceAll('"', "'");
        const own = /<pieceOfFurniture id='r'[^>]*>/.exec(xml)![0];
        expect(own).toContain("name='Einfahrt'");
        expect(Number(/ height='([\d.]+)'/.exec(own)![1])).toBeCloseTo(106, 0);
    });
});

test('areas without a slope are built as ever, whatever lies beside them', () => {
    const d = emptyHome();
    flat(d, 'a', rect(0, 0, 4, 4), 0.02);
    flat(d, 'b', rect(4, 0, 4, 4), -0.5);
    flat(d, 'c', rect(0, 4, 4, 4), -0.5);
    const parts = (['a', 'b', 'c'] as const).map(id => of(d, id));
    expect(parts.map(p => p.map(x => x.ref.part))).toEqual([['surface'], ['surface'], ['surface']]);
    // each sunken one has its four walls, also towards the other: (4 × 4 m floor + 4 × 4 m wall) of two triangles
    expect(triangles(parts[1]!).length).toBeGreaterThanOrEqual(10);
    expect(slopeAt(d, d.levels[0]!.id, {x: 1, y: 1})).toBeNull();
});

test('a step that asks for the rooms leaves nothing of its draft behind', () => {
    const s = new Store(emptyHome());
    s.update('house', d => void addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8, rotation: 0}, {full: 1}));
    s.update('ask', d => { levelRooms(d, d.levels[0]!.id); Object.values(d.walls)[0]!.height = 2.4; });
    expect(() => levelRooms(s.doc, s.doc.levels[0]!.id)).not.toThrow();
    s.update('ask in the middle', d => {
        const id = d.levels[0]!.id;
        levelRooms(d, id);
        for (const w of Object.values(d.walls)) { w.a.x += 1; w.b.x += 1; }
        expect(Math.min(...levelRooms(d, id).exteriors[0]!.map(p => p.x))).toBeGreaterThan(0.5);
    });
});

test('the plug of a wall box finds the port of a car that leans, and the cable lies on the ramp', async () => {
    await loadCars();
    const d = emptyHome();
    d.site.groundElevation = 0;
    ramp(d, 'r', 0, 1.2);
    const levelId = d.levels[0]!.id, put = (id: string, type: string, x: number, y: number, more = {}): void => {
        d.items[id] = {id, levelId, type, x, y, rotation: 0, ...itemType(type)!.size, elevation: standingHeight(d, levelId, {x, y}), ...more};
    };
    put('car', 'car-electric-small', 1.5, 5);
    const port = portOf(d.items['car']!)!.at, side = Math.sign(port[0]);
    put('box', 'wallbox', 1.5 + side * 2.2, 5 + port[2], {rotation: side * 90, elevation: 1.6, params: {plugged: true}});
    const {line, trouble} = plugOf(d, 'box', 0)!, lean = slopeAt(d, levelId, d.items['car']!)!.plane, end = line!.at(-1)!;
    expect(trouble).toBeNull();
    // the car's nose or tail is higher by the rise over its length: the port goes with it
    const flat = d.items['car']!.elevation + port[1], rises = lean.b * port[2];
    expect(Math.abs(rises)).toBeGreaterThan(0.05);
    expect(end[1] - (flat - 0.025)).toBeCloseTo(rises, 1);
    // built: the open flap sits at the end of the cable
    const parts = new HouseBuilder().build(d).parts.filter(p => p.ref.id === 'box' && p.key.includes('plug0:')), flap = parts.find(p => p.key.endsWith(':flap') || p.key.endsWith(':hole'))!;
    const o = flap.node!.position, ys = Array.from(flap.mesh.positions).filter((_, i) => i % 3 === 1);
    expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 + o[1] - end[1])).toBeLessThan(0.09);
});

// Which car a wall box charges and where its cable goes: length, floor, what is in the way, what is out of reach; and what the exports make of it.
import {beforeAll, describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {chargerOf, plugOf, plugsOf, portOf, setPlugged} from '../src/catalog/charging.ts';
import {STATES, chargers} from '../src/catalog/sets/charger.ts';
import {carTypes, cars} from '../src/catalog/cars/all.ts';
import {bodyField, normalAt} from '../src/catalog/cars/body.ts';
import {itemType, reshaped, resolveParams} from '../src/catalog/index.ts';
import {loadCars, vehicles} from '../src/catalog/sets/vehicles.ts';
import {CLEAR, Floor, gapTo, lengthOf} from '../src/geom/cable.ts';
import {pointInPolygon, rotate} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {describe as tell} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Item, Pt} from '../src/model/types.ts';

beforeAll(() => loadCars());

const put = (d: HomeDoc, id: string, type: string, x: number, y: number, o: Partial<Item> = {}): Item => {
    const t = itemType(type)!;
    return d.items[id] = {id, levelId: d.levels[0]!.id, type, x, y, elevation: t.elevation ?? 0, rotation: 0, ...t.size, ...o};
};
/** A wall along y = 0 with a box on its lower side, at x = 0, and an electric car whose port is on its left, `away` from the wall. */
function yard(o: {away?: number; box?: Item['params']; car?: Partial<Item>; type?: string} = {}): HomeDoc {
    const d = emptyHome(), levelId = d.levels[0]!.id;
    d.site.groundElevation = 0;
    d.walls['w'] = {id: 'w', levelId, a: {x: -8, y: 0}, b: {x: 8, y: 0}, thickness: 0.3};
    const t = itemType(o.type ?? 'wallbox')!, params = {plugged: true, ...o.box};
    put(d, 'box', t.id, 0, 0.15 + t.size.d / 2, {params});
    // it stands along the wall, its left side to it: turned by 90° its front looks to −x and its left (+x) down the plan
    put(d, 'car', 'car-electric-small', 0, (o.away ?? 1) + 1.15, {rotation: -90, ...o.car});
    return d;
}
const flat = (line: readonly number[][]): Pt[] => line.map(p => ({x: p[0]!, y: p[2]!}));
/** the outline of a piece on the plan, smaller by `by` */
const ring = (i: Item, by = 0): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => { const p = rotate({x: x! * (i.w / 2 - by), y: y! * (i.d / 2 - by)}, i.rotation); return {x: i.x + p.x, y: i.y + p.y}; });

describe('the port of every car', () => {
    it.each(cars.map((c, i) => [c.id, c, i] as const))('%s: on the skin, on the side the data says, clear of doors, wheels and lamps', (_, c, i) => {
        for (const drive of ['electric', 'hybrid'] as const) {
            const f = drive === 'hybrid' ? c.port : c.filler, type = carTypes()[i]!, port = type.port!({drive})!;
            // the small electric car knows no other drive
            if (c.electric === 'only' && drive === 'hybrid') { expect(port.at).toEqual(type.port!({})!.at); continue; }
            const [x, y, z] = port.at, body = bodyField(c), q = c.length / 2 - z;
            expect(Math.sign(x)).toBe(f.side === 'left' ? 1 : -1);
            expect([y, q].map(v => Math.round(v * 100) / 100)).toEqual([f.y, f.q].map(v => Math.round(v * 100) / 100));
            expect(Math.abs(body(Math.abs(x), y, q))).toBeLessThan(0.004);
            const n = normalAt(body, [Math.abs(x), y, q]);
            expect(port.out[0] * Math.sign(x)).toBeCloseTo(n[0], 2);
            expect(Math.hypot(...port.out)).toBeCloseTo(1, 2);
            expect(port.out[0] * Math.sign(x)).toBeGreaterThan(0.7);
            for (const a of c.axles) expect(Math.hypot(q - a.q, y - a.tyre.r), 'clear of the wheel').toBeGreaterThan(a.tyre.r + c.arch.gap + 0.05);
            expect(vehicles[i]!.port!({drive})).toEqual(port);
            expect(c.filler.side).not.toBe(c.port.side);
            expect(port.slot).toBe('paint');
        }
    });
    it('is there by the drive, and cars of saved houses stay as they were', () => {
        for (const [i, t] of carTypes().entries()) {
            const only = cars[i]!.electric === 'only';
            expect(resolveParams(t, {wheels: 'star'})['drive']).toBe(only ? undefined : 'fuel');
            expect(t.port!(resolveParams(t))).toEqual(only ? expect.anything() : null);
        }
    });
    it('the plain car has one too, on its flank in every size and shape', () => {
        const t = itemType('car')!;
        expect(t.port!(resolveParams(t))).toBeNull();
        for (const size of [t.size, {...t.size, ...t.min}, {...t.size, ...t.max}]) for (const body of ['saloon', 'suv', 'van']) for (const drive of ['electric', 'hybrid']) {
            const p = resolveParams(t, {body, drive}), port = t.port!(p, size)!, paint = t.build(size, p).filter(x => x.slot === 'paint').flatMap(x => Array.from({length: x.mesh.positions.length / 3}, (_, i) => x.mesh.positions.slice(i * 3, i * 3 + 3)));
            expect(Math.sign(port.at[0])).toBe(drive === 'electric' ? 1 : -1);
            expect(Math.min(...paint.map(v => Math.hypot(v[0]! - port.at[0], v[1]! - port.at[1], v[2]! - port.at[2])))).toBeLessThan(0.1);
        }
        const d = yard({type: 'wallbox', box: {length: '7.5'}});
        Object.assign(d.items['car']!, {type: 'car', w: 1.95, d: 4.4, h: 1.5, params: {drive: 'electric'}});
        expect(plugOf(d, 'box', 0)!.trouble).toBeNull();
        delete d.items['car']!.params;
        expect(plugOf(structuredClone(d), 'box', 0)!.trouble).toBe('noport');
    });
    it('a hybrid has a second flap, an electric car no tail pipe', () => {
        const t = carTypes().find(x => cars.find(c => c.id === x.id)!.exhaust)!, at = (drive: string, slot: string) => t.build(t.size, resolveParams(t, {drive})).filter(p => p.slot === slot).reduce((s, p) => s + p.mesh.indices.length, 0);
        expect(at('hybrid', 'gap')).toBeGreaterThan(at('fuel', 'gap'));
        expect(at('electric', 'mirror')).toBeLessThan(at('fuel', 'mirror'));
        expect(at('electric', 'gap')).toBe(at('fuel', 'gap'));
    });
});

describe('the way over the floor', () => {
    const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];
    const a = {x: 0, y: 0}, b = {x: 4, y: 0};
    it('is straight where nothing stands', () => expect(new Floor([], [a, b]).way(a, b)).toEqual([a, b]));
    it('goes around what does, on the shorter side, and keeps off it', () => {
        const block = box(1.5, -0.5, 2.5, 1.5), way = new Floor([block], [a, b]).way(a, b)!;
        expect(way).toHaveLength(4);
        expect(way[1]!.y).toBeCloseTo(-0.5 - CLEAR, 2);
        for (const p of way) expect(gapTo(p, block)).toBeGreaterThan(CLEAR - 0.01);
    });
    it('does not squeeze through a crack, and says when it is too far', () => {
        const wall = [box(2, -3, 2.2, -0.05), box(2, 0.05, 2.2, 3)], floor = new Floor(wall, [a, b]);
        expect(Math.abs(floor.way(a, b)![1]!.y)).toBeCloseTo(3 + CLEAR, 1);
        expect(floor.way(a, b, 5)).toBeNull();
    });
    it('swings a little and is not longer for it', () => {
        const floor = new Floor([], [a, b]), s = floor.slack(floor.way(a, b)!);
        expect(s).toHaveLength(4);
        expect(lengthOf(s.map(p => [p.x, 0, p.y]))).toBeLessThan(4.03);
    });
});

describe('plugged in', () => {
    it('hangs from the box, lies on the floor and ends at the port', () => {
        const d = yard(), p = plugOf(d, 'box', 0)!, line = p.line!, car = d.items['car']!, port = portOf(car)!;
        expect(p).toMatchObject({car: 'car', trouble: null, length: 5});
        expect(line[0]![1]).toBeGreaterThan(1);
        const lowest = Math.min(...line.map(q => q[1]));
        expect(lowest).toBeGreaterThan(0.009);
        expect(lowest).toBeLessThan(0.03);
        const at = rotate({x: port.at[0], y: port.at[2]}, car.rotation), end = line.at(-1)!;
        expect(Math.hypot(end[0] - car.x - at.x, end[1] - port.at[1], end[2] - car.y - at.y)).toBeLessThan(0.17);
        expect(p.need).toBeCloseTo(lengthOf(line), 6);
        expect(p.need).toBeLessThanOrEqual(5);
        for (let i = 1; i < line.length; i++) expect(Math.hypot(...line[i]!.map((v, k) => v - line[i - 1]![k]!)), 'no jumps').toBeLessThan(0.95);
    });
    it('goes around the car to a port on its far side, never through it', () => {
        const near = plugOf(yard({box: {length: '7.5'}, car: {rotation: 90}}), 'box', 0)!, d = yard({box: {length: '7.5'}}), far = plugOf(d, 'box', 0)!;
        const [long, short] = [near, far].sort((a, b) => b.need - a.need);
        expect(long!.need).toBeGreaterThan(short!.need + 1.5);
        for (const [doc, p] of [[yard({box: {length: '7.5'}, car: {rotation: 90}}), near], [d, far]] as const) {
            const car = doc.items['car']!, body = ring(car, 0.12);
            // the last metre rises to the plug, which is at the car
            const lying = flat(p.line!.filter(q => q[1] < 0.03));
            expect(lying.length).toBeGreaterThan(3);
            expect(lying.some(q => pointInPolygon(q, body))).toBe(false);
        }
    });
    it('goes through a door and not through the wall beside it', () => {
        const d = yard({away: -4.2, box: {length: '7.5'}, car: {y: -2.4, rotation: 90}});
        const shut = plugOf(d, 'box', 0)!;
        // around the end of the wall, eight metres off, if at all
        expect(shut.trouble).not.toBeNull();
        const open = structuredClone(d);
        open.openings['o'] = {id: 'o', wallId: 'w', kind: 'door', type: 'door-garage', pos: 9.5, width: 2.4, height: 2.1, sill: 0} as HomeDoc['openings'][string];
        const p = plugOf(open, 'box', 0)!;
        expect(p.trouble).toBeNull();
        const through = flat(p.line!).filter(q => Math.abs(q.y) < 0.15);
        for (const q of through) expect(Math.abs(q.x - 1.5)).toBeLessThan(1.2);
        // a window is none
        const glazed = structuredClone(open);
        Object.assign(glazed.openings['o']!, {kind: 'window', type: 'window', sill: 0.9});
        expect(plugOf(glazed, 'box', 0)!.trouble).not.toBeNull();
    });
    it('goes around furniture, but over a mat', () => {
        const d = yard({away: 2.2}), free = plugOf(d, 'box', 0)!.need, block = structuredClone(d) as HomeDoc;
        put(block, 'shelf', 'sideboard', 0, 1.2, {w: 2, d: 0.4, h: 0.8});
        expect(plugOf(block, 'box', 0)!.need).toBeGreaterThan(free + 0.15);
        const mat = structuredClone(block) as HomeDoc;
        mat.items['shelf']!.h = 0.02;
        expect(plugOf(mat, 'box', 0)!.need).toBeCloseTo(free, 2);
    });
    it('steps down to the ground outside', () => {
        const d = yard();
        d.site.groundElevation = -0.2;
        for (const i of Object.values(d.items)) i.elevation -= i.id === 'car' ? 0.2 : 0;
        expect(Math.min(...plugOf(d, 'box', 0)!.line!.map(q => q[1]))).toBeCloseTo(-0.19, 1);
    });
    it('follows: another place, another way; the same house, the same answer', () => {
        const d = yard(), before = plugsOf(d);
        expect(plugsOf(d)).toBe(before);
        expect(plugOf(yard({away: 2}), 'box', 0)!.need).toBeGreaterThan(plugOf(d, 'box', 0)!.need + 0.5);
    });
});

describe('out of reach', () => {
    it('says how much is missing', () => {
        const d = yard({away: 5}), p = plugOf(d, 'box', 0)!;
        expect(p).toMatchObject({car: 'car', trouble: 'short'});
        expect(p.need - p.length).toBeGreaterThan(0.3);
        // exactly this much farther a longer cable goes
        const long = plugOf(yard({away: 5, box: {length: '7.5'}}), 'box', 0)!;
        expect(long.trouble).toBeNull();
        expect(long.need).toBeCloseTo(p.need, 6);
    });
    it('no car, a car without a port, a car in another storey, a car that is taken', () => {
        const none = yard();
        delete none.items['car'];
        expect(plugOf(none, 'box', 0)).toMatchObject({trouble: 'none', car: null, line: null});
        const fuel = yard();
        Object.assign(fuel.items['car']!, {type: 'car-compact'});
        expect(plugOf(fuel, 'box', 0)).toMatchObject({trouble: 'noport', car: 'car'});
        const plugIn = structuredClone(fuel) as HomeDoc;
        plugIn.items['car']!.params = {drive: 'hybrid'};
        expect(plugOf(plugIn, 'box', 0)!.trouble).toBeNull();
        const up = yard();
        up.levels.push({...up.levels[0]!, id: 'up', elevation: 3});
        up.items['car']!.levelId = 'up';
        expect(plugOf(up, 'box', 0)!.trouble).toBe('none');
        const two = yard({box: {points: '2', plugged2: true}});
        expect([0, 1].map(k => plugOf(two, 'box', k)!.trouble).toSorted()).toEqual(['none', null].toSorted());
        const both = structuredClone(two) as HomeDoc;
        put(both, 'car2', 'car-electric-small', 4.5, 2.15, {rotation: -90});
        both.items['box']!.params!['length'] = '7.5';
        const plugs = plugsOf(both).get('box')!;
        expect(plugs.map(p => p.trouble)).toEqual([null, null]);
        expect(new Set(plugs.map(p => p.car)).size).toBe(2);
    });
    it('no room between car and wall', () => {
        const d = yard();
        // its port looks at the wall and there is a hand's breadth between them
        Object.assign(d.items['car']!, {y: 0.15 + 0.99 + 0.04, x: 3});
        const shut = [90, -90].map(rotation => plugOf({...d, items: {...d.items, car: {...d.items['car']!, rotation}}}, 'box', 0)!.trouble);
        expect(shut).toContain('blocked');
    });
});

describe('the box', () => {
    const wall = chargers[0]!, post = chargers[1]!;
    it('changes its size with its points and its socket, and back', () => {
        for (const t of [wall, post]) {
            const type = itemType(t.id)!, was = {...type.size}, base = resolveParams(type);
            const two = reshaped(type, was, base, {...base, points: '2'}).size;
            expect(two.w).toBeGreaterThan(was.w * 1.3);
            expect(reshaped(type, two, {...base, points: '2'}, base).size).toEqual(was);
            const bare = reshaped(type, was, base, {...base, cable: 'socket'}).size;
            if (t === wall) expect(bare.h).toBeLessThan(was.h * 0.6);
            expect(reshaped(type, bare, {...base, cable: 'socket'}, base).size).toEqual(was);
        }
    });
    it('says in colour how it is, and a point without a car does not claim to be connected', () => {
        const led = (d: HomeDoc, slot = 'led') => new HouseBuilder().build(d).parts.find(p => p.ref.id === 'box' && p.ref.part === slot)!.finish.color;
        expect(led(yard())).toBe(STATES.connected);
        expect(led(yard({box: {state: 'charging'}}))).toBe(STATES.charging);
        expect(led(yard({box: {state: 'fault'}}))).toBe(STATES.fault);
        expect(led(yard({away: 40, box: {state: 'charging'}}))).toBe(STATES.free);
        expect(led(yard({box: {points: '2'}}), 'led2')).toBe(STATES.free);
    });
    it('keeps the rest of the cable on its hook', () => {
        const loops = (d: HomeDoc) => new HouseBuilder().build(d).parts.filter(p => p.cable === 0 && !p.key.includes(':plug0:')).reduce((s, p) => s + p.mesh.indices.length / 3, 0);
        expect(loops(yard({away: 0.6, box: {length: '7.5'}}))).toBeGreaterThan(loops(yard({away: 2.4, box: {length: '7.5'}})));
        expect(loops(yard({box: {cable: 'socket'}}))).toBeGreaterThan(0);
    });
    it('is light: with cable, plug and flap under 9,000 triangles', () => {
        for (const d of [yard(), yard({box: {length: '7.5', points: '2'}}), yard({type: 'wallbox-post'})]) {
            const n = new HouseBuilder().build(d).parts.filter(p => p.ref.id === 'box').reduce((s, p) => s + p.mesh.indices.length / 3, 0);
            expect(n).toBeGreaterThan(1500);
            expect(n).toBeLessThan(9000);
        }
    });
    it('keeps the cable as the same part while something else changes', () => {
        const b = new HouseBuilder(), d = yard(), one = b.build(d).parts.find(p => p.key === 'item:box:plug0:cable');
        const next = {...d, items: {...d.items, x: {...d.items['car']!, id: 'x', type: 'sideboard', x: 7, y: 7, w: 1, d: 0.4, h: 0.8}}};
        expect(one).toBeDefined();
        expect(b.build(next).parts.find(p => p.key === one!.key)).toBe(one);
        // and hidden, neither box nor cable is there
        expect(b.build({...d, items: {...d.items, box: {...d.items['box']!, hidden: true}}}).parts.some(p => p.ref.id === 'box')).toBe(false);
    });
});

interface Node { name: string; scale?: number[]; translation?: number[]; children?: number[]; mesh?: number; extras?: Record<string, unknown> & {cable?: {state: string; shown: boolean; car?: string; path?: number[][]; length?: number}; pieces?: Record<string, unknown>[]} }
async function nodesOf(d: HomeDoc): Promise<Node[]> {
    const {glb} = await feezalGlb(d, new HouseBuilder().build(d)), n = new DataView(glb.buffer).getUint32(12, true);
    return (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes;
}
describe('the file for feezal', () => {
    it.each([true, false])('has both cables whatever is shown (plugged: %s), the other one scaled to nothing', async plugged => {
        const d = yard({box: {plugged}}), nodes = await nodesOf(d), cables = nodes.filter(n => n.extras?.['part'] === 'cable');
        expect(cables.map(n => n.extras!.cable!.state)).toEqual(['hung', 'plugged']);
        for (const n of cables) {
            const c = n.extras!.cable!;
            expect(n.extras).toMatchObject({kind: 'moving', piece: 'box', point: 1});
            // older readers move whatever has a motion
            expect(n.extras).not.toHaveProperty('motion');
            expect(c.shown).toBe((c.state === 'plugged') === plugged);
            expect(n.scale).toEqual(c.shown ? undefined : [0, 0, 0]);
            expect(n.children).toHaveLength(1);
        }
        const {cable} = cables[1]!.extras!, shown = plugOf(yard(), 'box', 0)!;
        expect(cable).toMatchObject({car: 'car', length: expect.closeTo(shown.need, 2)});
        expect(cable!.path).toHaveLength(shown.line!.length);
        // from the box to the car
        expect(cable!.path![0]![1]).toBeGreaterThan(1);
        expect(cable!.path![0]).toEqual(shown.line![0]!.map(v => expect.closeTo(v, 2)));
        const piece = nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p['id'] === 'box')!;
        expect(piece['charger']).toEqual({length: 5, fixed: true, points: [{plugged, state: plugged ? 'connected' : 'free'}]});
        expect(nodes.filter(n => n.extras?.['part'] === 'led')).toHaveLength(1);
    });
    it('a box out of reach has only the cable on its hook, one with a socket only that in the car', async () => {
        const states = async (d: HomeDoc) => (await nodesOf(d)).filter(n => n.extras?.['part'] === 'cable').map(n => n.extras!.cable!.state);
        expect(await states(yard({away: 30}))).toEqual(['hung']);
        expect(await states(yard({box: {cable: 'socket', plugged: false}}))).toEqual(['plugged']);
        expect(await states(yard({box: {points: '2', plugged: false}}))).toEqual(['hung', 'plugged', 'hung']);
    });
});
it('a Sweet Home 3D file has the box as it is shown', async () => {
    const size = async (d: HomeDoc) => (await sh3dFile(d, new HouseBuilder().build(d))).length;
    expect(await size(yard())).not.toBe(await size(yard({box: {plugged: false}})));
});
it('the assistant plugs in and hears whether it reaches', () => {
    const store = new Store(yard({away: 6, box: {plugged: false}})), refs = new Refs(), bench = new Bench(store.doc, store.levelId, refs, (d, r) => store.derive(d, r));
    tell(store.doc, refs, store.levelId);
    const name = refs.name('item', 'box'), said = carryOut(bench, [{op: 'set_item', item: name, params: {plugged: true}}]);
    expect(JSON.stringify(said)).toMatch(/too short for/);
    expect(bench.doc.items['box']!.params).toMatchObject({plugged: true});
    expect(tell(yard(), new Refs())).toMatch(/cable plugged into i\d+/);
});
it('taken out, a point leaves nothing behind', () => {
    const i = structuredClone(yard().items['box']!);
    setPlugged(i, 0, false);
    expect(i.params).toEqual({});
    expect(chargerOf(i)!.points).toHaveLength(1);
});

// What docs/feezal-format.md promises of the GLB for feezal's 3D house.
import {Raycaster, Vector3, type Mesh} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {describe, expect, test} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {itemType} from '../src/catalog/index.ts';
import {onRoof} from '../src/geom/on-roof.ts';
import {feezalGlb, type FeezalOptions} from '../src/io/feezal.ts';
import {floorLaid} from '../src/io/entities.ts';
import type {Finish, HomeDoc, Zone} from '../src/model/types.ts';
import {exportHouse} from './io-house.ts';

type Extras = Record<string, unknown>;
interface Node { name: string; extras?: Extras; translation?: number[]; rotation?: number[] }
async function nodesOf(doc: HomeDoc, o: FeezalOptions = {}): Promise<Node[]> {
    const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc), o), n = new DataView(glb.buffer).getUint32(12, true);
    return (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as {nodes: Node[]}).nodes;
}
const base = exportHouse(), ground = base.levels[0]!.id;
const change = (recipe: (d: HomeDoc) => void): HomeDoc => {
    const d = structuredClone(base) as HomeDoc;
    recipe(d);
    return d;
};
const where = (nodes: Node[], id: string): {node: unknown; piece: Extras} | undefined => {
    for (const n of nodes) {
        const piece = (n.extras?.['pieces'] as Extras[] | undefined)?.find(p => p['id'] === id);
        if (piece) return {node: n.extras!['kind'], piece};
    }
    return undefined;
};
const rooms = (nodes: Node[]) => nodes.filter(n => n.extras?.['kind'] === 'room').map(n => n.extras!);

describe('floors', () => {
    test.each<[string, Finish, ReturnType<typeof floorLaid>]>([
        ['slabs', {material: 'tiles-porcelain', params: {width: 1.2, height: 0.6, bond: 'third'}}, {size: [1.2, 0.6], pattern: 'third'}],
        ['terrace slabs', {material: 'paving-slabs'}, {size: [0.6, 0.4], pattern: 'half'}],
        ['tiles in herringbone', {material: 'tiles-ceramic', params: {format: 'herringbone', width: 0.2, height: 0.05}}, {size: [0.2, 0.05], pattern: 'herringbone'}],
        ['the usual size of another shape', {material: 'tiles-slate', params: {format: 'basket'}}, {size: [0.2, 0.1], pattern: 'basket'}],
        ['hexagons have one measure', {material: 'tiles-hexagon', params: {width: 0.2, height: 0.1}}, {size: [0.2, 0.2], pattern: 'hexagon'}],
        ['squares on their corner', {material: 'tiles-porcelain', params: {width: 0.45, height: 0.6, bond: 'diagonal'}}, {size: [0.45, 0.45], pattern: 'diagonal'}],
        ['cement tiles', {material: 'tiles-cement'}, {size: [0.2, 0.2]}],
        ['parquet', {material: 'parquet', params: {pattern: 'herringbone'}}, {size: [0.54, 0.09], pattern: 'herringbone'}],
        ['clinker', {material: 'paving-clinker'}, {size: [0.2, 0.1], pattern: 'herringbone'}],
        ['pavers', {material: 'paving-concrete', params: {width: 0.24}}, {size: [0.24, 0.12], pattern: 'half'}],
        ['bricks', {material: 'brick'}, {size: [0.24, 0.071], pattern: 'half'}],
        ['paint', {material: 'paint'}, {}],
    ])('%s', (_name, finish, laid) => expect(floorLaid(finish)).toEqual(laid));

    test('a room says so', async () => {
        const doc = change(d => { for (const r of Object.values(d.rooms)) r.floor = {material: 'tiles-porcelain', params: {width: 1.2, height: 0.6, format: 'rect', bond: 'half'}, rotation: 90}; });
        const room = rooms(await nodesOf(doc)).find(r => doc.rooms[r['id'] as string])!;
        expect(room['floor']).toMatchObject({kind: 'tile', size: [1.2, 0.6], pattern: 'half', angle: Math.PI / 2});
    });
});

test('an air purifier says where it blows, wherever it stands and however large it is', async () => {
    const type = itemType('table-air-purifier')!, floor = base.levels[0]!.elevation;
    const flow = async (more: object) => where(await nodesOf(change(d => { d.items['air'] = {id: 'air', levelId: ground, type: type.id, x: 3, y: 2, elevation: 0.1, rotation: 0, ...type.size, ...more}; })), 'air')!.piece['airflow'];
    const plain = {position: [3, expect.closeTo(floor + 0.1 + 0.5225, 3), 2], ring: [expect.closeTo(0.448, 3), expect.closeTo(0.448, 3)], height: 0.015};
    expect(await flow({})).toEqual(plain);
    expect(await flow({rotation: 90, mirrored: true})).toEqual(plain);
    // an oval one: along the piece's own axes, so turning it changes nothing
    const oval = {position: [3, expect.closeTo(floor + 0.1 + 0.6725, 3), 2], ring: [expect.closeTo(0.581, 3), expect.closeTo(0.498, 3)], height: 0.015};
    expect(await flow({w: 0.7, d: 0.6, h: 0.7, rotation: 90})).toEqual(oval);
    expect((await nodesOf(base)).flatMap(n => (n.extras?.['pieces'] as Extras[] | undefined) ?? []).some(p => 'airflow' in p && !String(p['catalogId']).endsWith('table-air-purifier'))).toBe(false);
});

describe('a 3D printer', () => {
    type V = [number, number, number];
    interface Work { a?: V; b?: V; progress?: V }
    const type = itemType('printer-3d')!, floor = base.levels[0]!.elevation;
    const read = async (more: object) => {
        const doc = change(d => { d.items['pr'] = {id: 'pr', levelId: ground, type: type.id, x: 3, y: 2, elevation: 0.75, rotation: 0, ...type.size, ...more}; }), nodes = await nodesOf(doc);
        const parts = nodes.filter(n => n.extras?.['kind'] === 'moving' && n.extras['piece'] === 'pr'), found = where(nodes, 'pr')!;
        const work = Object.fromEntries(parts.flatMap(n => (n.extras!['work'] ? [[n.extras!['part'], n.extras!['work'] as Work]] : [])));
        return {nodes, parts, work, found, grows: (found.piece['work'] as {kind: string; grows: {position: V; size: number[]}}).grows};
    };

    test('head, beam and bed say how they go, the door how it opens', async () => {
        const {nodes, parts, work, found, grows} = await read({});
        expect(parts.map(n => n.extras!['part']).toSorted()).toEqual(['bed', 'beam', 'head', 'glass'].toSorted());
        for (const n of parts) expect('motion' in n.extras!, n.name).toBe(!n.extras!['work']);
        expect(parts.find(n => n.extras!['motion'])!.extras).toMatchObject({motion: {type: 'hinge'}, state: 0});
        expect(work).toEqual({
            head: {a: [expect.closeTo(0.198, 2), 0, 0], b: [0, 0, expect.closeTo(0.206, 2)]}, beam: {b: work['head']!.b}, bed: {progress: [0, expect.closeTo(-0.1, 1), 0]},
        });
        expect(work['bed']!.progress![1]).toBeLessThan(-0.08);
        // direct children of the group, beside the door
        const group = nodes.find(n => n.name === 'moving' && (n as unknown as {children: number[]}).children.some(i => nodes[i] === parts[0])) as unknown as {children: number[]};
        for (const n of parts) expect(group.children.map(i => nodes[i])).toContain(n);
        expect(found.piece['work']).toMatchObject({kind: 'printer'});
        expect(grows.position[1]).toBeCloseTo(floor + 0.75 + type.size.h - 0.1055, 3);
        expect(grows.size.every(x => x > 0.2 && x < 0.26)).toBe(true);
    });

    test('it is furniture with a light in it, no lamp', async () => {
        const {found, grows} = await read({light: {on: true}});
        expect(found.node).toBe('furniture');
        expect(found.piece['kind']).toBe('furniture');
        expect('power' in found.piece).toBe(false);
        const [l, ...more] = found.piece['lightSources'] as {position: V; color: number[]; diameter: number; type: string}[];
        expect(more).toEqual([]);
        expect(l!.type).toBe('point');
        expect(l!.position[1]).toBeGreaterThan(grows.position[1]);
    });

    test('the ways turn with it, are mirrored with it and grow with it', async () => {
        const plain = await read({}), quarter = await read({rotation: 90}), mirrored = await read({mirrored: true}), large = await read({w: 0.6, d: 0.58, h: 0.65}), both = await read({rotation: 90, mirrored: true});
        const [ax, bz, py] = [plain.work['head']!.a![0], plain.work['head']!.b![2], plain.work['bed']!.progress![1]], near = (v: V) => v.map(x => expect.closeTo(x, 3));
        // a quarter clockwise: what was its right is in front, what was its front is on the left
        expect(quarter.work).toEqual({head: {a: near([0, 0, ax]), b: near([-bz, 0, 0])}, beam: {b: near([-bz, 0, 0])}, bed: {progress: near([0, py, 0])}});
        expect(mirrored.work['head']).toEqual({a: near([-ax, 0, 0]), b: near([0, 0, bz])});
        expect(both.work['head']).toEqual({a: near([0, 0, -ax]), b: near([-bz, 0, 0])});
        const off = plain.grows.position.map((v, i) => v - [3, 0, 2][i]!) as V;
        expect(quarter.grows.position).toEqual(near([3 - off[2], off[1], 2 + off[0]]));
        expect(mirrored.grows.position).toEqual(near([3 - off[0], off[1], 2 + off[2]]));
        expect(large.work['head']!.a![0]).toBeGreaterThan(ax * 1.3);
        expect(large.work['head']!.b![2]).toBeGreaterThan(bz * 1.3);
        expect(large.work['bed']!.progress![1]).toBeLessThan(py * 1.3);
        for (const x of [plain, large]) {
            expect(x.work['head']!.a![0] / x.grows.size[0]!).toBeCloseTo(0.84, 2);
            expect(x.work['head']!.b![2] / x.grows.size[1]!).toBeCloseTo(0.84, 2);
        }
    });

    test('the half-finished print of our own view stays at home', async () => {
        const file = async (print: boolean) => {
            const doc = change(d => { d.items['pr'] = {id: 'pr', levelId: ground, type: type.id, x: 3, y: 2, elevation: 0, rotation: 30, ...type.size, params: {print}}; });
            return (await feezalGlb(doc, new HouseBuilder().build(doc))).glb;
        };
        expect(Buffer.from(await file(true)).equals(Buffer.from(await file(false)))).toBe(true);
    });
});

test('an area of the garden lies where its surface is drawn', async () => {
    const square = (x: number): Zone['polygon'] => [{x, y: 20}, {x: x + 3, y: 20}, {x: x + 3, y: 23}, {x, y: 23}];
    const doc = change(d => {
        d.site.groundElevation = -0.15;
        for (const [i, [kind, height]] of ([['lawn', 0], ['deck', 0.12], ['paving', 0.02], ['soil', -0.4], ['water', -0.06]] as const).entries()) {
            d.zones[kind] = {id: kind, levelId: ground, kind, name: kind, polygon: square(i * 5), finish: {material: 'grass'}, height};
        }
    });
    const list = rooms(await nodesOf(doc)), {parts} = new HouseBuilder().build(doc);
    for (const id of ['lawn', 'deck', 'paving', 'soil', 'water']) {
        const {mesh} = parts.find(p => p.key === `zone:${id}:surface`)!, flat = [...mesh.normals].flatMap((v, i) => (i % 3 === 1 && v > 0.9 ? [mesh.positions[i]!] : []));
        const room = list.find(r => r['id'] === id)!;
        expect(room['floorElevation'], id).toBeCloseTo(flat[0]!, 3);
        expect((room['centre'] as number[])[1], id).toBeCloseTo(flat[0]!, 3);
    }
    expect(list.find(r => r['id'] === 'deck')!['floorElevation']).toBeCloseTo(-0.03, 3);
});

test('a hedge around the house is outdoors, a railing in a room is not', async () => {
    const doc = change(d => {
        d.barriers['ring'] = {id: 'ring', levelId: ground, kind: 'hedge', closed: true, points: [{x: -5, y: -5}, {x: 15, y: -5}, {x: 15, y: 13}, {x: -5, y: 13}], height: 1.5, elevation: -0.1};
        d.barriers['inside'] = {id: 'inside', levelId: ground, kind: 'railing', points: [{x: 2, y: 5}, {x: 4, y: 5}], height: 1, elevation: 0};
        // on the edge of its room, along the wall
        d.barriers['edge'] = {id: 'edge', levelId: ground, kind: 'railing', points: [{x: 0.365, y: 2}, {x: 0.365, y: 4}], height: 1, elevation: 0};
    }), nodes = await nodesOf(doc);
    expect(where(nodes, 'ring')).toMatchObject({node: 'outdoor', piece: {room: null}});
    for (const id of ['inside', 'edge']) {
        const at = where(nodes, id)!;
        expect(at.node, id).toBe('furniture');
        expect(doc.rooms[at.piece['room'] as string]?.auto, id).toBe(true);
    }
});

test('solar panels say when they lie on a roof', async () => {
    const type = itemType('solar-panels')!;
    const doc = change(d => {
        const p = {x: 3, y: 6}, on = onRoof(d, p, type.size)!;
        d.items['roof-pv'] = {id: 'roof-pv', type: type.id, w: type.size.w, d: on.d, h: on.h, ...on.p, rotation: on.rotation, elevation: on.elevation, levelId: on.levelId};
        d.items['lawn-pv'] = {id: 'lawn-pv', type: type.id, ...type.size, x: 20, y: 6, rotation: 0, elevation: 0, levelId: ground};
    }), nodes = await nodesOf(doc);
    expect(where(nodes, 'roof-pv')!.piece['onRoof']).toBe(true);
    expect(where(nodes, 'lawn-pv')!.piece).not.toHaveProperty('onRoof');
});

test('what has no name gets a word, not a key', async () => {
    const nodes = await nodesOf(base);
    for (const n of nodes) expect(n.name).not.toMatch(/\bio\./);
    for (const id of ['rw', 'dm', 's1', 'b-hedge']) expect(where(nodes, id)!.piece['name']).toMatch(/^[A-Z][^.]+$/);
});

test('a moving part stands in the pose of its state when it turns or slides, and is closed otherwise', async () => {
    const doc = exportHouse({everyItem: true}), model = new HouseBuilder().build(doc), seen = new Set<string>();
    for (const n of await nodesOf(doc, {budget: Infinity})) {
        if (n.extras?.['kind'] !== 'moving' || !n.extras['motion'] || n.extras['work']) continue;   // the cables of a wall box change without moving
        const {motion: m, state, piece} = n.extras as {motion: {type: string; turn: number; by: number[]}; state: number; piece: string};
        const still = model.parts.filter(p => p.ref.id === piece && p.motion?.type === m.type).map(p => p.node!.position);
        const back = n.translation!.map((v, i) => v - (m.type === 'slide' ? m.by[i]! * state : 0));
        expect(Math.min(...still.map(q => Math.hypot(...q.map((v, i) => v - back[i]!)))), n.name).toBeLessThan(0.002);
        const turned = n.rotation ? 2 * Math.atan2(n.rotation[1]!, n.rotation[3]!) : 0;
        expect(turned, n.name).toBeCloseTo(m.type === 'hinge' ? m.turn * state : 0, 3);
        if (state > 0) seen.add(m.type);
    }
    expect([...seen]).toEqual(expect.arrayContaining(['gather']));
});

test('a shutter always says its colour', async () => {
    const window = (await nodesOf(base)).filter(n => n.extras?.['shutter']);
    expect(window.length).toBeGreaterThan(1);
    for (const n of window) expect((n.extras!['shutter'] as Extras)['color'], n.name).toMatch(/^#[0-9a-f]{6}$/);
});

test('a railing keeps its bars, however little may be drawn', async () => {
    const doc = change(d => { d.barriers['bars'] = {id: 'bars', levelId: ground, kind: 'railing', points: [{x: -20, y: 20}, {x: 0, y: 20}], height: 1, elevation: 0, barGap: 0.06}; });
    const count = async (budget: number) => (where(await nodesOf(doc, {budget}), 'bars')!.piece['ranges'] as {opaque: number[]}).opaque[1];
    expect(await count(2000)).toBe(await count(Infinity));
});

test('however much is thinned, the front of a cupboard stays before the dark of its joints', async () => {
    const doc = change(d => { d.items['chest'] = {id: 'chest', levelId: ground, type: 'chest-plain', x: 20, y: 20, elevation: 0, rotation: 0, ...itemType('chest-plain')!.size}; });
    const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc), {budget: 100}), {scene} = await new GLTFLoader().parseAsync(glb.buffer, '');
    scene.updateMatrixWorld(true);
    const looked = new Raycaster(new Vector3(20.2, 0.3, 22), new Vector3(0, 0, -1)).intersectObject(scene, true)[0]!, colors = (looked.object as Mesh).geometry.attributes['color']!;
    // light lacquer and not the joint behind it
    expect(colors.getX(looked.face!.a)).toBeGreaterThan(0.5);
});

test('what is outside can be a level of its own beside the ground floor', async () => {
    const nodes = await nodesOf(base, {garden: {id: 'garden', name: 'Garden', beside: ground}}), plain = await nodesOf(base);
    const levels = nodes.filter(n => n.extras?.['kind'] === 'level').map(n => n.extras!), at = levels.find(l => l['id'] === 'garden')!;
    expect(at['elevation']).toBe(levels.find(l => l['id'] === ground)!['elevation']);
    expect(where(nodes, 'b-hedge')!.piece['level']).toBe('garden');
    expect(rooms(nodes).find(r => r['id'] === 'z-lawn')!['level']).toBe('garden');
    expect(where(nodes, 'i-sofa')!.piece['level']).toBe(ground);
    const all = (list: Node[]) => list.flatMap(n => (n.extras?.['pieces'] as Extras[] | undefined) ?? []).map(p => p['id']).toSorted();
    expect(all(nodes)).toEqual(all(plain));
    expect(rooms(nodes)).toHaveLength(rooms(plain).length);
});

test('a garden gate goes out with one moving node for each leaf, hinged and standing as far open as it is drawn', async () => {
    const type = itemType('garden-gate')!, floor = base.levels[0]!.elevation;
    const read = async (params: Record<string, number | string>, more: object = {}) => {
        const doc = change(d => { d.items['gate'] = {id: 'gate', levelId: ground, type: type.id, x: 20, y: 12, elevation: 0, rotation: 0, ...type.size, params, ...more}; });
        return (await nodesOf(doc)).filter(n => n.extras?.['kind'] === 'moving' && n.extras['piece'] === 'gate');
    };
    const [leaf, ...others] = await read({open: 55});
    expect(others).toEqual([]);
    expect(leaf!.extras).toMatchObject({part: 'leaf', motion: {type: 'hinge', axis: [0, 1, 0], turn: expect.closeTo(110 * Math.PI / 180, 3)}, state: 0.5});
    // at its hinge, in the slit beside the left post
    expect(leaf!.translation).toEqual([expect.closeTo(20 - type.size.w / 2 + type.size.d + 0.006, 3), expect.closeTo(floor, 3), expect.closeTo(12, 3)]);
    expect(2 * Math.atan2(leaf!.rotation![1]!, leaf!.rotation![3]!)).toBeCloseTo(55 * Math.PI / 180, 3);
    const two = await read({leaves: 'two'}, {w: 3});
    expect(two.map(n => (n.extras!['motion'] as {turn: number}).turn).toSorted()).toEqual([expect.closeTo(-110 * Math.PI / 180, 3), expect.closeTo(110 * Math.PI / 180, 3)]);
    expect(two.every(n => n.extras!['state'] === 0 && !n.rotation)).toBe(true);
});

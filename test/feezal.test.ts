// What docs/feezal-format.md promises of the GLB for feezal's 3D house.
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
    const type = itemType('table-air-purifier')!, put = (more: object) => change(d => { d.items['air'] = {id: 'air', levelId: ground, type: type.id, x: 3, y: 2, elevation: 0, rotation: 0, ...type.size, ...more}; });
    const flow = async (more: object) => where(await nodesOf(put(more)), 'air')!.piece['airflow'] as {position: number[]; direction: number[]; size: number[]};
    const floor = base.levels[0]!.elevation, back = 0.54 * 0.27, plain = await flow({});
    expect(plain).toEqual({position: [3, expect.closeTo(floor + 0.55, 3), expect.closeTo(2 - back, 2)], direction: [0, 1, 0], size: [expect.closeTo(0.259, 3), expect.closeTo(0.07, 3)]});
    // a quarter clockwise: its back looks to the right
    const turned = await flow({rotation: 90, elevation: 0.1});
    expect(turned.position).toEqual([expect.closeTo(3 + back, 2), expect.closeTo(floor + 0.65, 3), expect.closeTo(2, 3)]);
    expect(turned.direction).toEqual([0, 1, 0]);
    const large = await flow({w: 0.7, d: 0.6, h: 0.7, mirrored: true});
    expect(large.size).toEqual([expect.closeTo(0.336, 3), expect.closeTo(0.078, 3)]);
    expect(large.position[1]).toBeCloseTo(floor + 0.7, 3);
    // nobody else has it
    expect((await nodesOf(base)).flatMap(n => (n.extras?.['pieces'] as Extras[] | undefined) ?? []).some(p => 'airflow' in p && !String(p['catalogId']).endsWith('table-air-purifier'))).toBe(false);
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
        if (n.extras?.['kind'] !== 'moving') continue;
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

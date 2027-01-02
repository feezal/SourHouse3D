// What docs/feezal-format.md promises under "Installations", field by field, and the two things a reader found wrong: rooms drawn by hand
// that were outdoors, and bins of the wrong kind.
import {Box3, Quaternion, Vector3, type Object3D} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {beforeAll, describe, expect, test} from 'vitest';
import {installationsHouse} from '../dev/installations-house.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {allItemTypes, builtInTypes, itemType, registerItemType, resolveParams} from '../src/catalog/index.ts';
import {portsOf, sunkBy} from '../src/catalog/tech.ts';
import {flowOf} from '../src/geom/flow.ts';
import {lineLength, pieceLengths} from '../src/geom/lines.ts';
import {ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {isInHouse} from '../src/geom/rooms.ts';
import {pt, rad} from '../src/geom/vec.ts';
import {tx} from '../src/i18n/index.ts';
import {feezalGlb, wasteKind} from '../src/io/feezal.ts';
import {directionOf} from '../src/io/feezal-tech.ts';
import {worldMesh} from '../src/io/meshes.ts';
import {addHouseBlock, addWallChain} from '../src/model/commands/index.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import type {HomeDoc, Id, Item, Line, Room} from '../src/model/types.ts';
import {line, P, portType, put, thing, twoStoreys} from './lines-kit.ts';

type V = [number, number, number];
type Extras = Record<string, unknown>;
interface Node { name: string; extras?: Extras; translation?: V; rotation?: number[]; scale?: number[]; children?: number[]; mesh?: number }
interface FileLine { id: Id; name?: string; medium: string; kind: string; role?: string; level: Id; diameter: number; length: number; spacing?: number; color?: string; path: V[]; from: unknown; to: unknown; properties?: object }
interface Port { id: string; medium: string; position: V; name: string; open?: boolean }
interface Piece { id: Id; equipment?: string; sign?: V; tech?: {role: string; media: string[]; category: string | null; gate?: boolean; pump?: boolean; ports: Port[]}; spray?: Extras; tank?: Extras; radio?: Extras; room: Id | null; waste?: {kind: string} }

const file = async (doc: HomeDoc): Promise<Uint8Array<ArrayBuffer>> => (await feezalGlb(doc, new HouseBuilder().build(doc))).glb;
const nodesIn = (glb: Uint8Array): Node[] => (JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {nodes: Node[]}).nodes;
async function read(doc: HomeDoc) {
    const nodes = nodesIn(await file(doc)), house = nodes.find(n => n.extras?.['kind'] === 'house')!.extras!;
    const found = house['installation'] as {version: number; lines: FileLine[]} | undefined, groups = nodes.filter(n => n.extras?.['pieces']);
    const pieces = groups.flatMap(n => (n.extras!['pieces'] as Piece[]).map(p => ({...p, in: n.extras!['kind'] as string})));
    return {
        nodes, house, installation: found, lines: found?.lines ?? [], line: (id: Id) => found!.lines.find(l => l.id === id)!, pieces, piece: (id: Id) => pieces.find(p => p.id === id)!,
        parts: (id: Id) => nodes.filter(n => n.extras?.['kind'] === 'moving' && n.extras['piece'] === id), rooms: nodes.filter(n => n.extras?.['kind'] === 'room').map(n => n.extras!),
    };
}
const near = (v: readonly number[], digits = 2): unknown[] => v.map(x => expect.closeTo(x, digits));
/** a house with nothing in it but a thing */
const only = (type: string, more: Partial<Item> = {}): HomeDoc => {
    const d = emptyHome(), t = itemType(type)!;
    return put(d, {...thing(d.levels[0]!.id, type, 3, 2, {elevation: t.elevation ?? 0, ...t.size, ...more}), id: 'x'});
};

describe('lines', () => {
    const l0 = (d: HomeDoc): Id => d.levels[0]!.id, add = (d: HomeDoc, id: Id, l: Line): HomeDoc => put(d, {...l, id});

    test('say what they are, where they run and how long they are', async () => {
        const d = emptyHome();
        d.levels[0]!.elevation = 0.5;
        add(d, 'a', line(l0(d), [P(0, 0, 1), P(2, 0, 1), P(2, 3, 1.5)], {name: 'Vorlauf Bad', medium: 'heat', kind: 'pipe', diameter: 0.018, role: 'flow', props: {device: 'x1'}}));
        add(d, 'b', line(l0(d), [P(0, 5), P(4, 5)], {medium: 'data', kind: 'cable', diameter: 0.0075, color: '#3A7D44'}));
        const {installation, lines} = await read(d);
        expect(installation!.version).toBe(1);
        expect(Object.keys(installation!)).toEqual(['version', 'lines']);
        expect(lines[0]).toEqual({
            id: 'a', name: 'Vorlauf Bad', named: true, medium: 'heat', kind: 'pipe', role: 'flow', level: l0(d), diameter: 0.018, length: expect.closeTo(2 + Math.hypot(3, 0.5), 3),
            color: expect.stringMatching(/^#[0-9a-f]{6}$/), path: [[0, 1.5, 0], [2, 1.5, 0], [2, 2, 3]], from: null, to: null, properties: {device: 'x1'},
        });
        expect(lines[1]).toEqual({id: 'b', medium: 'data', kind: 'cable', level: l0(d), diameter: 0.0075, length: 4, color: '#3A7D44', path: [[0, 0.5, 5], [4, 0.5, 5]], from: null, to: null});
    });
    test('a drip line says how far apart its emitters are, also when nobody typed it; no other line does', async () => {
        const d = emptyHome();
        for (const [id, more] of [['own', {spacing: 0.5}], ['usual', {}]] as const) add(d, id, line(l0(d), [P(0, 0), P(3, 0)], {medium: 'garden', kind: 'drip', diameter: 0.016, ...more}));
        add(d, 'hose', line(l0(d), [P(0, 2), P(3, 2)], {medium: 'garden', kind: 'hose', spacing: 0.5}));
        const r = await read(d);
        expect([r.line('own').spacing, r.line('usual').spacing]).toEqual([0.5, 0.3]);
        expect(r.line('hose')).not.toHaveProperty('spacing');
    });
    test('a hose has its round bends in the path, its length is the typed one, and a joint on it counts along the path', async () => {
        const d = emptyHome(), points = [P(0, 0), P(2, 0), P(2, 2), P(4, 2), P(4, 4)];
        add(d, 'hose', line(l0(d), points, {medium: 'garden', kind: 'hose', diameter: 0.03}));
        add(d, 'off', line(l0(d), [P(4, 3), P(6, 3)], {medium: 'garden', kind: 'drip', diameter: 0.016}));
        const r = await read(d), {path, length} = r.line('hose'), {line: on, at} = r.line('off').from as {line: Id; at: number};
        expect(length).toBe(8);
        expect(path.length).toBeGreaterThan(points.length + 6);
        expect(on).toBe('hose');
        // by walking along the path as the file has it
        let left = at, here: V = path[0]!;
        for (let i = 1; i < path.length; i++) {
            const a = path[i - 1]!, b = path[i]!, long = Math.hypot(...b.map((v, k) => v - a[k]!)), t = Math.min(1, left / long);
            here = a.map((v, k) => v + (b[k]! - v) * t) as V;
            left -= long;
            if (left <= 0) break;
        }
        expect(here).toEqual(near([4, 0, 3]));
        expect(at).toBeLessThan(7 - 0.05);
    });
    test('ends: at a port, at a thing without ports, on a line, free; a riser meets the line of the storey above', async () => {
        portType('export-two-ports');
        const d = twoStoreys(), [low, high] = d.levels.map(l => l.id) as [Id, Id], up = d.levels[1]!.elevation;
        put(d, {...thing(low, 'export-two-ports', 1, 1), id: 'valve'}, {...thing(low, 'sofa-corner', 5, 5), id: 'sofa'});
        const out = portsOf(d.items['valve']!).find(p => p.id === 'out')!.at;
        add(d, 'riser', line(low, [P(out[0], out[2], out[1]), P(3, 1, out[1]), P(3, 1, up + 0.1)], {from: {item: 'valve', port: 'out'}}));
        add(d, 'above', line(high, [P(3, 1, 0.1), P(6, 1, 0.1)]));
        add(d, 'seat', line(low, [P(3, 1, 1), P(5, 5, 1)], {to: {item: 'sofa'}}));
        add(d, 'lost', line(low, [P(8, 8), P(9, 8)], {from: {item: 'valve', port: 'no-such-port'}}));
        const r = await read(d);
        expect(r.line('riser')).toMatchObject({from: {piece: 'valve', port: 'out'}, to: {line: 'above', at: 0}, level: low});
        expect(r.line('above')).toMatchObject({from: {line: 'riser'}, to: null, level: high});
        expect(r.line('seat')).toMatchObject({from: {line: 'riser', at: expect.closeTo(3 - out[0] + 1 - out[1], 2)}, to: {piece: 'sofa'}});
        expect(r.line('seat').to).toEqual({piece: 'sofa'});
        expect(r.line('lost').from).toEqual({piece: 'valve'});
        // the port and the end of the line at it are the same place
        expect(r.line('riser').path[0]).toEqual(r.piece('valve').tech!.ports.find(p => p.id === 'out')!.position);
    });
    test('what is not in the file is not named in it', async () => {
        portType('export-two-ports');
        const d = twoStoreys(), [low, high] = d.levels.map(l => l.id) as [Id, Id];
        put(d, {...thing(low, 'export-two-ports', 1, 1, {hidden: true}), id: 'off'}, {...thing(high, 'export-two-ports', 1, 1), id: 'upstairs'});
        add(d, 'one', line(low, [P(1, 1), P(3, 1)], {from: {item: 'off'}}));
        add(d, 'two', line(low, [P(1, 1, 2.75), P(1, 3, 2)], {from: {item: 'upstairs'}}));
        add(d, 'gone', line(low, [P(3, 1), P(3, 5)], {hidden: true}));
        add(d, 'high', line(high, [P(0, 0), P(1, 0)]));
        add(d, 'dot', line(low, [P(7, 7), P(7, 7)]));
        expect((await read(d)).lines.map(l => l.id)).toEqual(['one', 'two', 'high']);
        d.levels[1]!.hidden = true;
        const {lines} = await read(d);
        expect(lines.map(l => [l.id, l.from, l.to])).toEqual([['one', null, null], ['two', null, null]]);
    });
    test('a hop through the air: two points, no thickness, no colour of its own', async () => {
        const d = put(emptyHome());
        add(d, 'wifi', line(l0(d), [P(0, 0, 2), P(1, 1, 2), P(3, 4, 1)], {medium: 'data', kind: 'radio', diameter: 0}));
        const {lines: [l]} = await read(d);
        expect(l).toMatchObject({path: [[0, 2, 0], [3, 1, 4]], diameter: 0});
        expect(l).not.toHaveProperty('color');
    });
    test('a medium and a kind of a later version go out as they are', async () => {
        const d = emptyHome();
        add(d, 'new', line(l0(d), [P(0, 0), P(1, 0)], {medium: 'steam' as Line['medium'], kind: 'conduit' as Line['kind']}));
        expect((await read(d)).lines[0]).toMatchObject({medium: 'steam', kind: 'conduit', color: expect.stringMatching(/^#/)});
    });
    test('they have no mesh in the file, and a house without any says nothing of them', async () => {
        const d = emptyHome();
        expect((await read(d)).house).not.toHaveProperty('installation');
        const without = await feezalGlb(d, new HouseBuilder().build(d));
        add(d, 'a', line(l0(d), [P(0, 0), P(300, 0)], {medium: 'garden', kind: 'hose'}));
        expect((await feezalGlb(d, new HouseBuilder().build(d))).stats.triangles).toBe(without.stats.triangles);
    });
});

describe('pieces', () => {
    test('a tap: what it is, where its sign stands, its ports, and whether it is open as drawn', async () => {
        for (const open of [false, true]) {
            const p = (await read(only('outdoor-tap', {rotation: 90, params: {open}}))).piece('x');
            expect(p.equipment).toBe('tap');
            expect(p.sign).toEqual(near([3, 0.61, 2]));
            expect(p.tech).toEqual({
                role: 'pass', media: ['water', 'garden'], category: 'garden', gate: open,
                // its front looks to the left of the plan, so what comes out of the wall comes from the right
                ports: [{id: 'in', medium: 'water', position: near([3.065, 0.56, 2]), name: expect.any(String), direction: 'in'}, {id: 'out', medium: 'garden', position: near([2.956, 0.5, 2]), name: expect.any(String), direction: 'out'}],
            });
        }
    });
    test('a valve box has a gate at each outlet and none of its own, and every lever says which one is its', async () => {
        const r = await read(only('valve-box', {params: {valves: 3, open2: true, lid: true}})), {tech} = r.piece('x');
        expect(tech).not.toHaveProperty('gate');
        expect(tech!.ports.map(p => [p.id, p.open])).toEqual([['in', undefined], ['out1', false], ['out2', true], ['out3', false]]);
        expect(r.parts('x').map(n => [n.extras!['part'], n.extras!['port'], n.extras!['state']])).toEqual([['lever', 'out1', 0], ['lever', 'out2', 1], ['lever', 'out3', 0], ['lid', undefined, 1]]);
    });
    test('which way something runs at a port: by the thing and not by the word alone, and nothing where both ways are normal', async () => {
        const ways = async (type: string, params: Item['params'] = {}): Promise<object> => Object.fromEntries((await read(only(type, {params}))).piece('x').tech!.ports.map(p => [p.id, (p as {direction?: string}).direction]));
        expect(await ways('air-valve', {kind: 'supply'})).toEqual({duct: 'in'});
        expect(await ways('air-valve', {kind: 'extract'})).toEqual({duct: 'out'});
        expect(await ways('grow-tent')).toEqual({supply: 'in', exhaust: 'out'});
        expect(await ways('ventilation-unit')).toEqual({outdoor: 'in', extract: 'in', supply: 'out', exhaust: 'out', feed: 'in'});
        expect(await ways('gas-boiler')).toEqual({gas: 'in', cold: 'in', hot: 'out', flow: 'out', return: 'in'});
        expect(await ways('radiator')).toEqual({flow: 'in', return: 'out'});
        expect(await ways('inverter')).toEqual({pv: 'in', battery: undefined, house: 'out'});
        expect(await ways('battery')).toEqual({feed: undefined});
    });
    test('every port has a direction but those of the network, of a battery and of a junction box', () => {
        const without = builtInTypes().flatMap(t => {
            const params = resolveParams(t), {tech} = t;
            return (tech?.ports?.(t.size, params) ?? []).filter(p => p.medium !== 'data' && !directionOf(tech!, p, params)).map(p => `${t.id} ${p.id}`);
        });
        expect(without.sort()).toEqual(['battery feed', 'inverter battery', 'junction-box down', 'junction-box left', 'junction-box right', 'junction-box up']);
    });
    test('a changeover switch: one of its two sources is always shut, and its handle is the lever of the other one', async () => {
        for (const backup of [false, true]) {
            const r = await read(only('changeover-switch', {elevation: 1.4, params: {backup}}));
            expect(r.piece('x').tech!.ports.map(p => [p.id, p.open])).toEqual([['grid', !backup], ['backup', backup], ['house', undefined]]);
            expect(r.parts('x').filter(n => n.extras!['part'] === 'lever').map(n => [n.extras!['port'], n.extras!['state']])).toEqual([['backup', backup ? 1 : 0]]);
        }
    });
    test('a switching actuator has a switch for each channel and none of its own, and its lights are as drawn', async () => {
        const r = await read(only('switch-actuator', {params: {channels: 3, on2: false}})), {tech} = r.piece('x');
        expect(tech).not.toHaveProperty('gate');
        expect(tech!.ports.map(p => [p.id, p.open])).toEqual([['in', undefined], ['out1', true], ['out2', false], ['out3', true]]);
        expect(r.parts('x').map(n => n.extras!['part'])).toEqual(['led']);
    });
    test('a name is called the person\'s own only where the person has given one', async () => {
        const named = async (type: string, more: Partial<Item> = {}) => { const p = (await read(only(type, more))).piece('x') as unknown as {name: string; named?: true}; return [p.name, p.named]; };
        expect(await named('valve')).toEqual([tx(itemType('valve')!.name), undefined]);
        expect(await named('valve', {name: 'Hahn Garten'})).toEqual(['Hahn Garten', true]);
        // what a drawing was brought along with: the program's own word for the thing, in the other language too
        for (const name of Object.values(itemType('valve')!.name)) expect(await named('valve', {name})).toEqual([name, undefined]);
        const d = emptyHome(), level = d.levels[0]!.id;
        put(d, {...line(level, [P(0, 0), P(1, 0)]), id: 'a'}, {...line(level, [P(0, 1), P(1, 1)], {name: 'Beet'}), id: 'b'});
        const r = await read(d);
        expect(r.line('a')).not.toHaveProperty('named');
        expect(r.line('b')).toMatchObject({name: 'Beet', named: true});
        expect((await read(only('outdoor-tap', {name: 'Hahn'}))).piece('x').tech!.ports.some(p => 'named' in p)).toBe(false);
    });
    test('a pump says so, a thing of a room belongs to no category, one without connections has an empty list', async () => {
        expect((await read(only('garden-pump', {params: {on: true}}))).piece('x').tech).toMatchObject({pump: true, gate: true});
        expect((await read(only('radiator'))).piece('x').tech).toMatchObject({category: null, media: ['heat'], role: 'sink'});
        expect((await read(only('leak-sensor'))).piece('x').tech!.ports).toEqual([]);
        expect((await read(only('sofa-corner'))).piece('x')).not.toHaveProperty('tech');
    });
    test('every type of the building services goes out with all it has', async () => {
        for (const t of allItemTypes().filter(x => x.tech && !x.id.startsWith('export-'))) {
            const r = await read(only(t.id)), p = r.piece('x');
            expect(p, t.id).toMatchObject({equipment: t.tech!.equipment, sign: [expect.any(Number), expect.any(Number), expect.any(Number)], tech: {role: t.tech!.role, media: t.tech!.media}});
            expect([p.tech!.gate !== undefined, p.tech!.pump === true, p.spray !== undefined, p.tank !== undefined, p.radio !== undefined], t.id).toEqual([!!t.tech!.gate, !!t.tech!.pump, !!t.tech!.spray, !!t.tech!.tank, !!t.tech!.reach]);
            for (const q of p.tech!.ports) expect([q.name.length > 1, t.tech!.media.includes(q.medium as never)], `${t.id} ${q.id}`).toEqual([true, true]);
        }
    });
    test('a sprinkler: a sector clockwise on the plan, all round without a gap, or a rectangle', async () => {
        const spray = async (type: string, params: Item['params'], more: Partial<Item> = {}) => (await read(only(type, {elevation: -0.15 - sunkBy(itemType(type)), params: params!, ...more}))).piece('x').spray!;
        const popup = {shape: 'sector', position: near([3, 0.034 - 0.1, 2], 1), reach: 5, rise: expect.any(Number), ground: -0.15}, of = {reach: 5, sector: 90};
        expect(await spray('sprinkler-popup', of)).toEqual({...popup, from: 0, to: expect.closeTo(rad(90), 3)});
        expect(await spray('sprinkler-popup', of, {rotation: 30})).toEqual({...popup, from: expect.closeTo(rad(30), 3), to: expect.closeTo(rad(120), 3)});
        expect(await spray('sprinkler-popup', of, {mirrored: true})).toEqual({...popup, from: expect.closeTo(rad(270), 3), to: expect.closeTo(rad(360), 3)});
        expect(await spray('sprinkler-impact', {sector: 360, reach: 6}, {rotation: 70})).toMatchObject({from: 0, to: 2 * Math.PI});
        expect(await spray('sprinkler-oscillating', {width: 5, length: 8}, {rotation: 90})).toMatchObject({shape: 'box', size: [5, 8], angle: expect.closeTo(Math.PI / 2, 3), ground: -0.15, rise: 2.5, position: near([3, -0.05, 2])});
    });
    test('a tank is filled like a bin, an access point says how far it reaches', async () => {
        const tank = (await read(only('rain-barrel', {elevation: -0.15}))).piece('x').tank as {litres: number; level: {position: V; size: V}; top: V};
        expect(tank.litres).toBeGreaterThan(50);
        expect([tank.level.position[0], tank.level.position[2], tank.top[0], tank.top[2]]).toEqual([3, 2, 3, 2]);
        expect(tank.level.position[1] + tank.level.size[1]).toBeLessThanOrEqual(tank.top[1] + 1e-6);
        for (const id of ['nutrient-tank', 'grow-table']) {
            const t = (await read(only(id))).piece('x').tank as typeof tank;
            expect(t.litres, id).toBeGreaterThan(10);
            expect(t.level.position[1] + t.level.size[1], id).toBeLessThanOrEqual(t.top[1] + 1e-6);
        }
        portType('export-two-ports');
        const ap = itemType('export-two-ports')!;
        registerItemType({...ap, id: 'export-radio', tech: {role: 'pass', media: ['data'], equipment: 'access-point', reach: () => 12}});
        expect((await read(only('export-radio', {elevation: 2}))).piece('x').radio).toEqual({position: [3, 2.3, 2], reach: 12});
    });
});

describe('what is joined without a line', () => {
    const met = (r: Awaited<ReturnType<typeof read>>, id: Id): unknown => (r.piece(id) as unknown as {meets?: unknown}).meets;
    const square = [pt(0, 0), pt(8, 0), pt(8, 4), pt(0, 4)];
    test('all things at one pool name the same id: that of the area, or of the piece', async () => {
        const d = emptyHome(), l = d.levels[0]!.id, add = (id: Id, type: string, x: number, y: number): void => void put(d, {...thing(l, type, x, y, itemType(type)!.size), id});
        d.zones['lake'] = {id: 'lake', levelId: l, kind: 'pool', polygon: square, ...structuredClone(ZONE_DEFAULTS.pool)};
        add('basin', 'pool-above-ground', 20, 2);
        add('tub', 'hot-tub', 30, 2);
        for (const [id, type, x, y] of [['a', 'pool-skimmer', 2, 0], ['b', 'pool-inlet', 6, 4], ['c', 'pool-skimmer', 18.2, 2], ['d', 'pool-inlet', 30, 1], ['alone', 'pool-inlet', 12, 2], ['pump', 'pool-pump', 2, -0.3]] as const) add(id, type, x, y);
        const r = await read(d);
        expect(['a', 'b', 'c', 'd', 'alone', 'pump', 'basin'].map(id => met(r, id))).toEqual([{kind: 'pool', id: 'lake'}, {kind: 'pool', id: 'lake'}, {kind: 'pool', id: 'basin'}, {kind: 'pool', id: 'tub'}, undefined, undefined, undefined]);
        // an area without a name is no room of the file, one with a name is, by that id
        expect(r.rooms.map(x => x['id'])).not.toContain('lake');
        d.zones['lake']!.name = 'Pool';
        expect((await read(d)).rooms.map(x => x['id'])).toContain('lake');
        // one that is deactivated is none
        d.zones['lake']!.hidden = true;
        expect(met(await read(d), 'a')).toBeUndefined();
    });
    test('a pump names the tank it stands in', async () => {
        const d = emptyHome(), l = d.levels[0]!.id;
        put(d, {...thing(l, 'nutrient-tank', 2, 2, itemType('nutrient-tank')!.size), id: 'tank'}, {...thing(l, 'submersible-pump', 2, 2, itemType('submersible-pump')!.size), id: 'in'}, {...thing(l, 'submersible-pump', 4, 2, itemType('submersible-pump')!.size), id: 'out'});
        const r = await read(d);
        expect([met(r, 'in'), met(r, 'out'), met(r, 'tank')]).toEqual([{kind: 'tank', id: 'tank'}, undefined, undefined]);
    });
});

describe('parts', () => {
    const scene = async (d: HomeDoc): Promise<Object3D[]> => {
        const glb = await file(d), {scene: s} = await new GLTFLoader().parseAsync(glb.buffer, ''), out: Object3D[] = [];
        s.updateMatrixWorld(true);
        s.traverse(o => { if (o.userData['kind'] === 'moving') out.push(o); });
        return out;
    };
    test('whatever opens stands open when its motion is followed all the way, also turned and mirrored', async () => {
        let seen = 0;
        for (const t of allItemTypes().filter(x => x.tech && !x.tech.equipment.startsWith('wallbox'))) for (const more of [{}, {rotation: 30}, {mirrored: true}, {mirrored: true, rotation: 200}]) {
            const d = only(t.id, more), parts = new HouseBuilder().build(d).parts.filter(p => p.motion && !p.work);
            if (!parts.length) continue;
            const open = new Box3(), is = new Box3();
            for (const p of parts) { const m = worldMesh(p, 1).positions; for (let i = 0; i < m.length; i += 3) open.expandByPoint(new Vector3(m[i], m[i + 1], m[i + 2])); }
            for (const o of await scene(d)) {
                const m = o.userData['motion'] as {type: string; axis?: V; turn?: number; by?: V} | undefined, s = o.userData['state'] as number;
                if (!m) continue;
                seen++;
                if (m.type === 'slide') o.position.add(new Vector3(...m.by!).multiplyScalar(1 - s));
                else o.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(...m.axis!), m.turn!));
                o.updateMatrixWorld(true);
                is.union(new Box3().setFromObject(o, true));
            }
            for (const k of ['min', 'max'] as const) expect(is[k].distanceTo(open[k]), `${t.id} ${JSON.stringify(more)} ${k}`).toBeLessThan(0.003);
        }
        expect(seen).toBeGreaterThan(30);
    });
    test('names: lever, riser, lid, door', async () => {
        const names = async (type: string) => (await read(only(type))).parts('x').filter(n => n.extras!['motion']).map(n => n.extras!['part']);
        for (const [type, name] of [['valve', 'lever'], ['gas-entry', 'lever'], ['water-entry', 'lever'], ['outdoor-tap', 'lever'], ['solenoid-valve', 'lever'], ['sprinkler-popup', 'riser'], ['distribution-board', 'door']] as const) expect(await names(type), type).toEqual([name]);
    });
    test('what turns says about which line, and its node lies on that', async () => {
        const at = async (type: string, part: string, more: Partial<Item> = {}) => {
            const n = (await read(only(type, more))).parts('x').find(x => x.extras!['part'] === part)!;
            expect(n.extras).not.toHaveProperty('motion');
            expect(n.extras).not.toHaveProperty('state');
            return {work: n.extras!['work'], at: n.translation!};
        };
        const disc = await at('electricity-meter', 'disc', {params: {kind: 'disc'}, rotation: 90});
        expect(disc.work).toEqual({spin: [0, 1, 0]});
        expect(disc.at).toEqual(near([3 - 0.004, 1.3896, 2], 3));
        // the star of a water meter is not in the middle of its dial
        expect((await at('water-meter', 'wheel', {elevation: 0.9})).at).toEqual(near([3.012, 1.0037, 2.011], 3));
        expect((await at('water-meter', 'wheel', {elevation: 0.9, mirrored: true})).at).toEqual(near([2.988, 1.0037, 2.011], 3));
        const head = await at('sprinkler-impact', 'head', {rotation: 45});
        expect(head.work).toEqual({spin: [0, 1, 0]});
        expect([head.at[0], head.at[2]]).toEqual(near([3, 2], 4));
        const tube = await at('sprinkler-oscillating', 'tube', {rotation: 90});
        expect(tube.work).toEqual({spin: [0, 0, 1], swing: 0.785});
        expect(tube.at).toEqual(near([3, 0.06, 2], 4));
    });
    test('lights are parts of their own, and nothing of them is left in the piece', async () => {
        for (const type of ['valve', 'circulation-pump', 'battery', 'soil-sensor']) for (const on of [true, false]) {
            const d = only(type, {params: {on, open: on, drive: 'motor'}}), r = await read(d), led = r.parts('x').filter(n => n.extras!['part'] === 'led');
            expect(led.map(n => n.extras), `${type} ${on}`).toEqual([{kind: 'moving', piece: 'x', part: 'led'}]);
            const built = new HouseBuilder().build(d).parts, [whole, lit] = [built.filter(p => !p.motion), built.filter(p => p.ref.part === 'led')].map(l => l.reduce((s, p) => s + p.mesh.positions.length / 3, 0));
            expect(Object.values((r.piece('x') as unknown as {ranges: Record<string, number[]>}).ranges).reduce((s, x) => s + x[1]!, 0), type).toBe(whole! - lit!);
        }
    });
    test('the flame of a boiler is there in both states, with a scale of 0 when it is off', async () => {
        const flame = async (on: boolean) => (await read(only('gas-boiler', {params: {on}}))).parts('x').filter(n => n.extras!['part'] === 'flame');
        const [burning, ...more] = await flame(true), [off] = await flame(false);
        expect(more).toEqual([]);
        expect(burning).not.toHaveProperty('scale');
        expect(off).toMatchObject({scale: [0, 0, 0], translation: burning!.translation, extras: {kind: 'moving', piece: 'x', part: 'flame'}});
    });
    test('a wall box stays as it was: its own cables and lights, no second ones', async () => {
        const r = await read(only('wallbox'));
        expect(r.piece('x')).toMatchObject({charger: {points: [{plugged: false}]}, equipment: 'wallbox'});
        expect(r.parts('x').map(n => [n.extras!['part'], n.extras!['point']])).toEqual([['cable', 1], ['led', 1]]);
    });
});

describe('the example house with everything', () => {
    let doc: HomeDoc, r: Awaited<ReturnType<typeof read>>;
    beforeAll(async () => { doc = installationsHouse(true); r = await read(doc); });
    test('every line is there, and whatever an end names as well', () => {
        expect(r.lines.map(l => l.id)).toEqual(Object.keys(doc.lines));
        expect(new Set(r.lines.map(l => l.medium)).size).toBeGreaterThanOrEqual(6);
        for (const l of r.lines) for (const e of [l.from, l.to] as ({piece: Id; port?: string} | {line: Id; at: number} | null)[]) {
            if (e && 'piece' in e) expect(e.port === undefined || r.piece(e.piece).tech!.ports.some(p => p.id === e.port), l.id).toBe(true);
            else if (e) expect(e.at, l.id).toBeLessThanOrEqual(pieceLengths(r.line(e.line).path.map(([x, z, y]) => ({x, y, z}))).reduce((s, v) => s + v, 0) + 0.02);
        }
        for (const l of r.lines) expect(l.length, l.id).toBeCloseTo(lineLength(doc.lines[l.id]!), 2);
    });
    test('the level ids are those of the file', () => {
        const levels = r.nodes.filter(n => n.extras?.['kind'] === 'level').map(n => n.extras!['id']);
        for (const l of r.lines) expect(levels).toContain(l.level);
    });
    test('what has to run in it runs: the pool, what grows, the beds, the air and the network; what is switched off stands still', () => {
        const {lines} = flowOf(doc), runs = (...ids: Id[]) => Object.fromEntries(ids.map(id => [id, lines.has(id)])), all = (v: boolean, ...ids: Id[]) => expect(runs(...ids)).toEqual(Object.fromEntries(ids.map(id => [id, v])));
        all(true, 'pool-suction', 'pool-pressure', 'pool-solar', 'pool-warm', 'pool-salt', 'pool-clean', 'pool-acid', 'grow-up', 'grow-down', 'channel-up', 'channel-down', 'grow-feed', 'beds-1', 'beds-2', 'beds-drip', 'beds-drip-3', 'cistern-suction', 'micro', 'micro-to-2');
        all(true, 'power-changeover', 'power-office', 'power-ups', 'power-socket', 'power-heater', 'air-outdoor', 'air-exhaust', 'air-supply', 'air-extract', 'data-entry', 'data-wan', 'data-switch', 'data-access-point', 'data-tv', 'data-server', 'wifi-repeater', 'sat-dish');
        all(false, 'basin-suction', 'basin-pressure', 'basin-clean', 'beds-cart', 'grow-air', 'zone-3');
    });
    test('has nearly every kind of thing the lines are for', () => {
        const here = new Set(r.pieces.flatMap(p => (p.equipment ? [p.equipment] : [])));
        expect(here.size).toBeGreaterThan(55);
    });
    test('two builds of it are the same file', async () => expect(Buffer.from(await file(installationsHouse(true))).equals(Buffer.from(await file(doc)))).toBe(true));
});

describe('rooms drawn by hand', () => {
    const drawn = (d: HomeDoc, id: Id, levelId: Id, [x0, y0, x1, y1]: [number, number, number, number], more: Partial<Room> = {}): Room => (d.rooms[id] = {
        id, levelId, name: id, auto: false, polygon: [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)], floor: {material: 'parquet'}, ceiling: {material: 'paint'}, ...more});
    const block = (): HomeDoc => { const d = emptyHome(); addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: null, roof: 'none'}); return d; };
    const sofa = (d: HomeDoc, id: Id, levelId: Id, x: number, y: number): void => void put(d, {...thing(levelId, 'sofa-corner', x, y, itemType('sofa-corner')!.size), id});

    test('between the walls they are indoors, and so is what stands in them; a terrace is not', async () => {
        const d = block(), l = d.levels[0]!.id;
        drawn(d, 'plot', l, [-5, -5, 15, 20]);
        drawn(d, 'living', l, [0.5, 0.5, 6, 7]);
        drawn(d, 'terrace', l, [2, 8, 8, 11]);
        sofa(d, 'in', l, 3, 3);
        sofa(d, 'out', l, 5, 9.5);
        put(d, {...thing(l, 'bin', 4, 6, itemType('bin')!.size), id: 'bin'});
        d.barriers['rail'] = {id: 'rail', levelId: l, kind: 'railing', points: [pt(1, 5), pt(4, 5)], height: 1, elevation: 0};
        const r = await read(d);
        expect(Object.fromEntries(r.rooms.map(x => [x['id'], x['outdoor']]))).toEqual({plot: true, living: false, terrace: true});
        expect(r.piece('in')).toMatchObject({in: 'furniture', room: 'living'});
        expect(r.piece('bin')).toMatchObject({in: 'furniture', room: 'living'});
        expect(r.piece('rail')).toMatchObject({in: 'furniture', room: 'living'});
        expect(r.piece('out').in).toBe('outdoor');
        expect(r.pieces.map(p => p.id).toSorted()).toEqual(['bin', 'in', 'out', 'rail']);
    });
    test('where the walls do not meet, the storey above or the one below and a roof say it', () => {
        const d = block(), low = d.levels[0]!;
        const up = newLevel('up', low.elevation + 2.75), top = newLevel('top', low.elevation + 5.5), ring = [pt(0, 0), pt(10, 0), pt(10, 8), pt(0, 8)];
        d.levels.push(up, top);
        addWallChain(d, up.id, [...ring, ring[0]!]);
        for (const w of Object.values(d.walls)) if (w.levelId === low.id && w.a.x < 0.5 && w.b.x < 0.5) delete d.walls[w.id];
        const inside = (id: Id, level: Id, box: [number, number, number, number]): boolean => isInHouse(d, drawn(d, id, level, box));
        expect(inside('cellar', low.id, [1, 1, 9, 7])).toBe(true);
        expect(inside('yard', low.id, [1, 9, 9, 14])).toBe(false);
        expect(inside('attic', top.id, [1, 1, 9, 7])).toBe(false);
        const body = block();
        addHouseBlock(body, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.5});
        d.roofs['r'] = {...Object.values(body.roofs)[0]!, id: 'r', levelId: top.id};
        expect(inside('attic', top.id, [1, 1, 9, 7])).toBe(true);
        expect(inside('balcony', top.id, [1, 8, 9, 10])).toBe(false);
    });
});

test('a bin that was left at residual waste goes by an unmistakable name', async () => {
    for (const [name, kind] of [['Papiertonne', 'paper'], ['Altpapier', 'paper'], ['Biotonne', 'organic'], ['Bio', 'organic'], ['Biomüll hinten', 'organic'], ['Gelbe Tonne', 'packaging'], ['Wertstofftonne', 'packaging'], ['Altglas', 'glass'],
        ['Restmüll', 'residual'], ['Tonne 1', 'residual'], ['', 'residual'], ['Papierkorb', 'residual'], ['Blaue Tonne', 'residual'], ['Papier und Bio', 'residual'], ['Mülltonne', 'residual'], ['Biologieraum', 'residual'], ['Paper bin', 'paper'], ['Food waste', 'organic']] as const) {
        expect(wasteKind('residual', name), name).toBe(kind);
    }
    // what somebody chose stands
    expect(wasteKind('packaging', 'Papiertonne')).toBe('packaging');
    expect((await read(only('bin', {name: 'Papiertonne'}))).piece('x').waste!.kind).toBe('paper');
    expect((await read(only('bin', {name: 'Papiertonne', params: {waste: 'bio'}}))).piece('x').waste!.kind).toBe('organic');
    expect((await read(only('bin'))).piece('x').waste!.kind).toBe('residual');
});

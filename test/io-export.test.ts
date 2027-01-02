import {strFromU8, unzipSync} from 'fflate';
import {XMLParser, XMLValidator} from 'fast-xml-parser';
import {describe, expect, test} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import {keyhole} from '../src/io/sh3d-walls.ts';
import {area} from '../src/geom/vec.ts';
import {exportHouse} from './io-house.ts';
import {installationsHouse} from '../dev/installations-house.ts';
import {lineFinish} from '../src/catalog/tech.ts';
import {finishLook} from '../src/materials/index.ts';

interface Node { name: string; extras?: Record<string, unknown>; children?: number[]; mesh?: number; translation?: number[] }
interface Gltf {
    nodes: Node[]; meshes: {primitives: {attributes: Record<string, number>; indices: number; targets?: object[]}[]}[]; accessors: {count: number}[];
    images?: object[]; bufferViews: {byteOffset: number; byteLength: number}[]; buffers: {byteLength: number}[];
}
function json(glb: Uint8Array): Gltf {
    const dv = new DataView(glb.buffer), n = dv.getUint32(12, true);
    expect(dv.getUint32(8, true)).toBe(glb.length);
    return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + n))) as Gltf;
}
const doc = exportHouse(), model = new HouseBuilder().build(doc);

test('the feezal GLB: ids of the document, ranges that fit, leaves at their hinges', async () => {
    const g = json((await feezalGlb(doc, model)).glb), kinds = (k: string) => g.nodes.filter(n => n.extras?.['kind'] === k);
    expect(kinds('house')[0]!.extras).toMatchObject({format: 'feezal-house/1', source: {app: 'SourHouse3D'}});
    expect(kinds('level').map(n => n.extras!['id'])).toEqual(doc.levels.map(l => l.id));
    expect(kinds('room').map(n => n.extras!['id'])).toEqual(expect.arrayContaining([...Object.keys(doc.rooms), 'z-lawn']));
    const ids = new Set<string>();
    for (const k of ['furniture', 'outdoor', 'openings', 'lights']) {
        for (const n of kinds(k)) {
            const pieces = n.extras!['pieces'] as {id: string; ranges: Record<string, [number, number]>}[] | undefined;
            if (!pieces) continue;
            const mesh = g.meshes[g.nodes[n.children![0]!]!.mesh!]!;
            const count = mesh.primitives.reduce((s, p) => s + g.accessors[p.attributes['POSITION']!]!.count, 0);
            expect(pieces.flatMap(p => Object.values(p.ranges)).reduce((s, r) => s + r[1], 0)).toBe(count);
            for (const p of pieces) ids.add(p.id);
        }
    }
    for (const id of [...Object.keys(doc.items), ...Object.keys(doc.openings).filter(o => o !== 'o-pass'), 's1']) expect(ids, id).toContain(id);
    const leaf = kinds('leaf').find(n => n.extras!['piece'] === 'o-door')!;
    expect(leaf.extras).toMatchObject({type: 'hinge', side: 1, index: 1});
    expect(Math.abs(leaf.extras!['turn'] as number)).toBeCloseTo(Math.PI / 2, 2);
    expect(leaf.translation![1]).toBeCloseTo(0, 3);
    expect((kinds('window').find(n => n.extras!['id'] === 'o-win')!.extras!['shutter'] as {size: number[]}).size[1]).toBeGreaterThan(1);
    // curtains gather: a morph target
    expect(kinds('moving').length).toBeGreaterThan(0);
    expect(g.meshes.some(m => m.primitives.some(p => p.targets))).toBe(true);
});

test('furniture is thinned to its budget', async () => {
    // without the garden: what grows there is not furniture and stays as it is
    const bare = {...doc, zones: {}, barriers: {}}, house = new HouseBuilder().build(bare);
    const full = await feezalGlb(bare, house), thin = await feezalGlb(bare, house, {budget: 6000});
    expect(thin.stats.triangles).toBeLessThan(full.stats.triangles * 0.8);
});

test('the plain GLB has a node per thing and its pictures', async () => {
    let painted = 0;
    const {glb} = await modelGlb(doc, model, async () => {
        painted++;
        return {bytes: new Uint8Array(8), mime: 'image/png'};
    });
    const g = json(glb);
    expect(painted).toBeGreaterThan(2);
    expect(g.images!.length).toBe(painted);
    expect(g.nodes.some(n => n.name === 'Küche Nord')).toBe(true);
    const last = g.bufferViews.at(-1)!;
    expect(last.byteOffset + last.byteLength).toBeLessThanOrEqual(g.buffers[0]!.byteLength);
});

test('the .sh3d file: valid XML, every content there, joins named on both walls, gables cut at the ridge', async () => {
    const files = unzipSync(await sh3dFile(doc, model, async () => ({bytes: new Uint8Array(8), mime: 'image/png'})));
    const xml = strFromU8(files['Home.xml']!);
    expect(XMLValidator.validate(xml)).toBe(true);
    const list = ['wall', 'room', 'point', 'level', 'pieceOfFurniture', 'doorOrWindow', 'light', 'texture', 'sash'];
    const {home} = new XMLParser({ignoreAttributes: false, attributeNamePrefix: '', isArray: (n, _p, _l, attribute) => !attribute && list.includes(n)}).parse(xml) as {home: Record<string, Record<string, unknown>[]>};
    expect(home['name']).toBe('Prüfhaus & Co. <1>.sh3d');
    const pieces = [...home['pieceOfFurniture']!, ...home['doorOrWindow']!, ...home['light']!];
    for (const p of pieces) {
        expect(files[p['model'] as string], String(p['id'])).toBeDefined();
        expect(files[p['icon'] as string]).toBeDefined();
        const obj = strFromU8(files[p['model'] as string]!), v = [...obj.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map(m => m.slice(1).map(Number));
        // a model fills its piece, so that nobody scales it
        for (const [k, size] of [[0, 'width'], [1, 'height'], [2, 'depth']] as const) {
            expect(Math.max(...v.map(q => q[k]!)) - Math.min(...v.map(q => q[k]!)), `${String(p['id'])} ${size}`).toBeCloseTo(Number(p[size]), 1);
        }
    }
    const walls = new Map(home['wall']!.map(w => [w['id'] as string, w]));
    expect([...walls.keys()].filter(id => id.includes('~')).length).toBe(2);
    for (const [id, w] of walls) {
        for (const key of ['wallAtStart', 'wallAtEnd']) {
            const other = w[key] === undefined ? undefined : walls.get(w[key] as string)!;
            if (other) expect([other['wallAtStart'], other['wallAtEnd']]).toContain(id);
        }
    }
    const door = home['doorOrWindow']!.find(p => p['id'] === 'o-door')!;
    expect(door['sash']).toHaveLength(1);
    expect(strFromU8(files[door['model'] as string]!)).toContain('g sweethome3d_opening_on_hinge_1');
});

test('a hole in a room becomes a cut in its outline', () => {
    const square = (a: number, b: number) => [{x: a, y: a}, {x: b, y: a}, {x: b, y: b}, {x: a, y: b}];
    const ring = keyhole(square(0, 10), [square(4, 6), square(1, 2)]);
    expect(ring).toHaveLength(4 + 6 + 6);
    expect(area(ring)).toBeCloseTo(100 - 4 - 1);
});

test('a wooden front door: with its grain in the .sh3d and the GLB, as its colour in feezal and when it comes back', async () => {
    const oak = {material: 'wood', params: {species: 'oak-white'}}, wooden = {...doc, openings: structuredClone(doc.openings)};
    Object.assign(wooden.openings['o-door']!, {leafColor: oak, frameColor: oak});
    const house = new HouseBuilder().build(wooden), png = async () => ({bytes: new Uint8Array(8), mime: 'image/png' as const});
    const bytes = await sh3dFile(wooden, house, png), files = unzipSync(bytes), xml = strFromU8(files['Home.xml']!);
    const entry = /model='([^']+)'/.exec(/<doorOrWindow [^>]*id='o-door'[^>]*>/.exec(xml.replaceAll('"', "'"))![0])![1]!;
    expect(strFromU8(files[entry.replace('.obj', '.mtl')]!)).toMatch(/newmtl wood_\d+[^]*map_Kd wood_\d+\.png/);
    const names = (glb: Uint8Array) => (json(glb) as unknown as {materials: {name: string}[]}).materials.map(m => m.name);
    expect(names((await modelGlb(wooden, house, png)).glb)).toContain('Wood');
    expect((await feezalGlb(wooden, house)).glb.length).toBeGreaterThan(1000);
    const back = Object.values((await importHome(bytes)).doc.openings).filter(o => o.kind === 'door' && o.leafColor === '#cdb491');
    expect(back).toHaveLength(1);
    expect(back[0]!.frameColor).toBe('#cdb491');
});

test('notes on the house are for its people: no export has them', async () => {
    const secret = 'NOTIZ-7K', noted = {...doc, notes: [{id: 'n1', text: secret}]}, built = new HouseBuilder().build(noted);
    const has = (bytes: Uint8Array): boolean => strFromU8(bytes, true).includes(secret);
    expect(has((await feezalGlb(noted, built)).glb)).toBe(false);
    const files = unzipSync(await sh3dFile(noted, built, async () => ({bytes: new Uint8Array(8), mime: 'image/png'})));
    expect(Object.keys(files).length).toBeGreaterThan(0);
    for (const f of Object.values(files)) expect(has(f)).toBe(false);
});

describe('pipes, hoses and cables', () => {
    const lined = installationsHouse(), house = new HouseBuilder().build(lined), blank = async () => ({bytes: new Uint8Array(8), mime: 'image/png' as const});
    const laid = Object.values(lined.lines).filter(l => l.kind !== 'radio');

    test('are pieces of their storey in the .sh3d, and come back from it at their place', async () => {
        const off = {...lined, lines: {...lined.lines, 'data-tv': {...lined.lines['data-tv']!, hidden: true}}};
        const bytes = await sh3dFile(off, new HouseBuilder().build(off), blank), xml = strFromU8(unzipSync(bytes)['Home.xml']!).replaceAll('"', "'");
        const tags = [...xml.matchAll(/<pieceOfFurniture [^>]*catalogId='SourHouse3D#line-[^>]*>/g)].map(m => m[0]), of = (id: string) => tags.find(x => x.includes(`id='${id}'`))!;
        expect(tags).toHaveLength(laid.length);
        expect(of('hose-main')).toContain("level='ground'");
        expect(of('hose-main')).toContain("name='Hose to the valve box'");
        expect(of('gas-1')).toContain("level='cellar'");
        expect(tags.filter(x => x.includes("visible='false'"))).toEqual([of('data-tv')]);
        const back = Object.values((await importHome(bytes)).doc.items).filter(i => laid.some(l => l.name === i.name));
        expect(back).toHaveLength(laid.length);
        const xs = lined.lines['hose-main']!.points.map(p => p.x), hose = back.find(i => i.name === 'Hose to the valve box')!;
        expect(hose.x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 1);
    });
    test('are in the GLB with their colour and a name', async () => {
        const g = json((await modelGlb(lined, house, blank)).glb) as Gltf & {materials: {pbrMetallicRoughness: {baseColorFactor?: number[]}}[]; meshes: {primitives: {material: number}[]}[]};
        const nodes = g.nodes.filter(n => n.extras?.['kind'] === 'line');
        expect(nodes.map(n => n.extras!['id']).toSorted()).toEqual(laid.map(l => l.id).toSorted());
        const red = nodes.find(n => n.extras!['id'] === 'spare-hose')!, holder = red.mesh === undefined ? g.nodes[red.children![0]!]! : red, material = g.materials[g.meshes[holder.mesh!]!.primitives[0]!.material]!;
        const [r, green, b] = material.pbrMetallicRoughness.baseColorFactor!;
        expect(finishLook(lineFinish(lined.lines['spare-hose']!)!).color).toBe('#c8372d');
        expect(r).toBeGreaterThan(4 * Math.max(green!, b!));
        const nameless = {...lined, lines: {x: {...lined.lines['hose-main']!, id: 'x', name: undefined}}} as unknown as typeof lined;
        expect(json((await modelGlb(nameless, new HouseBuilder().build(nameless), blank)).glb).nodes.find(n => n.extras?.['id'] === 'x')!.name).toMatch(/Gartenschlauch|Garden hose/);
    });
});

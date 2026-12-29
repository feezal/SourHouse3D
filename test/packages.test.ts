import {strToU8, zipSync} from 'fflate';
import {expect, test} from 'vitest';
import {resolveParams} from '../src/catalog/index.ts';
import {importModel, readAsset} from '../src/io/sh3d-import/read-asset.ts';
import type {ItemType} from '../src/catalog/types.ts';
import {finishLook} from '../src/materials/index.ts';
import {checkPieces} from '../src/packages/check.ts';
import {compareVersions, openPackage, withoutFiles, writePackage} from '../src/packages/file.ts';
import {LIMITS, MATERIALS, type PackageDef} from '../src/packages/format.ts';
import {compile} from '../src/packages/formula.ts';
import {GlbError, readPlainGlb} from '../src/packages/glb.ts';
import {packLone} from '../src/packages/lone.ts';
import {report} from '../src/packages/for-node.ts';
import {tintOf} from '../src/packages/picture.ts';
import {findJson, readPackage} from '../src/packages/read.ts';
import {readModel} from '../src/packages/read-model.ts';
import {pieceOf, recipeType, typeOf} from '../src/packages/type.ts';
import {patched, testGlb} from './packages-kit.ts';

type Json = Record<string, unknown>;
const model = (more: Json = {}): Json => ({
    id: 'thing', name: 'Thing', category: 'living', size: {width: 500, depth: 400, height: 300}, surfaces: [{id: 'body', name: 'Body', material: 'wood'}],
    shapes: [{shape: 'box', surface: 'body', size: ['width', 'height', 'depth']}], ...more,
});
const pack = (m: Json | Json[] = model(), more: Json = {}): Json => ({format: 'sourhouse-models/1', id: 'things', author: 'A', license: 'CC0-1.0', models: Array.isArray(m) ? m : [m], ...more});
const paths = (v: unknown, grave = true): string[] => readPackage(v).problems.filter(p => p.grave === grave).map(p => p.path);
const typeFor = (v: Json): ItemType => {
    const {pack: p, problems} = readPackage(v);
    expect(problems.filter(x => x.grave)).toEqual([]);
    return recipeType(pieceOf(p!, p!.models[0]!, new Map()));
};
const boundsOf = (x: ItemType, size = x.size, params = {}) => {
    const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
    for (const p of x.build(size, resolveParams(x, params))) p.mesh.positions.forEach((v, i) => {
        const w = v + (p.pivot?.[i % 3 as 0] ?? 0);
        min[i % 3] = Math.min(min[i % 3]!, w);
        max[i % 3] = Math.max(max[i % 3]!, w);
    });
    const r = (v: number[]) => v.map(x => Math.round(x * 1000) / 1000 + 0);
    return {min: r(min), max: r(max)};
};

test('formulas count, compare and choose, and are nothing but numbers', () => {
    const scope = new Map<string, readonly string[] | null>([['width', null], ['style', ['round', 'square']]]), f = (s: string, width = 100, style = 0) => compile(s, scope)({width, style});
    expect(f('width / 2 - 2 * 3')).toBe(44);
    expect(f('-width + 3 * (2 - -1)')).toBe(-91);
    expect(f("if(style == 'square' and width >= 100, 7, 8)", 100, 1)).toBe(7);
    expect(f("if(style != 'square' or not width, 7, 8)", 0, 1)).toBe(7);
    expect(f('round(sin(30) * 100) + max(1, 2, 3) + floor(0.3 / 0.1)')).toBe(56);
    for (const bad of ['', 'widht', 'width +', 'constructor', '__proto__', 'width.x', 'alert(1)', 'style', "'a'", "style == 'oval'", 'min(1)', '('.repeat(60) + '1' + ')'.repeat(60), 'width width', '1 = 1', 'a[0]', 'this', 'x'.repeat(400)]) expect(() => f(bad), bad).toThrow();
});

test('every mistake is told with its place, and what is not known is left out', () => {
    expect(readPackage(pack()).problems).toEqual([]);
    expect(paths(pack(model({size: {width: '50', depth: 400, height: 300}})))).toEqual(['models[0].size.width']);
    expect(paths(pack(model({category: 'chairs', shapes: [{shape: 'bix'}, {shape: 'box', surface: 'top', size: [1, 'widht', 2]}]})))).toEqual(['models[0].category', 'models[0].shapes[0].shape', 'models[0].shapes[1].surface', 'models[0].shapes[1].size[1]']);
    const odd = readPackage(pack(model({colour: 'red'}), {homepage: 'x'}));
    expect(odd.problems.map(p => [p.path, p.grave])).toEqual([['homepage', false], ['models[0].colour', false]]);
    expect(JSON.stringify(odd.pack)).not.toMatch(/red|homepage/);
    expect(readPackage(pack(model({size: {width: 0.5, depth: 0.4, height: 0.3}}))).problems.some(p => p.right.includes('millimetres'))).toBe(true);
    expect(paths(pack(undefined, {format: 'sourhouse-models/2'}))).toEqual(['format']);
    for (const v of [null, 3, 'x', [], {}, {format: 'sourhouse-models/1'}, pack([]), pack(model({shapes: {}})), pack(model({glb: 'x.glb'}))]) expect(readPackage(v).pack).toBeNull();
});
test('names from outside do no harm', () => {
    const v = JSON.parse('{"format":"sourhouse-models/1","id":"__proto__","author":"<img src=x onerror=alert(1)>\\u202e","license":"CC0-1.0","__proto__":{"x":1},"models":[]}') as unknown;
    expect(readPackage(v).pack).toBeNull();
    expect(({} as Json)['x']).toBeUndefined();
    for (const id of ['../x', 'a/b', 'A', 'constructor', 'x'.repeat(80), '-a']) expect(paths(pack(undefined, {id})), id).toEqual(['id']);
    for (const glb of ['../x.glb', '/x.glb', 'a/../b.glb', 'http://x/y.glb', 'x.png']) expect(paths(pack(model({shapes: undefined, surfaces: undefined, glb}))), glb).toContain('models[0].glb');
});
test('a package has limits, whatever is made of it', async () => {
    const boxes = (n: number) => Array.from({length: n}, () => ({shape: 'box', surface: 'body', size: [10, 10, 10]}));
    expect(paths(pack(model({shapes: boxes(LIMITS.shapes + 1)})))).not.toEqual([]);
    let deep: Json = boxes(1)[0]!;
    for (let i = 0; i < LIMITS.depth + 2; i++) deep = {shape: 'group', shapes: [deep]};
    expect(paths(pack(model({shapes: [deep]})))).not.toEqual([]);
    // a small text that would make a million boxes
    const bomb = {shape: 'repeat', count: 200, index: 'a', shapes: [{shape: 'repeat', count: 200, index: 'b', shapes: [{shape: 'repeat', count: 200, index: 'c', shapes: boxes(1)}]}]};
    const {pack: p} = readPackage(pack(model({shapes: [bomb]}))), before = Date.now(), {problems} = await checkPieces(p!, new Map());
    expect(problems.some(x => x.grave)).toBe(true);
    expect(Date.now() - before).toBeLessThan(3000);
    // in a house it is a box then, and the house opens
    expect(boundsOf(recipeType(pieceOf(p!, p!.models[0]!, new Map())))).toEqual({min: [-0.25, 0, -0.2], max: [0.25, 0.3, 0.2]});
    expect(openPackage(new Uint8Array(LIMITS.file + 1)).problems[0]!.wrong).toContain('MB');
});
test('ZIP files: only what is named is unpacked, and none grows without end', () => {
    const glb = testGlb([{name: 'A', at: [0, 0, 0], size: [0.5, 0.3, 0.4]}]), v = pack({...model(), shapes: undefined, surfaces: undefined, glb: 'a.glb'});
    const zip = (files: Record<string, Uint8Array>) => openPackage(zipSync(files));
    const good = zip({'models.json': strToU8(JSON.stringify(v)), 'a.glb': glb, 'readme.txt': strToU8('hello')});
    expect(good.pack?.id).toBe('things');
    expect([...good.files.keys()]).toEqual(['a.glb']);
    expect(good.problems.map(p => [p.path, p.grave])).toEqual([['readme.txt', false]]);
    expect(zip({'models.json': strToU8(JSON.stringify(v))}).pack).toBeNull();
    expect(zip({'x/models.json': strToU8('{}')}).problems[0]!.right).toContain('folder');
    expect(zip({'models.json': new Uint8Array(LIMITS.text + 1).fill(32)}).pack).toBeNull();
    expect(zip({'models.json': strToU8(JSON.stringify(v)), 'a.glb': new Uint8Array(LIMITS.unpacked + 1)}).pack).toBeNull();
    expect(zip(Object.fromEntries(Array.from({length: LIMITS.entries * 2 + 2}, (_, i) => [`${i}`, new Uint8Array(1)]))).pack).toBeNull();
    expect(openPackage(strToU8('PK nonsense')).pack).toBeNull();
    // a text cannot bring a file along
    expect(withoutFiles(openPackage(strToU8(JSON.stringify(v)))).pack).toBeNull();
});
test('the JSON is found in what an AI answers', () => {
    const text = JSON.stringify(pack(), null, 2);
    for (const s of [text, `Here it is:\n\n\`\`\`json\n${text}\n\`\`\`\nHave fun {really}!`, `Sure! ${text} Enjoy.`, `\ufeff${text}`]) expect(JSON.parse(findJson(s))).toEqual(pack());
});
test('what was read once reads the same again, and the same package is the same bytes', () => {
    const glb = testGlb([{name: 'A', at: [0, 0, 0], size: [0.5, 0.3, 0.4]}]);
    const first = readPackage(pack([model({resize: ['width'], parameters: [{id: 'n', name: {de: 'Zahl', en: 'Number'}, type: 'number', default: 2, min: 1, max: 3}], lights: [{at: [0, 'height', 0]}]}), {...model({id: 'b'}), shapes: undefined, surfaces: undefined, glb: 'a.glb', keep: {width: [50, 50]}}])).pack!;
    const bytes = writePackage(first, new Map([['a.glb', glb]])), again = openPackage(bytes);
    expect(again.problems).toEqual([]);
    expect(again.pack).toEqual(first);
    expect(writePackage(again.pack!, again.files)).toEqual(bytes);
    const p = pieceOf(first, first.models[0]!, new Map()), newer: PackageDef = {...first, version: '2.0.0'};
    expect(openPackage(p.bytes).problems).toEqual([]);
    // unchanged in the next version: the same for a house
    expect(pieceOf(newer, newer.models[0]!, new Map()).asset.id).toBe(p.asset.id);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
});

test('a recipe follows its size and its parameters', () => {
    const x = typeFor(pack(model({
        min: {width: 200}, max: {width: 900}, resize: ['width'], parameters: [{id: 'h', name: 'H', type: 'number', unit: 'mm', default: 20, min: 10, max: 50}, {id: 'lid', name: 'Lid', type: 'switch', default: true}],
        shapes: [{shape: 'mirror', across: 'x', shapes: [{shape: 'box', surface: 'body', at: ['width / 2 - 10', 0, 0], size: [20, 'height', 'depth']}]}, {shape: 'box', surface: 'body', if: 'lid', at: [0, 'height', 0], size: ['width', 'h', 'depth']}],
    })));
    expect(x).toMatchObject({size: {w: 0.5, d: 0.4, h: 0.3}, min: {w: 0.2, d: 0.4}, max: {w: 0.9}, resize: {w: true, d: false, h: false}});
    expect(boundsOf(x)).toEqual({min: [-0.25, 0, -0.2], max: [0.25, 0.32, 0.2]});
    expect(boundsOf(x, {w: 0.9, d: 0.4, h: 0.3}, {h: 0.05})).toEqual({min: [-0.45, 0, -0.2], max: [0.45, 0.35, 0.2]});
    expect(boundsOf(x, x.size, {lid: false}).max[1]).toBe(0.3);
    expect(x.symbol!(x.size, resolveParams(x)).length).toBeGreaterThan(0);
});
test('a door opens to the front, whichever side it hangs on, and a mirrored one too', () => {
    const door = (at: string, angle: number) => ({shape: 'group', opens: {how: 'turns', at: [at, 0, 200], angle, share: 1}, shapes: [{shape: 'box', surface: 'body', at: [0, 0, 190], size: ['width', 'height', 20]}]});
    for (const s of [door('-width / 2', 90), door('width / 2', -90)]) {
        const part = typeFor(pack(model({shapes: [s]}))).build({w: 0.5, d: 0.4, h: 0.3}, {})[0]!, m = part.motion!;
        expect(m.type).toBe('hinge');
        // the free end, half a metre from the hinge along x, turned about y
        const free = part.pivot![0] < 0 ? 0.5 : -0.5, turn = (m as {turn: number}).turn;
        expect(-free * Math.sin(turn)).toBeCloseTo(0.5);
    }
});
test('the checker finds what hangs in the air, and what fails only when two things come together', async () => {
    const seat = {shape: 'box', surface: 'body', at: [0, 'height - 40', 0], size: ['width', 40, 'depth']}, low = {shape: 'box', surface: 'body', size: ['width', 'height - 90', 'depth']};
    const loose = await checkPieces(readPackage(pack(model({shapes: [low, seat]}))).pack!, new Map(), {full: true});
    expect(loose.problems.map(p => [p.path, p.grave])).toEqual([['models[0].shapes[1]', false]]);
    expect(loose.problems[0]!.wrong).toContain('touches nothing');
    expect((await checkPieces(readPackage(pack(model({shapes: [low, {...seat, at: [0, 'height - 90', 0], size: ['width', 90, 'depth']}]}))).pack!, new Map(), {full: true})).problems).toEqual([]);
    const both = await checkPieces(readPackage(pack(model({
        parameters: [{id: 'n', name: 'n', type: 'number', default: 1, min: 1, max: 5}], min: {height: 200},
        shapes: [{shape: 'box', surface: 'body', size: ['width', 'height', 'depth']}, {shape: 'box', surface: 'body', size: [20, 'height - n * 45', 20]}],
    }))).pack!, new Map(), {full: true});
    expect(both.problems.map(p => p.wrong)).toEqual([expect.stringContaining('at its smallest with n = 5')]);
});
test('--set outside of what is possible is said, not drawn', async () => {
    const r = await report(strToU8(JSON.stringify(pack())), {width: '99999'});
    expect(r.asked).toHaveLength(1);
    expect(r.asked[0]).toMatch(/width=99999 is not possible; it goes from \d+ to \d+/);
});
test('the checker says when a piece does not fill its size, at which size and which shape it is', async () => {
    const {pack: p} = readPackage(pack(model({shapes: [{shape: 'box', surface: 'body', size: [500, 'height', 'depth']}]})));
    const {problems} = await checkPieces(p!, new Map(), {full: true});
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every(x => !x.grave)).toBe(true);
    expect(problems[0]!.wrong).toContain('width = 250');
    const wrong = await checkPieces(readPackage(pack(model({shapes: [{shape: 'box', surface: 'body', at: [0, 150, 0], size: ['width', 'height', 'depth']}]}))).pack!, new Map());
    expect(wrong.problems[0]).toMatchObject({grave: true});
    expect(wrong.problems[0]!.wrong).toMatch(/underside is at y = 150 instead of 0 \(.*box "body", shapes\[0\]\)/);
});

const cabinet = () => testGlb([
    {name: 'Body', at: [0, 0, -0.01], size: [0.8, 0.8, 0.38]}, {name: 'Door', object: 'turns_100_door.001', at: [-0.2, 0, 0.19], size: [0.4, 0.8, 0.02], origin: [-0.4, 0, 0.19]},
    {name: 'Door', object: 'drawer', extras: {slides: 300, colour: 3}, at: [0.2, 0, 0.19], size: [0.4, 0.4, 0.02]}, {name: 'Pane', at: [0.2, 0.4, 0.19], size: [0.4, 0.4, 0.02], material: {opacity: 0.3}},
    {name: 'Bulb', at: [0, 0.8, 0], size: [0.1, 0.1, 0.1], material: {emissive: '#ffeecc'}}, {name: 'Body', object: 'plan', at: [0, 0, 0], size: [3, 0.01, 0.4]},
]);
test('a GLB by itself: size, names, what moves, glass, light and the plan come from the file', async () => {
    const {asset, bytes, model: data, pack: p} = await importModel('Kleiner Schrank.glb', cabinet());
    expect(asset).toMatchObject({name: 'Kleiner Schrank', format: 'sourmodel', size: [0.8, 0.4, 0.9]});
    expect(asset.creator).toBeUndefined();
    const x = typeOf({asset, pack: p!, model: p!.models[0]!}, data!), {w, d, h} = x.size;
    expect(x.slots.map(s => s.label.de)).toEqual(['Body', 'Door', 'Pane', 'Bulb']);
    expect(x.params?.map(q => q.id)).toEqual(['open']);
    const parts = x.build({w, d, h}, {open: 50});
    expect(parts.filter(q => q.motion).map(q => [q.motion!.type, q.state])).toEqual([['hinge', 0.5], ['slide', 0.5]]);
    expect(parts.find(q => q.motion?.type === 'hinge')!.pivot!.map(v => Math.round(v * 1000) / 1000)).toEqual([-0.4, 0, 0.19]);
    expect(parts.find(q => q.motion?.type === 'slide')!.motion).toEqual({type: 'slide', by: [0, 0, 0.3]});
    expect(parts.filter(q => q.glass).map(q => q.slot)).toEqual(['Pane']);
    expect(x.light!(x.size)[0]!.position.map(v => Math.round(v * 100) / 100 + 0)).toEqual([0, 0.85, 0]);
    expect(boundsOf(x).max[0]).toBe(0.4);
    expect(readPlainGlb(cabinet()).notes.join()).toContain('"colour"');
    // as a house opens it again
    const again = await readAsset(asset.id, asset.format, new Uint8Array(bytes));
    expect(again.data!.parts.length).toBe(data!.parts.length);
    expect(again.pack).toEqual(p);
});
test('the ends of a GLB keep their shape when it grows', async () => {
    const glb = testGlb([{name: 'Leg', at: [-0.47, 0, 0], size: [0.06, 0.7, 0.4]}, {name: 'Leg', at: [0.47, 0, 0], size: [0.06, 0.7, 0.4]}, {name: 'Top', at: [0, 0.7, 0], size: [1, 0.03, 0.4]}]);
    const p = readPackage(pack({id: 'bench', name: 'Bench', category: 'living', size: {width: 1000, depth: 400, height: 730}, resize: ['width'], keep: {width: [60, 60]}, glb: 'a.glb'})).pack!, piece = pieceOf(p, p.models[0]!, new Map([['a.glb', glb]]));
    const x = typeOf(piece, (await readModel(piece, glb)).data), legs = (w: number) => {
        const xs = [...x.build({...x.size, w}, {}).find(q => q.slot === 'Leg')!.mesh.positions].filter((_, i) => i % 3 === 0).map(v => Math.round(v * 1000));
        return [...new Set(xs)].sort((a, b) => a - b);
    };
    expect(legs(1)).toEqual([-500, -440, 440, 500]);
    expect(legs(2)).toEqual([-1000, -940, 940, 1000]);
    // no room for both ends: they share it
    expect(legs(0.1)).toEqual([-50, 0, 50]);
    expect(paths(pack({...model(), shapes: undefined, surfaces: undefined, glb: 'a.glb', keep: {width: [300, 300]}}))).toEqual(['models[0].keep.width']);
});
test('a GLB that cannot be used says what to change in the export', async () => {
    const fine = cabinet(), why = (glb: Uint8Array): GlbError => {
        try {
            packLone(glb, 'x');
        } catch (e) {
            if (e instanceof GlbError) return e;
            throw e;
        }
        throw new Error('it was taken');
    };
    expect(why(patched(fine, j => void (j['extensionsRequired'] = ['KHR_draco_mesh_compression'])))).toMatchObject({why: 'compressed', right: 'export it without compression'});
    expect(why(testGlb([{name: 'A', at: [0, 0, 0], size: [800, 400, 900]}]))).toMatchObject({why: 'large'});
    expect(why(testGlb([{name: 'A', at: [0, 0, 0], size: [0.0008, 0.0004, 0.0009]}]))).toMatchObject({why: 'small'});
    expect(why(patched(fine, j => void (j['scenes'] = [{nodes: []}])))).toMatchObject({why: 'empty'});
    expect(why(patched(fine, j => void ((j['materials'] as Json[])[0]!['pbrMetallicRoughness'] = {baseColorTexture: {index: 0}}, j['textures'] = [{source: 0}], j['images'] = [{uri: 'wood.png'}])))).toMatchObject({why: 'outside'});
    await expect(importModel('x.glb', testGlb([{name: 'A', at: [0, 0, 0], size: [800, 400, 900]}]))).rejects.toMatchObject({fault: 'glb.large'});
    await expect(importModel('x.glb', patched(fine, j => {
        j['extensionsUsed'] = j['extensionsRequired'] = ['KHR_draco_mesh_compression'];
        ((j['meshes'] as Json[])[0]!['primitives'] as Json[])[0]!['extensions'] = {KHR_draco_mesh_compression: {bufferView: 0, attributes: {POSITION: 0}}};
    }))).rejects.toMatchObject({fault: 'glb.compressed'});
    // several scenes, animations and bones are no reason to refuse it
    const {notes} = readPlainGlb(patched(fine, j => {
        (j['scenes'] as Json[]).push({name: 'second', nodes: []});
        j['animations'] = [{}];
        (j['nodes'] as Json[])[0]!['skin'] = 0;
    }));
    for (const w of ['bones', 'there are 2', 'animations']) expect(notes.join()).toContain(w);
});
test('a damaged GLB ends in a message and nothing else', () => {
    const glb = cabinet();
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let k = 0; k < 400; k++) {
        const bad = glb.slice(0, k % 5 ? glb.length : rnd(glb.length));
        for (let i = 0; i < 1 + rnd(6); i++) bad[rnd(Math.min(bad.length, k % 2 ? 3000 : bad.length) || 1)] = rnd(256);
        try {
            readPlainGlb(bad);
        } catch (e) {
            expect(e, String((e as Error).stack)).toBeInstanceOf(GlbError);
        }
    }
    // offsets and counts that lead out of the file
    for (const change of [{count: 1e9}, {count: -1}, {byteOffset: 1e9}, {bufferView: 99}, {componentType: 1}, {sparse: {}}]) expect(() => readPlainGlb(patched(glb, j => void Object.assign((j['accessors'] as Json[])[0]!, change))), JSON.stringify(change)).toThrow(GlbError);
    expect(() => readPlainGlb(patched(glb, j => void ((j['nodes'] as Json[])[0]!['children'] = [0])))).toThrow(GlbError);
});
test('the checker draws what it builds, in the colours the house has', async () => {
    const r = await report(strToU8(JSON.stringify(pack())), {width: '900'});
    expect(r.models).toMatchObject([{id: 'thing', size: '500 × 400 × 300'}]);
    expect([...r.pictures.get('thing')!.png.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
    expect((await report(cabinet(), {open: '100'}, 'box')).models[0]).toMatchObject({parameters: ['open'], lamps: 1});
    const far = (a: string, b: string) => Math.max(...[1, 3, 5].map(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))));
    for (const [id, m] of Object.entries(MATERIALS)) {
        for (const [k, values] of Object.entries(m.settings ?? {})) for (const v of values) {
            const f = {material: id, params: {[k]: v}};
            expect(far(tintOf(f), finishLook(f).color), `${id} ${v}`).toBeLessThan(40);
        }
    }
});

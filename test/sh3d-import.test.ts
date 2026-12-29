// The import of a small synthetic house: every number here is written out below, nothing comes from a real file.
import {strToU8, unzipSync, zipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {readHome} from '../src/io/validate.ts';
import {itemTypeOf} from '../src/io/sh3d-import/item-type.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import {importLibrary, parseProperties} from '../src/io/sh3d-import/library.ts';
import {makeNormals, thinFoliage, type ModelPart} from '../src/io/sh3d-import/model.ts';
import {parseMtl, parseObj} from '../src/io/sh3d-import/obj.ts';
import {pathPolygons} from '../src/io/sh3d-import/path.ts';
import {importModel, readAsset, unitOf} from '../src/io/sh3d-import/read-asset.ts';
import {joinWalls} from '../src/io/sh3d-import/structure.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {stairHoles} from '../src/build/stairs.ts';
import {registerItemType, unregisterItemType} from '../src/catalog/index.ts';
import {isRailingModel, railingFromModel} from '../src/model/commands/index.ts';
import {openingPlace} from '../src/geom/openings.ts';
import {signedArea} from '../src/geom/vec.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {Store} from '../src/model/store.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {Item, Wall} from '../src/model/types.ts';
import {HOME, MTL, TABLE, box, library, sh3d} from './sh3d-import-home.ts';

describe('a Sweet Home 3D home', async () => {
    const {doc, assets, report} = await importHome(sh3d(), {fileName: 'Probe.sh3d'});
    const wall = (id: string) => doc.walls[id]!;

    it('gives a document that our own check has nothing to say about', () => {
        const read = readHome(JSON.parse(JSON.stringify(doc)));
        expect(read.problems).toEqual([]);
        expect(doc.name).toBe('Probe');
        expect(doc.site.north).toBeCloseTo(30, 3);
    });
    it('puts levels in order and makes two at one height one storey', () => {
        expect(doc.levels.map(l => [l.id, l.name, l.elevation, l.height, l.slab])).toEqual([['l0', 'Unten', 0, 2.5, 0.3], ['l1', 'Oben', 2.8, 2.5, 0.3]]);
    });
    it('keeps measures and closes the small gaps', () => {
        expect(wall('top')).toMatchObject({a: {x: 0, y: 0}, b: {x: 6, y: 0}, thickness: 0.3, finishLeft: {material: 'plaster', color: '#eeddcc'}, finishRight: {material: 'paint', color: '#112233'}});
        expect(wall('top').height).toBeUndefined();
        expect(wall('left').a).toEqual({x: 0, y: 4});
        expect(wall('part').b).toEqual({x: 3.5, y: 4});
        expect(report.joined).toBe(2);
    });
    it('takes slopes and arcs', () => {
        expect(wall('gable')).toMatchObject({height: 1, heightB: 3});
        // a quarter circle over 6 m bulges by r − r·cos 45°
        expect(wall('gable').sagitta).toBeCloseTo((3 / Math.SQRT1_2) * (1 - Math.SQRT1_2), 3);
    });
    it('names the rooms between the walls and keeps the terrace', () => {
        const rooms = Object.values(doc.rooms);
        expect(rooms.filter(r => r.auto)).toHaveLength(2);
        expect(doc.rooms['living']).toMatchObject({name: 'Wohnen', auto: true, floor: {material: 'paint', color: '#aa8866'}});
        expect(Math.abs(signedArea(doc.rooms['living']!.polygon))).toBeCloseTo(3.3 * 3.7, 3);
        expect(doc.rooms['terrace']).toMatchObject({name: 'Terrasse', auto: false, levelId: 'l0'});
    });
    it('is left alone by the room finder when it is opened', () => {
        const store = new Store(doc);
        store.addReconciler(reconcileRooms);
        store.load(doc);
        expect(store.doc.rooms).toEqual(doc.rooms);
    });
    it('makes doors and windows openings of their wall', () => {
        const door = doc.openings['door']!, window = doc.openings['window']!;
        expect(door).toMatchObject({wallId: 'part', kind: 'door', type: 'door', pos: 1.4, width: 0.9, height: 2.1, sill: 0, leafColor: '#996633', frameColor: '#808080'});
        // turned by 90° the front looks to -x; the wall runs down the plan, so its left side is +x
        expect(door.flipSide).toBe(true);
        // hinge at the piece's left, which is up the plan = towards a, the right one seen from the wall's left side
        expect(door.flipHinge).toBe(true);
        expect(openingPlace(door, wall('part')).p).toMatchObject({x: 3.5, y: 1.4});
        expect(window).toMatchObject({wallId: 'top', type: 'window', pos: 1.5, width: 1.2, height: 1.3, sill: 0.9, sashes: 1, flipSide: true});
        expect(report).toMatchObject({doors: 1, windows: 1, lost: {looseOpenings: 1, missingModels: 1, labels: 1}});
        expect(doc.items['loose']).toBeDefined();
    });
    it('keeps furniture where it stands, with its colours', () => {
        const t = doc.items['table']!;
        expect(t).toMatchObject({x: 2, y: 2.5, w: 1.6, d: 0.8, h: 0.75, elevation: 0, props: {device: 'abc'}, finishes: {oak: {color: '#336699'}}});
        expect(t.rotation).toBeCloseTo(90, 3);
        expect(doc.assets[t.type.slice(6)]).toMatchObject({kind: 'model', format: 'obj-zip', name: 'Tisch'});
        // the invisible legs make another model of it
        expect(doc.items['table2']!.type).not.toBe(t.type);
        expect(report).toMatchObject({furniture: 3, lamps: 1, stairs: 1, roofs: 1});
        expect(doc.items['lamp']).toMatchObject({light: {on: false, power: 0.5}});
        expect(Object.values(doc.dimensions)[0]).toMatchObject({offset: 0.4});
    });
    it('tilts a roof piece as Sweet Home 3D does', () => {
        const r = doc.items['roof']!, a = assets.find(x => `asset:${x.asset.id}` === r.type)!;
        expect(r.d).toBeCloseTo(3 * Math.cos(Math.PI / 6) + 0.1 * Math.sin(Math.PI / 6), 3);
        expect(r.h).toBeCloseTo(3 * Math.sin(Math.PI / 6) + 0.1 * Math.cos(Math.PI / 6), 3);
        // a positive pitch raises the front
        const p = a.model!.parts.flatMap(q => Array.from({length: q.positions.length / 3}, (_, i) => [q.positions[i * 3 + 1]!, q.positions[i * 3 + 2]!]));
        const top = p.reduce((m, q) => (q[0]! > m[0]! ? q : m));
        expect(top[1]).toBeGreaterThan(0.4);
        expect(a.meta).toMatchObject({roof: true});
    });
    it('cuts the floor above an imported stair', () => {
        const s = doc.items['stairs']!, a = assets.find(x => `asset:${x.asset.id}` === s.type)!;
        registerItemType(itemTypeOf(a.asset, a.model!, a.meta!));
        const holes = stairHoles(doc)['l1']!;
        unregisterItemType(s.type);
        expect(holes).toHaveLength(1);
        expect(Math.min(...holes[0]!.map(p => p.x))).toBeCloseTo(0.3);
        expect(Math.max(...holes[0]!.map(p => p.y))).toBeCloseTo(4);
    });
    it('survives saving: the asset alone gives the same model again', async () => {
        for (const a of assets) {
            const again = await readAsset(a.asset.id, a.asset.format, a.bytes);
            expect(again.data).toEqual(a.model);
            expect(again.meta).toEqual(JSON.parse(JSON.stringify(a.meta)));
        }
    });
    it('gives the same assets for the same file', async () => {
        const again = await importHome(sh3d(), {fileName: 'Probe.sh3d'});
        expect(again.assets.map(a => a.asset.id)).toEqual(assets.map(a => a.asset.id));
    });
    it('says why a file is none', async () => {
        await expect(importHome(new Uint8Array([1, 2, 3]))).rejects.toMatchObject({fault: 'zip'});
        await expect(importHome(zipSync({Home: strToU8('x')}))).rejects.toMatchObject({fault: 'old'});
        await expect(importHome(zipSync({other: strToU8('x')}))).rejects.toMatchObject({fault: 'empty'});
    });
});

describe('an imported model as a catalogue type', async () => {
    const made = await importModel('mein_tisch.zip', zipSync({'table.obj': strToU8(TABLE), 'table.mtl': strToU8(MTL)}));
    const type = itemTypeOf(made.asset, made.model!, made.meta!);
    it('has its slots, its size and its colours', () => {
        expect(made.asset).toMatchObject({name: 'mein tisch', size: [2, 1, 1]});
        expect(type.slots.map(s => [s.id, s.finish.material, s.finish.color])).toEqual([['oak', 'paint', '#996633'], ['steel', 'metal', '#808080']]);
        expect(type.category).toBe('dining');
    });
    it('fills the size it is given, and equal sizes share their meshes', () => {
        const parts = type.build({w: 3, d: 1, h: 0.7}, {}), p = parts[0]!.mesh.positions;
        const max = [0, 1, 2].map(a => Math.max(...p.filter((_, i) => i % 3 === a)));
        expect(max.map(v => Math.round(v * 1000) / 1000)).toEqual([1.5, 0.7, 0.5]);
        expect(type.build({w: 3, d: 1, h: 0.7}, {})).toBe(parts);
        expect(type.symbol!({w: 3, d: 1, h: 0.7}, {})[0]).toMatchObject({style: 'body'});
    });
    it('guesses the unit', () => {
        expect([unitOf([0.8, 0.7, 2], false), unitOf([80, 75, 200], false), unitOf([800, 750, 2000], false), unitOf([80, 1, 1], true)]).toEqual([1, 0.01, 0.001, 1]);
    });
});

describe('an imported railing', async () => {
    const made = await importModel('Geländer.zip', zipSync({'table.obj': strToU8(`mtllib table.mtl\n${box(4, 1, 0.05, 'oak', 'bars', 0)}`), 'table.mtl': strToU8(MTL)}));
    const type = itemTypeOf(made.asset, made.model!, made.meta!);
    const home = (more: Partial<Item> = {}) => {
        const doc = emptyHome();
        doc.items['i'] = {id: 'i', levelId: doc.levels[0]!.id, type: type.id, x: 3, y: 2, elevation: 0.06, rotation: 90, w: 3.04, d: 0.05, h: 1.05, name: 'Galerie', props: {device: 'x'}, ...more};
        return doc;
    };
    it('becomes one of ours in the same place, in one step', () => {
        registerItemType(type);
        try {
            const store = new Store(home()), was = store.doc;
            expect(isRailingModel(was.items['i']!)).toBe(true);
            store.update('x', d => void railingFromModel(d, 'i'));
            expect(store.doc.items).toEqual({});
            expect(Object.values(store.doc.barriers)).toMatchObject([{
                kind: 'railing', style: 'bars', height: 1.05, elevation: 0.06, name: 'Galerie', props: {device: 'x'}, points: [{x: 3, y: 0.5}, {x: 3, y: 3.5}], finish: {material: 'metal-painted', color: '#996633'},
            }]);
            store.undo();
            expect(store.doc).toEqual(was);
        } finally {
            unregisterItemType(type.id);
        }
    });
    it('is long and thin, and a thing of our catalogue is none', () => {
        registerItemType(type);
        try {
            for (const more of [{d: 0.8}, {w: 0.1}, {type: 'sofa-3'}]) expect(isRailingModel(home(more).items['i']!)).toBe(false);
            expect(railingFromModel(home({locked: true}), 'i')).toBeNull();
        } finally {
            unregisterItemType(type.id);
        }
    });
});

describe('readers', () => {
    it('OBJ: negative indices, polygons, texture coordinates, continued lines', () => {
        const {parts} = parseObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nusemtl a b\nf -4/-4 -3/-3 \\\n -2/-2 -1/-1\n');
        expect(parts).toHaveLength(1);
        expect(parts[0]).toMatchObject({material: 'a b', normals: null});
        expect([...parts[0]!.indices]).toEqual([0, 1, 2, 0, 2, 3]);
        expect([...parts[0]!.uvs!]).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
    });
    it('OBJ: a face that runs around its holes leaves them open, whichever way it looks', () => {
        // the front of a railing as modelling programs write it: one outline, cut open from the bottom rail to every hole
        const outline: [number, number][] = [[0, 0]], holes = [0.2, 1.2, 2.2, 3.2];
        for (const x of holes) outline.push([x, 0], [x, 0.1], [x, 0.9], [x + 0.6, 0.9], [x + 0.6, 0.1], [x, 0.1], [x, 0]);
        outline.push([4, 0], [4, 1], [0, 1]);
        const places: ((x: number, y: number) => number[])[] = [(x, y) => [x, y, 0], (x, y) => [0, x, y], (x, y) => [y, 0, x], (x, y) => [x, y, x], (x, y) => [-x, y, 5]];
        for (const place of places) for (const pts of [outline, outline.toReversed()]) for (const start of [0, 3, 9]) {
            const turned = [...pts.slice(start), ...pts.slice(0, start)], scale = Math.hypot(...place(1, 0).map((v, k) => v - place(0, 0)[k]!));
            const {positions: p, indices} = parseObj(`${turned.map(([x, y]) => `v ${place(x, y).join(' ')}`).join('\n')}\nf ${turned.map((_, i) => i + 1).join(' ')}\n`).parts[0]!;
            const sum = [0, 0, 0];
            let all = 0;
            for (let i = 0; i < indices.length; i += 3) {
                const [a, b, c] = [0, 1, 2].map(k => [...p.slice(indices[i + k]! * 3, indices[i + k]! * 3 + 3)]) as [number[], number[], number[]];
                const u = b.map((v, k) => v - a[k]!), w = c.map((v, k) => v - a[k]!), n = [0, 1, 2].map(k => (u[(k + 1) % 3]! * w[(k + 2) % 3]! - u[(k + 2) % 3]! * w[(k + 1) % 3]!) / 2);
                n.forEach((v, k) => { sum[k]! += v; });
                all += Math.hypot(...n);
            }
            // nothing over the holes, and all triangles look the same way
            expect(all).toBeCloseTo((4 - 4 * 0.6 * 0.8) * scale, 5);
            expect(Math.hypot(...sum)).toBeCloseTo(all, 5);
        }
    });
    it('MTL: options before a file name with spaces', () => {
        const m = parseMtl('newmtl x\nKd 1 0 0\nTr 0.4\nmap_Kd -s 1 1 1 my wood.jpg\n').get('x')!;
        expect(m).toMatchObject({color: [1, 0, 0], opacity: 0.6, map: 'my wood.jpg'});
    });
    it('normals: sharp over an edge of a box, smooth over a flat fold', () => {
        const {parts} = parseObj(box(1, 1, 1, 'a', 'g', 0));
        const n = makeNormals(parts[0]!);
        expect(n.positions.length / 3).toBe(24);
        for (let i = 0; i < n.normals.length; i += 3) expect(Math.max(...[0, 1, 2].map(k => Math.abs(n.normals[i + k]!)))).toBeCloseTo(1);
    });
    it('paths', () => {
        expect(pathPolygons('M0,0 v1 h1 v-1 z')).toEqual([[{x: 0, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}, {x: 1, y: 0}]]);
        const circle = pathPolygons('M0,0.5 a0.5,0.5 0 1,1 1,0 a0.5,0.5 0 1,1 -1,0 z')[0]!;
        expect(Math.abs(signedArea(circle))).toBeCloseTo(Math.PI / 4, 1);
    });
    it('properties', () => {
        const p = parseProperties('# x\nname#1=T\\u00fcr\nlong=a \\\n   b\nkey : v=1\n');
        expect([p.get('name#1'), p.get('long'), p.get('key')]).toEqual(['Tür', 'a b', 'v=1']);
    });
    it('a furniture library: centimetres there, fractions here', async () => {
        const {assets, missing} = await importLibrary(library(), 'de');
        expect(missing).toBe(1);
        expect(assets[0]!.asset).toMatchObject({name: 'Lampe', size: [0.4, 0.2, 0.5]});
        expect(assets[0]!.meta).toMatchObject({category: 'lighting', lights: [{x: 0.25, y: 0.5, z: 0.5, color: '#ffeedd'}]});
        expect(Object.keys(unzipSync(assets[0]!.bytes)).toSorted()).toEqual(['sourhouse.json', 'table.mtl', 'table.obj']);
    });
});

describe('a home whose ceilings were switched off to look in from above', async () => {
    // two storeys of one room each and a shed beside them, the walls of the shed under nothing
    const loop = (level: string, x: number, w: number) => [[x, 0, x + w, 0], [x + w, 0, x + w, 400], [x + w, 400, x, 400], [x, 400, x, 0]]
        .map(([a, b, c, d], i) => `<wall id='${level}-${x}-${i}' level='${level}' xStart='${a}' yStart='${b}' xEnd='${c}' yEnd='${d}' height='250' thickness='20'/>`).join('');
    const room = (id: string, level: string, x: number, w: number) => `<room id='${id}' level='${level}' name='${id}' ceilingVisible='false'>${
        [[x + 10, 10], [x + w - 10, 10], [x + w - 10, 390], [x + 10, 390]].map(([a, b]) => `<point x='${a}' y='${b}'/>`).join('')}</room>`;
    const xml = `<?xml version='1.0'?><home version='7200' name='x' wallHeight='250.0'>
<level id='l0' name='Unten' elevation='0' floorThickness='12' height='250' elevationIndex='0'/><level id='l1' name='Oben' elevation='262' floorThickness='12' height='250' elevationIndex='0'/>
${loop('l0', 0, 500)}${loop('l0', 900, 300)}${loop('l0', 1500, 500)}<wall id='alone' level='l1' xStart='1500' yStart='0' xEnd='2000' yEnd='0' height='250' thickness='20'/>${room('hall', 'l0', 1500, 500)}${room('gallery', 'l1', 1500, 500)}${loop('l1', 0, 500)}${room('low', 'l0', 0, 500)}${room('shed', 'l0', 900, 300)}${room('attic', 'l1', 0, 500)}</home>`;
    const {doc} = await importHome(sh3d(xml), {fileName: 'x.sh3d'});

    it('is open only where no storey lies above', () => {
        expect(doc.rooms['low']!.openCeiling).toBeUndefined();
        // the walls above it enclose nothing, but there is a floor
        expect(doc.rooms['hall']!.openCeiling).toBeUndefined();
        expect(doc.rooms['shed']!.openCeiling).toBe(true);
        expect(doc.rooms['attic']!.openCeiling).toBe(true);
    });
    it('keeps the height up to a floor that lies higher than the storey says', async () => {
        const {doc: high} = await importHome(sh3d(xml.replace("floorThickness='12' height='250'", "floorThickness='12' height='230'")), {fileName: 'x.sh3d'});
        const c = new HouseBuilder().build(high).parts.find(p => p.key === 'room:low:ceiling')!;
        expect(Math.min(...Array.from(c.mesh.positions).filter((_, i) => i % 3 === 1))).toBeCloseTo(2.5, 4);
    });
});

describe('a damaged Sweet Home 3D home', () => {
    it('is refused in our own words when it is cut off', async () => {
        await expect(importHome(sh3d(HOME.slice(0, HOME.indexOf("thickness='30'"))))).rejects.toMatchObject({fault: 'zip'});
    });
    it('shows only what is still there after a reload, and says how much was left out', async () => {
        const {doc, report} = await importHome(sh3d(HOME.replace("xStart='350'", "xStart='1e9'")));
        expect(readHome(JSON.parse(JSON.stringify(doc)))).toMatchObject({problems: []});
        expect(report).toMatchObject({walls: Object.keys(doc.walls).length, lost: {damaged: 1}});
    });
    it('keeps a storey without a height, with all that is on it', async () => {
        const whole = await importHome(sh3d()), {doc} = await importHome(sh3d(HOME.replace(/(<level id='l0'[^>]* height=)'[^']*'/, "$1'0'")));
        expect(readHome(JSON.parse(JSON.stringify(doc))).doc.levels.length).toBe(whole.doc.levels.length);
        expect(Object.keys(doc.walls).length).toBe(Object.keys(whole.doc.walls).length);
    });
});

describe('joining walls', () => {
    const wall = (id: string, ax: number, ay: number, bx: number, by: number, thickness = 0.2): Wall => ({id, levelId: 'l', a: {x: ax, y: ay}, b: {x: bx, y: by}, thickness});
    it('meets where the axes cross, so no wall turns', () => {
        const a = wall('a', 0, 0, 4.98, 0), b = wall('b', 5, 0.015, 5, 3);
        expect(joinWalls([a, b])).toBe(1);
        expect(a.b).toEqual({x: 5, y: 0});
        expect(b.a).toEqual({x: 5, y: 0});
    });
    it('leaves what is far apart or already inside another wall', () => {
        const a = wall('a', 0, 0, 5, 0), b = wall('b', 2, 0.05, 2, 3), c = wall('c', 3, 0.2, 3, 3);
        expect(joinWalls([a, b, c])).toBe(0);
        expect(b.a).toEqual({x: 2, y: 0.05});
        expect(c.a).toEqual({x: 3, y: 0.2});
    });
});

it('thins out loose leaves and leaves a trunk alone', () => {
    const leaves = 20_000, positions = new Float32Array(leaves * 9), normals = new Float32Array(leaves * 9), indices = Uint32Array.from({length: leaves * 3}, (_, i) => i);
    for (let i = 0; i < leaves; i++) for (let k = 0; k < 9; k++) positions[i * 9 + k] = (i % 97) + (k === 3 || k === 7 ? 0.1 : 0) + (k % 3 === 1 ? Math.floor(i / 97) : 0);
    const tree: ModelPart = {slot: 0, positions, normals, uvs: null, indices};
    const {parts, from} = thinFoliage([tree]);
    expect(from).toBe(leaves);
    expect(parts[0]!.indices.length / 3).toBeGreaterThan(8000);
    expect(parts[0]!.indices.length / 3).toBeLessThan(10_000);
    const few: ModelPart = {...tree, indices: indices.slice(0, 3000)};
    expect(thinFoliage([few]).from).toBeUndefined();
});

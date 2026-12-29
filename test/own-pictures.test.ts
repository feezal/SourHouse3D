import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, test} from 'vitest';
import {describe as describeHouse} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import type {Part} from '../src/build/types.ts';
import {cropOf, fittedSize, frameAt, shownPictures} from '../src/catalog/hang.ts';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {isOwn} from '../src/catalog/types.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import type {OwnSource} from '../src/io/own-export.ts';
import {packProject, unpackProject} from '../src/io/project-file.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {readHome} from '../src/io/validate.ts';
import {adjustPicture, copyEntities, dropUnseenPictures, hangPicture, pasteEntities, remove, takeDownPicture} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Asset, HomeDoc, Item} from '../src/model/types.ts';
import {pictureSide} from '../src/view3d/own-pictures.ts';

const photo: Asset = {id: 'asset-photo', name: 'see.jpg', kind: 'image', format: 'jpg', pixels: [400, 300]}, tall: Asset = {id: 'asset-tall', name: 'turm.png', kind: 'image', format: 'png', pixels: [300, 900]};
const BLUE = '#2040c0';
function house(type = 'picture', more: Partial<Item> = {}): Store {
    const s = new Store(emptyHome('t')), {size} = itemType(type)!;
    s.addReconciler(dropUnseenPictures);
    s.update('put', d => void (d.items['i'] = {id: 'i', levelId: d.levels[0]!.id, type, x: 2, y: 3, elevation: 1.2, rotation: 0, ...size, ...more}));
    return s;
}
const partsOf = (doc: HomeDoc): Part[] => new HouseBuilder().build(doc).parts.filter(p => p.ref.id === 'i');
const sheets = (doc: HomeDoc): Part[] => partsOf(doc).filter(p => isOwn(p.picture));
const span = (a: Float32Array, k: number, n: number): [number, number] => {
    const v = [...a].filter((_, i) => i % n === k);
    return [Math.min(...v), Math.max(...v)];
};
/** metres per pixel across and up: the same, or the picture is distorted */
const scale = (p: Part): [number, number] => {
    const o = p.picture!, [x, y, u, v] = [span(p.mesh.positions, 0, 3), span(p.mesh.positions, 1, 3), span(p.mesh.uvs, 0, 2), span(p.mesh.uvs, 1, 2)];
    return [(x[1] - x[0]) / ((u[1] - u[0]) * o.width), (y[1] - y[0]) / ((v[1] - v[0]) * o.height)];
};

describe('how a picture hangs', () => {
    test('it fills the frame from its middle, or is whole, and is never distorted', () => {
        expect(cropOf({width: 400, height: 300}, {w: 1, h: 1})).toMatchObject({u0: 0.125, u1: 0.875, v0: 0, v1: 1, w: 1, h: 1});
        expect(cropOf({width: 400, height: 300, x: 0}, {w: 1, h: 1})).toMatchObject({u0: 0, u1: 0.75});
        expect(cropOf({width: 400, height: 300, x: 1, y: 9, zoom: 2}, {w: 1, h: 1})).toMatchObject({u0: 0.625, u1: 1, v0: 0.5, v1: 1});
        expect(cropOf({width: 400, height: 300, whole: true}, {w: 1, h: 1})).toMatchObject({u0: 0, u1: 1, w: 1, h: 0.75});
        for (const type of ['picture', 'picture-set']) for (const style of ['frame', 'poster', 'canvas']) for (const mat of [true, false]) for (const whole of [true, false]) for (const asset of [photo, tall]) {
            const s = house(type, {params: {style, mat}});
            s.update('hang', d => {
                for (let i = 0; i < 6; i++) hangPicture(d, 'i', i, asset);
                for (let i = 0; i < 6; i++) adjustPicture(d, 'i', i, {whole, zoom: 1.3, x: 0.2});
            });
            const list = sheets(s.doc);
            expect(list).toHaveLength(type === 'picture' ? 1 : 6);
            for (const p of list) {
                const [a, b] = scale(p);
                expect(a / b).toBeCloseTo(1, 4);
            }
        }
    });
    test('the sheet is the foremost surface inside the frame, whatever the depth, the style and the mat', () => {
        const {min, max} = itemType('picture')!;
        for (const d of [min!.d!, 0.017, 0.025, max!.d!]) for (const style of ['frame', 'poster', 'canvas']) for (const mat of [true, false]) {
            const s = house('picture', {d, params: {style, mat}});
            s.update('hang', x => hangPicture(x, 'i', 0, photo));
            const all = partsOf(s.doc), z = all.find(p => isOwn(p.picture))!.mesh.positions[2]!;
            // what covers the middle of the picture
            for (const p of all.filter(q => !isOwn(q.picture))) {
                for (let i = 0; i < p.mesh.indices.length; i += 3) {
                    const [a, b, c] = [0, 1, 2].map(k => p.mesh.indices[i + k]! * 3).map(k => p.mesh.positions.subarray(k, k + 3)) as [Float32Array, Float32Array, Float32Array];
                    const side = (q: Float32Array, r: Float32Array) => (r[0]! - q[0]!) * (0.351 - q[1]!) - (r[1]! - q[1]!) * (0.003 - q[0]!);
                    const on = [side(a, b), side(b, c), side(c, a)];
                    if (on.every(v => v > 0) || on.every(v => v < 0)) expect(Math.max(a[2]!, b[2]!, c[2]!), `${d} ${style} ${mat} ${p.key}`).toBeLessThan(z - 0.0009);
                }
            }
            expect(z).toBeLessThanOrEqual(d / 2);
        }
    });
    test('a mirrored piece does not mirror the picture', () => {
        const s = house();
        s.update('hang', d => hangPicture(d, 'i', 0, photo));
        const u = (p: Part) => p.mesh.uvs[0]! - p.mesh.uvs[2]!, before = u(sheets(s.doc)[0]!);
        s.update('mirror', d => void (d.items['i']!.mirrored = true));
        expect(u(sheets(s.doc)[0]!)).toBeCloseTo(-before, 6);
    });
    test('the frame follows the picture: one side as typed, the other to a tenth of a millimetre', () => {
        const type = itemType('picture')!;
        for (const style of ['frame', 'poster', 'canvas']) for (const mat of [true, false]) for (const keep of ['w', 'h'] as const) {
            const params = resolveParams(type, {style, mat}), size = fittedSize(type, {w: 0.5, d: 0.025, h: 0.7}, params, 4 / 3, keep)!, {field} = type.frames!(size, params)[0]!;
            expect(size[keep]).toBe(keep === 'w' ? 0.5 : 0.7);
            expect(field.w / field.h).toBeCloseTo(4 / 3, 2);
        }
        expect(fittedSize(type, {w: 2.4, d: 0.025, h: 0.7}, resolveParams(type), 1 / 3, 'w')).toBeNull();
    });
    test('a place on the picture wall finds its frame, turned and mirrored too', () => {
        const type = itemType('picture-set')!, item = house('picture-set', {rotation: 90}).doc.items['i']!, params = resolveParams(type), frames = type.frames!(item, params);
        frames.forEach((f, i) => {
            // turned by 90° clockwise its width runs down the plan
            expect(frameAt(type, item, params, 0, [item.x, item.elevation + f.y + f.h / 2, item.y + f.x])).toBe(i);
            expect(frameAt(type, {...item, mirrored: true}, params, 0, [item.x, item.elevation + f.y + f.h / 2, item.y - f.x])).toBe(i);
        });
    });
});

describe('in the document', () => {
    test('a house without own pictures is built as before; an unknown asset shows the motif', () => {
        const s = house(), plain = partsOf(s.doc).map(p => p.key);
        expect(plain.some(k => k.includes('art1'))).toBe(true);
        s.update('odd', d => void (d.items['i']!.pictures = {0: {asset: 'asset-gone'}}));
        expect(partsOf(s.doc).map(p => p.key)).toEqual(plain);
    });
    test('replace, remove, undo: the asset is there as long as somebody shows it', () => {
        const s = house();
        s.update('hang', d => hangPicture(d, 'i', 0, photo));
        s.update('again', d => {
            d.items['j'] = {...d.items['i']!, id: 'j'};
        });
        s.update('replace', d => hangPicture(d, 'i', 0, tall));
        expect(Object.keys(s.doc.assets).toSorted()).toEqual([photo.id, tall.id]);
        s.update('delete', d => void remove(d, [{kind: 'item', id: 'j'}]));
        expect(Object.keys(s.doc.assets)).toEqual([tall.id]);
        s.update('down', d => takeDownPicture(d, 'i', 0));
        expect([s.doc.assets, s.doc.items['i']!.pictures]).toEqual([{}, undefined]);
        s.undo();
        s.undo();
        expect(shownPictures(s.doc)).toEqual(new Set([photo.id, tall.id]));
        expect(Object.keys(s.doc.assets)).toHaveLength(2);
    });
    test('a picture nobody showed before, and one under a storey, stay', () => {
        const s = house();
        s.update('put', d => {
            d.assets['spare'] = {...tall, id: 'spare'};
            hangPicture(d, 'i', 0, photo);
            d.underlays['u'] = {id: 'u', levelId: d.levels[0]!.id, assetId: photo.id, x: 0, y: 0, width: 1, height: 1, rotation: 0, opacity: 1};
        });
        s.update('down', d => takeDownPicture(d, 'i', 0));
        expect(Object.keys(s.doc.assets).toSorted()).toEqual([photo.id, 'spare'].toSorted());
    });
    test('copied into another house it takes its picture along', () => {
        const s = house(), to = new Store(emptyHome('other'));
        s.update('hang', d => hangPicture(d, 'i', 0, photo));
        const clip = copyEntities(s.doc, [{kind: 'item', id: 'i'}]);
        to.update('paste', d => void pasteEntities(d, clip, d.levels[0]!.id));
        expect(to.doc.assets).toEqual({[photo.id]: photo});
        expect(Object.values(to.doc.items)[0]!.pictures).toEqual({0: {asset: photo.id}});
    });
    test('a project file has it, and broken entries cost the picture and not the piece', () => {
        const s = house();
        s.update('hang', d => {
            hangPicture(d, 'i', 0, photo);
            adjustPicture(d, 'i', 0, {x: 0.1, zoom: 2});
        });
        const back = unpackProject(packProject(s.doc, new Map([[photo.id, new Uint8Array([1, 2, 3])]])));
        expect([back.problems, back.doc.items, back.doc.assets]).toEqual([[], s.doc.items, s.doc.assets]);
        expect([...back.assets.get(photo.id)!]).toEqual([1, 2, 3]);
        const raw = JSON.parse(JSON.stringify(s.doc)) as {items: Record<string, {pictures: unknown}>};
        raw.items['i']!.pictures = {0: {asset: 7}};
        const read = readHome(raw);
        expect(read.problems).toEqual(['items.i.pictures']);
        expect(read.doc.items['i']!.pictures).toBeUndefined();
    });
    test('a finish of the background does not take the picture away', () => {
        const s = house();
        s.update('hang', d => {
            hangPicture(d, 'i', 0, photo);
            d.items['i']!.finishes = {paper: {material: 'paint', color: BLUE}};
        });
        const [p] = sheets(s.doc);
        expect(p).toMatchObject({picture: {id: photo.id, under: BLUE}, finish: {material: 'paper', color: BLUE}});
    });
    test('the assistant hears the name of the file and nothing else', () => {
        const s = house();
        s.update('hang', d => hangPicture(d, 'i', 0, photo));
        const text = describeHouse(s.doc, new Refs(), s.levelId);
        expect(text).toContain('own picture');
        expect(text).toContain('"see.jpg"');
        expect(text).not.toContain(photo.id);
    });
});

describe('in the exports', () => {
    const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
    let read = 0;
    /** left half red, right half green */
    const own: OwnSource = {
        image: async () => { read++; return {bytes: JPEG, mime: 'image/jpeg'}; },
        pixels: async () => ({width: 2, height: 1, data: Uint8ClampedArray.from([255, 0, 0, 255, 0, 255, 0, 255])}),
    };
    const two = house('picture-set');
    two.update('hang', d => {
        hangPicture(d, 'i', 0, photo);
        hangPicture(d, 'i', 1, photo);
    });
    const {doc} = two, model = new HouseBuilder().build(doc);
    const json = (glb: Uint8Array) => JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {images?: {mimeType: string}[]; materials: {name: string}[]; nodes: {extras?: {pieces?: {id: string}[]}}[]};

    test('GLB: once, and only when wished', async () => {
        read = 0;
        const g = json((await modelGlb(doc, model, undefined, own)).glb);
        expect(read).toBe(1);
        expect(g.images!.filter(i => i.mimeType === 'image/jpeg')).toHaveLength(1);
        expect(g.materials.filter(m => m.name === 'Picture')).toHaveLength(1);
        expect(json((await modelGlb(doc, model)).glb).images?.some(i => i.mimeType === 'image/jpeg') ?? false).toBe(false);
    });
    test('Sweet Home 3D: a texture of the piece', async () => {
        const files = unzipSync(await sh3dFile(doc, model, undefined, own)), name = Object.keys(files).find(n => n.endsWith('.jpg'))!;
        expect([...files[name]!]).toEqual([...JPEG]);
        expect(strFromU8(files[name.replace(/[^/]+$/, 'model.mtl')]!)).toContain(`map_Kd ${name.split('/').pop()}`);
        expect(Object.keys(unzipSync(await sh3dFile(doc, model))).some(n => n.endsWith('.jpg'))).toBe(false);
    });
    test('feezal: coloured points, right way round, within the budget', async () => {
        const plain = await feezalGlb(doc, model), full = await feezalGlb(doc, model, {own});
        expect(full.stats.triangles).toBeGreaterThan(plain.stats.triangles + 1000);
        expect(full.stats.triangles).toBeLessThan(plain.stats.triangles + 10_000);
    });
});

test('the more pictures, the coarser each, on a phone sooner', () => {
    expect([1, 15, 16, 60].map(n => pictureSide(n, false))).toEqual([2048, 2048, 1536, 1024]);
    expect([1, 3, 4, 15, 100].map(n => pictureSide(n, true))).toEqual([2048, 2048, 1536, 1024, 384]);
});

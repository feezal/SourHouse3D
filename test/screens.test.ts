import {describe, expect, test} from 'vitest';
import {describe as describeHouse} from '../src/assistant/describe.ts';
import {Refs} from '../src/assistant/refs.ts';
import {HouseBuilder} from '../src/build/house.ts';
import type {Part} from '../src/build/types.ts';
import {itemType, lightsOf} from '../src/catalog/index.ts';
import {BUILT_IN, BUILT_IN_SIZE, builtInPixels} from '../src/catalog/screen-picture.ts';
import type {OwnPicture} from '../src/catalog/types.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {Asset, HomeDoc, Item} from '../src/model/types.ts';
import {MENUS} from '../src/ui/menus.ts';
import {paintedSource} from './picture-wall.ts';

const film: Asset = {id: 'film-1', name: 'ball.gif', kind: 'image', format: 'gif', pixels: [800, 450]}, photo: Asset = {id: 'photo-2', name: 'see.jpg', kind: 'image', format: 'jpg', pixels: [400, 300]};
const SCREENS = ['tv-wall', 'tv-stand', 'monitor', 'laptop'];
function house(type: string, more: Partial<Item> = {}): HomeDoc {
    const d = emptyHome('t');
    d.assets = {[film.id]: film, [photo.id]: photo};
    d.items = {i: {id: 'i', levelId: d.levels[0]!.id, type, x: 2, y: 3, elevation: 1, rotation: 0, ...itemType(type)!.size, ...more}};
    return d;
}
const partsOf = (d: HomeDoc): Part[] => new HouseBuilder().build(d).parts.filter(p => p.ref.id === 'i');
const sheetOf = (d: HomeDoc): Part => partsOf(d).find(p => p.screen)!;
const json = (glb: Uint8Array) => JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)))) as {
    nodes: {extras?: {pieces?: {id: string; kind: string; display?: object; lightSources?: object}[]}}[]; images?: object[]; materials: {name: string; emissiveTexture?: object; pbrMetallicRoughness: {baseColorTexture?: object}}[];
};

describe.each(SCREENS)('%s', type => {
    test('off by default: dark glass and nothing else, whatever picture it has', () => {
        const plain = partsOf(house(type));
        expect(plain.some(p => p.screen || p.picture || p.glow)).toBe(false);
        for (const more of [{light: {on: false}}, {pictures: {0: {asset: film.id}}}] as Partial<Item>[]) expect(partsOf(house(type, more)).map(p => p.mesh)).toEqual(plain.map(p => p.mesh));
        expect(new HouseBuilder().build(house(type)).lights.map(l => l.on)).toEqual([false]);
    });
    test('on: our own picture until it has one, in front of the glass and within the piece', () => {
        const s = sheetOf(house(type, {light: {on: true}})), {h, d} = itemType(type)!.size;
        expect(s.picture).toMatchObject({id: BUILT_IN, own: true, under: '#000000'});
        expect(s.finish).toEqual({material: 'screen', color: '#000000'});
        const z = (p: Part) => Math.max(...p.mesh.positions.filter((_, i) => i % 3 === 2)), y = s.mesh.positions.filter((_, i) => i % 3 === 1);
        const glass = partsOf(house(type, {light: {on: true}})).find(p => p.ref.part === 'screen' && !p.screen)!;
        if (type !== 'laptop') expect(z(s) - z(glass)).toBeCloseTo(0.0005, 5);
        expect(z(s)).toBeLessThanOrEqual(d / 2 + 1e-6);
        expect([Math.min(...y) > 0, Math.max(...y) < h]).toEqual([true, true]);
    });
    test('a picture of one’s own: a GIF moves, a photo does not; whole it is not distorted', () => {
        expect(sheetOf(house(type, {light: {on: true}, pictures: {0: {asset: film.id}}})).picture).toMatchObject({id: film.id, moves: true});
        const s = sheetOf(house(type, {light: {on: true}, pictures: {0: {asset: photo.id, whole: true}}})), p = s.mesh.positions;
        expect((s.picture as OwnPicture).moves).toBeUndefined();
        expect(Math.hypot(p[3]! - p[0]!, 0) / Math.hypot(p[7]! - p[4]!, p[8]! - p[5]!)).toBeCloseTo(4 / 3, 3);
    });
    test('it lights the room a little, less than a lamp, and is none for the exports', () => {
        const [l] = lightsOf(itemType(type), itemType(type)!.size);
        expect(l!.power).toBeLessThan(0.5);
        expect(itemType(type)!.device).toBe(true);
    });
});
test('the picture lies on the leaning screen of a laptop', () => {
    const all = partsOf(house('laptop', {light: {on: true}})), s = all.find(p => p.screen)!, g = all.find(p => p.ref.part === 'screen' && !p.screen)!;
    const n = s.mesh.normals.subarray(0, 3), at = (m: Part, i: number) => n[1]! * m.mesh.positions[i * 3 + 1]! + n[2]! * m.mesh.positions[i * 3 + 2]!;
    const front = Math.max(...Array.from({length: g.mesh.positions.length / 3}, (_, i) => at(g, i)));
    for (const i of [0, 1, 2, 3]) expect(at(s, i) - front).toBeCloseTo(0.0005, 5);
});
test('a GIF in a frame on the wall stands still', () => {
    const p = partsOf(house('picture', {pictures: {0: {asset: film.id}}})).find(x => x.picture)!;
    expect([p.screen, (p.picture as OwnPicture).moves]).toEqual([undefined, undefined]);
});
test('mirrored, neither picture is', () => {
    for (const pictures of [undefined, {0: {asset: film.id}}]) {
        const uv = sheetOf(house('tv-wall', {light: {on: true}, mirrored: true, ...(pictures ? {pictures} : {})})).mesh.uvs;
        expect(uv[0]).toBeGreaterThan(uv[2]!);
    }
});
test('our own picture is a picture', () => {
    const px = builtInPixels(), {width, height} = BUILT_IN_SIZE;
    expect(px.length).toBe(width * height * 4);
    expect(new Set(Array.from({length: 200}, (_, i) => px.subarray(i * 4 * 1151, i * 4 * 1151 + 3).join())).size).toBeGreaterThan(80);
});

describe('exports', () => {
    test('GLB: the still picture shines', async () => {
        const d = house('tv-wall', {light: {on: true}, pictures: {0: {asset: film.id}}}), g = json((await modelGlb(d, new HouseBuilder().build(d), undefined, paintedSource)).glb);
        const m = g.materials.find(x => x.name === 'Picture')!;
        expect([!!m.emissiveTexture, !!m.pbrMetallicRoughness.baseColorTexture]).toEqual([true, false]);
    });
    test('feezal: where the screen is and whether it is on; it stays furniture and is no lamp', async () => {
        const piece = async (d: HomeDoc) => {
            const g = json((await feezalGlb(d, new HouseBuilder().build(d), {own: paintedSource})).glb);
            return {p: g.nodes.flatMap(n => n.extras?.pieces ?? []).find(p => p.id === 'i')!, images: g.images?.length ?? 0};
        };
        const off = await piece(house('tv-wall', {rotation: 90})), on = await piece(house('tv-wall', {light: {on: true}, pictures: {0: {asset: film.id}}}));
        const {w, h} = itemType('tv-wall')!.size, size = [w - 0.01, h - 0.018].map(v => expect.closeTo(v, 3));
        expect(off.p).toMatchObject({kind: 'furniture', display: {on: false, size, position: [expect.closeTo(2 - 0.035, 3), expect.closeTo(1 + 0.013 + (h - 0.018) / 2, 2), 3]}});
        expect(on.p.display).toMatchObject({on: true});
        expect([off.p.lightSources, on.p.lightSources, off.images, on.images]).toEqual([undefined, undefined, 0, 1]);
    });
    test('Sweet Home 3D takes it, on and off', async () => {
        for (const on of [true, false]) {
            const d = house('tv-stand', {light: {on}});
            expect((await sh3dFile(d, new HouseBuilder().build(d), undefined, paintedSource)).length).toBeGreaterThan(1000);
        }
    });
});
test('the assistant is told that it is on; the menu switches it', () => {
    const text = (d: HomeDoc) => describeHouse(d, new Refs());
    expect(JSON.stringify(text(house('tv-wall', {light: {on: true}})))).toContain('switched on');
    expect(JSON.stringify(text(house('tv-wall')))).not.toContain('switched on');
    expect(MENUS.item[0]!.lines).toEqual(expect.arrayContaining(['screen.on', 'screen.off']));
});

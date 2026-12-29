import {unzipSync} from 'fflate';
import {beforeAll, expect, test} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {itemType} from '../src/catalog/index.ts';
import {loadCars} from '../src/catalog/sets/vehicles.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {exportHouse} from './io-house.ts';

// Four cars in front of a house are more triangles than the house: what the exports make of them.
const IDS = ['car-large-suv', 'car-estate-mid', 'car-roadster', 'car-small-hatchback'];
function withCars(): HomeDoc {
    const doc = structuredClone(exportHouse()) as HomeDoc, levelId = doc.levels[0]!.id;
    IDS.forEach((type, i) => {
        const {w, d, h} = itemType(type)!.size;
        doc.items[`car${i}`] = {id: `car${i}`, levelId, type, x: 13 + i * 3, y: 4, rotation: 0, w, d, h, elevation: 0};
    });
    return doc;
}
const png = async () => ({bytes: new Uint8Array(8), mime: 'image/png'});
const triangles = (doc: HomeDoc): number => new HouseBuilder().build(doc).parts.filter(p => p.ref.kind === 'item' && p.ref.id.startsWith('car')).reduce((s, p) => s + p.mesh.indices.length / 3, 0);

beforeAll(loadCars);

test('the exports take cars as they are, and the one for feezal thins them out with the furniture', async () => {
    const plain = exportHouse(), doc = withCars(), bare = new HouseBuilder().build(plain), model = new HouseBuilder().build(doc);
    expect(triangles(doc)).toBeGreaterThan(150_000);
    const feezal = await feezalGlb(doc, model), before = await feezalGlb(plain, bare);
    // furniture and cars together stay in the budget of 100,000 triangles
    expect(feezal.stats.triangles - before.stats.triangles).toBeLessThan(100_000);
    expect(feezal.stats.bytes).toBeLessThan(6_000_000);
    const names = JSON.stringify(JSON.parse(new TextDecoder().decode(feezal.glb.subarray(20, 20 + new DataView(feezal.glb.buffer).getUint32(12, true)))));
    for (const id of IDS) expect(names).toContain(`SourHouse3D#${id}`);
    const glb = await modelGlb(doc, model, png), glbBare = await modelGlb(plain, bare, png);
    expect(glb.stats.triangles - glbBare.stats.triangles).toBe(triangles(doc));
    expect(glb.stats.bytes - glbBare.stats.bytes).toBeLessThan(12_000_000);
    const sh3d = await sh3dFile(doc, model, png), files = Object.keys(unzipSync(sh3d));
    expect(files.length).toBeGreaterThan(4);
    expect(sh3d.length - (await sh3dFile(plain, bare, png)).length).toBeLessThan(8_000_000);
    console.info(`cars in exports: ${triangles(doc)} triangles; feezal +${feezal.stats.triangles - before.stats.triangles} triangles, +${feezal.stats.bytes - before.stats.bytes} bytes; GLB +${glb.stats.bytes - glbBare.stats.bytes} bytes; SH3D +${sh3d.length - (await sh3dFile(plain, bare, png)).length} bytes`);
}, 60_000);

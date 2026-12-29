// Whatever house it is: every export can be made and read again.
import {strFromU8, unzipSync} from 'fflate';
import {XMLValidator} from 'fast-xml-parser';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {Mesh} from 'three';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {packProject, unpackProject} from '../src/io/project-file.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {importHome} from '../src/io/sh3d-import/import.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {planSvg} from '../src/plan2d/export.ts';

const paint = async () => ({bytes: new Uint8Array(8), mime: 'image/png' as const});
async function readGlb(name: string, glb: Uint8Array<ArrayBuffer>, drawn: boolean): Promise<void> {
    const n = new DataView(glb.buffer, glb.byteOffset).getUint32(12, true), json = JSON.parse(strFromU8(glb.subarray(20, 20 + n))) as Record<string, object[]>;
    // a piece outside is in no room
    if (JSON.stringify(json).replaceAll('"room":null', '').includes('null')) throw new Error(`${name}: a number is missing`);
    // the pictures are not real here, and Node has none
    delete json['images'];
    delete json['textures'];
    for (const m of (json['materials'] ?? []) as Record<string, unknown>[]) for (const o of [m, m['pbrMetallicRoughness'] as Record<string, unknown> | undefined]) {
        for (const k of Object.keys(o ?? {})) if (/Texture$/.test(k)) delete o![k];
    }
    const file = new Uint8Array(glb);
    file.fill(0x20, 20, 20 + n);
    file.set(new TextEncoder().encode(JSON.stringify(json)), 20);
    await MeshoptDecoder.ready;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), {scene} = await loader.parseAsync(file.buffer, '');
    let triangles = 0;
    scene.traverse(o => {
        const g = (o as Mesh).geometry;
        if (!g) return;
        const p = g.getAttribute('position'), index = g.getIndex()!;
        for (let i = 0; i < index.count; i++) if (index.getX(i) >= p.count) throw new Error(`${name}: index out of range`);
        for (let i = 0; i < p.count; i++) if (!Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))) throw new Error(`${name}: a place that is no number`);
        triangles += index.count / 3;
    });
    if (drawn && !triangles) throw new Error(`${name}: empty`);
}

export async function checkExports(doc: HomeDoc): Promise<void> {
    const model = new HouseBuilder().build(doc), drawn = model.parts.length > 0;
    await readGlb('feezal', (await feezalGlb(doc, model)).glb, drawn);
    await readGlb('glb', (await modelGlb(doc, model, paint)).glb, drawn);
    const sh3d = await sh3dFile(doc, model, paint), valid = XMLValidator.validate(strFromU8(unzipSync(sh3d)['Home.xml']!));
    if (valid !== true) throw new Error(`sh3d: ${valid.err.msg}`);
    const back = await importHome(sh3d);
    if (back.doc.levels.length < doc.levels.length) throw new Error(`sh3d: ${doc.levels.length} storeys went out, ${back.doc.levels.length} came back`);
    for (const l of doc.levels) {
        const svg = XMLValidator.validate(planSvg(doc, l.id));
        if (svg !== true) throw new Error(`svg: ${svg.err.msg}`);
    }
    const file = unpackProject(packProject(doc, new Map()));
    if (file.problems.length || JSON.stringify(file.doc) !== JSON.stringify(doc)) throw new Error(`file: ${file.problems.join()}`);
}

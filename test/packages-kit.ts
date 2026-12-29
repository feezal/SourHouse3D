// GLB files for the tests of model packages, by the program's own writer, and with the JSON changed afterwards.
import {strFromU8, strToU8} from 'fflate';
import {MeshBuilder} from '../src/geom/mesh.ts';
import {roundedBox} from '../src/catalog/kit/shapes.ts';
import {writeGlb, type GlbMaterial} from '../src/io/glb.ts';
import type {V3} from '../src/geom/mesh.ts';

export interface Lump { name: string; object?: string; at: V3; size: V3; material?: Partial<GlbMaterial>; origin?: V3; extras?: object }
/** Boxes, `at` the middle of their underside, metres. `origin`: the place of the node. */
export function testGlb(list: readonly Lump[], change?: (json: Record<string, unknown>) => void): Uint8Array<ArrayBuffer> {
    const materials: GlbMaterial[] = [...new Map(list.map(l => [l.name, {name: l.name, color: '#a08060', ...l.material}])).values()];
    const children = list.map(l => {
        const b = new MeshBuilder(), o = l.origin ?? [0, 0, 0], at: V3 = [l.at[0] - o[0], l.at[1] - o[1], l.at[2] - o[2]];
        b.append(roundedBox(l.size, 0), p => [p[0] + at[0], p[1] + at[1], p[2] + at[2]]);
        return {name: l.object ?? l.name, translation: o as V3, ...(l.extras ? {extras: l.extras} : {}), primitives: [{mesh: b.build(), material: materials.findIndex(x => x.name === l.name)}]};
    });
    const {glb} = writeGlb({name: 'scene', children}, materials);
    return change ? patched(glb, change) : glb;
}
export function patched(glb: Uint8Array, change: (json: Record<string, unknown>) => void): Uint8Array<ArrayBuffer> {
    const v = new DataView(glb.buffer, glb.byteOffset, glb.byteLength), n = v.getUint32(12, true), json = JSON.parse(strFromU8(glb.subarray(20, 20 + n))) as Record<string, unknown>;
    change(json);
    let text = JSON.stringify(json);
    while (strToU8(text).length % 4) text += ' ';
    const j = strToU8(text), out = new Uint8Array(20 + j.length + glb.length - 20 - n), w = new DataView(out.buffer);
    out.set(glb.subarray(0, 20));
    w.setUint32(8, out.length, true);
    w.setUint32(12, j.length, true);
    out.set(j, 20);
    out.set(glb.subarray(20 + n), 20 + j.length);
    return out;
}

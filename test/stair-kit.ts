// Stairs as they come with a house of another program: nothing but a mesh in a box. Made up here, from our own forms and from plain blocks.
import {strToU8, zipSync} from 'fflate';
import {stairParts} from '../src/build/stairs.ts';
import type {ItemType} from '../src/catalog/types.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import {mirrorSegments, stairPreset} from '../src/geom/stairs.ts';
import type {Finish, Stair, StairPreset} from '../src/model/types.ts';
import {box} from './sh3d-import-home.ts';

export const RISE = 2.8;
/** One of our own stairs at the origin. */
export function ownStair(preset: StairPreset, o: Partial<Stair> & {left?: boolean} = {}): Stair {
    const p = stairPreset(preset)!, {left, ...rest} = o, width = o.width ?? p.width, segments = p.segments(RISE, width, o.steps);
    return {id: 's', levelId: 'l0', x: 0, y: 0, rotation: 0, preset, segments: left ? mirrorSegments(segments) : segments, width, style: 'closed', railing: 'both', treads: {material: 'paint'}, ...rest};
}
/** Its mesh as a foreign model: surfaces with names that say nothing, in a unit box. `at`: where the stair's origin is in the box. */
export function asModel(s: Stair, id: string, rise = RISE, finishes: Record<string, Finish> = {}): {type: ItemType; size: {w: number; d: number; h: number}; at: {x: number; y: number}} {
    const parts = stairParts(s, rise, {id: 'l0', elevation: 0}), min = [Infinity, 0, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const {mesh} of parts) mesh.positions.forEach((v, i) => {
        min[i % 3] = Math.min(min[i % 3]!, v);
        max[i % 3] = Math.max(max[i % 3]!, v);
    });
    const size = {w: max[0]! - min[0]!, h: max[1]! - min[1]!, d: max[2]! - min[2]!}, mid = [(min[0]! + max[0]!) / 2, 0, (min[2]! + max[2]!) / 2];
    const names = parts.map((_, i) => `Material__${i}`);
    return {
        size, at: {x: -mid[0]!, y: -mid[2]!},
        type: {
            id: `asset:${id}`, name: {de: 'Treppe', en: 'Stair'}, category: 'decor', size, mount: 'floor', hole: [[{x: 0, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}, {x: 1, y: 0}]],
            slots: names.map((n, i) => ({id: n, label: {de: n, en: n}, finish: finishes[parts[i]!.ref.part!] ?? {material: 'paint', color: `#${(0x404040 + i * 0x101010).toString(16)}`}})),
            build: ({w, d, h}) => parts.map(({mesh}, i) => {
                const k = [w / size.w, h / size.h, d / size.d];
                return {slot: names[i]!, mesh: {...mesh, positions: mesh.positions.map((v, j) => (v - mid[j % 3]!) * k[j % 3]!)} satisfies MeshData};
            }),
        },
    };
}
/** Any triangles as a model with one surface. */
export const meshType = (id: string, mesh: MeshData | null): ItemType => ({
    id: `asset:${id}`, name: {de: 'Treppe', en: 'Stair'}, category: 'decor', size: {w: 1, d: 3, h: 2.8}, mount: 'floor', hole: [[{x: 0, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}, {x: 1, y: 0}]],
    slots: [{id: 'm', label: {de: 'm', en: 'm'}, finish: {material: 'paint'}}], build: () => (mesh ? [{slot: 'm', mesh}] : []),
});

/** A straight stair of 13 blocks as an OBJ, 1 × 3.25 m, 2.6 m up to its last block: the first at the front. */
export const BLOCKS = `mtllib s.mtl\n${Array.from({length: 13}, (_, i) =>
    box(1, 0.2 * (i + 1), 0.25, 'oak', `block${i}`, i * 8).replace(/^v (\S+) (\S+) (\S+)$/gm, (_all, x: string, y: string, z: string) => `v ${x} ${y} ${Number(z) + 3 - i * 0.25}`)).join('')}`;
/** A house with two storeys, `n` such stairs in it, and one piece that is called a stair and has no steps. */
export function stairHome(n = 2, odd = true): Uint8Array {
    const walls = (l: string) => [[0, 0, 800, 0], [800, 0, 800, 600], [800, 600, 0, 600], [0, 600, 0, 0]].map((w, i) =>
        `<wall id='${l}w${i}' level='${l}' xStart='${w[0]}' yStart='${w[1]}' xEnd='${w[2]}' yEnd='${w[3]}' height='250' thickness='30'/>`).join('');
    const piece = (id: string, name: string, model: string, x: number, more = '') =>
        `<pieceOfFurniture id='${id}' level='l0' name='${name}' model='${model}' x='${x}' y='300' width='100' depth='325' height='260' staircaseCutOutShape='M0,0 v1 h1 v-1 z' ${more}/>`;
    const xml = `<?xml version='1.0'?><home version='7200' name='x' wallHeight='250.0'><level id='l0' name='Unten' elevation='0' floorThickness='30' height='250' elevationIndex='0'/>
<level id='l1' name='Oben' elevation='280' floorThickness='30' height='250' elevationIndex='0'/>${walls('l0')}${walls('l1')}
${Array.from({length: n}, (_, i) => piece(`stair${i}`, `Treppe ${i + 1}`, '1/s.obj', 150 + i * 200, i % 2 ? "angle='3.14159265'" : '')).join('\n')}
${odd ? piece('odd', 'Leiter', '2/o.obj', 700) : ''}</home>`;
    const mtl = strToU8('newmtl oak\nKd 0.6 0.4 0.2\n');
    return zipSync({'Home.xml': strToU8(xml), '1/s.obj': strToU8(BLOCKS), '1/s.mtl': mtl, '2/o.obj': strToU8(`mtllib s.mtl\n${box(1, 2, 1, 'oak', 'a', 0)}`), '2/s.mtl': mtl});
}

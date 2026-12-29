// The material library.
import type {Finish} from '../model/types.ts';
import type {Look, MaterialDef} from './types.ts';
import {isOffered} from './offers.ts';
import {painters} from './painters.ts';
import {paramsOf, type Params} from './params.ts';
import {walls} from './sets/walls.ts';
import {wood} from './sets/wood.ts';
import {tiles} from './sets/tiles.ts';
import {roofing} from './sets/roofing.ts';
import {ground} from './sets/ground.ts';
import {fabrics} from './sets/fabrics.ts';
import {solids} from './sets/solids.ts';

const defs = new Map<string, MaterialDef>();
for (const m of [walls, wood, tiles, roofing, ground, fabrics, solids].flat()) {
    if (defs.has(m.id)) throw new Error(`materials: ${m.id} is there twice`);
    const painter = painters[m.id];
    defs.set(m.id, painter ? {...m, paint: (finish, pxPerMetre) => painter(paramsOf(m, finish), lookOf(m, finish).color, pxPerMetre)} : m);
}
/** An unknown id (a file of a newer version) is shown as paint. */
export const materialDef = (id: string): MaterialDef => defs.get(id) ?? defs.get('paint')!;
export const hasMaterial = (id: string): boolean => defs.has(id);
export const allMaterials = (): MaterialDef[] => [...defs.values()];

/** Every parameter of the finish with its value in force; what an inspector shows. */
export const finishParams = (finish: Finish): Params => paramsOf(materialDef(finish.material), finish);

/** Average colour, roughness, metalness, opacity and relief with the tint and the parameters taken into account. */
export const finishLook = (finish: Finish): Look => lookOf(materialDef(finish.material), finish);
function lookOf(def: MaterialDef, finish: Finish): Look {
    const tint = def.tintable && finish.color ? finish.color : undefined;
    return {
        color: tint ?? def.color, roughness: def.roughness, metalness: def.metalness ?? 0, opacity: def.opacity ?? 1, relief: def.relief ?? 0,
        ...def.look?.(tint === finish.color ? finish : {...finish, color: undefined}),
    };
}

const PAINTED = new Set(['paint', 'plaster', 'wallpaper']);
/**
 * The colour that goes along when another material is chosen. A tone of one's own does, and a wall colour to the next kind of
 * wall colour (white paint → white plaster); the usual tone of a material does not: tiles are red, slate is not.
 */
export function carriedColor(finish: Finish, to: MaterialDef): string | undefined {
    const from = materialDef(finish.material), color = finish.color?.toLowerCase();
    if (!color || !from.tintable || !to.tintable) return undefined;
    const usual = (m: MaterialDef) => [m.color, ...(m.swatches ?? []).map(s => s.color)].some(c => c.toLowerCase() === color);
    return (PAINTED.has(from.category) && PAINTED.has(to.category)) || !(usual(from) || isOffered(color)) || usual(to) ? finish.color : undefined;
}

// The catalogue: the built-in sets and the models of the open project.
import type {ItemType} from './types.ts';
import {seating} from './sets/seating.ts';
import {tables} from './sets/tables.ts';
import {beds} from './sets/beds.ts';
import {storage} from './sets/storage.ts';
import {modular} from './sets/modular.ts';
import {media} from './sets/media.ts';
import {kitchen} from './sets/kitchen.ts';
import {bath} from './sets/bath.ts';
import {lighting} from './sets/lighting.ts';
import {plants} from './sets/plants.ts';
import {outdoor} from './sets/outdoor.ts';
import {decor} from './sets/decor.ts';
import {smarthome} from './sets/smarthome.ts';

const types = new Map<string, ItemType>();
for (const x of [seating, tables, beds, storage, modular, media, kitchen, bath, lighting, plants, outdoor, decor, smarthome].flat()) {
    if (types.has(x.id)) throw new Error(`catalogue: ${x.id} is there twice`);
    types.set(x.id, x);
}
let version = 0;

/** Types that had another id once: documents, undo steps and copies from then still say it. */
const FORMER: Record<string, string> = {
    pax: 'wardrobe-modular', 'pax-corner': 'wardrobe-modular-corner', billy: 'bookcase-modular', 'billy-corner': 'bookcase-modular-corner',
    kallax: 'cube-shelf', besta: 'media-bench', 'malm-chest': 'chest-plain', 'hemnes-chest': 'chest-country', 'lack-table': 'table-side-square',
    'lack-shelf': 'wall-shelf-floating', ivar: 'shelf-pine', poang: 'armchair-bentwood',
};

export const itemType = (id: string): ItemType | undefined => types.get(id) ?? (Object.hasOwn(FORMER, id) ? types.get(FORMER[id]!) : undefined);
export const allItemTypes = (): ItemType[] => [...types.values()];
export const catalogVersion = (): number => version;
/** An imported model ('asset:<id>'). */
export function registerItemType(x: ItemType): void {
    types.set(x.id, x);
    version++;
}
export function unregisterItemType(id: string): void {
    if (types.delete(id)) version++;
}
/** The item's parameters with the defaults filled in. */
export function resolveParams(x: ItemType, params: Record<string, number | string | boolean> = {}): Record<string, number | string | boolean> {
    const out: Record<string, number | string | boolean> = {};
    // of another kind (an older piece, a damaged file) it would end up in the geometry as NaN
    for (const p of x.params ?? []) out[p.id] = typeof params[p.id] === typeof p.default ? params[p.id]! : p.default;
    return out;
}

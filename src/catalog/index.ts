// The catalogue: the built-in sets and the models of the open project.
import type {ItemLight, ItemSize, ItemType, Params, SlotSpec, Text} from './types.ts';
import {LOOK} from './types.ts';
import {regrid, type Shaped} from './grid.ts';
import type {Look} from './looks.ts';
import {metalTypes} from './sets/metal.ts';
import {seating} from './sets/seating.ts';
import {gaming} from './sets/gaming.ts';
import {games} from './sets/games.ts';
import {hall} from './sets/hall.ts';
import {fitness} from './sets/fitness.ts';
import {party} from './sets/party.ts';
import {music} from './sets/music.ts';
import {printers} from './sets/printer.ts';
import {flatpack} from './sets/flatpack.ts';
import {household} from './sets/household.ts';
import {lounge} from './sets/lounge.ts';
import {modern} from './sets/modern.ts';
import {tables} from './sets/tables.ts';
import {beds} from './sets/beds.ts';
import {storage} from './sets/storage.ts';
import {modular} from './sets/modular.ts';
import {media} from './sets/media.ts';
import {kitchen} from './sets/kitchen.ts';
import {bath} from './sets/bath.ts';
import {lighting} from './sets/lighting.ts';
import {plants} from './sets/plants.ts';
import {gardenPlants} from './sets/garden-plants.ts';
import {outdoor} from './sets/outdoor.ts';
import {aerials, building} from './sets/building.ts';
import {gates} from './sets/gate.ts';
import {bins} from './sets/bins.ts';
import {decor} from './sets/decor.ts';
import {smarthome} from './sets/smarthome.ts';
import {carsInto, vehicles} from './sets/vehicles.ts';
import {bikesInto, twoWheelers} from './sets/two-wheelers.ts';
import {techPower} from './sets/tech-power.ts';
import {techWater} from './sets/tech-water.ts';
import {techHeating} from './sets/tech-heating.ts';
import {techNetwork} from './sets/tech-network.ts';
import {techIrrigation} from './sets/tech-irrigation.ts';
import {techPool} from './sets/tech-pool.ts';
import {techAir} from './sets/tech-air.ts';

const types = new Map<string, ItemType>();
for (const x of [seating, gaming, games, hall, fitness, printers, lounge, tables, beds, storage, modular, flatpack, household, modern, metalTypes(), media, kitchen, bath, lighting, plants, gardenPlants, outdoor, party, bins, building, aerials, gates, decor, smarthome, twoWheelers, vehicles, techPower, techWater, techHeating, techNetwork, techIrrigation, techPool, techAir].flat()) {
    if (types.has(x.id)) throw new Error(`catalogue: ${x.id} is there twice`);
    types.set(x.id, x);
}
for (const x of music) {
    if (types.has(x.id)) throw new Error(`catalogue: ${x.id} is there twice`);
    types.set(x.id, x);
}
/** what everybody has, whatever add-on sets there are on this server */
const BUILT_IN: readonly ItemType[] = [...types.values()];
let version = 0;

/** Types that had another id once: documents, undo steps and copies from then still say it. */
const FORMER: Record<string, string> = {
    pax: 'wardrobe-modular', 'pax-corner': 'wardrobe-modular-corner', billy: 'bookcase-modular', 'billy-corner': 'bookcase-modular-corner',
    kallax: 'cube-shelf', besta: 'media-bench', 'malm-chest': 'chest-plain', 'hemnes-chest': 'chest-country', 'lack-table': 'table-side-square',
    'lack-shelf': 'wall-shelf-floating', ivar: 'shelf-pine', poang: 'armchair-bentwood',
};

export const itemType = (id: string): ItemType | undefined => types.get(id) ?? (Object.hasOwn(FORMER, id) ? types.get(FORMER[id]!) : undefined);
export const allItemTypes = (): ItemType[] => [...types.values()];
export const builtInTypes = (): readonly ItemType[] => BUILT_IN;
export const catalogVersion = (): number => version;
/** An imported model ('asset:<id>'). */
export function registerItemType(x: ItemType): void {
    types.set(x.id, x);
    version++;
}
carsInto(registerItemType);
bikesInto(registerItemType);
export function unregisterItemType(id: string): void {
    if (types.delete(id)) version++;
}
/** The looks of add-on sets, in place of those that were there before. The types that have looks are made anew, so whatever was built from them is too. */
export function adoptLooks(looks: readonly Look[]): void {
    for (const x of metalTypes(looks)) registerItemType(x);
}
/** Fetches the shapes of these types where they are not there yet (cars). True if any arrived only now: what was built of them before is a stand-in. */
export async function loadShapes(ids: Iterable<string>): Promise<boolean> {
    const waiting = [...new Set(ids)].map(id => types.get(id)?.load).filter(l => l !== undefined);
    await Promise.all(waiting.map(l => l()));
    return waiting.length > 0;
}
/** What a new piece of a type starts with. */
export const freshOf = (x: ItemType): {size: ItemSize; params?: Params} => x.fresh ?? {size: x.size};
/** What a piece is called: a tree by its species. */
export const calledAs = (x: ItemType, params: Params = {}): Text => x.called?.(resolveParams(x, params)) ?? x.name;
/** The ready-made sizes that go with the look of a piece; without one, those for a new piece. */
export function sizesFor(x: ItemType, params: Params = x.fresh?.params ?? {}): NonNullable<ItemType['sizes']> {
    const of = (p?: Params) => p?.[LOOK] ?? '';
    return (x.sizes ?? []).filter(s => s.params?.[LOOK] === undefined || of(s.params) === of(params));
}
/** It names a look that is not there: it stays so in the house, and ours is shown. */
export function lacksLook(x: ItemType, params: Params = {}): boolean {
    const p = x.params?.find(q => q.id === LOOK), v = params[LOOK];
    return p?.type === 'select' && typeof v === 'string' && !p.options.some(o => o.value === v);
}
/** The surfaces of a type as they are with these parameters. */
export function slotsOf(x: ItemType, params: Params = {}): SlotSpec[] {
    const own = x.wears?.(params);
    return own ? x.slots.map(s => (own[s.id] ? {...s, finish: own[s.id]!} : s)) : x.slots;
}
/** The lights of a piece as it is; none for what is no lamp, or not with these parameters. */
export const lightsOf = (x: ItemType | undefined, size: ItemSize, params?: Params): ItemLight[] => x?.light?.({w: size.w, d: size.d, h: size.h}, resolveParams(x, params)) ?? [];
/** Size and parameters of a piece after its parameters changed from `from` to `to`. */
export const reshaped = (x: ItemType, size: ItemSize, from: Params, to: Params): Shaped =>
    (x.grid ? regrid(x, size, from, to) : {size: x.resized?.(size, from, to) ?? size, params: to});
/** The item's parameters with the defaults filled in. */
export function resolveParams(x: ItemType, params: Record<string, number | string | boolean> = {}): Record<string, number | string | boolean> {
    const out: Record<string, number | string | boolean> = {};
    // of another kind (an older piece, a damaged file) it would end up in the geometry as NaN
    for (const p of x.params ?? []) out[p.id] = typeof params[p.id] === typeof p.default ? params[p.id]! : p.default;
    return out;
}

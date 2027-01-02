// Trees are one type, and nobody looks for "tree": in the catalogue and in a search each species stands by itself. What is shown there is the type with
// the name, size and parameters of one of its kinds; what is placed is the type. Pure.
import type {ItemType, Params} from './types.ts';

const made = new WeakMap<ItemType, ItemType[]>();
const SPECIES = 'species';
/** A type by its kinds, where these are things of their own; else the type. */
export function kindsOf(x: ItemType): readonly ItemType[] {
    if (!x.spread || x.kind !== undefined) return [x];
    let list = made.get(x);
    if (!list) {
        made.set(x, list = (x.sizes ?? []).map(s => {
            const {sizes: _sizes, kinds: _kinds, ...rest} = x;
            return {...rest, kind: String(s.params?.[SPECIES]), name: typeof s.label === 'string' ? {de: s.label, en: s.label} : s.label, size: s.size, fresh: {size: s.size, params: s.params ?? {}}, keywords: [s.words ?? '', ...(x.keywords ?? [])]};
        }));
    }
    return list;
}
export const spreadOut = (types: readonly ItemType[]): ItemType[] => types.flatMap(kindsOf);
/** What tells a piece of the catalogue from the others: its type, and its species. */
export const pieceKey = (id: string, params?: Params): string => (params?.[SPECIES] === undefined ? id : `${id}:${String(params[SPECIES])}`);
export const keyOf = (x: ItemType): string => (x.kind === undefined ? x.id : `${x.id}:${x.kind}`);
/** How a kind is shown in a small picture: grown, for a young birch looks like a young beech. */
export const pictureOf = (x: ItemType): {size: ItemType['size']; params: Params} | undefined => (x.kind === undefined || !x.fresh ? undefined : {...x.fresh, size: x.stages?.(x.fresh.params).at(-1)?.size ?? x.size});
/** How a kind is placed; undefined: as its type comes. */
export const presetOf = (x: ItemType): {size: ItemType['size']; params: Params} | undefined => (x.kind === undefined ? undefined : x.fresh);

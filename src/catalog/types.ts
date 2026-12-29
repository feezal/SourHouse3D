// The furniture catalogue: every type builds itself from its size and parameters. Pure: no three.js, no DOM.
import type {Finish, Pt} from '../model/types.ts';
import type {Motion} from '../build/types.ts';
import type {MeshData, V3} from '../geom/mesh.ts';

export interface Text { de: string; en: string }

export type CatalogCategory =
    | 'living' | 'sleeping' | 'dining' | 'office' | 'storage' | 'kitchen' | 'bath' | 'laundry' | 'media'
    | 'lighting' | 'kids' | 'decor' | 'outdoor' | 'plants' | 'smarthome' | 'vehicles';

export type ParamSpec =
    | {id: string; label: Text; type: 'number'; default: number; min: number; max: number; step: number; unit?: 'm' | '°' | ''}
    | {id: string; label: Text; type: 'boolean'; default: boolean}
    | {id: string; label: Text; type: 'select'; default: string; options: {value: string; label: Text}[]};

export interface SlotSpec {
    /** also the `part` of its mesh, e.g. 'fabric', 'legs', 'top' */
    id: string;
    label: Text;
    finish: Finish;
}

export interface ItemSize { w: number; d: number; h: number }

/** A picture on a part of an imported model, already unpacked: row 0 is its top. */
export interface Picture {
    /** unique, for the views' caches */
    id: string;
    width: number;
    height: number;
    /** RGBA, sRGB */
    data: Uint8ClampedArray;
    /** has holes: leaves, a wire mesh */
    cutout?: boolean;
}

export interface ItemPart {
    slot: string;
    /** local: X = width (−w/2…w/2), Y = up from the item's bottom, Z = depth (−d/2 back … +d/2 FRONT) */
    mesh: MeshData;
    /** what is no choice of the user's and in no slot, e.g. the dark in a joint */
    finish?: Finish;
    /** default 'item' */
    glass?: boolean;
    glow?: boolean;
    doubleSided?: boolean;
    /** a part that moves: its mesh is then local to `pivot`, a point of the item, and modelled CLOSED (screen down, curtain drawn) */
    motion?: Motion;
    /** default [0, 0, 0] */
    pivot?: V3;
    /** how far it is moved: 0 = closed, 1 = open */
    state?: number;
    /** shown while the slot has no finish of its own; `mesh` is the same mesh with one repeat of the picture per texture unit (v upwards) */
    picture?: {image: Picture; mesh: MeshData};
}

export interface PlanPath {
    /** SVG path data in local plan metres: x −w/2…w/2, y −d/2 (back) … +d/2 (front) */
    d: string;
    /** 'body': filled outline; 'soft': lighter fill (cushions); 'line': detail line; 'dash': hidden/overhead */
    style: 'body' | 'soft' | 'line' | 'dash';
}

export interface ItemType {
    id: string;
    name: Text;
    category: CatalogCategory;
    /** words for the search, both languages, lower case */
    keywords?: string[];
    size: ItemSize;
    /** only these sizes make sense (standard modules); the inspector offers them as presets */
    sizes?: {label: string; size: ItemSize; params?: Record<string, number | string | boolean>}[];
    min?: Partial<ItemSize>;
    max?: Partial<ItemSize>;
    /** which axes the user may stretch; default all */
    resize?: {w?: boolean; d?: boolean; h?: boolean};
    /** where it goes when it is dropped */
    mount: 'floor' | 'wall' | 'ceiling';
    /** its back is put against a wall when it comes near one */
    snapBack?: boolean;
    /** default elevation (wall-mounted ones, worktop appliances) */
    elevation?: number;
    /** it is a roof (an imported one): hidden and faded with the roofs */
    roof?: boolean;
    /** laid on a roof it takes over the pitch and the direction of the face (geom/on-roof.ts) */
    onRoof?: boolean;
    /** an imported stair: the outline of the hole it needs in the floor above, 0…1 over its width and depth from the back left corner */
    hole?: Pt[][];
    /** things may stand on it at this share of its height (1 = its top) */
    surface?: number;
    params?: ParamSpec[];
    /** the size that goes with other parameters, e.g. a field with one more row of modules; without it the size stays */
    resized?(size: ItemSize, from: Record<string, number | string | boolean>, to: Record<string, number | string | boolean>): ItemSize;
    /** pulling at its side changes this parameter (a number) and not the size of its pieces */
    pull?: {w?: string; d?: string};
    /** what follows from size and parameters, for the inspector to show */
    facts?(size: ItemSize, params: Record<string, number | string | boolean>): {id: string; label: Text; value: Text}[];
    slots: SlotSpec[];
    build(size: ItemSize, params: Record<string, number | string | boolean>): ItemPart[];
    symbol?(size: ItemSize, params: Record<string, number | string | boolean>): PlanPath[];
    /** projectors: the middle of the lens (local); it looks to the front. Its throw ratio is the parameter `throw`. See projection.ts */
    lens?(size: ItemSize): V3;
    /** projection screens: the white area one projects on, with its middle at height y and depth z (local) */
    picture?(size: ItemSize, params: Record<string, number | string | boolean>): {w: number; h: number; y: number; z: number};
    /** it hangs from its top: another ready-made size keeps that where it is */
    hangs?: boolean;
    /** lamps: where the light comes from (local) */
    light?(size: ItemSize): {position: V3; kind: 'point' | 'spot'; power: number; color: string}[];
}

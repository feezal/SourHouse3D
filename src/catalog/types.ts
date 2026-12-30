// The furniture catalogue: every type builds itself from its size and parameters. Pure: no three.js, no DOM.
import type {Finish, HungPicture, Pt} from '../model/types.ts';
import type {Motion} from '../build/types.ts';
import type {GridKind} from './grid.ts';
import type {MeshData, V3} from '../geom/mesh.ts';

export interface Text { de: string; en: string }

export type CatalogCategory =
    | 'living' | 'sleeping' | 'dining' | 'office' | 'storage' | 'kitchen' | 'bath' | 'laundry' | 'media'
    | 'lighting' | 'kids' | 'decor' | 'outdoor' | 'plants' | 'smarthome' | 'vehicles';

export type ParamSpec =
    | {id: string; label: Text; type: 'number'; default: number; min: number; max: number; step: number; unit?: 'm' | '°' | '%' | ''}
    | {id: string; label: Text; type: 'boolean'; default: boolean}
    | {id: string; label: Text; type: 'select'; default: string; options: {value: string; label: Text}[]};
/** columns, rows and what is in their cells, as one text (grid.ts); edited in the picture of the front */
export interface GridParam { id: string; label: Text; type: 'grid'; default: string }
export type Params = Record<string, number | string | boolean>;
/** The parameter that says how many candles a conifer has, and the colour they shine in. */
export const CANDLES = 'candles';
export const CANDLE_LIGHT = '#ffbd6a';
/** The parameter that names the look of a system. A house may name one that this device does not have: it stays as it is, and our own is shown. */
export const LOOK = 'look';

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

/** A picture of the person's own. Its pixels are in the project's assets; whoever shows it reads them, and shows `under` until they are there. */
export interface OwnPicture {
    /** the asset */
    id: string;
    own: true;
    /** pixels */
    width: number;
    height: number;
    /** #rrggbb: what is seen through its transparent parts */
    under: string;
}
export const isOwn = (p: Picture | OwnPicture | undefined): p is OwnPicture => p !== undefined && 'own' in p;

/** A place for a picture in a piece: the frame's middle and lower edge, its outside, and the area the picture is seen in. */
export interface Frame { x: number; y: number; w: number; h: number; field: {w: number; h: number} }
/** A picture and how it hangs, ready for `build`. */
export interface Hung extends Omit<HungPicture, 'asset'> {
    id: string;
    width: number;
    height: number;
    /** the piece is mirrored, and the picture must not be */
    flipped?: boolean;
}

/** Small flames beside a part, and how far their light on it reaches, in metres. */
export interface Gleam { at: V3[]; reach: number }

/**
 * How a part of a machine goes while the machine works (local, metres): across, in depth, and from 0 to 100 %. It is modelled where all
 * three begin. Nothing moves by itself here; the home automation the house goes to can show it.
 */
export interface Working { a?: V3; b?: V3; progress?: V3 }

export interface ItemPart {
    slot: string;
    /** local: X = width (−w/2…w/2), Y = up from the item's bottom, Z = depth (−d/2 back … +d/2 FRONT) */
    mesh: MeshData;
    /** what is no choice of the user's and in no slot, e.g. the dark in a joint */
    finish?: Finish;
    /** default 'item' */
    glass?: boolean;
    glow?: boolean;
    /** a glowing part that is thin: the bulbs behind it (local). It is bright near them and dim between them, instead of evenly lit */
    bulbs?: V3[];
    /** what small flames close to it light up when the lamp is on (local): the boughs around the candles of a tree */
    gleam?: Gleam;
    doubleSided?: boolean;
    /** a part that moves: its mesh is then local to `pivot`, a point of the item, and modelled CLOSED (screen down, curtain drawn) */
    motion?: Motion;
    /** default [0, 0, 0] */
    pivot?: V3;
    /** how far it is moved: 0 = closed, 1 = open */
    state?: number;
    /** it moves while the machine works; `part`: what it is ('head', 'bed') whatever its slots are. `motion` is then where a half-finished job has it */
    work?: Working & {part: string};
    /** half of a folding arm (0: from the shoulder to the elbow, 1: from the elbow to the hand) of the arm `arm`: drawn as it stands, its mesh local to `pivot`, its joint. The exports hand each half on as a node of its own, so a reader can turn it */
    limb?: {arm: number; half: 0 | 1};
    /** the cable of this charging point (0, 1) as it hangs on the box: the exports have it besides the one in the car */
    cable?: number;
    /** what the machine is making at the moment: for our own pictures only, whoever shows the machine at work draws his own */
    making?: boolean;
    /** shown while the slot has no finish of its own; `mesh` is the same mesh with one repeat of the picture per texture unit (v upwards) */
    picture?: {image: Picture | OwnPicture; mesh: MeshData};
}

export interface PlanPath {
    /** SVG path data in local plan metres: x −w/2…w/2, y −d/2 (back) … +d/2 (front) */
    d: string;
    /** 'body': filled outline; 'soft': lighter fill (cushions); 'line': detail line; 'dash': hidden/overhead */
    style: 'body' | 'soft' | 'line' | 'dash';
}

export interface ItemLight {
    position: V3;
    kind: 'point' | 'spot';
    power: number;
    color: string;
    /** how large it looks from afar, for programs that draw a glow around it; default: a bulb */
    diameter?: number;
}

/** Where a charging plug goes into a car (local): the middle of the flap, the way the skin looks there, and the slot the flap is made of. */
export interface Port { at: V3; out: V3; slot: string }
/** A box that charges cars (local, metres). */
export interface Charger {
    /** one for each cable. `exits`: the cable's way out of the box, from the box to the last point above the floor; `drop`: over which place on the floor that hangs */
    points: {exits: V3[]; drop: [x: number, z: number]}[];
    /** that of the cable, from the box to its plug */
    length: number;
}

export type WasteKind = 'residual' | 'paper' | 'organic' | 'packaging' | 'glass' | 'other';
export interface Waste { kind: WasteKind; litres: number; body: {at: V3; size: V3}; top: V3; /** bags that are put out for the collection and are not there otherwise */ bag?: true }

export interface ItemType {
    id: string;
    /** its model has not been read yet: building it asks for that, and another type takes its place when it is there */
    pending?: boolean;
    name: Text;
    category: CatalogCategory;
    /** words for the search, both languages, lower case */
    keywords?: string[];
    /** in the common sizes of what one takes home flat-packed: the catalogue shows these together on demand */
    flatpack?: boolean;
    /** in the taste of the 1920s to 1960s, steel tube to slim wooden legs: the catalogue shows these together on demand too */
    modern?: boolean;
    size: ItemSize;
    /** only these sizes make sense (standard modules); the inspector offers them as presets */
    sizes?: {label: string | Text; size: ItemSize; params?: Record<string, number | string | boolean>}[];
    min?: Partial<ItemSize>;
    max?: Partial<ItemSize>;
    /** what a new one starts with, when that is not `size` and the usual parameters */
    fresh?: {size: ItemSize; params: Params};
    /** made of columns and rows: its size follows from them (grid.ts) */
    grid?: GridKind;
    /** the finishes of slots that are others with these parameters */
    wears?(params: Params): Record<string, Finish>;
    /** which axes the user may stretch; default all */
    resize?: {w?: boolean; d?: boolean; h?: boolean};
    /** it exists in this size and no other (a car): a measure typed for it changes nothing */
    oneSize?: true;
    /** where it goes when it is dropped */
    mount: 'floor' | 'wall' | 'ceiling';
    /** its back is put against a wall when it comes near one */
    snapBack?: boolean;
    /** default elevation (wall-mounted ones, worktop appliances) */
    elevation?: number;
    /** one walks through it or under it (a porch, an awning): in front of a door it is in nobody's way */
    shelter?: true;
    /** it is a roof (an imported one): hidden and faded with the roofs */
    roof?: boolean;
    /** laid on a roof it takes over the pitch and the direction of the face (geom/on-roof.ts) */
    onRoof?: boolean;
    /** it stands in a roof and comes out of it (a chimney): put over one it takes its height from it, goes along when the roof changes, and gets sheet metal around it there (geom/on-roof.ts `throughRoof`, build/items.ts). With a size: only a mast of that size in its middle does (catalog/on-roofs.ts `stemOf`) */
    inRoof?: true | {w: number; d: number};
    /** an imported stair: the outline of the hole it needs in the floor above, 0…1 over its width and depth from the back left corner */
    hole?: Pt[][];
    /** things may stand on it at this share of its height (1 = its top) */
    surface?: number;
    params?: (ParamSpec | GridParam)[];
    /** the size that goes with other parameters, e.g. a field with one more row of modules; without it the size stays */
    resized?(size: ItemSize, from: Record<string, number | string | boolean>, to: Record<string, number | string | boolean>): ItemSize;
    /** another depth comes from pulling it out to the front: its back stays where it is */
    backStays?: boolean;
    /** pulling at its side changes this parameter (a number) and not the size of its pieces */
    pull?: {w?: string; d?: string};
    /** what follows from size and parameters, for the inspector to show */
    facts?(size: ItemSize, params: Record<string, number | string | boolean>): {id: string; label: Text; value: Text}[];
    slots: SlotSpec[];
    /** Its shape is not there yet: `build` and `symbol` give a stand-in and fetch it. This fetches it too and tells when it is there, as another type under the same id. */
    load?(): Promise<void>;
    /** `hung`: by the number of the frame; only for types with `frames` */
    build(size: ItemSize, params: Record<string, number | string | boolean>, hung?: readonly (Hung | undefined)[]): ItemPart[];
    /** pictures of the person's own can hang in these */
    frames?(size: ItemSize, params: Record<string, number | string | boolean>): Frame[];
    /** parameters and slots that say nothing once every frame has a picture of the person's own */
    onlyMotif?: string[];
    symbol?(size: ItemSize, params: Record<string, number | string | boolean>): PlanPath[];
    /** projectors: the middle of the lens (local); it looks to the front. Its throw ratio is the parameter `throw`. See projection.ts */
    lens?(size: ItemSize): V3;
    /** projection screens: the white area one projects on, with its middle at height y and depth z (local) */
    picture?(size: ItemSize, params: Record<string, number | string | boolean>): {w: number; h: number; y: number; z: number};
    /** it hangs from its top: another ready-made size keeps that where it is */
    hangs?: boolean;
    /** it blows air out all round through a gap: the middle of that ring at half its height (local), its outside width and depth, and the gap's height */
    airflow?(size: ItemSize, params: Record<string, number | string | boolean>): {at: V3; ring: [number, number]; height: number};
    /** a machine with parts that `work`: what kind, and where something grows on it: the middle of that area (local) and its width and depth */
    work?(size: ItemSize, params: Record<string, number | string | boolean>): {kind: string; grows?: {at: V3; size: [number, number]}};
    /** a wall box: with its parameters `plugged` and `plugged2` its cables go to the cars that stand near (charging.ts), and `build` is then told `rest`/`rest2`: how many loops stay on the hook */
    charger?(size: ItemSize, params: Params): Charger;
    /** a car: where it is charged; null: it is not */
    port?(params: Params, size?: ItemSize): Port | null;
    /**
     * a refuse bin: what goes in, how much it holds, its body as a box (`at`: the middle of its underside, local) and the middle of its lid's upper side.
     * For a home automation that shows when it is collected; its lid is a part with a `motion`
     */
    waste?(size: ItemSize, params: Params): Waste;
    /** the slots its wheels are made of: a part of their own for whoever paints on the body how full it is */
    wheels?: readonly string[];
    /**
     * a folding-arm awning, for whoever moves it: how far it is out (0 = in, 1 = out), the way of its front bar from in to out, and for each arm its shoulder, the place its
     * hand has on the bar when that is in, the direction its elbow goes to, and the length of each of its two halves (local)
     */
    awning?(size: ItemSize, params: Params): {state: number; travel: V3; arms: {shoulder: V3; hand: V3; elbow: V3; length: number}[]; /** its upper side all out, `z` from the middle of its depth */ top(z: number): number};
    /** its light is that of an appliance: it is no lamp of the room, does not go on by itself in the dark, and is furniture for the exports */
    device?: true;
    /** lamps: where the light comes from (local); an empty list: with these parameters it is none (catalog/index.ts `lightsOf`) */
    light?(size: ItemSize, params?: Params): ItemLight[];
    /** the lamp is only a part of it, made of these slots: the exports hand that on as a piece of its own with a name of its own (`Item.lightName`), so a home automation can switch the candles and not the tree */
    lamp?: {id: string; slots: string[]};
}

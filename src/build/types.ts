// What the builders make of the document: parts with a mesh, a finish and a reference back to the entity.
import type {FormChoice, PlantSlot} from '../catalog/plants/form.ts';
import type {ItemSize} from '../catalog/types.ts';
import type {EntityRef, Finish, Id, Opening, Pt} from '../model/types.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import type {Gleam, OwnPicture, Picture, PlantPart, Working} from '../catalog/types.ts';

export type PartRole =
    | 'wall' | 'wall-top' | 'floor' | 'ceiling' | 'slab' | 'roof' | 'roof-lining' | 'roof-trim'
    | 'frame' | 'glass' | 'leaf' | 'shutter' | 'board' | 'stair' | 'railing' | 'item' | 'zone' | 'barrier' | 'line';

export type Motion =
    /** about the node's vertical axis, radians in three.js's sense */
    | {type: 'hinge'; turn: number}
    /** along the node's local axes */
    | {type: 'slide'; by: V3}
    /** about the node's local x axis (a garage door about its top, a tilted window about its bottom), or another line through it (length 1) */
    | {type: 'tilt'; turn: number; axis?: V3}
    /** a curtain that is wound up at the node: moves by `by`, and what comes past the node stays there, flat */
    | {type: 'roll'; by: V3}
    /** a curtain that is pushed together towards the node: along the local x axis its width shrinks to the share `to` */
    | {type: 'gather'; to: number}
    /**
     * several turns, one within the other, all about lines along the local x axis: a ladder that is unfolded. The innermost comes first;
     * each about its place [y, z] as modelled, while the state goes from `from` to `to`
     */
    | {type: 'fold'; joints: readonly {at: readonly [number, number]; turn: number; from: number; to: number}[]};

/** What is behind the face of glass blocks one looks at: the open air, a room while one stands outside, or another room. */
export type Behind = 'sky' | 'room' | 'next';
/** One face of a wall of glass blocks. Its UVs count the blocks, 0…1 across each, not metres. */
export interface BlockFace { pattern: 'clear' | 'wavy' | 'frosted'; /** of one block, metres */ size: readonly [number, number]; behind: Behind }

export interface Part {
    /** unique in the house and stable over rebuilds: `${kind}:${id}:${part}` */
    key: string;
    ref: EntityRef;
    levelId: Id;
    role: PartRole;
    /** in WORLD coordinates (absolute elevation), unless `node` is set */
    mesh: MeshData;
    finish: Finish;
    /**
     * A part that moves (door leaf, shutter, garage door) or that is placed (furniture): the mesh is in local
     * coordinates and stands at `position`, turned by `rotationY` radians (three.js's sense).
     */
    node?: {position: V3; rotationY: number; mirrored?: boolean};
    /** from closed (as modelled) to open */
    motion?: Motion;
    /** how far it has moved: 0 = as modelled (closed), 1 = all the way (open). build/motion.ts says where that puts it */
    state?: number;
    /** it moves while its machine works, in the mesh's own coordinates; it stands where that begins at state 0 */
    work?: Working & {part: string};
    /** half of a folding arm, standing at `node`, its joint; no motion: whoever moves it turns it there */
    limb?: {arm: number; half: 0 | 1};
    /** the cable of this charging point of a wall box, hung up or in a car */
    cable?: number;
    /** what a machine is making: not part of the machine */
    making?: boolean;
    /** a picture instead of the finish's material (its colour stays the finish); the mesh's UVs count its repeats */
    picture?: Picture | OwnPicture;
    /** the picture on a screen that is on: it shines by itself */
    screen?: true;
    /** of a plant that grows from its species: the view draws finer and coarser ones of its form, the mesh here is the plain one for files and the pointer */
    plant?: PlantPart;
    /** of a hedge or a bed: all its plants of one species that wear this finish. The mesh has them together, in the coordinates of the house, as plain ones */
    grove?: {slot: PlantSlot; plants: readonly Grown[]};
    /** visible from both sides (leaves of plants, curtains) */
    doubleSided?: boolean;
    /** glass blocks: how they look; the finish says their colour and how much one sees through where nobody knows better */
    blocks?: BlockFace;
    /** emits light when its item's light is on (a lamp's bulb or shade), a TV's screen */
    glow?: boolean;
    /** the bulbs behind a thin shade, in the mesh's own coordinates: it glows around them */
    bulbs?: V3[];
    /** the small flames that light it up when its item's light is on, in the mesh's own coordinates */
    gleam?: Gleam;
}

/** A plant of a hedge or a bed: its form, its size and where it stands. */
export interface Grown { choice: FormChoice; size: ItemSize; at: V3; /** radians, three.js's sense */ turn: number }

/** A surface of the garden: an area, or a drive that is drawn as a roof (geom/ground-roofs.ts). */
export const isGround = (p: Pick<Part, 'ref' | 'role'>): boolean => p.ref.kind === 'zone' || (p.ref.kind === 'roof' && p.role === 'zone');

export interface LightSource {
    ref: EntityRef;
    levelId: Id;
    position: V3;
    color: string;
    /** lumen-like, relative: 1 = an ordinary room lamp */
    power: number;
    /** how large it looks, when it is no single bulb */
    diameter?: number;
    on: boolean;
    kind: 'point' | 'spot';
}

/** Everything the 3D view, the plan and the exports need. Parts of an unchanged entity are the SAME objects as before. */
export interface HouseModel {
    parts: Part[];
    lights: LightSource[];
    /** per level: holes in its floor slab (stairs from below) */
    floorHoles: Record<Id, Pt[][]>;
    /** openings higher than their wall is there: as they are shown, null = not at all */
    fitted: ReadonlyMap<Id, Opening | null>;
}

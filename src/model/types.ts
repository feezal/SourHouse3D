// The document: everything that is saved, nothing that can be derived from it. No three.js, no DOM.
//
// Conventions (they hold everywhere in the code):
//  - Units are metres and degrees. Lengths are rounded to 0.1 mm when they enter the document.
//  - Plan coordinates: x to the right, y DOWN the plan (as on screen, as in Sweet Home 3D).
//  - World (three.js, glTF): X = plan x, Y = up, Z = plan y. See geom/vec.ts `toWorld`.
//  - A rotation is in degrees and turns CLOCKWISE on the plan (x towards y). In three.js: rotation.y = -rad(rotation).
//  - The LEFT side of a wall a→b is on your left when you walk from a to b on the plan: normal (d.y, -d.x).
//  - The front of an item looks towards +y (down the plan) at rotation 0; x is its width, y its depth.
//  - Elevations in a level are above the level's finished floor; Level.elevation is absolute.

export type Id = string;

export interface Pt {
    x: number;
    y: number;
}

/** A surface: a material of the library (materials/), optionally tinted and laid differently. */
export interface Finish {
    /** id in the material library, e.g. 'paint', 'parquet', 'tiles-porcelain', 'grass' */
    material: string;
    /** the main colour, '#rrggbb'; undefined = the material's own */
    color?: string;
    /** degrees, the laying direction */
    rotation?: number;
    /** what the material's parameters say (plank width, pattern, tile size, grout…); missing = default */
    params?: Record<string, number | string | boolean>;
}

/**
 * What a frame, a leaf, a handle, a railing wears. '#rrggbb': painted in that colour, in the material such a thing is usually made of.
 * A finish: anything else, wood or another metal. One field for both, so they cannot contradict; read and written through model/coats.ts.
 */
export type Coat = string | Finish;

/** What every thing in the house has. */
export interface EntityBase {
    id: Id;
    /** shown in lists and exported, e.g. "Fenster Süd" */
    name?: string;
    locked?: boolean;
    /**
     * Not built: not in 3D, not in any export. Furniture, areas and barriers are then "deactivated": the plan still draws them, in
     * a look of their own, and they can be taken there (commands/off.ts). Everything else that is hidden is not on the plan either.
     */
    hidden?: boolean;
    /** free key/values, exported for dashboards (e.g. a device id) */
    props?: Record<string, string>;
}

export interface OnLevel {
    levelId: Id;
}

/** A storey. `elevation` is the top of the finished floor; the slab lies below it. */
export interface Level extends EntityBase {
    name: string;
    elevation: number;
    /** clear height from the finished floor to the ceiling */
    height: number;
    /** thickness of this level's own floor slab (below `elevation`) */
    slab: number;
}

/** Two walls are joined when their end points coincide (geom/vec.ts `EPS_JOIN`) or an end lies in the other's body. */
export interface Wall extends EntityBase, OnLevel {
    a: Pt;
    b: Pt;
    thickness: number;
    /** curved wall: signed distance of the arc's middle from the chord's middle, positive = to the left side */
    sagitta?: number;
    /** undefined = the level's height */
    height?: number;
    /** height at b when it differs from the height at a */
    heightB?: number;
    /**
     * the lower edge at a, above the level's floor; undefined = 0, the wall stands on the floor. Above it the wall hangs: one walks through
     * below it, and the floor and the room go on there (geom/hanging.ts). Where the lower edge reaches the top the wall ends
     */
    base?: number;
    /** the lower edge at b when it differs from the one at a */
    baseB?: number;
    /** cut by (and, under a roof, raised to) the roof above; undefined = true. False: keeps `height` whatever roof is there */
    toRoof?: boolean;
    /** cut by the roof like any other, but never raised to it: a low wall stays low also where it is an outer one. Says nothing when `toRoof` is false */
    ownHeight?: boolean;
    finishLeft?: Finish;
    finishRight?: Finish;
    /** the visible top and the free ends */
    finishTop?: Finish;
}

export type OpeningKind = 'door' | 'window' | 'opening';

export type OpeningType =
    | 'door' // hinged, one leaf
    | 'door-double'
    | 'door-sliding' // in front of or inside the wall
    | 'door-front' // entrance door
    | 'door-glass'
    | 'door-garage'
    | 'terrace' // glazed door(s) to the terrace, hinged
    | 'terrace-sliding'
    | 'window' // hinged/tilt, `sashes` leaves
    | 'window-fixed'
    | 'window-round'
    | 'passage'; // a hole without a leaf

export interface Shutter {
    kind: 'roller' | 'venetian' | 'awning';
    color?: string;
    /** 0 = open (up), 1 = closed; how it is shown in the editor */
    closed?: number;
}

/** A door, window or passage in a wall. */
export interface Opening extends EntityBase {
    wallId: Id;
    kind: OpeningKind;
    type: OpeningType;
    /** the centre's distance from the wall's a, along its axis (arc length on curved walls) */
    pos: number;
    width: number;
    height: number;
    /** above the level's floor */
    sill: number;
    /** leaves; default by type */
    sashes?: number;
    /** hinge on the right as seen from the wall's left side */
    flipHinge?: boolean;
    /** opens to the wall's right side instead of its left side */
    flipSide?: boolean;
    /** 0…1, how far it is shown open in the editor */
    open?: number;
    frameColor?: Coat;
    /** undefined = like the frame */
    leafColor?: Coat;
    handleColor?: Coat;
    shutter?: Shutter;
    /** glazing bars: panes across and up in each leaf */
    panes?: [number, number];
    /** inner window board and outer sill */
    boards?: boolean;
    /** false: no light shaft where the window reaches below the ground */
    shaft?: boolean;
}

/** Found from the walls (`auto`) or drawn by hand (terrace, balcony). The polygon is the inner outline. */
export interface Room extends EntityBase, OnLevel {
    name: string;
    polygon: Pt[];
    holes?: Pt[][];
    auto: boolean;
    floor: Finish;
    ceiling: Finish;
    /** no ceiling: open to the roof. Under another storey its slab is the ceiling, in this room's finish (geom/rooms.ts `isOpenAbove`) */
    openCeiling?: boolean;
    /** counts as living area; undefined = when it lies within the outer walls */
    livingArea?: boolean;
}

/** One side of a roof, belonging to the footprint edge from point i to point i+1. */
export interface RoofEdge {
    /**
     * 'slope': a roof plane rises from here. 'gable': a vertical end. 'halfhip': gable below, hipped above.
     * A 'gable' between two slopes in one line is a cross gable (Zwerchgiebel) as steep as its neighbours.
     */
    type: 'slope' | 'gable' | 'halfhip';
    /** degrees; for 'gable' ignored */
    pitch: number;
    /** 'halfhip': share of the gable's height that stays vertical, 0…1 (default 0.6) */
    hipStart?: number;
}

/**
 * A roof over any footprint. The planes rise from the footprint's edges at `eave` above the level's floor and meet in
 * hips, valleys and ridges. Several roofs on a level merge: the higher one wins (cross gables, porches).
 */
export interface Roof extends EntityBase, OnLevel {
    /** the outside face of the walls below, without the overhang; any orientation, not self-crossing */
    footprint: Pt[];
    /** one per footprint edge */
    edges: RoofEdge[];
    /** the height of the roof's UNDERSIDE at the footprint's edges above the level's floor — the knee wall (Kniestock) */
    eave: number;
    /** the knee wall inside, when that is the measure that was given: `eave` then follows pitch and wall thickness */
    kneeInside?: number;
    /** measured square to the slope */
    thickness: number;
    /** horizontal overhang beyond the footprint */
    overhang: number;
    overhangGable: number;
    /** mansard: above `height` over the eave the planes go on with `pitch` */
    mansard?: {height: number; pitch: number};
    /** the slopes end flatter below, in a soft curve (Aufschiebling) */
    foot?: RoofFoot;
    /** cut flat at this height above the eave (a flat top on a hip) */
    flatTop?: number;
    covering: Finish;
    /** the underside where it is a room's ceiling */
    lining?: Finish;
    /** verge, eave boards */
    fasciaColor?: Coat;
    gutters?: boolean;
    /** pipes from the gutters down the walls; undefined = none: nothing is hung on a house unasked */
    downpipes?: boolean;
    /** snow guards along the eaves, a little above them: a lattice, or two tubes on brackets; undefined = none */
    snowGuards?: 'lattice' | 'tubes';
}

/** Where a slope ends flatter than it is above: over `width` inwards from the footprint it bends down to `pitch` at the eave. */
export interface RoofFoot { width: number; pitch: number }

export type DormerKind = 'gable' | 'shed' | 'flat' | 'hip';

/** A window in the front of a dormer. Built as far as the front has room for it (geom/dormer-windows.ts); what was typed stays. */
export interface DormerWindow {
    /** missing: the window that goes by the dormer's own id, in exports too. Every other one has one, unique in its dormer */
    id?: Id;
    /** its middle from the middle of the front, positive to the right as seen from outside; undefined = the windows are spread evenly */
    at?: number;
    width: number;
    height: number;
    /** its lower edge above the level's floor; undefined = it hangs right below the dormer's eave */
    sill?: number;
    sashes: number;
    shutter?: Shutter;
    frameColor?: Coat;
    panes?: [number, number];
}

/** Sits on the plane that rises from a roof edge. */
export interface Dormer extends EntityBase {
    roofId: Id;
    edge: number;
    /** centre along the footprint edge, from its start point */
    along: number;
    /** horizontal distance of the front wall from the footprint edge, inwards */
    setback: number;
    width: number;
    /** the front wall's height above the level's floor at its eave */
    eave: number;
    kind: DormerKind;
    pitch: number;
    window?: DormerWindow;
    /** the other windows beside `window`: a list of its own, so that older documents are read as they are. Read and written through geom/dormer-windows.ts */
    moreWindows?: DormerWindow[];
    covering?: Finish;
    cheeks?: Finish;
    /** the boards at its eaves and verges; undefined = as the roof's */
    fasciaColor?: Coat;
    /** at its eaves; undefined = 0.12 */
    overhang?: number;
    /** over the front; undefined = 0.15 */
    overhangGable?: number;
    /** gable and hip: its slopes end flatter below, the gable's outline curves outwards */
    foot?: RoofFoot;
}

/** A window lying in a roof plane. */
export interface RoofWindow extends EntityBase {
    roofId: Id;
    edge: number;
    along: number;
    /** the lower edge's height above the level's floor */
    sill: number;
    width: number;
    /** along the slope */
    height: number;
    open?: number;
    frameColor?: Coat;
    shutter?: Shutter;
    /** 'hatch': a small light of metal or plastic with one pane, for a cold attic (Dachluke); undefined: a window with a sash */
    type?: 'hatch';
    /** how the opening goes through the roof: square to the slope, or level above and plumb below (more light); undefined: plumb all round */
    reveal?: 'square' | 'flared';
    /** where the pane of a hatch hangs; undefined: at the top */
    hinge?: 'top' | 'left' | 'right';
}

/** A stair is a walking line of flights and turns, from the bottom up. */
export type StairSegment =
    | {type: 'flight'; length: number}
    /** `angle` degrees, positive = to the right going up; `radius` of the inner edge (0 = sharp newel) */
    | {type: 'turn'; angle: number; radius: number; steps: 'winder' | 'landing'};

export type StairPreset =
    | 'straight'
    | 'quarter-landing'
    | 'quarter-winder'
    | 'half-landing'
    | 'half-winder'
    | 'double-quarter'
    | 's-shape'
    /** one rectangle: winders at the bottom, the top or both, no flight before or after them */
    | 'winder-ends'
    | 'curved'
    | 'spiral'
    /** a ladder on the lid of a hatch in the ceiling, see `Stair.hatch`. Who does not know it draws a steep straight stair */
    | 'folding'
    | 'custom';

export interface Stair extends EntityBase, OnLevel {
    /** the middle of the first step's front edge */
    x: number;
    y: number;
    /** direction of travel at the bottom; 0 = towards -y (up the plan), clockwise */
    rotation: number;
    preset: StairPreset;
    segments: StairSegment[];
    width: number;
    /** undefined: as many as the height needs (rise ≤ 0.19) */
    steps?: number;
    /** total rise; undefined = up to the next level's floor */
    rise?: number;
    style: 'closed' | 'open' | 'solid';
    railing: 'none' | 'left' | 'right' | 'both';
    treads: Finish;
    risers?: Finish;
    structure?: Finish;
    railingColor?: Coat;
    /** nothing but a handrail, as on a wall: no posts and no bars */
    handrail?: boolean;
    /** the widest clear gap between two bars of the railing; undefined = 12 cm from middle to middle (build/stairs.ts) */
    barGap?: number;
    /** cut the floor above; undefined = true */
    cutsFloor?: boolean;
    /** of a folding attic stair */
    hatch?: StairHatch;
}

/**
 * The hatch of a folding attic stair (preset 'folding'). The stair's `width` is that of the hatch, its one flight reaches from the
 * ladder's foot to the end of the hatch where the lid hangs; from the storey's height follows how steep that is. The stair's `treads`
 * are the ladder's wood, `structure` its two sides, `railing` 'left' or 'right' a handrail on that side.
 */
export interface StairHatch {
    /** of the opening in the ceiling, along the way up */
    length: number;
    /** 0 = closed (undefined), 1 = folded out, with the ladder on the floor */
    open?: number;
    lid?: Finish;
    frame?: Finish;
    /** a guard rail around the opening on the floor above */
    guard?: boolean;
}

/** Furniture, appliances, lamps, plants… `type` is the id in the catalogue (catalog/) or 'asset:<asset id>'. */
export interface Item extends EntityBase, OnLevel {
    type: string;
    x: number;
    y: number;
    /** of its bottom above the level's floor (for ceiling-mounted ones too) */
    elevation: number;
    rotation: number;
    /** width (x), depth (y), height */
    w: number;
    d: number;
    h: number;
    mirrored?: boolean;
    params?: Record<string, number | string | boolean>;
    /** slot id → finish */
    finishes?: Record<string, Finish>;
    /** lamps */
    light?: {on: boolean; color?: string; power?: number};
    /** what the lamp on it is called when it is only a part of the piece (the candles of a tree); undefined: "Licht" and the piece's name */
    lightName?: string;
    /** pictures of the person's own, by the number of the frame they hang in ('0', '1', …) */
    pictures?: Record<string, HungPicture>;
}

/** A picture in a frame. It fills the frame and what is too much is cut off, or it is `whole`; it is never distorted. */
export interface HungPicture {
    asset: Id;
    whole?: boolean;
    /** which part is seen when it fills the frame: 0 = its left (top) end, 1 = its right (lower) end; default the middle */
    x?: number;
    y?: number;
    /** ≥ 1: seen larger than it has to be */
    zoom?: number;
}

export type ZoneKind = 'lawn' | 'meadow' | 'soil' | 'flowerbed' | 'paving' | 'gravel' | 'deck' | 'water' | 'pool';

/** An area outside: lawn, paving, a flower bed… Later in the document = on top. */
export interface Zone extends EntityBase, OnLevel {
    kind: ZoneKind;
    polygon: Pt[];
    finish: Finish;
    /** of its surface above the level's floor or the ground; of a sloped one at its lower end */
    height: number;
    border?: {width: number; height: number; finish: Finish};
    /** a drive, a ramp: the surface is an even plane that rises from `height` (geom/slope.ts). Water lies level all the same. */
    slope?: ZoneSlope;
}
export interface ZoneSlope {
    /** the way up, in degrees like a stair's: 0 = to the top of the plan, clockwise */
    rotation: number;
    /** height at the upper end, measured like `Zone.height` */
    high: number;
    /** cross fall in per cent; positive: it falls to the right of somebody who goes up. The heights hold in the middle. */
    cross?: number;
    /** its upright sides, and the walls beside it where it goes down into the ground; undefined = concrete */
    sides?: Finish;
}

/** Along a line: fence, hedge, railing, garden wall. */
export interface Barrier extends EntityBase, OnLevel {
    kind: 'fence' | 'hedge' | 'railing' | 'glass';
    points: Pt[];
    closed?: boolean;
    height: number;
    elevation: number;
    finish?: Finish;
    /** its look, one of BARRIER_STYLES (build/barriers.ts); undefined = the first */
    style?: string;
    /** the widest clear gap between two bars, horizontal rails or pickets, which are spread evenly; undefined = what is usual (build/barriers.ts) */
    barGap?: number;
    /** it rises with the ramp it runs along: its foot stays on the surface, its upright pieces stay upright */
    follows?: boolean;
}

export interface Dimension extends EntityBase, OnLevel {
    a: Pt;
    b: Pt;
    /** distance of the dimension line from a–b, positive = to the left */
    offset: number;
}

/** A file kept with the project: an imported model or picture. The bytes live outside the document (io/assets). */
export interface Asset {
    id: Id;
    name: string;
    kind: 'model' | 'image';
    /** how the bytes are encoded: 'obj-zip' (OBJ + MTL + textures), 'glb', 'png', 'jpg', 'webp' */
    format: string;
    /** natural size of a model in metres, w d h */
    size?: [number, number, number];
    /** width and height of a picture in pixels: it can be hung in the right proportions before its bytes are there */
    pixels?: [number, number];
    creator?: string;
    license?: string;
    /** a piece of a model package: `<package>/<model>`, the same in all its versions */
    origin?: string;
}

/** A plan picture to trace over. */
export interface Underlay extends OnLevel {
    id: Id;
    name?: string;
    assetId: Id;
    /** its middle; `rotation` turns it about that */
    x: number;
    y: number;
    /** metres */
    width: number;
    height: number;
    rotation: number;
    opacity: number;
    locked?: boolean;
    hidden?: boolean;
    /** lies on the floor in the 3D view too */
    in3d?: boolean;
}

export interface Site {
    /** where north is on the plan, degrees clockwise from up (-y) */
    north: number;
    latitude: number;
    longitude: number;
    /** the endless ground around the house */
    ground: Finish;
    /** absolute elevation of the ground around the house */
    groundElevation: number;
}

/** Something to be remembered about the house: a measure somebody gave, a decision, what a photo showed (notes.ts). */
export interface Note { /** n1, n2, … */ id: Id; text: string }

export interface HomeDoc {
    format: 'sourhouse/1';
    id: Id;
    name: string;
    site: Site;
    /** what is to be remembered about the house in words (notes.ts); missing when there is nothing */
    notes?: Note[];
    /** sorted by elevation, lowest first */
    levels: Level[];
    walls: Record<Id, Wall>;
    openings: Record<Id, Opening>;
    rooms: Record<Id, Room>;
    roofs: Record<Id, Roof>;
    dormers: Record<Id, Dormer>;
    roofWindows: Record<Id, RoofWindow>;
    stairs: Record<Id, Stair>;
    items: Record<Id, Item>;
    zones: Record<Id, Zone>;
    barriers: Record<Id, Barrier>;
    dimensions: Record<Id, Dimension>;
    underlays: Record<Id, Underlay>;
    assets: Record<Id, Asset>;
}

/** The collections of the document and what a reference to one of their members is called. */
export interface EntityMap {
    wall: Wall;
    opening: Opening;
    room: Room;
    roof: Roof;
    dormer: Dormer;
    roofWindow: RoofWindow;
    stair: Stair;
    item: Item;
    zone: Zone;
    barrier: Barrier;
    dimension: Dimension;
    underlay: Underlay;
}
export type EntityKind = keyof EntityMap;

/**
 * A window in the front of a dormer as it is clicked, moved, copied and deleted like one in a wall. It has no collection: it is kept in its
 * dormer, and this is only read (model/doc.ts). `id`: the dormer's and the window's own, `<dormer>:w2`; the first one is `<dormer>:w1`.
 */
export interface DormerWindowEntity extends EntityBase, Omit<DormerWindow, 'id'> { dormerId: Id }
/** All that can be pointed at and selected. */
export interface RefMap extends EntityMap { dormerWindow: DormerWindowEntity }
export type RefKind = keyof RefMap;
export interface EntityRef {
    kind: RefKind;
    id: Id;
    /** the part that was hit: 'left' | 'right' | 'top' of a wall, 'floor' | 'ceiling' of a room, a slot of an item… */
    part?: string;
    /** taken in 3D. Of a wall: the face that was clicked. Of an opening: the side of its wall one looked from — left and right depend on it */
    from?: 'left' | 'right';
}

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
     * Not built: not in 3D, not in any export. Furniture, areas, barriers and lines are then "deactivated": the plan still draws them, in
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
    | 'door-sliding' // on the wall, into it or on tracks in the opening: `slide`
    | 'door-front' // entrance door
    | 'door-glass'
    | 'door-garage'
    | 'terrace' // glazed door(s) to the terrace, hinged
    | 'terrace-sliding'
    | 'window' // hinged/tilt, `sashes` leaves
    | 'window-fixed'
    | 'window-round'
    | 'window-blocks' // glass blocks set in mortar: no frame, nothing to open
    | 'passage'; // a hole without a leaf

/** What a leaf of hinged shutters is like: slats above and panels below, slats all over, boards, boards with a heart cut out. */
export type ShutterStyle = 'panel' | 'louvre' | 'boards' | 'heart';
export interface Shutter {
    /** `hinged`: wooden leaves that turn about the sides of the window and lie on the wall beside it when they are open */
    kind: 'roller' | 'venetian' | 'awning' | 'hinged';
    /** slats and cloth come in colours only; the wood of hinged ones may be any finish */
    color?: Coat;
    /** 0 = open (up), 1 = closed; how it is shown in the editor */
    closed?: number;
    /** hinged ones only, as all below; undefined = 'panel' */
    style?: ShutterStyle;
    /** how high the heart is, metres; undefined = 0.1. What a leaf has no room for is built smaller (geom/shutters.ts) */
    heart?: number;
    /** undefined = a pair; a single one hangs on the side `flipHinge` says */
    leaves?: 1 | 2;
}

/** width × height of a glass block in centimetres */
export type BlockSize = '19x19' | '24x24' | '19x9.4';
/** What glass blocks are like. How many there are follows from the opening (geom/glass-blocks.ts). */
export interface GlassBlocks {
    /** undefined = 19 × 19 cm */
    size?: BlockSize;
    /** undefined = wavy */
    pattern?: 'clear' | 'wavy' | 'frosted';
    /** of the glass */
    color?: string;
    /** the colour of the mortar */
    joints?: string;
}

/** A door, window or passage in a wall. */
/** How an inner sliding door is built (geom/sliding.ts). `flipSide` is the side of the wall it is on, `flipHinge` the end it opens to. */
export interface Slide {
    /** on the wall: 'rail' (open, the default), 'barn' (flat iron and large wheels), 'covered'. 'pocket': into the wall. 'niche': on tracks in the opening */
    run?: 'rail' | 'barn' | 'covered' | 'pocket' | 'niche';
    /** default 'plain'. 'loft': slim steel with the bars of `panes` */
    leaf?: 'plain' | 'panel' | 'glass' | 'loft' | 'boards';
    /** 'covered' and 'pocket': two leaves go to one side, one behind the other, instead of apart. Three always do */
    telescope?: boolean;
}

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
    /** only of 'window-blocks' */
    blocks?: GlassBlocks;
    /** only of 'door-sliding'; absent: a plain leaf on the wall, under an open rail */
    slide?: Slide;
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
    /** drawn by hand it lies on a roof, or it is the floor of a cut in one: outline, height and railing follow from there (geom/terraces.ts) */
    terrace?: Terrace;
}

/** What a terrace holds on to: a flat roof, or a dormer of the kind 'cut'. One of the two. */
export interface Terrace {
    roofId?: Id;
    dormerId?: Id;
    /** it takes only a part of the roof: its outline was drawn, and goes along with the roof's edges it lies at */
    part?: boolean;
    /** from the top of the roof (of a cut: from the storey's floor) up to what one walks on; undefined = level with the storey one steps out of, where that can be */
    buildUp?: number;
    guard?: Guard;
}
/** What keeps one from falling, along the free edges. 'parapet': a low wall. */
export interface Guard {
    kind: 'railing' | 'glass' | 'parapet' | 'none';
    /** above what one walks on; undefined = 1 m */
    height?: number;
    /** of a railing or glass, one of BARRIER_STYLES (build/barriers.ts) */
    style?: string;
    finish?: Finish;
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
    /** how far the roof sticks out over this edge, where that is not as over the others: beside a terrace it ends short */
    overhang?: number;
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
    /** what it was before it became a flat one under a terrace: to be had back (model/commands/terraces.ts) */
    before?: RoofBefore;
}
/** The fields of a roof that make its form. */
export interface RoofBefore extends Pick<Roof, 'edges' | 'eave' | 'kneeInside' | 'mansard' | 'foot' | 'flatTop' | 'thickness' | 'overhang' | 'overhangGable'> {
    /** as far as it went, its corners in the order of `edges` */
    footprint: Pt[];
    /** the roofs that cover the rest of it, beside the terrace */
    rest?: Id[];
}

/** Where a slope ends flatter than it is above: over `width` inwards from the footprint it bends down to `pitch` at the eave. */
export interface RoofFoot { width: number; pitch: number }

/** 'cut': turned inwards, a rectangle cut out of the slope with a terrace in it (loggia); its windows and doors are in the wall at its back */
export type DormerKind = 'gable' | 'shed' | 'flat' | 'hip' | 'cut';

/** A window in the front of a dormer. Built as far as the front has room for it (geom/dormer-windows.ts); what was typed stays. */
export interface DormerWindow {
    /** missing: the window that goes by the dormer's own id, in exports too. Every other one has one, unique in its dormer */
    id?: Id;
    /** its middle from the middle of the front, positive to the right as seen from outside; undefined = the windows are spread evenly */
    at?: number;
    width: number;
    height: number;
    /** its lower edge above the level's floor; undefined = it hangs right below the dormer's eave, a door stands on the floor */
    sill?: number;
    /** a glazed door to step out through: the front goes down to the floor, and the roof before it gives way */
    door?: boolean;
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
    /** the front wall's height above the level's floor at its eave; of a cut without meaning, as `pitch` */
    eave: number;
    /** of a cut: how far it goes into the roof from `setback`, horizontally; undefined = 1.8 */
    depth?: number;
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
    /** steps in the garden, and what they are laid of: they climb from the ground at their foot to the ground or the terrace at their head (geom/garden-steps.ts); `rise` is not asked */
    garden?: 'block' | 'slab' | 'riser' | 'sleeper';
    /** of garden steps: a low wall on either side holds the earth */
    cheeks?: true;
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
    /** lamps, and screens that are on */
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
/** A corner as it was drawn. */
export interface ShapeNode extends Pt {
    /** the side from here to the next corner is an arc: how far its middle is from the middle of the chord, to the left positive, as `Wall.sagitta` */
    bulge?: number;
    /** the corner is rounded; as large as typed, also where the sides are too short for it and less is built */
    radius?: number;
}
/** What a curved outline was drawn as; the points everything else reads are made from it (geom/shape.ts). An older version reads only the points. */
export type Shape = {kind: 'outline'; nodes: ShapeNode[]}
    | {/** a line in the middle with a width */ kind: 'path'; nodes: ShapeNode[]; width: number; ends?: 'round'; /** how wide it is at its two ends, where it opens towards a door */ start?: number; end?: number};
export type EdgingStyle = 'kerb' | 'steel' | 'setts' | 'clinker' | 'sleepers' | 'boards' | 'stones' | 'gabion';

/** One layer under an area outside, as thick as it is when it has been compacted. */
export interface Layer { what: 'slab' | 'grit' | 'gravel' | 'ballast' | 'topsoil'; thickness: number }

export interface Zone extends EntityBase, OnLevel {
    kind: ZoneKind;
    /** made from `shape` if there is one */
    polygon: Pt[];
    shape?: Shape;
    /** how its border is made, piece by piece; undefined = one smooth strip */
    edging?: EdgingStyle;
    /** of a path: single slabs in what is there, `step` metres from middle to middle, and nothing between them */
    stepping?: {size: number; step: number; round?: true};
    /** a raised bed: its border is a wall round it, which stands on the ground as it is */
    raised?: true;
    finish: Finish;
    /** of its surface above the level's floor or the ground; of a sloped one at its lower end */
    height: number;
    border?: {width: number; height: number; finish: Finish};
    /** a drive, a ramp: the surface is an even plane that rises from `height` (geom/slope.ts). Water lies level all the same. */
    slope?: ZoneSlope;
    /** on a slope: level, with banks around it, or as the ground goes; undefined = by its kind (geom/zone-rings.ts) */
    lie?: 'level' | 'follow';
    /** of a level one: its banks fall 1 : bank; undefined = 2 */
    bank?: number;
    /** what it is planted with, by share of its area; where the plants stand is derived (geom/planting.ts). Undefined: a bed is flowers of no name */
    planting?: {species: string; share: number; /** undefined: as the species needs it */ perM2?: number}[];
    /** cars drive on it, so it is built thicker */
    use?: 'drive';
    /** what it is built of, from above; undefined = as usual for its kind and use (geom/layers.ts) */
    layers?: Layer[];
    /** of a pond or a pool: what it is like under the water (geom/basin.ts); undefined = a flat floor */
    basin?: Basin;
    /** of water: it runs down the ground as that goes, between stones */
    stream?: true;
    /** a deck or paving round a pool, which goes along with it: so wide at each of its sides, or everywhere as the first says */
    around?: {pool: Id; widths: number[]};
}
export interface Basin {
    /** pond: from the edge inwards, each with its width and its depth below the water; the last one goes to the middle */
    shelves?: {width: number; depth: number}[];
    /** pool: depth below the water, and at the far end from the way in */
    depth?: number;
    deep?: number;
    entry?: 'corner' | 'full' | 'roman' | 'ladder';
    /** the corner or the side of the outline it is at; undefined = where it fits best */
    at?: number;
    bench?: true;
    /** floor and walls */
    lining?: Finish;
    /** a slatted cover on the water, closed by this share; undefined = there is none */
    cover?: number;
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
    kind: 'fence' | 'hedge' | 'railing' | 'glass' | 'wall';
    /** made from `shape` if there is one */
    points: Pt[];
    shape?: Shape;
    closed?: boolean;
    /** of a garden wall: over the higher one of the grounds at its two sides */
    height: number;
    elevation: number;
    finish?: Finish;
    /** its look, one of BARRIER_STYLES (build/barriers.ts); undefined = the first */
    style?: string;
    /** the widest clear gap between two bars, horizontal rails or pickets, which are spread evenly; undefined = what is usual (build/barriers.ts) */
    barGap?: number;
    /** it rises with the ramp it runs along: its foot stays on the surface, its upright pieces stay upright */
    follows?: boolean;
    /** of a hedge: what it is made of, a species or 'mixed' (geom/planting.ts); undefined = only green */
    species?: string;
    /** of a hedge with a species; undefined = 'box' */
    cut?: 'box' | 'trapeze' | 'round' | 'waves' | 'loose';
    /** of a hedge with a species, in metres; undefined = by its height. Of a garden wall at its foot; undefined = as its kind is built (geom/garden-walls.ts) */
    thickness?: number;
    /** of a garden wall: how far its visible face leans back for each metre it is high */
    batter?: number;
    /** of a garden wall: what lies on top; undefined = as its kind is built */
    cap?: 'none' | 'rough' | 'stone' | 'brick' | 'wood';
    capFinish?: Finish;
    /** of a garden wall: its top goes along with the ground, lies level, or goes down in steps; undefined = 'follow' */
    top?: 'follow' | 'level' | 'steps';
    /** plants a metre; undefined = as the species needs it */
    perMetre?: number;
}

/** What runs in a line. `garden`: water outside the drinking-water system: watering, pool, nutrient solution. */
export type LineMedium = 'power' | 'water' | 'garden' | 'gas' | 'heat' | 'data' | 'air';
/** How it is made, which decides its look and what it starts with. `radio`: no cable, a hop through the air between its two ends. */
export type LineKind = 'pipe' | 'hose' | 'drip' | 'cable' | 'duct' | 'radio';
/** A point of a route. `z`: the height of the line's middle above the storey's floor; negative: under it (in the ground, in the slab). */
export interface LinePoint extends Pt { z: number }
/** The thing a line ends at. `port`: one of its type's ports; without it the end keeps its place on the piece. */
export interface LineEnd { item: Id; port?: string }
/**
 * A pipe, a hose, a cable: a route with a height at each point. Lengths are measured along the stored points; that a hose is drawn with
 * round bends is the picture only (geom/lines.ts). Joints between lines are found (geom/installation.ts), never stored.
 * A file may bring a medium or a kind this version does not know: it is kept, and drawn as the plainest line.
 */
export interface Line extends EntityBase, OnLevel {
    medium: LineMedium;
    kind: LineKind;
    /** at least two; in their order the medium flows when a value is positive */
    points: LinePoint[];
    /** outside, metres; 0 for `radio` */
    diameter: number;
    from?: LineEnd;
    to?: LineEnd;
    /** '#rrggbb'; undefined: what such a line usually looks like */
    color?: string;
    /** drip lines: the distance between two emitters; undefined = 0.30 */
    spacing?: number;
    /** heating: the way to the radiators or back; undefined: no difference is made */
    role?: 'flow' | 'return';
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
    /** how the bytes are encoded: 'obj-zip' (OBJ + MTL + textures), 'glb', 'png', 'jpg', 'webp', 'gif' (an animated one, as it came) */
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
    /** what one digs in, for the volumes of earth; undefined = loam under 20 cm of topsoil */
    soil?: {kind: 'sand' | 'loam' | 'rock'; topsoil: number};
    /** what the list of quantities reckons with, where somebody typed something else than usual (geom/layers.ts ASSUME) */
    assume?: Record<string, number>;
}

/** Where a height of the ground is from: a volume reckoned from guessed ones has to say so. */
export type HeightFrom = 'measured' | 'estimated' | 'scan';
/** A height of the ground at a place (geom/terrain.ts). It belongs to no storey: there is one ground. */
export interface Spot extends EntityBase {
    at: Pt;
    /** absolute, like `Site.groundElevation` */
    z: number;
    from: HeightFrom;
}
/** A line on the ground with its heights: an edge, or a contour, where all are the same. */
export interface Landline extends EntityBase {
    points: {x: number; y: number; z: number}[];
    closed?: boolean;
    /** closed, all corners one height: what it encloses is level, a plateau or a hollow with banks around it */
    level?: boolean;
    /** of a level one: its banks fall 1 : bank; undefined = 2 */
    bank?: number;
    from: HeightFrom;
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
    lines: Record<Id, Line>;
    /** heights of the ground; without any it is flat */
    spots: Record<Id, Spot>;
    landlines: Record<Id, Landline>;
    dimensions: Record<Id, Dimension>;
    underlays: Record<Id, Underlay>;
    assets: Record<Id, Asset>;
    /** the garden as it is today, while another one is being planned; there is one, or none */
    asIs?: AsIs;
}
/**
 * What is outside at ground level in the other state of the garden. Usually the document holds the plan and this the state of today; while
 * somebody looks at today's garden (`shows`) they have changed places, so that every view and every tool works on it as on any other.
 */
export interface AsIs extends Pick<HomeDoc, 'spots' | 'landlines' | 'zones' | 'barriers' | 'stairs' | 'items' | 'lines'> {
    /** when it was recorded, ms */
    taken: number;
    shows?: true;
    groundElevation: number;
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
    line: Line;
    spot: Spot;
    landline: Landline;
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

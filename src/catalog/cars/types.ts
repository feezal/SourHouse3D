// A car as data: a few curves and outlines, and no code of its own. Pure and JSON-like, so the next car is a table.
//
// Coordinates of the data, in metres:
//   q  along the car, from the foremost point (0) to the rearmost (length)
//   y  up from the road
//   x  sideways from the middle; everything is given for one side and mirrored
//
// The body is where a handful of simple surfaces meet, rounded where they do (body.ts): the flank, the deck (bonnet, tail),
// the nose and the tail; the cabin likewise from its sides, the windscreen, the rear window and the roof. Windows, lamps, joints
// and wheel arches are outlines cut out of that skin (cut.ts), so their edges are sharp however coarse the skin is.
//
// An estate is a cabin whose `back` stands near the tail. An open car will leave out `roof` and `back` and close the
// tub behind the seats; the seats, the dashboard and the lining are there for every car already.
import type {Text} from '../types.ts';

export type Pair = readonly [number, number];
/** Points of a smooth curve, the first number rising. */
export type Curve = readonly Pair[];

/** What a region's outline is drawn on. */
export type On =
    /** seen from the side: [q, y] */
    | 'side'
    /** round the front corner: [way from the middle sideways plus way back from the nose, y]; `tail` the same from behind */
    | 'nose' | 'tail'
    /** seen from the front or from behind: [x, y] */
    | 'front' | 'rear'
    /** from above: [q, x] */
    | 'top';

export type CarSlot = 'paint' | 'trim' | 'glass' | 'rims' | 'rubber' | 'lights' | 'tail' | 'plate' | 'seats';
/** … and what nobody chooses: dark joints and the housings of the lamps, or nothing at all (a wheel arch) */
export type CutSlot = CarSlot | 'gap' | 'housing' | 'none';

/** A piece of the skin in another material. Later ones lie on earlier ones. */
export interface Region {
    of: 'body' | 'cabin';
    on: On;
    slot: CutSlot;
    /** an outline… */
    shape?: readonly Pair[];
    /** …its corners rounded by this much, */
    r?: number;
    /** or a line, `width` wide */
    line?: readonly Pair[];
    width?: number;
}

export interface Axle {
    /** from the nose */
    q: number;
    /** between the middles of the tyres */
    track: number;
    tyre: {r: number; w: number; rim: number};
}

export interface PaneSpec { low: number; high: number; side: number; rim: number }

export interface CarData {
    id: string;
    name: Text;
    keywords: string[];
    length: number;
    /** without mirrors */
    width: number;
    /** over the mirrors */
    mirrors: number;
    height: number;
    axles: readonly [Axle, Axle];
    /** how much wider than the tyre the arch is cut, and a dark edge around it */
    arch: {gap: number; lip?: number};
    body: {
        /** height of the underside */
        under: number;
        /** [q, y] the bonnet and the tail in the middle */
        deck: Curve;
        /** [q, by how much the deck is lower at the sides] */
        crown: Curve;
        /** [q, x] the outline from above, before the corners are rounded */
        plan: Curve;
        /** [y, by how much the flank stands back there] */
        flank: Curve;
        /** [y, q] the front in the middle; the tail measured from the rearmost point */
        nose: Curve;
        tail: Curve;
        /** how far front and tail go back towards the corners, and how suddenly (2 = round, 6 = flat with round corners) */
        bow: {nose: Pair; tail: Pair};
        /** radii: along the shoulder, at the front and rear corners, at the sill, along the edges of bonnet and tail */
        round: {shoulder: number; corner: number; sill: number; edge: number};
        /** wings that stand out: middle [q, y], reach [q, y], by how much */
        swell?: readonly {at: Pair; reach: Pair; by: number}[];
    };
    cabin: {
        /** [y, q] windscreen and rear window in the middle */
        screen: Curve;
        back: Curve;
        /** how far both go back (forward) towards the sides */
        bow: Pair;
        /** [q, y] */
        roof: Curve;
        /** how much lower the roof is at its sides */
        crown: number;
        /** [y, x] the side where the cabin is widest */
        side: Curve;
        /** [q, by how much it is narrower there] */
        taper: Curve;
        /** radii: along the roof's sides, along windscreen and rear window */
        round: {side: number; screen: number};
        /** windscreen and rear window: lower and upper edge in the middle, how far from the cabin's side, and the dark rim around the glass */
        panes: {screen: PaneSpec; back: PaneSpec};
    };
    regions: readonly Region[];
    /** where the mirrors stand, their middle */
    mirror: {q: number; y: number; size: readonly [number, number, number]};
    /** front doors first: from the hinge to the lock */
    doors: readonly {from: number; to: number; handle: Pair}[];
    /** rows of seats: where the backs stand, height of the cushion, how high the backs are; `bench`: one across */
    seats: readonly {q: number; y: number; back: number; bench?: boolean}[];
    dash: {q: number; y: number};
    rim: {spokes: number; twin?: boolean; dark?: boolean};
    plates: {front: number; rear: number};
    rails?: {from: number; to: number; x: number};
    paint: string;
}

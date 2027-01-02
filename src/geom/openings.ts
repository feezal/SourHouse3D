// Doors and windows as plan geometry: where they stand in the wall, the hole they need, their leaves, their plan symbol, and
// what each type is by default. Used by the wall builder, the 3D parts, the plan, the tools and the exports.
//
// Wall coordinates: u along the wall from a to b, relative to the opening's centre (arc length on a curved wall), v square to
// it, positive to the wall's LEFT, z above the level's floor. Looking at a wall from its left side, u runs to the LEFT.
// The side an opening opens to (`flipSide`: right, else left) is its INNER side: windows open into the room, boards lie
// there; shutters and outer sills are on the other side.
import type {Opening, OpeningKind, OpeningType, Pt, Wall} from '../model/types.ts';
import type {Text} from '../catalog/types.ts';
import {BLOCK_DEPTH, blockGrid, blockSpans} from './glass-blocks.ts';
import {LAP, LINING, LOFT_PANES, SLIDE_SIZE, pocketDepth, slideFrame, slideOf, slideRange, slideTrack, slideTracks} from './sliding.ts';
import {hingedShutters, leafAt} from './shutters.ts';
import {add, dist, leftOf, lerp, mul, norm, sub} from './vec.ts';

export interface OpeningSpec {
    type: OpeningType;
    kind: OpeningKind;
    name: Text;
    width: number;
    height: number;
    sill: number;
    /** leaves (0 = none) and how many are possible */
    sashes: number;
    sashRange: [number, number];
    widthRange: [number, number];
    heightRange: [number, number];
    sillRange: [number, number];
    /** usual sizes, width × height (structural opening) */
    sizes: [number, number][];
    /** does flipping do anything? */
    flips: boolean;
    boards: boolean;
    /** boards are possible, but not there unless asked for */
    bare?: boolean;
    /** may it have a shutter? */
    shutter: boolean;
    frameColor: string;
    leafColor: string;
}

const WHITE = '#f4f4f2';
const spec = (type: OpeningType, kind: OpeningKind, de: string, en: string, size: [number, number, number], sashes: number, more: Partial<OpeningSpec> = {}): OpeningSpec => ({
    type, kind, name: {de, en}, width: size[0], height: size[1], sill: size[2], sashes, sashRange: [sashes, sashes],
    widthRange: [0.5, 1.5], heightRange: [1.5, 3], sillRange: [0, 0.5], sizes: [[size[0], size[1]]],
    flips: sashes > 0, boards: false, shutter: kind === 'window', frameColor: WHITE, leafColor: WHITE, ...more,
});

/** What every type is when it is placed, and the ranges its measures are offered in (typed values may go beyond). */
export const openingSpecs: Record<OpeningType, OpeningSpec> = {
    'door': spec('door', 'door', 'Tür', 'Door', [0.885, 2.01, 0], 1, {sizes: [[0.76, 2.01], [0.885, 2.01], [1.01, 2.01], [0.885, 2.135]]}),
    'door-double': spec('door-double', 'door', 'Doppeltür', 'Double door', [1.51, 2.01, 0], 2, {widthRange: [1, 2.6], sizes: [[1.26, 2.01], [1.51, 2.01], [1.76, 2.01]]}),
    'door-sliding': spec('door-sliding', 'door', 'Schiebetür', 'Sliding door', [0.885, 2.01, 0], 1, {sashRange: [1, 2], widthRange: [0.6, 5], sizes: [[0.885, 2.01], [1.01, 2.01], [1.26, 2.01], [1.76, 2.01], [2.01, 2.01], [2.51, 2.135]]}),
    'door-front': spec('door-front', 'door', 'Haustür', 'Front door', [1.135, 2.135, 0], 1, {sashRange: [1, 2], widthRange: [0.9, 2.4], sizes: [[1.01, 2.135], [1.135, 2.135], [1.26, 2.26]], frameColor: '#3f4448', leafColor: '#3f4448'}),
    'door-glass': spec('door-glass', 'door', 'Glastür', 'Glass door', [0.885, 2.01, 0], 1, {sashRange: [1, 2], widthRange: [0.5, 2.2], sizes: [[0.76, 2.01], [0.885, 2.01], [1.01, 2.01]]}),
    'door-garage': spec('door-garage', 'door', 'Garagentor', 'Garage door', [2.5, 2.125, 0], 1, {widthRange: [2, 6], heightRange: [1.8, 3.5], sizes: [[2.375, 2], [2.5, 2.125], [3, 2.125], [5, 2.125]]}),
    'terrace': spec('terrace', 'window', 'Terrassentür', 'Terrace door', [1.76, 2.2, 0], 2, {sashRange: [1, 4], widthRange: [0.6, 5], heightRange: [1.8, 3], sizes: [[0.885, 2.2], [1.01, 2.2], [1.76, 2.2], [2.01, 2.2]]}),
    'terrace-sliding': spec('terrace-sliding', 'window', 'Hebeschiebetür', 'Sliding terrace door', [2.51, 2.2, 0], 2, {sashRange: [2, 4], widthRange: [1.5, 8], heightRange: [1.8, 3.2], sizes: [[2.01, 2.2], [2.51, 2.2], [3.01, 2.2], [4.01, 2.2]]}),
    'window': spec('window', 'window', 'Fenster', 'Window', [1.26, 1.3, 0.9], 2, {sashRange: [1, 6], widthRange: [0.3, 5], heightRange: [0.3, 2.5], sillRange: [0, 2.2], boards: true, sizes: [[0.76, 1.3], [1.01, 1.3], [1.26, 1.3], [1.51, 1.3], [1.76, 1.3], [0.635, 0.76]]}),
    'window-fixed': spec('window-fixed', 'window', 'Festverglasung', 'Fixed window', [1.51, 1.3, 0.9], 1, {sashRange: [1, 6], widthRange: [0.3, 6], heightRange: [0.3, 3], sillRange: [0, 2.5], boards: true, flips: true, sizes: [[1.01, 1.3], [1.51, 1.3], [2.01, 1.3], [1.01, 2.2]]}),
    'window-round': spec('window-round', 'window', 'Rundfenster', 'Round window', [0.8, 0.8, 1.3], 1, {widthRange: [0.3, 2], heightRange: [0.3, 2], sillRange: [0, 4], sizes: [[0.6, 0.6], [0.8, 0.8], [1, 1]], shutter: false}),
    'window-blocks': spec('window-blocks', 'window', 'Glasbausteine', 'Glass blocks', [1.01, 0.61, 1.2], 0, {widthRange: [0.2, 6], heightRange: [0.2, 3], sillRange: [0, 2.5], boards: true, bare: true, flips: true, shutter: false,
        sizes: [[0.41, 0.41], [0.81, 0.61], [1.01, 0.61], [1.01, 1.01], [1.01, 2.01], [1.61, 2.01]]}),
    'passage': spec('passage', 'opening', 'Durchgang', 'Passage', [1.01, 2.135, 0], 0, {widthRange: [0.5, 6], heightRange: [0.3, 4], sillRange: [0, 2], sizes: [[0.885, 2.01], [1.01, 2.135], [1.51, 2.135], [2.01, 2.26]], shutter: false}),
};

/** The measures and defaults of a new opening; id, wall and position are the caller's. */
export function openingDefaults(type: OpeningType): Omit<Opening, 'id' | 'wallId' | 'pos'> {
    const s = openingSpecs[type];
    return {
        kind: s.kind, type, width: s.width, height: s.height, sill: s.sill,
        ...(s.sashes > 0 ? {sashes: s.sashes} : {}), ...(s.boards && !s.bare ? {boards: true} : {}),
    };
}
/** How many leaves it may have; of a sliding door that depends on how it is built. */
export const sashRangeOf = (o: Opening): [number, number] => (o.type === 'door-sliding' ? slideRange(slideOf(o).run) : openingSpecs[o.type].sashRange);
/** How many leaves it has now. */
export function sashesOf(o: Opening): number {
    const [lo, hi] = sashRangeOf(o);
    return Math.min(hi, Math.max(lo, Math.round(o.sashes ?? openingSpecs[o.type].sashes)));
}

/**
 * The hole in the wall: x = u, y = z above the level's floor, counter-clockwise with y up. `inset` makes it smaller all
 * round (negative: bigger). Round windows are circles (an ellipse when width and height differ).
 */
export function openingHole(o: Opening, inset = 0): Pt[] {
    const a = Math.max(0.001, o.width / 2 - inset), z0 = o.sill + inset, z1 = Math.max(z0 + 0.001, o.sill + o.height - inset);
    if (o.type !== 'window-round') return [{x: -a, y: z0}, {x: a, y: z0}, {x: a, y: z1}, {x: -a, y: z1}];
    const n = 48, b = (z1 - z0) / 2, zm = (z0 + z1) / 2;
    return Array.from({length: n}, (_, i) => {
        const w = (i / n) * 2 * Math.PI;
        return {x: a * Math.cos(w), y: zm + b * Math.sin(w)};
    });
}

/** The arc of a curved wall, null when it is straight. `sense` +1: it runs clockwise on the plan (bulges to the left). */
export function wallArc(wall: Pick<Wall, 'a' | 'b' | 'sagitta'>): {c: Pt; r: number; start: number; angle: number; sense: 1 | -1} | null {
    const s = wall.sagitta ?? 0, chord = dist(wall.a, wall.b);
    if (Math.abs(s) < 1e-4 || chord < 1e-6) return null;
    const sense = s > 0 ? 1 : -1;
    const r = (chord * chord / 4 + s * s) / (2 * Math.abs(s));
    const n = leftOf(norm(sub(wall.b, wall.a)));
    const c = add(lerp(wall.a, wall.b, 0.5), mul(n, s - sense * r));
    return {c, r, start: Math.atan2(wall.a.y - c.y, wall.a.x - c.x), angle: 4 * Math.atan((2 * Math.abs(s)) / chord), sense};
}
export function wallAxisLength(wall: Pick<Wall, 'a' | 'b' | 'sagitta'>): number {
    const arc = wallArc(wall);
    return arc ? arc.r * arc.angle : dist(wall.a, wall.b);
}
/** The point of the wall's axis at a distance from a, and the direction there. */
export function wallAxisAt(wall: Pick<Wall, 'a' | 'b' | 'sagitta'>, pos: number): {p: Pt; dir: Pt} {
    const arc = wallArc(wall);
    if (!arc) {
        const dir = norm(sub(wall.b, wall.a));
        return {p: add(wall.a, mul(dir, pos)), dir};
    }
    const w = arc.start + (arc.sense * pos) / arc.r;
    return {
        p: {x: arc.c.x + arc.r * Math.cos(w), y: arc.c.y + arc.r * Math.sin(w)},
        dir: {x: -Math.sin(w) * arc.sense, y: Math.cos(w) * arc.sense},
    };
}

export interface OpeningPlace {
    /** the middle of the opening on the wall's axis; on a curved wall the middle of the chord between its two sides */
    p: Pt;
    /** along the wall, a → b */
    dir: Pt;
    left: Pt;
    /** the straight width between the sides: smaller than opening.width on a curved wall */
    width: number;
    thickness: number;
    /** +1: the inner side (the one it opens to) is the wall's left, −1: its right */
    inner: 1 | -1;
    /** the straight frame: u along `dir` from the centre, v to the left */
    at(u: number, v: number): Pt;
    /** follows the wall, u in arc length */
    bend(u: number, v: number): Pt;
}
export function openingPlace(o: Opening, wall: Wall): OpeningPlace {
    const bend = (u: number, v: number): Pt => {
        const q = wallAxisAt(wall, o.pos + u);
        return add(q.p, mul(leftOf(q.dir), v));
    };
    const s = bend(-o.width / 2, 0), e = bend(o.width / 2, 0);
    const p = lerp(s, e, 0.5), dir = norm(sub(e, s)), left = leftOf(dir);
    return {
        p, dir, left, width: dist(s, e), thickness: wall.thickness, inner: o.flipSide ? -1 : 1, bend,
        at: (u, v) => add(p, add(mul(dir, u), mul(left, v))),
    };
}

export interface Leaf {
    /** 1, 2, …: 1 is the one that is used first (it has the handle, it tilts) */
    index: number;
    /** its edges, u0 < u1 */
    u0: number;
    u1: number;
    move: 'hinge' | 'slide' | 'lift' | 'fixed';
    /** hinge: the edge that stays (u0 or u1) */
    hinge: number;
    /** slide: how far along u when fully open */
    by: number;
    /** slide: 0 = the inner track, 1 = the one behind it, and so on */
    track: number;
}
/** The leaves inside a frame that is `frame` wide, over a straight width (default: the opening's). */
export function openingLeaves(o: Opening, frame = 0, width = o.width): Leaf[] {
    const n = sashesOf(o);
    if (n === 0) return [];
    const a = width / 2 - frame, w = (2 * a) / n;
    // `side`: the hinge side; +1 = towards b, which is the left one seen from the wall's left side
    const side = o.flipHinge ? -1 : 1;
    const leaf = (i: number, more: Partial<Leaf>): Leaf => {
        const u0 = -a + i * w, u1 = u0 + w;
        return {index: 0, u0, u1, move: 'fixed', hinge: u0, by: 0, track: 0, ...more};
    };
    const out: Leaf[] = [];
    for (let i = 0; i < n; i++) {
        const half = i < n / 2 ? -1 : 1;
        if (o.type === 'door-garage') out.push(leaf(i, {move: 'lift'}));
        else if (o.type === 'window-fixed' || o.type === 'window-round') out.push(leaf(i, {}));
        else if (o.type === 'door-sliding') {
            // `far`: how many leaves away from the one that is there first
            const far = side > 0 ? n - 1 - i : i, {run, telescope} = slideOf(o);
            if (run === 'niche') out.push(leaf(i, far === 0 ? {track: n - 1} : {move: 'slide', by: side * far * w, track: n - 1 - far}));
            else if (telescope) out.push(leaf(i, {move: 'slide', by: side * (far + 1) * w, track: n - 1 - far}));
            else out.push(leaf(i, {move: 'slide', by: (n === 1 ? side : half) * w}));
        }
        else if (o.type === 'terrace-sliding') {
            if (n === 4) out.push(leaf(i, i === 0 || i === 3 ? {track: 1} : {move: 'slide', by: half * w}));
            else {
                const fixed = side > 0 ? n - 1 : 0;
                out.push(leaf(i, i === fixed ? {track: 1} : {move: 'slide', by: (fixed - i) * w}));
            }
        } else {
            // pairs meet in the middle; an odd one in between hangs on the hinge side
            const to = n === 1 || (n % 2 === 1 && i === (n - 1) / 2) ? side : n === 2 ? half : i % 2 === 0 ? -1 : 1;
            const l = leaf(i, {move: 'hinge'});
            l.hinge = to < 0 ? l.u0 : l.u1;
            out.push(l);
        }
    }
    // number them from the hinge side, moving ones first
    const order = out.toSorted((p, q) => Number(p.move === 'fixed') - Number(q.move === 'fixed') || side * (q.u0 - p.u0));
    order.forEach((l, i) => void (l.index = i + 1));
    return out;
}

export interface SlidingLeaf extends Leaf {
    /** its edges with what it covers beside itself, closed */
    a: number;
    b: number;
    /** its middle across the wall, from the axis to the inner side */
    out: number;
}
/** The leaves of a sliding door as they are made, over the straight width of its opening. */
export function slidingLeaves(o: Opening, width: number, thickness: number): SlidingLeaf[] {
    const {run, telescope} = slideOf(o), leaves = openingLeaves(o, slideFrame(run, width), width), n = leaves.length, edge = width / 2 - slideFrame(run, width);
    return leaves.map(l => {
        const e = [l.u0, l.u1].map((u, i): number => {
            const s = i ? 1 : -1;
            // where two meet in the middle, and where one lies over the next
            // (one behind the other the one in front is longer, so that all are gone at the same place)
            if (Math.abs(u) < edge - 1e-6) return u + s * (telescope ? (Math.sign(l.by) === s ? LAP : 0) : run === 'niche' ? LAP / 2 : 0);
            // at the far side it ends at the lining; into the wall it stays in its slot by a finger
            if (run === 'pocket') return u + s * (Math.sign(l.by) === s ? 0.012 : -0.002);
            return u + s * (run === 'niche' ? -0.002 : LAP);
        });
        return {...l, a: e[0]!, b: e[1]!, out: slideTrack(run, slideTracks(o, n), l.track, thickness)};
    });
}
export interface SlideWay {
    /** to b or to a */
    side: 1 | -1;
    /** what it takes of the wall beside the opening */
    need: number;
    /** across the wall, from the axis to the inner side */
    out: [number, number];
}
/** Where beside the opening the leaves go; nowhere with those that stay in it. */
export function slideWays(o: Opening, width: number, thickness: number): SlideWay[] {
    const {run} = slideOf(o), all = slidingLeaves(o, width, thickness), {thick} = SLIDE_SIZE[run];
    if (run === 'niche') return [];
    return ([1, -1] as const).flatMap(side => {
        const own = all.filter(l => l.by * side > 0);
        if (!own.length) return [];
        // the end of the rail, or of the box in the wall
        const need = Math.max(...own.map(l => (side > 0 ? l.b : -l.a) + Math.abs(l.by))) - width / 2 + (run === 'pocket' ? 0.03 : 0.01);
        return [{side, need, out: [Math.min(...own.map(l => l.out)) - thick / 2, Math.max(...own.map(l => l.out)) + thick / 2]}];
    });
}
/** Panes across and up in each leaf; only the loft look has bars by itself. */
export const slidePanes = (o: Opening): [number, number] => (slideOf(o).leaf === 'loft' ? o.panes ?? LOFT_PANES : [1, 1]);

/** Where things lie across the wall, as distances v (positive = the wall's left). */
export interface OpeningDepths {
    /** the faces of the wall on the inner and the outer side */
    inside: number;
    outside: number;
    /** middle of the frame, and its depth */
    frame: number;
    frameDepth: number;
}
export function openingDepths(o: Opening, thickness: number): OpeningDepths {
    const s = o.flipSide ? -1 : 1, half = thickness / 2;
    const inside = s * half, outside = -s * half;
    if (o.type === 'door' || o.type === 'door-double' || o.type === 'door-glass' || o.type === 'door-sliding' || o.type === 'passage') {
        return {inside, outside, frame: 0, frameDepth: thickness};
    }
    if (o.type === 'door-garage') return {inside, outside, frame: s * (half - Math.min(0.05, half)), frameDepth: Math.min(0.1, thickness)};
    const depth = Math.min(thickness, o.type === 'terrace-sliding' ? 0.16 : o.type === 'window-blocks' ? BLOCK_DEPTH : 0.075);
    // a window sits back from the outer face, so that the shutter's guides find room in the reveal
    const back = Math.min(0.12, (thickness - depth) * 0.42);
    return {inside, outside, frame: outside + s * (back + depth / 2), frameDepth: depth};
}

/** An awning: how far it stands over at each side, how far it comes out, and how much it falls per metre. */
export function awningSize(o: Opening): {over: number; reach: number; fall: number} {
    return o.type.startsWith('terrace') ? {over: 0.12, reach: 2.4, fall: 0.26} : {over: 0.12, reach: Math.min(1.1, o.height * 0.8), fall: 0.75};
}

/**
 * Where two floors meet in a door, as a distance v (positive = the wall's left): under the closed leaf. null where one
 * does not walk through on the floor.
 */
export function thresholdLine(o: Opening, thickness: number): number | null {
    if (o.sill > 0.005 || o.type === 'window-round') return null;
    const s = o.flipSide ? -1 : 1, d = openingDepths(o, thickness);
    if (o.type === 'passage') return 0;
    if (o.type === 'door-sliding') {
        const {run} = slideOf(o);
        return run === 'pocket' ? 0 : run === 'niche' ? d.inside - s * Math.min(0.06, thickness / 2) : d.inside;
    }
    if (o.type === 'door' || o.type === 'door-double' || o.type === 'door-glass') return d.inside - s * Math.min(0.006, thickness / 2);
    return d.frame;
}

export type OpeningLineStyle =
    | 'hole' // closed: the piece of wall that is not there, fill with the paper's colour
    | 'edge' // the wall's faces across the hole (sills), thin
    | 'frame' // closed, filled
    | 'glass' // a thin line, or a thin closed box
    | 'leaf' // closed: the door leaf, shown open
    | 'swing' // the arc of a leaf, thin
    | 'dash'; // overhead or inside the wall
export interface OpeningLine {
    style: OpeningLineStyle;
    /** plan coordinates; an arc also comes as a polyline, so nobody has to treat it differently */
    points: Pt[];
    closed?: boolean;
    /** for a crisp SVG arc from the first to the last point: `A r r 0 0 sweep x y` */
    arc?: {c: Pt; r: number; sweep: 0 | 1};
}

/** The symbol in the plan, in plan coordinates, in drawing order. Leaves are drawn open, whatever `open` says. */
export function openingSymbol(o: Opening, wall: Wall): OpeningLine[] {
    const pl = openingPlace(o, wall), d = openingDepths(o, wall.thickness);
    const half = o.width / 2, t2 = wall.thickness / 2, s = pl.inner;
    const out: OpeningLine[] = [];
    const curved = Boolean(wallArc(wall)), n = curved ? 12 : 1;
    const along = (v: number, u0 = -half, u1 = half): Pt[] => Array.from({length: n + 1}, (_, i) => pl.bend(u0 + ((u1 - u0) * i) / n, v));
    const box = (style: OpeningLineStyle, u0: number, u1: number, v0: number, v1: number) =>
        out.push({style, closed: true, points: [pl.at(u0, v0), pl.at(u1, v0), pl.at(u1, v1), pl.at(u0, v1)]});
    const line = (style: OpeningLineStyle, ...pts: [number, number][]) => out.push({style, points: pts.map(([u, v]) => pl.at(u, v))});

    if (o.shutter?.kind === 'awning' && openingSpecs[o.type].shutter) {
        const {over, reach} = awningSize(o), v = d.outside;
        line('dash', [-pl.width / 2 - over, v], [-pl.width / 2 - over, v - s * reach], [pl.width / 2 + over, v - s * reach], [pl.width / 2 + over, v]);
    }
    // open leaves of hinged shutters lie on the wall beside it
    const hinged = hingedShutters(o, wall);
    for (const l of hinged?.leaves ?? []) out.push({style: 'swing', closed: true, points: ([[l.dx0, l.dz0], [l.dx1, l.dz0], [l.dx1, l.dz1], [l.dx0, l.dz1]] as const).map(([x, z]) => {
        const q = leafAt(l, l.turn, x, z);
        return pl.at(q.u, -s * q.out);
    })});
    out.push({style: 'hole', closed: true, points: [...along(t2), ...along(-t2).toReversed()]});
    const w2 = pl.width / 2;
    if (o.type === 'passage') {
        out.push({style: 'dash', points: along(t2)}, {style: 'dash', points: along(-t2)});
        return out;
    }
    const swing = (l: Leaf, v: number, thick: number) => {
        const r = l.u1 - l.u0, away = l.hinge === l.u0 ? 1 : -1;
        const c: [number, number] = [l.hinge, v];
        box('leaf', l.hinge, l.hinge + away * thick, v, v + s * r);
        const m = 16;
        const pts = Array.from({length: m + 1}, (_, i) => {
            const w = (i / m) * (Math.PI / 2);
            return pl.at(c[0] + away * r * Math.cos(w), c[1] + s * r * Math.sin(w));
        });
        // u → left is counter-clockwise on the plan
        out.push({style: 'swing', points: pts, arc: {c: pl.at(...c), r, sweep: away * s > 0 ? 0 : 1}});
    };
    const arrow = (m: number, len: number, v: number) => {
        const e = Math.sign(len);
        line('swing', [m - len / 2, v], [m + len / 2, v]);
        line('swing', [m + len / 2 - e * 0.07, v + 0.04], [m + len / 2, v], [m + len / 2 - e * 0.07, v - 0.04]);
    };
    const slidingSymbol = (): void => {
        const {run} = slideOf(o), {thick} = SLIDE_SIZE[run], leaves = slidingLeaves(o, pl.width, wall.thickness);
        const leaf = (l: SlidingLeaf, by: number) => box('leaf', l.a + by, l.b + by, s * (l.out - thick / 2), s * (l.out + thick / 2));
        if (run === 'pocket') {
            // the pocket is a hole in the wall, and the leaves are drawn halfway in it
            const deep = pocketDepth(slideTracks(o, leaves.length)) / 2;
            for (const {side, need} of slideWays(o, pl.width, wall.thickness)) box('hole', side * (w2 - LINING), side * (w2 + need), -deep, deep);
            for (const l of leaves) leaf(l, l.by / 2);
        } else for (const l of leaves) {
            leaf(l, 0);
            if (run === 'niche') {
                if (l.by) arrow((l.a + l.b) / 2, Math.sign(l.by) * Math.min(0.5, (l.b - l.a) * 0.6), s * (wall.thickness / 2 + 0.08));
            } else {
                const [v0, v1] = [s * (l.out - thick / 2), s * (l.out + thick / 2)], [a, b] = [l.a + l.by, l.b + l.by];
                line('dash', [a, v0], [b, v0], [b, v1], [a, v1], [a, v0]);
            }
        }
    };
    if (o.kind === 'door' && o.type !== 'door-front' && o.type !== 'door-garage') {
        const fr = Math.min(0.04, w2 / 4);
        for (const e of [-1, 1]) box('frame', e * w2, e * (w2 - fr), t2, -t2);
        if (o.slide && o.type === 'door-sliding') {
            slidingSymbol();
            return out;
        }
        for (const l of openingLeaves(o, fr, pl.width)) {
            if (l.move === 'hinge') swing(l, d.inside, 0.04);
            else {
                const v = d.inside + s * 0.03;
                box('leaf', l.u0, l.u1, v, v + s * 0.04);
                line('dash', [l.u0 + l.by, v], [l.u1 + l.by, v], [l.u1 + l.by, v + s * 0.04], [l.u0 + l.by, v + s * 0.04], [l.u0 + l.by, v]);
            }
        }
        return out;
    }
    if (o.type === 'door-garage') {
        out.push({style: 'edge', points: along(d.outside)});
        box('leaf', -w2, w2, d.frame - 0.02, d.frame + 0.02);
        // where the door lies under the ceiling when it is open
        line('dash', [-w2, d.inside], [-w2, d.inside + s * o.height], [w2, d.inside + s * o.height], [w2, d.inside]);
        return out;
    }
    // everything glazed, and the front door
    out.push({style: 'edge', points: along(d.outside)}, {style: 'edge', points: along(d.inside)});
    if (o.type === 'window-blocks') {
        // the mortar, and the blocks in it
        const v = d.frameDepth / 2;
        box('frame', -w2, w2, d.frame - v, d.frame + v);
        for (const [a, b] of blockSpans(blockGrid(o, pl.width).across)) box('glass', a - w2, b - w2, d.frame - v, d.frame + v);
        return out;
    }
    const fr = Math.min(0.06, w2 / 4), v0 = d.frame - d.frameDepth / 2, v1 = d.frame + d.frameDepth / 2;
    for (const e of [-1, 1]) box('frame', e * w2, e * (w2 - fr), v0, v1);
    const leaves = openingLeaves(o, fr, pl.width);
    if (o.type === 'door-front') {
        for (const l of leaves) swing(l, d.frame + s * d.frameDepth / 2, 0.06);
        return out;
    }
    if (o.type === 'terrace-sliding') {
        for (const l of leaves) {
            const v = d.frame + s * (l.track === 0 ? 0.035 : -0.035);
            box('glass', l.u0, l.u1, v - 0.02, v + 0.02);
        }
        for (const l of leaves.filter(q => q.move === 'slide')) {
            // the arrow says which leaf moves, and where to
            arrow((l.u0 + l.u1) / 2, Math.sign(l.by) * Math.min(0.5, (l.u1 - l.u0) * 0.6), d.frame + s * 0.13);
        }
        return out;
    }
    box('glass', -w2 + fr, w2 - fr, d.frame - 0.018, d.frame + 0.018);
    for (const l of leaves.slice(0, -1)) box('frame', l.u1 - 0.03, l.u1 + 0.03, v0, v1);
    if (o.type === 'terrace') for (const l of leaves) swing(l, v1 * (s > 0 ? 1 : 0) + v0 * (s > 0 ? 0 : 1), 0.05);
    return out;
}

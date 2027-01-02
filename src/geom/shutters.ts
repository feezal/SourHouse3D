// Hinged shutters: where their leaves hang, how far they open, where they lie then.
//
// Everything follows from the window and its wall, nothing of it is stored. Measures beside the window are taken in its straight frame:
// `u` along the wall from the middle of the opening (as everywhere), `out` square to it from the wall's axis to the outside.
//
// A leaf has coordinates of its own, the same open or closed: `dx` from its hinge to its free edge, `y` from the lower edge of the opening,
// `dz` from the hinge into the house when it is closed. Where there is a reveal to take them the closed leaves lie in it, flush with the
// wall; in a thin wall they close on its face.
import type {Opening, ShutterStyle, Wall} from '../model/types.ts';
import {openingDepths, openingPlace, openingSpecs, wallArc} from './openings.ts';
import {dot, sub} from './vec.ts';

export const SHUTTER_STYLES: readonly ShutterStyle[] = ['panel', 'louvre', 'boards', 'heart'];
/** a leaf, and the battens that hold its boards together on the side of the house */
export const LEAF = 0.034, BATTEN = 0.022;
/** the pin of the hinge stands this far before the wall, and a leaf that lies in the reveal as far behind it */
const PIN = 0.018;
/** how far leaves that close on the wall's face reach over the edge of the opening */
const LAP = 0.03;
/** play at the sides, in the middle, above */
const GAP = 0.004, HEAD = 0.006;
/** between an open leaf and a wall that is not flat */
const CLEAR = 0.022;
export const HEART = 0.1, LEAST_HEART = 0.03;

export interface ShutterLeaf {
    /** 1 hangs on the side the window's first leaf does, 2 on the other one */
    index: 1 | 2;
    /** the side of the opening along `u` */
    side: 1 | -1;
    hinge: {u: number; out: number};
    /** its edges from the hinge */
    dx0: number;
    dx1: number;
    /** its faces from the hinge: first the one that looks out when it is closed, and to the wall when it is open */
    dz0: number;
    dz1: number;
    /** how far it turns from closed to open, radians; π where the wall is flat */
    turn: number;
}
export interface HingedShutters {
    style: ShutterStyle;
    /** the lower and the upper edge of the leaves above the lower edge of the opening */
    y0: number;
    y1: number;
    leaves: ShutterLeaf[];
}

type Outline = Pick<Opening, 'type' | 'pos' | 'width' | 'height' | 'sill' | 'flipSide' | 'flipHinge' | 'boards' | 'shutter'>;
/** Null when the opening has none. */
export function hingedShutters(o: Outline, wall: Pick<Wall, 'a' | 'b' | 'sagitta' | 'thickness'>): HingedShutters | null {
    const sh = o.shutter;
    if (sh?.kind !== 'hinged' || !openingSpecs[o.type].shutter) return null;
    const pl = openingPlace(o as Opening, wall as Wall), d = openingDepths(o as Opening, wall.thickness), t = wall.thickness / 2, s = pl.inner;
    /** a point of the outer face as far along the wall from the middle */
    const face = (along: number): {u: number; out: number} => {
        const q = sub(pl.bend(along, -s * t), pl.p);
        return {u: dot(q, pl.dir), out: -s * dot(q, pl.left)};
    };
    const reveal = t + s * d.frame - d.frameDepth / 2 >= LEAF + BATTEN + 0.01, lap = reveal ? 0 : LAP;
    const style = sh.style ?? 'panel', single = sh.leaves === 1, first = o.flipHinge ? -1 : 1;
    const edge = {[1]: face(o.width / 2), [-1]: face(-o.width / 2)}, span = edge[1]!.u - edge[-1]!.u + 2 * lap;
    const dz0 = reveal ? PIN : -LEAF / 2, curved = wallArc(wall) !== null;
    const leaf = (side: 1 | -1, index: 1 | 2): ShutterLeaf => {
        const e = edge[side]!, hinge = {u: e.u + side * lap, out: e.out + (reveal ? PIN : LEAF / 2 + BATTEN + 0.01)};
        const dx1 = single ? span - GAP : span / 2 - GAP / 2, leafOf = {index, side, hinge, dx0: GAP, dx1, dz0, dz1: dz0 + LEAF};
        return {...leafOf, turn: curved ? turnOnto(leafOf, k => face(side * (o.width / 2 + k))) : Math.PI};
    };
    const sill = o.boards === true && openingSpecs[o.type].boards;
    return {
        style, y0: sill ? 0.03 : 0.012, y1: reveal ? o.height - HEAD : o.height + LAP,
        leaves: single ? [leaf(first, 1)] : [leaf(first, 1), leaf(first === 1 ? -1 : 1, 2)],
    };
}
/** How far a leaf turns until it lies on a curved wall. `at`: the face beside the opening. */
function turnOnto(l: Omit<ShutterLeaf, 'turn'>, at: (along: number) => {u: number; out: number}): number {
    const points = Array.from({length: 9}, (_, i) => at((l.dx1 * i) / 8)).map(p => [-l.side * (p.u - l.hinge.u), l.hinge.out - p.out] as const);
    const free = (turn: number): boolean => points.every(([x, z]) => l.dz0 - (x * Math.sin(turn) + z * Math.cos(turn)) >= CLEAR);
    let lo = Math.PI / 2, hi = Math.PI * 1.25;
    for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (free(mid)) lo = mid;
        else hi = mid;
    }
    return lo;
}
/** Where a point of a leaf is when it is turned by so much. */
export function leafAt(l: ShutterLeaf, turn: number, dx: number, dz: number): {u: number; out: number} {
    const c = Math.cos(turn), s = Math.sin(turn);
    return {u: l.hinge.u - l.side * (dx * c + dz * s), out: l.hinge.out + dx * s - dz * c};
}
/** How far open leaves reach along the wall to both sides of the opening's middle. */
export function shutterReach(h: HingedShutters): [number, number] {
    const us = h.leaves.flatMap(l => [l.hinge.u, leafAt(l, l.turn, l.dx1, l.dz0).u]);
    return [Math.min(...us), Math.max(...us)];
}

// ---- what a leaf is made of ------------------------------------------------------------------------------------------------

/** Heights from the lower edge of a leaf: its battens, and the most a heart can take in its upper third. */
export interface Boarding { battens: [low: number, high: number][]; heart: {middle: number; most: number} }
export const HEART_WIDTH = 1.106;
export function boarding(width: number, height: number): Boarding {
    const b = Math.min(0.09, height * 0.07), off = Math.min(0.07, height * 0.055), third = (height * 2) / 3;
    const battens: [number, number][] = [[off, off + b], [height - off - b, height - off]];
    if (height > 1.7) battens.splice(1, 0, [height * 0.45 - b / 2, height * 0.45 + b / 2]);
    const top = height - off - b - Math.min(0.03, height * 0.02);
    return {battens, heart: {middle: (third + top) / 2, most: Math.max(0, Math.min(top - third, (width - Math.min(0.12, width * 0.3)) / HEART_WIDTH))}};
}
/** The heart as it is cut: as high as it was wanted, or as the leaf has room for. */
export function heartOf(h: HingedShutters, wanted = HEART): {height: number; middle: number; most: number} {
    const l = h.leaves[0]!, {heart} = boarding(l.dx1 - l.dx0, h.y1 - h.y0);
    return {height: Math.min(wanted, heart.most), middle: h.y0 + heart.middle, most: heart.most};
}
/** Half a heart of height 1 from the notch to the tip: [half width, height from its middle]. For each width there is one piece of the height. */
export const HALF_HEART: readonly (readonly [number, number])[] = Array.from({length: 17}, (_, i) => {
    const t = (i / 16) * Math.PI, y = (a: number): number => 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    return [(16 * Math.sin(t) ** 3) / 28.93, (y(t) + 2.53) / 28.93] as const;
});

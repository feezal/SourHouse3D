// A projector put down in a room with a screen looks at it; near the screen's axis it stands straight in front of its middle,
// and near the right distance its picture fills the screen. Its beam is drawn as long as it is in hand or selected.
import {beamOf, beamsOn, inFront, isProjector, lensOf, lookAt, screensFrom, throwOf, type Beam} from '../catalog/projection.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {add, dot, mul, rotate, roundPt, sub} from '../geom/vec.ts';
import {snapValue, type Held, type Word} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {OverlayShape} from './types.ts';

export interface Aimed { p: Pt; rotation: number; words: Word[]; held: Held; guides: OverlayShape[] }
/** this near to the axis it is meant to stand on it (metres, and at least so many pixels) */
const AXIS = 0.3;

/** Where a projector goes when the pointer says p, or null when it sees no screen from there. */
export function aimAt(doc: HomeDoc, levelId: Id, i: Pick<Item, 'type' | 'w' | 'd' | 'h' | 'params' | 'mirrored'>, p: Pt, o: {pxPerM: number; grid: number; held?: Held | undefined; skip: ReadonlySet<Id>; /** it stays where it is and only turns */ stay?: boolean}): Aimed | null {
    if (!isProjector(i)) return null;
    const s = screensFrom(doc, levelId, p, o.skip)[0];
    if (!s) return null;
    // the lens, if it stood straight in front of the screen
    const straight = inFront(i, s, 0).rotation, lens = lensOf(i), at = sub(add(p, rotate({x: lens.side, y: lens.front}, straight)), s.c);
    const off = dot(at, s.u), away = dot(at, s.n), tol = Math.max(AXIS, TUNE.guide / o.pxPerM) * (o.held?.x === 'axis' ? TUNE.hold : 1);
    if (o.stay || Math.abs(off) > tol || away < 0.3) return {p: roundPt(p), rotation: lookAt(i, p, s.c), words: ['aimed'], held: {}, guides: []};
    const fills = throwOf(i) * s.w, d = snapValue(away, [{at: fills, word: 'fills', rank: 0}], {pxPerM: o.pxPerM, grid: o.grid, held: o.held?.t ?? null});
    const to = inFront(i, s, d.v);
    return {
        p: to.p, rotation: to.rotation, words: ['axis', ...(d.word ? [d.word] : [])], held: {x: 'axis', ...(d.key ? {t: d.key} : {})},
        guides: [{type: 'line', points: [s.c, add(s.c, mul(s.n, d.v))], dash: true, style: 'guide'}],
    };
}

/** The beam to its picture: on the plan to its two sides, in 3D to its four corners. */
export function beamShapes(b: Beam): OverlayShape[] {
    const {lens, up, left, right, low, high} = b;
    const mid = (low + high) / 2, half = (high - low) / 2, [l, r] = b.grow;
    const corners = [{p: left, e: mid - half * l}, {p: right, e: mid - half * r}, {p: right, e: mid + half * r}, {p: left, e: mid + half * l}];
    return [
        {type: 'area', points: [lens, left, right], style: 'measure', view: '2d'},
        {type: 'line', points: [left, lens, right], style: 'measure', view: '2d'},
        {type: 'line', points: [left, right], width: 4, style: 'accent', view: '2d'},
        {type: 'area', points: corners.map(c => c.p), heights: corners.map(c => c.e), style: 'preview', view: '3d'},
        {type: 'line', points: corners.map(c => c.p), heights: corners.map(c => c.e), closed: true, width: 2, style: 'accent', view: '3d'},
        ...corners.map(c => ({type: 'line' as const, points: [lens, c.p], heights: [up, c.e], width: 1, style: 'accent' as const, view: '3d' as const})),
    ];
}
/** All beams that belong to a thing: its own, or those that arrive on it. */
export function beamsAt(doc: HomeDoc, i: Item | undefined): OverlayShape[] {
    if (!i) return [];
    const own = beamOf(doc, i);
    return own ? beamShapes(own) : beamsOn(doc, i).flatMap(x => beamShapes(x.beam));
}

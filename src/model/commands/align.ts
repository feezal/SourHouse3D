// Pieces in line and at equal gaps, along the directions of the house: a turned house aligns along its walls.
import {add, dist, mul, r4, rotate, roundPt} from '../../geom/vec.ts';
import type {EntityRef, HomeDoc, Id, Item} from '../types.ts';
import {dirOf, extentOf, isStraight, plainWalls} from './lines.ts';
import {itemCorners} from './reshape.ts';

export type AlignEdge = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom';
export const ALIGN_EDGES: readonly AlignEdge[] = ['left', 'center', 'right', 'top', 'middle', 'bottom'];

/** How far the house is turned on the plan, −45…45°: the direction most metres of its walls have. */
export function houseAngle(doc: HomeDoc, levelId: Id): number {
    const sums: {angle: number; metres: number}[] = [];
    for (const w of plainWalls(doc, levelId)) {
        if (!isStraight(w)) continue;
        const d = dirOf(w), raw = (Math.atan2(d.y, d.x) * 180) / Math.PI, angle = raw - 90 * Math.round(raw / 90), metres = dist(w.a, w.b);
        const near = sums.find(s => Math.abs(s.angle - angle) < 0.05 || Math.abs(Math.abs(s.angle - angle) - 90) < 0.05);
        if (near) near.metres += metres;
        else sums.push({angle, metres});
    }
    const best = sums.reduce((p, q) => (q.metres > p.metres + 1e-6 ? q : p), {angle: 0, metres: 0}).angle;
    return Math.abs(best) < 1e-6 ? 0 : best;
}

/** The selected furniture, in the order it was selected. */
export const piecesOf = (doc: HomeDoc, refs: readonly EntityRef[]): Item[] =>
    refs.filter(r => r.kind === 'item').map(r => doc.items[r.id]).filter(i => i !== undefined);

const ORIGIN = {x: 0, y: 0};
const move = (i: Item, along: {x: number; y: number}, by: number): void => {
    if (Math.abs(by) < 5e-5) return;
    const p = roundPt(add({x: i.x, y: i.y}, mul(along, by)));
    i.x = p.x;
    i.y = p.y;
};

/** Brings one edge (or the middle) of all pieces into the line of the reference: a locked piece, else the one selected last. */
export function align(draft: HomeDoc, refs: readonly EntityRef[], edge: AlignEdge): void {
    const list = piecesOf(draft, refs), ref = list.findLast(i => i.locked) ?? list.at(-1);
    if (!ref || list.length < 2) return;
    const across = edge === 'left' || edge === 'center' || edge === 'right';
    const d = rotate(across ? {x: 1, y: 0} : {x: 0, y: 1}, houseAngle(draft, ref.levelId));
    const at = (i: Item): number => {
        const [lo, hi] = extentOf(itemCorners(i), ORIGIN, d);
        return edge === 'left' || edge === 'top' ? lo : edge === 'right' || edge === 'bottom' ? hi : (lo + hi) / 2;
    };
    const line = at(ref);
    for (const i of list) if (i !== ref && !i.locked) move(i, d, line - at(i));
}

/** Equal gaps between the pieces, from left to right ('x') or top to bottom ('y'). The outermost and locked ones stay. */
export function distribute(draft: HomeDoc, refs: readonly EntityRef[], axis: 'x' | 'y'): void {
    const list = piecesOf(draft, refs);
    if (list.length < 3) return;
    const d = rotate(axis === 'x' ? {x: 1, y: 0} : {x: 0, y: 1}, houseAngle(draft, list[0]!.levelId));
    const row = list.map(item => {
        const [lo, hi] = extentOf(itemCorners(item), ORIGIN, d);
        return {item, lo, hi};
    }).toSorted((p, q) => p.lo + p.hi - q.lo - q.hi);
    let from = 0;
    for (let to = 1; to < row.length; to++) {
        if (to < row.length - 1 && !row[to]!.item.locked) continue;
        const between = row.slice(from + 1, to), a = row[from]!, b = row[to]!;
        const gap = (b.lo - a.hi - between.reduce((s, x) => s + x.hi - x.lo, 0)) / (between.length + 1);
        let at = a.hi + gap;
        for (const x of between) {
            move(x.item, d, r4(at - x.lo));
            at += x.hi - x.lo + gap;
        }
        from = to;
    }
}

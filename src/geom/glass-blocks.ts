// Glass blocks in an opening: how many there are and where they lie. The opening keeps the size somebody gave; what does not come out
// even goes into the mortar at the edges, or, when it is only a few millimetres, into the blocks.
import type {BlockSize, Opening} from '../model/types.ts';
import {r4} from './vec.ts';

/** width × height of a block; all are 8 cm deep */
export const BLOCK_SIZES: Record<BlockSize, readonly [number, number]> = {'19x19': [0.19, 0.19], '24x24': [0.24, 0.24], '19x9.4': [0.19, 0.094]};
export const BLOCK_DEPTH = 0.08;
/** between two blocks, and at the edge when it comes out even */
export const JOINT = 0.01;
/** so much larger or smaller a block may be drawn than it is */
const GIVE = 0.003;

/** One direction of the grid. `length`: that of the opening. */
export interface BlockRow {
    count: number;
    /** of a block as it is drawn */
    size: number;
    /** mortar before the first and after the last one */
    edge: number;
    /** 'even'; 'scaled': the blocks are up to 3 mm larger or smaller; 'edge': more mortar at both ends; 'small': the opening is smaller than one block */
    fit: 'even' | 'scaled' | 'edge' | 'small';
}
const evenLength = (n: number, block: number): number => r4(n * (block + JOINT) + JOINT);
const countOf = (length: number, block: number): number => Math.floor((length - JOINT + 1e-7) / (block - GIVE + JOINT));

export function blockRow(length: number, block: number): BlockRow {
    const count = countOf(length, block);
    if (count < 1) {
        const edge = Math.min(JOINT, length / 6);
        return {count: 1, size: length - 2 * edge, edge, fit: 'small'};
    }
    const rest = length - evenLength(count, block);
    if (Math.abs(rest) < 1e-4) return {count, size: block, edge: JOINT + rest / 2, fit: 'even'};
    if (Math.abs(rest) <= GIVE * count + 1e-9) return {count, size: block + rest / count, edge: JOINT, fit: 'scaled'};
    return {count, size: block, edge: JOINT + rest / 2, fit: 'edge'};
}

export const blockSizeOf = (o: Pick<Opening, 'blocks'>): BlockSize => o.blocks?.size ?? '19x19';
/** What a block measures in one direction. */
export const blockSide = (o: Pick<Opening, 'blocks'>, way: 'across' | 'up'): number => BLOCK_SIZES[blockSizeOf(o)][way === 'across' ? 0 : 1];
/** The blocks of an opening. `width`: the straight one, where the wall is curved. */
export function blockGrid(o: Pick<Opening, 'blocks' | 'width' | 'height'>, width = o.width): {across: BlockRow; up: BlockRow} {
    const [w, h] = BLOCK_SIZES[blockSizeOf(o)];
    return {across: blockRow(width, w), up: blockRow(o.height, h)};
}
/** Where the blocks of a row begin and end, from its beginning. */
export const blockSpans = (r: BlockRow): [number, number][] => Array.from({length: r.count}, (_, i) => {
    const at = r.edge + i * (r.size + JOINT);
    return [at, at + r.size];
});

/** The lengths next to this one, below and above, at which whole blocks fit; the length itself when it does. */
export function evenLengths(length: number, block: number): number[] {
    if (blockRow(length, block).fit === 'even') return [length];
    const n = Math.floor((length - JOINT) / (block + JOINT));
    return [n, n + 1].filter(k => k > 0).map(k => evenLength(k, block));
}
/** Sizes at which it comes out even, the nearest first; empty when it does already. */
export function evenSizes(o: Pick<Opening, 'blocks' | 'width' | 'height'>): {width: number; height: number; across: number; up: number}[] {
    const [w, h] = BLOCK_SIZES[blockSizeOf(o)], off = (s: {width: number; height: number}): number => Math.abs(s.width - o.width) + Math.abs(s.height - o.height);
    return evenLengths(o.width, w).flatMap(width => evenLengths(o.height, h).map(height => ({width, height, across: blockRow(width, w).count, up: blockRow(height, h).count})))
        .filter(s => off(s) > 1e-6).toSorted((a, b) => off(a) - off(b));
}
/** Widths to snap to. */
export const evenWidths = (o: Pick<Opening, 'blocks'>, upTo = 6): number[] => {
    const [w] = BLOCK_SIZES[blockSizeOf(o)];
    return Array.from({length: Math.floor((upTo - JOINT) / (w + JOINT))}, (_, i) => evenLength(i + 1, w));
};

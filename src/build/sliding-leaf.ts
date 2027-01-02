// The leaves of inner sliding doors: panels, glass in a frame, slim bars, boards. In the model of the opening (build/openings.ts), closed;
// the front (+z) is the side the door is on.
import {alongGrain, extrude, roundedBox} from '../catalog/kit/shapes.ts';
import type {P2, Shaper} from '../catalog/kit/index.ts';
import type {V3} from '../geom/mesh.ts';
import type {SlideLeaf} from '../geom/sliding.ts';
import {type Range, plank} from './shutter-leaf.ts';

export interface LeafBox { x: Range; y: Range; z: Range }
/** The wood or steel around the glass, and the height of its foot. */
const FRAMES: Partial<Record<SlideLeaf, {stile: number; foot: number}>> = {glass: {stile: 0.095, foot: 0.17}, loft: {stile: 0.036, foot: 0.036}};
/** The pane of a leaf with glass; null: it has none. */
export function leafPane({x, y}: LeafBox, style: SlideLeaf): {x: Range; y: Range} | null {
    const f = FRAMES[style], stile = f && Math.min(f.stile, (x[1] - x[0]) / 5), most = (y[1] - y[0]) / 5;
    return f ? {x: [x[0] + stile!, x[1] - stile!], y: [y[0] + Math.min(f.foot, most), y[1] - Math.min(f.stile, most)]} : null;
}
/** How far from the closing edge the grip sits. */
export const gripAt = (style: SlideLeaf, width: number): number => (style === 'loft' ? Math.min(0.018, width / 10) : style === 'glass' ? Math.min(0.0475, width / 10) : Math.min(0.08, width / 6));

/** `flat`: both faces go through a slot, so nothing may stand out. `seed`: from which place of the wood it is cut; `lean`: to which side the braces of boards rise. */
export function slidingLeaf(s: Shaper, style: SlideLeaf, b: LeafBox, {panes, flat, seed, lean}: {panes: readonly [number, number]; flat: boolean; seed: number; lean: 1 | -1}): void {
    const {x, y, z} = b, w = x[1] - x[0], h = y[1] - y[0], thick = z[1] - z[0], mid = (z[0] + z[1]) / 2;
    if (style === 'plain') {
        s.box([(x[0] + x[1]) / 2, y[0], mid], [w, h, thick], {r: 0.003, seg: 1});
        return;
    }
    const pane = leafPane(b, style);
    if (pane) {
        const edge = style === 'loft' ? 0.0015 : 0.004;
        plank(s, [x[0], pane.x[0]], y, z, 'y', seed, edge);
        plank(s, [pane.x[1], x[1]], y, z, 'y', seed + 1, edge);
        plank(s, pane.x, [y[0], pane.y[0]], z, 'x', seed + 2, edge);
        plank(s, pane.x, [pane.y[1], y[1]], z, 'x', seed + 3, edge);
        const [nx, ny] = panes, deep = Math.min(0.028, thick - 0.004);
        // the upright ones run through, the others stand between them
        for (let i = 1; i < Math.min(12, nx); i++) s.box([pane.x[0] + ((pane.x[1] - pane.x[0]) * i) / nx, pane.y[0], mid], [0.022, pane.y[1] - pane.y[0], deep], {r: 0.0015, seg: 1});
        for (let i = 1; i < Math.min(12, ny); i++) s.box([(x[0] + x[1]) / 2, pane.y[0] + ((pane.y[1] - pane.y[0]) * i) / ny - 0.011, mid], [pane.x[1] - pane.x[0], 0.022, deep - 0.001], {r: 0.0015, seg: 1});
        return;
    }
    if (style === 'panel') return panelled(s, b, seed);
    boards(s, b, flat, seed, lean);
}

/** Stiles and rails, and raised panels: a low field below the lock, a high one above. */
function panelled(s: Shaper, {x, y, z}: LeafBox, seed: number): void {
    const w = x[1] - x[0], h = y[1] - y[0], thick = z[1] - z[0], mid = (z[0] + z[1]) / 2, stile = Math.min(0.115, w / 5), rail = Math.min(0.115, h / 9), foot = Math.min(0.2, h / 7);
    const cols = Math.max(1, Math.round((w - stile) / 0.75)), field = (w - (cols + 1) * stile) / cols, across: Range = [x[0] + stile, x[1] - stile];
    const lock = y[0] + Math.min(0.92, h * 0.45);
    plank(s, [x[0], x[0] + stile], y, z, 'y', seed);
    plank(s, [x[1] - stile, x[1]], y, z, 'y', seed + 1);
    plank(s, across, [y[0], y[0] + foot], z, 'x', seed + 2);
    plank(s, across, [lock, lock + rail], z, 'x', seed + 3);
    plank(s, across, [y[1] - rail, y[1]], z, 'x', seed + 4);
    for (const [a, c] of [[y[0] + foot, lock], [lock + rail, y[1] - rail]] as const) for (let i = 0; i < cols; i++) {
        const left = x[0] + stile + i * (field + stile), cx = left + field / 2;
        if (i > 0) plank(s, [left - stile, left], [a, c], z, 'y', seed + 5 + i);
        s.box([cx, a, mid], [field, c - a, thick * 0.3], {r: 0});
        const rim = Math.min(0.045, field / 5, (c - a) / 5), size: V3 = [field - 2 * rim, c - a - 2 * rim, thick * 0.66];
        s.add(alongGrain(roundedBox(size, thick * 0.17, 1), ...size), [cx, a + rim, mid]);
    }
}

/** Upright boards; unless it has to be flat with ledges and a brace in each field, which rise from the side the leaf opens to. */
function boards(s: Shaper, {x, y, z}: LeafBox, flat: boolean, seed: number, lean: 1 | -1): void {
    const w = x[1] - x[0], h = y[1] - y[0], n = Math.max(2, Math.round(w / 0.135)), ledge = flat ? 0 : Math.min(0.02, (z[1] - z[0]) * 0.45), face = z[1] - ledge;
    for (let i = 0; i < n; i++) plank(s, [x[0] + (w * i) / n, x[0] + (w * (i + 1)) / n], y, [z[0], face], 'y', seed + i, 0.004);
    if (flat) return;
    const wide = Math.min(0.125, w / 6, h / 10), front: Range = [face - 0.001, z[1]], across: Range = [x[0] + wide, x[1] - wide], middle = y[0] + h * 0.5;
    plank(s, [x[0], x[0] + wide], y, front, 'y', seed + 21);
    plank(s, [x[1] - wide, x[1]], y, front, 'y', seed + 22);
    const ledges: Range[] = [[y[0], y[0] + wide], [middle - wide / 2, middle + wide / 2], [y[1] - wide, y[1]]];
    ledges.forEach((r, i) => plank(s, across, r, front, 'x', seed + 23 + i));
    for (const [a, b] of [[ledges[0]![1], ledges[1]![0]], [ledges[1]![1], ledges[2]![0]]] as const) brace(s, across, [a, b], front, wide * 0.9, lean, seed + 27);
}
/** From corner to corner of a field, cut to fit into both. */
function brace(s: Shaper, x: Range, y: Range, z: Range, wide: number, lean: 1 | -1, n: number): void {
    const w = x[1] - x[0], h = y[1] - y[0], l = Math.hypot(w, h), dx = Math.min(w / 2, (wide / 2) * (l / h)), dy = Math.min(h / 2, (wide / 2) * (l / w));
    const at = (p: number, q: number): P2 => [lean > 0 ? x[0] + p : x[1] - p, y[0] + q];
    const m = extrude([at(0, 0), at(dx, 0), at(w, h - dy), at(w, h), at(w - dx, h), at(0, dy)], z[1] - z[0], {axis: 'z', r: 0.004, seg: 1}), uvs = m.uvs.slice();
    // the grain runs along it
    const c = (lean * w) / l, d = h / l;
    for (let i = 0; i < uvs.length; i += 2) {
        const [p, q] = [m.positions[(i / 2) * 3]!, m.positions[(i / 2) * 3 + 1]!];
        uvs[i] = p * c + q * d + n * 0.61;
        uvs[i + 1] = q * c - p * d + n * 0.385;
    }
    s.add({...m, uvs}, [0, 0, (z[0] + z[1]) / 2]);
}

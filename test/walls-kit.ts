// Walls for tests.
import type {Wall} from '../src/model/types.ts';

let n = 0;
export const wall = (ax: number, ay: number, bx: number, by: number, thickness = 0.2, more: Partial<Wall> = {}): Wall =>
    ({id: `w${++n}`, levelId: 'l', a: {x: ax, y: ay}, b: {x: bx, y: by}, thickness, ...more});
/** a closed loop of walls through the points */
export const loop = (pts: [number, number][], thickness = 0.2): Wall[] =>
    pts.map((p, i) => wall(p[0], p[1], pts[(i + 1) % pts.length]![0], pts[(i + 1) % pts.length]![1], thickness));

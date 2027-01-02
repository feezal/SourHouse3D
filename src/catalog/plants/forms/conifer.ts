// Spruce and fir: whorls of boughs around one straight trunk, each bough a flat fan of needles that hangs a little and rises at its tip.
import {norm3, type V3} from '../../../geom/mesh.ts';
import type {Cell} from '../atlas.ts';
import {budget, empty, type CrownSize, type Grown} from './crown.ts';
import {add, around, random} from './leaves.ts';

export interface ConiferShape {
    cell: Cell;
    /** the lowest boughs, share of the height */
    from: number;
    whorls: number; boughs: number;
    /** how far a bough goes down on its way out; < 0 up */
    droop: number;
    /** > 1: wide below, a slim top */
    taper?: number;
    /** width of a bough ÷ its length */
    fan?: number;
    /** twigs hang from the boughs like a curtain, their length ÷ the bough's */
    hang?: number;
    trunk?: number;
}
export function conifer(c: ConiferShape, o: CrownSize): Grown {
    const g = empty(o.seed, o.detail), {wood, leaves} = g, r = random(o.seed * 89 + 17), R = o.w / 2, y0 = o.h * c.from, H = o.h - y0, b = budget(o), thick = (c.trunk ?? 0.015) * o.h;
    wood.trunk([[0, -0.01 * o.h, 0], [0, o.h * 0.35, 0], [0, o.h * 0.97, 0]], thick, thick * 0.12, [4, 5, 8][b.wood]!, b.wood);
    const own = (r() - 0.5) * 0.35, near = o.detail === 'near', whorls = Math.max(6, Math.round(c.whorls * {near: 1, middle: 0.74, far: 0.42, file: 0.55}[o.detail] * (o.few ?? 1) * (0.72 + 0.35 * o.density) * (o.young ? 0.62 : 1))), fan = c.fan ?? 0.74, gap = H / whorls;
    const at = (t: number): number => R * ((1 - t) ** (c.taper ?? 0.92) * 0.98 + 0.02) * Math.min(1, 0.86 + t * 2.5);
    // what one sees between the tiers is the shade around the trunk, and the sky further out
    const inner = o.detail === 'file' ? 0 : Math.round({near: 90, middle: 30, far: 8}[o.detail] * ((o.young ? 0.6 : 1) * (o.few ?? 1)));
    for (let i = 0; i < inner; i++) {
        const t = ((i + r()) / inner) ** 1.15 * 0.93, a = i * 2.4, out: V3 = [Math.cos(a), 0, Math.sin(a)], k = at(t), l = Math.max(k * 0.8, H * 0.07) * {near: 1, middle: 1.35, far: 2.2}[o.detail as 'near'];
        leaves.card(c.cell, [out[0] * k * 0.14, y0 + t * H + l * 0.35, out[2] * k * 0.14], norm3([out[0] * 0.5, -1, out[2] * 0.5]), out, l, l * 0.9, norm3([out[0], 0.25, out[2]]), {light: 0.3 + 0.1 * t, hue: -0.3});
    }
    for (let j = 0; j < whorls; j++) {
        // one tier of boughs, all from the same place on the trunk; the next begins where these let the light in again
        const t = 1 - (1 - (j + 0.3) / whorls) ** 1.3, y = y0 + t * H, n = Math.max(3, Math.round((c.boughs - 3 * t) * {near: 1, middle: 0.72, far: 0.6, file: 0.62}[o.detail])), turn = j * 1.1 + r(), reach = at(t) * around(r, 1, 0.07);
        for (let i = 0; i < n; i++) {
            // below they go down, in the middle straight out, at the top they still strive upwards
            const a = turn + (i / n) * 6.2832 + (r() - 0.5) * 0.3, l = reach * around(r, 0.97, 0.09), out: V3 = [Math.cos(a), 0, Math.sin(a)], rise = -c.droop + t * (0.55 + c.droop) + (r() - 0.5) * 0.12, foot: V3 = [0, y + Math.max(0, -rise) * l * 0.4 + (r() - 0.5) * gap * 0.35, 0];
            const way = norm3([out[0], rise, out[2]]), hue = own + (r() - 0.5) * 0.5 + t * 0.15, w = Math.max(l * fan, gap * 0.9), soft = norm3([out[0] * 0.8, 0.7, out[2] * 0.8]), light = 0.76 + 0.2 * t + (r() - 0.5) * 0.2;
            const side: V3 = [-out[2], 0, out[0]];
            if (o.detail === 'far') {
                // from afar only what stands upright is seen
                leaves.card(c.cell, add(add(foot, way, l * 0.5), [0, 1, 0], gap * 0.35), norm3([out[0] * 0.3, -1, out[2] * 0.3]), side, Math.max(gap * 1.7, l * 0.6), l * 1.1, soft, {light: light * 0.92, hue});
                continue;
            }
            // the tip of a hanging bough turns up again
            leaves.card(c.cell, foot, way, [0, 1, 0], l * Math.hypot(1, rise), w, soft, {light, hue}, near ? -0.16 * Math.max(0, -rise) : 0);
            // seen from the side a bough is a comb: its twigs hang down from it. One such comb lies along it, one across, for those who stand in front of it
            const low = Math.max(l * (c.hang ?? 0.3), gap * 0.75) * {near: 1, middle: 1.2, file: 1.2}[o.detail];
            leaves.card(c.cell, add(foot, way, l * 0.55), norm3([out[0] * 0.35, -1, out[2] * 0.35]), side, low, l * 0.86, norm3([out[0] * 0.9, 0.35, out[2] * 0.9]), {light: light * 0.78, hue: hue - 0.1});
            if (near || i % 2 === 0) leaves.card(c.cell, add(foot, way, l * (0.5 + 0.25 * r())), norm3([out[0] * 0.45, -1, out[2] * 0.45]), out, low * 1.1, l * 0.72, norm3([out[0], 0.4, out[2]]), {light: light * 0.86, hue});
            if (o.detail === 'file') continue;
            const m = l * (0.34 + 0.16 * r());
            for (const k of near ? [-1, 1] : [r() < 0.5 ? -1 : 1]) leaves.card(c.cell, add(foot, way, m), norm3(add(add(way, side, k * 0.62), [0, 1, 0], -0.34 * Math.max(0, c.droop - t * 0.3))), norm3([out[0] * 0.35 + side[0] * k * 0.3, 0.9, out[2] * 0.35 + side[2] * k * 0.3]), l * 0.58, w * 0.7, soft, {light: light * 1.1, hue: hue + 0.25}, 0);
        }
    }
    // the leading shoot
    for (const a of [0, 1.57]) leaves.card(c.cell, [0, o.h - H * 0.085, 0], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], H * 0.085, H * 0.045, [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], {light: 1, hue: own + 0.3});
    return g;
}

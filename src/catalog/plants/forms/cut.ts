// Trees and shrubs that are cut to a shape, and those that grow as if they were.
import type {V3} from '../../../geom/mesh.ts';
import type {FormChoice} from '../form.ts';
import type {ShapeId, Species} from '../species.ts';
import type {Cell} from '../atlas.ts';
import {ball, band, box, cone, skin, type Solid} from './clipped.ts';
import {budget, crown, empty, flowers, type CrownSize, type Grown} from './crown.ts';
import {add, norm3At, random} from './leaves.ts';

const cellOf = (c: FormChoice): Cell => { const {habit: h} = c.species; return 'crown' in h ? h.crown.cell : 'conifer' in h ? h.conifer.cell : 'skin' in h ? h.skin.cell : 'ovate'; };
/** What shears leave is short: single twigs and no boughs. */
const SHORT: Partial<Record<Cell, Cell>> = {bough: 'ovate', boughmaple: 'maple', boughround: 'round', firbough: 'flat', sprucebough: 'spruce'};
export const cutCell = (s: Species): Cell => { const c = cellOf({species: s} as FormChoice); return SHORT[c] ?? c; };

/** What shears make of a shrub. */
function cutTo(as: ShapeId, h: number, R: number, r: () => number): {solids: Solid[]; stem?: true; arms?: V3[]; band?: {along: (t: number) => {at: V3; r: number}; flat: number}} | null {
    switch (as) {
        // it sits on the ground like something heavy: a ball that only touches it seems to hover
        case 'globe': { const sits = 0.84, v = h / (1 + sits); return {solids: [{rings: ball(R * 0.95, v * sits, v / (R * 0.95), -sits)}]}; }
        case 'dome': return {solids: [{rings: ball(R * 0.95, 0, (h * 0.97) / (R * 0.95), 0)}]};
        case 'cone': return {solids: [{rings: cone(R * 0.95, 0, h * 0.98)}]};
        case 'cube': return {solids: [{rings: [[R * 0.95, 0], ...box(R * 1.9, 0.001, h * 0.98).slice(1)], square: true}]};
        case 'pillar': return {solids: [{rings: [[R * 0.9, 0], [R * 0.95, h * 0.04], [R * 0.95, h * 0.94], [R * 0.86, h * 0.98], [0, h * 0.985]]}]};
        case 'spiral': {
            // one thick band that winds up around the stem and gets narrower
            const turns = 3.3, along = (t: number): {at: V3; r: number} => { const a = t * turns * 6.2832, k = (1 - t) * 0.44 * R; return {at: [Math.cos(a) * k, h * (0.045 + 0.89 * t), Math.sin(a) * k], r: R * (0.54 - 0.34 * t)}; }, flat = Math.min(1, (h * 0.1) / (R * 0.44));
            return {stem: true, band: {along, flat}, solids: Array.from({length: 22}, (_, i) => { const {at, r} = along(0.025 + 0.95 * i / 21), size = r * (i === 0 || i === 21 ? 0.6 : 0.96); return {rings: ball(size, at[1], flat), at: [at[0], 0, at[2]] as V3}; })};
        }
        case 'clouds': {
            const turn = r() * 6.28, n = 7, pads = Array.from({length: n}, (_, i) => { const t = i / (n - 1), a = turn + i * 2.39996, k = i === n - 1 ? 0 : R * (0.62 - 0.22 * t); return {at: [Math.cos(a) * k, 0, Math.sin(a) * k] as V3, y: h * (0.24 + 0.66 * t), size: R * (0.5 - 0.1 * t)}; });
            return {stem: true, arms: pads.slice(0, -1).map(p => [p.at[0], p.y - p.size * 0.2, p.at[2]]), solids: pads.map(p => ({rings: ball(p.size, p.y, Math.min(0.62, (h * 0.1) / p.size)), at: p.at}))};
        }
        default: return null;
    }
}
/** Null: it is not cut. */
export function clipped(c: FormChoice, as: ShapeId, o: CrownSize): Grown | null {
    const {habit} = c.species, r = random(o.seed * 71 + 5), {h, w} = o, R = w / 2, y0 = h * c.trunk, b = budget(o), sides = [4, 5, 8][b.wood]!, needles = c.species.type === 'garden-conifer';
    const stem = (g: Grown, top: number, thick = 0.02 * h): void => {
        g.wood.trunk([[0, -0.01 * h, 0], [(r() - 0.5) * thick, top * 0.4, (r() - 0.5) * thick], [0, top, 0]], thick, thick * 0.72, sides, b.wood);
    };
    const dress = (g: Grown, solids: Solid[], more: Partial<Parameters<typeof skin>[2]> = {}): void => skin(g.leaves, solids, {cell: cellOf(c), seed: o.seed, detail: o.detail, few: o.few, cards: o.cards * (0.45 + 0.68 * o.density), needles, ...more});
    const figure = cutTo(as, h, R, r);
    if (figure) {
        const g = empty(o.seed, o.detail);
        if (figure.stem && b.wood) stem(g, h * 0.94, 0.012 * h);
        for (const e of b.wood ? figure.arms ?? [] : []) g.wood.limb([[0, e[1] * 0.45, 0], [e[0] * 0.6, e[1] * 0.72, e[2] * 0.6], e], 0.016 * h, 0.008 * h, sides);
        // what winds or stands on arms has its dark body first, with few faces: there is much of it
        const light = needles ? 0.74 : o.detail === 'near' ? 0.58 : 0.68, [steps, seg] = ({near: [44, 8], middle: [22, 5], far: [6, 3], file: [20, 4]} as const)[o.detail];
        if (figure.band) band(g.leaves, Array.from({length: steps + 1}, (_, i) => { const p = figure.band!.along(i / steps); return {at: p.at, r: p.r * 0.95}; }), figure.band.flat, {seg, needles, light});
        else if (figure.stem && o.detail !== 'far') for (const s of figure.solids) {
            const rows = {near: 6, middle: 2, far: 1, file: 2}[o.detail], rings = s.rings, top = rings.at(-1)![1], low = rings[0]![1], wide = Math.max(...rings.map(x => x[0]));
            band(g.leaves, Array.from({length: rows + 2}, (_, i) => { const t = (i / (rows + 1)) * 2 - 1; return {at: [s.at![0] + t * wide * 0.9, (top + low) / 2, s.at![2]] as V3, r: wide * 0.89 * Math.sqrt(Math.max(0.02, 1 - t * t))}; }), (top - low) / 2 / wide, {seg: {near: 9, middle: 4, far: 4, file: 4}[o.detail], needles, light: light * 1.12, grain: 0.45});
        }
        dress(g, figure.solids, {cell: cutCell(c.species), loose: 0.05, dark: 0.25, trim: needles ? 0.74 : o.detail === 'near' ? 0.58 : 0.68, cards: o.cards * 1.1, hollow: !!figure.stem, cover: figure.stem ? 1.7 : 1.35});
        return g;
    }
    if ('skin' in habit && as === 'usual') {
        const s = habit.skin, g = empty(o.seed, o.detail);
        if (s.body === 'mat') {
            // boughs that lie on the ground, in all directions and over each other
            const n = Math.round(o.cards * 0.7 * b.cards), L = R * 0.5 * Math.min(2, b.grow ** 0.6);
            for (let i = 0; i < n; i++) {
                const a = r() * 6.2832, d = Math.sqrt(r()) * (R - L * 0.6) * (1 + 0.12 * Math.sin(a * 3 + o.seed)), out: V3 = [Math.cos(a), 0, Math.sin(a)], up = h * (0.28 + 0.6 * (1 - (d / R) ** 2) * r()), turn = a + (r() - 0.5) * 1.5;
                g.leaves.card(s.cell, [out[0] * d, up, out[2] * d], [Math.cos(turn), 0.1 + 0.35 * r(), Math.sin(turn)], [0, 1, 0], L, L * 0.8, norm3At(out[0] * 0.35, 1, out[2] * 0.35), {light: 0.6 + 0.45 * r() * (up / h) + 0.2 * (up / h), hue: (r() - 0.5) * 0.8}, 0.12);
            }
            dress(g, [{rings: [[R * 0.8, 0.01 * h], [R * 0.66, h * 0.3], [R * 0.3, h * 0.5], [0, h * 0.55]]}], {cards: o.cards * 0.3, loose: 0.8});
            return g;
        }
        const body: Solid = {rings: s.body === 'cone' ? cone(R * 0.93, 0.015 * h, h * 0.985) : s.body === 'column' ? [[R * 0.6, 0.01 * h], [R * 0.86, h * 0.12], [R * 0.92, h * 0.34], [R * 0.85, h * 0.6], [R * 0.58, h * 0.82], [R * 0.25, h * 0.95], [0, h]] : ball(R * 0.95, h / 2, h / w)};
        stem(g, h * 0.3, 0.014 * h);
        dress(g, [body], {...s, dark: 0.3, cards: o.cards * 1.05});
        return g;
    }
    // what has no crown of boughs is raised on a trunk as a ball
    switch ('skin' in habit && as === 'high' ? 'ball' : as) {
        case 'ball': {
            // no ball of clay: tufts close together, each shoot ends where it wants
            const own = 'crown' in habit ? habit.crown : null;
            return crown({...own, outline: [0.48, 2.1, 2.1], cell: cellOf(c), from: c.trunk, tufts: 74, tuft: 0.3, flat: 0.95, rough: 0.035, cover: 1.25, up: 0.2, rise: 0.9, stems: 1, trunk: 0.02, airy: false, leader: false, twig: own?.twig ?? 0.9, full: 0.74, hang: undefined}, o);
        }
        case 'roof': {
            const g = empty(o.seed, o.detail), t = Math.min(h - y0, w * 0.17), base = h - t;
            stem(g, base + t * 0.3, 0.024 * h);
            for (let i = 0; i < 8 && b.wood; i++) { const a = i * 0.7854, k = i % 2 ? 0.94 : 0.68; g.wood.limb([[0, base - t * 0.55, 0], [Math.cos(a) * R * 0.35, base + t * 0.08, Math.sin(a) * R * 0.35], [Math.cos(a) * R * k * 0.95, base + t * 0.3, Math.sin(a) * R * k * 0.95]], 0.009 * h, 0.004 * h, 4); }
            dress(g, [{rings: box(w * 0.69, base + t * 0.12, h * 0.985, -w * 0.01), square: true}], {loose: 0.55, cover: 1.15, hollow: o.detail === 'near', dark: 0.3});
            return g;
        }
        case 'box': {
            const g = empty(o.seed, o.detail);
            stem(g, y0 + (h - y0) * 0.3, 0.018 * h);
            dress(g, [{rings: [[0, y0], ...box(w * 0.67, y0 + 0.001, h * 0.985)], square: true}], {loose: 0.35});
            return g;
        }
        case 'espalier': {
            // arms one above the other on both sides, as against a wall
            const g = empty(o.seed, o.detail), tiers = Math.max(3, Math.min(6, Math.round((h - y0) / 0.42))), t = 0.012 * h, solids: Solid[] = [];
            stem(g, h * 0.97, 0.014 * h);
            for (let i = 0; i < tiers; i++) {
                const y = y0 + ((h - y0) * (i + 0.45)) / tiers, half = (h - y0) / tiers * 0.3;
                if (b.wood) for (const k of [-1, 1]) g.wood.limb([[0, y - half * 0.6, 0], [k * R * 0.12, y, 0], [k * R * 0.97, y + half * 0.2, 0]], t * 0.7, t * 0.35, b.wood ? 5 : 3);
                solids.push(...[-0.72, -0.24, 0.24, 0.72].map((x): Solid => ({rings: ball(R * 0.25, y + half * 0.2, (half * 1.15) / (R * 0.25)), at: [x * R, 0, 0], deep: 0.45})));
            }
            dress(g, solids, {loose: 0.9, hollow: true, cards: o.cards * 0.6, cover: 0.9});
            if (o.fruit && 'crown' in habit && habit.crown.fruit) for (let i = 0; i < tiers * {near: 5, middle: 2, far: 0, file: 1}[o.detail] * (o.few ?? 1); i++) { const s = solids[Math.floor(r() * solids.length)]!; g.fruit.fruit([s.at![0] + (r() - 0.5) * R * 0.4, s.rings[4]![1] - 0.05 + (r() - 0.5) * 0.1, R * 0.09 * (r() < 0.5 ? -1 : 1)], Math.max(0.035, habit.crown.fruit.size / 2), {light: 0.9, hue: (r() - 0.5) * 0.8}); }
            if (o.bloom && 'crown' in habit && habit.crown.bloom) flowers(g.blossom, {...habit.crown.bloom, count: habit.crown.bloom.count * 0.6}, solids.map(s => ({at: [s.at![0], s.rings[4]![1], 0] as V3, r: R * 0.2})), {...o, R, H: h - y0, y0, flat: 0.5});
            return g;
        }
        case 'pollard': {
            // thick fists, and from each a tuft of straight shoots every year
            const g = empty(o.seed, o.detail), n = 6, fists: V3[] = [[0, y0 * 1.04, 0]];
            stem(g, y0, 0.034 * h);
            for (let i = 0; i < (b.wood ? n : 0); i++) { const a = (i / n) * 6.2832 + r() * 0.5, e: V3 = [Math.cos(a) * R * 0.42, y0 * (1.06 + 0.12 * r()), Math.sin(a) * R * 0.42]; g.wood.limb([[0, y0 * 0.93, 0], [e[0] * 0.55, y0 * 0.99, e[2] * 0.55], e, add(e, [0, 0.03 * h, 0])], 0.02 * h, 0.02 * h, Math.max(4, sides - 2)); fists.push(e); }
            const count = Math.round(o.cards * 0.5 * b.cards), L = (h - y0) * 0.5 * Math.min(1.7, b.grow ** 0.4), own = (r() - 0.5) * 0.4;
            for (let i = 0; i < count; i++) {
                const f = fists[i % fists.length]!, a = r() * 6.2832, lean = 0.15 + 0.55 * r() ** 0.8, way = norm3At(Math.cos(a) * lean + f[0] / R * 0.5, 1, Math.sin(a) * lean + f[2] / R * 0.5), k = r() * ((h - y0) - L) * 1.05, at = add(f, way, k);
                g.leaves.card(cellOf(c), at, way, [Math.cos(a * 3), 0, Math.sin(a * 3)], L, L * 0.75, norm3At(way[0], 0.5, way[2]), {light: 0.5 + 0.35 * (k / (h - y0)) + 0.3 * r(), hue: own + (r() - 0.5) * 0.8});
                if (b.wood === 2 && i % 9 === 0) g.wood.limb([f, add(f, way, (h - y0) * 0.9)], 0.005 * h, 0.002 * h, 3);
            }
            return g;
        }
        default: return null;
    }
}

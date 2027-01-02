// A plant as it is drawn: of a species and a way to grow, at a size of its own kind and brought to the one asked for. Forms are shared: of every
// choice there are four individuals, each in four details.
import type {MeshData} from '../../geom/mesh.ts';
import {clipped, cutCell} from './forms/cut.ts';
import {conifer} from './forms/conifer.ts';
import {crown, type CrownSize, type Grown} from './forms/crown.ts';
import type {Detail} from './forms/leaves.ts';
import type {ItemSize} from '../types.ts';
import {climb, type ClimbOn} from './forms/climb.ts';
import {hedge, type HedgeCut, type HedgePiece} from './forms/hedge.ts';
import {herb} from './forms/herb.ts';
import {isCut, type ShapeId, type Species} from './species.ts';

export type {Detail};
/** so many individuals of a form */
export const VARIANTS = 4;
export const SLOTS = ['trunk', 'leaves', 'blossom', 'fruit'] as const;
export type PlantSlot = (typeof SLOTS)[number];
export interface FormPart { slot: PlantSlot; mesh: MeshData; /** cut out of the sheet (atlas.ts) */ sheet: boolean }
/** All that makes a form; its size is not among it. */
export interface FormChoice { species: Species; shape: ShapeId; /** trunk without boughs ÷ height */ trunk: number; density: number; bloom: boolean; fruit: boolean; young: boolean; variant: number;
    /** of what is cut to a figure or a hedge, and of a climber: the size it is grown at, for they come in every proportion */ box?: ItemSize; hedge?: Pick<HedgePiece, 'cut' | 'ends'> }

const LEAVES: Record<Species['type'], number> = {'garden-tree': 1250, 'garden-conifer': 1250, 'garden-shrub': 620, 'garden-perennial': 120, 'garden-climber': 500};
/** Is a plant of this height still a young one? */
export const isYoung = (s: Species, h: number): boolean => h < s.grown[0] * 0.42;
const steps = (v: number, by: number): number => Math.round(v / by) * by;

/** How high the trunk is before the first boughs, in metres, for a plant `h` high. */
export function trunkOf(s: Species, shape: ShapeId, h: number, typed = 0): number {
    if (typed > 0) return Math.min(typed, h * 0.85);
    const own = 'crown' in s.habit ? s.habit.crown.from : 'conifer' in s.habit ? s.habit.conifer.from : 0, as = shape === 'usual' ? s.usually ?? 'usual' : shape;
    if (s.type !== 'garden-tree' && shape === 'usual') return own * h;
    const high = Math.max(Math.min(1.9, h * 0.6), own * h);
    switch (as) {
        case 'half': return Math.min(1.2, h * 0.5);
        case 'multi': return own * 0.4 * h;
        case 'bush': return 0.03 * h;
        case 'roof': case 'box': return Math.min(2.3, h * 0.66);
        case 'espalier': return Math.min(0.5, h * 0.25);
        case 'pollard': return Math.min(2.2, h * 0.55);
        default: return high;
    }
}
/** Sizes of a figure, each a quarter more than the one before: so near to every size that a stretched one has leaves of the right shape. */
const stepped = (v: number): number => 1.25 ** Math.round(Math.log(Math.max(0.05, v)) / Math.log(1.25));
/** What is cut has the leaves of its species, but no whole boughs of it. */
const boxed = (shape: ShapeId, s: Species, size: ItemSize | undefined): {box?: ItemSize} => (size && (isCut(shape) || s.type === 'garden-climber') ? {box: {w: stepped(size.w), h: stepped(size.h), d: stepped(size.d)}} : {});
export function choiceOf(s: Species, h: number, p: {shape?: unknown; trunk?: unknown; density?: unknown; bloom?: unknown; fruit?: unknown; seed?: unknown}, size?: ItemSize): FormChoice {
    const shape = (p.shape as ShapeId | undefined) ?? (s.type === 'garden-climber' ? 'wall' : 'usual'), bloom = p.bloom === true && Boolean(s.bloom);
    return {
        species: s, shape, trunk: Math.min(0.8, steps(trunkOf(s, shape, h, Number(p.trunk ?? 0)) / h, 0.05)), density: steps(Math.max(0.3, Math.min(1, Number(p.density ?? 0.8))), 0.2),
        bloom, fruit: !bloom && p.fruit !== false && Boolean(s.fruit), young: isYoung(s, h), variant: Math.max(0, Math.round(Number(p.seed ?? 1)) - 1) % VARIANTS,
        ...boxed(shape, s, size),
    };
}
/** A piece of a hedge, `l` long, `h` high and `t` thick. */
export const hedgeChoice = (s: Species, cut: HedgeCut, {h, t}: {h: number; t: number}, ends: boolean, variant: number): FormChoice =>
    ({species: s, shape: 'usual', trunk: 0, density: 0.8, bloom: false, fruit: false, young: false, variant: variant % VARIANTS, box: {w: cut === 'waves' ? 2 : 1, h: stepped(h), d: stepped(t)}, hedge: {cut, ends}});
export const formKey = (c: FormChoice): string => [c.species.id, c.shape, c.trunk.toFixed(2), c.density.toFixed(1), c.bloom ? 'b' : '', c.fruit ? 'f' : '', c.young ? 'y' : '', c.variant, ...(c.box ? [c.box.w, c.box.h, c.box.d].map(v => v.toFixed(2)) : []), ...(c.hedge ? [c.hedge.cut, c.hedge.ends ? 'e' : ''] : [])].join('|');

/** The size a form is grown at; at another one it is stretched. */
export const standardSize = (c: FormChoice): ItemSize => { if (c.box) return c.box; const [h, w] = c.young ? c.species.planted : c.species.grown; return {w, d: w, h}; };
/** Triangles a form may have: trees and shrubs near by, across the garden, from afar, and in a file. */
export const MOST: Record<'large' | 'shrub' | 'small', Record<Detail, number>> = {
    large: {near: 3500, middle: 900, far: 120, file: 600}, shrub: {near: 1600, middle: 400, far: 90, file: 460}, small: {near: 400, middle: 120, far: 24, file: 60},
};
export const mostOf = (s: Species, d: Detail): number => MOST[s.type === 'garden-tree' || s.type === 'garden-conifer' ? 'large' : s.type === 'garden-perennial' ? 'small' : 'shrub'][d];
/** Of a metre of hedge. */
export const MOST_HEDGE: Record<Detail, number> = {near: 900, middle: 250, far: 24, file: 120};
export const mostFor = (c: FormChoice, d: Detail): number => (c.hedge ? Math.round(MOST_HEDGE[d] * c.box!.w) : mostOf(c.species, d));
/** What has more than that grows once more with fewer and larger leaves. */
function grow(c: FormChoice, detail: Detail): Grown {
    const most = mostFor(c, detail);
    let few = 1, g = attempt(c, detail, few);
    for (let i = 0; i < 6; i++) {
        const leaves = g.leaves.triangles + g.blossom.triangles + g.fruit.triangles, wood = g.wood.mesh.triangleCount;
        if (leaves + wood <= most) break;
        few *= Math.min(0.94, Math.max(0.4, (most * 0.97 - wood) / leaves));
        g = attempt(c, detail, few);
    }
    return g;
}
function attempt(c: FormChoice, detail: Detail, few: number): Grown {
    const {species: s} = c, {h, w, d} = standardSize(c), o: CrownSize = {h, w, seed: c.variant * 101 + [...s.id].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 9973, 7), detail, few, most: mostFor(c, detail), cards: LEAVES[s.type] * (c.young ? 0.5 : 1), density: c.density, bloom: c.bloom, fruit: c.fruit, young: c.young};
    if (c.hedge) return hedge({...c.hedge, l: w, h, t: d}, cutCell(s), {seed: o.seed, detail, few, needles: s.type === 'garden-conifer', density: c.density});
    if ('herb' in s.habit) return herb(s.habit.herb, o);
    if ('climb' in s.habit) return climb(s.habit.climb, c.shape === 'usual' ? 'wall' : c.shape as ClimbOn, {...o, d});
    const as = c.shape === 'usual' ? s.usually ?? 'usual' : c.shape, cut = clipped(c, as, o);
    if (cut) return cut;
    if ('conifer' in s.habit) return conifer({...s.habit.conifer, from: Math.max(c.trunk, 0.02)}, o);
    if ('crown' in s.habit) {
        const own = s.habit.crown, shrubby = (own.stems ?? 1) > 1;
        const stems = as === 'multi' ? Math.max(3, Math.min(5, own.stems ?? 4)) : as === 'bush' ? Math.max(6, own.stems ?? 7) : as === 'high' || as === 'half' ? 1 : own.stems ?? 1;
        return crown({...own, from: c.trunk, stems, ...(stems > 1 && !shrubby ? {apart: 0.5, outline: as === 'bush' ? [0.45, 2.2, 1.8] as const : own.outline} : {}), ...(stems === 1 && shrubby ? {trunk: 0.02} : {})}, o);
    }
    throw new Error(`${s.id}: no way to grow`);
}

/** Cut with straight sides: it has a front, and fills its width and depth each by itself. */
export const isSquared = (s: Species, shape: ShapeId): boolean => ['roof', 'box', 'espalier', 'cube', 'wall', 'trellis', 'arch'].includes(shape === 'usual' ? s.usually ?? 'usual' : shape);
/** Brings all parts into a box of 1 × 1 × 1: on the ground, the trunk in the middle, nothing further from it than half, whichever way it is turned. */
function fitted(g: Grown, squared: boolean): FormPart[] {
    const all = ([['trunk', g.wood.mesh.empty ? null : g.wood.mesh.build()], ['leaves', g.leaves.empty ? null : g.leaves.build()], ['blossom', g.blossom.empty ? null : g.blossom.build()], ['fruit', g.fruit.empty ? null : g.fruit.build()]] as const).flatMap(([slot, mesh]) => (mesh ? [{slot, mesh, sheet: slot !== 'trunk'}] : []));
    let top = 0, out = 0, deep = 0;
    for (const {mesh: {positions: p}} of all) for (let i = 0; i < p.length; i += 3) { top = Math.max(top, p[i + 1]!); if (squared) { out = Math.max(out, Math.abs(p[i]!)); deep = Math.max(deep, Math.abs(p[i + 2]!)); } else deep = out = Math.max(out, Math.hypot(p[i]!, p[i + 2]!)); }
    const ky = 1 / top, k = 0.5 / out, kz = 0.5 / deep;
    for (const {mesh: m} of all) for (let i = 0; i < m.positions.length; i += 3) {
        m.positions[i]! *= k;
        m.positions[i + 1] = Math.max(0, m.positions[i + 1]! * ky);
        m.positions[i + 2]! *= kz;
    }
    return all;
}

/** Twigs at the end of a hedge stand out so far, in metres. */
export const HEDGE_END = 0.04;
/** A piece of a hedge into that box. What stands out is cut off and nothing is stretched: the bodies of two pieces have to meet. Only at their ends twigs reach into the next piece. */
function pieced(g: Grown, {w: long, h, d}: ItemSize, ends: boolean): FormPart[] {
    const mesh = g.leaves.build(), p = mesh.positions, out = ends ? 0.5 + HEDGE_END / long : Infinity;
    for (let i = 0; i < p.length; i += 3) {
        // where the hedge ends its twigs are as short as on its faces
        p[i] = Math.max(-out, Math.min(out, p[i]! / long));
        p[i + 1] = Math.min(1, p[i + 1]! / h);
        p[i + 2] = Math.max(-0.5, Math.min(0.5, p[i + 2]! / d));
    }
    return [{slot: 'leaves', mesh, sheet: true}];
}
const known = new Map<string, FormPart[]>(), KEPT = 400;
/** A form in a box of 1 × 1 × 1; normals are those of the box as it stands in the garden. */
export function plantForm(c: FormChoice, detail: Detail): readonly FormPart[] {
    const key = `${formKey(c)}|${detail}`, there = known.get(key);
    if (there) {
        known.delete(key);
        known.set(key, there);
        return there;
    }
    const made = c.hedge ? pieced(grow(c, detail), c.box!, c.hedge.ends) : fitted(grow(c, detail), isSquared(c.species, c.shape));
    known.set(key, made);
    if (known.size > KEPT) known.delete(known.keys().next().value!);
    return made;
}
/** A form at a size, as a mesh of its own. */
export function sized(m: MeshData, {w, d, h}: ItemSize): MeshData {
    const positions = m.positions.slice();
    for (let i = 0; i < positions.length; i += 3) { positions[i]! *= w; positions[i + 1]! *= h; positions[i + 2]! *= d; }
    return {...m, positions};
}

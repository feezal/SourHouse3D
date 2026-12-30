// The front of a dormer as a wall one sets windows into: what is pointed at there, and what one pulls at on a window that is in it.
import {type DormerFace, dormerFace, dormerWindows, freeSpans, windowBox} from '../geom/dormer-windows.ts';
import {DORMER_WALL} from '../geom/roof.ts';
import {openingSpecs} from '../geom/openings.ts';
import {add, cross, dot, mul, r4, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {windowInDormer} from '../model/doc.ts';
import {changeWindow, placeWindow} from '../model/commands/index.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {endNames, say} from './base.ts';
import type {Context, Drag} from './drags.ts';
import {rowMarks} from './opening.ts';
import {riseOf} from './shape.ts';
import {angleOf, snapValue, type Mark, type Word} from './snap.ts';
import type {HudField, OverlayShape, PlanPointer} from './types.ts';

/** what is hit of a dormer when it is not its roof */
const WALLS = new Set(['cheeks', 'inside']);
const onFace = (f: DormerFace, at: number): Pt => add(f.mid, mul(f.right, at));

/** How far to the right of the middle of a front the pointer is: in 3D where its ray meets the front, also beside it. */
export function alongFront(e: PlanPointer, f: DormerFace): number {
    if (e.view === '3d' && e.ray) {
        const {origin: o, dir: d} = e.ray, den = d[0] * f.out.x + d[2] * f.out.y, k = ((f.mid.x - o[0]) * f.out.x + (f.mid.y - o[2]) * f.out.y) / den;
        if (Math.abs(den) > 0.02 && k > 0) return dot(sub({x: o[0] + d[0] * k, y: o[2] + d[2] * k}, f.mid), f.right);
    }
    return dot(sub(e.p, f.mid), f.right);
}

/** The dormer whose front the pointer is on: in 3D the front itself or a window in it, on the plan its line. `reach`: metres around that line; `than`: something else is as near as this. */
export function frontUnder(doc: HomeDoc, levelId: Id, e: PlanPointer, reach: number, than = Infinity): {face: DormerFace; at: number} | null {
    if (e.view === '3d') {
        const id = e.hit?.kind === 'dormer' && WALLS.has(e.hit.part ?? '') ? e.hit.id : e.hit?.kind === 'dormerWindow' ? e.hit.id.slice(0, e.hit.id.lastIndexOf(':')) : null, face = id && e.world ? dormerFace(doc, id) : null;
        if (!face || !e.world) return null;
        // cheeks and front are one piece: only what lies in the front counts, with a shutter box before it
        const v = sub({x: e.world[0], y: e.world[2]}, face.mid), deep = dot(v, face.out), at = dot(v, face.right);
        return deep > -DORMER_WALL - 0.1 && deep < 0.35 && Math.abs(at) < face.dormer.width / 2 - 1e-3 ? {face, at} : null;
    }
    let best: {face: DormerFace; at: number} | null = null, near = Math.min(reach, than);
    for (const d of Object.values(doc.dormers)) {
        if (d.hidden || doc.roofs[d.roofId]?.levelId !== levelId || doc.roofs[d.roofId]?.hidden) continue;
        const face = dormerFace(doc, d.id);
        if (!face) continue;
        const v = sub(e.p, face.mid), away = Math.abs(dot(v, face.out) + DORMER_WALL / 2), at = dot(v, face.right);
        if (Math.abs(at) > d.width / 2 || away > near) continue;
        near = away;
        best = {face, at};
    }
    return best;
}

/** Where a window likes to sit in a front, as in a wall. `skip`: the index of the one that is moved. */
export function frontMarks(f: DormerFace, width: number, sill: number, height: number, below: readonly Pt[], skip = -1): Mark[] {
    const h = f.dormer.width / 2, others = f.places.flatMap(({built: b}, i) => (b && i !== skip && b.sill < sill + height && sill < b.sill + b.height ? [[b.at - b.width / 2, b.at + b.width / 2] as const] : []));
    const marks = rowMarks([-h, h], width, others).filter(m => m.word !== 'corner');
    for (const q of below) if (Math.abs(cross(f.right, sub(q, f.mid))) < 1) marks.push({at: dot(sub(q, f.mid), f.right), word: 'window', rank: 1, from: q});
    const most = f.half - width / 2;
    // no stronger than the others: a front is so narrow that the corners would catch everything
    marks.push({at: -most, word: 'corner', rank: 1}, {at: most, word: 'corner', rank: 1});
    return marks.filter(m => Math.abs(m.at) <= most + 1e-6);
}

/** The ways to the corners of the front, as fields and as lines. */
export function frontFields(f: DormerFace, at: number, width: number, e: PlanPointer | null, typed: {left?: number; right?: number}): HudField[] {
    const h = f.dormer.width / 2, names = endNames(f.right, e);
    const one = {id: 'left', label: t('hud.inside', {end: names.start}), value: at - width / 2 + h, unit: 'm' as const, fixed: typed.left !== undefined};
    const two = {id: 'right', label: t('hud.inside', {end: names.end}), value: h - at - width / 2, unit: 'm' as const, fixed: typed.right !== undefined};
    return names.first ? [one, two] : [two, one];
}
export function frontWays(f: DormerFace, at: number, width: number, sill: number): OverlayShape[] {
    const h = f.dormer.width / 2;
    return ([[-h, at - width / 2], [at + width / 2, h]] as const).flatMap(([a, b]) => (b - a > 0.02 ? [{type: 'dimension' as const, a: onFace(f, a), b: onFace(f, b), offset: -0.35, style: 'measure' as const, elevation: sill}] : []));
}
/** The plan shows a dormer from above: its windows are drawn while one works on it. */
export const frontWindows = (f: DormerFace, up: number): OverlayShape[] => f.places.flatMap(({built: b}) =>
    (b ? [{type: 'line' as const, points: windowBox(f, b), closed: true, style: 'accent' as const, width: 1, view: '2d' as const, elevation: up}] : []));

const here = (doc: HomeDoc, id: Id) => {
    const x = windowInDormer(doc, id), face = x && dormerFace(doc, x.dormer.id), built = face?.places[x!.index]?.built;
    return x && face && built ? {...x, face, built} : null;
};

export function frontWindowHandles(doc: HomeDoc, id: Id): OverlayShape[] {
    const x = here(doc, id);
    if (!x) return [];
    const {face, built: b} = x, angle = angleOf(face.right), middle = b.sill + b.height / 2, p = onFace(face, b.at);
    return [
        ...([1, -1] as const).map((s): OverlayShape => ({type: 'handle', id: `size:${s > 0 ? '+' : '-'}`, p: onFace(face, b.at + s * b.width / 2), shape: 'edge', angle: angle + 90, elevation: middle, style: 'accent', title: t('drag.size')})),
        {type: 'handle', id: 'sill', p, shape: 'height', style: 'accent', view: '3d', elevation: b.sill, title: t('drag.size')},
        {type: 'handle', id: 'head', p, shape: 'height', style: 'accent', view: '3d', elevation: b.sill + b.height, title: t('drag.size')},
    ];
}
export function frontWindowBody(doc: HomeDoc, id: Id): {outline: Pt[]; elevation: number; height: number} | null {
    const x = here(doc, id);
    return x && {outline: windowBox(x.face, x.built), elevation: x.built.sill, height: x.built.height};
}

/** Along the front, up to the next window or the cheek. */
export function dragFrontWindow(ctx: Context, start: PlanPointer, id: Id, below: readonly Pt[]): Drag | null {
    const x = here(ctx.doc, id);
    if (!x) return null;
    const {face, built: b, index} = x, first = alongFront(start, face), {width} = b, marks = frontMarks(face, width, b.sill, b.height, below, index);
    const gaps = freeSpans(face, b.sill, b.sill + b.height, index).filter(([p, q]) => q - p >= width - 1e-6);
    /** the nearest place where it fits */
    const fit = (v: number): number | null => gaps.map(([p, q]) => Math.max(p + width / 2, Math.min(q - width / 2, v))).toSorted((p, q) => Math.abs(p - v) - Math.abs(q - v))[0] ?? null;
    let at = b.at, held: string | null = null, word: Word | null = null, from: Pt | null = null, last = start, typed: {left?: number; right?: number} = {};
    return {
        label: t('drag.move'),
        move(e) {
            last = e;
            const h = face.dormer.width / 2, v = b.at + alongFront(e, face) - first, s = snapValue(v, marks, {...ctx.options(e), held, origin: v < 0 ? width / 2 - h : h - width / 2}), to = fit(s.v);
            if (to === null) return;
            at = to;
            held = s.key;
            word = Math.abs(to - s.v) < 1e-6 ? s.word : null;
            from = word ? s.mark?.from ?? null : null;
            typed = {};
        },
        recipe: d => placeWindow(d, id, at),
        fields: () => frontFields(face, at, width, last, typed),
        set(which, v) {
            const h = face.dormer.width / 2;
            typed = {[which]: v};
            at = fit(which === 'left' ? v - h + width / 2 : h - v - width / 2) ?? at;
            word = null;
        },
        guides: () => [...frontWays(face, at, width, b.sill), ...(from ? [{type: 'line' as const, points: [from, onFace(face, at)], dash: true, style: 'guide' as const}] : [])],
        note: () => say(word),
    };
}

/** One side: the other one stays. */
export function sizeFrontWindow(ctx: Context, start: PlanPointer, id: Id, side: 1 | -1): Drag | null {
    const x = here(ctx.doc, id);
    if (!x) return null;
    const {face, built: b, index} = x, first = alongFront(start, face), fixed = b.at - side * b.width / 2;
    const gap = freeSpans(face, b.sill, b.sill + b.height, index).find(([p, q]) => b.at > p && b.at < q), most = gap ? (side > 0 ? gap[1] - fixed : fixed - gap[0]) : b.width;
    const sizes: Mark[] = [...new Set([...openingSpecs.window.sizes.map(s => s[0]), ...dormerWindows(x.dormer).filter((_, i) => i !== index).map(w => w.width)])].map(at => ({at, word: 'equal', rank: 1}));
    const clamp = (w: number) => Math.min(most, Math.max(0.3, w));
    let width = b.width, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(b.width + (alongFront(e, face) - first) * side, sizes, {...ctx.options(e), held});
            width = clamp(s.v);
            held = s.key;
            word = width === s.v ? s.word : null;
        },
        recipe(d) {
            // first its place: the others are held where they stand with the width it had
            placeWindow(d, id, fixed + side * width / 2);
            changeWindow(d, id, w => void (w.width = r4(width)));
        },
        fields: () => [{id: 'width', label: t('hud.width'), value: width, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            width = clamp(v);
            word = null;
        },
        note: () => say(word),
    };
}

/** Its sill or its head: up to the roof over it, also into a gable, and down to the tiles. */
export function dragFrontWindowEdge(ctx: Context, start: PlanPointer, id: Id, edge: 'sill' | 'head'): Drag | null {
    const x = here(ctx.doc, id);
    if (!x) return null;
    const {face, built: b, index} = x, rise = riseOf(start, onFace(face, b.at)), top = b.sill + b.height, z0 = edge === 'sill' ? b.sill : top;
    const over = Math.min(face.topAt(b.at - b.width / 2), face.topAt(b.at + b.width / 2)), others = face.places.flatMap((p, i) => (p.built && i !== index ? [p.built] : []));
    const stops = others.filter(o => Math.abs(o.at - b.at) < (o.width + b.width) / 2);
    const low = Math.max(face.low, ...stops.filter(o => o.sill < b.sill).map(o => o.sill + o.height + 0.05)), high = Math.min(over, ...stops.filter(o => o.sill > b.sill).map(o => o.sill - 0.05));
    const marks: Mark[] = others.map(o => ({at: edge === 'sill' ? o.sill : o.sill + o.height, word: 'level', rank: 1}));
    const clamp = (z: number) => (edge === 'sill' ? Math.max(low, Math.min(top - 0.3, z)) : Math.min(high, Math.max(b.sill + 0.3, z)));
    let z = z0, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(z0 + rise(e), marks, {...ctx.options(e), held});
            z = clamp(s.v);
            held = s.key;
            word = z === s.v ? s.word : null;
        },
        recipe: d => changeWindow(d, id, w => {
            w.sill = r4(edge === 'sill' ? z : b.sill);
            w.height = r4(edge === 'sill' ? top - z : z - b.sill);
        }),
        fields: () => [{id: 'height', label: t('hud.height'), value: edge === 'sill' ? top - z : z - b.sill, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            z = clamp(edge === 'sill' ? top - v : b.sill + v);
            word = null;
        },
        note: () => say(word),
    };
}

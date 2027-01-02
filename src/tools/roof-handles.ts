// What one pulls at on a dormer and a roof window: its sides, its front, its height.
import {dormerFrame, dormerLimit, planeAt, roofWindowFrame, slopeSpan, type EdgeFrame, type Plane} from '../geom/roof.ts';
import {windowStorey} from '../geom/roof-storeys.ts';
import {add, dot, mul, r4, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {levelOf} from '../model/doc.ts';
import {widenWindows} from '../model/commands/dormers.ts';
import type {Dormer, HomeDoc, Id, Pt, RoofWindow} from '../model/types.ts';
import {atHeight, onPlane, say} from './base.ts';
import type {Context, Drag} from './drags.ts';
import {riseOf} from './shape.ts';
import {angleOf, snapValue, type Mark, type Word} from './snap.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

type Ref = {kind: 'dormer' | 'roofWindow'; id: Id};
interface Place {
    x: Dormer | RoofWindow;
    frame: EdgeFrame;
    /** world height of the storey's floor, of a window that of the one it lights */
    floor: number;
    /** the tiles, in world heights */
    tiles: Plane;
    /** where the slope it sits on begins and ends along its eaves */
    span: {from: number; to: number};
    /** how far in from the eaves it begins and ends */
    from: number;
    to: number;
    /** of a dormer, as built, above the floor */
    eave: number | null;
}
function placeOf(doc: HomeDoc, ref: Ref): Place | null {
    const x = ref.kind === 'dormer' ? doc.dormers[ref.id] : doc.roofWindows[ref.id], roof = x && doc.roofs[x.roofId], level = roof && levelOf(doc, roof.levelId);
    if (!x || !roof || !level) return null;
    const a = roof.footprint[x.edge], b = roof.footprint[(x.edge + 1) % roof.footprint.length];
    const d = 'setback' in x ? dormerFrame(x, roof, level.elevation) : null, w = 'sill' in x ? roofWindowFrame(x, roof, level.elevation) : null, frame = d ?? w;
    if (!a || !b || !frame) return null;
    const storey = 'sill' in x ? windowStorey(doc, x)?.level ?? level : level, near = d ? (d.cut ? d.roof.footprint[0]! : d.f0) : w!.rect[0]!, far = d ? d.roof.footprint[2]! : w!.rect[2]!, into = (p: Pt) => dot(sub(p, frame.a), frame.n);
    return {
        x, frame, floor: storey.elevation, tiles: {...frame.plane, c: frame.plane.c + roof.thickness * Math.sqrt(1 + frame.m * frame.m)},
        span: slopeSpan(roof, x.edge), from: into(near), to: into(far), eave: d && !d.cut ? d.roof.eave : null,
    };
}
const at = (p: Place, along: number, into: number): Pt => add(p.frame.a, add(mul(p.frame.d, along), mul(p.frame.n, into)));

/** Its handles: the sides, and front and height of a dormer, or the lower and upper edge of a window. */
export function onRoofHandles(doc: HomeDoc, ref: Ref): OverlayShape[] {
    const p = placeOf(doc, ref);
    if (!p) return [];
    const {x} = p, along = angleOf(p.frame.d), out: OverlayShape[] = [], tiles = (q: Pt) => planeAt(p.tiles, q) - p.floor;
    const push = (id: string, q: Pt, angle: number, elevation: number, title: string) =>
        void out.push({type: 'handle', id, p: q, shape: 'edge', angle, elevation, style: 'accent', title: t(title)});
    // on the cheeks a little behind the front, where a dormer still stands clear of the tiles
    const side = p.eave === null ? (p.from + p.to) / 2 : p.from + Math.min(0.5, (p.to - p.from) / 2);
    for (const s of [1, -1] as const) {
        const q = at(p, x.along + s * x.width / 2, side);
        push(`size:${s > 0 ? '+' : '-'}`, q, along + 90, p.eave ?? tiles(q), 'drag.size');
    }
    const low = at(p, x.along, p.from);
    if (p.eave === null) {
        const high = at(p, x.along, p.to);
        if (ref.kind === 'dormer') {
            push('front', low, along, tiles(low), 'drag.cut.front');
            push('back', high, along, tiles(high), 'drag.cut.back');
            return out;
        }
        push('sill', low, along, tiles(low), 'drag.size');
        push('head', high, along, tiles(high), 'drag.size');
    } else {
        push('front', low, along, tiles(low), 'drag.dormer.front');
        out.push({type: 'handle', id: 'eave', p: low, shape: 'height', style: 'accent', view: '3d', elevation: p.eave, title: t('drag.dormer.eave')});
    }
    return out;
}

/** The room it takes up, heights above its storey's floor: a window lies in the tiles, a dormer stands between them and its ridge. */
export function onRoofBody(doc: HomeDoc, ref: Ref): {outline: Pt[]; elevation: number; height: number; heights?: number[]} | null {
    const p = placeOf(doc, ref);
    if (!p) return null;
    const w = p.x.width / 2, outline = ([[-w, p.from], [w, p.from], [w, p.to], [-w, p.to]] as const).map(([u, v]) => at(p, p.x.along + u, v));
    const tiles = outline.map(q => planeAt(p.tiles, q) - p.floor), low = Math.min(...tiles);
    return p.eave === null ? {outline, elevation: low, height: 0.05, heights: tiles.map(z => z - low)} : {outline, elevation: low, height: Math.max(p.eave, ...tiles) - low};
}

/** One side: the other one stays. */
export function sizeOnRoof(ctx: Context, start: PlanPointer, ref: Ref, side: 1 | -1): Drag | null {
    const p = placeOf(ctx.doc, ref);
    if (!p) return null;
    const {x} = p, h = p.eave === null ? null : p.floor + p.eave, on = (e: PlanPointer) => dot(h === null ? onPlane(e, p.tiles) : atHeight(e, h), p.frame.d), first = on(start);
    const fixed = x.along - side * x.width / 2, limit = side > 0 ? p.span.to - fixed : fixed - p.span.from, clamp = (w: number) => Math.min(limit, Math.max(0.3, w));
    const sizes: Mark[] = [...new Set([...Object.values(ctx.doc.dormers), ...Object.values(ctx.doc.roofWindows)].filter(o => o.id !== x.id && o.roofId === x.roofId).map(o => o.width))]
        .map(w => ({at: w, word: 'equal', rank: 1}));
    // the same way from both ends of the eaves
    sizes.push({at: ((p.span.from + p.span.to) / 2 - fixed) * side * 2, word: 'middle', rank: 1});
    let width = x.width, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(x.width + (on(e) - first) * side, sizes, {...ctx.options(e), held});
            width = clamp(s.v);
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const y = ref.kind === 'dormer' ? d.dormers[ref.id] : d.roofWindows[ref.id];
            if (!y) return;
            y.width = r4(width);
            y.along = r4(fixed + side * width / 2);
            // its windows keep the cheeks and piers they had
            if ('setback' in y && 'setback' in x) widenWindows(y, x);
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

/** The front towards the eaves or away from them; its height stays, so it ends where the tiles would reach it. */
export function dragFront(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const p = placeOf(ctx.doc, {kind: 'dormer', id}), x = ctx.doc.dormers[id], roof = x && ctx.doc.roofs[x.roofId];
    if (!p || !x || !roof) return null;
    const {frame} = p, on = (e: PlanPointer) => dot(onPlane(e, p.tiles), frame.n), first = on(start);
    const top = p.eave === null ? dormerLimit(x, roof) : Math.max(0, p.from + (p.eave - dormerFrame(x, roof, p.floor)!.minEave) / frame.m);
    const marks: Mark[] = [{at: 0, word: 'flush', rank: 0}, ...Object.values(ctx.doc.dormers).filter(o => o.id !== id && o.roofId === x.roofId).map(o => ({at: o.setback, word: 'level' as const, rank: 1}))];
    let to = p.from, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.dormer.front'),
        move(e) {
            if (typed) return;
            const s = snapValue(p.from + on(e) - first, marks, {...ctx.options(e), held});
            to = Math.min(top, Math.max(0, s.v));
            held = s.key;
            word = to === s.v ? s.word : null;
        },
        recipe: d => void (d.dormers[id]!.setback = r4(to)),
        fields: () => [{id: 'setback', label: t('measure.setback'), value: to, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            to = Math.max(0, v);
            word = null;
        },
        note: () => say(word),
    };
}

/** The wall at the back of a cut: how far it goes into the slope. */
export function dragBack(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const p = placeOf(ctx.doc, {kind: 'dormer', id});
    if (!p || p.eave !== null) return null;
    const on = (e: PlanPointer) => dot(onPlane(e, p.tiles), p.frame.n), first = on(start), most = p.frame.reach - 0.15 - p.from, clamp = (v: number) => Math.min(most, Math.max(0.6, v));
    let depth = p.to - p.from, held: string | null = null, typed = false;
    const was = depth;
    return {
        label: t('drag.cut.back'),
        move(e) {
            if (typed) return;
            const s = snapValue(was + on(e) - first, [], {...ctx.options(e), held});
            depth = clamp(s.v);
            held = s.key;
        },
        recipe: d => void (d.dormers[id]!.depth = r4(depth)),
        fields: () => [{id: 'depth', label: t('hud.depth'), value: depth, unit: 'm', fixed: typed}],
        set(_id, v) { typed = true; depth = clamp(v); },
        note: () => '',
    };
}

/** The dormer's own eaves, between the tiles and the ridge. */
export function dragDormerEave(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const p = placeOf(ctx.doc, {kind: 'dormer', id}), x = ctx.doc.dormers[id], roof = x && ctx.doc.roofs[x.roofId];
    if (!p || !x || !roof || p.eave === null) return null;
    const rise = riseOf(start, at(p, x.along, p.from)), from = p.eave, {minEave} = dormerFrame(x, roof, p.floor)!;
    // as high as it is still built as it was given
    const over = dormerFrame({...x, eave: minEave + 50}, roof, p.floor)!.over, most = Math.max(minEave, minEave + 50 - over);
    const marks: Mark[] = Object.values(ctx.doc.dormers).filter(o => o.id !== id && ctx.doc.roofs[o.roofId]?.levelId === roof.levelId).map(o => ({at: o.eave, word: 'level', rank: 1}));
    let h = from, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.dormer.eave'),
        move(e) {
            if (typed) return;
            const s = snapValue(from + rise(e), marks, {...ctx.options(e), held});
            h = Math.min(most, Math.max(minEave, s.v));
            held = s.key;
            word = h === s.v ? s.word : null;
        },
        recipe: d => void (d.dormers[id]!.eave = r4(h)),
        fields: () => [{id: 'eave', label: t('hud.eaves'), value: h, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            h = Math.max(0.1, v);
            word = null;
        },
        note: () => say(word),
    };
}

/** The lower or the upper edge of a roof window along the slope. */
export function dragWindowEdge(ctx: Context, start: PlanPointer, id: Id, edge: 'sill' | 'head'): Drag | null {
    const p = placeOf(ctx.doc, {kind: 'roofWindow', id}), x = ctx.doc.roofWindows[id];
    if (!p || !x) return null;
    const {frame} = p, slope = Math.sqrt(1 + frame.m * frame.m), on = (e: PlanPointer) => dot(onPlane(e, p.tiles), frame.n), first = on(start), s0 = edge === 'sill' ? -1 : 1;
    const least = Math.min(x.sill, windowStorey(ctx.doc, x)?.up ?? 0), limit = (edge === 'sill' ? p.to : frame.reach - p.from) * slope, clamp = (v: number) => Math.min(limit, Math.max(0.3, v));
    const marks: Mark[] = [...new Set([0.78, 0.98, 1.18, 1.4, 1.6, ...Object.values(ctx.doc.roofWindows).filter(o => o.id !== id).map(o => o.height)])].map(v => ({at: v, word: 'equal', rank: 1}));
    let height = x.height, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(x.height + (on(e) - first) * s0 * slope, marks, {...ctx.options(e), held});
            height = clamp(s.v);
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const y = d.roofWindows[id];
            if (!y) return;
            y.height = r4(height);
            // the upper edge stays where it is
            if (edge === 'sill') y.sill = r4(Math.max(least, x.sill + (x.height - height) * frame.m / slope));
        },
        fields: () => [{id: 'height', label: t('hud.height'), value: height, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            height = clamp(v);
            word = null;
        },
        note: () => say(word),
    };
}

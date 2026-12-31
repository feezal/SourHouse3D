// Pulling a whole house into shape by its roof: corners, eaves, ridge. And the bends: a stair's end, a wall's bow.
import {footAt, footOf} from '../geom/hanging.ts';
import {roofLineAt} from '../geom/roofline.ts';
import {fitStair, resizeStrip, stairLayoutOf, stairPreset, stairStrip, stripStair} from '../geom/stairs.ts';
import {angleOfReach, atHatch, clearOf, FOLDING, fitReach, hatchPlace, HATCHES, isFolding, reachFor, resizeHatch} from '../geom/folding-stair.ts';
import {add, cross, dist, dot, leftOf, lerp, mul, norm, rotate, sub} from '../geom/vec.ts';
import {fmtLength, t, tx} from '../i18n/index.ts';
import {DEFAULTS, levelOf, wallsOf} from '../model/doc.ts';
import type {HomeDoc, Id, Pt, Roof, Stair, Wall} from '../model/types.ts';
import {notes, say} from './base.ts';
import {kneeInside, moveCorner, ridgeOf, setBase, setEavesHeight, setRidge, shapeForHeight} from './commands.ts';
import {travel, type Context, type Drag} from './drags.ts';
import {freeSpace} from './item.ts';
import {buildScene, snapPoint, snapValue, type Held, type Mark, type Word} from './snap.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

const r4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/** The outer wall that carries this edge of a roof: its outer face lies on the edge. */
export function wallUnder(doc: HomeDoc, roof: Roof, edge: number): Wall | null {
    const a = roof.footprint[edge], b = roof.footprint[(edge + 1) % roof.footprint.length];
    if (!a || !b) return null;
    const d = norm(sub(b, a)), l = dist(a, b);
    return wallsOf(doc, roof.levelId).find(w => {
        if (w.sagitta || Math.abs(cross(d, norm(sub(w.b, w.a)))) > 1e-3) return false;
        const s = [dot(sub(w.a, a), d), dot(sub(w.b, a), d)] as const;
        return Math.abs(Math.abs(dot(sub(w.a, a), leftOf(d))) - w.thickness / 2) < 0.02 && Math.min(l, Math.max(...s)) - Math.max(0, Math.min(...s)) > 0.1;
    }) ?? null;
}

/** where the eaves are, absolute */
export const eaveHeight = (doc: HomeDoc, roof: Roof): number => (levelOf(doc, roof.levelId)?.elevation ?? 0) + roof.eave;

/** A corner of the house, where the outer faces meet: both sides follow, every angle stays. */
export function dragHouseCorner(ctx: Context, start: PlanPointer, roofId: Id, index: number): Drag | null {
    const roof = ctx.doc.roofs[roofId], n = roof?.footprint.length ?? 0;
    if (!roof) return null;
    const c = roof.footprint[index]!, p = roof.footprint[(index + n - 1) % n]!, q = roof.footprint[(index + 1) % n]!;
    const before = wallUnder(ctx.doc, roof, (index + n - 1) % n), after = wallUnder(ctx.doc, roof, index);
    // the walls' axes meet a little inside of it
    const end = before && (['a', 'b'] as const).find(e => dist(before[e], c) < (before.thickness + (after?.thickness ?? 0)) && after && [after.a, after.b].some(x => dist(x, before[e]) < 1e-3));
    if (!before || !after || !end) return null;
    const axis = before[end], u = norm(sub(c, p)), v = norm(sub(c, q)), w0 = dist(p, c), d0 = dist(q, c);
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', skip: new Set([roofId, ...wallsOf(ctx.doc, roof.levelId).map(w => w.id), ...wallsOf(ctx.doc, ctx.levelId).map(w => w.id)])});
    const typed: {w?: number; d?: number} = {}, way = travel(start, eaveHeight(ctx.doc, roof)), across = Math.abs(u.x) >= Math.abs(u.y);
    let w = w0, d = d0, held: Held | undefined, word: Word | null = null, guides: OverlayShape[] = [], level = false;
    return {
        label: t('drag.corner'),
        move(e) {
            const o = ctx.options(e, held), s = snapPoint(scene, add(c, way(e)), o), diff = sub(s.p, c), square = Math.abs(dot(u, v)) < 1e-3;
            held = s.held;
            word = s.word;
            guides = s.guides;
            level = e.shift;
            // round sizes, not round moves
            const size = (len: number, by: number, caught: boolean) => caught ? len + by : snapValue(len + by, [], {...o, held: null}).v;
            const caught = held.point != null;
            w = Math.max(1, size(w0, square ? dot(diff, u) : 0, caught || held.x != null));
            d = Math.max(1, size(d0, square ? dot(diff, v) : 0, caught || held.y != null));
        },
        recipe(doc) {
            const to = add(axis, add(mul(u, (typed.w ?? w) - w0), mul(v, (typed.d ?? d) - d0)));
            moveCorner(doc, {wallId: before.id, end}, {x: r4(to.x), y: r4(to.y)}, {mode: 'square', scope: level ? 'level' : 'house'});
        },
        fields() {
            const one = {id: 'w', label: t(across ? 'hud.width' : 'hud.depth'), value: typed.w ?? w, unit: 'm' as const, fixed: typed.w !== undefined};
            const two = {id: 'd', label: t(across ? 'hud.depth' : 'hud.width'), value: typed.d ?? d, unit: 'm' as const, fixed: typed.d !== undefined};
            return across ? [one, two] : [two, one];
        },
        set(id, x) { typed[id as 'w' | 'd'] = Math.max(0.5, x); },
        guides: () => typed.w === undefined && typed.d === undefined ? guides : [],
        note: () => notes(say(word), t('hud.outer')),
    };
}

/**
 * Up and down in 3D, exactly under the hand: where the pointer's ray meets the upright plane through `p` that faces it.
 * The height above the ground of the scene.
 */
export function riseOf(start: PlanPointer, p: Pt): (e: PlanPointer) => number {
    const at = (e: PlanPointer): number | null => {
        if (!e.ray) return null;
        const {origin: o, dir} = e.ray, h = Math.hypot(dir[0], dir[2]);
        if (h < 0.05) return null;
        const k = ((p.x - o[0]) * dir[0] + (p.y - o[2]) * dir[2]) / (h * h);
        return k > 0 ? o[1] + dir[1] * k : null;
    };
    const from = at(start);
    return e => {
        const now = at(e);
        return from !== null && now !== null ? now - from : (start.clientY - e.clientY) / start.pxPerM;
    };
}

/** The eaves of a house: up and down through its storeys. */
export function dragEaves(ctx: Context, start: PlanPointer, roofId: Id, p: Pt): Drag | null {
    const roof = ctx.doc.roofs[roofId], level = roof && levelOf(ctx.doc, roof.levelId);
    if (!roof || !level) return null;
    const ground = Math.max(0, ctx.doc.levels.findIndex(l => l.elevation >= -0.01)), base = ctx.doc.levels[ground]!.elevation;
    const h0 = level.elevation - base + roof.eave, rise = riseOf(start, p), marks: Mark[] = [];
    // full storeys, and the usual knee walls above each
    for (let i = 0; i < 8; i++) {
        const floor = i * (DEFAULTS.levelHeight + DEFAULTS.slab);
        marks.push({at: floor + DEFAULTS.levelHeight, word: 'storey', rank: 0});
        if (i) marks.push({at: floor + 0.8, word: 'storey', rank: 1});
    }
    let h = h0, held: string | null = null, typed = false, stopped = 0, shape = shapeForHeight(h0);
    return {
        label: t('drag.eave'),
        move(e) {
            if (typed) return;
            const s = snapValue(h0 + rise(e), marks, {...ctx.options(e), held});
            h = Math.min(24, Math.max(2, s.v));
            held = s.key;
        },
        recipe(d) {
            const r = setEavesHeight(d, roofId, r4(h));
            stopped = r.stoppedBy;
            shape = r;
        },
        fields: () => [{id: 'height', label: t('hud.eaves'), value: h, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            h = Math.min(24, Math.max(2, v));
        },
        note: () => notes(storeys(shape), stopped > 0 && t(stopped === 1 ? 'drag.eave.stopped.one' : 'drag.eave.stopped', {n: stopped})),
    };
}
export const storeys = (s: {full: number; knee: number | null}): string => s.full < 1 ? ''
    : t(s.full === 1 ? 'tool.house.one' : 'tool.house.many', {n: s.full}) + (s.knee === null ? '' : ` + ${t('tool.house.attic', {knee: fmtLength(s.knee)})}`);

/** The lower edge of a wall that hangs, at one end or as a whole. It holds at the underside of the roof beside the wall, and level with its other end. */
export function dragBase(ctx: Context, start: PlanPointer, wallId: Id, end: 'a' | 'b' | 'both'): Drag | null {
    const wall = ctx.doc.walls[wallId];
    if (!wall) return null;
    const [a0, b0] = footOf(wall), q = end === 'a' ? 0 : end === 'b' ? 1 : 0.5, h0 = footAt(wall, q), rise = riseOf(start, lerp(wall.a, wall.b, q)), line = roofLineAt(ctx.doc, wall);
    const top = Math.max(wall.height ?? levelOf(ctx.doc, wall.levelId)?.height ?? 12, wall.heightB ?? 0), marks: Mark[] = [{at: 0, word: 'level', rank: 0}];
    if (line) marks.push({at: r4(line.a + (line.b - line.a) * q), word: 'roof', rank: 0});
    if (end !== 'both') marks.push({at: end === 'a' ? b0 : a0, word: 'level', rank: 1});
    let h = h0, held: string | null = null, word: Word | null = null;
    return {
        label: t('drag.base'),
        move(e) {
            const s = snapValue(h0 + rise(e), marks, {...ctx.options(e), held});
            h = Math.min(top, Math.max(0, s.v));
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const by = h - h0;
            setBase(d, wallId, end === 'both' ? {a: a0 + by, b: b0 + by} : end === 'a' ? {a: h, b: b0} : {a: a0, b: h});
        },
        fields: () => [{id: 'base', label: t(end === 'b' ? 'measure.base.b' : 'measure.base'), value: h, unit: 'm'}],
        set(_id, v) { h = Math.max(0, v); },
        note: () => notes(say(word)),
    };
}

/** The ridge: all slopes get steeper or flatter together, in whole degrees. */
export function dragRidge(ctx: Context, start: PlanPointer, roofId: Id): Drag | null {
    const roof = ctx.doc.roofs[roofId], ridge = roof && ridgeOf(roof), pitch = roof?.edges.find(e => e.type === 'slope')?.pitch;
    if (!roof || !ridge || pitch === undefined || ridge.height - roof.eave < 0.05) return null;
    const tan = (a: number) => Math.tan(a * Math.PI / 180), held = roof.kneeInside !== undefined, base = held ? kneeInside(ctx.doc, roof) : roof.eave, run = (ridge.height - base) / tan(pitch), rise = riseOf(start, ridge.p);
    const pitchOf = (h: number) => Math.atan((h - base) / run) * 180 / Math.PI, heightOf = (a: number) => base + run * tan(a);
    let h = ridge.height;
    return {
        label: t('drag.ridge'),
        move(e) {
            const a = Math.min(75, Math.max(2, pitchOf(ridge.height + rise(e))));
            h = heightOf(e.alt ? Math.round(a * 10) / 10 : Math.round(a));
        },
        recipe: d => setRidge(d, roofId, h),
        fields: () => [{id: 'pitch', label: t('hud.pitch'), value: Math.round(pitchOf(h) * 100) / 100, unit: '°'}, {id: 'ridge', label: t('hud.ridge'), value: h, unit: 'm'}],
        set(id, v) { h = id === 'pitch' ? heightOf(Math.min(75, Math.max(2, v))) : Math.max(base + 0.05, v); },
    };
}

/** The end of a stair goes where it is wanted; its flights make themselves fit, around a corner if need be. */
export function dragStairEnd(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const stair = ctx.doc.stairs[id];
    if (!stair) return null;
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', skip: new Set([id])}), from = stairEnd(ctx.doc, id), way = travel(start);
    let to = from, held: Held | undefined, word: Word | null = null, guides: OverlayShape[] = [], name = '';
    return {
        label: t('drag.size'),
        move(e) {
            const s = snapPoint(scene, add(from, way(e)), {...ctx.options(e, held), from: stair});
            ({p: to, word, guides} = s);
            held = s.held;
        },
        recipe(d) {
            const fit = fitStair(ctx.doc, stair, to), x = d.stairs[id];
            if (!x) return;
            Object.assign(x, structuredClone(fit));
            name = tx(stairPreset(fit.preset)?.name ?? {de: '', en: ''});
        },
        fields: () => [{id: 'length', label: t('hud.length'), value: dist(stair, to), unit: 'm'}],
        set(_id, v) { to = add(stair, mul(norm(sub(to, stair)), v)); },
        guides: () => guides,
        note: () => notes(name, say(word)),
    };
}
/** One side of a stair that fills a rectangle is pulled, the opposite one stays. */
export function sizeStair(ctx: Context, start: PlanPointer, id: Id, axis: 'length' | 'width', side: 1 | -1): Drag | null {
    const stair = ctx.doc.stairs[id], strip = stair && stairStrip(stair);
    if (stair && isFolding(stair)) return sizeHatch(ctx, start, stair, axis, side);
    if (!strip) return null;
    const dir = rotate(axis === 'length' ? {x: 0, y: -side} : {x: side, y: 0}, strip.rotation), way = travel(start), size = strip[axis];
    const middle = add(strip.start, rotate({x: 0, y: -strip.length / 2}, strip.rotation));
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false, skip: new Set([id])});
    const wall = freeSpace(scene, {w: strip.width, d: strip.length, rotation: strip.rotation}, middle, 10).find(f => dot(norm(sub(f.b, f.a)), dir) > 0.99);
    const marks: Mark[] = wall ? [{at: size + dist(wall.a, wall.b), word: 'touch', rank: 0}] : [];
    const to = (v: number) => resizeStrip(strip, axis, v, side > 0 ? -1 : 1);
    let now = strip, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(size + dot(way(e), dir), marks, {...ctx.options(e), held});
            now = to(s.v);
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const x = d.stairs[id];
            if (x) Object.assign(x, stripStair(now));
        },
        fields: () => [{id: axis, label: t(axis === 'length' ? 'hud.length' : 'hud.width'), value: now[axis], unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            now = to(v);
            word = null;
        },
        note: () => say(word),
    };
}
/** A side of the hatch of a folding stair is pulled, the opposite one stays; the foot goes with the end the lid hangs from. */
function sizeHatch(ctx: Context, start: PlanPointer, stair: Stair, axis: 'length' | 'width', side: 1 | -1): Drag {
    const was = hatchPlace(stair), dir = rotate(axis === 'length' ? {x: 0, y: -side} : {x: side, y: 0}, was.rotation), way = travel(start, ctx.floor + clearOf(ctx.doc, stair.levelId)), size = was[axis];
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false, skip: new Set([stair.id])});
    const wall = freeSpace(scene, {w: was.width, d: was.length, rotation: was.rotation}, was.c, 10).find(f => dot(norm(sub(f.b, f.a)), dir) > 0.99);
    const usual = [...new Set(HATCHES.map(([l, w]) => (axis === 'length' ? l : w)))];
    const marks: Mark[] = [...usual.map((at): Mark => ({at, word: 'edge', rank: 1})), ...(wall ? [{at: size + dist(wall.a, wall.b), word: 'touch' as const, rank: 0}] : [])];
    const to = (v: number) => resizeHatch(was, axis, v, side > 0 ? -1 : 1);
    let now = was, held: string | null = null, typed = false;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(size + dot(way(e), dir), marks, {...ctx.options(e), held});
            now = to(s.v);
            held = s.key;
        },
        recipe(d) {
            const x = d.stairs[stair.id];
            if (x) Object.assign(x, atHatch(now, x.hatch));
        },
        fields: () => [{id: axis, label: t(axis === 'length' ? 'hud.length' : 'hud.width'), value: now[axis], unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            now = to(v);
        },
    };
}
/** The foot of a folding ladder is pulled nearer or farther: it stands steeper or flatter, the hatch stays. */
export function dragFoot(ctx: Context, start: PlanPointer, id: Id): Drag | null {
    const stair = ctx.doc.stairs[id];
    if (!stair) return null;
    const was = hatchPlace(stair), clear = clearOf(ctx.doc, stair.levelId), way = travel(start, ctx.floor), dir = rotate({x: 0, y: 1}, was.rotation);
    let now = was, typed = false;
    const angle = (): number => angleOfReach(now.reach, clear);
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const s = snapValue(was.reach + dot(way(e), dir), [{at: reachFor(FOLDING.angle, clear), word: 'edge', rank: 0}], {...ctx.options(e), held: null});
            now = {...was, reach: fitReach(s.v, clear)};
        },
        recipe(d) {
            const x = d.stairs[id];
            if (x) Object.assign(x, atHatch(now, x.hatch));
        },
        fields: () => [{id: 'reach', label: t('measure.reach'), value: now.reach, unit: 'm', fixed: typed}, {id: 'angle', label: t('measure.ladder'), value: angle(), unit: '°'}],
        set(field, v) {
            typed = true;
            now = {...was, reach: field === 'angle' ? reachFor(v, clear) : fitReach(v, clear)};
        },
    };
}
/** Where one steps off at the top. */
export function stairEnd(doc: HomeDoc, id: Id): Pt {
    const {x, y} = stairLayoutOf(doc, doc.stairs[id]!).end;
    return {x, y};
}

/** A wall is bowed by pulling its middle out. */
export function dragBend(ctx: Context, start: PlanPointer, wallId: Id): Drag | null {
    const wall = ctx.doc.walls[wallId];
    if (!wall) return null;
    const n = leftOf(norm(sub(wall.b, wall.a))), way = travel(start), s0 = wall.sagitta ?? 0, half = dist(wall.a, wall.b) / 2;
    let s = s0, held: string | null = null, typed = false, sign = 1;
    return {
        label: t('drag.bend'),
        move(e) {
            if (typed) return;
            // straight again is easy to find, and so is the half circle
            const r = snapValue(s0 + dot(way(e), n), [{at: 0, word: 'straight', rank: 0}, {at: half, word: 'middle', rank: 1}, {at: -half, word: 'middle', rank: 1}], {...ctx.options(e), held});
            s = Math.min(half, Math.max(-half, r.v));
            held = r.key;
            if (s) sign = Math.sign(s);
        },
        recipe(d) {
            const w = d.walls[wallId];
            if (!w) return;
            if (Math.abs(s) < 0.005) delete w.sagitta;
            else w.sagitta = r4(s);
        },
        fields: () => [{id: 'sagitta', label: t('hud.bow'), value: Math.abs(s), unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            s = Math.min(half, Math.abs(v)) * sign;
        },
    };
}
/** The middle of a wall's axis, bowed or not. */
export const bendPoint = (w: Wall): Pt => add(lerp(w.a, w.b, 0.5), mul(leftOf(norm(sub(w.b, w.a))), w.sagitta ?? 0));

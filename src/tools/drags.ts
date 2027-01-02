// What happens when something selected is pulled: one small object per kind of pull. The select tool runs them (preview, commit,
// typing); each knows the document as it was at the beginning and answers every pointer position with a change to THAT.
import type {Editor} from '../app/editor.ts';
import {intoWater} from '../catalog/at-water.ts';
import {itemType, resolveParams} from '../catalog/index.ts';
import {gridOf, gridSteps, type Shaped} from '../catalog/grid.ts';
import {sunkBy} from '../catalog/tech.ts';
import {heightOn, isSloped, slopePlane} from '../geom/slope.ts';
import {groundHeight} from '../geom/terrain.ts';
import {stairLayoutOf} from '../geom/stairs.ts';
import {evenWidths} from '../geom/glass-blocks.ts';
import {openingSpecs} from '../geom/openings.ts';
import {add, boundsOf, cross, dist, dot, leftOf, lerp, mul, nearestOnSegment, norm, r4, rotate, roundPt, same, signedArea, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {COLLECTION, levelOf, onLevel, wallsOf} from '../model/doc.ts';
import {entityOf, type Recipe} from '../model/store.ts';
import type {ItemSize} from '../catalog/types.ts';
import type {EntityKind, EntityRef, HomeDoc, Id, Item, Pt, ShapeNode, Wall} from '../model/types.ts';
import {aim, alongRay, atHeight, endNames, notes, onPlane, say} from './base.ts';
import {middleOf, nodesOf, outlineOf as bentOutline, putNodes} from '../geom/shape.ts';
import {itemCorners, leanOn, measuresOf, moveCorner, moveWallLine, pictureCorners, ridersOf, sizeItemTo, translate, zoneBase, type Scope} from './commands.ts';
import {liftWindows} from '../model/commands/dormers.ts';
import {rehang} from '../model/commands/edit.ts';
import {dormerLimit, lowEdges, slopeSpan, hasDoor} from '../geom/roof.ts';
import {windowStorey} from '../geom/roof-storeys.ts';
import {type OnRoof, gripPlane, onRoof, roofUnderRay} from '../geom/on-roof.ts';
import {carried, carriedOnRoof, coversNote, freeSpace, lay, liftOnto, placeAmong, placeItem, roofAt, roofScene, standsOnThings, surfaceAt, tableAt} from './item.ts';
import {clearSpan, fitPos, headroomMarks, inwards, openingMarks, otherStoreysOpenings, pointOn, roundFrom, wallAt} from './opening.ts';
import {angleOf, buildScene, inGarden, snapBox, snapPoint, snapValue, turn, type Held, type Mark, type Word} from './snap.ts';
import {beamsAt} from './aim.ts';
import {isSeat, seatAt} from './seats.ts';
import {TUNE} from './tuning.ts';
import {atHatch, clearOf, hatchPlace, isFolding} from '../geom/folding-stair.ts';
import type {HudField, OverlayShape, PlanPointer} from './types.ts';
import {shownAngle, typedDir} from './wall.ts';

export interface Drag {
    /** the undo step's name */
    label: string;
    move(e: PlanPointer): void;
    recipe: Recipe;
    fields?(): HudField[];
    set?(id: string, v: number): void;
    guides?(): OverlayShape[];
    note?(): string;
    /** selected in the end instead of what was grabbed (copies) */
    selects?: EntityRef[];
}

/** What a drag knows about its surroundings. */
export class Context {
    readonly editor: Editor;
    readonly doc: HomeDoc;
    readonly levelId: Id;
    readonly floor: number;
    constructor(editor: Editor) {
        this.editor = editor;
        this.doc = editor.store.doc;
        this.levelId = editor.store.levelId;
        this.floor = levelOf(this.doc, this.levelId)?.elevation ?? 0;
    }
    options(e: PlanPointer, held?: Held): {pxPerM: number; grid: number; off: boolean; held?: Held} {
        return {pxPerM: e.pxPerM, grid: this.editor.settings.gridSize, off: e.alt || e.ctrl || !this.editor.settings.snap, ...(held ? {held} : {})};
    }
}

/** How far the pointer has come since the press, in the height of what was grabbed (`height`: absolute, for a handle in the air). */
export function travel(start: PlanPointer, height?: number): (e: PlanPointer) => Pt {
    const h = height ?? start.world?.[1];
    if (h === undefined || !start.ray) return e => sub(e.p, start.p);
    const from = atHeight(start, h);
    return e => sub(atHeight(e, h), from);
}

/** All walls' faces on the line of these walls: where a parallel line would be the same line, or as far away as another. */
function lineMarks(ctx: Context, wall: Wall, moving: ReadonlySet<Id>): Mark[] {
    const d = norm(sub(wall.b, wall.a)), n = leftOf(d), marks: Mark[] = [];
    const push = (levelId: Id, word: Word, rank: number) => {
        for (const w of wallsOf(ctx.doc, levelId)) {
            if (moving.has(w.id) || w.sagitta) continue;
            const e = norm(sub(w.b, w.a));
            if (Math.abs(cross(d, e)) < 1e-3) {
                const c = dot(sub(w.a, wall.a), n);
                if (Math.abs(c) > 0.02) marks.push({at: c, word, rank, from: lerp(w.a, w.b, 0.5)});
                // flush with one of its faces, for walls of different thickness
                const f = (w.thickness - wall.thickness) / 2;
                if (Math.abs(f) > 0.005) for (const s of [f, -f]) marks.push({at: c + s, word: 'flush', rank: rank + 1, from: lerp(w.a, w.b, 0.5)});
            } else {
                // to the end of a wall that does not come along
                for (const p of [w.a, w.b]) if (!same(p, wall.a) && !same(p, wall.b)) marks.push({at: dot(sub(p, wall.a), n), word: 'level', rank: rank + 1, from: p});
            }
        }
    };
    push(ctx.levelId, 'level', 0);
    const i = ctx.doc.levels.findIndex(l => l.id === ctx.levelId), under = ctx.doc.levels[i - 1];
    if (under) push(under.id, 'below', 1);
    return marks;
}

/** Walls on one line with this one that hang together: they move as one. */
export function wallLine(doc: HomeDoc, wall: Wall): Set<Id> {
    const d = norm(sub(wall.b, wall.a)), n = leftOf(d), out = new Set([wall.id]);
    const all = wallsOf(doc, wall.levelId).filter(w => !w.sagitta && Math.abs(cross(d, norm(sub(w.b, w.a)))) < 1e-3 && Math.abs(dot(sub(w.a, wall.a), n)) < 0.02);
    for (let again = true; again;) {
        again = false;
        for (const w of all) {
            if (out.has(w.id)) continue;
            for (const id of out) {
                const o = doc.walls[id]!;
                if ([w.a, w.b].some(p => same(p, o.a) || same(p, o.b))) {
                    out.add(w.id);
                    again = true;
                    break;
                }
            }
        }
    }
    return out;
}

const wayName = (v: Pt): string => t(Math.abs(v.x) > Math.abs(v.y) ? (v.x < 0 ? 'hud.left' : 'hud.right') : v.y < 0 ? 'hud.up' : 'hud.down');

/**
 * A wall moves square to itself and takes the others along. What one types is what one measures: `outside` (how long the house is
 * there, when it is pulled by its outline), else the clear distances to the walls on either side.
 */
export function dragWall(ctx: Context, start: PlanPointer, wallId: Id, outside?: {label: string; value: number; out: Pt; height: number}): Drag {
    const wall = ctx.doc.walls[wallId]!, way = travel(start, outside?.height), n = leftOf(norm(sub(wall.b, wall.a)));
    const moving = wallLine(ctx.doc, wall), marks = lineMarks(ctx, wall, moving);
    let delta = 0, held: string | null = null, word: Word | null = null, from: Pt | null = null, typed: string | null = null, scope: Scope = 'house';
    let sign = 1;
    const clear = measuresOf(ctx.doc, {kind: 'wall', id: wallId}).filter(m => m.distance);
    // each grows (or shrinks) with the way along the wall's normal
    const sizes = outside ? [{id: 'size', label: outside.label, value: outside.value, k: dot(outside.out, n) > 0 ? 1 : -1}] : clear.map(m => {
        const k = m.id === 'dist-left' ? -1 : 1;
        return {id: m.id, label: wayName(mul(n, -k)), value: m.value, k};
    });
    return {
        label: t('drag.wall'),
        move(e) {
            // the house pulled by its outline knows no single wall
            scope = e.alt && !outside ? 'walls' : e.shift ? 'level' : 'house';
            const raw = dot(way(e), n);
            if (raw !== 0) sign = Math.sign(raw);
            if (typed) return;
            // round sizes rather than round moves
            const s = snapValue(raw, marks, {...ctx.options(outside ? e : {...e, alt: false}), held, ...(sizes[0] ? {origin: -sizes[0].value * sizes[0].k} : {})});
            delta = s.v;
            held = s.key;
            word = s.word;
            from = s.mark?.from ?? null;
        },
        // as far as it can go: the numbers show what became of it
        recipe: d => { delta = moveWallLine(d, [wallId], delta, {scope}).delta; },
        fields: () => [
            ...sizes.map(s => ({id: s.id, label: s.label, value: s.value + s.k * delta, unit: 'm' as const, fixed: typed === s.id})),
            {id: 'move', label: t('hud.move'), value: Math.abs(delta), unit: 'm', fixed: typed === 'move'},
        ],
        set(id, v) {
            const s = sizes.find(x => x.id === id);
            typed = id;
            delta = s ? (v - s.value) * s.k : v * sign;
        },
        guides: () => from && !typed ? [{type: 'line', points: [from, add(lerp(wall.a, wall.b, 0.5), mul(n, delta))], dash: true, style: 'guide'}] : [],
        note: () => notes(!typed && say(word), scope !== 'house' && t(`drag.scope.${scope}`), scope === 'walls' && levelOf(ctx.doc, wall.levelId)?.name),
    };
}

export function dragCorner(ctx: Context, wallId: Id, end: 'a' | 'b'): Drag {
    const wall = ctx.doc.walls[wallId]!, me = wall[end], other = wall[end === 'a' ? 'b' : 'a'];
    const joined = wallsOf(ctx.doc, wall.levelId).filter(w => same(w.a, me) || same(w.b, me));
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'axis', skip: new Set(joined.map(w => w.id))});
    const free = joined.length < 2;
    let to = me, held: Held | undefined, word: Word | null = null, guides: OverlayShape[] = [], square = true, scope: Scope = 'house';
    const typed: {length?: number; dir?: Pt} = {};
    let last: PlanPointer | null = null;
    const update = (e: PlanPointer) => {
        last = e;
        square = !e.alt;
        scope = e.shift ? 'level' : 'house';
        const s = snapPoint(scene, e.p, {
            // Alt sets the corner free; it is caught all the same
            ...ctx.options({...e, alt: false}, held),
            // a free end is drawn on, a corner is a point in the plan
            ...(free || typed.length !== undefined || typed.dir ? {from: other} : {}),
            ...(typed.dir ? {lock: typed.dir, oneWay: true} : {}),
            ...(typed.length !== undefined ? {length: typed.length, ...(typed.dir ? {} : {lock: norm(sub(me, other)), oneWay: true})} : {}),
        });
        ({p: to, word, guides} = s);
        held = s.held;
    };
    return {
        label: t('drag.corner'),
        move: update,
        recipe: d => void moveCorner(d, {wallId, end}, to, {mode: square ? 'square' : 'free', scope}),
        fields: () => [
            {id: 'length', label: t('hud.length'), value: dist(to, other), unit: 'm', fixed: typed.length !== undefined},
            ...(free ? [{id: 'angle', label: t('hud.angle'), value: shownAngle(sub(to, other)), unit: '°' as const, fixed: typed.dir !== undefined}] : []),
        ],
        set(id, v) {
            if (id === 'length') typed.length = Math.abs(v);
            else typed.dir = typedDir(v);
            if (last) update(last);
        },
        guides: () => guides,
        note: () => notes(say(word), !free && !square && t('drag.free')),
    };
}

/** Furniture that was moved stands on what is under it now: `refs` as they were in `doc`, `done` where they are. */
export function carry(doc: HomeDoc, draft: HomeDoc, refs: readonly EntityRef[], done: readonly EntityRef[] = refs): void {
    // with its walls it stays in its room
    if (refs.some(r => r.kind === 'wall')) return;
    refs.forEach((r, k) => {
        const was = r.kind === 'item' ? doc.items[r.id] : undefined, now = was && draft.items[done[k]?.id ?? ''];
        if (was && now && !now.locked) if (!carriedOnRoof(doc, was, now)) now.elevation = r4(carried(doc, was, now));
    });
}

const gardenThing = (doc: HomeDoc, r: {kind: string; id: Id}): boolean => inGarden(r, r.kind === 'barrier' ? doc.barriers[r.id]?.kind : undefined);

/**
 * Things with a position of their own, one or many. A single piece of furniture finds its place; a group keeps its order.
 * `alone`: what stands on them where they are now does not belong to them (copies that lie on their originals).
 */
export function dragThings(ctx: Context, start: PlanPointer, refs: readonly EntityRef[], grabbed: EntityRef, copy: ((r: EntityRef) => Id) | null, alone = false): Drag {
    const way = travel(start), moving = new Set(refs.map(r => r.id));
    const main = grabbed.kind === 'item' ? ctx.doc.items[grabbed.id] : undefined;
    // small things on a table that is moved go along
    const riders = main && refs.length === 1 && !copy && !alone ? ridersOf(ctx.doc, main).map((x): EntityRef => ({kind: 'item', id: x.id})) : [];
    for (const r of riders) moving.add(r.id);
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false, boxes: true, skip: copy ? new Set() : moving, ...(refs.every(r => gardenThing(ctx.doc, r)) ? {outside: true} : {})});
    const single = refs.length === 1 ? main : undefined;
    let delta: Pt = {x: 0, y: 0}, rotation: number | undefined, held: Held | undefined, guides: OverlayShape[] = [], words: Word[] = [], elevation: number | undefined;
    let free = false, back: Id | null = null, lastAngle: number | undefined;
    // what stands with its back at a wall may slide along it, but turns only when another wall comes near
    const type = main ? itemType(main.type) : undefined;
    // a chair that was turned away from its table by hand stays so there
    const seat = single && !copy && !alone ? seatAt(ctx.doc, ctx.levelId, type, single, single, {...ctx.options(start), skip: moving}) : null;
    const loose = seat && single && Math.abs(turn(seat.rotation, single.rotation)) > 1 ? seat.table : null;
    let roof: OnRoof | null = null;
    // in 3D the point that was grabbed stays under the pointer along the slope
    const grip = single && type?.onRoof && start.ray ? roofUnderRay(ctx.doc, start.ray) : null;
    const corners = refs.flatMap(r => outlineOf(ctx.doc, r)), box = boundsOf(corners);
    return {
        label: t(copy ? 'drag.copy' : 'drag.move'),
        move(e) {
            const raw = way(e);
            // Alt held at the press means a copy, not "without snapping"
            const o = ctx.options(copy ? {...e, alt: false} : e, held);
            free = o.off;
            // Shift: straight across or straight down
            if (e.shift) raw[Math.abs(raw.x) >= Math.abs(raw.y) ? 'y' : 'x'] = 0;
            if (single) {
                const q = {x: single.x + raw.x, y: single.y + raw.y};
                const aimed = type?.onRoof && !o.off ? roofAt(ctx.doc, e, single.id) : null;
                const to = aimed && e.view === '3d' ? add(aimed.p, grip ? sub(single, grip.p) : {x: 0, y: 0}) : q;
                const first = aimed && onRoof(ctx.doc, to, single, single.rotation, aimed.levelId);
                if (first) {
                    const s = placeItem(roofScene(ctx.doc, first.levelId, copy ? new Set() : moving), type, {id: single.id, w: single.w, d: first.d, rotation: first.rotation}, to, {...o, turn: false});
                    roof = onRoof(ctx.doc, s.p, single, first.rotation, first.levelId) ?? first;
                    delta = sub(roof.p, single);
                    rotation = roof.rotation;
                    held = s.snap.held;
                    guides = s.snap.guides;
                    words = s.snap.words;
                    return;
                }
                roof = null;
                const s = placeAmong(ctx.doc, ctx.levelId, scene, type, {...single, rotation: lastAngle ?? single.rotation}, q, {...o, turn: true, backWallId: back, skip: moving, loose});
                back = s.backWallId;
                lastAngle = s.rotation;
                delta = sub(s.p, single);
                rotation = s.rotation;
                held = s.snap.held;
                guides = s.snap.guides;
                words = s.snap.words;
                if (type && type.mount === 'floor' && standsOnThings(single) && !isSeat(type) && !sunkBy(type)) elevation = type.elevation === undefined ? surfaceAt(ctx.doc, ctx.levelId, s.p, moving) : tableAt(ctx.doc, ctx.levelId, s.p, moving) ?? single.elevation;
                return;
            }
            if (!box) return;
            const m = {x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2};
            const s = snapBox(scene, {id: '', p: add(m, raw), w: box.maxX - box.minX, d: box.maxY - box.minY, rotation: 0}, {...o, held});
            delta = sub(s.p, m);
            held = s.held;
            guides = s.guides;
            words = s.words;
        },
        recipe(d) {
            const done: EntityRef[] = [];
            for (const r of [...refs, ...riders]) {
                let id = r.id;
                if (copy) {
                    const src = entityOf(d, r);
                    if (!src) continue;
                    id = copy(r);
                    (d[COLLECTION[r.kind as EntityKind]] as Record<Id, unknown>)[id] = {...structuredClone(entityOf(ctx.doc, r)!), id};
                    if (r.kind === 'line') rehang(d.lines[id]!, was => refs.some(x => x.id === was) ? copy({kind: 'item', id: was}) : undefined);
                }
                done.push({kind: r.kind, id});
            }
            translate(d, done, delta);
            carry(ctx.doc, d, refs, done);
            const i = single && d.items[copy ? copy(grabbed) : single.id];
            if (i && rotation !== undefined) {
                const by = turn(i.rotation, rotation);
                i.rotation = rotation;
                if (roof) lay(i, roof);
                else if (elevation !== undefined) i.elevation = r4(elevation);
                if (!roof) liftOnto(d, i, moving);
                const wet = free ? null : intoWater(ctx.doc, {...i});
                if (wet) Object.assign(i, wet);
                for (const r of riders) {
                    const x = d.items[r.id];
                    if (x) x.elevation = r4(ctx.doc.items[r.id]!.elevation + i.elevation - single.elevation);
                }
                if (by) {
                    for (const r of riders) {
                        const x = d.items[r.id];
                        if (!x) continue;
                        const p = roundPt(add(i, rotate(sub(x, i), by)));
                        x.x = p.x;
                        x.y = p.y;
                        x.rotation = (((x.rotation + by) % 360) + 360) % 360;
                    }
                }
            }
        },
        fields: () => [
            {id: 'dx', label: t('hud.dx'), value: delta.x, unit: 'm'}, {id: 'dy', label: t('hud.dy'), value: -delta.y || 0, unit: 'm'},
        ],
        set(id, v) {
            delta = id === 'dx' ? {x: v, y: delta.y} : {x: delta.x, y: -v};
            if (roof && single) roof = onRoof(ctx.doc, add(single, delta), single, roof.rotation, roof.levelId, true);
            guides = [];
            words = [];
        },
        guides: () => [
            ...guides,
            // the plan of another storey does not draw it
            ...(single && roof && roof.levelId !== ctx.levelId ? [{type: 'line' as const, points: itemCorners({...single, ...roof, ...roof.p}), closed: true, style: 'accent' as const, view: '2d' as const}] : []),
            ...beamsAt(ctx.editor.store.doc, single && ctx.editor.store.doc.items[copy ? copy(grabbed) : single.id]),
            ...(single && !roof ? freeSpace(scene, {...single, rotation: rotation ?? single.rotation}, add(single, delta)).map(f => ({type: 'dimension' as const, ...f, offset: 0, style: 'measure' as const})) : []),
        ],
        note: () => notes(...words.map(say), single && !roof && coversNote(ctx.doc, {...single, ...add(single, delta), rotation: rotation ?? single.rotation, elevation: elevation ?? single.elevation})),
    };
}

/** The plan points of an entity: what is snapped and what the marquee asks for. */
export function outlineOf(doc: HomeDoc, r: EntityRef): Pt[] {
    switch (r.kind) {
        case 'item': {
            const i = doc.items[r.id];
            return i ? ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]) => add(i, rotate({x: x * i.w / 2, y: y * i.d / 2}, i.rotation))) : [];
        }
        case 'wall': {
            const w = doc.walls[r.id];
            return w ? [w.a, w.b] : [];
        }
        case 'opening': {
            const o = doc.openings[r.id], w = o && doc.walls[o.wallId];
            if (!w) return [];
            const d = norm(sub(w.b, w.a));
            return [add(w.a, mul(d, o.pos - o.width / 2)), add(w.a, mul(d, o.pos + o.width / 2))];
        }
        case 'stair': {
            const s = doc.stairs[r.id];
            return s ? stairLayoutOf(doc, s).hatch ?? stairLayoutOf(doc, s).outline : [];
        }
        case 'room': return doc.rooms[r.id]?.polygon ?? [];
        case 'zone': return doc.zones[r.id]?.polygon ?? [];
        case 'roof': return doc.roofs[r.id]?.footprint ?? [];
        case 'barrier': return doc.barriers[r.id]?.points ?? [];
        case 'spot': return doc.spots[r.id] ? [doc.spots[r.id]!.at] : [];
        case 'landline': return doc.landlines[r.id]?.points ?? [];
        case 'line': return doc.lines[r.id]?.points ?? [];
        case 'dimension': {
            const x = doc.dimensions[r.id];
            return x ? [x.a, x.b] : [];
        }
        case 'underlay': {
            const u = doc.underlays[r.id];
            return u ? pictureCorners(u) : [];
        }
        default: return [];
    }
}

export function dragOpening(ctx: Context, start: PlanPointer, id: Id): Drag {
    const o = ctx.doc.openings[id]!, scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false});
    const below = otherStoreysOpenings(ctx, ctx.levelId);
    // where in the opening it was grabbed
    const own = ctx.doc.walls[o.wallId]!, at0 = wallAt(scene, aim(start), 1, own.id), grip = at0 ? at0.pos - o.pos : 0;
    let wall = own, pos = o.pos, held: string | null = null, word: Word | null = null, from: Pt | null = null;
    const typed: {left?: number; right?: number} = {};
    let last = start;
    const others = () => Object.values(ctx.doc.openings).filter(x => x.wallId === wall.id && x.id !== id);
    return {
        label: t('drag.move'),
        move(e) {
            last = e;
            const here = wallAt(scene, e.view === '3d' && e.hit?.kind === 'wall' ? aim(e) : e.p, Infinity, own.id);
            const other = wallAt(scene, aim(e), TUNE.openingCatch / e.pxPerM);
            // it stays in its wall until the pointer is clearly on another one
            const far = here ? dist(pointOn(scene, own, here.pos).p, aim(e)) * e.pxPerM > TUNE.openingCatch * 1.5 : true;
            const hit = other && far && other.wall.id !== own.id ? other : here;
            if (!hit) return;
            wall = hit.wall;
            const length = scene.outlines.get(wall.id)?.length ?? 0, [s0, s1] = clearSpan(scene, wall), at = hit.pos - (wall === own ? grip : 0);
            const s = snapValue(at, [...openingMarks(scene, wall, o.width, others(), below), ...headroomMarks(ctx.doc, wall, o)], {...ctx.options(e), held, origin: roundFrom(at, s0, s1, o.width)});
            const fit = fitPos(s.v, o.width, length, others());
            if (fit === null) return;
            pos = fit;
            held = s.key;
            word = s.word;
            from = s.mark?.from ?? null;
        },
        recipe(d) {
            const x = d.openings[id];
            if (!x) return;
            x.wallId = wall.id;
            x.pos = r4(pos);
            // on another wall it opens into the house again
            if (wall !== own) x.flipSide = inwards(ctx.doc, wall, o.flipSide ?? false);
        },
        fields() {
            const [s0, s1] = clearSpan(scene, wall), names = endNames(sub(wall.b, wall.a), last);
            const one = {id: 'left', label: t('hud.inside', {end: names.start}), value: pos - o.width / 2 - s0, unit: 'm' as const, fixed: typed.left !== undefined};
            const two = {id: 'right', label: t('hud.inside', {end: names.end}), value: s1 - pos - o.width / 2, unit: 'm' as const, fixed: typed.right !== undefined};
            return names.first ? [one, two] : [two, one];
        },
        set(which, v) {
            const [s0, s1] = clearSpan(scene, wall), length = scene.outlines.get(wall.id)?.length ?? 0;
            const want = which === 'left' ? s0 + v + o.width / 2 : s1 - v - o.width / 2;
            pos = fitPos(want, o.width, length, others()) ?? pos;
        },
        guides() {
            const [s0, s1] = clearSpan(scene, wall), {d} = pointOn(scene, wall, pos), side = mul(leftOf(d), wall.thickness / 2);
            const on = (x: number) => add(pointOn(scene, wall, x).p, side);
            const out: OverlayShape[] = [];
            for (const [a, b] of [[s0, pos - o.width / 2], [pos + o.width / 2, s1]] as const) if (b - a > 0.02) out.push({type: 'dimension', a: on(a), b: on(b), offset: 0.35, style: 'measure'});
            if (from) out.push({type: 'line', points: [from, on(pos)], dash: true, style: 'guide'});
            return out;
        },
        note: () => say(word),
    };
}

/** One side of an opening: the other one stays. */
export function sizeOpening(ctx: Context, start: PlanPointer, id: Id, side: 1 | -1): Drag {
    const o = ctx.doc.openings[id]!, wall = ctx.doc.walls[o.wallId]!, scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false});
    const fixed = o.pos - side * o.width / 2, length = scene.outlines.get(wall.id)?.length ?? dist(wall.a, wall.b);
    const others = Object.values(ctx.doc.openings).filter(x => x.wallId === wall.id && x.id !== id);
    const sizes: Mark[] = [...new Set([...(o.type === 'window-blocks' ? evenWidths(o) : openingSpecs[o.type].sizes.map(s => s[0])), ...others.map(x => x.width)])].map(at => ({at, word: 'equal', rank: 1}));
    let width = o.width, held: string | null = null, word: Word | null = null, typed = false;
    const limit = side > 0
        ? Math.min(length, ...others.filter(x => x.pos > o.pos).map(x => x.pos - x.width / 2)) - fixed
        : fixed - Math.max(0, ...others.filter(x => x.pos < o.pos).map(x => x.pos + x.width / 2));
    const clamp = (w: number) => Math.min(limit, Math.max(0.2, w));
    const from = wallAt(scene, aim(start), Infinity, wall.id)?.pos ?? o.pos + side * o.width / 2;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const at = wallAt(scene, aim(e), Infinity, wall.id);
            if (!at) return;
            const s = snapValue(o.width + (at.pos - from) * side, sizes, {...ctx.options(e), held});
            width = clamp(s.v);
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const x = d.openings[id];
            if (!x) return;
            x.width = r4(width);
            x.pos = r4(fixed + side * width / 2);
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

/** The height of the floor as the 3D view shows it: storeys that are fanned out are drawn higher than they are. It is where the ray meets it. */
export function floorSeen(e: PlanPointer, floor: number): number {
    if (!e.ray) return floor;
    const {origin: o, dir: d} = e.ray, flat = Math.hypot(d[0], d[2]), k = Math.hypot(e.p.x - o[0], e.p.y - o[2]) / flat;
    return flat > 0.02 && k < 55 ? o[1] + d[1] * k : floor;
}

/**
 * How high, as the 3D view shows it, the handles of a thing stand that hangs or stands on something; null for one on the floor
 * and in the plan: there the pointer's place on the floor is right.
 */
function raisedAt(ctx: Context, start: PlanPointer, i: Item): number | null {
    if (!start.ray || i.elevation < 0.02) return null;
    return floorSeen(start, ctx.floor) + (levelOf(ctx.doc, i.levelId)?.elevation ?? 0) - ctx.floor + i.elevation;
}

/** Turning about the middle, or about the bottom step of a stair. */
export function dragRotate(ctx: Context, start: PlanPointer, ref: EntityRef & {kind: 'item' | 'stair'}): Drag {
    const x = entityOf(ctx.doc, ref) as {x: number; y: number; rotation: number}, scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false});
    const item = ref.kind === 'item' ? ctx.doc.items[ref.id]! : null, roof = item && itemType(item.type)?.onRoof ? gripPlane(ctx.doc, item) : null;
    const up = item && !roof ? raisedAt(ctx, start, item) : null;
    // a folding stair turns about its hatch: that is what sits between the walls
    const stair = ref.kind === 'stair' ? ctx.doc.stairs[ref.id]! : null, hatch = stair && isFolding(stair) ? hatchPlace(stair) : null, middle: Pt = hatch?.c ?? x;
    let last = start.p;
    const at = (e: PlanPointer): Pt => {
        if (hatch) return atHeight(e, ctx.floor + clearOf(ctx.doc, stair!.levelId));
        if (roof) return onPlane(e, roof.plane);
        if (up === null) return e.p;
        // towards the horizon its height is out of reach: then it stays where it was
        const q = atHeight(e, up);
        return q === e.p || dist(q, x) > 30 ? last : (last = q);
    };
    const first = angleOf(sub(at(start), middle));
    let rotation = x.rotation, typed = false, held: string | null = null;
    return {
        label: t('drag.rotate'),
        move(e) {
            if (typed) return;
            const raw = x.rotation + turn(first, angleOf(sub(at(e), middle)));
            const marks: {at: number; tol: number; rank: number}[] = [{at: Math.round((raw - scene.frame) / 45) * 45 + scene.frame, tol: 7, rank: 0}];
            for (const q of scene.directions) marks.push({at: Math.round((raw - q) / 90) * 90 + q, tol: 6, rank: 0});
            const near = marks.toSorted((a, b) => Math.abs(a.at - raw) - Math.abs(b.at - raw))[0]!;
            const off = e.alt || !ctx.editor.settings.snap;
            const caught = !off && Math.abs(near.at - raw) < near.tol * (held === near.at.toFixed(1) ? TUNE.hold : 1);
            held = caught ? near.at.toFixed(1) : null;
            rotation = off ? Math.round(raw) : caught ? near.at : Math.round(raw / TUNE.turnSnap) * TUNE.turnSnap;
        },
        recipe(d) {
            const y = entityOf(d, ref) as {rotation: number} | undefined;
            if (y && hatch) Object.assign(y, atHatch({...hatch, rotation}, stair!.hatch));
            else if (y) y.rotation = Math.round((((rotation % 360) + 360) % 360) * 100) / 100;
        },
        fields: () => [{id: 'rotation', label: t('hud.rotation'), value: ((rotation % 360) + 360) % 360, unit: '°', fixed: typed}],
        set(_id, v) {
            typed = true;
            rotation = v;
        },
    };
}

/** One side of an item is pulled, the opposite one stays. */
export function sizeItem(ctx: Context, start: PlanPointer, id: Id, axis: 'w' | 'd', side: 1 | -1): Drag {
    const i = ctx.doc.items[id]!, type = itemType(i.type);
    const dir = rotate(axis === 'w' ? {x: side, y: 0} : {x: 0, y: side}, i.rotation);
    const fixed = add(i, mul(dir, -i[axis] / 2));
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', below: false});
    const min = type?.min?.[axis] ?? 0.05, max = type?.max?.[axis] ?? 20;
    const sizes: Mark[] = [...new Set((type?.sizes ?? []).map(s => s.size[axis]))].map(at => ({at, word: 'equal', rank: 1}));
    for (const x of onLevel(ctx.doc.items, i.levelId)) if (x.id !== id && x.type === i.type) sizes.push({at: x[axis], word: 'equal', rank: 1});
    const wall = freeSpace(scene, i, i, 10).find(f => dot(norm(sub(f.b, f.a)), dir) > 0.99);
    if (wall) sizes.push({at: i[axis] + dist(wall.a, wall.b), word: 'touch', rank: 0});
    // what lies on a roof is pulled along the roof
    const roof = type?.onRoof ? gripPlane(ctx.doc, i) : null;
    // a field of modules gets more of them; Alt stretches the modules themselves
    const key = type?.resized && type.pull?.[axis], now = type ? resolveParams(type, i.params) : {}, spec = type?.params?.find(p => p.id === key);
    const steps = key && spec?.type === 'number' ? Array.from({length: spec.max - spec.min + 1}, (_, k) => {
        const params = {...now, [key]: spec.min + k};
        return {n: spec.min + k, size: type.resized!(i, now, params)};
    }) : null;
    // columns more or fewer at that side; Alt widens those there are, where the system lets them be of any width
    const laid = type?.grid ? gridSteps(type, {w: i.w, d: i.d, h: i.h}, now, axis, (side > 0) !== (i.mirrored === true)) : null;
    let shaped: Shaped | null = null;
    const up = roof ? null : raisedAt(ctx, start, i), from = up === null ? null : alongRay(start, fixed, up, dir);
    let reach = i[axis];
    /** from the side that stays to the pointer; in the air from where it was grabbed, so that nothing jumps */
    const pulled = (e: PlanPointer): number => {
        if (up === null) return dot(sub(roof ? onPlane(e, roof.plane) : e.p, fixed), dir);
        const k = alongRay(e, fixed, up, dir);
        return k === null || from === null ? reach : (reach = i[axis] + k - from);
    };
    let value = i[axis], held: string | null = null, word: Word | null = null, typed = false, step: {n: number; size: ItemSize} | null = null;
    return {
        label: t('drag.size'),
        move(e) {
            if (typed) return;
            const to = pulled(e);
            shaped = null;
            if (laid?.length && !(e.alt && type!.grid!.rules(now).free)) {
                const best = laid.reduce((a, b) => (Math.abs(b.size[axis] - to) < Math.abs(a.size[axis] - to) ? b : a));
                shaped = best;
                value = best.size[axis];
                word = null;
                return;
            }
            if (steps && !e.alt) {
                const far = (s: {size: ItemSize}): number => Math.abs(s.size[axis] - to);
                step = steps.reduce((a, b) => far(b) < far(a) ? b : a);
                value = step.size[axis];
                return;
            }
            step = null;
            const s = snapValue(to, sizes, {...ctx.options(e), held});
            value = Math.min(max, Math.max(min, s.v));
            held = s.key;
            word = s.word;
        },
        recipe(d) {
            const x = d.items[id];
            if (!x) return;
            if (type?.grid) {
                if (shaped) Object.assign(x, shaped.size, {params: shaped.params});
                else sizeItemTo(x, axis, r4(value));
                // it may not be made in that size: then it stays as it is, where it is
                return void Object.assign(x, roundPt(add(fixed, mul(dir, x[axis] / 2))));
            }
            const c = roundPt(add(fixed, mul(dir, value / 2)));
            Object.assign(x, step ? step.size : {[axis]: r4(value)}, {x: c.x, y: c.y});
            if (step) x.params = {...x.params, [key!]: step.n};
        },
        fields: () => [{id: axis, label: t(axis === 'w' ? 'hud.width' : 'hud.depth'), value, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            step = null;
            shaped = null;
            value = Math.max(0.01, v);
            // as near as it can be made; the field then shows what it became
            if (type?.grid) value = sizeItemTo({...i}, axis, value)?.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) ?? value;
            word = null;
        },
        note: () => shaped && axis === 'w' ? `${gridOf(type!, shaped.params).cols.length} ×` : step ? `${step.n} ×` : say(word),
    };
}

type Outlined = 'zone' | 'room' | 'roof' | 'barrier' | 'landline';
const onARoof = (doc: HomeDoc, r: {kind: Outlined; id: Id}): boolean => r.kind === 'room' && doc.rooms[r.id]?.terrace !== undefined;
/** how high above everything's zero an outline is grabbed: a roof at its eaves, all else on the floor */
const heightOf = (ctx: Context, r: {kind: Outlined; id: Id}, p?: Pt): number => {
    const zone = r.kind === 'zone' ? ctx.doc.zones[r.id] : undefined;
    if (zone && p && isSloped(zone)) return zoneBase(ctx.doc, zone) + heightOn(slopePlane(zone), p);
    if (r.kind === 'landline') return p ? groundHeight(ctx.doc, p) : ctx.doc.landlines[r.id]!.points[0]!.z;
    const roof = r.kind === 'roof' ? ctx.doc.roofs[r.id] : undefined;
    return roof ? (levelOf(ctx.doc, roof.levelId)?.elevation ?? 0) + roof.eave : ctx.floor;
};
const pointsKey = {zone: 'polygon', room: 'polygon', roof: 'footprint', barrier: 'points', landline: 'points'} as const;
/** The areas and lines outside that can have bends. */
const shapedIn = (doc: HomeDoc, r: {kind: string; id: Id}) => (r.kind === 'zone' ? doc.zones[r.id] : r.kind === 'barrier' ? doc.barriers[r.id] : undefined);
/** the corners one can take hold of; of a path those of its middle */
export const pointsOf = (doc: HomeDoc, r: {kind: Outlined; id: Id}): ShapeNode[] => shapedIn(doc, r)?.shape ? nodesOf(shapedIn(doc, r)!) : (entityOf(doc, r) as unknown as Record<string, Pt[]>)[pointsKey[r.kind]] ?? [];
const write = (d: HomeDoc, r: {kind: Outlined; id: Id}, points: Pt[]): void => {
    const e = entityOf(d, r) as unknown as Record<string, Pt[]> | undefined, roof = r.kind === 'roof' ? d.roofs[r.id] : undefined, low = roof ? lowEdges(roof) : [], before = roof ? roof.footprint.map(p => ({x: p.x, y: p.y})) : [];
    const bent = shapedIn(d, r);
    // a corner put onto the next one is one corner
    if (bent) return putNodes(bent, points.length > (isRing(d, r) ? 3 : 2) ? points.filter((p, i) => !i || !same(p, points[i - 1]!)) : points);
    const line = r.kind === 'landline' ? d.landlines[r.id] : undefined;
    // pulled aside, every corner keeps its height
    if (line) line.points = points.map((p, i) => ({x: p.x, y: p.y, z: line.points[i]!.z}));
    else if (e) e[pointsKey[r.kind]] = points;
    if (roof) leanOn(d, roof, low, before);
};

/** its last corner is joined to its first one */
export const isRing = (doc: HomeDoc, r: {kind: Outlined; id: Id}): boolean => (r.kind === 'barrier' ? doc.barriers[r.id]?.closed : r.kind === 'landline' ? doc.landlines[r.id]?.closed : r.kind === 'zone' ? doc.zones[r.id]?.shape?.kind !== 'path' : true) ?? false;

/** A corner of an outline. */
export function dragVertex(ctx: Context, ref: {kind: Outlined; id: Id}, index: number): Drag {
    const pts = pointsOf(ctx.doc, ref), scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', skip: new Set([ref.id]), ...(gardenThing(ctx.doc, ref) ? {outside: true} : {}), ...(onARoof(ctx.doc, ref) ? {fronts: true} : {})}), height = heightOf(ctx, ref, pts[index]);
    const n = pts.length, closed = isRing(ctx.doc, ref);
    const before = pts[index - 1] ?? (closed ? pts[n - 1] : undefined), after = pts[index + 1] ?? (closed ? pts[0] : undefined);
    const extra = pts.flatMap((p, i) => i === index ? [] : [{p, word: 'point' as const, key: `v${i}`}]);
    let to = pts[index]!, held: Held | undefined, word: Word | null = null, guides: OverlayShape[] = [];
    return {
        label: t('drag.corner'),
        move(e) {
            const s = snapPoint(scene, atHeight(e, height), {...ctx.options(e, held), extra});
            ({p: to, word, guides} = s);
            held = s.held;
        },
        recipe: d => write(d, ref, pts.map((p, i) => i === index ? {...p, ...to} : p)),
        fields: () => (before ?? after) ? [{id: 'length', label: t('hud.length'), value: dist(to, (before ?? after)!), unit: 'm'}] : [],
        set(_id, v) {
            const o = before ?? after;
            if (o) to = roundPt(add(o, mul(norm(sub(to, o)), v)));
        },
        guides: () => [
            ...guides,
            ...[before, after].flatMap(p => p ? [{type: 'dimension' as const, a: p, b: to, offset: 0.3, style: 'measure' as const}] : []),
        ],
        note: () => say(word),
    };
}

/** The middle of a side is pulled out: the side becomes an arc. */
export function dragSideBend(ctx: Context, start: PlanPointer, ref: {kind: Outlined; id: Id}, index: number): Drag {
    const pts = pointsOf(ctx.doc, ref), a = pts[index]!, b = pts[(index + 1) % pts.length]!, n = leftOf(norm(sub(b, a))), half = dist(a, b) / 2, way = travel(start, heightOf(ctx, ref, middleOf(pts, index))), was = a.bulge ?? 0;
    let bow = was, held: string | null = null, word: Word | null = null, typed = false, sign = Math.sign(was) || 1;
    return {
        label: t('drag.side.bend'),
        move(e) {
            if (typed) return;
            const s = snapValue(was + dot(way(e), n), [{at: 0, word: 'straight', rank: 0}, {at: half, word: 'middle', rank: 1}, {at: -half, word: 'middle', rank: 1}], {...ctx.options(e), held});
            bow = Math.min(half, Math.max(-half, s.v));
            ({key: held, word} = s);
            if (bow) sign = Math.sign(bow);
        },
        recipe: d => write(d, ref, pts.map((p, i) => (i === index ? {...p, bulge: bow} : p))),
        fields: () => [{id: 'sagitta', label: t('hud.bow'), value: Math.abs(bow), unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            word = null;
            bow = Math.min(half, Math.abs(v)) * sign;
        },
        note: () => (shapedIn(ctx.doc, ref) && eased(pts.map((p, i) => (i === index ? {...p, bulge: bow} : p)), shapedIn(ctx.doc, ref)!) ? t('drag.side.bend.most') : say(word)),
    };
}
const eased = (nodes: ShapeNode[], e: NonNullable<ReturnType<typeof shapedIn>>): boolean => bentOutline({...(e.shape ?? {kind: 'outline'}), nodes}, 'polygon' in e || e.closed === true).eased;

/** A side of an outline moves square to itself, the neighbours stretch. */
export function dragEdge(ctx: Context, start: PlanPointer, ref: {kind: Outlined; id: Id}, index: number): Drag {
    const pts = pointsOf(ctx.doc, ref), a = pts[index]!, b = pts[(index + 1) % pts.length]!;
    const n = leftOf(norm(sub(b, a))), mid = lerp(a, b, 0.5), way = travel(start, heightOf(ctx, ref, mid));
    const scene = buildScene(ctx.doc, ctx.levelId, {walls: 'faces', skip: new Set([ref.id]), ...(gardenThing(ctx.doc, ref) ? {outside: true} : {}), ...(onARoof(ctx.doc, ref) ? {fronts: true} : {})});
    const marks: Mark[] = [];
    for (const s of scene.segments) {
        if (Math.abs(cross(norm(sub(s.b, s.a)), norm(sub(b, a)))) < 1e-3) marks.push({at: dot(sub(s.a, a), n), word: s.word, from: nearestOnSegment(mid, s.a, s.b).p});
    }
    for (const s of scene.points) marks.push({at: dot(sub(s.p, a), n), word: 'level', rank: 1, from: s.p});
    // the measure people think of: how long the neighbouring side becomes
    const prev = pts[(index + pts.length - 1) % pts.length]!;
    const along = Math.abs(dot(norm(sub(a, prev)), n)) > 0.99 ? dist(prev, a) : null, grows = dot(sub(a, prev), n) >= 0 ? 1 : -1;
    let delta = 0, held: string | null = null, word: Word | null = null, from: Pt | null = null, typed = false;
    return {
        label: t('drag.edge'),
        move(e) {
            if (typed) return;
            const s = snapValue(dot(way(e), n), marks, {...ctx.options(e), held, ...(along !== null ? {origin: -along * grows} : {})});
            delta = s.v;
            held = s.key;
            word = s.word;
            from = s.mark?.from ?? null;
        },
        recipe: d => write(d, ref, pts.map((p, i) => i === index || i === (index + 1) % pts.length ? {...p, ...roundPt(add(p, mul(n, delta)))} : p)),
        fields: () => [{id: 'size', label: t(along === null ? 'hud.move' : 'hud.length'), value: along === null ? delta : along + delta * grows, unit: 'm', fixed: typed}],
        set(_id, v) {
            typed = true;
            delta = along === null ? v : (v - along) * grows;
            from = null;
            word = null;
        },
        guides: () => from ? [{type: 'line', points: [from, add(mid, mul(n, delta))], dash: true, style: 'guide'}] : [],
        note: () => say(word),
    };
}

/** Along the eaves and up the slope. */
export function dragOnRoof(ctx: Context, start: PlanPointer, ref: {kind: 'dormer' | 'roofWindow'; id: Id}): Drag {
    const x = entityOf(ctx.doc, ref)!, roof = ctx.doc.roofs[x.roofId]!, a = roof.footprint[x.edge]!, b = roof.footprint[(x.edge + 1) % roof.footprint.length]!;
    const d = norm(sub(b, a)), {from, to: end} = slopeSpan(roof, x.edge), way = travel(start), inward = mul(leftOf(d), signedArea(roof.footprint) > 0 ? -1 : 1);
    const pitch = roof.edges[x.edge]?.pitch ?? 38, top = 'setback' in x ? Math.max(x.setback, dormerLimit(x, roof)) : Infinity;
    const peers = [...Object.values(ctx.doc.dormers), ...Object.values(ctx.doc.roofWindows)].filter(p => p.roofId === roof.id && p.edge === x.edge && p.id !== x.id);
    const marks: Mark[] = [{at: (from + end) / 2, word: 'middle', rank: 1}, ...peers.map(p => ({at: p.along, word: 'level' as const, rank: 1})), ...peers.map(p => ({at: from + end - p.along, word: 'gap' as const, rank: 1}))];
    for (const p of otherStoreysOpenings(ctx, ctx.levelId)) if (Math.abs(cross(d, sub(p, a))) < 0.8) marks.push({at: dot(sub(p, a), d), word: 'window', rank: 1});
    // one in the attic stays above the floor there
    const least = 'sill' in x ? Math.min(x.sill, windowStorey(ctx.doc, x)?.up ?? 0) : 0;
    let along = x.along, up = 0, held: string | null = null, word: Word | null = null;
    return {
        label: t('drag.move'),
        move(e) {
            const v = way(e), s = snapValue(x.along + dot(v, d), marks, {...ctx.options(e), held});
            along = Math.min(end - x.width / 2, Math.max(from + x.width / 2, s.v));
            held = s.key;
            word = s.word;
            up = snapValue(dot(v, inward), [], {...ctx.options(e), held: null}).v;
        },
        recipe(doc) {
            const y = entityOf(doc, ref);
            if (!y) return;
            y.along = r4(along);
            if ('setback' in y && (y.kind === 'cut' || hasDoor(y))) y.setback = r4(Math.min(top, Math.max(0, y.setback + up)));
            else if ('setback' in y) {
                // a dormer keeps its height above the tiles when it goes up the slope
                const to = r4(Math.min(top, Math.max(0, y.setback + up)));
                const by = (to - y.setback) * Math.tan(pitch * Math.PI / 180);
                y.eave = r4(y.eave + by);
                liftWindows(y, by);
                y.setback = to;
            } else y.sill = r4(Math.max(least, y.sill + up * Math.tan(pitch * Math.PI / 180)));
        },
        fields: () => [{id: 'along', label: t('hud.along'), value: along - from - x.width / 2, unit: 'm'}],
        set: (_id, v) => { along = from + v + x.width / 2; },
        note: () => say(word),
    };
}

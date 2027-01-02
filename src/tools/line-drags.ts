// What happens when a pipe, a hose or a cable is pulled at one of its points or pieces. What is laid with corners keeps them: an upright piece
// goes along as a whole and a level run stays level. Alt moves the point alone and takes an end off its thing; Shift moves up and down in 3D.
import {lineSpec} from '../catalog/tech.ts';
import {dist3, isUpright} from '../geom/lines.ts';
import {add, cross, dist, dot, leftOf, lerp, mul, norm, r4, roundPt, same, sub} from '../geom/vec.ts';
import {t} from '../i18n/index.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LineEnd, LinePoint, Pt} from '../model/types.ts';
import {atThing, heightened, stackOf, tidy} from '../model/commands/index.ts';
import {faceOf, laidOf, offFace, offRing, overheadAt, wallOf} from '../geom/line-faces.ts';
import {ceilingAt} from '../geom/on-roof.ts';
import {alongRay, atHeight, notes, say} from './base.ts';
import {routeOnto, routeToPort} from '../geom/line-route.ts';
import {travel, type Context, type Drag} from './drags.ts';
import {groundAt, isOutside} from '../geom/line-way.ts';
import {Catcher, catchShapes, groundUnder, lineScene, onGround, spotUnder, usualHeights, type Catch} from './line-snap.ts';
import {riseOf} from './shape.ts';
import {snapPoint, snapValue, type Held, type Mark, type SnapPoint, type SnapScene, type Word} from './snap.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

/** Heights a point likes: those of its neighbours, and where such lines usually run. */
const heightMarks = (ctx: Context, l: Line, skip: (i: number) => boolean): Mark[] => [
    ...l.points.flatMap((p, i): Mark[] => (skip(i) ? [] : [{at: p.z, word: 'sameHeight', rank: 0}])), ...usualHeights(ctx.doc, l.levelId, l), {at: r4(l.diameter / 2), word: 'floor', rank: 1},
];
const write = (d: HomeDoc, id: Id, points: LinePoint[]): void => { const l = d.lines[id]; if (l) l.points = points; };

/** One point of the line. An end finds ports, things and other lines, as while drawing. */
export function dragLinePoint(ctx: Context, start: PlanPointer, id: Id, index: number): Drag {
    const l = ctx.doc.lines[id]!, me = l.points[index]!, floor = levelOf(ctx.doc, l.levelId)?.elevation ?? 0, last = l.points.length - 1;
    const end = index === 0 ? 'from' as const : index === last ? 'to' as const : null, [lo, hi] = stackOf(l.points, index);
    // what a thing holds does not come along when another point is pulled
    const goes = (k: number): boolean => k === index || (k >= lo && k <= hi && !atThing(l, k));
    const inner = end ? l.points[end === 'from' ? 1 : last - 1]! : me, laid = onGround(ctx.doc, l, index), rise = riseOf(start, me);
    const catcher = new Catcher(ctx.doc, l.levelId, l, i => ctx.editor.shows(i), x => ctx.editor.showsLine(x)), scenes = new Map<boolean, SnapScene>();
    const others: SnapPoint[] = l.points.flatMap((p, i) => (goes(i) ? [] : [{p, word: 'point' as const, key: `v${i}`}]));
    // along the lines of its neighbours it stays square
    let to: LinePoint = me, alone = false, lifted: number | null = null, caught: Catch | null = null, held: Held | undefined, heldZ: string | null = null, word: Word | null = null, guides: OverlayShape[] = [], ref: PlanPointer = start;
    let typed = false;
    // on a wall it stays on the wall, under a slope under the slope
    const wall = laid || l.kind === 'radio' ? null : faceOf(ctx.doc, l.levelId, me, l.diameter), off = wall?.off ?? offFace(l.diameter, laidOf(ctx.doc, l) ?? 'on');
    const over = overheadAt(ctx.doc, l.levelId, me, off), hangs = !laid && over !== null && Math.abs(over - me.z) < 0.003;
    const height = (p: Pt): number => (laid ? groundAt(ctx.doc, l.levelId, p, l.diameter) : hangs ? overheadAt(ctx.doc, l.levelId, p, off) ?? me.z : me.z);
    let route: LinePoint[] | null = null, heldS: string | null = null;
    /** Along the wall and up it at once; at an end the wall may be another one, or the ceiling, or the floor. */
    const onFace = (e: PlanPointer): boolean => {
        const spot = end ? spotUnder(ctx.doc, l.levelId, e, off) : null, at = end ? spot?.at : wall;
        if (!at || !e.ray) {
            if (!end || !spot) return false;
            const s = snapPoint(lineScene(ctx.doc, l.levelId, off, false), spot.p, {...ctx.options(e), pxPerM: spot.px, from: inner}), z = spot.kind === 'overhead' ? overheadAt(ctx.doc, l.levelId, s.p, off) ?? spot.z : spot.z;
            [to, word, guides, route] = [{...s.p, z}, s.word, s.guides, routeOnto(ctx.doc, l.levelId, off, inner, {...spot, p: s.p, z}, alone)];
            return true;
        }
        const run = offRing(at.ring.points, off), a = run[at.side]!, long = dist(a, run[(at.side + 1) % run.length]!), n = leftOf(at.dir), {origin: o, dir: d} = e.ray, den = d[0] * n.x + d[2] * n.y;
        const k = ((a.x - o[0]) * n.x + (a.y - o[2]) * n.y) / den, q = {x: o[0] + d[0] * k, y: o[2] + d[2] * k}, px = spot?.px ?? e.pxPerM;
        if (!spot && !(k > 0 && Math.abs(den) > 0.02)) return true;
        const along = (p: Pt): number => dot(sub(p, a), at.dir), here = (p: Pt): boolean => Math.abs(cross(at.dir, sub(p, a))) < 0.003, marks: Mark[] = [{at: 0, word: 'corner', rank: 0}, {at: long, word: 'corner', rank: 0}];
        l.points.forEach((p, i) => { if (!goes(i) && here(p)) marks.push({at: along(p), word: 'upright', rank: 0, from: p}); });
        const o2 = {...ctx.options(e), pxPerM: px}, s = snapValue(along(spot?.p ?? q), marks, {...o2, held: heldS, origin: here(inner) && end ? along(inner) : along(at.ring.points[at.side]!)});
        const high = ceilingAt(ctx.doc, l.levelId, me) ?? 2.5, h = snapValue(spot?.z ?? o[1] + d[1] * k - floor, [...heightMarks(ctx, l, i => i === index || (i >= lo && i <= hi)), {at: r4(high - off), word: 'ceiling', rank: 1}], {...o2, held: heldZ});
        [heldS, heldZ, word] = [s.key, h.key, s.word ?? h.word];
        // in a corner it is on two walls: only up and down
        const corner = !end && (along(me) < 0.002 || along(me) > long - 0.002), p = corner ? me : roundPt(add(a, mul(at.dir, Math.min(long, Math.max(0, s.v)))));
        to = {x: p.x, y: p.y, z: r4(h.v)};
        route = end ? routeOnto(ctx.doc, l.levelId, off, inner, {kind: 'wall', p, z: to.z, at}, alone) : heightened({...l, points: l.points.map((v, i) => (goes(i) && (!alone || i === index) ? {...v, x: p.x, y: p.y} : v))}, index, to.z, alone);
        ctx.editor.holdWall(wallOf(ctx.doc, l.levelId, at, p));
        return true;
    };
    const points = (): LinePoint[] => {
        if (route && end) return tidy(end === 'to' ? [...l.points.slice(0, last), ...route] : [...route.toReversed(), ...l.points.slice(1)]);
        if (route) return tidy(route);
        if (lifted !== null) return tidy(heightened(end && l[end] ? {...l, [end]: undefined} : l, index, lifted, alone));
        const next = l.points.map((p, k) => (k === index ? to : goes(k) && !alone ? {...p, x: to.x, y: to.y} : {...p}));
        // the run comes at its own height, and goes up or down to what it was put on
        if (caught && lo === hi && Math.abs(caught.p.z - me.z) > 0.02 && lineSpec(l).kind !== 'radio') {
            const foot: LinePoint = {x: to.x, y: to.y, z: height(to)};
            next.splice(end === 'from' ? 1 : last, 0, foot);
        }
        return tidy(next);
    };
    return {
        label: t('drag.line.point'),
        move(e) {
            ref = e;
            alone = e.alt;
            if (typed) return;
            guides = [];
            word = null;
            route = null;
            if (e.view === '3d' && e.shift) {
                const s = snapValue(me.z + rise(e), heightMarks(ctx, l, i => i === index), {...ctx.options(e), held: heldZ});
                [lifted, heldZ, word] = [r4(s.v), s.key, s.word];
                caught = null;
                return;
            }
            lifted = null;
            const o = ctx.options(e, held);
            caught = end && !o.off ? catcher.find(e, {skip: id, run: l.kind === 'radio' ? me.z : inner.z, held: caught?.key, last: inner, ...(l[end === 'from' ? 'to' : 'from'] ? {from: l[end === 'from' ? 'to' : 'from']!} : {})}) : null;
            if (caught) {
                to = caught.p;
                if (e.view === '3d' && !laid) route = routeToPort(ctx.doc, l.levelId, off, inner, to);
                return;
            }
            if (e.view === '3d' && !laid && l.kind !== 'radio' && (end || wall) && onFace(e)) return;
            const p = laid ? groundUnder(ctx.doc, l.levelId, e, l.diameter) : atHeight(e, floor + me.z), out = isOutside(ctx.doc, l.levelId, p);
            if (!scenes.has(out)) scenes.set(out, lineScene(ctx.doc, l.levelId, l.diameter / 2, out));
            const s = snapPoint(scenes.get(out)!, p, {...o, extra: others});
            ({word, guides} = s);
            held = s.held;
            to = {...s.p, z: height(s.p)};
            guides = guides.map(g => ({...g, elevation: to.z}) as OverlayShape);
        },
        recipe(d) {
            const x = d.lines[id];
            if (!x) return;
            x.points = points();
            if (!end || (lifted === null && same(to, me) && !caught)) return;
            const now: LineEnd | undefined = lifted === null ? caught?.end : undefined;
            if (now) x[end] = {...now};
            // a hop through the air has nothing to hold on to but its things
            else if (l.kind !== 'radio') delete x[end];
            else x.points = l.points.map(p => ({...p}));
        },
        fields: () => {
            const n = l.points[index - 1] ?? l.points[index + 1];
            const z = lifted ?? to.z;
            return [...(n && lifted === null && !isUpright(n, to) ? [{id: 'length', label: t('hud.length'), value: dist3(n, to), unit: 'm' as const}] : []), {id: 'height', label: t('hud.height'), value: z, unit: 'm' as const, fixed: typed && lifted !== null}];
        },
        set(which, v) {
            typed = true;
            caught = null;
            guides = [];
            word = null;
            route = null;
            if (which === 'height') {
                lifted = r4(v);
                return;
            }
            const n = l.points[index - 1] ?? l.points[index + 1], flat = n && dist(n, to);
            if (n && flat) to = {...roundPt(add(n, mul(norm(sub(to, n)), Math.sqrt(Math.max(1e-4, v ** 2 - (to.z - n.z) ** 2))))), z: to.z};
        },
        guides: () => [
            ...(end ? catchShapes(catcher.ports(ref, id), caught, ref) : []), ...guides,
            ...(lifted !== null ? [{type: 'dimension' as const, a: me, b: me, offset: 0.25, elevation: Math.min(0, lifted), elevationB: Math.max(0, lifted), style: 'measure' as const}]
                : [l.points[lo - 1], l.points[hi + 1]].flatMap(p => (p && !route && dist(p, to) > 0.01 ? [{type: 'dimension' as const, a: p, b: to, offset: 0.3, elevation: p.z, elevationB: to.z, style: 'measure' as const}] : []))),
        ],
        note: () => notes(caught?.name ?? say(word), alone && t('drag.line.alone')),
    };
}

/** A whole piece, square to itself; with Shift in 3D up and down. */
export function dragLinePiece(ctx: Context, start: PlanPointer, id: Id, index: number): Drag {
    const l = ctx.doc.lines[id]!, a = l.points[index]!, b = l.points[index + 1]!, floor = levelOf(ctx.doc, l.levelId)?.elevation ?? 0;
    const mid = lerp(a, b, 0.5), z0 = (a.z + b.z) / 2, n = leftOf(norm(sub(b, a))), way = travel(start, floor + z0), rise = riseOf(start, mid), level = Math.abs(a.z - b.z) < 1e-4;
    const [lo] = stackOf(l.points, index), [, hi] = stackOf(l.points, index + 1), scene = lineScene(ctx.doc, l.levelId, l.diameter / 2, isOutside(ctx.doc, l.levelId, mid)), marks: Mark[] = [];
    for (const s of scene.segments) if (Math.abs(cross(norm(sub(s.b, s.a)), norm(sub(b, a)))) < 1e-3) marks.push({at: dot(sub(s.a, a), n), word: s.word, from: lerp(s.a, s.b, 0.5)});
    l.points.forEach((p, i) => { if (i < lo || i > hi) marks.push({at: dot(sub(p, a), n), word: 'level', rank: 1, from: p}); });
    const fast = [...Array(hi - lo + 1).keys()].some(k => atThing(l, lo + k)), prev = l.points[lo - 1], along = prev && Math.abs(dot(norm(sub(a, prev)), n)) > 0.99 ? dist(prev, a) : null, grows = prev && dot(sub(a, prev), n) >= 0 ? 1 : -1;
    const wall = faceOf(ctx.doc, l.levelId, mid, l.diameter, norm(sub(b, a))), onWall = !!wall && Math.abs(cross(wall.dir, norm(sub(b, a)))) < 0.01;
    let by = 0, lifted: number | null = null, held: string | null = null, heldZ: string | null = null, word: Word | null = null, from: Pt | null = null, typed = false;
    return {
        label: t('drag.line.piece'),
        move(e) {
            if (typed) return;
            // on a wall it goes up and down on it
            if (e.view === '3d' && (e.shift || onWall)) {
                if (wall) ctx.editor.holdWall(wallOf(ctx.doc, l.levelId, wall, mid));
                const s = snapValue(a.z + rise(e), heightMarks(ctx, l, i => i === index || i === index + 1), {...ctx.options(e), held: heldZ});
                [lifted, heldZ, word, from] = [r4(s.v), s.key, s.word, null];
                return;
            }
            lifted = null;
            if (fast) return;
            const s = snapValue(dot(way(e), n), marks, {...ctx.options(e), held, ...(along !== null ? {origin: -along * grows} : {})});
            [by, held, word, from] = [s.v, s.key, s.word, s.mark?.from ?? null];
        },
        recipe(d) {
            if (lifted !== null) return write(d, id, level ? tidy(heightened(l, index, lifted)) : tidy(l.points.map((p, i) => (i === index || i === index + 1 ? {...p, z: r4(p.z + lifted! - a.z)} : {...p}))));
            const lay = (p: LinePoint, i: number): LinePoint => {
                const q = roundPt(add(p, mul(n, by)));
                return {...q, z: onGround(ctx.doc, l, i) ? groundAt(ctx.doc, l.levelId, q, l.diameter) : p.z};
            };
            write(d, id, tidy(l.points.map((p, i) => (i >= lo && i <= hi ? lay(p, i) : {...p}))));
        },
        fields: () => lifted !== null ? [{id: 'height', label: t('hud.height'), value: lifted, unit: 'm', fixed: typed}]
            : [{id: 'size', label: t(along === null ? 'hud.move' : 'hud.length'), value: along === null ? by : along + by * grows, unit: 'm', fixed: typed}],
        set(which, v) {
            typed = true;
            word = null;
            from = null;
            if (which === 'height') lifted = r4(v);
            else by = along === null ? v : (v - along) * grows;
        },
        guides: () => from ? [{type: 'line', points: [from, add(mid, mul(n, by))], dash: true, style: 'guide', elevation: z0}] : [],
        note: () => say(word),
    };
}

/** An upright piece, along its wall; away from walls anywhere. */
export function dragLineRiser(ctx: Context, start: PlanPointer, id: Id, index: number): Drag {
    const l = ctx.doc.lines[id]!, me = l.points[index]!, [lo, hi] = stackOf(l.points, index), floor = levelOf(ctx.doc, l.levelId)?.elevation ?? 0, z = (me.z + l.points[index + 1]!.z) / 2;
    const wall = faceOf(ctx.doc, l.levelId, me, l.diameter), way = travel(start, floor + z), run = wall ? offRing(wall.ring.points, wall.off) : [], a = wall ? run[wall.side]! : me, long = wall ? dist(a, run[(wall.side + 1) % run.length]!) : 0;
    const s0 = wall ? dot(sub(me, a), wall.dir) : 0, from = wall ? alongRay(start, me, floor + z, wall.dir) : null, marks: Mark[] = [{at: 0, word: 'corner'}, {at: long, word: 'corner'}, ...(wall ? l.points.flatMap((p, i): Mark[] => (i >= lo && i <= hi ? [] : [{at: dot(sub(p, a), wall.dir), word: 'level', rank: 1, from: p}])) : [])];
    let to: Pt = me, held: string | null = null, word: Word | null = null, typed = false;
    return {
        label: t('drag.line.piece'),
        move(e) {
            if (typed) return;
            if (!wall) {
                to = roundPt(add(me, way(e)));
                return;
            }
            ctx.editor.holdWall(wallOf(ctx.doc, l.levelId, wall, me));
            const now = alongRay(e, me, floor + z, wall.dir);
            if (from === null || now === null) return;
            const s = snapValue(s0 + now - from, marks, {...ctx.options(e), held, origin: s0});
            [held, word] = [s.key, s.word];
            to = roundPt(add(a, mul(wall.dir, Math.min(long, Math.max(0, s.v)))));
        },
        recipe: d => write(d, id, tidy(l.points.map((p, i) => (i >= lo && i <= hi ? {...p, x: to.x, y: to.y} : {...p})))),
        fields: () => [{id: 'move', label: t('hud.move'), value: dist(me, to), unit: 'm', fixed: typed}],
        set(_which, v) {
            const d = dist(me, to) > 1e-4 ? norm(sub(to, me)) : wall?.dir ?? {x: 1, y: 0};
            typed = true;
            to = roundPt(add(me, mul(d, v)));
        },
        guides: () => [],
        note: () => say(word),
    };
}

// Pulling walls and corners: one thing moves, the house follows.
import {add, cross, dist, dot, leftOf, mul, norm, r4, rotate, roundPt, same, signedArea, sub} from '../../geom/vec.ts';
import type {HomeDoc, Id, Item, Opening, Pt, Roof, Wall} from '../types.ts';
import {keepOnePlane, lowEdges, onSpan} from '../../geom/roof.ts';
import {stairLayoutOf} from '../../geom/stairs.ts';
import {clone, newId} from '../doc.ts';
import {
    axisAt, axisLength, axisSegments, collectChain, dirOf, extentOf, inBody, LINE_TOL, openingsOf, otherEnd, outerSide, parallel, planLine,
    plainWall, plainWalls, TOUCH, type End, type LinePlan,
} from './lines.ts';

/**
 * How much goes along: 'house' = the same outer wall line on every storey, the roofs, terraces, furniture and stairs at the wall (default);
 * 'level' = the same, but this storey only (Shift); 'walls' = only the given walls (Alt): what is
 * joined to them stretches, the rest of their line, the other storeys and the roof stay.
 */
export type Scope = 'house' | 'level' | 'walls';

export interface MoveResult {
    /** how far it really went; less than asked when something was in the way */
    delta: number;
    clamped: boolean;
    /** every wall that changed */
    walls: Id[];
}
const NOTHING: MoveResult = {delta: 0, clamped: false, walls: []};

/** The plan corners of an item. */
export function itemCorners(i: Pick<Item, 'x' | 'y' | 'w' | 'd' | 'rotation'>): Pt[] {
    return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const)
        .map(([u, v]) => add({x: i.x, y: i.y}, rotate({x: (u * i.w) / 2, y: (v * i.d) / 2}, i.rotation)));
}

interface Face {
    /** offset from the origin along the normal */
    off: number;
    from: number;
    to: number;
}
interface Affected {
    levelId: Id;
    walls: Wall[];
    chain: Wall[];
    /** faces of the chain that look outdoors */
    outer: Face[];
}

/**
 * Moves the whole line the walls belong to by `delta` metres, square to itself: positive = to the LEFT of the first wall (a → b).
 * Joined walls stretch, partitions that end there follow, openings stay where they are in the world. Stops before anything collides.
 */
export function moveWallLine(draft: HomeDoc, wallIds: readonly Id[], delta: number, opts: {scope?: Scope} = {}): MoveResult {
    const scope = opts.scope ?? 'house';
    const seed = draft.walls[wallIds[0] ?? ''];
    if (!seed || !Number.isFinite(delta) || Math.abs(delta) < 1e-9) return NOTHING;
    const first = plainWall(seed), d = dirOf(first), n = leftOf(d), origin = first.a;
    const affected = affectedLevels(draft, first, wallIds, scope, origin, d, n);
    const widths = (id: Id) => openingsOf(draft, id).reduce((s, o) => s + o.width, 0);
    let plans = affected.map(a => planLine(a.walls, a.chain, n, delta > 0 ? 1 : -1, widths));
    const range = () => [Math.max(...plans.map(p => p.min)), Math.min(...plans.map(p => p.max))] as const;
    const [min, max] = range();
    let go = Math.min(max, Math.max(min, delta));
    // pushed (nearly) flush with the wall beyond a step: the step disappears, an L becomes a rectangle
    const step = plans.flatMap(p => p.steps).filter(s => s.at * delta > 0 && Math.abs(delta) > (Math.abs(s.at) + Math.abs(go)) / 2)
        .toSorted((p, q) => Math.abs(p.at) - Math.abs(q.at))[0];
    const gone = new Set<Id>();
    if (step && Math.abs(go) < Math.abs(step.at)) {
        const at = plans.flatMap(p => p.steps).filter(s => Math.abs(s.at - step.at) < 0.002);
        const trial = new Set(at.map(s => s.id)), before = plans;
        plans = affected.map(a => planLine(a.walls, a.chain, n, delta > 0 ? 1 : -1, widths, trial));
        const [lo, hi] = range();
        if (step.at >= lo && step.at <= hi) {
            go = step.at;
            for (const id of trial) gone.add(id);
        } else plans = before;
    }
    const clamped = Math.abs(go - delta) > 1e-6;
    if (Math.abs(go) < 1e-9) return {delta: 0, clamped, walls: []};

    const changed = new Set<Id>();
    affected.forEach((a, i) => {
        followThings(draft, a, origin, d, n, go);
        followDimensions(draft, a, origin, d, n, go);
        for (const id of applyPlan(draft, a.walls, plans[i]!, n, go)) changed.add(id);
    });
    if (scope === 'walls') for (const id of bridge(draft, first.levelId, affected[0]!.chain)) changed.add(id);
    for (const id of gone) {
        delete draft.walls[id];
        changed.delete(id);
    }
    followOutlines(draft, affected, scope, origin, d, n, go);
    return {delta: go, clamped, walls: [...changed]};
}

/** The range a wall line can be moved in, for handles that want to show where they stop. */
export function wallLineRange(doc: HomeDoc, wallIds: readonly Id[], scope: 'house' | 'level' = 'house'): {min: number; max: number} {
    const seed = doc.walls[wallIds[0] ?? ''];
    if (!seed) return {min: 0, max: 0};
    const first = plainWall(seed), d = dirOf(first), n = leftOf(d);
    const widths = (id: Id) => openingsOf(doc, id).reduce((s, o) => s + o.width, 0);
    const plans = affectedLevels(doc, first, wallIds, scope, first.a, d, n).map(a => planLine(a.walls, a.chain, n, 1, widths));
    return {min: Math.max(...plans.map(p => p.min)), max: Math.min(...plans.map(p => p.max))};
}

/**
 * A wall that left its line alone: where the line went on, a short wall across keeps the corner closed, unless a wall that
 * stands there already reaches both ends. `before`: the walls as they were.
 */
function bridge(draft: HomeDoc, levelId: Id, before: readonly Wall[]): Id[] {
    const out: Id[] = [];
    for (const old of before) for (const end of ['a', 'b'] as const) {
        const p = old[end], now = draft.walls[old.id]![end], q = {x: now.x, y: now.y};
        if (same(p, q)) continue;
        const others = plainWalls(draft, levelId).filter(w => w.id !== old.id), touches = (w: Wall, x: Pt) => same(w.a, x) || same(w.b, x) || inBody(x, w);
        const left = others.some(w => parallel(dirOf(w), dirOf(old)) && (same(w.a, p) || same(w.b, p)));
        if (!left || others.some(w => touches(w, p) && touches(w, q))) continue;
        const {a: _a, b: _b, id: _id, name: _name, sagitta: _s, heightB: _h, baseB: _f, ...like} = clone(old);
        const id = newId('wall');
        // drawn on in the same direction, so that inside stays inside
        draft.walls[id] = {...like, id, ...(end === 'a' ? {a: {...p}, b: q} : {a: q, b: {...p}})};
        out.push(id);
    }
    return out;
}

const overlap = (f: {from: number; to: number}, g: {from: number; to: number}): number => Math.min(f.to, g.to) - Math.max(f.from, g.from);

function affectedLevels(doc: HomeDoc, first: Wall, ids: readonly Id[], scope: Scope, origin: Pt, d: Pt, n: Pt): Affected[] {
    const make = (levelId: Id, walls: Wall[], chain: Wall[]): Affected => {
        const segments = axisSegments(walls);
        const outer: Face[] = [];
        for (const w of chain) {
            const side = outerSide(walls, w, segments);
            if (!side) continue;
            const s = (side === 'left') === dot(leftOf(dirOf(w)), n) > 0 ? 1 : -1;
            const [from, to] = extentOf([w.a, w.b], origin, d);
            outer.push({off: dot(sub(w.a, origin), n) + (s * w.thickness) / 2, from, to});
        }
        return {levelId, walls, chain, outer};
    };
    const walls = plainWalls(doc, first.levelId), line = collectChain(walls, ids);
    // one wall alone: the rest of its line neither moves nor is in the way
    if (scope === 'walls') return [make(first.levelId, walls.filter(w => ids.includes(w.id) || !line.includes(w)), line.filter(w => ids.includes(w.id)))];
    const own = make(first.levelId, walls, line);
    const out = [own];
    if (scope !== 'house' || own.outer.length === 0) return out;
    for (const l of doc.levels) {
        if (l.id === first.levelId) continue;
        const there = plainWalls(doc, l.id);
        const segments = axisSegments(there);
        const seeds = there.filter(w => {
            if (!parallel(dirOf(w), d) || w.sagitta) return false;
            const off = dot(sub(w.a, origin), n);
            const [from, to] = extentOf([w.a, w.b], origin, d);
            // the same axis, or another thickness but flush outside
            const near = own.outer.some(f => overlap(f, {from, to}) > 0.1
                && (Math.abs(off) <= LINE_TOL || Math.abs(Math.abs(off - f.off) - w.thickness / 2) <= LINE_TOL));
            return near && outerSide(there, w, segments) !== null;
        });
        if (seeds.length === 0) continue;
        const chain: Wall[] = [];
        for (const s of seeds) if (!chain.includes(s)) chain.push(...collectChain(there, [s.id]).filter(w => !chain.includes(w)));
        out.push(make(l.id, there, chain));
    }
    return out;
}

function applyPlan(draft: HomeDoc, walls: readonly Wall[], plan: LinePlan, n: Pt, delta: number): Id[] {
    const moved = new Map<Id, Partial<Record<End, Pt>>>();
    for (const e of plan.ends) {
        const w = walls.find(q => q.id === e.id)!;
        moved.set(e.id, {...moved.get(e.id), [e.end]: roundPt(add(w[e.end], mul(e.v, delta)))});
    }
    const chain = new Set(plan.chain.map(w => w.id));
    for (const [id, m] of moved) setEnds(draft, id, m, chain.has(id) ? mul(n, delta) : {x: 0, y: 0});
    return [...moved.keys()];
}

/** Moves a wall's ends; its openings stay in the world (shifted by `shift`) and are pushed only as far as they would hang out. */
export function setEnds(draft: HomeDoc, id: Id, ends: Partial<Record<End, Pt>>, shift: Pt = {x: 0, y: 0}): void {
    const w = draft.walls[id];
    if (!w) return;
    const old = plainWall(w), list = openingsOf(draft, id);
    if (ends.a) w.a = roundPt(ends.a);
    if (ends.b) w.b = roundPt(ends.b);
    if (list.length === 0) return;
    const now = plainWall(w), L = axisLength(now), oldL = axisLength(old);
    const turned = Math.abs(cross(dirOf(old), dirOf(now))) > 1e-4 || !!old.sagitta;
    for (const o of list) {
        if (!turned) o.pos = r4(dot(sub(add(axisAt(old, o.pos).p, shift), now.a), dirOf(now)));
        // a wall that turned has no "same place": keep the distance to the end that stayed
        else if (ends.a && !ends.b) o.pos = r4(L - (oldL - o.pos));
        else if (ends.a && ends.b) o.pos = r4((o.pos * L) / (oldL || 1));
    }
    fitOpenings(list, L);
}

/** Back into the wall, without pushing one opening into another. Touches nothing when everything fits. */
export function fitOpenings(list: Opening[], L: number): void {
    const sorted = list.toSorted((p, q) => p.pos - q.pos);
    if (sorted.every(o => o.pos - o.width / 2 >= -1e-6 && o.pos + o.width / 2 <= L + 1e-6)) return;
    const beside = (o: Opening, p: Opening) => o.sill < p.sill + p.height - 1e-6 && p.sill < o.sill + o.height - 1e-6;
    sorted.forEach((o, i) => {
        const from = Math.max(0, ...sorted.slice(0, i).filter(p => beside(o, p)).map(p => p.pos + p.width / 2));
        o.pos = r4(Math.max(o.pos, from + o.width / 2));
    });
    for (let i = sorted.length - 1; i >= 0; i--) {
        const o = sorted[i]!;
        const to = Math.min(L, ...sorted.slice(i + 1).filter(p => beside(o, p)).map(p => p.pos - p.width / 2));
        o.pos = r4(Math.min(o.pos, to - o.width / 2));
    }
}

/** What touches a face of the chain on this level; pipes and cables on it follow by themselves (`followWalls`). A stair between two walls stays with the one that does not move. */
function followThings(draft: HomeDoc, a: Affected, origin: Pt, d: Pt, n: Pt, delta: number): void {
    /** On which side of one of the walls it stands: 1 = the one n points to. */
    const sideOf = (c: readonly Pt[], walls: readonly Wall[]): Set<1 | -1> => {
        const [lo, hi] = extentOf(c, origin, n), [from, to] = extentOf(c, origin, d), out = new Set<1 | -1>();
        for (const w of walls) {
            const off = dot(sub(w.a, origin), n), h = w.thickness / 2, [f, t] = extentOf([w.a, w.b], origin, d);
            if (overlap({from, to}, {from: f, to: t}) <= 0.01) continue;
            if (Math.abs(lo - off - h) <= TOUCH) out.add(1);
            if (Math.abs(off - h - hi) <= TOUCH) out.add(-1);
        }
        return out;
    };
    const go = (thing: {x: number; y: number}): void => {
        thing.x = r4(thing.x + n.x * delta);
        thing.y = r4(thing.y + n.y * delta);
    };
    for (const item of Object.values(draft.items)) {
        if (item.levelId === a.levelId && !item.locked && sideOf(itemCorners(item), a.chain).size) go(item);
    }
    const others = a.walls.filter(w => !a.chain.includes(w) && !w.sagitta && parallel(dirOf(w), d));
    for (const stair of Object.values(draft.stairs)) {
        if (stair.levelId !== a.levelId || stair.locked) continue;
        const outline = stairLayoutOf(draft, stair).outline, at = sideOf(outline, a.chain), held = sideOf(outline, others);
        if (at.size === 1 && !held.has(at.has(1) ? -1 : 1)) go(stair);
    }
}

function followDimensions(draft: HomeDoc, a: Affected, origin: Pt, d: Pt, n: Pt, delta: number): void {
    const on = (p: Pt) => a.chain.some(w => {
        const [f, t] = extentOf([w.a, w.b], origin, d), s = dot(sub(p, origin), d);
        return Math.abs(dot(sub(p, w.a), n)) <= w.thickness / 2 + LINE_TOL && s >= f - w.thickness && s <= t + w.thickness;
    });
    for (const m of Object.values(draft.dimensions)) {
        if (m.levelId !== a.levelId || m.locked) continue;
        for (const e of ['a', 'b'] as const) if (on(m[e])) m[e] = roundPt(add(m[e], mul(n, delta)));
    }
}

/** Roofs, terraces, lawns, fences: outlines that lie on the outer face. */
function followOutlines(draft: HomeDoc, affected: readonly Affected[], scope: Scope, origin: Pt, d: Pt, n: Pt, delta: number): void {
    const edgesOn = (poly: readonly Pt[], faces: readonly Face[], share: number): number[] => {
        const out: number[] = [];
        poly.forEach((p, i) => {
            const q = poly[(i + 1) % poly.length]!, l = dist(p, q);
            if (l < 0.01 || !parallel(norm(sub(q, p)), d)) return;
            const off = dot(sub(p, origin), n), [from, to] = extentOf([p, q], origin, d);
            const covered = faces.filter(f => Math.abs(f.off - off) <= LINE_TOL).reduce((s, f) => s + Math.max(0, overlap(f, {from, to})), 0);
            if (covered > Math.max(0.1, share * l)) out.push(i);
        });
        return out;
    };
    const all = affected.flatMap(a => a.outer);
    for (const roof of Object.values(draft.roofs)) {
        if (roof.locked || scope === 'walls' || (scope === 'level' && roof.levelId !== affected[0]!.levelId)) continue;
        const edges = edgesOn(roof.footprint, all, 0);
        if (edges.length === 0) continue;
        const next = moveEdges(roof.footprint, edges, n, delta, true);
        if (next) setFootprint(draft, roof, next);
    }
    for (const a of affected) {
        const areas = [...Object.values(draft.zones), ...Object.values(draft.rooms).filter(r => !r.auto)]
            .filter(z => z.levelId === a.levelId && !z.locked);
        for (const z of areas) {
            const edges = edgesOn(z.polygon, a.outer, 0.5);
            if (edges.length === 0) continue;
            // squeezed to nothing: rather push it away as a whole
            z.polygon = moveEdges(z.polygon, edges, n, delta) ?? z.polygon.map(p => roundPt(add(p, mul(n, delta))));
        }
        for (const b of Object.values(draft.barriers)) {
            if (b.levelId !== a.levelId || b.locked) continue;
            const old = b.points.map(p => ({x: p.x, y: p.y}));
            const next = old.map((p, i) => {
                const s = dot(sub(p, origin), d), off = dot(sub(p, origin), n);
                if (!a.outer.some(f => Math.abs(f.off - off) <= TOUCH && s >= f.from - 0.3 && s <= f.to + 0.3)) return p;
                const near = old[i === 0 ? 1 : i - 1];
                const e = near && !same(near, p) ? norm(sub(near, p)) : n, k = dot(e, n);
                return roundPt(add(p, mul(Math.abs(k) > 0.17 ? mul(e, 1 / k) : n, delta)));
            });
            if (next.some((p, i) => p !== old[i])) b.points = next;
        }
    }
}

/**
 * Moves edges of an outline (all on one line) along n; the neighbours keep their direction. Null when it would collapse. With `steps`
 * an edge may shrink to nothing: its two points are the same then (`setFootprint` cleans that up).
 */
export function moveEdges(poly: readonly Pt[], edges: readonly number[], n: Pt, delta: number, steps = false): Pt[] | null {
    const N = poly.length, at = (i: number) => poly[(i + N) % N]!;
    const along = (i: number) => norm(sub(at(i + 1), at(i)));
    const set = new Set(edges);
    // edges that go on in the same line belong to it
    for (let grew = true; grew;) {
        grew = false;
        for (const i of Array.from(set)) for (const j of [(i + 1) % N, (i + N - 1) % N]) {
            if (set.has(j) || !parallel(along(j), along(i))) continue;
            set.add(j);
            grew = true;
        }
    }
    const out = poly.map((p, i) => {
        const prev = (i + N - 1) % N;
        const here = set.has(i), before = set.has(prev);
        if (!here && !before) return {x: p.x, y: p.y};
        if (here && before) return roundPt(add(p, mul(n, delta)));
        const e = here ? along(prev) : along(i), k = dot(e, n);
        return roundPt(add(p, mul(Math.abs(k) > 0.05 ? mul(e, 1 / k) : n, delta)));
    });
    const ok = out.every((p, i) => {
        const q = out[(i + 1) % N]!;
        return (dot(sub(at(i + 1), at(i)), sub(q, p)) > 0 && dist(p, q) > 0.05) || (steps && dist(p, q) < 0.002);
    });
    return ok ? out : null;
}

/** After a lean-to roof with these low edges has got another outline than `before` it is still one plane, and dormers and windows stay where they are on it. */
export function leanOn(draft: HomeDoc, roof: Roof, was: readonly number[], before: readonly Pt[]): void {
    const stay = keepOnePlane(roof, was), to = stay[0];
    if (to === undefined || stay === was) return;
    const fp = roof.footprint, a = fp[to]!, d = norm(sub(fp[(to + 1) % fp.length]!, a)), inward = mul(leftOf(d), signedArea(fp) > 0 ? -1 : 1);
    for (const x of [...Object.values(draft.dormers), ...Object.values(draft.roofWindows)]) {
        if (x.roofId !== roof.id || !was.includes(x.edge) || stay.includes(x.edge)) continue;
        const off = sub(before[x.edge]!, a);
        x.along = r4(x.along + dot(off, d));
        if ('setback' in x) x.setback = r4(Math.max(0, x.setback + dot(off, inward)));
        x.edge = to;
    }
}
/** A new footprint with the same edges; dormers and roof windows stay where they are along the eaves. */
export function setFootprint(draft: HomeDoc, roof: Roof, next: readonly Pt[]): void {
    const old = roof.footprint.map(p => ({x: p.x, y: p.y})), low = lowEdges(roof);
    roof.footprint = next.map(roundPt);
    leanOn(draft, roof, low, old);
    for (const x of [...Object.values(draft.dormers), ...Object.values(draft.roofWindows)]) {
        if (x.roofId !== roof.id) continue;
        const a = old[x.edge], b = old[(x.edge + 1) % old.length], c = next[x.edge], e = next[(x.edge + 1) % next.length];
        if (!a || !b || !c || !e) continue;
        const along = x.along + dot(sub(a, c), norm(sub(b, a)));
        x.along = r4(onSpan(roof, x.edge, along, x.width));
    }
    dropSteps(draft, roof);
}

/** Takes edges without length out of a footprint and joins the two that then lie in one line, if they are alike. */
function dropSteps(draft: HomeDoc, roof: Roof): void {
    const on = [...Object.values(draft.dormers), ...Object.values(draft.roofWindows)].filter(x => x.roofId === roof.id);
    for (let i = 0; i < roof.footprint.length && roof.footprint.length > 3; i++) {
        const N = roof.footprint.length, p = roof.footprint[i]!;
        if (dist(p, roof.footprint[(i + 1) % N]!) >= 0.002) continue;
        // what sat on the vanished edge has nothing left to sit on
        for (const x of on) if (x.edge === i) {
            delete draft.dormers[x.id];
            delete draft.roofWindows[x.id];
        }
        roof.footprint.splice(i, 1);
        roof.edges.splice(i, 1);
        for (const x of on) if (x.edge > i) x.edge--;
        const M = N - 1, k = i % M, before = (k + M - 1) % M;
        const a = roof.footprint[before]!, b = roof.footprint[k]!, c = roof.footprint[(k + 1) % M]!, e = roof.edges[before]!, f = roof.edges[k]!;
        if (M > 3 && parallel(norm(sub(b, a)), norm(sub(c, b))) && e.type === f.type && e.pitch === f.pitch) {
            const l = dist(a, b);
            for (const x of on) if (x.edge === k) x.along = r4(x.along + l);
            roof.footprint.splice(k, 1);
            roof.edges.splice(k, 1);
            for (const x of on) {
                if (x.edge === k) x.edge = before;
                if (x.edge > k) x.edge--;
            }
        }
        i = -1;
    }
}

// ---------------------------------------------------------------- corners

export interface CornerRef { wallId: Id; end: End }

/** The wall ends that meet at a point. */
export const cornerAt = (doc: HomeDoc, levelId: Id, p: Pt): CornerRef[] =>
    Object.values(doc.walls).filter(w => w.levelId === levelId)
        .flatMap(w => (['a', 'b'] as const).filter(e => same(w[e], p)).map(end => ({wallId: w.id, end})));

/**
 * Pulls a corner to `to`. 'square' (default): both walls there move as lines, so every angle stays. 'free': only the corner moves,
 * its walls turn. A free end always moves freely.
 */
export function moveCorner(draft: HomeDoc, corner: CornerRef, to: Pt, opts: {mode?: 'square' | 'free'; scope?: Scope} = {}): {p: Pt; clamped: boolean} {
    const w = draft.walls[corner.wallId];
    if (!w) return {p: to, clamped: false};
    const from = {x: w[corner.end].x, y: w[corner.end].y}, scope = opts.scope ?? 'house';
    const here = cornerAt(draft, w.levelId, from).map(r => draft.walls[r.wallId]!);
    if (here.some(q => q.locked)) return {p: from, clamped: true};
    const mine = dirOf(w);
    const crosses = (q: Wall) => q.id !== w.id && Math.abs(cross(dirOf(q), mine)) > 0.17;
    const other = here.find(crosses)
        ?? Object.values(draft.walls).find(q => q.levelId === w.levelId && crosses(q) && inBody(from, plainWall(q)));
    if ((opts.mode ?? 'square') === 'square' && scope !== 'walls' && other && !w.sagitta && !other.sagitta) {
        const v = sub(to, from), n1 = leftOf(mine), n2 = leftOf(dirOf(other));
        const first = moveWallLine(draft, [w.id], dot(v, n1), {scope});
        const second = moveWallLine(draft, [other.id], dot(v, n2), {scope});
        // pushed flush with the wall beyond a step, the wall itself may be gone
        const now = draft.walls[w.id]?.[corner.end];
        if (!now) return {p: to, clamped: true};
        return {p: {x: now.x, y: now.y}, clamped: first.clamped || second.clamped};
    }

    // free: this corner, the same corner on the other storeys, the roof's corner above it
    const levels = scope === 'house' && here.length > 1 ? draft.levels.map(l => l.id) : [w.levelId];
    const refs = scope === 'walls' ? [corner] : levels.flatMap(l => cornerAt(draft, l, from));
    if (refs.some(r => dist(draft.walls[r.wallId]![otherEnd(r.end)], to) < 0.1)) return {p: from, clamped: true};
    const rounded = roundPt(to), before = plainWalls(draft, w.levelId);
    const outside = here.length > 1 && outerSide(before, before.find(q => q.id === w.id)!) !== null;
    for (const r of refs) {
        const old = plainWall(draft.walls[r.wallId]!);
        // partitions that end in this wall's body stay on its axis
        const guests = scope === 'walls' ? [] : Object.values(draft.walls)
            .filter(g => g.levelId === old.levelId && g.id !== old.id)
            .flatMap(g => (['a', 'b'] as const).filter(e => inBody(g[e], old))
                .map(e => ({g, e, t: dot(sub(g[e], old.a), dirOf(old)) / dist(old.a, old.b)})));
        setEnds(draft, r.wallId, {[r.end]: rounded});
        const now = plainWall(draft.walls[r.wallId]!);
        for (const {g, e, t} of guests) {
            const gd = dirOf(g), wd = dirOf(now), den = cross(gd, wd);
            const p = Math.abs(den) > 0.17 ? add(g[e], mul(gd, cross(sub(now.a, g[e]), wd) / den)) : add(now.a, mul(sub(now.b, now.a), t));
            setEnds(draft, g.id, {[e]: p});
        }
    }
    if (outside && scope !== 'walls') for (const roof of Object.values(draft.roofs)) {
        if (roof.locked || (scope === 'level' && roof.levelId !== w.levelId)) continue;
        const i = roof.footprint.findIndex(p => dist(p, from) <= w.thickness * 0.75 + LINE_TOL);
        if (i >= 0) setFootprint(draft, roof, roof.footprint.map((p, k) => (k === i ? add(p, sub(rounded, from)) : p)));
    }
    return {p: rounded, clamped: false};
}

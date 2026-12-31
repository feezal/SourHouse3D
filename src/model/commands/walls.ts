// Drawing walls: chains, rectangles that share walls with their neighbours, splitting and merging.
import {add, cross, dist, dot, EPS_JOIN, leftOf, lineIntersect, mul, nearestOnSegment, norm, r4, rotate, roundPt, same, sub} from '../../geom/vec.ts';
import {footOf, hangs} from '../../geom/hanging.ts';
import {DEFAULTS, newId} from '../doc.ts';
import type {HomeDoc, Id, Pt, Wall} from '../types.ts';
import {axisSegments, dirOf, enclosed, extentOf, inBody, isStraight, LINE_TOL, openingsOf, parallel, plainWall, plainWalls} from './lines.ts';

export type WallProps = Partial<Pick<Wall, 'thickness' | 'height' | 'heightB' | 'base' | 'baseB' | 'toRoof' | 'ownHeight' | 'finishLeft' | 'finishRight' | 'finishTop' | 'name'>>;

export interface AddedWalls {
    /** the new ones */
    walls: Id[];
    /** walls that were there and serve the new shape too */
    shared: Id[];
}

/** Shorter pieces that lie wholly inside another wall are not worth being a wall. */
const STUB = 0.3;

/** One straight piece, minus what is already built there; pieces end where they cross other walls. */
function addSegment(draft: HomeDoc, levelId: Id, a: Pt, b: Pt, props: WallProps, out: AddedWalls, keep: (mid: Pt) => boolean = () => true): void {
    const L = dist(a, b);
    if (L < 0.01) return;
    const d = norm(sub(b, a)), n = leftOf(d);
    const cuts = [0, L], taken: [number, number][] = [];
    for (const w of plainWalls(draft, levelId)) {
        if (!isStraight(w)) continue;
        if (parallel(dirOf(w), d)) {
            // under a wall that hangs there is room for one that stands
            if (hangs(w) && !hangs(props)) continue;
            if (Math.abs(dot(sub(w.a, a), n)) > 2 * EPS_JOIN || Math.abs(dot(sub(w.b, a), n)) > 2 * EPS_JOIN) continue;
            const [from, to] = extentOf([w.a, w.b], a, d);
            if (Math.min(to, L) - Math.max(from, 0) < 0.01) continue;
            taken.push([from, to]);
            cuts.push(from, to);
            if (!out.shared.includes(w.id) && !out.walls.includes(w.id)) out.shared.push(w.id);
        } else {
            const x = lineIntersect(a, d, w.a, dirOf(w));
            // a wall that only touches this line joins it; one that runs through cuts it in two
            if (x && x.t > 0.01 && x.t < L - 0.01 && x.u > w.thickness / 2 + 0.01 && x.u < dist(w.a, w.b) - w.thickness / 2 - 0.01) cuts.push(x.t);
        }
    }
    // what is left over between a shared wall's end and our corner, when it lies inside a wall that stands there already
    const before = plainWalls(draft, levelId).filter(w => !out.walls.includes(w.id));
    const inWall = (p: Pt) => before.some(w => isStraight(w) && !parallel(dirOf(w), d) && nearestOnSegment(p, w.a, w.b).d < w.thickness / 2 + 1e-3);
    const at = cuts.filter(t => t >= -1e-9 && t <= L + 1e-9).toSorted((p, q) => p - q);
    let from = at[0]!;
    for (const to of at.slice(1)) {
        if (to - from < 0.01) continue;
        const mid = (from + to) / 2;
        const stub = to - from < STUB && inWall(add(a, mul(d, from))) && inWall(add(a, mul(d, to)));
        if (!stub && !taken.some(([p, q]) => mid > p && mid < q) && keep(add(a, mul(d, mid)))) {
            const id = newId('wall');
            draft.walls[id] = {
                id, levelId, thickness: DEFAULTS.wallThickness, ...props,
                a: roundPt(from === 0 ? a : add(a, mul(d, from))), b: roundPt(to === L ? b : add(a, mul(d, to))),
            };
            out.walls.push(id);
        }
        from = to;
    }
}

/** A line of points moved sideways by `off` to the left, corners mitred. */
export function offsetChain(points: readonly Pt[], off: number, closed = false): Pt[] {
    const N = points.length;
    if (N < 2 || off === 0) return points.map(p => ({...p}));
    const seg = (i: number) => {
        const p = points[(i + N) % N]!, q = points[(i + 1 + N) % N]!, d = norm(sub(q, p));
        return {p: add(p, mul(leftOf(d), off)), q: add(q, mul(leftOf(d), off)), d};
    };
    return points.map((_, i) => {
        if (!closed && i === 0) return seg(0).p;
        if (!closed && i === N - 1) return seg(N - 2).q;
        const s = seg(i - 1), t = seg(i);
        const x = lineIntersect(s.p, s.d, t.p, t.d)?.p;
        // a chain that turns back almost on itself has its corner kilometres away
        return x && dist(x, points[i]!) <= Math.abs(off) * 20 + 1e-6 ? x : t.p;
    });
}

export interface ChainOptions extends WallProps {
    closed?: boolean;
    /** what the points are: the axis (default), or the wall's left or right face seen along the chain */
    line?: 'axis' | 'left' | 'right';
}

/** Walls along the points. An end at (or within 2 cm of) another wall's body goes on to its axis, so that the two are joined. */
export function addWallChain(draft: HomeDoc, levelId: Id, points: readonly Pt[], opts: ChainOptions = {}): AddedWalls {
    const {closed: wantClosed, line = 'axis', ...props} = opts;
    const t = props.thickness ?? DEFAULTS.wallThickness;
    let pts = points.filter((p, i) => i === 0 || !same(p, points[i - 1]!));
    const closed = (wantClosed ?? false) || (pts.length > 3 && same(pts[0]!, pts.at(-1)!));
    if (closed && pts.length > 1 && same(pts[0]!, pts.at(-1)!)) pts = pts.slice(0, -1);
    const out: AddedWalls = {walls: [], shared: []};
    if (pts.length < 2) return out;
    pts = offsetChain(pts, line === 'axis' ? 0 : line === 'left' ? -t / 2 : t / 2, closed && pts.length > 2);
    if (!(closed && pts.length > 2)) {
        const walls = plainWalls(draft, levelId);
        const N = pts.length;
        for (const [i, k] of [[0, 1], [N - 1, N - 2]] as const) pts[i] = joinPoint(walls, pts[i]!, pts[k]!);
    }
    const N = pts.length;
    for (let i = 0; i < (closed && N > 2 ? N : N - 1); i++) addSegment(draft, levelId, pts[i]!, pts[(i + 1) % N]!, props, out);
    return out;
}

/** Where a wall coming from `from` has to end so that it is joined to what is at p. */
function joinPoint(walls: readonly Wall[], p: Pt, from: Pt): Pt {
    for (const w of walls) for (const q of [w.a, w.b]) if (same(p, q)) return q;
    const d = norm(sub(p, from));
    for (const w of walls) {
        if (!inBody(p, w, LINE_TOL) || !isStraight(w) || Math.abs(cross(dirOf(w), d)) < 0.17) continue;
        const x = lineIntersect(from, d, w.a, dirOf(w));
        if (x && dist(x.p, p) < w.thickness * 2) return x.p;
    }
    return p;
}

/** x, y = the corner with the smallest coordinates (before turning); `rotation` turns it about its centre. */
export interface Rect { x: number; y: number; w: number; h: number; rotation?: number }

/** The four corners: top left, top right, bottom right, bottom left. */
export function rectPoints(r: Rect): Pt[] {
    const c = {x: r.x + r.w / 2, y: r.y + r.h / 2};
    return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => add(c, rotate({x: (u * r.w) / 2, y: (v * r.h) / 2}, r.rotation ?? 0)));
}
/** The rectangle between two opposite corners. */
export const rectOf = (p: Pt, q: Pt): Rect => ({x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y)});

export interface RectangleOptions extends WallProps {
    /** what the rectangle measures: the clear inside (default), the axes, or the outside */
    line?: 'inside' | 'axis' | 'outside';
    /** leave out what would stand inside a house that is already there (house blocks) */
    outsideOnly?: boolean;
}

/** A rectangular room. A side that lies in an existing wall uses that wall instead of building a second one. */
export function addRectangle(draft: HomeDoc, levelId: Id, rect: Rect, opts: RectangleOptions = {}): AddedWalls {
    const {line = 'inside', outsideOnly = false, ...props} = opts;
    const t = props.thickness ?? DEFAULTS.wallThickness;
    const out: AddedWalls = {walls: [], shared: []};
    if (rect.w < 0.05 || rect.h < 0.05) return out;
    const c = rectPoints(rect), walls = plainWalls(draft, levelId);
    const sides = c.map((p, i) => {
        const q = c[(i + 1) % 4]!, d = norm(sub(q, p)), outward = leftOf(d);
        let best: {off: number; far: number} | null = null;
        for (const w of walls) {
            if (!isStraight(w) || !parallel(dirOf(w), d)) continue;
            const off = dot(sub(w.a, p), outward), [from, to] = extentOf([w.a, w.b], p, d);
            if (Math.abs(off) > w.thickness / 2 + LINE_TOL || Math.min(to, dist(p, q)) - Math.max(from, 0) < 0.1) continue;
            if (!best || Math.abs(off) < best.far) best = {off, far: Math.abs(off)};
        }
        const own = line === 'inside' ? t / 2 : line === 'outside' ? -t / 2 : 0;
        return {p: add(p, mul(outward, best?.off ?? own)), d};
    });
    const corners = sides.map((s, i) => {
        const before = sides[(i + 3) % 4]!;
        return lineIntersect(before.p, before.d, s.p, s.d)!.p;
    });
    const segments = outsideOnly ? axisSegments(walls) : [];
    corners.forEach((p, i) => addSegment(draft, levelId, p, corners[(i + 1) % 4]!, props, out,
        outsideOnly && walls.length ? mid => !enclosed(mid, segments) : undefined));
    return out;
}

/** Cuts a wall in two at a distance from its a. Openings go to the part they stand in. Null when there is no room for a cut. */
export function splitWall(draft: HomeDoc, wallId: Id, at: number): [Id, Id] | null {
    const w = draft.walls[wallId];
    if (!w || !isStraight(w) || w.locked) return null;
    const L = dist(w.a, w.b);
    if (at < 0.05 || at > L - 0.05) return null;
    const list = openingsOf(draft, wallId);
    if (list.some(o => Math.abs(o.pos - at) < o.width / 2)) return null;
    const cut = roundPt(add(w.a, mul(dirOf(w), at))), id = newId('wall');
    const {heightB, baseB, ...rest} = plainWall(w), [f0, f1] = footOf(w), low = baseB === undefined ? undefined : r4(f0 + ((f1 - f0) * at) / L);
    const h = w.height, mid = heightB !== undefined && h !== undefined ? r4(h + ((heightB - h) * at) / L) : undefined;
    draft.walls[id] = {...rest, id, a: {...cut}, b: {x: w.b.x, y: w.b.y}, ...(mid !== undefined ? {height: mid, heightB: heightB!} : {}), ...(low !== undefined ? {base: low, baseB: baseB!} : {})};
    w.b = cut;
    if (mid !== undefined) w.heightB = mid;
    if (low !== undefined) w.baseB = low;
    const first = dist(w.a, w.b);
    for (const o of list) if (o.pos > at) {
        o.wallId = id;
        o.pos = r4(o.pos - first);
    }
    return [wallId, id];
}

/** Joins walls that go on in one line and look the same into one. Returns how many disappeared. */
export function mergeCollinear(draft: HomeDoc, wallIds: readonly Id[]): number {
    const look = (w: Wall) => JSON.stringify([w.thickness, w.height, w.heightB, w.base ?? 0, w.baseB, w.toRoof, w.ownHeight, w.finishTop, w.locked, w.hidden]);
    let gone = 0;
    const list = [...wallIds];
    for (let again = true; again;) {
        again = false;
        for (const p of list) for (const q of list) {
            const v = draft.walls[p], w = draft.walls[q];
            if (!v || !w || p === q || v.levelId !== w.levelId || !isStraight(v) || !isStraight(w) || look(v) !== look(w) || v.heightB !== undefined || v.baseB !== undefined) continue;
            if (!same(v.b, w.a) && !same(v.b, w.b)) continue;
            const turned = same(v.b, w.b);
            const d = dirOf(v);
            if (!parallel(d, dirOf(w)) || dot(d, dirOf(w)) > 0 === turned) continue;
            const [left, right] = turned ? [w.finishRight, w.finishLeft] : [w.finishLeft, w.finishRight];
            if (JSON.stringify([v.finishLeft, v.finishRight]) !== JSON.stringify([left, right])) continue;
            const Lv = dist(v.a, v.b), Lw = dist(w.a, w.b);
            for (const o of openingsOf(draft, w.id)) {
                o.wallId = v.id;
                o.pos = r4(Lv + (turned ? Lw - o.pos : o.pos));
                if (turned) {
                    o.flipSide = !o.flipSide;
                    o.flipHinge = !o.flipHinge;
                }
            }
            const end = turned ? w.a : w.b;
            v.b = {x: end.x, y: end.y};
            delete draft.walls[w.id];
            gone++;
            again = true;
        }
    }
    return gone;
}

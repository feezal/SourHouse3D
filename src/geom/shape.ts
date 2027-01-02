// Curved outlines. What a person draws are corners, bends and the line of a path (`Shape`); everything else in the program reads plain points.
// This module makes the points, and finds the corners again after somebody has changed the points alone (moved, turned, mirrored, stretched).
import type {Barrier, Pt, Shape, ShapeNode, Zone} from '../model/types.ts';
import {add, cross, dist, dot, leftOf, lerp, lineIntersect, mul, nearestOnSegment, norm, r4, roundPt, same, sub} from './vec.ts';

/** how far the points may be off the drawn curve */
const FINE = 0.005;
/** over this length a path widens at its end */
const FLARE = 1.1;

/** The points between a and b on the arc whose middle is `s` to the left of the chord. They lie a hair outside of it, so that the area is exact. */
export function arcBetween(a: Pt, b: Pt, s: number, fine = FINE): Pt[] {
    const c = dist(a, b), h = Math.abs(s);
    if (h < 1e-5 || c < 1e-5) return [];
    const r = (c * c / 4 + h * h) / (2 * h), turn = 4 * Math.atan(2 * h / c), n = Math.min(64, Math.max(2, Math.ceil(turn / (2 * Math.acos(Math.max(0.5, 1 - fine / r))))));
    const u = mul(sub(b, a), 1 / c), v = mul(leftOf(u), Math.sign(s)), m = add(lerp(a, b, 0.5), mul(v, h - r)), d = turn / n;
    // the fan from the middle: (n - 2) R² + 2 r R = turn r² / sin d
    const want = turn * r * r / Math.sin(d), R = n > 2 ? (Math.sqrt(r * r + (n - 2) * want) - r) / (n - 2) : want / (2 * r);
    return Array.from({length: n - 1}, (_, i) => { const w = -turn / 2 + d * (i + 1); return add(m, add(mul(u, R * Math.sin(w)), mul(v, R * Math.cos(w)))); });
}

export interface Corner { /** from here to there the corner is round */ from: Pt; to: Pt; radius: number; sagitta: number }
/** How a corner with a radius is rounded; a radius for which the sides are too short is as large as they let it. */
function cornerAt(nodes: readonly ShapeNode[], i: number, closed: boolean): Corner | null {
    const N = nodes.length, n = nodes[i]!, at = (k: number): ShapeNode | undefined => (closed ? nodes[(k + N) % N] : nodes[k]), p = at(i - 1), q = at(i + 1);
    if (!n.radius || !p || !q || p.bulge || n.bulge) return null;
    const tangent = (a: Pt, b: Pt, c: Pt, r: number): number => { const u = norm(sub(a, b)), v = norm(sub(c, b)); return r / Math.tan(Math.acos(Math.min(1, Math.max(-1, dot(u, v)))) / 2 || 1e9); };
    const need = tangent(p, n, q, n.radius), u = norm(sub(p, n)), v = norm(sub(q, n));
    if (!(need > 1e-5) || need > 1e6) return null;
    // two round corners share the side between them as they need it
    const share = (m: ShapeNode, k: number): number => {
        const l = dist(n, m), a = at(k - 1), b = at(k + 1), other = m.radius && a && b && !a.bulge && !m.bulge ? tangent(a, m, b, m.radius) : 0;
        return need + other <= l ? 1 : l / (need + other);
    };
    const t = need * Math.min(share(p, i - 1), share(q, i + 1)), from = add(n, mul(u, t)), to = add(n, mul(v, t)), radius = n.radius * (t / need), half = dist(from, to) / 2;
    const h = radius - Math.sqrt(Math.max(0, radius * radius - half * half));
    return {from, to, radius, sagitta: cross(sub(n, p), sub(q, n)) > 0 ? h : -h};
}
/** What of its radius a corner can have. */
export const radiusAt = (s: Shape, i: number, closed: boolean): number => cornerAt(s.nodes, i, closed && s.kind === 'outline')?.radius ?? 0;

/** Where the arc of a round corner has its middle, and the centre it goes round. */
export function roundAt(s: Shape, i: number, closed: boolean): {mid: Pt; centre: Pt} | null {
    const c = cornerAt(s.nodes, i, closed && s.kind === 'outline');
    if (!c) return null;
    const out = mul(leftOf(norm(sub(c.to, c.from))), Math.sign(c.sagitta)), mid = add(lerp(c.from, c.to, 0.5), mul(out, Math.abs(c.sagitta)));
    return {mid, centre: add(mid, mul(out, -c.radius))};
}

interface Traced { points: Pt[]; /** of each node the points it became, first and last */ of: [number, number][] }
function trace(nodes: readonly ShapeNode[], closed: boolean, fine?: number): Traced {
    const points: Pt[] = [], of: [number, number][] = [], N = nodes.length;
    nodes.forEach((n, i) => {
        const c = cornerAt(nodes, i, closed), first = points.length, q = nodes[i + 1] ?? (closed ? nodes[0] : undefined);
        if (c) points.push(c.from, ...arcBetween(c.from, c.to, c.sagitta, fine), c.to);
        else points.push({x: n.x, y: n.y});
        of.push([first, points.length - 1]);
        if (q && n.bulge && N > 1) points.push(...arcBetween(n, q, n.bulge, fine));
    });
    return {points, of};
}

export interface PathLine { /** the middle */ points: Pt[]; half: number[]; /** metres from its beginning */ s: number[]; left: Pt[]; right: Pt[] }
/** The middle of a path and its two edges, point by point. */
export function pathLine(shape: Shape & {kind: 'path'}): PathLine {
    const w = shape.width / 2, N = shape.nodes.length;
    // a corner sharper than the path is wide has no round inner side: it stays a corner
    let points = trace(shape.nodes.map((n, i) => (n.radius && (cornerAt(shape.nodes, i, false)?.radius ?? 0) < w * 1.02 ? {x: n.x, y: n.y, ...(n.bulge ? {bulge: n.bulge} : {})} : n)), false).points.filter((p, i, all) => !i || dist(p, all[i - 1]!) > 1e-4);
    const wide = [shape.start, shape.end];
    if (wide.some(Boolean) && N > 1) points = points.flatMap((p, i) => {
        const q = points[i + 1], k = q ? Math.ceil(dist(p, q) / 0.14) : 1, along = (x: Pt): number => Math.min(shape.start ? dist(x, points[0]!) : 9, shape.end ? dist(x, points.at(-1)!) : 9);
        return q ? Array.from({length: k}, (_, j) => lerp(p, q, j / k)).filter((x, j) => !j || along(x) < FLARE + 0.14) : [p];
    });
    const s: number[] = [0];
    for (let i = 1; i < points.length; i++) s.push(s[i - 1]! + dist(points[i]!, points[i - 1]!));
    const total = s.at(-1)!, ease = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return 1 - t * t * (3 - 2 * t); };
    const half = s.map(x => Math.max(w, ...(shape.start ? [w + (shape.start / 2 - w) * ease(x / FLARE)] : []), ...(shape.end ? [w + (shape.end / 2 - w) * ease((total - x) / FLARE)] : [])));
    const side = (k: number): Pt[] => points.map((p, i) => {
        const before = points[i - 1], after = points[i + 1], u = before && norm(sub(p, before)), v = after && norm(sub(after, p)), a = leftOf(u ?? v ?? {x: 1, y: 0}), b = leftOf(v ?? u ?? {x: 1, y: 0});
        return add(p, mul(add(a, b), k * half[i]! / Math.max(0.3, 1 + dot(a, b))));
    });
    return {points, half, s, left: side(1), right: side(-1)};
}
function ofPath(shape: Shape & {kind: 'path'}): Pt[] {
    const l = pathLine(shape), cap = (a: Pt, b: Pt): Pt[] => (shape.ends === 'round' ? arcBetween(a, b, dist(a, b) / 2) : []);
    // clockwise round the path, so the outside of every cap is to the left
    return [...l.left, ...cap(l.left.at(-1)!, l.right.at(-1)!), ...l.right.toReversed(), ...cap(l.right[0]!, l.left[0]!)];
}

/** No two sides of it meet but in their common corner. */
export function simple(points: readonly Pt[], closed = true): boolean {
    const n = points.length, last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
        const a = points[i]!, b = points[(i + 1) % n]!, x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y), d = sub(b, a);
        for (let j = i + 2; j < last; j++) {
            if (closed && i === 0 && j === n - 1) continue;
            const c = points[j]!, e = points[(j + 1) % n]!;
            if (Math.min(c.x, e.x) > x1 || Math.max(c.x, e.x) < x0 || Math.min(c.y, e.y) > y1 || Math.max(c.y, e.y) < y0) continue;
            const f = sub(e, c), k = cross(d, f);
            if (Math.abs(k) < 1e-12) continue;
            const t = cross(sub(c, a), f) / k, u = cross(sub(c, a), d) / k;
            if (t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9) return false;
        }
    }
    return true;
}

export interface Outline { points: Pt[]; /** as drawn it would cross itself: it is less bent, or ends earlier */ eased: boolean }
/** The points of a shape. A bend that would make it cross itself is taken back as far as needed: there is always something sound to build. */
export function outlineOf(shape: Shape, closed = true): Outline {
    const ring = shape.kind === 'path' || closed, make = (s: Shape): Pt[] => {
        const all = (s.kind === 'path' ? ofPath(s) : trace(s.nodes, closed).points).map(roundPt);
        return all.filter((p, i) => !same(p, all[(i + all.length - 1) % all.length]!, 2e-4) || (!ring && !i));
    };
    for (const k of [1, 0.8, 0.6, 0.4, 0.2, 0]) {
        const points = make(k === 1 ? shape : {...shape, nodes: shape.nodes.map(n => ({...n, ...(n.bulge ? {bulge: n.bulge * k} : {}), ...(n.radius ? {radius: n.radius * k} : {})}))});
        if (simple(points, ring)) return {points, eased: k < 1};
    }
    if (shape.kind === 'path') for (let n = shape.nodes.length - 1; n > 1; n--) {
        const points = make({...shape, nodes: shape.nodes.slice(0, n)});
        if (simple(points)) return {points, eased: true};
    }
    return {points: make({...shape, nodes: shape.nodes.map(({x, y}) => ({x, y}))}), eased: true};
}

/**
 * A bent fence, wall or hedge as it is built: in straight pieces, as a fence really goes round a bend from post to post. The finer points of the
 * document would give it a post every few centimetres.
 */
export function asBuilt(b: Barrier): Barrier {
    if (b.shape?.kind !== 'outline') return b;
    const closed = b.closed === true;
    return outlineOf(b.shape, closed).eased ? b : {...b, points: trace(b.shape.nodes, closed, b.kind === 'wall' || b.kind === 'hedge' ? 0.012 : 0.03).points};
}

/** A node with what it needs and nothing more. */
export const nodeOf = (n: ShapeNode): ShapeNode => ({x: r4(n.x), y: r4(n.y), ...(n.bulge && Math.abs(n.bulge) > 0.004 ? {bulge: r4(n.bulge)} : {}), ...(n.radius && n.radius > 0.004 ? {radius: r4(n.radius)} : {})});
type Shaped = Pick<Zone, 'polygon' | 'shape'> | Pick<Barrier, 'points' | 'closed' | 'shape'>;
const pointsIn = (e: Shaped): readonly Pt[] => ('polygon' in e ? e.polygon : e.points);
const isClosed = (e: Shaped): boolean => ('polygon' in e ? true : e.closed === true);
/** Gives an area or a fence its corners and bends; without any bend the points say it all, and nothing else is kept. */
export function putShape(e: Shaped, shape: Shape): void {
    const s: Shape = {...shape, nodes: shape.nodes.map(nodeOf)};
    const points = outlineOf(s, isClosed(e)).points;
    if (s.kind === 'path' || s.nodes.some(n => n.bulge || n.radius)) e.shape = s;
    else delete e.shape;
    if ('polygon' in e) e.polygon = points;
    else e.points = points;
}
/** The corners somebody drew: of a straight outline its points. */
export const nodesOf = (e: Shaped): ShapeNode[] => (e.shape ? e.shape.nodes.map(n => ({...n})) : pointsIn(e).map(p => ({x: p.x, y: p.y})));
/** The same outline with its corners somewhere else. */
export const putNodes = (e: Shaped, nodes: readonly ShapeNode[]): void => putShape(e, e.shape ? {...(JSON.parse(JSON.stringify(e.shape)) as Shape), nodes: [...nodes]} : {kind: 'outline', nodes: [...nodes]});
/** The middle of the side that begins at a node, bent or not. */
export function middleOf(nodes: readonly ShapeNode[], i: number): Pt {
    const a = nodes[i]!, b = nodes[(i + 1) % nodes.length]!;
    return add(lerp(a, b, 0.5), mul(leftOf(norm(sub(b, a))), a.bulge ?? 0));
}

/** The one move, turn, mirroring and even scaling that takes the points `a` to `b`, if there is one. */
function similar(a: readonly Pt[], b: readonly Pt[]): {to: (p: Pt) => Pt; scale: number; mirrored: boolean} | null {
    const mean = (l: readonly Pt[]): Pt => mul(l.reduce(add, {x: 0, y: 0}), 1 / l.length), p = mean(a), q = mean(b);
    for (const mirrored of [false, true]) {
        const from = (x: Pt): Pt => { const d = sub(x, p); return mirrored ? {x: -d.x, y: d.y} : d; };
        let c = 0, s = 0, n = 0;
        a.forEach((x, i) => { const d = from(x), e = sub(b[i]!, q); c += dot(d, e); s += cross(d, e); n += dot(d, d); });
        if (n < 1e-9) return null;
        c /= n;
        s /= n;
        const to = (x: Pt): Pt => { const d = from(x); return add(q, {x: d.x * c - d.y * s, y: d.x * s + d.y * c}); }, scale = Math.hypot(c, s);
        if (scale > 1e-3 && a.every((x, i) => dist(to(x), b[i]!) < 6e-4)) return {to, scale: Math.abs(scale - 1) < 2e-4 ? 1 : scale, mirrored};
    }
    return null;
}
/**
 * After somebody has written the points alone: the corners and bends that belong to them. Undefined: it has become something else, and the points
 * are all that is known.
 */
export function refit(shape: Shape, closed: boolean, points: readonly Pt[]): Shape | undefined {
    const old = outlineOf(shape, closed).points, flip = (s: Shape): Shape => ({...s, nodes: s.nodes.map(n => ({...n, ...(n.bulge ? {bulge: -n.bulge} : {})}))});
    if (old.length !== points.length) {
        // made by another version, which places the points a little differently
        const near = points.length > 2 && points.every(p => old.some((a, i) => (i + 1 < old.length || closed) && nearestOnSegment(p, a, old[(i + 1) % old.length]!).d < 0.012));
        return near ? shape : undefined;
    }
    const m = similar(old, points);
    if (m) {
        const moved: Shape = {...shape, nodes: shape.nodes.map(n => ({...n, ...m.to(n), ...(n.bulge ? {bulge: n.bulge * m.scale} : {}), ...(n.radius ? {radius: n.radius * m.scale} : {})}))};
        if (moved.kind === 'path') { moved.width *= m.scale; if (moved.start) moved.start *= m.scale; if (moved.end) moved.end *= m.scale; }
        return m.mirrored ? flip(moved) : moved;
    }
    // stretched, or a part of it was moved: every corner goes as the points next to it
    const nodes = shape.nodes.map((n): ShapeNode => {
        const near = old.map((p, i) => ({i, d: dist(p, n)})).toSorted((a, b) => a.d - b.d), d = near[0]!.d, some = near.filter(x => x.d < d + 0.002).slice(0, 2);
        const by = mul(some.reduce((s, x) => add(s, sub(points[x.i]!, old[x.i]!)), {x: 0, y: 0}), 1 / some.length);
        return {...n, ...add(n, by)};
    });
    nodes.forEach((n, i) => {
        const a = shape.nodes[i]!, b = shape.nodes[(i + 1) % nodes.length]!, c = dist(a, b);
        if (n.bulge && c > 1e-4) n.bulge *= dist(n, nodes[(i + 1) % nodes.length]!) / c;
    });
    return {...shape, nodes};
}
/** The points fit the shape already. */
const fits = (shape: Shape, closed: boolean, points: readonly Pt[]): boolean => { const o = outlineOf(shape, closed).points; return o.length === points.length && o.every((p, i) => dist(p, points[i]!) < 1.5e-4); };

/** Brings corners and points together again after the points were written. */
export function settle(e: Shaped): void {
    if (!e.shape) return;
    const shape = JSON.parse(JSON.stringify(e.shape)) as Shape, points = pointsIn(e).map(p => ({x: p.x, y: p.y})), closed = isClosed(e);
    if (fits(shape, closed, points)) return;
    const next = refit(shape, closed, points);
    if (next) putShape(e, next);
    else delete e.shape;
}

/** Where a place on the plan is along a path, and how far beside its middle (to the right positive). */
export function alongPath(l: Pick<PathLine, 'points' | 's'>, p: Pt): {s: number; off: number} {
    let best = {s: 0, off: 0, d: Infinity};
    for (let i = 0; i + 1 < l.points.length; i++) {
        const a = l.points[i]!, b = l.points[i + 1]!, n = nearestOnSegment(p, a, b);
        if (n.d < best.d) best = {s: l.s[i]! + n.t * (l.s[i + 1]! - l.s[i]!), off: -dot(sub(p, a), leftOf(norm(sub(b, a)))), d: n.d};
    }
    return best;
}
/** Places at even distances along a path, with the way it goes there. The distance is changed a little so that it comes out even. */
export function stepsAlong(l: Pick<PathLine, 'points' | 's'>, every: number): {p: Pt; u: Pt}[] {
    const total = l.s.at(-1)!, n = Math.max(1, Math.round(total / every));
    return Array.from({length: n}, (_, k) => {
        const at = (k + 0.5) * total / n, i = Math.max(0, l.s.findIndex(x => x > at) - 1), a = l.points[i]!, b = l.points[i + 1]!;
        return {p: lerp(a, b, (at - l.s[i]!) / (l.s[i + 1]! - l.s[i]!)), u: norm(sub(b, a))};
    });
}
/** Where the slabs of stepping stones lie, and which way each looks. */
export const slabsOf = (z: Pick<Zone, 'shape' | 'stepping'>): {p: Pt; u: Pt}[] => (z.stepping && z.shape?.kind === 'path' ? stepsAlong(pathLine(z.shape), z.stepping.step) : []);
/** An edge moves square to itself, and its neighbours stay on their lines. */
export function slideEdge(nodes: readonly ShapeNode[], i: number, by: Pt): ShapeNode[] {
    const N = nodes.length, a = nodes[i]!, b = nodes[(i + 1) % N]!, p = nodes[(i + N - 1) % N]!, q = nodes[(i + 2) % N]!, d = sub(b, a);
    const on = (from: Pt, to: Pt): Pt => lineIntersect(add(a, by), d, from, sub(to, from))?.p ?? add(to, by);
    return nodes.map((n, k) => (k === i ? {...n, ...on(p, a)} : k === (i + 1) % N ? {...n, ...on(q, b)} : {...n}));
}

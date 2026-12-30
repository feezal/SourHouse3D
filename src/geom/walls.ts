// The plan of the walls: how they join. Used by the 3D walls, the plan and the rooms.
//
// There is no stored joint graph: it is found each time from where the axes meet. A node is a place where wall ends
// coincide, where an end lies in another wall's body (T joint) or where two axes cross. Around a node the walls leave as
// "spokes", sorted clockwise; between two neighbouring spokes lies a wedge, and the corner of that wedge — where the two
// faces that look into it meet — is at once the mitre point of the two walls and the corner of the room in the wedge.
import {current, isDraft} from 'immer';
import type {HomeDoc, Id, Pt, Wall} from '../model/types.ts';
import {add, cross, dist, dot, EPS_JOIN, leftOf, lineIntersect, mul, norm, pointInPolygon, signedArea, sub} from './vec.ts';
import {hangs} from './hanging.ts';
import {wallArc, wallAxisLength} from './openings.ts';

/** What an edge of a wall's outline is: a face, a free end that shows, or a cut it shares with a neighbour. */
export type OutlineEdge = 'left' | 'right' | 'end' | 'joint';

export interface WallOutline {
    wall: Wall;
    /** the axis from a to b (more than two points when curved) */
    axis: Pt[];
    /** the left face from a to b, mitred at the joints; same number of points as `right` */
    left: Pt[];
    right: Pt[];
    /** joined at a / b? A free end is closed with a cap */
    joinedA: boolean;
    joinedB: boolean;
    /** the closed outline (left forward, right back); at a joint it runs through the corner point */
    polygon: Pt[];
    /** `edges[i]` says what the outline's edge from `polygon[i]` to `polygon[i + 1]` is */
    edges: OutlineEdge[];
    /** along the axis (arc length when curved) */
    length: number;
}

export interface Spoke {
    wall: Wall;
    /** half the wall's thickness */
    half: number;
    /** unit, away from the node */
    dir: Pt;
    /** a point of the wall's true axis line here (the node itself may be up to EPS_JOIN off) */
    origin: Pt;
    /** does `dir` run from the wall's a to its b? */
    forward: boolean;
    /** the wall's end that lies at this node, if one does */
    end?: 'a' | 'b';
    /** where on the wall the node is: the distance from its a along the axis */
    at: number;
    /** how far the wall goes on in this direction */
    reach: number;
    node: number;
    /** position among the node's spokes (clockwise on the plan) */
    index: number;
    /** the same stretch of wall seen from the node at its other end */
    twin: Spoke;
    /**
     * The corner of the wedge between this spoke and the next one clockwise: one point where the two faces meet, two
     * (first on this spoke's face, then on the next one's) where they do not — a free end, a step, a bevelled sharp corner.
     */
    wedge: Pt[];
    /** the faces do meet, but too far out or beyond a short wall's end: the wedge is only roughly right */
    rough?: boolean;
    /** when the wedge has two points and the gap between them is a visible face: the spoke whose wall it belongs to */
    gapOwner?: Spoke;
}
export interface WallNode {
    p: Pt;
    spokes: Spoke[];
}
export interface WallGraph {
    /** the joints of the walls that divide the floor */
    nodes: WallNode[];
    /** of all walls */
    outlines: Map<Id, WallOutline>;
    /** walls that hang over a floor that goes on below them, and where along their axis other walls meet them. No node knows them */
    loose?: Map<Id, {u0: number; u1: number}[]>;
}

/** A mitre may reach this many wall thicknesses beyond the corner; sharper corners are bevelled. */
const MITRE_LIMIT = 2.5;
const rightOf = (d: Pt): Pt => ({x: -d.y, y: d.x});

/** The axis as a polyline: two points, or the arc in steps of at most 5°. */
export function wallAxis(wall: Pick<Wall, 'a' | 'b' | 'sagitta'>): Pt[] {
    const arc = wallArc(wall);
    if (!arc) return [wall.a, wall.b];
    const n = Math.min(72, Math.max(4, Math.ceil(arc.angle / (Math.PI / 36))));
    const out: Pt[] = [wall.a];
    for (let i = 1; i < n; i++) {
        const w = arc.start + (arc.sense * arc.angle * i) / n;
        out.push({x: arc.c.x + arc.r * Math.cos(w), y: arc.c.y + arc.r * Math.sin(w)});
    }
    out.push(wall.b);
    return out;
}

function wedgeBetween(i: Spoke, j: Spoke): {points: Pt[]; owner?: Spoke; rough?: boolean} {
    const pi = add(i.origin, mul(rightOf(i.dir), i.half)), pj = add(j.origin, mul(leftOf(j.dir), j.half));
    const square = (): Pt[] => (dist(pi, pj) < 1e-7 ? [pi] : [pi, pj]);
    if (i === j) return {points: square()};
    const c = cross(i.dir, j.dir), along = dot(i.dir, j.dir);
    const limit = MITRE_LIMIT * 2 * Math.max(i.half, j.half);
    if (Math.abs(c) > 1e-6) {
        const x = lineIntersect(pi, i.dir, pj, j.dir);
        // a short wall must not be turned inside out by its neighbour's mitre, and a sharp corner gets no endless tip
        if (x && x.t >= -limit && x.u >= -limit && x.t <= i.reach + 1e-9 && x.u <= j.reach + 1e-9) return {points: [x.p]};
    }
    const points = square();
    // the gap of a step between two thicknesses or of a bevel shows; it is the thicker wall's
    if (points.length === 2 && i.end && j.end && (c < -1e-6 || (Math.abs(c) <= 1e-6 && along < 0))) {
        return {points, owner: j.half > i.half ? j : i};
    }
    return Math.abs(c) > 1e-6 && c > 0 ? {points, rough: true} : {points};
}

interface Split { s: number; node: number; origin: Pt; seg: number }

/** A face of the graph: the way round it, with the face on the left. */
export interface WallCycle { axis: Pt[]; inner: Pt[]; spokes: Spoke[]; group: number; area: number; minX: number; minY: number; maxX: number; maxY: number }
/** The closed areas between the axes, and the ways around the outside of each connected group of walls. */
export function wallCycles(nodes: readonly WallNode[]): {faces: WallCycle[]; outers: WallCycle[]} {
    // connected groups of walls: what stands free inside a room is another group than the room's own walls
    const group = new Int32Array(nodes.length).fill(-1);
    for (let n = 0; n < nodes.length; n++) {
        if (group[n]! >= 0) continue;
        const todo = [n];
        group[n] = n;
        while (todo.length > 0) for (const s of nodes[todo.pop()!]!.spokes) {
            const m = s.twin.node;
            if (group[m]! < 0) { group[m] = n; todo.push(m); }
        }
    }
    const seen = new Set<Spoke>();
    const faces: WallCycle[] = [], outers: WallCycle[] = [];
    for (const node of nodes) {
        for (const start of node.spokes) {
            if (seen.has(start)) continue;
            // walk with the face on the left: at each node turn to the next wall clockwise of the one we came by
            const c: WallCycle = {axis: [], inner: [], spokes: [], group: group[start.node]!, area: 0, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity};
            let s = start;
            do {
                seen.add(s);
                c.spokes.push(s);
                const back = s.twin, at = nodes[back.node]!;
                c.axis.push(at.p);
                for (const p of back.wedge) c.inner.push(p);
                s = at.spokes[(back.index + 1) % at.spokes.length]!;
            } while (s !== start && !seen.has(s));
            c.area = signedArea(c.axis);
            for (const p of c.axis) {
                if (p.x < c.minX) c.minX = p.x;
                if (p.y < c.minY) c.minY = p.y;
                if (p.x > c.maxX) c.maxX = p.x;
                if (p.y > c.maxY) c.maxY = p.y;
            }
            // counter-clockwise with the face on the left = the face is inside
            if (c.area < -1e-9) faces.push(c);
            else outers.push(c);
        }
    }
    return {faces, outers};
}
/** The biggest closed area another group of walls stands free in. */
export function hostOf(o: WallCycle, faces: readonly WallCycle[]): WallCycle | null {
    const p = o.axis[0]!;
    let host: WallCycle | null = null;
    for (const f of faces) {
        if (f.group === o.group || p.x < f.minX || p.x > f.maxX || p.y < f.minY || p.y > f.maxY) continue;
        if ((!host || f.area > host.area) && pointInPolygon(p, f.axis)) host = f;
    }
    return host;
}

/**
 * The joints of the walls of ONE level and their outlines.
 *
 * A wall that hangs over the floor (geom/hanging.ts) does not divide it: it is left out of the nodes, so that the rooms go through below it
 * and the walls that stand end as if it were not there. But where nothing else says where the inside ends (the lintel of a carport) it still
 * does, or a floor would be lost with a number that was typed.
 */
export function wallGraph(walls: readonly Wall[]): WallGraph {
    if (!walls.some(hangs)) return jointsOf(walls);
    const all = jointsOf(walls), indoors = (g: WallGraph) => {
        const {faces} = wallCycles(g.nodes);
        return (p: Pt): boolean => faces.some(f => p.x > f.minX && p.x < f.maxX && p.y > f.minY && p.y < f.maxY && pointInPolygon(p, f.axis));
    };
    const pieces = new Map<Id, {u0: number; u1: number}[]>(walls.filter(hangs).map(w => [w.id, []])), beside = new Map<Id, Pt[]>(), inside = indoors(all);
    for (const n of all.nodes) for (const s of n.spokes) {
        const list = s.forward && pieces.get(s.wall.id);
        if (!list) continue;
        list.push({u0: s.at, u1: s.twin.at});
        const {axis} = all.outlines.get(s.wall.id)!, p = pointAlong(axis, (s.at + s.twin.at) / 2);
        beside.set(s.wall.id, [...(beside.get(s.wall.id) ?? []), ...[1, -1].map(k => add(p.p, mul(leftOf(p.d), k * (s.half + 0.02)))).filter(inside)]);
    }
    /** nothing that was indoors beside this wall is outdoors without these */
    const kept = (g: (p: Pt) => boolean, id: Id): boolean => (beside.get(id) ?? []).every(g);
    const out = new Set(pieces.keys()), without = (ids: ReadonlySet<Id>) => jointsOf(walls.filter(w => !ids.has(w.id)));
    let floor = without(out);
    const bare = indoors(floor), needed = [...out].filter(id => !kept(bare, id));
    if (needed.length) {
        for (const id of needed) out.delete(id);
        // of several together one may be enough: a wall across the carport behind the lintel
        for (const id of needed) {
            const more = new Set([...out, id]), g = indoors(without(more));
            if ([...more].every(x => kept(g, x))) out.add(id);
        }
        floor = without(out);
    }
    if (!out.size) return all;
    const loose = new Map([...out].map(id => [id, pieces.get(id)!.toSorted((p, q) => p.u0 - q.u0)])), over = jointsOf(walls, loose).outlines;
    return {nodes: floor.nodes, outlines: new Map(walls.map(w => [w.id, (loose.has(w.id) ? over : floor.outlines).get(w.id)!])), loose};
}
/** The place u along an axis, and the direction there. */
export function pointAlong(axis: readonly Pt[], u: number): {p: Pt; d: Pt} {
    let i = 0, rest = u;
    for (; i + 2 < axis.length && rest > dist(axis[i]!, axis[i + 1]!); i++) rest -= dist(axis[i]!, axis[i + 1]!);
    const d = norm(sub(axis[i + 1]!, axis[i]!));
    return {p: add(axis[i]!, mul(d, rest)), d};
}

/**
 * The joints as the plan shows them, whatever height the walls are at. `loose`: walls that end square at a corner with others, which do not
 * know them. A wall keeps its own direction and thickness exactly: only where its faces end is decided here.
 */
function jointsOf(walls: readonly Wall[], loose?: ReadonlyMap<Id, unknown>): WallGraph {
    const nodes: WallNode[] = [];
    const grid = new Map<number, number[]>();
    const cell = EPS_JOIN * 2;
    const nodeAt = (p: Pt): number => {
        const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const list = grid.get((cx + dx) * 2097152 + cy + dy);
                if (list) for (const k of list) if (dist(nodes[k]!.p, p) <= EPS_JOIN) return k;
            }
        }
        nodes.push({p, spokes: []});
        const key = cx * 2097152 + cy, list = grid.get(key);
        if (list) list.push(nodes.length - 1);
        else grid.set(key, [nodes.length - 1]);
        return nodes.length - 1;
    };

    interface W {
        wall: Wall; half: number; axis: Pt[]; cum: number[]; len: number; splits: Split[];
        minX: number; minY: number; maxX: number; maxY: number;
        /** where the graph lets the wall begin and end (an end in another wall's body goes to that wall's axis) */
        from: number; to: number;
    }
    const ws: W[] = [];
    for (const wall of walls) {
        const axis = wallAxis(wall), cum = [0];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < axis.length; i++) {
            const p = axis[i]!;
            if (i > 0) cum.push(cum[i - 1]! + dist(axis[i - 1]!, p));
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        }
        const len = cum[cum.length - 1]!;
        ws.push({wall, half: Math.max(0, wall.thickness) / 2, axis, cum, len, splits: [], minX, minY, maxX, maxY, from: 0, to: len});
    }
    const live = ws.filter(w => w.len > EPS_JOIN);
    // ends first, so that a corner's node sits on an end and not on a crossing a hair beside it
    const endsAt: number[] = [];
    for (const w of live) {
        for (const p of [w.axis[0]!, w.axis[w.axis.length - 1]!]) {
            const n = nodeAt(p);
            endsAt[n] = (endsAt[n] ?? 0) + 1;
        }
    }
    const segDir = (w: W, seg: number): Pt => norm(sub(w.axis[seg + 1]!, w.axis[seg]!));

    // T joints: an end in another wall's body. On its axis it only splits the host; beside it the end is carried to the axis.
    const endSplit: {a?: Split; b?: Split}[] = live.map(() => ({}));
    const alias: number[] = [];
    const root = (n: number): number => {
        while (alias[n] !== undefined) n = alias[n]!;
        return n;
    };
    for (let wi = 0; wi < live.length; wi++) {
        const w = live[wi]!;
        for (const end of ['a', 'b'] as const) {
            const e = end === 'a' ? w.axis[0]! : w.axis[w.axis.length - 1]!;
            // an end that is a corner with other walls already stays where it is: only a wall it lies ON is split there
            const lone = endsAt[nodeAt(e)] === 1;
            let best: {h: W; d: number; seg: number; t: number} | null = null;
            for (const h of live) {
                if (h === w) continue;
                const m = lone ? h.half + EPS_JOIN : EPS_JOIN;
                if (e.x < h.minX - m || e.x > h.maxX + m || e.y < h.minY - m || e.y > h.maxY + m) continue;
                // end on end is a corner, not a T
                if (dist(e, h.axis[0]!) <= EPS_JOIN || dist(e, h.axis[h.axis.length - 1]!) <= EPS_JOIN) continue;
                for (let s = 0; s + 1 < h.axis.length; s++) {
                    const p = h.axis[s]!, q = h.axis[s + 1]!, v = sub(q, p), l2 = dot(v, v);
                    const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(e, p), v) / l2)) : 0;
                    const d = dist(e, add(p, mul(v, t)));
                    if (d <= m && (!best || d < best.d)) best = {h, d, seg: s, t};
                }
            }
            if (!best) continue;
            const h = best.h, p = h.axis[best.seg]!, q = h.axis[best.seg + 1]!;
            const segLen = h.cum[best.seg + 1]! - h.cum[best.seg]!;
            if (best.d <= EPS_JOIN) {
                h.splits.push({s: h.cum[best.seg]! + best.t * segLen, node: nodeAt(e), origin: add(p, mul(sub(q, p), best.t)), seg: best.seg});
                continue;
            }
            const atStart = best.seg === 0 && best.t <= 0, atEnd = best.seg === h.axis.length - 2 && best.t >= 1;
            if (atStart || atEnd) {
                // a near miss beside the host's end: the two ends are one corner; each wall keeps its own line
                const a = root(nodeAt(e)), b = root(nodeAt(atStart ? h.axis[0]! : h.axis[h.axis.length - 1]!));
                if (a !== b) alias[Math.max(a, b)] = Math.min(a, b);
                continue;
            }
            // beside the axis: go on (or back) along the wall's own line to the host's axis
            const seg = end === 'a' ? 0 : w.axis.length - 2;
            const d = end === 'a' ? mul(segDir(w, seg), -1) : segDir(w, seg);
            const x = lineIntersect(e, d, p, sub(q, p));
            let onHost = add(p, mul(sub(q, p), best.t)), move = 0;
            if (x && x.u >= -1e-9 && x.u <= 1 + 1e-9 && Math.abs(x.t) <= 3 * h.half + EPS_JOIN && -x.t < w.len - EPS_JOIN) {
                onHost = x.p;
                move = x.t;
            }
            const node = nodeAt(onHost);
            h.splits.push({s: h.cum[best.seg]! + dist(p, onHost), node, origin: onHost, seg: best.seg});
            const s = end === 'a' ? -move : w.len + move;
            if (end === 'a') w.from = s;
            else w.to = s;
            endSplit[wi]![end] = {s, node, origin: add(e, mul(d, move)), seg};
        }
    }
    for (let wi = 0; wi < live.length; wi++) {
        const w = live[wi]!, es = endSplit[wi]!;
        for (let i = 0; i < w.axis.length; i++) {
            const s = w.cum[i]!;
            if (i === 0) w.splits.push(es.a ?? {s: 0, node: nodeAt(w.axis[0]!), origin: w.axis[0]!, seg: 0});
            else if (i === w.axis.length - 1) w.splits.push(es.b ?? {s, node: nodeAt(w.axis[i]!), origin: w.axis[i]!, seg: i - 1});
            else if (s > w.from + EPS_JOIN && s < w.to - EPS_JOIN) w.splits.push({s, node: nodeAt(w.axis[i]!), origin: w.axis[i]!, seg: i});
        }
    }
    // crossings
    for (let i = 0; i < live.length; i++) {
        const u = live[i]!;
        for (let j = i + 1; j < live.length; j++) {
            const v = live[j]!;
            if (u.maxX < v.minX - EPS_JOIN || v.maxX < u.minX - EPS_JOIN || u.maxY < v.minY - EPS_JOIN || v.maxY < u.minY - EPS_JOIN) continue;
            for (let a = 0; a + 1 < u.axis.length; a++) {
                const p = u.axis[a]!, d = sub(u.axis[a + 1]!, p), lu = u.cum[a + 1]! - u.cum[a]!;
                for (let b = 0; b + 1 < v.axis.length; b++) {
                    const q = v.axis[b]!, e = sub(v.axis[b + 1]!, q), lv = v.cum[b + 1]! - v.cum[b]!;
                    const x = lineIntersect(p, d, q, e);
                    if (!x) continue;
                    const tu = EPS_JOIN / lu, tv = EPS_JOIN / lv;
                    if (x.t < -tu || x.t > 1 + tu || x.u < -tv || x.u > 1 + tv) continue;
                    const su = u.cum[a]! + x.t * lu, sv = v.cum[b]! + x.u * lv;
                    if (su < u.from - EPS_JOIN || su > u.to + EPS_JOIN || sv < v.from - EPS_JOIN || sv > v.to + EPS_JOIN) continue;
                    const node = nodeAt(x.p);
                    u.splits.push({s: su, node, origin: x.p, seg: a});
                    v.splits.push({s: sv, node, origin: x.p, seg: b});
                }
            }
        }
    }

    // spokes
    const endSpokes = new Map<Id, {a?: Spoke; b?: Spoke}>();
    for (const w of live) {
        const splits = w.splits.filter(s => s.s >= w.from - EPS_JOIN && s.s <= w.to + EPS_JOIN).sort((p, q) => p.s - q.s);
        const chain: Split[] = [];
        for (const s of splits) s.node = root(s.node);
        for (const s of splits) if (chain.length === 0 || chain[chain.length - 1]!.node !== s.node) chain.push(s);
        const ends: {a?: Spoke; b?: Spoke} = {};
        endSpokes.set(w.wall.id, ends);
        const last = w.axis.length - 2;
        for (let k = 0; k + 1 < chain.length; k++) {
            const p = chain[k]!, q = chain[k + 1]!;
            // the direction of the wall itself, not of the line between two nodes that may each be a hair off
            const dp = segDir(w, Math.min(last, p.seg));
            const dq = segDir(w, Math.max(0, Math.min(last, q.s >= w.cum[q.seg]! + 1e-9 ? q.seg : q.seg - 1)));
            const fw = {wall: w.wall, half: w.half, node: p.node, index: 0, wedge: [], dir: dp, origin: p.origin, forward: true, at: p.s, reach: w.to - p.s} as unknown as Spoke;
            const bw = {wall: w.wall, half: w.half, node: q.node, index: 0, wedge: [], dir: mul(dq, -1), origin: q.origin, forward: false, at: q.s, reach: q.s - w.from} as unknown as Spoke;
            fw.twin = bw;
            bw.twin = fw;
            if (k === 0) { fw.end = 'a'; ends.a = fw; }
            if (k === chain.length - 2) { bw.end = 'b'; ends.b = bw; }
            nodes[p.node]!.spokes.push(fw);
            nodes[q.node]!.spokes.push(bw);
        }
    }
    for (let n = 0; n < nodes.length; n++) {
        const sp = nodes[n]!.spokes;
        if (sp.length > 1) {
            const ang = new Map(sp.map(s => [s, Math.atan2(s.dir.y, s.dir.x)]));
            // walls lying on each other leave in the same direction: their order here must be the reverse of their order
            // at the other end, or the faces between them come out twisted
            sp.sort((p, q) => {
                const d = ang.get(p)! - ang.get(q)!;
                if (Math.abs(d) > 1e-9) return d;
                return (p.wall.id < q.wall.id ? -1 : 1) * (n < p.twin.node ? 1 : -1);
            });
        }
        sp.forEach((s, i) => void (s.index = i));
        for (let i = 0; i < sp.length; i++) {
            const w = wedgeBetween(sp[i]!, sp[(i + 1) % sp.length]!);
            sp[i]!.wedge = w.points;
            if (w.owner) sp[i]!.gapOwner = w.owner;
            if (w.rough) sp[i]!.rough = true;
        }
    }

    // outlines
    const outlines = new Map<Id, WallOutline>();
    for (const w of ws) {
        const {wall, axis, half} = w, m = axis.length - 1;
        const left: Pt[] = [], right: Pt[] = [];
        for (let i = 0; i <= m; i++) {
            const d1 = norm(sub(axis[Math.max(1, i)]!, axis[Math.max(1, i) - 1]!)), d2 = norm(sub(axis[Math.min(m - 1, i) + 1]!, axis[Math.min(m - 1, i)]!));
            const n1 = leftOf(d1), mid = norm(add(n1, leftOf(d2))), k = half / Math.max(0.5, dot(mid, n1));
            left.push(add(axis[i]!, mul(mid, k)));
            right.push(sub(axis[i]!, mul(mid, k)));
        }
        const ends = endSpokes.get(wall.id) ?? {};
        // the points that close an end, from the side clockwise of the spoke round to the other, and what the edges between are
        const close = (s: Spoke | undefined): {cw: Pt; ccw: Pt; mid: Pt[]; kinds: OutlineEdge[]; joined: boolean} | null => {
            if (!s) return null;
            const sp = nodes[s.node]!.spokes, n = sp.length;
            const prev = sp[(s.index + n - 1) % n]!, next = sp[(s.index + 1) % n]!;
            const cw = s.wedge[0]!, ccw = prev.wedge[prev.wedge.length - 1]!;
            if (n === 1) return {cw, ccw, mid: [], kinds: ['end'], joined: false};
            const mid: Pt[] = [], kinds: OutlineEdge[] = [];
            if (s.gapOwner === s && s.wedge.length === 2) { mid.push(s.wedge[1]!); kinds.push('end'); }
            // a pure T joint ends at the host's face; a corner runs through the corner point
            const tee = !prev.end && !next.end && prev.wall === next.wall;
            if ((!tee || Math.abs(cross(s.dir, prev.dir)) < 0.17) && loose?.has(s.wall.id) && sp.some(x => !loose.has(x.wall.id))) {
                return {cw: add(s.origin, mul(rightOf(s.dir), s.half)), ccw: add(s.origin, mul(leftOf(s.dir), s.half)), mid: [], kinds: ['end'], joined: true};
            }
            if (!tee) { mid.push(nodes[s.node]!.p); kinds.push('joint'); }
            if (prev.gapOwner === s && prev.wedge.length === 2) { mid.push(prev.wedge[0]!); kinds.push('joint', 'end'); }
            else kinds.push('joint');
            return {cw, ccw, mid, kinds, joined: true};
        };
        const ca = close(ends.a), cb = close(ends.b);
        // seen from the node at a the wall's right side is the clockwise one, at b its left side
        if (ca) { left[0] = ca.ccw; right[0] = ca.cw; }
        if (cb) { left[m] = cb.cw; right[m] = cb.ccw; }
        const polygon: Pt[] = [...left], edges: OutlineEdge[] = left.slice(1).map(() => 'left' as const);
        if (cb) { polygon.push(...cb.mid); edges.push(...cb.kinds); } else edges.push('end');
        polygon.push(...right.toReversed());
        edges.push(...right.slice(1).map(() => 'right' as const));
        if (ca) { polygon.push(...ca.mid); edges.push(...ca.kinds); } else edges.push('end');
        outlines.set(wall.id, {
            wall, axis, left, right, joinedA: ca?.joined ?? false, joinedB: cb?.joined ?? false, polygon, edges, length: wallAxisLength(wall),
        });
    }
    return {nodes, outlines};
}

/** Outlines of the walls of ONE level. */
export function wallOutlines(walls: readonly Wall[]): Map<Id, WallOutline> {
    return wallGraph(walls).outlines;
}

const sameOutline = (p: WallOutline, q: WallOutline): boolean =>
    p.wall === q.wall && p.joinedA === q.joinedA && p.joinedB === q.joinedB && p.polygon.length === q.polygon.length
    && p.polygon.every((a, i) => a.x === q.polygon[i]!.x && a.y === q.polygon[i]!.y) && p.edges.every((e, i) => e === q.edges[i]);

const sameShape = (p: Wall, q: Wall): boolean =>
    p === q || (p.id === q.id && p.a.x === q.a.x && p.a.y === q.a.y && p.b.x === q.b.x && p.b.y === q.b.y && p.thickness === q.thickness && p.sagitta === q.sagitta && hangs(p) === hangs(q));

const lastGraph = new Map<Id, {walls: readonly Wall[]; graph: WallGraph}>();
/**
 * The joints of the walls of a level, remembered: asked again with walls that lie as before, nothing is computed, and an
 * outline whose wall is the same object and that comes out the same IS the same object as before — so whoever builds
 * from it can tell by identity that nothing moved. `nodes` is the same array as long as no wall of the level moves.
 */
export function graphOfLevel(levelId: Id, asked: readonly Wall[]): WallGraph {
    // a command may ask in the middle of its step: a draft is gone after it, so only what it stands for is remembered
    const walls = asked.some(isDraft) ? asked.map(w => (isDraft(w) ? current(w) : w)) : asked;
    const last = lastGraph.get(levelId);
    let g: WallGraph;
    if (last && last.walls.length === walls.length && walls.every((w, i) => sameShape(w, last.walls[i]!))) {
        if (walls.every((w, i) => w === last.walls[i])) return last.graph;
        // the same plan, other wall objects (a colour, a height): the joints stay, the outlines point to the new walls
        const outlines = new Map<Id, WallOutline>();
        for (const w of walls) {
            const o = last.graph.outlines.get(w.id)!;
            outlines.set(w.id, o.wall === w ? o : {...o, wall: w});
        }
        g = {...last.graph, outlines};
    } else {
        g = wallGraph(walls);
        if (last) for (const [id, o] of g.outlines) {
            const old = last.graph.outlines.get(id);
            if (old && sameOutline(old, o)) g.outlines.set(id, old);
        }
    }
    lastGraph.set(levelId, {walls, graph: g});
    return g;
}

const graphs = new WeakMap<Record<Id, Wall>, Map<Id, WallGraph>>();
/** The joints of a level of the document (hidden walls included). */
export function levelGraph(doc: HomeDoc, levelId: Id): WallGraph {
    // inside a step the walls may still change under the same record
    if (isDraft(doc.walls)) return graphOfLevel(levelId, Object.values(doc.walls).filter(w => w.levelId === levelId));
    let levels = graphs.get(doc.walls);
    if (!levels) graphs.set(doc.walls, (levels = new Map()));
    let g = levels.get(levelId);
    if (!g) {
        const walls: Wall[] = [];
        for (const id in doc.walls) if (doc.walls[id]!.levelId === levelId) walls.push(doc.walls[id]!);
        g = graphOfLevel(levelId, walls);
        levels.set(levelId, g);
    }
    return g;
}

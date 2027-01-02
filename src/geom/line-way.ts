// The whole way of a pipe, a hose or a cable from one place to another, for whoever gives only the two ends: along the walls, level and plumb, over the
// doors, through a wall where the other place is behind it; in the garden straight along the ground and round the house. The tool lays from click to
// click (line-route.ts); here somebody has to find the clicks. What it meets on its way is told, not decided. Pure.
import {lineSpec} from '../catalog/tech.ts';
import {levelOf} from '../model/doc.ts';
import type {HomeDoc, Id, Line, LinePoint, Pt} from '../model/types.ts';
import {Floor} from './cable.ts';
import {bendsOverhead, faceRings, offFace, offRing, openingsAcross, overheadAt, ringAt, throughWall, type FaceRing, type Laid} from './line-faces.ts';
import {AT_WALL, SLIGHT, footOn} from './line-route.ts';
import {dist3} from './lines.ts';
import {ceilingAt} from './on-roof.ts';
import {inHouse, standingHeight} from './outside.ts';
import {levelRooms} from './rooms.ts';
import {add, cross, dist, dot, lerp, mul, norm, pointInPolygon, r4, sub} from './vec.ts';
import {levelGraph} from './walls.ts';

/** Hoses and drip lines lie on what is under them. */
export const lies = (s: Pick<Line, 'medium' | 'kind'>): boolean => lineSpec(s).start === 'ground';
/** Where the middle of a line runs that lies on the ground, the terrace, the floor. */
export const groundAt = (doc: HomeDoc, levelId: Id, p: Pt, diameter: number): number => r4(standingHeight(doc, levelId, p) + diameter / 2);
export const isOutside = (doc: HomeDoc, levelId: Id, p: Pt): boolean => {
    const {exteriors} = levelRooms(doc, levelId);
    return exteriors.length > 0 && !inHouse(p, exteriors);
};

export interface Laying {
    levelId: Id;
    sort: Pick<Line, 'medium' | 'kind' | 'diameter'>;
    laid?: Laid;
    /** it runs at this height and no other */
    height?: number;
}
/** An end, in the heights of the storey. `out`: 1 where the line leaves a thing upwards (a port at its top), −1 downwards. */
export interface Place { p: LinePoint; out?: 1 | -1 | undefined }

/** What an opening, the outside of a house and a height nobody would choose are worth in metres of way: one goes round them as far as that. */
const COST = {opening: 20, outside: 3, leave: 5, ceiling: 50, wall: 0.5, height: 0.35, wrongWay: 1.5};
/** So far from the corner of a room one drills, where it is free to choose. */
const BESIDE = 0.15;
/** So far under the ceiling runs what goes over the doors. */
const UNDER = 0.3;

/** All points from a to b, both included. */
export function layBetween(doc: HomeDoc, o: Laying, a: Place, b: Place): LinePoint[] {
    const {levelId, sort} = o, {start} = lineSpec(sort), {exteriors} = levelRooms(doc, levelId);
    if (sort.kind === 'radio') return [a.p, b.p];
    const off = offFace(sort.diameter, o.laid ?? 'on'), low = lies(sort), rings = faceRings(doc, levelId), out = (p: Pt): boolean => !inHouse(p, exteriors);
    const ends = [a, b].map(({p}) => nearestRing(rings, off, p)), walls = ends.every(e => e && e.d <= AT_WALL) && ends[0]!.ring === ends[1]!.ring;
    const buried = sort.medium === 'garden' && typeof start === 'number' && start < 0;
    if (out(a.p) && out(b.p) && (low || buried || !walls)) return onTheGround(doc, o, a.p, b.p, exteriors, buried ? start : null);
    const high = levelOf(doc, levelId)?.height ?? 2.5, usual = low ? [r4(sort.diameter / 2)] : [...(typeof start === 'number' ? [start] : []), r4(high - UNDER)];

    // two things in a row, as far in front of the wall as each other: straight from one to the other
    const level = Math.abs(a.p.z - b.p.z) <= SLIGHT, [e, f] = ends;
    if (o.height === undefined && !low && walls && e!.side === f!.side && e!.front >= sort.diameter / 2 - 1e-3 && Math.abs(e!.front - f!.front) < SLIGHT && level
        && !openingsAcross(doc, levelId, off, {...e!.foot, z: a.p.z}, {...f!.foot, z: b.p.z}).length) return tidied([a.p, {...a.p, z: b.p.z}, b.p]);

    const entries = ([[a, e ?? null, b], [b, f ?? null, a]] as const).map(([me, ring, other]): Entry => {
        if (ring && ring.d <= AT_WALL) return {ring, path: [me.p, {...ring.foot, z: me.p.z}], out: me.out};
        // it stands free: to the wall along the floor or under the ceiling, whichever is nearer
        const garden = out(me.p), over = garden ? null : overheadAt(doc, levelId, me.p, off), up = over !== null && !low && me.p.z > high / 2;
        const at = (p: Pt): number => (garden ? buried ? start : groundAt(doc, levelId, p, sort.diameter) : up ? overheadAt(doc, levelId, p, off) ?? over : r4(off));
        const along = (to: Pt): LinePoint[] => {
            const from = {x: me.p.x, y: me.p.y, z: at(me.p)}, goal = {x: to.x, y: to.y, z: at(to)};
            return [me.p, from, ...(up ? bendsOverhead(doc, levelId, from, goal, off) : []), goal];
        };
        const room = ring && !garden && !out(other.p) && ring.ring === nearestRing(rings, off, other.p)?.ring && clear(ring.ring.points, me.p, other.p);
        return {ring, path: along(ring?.foot ?? me.p), free: room && o.height === undefined ? [...along(other.p), other.p] : undefined, out: undefined};
    }) as [Entry, Entry];
    // both in the middle of one room, or nothing there has a wall
    if (entries[0].free && entries[1].free) return tidied(entries[0].free);
    if (!entries[0].ring || !entries[1].ring) return tidied([...entries[0].path, ...entries[1].path.toReversed()]);

    const web = webOf(doc, levelId, rings, off, entries[0].ring, entries[1].ring), inside = !out(a.p) && !out(b.p);
    const heights = o.height !== undefined ? [o.height] : low ? usual : [...new Set([...usual, entries[0].path.at(-1)!.z, entries[1].path.at(-1)!.z])];
    let best: LinePoint[] | null = null, least = Infinity;
    for (const z of heights) {
        const way = through(doc, o, web, off, z, inside);
        if (!way) continue;
        const points = way.points.map((p): LinePoint => ({...p, z})), long = points.slice(1).reduce((s, p, i) => s + dist(p, points[i]!), 0);
        const low_ = points.some(p => { const c = ceilingAt(doc, levelId, p); return c !== null && z > c - sort.diameter / 2 + 1e-3; });
        const wrong = entries.filter(x => x.out && (z - x.path[0]!.z) * x.out < -SLIGHT).length;
        const cost = way.cost + entries.reduce((s, x) => s + Math.abs(x.path.at(-1)!.z - z), 0) + (usual.includes(z) ? 0 : long * COST.height) + (low_ ? COST.ceiling : 0) + wrong * COST.wrongWay;
        if (cost < least) [best, least] = [[...onto(entries[0].path, z), ...points, ...onto(entries[1].path, z).toReversed()], cost];
    }
    // no way along the walls: straight there, and what it goes through is said
    const z = heights[0]!;
    return tidied(best ?? [a.p, {...a.p, z}, {...b.p, z}, b.p]);
}

/** A hair of height is no piece of its own. */
const onto = (path: readonly LinePoint[], z: number): LinePoint[] => path.map((p, i) => (i && i === path.length - 1 && Math.abs(p.z - z) < SLIGHT ? {...p, z} : p));

interface Foot { ring: FaceRing; foot: Pt; side: number; /** from the bare face */ d: number; /** in front of it; behind: negative */ front: number }
interface Entry { ring: Foot | null; /** from the end to its place on the wall */ path: LinePoint[]; /** straight to the other end, in the same room */ free?: LinePoint[] | undefined; out: Place['out'] }

/** Where a line leaves the wall for something at it, in front of the face; null: it is at none. */
export function wallFoot(doc: HomeDoc, levelId: Id, diameter: number, laid: Laid, p: Pt): Pt | null {
    const f = nearestRing(faceRings(doc, levelId), offFace(diameter, laid), p);
    return f && f.d <= AT_WALL ? f.foot : null;
}
function nearestRing(rings: readonly FaceRing[], off: number, p: Pt): Foot | null {
    let best: Foot | null = null;
    for (const ring of rings) {
        const f = footOn(ring, off, p, best?.d ?? Infinity);
        if (!f) continue;
        const a = ring.points[f.side]!, u = norm(sub(ring.points[(f.side + 1) % ring.points.length]!, a)), front = cross(sub(p, a), u);
        // what stands in the room has the wall before it, not behind
        if (front > -AT_WALL && (front >= -0.05 || f.d < 0.05)) best = {ring, ...f, front};
    }
    return best;
}
/** Does one see from here to there without a wall in between? */
function clear(ring: readonly Pt[], a: Pt, b: Pt): boolean {
    return [0.02, 0.5, 0.98].every(t => pointInPolygon(lerp(a, b, t), ring)) && !ring.some((p, i) => {
        const q = ring[(i + 1) % ring.length]!, d = sub(b, a), e = sub(q, p);
        return cross(d, sub(p, a)) * cross(d, sub(q, a)) < 0 && cross(e, sub(a, p)) * cross(e, sub(b, p)) < 0;
    });
}

function onTheGround(doc: HomeDoc, {levelId, sort, height}: Laying, a: LinePoint, b: LinePoint, houses: readonly Pt[][], deep: number | null): LinePoint[] {
    const at = (p: Pt): LinePoint => ({x: p.x, y: p.y, z: height ?? deep ?? groundAt(doc, levelId, p, sort.diameter)});
    const near = houses.filter(h => h.length > 2), way = near.length ? new Floor(near, [a, b]).way(a, b) ?? [a, b] : [a, b];
    return tidied([a, ...way.map(at), b]);
}

// ── along the walls ─────────────────────────────────────────────────────────

interface Web { at: Pt[]; links: {to: number; /** through a wall */ wall: boolean; outside: boolean}[][]; from: number; to: number }
/** The runs along all walls of a storey, and the places where one can go through from one to the other. */
function webOf(doc: HomeDoc, levelId: Id, rings: readonly FaceRing[], off: number, a: Foot, b: Foot): Web {
    const web: Web = {at: [], links: [], from: -1, to: -1}, runs = rings.map(r => offRing(r.points, off)), index = new Map(rings.map((r, i) => [r, i]));
    const sides = runs.map(run => run.map((): {s: number; node: number}[] => []));
    const node = (p: Pt): number => { web.at.push({x: p.x, y: p.y}); web.links.push([]); return web.at.length - 1; };
    const put = (r: number, side: number, p: Pt): number => {
        const run = runs[r]!, c = run[side]!, d = run[(side + 1) % run.length]!, s = dot(sub(p, c), norm(sub(d, c))), there = sides[r]![side]!.find(x => Math.abs(x.s - s) < 1e-4);
        if (there) return there.node;
        const n = node(p);
        sides[r]![side]!.push({s, node: n});
        return n;
    };
    runs.forEach((run, r) => {
        const corner = run.map(node);
        run.forEach((c, i) => sides[r]![i]!.push({s: 0, node: corner[i]!}, {s: dist(c, run[(i + 1) % run.length]!), node: corner[(i + 1) % run.length]!}));
    });
    web.from = put(index.get(a.ring)!, a.side, a.foot);
    web.to = put(index.get(b.ring)!, b.side, b.foot);
    const pairs: [number, number, boolean][] = [];
    runs.forEach((run, r) => run.forEach((c, side) => {
        const d = run[(side + 1) % run.length]!, long = dist(c, d);
        if (long < 2 * BESIDE) return;
        const dir = norm(sub(d, c)), marks = [BESIDE, long - BESIDE, ...[a.foot, b.foot].map(p => dot(sub(p, c), dir)).filter(s => s > 0.02 && s < long - 0.02)];
        for (const s of marks) {
            const p = add(c, mul(dir, s)), over = throughWall(doc, levelId, {ring: rings[r]!, side, off, dir, d: 0}, p), other = over && ringAt(doc, levelId, over, off, 0.006, dir);
            if (!over || !other || (other.ring === rings[r] && other.side === side)) continue;
            pairs.push([put(r, side, p), put(index.get(other.ring)!, other.side, over), rings[r]!.outside || other.ring.outside]);
        }
    }));
    sides.forEach((ring, r) => ring.forEach(list => {
        list.sort((p, q) => p.s - q.s);
        for (let i = 0; i + 1 < list.length; i++) link(list[i]!.node, list[i + 1]!.node, false, rings[r]!.outside);
    }));
    function link(p: number, q: number, wall: boolean, outside: boolean): void {
        web.links[p]!.push({to: q, wall, outside});
        web.links[q]!.push({to: p, wall, outside});
    }
    for (const [p, q, outside] of pairs) link(p, q, true, outside);
    return web;
}
/** The best way through the web at one height. */
function through(doc: HomeDoc, {levelId}: Laying, web: Web, off: number, z: number, inside: boolean): {points: Pt[]; cost: number} | null {
    const n = web.at.length, cost = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const price = (i: number, l: Web['links'][number][number]): number => {
        const p = web.at[i]!, q = web.at[l.to]!, long = dist(p, q);
        if (l.wall) {
            // not through a window or a doorway either
            const u = norm(sub(q, p)), w = {x: -u.y * 0.02, y: u.x * 0.02};
            return long + COST.wall + (l.outside && inside ? COST.leave : 0) + (openingsAcross(doc, levelId, off, {...sub(p, w), z}, {...add(p, w), z}).length ? COST.opening : 0);
        }
        return long * (l.outside && inside ? COST.outside : 1) + openingsAcross(doc, levelId, off, {...p, z}, {...q, z}).length * COST.opening;
    };
    cost[web.from] = 0;
    for (;;) {
        let i = -1;
        for (let k = 0; k < n; k++) if (!done[k] && cost[k]! < (i < 0 ? Infinity : cost[i]!)) i = k;
        if (i < 0) return null;
        if (i === web.to) break;
        done[i] = 1;
        for (const l of web.links[i]!) {
            const c = done[l.to] ? Infinity : cost[i]! + price(i, l);
            if (c < cost[l.to]! - 1e-9) [cost[l.to], from[l.to]] = [c, i];
        }
    }
    const points: Pt[] = [];
    for (let i = web.to; i >= 0; i = from[i]!) points.unshift(web.at[i]!);
    return {points, cost: cost[web.to]!};
}

/** Rounded, without points that change nothing: on top of each other, on a straight piece, or there and back again. */
function tidied(points: readonly LinePoint[]): LinePoint[] {
    let out = points.map(p => ({x: r4(p.x), y: r4(p.y), z: r4(p.z)}));
    for (let more = true; more;) {
        const i = out.findIndex((p, k) => {
            const a = out[k - 1], b = out[k + 1];
            if (a && dist3(a, p) < 1e-4) return out.length > 2;
            if (!a || !b) return false;
            const u = [p.x - a.x, p.y - a.y, p.z - a.z] as const, v = [b.x - p.x, b.y - p.y, b.z - p.z] as const;
            return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 2e-4 * Math.max(Math.hypot(...u), Math.hypot(...v));
        });
        more = i >= 0;
        // the last point stays, the one before it goes
        if (more) out = out.filter((_, k) => k !== (i === out.length - 1 ? i - 1 : i));
    }
    return out;
}

// ── what it meets ───────────────────────────────────────────────────────────

const BEFORE = 0.1;
/** What a line runs across or through: doors and windows, and walls. What lies in the floor meets neither. */
export function metBy(doc: HomeDoc, l: Pick<Line, 'levelId' | 'points' | 'diameter' | 'kind'>): {openings: Id[]; walls: Id[]} {
    const openings = new Set<Id>(), walls = new Set<Id>(), high = levelOf(doc, l.levelId)?.height ?? 2.5;
    if (l.kind !== 'radio') l.points.slice(1).forEach((b, i) => {
        const a = l.points[i]!;
        if (dist(a, b) < 1e-3) return;
        for (const {wall} of levelGraph(doc, l.levelId).outlines.values()) {
            const w = sub(wall.b, wall.a), d = sub(b, a), den = cross(d, w), long = Math.hypot(w.x, w.y);
            if (wall.sagitta || long < 1e-6) continue;
            if (Math.abs(den) < 0.05 * long * Math.hypot(d.x, d.y)) {
                // along it: over what is in it, also a hand's breadth in front
                const u = norm(w), off = Math.abs(cross(u, sub(lerp(a, b, 0.5), wall.a))), at = [dot(sub(a, wall.a), u), dot(sub(b, wall.a), u)], z = Math.min(a.z, b.z), top = Math.max(a.z, b.z);
                if (off <= wall.thickness / 2 + BEFORE) for (const x of Object.values(doc.openings)) {
                    if (x.wallId === wall.id && Math.max(...at) > x.pos - x.width / 2 + 1e-3 && Math.min(...at) < x.pos + x.width / 2 - 1e-3 && top > x.sill + 1e-3 && z < x.sill + x.height - 1e-3) openings.add(x.id);
                }
                continue;
            }
            const t = cross(sub(wall.a, a), w) / den, s = cross(sub(wall.a, a), d) / den;
            if (t <= 0 || t >= 1 || s < 0 || s > 1) continue;
            const z = a.z + (b.z - a.z) * t, u = s * long, base = wall.base ?? 0;
            if (z < base + 1e-3 || z > base + (wall.height ?? high)) continue;
            const hole = Object.values(doc.openings).find(x => x.wallId === wall.id && Math.abs(x.pos - u) < x.width / 2 && z > x.sill && z < x.sill + x.height);
            if (hole) openings.add(hole.id);
            else walls.add(wall.id);
        }
    });
    return {openings: [...openings], walls: [...walls]};
}

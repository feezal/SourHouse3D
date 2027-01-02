// Which way a line goes from its last point to the next: level and plumb, round the corners of a room along its walls, up a wall and on under the
// ceiling, over the bend of a slope. What is shown before the click is what it gets. Heights are above the floor of the storey.
import {bendsOverhead, cornersBetween, faceRings, overheadAt, ringAt, sideOf, throughWall, type FaceRing, type OnRing} from './line-faces.ts';
import {dist3} from './lines.ts';
import {add, dist, leftOf, mul, nearestOnSegment, r4, roundPt, sub} from './vec.ts';
import type {HomeDoc, Id, LinePoint, Pt} from '../model/types.ts';

/** So little does a pipe slant rather than get an upright piece nobody could make. */
export const SLIGHT = 0.02;

/** Points after `from`, none on top of the one before it. */
function chain(from: LinePoint): {out: LinePoint[]; push(p: LinePoint): void} {
    const out: LinePoint[] = [];
    return {out, push(p) {
        const q = {x: r4(p.x), y: r4(p.y), z: r4(p.z)};
        if (dist3(q, out.at(-1) ?? from) > 5e-5) out.push(q);
    }};
}
/**
 * The points after `from` on the way to `to`: straight up or down where one is to the height the next piece runs at, along, and up or down to
 * what one ends at. `end`: the height the piece comes to; it differs from `run` where it lies on the ground.
 */
export function routeTo(from: LinePoint, to: LinePoint, run: number, end = run, exact = false): LinePoint[] {
    const {out, push} = chain(from);
    const flat = dist(from, to) > 1e-4;
    if (Math.abs(run - from.z) > (exact ? 5e-5 : SLIGHT)) push({x: from.x, y: from.y, z: run});
    if (flat && Math.abs(to.z - end) > SLIGHT) push({x: to.x, y: to.y, z: end});
    push(to);
    return out;
}

export interface Goal { kind: 'wall' | 'overhead' | 'floor'; p: Pt; z: number; at?: OnRing }
/** `off`: how far its middle is in front of the faces. `free`: straight there, as far as both are on one face. `port`: it begins at a thing. */
export function routeOnto(doc: HomeDoc, levelId: Id, off: number, from: LinePoint, goal: Goal, free = false, port = false): LinePoint[] {
    const {out, push} = chain(from), {p, z} = goal, to = {x: p.x, y: p.y, z}, over = overheadAt(doc, levelId, from, off), hangs = over !== null && Math.abs(over - from.z) < 0.003;
    if (goal.kind === 'overhead') {
        push({x: from.x, y: from.y, z: over !== null && dist(from, to) > 1e-4 ? over : z});
        for (const q of bendsOverhead(doc, levelId, from, to, off)) push(q);
        push(to);
        return out;
    }
    if (goal.kind === 'wall' && goal.at) {
        const {ring, side} = goal.at, foot = port ? footOn(ring, off, from) : null, here = foot ? foot.side : sideOf(ring, off, from);
        if (here >= 0) {
            if (foot) {
                push({...foot.foot, z: from.z});
                return [...out, ...routeOnto(doc, levelId, off, out.at(-1) ?? from, goal, free)];
            }
            if (!(free && here === side)) {
                push({x: from.x, y: from.y, z});
                for (const c of cornersBetween(ring, off, from, to, here, side)) push({...c, z});
            }
            push(to);
            return out;
        }
        // it is on the other side of this wall: there along to the place behind the goal, and straight through
        const back = throughWall(doc, levelId, goal.at, p), other = back && ringAt(doc, levelId, back, off, 0.006, goal.at.dir), i = other ? sideOf(other.ring, off, from) : -1;
        if (back && other && i >= 0) {
            push({x: from.x, y: from.y, z});
            for (const c of cornersBetween(other.ring, off, from, back, i, other.side)) push({...c, z});
            push({...back, z});
            push(to);
            return out;
        }
        // from the ceiling, the floor or the middle of the room to the wall first, then up or down on it
        if (hangs) for (const q of bendsOverhead(doc, levelId, from, to, off)) push(q);
        push({x: p.x, y: p.y, z: hangs ? overheadAt(doc, levelId, p, off) ?? from.z : from.z});
        push(to);
        return out;
    }
    return routeTo(from, to, z, z, true);
}

/** Where a line leaves the wall behind something at it: the place on the run nearest to p, if that is this wall's thing. */
export function footOn(ring: FaceRing, off: number, p: Pt, reach = AT_WALL): {foot: Pt; side: number; d: number} | null {
    let near = reach, best: {foot: Pt; side: number; d: number} | null = null;
    ring.points.forEach((a, i) => {
        const b = ring.points[(i + 1) % ring.points.length]!, n = nearestOnSegment(p, a, b);
        if (n.d < near) [near, best] = [n.d, {foot: roundPt(add(n.p, mul(leftOf(sub(b, a)), off / dist(a, b)))), side: i, d: n.d}];
    });
    return best;
}
export const wallSide = (ring: FaceRing, off: number, p: Pt): number => footOn(ring, off, p)?.side ?? -1;
/** So deep is what hangs on a wall, or stands at it. */
export const AT_WALL = 0.6;

/** From a place on a wall to something at it, a socket, a valve: along the wall until it is beside it, up or down there, and then to it. Null: it is not at this wall. */
export function routeToPort(doc: HomeDoc, levelId: Id, off: number, from: LinePoint, to: LinePoint, port = false): LinePoint[] | null {
    const {out, push} = chain(from);
    let ring = ringAt(doc, levelId, from, off)?.ring, start = from;
    // from one thing on the wall to another: first to the wall
    if (!ring && port) {
        const own = faceRings(doc, levelId).flatMap(r => { const a = footOn(r, off, from), b = footOn(r, off, to); return a && b ? [{r, a}] : []; }).toSorted((p, q) => dist(p.a.foot, from) - dist(q.a.foot, from))[0];
        if (own) {
            ring = own.r;
            push(start = {...own.a.foot, z: from.z});
        }
    }
    const at = ring && footOn(ring, off, to);
    if (!ring || !at) return null;
    // two things in a row, as far from the wall as each other: straight from one to the other
    const own = port ? footOn(ring, off, from) : null;
    if (own && own.side === at.side && Math.abs(dist(own.foot, from) - dist(at.foot, to)) < SLIGHT) return routeTo(from, to, to.z, to.z, true);
    for (const c of cornersBetween(ring, off, start, at.foot, sideOf(ring, off, start), at.side)) push({...c, z: from.z});
    push({...at.foot, z: from.z});
    push({...at.foot, z: to.z});
    push(to);
    return out;
}

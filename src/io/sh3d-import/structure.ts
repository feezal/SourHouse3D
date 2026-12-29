// Walls that nearly meet are joined, and the rooms of the file find the rooms between our walls.
import {cross, dist, lineIntersect, nearestOnSegment, norm, pointInPolygon, r4, sub} from '../../geom/vec.ts';
import type {FoundRoom} from '../../geom/rooms.ts';
import type {Pt, Wall} from '../../model/types.ts';

/** Gaps up to this are an accident of drawing, not a gap. */
export const JOIN = 0.03;

interface End { wall: Wall; which: 'a' | 'b' }
const at = (e: End): Pt => e.wall[e.which];
/** Unit, out of the wall at this end (straight walls; for an arc its chord is near enough at this scale). */
const outward = (e: End): Pt => norm(sub(e.wall[e.which], e.wall[e.which === 'a' ? 'b' : 'a']));

/**
 * Closes small gaps on ONE level; changes the walls it is given. Corners go to where the two axes cross, so no wall turns; an end that
 * stops just short of another wall is made longer. A corner moves by about JOIN; the longer end only grows into the thickness of the wall it meets. Returns how many places were closed.
 */
export function joinWalls(walls: Wall[]): number {
    let joined = 0;
    const move = (ends: readonly End[], p: Pt) => {
        for (const e of ends) e.wall[e.which] = {x: r4(p.x), y: r4(p.y)};
    };
    // ends that coincide are one corner
    const corners: End[][] = [];
    for (const wall of walls) for (const which of ['a', 'b'] as const) {
        const e: End = {wall, which}, c = corners.find(q => dist(at(q[0]!), at(e)) <= 0.0005);
        if (c) {
            e.wall[which] = {...at(c[0]!)};
            c.push(e);
        } else corners.push([e]);
    }
    for (let i = 0; i < corners.length; i++) {
        for (let j = i + 1; j < corners.length; j++) {
            const p = corners[i]!, q = corners[j]!;
            if (dist(at(p[0]!), at(q[0]!)) > JOIN) continue;
            // a very short wall is not folded up
            if (p.some(e => q.some(f => f.wall === e.wall))) continue;
            let to: Pt | null = null;
            for (const e of p) for (const f of q) {
                if (to || e.wall.sagitta || f.wall.sagitta) continue;
                const u = outward(e), v = outward(f);
                if (Math.abs(cross(u, v)) < 0.1) continue;
                const x = lineIntersect(at(e), u, at(f), v);
                if (x && dist(x.p, at(e)) <= JOIN * 1.5 && dist(x.p, at(f)) <= JOIN * 1.5) to = x.p;
            }
            // a corner of several walls stays where it is and the single wall comes to it
            to = p.length === 1 && q.length === 1 && to ? to : at((p.length >= q.length ? p : q)[0]!);
            const all = [...p, ...q];
            move(all, to);
            corners[i] = all;
            corners.splice(j, 1);
            j = i;
            joined++;
        }
    }
    // an end just short of another wall's face
    for (const c of corners) {
        if (c.length !== 1) continue;
        const e = c[0]!, p = at(e), d = outward(e);
        if (e.wall.sagitta) continue;
        let best: {t: number; p: Pt} | null = null, inside = false;
        for (const w of walls) {
            if (w === e.wall || w.sagitta) continue;
            const half = w.thickness / 2, near = nearestOnSegment(p, w.a, w.b);
            if (near.d <= half + 1e-4 && near.t > 0 && near.t < 1) {
                inside = true;
                break;
            }
            const axis = norm(sub(w.b, w.a));
            if (Math.abs(cross(d, axis)) < 0.2) continue;
            const x = lineIntersect(p, d, w.a, axis);
            if (!x || x.t < 0 || x.u < -half || x.u > dist(w.a, w.b) + half) continue;
            const gap = x.t - half / Math.abs(cross(d, axis));
            if (gap <= JOIN && (!best || x.t < best.t)) best = {t: x.t, p: x.p};
        }
        if (inside || !best) continue;
        move(c, best.p);
        joined++;
    }
    return joined;
}

// --- rooms -----------------------------------------------------------------------------------------------------------
interface Box { x0: number; y0: number; x1: number; y1: number }
const boxOf = (p: readonly Pt[]): Box => ({
    x0: Math.min(...p.map(q => q.x)), y0: Math.min(...p.map(q => q.y)), x1: Math.max(...p.map(q => q.x)), y1: Math.max(...p.map(q => q.y)),
});
const within = (p: Pt, ring: readonly Pt[], holes: readonly (readonly Pt[])[] = []): boolean => pointInPolygon(p, ring) && !holes.some(h => pointInPolygon(p, h));

export interface RoomMatch {
    /** found room → index of the drawn room that gives it its name and floor */
    owner: Map<number, number>;
    /** drawn rooms that are no room between walls: terraces, balconies, a part of an open plan */
    loose: number[];
}
/** By shared area. A drawn room belongs to every found room it covers most of; the one it covers most gets its name. */
export function matchRooms(found: readonly FoundRoom[], drawn: readonly (readonly Pt[])[]): RoomMatch {
    const N = 28;
    const fb = found.map(f => boxOf(f.polygon)), db = drawn.map(boxOf);
    /** share of `a` that lies in b */
    const share = (a: readonly Pt[], ab: Box, holes: readonly (readonly Pt[])[], b: readonly Pt[], bb: Box, bHoles: readonly (readonly Pt[])[]): number => {
        if (ab.x1 < bb.x0 || bb.x1 < ab.x0 || ab.y1 < bb.y0 || bb.y1 < ab.y0) return 0;
        let all = 0, both = 0;
        for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
            const p = {x: ab.x0 + ((i + 0.5) / N) * (ab.x1 - ab.x0), y: ab.y0 + ((j + 0.5) / N) * (ab.y1 - ab.y0)};
            if (!within(p, a, holes)) continue;
            all++;
            if (within(p, b, bHoles)) both++;
        }
        return all ? both / all : 0;
    };
    const owner = new Map<number, number>(), covered = drawn.map(() => 0);
    found.forEach((f, i) => {
        let best = 0.35;
        drawn.forEach((d, k) => {
            const s = share(f.polygon, fb[i]!, f.holes, d, db[k]!, []);
            // later drawn lies on top
            if (s >= best) {
                best = s;
                owner.set(i, k);
            }
        });
        const k = owner.get(i);
        if (k !== undefined) covered[k]! += share(drawn[k]!, db[k]!, [], f.polygon, fb[i]!, f.holes);
    });
    return {owner, loose: drawn.map((_, k) => k).filter(k => covered[k]! < 0.5)};
}


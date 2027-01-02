// walls, cut at openings and under roofs
import type {Finish, Level, Opening, Pt, Room, Wall} from '../model/types.ts';
import {DEFAULTS} from '../model/doc.ts';
import {MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import {groundAt} from '../geom/terrain.ts';
import {add, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, signedArea, sub} from '../geom/vec.ts';
import type {WallOutline} from '../geom/walls.ts';
import {levelGraph} from '../geom/walls.ts';
import {footOf, hangs} from '../geom/hanging.ts';
import {overRoof, slitAtRoof} from '../geom/roofline.ts';
import {levelRooms, levelThresholds, type Threshold} from '../geom/rooms.ts';
import {planeAt, roofCover, type Plane, type RoofCover} from '../geom/roof.ts';
import {wallCover, wallsToRoof, type Ledge} from '../geom/wall-tops.ts';
import {splitConvex} from '../geom/clip.ts';
import {region, under, type Piece, type Rings} from '../geom/region.ts';
import {openingDepths, openingHole, openingPlace} from '../geom/openings.ts';
import {facesBeside, guestsOf, overlappingWalls, spansInside, type Guest} from '../geom/overlap.ts';
import type {BuildContext} from './house.ts';
import type {Part} from './types.ts';

export interface WallSetting {
    level: Pick<Level, 'id' | 'elevation' | 'height'>;
    /** what is above; null: nothing, or the wall keeps its height */
    cover: Pick<RoofCover, 'cells' | 'profile'> | null;
    /** goes up to the roof wherever there is one (an outer wall, a wall of a room that is open to the roof) */
    raise: boolean;
    /** is there a room on that side? Decides what an unpainted side looks like */
    roomLeft: boolean;
    roomRight: boolean;
    /** how far a side reaches down below the floor, to close the edge of the slab */
    dropLeft: number;
    dropRight: number;
    /**
     * where the two differ along the wall (one part of it is inside, the rest outside): from `u` on (distance from a
     * along the axis) the sides reach down this far. Sorted; without it `dropLeft` and `dropRight` hold for all of it.
     */
    feet?: readonly {u: number; left: number; right: number}[];
    openings: readonly Opening[];
    /** openings of walls alongside that lie on this one: they go on through it */
    guests?: readonly Guest[];
    /** openings whose threshold carries the floor of a room on one side or both, and where the floors meet */
    thresholds?: ReadonlyMap<string, Threshold>;
    /** walls that go through this one and stay whole: this one ends at their faces */
    cutBy?: readonly WallOutline[];
    /** a hanging wall ends at a roof that was drawn a few millimetres away from its face: how far, and on which side */
    slit?: {side: 1 | -1; width: number} | null;
    /** where it is the parapet under a dormer */
    ledges?: readonly Ledge[];
}

/**
 * A face goes a hair further down than the floor and further up than the wall's top. The floor and the top then end
 * AGAINST the face instead of sharing an edge with it, and no pixel of what is behind shines through the seam
 * (their triangles are cut at other places than the face's). The same closes the line between two storeys.
 */
export const FACE_UNDER = 0.003, FACE_OVER = 0.002;
/** A roof's edge lies ON the outer face of the wall below it: ask a hair inside the wall, where the answer is clear. */
const INSIDE = 0.001;
/** A stretch without roof shorter than this at the end of a line is the same hair, not a notch in the wall. */
const SNAP = 0.004;

type Over = Pick<WallSetting, 'level' | 'cover' | 'raise'>;
/** The top along the straight line p → q as points [distance from p, height above the floor], from p to q. */
function topLine(p: Pt, q: Pt, inward: Pt, s: Over, base: Plane, floor: number): [number, number][] {
    const len = dist(p, q), e = s.level.elevation;
    const b0 = planeAt(base, p) - e, b1 = planeAt(base, q) - e;
    const out: [number, number][] = [];
    const put = (t: number, z: number) => {
        const u = t * len, zz = Math.max(floor, z), last = out[out.length - 1];
        if (!last || Math.abs(last[0] - u) > 1e-9 || Math.abs(last[1] - zz) > 1e-9) out.push([u, zz]);
    };
    const spans = len > 1e-9 && s.cover ? s.cover.profile(add(p, mul(inward, INSIDE)), add(q, mul(inward, INSIDE))) : [];
    let t = 0;
    for (let i = 0; i < spans.length; i++) {
        const sp = spans[i]!;
        let t0 = Math.max(t, sp.t0), t1 = sp.t1;
        if ((t0 - t) * len < SNAP) t0 = t;
        if ((1 - t1) * len < SNAP && (i === spans.length - 1 || spans[i + 1]!.t0 >= 1)) t1 = 1;
        if (t1 <= t0) continue;
        if (t0 > t) { put(t, b0 + (b1 - b0) * t); put(t0, b0 + (b1 - b0) * t0); }
        // the plane at the true line, not at the one we asked for
        const r0 = planeAt(sp.cell.plane, lerp(p, q, t0)) - e, r1 = planeAt(sp.cell.plane, lerp(p, q, t1)) - e;
        if (s.raise) { put(t0, r0); put(t1, r1); }
        else {
            const c0 = b0 + (b1 - b0) * t0, c1 = b0 + (b1 - b0) * t1, d0 = r0 - c0, d1 = r1 - c1;
            put(t0, Math.min(r0, c0));
            if (d0 * d1 < -1e-12) {
                const k = d0 / (d0 - d1);
                put(t0 + (t1 - t0) * k, c0 + (c1 - c0) * k);
            }
            put(t1, Math.min(r1, c1));
        }
        t = t1;
    }
    if (t < 1) { put(t, b0 + (b1 - b0) * t); put(1, b1); }
    if (out.length === 1) out.push([len, out[0]![1]]);
    return out;
}

/** The top without a roof, as a plane over the plan (sloped when the two ends differ). */
function basePlane(wall: Wall, level: WallSetting['level']): Plane {
    const chord = norm(sub(wall.b, wall.a)), length = dist(wall.a, wall.b);
    const hA = wall.height ?? level.height, hB = wall.heightB ?? hA, k = length > 0 ? (hB - hA) / length : 0;
    return {a: k * chord.x, b: k * chord.y, c: level.elevation + hA - k * dot(wall.a, chord)};
}

/** The lower edge of a hanging wall as such a plane; null: it stands on the floor. */
function footPlane(wall: Wall, level: WallSetting['level']): Plane | null {
    if (!hangs(wall)) return null;
    const chord = norm(sub(wall.b, wall.a)), length = dist(wall.a, wall.b), [a, b] = footOf(wall), k = length > 0 ? (b - a) / length : 0;
    return {a: k * chord.x, b: k * chord.y, c: level.elevation + a - k * dot(wall.a, chord)};
}
/** Less than this between the lower edge and the top is no wall any more. */
const NOTHING = 5e-4;
/** What closes the slit between a hanging wall and the roof it ends at: so deep, so far in under the roof, and a hair above the wall's lower edge. */
const SEAL = {deep: 0.05, under: 0.01, hair: 0.001};
/** Where along a line the wall has ended: its top (points from left to right) is not above its lower edge there. */
function endedAt(top: readonly Pt[], foot: (x: number) => number): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < top.length; i++) {
        const p = top[i]!, q = top[i + 1]!;
        if (q.x - p.x < 1e-9) continue;
        const a = p.y - foot(p.x) - NOTHING, b = q.y - foot(q.x) - NOTHING;
        if (a > 0 && b > 0) continue;
        const x = p.x + ((q.x - p.x) * a) / (a - b || 1), span: [number, number] = [a > 0 ? x : p.x, b > 0 ? x : q.x], last = out.at(-1);
        if (span[1] - span[0] < 1e-9) continue;
        if (last && span[0] - last[1] < 1e-9) last[1] = span[1];
        else out.push(span);
    }
    return out;
}
interface Under { at: V3; uv: [number, number] }
/** The triangles of a piece as far as its plane lies above the lower edge, cut along the line where the two meet. */
function trianglesOver(piece: Piece, foot: Plane | null): [Pt, Pt, Pt][] {
    const out: [Pt, Pt, Pt][] = [], d = foot && {a: piece.plane.a - foot.a, b: piece.plane.b - foot.b, c: piece.plane.c - foot.c - NOTHING};
    for (let i = 0; i < piece.tris.length; i += 3) {
        const t = [0, 1, 2].map(k => piece.points[piece.tris[i + k]!]!) as [Pt, Pt, Pt], over = d ? splitConvex(t, d.a, d.b, -d.c)[0] : t;
        for (let k = 2; over && k < over.length; k++) out.push([over[0]!, over[k - 1]!, over[k]!]);
    }
    return out;
}
const upright = (x0: number, x1: number): Pt[] => [{x: x0, y: -99}, {x: x1, y: -99}, {x: x1, y: 99}, {x: x0, y: 99}];

/** What stays of the wall over an opening that is too high for it, and how little of an opening is not worth drawing. */
const LINTEL = 0.05, LEAST = 0.15;
/**
 * An opening as its wall can hold it: a gable's window is higher than the wall when the roof is gone. The picture has it
 * as high as there is wall; null: nothing of it is left. The document keeps what the user gave.
 */
export function fitOpening(given: Opening, wall: Wall, s: Over): Opening | null {
    let x = given;
    // a frame begins where the wall does; a passage is a hole, of which the wall's lower edge leaves what it leaves
    if (hangs(wall) && x.type !== 'passage') {
        const [a, b] = footOf(wall), L = dist(wall.a, wall.b) || 1, at = (u: number) => a + (b - a) * Math.min(1, Math.max(0, u / L));
        const low = Math.max(at(x.pos - x.width / 2), at(x.pos + x.width / 2)) + LINTEL, height = x.sill + x.height - low;
        if (low - LINTEL > x.sill + 1e-3) {
            if (height < (x.type === 'window-round' ? Infinity : LEAST)) return null;
            x = {...x, sill: low, height};
        }
    }
    const pl = openingPlace(x, wall), w = pl.width / 2, t = wall.thickness / 2, base = basePlane(wall, s.level), ring = openingHole(x);
    let fits = true, least = Infinity;
    for (const side of [1, -1]) {
        const line = topLine(pl.at(-w, side * t), pl.at(w, side * t), mul(pl.left, -side), s, base, -99), len = line[line.length - 1]![0] || 1;
        for (const [, z] of line) least = Math.min(least, z);
        if (least > x.sill + x.height - 1e-3) continue;
        // a round window may well stand under a slope where its box does not
        const top = (u: number): number => {
            for (let i = 0; i + 1 < line.length; i++) {
                const [a, za] = line[i]!, [b, zb] = line[i + 1]!;
                if (u <= b && b > a) return za + ((zb - za) * (u - a)) / (b - a);
            }
            return line[line.length - 1]![1];
        };
        if (ring.some(p => p.y > top(((p.x + x.width / 2) / x.width) * len) + 1e-3)) fits = false;
    }
    if (fits && (x.type === 'window-round' || least > x.sill + x.height - 1e-3)) return x;
    const height = least - LINTEL - x.sill;
    // a circle pressed flat is no window any more
    return height < (x.type === 'window-round' ? x.height / 2 : LEAST) ? null : {...x, height: Math.min(x.height, height)};
}

class Mesher {
    readonly b = new MeshBuilder();
    /** a triangle that looks along n, whatever way round its corners come */
    tri(p: V3, q: V3, r: V3, n: V3, np: V3, nq: V3, nr: V3, tp: [number, number], tq: [number, number], tr: [number, number]): void {
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
        const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
        const i = this.b.vertex(p, np, tp[0], tp[1]), j = this.b.vertex(q, nq, tq[0], tq[1]), k = this.b.vertex(r, nr, tr[0], tr[1]);
        if (d >= 0) this.b.triangle(i, j, k);
        else this.b.triangle(i, k, j);
    }
}

// on the plan (y down) a clockwise outline has its inside to the right of the way round
const inwardOf = (poly: readonly Pt[], d: Pt): Pt => (signedArea(poly) > 0 ? {x: -d.y, y: d.x} : {x: d.y, y: -d.x});
/** The parts of one wall: `left`, `right`, `top`, `ends`; `seal` where a hanging one ends beside a roof. */
export function wallParts(o: WallOutline, s: WallSetting): Part[] {
    const wall = o.wall, e = s.level.elevation, half = wall.thickness / 2;
    const m = o.axis.length - 1, L = o.length;
    if (L < 1e-6 || wall.thickness <= 0) return [];
    const chord = norm(sub(wall.b, wall.a)), base = basePlane(wall, s.level), foot = footPlane(wall, s.level);
    /** the lower edge of a hanging wall at a place, above the floor */
    const footAt = (p: Pt): number => planeAt(foot!, p) - e;

    // stations along the axis: where it is, and the way to its left face per metre of thickness
    const us: number[] = [], N: Pt[] = [];
    for (let i = 0; i <= m; i++) {
        us.push((L * i) / m);
        const d1 = norm(sub(o.axis[Math.max(1, i)]!, o.axis[Math.max(1, i) - 1]!)), d2 = norm(sub(o.axis[Math.min(m - 1, i) + 1]!, o.axis[Math.min(m - 1, i)]!));
        const n1 = leftOf(d1), mid = norm(add(n1, leftOf(d2)));
        N.push(mul(mid, 1 / Math.max(0.5, dot(mid, n1))));
    }
    const seg = (u: number): number => {
        let i = Math.floor((u / L) * m);
        if (i < 0) i = 0;
        if (i > m - 1) i = m - 1;
        return i;
    };
    /** the place u along the axis and v to its left */
    const at = (u: number, v: number): Pt => {
        const i = seg(u), t = (u - us[i]!) / (us[i + 1]! - us[i]!);
        const a = o.axis[i]!, b = o.axis[i + 1]!, n = N[i]!, n2 = N[i + 1]!;
        return {x: a.x + (b.x - a.x) * t + (n.x + (n2.x - n.x) * t) * v, y: a.y + (b.y - a.y) * t + (n.y + (n2.y - n.y) * t) * v};
    };
    const tangent = (u: number): Pt => norm(sub(o.axis[seg(u) + 1]!, o.axis[seg(u)]!));
    const normalAt = (u: number): Pt => {
        if (m === 1) return N[0]!;
        const i = seg(u), t = Math.min(1, Math.max(0, (u - us[i]!) / (us[i + 1]! - us[i]!)));
        return norm(lerp(N[i]!, N[i + 1]!, t));
    };

    const cutters = (s.cutBy ?? []).map(c => c.polygon);
    /** what of the line p → q (a hair inside this wall) is in a wall that cuts this one, as holes over [from, to] in the face's coordinates */
    const cutAway = (p: Pt, q: Pt, inward: Pt, from: number, to: number): {x0: number; x1: number; ring: Pt[]}[] => {
        const hair = mul(inward, INSIDE / 2);
        return cutters.flatMap(c => spansInside(add(p, hair), add(q, hair), c)).map(([t0, t1]) => {
            const x0 = from + (to - from) * t0, x1 = from + (to - from) * t1;
            return {x0, x1, ring: upright(x0, x1)};
        });
    };
    const beside = (s.cutBy ?? []).flatMap(c => { const f = facesBeside(wall, c.wall); return f ? [f] : []; });
    const holes = [
        ...s.openings.map(x => ({x, pos: x.pos, frame: openingDepths(x, wall.thickness).frame, guest: false})),
        ...(s.guests ?? []).map(g => ({x: g.opening, pos: g.pos, frame: g.frame, guest: true})),
    ].map(h => ({...h, ring: openingHole(h.x).map(p => ({x: p.x + h.pos, y: p.y}))}));
    const parts: Part[] = [];
    const part = (name: string, refPart: string, role: Part['role'], mesher: Mesher, finish: Finish): void => {
        if (mesher.b.empty) return;
        parts.push({key: `wall:${wall.id}:${name}`, ref: {kind: 'wall', id: wall.id, part: refPart}, levelId: s.level.id, role, mesh: mesher.b.build(), finish});
    };

    for (const side of [1, -1] as const) {
        const face = side > 0 ? o.left : o.right;
        const feet = s.feet?.length ? s.feet.map(f => ({u: f.u, drop: side > 0 ? f.left : f.right})) : [{u: 0, drop: side > 0 ? s.dropLeft : s.dropRight}];
        const zb = foot ? -99 : -Math.max(...feet.map(f => f.drop)) - FACE_UNDER;
        const mesher = new Mesher();
        // an unpainted side that is inside along one part and outside along the rest looks like each where it is each
        const given = side > 0 ? wall.finishLeft : wall.finishRight;
        const outsideMesh = !given && feet.some(f => f.drop > 0) && feet.some(f => f.drop === 0) ? new Mesher() : null;
        const isOutside = (u: number): boolean => {
            let k = 0;
            while (k + 1 < feet.length && u >= feet[k + 1]!.u) k++;
            return feet[k]!.drop > 0;
        };
        // where the face's own points are along the wall: the mitred ends are not where the axis ends
        const fu = us.slice();
        fu[0] = dot(sub(face[0]!, o.axis[0]!), tangent(0));
        fu[m] = L + dot(sub(face[m]!, o.axis[m]!), tangent(L));
        let ok = true;
        for (let i = 0; i < m; i++) if (fu[i + 1]! - fu[i]! < 1e-6) ok = false;
        if (ok) {
            const top: Pt[] = [], gone: {x0: number; x1: number; ring: Pt[]}[] = [];
            for (let i = 0; i < m; i++) {
                const inward = mul(norm(lerp(N[i]!, N[i + 1]!, 0.5)), -side);
                gone.push(...cutAway(face[i]!, face[i + 1]!, inward, fu[i]!, fu[i + 1]!));
                const line = topLine(face[i]!, face[i + 1]!, inward, s, base, zb), len = dist(face[i]!, face[i + 1]!) || 1;
                for (const [d, z] of line) top.push({x: fu[i]! + (d / len) * (fu[i + 1]! - fu[i]!), y: z + FACE_OVER});
            }
            // the foot: down to the ground where this side is outside, to the floor where a room is
            const ring: Pt[] = [];
            for (let i = 0; i < feet.length; i++) {
                const from = i === 0 ? fu[0]! : Math.min(fu[m]!, Math.max(fu[0]!, feet[i]!.u));
                const to = i === feet.length - 1 ? fu[m]! : Math.min(fu[m]!, Math.max(fu[0]!, feet[i + 1]!.u));
                if (to - from < 1e-6) continue;
                const y = foot ? zb : -feet[i]!.drop - FACE_UNDER;
                ring.push({x: from, y}, {x: to, y});
            }
            ring.push(...top.toReversed());
            // the lower edge of a hanging wall over this face's own line; it ends where the top comes down to it
            const hem = foot ? face.map((p, i) => ({x: fu[i]!, y: footAt(p)})) : null;
            const lowAt = (u: number): number => {
                let i = 0;
                while (i < m - 1 && u > fu[i + 1]!) i++;
                return hem![i]!.y + ((hem![i + 1]!.y - hem![i]!.y) * (u - fu[i]!)) / (fu[i + 1]! - fu[i]!);
            };
            if (hem) for (const [x0, x1] of endedAt(top.map(p => ({x: p.x, y: p.y - FACE_OVER})), lowAt)) gone.push({x0, x1, ring: upright(x0, x1)});
            const groups: Rings[] = [[ring], ...holes.map(h => [h.ring]), ...gone.map(c => [c.ring]),
                ...(hem ? [[[{x: fu[0]!, y: -99}, ...hem.map(p => ({x: p.x, y: p.y - FACE_OVER})), {x: fu[m]!, y: -99}]]] : [])];
            const t = region(groups, i => {
                if (!i[0]) return false;
                for (let g = 1; g < i.length; g++) if (i[g]) return false;
                return true;
            }, [...(m > 1 ? fu.slice(1, m) : []), ...(foot ? [] : feet.slice(1).map(f => f.u))]);
            const facePoint = (u: number): Pt => {
                let i = 0;
                while (i < m - 1 && u > fu[i + 1]!) i++;
                return lerp(face[i]!, face[i + 1]!, (u - fu[i]!) / (fu[i + 1]! - fu[i]!));
            };
            const flat: V3 = [N[0]!.x * side, 0, N[0]!.y * side];
            const vs = t.points.map(p => {
                const q = facePoint(p.x), n = m === 1 ? flat : ((): V3 => { const w = normalAt(p.x); return [w.x * side, 0, w.y * side]; })();
                // seen from its own side every face reads from left to right, so that nothing is mirrored
                return {p: [q.x, e + p.y, q.y] as V3, n, uv: [side > 0 ? -p.x : p.x, p.y] as [number, number]};
            });
            for (let i = 0; i < t.tris.length; i += 3) {
                const a = vs[t.tris[i]!]!, b = vs[t.tris[i + 1]!]!, c = vs[t.tris[i + 2]!]!;
                const mid = (t.points[t.tris[i]!]!.x + t.points[t.tris[i + 1]!]!.x + t.points[t.tris[i + 2]!]!.x) / 3;
                (outsideMesh && isOutside(mid) ? outsideMesh : mesher).tri(a.p, b.p, c.p, a.n, a.n, b.n, c.n, a.uv, b.uv, c.uv);
            }
            // reveals: from this face to the middle of the frame
            const topAt = (u: number): number => {
                for (let i = 0; i + 1 < top.length; i++) {
                    const a = top[i]!, b = top[i + 1]!;
                    if (u >= a.x && u <= b.x && b.x > a.x) return a.y + ((b.y - a.y) * (u - a.x)) / (b.x - a.x);
                }
                return -Infinity;
            };
            for (const h of holes) {
                const f = Math.min(half, Math.max(-half, h.frame));
                const v0 = side * half, step = h.guest ? undefined : s.thresholds?.get(h.x.id);
                const n = h.ring.length, smooth = n > 8;
                // into the hole, in the wall's own plane: [along, up]
                const en = h.ring.map((p, i) => {
                    const q = h.ring[(i + 1) % n]!, l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
                    return [-(q.y - p.y) / l, (q.x - p.x) / l] as [number, number];
                });
                let run = 0;
                for (let i = 0; i < n; i++) {
                    let p = h.ring[i]!, q = h.ring[(i + 1) % n]!;
                    const l = Math.hypot(q.x - p.x, q.y - p.y);
                    if (hem) {
                        // of a hole that is open below, what the wall still has
                        const dp = p.y - lowAt(p.x), dq = q.y - lowAt(q.x);
                        if (dp <= 0 && dq <= 0) { run += l; continue; }
                        if (dp < 0) p = lerp(q, p, dq / (dq - dp));
                        else if (dq < 0) q = lerp(p, q, dp / (dp - dq));
                    }
                    const mu = (p.x + q.x) / 2, mz = (p.y + q.y) / 2;
                    const start = run;
                    run += l;
                    if (l < 1e-9 || mu <= fu[0]! || mu >= fu[m]! || mz < zb - 1e-6 || mz > topAt(mu) + 1e-6 || gone.some(c => mu > c.x0 && mu < c.x1)) continue;
                    const world = (w: [number, number], u: number): V3 => {
                        const tg = tangent(u);
                        return norm3([tg.x * w[0], w[1], tg.y * w[0]]);
                    };
                    // one walks over the lower edge: the floor of the room on this side goes on there, up to under the leaf
                    const low = step && en[i]![1] > 0.99;
                    if (low && (side > 0 ? step.left : step.right) >= 0) continue;
                    let v1 = low ? step.meet : f;
                    // through a stronger wall alongside the reveal is that one's
                    for (const faces of beside) for (const v of faces) if ((v - v0) * side < 0 && (v - v1) * side > 0) v1 = v;
                    if (Math.abs(v0 - v1) < 1e-4) continue;
                    const into = outsideMesh && isOutside(mu) ? outsideMesh : mesher;
                    const nf = world(en[i]!, mu);
                    const np = smooth ? world([en[i]![0] + en[(i + n - 1) % n]![0], en[i]![1] + en[(i + n - 1) % n]![1]], p.x) : nf;
                    const nq = smooth ? world([en[i]![0] + en[(i + 1) % n]![0], en[i]![1] + en[(i + 1) % n]![1]], q.x) : nf;
                    // on the floor two walls would lay their sills at the same height
                    const lift = h.guest && en[i]![1] > 0.99 ? -0.001 : 0;
                    const P0 = at(p.x, v0), P1 = at(p.x, v1), Q0 = at(q.x, v0), Q1 = at(q.x, v1), depth = Math.abs(v1 - v0);
                    const a: V3 = [P0.x, e + p.y + lift, P0.y], b: V3 = [Q0.x, e + q.y + lift, Q0.y], c: V3 = [Q1.x, e + q.y + lift, Q1.y], d: V3 = [P1.x, e + p.y + lift, P1.y];
                    into.tri(a, b, c, nf, np, nq, nq, [0, start], [0, run], [depth, run]);
                    into.tri(a, c, d, nf, np, nq, np, [0, start], [depth, run], [depth, start]);
                }
            }
        }
        const room = side > 0 ? s.roomLeft : s.roomRight;
        // the underside is a reveal too: each half wears its side's finish, but none of it what is outdoors on the other side
        if (foot && (s.roomLeft === s.roomRight || room)) {
            const reach = wall.thickness * 3 + 0.5, first = tangent(0), last = tangent(L), line = [sub(o.axis[0]!, mul(first, reach)), ...o.axis, add(o.axis[m]!, mul(last, reach))];
            const ways = [N[0]!, ...N, N[m]!], half_ = [...line, ...line.map((p, i) => add(p, mul(ways[i]!, side * wall.thickness))).toReversed()];
            const open = holes.flatMap(h => {
                const w0 = h.pos - h.x.width / 2, w1 = h.pos + h.x.width / 2, z = (u: number) => footAt(at(u, 0));
                return spansInside({x: w0, y: z(w0)}, {x: w1, y: z(w1)}, h.ring).map(([t0, t1]) => [t0, t1].map(k => w0 + (w1 - w0) * k) as [number, number]);
            }).map(([u0, u1]) => {
                const us_ = [u0, ...us.filter(u => u > u0 && u < u1), u1];
                return [...us_.map(u => at(u, wall.thickness)), ...us_.map(u => at(u, -wall.thickness)).toReversed()];
            });
            const n = norm3([foot.a, -1, foot.b]);
            for (const piece of under([o.polygon], s.cover, base, s.raise, [...cutters, ...open], s.roomLeft === s.roomRight ? [half_] : [])) {
                for (const [a, b, c] of trianglesOver(piece, foot)) {
                    const [p, q, r] = [a, b, c].map(x => ({at: [x.x, planeAt(foot, x), x.y] as V3, uv: [dot(sub(x, wall.a), chord), dot(sub(x, wall.a), leftOf(chord))] as [number, number]})) as [Under, Under, Under];
                    mesher.tri(p.at, q.at, r.at, n, n, n, n, p.uv, q.uv, r.uv);
                }
            }
        }
        const name = side > 0 ? 'left' : 'right';
        if (foot && s.slit && s.slit.side !== side) {
            // the sky would shine through as a thread of light; it is closed in the colour of the wall's underside
            const {side: to, width} = s.slit, near = to > 0 ? o.left : o.right, out = mul(leftOf(chord), to * (width + SEAL.under));
            const seal = new Mesher(), p = near[0]!, q = near.at(-1)!, low = (x: Pt): number => e + footAt(x) + SEAL.hair;
            const ring = [p, q, add(q, out), add(p, out)], lower = ring.map((x): V3 => [x.x, low(x), x.y]), upper = lower.map(([x, y, z]): V3 => [x, y + SEAL.deep, z]);
            seal.b.polygon(lower, {normal: [foot.a, -1, foot.b]});
            seal.b.polygon(upper, {normal: [-foot.a, 1, -foot.b]});
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) % 4, d = inwardOf(ring, norm(sub(ring[j]!, ring[i]!)));
                seal.b.polygon([lower[i]!, lower[j]!, upper[j]!, upper[i]!], {normal: [-d.x, 0, -d.y]});
            }
            part('seal', name, 'wall', seal, given ?? DEFAULTS.wallInside);
        }
        if (outsideMesh) {
            part(name, name, 'wall', mesher, DEFAULTS.wallInside);
            part(`${name}:outside`, name, 'wall', outsideMesh, DEFAULTS.wallOutside);
        } else part(name, name, 'wall', mesher, given ?? (room ? DEFAULTS.wallInside : DEFAULTS.wallOutside));
    }

    /** the side of the higher part of the wall beside a ledge, from the ledge up */
    const ledgeEnd = (mesher: Mesher, p: Pt, q: Pt, into: Pt, z: number): void => {
        const len = dist(p, q), n: V3 = [-into.x, 0, -into.y];
        const vs = topLine(p, q, into, s, base, z - e).map(([u, y]) => { const w = lerp(p, q, u / len); return {low: [w.x, z, w.y] as V3, top: [w.x, e + y, w.y] as V3, u, y}; });
        for (let i = 1; i < vs.length; i++) {
            const a = vs[i - 1]!, b = vs[i]!, y0 = z - e;
            mesher.tri(a.low, b.low, b.top, n, n, n, n, [a.u, y0], [b.u, y0], [b.u, b.y]);
            mesher.tri(a.low, b.top, a.top, n, n, n, n, [a.u, y0], [b.u, b.y], [a.u, a.y]);
        }
    };

    // the top: flat, or lying under the roof plane by plane
    const zb = foot ? -99 : -Math.max(s.dropLeft, s.dropRight, ...(s.feet ?? []).map(f => Math.max(f.left, f.right)));
    const topMesh = new Mesher(), ledges = (s.ledges ?? []).map(l => ({...l, mesher: new Mesher()}));
    const across = leftOf(chord);
    for (const piece of under([o.polygon], s.cover, base, s.raise, cutters)) {
        const n = norm3([-piece.plane.a, 1, -piece.plane.b]);
        if (foot) {
            for (const t of trianglesOver(piece, foot)) {
                const [p, q, r] = t.map(x => ({at: [x.x, planeAt(piece.plane, x), x.y] as V3, uv: [dot(sub(x, wall.a), chord), dot(sub(x, wall.a), across)] as [number, number]})) as [Under, Under, Under];
                topMesh.tri(p.at, q.at, r.at, n, n, n, n, p.uv, q.uv, r.uv);
            }
            continue;
        }
        const vs = piece.points.map(p => {
            const r = sub(p, wall.a);
            return {p: [p.x, Math.max(e + zb, planeAt(piece.plane, p)), p.y] as V3, uv: [dot(r, chord), dot(r, across)] as [number, number]};
        });
        const into = (piece.roof && !piece.plane.a && !piece.plane.b && ledges.find(l => l.z === piece.plane.c)?.mesher) || topMesh;
        for (let i = 0; i < piece.tris.length; i += 3) {
            const a = vs[piece.tris[i]!]!, b = vs[piece.tris[i + 1]!]!, c = vs[piece.tris[i + 2]!]!;
            into.tri(a.p, b.p, c.p, n, n, n, n, a.uv, b.uv, c.uv);
        }
    }
    const topFinish = wall.finishTop ?? DEFAULTS.wallTop;
    part('top', 'top', 'wall-top', topMesh, topFinish);
    // one looks at it from the room: it wears what the wall wears there
    ledges.forEach((l, i) => {
        for (const {p, q, into} of l.ends) ledgeEnd(l.mesher, p, q, into, l.z);
        part(`ledge${i || ''}`, l.side, 'wall', l.mesher, (l.side === 'left' ? wall.finishLeft : wall.finishRight) ?? DEFAULTS.wallInside);
    });

    // the ends: the free ones show; the ones at a joint show where the neighbour is lower or gone
    const ends = new Mesher();
    const endFace = (p: Pt, q: Pt, inward: Pt, away: Rings): void => {
        const len = dist(p, q);
        if (len < 1e-6) return;
        const line = topLine(p, q, inward, s, base, zb), f0 = foot ? footAt(p) : zb, f1 = foot ? footAt(q) : zb;
        if (foot) away = [...away, ...endedAt(line.map(([x, y]) => ({x, y})), x => f0 + ((f1 - f0) * x) / len).map(([x0, x1]) => upright(x0, x1))];
        const rim = foot ? FACE_OVER : FACE_UNDER;
        const ring: Pt[] = [{x: 0, y: f0 - rim}, {x: len, y: f1 - rim}, ...line.map(([x, y]) => ({x, y: y + FACE_OVER})).toReversed()];
        const t = region([[ring], ...away.map(r => [r])], i => i[0]! && !i.slice(1).some(Boolean));
        const n: V3 = [-inward.x, 0, -inward.y];
        const vs = t.points.map(r => {
            const w = lerp(p, q, r.x / len);
            return {p: [w.x, e + r.y, w.y] as V3, uv: [r.x, r.y] as [number, number]};
        });
        for (let j = 0; j < t.tris.length; j += 3) {
            const a = vs[t.tris[j]!]!, b = vs[t.tris[j + 1]!]!, c = vs[t.tris[j + 2]!]!;
            ends.tri(a.p, b.p, c.p, n, n, n, n, a.uv, b.uv, c.uv);
        }
    };
    for (let i = 0; i < o.polygon.length; i++) {
        const kind = o.edges[i];
        if (kind !== 'end' && kind !== 'joint') continue;
        const p = o.polygon[i]!, q = o.polygon[(i + 1) % o.polygon.length]!, inward = inwardOf(o.polygon, norm(sub(q, p)));
        endFace(p, q, inward, cutAway(p, q, inward, 0, dist(p, q)).map(c => c.ring));
    }
    // where another wall goes through, this one ends at its faces, like at a T joint
    for (const [k, c] of cutters.entries()) {
        for (let i = 0; i < c.length; i++) {
            const p = c[i]!, q = c[(i + 1) % c.length]!;
            if (dist(p, q) < 1e-6) continue;
            const inward = mul(inwardOf(c, norm(sub(q, p))), -1), hair = mul(inward, INSIDE / 2);
            for (const [t0, t1] of spansInside(add(p, hair), add(q, hair), o.polygon)) {
                const a = lerp(p, q, t0), b = lerp(p, q, t1);
                // along a wall beside this one that end is as long as the wall, and has its windows
                const ua = dot(sub(a, wall.a), chord), ub = dot(sub(b, wall.a), chord), way = Math.sign(ub - ua);
                const open = Math.abs(ub - ua) > dist(a, b) * 0.999 ? holes.map(h => h.ring.map(r => ({x: (r.x - ua) * way, y: r.y}))) : [];
                endFace(a, b, inward, cutters.filter((_, j) => j !== k).flatMap(other => spansInside(add(a, hair), add(b, hair), other))
                    .map(([u0, u1]) => [u0, u1].map(u => u * dist(a, b)) as [number, number])
                    .map(([x0, x1]) => upright(x0, x1)).concat(open));
            }
        }
    }
    part('ends', 'top', 'wall', ends, wall.finishTop ?? wall.finishLeft ?? (s.roomLeft ? DEFAULTS.wallInside : DEFAULTS.wallOutside));
    return parts;
}

const openingsByWall = new WeakMap<object, Map<string, Opening[]>>();
function openingsOf(ctx: BuildContext): Map<string, Opening[]> {
    let map = openingsByWall.get(ctx.doc.openings);
    if (!map) {
        map = new Map();
        for (const id in ctx.doc.openings) {
            const x = ctx.doc.openings[id]!;
            if (x.hidden) continue;
            const list = map.get(x.wallId);
            if (list) list.push(x);
            else map.set(x.wallId, [x]);
        }
        openingsByWall.set(ctx.doc.openings, map);
    }
    return map;
}
const NONE: Opening[] = [], NOBODY: ReadonlySet<string> = new Set();

/** The rooms the document has for the rooms found: by their outline, which the reconciler wrote. */
export function roomsFound(ctx: Pick<BuildContext, 'doc'>, levelId: string): (Room | undefined)[] {
    const found = levelRooms(ctx.doc, levelId).rooms;
    const mine: Room[] = [];
    for (const id in ctx.doc.rooms) if (ctx.doc.rooms[id]!.levelId === levelId && ctx.doc.rooms[id]!.auto) mine.push(ctx.doc.rooms[id]!);
    return found.map(f => mine.find(r => r.polygon.length === f.polygon.length && r.polygon.every((p, i) => p.x === f.polygon[i]!.x && p.y === f.polygon[i]!.y)));
}

interface Built { o: WallOutline; setting: WallSetting; deps: readonly unknown[] }
/** Of two walls that go through each other the one that stays whole: it must be as high as the other one everywhere. null: neither is. */
function stronger(a: Built, b: Built): Built | null {
    if (!a.setting.cover !== !b.setting.cover) return null;
    const over = (p: Built, q: Built): boolean => {
        const [hp, hq] = [p, q].map(({o: {wall}, setting}) => { const h = wall.height ?? setting.level.height; return [h, wall.heightB ?? h]; }) as [number[], number[]];
        if (Math.max(...footOf(p.o.wall)) > Math.min(...footOf(q.o.wall)) + 1e-6) return false;
        return Math.min(...hp) >= Math.max(...hq) && (!p.setting.cover || p.setting.raise || !q.setting.raise);
    };
    const ab = over(a, b), ba = over(b, a);
    if (ab !== ba) return ab ? a : b;
    if (!ab) return null;
    const d = a.o.wall.thickness - b.o.wall.thickness;
    return d > 0 || (d === 0 && a.o.wall.id < b.o.wall.id) ? a : b;
}

export function buildWalls(ctx: BuildContext): void {
    const {doc, cache} = ctx;
    const byWall = openingsOf(ctx);
    doc.levels.forEach((level, index) => {
        const graph = levelGraph(doc, level.id), rooms = levelRooms(doc, level.id);
        if (graph.outlines.size === 0) return;
        const thresholds = levelThresholds(doc, level.id);
        const cover = roofCover(doc, level.id), docRooms = roomsFound(ctx, level.id);
        const toRoof = cover.cells.length ? wallsToRoof(doc, level, i => docRooms[i]?.openCeiling === true) : NOBODY;
        // an upper storey's outer faces go down over the edge of its own slab; a storey at the ground (the lowest one, or
        // the one over a cellar) stands in the ground, so that no gap shows where its floor is above the lawn
        const lowest = index === 0;
        const above = level.elevation - doc.site.groundElevation;
        const deep = lowest || (above > -0.5 && above < 1.5) ? Math.max(level.slab, above + 0.1) : level.slab;
        // but where a cellar is below, its own walls stand in the ground, and its windows look out there
        const under = lowest || deep === level.slab ? [] : levelRooms(doc, doc.levels[index - 1]!.id).exteriors;
        // where the ground falls away from the house its walls go down after it
        const terrain = deep === level.slab && !lowest ? null : groundAt(doc);
        const todo: Built[] = [], shown = new Map<string, Opening[]>();
        for (const o of graph.outlines.values()) {
            const wall = o.wall;
            if (wall.hidden) continue;
            const stretches = rooms.stretches.get(wall.id) ?? [];
            // one finish per side: a side is "inside" when rooms lie along most of it
            let lenLeft = 0, lenRight = 0, len = 0;
            const feet: {u: number; left: number; right: number}[] = [];
            const overCellar = wall.sagitta ? [] : under.flatMap(x => spansInside(wall.a, wall.b, x)).map(([t0, t1]) => [t0 * o.length, t1 * o.length] as const);
            const falls = terrain ? [1, -1].flatMap(side => { const off = mul(leftOf(norm(sub(wall.b, wall.a))), side * (wall.thickness / 2 + 0.05)); return terrain.along(add(wall.a, off), add(wall.b, off)).map(x => x.z); }).reduce((m, z) => Math.min(m, z), Infinity) : Infinity;
            const deepHere = Math.max(deep, level.elevation - falls + 0.1);
            const dropAt = (u: number): number => (overCellar.some(([a, b]) => u > a && u < b) || (wall.sagitta && under.some(x => pointInPolygon(o.axis[o.axis.length >> 1]!, x))) ? level.slab : deepHere);
            const drop = dropAt(o.length / 2);
            for (const st of stretches) {
                const l = st.u1 - st.u0;
                len += l;
                if (st.left >= 0) lenLeft += l;
                if (st.right >= 0) lenRight += l;
                // decided piece by piece: a side stands in the ground (or covers the slab's edge) where no room lies at it
                const from = [st.u0, ...overCellar.flat().filter(u => u > st.u0 + 1e-3 && u < st.u1 - 1e-3).toSorted((a, b) => a - b)];
                from.forEach((u, i) => {
                    const d = dropAt((u + (from[i + 1] ?? st.u1)) / 2);
                    const f = {u, left: st.left < 0 ? d : 0, right: st.right < 0 ? d : 0}, last = feet[feet.length - 1];
                    if (!last || last.left !== f.left || last.right !== f.right) feet.push(f);
                });
            }
            // what hangs over a roof looks out over it, whatever lies below on the floor
            const up = hangs(wall), roofLeft = up && overRoof(doc, wall, 'left'), roofRight = up && overRoof(doc, wall, 'right');
            const roomLeft = lenLeft > len / 2 && !roofLeft, roomRight = lenRight > len / 2 && !roofRight;
            const width = roofLeft !== roofRight ? slitAtRoof(doc, wall) : 0;
            if (up) feet.length = 0;
            const raise = toRoof.has(wall.id);
            const met = wall.toRoof === false || cover.cells.length === 0 ? null : wallCover(doc, wall), use = met && met.cover;
            const dropLeft = up ? 0 : feet[0]?.left ?? drop, dropRight = up ? 0 : feet[0]?.right ?? drop;
            const given = byWall.get(wall.id) ?? NONE, openings: Opening[] = [];
            const top = {level, cover: use, raise};
            for (const x of given) {
                const fit = fitOpening(x, wall, top);
                if (fit) openings.push(fit);
                if (fit !== x) ctx.fitted.set(x.id, fit);
            }
            shown.set(wall.id, openings);
            const steps = openings.map(x => { const t = thresholds.get(x.id); return t ? `${t.left >= 0}${t.right >= 0}${t.meet}` : ''; }).join('|');
            const key = feet.length > 1 ? feet.map(f => `${f.u}:${f.left}:${f.right}`).join('|') : '';
            const setting: WallSetting = {level, cover: use, raise, roomLeft, roomRight, dropLeft, dropRight, ...(feet.length > 1 ? {feet} : {}), ...(width > 0 ? {slit: {side: roofLeft ? 1 : -1, width}} : {}), ...(met?.ledges.length ? {ledges: met.ledges} : {}), openings, thresholds};
            todo.push({o, setting, deps: [o, level, use, raise, roomLeft, roomRight, dropLeft, dropRight, key, width, roofLeft, steps, openings.map(x => `${x.id}:${x.sill}:${x.height}`).join('|'), ...given]});
        }
        const byId = new Map(todo.map(x => [x.o.wall.id, x])), cuts = new Map<string, WallOutline[]>();
        for (const [p, q] of overlappingWalls(graph)) {
            const a = byId.get(p.wall.id), b = byId.get(q.wall.id), win = a && b && stronger(a, b);
            if (!win) continue;
            const lost = win === a ? b : a, list = cuts.get(lost.o.wall.id);
            if (list) list.push(win.o);
            else cuts.set(lost.o.wall.id, [win.o]);
        }
        const through = guestsOf(graph, shown);
        for (const {o, setting, deps} of todo) {
            const cutBy = cuts.get(o.wall.id) ?? [], guests = through.get(o.wall.id) ?? [];
            ctx.parts.push(...cache.get(`wall:${o.wall.id}`, [...deps, guests.length ? JSON.stringify(guests) : '', ...cutBy], () => wallParts(o, {...setting, cutBy, guests})));
        }
    });
}

// Our walls and rooms in the terms of Sweet Home 3D: a wall has one slope and at most one neighbour at each end, a room one outline.
import {hangs} from '../geom/hanging.ts';
import {wallArc} from '../geom/openings.ts';
import {levelRooms} from '../geom/rooms.ts';
import {planeAt, type RoofCover} from '../geom/roof.ts';
import {dist, dot, leftOf, lerp, norm, pointInPolygon, sub} from '../geom/vec.ts';
import {DEFAULTS, onLevel} from '../model/doc.ts';
import type {Finish, HomeDoc, Id, Level, Pt, Wall} from '../model/types.ts';

/** Holes are joined to the outline by a cut of no width. */
export function keyhole(outer: readonly Pt[], holes: readonly (readonly Pt[])[]): Pt[] {
    let ring = [...outer];
    const turn = (r: readonly Pt[]): number => r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0);
    for (const hole of holes.toSorted((a, b) => Math.min(...a.map(p => p.x)) - Math.min(...b.map(p => p.x)))) {
        const h = turn(hole) > 0 === turn(outer) > 0 ? hole.toReversed() : [...hole];
        let best: [number, number, number] = [Infinity, 0, 0];
        // the shortest way between two corners crosses nothing
        ring.forEach((p, i) => h.forEach((q, k) => {
            const d = dist(p, q);
            if (d < best[0]) best = [d, i, k];
        }));
        const [, i, k] = best;
        ring = [...ring.slice(0, i + 1), ...h.slice(k), ...h.slice(0, k + 1), ...ring.slice(i)];
    }
    return ring;
}

export interface WallPiece {
    /** the wall's own id for its longest piece */
    id: Id;
    wall: Wall;
    a: Pt;
    b: Pt;
    /** above the level's floor */
    ha: number;
    hb: number;
    left: Finish;
    right: Finish;
    start?: Id;
    end?: Id;
}
export function wallPieces(doc: HomeDoc, level: Level, cover: RoofCover): WallPiece[] {
    const {sides, outer} = levelRooms(doc, level.id), out: WallPiece[] = [];
    const openRooms = onLevel(doc.rooms, level.id).filter(r => r.auto && r.openCeiling);
    for (const wall of onLevel(doc.walls, level.id)) {
        const length = dist(wall.a, wall.b);
        // there a wall always stands on the floor: one that hangs goes as a piece with its mesh (sh3d-export.ts)
        if (wall.hidden || length < 1e-3 || hangs(wall)) continue;
        const o = outer.get(wall.id), s = sides.get(wall.id), n = leftOf(norm(sub(wall.b, wall.a))), mid = lerp(wall.a, wall.b, 0.5);
        const beside = (sign: number): Pt => ({x: mid.x + n.x * sign * (wall.thickness / 2 + 0.05), y: mid.y + n.y * sign * (wall.thickness / 2 + 0.05)});
        // like in build/walls.ts: a wall between two rooms with a ceiling stops at that ceiling, all others go up to the roof
        const raise = !s || s.left < 0 || s.right < 0 || openRooms.some(r => pointInPolygon(beside(1), r.polygon) || pointInPolygon(beside(-1), r.polygon));
        const line = topOf(wall, level, wall.toRoof === false || wallArc(wall) ? null : cover, raise);
        const finish = {
            left: wall.finishLeft ?? (o?.left ? DEFAULTS.wallOutside : DEFAULTS.wallInside), right: wall.finishRight ?? (o?.right ? DEFAULTS.wallOutside : DEFAULTS.wallInside),
        };
        const mine: WallPiece[] = [];
        for (let i = 1; i < line.length; i++) {
            const [t0, z0] = line[i - 1]!, [t1, z1] = line[i]!, last = mine.at(-1);
            if ((t1 - t0) * length < 0.005) continue;
            const straightOn = last && Math.abs(last.hb - z0) < 1e-4 && Math.abs((last.hb - last.ha) / dist(last.a, last.b) - (z1 - z0) / ((t1 - t0) * length)) < 1e-4;
            if (straightOn) {
                last.b = lerp(wall.a, wall.b, t1);
                last.hb = z1;
            } else mine.push({id: '', wall, a: last?.b ?? wall.a, b: lerp(wall.a, wall.b, t1), ha: z0, hb: z1, ...finish});
        }
        if (mine.length === 0) continue;
        mine.at(-1)!.b = wall.b;
        const long = mine.reduce((m, p) => (dist(p.a, p.b) > dist(m.a, m.b) + 1e-6 ? p : m));
        let k = 2;
        for (const p of mine) p.id = p === long ? wall.id : `${wall.id}~${k++}`;
        mine.forEach((p, i) => {
            if (mine[i - 1]) p.start = mine[i - 1]!.id;
            if (mine[i + 1]) p.end = mine[i + 1]!.id;
        });
        out.push(...mine);
    }
    join(out);
    return out;
}

/** The top along the axis: [share of the length, height] with a point wherever its slope changes. */
function topOf(wall: Wall, level: Level, cover: RoofCover | null, raise: boolean): [number, number][] {
    const h0 = wall.height ?? level.height, h1 = wall.heightB ?? h0, length = dist(wall.a, wall.b), n = leftOf(norm(sub(wall.b, wall.a)));
    const base = (t: number): number => h0 + (h1 - h0) * t, line: [number, number][] = [];
    const put = (t: number, h: number): void => {
        const last = line.at(-1);
        if (!last || Math.abs(last[0] - t) * length > 1e-4 || Math.abs(last[1] - h) > 1e-4) line.push([t, Math.max(0.01, h)]);
    };
    let at = 0;
    for (const span of cover?.profile(wall.a, wall.b) ?? []) {
        const t0 = Math.max(at, span.t0), t1 = Math.min(1, span.t1), {plane} = span.cell;
        if ((t1 - t0) * length < 0.005) continue;
        if (t0 > at + 1e-6) {
            put(at, base(at));
            put(t0, base(t0));
        }
        // a top is level across the wall there: take the lower face, so that it does not come through the roof
        const drop = Math.abs(dot({x: plane.a, y: plane.b}, n)) * (wall.thickness / 2);
        const roof = (t: number): number => planeAt(plane, lerp(wall.a, wall.b, t)) - level.elevation - drop;
        if (raise) {
            put(t0, roof(t0));
            put(t1, roof(t1));
        } else {
            const d0 = roof(t0) - base(t0), d1 = roof(t1) - base(t1);
            put(t0, base(t0) + Math.min(0, d0));
            if (d0 * d1 < 0) {
                const t = t0 + ((t1 - t0) * d0) / (d0 - d1);
                put(t, base(t));
            }
            put(t1, base(t1) + Math.min(0, d1));
        }
        at = t1;
    }
    if (at < 1 - 1e-6) {
        put(at, base(at));
        put(1, base(1));
    }
    return line;
}

/** Corners, always named on both walls. Of three walls at one point the two thickest that turn are joined. */
function join(walls: readonly WallPiece[]): void {
    const ends = walls.flatMap(p => [
        ...(p.start ? [] : [{p, at: p.a, key: 'start' as const, dir: norm(sub(p.b, p.a))}]), ...(p.end ? [] : [{p, at: p.b, key: 'end' as const, dir: norm(sub(p.a, p.b))}]),
    ]);
    const pairs = ends.flatMap((x, i) => ends.slice(i + 1).filter(y => y.p !== x.p && dist(x.at, y.at) < 0.005).map(y => ({
        x, y, rank: Math.min(x.p.wall.thickness, y.p.wall.thickness) - 0.01 * Math.abs(dot(x.dir, y.dir)),
    })));
    for (const {x, y} of pairs.toSorted((a, b) => b.rank - a.rank)) {
        if (x.p[x.key] || y.p[y.key]) continue;
        x.p[x.key] = y.p.id;
        y.p[y.key] = x.p.id;
    }
}

// The body of the house on a storey: what a new storey above or below takes over. A garage or a porch that has neither a storey nor the
// main roof above it stays what it is, an annexe of one storey.
import {roomsOfGraph} from '../../geom/rooms.ts';
import {region, trianglesArea} from '../../geom/region.ts';
import {add, area, cross, dist, leftOf, lerp, mul, pointInPolygon, same, sub} from '../../geom/vec.ts';
import {wallGraph} from '../../geom/walls.ts';
import type {Finish, HomeDoc, Id, Pt, Wall} from '../types.ts';
import {axisAt, axisLength, dirOf, isStraight, outerSide, outerWalls, plainWalls} from './lines.ts';

/** A roof smaller than this share of the biggest one covers an annexe. */
const ANNEXE = 0.4;

/** A stretch of a wall that closes the body off, from a to b. */
interface Stretch {
    wall: Wall;
    a: Pt;
    b: Pt;
    outside: 'left' | 'right';
    /** outdoors is behind it, not an annexe */
    facade: boolean;
}

/** What stands above a storey: the storey there and the main roofs (and `roof`, however small). */
function covers(doc: HomeDoc, levelId: Id, roof?: Id): Pt[][] {
    const i = doc.levels.findIndex(l => l.id === levelId), above = doc.levels[i + 1];
    const biggest = Math.max(0, ...Object.values(doc.roofs).map(r => area(r.footprint)));
    const roofs = Object.values(doc.roofs).filter(r => r.levelId === levelId && (r.id === roof || area(r.footprint) >= biggest * ANNEXE)).map(r => r.footprint);
    return [...roofs, ...(above ? roomsOfGraph(wallGraph(plainWalls(doc, above.id))).exteriors : [])];
}

const whole = (walls: readonly Wall[]): Stretch[] =>
    outerWalls(walls).map(wall => ({wall, a: wall.a, b: wall.b, outside: outerSide(walls, wall) ?? 'left', facade: true}));

function stretches(doc: HomeDoc, levelId: Id, roof?: Id): Stretch[] {
    const walls = plainWalls(doc, levelId), over = covers(doc, levelId, roof), {rooms} = roomsOfGraph(wallGraph(walls));
    const rings = rooms.map(r => [r.polygon, ...r.holes]);
    const main = rings.map(r => trianglesArea(region([r, ...over.map(o => [o])], i => i[0]! && i.includes(true, 1))) > trianglesArea(region([r], i => i[0]!)) / 2);
    if (!main.includes(true) || !main.includes(false)) return whole(walls);

    const roomAt = (p: Pt): number => rings.findIndex(r => pointInPolygon(p, r[0]!) && !r.slice(1).some(h => pointInPolygon(p, h)));
    const out: Stretch[] = [];
    for (const wall of walls) {
        const L = axisLength(wall), d = dirOf(wall), stops = [0, L];
        // walls that meet it may be where the body ends and the annexe goes on
        if (isStraight(wall)) for (const u of walls) {
            const x = u !== wall && isStraight(u) ? crossing(wall, u) : null;
            if (x && [u.a, u.b].some(p => dist(p, x) <= (wall.thickness + u.thickness) / 2)) stops.push(Math.min(L, Math.max(0, (x.x - wall.a.x) * d.x + (x.y - wall.a.y) * d.y)));
        }
        stops.sort((p, q) => p - q);
        let last: (Stretch & {to: number}) | null = null;
        for (let i = 0; i + 1 < stops.length; i++) {
            const from = stops[i]!, to = stops[i + 1]!;
            if (to - from < 0.01) continue;
            const seen = (s: 1 | -1): {main: boolean; outdoors: boolean} => {
                const at = [0.5, 0.25, 0.75].map(t => {
                    const q = axisAt(wall, from + (to - from) * t);
                    return roomAt(add(q.p, mul(leftOf(q.d), s * (wall.thickness / 2 + 0.02))));
                });
                return {main: at.some(r => main[r] === true), outdoors: at.every(r => r < 0)};
            };
            const l = seen(1), r = seen(-1);
            if (l.main === r.main) {
                last = null;
                continue;
            }
            const outside = l.main ? 'right' : 'left', facade = (l.main ? r : l).outdoors, b = to === L ? wall.b : lerp(wall.a, wall.b, to / L);
            if (last && last.outside === outside && Math.abs(last.to - from) < 0.011) {
                last.b = b;
                last.to = to;
                last.facade ||= facade;
            } else {
                last = {wall, a: from === 0 ? wall.a : lerp(wall.a, wall.b, from / L), b, outside, facade, to};
                out.push(last);
            }
        }
    }
    // an end that stood somewhere in the thickness of the wall it met comes to a corner with it now
    for (const s of out) for (const e of ['a', 'b'] as const) {
        if (!isStraight(s.wall) || out.some(o => o !== s && (same(o.a, s[e]) || same(o.b, s[e])))) continue;
        for (const o of out) for (const f of ['a', 'b'] as const) {
            const x = o !== s && isStraight(o.wall) ? crossing(s.wall, o.wall) : null, near = (s.wall.thickness + o.wall.thickness) / 2;
            if (x && dist(x, s[e]) <= near && dist(x, o[f]) <= near) s[e] = o[f] = x;
        }
    }
    return out;
}
/** Where the axes of two walls would cross; null when they run nearly the same way. */
function crossing(w: Wall, u: Wall): Pt | null {
    const d = dirOf(w), e = dirOf(u), k = cross(d, e);
    return Math.abs(k) < 0.17 ? null : add(w.a, mul(d, cross(sub(u.a, w.a), e) / k));
}

export type BodyWall = Omit<Wall, 'id' | 'levelId'>;
/**
 * The outer walls a new storey next to this one gets, not yet on any level. Inside they are plain; outside they carry on the façade,
 * unless the storey lies in the ground.
 */
export function bodyWalls(doc: HomeDoc, levelId: Id, o: {buried?: boolean; /** with its annexes */ all?: boolean; /** what this roof covers belongs to the body too */ roof?: Id} = {}): BodyWall[] {
    const list = o.all ? whole(plainWalls(doc, levelId)) : stretches(doc, levelId, o.roof), key = (s: Stretch) => (s.outside === 'left' ? 'finishLeft' : 'finishRight');
    // where the annexe was there is no façade yet: the one the house has most of
    const by = new Map<string, {finish: Finish | undefined; metres: number}>();
    for (const s of list) if (s.facade) {
        const finish = s.wall[key(s)], id = JSON.stringify(finish ?? null), x = by.get(id) ?? {finish, metres: 0};
        by.set(id, {finish, metres: x.metres + dist(s.a, s.b)});
    }
    const usual = [...by.values()].toSorted((p, q) => q.metres - p.metres)[0]?.finish;
    const walls = list.map((s): BodyWall => {
        const finish = o.buried ? undefined : s.facade ? s.wall[key(s)] : usual, {sagitta, thickness} = s.wall;
        return {a: {...s.a}, b: {...s.b}, thickness, ...(sagitta ? {sagitta} : {}), ...(finish ? {[key(s)]: JSON.parse(JSON.stringify(finish)) as Finish} : {})};
    });
    // a wall that was only divided because of what stood at it downstairs is one wall here
    for (let i = 0; i < walls.length; i++) {
        const w = walls[i]!, j = w.sagitta ? -1 : walls.findIndex(u => u !== w && !u.sagitta && same(w.b, u.a) && u.thickness === w.thickness && Math.abs(cross(dirOf(w), dirOf(u))) < 1e-6
            && JSON.stringify([w.finishLeft, w.finishRight]) === JSON.stringify([u.finishLeft, u.finishRight]) && !walls.some(v => v !== w && v !== u && (same(v.a, w.b) || same(v.b, w.b))));
        if (j < 0) continue;
        w.b = walls[j]!.b;
        walls.splice(j, 1);
        i = -1;
    }
    return walls;
}

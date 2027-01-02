// Where a downpipe may stand: outside, on an outer wall that goes down behind it to the ground or to a roof below. Whatever
// else is there (a storey that stands further out, a terrace or balcony, a window, a light shaft, the house next door) is
// no place for one.
import type {HomeDoc, Id, Level, Pt} from '../model/types.ts';
import {hangs} from '../geom/hanging.ts';
import {itemType} from '../catalog/index.ts';
import {inRegion, segmentInRegion} from '../geom/clip.ts';
import {awningSize, openingPlace} from '../geom/openings.ts';
import {rimOf, surfaceOf, zoneHeight, zoneRings, zoneSettings} from '../geom/outside.ts';
import {heightOn, isSloped, slopePlane} from '../geom/slope.ts';
import {type RoofBody, planeAt, roofBodies, roofCover, solveRoof} from '../geom/roof.ts';
import {drawnRooms, isIndoors, levelRooms} from '../geom/rooms.ts';
import {lightShafts} from '../geom/shafts.ts';
import {hingedShutters, shutterReach} from '../geom/shutters.ts';
import {groundAt} from '../geom/terrain.ts';
import {add, dot, leftOf, mul, norm, pointInPolygon, rotate, sub} from '../geom/vec.ts';

/** radii of the gutter and the pipe */
export const GUTTER = 0.065, PIPE = 0.04;
/** from the wall to the pipe's axis: it hangs in clips */
const OFF = PIPE + 0.03;
/** half of the square that has to be free around the axis */
const ROOM = PIPE + 0.01;
/** how far the walls of the storeys may stand in front of or behind each other, and from the roof's edge */
const STEP = 0.25;
/** a piece of the way without a wall that does not matter: a slab, a low knee wall nobody drew */
const GAP = 0.6;
/** a terrace, a bed or a kerb up to this height over the ground is what the pipe ends on */
const LOW = 0.5;

/** One point of a pipe: its place on the plan and its elevation. */
export interface PipePoint { p: Pt; z: number }
/** A place on an eave. */
export interface EavePoint {
    body: RoofBody;
    /** on the roof's edge, over the gutter's back */
    p: Pt;
    /** along the eave and inwards from it */
    dir: Pt;
    inwards: Pt;
    /** from the roof's edge inwards to the outside face of the walls the roof was drawn on */
    wall: number;
    /** elevation of the gutter's rim */
    z: number;
}

interface Face { p: Pt; dir: Pt; out: Pt; length: number; top(u: number): number }
interface Storey { level: Level; foot: number; faces: Face[]; rings: readonly Pt[][]; rooms: readonly Pt[][]; decks: readonly Pt[][] }

/** Looks up what stands in the way once; the answer is the way of a pipe from the gutter down, or null where none can be. */
export function pipeStands(doc: HomeDoc): (e: EavePoint) => PipePoint[] | null {
    const ground = doc.site.groundElevation, terrain = groundAt(doc);
    const storeys: Storey[] = doc.levels.map((level, index) => {
        const found = levelRooms(doc, level.id), above = level.elevation - ground;
        const drawn = Object.values(doc.rooms).filter(r => r.levelId === level.id && !r.auto && !r.hidden && r.polygon.length >= 3);
        const rooms = [...found.rooms.map(r => r.polygon), ...drawnRooms(doc, level.id)];
        const faces = Object.values(doc.walls).filter(w => w.levelId === level.id && !w.hidden && !w.sagitta && !hangs(w)).flatMap(w => {
            const d = sub(w.b, w.a), length = Math.hypot(d.x, d.y), dir = norm(d);
            if (length < 0.05) return [];
            const h = w.height ?? level.height, hb = w.heightB ?? h;
            return [1, -1].map((side): Face => {
                const out = mul(leftOf(dir), side);
                return {p: add(w.a, mul(out, w.thickness / 2)), dir, out, length, top: u => level.elevation + h + ((hb - h) * Math.max(0, Math.min(length, u))) / length};
            });
        });
        // the walls of the storey at the ground go down into it (build/walls.ts), those of the others over the edge of their slab
        const foot = index === 0 || (above > -0.5 && above < 1.5) ? Math.min(ground, terrain?.low ?? ground, level.elevation - level.slab) : level.elevation - level.slab;
        return {level, foot, faces, rings: found.exteriors, rooms, decks: drawn.filter(r => !isIndoors(doc, r)).map(r => r.polygon)};
    });
    const inner = Object.values(doc.rooms).filter(r => !r.auto && !r.hidden && r.polygon.length >= 3 && isIndoors(doc, r));
    const openings = Object.values(doc.openings).flatMap(o => {
        const wall = doc.walls[o.wallId], level = wall && doc.levels.find(l => l.id === wall.levelId);
        if (!wall || !level || o.hidden) return [];
        const pl = openingPlace(o, wall), over = o.shutter?.kind === 'awning' ? awningSize(o).over : 0;
        const own = {...pl, half: pl.width / 2 + over + 0.15, z0: level.elevation + o.sill, z1: level.elevation + o.sill + o.height};
        // and clear of where the leaves of hinged shutters lie
        const hinged = hingedShutters(o, wall), [u0, u1] = hinged ? shutterReach(hinged) : [0, 0];
        return hinged ? [own, {...own, p: pl.at((u0 + u1) / 2, 0), half: (u1 - u0) / 2 + 0.07}] : [own];
    });
    const roofs = roofBodies(doc).map(body => ({body, faces: solveRoof(body.roof, body.level.elevation, 'top').faces}));
    const shafts = lightShafts(doc);
    const zones = doc.levels.flatMap(l => [...zoneSettings(doc, l.id)].map(([id, s]) => {
        const zone = doc.zones[id]!;
        return {ring: zoneRings(zone).outer, at: isSloped(zone) ? (p: Pt) => heightOn(slopePlane(zone, s.ground ?? s.levelElevation), p) : (lie => (lie.lies ? (p: Pt) => surfaceOf(lie, p) : null))(zoneHeight(zone, s)), onGround: s.ground !== null, sunk: zone.height < 0 || zone.kind === 'water' || zone.kind === 'pool', z: (s.ground ?? s.levelElevation) + Math.max(0, zone.height, rimOf(zone)?.height ?? 0)};
    }));
    // furniture is pushed aside, but a pergola, a carport or a glass roof over the terrace stays; a tree grows past
    const roofed = Object.values(doc.items).flatMap(i => {
        const level = doc.levels.find(l => l.id === i.levelId);
        return !level || i.hidden || i.w < 0.8 || i.d < 0.8 || itemType(i.type)?.category === 'plants' ? [] : [{i, z0: level.elevation + i.elevation, z1: level.elevation + i.elevation + i.h}];
    });

    return e => {
        const y1 = e.z - GUTTER - 0.07, slant = (wall: number): number => y1 - Math.max(0.1, (wall + GUTTER) * 0.9);
        const at = (off: number): Pt => add(e.p, mul(e.inwards, off));

        /** Where a pipe with its axis at p would end, and the storey whose roof it ends on; null when something is half in its way. */
        const endAt = (p: Pt): {z: number; on: Id | null} | null => {
            const earth = terrain?.height(p) ?? ground;
            let z = earth, on: Id | null = null;
            for (const zone of zones) {
                if (!pointInPolygon(p, zone.ring)) continue;
                const slope = zone.at?.(p);
                if (slope !== undefined) {
                    if (zone.onGround && slope < earth - 0.05) return null;
                    if (zone.onGround) z = Math.max(z, slope);
                } else if (zone.sunk) { if (zone.onGround) return null; } else if (zone.onGround) z = Math.max(z, zone.z);
            }
            // beside a roof it must clear the edge and the gutter there
            const near = [p, ...[-1, 1].flatMap(s => [ROOM, -0.2].map(v => add(p, add(mul(e.dir, 0.2 * s), mul(e.inwards, v)))))];
            for (const {body, faces} of roofs) {
                if (body === e.body) continue;
                const over = (q: Pt): number | null => {
                    let top: number | null = null;
                    for (const f of faces) if (f.regions.some(r => inRegion(q, r.outer, r.holes))) top = Math.max(top ?? -Infinity, planeAt(f.plane, q));
                    return top;
                };
                const own = over(p);
                if (own !== null) {
                    if (own < e.z && own > z) { z = own; on = body.ground ? null : body.level.id; }
                } else if (!body.ground && near.some(q => { const t = over(q); return t !== null && t < e.z && t > z + 0.05; })) return null;
            }
            for (const s of storeys) for (const deck of s.decks) {
                if (s.level.elevation > z && s.level.elevation <= z + LOW && pointInPolygon(p, deck)) z = s.level.elevation;
            }
            return {z, on};
        };

        // the walls say how far out it hangs, and that says where it ends
        let off = e.wall - OFF, end = endAt(at(off));
        for (let pass = 0; ; pass++) {
            if (!end) return null;
            const foot = end.z, p = at(off), bend = slant(off + OFF), up: [number, number][] = [];
            if (bend - foot < 0.2) return null;
            let face = Infinity;
            for (const s of storeys) {
                let best: {v: number; top: number} | null = null;
                for (const f of s.faces) {
                    if (dot(f.out, e.inwards) > -0.999) continue;
                    const u = dot(sub(p, f.p), f.dir), v = dot(sub(f.p, e.p), e.inwards);
                    if (u < ROOM || u > f.length - ROOM || Math.abs(v - e.wall) > STEP || (best && best.v <= v)) continue;
                    let top = f.top(u);
                    // under a roof it is built up to it (or cut by it, which is over the gutter then)
                    if (s.level.id === e.body.level.id) top = Math.max(top, roofCover(doc, s.level.id).at(add(p, mul(e.inwards, v - off + 0.02))) ?? top);
                    // an outer wall: there is a room somewhere behind it, beside the end of the wall that meets it at a corner too
                    if (![0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1].some(d => [0, -0.4, 0.4].some(a => s.rooms.some(r => pointInPolygon(add(at(v + d), mul(e.dir, a)), r))))) continue;
                    best = {v, top};
                }
                if (!best || Math.min(best.top, bend) - Math.max(s.foot, foot) < 0.05) continue;
                face = Math.min(face, best.v);
                up.push([s.foot, best.top]);
            }
            let z = foot;
            for (const [a, b] of up.toSorted((q, r) => q[0] - r[0])) if (a - z <= GAP) z = Math.max(z, b);
            if (!up.length || bend - z > GAP) return null;
            if (Math.abs(face - OFF - off) < 1e-6) break;
            if (pass > 3) return null;
            off = face - OFF;
            end = endAt(at(off));
        }

        const p = at(off), foot = end.z, bend = slant(off + OFF);
        if (bend - foot < 0.2) return null;
        const square = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => add(p, add(mul(e.dir, u! * ROOM), mul(e.inwards, v! * ROOM))));
        const meets = (ring: readonly Pt[]): boolean => pointInPolygon(p, ring) || square.some((q, i) => segmentInRegion(q, square[(i + 1) % 4]!, ring).some(([a, b]) => b - a > 1e-6));
        const outlet = at(-(GUTTER + 0.012)), slope = [outlet, add(outlet, mul(sub(p, outlet), 0.5))];
        // a piece from z0 to z1 of what is there is in the way of the upright pipe / of the bend
        const beside = (z0: number, z1: number): boolean => z1 > foot + 0.05 && z0 < e.z;
        const high = (z0: number, z1: number): boolean => z1 > bend && z0 < e.z;

        for (const s of storeys) {
            const z0 = s.level.elevation - s.level.slab, z1 = s.level.elevation + s.level.height;
            // under the roof it ends on there may be a storey
            if (s.level.id === end.on) continue;
            const inside = [...s.rings, ...inner.filter(r => r.levelId === s.level.id).map(r => r.polygon)];
            if (beside(z0, z1) && inside.some(meets)) return null;
            if (high(z0, z1) && inside.some(r => slope.some(q => pointInPolygon(q, r)))) return null;
            if (beside(z0, s.level.elevation) && s.decks.some(meets)) return null;
        }
        for (const z of zones) if (!z.onGround && z.z > foot + 0.05 && z.z < e.z && meets(z.ring)) return null;
        for (const s of shafts) if (s.top > foot - 0.05 && s.ground < e.z && meets(s.outer)) return null;
        for (const o of openings) {
            if (!beside(o.z0, o.z1)) continue;
            const d = sub(p, o.p);
            if (Math.abs(dot(d, o.dir)) < o.half && Math.abs(dot(d, o.left)) < o.thickness / 2 + 0.3) return null;
        }
        for (const {i, z0, z1} of roofed) {
            if (z1 < foot + 1.9 || z0 > e.z) continue;
            const q = rotate(sub(p, i), -i.rotation);
            if (Math.abs(q.x) < i.w / 2 + ROOM && Math.abs(q.y) < i.d / 2 + ROOM) return null;
        }
        return [{p: outlet, z: e.z - GUTTER + 0.01}, {p: outlet, z: y1}, {p, z: bend}, {p, z: foot}];
    };
}

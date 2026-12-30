// Walls that go through each other or lie on each other. The joints (geom/walls.ts) let both go on; in 3D only one of
// them can be there, or their faces and tops lie in one plane and flicker.
import type {HomeDoc, Id, Opening, Pt, Wall} from '../model/types.ts';
import {footOf} from './hanging.ts';
import {openingDepths, openingPlace} from './openings.ts';
import {levelGraph, type WallGraph, type WallOutline} from './walls.ts';
import {region, trianglesArea} from './region.ts';
import {cross, dot, leftOf, norm, pointInPolygon, sub} from './vec.ts';

/** Less than this in common (m²) is a mitre that is a hair off, not a crossing. */
const COMMON = 1e-4;
const pairs = new WeakMap<WallGraph, [WallOutline, WallOutline][]>();
export function overlappingWalls(graph: WallGraph): [WallOutline, WallOutline][] {
    const known = pairs.get(graph);
    if (known) return known;
    const all = [...graph.outlines.values()].filter(o => o.length > 1e-6).map(o => {
        let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
        for (const p of o.polygon) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
        return {o, x0, y0, x1, y1};
    });
    const out: [WallOutline, WallOutline][] = [];
    for (let i = 0; i < all.length; i++) {
        const a = all[i]!;
        for (let j = i + 1; j < all.length; j++) {
            const b = all[j]!;
            if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) < 1e-3 || Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < 1e-3) continue;
            if (trianglesArea(region([[a.o.polygon], [b.o.polygon]], q => q[0]! && q[1]!)) > COMMON) out.push([a.o, b.o]);
        }
    }
    pairs.set(graph, out);
    return out;
}

/** The parts of the line p → q inside a polygon, as shares of its length. */
export function spansInside(p: Pt, q: Pt, poly: readonly Pt[]): [number, number][] {
    const d = sub(q, p), ts = [0, 1];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!, e = sub(poly[(i + 1) % poly.length]!, a), den = cross(d, e);
        if (Math.abs(den) < 1e-12) continue;
        const w = sub(a, p), t = cross(w, e) / den, u = cross(w, d) / den;
        if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
    ts.sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < ts.length; i++) {
        const [t0, t1] = [ts[i]!, ts[i + 1]!];
        if (t1 - t0 < 1e-9 || !pointInPolygon({x: p.x + (d.x * (t0 + t1)) / 2, y: p.y + (d.y * (t0 + t1)) / 2}, poly)) continue;
        const last = out[out.length - 1];
        if (last && t0 - last[1] < 1e-9) last[1] = t1;
        else out.push([t0, t1]);
    }
    return out;
}

/** Both straight and side by side: an opening in one can go on through the other. */
function alongside(a: Wall, b: Wall): boolean {
    return !a.sagitta && !b.sagitta && Math.abs(cross(norm(sub(a.b, a.a)), norm(sub(b.b, b.a)))) < 1e-3;
}
/** Where the faces of a wall alongside lie, as distances v from this wall's axis (positive = its left). */
export function facesBeside(wall: Wall, other: Wall): [number, number] | null {
    if (!alongside(wall, other)) return null;
    const v = dot(sub(other.a, wall.a), leftOf(norm(sub(wall.b, wall.a))));
    return [v - other.thickness / 2, v + other.thickness / 2];
}

/** An opening of another wall that goes on through this one: where its middle is along the axis, and where its frame stands across. */
export interface Guest { opening: Opening; pos: number; frame: number }
/** What the walls alongside each other have to leave open for each other's doors and windows. */
export function guestsOf(graph: WallGraph, openings: ReadonlyMap<Id, readonly Opening[]>): Map<Id, Guest[]> {
    const out = new Map<Id, Guest[]>();
    for (const pair of overlappingWalls(graph)) for (const [from, to] of [pair, pair.toReversed()] as [WallOutline, WallOutline][]) {
        const list = openings.get(from.wall.id);
        if (!list || from.wall.hidden || !alongside(from.wall, to.wall)) continue;
        const d = norm(sub(to.wall.b, to.wall.a));
        for (const opening of list) {
            const pl = openingPlace(opening, from.wall), p = sub(pl.at(0, openingDepths(opening, from.wall.thickness).frame), to.wall.a), pos = dot(p, d);
            if (pos + opening.width / 2 < 1e-3 || pos - opening.width / 2 > to.length - 1e-3) continue;
            const guest: Guest = {opening, pos, frame: dot(p, leftOf(d))}, known = out.get(to.wall.id);
            if (known) known.push(guest);
            else out.set(to.wall.id, [guest]);
        }
    }
    return out;
}
/** Does a wall that runs across an opening stand in it? */
export function isCovered(doc: HomeDoc, o: Opening): boolean {
    const wall = doc.walls[o.wallId];
    if (!wall || wall.hidden) return false;
    const pl = openingPlace(o, wall), w = pl.width / 2, t = wall.thickness / 2, hole = [pl.at(-w, -t), pl.at(w, -t), pl.at(w, t), pl.at(-w, t)];
    return overlappingWalls(levelGraph(doc, wall.levelId)).some(([a, b]) => {
        const other = a.wall.id === wall.id ? b : b.wall.id === wall.id ? a : null;
        // a low wall may end below a window, a hanging one begin above it
        if (!other || other.wall.hidden || alongside(wall, other.wall) || Math.min(...footOf(other.wall)) >= o.sill + o.height || (other.wall.height !== undefined && Math.max(other.wall.height, other.wall.heightB ?? 0) <= o.sill)) return false;
        return trianglesArea(region([[hole], [other.polygon]], i => i[0]! && i[1]!)) > 1e-3;
    });
}

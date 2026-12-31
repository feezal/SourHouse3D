// Where a roof is cut when the storeys are lifted apart. A roof belongs to the storey its eaves were drawn on, and an attic under it is a
// storey of its own: like a model in layers, the roof is cut level at the floor of each storey that lies under it, and every piece goes
// with its storey.
import {isDraft} from 'immer';
import type {HomeDoc, Id, Level, Pt, Roof, RoofWindow} from '../model/types.ts';
import {inRegion, intersectConvex, splitConvex} from './clip.ts';
import {groundRoofs} from './ground-roofs.ts';
import {roofAround} from './on-roof.ts';
import {planeAt, roofCover, roofWindowFrame, solveRoof} from './roof.ts';
import {levelRooms} from './rooms.ts';
import {area, boundsOf, dist, lerp, r4} from './vec.ts';

/** so far over a floor the roof has to be there: lower down it only leans against the storey */
const OVER = 0.5;
/** m² of a storey's rooms: a side roof drawn a little way into the house does not cover it */
const ROOM = 1;
/** m² that each of two roofs has to be the higher one on, where they lie over each other: a valley, not an overhang above a porch */
const VALLEY = 2;
/** metres between the places that are asked */
const STEP = 0.5;

/** What is over `y` goes with that storey. */
export interface Cut { levelId: Id; y: number }

/**
 * The roofs that lie over more storeys than their own, and where they are cut, upwards. In the plane of the slab's underside: there the walls
 * and rooms below end, and the slab goes up whole inside the upper piece. A roof that is not in it stays whole with its storey.
 */
export function roofCuts(doc: HomeDoc): ReadonlyMap<Id, readonly Cut[]> {
    if (isDraft(doc) || isDraft(doc.roofs)) return find(doc);
    // furniture comes and goes at every step of a drag and has no say in this
    const deps = [doc.levels, doc.walls, doc.rooms, doc.zones, doc.site, doc.dormers, doc.roofWindows], old = known.get(doc.roofs);
    if (old?.deps.every((d, i) => d === deps[i])) return old.cuts;
    const cuts = find(doc);
    known.set(doc.roofs, {deps, cuts});
    return cuts;
}
const known = new WeakMap<HomeDoc['roofs'], {deps: readonly unknown[]; cuts: ReadonlyMap<Id, readonly Cut[]>}>();

function find(doc: HomeDoc): ReadonlyMap<Id, readonly Cut[]> {
    const ground = groundRoofs(doc), at = new Map(doc.levels.map((l, i) => [l.id, i]));
    const roofs = Object.values(doc.roofs).filter(r => !r.hidden && !ground.has(r.id) && at.has(r.levelId) && r.footprint.length >= 3);
    const own = (r: Roof): number => at.get(r.levelId)!, storeys = new Map(roofs.map(r => [r.id, new Set<number>()]));
    const lowest = Math.min(...roofs.map(own));
    doc.levels.forEach((level, i) => {
        if (i > lowest) for (const id of over(doc, level)) if (i > at.get(doc.roofs[id]!.levelId)!) storeys.get(id)?.add(i);
    });
    // roofs that run into each other are one lid: cut in different planes, each would have a hole where the other one was
    if ([...storeys.values()].some(s => s.size)) {
        const pairs = roofs.flatMap((a, k) => roofs.slice(k + 1).filter(b => meet(doc, a, b)).map(b => [a, b] as const));
        for (let again = true; again;) {
            again = false;
            for (const [a, b] of [...pairs, ...pairs.map(([a, b]) => [b, a] as const)]) for (const i of [own(a), ...storeys.get(a.id)!]) {
                const s = storeys.get(b.id)!;
                if (i <= own(b) || s.has(i)) continue;
                s.add(i);
                again = true;
            }
        }
    }
    return new Map(roofs.flatMap(r => {
        const cuts: Cut[] = [];
        for (const i of [...storeys.get(r.id)!].sort((a, b) => a - b)) {
            const l = doc.levels[i]!, y = l.elevation - l.slab;
            // two storeys at one height: the later one has it, as the storeys lie over each other in the list
            while (cuts.length && cuts.at(-1)!.y > y - 1e-6) cuts.pop();
            cuts.push({levelId: l.id, y});
        }
        return cuts.length ? [[r.id, cuts] as const] : [];
    }));
}
/** The storey of the piece that a height lies in. */
export const storeyAt = (own: Id, cuts: readonly Cut[], y: number): Id => cuts.findLast(c => y > c.y + 1e-6)?.levelId ?? own;

/**
 * The storey a roof window lights: that in which its middle lies, for a roof goes on over the attic. `up`: how much higher the floor there
 * is than the one its sill is stored above, the roof's own.
 */
export function windowStorey(doc: HomeDoc, x: RoofWindow): {level: Level; up: number} | null {
    const roof = doc.roofs[x.roofId], own = roof && doc.levels.find(l => l.id === roof.levelId);
    if (!roof || !own) return null;
    const cuts = roofCuts(doc).get(roof.id), f = cuts && roofWindowFrame(x, roof, own.elevation);
    const level = (f && doc.levels.find(l => l.id === storeyAt(own.id, cuts, planeAt(f.plane, lerp(f.rect[0]!, f.rect[2]!, 0.5))))) || own;
    return {level, up: r4(level.elevation - own.elevation)};
}

/** The roofs that really lie over a storey: over its rooms; where it has none, an attic without walls at the eaves, over its walls. */
function over(doc: HomeDoc, level: Level): Id[] {
    const {cells} = roofCover(doc, level.id), sum = new Map<Id, number>();
    if (!cells.length) return [];
    const ask = (p: Pt, counts: number): void => {
        let best: Id | null = null, high = level.elevation + OVER;
        for (const c of cells) {
            const z = c.plane.a * p.x + c.plane.b * p.y + c.plane.c;
            if (z > high && inRegion(p, c.polygon, c.holes)) [best, high] = [c.roofId, z];
        }
        if (best) sum.set(best, (sum.get(best) ?? 0) + counts);
    };
    const drawn = Object.values(doc.rooms).filter(r => r.levelId === level.id && !r.auto), rooms = [...levelRooms(doc, level.id).rooms, ...drawn];
    for (const {polygon} of rooms) {
        const b = boundsOf(polygon);
        if (!b) continue;
        for (let x = b.minX + STEP / 2; x < b.maxX; x += STEP) for (let y = b.minY + STEP / 2; y < b.maxY; y += STEP) {
            if (inRegion({x, y}, polygon)) ask({x, y}, STEP * STEP);
        }
    }
    if (!rooms.length) for (const w of Object.values(doc.walls)) {
        if (w.levelId !== level.id) continue;
        const n = Math.round(dist(w.a, w.b) / STEP);
        for (let i = 0; i < n; i++) ask(lerp(w.a, w.b, (i + 0.5) / n), STEP);
    }
    return [...sum].filter(([, m]) => m >= ROOM).map(([id]) => id);
}

/** Do two roofs run into each other, each of them the higher one on a part of what both cover? */
function meet(doc: HomeDoc, a: Roof, b: Roof): boolean {
    const [p, q] = [boundsOf(a.footprint), boundsOf(b.footprint)];
    if (!p || !q || p.minX > q.maxX || q.minX > p.maxX || p.minY > q.maxY || q.minY > p.maxY) return false;
    const faces = (r: Roof) => solveRoof(r, doc.levels.find(l => l.id === r.levelId)!.elevation).faces;
    let above = 0, below = 0;
    for (const f of faces(a)) for (const g of faces(b)) for (const s of f.pieces) for (const u of g.pieces) {
        const both = intersectConvex(s, u);
        if (!both) continue;
        const [x, y, z] = [f.plane.a - g.plane.a, f.plane.b - g.plane.b, f.plane.c - g.plane.c];
        // two eaves at one height side by side: there is no higher one
        if (Math.hypot(x, y) < 1e-9 && Math.abs(z) < 1e-6) continue;
        const [up, down] = splitConvex(both, x, y, -z);
        above += up ? area(up) : 0;
        below += down ? area(down) : 0;
    }
    return above >= VALLEY && below >= VALLEY;
}

/** The roof something on a roof stands on or comes out of, and how high it lies there; of several over each other the one of its own storey. */
export function roofUnder(doc: HomeDoc, i: Parameters<typeof roofAround>[1] & {levelId: Id}): {id: Id; z: number} | null {
    const r = roofAround(doc, i, i.levelId) ?? roofAround(doc, i);
    return r && {id: r.roofId, z: (r.low + r.high) / 2};
}

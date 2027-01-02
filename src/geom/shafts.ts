// Light shafts: where a window reaches below the ground outside, there is a pit in front of it. Nobody draws it; it
// follows from the window, the wall and the ground.
import type {HomeDoc, Id, Level, Opening, Pt, Wall} from '../model/types.ts';
import {openingPlace, openingSpecs} from './openings.ts';
import {region, type Triangles} from './region.ts';
import {levelRooms} from './rooms.ts';
import {groundAt} from './terrain.ts';
import {add, dist, lerp, mul, pointInPolygon} from './vec.ts';

export const SHAFT = {
    /** wider than the opening, on each side */
    beside: 0.1,
    /** clear depth in front of the wall */
    depth: 0.4,
    /** of its own walls */
    wall: 0.05,
    /** its floor lies below the window, its rim above the ground */
    below: 0.15,
    rim: 0.05,
    /** windows whose shafts would leave less than this between them share one */
    join: 0.3,
};

export interface Shaft {
    levelId: Id;
    /** the windows it is for, in the order they stand along the wall */
    openings: Id[];
    /** elevations of its floor, of the ground around it, and of its rim */
    bottom: number;
    ground: number;
    top: number;
    /** along the wall and away from it */
    dir: Pt;
    out: Pt;
    /** clear, and with its walls; one side lies on the face of the house */
    clear: Pt[];
    outer: Pt[];
    /** what of that is not in the house (a corner may stand in the way) */
    inside: Triangles;
    rim: Triangles;
}

/** Which side of its wall looks outside at a window: +1 left, −1 right, 0 when it is not in the outside of the house. */
function outsideAt(doc: HomeDoc, wall: Wall, pos: number): 1 | -1 | 0 {
    const st = levelRooms(doc, wall.levelId).stretches.get(wall.id)?.find(s => pos >= s.u0 - 1e-6 && pos <= s.u1 + 1e-6);
    return !st || st.left < 0 === st.right < 0 ? 0 : st.left < 0 ? 1 : -1;
}

/** Would this opening stand in the ground? Says so whether or not its shaft is switched off. */
export function needsShaft(doc: HomeDoc, o: Opening): boolean {
    return sideOf(doc, o) !== null;
}
function sideOf(doc: HomeDoc, o: Opening): {wall: Wall; level: Level; side: 1 | -1} | null {
    const wall = doc.walls[o.wallId], level = wall && doc.levels.find(l => l.id === wall.levelId);
    if (!wall || !level || wall.hidden || o.hidden || level.hidden || openingSpecs[o.type].kind !== 'window' || o.type.startsWith('terrace')) return null;
    const low = level.elevation + o.sill, terrain = groundAt(doc);
    if (low > (terrain?.high ?? doc.site.groundElevation) - 0.01) return null;
    const side = outsideAt(doc, wall, o.pos);
    if (!side) return null;
    // under another part of the house there is no ground to dig in
    const pl = openingPlace(o, wall), p = pl.at(0, side * (wall.thickness / 2 + SHAFT.depth / 2));
    // on a slope the same cellar has windows in the ground and others in the open
    if (terrain && low > terrain.height(p) - 0.01) return null;
    const roofed = doc.levels.some(l => l !== level && !l.hidden && l.elevation > level.elevation && l.elevation < doc.site.groundElevation + 1.5 && levelRooms(doc, l.id).exteriors.some(r => pointInPolygon(p, r)));
    return roofed ? null : {wall, level, side};
}

const known = new WeakMap<HomeDoc, Shaft[]>();
export function lightShafts(doc: HomeDoc): Shaft[] {
    let out = known.get(doc);
    if (!out) known.set(doc, out = find(doc));
    return out;
}
function find(doc: HomeDoc): Shaft[] {
    const faces = new Map<string, {wall: Wall; level: Level; side: 1 | -1; list: Opening[]}>();
    for (const o of Object.values(doc.openings)) {
        const at = o.shaft === false ? null : sideOf(doc, o);
        if (!at) continue;
        const key = `${at.wall.id}:${at.side}`, f = faces.get(key);
        if (f) f.list.push(o);
        else faces.set(key, {...at, list: [o]});
    }
    const shafts: Shaft[] = [], flat = doc.site.groundElevation, terrain = groundAt(doc);
    for (const {wall, level, side, list} of faces.values()) {
        const groups: Opening[][] = [];
        let end = -Infinity;
        for (const o of list.toSorted((a, b) => a.pos - b.pos)) {
            if (o.pos - o.width / 2 - SHAFT.beside < end + SHAFT.join) groups.at(-1)!.push(o);
            else groups.push([o]);
            end = Math.max(end, o.pos + o.width / 2 + SHAFT.beside);
        }
        const half = wall.thickness / 2, exteriors = levelRooms(doc, level.id).exteriors;
        for (const g of groups) {
            const u0 = Math.min(...g.map(o => o.pos - o.width / 2)) - SHAFT.beside, u1 = Math.max(...g.map(o => o.pos + o.width / 2)) + SHAFT.beside;
            const pl = openingPlace({...g[0]!, pos: (u0 + u1) / 2, width: u1 - u0}, wall), w = pl.width / 2, out = mul(pl.left, side);
            // on a curved wall the face bends away from the straight frame or into it: start inside the wall, the house is taken away below
            const back = wall.sagitta ? Math.max(0, dist(pl.p, pl.bend(0, 0))) : 0;
            const box = (more: number): Pt[] => {
                const near = side * (half - 0.02 - back), far = side * (half + back + SHAFT.depth + more);
                return [pl.at(-w - more, near), pl.at(w + more, near), pl.at(w + more, far), pl.at(-w - more, far)];
            };
            // its rim lies level, over the highest ground beside it
            const clear = box(0), outer = box(SHAFT.wall), ground = terrain ? Math.max(...outer.slice(2).map(p => terrain.height(p))) : flat, house = exteriors.map(r => [r]);
            shafts.push({
                levelId: level.id, openings: g.map(o => o.id), ground, dir: pl.dir, out, clear, outer,
                bottom: level.elevation + Math.min(...g.map(o => o.sill)) - SHAFT.below, top: ground + SHAFT.rim,
                inside: region([[clear], ...house], i => i[0]! && !i.slice(1).some(Boolean)),
                rim: region([[outer], [clear], ...house], i => i[0]! && !i.slice(1).some(Boolean)),
            });
        }
    }
    return shafts;
}

/** The hole a shaft needs in the ground: up to the middle of its walls, so that its edge lies under the rim. */
export function shaftHole(s: Shaft): Pt[] {
    return s.outer.map((p, i) => lerp(p, s.clear[i]!, 0.5));
}
/** Is the middle of p → q on the face of the house? Then the shaft has no wall there. */
export function onHouse(p: Pt, q: Pt, exteriors: readonly (readonly Pt[])[]): boolean {
    // a step to either side: one lies in the house, or none
    const m = lerp(p, q, 0.5), l = dist(p, q) || 1, n = {x: (q.y - p.y) / l, y: (p.x - q.x) / l};
    return [0.002, -0.002].some(d => exteriors.some(r => pointInPolygon(add(m, mul(n, d)), r)));
}

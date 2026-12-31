// Where a dormer stands once the roof is out of the picture: its front and cheeks are walls of the storey they open onto, and go with the
// outer wall under them. Pure.
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {DORMER_WALL, type DormerFrame, planeAt, roofBodies} from './roof.ts';
import {roofCuts} from './roof-storeys.ts';
import {add, dist, dot, mul, norm, sub} from './vec.ts';

export interface DormerPlace {
    /** the storey whose room it belongs to: the roof may be kept with the storey below an attic */
    levelId: Id;
    /** the wall its front stands on, or behind; null: there is none, as in an attic without walls at the eaves */
    wallId: Id | null;
    /** the middle line of its front, and the way into the house */
    a: Pt;
    b: Pt;
    n: Pt;
}
/** so far behind the front a wall still counts as the one under it: the front may stand out over it */
const BEHIND = 0.6;

export function dormerPlace(doc: HomeDoc, id: Id): DormerPlace | null {
    const body = roofBodies(doc).find(b => b.dormer?.id === id), fr = body?.frame;
    if (!body?.dormer || !fr) return null;
    const {width} = body.dormer, own = doc.levels.indexOf(body.level), top = doc.levels.findIndex(l => l.id === roofCuts(doc).get(body.owner.id)?.at(-1)?.levelId);
    // by the middle of what is seen of the front between the tiles and its own eave
    const mid = (planeAt(fr.plane, fr.f0) + body.level.elevation + fr.roof.eave) / 2;
    const level = doc.levels.slice(own, Math.max(own, top) + 1).findLast(l => l.elevation <= mid) ?? body.level;
    let wallId: Id | null = null, near = Infinity, most = 0;
    for (const w of Object.values(doc.walls)) {
        const length = dist(w.a, w.b);
        if (w.levelId !== level.id || w.hidden || w.sagitta || length < 1e-6 || Math.abs(dot(norm(sub(w.b, w.a)), fr.d)) < 0.98) continue;
        const along = [w.a, w.b].map(p => dot(sub(p, fr.f0), fr.d)), deep = dot(sub(w.a, fr.f0), fr.n);
        const over = Math.min(width, Math.max(...along)) - Math.max(0, Math.min(...along)), d = Math.abs(deep - DORMER_WALL / 2);
        // of the pieces of one wall line the one that is under most of it
        if (over < 0.05 || deep > BEHIND || d > near + 0.05 || (d > near - 0.05 && over <= most)) continue;
        [wallId, near, most] = [w.id, d, over];
    }
    return {levelId: level.id, wallId, ...frontLine(fr)};
}
/** The middle line of a dormer's front, and the way into the house. */
export function frontLine(fr: DormerFrame): Pick<DormerPlace, 'a' | 'b' | 'n'> {
    const at = (p: Pt): Pt => add(p, mul(fr.n, DORMER_WALL / 2));
    return {a: at(fr.f0), b: at(fr.f1), n: fr.n};
}

/**
 * The surface where front and cheeks are cut level, from the edges of that cut: a slab's thickness behind each piece of an outer face.
 * They meet in the corners and run into each other, so there is no single outline to follow.
 */
export function cutDormer({a, b, n}: Pick<DormerPlace, 'a' | 'b' | 'n'>, edges: readonly (readonly [Pt, Pt])[]): Pt[][] {
    const d = norm(sub(b, a)), width = dist(a, b), o = sub(a, mul(n, DORMER_WALL / 2)), near = 2e-3;
    return edges.flatMap(([p, q]) => {
        const [u, v] = [p, q].map(r => dot(sub(r, o), d)) as [number, number], [x, z] = [p, q].map(r => dot(sub(r, o), n)) as [number, number];
        const into = Math.abs(x) < near && Math.abs(z) < near ? n : Math.abs(u) < near && Math.abs(v) < near ? d : Math.abs(u - width) < near && Math.abs(v - width) < near ? mul(d, -1) : null;
        return into ? [[p, q, add(q, mul(into, DORMER_WALL)), add(p, mul(into, DORMER_WALL))]] : [];
    });
}

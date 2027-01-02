// Garden steps as bodies: blocks that lie on each other, slabs on a base, or upright stones and timbers with gravel behind them. Each step reaches
// down into the ground, and behind the last one a stone closes the edge of what it leads to.
import type {Finish, Pt, Stair} from '../model/types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {besideLine} from '../geom/garden-walls.ts';
import {CHEEK, CHEEK_UP} from '../geom/garden-steps.ts';
import {Path, type StairLayout} from '../geom/stairs.ts';
import {add, dist, lerp, mul, norm, rotate, sub} from '../geom/vec.ts';
import {CHEEK_FINISH, STEP_FINISH} from '../geom/garden-looks.ts';
import {slab} from './garden-walls.ts';
import type {Part} from './types.ts';

const DEEP = 0.2;

/** `low`: how low the ground is at a place. Heights of the layout count from `floor`. */
export function gardenStepParts(s: Stair, l: StairLayout, floor: number, low: (p: Pt) => number): Part[] {
    const kind = s.garden!, stone = new MeshBuilder(), fill = new MeshBuilder(), cheeks = new MeshBuilder(), each = l.facts.rise;
    const V = (p: Pt, y: number): V3 => [p.x, y, p.y], thick = {block: 0, slab: 0.06, riser: 0.07, sleeper: 0.14}[kind];
    const body = (m: MeshBuilder, ring: readonly Pt[], top: number, bottom: number, bevel: number): void => slab(m, ring.map(p => ({low: V(p, Math.min(bottom, top - 0.02)), high: V(p, top)})), bevel);
    for (const step of l.steps) {
        const top = floor + step.z, ground = Math.min(...step.polygon.map(low), top - each) - DEEP, [a, b] = step.front, [c, d] = step.back, by = (from: Pt, to: Pt, m: number): Pt => { const q = dist(from, to); return q < 1e-6 ? from : add(from, mul(norm(sub(to, from)), m)); };
        if (kind === 'block' || step.kind === 'landing') { body(stone, step.polygon, top, ground, 0.008); continue; }
        if (kind === 'slab') {
            // the slab stands out over its base by a finger
            const nose = [by(a, c, -0.03), by(b, d, -0.03)] as const, back = [by(c, a, -0.01), by(d, b, -0.01)] as const;
            slab(stone, [nose[0], nose[1], back[1], back[0]].map(p => ({low: V(p, top - thick), high: V(p, top)})), 0.005);
            body(fill, step.polygon, top - thick, ground, 0.001);
            continue;
        }
        const t = Math.min(thick, 0.4 * Math.min(dist(a, c), dist(b, d)) + 0.02), inner = [by(a, c, t), by(b, d, t)] as const;
        body(stone, [a, b, inner[1], inner[0]], top, ground, kind === 'sleeper' ? 0.01 : 0.006);
        body(fill, [inner[0], inner[1], d, c], top - 0.012, ground, 0.001);
    }
    // the edge of what they lead to
    const {end} = l, u = rotate({x: 0, y: -1}, end.rotation), last = l.steps.at(-1), [p, q] = last ? last.back : [l.left[0]!, l.right[0]!], head = floor + (l.base ?? 0) + l.rise;
    slab(stone, [p, q, add(q, mul(u, 0.12)), add(p, mul(u, 0.12))].map(x => ({low: V(x, head - each - DEEP), high: V(x, head - 0.006)})), 0.004);
    if (s.cheeks) for (const [pts, side] of [[l.left, 1], [l.right, -1]] as const) {
        const line = new Path([...pts]), out = besideLine(pts, false, side * CHEEK), foot = floor + (l.base ?? 0), at = (i: number): number => foot + each + (l.rise - each) * (line.at[i]! / (line.length || 1)) + CHEEK_UP;
        const ends = (ring: readonly Pt[], i: number): Pt => (i === 0 ? add(ring[0]!, mul(rotate({x: 0, y: -1}, s.rotation), -0.04)) : i === pts.length - 1 ? add(ring[i]!, mul(u, 0.12)) : ring[i]!);
        for (let i = 0; i + 1 < pts.length; i++) {
            const mid = lerp(l.left[Math.min(i, l.left.length - 1)]!, l.right[Math.min(i, l.right.length - 1)]!, 0.5), four = [[ends(pts, i), at(i)], [ends(pts, i + 1), at(i + 1)], [ends(out, i + 1), at(i + 1)], [ends(out, i), at(i)]] as [Pt, number][];
            slab(cheeks, four.map(([x, y]) => ({low: V(x, Math.min(low(x), low(add(x, mul(sub(x, mid), 0.4))), foot) - DEEP), high: V(x, y)})), 0.006);
        }
    }
    const own = STEP_FINISH[kind];
    // the garden is walked on where its areas are: so these are one
    return ([['treads', stone, s.treads], ['risers', fill, s.risers ?? own.risers], ['structure', cheeks, s.structure ?? CHEEK_FINISH]] as [string, MeshBuilder, Finish][])
        .filter(([, m]) => !m.empty).map(([part, m, finish]): Part => ({key: `stair:${s.id}:${part}`, ref: {kind: 'stair', id: s.id, part}, levelId: s.levelId, role: part === 'structure' ? 'barrier' : 'zone', mesh: m.build(), finish}));
}

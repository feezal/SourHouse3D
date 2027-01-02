// What one sees under the water of a pond or a pool that has a basin (geom/basin.ts), its ladder, and a cover on the water.
import type {BasinForm} from '../geom/basin.ts';
import {MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import type {ZoneShape} from '../geom/outside.ts';
import {region} from '../geom/region.ts';
import {add, dist, dot, leftOf, mul, norm, sub} from '../geom/vec.ts';
import {zoneRings} from '../geom/zone-rings.ts';
import type {Finish, Pt, Zone} from '../model/types.ts';
import {stand, type PutPart} from './outside.ts';

export const LINING: Record<'water' | 'pool', Finish> = {pool: {material: 'tiles-mosaic', color: '#5fa3b5'}, water: {material: 'soil', color: '#4a4437'}};
const STEEL: Finish = {material: 'metal', color: '#c9cdd0'}, SLATS: Finish = {material: 'plastic', color: '#dfe5e6'};
const SLAT = 0.16, GAP = 0.01;

/** A round bar through these points. */
function rod(b: MeshBuilder, path: readonly V3[], r: number): void {
    const N = 8;
    let last: number[] | null = null;
    for (const [i, p] of path.entries()) {
        const a = path[Math.max(0, i - 1)]!, c = path[Math.min(path.length - 1, i + 1)]!, t = norm3([c[0] - a[0], c[1] - a[1], c[2] - a[2]]), side: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        const u = norm3([t[1] * side[2] - t[2] * side[1], t[2] * side[0] - t[0] * side[2], t[0] * side[1] - t[1] * side[0]]), v: V3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        const ring = Array.from({length: N + 1}, (_, k) => { const w = (k / N) * 2 * Math.PI, n: V3 = [0, 1, 2].map(x => u[x]! * Math.cos(w) + v[x]! * Math.sin(w)) as unknown as V3; return b.vertex([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, k / N, i * 0.1); });
        if (last) for (let k = 0; k < N; k++) { b.triangle(last[k]!, last[k + 1]!, ring[k + 1]!); b.triangle(last[k]!, ring[k + 1]!, ring[k]!); }
        last = ring;
    }
}

/** `rim`: how high the edge round it is. */
export function basinParts(z: Zone, s: ZoneShape, form: BasinForm, rim: number, part: PutPart): void {
    const water = s.top, bed = new MeshBuilder(), {points, tris, depth} = form.floor, lining = z.basin!.lining ?? LINING[z.kind as 'water' | 'pool'];
    for (let k = 0; k < tris.length; k += 3) {
        const c = [tris[k]!, tris[k + 2]!, tris[k + 1]!].map((i): V3 => [points[i]!.x, water - depth[i]!, points[i]!.y]) as [V3, V3, V3];
        const u = c[1].map((v, i) => v - c[0][i]!), v = c[2].map((x, i) => x - c[0][i]!), n = norm3([u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]);
        const i = c.map(p => b3(bed, p, n)) as [number, number, number];
        bed.triangle(...i);
    }
    stand(bed, form.walls.map(w => ({p: w.p, q: w.q, lo: [water - w.lo[0], water - w.lo[1]], hi: [rim, rim], inwards: true})));
    // of a pond the earth begins at the water's edge, whatever its first bank does
    if (z.kind === 'water') {
        const ring = zoneRings(z).inner;
        stand(bed, ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length]!, turn = area2(ring) > 0; return dist(p, q) < 1e-6 ? [] : [{p: turn ? p : q, q: turn ? q : p, lo: [water - 0.02, water - 0.02] as [number, number], hi: [rim, rim] as [number, number], inwards: true}]; }));
    }
    stand(bed, form.risers.map(w => ({p: w.p, q: w.q, lo: [water - w.lo[0], water - w.lo[1]], hi: [water - w.hi[0], water - w.hi[1]], inwards: false})));
    part('basin', bed, lining);
    if (form.ladder) {
        const {at, out} = form.ladder, along = leftOf(out), rails = new MeshBuilder(), P = (side: number, away: number, y: number): V3 => { const p = add(add(at, mul(along, side)), mul(out, away)); return [p.x, y, p.y]; };
        const low = water - Math.min(form.deepest - 0.2, 1.05), turn = Array.from({length: 9}, (_, k) => (k / 8) * Math.PI);
        for (const x of [-0.25, 0.25]) rod(rails, [P(x, 0.22, rim), ...turn.map(w => P(x, 0.07 + Math.cos(w) * 0.15, rim + 0.6 + Math.sin(w) * 0.13)), P(x, -0.08, low)], 0.02);
        for (let y = water - 0.22; y > low; y -= 0.27) rod(rails, [P(-0.25, -0.1, y), P(0.25, -0.1, y)], 0.028);
        part('ladder', rails, STEEL);
    }
    const shut = z.kind === 'pool' ? Math.min(1, z.basin!.cover ?? 0) : 0;
    if (shut > 0.01) {
        const ring = zoneRings(z).inner, n = ring.length, long = ring.reduce((m, p, i) => (dist(p, ring[(i + 1) % n]!) > dist(ring[m]!, ring[(m + 1) % n]!) ? i : m), 0), u = norm(sub(ring[(long + 1) % n]!, ring[long]!)), v = leftOf(u);
        const on = ring.map(p => dot(p, u)), from = Math.min(...on), over = (Math.max(...on) - from) * shut, far = 200, bar = (a: number, b: number): Pt[] => [[a, -far], [b, -far], [b, far], [a, far]].map(([x, y]) => add(mul(u, from + x!), mul(v, y!)));
        // on the plan of the surface as it is cut, so that nothing lies over the steps of a deck
        const gaps = Array.from({length: Math.floor(over / SLAT)}, (_, k) => bar((k + 1) * SLAT - GAP, (k + 1) * SLAT)), t = region([[ring], [bar(-1, over)], gaps], i => i[0]! && i[1]! && !i[2]), slats = new MeshBuilder();
        for (const p of t.points) slats.vertex([p.x, water + 0.018, p.y], [0, 1, 0], p.x, p.y);
        for (let k = 0; k < t.tris.length; k += 3) slats.triangle(t.tris[k]!, t.tris[k + 2]!, t.tris[k + 1]!);
        part('cover', slats, SLATS);
    }
}
const area2 = (r: readonly Pt[]): number => r.reduce((m, p, i) => { const q = r[(i + 1) % r.length]!; return m + p.x * q.y - q.x * p.y; }, 0);
const b3 = (b: MeshBuilder, p: V3, n: V3): number => b.vertex(p, n, p[0], p[2]);

// light shafts in front of cellar windows
import type {Finish, Pt} from '../model/types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {outlineEdges} from '../geom/outside.ts';
import type {Triangles} from '../geom/region.ts';
import {levelRooms} from '../geom/rooms.ts';
import {lightShafts, onHouse, type Shaft} from '../geom/shafts.ts';
import {add, dot, mul} from '../geom/vec.ts';
import type {BuildContext} from './house.ts';
import type {Part} from './types.ts';

const WALL: Finish = {material: 'paint', color: '#e6e4de'}, GRATE: Finish = {material: 'metal', color: '#a4a8ab'};
/** of the grating: between the bars, the cross bars; how thick and how high a bar is */
const BARS = 0.045, CROSS = 0.2, THIN = 0.004, HIGH = 0.025;

function lay(b: MeshBuilder, t: Triangles, y: number): void {
    const base = b.vertexCount;
    for (const p of t.points) b.vertex([p.x, y, p.y], [0, 1, 0], p.x, p.y);
    for (let i = 0; i < t.tris.length; i += 3) b.triangle(base + t.tris[i]!, base + t.tris[i + 2]!, base + t.tris[i + 1]!);
}
function quad(b: MeshBuilder, p: V3, q: V3, r: V3, s: V3, n: V3, w: number, h: number): void {
    const i = b.vertex(p, n, 0, 0), j = b.vertex(q, n, w, 0), k = b.vertex(r, n, w, h), l = b.vertex(s, n, 0, h);
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as const, v = [s[0] - p[0], s[1] - p[1], s[2] - p[2]] as const;
    const d = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    if (d > 0) { b.triangle(i, j, k); b.triangle(i, k, l); }
    else { b.triangle(i, k, j); b.triangle(i, l, k); }
}
function upright(b: MeshBuilder, p: Pt, q: Pt, y0: number, y1: number, sign: 1 | -1): void {
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    if (l < 1e-6 || y1 - y0 < 1e-6) return;
    quad(b, [p.x, y0, p.y], [q.x, y0, q.y], [q.x, y1, q.y], [p.x, y1, p.y], [(sign * (q.y - p.y)) / l, 0, (-sign * (q.x - p.x)) / l], l, y1 - y0);
}

export function shaftParts(s: Shaft, exteriors: readonly (readonly Pt[])[]): Part[] {
    const id = s.openings[0]!, body = new MeshBuilder(), grate = new MeshBuilder();
    lay(body, s.inside, s.bottom);
    lay(body, s.rim, s.top);
    const edges = outlineEdges(s.inside);
    for (const [p, q] of edges) if (!onHouse(p, q, exteriors)) upright(body, p, q, s.bottom, s.top, -1);
    // outside only what stands out of the ground, and a little below it: the lawn is not flat everywhere
    const inner = new Set(edges.map(([p, q]) => mid(p, q)));
    for (const [p, q] of outlineEdges(s.rim)) if (!inner.has(mid(p, q)) && !onHouse(p, q, exteriors)) upright(body, p, q, s.ground - 0.06, s.top, 1);

    // bars from the wall outwards and across, cut to the shape by counting its edges
    const lines = (a: Pt, b: Pt, step: number): void => {
        // `a`: along the bar, `b`: from bar to bar
        const at = edges.flatMap(([p, q]) => [dot(p, b), dot(q, b)]), lo = Math.min(...at), hi = Math.max(...at);
        const n = Math.max(1, Math.round((hi - lo) / step));
        for (let i = 0; i <= n; i++) {
            // the outer ones lie against the frame
            const w = lo + THIN / 2 + ((hi - lo - THIN) * i) / n, hits: number[] = [];
            for (const [p, q] of edges) {
                const pw = dot(p, b), qw = dot(q, b);
                if (pw > w !== qw > w) hits.push(dot(p, a) + ((dot(q, a) - dot(p, a)) * (w - pw)) / (qw - pw));
            }
            hits.sort((x, y) => x - y);
            for (let k = 0; k + 1 < hits.length; k += 2) bar(grate, a, b, hits[k]!, hits[k + 1]!, w, s.top - 0.004);
        }
    };
    if (edges.length) { lines(s.out, s.dir, BARS); lines(s.dir, s.out, CROSS); }
    const ref = {kind: 'opening', id, part: 'shaft'} as const;
    const part = (name: string, b: MeshBuilder, finish: Finish): Part[] => (b.empty ? [] : [{key: `opening:${id}:${name}`, ref, levelId: s.levelId, role: 'zone', mesh: b.build(), finish}]);
    return [...part('shaft', body, WALL), ...part('shaft-grating', grate, GRATE)];
}
const mid = (p: Pt, q: Pt): string => `${Math.round((p.x + q.x) * 1e5)},${Math.round((p.y + q.y) * 1e5)}`;
/** A flat bar on edge: its top, its two sides, its underside (one looks up at it from the window). */
function bar(m: MeshBuilder, a: Pt, b: Pt, t0: number, t1: number, w: number, y: number): void {
    const at = (t: number, d: number, h: number): V3 => { const p = add(mul(a, t), mul(b, w + d)); return [p.x, h, p.y]; }, r = THIN / 2, l = t1 - t0;
    for (const [e, h] of [[1, y], [-1, y - HIGH]] as const) quad(m, at(t0, -r, h), at(t1, -r, h), at(t1, r, h), at(t0, r, h), [0, e, 0], l, THIN);
    for (const e of [1, -1]) quad(m, at(t0, e * r, y - HIGH), at(t1, e * r, y - HIGH), at(t1, e * r, y), at(t0, e * r, y), [e * b.x, 0, e * b.y], l, HIGH);
}

export function buildShafts({doc, cache, parts}: BuildContext): void {
    for (const s of lightShafts(doc)) {
        const {exteriors} = levelRooms(doc, s.levelId);
        // found anew after each change, so compared by what it is
        parts.push(...cache.get(`shaft:${s.openings[0]!}`, [exteriors, JSON.stringify([s.openings, s.bottom, s.ground, s.outer, s.clear])], () => shaftParts(s, exteriors)));
    }
}

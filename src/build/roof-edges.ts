// The edges of the roofs as thin bars: where faces are see-through, their edges say where they lie and how steep they are. Only the 3D view
// asks for it, while the roof is shown like that. Pure.
import {segmentInRegion} from '../geom/clip.ts';
import {MeshBuilder, norm3, type V3} from '../geom/mesh.ts';
import {faceLines, planeAt, type RoofBody, roofSurfaces, type RoofSurfaces} from '../geom/roof.ts';
import type {Cut} from '../geom/roof-storeys.ts';
import type {EntityRef, Finish, HomeDoc, Id, Pt} from '../model/types.ts';
import type {Part} from './types.ts';

/** half the breadth of a bar */
const HALF = 0.016;
const LINE: Finish = {material: 'metal-painted', color: '#5b3a30'};

export const isEdge = (p: Pick<Part, 'key'>): boolean => p.key.includes(':r-edges');

const known = new WeakMap<RoofSurfaces, Part[]>();
/** One part for each roof and each dormer: ridge, hips, valleys, breaks, eaves and verges as they are seen, without what lies in another roof. */
export function roofEdges(doc: HomeDoc): Part[] {
    const s = roofSurfaces(doc), old = known.get(s);
    if (old) return old;
    const parts = shown(s).flatMap(body => {
        const mb = new MeshBuilder(), faces = s.top.filter(f => f.body === body);
        for (const l of faceLines(faces.map(f => ({plane: f.face.plane, regions: f.regions, edge: f.face.edge, part: f.face.part})))) bar(mb, [l.a.x, l.za, l.a.y], [l.b.x, l.zb, l.b.y]);
        return mb.empty ? [] : [part(body, '', body.level.id, mb)];
    });
    known.set(s, parts);
    return parts;
}

/** The edge along which the faces end at a cut, on the piece below it and on the one above. */
export function cutEdges(doc: HomeDoc, cuts: ReadonlyMap<Id, readonly Cut[]>): Part[] {
    const s = roofSurfaces(doc);
    return shown(s).flatMap(body => (cuts.get(body.owner.id) ?? []).flatMap((c, i, all) => {
        const mb = new MeshBuilder();
        for (const {body: b, face: {plane: q, pieces}, regions} of s.top) {
            const l = Math.hypot(q.a, q.b);
            if (b !== body || l < 1e-9) continue;
            // the level line of the face at that height, longer than the face
            const t = (c.y - q.c) / (l * l), foot: Pt = {x: q.a * t, y: q.b * t}, d = {x: -q.b / l, y: q.a / l}, along = pieces.flat().map(p => (p.x - foot.x) * d.x + (p.y - foot.y) * d.y);
            const at = (u: number): Pt => ({x: foot.x + d.x * u, y: foot.y + d.y * u}), u0 = Math.min(...along) - 1, u1 = Math.max(...along) + 1;
            for (const r of regions) for (const [t0, t1] of segmentInRegion(at(u0), at(u1), r.outer, r.holes)) {
                const [a, e] = [t0, t1].map(k => at(u0 + (u1 - u0) * k)) as [Pt, Pt];
                bar(mb, [a.x, planeAt(q, a), a.y], [e.x, planeAt(q, e), e.y]);
            }
        }
        return mb.empty ? [] : [part(body, `:${i}:top`, all[i - 1]?.levelId ?? body.level.id, mb), part(body, `:${i}:under`, c.levelId, mb)];
    }));
}

const shown = (s: RoofSurfaces): RoofBody[] => s.bodies.filter(b => !b.ground && !b.owner.hidden && !b.dormer?.hidden);
function part(body: RoofBody, name: string, levelId: Id, mb: MeshBuilder): Part {
    const ref: EntityRef = body.dormer ? {kind: 'dormer', id: body.dormer.id, part: 'roof'} : {kind: 'roof', id: body.owner.id, part: 'edge'};
    return {key: `${ref.kind}:${ref.id}:r-edges${body.cross ? `:x${body.cross.edge}` : ''}${name}`, ref, levelId, role: 'roof-trim', mesh: mb.build(), finish: LINE};
}

/** A square bar, a little longer than its line, so that no notch shows where two meet. */
function bar(mb: MeshBuilder, a: V3, b: V3): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (l < 0.01) return;
    const t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), side = norm3(Math.abs(t[1]) > 0.99 ? [1, 0, 0] : [-t[2], 0, t[0]]);
    const up: V3 = [side[1] * t[2] - side[2] * t[1], side[2] * t[0] - side[0] * t[2], side[0] * t[1] - side[1] * t[0]];
    const at = (p: V3, s: number, u: number, e: number): V3 => [0, 1, 2].map(k => p[k]! + (side[k]! * s + up[k]! * u + t[k]! * e) * HALF) as V3;
    for (const [n, s0, u0, s1, u1] of [[side, 1, -1, 1, 1], [side, -1, -1, -1, 1], [up, -1, 1, 1, 1], [up, -1, -1, 1, -1]] as const) {
        const k = n === side ? s0 : u0;
        mb.polygon([at(a, s0, u0, -1), at(b, s0, u0, 1), at(b, s1, u1, 1), at(a, s1, u1, -1)], {normal: [n[0] * k, n[1] * k, n[2] * k]});
    }
}

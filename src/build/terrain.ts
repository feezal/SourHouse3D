// The ground of a garden with heights as a body: the whole of it for the picture and for files, and pieces of it for the areas that lie on it.
import {intersectConvex} from '../geom/clip.ts';
import {MeshBuilder, type MeshData, type V3} from '../geom/mesh.ts';
import {groundHoles} from '../geom/outside.ts';
import {region, type Triangles} from '../geom/region.ts';
import {levelRooms} from '../geom/rooms.ts';
import {groundAt, groundLevel, normalOf, type Ground, type Place} from '../geom/terrain.ts';
import {boundsOf, type Bounds} from '../geom/vec.ts';
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import type {Part} from './types.ts';

/** Neighbours that meet at a smaller angle than this look like one rounded hill, others keep their edge. */
const ROUND = Math.cos((38 * Math.PI) / 180);

interface Face { ring: [Place, Place, Place]; normals: [Place, Place, Place]; box: Bounds }
const facesOf = new WeakMap<Ground, Face[]>();
function faces(g: Ground): Face[] {
    let out = facesOf.get(g);
    if (out) return out;
    const {points, tris} = g.surface, flat: Place[] = [], big: number[] = [], at = new Map<number, number[]>();
    for (let i = 0; i < tris.length; i += 3) {
        const [a, b, c] = [points[tris[i]!]!, points[tris[i + 1]!]!, points[tris[i + 2]!]!], n = normalOf(a, b, c), k = flat.push(n) - 1;
        big.push(Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / n.z);
        for (let j = i; j < i + 3; j++) at.set(tris[j]!, [...(at.get(tris[j]!) ?? []), k]);
    }
    out = flat.map((n, k) => {
        const ids = [tris[k * 3]!, tris[k * 3 + 1]!, tris[k * 3 + 2]!], ring = ids.map(i => points[i]!) as Face['ring'];
        const normals = ids.map(i => {
            const s = {x: 0, y: 0, z: 0};
            for (const o of at.get(i)!) {
                const m = flat[o]!;
                if (m.x * n.x + m.y * n.y + m.z * n.z < ROUND) continue;
                s.x += m.x * big[o]!; s.y += m.y * big[o]!; s.z += m.z * big[o]!;
            }
            const l = Math.hypot(s.x, s.y, s.z) || 1;
            return {x: s.x / l, y: s.y / l, z: s.z / l};
        }) as Face['normals'];
        return {ring, normals, box: boundsOf(ring)!};
    });
    facesOf.set(g, out);
    return out;
}

/** What lies on the ground within an area of the plan, `lift` above it, added to a mesh. */
export function layOnGround(b: MeshBuilder, g: Ground, t: Triangles, lift: number): void {
    const all = faces(g), put = (p: Pt, z: number, n: Place): number => b.vertex([p.x, z + lift, p.y], [n.x, n.z, n.y] satisfies V3, p.x, p.y);
    const fan = (ids: number[], turned: boolean): void => {
        for (let k = 1; k + 1 < ids.length; k++) if (turned) b.triangle(ids[0]!, ids[k + 1]!, ids[k]!); else b.triangle(ids[0]!, ids[k]!, ids[k + 1]!);
    };
    const beyond: Pt[][] = [];
    for (let i = 0; i < t.tris.length; i += 3) {
        const own = [t.points[t.tris[i]!]!, t.points[t.tris[i + 1]!]!, t.points[t.tris[i + 2]!]!], box = boundsOf(own)!;
        for (const f of all) {
            if (f.box.minX >= box.maxX || f.box.maxX <= box.minX || f.box.minY >= box.maxY || f.box.maxY <= box.minY) continue;
            const piece = intersectConvex(own, f.ring);
            if (!piece) continue;
            const [p, q, r] = f.ring, d = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
            fan(piece.map(x => {
                const v = ((x.x - p.x) * (r.y - p.y) - (x.y - p.y) * (r.x - p.x)) / d, w = ((q.x - p.x) * (x.y - p.y) - (q.y - p.y) * (x.x - p.x)) / d, u = 1 - v - w, [l, m, n] = f.normals;
                return put(x, p.z * u + q.z * v + r.z * w, {x: l.x * u + m.x * v + n.x * w, y: l.y * u + m.y * v + n.y * w, z: l.z * u + m.z * v + n.z * w});
            }), turnOf(piece) > 0);
        }
        const o = boundsOf(g.outline)!;
        if (box.minX < o.minX || box.maxX > o.maxX || box.minY < o.minY || box.maxY > o.maxY || own.some(p => g.height(p) === g.height({x: 1e6, y: 1e6}))) beyond.push(own);
    }
    if (!beyond.length) return;
    // further out than the ground has any heights
    const rest = region([beyond, [g.outline]], i => i[0]! && !i[1]), z = g.height({x: 1e6, y: 1e6}), ids = rest.points.map(p => put(p, z, {x: 0, y: 0, z: 1}));
    for (let i = 0; i < rest.tris.length; i += 3) b.triangle(ids[rest.tris[i]!]!, ids[rest.tris[i + 2]!]!, ids[rest.tris[i + 1]!]!);
}
const turnOf = (r: readonly Pt[]): number => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]!; return s + a.x * b.y - b.x * a.y; }, 0);

/** The whole ground around the house as it is, holes and all; null when it is flat. */
export function groundMesh(g: Ground): MeshData {
    const b = new MeshBuilder();
    for (const {ring, normals} of faces(g)) {
        const [i, j, k] = ring.map((p, n) => { const m = normals[n]!; return b.vertex([p.x, p.z, p.y], [m.x, m.z, m.y], p.x, p.y); });
        b.triangle(i!, j!, k!);
    }
    return b.build();
}
/** the ground is no thing of the document; in a file it has this id */
export const GROUND_ID = '~ground';
/** For a file: one more part, with the holes for ponds, light shafts and the house. null where it is flat: every program has a flat ground of its own. */
export function groundPart(doc: HomeDoc): {part: Part; ground: Ground; levelId: Id} | null {
    const ground = groundAt(doc), level = groundLevel(doc);
    if (!ground || !level) return null;
    const b = new MeshBuilder();
    layOnGround(b, ground, region([[ground.outline], [...groundHoles(doc), ...levelRooms(doc, level.id).exteriors.map(r => [...r])]], i => i[0]! && !i[1]), 0);
    return {part: {key: `zone:${GROUND_ID}`, ref: {kind: 'zone', id: GROUND_ID}, levelId: level.id, role: 'zone', mesh: b.build(), finish: doc.site.ground}, ground, levelId: level.id};
}

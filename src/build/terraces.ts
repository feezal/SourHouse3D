// What stands along the free edges of a terrace: a railing or glass like any other (build/barriers.ts), or a low wall with sheet metal on
// it, and the small upstand that keeps the water on a roof. All of it belongs to the terrace.
import type {Finish, Pt, Room} from '../model/types.ts';
import {MeshBuilder, type V3} from '../geom/mesh.ts';
import {guardHeight, type guardLine, inwards, PARAPET, railsOf, type Edge} from '../geom/terraces.ts';
import {DORMER_WALL} from '../geom/roof.ts';
import {dist, leftOf, mul, norm, sub} from '../geom/vec.ts';
import {DEFAULTS} from '../model/doc.ts';
import {barrierParts} from './barriers.ts';
import type {Part} from './types.ts';

const SHEET: Finish = {material: 'metal-painted', color: '#4a4f54'};
/** the upstand: how wide and how high; the railing stands behind it */
const CURB = {wide: 0.07, high: 0.05};

/** Something that runs along an edge with one section all the way: from `x0` to `x1` into the terrace, between two heights. */
function along(mb: MeshBuilder, e: Edge, x0: number, x1: number, y0: number, y1: number): void {
    const out = inwards(e, x0), inn = inwards(e, x1), n = out.length, at = (p: Pt, y: number): V3 => [p.x, y, p.y];
    for (let i = 0; i < (e.closed ? n : n - 1); i++) {
        const j = (i + 1) % n, [a, b, c, d] = [out[i]!, out[j]!, inn[j]!, inn[i]!];
        if (dist(a, b) < 1e-4) continue;
        const l = leftOf(norm(sub(b, a)));
        mb.polygon([at(a, y0), at(b, y0), at(b, y1), at(a, y1)], {normal: [l.x, 0, l.y]});
        mb.polygon([at(d, y0), at(c, y0), at(c, y1), at(d, y1)], {normal: [-l.x, 0, -l.y]});
        mb.polygon([at(a, y1), at(b, y1), at(c, y1), at(d, y1)], {normal: [0, 1, 0]});
        mb.polygon([at(a, y0), at(b, y0), at(c, y0), at(d, y0)], {normal: [0, -1, 0]});
    }
    if (e.closed) return;
    for (const [i, k] of [[0, -1], [n - 1, 1]] as const) {
        const p = e.points[i]!, u = mul(norm(k < 0 ? sub(e.points[1]!, p) : sub(p, e.points[n - 2]!)), k);
        mb.polygon([at(out[i]!, y0), at(inn[i]!, y0), at(inn[i]!, y1), at(out[i]!, y1)], {normal: [u.x, 0, u.y]});
    }
}

/** `z`: what one walks on. On the wall of a cut (`foot`: its top) the guard only makes up what is missing there. */
export function guardParts(room: Room, line: ReturnType<typeof guardLine>, z: number): Part[] {
    const {free, foot, onWall} = line;
    const g = room.terrace?.guard ?? {kind: 'railing' as const}, h = guardHeight(g), base = {ref: {kind: 'room' as const, id: room.id, part: 'guard'}, levelId: room.levelId};
    if (!free.length) return [];
    const out: Part[] = [], mesh = (name: string, role: Part['role'], finish: Finish, make: (mb: MeshBuilder) => void): void => {
        const mb = new MeshBuilder();
        make(mb);
        if (!mb.empty) out.push({...base, key: `room:${room.id}:${name}`, role, mesh: mb.build(), finish});
    };
    const [x0, x1] = onWall ? [-DORMER_WALL, 0] : [0, PARAPET];
    if (g.kind === 'parapet') {
        mesh('parapet', 'wall', g.finish ?? DEFAULTS.wallOutside, mb => free.forEach(e => along(mb, e, x0, x1, onWall ? foot - 0.15 : z, z + h - 0.02)));
        mesh('coping', 'railing', SHEET, mb => free.forEach(e => along(mb, e, x0 - 0.03, x1 + 0.03, z + h - 0.02, z + h)));
        return out;
    }
    if (!onWall) mesh('curb', 'railing', SHEET, mb => free.forEach(e => along(mb, e, 0, CURB.wide, z - 0.002, z + CURB.high)));
    return [...out, ...railsOf(room, line, z).flatMap((b, i) => barrierParts(b, onWall ? foot : z).map(p => ({
        ...p, key: `room:${room.id}:guard${i}:${p.key.split(':').slice(2).join(':')}`, ref: {kind: 'room' as const, id: room.id, part: 'guard'}, role: p.role === 'glass' ? 'glass' as const : 'railing' as const,
    })))];
}

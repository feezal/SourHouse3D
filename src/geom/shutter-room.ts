// What is in the way of open shutters on their wall: for a hint, nothing gives way by itself.
import {itemType} from '../catalog/index.ts';
import type {HomeDoc, Id, Opening, Pt, Wall} from '../model/types.ts';
import {openingPlace, wallAxisLength} from './openings.ts';
import {roofCover} from './roof.ts';
import {type HingedShutters, hingedShutters, leafAt} from './shutters.ts';
import {add, dist, dot, mul, norm, rotate, sub} from './vec.ts';

export type ShutterBlock = {by: 'opening' | 'shutter' | 'corner' | 'roof'} | {by: 'thing'; id: Id};
/** What an open leaf of this window meets on its wall; null: nothing. */
export function shutterBlock(doc: HomeDoc, o: Opening): ShutterBlock | null {
    const wall = doc.walls[o.wallId], level = wall && doc.levels.find(l => l.id === wall.levelId), h = wall && hingedShutters(o, wall);
    if (!h || !level) return null;
    const half = o.width / 2, pl = openingPlace(o, wall), low = o.sill + h.y0, high = o.sill + h.y1, length = wallAxisLength(wall);
    /** what its leaves take of the wall, along it */
    const takes = (x: Opening, k: HingedShutters): [number, number][] => k.leaves.map(l => {
        const from = x.pos + l.side * (x.width / 2), to = x.pos + l.side * (x.width / 2 + l.dx1);
        return from < to ? [from, to] : [to, from];
    });
    const over = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[1]! - 1e-3 && b[0]! < a[1]! - 1e-3;
    const own = takes(o, h);
    for (const x of Object.values(doc.openings)) {
        if (x.id === o.id || x.wallId !== wall.id || x.hidden) continue;
        if (over([low, high], [x.sill, x.sill + x.height]) && own.some(s => over(s, [x.pos - x.width / 2, x.pos + x.width / 2]))) return {by: 'opening'};
        const theirs = (x.flipSide ?? false) === (o.flipSide ?? false) ? hingedShutters(x, wall) : null;
        if (theirs && over([low, high], [x.sill + theirs.y0, x.sill + theirs.y1]) && own.some(s => takes(x, theirs).some(q => over(s, q)))) return {by: 'shutter'};
    }
    const others = Object.values(doc.walls).filter(w => w.levelId === wall.levelId && w.id !== wall.id && !w.hidden);
    const along = norm(sub(wall.b, wall.a));
    for (const l of h.leaves) {
        // along the middle of the open leaf
        const line = Array.from({length: 7}, (_, i): Pt => {
            const q = leafAt(l, l.turn, l.dx0 + ((l.dx1 - l.dx0) * i) / 6, (l.dz0 + l.dz1) / 2);
            return pl.at(q.u, -pl.inner * q.out);
        });
        if (others.some(w => !w.sagitta && line.some(p => inWall(p, w)))) return {by: 'corner'};
        const end = o.pos + l.side * (half + l.dx1), beyond = Math.max(-end, end - length), last = l.side > 0 ? wall.b : wall.a;
        if (beyond > 0) {
            // round an outer corner the face goes on by half of the other wall; where a wall goes on straight there is room
            const joined = others.filter(w => dist(w.a, last) < 0.02 || dist(w.b, last) < 0.02);
            const straight = !wall.sagitta && joined.some(w => Math.abs(dot(along, norm(sub(w.b, w.a)))) > 0.999);
            if (!straight && beyond > Math.max(0, ...joined.map(w => w.thickness / 2)) + 1e-3) return {by: 'corner'};
        }
        const tip = line.at(-1)!, cover = roofCover(doc, level.id).at(tip);
        if (cover !== null && cover < level.elevation + high - 1e-3) return {by: 'roof'};
        for (const i of Object.values(doc.items)) {
            if (i.levelId !== level.id || i.hidden || !over([low, high], [i.elevation, i.elevation + i.h]) || itemType(i.type)?.mount === 'ceiling') continue;
            if (line.some(p => { const q = rotate(sub(p, i), -i.rotation); return Math.abs(q.x) < i.w / 2 && Math.abs(q.y) < i.d / 2; })) return {by: 'thing', id: i.id};
        }
    }
    return null;
    function inWall(p: Pt, w: Wall): boolean {
        const d = sub(w.b, w.a), k = dot(sub(p, w.a), d) / dot(d, d);
        return k > 0 && k < 1 && dist(p, add(w.a, mul(d, k))) < w.thickness / 2;
    }
}

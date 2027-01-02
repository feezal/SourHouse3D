// What a terrace and the ways out through the roof look like on the plan of the storey one steps out of: the railing, the door in the front of
// a dormer, and the walls around a cut in the slope.
import {frontWall, inFrontWall} from '../geom/dormer-doors.ts';
import {dormerPlace} from '../geom/dormer-place.ts';
import {windowPlaces} from '../geom/dormer-windows.ts';
import {behindEdge, cutBodies, DORMER_WALL, hasDoor, inFront, roofBodies, roofSurfaces} from '../geom/roof.ts';
import {deckOf, guardLine, inwards, PARAPET, railsOf} from '../geom/terraces.ts';
import {dot, sub} from '../geom/vec.ts';
import type {Finish, HomeDoc, Id, Pt, Room} from '../model/types.ts';
import {path, seg} from './svg.ts';
import {barrierSvg, openingSvg} from './symbols.ts';

const p = (cls: string, d: string): string => `<path class="${cls}" d="${d}"/>`;

/** The guard of a terrace, seen from above. */
export function guardSvg(doc: HomeDoc, room: Room): string {
    const deck = deckOf(doc, room);
    if (!deck) return '';
    const line = guardLine(doc, room, deck.z);
    if (room.terrace?.guard?.kind === 'parapet') {
        const wide = line.onWall ? -DORMER_WALL : PARAPET;
        return line.free.map(e => p('wall-line', e.closed ? path(e.points) + path(inwards(e, wide)) : path([...e.points, ...inwards(e, wide).toReversed()]))).join('');
    }
    return railsOf(room, line, deck.z).map(barrierSvg).join('');
}

/** `inner`, `outer`: the floors behind and before the front, where the outer wall under it is gone; `floor`: what lies outside. */
export interface WayOut { id: Id; svg: string; inner?: Pt[]; outer?: Pt[]; mid: Pt; floor?: Finish }
/** By dormer. Only those with a door and the cuts: windows in a roof are drawn with the roof. */
export function waysOut(doc: HomeDoc, levelId: Id): WayOut[] {
    if (!Object.values(doc.dormers).some(d => d.kind === 'cut' || hasDoor(d))) return [];
    const out: WayOut[] = [];
    for (const body of [...roofBodies(doc), ...cutBodies(doc)]) {
        const fr = body.frame, d = body.dormer, T = DORMER_WALL;
        if (!fr || !d || d.hidden || body.owner.hidden || body.step?.levelId !== levelId) continue;
        const w = d.width, wallId = fr.cut ? null : dormerPlace(doc, d.id)?.wallId, under = wallId ? doc.walls[wallId] : undefined;
        // the outer wall under the front is gone where one walks through it
        const inner = under ? Math.max(T, dot(sub(under.a, fr.f0), fr.n) + under.thickness / 2) : T, edge = fr.cut ? fr.cut.x0 - fr.cut.x1 : -behindEdge(fr);
        const solid = fr.cut
            ? [inFront(fr, -T, 0, edge - T, T), inFront(fr, w, w + T, edge - T, T), inFront(fr, 0, w, 0, T)]
            : [inFront(fr, 0, T, edge, inner), inFront(fr, w - T, w, edge, inner), inFront(fr, T, w - T, 0, T)];
        const low = fr.cut ? p('wall-line', path(inFront(fr, 0, w, edge - T, edge))) : edge < -0.02 ? p('thin', seg(inFront(fr, 0, w, edge, edge)[0]!, inFront(fr, 0, w, edge, edge)[1]!)) : '';
        const {wall, along} = frontWall(body, fr), windows = windowPlaces(body, fr, roofSurfaces(doc)).flatMap(q => { const o = inFrontWall(body, along, q); return o ? [openingSvg(wall, {...o, shutter: undefined})] : []; });
        out.push({id: d.id, mid: inFront(fr, w / 2, w / 2, 0.8, 0.8)[0]!, ...(fr.cut ? {} : {inner: inFront(fr, T, w - T, T, inner), outer: inFront(fr, T, w - T, edge, 0)}), ...(body.step.outside ? {floor: body.step.outside.finish} : {}), svg: low + p('wall-fill', solid.map(r => path(r)).join('')) + windows.join('')});
    }
    return out;
}

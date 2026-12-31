// An invented house for the way up to a cold attic: a hip roof of three that run into each other and belong to the upper storey, steep,
// the eaves on its floor, and a storey of its own above it under the same roof. Also loaded by the browser tests.
import {FOLDING, newFolding, reachFor} from '../src/geom/folding-stair.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {pt} from '../src/geom/vec.ts';
import {addWallChain} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Id, Pt, Stair} from '../src/model/types.ts';
import {hips} from './lids-kit.ts';

/** The upper storey has a hallway from x = 4 to 10 between y = 3.9 and 5.1 (axes of its walls), with a door at its side. */
export function loft(): HomeDoc {
    const doc = hips(), upper = doc.levels[1]!, attic = doc.levels[2]!;
    doc.dormers = {};
    for (const r of Object.values(doc.roofs)) Object.assign(r, {eave: 0, thickness: 0.25});
    for (const w of Object.values(doc.walls)) if (w.levelId === upper.id && w.a.y === 4.5) delete doc.walls[w.id];
    addWallChain(doc, upper.id, [pt(0, 3.9), pt(14, 3.9)]);
    addWallChain(doc, upper.id, [pt(0, 5.1), pt(14, 5.1)]);
    for (const x of [4, 10]) addWallChain(doc, upper.id, [pt(x, 3.9), pt(x, 5.1)]);
    Object.assign(attic, {elevation: upper.elevation + 2.5 + 0.12, height: 2.5, slab: 0.12});
    Object.assign(upper, {height: 2.5, name: 'Obergeschoss'});
    const side = Object.values(doc.walls).find(w => w.levelId === upper.id && w.a.y === 3.9 && w.b.y === 3.9)!;
    doc.openings.door = {id: 'door', wallId: side.id, pos: 9, ...openingDefaults('door')};
    reconcileRooms(doc, emptyHome());
    return doc;
}
/** Its hatch in the middle of the hallway, the ladder coming down towards smaller x. */
export function withLadder(doc: HomeDoc, more: Partial<Stair> = {}, c: Pt = pt(7, 4.5), rotation = 90, id: Id = 'fold'): Stair {
    return (doc.stairs[id] = {...newFolding(id, doc.levels[1]!.id, {c, rotation, length: FOLDING.length, width: FOLDING.width, reach: reachFor(FOLDING.angle, doc.levels[1]!.height)}), ...more});
}

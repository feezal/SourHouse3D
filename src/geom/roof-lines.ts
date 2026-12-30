// The lines one takes a roof by: eaves, verges, ridges, hips and valleys as they are seen after all roofs have cut each other.
import type {HomeDoc, Id, Pt} from '../model/types.ts';
import {faceLines, roofSurfaces, type RoofLineKind, type SurfaceFace} from './roof.ts';

/** `za`, `zb`: world heights of its ends on the tiles */
export interface OwnedLine { roofId: Id; a: Pt; b: Pt; za: number; zb: number; kind: RoofLineKind }

const known = new WeakMap<object, Map<Id, OwnedLine[]>>();
/** The lines of a level's roofs as they are drawn, each with the roof one takes by it. */
export function roofLinesOn(doc: HomeDoc, levelId: Id): OwnedLine[] {
    const all = roofSurfaces(doc).top;
    let levels = known.get(all);
    if (!levels) known.set(all, (levels = new Map()));
    let lines = levels.get(levelId);
    if (!lines) {
        const by = new Map<Id, SurfaceFace[]>();
        for (const f of all) if (f.body.level.id === levelId && !f.body.dormer) by.set(f.body.owner.id, [...(by.get(f.body.owner.id) ?? []), f]);
        lines = [...by].flatMap(([roofId, faces]) => faceLines(faces.map(f => ({plane: f.face.plane, regions: f.regions, edge: f.face.edge, part: f.face.part}))).map(({a, b, za, zb, kind}) => ({roofId, a, b, za, zb, kind})));
        levels.set(levelId, lines);
    }
    return lines;
}

// A roof belongs to a storey: the outer walls of that one go up to it. One that was drawn on a storey above its walls floats over them.
import {current, isDraft} from 'immer';
import {comesThrough, floatsOver} from '../../geom/roof-rest.ts';
import {r4} from '../../geom/vec.ts';
import type {HomeDoc, Id} from '../types.ts';

/** Puts a roof on another storey. It stays where it is in the air, and so does all that is in it; the outer walls of that storey go up to it. */
export function roofToStorey(draft: HomeDoc, roofId: Id, levelId: Id): void {
    const roof = draft.roofs[roofId], from = draft.levels.find(l => l.id === roof?.levelId), to = draft.levels.find(l => l.id === levelId);
    if (!roof || !from || !to || from === to) return;
    const by = from.elevation - to.elevation;
    roof.levelId = levelId;
    roof.eave = r4(roof.eave + by);
    // the knee wall that was meant is not there
    delete roof.kneeInside;
    for (const d of Object.values(draft.dormers)) {
        if (d.roofId !== roofId) continue;
        d.eave = r4(d.eave + by);
        for (const w of [d.window, ...(d.moreWindows ?? [])]) if (w?.sill !== undefined) w.sill = r4(w.sill + by);
    }
    for (const w of Object.values(draft.roofWindows)) if (w.roofId === roofId) w.sill = r4(w.sill + by);
}

/** Takes the walls a roof floats over, or that reach through it, up or down to it: whether they have a height of their own or belong to a storey below. */
export function wallsToTheRoof(draft: HomeDoc, roofId: Id): boolean {
    const doc = isDraft(draft) ? current(draft) : draft, roof = draft.roofs[roofId];
    if (!roof || roof.locked) return false;
    const rests = [...floatsOver(doc, roofId), ...comesThrough(doc, roofId)], levelIds = new Set(rests.map(r => doc.walls[r.wallId]!.levelId));
    for (const r of rests) {
        const w = draft.walls[r.wallId]!;
        if (!r.own || w.locked) continue;
        delete w.ownHeight;
        delete w.toRoof;
    }
    // of several the highest: what is lower may be another part of the house
    const below = draft.levels.filter(l => levelIds.has(l.id) && l.elevation < draft.levels.find(x => x.id === roof.levelId)!.elevation).at(-1);
    if (below) roofToStorey(draft, roofId, below.id);
    return rests.length > 0;
}

// The windows and doors in the front of a dormer, or in the wall at the back of a cut, as ordinary openings in a wall that stands there: for
// whoever builds them, draws them or walks through them. Pure.
import {windowRef} from '../model/doc.ts';
import type {HomeDoc, Id, Opening, Wall} from '../model/types.ts';
import {type WindowPlace, windowPlaces} from './dormer-windows.ts';
import {cutBodies, DORMER_WALL, type DormerFrame, hasDoor, inFront, type RoofBody, roofBodies, roofSurfaces} from './roof.ts';

/** The wall of a front; its left side is the inside. `along`: it runs from `f0` to `f1`. */
export function frontWall(body: RoofBody, fr: DormerFrame): {wall: Wall; along: boolean} {
    const w = body.dormer!.width, along = -fr.n.y * fr.d.x + fr.n.x * fr.d.y > 0, [p, q] = inFront(fr, 0, w, DORMER_WALL / 2, DORMER_WALL / 2);
    return {along, wall: {id: `${body.dormer!.id}:front`, levelId: body.level.id, a: along ? p! : q!, b: along ? q! : p!, thickness: DORMER_WALL}};
}
/** Null: there is no room for it. */
export function inFrontWall(body: RoofBody, along: boolean, {window: win, hole}: WindowPlace): Opening | null {
    if (!hole) return null;
    const mid = (hole.u0 + hole.u1) / 2, id = body.dormer!.id;
    return {
        id: `${id}:window`, wallId: `${id}:front`, kind: 'window', type: win.door ? 'terrace' : 'window', pos: along ? mid : body.dormer!.width - mid, width: hole.u1 - hole.u0, height: hole.z1 - hole.z0,
        sill: hole.z0 - body.level.elevation, sashes: win.sashes, boards: false, ...(win.shutter ? {shutter: win.shutter} : {}), ...(win.frameColor ? {frameColor: win.frameColor} : {}),
        ...(win.panes ? {panes: win.panes} : {}),
    };
}

export interface DormerDoor { dormerId: Id; wall: Wall; opening: Opening; /** the storey behind it and its floor, absolute */ levelId: Id; floor: number }
/** so low nobody goes through */
const HEAD = 1.7;
const known = new WeakMap<HomeDoc, ReadonlyMap<string, DormerDoor>>(), NONE: ReadonlyMap<string, DormerDoor> = new Map();
/** The doors one can walk through, by the id of their reference: `dormer:w1`. */
export function dormerDoors(doc: HomeDoc): ReadonlyMap<string, DormerDoor> {
    const old = known.get(doc);
    if (old) return old;
    const out = new Map<string, DormerDoor>();
    if (Object.values(doc.dormers).some(d => d.kind === 'cut' || hasDoor(d))) for (const body of [...roofBodies(doc), ...cutBodies(doc)]) {
        const fr = body.frame, {step} = body;
        if (!fr || !step || body.dormer!.hidden || body.owner.hidden) continue;
        const {wall, along} = frontWall(body, fr);
        for (const p of windowPlaces(body, fr, roofSurfaces(doc))) {
            const opening = p.window.door ? inFrontWall(body, along, p) : null;
            if (opening && opening.height > HEAD) out.set(windowRef(body.dormer!.id, p.window).id, {dormerId: body.dormer!.id, wall, opening, levelId: step.levelId, floor: step.floor});
        }
    }
    const found = out.size ? out : NONE;
    known.set(doc, found);
    return found;
}

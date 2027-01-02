// What stands on a piece of furniture, and what that stands in the way of. Nothing is refused: some do put a wardrobe before a window, but they should know.
import {tankOf} from '../../catalog/at-water.ts';
import {itemType} from '../../catalog/index.ts';
import {openingPlace} from '../../geom/openings.ts';
import {dot, rotate, sub} from '../../geom/vec.ts';
import {onLevel} from '../doc.ts';
import {itemCorners} from './reshape.ts';
import type {HomeDoc, Id, Item} from '../types.ts';

/** a gap of a hand's width more than this and one still gets at the window, and light gets in */
const NEAR = 0.35;
/** the arm of a sofa beside a window, or a chest whose top is a little over the sill, hides nothing */
const PART = {width: 0.2, height: 1 / 3};
const HARMLESS = new Set(['curtain']);
const OTHER = new Set(['plants', 'outdoor', 'vehicles', 'lighting', 'smarthome']);

/** The windows this piece stands or hangs in front of, so that a good part of each cannot be seen or opened. */
export function hiddenWindows(doc: HomeDoc, i: Omit<Item, 'id'>): Id[] {
    const type = itemType(i.type);
    if (i.hidden) return [];
    if (type && (type.mount === 'ceiling' || HARMLESS.has(type.id) || OTHER.has(type.category))) return [];
    const corners = itemCorners(i as Item), low = i.elevation, high = i.elevation + i.h;
    const out: Id[] = [];
    for (const o of Object.values(doc.openings)) {
        const wall = doc.walls[o.wallId];
        if (o.kind !== 'window' || o.hidden || !wall || wall.hidden || wall.levelId !== i.levelId) continue;
        const tall = Math.min(high, o.sill + o.height) - Math.max(low, o.sill);
        if (tall < o.height * PART.height) continue;
        const pl = openingPlace(o, wall), across = corners.map(c => dot(sub(c, pl.p), pl.dir)), off = corners.map(c => dot(sub(c, pl.p), pl.left));
        const wide = Math.min(Math.max(...across), pl.width / 2) - Math.max(Math.min(...across), -pl.width / 2);
        if (wide < pl.width * PART.width) continue;
        const t = wall.thickness / 2, near = Math.min(...off), far = Math.max(...off);
        // on either side of the wall, or in it
        if (near > t + NEAR || far < -t - NEAR) continue;
        out.push(o.id);
    }
    return out;
}

/** The small things that stand on this one: they go along when it is moved. An imported model says nothing of a surface, there it is its top. And the pump that stands in a tank. */
export function ridersOf(doc: HomeDoc, i: Item): Item[] {
    const surface = itemType(i.type)?.surface ?? (i.type.startsWith('asset:') ? 1 : undefined);
    if (itemType(i.type)?.tech?.tank) return onLevel(doc.items, i.levelId).filter(x => itemType(x.type)?.tech?.meets === 'tank' && tankOf(doc, x)?.id === i.id);
    if (surface === undefined) return [];
    const top = i.elevation + i.h * surface;
    return onLevel(doc.items, i.levelId).filter(x => {
        const q = rotate(sub(x, i), -i.rotation);
        return x.id !== i.id && Math.abs(x.elevation - top) < 0.02 && Math.abs(q.x) <= i.w / 2 && Math.abs(q.y) <= i.d / 2;
    });
}

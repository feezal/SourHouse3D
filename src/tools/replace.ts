// Another piece from the catalogue in the place of one that is there. It stays the same thing: its id is what a dashboard has bound a device to.
import {freshOf, itemType, resolveParams} from '../catalog/index.ts';
import {sunkBy} from '../catalog/tech.ts';
import type {ItemSize} from '../catalog/types.ts';
import {ceilingAt, onRoof} from '../geom/on-roof.ts';
import {standingHeight} from '../geom/outside.ts';
import {add, r4, rotate, roundPt} from '../geom/vec.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {ridersOf} from './commands.ts';
import {lay, standsOnThings, surfaceAt, tableAt} from './item.ts';
import {isSeat} from './seats.ts';
import {backWall, buildScene, turn} from './snap.ts';

/** Its back this near a wall (metres) stands at it. */
const AT_WALL = 0.05;
/** So far from what is below it, it stands on that all the same: an imported model that is a little too high. */
const STANDS = 0.03;

export interface Other { size?: ItemSize; params?: Item['params'] }

/**
 * Id, name, place, storey, rotation and what a dashboard was told stay; size, parameters and surfaces are those of the new piece. The pieces as they are then,
 * with what stands on them; for `d.items`. It reads a finished document, no draft: what is known of its walls is kept beyond this call.
 */
export function replaced(doc: HomeDoc, ids: readonly Id[], typeId: string, o: Other = {}): Item[] {
    const out = new Map<Id, Item>();
    let d = doc;
    for (const id of ids) {
        const changed = one(d, id, typeId, o);
        if (!changed.length) continue;
        d = {...d, items: {...d.items, ...Object.fromEntries(changed.map(i => [i.id, i]))}};
        for (const i of changed) out.set(i.id, i);
    }
    return [...out.values()];
}
function one(d: HomeDoc, id: Id, typeId: string, o: Other): Item[] {
    const was = d.items[id], type = itemType(typeId);
    if (!was || !type) return [];
    const before = itemType(was.type), fresh = freshOf(type), size = {...(o.size ?? fresh.size)}, riders = ridersOf(d, was).map(r => r.id);
    // every plant grows its own way
    const grown: Item['params'] = type.params?.some(p => p.id === 'seed') ? {seed: 1 + Math.floor(Math.random() * 99)} : {};
    const params = resolveParams(type, {...grown, ...fresh.params, ...o.params});
    const {finishes: _finishes, params: _params, light, lightName, pictures, mirrored, ...same} = was;
    const now: Item = {
        ...same, type: type.id, ...size, ...(Object.keys(params).length ? {params} : {}), ...(mirrored === undefined ? {} : {mirrored}),
        ...(light && type.light ? {light: {...light}} : {}), ...(lightName !== undefined && type.lamp ? {lightName} : {}),
    };
    const frames = type.frames?.(size, params).length ?? 0, hung = Object.entries(pictures ?? {}).filter(([i]) => Number(i) < frames);
    if (hung.length) now.pictures = Object.fromEntries(hung.map(([i, p]) => [i, {...p}]));

    // against a wall the back stays where it is, not the middle
    const scene = buildScene(d, was.levelId, {walls: 'faces', below: false, boxes: false}), hangs = type.mount === 'wall', hung0 = before?.mount === 'wall';
    const wall = backWall(scene, was, was.d, hangs && !hung0 ? 0.6 : AT_WALL), atBack = wall && Math.abs(turn(wall.rotation, was.rotation)) < 1;
    let p: Pt = was;
    if (atBack || hung0 && hangs) p = add(was, rotate({x: 0, y: (size.d - was.d) / 2 - (hangs && wall && atBack ? wall.distance : 0)}, was.rotation));
    else if (hangs && wall) {
        p = backWall(scene, was, size.d, Infinity)?.p ?? was;
        now.rotation = wall.rotation;
    }
    if (p !== was) Object.assign(now, roundPt(p));
    now.elevation = r4(heightOf(d, was, now, new Set([id, ...riders])));
    const roof = type.onRoof ? onRoof(d, now, size, now.rotation) : null;
    if (roof) lay(now, roof);
    const share = type.surface, then = {...d, items: {...d.items, [id]: now}};
    return [now, ...riders.map((r): Item => {
        const x = d.items[r]!;
        return {...x, elevation: r4(share === undefined ? surfaceAt(then, x.levelId, x, new Set([r]), x.elevation) : now.elevation + now.h * share)};
    })];
}

/** Where the new one stands or hangs when it takes the place of the old one. */
function heightOf(d: HomeDoc, was: Item, now: Item, skip: ReadonlySet<Id>): number {
    const type = itemType(now.type)!, before = itemType(was.type), ground = standingHeight(d, now.levelId, now), top = was.elevation + was.h, base = was.elevation + sunkBy(before);
    if (type.mount === 'ceiling') {
        const over = ceilingAt(d, now.levelId, now);
        return over === null ? ground : Math.max(0, over - now.h);
    }
    if (type.mount === 'wall') {
        // an imported model never says that it hangs, only its height does
        const hung = before?.mount === 'wall' || was.elevation > ground + 0.3;
        return !hung ? type.elevation ?? 1 : type.hangs || before?.hangs ? Math.max(0, top - now.h) : was.elevation;
    }
    if (sunkBy(type)) return ground - sunkBy(type);
    if (type.elevation !== undefined) return (standsOnThings(now) ? tableAt(d, now.levelId, now, skip) : null) ?? type.elevation;
    const below = standsOnThings(now) && !isSeat(type) ? surfaceAt(d, now.levelId, now, skip, base + STANDS) : ground;
    return Math.abs(base - below) < STANDS ? base : below;
}

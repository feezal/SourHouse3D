// A railing that came from outside as a model has the bars its maker gave it. On request it becomes a railing of ours in the same place.
import {itemType} from '../../catalog/index.ts';
import {add, mul, rotate, roundPt} from '../../geom/vec.ts';
import {newId} from '../doc.ts';
import type {Barrier, EntityRef, Finish, HomeDoc, Id, Item} from '../types.ts';

const NAME = /gelander|brustung|railing|balustrade|handrail|garde[- ]?corps|barandilla|ringhiera/;
/** half a post: a railing's line runs from post to post */
const POST = 0.02;

/** An imported model that is long and thin and is called a railing. */
export function isRailingModel(it: Item): boolean {
    if (!it.type.startsWith('asset:') || Math.max(it.w, it.d) < 0.3 || Math.min(it.w, it.d) > 0.3) return false;
    const name = itemType(it.type)?.name;
    return NAME.test(`${it.name ?? ''} ${name?.de ?? ''} ${name?.en ?? ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

/** Puts a railing with bars where the model was, as long, as high and of the same colour. */
export function railingFromModel(draft: HomeDoc, itemId: Id): EntityRef | null {
    const it = draft.items[itemId];
    if (!it || it.locked || !isRailingModel(it)) return null;
    const long = Math.max(it.w, it.d) / 2 - POST, half = rotate(it.w >= it.d ? {x: long, y: 0} : {x: 0, y: long}, it.rotation), id = newId('barrier');
    const slot = itemType(it.type)?.slots.find(s => s.finish.material !== 'glass'), look = slot ? it.finishes?.[slot.id] ?? slot.finish : undefined;
    // a painted model stands for painted metal; wood and what else says what it is stays that
    const finish: Finish | undefined = look && (look.material === 'paint' || look.material === 'lacquer') ? {material: 'metal-painted', ...(look.color ? {color: look.color} : {})} : look && structuredClone({...look});
    const {name, hidden, props, levelId, elevation, h} = it;
    draft.barriers[id] = {
        id, levelId, kind: 'railing', style: 'bars', points: [roundPt(add(it, mul(half, -1))), roundPt(add(it, half))], height: h, elevation,
        ...(finish ? {finish} : {}), ...(name ? {name} : {}), ...(hidden ? {hidden} : {}), ...(props ? {props: {...props}} : {}),
    } satisfies Barrier;
    delete draft.items[itemId];
    return {kind: 'barrier', id};
}

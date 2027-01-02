// Things that are switched off for a while: they stay on the plan, and are neither in 3D nor in what leaves the program.
import {itemType} from '../../catalog/index.ts';
import {COLLECTION} from '../doc.ts';
import {entityOf} from '../store.ts';
import type {EntityBase, EntityRef, HomeDoc, Id} from '../types.ts';

/** What stands or lies in the house for itself. Without a wall, a roof, a door or a stair the rest would be another house. */
type Loose = EntityRef & {kind: 'item' | 'zone' | 'barrier' | 'line' | 'spot' | 'landline'};
const isLoose = (r: EntityRef): r is Loose => r.kind === 'item' || r.kind === 'zone' || r.kind === 'barrier' || r.kind === 'line' || r.kind === 'spot' || r.kind === 'landline';

/** An imported stair is a piece of furniture, but the floor above has its hole. */
export function canBeOff(doc: HomeDoc, r: EntityRef): boolean {
    return isLoose(r) && !!entityOf(doc, r) && !(r.kind === 'item' && itemType(doc.items[r.id]!.type)?.hole);
}
export const isOff = (doc: HomeDoc, r: EntityRef): boolean => isLoose(r) && (entityOf(doc, r) as EntityBase | undefined)?.hidden === true;

/** The ones among them that can be switched: also a stair that a file brought along switched off. */
export const switchable = (doc: HomeDoc, refs: readonly EntityRef[]): EntityRef[] => refs.filter(r => canBeOff(doc, r) || isOff(doc, r));

/** Returns how many are different now. */
export function setOff(draft: HomeDoc, refs: readonly EntityRef[], off: boolean): number {
    let n = 0;
    for (const r of refs) {
        if (!isLoose(r) || (off ? !canBeOff(draft, r) || isOff(draft, r) : !isOff(draft, r))) continue;
        const e = (draft[COLLECTION[r.kind]] as unknown as Record<Id, EntityBase>)[r.id]!;
        if (off) e.hidden = true;
        else delete e.hidden;
        n++;
    }
    return n;
}

// What belongs to the building although it comes from the catalogue: it stays when the furniture is switched off. Pure.
import {givenHome} from './groups.ts';
import {itemType} from './index.ts';
import type {ItemType} from './types.ts';

/** at home in another group, and fixed to the outside of a house all the same */
const OUTSIDE = new Set(['wallbox', 'wallbox-post', 'heat-pump', 'weather-station', 'doorbell']);

/**
 * All that is at home "on the house" but the refuse bins, and what else is fixed to its outside. Kitchen, bath, heating and lamps go
 * with the furniture, so that a room is really empty; a model from outside is furniture, whatever it shows.
 */
export function isFixed(t: Pick<ItemType, 'id' | 'category'> | undefined): boolean {
    const home = t && givenHome(t);
    return !!home && ((home.area === 'house' && home.id !== 'refuse') || OUTSIDE.has(t.id));
}
/** Is it to be seen? `furniture`: the switch; `held`: what one works on is seen in any case. */
export const isShown = (i: {id: string; type: string}, furniture: boolean, held?: ReadonlySet<string>): boolean => furniture || !!held?.has(i.id) || isFixed(itemType(i.type));

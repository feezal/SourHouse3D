// What of a house is to be seen: which pieces stay when the furniture is switched off because they belong to the building, and which building
// services are hidden with their category. Pure.
import {givenHome, techCategory} from './groups.ts';
import {itemType} from './index.ts';
import {categoryOf, type TechCategory} from './tech.ts';
import type {ItemType} from './types.ts';
import type {HomeDoc, Id, Line} from '../model/types.ts';

/** at home in another group, and fixed to the outside of a house all the same */
const OUTSIDE = new Set(['wallbox', 'wallbox-post', 'heat-pump', 'weather-station', 'doorbell']);

/**
 * All that is at home "on the house" but the refuse bins, the building services, and what else is fixed to its outside. Kitchen, bath, heating and lamps go
 * with the furniture, so that a room is really empty; a model from outside is furniture, whatever it shows.
 */
export function isFixed(t: Pick<ItemType, 'id' | 'category'> | undefined): boolean {
    const home = t && givenHome(t);
    return !!home && ((home.area === 'house' && home.id !== 'refuse') || home.area === 'installations' || OUTSIDE.has(t.id));
}
const NONE: readonly TechCategory[] = [];
/** Is a piece to be seen? `furniture`: the switch; `held`: what one works on is seen in any case; `away`: the categories of building services that are hidden. */
export function isShown(i: {id: string; type: string}, furniture: boolean, held?: ReadonlySet<string>, away = NONE): boolean {
    if (held?.has(i.id)) return true;
    const tech = away.length ? techCategory(i.type) : null;
    return !(tech && away.includes(tech)) && (furniture || isFixed(itemType(i.type)));
}
/** The same for a pipe or a cable. What runs in it may be something this version does not know: that is always shown. */
export function isLineShown(l: Pick<Line, 'id' | 'medium'>, away = NONE, held?: ReadonlySet<string>): boolean {
    const tech = away.length ? categoryOf(l.medium) : null;
    return !tech || !away.includes(tech) || !!held?.has(l.id);
}
/** What stands out in the flow view of a category: its devices, and whatever else one of its lines ends at, such as the television a film comes to. */
export function inFlow(doc: Pick<HomeDoc, 'items' | 'lines'>, category: TechCategory): ReadonlySet<Id> {
    const out = new Set<Id>();
    for (const i of Object.values(doc.items)) if (techCategory(i.type) === category) out.add(i.id);
    for (const l of Object.values(doc.lines)) if (!l.hidden && categoryOf(l.medium) === category) for (const end of [l.from, l.to]) if (end) out.add(end.item);
    return out;
}

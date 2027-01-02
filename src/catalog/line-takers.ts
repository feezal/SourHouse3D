// Which things a line of a medium may end at when they have no ports of their own to say it. Pure.
import type {Item, LineMedium} from '../model/types.ts';
import {groupOf} from './groups.ts';
import {itemType} from './index.ts';

/** What of the house hangs on a cable or a pipe, as long as its type does not say so itself: whole groups of the catalogue, and single types. */
const TAKES: Partial<Record<LineMedium, {groups: readonly string[]; types: readonly string[]}>> = {
    power: {groups: ['appliances', 'ceiling-lights', 'lamps', 'media', 'switches', 'heating', 'tech-power', 'tech-water', 'tech-heating', 'tech-network'],
        types: ['kitchen-hob', 'kitchen-hood', 'kitchen-hood-island', 'washing-machine', 'dryer', 'laundry-tower', 'robot-vacuum-dock', 'solar-panels', 'wallbox', 'wallbox-post', 'hot-tub', 'doorbell']},
    data: {groups: ['media', 'switches', 'tech-network'], types: ['inverter', 'wallbox', 'wallbox-post', 'heat-pump']},
    water: {groups: [], types: ['kitchen-sink', 'dishwasher', 'washing-machine', 'laundry-tower', 'utility-sink', 'washbasin', 'vanity', 'toilet', 'bidet', 'urinal', 'bathtub', 'bathtub-free', 'bathtub-corner', 'shower', 'hot-tub']},
    heat: {groups: [], types: ['radiator', 'towel-radiator', 'heat-pump', 'heat-pump-indoor']},
    gas: {groups: [], types: ['stove', 'range-cooker', 'kitchen-hob', 'grill-gas']},
    garden: {groups: [], types: ['rain-barrel', 'hot-tub']},
    // what blows air out of the house through a duct
    air: {groups: [], types: ['kitchen-hood', 'kitchen-hood-island', 'dryer', 'laundry-tower']},
};
/** May a line of this medium end at a piece that has no ports? What came from another program is what its owner says it is. */
export function takes(i: Item, medium: LineMedium): boolean {
    const type = itemType(i.type), some = TAKES[medium];
    if (!type) return true;
    if (type.tech) return type.tech.media.includes(medium) && !type.tech.ports;
    return !!some && (some.types.includes(type.id) || some.groups.includes(groupOf(type).id));
}
/** The end of a hop through the air: the thing itself, whatever ports it has. Whatever belongs to the building services may report by radio: a plug that measures, a leak sensor, a valve. */
export const hears = (i: Item): boolean => {
    const type = itemType(i.type);
    return !type || !!type.tech || type.id === 'robot-vacuum' || takes(i, 'data') || takes(i, 'power');
};

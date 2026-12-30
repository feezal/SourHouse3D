// The shapes of all two-wheelers. Fetched as one piece when the first one is asked for (sets/two-wheelers.ts).
import type {ItemPart, ItemType} from '../types.ts';
import {buildBike} from './build.ts';
import {bikeEntry, thingEntry} from './entry.ts';
import {KINDS, THINGS, isBike} from './layout.ts';
import {buildThing} from './things.ts';
import {buildScooter} from './scooter.ts';

export const bikeTypes = (): ItemType[] => [...KINDS.map(two), ...THINGS.map(x => {
    const built = new Map<string, ItemPart[]>();
    return thingEntry(x, {
        build: p => {
            const key = JSON.stringify(p);
            let parts = built.get(key);
            if (!parts) built.set(key, parts = buildThing(x, p));
            return parts;
        },
    });
})];

const two = (k: (typeof KINDS)[number]): ItemType => {
    // one of a kind is built once for each way it can be chosen
    const built = new Map<string, ItemPart[]>();
    return bikeEntry(k, {
        build: p => {
            const key = JSON.stringify(p);
            let parts = built.get(key);
            if (!parts) built.set(key, parts = isBike(k) ? buildBike(k, p) : buildScooter(k, p));
            return parts;
        },
    });
};

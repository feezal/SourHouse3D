// The shapes of all two-wheelers. Fetched as one piece when the first one is asked for (sets/two-wheelers.ts).
import type {ItemPart, ItemType} from '../types.ts';
import {buildBike} from './build.ts';
import {bikeEntry} from './entry.ts';
import {KINDS, isBike} from './layout.ts';
import {buildScooter} from './scooter.ts';

export const bikeTypes = (): ItemType[] => KINDS.map(k => {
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
});

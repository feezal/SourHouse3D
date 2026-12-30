// Bicycles, e-bikes and scooters. The catalogue knows each from its table (bikes/layout.ts): size, plan symbol, what can be
// chosen. Their shapes are fetched when the first one is asked for; test/bikes.test.ts holds both together.
import {bikeEntry, thingEntry} from '../bikes/entry.ts';
import {KINDS, THINGS} from '../bikes/layout.ts';
import type {ItemType} from '../types.ts';

let fetched: Promise<void> | undefined, put: (x: ItemType) => void = () => undefined;
const told: (() => void)[] = [];
/** Brings the shapes of all two-wheelers and puts them into the catalogue; once. */
export function loadBikes(): Promise<void> {
    return fetched ??= import('../bikes/all.ts').then(m => {
        for (const x of m.bikeTypes()) put(x);
        for (const tell of told) tell();
    });
}
/** `into`: how a type gets into the catalogue in place of the one that was there. */
export function bikesInto(into: (x: ItemType) => void): void {
    put = into;
}
/** Tells when the shapes have arrived: what was built of two-wheelers before is a stand-in. */
export function onBikes(tell: () => void): void {
    told.push(tell);
}

export const twoWheelers: ItemType[] = [...KINDS.map(k => bikeEntry(k, undefined, loadBikes)), ...THINGS.map(x => thingEntry(x, undefined, loadBikes))];

// Every car's table, in the order of the catalogue. Fetched as one piece with the tool that builds them (sets/vehicles.ts).
import {carType} from './car.ts';
import {bus} from './data/bus.ts';
import {camper} from './data/camper.ts';
import {compact} from './data/compact.ts';
import {convertible} from './data/convertible.ts';
import {electricSmall} from './data/electric-small.ts';
import {estateCompact} from './data/estate-compact.ts';
import {estateLarge} from './data/estate-large.ts';
import {estateMid} from './data/estate-mid.ts';
import {gtCoupe} from './data/gt-coupe.ts';
import {largeSuv} from './data/large-suv.ts';
import {offRoader} from './data/off-roader.ts';
import {roadster} from './data/roadster.ts';
import {saloonLarge} from './data/saloon-large.ts';
import {saloonMid} from './data/saloon-mid.ts';
import {smallHatchback} from './data/small-hatchback.ts';
import {sportsCoupe} from './data/sports-coupe.ts';
import {suvCompact} from './data/suv-compact.ts';
import {suvCoupe} from './data/suv-coupe.ts';
import {suvSmall} from './data/suv-small.ts';
import {van} from './data/van.ts';
import type {ItemType} from '../types.ts';
import type {CarData} from './types.ts';

export const cars: readonly CarData[] = [
    smallHatchback, electricSmall, compact, saloonMid, saloonLarge, estateCompact, estateMid, estateLarge, suvSmall, suvCompact, suvCoupe, largeSuv, offRoader,
    van, bus, camper, sportsCoupe, gtCoupe, roadster, convertible,
];
export const carTypes = (): ItemType[] => cars.map(carType);

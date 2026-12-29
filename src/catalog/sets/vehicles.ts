// Cars: each one is a table in cars/data, all built by the same code (cars/car.ts).
import {carType} from '../cars/car.ts';
import {largeSuv} from '../cars/data/large-suv.ts';
import {smallHatchback} from '../cars/data/small-hatchback.ts';
import {sportsCoupe} from '../cars/data/sports-coupe.ts';
import type {ItemType} from '../types.ts';

export const vehicles: ItemType[] = [smallHatchback, sportsCoupe, largeSuv].map(carType);

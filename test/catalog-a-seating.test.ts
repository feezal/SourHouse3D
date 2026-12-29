import {seating} from '../src/catalog/sets/seating.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('seating', seating, {maxTriangles: 14000, slack: 0.025});

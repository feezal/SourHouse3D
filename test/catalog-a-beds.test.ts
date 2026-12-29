import {beds} from '../src/catalog/sets/beds.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('beds', beds, {maxTriangles: 9500, slack: 0.025});

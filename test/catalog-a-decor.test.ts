import {decor} from '../src/catalog/sets/decor.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('decor', decor, {maxTriangles: 8000, slack: 0.025});

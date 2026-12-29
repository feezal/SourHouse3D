import {outdoor} from '../src/catalog/sets/outdoor.ts';
import {checkSet} from './catalog-kit.ts';

// without its net a trampoline is low
checkSet('outdoor', outdoor, {maxTriangles: 9000, slack: 0.03, moving: ['net']});

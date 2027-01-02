import {smarthome} from '../src/catalog/sets/smarthome.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('smarthome', smarthome, {maxTriangles: 11000, slack: 0.015, moving: ['plugged', 'privacy']});

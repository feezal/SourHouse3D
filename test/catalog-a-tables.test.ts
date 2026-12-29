import {tables} from '../src/catalog/sets/tables.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('tables', tables, {maxTriangles: 9000, slack: 0.025});

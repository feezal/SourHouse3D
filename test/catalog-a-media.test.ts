import {media} from '../src/catalog/sets/media.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('media', media, {slack: 0.02, moving: ['closed']});

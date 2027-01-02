import {describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {takes} from '../src/catalog/line-takers.ts';
import {thing} from './lines-kit.ts';

describe('what a line may end at without a connection of its own', () => {
    const ends = (type: string, medium: Parameters<typeof takes>[1]): boolean => { expect(itemType(type), type).toBeDefined(); return takes(thing('l', type, 0, 0), medium); };
    it('a duct ends at what blows air out of the house', () => {
        for (const type of ['kitchen-hood', 'kitchen-hood-island', 'dryer', 'laundry-tower']) expect([type, ends(type, 'air'), ends(type, 'power'), ends(type, 'gas')]).toEqual([type, true, true, false]);
        for (const type of ['washing-machine', 'fridge', 'sofa-3', 'radiator']) expect(ends(type, 'air'), type).toBe(false);
    });
    it('a thing with connections is asked for those, and what nobody knows takes everything', () => {
        expect([ends('air-valve', 'air'), ends('pool-pump', 'garden')]).toEqual([false, false]);
        expect(takes(thing('l', 'asset:model', 0, 0), 'air')).toBe(true);
    });
});

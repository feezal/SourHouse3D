import {aerials, building} from '../src/catalog/sets/building.ts';
import {expect, test} from 'vitest';
import {itemType, resolveParams} from '../src/catalog/index.ts';
import {bounds, checkSet} from './catalog-kit.ts';

// an awning that is rolled in fills only the back of its box; a roof that stands out over its frame leaves the size, which is the frame's
const OVER = ['overLeft', 'overRight', 'overFront'];
checkSet('building', building.map(t => ({...t, params: t.params?.filter(p => !OVER.includes(p.id))})), {maxTriangles: 4000, slack: 0.03, moving: ['extension']});

test('the roof of a porch stands out over its frame where one asks for it, and nowhere else', () => {
    const porch = itemType('porch')!, box = (p: Record<string, number>) => bounds(porch.build(porch.size, resolveParams(porch, p)).filter(x => x.slot === 'roof' || x.slot === 'frame').map(x => x.mesh));
    const plain = box({}), out = box({overRight: 0.4, overFront: 0.2});
    expect(out.max[0]! - plain.max[0]!).toBeCloseTo(0.4, 2);
    expect(out.max[2]! - plain.max[2]!).toBeCloseTo(0.2, 2);
    expect(out.min[0]!).toBeCloseTo(plain.min[0]!, 3);
    expect(out.max[1]!).toBeCloseTo(plain.max[1]!, 3);
    // the frame below stays where it was
    const posts = (p: Record<string, number>) => bounds(porch.build(porch.size, resolveParams(porch, p)).filter(x => x.slot === 'glass').map(x => x.mesh));
    expect(posts({overRight: 0.4})).toEqual(posts({}));
    expect(porch.symbol!(porch.size, resolveParams(porch, {overRight: 0.4}))[0]!.d).not.toBe(porch.symbol!(porch.size, resolveParams(porch, {}))[0]!.d);
});
// what points somewhere needs room to turn in
checkSet('aerials', aerials, {maxTriangles: 3000, slack: 0.06, moving: ['tilt', 'turn']});

test('a porch and a terrace roof can have a closed roof: the same sheet, not of glass, in a slot of its own; without the choice nothing changes', () => {
    for (const id of ['porch', 'terrace-roof']) {
        const type = itemType(id)!, parts = (p: Record<string, string>) => type.build(type.size, resolveParams(type, p));
        const glazed = parts({}), closed = parts({roof: 'solid'}), roof = glazed.find(x => x.slot === 'roof')!, cover = closed.find(x => x.slot === 'cover')!;
        expect(roof.glass).toBe(true);
        expect(glazed.some(x => x.slot === 'cover')).toBe(false);
        expect(parts({roof: 'glass'})).toEqual(glazed);
        expect(cover.glass).toBeUndefined();
        expect(closed.some(x => x.slot === 'roof')).toBe(false);
        expect(bounds([cover.mesh])).toEqual(bounds([roof.mesh]));
        expect(type.slots.find(s => s.id === 'cover')!.finish).toEqual(type.slots.find(s => s.id === 'frame')!.finish);
        // the plan crosses out what one cannot look through
        expect(type.symbol!(type.size, resolveParams(type, {roof: 'solid'})).length).toBe(type.symbol!(type.size, resolveParams(type, {})).length + 2);
    }
});

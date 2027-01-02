import {describe, expect, it} from 'vitest';
import {fitness} from '../src/catalog/sets/fitness.ts';
import {allItemTypes, reshaped, resolveParams, sizesFor} from '../src/catalog/index.ts';
import {groupOf, placesOf} from '../src/catalog/groups.ts';
import {findItems} from '../src/catalog/search.ts';
import type {ItemPart, ItemSize, ItemType, Params} from '../src/catalog/types.ts';
import {bodiesOf, bounds, checkSet, loose} from './catalog-kit.ts';

const of = (id: string): ItemType => fitness.find(t => t.id === id)!;
/** parameters with which a piece is another size: those are checked below, each in the size that goes with it */
const SIZING = ['upright', 'folded', 'back', 'rack', 'bar'];
checkSet('fitness', fitness.map(t => ({...t, params: t.params?.filter(p => !SIZING.includes(p.id))})), {maxTriangles: 11000, slack: 0.006});

/** a piece with other parameters, in the size they give it */
const shaped = (t: ItemType, given: Params, size: ItemSize = t.size, from: Params = {}): {size: ItemSize; params: Params; parts: ItemPart[]} => {
    const r = reshaped(t, size, resolveParams(t, from), resolveParams(t, {...from, ...given}));
    return {...r, parts: t.build(r.size, r.params)};
};
const filled = (parts: ItemPart[], size: ItemSize, slack = 0.006): void => {
    const b = bounds(parts.map(p => p.mesh));
    [[-size.w / 2, size.w / 2], [0, size.h], [-size.d / 2, size.d / 2]].forEach(([from, to], i) => {
        expect(Math.abs(b.min[i]! - from!), `${'xyz'[i]} starts at ${b.min[i]}, not ${from}`).toBeLessThan(slack);
        expect(Math.abs(b.max[i]! - to!), `${'xyz'[i]} ends at ${b.max[i]}, not ${to}`).toBeLessThan(slack);
    });
};
const extent = (mesh: ItemPart['mesh']): number[] => {
    const b = bounds([{...mesh, positions: Float32Array.from([...mesh.indices].flatMap(i => [...mesh.positions.subarray(i * 3, i * 3 + 3)]))}]);
    return b.max.map((x, i) => x - b.min[i]!);
};
const bodies = (parts: ItemPart[], slot: string): number[][] => parts.filter(p => p.slot === slot).flatMap(p => bodiesOf(p.mesh)).map(extent);
const fact = (t: ItemType, id: string, size: ItemSize, params: Params): string | undefined => t.facts?.(size, resolveParams(t, params)).find(f => f.id === id)?.value.en;
const dashes = (t: ItemType, size: ItemSize, params: Params): number => t.symbol!(size, resolveParams(t, params)).filter(p => p.style === 'dash').length;
const ids = (text: string): string[] => findItems(allItemTypes(), {text}).map(h => h.type.id);

describe('a barbell', () => {
    const rack = of('power-rack'), bench = of('weight-bench');
    it('is 2.2 m long with sleeves of 50 mm on a shaft of 28 mm, and its plates measure 45 cm', () => {
        for (const {parts, size} of [shaped(rack, {}), shaped(rack, {form: 'stand', plates: 4}), shaped(bench, {rack: true})]) {
            const steel = bodies(parts, 'steel'), shaft = steel.filter(e => e[0]! > 1.3), sleeves = steel.filter(e => Math.abs(e[0]! - 0.415) < 1e-3);
            expect(size.w).toBe(2.2);
            expect(shaft.length).toBe(1);
            expect(shaft[0]![1]).toBeCloseTo(0.028, 3);
            expect(sleeves.length).toBe(2);
            for (const e of sleeves) expect(e[1]!).toBeCloseTo(0.05, 3);
            for (const e of bodies(parts, 'plates')) {
                expect(e[1]!).toBeCloseTo(0.45, 3);
                expect(e[2]!).toBeCloseTo(0.45, 2);
            }
            filled(parts, size);
        }
    });
    it('carries as many plates as asked for, and says what it weighs', () => {
        for (const n of [0, 1, 4]) {
            const {parts, size, params} = shaped(rack, {plates: n});
            expect(bodies(parts, 'plates').length).toBe(2 * n);
            expect(fact(rack, 'load', size, params)).toBe(`${20 + 40 * n} kg`);
            // the plates stand inside the piece whether they are there or not
            expect(size).toEqual(rack.size);
            filled(parts, size);
        }
        expect(fact(bench, 'load', bench.size, {})).toBeUndefined();
        expect(fact(bench, 'load', shaped(bench, {rack: true}).size, {rack: true, plates: 3})).toBe('140 kg');
    });
    it('keeps its plates round and as large as they are when the rack is pulled larger or smaller', () => {
        for (const size of [{...rack.size, ...rack.min}, {...rack.size, ...rack.max}]) {
            const plates = bodies(rack.build(size, resolveParams(rack, {})), 'plates');
            expect(plates.length).toBeGreaterThan(0);
            for (const e of plates) expect(e[1]!).toBeCloseTo(0.45, 3);
        }
    });
});

describe('the weight bench', () => {
    const bench = of('weight-bench');
    it('raises its back, and is as high as that makes it; the seat stays where it is', () => {
        let before = 0;
        for (const back of [0, 30, 60, 85]) {
            const {parts, size, params} = shaped(bench, {back});
            filled(parts, size);
            expect(size.h).toBeGreaterThan(before);
            expect(fact(bench, 'seat', size, params)).toBe('0.45 m');
            before = size.h;
        }
        expect(before).toBeGreaterThan(1.2);
        // flat again it is as it was
        const up = shaped(bench, {back: 85});
        expect(shaped(bench, {back: 0}, up.size, {back: 85}).size).toEqual(bench.size);
    });
    it('gets a rack with a barbell, and is then as wide as the bar', () => {
        const {parts, size} = shaped(bench, {rack: true});
        expect(size).toEqual({w: 2.2, d: 1.3, h: 1.19});
        filled(parts, size);
        expect(bench.build(bench.size, resolveParams(bench, {})).map(p => p.slot)).not.toContain('plates');
        expect(shaped(bench, {rack: false}, size, {rack: true}).size).toEqual(bench.size);
        // with the back up high the posts are no longer the highest
        const both = shaped(bench, {rack: true, back: 85});
        expect(both.size.h).toBeGreaterThan(1.19);
        filled(both.parts, both.size);
    });
});

describe('what folds away', () => {
    it('stands a rowing machine on its end: as high as it was long', () => {
        const rower = of('rowing-machine'), up = shaped(rower, {upright: true});
        expect(up.size).toEqual({w: 0.52, d: 0.9, h: 2.1});
        filled(up.parts, up.size);
        expect(shaped(rower, {upright: false}, up.size, {upright: true}).size).toEqual(rower.size);
        // the heavy end is the one on the floor
        const disc = bodies(up.parts, 'case').find(e => e[1]! > 0.5)!, low = bounds(up.parts.filter(p => p.slot === 'case').map(p => p.mesh)).min[1]!;
        expect(disc[1]).toBeCloseTo(0.54, 2);
        expect(low).toBeLessThan(0.05);
    });
    it('folds a treadmill up: shorter by half, and higher', () => {
        const mill = of('treadmill'), up = shaped(mill, {folded: true});
        expect(up.size).toEqual({w: 0.86, d: 1, h: 1.49});
        filled(up.parts, up.size);
        expect(shaped(mill, {folded: false}, up.size, {folded: true}).size).toEqual(mill.size);
        // another length comes back as it was typed, to the tenth of a millimetre
        for (const d of [1.6, 1.7333, 2.2]) {
            const own = {...mill.size, d}, there = shaped(mill, {folded: true}, own);
            filled(there.parts, there.size);
            expect(shaped(mill, {folded: false}, there.size, {folded: true}).size).toEqual(own);
        }
        expect(fact(mill, 'belt', mill.size, {})).toBe('1.28 × 0.50 m');
        expect(fact(mill, 'belt', up.size, {folded: true})).toBe('1.28 × 0.50 m');
    });
    it('hangs a bar to pull oneself up on into the wall bars, which then stand out further', () => {
        const bars = of('wall-bars'), own = shaped(bars, {bar: true});
        expect(own.size).toEqual({w: 0.9, d: 0.66, h: 2.3});
        filled(own.parts, own.size);
        expect(shaped(bars, {bar: false}, own.size, {bar: true}).size).toEqual(bars.size);
        // fifteen rungs a hand's width apart, the top one before the others
        const rungs = bodies(bars.build(bars.size, resolveParams(bars, {})), 'rungs');
        expect(rungs.length).toBe(15);
        for (const e of rungs) expect(e[0]!).toBeCloseTo(0.84, 3);
    });
});

describe('the kinds of a machine', () => {
    it('makes an indoor cycle of the exercise bike, in its own size', () => {
        const bike = of('exercise-bike'), cycle = shaped(bike, {form: 'cycle'});
        expect(cycle.size).toEqual(sizesFor(bike)[1]!.size);
        filled(cycle.parts, cycle.size);
        // its wheel is to be seen: a steel disc across the machine
        expect(bodies(cycle.parts, 'steel').some(e => e[1]! > 0.4 && e[0]! < 0.03)).toBe(true);
        expect(bodies(bike.build(bike.size, resolveParams(bike, {})), 'steel').some(e => e[1]! > 0.4)).toBe(false);
        // a size of one's own stays when the kind changes
        const own = {...bike.size, h: 1.3};
        expect(shaped(bike, {form: 'cycle'}, own).size).toEqual(own);
    });
    it('makes a squat stand of the power rack, and leaves the barbell out on demand', () => {
        const rack = of('power-rack'), stand = shaped(rack, {form: 'stand'}), bare = shaped(rack, {bar: false});
        expect(stand.size).toEqual({w: 2.2, d: 1.2, h: 1.8});
        filled(stand.parts, stand.size);
        expect(bare.size).toEqual({w: 1.24, d: 1.35, h: 2.2});
        filled(bare.parts, bare.size);
        expect(bare.parts.map(p => p.slot)).not.toContain('plates');
        expect(shaped(rack, {bar: true}, bare.size, {bar: false}).size).toEqual(rack.size);
    });
    it('hangs a punch bag in the lengths one can buy', () => {
        const bag = of('punch-bag');
        expect(sizesFor(bag).map(s => fact(bag, 'bag', s.size, {}))).toEqual(['1.00 m', '1.20 m', '1.50 m', '1.80 m']);
        expect(bag.mount).toBe('ceiling');
        expect(of('wall-bars').mount).toBe('wall');
    });
});

describe('the room a person needs to train', () => {
    const asked = fitness.filter(t => t.params?.some(p => p.id === 'room'));
    it('is drawn only when asked for', () => {
        expect(asked.map(t => t.id)).toEqual(['rowing-machine', 'treadmill', 'exercise-bike', 'cross-trainer', 'weight-bench', 'power-rack', 'wall-bars', 'punch-bag']);
        for (const t of fitness) expect(dashes(t, t.size, {}), t.id).toBe(0);
        for (const t of asked) {
            expect(dashes(t, t.size, {room: true}), t.id).toBe(1);
            expect(t.params!.find(p => p.id === 'room')).toMatchObject({default: false, label: {de: 'Platz zum Trainieren im Plan zeigen'}});
        }
    });
    it('is said in the panel', () => {
        const room = (id: string, given: Params = {}): string | undefined => { const t = of(id), r = shaped(t, given); return fact(t, 'room', r.size, r.params); };
        // two metres behind the belt and half a metre on either side
        expect(room('treadmill')).toBe('1.86 × 3.85 m');
        expect(room('rowing-machine')).toBe('1.02 × 2.60 m');
        expect(room('exercise-bike')).toBe('1.75 × 1.62 m');
        expect(room('cross-trainer')).toBe('1.86 × 2.16 m');
        expect(room('weight-bench')).toBe('1.79 × 1.90 m');
        // half a metre beside the bar to put plates on
        expect(room('weight-bench', {rack: true})).toBe('3.20 × 1.90 m');
        expect(room('power-rack')).toBe('3.20 × 1.85 m');
        expect(room('punch-bag')).toBe('2.75 × 2.75 m');
        // what is put away needs none
        expect(room('treadmill', {folded: true})).toBeUndefined();
        expect(room('rowing-machine', {upright: true})).toBeUndefined();
        expect(dashes(of('treadmill'), shaped(of('treadmill'), {folded: true}).size, {folded: true, room: true})).toBe(0);
    });
});

describe('how it is built', () => {
    it('hangs together: nothing floats beside its machine', () => {
        const all: [ItemType, Params][] = [...fitness.map((t): [ItemType, Params] => [t, {}]), [of('weight-bench'), {rack: true, back: 40}], [of('treadmill'), {folded: true}], [of('exercise-bike'), {form: 'cycle'}], [of('wall-bars'), {bar: true}]];
        for (const [t, given] of all) expect(loose(shaped(t, given).parts), `${t.id} ${JSON.stringify(given)}`).toEqual([]);
    }, 60_000);
    it('keeps dumbbells and kettlebells as large as they are on a rack of any width', () => {
        const rack = of('dumbbell-rack');
        for (const size of [{...rack.size, ...rack.min}, rack.size, {...rack.size, ...rack.max}]) {
            const parts = rack.build(size, resolveParams(rack, {})), handles = bodies(parts, 'steel');
            expect(handles.length).toBeGreaterThanOrEqual(4);
            for (const e of handles) expect(e[2]!).toBeGreaterThan(0.125);
            for (const e of handles) expect(e[0]!).toBeCloseTo(0.031, 3);
        }
        expect(rack.build(rack.size, resolveParams(rack, {dumbbells: false, kettlebells: false})).map(p => p.slot)).toEqual(['frame']);
    });
});

describe('where it is found', () => {
    it('has a group of its own, for the cellar and the garage, and the machines also for bedroom and study', () => {
        for (const t of fitness) expect(groupOf(t).id, t.id).toBe('fitness');
        expect(groupOf(of('treadmill')).area).toBe('furniture');
        expect(placesOf(of('power-rack'))).toEqual(['utility', 'garage']);
        expect(placesOf(of('exercise-bike'))).toEqual(['utility', 'bedroom', 'office']);
    });
    it('finds all of it under what the room is called', () => {
        for (const word of ['fitnessraum', 'Fitness', 'home gym', 'Kraftraum', 'Sportgerät', 'workout']) expect(ids(word), word).toEqual(expect.arrayContaining(fitness.map(t => t.id)));
    });
    it('finds each piece by what people call it', () => {
        const first: Record<string, string[]> = {
            'rowing-machine': ['Rudergerät', 'Rudermaschine', 'rower'], treadmill: ['Laufband', 'treadmill'], 'exercise-bike': ['Heimtrainer', 'Ergometer', 'Indoor Cycle', 'exercise bike'],
            'cross-trainer': ['Crosstrainer', 'Ellipsentrainer', 'elliptical'], 'weight-bench': ['Hantelbank', 'Bankdrücken', 'bench press'], 'power-rack': ['Power-Rack', 'Kniebeugenständer', 'squat rack'],
            'dumbbell-rack': ['Kurzhanteln', 'Hantelständer', 'Kettlebell', 'dumbbells'], 'wall-bars': ['Sprossenwand', 'wall bars'], 'punch-bag': ['Boxsack', 'Sandsack', 'punching bag'], 'exercise-mat': ['Yogamatte', 'Gymnastikmatte', 'Trainingsmatte'],
        };
        for (const [id, words] of Object.entries(first)) for (const word of words) expect(ids(word)[0], word).toBe(id);
        expect(ids('Langhantel')).toEqual(expect.arrayContaining(['weight-bench', 'power-rack']));
        expect(ids('Klimmzugstange')).toEqual(expect.arrayContaining(['wall-bars', 'power-rack']));
        expect(ids('Hantel')).toEqual(expect.arrayContaining(['weight-bench', 'power-rack', 'dumbbell-rack']));
    });
});

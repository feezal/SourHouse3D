import {describe, expect, it} from 'vitest';
import {resolveParams} from '../src/catalog/index.ts';
import {allItemTypes, itemType} from '../src/catalog/index.ts';
import {modular, wardrobeFrames} from '../src/catalog/sets/modular.ts';
import {bath} from '../src/catalog/sets/bath.ts';
import {lighting} from '../src/catalog/sets/lighting.ts';
import {storage} from '../src/catalog/sets/storage.ts';
import {TALL, WALL_UNIT_AT, WORKTOP, kitchen} from '../src/catalog/sets/kitchen.ts';
import {bounds, checkSet} from './catalog-kit.ts';

// handles stand out of the size, which is that of the cabinet itself
checkSet('modular furniture', modular, {slack: 0.035});
// …and so do the taps and the cast grates: a module's height is that of its worktop
const above = ['kitchen-sink', 'kitchen-hob', 'kitchen-island'];
checkSet('kitchen', kitchen.filter(x => !above.includes(x.id)), {slack: 0.035});
checkSet('kitchen, with taps and grates', kitchen.filter(x => above.includes(x.id)), {slack: 0.34});

// hung on the wall above the floor, or with a tap, a cistern and a flush plate above their own height
const loose = ['washbasin', 'vanity', 'toilet', 'bidet', 'bathtub', 'bathtub-free', 'bathtub-corner'];
checkSet('bath', bath.filter(x => !loose.includes(x.id)), {slack: 0.035});
checkSet('bath, with taps', bath.filter(x => loose.includes(x.id)), {slack: 1.5});

checkSet('lamps', lighting, {slack: 0.035});
it('every lamp gives light', () => {
    for (const x of lighting) {
        const l = x.light!(x.size);
        expect(l.length, x.id).toBeGreaterThan(0);
        for (const q of l) expect(Math.abs(q.position[0]) <= x.size.w / 2 && Math.abs(q.position[1]) < x.size.h + 0.2, x.id).toBe(true);
        expect(x.build(x.size, resolveParams(x)).some(p => p.glow), `${x.id} glows`).toBe(true);
    }
});
// coats hang down below their rack
checkSet('storage', storage.filter(x => x.id !== 'coat-rack'), {slack: 0.035});
checkSet('storage, with coats', storage.filter(x => x.id === 'coat-rack'), {slack: 1});

describe('modular wardrobe', () => {
    it('makes a width of the frames that are sold', () => {
        const f = (w: number) => wardrobeFrames(w, 'auto').map(x => Math.round(x * 100)).sort((a, b) => b - a);
        expect([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3].map(f)).toEqual([[50], [75], [100], [75, 50], [75, 75], [100, 75], [100, 100], [100, 75, 75], [100, 100, 100]]);
        expect(wardrobeFrames(2, '4')).toEqual([0.5, 0.5, 0.5, 0.5]);
    });
});

describe('kitchen modules', () => {
    const modules = kitchen.filter(x => x.slots.some(s => s.id === 'worktop'));
    it('have one worktop height, depth and front line', () => {
        expect(modules.length).toBeGreaterThan(5);
        for (const x of modules.filter(q => q.id !== 'kitchen-island')) {
            const b = bounds(x.build(x.size, resolveParams(x)).filter(p => p.slot === 'worktop').map(p => p.mesh));
            expect(b.max[1], x.id).toBeCloseTo(WORKTOP.height, 5);
            expect(b.min[1], x.id).toBeCloseTo(WORKTOP.height - WORKTOP.thickness, 5);
            // flush with the sides: nothing between two neighbours
            expect(b.max[0]! - b.min[0]!, x.id).toBeCloseTo(x.size.w, 5);
            expect(b.min[2], x.id).toBeCloseTo(-x.size.d / 2, 5);
            if (x.id !== 'kitchen-corner') expect(b.max[2]! - b.min[2]!, x.id).toBeCloseTo(WORKTOP.depth, 5);
        }
    });
    it('wall units end where tall units end', () => {
        expect(WALL_UNIT_AT + kitchen.find(x => x.id === 'kitchen-wall')!.size.h).toBeCloseTo(TALL, 5);
    });
});

it('ready-made sizes can be told apart by their labels', () => {
    for (const x of [...modular, ...kitchen, ...bath, ...lighting, ...storage]) {
        const labels = (x.sizes ?? []).map(s => s.label);
        expect(new Set(labels).size, x.id).toBe(labels.length);
    }
});

it('no maker\'s name in the catalogue, and what had one is still found', () => {
    const brand = /ikea|\bpax\b|billy|kallax|expedit|best[åa]\b|malm\b|hemnes|\black\b|ivar\b|po[äa]ng|komplement|oxberg|sonos|homepod|\becho\b/i;
    for (const x of allItemTypes()) expect([x.id, x.name.de, x.name.en, ...(x.keywords ?? [])].filter(q => brand.test(q)), x.id).toEqual([]);
    for (const old of ['pax', 'pax-corner', 'billy', 'billy-corner', 'kallax', 'besta', 'malm-chest', 'hemnes-chest', 'lack-table', 'lack-shelf', 'ivar', 'poang']) {
        expect(itemType(old), old).toBeDefined();
    }
    expect(itemType('constructor')).toBeUndefined();
});

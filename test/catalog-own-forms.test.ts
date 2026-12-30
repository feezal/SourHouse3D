// Pieces that got a form of their own after houses had been furnished with them: they still are what those houses stored.
import {expect, it} from 'vitest';
import {itemType, lightsOf, resolveParams} from '../src/catalog/index.ts';
import type {ItemSize, ItemType} from '../src/catalog/types.ts';
import {bounds, loose} from './catalog-kit.ts';

const sizesOf = (x: ItemType): ItemSize[] => [x.size, {...x.size, ...x.min}, {...x.size, ...x.max}];
const tell = (s: ItemSize): string => `${s.w} × ${s.d} × ${s.h}`;

it('nothing of them hangs in the air, at any size: every part goes into the one that carries it', () => {
    for (const [id, given] of [
        ['chair-shell', {}], ['chair-cantilever', {}], ['lamp-arc', {}], ['table-round', {frame: 'trumpet'}], ['table-oval', {frame: 'trumpet'}],
    ] as const) {
        const x = itemType(id)!;
        for (const size of sizesOf(x)) expect(loose(x.build(size, resolveParams(x, given))), `${id} ${tell(size)}`).toEqual([]);
    }
    // the check sees it: without the flats under it the shell would hover over its frame
    const shell = itemType('chair-shell')!;
    expect(loose(shell.build(shell.size, resolveParams(shell)).filter(p => p.slot !== 'metal')).some(l => l.startsWith('shell at '))).toBe(true);
});

it('what houses have stored still fits: sizes, slots, the name of the foot in the middle', () => {
    for (const [id, size, slots] of [
        ['chair-shell', {w: 0.48, d: 0.53, h: 0.82}, ['shell', 'legs', 'metal']], ['chair-cantilever', {w: 0.48, d: 0.58, h: 0.84}, ['fabric', 'legs']],
        ['lamp-arc', {w: 1.5, d: 0.36, h: 2}, ['shade', 'body', 'base', 'bulb']],
    ] as const) {
        const x = itemType(id)!, built = new Set(x.build(x.size, resolveParams(x)).map(p => p.slot));
        expect(x.size, id).toEqual(size);
        expect(x.slots.map(s => s.id), id).toEqual(expect.arrayContaining([...slots]));
        // each of them is still something one sees, so a finish somebody chose still shows
        for (const s of slots) expect(built.has(s), `${id} ${s}`).toBe(true);
    }
    for (const id of ['table-round', 'table-oval']) {
        const x = itemType(id)!, frame = x.params!.find(p => p.id === 'frame')!;
        expect(frame.type === 'select' && frame.options.map(o => o.value), id).toEqual(['legs', 'trumpet', 'column']);
        expect(resolveParams(x, {frame: 'trumpet'}).frame, id).toBe('trumpet');
        // one foot in the middle: its feet reach far enough to stand, and stay out of the way of knees
        const reach = (frame: string): number => {
            const b = bounds(x.build(x.size, resolveParams(x, {frame})).filter(p => p.slot === 'legs').map(p => p.mesh));
            return Math.max(b.max[0]! / x.size.w, b.max[2]! / x.size.d);
        };
        expect(reach('trumpet'), id).toBeLessThan(0.36);
        expect(reach('trumpet'), id).toBeGreaterThan(0.25);
    }
});

it('one sits on the chairs as high as before', () => {
    for (const [id, slot, low, high] of [['chair-shell', 'shell', 0.42, 0.45], ['chair-cantilever', 'fabric', 0.47, 0.5]] as const) {
        const x = itemType(id)!;
        for (const size of sizesOf(x)) {
            let y = 0;
            for (const q of x.build(size, resolveParams(x)).filter(p => p.slot === slot)) {
                const p = q.mesh.positions;
                for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]!) < 0.1 && Math.abs(p[i + 2]! - 0.05) < 0.08) y = Math.max(y, p[i + 1]!);
            }
            expect(y, `${id} ${tell(size)}`).toBeGreaterThan(low);
            expect(y, `${id} ${tell(size)}`).toBeLessThan(high);
        }
    }
});

it('the arc lamp lights the place it lit: its bulb is in the shade, at the end away from the foot', () => {
    const x = itemType('lamp-arc')!;
    for (const size of sizesOf(x)) {
        const {w, d, h} = size, lights = lightsOf(x, size), parts = x.build(size, resolveParams(x)), where = tell(size);
        expect(lights, where).toHaveLength(1);
        expect(lights[0]!.position, where).toEqual([w / 2 - d / 2, h * 0.72 - d * 0.45, 0]);
        const bulb = bounds(parts.filter(p => p.glow).map(p => p.mesh)), shade = bounds(parts.filter(p => p.slot === 'shade').map(p => p.mesh));
        const base = bounds(parts.filter(p => p.slot === 'base').map(p => p.mesh)), [lx, ly] = lights[0]!.position;
        // the shade is open below and the light is at its rim, the bulb a little above it
        expect(shade.min[1]!, where).toBeCloseTo(ly - 0.01, 3);
        expect(lx, where).toBeCloseTo((shade.min[0]! + shade.max[0]!) / 2, 3);
        expect(bulb.min[1]!, where).toBeGreaterThan(shade.min[1]!);
        expect(bulb.max[1]!, where).toBeLessThan(shade.max[1]!);
        expect(base.min[1]!, where).toBeCloseTo(0, 4);
        expect(base.max[0]!, where).toBeLessThan(shade.min[0]!);
    }
});

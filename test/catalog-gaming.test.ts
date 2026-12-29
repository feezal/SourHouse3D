import {expect, it} from 'vitest';
import {gaming} from '../src/catalog/sets/gaming.ts';
import {resolveParams} from '../src/catalog/index.ts';
import {checkSet} from './catalog-kit.ts';

checkSet('gaming', gaming, {maxTriangles: 17000});

it('a seat that goes up lifts the back, a back that is laid down takes room, and both come back', () => {
    for (const type of gaming) {
        const usual = resolveParams(type), up = type.resized!(type.size, usual, {...usual, seat: 0.54}), flat = type.resized!(type.size, usual, {...usual, tilt: 60});
        expect(up.h - type.size.h).toBeCloseTo(0.54 - Number(usual['seat']), 2);
        expect(up.w).toBeCloseTo(type.size.w, 3);
        expect(flat.d).toBeGreaterThan(type.size.d + 0.3);
        expect(flat.h).toBeLessThan(type.size.h - 0.2);
        const back = type.resized!(flat, {...usual, tilt: 60}, usual);
        for (const k of ['w', 'd', 'h'] as const) expect(back[k]).toBeCloseTo(type.size[k], 3);
    }
});

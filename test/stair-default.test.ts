import {describe, expect, it} from 'vitest';
import {betterStepsFor, layoutStair, stairPresets} from '../src/geom/stairs.ts';
import type {Stair} from '../src/model/types.ts';

describe('a new stair', () => {
    it('starts with the step count it would recommend itself, for every form', () => {
        const rise = 2.75;
        for (const preset of stairPresets) {
            const make = (steps?: number): Stair => ({
                id: 's', levelId: 'l', x: 0, y: 0, rotation: 0, preset: preset.id, width: preset.width, style: 'closed', railing: 'both',
                treads: {material: 'parquet'}, segments: preset.segments(rise, preset.width, steps), ...(steps ? {steps} : {}),
            });
            // what the stair tool does: take the better count once
            const better = betterStepsFor(make(), rise);
            const stair = better === null ? make() : make(better);
            expect(betterStepsFor(stair, rise), preset.id).toBeNull();
            expect(layoutStair(stair, rise).facts.steps, preset.id).toBeGreaterThan(8);
        }
    });
});

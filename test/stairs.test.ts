import {expect, test} from 'vitest';
import type {Stair, StairPreset, StairSegment} from '../src/model/types.ts';
import {area, dist} from '../src/geom/vec.ts';
import {layoutStair, mirrorSegments, stairHole, stairPresets, stairSymbol} from '../src/geom/stairs.ts';

const stair = (segments: StairSegment[], more: Partial<Stair> = {}): Stair => ({
    id: 's', levelId: 'l', x: 0, y: 0, rotation: 0, preset: 'custom', segments, width: 1, style: 'closed', railing: 'none', treads: {material: 'parquet'}, ...more,
});
const preset = (id: StairPreset, rise: number, more: Partial<Stair> = {}): Stair => {
    const p = stairPresets.find(q => q.id === id)!;
    return stair(p.segments(rise, p.width), {preset: id, width: p.width, ...more});
};

test('the textbook stair: 2.80 m are 16 rises of 17.5 cm with a going of 28 cm, 4.20 m long', () => {
    const l = layoutStair(preset('straight', 2.8), 2.8);
    expect(l.facts).toMatchObject({steps: 16, rating: 'good', hints: []});
    expect(l.facts.rise).toBeCloseTo(0.175, 9);
    expect(l.facts.going).toBeCloseTo(0.28, 9);
    expect(l.facts.rule).toBeCloseTo(0.63, 9);
    expect(l.facts.run).toBeCloseTo(4.2, 9);
    expect(l.steps).toHaveLength(15);
    expect(l.steps[0]!.z).toBeCloseTo(0.175, 9);
    expect(l.steps[14]!.z).toBeCloseTo(2.625, 9);
    expect(l.end.x).toBeCloseTo(0, 9);
    expect(l.end.y).toBeCloseTo(-4.2, 9);
    for (const s of l.steps) expect(area(s.polygon)).toBeCloseTo(0.28, 9);
});

test('position and rotation: 90° goes to the right on the plan', () => {
    const l = layoutStair(stair([{type: 'flight', length: 4.2}], {x: 1, y: 2, rotation: 90}), 2.8);
    expect(l.end.x).toBeCloseTo(5.2, 9);
    expect(l.end.y).toBeCloseTo(2, 9);
    expect(l.end.rotation).toBe(90);
    expect(l.left[0]!.y).toBeCloseTo(1.5, 9); // left of somebody going east is up the plan
});

test('a quarter turn to the right with winders: even goings, all the area, no pointed step', () => {
    // walking line 1.71 + 0.5·π/2 + 1.71 = 4.2 → 15 × 28 cm
    const L = (4.2 - Math.PI / 4) / 2;
    const l = layoutStair(stair([{type: 'flight', length: L}, {type: 'turn', angle: 90, radius: 0, steps: 'winder'}, {type: 'flight', length: L}]), 2.8);
    expect(l.facts.going).toBeCloseTo(0.28, 6);
    expect(l.facts.winderInner).toBeGreaterThan(0.095);
    expect(l.facts.rating).toBe('good');
    expect(l.steps.reduce((a, s) => a + area(s.polygon), 0)).toBeCloseTo(2 * L + 1, 6);
    expect(l.end.rotation).toBeCloseTo(90, 9);
    expect(l.end.x).toBeCloseTo(0.5 + L, 6);
    expect(l.end.y).toBeCloseTo(-L - 0.5, 6);
});

test('a turn right at the start: the narrow ends are shared evenly, the first one is not a point', () => {
    const l = layoutStair(stair([{type: 'turn', angle: 90, radius: 0, steps: 'winder'}, {type: 'flight', length: 4.2 - Math.PI / 4}]), 2.8);
    expect(l.facts.winderInner).toBeGreaterThan(0.09);
    expect(dist(l.steps[0]!.front[1], l.steps[0]!.back[1])).toBeGreaterThan(0.09);
});

test('a U with a half landing: flights beside each other, the landing one stair width deep', () => {
    const l = layoutStair(stair([{type: 'flight', length: 1.96}, {type: 'turn', angle: 180, radius: 0.05, steps: 'landing'}, {type: 'flight', length: 1.96}]), 2.8);
    expect(l.steps.filter(s => s.kind === 'landing')).toHaveLength(1);
    expect(l.steps[7]!.kind).toBe('landing');
    expect(area(l.steps[7]!.polygon)).toBeCloseTo(2.1, 9);
    expect(l.facts.steps).toBe(16);
    expect(l.facts.going).toBeCloseTo(0.28, 9);
    expect([l.end.x, l.end.y]).toEqual([expect.closeTo(1.1, 9), expect.closeTo(0, 9)]);
});

test('every preset: comfortable, whole steps, mirrored it is the mirror image', () => {
    for (const p of stairPresets) for (const rise of [2.6, 2.75, 3.1]) {
        const a = layoutStair(preset(p.id, rise), rise);
        const b = layoutStair(preset(p.id, rise, {segments: mirrorSegments(p.segments(rise, p.width))}), rise);
        const what = `${p.id} ${rise}`;
        expect(a.steps, what).toHaveLength(a.facts.steps - 1);
        if (p.id !== 'spiral') expect(a.facts.hints, what).toEqual([]);
        a.steps.forEach((s, i) => {
            expect(area(s.polygon), `${what} step ${i}`).toBeCloseTo(area(b.steps[i]!.polygon), 6);
            expect(s.front[0].x).toBeCloseTo(-b.steps[i]!.front[1].x, 6);
        });
        expect(a.steps.reduce((q, s) => q + area(s.polygon), 0), what).toBeCloseTo(area(a.outline), 4);
        expect(stairSymbol(a).some(q => q.style === 'cut')).toBe(true);
    }
});

test('the hole begins where the head would touch the ceiling edge', () => {
    const l = layoutStair(preset('straight', 2.75), 2.75);
    // rise 17.19 cm, underside of the floor above at 2.50 m: from the third step (51.6 cm) on there are less than 2.00 m
    const h = stairHole(l, 2.75, 0.25)!;
    expect(Math.max(...h.map(p => p.y))).toBeCloseTo(-2 * l.facts.going, 6);
    expect(Math.min(...h.map(p => p.y))).toBeCloseTo(l.end.y, 9);
    expect(stairHole(layoutStair({...preset('straight', 1), rise: 1}, 2.75), 2.75, 0.25)).toBeNull();
});

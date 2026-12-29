import {expect, test} from 'vitest';
import type {HomeDoc, Stair, StairPreset} from '../src/model/types.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {area, boundsOf, dist} from '../src/geom/vec.ts';
import {betterSteps, fitStair, layoutStair, stairFactsOf, stairHeadroom, stairPresets} from '../src/geom/stairs.ts';
import {stairGaps, stairHoles, stairParts} from '../src/build/stairs.ts';

function house(preset: StairPreset, more: Partial<Stair> = {}): {doc: HomeDoc; stair: Stair} {
    const doc = emptyHome(), p = stairPresets.find(q => q.id === preset)!;
    doc.levels.push(newLevel('Obergeschoss', 2.75));
    const stair: Stair = {
        id: 's', levelId: doc.levels[0]!.id, x: 1, y: 5, rotation: 0, preset, segments: p.segments(2.75, p.width), width: p.width,
        style: 'closed', railing: 'both', treads: {material: 'parquet'}, ...more,
    };
    doc.stairs[stair.id] = stair;
    return {doc, stair};
}

test('a stair cuts the floor above, and only that', () => {
    const {doc, stair} = house('straight');
    const holes = stairHoles(doc);
    expect(Object.keys(holes)).toEqual([doc.levels[1]!.id]);
    const b = boundsOf(holes[doc.levels[1]!.id]![0]!)!;
    expect(b.maxX - b.minX).toBeCloseTo(1, 6);
    expect(b.minY).toBeCloseTo(5 - layoutStair(stair, 2.75).facts.run, 6);
    doc.stairs['s'] = {...stair, cutsFloor: false};
    expect(stairHoles(doc)).toEqual({});
});

test('headroom: 2 m with its hole, less without', () => {
    for (const p of stairPresets) {
        const {doc} = house(p.id);
        expect(stairHeadroom(doc, doc.stairs['s']!)!.height, p.id).toBeGreaterThanOrEqual(1.999);
    }
    const {doc, stair} = house('straight', {cutsFloor: false});
    const f = stairFactsOf(doc, stair);
    expect(f.headroom).toBeLessThan(0.2);
    expect(f.hints).toContain('headroom');
    expect(f.rating).toBe('fair');
});

test('a number of steps that suits the length better is offered', () => {
    // 4.20 m with 15 rises: 30 cm goings and 18.3 cm rises, 66.7 cm; one step more makes it 62.4
    const {doc, stair} = house('straight', {segments: [{type: 'flight', length: 4.2}], steps: 15});
    expect(betterSteps(doc, stair)).toBe(16);
    expect(betterSteps(doc, {...stair, steps: 16})).toBeNull();
});

test('dragging the end: the stair ends exactly where it is put', () => {
    const end = (doc: HomeDoc, s: Stair, x: number, y: number) => layoutStair({...s, ...fitStair(doc, s, {x, y})}, 2.75).end;
    {
        const {doc, stair} = house('straight');
        expect(end(doc, stair, 1.2, 1).y).toBeCloseTo(1, 4);
        expect(fitStair(doc, stair, {x: 3.6, y: 2.4}).preset).toBe('quarter-winder');
        expect(dist(end(doc, stair, 3.6, 2.4), {x: 3.6, y: 2.4})).toBeLessThan(1e-3);
        expect(dist(end(doc, stair, -1.6, 2.4), {x: -1.6, y: 2.4})).toBeLessThan(1e-3);
        expect(fitStair(doc, stair, {x: 2.2, y: 4.8}).preset).toBe('half-winder');
        expect(dist(end(doc, stair, 2.2, 4.8), {x: 2.2, y: 4.8})).toBeLessThan(1e-3);
    }
    for (const [preset, x, y] of [['quarter-landing', 3.4, 2.6], ['double-quarter', 3.2, 4.4], ['s-shape', 3.3, 1.5], ['half-landing', 2.4, 4.7]] as const) {
        for (const rotation of [0, 90]) {
            const {doc, stair} = house(preset, {rotation});
            const to = rotation === 0 ? {x, y} : {x: 1 - (y - 5), y: 5 + (x - 1)};
            expect(dist(end(doc, stair, to.x, to.y), to), `${preset} ${rotation}`).toBeLessThan(1e-3);
        }
    }
});

test('3D: every preset in every style stays inside its outline and between its floors', () => {
    for (const p of stairPresets) for (const style of ['closed', 'open', 'solid'] as const) {
        const {stair} = house(p.id, {style}), l = layoutStair(stair, 2.75), o = boundsOf(l.outline)!;
        const parts = stairParts(stair, 2.75, {id: 'l', elevation: 1});
        expect(new Set(parts.map(q => q.key)).size).toBe(parts.length);
        for (const q of parts) {
            const m = q.mesh.positions, slack = p.id === 'spiral' ? 0.15 : 0.04, what = `${p.id} ${style} ${q.key}`;
            expect([...m, ...q.mesh.normals].every(Number.isFinite), what).toBe(true);
            let [low, high, out] = [Infinity, -Infinity, 0];
            for (let i = 0; i < m.length; i += 3) {
                low = Math.min(low, m[i + 1]!);
                high = Math.max(high, m[i + 1]!);
                out = Math.max(out, o.minX - m[i]!, m[i]! - o.maxX, o.minY - m[i + 2]!, m[i + 2]! - o.maxY);
            }
            expect(low, what).toBeGreaterThanOrEqual(1 - 1e-6);
            expect(high, what).toBeLessThanOrEqual(1 + 2.75 + (q.role === 'railing' || p.id === 'spiral' ? 1 : 1e-4));
            expect(out, what).toBeLessThan(slack);
        }
        // seen from above the treads fill the outline (their noses overlap the step below)
        expect(l.steps.reduce((a, s) => a + area(s.polygon), 0)).toBeCloseTo(area(l.outline), 4);
    }
});

test('a stair of nothing is nothing, not an error', () => {
    const {stair} = house('straight', {segments: []});
    expect(stairParts(stair, 2.75, {id: 'l', elevation: 0})).toEqual([]);
});

test('headroom under a roof: a stair that arrives at the eaves is too low, under the ridge it is not', () => {
    // a gable roof with its ridge along x at y = 4, 45°, its underside 1 m above the upper floor at the eaves
    const at = (y: number, rotation: number) => {
        const {doc, stair} = house('straight', {x: 5, y, rotation});
        doc.roofs['r'] = {
            id: 'r', levelId: doc.levels[1]!.id, footprint: [{x: 0, y: 0}, {x: 10, y: 0}, {x: 10, y: 8}, {x: 0, y: 8}],
            edges: [{type: 'slope', pitch: 45}, {type: 'gable', pitch: 45}, {type: 'slope', pitch: 45}, {type: 'gable', pitch: 45}],
            eave: 1, thickness: 0.3, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'},
        };
        return stairFactsOf(doc, stair);
    };
    // ends at y = 0.2: 1.20 m of roof above the floor there, and the last step is one rise (17.2 cm) lower
    const run = layoutStair(house('straight').stair, 2.75).facts.run;
    const low = at(0.2 + run, 0);
    expect(low.headroom).toBeCloseTo(1.2 + 2.75 / 16, 2);
    expect(low.hints).toContain('headroom');
    const high = at(4, 90);
    expect(high.headroom).toBeGreaterThanOrEqual(1.999);
    expect(high.hints).not.toContain('headroom');
});

test('the bars of a stair\'s railing stand no further apart than wanted, on every form', () => {
    for (const p of stairPresets) for (const style of ['closed', 'solid'] as const) for (const barGap of [0.05, 0.12, 0.3]) {
        const {doc, stair} = house(p.id, {style, barGap}), [least, most] = stairGaps(doc, stair)!;
        expect(most, `${p.id} ${style}`).toBeLessThan(barGap + 1e-6);
        expect(least).toBeGreaterThanOrEqual(0);
    }
    const bars = (more: Partial<Stair>) => stairParts(house('straight', more).stair, 2.75, {id: 'l', elevation: 0}).find(p => p.role === 'railing')!.mesh.indices.length;
    expect(bars({barGap: 0.05})).toBeGreaterThan(1.7 * bars({}));
    expect(stairGaps(house('straight').doc, house('straight').stair)![1]).toBeLessThan(0.12);
    expect(stairGaps(house('straight').doc, house('straight', {railing: 'none'}).stair)).toBeNull();
});

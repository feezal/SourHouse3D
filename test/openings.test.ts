import {expect, test} from 'vitest';
import type {Opening, OpeningType, Pt, Wall} from '../src/model/types.ts';
import {area, dist} from '../src/geom/vec.ts';
import {openingDefaults, openingHole, openingLeaves, openingPlace, openingSpecs, openingSymbol, wallAxisAt, wallAxisLength} from '../src/geom/openings.ts';

const wall = (more: Partial<Wall> = {}): Wall => ({id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 4, y: 0}, thickness: 0.2, ...more});
const opening = (type: OpeningType, more: Partial<Opening> = {}): Opening => ({id: 'o', wallId: 'w', pos: 2, ...openingDefaults(type), ...more});
const near = (p: Pt, x: number, y: number) => {
    expect(p.x).toBeCloseTo(x, 6);
    expect(p.y).toBeCloseTo(y, 6);
};

test('the hole has the size that was given; a round window is a circle', () => {
    const o = opening('window', {width: 1.26, height: 1.3, sill: 0.9});
    expect(openingHole(o)).toEqual([{x: -0.63, y: 0.9}, {x: 0.63, y: 0.9}, {x: 0.63, y: 2.2}, {x: -0.63, y: 2.2}]);
    const r = openingHole(opening('window-round', {width: 1, height: 1, sill: 1}));
    for (const p of r) expect(dist(p, {x: 0, y: 1.5})).toBeCloseTo(0.5, 9);
    expect(area(r)).toBeGreaterThan(0.78);
});

test('defaults lie in their own ranges', () => {
    for (const s of Object.values(openingSpecs)) {
        for (const [v, range] of [[s.width, s.widthRange], [s.height, s.heightRange], [s.sill, s.sillRange], [s.sashes, s.sashRange]] as const) {
            expect(v, s.type).toBeGreaterThanOrEqual(range[0]);
            expect(v, s.type).toBeLessThanOrEqual(range[1]);
        }
    }
});

test('a half circle: length, middle and direction', () => {
    const w = wall({b: {x: 2, y: 0}, sagitta: 1});
    expect(wallAxisLength(w)).toBeCloseTo(Math.PI, 6);
    const m = wallAxisAt(w, Math.PI / 2);
    near(m.p, 1, -1); // to the left of a → b is up the plan
    near(m.dir, 1, 0);
    near(wallAxisAt(w, Math.PI).p, 2, 0);
    const down = wall({b: {x: 2, y: 0}, sagitta: -1});
    near(wallAxisAt(down, Math.PI / 2).p, 1, 1);
});

test('on a curved wall the frame is the chord', () => {
    const w = wall({b: {x: 2, y: 0}, sagitta: 1});
    const pl = openingPlace(opening('window', {pos: Math.PI / 2, width: Math.PI / 3}), w);
    expect(pl.width).toBeCloseTo(1, 6);
    near(pl.p, 1, -Math.cos(Math.PI / 6));
});

test('hinges: without flips on the left as seen from the left side of the wall, opening to that side', () => {
    // from the left side (up the plan) one looks down the plan: left is towards b
    const leaf = (more: Partial<Opening>) => openingSymbol(opening('door', {width: 1, ...more}), wall()).find(l => l.style === 'swing')!;
    const [a, b, c, d] = [leaf({}), leaf({flipHinge: true}), leaf({flipSide: true}), leaf({flipHinge: true, flipSide: true})];
    near(a.arc!.c, 2.46, -0.1);
    near(b.arc!.c, 1.54, -0.1);
    near(c.arc!.c, 2.46, 0.1);
    near(d.arc!.c, 1.54, 0.1);
    near(a.points.at(-1)!, 2.46, -1.02);
    near(d.points.at(-1)!, 1.54, 1.02);
    // from pointing left to pointing up is clockwise on the screen
    expect([a, b, c, d].map(l => l.arc!.sweep)).toEqual([1, 0, 0, 1]);
});

test('leaves: pairs hang on the outside, number 1 is on the hinge side', () => {
    const w = openingLeaves(opening('window', {width: 1.2}), 0.1);
    expect(w.map(l => [l.u0, l.u1, l.hinge, l.index])).toEqual([[-0.5, 0, -0.5, 2], [0, 0.5, 0.5, 1]]);
    const s = openingLeaves(opening('terrace-sliding', {width: 3}));
    expect(s.map(l => [l.move, l.by])).toEqual([['slide', 1.5], ['fixed', 0]]);
    expect(openingLeaves(opening('passage'))).toEqual([]);
});

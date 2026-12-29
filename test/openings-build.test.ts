import {expect, test} from 'vitest';
import type {Opening, OpeningType, Wall} from '../src/model/types.ts';
import {openingParts} from '../src/build/openings.ts';
import {poseOf} from '../src/build/motion.ts';
import type {Part} from '../src/build/types.ts';
import {openingDefaults, openingSpecs} from '../src/geom/openings.ts';

const wall: Wall = {id: 'w', levelId: 'l', a: {x: 0, y: 0}, b: {x: 4, y: 0}, thickness: 0.365};
const parts = (type: OpeningType, more: Partial<Opening> = {}, w: Partial<Wall> = {}) =>
    openingParts({id: 'o', wallId: 'w', pos: 2, ...openingDefaults(type), ...more}, {...wall, ...w}, {id: 'l', elevation: 3});
/** world corners of a part in a state */
function bounds(p: Part, state?: number): {min: number[]; max: number[]} {
    const q = poseOf(p, state), min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < q.mesh.positions.length; i += 3) {
        const [x, y0, z0] = Array.from(q.mesh.positions.subarray(i, i + 3)) as [number, number, number];
        const cx = Math.cos(q.rotationX), sx = Math.sin(q.rotationX), y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx;
        const c = Math.cos(q.rotationY), s = Math.sin(q.rotationY);
        [x * c + z * s + q.position[0], y + q.position[1], z * c - x * s + q.position[2]].forEach((v, k) => {
            min[k] = Math.min(min[k]!, v);
            max[k] = Math.max(max[k]!, v);
        });
    }
    return {min, max};
}

test('every type builds without gaps in its numbers, keys are unique, nothing is far from the opening', () => {
    for (const type of Object.keys(openingSpecs) as OpeningType[]) for (const flip of [false, true]) for (const sagitta of [0, 0.4]) {
        const all = parts(type, {flipSide: flip, flipHinge: flip, shutter: {kind: 'roller', closed: 0.5}}, {sagitta});
        expect(new Set(all.map(p => p.key)).size).toBe(all.length);
        for (const p of all) {
            expect([...p.mesh.positions, ...p.mesh.normals].every(Number.isFinite), p.key).toBe(true);
            const b = bounds(p, 0);
            expect(b.min[1], p.key).toBeGreaterThan(2.9);
            expect(b.max[1], p.key).toBeLessThan(3 + openingSpecs[type].sill + openingSpecs[type].height + 0.4);
        }
        if (type !== 'passage') expect(all.length).toBeGreaterThan(1);
    }
});

test('the leaf opens to the chosen side, about the chosen edge', () => {
    for (const flipSide of [false, true]) for (const flipHinge of [false, true]) {
        const leaf = parts('door', {width: 1, flipSide, flipHinge}, {thickness: 0.1}).find(p => p.key.endsWith(':leaf1'))!;
        const b = bounds(leaf, 1);
        // left of the wall is −z in the world
        if (flipSide) expect(b.max[2]).toBeGreaterThan(0.95);
        else expect(b.min[2]).toBeLessThan(-0.95);
        // the hinge is at b, unless flipped
        expect((b.min[0]! + b.max[0]!) / 2).toBeCloseTo(flipHinge ? 1.55 : 2.45, 1);
    }
});

test('a sliding leaf ends beside the hole, a garage door under the ceiling inside', () => {
    const slide = parts('door-sliding', {width: 1}).find(p => p.key.endsWith(':leaf1'))!;
    expect(bounds(slide, 1).min[0]).toBeGreaterThan(2.4);
    const garage = parts('door-garage', {flipSide: true}).find(p => p.key.endsWith(':leaf1'))!;
    const b = bounds(garage, 1);
    expect(b.min[1]).toBeGreaterThan(3 + 2.0);
    expect(b.max[2]).toBeGreaterThan(2);
});

test('a roller shutter: closed it covers the window, open it is gone in its box', () => {
    const at = (closed: number) => parts('window', {shutter: {kind: 'roller', closed}}).find(p => p.role === 'shutter')!;
    expect(bounds(at(1)).min[1]).toBeCloseTo(3.9, 1);
    const half = bounds(at(0.5)), up = bounds(at(0));
    expect(half.min[1]).toBeGreaterThan(4.3);
    expect(half.max[1]).toBeCloseTo(up.max[1]!, 6);
    expect(up.max[1]! - up.min[1]!).toBeLessThan(0.08);
});

test('glazing bars sit in every sash and move with it', () => {
    const bars = (more: Partial<Opening>) => parts('window', more).filter(p => p.key.endsWith('-bars'));
    expect(bars({sashes: 3})).toEqual([]);
    for (const [sashes, panes] of [[1, [2, 3]], [3, [1, 3]]] as const) {
        const all = parts('window', {width: 1.8, sashes, panes: [...panes]}), found = all.filter(p => p.key.endsWith('-bars'));
        expect(found).toHaveLength(sashes);
        for (const b of found) {
            const leaf = all.find(p => b.key === `${p.key}-bars`)!, inner = bounds(b, 0), outer = bounds(leaf, 0);
            expect(inner.min[0]).toBeGreaterThan(outer.min[0]!);
            expect(inner.max[0]).toBeLessThan(outer.max[0]!);
            expect(b.motion).toEqual(leaf.motion);
        }
    }
});

import {describe, expect, it} from 'vitest';
import type {MeshData, V3} from '../src/geom/mesh.ts';
import {Model, cushion, cylinder, ellipseOutline, extrude, lathe, pillow, rectOutline, roundPath, roundedBox, sphere, surface, sweep, wrap} from '../src/catalog/kit/index.ts';
import type {Shaper} from '../src/catalog/kit/index.ts';
import {bounds, insideOut} from './catalog-kit.ts';

/** Volume by the divergence theorem: right only when the mesh is closed and wound outwards. */
function volume(m: MeshData): number {
    let v = 0;
    const p = (i: number) => [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!] as const;
    for (let t = 0; t < m.indices.length; t += 3) {
        const [a, b, c] = [p(m.indices[t]!), p(m.indices[t + 1]!), p(m.indices[t + 2]!)];
        v += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    }
    return v / 6;
}
const near = (m: MeshData, v: number, share = 0.03) => {
    expect(insideOut(m)).toBe(0);
    expect(volume(m)).toBeGreaterThan(v * (1 - share));
    expect(volume(m)).toBeLessThan(v * (1 + share));
};
const box = (m: MeshData, size: V3, tol = 1e-3) => {
    const b = bounds([m]);
    size.forEach((s, i) => expect(b.max[i]! - b.min[i]!).toBeCloseTo(s, tol < 1e-3 ? 5 : 2));
};

describe('kit shapes are closed, wound outwards and as large as said', () => {
    it('box', () => {
        near(roundedBox([1, 2, 0.5], 0), 1);
        near(roundedBox([1, 2, 0.5], 0.05), 1);
        box(roundedBox([1, 2, 0.5], 0.05), [1, 2, 0.5]);
        near(roundedBox([0.2, 0.2, 0.2], 0.1, 6), 4 / 3 * Math.PI * 0.001, 0.05);
    });
    it('cushion', () => {
        const m = cushion([0.8, 0.2, 0.9], {crown: 0.03, bulge: 0.01});
        box(m, [0.8, 0.2, 0.9]);
        near(m, 0.8 * 0.2 * 0.9 * 0.85, 0.12);
        expect(insideOut(pillow([0.5, 0.5, 0.15]))).toBe(0);
    });
    it('extrusions along each axis, with a hole', () => {
        for (const axis of ['x', 'y', 'z'] as const) {
            near(extrude(rectOutline(1, 0.6), 0.1, {axis, r: 0.005}), 0.06);
            near(extrude(rectOutline(1, 0.6), 0.1, {axis, holes: [rectOutline(0.5, 0.2).reverse()]}), 0.05);
        }
        near(extrude(ellipseOutline(0.5, 0.5, 64), 0.03, {r: 0.004}), Math.PI * 0.25 * 0.03);
        near(extrude(rectOutline(1, 1, 0.2).reverse(), 0.1), (1 - 0.04 * (4 - Math.PI)) * 0.1);
    });
    it('turned shapes', () => {
        near(cylinder(0.1, 1, {seg: 48}), Math.PI * 0.01);
        near(cylinder(0.1, 1, {seg: 48, top: 0.05}), Math.PI / 3 * (0.01 + 0.0025 + 0.005));
        near(sphere(0.5, {seg: 40}), 4 / 3 * Math.PI * 0.125);
        near(lathe([[0, 0], [0.1, 0], [0.1, 0.2], [0.09, 0.2], [0.09, 0.01], [0, 0.01]], 48), Math.PI * (0.01 * 0.2 - 0.0081 * 0.19));
    });
    it('tubes and bent sheets', () => {
        near(sweep([[0, 0, 0], [1, 0, 0]], 0.02, {sides: 32}), Math.PI * 0.0004);
        near(sweep(roundPath([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.2), 0.02, {sides: 32}), Math.PI * 0.0004 * (2 - 0.4 + Math.PI * 0.1));
        near(sweep([[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]], 0.02, {closed: true, section: rectOutline(0.04, 0.04)}), 0.0064);
        near(surface(4, 4, (u, v) => [u, 0, 1 - v], {thickness: 0.05}), 0.05);
    });
    it('a padded wall along a line', () => {
        const m = wrap([[-0.5, 0], [0, 0], [0.5, 0]], {low: () => 0.1, top: () => 0.6, wall: 0.05});
        near(m, 0.5 * 0.05 * 1, 0.08);
        box(m, [1.05, 0.5, 0.05]);
        const l = wrap([[-0.5, 0], [0.5, 0]], {low: () => 0, top: () => 0.5, wall: 0.05, lean: 0.1});
        expect(bounds([l]).min[2]).toBeLessThan(-0.019);
        expect(bounds([l]).max[2]).toBeCloseTo(0.125, 1);
    });
    it('poses: tilt leans back, roll to the right, turn clockwise on the plan, mirror swaps sides', () => {
        const top = (make: (s: Shaper) => void) => {
            const m = new Model();
            make(m.slot('x'));
            return bounds(m.parts().map(p => p.mesh));
        };
        expect(top(s => s.box([0, 0, 0], [0.01, 1, 0.01], {tilt: 30})).min[2]).toBeCloseTo(-0.5, 1);
        expect(top(s => s.box([0, 0, 0], [0.01, 1, 0.01], {roll: 30})).max[0]).toBeCloseTo(0.5, 1);
        expect(top(s => s.extrude([0, 0, 0], [[0, -0.01], [1, -0.01], [1, 0.01], [0, 0.01]], 0.1, {turn: 90})).max[2]).toBeCloseTo(1, 2);
        const m = new Model();
        m.group({mirror: true}, () => m.slot('x').box([1, 0, 0], [0.1, 0.1, 0.1]));
        expect(bounds(m.parts().map(p => p.mesh)).min[0]).toBeCloseTo(-1.05, 4);
        expect(insideOut(m.parts()[0]!.mesh)).toBe(0);
    });
});

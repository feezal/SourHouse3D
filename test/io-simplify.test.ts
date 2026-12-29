import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {scatter} from '../src/io/simplify.ts';

/** `n` loose triangles in a row and one big one, the trunk. */
function leaves(n: number): MeshData {
    const positions: number[] = [0, 0, 0, 5, 0, 0, 0, 5, 0];
    for (let i = 0; i < n; i++) positions.push(i, 0, 9, i + 0.1, 0, 9, i, 0.1, 9);
    const vertices = positions.length / 3;
    return {
        positions: Float32Array.from(positions), normals: new Float32Array(3 * vertices), uvs: new Float32Array(2 * vertices),
        indices: Uint32Array.from({length: vertices}, (_, i) => i),
    };
}

describe('thinning foliage', () => {
    it('keeps a share of the leaves, bigger, and all of the trunk', () => {
        const m = scatter(leaves(400), 0.25)!;
        expect(m.indices.length / 3).toBe(101);
        expect(Array.from(m.positions.slice(0, 9))).toEqual([0, 0, 0, 5, 0, 0, 0, 5, 0]);
        expect(m.positions[12]! - m.positions[9]!).toBeCloseTo(0.18, 3);
    });
    it('leaves alone what is not foliage', () => {
        expect(scatter(leaves(20), 0.25)).toBeNull();
    });
});

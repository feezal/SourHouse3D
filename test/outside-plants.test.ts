import {expect, it} from 'vitest';
import {plants} from '../src/catalog/sets/plants.ts';
import {checkSet} from './catalog-kit.ts';

// the most candles a tree can have are as many triangles again as two trees
checkSet('plants', plants, {maxTriangles: 12000});
it('trees stay under 4,000 triangles, and every seed gives another tree', () => {
    for (const t of plants.filter(p => p.id.startsWith('tree-'))) {
        const [a, b, again] = [1, 2, 1].map(seed => t.build(t.size, {...Object.fromEntries((t.params ?? []).map(p => [p.id, p.default])), candles: 0, seed}));
        expect(a!.reduce((s, p) => s + p.mesh.indices.length / 3, 0), t.id).toBeLessThanOrEqual(4000);
        expect(a![0]!.mesh.positions).not.toEqual(b![0]!.mesh.positions);
        expect(a![0]!.mesh.positions).toEqual(again![0]!.mesh.positions);
    }
});

import {expect, it} from 'vitest';
import {tables} from '../src/catalog/sets/tables.ts';
import {bounds, checkSet} from './catalog-kit.ts';

checkSet('tables', tables, {maxTriangles: 9000, slack: 0.025});

it('the purifier is a flat device under a closed top, with a gap the legs bridge', () => {
    const type = tables.find(x => x.id === 'table-air-purifier')!, parts = type.build(type.size, {}), of = (slot: string) => bounds(parts.filter(p => p.slot === slot).map(p => p.mesh));
    const [top, body, legs] = [of('top'), of('body'), of('legs')];
    expect(body.max[1]! - body.min[1]!).toBeCloseTo(0.12, 2);
    expect(top.min[1]! - body.max[1]!).toBeCloseTo(0.015, 3);
    expect(legs.max[1]).toBeGreaterThan(top.min[1]!);
    // nothing but the plate reaches its upper face
    for (const slot of new Set(parts.map(p => p.slot))) if (slot !== 'top') expect(of(slot).max[1], slot).toBeLessThan(type.size.h - 0.015);
    // and the plate has no hole: its triangles that look up cover the whole circle
    const {positions: p, indices: n} = parts.find(x => x.slot === 'top')!.mesh;
    let area = 0;
    for (let i = 0; i < n.length; i += 3) {
        const [a, b, c] = [n[i]! * 3, n[i + 1]! * 3, n[i + 2]! * 3];
        if ([a, b, c].every(v => p[v + 1]! > type.size.h - 0.0001)) area += Math.abs((p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!) - (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!)) / 2;
    }
    expect(area).toBeGreaterThan(Math.PI * 0.263 ** 2 * 0.99);
});

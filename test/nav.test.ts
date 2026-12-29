import {describe, expect, it} from 'vitest';
import type {MeshData} from '../src/geom/mesh.ts';
import {BODY, clear, covers, footprint, nearestFree, openWay, towards, viewing, wayTo} from '../src/view3d/nav.ts';

/** the sides of a box, without top and bottom */
const box = (w: number, d: number, y0: number, y1: number): MeshData => {
    const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as const, positions: number[] = [], indices: number[] = [];
    c.forEach(([x, z], i) => {
        const [u, v] = c[(i + 1) % 4]!, n = positions.length / 3;
        positions.push(x, y0, z, u, y0, v, u, y1, v, x, y1, z);
        indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
    return {positions: new Float32Array(positions), normals: new Float32Array(positions.length), uvs: new Float32Array(positions.length / 1.5), indices: new Uint32Array(indices)};
};

describe('room for whoever walks', () => {
    it('a cupboard is full inside, and keeps a body away from its sides', () => {
        const p = footprint([{mesh: box(2, 1.4, 0, 2)}], 0.25, 1.75, true)!;
        expect(covers(p, 0, 0)).toBe(true);
        expect(covers(p, 1 + BODY - 0.05, 0)).toBe(true);
        expect(covers(p, 1 + BODY + 0.08, 0)).toBe(false);
    });
    it('a wardrobe is closed with its doors only', () => {
        const all = box(2, 1.4, 0, 2), open = {...all, indices: all.indices.slice(6)}, door = {...all, indices: all.indices.slice(0, 6)};
        expect(covers(footprint([{mesh: open}], 0.25, 1.75, true)!, 0, 0)).toBe(false);
        expect(covers(footprint([{mesh: open}, {mesh: door}], 0.25, 1.75, true)!, 0, 0)).toBe(true);
    });
    it('a carpet and what hangs over the head do not stand in the way', () => {
        expect(footprint([{mesh: box(2, 1, 0, 0.02)}], 0.25, 1.75, true)).toBeNull();
        expect(footprint([{mesh: box(2, 1, 2, 2.3)}], 0.25, 1.75, true)).toBeNull();
    });
    it('goes to the near side of a thing, and around a wall', () => {
        const wall = (x: number, y: number) => !(Math.abs(x - 3) < 0.4 && y < 4);
        expect(nearestFree({x: 3, y: 1}, {x: 0, y: 1}, wall)!.x).toBeLessThan(3);
        const way = wayTo({x: 0, y: 0}, {x: 6, y: 0}, wall)!;
        expect(way.length).toBeGreaterThan(1);
        expect(way.at(-1)).toEqual({x: 6, y: 0});
        let at = {x: 0, y: 0};
        for (const p of way) {
            expect(clear(at, p, wall)).toBe(true);
            at = p;
        }
        expect(wayTo({x: 0, y: 0}, {x: 6, y: 0}, (x, y) => Math.abs(x - 3) > 0.4 && Math.hypot(x, y) < 12, 60_000)).toBeNull();
    });
});

describe('looking at what was clicked', () => {
    // a room 6 × 4 m, with room for a body
    const free = (x: number, y: number) => x > 0.2 && x < 5.8 && y > 0.2 && y < 3.8;
    const wall = {x: 6, y: 1}, from = {x: 1, y: 2};
    it('stands before a wall, not at it, on the side one came from', () => {
        for (const normal of [{x: 1, z: 0}, {x: -1, z: 0}]) {
            const out = towards(wall, normal, from);
            expect(out.x).toBe(-1);
            expect(out.y).toBeCloseTo(0);
            const p = viewing(wall, out, from, free, true);
            expect(p.x).toBeCloseTo(4);
            expect(p.y).toBeCloseTo(1);
        }
    });
    it('does not walk backwards for a wall, and keeps away from it in a narrow room', () => {
        expect(viewing(wall, {x: -1, y: 0}, {x: 4.5, y: 1}, free, true).x).toBeCloseTo(4.5);
        const p = viewing(wall, {x: -1, y: 0}, {x: 5, y: 1}, (x, y) => free(x, y) && x > 4.9);
        expect(p.x).toBeGreaterThan(4.9);
        expect(p.x).toBeLessThan(5.41);
    });
    it('stands beside what is before the wall, still at a distance', () => {
        const sofa = (x: number, y: number) => free(x, y) && !(x > 4 && y < 2);
        const p = viewing(wall, {x: -1, y: 0}, from, sofa);
        expect(sofa(p.x, p.y)).toBe(true);
        expect(6 - p.x).toBeGreaterThanOrEqual(0.6);
    });
    it('comes towards one from a table top', () => {
        const out = towards({x: 3, y: 2}, {x: 0, z: 0}, from);
        expect(out.x).toBeCloseTo(-1);
        expect(out.y).toBeCloseTo(0);
    });
    it('turns away from a wall right before the eye, to the nearest view', () => {
        expect(openWay(1, () => 2)).toBe(1);
        const a = openWay(0, y => (Math.abs(y) < 0.7 ? 0.4 : 3));
        expect(Math.abs(a)).toBeCloseTo(Math.PI / 4);
    });
});

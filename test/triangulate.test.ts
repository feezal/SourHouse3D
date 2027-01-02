import {describe, expect, it} from 'vitest';
import {Net} from '../src/geom/triangulate.ts';
import {area} from '../src/geom/vec.ts';
import type {Pt} from '../src/model/types.ts';

const seeded = (s: number) => () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
function around(net: Net, r: number): number[] {
    const ring = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => net.add({x: x!, y: y!}, 0));
    ring.forEach((a, i) => net.hold(a, ring[(i + 1) % 4]!));
    return ring;
}
/** area of all triangles; every one must be the right way round */
function whole(net: Net): number {
    const t = net.triangles();
    let sum = 0;
    for (let i = 0; i < t.length; i += 3) {
        const [a, b, c] = [net.at(t[i]!), net.at(t[i + 1]!), net.at(t[i + 2]!)] as [Pt, Pt, Pt], twice = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        expect(twice).toBeGreaterThan(0);
        sum += twice / 2;
    }
    return sum;
}
const edges = (net: Net): Set<string> => {
    const t = net.triangles(), out = new Set<string>();
    for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) out.add([t[i + k]!, t[i + (k + 1) % 3]!].toSorted((a, b) => a - b).join());
    return out;
};

describe('a net of triangles', () => {
    it('covers what is inside its outline, whatever points and lines lie in it', () => {
        for (let seed = 1; seed <= 300; seed++) {
            const rnd = seeded(seed), net = new Net(), snap = seed % 3 ? 1 : 2;
            around(net, 10);
            const at = (): Pt => { const k = (): number => (snap === 2 ? Math.round(rnd() * 8) * 2 - 8 : rnd() * 18 - 9); return {x: k(), y: k()}; };
            for (let i = 0; i < seed % 12; i++) net.add(at(), rnd());
            for (let i = 0; i < seed % 9; i++) net.hold(net.add(at(), rnd()), net.add(at(), rnd()));
            expect(whole(net), `seed ${seed}`).toBeCloseTo(400, 3);
        }
    });
    it('keeps lines as edges and heights as given', () => {
        const net = new Net();
        around(net, 10);
        const rnd = seeded(7);
        for (let i = 0; i < 100; i++) net.add({x: rnd() * 18 - 9, y: rnd() * 18 - 9}, 1);
        const a = net.add({x: -8, y: -7.5}, -2), b = net.add({x: 8.3, y: 7}, 3);
        net.hold(a, b);
        for (let k = 0; k <= 10; k++) {
            const p = {x: -8 + 16.3 * k / 10, y: -7.5 + 14.5 * k / 10}, {corners, shares} = net.find(p);
            expect(corners.reduce((s, c, i) => s + net.z[c]! * shares[i]!, 0)).toBeCloseTo(-2 + 5 * k / 10, 3);
        }
        expect(edges(net).has([a, b].join())).toBe(true);
    });
    it('gives two lines that cross a corner at the height of the later one', () => {
        const net = new Net();
        around(net, 10);
        net.hold(net.add({x: -5, y: 0}, 1), net.add({x: 5, y: 0}, 1));
        net.hold(net.add({x: 0.3, y: -5}, 0), net.add({x: 0.3, y: 5}, 4));
        const {corners, shares} = net.find({x: 0.3, y: 0});
        expect(corners.reduce((s, c, i) => s + net.z[c]! * shares[i]!, 0)).toBeCloseTo(2, 6);
        expect(whole(net)).toBeCloseTo(400, 3);
    });
    it('takes the last of two heights at one place', () => {
        const net = new Net();
        expect(net.add({x: 1, y: 1}, 1)).toBe(net.add({x: 1.00001, y: 1}, 2));
        expect(net.z.at(-1)).toBe(2);
    });
    it('is quick', () => {
        const rnd = seeded(3), net = new Net(), t = performance.now();
        around(net, 30);
        for (let i = 0; i < 200; i++) net.add({x: rnd() * 50 - 25, y: rnd() * 50 - 25}, 0);
        expect(performance.now() - t).toBeLessThan(120);
        expect(area([0, 1, 2].map(i => net.at(i)))).toBeGreaterThan(1e6);
    });
});

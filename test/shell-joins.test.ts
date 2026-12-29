// Walls through walls, floors in doors, the lid of the top storey.
import {describe, expect, it} from 'vitest';
import type {HomeDoc} from '../src/model/types.ts';
import type {MeshData} from '../src/geom/mesh.ts';
import type {Part} from '../src/build/types.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {FACE_OVER, FACE_UNDER} from '../src/build/walls.ts';
import {isCovered} from '../src/geom/overlap.ts';
import {HouseMaker, houses} from '../dev/houses.ts';

const RIM = FACE_OVER + FACE_UNDER;
const partsOf = (doc: HomeDoc): Part[] => new HouseBuilder().build(doc).parts;
/** area of what looks along n, optionally only the triangles whose middle passes */
function area(m: MeshData, n: [number, number, number], at: (x: number, y: number, z: number) => boolean = () => true): number {
    let sum = 0;
    const p = m.positions;
    for (let i = 0; i < m.indices.length; i += 3) {
        const v = [0, 1, 2].map(k => Array.from(p.subarray(m.indices[i + k]! * 3, m.indices[i + k]! * 3 + 3))) as [number[], number[], number[]];
        const [a, b, c] = v, u = a.map((x, k) => b[k]! - x), w = a.map((x, k) => c[k]! - x);
        const x = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...x);
        const mid = [0, 1, 2].map(k => (a[k]! + b[k]! + c[k]!) / 3) as [number, number, number];
        if (l > 1e-12 && (x[0]! * n[0] + x[1]! * n[1] + x[2]! * n[2]) / l > 0.99 && at(...mid)) sum += l / 2;
    }
    return sum;
}
const UP: [number, number, number] = [0, 1, 0];
const tops = (parts: Part[]) => parts.filter(p => p.role === 'wall-top').reduce((s, p) => s + area(p.mesh, UP), 0);

describe('walls through walls', () => {
    it('a cross has one top, and the thinner wall ends at the faces of the other', () => {
        const m = new HouseMaker();
        const a = m.wall(m.ground, 0, 0, 4, 0, 0.3), b = m.wall(m.ground, 2, -2, 2, 2, 0.1);
        const parts = partsOf(m.done()), of = (id: string, n: string) => parts.find(p => p.key === `wall:${id}:${n}`)!.mesh;
        expect(tops(parts)).toBeCloseTo(4 * 0.3 + 4 * 0.1 - 0.3 * 0.1, 6);
        expect(area(of(a.id, 'left'), [0, 0, -1])).toBeCloseTo(4 * (2.5 + 0.25 + RIM), 3);
        expect(area(of(b.id, 'left'), [1, 0, 0])).toBeCloseTo(3.7 * (2.5 + 0.25 + RIM), 3);
        // both cut ends look into the wall that goes through
        expect(area(of(b.id, 'ends'), [0, 0, 1], (_x, _y, z) => Math.abs(z + 0.15) < 1e-6)).toBeGreaterThan(0.2);
        expect(area(of(b.id, 'ends'), [0, 0, -1], (_x, _y, z) => Math.abs(z - 0.15) < 1e-6)).toBeGreaterThan(0.2);
    });
    it('the higher wall stays whole, whatever its thickness', () => {
        const m = new HouseMaker();
        const low = m.wall(m.ground, 0, 0, 4, 0, 0.3, {height: 1}), high = m.wall(m.ground, 2, -2, 2, 2, 0.1);
        const parts = partsOf(m.done()), top = (id: string) => area(parts.find(p => p.key === `wall:${id}:top`)!.mesh, UP);
        expect(top(high.id)).toBeCloseTo(0.4, 6);
        expect(top(low.id)).toBeCloseTo(1.2 - 0.03, 6);
    });
    it('of walls on the same line only one is there', () => {
        const m = new HouseMaker();
        m.wall(m.ground, 0, 0, 4, 0, 0.3);
        m.wall(m.ground, 2, 0, 6, 0, 0.3);
        m.wall(m.ground, 0, 3, 4, 3, 0.2);
        m.wall(m.ground, 0, 3, 4, 3, 0.2);
        const parts = partsOf(m.done());
        expect(tops(parts)).toBeCloseTo(6 * 0.3 + 4 * 0.2, 5);
        const faces = parts.filter(p => p.role === 'wall').reduce((s, p) => s + area(p.mesh, [0, 0, -1]), 0);
        expect(faces / (2.5 + 0.25 + RIM)).toBeCloseTo(10, 2);
    });
    it('ordinary corners and T joints are left alone', () => {
        for (const h of ['hip', 'flat', 'gable']) {
            const doc = houses[h]!(), builder = new HouseBuilder(), parts = builder.build(doc).parts;
            expect(parts.filter(p => p.key.startsWith('wall:') && p.role === 'wall-top').length).toBe(Object.keys(doc.walls).length);
        }
    });
});

describe('floors in doors', () => {
    const doc = houses['thresholds']!(), parts = partsOf(doc);
    it('the floors of both rooms meet under the leaf and fill the door', () => {
        // the partition lies at x = 3.88…4.12; the door opens to its left (x > 4), the passage has no leaf
        const shares = (z0: number, z1: number) => parts.filter(p => p.role === 'floor')
            .map(p => area(p.mesh, UP, (x, _y, z) => x > 3.88 && x < 4.12 && z > z0 && z < z1)).filter(q => q > 1e-6).toSorted((q, r) => q - r);
        const door = shares(1, 2), passage = shares(4.4, 6);
        expect(door).toEqual([expect.closeTo(0.885 * 0.006, 5), expect.closeTo(0.885 * 0.234, 5)]);
        expect(passage).toEqual([expect.closeTo(1.4 * 0.12, 5), expect.closeTo(1.4 * 0.12, 5)]);
    });
    it('no wall paint lies under them; outside a front door it still does', () => {
        const low = (p: Part) => area(p.mesh, UP, (_x, y) => Math.abs(y) < 1e-4);
        const walls = Object.values(doc.walls);
        for (const w of walls.filter(q => q.thickness === 0.24)) {
            for (const n of ['left', 'right']) expect(low(parts.find(p => p.key === `wall:${w.id}:${n}`)!)).toBeCloseTo(0, 9);
        }
        const front = walls[0]!;
        expect(low(parts.find(p => p.key === `wall:${front.id}:left`)!)).toBeGreaterThan(0.05);
        expect(low(parts.find(p => p.key === `wall:${front.id}:right`)!)).toBeCloseTo(0, 9);
    });
});

describe('the lid', () => {
    const lid = (doc: HomeDoc) => partsOf(doc).filter(p => p.key.startsWith('lid:'));
    it('lies on the top storey when nothing else does', () => {
        const parts = lid(houses['flat']!());
        expect(parts.map(p => p.role)).toEqual(['ceiling', 'ceiling']);
        expect(area(parts[0]!.mesh, UP)).toBeCloseTo(9.365 * 7.365, 4);
        expect(area(parts[1]!.mesh, [0, 0, -1])).toBeCloseTo(9.365 * 0.25, 4);
        expect(parts[0]!.mesh.positions[1]).toBeCloseTo(5.5, 6);
    });
    it('not under a roof', () => {
        for (const h of ['hip', 'gable']) expect(lid(houses[h]!())).toEqual([]);
    });
    it('beside a smaller storey it covers the rest, with no edge against that storey', () => {
        const m = new HouseMaker(), up = m.level('Obergeschoss');
        m.loop(m.ground, [[0, 0], [9, 0], [9, 7], [0, 7]]);
        m.loop(up, [[0, 0], [4, 0], [4, 7], [0, 7]]);
        const parts = lid(m.done()).filter(p => p.levelId === m.ground);
        expect(area(parts[0]!.mesh, UP)).toBeCloseTo((9.365 - 4.365) * 7.365, 4);
        expect(area(parts[1]!.mesh, [-1, 0, 0])).toBeCloseTo(0, 6);
        expect(area(parts[1]!.mesh, [1, 0, 0])).toBeCloseTo(7.365 * 0.25, 4);
    });
});

describe('a storey over a cellar', () => {
    const house = () => {
        const m = new HouseMaker(), up = m.level('Erdgeschoss');
        const cellar = m.loop(m.ground, [[0, 0], [5, 0], [5, 7], [0, 7]]), ground = m.loop(up, [[0, 0], [9, 0], [9, 7], [0, 7]]);
        // the cellar at −2.75, the ground floor at 0, the lawn 90 cm lower
        for (const l of m.doc.levels) l.elevation -= 2.75;
        m.doc.site = {...m.doc.site, groundElevation: -0.9};
        return {doc: m.done(), cellar, ground};
    };
    it('its walls cover the slab where the cellar is and stand in the ground where it is not', () => {
        const {doc, ground} = house(), parts = partsOf(doc), h = 2.5 + RIM;
        // the north wall: 5 m + half a wall over the cellar, the rest beside it
        const face = parts.find(p => p.key === `wall:${ground[0]!.id}:left`)!.mesh;
        expect(area(face, [0, 0, -1])).toBeCloseTo(5.365 * (h + 0.25) + 4 * (h + 1), 3);
        expect(area(face, [0, 0, -1], (x, y) => x < 5 && y < -0.26)).toBeCloseTo(0, 6);
    });
    it('no face of the ground floor lies on one of the cellar', () => {
        const {doc, ground, cellar} = house(), parts = partsOf(doc);
        const ys = (id: string) => Array.from(parts.find(p => p.key === `wall:${id}:left`)!.mesh.positions).filter((_, i) => i % 3 === 1);
        expect(Math.min(...ys(ground[3]!.id))).toBeCloseTo(-0.25 - FACE_UNDER, 6);
        expect(Math.max(...ys(cellar[3]!.id))).toBeCloseTo(-0.25 + FACE_OVER, 6);
    });
});

describe('openings in doubled walls', () => {
    const doubled = (d: number, reverse = false) => {
        const m = new HouseMaker();
        const thick = m.wall(m.ground, 0, 0, 6, 0, 0.3), thin = reverse ? m.wall(m.ground, 5, d, 1, d, 0.2) : m.wall(m.ground, 1, d, 5, d, 0.2);
        const o = m.opening(thin, 'window', reverse ? 2.5 : 1.5, {width: 1, height: 1, sill: 0.8});
        return {doc: m.done(), thick, thin, o};
    };
    it('a window in the thinner wall goes on through the thicker one', () => {
        for (const reverse of [false, true]) for (const d of [0, 0.04, 0.12]) {
            const {doc, thick} = doubled(d, reverse), faces = partsOf(doc).filter(p => p.role === 'wall');
            // the window is 2 … 3 along x, whichever way its wall runs
            const inHole = (x: number, y: number) => x > 2 && x < 3 && y > 0.8 && y < 1.8;
            for (const n of [[0, 0, 1], [0, 0, -1]] as [number, number, number][]) for (const p of faces) expect(area(p.mesh, n, inHole)).toBeCloseTo(0, 6);
            expect(area(faces.find(p => p.key === `wall:${thick.id}:left`)!.mesh, [0, 0, -1])).toBeCloseTo(6 * (2.75 + RIM) - 1, 3);
        }
    });
    it('the reveal is there once, from the outer to the outer face', () => {
        for (const reverse of [false, true]) for (const d of [0, 0.04, 0.12, -0.12]) {
            const {doc} = doubled(d, reverse), faces = partsOf(doc).filter(p => p.role === 'wall');
            const deep = Math.max(0.15, d + 0.1) - Math.min(-0.15, d - 0.1);
            const sum = faces.reduce((s, p) => s + area(p.mesh, [1, 0, 0], x => Math.abs(x - 2) < 1e-6), 0);
            expect(sum).toBeCloseTo(deep, 5);
        }
    });
    it('a wall that runs across a door is reported', () => {
        const m = new HouseMaker(), a = m.wall(m.ground, 0, 0, 4, 0, 0.2), free = m.opening(a, 'door', 0.8), blocked = m.opening(a, 'door', 2.6);
        m.wall(m.ground, 2.6, -2, 2.6, 2, 0.115);
        const doc = m.done();
        expect([free, blocked].map(o => isCovered(doc, o))).toEqual([false, true]);
    });
});

describe('openings higher than their wall', () => {
    const model = (sill: number, height: number, type: 'window' | 'window-round' = 'window', roof = false) => {
        const m = new HouseMaker(), ws = m.loop(m.ground, [[0, 0], [9, 0], [9, 7], [0, 7]]);
        const o = m.opening(ws[1]!, type, 3.5, {width: 1, height, sill});
        if (roof) m.roof(m.ground, [[0, 0], [9, 0], [9, 7], [0, 7]], 0.1825, 2.5, [{type: 'slope', pitch: 45}, {type: 'gable', pitch: 0}, {type: 'slope', pitch: 45}, {type: 'gable', pitch: 0}]);
        const doc = m.done(), before = JSON.stringify(doc), built = new HouseBuilder().build(doc);
        expect(JSON.stringify(doc)).toBe(before);
        const ys = built.parts.filter(p => p.ref.id === o.id && !p.node).flatMap(p => Array.from(p.mesh.positions).filter((_, i) => i % 3 === 1));
        return {fit: built.fitted.get(o.id), top: Math.max(...ys), parts: ys.length};
    };
    it('under the gable they stand as given', () => {
        expect(model(2.6, 1, 'window', true).fit).toBeUndefined();
        expect(model(1, 1).fit).toBeUndefined();
        // up to the very top is allowed
        expect(model(1.5, 1).fit).toBeUndefined();
    });
    it('without the roof they end below the wall\'s top or are not shown', () => {
        const cut = model(1.6, 1.3);
        expect(cut.fit!.height).toBeCloseTo(2.5 - 0.05 - 1.6, 9);
        expect(cut.top).toBeLessThan(2.5);
        expect(model(2.6, 1).fit).toBeNull();
        expect(model(2.2, 1, 'window-round').fit).toBeNull();
        expect(model(2.6, 1).parts).toBe(0);
    });
    it('a round one may stand under slopes that its box would pierce', () => {
        const ridge = 2.5 + 3.6825;
        // its box ends 60 cm under the ridge, where the gable is 1.2 m wide less the roof
        expect(model(ridge - 1.75, 1, 'window-round', true).fit).toBeUndefined();
        expect(model(ridge - 1.4, 1, 'window', true).fit).toBeDefined();
    });
    it('no window of the test houses is touched', () => {
        for (const h in houses) expect([h, ...new HouseBuilder().build(houses[h]!()).fitted.keys()]).toEqual([h]);
    });
});

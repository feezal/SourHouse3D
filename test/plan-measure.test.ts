// The dimension chains typed: one number changes, its neighbours stay, the house goes along.
import {describe, expect, it} from 'vitest';
import {produce} from 'immer';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {rotate} from '../src/geom/vec.ts';
import {setSpan} from '../src/model/commands/index.ts';
import type {HomeDoc} from '../src/model/types.ts';
import {chains, dimensionLine, measureOf, type PlanDimension} from '../src/plan2d/dimensions.ts';
import {planSeed} from '../e2e/plan-seed.ts';

const len = (x: PlanDimension): number => Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y);
const row = (doc: HomeDoc, x: PlanDimension): PlanDimension[] => chains(doc, 'eg').filter(y => y.key.startsWith(x.key.slice(0, x.key.lastIndexOf(':') + 1)));
const type = (doc: HomeDoc, x: PlanDimension, v: number, end: 'a' | 'b'): HomeDoc => produce(doc, d => { measureOf(d as HomeDoc, x)!.set(d as HomeDoc, v, end); reconcileRooms(d as HomeDoc, doc); });

/** an L with a step in the north, and a bay in the east */
function wing(turn = 0): HomeDoc {
    const doc = planSeed();
    for (const k of ['walls', 'openings', 'rooms', 'items', 'stairs', 'zones', 'barriers', 'dimensions', 'roofs', 'dormers', 'roofWindows'] as const) doc[k] = {};
    doc.levels.length = 1;
    const P = [[0, 0], [6, 0], [6, 3], [11, 3], [11, 9], [0, 9]].map(([x, y]) => rotate({x: x!, y: y!}, turn));
    P.forEach((p, i) => { doc.walls[`w${i}`] = {id: `w${i}`, levelId: 'eg', a: p, b: P[(i + 1) % 6]!, thickness: 0.3}; });
    doc.walls['w3']!.sagitta = 0.8;
    return produce(doc, d => reconcileRooms(d as HomeDoc, {...doc, walls: {}}));
}

describe('a number in a chain', () => {
    for (const [name, make] of [['house', planSeed], ['wing', wing], ['wing askew', () => wing(20)]] as const) for (const by of [0.25, -0.13]) {
        it(`changes alone, at either end (${name}, ${by})`, () => {
            const doc = make();
            let tried = 0;
            for (const x of chains(doc, 'eg')) {
                const m = measureOf(doc, x);
                expect(m, x.key).not.toBeNull();
                if (len(x) + by < 0.3) continue;
                for (const end of m!.ends) {
                    const after = row(type(doc, x, len(x) + by, end), x), before = row(doc, x);
                    expect(after.length, x.key).toBe(before.length);
                    after.forEach((y, i) => expect(len(y), `${x.key} ${end}: ${y.key}`).toBeCloseTo(len(before[i]!) + (y.key === x.key ? by : 0), 3));
                    tried++;
                }
            }
            expect(tried).toBeGreaterThan(8);
        });
    }
    it('takes along what lies beyond: partitions, windows on both sides, furniture, the roof, the storey above', () => {
        const doc = planSeed(), pier = chains(doc, 'eg').find(x => x.key.startsWith('chain:n:1') && x.span!.jambs.b.includes('win-office'))!;
        const d = type(doc, pier, len(pier) + 0.5, 'b');
        expect(d.walls['hall-w']!.a.x).toBeCloseTo(4.5, 4);
        expect(d.walls['e']!.a.x).toBeCloseTo(doc.walls['e']!.a.x + 0.5, 4);
        expect(d.walls['oe']!.a.x).toBeCloseTo(doc.walls['oe']!.a.x + 0.5, 4);
        expect(d.items['table']!.x).toBeCloseTo(8.5, 4);
        expect(d.items['washer']!.x).toBeCloseTo(9.8, 4);
        expect(d.items['desk']!.x).toBeCloseTo(doc.items['desk']!.x + (doc.items['desk']!.x > pier.b.x ? 0.5 : 0), 4);
        // what stands in the garden stays
        expect(d.items['tree']!.x).toBe(12.4);
        expect(d.items['car']!.x).toBe(-2);
        expect(Math.max(...d.roofs['roof']!.footprint.map(p => p.x))).toBeCloseTo(10.5, 4);
    });
    it('stops where the door meets the partition, all together', () => {
        const doc = planSeed(), pier = chains(doc, 'eg').find(x => x.key.startsWith('chain:n:1') && x.span!.jambs.b.includes('front'))!;
        const d = produce(doc, q => { setSpan(q as HomeDoc, pier.span!, 0, 'b'); });
        const door = d.openings['front']!, left = d.walls['n']!.a.x + door.pos - door.width / 2;
        expect(left).toBeCloseTo(4 + 0.0575, 3);
        const by = doc.openings['front']!.pos - door.pos;
        expect(d.walls['e']!.a.x).toBeCloseTo(doc.walls['e']!.a.x - by, 3);
    });
    it('bends a bay further out, without moving the walls', () => {
        const doc = wing(), bay = chains(doc, 'eg').find(x => x.span?.bow)!;
        expect(len(bay)).toBeCloseTo(0.8, 3);
        const d = type(doc, bay, 1.2, measureOf(doc, bay)!.ends[0]!);
        expect(d.walls['w3']!.a).toEqual(doc.walls['w3']!.a);
        expect(Math.abs(d.walls['w3']!.sagitta!)).toBeCloseTo(0.8 + 1.2 - len(bay), 3);
    });
});

describe('a drawn measure', () => {
    it('moves the wall it hangs on', () => {
        const doc = planSeed(), m = measureOf(doc, dimensionLine(doc.dimensions['dim']!))!;
        expect(m.refs('b')).toEqual([{kind: 'wall', id: 'kitchen'}]);
        const d = produce(doc, q => { m.set(q as HomeDoc, 5.5, 'b'); }), x = d.dimensions['dim']!;
        expect(x.b.x - x.a.x).toBeCloseTo(5.5, 4);
        expect(x.a.x).toBe(doc.dimensions['dim']!.a.x);
        expect(d.walls['kitchen']!.a.x).toBeCloseTo(6.4 + 5.5 - (6.4 - 0.0575 - 0.365), 4);
    });
    it('is only a number in the open', () => {
        const doc = planSeed();
        doc.dimensions['dim']!.b = {x: 5, y: 4.5};
        expect(measureOf(doc, dimensionLine(doc.dimensions['dim']!))).toBeNull();
    });
});

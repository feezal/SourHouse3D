import {describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {bodyField, cabinField} from '../src/catalog/cars/body.ts';
import {cut, inside, outlineOf} from '../src/catalog/cars/cut.ts';
import {largeSuv} from '../src/catalog/cars/data/large-suv.ts';
import {smallHatchback} from '../src/catalog/cars/data/small-hatchback.ts';
import {sportsCoupe} from '../src/catalog/cars/data/sports-coupe.ts';
import type {Net} from '../src/catalog/cars/body.ts';
import {vehicles} from '../src/catalog/sets/vehicles.ts';
import type {ItemPart, ItemType} from '../src/catalog/types.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {measuresOf} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {bounds, checkSet} from './catalog-kit.ts';

// the budget of a car: four of them in front of a house are as much as a small house
const BUDGET = 32_000;
checkSet('cars', vehicles, {maxTriangles: BUDGET, slack: 0.012});

const cars = [smallHatchback, sportsCoupe, largeSuv];
const of = (id: string): ItemType => itemType(id)!;
const built = (t: ItemType, slot: string): ItemPart[] => t.build(t.size, {}).filter(p => p.slot === slot);

describe.each(cars.map(c => [c.id, c] as const))('%s', (id, c) => {
    const type = of(id);
    it('is as large as its data says', () => {
        expect(type.size).toEqual({w: c.mirrors, d: c.length, h: c.height});
        const skin = bounds(built(type, 'paint').map(p => p.mesh));
        // the paint reaches out to the mirrors; the body alone is what the widest place of the flank says
        expect(skin.max[0]! * 2).toBeCloseTo(c.mirrors, 2);
        const body = bodyField(c);
        let half = 0;
        for (let q = 0.3; q < c.length - 0.3; q += 0.02) for (let y = 0.3; y < 1; y += 0.02) {
            let x = 0.6;
            while (body(x, y, q) < 0) x += 0.001;
            half = Math.max(half, x);
        }
        expect(Math.abs(half * 2 - c.width)).toBeLessThan(0.02);
    });
    it('stands on its wheels, where wheelbase and track want them', () => {
        const b = bounds(built(type, 'rubber').map(p => p.mesh)), [front, rear] = c.axles, wide = Math.max(...c.axles.map(a => a.track + a.tyre.w));
        expect(b.min[1]).toBeCloseTo(0, 3);
        expect(b.max[2]).toBeCloseTo(c.length / 2 - front.q + front.tyre.r, 2);
        expect(b.min[2]).toBeCloseTo(c.length / 2 - rear.q - rear.tyre.r, 2);
        expect(b.max[0]! * 2).toBeCloseTo(wide, 2);
        expect(wide, 'no wheel stands out of the body').toBeLessThan(c.width);
    });
    it('has glass to look through, and both cars’ halves are alike', () => {
        const glass = built(type, 'glass');
        expect(glass.every(p => p.glass)).toBe(true);
        const b = bounds(glass.map(p => p.mesh));
        expect(b.min[0]).toBeCloseTo(-b.max[0]!, 5);
        expect(b.min[1]).toBeGreaterThan(c.body.deck[0]![1]);
    });
    it('is one size: nobody stretches it', () => {
        expect(type.resize).toEqual({w: false, d: false, h: false});
        expect(type.min).toEqual(type.max);
    });
    it('shows its mirrors and its open doors in the plan', () => {
        const s = type.symbol!(type.size, {}), xs = (style: string) => s.filter(p => p.style === style).flatMap(p => [...p.d.matchAll(/[ML](-?[\d.]+) /g)].map(m => Number(m[1])));
        expect(Math.max(...xs('body')) * 2).toBeCloseTo(c.mirrors, 2);
        expect(s.filter(p => p.style === 'dash')).toHaveLength(2 * c.doors.length);
        expect(Math.max(...xs('dash'))).toBeGreaterThan(c.mirrors / 2 + 0.4);
    });
    it('has a cabin that rests in the body all around', () => {
        const body = bodyField(c), cabin = cabinField(c), low = c.cabin.side[0]![0] - 0.04;
        for (let q = c.axles[0].q; q < c.length - 0.3; q += 0.05) for (let x = 0; x < 1; x += 0.05) {
            if (cabin(x, low, q) < 0) expect(body(x, low, q), `${q.toFixed(2)} ${x.toFixed(2)}`).toBeLessThan(0.03);
        }
    });
    it('is plain data', () => expect(JSON.parse(JSON.stringify(c))).toEqual(c));
});

describe('cutting outlines out of a skin', () => {
    // one flat flank, 1 m by 1 m, in two triangles, looking outwards
    const flat: Net = {p: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], n: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]], t: [[0, 1, 2], [0, 2, 3]]};
    const size = (c: {p: readonly number[]}[]): number => Math.abs(c.reduce((s, a, i) => { const b = c[(i + 1) % c.length]!; return s + a.p[2]! * b.p[1]! - b.p[2]! * a.p[1]!; }, 0)) / 2;
    const areas = (regions: Parameters<typeof cut>[1]) => {
        const out: Record<string, number> = {};
        for (const p of cut(flat, regions, 1, () => true)) out[p.slot] = (out[p.slot] ?? 0) + size(p.c);
        return out;
    };
    it('keeps every bit of the surface', () => {
        const a = areas([{of: 'body', on: 'side', slot: 'glass', shape: [[0.2, 0.2], [0.8, 0.2], [0.5, 0.45], [0.8, 0.8], [0.2, 0.8]], r: 0.05}, {of: 'body', on: 'side', slot: 'gap', line: [[0, 0.1], [0.5, 0.1], [0.9, 0.9]], width: 0.01}]);
        expect(a['paint']! + a['glass']! + a['gap']!).toBeCloseTo(1, 6);
        expect(a['gap']).toBeCloseTo(0.01 * (0.5 + Math.hypot(0.4, 0.8)), 3);
    });
    it('cuts exactly along the outline, and later regions lie on earlier ones', () => {
        const a = areas([{of: 'body', on: 'side', slot: 'trim', shape: [[0.25, 0.25], [0.75, 0.25], [0.75, 0.75], [0.25, 0.75]]}, {of: 'body', on: 'side', slot: 'none', shape: [[0.5, 0.25], [1, 0.25], [1, 0.75], [0.5, 0.75]]}]);
        expect(a['trim']).toBeCloseTo(0.125, 6);
        expect(a['paint']).toBeCloseTo(1 - 0.375, 6);
    });
    it('makes a line as wide as it says', () => {
        const o = outlineOf({of: 'body', on: 'side', slot: 'gap', line: [[0, 0], [1, 0]], width: 0.02});
        expect(inside([0.5, 0.009], o)).toBe(true);
        expect(inside([0.5, 0.011], o)).toBe(false);
    });
});

describe('a car has one size', () => {
    it('whatever is typed for it, in the plan or by the assistant', () => {
        const store = new Store(emptyHome()), b = new Bench(store.doc, store.doc.levels[0]!.id, new Refs(), (d, r) => store.derive(d, r));
        const said = carryOut(b, [{op: 'item', type: 'car-large-suv', at: [3, 3], w: 2.5}]).lines.join('\n');
        expect(said).toContain('LEFT OUT');
        const i = Object.values(b.doc.items)[0]!;
        expect(i).toMatchObject(of('car-large-suv').size);
        const d = structuredClone(b.doc);
        for (const m of measuresOf(d, {kind: 'item', id: i.id}).filter(x => ['width', 'depth', 'height'].includes(x.id))) m.set(d, 1);
        expect(d.items[i.id]).toMatchObject(of('car-large-suv').size);
    });
    it('and the old car stays what it was', () => {
        const old = of('car');
        expect(old.oneSize).toBeUndefined();
        expect(old.slots.map(s => s.id)).toEqual(['paint', 'glass', 'rubber', 'rims', 'lights', 'tail', 'trim', 'plate']);
    });
});

import {beforeAll, describe, expect, it} from 'vitest';
import {itemType, loadShapes} from '../src/catalog/index.ts';
import {carTypes, cars} from '../src/catalog/cars/all.ts';
import {cardOf} from '../src/catalog/cars/car.ts';
import {bodyField, cabinField} from '../src/catalog/cars/body.ts';
import {WHEELS} from '../src/catalog/cars/card.ts';
import {cut, inside, outlineOf, part} from '../src/catalog/cars/cut.ts';
import type {Net} from '../src/catalog/cars/body.ts';
import {loadCars, vehicles} from '../src/catalog/sets/vehicles.ts';
import type {ItemPart, ItemType} from '../src/catalog/types.ts';
import {Bench, carryOut} from '../src/assistant/operations.ts';
import {Refs} from '../src/assistant/refs.ts';
import {measuresOf} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import {bounds, checkSet} from './catalog-kit.ts';

// the budget of a car: what one sees from a few metres, and four of them in front of a house still turn freely
const BUDGET = 60_000;
const shaped = carTypes();
// an open car is lower than its size says, which is the one with the hood up
checkSet('cars', shaped.filter(t => !t.params?.some(p => p.id === 'roof')), {maxTriangles: BUDGET, slack: 0.012});

const triangles = (parts: ItemPart[]): number => parts.reduce((s, p) => s + p.mesh.indices.length / 3, 0);
const built = (t: ItemType, slot: string, params = {}): ItemPart[] => t.build(t.size, params).filter(p => p.slot === slot);

describe('cars come when they are asked for', () => {
    it('the catalogue knows each by a card that says what its table says', () => {
        expect(vehicles.map(t => t.id)).toEqual(cars.map(c => c.id));
        const whole = (t: ItemType) => JSON.parse(JSON.stringify({...t, slots: t.slots, params: t.params, facts: t.facts!(t.size, {})})) as unknown;
        cars.forEach((c, i) => expect(whole(vehicles[i]!), c.id).toEqual(whole(shaped[i]!)));
        expect(new Set(cars.map(c => c.name.de)).size).toBe(cars.length);
        expect(new Set(cars.map(c => c.name.en)).size).toBe(cars.length);
    });
    it('a car is a block of its size until its shape is there, and then itself', async () => {
        const first = vehicles[0]!, block = first.build(first.size, {});
        expect(first.load).toBeTypeOf('function');
        expect(triangles(block)).toBeLessThan(2000);
        expect(bounds(block.map(p => p.mesh)).max[1]).toBeCloseTo(first.size.h, 2);
        expect(first.symbol!(first.size, {})[0]!.d).toMatch(/^M/);
        expect(await loadShapes(['car-roadster', 'sofa-3'])).toBe(true);
        const now = itemType(first.id)!;
        expect(now).not.toBe(first);
        expect(now.load).toBeUndefined();
        expect(triangles(now.build(now.size, {}))).toBeGreaterThan(20_000);
        expect(await loadShapes(['car-roadster'])).toBe(false);
    });
});

describe.each(cars.map(c => [c.id, c] as const))('%s', (id, c) => {
    const type = shaped.find(t => t.id === id)!, closed: Record<string, string> = c.open ? {roof: 'closed'} : {};
    it('is as large as its data says', () => {
        expect(type.size).toEqual({w: c.mirrors, d: c.length, h: c.height});
        const all = bounds(type.build(type.size, closed).map(p => p.mesh));
        expect(Math.abs(all.max[1]! - c.height)).toBeLessThan(0.012);
        expect(Math.abs(all.max[2]! - all.min[2]! - c.length)).toBeLessThan(0.012);
        // the paint reaches out to the mirrors; the body alone is what the widest place of the flank says
        expect(bounds(built(type, 'paint').map(p => p.mesh)).max[0]! * 2).toBeCloseTo(c.mirrors, 2);
        const body = bodyField(c);
        let half = 0;
        for (let q = 0.3; q < c.length - 0.3; q += 0.02) for (let y = 0.3; y < 1; y += 0.02) {
            let x = 0.6;
            while (body(x, y, q) < 0) x += 0.001;
            half = Math.max(half, x);
        }
        expect(Math.abs(half * 2 - c.width)).toBeLessThan(0.02);
    });
    it('stands on its wheels, where wheelbase and track want them, and they stand inside its arches', () => {
        const b = bounds(built(type, 'rubber').map(p => p.mesh)), [front, rear] = c.axles, wide = Math.max(...c.axles.map(a => a.track + a.tyre.w));
        expect(b.min[1]).toBeCloseTo(0, 3);
        expect(b.max[2]).toBeCloseTo(c.length / 2 - front.q + front.tyre.r, 2);
        expect(b.min[2]).toBeCloseTo(c.length / 2 - rear.q - rear.tyre.r, 2);
        expect(b.max[0]! * 2).toBeCloseTo(wide, 2);
        const body = bodyField(c);
        for (const a of c.axles) {
            // where the arch turns down towards the doors: right over the wheel a low car's wing is rounding off already, and
            // towards the ends the corners of the car are
            const big = a.tyre.r + c.arch.gap + 0.004, way = a === front ? 1 : -1;
            let x = 0.5;
            while (body(x, a.tyre.r + big * 0.64, a.q + way * big * 0.77) < 0) x += 0.001;
            expect(x - (a.track + a.tyre.w) / 2, `the tyre at ${a.q} is this far inside the arch`).toBeGreaterThan(0.009);
        }
    });
    it('has glass to look through, and both cars’ halves are alike', () => {
        const glass = built(type, 'glass');
        expect(glass.every(p => p.glass)).toBe(true);
        const b = bounds(glass.map(p => p.mesh));
        expect(b.min[0]).toBeCloseTo(-b.max[0]!, 5);
        expect(b.min[1]).toBeGreaterThan(c.body.deck[0]![1]);
    });
    it('has its filler flap on one side, where the data says', () => {
        const near = (side: number): number => {
            let n = 0;
            for (const p of built(type, 'gap')) for (let i = 0; i < p.mesh.positions.length; i += 3) {
                const [x, y, z] = [p.mesh.positions[i]!, p.mesh.positions[i + 1]!, p.mesh.positions[i + 2]!];
                if (x * side > 0.5 && Math.abs(y - c.filler.y) < 0.075 && Math.abs(z - c.length / 2 + c.filler.q) < 0.08 && Math.hypot(y - c.filler.y, z - c.length / 2 + c.filler.q) > 0.04) n++;
            }
            return n;
        };
        const side = c.filler.side === 'left' ? 1 : -1;
        expect(near(side)).toBeGreaterThan(20);
        expect(near(-side)).toBeLessThan(near(side) / 2);
    });
    it('comes with each kind of wheels', () => {
        expect(type.params![0]).toMatchObject({id: 'wheels', default: c.rim.design});
        const counts = WHEELS.map(w => triangles(built(type, 'rims', {wheels: w.value})));
        expect(new Set(counts).size).toBe(WHEELS.length);
        expect(triangles(type.build(type.size, {wheels: 'nonsense'}))).toBe(triangles(type.build(type.size, {wheels: c.rim.design})));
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
    it('is plain data, and names no maker', () => {
        expect(JSON.parse(JSON.stringify(c))).toEqual(c);
        expect(cardOf(c).id).toMatch(/^car-[a-z-]+$/);
    });
    if (c.open) it('is open unless its hood is closed', () => {
        const open = type.build(type.size, {}), shut = type.build(type.size, closed);
        expect(open.some(p => p.slot === 'hood')).toBe(false);
        expect(shut.some(p => p.slot === 'hood')).toBe(true);
        expect(bounds(open.map(p => p.mesh)).max[1]!).toBeLessThan(c.height - 0.02);
        expect(triangles(open)).toBeLessThanOrEqual(BUDGET);
        expect(triangles(shut)).toBeLessThanOrEqual(BUDGET);
        // the seats are seen from above: nothing of the body lies over them
        const [seat] = c.seats, over = built(type, 'paint').some(p => {
            for (let i = 0; i < p.mesh.positions.length; i += 3) if (Math.abs(p.mesh.positions[i]!) < 0.3 && p.mesh.positions[i + 1]! > seat!.y && Math.abs(p.mesh.positions[i + 2]! - c.length / 2 + seat!.q - 0.3) < 0.1) return true;
            return false;
        });
        expect(over).toBe(false);
    });
});

describe('cutting outlines out of a skin', () => {
    // one flat flank, 1 m by 1 m, in two triangles, looking outwards: clockwise seen from there, as q runs against the world's z
    const flat: Net = {p: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], n: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]], t: [[0, 2, 1], [0, 3, 2]]};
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
    it('sinks a region into the skin over a slope, under clear glass if it is a lamp, and tears nothing', () => {
        const pieces = cut(flat, [{of: 'body', on: 'side', slot: 'housing', shape: [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]], depth: 0.02, lip: 0.01, rim: 'trim', cover: true}], 1, () => true);
        const of = (slot: string) => pieces.filter(p => p.slot === slot), xs = (slot: string) => of(slot).flatMap(p => p.c.map(q => q.p[0]));
        expect(Math.max(...xs('housing'))).toBeCloseTo(0.98, 6);
        expect(Math.min(...xs('housing'))).toBeCloseTo(0.98, 6);
        expect(Math.min(...xs('trim'))).toBeCloseTo(0.98, 6);
        expect(Math.max(...xs('trim'))).toBeCloseTo(1, 6);
        expect(xs('lens').every(x => x === 1)).toBe(true);
        expect(of('lens').reduce((s, p) => s + size(p.c), 0)).toBeCloseTo(0.16, 6);
        // the slope ahead of the hollow looks outwards and back, across it
        const slope = of('trim').flatMap(p => p.c).find(q => Math.abs(q.p[0] - 0.99) < 1e-3 && q.p[2] < 0.3 && q.p[1] > 0.32 && q.p[1] < 0.72)!;
        expect(slope.n[2]).toBeGreaterThan(0.5);
        expect(slope.n[0]).toBeGreaterThan(0.2);
        // every corner of a piece is one that its neighbours have too
        const seen = new Map<string, number>();
        for (const p of pieces.filter(q => q.slot !== 'lens')) for (const q of p.c) { const k = q.p.map(v => v.toFixed(6)).join(); seen.set(k, (seen.get(k) ?? 0) + 1); }
        const edge = (k: string) => k.split(',').slice(1).some(v => Number(v) === 0 || Number(v) === 1);
        expect([...seen].filter(([k, n]) => n < 2 && !edge(k))).toEqual([]);
    });
    it('keeps a region to one side of the car, and parts pieces along any surface', () => {
        const pieces = cut(flat, [{of: 'body', on: 'side', slot: 'gap', shape: [[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]], only: 'left'}], 1, () => true);
        const area = (side: number, slot: string) => pieces.filter(p => p.side === side && p.slot === slot).reduce((s, p) => s + size(p.c), 0);
        expect(area(1, 'gap')).toBeCloseTo(0.04, 6);
        expect(area(-1, 'gap')).toBe(0);
        expect(area(-1, 'paint')).toBeCloseTo(1, 6);
        const halves = part(pieces.filter(p => p.side === -1), p => p[1] - 0.25);
        expect(halves.in.reduce((s, p) => s + size(p.c), 0)).toBeCloseTo(0.25, 6);
        expect(halves.out.reduce((s, p) => s + size(p.c), 0)).toBeCloseTo(0.75, 6);
        expect(halves.edge.reduce((s, [a, b]) => s + Math.abs(a.p[2] - b.p[2]), 0)).toBeCloseTo(1, 6);
    });
});

describe('a car has one size', () => {
    beforeAll(loadCars);
    const of = (id: string): ItemType => itemType(id)!;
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
    it('a house that had the sports car keeps it, under its id', () => {
        expect(of('car-sports-coupe').name).toEqual({de: 'Sportwagen', en: 'Sports car'});
        expect(of('car-sports-coupe').size).toEqual({w: 2.03, d: 4.44, h: 1.29});
    });
    it('and the old car stays what it was', () => {
        const old = of('car');
        expect(old.oneSize).toBeUndefined();
        expect(old.slots.map(s => s.id)).toEqual(['paint', 'glass', 'rubber', 'rims', 'lights', 'tail', 'trim', 'plate']);
    });
});

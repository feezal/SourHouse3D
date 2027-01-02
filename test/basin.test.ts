// The inside of ponds and pools against their formulas, and that no shelf crosses another however odd the pond is.
import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {basinOf, insets, SHELVES} from '../src/geom/basin.ts';
import {earthwork} from '../src/geom/earthwork.ts';
import {zoneSettings, zoneShape} from '../src/geom/outside.ts';
import {quantities} from '../src/geom/quantities.ts';
import {area, dist, nearestOnSegment, pointInPolygon} from '../src/geom/vec.ts';
import {followPools, recordAsIs, setDeckWidth, setEdging, surroundPool} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {Basin, HomeDoc, Pt, Zone} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const segmentsCross = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => { const s = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); return s(a, b, c) * s(a, b, d) < -1e-12 && s(c, d, a) * s(c, d, b) < -1e-12; };
const border = {width: 0.2, height: 0.02, finish: {material: 'gravel'}};
const wet = (kind: 'water' | 'pool', polygon: Pt[], basin: Basin): HomeDoc => { const d = structuredClone(emptyHome()); d.zones['w'] = {id: 'w', levelId: d.levels[0]!.id, kind, polygon, height: -0.06, finish: {material: 'water'}, border, basin}; return d; };
const form = (d: HomeDoc) => { const z = d.zones['w']!; return basinOf(z, zoneShape(z, zoneSettings(d, z.levelId).get('w')!))!; };
/** of a body with a square plan whose sides go in evenly: between two squares */
const frustum = (a: number, b: number, h: number): number => h / 3 * (a * a + a * b + b * b);

describe('insets', () => {
    it('are what is left at a distance, for narrow, bent and pinched outlines too, without crossings', () => {
        expect(area(insets(rect(0, 0, 6, 4), 1)[0]!)).toBeCloseTo(8, 9);
        expect(insets(rect(0, 0, 6, 1), 0.6)).toEqual([]);
        // two rooms with a neck between them fall apart
        const pinched = [{x: 0, y: 0}, {x: 4, y: 0}, {x: 4, y: 1.7}, {x: 6, y: 1.7}, {x: 6, y: 0}, {x: 10, y: 0}, {x: 10, y: 4}, {x: 6, y: 4}, {x: 6, y: 2.3}, {x: 4, y: 2.3}, {x: 4, y: 4}, {x: 0, y: 4}];
        expect(insets(pinched, 0.2)).toHaveLength(1);
        expect(insets(pinched, 0.5)).toHaveLength(2);
        const bean = Array.from({length: 48}, (_, i) => { const w = i / 48 * 2 * Math.PI, r = 2.4 + 1.1 * Math.cos(2 * w) + 0.5 * Math.sin(3 * w); return {x: Math.cos(w) * r * 1.6, y: Math.sin(w) * r}; });
        for (const ring of [pinched, pinched.toReversed(), bean, bean.toReversed()]) for (const d of [0.1, 0.35, 0.7, 1.05, 1.4]) for (const r of insets(ring, d)) {
            for (const p of r) { expect(pointInPolygon(p, ring)).toBe(true); expect(Math.min(...ring.map((a, i) => nearestOnSegment(p, a, ring[(i + 1) % ring.length]!).d))).toBeGreaterThan(d - 1e-5); }
            for (let i = 0; i < r.length; i++) for (let k = i + 2; k < r.length; k++) if (i || k < r.length - 1) expect(segmentsCross(r[i]!, r[i + 1]!, r[k]!, r[(k + 1) % r.length]!)).toBe(false);
        }
    });
});
describe('a pond', () => {
    it('holds what its shelves and banks hold, to the litre', () => {
        // 6 m clear, a shelf 15 cm deep and 50 cm wide, then down to 90 cm
        const f = form(wet('water', rect(0, 0, 6.2, 6.2), {shelves: [{width: 0.5, depth: 0.15}, {width: 1, depth: 0.9}]}));
        const a = 6, b = a - 2 * 0.105, c = b - 1, e = c - 2 * 0.525;
        expect(f.left).toEqual([]);
        expect(f.area).toBeCloseTo(36, 6);
        expect(f.volume).toBeCloseTo(frustum(a, b, 0.15) + frustum(c, e, 0.75), 6);
        expect(f.lined).toBeCloseTo(b * b - c * c + e * e + (a * a - b * b + c * c - e * e) * Math.hypot(1, 1 / 0.7), 5);
        expect(f.deepest).toBeCloseTo(0.9, 9);
    });
    it('has a strip under the stones of its edge, and nothing twice', () => {
        const d = wet('water', rect(0, 0, 6, 6), {}), z = d.zones['w']!;
        setEdging(z, 'stones');
        const keys = new HouseBuilder().build(d).parts.filter(p => p.key.startsWith('zone:w')).map(p => p.key).toSorted();
        expect(keys).toEqual(['zone:w:basin', 'zone:w:border', 'zone:w:strip', 'zone:w:surface']);
    });
    it('leaves out a shelf there is no room for, and says so', () => {
        const f = form(wet('water', rect(0, 0, 2.8, 2.4), {}));
        expect(f.left).toEqual([2]);
        expect(f.deepest).toBeCloseTo(SHELVES[1].depth, 9);
        expect(f.area).toBeCloseTo(2.6 * 2.2, 6);
    });
});
describe('a deck round a pool', () => {
    const made = () => { const d = wet('pool', rect(0, 0, 8, 4), {depth: 1.4}), s = new Store(d); s.addReconciler(followPools); let id = ''; s.update('deck', x => { id = surroundPool(x, 'w', 'deck')!; }); return {s, id, deck: () => s.doc.zones[id]}; };
    const box = (z: Zone) => { const xs = z.polygon.map(p => p.x), ys = z.polygon.map(p => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(v => Math.round(v * 1e3) / 1e3); };
    it('lies under the pool, level with its border, and goes along when that is pulled, moved or taken away', () => {
        const {s, id, deck} = made();
        expect(Object.keys(s.doc.zones)).toEqual([id, 'w']);
        expect(box(deck()!)).toEqual([-1.6, -1.6, 9.6, 5.6]);
        expect(deck()!.height).toBeCloseTo(0.02, 6);
        s.update('wide', d => setDeckWidth(d, id, 1, 3));
        expect(box(deck()!)).toEqual([-1.6, -1.6, 11.1, 5.6]);
        s.update('pull', d => { d.zones['w']!.polygon = rect(1, 0, 9, 5); });
        expect(box(deck()!)).toEqual([-0.6, -1.6, 13.1, 6.6]);
        s.update('gone', d => { delete d.zones['w']; });
        expect(deck()!.around).toBeUndefined();
        expect(box(deck()!)).toEqual([-0.6, -1.6, 13.1, 6.6]);
    });
    it('pulled at one side has another width there, and bent out of shape it is an area of its own', () => {
        const {s, id, deck} = made();
        s.update('pull', d => { d.zones[id]!.polygon[1]!.x = 12; d.zones[id]!.polygon[2]!.x = 12; });
        expect(deck()!.around!.widths).toEqual([1.5, 3.9, 1.5, 1.5]);
        s.update('bend', d => { d.zones[id]!.polygon[1]!.x = 13; });
        expect(deck()!.around).toBeUndefined();
    });
});
describe('a pool', () => {
    it('goes deeper to one end, and steps and a bench take water away', () => {
        const plain = form(wet('pool', rect(0, 0, 8.2, 4.2), {depth: 1.2, deep: 1.8}));
        expect(plain.volume).toBeCloseTo(8 * 4 * 1.5, 6);
        expect(plain.lined).toBeCloseTo(4 * Math.hypot(8, 0.6) + 2 * 8 * 1.5 + 4 * 1.2 + 4 * 1.8, 5);
        const level = form(wet('pool', rect(0, 0, 8.2, 4.2), {depth: 1.4, entry: 'full'}));
        // four steps of 30 cm, 28 cm down each
        expect(level.steps).toBe(4);
        expect(level.volume).toBeCloseTo(8 * 4 * 1.4 - 4 * 0.3 * 0.28 * (4 + 3 + 2 + 1), 6);
        expect(level.risers.reduce((m, r) => m + dist(r.p, r.q) * (r.lo[0] - r.hi[0]), 0)).toBeCloseTo(4 * 1.12, 6);
        const bench = form(wet('pool', rect(0, 0, 8.2, 4.2), {depth: 1.4, bench: true}));
        expect(bench.volume).toBeCloseTo(8 * 4 * 1.4 - 8 * 0.45 * 0.95, 6);
        for (const entry of ['corner', 'roman', 'ladder'] as const) { const f = form(wet('pool', rect(0, 0, 8.2, 4.2), {depth: 1.4, entry})); expect(f.area).toBeCloseTo(32, 5); expect(!!f.ladder).toBe(entry === 'ladder'); expect(f.steps).toBe(entry === 'ladder' ? 0 : 4); expect(f.volume).toBeLessThan(32 * 1.4 + 1e-9); }
    });
    it('is counted, and dug out, by what it is', () => {
        const d = wet('pool', rect(0, 0, 8.2, 4.2), {depth: 1.2, deep: 1.8}), {basin, ...z} = d.zones['w']!;
        delete d.zones['w'];
        recordAsIs(d, structuredClone(d), 1);
        d.zones['w'] = {...z, basin: basin!} as Zone;
        const e = earthwork(d)!, rows = quantities(d, {earth: e}).rows.filter(r => r.group === 'water');
        expect(rows.find(r => r.unit === 'm³')!.amount).toBeCloseTo(48, 4);
        // from the lawn to the floor: the 6 cm over the water as well
        expect(e.cut + e.topsoilCut).toBeCloseTo(48 + 32 * 0.06, 0);
        const parts = new HouseBuilder().build(d).parts.filter(p => p.key.startsWith('zone:w'));
        expect(parts.map(p => p.key).toSorted()).toEqual(['zone:w:basin', 'zone:w:border', 'zone:w:surface']);
    });
});

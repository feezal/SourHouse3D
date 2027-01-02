import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {BARRIER_STYLES, barrierGaps, posts} from '../src/build/barriers.ts';
import {groundHoles, offsetRing, outlineEdges, standingHeight, zoneSettings, zoneShape, ZONE_DEFAULTS} from '../src/geom/outside.ts';
import {trianglesArea} from '../src/geom/region.ts';
import {area} from '../src/geom/vec.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import type {Barrier, HomeDoc, Pt, Zone, ZoneKind} from '../src/model/types.ts';
import type {Part} from '../src/build/types.ts';

const rect = (x: number, y: number, w: number, d: number): Pt[] => [{x, y}, {x: x + w, y}, {x: x + w, y: y + d}, {x, y: y + d}];
function zone(doc: HomeDoc, id: string, kind: ZoneKind, polygon: Pt[], more: Partial<Zone> = {}): Zone {
    return doc.zones[id] = {id, levelId: doc.levels[0]!.id, kind, polygon, finish: ZONE_DEFAULTS[kind].finish, height: 0, ...more};
}
function house(doc: HomeDoc, level = 0): void {
    const c = rect(0, 0, 8, 6);
    c.forEach((a, i) => { const id = `w${level}${i}`; doc.walls[id] = {id, levelId: doc.levels[level]!.id, a, b: c[(i + 1) % 4]!, thickness: 0.3} as HomeDoc['walls'][string]; });
}
const shape = (doc: HomeDoc, id: string) => zoneShape(doc.zones[id]!, zoneSettings(doc, doc.zones[id]!.levelId).get(id)!);
const areaOf = (doc: HomeDoc, id: string): number => trianglesArea(shape(doc, id).surface);
const heights = (p: Part): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < p.mesh.positions.length; i += 3) { lo = Math.min(lo, p.mesh.positions[i]!); hi = Math.max(hi, p.mesh.positions[i]!); }
    return [lo, hi];
};

describe('zones', () => {
    it('give way to the house and to the zones on top', () => {
        const doc = emptyHome();
        house(doc);
        zone(doc, 'a', 'lawn', rect(-4, -4, 16, 14));
        zone(doc, 'b', 'paving', rect(8, 0, 3, 3));
        // the outline of the house is 8.3 × 6.3, the paving starts in the middle of the wall
        expect(areaOf(doc, 'a')).toBeCloseTo(16 * 14 - 8.3 * 6.3 - 2.85 * 3, 4);
        expect(areaOf(doc, 'b')).toBeCloseTo(2.85 * 3, 4);
    });
    it('lie on the ground outside, and on the floor of upper levels', () => {
        const doc = emptyHome();
        doc.levels.push(newLevel('OG', 2.75));
        house(doc, 1);
        const up = doc.levels[1]!.id;
        zone(doc, 'a', 'paving', rect(20, 0, 2, 2), {height: 0.05});
        zone(doc, 'b', 'deck', rect(1, 1, 4, 4), {height: 0.05, levelId: up});
        expect(shape(doc, 'a').top).toBeCloseTo(doc.site.groundElevation + 0.05);
        // a roof terrace with walls around it keeps its zone
        expect(shape(doc, 'b').top).toBeCloseTo(2.8);
        expect(areaOf(doc, 'b')).toBeCloseTo(16);
    });
    it('are divided into surface and border', () => {
        const doc = emptyHome();
        zone(doc, 'a', 'gravel', rect(0, 0, 4, 3), {border: {width: 0.2, height: 0.05, finish: {material: 'concrete'}}});
        const s = shape(doc, 'a');
        expect(trianglesArea(s.surface)).toBeCloseTo(3.8 * 2.8);
        expect(trianglesArea(s.rim!)).toBeCloseTo(4.2 * 3.2 - 3.8 * 2.8);
        expect(outlineEdges(s.surface).reduce((l, [a, b]) => l + Math.hypot(a.x - b.x, a.y - b.y), 0)).toBeCloseTo(13.2);
    });
    it('dig the ground away for water only, and tell what one stands on', () => {
        const doc = emptyHome();
        house(doc);
        zone(doc, 'a', 'lawn', rect(-9, 0, 3, 3));
        zone(doc, 'p', 'pool', rect(10, 0, 3, 6), {height: -0.1});
        zone(doc, 'd', 'deck', rect(0, 8, 3, 3), {height: 0.15});
        expect(groundHoles(doc)).toEqual([doc.zones.p!.polygon]);
        const at = (x: number, y: number): number => standingHeight(doc, doc.levels[0]!.id, {x, y});
        expect(at(4, 3)).toBe(0);
        expect(at(-20, 0)).toBeCloseTo(-0.15);
        expect(at(1, 9)).toBeCloseTo(0);
        expect(at(11, 2)).toBeCloseTo(-0.25);
    });
    it('on an upper storey one stands on what lies below: the lower storey, the terrace, the ground', () => {
        const doc = emptyHome(), up = newLevel('up', 2.8);
        doc.levels.push(up);
        const at = (x: number, y: number): number => standingHeight(doc, up.id, {x, y}) + up.elevation;
        expect(standingHeight({...emptyHome(), levels: doc.levels}, up.id, {x: 20, y: 3}), 'no house yet').toBe(0);
        house(doc);
        zone(doc, 'd', 'deck', rect(0, 8, 3, 3), {height: 0.15});
        expect(at(4, 3), 'flat roof of the lower storey').toBe(up.elevation);
        expect(at(20, 3)).toBeCloseTo(-0.15);
        expect(at(1, 9)).toBeCloseTo(0);
        zone(doc, 'balcony', 'deck', rect(8, 0, 2, 3), {levelId: up.id, height: 0.02});
        expect(at(9, 1)).toBeCloseTo(up.elevation + 0.02);
    });
    it('beds and meadows fill themselves, stay in their area and within a budget', () => {
        const doc = emptyHome();
        zone(doc, 'small', 'flowerbed', rect(0, 0, 4, 1.5));
        zone(doc, 'huge', 'flowerbed', rect(0, 10, 60, 50));
        zone(doc, 'meadow', 'meadow', rect(100, 0, 80, 80));
        const parts = new HouseBuilder().build(doc).parts, of = (id: string): Part[] => parts.filter(p => p.ref.id === id && !['surface', 'border'].includes(p.ref.part!));
        for (const id of ['small', 'huge', 'meadow']) {
            const triangles = of(id).reduce((n, p) => n + p.mesh.indices.length / 3, 0);
            expect(triangles, id).toBeGreaterThan(500);
            expect(triangles, id).toBeLessThan(95_000);
            expect(of(id).every(p => p.mesh.positions.every(Number.isFinite))).toBe(true);
        }
        for (const p of of('small')) for (let i = 0; i < p.mesh.positions.length; i += 3) {
            expect(p.mesh.positions[i]!).toBeGreaterThan(-0.8);
            expect(p.mesh.positions[i]!).toBeLessThan(4.8);
        }
    });
    it('keep their parts when something far away changes', () => {
        const doc = emptyHome(), builder = new HouseBuilder();
        zone(doc, 'a', 'lawn', rect(0, 0, 3, 3));
        zone(doc, 'b', 'paving', rect(9, 9, 2, 2));
        const before = builder.build(doc).parts.filter(p => p.ref.id === 'a');
        const next = {...doc, zones: {...doc.zones, b: {...doc.zones.b!, height: 0.1}}};
        expect(builder.build(next).parts.filter(p => p.ref.id === 'a')).toEqual(before);
        expect(builder.build(next).parts.find(p => p.ref.id === 'a')).toBe(before[0]);
    });
});

describe('offsets', () => {
    it('move every side out by the same distance, whichever way round', () => {
        for (const r of [rect(0, 0, 4, 2), rect(0, 0, 4, 2).toReversed()]) {
            expect(area(offsetRing(r, 0.5))).toBeCloseTo(5 * 3);
            expect(area(offsetRing(r, -0.5))).toBeCloseTo(3 * 1);
        }
        const l: Pt[] = [{x: 0, y: 0}, {x: 4, y: 0}, {x: 4, y: 4}, {x: 2, y: 4}, {x: 2, y: 2}, {x: 0, y: 2}];
        expect(area(offsetRing(l, 0.1))).toBeCloseTo(12 + 16 * 0.1 + 4 * 0.01);
    });
});

describe('barriers', () => {
    const barrier = (kind: Barrier['kind'], style: string, points: Pt[], more: Partial<Barrier> = {}): Part[] => {
        const doc = emptyHome();
        doc.barriers.b = {id: 'b', levelId: doc.levels[0]!.id, kind, style, points, height: 1.1, elevation: 0.2, ...more};
        return new HouseBuilder().build(doc).parts.filter(p => p.ref.id === 'b');
    };
    // garden walls stand on what is beside them (test/garden-walls.test.ts)
    const every = Object.entries(BARRIER_STYLES).filter(([kind]) => kind !== 'wall').flatMap(([kind, list]) => list.map(s => [kind as Barrier['kind'], s.id] as const));
    it.each(every)('%s %s: right height, on its line', (kind, style) => {
        const parts = barrier(kind, style, [{x: 1, y: 2}, {x: 6, y: 2}, {x: 6, y: 5}]);
        expect(parts.length).toBeGreaterThan(0);
        const lo = Math.min(...parts.map(p => heights(p)[0])), hi = Math.max(...parts.map(p => heights(p)[1]));
        expect(hi).toBeGreaterThan(1.3 - 0.06);
        expect(hi).toBeLessThan(kind === 'hedge' ? 1.55 : 1.34);
        expect(lo).toBeLessThan(0.24);
        const slack = kind === 'hedge' ? 0.65 : kind === 'fence' ? 0.16 : 0.06;
        for (const p of parts) for (let i = 0; i < p.mesh.positions.length; i += 3) {
            const x = p.mesh.positions[i]!, z = p.mesh.positions[i + 2]!;
            const off = Math.min(Math.hypot(Math.max(0, 1 - x, x - 6), z - 2), Math.hypot(x - 6, Math.max(0, 2 - z, z - 5)));
            expect(off).toBeLessThan(slack);
        }
    });
    it('no child fits through the bars of a railing', () => {
        const [p] = barrier('railing', 'bars', [{x: 0, y: 0}, {x: 4.37, y: 0}], {elevation: 0});
        const xs = new Set<number>();
        for (let i = 0; i < p!.mesh.positions.length; i += 3) if (Math.abs(p!.mesh.positions[i + 1]! - 0.105) < 1e-3) xs.add(Math.round(p!.mesh.positions[i]! * 1e3) / 1e3);
        const sorted = [...xs].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) expect(sorted[i]! - sorted[i - 1]!).toBeLessThan(0.121);
    });
    /** the clear gaps along x at a height, read from the mesh */
    const gapsAt = (p: Part, y: number): number[] => {
        const {positions: v, indices} = p.mesh, spans: [number, number][] = [];
        for (let i = 0; i < indices.length; i += 3) {
            const c = [0, 1, 2].map(k => indices[i + k]! * 3), ys = c.map(k => v[k + 1]!), xs = c.map(k => v[k]!);
            if (Math.min(...ys) < y && Math.max(...ys) > y) spans.push([Math.min(...xs), Math.max(...xs)]);
        }
        const out: number[] = [];
        let end = Infinity;
        for (const [a, b] of spans.toSorted((q, r) => q[0] - r[0])) {
            if (a > end + 1e-4) out.push(a - end);
            end = end === Infinity ? b : Math.max(end, b);
        }
        return out;
    };
    it.each([0.03, 0.08, 0.1, 0.12, 0.25])('bars stand evenly and never further apart than %s', gap => {
        for (const length of [0.9, 1.5, 3.6, 4.37]) {
            const more = {elevation: 0, barGap: gap}, points = [{x: 0, y: 0}, {x: length, y: 0}], [p] = barrier('railing', 'bars', points, more);
            const gaps = gapsAt(p!, 0.5), told = barrierGaps({kind: 'railing', style: 'bars', points, height: 1.1, ...more} as Barrier)!;
            expect(Math.max(...gaps)).toBeLessThan(gap + 1e-4);
            expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1e-4);
            expect([told[0], told[1]].map(v => Math.abs(v - gaps[0]!) < 1e-4)).toEqual([true, true]);
            // no more bars than it takes: with one less in each field the gap would be too wide
            const fields = posts(length, 1.5).length - 1, bars = (gaps.length + 1 - (fields + 1)) / fields, room = length / fields - 0.04;
            expect((room - (bars - 1) * 0.012) / bars).toBeGreaterThan(gap);
        }
    });
    it('without a wish a railing is what it was, and says how wide its gaps are', () => {
        const points = [{x: 0, y: 0}, {x: 3.6, y: 0}], gaps = gapsAt(barrier('railing', 'bars', points, {elevation: 0})[0]!, 0.5), told = barrierGaps({kind: 'railing', points, height: 1.1} as Barrier)!;
        expect(gaps).toHaveLength(3 * 10);
        expect(Math.max(...gaps)).toBeCloseTo(told[1], 4);
        expect(told[1]).toBeLessThan(0.12);
    });
    it('the gap holds for horizontal rails and pickets, and for nothing else', () => {
        const points = [{x: 0, y: 0}, {x: 4, y: 0}];
        const told = (kind: Barrier['kind'], style: string) => barrierGaps({kind, style, points, height: 1, elevation: 0, barGap: 0.06} as Barrier);
        expect(told('railing', 'rails')![1]).toBeLessThanOrEqual(0.06 + 1e-6);
        expect(Math.max(...gapsAt(barrier('fence', 'pickets', points, {elevation: 0, barGap: 0.03})[0]!, 0.6))).toBeLessThan(0.0301);
        for (const [kind, style] of [['railing', 'glazed'], ['fence', 'mesh'], ['hedge', 'cut'], ['glass', 'clamps']] as const) expect(told(kind, style)).toBeNull();
    });
    it('a gap of nothing does not make bars without end', () => {
        expect(barrier('railing', 'bars', [{x: 0, y: 0}, {x: 3, y: 0}], {barGap: 1e-6})[0]!.mesh.indices.length / 36).toBeLessThan(110);
    });
    it('puts posts at both ends and no further apart than allowed', () => {
        expect(posts(3.6, 1.8)).toEqual([0, 1.8, 3.6]);
        expect(posts(3.7, 1.8)).toHaveLength(4);
        expect(posts(0.2, 1.8)).toEqual([0, 0.2]);
    });
});

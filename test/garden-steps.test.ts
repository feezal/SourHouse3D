// Steps in the garden: they meet the ground at both ends to a tenth of a millimetre, whatever happens to it, and the walls and steps of a terrace
// go along with it.
import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {gardenRises} from '../src/geom/garden-steps.ts';
import {trianglesArea} from '../src/geom/region.ts';
import {zoneSettings, zoneShape} from '../src/geom/outside.ts';
import {stairLayoutOf} from '../src/geom/stairs.ts';
import {groundAt, groundHeight} from '../src/geom/terrain.ts';
import {wallProfile} from '../src/geom/wall-profile.ts';
import {parseHome} from '../src/io/project-file.ts';
import {addRectangle, addSpot, beforeEdge, gardenSteps, holdEdges, slopedPlot} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc} from '../src/model/types.ts';

const treads = {material: 'granite'};
/** a slope of 20 per cent to the south, a terrace in it, 1 m over the ground at its lower edge */
const garden = (): HomeDoc => {
    const d = structuredClone(emptyHome());
    addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8});
    for (const s of slopedPlot(d, {x: 4, y: 9}, {x: 4, y: 29}, 4)) addSpot(d, s.at, s.z);
    d.zones['t'] = {id: 't', levelId: d.levels[0]!.id, kind: 'paving', polygon: [{x: 1, y: 11}, {x: 7, y: 11}, {x: 7, y: 15}, {x: 1, y: 15}], height: -0.4, finish: {material: 'paving-slabs'}, lie: 'level'};
    return d;
};
const top = (d: HomeDoc): number => d.site.groundElevation + d.zones['t']!.height;

describe('garden steps', () => {
    it('number by twice the rise and the going', () => {
        // 1.5 m high, 3.3 m long: ten rises of 15 cm, nine treads of 33 to 37 cm
        expect(gardenRises(1.5, 9 * 0.33)).toBe(10);
        expect(gardenRises(0.1, 0.4)).toBe(1);
        expect(gardenRises(4, 1)).toBeGreaterThanOrEqual(20);
    });
    it('rise evenly from the ground to the terrace, and follow both', () => {
        for (const cheeks of [undefined, true as const]) {
            const d = garden(), levelId = d.levels[0]!.id, floor = d.levels[0]!.elevation;
            holdEdges(d, 't');
            d.stairs['s'] = gardenSteps(d, levelId, 's', {x: 4, y: 15}, {x: 4, y: 18}, {garden: 'block', width: 1.2, treads, ...(cheeks ? {cheeks} : {})});
            const check = (): void => {
                const l = stairLayoutOf(d, d.stairs['s']!), zs = [l.base!, ...l.steps.map(s => s.z), l.base! + l.rise];
                expect(l.base! + l.rise + floor).toBeCloseTo(top(d), 4);
                expect(l.base! + floor).toBeCloseTo(groundAt(d)!.undug({x: 4, y: 18.15}), 4);
                for (let i = 1; i < zs.length; i++) expect(zs[i]! - zs[i - 1]!).toBeCloseTo(l.facts.rise, 6);
                // the ground gives way
                for (const s of l.steps) { const c = s.polygon.reduce((m, p) => ({x: m.x + p.x / s.polygon.length, y: m.y + p.y / s.polygon.length}), {x: 0, y: 0}); expect(groundHeight(d, c)).toBeLessThan(s.z + floor); }
            };
            // drawn from above to below, they climb all the same
            expect(d.stairs['s']!.y).toBe(18);
            check();
            const was = stairLayoutOf(d, d.stairs['s']!).facts.steps;
            d.zones['t']!.height += 0.5;
            check();
            expect(stairLayoutOf(d, d.stairs['s']!).facts.steps).toBeGreaterThan(was);
        }
    });
    it('of every kind are built, and only in the garden', () => {
        for (const kind of ['block', 'slab', 'riser', 'sleeper'] as const) {
            const d = garden();
            d.stairs['s'] = gardenSteps(d, d.levels[0]!.id, 's', {x: 4, y: 18}, {x: 4, y: 15}, {garden: kind, width: 1.2, treads, cheeks: true});
            d.stairs['s'].railing = 'both';
            const parts = new HouseBuilder().build(d).parts.filter(p => p.ref.id === 's');
            expect(parts.map(p => p.ref.part)).toEqual(expect.arrayContaining(['treads', 'structure', 'railing']));
            for (const p of parts) expect([...p.mesh.positions].every(Number.isFinite)).toBe(true);
            expect(parseHome(JSON.stringify(d)).doc.stairs['s']).toEqual(d.stairs['s']);
        }
    });
    it('climb from flat ground onto a deck as well', () => {
        const d = structuredClone(emptyHome());
        addRectangle(d, d.levels[0]!.id, {x: 0, y: 0, w: 8, h: 8});
        d.zones['t'] = {id: 't', levelId: d.levels[0]!.id, kind: 'deck', polygon: [{x: 1, y: 11}, {x: 7, y: 11}, {x: 7, y: 15}, {x: 1, y: 15}], height: 0.45, finish: {material: 'decking'}};
        d.stairs['s'] = gardenSteps(d, d.levels[0]!.id, 's', {x: 4, y: 15.8}, {x: 4, y: 15}, {garden: 'slab', width: 2, treads});
        expect(stairLayoutOf(d, d.stairs['s']).rise).toBeCloseTo(0.45, 4);
        expect(groundAt(d)).toBeNull();
    });
});
describe('walls at a terrace', () => {
    it('are put at all its banks with one command, go along with its height and open for the steps', () => {
        const d = garden(), ids = holdEdges(d, 't');
        expect(ids.length).toBeGreaterThan(0);
        // wherever the earth was, the ground in front of the lower wall is as it was
        const g = groundAt(d)!;
        expect(g.height({x: 2, y: 15.6})).toBeCloseTo(g.before({x: 2, y: 15.6}), 1);
        const w = Object.values(d.barriers).find(b => b.points.some(p => p.y > 15))!, tops = (): number => Math.max(...wallProfile(d, w).flatMap(r => r.stations.map(s => s.top)));
        const was = tops();
        d.zones['t']!.height += 0.3;
        expect(tops()).toBeCloseTo(was + 0.3, 1);
        const whole = new HouseBuilder().build(d).parts.filter(p => p.ref.id === w.id).reduce((n, p) => n + p.mesh.indices.length, 0);
        d.stairs['s'] = gardenSteps(d, d.levels[0]!.id, 's', {x: 4, y: 18}, {x: 4, y: 15}, {garden: 'block', width: 1.6, treads});
        expect(new HouseBuilder().build(d).parts.filter(p => p.ref.id === w.id).reduce((n, p) => n + p.mesh.indices.length, 0)).toBeLessThan(whole);
        expect(parseHome(JSON.stringify(d)).doc.barriers).toEqual(d.barriers);
    });
    it('drawn along an edge stand before it', () => {
        const d = garden(), line = beforeEdge(d, d.levels[0]!.id, [{x: 1, y: 15}, {x: 7, y: 15}], false, 0.2);
        expect(line).toEqual([{x: 1, y: 15.2}, {x: 7, y: 15.2}]);
        expect(beforeEdge(d, d.levels[0]!.id, [{x: 7, y: 15}, {x: 1, y: 15}], false, 0.2)[0]!.y).toBeCloseTo(15.2, 6);
        expect(beforeEdge(d, d.levels[0]!.id, [{x: 1, y: 16}, {x: 7, y: 16}], false, 0.2)[0]!.y).toBe(16);
    });
    it('leave no plants of a bed under them', () => {
        const d = garden(), levelId = d.levels[0]!.id, at = {x: 4, y: 16.5}, bed = [{x: 1, y: 15.5}, {x: 7, y: 15.5}, {x: 7, y: 17.5}, {x: 1, y: 17.5}];
        d.zones['b'] = {id: 'b', levelId, kind: 'flowerbed', polygon: bed, height: 0.03, finish: {material: 'flower-bed'}};
        d.zones['p'] = {id: 'p', levelId, kind: 'paving', polygon: bed.map(p => ({x: p.x + 8, y: p.y})), height: 0.02, finish: {material: 'paving-slabs'}};
        const size = (id: string): number => trianglesArea(zoneShape(d.zones[id]!, zoneSettings(d, levelId).get(id)!).surface);
        expect(size('b')).toBeCloseTo(12, 3);
        d.stairs['s'] = gardenSteps(d, levelId, 's', {x: at.x, y: 15}, {x: at.x, y: 18}, {garden: 'block', width: 1.2, treads});
        expect(size('b')).toBeCloseTo(12 - 2 * 1.2, 3);
        expect(size('p')).toBeCloseTo(12, 3);
    });
});

// Light shafts in front of cellar windows: where there is one, how it lies, and that the views and exports know it.
import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {groundHoles} from '../src/geom/outside.ts';
import {trianglesArea} from '../src/geom/region.ts';
import {lightShafts, needsShaft, SHAFT} from '../src/geom/shafts.ts';
import {area, boundsOf} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import type {HomeDoc, Opening, OpeningType, Pt} from '../src/model/types.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {HouseMaker} from '../dev/houses.ts';

const plain = {furniture: false, roof: false, below: false, floors: false, dimensions: false, wash: () => '#fff'};
const low = {width: 0.8, height: 0.5, sill: 1.9, sashes: 1};
/** a cellar under a ground floor; `put` adds windows to the cellar's walls (north, east, south, west) */
function house(put: (add: (wall: number, pos: number, more?: Partial<Opening>, type?: OpeningType) => Opening) => void, cellar: [number, number][] = [[0, 0], [9, 0], [9, 7], [0, 7]]): HomeDoc {
    const m = new HouseMaker(), up = m.level('Erdgeschoss'), walls = m.loop(m.ground, cellar);
    m.loop(up, [[0, 0], [9, 0], [9, 7], [0, 7]]);
    for (const l of m.doc.levels) l.elevation -= 2.75;
    m.doc.site = {...m.doc.site, groundElevation: -0.15};
    put((w, pos, more = {}, type = 'window') => m.opening(walls[w]!, type, pos, {...low, ...more}));
    return m.done();
}
const box = (r: readonly Pt[]) => { const b = boundsOf(r)!; return [b.minX, b.minY, b.maxX, b.maxY]; };

describe('light shafts', () => {
    it('a window under the lawn has one: 40 cm deep, 20 cm wider than the window, on the outer side whichever way it opens', () => {
        for (const flipSide of [false, true]) {
            const [s, ...more] = lightShafts(house(add => void add(0, 3, {flipSide})));
            expect(more).toEqual([]);
            expect(trianglesArea(s!.inside)).toBeCloseTo(1 * 0.4, 6);
            const [x0, y0, x1, y1] = box(s!.inside.points);
            [x0, y0, x1, y1].forEach((v, i) => expect(v).toBeCloseTo([2.5, -0.1825 - 0.4, 3.5, -0.1825][i]!, 6));
            expect(s!.bottom).toBeCloseTo(-2.75 + 1.9 - SHAFT.below, 6);
            expect(s!.top).toBeCloseTo(-0.1, 6);
        }
    });
    it('none for a door, for a window over the lawn, on an inner wall, under the house, or when it is switched off', () => {
        expect(lightShafts(house(add => void add(0, 3, {}, 'terrace')))).toEqual([]);
        expect(lightShafts(house(add => void add(0, 3, {sill: 2.7})))).toEqual([]);
        const under = house(add => void add(1, 3), [[0, 0], [5, 0], [5, 7], [0, 7]]);
        expect(lightShafts(under)).toEqual([]);
        const off = house(add => void add(0, 3, {shaft: false}));
        expect(lightShafts(off)).toEqual([]);
        // but it can be switched on again
        expect(needsShaft(off, Object.values(off.openings)[0]!)).toBe(true);
    });
    it('windows close together share one, as deep as the lowest needs', () => {
        const doc = house(add => { add(0, 2); add(0, 3.2, {sill: 1.7}); add(0, 6); }), s = lightShafts(doc);
        expect(s.map(x => x.openings.length)).toEqual([2, 1]);
        expect(trianglesArea(s[0]!.inside)).toBeCloseTo((3.2 - 2 + 0.8 + 0.2) * 0.4, 6);
        expect(s[0]!.bottom).toBeCloseTo(-2.75 + 1.7 - SHAFT.below, 6);
    });
    it('stops at a corner of the house', () => {
        const L: [number, number][] = [[0, 0], [5, 0], [5, 4], [9, 4], [9, 7], [0, 7]];
        const m = new HouseMaker(), walls = m.loop(m.ground, L);
        m.doc.levels[0]!.elevation = -2.75;
        // the wall from (5,4) to (9,4) looks north; its shaft would run into the one from (5,0) to (5,4)
        m.opening(walls[2]!, 'window', 0.6, low);
        const [s] = lightShafts(m.done());
        expect(box(s!.inside.points)[0]).toBeCloseTo(5.1825, 6);
    });
    it('the lawn and the paving are cut where it is, under its rim', () => {
        const doc = house(add => void add(0, 3)), [hole] = groundHoles(doc), [s] = lightShafts(doc);
        expect(area(hole!)).toBeGreaterThan(area(s!.clear));
        expect(area(hole!)).toBeLessThan(area(s!.outer));
    });
    it('is part of the window in 3D, drawn on the plan, and a piece of its own in the exports', async () => {
        const doc = house(add => void add(0, 3)), id = Object.keys(doc.openings)[0]!, model = new HouseBuilder().build(doc);
        const parts = model.parts.filter(p => p.ref.part === 'shaft');
        expect(parts.map(p => p.key)).toEqual([`opening:${id}:shaft`, `opening:${id}:shaft-grating`]);
        // nothing in front of the window: all of the body lies away from the house's face, but for the edges at it
        const p = parts[0]!.mesh, atFace = Array.from({length: p.indices.length / 3}, (_, i) => [0, 1, 2].every(k => Math.abs(p.positions[p.indices[i * 3 + k]! * 3 + 2]! + 0.1825) < 1e-6));
        expect(atFace.some(Boolean)).toBe(false);
        expect(planScene(doc, doc.levels[0]!.id, plain).nodes.some(n => n.key.includes(`shaft:${id}`))).toBe(true);
        expect(planScene(doc, doc.levels[1]!.id, plain).nodes.some(n => n.key.includes('shaft:'))).toBe(false);
        expect(new TextDecoder().decode((await feezalGlb(doc, model)).glb)).toContain(`${id}~shaft`);
        const xml = strFromU8(unzipSync(await sh3dFile(doc, model, async () => ({bytes: new Uint8Array(8), mime: 'image/png'})))['Home.xml']!);
        expect(xml).toContain(`${id}~shaft`);
    });
});

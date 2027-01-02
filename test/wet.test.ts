import {describe, expect, it} from 'vitest';
import {itemType} from '../src/catalog/index.ts';
import {wetOf} from '../src/geom/wet.ts';
import {area, pointInPolygon} from '../src/geom/vec.ts';
import {addHouseBlock} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Item} from '../src/model/types.ts';
import {put, thing} from './lines-kit.ts';

function garden(type: string, x: number, y: number, more: Partial<Item> = {}): {d: HomeDoc; id: string} {
    const d = emptyHome();
    addHouseBlock(d, {x: 0, y: 0, w: 8, h: 5}, {full: 1, knee: null, roof: 'none'});
    const i = thing(d.levels[0]!.id, type, x, y, {...itemType(type)!.size, ...more});
    put(d, i);
    return {d, id: i.id};
}
describe('what a sprinkler wets', () => {
    it('is its whole sector on the free lawn, to the last centimetre', () => {
        const {d, id} = garden('sprinkler-impact', 4, 20, {params: {reach: 8, sector: 120}}), w = wetOf(d, id)!;
        expect(w.cut).toBe(false);
        expect(w.area).toBeCloseTo((Math.PI * 64) / 3, 6);
        // clockwise from its front, which looks down the plan
        expect(pointInPolygon({x: 2, y: 22}, w.ring)).toBe(true);
        expect(pointInPolygon({x: 6, y: 22}, w.ring)).toBe(false);
        const all = wetOf(...Object.values(garden('sprinkler-impact', 4, 20, {params: {reach: 8, sector: 360}})) as [HomeDoc, string])!;
        expect(all.area).toBeCloseTo(Math.PI * 64, 6);
        expect(all.ring.length).toBe(120);
    });
    it('ends at the wall of the house, and behind it stays dry', () => {
        const {d, id} = garden('sprinkler-impact', 4, 7, {params: {reach: 10, sector: 360}}), w = wetOf(d, id)!;
        expect(w.cut).toBe(true);
        for (const p of [{x: 4, y: 2}, {x: 1, y: 4.8}, {x: 4, y: -1}]) expect(pointInPolygon(p, w.ring)).toBe(false);
        for (const p of [{x: 4, y: 5.3}, {x: 4, y: 16.9}, {x: -3, y: 6}]) expect(pointInPolygon(p, w.ring)).toBe(true);
        expect(w.area).toBeCloseTo(area(w.ring), 0);
    });
    it('a rectangle keeps its corners and is cut as well', () => {
        const free = garden('sprinkler-oscillating', 4, 20, {params: {width: 10, length: 14}}), w = wetOf(free.d, free.id)!;
        expect(w.area).toBeCloseTo(140, 6);
        expect(area(w.ring)).toBeCloseTo(140, 6);
        const near = garden('sprinkler-oscillating', 4, 10, {rotation: 180, params: {width: 10, length: 14}}), c = wetOf(near.d, near.id)!;
        expect(c.cut).toBe(true);
        expect(pointInPolygon({x: 4, y: 6}, c.ring)).toBe(true);
        expect(pointInPolygon({x: 4, y: 3}, c.ring)).toBe(false);
    });
    it('standing in the house it is not cut, and a tap wets nothing', () => {
        const inside = garden('sprinkler-impact', 4, 2.5, {params: {reach: 10, sector: 360}});
        expect(wetOf(inside.d, inside.id)!.cut).toBe(false);
        const tap = garden('outdoor-tap', 4, 5.1);
        expect(wetOf(tap.d, tap.id)).toBeNull();
    });
});

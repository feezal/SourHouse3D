import {describe, expect, it} from 'vitest';
import {alongPath, middleOf, outlineOf, pathLine, putShape, radiusAt, refit, settle, simple, slideEdge} from '../src/geom/shape.ts';
import {add, area, dist, rotate} from '../src/geom/vec.ts';
import type {Pt, Shape, Zone} from '../src/model/types.ts';

const square = (more: object[] = []): Shape => ({kind: 'outline', nodes: [[0, 0], [6, 0], [6, 4], [0, 4]].map(([x, y], i) => ({x: x!, y: y!, ...more[i]}))});
const zone = (shape: Shape): Zone => { const z = {id: 'z', levelId: 'l', kind: 'lawn', polygon: [] as Pt[], finish: {material: 'grass'}, height: 0} as Zone; putShape(z, shape); return z; };

describe('curved outlines', () => {
    it('has the area of the formula, and its points lie on the curve', () => {
        // the upper side bowed out by 1 m: a segment of a circle on top
        const c = 6, h = 1, r = (c * c / 4 + h * h) / (2 * h), turn = 4 * Math.atan(2 * h / c), {points} = outlineOf(square([{bulge: h}]));
        expect(area(points) / (24 + r * r / 2 * (turn - Math.sin(turn)))).toBeCloseTo(1, 4);
        for (const p of points.slice(1, points.findIndex(p => p.x === 6))) expect(Math.abs(dist(p, {x: 3, y: r - h}) - r)).toBeLessThan(0.005);
        // a whole circle from two halves
        const disc = outlineOf({kind: 'outline', nodes: [{x: -2, y: 0, bulge: 2}, {x: 2, y: 0, bulge: 2}]}).points;
        expect(area(disc) / (Math.PI * 4)).toBeCloseTo(1, 3);
        // four corners of 1 m
        expect(area(outlineOf(square(Array(4).fill({radius: 1}))).points)).toBeCloseTo(24 - (4 - Math.PI), 2);
    });
    it('keeps a typed radius also where there is no room for it', () => {
        const z = zone(square([{radius: 3}, {radius: 3}, {}, {}]));
        expect(z.shape!.nodes[0]!.radius).toBe(3);
        expect(radiusAt(z.shape!, 0, true)).toBeCloseTo(3, 6);
        expect(radiusAt(square([{radius: 5}, {radius: 5}]), 0, true)).toBeCloseTo(3, 6);
        expect(simple(z.polygon)).toBe(true);
    });
    it('never crosses itself', () => {
        const eased = outlineOf({kind: 'outline', nodes: [{x: 0, y: 0, bulge: -2.9}, {x: 6, y: 0}, {x: 6, y: 1}, {x: 0, y: 1}]});
        expect(eased.eased).toBe(true);
        expect(simple(eased.points)).toBe(true);
        const knot = outlineOf({kind: 'path', width: 1, nodes: [{x: 0, y: 0}, {x: 8, y: 0}, {x: 8, y: 5}, {x: 4, y: 5}, {x: 4, y: -4}]});
        expect(knot.eased).toBe(true);
        expect(simple(knot.points)).toBe(true);
    });
    it('goes along when only the points are moved, turned, mirrored or stretched', () => {
        const shape = square([{bulge: 1}, {}, {radius: 1}]), z = zone(shape), turn = (p: Pt): Pt => add(rotate(p, 30), {x: 5, y: -2});
        const check = (to: (p: Pt) => Pt): Zone => { const c = {...z, polygon: z.polygon.map(p => { const q = to(p); return {x: Math.round(q.x * 1e4) / 1e4, y: Math.round(q.y * 1e4) / 1e4}; })}, was = c.polygon; settle(c); expect(c.shape).toBeDefined(); c.polygon.forEach((p, i) => expect(dist(p, was[i]!)).toBeLessThan(0.005)); return c; };
        check(turn).shape!.nodes.forEach((n, i) => expect(dist(n, turn(shape.nodes[i]!))).toBeLessThan(2e-4));
        expect(check(p => ({x: -p.x, y: p.y})).shape!.nodes[0]!.bulge).toBeCloseTo(-1, 3);
        // the right side goes 2 m further
        const wide = {...z, polygon: z.polygon.map(p => (p.x > 5.9 || p.x > 4.9 && p.y > 2.9 ? {x: p.x + 2, y: p.y} : p))};
        settle(wide);
        expect(wide.shape!.nodes[1]).toMatchObject({x: 8, y: 0});
        expect(wide.shape!.nodes[2]!.radius).toBe(1);
        // somebody drew something else
        const other = {...z, polygon: [{x: 0, y: 0}, {x: 1, y: 0}, {x: 1, y: 9}]};
        settle(other);
        expect(other.shape).toBeUndefined();
        expect(refit(shape, true, z.polygon)).toBeDefined();
    });
    it('makes a path with even edges that swings through its corners and opens at a door', () => {
        const shape: Shape & {kind: 'path'} = {kind: 'path', width: 1.2, nodes: [{x: 0, y: 0}, {x: 6, y: 0, radius: 2}, {x: 6, y: 6}], start: 2}, l = pathLine(shape);
        expect(l.s.at(-1)).toBeCloseTo(12 - 4 + Math.PI, 2);
        l.points.forEach((p, i) => { if (l.s[i]! > 1.2) expect(dist(l.left[i]!, l.right[i]!)).toBeCloseTo(1.2, 2); else expect(p.y).toBe(0); });
        expect(dist(l.left[0]!, l.right[0]!)).toBeCloseTo(2, 6);
        const at = alongPath(l, {x: 6.3, y: 5});
        expect(at.off).toBeCloseTo(-0.3, 6);
        const z = zone(shape);
        expect(simple(z.polygon)).toBe(true);
        const round = zone({kind: 'path', width: 1, ends: 'round', nodes: [{x: 0, y: 0}, {x: 4, y: 0}]});
        expect(area(round.polygon)).toBeCloseTo(4 + Math.PI / 4, 2);
        // moved by its points the line goes along, whatever its width
        z.polygon = z.polygon.map(p => ({x: p.x + 1, y: p.y + 2}));
        settle(z);
        expect(z.shape!.nodes[1]).toMatchObject({x: 7, y: 2, radius: 2});
    });
    it('moves a side and lets its neighbours stay on their lines', () => {
        const nodes = slideEdge(square([{bulge: 0.5}]).nodes, 0, {x: 0, y: -1});
        expect(nodes[0]).toMatchObject({x: 0, y: -1, bulge: 0.5});
        expect(middleOf(nodes, 0)).toMatchObject({x: 3, y: -1.5});
    });
    it('leaves a straight outline plain points', () => {
        const z = zone(square());
        expect(z.shape).toBeUndefined();
        expect(z.polygon).toEqual([{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 4}, {x: 0, y: 4}]);
    });
});

import {describe, expect, it} from 'vitest';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';
import {backWall, buildScene, choose, snapBox, snapPoint, snapValue, type Held} from '../src/tools/snap.ts';
import {bestEqualGap} from '../src/tools/gaps.ts';

/** 100 px are a metre: tolerances in centimetres */
const px = 100;
function house(points: Pt[] = [{x: 0, y: 0}, {x: 6, y: 0}, {x: 6, y: 4}, {x: 0, y: 4}]): {doc: HomeDoc; level: string} {
    const doc = emptyHome(), level = doc.levels[0]!.id;
    points.forEach((a, i) => {
        doc.walls[`w${i}`] = {id: `w${i}`, levelId: level, a, b: points[(i + 1) % points.length]!, thickness: 0.2};
    });
    return {doc, level};
}
const scene = (walls: 'axis' | 'faces' = 'axis') => {
    const {doc, level} = house();
    return buildScene(doc, level, {walls, boxes: true});
};
const at = (x: number, y: number): Pt => ({x, y});

describe('snapPoint', () => {
    it('catches a corner before anything else, and says so', () => {
        const s = snapPoint(scene(), at(5.9, 0.08), {pxPerM: px});
        expect(s.p).toEqual({x: 6, y: 0});
        expect(s.word).toBe('corner');
    });
    it('catches the middle of a wall', () => {
        const s = snapPoint(scene(), at(3.05, 0.05), {pxPerM: px});
        expect(s.p).toEqual({x: 3, y: 0});
        expect(s.word).toBe('middle');
    });
    it('lands on the axis anywhere in the body, at a round distance', () => {
        const s = snapPoint(scene(), at(2.013, 0.09), {pxPerM: px});
        expect(s.p).toEqual({x: 2, y: 0});
        expect(s.word).toBe('wall');
        expect(s.wallId).toBe('w0');
    });
    it('is level with a corner far from any wall, axis by axis', () => {
        const s = snapPoint(scene(), at(9.013, 3.95), {pxPerM: px});
        expect(s.p).toEqual({x: 9, y: 4});
        expect(s.word).toBe('level');
        expect(s.guides.length).toBe(1);
    });
    it('gives round coordinates where there is nothing', () => {
        expect(snapPoint(buildScene(emptyHome(), 'x', {walls: 'axis'}), at(1.237, 2.262), {pxPerM: px}).p).toEqual({x: 1.25, y: 2.25});
    });
    it('Alt: nothing is caught', () => {
        const s = snapPoint(scene(), at(5.9904, 0.0312), {pxPerM: px, off: true});
        expect(s.p).toEqual({x: 5.99, y: 0.031});
        expect(s.guides).toEqual([]);
    });
    it('the same distance in pixels at every zoom', () => {
        expect(snapPoint(scene(), at(6.5, 0.1), {pxPerM: 20}).p).toEqual({x: 6, y: 0});
        expect(snapPoint(scene(), at(6.05, -0.3), {pxPerM: 400}).p.x).not.toBe(6);
    });
});

describe('drawing on from a point', () => {
    const from = at(10, 10);
    it('straightens to right angles and rounds the LENGTH', () => {
        const s = snapPoint(scene(), at(13.52, 10.2), {pxPerM: px, from: at(10.012, 10)});
        expect(s.p.y).toBe(10);
        expect(s.p.x).toBeCloseTo(13.512, 6);
    });
    it('is square to the piece before, whatever its direction', () => {
        const s = snapPoint(scene(), at(9.0, 11.9), {pxPerM: px, from, previous: at(2, 1)});
        expect(s.word).toBe('square');
        expect((s.p.x - 10) * 2 + (s.p.y - 10)).toBeCloseTo(0, 3);
    });
    it('15 degree steps, free in between', () => {
        const free = snapPoint(scene(), at(12, 10.75), {pxPerM: px, from});
        expect(free.word).toBeNull();
        const step = snapPoint(scene(), at(12, 11.17), {pxPerM: px, from});
        expect(Math.atan2(step.p.y - 10, step.p.x - 10) * 180 / Math.PI).toBeCloseTo(30, 1);
    });
    it('typed length and direction are exact', () => {
        const s = snapPoint(scene(), at(12, 10.1), {pxPerM: px, from, length: 4.2371});
        expect(s.p).toEqual({x: 14.2371, y: 10});
        const t = snapPoint(scene(), at(12, 10.1), {pxPerM: px, from, length: 2, lock: at(0, -1), oneWay: true});
        expect(t.p).toEqual({x: 10, y: 8});
    });
    it('a square wall stays square and ends on the wall it meets', () => {
        const s = snapPoint(scene(), at(2.03, 3.93), {pxPerM: px, from: at(2, 0), previous: undefined});
        expect(s.p).toEqual({x: 2, y: 4});
        expect(s.wallId).toBe('w2');
    });
    it('the same length as a wall that is there', () => {
        const s = snapPoint(scene(), at(14.03, 10.02), {pxPerM: px, from: at(10, 10.0)});
        expect(s.p.x).toBeCloseTo(14, 3);
        expect(s.word).toBe('equal');
    });
    it('Shift holds the direction, both ways', () => {
        expect(snapPoint(scene(), at(7.99, 13), {pxPerM: px, from, lock: at(1, 0)}).p.y).toBe(10);
        expect(snapPoint(scene(), at(7.99, 13), {pxPerM: px, from, lock: at(1, 0)}).p.x).toBeCloseTo(8, 6);
    });
});

describe('no flicker', () => {
    it('lets go later than it caught', () => {
        let held: Held | undefined;
        const xs: number[] = [];
        for (const x of [6.13, 6.16, 6.19, 6.22, 6.19, 6.16, 6.13]) {
            const s = snapPoint(scene(), at(x, 0), {pxPerM: px, held});
            held = s.held;
            xs.push(s.p.x === 6 && s.word === 'corner' ? 1 : 0);
        }
        expect(xs).toEqual([1, 1, 1, 0, 0, 0, 1]);
    });
    it('does not jump between two equally near things', () => {
        const list = (d: number) => [{key: 'a', rank: 0, d: 5 + d, tol: 10, value: 'a'}, {key: 'b', rank: 0, d: 5 - d, tol: 10, value: 'b'}];
        expect(choose(list(1), 'a')!.value).toBe('a');
        expect(choose(list(-1), 'b')!.value).toBe('b');
        expect(choose(list(2), 'a')!.value).toBe('b');
    });
});

describe('furniture', () => {
    const box = (x: number, y: number, rotation = 0) => ({id: 'me', p: at(x, y), w: 1, d: 0.5, rotation});
    it('touches a wall face with its side', () => {
        const s = snapBox(scene('faces'), box(3.3, 0.41), {pxPerM: px});
        expect(s.p).toEqual({x: 3.3, y: 0.35});
        expect(s.words).toContain('touch');
    });
    it('into the corner with both sides', () => {
        expect(snapBox(scene('faces'), box(0.68, 0.4), {pxPerM: px}).p).toEqual({x: 0.6, y: 0.35});
    });
    it('never touches the far face of a partition: it would stand in the wall', () => {
        const {doc, level} = house();
        doc.walls['p'] = {id: 'p', levelId: level, a: {x: 3, y: 0}, b: {x: 3, y: 4}, thickness: 0.1};
        const s = buildScene(doc, level, {walls: 'faces', boxes: true});
        for (const [x, want] of [[3.46, 3.55], [3.6, 3.55], [2.54, 2.45], [2.4, 2.45]] as const) expect(snapBox(s, box(x, 2), {pxPerM: px}).p.x).toBeCloseTo(want, 4);
    });
    it('turned by 90 degrees its depth counts', () => {
        expect(snapBox(scene('faces'), box(0.4, 2.3, 90), {pxPerM: px}).p.x).toBeCloseTo(0.35, 4);
    });
    it('turns its back to the wall beside it and faces the room', () => {
        const s = scene('faces');
        expect(backWall(s, at(3, 0.5), 0.5, 0.25)?.rotation).toBe(0);
        expect(backWall(s, at(5.5, 2), 0.5, 0.25)?.rotation).toBe(90);
        expect(backWall(s, at(3, 3.5), 0.5, 0.25)?.rotation).toBe(180);
        expect(backWall(s, at(0.5, 2), 0.5, 0.25)?.rotation).toBe(270);
        expect(backWall(s, at(3, 2), 0.5, 0.25)).toBeNull();
    });
    it('continues a rhythm and finds the middle between two', () => {
        const b = (l: number, w = 1) => ({left: l, right: l + w, top: 0, bottom: 1});
        expect(bestEqualGap(b(4.05), [b(0), b(2 - 0.4)], 'x', {range: 1})!.lead).toBeCloseTo(3.2, 6);
        const c = bestEqualGap(b(2.1), [b(0), b(4)], 'x', {range: 0.3})!;
        expect(c.kind).toBe('centered');
        expect(c.lead).toBeCloseTo(2, 6);
    });
});

describe('snapValue', () => {
    it('marks first, then round numbers from the origin', () => {
        expect(snapValue(1.04, [{at: 1, word: 'level'}], {pxPerM: px}).v).toBe(1);
        expect(snapValue(1.31, [], {pxPerM: px, origin: 0.0125}).v).toBeCloseTo(1.3125, 6);
    });
});

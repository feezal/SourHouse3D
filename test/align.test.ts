import {describe, expect, test} from 'vitest';
import {produce} from 'immer';
import {emptyHome} from '../src/model/doc.ts';
import type {EntityRef, HomeDoc, Item} from '../src/model/types.ts';
import * as c from '../src/model/commands/index.ts';

/** a house with pieces 1, 2, 3 … in it */
const withPieces = (pieces: Partial<Item>[]): HomeDoc => produce(emptyHome(), d => {
    c.addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8});
    pieces.forEach((p, n) => {
        const id = String(n + 1);
        d.items[id] = {id, levelId: d.levels[0]!.id, type: 'x', x: 0, y: 0, elevation: 0, rotation: 0, w: 1, d: 0.6, h: 1, ...p};
    });
});
const refs = (...ids: number[]): EntityRef[] => ids.map(n => ({kind: 'item', id: String(n)}));
const at = (d: HomeDoc, ...ids: number[]) => ids.map(n => [d.items[n]!.x, d.items[n]!.y]);

describe('align', () => {
    const doc = withPieces([{x: 2, y: 2}, {x: 5, y: 3, w: 2}, {x: 7, y: 5, rotation: 90}]);

    test('the piece selected last is the reference, and only the one direction changes', () => {
        const left = produce(doc, d => c.align(d, refs(1, 3, 2), 'left'));
        expect(at(left, 1, 2, 3)).toEqual([[4.5, 2], [5, 3], [4.3, 5]]);
        const bottom = produce(doc, d => c.align(d, refs(1, 2, 3), 'bottom'));
        expect(at(bottom, 1, 2, 3)).toEqual([[2, 5.2], [5, 5.2], [7, 5]]);
        const center = produce(doc, d => c.align(d, refs(2, 1), 'center'));
        expect(at(center, 1, 2, 3)).toEqual([[2, 2], [2, 3], [7, 5]]);
    });

    test('a locked piece stays and is the reference', () => {
        const locked = withPieces([{x: 2, y: 2, locked: true}, {x: 5, y: 3}, {x: 7, y: 5}]);
        expect(at(produce(locked, d => c.align(d, refs(1, 2, 3), 'middle')), 1, 2, 3)).toEqual([[2, 2], [5, 2], [7, 2]]);
    });

    test('a turned house aligns along its walls', () => {
        const turn = 30, rad = (turn * Math.PI) / 180;
        const turned = produce(withPieces([{x: 2, y: 2, rotation: turn}, {x: 5, y: 3, rotation: turn}]), d => {
            for (const w of Object.values(d.walls)) {
                for (const p of [w.a, w.b]) Object.assign(p, {x: p.x * Math.cos(rad) - p.y * Math.sin(rad), y: p.x * Math.sin(rad) + p.y * Math.cos(rad)});
            }
        });
        expect(c.houseAngle(turned, turned.levels[0]!.id)).toBeCloseTo(30, 6);
        const next = produce(turned, d => c.align(d, refs(1, 2), 'top')), [p, q] = [next.items['1']!, next.items['2']!];
        expect((Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI).toBeCloseTo(30, 1);
        expect([q.x, q.y]).toEqual([5, 3]);
    });
});

describe('distribute', () => {
    const gaps = (d: HomeDoc) => {
        const row = Object.values(d.items).toSorted((p, q) => p.x - q.x);
        return row.slice(1).map((i, n) => i.x - i.w / 2 - row[n]!.x - row[n]!.w / 2);
    };

    test('equal gaps, whatever the widths; the outermost stay', () => {
        const d = produce(withPieces([{x: 1}, {x: 2.2, w: 2}, {x: 9}, {x: 8, w: 0.5}]), d => c.distribute(d, refs(3, 1, 4, 2), 'x'));
        expect([d.items['1']!.x, d.items['3']!.x]).toEqual([1, 9]);
        for (const g of gaps(d)) expect(g).toBeCloseTo(1.5, 3);
    });

    test('a locked piece in the middle stays, with equal gaps on each side of it', () => {
        const d = produce(withPieces([{x: 1}, {x: 2.1}, {x: 5, locked: true}, {x: 8.5}, {x: 9.5}]), d => c.distribute(d, refs(1, 2, 3, 4, 5), 'x'));
        expect(d.items['3']!.x).toBe(5);
        const [a, b, e, f] = gaps(d) as [number, number, number, number];
        expect(a).toBeCloseTo(b, 3);
        expect(e).toBeCloseTo(f, 3);
    });

    test('two pieces have no gap to share', () => {
        const d = withPieces([{x: 1}, {x: 4}]);
        expect(produce(d, x => c.distribute(x, refs(1, 2), 'x'))).toBe(d);
    });
});

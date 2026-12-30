// Where the storey bar stands: at its corner, inside the drawing, and its list where there is space.
import {describe, expect, it} from 'vitest';
import {freeOf} from '../src/geom/free.ts';
import {GAP, above, opensTo, placed, readSpot, spotAt} from '../src/ui/spot.ts';

const bar = {w: 52, h: 260}, room = {w: 1000, h: 700};

describe('the place of something that floats', () => {
    it('near an edge it goes there, elsewhere it stays where it was put', () => {
        expect(spotAt(20, 25, bar, room)).toEqual({from: 'left', x: GAP, edge: 'top', y: GAP});
        expect(spotAt(1000 - 52 - 3, 700 - 260 + 40, bar, room)).toEqual({from: 'right', x: GAP, edge: 'bottom', y: GAP});
        const free = spotAt(300, 200, bar, room);
        expect(placed(free, bar, room)).toEqual({x: 300, y: 200});
    });
    it('keeps to its corner when the window changes, and when it is folded', () => {
        const s = spotAt(900, 400, bar, room);
        expect(s).toMatchObject({from: 'right', x: 48, edge: 'bottom', y: 40});
        expect(placed(s, bar, {w: 1400, h: 900})).toEqual({x: 1400 - 48 - 52, y: 900 - 40 - 260});
        expect(placed(s, {w: 150, h: 36}, room)).toEqual({x: 1000 - 48 - 150, y: 700 - 40 - 36});
    });
    it('is always inside, and begins at the edge where there is not enough room', () => {
        for (const w of [60, 200, 390, 1000]) for (const h of [100, 300, 700]) for (const x of [-500, 0, 300, 5000]) for (const y of [-500, 0, 300, 5000]) for (const from of ['left', 'right'] as const) for (const edge of ['top', 'bottom'] as const) {
            const p = placed({from, x, edge, y}, bar, {w, h});
            expect(p.x).toBeGreaterThanOrEqual(0);
            expect(p.y).toBeGreaterThanOrEqual(0);
            if (w >= bar.w) expect(p.x + bar.w).toBeLessThanOrEqual(w);
            if (h >= bar.h) expect(p.y + bar.h).toBeLessThanOrEqual(h);
            else expect(p.y).toBe(0);
        }
    });
    it('on a phone only at the sides, at any height', () => {
        expect(spotAt(120, 210, bar, {w: 340, h: 520}, true)).toEqual({from: 'left', x: GAP, edge: 'bottom', y: 50});
        expect(spotAt(200, 100, bar, {w: 340, h: 520}, true)).toMatchObject({from: 'right', x: GAP});
    });
    it('what was kept is only taken when it is one', () => {
        expect(readSpot({from: 'left', x: 3, edge: 'top', y: 4})).toEqual({from: 'left', x: 3, edge: 'top', y: 4});
        for (const bad of [null, undefined, 7, {}, {from: 'left', x: 'a', edge: 'top', y: 1}, {from: 'up', x: 1, edge: 'top', y: 1}]) expect(readSpot(bad)).toBeNull();
    });
});
describe('what opens beside it', () => {
    it('opens inwards, and where only one side has the space, there', () => {
        expect(opensTo(936, bar, room, 292)).toBe('left');
        expect(opensTo(12, bar, room, 292)).toBe('right');
        expect(opensTo(560, bar, room, 292)).toBe('left');
        expect(opensTo(320, bar, {w: 620, h: 500}, 292)).toBe('left');
        expect(opensTo(250, bar, {w: 620, h: 500}, 292)).toBe('right');
    });
    it('a sheet over the lower half takes its part of the room, a panel at the side does not', () => {
        expect(above({w: 340, h: 520}, [{x: 0, y: 280, w: 340, h: 240}])).toEqual({w: 340, h: 280});
        expect(above({w: 340, h: 520}, [{x: 0, y: 0, w: 340, h: 520}, {x: 200, y: 280, w: 140, h: 240}])).toEqual({w: 340, h: 520});
    });
    it('the free part of the plan lies beside the bar, wherever that is', () => {
        const view = {left: 0, top: 0, right: 1000, bottom: 700};
        expect(freeOf(view, [{left: 12, top: 12, right: 64, bottom: 300}])).toEqual({...view, left: 64});
        expect(freeOf(view, [{left: 850, top: 12, right: 988, bottom: 48}])).toEqual({...view, top: 48});
    });
});

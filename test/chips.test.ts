// Where the numbers of the selected thing stand: what is always there, what gives way, what comes to the pointer.
import {describe, expect, it} from 'vitest';
import {boxAround, meet, placeChips, type Chip, type ChipScene} from '../src/tools/chips.ts';

const size = {w: 800, h: 600};
const rect = (x: number, y: number, w: number, h: number) => [{x, y}, {x: x + w, y}, {x: x + w, y: y + h}, {x, y: y + h}];
const scene = (over: Partial<ChipScene>): ChipScene => ({body: null, taken: [], pointer: null, before: [], pairs: new Map([['m:width+depth', 90]]), size, ...over});
const chip = (id: string, a: [number, number], b: [number, number], rank: 0 | 1 | 2 = 0, more: Partial<Chip> = {}): Chip => ({
    id, a: {x: a[0], y: a[1]}, b: {x: b[0], y: b[1]}, at: {x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2}, angle: 0, w: 60, h: 21, rank, ...more,
});
/** a thing with its two sides and its four distances */
const thing = (x: number, y: number, w: number, h: number): Chip[] => [
    chip('w', [x, y + h + 8], [x + w, y + h + 8], 0, {pair: 'm:width+depth'}), chip('d', [x + w + 8, y], [x + w + 8, y + h], 0, {pair: 'm:width+depth'}),
    chip('left', [x - 80, y + h / 2], [x, y + h / 2], 1), chip('right', [x + w, y + h / 2], [x + w + 200, y + h / 2], 2),
    chip('back', [x + w / 2, y - 60], [x + w / 2, y], 1), chip('front', [x + w / 2, y + h], [x + w / 2, y + h + 200], 2),
];
const box = (c: {p: {x: number; y: number}; angle: number; w: number; h: number}) => boxAround(c.p, c.angle, c.w, c.h);

describe('the numbers at the selected thing', () => {
    it('shows both sides and the near walls, clear of the thing and of each other', () => {
        const {placed, waiting} = placeChips(thing(300, 200, 200, 150), scene({body: rect(300, 200, 200, 150)}));
        expect(placed.map(c => c.id)).toEqual(['w', 'd', 'left', 'back']);
        expect(waiting).toBe(true);
        placed.forEach((c, i) => {
            expect(meet(box(c), {x0: 300, y0: 200, x1: 500, y1: 350})).toBe(false);
            for (const o of placed.slice(i + 1)) expect(meet(box(c), box(o))).toBe(false);
        });
    });
    it('makes one number of a small thing, beside it', () => {
        const {placed} = placeChips(thing(300, 200, 40, 70), scene({body: rect(300, 200, 40, 70)}));
        expect(placed).toHaveLength(1);
        expect(placed[0]).toMatchObject({id: 'm:width+depth', of: ['w', 'd']});
        expect(meet(box(placed[0]!), {x0: 300, y0: 200, x1: 340, y1: 270})).toBe(false);
    });
    it('brings the others when the pointer comes near, and keeps them on the way to them', () => {
        const chips = thing(300, 200, 200, 150), body = rect(300, 200, 200, 150);
        const near = placeChips(chips, scene({body, pointer: {x: 640, y: 290}})).placed;
        expect(near.map(c => c.id)).toContain('right');
        const there = near.find(c => c.id === 'right')!;
        expect(placeChips(chips, scene({body, pointer: there.p, before: near})).placed.map(c => c.id)).toContain('right');
        expect(placeChips(chips, scene({body, pointer: {x: 400, y: 275}})).placed.map(c => c.id)).not.toContain('right');
    });
    it('a height is a number from the side and waits for the pointer from above', () => {
        const from = (y: number) => placeChips([chip('height', [300, 200], [300, y], 1, {upright: true})], scene({})).placed.length;
        expect(from(200)).toBe(0);
        expect(from(300)).toBe(1);
    });
    it('stays in the view when the line runs out of it', () => {
        const [c] = placeChips([chip('length', [-2000, 300], [600, 300])], scene({})).placed;
        expect(c!.p.x).toBeCloseTo(300, 0);
    });
    it('an inside length stays inside', () => {
        const body = rect(100, 300, 400, 14), [c] = placeChips([chip('length', [110, 318], [490, 318])], scene({body})).placed;
        expect(c!.p.y).toBeGreaterThan(314);
    });
    it('a hidden one is left out', () => {
        expect(placeChips([chip('d', [0, 10], [90, 10], 0, {behind: true})], scene({})).placed).toEqual([]);
    });
});

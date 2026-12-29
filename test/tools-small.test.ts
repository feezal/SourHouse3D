import {expect, it} from 'vitest';
import type {Pt} from '../src/model/types.ts';
import {overlaySvg, targetAt} from '../src/plan2d/overlay.ts';
import {meansMiddle, standHandles} from '../src/tools/chips.ts';
import type {OverlayShape} from '../src/tools/types.ts';

const box = (w: number, h: number): Pt[] => [{x: 0, y: 0}, {x: w, y: 0}, {x: w, y: h}, {x: 0, y: h}];
const sides = (w: number, h: number) => [
    {id: 'left', p: {x: 0, y: h / 2}, shape: 'edge'}, {id: 'right', p: {x: w, y: h / 2}, shape: 'edge'},
    {id: 'top', p: {x: w / 2, y: 0}, shape: 'edge'}, {id: 'bottom', p: {x: w / 2, y: h}, shape: 'edge'},
];

it('handles stand on a thing that has room for them', () => {
    for (const x of standHandles(sides(200, 100), box(200, 100))) {
        expect(x.p).toEqual(x.of.p);
        expect(x.middle).toBeUndefined();
    }
});

it('beside something small they leave its middle free, and none stands on another', () => {
    const c = {x: 14, y: 20}, stood = standHandles(sides(28, 40), box(28, 40));
    expect(stood).toHaveLength(4);
    for (const x of stood) {
        expect(Math.hypot(x.p.x - c.x, x.p.y - c.y)).toBeCloseTo(24, 6);
        expect(meansMiddle({x: c.x + 5, y: c.y + 5}, x.p, x.middle)).toBe(true);
        expect(meansMiddle(x.p, x.p, x.middle)).toBe(false);
    }
    for (const a of stood) for (const b of stood) if (a !== b) expect(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y)).toBeGreaterThanOrEqual(15);
});

it('something long and narrow keeps the handles at its ends', () => {
    const stood = new Map(standHandles(sides(200, 10), box(200, 10)).map(x => [x.of.id, x.p]));
    expect(stood.get('left')).toEqual({x: 0, y: 5});
    expect(stood.get('top')).toEqual({x: 100, y: -19});
});

it('in the plan a press in the middle of a small thing meets no handle, one on a handle does', () => {
    // 0.78 × 1.10 m at 36 px a metre: what a roof window is in the plan of a whole house
    const w = 0.78, h = 1.1, scale = 36;
    const shapes = sides(w, h).map((s): OverlayShape => ({type: 'handle', id: s.id, p: s.p, shape: 'edge', style: 'accent'}));
    const {targets} = overlaySvg(shapes, {x: 0, y: 0, scale}, null, {size: {w: 800, h: 600}, subject: box(w, h)});
    const c = {x: w * scale / 2, y: h * scale / 2};
    for (const [x, y] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [5, 5]] as const) expect(targetAt(targets, {x: c.x + x, y: c.y + y})).toBeNull();
    expect(targetAt(targets, {x: c.x + 24, y: c.y})?.id).toBe('right');
});

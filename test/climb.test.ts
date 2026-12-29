import {describe, expect, it} from 'vitest';
import {layoutStair, stairPresets, stripStair, type StairEnd} from '../src/geom/stairs.ts';
import {dist, pointInPolygon} from '../src/geom/vec.ts';
import type {Stair} from '../src/model/types.ts';
import {Flight} from '../src/view3d/climb.ts';

const RISE = 2.8;
const flight = (id: string): Flight => {
    const [bottom, top] = id.split(' ') as StairEnd[], p = stairPresets.find(x => x.id === id);
    const form = p ? {x: 3, y: 2, rotation: 30, preset: p.id, segments: p.segments(RISE, p.width), width: p.width}
        : stripStair({start: {x: 3, y: 2}, rotation: 30, length: 4, width: 0.9, bottom: bottom!, top: top!});
    const s: Stair = {id: 's', levelId: 'low', ...form, style: 'closed', railing: 'both', treads: {material: 'parquet'}};
    return new Flight('s', 'low', 'high', layoutStair(s, RISE), 1);
};

const ENDS = ['left', 'straight', 'right'];
describe.each([...stairPresets.map(p => p.id), ...ENDS.flatMap(a => ENDS.map(b => `${a} ${b}`))])('a stair as one walks it: %s', id => {
    const f = flight(id), end = f.line.length;
    it('climbs step by step along its walking line', () => {
        let step = -1;
        for (let s = -0.3; s < end + 0.3; s += 0.02) {
            const now = f.stepAt(s);
            expect(now - step).toBeGreaterThanOrEqual(0);
            expect(now - step).toBeLessThanOrEqual(1);
            step = now;
        }
        expect(step).toBe(f.last + 1);
        expect(f.height(-1)).toBe(1);
        expect(f.height(step)).toBeCloseTo(1 + RISE);
    });
    it('is entered and left at its ends', () => {
        const foot = f.enter(f.point(-0.05), f.point(0.05), 'low');
        expect(foot).toBe(0);
        expect(f.enter(f.point(end + 0.05), f.point(end - 0.05), 'high')).toBe(f.last);
        expect(f.enter(f.point(-0.05), f.point(0.05), 'high')).toBeNull();
        let step = 0;
        for (let s = 0.05; ; s += 0.05) {
            const way = f.move(f.point(s), f.point(s + 0.05), step);
            if (way === 'top') { expect(s).toBeGreaterThan(end - 0.06); break; }
            expect(way).toHaveProperty('step');
            step = (way as {step: number}).step;
        }
        expect(f.move(f.point(0.02), f.point(-0.03), 0)).toBe('foot');
    });
    it('is never left over its sides', () => {
        let seed = 5;
        const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
        for (let run = 0; run < 40; run++) {
            const s = random() * end;
            let p = f.point(s), step = Math.max(0, f.stepAt(s)), a = random() * 7;
            for (let k = 0; k < 120; k++) {
                if (k % 15 === 0) a = random() * 7;
                const q = {x: p.x + 0.05 * Math.cos(a), y: p.y + 0.05 * Math.sin(a)}, way = f.move(p, q, step);
                if (way === null) continue;
                if (way === 'foot' || way === 'top') {
                    expect(dist(q, f.point(way === 'foot' ? 0 : end))).toBeLessThan(0.5);
                    break;
                }
                expect(Math.abs(way.step - step)).toBeLessThanOrEqual(2);
                expect(pointInPolygon(q, f.layout.steps[way.step]!.polygon)).toBe(true);
                p = q;
                step = way.step;
            }
        }
    });
});

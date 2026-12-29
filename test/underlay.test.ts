import {describe, expect, it} from 'vitest';
import {add, dist, mul, rotate, sub} from '../src/geom/vec.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {
    addRectangle, addUnderlay, calibrate, measuresOf, movePicture, pictureCorners, removeUnderlay, skewOf, straighten,
} from '../src/model/commands/index.ts';
import type {Asset, Pt, Underlay} from '../src/model/types.ts';
import {outlineOf} from '../src/tools/drags.ts';

const picture = (more: Partial<Underlay> = {}): Underlay =>
    ({id: 'u', levelId: 'l', assetId: 'a', x: 2, y: -1, width: 15, height: 10, rotation: 0, opacity: 0.4, ...more});
/** the plan point of a place in the picture (0…1), and back */
const at = (u: Underlay, fx: number, fy: number): Pt => add(rotate({x: (fx - 0.5) * u.width, y: (fy - 0.5) * u.height}, u.rotation), u);
const where = (u: Underlay, p: Pt): Pt => {
    const q = rotate(sub(p, u), -u.rotation);
    return {x: q.x / u.width + 0.5, y: q.y / u.height + 0.5};
};
const asset = (id = 'asset-1'): Asset => ({id, name: 'plan.png', kind: 'image', format: 'png'});

describe('calibrating a plan picture', () => {
    it('makes the distance between two points what was typed, and leaves the first point where it is', () => {
        for (const rotation of [0, 7.3, 90, 211]) {
            const u = picture({rotation}), a = at(u, 0.21, 0.3), b = at(u, 0.63, 0.34), fa = where(u, a), fb = where(u, b);
            expect(calibrate(u, a, b, 4.26)).toBe(true);
            const a2 = at(u, fa.x, fa.y), b2 = at(u, fb.x, fb.y);
            expect(dist(a2, b2)).toBeCloseTo(4.26, 3);
            expect(dist(a, a2)).toBeLessThan(2e-4);
            expect(u.height / u.width).toBeCloseTo(10 / 15, 4);
            expect(u.rotation).toBe(rotation);
        }
    });
    it('can be done again', () => {
        const u = picture(), f = [0.1, 0.2, 0.8, 0.9] as const;
        for (const m of [3, 0.8, 12.345]) {
            calibrate(u, at(u, f[0], f[1]), at(u, f[2], f[3]), m);
            expect(dist(at(u, f[0], f[1]), at(u, f[2], f[3]))).toBeCloseTo(m, 3);
        }
    });
    it('refuses what cannot be meant and changes nothing', () => {
        const u = picture(), a = {x: 0, y: 0}, b = {x: 1, y: 0};
        for (const m of [0, -2, NaN, 1e6, 1e-5]) expect(calibrate(u, a, b, m)).toBe(false);
        expect(calibrate(u, a, a, 3)).toBe(false);
        expect(u).toEqual(picture());
    });
});

describe('setting it straight', () => {
    it('knows how far a line is off, towards the nearer axis', () => {
        const line = (w: number): number => skewOf({x: 3, y: 1}, add({x: 3, y: 1}, mul(rotate({x: 1, y: 0}, w), 5)));
        expect(line(2)).toBeCloseTo(2);
        expect(line(-2)).toBeCloseTo(-2);
        expect(line(88)).toBeCloseTo(-2);
        expect(line(181)).toBeCloseTo(1);
        expect(line(-91)).toBeCloseTo(-1);
    });
    it('turns the picture so that the two points lie level or upright', () => {
        for (const [fb, level] of [[[0.8, 0.34], true], [[0.24, 0.9], false], [[0.05, 0.31], true]] as const) {
            const u = picture({rotation: 3}), a = at(u, 0.2, 0.3), b = at(u, fb[0], fb[1]);
            straighten(u, a, b);
            const a2 = at(u, 0.2, 0.3), b2 = at(u, fb[0], fb[1]);
            expect(level ? b2.y - a2.y : b2.x - a2.x).toBeCloseTo(0, 3);
            expect(dist(a, a2)).toBeLessThan(2e-4);
            expect(u.width).toBe(15);
            expect(u.rotation).toBeGreaterThanOrEqual(0);
            expect(u.rotation).toBeLessThan(360);
        }
    });
});

it('moves the picture by one of its points', () => {
    const u = picture({rotation: 30}), a = at(u, 0.3, 0.6);
    movePicture(u, a, {x: 4, y: 5});
    expect(at(u, 0.3, 0.6).x).toBeCloseTo(4, 3);
    expect(at(u, 0.3, 0.6).y).toBeCloseTo(5, 3);
});

describe('putting it under a storey', () => {
    it('is locked, faint and as wide as the paper says', () => {
        const d = emptyHome(), {id, like} = addUnderlay(d, d.levels[0]!.id, asset(), {w: 4096, h: 2896, metres: 42}, 'EG');
        expect(like).toBeNull();
        expect(d.underlays[id]).toMatchObject({name: 'EG', x: 0, y: 0, width: 42, height: 29.6953, locked: true, opacity: 0.4});
        expect(d.assets['asset-1']).toBeDefined();
    });
    it('lies around the house that is there', () => {
        const d = emptyHome(), level = d.levels[0]!.id;
        addRectangle(d, level, {x: 10, y: 20, w: 8, h: 6}, {thickness: 0.3, line: 'inside'});
        const u = d.underlays[addUnderlay(d, level, asset(), {w: 100, h: 100}).id]!;
        expect([u.x, u.y]).toEqual([14, 23]);
        expect(u.width).toBeGreaterThan(8.3);
    });
    it('takes scale and place from the sheet of the storey below, when it is alike', () => {
        const d = emptyHome();
        d.levels.push(newLevel('OG', 2.75));
        const [eg, og] = d.levels.map(l => l.id) as [string, string];
        const first = d.underlays[addUnderlay(d, eg, asset(), {w: 3000, h: 2000}).id]!;
        calibrate(first, {x: 0, y: 0}, {x: 1, y: 0}, 1.37);
        const same = addUnderlay(d, og, asset('asset-2'), {w: 1500, h: 1001});
        expect(same.like).toBe(first.id);
        expect(d.underlays[same.id]).toMatchObject({x: first.x, y: first.y, width: first.width, height: first.height});
        expect(addUnderlay(d, og, asset('asset-3'), {w: 2000, h: 3000}).like).toBeNull();
    });
    it('goes away with its bytes, unless they are still needed', () => {
        const d = emptyHome(), level = d.levels[0]!.id;
        const a = addUnderlay(d, level, asset(), {w: 1, h: 1}).id, b = addUnderlay(d, level, asset(), {w: 1, h: 1}).id;
        removeUnderlay(d, a);
        expect(Object.keys(d.assets)).toEqual(['asset-1']);
        removeUnderlay(d, b);
        expect(d.assets).toEqual({});
        expect(d.underlays).toEqual({});
    });
});

describe('its measures', () => {
    it('are its width along its upper direction; typing one keeps the proportions and the middle', () => {
        const d = emptyHome();
        d.underlays['u'] = picture({rotation: 90});
        const [m, ...rest] = measuresOf(d, {kind: 'underlay', id: 'u'});
        expect(rest).toEqual([]);
        expect(m).toMatchObject({id: 'width', unit: 'm'});
        expect(m!.value).toBeCloseTo(15);
        expect(dist(m!.a, m!.b)).toBeCloseTo(15);
        expect(m!.a.x).toBeCloseTo(m!.b.x);
        m!.set(d, 30);
        expect(d.underlays['u']).toMatchObject({x: 2, y: -1, width: 30, height: 20});
    });
    it('of one that is not there are none', () => {
        expect(measuresOf(emptyHome(), {kind: 'underlay', id: 'x'})).toEqual([]);
    });
});

it('is outlined around its middle, turned', () => {
    const d = emptyHome();
    d.underlays['u'] = picture({x: 0, y: 0, rotation: 90});
    const c = outlineOf(d, {kind: 'underlay', id: 'u'});
    expect(c).toEqual(pictureCorners(d.underlays['u']));
    expect(Math.max(...c.map(p => p.x))).toBeCloseTo(5);
    expect(Math.max(...c.map(p => p.y))).toBeCloseTo(7.5);
});

// One look at a room from obliquely above: all of it in the free part of the picture, its floor in sight, and no steeper than it has to be.
import {beforeAll, describe, expect, it} from 'vitest';
import {setLanguage} from '../src/i18n/index.ts';
import {demoHome} from '../src/model/demo.ts';
import type {HomeDoc, Pt} from '../src/model/types.ts';
import {Vector3} from 'three';
import {placesOn} from '../src/ui/places.ts';
import {freePart, overviewOf, project, roomsBeside, type Block, type Fence, type Lens, type Overview, type Sight} from '../src/view3d/overview.ts';
import {Stroll} from './walk-kit.ts';

const DEG = Math.PI / 180;
const lens = (w: number, h: number, over: {left: number; top: number; right: number; bottom: number}[] = []): Lens => ({tan: Math.tan(19 * DEG), aspect: w / h, free: freePart({left: 0, top: 0, right: w, bottom: h}, over)});
const WIDE = lens(1300, 800), PHONE = lens(360, 520, [{left: 296, top: 12, right: 348, bottom: 260}]);
const rect = (w: number, h: number): Pt[] => [{x: 0, y: 0}, {x: w, y: 0}, {x: w, y: h}, {x: 0, y: h}];
/** walls around an outline; `giving`: they make way for a look from outside */
const walls = (o: readonly Pt[], top = 2.5, giving = true): Fence[] => o.map((a, i) => {
    const b = o[(i + 1) % o.length]!;
    return {a, b, thickness: 0.2, z0: 0, top, stands: top, low: 0.2, beside: giving ? roomsBeside({a, b, thickness: 0.2}, [o]) : null};
});
const room = (o: readonly Pt[], more: Partial<Sight> = {}): Sight => ({outline: o, floor: 0, above: 3, height: 2.5, walls: walls(o), blocks: [], pieces: [], ...more});
const block = (x: number, y: number, w: number, d: number, h: number, z0 = 0): Block => ({x, y, hw: w / 2, hd: d / 2, rotation: 0, z0, z1: z0 + h});
/** every corner of the floor lies in the free part of the picture */
function holds(v: Overview, o: readonly Pt[], l: Lens, floor = 0): void {
    for (const p of o) {
        const q = project({x: p.x, y: floor, z: p.y}, v.eye, v.yaw, v.pitch, l.tan, l.aspect);
        expect(q.x).toBeGreaterThan(l.free.left);
        expect(q.x).toBeLessThan(l.free.right);
        expect(q.y).toBeGreaterThan(l.free.bottom);
        expect(q.y).toBeLessThan(l.free.top);
    }
}
const slope = (v: Overview) => -v.pitch / DEG;

describe('the best look at a room', () => {
    it('a rectangle: obliquely, everything seen, from where one is looking already', () => {
        for (const l of [WIDE, PHONE]) for (const yaw of [0, 1, 2.5, -2]) {
            const o = rect(5, 4), v = overviewOf(room(o), l, yaw);
            holds(v, o, l);
            expect(v.seen).toBeGreaterThan(0.95);
            expect(slope(v)).toBeLessThan(55);
            if (l === WIDE) expect(Math.cos(v.yaw - yaw)).toBeGreaterThan(0.4);
        }
    });
    it('an L: both arms, and what one turns around lies on its floor', () => {
        const o = [{x: 0, y: 0}, {x: 7, y: 0}, {x: 7, y: 2.5}, {x: 2.5, y: 2.5}, {x: 2.5, y: 7}, {x: 0, y: 7}], v = overviewOf(room(o), WIDE, 0);
        holds(v, o, WIDE);
        expect(v.seen).toBeGreaterThan(0.9);
        expect(v.target.x < 2.5 || v.target.z < 2.5).toBe(true);
    });
    it('a tall cupboard is looked past, not through', () => {
        const o = rect(5, 4), before = {...room(o), pieces: [block(2.5, 3.7, 4.6, 0.6, 2.3)]}, v = overviewOf(before, WIDE, 0);
        // looking north one would look at its back
        expect(Math.cos(v.yaw)).toBeLessThan(0.75);
        expect(v.seen).toBeGreaterThan(0.85);
    });
    it('an attic: the dormer in the roof does not stand before the floor', () => {
        const o = rect(5, 4), v = overviewOf(room(o, {blocks: [block(2.5, 3.4, 2.4, 2, 1.6, 1)], walls: walls(o, 1)}), WIDE, 0);
        holds(v, o, WIDE);
        expect(v.seen).toBeGreaterThan(0.85);
    });
    it('a tiny room with walls that stay is looked into from further up, and not from too near', () => {
        const o = rect(1, 1.6), v = overviewOf(room(o, {walls: walls(o, 2.5, false)}), WIDE, 0), easy = overviewOf(room(o), WIDE, 0);
        expect(slope(v)).toBeGreaterThan(slope(easy));
        expect(v.focus).toBeGreaterThanOrEqual(5.4);
        expect(easy.seen).toBeGreaterThan(0.5);
    });
    it('a long room in a narrow picture lies along it', () => {
        const o = rect(9, 3), v = overviewOf(room(o), PHONE, 0);
        holds(v, o, PHONE);
        expect(Math.abs(Math.sin(v.yaw))).toBeGreaterThan(0.8);
    });
    it('a cellar is seen through the hole in the lawn, not through the lawn', () => {
        const o = rect(4, 4), v = overviewOf(room(o, {floor: -2.6, above: 0.4, walls: [], ground: {y: 0, open: p => p.x > -0.3 && p.x < 9 && p.y > -0.3 && p.y < 4.3}}), WIDE, 0);
        // from the side where the cellar goes on
        expect(Math.sin(v.yaw)).toBeLessThan(-0.3);
        expect(v.seen).toBeGreaterThan(0.8);
    });
    it('under the ceiling the house would close around the eye', () => {
        expect(overviewOf(room(rect(1, 1)), WIDE, 0).eye.y).toBeGreaterThanOrEqual(3);
    });
});

describe('the free part of a view', () => {
    const view = {left: 0, top: 0, right: 1000, bottom: 500};
    it('is what lies beside a column, over a row, and everything without either', () => {
        expect(freePart(view, [])).toEqual({left: -1, right: 1, top: 1, bottom: -1});
        expect(freePart(view, [{left: 900, top: 10, right: 990, bottom: 400}])).toEqual({left: -1, right: 0.8, top: 1, bottom: -1});
        expect(freePart(view, [{left: 0, top: 300, right: 1000, bottom: 500}]).bottom).toBeCloseTo(-0.2);
        expect(freePart(view, [{left: 1200, top: 0, right: 1300, bottom: 500}])).toEqual({left: -1, right: 1, top: 1, bottom: -1});
    });
    it('a list over nearly everything does not count', () => {
        const free = freePart(view, [{left: 100, top: 0, right: 900, bottom: 500}, {left: 940, top: 0, right: 1000, bottom: 500}]);
        expect(free.right - free.left).toBeGreaterThan(1.7);
    });
});

describe('the rooms of the example house', () => {
    let doc: HomeDoc;
    beforeAll(() => {
        setLanguage('de');
        doc = demoHome();
    });
    it('each is really seen, as the scene draws it', () => {
        for (const level of doc.levels) for (const place of placesOn(doc, level.id)) for (const l of [WIDE, PHONE]) {
            const s = new Stroll(doc, level.id), {store} = s.editor, own = (doc.rooms[place.id] ?? doc.zones[place.id])!.polygon;
            s.house.sync();
            const sight = s.house.sight(place.id)!, v = overviewOf(sight, l, -0.5);
            holds(v, own, l, level.elevation);
            s.rig.resize(l.aspect);
            s.rig.position.set(v.eye.x, v.eye.y, v.eye.z);
            Object.assign(s.rig, {yaw: v.yaw, pitch: v.pitch});
            s.rig.apply();
            for (let i = 0; i < 3; i++) {
                s.house.aimWalls(s.rig.position);
                s.house.animate(1, true);
            }
            s.house.enter(s.rig.position);
            // what the pointer would meet at points all over the floor
            let on = 0, all = 0;
            for (const p of sampled(own)) {
                const q = project({x: p.x, y: level.elevation, z: p.y}, v.eye, v.yaw, v.pitch, l.tan, l.aspect);
                const hit = s.house.pick(s.rig.ray(q.x, q.y));
                all++;
                const at = hit?.point ?? new Vector3(NaN);
                const there = Math.hypot(at.x - p.x, at.z - p.y) < 0.3, item = hit?.ref.kind === 'item' ? store.doc.items[hit.ref.id] : undefined;
                if (there || (item && sight.pieces.some(b => b.x === item.x && b.y === item.y))) on++;
            }
            const said = `${place.name} ${l === PHONE ? 'phone' : 'wide'} ${(on / all).toFixed(2)} seen ${v.seen.toFixed(2)} ${slope(v).toFixed(0)}°`;
            expect(on / all, said).toBeGreaterThan(0.6);
        }
    }, 60_000);
});
function sampled(o: readonly Pt[]): Pt[] {
    const x0 = Math.min(...o.map(p => p.x)), x1 = Math.max(...o.map(p => p.x)), y0 = Math.min(...o.map(p => p.y)), y1 = Math.max(...o.map(p => p.y)), out: Pt[] = [];
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
        const p = {x: x0 + ((x1 - x0) * (i + 0.5)) / 9, y: y0 + ((y1 - y0) * (j + 0.5)) / 9};
        let odd = false;
        o.forEach((a, k) => { const b = o[(k + 1) % o.length]!; if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd; });
        if (odd) out.push(p);
    }
    return out;
}

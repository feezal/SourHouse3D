// A stair in one rectangle, with winders at its bottom, its top, both or none.
import {strFromU8, unzipSync} from 'fflate';
import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {stairHoles, stairParts} from '../src/build/stairs.ts';
import {fitStair, flipStair, layoutStair, resizeStrip, stairFactsOf, stairLayoutOf, stairStrip, stairSymbol, stripStair, turnEnds, type StairEnd, type StairStrip} from '../src/geom/stairs.ts';
import {add, area, cross, dist, norm, pointInPolygon, rotate, sub} from '../src/geom/vec.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {modelGlb} from '../src/io/model-glb.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {addHouseBlock, measuresOf} from '../src/model/commands/index.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import type {HomeDoc, Pt, Stair} from '../src/model/types.ts';

const ENDS: StairEnd[] = ['left', 'straight', 'right'];
const BOTH = ENDS.flatMap(bottom => ENDS.map(top => ({bottom, top})));
const RISE = 2.75;
const strip = (more: Partial<StairStrip> = {}): StairStrip => ({start: {x: 2, y: 5}, rotation: 0, length: 4.2, width: 0.9, bottom: 'right', top: 'right', ...more});
const stair = (s: StairStrip, more: Partial<Stair> = {}): Stair => ({id: 's', levelId: 'l', ...stripStair(s), style: 'closed', railing: 'both', treads: {material: 'parquet'}, ...more});
/** a point of the rectangle: `along` it from the bottom, `aside` to the right of its middle */
const at = (s: StairStrip, along: number, aside: number): Pt => add(s.start, rotate({x: aside, y: -along}, s.rotation));
const side: Record<StairEnd, number> = {left: -1, straight: 0, right: 1};
/** the corners of an outline, without the points in the middle of a side */
const corners = (pts: readonly Pt[]): Pt[] => pts.filter((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length]!, b = pts[(i + 1) % pts.length]!;
    return Math.abs(cross(norm(sub(p, a)), norm(sub(b, p)))) > 1e-6;
});
function house(s: StairStrip): HomeDoc {
    const doc = emptyHome();
    addHouseBlock(doc, {x: 0, y: 0, w: 10, h: 8}, {full: 2, knee: null});
    doc.stairs['s'] = stair(s, {levelId: doc.levels[0]!.id});
    return doc;
}

describe.each(BOTH)('on: $bottom, off: $top', ends => {
    for (const [length, width, steps, rotation] of [[4.2, 0.9, undefined, 0], [3.6, 0.8, 15, 90], [5.05, 1.2, 18, 180], [2.4, 1, 14, 33], [1.6, 0.8, 12, 270]] as const) {
        const s = strip({...ends, length, width, rotation}), x = stair(s, steps ? {steps} : {}), l = layoutStair(x, RISE), what = `${length} × ${width}`;
        it(`${what}: the outline is the rectangle, exactly`, () => {
            const c = corners(l.outline), want = [at(s, 0, -width / 2), at(s, length, -width / 2), at(s, length, width / 2), at(s, 0, width / 2)];
            expect(c).toHaveLength(4);
            for (const p of want) expect(Math.min(...c.map(q => dist(p, q)))).toBeLessThan(2e-5);
            expect(area(l.outline)).toBeCloseTo(length * width, 9);
        });
        it(`${what}: the steps fill it, none lies on another, and they climb evenly`, () => {
            expect(l.steps).toHaveLength(l.facts.steps - 1);
            if (steps) expect(l.facts.steps).toBe(steps);
            l.steps.forEach((q, i) => expect(q.z).toBeCloseTo((RISE * (i + 1)) / l.facts.steps, 9));
            expect(l.steps.reduce((a, q) => a + area(q.polygon), 0)).toBeCloseTo(length * width, 9);
            for (let i = 0.5; i < 80; i++) for (let j = 0.5; j < 20; j++) {
                const p = at(s, (length * i) / 80 + 1e-4, width * (j / 20 - 0.5) + 1e-4);
                expect(l.steps.filter(q => pointInPolygon(p, q.polygon)).length).toBe(1);
            }
            expect(l.facts.winderInner === null).toBe(ends.bottom === 'straight' && ends.top === 'straight');
        });
        it(`${what}: one gets on and off where it was said`, () => {
            const w = width / 2;
            const on = ends.bottom === 'straight' ? at(s, 0, 0) : at(s, w, side[ends.bottom] * w), off = ends.top === 'straight' ? at(s, length, 0) : at(s, length - w, side[ends.top] * w);
            expect(dist(l.walkingLine[0]!, on)).toBeLessThan(2e-5);
            expect(dist(l.end, off)).toBeLessThan(2e-5);
            expect(dist(l.steps[0]!.front[0], l.steps[0]!.front[1])).toBeCloseTo(width, 9);
            const turn = (a: number) => ((a % 360) + 360) % 360;
            expect(x.rotation).toBeCloseTo(turn(rotation - 90 * side[ends.bottom]), 6);
            expect(l.end.rotation).toBeCloseTo(turn(rotation + 90 * side[ends.top]), 6);
            // the arrow looks out over that side
            const tip = stairSymbol(l).find(q => q.style === 'arrow')!.points[1]!;
            expect(dist(tip, off)).toBeLessThan(2e-5);
        });
        it(`${what}: read back it is the same rectangle`, () => {
            const back = stairStrip(x)!;
            expect(back).toMatchObject({...ends, length, width});
            expect(back.rotation).toBeCloseTo(rotation, 6);
            expect(dist(back.start, s.start)).toBeLessThan(2e-5);
        });
    }
    it('any other ends leave the rectangle where it is, there and back without a creep', () => {
        let s = strip({...ends, length: 4.1237, width: 0.9001, start: {x: 1.2345, y: 3.3333}});
        const was = corners(layoutStair(stair(s), RISE).outline);
        for (let k = 0; k < 5; k++) for (const other of [...BOTH, ends]) {
            s = stairStrip(stair(turnEnds(s, other)))!;
            const now = corners(layoutStair(stair(s), RISE).outline);
            for (const p of was) expect(Math.min(...now.map(q => dist(p, q)))).toBeLessThan(5e-5);
            expect([s.length, s.width]).toEqual([4.1237, 0.9001]);
        }
    });
    it('typed sizes are kept exactly, each without touching the other', () => {
        const doc = house(strip({...ends, start: {x: 5, y: 7}}));
        const type = (id: string, v: number) => measuresOf(doc, {kind: 'stair', id: 's'}).find(m => m.id === id)!.set(doc, v);
        const turned = ends.bottom !== 'straight' || ends.top !== 'straight', now = () => stairStrip(doc.stairs['s']!)!;
        type(turned ? 'length' : 'flight-0', 4.3333);
        expect(now()).toMatchObject({length: 4.3333, width: 0.9});
        type('width', 1.0101);
        expect(now()).toMatchObject({...ends, length: 4.3333, width: 1.0101});
        expect(dist(now().start, {x: 5, y: 7})).toBeLessThan(2e-5);
        if (!turned) return;
        for (const [id, v] of [['length', 4.3333], ['width', 1.0101]] as const) expect(measuresOf(doc, {kind: 'stair', id: 's'}).find(m => m.id === id)!.value).toBe(v);
        // shorter than its turns it cannot be
        type('length', 0.5);
        expect(now()).toMatchObject({width: 1.0101, length: (ends.bottom === 'straight' ? 0 : 1.0101) + (ends.top === 'straight' ? 0 : 1.0101)});
    });
    it('the floor above is open over the upper part, and there is headroom', () => {
        const doc = house(strip({...ends, start: {x: 5, y: 7}})), s = doc.stairs['s']!, hole = stairHoles(doc)[doc.levels[1]!.id]![0]!;
        expect(area(hole)).toBeGreaterThan(2);
        const l = stairLayoutOf(doc, s);
        for (const q of l.steps.slice(-6)) for (const p of q.polygon) expect(pointInPolygon(add(p, {x: (5 - p.x) * 1e-3, y: (4.9 - p.y) * 1e-3}), hole)).toBe(true);
        expect(stairFactsOf(doc, s).hints).not.toContain('headroom');
    });
    it('3D: treads without a gap in every build, nothing outside the rectangle, both ways free of railing', () => {
        for (const style of ['closed', 'open', 'solid'] as const) for (const width of [0.8, 0.95]) {
            const s = strip({...ends, width}), x = stair(s, {style}), l = layoutStair(x, RISE), parts = stairParts(x, RISE, {id: 'l', elevation: 0});
            const top = (p: Pt): number => {
                let best = -Infinity;
                const {positions: m, indices} = parts.find(q => q.key.endsWith(':treads'))!.mesh;
                for (let i = 0; i < indices.length; i += 3) {
                    const [a, b, c] = [0, 1, 2].map(k => ({x: m[indices[i + k]! * 3]!, y: m[indices[i + k]! * 3 + 2]!, z: m[indices[i + k]! * 3 + 1]!})) as [Pt & {z: number}, Pt & {z: number}, Pt & {z: number}];
                    const den = cross(sub(b, a), sub(c, a));
                    if (Math.abs(den) < 1e-12) continue;
                    const u = cross(sub(p, a), sub(c, a)) / den, v = cross(sub(b, a), sub(p, a)) / den;
                    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) best = Math.max(best, a.z + u * (b.z - a.z) + v * (c.z - a.z));
                }
                return best;
            };
            const rim = style === 'closed' ? 0.046 : style === 'open' ? 0.016 : 0.006;
            for (let a = rim; a < s.length - rim; a += 0.083) for (let b = rim - width / 2; b < width / 2 - rim; b += 0.061) {
                const p = at(s, a, b), i = l.steps.findIndex(q => pointInPolygon(p, q.polygon)), z = top(p);
                // the nose of the next step lies over this one
                const near = [l.steps[i]!.z, l.steps[i + 1]?.z].some(q => q !== undefined && Math.abs(q - z) < 0.006);
                expect(near, `${style} ${a.toFixed(3)} ${b.toFixed(3)}: ${z}`).toBe(true);
            }
            // from below no way in: a solid one has an underside everywhere, facing down
            if (style === 'solid') {
                const {positions: m, normals, indices} = parts.find(q => q.key.endsWith(':structure'))!.mesh, down: Pt[][] = [];
                for (let i = 0; i < indices.length; i += 3) {
                    const t = [0, 1, 2].map(k => indices[i + k]!), [a, b, c] = t.map(k => ({x: m[k * 3]!, y: m[k * 3 + 2]!})) as [Pt, Pt, Pt];
                    if (cross(sub(b, a), sub(c, a)) < 1e-9) continue;
                    for (const k of t) expect(normals[k * 3 + 1]!).toBeLessThan(0);
                    down.push([a, b, c]);
                }
                expect(down.reduce((q, t) => q + area(t), 0)).toBeCloseTo(s.length * width, 3);
                // it reaches the edges where one gets on and off, without a slit
                for (const e of [l.steps[0]!.front, l.steps.at(-1)!.back]) expect(down.some(t => e.every(p => t.some(q => dist(p, q) < 1e-4)))).toBe(true);
                for (let a = 0.02; a < s.length; a += 0.047) for (let b = 0.013 - width / 2; b < width / 2; b += 0.053) expect(down.some(t => pointInPolygon(at(s, a, b), t))).toBe(true);
            }
            for (const {role, key, mesh: {positions: m}} of parts) for (let i = 0; i < m.length; i += 3) {
                const local = rotate(sub({x: m[i]!, y: m[i + 2]!}, s.start), -s.rotation);
                expect(Math.max(Math.abs(local.x) - width / 2, local.y, -local.y - s.length), key).toBeLessThan(0.035);
                // only the first nose stands out, where one gets on; none comes through a string
                if (key.endsWith(':treads') && m[i + 1]! > l.steps[0]!.z + 0.05) expect(Math.max(Math.abs(local.x) - width / 2, local.y, -local.y - s.length), key).toBeLessThan(1e-4);
                if (role !== 'railing') continue;
                for (const p of [l.walkingLine[0]!, l.end]) expect(dist(p, {x: m[i]!, y: m[i + 2]!}), key).toBeGreaterThan(width / 2 - 0.08);
            }
        }
    });
});

it('mirrored it is climbed from the other side of the same rectangle', () => {
    const s = strip({bottom: 'right', top: 'straight', rotation: 90}), x = {...stair(s), ...flipStair(stair(s))};
    expect(stairStrip(x)).toMatchObject({bottom: 'left', top: 'straight', length: 4.2, width: 0.9, rotation: 90});
    expect(dist(stairStrip(x)!.start, s.start)).toBeLessThan(2e-5);
});
it('pulled at a side, the opposite one stays', () => {
    const s = strip();
    expect(resizeStrip(s, 'length', 5, -1)).toMatchObject({length: 5, start: s.start});
    expect(resizeStrip(s, 'length', 5, 1).start).toEqual({x: 2, y: expect.closeTo(5.8, 9)});
    expect(resizeStrip(s, 'width', 1.1, -1).start.x).toBeCloseTo(2.1, 9);
    expect(resizeStrip(s, 'width', 1.1, 1).start.x).toBeCloseTo(1.9, 9);
    // two turns side by side: no wider than half the length
    expect(resizeStrip(s, 'width', 3, 0)).toMatchObject({length: 4.2, width: 2.1});
});
it('a typed width leaves the side at the wall where it is', () => {
    const doc = house(strip({start: {x: 0.365 + 0.45, y: 6}})), wall = 0.365;
    const w = () => measuresOf(doc, {kind: 'stair', id: 's'}).find(m => m.id === 'width')!;
    w().set(doc, 1.1);
    const o = stairLayoutOf(doc, doc.stairs['s']!).outline;
    expect(Math.min(...o.map(p => p.x))).toBeCloseTo(wall, 4);
    expect(Math.max(...o.map(p => p.x))).toBeCloseTo(wall + 1.1, 4);
});
it('honest numbers instead of refusals: too short a rectangle says what is wrong with it', () => {
    const doc = house(strip({length: 3}));
    doc.levels.push(newLevel('x', 9));
    expect(stairFactsOf(doc, doc.stairs['s']!).hints).toEqual(expect.arrayContaining(['going', 'rule']));
});
it('other stairs are no such rectangle', () => {
    const base = stair(strip()), T = (angle: number, more = {}) => ({type: 'turn', angle, radius: 0, steps: 'winder', ...more}) as const, F = {type: 'flight', length: 2} as const;
    for (const segments of [[F, T(90), F], [T(90)], [T(90), T(90)], [T(180), F], [T(90, {steps: 'landing'}), F], [T(90, {radius: 0.1}), F], []]) expect(stairStrip({...base, segments: [...segments]})).toBeNull();
    expect(fitStair(house(strip()), base, layoutStair(base, RISE).end).segments).toEqual(base.segments);
});
it('goes out like any other stair: as a piece of its size with its hole, and as a thing in both GLB files', async () => {
    const doc = house(strip({start: {x: 5, y: 7}, top: 'left'}));
    doc.stairs['s']!.name = 'Hall stairs';
    const model = new HouseBuilder().build(doc), picture = async () => ({bytes: new Uint8Array(8), mime: 'image/png'});
    const xml = strFromU8(unzipSync(await sh3dFile(doc, model, picture))['Home.xml']!), piece = xml.match(/<pieceOfFurniture[^>]*staircaseCutOutShape[^>]*>/)![0];
    const size = ['width', 'depth'].map(k => Number(piece.match(new RegExp(` ${k}='?"?([0-9.]+)`))![1]) / 100).toSorted();
    expect(size[0]).toBeCloseTo(0.9, 1);
    expect(size[1]).toBeCloseTo(4.2, 1);
    for (const {glb} of [await modelGlb(doc, model, picture), await feezalGlb(doc, model)]) expect(strFromU8(glb)).toContain('Hall stairs');
});

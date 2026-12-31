import {describe, expect, it} from 'vitest';
import {poseOf} from '../src/build/motion.ts';
import {stairHoles} from '../src/build/stairs.ts';
import {foldingParts} from '../src/build/folding-stair.ts';
import {angleOfReach, atHatch, FOLDING, foldOf, hatchPlace, isFolding, newFolding, reachFor, resizeHatch, turnHatch} from '../src/geom/folding-stair.ts';
import {layoutStair, stairFactsOf, stairHoleOf, stairLayoutOf, flipStair} from '../src/geom/stairs.ts';
import {boundsOf, dist, pt} from '../src/geom/vec.ts';
import {worldMesh, boxOf} from '../src/io/meshes.ts';
import {readHome} from '../src/io/validate.ts';
import {measuresOf, mirror, turnStair} from '../src/model/commands/index.ts';
import type {Stair} from '../src/model/types.ts';
import {loft, withLadder} from './attic-kit.ts';
import {HouseBuilder} from '../src/build/house.ts';
import {feezalGlb} from '../src/io/feezal.ts';
import {sh3dFile} from '../src/io/sh3d-export.ts';
import {Stroll} from './walk-kit.ts';

const at = (rotation = 0, more: Partial<Stair> = {}): Stair => ({...newFolding('s', 'l', {c: pt(3, 4), rotation, length: 1.2, width: 0.7, reach: reachFor(66, 2.5)}), ...more});
const parts = (s: Stair, clear = 2.5, rise = 2.75) => foldingParts(s, rise, clear, {id: 'l', elevation: 0}, 'up');

describe('the ladder', () => {
    it('stands at the angle that was asked for, and back', () => {
        for (const a of [55, 60, 66, 72]) for (const c of [2.2, 2.5, 3.1]) expect(angleOfReach(reachFor(a, c), c)).toBeCloseTo(a, 1);
    });
    it('has treads as far apart from the floor to the last one, and lies on its lid in sections that are not longer than that', () => {
        for (const clear of [2.2, 2.5, 2.8, 3.2]) for (const [length, width] of [[1.1, 0.6], [1.2, 0.7], [1.4, 0.7]] as const) {
            const s = at(0, {width, hatch: {length, open: 1}, segments: [{type: 'flight', length: reachFor(66, clear)}]}), f = foldOf(s, clear + 0.25, clear), what = `${clear} ${length}`;
            const z = f.treads.map(t => t.z), each = z[0]!;
            z.forEach((v, i) => expect(v, what).toBeCloseTo(each * (i + 1), 9));
            expect(z.length, what).toBeGreaterThan(7);
            expect(f.sections.length, what).toBeLessThanOrEqual(4);
            // folded up nothing of it is outside the hatch or below the ceiling
            const shut = boxOf(parts({...s, hatch: {length}}, clear, clear + 0.25).filter(p => p.motion).map(p => worldMesh(p)))!, h = boundsOf(layoutStair({...s, hatch: {length}}, clear + 0.25, clear).hatch!)!;
            expect(shut.min[0], what).toBeGreaterThan(h.minX);
            expect(shut.max[0], what).toBeLessThan(h.maxX);
            expect(shut.min[2], what).toBeGreaterThan(h.minY);
            expect(shut.max[2], what).toBeLessThan(h.maxY);
            expect(shut.min[1], what).toBeGreaterThan(clear - 0.05);
        }
    });
    it('comes down onto the floor with level treads, at every angle of the plan', () => {
        for (const rotation of [0, 90, 215]) {
            const s = at(rotation), all = parts(s), treads = all.filter(p => p.ref.part === 'treads').map(p => worldMesh(p));
            const down = boxOf(all.filter(p => p.ref.part === 'structure').map(p => worldMesh(p)))!;
            expect(down.min[1]).toBeCloseTo(0, 3);
            // every tread's upper side looks up
            const f = foldOf(s, 2.75, 2.5), tops = new Set<string>();
            for (const m of treads) for (let i = 0; i < m.normals.length; i += 3) if (m.normals[i + 1]! > 0.9999) tops.add(m.positions[i + 1]!.toFixed(3));
            expect([...tops].map(Number).toSorted((a, b) => a - b).map(v => v.toFixed(2))).toEqual(f.treads.map(t => t.z.toFixed(2)));
        }
    });
    it('gets from the one to the other without a jump', () => {
        for (const p of parts(at()).filter(p => p.motion)) {
            expect(poseOf(p, 0).rotationX).toBe(0);
            let was = poseOf(p, 0);
            for (let t = 0.01; t <= 1.0001; t += 0.01) {
                const now = poseOf(p, t);
                expect(Math.hypot(...now.position.map((v, i) => v - was.position[i]!)) + Math.abs(now.rotationX - was.rotationX)).toBeLessThan(0.6);
                was = now;
            }
        }
    });
    it('belongs to the floor above as long as it is folded up, and to the storey it stands in when it is out', () => {
        const home = (open?: number) => new Set(parts(at(0, {hatch: {length: 1.2, ...(open ? {open} : {})}})).filter(p => p.motion).map(p => p.levelId));
        expect([...home()]).toEqual(['up']);
        expect([...home(1)]).toEqual(['l']);
    });
});

describe('in the house', () => {
    it('cuts the hatch and nothing more into the floor above, folded out or up', () => {
        const doc = loft(), s = withLadder(doc);
        for (const open of [1, 0]) {
            s.hatch = {length: 1.2, open};
            const [hole, ...rest] = stairHoles(doc)['attic']!, b = boundsOf(hole!)!;
            expect(rest).toEqual([]);
            expect([b.minX, b.maxX, b.minY, b.maxY].map(v => Math.round(v * 1e3) / 1e3)).toEqual([6.4, 7.6, 4.15, 4.85]);
        }
        expect(stairHoleOf(doc, {...s, cutsFloor: false})).toBeNull();
    });
    it('keeps its hatch when it is hung from the other end, turned, made longer or steeper', () => {
        const s = at(90), {c} = hatchPlace(s), stays = (x: Stair) => expect(dist(hatchPlace(x).c, c)).toBeLessThan(2e-4);
        stays({...s, ...flipStair(s)});
        expect({...s, ...flipStair(s)}.rotation).toBe(270);
        stays({...s, ...atHatch(turnHatch(turnHatch(hatchPlace(s))), s.hatch)});
        const longer = {...s, ...atHatch(resizeHatch(hatchPlace(s), 'length', 1.4, 1), s.hatch)};
        expect(dist(layoutStair(longer, 2.75, 2.5).end, layoutStair(s, 2.75, 2.5).end)).toBeLessThan(2e-4);
        const doc = loft();
        withLadder(doc);
        const m = (id: string) => measuresOf(doc, {kind: 'stair', id: 'fold'}).find(x => x.id === id)!;
        expect(m('length').value).toBe(1.2);
        expect(m('angle').value).toBeCloseTo(66, 0);
        m('angle').set(doc, 60);
        expect(m('angle').value).toBeCloseTo(60, 1);
        m('reach').set(doc, 1.35);
        expect(m('reach').value).toBe(1.35);
        m('dist-right').set(doc, 0.2);
        expect(m('dist-right').value).toBeCloseTo(0.2, 6);
        turnStair(doc, 'fold', 180);
        mirror(doc, [{kind: 'stair', id: 'fold'}], 'x');
        expect(m('length').value).toBe(1.2);
    });
    it('says what is in its way, and nothing when all is well', () => {
        const doc = loft(), hints = (c?: {x: number; y: number}, rotation?: number, more?: Partial<Stair>) => stairFactsOf(doc, withLadder(doc, more, c, rotation)).hints;
        expect(hints()).toEqual([]);
        expect(hints(pt(4.7, 4.5))).toContain('ladder-wall');
        expect(hints(pt(9.7, 4.5))).toContain('ladder-door');
        // out at the eaves nobody can stand
        expect(hints(pt(7, 2.2), 0)).toContain('ladder-head');
        doc.levels.pop();
        expect(hints()).toContain('no-attic');
    });
    it('is read again as it was written, and an older version finds an ordinary stair in it', () => {
        const doc = loft(), s = withLadder(doc);
        const {doc: back, problems} = readHome(JSON.parse(JSON.stringify(doc)));
        expect(problems).toEqual([]);
        expect(back.stairs['fold']).toEqual(s);
        expect(isFolding(s)).toBe(true);
        const {hatch: _, ...old} = s, l = layoutStair({...old, preset: 'straight'}, 2.75);
        expect(l.steps.length).toBeGreaterThan(5);
    });
});

describe('on foot', () => {
    const walk = (open: number) => {
        const doc = loft();
        withLadder(doc, {hatch: {length: FOLDING.length, ...(open ? {open} : {})}});
        return new Stroll(doc, doc.levels[1]!.id);
    };
    it('one climbs it with a click, up and down again', () => {
        const s = walk(1).enter(), up = s.editor.store.doc.levels[2]!, low = s.editor.store.doc.levels[1]!;
        s.put(pt(5, 4.5), pt(7, 4.5)).climb('fold');
        expect(s.height).toBeCloseTo(up.elevation, 2);
        expect(s.storey).toBe('Dachboden');
        s.climb('fold');
        expect(s.height).toBeCloseTo(low.elevation, 2);
    });
    it('and with the keys', () => {
        const s = walk(1).enter(), up = s.editor.store.doc.levels[2]!;
        s.put(pt(5, 4.5), pt(9, 4.5)).hold(8);
        expect(s.height).toBeCloseTo(up.elevation, 2);
    });
    it('folded up it lets nobody through: one walks under it and over it', () => {
        const s = walk(0).enter(), [, low, up] = s.editor.store.doc.levels;
        s.put(pt(5, 4.5), pt(9, 4.5)).hold(4);
        expect(s.at.x).toBeGreaterThan(8);
        expect(s.height).toBeCloseTo(low!.elevation, 2);
        s.editor.store.setLevel(up!.id);
        s.go(0.5);
        s.put(pt(5.5, 4.5), pt(9, 4.5)).hold(3);
        expect(s.at.x).toBeGreaterThan(7.8);
        expect(s.height).toBeCloseTo(up!.elevation, 2);
        expect(stairLayoutOf(s.editor.store.doc, s.editor.store.doc.stairs['fold']!).steps).toEqual([]);
    });
});

it('it goes out with the house, folded out and folded up, and comes back from its file as it was', async () => {
    for (const open of [1, undefined]) {
        const doc = loft();
        withLadder(doc, {hatch: {length: 1.2, guard: true, ...(open ? {open} : {})}, railing: 'left'});
        doc.roofWindows.w = {id: 'w', roofId: Object.keys(doc.roofs)[0]!, edge: 0, along: 5, sill: 4, width: 0.45, height: 0.73, type: 'hatch', hinge: 'left', open: 1, reveal: 'square'};
        const {glb} = await feezalGlb(doc, new HouseBuilder().build(doc)), json = new TextDecoder().decode(glb.subarray(20, 20 + new DataView(glb.buffer).getUint32(12, true)));
        expect((await sh3dFile(doc, new HouseBuilder().build(doc), async () => ({bytes: new Uint8Array(8), mime: 'image/png'}))).length).toBeGreaterThan(1000);
        expect(json).toContain('fold');
        const {doc: back} = readHome(JSON.parse(JSON.stringify(doc)));
        expect(back.stairs).toEqual(doc.stairs);
        expect(back.roofWindows).toEqual(doc.roofWindows);
    }
});

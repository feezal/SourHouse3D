import {describe, expect, it} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {roofBodies, roofSurfaces, dormerBody} from '../src/geom/roof.ts';
import {dormerDoors} from '../src/geom/dormer-doors.ts';
import {doorRoom} from '../src/geom/dormer-windows.ts';
import {doorSteps} from '../src/geom/door-steps.ts';
import {coverFaults} from '../src/geom/roof-rest.ts';
import {deckOf, freeEdges, guardLine, isFlatRoof, terraceAt} from '../src/geom/terraces.ts';
import {roomFacts} from '../src/geom/rooms.ts';
import {area, boundsOf, dist, signedArea} from '../src/geom/vec.ts';
import {readHome} from '../src/io/validate.ts';
import {makeTerrace, makeWhole, newCut, raiseForDoor, remove, removeTerrace, setDormerDoor, setDormerKind, setGuard, setOutline, terraceOfCut, terracesOn} from '../src/model/commands/index.ts';
import type {HomeDoc, Id, Pt} from '../src/model/types.ts';
import {planScene} from '../src/plan2d/scene.ts';
import {storeWith, terraceHouse} from './terrace-kit.ts';

const part = (x: number): Pt[] => [{x: 1, y: 8}, {x, y: 8}, {x, y: 11.2}, {x: 1, y: 11.2}];
const long = (e: {points: Pt[]; closed: boolean}): number => e.points.reduce((s, p, i) => s + (e.points[i + 1] ? dist(p, e.points[i + 1]!) : 0), 0);
const only = (doc: HomeDoc, roof: Id) => terracesOn(doc, roof)[0]!;
const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const z0 = (doc: HomeDoc, id: Id): number => deckOf(doc, doc.rooms[id]!)!.z;
const wash = {furniture: true, roof: true, below: true, floors: true, dimensions: false, wash: () => '#fff'};

describe('a terrace on a roof', () => {
    it('lies on all of a flat roof beside the house, on the storey one steps out of, with a guard at its free edges only', () => {
        const h = terraceHouse('flat');
        h.store.update('t', d => void makeTerrace(d, h.annex));
        const {doc} = h.store, r = only(doc, h.annex), b = boundsOf(r.polygon)!;
        expect(r).toMatchObject({levelId: h.attic, auto: false, terrace: {roofId: h.annex}});
        expect([b.minX, b.minY, b.maxX, b.maxY]).toEqual([1, 8, 6, 11.2]);
        const free = freeEdges(doc, r, z0(doc, r.id));
        // three sides, and none along the house; it ends before the gutter of the big roof
        expect(free).toHaveLength(1);
        expect(free[0]!.points).toHaveLength(4);
        expect(long(free[0]!)).toBeGreaterThan(9.5);
        expect(long(free[0]!)).toBeLessThan(11.41);
        expect(free[0]!.points.every(p => p.y > 8.2)).toBe(true);
        expect(coverFaults(doc)).toEqual([]);
        expect(roomFacts(doc, r.id)!.livingArea).toBe(0);
    });
    it('is one step to undo, and a pitched roof comes back as it was when it is removed', () => {
        for (const kind of ['shed', 'gable'] as const) {
            const h = terraceHouse(kind), was = plain(h.store.doc.roofs[h.annex]!);
            h.store.update('t', d => void makeTerrace(d, h.annex));
            const made = h.store.doc;
            expect(isFlatRoof(made.roofs[h.annex]!)).toBe(true);
            expect(Math.abs(z0(made, only(made, h.annex).id) - made.levels.find(l => l.id === h.attic)!.elevation)).toBeLessThan(0.4);
            h.store.update('back', d => void removeTerrace(d, only(made, h.annex).id));
            expect(plain(h.store.doc.roofs[h.annex]!)).toEqual(was);
            expect(terracesOn(h.store.doc, h.annex)).toEqual([]);
            h.store.undo();
            expect(h.store.doc).toBe(made);
            h.store.undo();
            expect(plain(h.store.doc.roofs[h.annex]!)).toEqual(was);
        }
    });
    it('takes a part of a pitched roof, the rest goes on beside it and is closed there, and both are one roof again', () => {
        const h = terraceHouse('shed'), was = plain(h.store.doc.roofs[h.annex]!);
        h.store.update('t', d => void makeTerrace(d, h.annex, {polygon: part(3.65), guard: {kind: 'glass'}}));
        const {doc} = h.store, flat = doc.roofs[h.annex]!, rest = flat.before!.rest!;
        expect(rest).toHaveLength(1);
        const other = doc.roofs[rest[0]!]!;
        expect(area(flat.footprint) + area(other.footprint)).toBeCloseTo(16, 3);
        expect(area(flat.footprint)).toBeCloseTo(2.65 * 3.2, 3);
        expect(other.edges.filter(e => e.type === 'slope').map(e => e.pitch)).toEqual(was.edges.filter(e => e.type === 'slope').map(e => e.pitch));
        // the cut edge has no overhang of its own over the terrace
        expect(other.edges.filter(e => e.overhang === 0.04)).toHaveLength(1);
        const r = only(doc, h.annex), free = freeEdges(doc, r, z0(doc, r.id));
        // along the end beside the remaining roof too
        expect(free.flatMap(e => e.points).filter(p => Math.abs(p.x - 3.65) < 1e-3).length).toBeGreaterThan(1);
        const parts = new HouseBuilder().build(doc).parts;
        const end = parts.filter(p => p.key.includes(':r-end'));
        expect(end.some(p => p.role === 'wall')).toBe(true);
        expect(parts.some(p => p.ref.kind === 'room' && p.ref.id === r.id && p.role === 'glass')).toBe(true);
        expect(coverFaults(doc)).toEqual([]);
        // wider, by hand: it takes more of the roof
        h.store.update('pull', d => void setOutline(d, r.id, part(4.5)));
        expect(area(h.store.doc.roofs[h.annex]!.footprint)).toBeCloseTo(3.5 * 3.2, 3);
        expect(h.store.doc.roofs[h.annex]!.before!.rest).toEqual(rest);
        h.store.update('whole', d => void makeWhole(d, r.id));
        expect(Object.keys(h.store.doc.roofs)).toHaveLength(2);
        expect(area(only(h.store.doc, h.annex).polygon)).toBeCloseTo(16, 3);
        h.store.update('smaller', d => void setOutline(d, r.id, part(3)));
        h.store.update('back', d => void removeTerrace(d, r.id));
        expect(plain(h.store.doc.roofs[h.annex]!)).toEqual(was);
        expect(Object.keys(h.store.doc.roofs)).toHaveLength(2);
    });
    it('notices a real gap beside it all the same', () => {
        const h = terraceHouse('shed');
        h.store.update('t', d => void makeTerrace(d, h.annex, {polygon: part(3.65)}));
        h.store.update('up', d => { for (const w of Object.values(d.walls)) if (w.levelId === h.ground && w.a.y > 8.5 && w.b.y > 8.5) { w.height = 2.4; w.ownHeight = true; } });
        expect(coverFaults(h.store.doc).some(f => f.kind === 'floats')).toBe(true);
    });
    it('on a flat roof a part leaves the roof as it is', () => {
        const h = terraceHouse('flat'), was = h.store.doc.roofs[h.annex]!;
        h.store.update('t', d => void makeTerrace(d, h.annex, {polygon: part(3.65)}));
        expect(h.store.doc.roofs[h.annex]).toBe(was);
        expect(only(h.store.doc, h.annex).terrace!.part).toBe(true);
    });
    it('goes along when the annex is pulled, and what stands on it with its height', () => {
        const h = terraceHouse('flat');
        h.store.update('t', d => void makeTerrace(d, h.annex));
        const id = only(h.store.doc, h.annex).id;
        h.store.update('pull', d => { d.roofs[h.annex]!.footprint = d.roofs[h.annex]!.footprint.map(p => ({x: p.x, y: p.y > 11 ? 12.2 : p.y})); });
        expect(boundsOf(h.store.doc.rooms[id]!.polygon)!.maxY).toBeCloseTo(12.2, 3);
        const up = terraceAt(h.store.doc, h.attic, {x: 3, y: 10})!.up;
        h.store.update('chair', d => { d.items['c'] = {id: 'c', levelId: h.attic, type: 'chair-wood', x: 3, y: 10, w: 0.5, d: 0.5, h: 0.9, elevation: up, rotation: 0}; });
        h.store.update('boards', d => { d.rooms[id]!.terrace!.buildUp = 0.2; });
        expect(h.store.doc.items['c']!.elevation).toBeCloseTo(terraceAt(h.store.doc, h.attic, {x: 3, y: 10})!.up, 4);
    });
    it('goes with its roof, is copied with it, and a file whose roof is missing says so', () => {
        const h = terraceHouse('flat');
        h.store.update('t', d => void makeTerrace(d, h.annex));
        const {doc} = h.store, id = only(doc, h.annex).id;
        expect(readHome(plain(doc))).toMatchObject({doc: {rooms: {[id]: {terrace: {roofId: h.annex}}}}});
        h.store.update('gone', d => void remove(d, [{kind: 'roof', id: h.annex}]));
        expect(h.store.doc.rooms[id]).toBeUndefined();
        const broken = plain(doc);
        delete broken.roofs[h.annex];
        const read = readHome(broken);
        // the room stays, as a balcony
        expect(read.doc.rooms[id]!.terrace).toBeUndefined();
        expect(read.problems.length).toBeGreaterThan(0);
    });
    it('wears a parapet, a railing of another height, or nothing', () => {
        const h = terraceHouse('flat');
        h.store.update('t', d => void makeTerrace(d, h.annex, {guard: {kind: 'parapet'}}));
        const id = only(h.store.doc, h.annex).id, builder = new HouseBuilder(), roles = () => new Set(builder.build(h.store.doc).parts.filter(p => p.ref.kind === 'room' && p.ref.id === id && p.ref.part === 'guard').map(p => p.key.split(':')[2]));
        expect([...roles()]).toEqual(['parapet', 'coping']);
        h.store.update('g', d => void setGuard(d, id, {kind: 'none'}));
        expect([...roles()]).toEqual(['curb']);
        h.store.update('g', d => void setGuard(d, id, {kind: 'glass', height: 1.1}));
        const top = Math.max(...builder.build(h.store.doc).parts.filter(p => p.ref.kind === 'room' && p.ref.id === id && p.ref.part === 'guard' && p.role === 'glass').flatMap(p => [...p.mesh.positions].filter((_, i) => i % 3 === 1)));
        expect(top - z0(h.store.doc, id)).toBeCloseTo(1.1, 1);
    });
});

describe('a door in a dormer', () => {
    it('stands on the floor or the terrace, and says what is missing when the front is too low; the pitches stay', () => {
        const h = terraceHouse('flat', 1.5), pitch = h.store.doc.roofs[h.main]!.edges;
        h.store.update('t', d => { makeTerrace(d, h.annex); d.dormers[h.left]!.kind = 'flat'; setDormerDoor(d, h.left, true); });
        const short = doorRoom(h.store.doc, h.left)!;
        expect(short).toMatchObject({door: 2.1});
        expect(short.needs).toBeGreaterThan(short.has);
        h.store.update('raise', d => void raiseForDoor(d, h.left));
        expect(doorRoom(h.store.doc, h.left)).toBeNull();
        expect(h.store.doc.dormers[h.left]!.eave).toBeCloseTo(short.needs, 2);
        expect(h.store.doc.roofs[h.main]!.edges).toBe(pitch);
        const door = [...dormerDoors(h.store.doc).values()][0]!, step = doorSteps(h.store.doc).get(h.left)!;
        expect(door.opening.height).toBeCloseTo(2.1, 3);
        expect(step.outside!.z).toBeCloseTo(z0(h.store.doc, only(h.store.doc, h.annex).id), 4);
        h.store.update('window', d => void setDormerDoor(d, h.left, false));
        expect(dormerDoors(h.store.doc).size).toBe(0);
    });
    it('is a door on the plan of the storey, and a house without one is drawn as before', () => {
        const h = terraceHouse('flat'), before = planScene(h.store.doc, h.attic, wash).nodes;
        expect(before.some(n => n.key.startsWith('dormer:') || n.key.startsWith('guard:'))).toBe(false);
        h.store.update('t', d => { makeTerrace(d, h.annex); setDormerDoor(d, h.left, true); });
        const {nodes} = planScene(h.store.doc, h.attic, wash);
        expect(nodes.find(n => n.key === `dormer:${h.left}`)!.svg).toContain('swing');
        expect(nodes.some(n => n.key.startsWith('guard:') && n.svg.length > 20)).toBe(true);
    });
});

describe('a cut in the slope', () => {
    const cutHouse = () => {
        const h = terraceHouse('flat'), c = newCut(h.store.doc, h.store.doc.roofs[h.main]!, 0, 5.5)!, room = Object.values(h.store.doc.rooms).find(r => r.auto && r.levelId === h.attic)!;
        return {h, c, room, was: roomFacts(h.store.doc, room.id)!};
    };
    it('has its floor, its walls and a door at its back, and the room gives up the area', () => {
        const {h, c, room, was} = cutHouse();
        h.store.update('c', d => { d.dormers[c.id] = c; });
        const {doc} = h.store, floor = terraceOfCut(doc, c.id)!, now = roomFacts(doc, room.id)!;
        expect(area(floor.polygon)).toBeCloseTo(c.width * c.depth!, 2);
        expect(was.area - now.area).toBeGreaterThan(c.width * c.depth!);
        expect(now.livingArea).toBeLessThan(was.livingArea);
        expect(doorRoom(doc, c.id)).toBeNull();
        expect([...dormerDoors(doc).values()][0]!.opening.height).toBeCloseTo(2.1, 3);
        const keys = new HouseBuilder().build(doc).parts.filter(p => p.ref.kind === 'dormer' && p.ref.id === c.id).map(p => p.key.split(':')[2]);
        expect(keys).toEqual(expect.arrayContaining(['r-walls', 'r-sides', 'r-sheet']));
        // in no list of roofs
        expect(roofBodies(doc).some(b => b.dormer?.id === c.id)).toBe(false);
        expect(coverFaults(doc)).toEqual([]);
        h.store.update('gone', d => void remove(d, [{kind: 'room', id: floor.id}]));
        expect(h.store.doc.dormers[c.id]).toBeUndefined();
        expect(roomFacts(h.store.doc, room.id)!.area).toBeCloseTo(was.area, 6);
    });
    it('follows its measures, becomes a dormer and a cut again', () => {
        const {h, c} = cutHouse();
        h.store.update('c', d => { d.dormers[c.id] = c; });
        h.store.update('deep', d => { d.dormers[c.id]!.depth = 2.5; d.dormers[c.id]!.width = 2; });
        expect(area(terraceOfCut(h.store.doc, c.id)!.polygon)).toBeCloseTo(5, 2);
        h.store.update('dormer', d => void setDormerKind(d, c.id, 'gable'));
        expect(terraceOfCut(h.store.doc, c.id)).toBeUndefined();
        expect(dormerBody(h.store.doc, c.id)).toBeDefined();
        h.store.update('cut', d => void setDormerKind(d, c.id, 'cut'));
        expect(terraceOfCut(h.store.doc, c.id)).toBeDefined();
        expect(readHome(plain(h.store.doc)).doc.dormers[c.id]!.kind).toBe('cut');
    });
    it('needs a guard only where the slope before it is lower than that', () => {
        const {h, c} = cutHouse();
        h.store.update('c', d => { d.dormers[c.id] = c; });
        const line = (doc: HomeDoc) => guardLine(doc, terraceOfCut(doc, c.id)!, z0(doc, terraceOfCut(doc, c.id)!.id));
        expect(line(h.store.doc).free).toEqual([]);
        h.store.update('high', d => void setGuard(d, terraceOfCut(d as HomeDoc, c.id)!.id, {height: 2.2}));
        expect(line(h.store.doc).free).toHaveLength(1);
    });
});

/** the same numbers every time */
const dice = (seed: number): (() => number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
describe('random houses', () => {
    it('terraces, cuts and doors in any size and order: no broken number, nothing lost, and the way back is clean', () => {
        const rnd = dice(41);
        for (let n = 0; n < 60; n++) {
            const h = terraceHouse((['flat', 'shed', 'gable'] as const)[n % 3], 1.2 + rnd() * 1.5), roofs = plain(h.store.doc.roofs), builder = new HouseBuilder(), pick = (): number => rnd();
            for (let k = 0; k < 7; k++) {
                const x0 = 1 + pick() * 2, x1 = x0 + 0.6 + pick() * 4, y0 = 8 + pick(), y1 = y0 + 0.6 + pick() * 3, ring = [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}], what = Math.floor(pick() * 7);
                h.store.update('x', d => {
                    const t = terracesOn(d as HomeDoc, h.annex)[0];
                    if (what === 0) makeTerrace(d, h.annex, pick() < 0.5 ? {polygon: ring} : {});
                    else if (what === 1 && t) setOutline(d, t.id, ring);
                    else if (what === 2 && t) makeWhole(d, t.id);
                    else if (what === 3) setDormerDoor(d, pick() < 0.5 ? h.left : h.right, pick() < 0.7);
                    else if (what === 4) raiseForDoor(d, h.left);
                    else if (what === 5) { const c = newCut(h.store.doc, h.store.doc.roofs[h.main]!, 0, 1 + pick() * 9, {width: 1 + pick() * 3}); if (c) d.dormers[c.id] = c; }
                    else if (t) d.roofs[h.annex]!.eave += pick() * 0.4 - 0.2;
                });
                const {doc} = h.store;
                for (const p of builder.build(doc).parts) if (p.mesh.positions.some(v => !Number.isFinite(v))) throw new Error(`${n}/${k}: ${p.key}`);
                for (const r of Object.values(doc.rooms)) if (r.terrace) { expect(r.polygon.length).toBeGreaterThan(2); expect(deckOf(doc, r)).not.toBeNull(); expect(Math.abs(signedArea(r.polygon))).toBeGreaterThan(0.01); }
                expect(readHome(plain(doc)).doc.rooms).toEqual(plain(doc.rooms));
                expect(planScene(doc, h.attic, wash).nodes.some(x => x.svg.includes('NaN'))).toBe(false);
            }
            while (h.store.doc.rooms && terracesOn(h.store.doc, h.annex)[0]) h.store.update('back', d => void removeTerrace(d, terracesOn(d as HomeDoc, h.annex)[0]!.id));
            expect(Object.keys(h.store.doc.roofs).toSorted(), `${n}`).toEqual(Object.keys(roofs).toSorted());
            expect(h.store.doc.roofs[h.annex]!.before).toBeUndefined();
            expect(area(h.store.doc.roofs[h.annex]!.footprint)).toBeCloseTo(area(roofs[h.annex]!.footprint), 3);
        }
    });
    it('a store with the reconcilers of the program reads what was written', () => {
        const h = terraceHouse('shed');
        h.store.update('t', d => void makeTerrace(d, h.annex, {polygon: part(3.65)}));
        const again = storeWith(plain(h.store.doc));
        again.update('n', d => { d.name = 'x'; });
        expect(plain(again.doc.rooms)).toEqual(plain(h.store.doc.rooms));
        expect(plain(again.doc.roofs)).toEqual(plain(h.store.doc.roofs));
    });
});

describe('a door in a dormer whose front stands in the wall of the house', () => {
    it('leaves nothing of that wall behind the door', () => {
        for (const setback of [0.1, 0.2, 0.3, 0.6]) {
            const h = terraceHouse('shed');
            h.store.update('door', d => { d.dormers[h.left]!.setback = setback; setDormerDoor(d, h.left, true); raiseForDoor(d, h.left); });
            const doc = h.store.doc, {wall, opening} = [...dormerDoors(doc).values()][0]!, mid = {x: wall.a.x + Math.sign(wall.b.x - wall.a.x) * opening.pos, y: 0}, floor = doc.levels[1]!.elevation;
            const top = new HouseBuilder().build(doc).parts.filter(p => p.ref.kind === 'wall' && doc.walls[p.ref.id]!.levelId === h.attic && doc.walls[p.ref.id]!.a.y > 7 && doc.walls[p.ref.id]!.b.y > 7).flatMap(p => {
                const out: number[] = [], q = p.mesh.positions, {indices} = p.mesh, n = indices?.length ?? q.length / 3, at = (i: number): number => (indices ? indices[i]! : i) * 3;
                for (let i = 0; i < n; i += 3) { const c = [at(i), at(i + 1), at(i + 2)], xs = c.map(k => q[k]!); if (Math.min(...xs) < mid.x - 0.01 && Math.max(...xs) > mid.x + 0.01) out.push(...c.map(k => q[k + 1]!)); }
                return out;
            });
            expect(Math.max(...top, floor), `setback ${setback}`).toBeLessThan(floor + 0.001);
        }
    });
});

it('the way out of a dormer makes no hole in the flat roof under the terrace', () => {
    const h = terraceHouse('shed');
    h.store.update('all', d => { makeTerrace(d, h.annex); setDormerDoor(d, h.left, true); raiseForDoor(d, h.left); });
    const {top} = roofSurfaces(h.store.doc), flat = top.filter(f => f.body.owner.id === h.annex).flatMap(f => f.regions), b = boundsOf(h.store.doc.roofs[h.annex]!.footprint)!;
    expect(flat.reduce((n, r) => n + area(r.outer) - r.holes.reduce((m, q) => m + area(q), 0), 0)).toBeGreaterThan((b.maxX - b.minX) * (b.maxY - b.minY));
});

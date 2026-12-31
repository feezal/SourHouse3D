// The storeys lifted apart in 3D: the roof is cut at the attic's floor, every piece goes with its storey, and comes back.
import {Ray, Vector3} from 'three';
import {describe, expect, it, vi} from 'vitest';
import {HouseBuilder} from '../src/build/house.ts';
import {isCutFace, Layers} from '../src/build/layers.ts';
import type {Part} from '../src/build/types.ts';
import {bottomOf, topOf} from '../src/geom/level-cut.ts';
import {roofCuts} from '../src/geom/roof-storeys.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {pt} from '../src/geom/vec.ts';
import {addWallChain} from '../src/model/commands/index.ts';
import {newLevel} from '../src/model/doc.ts';
import type {EntityRef, HomeDoc, Id, Pt} from '../src/model/types.ts';
import type {HouseScene} from '../src/view3d/scene.ts';
import {addRoof, furnish, garage, hips, house, tall} from './lids-kit.ts';
import {Stroll} from './walk-kit.ts';

function show(doc: HomeDoc, settings: Parameters<Stroll['editor']['set']>[0] = {levels: 'exploded'}) {
    const {editor, house: scene} = new Stroll(doc, doc.levels[0]!.id);
    editor.set({camera: 'orbit', showRoof: true, ...settings});
    // at eye level no wall gives way
    const eye = new Vector3(5, 0, 45);
    const settle = (steps = 4, still = true): void => { scene.sync(); scene.applyVisibility(); for (let i = 0; i < steps; i++) { scene.aimWalls(eye); scene.animate(0.02, still); } };
    settle();
    const bottom = (kind: EntityRef['kind'], id: Id): number => scene.bounds([{kind, id}]).min.y;
    const down = (x: number, z: number) => scene.pick(new Ray(new Vector3(x, 60, z), new Vector3(0, -1, 0)));
    return {editor, scene, settle, bottom, down, eye};
}
const count = (s: HouseScene): number => { let n = 0; s.root.traverse(o => { if (o.userData.entry) n++; }); return n; };
/** m² of all their faces */
function area(parts: readonly Part[]): number {
    let a = 0;
    for (const {mesh: {positions: p, indices}} of parts) for (let i = 0; i < indices.length; i += 3) {
        const [u, v, w] = [0, 1, 2].map(k => new Vector3().fromArray(p, indices[i + k]! * 3)) as [Vector3, Vector3, Vector3];
        a += v.sub(u).cross(w.sub(u)).length() / 2;
    }
    return a;
}
/** how much higher these are drawn than in the whole house */
function lifted(doc: HomeDoc, refs: [EntityRef['kind'], Id][]): number[] {
    const apart = show(doc), whole = show(doc, {levels: 'all'});
    return refs.map(([k, id]) => Math.round((apart.bottom(k, id) - whole.bottom(k, id)) * 1000) / 1000);
}
const gable = (doc: HomeDoc): Id => Object.values(doc.walls).find(w => w.levelId === doc.levels[1]!.id && w.a.x < 1 && w.b.x < 1)!.id;
const wallOn = (doc: HomeDoc, levelId: Id): Id => Object.values(doc.walls).find(w => w.levelId === levelId)!.id;

/** The faces that close a cut, by the whole word of the key: the random id of a wall may have these three letters in it as well. */
const isLid = (p: Part): boolean => /:(r-)?cut:/.test(p.key);
const wholeHouses = (): HomeDoc[] => [furnish(house()), tall(), furnish(garage(house())), hips()];
/** All of the roof is there, once, and both sides of each cut are closed. */
function expectWhole(doc: HomeDoc): void {
    const {parts} = new HouseBuilder().build(doc), layers = new Layers();
    layers.make(doc, parts, false);
    const cuts = [...roofCuts(doc).values()][0]!, tiles = (list: readonly Part[]) => list.filter(p => p.role !== 'item' && !isLid(p) && !p.node);
    expect(area(tiles(layers.parts))).toBeCloseTo(area(tiles(parts)), 3);
    for (const p of layers.parts) if (/^(roof|dormer):[^:]+:r-(?!snow)/.test(p.key)) {
        const i = doc.levels.findIndex(l => l.id === p.levelId), next = cuts.find(c => doc.levels.findIndex(l => l.id === c.levelId) > i), own = cuts.find(c => c.levelId === p.levelId);
        if (next && !p.key.includes('downpipes')) expect(topOf(p.mesh), p.key).toBeLessThan(next.y + 0.1);
        if (own) expect(bottomOf(p.mesh), p.key).toBeGreaterThan(own.y - 1e-3);
    }
    const lids = layers.parts.filter(isLid);
    expect(lids.length).toBeGreaterThan(0);
    // a ray up through the section of the roof meets its closed face before it comes to the tiles
    const at = (side: string): number => area(lids.filter(p => p.key.endsWith(side)));
    expect(at(':top')).toBeCloseTo(at(':under'), 3);
}

describe('storeys lifted apart', () => {
    it('the eaves stay with the upper storey, the ridge goes up with the attic, and what is on the roof goes whole', () => {
        const doc = furnish(house());
        expect(lifted(doc, [
            ['wall', wallOn(doc, doc.levels[1]!.id)], ['wall', wallOn(doc, 'attic')], ['item', 'sofa'],
            ['roof', 'main'], ['dormer', 'd1'], ['dormer', 'd2'], ['roofWindow', 'rw'], ['item', 'stack'],
        ])).toEqual([3.6, 7.2, 3.6, 3.6, 3.6, 3.6, 3.6, 7.2]);
        const {scene} = show(doc), whole = show(doc, {levels: 'all'}).scene;
        for (const ref of [{kind: 'roof', id: 'main'}, {kind: 'wall', id: gable(doc)}] as const) expect(scene.bounds([ref]).max.y - whole.bounds([ref]).max.y).toBeCloseTo(7.2, 5);
        // a low window goes with the eaves, one that lies higher goes with the ridge
        doc.roofWindows.rw = {...doc.roofWindows.rw!, sill: 2.8};
        expect(lifted(doc, [['roofWindow', 'rw']])).toEqual([7.2]);
    });
    it('a chimney that comes up through the house stays, only the metal around it goes', () => {
        const doc = furnish(house()), {scene} = show(doc);
        expect(scene.liftOf({kind: 'item', id: 'flue'})).toBe(0);
        const at = (key: string) => scene.meshesOf({kind: 'item', id: 'flue'}).find(m => m.name.endsWith(key))!.matrixWorld.elements[13];
        scene.root.updateMatrixWorld(true);
        expect(at(':flashing')).toBeCloseTo(7.2, 6);
        expect(lifted(doc, [['item', 'flue']])).toEqual([0]);
    });
    it('without an attic everything stays where it was, and so does a low roof beside the house', () => {
        const plain = furnish(house({attic: false}));
        expect(lifted(plain, [['roof', 'main'], ['dormer', 'd1'], ['item', 'stack']])).toEqual([3.6, 3.6, 3.6]);
        expect(lifted(garage(house()), [['roof', 'garage'], ['roof', 'main']])).toEqual([0, 3.6]);
    });
    it('a tall roof is cut twice, and the storeys go apart in even steps', () => {
        const doc = tall(), {scene, down} = show(doc);
        expect(doc.levels.map(l => scene.lift(l.id))).toEqual([0, 3.6, 7.2]);
        expect([0.4, 2, 4].map(z => down(5, z)!.lift)).toEqual([0, 3.6, 7.2]);
        const {elevation, eave} = {...doc.levels[0]!, ...doc.roofs.main!};
        expect([eave, 3.5, 7].map(h => scene.liftOf({kind: 'roof', id: 'main'}, elevation + h))).toEqual([0, 3.6, 7.2]);
    });
    it('the pieces are the whole roof: nothing is missing, nothing is there twice, and the cuts are closed', () => {
        for (const doc of wholeHouses()) expectWhole(doc);
    });
    it('and they are so whatever the walls are called', () => {
        // the ids are drawn by lot, and now and then one spells the word the closing faces have in their keys: here all of them do
        let n = 0;
        const lot = vi.spyOn(crypto, 'getRandomValues').mockImplementation(bytes => {
            const b = bytes as unknown as Uint8Array;
            b.fill(0);
            b.set([2, 18, 17, n >> 10 & 31, n >> 5 & 31, n & 31]);
            n++;
            return bytes;
        });
        try {
            for (const doc of wholeHouses()) {
                expect(Object.keys(doc.walls).every(id => id.startsWith('wall-cut'))).toBe(true);
                expectWhole(doc);
            }
        } finally { lot.mockRestore(); }
    });
    it('the boards of a roof that is a triangle are not up there a second time', () => {
        const doc = house({attic: false}), upper = doc.levels[1]!;
        delete doc.roofs.main;
        doc.levels.push({...newLevel('Dachboden', upper.elevation + upper.height + upper.slab), id: 'attic'});
        addWallChain(doc, 'attic', [pt(3, 3), pt(7, 3), pt(7, 6), pt(3, 6), pt(3, 3)]);
        // hipped at one end and drawn as single slopes: the end is a triangle, its point meets the ridge of the other two, where a splinter of its boards is left
        const slope = (id: Id, footprint: Pt[], eaveEdge: number): void => {
            addRoof(doc, id, upper.id, footprint, 0.1, 'shed', {pitch: 51, eaveEdge}, {overhang: 0, overhangGable: 0, thickness: 0.25});
            doc.roofs[id]!.edges = footprint.map((_, k) => ({type: k === eaveEdge ? 'slope' : 'gable', pitch: 51}));
        };
        slope('side1', [pt(0.1, 8.5), pt(4.3, 4.3), pt(10.1, 4.3), pt(10.1, 8.5)], 3);
        slope('side2', [pt(0.1, 0.1), pt(10.1, 0.1), pt(10.1, 4.3), pt(4.3, 4.3)], 0);
        slope('side3', [pt(0.1, 0.1), pt(4.3, 4.3), pt(0.1, 8.5)], 2);
        reconcileRooms(doc, doc);
        const layers = new Layers(), y = roofCuts(doc).get('side3')![0]!.y;
        layers.make(doc, new HouseBuilder().build(doc).parts, false);
        const {parts} = layers;
        for (const p of parts) if (p.ref.kind === 'roof' && p.levelId === 'attic') expect(bottomOf(p.mesh), p.key).toBeGreaterThan(y - 1e-4);
        expect(parts.filter(p => p.ref.id === 'side3' && p.ref.part === 'trim' && p.levelId === upper.id).length).toBeGreaterThan(0);
    });
    it('the section of a roof is as thick as the roof', () => {
        // 45°, 10 m and two overhangs long, 28 cm square to the slope: two strips
        const doc = house(), {parts} = new HouseBuilder().build(doc), layers = new Layers();
        layers.make(doc, parts, false);
        const main = doc.roofs.main!, long = 10 + 2 * main.overhangGable!;
        expect(area(layers.parts.filter(p => isCutFace(p) && p.key.endsWith(':top')))).toBeCloseTo(2 * long * main.thickness * Math.SQRT2, 2);
    });
    it('a ray finds the roof and the dormer where they are drawn, and says how much higher that is', () => {
        const doc = furnish(house()), a = show(doc), b = show(doc, {levels: 'all'});
        for (const [x, z] of [[5, 2.5], [5, 8.5], [7, 8], [3, 3.6]] as const) {
            const p = a.down(x, z)!, q = b.down(x, z)!;
            expect(p.ref).toEqual(q.ref);
            expect(p.point.y - p.lift).toBeCloseTo(q.point.y, 5);
            expect(p.lift).toBeCloseTo(q.point.y < doc.levels[2]!.elevation - doc.levels[2]!.slab ? 3.6 : 7.2, 6);
        }
    });
    it('its picture holds the roof up there, also before it has arrived', () => {
        const doc = furnish(house()), v = show(doc), top = Math.max(...v.scene.outline().map(p => p.y));
        expect(top).toBeCloseTo(v.scene.bounds([{kind: 'roof', id: 'main'}]).max.y, 1);
        const w = show(doc, {levels: 'all'});
        w.editor.set({levels: 'exploded'});
        w.settle(1, false);
        expect(w.scene.liftOf({kind: 'roof', id: 'main'}, 7)).toBeLessThan(5);
        expect(Math.max(...w.scene.outline().map(p => p.y))).toBeCloseTo(top, 5);
    });
    it('a wall gives way where the roof over it has gone up, not under the slopes that stay', () => {
        const doc = house(), {scene, settle, eye} = show(doc);
        eye.y = 40;
        settle();
        const eaves = Object.values(doc.walls).find(w => w.levelId === doc.levels[1]!.id && w.a.y > 8 && w.b.y > 8)!, inner = Object.values(doc.walls).find(w => w.levelId === doc.levels[1]!.id && w.a.y === 4.5 && w.b.y === 4.5)!, up = Object.values(doc.walls).find(w => w.levelId === 'attic' && w.a.y > 5 && w.b.y > 5)!;
        const top = (id: Id) => { const m = scene.meshesOf({kind: 'wall', id}).find(x => x.userData.entry)!; m.geometry.computeBoundingBox(); return m.geometry.boundingBox!.max.y; };
        expect(top(inner.id) - doc.levels[1]!.elevation).toBeLessThan(0.3);
        expect(top(eaves.id) - doc.levels[1]!.elevation).toBeGreaterThan(0.5);
        expect(top(up.id) - doc.levels[2]!.elevation).toBeGreaterThan(0.5);
    });
    it('together again nothing is left of it; there and back it moves in steps', () => {
        const doc = furnish(house()), v = show(doc, {levels: 'all'}), meshes = () => v.scene.model!.parts.length - count(v.scene), before = v.bottom('roof', 'main');
        v.editor.set({levels: 'exploded'});
        v.settle(1, false);
        expect(v.bottom('roof', 'main') - before).toBeGreaterThan(0.1);
        expect(v.bottom('roof', 'main') - before).toBeLessThan(6);
        expect(meshes()).toBeLessThan(0);
        v.settle();
        v.editor.set({levels: 'all'});
        v.settle(1, false);
        expect(v.bottom('roof', 'main') - before).toBeGreaterThan(0.1);
        v.settle();
        expect(v.bottom('roof', 'main')).toBeCloseTo(before, 9);
        expect(meshes()).toBe(0);
        // the very forms of the model again, no copies
        expect(v.scene.meshesOf({kind: 'roof', id: 'main'}).every(m => v.scene.model!.parts.includes((m.userData.entry as {part: Part}).part))).toBe(true);
    });
    it('hidden, the roof is gone with all that lies on it, and comes back up there', () => {
        const doc = furnish(house()), v = show(doc, {levels: 'exploded', showRoof: false});
        expect(v.down(5, 2.5)?.ref.kind).not.toBe('roof');
        expect(v.scene.meshesOf({kind: 'roofWindow', id: 'rw'})).toHaveLength(0);
        expect(v.scene.meshesOf({kind: 'item', id: 'stack'})).toHaveLength(0);
        v.editor.set({showRoof: true});
        v.settle();
        expect(v.down(5, 3.4)).toMatchObject({ref: {kind: 'roof', id: 'main'}, lift: 7.2});
    });
    it('in the middle of a drag the roof keeps its storey, afterwards it goes where it belongs', () => {
        const v = show(house()), {store} = v.editor;
        store.begin('x');
        store.preview(d => { for (const w of Object.values(d.walls)) if (w.levelId === 'attic') for (const p of [w.a, w.b]) p.x += 40; });
        v.settle();
        expect(v.scene.liftOf({kind: 'roof', id: 'main'}, 7)).toBeCloseTo(7.2, 6);
        store.commit();
        v.settle();
        expect(v.scene.liftOf({kind: 'roof', id: 'main'}, 7)).toBeCloseTo(3.6, 6);
        store.undo();
        v.settle();
        expect(v.scene.liftOf({kind: 'roof', id: 'main'}, 7)).toBeCloseTo(7.2, 6);
    });
});

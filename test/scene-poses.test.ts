// What moves keeps its key when it becomes something that does not, and the other way round: the 3D view as it was changed step by step has to be
// the one that is built anew.
import {Box3, type Mesh, Vector3} from 'three';
import {describe, expect, it} from 'vitest';
import {openingDefaults, openingSpecs} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {roofPreset, roofWindowDefaults} from '../src/geom/roof.ts';
import {newFolding} from '../src/geom/folding-stair.ts';
import {addLevel, addRectangle, setOpeningType, setSlide} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import type {HomeDoc, OpeningType} from '../src/model/types.ts';
import type {HouseScene} from '../src/view3d/scene.ts';
import {Stroll} from './walk-kit.ts';

/** every part with the room it takes in the world */
function places(scene: HouseScene): Map<string, number[]> {
    const out = new Map<string, number[]>();
    scene.root.updateMatrixWorld(true);
    scene.root.traverse(o => {
        if (!o.userData.entry) return;
        const mesh = o as Mesh, box = new Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as never).applyMatrix4(mesh.matrixWorld);
        out.set(mesh.name, [...box.min.toArray(), ...box.max.toArray()].map(v => Math.round(v * 1000) / 1000 + 0));
    });
    return out;
}
function start() {
    const doc = emptyHome(), levelId = doc.levels[0]!.id;
    addRectangle(doc, levelId, {x: 0, y: 0, w: 12, h: 8}, {thickness: 0.3});
    reconcileRooms(doc, emptyHome());
    const wall = Object.values(doc.walls).find(w => w.a.y < 1 && w.b.y < 1)!;
    doc.openings.o = {id: 'o', wallId: wall.id, ...openingDefaults('terrace-sliding'), pos: 6, width: 6, sashes: 4};
    const top = addLevel(doc, 'above'), footprint = [{x: 0, y: 0}, {x: 12, y: 0}, {x: 12, y: 8}, {x: 0, y: 8}];
    doc.roofs.r = {id: 'r', levelId: top, footprint, ...roofPreset('gable', footprint, {ridge: 'x'}), eave: 1, thickness: 0.28, overhang: 0.5, overhangGable: 0.3, covering: {material: 'roof-tiles'}};
    doc.roofWindows.w = {id: 'w', ...roofWindowDefaults(doc.roofs.r, 0, 6)!, open: 0.5};
    doc.stairs.s = newFolding('s', levelId, {c: {x: 6, y: 5}, rotation: 0, length: 1.2, width: 0.7, reach: 1.4});
    const walk = new Stroll(doc, levelId), {editor, house: scene} = walk;
    editor.set({camera: 'orbit', showRoof: true, levels: 'all'});
    const settle = (): void => { scene.sync(); for (let i = 0; i < 3; i++) scene.animate(5, true); };
    settle();
    const check = (what: string): void => {
        settle();
        const fresh = new Stroll(editor.store.doc, levelId);
        fresh.editor.set({camera: 'orbit', showRoof: true, levels: 'all'});
        fresh.house.sync();
        expect(Object.fromEntries(places(scene)), what).toEqual(Object.fromEntries(places(fresh.house)));
    };
    return {editor, scene, walk, check, change: (what: string, recipe: (d: HomeDoc) => void) => { editor.store.update(what, recipe); check(what); }};
}

describe('parts that move, in the 3D view', () => {
    it('a sliding window with fewer leaves, and with more again, also by undo', () => {
        const {editor, check, change} = start();
        change('two leaves', d => void Object.assign(d.openings.o!, {sashes: 2, width: 3}));
        change('four again', d => void Object.assign(d.openings.o!, {sashes: 4, width: 6, pos: 5}));
        editor.store.undo();
        check('undo');
        editor.store.undo();
        check('undo twice');
        editor.store.redo();
        check('redo');
    });
    it('a door that becomes every other kind, with every shutter and every way to slide', () => {
        const {change} = start(), types = Object.keys(openingSpecs) as OpeningType[];
        for (const [i, type] of [...types, ...types.toReversed()].entries()) {
            change(type, d => { setOpeningType(d, 'o', type); d.openings.o!.open = i % 2 ? 0.7 : 0; });
            if (type === 'door-sliding') for (const run of ['rail', 'barn', 'covered', 'pocket', 'niche'] as const) change(run, d => setSlide(d.openings.o!, {run}));
            if (type === 'window') for (const kind of ['roller', 'hinged', 'awning', 'venetian'] as const) change(kind, d => void (d.openings.o!.shutter = {kind, closed: 0.6}));
        }
    });
    it('a roof window and a hatch, an attic stair folded up, a door that was open for whoever walked', () => {
        const {change, editor, walk, check} = start();
        for (const hinge of [undefined, 'left', 'right', 'top'] as const) change(`hatch ${hinge}`, d => void Object.assign(d.roofWindows.w!, {type: 'hatch', hinge}));
        change('window', d => { delete d.roofWindows.w!.type; delete d.roofWindows.w!.hinge; });
        change('folded up', d => { delete d.stairs.s!.hatch!.open; });
        editor.store.update('door', d => void Object.assign(d.openings.o!, openingDefaults('door')));
        walk.house.sync();
        for (let i = 0; i < 60; i++) walk.house.openDoors(new Vector3(6, 0, 0.9), new Vector3(0, 0, -1), 0.05, false);
        editor.store.update('passage', d => setOpeningType(d, 'o', 'terrace-sliding'));
        walk.house.sync();
        for (let i = 0; i < 90; i++) walk.house.openDoors(null, new Vector3(), 0.05, false);
        check('walked through');
    });
});

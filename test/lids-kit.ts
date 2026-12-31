// Invented houses for the question which storey a roof goes up with. Also loaded by the browser tests.
import {throughRoof} from '../src/geom/on-roof.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {dormerDefaults, roofPreset, roofWindowDefaults, type RoofPresetOptions} from '../src/geom/roof.ts';
import {pt} from '../src/geom/vec.ts';
import {addHouseBlock, addWallChain} from '../src/model/commands/index.ts';
import {emptyHome, newLevel} from '../src/model/doc.ts';
import type {HomeDoc, Id, Item, Pt, Roof} from '../src/model/types.ts';

const rect = (x: number, y: number, w: number, d: number): Pt[] => [pt(x, y), pt(x + w, y), pt(x + w, y + d), pt(x, y + d)];

/** Ground floor and an upper storey under a gable roof that belongs to the upper one; `attic`: a storey more under the same roof, 'open': with a single wall in it. 10 × 9 m, ridge along x. */
export function house({attic = true, pitch = 45, knee = 0.75}: {attic?: boolean | 'open'; pitch?: number; knee?: number} = {}): HomeDoc {
    const doc = emptyHome();
    addHouseBlock(doc, {x: 0, y: 0, w: 10, h: 9}, {full: 1, knee, pitch});
    const [ground, upper] = doc.levels as [HomeDoc['levels'][number], HomeDoc['levels'][number]], main = Object.values(doc.roofs)[0]!;
    delete doc.roofs[main.id];
    doc.roofs.main = {...main, id: 'main', downpipes: true, snowGuards: 'lattice'};
    for (const l of [ground, upper]) addWallChain(doc, l.id, [pt(0, 4.5), pt(10, 4.5)]);
    if (attic) {
        const l = {...newLevel('Dachboden', upper.elevation + upper.height + upper.slab), id: 'attic'};
        doc.levels.push(l);
        addWallChain(doc, l.id, attic === 'open' ? [pt(5, 3), pt(5, 6)] : [...rect(0.18, 3, 9.64, 3), pt(0.18, 3)]);
    }
    reconcileRooms(doc, doc);
    return doc;
}

/** Everything a roof can carry: dormers, a window, two chimneys (one up through the storeys), a dish, panels. */
export function furnish(doc: HomeDoc): HomeDoc {
    const roof = doc.roofs.main!;
    doc.dormers.d1 = {id: 'd1', ...dormerDefaults(roof, 2, 3, 'gable')!};
    doc.dormers.d2 = {id: 'd2', ...dormerDefaults(roof, 2, 7, 'shed')!};
    doc.roofWindows.rw = {id: 'rw', ...roofWindowDefaults(roof, 0, 2)!};
    const put = (id: Id, type: string, x: number, y: number, w: number, d: number, h: number, more: Partial<Item> = {}): void => {
        doc.items[id] = {id, type, levelId: roof.levelId, x, y, w, d, h, elevation: 0, rotation: 0, ...more};
    };
    put('stack', 'chimney', 3, 3.6, 0.5, 0.5, 1);
    Object.assign(doc.items.stack!, throughRoof(doc, doc.items.stack!));
    put('flue', 'chimney', 7.5, 3.4, 0.5, 0.5, 1, {levelId: doc.levels[0]!.id});
    Object.assign(doc.items.flue!, throughRoof(doc, doc.items.flue!, 0.8, 0));
    put('sofa', 'sofa-slim', 5, 2, 2, 0.9, 0.8);
    return doc;
}

export function addRoof(doc: HomeDoc, id: Id, levelId: Id, footprint: Pt[], eave: number, kind: Parameters<typeof roofPreset>[0], options: RoofPresetOptions = {}, more: Partial<Roof> = {}): void {
    doc.roofs[id] = {id, levelId, footprint, ...roofPreset(kind, footprint, options), eave, thickness: 0.2, overhang: 0.3, overhangGable: 0.2, covering: {material: 'roof-tiles'}, ...more};
}

/** A garage at the gable, with a low roof leaning against the house. */
export function garage(doc: HomeDoc): HomeDoc {
    const l = doc.levels[0]!;
    addWallChain(doc, l.id, [pt(10, 1), pt(14, 1), pt(14, 7), pt(10, 7)]);
    // its high side is well over the floor of the upper storey
    addRoof(doc, 'garage', l.id, rect(9.82, 1, 4.18, 6), 2.3, 'shed', {pitch: 20, eaveEdge: 1});
    reconcileRooms(doc, doc);
    return doc;
}

/** Two whole storeys and an attic under a tall roof that begins on the ground floor. */
export function tall(): HomeDoc {
    const doc = house({attic: false}), [ground, upper] = doc.levels as [HomeDoc['levels'][number], HomeDoc['levels'][number]];
    delete doc.roofs.main;
    for (const w of Object.values(doc.walls)) if (w.levelId === upper.id) delete doc.walls[w.id];
    addWallChain(doc, upper.id, [...rect(0.18, 2.2, 9.64, 4.6), pt(0.18, 2.2)]);
    doc.levels.push({...newLevel('Dachboden', upper.elevation + upper.height + upper.slab), id: 'attic'});
    addWallChain(doc, 'attic', [...rect(0.18, 3.6, 9.64, 1.8), pt(0.18, 3.6)]);
    addRoof(doc, 'main', ground.id, rect(0, 0, 10, 9), 1.2, 'gable', {pitch: 60, ridge: 'x'}, {thickness: 0.28, gutters: true});
    reconcileRooms(doc, doc);
    return doc;
}

/** A hip roof made of three that run into each other, steep, the eaves nearly on the floor of the upper storey, an attic under it, and dormers whose ridges are far over the attic's floor. */
export function hips(): HomeDoc {
    const doc = emptyHome();
    addHouseBlock(doc, {x: 0, y: 0, w: 14, h: 9}, {full: 1, knee: 0.1, pitch: 51});
    const [ground, upper] = doc.levels as [HomeDoc['levels'][number], HomeDoc['levels'][number]];
    doc.roofs = {};
    for (const l of [ground, upper]) {
        addWallChain(doc, l.id, [pt(0, 4.5), pt(14, 4.5)]);
        addWallChain(doc, l.id, [pt(1.5, 9), pt(1.5, 12), pt(7.5, 12), pt(7.5, 9)]);
        addWallChain(doc, l.id, [pt(9, 0), pt(9, -2), pt(13, -2), pt(13, 0)]);
    }
    doc.levels.push({...newLevel('Dachboden', upper.elevation + upper.height + upper.slab), id: 'attic'});
    addWallChain(doc, 'attic', [...rect(3, 3, 8, 3), pt(3, 3)]);
    const more = {thickness: 0.28, overhang: 0.5, gutters: true, downpipes: true, snowGuards: 'lattice'} as const;
    addRoof(doc, 'main', upper.id, rect(-0.18, -0.18, 14.36, 9.36), 0.1, 'hip', {pitch: 51}, more);
    addRoof(doc, 'south', upper.id, rect(1.32, 5, 6.36, 7.18), 0.1, 'hip', {pitch: 51}, more);
    addRoof(doc, 'north', upper.id, rect(8.82, -2.18, 4.36, 6), 0.1, 'hip', {pitch: 51}, more);
    const dormer = (id: Id, roof: Id, edge: number, along: number, kind: 'gable' | 'hip' | 'shed', by: Partial<HomeDoc['dormers'][string]> = {}): void => { doc.dormers[id] = {id, ...dormerDefaults(doc.roofs[roof]!, edge, along, kind)!, ...by}; };
    dormer('d1', 'main', 0, 4, 'gable', {width: 3, eave: 2.5, pitch: 51});
    dormer('d2', 'main', 2, 3, 'hip', {width: 2.6, eave: 2.4, pitch: 51});
    dormer('d3', 'south', 2, 3.2, 'gable', {width: 2.4, eave: 2.6, pitch: 51});
    dormer('d4', 'main', 1, 4.7, 'shed', {width: 2.2});
    reconcileRooms(doc, doc);
    return doc;
}

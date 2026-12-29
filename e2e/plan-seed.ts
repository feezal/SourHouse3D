// A small invented house for the plan's tests and pictures. Ids are readable, so that tests can name things.
import {emptyHome, newLevel} from '../src/model/doc.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import type {HomeDoc, Item, Opening, OpeningType, Pt, Room, Wall} from '../src/model/types.ts';

const OUT = 0.365, IN = 0.115;

export function planSeed(): HomeDoc {
    const doc = emptyHome('Musterhaus');
    const eg = doc.levels[0]!;
    eg.id = 'eg';
    const og = {...newLevel('Dachgeschoss', 2.75), id: 'og'};
    doc.levels.push(og);

    const wall = (id: string, ax: number, ay: number, bx: number, by: number, thickness: number, levelId = 'eg'): void => {
        doc.walls[id] = {id, levelId, a: {x: ax, y: ay}, b: {x: bx, y: by}, thickness} satisfies Wall;
    };
    const opening = (id: string, wallId: string, type: OpeningType, pos: number, width: number, more: Partial<Opening> = {}): void => {
        doc.openings[id] = {...openingDefaults(type), id, wallId, pos, width, ...more};
    };
    const room = (id: string, name: string, polygon: Pt[], levelId = 'eg'): void => {
        doc.rooms[id] = {id, name, levelId, polygon, auto: true, floor: {material: 'parquet'}, ceiling: {material: 'paint'}} satisfies Room;
    };
    const item = (id: string, type: string, x: number, y: number, w: number, d: number, h: number, rotation = 0, more: Partial<Item> = {}): void => {
        doc.items[id] = {id, levelId: 'eg', type, x, y, w, d, h, rotation, elevation: 0, ...more};
    };
    const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}];

    // ground floor: 10 × 8 m outside; clockwise, so the left sides look outwards
    const o = OUT / 2, W = 10 - o, H = 8 - o;
    wall('n', o, o, W, o, OUT);
    wall('e', W, o, W, H, OUT);
    wall('s', W, H, o, H, OUT);
    wall('w', o, H, o, o, OUT);
    wall('mid', o, 3.6, W, 3.6, 0.175);
    wall('hall-w', 4, 3.6, 4, o, IN);
    wall('hall-e', 6.4, 3.6, 6.4, o, IN);
    wall('kitchen', 6.4, 3.6, 6.4, H, IN);

    opening('front', 'n', 'door-front', 5.2 - o, 1.01, {flipSide: true});
    opening('win-office', 'n', 'window', 2.1, 1.51, {flipSide: true});
    opening('win-bath', 'n', 'window', 8.0, 0.76, {flipSide: true});
    opening('win-w', 'w', 'window', 5.5, 1.26, {flipSide: true});
    opening('win-e', 'e', 'window', 5.5, 1.51, {flipSide: true});
    opening('terrace', 's', 'terrace-sliding', 6.5, 2.76, {flipSide: true, height: 2.2});
    opening('win-kitchen', 's', 'terrace', 1.75, 1.01, {flipSide: true, height: 2.2});
    opening('d-office', 'hall-w', 'door', 0.8, 0.885);
    opening('d-bath', 'hall-e', 'door', 0.8, 0.76, {flipSide: true, flipHinge: true});
    opening('d-living', 'mid', 'door-double', 4.4, 1.4, {flipSide: true});
    opening('d-kitchen', 'kitchen', 'passage', 2.4, 1.2);

    room('r-office', 'Arbeiten', box(OUT, OUT, 4 - IN / 2, 3.5125));
    room('r-hall', 'Diele', box(4 + IN / 2, OUT, 6.4 - IN / 2, 3.5125));
    room('r-bath', 'Bad', box(6.4 + IN / 2, OUT, 10 - OUT, 3.5125));
    room('r-living', 'Wohnen', box(OUT, 3.6875, 6.4 - IN / 2, 8 - OUT));
    room('r-kitchen', 'Küche', box(6.4 + IN / 2, 3.6875, 10 - OUT, 8 - OUT));

    item('sofa', 'sofa-3', 0.86, 5.9, 2.3, 0.95, 0.8, -90);
    item('rug', 'rug', 2.4, 5.9, 2.0, 1.6, 0.01);
    item('coffee', 'table-coffee', 2.4, 5.9, 1.1, 0.6, 0.4, 90);
    item('armchair', 'armchair', 4.3, 5.4, 0.98, 0.92, 0.8, 60);
    item('bookcase', 'bookcase-modular', 5.9, 3.83, 0.8, 0.28, 2.02);
    item('table', 'table-dining', 8, 5.6, 1.8, 0.9, 0.75);
    [7.5, 8.5].forEach((x, i) => {
        item(`chair-n${i}`, 'chair-wood', x, 4.95, 0.5, 0.5, 0.8);
        item(`chair-s${i}`, 'chair-wood', x, 6.25, 0.5, 0.5, 0.8, 180);
    });
    item('desk', 'desk', 1.6, 0.7, 1.4, 0.65, 0.74, 180);
    item('desk-chair', 'chair-office', 1.6, 1.35, 0.66, 0.66, 0.9, 180);
    item('wardrobe', 'wardrobe-modular', 1.45, 3.21, 2, 0.6, 2.01, 180);
    item('washer', 'washing-machine', 9.3, 3.2, 0.6, 0.6, 0.85, 180);
    item('bed', 'bed-double', 3.7, 6.5, 1.86, 2.1, 1, 180, {levelId: 'og'});
    item('lamp', 'pendant-lamp', 8, 5.6, 0.5, 0.5, 0.3, 0, {elevation: 1.7});
    item('tree', 'tree', 12.4, 3, 2.6, 2.6, 5);
    item('car', 'car', -2, 3, 1.8, 4.4, 1.5);

    doc.stairs['stair'] = {
        id: 'stair', levelId: 'eg', x: 4.55, y: 3.4, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 3}], width: 0.9,
        style: 'closed', railing: 'right', treads: {material: 'oak'},
    };
    doc.zones['lawn'] = {id: 'lawn', levelId: 'eg', kind: 'lawn', polygon: box(-4, -3, 15, 13), finish: {material: 'grass'}, height: 0};
    doc.zones['terrace-z'] = {id: 'terrace-z', levelId: 'eg', kind: 'deck', polygon: box(1.5, 8, 9.5, 11), finish: {material: 'decking'}, height: 0.02};
    doc.zones['drive'] = {id: 'drive', levelId: 'eg', kind: 'paving', polygon: box(-3.2, -3, -0.8, 5.6), finish: {material: 'paving-concrete'}, height: 0.01};
    doc.zones['bed'] = {id: 'bed', levelId: 'eg', kind: 'flowerbed', polygon: [{x: 11, y: 7}, {x: 14, y: 6.4}, {x: 14.4, y: 11}, {x: 11.6, y: 11.8}], finish: {material: 'flower-bed'}, height: 0.02};
    doc.rooms['r-bath']!.floor = {material: 'tiles-porcelain'};
    doc.rooms['r-hall']!.floor = {material: 'parquet', params: {pattern: 'herringbone'}};
    doc.rooms['r-kitchen']!.floor = {material: 'tiles-porcelain', params: {width: 0.6, height: 0.3, bond: 'half'}};
    doc.barriers['hedge'] = {id: 'hedge', levelId: 'eg', kind: 'hedge', points: [{x: -3.8, y: 12.7}, {x: 14.7, y: 12.7}, {x: 14.7, y: -2.7}], height: 1.6, elevation: 0};
    doc.barriers['fence'] = {id: 'fence', levelId: 'eg', kind: 'fence', points: [{x: -3.8, y: 12.4}, {x: -3.8, y: 6}], height: 1, elevation: 0};
    doc.dimensions['dim'] = {id: 'dim', levelId: 'eg', a: {x: OUT, y: 4.5}, b: {x: 6.4 - IN / 2, y: 4.5}, offset: 0};

    // attic: the same outside walls, one partition, a gable roof along x with a knee wall of 75 cm
    wall('on', o, o, W, o, OUT, 'og');
    wall('oe', W, o, W, H, OUT, 'og');
    wall('os', W, H, o, H, OUT, 'og');
    wall('ow', o, H, o, o, OUT, 'og');
    wall('omid', 5.2, o, 5.2, H, IN, 'og');
    opening('o-win-w', 'ow', 'window', 3.8, 1.51, {flipSide: true});
    opening('o-win-e', 'oe', 'window', 3.8, 1.51, {flipSide: true});
    opening('o-door', 'omid', 'door', 3.8, 0.885);
    room('r-bed', 'Schlafen', box(OUT, OUT, 5.2 - IN / 2, 8 - OUT), 'og');
    room('r-kid', 'Kind', box(5.2 + IN / 2, OUT, 10 - OUT, 8 - OUT), 'og');
    doc.roofs['roof'] = {
        id: 'roof', levelId: 'og', footprint: box(0, 0, 10, 8), eave: 0.75, thickness: 0.3, overhang: 0.5, overhangGable: 0.3,
        edges: [{type: 'slope', pitch: 38}, {type: 'gable', pitch: 38}, {type: 'slope', pitch: 38}, {type: 'gable', pitch: 38}],
        covering: {material: 'roof-tiles'},
    };
    doc.roofWindows['rw'] = {id: 'rw', roofId: 'roof', edge: 0, along: 2.4, sill: 1.1, width: 0.78, height: 1.4};
    doc.dormers['dormer'] = {id: 'dormer', roofId: 'roof', edge: 2, along: 3, setback: 0.8, width: 2, eave: 2.3, kind: 'shed', pitch: 15};
    return doc;
}

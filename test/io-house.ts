// A small house with one of everything the exports have to deal with. Also used by scripts/check-feezal.mjs.
import {allItemTypes, itemType} from '../src/catalog/index.ts';
import {openingDefaults} from '../src/geom/openings.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import {dist} from '../src/geom/vec.ts';
import {addHouseBlock, addWallChain} from '../src/model/commands/index.ts';
import {emptyHome} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, OpeningType} from '../src/model/types.ts';

export function exportHouse(o: {everyItem?: boolean} = {}): HomeDoc {
    const store = new Store(emptyHome('Prüfhaus & Co. <1>'));
    store.addReconciler(reconcileRooms);
    store.update('build', d => {
        const ground = d.levels[0]!.id;
        addHouseBlock(d, {x: 0, y: 0, w: 10, h: 8}, {full: 1, knee: 0.75});
        d.levels[1]!.name = 'Dachgeschoss';
        const mid = addWallChain(d, ground, [{x: 6, y: 0.365}, {x: 6, y: 7.635}], {thickness: 0.115});
        const cross = addWallChain(d, ground, [{x: 6, y: 4.5}, {x: 9.635, y: 4.5}], {thickness: 0.115});
        const inner = new Set([...mid.walls, ...cross.walls]);
        const wall = (test: (x: number, y: number) => boolean, level = ground) => Object.values(d.walls).find(w =>
            w.levelId === level && !inner.has(w.id) && dist(w.a, w.b) > 3 && test((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2))!;
        const north = wall((_, y) => y < 1), south = wall((_, y) => y > 7), east = wall(x => x > 9), west = wall(x => x < 1);
        const put = (id: string, wallId: string, type: OpeningType, pos: number, more: object = {}) => {
            // the block's walls run clockwise: their right side is the inside
            d.openings[id] = {id, wallId, pos, flipSide: true, ...openingDefaults(type), ...more};
        };
        put('o-front', north.id, 'door-front', 2);
        put('o-win', north.id, 'window', 5, {shutter: {kind: 'roller', color: '#777777', closed: 0.3}, open: 0.4, name: 'Küche Nord'});
        put('o-terrace', south.id, 'terrace-sliding', 3, {shutter: {kind: 'awning', color: '#aa3333', closed: 1}});
        put('o-garage', east.id, 'door-garage', 2.2);
        put('o-round', west.id, 'window-round', 4);
        put('o-door', cross.walls[0]!, 'door', 1.5, {flipHinge: true});
        put('o-pass', mid.walls[0]!, 'passage', 1.5);
        const gable = wall(x => x < 1, d.levels[1]!.id);
        if (gable) put('o-attic', gable.id, 'window', 4, {shutter: {kind: 'hinged', style: 'heart', closed: 0.4}});
        const roof = Object.values(d.roofs)[0]!, long = roof.edges.findIndex(e => e.type === 'slope');
        d.dormers['dm'] = {id: 'dm', roofId: roof.id, edge: long, along: 3, setback: 0.6, width: 1.8, eave: 2.3, kind: 'gable', pitch: 38, window: {width: 1.2, height: 1.1, sashes: 2}};
        d.roofWindows['rw'] = {id: 'rw', roofId: roof.id, edge: long, along: 7, sill: 1.2, width: 0.78, height: 1.18, shutter: {kind: 'roller'}};
        d.dimensions['dim'] = {id: 'dim', levelId: ground, a: {x: 0, y: 0}, b: {x: 10, y: 0}, offset: 0.8};
        const stair = 's1';
        d.stairs[stair] = {
            id: stair, levelId: ground, x: 5.2, y: 6.8, rotation: 0, preset: 'straight', segments: [{type: 'flight', length: 3.6}], width: 0.9,
            style: 'closed', railing: 'left', treads: {material: 'wood'},
        };
        const place = (id: string, type: string, x: number, y: number, more: object = {}) => {
            const t = itemType(type)!;
            d.items[id] = {id, levelId: ground, type, x, y, elevation: t.elevation ?? 0, rotation: 0, ...t.size, ...more};
        };
        place('i-sofa', 'sofa-corner', 2, 2, {mirrored: true, rotation: 30, props: {device: 'couch'}});
        place('i-lamp', 'lamp-pendant', 3, 4, {elevation: 1.6, light: {on: true, power: 1}});
        place('i-curtain', 'curtain', 3, 7.5, {params: {}});
        place('i-wardrobe', 'wardrobe-modular', 8, 5);
        place('i-heatpump', 'heat-pump', 11, 2, {rotation: -90});
        d.zones['z-lawn'] = {id: 'z-lawn', levelId: ground, kind: 'lawn', name: 'Garten', polygon: [{x: -5, y: 8}, {x: 12, y: 8}, {x: 12, y: 16}, {x: -5, y: 16}], finish: {material: 'grass'}, height: -0.1};
        d.barriers['b-hedge'] = {id: 'b-hedge', levelId: ground, kind: 'hedge', points: [{x: -5, y: 16}, {x: 12, y: 16}], height: 1.5, elevation: -0.1};
        if (o.everyItem) allItemTypes().forEach((t, i) => place(`all-${t.id}`, t.id, 14 + (i % 14) * 3, (Math.floor(i / 14)) * 3));
    });
    store.update('names', d => {
        for (const r of Object.values(d.rooms)) if (r.levelId === d.levels[0]!.id) r.name ||= 'Wohnen';
    });
    return store.doc;
}

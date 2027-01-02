// A house of two storeys with a steep roof over a knee wall and two dormers, and an annex of one storey before its long side. All measures are made up.
import {Store} from '../src/model/store.ts';
import {emptyHome, newId} from '../src/model/doc.ts';
import {addHouseBlock, followTerraces, followThings, followWalls, holdKnees} from '../src/model/commands/index.ts';
import {followRoofs, standInRoofs} from '../src/catalog/on-roofs.ts';
import {reconcileRooms} from '../src/geom/rooms.ts';
import type {Dormer, HomeDoc, Id} from '../src/model/types.ts';

export interface TerraceHouse { store: Store; main: Id; annex: Id; left: Id; right: Id; ground: Id; attic: Id }
export const storeWith = (doc: HomeDoc): Store => {
    const store = new Store(doc);
    for (const r of [reconcileRooms, holdKnees, followTerraces, followRoofs, standInRoofs, followThings, followWalls]) store.addReconciler(r);
    return store;
};
export function terraceHouse(kind: 'flat' | 'shed' | 'gable' = 'flat', eave = 1.9): TerraceHouse {
    const store = storeWith(emptyHome());
    const ids = {main: '', annex: '', left: '', right: '', ground: '', attic: ''};
    store.update('house', d => {
        const big = addHouseBlock(d, {x: 0, y: 0, w: 11, h: 8}, {roof: 'gable', pitch: 42, full: 1, knee: 0.75});
        ids.main = big.roof!;
        ids.ground = d.roofs[big.roof!]!.levelId;
        const roof = d.roofs[ids.main]!;
        ids.attic = roof.levelId;
        ids.ground = d.levels[0]!.id;
        const edge = roof.footprint.findIndex((p, i) => p.y > 7.9 && roof.footprint[(i + 1) % 4]!.y > 7.9), from = roof.footprint[edge]!, way = Math.sign(roof.footprint[(edge + 1) % 4]!.x - from.x);
        for (const [side, x] of [['left', 2.8], ['right', 8.2]] as const) {
            const id = newId('dormer'), dormer: Dormer = {
                id, roofId: roof.id, edge, along: way > 0 ? x - from.x : from.x - x, setback: 0.1, width: 2.4, eave, kind: 'gable', pitch: 35, window: {width: 1.4, height: 1, sashes: 2},
            };
            d.dormers[id] = dormer;
            ids[side] = id;
        }
    });
    store.update('annex', d => {
        const b = addHouseBlock(d, {x: 1, y: 8, w: 5, h: 3.2}, {roof: kind, full: 1, knee: null});
        ids.annex = b.roof!;
    });
    return {store, ...ids};
}

// The whole house from the document. Each builder keeps the parts of unchanged entities (PartCache).
import type {HomeDoc, Id, Opening, Pt} from '../model/types.ts';
import type {HouseModel, LightSource, Part} from './types.ts';
import {PartCache} from './cache.ts';
import {buildWalls} from './walls.ts';
import {buildRooms} from './rooms.ts';
import {buildRoofs} from './roofs.ts';
import {buildOpenings} from './openings.ts';
import {buildStairs, stairHoles} from './stairs.ts';
import {buildCables} from './cables.ts';
import {buildItems} from './items.ts';
import {buildOutside} from './outside.ts';
import {buildLines} from './lines.ts';
import {buildShafts} from './shafts.ts';

export interface BuildContext {
    doc: HomeDoc;
    cache: PartCache;
    parts: Part[];
    lights: LightSource[];
    floorHoles: Record<Id, Pt[][]>;
    /** filled by the walls */
    fitted: Map<Id, Opening | null>;
}

export class HouseBuilder {
    #cache = new PartCache();
    #last: {doc: HomeDoc; model: HouseModel} | null = null;

    build(doc: HomeDoc): HouseModel {
        if (this.#last?.doc === doc) return this.#last.model;
        const ctx: BuildContext = {doc, cache: this.#cache, parts: [], lights: [], floorHoles: {}, fitted: new Map()};
        this.#cache.begin();
        ctx.floorHoles = stairHoles(doc);
        for (const fn of [buildWalls, buildRooms, buildRoofs, buildOpenings, buildStairs, buildItems, buildCables, buildOutside, buildLines, buildShafts]) {
            try {
                fn(ctx);
            } catch (e) {
                // one broken entity must not take the house away
                console.error('build failed', fn.name, e);
            }
        }
        this.#cache.end();
        const model = {parts: ctx.parts, lights: ctx.lights, floorHoles: ctx.floorHoles, fitted: ctx.fitted};
        this.#last = {doc, model};
        return model;
    }
    /** After a change outside the document (an imported model has arrived). */
    invalidate(): void {
        this.#last = null;
    }
}

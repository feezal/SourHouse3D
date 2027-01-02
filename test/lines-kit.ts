// Houses with lines, and pieces with ports to put them at, for the tests.
import {followSlopes, followThings, followWalls} from '../src/model/commands/index.ts';
import {stayInWater} from '../src/catalog/at-water.ts';
import {registerItemType} from '../src/catalog/index.ts';
import type {ItemType, Tech, TechPort} from '../src/catalog/types.ts';
import {roundedBox} from '../src/catalog/kit/shapes.ts';
import {emptyHome, idFor, newLevel} from '../src/model/doc.ts';
import {Store} from '../src/model/store.ts';
import type {HomeDoc, Id, Item, Line, LinePoint} from '../src/model/types.ts';

export const P = (x: number, y: number, z = 0): LinePoint => ({x, y, z});
export const line = (levelId: Id, points: LinePoint[], more: Partial<Line> = {}): Line => ({id: idFor('line'), levelId, medium: 'water', kind: 'pipe', points, diameter: 0.018, ...more});
export const thing = (levelId: Id, type: string, x: number, y: number, more: Partial<Item> = {}): Item =>
    ({id: idFor('item'), levelId, type, x, y, elevation: 0, rotation: 0, w: 0.4, d: 0.2, h: 0.6, ...more});

/** A box with a port on its left and one on its right side, half way up. */
export function portType(id: string, role: Tech['role'] = 'pass', media: TechPort['medium'][] = ['water', 'water']): void {
    const type: ItemType = {
        id, name: {de: id, en: id}, category: 'smarthome', size: {w: 0.4, d: 0.2, h: 0.6}, mount: 'floor', slots: [{id: 'body', label: {de: 'K', en: 'B'}, finish: {material: 'plastic'}}],
        build: s => [{slot: 'body', mesh: roundedBox([s.w, s.h, s.d])}],
        tech: {role, media: [...new Set(media)], equipment: 'valve', ports: s => [
            {id: 'in', medium: media[0]!, at: [-s.w / 2, s.h / 2, 0], label: {de: 'Zulauf', en: 'Inlet'}}, {id: 'out', medium: media[1]!, at: [s.w / 2, s.h / 2, 0], label: {de: 'Ablauf', en: 'Outlet'}},
        ]},
    };
    registerItemType(type);
}
export function twoStoreys(): HomeDoc {
    const d = emptyHome();
    d.levels.push(newLevel('Obergeschoss', 2.75));
    return d;
}
export const put = (d: HomeDoc, ...all: (Line | Item)[]): HomeDoc => {
    for (const x of all) if ('points' in x) d.lines[x.id] = x; else d.items[x.id] = x;
    return d;
};
export function storeOf(d: HomeDoc): Store {
    const s = new Store(emptyHome());
    for (const r of [followSlopes, stayInWater, followThings, followWalls]) s.addReconciler(r);
    s.load(d);
    return s;
}

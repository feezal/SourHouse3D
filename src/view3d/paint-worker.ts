// Paints material maps away from the main thread. The library is pure, so it simply runs here too.
import {materialDef} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';
import {finishMaps, type Maps} from './maps.ts';
import {paintSheet, type Sheet} from '../catalog/plants/atlas.ts';

export interface PaintJob { id: number; finish: Finish; pxPerMetre: number }
export interface PaintDone { id: number; maps: Maps | null; error?: string }

/** the sheet of leaves (leaves.ts), so many pixels wide */
export interface SheetJob { sheet: number }
export interface SheetDone { sheet: Sheet }

self.onmessage = (e: MessageEvent<PaintJob | SheetJob>) => {
    if ('sheet' in e.data) {
        const sheet = paintSheet(e.data.sheet);
        return void self.postMessage({sheet} satisfies SheetDone, {transfer: sheet.levels.map(l => l.buffer as ArrayBuffer)});
    }
    const {id, finish, pxPerMetre} = e.data;
    try {
        const maps = finishMaps(materialDef(finish.material), finish, pxPerMetre);
        const move = maps ? [maps.color.buffer, maps.normal?.buffer, maps.roughness?.buffer].filter(b => b !== undefined) : [];
        self.postMessage({id, maps} satisfies PaintDone, {transfer: move as ArrayBuffer[]});
    } catch (x) {
        self.postMessage({id, maps: null, error: String(x)} satisfies PaintDone);
    }
};

// Paints material maps away from the main thread. The library is pure, so it simply runs here too.
import {materialDef} from '../materials/index.ts';
import type {Finish} from '../model/types.ts';
import {finishMaps, type Maps} from './maps.ts';

export interface PaintJob { id: number; finish: Finish; pxPerMetre: number }
export interface PaintDone { id: number; maps: Maps | null; error?: string }

self.onmessage = (e: MessageEvent<PaintJob>) => {
    const {id, finish, pxPerMetre} = e.data;
    try {
        const maps = finishMaps(materialDef(finish.material), finish, pxPerMetre);
        const move = maps ? [maps.color.buffer, maps.normal?.buffer, maps.roughness?.buffer].filter(b => b !== undefined) : [];
        self.postMessage({id, maps} satisfies PaintDone, {transfer: move as ArrayBuffer[]});
    } catch (x) {
        self.postMessage({id, maps: null, error: String(x)} satisfies PaintDone);
    }
};

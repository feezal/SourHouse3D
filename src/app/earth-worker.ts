// Cut and fill away from the page: a large garden takes longer than a frame has.
import {earthwork, type EarthResult} from '../geom/earthwork.ts';
import type {HomeDoc} from '../model/types.ts';

export interface EarthDone { id: number; result: EarthResult | null; error?: string }
self.onmessage = (e: MessageEvent<{id: number; doc: HomeDoc}>) => {
    const {id, doc} = e.data;
    try {
        self.postMessage({id, result: earthwork(doc)} satisfies EarthDone);
    } catch (x) {
        self.postMessage({id, result: null, error: String(x)} satisfies EarthDone);
    }
};

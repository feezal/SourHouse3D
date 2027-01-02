// The volumes of earth of the open house: asked for by whoever shows them, reckoned in a worker, once for each state of the house.
import type {EarthResult} from '../geom/earthwork.ts';
import type {HomeDoc} from '../model/types.ts';
import type {EarthDone} from './earth-worker.ts';

const done = new WeakMap<HomeDoc, EarthResult | null>(), going = new WeakMap<HomeDoc, Promise<EarthResult | null>>();
let worker: Worker | null = null, count = 0;
const waiting = new Map<number, (r: EarthDone | null) => void>();

function ask(doc: HomeDoc): Promise<EarthDone | null> {
    return new Promise(answer => {
        try {
            worker ??= new Worker(new URL('./earth-worker.ts', import.meta.url), {type: 'module'});
        } catch {
            return answer(null);
        }
        worker.onmessage = (e: MessageEvent<EarthDone>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
        worker.onerror = () => { worker = null; for (const f of waiting.values()) f(null); waiting.clear(); };
        const id = ++count;
        waiting.set(id, answer);
        // pictures and models weigh much and move no earth
        worker.postMessage({id, doc: {...doc, assets: {}, underlays: {}, notes: []}});
    });
}
/** Null when no state of today was recorded. */
export function earthOf(doc: HomeDoc): Promise<EarthResult | null> {
    if (!doc.asIs) return Promise.resolve(null);
    if (done.has(doc)) return Promise.resolve(done.get(doc)!);
    let p = going.get(doc);
    if (!p) going.set(doc, p = ask(doc).then(async r => {
        // without a worker it is done here, and one waits
        const out = r && !r.error ? r.result : (await import('../geom/earthwork.ts')).earthwork(doc);
        done.set(doc, out);
        return out;
    }));
    return p;
}
/** What is known of this house without waiting; undefined: not yet. */
export const earthKnown = (doc: HomeDoc): EarthResult | null | undefined => (doc.asIs ? done.get(doc) : null);

// What is left of a view beside the things that float over it. Pure; window coordinates, y downwards.
export interface Edges { left: number; top: number; right: number; bottom: number }
const size = (r: Edges): number => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);

/** The largest part of a view that nothing lies over. What would leave too little of it is looked past. */
export function freeOf(view: Edges, over: readonly Edges[]): Edges {
    const largest = (rects: readonly Edges[]): Edges => {
        const cuts = (lo: number, hi: number, all: number[]) => [...new Set([lo, hi, ...all.filter(v => v > lo && v < hi)])];
        const xs = cuts(view.left, view.right, rects.flatMap(r => [r.left, r.right])), ys = cuts(view.top, view.bottom, rects.flatMap(r => [r.top, r.bottom]));
        let best: Edges = {left: view.left, right: view.left, top: view.top, bottom: view.top};
        for (const left of xs) for (const right of xs) for (const top of ys) for (const bottom of ys) {
            const r = {left, right, top, bottom};
            if (size(r) > size(best) && !rects.some(o => o.left < right && o.right > left && o.top < bottom && o.bottom > top)) best = r;
        }
        return best;
    };
    let rects = over.filter(r => size(r) > 0 && r.left < view.right && r.right > view.left && r.top < view.bottom && r.bottom > view.top), free = largest(rects);
    while (rects.length && size(free) < 0.4 * size(view)) {
        const big = Math.max(...rects.map(size));
        rects = rects.filter(r => size(r) < big);
        free = largest(rects);
    }
    return free;
}

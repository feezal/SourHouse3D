// The windows of a dormer and its flared foot, as one changes them. Where they have room is found when they are built (geom/dormer-windows.ts).
import {MOST_WINDOWS, dormerWindows, frontHalf, wishedPlaces} from '../../geom/dormer-windows.ts';
import {r4} from '../../geom/vec.ts';
import {windowInDormer, windowRef} from '../doc.ts';
import type {Dormer, DormerWindow, EntityRef, HomeDoc, Id, RoofFoot} from '../types.ts';

export function putDormerWindows(d: Dormer, list: readonly DormerWindow[]): void {
    const [first, ...more] = list;
    if (first) d.window = first;
    else delete d.window;
    if (more.length) d.moreWindows = more;
    else delete d.moreWindows;
}
/** An id no window of this dormer has. Only the first one ever goes without. */
export const freshWindowId = (list: readonly DormerWindow[]): {id?: string} =>
    (list.length ? {id: `w${1 + Math.max(1, ...list.map(w => Number(/^w(\d+)$/.exec(w.id ?? '')?.[1] ?? 1)))}`} : {});

/** The usual pier beside and between windows. */
const PIER = 0.15;
/**
 * More windows are more of the last one. Spread evenly they become narrower together where they would not fit; where one has a place of its
 * own that was typed, all keep what they have and the new one goes into the widest gap. Fewer: the last ones go.
 */
export function setWindowCount(d: Dormer, count: number): void {
    const list = dormerWindows(d), n = Math.min(MOST_WINDOWS, Math.max(0, Math.round(count))), most = frontHalf(d);
    if (n <= list.length) return putDormerWindows(d, list.slice(0, n));
    while (list.length < n) {
        const {id: _, at: __, ...like} = list.at(-1) ?? {width: Math.max(0.3, r4(d.width - 0.6)), height: 1.1, sashes: d.width > 1.8 ? 2 : 1};
        const next: DormerWindow = {...freshWindowId(list), ...like};
        if (list.some(w => w.at !== undefined)) {
            const at = wishedPlaces(d), taken = list.map((w, i) => [at[i]! - w.width / 2, at[i]! + w.width / 2] as const).toSorted((a, b) => a[0] - b[0]);
            let from = -most, best: readonly [number, number] = [0, 0];
            for (const [a, b] of [...taken, [most, most] as const]) {
                if (a - from > best[1] - best[0]) best = [from, a];
                from = Math.max(from, b);
            }
            next.at = r4((best[0] + best[1]) / 2);
            narrow(next, best[1] - best[0] - 2 * PIER);
        }
        list.push(next);
        putDormerWindows(d, list);
    }
    closeUp(d);
}
/** Spread evenly they become narrower together where they would not fit. */
function closeUp(d: Dormer): void {
    const list = [d.window, ...(d.moreWindows ?? [])].filter(w => w !== undefined), n = list.length, each = (2 * frontHalf(d) - (n - 1) * PIER) / n;
    if (list.every(w => w.at === undefined) && list.reduce((s, w) => s + w.width, 0) > each * n) for (const w of list) narrow(w, each);
}
/** One is about to be set, moved or taken away by hand: the others stay where they are, as in a wall. */
function hold(d: Dormer): void {
    const at = wishedPlaces(d);
    [d.window, ...(d.moreWindows ?? [])].filter(w => w !== undefined).forEach((w, i) => { w.at = r4(at[i]!); });
}
/** They stand as they would by themselves: then they go on doing so when one more comes, or the dormer becomes wider. */
function letGo(d: Dormer): void {
    const list = dormerWindows(d), even = wishedPlaces({...d, window: undefined, moreWindows: list.map(({at: _, ...w}) => w)} as unknown as Dormer);
    if (list.every((w, i) => w.at === undefined || Math.abs(w.at - even[i]!) < 1e-3)) spreadWindows(d);
}

/** Another window. `at`: its middle; without one all move together and share the front. */
export function addWindow(d: Dormer, w: Omit<DormerWindow, 'id' | 'at'>, at?: number): EntityRef {
    if (at !== undefined) hold(d);
    const list = dormerWindows(d), next: DormerWindow = {...freshWindowId(list), ...(at === undefined ? {} : {at: r4(at)}), ...w};
    putDormerWindows(d, [...list, next]);
    if (at === undefined) closeUp(d);
    else letGo(d);
    return windowRef(d.id, next);
}
/** Can one more come in where there is no gap: do they all stand evenly, with nobody's own measure to be kept? */
export const movesUp = (d: Dormer): boolean => {
    const list = dormerWindows(d);
    return list.length > 0 && list.length < MOST_WINDOWS && list.every(w => w.at === undefined) && (2 * frontHalf(d) - list.length * PIER) / (list.length + 1) >= 0.3;
};

/** Changes one window of a dormer by its reference. */
export function changeWindow(draft: HomeDoc, id: Id, change: (w: DormerWindow, d: Dormer) => void): void {
    const x = windowInDormer(draft, id);
    if (x) change(x.window, x.dormer);
}
/** Its middle, by hand: from now on every window of the front keeps its place. */
export const placeWindow = (draft: HomeDoc, id: Id, at: number): void => changeWindow(draft, id, (w, d) => {
    hold(d);
    w.at = r4(at);
    letGo(d);
});
/** Pushed along the front as far as there is room: up to the cheek or to the next window. */
export function slideWindow(draft: HomeDoc, id: Id, by: number): void {
    const x = windowInDormer(draft, id);
    if (!x) return;
    const at = wishedPlaces(x.dormer), own = at[x.index]!, h = x.window.width / 2, most = frontHalf(x.dormer);
    let low = -most + h, high = most - h;
    dormerWindows(x.dormer).forEach((w, i) => {
        const clear = h + w.width / 2, off = at[i]! - own;
        // one above it is not in its way
        if (i === x.index || Math.abs(off) < clear - 1e-6) return;
        if (off > 0) high = Math.min(high, at[i]! - clear - 0.05);
        else low = Math.max(low, at[i]! + clear + 0.05);
    });
    placeWindow(draft, id, Math.max(Math.min(low, own), Math.min(Math.max(high, own), own + by)));
}
export function removeWindow(draft: HomeDoc, id: Id): boolean {
    const x = windowInDormer(draft, id);
    if (!x) return false;
    hold(x.dormer);
    putDormerWindows(x.dormer, dormerWindows(x.dormer).filter((_, i) => i !== x.index));
    letGo(x.dormer);
    return true;
}
/** A copy of a window next to where the first one stands, in the nearest gap that is wide enough; else all move together. Null: no room. */
export function copyWindow(d: Dormer, like: DormerWindow, near: number): EntityRef | null {
    const {id: _, at: __, ...w} = like, half = frontHalf(d), at = wishedPlaces(d), h = w.width / 2;
    if (dormerWindows(d).length >= MOST_WINDOWS) return null;
    const taken = dormerWindows(d).map((q, i) => [at[i]! - q.width / 2 - PIER, at[i]! + q.width / 2 + PIER] as const).toSorted((a, b) => a[0] - b[0]);
    let from = -half, best: number | null = null;
    for (const [a, b] of [...taken, [half, half] as const]) {
        if (a - from >= w.width - 1e-6) {
            const p = Math.max(from + h, Math.min(a - h, near));
            if (best === null || Math.abs(p - near) < Math.abs(best - near)) best = p;
        }
        from = Math.max(from, b);
    }
    return best !== null ? addWindow(d, w, best) : movesUp(d) ? addWindow(d, w) : null;
}
function narrow(w: DormerWindow, to: number): void {
    if (w.width <= to) return;
    w.width = Math.max(0.3, Math.floor(to * 100 + 1e-6) / 100);
    // two sashes in half a metre are none anybody builds
    w.sashes = Math.min(w.sashes, Math.max(1, Math.round(w.width / 0.5)));
}
export const spreadWindows = (d: Dormer): void => { for (const w of [d.window, ...(d.moreWindows ?? [])]) if (w) delete w.at; };

/** The front goes up or down as a whole: windows with a sill of their own go along. */
export const liftWindows = (d: Dormer, by: number): void => { for (const w of [d.window, ...(d.moreWindows ?? [])]) if (w?.sill !== undefined) w.sill = r4(w.sill + by); };

/** The dormer has become wider or narrower by hand: windows that are spread evenly keep the piers they had. */
export function widenWindows(d: Dormer, was: Dormer): void {
    const before = dormerWindows(was), now = [d.window, ...(d.moreWindows ?? [])];
    if (before.some(w => w.at !== undefined)) return;
    before.forEach((w, i) => { if (now[i]) now[i].width = r4(Math.max(0.3, w.width + (d.width - was.width) / before.length)); });
}

/** A foot as it is often built: clearly flatter, over a short stretch. */
export const usualFoot = (pitch: number, width: number): RoofFoot => ({width, pitch: Math.max(5, Math.round(pitch - 25))});

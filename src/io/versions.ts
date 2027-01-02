// Which dated versions of a project are kept. Pure.
import type {HomeDoc} from '../model/types.ts';

/** How much is in a document, roughly. */
export const size = (d: HomeDoc): number => [
    d.walls, d.openings, d.rooms, d.roofs, d.dormers, d.roofWindows, d.stairs, d.items, d.zones, d.barriers, d.lines, d.spots, d.landlines, d.dimensions,
].reduce((n, r) => n + Object.keys(r ?? {}).length, d.levels.length);

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
/** [as old as this, one per this span] */
const STEPS: [number, number][] = [[2 * HOUR, 5 * MIN], [DAY, HOUR], [30 * DAY, DAY], [Infinity, 7 * DAY]];

/** The times that may go. The youngest three and the very first always stay. */
export function surplusVersions(times: readonly number[], now: number): number[] {
    const sorted = times.toSorted((a, b) => b - a), out: number[] = [];
    let slot = '';
    sorted.forEach((t, i) => {
        const [, span] = STEPS.find(([age]) => now - t <= age)!;
        const s = `${span}:${Math.floor(t / span)}`;
        if (s === slot && i >= 3 && i < sorted.length - 1) out.push(t);
        slot = s;
    });
    return out;
}

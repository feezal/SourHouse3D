// How a garden wall stands in the ground: where its foot runs on both sides and where its top lies. Everything about it follows from the line
// that was drawn and from the ground there.
import type {Barrier, HomeDoc, Id, Pt} from '../model/types.ts';
import {levelRooms} from './rooms.ts';
import {inHouse, runsOf, standingHeight} from './outside.ts';
import {CHEEK} from './garden-steps.ts';
import {besideLine, wallThickness} from './garden-walls.ts';
import {stairLayoutOf} from './stairs.ts';
import {groundAt, groundLevel} from './terrain.ts';
import {add, dot, leftOf, mul, pointInPolygon, rotate} from './vec.ts';

export interface Station { /** metres from where the run begins */ s: number; left: number; right: number; top: number }
export interface WallRun {
    a: Pt; u: Pt; length: number;
    /** how much further it goes at its left face for each metre of it, where it meets its neighbour; 0 at a free end */
    start: number; end: number;
    /** the wall ends there and shows its end */
    free: [boolean, boolean];
    stations: Station[];
}
/** no pieces longer than that between two looks at the ground, and a step of the top is at least so high */
const EVERY = 0.5, STEP = 0.1, STEEP = 0.6;

export function wallProfile(doc: HomeDoc, b: Barrier, cuts: readonly (readonly Pt[])[] = []): WallRun[] {
    const level = doc.levels.find(l => l.id === b.levelId), runs = runsOf(b), half = wallThickness(b) / 2, N = runs.length, closed = b.closed === true && N > 2;
    if (!level || !N) return [];
    const ground = groundLevel(doc)?.id === level.id ? groundAt(doc) : null, rings = levelRooms(doc, level.id).exteriors;
    // indoors there is a floor, no ground: a wall right beside the house has one side only
    const at = (p: Pt): number | null => (ground && inHouse(p, rings) ? null : level.elevation + standingHeight(doc, level.id, p));
    const out = runs.map((r, i): WallRun => {
        const v = leftOf(r.u), before = i || closed ? runs[(i + N - 1) % N]! : null, after = i + 1 < N || closed ? runs[(i + 1) % N]! : null;
        // where the left faces of two runs meet: along the bisector
        const bend = (o: typeof r): number => { const w = leftOf(o.u); return dot(w, r.u) / Math.max(0.35, 1 + dot(v, w)); };
        const start = before ? bend(before) : 0, end = after ? bend(after) : 0;
        const ts = [0, 1, ...Array.from({length: Math.ceil(r.length / EVERY)}, (_, k) => k / Math.ceil(r.length / EVERY))];
        if (ground) for (const o of [half + 0.06, -half - 0.06]) ts.push(...ground.along(add(r.a, mul(v, o)), add(r.b, mul(v, o))).map(x => x.t));
        const stations = ts.toSorted((x, y) => x - y).filter((t, k, all) => !k || (t - all[k - 1]!) * r.length > 0.02).map((t, k, all): Station => {
            // at a corner the other run begins: on its inner side it has the ground of the last place that is beside this run alone
            const s = (k === all.length - 1 ? 1 : t) * r.length, off = half + 0.06;
            const beside = (o: number): number | null => at(add(add(r.a, mul(r.u, Math.min(r.length + Math.min(0, end * o) - 0.03, Math.max(Math.max(0, start * o) + 0.03, s)))), mul(v, o)));
            const left = beside(off), right = beside(-off), none = doc.site.groundElevation;
            return {s, left: left ?? right ?? none, right: right ?? left ?? none, top: 0};
        });
        for (const s of stations) s.top = Math.max(s.left, s.right) + b.height;
        return {a: r.a, u: r.u, length: r.length, start, end, free: [!before, !after], stations};
    });
    if (b.top === 'level') { const top = Math.max(...out.flatMap(r => r.stations.map(s => s.top))); for (const r of out) for (const s of r.stations) s.top = top; }
    else if (b.top !== 'steps') {
        // where the ground makes a step the wall does not: its top falls no steeper than one could lay stones
        const all = out.flatMap((r, i) => r.stations.map((x, k) => ({x, gap: k ? x.s - r.stations[k - 1]!.s : i || closed ? 0 : Infinity})));
        for (let round = 0; round < (closed ? 2 : 1); round++) {
            all.forEach(({x, gap}, i) => { const p = all[(i + all.length - 1) % all.length]!.x; x.top = Math.max(x.top, p.top - STEEP * gap); });
            for (let i = all.length - 1; i >= 0; i--) { const {x, gap} = all[i]!, p = all[(i + all.length - 1) % all.length]!.x; p.top = Math.max(p.top, x.top - STEEP * gap); }
        }
    }
    return (b.top === 'steps' ? out.flatMap(stepped) : out).flatMap(r => cutOut(r, cuts));
}
/** Its top in level pieces, each as high as the highest place in it. */
function stepped(r: WallRun): WallRun[] {
    const parts: Station[][] = [];
    let from = 0;
    r.stations.forEach((s, i) => {
        const run = r.stations.slice(from, i + 1), tops = run.map(x => x.top);
        if (i > from + 1 && Math.max(...tops) - Math.min(...tops) > Math.max(STEP, 0.16) && s.s - r.stations[from]!.s > 0.8) { parts.push(r.stations.slice(from, i)); from = i - 1; }
    });
    parts.push(r.stations.slice(from));
    return parts.map((p, i) => {
        const top = Math.max(...p.map(s => s.top));
        return {...r, free: [i ? true : r.free[0], i + 1 < parts.length ? true : r.free[1]], start: i ? 0 : r.start, end: i + 1 < parts.length ? 0 : r.end, stations: p.map(s => ({...s, top}))};
    });
}
/** Steps go through a wall without a command. */
function cutOut(r: WallRun, cuts: readonly (readonly Pt[])[]): WallRun[] {
    const at = (s: number): Pt => add(r.a, mul(r.u, s)), inside = (s: number): boolean => cuts.some(c => pointInPolygon(at(s), c)), s0 = r.stations[0]!.s, s1 = r.stations.at(-1)!.s;
    if (!cuts.length) return [r];
    const n = Math.max(1, Math.ceil((s1 - s0) / 0.1)), marks: [number, number][] = [];
    let open: number | null = null;
    const edge = (a: number, b: number): number => { let [x, y] = [a, b]; const was = inside(x); for (let i = 0; i < 12; i++) { const m = (x + y) / 2; if (inside(m) === was) x = m; else y = m; } return (x + y) / 2; };
    for (let i = 0; i <= n; i++) {
        const s = s0 + ((s1 - s0) * i) / n, out = !inside(s), before = s0 + ((s1 - s0) * (i - 1)) / n;
        if (out && open === null) open = i ? edge(before, s) : s0;
        if (!out && open !== null) { marks.push([open, edge(before, s)]); open = null; }
    }
    if (open !== null) marks.push([open, s1]);
    if (marks.length === 1 && marks[0]![0] === s0 && marks[0]![1] === s1) return [r];
    return marks.filter(([a, b]) => b - a > 0.05).map(([a, b]): WallRun => ({
        ...r, start: a === s0 ? r.start : 0, end: b === s1 ? r.end : 0, free: [a === s0 ? r.free[0] : true, b === s1 ? r.free[1] : true],
        stations: [stationAt(r, a), ...r.stations.filter(s => s.s > a + 0.01 && s.s < b - 0.01), stationAt(r, b)],
    }));
}
/** What it is like at a place between two stations. */
export function stationAt(r: WallRun, s: number): Station {
    const {stations: all} = r, i = all.findIndex(x => x.s >= s);
    if (i === 0) return {...all[0]!, s};
    if (i < 0) return {...all.at(-1)!, s};
    const a = all[i - 1]!, b = all[i]!, t = (s - a.s) / Math.max(1e-9, b.s - a.s), mix = (k: 'left' | 'right' | 'top'): number => a[k] + (b[k] - a[k]) * t;
    return {s, left: mix('left'), right: mix('right'), top: mix('top')};
}
/** The most earth a wall holds: the step between the grounds at its two sides. */
export const heldBy = (runs: readonly WallRun[]): number => runs.flatMap(r => r.stations).reduce((m, s) => Math.max(m, Math.abs(s.left - s.right)), 0);
/** How high it stands out of the ground, where it is lowest and where it is highest. */
export function visibleOf(runs: readonly WallRun[]): [number, number] {
    const all = runs.flatMap(r => r.stations.map(s => s.top - Math.min(s.left, s.right)));
    return all.length ? [Math.min(...all), Math.max(...all)] : [0, 0];
}

/** Where garden steps go through a wall. */
export function stepsAcross(doc: HomeDoc, levelId: Id): Pt[][] {
    return Object.values(doc.stairs).filter(s => s.garden && !s.hidden && s.levelId === levelId).map(s => {
        const {left, right, end} = stairLayoutOf(doc, s), by = s.cheeks ? CHEEK - 0.02 : 0, u = mul(rotate({x: 0, y: -1}, end.rotation), 0.5), l = besideLine(left, false, by), r = besideLine(right, false, -by);
        // also where the wall stands on the edge they lead to, behind their last step
        return [...l, add(l.at(-1)!, u), add(r.at(-1)!, u), ...r.toReversed()];
    });
}

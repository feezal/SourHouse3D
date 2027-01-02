// Steps in the garden. Where they begin and end is drawn; how high they climb follows from the ground or the terrace at their foot and head, and
// how many there are from the rule for steps outside: twice the rise and the going make 63 cm.
import type {HomeDoc, Pt, Stair} from '../model/types.ts';
import {besideLine, type Dam} from './garden-walls.ts';
import {standingHeight} from './outside.ts';
import {layoutStair, Path, type StairHint, type StairLayout} from './stairs.ts';
import {groundAt, groundLevel} from './terrain.ts';
import {liesLevel, isWater} from './zone-rings.ts';
import {add, mul, nearestOnSegment, pointInPolygon, rotate, dist} from './vec.ts';

export const OUTSIDE = {rule: 0.63, least: 0.59, most: 0.65, rise: 0.2, going: 0.28} as const;
/** a cheek wall is so thick, and stands so far over the edges of the steps */
export const CHEEK = 0.12, CHEEK_UP = 0.08;
/** one looks for the ground so far before the first step and behind the last */
const AHEAD = 0.15;
/** the earth under the steps lies so much lower */
const UNDER = 0.05;

/** How many steps so much height and way make. */
export function gardenRises(height: number, run: number): number {
    let best = {n: 1, off: Infinity};
    for (let n = Math.max(1, Math.ceil(height / OUTSIDE.rise - 1e-6)); n <= 200; n++) {
        const off = Math.abs((2 * height) / n + (n > 1 ? run / (n - 1) : run) - OUTSIDE.rule);
        if (off < best.off) best = {n, off};
    }
    return best.n;
}
export interface StepEnds { foot: number; head: number }
const way = (rotation: number): Pt => rotate({x: 0, y: -1}, rotation);
/** The places just before the steps and just behind them. */
export function endsOf(s: Stair): {foot: Pt; head: Pt} {
    const {end} = layoutStair({...s, rise: 1, steps: 5}, 1);
    return {foot: add(s, mul(way(s.rotation), -AHEAD)), head: add(end, mul(way(end.rotation), AHEAD))};
}
/** The run without its landings. */
const runOf = (l: StairLayout, s: Stair): number => new Path(l.walkingLine).length - s.segments.reduce((m, q) => m + (q.type === 'turn' && q.steps === 'landing' ? (Math.abs(q.angle) * Math.PI / 180) * (q.radius + s.width / 2) : 0), 0);

/** The steps between two heights; their `z` count from `floor`. */
export function gardenLayout(s: Stair, {foot, head}: StepEnds, floor: number): StairLayout {
    const rise = Math.max(0.02, head - foot), plain = {...s, rise: Math.max(0.1, rise)}, steps = s.steps ?? gardenRises(rise, runOf(layoutStair({...plain, steps: 5}, rise), s));
    const l = layoutStair({...plain, steps}, rise), each = rise / l.facts.steps, {going} = l.facts, rule = 2 * each + going, hints: StairHint[] = l.facts.hints.filter(h => h === 'winder' || h === 'uneven');
    if (each > OUTSIDE.rise + 5e-4) hints.unshift('outsideRise');
    else if (l.facts.steps > 1 && (rule < OUTSIDE.least - 5e-4 || rule > OUTSIDE.most + 5e-4)) hints.unshift('outside');
    return {...l, steps: l.steps.map(x => ({...x, z: foot - floor + each * x.number})), rise, base: foot - floor, facts: {...l.facts, rise: each, rule, hints, pitch: (Math.atan2(each, going || 1e-6) * 180) / Math.PI, rating: each > 0.22 ? 'steep' : hints.length ? 'fair' : 'good'}};
}
const known = new WeakMap<Stair, {key: string; layout: StairLayout}>();
export function gardenLayoutOf(doc: HomeDoc, s: Stair): StairLayout {
    const level = doc.levels.find(l => l.id === s.levelId), floor = level?.elevation ?? 0, g = groundLevel(doc)?.id === s.levelId ? groundAt(doc) : null, {foot, head} = endsOf(s);
    const ends = g?.steps.get(s.id) ?? {foot: surfaceAt(doc, s.levelId, foot, null), head: surfaceAt(doc, s.levelId, head, null)}, key = `${ends.foot} ${ends.head} ${floor}`, was = known.get(s);
    if (was?.key === key) return was.layout;
    const layout = gardenLayout(s, ends, floor);
    if (Object.isFrozen(s)) known.set(s, {key, layout});
    return layout;
}
/** What one stands on beside the steps; `ground`: how high it is there before any steps were dug into it. */
export function surfaceAt(doc: HomeDoc, levelId: string, p: Pt, ground: ((p: Pt) => number) | null): number {
    const level = doc.levels.find(l => l.id === levelId);
    if (ground) {
        const z = Object.values(doc.zones).findLast(x => x.levelId === levelId && !x.hidden && !isWater(x) && pointInPolygon(p, x.polygon));
        if (!z || !liesLevel(z)) return ground(p) + Math.max(0, z?.height ?? 0);
        return doc.site.groundElevation + (z.slope ? standing(doc, levelId, p) - doc.site.groundElevation : Math.max(z.height < 0 ? z.height : 0.02, z.height));
    }
    return (level?.elevation ?? 0) + standingHeight(doc, levelId, p);
}
const standing = (doc: HomeDoc, levelId: string, p: Pt): number => {
    // a terrace that falls a little has its own plane; the ground does not matter for it
    const level = doc.levels.find(l => l.id === levelId)!;
    return level.elevation + standingHeight({...doc, spots: {}, landlines: {}, stairs: {}}, levelId, p);
};

/** What the steps do to the ground: it is never higher than they are, and their cheeks and the last step hold it. */
export interface StepsInGround { ring: Pt[]; hi(p: Pt): number; dam: Dam }
export function stepsInGround(s: Stair, ends: StepEnds): StepsInGround {
    const l = gardenLayout(s, ends, 0), line = new Path(l.walkingLine), n = l.facts.steps, each = l.rise / n;
    const left = s.cheeks ? besideLine(l.left, false, CHEEK / 2) : l.left.slice(-1), right = s.cheeks ? besideLine(l.right, false, -CHEEK / 2) : l.right.slice(-1);
    const {end} = l, u = way(end.rotation), behind = (p: Pt): Pt => add(p, mul(u, 0.05)), at = [...left.slice(0, -1), behind(left.at(-1)!), behind(right.at(-1)!), ...right.slice(0, -1).toReversed()];
    return {
        ring: l.outline,
        hi: p => {
            let best = {d: Infinity, t: 0};
            line.pts.forEach((a, i) => { const b = line.pts[i + 1]; if (!b) return; const q = nearestOnSegment(p, a, b); if (q.d < best.d) best = {d: q.d, t: (line.at[i]! + q.t * dist(a, b)) / line.length}; });
            return ends.foot + each * (n - 1) * best.t - UNDER * Math.min(1, best.t * 8);
        },
        dam: {id: s.id, line: at, closed: false, half: 0.05, sealed: [false, false]},
    };
}

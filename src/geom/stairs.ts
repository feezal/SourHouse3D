// Stairs from their walking line: steps with an even going, winders spread over the turn and the flights next to it, landings,
// outline, the hole they need, their plan symbol, and the numbers that say whether a stair is comfortable.
//
// A stair is laid out in its own frame first (it starts at 0,0 and goes towards −y, x to the right) and then turned and moved.
// "Left" and "right" are those of somebody going up.
import type {HomeDoc, Pt, Stair, StairPreset, StairSegment} from '../model/types.ts';
import type {Text} from '../catalog/types.ts';
import {gardenLayoutOf} from './garden-steps.ts';
import {floorToFloor, levelAbove, levelOf} from '../model/doc.ts';
import {clearOf, foldingFacts, foldingSymbol, isFolding, layoutFolding, reachFor, FOLDING, atHatch, hatchPlace, turnHatch} from './folding-stair.ts';
import {roofCover} from './roof.ts';
import {EPS, add, area, centroid, cross, dist, dot, lerp, mul, norm, pointInPolygon, pt, r4, rad, rotate, sub} from './vec.ts';

/** Rise that is aimed at, and the limits the traffic light works with (DIN 18065, dwellings; metres). */
export const STAIR = {
    rise: 0.175, riseMax: 0.19, rule: 0.63, ruleMin: 0.59, ruleMax: 0.65, goingMin: 0.23, goingMax: 0.37,
    winderInner: 0.1, winderInnerMin: 0.05, width: 0.8, headroom: 2, tread: 0.04,
} as const;

export interface StairStep {
    /** 1 = the first one up from the floor */
    number: number;
    kind: 'step' | 'landing';
    polygon: Pt[];
    /** the top, above the level's floor */
    z: number;
    /** the front edge, from its left to its right end */
    front: [Pt, Pt];
    back: [Pt, Pt];
    /** where the front edge meets the stair's left and right edge: lengths along StairLayout.left / right */
    at: [number, number];
}
export type StairHint = 'rise' | 'rule' | 'going' | 'width' | 'winder' | 'uneven' | 'long' | 'headroom' | 'outside' | 'outsideRise'
    /** of a folding attic stair */
    | 'ladder-wall' | 'ladder-door' | 'ladder-head' | 'ladder-angle' | 'no-attic';
export interface StairFacts {
    /** number of rises; the last one arrives on the upper floor, so there is one tread less */
    steps: number;
    rise: number;
    /** on the walking line, the smallest of the flights' */
    going: number;
    /** 2 × rise + going */
    rule: number;
    /** length of the walking line, landings included */
    run: number;
    /** degrees */
    pitch: number;
    /** the narrowest inner end of a winder; null without winders */
    winderInner: number | null;
    /** good: comfortable. fair: works, but look at the hints. steep: more like a ladder */
    rating: 'good' | 'fair' | 'steep';
    hints: StairHint[];
}
export interface StairLayout {
    steps: StairStep[];
    walkingLine: Pt[];
    /** the left and right edge from bottom to top */
    left: Pt[];
    right: Pt[];
    outline: Pt[];
    /** the opening in the ceiling, of a folding attic stair; its `steps` are empty as long as it is folded up */
    hatch?: Pt[];
    facts: StairFacts;
    /** where one stands after the last rise, and the direction there (like Stair.rotation) */
    end: {x: number; y: number; rotation: number};
    /** total rise */
    rise: number;
    /** where the first step begins, over the floor; undefined = on it */
    base?: number;
}

export const stairHintText: Record<StairHint, Text> = {
    outside: {de: 'Draußen geht es sich am besten, wenn zweimal die Steigung und der Auftritt zusammen 59 bis 65 cm ergeben.', en: 'Outside one walks best when twice the rise and the going make 59 to 65 cm.'},
    outsideRise: {de: 'Eine Stufe im Garten sollte höchstens 20 cm hoch sein. Mehr Stufen oder ein längerer Lauf helfen.', en: 'A step in the garden should be no higher than 20 cm. More steps or a longer run help.'},
    rise: {de: 'Stufen höher als 19 cm', en: 'Steps higher than 19 cm'},
    rule: {de: 'Schrittmaß außerhalb von 59–65 cm', en: '2 × rise + going outside 59–65 cm'},
    going: {de: 'Auftritt unter 23 cm', en: 'Going below 23 cm'},
    width: {de: 'Schmaler als 80 cm', en: 'Narrower than 80 cm'},
    winder: {de: 'Wendelstufen innen schmaler als 5 cm', en: 'Winders narrower than 5 cm at the inside'},
    uneven: {de: 'Auftritte in den Läufen verschieden', en: 'Goings differ between the flights'},
    long: {de: 'Mehr als 18 Stufen ohne Podest', en: 'More than 18 steps without a landing'},
    headroom: {de: 'Kopfhöhe unter 2,00 m', en: 'Headroom below 2.00 m'},
    'ladder-wall': {de: 'Luke oder Leiter trifft auf eine Wand', en: 'The hatch or the ladder runs into a wall'},
    'ladder-door': {de: 'Die Leiter steht vor einer Tür', en: 'The ladder stands before a door'},
    'ladder-head': {de: 'Über dem Ausstieg weniger als 1,80 m Höhe', en: 'Less than 1.80 m above where one gets off'},
    'ladder-angle': {de: 'Leiter steiler als 75° oder flacher als 56°', en: 'Ladder steeper than 75° or flatter than 56°'},
    'no-attic': {de: 'Darüber gibt es kein Geschoss', en: 'There is no storey above'},
};

export const stairRises = (rise: number, steps?: number): number =>
    // a storey of a hundred metres is a slip of the finger; thousands of steps would stop the program
    Math.min(200, Math.max(2, Math.round(steps ?? Math.max(rise / STAIR.rise, Math.ceil(rise / STAIR.riseMax - 1e-6)))));
/** The going that makes a comfortable step with this rise. */
export const idealGoing = (rise: number): number => Math.min(STAIR.goingMax, Math.max(STAIR.goingMin, STAIR.rule - 2 * rise));

const isRound = (s: Pick<Stair, 'preset'>): boolean => s.preset === 'curved' || s.preset === 'spiral';
/** Share of the width, from the inner side, where one walks: further out on a spiral stair. */
const walkShare = (s: Pick<Stair, 'preset'>): number => (s.preset === 'spiral' ? 0.62 : 0.5);

// ---- the two edges and the line between them --------------------------------------------------------------------------

/** One segment laid out. Everything runs from the bottom up; a path is a polyline, places on it are lengths. */
interface Piece {
    seg: StairSegment;
    /** on the centre line */
    s0: number;
    s1: number;
    centre: Pt[];
    left: Pt[];
    right: Pt[];
}
const ARC_STEP = 4;
function pieces(stair: Pick<Stair, 'segments' | 'width' | 'preset'>): {list: Piece[]; end: {p: Pt; angle: number}} {
    const w = Math.max(0.2, stair.width), list: Piece[] = [];
    let p = pt(0, 0), angle = 0, s = 0;
    for (const seg of stair.segments) {
        const f = rotate(pt(0, -1), angle), r = rotate(pt(1, 0), angle);
        if (seg.type === 'flight') {
            const L = Math.max(0, seg.length), q = add(p, mul(f, L));
            const side = (k: number) => [add(p, mul(r, k)), add(q, mul(r, k))];
            list.push({seg, s0: s, s1: s + L, centre: [p, q], left: side(-w / 2), right: side(w / 2)});
            p = q;
            s += L;
            continue;
        }
        const sign = seg.angle < 0 ? -1 : 1, total = Math.abs(seg.angle), ri = Math.max(0, seg.radius), rc = ri + w / 2;
        if (total < 0.01) continue;
        const c = add(p, mul(r, sign * rc)), u = mul(r, -sign);
        const on = (radius: number, a: number) => add(c, mul(rotate(u, sign * a), radius));
        const n = Math.max(2, Math.ceil(total / ARC_STEP));
        const arc = (radius: number) => Array.from({length: n + 1}, (_, i) => on(radius, (total * i) / n));
        const flat = seg.steps === 'landing' && Math.abs(total - 180) < 1;
        let inner = ri > EPS ? arc(ri) : [c], outer: Pt[];
        if (isRound(stair)) outer = arc(ri + w);
        else if (flat) {
            // a half landing between two flights is a rectangle, one stair width deep, whatever the well measures
            inner = [on(ri, 0), on(ri, total)];
            outer = [on(ri + w, 0), add(on(ri + w, 0), mul(f, w)), add(on(ri + w, total), mul(f, w)), on(ri + w, total)];
        } else {
            // square outer corners, as walls make them: one for each (up to) 90°
            const k = Math.max(1, Math.ceil(total / 90 - 0.01)), step = total / k;
            outer = [on(ri + w, 0)];
            for (let i = 0; i < k; i++) outer.push(on((ri + w) / Math.cos(rad(step / 2)), step * (i + 0.5)));
            outer.push(on(ri + w, total));
        }
        const len = rad(total) * rc;
        list.push({seg, s0: s, s1: s + len, centre: arc(rc), left: sign > 0 ? outer : inner, right: sign > 0 ? inner : outer});
        p = on(rc, total);
        s += len;
        angle += sign * total;
    }
    return {list, end: {p, angle}};
}

const concat = (paths: Pt[][]): Pt[] => {
    const out: Pt[] = [];
    for (const path of paths) for (const q of path) if (!out.length || dist(out.at(-1)!, q) > 1e-7) out.push(q);
    return out;
};
/** A polyline measured by its length. */
export class Path {
    readonly pts: Pt[];
    readonly at: number[];
    constructor(pts: Pt[]) {
        this.pts = pts;
        this.at = [0];
        for (let i = 1; i < pts.length; i++) this.at.push(this.at[i - 1]! + dist(pts[i - 1]!, pts[i]!));
    }
    get length(): number {
        return this.at.at(-1)!;
    }
    point(s: number): Pt {
        if (this.pts.length < 2 || s <= 0) return this.pts[0]!;
        for (let i = 1; i < this.pts.length; i++) {
            if (s <= this.at[i]!) return lerp(this.pts[i - 1]!, this.pts[i]!, (s - this.at[i - 1]!) / (this.at[i]! - this.at[i - 1]! || 1));
        }
        return this.pts.at(-1)!;
    }
    between(a: number, b: number): Pt[] {
        const mid = this.pts.filter((_, i) => this.at[i]! > a + 1e-6 && this.at[i]! < b - 1e-6);
        return concat([[this.point(a)], mid, [this.point(b)]]);
    }
    /** Where the ray from p through q leaves over this path: the first place beyond q, searched from `from` on. */
    hit(p: Pt, q: Pt, from: number, to: number): number | null {
        const d = sub(q, p);
        let best: number | null = null, bestT = Infinity;
        for (let i = 1; i < this.pts.length; i++) {
            if (this.at[i]! < from - 1e-6 || this.at[i - 1]! > to + 1e-6) continue;
            const a = this.pts[i - 1]!, e = sub(this.pts[i]!, a), den = cross(d, e);
            if (Math.abs(den) < 1e-12) continue;
            const w = sub(a, p), t = cross(w, e) / den, u = cross(w, d) / den;
            if (t < 1 - 1e-6 || u < -1e-6 || u > 1 + 1e-6 || t >= bestT) continue;
            const s = this.at[i - 1]! + u * (this.at[i]! - this.at[i - 1]!);
            if (s < from - 1e-6 || s > to + 1e-6) continue;
            bestT = t;
            best = s;
        }
        return best;
    }
}

/** A stretch of winders: on the walking line it is as long as it is, on the inner side much shorter. */
interface Zone {
    s0: number;
    s1: number;
    /** where the inner edge is at s0 and s1 */
    q0: number;
    q1: number;
    inner: 'left' | 'right';
    /** how much less the inner end gets in the middle of the zone, and which share of the zone it takes to get there */
    drop: number;
    ramp: number;
}
/** ∫ of a bump that rises smoothly over `m`, stays 1 and falls again; t and m are shares of the zone. */
function bumpArea(t: number, m: number): number {
    if (m <= 1e-6) return t;
    const up = (x: number) => x / 2 - (m / (2 * Math.PI)) * Math.sin((Math.PI * x) / m);
    if (t <= m) return up(t);
    if (t <= 1 - m) return up(m) + t - m;
    return 1 - m - up(1 - t);
}
function innerAt(z: Zone, s: number): number {
    const L = z.s1 - z.s0;
    return z.q0 + (s - z.s0) - z.drop * L * bumpArea((s - z.s0) / L, z.ramp);
}

interface Edge { s: number; left: number; right: number }

/** Lay a stair out that climbs `rise` metres. `clear`: the height under the ceiling, where a folding stair hangs. */
export function layoutStair(stair: Stair, rise: number, clear?: number): StairLayout {
    if (isFolding(stair)) return layoutFolding(stair, rise, clear);
    const total = Math.max(0.1, stair.rise ?? rise), w = Math.max(0.2, stair.width);
    const {list, end} = pieces(stair);
    if (!list.length) list.push({seg: {type: 'flight', length: 0}, s0: 0, s1: 0, centre: [pt(0, 0)], left: [pt(-w / 2, 0)], right: [pt(w / 2, 0)]});
    const centre = new Path(concat(list.map(p => p.centre)));
    const left = new Path(concat(list.map(p => p.left))), right = new Path(concat(list.map(p => p.right)));
    // where each piece begins on the two edges
    const starts: {left: number; right: number}[] = [];
    let l = 0, r = 0;
    for (const p of list) {
        starts.push({left: l, right: r});
        l += new Path(p.left).length;
        r += new Path(p.right).length;
        // a sharp newel is a single point: the path does not advance there
    }
    starts.push({left: l, right: r});
    const pieceAt = (s: number): number => {
        const i = list.findIndex(p => s <= p.s1 + 1e-9);
        return i < 0 ? list.length - 1 : i;
    };

    // runs of steps between the landings
    const n = stairRises(total, stair.steps);
    const runs: {s0: number; s1: number; pieces: number[]}[] = [], landings: number[] = [];
    let open: {s0: number; s1: number; pieces: number[]} | null = null;
    const order: ('run' | 'landing')[] = [];
    list.forEach((p, i) => {
        if (p.seg.type === 'turn' && p.seg.steps === 'landing') {
            if (open) open = null;
            landings.push(i);
            order.push('landing');
        } else if (p.s1 - p.s0 > 1e-6) {
            if (open) {
                open.s1 = p.s1;
                open.pieces.push(i);
            } else {
                runs.push((open = {s0: p.s0, s1: p.s1, pieces: [i]}));
                order.push('run');
            }
        }
    });
    const runLength = runs.reduce((a, q) => a + q.s1 - q.s0, 0);
    const treads = Math.max(runs.length, n - 1 - landings.length);
    // every run gets whole steps; the ones with the biggest remainder get what is left
    const share = runs.map(q => (treads * (q.s1 - q.s0)) / (runLength || 1));
    const counts = share.map(v => Math.max(1, Math.floor(v + 1e-6)));
    const byRest = share.map((v, i) => ({i, rest: v - Math.floor(v + 1e-6)})).toSorted((a, b) => b.rest - a.rest);
    for (let k = 0, missing = treads - counts.reduce((a, b) => a + b, 0); missing > 0 && byRest.length; k++, missing--) counts[byRest[k % byRest.length]!.i]!++;

    const zones: Zone[] = [];
    runs.forEach((run, ri) => {
        const going = (run.s1 - run.s0) / counts[ri]!;
        for (const [k, i] of run.pieces.entries()) {
            const p = list[i]!;
            if (p.seg.type !== 'turn') continue;
            const inner = p.seg.angle < 0 ? 'left' : 'right';
            const len = p.s1 - p.s0, innerLen = starts[i + 1]![inner] - starts[i]![inner];
            // a flight between two turns is shared by both
            const room = (at: number, other: number): number => {
                const q = list[run.pieces[at]!];
                if (at < 0 || at >= run.pieces.length || !q || q.seg.type !== 'flight') return 0;
                const L = q.s1 - q.s0;
                return other >= 0 && other < run.pieces.length ? L / 2 : L;
            };
            const roomA = room(k - 1, k - 2), roomB = room(k + 1, k + 2);
            // how long must the zone be, for the narrowest step to keep its 10 cm with soft ends (ramp ½)?
            const want = Math.min(0.9, STAIR.winderInner / going), ramp = 0.35;
            const least = 1 - (1 - want) * (1 - ramp);
            const extra = isRound(stair) ? 0 : Math.max(0, (least * len - innerLen) / Math.max(0.05, 1 - least));
            let a = Math.min(roomA, extra / 2), b = Math.min(roomB, extra / 2);
            a = Math.min(roomA, extra - b);
            b = Math.min(roomB, extra - a);
            const L = len + a + b, ratio = (innerLen + a + b) / L;
            // with less room the ends get harder, down to all steps alike
            const m = Math.min(ramp, Math.max(0, 1 - (1 - ratio) / (1 - want)));
            zones.push({
                s0: p.s0 - a, s1: p.s1 + b, q0: starts[i]![inner] - a, q1: starts[i + 1]![inner] + b,
                inner, ramp: isRound(stair) ? 0 : m, drop: (1 - ratio) / (1 - (isRound(stair) ? 0 : m)),
            });
        }
    });

    const edgeAt = (s: number): Edge => {
        const z = zones.find(q => s > q.s0 + 1e-6 && s < q.s1 - 1e-6);
        if (!z) {
            const i = pieceAt(s), p = list[i]!;
            if (p.seg.type === 'flight') return {s, left: starts[i]!.left + s - p.s0, right: starts[i]!.right + s - p.s0};
            const near = s - p.s0 < p.s1 - s ? i : i + 1;
            return {s, ...starts[near]!};
        }
        const q = innerAt(z, s), outer = z.inner === 'left' ? right : left, side = z.inner === 'left' ? 'right' : 'left';
        const lo = pieceAt(z.s0), hi = pieceAt(z.s1);
        const from = z.inner === 'left' ? left.point(q) : right.point(q);
        const o = outer.hit(from, centre.point(s), starts[lo]![side], starts[hi + 1]![side])
            ?? starts[lo]![side] + ((s - z.s0) / (z.s1 - z.s0)) * (starts[hi + 1]![side] - starts[lo]![side]);
        return z.inner === 'left' ? {s, left: q, right: o} : {s, left: o, right: q};
    };

    const edges: {e: Edge; landing: boolean}[] = [];
    let ri = 0, li = 0;
    for (const what of order) {
        if (what === 'landing') {
            const i = landings[li++]!;
            edges.push({e: {s: list[i]!.s0, ...starts[i]!}, landing: true});
        } else {
            const run = runs[ri]!, c = counts[ri]!;
            for (let k = 0; k < c; k++) edges.push({e: edgeAt(run.s0 + ((run.s1 - run.s0) * k) / c), landing: false});
            ri++;
        }
    }
    const last: Edge = {s: centre.length, left: left.length, right: right.length};

    const place = (q: Pt): Pt => add(rotate(q, stair.rotation), pt(stair.x, stair.y));
    const each = total / (edges.length + 1);
    let narrow = Infinity;
    const steps = edges.map(({e, landing}, i): StairStep => {
        const f = edges[i + 1]?.e ?? last;
        const polygon = concat([left.between(e.left, f.left), right.between(e.right, f.right).toReversed()]);
        if (!landing && zones.some(z => (e.s + f.s) / 2 > z.s0 && (e.s + f.s) / 2 < z.s1)) narrow = Math.min(narrow, f.left - e.left, f.right - e.right);
        return {
            number: i + 1, kind: landing ? 'landing' : 'step', polygon: polygon.map(place), z: each * (i + 1),
            front: [place(left.point(e.left)), place(right.point(e.right))], back: [place(left.point(f.left)), place(right.point(f.right))],
            at: [e.left, e.right],
        };
    });

    // the walking line; on a spiral stair it lies further out than the middle
    const off = (walkShare(stair) - 0.5) * w;
    const walk = concat(list.map(p => {
        if (!off || p.seg.type !== 'turn') return p.centre;
        const rc = p.seg.radius + w / 2, sign = p.seg.angle < 0 ? -1 : 1;
        const a = p.centre[0]!, t = p.centre.length > 1 ? firstDirection(p.centre, rad(Math.abs(p.seg.angle)) / (p.centre.length - 1), sign) : pt(0, -1);
        const c = add(a, mul(pt(-t.y, t.x), sign * rc));
        return p.centre.map(q => add(c, mul(sub(q, c), (rc + off) / rc)));
    }));
    const scale = stair.preset === 'spiral' ? new Path(walk).length / (centre.length || 1) : 1;
    const goings = runs.map((q, i) => ((q.s1 - q.s0) * scale) / counts[i]!);
    const leftPts = left.pts.map(place), rightPts = right.pts.map(place);
    const e = place(end.p);
    return {
        steps, walkingLine: walk.map(place), left: leftPts, right: rightPts, outline: concat([leftPts, rightPts.toReversed()]),
        facts: facts(edges.length + 1, each, goings, counts, new Path(walk).length, stair.width, Number.isFinite(narrow) ? narrow : null, stair.preset === 'spiral'),
        end: {x: e.x, y: e.y, rotation: (((stair.rotation + end.angle) % 360) + 360) % 360}, rise: total,
    };
}
const layouts = new WeakMap<Stair, {rise: number; clear: number; layout: StairLayout}>();
/** The layout of a stair of the document, kept as long as nothing about it changes (documents are immutable). */
export function stairLayoutOf(doc: HomeDoc, stair: Stair): StairLayout {
    if (stair.garden) return gardenLayoutOf(doc, stair);
    const rise = floorToFloor(doc, stair.levelId), clear = isFolding(stair) ? clearOf(doc, stair.levelId) : 0, known = layouts.get(stair);
    if (known?.rise === rise && known.clear === clear) return known.layout;
    const layout = layoutStair(stair, rise, clear);
    if (Object.isFrozen(stair)) layouts.set(stair, {rise, clear, layout});
    return layout;
}
/** The direction an arc given as a polyline starts in: its first chord turned back by half a step. */
function firstDirection(pts: Pt[], step: number, sign: number): Pt {
    return rotate(norm(sub(pts[1]!, pts[0]!)), (-sign * step * 90) / Math.PI);
}

function facts(steps: number, rise: number, goings: number[], counts: number[], run: number, width: number, inner: number | null, spiral: boolean): StairFacts {
    const going = goings.length ? Math.min(...goings) : 0, rule = 2 * rise + going;
    const hints: StairHint[] = [];
    if (rise > STAIR.riseMax + 5e-4) hints.push('rise');
    if (rule < STAIR.ruleMin - 5e-4 || 2 * rise + Math.max(0, ...goings) > STAIR.ruleMax + 5e-4) hints.push('rule');
    if (going < STAIR.goingMin - 5e-4) hints.push('going');
    if (width < STAIR.width - 5e-4) hints.push('width');
    // a spiral stair always runs to nothing at its newel; that is what it is
    if (!spiral && inner !== null && inner < STAIR.winderInnerMin - 5e-4) hints.push('winder');
    if (goings.length > 1 && Math.max(...goings) - going > 0.005) hints.push('uneven');
    if (Math.max(0, ...counts) > 18) hints.push('long');
    return {
        steps, rise, going, rule, run, pitch: (Math.atan2(rise, going || 1e-6) * 180) / Math.PI, winderInner: inner, hints,
        rating: rise > 0.21 || going < 0.2 ? 'steep' : hints.length ? 'fair' : 'good',
    };
}

/**
 * The hole a stair needs in the floor it arrives at: from the first step where somebody would hit the edge of the ceiling
 * (less than 2.00 m) to its end. `slab` is the thickness of that floor. null when the stair does not reach it.
 */
export function stairHole(layout: StairLayout, rise: number, slab: number, headroom: number = STAIR.headroom): Pt[] | null {
    if (layout.rise < rise - slab - 1e-3) return null;
    const under = rise - slab;
    const i = layout.steps.findIndex(s => s.z + headroom > under + 1e-6);
    if (i < 0) return null;
    const from = layout.steps[i]!.front;
    return concat([tail(layout.left, from[0]), tail(layout.right, from[1]).toReversed()]);
}
/** The end of a path from a point on it. */
function tail(path: Pt[], from: Pt): Pt[] {
    let best = 1, d = Infinity;
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1]!, v = sub(path[i]!, a), l2 = dot(v, v);
        const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(from, a), v) / l2)) : 0;
        const e = dist(from, add(a, mul(v, t)));
        if (e < d - 1e-7) {
            d = e;
            best = i;
        }
    }
    return concat([[from], path.slice(best)]);
}

export interface StairLine {
    /**
     * outline: closed. step: a front edge. walk: the walking line, `arrow` at its end, starts at the first step.
     * cut: the break line where the plan cuts the stair. hatch: the opening in the ceiling overhead; reach: where its ladder will stand. Lines with `above` lie over the cut: draw them dashed or faint.
     */
    style: 'outline' | 'step' | 'walk' | 'cut' | 'arrow' | 'hatch' | 'reach';
    points: Pt[];
    closed?: boolean;
    above?: boolean;
}
/** The symbol in the plan. `cut`: the height at which the plan cuts the stair; null shows all of it (seen from above). */
export function stairSymbol(layout: StairLayout, cut: number | null = 1.1): StairLine[] {
    if (layout.hatch) return foldingSymbol(layout, cut === null);
    const out: StairLine[] = [{style: 'outline', points: layout.outline, closed: true}];
    const at = cut === null ? layout.steps.length : layout.steps.findIndex(s => s.z > cut);
    const k = at < 0 ? layout.steps.length : at;
    layout.steps.forEach((s, i) => out.push({style: 'step', points: [...s.front], ...(i > k ? {above: true} : {})}));
    const end = layout.walkingLine;
    out.push({style: 'walk', points: end});
    const tip = end.at(-1), before = end.at(-2);
    if (tip && before) {
        const d = norm(sub(tip, before)), a = 0.14;
        out.push({style: 'arrow', points: [add(tip, mul(rotate(d, 150), a)), tip, add(tip, mul(rotate(d, -150), a))]});
    }
    const s = layout.steps[k];
    if (s && k > 0) {
        // a slanted double line with a zigzag across this step
        const [p, q] = [lerp(s.front[0], s.back[0], 0.35), lerp(s.front[1], s.back[1], 0.65)];
        const d = norm(sub(q, p)), n = pt(d.y, -d.x), m = lerp(p, q, 0.5), z = Math.min(0.05, dist(p, q) / 8);
        out.push({style: 'cut', points: [add(p, mul(d, -z)), add(m, mul(d, -z)), add(add(m, mul(d, -z / 3)), mul(n, z)), add(add(m, mul(d, z / 3)), mul(n, -z)), add(m, mul(d, z)), add(q, mul(d, z))]});
    }
    return out;
}

// ---- in the house -----------------------------------------------------------------------------------------------------

/** The hole a stair of the document cuts into the floor above it, or null. */
export function stairHoleOf(doc: HomeDoc, stair: Stair): Pt[] | null {
    if (stair.garden) return null;
    const from = levelOf(doc, stair.levelId), to = levelAbove(doc, stair.levelId);
    if (!from || !to || stair.cutsFloor === false) return null;
    // the lid lies in it when it is folded up
    if (isFolding(stair)) return stairLayoutOf(doc, stair).hatch!;
    const rise = to.elevation - from.elevation;
    // the ceiling hangs at the level's clear height; what is between it and the floor above is the slab
    return stairHole(stairLayoutOf(doc, stair), rise, Math.max(0, rise - from.height));
}
/**
 * The least height over the steps, and where: under the edge of the ceiling, the ceiling of the storey above, and roofs.
 * null: nothing above it.
 */
export function stairHeadroom(doc: HomeDoc, stair: Stair): {height: number; at: Pt} | null {
    // one stands on the ladder with the head in the hatch: what counts is over its end (stairFactsOf)
    if (isFolding(stair)) return null;
    const from = levelOf(doc, stair.levelId), to = levelAbove(doc, stair.levelId);
    if (!from) return null;
    const layout = stairLayoutOf(doc, stair), hole = stairHoleOf(doc, stair);
    const covers = [roofCover(doc, from.id), ...(to ? [roofCover(doc, to.id)] : [])];
    let best: {height: number; at: Pt} | null = null;
    layout.steps.forEach((s, i) => {
        // a step belongs to the hole or not as a whole: its front edge is where the head passes
        const free = hole !== null && pointInPolygon(centroid(s.polygon), hole);
        const flat = free && to ? to.elevation + to.height : from.elevation + from.height;
        const line = [0.15, 0.5, 0.85].flatMap(t => [lerp(s.front[0], s.front[1], t), ...(i === layout.steps.length - 1 ? [lerp(s.back[0], s.back[1], t)] : [])]);
        for (const p of line) {
            const roofs = covers.map(c => c.at(p)).filter(z => z !== null);
            // under a roof the ceiling is the roof, flat or not
            const top = Math.min(roofs.length && (free || !to) ? Infinity : flat, ...roofs);
            const height = top - from.elevation - s.z;
            if (!best || height < best.height) best = {height, at: p};
        }
    });
    return best;
}
/** The facts of a stair where it stands: with the headroom among the hints. */
export function stairFactsOf(doc: HomeDoc, stair: Stair): StairFacts & {headroom: number | null} {
    if (isFolding(stair)) {
        const layout = stairLayoutOf(doc, stair), {hints, headroom} = foldingFacts(doc, stair, layout);
        return {...layout.facts, hints, headroom};
    }
    const f = stairLayoutOf(doc, stair).facts, headroom = stairHeadroom(doc, stair)?.height ?? null;
    if (headroom === null || headroom >= STAIR.headroom - 5e-3) return {...f, headroom};
    return {...f, headroom, hints: [...f.hints, 'headroom'], rating: f.rating === 'good' ? 'fair' : f.rating};
}
/** Another number of steps that would be comfortable in the same length, for a one-click offer; null when there is none. */
export function betterSteps(doc: HomeDoc, stair: Stair): number | null {
    if (stair.garden) return null;
    return isFolding(stair) ? null : betterStepsFor(stair, floorToFloor(doc, stair.levelId));
}
/** The same for a stair that does not stand yet: a new one starts with the number it would recommend. */
export function betterStepsFor(stair: Stair, rise: number): number | null {
    const now = layoutStair(stair, rise).facts;
    if (now.rating === 'good') return null;
    const score = (f: StairFacts) => f.hints.length * 10 + Math.abs(f.rule - STAIR.rule) * 100;
    let best: number | null = null, least = score(now);
    for (let n = Math.max(3, now.steps - 4); n <= now.steps + 4; n++) {
        const f = layoutStair({...stair, steps: n}, rise).facts;
        if (f.hints.length < now.hints.length && score(f) < least) {
            least = score(f);
            best = f.steps;
        }
    }
    return best;
}

/**
 * Drag a stair's end to a point: the flights get longer or shorter so that it ends there, exactly. A straight stair whose end
 * is pulled around a corner becomes a quarter turn, pulled back beside its start a half turn. What to change in the stair;
 * its start, direction and width stay.
 */
export function fitStair(doc: HomeDoc, stair: Stair, target: Pt): Pick<Stair, 'segments' | 'preset'> {
    const rise = stair.rise ?? floorToFloor(doc, stair.levelId), w = stair.width;
    const local = rotate(sub(target, pt(stair.x, stair.y)), -stair.rotation), ahead = -local.y, aside = local.x;
    const n = stairRises(rise, stair.steps), least = 0.1 * (n - 1);
    const hasTurn = stair.segments.some(s => s.type === 'turn');
    if (!hasTurn) {
        const straight = (): Pick<Stair, 'segments' | 'preset'> => ({preset: 'straight', segments: [flight(Math.max(least, ahead))]});
        if (Math.abs(aside) < 0.75 * w) return straight();
        const sign = Math.sign(aside), run = (n - 1) * idealGoing(rise / n);
        const quarter = {preset: 'quarter-winder' as const, segments: [flight(ahead - w / 2), turn(90 * sign, 0, 'winder'), flight(Math.abs(aside) - w / 2)]};
        const long = ahead + Math.abs(aside) - w + (Math.PI * w) / 4;
        if (ahead >= w / 2 && long > run * 0.6) return quarter;
        const radius = Math.max(0.02, (Math.abs(aside) - w) / 2), both = Math.max(0, run - Math.PI * (radius + w / 2));
        const first = Math.min(both, Math.max(0, (both + ahead) / 2));
        return {preset: 'half-winder', segments: [flight(first), turn(180 * sign, radius, 'winder'), flight(both - first)]};
    }
    const segments = stair.segments.map(s => ({...s})), gap = sub(local, pieces({...stair, segments}).end.p);
    let angle = 0;
    const flights: {i: number; d: Pt}[] = [];
    segments.forEach((s, i) => {
        if (s.type === 'turn') angle += s.angle;
        else flights.push({i, d: rotate(pt(0, -1), angle)});
    });
    const grow = (i: number, by: number) => {
        const s = segments[i]!;
        if (s.type === 'flight') s.length = r4(Math.max(0, s.length + by));
    };
    const last = flights.at(-1);
    if (last) {
        const other = flights.findLast(f => Math.abs(cross(f.d, last.d)) > 0.1);
        if (other) {
            const den = cross(other.d, last.d);
            grow(other.i, cross(gap, last.d) / den);
            grow(last.i, cross(other.d, gap) / den);
        } else {
            grow(last.i, dot(gap, last.d));
            // beside each other: the well between the flights gives way
            const half = segments.find(s => s.type === 'turn' && Math.abs(Math.abs(s.angle) - 180) < 1);
            if (half?.type === 'turn') half.radius = r4(Math.max(0, half.radius + (gap.x * Math.sign(half.angle)) / 2));
        }
    }
    return {segments, preset: stair.preset};
}

// ---- a stair in one rectangle -------------------------------------------------------------------------------------------

/** How one gets on or off at an end of the rectangle: over its short side, or over its long side at the left or right going up. */
export type StairEnd = 'left' | 'straight' | 'right';
/**
 * A stair whose outline is one rectangle: a flight, and at each end nothing or a quarter turn with winders around a sharp newel.
 * Derived from the segments, never stored. It is the frame in which one thinks of such a stair: its ends turn within it.
 */
export interface StairStrip {
    /** the middle of the short side at the bottom */
    start: Pt;
    /** the way the flight goes, like Stair.rotation */
    rotation: number;
    length: number;
    width: number;
    bottom: StairEnd;
    top: StairEnd;
}
const SIGN: Record<StairEnd, -1 | 0 | 1> = {left: -1, straight: 0, right: 1};
const cornersOf = (s: Pick<StairStrip, 'bottom' | 'top'>): number => Math.abs(SIGN[s.bottom]) + Math.abs(SIGN[s.top]);
/** The shortest rectangle its turns fit in. */
export const stripLeast = (s: Pick<StairStrip, 'bottom' | 'top' | 'width'>): number => r4(Math.max(0.1, cornersOf(s) * s.width));
const onAxis = (s: StairStrip): {d: Pt; r: Pt} => ({d: rotate(pt(0, -1), s.rotation), r: rotate(pt(1, 0), s.rotation)});

/** null: this stair is no single rectangle. */
export function stairStrip(stair: Pick<Stair, 'x' | 'y' | 'rotation' | 'width' | 'segments'> & {preset?: StairPreset}): StairStrip | null {
    if (stair.preset === 'folding') return null;
    const list = [...stair.segments], w = stair.width;
    const end = (s: StairSegment | undefined): StairEnd | null =>
        s?.type === 'turn' && s.steps === 'winder' && s.radius < 1e-6 && Math.abs(Math.abs(s.angle) - 90) < 1e-6 ? (s.angle < 0 ? 'left' : 'right') : null;
    const bottom = end(list[0]), top = list.length > 1 ? end(list.at(-1)) : null;
    if (bottom) list.shift();
    if (top) list.pop();
    const only = list[0];
    if (list.length !== 1 || only?.type !== 'flight') return null;
    const s: StairStrip = {start: pt(stair.x, stair.y), rotation: stair.rotation, length: 0, width: w, bottom: bottom ?? 'straight', top: top ?? 'straight'};
    s.length = r4(only.length + cornersOf(s) * w);
    if (bottom) {
        const f = rotate(pt(0, -1), stair.rotation);
        s.rotation = turned(stair.rotation + 90 * SIGN[bottom]);
        s.start = add(s.start, mul(sub(f, onAxis(s).d), w / 2));
    }
    return s;
}
const turned = (a: number): number => r4(((a % 360) + 360) % 360);
/** The stair that fills this rectangle. */
export function stripStair(s: StairStrip): Pick<Stair, 'x' | 'y' | 'rotation' | 'width' | 'segments' | 'preset'> {
    const w = r4(s.width), rotation = turned(s.rotation - 90 * SIGN[s.bottom]);
    const p = s.bottom === 'straight' ? s.start : sub(s.start, mul(sub(rotate(pt(0, -1), rotation), onAxis(s).d), w / 2));
    const end = (e: StairEnd) => (e === 'straight' ? [] : [turn(90 * SIGN[e], 0, 'winder')]);
    // half a width may end in half a tenth of a millimetre: rounded to that, going there and back would let the rectangle creep
    const fine = (v: number) => Math.round(v * 1e5) / 1e5;
    return {
        x: fine(p.x), y: fine(p.y), rotation, width: w, segments: [...end(s.bottom), flight(Math.max(s.length, stripLeast(s)) - cornersOf(s) * w), ...end(s.top)],
        preset: cornersOf(s) ? 'winder-ends' : 'straight',
    };
}
/** Other ends in the same rectangle. It only grows when the turns would not fit in. */
export const turnEnds = (s: StairStrip, ends: Partial<Pick<StairStrip, 'bottom' | 'top'>>): StairStrip => ({...s, ...ends});
/** Another length or width. `hold` is what stays: -1 the bottom or the left side, 1 the top or the right side, 0 the middle. */
export function resizeStrip(s: StairStrip, axis: 'length' | 'width', value: number, hold: -1 | 0 | 1): StairStrip {
    const {d, r} = onAxis(s), most = cornersOf(s) ? s.length / cornersOf(s) : 20;
    // what was not typed stays as it is: the turns set how short and how wide it can get
    const v = r4(axis === 'length' ? Math.min(100, Math.max(stripLeast(s), value)) : Math.min(20, most, Math.max(0.3, value)));
    const by = axis === 'length' ? mul(d, ((s.length - v) * (hold + 1)) / 2) : mul(r, ((s.width - v) * hold) / 2);
    return {...s, [axis]: v, start: add(s.start, by)};
}
/** The mirror image: a rectangle stays where it is and is climbed from its other side, any other stair turns the other way. A folding one hangs from its other end. */
export function flipStair(stair: Stair): Partial<Stair> {
    if (isFolding(stair)) return atHatch(turnHatch(hatchPlace(stair)), stair.hatch);
    const s = stairStrip(stair), other: Record<StairEnd, StairEnd> = {left: 'right', straight: 'straight', right: 'left'};
    return s && cornersOf(s) ? stripStair({...s, bottom: other[s.bottom], top: other[s.top]}) : {segments: mirrorSegments(stair.segments)};
}

// ---- presets ----------------------------------------------------------------------------------------------------------

export interface StairPresetSpec {
    id: StairPreset;
    name: Text;
    width: number;
    /** false: mirroring gives the same stair */
    mirrors: boolean;
    /** the segments for a rise, with a comfortable going and evenly shared flights; turns go to the right */
    segments(rise: number, width: number, steps?: number): StairSegment[];
}
const flight = (length: number): StairSegment => ({type: 'flight', length: r4(Math.max(0, length))});
const turn = (angle: number, radius: number, steps: 'winder' | 'landing'): StairSegment => ({type: 'turn', angle: r4(angle), radius: r4(radius), steps});
/** treads and their going */
function plan(rise: number, steps?: number): {t: number; g: number} {
    const n = stairRises(rise, steps);
    return {t: n - 1, g: idealGoing(rise / n)};
}
const winders = (angles: number[], radius: number) => (rise: number, width: number, steps?: number): StairSegment[] => {
    const {t, g} = plan(rise, steps);
    const arcs = angles.reduce((a, b) => a + rad(Math.abs(b)) * (radius + width / 2), 0);
    const each = Math.max(0, t * g - arcs) / (angles.length + 1);
    return [flight(each), ...angles.flatMap(a => [turn(a, radius, 'winder'), flight(each)])];
};
export const stairPresets: StairPresetSpec[] = [
    {id: 'straight', name: {de: 'Gerade', en: 'Straight'}, width: 1, mirrors: false, segments: (rise, _w, steps) => {
        const {t, g} = plan(rise, steps);
        return [flight(t * g)];
    }},
    {id: 'quarter-winder', name: {de: 'Viertelgewendelt', en: 'Quarter turn, winders'}, width: 0.95, mirrors: true, segments: winders([90], 0)},
    {id: 'half-winder', name: {de: 'Halbgewendelt', en: 'Half turn, winders'}, width: 0.95, mirrors: true, segments: winders([180], 0.05)},
    {id: 'winder-ends', name: {de: 'Eingedreht', en: 'Turned ends'}, width: 0.95, mirrors: true, segments: (rise, width, steps) => {
        const {t, g} = plan(rise, steps);
        // the rectangle is what one measures: whole centimetres
        const length = Math.round((Math.max(0, t * g - rad(180) * (width / 2)) + 2 * width) * 100) / 100;
        return [turn(90, 0, 'winder'), flight(length - 2 * width), turn(90, 0, 'winder')];
    }},
    {id: 'double-quarter', name: {de: 'Zweimal viertelgewendelt', en: 'Two quarter turns'}, width: 0.95, mirrors: true, segments: winders([90, 90], 0)},
    {id: 's-shape', name: {de: 'S-Form', en: 'S-shape'}, width: 0.95, mirrors: true, segments: winders([90, -90], 0)},
    {id: 'quarter-landing', name: {de: 'L mit Podest', en: 'L with landing'}, width: 1, mirrors: true, segments: (rise, _w, steps) => {
        const {t, g} = plan(rise, steps), a = Math.ceil((t - 1) / 2);
        return [flight(a * g), turn(90, 0, 'landing'), flight((t - 1 - a) * g)];
    }},
    {id: 'half-landing', name: {de: 'U mit Podest', en: 'U with landing'}, width: 1, mirrors: true, segments: (rise, _w, steps) => {
        const {t, g} = plan(rise, steps), a = Math.ceil((t - 1) / 2);
        return [flight(a * g), turn(180, 0.05, 'landing'), flight((t - 1 - a) * g)];
    }},
    {id: 'curved', name: {de: 'Bogentreppe', en: 'Curved'}, width: 1, mirrors: true, segments: (rise, width, steps) => {
        const {t, g} = plan(rise, steps);
        return [turn(90, Math.max(0.3, (t * g) / rad(90) - width / 2), 'winder')];
    }},
    {id: 'spiral', name: {de: 'Spindeltreppe', en: 'Spiral'}, width: 0.85, mirrors: true, segments: (rise, width, steps) => {
        const {t} = plan(rise, steps), radius = 0.08;
        return [turn(Math.min(330, (t * STAIR.goingMin * 180) / Math.PI / (radius + 0.62 * width)), radius, 'winder')];
    }},
];
/** Not one of the forms a stair can be changed into: it hangs in the ceiling and is no way to live with. */
export const foldingPreset: StairPresetSpec = {
    id: 'folding', name: {de: 'Bodentreppe', en: 'Folding attic stair'}, width: FOLDING.width, mirrors: false, segments: rise => [flight(reachFor(FOLDING.angle, rise - 0.25))],
};
export const stairPreset = (id: StairPreset): StairPresetSpec | undefined => (id === 'folding' ? foldingPreset : stairPresets.find(p => p.id === id));
export const mirrorSegments = (segments: readonly StairSegment[]): StairSegment[] =>
    segments.map(s => (s.type === 'turn' ? {...s, angle: -s.angle} : {...s}));
/** The outline's area, e.g. for lists. */
export const stairArea = (layout: StairLayout): number => area(layout.outline);

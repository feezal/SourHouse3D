// The snapping: what a point, a length along a direction, a single measure or a whole box catches near the pointer, and why.
// Pure geometry in plan metres; tolerances come in screen pixels (tuning.ts). Every candidate carries a rank (a corner beats a
// guide, whatever the distance), a key (what is held stays held a little longer: no flicker) and a word that is shown.
import type {HomeDoc, Id, Item, Pt, Wall} from '../model/types.ts';
import {levelBelow, onLevel, wallsOf} from '../model/doc.ts';
import {
    add, cross, deg, dist, dot, leftOf, len, lerp, lineIntersect, mul, nearestOnSegment, norm, pointInPolygon, rad, rotate, roundPt, sub,
} from '../geom/vec.ts';
import {dormerFace} from '../geom/dormer-windows.ts';
import {levelRooms} from '../geom/rooms.ts';
import {levelGraph, type WallOutline} from '../geom/walls.ts';
import {bestEqualGap, type GapBox, type GapCandidate} from './gaps.ts';
import {TUNE, roundStep, toStep} from './tuning.ts';
import type {OverlayShape} from './types.ts';

/** i18n key without its prefix `snap.` */
export type Word =
    | 'corner' | 'middle' | 'wall' | 'face' | 'close' | 'below' | 'edge' | 'point'
    | 'square' | 'parallel' | 'straight' | 'diagonal' | 'step'
    | 'level' | 'extension' | 'equal' | 'gap' | 'centred' | 'flush' | 'touch' | 'window' | 'storey' | 'headroom' | 'roof' | 'seat' | 'docked' | 'aimed' | 'axis' | 'fills' | 'noceiling' | 'sill' | 'area' | 'ground'
    | 'inwall' | 'line' | 'lineEnd' | 'upright' | 'sameHeight' | 'jamb' | 'dormer' | 'zoneLow' | 'zoneHigh' | 'floor' | 'ceiling';

export interface SnapPoint { p: Pt; word: Word; key: string; rank?: number }
export interface SnapSegment {
    a: Pt;
    b: Pt;
    word: Word;
    key: string;
    /** half the thickness of the body around it: anywhere in the body counts as near */
    half?: number;
    wallId?: Id;
}
export interface SceneBox { id: Id; p: Pt; w: number; d: number; rotation: number }

export interface SnapScene {
    points: SnapPoint[];
    segments: SnapSegment[];
    /** measures that are there already: a new one likes to be the same */
    lengths: number[];
    /** distinct directions of the walls, degrees 0…90 */
    directions: number[];
    /** the main direction of the house, degrees −45…45 */
    frame: number;
    boxes: SceneBox[];
    /** shared with everybody who asks for the level's joints: read only */
    outlines: ReadonlyMap<Id, WallOutline>;
}

export interface SceneOptions {
    /** what moves cannot be a target */
    skip?: ReadonlySet<Id>;
    /** walls by their axes (drawing walls), by their faces (everything else), or both */
    walls: 'axis' | 'faces' | 'both';
    below?: boolean;
    boxes?: boolean;
    /** seen from the garden: the outer faces of the house and its doors and windows, nothing that is indoors or below */
    outside?: boolean;
    /** for terraces: in line with the cheeks of the dormers and, so that a railing clears them, the sides of the doors in them; the edges of the roofs */
    fronts?: boolean;
}
/** Garden areas, fences and hedges; a railing may as well stand on a gallery. */
export const inGarden = (r: {kind: string}, barrier?: string): boolean => r.kind === 'zone' || (r.kind === 'barrier' && (barrier === 'fence' || barrier === 'hedge' || barrier === 'wall'));

const mod = (v: number, m: number): number => ((v % m) + m) % m;
/** direction → degrees on the plan, clockwise from +x */
export const angleOf = (d: Pt): number => deg(Math.atan2(d.y, d.x));
export const dirOf = (degrees: number): Pt => {
    // exact for right angles: what is drawn level stays level in the document
    const a = mod(degrees, 360);
    if (a === 0) return {x: 1, y: 0};
    if (a === 90) return {x: 0, y: 1};
    if (a === 180) return {x: -1, y: 0};
    if (a === 270) return {x: 0, y: -1};
    return {x: Math.cos(rad(a)), y: Math.sin(rad(a))};
};
/** the smallest turn between two angles, −180…180 */
export const turn = (a: number, b: number): number => mod(b - a + 180, 360) - 180;

export function buildScene(doc: HomeDoc, levelId: Id, o: SceneOptions): SnapScene {
    const s: SnapScene = {points: [], segments: [], lengths: [], directions: [], frame: 0, boxes: [], outlines: new Map()};
    const skip = o.skip ?? new Set<Id>();
    const walls = wallsOf(doc, levelId);
    s.outlines = levelGraph(doc, levelId).outlines;
    const weight = new Map<number, number>();
    const seenEnds = new Set<string>();
    const rooms = o.outside ? levelRooms(doc, levelId) : null;
    if (rooms) addOuterFaces(s, doc, levelId, rooms.exteriors);
    for (const w of walls) {
        if (skip.has(w.id)) continue;
        // a wall that stands free in the garden is part of no house
        const free = rooms?.sides.get(w.id);
        if (!rooms || (free && free.left < 0 && free.right < 0)) addWall(s, w, s.outlines.get(w.id), o.walls, seenEnds);
        const l = dist(w.a, w.b);
        if (l < 1e-6 || w.sagitta) continue;
        const q = Math.round(mod(angleOf(sub(w.b, w.a)), 90) * 100) / 100 % 90;
        weight.set(q, (weight.get(q) ?? 0) + l);
        if (!s.lengths.some(x => Math.abs(x - l) < 1e-4)) s.lengths.push(l);
    }
    const byWeight = [...weight].sort((a, b) => b[1] - a[1]);
    s.directions = byWeight.map(x => x[0]);
    const main = s.directions[0] ?? 0;
    s.frame = main > 45 ? main - 90 : main;

    const under = o.below === false || o.outside ? undefined : levelBelow(doc, levelId);
    if (under) {
        const lower = wallsOf(doc, under.id);
        const outlines = levelGraph(doc, under.id).outlines;
        const seen = new Set<string>();
        const add1 = (p: Pt) => once(seen, p, () => s.points.push({p, word: 'below', key: `b${keyOf(p)}`, rank: 1}));
        for (const w of lower) {
            if (w.sagitta) continue;
            const ol = outlines.get(w.id);
            if (o.walls !== 'faces') {
                add1(w.a);
                add1(w.b);
                s.segments.push({a: w.a, b: w.b, word: 'below', key: `b${w.id}`});
            }
            if (o.walls !== 'axis' && ol) {
                for (const line of [ol.left, ol.right]) {
                    const a = line[0], b = line.at(-1);
                    if (!a || !b) continue;
                    add1(a);
                    add1(b);
                    s.segments.push({a, b, word: 'below', key: `b${w.id}${line === ol.left ? 'l' : 'r'}`});
                }
            }
        }
    }
    for (const z of [...onLevel(doc.zones, levelId), ...onLevel(doc.rooms, levelId).filter(r => !r.auto)]) {
        if (!skip.has(z.id) && !z.hidden) addPolygon(s, z.id, z.polygon, true, 'shape' in z && !!z.shape);
    }
    for (const b of onLevel(doc.barriers, levelId)) if (!skip.has(b.id) && !b.hidden) addPolygon(s, b.id, b.points, b.closed ?? false, !!b.shape);
    if (o.fronts) addFronts(s, doc);
    if (o.boxes) {
        for (const i of onLevel(doc.items, levelId)) if (!skip.has(i.id) && !i.hidden && !rooms?.exteriors.some(r => pointInPolygon(i, r))) s.boxes.push(boxOf(i));
    }
    return s;
}

/** so far beside a door a terrace may end: its railing stands on this strip and not in the way */
export const BESIDE_DOOR = 0.15;
function addFronts(s: SnapScene, doc: HomeDoc): void {
    for (const r of Object.values(doc.roofs)) if (!r.hidden) addPolygon(s, r.id, r.footprint, true);
    for (const d of Object.values(doc.dormers)) {
        const f = d.kind === 'cut' || d.hidden ? null : dormerFace(doc, d.id);
        if (!f) continue;
        const put = (at: number, word: Word, key: string): void => {
            const a = add(f.mid, mul(f.right, at));
            s.segments.push({a, b: add(a, mul(f.out, 8)), word, key: `f${d.id}${key}`});
        };
        for (const k of [-1, 1]) put(k * d.width / 2, 'dormer', `s${k}`);
        f.places.forEach(({window, built: b}, i) => { if (window.door && b) for (const k of [-1, 1]) put(b.at + k * (b.width / 2 + BESIDE_DOOR), 'jamb', `d${i}${k}`); });
    }
}

export const boxOf = (i: Pick<Item, 'id' | 'x' | 'y' | 'w' | 'd' | 'rotation'>): SceneBox =>
    ({id: i.id, p: {x: i.x, y: i.y}, w: i.w, d: i.d, rotation: i.rotation});

const keyOf = (p: Pt): string => `${p.x.toFixed(3)},${p.y.toFixed(3)}`;
function once(seen: Set<string>, p: Pt, fn: () => void): void {
    const k = keyOf(p);
    if (seen.has(k)) return;
    seen.add(k);
    fn();
}

function addWall(s: SnapScene, w: Wall, ol: WallOutline | undefined, mode: SceneOptions['walls'], seen: Set<string>): void {
    if (mode !== 'faces' || !ol) {
        for (const p of [w.a, w.b]) once(seen, p, () => s.points.push({p, word: 'corner', key: `c${keyOf(p)}`}));
        const axis = ol?.axis ?? [w.a, w.b];
        for (let i = 0; i + 1 < axis.length; i++) {
            s.segments.push({a: axis[i]!, b: axis[i + 1]!, word: 'wall', key: `w${w.id}:${i}`, half: w.thickness / 2, wallId: w.id});
        }
        if (axis.length === 2) s.points.push({p: lerp(w.a, w.b, 0.5), word: 'middle', key: `m${w.id}`, rank: 1});
    }
    if (mode !== 'axis' && ol) {
        for (const [side, line] of [['l', ol.left], ['r', ol.right]] as const) {
            const first = line[0], last = line.at(-1);
            if (!first || !last) continue;
            for (const p of [first, last]) once(seen, p, () => s.points.push({p, word: 'corner', key: `c${keyOf(p)}`}));
            for (let i = 0; i + 1 < line.length; i++) {
                s.segments.push({a: line[i]!, b: line[i + 1]!, word: 'face', key: `f${w.id}${side}${i}`, wallId: w.id});
            }
            if (line.length === 2) s.points.push({p: lerp(first, last, 0.5), word: 'middle', key: `m${w.id}${side}`, rank: 1});
        }
    }
}

function addOuterFaces(s: SnapScene, doc: HomeDoc, levelId: Id, rings: readonly (readonly Pt[])[]): void {
    rings.forEach((ring, k) => ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]!;
        s.points.push({p, word: 'corner', key: `c${keyOf(p)}`});
        if (dist(p, q) < 1e-3) return;
        s.segments.push({a: p, b: q, word: 'face', key: `x${k}:${i}`});
        s.points.push({p: lerp(p, q, 0.5), word: 'middle', key: `mx${k}:${i}`, rank: 1});
        // where a door or a window begins and ends in this face: a terrace as wide as its door
        const d = norm(sub(q, p));
        for (const o of Object.values(doc.openings)) {
            const w = doc.walls[o.wallId];
            if (!w || w.levelId !== levelId || w.sagitta || o.hidden) continue;
            const u = norm(sub(w.b, w.a)), at = add(w.a, mul(u, o.pos)), t = dot(sub(at, p), d);
            if (Math.abs(cross(u, d)) > 1e-3 || Math.abs(Math.abs(cross(d, sub(at, p))) - w.thickness / 2) > 0.01 || t < 0 || t > dist(p, q)) continue;
            for (const side of [-1, 1]) s.points.push({p: add(p, mul(d, t + side * o.width / 2)), word: 'window', key: `o${o.id}${side}`, rank: 1});
        }
    }));
}

function addPolygon(s: SnapScene, id: Id, points: readonly Pt[], closed: boolean, bent = false): void {
    points.forEach((p, i) => {
        const before = points[i - 1] ?? (closed ? points.at(-1) : undefined), after = points[i + 1] ?? (closed ? points[0] : undefined);
        // in a bend only the line counts, not each of its many points
        if (!bent || !before || !after || dot(norm(sub(p, before)), norm(sub(after, p))) < 0.94) s.points.push({p, word: 'point', key: `p${id}:${i}`});
        const q = points[i + 1] ?? (closed ? points[0] : undefined);
        if (q) s.segments.push({a: p, b: q, word: 'edge', key: `e${id}:${i}`});
    });
}

// ── choosing ────────────────────────────────────────────────────────────────

export interface Candidate<T> {
    key: string;
    /** lower wins, whatever the distance */
    rank: number;
    /** distance from the pointer and how far it may be, same unit */
    d: number;
    tol: number;
    value: T;
}

/** The best candidate in reach. What was held last time is let go later and is not taken over by a near tie. */
export function choose<T>(list: Iterable<Candidate<T>>, held?: string | null, steal: number = TUNE.steal): Candidate<T> | null {
    let best: Candidate<T> | null = null, bestD = 0;
    for (const c of list) {
        const mine = c.key === held;
        if (c.d > (mine ? c.tol * TUNE.hold : c.tol)) continue;
        const d = mine ? c.d - steal : c.d;
        if (!best || c.rank < best.rank || (c.rank === best.rank && d < bestD - 1e-9)) {
            best = c;
            bestD = d;
        }
    }
    return best;
}

/** What the last result held, handed to the next call. */
export interface Held { point?: string; dir?: string; t?: string; x?: string; y?: string }

export interface Snap {
    p: Pt;
    word: Word | null;
    guides: OverlayShape[];
    held: Held;
    /** a wall whose body the point lies on */
    wallId?: Id;
}

export interface PointOptions {
    pxPerM: number;
    grid?: number;
    /** Alt, or the setting: only what was typed counts */
    off?: boolean;
    held?: Held | undefined;
    /** drawing a line from here… */
    from?: Pt | undefined;
    /** …after a piece in this direction */
    previous?: Pt | undefined;
    /** Shift, or a typed angle: only along this direction */
    lock?: Pt | undefined;
    /** the locked direction was typed: never the opposite one */
    oneWay?: boolean;
    /** typed; measured from `from` + `inset` */
    length?: number | undefined;
    /** the piece of the line inside the wall it starts from; lengths are clear ones */
    inset?: number;
    /** walls this thick stand here: while the line runs square to what came before, a point off it by less than that is no target */
    near?: number;
    /** the tool's own points, e.g. the start of the chain */
    extra?: readonly SnapPoint[];
}

export function snapPoint(scene: SnapScene, p: Pt, o: PointOptions): Snap {
    const px = o.pxPerM, inset = o.inset ?? 0, from = o.from;
    if (from && (o.lock || o.length !== undefined || o.off)) {
        const raw = sub(p, from);
        const direction = o.lock || o.off ? null : snapDirection(scene, from, p, o);
        let d = o.lock ?? direction?.dir ?? norm(raw);
        if (o.lock && !o.oneWay && dot(raw, d) < 0) d = mul(d, -1);
        const held: Held = direction ? {dir: direction.key} : {};
        const word = direction?.word ?? null;
        if (o.length !== undefined) {
            const q = add(from, mul(d, o.length + inset));
            return {p: roundPt(q), word, guides: rayGuide(from, q, word), held};
        }
        const t = Math.max(0, dot(raw, d));
        if (o.off) return {p: roundPt(add(from, mul(d, Math.round(t * 1000) / 1000))), word: null, guides: [], held: {}};
        return along(scene, from, d, t, o, held, word);
    }
    if (o.off) return {p: {x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000}, word: null, guides: [], held: {}};

    // 1. a point
    const points: Candidate<SnapPoint>[] = [];
    const clean = from && o.near ? snapDirection(scene, from, p, o) : null;
    const besides = (s: SnapPoint): boolean => {
        if (!from || !clean || (clean.word !== 'square' && clean.word !== 'straight') || s.word === 'close') return false;
        const off = Math.abs(cross(clean.dir, sub(s.p, from)));
        return off > 0.001 && off < o.near!;
    };
    for (const s of [...(o.extra ?? []), ...scene.points]) {
        if (from && (dist(s.p, from) < TUNE.minLength || besides(s))) continue;
        const d = dist(s.p, p) * px;
        if (d > TUNE.corner * TUNE.hold) continue;
        points.push({key: s.key, rank: s.rank ?? 0, d, tol: s.rank ? TUNE.middle : TUNE.corner, value: s});
    }
    const hit = choose(points, o.held?.point);
    if (hit) {
        return {
            p: roundPt(hit.value.p), word: hit.value.word, held: {point: hit.key},
            guides: [{type: 'point', p: hit.value.p, mark: MARK[hit.value.word] ?? 'square', style: 'guide'}],
        };
    }

    // 2. drawing a line: a clean direction, then what lies along it
    if (from) {
        const direction = snapDirection(scene, from, p, o);
        if (direction) {
            const t = Math.max(0, dot(sub(p, from), direction.dir));
            return along(scene, from, direction.dir, t, o, {dir: direction.key}, direction.word);
        }
    }

    // 3. on a wall or an edge
    const body = nearestSegment(scene, p, px, o.held?.point);
    if (body) {
        const s = body.value.s, d = norm(sub(s.b, s.a));
        if (from) {
            return {
                p: roundPt(body.value.p), word: s.word, held: {point: body.key}, ...(s.wallId ? {wallId: s.wallId} : {}),
                guides: [{type: 'point', p: body.value.p, mark: 'cross', style: 'guide'}],
            };
        }
        const r = along(scene, s.a, d, dot(sub(p, s.a), d), {...o, inset: 0}, {point: body.key}, s.word, s.key, dist(s.a, s.b));
        return {...r, word: r.held.t ? r.word : s.word, ...(s.wallId ? {wallId: s.wallId} : {})};
    }

    // 4. a free line: whole degrees and round lengths
    if (from) {
        const a = Math.round(angleOf(sub(p, from)));
        const q = add(from, mul(dirOf(a), toStep(dist(p, from) - inset, roundStep(px, o.grid)) + inset));
        return {p: roundPt(q), word: null, guides: [], held: {}};
    }

    // 5. a free point: level with other points in the directions of the house, else round coordinates
    const u = dirOf(scene.frame), v = {x: -u.y, y: u.x};
    const gx = guideOn(scene, p, u, v, px, 'x', o), gy = guideOn(scene, p, v, u, px, 'y', o);
    const step = roundStep(px, o.grid);
    const cu = gx ? gx.value.c : toStep(dot(p, u), step), cv = gy ? gy.value.c : toStep(dot(p, v), step);
    const q = add(mul(u, cu), mul(v, cv));
    const guides: OverlayShape[] = [];
    for (const g of [gx, gy]) if (g) guides.push(guideLine(g.value.s.p, q));
    return {
        p: roundPt(q), word: gx || gy ? 'level' : null, guides,
        held: {...(gx ? {x: gx.key} : {}), ...(gy ? {y: gy.key} : {})},
    };
}

const MARK: Partial<Record<Word, 'dot' | 'cross' | 'square' | 'triangle'>> = {middle: 'triangle', close: 'dot', below: 'cross'};

const guideLine = (a: Pt, b: Pt): OverlayShape => ({type: 'line', points: [a, b], dash: true, style: 'guide'});
const rayGuide = (from: Pt, to: Pt, word: Word | null): OverlayShape[] =>
    word && word !== 'step' && dist(from, to) > 0.01 ? [guideLine(from, to)] : [];

/** A point far away makes a weaker guide than one next to the pointer. */
const farPenalty = (metres: number): number => metres * 0.25;
const FAR = 20;

function guideOn(scene: SnapScene, p: Pt, u: Pt, v: Pt, px: number, axis: 'x' | 'y', o: PointOptions) {
    const c0 = dot(p, u), list: Candidate<{c: number; s: SnapPoint}>[] = [];
    for (const s of [...(o.extra ?? []), ...scene.points]) {
        const c = dot(s.p, u), d = Math.abs(c - c0) * px;
        if (d > TUNE.guide * TUNE.hold) continue;
        const away = Math.abs(dot(sub(s.p, p), v));
        if (away > FAR) continue;
        list.push({key: `${axis}${c.toFixed(3)}`, rank: 0, d: d + farPenalty(away), tol: TUNE.guide + farPenalty(away) / 2, value: {c, s}});
    }
    return choose(list, axis === 'x' ? o.held?.x : o.held?.y);
}

function nearestSegment(scene: SnapScene, p: Pt, px: number, held?: string) {
    const list: Candidate<{s: SnapSegment; p: Pt}>[] = [];
    for (const s of scene.segments) {
        const n = nearestOnSegment(p, s.a, s.b);
        // a click on the face of a wall means the wall, also a hair beside it
        const tol = Math.max(TUNE.body, (s.half ?? 0) * px + TUNE.drag);
        const d = n.d * px;
        if (d > tol * TUNE.hold) continue;
        list.push({key: s.key, rank: s.word === 'below' ? 1 : 0, d, tol, value: {s, p: n.p}});
    }
    return choose(list, held);
}

/** The clean directions near from → p: square to what came before, along the house, parallel to a wall, 45°, 15° steps. */
export function snapDirection(scene: SnapScene, from: Pt, p: Pt, o: Pick<PointOptions, 'previous' | 'held'>): {dir: Pt; key: string; word: Word} | null {
    const raw = sub(p, from);
    if (len(raw) < 1e-6) return null;
    const a = angleOf(raw);
    const list: Candidate<{angle: number; word: Word}>[] = [];
    const push = (base: number, step: number, tol: number, rank: number, word: Word | ((angle: number) => Word)) => {
        const angle = base + Math.round((a - base) / step) * step;
        const w = typeof word === 'string' ? word : word(angle);
        list.push({key: `d${mod(Math.round(angle * 100) / 100, 360)}`, rank, d: Math.abs(turn(a, angle)), tol, value: {angle, word: w}});
    };
    if (o.previous) {
        const b = angleOf(o.previous);
        push(b, 90, TUNE.square, 0, x => Math.abs(Math.abs(turn(b, x)) - 90) < 1 ? 'square' : 'straight');
    }
    push(scene.frame, 90, TUNE.square, 0, 'straight');
    if (scene.frame !== 0) push(0, 90, TUNE.square / 2, 1, 'straight');
    for (const q of scene.directions.slice(0, 8)) push(q, 90, TUNE.diagonal, 1, 'parallel');
    push(scene.frame, 45, TUNE.diagonal, 1, 'diagonal');
    push(scene.frame, 15, TUNE.step15, 2, 'step');
    const c = choose(list, o.held?.dir, 0.8);
    return c && {dir: dirOf(Math.round(c.value.angle * 1e6) / 1e6), key: c.key, word: c.value.word};
}

/** Along a fixed direction: walls it meets, points it is level with, lengths that are there already, round lengths. */
function along(
    scene: SnapScene, from: Pt, d: Pt, t0: number, o: PointOptions, held: Held, word: Word | null, own?: string, max?: number,
): Snap {
    const px = o.pxPerM, inset = o.inset ?? 0;
    const list: Candidate<{t: number; word: Word; at?: Pt; wallId?: Id}>[] = [];
    const reach = (t: number, limit: number) => t > TUNE.minLength / 2 && (max === undefined || t <= max + 1e-6) && Math.abs(t - t0) * px <= limit * TUNE.hold;
    for (const s of scene.segments) {
        if (s.key === own) continue;
        const e = sub(s.b, s.a), l = len(e);
        if (l < 1e-6) continue;
        const x = lineIntersect(from, d, s.a, e);
        if (!x) continue;
        // counted from the wall's face, not from its axis: a click just before the wall means the wall, a gap of two centimetres nobody sees means nothing
        const tol = Math.min((s.half ?? 0) * px, 60) + (own === undefined || !s.half ? TUNE.body : 0);
        const slack = 0.005 / l;
        if (x.u >= -slack && x.u <= 1 + slack) {
            if (reach(x.t, tol)) {
                list.push({
                    key: `t${x.t.toFixed(3)}`, rank: s.word === 'below' ? 1 : 0, d: Math.abs(x.t - t0) * px, tol,
                    value: {t: x.t, word: s.word, ...(s.wallId ? {wallId: s.wallId} : {})},
                });
            }
        } else if (reach(x.t, TUNE.guide)) {
            const end = x.u < 0 ? s.a : s.b, away = dist(end, x.p);
            if (away < 6) {
                list.push({
                    key: `t${x.t.toFixed(3)}`, rank: 2, d: Math.abs(x.t - t0) * px + farPenalty(away), tol: TUNE.guide,
                    value: {t: x.t, word: 'extension', at: end},
                });
            }
        }
    }
    for (const s of [...(o.extra ?? []), ...scene.points]) {
        const v = sub(s.p, from), t = dot(v, d);
        if (!reach(t, TUNE.guide)) continue;
        const away = Math.abs(cross(d, v));
        if (away > FAR) continue;
        const on = away < 0.002;
        list.push({
            key: `t${t.toFixed(3)}`, rank: on ? 0 : 1, d: Math.abs(t - t0) * px + farPenalty(away), tol: on ? TUNE.corner : TUNE.guide,
            value: {t, word: on ? s.word : 'level', at: s.p},
        });
    }
    if (own === undefined) {
        for (const l of scene.lengths) {
            const t = l + inset;
            if (reach(t, TUNE.guide)) {
                list.push({key: `t${t.toFixed(3)}`, rank: 2, d: Math.abs(t - t0) * px + 1, tol: TUNE.guide - 2, value: {t, word: 'equal'}});
            }
        }
    }
    const c = choose(list, o.held?.t);
    let t = c ? c.value.t : toStep(t0 - inset, roundStep(px, o.grid)) + inset;
    if (max !== undefined) t = Math.min(max, Math.max(0, t));
    const q = add(from, mul(d, t));
    const guides = own === undefined ? rayGuide(from, q, word) : [];
    if (c?.value.at && dist(c.value.at, q) > 0.01) guides.push(guideLine(c.value.at, q));
    if (c && !c.value.at) guides.push({type: 'point', p: q, mark: c.value.word === 'equal' ? 'dot' : 'cross', style: 'guide'});
    return {
        p: roundPt(q), word: c?.value.word ?? word, guides,
        held: {...held, ...(c ? {t: c.key} : {})}, ...(c?.value.wallId ? {wallId: c.value.wallId} : {}),
    };
}

// ── one measure ─────────────────────────────────────────────────────────────

export interface Mark { at: number; word: Word; rank?: number; /** draw a guide from here */ from?: Pt }
/** A single number (how far a wall line has moved, where an opening sits): marks first, round numbers otherwise. */
export function snapValue(v: number, marks: readonly Mark[], o: {pxPerM: number; grid?: number; off?: boolean; held?: string | null; origin?: number}):
    {v: number; word: Word | null; key: string | null; mark: Mark | null} {
    if (o.off) return {v: Math.round(v * 1000) / 1000, word: null, key: null, mark: null};
    const c = choose(marks.map(m => ({
        key: m.at.toFixed(3), rank: m.rank ?? 0, d: Math.abs(m.at - v) * o.pxPerM, tol: m.rank ? TUNE.guide : TUNE.body, value: m,
    })), o.held);
    if (c) return {v: c.value.at, word: c.value.word, key: c.key, mark: c.value};
    const z = o.origin ?? 0;
    return {v: toStep(v - z, roundStep(o.pxPerM, o.grid)) + z, word: null, key: null, mark: null};
}

// ── a box: furniture ────────────────────────────────────────────────────────

export interface BoxSnap { p: Pt; words: Word[]; guides: OverlayShape[]; held: Held }
export interface BoxOptions { pxPerM: number; grid?: number; off?: boolean; held?: Held | undefined }

interface Line { at: number; from: number; to: number; word: Word; rank: number; centre?: boolean; /** a wall's face: the way it looks along the axis, +1 or −1 */ looks?: number }

/**
 * Both axes of the box's own frame are solved apart, as on feezal's canvas: each side against wall faces and other boxes'
 * sides, the middle against middles, and equal gaps in a row.
 */
export function snapBox(scene: SnapScene, box: SceneBox, o: BoxOptions): BoxSnap {
    if (o.off) return {p: roundPt(box.p), words: [], guides: [], held: {}};
    const a = mod(box.rotation, 90);
    const local = (p: Pt): Pt => a === 0 ? p : rotate(p, -a), world = (p: Pt): Pt => a === 0 ? p : rotate(p, a);
    const quarter = Math.round((box.rotation - a) / 90) % 2 !== 0;
    const w = quarter ? box.d : box.w, d = quarter ? box.w : box.d;
    const c = local(box.p);
    const me: GapBox = {left: c.x - w / 2, right: c.x + w / 2, top: c.y - d / 2, bottom: c.y + d / 2};
    const lines: {x: Line[]; y: Line[]} = {x: [], y: []};
    for (const s of scene.segments) {
        if (s.word === 'below') continue;
        const p = local(s.a), q = local(s.b);
        const word: Word = s.word === 'edge' ? 'edge' : 'touch';
        // a wall's face is touched from the room it looks into: with the far one a thing would stand in the wall
        const wall = s.word === 'face' && s.wallId ? scene.outlines.get(s.wallId)?.wall : undefined, axis = wall && local(wall.a);
        const looks = (v: number): {looks?: number} => (axis && Math.abs(v) > 1e-6 ? {looks: Math.sign(v)} : {});
        if (Math.abs(p.x - q.x) < 0.003) {
            const from = Math.min(p.y, q.y), to = Math.max(p.y, q.y);
            lines.x.push({at: p.x, from, to, word, rank: 0, ...looks(p.x - (axis?.x ?? 0))});
            lines.y.push({at: (from + to) / 2, from: p.x, to: p.x, word: 'middle', rank: 1, centre: true});
        } else if (Math.abs(p.y - q.y) < 0.003) {
            const from = Math.min(p.x, q.x), to = Math.max(p.x, q.x);
            lines.y.push({at: p.y, from, to, word, rank: 0, ...looks(p.y - (axis?.y ?? 0))});
            lines.x.push({at: (from + to) / 2, from: p.y, to: p.y, word: 'middle', rank: 1, centre: true});
        }
    }
    const others: GapBox[] = [];
    for (const b of scene.boxes) {
        const turned = mod(b.rotation - a, 90);
        if (Math.min(turned, 90 - turned) > 0.5) continue;
        const odd = Math.round((b.rotation - a) / 90) % 2 !== 0;
        const bw = odd ? b.d : b.w, bd = odd ? b.w : b.d, q = local(b.p);
        const g = {left: q.x - bw / 2, right: q.x + bw / 2, top: q.y - bd / 2, bottom: q.y + bd / 2};
        if (g.left > me.right + 4 || g.right < me.left - 4 || g.top > me.bottom + 4 || g.bottom < me.top - 4) continue;
        others.push(g);
        for (const at of [g.left, g.right]) lines.x.push({at, from: g.top, to: g.bottom, word: 'flush', rank: 1});
        for (const at of [g.top, g.bottom]) lines.y.push({at, from: g.left, to: g.right, word: 'flush', rank: 1});
        lines.x.push({at: q.x, from: g.top, to: g.bottom, word: 'middle', rank: 2, centre: true});
        lines.y.push({at: q.y, from: g.left, to: g.right, word: 'middle', rank: 2, centre: true});
    }
    const px = o.pxPerM;
    const solve = (axis: 'x' | 'y') => {
        const lo = axis === 'x' ? me.left : me.top, hi = axis === 'x' ? me.right : me.bottom, mid = (lo + hi) / 2;
        const cLo = axis === 'x' ? me.top : me.left, cHi = axis === 'x' ? me.bottom : me.right;
        const list: Candidate<{shift: number; line?: Line; gap?: GapCandidate}>[] = [];
        for (const l of lines[axis]) {
            const away = Math.max(0, l.from - cHi, cLo - l.to);
            // a wall one is not in front of is no wall to touch
            if (l.rank === 0 ? away > 0.02 : away > 5) continue;
            for (const [name, side] of l.centre ? [['m', mid]] as const : [['l', lo], ['h', hi]] as const) {
                if (l.looks && l.looks > 0 !== (name === 'l')) continue;
                const dd = Math.abs(l.at - side) * px;
                const tol = l.rank === 0 ? TUNE.backTouch : TUNE.guide;
                if (dd > tol * TUNE.hold) continue;
                list.push({
                    key: `${axis}${name}${l.at.toFixed(3)}`, rank: l.rank === 0 ? 0 : 1,
                    d: dd + farPenalty(away) + (l.centre ? 0.5 : 0), tol, value: {shift: l.at - side, line: l},
                });
            }
        }
        const gap = bestEqualGap(me, others, axis, {range: TUNE.guide * TUNE.hold / px, minGap: 0.02});
        if (gap) {
            list.push({key: `${axis}g${gap.lead.toFixed(3)}`, rank: 1, d: Math.abs(gap.lead - lo) * px + 0.25, tol: TUNE.guide, value: {shift: gap.lead - lo, gap}});
        }
        return choose(list, axis === 'x' ? o.held?.x : o.held?.y);
    };
    const sx = solve('x'), sy = solve('y');
    const step = roundStep(px, o.grid);
    const nx = sx ? c.x + sx.value.shift : toStep(c.x, step), ny = sy ? c.y + sy.value.shift : toStep(c.y, step);
    const words: Word[] = [], guides: OverlayShape[] = [];
    const drawn = (axis: 'x' | 'y', s: typeof sx) => {
        if (!s) return;
        const lo = axis === 'x' ? ny - d / 2 : nx - w / 2, hi = axis === 'x' ? ny + d / 2 : nx + w / 2;
        const at = (along: number, across: number): Pt => world(axis === 'x' ? {x: along, y: across} : {x: across, y: along});
        const {line, gap} = s.value;
        if (line) {
            words.push(line.word);
            guides.push({type: 'line', points: [at(line.at, Math.min(lo, line.from)), at(line.at, Math.max(hi, line.to))], dash: line.rank !== 0, style: 'guide'});
        } else if (gap) {
            words.push(gap.kind === 'centered' ? 'centred' : 'gap');
            const lane = axis === 'x' ? (gap.anchor.top + gap.anchor.bottom) / 2 : (gap.anchor.left + gap.anchor.right) / 2;
            for (const span of [gap.measured, gap.proposed]) {
                guides.push({type: 'dimension', a: at(span.from, lane), b: at(span.to, lane), offset: 0, style: 'guide'});
            }
        }
    };
    drawn('x', sx);
    drawn('y', sy);
    return {
        p: roundPt(world({x: nx, y: ny})), words: [...new Set(words)], guides,
        held: {...(sx ? {x: sx.key} : {}), ...(sy ? {y: sy.key} : {})},
    };
}

export interface BackWall { rotation: number; p: Pt; wallId: Id; /** from the item's back to the face */ distance: number }
/** The wall face an item near p would put its back to: where, and which rotation. The item stands on the pointer's side. */
export function backWall(scene: SnapScene, p: Pt, depth: number, reach: number): BackWall | null {
    let best: BackWall | null = null;
    for (const s of scene.segments) {
        const o = s.word === 'face' && s.wallId ? scene.outlines.get(s.wallId) : undefined;
        if (!o) continue;
        const e = norm(sub(s.b, s.a)), t = dot(sub(p, s.a), e);
        if (t < -0.05 || t > dist(s.a, s.b) + 0.05) continue;
        // the axis is on the other side of the face than the item
        const mid = lerp(s.a, s.b, 0.5), axis = nearestOnSegment(mid, o.wall.a, o.wall.b).p;
        let out = leftOf(e);
        if (dot(out, sub(mid, axis)) < 0) out = mul(out, -1);
        const side = dot(sub(p, s.a), out);
        // the pointer may be a little inside the wall
        if (side < -o.wall.thickness / 2) continue;
        const gap = Math.max(0, side - depth / 2);
        if (gap > reach || (best && gap >= best.distance)) continue;
        // the front (+y at rotation 0) looks away from the wall
        const rotation = mod(Math.round((angleOf(out) - 90) * 100) / 100, 360);
        best = {rotation, p: add(add(s.a, mul(e, t)), mul(out, depth / 2)), wallId: o.wall.id, distance: gap};
    }
    return best;
}

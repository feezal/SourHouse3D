// The measures of a thing: what stands at it as a number, can be clicked and typed. The plan and the 3D view draw the same list.
import {wallProfile} from '../../geom/wall-profile.ts';
import {current, isDraft} from 'immer';
import {footOf, hangs} from '../../geom/hanging.ts';
import {baseOnRoof} from '../../geom/roofline.ts';
import {add, boundsOf, centroid, cross, deg, dist, dot, leftOf, lerp, mul, norm, pointInPolygon, r4, rad, rotate, roundPt, same, signedArea, sub} from '../../geom/vec.ts';
import {besideOnFace, faceOf} from '../../geom/line-faces.ts';
import {asTheRoof, ceilingAt, faceBelow, faceFrame, leaning, lieOn, rimDistance, sizeAt} from '../../geom/on-roof.ts';
import {levelRooms} from '../../geom/rooms.ts';
import {CUT_DEPTH, dormerFrame, footPlanes, planeAt, roofCover, roofFaces, roofWindowFrame, slopeSpan} from '../../geom/roof.ts';
import {angleOfReach, atHatch, clearOf, fitReach, hatchPlace, isFolding, reachFor, resizeHatch, type HatchPlace} from '../../geom/folding-stair.ts';
import {resizeStrip, stairLayoutOf, stairStrip, stripStair} from '../../geom/stairs.ts';
import {itemType} from '../../catalog/index.ts';
import type {Axis} from '../../catalog/grid.ts';
import {beamOf} from '../../catalog/projection.ts';
import {isUpright, pieceLengths} from '../../geom/lines.ts';
import {isSloped, putHeights, riseOf, slopeEnds, slopeFrame} from '../../geom/slope.ts';
import {setSlopeLength, setSlopeRise, zoneBase} from './slopes.ts';
import {isContour, setLandHeight, zeroOf} from './terrain.ts';
import {groundLevel, hasTerrain} from '../../geom/terrain.ts';
import {liesLevel} from '../../geom/zone-rings.ts';
import {middleOf, nodesOf, pathLine, putNodes, putShape, roundAt} from '../../geom/shape.ts';
import {DEFAULTS, floorToFloor, levelOf, windowInDormer} from '../doc.ts';
import {dormerFace} from '../../geom/dormer-windows.ts';
import {windowStorey} from '../../geom/roof-storeys.ts';
import {changeWindow, placeWindow} from './dormers.ts';
import type {Barrier, DormerWindow, EntityRef, HomeDoc, Id, Item, Line, Opening, Pt, Roof, ShapeNode, Stair, Wall, Zone} from '../types.ts';
import {
    axisAt, axisLength, axisPoints, clipToStrip, dirOf, extentOf, inBody, isStraight, LINE_TOL, openingsOf, otherEnd, outerSide, parallel,
    plainWall, plainWalls, type End,
} from './lines.ts';
import {itemCorners, moveEdges, moveWallLine, setEnds, setFootprint, type MoveResult, type Scope} from './reshape.ts';
import {sizeItemTo} from './edit.ts';
import {atThing, canStretch, setPieceLength, setPointHeight, stackOf} from './line-points.ts';
import {sprayMeasures} from './spray.ts';
import '../strings.ts';

export interface Measure {
    /** stable for this kind of thing: 'length', 'width', 'dist-left'… */
    id: string;
    /** i18n key: what the number is */
    label: string;
    /** maps one to one onto the overlay's `dimension`: plan metres, `offset` of the line to the left of a→b */
    a: Pt;
    b: Pt;
    offset: number;
    /** above the level's floor */
    elevation?: number;
    /** the height of b when the measure stands upright (then a = b on the plan) */
    elevationB?: number;
    value: number;
    unit: 'm' | '°' | '%' | '';
    /** the plan shows upright ones and angles in the bar at the thing, not as a line */
    kind: 'level' | 'upright' | 'angle' | 'count';
    /** to a neighbour, not a size of its own: drawn lighter */
    distance?: boolean;
    /** a height over something, which may also lie below it */
    signed?: true;
    /** of a distance: the direction on the plan from the thing to its neighbour; what it is called follows from it */
    away?: Pt;
    /** of a wall's distance: what stands there */
    to?: 'outer' | 'partition';
    /** made of parts that do not give every size: the nearest ones it can have instead of `value`, null when it can have that */
    near?(value: number): number[] | null;
    /** typed: becomes exactly this (or as near as possible — then what comes back differs) */
    set(draft: HomeDoc, value: number): void;
}

// ---------------------------------------------------------------- wall lengths

export type Side = 'left' | 'right';
export interface FaceSpan { a: Pt; b: Pt; length: number }

/** The visible length of a wall's face: corner to corner as the walls that join it leave it, partitions in between not counted. */
export function faceSpan(walls: readonly Wall[], w: Wall, side: Side): FaceSpan {
    const d = dirOf(w), n = mul(leftOf(d), side === 'left' ? 1 : -1), half = w.thickness / 2;
    const f0 = add(w.a, mul(n, half));
    const stop = (end: End): number => {
        const p = w[end], out = end === 'b' ? 1 : -1;
        const near: number[] = [], far: number[] = [];
        for (const u of walls) {
            if (u.id === w.id || !isStraight(u)) continue;
            const ud = dirOf(u);
            if (Math.abs(cross(ud, d)) < 0.02) continue;
            const e = same(u.a, p) ? 'a' : same(u.b, p) ? 'b' : null;
            if (!e && !inBody(p, u)) continue;
            // u's face towards the wall, and its far one
            const un = mul(leftOf(ud), dot(leftOf(ud), mul(d, out)) > 0 ? -1 : 1);
            const at = (s: number) => {
                const q = add(u.a, mul(un, (s * u.thickness) / 2));
                return cross(sub(q, f0), ud) / cross(d, ud);
            };
            const away = e ? dot(sub(u[otherEnd(e)], p), n) : 1;
            if (away > 0) near.push(at(1));
            else far.push(at(-1));
        }
        const own = dot(sub(p, w.a), d);
        if (near.length) return out > 0 ? Math.min(...near) : Math.max(...near);
        if (far.length) return out > 0 ? Math.max(...far) : Math.min(...far);
        return own;
    };
    const s = stop('a'), e = stop('b');
    return {a: add(f0, mul(d, s)), b: add(f0, mul(d, e)), length: e - s};
}

/** The side people measure: the room's side of an outer wall; of a partition the given one, or the left. */
export function measuredSide(walls: readonly Wall[], w: Wall, wish: Side = 'left'): Side {
    const out = outerSide(walls, w);
    return out ? (out === 'left' ? 'right' : 'left') : wish;
}
export type LengthOf = 'axis' | 'inside' | 'outside';
export function wallLength(doc: HomeDoc, wallId: Id, measure: LengthOf = 'inside', side?: Side): number {
    const w = doc.walls[wallId];
    if (!w) return 0;
    if (measure === 'axis' || !isStraight(w)) return axisLength(plainWall(w));
    const walls = plainWalls(doc, w.levelId), me = plainWall(w), inner = measuredSide(walls, me, side);
    return faceSpan(walls, me, measure === 'inside' ? inner : inner === 'left' ? 'right' : 'left').length;
}

export interface LengthOptions {
    /** the end that STAYS; default: chosen — a free end moves first, then the end at a partition, then the right / lower one */
    anchor?: End;
    /** default 'inside': the clear length between the walls at its ends */
    measure?: LengthOf;
    side?: Side;
    scope?: Scope;
}

/** The walls that end at (or carry) this end of w. */
const across = (walls: readonly Wall[], w: Wall, end: End): Wall[] =>
    walls.filter(u => u.id !== w.id && isStraight(u) && Math.abs(cross(dirOf(u), dirOf(w))) > 0.17 && (same(u.a, w[end]) || same(u.b, w[end]) || inBody(w[end], u)));

/** The end that gives way when a length is typed and nobody said which. */
export function movableEnd(walls: readonly Wall[], w: Wall): End {
    const cost = (e: End) => {
        const there = across(walls, w, e);
        const onward = walls.some(u => u.id !== w.id && (same(u.a, w[e]) || same(u.b, w[e])));
        return there.length === 0 ? (onward ? 2 : 0) : there.some(u => outerSide(walls, u) !== null) ? 3 : 1;
    };
    const a = cost('a'), b = cost('b');
    if (a !== b) return a < b ? 'a' : 'b';
    const d = dirOf(w);
    return d.x + d.y >= -1e-9 ? 'b' : 'a';
}

/** A new length. That is a move of the wall line at the free end, so the house stays closed and its corners stay corners. */
export function setWallLength(draft: HomeDoc, wallId: Id, length: number, opts: LengthOptions = {}): MoveResult {
    const none: MoveResult = {delta: 0, clamped: false, walls: []};
    const wall = draft.walls[wallId];
    if (!wall || !(length > 0) || wall.locked) return none;
    const walls = plainWalls(draft, wall.levelId), w = walls.find(q => q.id === wallId)!;
    const end = opts.anchor ? otherEnd(opts.anchor) : movableEnd(walls, w);
    const out = mul(dirOf(w), end === 'b' ? 1 : -1);
    if (!isStraight(w)) return setCurvedLength(draft, w, end, length);
    const diff = length - wallLength(draft, wallId, opts.measure ?? 'inside', opts.side);
    if (Math.abs(diff) < 1e-7) return none;
    const line = across(walls, w, end)[0];
    if (line && opts.scope !== 'walls') {
        const k = dot(out, leftOf(dirOf(line)));
        const r = moveWallLine(draft, [line.id], diff * k, {scope: opts.scope ?? 'house'});
        return {...r, delta: r.delta / k};
    }
    // a free end, or only the wall that goes on behind it
    const other = w[otherEnd(end)];
    const guests = walls.flatMap(u => (u.id === w.id ? [] : [u.a, u.b].filter(p => inBody(p, w)).map(p => dist(p, other) + 0.05)));
    const least = Math.max(0.1, openingsOf(draft, wallId).reduce((s, o) => s + o.width, 0), ...guests);
    const now = dist(w.a, w.b), next = Math.max(least, now + diff), p = add(other, mul(out, next));
    const refs = opts.scope === 'walls' ? [{id: wallId, end}]
        : walls.flatMap(u => (['a', 'b'] as const).filter(e => same(u[e], w[end])).map(e => ({id: u.id, end: e})));
    for (const r of refs) setEnds(draft, r.id, {[r.end]: p});
    return {delta: next - now, clamped: Math.abs(next - now - diff) > 1e-6, walls: refs.map(r => r.id)};
}
function setCurvedLength(draft: HomeDoc, w: Wall, end: End, length: number): MoveResult {
    // the bulge stays, the chord changes: no closed form
    const fixed = w[otherEnd(end)], out = norm(sub(w[end], fixed));
    const at = (chord: number): Wall => ({...w, [end]: add(fixed, mul(out, chord))});
    let lo = 0.05, hi = Math.max(length, 0.1);
    if (axisLength(at(lo)) > length) return {delta: 0, clamped: true, walls: []};
    for (let i = 0; i < 50; i++) {
        const mid = (lo + hi) / 2;
        if (axisLength(at(mid)) < length) lo = mid;
        else hi = mid;
    }
    const delta = hi - dist(w.a, w.b);
    const refs = plainWalls(draft, w.levelId).flatMap(u => (['a', 'b'] as const).filter(e => same(u[e], w[end])).map(e => ({id: u.id, end: e})));
    for (const r of refs) setEnds(draft, r.id, {[r.end]: at(hi)[end]});
    return {delta, clamped: false, walls: refs.map(r => r.id)};
}

// ---------------------------------------------------------------- distances

interface Clear { a: Pt; b: Pt; value: number }

/** From the wall's face square across to the next wall that runs parallel. */
function clearAcross(walls: readonly Wall[], w: Wall, side: Side): (Clear & {wall: Wall}) | null {
    const d = dirOf(w), n = mul(leftOf(d), side === 'left' ? 1 : -1), L = dist(w.a, w.b), half = w.thickness / 2;
    let best: (Clear & {wall: Wall}) | null = null;
    for (const u of walls) {
        if (u.id === w.id || !isStraight(u) || !parallel(dirOf(u), d)) continue;
        const off = dot(sub(u.a, w.a), n) - half - u.thickness / 2, [from, to] = extentOf([u.a, u.b], w.a, d);
        const s0 = Math.max(0, from), s1 = Math.min(L, to);
        if (off <= 0 || s1 - s0 < 0.1 || (best && best.value <= off)) continue;
        const a = add(add(w.a, mul(d, s0 + (s1 - s0) * 0.5)), mul(n, half));
        best = {a, b: add(a, mul(n, off)), value: off, wall: u};
    }
    return best;
}

/** The free room beside a door or window on the measured side of its wall: up to a corner, a partition or the next opening. */
function besideOpening(doc: HomeDoc, o: Opening): {w: Wall; side: Side; prev: number; next: number} | null {
    const raw = doc.walls[o.wallId];
    if (!raw) return null;
    const w = plainWall(raw), L = axisLength(w);
    if (!isStraight(w)) return {w, side: 'left', ...range(doc, o, [0, L], L)};
    const walls = plainWalls(doc, w.levelId), side = measuredSide(walls, w), d = dirOf(w), span = faceSpan(walls, w, side);
    const n = mul(leftOf(d), side === 'left' ? 1 : -1);
    const stops = [dot(sub(span.a, w.a), d), dot(sub(span.b, w.a), d)];
    for (const u of walls) {
        if (u.id === w.id || !isStraight(u)) continue;
        for (const e of ['a', 'b'] as const) {
            if (!inBody(u[e], w) || dot(sub(u[otherEnd(e)], u[e]), n) <= 0) continue;
            const ud = dirOf(u), k = Math.abs(cross(ud, d));
            if (k < 0.17) continue;
            // where the partition's axis meets the face, and its half width along the face
            const at = cross(sub(u.a, span.a), ud) / cross(d, ud) + stops[0]!;
            stops.push(at - u.thickness / 2 / k, at + u.thickness / 2 / k);
        }
    }
    return {w, side, ...range(doc, o, stops, L)};
}
function range(doc: HomeDoc, o: Opening, stops: readonly number[], L: number): {prev: number; next: number} {
    const all = [...stops];
    for (const p of openingsOf(doc, o.wallId)) {
        if (p.id !== o.id && p.sill < o.sill + o.height - 1e-6 && o.sill < p.sill + p.height - 1e-6) all.push(p.pos - p.width / 2, p.pos + p.width / 2);
    }
    return {
        prev: Math.max(0, ...all.filter(s => s < o.pos && s <= o.pos - o.width / 2 + 1e-4)),
        next: Math.min(L, ...all.filter(s => s > o.pos && s >= o.pos + o.width / 2 - 1e-4)),
    };
}

export type ItemSide = 'left' | 'right' | 'front' | 'back';
const SIDE_DIR: Record<ItemSide, Pt> = {left: {x: -1, y: 0}, right: {x: 1, y: 0}, back: {x: 0, y: -1}, front: {x: 0, y: 1}};
const REACH = 20;

type Block = Pick<Item, 'id' | 'levelId' | 'x' | 'y' | 'rotation' | 'w' | 'd' | 'elevation' | 'h'>;
/** The box around a stair, turned with it; one that fills a rectangle lies along it, however one gets on. Of a folding one it is the hatch. */
function stairBlock(doc: HomeDoc, s: Stair): Block {
    if (isFolding(s)) {
        const {c, rotation, length, width} = hatchPlace(s);
        return {id: s.id, levelId: s.levelId, ...c, rotation, w: width, d: length, elevation: 0, h: floorToFloor(doc, s.levelId)};
    }
    const rotation = stairStrip(s)?.rotation ?? s.rotation;
    const foot = {x: s.x, y: s.y}, {outline, rise} = stairLayoutOf(doc, s), across = rotate({x: 1, y: 0}, rotation), down = rotate({x: 0, y: 1}, rotation);
    const [x0, x1] = extentOf(outline, foot, across), [y0, y1] = extentOf(outline, foot, down);
    const c = add(foot, add(mul(across, (x0 + x1) / 2), mul(down, (y0 + y1) / 2)));
    return {id: s.id, levelId: s.levelId, x: c.x, y: c.y, rotation, w: x1 - x0, d: y1 - y0, elevation: 0, h: rise};
}

/** The free distance from a thing's side to the next wall or piece of furniture that stands in the way there. */
export function itemClearance(doc: HomeDoc, item: Block, side: ItemSide, furniture = true): Clear | null {
    const local = SIDE_DIR[side], v = rotate(local, item.rotation), u = leftOf(v);
    const across_ = local.x !== 0 ? item.d / 2 : item.w / 2, reach = local.x !== 0 ? item.w / 2 : item.d / 2;
    const start = add({x: item.x, y: item.y}, mul(v, reach));
    let best: Clear | null = null;
    const obstacle = (poly: readonly Pt[]) => {
        let near = Infinity, from = Infinity, to = -Infinity;
        for (let i = 0; i < poly.length; i++) {
            const c = clipToStrip(poly[i]!, poly[(i + 1) % poly.length]!, start, u, -across_ + 0.002, across_ - 0.002);
            if (!c) continue;
            for (const p of c) {
                const t = dot(sub(p, start), v), s = dot(sub(p, start), u);
                if (t < near - 1e-6) [near, from, to] = [t, s, s];
                else if (t < near + 1e-6) [from, to] = [Math.min(from, s), Math.max(to, s)];
            }
        }
        // a little overlap still counts as touching; what the item stands in or has behind it does not
        if (near < -0.02 || near > REACH || (best && best.value <= near)) return;
        const s = from <= 0 && to >= 0 ? 0 : (from + to) / 2, a = add(start, mul(u, s));
        best = {a, b: add(a, mul(v, near)), value: Math.max(0, near)};
    };
    for (const w of plainWalls(doc, item.levelId)) {
        const pts = axisPoints(w), h = w.thickness / 2;
        for (let i = 0; i + 1 < pts.length; i++) {
            const p = pts[i]!, q = pts[i + 1]!, n = mul(leftOf(norm(sub(q, p))), h);
            obstacle([add(p, n), add(q, n), sub(q, n), sub(p, n)]);
        }
    }
    if (furniture) for (const other of Object.values(doc.items)) {
        if (other.id === item.id || other.levelId !== item.levelId || other.hidden) continue;
        if (other.elevation >= item.elevation + item.h || item.elevation >= other.elevation + other.h) continue;
        obstacle(itemCorners(other));
    }
    return best;
}

/** Puts a thing at a distance from what is next to it on that side. The thing moves, never its neighbour. */
export function setDistance(draft: HomeDoc, ref: EntityRef, side: ItemSide | End, value: number): void {
    measuresOf(draft, ref).find(m => m.id === `dist-${side}`)?.set(draft, value);
}

// ---------------------------------------------------------------- rooms

interface RoomAxis { lo: number; hi: number; dir: Pt; a: Pt; b: Pt; loEdge: number; hiEdge: number }
/** 'w' runs along the direction nearest to the plan's x. */
function roomAxis(poly: readonly Pt[], which: 'w' | 'd'): RoomAxis | null {
    let long = {l: 0, d: {x: 1, y: 0}};
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length]!, l = dist(p, q);
        if (l > long.l + 1e-6) long = {l, d: norm(sub(q, p))};
    });
    let u = long.d;
    if (Math.abs(u.x) < Math.abs(u.y)) u = leftOf(u);
    if (u.x < 0) u = mul(u, -1);
    const dir = which === 'w' ? u : {x: -u.y, y: u.x}, side = leftOf(dir), o = poly[0]!;
    const [lo, hi] = extentOf(poly, o, dir);
    const edge = (at: number) => {
        let best = -1, l = 0;
        poly.forEach((p, i) => {
            const q = poly[(i + 1) % poly.length]!;
            if (Math.abs(dot(sub(p, o), dir) - at) < 0.005 && Math.abs(dot(sub(q, o), dir) - at) < 0.005 && dist(p, q) > l) [best, l] = [i, dist(p, q)];
        });
        return best;
    };
    const loEdge = edge(lo), hiEdge = edge(hi);
    if (loEdge < 0 || hiEdge < 0) return null;
    const span = (i: number) => extentOf([poly[i]!, poly[(i + 1) % poly.length]!], o, side);
    const s = span(loEdge), t = span(hiEdge);
    const from = Math.max(s[0], t[0]), to = Math.min(s[1], t[1]);
    const c = to > from ? (from + to) / 2 : (t[0] + t[1]) / 2;
    const at = (v: number) => add(o, add(mul(dir, v), mul(side, c)));
    return {lo, hi, dir, a: at(lo), b: at(hi), loEdge, hiEdge};
}

/** The clear width ('w') or depth ('d') of a room: the wall on one side moves, by default a partition rather than an outer wall. */
export function setRoomSize(draft: HomeDoc, roomId: Id, which: 'w' | 'd', value: number, opts: {side?: 'lo' | 'hi'; scope?: Scope} = {}): MoveResult {
    const none: MoveResult = {delta: 0, clamped: false, walls: []};
    const room = draft.rooms[roomId], poly = room?.polygon.map(p => ({x: p.x, y: p.y}));
    const ax = poly && roomAxis(poly, which);
    if (!room || !poly || !ax || !(value > 0)) return none;
    const diff = value - (ax.hi - ax.lo);
    if (Math.abs(diff) < 1e-7) return none;
    if (!room.auto) {
        const lo = opts.side === 'lo';
        const next = moveEdges(poly, [lo ? ax.loEdge : ax.hiEdge], lo ? mul(ax.dir, -1) : ax.dir, diff);
        if (next) room.polygon = next;
        return {delta: next ? diff : 0, clamped: !next, walls: []};
    }
    const walls = plainWalls(draft, room.levelId), side = leftOf(ax.dir);
    const find = (at: number, edge: number, out: 1 | -1): Wall | undefined => walls.find(w => {
        if (!isStraight(w) || !parallel(dirOf(w), side)) return false;
        const off = dot(sub(w.a, poly[0]!), ax.dir), [f, t] = extentOf([w.a, w.b], poly[0]!, side);
        const [p, q] = extentOf([poly[edge]!, poly[(edge + 1) % poly.length]!], poly[0]!, side);
        return Math.abs(off - out * (w.thickness / 2) - at) < LINE_TOL && Math.min(t, q) - Math.max(f, p) > 0.05;
    });
    const hi = find(ax.hi, ax.hiEdge, 1), lo = find(ax.lo, ax.loEdge, -1);
    const isOuter = (w: Wall | undefined) => !w || outerSide(walls, w) !== null;
    const useLo = opts.side ? opts.side === 'lo' : !lo ? false : !hi || (isOuter(hi) && !isOuter(lo));
    const w = useLo ? lo : hi;
    if (!w) return none;
    const k = dot(leftOf(dirOf(w)), ax.dir) > 0 ? 1 : -1;
    const r = moveWallLine(draft, [w.id], diff * k * (useLo ? -1 : 1), opts.scope ? {scope: opts.scope} : {});
    return {...r, delta: r.delta * k * (useLo ? -1 : 1)};
}

/** The same for a terrace: the side moves that is not at the house; where the former roof goes on beside it, that one. */
export function setTerraceSize(draft: HomeDoc, roomId: Id, which: 'w' | 'd', value: number): void {
    const doc = isDraft(draft) ? current(draft) : draft, room = doc.rooms[roomId], ax = room && roomAxis(room.polygon, which), roof = doc.roofs[room?.terrace?.roofId ?? ''];
    if (!room || !ax || !roof) return;
    const beyond = (p: Pt, k: number): Pt => add(p, mul(ax.dir, k * 0.1)), house = doc.levels.flatMap(l => (l.id === roof.levelId ? [] : levelRooms(doc, l.id).exteriors));
    const rest = (roof.before?.rest ?? []).flatMap(id => doc.roofs[id] ?? []), is = (p: Pt, rings: readonly (readonly Pt[])[]): boolean => rings.some(r => pointInPolygon(p, r));
    const lo = beyond(ax.a, -1), hi = beyond(ax.b, 1), to = rest.map(r => r.footprint);
    setRoomSize(draft, roomId, which, value, {side: is(hi, house) || (is(lo, to) && !is(hi, to)) ? 'lo' : 'hi'});
}

// ---------------------------------------------------------------- roofs

/** The thickness of the outer wall below a footprint edge. */
export function wallBelow(doc: HomeDoc, roof: Roof, edge: number): number {
    const a = roof.footprint[edge], b = roof.footprint[(edge + 1) % roof.footprint.length];
    if (!a || !b) return DEFAULTS.outerWallThickness;
    const d = norm(sub(b, a)), n = leftOf(d);
    const w = plainWalls(doc, roof.levelId).find(q => {
        const [f, t] = extentOf([q.a, q.b], a, d);
        return parallel(dirOf(q), d) && Math.abs(Math.abs(dot(sub(q.a, a), n)) - q.thickness / 2) <= LINE_TOL && Math.min(t, dist(a, b)) - Math.max(f, 0) > 0.1;
    });
    return w?.thickness ?? DEFAULTS.outerWallThickness;
}
const firstSlope = (roof: Roof): number => roof.edges.findIndex(e => e.type === 'slope');
/** What the knee wall gains from the outside face to the inside, where people measure it. */
function kneeGain(doc: HomeDoc, roof: Roof): number {
    const i = firstSlope(roof);
    if (i < 0) return 0;
    const t = wallBelow(doc, roof, i), m = Math.tan(rad(roof.edges[i]!.pitch));
    return roof.foot ? Math.max(...footPlanes(roof.foot, m, roof.overhang).map(q => q.c + q.m * t)) : t * m;
}
export const kneeInside = (doc: HomeDoc, roof: Roof): number => roof.eave + kneeGain(doc, roof);
export function setKneeInside(draft: HomeDoc, roofId: Id, value: number): void {
    const roof = draft.roofs[roofId];
    if (!roof) return;
    const gain = kneeGain(draft, roof);
    roof.eave = r4(Math.max(0, value - gain));
    roof.kneeInside = r4(Math.max(gain, value));
}
/** The knee wall by its outer face: from now on that is the measure that stays. */
export function setKneeOutside(draft: HomeDoc, roofId: Id, value: number): void {
    const roof = draft.roofs[roofId];
    if (!roof) return;
    roof.eave = r4(Math.max(0, value));
    delete roof.kneeInside;
}
/** Store reconciler: a knee wall that was given inside keeps that measure, whatever changes the pitch or the wall below. */
export function holdKnees(draft: HomeDoc, before: HomeDoc): void {
    for (const id of Object.keys(draft.roofs)) {
        const roof = draft.roofs[id]!, want = roof.kneeInside, was = before.roofs[id];
        if (want === undefined) continue;
        const gain = kneeGain(draft, roof), off = roof.eave + gain - want;
        if (Math.abs(off) < 1.5e-4) continue;
        // the eaves themselves were moved: then the measure goes with them
        if (was && was.eave !== roof.eave) roof.kneeInside = r4(roof.eave + gain);
        else roof.eave = r4(Math.max(0, want - gain));
    }
}
/** The highest point of the underside, above the level's floor. */
export function ridgeOf(roof: Roof): {p: Pt; height: number} | null {
    let best: {p: Pt; height: number} | null = null;
    for (const f of roofFaces(roof, 0)) for (const p of f.polygon) {
        const height = planeAt(f.plane, p);
        if (!best || height > best.height + 1e-6) best = {p, height};
    }
    return best;
}
/** All slopes become steeper or flatter together, so that the ridge comes to this height. */
export function setRidge(draft: HomeDoc, roofId: Id, height: number): void {
    const roof = draft.roofs[roofId], now = roof && ridgeOf(roof);
    if (!roof || !now || now.height - roof.eave < 0.01) return;
    // held inside, the slopes turn about the inner edge of the knee wall
    const gain = roof.kneeInside === undefined ? 0 : kneeGain(draft, roof), base = roof.eave + gain, run = now.height - base;
    if (run < 0.01 || height <= base) return;
    const k = (height - base) / run;
    if (gain) roof.eave = r4(Math.max(0, base - gain * k));
    const steeper = (by: number): void => { for (const e of roof.edges) e.pitch = Math.min(80, deg(Math.atan(Math.tan(rad(e.pitch)) * by))); };
    steeper(k);
    // over a flatter foot the ridge does not rise in proportion: a few steps come as near as the pitch is kept
    if (roof.foot) for (let i = 0; i < 12; i++) {
        const top = ridgeOf({...roof, edges: roof.edges.map(e => ({...e}))}), up = (top?.height ?? 0) - roof.eave;
        if (up < 0.01 || Math.abs(up + roof.eave - height) < 1e-6) break;
        steeper((height - roof.eave) / up);
    }
}
export function setPitch(draft: HomeDoc, roofId: Id, pitch: number, edge?: number): void {
    const roof = draft.roofs[roofId];
    if (!roof) return;
    const p = Math.min(80, Math.max(0, pitch));
    roof.edges.forEach((e, i) => {
        // a gable keeps the number for the day it becomes a slope
        if (edge === undefined || i === edge) e.pitch = p;
    });
}

// ---------------------------------------------------------------- the list

const size = (value: number, least = 0.01): number => r4(Math.max(least, value));
const upright = (id: string, label: string, p: Pt, from: number, to: number, set: Measure['set'], value = to - from, more: Partial<Measure> = {}): Measure =>
    ({id, label, a: p, b: p, offset: 0.25, elevation: from, elevationB: to, value, unit: 'm', kind: 'upright', set, ...more});
const level = (id: string, label: string, a: Pt, b: Pt, offset: number, set: Measure['set'], more: Partial<Measure> = {}): Measure =>
    ({id, label, a, b, offset, value: dist(a, b), unit: 'm', kind: 'level', set, ...more});
const angle = (id: string, p: Pt, value: number, elevation: number, set: Measure['set'], label = 'measure.pitch'): Measure =>
    ({id, label, a: p, b: p, offset: 0, elevation, value, unit: '°', kind: 'angle', set});

/** Every measure that can be clicked and typed at a thing. The most important ones come first. */
export function measuresOf(doc: HomeDoc, ref: EntityRef): Measure[] {
    return measures(doc, ref, false);
}
/** Without the ways to its neighbours, which take long to find: for asking many things at once. */
export const ownMeasuresOf = (doc: HomeDoc, ref: EntityRef): Measure[] => measures(doc, ref, true).filter(m => !m.distance);
/** A height of the ground, as the drawing gives it (from the finished floor) and as one sees it in the garden (from the ground at the house). */
function heightsOf(doc: HomeDoc, id: string, p: Pt, z: number, put: (d: HomeDoc, z: number) => void): Measure[] {
    const zero = zeroOf(doc), flat = doc.site.groundElevation, between = (from: number): [number, number] => [Math.min(from, z) - zero, Math.max(from, z) - zero];
    return [
        upright(id, 'measure.ground.zero', p, ...between(zero), (d, v) => put(d, zero + v), z - zero, {signed: true}),
        upright(`${id}-house`, 'measure.ground.house', p, ...between(flat), (d, v) => put(d, flat + v), z - flat, {signed: true}),
    ];
}
function measures(doc: HomeDoc, ref: EntityRef, own: boolean): Measure[] {
    switch (ref.kind) {
        case 'wall': return wallMeasures(doc, ref, own);
        case 'opening': return openingMeasures(doc, ref.id);
        case 'item': return itemMeasures(doc, ref.id, own);
        case 'room': return roomMeasures(doc, ref.id);
        case 'roof': return roofMeasures(doc, ref.id);
        case 'dormer': return dormerMeasures(doc, ref.id);
        case 'dormerWindow': return dormerWindowMeasures(doc, ref.id);
        case 'roofWindow': return roofWindowMeasures(doc, ref.id);
        case 'stair': return stairMeasures(doc, ref.id);
        case 'zone': return zoneMeasures(doc, ref.id);
        case 'barrier': return barrierMeasures(doc, ref.id);
        case 'line': return lineMeasures(doc, ref.id);
        case 'spot': {
            const s = doc.spots[ref.id];
            return s ? heightsOf(doc, 'z', s.at, s.z, (d, v) => { const at = d.spots[ref.id]!; at.z = r4(v); /* whoever types a number for it has measured it; what was only estimated can be set back */ at.from = 'measured'; }) : [];
        }
        case 'landline': {
            const l = doc.landlines[ref.id];
            if (!l) return [];
            if (isContour(l)) return heightsOf(doc, 'z', l.points[0]!, l.points[0]!.z, (d, v) => setLandHeight(d, ref.id, v));
            return l.points.flatMap((p, i) => heightsOf(doc, `z-${i}`, p, p.z, (d, v) => setLandHeight(d, ref.id, v, i)).slice(0, 1));
        }
        case 'dimension': return [];
        case 'underlay': {
            const u = doc.underlays[ref.id];
            if (!u) return [];
            const v = rotate({x: u.width / 2, y: 0}, u.rotation), c = {x: u.x, y: u.y};
            return [level('width', 'measure.width', sub(c, v), add(c, v), 0, (d, n) => {
                const x = d.underlays[ref.id]!, k = size(n) / x.width;
                x.height = size(x.height * k);
                x.width = size(n);
            })];
        }
    }
}

function wallMeasures(doc: HomeDoc, ref: EntityRef, own: boolean): Measure[] {
    const id = ref.id, raw = doc.walls[id];
    if (!raw) return [];
    const w = plainWall(raw), out: Measure[] = [];
    const lh = levelOf(doc, w.levelId)?.height ?? DEFAULTS.levelHeight;
    const mid = lerp(w.a, w.b, 0.5);
    if (isStraight(w)) {
        const walls = plainWalls(doc, w.levelId), outer = outerSide(walls, w);
        const inner = measuredSide(walls, w, ref.part === 'right' ? 'right' : 'left'), other: Side = inner === 'left' ? 'right' : 'left';
        const f = faceSpan(walls, w, inner), g = faceSpan(walls, w, other), s = inner === 'left' ? 1 : -1;
        out.push(level('length', outer ? 'measure.length.inside' : 'measure.length', f.a, f.b, 0.35 * s,
            (d, v) => void setWallLength(d, id, v, {measure: 'inside', side: inner})));
        if (outer || Math.abs(f.length - g.length) > 1e-4) out.push(level('length-out', outer ? 'measure.length.outside' : 'measure.length.other', g.a, g.b, -0.45 * s,
            (d, v) => void setWallLength(d, id, v, {measure: 'outside', side: inner})));
        for (const side of own ? [] : (['left', 'right'] as const)) {
            const c = outer === side ? null : clearAcross(walls, w, side);
            if (c) out.push(level(`dist-${side}`, 'measure.distance', c.a, c.b, 0, (d, v) => {
                const me = d.walls[id], now = me && clearAcross(plainWalls(d, me.levelId), plainWall(me), side);
                if (now) moveWallLine(d, [id], (now.value - v) * (side === 'left' ? 1 : -1));
            }, {distance: true, away: mul(leftOf(dirOf(w)), side === 'left' ? 1 : -1), to: outerSide(walls, c.wall) ? 'outer' : 'partition'}));
        }
    } else {
        out.push(level('length', 'measure.length.arc', w.a, w.b, 0.35, (d, v) => void setWallLength(d, id, v), {value: axisLength(w)}));
        const n = mul(leftOf(dirOf(w)), w.sagitta!);
        out.push(level('sagitta', 'measure.sagitta', mid, add(mid, n), 0, (d, v) => {
            d.walls[id]!.sagitta = r4(Math.sign(w.sagitta!) * Math.max(0.001, v));
        }));
    }
    const n = mul(leftOf(dirOf(w)), w.thickness / 2);
    const quarter = lerp(w.a, w.b, 0.2);
    out.push(level('thickness', 'measure.thickness', add(quarter, n), sub(quarter, n), 0, (d, v) => setThickness(d, id, v)));
    const cover = w.toRoof === false ? null : roofCover(doc, w.levelId).at(mid);
    const h = w.height ?? lh;
    out.push(upright('height', 'measure.height', w.a, 0, h, (d, v) => {
        const x = d.walls[id]!;
        x.height = size(v, 0.05);
        // under a roof the wall would go on up to it, whatever was typed
        if (cover !== null && !x.ownHeight) x.toRoof = false;
    }));
    if (w.heightB !== undefined) out.push(upright('height-b', 'measure.height.b', w.b, 0, w.heightB, (d, v) => void (d.walls[id]!.heightB = size(v, 0.05))));
    // the lower edge; its other end is a number of its own as soon as the wall hangs. They stand beside the height, which begins at the floor too
    const [low, lowB] = footOf(w);
    out.push(upright('base', 'measure.base', w.a, 0, low, (d, v) => setBase(d, id, {a: v}), low, {offset: 0.5}));
    if (hangs(w)) out.push(upright('base-b', 'measure.base.b', w.b, 0, lowB, (d, v) => setBase(d, id, {b: v}), lowB, {offset: 0.5}));
    return out;
}

/** The lower edge at one end or at both. Without a slope the two are one number, and the end that was not named goes along. */
export function setBase(draft: HomeDoc, wallId: Id, to: {a?: number; b?: number}): void {
    const w = draft.walls[wallId];
    if (!w) return;
    const own = w.baseB !== undefined, [a0, b0] = footOf(w), a = r4(Math.max(0, to.a ?? a0)), b = r4(Math.max(0, to.b ?? (own ? b0 : a)));
    if (a > 0) w.base = a; else delete w.base;
    if (b !== a) w.baseB = b; else delete w.baseB;
}
/**
 * The lower edge follows the roof the wall stands under or beside, so that only what is over it is left. A passage from the floor goes with
 * it: there is no wall any more to walk through. False when no roof is there, or nothing of the wall is over it.
 */
export function hangOnRoof(draft: HomeDoc, wallId: Id): boolean {
    const w = draft.walls[wallId], line = w && baseOnRoof(draft, plainWall(w));
    if (!w || !line) return false;
    setBase(draft, wallId, {a: line[0], b: line[1]});
    if (hangs(w)) for (const o of openingsOf(draft, wallId)) if (o.type === 'passage' && o.sill <= 0.001) delete draft.openings[o.id];
    return true;
}

/** Another thickness. An outer wall keeps its outside face — roof and façade stay — and grows inwards; a partition keeps its axis. */
export function setThickness(draft: HomeDoc, wallId: Id, thickness: number): void {
    const w = draft.walls[wallId];
    if (!w) return;
    const next = Math.min(1.5, size(thickness)), walls = plainWalls(draft, w.levelId), side = outerSide(walls, plainWall(w));
    const diff = (w.thickness - next) / 2;
    w.thickness = next;
    if (!side || Math.abs(diff) < 1e-9) return;
    // the axis goes towards the outside when the wall gets thinner; nothing else is meant to follow that
    const me = plainWall(w), d = dirOf(me), v = mul(leftOf(d), side === 'left' ? diff : -diff);
    for (const u of walls) for (const e of ['a', 'b'] as const) {
        const own = u.id === wallId;
        if (!own && !same(u[e], me.a) && !same(u[e], me.b) && !inBody(u[e], me)) continue;
        const ud = dirOf(u), n = norm(v), k = dot(ud, n);
        if (own) setEnds(draft, u.id, {[e]: add(u[e], slideAt(walls, u, e, v))}, v);
        else if (Math.abs(k) > 0.17) setEnds(draft, u.id, {[e]: add(u[e], mul(ud, dot(v, n) / k))});
    }
}
/** Where an end goes when its wall shifts by v: along the wall it is joined to. */
function slideAt(walls: readonly Wall[], w: Wall, end: End, v: Pt): Pt {
    const u = across(walls, w, end)[0];
    if (!u) return v;
    const d = dirOf(u), n = norm(v), k = dot(d, n);
    return Math.abs(k) > 0.17 ? mul(d, dot(v, n) / k) : v;
}

function openingMeasures(doc: HomeDoc, id: Id): Measure[] {
    const o = doc.openings[id], room = o && besideOpening(doc, o);
    if (!o || !room) return [];
    const {w, side, prev, next} = room, s = side === 'left' ? 1 : -1;
    const at = (pos: number) => {
        const q = axisAt(w, pos);
        return add(q.p, mul(leftOf(q.d), (s * w.thickness) / 2));
    };
    const from = o.pos - o.width / 2, to = o.pos + o.width / 2, set = (draft: HomeDoc, pos: number) => {
        const x = draft.openings[id]!, r = besideOpening(draft, x)!;
        x.pos = r4(Math.max(r.prev + x.width / 2, Math.min(r.next - x.width / 2, pos)));
    };
    const elevation = o.sill;
    return [
        level('width', 'measure.width', at(from), at(to), 0.2 * s, (d, v) => {
            const x = d.openings[id]!, r = besideOpening(d, x)!;
            x.width = Math.min(size(v, 0.05), r4(r.next - r.prev));
            set(d, x.pos);
        }, {value: o.width, elevation}),
        level('dist-a', 'measure.distance', at(prev), at(from), 0.2 * s, (d, v) => {
            const x = d.openings[id]!, r = besideOpening(d, x)!;
            set(d, r.prev + v + x.width / 2);
        }, {value: from - prev, elevation, distance: true, away: mul(axisAt(w, o.pos).d, -1)}),
        level('dist-b', 'measure.distance', at(to), at(next), 0.2 * s, (d, v) => {
            const x = d.openings[id]!, r = besideOpening(d, x)!;
            set(d, r.next - v - x.width / 2);
        }, {value: next - to, elevation, distance: true, away: axisAt(w, o.pos).d}),
        upright('height', 'measure.height', at(to), o.sill, o.sill + o.height, (d, v) => void (d.openings[id]!.height = size(v, 0.05)), o.height),
        upright('sill', 'measure.sill', at(from), 0, o.sill, (d, v) => void (d.openings[id]!.sill = r4(Math.max(0, v)))),
    ];
}

function itemMeasures(doc: HomeDoc, id: Id, own: boolean): Measure[] {
    const i = doc.items[id];
    if (!i) return [];
    const [tl, tr, br, bl] = itemCorners(i) as [Pt, Pt, Pt, Pt];
    const onRoof = itemType(i.type)?.onRoof ? roofItemMeasures(doc, i) : null;
    if (onRoof) return onRoof;
    const near = (axis: Axis) => (itemType(i.type)?.grid || itemType(i.type)?.oneSize ? {near: (v: number) => sizeItemTo({...i}, axis, size(v))} : {});
    // at the thing itself: what hangs is not measured on the floor below
    const out: Measure[] = [
        level('width', 'measure.width', bl, br, -0.2, (d, v) => void sizeItemTo(d.items[id]!, 'w', size(v)), {value: i.w, elevation: i.elevation, ...near('w')}),
        level('depth', 'measure.depth', br, tr, -0.2, (d, v) => void sizeItemTo(d.items[id]!, 'd', size(v)), {value: i.d, elevation: i.elevation, ...near('d')}),
    ];
    out.push(...sprayMeasures(doc, id));
    // what counts in front of a projector is the way from its lens to the screen
    const beam = own ? null : beamOf(doc, i);
    if (beam?.screen) out.push(level('dist-screen', 'measure.distance.screen', beam.hit, beam.lens, 0, (d, v) => {
        Object.assign(d.items[id]!, roundPt(add({x: i.x, y: i.y}, mul(beam.dir, beam.distance - Math.max(0.05, v)))));
    }, {value: beam.distance, distance: true, elevation: beam.up}));
    for (const side of own ? [] : (['left', 'right', 'back', 'front'] as const)) {
        const c = side === 'front' && beam?.screen ? null : itemClearance(doc, i, side);
        if (!c) continue;
        out.push(level(`dist-${side}`, 'measure.distance', c.a, c.b, 0, (d, v) => {
            const x = d.items[id]!, now = itemClearance(d, x, side);
            if (!now) return;
            const go = mul(rotate(SIDE_DIR[side], x.rotation), dist(now.a, now.b) - Math.max(0, v));
            Object.assign(x, roundPt(add({x: x.x, y: x.y}, go)));
        }, {value: c.value, distance: true, elevation: i.elevation, away: rotate(SIDE_DIR[side], i.rotation)}));
    }
    out.push(
        upright('height', 'measure.height', tl, i.elevation, i.elevation + i.h, (d, v) => void sizeItemTo(d.items[id]!, 'h', size(v)), i.h, near('h')),
        upright('elevation', 'measure.elevation', bl, 0, i.elevation, (d, v) => void (d.items[id]!.elevation = r4(v))),
        angle('rotation', {x: i.x, y: i.y}, i.rotation, i.elevation, (d, v) => void (d.items[id]!.rotation = r4(((v % 360) + 360) % 360)), 'measure.rotation'),
    );
    return out;
}

/** On a pitched roof all is measured on the roof: up the slope, and to the rims of the face instead of to walls. */
function roofItemMeasures(doc: HomeDoc, i: Item): Measure[] | null {
    const below = faceBelow(doc, i);
    if (!below || !asTheRoof(i, below.on)) return null;
    const {face} = below, f = faceFrame(face);
    if (f.flat) return null;
    const base = levelOf(doc, i.levelId)?.elevation ?? 0, more = i.elevation - below.on.elevation;
    const [, tr, br, bl] = itemCorners(i) as [Pt, Pt, Pt, Pt], {length, angle: lean} = leaning(i.d, i.h);
    const top = i.elevation + i.h, on = (p: Pt): number => planeAt(face.face.plane, p) - base;
    const lie = (d: HomeDoc, p: Pt, size: {w: number; d: number; h: number}): void => {
        const at = lieOn(face, p, size);
        Object.assign(d.items[i.id]!, {...roundPt(at.p), w: r4(size.w), d: r4(at.d), h: r4(at.h), elevation: r4(at.elevation + more)});
    };
    const out: Measure[] = [
        level('width', 'measure.width', bl, br, -0.2, (d, v) => lie(d, i, {...i, w: size(v)}), {value: i.w, elevation: i.elevation}),
        level('depth', 'measure.length.slope', br, tr, -0.2, (d, v) => lie(d, i, {w: i.w, ...sizeAt(size(v), lean)}), {value: length, elevation: i.elevation, elevationB: top}),
    ];
    for (const side of ['left', 'right', 'back', 'front'] as const) {
        const dir = rotate(SIDE_DIR[side], i.rotation), across = side === 'left' || side === 'right', k = across ? 1 : f.cos;
        const a = add(i, mul(dir, (across ? i.w : i.d) / 2)), free = rimDistance(below.region, a, dir);
        if (free === null) continue;
        const b = add(a, mul(dir, free));
        out.push(level(`dist-${side}`, 'measure.distance', a, b, 0, (d, v) => lie(d, add(i, mul(dir, free - Math.max(0, v) * k)), i),
            {value: free / k, distance: true, elevation: on(a), ...(across ? {} : {elevationB: on(b)})}));
    }
    out.push(
        upright('elevation', 'measure.elevation', bl, 0, i.elevation, (d, v) => void (d.items[i.id]!.elevation = r4(v))),
        angle('rotation', {x: i.x, y: i.y}, i.rotation, i.elevation + i.h / 2, (d, v) => void (d.items[i.id]!.rotation = r4(((v % 360) + 360) % 360)), 'measure.rotation'),
    );
    return out;
}

function roomMeasures(doc: HomeDoc, id: Id): Measure[] {
    const r = doc.rooms[id];
    // the floor of a cut is as big as the cut
    if (!r || r.polygon.length < 3 || r.terrace?.dormerId) return [];
    const out: Measure[] = [];
    for (const which of ['w', 'd'] as const) {
        const ax = roomAxis(r.polygon, which);
        if (ax) out.push(level(which === 'w' ? 'width' : 'depth', which === 'w' ? 'measure.width' : 'measure.depth', ax.a, ax.b, 0,
            (d, v) => void (r.terrace ? setTerraceSize(d, id, which, v) : setRoomSize(d, id, which, v))));
    }
    return out;
}

function roofMeasures(doc: HomeDoc, id: Id): Measure[] {
    const r = doc.roofs[id];
    if (!r) return [];
    const N = r.footprint.length, out: Measure[] = [];
    const inward = signedArea(r.footprint) > 0 ? -1 : 1;
    const at = (edge: number, into: number, t = 0.5): Pt => {
        const a = r.footprint[edge]!, b = r.footprint[(edge + 1) % N]!;
        return add(lerp(a, b, t), mul(leftOf(norm(sub(b, a))), inward * into));
    };
    const slope = firstSlope(r), slopes = r.edges.map((e, i) => ({e, i})).filter(x => x.e.type === 'slope');
    const even = slopes.every(x => Math.abs(x.e.pitch - slopes[0]!.e.pitch) < 1e-6);
    for (const {e, i} of even ? slopes.slice(0, 1) : slopes) {
        out.push(angle(even ? 'pitch' : `pitch-${i}`, at(i, 0.8), e.pitch, r.eave + 0.8 * Math.tan(rad(e.pitch)), (d, v) => setPitch(d, id, v, even ? undefined : i)));
    }
    const ridge = ridgeOf(r);
    if (ridge && !r.mansard && r.flatTop === undefined && ridge.height - r.eave > 0.01) {
        out.push(upright('ridge', 'measure.ridge', ridge.p, 0, ridge.height, (d, v) => setRidge(d, id, v)));
    }
    if (slope >= 0) {
        const t = wallBelow(doc, r, slope);
        out.push(upright('knee', 'measure.knee.inside', at(slope, t, 0.3), 0, kneeInside(doc, r), (d, v) => setKneeInside(d, id, v)));
    }
    const e = Math.max(0, slope);
    out.push(upright('eave', 'measure.knee.outside', at(e, 0, 0.3), 0, r.eave, (d, v) => setKneeOutside(d, id, v)));
    out.push(level('overhang', 'measure.overhang', at(e, 0, 0.7), at(e, -r.overhang, 0.7), 0, (d, v) => void (d.roofs[id]!.overhang = r4(Math.max(0, v))),
        {elevation: r.eave, value: r.overhang}));
    const gable = r.edges.findIndex(x => x.type !== 'slope');
    if (gable >= 0) out.push(level('overhang-gable', 'measure.overhang.gable', at(gable, 0), at(gable, -r.overhangGable), 0,
        (d, v) => void (d.roofs[id]!.overhangGable = r4(Math.max(0, v))), {elevation: r.eave, value: r.overhangGable}));
    r.footprint.forEach((a, i) => {
        const b = r.footprint[(i + 1) % N]!;
        out.push(level(`edge-${i}`, 'measure.length', a, b, -inward * (r.overhang + 0.4), (d, v) => setRoofEdge(d, id, i, v), {elevation: r.eave}));
    });
    return out;
}
/** The length of a footprint edge: the edge after it moves. With walls below, their line moves, and with it the house. */
function setRoofEdge(draft: HomeDoc, id: Id, i: number, value: number): void {
    const roof = draft.roofs[id]!, pts = roof.footprint.map(p => ({x: p.x, y: p.y})), N = pts.length;
    const a = pts[i]!, b = pts[(i + 1) % N]!, c = pts[(i + 2) % N]!;
    const out = norm(sub(b, a)), diff = value - dist(a, b), d = norm(sub(c, b)), n = leftOf(d), k = dot(out, n);
    if (Math.abs(k) < 0.05) return;
    const wall = plainWalls(draft, roof.levelId).find(w => {
        const [f, t] = extentOf([w.a, w.b], b, d);
        return isStraight(w) && parallel(dirOf(w), d) && Math.abs(Math.abs(dot(sub(w.a, b), n)) - w.thickness / 2) <= LINE_TOL && Math.min(t, dist(b, c)) - Math.max(f, 0) > 0.1;
    });
    if (wall) moveWallLine(draft, [wall.id], diff * dot(out, leftOf(dirOf(wall))));
    else {
        const next = moveEdges(pts, [(i + 1) % N], n, diff * k);
        if (next) setFootprint(draft, roof, next);
    }
}

function alongRoof(doc: HomeDoc, roofId: Id, edge: number): {a: Pt; d: Pt; n: Pt; /** where the slope over it begins and ends */ from: number; to: number; roof: Roof} | null {
    const roof = doc.roofs[roofId], a = roof?.footprint[edge], b = roof?.footprint[(edge + 1) % roof.footprint.length];
    if (!roof || !a || !b) return null;
    const d = norm(sub(b, a));
    return {a, d, n: mul(leftOf(d), signedArea(roof.footprint) > 0 ? -1 : 1), ...slopeSpan(roof, edge), roof};
}
/** Width and the distances to the ends of the eaves, for dormers and roof windows. */
function onSlope(e: {along: number; width: number}, r: NonNullable<ReturnType<typeof alongRoof>>, into: number, elevation: number,
    get: (d: HomeDoc) => {along: number; width: number}): Measure[] {
    const at = (s: number) => add(add(r.a, mul(r.d, s)), mul(r.n, into));
    const put = (d: HomeDoc, along: number) => {
        const x = get(d);
        x.along = r4(Math.max(r.from + x.width / 2, Math.min(r.to - x.width / 2, along)));
    };
    const from = e.along - e.width / 2, to = e.along + e.width / 2;
    return [
        level('width', 'measure.width', at(from), at(to), 0.2, (d, v) => {
            get(d).width = Math.min(size(v, 0.1), r4(r.to - r.from));
            put(d, get(d).along);
        }, {value: e.width, elevation}),
        level('dist-a', 'measure.distance', at(r.from), at(from), 0.2, (d, v) => put(d, r.from + v + get(d).width / 2), {value: from - r.from, elevation, distance: true, away: mul(r.d, -1)}),
        level('dist-b', 'measure.distance', at(to), at(r.to), 0.2, (d, v) => put(d, r.to - v - get(d).width / 2), {value: r.to - to, elevation, distance: true, away: r.d}),
    ];
}
function dormerMeasures(doc: HomeDoc, id: Id): Measure[] {
    const e = doc.dormers[id], r = e && alongRoof(doc, e.roofId, e.edge);
    if (!e || !r) return [];
    const p = add(add(r.a, mul(r.d, e.along)), mul(r.n, e.setback)), foot = add(r.a, mul(r.d, e.along));
    const fr = e.kind === 'cut' ? dormerFrame(e, r.roof, 0) : null;
    if (fr?.cut) {
        const {x0, x1} = fr.cut, into = (x: number): Pt => add(foot, mul(r.n, x)), {eave} = r.roof;
        return [
            ...onSlope(e, r, x0, eave, d => d.dormers[id]!),
            level('setback', 'measure.cut.front', foot, into(x0), 0, (d, v) => void (d.dormers[id]!.setback = r4(Math.max(0, v))), {elevation: eave}),
            level('depth', 'measure.depth', into(x0), into(x1), 0, (d, v) => void (d.dormers[id]!.depth = size(v, 0.6)), {elevation: eave, value: e.depth ?? CUT_DEPTH}),
        ];
    }
    const out = onSlope(e, r, e.setback, e.eave, d => d.dormers[id]!);
    out.push(
        upright('eave', 'measure.dormer.eave', p, 0, e.eave, (d, v) => void (d.dormers[id]!.eave = size(v))),
        level('setback', 'measure.setback', foot, p, 0, (d, v) => void (d.dormers[id]!.setback = r4(Math.max(0, v))), {elevation: e.eave}),
        angle('pitch', p, e.pitch, e.eave, (d, v) => void (d.dormers[id]!.pitch = Math.min(80, Math.max(0, v)))),
    );
    return out;
}
/** As those of a window in a wall: its size, the ways to what is beside it in the front, its sill. They stand where it is built. */
function dormerWindowMeasures(doc: HomeDoc, id: Id): Measure[] {
    const x = windowInDormer(doc, id), face = x && dormerFace(doc, x.dormer.id), place = face?.places[x!.index], b = place?.built;
    if (!x || !face || !b) return [];
    const at = (u: number) => add(face.mid, mul(face.right, u)), half = x.dormer.width / 2, from = b.at - b.width / 2, to = b.at + b.width / 2, elevation = b.sill;
    // up to the next window at its height, or to the corner of the dormer
    const beside = face.places.flatMap(({built: o}, i) => (o && i !== x.index && o.sill < b.sill + b.height && b.sill < o.sill + o.height ? [o] : []));
    const prev = Math.max(-half, ...beside.filter(o => o.at < b.at).map(o => o.at + o.width / 2)), next = Math.min(half, ...beside.filter(o => o.at > b.at).map(o => o.at - o.width / 2));
    const put = (d: HomeDoc, middle: (w: DormerWindow) => number): void => placeWindow(d, id, middle(windowInDormer(d, id)!.window));
    return [
        level('width', 'measure.width', at(from), at(to), -0.2, (d, v) => changeWindow(d, id, w => void (w.width = size(v, 0.05))), {value: x.window.width, elevation}),
        level('dist-a', 'measure.distance', at(prev), at(from), -0.2, (d, v) => put(d, w => prev + v + w.width / 2), {value: from - prev, elevation, distance: true, away: mul(face.right, -1)}),
        level('dist-b', 'measure.distance', at(to), at(next), -0.2, (d, v) => put(d, w => next - v - w.width / 2), {value: next - to, elevation, distance: true, away: face.right}),
        upright('height', 'measure.height', at(to), b.sill, b.sill + b.height, (d, v) => changeWindow(d, id, w => void (w.height = size(v, 0.05))), x.window.height),
        upright('sill', 'measure.sill', at(from), 0, b.sill, (d, v) => changeWindow(d, id, w => void (w.sill = r4(Math.max(0, v))))),
    ];
}
function roofWindowMeasures(doc: HomeDoc, id: Id): Measure[] {
    const e = doc.roofWindows[id], r = e && alongRoof(doc, e.roofId, e.edge);
    if (!e || !r) return [];
    const pitch = r.roof.edges[e.edge]?.pitch ?? 0, rect = roofWindowFrame(e, r.roof, 0)?.inner;
    // told above the floor of the storey it lights
    const floor = windowStorey(doc, e)?.up ?? 0, sill = e.sill - floor;
    const into = rect ? dot(sub(rect[0]!, r.a), r.n) : 0, up = into + e.height * Math.cos(rad(pitch));
    const at = (v: number) => add(add(r.a, mul(r.d, e.along)), mul(r.n, v));
    const out = onSlope(e, r, into, sill, d => d.roofWindows[id]!);
    out.push(
        upright('sill', 'measure.sill', at(into), 0, sill, (d, v) => void (d.roofWindows[id]!.sill = r4(Math.max(0, v) + floor))),
        {
            id: 'height', label: 'measure.height', a: at(into), b: at(up), offset: 0.2, elevation: sill, elevationB: sill + e.height * Math.sin(rad(pitch)),
            value: e.height, unit: 'm', kind: 'level', set: (d, v) => void (d.roofWindows[id]!.height = size(v, 0.1)),
        },
    );
    return out;
}

function stairDistances(doc: HomeDoc, s: Stair): Measure[] {
    const block = stairBlock(doc, s);
    return (['left', 'right', 'back', 'front'] as const).flatMap(side => {
        const c = itemClearance(doc, block, side, false);
        return c ? [level(`dist-${side}`, 'measure.distance', c.a, c.b, 0, (d, v) => {
            const x = d.stairs[s.id]!, now = itemClearance(d, stairBlock(d, x), side, false);
            if (now) Object.assign(x, roundPt(add({x: x.x, y: x.y}, mul(rotate(SIDE_DIR[side], block.rotation), now.value - Math.max(0, v)))));
        }, {value: c.value, distance: true, away: rotate(SIDE_DIR[side], block.rotation)})] : [];
    });
}
/** The hatch is what one measures; the ladder's foot follows from it, and its angle from how far that stands out. */
function foldingMeasures(doc: HomeDoc, s: Stair): Measure[] {
    const p = hatchPlace(s), at = (x: number, y: number): Pt => add(p.c, rotate({x: x * p.width / 2, y: y * p.length / 2}, p.rotation)), clear = clearOf(doc, s.levelId);
    const set = (change: (now: HatchPlace, d: HomeDoc) => HatchPlace) => (d: HomeDoc): void => {
        const x = d.stairs[s.id]!;
        Object.assign(x, atHatch(change(hatchPlace(x), d), x.hatch));
    };
    // the side that stands against a wall stays there
    const hold = (d: HomeDoc, low: ItemSide, high: ItemSide): -1 | 0 | 1 => {
        const [a, b] = [low, high].map(q => (itemClearance(d, stairBlock(d, d.stairs[s.id]!), q, false)?.value ?? 1) < 1e-3);
        return a === b ? 0 : a ? -1 : 1;
    };
    const foot = {x: s.x, y: s.y}, hinge = at(0, -1), aside = p.width / 2 + 0.2;
    return [
        level('length', 'measure.hatch.length', at(0, 1), hinge, aside, (d, v) => set(q => resizeHatch(q, 'length', v, hold(d, 'front', 'back')))(d), {value: p.length, elevation: clear}),
        level('width', 'measure.hatch.width', at(-1, 1), at(1, 1), -0.2, (d, v) => set(q => resizeHatch(q, 'width', v, hold(d, 'left', 'right')))(d), {value: p.width, elevation: clear}),
        level('reach', 'measure.reach', foot, hinge, -aside, (d, v) => set(q => ({...q, reach: fitReach(v, clear)}))(d), {value: p.reach}),
        ...stairDistances(doc, s),
        {
            id: 'angle', label: 'measure.ladder', a: foot, b: foot, offset: 0, value: Math.round(angleOfReach(p.reach, clear) * 10) / 10, unit: '°', kind: 'angle',
            set: (d, v) => set(q => ({...q, reach: reachFor(v, clear)}))(d),
        },
    ];
}
function stairMeasures(doc: HomeDoc, id: Id): Measure[] {
    const s = doc.stairs[id];
    if (!s) return [];
    if (isFolding(s)) return foldingMeasures(doc, s);
    const p = {x: s.x, y: s.y}, u = rotate({x: s.width / 2, y: 0}, s.rotation), up = rotate({x: 0, y: -1}, s.rotation), out: Measure[] = [];
    const strip = stairStrip(s), whole = strip && (strip.bottom !== 'straight' || strip.top !== 'straight') ? strip : null;
    if (whole) {
        // one rectangle: its own two sides are what one builds with, not the straight piece between the winders
        const across = rotate({x: whole.width / 2, y: 0}, whole.rotation), end = add(whole.start, rotate({x: 0, y: -whole.length}, whole.rotation));
        const set = (axis: 'length' | 'width', low: ItemSide, high: ItemSide, free: -1 | 0) => (d: HomeDoc, v: number): void => {
            const x = d.stairs[id]!, now = stairStrip(x), box = stairBlock(d, x);
            if (!now) return;
            // the side that stands against a wall stays there
            const [a, b] = [low, high].map(q => (itemClearance(d, box, q, false)?.value ?? 1) < 1e-3);
            Object.assign(x, stripStair(resizeStrip(now, axis, v, a === b ? free : a ? -1 : 1)));
        };
        // away from where one gets on, as far as there is such a side
        const side = whole.bottom === 'left' || (whole.bottom === 'straight' && whole.top === 'left') ? -1 : 1;
        out.push(level('length', 'measure.length', whole.start, end, side * (s.width / 2 + 0.2), set('length', 'front', 'back', -1), {value: whole.length}));
        out.push(level('width', 'measure.width', sub(whole.start, across), add(whole.start, across), -0.2, set('width', 'left', 'right', 0), {value: s.width}));
    } else out.push(level('width', 'measure.width', sub(p, u), add(p, u), -0.2, (d, v) => void (d.stairs[id]!.width = Math.min(20, size(v, 0.3))), {value: s.width}));
    // flights up to the first turn can be drawn here; the later ones are measures all the same, at the stair's foot
    let at = p, dir = up;
    if (!whole) s.segments.forEach((g, i) => {
        if (g.type === 'turn') {
            dir = rotate(dir, g.angle);
            const inner = g.radius + s.width / 2;
            at = add(at, mul(dir, inner));
            return;
        }
        const to = add(at, mul(dir, g.length));
        out.push(level(`flight-${i}`, 'measure.flight', at, to, s.width / 2 + 0.2, (d, v) => {
            const x = d.stairs[id]!.segments[i];
            if (x?.type === 'flight') x.length = size(v, 0.1);
        }, {value: g.length}));
        at = to;
    });
    out.push(...stairDistances(doc, s));
    const rise = s.rise ?? floorToFloor(doc, s.levelId);
    out.push(upright('rise', 'measure.rise', p, 0, rise, (d, v) => void (d.stairs[id]!.rise = size(v, 0.1))));
    out.push({
        id: 'steps', label: 'measure.steps', a: p, b: p, offset: 0, value: s.steps ?? Math.ceil(rise / 0.19 - 1e-9), unit: '', kind: 'count',
        set: (d, v) => void (d.stairs[id]!.steps = Math.min(200, Math.max(1, Math.round(v)))),
    });
    return out;
}

type Bent = Zone | Barrier;
/** The sides of an open line. What comes after one goes along when it gets longer. */
const chainMeasures = (nodes: readonly ShapeNode[], offset: number, of: (d: HomeDoc) => Bent): Measure[] => nodes.slice(1).map((b, i) => level(`edge-${i}`, 'measure.length', nodes[i]!, b, offset, (d, v) => {
    const x = of(d), all = nodesOf(x), p = all[i]!, q = all[i + 1]!, go = mul(norm(sub(q, p)), size(v) - dist(p, q));
    putNodes(x, all.map((r, k) => (k > i ? {...r, ...roundPt(add(r, go))} : r)));
}));
/** How far its sides are bent, and how round its corners are. */
function bendMeasures(e: Bent, of: (d: HomeDoc) => Bent): Measure[] {
    if (!e.shape) return [];
    const nodes = e.shape.nodes, closed = 'polygon' in e || e.closed === true;
    const put = (d: HomeDoc, i: number, more: Partial<ShapeNode>): void => { const x = of(d); putNodes(x, nodesOf(x).map((n, k) => (k === i ? {...n, ...more} : n))); };
    return nodes.flatMap((n, i): Measure[] => {
        const q = nodes[(i + 1) % nodes.length]!, round = n.radius ? roundAt(e.shape!, i, closed) : null;
        return [
            ...(n.bulge ? [level(`bulge-${i}`, 'measure.sagitta', lerp(n, q, 0.5), middleOf(nodes, i), 0, (d, v) => put(d, i, {bulge: Math.sign(n.bulge!) * Math.min(Math.max(0, v), dist(n, q))}))] : []),
            ...(round ? [level(`radius-${i}`, 'measure.radius', round.mid, round.centre, 0, (d, v) => put(d, i, {radius: Math.max(0, v)}), {value: n.radius!})] : []),
        ];
    });
}

function zoneMeasures(doc: HomeDoc, id: Id): Measure[] {
    const z = doc.zones[id];
    if (!z || z.polygon.length < 3) return [];
    const corners = nodesOf(z), N = corners.length, s = signedArea(z.polygon) > 0 ? 1 : -1, path = z.shape?.kind === 'path' ? z.shape : null;
    const out = path ? chainMeasures(corners, path.width / 2 + 0.2, d => d.zones[id]!) : corners.map((a, i) => level(`edge-${i}`, 'measure.length', a, corners[(i + 1) % N]!, 0.3 * s, (d, v) => {
        const x = d.zones[id]!, pts = nodesOf(x);
        const p = pts[i]!, q = pts[(i + 1) % N]!, r = pts[(i + 2) % N]!, e = norm(sub(q, p)), n = leftOf(norm(sub(r, q)));
        const next = Math.abs(dot(e, n)) > 0.05 ? moveEdges(pts, [(i + 1) % N], n, (v - dist(p, q)) * dot(e, n)) : null;
        if (next) putNodes(x, next.map((p, k) => ({...pts[k], ...p})));
    }));
    if (path) {
        const l = pathLine(path), k = l.points.length >> 1;
        // in the middle of its second half, where no corner is most of the time
        out.push(level('width', 'measure.width', l.right[k]!, l.left[k]!, 0, (d, v) => { const x = d.zones[id]!; if (x.shape?.kind === 'path') putShape(x, {...x.shape, width: size(v, 0.1)}); }, {value: path.width}));
    }
    out.push(...bendMeasures(z, d => d.zones[id]!));
    const c = path ? lerp(corners[0]!, corners[1]!, 0.5) : centroid(z.polygon);
    if (!isSloped(z) && hasTerrain(doc) && groundLevel(doc)?.id === z.levelId && liesLevel(z)) {
        const flat = doc.site.groundElevation;
        return [...out, ...heightsOf(doc, 'top', c, flat + z.height, (d, v) => void (d.zones[id]!.height = r4(v - flat)))];
    }
    if (!isSloped(z)) return [...out, upright('height', 'measure.height', c, 0, z.height, (d, v) => void (d.zones[id]!.height = r4(v)))];
    const f = slopeFrame(z), ends = slopeEnds(z), base = zoneBase(doc, z) - (levelOf(doc, z.levelId)?.elevation ?? 0), rise = riseOf(z), middle = lerp(ends.low, ends.high, 0.5), up = base + (f.low + f.high) / 2;
    // typed the wrong way round it turns round: the lower end is always the lower one
    const put = (d: HomeDoc, low: number | null, high: number | null): void => {
        const x = d.zones[id]!;
        if (isSloped(x)) putHeights(x, low ?? x.height, high ?? x.slope.high);
    };
    return [
        ...out,
        upright('height', 'measure.ramp.low', ends.low, base, base + z.height, (d, v) => put(d, v, null), z.height),
        upright('high', 'measure.ramp.high', ends.high, base, base + z.slope.high, (d, v) => put(d, null, v), z.slope.high),
        level('run', 'measure.ramp.length', ends.low, ends.high, 0, (d, v) => setSlopeLength(d, id, size(v, 0.05)), {value: f.length, elevation: base + f.low}),
        {...angle('rise', middle, rise.percent, up, (d, v) => setSlopeRise(d, id, v / 100), 'measure.ramp.rise'), unit: '%'},
        angle('pitch', middle, rise.degrees, up, (d, v) => setSlopeRise(d, id, Math.tan(rad(Math.min(80, Math.max(0, v))))), 'measure.ramp.degrees'),
        {...angle('cross', middle, f.cross, up, (d, v) => {
            const s = d.zones[id]!.slope;
            if (!s) return;
            if (Math.abs(v) < 0.005) delete s.cross;
            else s.cross = r4(Math.min(50, Math.max(-50, v)));
        }, 'measure.ramp.cross'), unit: '%'},
    ];
}

function barrierMeasures(doc: HomeDoc, id: Id): Measure[] {
    const b = doc.barriers[id];
    if (!b || b.points.length < 2) return [];
    const out: Measure[] = [];
    out.push(...chainMeasures(nodesOf(b), 0.3, d => d.barriers[id]!), ...bendMeasures(b, d => d.barriers[id]!));
    if (b.kind === 'wall') {
        // over the ground behind it, which its top follows
        const level = doc.levels.find(l => l.id === b.levelId), top = (wallProfile(doc, b)[0]?.stations[0]?.top ?? b.height) - (level?.elevation ?? 0);
        out.push(upright('height', 'measure.wall.over', b.points[0]!, top - b.height, top, (d, v) => void (d.barriers[id]!.height = size(v)), b.height));
        return out;
    }
    out.push(upright('height', 'measure.height', b.points[0]!, b.elevation, b.elevation + b.height, (d, v) => void (d.barriers[id]!.height = size(v)), b.height));
    return out;
}

/** Every piece by its length, every point by its height above the floor (below it: negative). What a thing holds in place is no number to type. */
/** The wall a point of a line is on or in. */
const spotOf = (doc: HomeDoc, l: Line, i: number) => faceOf(doc, l.levelId, l.points[i]!, l.diameter);
function lineMeasures(doc: HomeDoc, id: Id): Measure[] {
    const l = doc.lines[id];
    // a hop through the air is as long as its two things are apart
    if (!l || l.kind === 'radio' || l.points.length < 2) return [];
    const {points} = l, stretch = canStretch(l), out: Measure[] = [];
    pieceLengths(points).forEach((length, i) => {
        const a = points[i]!, b = points[i + 1]!, set: Measure['set'] = (d, v) => setPieceLength(d, id, i, size(v));
        if (!stretch || length < 1e-3) return;
        if (isUpright(a, b)) out.push(upright(`edge-${i}`, 'measure.length.upright', a, Math.min(a.z, b.z), Math.max(a.z, b.z), set, length));
        else out.push(level(`edge-${i}`, 'measure.length', a, b, 0.3, set, {value: length, elevation: a.z, ...(Math.abs(a.z - b.z) > 1e-4 ? {elevationB: b.z} : {})}));
    });
    points.forEach((p, i) => {
        if (atThing(l, i)) return;
        out.push(upright(`z-${i}`, 'measure.height.over', p, Math.min(0, p.z), Math.max(0, p.z), (d, v) => setPointHeight(d, id, i, v), p.z));
        // on a wall also what a plumber measures: from the corner or the edge of an opening, and from the ceiling
        // at both ends of it: between them the pieces say it
        const [lo, hi] = stackOf(points, i), at = (lo === 0 && i === 0) || (hi === points.length - 1 && i === hi) ? spotOf(doc, l, i) : null;
        if (!at) return;
        const beside = besideOnFace(doc, l.levelId, at, p, p.z), near = beside.back.d <= beside.on.d ? beside.back : beside.on, way = near === beside.back ? 1 : -1, high = ceilingAt(doc, l.levelId, p);
        if (near.d > 0.03 && (i < hi || lo > 0 || lo === hi)) out.push(level(`side-${i}`, near.what === 'corner' ? 'measure.line.corner' : 'measure.line.opening', near.p, p, 0, (d, v) => {
            const x = d.lines[id]!, shift = mul(at.dir, way * (v - near.d));
            // the end at a thing stays where the thing is
            if (!atThing(x, lo) && !atThing(x, hi)) x.points = x.points.map((q, k) => (k >= lo && k <= hi ? {...roundPt(add(q, shift)), z: q.z} : q));
        }, {value: near.d, elevation: p.z, distance: true}));
        if (high !== null && high - p.z > 0.03) out.push(upright(`under-${i}`, 'measure.line.ceiling', p, p.z, high, (d, v) => setPointHeight(d, id, i, high - v), high - p.z));
    });
    return out;
}

/** The outside measures of the house on a level. */
export function houseBounds(doc: HomeDoc, levelId: Id): ReturnType<typeof boundsOf> {
    return boundsOf(plainWalls(doc, levelId).flatMap(w => {
        const n = mul(leftOf(dirOf(w)), w.thickness / 2), t = mul(dirOf(w), w.thickness / 2);
        return [add(sub(w.a, t), n), sub(sub(w.a, t), n), add(add(w.b, t), n), sub(add(w.b, t), n)];
    }));
}

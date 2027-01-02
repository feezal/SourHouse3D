// What a pipe, a hose or a cable finds to hold on to: ports of things first, then lines of the same medium, then walls at the distance of its
// own radius, then the usual directions and lengths. Heights here are above the floor of the storey the line belongs to.
import {lineSpec, portsOf, type PortPlace} from '../catalog/tech.ts';
import {hears, takes} from '../catalog/line-takers.ts';
import {calledAs, itemType} from '../catalog/index.ts';
import {ceilingAt} from '../geom/on-roof.ts';
import {groundAt, lies} from '../geom/line-way.ts';
import {faceRings, offRing, overheadAt, ringAt, type OnRing} from '../geom/line-faces.ts';
import {standingHeight} from '../geom/outside.ts';
import {isUpright} from '../geom/lines.ts';
import {add, dist, dot, leftOf, lineIntersect, mul, nearestOnSegment, norm, r4, rotate, roundPt, sub} from '../geom/vec.ts';
import {levelGraph} from '../geom/walls.ts';
import {t, tx} from '../i18n/index.ts';
import {levelOf, onLevel} from '../model/doc.ts';
import type {EntityRef, HomeDoc, Id, Item, Line, LineEnd, LineKind, LineMedium, LinePoint, Pt} from '../model/types.ts';
import {atHeight, onPlane} from './base.ts';
import {buildScene, snapDirection, type Mark, type SnapScene} from './snap.ts';
import {TUNE} from './tuning.ts';
import type {OverlayShape, PlanPointer} from './types.ts';

/** A line on the way: enough of it to know what it fits to. */
export interface Sort { medium: LineMedium; kind: LineKind; diameter: number }

const floorOf = (doc: HomeDoc, levelId: Id): number => levelOf(doc, levelId)?.elevation ?? 0;

// ── heights ─────────────────────────────────────────────────────────────────

/** Does this point of a line lie on what is under it? */
export const onGround = (doc: HomeDoc, l: Line, i: number): boolean => lies(l) && Math.abs(l.points[i]!.z - groundAt(doc, l.levelId, l.points[i]!, l.diameter)) < 0.005;

/** The heights a line usually runs at in a storey: cables in the zones of a wall, everything else as it starts, and close under the ceiling. */
export function usualHeights(doc: HomeDoc, levelId: Id, s: Sort): Mark[] {
    const {start} = lineSpec(s), high = levelOf(doc, levelId)?.height ?? 2.5, wired = s.medium === 'power' || s.medium === 'data';
    const own: Mark[] = typeof start === 'number' ? [{at: start, word: wired ? 'zoneLow' : 'level', rank: 0}] : [];
    return [...own, ...(wired ? [{at: 1.05, word: 'level' as const, rank: 1}] : []), {at: r4(high - 0.3), word: wired ? 'zoneHigh' : 'level', rank: 1}];
}

// ── walls ───────────────────────────────────────────────────────────────────

/** `outside`: seen from the garden, where nothing indoors is a target. */
export function lineScene(doc: HomeDoc, levelId: Id, off: number, outside: boolean, skip?: ReadonlySet<Id>): SnapScene {
    const s = buildScene(doc, levelId, {walls: 'axis', below: false, ...(outside ? {outside: true} : {}), ...(skip ? {skip} : {})});
    s.points = s.points.filter(p => p.word === 'point' || (!outside && p.word === 'corner'));
    s.segments = s.segments.filter(x => x.word === 'edge' || (!outside && x.word === 'wall')).map(x => x.word === 'wall' ? {...x, word: 'inwall'} : x);
    // how long walls are says nothing about a cable
    s.lengths = [];
    for (const r of faceRings(doc, levelId)) {
        // from the garden one lays nothing on the walls of a room
        if (outside && !r.outside) continue;
        const own = offRing(r.points, off);
        own.forEach((p, i) => {
            const q = own[(i + 1) % own.length]!;
            s.points.push({p, word: 'corner', key: `${r.key}:${i}`});
            if (dist(p, q) > 1e-3) s.segments.push({a: p, b: q, word: off < 0 ? 'inwall' : 'face', key: `${r.key}-${i}`});
        });
    }
    return s;
}
/** What the pointer lays a line on in 3D, and where its middle runs there. */
export interface Spot {
    kind: 'wall' | 'overhead' | 'floor';
    p: Pt;
    z: number;
    /** screen pixels of a metre there */
    px: number;
    /** of a wall: its face as part of the run round the room or the house */
    at?: OnRing;
    wallId?: Id;
}
/** Things in front of a wall do not take it away: one means the wall behind the cupboard, unless the cupboard itself is what the line goes to. */
const VEILS = new Set(['item', 'line', 'stair', 'barrier']);
/**
 * The surface under the pointer in 3D: a wall, the ceiling or a slope from below, else the floor or the ground. `off`: how far the middle of the
 * line is in front of the face, negative behind it. `floor`: the height it has there when that is no question of the face (in the screed, in the ground).
 */
export function spotUnder(doc: HomeDoc, levelId: Id, e: PlanPointer, off: number, floor?: number): Spot | null {
    if (e.view !== '3d' || !e.ray) return null;
    const {origin: o, dir: d} = e.ray, base = floorOf(doc, levelId), veil = !!e.hit && VEILS.has(e.hit.kind), own = e.hit?.kind === 'wall' ? e.hit.id : e.hit?.kind === 'opening' ? doc.openings[e.hit.id]?.wallId : undefined;
    const from = e.world ? Math.hypot(e.world[0] - o[0], e.world[1] - o[1], e.world[2] - o[2]) / Math.hypot(...d) : 0;
    const wall = own || veil ? wallUnder(doc, levelId, e, off, own, from) : null;
    const over = !own && e.hit ? overheadUnder(doc, levelId, e, off, veil, from) : null;
    if (wall && (!over || wall.k <= over.k)) return wall;
    if (over) return over;
    if (own) return null;
    const p = veil ? e.p : groundUnder(doc, levelId, e, 0), at = standingHeight(doc, levelId, p);
    return {kind: 'floor', p, z: r4(floor ?? at + off), px: pxAt(e, base, Math.hypot(p.x - o[0], base + at - o[1], p.y - o[2]))};
}
function wallUnder(doc: HomeDoc, levelId: Id, e: PlanPointer, off: number, own: Id | undefined, from: number): (Spot & {k: number}) | null {
    const {origin: o, dir: d} = e.ray!, flat: Pt = {x: d[0], y: d[2]}, at = own ? doc.walls[own]?.levelId ?? levelId : levelId, base = floorOf(doc, at), mine = floorOf(doc, levelId);
    let best: {k: number; p: Pt; z: number; dir: Pt; id: Id} | null = null;
    for (const x of levelGraph(doc, at).outlines.values()) {
        if (own ? x.wall.id !== own : x.wall.hidden) continue;
        for (const [line, side] of [[x.left, 1], [x.right, -1]] as const) for (let i = 0; i + 1 < line.length; i++) {
            const a = line[i]!, b = line[i + 1]!, dir = norm(sub(b, a)), n = mul(leftOf(dir), side);
            if (dist(a, b) < 1e-3 || dot(n, flat) >= 0) continue;
            const k = dot(sub(a, {x: o[0], y: o[2]}), n) / dot(flat, n), q = {x: o[0] + flat.x * k, y: o[2] + flat.y * k}, z = o[1] + d[1] * k, top = x.wall.height ?? levelOf(doc, at)?.height ?? 2.5;
            // the upper face, seen from above, is no place on the wall; and behind what was hit, not before it
            if (!(k > 0) || k < from - 0.3 || (best && k >= best.k) || z > base + top + 0.01 || z < base - 0.05 || nearestOnSegment(q, a, b).d > 0.05) continue;
            best = {k, p: add(q, mul(n, off)), z, dir, id: x.wall.id};
        }
    }
    if (!best) return null;
    const on = ringAt(doc, at, best.p, off, Math.abs(off) + 0.02, best.dir), px = pxAt(e, mine, best.k * Math.hypot(...d));
    if (!on) return null;
    const run = offRing(on.ring.points, off), p = nearestOnSegment(best.p, run[on.side]!, run[(on.side + 1) % run.length]!).p;
    return {kind: 'wall', p, z: best.z - mine, px, at: on, wallId: best.id, k: best.k};
}
function overheadUnder(doc: HomeDoc, levelId: Id, e: PlanPointer, off: number, veil: boolean, from: number): (Spot & {k: number}) | null {
    const {origin: o, dir: d} = e.ray!, base = floorOf(doc, levelId), far = Math.hypot(...d);
    let q: Pt;
    if (veil) {
        // behind the thing one looks up to a level ceiling
        if (d[1] <= 0.02) return null;
        q = atHeight(e, base + (levelOf(doc, levelId)?.height ?? 2.5));
        if (Math.abs((ceilingAt(doc, levelId, q) ?? -9) - (levelOf(doc, levelId)?.height ?? 2.5)) > 0.02) return null;
    } else {
        q = {x: e.world![0], y: e.world![2]};
        if (Math.abs((ceilingAt(doc, levelId, q) ?? -9) - (e.world![1] - base)) > 0.06) return null;
    }
    const z = overheadAt(doc, levelId, q, off);
    if (z === null) return null;
    const h = (v: Pt): number => ceilingAt(doc, levelId, v) ?? z, s = 0.01, a = (h({x: q.x + s, y: q.y}) - h({x: q.x - s, y: q.y})) / (2 * s), b = (h({x: q.x, y: q.y + s}) - h({x: q.x, y: q.y - s})) / (2 * s);
    const p = onPlane(e, {a, b, c: base + z - a * q.x - b * q.y}), k = Math.hypot(q.x - o[0], base + z - o[1], q.y - o[2]);
    return {kind: 'overhead', p, z: overheadAt(doc, levelId, p, off) ?? z, px: pxAt(e, base, k), k: Math.max(k / far, from)};
}
/** Pixels of a metre at a distance along the ray; `pxPerM` is told for where it meets the floor. */
function pxAt(e: PlanPointer, floor: number, k: number): number {
    const o = e.ray!.origin, far = Math.hypot(e.p.x - o[0], floor - o[1], e.p.y - o[2]);
    return e.pxPerM * far / Math.max(0.05, k);
}

// ── ports, lines, things ────────────────────────────────────────────────────

export interface Catch {
    kind: 'port' | 'thing' | 'end' | 'line';
    p: LinePoint;
    /** what is said about it */
    name: string;
    key: string;
    end?: LineEnd;
}
export interface CatchOptions {
    /** the line itself */
    skip?: Id;
    /** the height it comes at */
    run: number;
    held?: string | undefined;
    /** the thing it began at: only another port of it, and only close by */
    from?: LineEnd | undefined;
    /** where it comes from, for a joint that is square */
    last?: Pt | undefined;
    previous?: Pt | undefined;
    /** things may be anywhere on the piece that is under the pointer; false: a port has to be near */
    whole?: boolean;
}

export const nameOf = (i: Item): string => i.name ?? (itemType(i.type) ? tx(calledAs(itemType(i.type)!, i.params)) : t('ui.insp.kind.item'));
export function endName(doc: HomeDoc, end: LineEnd): string {
    const i = doc.items[end.item], port = i && end.port !== undefined ? portsOf(i).find(p => p.id === end.port) : undefined;
    return !i ? '' : port ? `${nameOf(i)}: ${tx(port.label)}` : nameOf(i);
}

interface Eye { px(q: LinePoint): number; /** the nearest place on a stretch */ on(a: LinePoint, b: LinePoint): {p: LinePoint; d: number}; seen(q: LinePoint, own?: Id): boolean }
/** Distances on the screen, on the plan and in 3D alike. */
function eyeOf(doc: HomeDoc, levelId: Id, e: PlanPointer, run: number): Eye {
    const floor = floorOf(doc, levelId);
    if (!e.ray || e.view === '2d') {
        const px = (q: Pt): number => dist(q, e.p) * e.pxPerM;
        return {
            px, seen: () => true,
            on(a, b) {
                // straight up on the plan it is a dot: there the line is met at the height it comes at
                if (isUpright(a, b)) return {p: {x: a.x, y: a.y, z: Math.min(Math.max(a.z, b.z), Math.max(Math.min(a.z, b.z), run))}, d: px(a)};
                const n = nearestOnSegment(e.p, a, b), k = dist(a, n.p) / (dist(a, b) || 1);
                return {p: {...n.p, z: a.z + (b.z - a.z) * k}, d: n.d * e.pxPerM};
            },
        };
    }
    const {origin: o, dir} = e.ray, hit = e.world ? Math.hypot(e.world[0] - o[0], e.world[1] - o[1], e.world[2] - o[2]) : Infinity;
    const to = (q: LinePoint) => [q.x - o[0], floor + q.z - o[1], q.y - o[2]] as const, len = Math.hypot(...dir) || 1, u = dir.map(v => v / len) as [number, number, number];
    const px = (q: LinePoint): number => {
        const v = to(q), k = v[0] * u[0] + v[1] * u[1] + v[2] * u[2];
        return k <= 0 ? Infinity : Math.sqrt(Math.max(0, v[0] ** 2 + v[1] ** 2 + v[2] ** 2 - k * k)) * pxAt(e, floor, k);
    };
    return {
        px, seen: (q, own) => (own !== undefined && e.hit?.id === own) || Math.hypot(...to(q)) < hit + 0.3,
        on(a, b) {
            const v = to(a), w = [b.x - a.x, b.z - a.z, b.y - a.y] as const, ww = w[0] ** 2 + w[1] ** 2 + w[2] ** 2, uw = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
            const uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], wv = w[0] * v[0] + w[1] * v[1] + w[2] * v[2], den = ww - uw * uw;
            const k = den > 1e-9 ? Math.min(1, Math.max(0, (uv * uw - wv) / den)) : 0, p = {x: a.x + w[0] * k, y: a.y + w[2] * k, z: a.z + w[1] * k};
            return {p, d: px(p)};
        },
    };
}

/** The pieces a line can be put at here: those of the storey, and what is under the pointer. */
function piecesHere(doc: HomeDoc, levelId: Id, e: PlanPointer, shows: (i: Item) => boolean): Item[] {
    const here = onLevel(doc.items, levelId).filter(i => !i.hidden && shows(i)), hit = e.hit?.kind === 'item' ? doc.items[e.hit.id] : undefined;
    return hit && hit.levelId !== levelId ? [...here, hit] : here;
}
export interface PortMark extends PortPlace { p: LinePoint; used: boolean }
/** Every port of this medium here, and whether something is on it already. */
export function portMarks(doc: HomeDoc, levelId: Id, items: readonly Item[], s: Sort, skip?: Id): PortMark[] {
    if (s.kind === 'radio') return [];
    const floor = floorOf(doc, levelId), used = new Set(Object.values(doc.lines).flatMap(l => (l.id === skip ? [] : [l.from, l.to].flatMap(x => (x?.port !== undefined ? [`${x.item}:${x.port}`] : [])))));
    return items.flatMap(i => portsOf(i, floorOf(doc, i.levelId)).filter(p => p.medium === s.medium)
        .map(p => ({...p, p: {x: r4(p.at[0]), y: r4(p.at[2]), z: r4(p.at[1] - floor)}, used: used.has(`${i.id}:${p.id}`)})));
}

const HALF: number = TUNE.corner;
/** a port is what one means when one is near it */
const PORT = 20;
export class Catcher {
    readonly doc: HomeDoc;
    readonly levelId: Id;
    readonly sort: Sort;
    #shows: (i: Item) => boolean;
    #line: (l: Line) => boolean;
    #marks: {items: readonly Item[]; skip: Id | undefined; list: PortMark[]} | null = null;
    constructor(doc: HomeDoc, levelId: Id, sort: Sort, shows: (i: Item) => boolean, line: (l: Line) => boolean) {
        this.#line = line;
        this.doc = doc;
        this.levelId = levelId;
        this.sort = sort;
        this.#shows = shows;
    }
    ports(e: PlanPointer, skip?: Id): PortMark[] {
        const items = piecesHere(this.doc, this.levelId, e, this.#shows), was = this.#marks;
        if (was && was.skip === skip && was.items.length === items.length && was.items.every((x, i) => x === items[i])) return was.list;
        const list = portMarks(this.doc, this.levelId, items, this.sort, skip);
        this.#marks = {items, skip, list};
        return list;
    }
    /** The piece under the pointer; the line that is being drawn does not hide it. */
    #piece(e: PlanPointer, skip?: Id): Item | undefined {
        // on the plan a ridge, an eave or another line may run across a thing that is there all the same; in 3D what is in front hides it
        const all: EntityRef[] = e.hit?.kind === 'item' ? [e.hit] : !e.hit || e.view === '2d' || (e.hit.kind === 'line' && e.hit.id === skip) ? e.under?.() ?? [] : [];
        const ref = all.find(r => r.kind === 'item'), i = ref && this.doc.items[ref.id];
        return i && !i.hidden ? i : undefined;
    }

    find(e: PlanPointer, o: CatchOptions): Catch | null {
        const {doc, levelId, sort} = this, floor = floorOf(doc, levelId), eye = eyeOf(doc, levelId, e, o.run), over = this.#piece(e, o.skip);
        const keep = (key: string): number => (key === o.held ? TUNE.hold : 1);
        if (sort.kind === 'radio') {
            // two things that hear each other, not places on them
            const i = over && hears(over) ? over : undefined;
            return i && i.id !== o.from?.item ? {kind: 'thing', key: `i${i.id}`, name: nameOf(i), end: {item: i.id}, p: {x: r4(i.x), y: r4(i.y), z: r4(floorOf(doc, i.levelId) - floor + i.elevation + i.h / 2)}} : null;
        }
        // 1. ports: near the pointer, or the best of the thing it is on
        let port: PortMark | null = null, cost = Infinity;
        for (const m of this.ports(e, o.skip)) {
            if (o.from?.item === m.item && o.from.port === m.id) continue;
            const d = eye.px(m.p), on = over?.id === m.item && o.from?.item !== m.item && o.whole !== false;
            if (!(on || (d <= PORT * keep(`p${m.item}:${m.id}`) && eye.seen(m.p, m.item)))) continue;
            // one that is taken only when it is meant; of two above each other the one at the line's own height
            const c = d + (m.used ? 30 : 0) + Math.abs(m.p.z - o.run) * 4 - (o.held === `p${m.item}:${m.id}` ? TUNE.steal : 0);
            if (c < cost) [port, cost] = [m, c];
        }
        if (port) return {kind: 'port', key: `p${port.item}:${port.id}`, name: endName(doc, {item: port.item, port: port.id}), end: {item: port.item, port: port.id}, p: port.p};
        // 2. ends of lines, also of a riser that comes through the floor or the ceiling
        const level = levelOf(doc, levelId), low = floor - 0.05, high = floor + (level?.height ?? 2.5) + (level?.slab ?? 0.3) + 0.05;
        const lines = Object.values(doc.lines).filter(l => l.medium === sort.medium && l.kind !== 'radio' && l.id !== o.skip && !l.hidden && this.#line(l));
        const lift = (l: Line) => floorOf(doc, l.levelId) - floor;
        let best: Catch | null = null, near = Infinity;
        for (const l of lines) for (const i of [0, l.points.length - 1]) {
            const q = l.points[i]!, p = {x: q.x, y: q.y, z: r4(q.z + lift(l))}, key = `e${l.id}:${i}`;
            if (l.levelId !== levelId && (floor + p.z < low || floor + p.z > high)) continue;
            const d = eye.px(p) - (key === o.held ? TUNE.steal : 0);
            if (d <= HALF * keep(key) && d < near && eye.seen(p)) [best, near] = [{kind: 'end', key, name: t('snap.lineEnd'), p}, d];
        }
        if (best) return best;
        // 3. their bodies
        for (const l of lines) if (l.levelId === levelId) for (let i = 0; i + 1 < l.points.length; i++) {
            const a = l.points[i]!, b = l.points[i + 1]!, on = eye.on(a, b), key = `l${l.id}:${i}`, d = on.d - (key === o.held ? TUNE.steal : 0);
            if (d > TUNE.body * keep(key) || d >= near || !eye.seen(on.p)) continue;
            [best, near] = [{kind: 'line', key, name: t('snap.line'), p: this.#square(e, a, b, on.p, o)}, d];
        }
        if (best) return best;
        // 4. a thing without ports
        if (over && takes(over, sort.medium) && over.id !== o.from?.item && o.whole !== false) {
            const base = floorOf(doc, over.levelId) - floor + over.elevation, z = Math.min(base + over.h, Math.max(base, o.run));
            const seen = e.view === '3d' && e.world && e.hit?.id === over.id, at = seen ? {x: e.world![0], y: e.world![2]} : inBody(over, e.p);
            return {kind: 'thing', key: `i${over.id}`, name: nameOf(over), end: {item: over.id}, p: {...roundPt(at), z: r4(seen ? e.world![1] - floor : z)}};
        }
        return null;
    }
    /** A branch leaves square, when it nearly does. */
    #square(e: PlanPointer, a: LinePoint, b: LinePoint, p: LinePoint, o: CatchOptions): LinePoint {
        const round = (q: LinePoint): LinePoint => ({x: r4(q.x), y: r4(q.y), z: r4(q.z)});
        if (!o.last || isUpright(a, b)) return round(p);
        const scene = {frame: 0, directions: [((Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI) % 90 + 90) % 90]} as unknown as SnapScene;
        const dir = snapDirection(scene, o.last, p, o.previous ? {previous: o.previous, held: undefined} : {held: undefined}), x = dir && lineIntersect(o.last, dir.dir, a, sub(b, a));
        return round(x && x.u >= 0 && x.u <= 1 && dist(x.p, p) * e.pxPerM < TUNE.body * 1.5 ? {...x.p, z: a.z + (b.z - a.z) * x.u} : p);
    }
}
/** The place on a piece that is nearest to p. */
function inBody(i: Item, p: Pt): Pt {
    const q = rotate(sub(p, i), -i.rotation), clamp = (v: number, half: number): number => Math.min(half, Math.max(-half, v));
    return add(i, rotate({x: clamp(q.x, i.w / 2), y: clamp(q.y, i.d / 2)}, i.rotation));
}

/** On the ground in 3D: where the ray meets what lies there, a terrace, the lawn. */
export function groundUnder(doc: HomeDoc, levelId: Id, e: PlanPointer, diameter: number): Pt {
    if (!e.ray || e.view === '2d') return e.p;
    const floor = floorOf(doc, levelId);
    let p = e.p;
    for (let i = 0; i < 4; i++) p = atHeight(e, floor + groundAt(doc, levelId, p, diameter));
    return p;
}

/** The rings at the ports, and the name of the one that is caught. In 3D only near the pointer: rings behind walls would be a riddle. */
export function catchShapes(marks: readonly PortMark[], caught: Catch | null, e: PlanPointer | null): OverlayShape[] {
    const out: OverlayShape[] = [];
    for (const m of marks) {
        const on = caught?.key === `p${m.item}:${m.id}`;
        if (!on && (m.used || (e?.view === '3d' && e.hit?.id !== m.item))) continue;
        out.push({type: 'point', p: m.p, mark: 'ring', style: on ? 'accent' : 'guide', elevation: m.p.z});
    }
    if (caught && caught.kind !== 'port') out.push({type: 'point', p: caught.p, mark: caught.kind === 'line' ? 'cross' : 'ring', style: 'accent', elevation: caught.p.z});
    if (caught?.end && e) {
        const up = 24 / e.pxPerM;
        out.push({type: 'label', p: e.view === '3d' ? caught.p : {x: caught.p.x, y: caught.p.y - up}, text: caught.name, style: 'accent', elevation: caught.p.z + (e.view === '3d' ? up : 0)});
    }
    return out;
}

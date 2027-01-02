// The ground: how high it lies at a place. It is what was typed, points and lines with heights, with even triangles between them (decision: no grid
// of numbers, which would smear what somebody typed). The house holds the ground at its walls until a height is given there. Around all of it the
// ground goes on as it is at the edge for some metres and then runs out to the height it has everywhere else.
import type {HeightFrom, HomeDoc, Id, Level, Pt, Stair} from '../model/types.ts';
import {levelRooms} from './rooms.ts';
import {Net} from './triangulate.ts';
import {banksOf, withPad, type Bank, type Height, type Pad} from './earthworks.ts';
import {damSides, damsOf, heightAlong, offLine, sideHeights, Ways, withinDam, type Dam, type SideHeights} from './garden-walls.ts';
import {endsOf, stepsInGround, surfaceAt, type StepEnds} from './garden-steps.ts';
import {heightOn, slopePlane} from './slope.ts';
import {BANK, clearOf, LIFT, isWater, liesLevel, mostlyInside, zoneRings} from './zone-rings.ts';
import {area, boundsOf, centroid, cross, dist, leftOf, mul, add, nearestOnSegment, norm, pointInPolygon, sub} from './vec.ts';

/** Beyond the last typed height it goes on so far as it is there, and there it has run out. */
const LEVEL_ON = 3, RUN_OUT = 20;
/** a height typed so near to the house is the one it has at the wall */
const AT_WALL = 1;
/** nobody's garden; beyond it lie slips of the keyboard */
const FARTHEST = 1000;

export interface Place extends Pt { z: number }
export interface Surface { points: Place[]; /** counter-clockwise as seen on the plan with y downwards, so their front is above */ tris: number[] }
export interface PadFacts { pad: Pad; banks: Bank[][] }
export interface Ground {
    height(p: Pt): number;
    /** upwards: x and y of the plan, and z up */
    normal(p: Pt): Place;
    /** it follows there from a height somebody guessed */
    estimated(p: Pt): boolean;
    /** where the height there is from, the least certain of what it follows from; null where nobody gave any */
    from(p: Pt): HeightFrom | null;
    /** everything that is not under the house */
    readonly surface: Surface;
    /** around the house and all that was typed: further out the ground only runs out, which nobody drew */
    readonly hull: Pt[];
    /** beyond it the ground is flat */
    readonly outline: Pt[];
    readonly low: number;
    readonly high: number;
    /** garden steps: where they begin and end */
    readonly steps: ReadonlyMap<Id, StepEnds>;
    /** what holds earth: garden walls and the cheeks of steps */
    readonly dams: readonly Dam[];
    /** as it was before anything level was made in it */
    before(p: Pt): number;
    /** as it is without the garden steps that are dug into it */
    undug(p: Pt): number;
    /** what was made level, with its banks */
    readonly pads: ReadonlyMap<Id, PadFacts>;
    /** its heights along a line: where it begins, ends and bends, t from 0 to 1 */
    along(a: Pt, b: Pt): {t: number; z: number}[];
}

/** The level whose floor is next to the ground outside: its zones, fences and plants stand on the ground. */
export function groundLevel(doc: HomeDoc): Level | undefined {
    let best: Level | undefined;
    for (const l of doc.levels) {
        const d = Math.abs(l.elevation - doc.site.groundElevation);
        if (d < 1.5 && (!best || d < Math.abs(best.elevation - doc.site.groundElevation))) best = l;
    }
    return best;
}

/** Where a ray from above meets the ground, in the axes of the 3D view (y up); null when it goes over it into the sky. */
export function groundUnderRay(g: Ground, flat: number, [ox, oy, oz]: readonly [number, number, number], [dx, dy, dz]: readonly [number, number, number]): Pt | null {
    const {points, tris} = g.surface;
    let best = Infinity;
    if (dy < -1e-6) {
        const k = (flat - oy) / dy, p = {x: ox + dx * k, y: oz + dz * k};
        if (k > 0 && !pointInPolygon(p, g.outline)) best = k;
    }
    for (let i = 0; i < tris.length; i += 3) {
        const a = points[tris[i]!]!, n = normalOf(a, points[tris[i + 1]!]!, points[tris[i + 2]!]!), by = dx * n.x + dz * n.y + dy * n.z;
        if (by > -1e-6) continue;
        const k = ((a.x - ox) * n.x + (a.y - oz) * n.y + (a.z - oy) * n.z) / by;
        if (k <= 0 || k >= best) continue;
        const p = {x: ox + dx * k, y: oz + dz * k}, c = [a, points[tris[i + 1]!]!, points[tris[i + 2]!]!], s = c.map((q, j) => cross(sub(c[(j + 1) % 3]!, q), sub(p, q)));
        if (s.every(v => v <= 1e-7) || s.every(v => v >= -1e-7)) best = k;
    }
    return best < Infinity ? {x: ox + dx * best, y: oz + dz * best} : null;
}

export const hasTerrain = (doc: Pick<HomeDoc, 'spots' | 'landlines'>): boolean => {
    for (const all of [doc.spots, doc.landlines]) for (const id in all) if (!all[id]!.hidden) return true;
    return false;
};
/** The outline of the house where it stands in the ground. */
function footprint(doc: HomeDoc): readonly (readonly Pt[])[] {
    const level = groundLevel(doc);
    return level ? levelRooms(doc, level.id).exteriors : [];
}

interface Known { pads: string; spots: unknown; landlines: unknown; exteriors: unknown; elevation: number; said: string; ground: Ground }
let known: Known[] = [];
/** The ground of a garden with heights. Null: it is flat, at `site.groundElevation`. */
export function groundAt(doc: HomeDoc): Ground | null {
    if (!hasTerrain(doc)) return null;
    const exteriors = footprint(doc), {spots, landlines, site: {groundElevation: elevation}} = doc;
    // in the middle of a change the same collection has other contents a moment later
    const said = Object.isFrozen(spots) && Object.isFrozen(landlines) ? '' : JSON.stringify([spots, landlines]);
    const pads = wishes(doc), same = known.find(k => k.elevation === elevation && k.pads === pads && k.exteriors === exteriors && (said ? k.said === said : k.spots === spots && k.landlines === landlines));
    if (same) return same.ground;
    const ground = build(doc, exteriors);
    known = [{pads, spots, landlines, exteriors, elevation, said, ground}, ...known.slice(0, 3)];
    return ground;
}
/** How high the ground lies at a place, with or without terrain. */
export const groundHeight = (doc: HomeDoc, p: Pt): number => groundAt(doc)?.height(p) ?? doc.site.groundElevation;

const near = (p: Pt): boolean => Math.abs(p.x) < FARTHEST && Math.abs(p.y) < FARTHEST;

/** What is level, in the order in which the ground is made for it. */
function padsOf(doc: HomeDoc, exteriors: readonly (readonly Pt[])[]): PadWish[] {
    const out: PadWish[] = [], level = groundLevel(doc), flat = doc.site.groundElevation;
    for (const l of Object.values(doc.landlines ?? {})) if (l.level && l.closed && !l.hidden && l.points.length > 2 && l.points.every(near)) {
        const {z} = l.points[0]!;
        out.push({id: l.id, ring: l.points, surface: () => z, clear: [0, 0], n: l.bank ?? BANK});
    }
    for (const z of Object.values(doc.zones)) {
        if (z.levelId !== level?.id || z.hidden || !liesLevel(z) || z.polygon.length < 3 || area(z.polygon) < 1e-3 || !z.polygon.every(near) || mostlyInside(z.polygon, exteriors)) continue;
        const plane = z.slope ? slopePlane(z as typeof z & {slope: NonNullable<typeof z.slope>}, flat) : null, top = flat + (z.height < 0 ? z.height : Math.max(LIFT, z.height));
        out.push({id: z.id, ring: zoneRings(z).outer, surface: p => (plane ? heightOn(plane, p) : top), clear: clearOf(z), n: z.bank ?? BANK, ...(isWater(z) ? {water: centroid(z.polygon)} : {})});
    }
    return out;
}
interface PadWish { id: Id; ring: readonly Pt[]; surface: Height; clear: readonly [number, number]; n: number; /** its rim lies level all round, as high as the ground is here */ water?: Pt }
/** of what one pad is made, for a cache: everything that `padsOf` reads */
const wishes = (doc: HomeDoc): string => {
    const level = groundLevel(doc)?.id;
    return wallsKey(doc) + stairsOf(doc).map(s => JSON.stringify([s.id, s.x, s.y, s.rotation, s.segments, s.width, s.steps, s.cheeks])).join() + (stairsOf(doc).length ? JSON.stringify(Object.values(doc.zones).map(z => [z.id, z.polygon, z.height, z.lie, z.hidden])) : '') + JSON.stringify(Object.values(doc.zones).filter(z => z.levelId === level && !z.hidden && liesLevel(z)).map(z => [z.id, z.kind, z.polygon, z.height, z.slope, z.bank, z.border?.width]));
};

const stairsOf = (doc: HomeDoc): Stair[] => { const level = groundLevel(doc)?.id; return Object.values(doc.stairs ?? {}).filter(s => s.garden && !s.hidden && s.levelId === level); };
const wallsKey = (doc: HomeDoc): string => {
    const level = groundLevel(doc)?.id, all = Object.values(doc.barriers ?? {}).filter(b => b.kind === 'wall' && !b.hidden && b.levelId === level);
    return all.length ? JSON.stringify(all.map(b => [b.id, b.points, b.closed, b.style, b.thickness])) : '';
};

interface Base { net: Net; guessed: ReadonlySet<number>; /** of every corner somebody gave, by whom */ given: ReadonlyMap<number, HeightFrom>; hull: Place[]; outline: Pt[]; lay(net: Net): void }
/** What was typed, and the house: the ground before anything level is made in it. */
function baseOf(doc: HomeDoc, exteriors: readonly (readonly Pt[])[], dams: readonly Dam[]): Base {
    const flat = doc.site.groundElevation, guessed = new Set<number>(), given = new Map<number, HeightFrom>(), typed: Place[] = [], hull: Place[] = [];
    const spots = Object.values(doc.spots ?? {}).filter(s => !s.hidden && near(s.at)), lines = Object.values(doc.landlines ?? {}).filter(l => !l.hidden && !(l.level && l.closed) && l.points.every(near));
    for (const s of spots) typed.push({...s.at, z: s.z});
    for (const l of lines) typed.push(...l.points);
    const beside = besideWalls(doc, exteriors, dams, typed);
    const held = exteriors.map(ring => atWalls(ring, typed, flat));
    hull.push(...held.flat(), ...typed, ...beside.flat(2));
    let edge: Place[] = [], outline: Pt[] = [];
    const lay = (net: Net): void => {
        const close = (ring: readonly Place[]): void => {
            const ids = ring.map(p => net.add(p, p.z));
            ids.forEach((id, i) => net.hold(id, ids[(i + 1) % ids.length]!));
        };
        held.forEach(close);
        for (const l of lines) {
            const ids = l.points.map(p => net.add(p, p.z));
            for (const id of ids) given.set(id, l.from);
            if (l.from === 'estimated') for (const id of ids) guessed.add(id);
            for (let i = 0; i + 1 < ids.length; i++) net.hold(ids[i]!, ids[i + 1]!);
            if (l.closed && ids.length > 2) net.hold(ids.at(-1)!, ids[0]!);
        }
        for (const s of spots) {
            const id = net.add(s.at, s.z);
            given.set(id, s.from);
            if (s.from === 'estimated') guessed.add(id);
            else guessed.delete(id);
        }
        for (const sides of beside) close(sides.length > 1 ? [...sides[0]!, ...sides[1]!.toReversed()] : sides[0]!);
        edge = hullOf(hull).map(p => ({...p, z: net.z[net.add(p, p.z)]!}));
        if (!edge.length) return;
        if (edge.length > 2) close(edge);
        close(around(edge, LEVEL_ON));
        const far = around(edge, RUN_OUT).map(p => ({...p, z: flat}));
        close(far);
        outline = far;
    };
    const net = new Net();
    lay(net);
    return {net, guessed, given, hull: edge, outline, lay};
}
/** Walls that stand free in a slope, with a height somebody gave at one of their sides: the line at each face, with its heights. */
function besideWalls(doc: HomeDoc, exteriors: readonly (readonly Pt[])[], dams: readonly Dam[], typed: readonly Place[]): Place[][][] {
    // a height at the house is the house's
    const free = typed.filter(p => !exteriors.some(r => offLine(p, r, true) <= AT_WALL)), told = dams.flatMap(dam => { const heights = sideHeights(dam, free); return heights ? [{dam, heights}] : []; });
    if (!told.length) return [];
    // the other side is where the ground would be without the wall and what was given at it
    const near = (p: Pt): boolean => free.some(q => q.x === p.x && q.y === p.y) && told.some(({dam}) => sideHeights(dam, [{...p, z: 0}]));
    const pick = <T extends object>(all: Record<Id, T>, keep: (x: T) => boolean): Record<Id, T> => Object.fromEntries(Object.entries(all).filter(([, x]) => keep(x)));
    const rest = baseOf({...doc, spots: pick(doc.spots, s => !near(s.at)), landlines: pick(doc.landlines, l => !l.points.some(near))}, exteriors, []);
    const flat = doc.site.groundElevation, was = (p: Pt): number => (rest.outline.length > 2 && pointInPolygon(p, rest.outline) ? heightIn(rest.net, p) : flat);
    return told.map(({dam, heights}) => {
        const line = (pts: readonly Pt[], side: SideHeights['left']): Place[] => {
            let run = 0;
            const out: Place[] = [];
            pts.forEach((p, i) => {
                const q = pts[i + 1] ?? (dam.closed ? pts[0]! : null), long = dist(dam.line[i]!, dam.line[(i + 1) % dam.line.length]!);
                const ts = [0, ...(q ? side.length ? side.map(s => (s.t - run) / long).filter(t => t > 0.01 && t < 0.99) : Array.from({length: Math.max(0, Math.ceil(long) - 1)}, (_, k) => (k + 1) / Math.ceil(long)) : [])];
                for (const t of ts) { const x = q ? add(p, mul(sub(q, p), t)) : p; out.push({...x, z: side.length ? heightAlong(side, run + t * long) : was(x)}); }
                run += long;
            });
            return out;
        };
        const [l, r] = damSides(dam);
        return [line(l, heights.left), line(r, heights.right)];
    });
}
const heightIn = (net: Net, p: Pt): number => {
    const {corners: [a, b, c], shares: [u, v, w]} = net.find(p);
    return net.z[a]! * u + net.z[b]! * v + net.z[c]! * w;
};

let base: {key: unknown[]; base: Base} | null = null;
function build(doc: HomeDoc, exteriors: readonly (readonly Pt[])[]): Ground {
    const flat = doc.site.groundElevation, key = [Object.isFrozen(doc.spots) && Object.isFrozen(doc.landlines) ? doc.spots : JSON.stringify([doc.spots, doc.landlines]), doc.landlines, exteriors, flat, wallsKey(doc)], dams = damsOf(doc, groundLevel(doc)?.id, exteriors);
    // while a terrace is pulled about the ground as it was stays the same
    const known = base && base.key.every((x, i) => x === key[i]) ? base.base : baseOf(doc, exteriors, dams);
    base = {key, base: known};
    const was: Height = p => (pointInPolygon(p, known.outline) ? heightIn(known.net, p) : flat), wishes = padsOf(doc, exteriors);
    const pads = new Map<Id, PadFacts>(), dug: PadFacts[] = [];
    const steps = new Map<Id, StepEnds>(), stairs = stairsOf(doc), holds = [...dams];
    let {net, outline} = known, now = was, undug = was;
    if (wishes.length || stairs.length) {
        for (const w of wishes) {
            const edge = w.water && Math.min(w.surface(w.water) - w.clear[1], Math.max(w.surface(w.water) - w.clear[0], now(w.water)));
            const pad: Pad = {id: w.id, ring: w.ring, n: w.n, lo: p => edge ?? w.surface(p) - w.clear[0], hi: p => edge ?? w.surface(p) - w.clear[1]};
            if (dams.length) pad.ways = new Ways(w.ring, dams, exteriors);
            const banks = banksOf(now, pad);
            pads.set(w.id, {pad, banks});
            now = withPad(now, pad, banks);
        }
        // steps are dug into what is there; where they begin and end is asked before any of them is
        undug = now;
        for (const s of stairs) { const at = endsOf(s); steps.set(s.id, {foot: surfaceAt(doc, s.levelId, at.foot, undug), head: surfaceAt(doc, s.levelId, at.head, undug)}); }
        for (const s of stairs) {
            const {ring, hi, dam} = stepsInGround(s, steps.get(s.id)!), pad: Pad = {id: s.id, ring, n: 1, lo: () => -Infinity, hi, ways: new Ways(ring, [dam], [])}, banks = banksOf(now, pad);
            dug.push({pad, banks});
            holds.push(dam);
            now = withPad(now, pad, banks);
        }
        net = new Net();
        known.lay(net);
        for (const {pad, banks} of [...pads.values(), ...dug]) {
            const ids = pad.ring.map(p => net.add(p, 0));
            ids.forEach((id, i) => net.hold(id, ids[(i + 1) % ids.length]!));
            for (const run of banks) {
                const feet = run.map(b => net.add(b.foot, 0));
                feet.forEach((id, i) => { if (i) net.hold(feet[i - 1]!, id); });
                // at an end of it the bank runs out in the edge
                for (const at of [0, run.length - 1]) if (run[0] !== run.at(-1)) net.hold(net.add(run[at]!.edge, 0), feet[at]!);
            }
        }
        for (const d of holds) {
            const [l, r] = damSides(d), ring = (pts: readonly Pt[]): void => { const ids = pts.map(p => net.add(p, 0)); ids.forEach((id, i) => net.hold(id, ids[(i + 1) % ids.length]!)); };
            if (d.closed) { ring(l); ring(r); } else ring([...l, ...r.toReversed()]);
        }
        const feet = [...pads.values(), ...dug].flatMap(({pad, banks}) => [...pad.ring, ...banks.flat().map(b => b.foot)]);
        if (feet.some(p => !pointInPolygon(p, outline))) {
            outline = around(hullOf([...outline, ...feet].map(p => ({...p, z: flat}))), 1);
            const ids = outline.map(p => net.add(p, flat));
            ids.forEach((id, i) => net.hold(id, ids[(i + 1) % ids.length]!));
        }
        level(net, now, exteriors, holds);
    }

    const all = net.triangles(), points = Array.from({length: net.size}, (_, i): Place => ({...net.at(i), z: net.z[i]!})), tris: number[] = [];
    for (let i = 0; i < all.length; i += 3) {
        const [a, b, c] = [all[i]!, all[i + 1]!, all[i + 2]!], [p, q, r] = [points[a]!, points[b]!, points[c]!], middle = {x: (p.x + q.x + r.x) / 3, y: (p.y + q.y + r.y) / 3};
        if (!exteriors.some(e => pointInPolygon(middle, e))) tris.push(a, c, b);
    }
    const inside = (p: Pt): boolean => pointInPolygon(p, outline);
    const heights = tris.map(i => points[i]!.z);
    return {
        height: p => (inside(p) ? heightIn(net, p) : flat),
        before: was,
        undug: p => undug(p),
        steps,
        dams: holds,
        pads,
        normal(p) {
            if (!inside(p)) return {x: 0, y: 0, z: 1};
            const [a, b, c] = net.find(p).corners.map(i => points[i]!) as [Place, Place, Place];
            return normalOf(a, b, c);
        },
        // a corner somebody did not type comes from two lines that cross; what was made level was said to be so
        from: p => {
            if (!pointInPolygon(p, known.outline)) return null;
            const all = known.net.find(p).corners.flatMap(i => known.given.get(i) ?? []);
            return (['estimated', 'scan', 'measured'] as const).find(x => all.includes(x)) ?? null;
        },
        estimated: p => pointInPolygon(p, known.outline) && (net === known.net || Math.abs(now(p) - was(p)) < 1e-4) && known.net.find(p).corners.some(i => known.guessed.has(i)),
        surface: {points, tris}, outline, hull: known.hull,
        low: heights.reduce((m, z) => Math.min(m, z), flat), high: heights.reduce((m, z) => Math.max(m, z), flat),
        along(a, b) {
            const ts = [0, 1], d = sub(b, a), box = boundsOf([a, b])!;
            for (let i = 0; i < all.length; i += 3) {
                const t = [points[all[i]!]!, points[all[i + 1]!]!, points[all[i + 2]!]!], o = boundsOf(t)!;
                if (o.minX > box.maxX || o.maxX < box.minX || o.minY > box.maxY || o.maxY < box.minY) continue;
                t.forEach((p, k) => {
                    const e = sub(t[(k + 1) % 3]!, p), by = cross(d, e);
                    if (Math.abs(by) < 1e-9) return;
                    const s = cross(sub(p, a), e) / by, u = cross(sub(p, a), d) / by;
                    if (s > 0 && s < 1 && u > -1e-9 && u < 1 + 1e-9) ts.push(s);
                });
            }
            const out: {t: number; z: number}[] = [], tiny = 1e-4 / Math.max(1e-4, dist(a, b));
            for (const t of ts.toSorted((x, y) => x - y)) if (!out.length || t - out.at(-1)!.t > tiny) out.push({t, z: this.height(add(a, mul(d, t)))});
            if (out.at(-1)!.t < 1) out[out.length - 1] = {t: 1, z: this.height(b)};
            // where it only crosses from one triangle into another that lies the same way nothing bends
            return out.filter((x, i) => {
                const p = out[i - 1], q = out[i + 1];
                return !p || !q || Math.abs(p.z + ((q.z - p.z) * (x.t - p.t)) / (q.t - p.t) - x.z) > 1e-4;
            });
        },
    };
}
/** Every corner gets the height the ground has there now, and more corners where it is off by a centimetre: banks that meet each other. */
function level(net: Net, now: Height, exteriors: readonly (readonly Pt[])[], dams: readonly Dam[]): void {
    // across a wall the ground makes a step, which the wall covers
    const covered = (p: Pt): boolean => exteriors.some(e => pointInPolygon(p, e)) || dams.some(d => withinDam(d, p));
    let done = 0;
    for (let round = 0; round < 6; round++) {
        for (; done < net.size; done++) net.z[done] = done < 3 ? net.z[done]! : now(net.at(done));
        const all = net.triangles(), more: {p: Pt; off: number}[] = [];
        for (let i = 0; i < all.length; i += 3) {
            const ids = [all[i]!, all[i + 1]!, all[i + 2]!], c = ids.map(k => net.at(k)), z = ids.map(k => net.z[k]!);
            if (Math.abs(cross(sub(c[1]!, c[0]!), sub(c[2]!, c[0]!))) < 0.02) continue;
            let worst = {p: c[0]!, off: 0.004};
            for (const [u, v, w] of LOOK_AT) {
                const p = {x: c[0]!.x * u + c[1]!.x * v + c[2]!.x * w, y: c[0]!.y * u + c[1]!.y * v + c[2]!.y * w}, off = covered(p) ? 0 : Math.abs(now(p) - (z[0]! * u + z[1]! * v + z[2]! * w));
                if (off > worst.off) worst = {p, off};
            }
            if (worst.off > 0.004) more.push(worst);
        }
        if (!more.length) return;
        // by its own height at once: there may be a corner already, which was looked at before
        for (const m of more.toSorted((a, b) => b.off - a.off).slice(0, 150)) net.add(m.p, now(m.p));
    }
    for (; done < net.size; done++) net.z[done] = now(net.at(done));
}
const LOOK_AT = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const;

/** The normal of a triangle, upwards. */
export function normalOf(a: Place, b: Place, c: Place): Place {
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = (Math.hypot(x, y, z) || 1) * (z < 0 ? -1 : 1);
    return {x: x / l, y: y / l, z: z / l};
}

/** The ground along the walls: where it always was, except near a height that somebody gave there. */
function atWalls(ring: readonly Pt[], typed: readonly Place[], flat: number): Place[] {
    const on: {edge: number; t: number; z: number; d: number}[] = [], corners = ring.map(p => {
        const best = typed.reduce<Place | null>((b, q) => (dist(p, q) <= AT_WALL && (!b || dist(p, q) < dist(p, b)) ? q : b), null);
        return {x: p.x, y: p.y, z: best?.z ?? flat};
    });
    for (const q of typed) {
        let best: {edge: number; t: number; z: number; d: number} | null = null;
        ring.forEach((a, i) => {
            const b = ring[(i + 1) % ring.length]!, {p, d} = nearestOnSegment(q, a, b), long = dist(a, b);
            if (d <= AT_WALL && (!best || d < best.d)) best = {edge: i, t: long ? dist(a, p) / long : 0, z: q.z, d};
        });
        if (best) on.push(best);
    }
    return corners.flatMap((c, i) => {
        const b = ring[(i + 1) % ring.length]!, long = dist(c, b), here = on.filter(o => o.edge === i).toSorted((p, q) => p.t - q.t), out = [c];
        for (const o of here) {
            // two typed beside each other: the nearer one is meant
            if (o.t * long < 0.02 || (1 - o.t) * long < 0.02 || here.some(x => x !== o && Math.abs(x.t - o.t) * long < 0.02 && (x.d < o.d || (x.d === o.d && here.indexOf(x) > here.indexOf(o))))) continue;
            out.push({x: c.x + (b.x - c.x) * o.t, y: c.y + (b.y - c.y) * o.t, z: o.z});
        }
        return out;
    });
}

/** The smallest outline without dents around some points; only corners. */
export function hullOf(points: readonly Place[]): Place[] {
    const p = points.toSorted((a, b) => a.x - b.x || a.y - b.y).filter((q, i, all) => !i || dist(q, all[i - 1]!) > 1e-3);
    if (p.length < 3) return p;
    const half = (list: readonly Place[]): Place[] => {
        const out: Place[] = [];
        for (const q of list) {
            while (out.length > 1 && cross(sub(out.at(-1)!, out.at(-2)!), sub(q, out.at(-1)!)) <= 1e-6) out.pop();
            out.push(q);
        }
        return out.slice(0, -1);
    };
    return [...half(p), ...half(p.toReversed())];
}
/** The line at a distance d around it, each place as high as the nearest one of the hull. One point or two are an outline too. */
function around(hull: readonly Place[], d: number): Place[] {
    const out: Place[] = [], n = hull.length;
    hull.forEach((p, i) => {
        const before = hull[(i + n - 1) % n]!, after = hull[(i + 1) % n]!;
        const from = n > 1 ? norm(leftOf(sub(p, before))) : {x: 1, y: 0}, to = n > 1 ? norm(leftOf(sub(after, p))) : from;
        const a = Math.atan2(from.y, from.x);
        let by = n > 1 ? Math.atan2(to.y, to.x) - a : 2 * Math.PI;
        while (by < -1e-9) by += 2 * Math.PI;
        const steps = Math.max(1, Math.ceil(by / (Math.PI / 9)));
        for (let k = 0; k <= steps - (n > 1 ? 0 : 1); k++) {
            const w = a + (by * k) / steps, q = {x: p.x + Math.cos(w) * d, y: p.y + Math.sin(w) * d, z: p.z};
            if (!out.length || dist(q, out.at(-1)!) > 1e-3) out.push(q);
        }
    });
    if (out.length > 1 && dist(out[0]!, out.at(-1)!) < 1e-3) out.pop();
    return out;
}

/** Levels whose things stand on the ground. */
export const standsOnGround = (doc: HomeDoc, levelId: Id): boolean => groundLevel(doc)?.id === levelId;

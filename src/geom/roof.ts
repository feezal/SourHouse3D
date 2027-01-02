// Roofs: planes over a footprint, their hips, valleys and ridges, several roofs merged, dormers.
//
// One roof is solved three times with the same machine (skeleton.ts): the underside over the footprint (what rooms
// and walls see), the underside out to the overhang and the upper surface. The planes are the same in all three;
// only where the front starts and how far the planes are lifted differs. Several roofs and the dormers are then
// merged by "the higher one wins" (clip.ts).
import earcut from 'earcut';
import {dormerWindows} from '../model/doc.ts';
import type {Dormer, HomeDoc, Id, Level, Pt, Roof, RoofEdge, RoofFoot, RoofWindow} from '../model/types.ts';
import {area, centroid, signedArea} from './vec.ts';
import {type Region, cutConvex, dissolve, inRegion, intersectConvex, positive, segmentInRegion, splitConvex} from './clip.ts';
import {type SkPhase, solveSkeleton} from './skeleton.ts';
import {groundRoofs} from './ground-roofs.ts';
import {type Step, doorSteps} from './door-steps.ts';

/** elevation = a·x + b·y + c, absolute */
export interface Plane { a: number; b: number; c: number }
export const planeAt = (q: Plane, p: Pt): number => q.a * p.x + q.b * p.y + q.c;

export interface RoofFace {
    roofId: Id;
    /** footprint edge the plane rises from; −1 = flat top */
    edge: number;
    /** 'upper' for the upper part of a mansard or half hip, 'foot' for the flatter lower end */
    part: 'foot' | 'main' | 'upper' | 'flat';
    /** on the plan, without overhang */
    polygon: Pt[];
    /** the UNDERSIDE */
    plane: Plane;
}

export interface CoverCell {
    polygon: Pt[];
    holes: Pt[][];
    plane: Plane;
    roofId: Id;
    /** the footprint edge of that roof the plane rises from; −1 = flat */
    edge: number;
    part: 'foot' | 'main' | 'upper' | 'flat';
    /** set when this piece of ceiling belongs to a dormer of the roof */
    dormerId?: Id;
    /** the sky: where one steps out of a dormer, and in a cut of the slope. What stands there ends at the floor */
    open?: true;
}

/** What is above a level: a partition of the covered area into pieces with one underside plane each. */
export interface RoofCover {
    cells: CoverCell[];
    /** absolute elevation of the lowest point of the roof build-up above p (its underside), null where there is no roof */
    at(p: Pt): number | null;
    /**
     * The underside along the straight line a → b: stretches in order, t from 0 to 1, each with the elevation at its
     * two ends (straight in between). Gaps are stretches without a roof. This is what cuts a wall's top.
     */
    profile(a: Pt, b: Pt): CoverSpan[];
}
export interface CoverSpan { t0: number; t1: number; z0: number; z1: number; cell: CoverCell }

const DEG = Math.PI / 180;
const MIN_PITCH = 0.5, MAX_PITCH = 89.5;

// ───────────────────────── one roof ─────────────────────────

interface EdgePlan {
    /** the roof's edge index */
    edge: number;
    type: RoofEdge['type'];
    d: Pt;
    /** inward */
    n: Pt;
    /** n·x of the footprint line */
    cl: number;
    /** height above the eave = c + m · (distance inwards from the footprint line); none = stands (gable) */
    planes: {c: number; m: number}[];
    /** which of them is the slope itself: those before it are its flatter foot */
    main: number;
    /** sticks out as far, whatever its type does */
    out?: number;
}
interface Spec {
    /** positive orientation, without repeated points */
    poly: Pt[];
    plans: EdgePlan[];
    /** the height above the eave where the roof is cut flat */
    stop: number;
    flat: boolean;
}

export type RoofVariant = 'faces' | 'under' | 'top';

export interface SolvedFace {
    edge: number;
    part: 'foot' | 'main' | 'upper' | 'flat';
    plane: Plane;
    /** tan of the pitch, 0 for flat */
    m: number;
    /** direction of the footprint edge and the inward normal (flat: x and y) */
    d: Pt;
    n: Pt;
    /** a foot has two planes: which one, from the eave up */
    tier?: number;
    regions: Region[];
    /** the same area in convex pieces */
    pieces: Pt[][];
}
export interface SolvedRoof {
    faces: SolvedFace[];
    /** the outline that was solved (with the overhang for 'under' and 'top'), positive orientation */
    outline: Pt[];
    /** for each outline edge the roof's edge index */
    outlineEdges: number[];
    /** solved as one plane cut by the outline (`sheetFaces`) */
    sheet?: true;
}

function cleanFootprint(roof: Roof): {poly: Pt[]; edges: number[]} {
    const fp = roof.footprint;
    let items: {p: Pt; e: number}[] = [];
    for (let i = 0; i < fp.length; i++) {
        const p = fp[i]!, q = fp[(i + 1) % fp.length]!;
        if (Math.hypot(p.x - q.x, p.y - q.y) > 1e-6) items.push({p, e: i});
    }
    if (items.length < 3 || lean(items.map(i => i.p))) return {poly: [], edges: []};
    if (signedArea(items.map(i => i.p)) < 0) {
        const r = items.toReversed();
        // the edge from r[k] to r[k+1] is the original one that started at r[k+1]
        items = r.map((it, k) => ({p: it.p, e: r[(k + 1) % r.length]!.e}));
    }
    return {poly: items.map(i => i.p), edges: items.map(i => i.e)};
}

/** All corners pushed into one line: nothing is under such a roof, and its planes would run off for hundreds of kilometres. */
function lean(poly: readonly Pt[]): boolean {
    let l = 0, d = {x: 1, y: 0};
    poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length]!, m = Math.hypot(q.x - p.x, q.y - p.y);
        if (m > l) [l, d] = [m, {x: (q.x - p.x) / m, y: (q.y - p.y) / m}];
    });
    const across = poly.map(p => p.x * d.y - p.y * d.x);
    return Math.max(...across) - Math.min(...across) < 0.01;
}

/**
 * The planes of a slope from the eave up: two short flatter ones, then the slope itself. The eave stays at its height over the
 * footprint's edge, so the slope lies a little lower than it would without its foot.
 */
export function footPlanes(foot: RoofFoot | undefined, m: number, overhang: number): {c: number; m: number}[] {
    const m0 = foot ? clampPitch(foot.pitch) : m;
    if (!foot || foot.width < 0.01 || m0 > m - 0.01) return [{c: 0, m}];
    const m1 = Math.tan((Math.atan(m0) + Math.atan(m)) / 2), x = (foot.width - overhang) / 2;
    const c1 = x * (m0 - m1), c = c1 + foot.width * (m1 - m), up = Math.max(0, c1);
    return [{c: -up, m: m0}, {c: c1 - up, m: m1}, {c: c - up, m}];
}

const clampPitch = (p: number): number => Math.tan(Math.min(MAX_PITCH, Math.max(MIN_PITCH, p)) * DEG);

function buildSpec(roof: Roof, hipHeights: number[] | null): Spec {
    const {poly, edges} = cleanFootprint(roof);
    const n = poly.length;
    const settings = edges.map(e => roof.edges[e] ?? {type: 'slope' as const, pitch: 38});
    const moving = settings.filter(s => s.type !== 'gable' && s.pitch < MAX_PITCH);
    const flat = (roof.flatTop !== undefined && roof.flatTop <= 1e-6) || moving.every(s => s.pitch < MIN_PITCH);
    const plans: EdgePlan[] = [];
    for (let k = 0; k < n; k++) {
        const a = poly[k]!, b = poly[(k + 1) % n]!;
        const l = Math.hypot(b.x - a.x, b.y - a.y);
        const d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, nn = {x: -d.y, y: d.x};
        const s = settings[k]!;
        const plan: EdgePlan = {edge: edges[k]!, type: s.type, d, n: nn, cl: nn.x * a.x + nn.y * a.y, planes: [], main: 0, ...(s.overhang === undefined ? {} : {out: s.overhang})};
        plans.push(plan);
        if (flat || s.type === 'gable' || s.pitch >= MAX_PITCH) continue;
        const m = clampPitch(s.pitch);
        if (s.type === 'halfhip') {
            const start = Math.min(1, Math.max(0, s.hipStart ?? 0.6));
            const h = hipHeights?.[k];
            if (start >= 1 || h === undefined || !(h > 0.01) || !Number.isFinite(h)) continue;
            plan.planes.push({c: start * h, m});
            continue;
        }
        plan.planes.push(...footPlanes(roof.foot, m, Math.max(0, roof.overhang)));
        plan.main = plan.planes.length - 1;
        const {c} = plan.planes[plan.main]!, ms = roof.mansard;
        if (ms && ms.height > 1e-4) {
            const m2 = clampPitch(ms.pitch);
            if (Math.abs(m2 - m) > 1e-9) plan.planes.push({c: ms.height - (m2 * (ms.height - c)) / m, m: m2});
        }
    }
    return {poly, plans, flat, stop: flat ? 0 : roof.flatTop !== undefined ? Math.max(0, roof.flatTop) : Infinity};
}

/** Move each edge outwards by its own distance. Null when the result is not a proper polygon any more. */
function offsetPolygon(spec: Spec, offs: number[]): Pt[] | null {
    const n = spec.poly.length;
    const out: Pt[] = [], far = 12 * Math.max(...offs) + 1e-3;
    for (let k = 0; k < n; k++) {
        const e0 = spec.plans[(k - 1 + n) % n]!, e1 = spec.plans[k]!;
        const o0 = e0.cl - offs[(k - 1 + n) % n]!, o1 = e1.cl - offs[k]!;
        const den = e0.n.x * e1.n.y - e0.n.y * e1.n.x;
        if (Math.abs(den) < 1e-7) {
            const p = spec.poly[k]!;
            out.push({x: p.x - e1.n.x * offs[k]!, y: p.y - e1.n.y * offs[k]!});
        } else out.push({x: (o0 * e1.n.y - o1 * e0.n.y) / den, y: (e0.n.x * o1 - e1.n.x * o0) / den});
        // the overhang around a very sharp corner would be a needle metres long
        if (Math.hypot(out[k]!.x - spec.poly[k]!.x, out[k]!.y - spec.poly[k]!.y) > far) return null;
    }
    for (let k = 0; k < n; k++) {
        const a = out[k]!, b = out[(k + 1) % n]!, d = spec.plans[k]!.d;
        if ((b.x - a.x) * d.x + (b.y - a.y) * d.y < 1e-6) return null;
    }
    for (let i = 0; i < n; i++) {
        for (let j = i + 2; j < n; j++) {
            if (i === 0 && j === n - 1) continue;
            if (segmentsCross(out[i]!, out[(i + 1) % n]!, out[j]!, out[(j + 1) % n]!)) return null;
        }
    }
    return out;
}
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
    const o = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
    return d1 * d2 < 0 && d3 * d4 < 0;
}

/** Two edges of an outline that lie in one line and look the same way, to the rounding of their ends. */
function inOneLine(poly: readonly Pt[], i: number, j: number): boolean {
    const n = poly.length, a = poly[i]!, b = poly[(i + 1) % n]!, p = poly[j]!, q = poly[(j + 1) % n]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1, d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    const off = (v: Pt): number => Math.abs((v.x - a.x) * d.y - (v.y - a.y) * d.x);
    return (q.x - p.x) * d.x + (q.y - p.y) * d.y > 0 && off(p) < 3e-4 && off(q) < 3e-4;
}
const edgeLength = (poly: readonly Pt[], i: number): number => Math.hypot(poly[(i + 1) % poly.length]!.x - poly[i]!.x, poly[(i + 1) % poly.length]!.y - poly[i]!.y);
/** Of these edges the ones that lie furthest out in the direction edge `like` looks to, in one line with the longest of them: the low side of a lean-to roof. */
function outermost(poly: readonly Pt[], like: number, among: readonly number[]): number[] {
    const l = edgeLength(poly, like) || 1, a = poly[like]!, b = poly[(like + 1) % poly.length]!, s = signedArea(poly) < 0 ? -1 : 1, d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    const way = among.filter(i => { const p = poly[i]!, q = poly[(i + 1) % poly.length]!, m = edgeLength(poly, i); return m > 1e-6 && ((q.x - p.x) * d.x + (q.y - p.y) * d.y) / m > 0.99999; });
    const out = (i: number): number => { const p = poly[i]!, q = poly[(i + 1) % poly.length]!; return s * (((p.x + q.x) / 2 - a.x) * d.y - ((p.y + q.y) / 2 - a.y) * d.x); };
    const most = Math.max(...way.map(out)), line = way.filter(i => out(i) > most - 3e-4), first = line.reduce((x, i) => (edgeLength(poly, i) > edgeLength(poly, x) + 1e-6 ? i : x));
    return line.filter(i => i === first || inOneLine(poly, first, i));
}
/** The edges of the eave of a lean-to roof, which is one plane: all its slopes, when they lie in one line and have one pitch. Empty for any other roof. */
export function lowEdges(roof: Pick<Roof, 'footprint' | 'edges' | 'mansard' | 'flatTop'>): number[] {
    const up = roof.edges.flatMap((e, i) => (e.type === 'gable' ? [] : [i])), first = up[0];
    if (first === undefined || roof.edges.length < 3 || roof.mansard || roof.flatTop !== undefined) return [];
    return up.every(i => roof.edges[i]!.type === 'slope' && Math.abs(roof.edges[i]!.pitch - roof.edges[first]!.pitch) < 1e-6 && (i === first || inOneLine(roof.footprint, first, i))) ? up : [];
}
/**
 * The outline of a lean-to roof has changed: what of its eave (`was`) is no longer furthest out is a cut in its plane now, no eave of its own at the same
 * height. Returns the edges that stay; what sat on the others belongs to these.
 */
export function keepOnePlane(roof: Roof, was: readonly number[]): readonly number[] {
    if (was.length < 2 || was.some(i => i >= roof.edges.length) || lowEdges(roof).length) return was;
    const stay = outermost(roof.footprint, was.reduce((x, i) => (edgeLength(roof.footprint, i) > edgeLength(roof.footprint, x) ? i : x)), was);
    for (const i of was) if (!stay.includes(i)) roof.edges[i]!.type = 'gable';
    return stay;
}

/**
 * A lean-to roof as what it is: one plane, or the two or three of a flared foot below each other, cut by the outline however that runs. What lies in
 * front of the eave's line goes on down. A front that shrinks from the eave alone would never come to what does not lie straight behind it.
 */
function sheetFaces(spec: Spec, outline: readonly Pt[], base: number, lift: (m: number) => number): SolvedFace[] {
    const low = spec.plans.flatMap((p, i) => (p.planes.length ? [i] : [])), ref = spec.plans[low.reduce((x, i) => (edgeLength(spec.poly, i) > edgeLength(spec.poly, x) + 1e-6 ? i : x))]!, {d, n, planes} = ref;
    const along = (p: Pt): number => p.x * d.x + p.y * d.y, ends = low.map(i => ({edge: spec.plans[i]!.edge, u0: along(spec.poly[i]!), u1: along(spec.poly[(i + 1) % spec.poly.length]!)})).sort((a, b) => a.u0 - b.u0);
    const whole = convexPieces(outline), band = (pieces: Pt[][], v: Pt, from: number, to: number): Pt[][] => pieces.flatMap(p => {
        const over = from === -Infinity ? p : splitConvex(p, v.x, v.y, from)[0], under = over && (to === Infinity ? over : splitConvex(over, v.x, v.y, to)[1]);
        return under ? [under] : [];
    });
    const turn = (j: number): number => { const p = planes[j - 1]!, q = planes[j]!; return ref.cl + (q.c + lift(q.m) - p.c - lift(p.m)) / (p.m - q.m); };
    return planes.flatMap((q, j) => {
        const tier = band(whole, n, j ? turn(j) : -Infinity, j + 1 < planes.length ? turn(j + 1) : Infinity);
        // each piece of the eave keeps what lies behind it, as dormers ask for the face of their edge; between two pieces they meet in the middle
        return ends.map((e, k): SolvedFace => ({
            edge: e.edge, part: j > ref.main ? 'upper' : j < ref.main ? 'foot' : 'main', m: q.m, d, n, plane: {a: q.m * n.x, b: q.m * n.y, c: base + q.c + lift(q.m) - q.m * ref.cl}, ...(j < ref.main ? {tier: j} : {}), regions: [],
            pieces: band(tier, d, k ? (ends[k - 1]!.u1 + e.u0) / 2 : -Infinity, k + 1 < ends.length ? (e.u1 + ends[k + 1]!.u0) / 2 : Infinity),
        }));
    });
}

function solveSpec(spec: Spec, roof: Roof, base: number, variant: RoofVariant, sheet = false): SolvedRoof {
    const n = spec.poly.length;
    if (n < 3) return {faces: [], outline: [], outlineEdges: []};
    const th = variant === 'top' ? Math.max(0, roof.thickness) : 0;
    let offs = spec.plans.map(() => 0);
    let outline = spec.poly;
    if (variant !== 'faces') {
        // a notch narrower than two overhangs would close: then the overhang is what gives way
        for (const f of [1, 0.5, 0.25, 0.1, 0]) {
            const o = spec.plans.map(p => f * Math.max(0, p.out !== undefined ? p.out : spec.flat || (p.type === 'slope' && p.planes.length) ? roof.overhang : roof.overhangGable));
            // neighbours in one line cannot stick out differently
            for (let pass = 0; pass < 2; pass++) {
                for (let k = 0; k < n; k++) {
                    const a = spec.plans[k]!, b = spec.plans[(k + 1) % n]!;
                    if (Math.abs(a.d.x * b.d.y - a.d.y * b.d.x) < 1e-7) o[k] = o[(k + 1) % n] = Math.max(o[k]!, o[(k + 1) % n]!);
                }
            }
            const p = offsetPolygon(spec, o);
            if (p) {
                offs = o;
                outline = p;
                break;
            }
        }
    }
    const lift = (m: number): number => th * Math.sqrt(1 + m * m);
    if (sheet) {
        const faces = sheetFaces(spec, outline, base, lift).filter(f => f.pieces.length);
        for (const f of faces) f.regions = dissolve(f.pieces);
        return {faces: faces.filter(f => f.regions.length), outline, outlineEdges: spec.plans.map(p => p.edge), sheet: true};
    }
    const phases: SkPhase[][] = [];
    /** per edge: which of its planes each phase follows */
    const planeOf: number[][] = [];
    for (let k = 0; k < n; k++) {
        const pl = spec.plans[k]!.planes, x0 = -offs[k]!;
        const ph: SkPhase[] = [], idx: number[] = [];
        for (let j = 0; j < pl.length; j++) {
            const q = pl[j]!, c = q.c + lift(q.m);
            let t = c + x0 * q.m;
            if (j > 0) {
                const p = pl[j - 1]!, pc = p.c + lift(p.m);
                const x = (c - pc) / (p.m - q.m);
                if (x > x0) t = pc + x * p.m;
                else {
                    // the break lies outside the eave: this plane is there from the start
                    ph.length = 0;
                    idx.length = 0;
                }
            }
            ph.push({t, s: 1 / q.m});
            idx.push(j);
        }
        phases.push(ph);
        planeOf.push(idx);
    }
    const stop = spec.stop + th;
    const starts = phases.flatMap(p => p.map(q => q.t));
    const t0 = Math.min(Number.isFinite(stop) ? stop : 0, 0, ...starts);
    const sk = solveSkeleton(outline, phases, t0, stop);

    const groups = new Map<string, SolvedFace>();
    for (const piece of sk.pieces) {
        const plan = spec.plans[piece.edge]!;
        const j = planeOf[piece.edge]![piece.phase]!;
        const key = `${piece.edge}:${j}`;
        let f = groups.get(key);
        if (!f) {
            const q = plan.planes[j]!;
            f = {
                edge: plan.edge, part: j > plan.main || plan.type === 'halfhip' ? 'upper' : j < plan.main ? 'foot' : 'main', m: q.m, d: plan.d, n: plan.n,
                plane: {a: q.m * plan.n.x, b: q.m * plan.n.y, c: base + q.c + lift(q.m) - q.m * plan.cl},
                ...(j < plan.main ? {tier: j} : {}), regions: [], pieces: [],
            };
            groups.set(key, f);
        }
        f.pieces.push(piece.polygon);
    }
    const faces = [...groups.values()];
    for (const fl of sk.flats) {
        faces.push({
            edge: -1, part: 'flat', m: 0, d: {x: 1, y: 0}, n: {x: 0, y: 1}, plane: {a: 0, b: 0, c: base + fl.t},
            regions: [], pieces: convexPieces(fl.polygon),
        });
    }
    for (const f of faces) f.regions = dissolve(f.pieces);
    return {faces: faces.filter(f => f.regions.length), outline, outlineEdges: spec.plans.map(p => p.edge)};
}

/** Cut any simple polygon into convex pieces (positive orientation): itself when it is convex, else triangles. */
export function convexPieces(poly: readonly Pt[]): Pt[][] {
    const pts = signedArea(poly) < 0 ? poly.toReversed() : [...poly];
    const cr = (a: Pt, b: Pt, c: Pt): number => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (pts.every((p, i) => cr(pts[(i - 1 + pts.length) % pts.length]!, p, pts[(i + 1) % pts.length]!) >= -1e-12)) return [pts];
    const tris = earcut(pts.flatMap(p => [p.x, p.y]));
    const out: Pt[][] = [];
    for (let i = 0; i < tris.length; i += 3) {
        const t = [pts[tris[i]!]!, pts[tris[i + 1]!]!, pts[tris[i + 2]!]!];
        const a = signedArea(t);
        if (Math.abs(a) > 1e-12) out.push(a < 0 ? t.toReversed() : t);
    }
    return out;
}

const solved = new WeakMap<Roof, Map<string, SolvedRoof>>();

/** One roof alone, solved; cached per roof object (the document's entities never change in place). */
export function solveRoof(roof: Roof, levelElevation: number, variant: RoofVariant = 'faces'): SolvedRoof {
    let per = solved.get(roof);
    if (!per) solved.set(roof, (per = new Map()));
    const key = `${variant}:${levelElevation}`;
    let r = per.get(key);
    if (!r) {
        let spec = buildSpec(roof, null);
        if (!spec.flat && spec.plans.some(p => p.type === 'halfhip')) {
            // how high the gable would be tells where its hip begins
            const phases = spec.plans.map(p => p.planes.flatMap((q, j) => (j ? breakPhase(p.planes[j - 1]!, q) : [{t: q.c, s: 1 / q.m}])));
            spec = buildSpec(roof, solveSkeleton(spec.poly, phases, 0, spec.stop).vanish);
        }
        r = solveSpec(spec, roof, levelElevation + roof.eave, variant);
        // only where the front leaves something over, so that a roof that came out right stays as it is to the last digit
        if (!spec.flat && lowEdges(roof).length && (r.faces.some(f => f.edge < 0) || (variant !== 'faces' && solveRoof(roof, levelElevation).sheet))) r = solveSpec(spec, roof, levelElevation + roof.eave, variant, true);
        per.set(key, r);
    }
    return r;
}
function breakPhase(p: {c: number; m: number}, q: {c: number; m: number}): SkPhase[] {
    const x = (q.c - p.c) / (p.m - q.m);
    return x > 0 ? [{t: p.c + x * p.m, s: 1 / q.m}] : [];
}

/**
 * From where to where along an edge its slope goes: as long as the edge is. A lean-to roof with a notch or a step in its eave goes on beside it as the
 * same plane, and a dormer may sit there as well: over the notch, more often than not.
 */
export function slopeSpan(roof: Roof, edge: number): {from: number; to: number} {
    const fp = roof.footprint, a = fp[edge], l = a ? edgeLength(fp, edge) : 0;
    if (!a || l < 1e-6 || !lowEdges(roof).includes(edge)) return {from: 0, to: l};
    const b = fp[(edge + 1) % fp.length]!, along = fp.map(p => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l);
    return {from: Math.min(0, ...along.filter(u => u < -1e-4)), to: Math.max(l, ...along.filter(u => u > l + 1e-4))};
}
/** The middle of something of this width on the slope over an edge, pushed along until it has room. */
export function onSpan(roof: Roof, edge: number, along: number, width: number, rim = 0): number {
    const {from, to} = slopeSpan(roof, edge);
    return Math.min(Math.max(along, from + width / 2 + rim), Math.max(from + width / 2, to - width / 2 - rim));
}

/** The faces of one roof (hips, valleys, ridges solved), underside, absolute elevations. */
export function roofFaces(roof: Roof, levelElevation: number): RoofFace[] {
    const out: RoofFace[] = [];
    for (const f of solveRoof(roof, levelElevation).faces) {
        for (const r of f.regions) out.push({roofId: roof.id, edge: f.edge, part: f.part, polygon: r.outer, plane: f.plane});
    }
    return out;
}

// ───────────────────────── several roofs ─────────────────────────

interface Box { x0: number; y0: number; x1: number; y1: number }
function boxOf(poly: readonly Pt[]): Box {
    const b = {x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity};
    for (const p of poly) {
        if (p.x < b.x0) b.x0 = p.x;
        if (p.y < b.y0) b.y0 = p.y;
        if (p.x > b.x1) b.x1 = p.x;
        if (p.y > b.y1) b.y1 = p.y;
    }
    return b;
}
const apart = (a: Box, b: Box): boolean => a.x1 <= b.x0 + 1e-9 || b.x1 <= a.x0 + 1e-9 || a.y1 <= b.y0 + 1e-9 || b.y1 <= a.y0 + 1e-9;

export interface SheetFace<T> { plane: Plane; pieces: Pt[][]; tag: T }
export interface Cutter { poly: Pt[]; plane: Plane; box: Box; /** a hole in this roof only, not in the one that lies under it */ only?: Id }
/**
 * A surface that is a function of the place: faces to be shown and the pieces that hide what is below them.
 * `rim` is what of the surface lies outside its own house (the overhang): two rims cut each other only where their
 * planes cross (the valley in the inner corner between two eaves); an eave that merely hangs over a lower one leaves it alone.
 */
export interface Sheet<T> { faces: SheetFace<T>[]; cutters: Cutter[]; roof?: Id; rim?: (Cutter & {/** the roofs it cut */ used?: Set<Id>})[] }

export const cutter = (poly: Pt[], plane: Plane): Cutter => ({poly, plane, box: boxOf(poly)});

/**
 * Of each sheet's faces, what is not below another sheet's cutters. Where two are exactly equal the earlier sheet
 * stays. The result per face is melted back into outlines.
 */
export function upperEnvelope<T>(sheets: readonly Sheet<T>[]): {tag: T; plane: Plane; sheet: number; regions: Region[]}[] {
    const out: {tag: T; plane: Plane; sheet: number; regions: Region[]}[] = [];
    sheets.forEach((sheet, si) => {
        for (const face of sheet.faces) {
            let frags = face.pieces;
            let cut = false;
            sheets.forEach((other, oi) => {
                if (oi === si || !frags.length) return;
                for (const c of other.cutters) {
                    if (c.only && c.only !== sheet.roof) continue;
                    const da = c.plane.a - face.plane.a, db = c.plane.b - face.plane.b, dc = c.plane.c - face.plane.c;
                    const same = Math.abs(da) < 1e-9 && Math.abs(db) < 1e-9 && Math.abs(dc) < 1e-7;
                    if (same && oi > si) continue;
                    let next: Pt[][] | null = null;
                    for (let i = 0; i < frags.length; i++) {
                        const f = frags[i]!;
                        let lose: Pt[] | null = null;
                        if (!apart(boxOf(f), c.box)) {
                            lose = intersectConvex(f, c.poly);
                            // the other one is higher where da·x + db·y + dc > 0
                            if (lose && !same) lose = splitConvex(lose, da, db, -dc)[0];
                        }
                        if (!lose) {
                            next?.push(f);
                            continue;
                        }
                        next ??= frags.slice(0, i);
                        next.push(...cutConvex(f, lose).outside);
                        cut = true;
                    }
                    if (next) frags = next;
                }
            });
            const mine = (sheet.rim ?? []).filter(r => Math.abs(r.plane.a - face.plane.a) < 1e-9 && Math.abs(r.plane.b - face.plane.b) < 1e-9 && Math.abs(r.plane.c - face.plane.c) < 1e-7);
            if (mine.length) {
                sheets.forEach((other, oi) => {
                    if (oi === si) return;
                    for (const c of other.rim ?? []) {
                        const da = c.plane.a - face.plane.a, db = c.plane.b - face.plane.b, dc = c.plane.c - face.plane.c;
                        for (const r of mine) {
                            if (apart(r.box, c.box)) continue;
                            const zone = intersectConvex(r.poly, c.poly);
                            if (!zone) continue;
                            const [higher, lower] = splitConvex(zone, da, db, -dc, 1e-7);
                            if (!higher || !lower) continue;
                            if (sheet.roof) (c.used ??= new Set()).add(sheet.roof);
                            frags = frags.flatMap(f => (apart(boxOf(f), boxOf(higher)) || !intersectConvex(f, higher) ? [f] : cutConvex(f, higher).outside));
                            cut = true;
                        }
                    }
                });
            }
            const regions = cut ? dissolve(frags) : dissolve(face.pieces);
            if (regions.length) out.push({tag: face.tag, plane: face.plane, sheet: si, regions});
        }
    });
    return out;
}

// ───────────────────────── dormers and roof windows ─────────────────────────

/** Where a dormer or a roof window sits on its roof: the footprint edge it belongs to and the plane rising from it. */
export interface EdgeFrame {
    /** start of the footprint edge, its direction and the inward normal */
    a: Pt;
    d: Pt;
    n: Pt;
    /** the UNDERSIDE of the plane that rises from the edge */
    plane: Plane;
    /** its rise per metre inwards (tan of the pitch) */
    m: number;
    /** how far inwards that face reaches at most */
    reach: number;
}
export function edgeFrame(roof: Roof, edge: number, levelElevation: number): EdgeFrame | null {
    const fp = roof.footprint, n = fp.length;
    const a = fp[edge], b = fp[(edge + 1) % n];
    if (!a || !b) return null;
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    if (l < 1e-6) return null;
    const d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    const nn = signedArea(fp) >= 0 ? {x: -d.y, y: d.x} : {x: d.y, y: -d.x};
    const faces = solveRoof(roof, levelElevation).faces.filter(f => f.edge === edge);
    const face = faces.find(f => f.part === 'main') ?? faces[0];
    if (!face || face.m <= 0) return null;
    let reach = 0;
    for (const f of faces) for (const piece of f.pieces) for (const p of piece) reach = Math.max(reach, (p.x - a.x) * nn.x + (p.y - a.y) * nn.y);
    return {a, d, n: nn, plane: face.plane, m: face.m, reach};
}

export interface DormerFrame extends EdgeFrame {
    /** the front wall's outside face from left to right as seen from outside … */
    f0: Pt;
    f1: Pt;
    /** … and how far the dormer runs back into the roof from there */
    depth: number;
    /** the small roof of its own, solved like any other */
    roof: Roof;
    /** the lowest eave (above the level's floor) at which the front wall still stands out of the tiles */
    minEave: number;
    /** the dormer's own eave is lower than that: it is built with `minEave`, and the editor should say so */
    low: boolean;
    /** by how much its roof, as it was given, would stand above the ridge; it is built lower then, so that it ends there. 0: it fits */
    over: number;
    /** of a cut: from where to where it goes, horizontally in from the footprint edge; `f0` and `f1` are then the wall at its back */
    cut?: {x0: number; x1: number};
}

/** Thickness of a dormer's front wall and cheeks. */
export const DORMER_WALL = 0.14;
/** How far a dormer's front wall has to stand out of the tiles at least. */
export const DORMER_MIN_FRONT = 0.3;
/** As much of the slope stays in front of a cut: over the outer wall, and the wall of the cut behind that. */
export const CUT_FRONT = 0.55;
export const CUT_DEPTH = 1.8;
const CUT_LEAST = 0.6;
/** A dormer with a door in its front: it stands on the floor, and the roof before it gives way. */
export const hasDoor = (d: Dormer): boolean => d.kind !== 'cut' && dormerWindows(d).some(w => w.door);

/** A rectangle out of the slope: no roof of its own, `roof` is only its outline and, as `eave`, the slope's underside over the wall at its back. */
function cutFrame(dormer: Dormer, owner: Roof, ef: EdgeFrame, levelElevation: number): DormerFrame | null {
    const most = ef.reach - 0.15, x0 = Math.max(CUT_FRONT, Math.min(dormer.setback, most - CUT_LEAST)), x1 = Math.min(most, x0 + Math.max(CUT_LEAST, dormer.depth ?? CUT_DEPTH)), w = dormer.width;
    if (x1 - x0 < CUT_LEAST - 1e-6) return null;
    const at = (u: number, x: number): Pt => ({x: ef.a.x + ef.d.x * u + ef.n.x * x, y: ef.a.y + ef.d.y * u + ef.n.y * x}), u0 = dormer.along - w / 2, u1 = u0 + w;
    const f0 = at(u0, x1), f1 = at(u1, x1), gable: RoofEdge = {type: 'gable', pitch: 0};
    const roof: Roof = {
        id: owner.id, levelId: owner.levelId, footprint: [at(u0, x0), at(u1, x0), f1, f0], edges: [gable, gable, gable, gable], eave: planeAt(ef.plane, f0) - levelElevation,
        thickness: owner.thickness, overhang: 0, overhangGable: 0, covering: owner.covering, gutters: false, ...(owner.lining ? {lining: owner.lining} : {}),
    };
    return {...ef, f0, f1, depth: DORMER_WALL, roof, minEave: 0, low: false, over: 0, cut: {x0, x1}};
}
const dormerFrames = new WeakMap<Dormer, {owner: Roof; elevation: number; frame: DormerFrame | null}>();

/** A dormer is a small roof of its own that is merged with the big one: the higher one wins, which cuts the hole. */
export function dormerFrame(dormer: Dormer, owner: Roof, levelElevation: number): DormerFrame | null {
    const hit = dormerFrames.get(dormer);
    if (hit && hit.owner === owner && hit.elevation === levelElevation) return hit.frame;
    let frame: DormerFrame | null = null;
    const ef = edgeFrame(owner, dormer.edge, levelElevation);
    if (ef && dormer.kind === 'cut') frame = dormer.width > 0.3 ? cutFrame(dormer, owner, ef, levelElevation) : null;
    else if (ef && dormer.width > 0.05) {
        // never so far up that nothing of it would fit below the ridge
        const thick = owner.thickness * Math.sqrt(1 + ef.m * ef.m);
        const w = dormer.width, set = Math.max(0, Math.min(dormer.setback, ef.reach - (thick + DORMER_MIN_FRONT + 0.1) / ef.m));
        const at = (u: number, x: number): Pt => ({x: ef.a.x + ef.d.x * u + ef.n.x * x, y: ef.a.y + ef.d.y * u + ef.n.y * x});
        const f0 = at(dormer.along - w / 2, set), f1 = at(dormer.along + w / 2, set);
        const zFront = planeAt(ef.plane, f0);
        // an eave below the tiles would leave a bump in the roof instead of a dormer: it is built at the lowest sensible height
        const minEave = zFront - levelElevation + thick + DORMER_MIN_FRONT;
        const low = dormer.eave < minEave - 1e-6, upright = dormer.kind === 'gable' || dormer.kind === 'hip';
        let eave = low ? minEave : dormer.eave, md = Math.tan(Math.min(80, Math.max(0, dormer.pitch)) * DEG);
        // … and one that is higher than the ridge would stand out on the other side: it is built as high as the ridge allows
        const room = ef.reach - set, ridge = zFront - levelElevation + ef.m * room, run = upright ? w / 2 : dormer.kind === 'shed' ? room : 0;
        // a flatter foot takes something off the height of its own ridge
        const overhang = Math.max(0, dormer.overhang ?? 0.12), fascia = dormer.fasciaColor ?? owner.fasciaColor;
        const foot = dormer.foot && upright ? {...dormer.foot, width: Math.min(dormer.foot.width, w * 0.4)} : undefined;
        const less = (m: number): number => -footPlanes(foot, Math.max(m, Math.tan(MIN_PITCH * DEG)), overhang).at(-1)!.c;
        const over = Math.max(0, eave + run * md - less(md) - ridge);
        if (over > 1e-6) {
            // a lean-to gets flatter first, everything else lower
            if (dormer.kind === 'shed') md = Math.max(Math.tan(MIN_PITCH * DEG), (ridge - eave) / run);
            eave = Math.max(minEave, Math.min(eave, ridge - run * md + less(md)));
            if (upright) md = Math.min(md, Math.max(0, ridge - eave) / run);
        }
        const eaveAbs = levelElevation + eave;
        // how far back until the big roof has climbed over the small one
        let depth: number;
        if (upright) depth = (eaveAbs + (w / 2) * md - less(md) - zFront) / ef.m;
        else if (dormer.kind === 'flat') depth = (eaveAbs - zFront) / ef.m;
        else depth = ef.m > md + 0.02 ? (eaveAbs - zFront) / (ef.m - md) : Infinity;
        depth = Math.max(0.3, Math.min(depth + 0.6, ef.reach - set));
        const p = Math.max(MIN_PITCH, Math.min(dormer.pitch, Math.atan(md) / DEG));
        const slope: RoofEdge = {type: 'slope', pitch: p}, gable: RoofEdge = {type: 'gable', pitch: p};
        const edges = dormer.kind === 'gable' ? [gable, slope, gable, slope] : dormer.kind === 'hip' ? [slope, slope, gable, slope]
            : dormer.kind === 'shed' ? [slope, gable, gable, gable] : [slope, slope, slope, slope];
        const roof: Roof = {
            id: owner.id, levelId: owner.levelId, footprint: [f0, f1, at(dormer.along + w / 2, set + depth), at(dormer.along - w / 2, set + depth)],
            edges, eave, thickness: Math.min(owner.thickness, 0.16), overhang, overhangGable: Math.max(0, dormer.overhangGable ?? 0.15),
            covering: dormer.covering ?? owner.covering, gutters: false, ...(foot ? {foot} : {}),
            ...(dormer.kind === 'flat' ? {flatTop: 0} : {}), ...(owner.lining ? {lining: owner.lining} : {}), ...(fascia ? {fasciaColor: fascia} : {}),
        };
        frame = {...ef, f0, f1, depth, roof, minEave, low, over: over > 1e-3 ? over : 0};
    }
    dormerFrames.set(dormer, {owner, elevation: levelElevation, frame});
    return frame;
}

/** How far up its slope a dormer can go, keeping its height above the tiles, before its roof would pass the ridge. */
export function dormerLimit(d: Pick<Dormer, 'kind' | 'width' | 'eave' | 'pitch' | 'setback' | 'edge' | 'depth'>, owner: Roof): number {
    const ef = edgeFrame(owner, d.edge, 0);
    if (!ef) return Infinity;
    if (d.kind === 'cut') return Math.max(CUT_FRONT, ef.reach - 0.15 - (d.depth ?? CUT_DEPTH));
    const md = Math.tan(Math.min(80, Math.max(0, d.pitch)) * DEG), h = d.eave - planeAt(ef.plane, ef.a) - d.setback * ef.m;
    const need = d.kind === 'shed' ? (ef.m > md ? h / (ef.m - md) : Infinity) : (h + (d.kind === 'flat' ? 0 : d.width / 2 * md)) / ef.m;
    return Math.max(0, ef.reach - need);
}

export interface WindowFrame extends EdgeFrame {
    window: RoofWindow;
    /** on the plan: lower left, lower right, upper right, upper left as seen from outside looking up the slope */
    rect: Pt[];
    /** the same corners where the opening comes out of the slope on the inside */
    inner: Pt[];
    /** its slope ends lower (or higher) than its sill asks for, e.g. after the pitch changed: it is built at the nearest place that is on the slope */
    moved: boolean;
}
/**
 * The sill is where the opening begins in the room: square through the slope it meets the inside further up than the window lies in the
 * tiles, plumb straight below it.
 */
export function roofWindowFrame(win: RoofWindow, owner: Roof, levelElevation: number): WindowFrame | null {
    const ef = edgeFrame(owner, win.edge, levelElevation);
    if (!ef || win.width <= 0.05 || win.height <= 0.05) return null;
    const deep = win.height / Math.sqrt(1 + ef.m * ef.m), wish = (levelElevation + win.sill - planeAt(ef.plane, ef.a)) / ef.m;
    const slope = Math.sqrt(1 + ef.m * ef.m), up = win.reveal === 'square' ? squareShift(owner.thickness, ef.m) : 0;
    const x0 = Math.max(0, Math.min(ef.reach - deep - up, wish - up)), x1 = x0 + deep;
    // level inwards from its upper edge until it meets the inside
    const head = win.reveal === 'flared' ? Math.min(ef.reach, x1 + (owner.thickness * slope) / ef.m) : x1 + up;
    const at = (u: number, x: number): Pt => ({x: ef.a.x + ef.d.x * u + ef.n.x * x, y: ef.a.y + ef.d.y * u + ef.n.y * x});
    const u0 = win.along - win.width / 2, u1 = win.along + win.width / 2;
    return {...ef, window: win, rect: [at(u0, x0), at(u1, x0), at(u1, x1), at(u0, x1)], inner: [at(u0, x0 + up), at(u1, x0 + up), at(u1, head), at(u0, head)], moved: Math.abs(x0 + up - wish) > 1e-3};
}
/** How much further in an opening meets the inside of a slope that goes square through it. */
export const squareShift = (thickness: number, m: number): number => (thickness * m) / Math.sqrt(1 + m * m);

/** The usual pitch of a dormer's own roof. A lean-to roof only meets the slope behind it when it is flatter. */
export const dormerPitch = (kind: Dormer['kind'], slope: number): number =>
    (kind === 'cut' ? 0 : kind === 'flat' ? 3 : kind === 'shed' ? Math.min(15, Math.max(3, slope - 15)) : 38);

/**
 * A new dormer on the plane of an edge, sized so that it is a real one: its front wall stands clear above the tiles
 * and it stays below the ridge. `along` is clamped to the edge. Null when no plane rises from that edge.
 */
export function dormerDefaults(roof: Roof, edge: number, along: number, kind: Dormer['kind'] = 'gable'): Omit<Dormer, 'id'> | null {
    const ef = edgeFrame(roof, edge, 0);
    if (!ef) return null;
    const a = roof.footprint[edge]!, span = slopeSpan(roof, edge), length = span.to - span.from;
    const width = Math.min(kind === 'shed' || kind === 'flat' ? 2.4 : 1.6, Math.max(0.8, length - 1));
    const setback = Math.max(0, Math.min(0.3, ef.reach - 1.2));
    const pos = onSpan(roof, edge, along, width, 0.4);
    // the tiles at the front wall, and what is left below the ridge
    const front = planeAt(ef.plane, a) + setback * ef.m + roof.thickness * Math.sqrt(1 + ef.m * ef.m);
    const ridge = planeAt(ef.plane, a) + ef.reach * ef.m;
    const mainPitch = Math.atan(ef.m) / DEG;
    const pitch = kind === 'flat' ? 0 : kind === 'shed' ? Math.round(Math.max(6, Math.min(18, mainPitch - 22))) : Math.round(Math.min(40, Math.max(25, mainPitch)));
    const rise = kind === 'gable' || kind === 'hip' ? (width / 2) * Math.tan(pitch * DEG) : 0.2;
    const eave = Math.round(Math.max(front + 0.45, Math.min(Math.max(2.4, front + 1.15), ridge - rise - 0.3)) * 100) / 100;
    const height = Math.round(Math.max(0.3, Math.min(1.2, eave - front - 0.15)) * 100) / 100;
    return {roofId: roof.id, edge, along: Math.round(pos * 1e4) / 1e4, setback, width, eave, kind, pitch, window: {width: Math.round((width - 0.5) * 100) / 100, height, sashes: width > 2 ? 2 : 1}};
}

/** A new roof window on the plane of an edge: a usual size at a usual height, kept on the slope. */
export function roofWindowDefaults(roof: Roof, edge: number, along: number): Omit<RoofWindow, 'id'> | null {
    const ef = edgeFrame(roof, edge, 0);
    if (!ef) return null;
    const a = roof.footprint[edge]!, span = slopeSpan(roof, edge), length = span.to - span.from;
    const cos = 1 / Math.sqrt(1 + ef.m * ef.m);
    const low = planeAt(ef.plane, a), high = low + ef.reach * ef.m;
    const width = Math.min(0.78, Math.max(0.4, length - 0.6));
    // lower edge about 1 m above the floor, never nearer than 30 cm (in the slope) to eave or ridge
    const sill = Math.round(Math.max(low + 0.3 * ef.m * cos, Math.min(1.0, high - 0.9)) * 100) / 100;
    const height = Math.round(Math.max(0.4, Math.min(1.4, (high - sill) / (ef.m * cos) - 0.3)) * 100) / 100;
    const pos = onSpan(roof, edge, along, width, 0.3);
    return {roofId: roof.id, edge, along: Math.round(pos * 1e4) / 1e4, sill, width, height, reveal: 'square'};
}

const crossCache = new WeakMap<Roof, Map<number, {edge: number; front: Pt[]; roof: Roof}[]>>();

/**
 * A gable edge between two slope edges in one line would do nothing by itself (it has no plane and its neighbours
 * simply go on over it). What is meant is a cross gable (Zwerchgiebel): a small roof over that stretch whose ridge
 * runs square to the eave into the big roof. It is merged like a dormer, so the wall below rises to it.
 */
export function crossGables(roof: Roof, levelElevation: number): {edge: number; front: Pt[]; roof: Roof}[] {
    let per = crossCache.get(roof);
    if (!per) crossCache.set(roof, (per = new Map()));
    const hit = per.get(levelElevation);
    if (hit) return hit;
    const out: {edge: number; front: Pt[]; roof: Roof}[] = [];
    const fp = roof.footprint, n = fp.length;
    const dir = (i: number): Pt => {
        const a = fp[(i + n) % n]!, b = fp[(i + 1 + n) % n]!, l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        return {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
    };
    const inLine = (i: number, j: number): boolean => Math.abs(dir(i).x * dir(j).y - dir(i).y * dir(j).x) < 1e-6 && dir(i).x * dir(j).x + dir(i).y * dir(j).y > 0;
    const flat = roof.flatTop !== undefined && roof.flatTop <= 1e-6;
    for (let i = 0; i < n && n >= 5 && !flat; i++) {
        const prev = (i - 1 + n) % n, next = (i + 1) % n;
        if (roof.edges[i]?.type !== 'gable' || roof.edges[prev]?.type !== 'slope' || roof.edges[next]?.type !== 'slope' || !inLine(prev, i) || !inLine(i, next)) continue;
        const ef = edgeFrame(roof, prev, levelElevation);
        const a = fp[i]!, b = fp[next]!, w = Math.hypot(b.x - a.x, b.y - a.y);
        if (!ef || w < 0.3) continue;
        // as steep as the roof it stands in; back until the big roof has climbed over its ridge
        const depth = Math.max(0.3, Math.min(w / 2 + 0.8, ef.reach));
        const back = (p: Pt, x: number): Pt => ({x: p.x + ef.n.x * x, y: p.y + ef.n.y * x});
        const pitch = roof.edges[prev]!.pitch, reach = Math.max(roof.overhang, roof.overhangGable) + 0.25;
        const slope: RoofEdge = {type: 'slope', pitch}, gable: RoofEdge = {type: 'gable', pitch};
        const {mansard: _m, flatTop: _f, ...rest} = roof;
        out.push({
            edge: i, front: [back(a, -reach), back(b, -reach), b, a],
            roof: {...rest, footprint: [a, b, back(b, depth), back(a, depth)], edges: [gable, slope, gable, slope], overhang: Math.min(0.15, roof.overhang), overhangGable: Math.max(roof.overhang, roof.overhangGable), gutters: false},
        });
    }
    per.set(levelElevation, out);
    return out;
}

// ───────────────────────── the whole house's roofs ─────────────────────────

/** A roof or the small roof of a dormer. */
export interface RoofBody {
    /** what is solved: the roof itself or a dormer's stand-in */
    roof: Roof;
    /** the roof of the document it belongs to */
    owner: Roof;
    dormer?: Dormer;
    frame?: DormerFrame;
    /** a gable in the middle of an eave: the cross gable over that edge of the owner, and the strip in front of it */
    cross?: {edge: number; front: Pt[]};
    level: Level;
    /** a drive or ramp (geom/ground-roofs.ts): it covers nothing, and no real roof cuts it or is cut by it */
    ground: boolean;
    /** of a dormer one steps out of, and of a cut: the floor behind its door, and what one steps on before it (geom/door-steps.ts) */
    step?: Step;
}
export interface SurfaceFace { body: RoofBody; face: SolvedFace; regions: Region[] }
export interface RoofSurfaces {
    bodies: RoofBody[];
    /** what is seen from above and from below after all roofs have cut each other */
    top: SurfaceFace[];
    under: SurfaceFace[];
    /** per body: its upper surface over its own footprint, which hides what lies below it */
    hides: Cutter[][];
    windows: {frame: WindowFrame; body: RoofBody}[];
}

interface Derived { levels: HomeDoc['levels']; dormers: HomeDoc['dormers']; windows: HomeDoc['roofWindows']; ground: string; steps: string; bodies?: RoofBody[]; cuts?: RoofBody[]; surfaces?: RoofSurfaces; covers: Map<Id, RoofCover> }
const derived = new WeakMap<HomeDoc['roofs'], Derived>();
function derivedOf(doc: HomeDoc): Derived {
    // which of them are ground depends on the walls too, but only a change of the answer matters
    const ground = [...groundRoofs(doc)].join();
    const found = doorSteps(doc), steps = found.size ? JSON.stringify([...found]) : '';
    let d = derived.get(doc.roofs);
    if (!d || d.ground !== ground || d.steps !== steps || d.levels !== doc.levels || d.dormers !== doc.dormers || d.windows !== doc.roofWindows) {
        d = {levels: doc.levels, dormers: doc.dormers, windows: doc.roofWindows, ground, steps, covers: new Map()};
        derived.set(doc.roofs, d);
    }
    return d;
}

export function roofBodies(doc: HomeDoc): RoofBody[] {
    const d = derivedOf(doc);
    if (d.bodies) return d.bodies;
    const bodies: RoofBody[] = [], ground = groundRoofs(doc);
    for (const roof of Object.values(doc.roofs)) {
        const level = doc.levels.find(l => l.id === roof.levelId);
        if (level && roof.footprint.length >= 3) bodies.push({roof, owner: roof, level, ground: ground.has(roof.id)});
    }
    for (const dormer of Object.values(doc.dormers)) {
        const owner = doc.roofs[dormer.roofId], level = owner && doc.levels.find(l => l.id === owner.levelId);
        const frame = owner && level ? dormerFrame(dormer, owner, level.elevation) : null;
        const step = doorSteps(doc).get(dormer.id);
        if (owner && level && frame && !frame.cut) bodies.push({roof: frame.roof, owner, dormer, frame, level, ground: false, ...(step ? {step} : {})});
    }
    for (const body of bodies.filter(b => !b.dormer)) {
        for (const cross of crossGables(body.owner, body.level.elevation)) bodies.push({roof: cross.roof, owner: body.owner, cross, level: body.level, ground: body.ground});
    }
    return (d.bodies = bodies);
}

/** The cuts in the slopes: nothing of a roof, so they are in no list of roofs that are merged. */
export function cutBodies(doc: HomeDoc): RoofBody[] {
    const d = derivedOf(doc);
    return (d.cuts ??= Object.values(doc.dormers).flatMap((dormer): RoofBody[] => {
        const owner = dormer.kind === 'cut' ? doc.roofs[dormer.roofId] : undefined, level = owner && doc.levels.find(l => l.id === owner.levelId);
        const frame = owner && level ? dormerFrame(dormer, owner, level.elevation) : null, step = doorSteps(doc).get(dormer.id);
        return owner && level && frame && step ? [{roof: frame.roof, owner, dormer, frame, level, ground: false, step}] : [];
    }));
}
/** A dormer or a cut as it is built. */
export const dormerBody = (doc: HomeDoc, id: Id): RoofBody | undefined => (doc.dormers[id]?.kind === 'cut' ? cutBodies(doc) : roofBodies(doc)).find(b => b.dormer?.id === id);

/** A rectangle on the plan in a dormer's own measures: along its front from `f0`, and from there into the roof. */
export const inFront = (fr: DormerFrame, u0: number, u1: number, x0: number, x1: number): Pt[] =>
    ([[u0, x0], [u1, x0], [u1, x1], [u0, x1]] as const).map(([u, x]) => ({x: fr.f0.x + fr.d.x * u + fr.n.x * x, y: fr.f0.y + fr.d.y * u + fr.n.y * x}));
/** how far the front of a dormer stands behind the edge of the footprint */
export const behindEdge = (fr: DormerFrame): number => (fr.f0.x - fr.a.x) * fr.n.x + (fr.f0.y - fr.a.y) * fr.n.y;
/** a hair under the floor: the floor itself goes on there */
export const UNDER_FLOOR = 0.003;
/** What is open to the sky at a dormer one steps out of (before its front) and in a cut. `walls`: with the walls around it, which the room gives up too. */
export function openPlace(body: RoofBody, walls = false): Pt[] {
    const fr = body.frame!, w = body.dormer!.width, t = walls ? DORMER_WALL : 0;
    if (fr.cut) return inFront(fr, -t, w + t, fr.cut.x0 - fr.cut.x1 - t, t);
    return inFront(fr, -t, w + t, -behindEdge(fr) - 0.05, DORMER_WALL);
}
const openCache = new WeakMap<RoofBody, Pt[]>();
/** What the rooms of a storey lose to cuts in the roof and to the ways out of dormers; `walls`: with the walls around them, which stand on the floor. */
export function openPlaces(doc: HomeDoc, levelId: Id, walls = true): Pt[][] {
    if (!doorSteps(doc).size) return [];
    return [...roofBodies(doc), ...cutBodies(doc)].filter(b => b.step?.levelId === levelId && !b.dormer!.hidden && !b.owner.hidden).map(b => {
        if (!walls) return openPlace(b);
        let p = openCache.get(b);
        if (!p) openCache.set(b, (p = openPlace(b, true)));
        return p;
    });
}

const HOLE: Plane = {a: 0, b: 0, c: 1e9};

/** All roofs and dormers of the house, cut against each other: the upper surfaces and the undersides. */
export function roofSurfaces(doc: HomeDoc): RoofSurfaces {
    const d = derivedOf(doc);
    if (d.surfaces) return d.surfaces;
    const bodies = roofBodies(doc);
    const windows: RoofSurfaces['windows'] = [];
    for (const win of Object.values(doc.roofWindows)) {
        const body = bodies.find(b => !b.dormer && b.owner.id === win.roofId);
        const frame = body && !win.hidden ? roofWindowFrame(win, body.owner, body.level.elevation) : null;
        if (body && frame) windows.push({frame, body});
    }
    const cuts = cutBodies(doc).filter(b => !b.dormer!.hidden);
    const holes = (of: 'rect' | 'inner'): Sheet<SurfaceFace> => ({faces: [], cutters: windows.map(w => positive([...w.frame[of]])).map(p => cutter(p, HOLE)).concat(cuts.map(b => ({...cutter(positive(openPlace(b, of === 'inner')), HOLE), only: b.owner.id})))});
    const hides: Cutter[][] = [];
    const tops: Sheet<SurfaceFace>[] = [], unders: Sheet<SurfaceFace>[] = [];
    for (const body of bodies) {
        const base = body.level.elevation;
        const top = solveRoof(body.roof, base, 'top'), under = solveRoof(body.roof, base, 'under'), inner = solveRoof(body.roof, base, 'faces');
        const own = convexPieces(cleanFootprint(body.roof).poly);
        const hide: Cutter[] = [];
        for (const f of top.faces) {
            for (const piece of f.pieces) {
                for (const q of own) {
                    const x = intersectConvex(piece, q);
                    if (x) hide.push(cutter(x, f.plane));
                }
            }
        }
        // in front of a cross gable the big roof's eave is interrupted
        // … and before a dormer one steps out of
        const way = body.step && body.frame && !body.dormer!.hidden ? inFront(body.frame, 0, body.dormer!.width, -behindEdge(body.frame) - Math.max(body.owner.overhang, body.owner.overhangGable) - 0.25, 0) : null;
        const front = body.cross ? [cutter(positive(body.cross.front), HOLE)] : way ? [{...cutter(positive(way), HOLE), only: body.owner.id}] : [];
        hide.push(...front);
        hides.push(hide);
        const rimOf = (solved: SolvedRoof): Cutter[] => solved.faces.flatMap(f => f.pieces.flatMap(piece => {
            let rest = [piece];
            for (const q of own) rest = rest.flatMap(x => cutConvex(x, q).outside);
            return rest.map(x => cutter(x, f.plane));
        }));
        tops.push({roof: body.owner.id, faces: top.faces.map(face => ({plane: face.plane, pieces: face.pieces, tag: {body, face, regions: []}})), cutters: hide, rim: rimOf(top)});
        unders.push({
            roof: body.owner.id,
            faces: under.faces.map(face => ({plane: face.plane, pieces: face.pieces, tag: {body, face, regions: []}})),
            cutters: [...inner.faces.flatMap(f => f.pieces.map(p => cutter(p, f.plane))), ...front],
            rim: rimOf(under),
        });
    }
    const run = (sheets: Sheet<SurfaceFace>[], of: 'rect' | 'inner'): SurfaceFace[] => upperEnvelope([...sheets, holes(of)]).map(r => ({...r.tag, regions: r.regions}));
    const both = (sheets: Sheet<SurfaceFace>[], of: 'rect' | 'inner'): SurfaceFace[] => [false, true].flatMap(g => run(sheets.filter((_, i) => bodies[i]!.ground === g), of));
    const top = both(tops, 'rect'), under = both(unders, 'inner');
    // an overhang that cut another one also hides that one's boards and gutter below it; a third one, that it only hangs over, keeps them
    tops.forEach((sheet, i) => hides[i]!.push(...(sheet.rim ?? []).flatMap(r => [...r.used ?? []].map(only => ({...r, only})))));
    return (d.surfaces = {bodies, top, under, hides, windows});
}

/** The merged roofs that cover a level: its own ones and those of the levels below that reach up over it. */
export function roofCover(doc: HomeDoc, levelId: Id): RoofCover {
    const d = derivedOf(doc);
    let cover = d.covers.get(levelId);
    if (!cover) d.covers.set(levelId, (cover = makeCover(doc, levelId)));
    return cover;
}

/** What a wall under a dormer's front finds there: over the dormer's room not its roof, but `z`, where the wall has to end. */
export interface UnderFront { dormerId: Id; z: number }
/** The same for a wall that stands under the fronts of these dormers. */
export function coverUnderFronts(doc: HomeDoc, levelId: Id, fronts: readonly UnderFront[]): RoofCover {
    if (!fronts.length) return roofCover(doc, levelId);
    const {covers} = derivedOf(doc), key = JSON.stringify([levelId, ...fronts.map(f => [f.dormerId, f.z])]);
    let cover = covers.get(key);
    if (!cover) covers.set(key, (cover = makeCover(doc, levelId, fronts)));
    return cover;
}

type CellTag = Pick<CoverCell, 'roofId' | 'edge' | 'part' | 'dormerId' | 'open'>;

/** Behind a dormer's front wall and between its cheeks; null when it is too narrow to have a room. */
function dormerRoom(fr: DormerFrame, w: number): Pt[] | null {
    if (w <= 2 * DORMER_WALL + 0.1) return null;
    const at = (u: number, x: number): Pt => ({x: fr.f0.x + fr.d.x * u + fr.n.x * x, y: fr.f0.y + fr.d.y * u + fr.n.y * x}), v = w - DORMER_WALL;
    return positive([at(DORMER_WALL, DORMER_WALL), at(DORMER_WALL, fr.depth), at(v, fr.depth), at(v, DORMER_WALL)]);
}

function makeCover(doc: HomeDoc, levelId: Id, fronts: readonly UnderFront[] = []): RoofCover {
    const level = doc.levels.find(l => l.id === levelId);
    const sheets: Sheet<CellTag>[] = [];
    if (level) {
        const bodies = roofBodies(doc);
        // there is no roof over the opening of such a dormer, also where the wall ends lower than the roof would be
        const openings = bodies.map(b => (b.frame && fronts.some(f => f.dormerId === b.dormer!.id) ? dormerRoom(b.frame, b.dormer!.width) : null)).filter(r => r !== null);
        // where one is outside already, what stands on the floor ends there
        for (const body of [...bodies, ...cutBodies(doc)]) {
            if (!body.step || body.dormer!.hidden || body.owner.hidden || body.level.elevation > level.elevation + 1e-6) continue;
            const place = positive(openPlace(body)), plane = {a: 0, b: 0, c: body.step.floor - UNDER_FLOOR};
            openings.push(place);
            sheets.push({faces: [{plane, pieces: [place], tag: {roofId: body.owner.id, edge: body.dormer!.edge, part: 'main', dormerId: body.dormer!.id, open: true}}], cutters: []});
        }
        for (const body of bodies) {
            if (body.ground || body.level.elevation > level.elevation + 1e-6) continue;
            // the room under a dormer begins behind its front wall and between its cheeks: an outer wall that stands
            // under the front must not rise behind the window
            const room = body.frame ? dormerRoom(body.frame, body.dormer!.width) : null, low = fronts.find(f => f.dormerId === body.dormer?.id);
            const tag = (f: SolvedFace): CellTag => ({roofId: body.owner.id, edge: body.dormer ? body.dormer.edge : body.cross ? body.cross.edge : f.edge, part: f.part, ...(body.dormer ? {dormerId: body.dormer.id} : {})});
            const solved = solveRoof(body.roof, body.level.elevation).faces;
            const faces = low ? (room ? [{plane: {a: 0, b: 0, c: low.z}, pieces: [room], tag: {...tag(solved[0]!), ...(body.step ? {open: true as const} : {})}}] : [])
                : solved.map(f => ({plane: f.plane, pieces: room ? f.pieces.flatMap(q => { const x = intersectConvex(q, room); return x ? [x] : []; }) : openings.reduce((q, o) => q.flatMap(x => cutConvex(x, o).outside), f.pieces), tag: tag(f)}));
            sheets.push({faces, cutters: faces.flatMap(f => f.pieces.map(p => cutter(p, f.plane)))});
        }
    }
    const cells: (CoverCell & {box: Box})[] = [];
    for (const f of upperEnvelope(sheets)) {
        for (const r of f.regions) {
            // a lower storey's roof that stays below this floor everywhere is nobody's ceiling here
            if (level && !f.tag.open && r.outer.every(p => planeAt(f.plane, p) <= level.elevation + 1e-6)) continue;
            cells.push({polygon: r.outer, holes: r.holes, plane: f.plane, ...f.tag, box: boxOf(r.outer)});
        }
    }
    return {
        cells,
        at(p) {
            let best: number | null = null;
            for (const c of cells) {
                if (c.open) continue;
                if (p.x < c.box.x0 - 1e-7 || p.x > c.box.x1 + 1e-7 || p.y < c.box.y0 - 1e-7 || p.y > c.box.y1 + 1e-7) continue;
                if (!inRegion(p, c.polygon, c.holes)) continue;
                const z = planeAt(c.plane, p);
                // on a seam both neighbours answer the same; on a step (a gable above a lower roof) the higher one counts
                if (best === null || z > best) best = z;
            }
            return best;
        },
        profile(a, b) {
            const spans: CoverSpan[] = [];
            const box = boxOf([a, b]);
            for (const c of cells) {
                if (box.x1 < c.box.x0 - 1e-7 || box.x0 > c.box.x1 + 1e-7 || box.y1 < c.box.y0 - 1e-7 || box.y0 > c.box.y1 + 1e-7) continue;
                const za = planeAt(c.plane, a), zb = planeAt(c.plane, b);
                for (const [t0, t1] of segmentInRegion(a, b, c.polygon, c.holes)) spans.push({t0, t1, z0: za + (zb - za) * t0, z1: za + (zb - za) * t1, cell: c});
            }
            return spans.sort((p, q) => p.t0 - q.t0);
        },
    };
}

// ───────────────────────── lines ─────────────────────────

export type RoofLineKind = 'ridge' | 'hip' | 'valley' | 'break' | 'eave' | 'verge' | 'step';
export interface RoofLine {
    a: Pt;
    b: Pt;
    /** absolute elevations at a and b (on a step: of the lower side) */
    za: number;
    zb: number;
    kind: RoofLineKind;
    /** where two faces meet: their places in the list that was given */
    faces?: [number, number];
}

/** The lines of a set of faces that fill an area: where two meet (ridge, hip, valley, mansard break) and the outline. */
export function faceLines(faces: readonly {plane: Plane; regions: readonly Region[]; edge?: number; part?: SolvedFace['part']}[]): RoofLine[] {
    interface Seg { a: Pt; b: Pt; f: number; used: [number, number][] }
    const segs: Seg[] = [];
    faces.forEach((face, f) => {
        for (const r of face.regions) for (const ring of [r.outer, ...r.holes]) ring.forEach((a, i) => segs.push({a, b: ring[(i + 1) % ring.length]!, f, used: []}));
    });
    const out: RoofLine[] = [];
    for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!, dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l = Math.hypot(dx, dy);
        if (l < 1e-7) continue;
        const F = faces[s.f]!;
        for (let j = i + 1; j < segs.length; j++) {
            const q = segs[j]!;
            if (q.f === s.f) continue;
            // on one line, running the other way?
            if (Math.abs((q.a.x - s.a.x) * dy - (q.a.y - s.a.y) * dx) / l > 1e-6 || Math.abs((q.b.x - s.a.x) * dy - (q.b.y - s.a.y) * dx) / l > 1e-6) continue;
            const ta = ((q.b.x - s.a.x) * dx + (q.b.y - s.a.y) * dy) / l, tb = ((q.a.x - s.a.x) * dx + (q.a.y - s.a.y) * dy) / l;
            const t0 = Math.max(0, Math.min(ta, tb)), t1 = Math.min(l, Math.max(ta, tb));
            if (t1 - t0 < 1e-6 || tb < ta) continue;
            s.used.push([t0, t1]);
            const ql = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y);
            q.used.push([ql - (t1 - ta), ql - (t0 - ta)]);
            const a = {x: s.a.x + (dx / l) * t0, y: s.a.y + (dy / l) * t0}, b = {x: s.a.x + (dx / l) * t1, y: s.a.y + (dy / l) * t1};
            const G = faces[q.f]!;
            const za = planeAt(F.plane, a), zb = planeAt(F.plane, b), ga = planeAt(G.plane, a), gb = planeAt(G.plane, b);
            if (Math.abs(za - ga) > 1e-5 || Math.abs(zb - gb) > 1e-5) {
                out.push({a, b, za: Math.min(za, ga), zb: Math.min(zb, gb), kind: 'step'});
                continue;
            }
            if (Math.abs(F.plane.a - G.plane.a) < 1e-9 && Math.abs(F.plane.b - G.plane.b) < 1e-9) continue;
            // a little way into F: is F the lower of the two there? then the surface bends down on both sides
            const mid = {x: (a.x + b.x) / 2 - (dy / l) * 0.01, y: (a.y + b.y) / 2 + (dx / l) * 0.01};
            const convex = planeAt(G.plane, mid) > planeAt(F.plane, mid);
            const level = Math.abs(za - zb) < 1e-6;
            out.push({a, b, za, zb, kind: !convex ? (level && F.edge === G.edge && (F.part === 'foot' || G.part === 'foot') ? 'break' : 'valley') : !level ? 'hip' : F.edge !== undefined && F.edge === G.edge ? 'break' : 'ridge', faces: [s.f, q.f]});
        }
    }
    // what no neighbour shares is the outline
    for (const s of segs) {
        const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, l = Math.hypot(dx, dy);
        if (l < 1e-7) continue;
        const F = faces[s.f]!;
        let from = 0;
        for (const [t0, t1] of [...s.used.sort((p, q) => p[0] - q[0]), [l, l] as [number, number]]) {
            if (t0 - from > 1e-6) {
                const a = {x: s.a.x + (dx / l) * from, y: s.a.y + (dy / l) * from}, b = {x: s.a.x + (dx / l) * t0, y: s.a.y + (dy / l) * t0};
                const za = planeAt(F.plane, a), zb = planeAt(F.plane, b);
                out.push({a, b, za, zb, kind: Math.abs(za - zb) < 1e-6 ? 'eave' : 'verge'});
            }
            from = Math.max(from, t1);
        }
    }
    // a line that two faces share in two pieces (a corner of a third one lies on it) is still one line
    for (let i = 0; i < out.length; i++) {
        for (let j = i + 1; j < out.length; j++) {
            const p = out[i]!, q = out[j]!;
            if (p.kind !== q.kind || !p.faces !== !q.faces) continue;
            const near = (u: Pt, v: Pt): boolean => Math.hypot(u.x - v.x, u.y - v.y) < 1e-6;
            const ends: [Pt, number, Pt, number] | null = near(p.b, q.a) ? [p.a, p.za, q.b, q.zb] : near(p.a, q.b) ? [q.a, q.za, p.b, p.zb]
                : near(p.b, q.b) ? [p.a, p.za, q.a, q.za] : near(p.a, q.a) ? [p.b, p.zb, q.b, q.zb] : null;
            if (!ends) continue;
            const [a, za, b, zb] = ends, l = Math.hypot(b.x - a.x, b.y - a.y);
            const mid = near(p.b, q.a) || near(p.b, q.b) ? p.b : p.a, zm = near(p.b, q.a) || near(p.b, q.b) ? p.zb : p.za;
            const t = l > 0 ? ((mid.x - a.x) * (b.x - a.x) + (mid.y - a.y) * (b.y - a.y)) / (l * l) : 0;
            // straight on the plan and in height, and the joint between the two ends
            if (l < 1e-6 || t <= 0 || t >= 1 || Math.abs((mid.x - a.x) * (b.y - a.y) - (mid.y - a.y) * (b.x - a.x)) / l > 1e-6 || Math.abs(za + (zb - za) * t - zm) > 1e-5) continue;
            out[i] = {...p, a, b, za, zb};
            out.splice(j, 1);
            j = i;
        }
    }
    return out;
}

const lineCache = new WeakMap<SolvedRoof, RoofLine[]>();
/** Ridge, hips, valleys, breaks, eaves and verges of one roof alone; 'top' is the upper surface with the overhang. */
export function roofLines(roof: Roof, levelElevation: number, variant: RoofVariant = 'top'): RoofLine[] {
    const s = solveRoof(roof, levelElevation, variant);
    let lines = lineCache.get(s);
    if (!lines) lineCache.set(s, (lines = faceLines(s.faces)));
    return lines;
}

/** The stretches (0…1) of the line a → b that lie under one of the cutters, with the cutter's height at their ends. */
export function spansUnder(a: Pt, b: Pt, cutters: readonly Cutter[]): {t0: number; t1: number; z0: number; z1: number}[] {
    const out: {t0: number; t1: number; z0: number; z1: number}[] = [];
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const c of cutters) {
        if (Math.max(a.x, b.x) < c.box.x0 || Math.min(a.x, b.x) > c.box.x1 || Math.max(a.y, b.y) < c.box.y0 || Math.min(a.y, b.y) > c.box.y1) continue;
        let t0 = 0, t1 = 1;
        const poly = c.poly;
        const sgn = signedArea(poly) < 0 ? -1 : 1;
        for (let i = 0; i < poly.length && t0 < t1; i++) {
            const p = poly[i]!, q = poly[(i + 1) % poly.length]!;
            const nx = -(q.y - p.y) * sgn, ny = (q.x - p.x) * sgn;
            const f0 = nx * (a.x - p.x) + ny * (a.y - p.y), df = nx * dx + ny * dy;
            if (Math.abs(df) < 1e-12) {
                if (f0 < -1e-9) t1 = -1;
                continue;
            }
            const t = -f0 / df;
            if (df > 0) t0 = Math.max(t0, t);
            else t1 = Math.min(t1, t);
        }
        if (t1 - t0 < 1e-9) continue;
        const za = planeAt(c.plane, a), zb = planeAt(c.plane, b);
        out.push({t0, t1, z0: za + (zb - za) * t0, z1: za + (zb - za) * t1});
    }
    return out;
}

// ───────────────────────── presets ─────────────────────────

export type RoofKind = 'gable' | 'hip' | 'halfhip' | 'pyramid' | 'shed' | 'mansard' | 'flat';

export interface RoofPresetOptions {
    /** degrees; default 38 (shed 15, mansard: the upper pitch, 30) */
    pitch?: number;
    /** which edges are the gables (gable, halfhip, mansard); default: the ends of the wings */
    gables?: number[];
    /** for a plain rectangle: the ridge runs along the plan's x or y instead of along the longer side */
    ridge?: 'x' | 'y';
    /** shed: the edge of the eave, or one that looks to the low side; default the longest */
    eaveEdge?: number;
    /** halfhip: share of the gable's height that stays vertical; default 0.6 */
    hipStart?: number;
    /** mansard: pitch of the steep lower part (default 70) and the height of the break above the eave */
    lowerPitch?: number;
    breakHeight?: number;
    /** mansard: slopes on all sides instead of gables */
    hipped?: boolean;
}

/** What a preset sets. Assign all three: `mansard` and `flatTop` are undefined on purpose where the kind has none. */
export interface RoofShape {
    edges: RoofEdge[];
    mansard: Roof['mansard'] | undefined;
    flatTop: number | undefined;
}

/** The ends of the wings: edges between two outward corners that are not longer than the sides next to them. */
function gableEdges(fp: readonly Pt[], ridge?: 'x' | 'y'): Set<number> {
    const n = fp.length;
    const sgn = signedArea(fp) < 0 ? -1 : 1;
    const dir = (i: number): Pt => {
        const a = fp[(i + n) % n]!, b = fp[(i + 1 + n) % n]!;
        return {x: b.x - a.x, y: b.y - a.y};
    };
    const length = (i: number): number => Math.hypot(dir(i).x, dir(i).y);
    const convex = (i: number): boolean => {
        const a = dir(i - 1), b = dir(i);
        return sgn * (a.x * b.y - a.y * b.x) > 1e-9;
    };
    const along = (i: number, axis: 'x' | 'y'): boolean => (axis === 'x' ? Math.abs(dir(i).x) >= Math.abs(dir(i).y) : Math.abs(dir(i).y) > Math.abs(dir(i).x));
    const out = new Set<number>();
    if (n === 4 && ridge) {
        for (let i = 0; i < n; i++) if (!along(i, ridge)) out.add(i);
        return out;
    }
    for (let i = 0; i < n; i++) {
        if (convex(i) && convex(i + 1) && length(i) <= Math.min(length(i - 1), length(i + 1)) + 1e-6) out.add(i);
    }
    // two gables at one corner leave no slope between them: keep the one across the ridge that runs along x
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (out.has(i) && out.has(j)) out.delete(along(i, 'x') ? i : along(j, 'x') ? j : length(i) > length(j) ? i : j);
    }
    if (out.size === n) out.clear();
    return out;
}

/** The edge settings of the usual roof shapes over any footprint. */
export function roofPreset(kind: RoofKind, footprint: readonly Pt[], options: RoofPresetOptions = {}): RoofShape {
    const n = footprint.length;
    const slope = (pitch: number): RoofEdge => ({type: 'slope', pitch});
    const gable = (pitch: number): RoofEdge => ({type: 'gable', pitch});
    const gables = (): Set<number> => (options.gables ? new Set(options.gables) : gableEdges(footprint, options.ridge));
    const length = (i: number): number => {
        const a = footprint[i]!, b = footprint[(i + 1) % n]!;
        return Math.hypot(b.x - a.x, b.y - a.y);
    };
    const mid = centroid(footprint);
    /** distance of the middle of the footprint from the line of edge i */
    const reach = (i: number): number => {
        const a = footprint[i]!, b = footprint[(i + 1) % n]!;
        return Math.abs((b.x - a.x) * (mid.y - a.y) - (b.y - a.y) * (mid.x - a.x)) / (length(i) || 1);
    };
    const all = Array.from({length: n}, (_, i) => i);
    const shape = (edges: RoofEdge[], more: Partial<RoofShape> = {}): RoofShape => ({edges, mansard: undefined, flatTop: undefined, ...more});
    switch (kind) {
        case 'hip': {
            return shape(all.map(() => slope(options.pitch ?? 38)));
        }
        case 'gable': {
            const g = gables(), p = options.pitch ?? 38;
            return shape(all.map(i => (g.has(i) ? gable(p) : slope(p))));
        }
        case 'halfhip': {
            const g = gables(), p = options.pitch ?? 38;
            return shape(all.map(i => (g.has(i) ? {type: 'halfhip', pitch: p, hipStart: options.hipStart ?? 0.6} : slope(p))));
        }
        case 'pyramid': {
            // every plane goes through one point above the middle
            const p = options.pitch ?? 38;
            const h = Math.min(...all.map(reach)) * Math.tan(p * DEG);
            return shape(all.map(i => slope(Math.atan2(h, reach(i)) / DEG)));
        }
        case 'shed': {
            const p = options.pitch ?? 15;
            let eave = options.eaveEdge ?? 0;
            if (options.eaveEdge === undefined) for (const i of all) if (length(i) > length(eave) + 1e-6) eave = i;
            // it is one plane: where its low side has a notch or a step, the eave is what lies furthest out, and the rest is cut out of the plane
            const low = new Set(outermost(footprint, eave, all));
            return shape(all.map(i => (low.has(i) ? slope(p) : gable(p))));
        }
        case 'mansard': {
            const g = options.hipped ? new Set<number>() : gables();
            const lower = options.lowerPitch ?? 70;
            const half = Math.min(...all.filter(i => !g.has(i)).map(reach), 20);
            const height = options.breakHeight ?? Math.round(Math.min(2.4, half * 0.3 * Math.tan(lower * DEG)) * 100) / 100;
            return shape(all.map(i => (g.has(i) ? gable(lower) : slope(lower))), {mansard: {height, pitch: options.pitch ?? 30}});
        }
        case 'flat': {
            return shape(all.map(() => slope(0)), {flatTop: 0});
        }
    }
}

/** Plan area of a roof's footprint. */
export const footprintArea = (roof: Roof): number => area(roof.footprint);

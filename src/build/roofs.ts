// Roofs, dormers and roof windows as parts: covering, lining, the boards at eaves and verges, gutters, ridge tiles.
// The surfaces come from geom/roof.ts already cut against each other; here they only get thickness and detail.
import type {Finish, HomeDoc, Id, Pt, Roof, Wall} from '../model/types.ts';
import type {BuildContext} from './house.ts';
import type {Part, PartRole} from './types.ts';
import {MeshBuilder, norm3} from '../geom/mesh.ts';
import type {V3} from '../geom/mesh.ts';
import {DORMER_WALL, behindEdge, cutBodies, cutter, inFront, type Cutter, type DormerFrame, type Plane, type RoofBody, type RoofSurfaces, type SolvedRoof, type SurfaceFace, type WindowFrame, convexPieces, faceLines, planeAt, roofLines, roofSurfaces, solveRoof, spansUnder} from '../geom/roof.ts';
import {besideFlat} from '../geom/terraces.ts';
import {centroid, nearestOnSegment} from '../geom/vec.ts';
import {groundRoofs} from '../geom/ground-roofs.ts';
import {type Region, intersectConvex, positive, splitConvex} from '../geom/clip.ts';
import {doorSteps} from '../geom/door-steps.ts';
import {frontWall, inFrontWall} from '../geom/dormer-doors.ts';
import {between, cuttersOf, dormerFront, windowPlaces, windowSuffix} from '../geom/dormer-windows.ts';
import {coatColor, fasciaCoat, roofWindowCoat} from '../model/coats.ts';
import {DEFAULTS} from '../model/doc.ts';
import {GUTTER, PIPE, type PipePoint, pipeStands} from './downpipes.ts';
import {openingParts} from './openings.ts';

export function buildRoofs({doc, cache, parts}: BuildContext): void {
    parts.push(...cache.get('roofs', [doc.roofs, doc.dormers, doc.roofWindows, doc.levels, [...groundRoofs(doc)].join(), doorSteps(doc).size ? JSON.stringify([...doorSteps(doc)]) : '', JSON.stringify(roofEnds(doc))], () => roofParts(doc)));
    // the downpipes look at all that stands around the house: found anew after each change, so compared by where they are
    for (const [id, pipes] of downpipes(doc)) {
        const {levelId} = doc.roofs[id]!;
        parts.push(...cache.get(`roof:${id}:downpipes`, [levelId, JSON.stringify(pipes)], () => pipeParts(id, levelId, pipes)));
    }
}

const ZINC: Finish = {material: 'metal', color: '#8f979c'};
const GLASS: Finish = {material: 'glass'};
/** sheet metal that lies in the roof: dull and dark, a bright one reads as a white board from afar */
const SHEET: Finish = {material: 'metal-painted', color: '#4a4f54'};
const RIDGE = 0.095;

const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add3 = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub3 = (a: V3, b: V3): V3 => add3(a, b, -1);
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const on = (plane: Plane, p: Pt): V3 => [p.x, planeAt(plane, p), p.y];

/** All parts of all roofs: they cut each other, so they are built together. */
export function roofParts(doc: HomeDoc): Part[] {
    const s = roofSurfaces(doc);
    const parts: Part[] = [];
    s.bodies.forEach((body, bi) => {
        if (body.owner.hidden || body.dormer?.hidden) return;
        const ref: Part['ref'] = body.dormer ? {kind: 'dormer', id: body.dormer.id} : {kind: 'roof', id: body.owner.id};
        const key = `${ref.kind}:${ref.id}:r-${body.cross ? `x${body.cross.edge}-` : ''}`;
        const levelId = body.level.id;
        const put = (name: string, part: string, role: PartRole, mb: MeshBuilder, finish: Finish): void => {
            if (!mb.empty) parts.push({key: key + name, ref: {...ref, part}, levelId, role: body.ground ? 'zone' : role, mesh: mb.build(), finish});
        };
        const others = s.hides.flatMap((h, i) => (i === bi || s.bodies[i]!.ground !== body.ground ? [] : h.filter(c => !c.only || c.only === body.owner.id)));
        const base = body.level.elevation;
        const top = solveRoof(body.roof, base, 'top'), under = solveRoof(body.roof, base, 'under');
        const flat = top.faces.every(f => f.m === 0);

        for (const sf of s.top) {
            if (sf.body !== body) continue;
            const mb = new MeshBuilder();
            covering(mb, sf);
            const part = body.dormer ? 'roof' : body.cross ? `face:${body.cross.edge}` : sf.face.edge < 0 ? 'face:flat' : `face:${sf.face.edge}`;
            put(`face:${sf.face.edge}:${sf.face.part}${sf.face.tier ?? ''}`, part, 'roof', mb, body.roof.covering);
        }
        const lining = new MeshBuilder();
        for (const sf of s.under) {
            if (sf.body !== body) continue;
            const pl = sf.face.plane;
            for (const r of sf.regions) lining.polygon(r.outer.map(p => on(pl, p)), {holes: r.holes.map(h => h.map(p => on(pl, p))), normal: [pl.a, -1, pl.b]});
        }
        put('lining', 'lining', 'roof-lining', lining, body.roof.lining ?? DEFAULTS.lining);

        const trim = new MeshBuilder(), gutters = new MeshBuilder();
        const n = top.outline.length;
        const eaves: ({z: number} | null)[] = [];
        for (let k = 0; k < n; k++) {
            const a = top.outline[k]!, b = top.outline[(k + 1) % n]!;
            const upper = profileOn(top, a, b), lower = profileOn(under, a, b);
            band(trim, a, b, lower, upper, others);
            const kind = body.owner.edges[top.outlineEdges[k]!]?.type ?? 'slope';
            const level = upper.length > 0 && upper.every(q => Math.abs(q.z0 - upper[0]!.z0) < 1e-6 && Math.abs(q.z1 - upper[0]!.z0) < 1e-6);
            eaves.push(!flat && !body.dormer && !body.cross && kind === 'slope' && level ? {z: upper[0]!.z0} : null);
        }
        put('trim', 'trim', 'roof-trim', trim, fasciaCoat(body.roof));
        if (body.roof.gutters !== false) {
            for (let k = 0; k < n; k++) {
                const e = eaves[k];
                if (!e) continue;
                const a = top.outline[k]!, b = top.outline[(k + 1) % n]!, p = top.outline[(k - 1 + n) % n]!, q = top.outline[(k + 2) % n]!;
                const turn = (u: Pt, v: Pt, w: Pt): number => (v.x - u.x) * (w.y - v.y) - (v.y - u.y) * (w.x - v.x);
                // round an outward corner the gutter goes on to meet the next one; in a valley it stops short,
                // and at a verge it ends behind the verge board instead of sticking out beside it
                const ext = (other: {z: number} | null | undefined, t: number): number => (other ? (t > 0 ? 1 : -1) * (GUTTER + 0.012) : -0.05);
                gutter(gutters, a, b, e.z - 0.05, ext(eaves[(k - 1 + n) % n], turn(p, a, b)), ext(eaves[(k + 1) % n], turn(a, b, q)), others);
            }
            put('gutter', 'gutter', 'roof-trim', gutters, ZINC);
        }
        if (body.roof.snowGuards && !flat && !body.dormer && !body.ground) {
            const guards = new MeshBuilder();
            for (const sf of s.top) if (sf.body === body && sf.face.m > 0 && sf.face.part === 'main' && (body.owner.edges[sf.face.edge]?.type ?? 'slope') !== 'gable') snowGuard(guards, sf, body.roof.snowGuards);
            if (!guards.empty) parts.push({key: `${key}snow`, ref: {...ref, part: 'gutter'}, levelId, role: 'roof-trim', mesh: guards.build(), finish: ZINC, doubleSided: true});
        }
        if (!flat) {
            const ridge = new MeshBuilder();
            for (const l of roofLines(body.roof, base, 'top')) {
                if (l.kind !== 'ridge' && l.kind !== 'hip') continue;
                for (const [t0, t1] of visible(l.a, l.b, l.za, l.zb, others)) {
                    const at = (t: number): V3 => [l.a.x + (l.b.x - l.a.x) * t, l.za + (l.zb - l.za) * t, l.a.y + (l.b.y - l.a.y) * t];
                    halfPipe(ridge, at(t0), at(t1), RIDGE, 0, Math.PI, -0.045, 6);
                }
            }
            put('ridge', 'ridge', 'roof', ridge, body.roof.covering);
        }
        if (body.dormer && body.frame) parts.push(...dormerWalls(body, body.frame, s));
    });
    for (const body of cutBodies(doc)) if (!body.owner.hidden && !body.dormer!.hidden) parts.push(...dormerWalls(body, body.frame!, s), ...cutWalls(body, body.frame!));
    for (const e of roofEnds(doc)) parts.push(...endWall(doc, e));
    parts.push(...valleys(s));
    for (const w of s.windows) if (!w.body.owner.hidden) parts.push(...roofWindow(w.frame, w.body));
    return parts;
}

/**
 * Sheet metal in every valley, also where two roofs or a roof and a dormer meet: found on the surfaces as they are
 * after cutting. A narrow strip on each side.
 */
function valleys(s: RoofSurfaces): Part[] {
    // narrow and hardly above the tiles: it lies in the valley, it is not a board on the roof
    const WIDTH = 0.09, LIFT = 0.004;
    const builders = new Map<RoofBody, MeshBuilder>();
    const lines = faceLines(s.top.map(sf => ({plane: sf.face.plane, regions: sf.regions, edge: sf.face.edge, part: sf.face.part})));
    for (const l of lines) {
        if (l.kind !== 'valley' || !l.faces) continue;
        const F = s.top[l.faces[0]]!, G = s.top[l.faces[1]]!;
        if (F.body.owner.hidden || G.body.owner.hidden) continue;
        const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, len = Math.hypot(dx, dy);
        if (len < 0.05) continue;
        let mb = builders.get(F.body);
        if (!mb) builders.set(F.body, (mb = new MeshBuilder()));
        for (const side of [1, -1]) {
            const px = (-dy / len) * WIDTH * side, py = (dx / len) * WIDTH * side;
            const quad = [l.a, l.b, {x: l.b.x + px, y: l.b.y + py}, {x: l.a.x + px, y: l.a.y + py}];
            // on each side lies the face that is the higher one there
            const probe = {x: (l.a.x + l.b.x) / 2 + px, y: (l.a.y + l.b.y) / 2 + py};
            const sf = planeAt(F.face.plane, probe) >= planeAt(G.face.plane, probe) ? F : G, pl = sf.face.plane;
            // only where that face is still there after the cutting
            for (const region of sf.regions) {
                for (const piece of convexPieces(region.outer)) {
                    const cut = intersectConvex(quad, piece);
                    if (cut) mb.polygon(cut.map(p => [p.x, planeAt(pl, p) + LIFT, p.y] as V3), {normal: [-pl.a, 1, -pl.b]});
                }
            }
        }
    }
    const parts: Part[] = [];
    for (const [body, mb] of builders) {
        if (mb.empty) continue;
        const ref: Part['ref'] = body.dormer ? {kind: 'dormer', id: body.dormer.id} : {kind: 'roof', id: body.owner.id};
        parts.push({key: `${ref.kind}:${ref.id}:r-${body.cross ? `x${body.cross.edge}-` : ''}valley`, ref: {...ref, part: 'valley'}, levelId: body.level.id, role: body.ground ? 'zone' : 'roof-trim', mesh: mb.build(), finish: SHEET});
    }
    return parts;
}

/**
 * The downpipes of the roofs that have them (nobody gets one unasked): one near each end of every gutter, or as near to it
 * as there is a place for one (build/downpipes.ts).
 */
export function downpipes(doc: HomeDoc): Map<Id, PipePoint[][]> {
    const out = new Map<Id, PipePoint[][]>();
    const wanted = (r: Roof): boolean => r.downpipes === true && r.gutters !== false && !r.hidden;
    if (!Object.values(doc.roofs).some(wanted)) return out;
    const s = roofSurfaces(doc), stand = pipeStands(doc);
    s.bodies.forEach((body, bi) => {
        if (body.dormer || body.cross || body.ground || !wanted(body.owner)) return;
        const others = s.hides.flatMap((h, i) => (i === bi || s.bodies[i]!.ground !== body.ground ? [] : h.filter(c => !c.only || c.only === body.owner.id)));
        const top = solveRoof(body.roof, body.level.elevation, 'top');
        if (top.faces.every(f => f.m === 0)) return;
        const n = top.outline.length, fp = body.roof.footprint, pipes: PipePoint[][] = [];
        const eaveAt = (k: number): number | null => {
            const a = top.outline[(k + n) % n]!, b = top.outline[(k + 1 + n) % n]!;
            const upper = profileOn(top, a, b);
            const level = upper.length > 0 && upper.every(q => Math.abs(q.z0 - upper[0]!.z0) < 1e-6 && Math.abs(q.z1 - upper[0]!.z0) < 1e-6);
            return level && (body.roof.edges[top.outlineEdges[(k + n) % n]!]?.type ?? 'slope') === 'slope' ? upper[0]!.z0 : null;
        };
        for (let k = 0; k < n; k++) {
            const z = eaveAt(k);
            if (z === null) continue;
            const a = top.outline[k]!, b = top.outline[(k + 1) % n]!;
            const l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
            // the wall below: the footprint edge, in metres along the outline's edge and inwards from it
            const e = top.outlineEdges[k]!, f0 = fp[e]!, f1 = fp[(e + 1) % fp.length]!;
            const along = (p: Pt): number => (p.x - a.x) * dx + (p.y - a.y) * dy;
            const lo = Math.min(along(f0), along(f1)), hi = Math.max(along(f0), along(f1)), wall = -(f0.x - a.x) * dy + (f0.y - a.y) * dx;
            const zg = z - 0.05;
            const shown = visible(a, b, zg, zg, others);
            const free = (from: number, step: number): {u: number; pipe: PipePoint[]} | null => {
                for (let u = from; u > lo + 0.1 && u < hi - 0.1; u += step) {
                    // only where there is a gutter
                    if (!shown.some(([t0, t1]) => u > t0 * l + 0.05 && u < t1 * l - 0.05)) continue;
                    const pipe = stand({body, p: {x: a.x + dx * u, y: a.y + dy * u}, dir: {x: dx, y: dy}, inwards: {x: -dy, y: dx}, wall, z: zg});
                    if (pipe) return {u, pipe};
                }
                return null;
            };
            if (!shown.length) continue;
            // where two eaves meet at a corner one pipe is enough: the edge that arrives there has it
            const shared = eaveAt(k - 1) !== null;
            const first = shared && shown[0]![0] === 0 ? null : free(Math.max(lo + 0.3, shown[0]![0] * l + 0.2), 0.05);
            const last = free(Math.min(hi - 0.3, shown[shown.length - 1]![1] * l - 0.2), -0.05);
            if (last) pipes.push(last.pipe);
            // a short eave has one
            if (first && !(last && last.u - first.u < 1.5)) pipes.push(first.pipe);
        }
        if (pipes.length) out.set(body.owner.id, pipes);
    });
    return out;
}

function pipeParts(id: Id, levelId: Id, pipes: readonly PipePoint[][]): Part[] {
    const mb = new MeshBuilder(), at = (q: PipePoint): V3 => [q.p.x, q.z, q.p.y];
    for (const pipe of pipes) for (let i = 0; i + 1 < pipe.length; i++) tube(mb, at(pipe[i]!), at(pipe[i + 1]!), PIPE);
    return [{key: `roof:${id}:r-downpipes`, ref: {kind: 'roof', id, part: 'gutter'}, levelId, role: 'roof-trim', mesh: mb.build(), finish: ZINC}];
}

/** A round pipe from a to b. */
function tube(mb: MeshBuilder, a: V3, b: V3, radius: number): void {
    const t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const ref: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const side = norm3(cross3(t, ref)), up = cross3(side, t);
    const N = 10, length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const rings: number[][] = [[], []];
    for (let i = 0; i <= N; i++) {
        const phi = (2 * Math.PI * i) / N;
        const dir = add3([side[0] * Math.cos(phi), side[1] * Math.cos(phi), side[2] * Math.cos(phi)], up, Math.sin(phi));
        [a, b].forEach((c, e) => rings[e]!.push(mb.vertex(add3(c, dir, radius), dir, phi * radius, e * length)));
    }
    for (let i = 0; i < N; i++) {
        const a0 = rings[0]![i]!, a1 = rings[0]![i + 1]!, b0 = rings[1]![i]!, b1 = rings[1]![i + 1]!;
        mb.triangle(a0, b1, b0);
        mb.triangle(a0, a1, b1);
    }
}

/** how far above the eave a snow guard stands at least, measured up the slope, and how high it is */
export const SNOW = {up: 0.45, high: 0.2};
/** The stretches of the line p = d·s + n·t (t fixed) that lie in a region, as [s0, s1]. */
function across(r: Region, d: Pt, n: Pt, t: number): [number, number][] {
    const hits: number[] = [];
    for (const ring of [r.outer, ...r.holes]) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, ta = a.x * n.x + a.y * n.y - t, tb = b.x * n.x + b.y * n.y - t;
        if ((ta < 0) === (tb < 0)) return;
        const k = ta / (ta - tb);
        hits.push((a.x + (b.x - a.x) * k) * d.x + (a.y + (b.y - a.y) * k) * d.y);
    });
    hits.sort((p, q) => p - q);
    const out: [number, number][] = [];
    for (let i = 0; i + 1 < hits.length; i += 2) out.push([hits[i]!, hits[i + 1]!]);
    return out;
}
/**
 * Snow guards on one face: parallel to its eave and a little above it, wherever the face is still there at that height, so a dormer or
 * another roof interrupts them. A lattice between two rails, or two tubes; both on flat brackets that lie on the covering.
 */
function snowGuard(mb: MeshBuilder, sf: SurfaceFace, kind: 'lattice' | 'tubes'): void {
    const {face} = sf, pl = face.plane, {d, n} = face, slope = Math.hypot(1, face.m);
    // over the wall, not out on the overhang: there the snow lies, and a dormer that stands on the wall interrupts it
    const low = Math.min(...face.pieces.flat().map(p => p.x * n.x + p.y * n.y)), wall = sf.body.roof.footprint[face.edge];
    const t = Math.max(low + SNOW.up / slope, wall ? wall.x * n.x + wall.y * n.y + 0.12 : -Infinity);
    const N = norm3([-pl.a, 1, -pl.b]), U = norm3([n.x, face.m, n.y]);
    const at = (s: number, up = 0, back = 0): V3 => { const p = {x: d.x * s + n.x * t, y: d.y * s + n.y * t}; return add3(add3([p.x, planeAt(pl, p) + 0.004, p.y], N, up), U, back); };
    const quad = (a: V3, b: V3, c: V3, e: V3): void => mb.polygon([a, b, c, e]);
    for (const region of sf.regions) for (const [from, to] of across(region, d, n, t)) {
        const s0 = from + 0.1, s1 = to - 0.1;
        if (s1 - s0 < 0.4) continue;
        const posts = Math.max(1, Math.ceil((s1 - s0 - 0.2) / 0.9));
        for (let i = 0; i <= posts; i++) {
            const s = s0 + 0.1 + ((s1 - s0 - 0.2) * i) / posts, w = 0.016;
            // a flat bar: on the tiles from further up, then up square to the roof
            quad(at(s - w, 0.006, 0.28), at(s + w, 0.006, 0.28), at(s + w, 0.006), at(s - w, 0.006));
            quad(at(s - w, 0.006), at(s + w, 0.006), at(s + w, SNOW.high), at(s - w, SNOW.high));
            quad(at(s - w, SNOW.high * 0.75), at(s + w, SNOW.high * 0.75), at(s + w, 0.006, 0.16), at(s - w, 0.006, 0.16));
        }
        if (kind === 'tubes') {
            for (const up of [SNOW.high * 0.45, SNOW.high * 0.9]) tube(mb, at(s0, up, -0.02), at(s1, up, -0.02), 0.014);
            continue;
        }
        for (const up of [0.03, SNOW.high]) tube(mb, at(s0, up, -0.012), at(s1, up, -0.012), 0.006);
        const bars = Math.max(2, Math.round((s1 - s0) / 0.1));
        for (let i = 0; i <= bars; i++) {
            const s = s0 + ((s1 - s0) * i) / bars;
            quad(at(s - 0.004, 0.03, -0.012), at(s + 0.004, 0.03, -0.012), at(s + 0.004, SNOW.high, -0.012), at(s - 0.004, SNOW.high, -0.012));
        }
    }
}

/** One face of the covering. The texture runs along the eave (u) and up the slope (v) from the face's lowest edge. */
function covering(mb: MeshBuilder, sf: SurfaceFace): void {
    const {face} = sf, pl = face.plane;
    const normal = norm3([-pl.a, 1, -pl.b]);
    let axes: {u: V3; v: V3} | undefined, uvOrigin: V3 | undefined;
    if (face.m > 0) {
        const v = norm3([face.n.x, face.m, face.n.y]);
        axes = {u: cross3(v, normal), v};
        let low: V3 | undefined;
        for (const piece of face.pieces) for (const p of piece) if (!low || planeAt(pl, p) < low[1]) low = on(pl, p);
        uvOrigin = low;
    }
    for (const r of sf.regions) {
        mb.polygon(r.outer.map(p => on(pl, p)), {holes: r.holes.map(h => h.map(p => on(pl, p))), normal, ...(axes ? {axes} : {}), ...(uvOrigin ? {uvOrigin} : {})});
    }
}

interface Span { u0: number; u1: number; z0: number; z1: number }

/** The height of a solved roof along one edge of its outline: u in metres from a. */
function profileOn(solved: SolvedRoof, a: Pt, b: Pt): Span[] {
    const l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
    const out: Span[] = [];
    for (const f of solved.faces) {
        for (const r of f.regions) {
            for (const ring of [r.outer, ...r.holes]) {
                for (let i = 0; i < ring.length; i++) {
                    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
                    if (Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) > 1e-6 || Math.abs((q.x - a.x) * dy - (q.y - a.y) * dx) > 1e-6) continue;
                    const up = (p.x - a.x) * dx + (p.y - a.y) * dy, uq = (q.x - a.x) * dx + (q.y - a.y) * dy;
                    if (Math.abs(up - uq) < 1e-7 || Math.max(up, uq) < 1e-7 || Math.min(up, uq) > l - 1e-7) continue;
                    // a face may run on past this edge along the same line (two eaves in one line): only this edge's stretch
                    const zp = planeAt(f.plane, p), zq = planeAt(f.plane, q);
                    const u0 = Math.max(0, Math.min(up, uq)), u1 = Math.min(l, Math.max(up, uq));
                    const z = (u: number): number => zp + ((zq - zp) * (u - up)) / (uq - up);
                    out.push({u0, u1, z0: z(u0), z1: z(u1)});
                }
            }
        }
    }
    return out;
}
const zAt = (s: Span, u: number): number => s.z0 + ((s.z1 - s.z0) * (u - s.u0)) / (s.u1 - s.u0);

/** Polygons in the upright plane over a → b (x = metres from a, y = elevation) minus what lies under other roofs. */
function unhidden(polys: Pt[][], a: Pt, b: Pt, others: readonly Cutter[]): Pt[][] {
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    for (const s of spansUnder(a, b, others)) {
        const u0 = s.t0 * l, u1 = s.t1 * l, k = (s.z1 - s.z0) / (u1 - u0);
        const next: Pt[][] = [];
        for (const poly of polys) {
            const [right, left] = splitConvex(poly, 1, 0, u0);
            if (left) next.push(left);
            if (!right) continue;
            const [far, mid] = splitConvex(right, 1, 0, u1);
            if (far) next.push(far);
            const above = mid && splitConvex(mid, -k, 1, s.z0 - k * u0)[0];
            if (above) next.push(above);
        }
        polys = next;
    }
    return polys;
}

/** The board that closes the roof's edge between its underside and its upper surface: fascia at an eave, verge at a gable. */
function band(mb: MeshBuilder, a: Pt, b: Pt, lower: Span[], upper: Span[], others: readonly Cutter[]): void {
    const l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
    const us = [...new Set([...lower, ...upper].flatMap(s => [s.u0, s.u1]).map(u => Math.round(u * 1e6) / 1e6))].sort((p, q) => p - q);
    let polys: Pt[][] = [];
    for (let i = 0; i + 1 < us.length; i++) {
        const u0 = us[i]!, u1 = us[i + 1]!, um = (u0 + u1) / 2;
        const lo = lower.find(s => s.u0 <= um && s.u1 >= um), hi = upper.find(s => s.u0 <= um && s.u1 >= um);
        if (!lo || !hi || u1 - u0 < 1e-6) continue;
        polys.push([{x: u0, y: zAt(lo, u0)}, {x: u1, y: zAt(lo, u1)}, {x: u1, y: zAt(hi, u1)}, {x: u0, y: zAt(hi, u0)}]);
    }
    polys = unhidden(polys, a, b, others);
    for (const poly of polys) {
        // a verge board climbs with the roof, and its grain with it: along the longest side
        const [p, q] = poly.map((s, i) => [s, poly[(i + 1) % poly.length]!] as const).reduce((m, e) => (Math.hypot(e[1].x - e[0].x, e[1].y - e[0].y) > Math.hypot(m[1].x - m[0].x, m[1].y - m[0].y) ? e : m));
        const s = Math.hypot(q.x - p.x, q.y - p.y) || 1, c = (q.x - p.x) / s, z = (q.y - p.y) / s;
        mb.polygon(poly.map(p => [a.x + dx * p.x, p.y, a.y + dy * p.x] as V3), {normal: [dy, 0, -dx], axes: {u: [dx * c, z, dy * c], v: [-dx * z, c, -dy * z]}});
    }
}

/** The stretches (0…1) of a line in space that no other roof covers. */
function visible(a: Pt, b: Pt, za: number, zb: number, others: readonly Cutter[]): [number, number][] {
    let free: [number, number][] = [[0, 1]];
    for (const s of spansUnder(a, b, others)) {
        // hidden where the other roof is above the line
        const d0 = s.z0 - (za + (zb - za) * s.t0) - 0.02, d1 = s.z1 - (za + (zb - za) * s.t1) - 0.02;
        if (d0 <= 0 && d1 <= 0) continue;
        let h0 = s.t0, h1 = s.t1;
        if (d0 < 0) h0 = s.t0 + ((s.t1 - s.t0) * -d0) / (d1 - d0);
        if (d1 < 0) h1 = s.t0 + ((s.t1 - s.t0) * d0) / (d0 - d1);
        free = free.flatMap(([f0, f1]): [number, number][] => {
            if (h1 <= f0 || h0 >= f1) return [[f0, f1]];
            const out: [number, number][] = [];
            if (h0 - f0 > 1e-6) out.push([f0, h0]);
            if (f1 - h1 > 1e-6) out.push([h1, f1]);
            return out;
        });
    }
    return free.filter(([f0, f1]) => (f1 - f0) * Math.hypot(b.x - a.x, b.y - a.y) > 0.02);
}

/**
 * Part of a tube from a to b: the arc from angle `from` to `to` (0 = to the right of the direction of travel, π/2 = up),
 * its axis `lift` above the line. Closed at both ends. A negative radius turns it inside out (the inside of a gutter).
 */
function halfPipe(mb: MeshBuilder, a: V3, b: V3, radius: number, from: number, to: number, lift: number, steps: number): void {
    const t = norm3([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const side = norm3(cross3(t, [0, 1, 0])), up = cross3(side, t);
    const r = Math.abs(radius), inside = radius < 0;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const rings: number[][] = [[], []];
    const ends: V3[][] = [[], []];
    for (let i = 0; i <= steps; i++) {
        const phi = from + ((to - from) * i) / steps;
        const dir = add3([side[0] * Math.cos(phi), side[1] * Math.cos(phi), side[2] * Math.cos(phi)], up, Math.sin(phi));
        const nrm: V3 = inside ? [-dir[0], -dir[1], -dir[2]] : dir;
        [a, b].forEach((c, e) => {
            const p = add3(add3(c, up, lift), dir, r);
            ends[e]!.push(p);
            rings[e]!.push(mb.vertex(p, nrm, e * length, phi * r));
        });
    }
    for (let i = 0; i < steps; i++) {
        const a0 = rings[0]![i]!, a1 = rings[0]![i + 1]!, b0 = rings[1]![i]!, b1 = rings[1]![i + 1]!;
        if (inside) {
            mb.triangle(a0, b0, b1);
            mb.triangle(a0, b1, a1);
        } else {
            mb.triangle(a0, b1, b0);
            mb.triangle(a0, a1, b1);
        }
    }
    if (!inside) {
        mb.polygon(ends[0]!, {normal: [-t[0], -t[1], -t[2]]});
        mb.polygon(ends[1]!, {normal: t});
    }
}

function gutter(mb: MeshBuilder, a: Pt, b: Pt, z: number, extA: number, extB: number, others: readonly Cutter[]): void {
    const l = Math.hypot(b.x - a.x, b.y - a.y), dx = (b.x - a.x) / l, dy = (b.y - a.y) / l;
    // outwards of an outline that runs in the positive sense
    const ox = dy, oy = -dx, off = GUTTER + 0.012;
    for (const [t0, t1] of visible(a, b, z, z, others)) {
        const u0 = t0 * l - (t0 === 0 ? extA : 0), u1 = t1 * l + (t1 === 1 ? extB : 0);
        if (u1 - u0 < 0.05) continue;
        const p0: V3 = [a.x + dx * u0 + ox * off, z, a.y + dy * u0 + oy * off], p1: V3 = [a.x + dx * u1 + ox * off, z, a.y + dy * u1 + oy * off];
        halfPipe(mb, p0, p1, GUTTER, Math.PI, 2 * Math.PI, 0, 8);
        halfPipe(mb, p0, p1, -(GUTTER - 0.006), Math.PI, 2 * Math.PI, 0, 8);
    }
}

/**
 * A slab that stands upright over the line o + dir·u: the region (x = u, y = elevation) pushed `depth` along `inward`.
 * Its far face can go to a builder of its own: the inside of a dormer is not finished like its outside.
 */
function upright(mb: MeshBuilder, region: Region, o: Pt, dir: Pt, inward: Pt, depth: number, inside: MeshBuilder = mb): void {
    const at = (p: Pt, w: number): V3 => [o.x + dir.x * p.x + inward.x * w, p.y, o.y + dir.y * p.x + inward.y * w];
    const out: V3 = [-inward.x, 0, -inward.y], inn: V3 = [inward.x, 0, inward.y];
    mb.polygon(region.outer.map(p => at(p, 0)), {holes: region.holes.map(h => h.map(p => at(p, 0))), normal: out});
    inside.polygon(region.outer.map(p => at(p, depth)), {holes: region.holes.map(h => h.map(p => at(p, depth))), normal: inn});
    for (const ring of [region.outer, ...region.holes]) {
        // the rings run in the positive sense (holes the other way): outside is to the right
        ring.forEach((p, i) => {
            const q = ring[(i + 1) % ring.length]!;
            const ex = q.x - p.x, ey = q.y - p.y, el = Math.hypot(ex, ey);
            if (el < 1e-7) return;
            const n2 = {x: ey / el, y: -ex / el};
            // the lower edge of the slab, where it passes through the roof, is seen from the room; its ends and the
            // reveal of a window are seen from outside
            (ring === region.outer && n2.y < -0.2 ? inside : mb).polygon([at(p, 0), at(q, 0), at(q, depth), at(p, depth)], {normal: [dir.x * n2.x, n2.y, dir.y * n2.x]});
        });
    }
}

/** Front wall and cheeks of a dormer, from the big roof's underside up to its own, and the window in front. */
function dormerWalls(body: RoofBody, fr: DormerFrame, s: RoofSurfaces): Part[] {
    const dormer = body.dormer!, base = body.level.elevation;
    const main = cuttersOf(solveRoof(body.owner, base)), own = cuttersOf(solveRoof(body.roof, base));
    const T = DORMER_WALL, w = dormer.width;
    const inFrom = (p: Pt, u: number, x: number): Pt => ({x: p.x + fr.d.x * u + fr.n.x * x, y: p.y + fr.d.y * u + fr.n.y * x});
    const mb = new MeshBuilder(), inside = new MeshBuilder();
    const parts: Part[] = [];
    // cheeks: along the sides, a hair inside the dormer so that its own roof is what is above
    for (const side of fr.cut ? [] : [0, 1]) {
        const o = inFrom(fr.f0, side ? w - 1e-4 : 1e-4, 0), end = inFrom(o, 0, fr.depth - 1e-4);
        for (const r of between(o, end, main, own)) upright(mb, r, side ? inFrom(fr.f0, w, 0) : fr.f0, fr.n, side ? {x: -fr.d.x, y: -fr.d.y} : fr.d, T, inside);
    }
    // the front, with the holes for the windows
    const front = dormerFront(body, fr), places = windowPlaces(body, fr, s, front);
    for (const {hole: h} of places) if (h) front.regions[0]!.holes.push([{x: h.u0, y: h.z0}, {x: h.u0, y: h.z1}, {x: h.u1, y: h.z1}, {x: h.u1, y: h.z0}]);
    for (const r of front.regions) upright(mb, r, fr.f0, fr.d, fr.n, T, inside);
    if (body.step && !fr.cut) parts.push(...wayOut(body, fr, mb, inside));
    if (!mb.empty) {
        parts.push({
            key: `dormer:${dormer.id}:r-walls`, ref: {kind: 'dormer', id: dormer.id, part: 'cheeks'}, levelId: body.level.id, role: 'wall',
            mesh: mb.build(), finish: dormer.cheeks ?? DEFAULTS.wallOutside,
        });
    }
    if (!inside.empty) {
        // seen from the room these are its walls: they take the roof's lining, not the cladding
        parts.push({
            key: `dormer:${dormer.id}:r-inside`, ref: {kind: 'dormer', id: dormer.id, part: 'inside'}, levelId: body.level.id, role: 'roof-lining',
            mesh: inside.build(), finish: body.owner.lining ?? DEFAULTS.lining,
        });
    }
    const {wall, along} = frontWall(body, fr);
    for (const place of places) {
        const {window: win} = place, opening = inFrontWall(body, along, place);
        if (!opening) continue;
        const own = openingParts(opening, wall, body.level, {kind: 'dormer', id: dormer.id}), suffix = windowSuffix(win), head = `dormer:${dormer.id}`;
        parts.push(...(suffix ? own.map(p => ({...p, key: `${head}${suffix}${p.key.slice(head.length)}`, ref: {...p.ref, part: `${p.ref.part}${suffix}`}})) : own));
    }
    return parts;
}

interface RoofEnd { roof: Id; flat: Id; a: Pt; b: Pt; finish: Finish }
/** Where a slope ends because a terrace took the rest of it. What closes it there looks like the outer wall it ends at. */
function roofEnds(doc: HomeDoc): RoofEnd[] {
    return Object.values(doc.roofs).filter(f => f.before?.rest?.length && !f.hidden).flatMap(f => besideFlat(doc, f).filter(x => x.roof.levelId === f.levelId).map(({roof, a, b}) => {
        const at = (w: Wall): number => Math.min(...[a, b].map(p => nearestOnSegment(p, w.a, w.b).d)), wall = Object.values(doc.walls).filter(w => w.levelId === f.levelId && at(w) < w.thickness).toSorted((v, w) => at(v) - at(w))[0];
        // its outside is the side away from the middle of the two roofs
        const c = wall && centroid(roof.footprint), left = wall && c ? (wall.b.x - wall.a.x) * (c.y - wall.a.y) - (wall.b.y - wall.a.y) * (c.x - wall.a.x) < 0 : false;
        return {roof: roof.id, flat: f.id, a, b, finish: (left ? wall?.finishRight : wall?.finishLeft) ?? DEFAULTS.wallOutside};
    }));
}
/** The upright triangle between a flat roof and the slope beside it, from the one up to under the other. */
function endWall(doc: HomeDoc, {roof: id, flat, a, b, finish}: RoofEnd): Part[] {
    const roof = doc.roofs[id]!, low = doc.roofs[flat]!, level = doc.levels.find(l => l.id === roof.levelId)!, l = Math.hypot(b.x - a.x, b.y - a.y), d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, n = {x: d.y, y: -d.x};
    const mb = new MeshBuilder(), inside = new MeshBuilder(), floor = [cutter(positive([a, b, {x: b.x + n.x, y: b.y + n.y}, {x: a.x + n.x, y: a.y + n.y}].map(p => ({x: p.x - n.x / 2, y: p.y - n.y / 2}))), {a: 0, b: 0, c: level.elevation + low.eave})];
    for (const r of between(a, b, floor, cuttersOf(solveRoof(roof, level.elevation, 'under')))) upright(mb, r, a, d, n, 0.115, inside);
    const ref = {kind: 'roof' as const, id, part: 'end'}, key = `roof:${id}:r-end:${flat}`;
    return [
        ...(mb.empty ? [] : [{key, ref, levelId: level.id, role: 'wall' as const, mesh: mb.build(), finish}]),
        ...(inside.empty ? [] : [{key: `${key}-inside`, ref: {...ref, part: 'lining'}, levelId: level.id, role: 'roof-lining' as const, mesh: inside.build(), finish: roof.lining ?? DEFAULTS.lining}]),
    ];
}

/** A wall of sheet thickness: what stands between two surfaces over the line from `a` to `b`, seen from the side of `n`. */
function face(mb: MeshBuilder, a: Pt, b: Pt, low: readonly Cutter[], high: readonly Cutter[], n: Pt): void {
    const l = Math.hypot(b.x - a.x, b.y - a.y), d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l}, at = (p: Pt): V3 => [a.x + d.x * p.x, p.y, a.y + d.y * p.x];
    for (const r of between(a, b, low, high)) mb.polygon(r.outer.map(at), {holes: r.holes.map(h => h.map(at)), normal: [n.x, 0, n.y]});
}
const level = (fr: DormerFrame, w: number, z: number): Cutter[] => [cutter(inFront(fr, -2, w + 2, -50, 50), {a: 0, b: 0, c: z})];
const back = (p: Pt): Pt => ({x: -p.x, y: -p.y});

/**
 * Before a dormer one steps out of the roof is gone: where the front stands back from the eave, the cheeks go on to the edge and there is a
 * floor between them; further out the eave is cut off clean.
 */
function wayOut(body: RoofBody, fr: DormerFrame, mb: MeshBuilder, inside: MeshBuilder): Part[] {
    const {owner, step} = body, dormer = body.dormer!, w = dormer.width, T = DORMER_WALL, s = behindEdge(fr), base = body.level.elevation;
    const top = cuttersOf(solveRoof(owner, base, 'top')), under = cuttersOf(solveRoof(owner, base, 'under')), floor = level(fr, w, step!.floor - 0.02);
    const at = (u: number, x: number): Pt => inFront(fr, u, u, x, x)[0]!, out = Math.max(owner.overhang, owner.overhangGable) + 0.3, ends = new MeshBuilder();
    for (const [u, k] of [[0, 1], [w, -1]] as const) {
        const n = k > 0 ? fr.d : back(fr.d), e = u + k * 1e-4;
        face(ends, at(e, -s - out), at(e, -s), under, top, n);
        if (s < 0.02) continue;
        face(mb, at(e, -s), at(e, 0), floor, top, n);
        face(inside, at(u - k * T, -s), at(u - k * T, T), floor, under, back(n));
    }
    const parts: Part[] = [], ref = {kind: 'dormer' as const, id: dormer.id}, levelId = body.level.id;
    if (!ends.empty) parts.push({key: `dormer:${dormer.id}:r-ends`, ref: {...ref, part: 'ends'}, levelId, role: 'roof-trim', mesh: ends.build(), finish: fasciaCoat(owner)});
    if (s > 0.02) {
        const plate = new MeshBuilder(), z = step!.sill, ring = inFront(fr, 0, w, -s - (step!.outside ? 0 : 0.04), T / 2);
        plate.polygon(ring.map(p => [p.x, z, p.y] as V3), {normal: [0, 1, 0]});
        face(plate, ring[0]!, ring[1]!, level(fr, w, z - 0.05), level(fr, w, z), back(fr.n));
        parts.push({key: `dormer:${dormer.id}:r-way`, ref: {...ref, part: 'way'}, levelId: step!.levelId, role: 'floor', mesh: plate.build(), finish: step!.outside?.finish ?? SHEET});
    }
    return parts;
}

/** The walls to both sides of a cut in the slope and the one before it, and the sheet metal around its edge. The wall at its back is the front of a dormer. */
function cutWalls(body: RoofBody, fr: DormerFrame): Part[] {
    const {owner, step} = body, dormer = body.dormer!, w = dormer.width, T = DORMER_WALL, base = body.level.elevation, x0 = fr.cut!.x0 - fr.cut!.x1, FLAP = 0.13;
    const top = cuttersOf(solveRoof(owner, base, 'top')), under = cuttersOf(solveRoof(owner, base, 'under')), floor = level(fr, w, step!.floor - 0.02);
    const at = (u: number, x: number): Pt => inFront(fr, u, u, x, x)[0]!, mb = new MeshBuilder(), inside = new MeshBuilder(), sheet = new MeshBuilder();
    for (const [u, k] of [[0, 1], [w, -1]] as const) {
        const n = k > 0 ? fr.d : back(fr.d), v = u - k * T;
        face(mb, at(u, x0), at(u, 0), floor, top, n);
        face(inside, at(v, x0 - T), at(v, T), floor, under, back(n));
        // the end of the wall beside the one at the back
        face(inside, at(Math.min(u, v), T), at(Math.max(u, v), T), floor, under, fr.n);
    }
    face(mb, at(0, x0), at(w, x0), floor, top, fr.n);
    face(inside, at(-T, x0 - T), at(w + T, x0 - T), floor, under, back(fr.n));
    const thick = owner.thickness * Math.hypot(1, fr.m), plane = {...fr.plane, c: fr.plane.c + thick + 0.008};
    const lie = (u0: number, u1: number, a: number, b: number): void => sheet.polygon(inFront(fr, u0, u1, a, b).map(p => on(plane, p)), {normal: [-plane.a, 1, -plane.b]});
    lie(-FLAP, w + FLAP, x0 - FLAP, x0);
    lie(-FLAP, w + FLAP, 0, FLAP);
    lie(-FLAP, 0, x0, 0);
    lie(w, w + FLAP, x0, 0);
    // … and turned down over the edge; at the back it hides the thickness of the roof
    const rim = [cutter(inFront(fr, -1, w + 1, x0 - 1, 1), plane)], lower = (d: number): Cutter[] => [cutter(inFront(fr, -1, w + 1, x0 - 1, 1), {...plane, c: plane.c - d})], h = 0.004;
    face(sheet, at(h, x0), at(h, 0), lower(0.07), rim, fr.d);
    face(sheet, at(w - h, x0), at(w - h, 0), lower(0.07), rim, back(fr.d));
    face(sheet, at(0, x0 + h), at(w, x0 + h), lower(0.07), rim, fr.n);
    face(sheet, at(0, -h), at(w, -h), lower(thick + 0.03), rim, back(fr.n));
    const ref = {kind: 'dormer' as const, id: dormer.id}, levelId = body.level.id;
    return [
        {key: `dormer:${dormer.id}:r-sides`, ref: {...ref, part: 'cheeks'}, levelId, role: 'wall', mesh: mb.build(), finish: dormer.cheeks ?? DEFAULTS.wallOutside},
        {key: `dormer:${dormer.id}:r-sides-inside`, ref: {...ref, part: 'inside'}, levelId, role: 'roof-lining', mesh: inside.build(), finish: owner.lining ?? DEFAULTS.lining},
        {key: `dormer:${dormer.id}:r-sheet`, ref: {...ref, part: 'sheet'}, levelId, role: 'roof-trim', mesh: sheet.build(), finish: SHEET},
    ];
}

/**
 * A window lying in the roof: fixed frame and shaft, and — named as the parts of an opening are — the sash that swings
 * about its middle axis (`leaf1`, glass with part 'leaf') and the roller shutter above it (`shutter-box`, `shutter`).
 */
function roofWindow(fr: WindowFrame, body: RoofBody): Part[] {
    const win = fr.window, roof = body.owner;
    const lift = roof.thickness * Math.sqrt(1 + fr.m * fr.m);
    const topPlane: Plane = {...fr.plane, c: fr.plane.c + lift};
    // a frame of its own: x along the eave, y up the slope, z out of the roof
    const o = on(topPlane, fr.rect[0]!);
    const ex: V3 = [fr.d.x, 0, fr.d.y], ey = norm3([fr.n.x, fr.m, fr.n.y]);
    let ez = cross3(ex, ey);
    if (ez[1] < 0) ez = [-ez[0], -ez[1], -ez[2]];
    type Basis = {o: V3; x: V3; y: V3; z: V3};
    const world: Basis = {o, x: ex, y: ey, z: ez};
    const neg = (v: V3): V3 => [-v[0], -v[1], -v[2]];
    /** `grain`: the texture runs along that side of the box */
    const box = (mb: MeshBuilder, b: Basis, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, grain?: 'x' | 'y'): void => {
        const at = (x: number, y: number, z: number): V3 => add3(add3(add3(b.o, b.x, x), b.y, y), b.z, z);
        const c = (i: number): V3 => at(i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0);
        const face = (normal: V3, v: V3, ...at: number[]) => mb.polygon(at.map(c), {normal, ...(grain ? {axes: {u: b[grain], v}, uvOrigin: c(0)} : {})}), side = grain === 'x' ? b.y : b.x;
        face(b.z, side, 4, 5, 7, 6);
        face(neg(b.z), side, 0, 1, 3, 2);
        face(neg(b.y), b.z, 0, 1, 5, 4);
        face(b.y, b.z, 2, 3, 7, 6);
        face(neg(b.x), b.z, 0, 2, 6, 4);
        face(b.x, b.z, 1, 3, 7, 5);
    };
    const ring = (mb: MeshBuilder, b: Basis, x0: number, y0: number, x1: number, y1: number, bar: number, z0: number, z1: number): void => {
        box(mb, b, x0, y0, z0, x1, y0 + bar, z1, 'x');
        box(mb, b, x0, y1 - bar, z0, x1, y1, z1, 'x');
        box(mb, b, x0, y0 + bar, z0, x0 + bar, y1 - bar, z1, 'y');
        box(mb, b, x1 - bar, y0 + bar, z0, x1, y1 - bar, z1, 'y');
    };
    const W = win.width, H = win.height, OUT = 0.03, FIX = 0.04, SASH = 0.05;
    const frame = new MeshBuilder(), sash = new MeshBuilder(), glass = new MeshBuilder(), shaft = new MeshBuilder();
    // what moves is modelled around its node: the node stands in the middle of the window and is turned so that its
    // x axis runs along the eave; the slope is in the mesh
    const yaw = Math.atan2(-fr.d.y, fr.d.x);
    const toLocal = (v: V3): V3 => [v[0] * Math.cos(yaw) - v[2] * Math.sin(yaw), v[1], v[0] * Math.sin(yaw) + v[2] * Math.cos(yaw)];
    const ly = toLocal(ey), lz = toLocal(ez);
    const local = (x: number, y: number, z: number): Basis => ({o: add3(add3([x, 0, 0], ly, y), lz, z), x: [1, 0, 0], y: ly, z: lz});
    const pivot = add3(add3(add3(o, ex, W / 2), ey, H / 2), ez, 0.03);
    // the lower edge swings outwards: about the local x axis, in the sense that depends on which way the slope faces
    const sense = Math.sign(ly[2]) || 1;
    const state = Math.min(1, Math.max(0, win.open ?? 0));
    let swing: Pick<Part, 'node' | 'motion' | 'state'> = {node: {position: pivot, rotationY: yaw}, motion: {type: 'tilt', turn: sense * 0.75}, state};
    if (win.type === 'hatch') {
        // a kerb that stands up through a sheet between the tiles, and over it a light lid with one pane in a thin rim
        const RIM = 0.03, KERB = 0.075, LID = 0.028, over = 0.012;
        ring(frame, world, -0.11, -0.11, W + 0.11, H + 0.11, 0.11, -0.02, 0.012);
        ring(frame, world, 0, 0, W, H, 0.018, -0.02, KERB);
        const side = win.hinge === 'left' || win.hinge === 'right' ? win.hinge : null;
        // seen from the inside: is the left one where x begins?
        const begins = dot3(ex, cross3(ey, ez)) > 0 ? side === 'right' : side === 'left', hx = side ? (begins ? 0 : W) : W / 2, hy = side ? H / 2 : H;
        const lid = local(-hx, -hy, 0);
        ring(sash, lid, -over, -over, W + over, H + over, over + RIM, 0, LID);
        // what it is pushed up with and held open by
        box(sash, lid, W / 2 - 0.012, 0.03, -0.022, W / 2 + 0.012, Math.min(H - 0.05, 0.3), -0.012);
        box(glass, lid, RIM - 0.004, RIM - 0.004, 0.01, W - RIM + 0.004, H - RIM + 0.004, 0.016);
        const out = Math.sign(dot3(cross3(ly, [1, 0, 0]), lz)) || 1;
        swing = {
            node: {position: add3(add3(add3(o, ex, hx), ey, hy), ez, KERB), rotationY: yaw}, state,
            motion: side ? {type: 'tilt', turn: (begins ? 1 : -1) * out * 1.75, axis: ly} : {type: 'tilt', turn: sense * 1.05},
        };
    } else {
        const mid = local(-W / 2, -H / 2, -0.03);
        ring(frame, world, -OUT, -OUT, W + OUT, H + OUT, OUT + FIX, -0.02, 0.05);
        ring(sash, mid, FIX + 0.004, FIX + 0.004, W - FIX - 0.004, H - FIX - 0.004, SASH, 0, 0.065);
        box(glass, mid, FIX + SASH, FIX + SASH, 0.022, W - FIX - SASH, H - FIX - SASH, 0.042);
    }
    // the shaft through the roof, to where the opening is on the inside
    const outer = fr.rect.map(p => on(topPlane, p)), inner = fr.inner.map(p => on(fr.plane, p)), into = add3(o, ex, W / 2);
    outer.forEach((p, i) => {
        const k = (i + 1) % 4, a = inner[i]!, across = cross3(sub3(outer[k]!, p), sub3(a, p));
        shaft.polygon([a, inner[k]!, outer[k]!, p], {normal: dot3(across, sub3(add3(into, ey, H / 2), p)) < 0 ? neg(across) : across});
    });
    const ref = {kind: 'roofWindow' as const, id: win.id}, levelId = body.level.id;
    const dark = roofWindowCoat(win);
    const parts: Part[] = [
        {key: `roofWindow:${win.id}:frame`, ref: {...ref, part: 'frame'}, levelId, role: 'frame', mesh: frame.build(), finish: dark},
        {key: `roofWindow:${win.id}:leaf1`, ref: {...ref, part: 'leaf'}, levelId, role: 'leaf', mesh: sash.build(), finish: dark, ...swing},
        {key: `roofWindow:${win.id}:leaf1-glass`, ref: {...ref, part: 'leaf'}, levelId, role: 'glass', mesh: glass.build(), finish: GLASS, ...swing},
        {key: `roofWindow:${win.id}:shaft`, ref: {...ref, part: 'shaft'}, levelId, role: 'roof-lining', mesh: shaft.build(), finish: roof.lining ?? DEFAULTS.lining},
    ];
    const sh = win.shutter;
    if (sh) {
        // a roller shutter (or an awning blind) in a box above the window; it is wound up into the box
        const closed = Math.min(1, Math.max(0, sh.closed ?? 0)), BOX = 0.11;
        const housing = new MeshBuilder(), curtain = new MeshBuilder();
        box(housing, world, -OUT, H + OUT, 0, W + OUT, H + OUT + BOX, 0.1);
        for (const x of [-OUT, W + OUT - 0.025]) box(housing, world, x, -OUT, 0.05, x + 0.025, H + OUT, 0.085);
        const top = add3(add3(add3(o, ex, W / 2), ey, H + OUT), ez, 0.068);
        const hang = local(-W / 2, -(H + 2 * OUT), -0.006);
        const run = H + 2 * OUT, slats = sh.kind === 'awning' ? 1 : Math.max(2, Math.round(run / 0.055));
        for (let i = 0; i < slats; i++) box(curtain, hang, 0, (run * i) / slats + (slats > 1 ? 0.002 : 0), 0, W, (run * (i + 1)) / slats, 0.012);
        const color = sh.color ? coatColor(sh.color) : '#5a5f63';
        parts.push(
            {key: `roofWindow:${win.id}:shutter-box`, ref: {...ref, part: 'shutter'}, levelId, role: 'frame', mesh: housing.build(), finish: {material: 'metal-painted', color: win.frameColor ? coatColor(win.frameColor) : color}},
            {
                key: `roofWindow:${win.id}:shutter`, ref: {...ref, part: 'shutter'}, levelId, role: 'shutter', mesh: curtain.build(),
                finish: sh.kind === 'awning' ? {material: 'fabric', color} : {material: 'metal-painted', color},
                node: {position: top, rotationY: yaw}, motion: {type: 'roll', by: [ly[0] * run, ly[1] * run, ly[2] * run]}, state: 1 - closed,
            },
        );
    }
    return parts;
}

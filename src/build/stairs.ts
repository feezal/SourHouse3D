// stairs and the holes they need in the floor above
import type {Finish, HomeDoc, Id, Level, Pt, Stair} from '../model/types.ts';
import type {Part} from './types.ts';
import type {BuildContext} from './house.ts';
import type {MeshData, V3} from '../geom/mesh.ts';
import {MeshBuilder} from '../geom/mesh.ts';
import {add, cross, dist, dot, leftOf, lerp, mul, norm, rotate, sub} from '../geom/vec.ts';
import {gapRange, spreadBars, type GapRange} from '../geom/bars.ts';
import {itemType} from '../catalog/index.ts';
import {Path, STAIR, layoutStair, stairHoleOf, stairLayoutOf} from '../geom/stairs.ts';
import type {StairLayout} from '../geom/stairs.ts';
import {cylinder, extrude, roundedBox, sweep} from '../catalog/kit/index.ts';
import type {P2} from '../catalog/kit/index.ts';
import {railingCoat} from '../model/coats.ts';
import {floorToFloor, levelAbove, levelOf} from '../model/doc.ts';
import {clearOf, isFolding} from '../geom/folding-stair.ts';
import {groundAt} from '../geom/terrain.ts';
import {gardenStepParts} from './garden-steps.ts';
import {foldingParts, ladderSides} from './folding-stair.ts';

export function buildStairs({doc, cache, parts}: BuildContext): void {
    for (const s of Object.values(doc.stairs)) {
        const level = levelOf(doc, s.levelId);
        if (!level || s.hidden) continue;
        if (s.garden) {
            const l = stairLayoutOf(doc, s), ground = groundAt(doc), flat = Math.min(doc.site.groundElevation, level.elevation + (l.base ?? 0)), low = (p: Pt): number => (ground ? ground.height(p) : flat);
            parts.push(...cache.get(`stair:${s.id}`, [s, level, l, ground], () => [...gardenStepParts(s, l, level.elevation, low), ...gardenRailing(s, l, level)]));
            continue;
        }
        const above = levelAbove(doc, level.id)?.id;
        parts.push(...isFolding(s) ? cache.get(`stair:${s.id}`, [s, level, floorToFloor(doc, level.id), above], () => foldingParts(s, floorToFloor(doc, level.id), clearOf(doc, level.id), level, above))
            : cache.get(`stair:${s.id}`, [s, level, floorToFloor(doc, level.id)], () => partsOf(s, stairLayoutOf(doc, s), level)));
    }
}
/** The railing of garden steps is that of any stair, standing where they begin. */
function gardenRailing(s: Stair, l: StairLayout, level: Pick<Level, 'id' | 'elevation'>): Part[] {
    if (s.railing === 'none') return [];
    const plain: Stair = {...s, style: 'solid', rise: Math.max(0.1, l.rise), steps: l.facts.steps};
    return partsOf(plain, layoutStair(plain, l.rise), {id: level.id, elevation: level.elevation + (l.base ?? 0)}).filter(p => p.ref.part === 'railing');
}
/** level id → holes in ITS floor slab (cut by the stairs that arrive there) */
export function stairHoles(doc: HomeDoc): Record<Id, Pt[][]> {
    const out: Record<Id, Pt[][]> = {};
    for (const stair of Object.values(doc.stairs)) {
        // not built: then the floor above has no hole for it either
        if (stair.hidden) continue;
        const hole = stairHoleOf(doc, stair), i = doc.levels.findIndex(l => l.id === stair.levelId);
        if (hole) (out[doc.levels[i + 1]!.id] ??= []).push(hole);
    }
    // imported stairs are furniture that says which hole it needs, if it reaches the ceiling
    for (const item of Object.values(doc.items)) {
        const holes = itemType(item.type)?.hole;
        if (!holes || item.hidden) continue;
        const i = doc.levels.findIndex(l => l.id === item.levelId), above = doc.levels[i + 1];
        if (!above || doc.levels[i]!.elevation + item.elevation + item.h < above.elevation - above.slab - 0.01) continue;
        for (const h of holes) {
            (out[above.id] ??= []).push(h.map(p => {
                const q = rotate({x: (item.mirrored ? 0.5 - p.x : p.x - 0.5) * item.w, y: (p.y - 0.5) * item.d}, item.rotation);
                return {x: item.x + q.x, y: item.y + q.y};
            }));
        }
    }
    return out;
}
export const stairParts = (stair: Stair, rise: number, level: Pick<Level, 'id' | 'elevation'>): Part[] => isFolding(stair) ? foldingParts(stair, rise, rise - 0.25, level) : partsOf(stair, layoutStair(stair, rise), level);

const WHITE: Finish = {material: 'lacquer', color: '#f1efea'}, STEEL: Finish = {material: 'metal-painted', color: '#3b3e41'};
const CONCRETE: Finish = {material: 'plaster', color: '#e9e6df'};
const RAIL = 0.9, NOSE = 0.03;
/** a railing's bars and posts */
const BAR = 0.012, POST = 0.04;

/** What the stair's structure and risers look like when nothing is chosen. */
export const stairStructure = (s: Stair): Finish => s.preset === 'folding' ? ladderSides(s) : s.structure ?? (s.style === 'solid' ? CONCRETE : s.style === 'open' ? STEEL : WHITE);
export const stairRisers = (s: Stair): Finish => s.risers ?? (s.style === 'solid' ? stairStructure(s) : WHITE);

/** One edge of the stair: its line, the way into the stair, and the slope that goes through the front edges of the steps. */
class Side {
    readonly path: Path;
    /** 0 = left, 1 = right */
    readonly k: 0 | 1;
    readonly #z: number[];
    readonly #step: number;
    /** the stair begins or ends with a turn around this side: here is the newel, and the way in or out lies along the edge */
    readonly #newel: readonly [boolean, boolean];
    constructor(layout: StairLayout, k: 0 | 1) {
        this.k = k;
        this.path = new Path(k === 0 ? layout.left : layout.right);
        const {pts} = this.path, along = ([a, b]: readonly [Pt, Pt], p: Pt | undefined, q: Pt | undefined) => !!p && !!q && Math.abs(cross(norm(sub(b, a)), norm(sub(q, p)))) < 0.1;
        const first = layout.steps[0], last = layout.steps.at(-1);
        this.#newel = [!!first && along(first.front, pts[0], pts[1]), !!last && along(last.back, pts.at(-2), pts.at(-1))];
        const L = this.path.length, knots: [number, number][] = [];
        layout.steps.forEach((s, i) => {
            knots.push([s.at[k], s.z]);
            // level along a landing, up again within one step's length
            const next = layout.steps[i + 1]?.at[k] ?? L;
            if (s.kind === 'landing') knots.push([Math.max(s.at[k], next - 0.28), s.z]);
        });
        knots.push([L, layout.rise]);
        const n = Math.max(1, Math.ceil(L / 0.03));
        let z = Array.from({length: n + 1}, (_, i) => {
            const s = (L * i) / n, j = Math.max(1, knots.findIndex(q => q[0] >= s - 1e-9));
            const [a, b] = [knots[j - 1]!, knots[j]!];
            return b[0] - a[0] < 1e-6 ? b[1] : a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]);
        });
        // a rail or a string is one bent line, not a chain of straight bits
        for (let pass = 0; pass < 3; pass++) {
            z = z.map((_, i) => {
                const m = Math.min(4, i, n - i);
                let sum = 0;
                for (let q = -m; q <= m; q++) sum += z[i + q]!;
                return sum / (2 * m + 1);
            });
        }
        this.#z = z;
        this.#step = L / n;
    }
    /** the height of the line through the front edges */
    nose(s: number): number {
        const i = Math.min(this.#z.length - 2, Math.max(0, Math.floor(s / (this.#step || 1)))), t = Math.min(1, Math.max(0, s / (this.#step || 1) - i));
        return this.#z[i]! + (this.#z[i + 1]! - this.#z[i]!) * t;
    }
    /** Is there a newel at this place, where a step reaches the very end of the edge? */
    newel(s: number): boolean {
        return (this.#newel[0] && s < 1e-6) || (this.#newel[1] && s > this.path.length - 1e-6);
    }
    /** `d` inside the edge; at a corner on the mitre */
    in(s: number, d: number): Pt {
        const {pts, at} = this.path, n = pts.length;
        const j = at.findIndex(q => Math.abs(q - s) < 1e-6);
        const normal = (i: number): Pt => mul(leftOf(norm(sub(pts[i + 1]!, pts[i]!))), this.k === 0 ? -1 : 1);
        const mitre = (k: number): Pt => {
            const a = normal(Math.max(0, k - 1)), b = normal(Math.min(n - 2, k)), m = add(a, b), l = dot(m, m);
            // a hairpin has no mitre
            return add(pts[k]!, l < 0.2 ? mul(a, d) : mul(m, (2 * d) / l));
        };
        if (n < 2) return pts[0]!;
        if (j < 0) {
            const i = Math.min(n - 2, Math.max(0, at.findIndex(q => q > s) - 1));
            const p = add(this.path.point(s), mul(normal(i), d)), u = norm(sub(pts[i + 1]!, pts[i]!));
            // next to an outer corner the inset edge begins or ends only at the mitre: beyond it the line would fold back
            for (const [k, way] of [[i, 1], [i + 1, -1]] as const) if (k > 0 && k < n - 1) {
                const q = mitre(k);
                if (dot(sub(q, p), u) * way > 0) return q;
            }
            return p;
        }
        return mitre(j);
    }
    /**
     * Where the nose of a step that begins at `s` ends, from the front edge's end: `out` before that edge, and along the side of
     * the stair, because straight before a slanting step it would come out through the string. `up` is square to the front edge;
     * `behind`: how far the end lies behind that edge, because it is set in from the side.
     */
    noseOf(s: number, up: Pt, out: number, behind: number): Pt {
        const plain = mul(up, -out), {pts, at} = this.path;
        if (s < 1e-6 || pts.length < 2) return plain;
        const i = Math.max(1, at.findIndex(q => q >= s - 1e-6)), d = norm(sub(pts[i]!, pts[i - 1]!)), c = dot(d, up);
        // not round a corner, and not far along where the edge runs almost like the front does
        let k = i - 1;
        while (k > 0 && dot(norm(sub(pts[k]!, pts[k - 1]!)), d) > 0.8) k--;
        // and no farther than the string beside it, 5 cm over the front edges, still covers it: around a newel that is steep
        const steep = Math.max(1e-3, (this.nose(s) - this.nose(s - 0.03)) / 0.03);
        const slant = Math.max(0.35, c);
        return mul(d, -Math.min(s - at[k]!, Math.max(0, behind) / slant + Math.min(out / slant, 0.03 / steep)));
    }
    /** Lengths along the edge: all its corners and enough in between; nothing so near a corner that an inset would fold. */
    stations(step: number, keep = 0.06): number[] {
        const {pts, at} = this.path, L = this.path.length, n = Math.max(1, Math.round(L / step));
        const sharp = at.filter((_, i) => {
            if (i === 0 || i === pts.length - 1) return true;
            const u = norm(sub(pts[i]!, pts[i - 1]!)), v = norm(sub(pts[i + 1]!, pts[i]!));
            return Math.abs(cross(u, v)) > 0.3 || dot(u, v) < 0;
        });
        const between = [...at, ...Array.from({length: n + 1}, (_, i) => (L * i) / n)].filter(s => sharp.every(q => Math.abs(q - s) > keep || q === s));
        const out: number[] = [];
        for (const s of [...sharp, ...between].toSorted((a, b) => a - b)) if (!out.length || s - out.at(-1)! > 1e-4) out.push(s);
        return out;
    }
}

function partsOf(stair: Stair, layout: StairLayout, level: Pick<Level, 'id' | 'elevation'>): Part[] {
    const parts: Part[] = [], base = level.elevation;
    if (!layout.steps.length) return parts;
    const emit = (part: string, role: Part['role'], finish: Finish, b: MeshBuilder) => {
        if (b.empty) return;
        const up = new MeshBuilder();
        up.append(b.build(), p => [p[0], p[1] + base, p[2]]);
        parts.push({key: `stair:${stair.id}:${part}`, ref: {kind: 'stair', id: stair.id, part}, levelId: level.id, role, finish, mesh: up.build()});
    };
    const sides = [new Side(layout, 0), new Side(layout, 1)] as const;
    const solid = stair.style === 'solid', open = stair.style === 'open', spiral = stair.preset === 'spiral';
    const string = solid ? 0 : open ? 0.015 : 0.045;
    // which sides have a string: a spiral stair hangs on its pole
    const strings = solid ? [] : spiral ? sides.filter(s => s.k !== inner(stair)) : [...sides];
    const thick = solid ? 0.02 : open ? 0.05 : STAIR.tread;

    // treads: with a nose, ending inside the strings
    const treads = new MeshBuilder(), risers = new MeshBuilder(), body = new MeshBuilder(), rails = new MeshBuilder();
    const all = layout.steps;
    all.forEach((s, i) => {
        const next = all[i + 1]?.at ?? [sides[0].path.length, sides[1].path.length];
        const edge = (side: Side, a: number, b: number): Pt[] => {
            const d = strings.includes(side) ? string / 2 : solid ? 0 : 0.002;
            const inside = side.path.at.filter(q => q > a + 1e-5 && q < b - 1e-5);
            return [a, ...inside, b].map(q => side.in(q, side.newel(q) ? 0 : d));
        };
        const l = edge(sides[0], s.at[0], next[0]), r = edge(sides[1], s.at[1], next[1]);
        const front = norm(sub(r[0]!, l[0]!)), down = leftOf(front), out = solid && stair.risers === undefined ? 0 : NOSE;
        const nose = [r[0]!, l[0]!].map((p, k) => add(p, sides[k ? 0 : 1].noseOf(s.at[k ? 0 : 1], down, out, dot(sub(p, s.front[k ? 0 : 1]), down))));
        plate(treads, tidy([...l, ...r.toReversed(), ...nose]), s.z - thick, thick, front);
    });
    emit('treads', 'stair', stair.treads, treads);

    // risers, the last one up to the floor above
    if (!open && (!solid || stair.risers)) {
        const d = 0.018;
        for (let i = 0; i <= all.length; i++) {
            const s = all[i], [a, b] = s ? s.front : all.at(-1)!.back, low = i === 0 ? 0 : all[i - 1]!.z - (s && !solid ? thick : 0), high = s ? s.z - thick : layout.rise - 0.002;
            if (!a || !b || dist(a, b) < 0.05) continue;
            const u = norm(sub(b, a)), back = mul(leftOf(u), d), c = string / 2, p = add(a, mul(u, c)), q = sub(b, mul(u, c));
            // under the nose, and down behind the step below: both have round edges, and one saw through between them. The last one stands in front of the slab's edge, and on concrete all of them do
            const shift = s && !solid ? {x: 0, y: 0} : mul(back, -1);
            plate(risers, [p, q, add(q, back), add(p, back)].map(v => add(v, shift)), low, high - low, u);
        }
        emit('risers', 'stair', stairRisers(stair), risers);
    }

    if (solid) concrete(body, layout, sides, thick);
    for (const s of strings) {
        // below the treads by a hand, above them by a little; never through either floor
        ribbon(body, s.stations(0.12).map(q => {
            const z = s.nose(q);
            return {a: s.in(q, 0), b: s.in(q, string), top: Math.min(z + 0.05, layout.rise), bottom: Math.max(0, z - (open ? 0.2 : 0.27))};
        }), s.k === 0);
    }
    const seg = stair.segments.find(q => q.type === 'turn');
    if (spiral && seg?.type === 'turn') {
        const s = sides[inner(stair)], m = s.path, c = centreOf(m.pts);
        body.append(cylinder(Math.max(0.04, seg.radius + 0.005), layout.rise + RAIL + 0.05, {seg: 28, edge: 0.01}), p => [p[0] + c.x, p[1], p[2] + c.y]);
    }
    emit('structure', 'stair', stairStructure(stair), body);

    if (stair.railing !== 'none') {
        const hand = new MeshBuilder();
        for (const s of railed(stair, sides)) {
            if (stair.handrail) handrail(rails, hand, s);
            else railing(rails, hand, layout, s, solid || !strings.includes(s), stair.barGap);
        }
        const finish = railingCoat(stair);
        emit('railing', 'railing', finish, rails);
        emit('handrail', 'railing', stair.railingColor ? finish : {...stair.treads, rotation: 0}, hand);
    }
    return parts;
}
/** The sides with a railing; a spiral stair has its pole on the inner one. */
const railed = (stair: Stair, sides: readonly Side[]): Side[] => sides.filter(s =>
    (stair.railing === 'both' || stair.railing === (s.k === 0 ? 'left' : 'right')) && s.path.length >= 0.3 && !(stair.preset === 'spiral' && s.k === inner(stair)));
/** Which side a turned stair winds around. */
const inner = (stair: Stair): 0 | 1 => ((stair.segments.find(s => s.type === 'turn') as {angle: number} | undefined)?.angle ?? 0) < 0 ? 0 : 1;
/** The middle of an arc given as a polyline. */
function centreOf(pts: readonly Pt[]): Pt {
    const a = pts[0]!, b = pts[Math.floor(pts.length / 3)]!, c = pts[Math.floor((2 * pts.length) / 3)]!;
    const m = lerp(a, b, 0.5), n = lerp(b, c, 0.5), u = leftOf(sub(b, a)), v = leftOf(sub(c, b)), den = cross(u, v);
    return Math.abs(den) < 1e-12 ? a : add(m, mul(u, cross(sub(n, m), v) / den));
}
function tidy(poly: Pt[]): Pt[] {
    return poly.filter((p, i) => dist(p, poly[(i + 1) % poly.length]!) > 1e-4);
}

/** A flat plate from `z` up, its texture along `dir`. */
function plate(b: MeshBuilder, poly: readonly Pt[], z: number, h: number, dir: Pt): void {
    if (h < 1e-3 || poly.length < 3) return;
    const o = poly[0]!, side = {x: -dir.y, y: dir.x};
    const flat = poly.map((p): P2 => [dot(sub(p, o), dir), dot(sub(p, o), side)]);
    const m = extrude(flat, h, {axis: 'y', r: Math.min(0.004, h / 4), seg: 1});
    b.append(m, p => [o.x + dir.x * p[0] + side.x * p[2], z + p[1], o.y + dir.y * p[0] + side.y * p[2]], n => [dir.x * n[0] + side.x * n[2], n[1], dir.y * n[0] + side.y * n[2]]);
}

interface Rib { a: Pt; b: Pt; top: number; bottom: number }
/** A board on edge that follows a line and climbs with it. `left`: b lies to the right of the way up. */
function ribbon(out: MeshBuilder, ribs: readonly Rib[], left: boolean): void {
    let run = 0;
    const quad = (p: V3[], n: V3, uv: [number, number][]) => {
        const i = p.map((q, k) => out.vertex(q, n, ...uv[k]!));
        const e = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], u = e(p[0]!, p[1]!), v = e(p[0]!, p[2]!);
        const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const f = c[0]! * n[0] + c[1]! * n[1] + c[2]! * n[2] >= 0;
        for (const [x, y, z] of [[0, 1, 2], [0, 2, 3]] as const) out.triangle(i[x]!, i[f ? y : z]!, i[f ? z : y]!);
    };
    const v3 = (p: Pt, y: number): V3 => [p.x, y, p.y];
    ribs.forEach((q, i) => {
        const r = ribs[i + 1];
        if (!r) return;
        const d = norm(sub(r.a, q.a)), n = mul(leftOf(d), left ? 1 : -1), l = dist(q.a, r.a), u0 = run, u1 = (run += l);
        const uv = (a: Rib, u: number): [number, number][] => [[u, a.bottom], [u, a.top]];
        const [[q0, q1], [r0, r1]] = [uv(q, u0), uv(r, u1)] as [[[number, number], [number, number]], [[number, number], [number, number]]];
        quad([v3(q.a, q.bottom), v3(r.a, r.bottom), v3(r.a, r.top), v3(q.a, q.top)], [n.x, 0, n.y], [q0, r0, r1, q1]);
        quad([v3(q.b, q.bottom), v3(r.b, r.bottom), v3(r.b, r.top), v3(q.b, q.top)], [-n.x, 0, -n.y], [q0, r0, r1, q1]);
        const w = dist(q.a, q.b);
        for (const up of [1, -1]) {
            const za = up > 0 ? q.top : q.bottom, zb = up > 0 ? r.top : r.bottom, k = l > 1e-6 ? (zb - za) / l : 0, h = Math.hypot(1, k);
            quad([v3(q.a, za), v3(r.a, zb), v3(r.b, zb), v3(q.b, za)], [(-d.x * k * up) / h, up / h, (-d.y * k * up) / h], [[u0, 0], [u1, 0], [u1, w], [u0, w]]);
        }
    });
    for (const [e, next, sign] of [[ribs[0], ribs[1], -1], [ribs.at(-1), ribs.at(-2), -1]] as const) {
        if (!e || !next) continue;
        const d = mul(norm(sub(next.a, e.a)), sign), w = dist(e.a, e.b);
        quad([v3(e.a, e.bottom), v3(e.b, e.bottom), v3(e.b, e.top), v3(e.a, e.top)], [d.x, 0, d.y], [[0, e.bottom], [w, e.bottom], [w, e.top], [0, e.top]]);
    }
}

type Rung = [{p: Pt; z: number}, {p: Pt; z: number}];
/** A stair of concrete: steps on a slab that climbs with them, plastered below. */
function concrete(b: MeshBuilder, layout: StairLayout, sides: readonly [Side, Side], cover: number): void {
    const each = layout.steps[0]?.z ?? 0.17;
    const rungs: Rung[] = [];
    const under = (side: Side, s: number) => Math.max(0, side.nose(s) - each - 0.17);
    layout.steps.forEach((s, i) => {
        const next = layout.steps[i + 1]?.at ?? [sides[0].path.length, sides[1].path.length] as [number, number];
        const top = s.z - cover, low = i === 0 ? 0 : layout.steps[i - 1]!.z - cover;
        // both edges are divided alike, corners of either among them: so the underside is one ruled surface without folds
        const n = Math.max(1, Math.ceil(Math.max(next[0] - s.at[0], next[1] - s.at[1]) / 0.08)), corner = ([0, 1] as const).flatMap(k =>
            sides[k].path.at.map(q => (q - s.at[k]) / (next[k] - s.at[k] || 1)).filter(q => q > 1e-3 && q < 1 - 1e-3));
        const shares = [...Array.from({length: n + 1}, (_, j) => j / n).filter(q => q === 0 || q === 1 || corner.every(c => Math.abs(c - q) > 1e-3)), ...corner].toSorted((x, y) => x - y);
        const line = (k: 0 | 1): Rung[0][] => shares.map(t => s.at[k] + (next[k] - s.at[k]) * t)
            .map(q => ({p: sides[k].path.point(q), z: Math.min(top - 0.02, under(sides[k], q))}));
        const l = line(0), r = line(1), v = (p: Pt, z: number): V3 => [p.x, z, p.y];
        const ring = [...l, ...r.toReversed()].filter((q, j, a) => dist(q.p, a[(j + 1) % a.length]!.p) > 1e-5);
        b.polygon(ring.map(q => v(q.p, top)), {normal: [0, 1, 0]});
        for (const [pts, sign] of [[l, 1], [r, -1]] as const) {
            for (let j = 1; j < pts.length; j++) {
                const p = pts[j - 1]!, q = pts[j]!;
                if (dist(p.p, q.p) < 1e-5) continue;
                const n = mul(leftOf(norm(sub(q.p, p.p))), sign);
                b.polygon([v(p.p, p.z), v(q.p, q.z), v(q.p, top), v(p.p, top)], {normal: [n.x, 0, n.y]});
            }
        }
        const face = (p: Pt, q: Pt, z0: [number, number], z1: number, sign: number) => {
            const n = mul(leftOf(norm(sub(q, p))), sign);
            b.polygon([v(p, z0[0]), v(q, z0[1]), v(q, z1), v(p, z1)], {normal: [n.x, 0, n.y]});
        };
        face(s.front[0], s.front[1], [low, low], top, -1);
        if (i === 0) face(s.front[0], s.front[1], [0, 0], top, -1);
        if (i === layout.steps.length - 1) {
            face(s.back[0], s.back[1], [l.at(-1)!.z, r.at(-1)!.z], top, 1);
            face(s.back[0], s.back[1], [top, top], layout.rise - 0.002, -1);
        }
        // the next step begins where this one ends
        rungs.push(...l.map((p, j): Rung => [p, r[j]!]).slice(i ? 1 : 0));
    });
    // The underside winds like a screw in a turn: small pieces between the rungs from edge to edge, shaded as one surface.
    const v = (q: Rung[0]): V3 => [q.p.x, q.z, q.p.y], less = (x: V3, y: V3): V3 => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
    const square = (x: V3, y: V3): V3 => {
        const c: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], h = Math.hypot(...c) * (c[1] > 0 ? -1 : 1);
        return Math.abs(h) < 1e-9 ? [0, -1, 0] : [c[0] / h, c[1] / h, c[2] / h];
    };
    const at = rungs.map((q, j) => {
        const before = rungs[Math.max(0, j - 1)]!, after = rungs[Math.min(rungs.length - 1, j + 1)]!, across = less(v(q[1]), v(q[0]));
        return ([0, 1] as const).map(k => {
            const [own, other] = [k, 1 - k].map(e => less(v(after[e]!), v(before[e]!))) as [V3, V3];
            // at a newel the edge stands still or runs along the rung: there it is the other end that shows the way
            const turns = Math.abs(across[0] * own[2] - across[2] * own[0]) > 0.2 * Math.hypot(across[0], across[2]) * Math.hypot(own[0], own[2]);
            const n = square(across, turns && Math.hypot(...own) > 1e-3 ? own : other);
            return b.vertex(v(q[k]), n, q[k].p.x, q[k].p.y);
        }) as [number, number];
    });
    for (let j = 1; j < rungs.length; j++) {
        const [p, q] = [rungs[j - 1]!, rungs[j]!], [m, n] = [at[j - 1]!, at[j]!];
        // seen from below
        const put = (x: Rung[0], y: Rung[0], z: Rung[0], i: [number, number, number]) => {
            const c = cross(sub(y.p, x.p), sub(z.p, x.p));
            if (Math.abs(c) > 1e-9) b.triangle(i[0], i[c > 0 ? 1 : 2], i[c > 0 ? 2 : 1]);
        };
        // where one gets off at the long side the last rung lies along the edge: over the wrong diagonal a slit would stay open there
        const flat = (x: Rung[0], y: Rung[0], z: Rung[0]) => Math.abs(cross(sub(y.p, x.p), sub(z.p, x.p)));
        if (Math.min(flat(p[0], p[1], q[0]), flat(p[1], q[1], q[0])) >= Math.min(flat(p[0], p[1], q[1]), flat(p[0], q[1], q[0]))) {
            put(p[0], p[1], q[0], [m[0], m[1], n[0]]);
            put(p[1], q[1], q[0], [m[1], n[1], n[0]]);
        } else {
            put(p[0], p[1], q[1], [m[0], m[1], n[1]]);
            put(p[0], q[1], q[0], [m[0], n[1], n[0]]);
        }
    }
}

/** how far inside the edge a railing stands */
const inset = (onSteps: boolean): number => (onSteps ? 0.05 : 0.0225);
/** Where a railing has a post. */
function railingCorners({path: {at, pts}}: Side): number[] {
    return at.filter((_, i) => i === 0 || i === at.length - 1 || dot(norm(sub(pts[i]!, pts[i - 1]!)), norm(sub(pts[i + 1]!, pts[i]!))) < 0.8);
}
function clearGaps(side: Side, d: number, posts: readonly number[], bars: readonly number[]): number[] {
    const all = [...posts.map(at => ({at, w: POST})), ...bars.map(at => ({at, w: BAR}))].toSorted((a, b) => a.at - b.at);
    return all.slice(1).map((q, i) => Math.max(0, dist(side.in(q.at, d), side.in(all[i]!.at, d)) - (q.w + all[i]!.w) / 2));
}
/** Where between them a bar stands. Without a wish they are 12 cm from middle to middle along the edge of the stair. */
function railingBars(side: Side, d: number, corners: readonly number[], gap: number | undefined): number[] {
    const out: number[] = [];
    for (let i = 1; i < corners.length; i++) {
        const a = corners[i - 1]!, e = corners[i]!;
        if (gap === undefined) {
            const n = Math.max(1, Math.ceil((e - a) / 0.12));
            for (let j = 1; j < n; j++) out.push(a + ((e - a) * j) / n);
            continue;
        }
        // evenly along the line they stand on: beside a curved edge that is longer or shorter than the edge
        const fine = Math.ceil((e - a) / 0.01), at = [...side.path.at.filter(s => s > a + 1e-5 && s < e - 1e-5), ...Array.from({length: fine + 1}, (_, j) => a + ((e - a) * j) / fine)].toSorted((x, y) => x - y);
        const run = [0];
        for (let j = 1; j < at.length; j++) run.push(run[j - 1]! + dist(side.in(at[j - 1]!, d), side.in(at[j]!, d)));
        const place = (g: number): number[] => spreadBars(POST / 2, run.at(-1)! - POST / 2, BAR, g).map(x => {
            const m = x + BAR / 2, j = Math.max(1, run.findIndex(v => v >= m)), t = (m - run[j - 1]!) / (run[j]! - run[j - 1]! || 1);
            return at[j - 1]! + (at[j]! - at[j - 1]!) * t;
        });
        let bars = place(gap);
        // a bend is a chain of short straight bits, whose corners move a bar by a hair: then one more is needed
        for (let k = 1; k < 8 && clearGaps(side, d, [a, e], bars).some(g => g > gap + 1e-6); k++) bars = place(gap * (1 - k * 0.02));
        out.push(...bars);
    }
    return out;
}
/** The clear gaps between the bars of a stair's railing, as they are built. */
export function stairGaps(doc: HomeDoc, stair: Stair): GapRange | null {
    const layout = stairLayoutOf(doc, stair), out: number[] = [];
    if (!layout.steps.length || stair.railing === 'none' || stair.handrail) return null;
    for (const s of railed(stair, [new Side(layout, 0), new Side(layout, 1)])) {
        const d = inset(stair.style === 'solid'), corners = railingCorners(s);
        out.push(...clearGaps(s, d, corners, railingBars(s, d, corners, stair.barGap)));
    }
    return gapRange(out);
}

/** A round handrail 90 cm over the front edges, on brackets that reach to the side as far as the stair goes: to the wall, if there is one. */
function handrail(b: MeshBuilder, hand: MeshBuilder, side: Side): void {
    const r = 0.021, d = 0.05, L = side.path.length;
    const at = (s: number, inside: number, z: number): V3 => {
        const p = side.in(s, inside);
        return [p.x, side.nose(s) + z, p.y];
    };
    hand.append(sweep(side.stations(0.06, 0.08).map(s => at(s, d, RAIL - r)), r, {sides: 14}));
    // none in a corner, where the wall is not beside it
    const corners = side.path.at.slice(1, -1), n = Math.max(1, Math.round((L - 0.3) / 0.9));
    for (let i = 0; i <= n; i++) {
        const s = 0.15 + ((L - 0.3) * i) / n;
        if (s < 0 || s > L || corners.some(c => Math.abs(c - s) < 0.06)) continue;
        b.append(sweep([at(s, d, RAIL - 2 * r), at(s, d, RAIL - r - 0.065), at(s, 0, RAIL - r - 0.085)], 0.006, {sides: 8}));
    }
}
/** Posts at the ends and corners, thin bars as far apart as wanted, a round handrail 90 cm over the front edges. */
function railing(b: MeshBuilder, hand: MeshBuilder, layout: StairLayout, side: Side, onSteps: boolean, gap: number | undefined): void {
    const d = inset(onSteps), L = side.path.length, r = 0.021;
    const foot = (s: number): number => {
        if (!onSteps) return side.nose(s);
        const i = layout.steps.findLastIndex(q => q.at[side.k] <= s + 1e-6);
        return layout.steps[Math.max(0, i)]!.z - 0.01;
    };
    const stations = side.stations(0.06, 0.08);
    const line = stations.map((s): V3 => {
        const p = side.in(s, d);
        return [p.x, side.nose(s) + RAIL - r, p.y];
    });
    hand.append(sweep(line, r, {sides: 14}));
    // upright, and so is the grain of wooden ones
    const put = (m: MeshData, p: Pt, y: number) => b.append({...m, uvs: m.uvs.map((_, i) => m.uvs[i ^ 1]!)}, q => [q[0] + p.x, q[1] + y, q[2] + p.y]);
    const corners = railingCorners(side);
    for (const s of corners) {
        const low = s === 0 ? 0 : s === L ? side.nose(s) - 0.25 : foot(s);
        put(roundedBox([POST, side.nose(s) + RAIL - r - low, POST], 0.003, 1), side.in(s, d), low);
    }
    for (const s of railingBars(side, d, corners, gap)) {
        const low = foot(s);
        put(cylinder(BAR / 2, side.nose(s) + RAIL - r - low, {seg: 8, edge: 0}), side.in(s, d), low);
    }
}

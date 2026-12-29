// A stair that is only a mesh (furniture from another program) → a stair of ours: read from its treads, never from its name.
//
// The treads are the level surfaces that lie one above the other with an even rise. The lines between them say where one walks: parallel ones
// are a flight, turning ones a turn. From that a few stairs are made that could be meant, each is laid out, and the one that covers the model
// best is taken. How well it does is part of the answer: what is not sure is not done unasked.
//
// Plan coordinates of the piece itself: x, y as in the document at rotation 0, z up from its bottom.
import type {MeshData} from './mesh.ts';
import {Path, layoutStair, stairStrip, type StairLayout, type StairStep} from './stairs.ts';
import {add, cross, deg, dist, dot, leftOf, lineIntersect, mul, pointInPolygon, pt, r4, rad, rotate, sub} from './vec.ts';
import type {Pt, Stair, StairPreset, StairSegment} from '../model/types.ts';

export interface StairPiece { slot: string; mesh: MeshData }
export type NoStair =
    /** no even row of level surfaces */
    | 'treads'
    /** steps, but no form a stair of ours can have */
    | 'form';
export interface ReadStair {
    /** in the piece's own plan coordinates */
    x: number;
    y: number;
    rotation: number;
    width: number;
    segments: StairSegment[];
    preset: StairPreset;
    /** rises, the last one onto the floor above */
    steps: number;
    /** from its bottom to where it arrives, as the model is built */
    rise: number;
    style: Stair['style'];
    railing: Stair['railing'];
    /** a handrail without bars */
    handrail: boolean;
    barGap: number | null;
    /** which of the model's surfaces is what */
    slots: Partial<Record<'treads' | 'risers' | 'structure' | 'railing', string>>;
    /** what it covers of the model and the model of it, 0…1 */
    cover: number;
    /** by how many steps a place is higher or lower than in the model, on average */
    off: number;
    /** its steps, strings and risers without the railing, in the piece's own coordinates */
    body: {minX: number; minY: number; maxX: number; maxY: number};
    /** good enough to be done without asking */
    sure: boolean;
}

interface Tri { slot: string; p: [Pt, Pt, Pt]; z: [number, number, number]; n: [number, number, number]; area: number }
const low = (t: Tri): number => Math.min(...t.z), high = (t: Tri): number => Math.max(...t.z);
const mid = (t: Tri): Pt => mul(add(add(t.p[0], t.p[1]), t.p[2]), 1 / 3);

function triangles(pieces: readonly StairPiece[], mirrored: boolean): Tri[] {
    const out: Tri[] = [], m = mirrored ? -1 : 1;
    for (const {slot, mesh: {positions: P, normals: N, indices: I}} of pieces) for (let k = 0; k + 2 < I.length; k += 3) {
        const v = [I[k]! * 3, I[k + 1]! * 3, I[k + 2]! * 3] as const, q = v.map(i => [m * P[i]!, P[i + 1]!, P[i + 2]!]) as [number[], number[], number[]];
        if (!q.flat().every(Number.isFinite)) continue;
        const [a, b, c] = q, u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!], w = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
        const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!], l = Math.hypot(...n);
        if (l < 1e-9) continue;
        // which way it looks is said by its normals; the order of the corners is not to be relied on
        const s = v.reduce((x, i) => x + m * N[i]! * n[0]! + N[i + 1]! * n[1]! + N[i + 2]! * n[2]!, 0) < 0 ? -1 : 1;
        out.push({slot, p: [pt(a[0]!, a[2]!), pt(b[0]!, b[2]!), pt(c[0]!, c[2]!)], z: [a[1]!, b[1]!, c[1]!], n: [(s * n[0]!) / l, (s * n[1]!) / l, (s * n[2]!) / l], area: l / 2});
    }
    return out;
}

// ---- the treads -------------------------------------------------------------------------------------------------------

interface Tread { z: number; tris: Tri[]; area: number }
const RISE_MIN = 0.09, RISE_MAX = 0.29;
/** Level surfaces that climb evenly: the longest such row. */
function chain(flat: readonly Tri[]): Tread[] {
    const by: Tread[] = [];
    for (const t of flat.toSorted((a, b) => a.z[0] - b.z[0])) {
        const last = by.at(-1);
        if (last && t.z[0] - last.tris[0]!.z[0] < 0.012) {
            last.tris.push(t);
            last.area += t.area;
        } else by.push({z: t.z[0], tris: [t], area: t.area});
    }
    const all = by.filter(c => c.area > 0.015).slice(0, 400);
    let best: Tread[] = [], most = 0;
    all.forEach((a, i) => {
        for (let j = i + 1; j < all.length; j++) {
            const rise = all[j]!.z - a.z;
            if (rise < RISE_MIN) continue;
            if (rise > RISE_MAX) break;
            const row = [a, all[j]!];
            for (let r = rise; ;) {
                const at = row.at(-1)!.z;
                let next: Tread | null = null, worth = 0;
                for (const c of all) {
                    const e = Math.abs(c.z - at - r) / r;
                    if (c.z <= at || e > 0.22) continue;
                    const v = Math.min(c.area, 0.5) / (1 + 4 * e);
                    if (v > worth) {
                        worth = v;
                        next = c;
                    }
                }
                if (!next) break;
                row.push(next);
                r = (next.z - row[0]!.z) / (row.length - 1);
            }
            // a small landing or a wide one counts like a step: it is their number that makes a stair
            const v = row.reduce((s, c) => s + Math.min(1, c.area / 0.12), 0);
            if (v > most + 1e-6) {
                most = v;
                best = row;
            }
        }
    });
    // the ledge of a string or a cap on a post at either end is no step
    const usual = [...best].map(c => c.area).sort((a, b) => a - b)[best.length >> 1] ?? 0;
    while (best.length && best[0]!.area < usual * 0.2) best = best.slice(1);
    while (best.length && best.at(-1)!.area < usual * 0.2) best = best.slice(0, -1);
    // concrete steps with a covering: one stands on the covering
    const above = best.map(t => all.findLast(c => c.z > t.z && c.z < t.z + 0.05 && c.area > 0.5 * t.area) ?? t);
    return above.every((t, i) => t !== best[i]) ? above : best;
}

/** The plan as cells: which step is the topmost there, and what the body covers. */
class Cells {
    readonly x0: number;
    readonly y0: number;
    readonly nx: number;
    readonly ny: number;
    readonly c: number;
    /** 0 = none, else the step's number */
    readonly step: Uint8Array;
    readonly body: Uint8Array;
    constructor(minX: number, minY: number, maxX: number, maxY: number) {
        this.c = Math.max(0.01, Math.max(maxX - minX, maxY - minY) / 700);
        this.x0 = minX - 3 * this.c;
        this.y0 = minY - 3 * this.c;
        this.nx = Math.ceil((maxX - this.x0) / this.c) + 3;
        this.ny = Math.ceil((maxY - this.y0) / this.c) + 3;
        this.step = new Uint8Array(this.nx * this.ny);
        this.body = new Uint8Array(this.nx * this.ny);
    }
    at(i: number, j: number): Pt {
        return pt(this.x0 + (i + 0.5) * this.c, this.y0 + (j + 0.5) * this.c);
    }
    index(p: Pt): number {
        const i = Math.floor((p.x - this.x0) / this.c), j = Math.floor((p.y - this.y0) / this.c);
        return i < 0 || j < 0 || i >= this.nx || j >= this.ny ? -1 : j * this.nx + i;
    }
    fill([a, b, c]: readonly [Pt, Pt, Pt], into: Uint8Array, value: number): void {
        const d = cross(sub(b, a), sub(c, a));
        if (Math.abs(d) < 1e-10) return;
        const lo = (v: number, o: number) => Math.max(0, Math.floor((v - o) / this.c)), hi = (v: number, o: number, n: number) => Math.min(n - 1, Math.floor((v - o) / this.c));
        const i1 = hi(Math.max(a.x, b.x, c.x), this.x0, this.nx), j1 = hi(Math.max(a.y, b.y, c.y), this.y0, this.ny);
        for (let j = lo(Math.min(a.y, b.y, c.y), this.y0); j <= j1; j++) for (let i = lo(Math.min(a.x, b.x, c.x), this.x0); i <= i1; i++) {
            const p = sub(this.at(i, j), a), s = cross(p, sub(c, a)) / d, t = cross(sub(b, a), p) / d;
            if (s >= -1e-6 && t >= -1e-6 && s + t <= 1 + 1e-6) into[j * this.nx + i] = value;
        }
    }
}

/** A front edge between two steps: a point on it and the way one goes over it, like Stair.rotation. */
interface Front { p: Pt; angle: number; length: number }
const turnOf = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
const headingOf = (d: Pt): number => deg(Math.atan2(d.x, -d.y));
const ahead = (angle: number): Pt => rotate(pt(0, -1), angle);

function fronts(cells: Cells, treads: readonly Tread[]): (Front | null)[] {
    const {step, nx, ny, c} = cells, n = treads.length;
    const near: Pt[][] = Array.from({length: n}, () => []), middle = treads.map(t => mul(t.tris.reduce((s, q) => add(s, mul(mid(q), q.area)), pt(0, 0)), 1 / t.area));
    const wide = Math.max(1, Math.round(0.14 / c)), least = 0.15 / c;
    for (let reach = 1; reach <= wide; reach = reach === wide ? wide + 1 : Math.min(wide, reach * 3)) {
        const open = near.map(l => l.length < least);
        const add1 = new Map<number, Pt[]>();
        for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
            const k = step[j * nx + i]!;
            if (!k || k >= n || !open[k]) continue;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
                for (let q = 1; q <= reach; q++) {
                    const u = i + dx * q, v = j + dy * q;
                    if (u < 0 || v < 0 || u >= nx || v >= ny) break;
                    const s = step[v * nx + u]!;
                    if (s === 0 || s === k) { if (s === k) break; continue; }
                    // the edge of the upper step
                    if (s === k + 1) {
                        const p = add(cells.at(u, v), pt((-dx * c) / 2, (-dy * c) / 2));
                        add1.set(k, [...(add1.get(k) ?? []), p].slice(-4000));
                    }
                    break;
                }
            }
        }
        for (const [k, l] of add1) near[k] = l;
    }
    return near.slice(1).map((pts, i): Front | null => {
        if (pts.length < 8) return null;
        let use = pts, p = pt(0, 0), d = pt(1, 0), length = 0;
        // what lies off the line (the end of a string, a rounded corner) is left out the second time
        for (let pass = 0; pass < 3; pass++) {
            p = mul(use.reduce(add, pt(0, 0)), 1 / use.length);
            let xx = 0, xy = 0, yy = 0;
            for (const q of use) {
                const e = sub(q, p);
                xx += e.x * e.x; xy += e.x * e.y; yy += e.y * e.y;
            }
            const a = Math.atan2(2 * xy, xx - yy) / 2;
            d = pt(Math.cos(a), Math.sin(a));
            const off = pts.map(q => Math.abs(cross(d, sub(q, p)))), lim = Math.max(1.5 * c, [...off].sort((x, y) => x - y)[Math.floor(off.length * 0.7)]! * 1.5);
            const kept = pts.filter((_, k) => off[k]! <= lim);
            if (kept.length < 8) break;
            use = kept;
            const along = use.map(q => dot(d, sub(q, p)));
            length = Math.max(...along) - Math.min(...along);
        }
        const up = sub(middle[i + 1]!, middle[i]!), f = leftOf(d);
        return {p, angle: headingOf(dot(f, up) < 0 ? mul(f, -1) : f), length};
    });
}

// ---- what could be meant ----------------------------------------------------------------------------------------------

/** Fronts that lie parallel: from the one over which step `from` + 1 is reached to `to`. */
interface Run { from: number; to: number; angle: number }
const PARALLEL = 3;
/** A direction that is all but square to the piece is square to it. */
const squared = (a: number): number => (Math.abs(turnOf(a - Math.round(a / 90) * 90)) < 3.5 ? Math.round(a / 90) * 90 : a);

function runsOf(list: readonly Front[]): Run[] {
    const out: Run[] = [];
    for (let i = 0; i < list.length;) {
        let j = i;
        while (j + 1 < list.length && Math.abs(turnOf(list[j + 1]!.angle - list[i]!.angle)) < PARALLEL) j++;
        // steps begin to turn a little before a bend: the middle one of them all shows the way
        const each = list.slice(i, j + 1).map(l => turnOf(l.angle - list[i]!.angle)).sort((a, b) => a - b);
        if (j > i) out.push({from: i, to: j, angle: squared(list[i]!.angle + each[each.length >> 1]!)});
        i = j + 1;
    }
    return out;
}

type Plan = Pick<Stair, 'x' | 'y' | 'rotation' | 'width' | 'segments' | 'preset'>;
type Turning = 'winder' | 'landing';
interface Bend { angle: number; steps: Turning; between: [number, number] }
const fine = (v: number): number => Math.round(v * 1e5) / 1e5;

function nameOf(s: Plan): StairPreset {
    const turns = s.segments.flatMap(q => (q.type === 'turn' ? [q] : []));
    if (!turns.length) return 'straight';
    if (stairStrip(s)) return 'winder-ends';
    const [a, b] = turns, winding = turns.every(t => t.steps === 'winder'), is = (t: typeof a, angle: number) => !!t && Math.abs(Math.abs(t.angle) - angle) < 0.5;
    if (turns.length === 1 && is(a, 90)) return winding ? 'quarter-winder' : 'quarter-landing';
    if (turns.length === 1 && is(a, 180)) return winding ? 'half-winder' : 'half-landing';
    if (turns.length === 2 && winding && is(a, 90) && is(b, 90)) return a!.angle * b!.angle > 0 ? 'double-quarter' : 's-shape';
    return 'custom';
}

class Reader {
    readonly cells: Cells;
    readonly list: Front[];
    readonly treads: readonly Tread[];
    readonly #edges: [Pt, Pt][];
    constructor(cells: Cells, list: Front[], treads: readonly Tread[], body: readonly Tri[]) {
        this.cells = cells;
        this.list = list;
        this.treads = treads;
        this.#edges = body.flatMap(({p: [a, b, c]}): [Pt, Pt][] => [[a, b], [b, c], [c, a]]);
    }
    /** The outermost place of the body near one found in the cells, along `d`: cells are a centimetre, a stair is measured exactly. `on`: only between these places along `f`. */
    exact(v: number, d: Pt, sign: 1 | -1, on?: {f: Pt; from: number; to: number}): number {
        const lim = 1.6 * this.cells.c;
        let best = v, found = false;
        const see = (p: Pt) => {
            const q = dot(p, d);
            if (Math.abs(q - v) > lim || (found && (q - best) * sign <= 0)) return;
            best = q;
            found = true;
        };
        for (const [a, b] of this.#edges) {
            if (!on) {
                see(a);
                continue;
            }
            // a board runs past both ends of the stretch: what counts is where it is in between
            const s = dot(a, on.f), t = dot(b, on.f);
            if (Math.max(s, t) < on.from || Math.min(s, t) > on.to) continue;
            for (const q of [on.from, on.to]) see(add(a, mul(sub(b, a), Math.abs(t - s) < 1e-9 ? 0 : Math.min(1, Math.max(0, (q - s) / (t - s))))));
        }
        return best;
    }
    /** How far a flight reaches to both sides of its middle, square to its way: strings included, the flight beside it not. */
    band(run: Run): {lo: number; hi: number} | null {
        const {cells} = this, f = ahead(run.angle), r = rotate(pt(1, 0), run.angle), a = this.list[run.from]!, b = this.list[run.to]!, c = cells.c;
        const los: number[] = [], his: number[] = [], s0 = dot(a.p, f) + 1.5 * c, s1 = dot(b.p, f) - 1.5 * c, m = dot(a.p, r);
        for (let s = s0; s <= s1; s += 2 * c) {
            const go = (sign: 1 | -1): number => {
                let last = m;
                for (let q = 0, gap = 0; q < 4 && gap < 0.03; q += c / 2) {
                    const at = cells.index(add(mul(f, s), mul(r, m + sign * q))), k = at < 0 ? 0 : cells.step[at]!;
                    if (k && (k < run.from + 1 || k > run.to + 2)) break;
                    if (k || (at >= 0 && cells.body[at])) {
                        last = m + sign * q;
                        gap = 0;
                    } else gap += c / 2;
                }
                return last;
            };
            los.push(go(-1));
            his.push(go(1));
        }
        if (!los.length) return null;
        const median = (l: number[]) => l.sort((x, y) => x - y)[l.length >> 1]!;
        const within = {f, from: s0, to: s1};
        return {lo: this.exact(median(los), r, -1, within), hi: this.exact(median(his), r, 1, within)};
    }
    /** The furthest place of these steps (and of what carries them) along `d`. */
    reach(d: Pt, steps: readonly number[]): number {
        return Math.max(...steps.flatMap(k => this.treads[k]!.tris.flatMap(t => t.p.map(p => dot(p, d)))));
    }
    /** The furthest place of the body along `d`, near these steps. */
    edge(d: Pt, steps: readonly number[]): number {
        const v = this.reach(d, steps), {cells} = this, r = leftOf(d);
        const side = steps.flatMap(k => this.treads[k]!.tris.flatMap(t => t.p.map(p => dot(p, r)))), s0 = Math.min(...side), s1 = Math.max(...side);
        // a string outside the steps belongs to it, the next flight does not
        let far = v;
        for (let q = v; q < v + 0.14; q += cells.c / 2) {
            let hit = 0, all = 0;
            for (let s = s0 + cells.c; s < s1; s += 2 * cells.c) {
                const at = cells.index(add(mul(d, q), mul(r, s)));
                all++;
                if (at >= 0 && cells.body[at] && !cells.step[at]) hit++;
            }
            if (hit > all * 0.5) far = q;
        }
        return far === v ? v : this.exact(far, d, 1);
    }

    /** All stairs that could be meant by flights at these places with turns between them. */
    *plans(found: readonly Run[]): Generator<Plan> {
        // a piece may stand askew in its own box: its flights are square to each other all the same
        const runs = found.map(q => ({...q, angle: found[0]!.angle + squared(turnOf(q.angle - found[0]!.angle))}));
        const {list, treads} = this, n = treads.length, first = runs[0]!, last = runs.at(-1)!;
        const bands = runs.map(r => this.band(r));
        if (bands.some(b => !b)) return;
        const widths = bands.map(b => b!.hi - b!.lo).sort((a, b) => a - b), w = r4(widths[widths.length >> 1]!);
        if (w < 0.3 || w > 6) return;
        interface Line { p: Pt; angle: number }
        const lines = runs.map((r, i): Line => ({p: mul(rotate(pt(1, 0), r.angle), (bands[i]!.lo + bands[i]!.hi) / 2), angle: r.angle}));
        /** which way one turned between two fronts */
        const swing = (a: number, b: number): number => {
            let s = 0;
            for (let i = a; i < b; i++) s += turnOf(list[i + 1]!.angle - list[i]!.angle);
            return s;
        };
        // a turn at an end is seen by fronts that are not parallel to the flight; its own way on is the piece's edge
        const lead = first.from > 0 ? swing(0, first.from) : 0, tail = last.to < list.length - 1 ? swing(last.to, list.length - 1) : 0;
        const ends = (s: number): number[] => (Math.abs(s) < PARALLEL ? [0] : (Math.abs(s) > 80 ? [180, 90] : [90, 45]).map(a => a * Math.sign(s)));
        const between = runs.slice(1).map((r, i): Bend[][] => {
            const a = runs[i]!, seen = swing(a.to, r.from);
            // a landing halfway round says nothing about which way: that is where the next flight lies
            const side = dot(sub(lines[i + 1]!.p, lines[i]!.p), rotate(pt(1, 0), a.angle));
            const angle = Math.abs(Math.abs(seen) - 180) < PARALLEL ? 180 * Math.sign(side || 1) : r4(seen + turnOf(r.angle - a.angle - seen)), at: [number, number] = [a.to, r.from];
            // one step that holds the whole turn is a landing, however it is stretched
            const kinds: Turning[] = r.from - a.to === 1 ? ['landing'] : ['winder', 'landing'];
            if (Math.abs(angle) < PARALLEL) return [];
            return kinds.flatMap(steps => [[{angle, steps, between: at}], ...(Math.abs(angle) > 179 && (r.from - a.to > 1 || Math.abs(side) - w > 0.3) ? [[{angle: angle / 2, steps, between: at}, {angle: angle / 2, steps, between: at}]] : [])]);
        });
        if (between.some(b => !b.length)) return;
        const pick = function* (i: number): Generator<Bend[][]> {
            if (i === between.length) return void (yield []);
            for (const b of between[i]!) for (const rest of pick(i + 1)) yield [b, ...rest];
        };
        const whole = Array.from({length: n}, (_, k) => k);
        for (const bends of pick(0)) for (const a of ends(lead)) for (const z of ends(tail)) {
            // one line after the other, with the turn that leads to it
            const path: Line[] = [], turns: {angle: number; steps: Turning}[] = [];
            if (a) {
                const angle = first.angle - a, f1 = ahead(first.angle);
                // the first steps lie in a strip as wide as the flight, at the end of the stair
                const s = Math.abs(a) > 170 ? null : -this.edge(mul(f1, -1), whole.slice(0, first.from + 1)) + w / 2;
                path.push({p: s === null ? add(lines[0]!.p, mul(rotate(pt(1, 0), first.angle), Math.sign(a) * w)) : mul(f1, s), angle});
                turns.push({angle: a, steps: 'winder'});
            }
            lines.forEach((l, i) => {
                path.push(l);
                const b = bends[i];
                if (!b) return;
                if (b.length === 2) {
                    const f = ahead(l.angle);
                    path.push({p: mul(f, this.edge(f, whole.slice(b[0]!.between[0], b[0]!.between[1] + 2)) - w / 2), angle: l.angle + b[0]!.angle});
                }
                turns.push(...b);
            });
            if (z) {
                const f = ahead(last.angle);
                const s = Math.abs(z) > 170 ? null : this.edge(f, whole.slice(last.to + 1)) - w / 2;
                path.push({p: s === null ? add(lines.at(-1)!.p, mul(rotate(pt(1, 0), last.angle), Math.sign(z) * w)) : mul(f, s), angle: last.angle + z});
                turns.push({angle: z, steps: 'winder'});
            }
            const p = this.#lay(path, turns, w, runs, bends);
            if (p) yield p;
        }
    }
    #lay(path: {p: Pt; angle: number}[], turns: {angle: number; steps: Turning}[], w: number, runs: readonly Run[], bends: Bend[][]): Plan | null {
        const f0 = ahead(path[0]!.angle), fz = ahead(path.at(-1)!.angle), n = this.treads.length;
        const start = this.first(f0), stop = this.exact(this.reach(fz, [n - 1]), fz, 1);
        const segments: StairSegment[] = [];
        // where on each line the stair is so far
        let from = start;
        for (let i = 0; i < turns.length; i++) {
            const a = path[i]!, b = path[i + 1]!, t = turns[i]!, f = ahead(a.angle), g = ahead(b.angle);
            const half = Math.abs(Math.abs(t.angle) - 180) < 1;
            let radius = 0, end: number, next: number;
            if (half) {
                const apart = Math.abs(dot(sub(b.p, a.p), rotate(pt(1, 0), a.angle)));
                radius = Math.max(0, (apart - w) / 2);
                const run = runs.findIndex((_, k) => bends[k]?.[0] === t), at = bends[run]?.[0]?.between;
                const all = at ? Array.from({length: at[1] - at[0] + 1}, (_, k) => at[0] + 1 + k) : i ? [n - 1, n - 2] : [0, 1];
                const deep = this.edge(f, all.filter(k => k >= 0 && k < n)) - w - (t.steps === 'landing' ? 0 : radius);
                end = at && t.steps === 'landing' ? dot(this.list[at[0]]!.p, f) + this.nose : deep;
                next = dot(mul(f, end), g);
            } else {
                const x = lineIntersect(a.p, f, b.p, g);
                if (!x) return null;
                const back = (w / 2) * Math.tan(rad(Math.abs(t.angle) / 2));
                end = dot(x.p, f) - back;
                next = dot(x.p, g) + back;
            }
            const length = end - from;
            if (length < -0.12) return null;
            if (length > 0.012) segments.push({type: 'flight', length: r4(length)});
            segments.push({type: 'turn', angle: r4(t.angle), radius: r4(radius < 0.006 ? 0 : radius), steps: t.steps});
            from = next;
        }
        const rest = stop - from;
        if (rest < -0.12) return null;
        if (rest > 0.012 || !segments.length) segments.push({type: 'flight', length: r4(Math.max(0, rest))});
        const a = path[0]!, p = add(a.p, mul(f0, start - dot(a.p, f0)));
        const plan: Plan = {x: fine(p.x), y: fine(p.y), rotation: r4(((path[0]!.angle % 360) + 360) % 360), width: w, segments, preset: 'custom'};
        return {...plan, preset: nameOf(plan)};
    }
    /** upright faces below the first step */
    riser: Tri[] = [];
    /** how far a step reaches over the one below it */
    nose = 0;
    noses(runs: readonly Run[]): void {
        const all = [0.6, 1.5, 3].map(most => runs.flatMap(r => {
            const f = ahead(r.angle), square = (i: number) => Math.abs(turnOf(this.list[i]!.angle - r.angle)) < most;
            return Array.from({length: r.to - r.from}, (_, i) => r.from + 1 + i).filter(i => square(i - 1) && square(i)).map(i => this.reach(f, [i]) + this.reach(mul(f, -1), [i + 1]));
        // a step beside a bend reaches further back at one of its sides
        }).filter(v => v > 0.004 && v < 0.06)).find(l => l.length)?.sort((a, b) => a - b) ?? [], v = all[all.length >> 1] ?? 0;
        this.nose = v;
    }
    /** Where one steps on: at the first riser if there is one, for the nose of a step sticks out before it. */
    first(f: Pt): number {
        const nose = -this.reach(mul(f, -1), [0]);
        let at = Infinity;
        for (const t of this.riser) {
            const s = dot(mid(t), f);
            if (Math.abs(t.n[0] * f.x + t.n[2] * f.y) > 0.98 && s > nose - 0.005 && s < nose + 0.06) at = Math.min(at, s);
        }
        return at === Infinity ? nose + this.nose : at;
    }

    /** One bend all the way up, around one middle. */
    round(): Plan | null {
        const {list, treads} = this, n = treads.length;
        if (list.length < 3) return null;
        const each = list.slice(1).map((f, i) => turnOf(f.angle - list[i]!.angle)), sum = each.reduce((a, b) => a + b, 0), sign = Math.sign(sum), step = sum / each.length;
        if (Math.abs(step) < 4 || each.filter(v => v * sign > 2).length < each.length * 0.8) return null;
        // where all front edges lead to
        let xx = 0, xy = 0, yy = 0, bx = 0, by = 0;
        for (const f of list) {
            const d = ahead(f.angle), v = dot(d, f.p);
            xx += d.x * d.x; xy += d.x * d.y; yy += d.y * d.y; bx += d.x * v; by += d.y * v;
        }
        const den = xx * yy - xy * xy;
        if (Math.abs(den) < 1e-6) return null;
        const c = pt((bx * yy - by * xy) / den, (by * xx - bx * xy) / den);
        const radii = treads.slice(0, -1).map(t => Math.max(...t.tris.flatMap(q => q.p.map(p => dist(p, c))))).sort((a, b) => a - b), inner = list.map(f => dist(f.p, c) - f.length / 2).sort((a, b) => a - b);
        let ro = radii[radii.length >> 1]!, ri = Math.max(0, inner[inner.length >> 1]!);
        // strings beside the steps belong to it
        const strings = this.#edges.map(([p]) => dist(p, c)), [o0, i0] = [ro, ri];
        for (const d of strings) {
            if (d > ro && d < o0 + 0.06) ro = d;
            if (d < ri && d > i0 - 0.06 && i0 > 0.2) ri = d;
        }
        const w = r4(ro - Math.max(0.04, ri));
        if (w < 0.3 || w > 4) return null;
        // the front of the first step is one step before that of the second
        const angle = list[0]!.angle - step, side = rotate(pt(1, 0), angle), radius = r4(ro - w);
        const p = add(c, mul(side, -sign * (radius + w / 2)));
        const total = Math.min(720, Math.abs(step) * n);
        return {
            x: fine(p.x), y: fine(p.y), rotation: r4(((angle % 360) + 360) % 360), width: w, preset: radius < 0.2 ? 'spiral' : 'curved',
            segments: [{type: 'turn', angle: r4(sign * total), radius, steps: 'winder'}],
        };
    }
}

// ---- how well it fits -------------------------------------------------------------------------------------------------

function compare(cells: Cells, layout: StairLayout): {cover: number; off: number} {
    const each = Math.max(1, Math.round(0.03 / cells.c));
    let both = 0, any = 0, off = 0, seen = 0;
    const boxes = layout.steps.map(s => {
        const x = s.polygon.map(p => p.x), y = s.polygon.map(p => p.y);
        return {s, x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y)};
    });
    // what sticks out over the cells is not covered either
    let out = 0;
    for (const p of layout.outline) if (cells.index(p) < 0) out++;
    for (let j = 0; j < cells.ny; j += each) for (let i = 0; i < cells.nx; i += each) {
        const k = j * cells.nx + i, step = cells.step[k]!, model = step > 0 || cells.body[k]! > 0, p = cells.at(i, j);
        // where a spiral stair passes twice the upper step is the one that is seen
        const own = boxes.findLast(b => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1 && pointInPolygon(p, b.s.polygon))?.s;
        if (own || model) any++;
        if (own && model) both++;
        if (own && step) {
            seen++;
            off += Math.abs(own.number - step);
        }
    }
    return {cover: any ? both / any - out * 0.05 : 0, off: seen ? off / seen : 99};
}

const areaOf = (l: readonly Tri[]): number => l.reduce((s, t) => s + t.area, 0);
function biggest(list: readonly Tri[], not: readonly (string | undefined)[] = []): string | undefined {
    const by = new Map<string, number>();
    for (const t of list) if (!not.includes(t.slot)) by.set(t.slot, (by.get(t.slot) ?? 0) + t.area);
    return [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** `floor`: how high the next floor lies over the piece's bottom, if there is one. */
export function readStair(pieces: readonly StairPiece[], o: {mirrored?: boolean; floor?: number | undefined} = {}): ReadStair | NoStair {
    const all = triangles(pieces, o.mirrored === true);
    const level = all.filter(t => Math.abs(t.n[1]) > 0.985 && high(t) - low(t) < 0.03);
    let treads = chain(level.filter(t => t.n[1] > 0));
    // some models have their normals the wrong way round; the upper side is then the one that has something above it
    if (treads.length < 3) treads = chain(level);
    if (treads.length < 3 || treads.length > 60) return 'treads';
    const n = treads.length, rise = (treads[n - 1]!.z - treads[0]!.z) / (n - 1), base = Math.min(...all.map(low)), z = (k: number) => treads[k]!.z - base;
    if (z(0) > rise * 1.7) return 'treads';

    const points = treads.flatMap(t => t.tris.flatMap(q => q.p)), xs = points.map(p => p.x), ys = points.map(p => p.y);
    const grow = 0.3, box = {minX: Math.min(...xs) - grow, minY: Math.min(...ys) - grow, maxX: Math.max(...xs) + grow, maxY: Math.max(...ys) + grow};
    if (Math.max(box.maxX - box.minX, box.maxY - box.minY) > 25) return 'form';
    const cells = new Cells(box.minX, box.minY, box.maxX, box.maxY);
    treads.forEach((t, k) => t.tris.forEach(q => cells.fill(q.p, cells.step, k + 1)));

    // the step under a place or right beside it; what stands far above that is the railing
    const under = (p: Pt): number => {
        for (const r of [0, 0.05, 0.11, 0.18]) for (let a = 0; a < (r ? 8 : 1); a++) {
            const i = cells.index(add(p, pt(r * Math.cos((a * Math.PI) / 4), r * Math.sin((a * Math.PI) / 4)))), k = i < 0 ? 0 : cells.step[i]!;
            if (k) return treads[k - 1]!.z;
        }
        return NaN;
    };
    const isRail = (t: Tri): boolean => t.p.some((p, i) => t.z[i]! - under(p) > 2.2 * rise) || (t.p.every(p => Number.isNaN(under(p))) && high(t) > treads[n - 1]!.z + 1.2 * rise);
    // a slot that is a railing for the most part is one in all its parts: the foot of a post too
    const rails = new Set<Tri>(all.filter(isRail)), share = new Map<string, [number, number]>();
    for (const t of all) {
        const s = share.get(t.slot) ?? [0, 0];
        s[rails.has(t) ? 0 : 1] += t.area;
        share.set(t.slot, s);
    }
    for (const t of all) if (share.get(t.slot)![0] > 1.5 * share.get(t.slot)![1]) rails.add(t);
    const body = all.filter(t => !rails.has(t));
    for (const t of body) {
        cells.fill(t.p, cells.body, 1);
        // a board on edge has no area from above, but it is there
        for (let i = 0; i < 3; i++) {
            const a = t.p[i]!, b = t.p[(i + 1) % 3]!, m = Math.ceil(dist(a, b) / cells.c);
            for (let q = 0; q <= m; q++) {
                const at = cells.index(add(a, mul(sub(b, a), m ? q / m : 0)));
                if (at >= 0) cells.body[at] = 1;
            }
        }
    }

    const lines = fronts(cells, treads);
    if (lines.some(l => !l)) return 'form';
    const list = lines as Front[], reader = new Reader(cells, list, treads, body);
    reader.riser = body.filter(t => Math.abs(t.n[1]) < 0.1 && low(t) < treads[0]!.z - 0.4 * z(0) && high(t) < treads[0]!.z + 0.01);

    // where it arrives: on the floor above if it all but reaches it, with as many steps as it has
    const flush = o.floor !== undefined && Math.abs(z(n - 1) - o.floor) < 0.4 * rise, top = body.length ? Math.max(...body.map(high)) - base : 0;
    const landing = o.floor === undefined || Math.abs(z(n - 1) + rise - o.floor) > 0.35 * o.floor;
    // a block whose last step is its top: that is where one stands then
    const block = landing && Math.abs(top - z(n - 1)) < 0.02;
    const steps = flush || block ? n : n + 1, up = flush || block ? z(n - 1) : Math.abs(top - z(n - 1) - rise) < 0.35 * rise ? top : z(n - 1) + rise;

    const runs = runsOf(list), guesses: Plan[] = [];
    reader.noses(runs);
    if (runs.length) guesses.push(...reader.plans(runs));
    const round = reader.round();
    if (round) guesses.push(round);
    let best: {plan: Plan; layout: StairLayout; cover: number; off: number; score: number} | null = null;
    for (const plan of guesses.slice(0, 200)) {
        const layout = layoutStair({...PLAIN, ...plan, steps}, up), fit = compare(cells, layout);
        // of two that fit alike the simpler one is meant, one with a name before one that has to be put together
        const score = fit.cover - 0.08 * fit.off - 0.004 * plan.segments.length - (plan.preset === 'custom' ? 0.03 : 0);
        if (!best || score > best.score) best = {plan, layout, ...fit, score};
    }
    if (!best || best.cover < 0.6 || best.off > 1.6) return 'form';

    const {layout, plan} = best;
    const look = lookOf(body, [...rails], treads, list, layout, plan, rise);
    const at = body.flatMap(t => t.p).filter(p => cells.index(p) >= 0), bx = at.map(p => p.x), by = at.map(p => p.y);
    const even = treads.slice(1).every((t, i) => Math.abs(t.z - treads[i]!.z - rise) < 0.25 * rise);
    return {
        ...plan, steps, rise: r4(up), ...look, cover: best.cover, off: best.off,
        body: {minX: r4(Math.min(...bx)), minY: r4(Math.min(...by)), maxX: r4(Math.max(...bx)), maxY: r4(Math.max(...by))},
        sure: best.cover > 0.86 && best.off < 0.75 && even,
    };
}
const PLAIN: Stair = {id: '', levelId: '', x: 0, y: 0, rotation: 0, preset: 'custom', segments: [], width: 1, style: 'closed', railing: 'none', treads: {material: 'paint'}};

// ---- what it looks like -----------------------------------------------------------------------------------------------

function lookOf(body: readonly Tri[], rails: readonly Tri[], treads: readonly Tread[], list: readonly Front[], layout: StairLayout, plan: Plan, rise: number): Pick<ReadStair, 'style' | 'railing' | 'handrail' | 'barGap' | 'slots'> {
    const top = biggest(treads.flatMap(t => t.tris));
    // risers: upright faces along the front edges that fill the height between two steps
    const upright = body.filter(t => Math.abs(t.n[1]) < 0.15), boards: Tri[] = [];
    let closed = 0;
    list.forEach((l, k) => {
        const f = ahead(l.angle), z0 = treads[k]!.z, z1 = treads[k + 1]!.z;
        const own = upright.filter(t => {
            const s = dot(sub(mid(t), l.p), f);
            return Math.abs(t.n[0] * f.x + t.n[2] * f.y) > 0.95 && s > -0.03 && s < 0.11 && high(t) > z0 + 0.02 && low(t) < z1 - 0.02 && Math.abs(cross(f, sub(mid(t), l.p))) < l.length / 2 + 0.05;
        }).filter(t => high(t) - low(t) > 0.06);
        // of the front of a block only what is seen between these two steps
        const seen = own.reduce((sum, t) => sum + t.area * (Math.min(high(t), z1) - Math.max(low(t), z0)) / (high(t) - low(t)), 0);
        if (seen > 0.45 * rise * l.length) closed++;
        boards.push(...own);
    });
    const risers = closed > list.length * 0.6;
    const plates = treads.filter(t => areaOf(body.filter(q => q.n[1] < -0.95 && q.z[0] < t.z - 0.004 && q.z[0] > t.z - 0.1)) > 0.3 * t.area).length > treads.length / 2;
    // a covering that lies on something all over
    const laid = treads.filter(t => areaOf(body.filter(q => q.n[1] > 0.95 && q.z[0] < t.z - 0.004 && q.z[0] > t.z - 0.06)) > 0.5 * t.area).length > treads.length / 2;
    const style = !risers ? 'open' : plates && !laid ? 'closed' : 'solid';
    const riser = risers ? biggest(boards, [top]) ?? biggest(boards) : undefined, rest = biggest(body, [top, riser]);

    // the railing: which of the two edges it follows, and whether anything stands between it and the steps
    const paths = [new Path(layout.left), new Path(layout.right)] as const, bins = paths.map(() => new Set<number>()), bars = paths.map(() => new Set<number>());
    const near = (path: Path, p: Pt): {s: number; d: number} => {
        let s = 0, d = Infinity;
        for (let i = 1; i < path.pts.length; i++) {
            const a = path.pts[i - 1]!, v = sub(path.pts[i]!, a), l2 = dot(v, v), t = l2 ? Math.min(1, Math.max(0, dot(sub(p, a), v) / l2)) : 0, e = dist(p, add(a, mul(v, t)));
            if (e < d) {
                d = e;
                s = path.at[i - 1]! + t * Math.sqrt(l2);
            }
        }
        return {s, d};
    };
    // the bars of a railing ask for the same few places thousands of times
    const known = new Map<string, number>();
    const nose = (p: Pt): number => {
        const key = `${Math.round(p.x / 0.01)} ${Math.round(p.y / 0.01)}`, was = known.get(key);
        if (was !== undefined) return was;
        const near = (q: StairStep): number => Math.min(...q.polygon.map(v => dist(v, p)));
        const step = layout.steps.findLast(q => pointInPolygon(p, q.polygon)) ?? layout.steps.reduce((a, q) => (near(q) < near(a) ? q : a));
        const z = treads[Math.min(treads.length, step.number) - 1]!.z;
        known.set(key, z);
        return z;
    };
    const grips: Tri[] = [], posts: Tri[] = [];
    // the pole of a spiral stair is no railing
    const turning = plan.preset === 'spiral' ? (plan.segments[0] as {angle: number}).angle < 0 ? 0 : 1 : null;
    for (const t of rails) {
        let lowest = Infinity, own = false;
        for (let i = 0; i < 3; i++) {
            const a = t.p[i]!, b = t.p[(i + 1) % 3]!, za = t.z[i]!, zb = t.z[(i + 1) % 3]!, m = Math.min(60, Math.max(1, Math.ceil(Math.hypot(dist(a, b), zb - za) / 0.06)));
            for (let q = 0; q <= m; q++) {
                const p = add(a, mul(sub(b, a), q / m)), h = za + ((zb - za) * q) / m - nose(p), l = near(paths[0], p), r = near(paths[1], p), k = l.d < r.d ? 0 : 1, e = k ? r : l;
                if (e.d > 0.25 || k === turning) continue;
                own = true;
                lowest = Math.min(lowest, h);
                if (h > 0.5) bins[k]!.add(Math.floor(e.s / 0.1));
                if (h > 0.25 && h < 0.5 && Math.abs(t.n[1]) < 0.3) bars[k]!.add(Math.floor(e.s / 0.004));
            }
        }
        if (own) (lowest > 0.5 ? grips : posts).push(t);
    }
    const has = paths.map((p, k) => bins[k]!.size * 0.1 > 0.3 * p.length), filled = [0, 1].some(k => has[k] && bars[k]!.size > 3);
    const railing = has[0] && has[1] ? 'both' : has[0] ? 'left' : has[1] ? 'right' : 'none';
    // the clear gap that comes most often between two bars
    const gaps: number[] = [];
    for (const [k, set] of bars.entries()) {
        const at = [...set].sort((a, b) => a - b);
        if (has[k]) at.forEach((v, i) => i && v - at[i - 1]! > 7 && gaps.push((v - at[i - 1]! - 1) * 0.004));
    }
    gaps.sort((a, b) => a - b);
    const usual = gaps.length >= 5 ? Math.round(gaps[gaps.length >> 1]! * 100) / 100 : 0;
    return {
        style, railing, handrail: railing !== 'none' && !filled, barGap: filled && usual >= 0.04 && usual <= 0.2 ? usual : null,
        slots: Object.fromEntries(Object.entries({
            treads: top, risers: riser, structure: rest ?? riser, railing: railing === 'none' ? undefined : (filled ? biggest(posts, [top]) : undefined) ?? biggest(grips) ?? biggest(posts),
        }).filter(([, v]) => v !== undefined)),
    };
}

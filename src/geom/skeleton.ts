// A weighted straight skeleton of our own, written as a shrinking wavefront. Time is height: an edge whose plane has
// the pitch p moves inwards with the speed cot(p); a gable does not move at all. An edge's speed may change at given
// times (mansard break, the start of a half hip, an eave that starts lower because of the overhang).
//
// The front is kept as loops of edges whose corners are always computed fresh from the two lines that meet there, so
// nothing drifts. Events (an edge shrinks to nothing, a corner runs into another edge) are found by looking ahead; at
// an event the loop is tidied by a few local rules until nothing applies any more, which is what makes events that
// happen at the same moment harmless. What an edge sweeps between two events is a trapezoid: the faces are their sum.
import type {Pt} from '../model/types.ts';
import {signedArea} from './vec.ts';

export interface SkPhase {
    /** from this time on … */
    t: number;
    /** … the edge moves inwards with this speed (0 = stands) */
    s: number;
}

export interface SkPiece {
    edge: number;
    /** index into the edge's phases */
    phase: number;
    /** convex, positive orientation */
    polygon: Pt[];
}

export interface SkResult {
    pieces: SkPiece[];
    /** what was left when the time ran out, or what no edge ever reaches */
    flats: {polygon: Pt[]; t: number}[];
    /** per edge: when its last piece of the front disappeared (the height of a gable) */
    vanish: number[];
}

interface Line {
    src: number;
    d: Pt;
    n: Pt;
    /** n·x = c + disp(t) */
    c: number;
    phases: readonly SkPhase[];
}

interface WEdge {
    line: Line;
    /** the ends now */
    A: Pt;
    B: Pt;
    /** the ends now as they were before the loop was tidied */
    A0: Pt;
    B0: Pt;
    /** the ends when the running piece began */
    a: Pt;
    b: Pt;
    phase: number;
    dirty: boolean;
    /** where along the line the corner to the next edge is, when that one is parallel */
    endAlong?: number;
}

const LEN = 1e-7;
const PAR = 1e-7;
const RATE = 1e-9;

const dot = (a: Pt, b: Pt): number => a.x * b.x + a.y * b.y;
const crs = (a: Pt, b: Pt): number => a.x * b.y - a.y * b.x;

function phaseAt(line: Line, t: number): number {
    let k = -1;
    for (let i = 0; i < line.phases.length; i++) if (line.phases[i]!.t <= t + 1e-12) k = i;
    return k;
}
const speedAt = (line: Line, t: number): number => {
    const k = phaseAt(line, t);
    return k < 0 ? 0 : line.phases[k]!.s;
};
function disp(line: Line, t: number): number {
    let s = 0;
    const ph = line.phases;
    for (let i = 0; i < ph.length; i++) {
        const from = ph[i]!.t;
        if (t <= from) break;
        const to = i + 1 < ph.length ? Math.min(t, ph[i + 1]!.t) : t;
        s += ph[i]!.s * (to - from);
    }
    return s;
}

/** Where two neighbouring edges meet at time t. */
function corner(e1: WEdge, e2: WEdge, t: number): Pt {
    const l1 = e1.line, l2 = e2.line;
    const den = crs(l1.n, l2.n);
    const o1 = l1.c + disp(l1, t);
    if (Math.abs(den) > PAR) {
        const o2 = l2.c + disp(l2, t);
        return {x: (o1 * l2.n.y - o2 * l1.n.y) / den, y: (l1.n.x * o2 - l2.n.x * o1) / den};
    }
    const along = e1.endAlong ?? dot(e1.B, l1.d);
    return {x: l1.n.x * o1 + l1.d.x * along, y: l1.n.y * o1 + l1.d.y * along};
}

/**
 * @param poly positive orientation (signedArea > 0), no repeated points
 * @param phases per edge i (poly[i] → poly[i+1]); empty = never moves
 * @param t0 the time at which the front is `poly`
 * @param tStop the front stops here; what is left becomes `flats`
 */
export function solveSkeleton(poly: readonly Pt[], phases: readonly (readonly SkPhase[])[], t0 = 0, tStop = Infinity): SkResult {
    const n = poly.length;
    const res: SkResult = {pieces: [], flats: [], vanish: Array.from({length: n}, () => t0)};
    if (n < 3) return res;
    const breaks = [...new Set(phases.flatMap(p => p.map(q => q.t)))].filter(t => t > t0 + 1e-12 && t < tStop).sort((a, b) => a - b);

    const lines: Line[] = [];
    for (let i = 0; i < n; i++) {
        const a = poly[i]!, b = poly[(i + 1) % n]!;
        const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const d = {x: (b.x - a.x) / l, y: (b.y - a.y) / l};
        // the inside is on the left in the positive sense
        const nn = {x: -d.y, y: d.x};
        lines.push({src: i, d, n: nn, c: dot(nn, a) - disp({src: i, d, n: nn, c: 0, phases: phases[i] ?? []}, t0), phases: phases[i] ?? []});
    }
    const mk = (line: Line, A: Pt, B: Pt, t: number): WEdge => ({line, A, B, A0: A, B0: B, a: A, b: B, phase: phaseAt(line, t), dirty: false});

    const emit = (e: WEdge, t: number): void => {
        if (e.line.src >= 0 && t > res.vanish[e.line.src]!) res.vanish[e.line.src] = t;
        if (e.line.src < 0 || e.phase < 0 || e.line.phases[e.phase]!.s <= 0) return;
        const raw = [e.a, e.b, e.B0, e.A0];
        const pts = raw.filter((p, i) => {
            const q = raw[(i + 1) % raw.length]!;
            return Math.hypot(p.x - q.x, p.y - q.y) > 1e-9;
        });
        if (pts.length >= 3 && signedArea(pts) > 1e-12) res.pieces.push({edge: e.line.src, phase: e.phase, polygon: pts});
    };
    const lengthOf = (e: WEdge): number => dot({x: e.B.x - e.A.x, y: e.B.y - e.A.y}, e.line.d);

    /** Apply the local rules until none fits. Returns false when nothing is left of the loop. */
    /** how far one may look ahead from t in a straight line: speeds change at the breaks */
    const ahead = (t: number): number => Math.min(1, (breaks.find(b => b > t + 1e-12) ?? Infinity) - t);
    const tidy = (loop: WEdge[], t: number): boolean => {
        const dt = ahead(t);
        let guard = 0;
        let changed = true;
        const drop = (k: number): void => {
            emit(loop[k]!, t);
            loop.splice(k, 1);
        };
        while (changed && loop.length >= 3 && guard++ < 10000) {
            changed = false;
            const m = loop.length;
            for (let k = 0; k < m && !changed; k++) {
                const e = loop[k]!, nx = loop[(k + 1) % m]!, pv = loop[(k - 1 + m) % m]!;
                if (lengthOf(e) <= LEN) {
                    // gone unless it is just being born (a step that opens)
                    const p1 = corner(pv, e, t + dt), p2 = corner(e, nx, t + dt);
                    if (dot({x: p2.x - p1.x, y: p2.y - p1.y}, e.line.d) / dt <= RATE) {
                        pv.dirty = nx.dirty = true;
                        pv.endAlong = undefined;
                        drop(k);
                        changed = true;
                        break;
                    }
                }
                const cr = crs(e.line.d, nx.line.d);
                if (Math.abs(cr) >= PAR) {
                    e.endAlong = undefined;
                    continue;
                }
                if (dot(e.line.d, nx.line.d) < 0) {
                    // a spike without width: the shorter side is used up, the longer one goes on from there
                    const le = lengthOf(e), ln = lengthOf(nx);
                    pv.dirty = e.dirty = nx.dirty = true;
                    loop[(k + 2) % m]!.dirty = true;
                    e.endAlong = undefined;
                    if (Math.abs(le - ln) <= LEN) {
                        pv.endAlong = undefined;
                        emit(e, t);
                        emit(nx, t);
                        const i2 = (k + 1) % m;
                        if (i2 > k) {
                            loop.splice(i2, 1);
                            loop.splice(k, 1);
                        } else {
                            loop.splice(k, 1);
                            loop.splice(i2, 1);
                        }
                    } else if (le > ln) {
                        e.B = nx.B;
                        drop((k + 1) % m);
                    } else {
                        nx.A = e.A;
                        pv.endAlong = undefined;
                        drop(k);
                    }
                    changed = true;
                    break;
                }
                // in one line
                const se = speedAt(e.line, t), sn = speedAt(nx.line, t);
                if (Math.abs(se - sn) <= 1e-6) {
                    e.endAlong ??= dot(e.B, e.line.d);
                    continue;
                }
                e.dirty = nx.dirty = true;
                e.endAlong = undefined;
                if (se === 0) {
                    // a standing edge has no plane of its own: the moving neighbour goes on over it
                    nx.A = e.A;
                    pv.dirty = true;
                    pv.endAlong = undefined;
                    drop(k);
                } else if (sn === 0) {
                    e.B = nx.B;
                    loop[(k + 2) % m]!.dirty = true;
                    drop((k + 1) % m);
                } else {
                    // two different pitches in one line: a vertical step between them
                    const dir = se > sn ? {x: -e.line.n.x, y: -e.line.n.y} : e.line.n;
                    const nn = {x: -dir.y, y: dir.x};
                    const step: Line = {src: -1, d: dir, n: nn, c: dot(nn, e.B), phases: []};
                    loop.splice(k + 1, 0, mk(step, e.B, e.B, t));
                }
                changed = true;
            }
        }
        if (loop.length < 3 || signedArea(loop.map(e => e.A)) < 1e-10) {
            for (const e of loop) emit(e, t);
            loop.length = 0;
            return false;
        }
        return true;
    };

    /** Close the pieces of the edges whose neighbourhood changed and begin new ones. */
    const settle = (loop: WEdge[], t: number): void => {
        const m = loop.length;
        for (let k = 0; k < m; k++) {
            const e = loop[k]!;
            const A = corner(loop[(k - 1 + m) % m]!, e, t), B = corner(e, loop[(k + 1) % m]!, t);
            if (e.dirty) {
                emit(e, t);
                e.a = A;
                e.b = B;
                e.phase = phaseAt(e.line, t);
                e.dirty = false;
            }
            e.A = e.A0 = A;
            e.B = e.B0 = B;
        }
    };
    const moveTo = (loop: WEdge[], t: number): void => {
        const m = loop.length;
        for (let k = 0; k < m; k++) {
            const e = loop[k]!;
            e.A = e.A0 = corner(loop[(k - 1 + m) % m]!, e, t);
            e.B = e.B0 = corner(e, loop[(k + 1) % m]!, t);
        }
    };
    const flat = (loop: WEdge[], t: number): void => {
        for (const e of loop) {
            e.A0 = e.A;
            e.B0 = e.B;
            emit(e, t);
        }
        const pts = loop.map(e => e.A).filter((p, i, all) => {
            const q = all[(i + 1) % all.length]!;
            return Math.hypot(p.x - q.x, p.y - q.y) > 1e-9;
        });
        if (pts.length >= 3 && signedArea(pts) > 1e-10) res.flats.push({polygon: pts, t});
    };

    const first: WEdge[] = lines.map((l, i) => mk(l, poly[i]!, poly[(i + 1) % n]!, t0));
    const stack: {loop: WEdge[]; t: number}[] = [{loop: first, t: t0}];
    let budget = 200 + 40 * n * n;
    while (stack.length) {
        const job = stack.pop()!;
        const loop = job.loop;
        let t = job.t;
        if (!tidy(loop, t)) continue;
        settle(loop, t);
        for (;;) {
            if (budget-- <= 0 || t >= tStop - 1e-12) {
                flat(loop, t);
                break;
            }
            const m = loop.length;
            // look ahead
            const dt = ahead(t);
            const next: Pt[] = [];
            for (let k = 0; k < m; k++) next.push(corner(loop[k]!, loop[(k + 1) % m]!, t + dt));
            let best = Infinity, bestSplit: {k: number; j: number} | null = null;
            for (let k = 0; k < m; k++) {
                const e = loop[k]!;
                const l0 = lengthOf(e);
                const l1 = dot({x: next[k]!.x - next[(k - 1 + m) % m]!.x, y: next[k]!.y - next[(k - 1 + m) % m]!.y}, e.line.d);
                if (l0 > LEN && (l1 - l0) / dt < -RATE) {
                    const tau = (dt * l0) / (l0 - l1);
                    if (tau < best) {
                        best = tau;
                        bestSplit = null;
                    }
                }
            }
            if (m > 3) {
                for (let k = 0; k < m; k++) {
                    // the corner between loop[k] and loop[k+1]
                    const P = loop[k]!.B, P1 = next[k]!;
                    for (let j = 0; j < m; j++) {
                        if (j === k || j === (k + 1) % m) continue;
                        const E = loop[j]!, L = E.line;
                        const g0 = dot(L.n, P) - (L.c + disp(L, t));
                        if (g0 < -LEN) continue;
                        const g1 = dot(L.n, P1) - (L.c + disp(L, t + dt));
                        if ((g1 - g0) / dt >= -RATE) continue;
                        const tau = Math.max(0, (dt * g0) / (g0 - g1)), f = tau / dt;
                        if (tau >= best - 1e-12) continue;
                        // inside the edge at that time?
                        const jp = (j - 1 + m) % m;
                        const ax = E.A.x + (next[jp]!.x - E.A.x) * f, ay = E.A.y + (next[jp]!.y - E.A.y) * f;
                        const bx = E.B.x + (next[j]!.x - E.B.x) * f, by = E.B.y + (next[j]!.y - E.B.y) * f;
                        const px = P.x + (P1.x - P.x) * f, py = P.y + (P1.y - P.y) * f;
                        const u = (px - ax) * L.d.x + (py - ay) * L.d.y;
                        const len = (bx - ax) * L.d.x + (by - ay) * L.d.y;
                        if (u < -LEN || u > len + LEN) continue;
                        // corners that sit in one place with this edge's end are its own neighbourhood, not a collision
                        let near = true;
                        for (let q = (k + 1) % m; q !== j; q = (q + 1) % m) if (lengthOf(loop[q]!) > LEN) { near = false; break; }
                        if (near) continue;
                        near = true;
                        for (let q = (j + 1) % m; q !== (k + 1) % m; q = (q + 1) % m) if (lengthOf(loop[q]!) > LEN) { near = false; break; }
                        if (near) continue;
                        best = tau;
                        bestSplit = {k, j};
                    }
                }
            }
            const tb = breaks.find(b => b > t + 1e-12) ?? Infinity;
            const te = t + best;
            if (Math.min(te, tb, tStop) === Infinity) {
                // nothing moves any more
                flat(loop, t);
                break;
            }
            if (tStop <= Math.min(te, tb)) {
                t = tStop;
                moveTo(loop, t);
                flat(loop, t);
                break;
            }
            if (tb <= te) {
                t = tb;
                moveTo(loop, t);
                for (const e of loop) e.dirty = true;
                if (!tidy(loop, t)) break;
                settle(loop, t);
                continue;
            }
            t = te;
            moveTo(loop, t);
            if (bestSplit) {
                const {k, j} = bestSplit;
                const P = loop[k]!.B;
                const E = loop[j]!;
                E.A0 = E.A;
                E.B0 = E.B;
                emit(E, t);
                const e1 = mk(E.line, E.A, P, t), e2 = mk(E.line, P, E.B, t);
                loop[k]!.dirty = loop[(k + 1) % m]!.dirty = true;
                loop[(j - 1 + m) % m]!.dirty = loop[(j + 1) % m]!.dirty = true;
                // one loop: k+1 … j−1, e1; the other: e2, j+1 … k
                const one: WEdge[] = [], two: WEdge[] = [e2];
                for (let q = (k + 1) % m; q !== j; q = (q + 1) % m) one.push(loop[q]!);
                one.push(e1);
                for (let q = (j + 1) % m; q !== (k + 1) % m; q = (q + 1) % m) two.push(loop[q]!);
                for (const e of [...one, ...two]) e.endAlong = undefined;
                stack.push({loop: two, t});
                stack.push({loop: one, t});
                break;
            }
            if (!tidy(loop, t)) break;
            settle(loop, t);
        }
    }
    return res;
}

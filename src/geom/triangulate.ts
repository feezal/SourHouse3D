// Triangles between points, with lines that have to be edges: a Delaunay triangulation by inserting point after point and turning edges round
// (Lawson), lines are forced in afterwards (Sloan). Own code. Places are kept as whole tenths of a millimetre: which side of a line a point lies
// on is then exact, so no triangle can come out the wrong way round.
import type {Pt} from '../model/types.ts';

/** tenths of a millimetre */
const GRID = 1e4;
/** the triangle around everything, in metres */
const AROUND = 2000;

const next = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const prev = (e: number): number => (e % 3 === 0 ? e + 2 : e - 1);

/** A net of triangles with a height at every corner. */
export class Net {
    readonly #x: number[] = [];
    readonly #y: number[] = [];
    readonly z: number[] = [];
    /** three corners for each triangle, all the same way round; edge e runs from corner e to the next one */
    readonly #corner: number[] = [];
    /** the same edge in the neighbour, -1 outside */
    readonly #twin: number[] = [];
    readonly #held: boolean[] = [];
    #last = 0;

    constructor() {
        const r = AROUND * GRID;
        this.#x.push(-r, r, 0);
        this.#y.push(-r, -r, r);
        this.z.push(0, 0, 0);
        this.#triangle(0, 1, 2);
    }

    get size(): number {
        return this.#x.length;
    }
    at(i: number): Pt {
        return {x: this.#x[i]! / GRID, y: this.#y[i]! / GRID};
    }

    /** A point with a height; where there is one already it gets the new height. Returns its number. */
    add(p: Pt, z: number): number {
        return this.#put(Math.round(p.x * GRID), Math.round(p.y * GRID), z, true);
    }

    /** Makes the line between two points an edge. Where it crosses one that is held already, both get a corner there, at the height of the new one. */
    hold(a: number, b: number, depth = 0): void {
        if (a === b || depth > 60) return;
        const X = this.#x, Y = this.#y, C = this.#corner, T = this.#twin;
        // the edge exists, or a corner lies on the way, or the triangle is found through which it leaves
        let out = -1;
        for (const e of this.#around(a)) {
            const u = C[next(e)]!, v = C[prev(e)]!;
            for (const w of [u, v]) {
                if (w === b) {
                    this.#hold(w === u ? e : prev(e));
                    return;
                }
                if (this.#side(a, b, w) === 0 && (X[w]! - X[a]!) * (X[b]! - X[a]!) + (Y[w]! - Y[a]!) * (Y[b]! - Y[a]!) > 0) {
                    this.hold(a, w, depth);
                    this.hold(w, b, depth + 1);
                    return;
                }
            }
            if (this.#side(a, b, u) < 0 && this.#side(a, b, v) > 0) out = next(e);
        }
        if (out < 0) return;
        const crossed: number[] = [];
        for (let e = out; ;) {
            if (this.#held[e]) {
                // the place where they meet is rounded, so the older one gets its corner there too
                const u = C[e]!, v = C[next(e)]!;
                this.#held[e] = this.#held[T[e]!] = false;
                const x = this.#meet(a, b, u, v);
                this.hold(u, x, depth + 1);
                this.hold(x, v, depth + 1);
                if (x === a || x === b) return this.hold(a, b, depth + 1);
                this.hold(a, x, depth + 1);
                this.hold(x, b, depth + 1);
                return;
            }
            crossed.push(e);
            const f = T[e]!, w = C[prev(f)]!;
            if (w === b) break;
            const s = this.#side(a, b, w);
            if (s === 0) {
                this.hold(a, w, depth + 1);
                this.hold(w, b, depth + 1);
                return;
            }
            e = s < 0 ? prev(f) : next(f);
        }
        this.#clear(a, b, crossed.map(e => [C[e]!, C[next(e)]!]));
    }

    /** Turns edges round until none crosses the line any more. */
    #clear(a: number, b: number, crossed: [number, number][]): void {
        const made: [number, number][] = [];
        for (let guard = crossed.length * crossed.length * 4 + 50; crossed.length && guard > 0; guard--) {
            const [u, v] = crossed.shift()!, e = this.#edge(u, v);
            if (e < 0) continue;
            const f = this.#twin[e]!, c = this.#corner[prev(e)]!, d = this.#corner[prev(f)]!;
            if (this.#side(c, d, u) * this.#side(c, d, v) >= 0) {
                crossed.push([u, v]);
                continue;
            }
            this.#flip(e);
            const shared = c === a || c === b || d === a || d === b;
            if (!shared && this.#side(a, b, c) * this.#side(a, b, d) < 0) crossed.push([c, d]);
            else made.push([c, d]);
        }
        const line = this.#edge(a, b);
        if (line >= 0) this.#hold(line);
        for (const [u, v] of made) {
            const e = this.#edge(u, v);
            if (e >= 0) this.#settle([e]);
        }
    }

    /** The triangles that are not beyond the held lines around everything. Counter-clockwise on a page with y upwards. */
    triangles(): number[] {
        const C = this.#corner, T = this.#twin, n = C.length / 3, outside = new Uint8Array(n), todo: number[] = [];
        for (let t = 0; t < n; t++) if (C[t * 3]! < 3 || C[t * 3 + 1]! < 3 || C[t * 3 + 2]! < 3) { outside[t] = 1; todo.push(t); }
        for (let t; (t = todo.pop()) !== undefined;) for (let e = t * 3; e < t * 3 + 3; e++) {
            const o = T[e]! < 0 ? -1 : Math.floor(T[e]! / 3);
            if (o >= 0 && !this.#held[e] && !outside[o]) { outside[o] = 1; todo.push(o); }
        }
        const out: number[] = [];
        for (let t = 0; t < n; t++) if (!outside[t]) out.push(C[t * 3]!, C[t * 3 + 1]!, C[t * 3 + 2]!);
        return out;
    }

    /** How a place lies in its triangle: the three corners and their shares. */
    find(p: Pt): {corners: [number, number, number]; shares: [number, number, number]} {
        const x = p.x * GRID, y = p.y * GRID, t = this.#locate(x, y), C = this.#corner, X = this.#x, Y = this.#y;
        const a = C[t * 3]!, b = C[t * 3 + 1]!, c = C[t * 3 + 2]!, d = (X[b]! - X[a]!) * (Y[c]! - Y[a]!) - (Y[b]! - Y[a]!) * (X[c]! - X[a]!);
        const v = ((x - X[a]!) * (Y[c]! - Y[a]!) - (y - Y[a]!) * (X[c]! - X[a]!)) / d, w = ((X[b]! - X[a]!) * (y - Y[a]!) - (Y[b]! - Y[a]!) * (x - X[a]!)) / d;
        return {corners: [a, b, c], shares: [1 - v - w, v, w]};
    }

    // ---------------------------------------------------------------- inside

    /** twice the area of a, b, p: positive when p is on the left of the way from a to b (y upwards) */
    #turn(a: number, b: number, x: number, y: number): number {
        const X = this.#x, Y = this.#y;
        return (X[b]! - X[a]!) * (y - Y[a]!) - (Y[b]! - Y[a]!) * (x - X[a]!);
    }
    #side(a: number, b: number, p: number): number {
        return Math.sign(this.#turn(a, b, this.#x[p]!, this.#y[p]!));
    }
    #triangle(a: number, b: number, c: number): number {
        const t = this.#corner.length;
        this.#corner.push(a, b, c);
        this.#twin.push(-1, -1, -1);
        this.#held.push(false, false, false);
        return t;
    }
    #link(e: number, f: number, held: boolean): void {
        this.#twin[e] = f;
        this.#held[e] = held;
        if (f >= 0) {
            this.#twin[f] = e;
            this.#held[f] = held;
        }
    }
    #hold(e: number): void {
        this.#held[e] = true;
        if (this.#twin[e]! >= 0) this.#held[this.#twin[e]!] = true;
    }
    /** the edges that leave a corner, one in each triangle around it */
    #around(a: number): number[] {
        const C = this.#corner, out: number[] = [], t = this.#locate(this.#x[a]!, this.#y[a]!) * 3, first = C[t] === a ? t : C[t + 1] === a ? t + 1 : t + 2;
        let e = first;
        do {
            out.push(e);
            e = this.#twin[prev(e)]!;
        } while (e >= 0 && e !== first);
        if (e < 0) for (let f = this.#twin[first]!; f >= 0; f = this.#twin[next(f)]!) out.push(next(f));
        return out;
    }
    #edge(u: number, v: number): number {
        for (const e of this.#around(u)) {
            if (this.#corner[next(e)] === v) return e;
            if (this.#corner[prev(e)] === v) return prev(e);
        }
        return -1;
    }
    #locate(x: number, y: number): number {
        const C = this.#corner, T = this.#twin, n = C.length / 3;
        let t = this.#last < n ? this.#last : 0;
        for (let i = 0; i < n + 10; i++) {
            let to = -1;
            for (let k = 0; k < 3; k++) {
                const e = t * 3 + (k + i) % 3;
                if (T[e]! >= 0 && this.#turn(C[e]!, C[next(e)]!, x, y) < 0) { to = Math.floor(T[e]! / 3); break; }
            }
            if (to < 0) return (this.#last = t);
            t = to;
        }
        return t;
    }

    #put(x: number, y: number, z: number, typed: boolean): number {
        const C = this.#corner, T = this.#twin, H = this.#held, t = this.#locate(x, y) * 3;
        for (let e = t; e < t + 3; e++) if (this.#x[C[e]!] === x && this.#y[C[e]!] === y) {
            if (typed) this.z[C[e]!] = z;
            return C[e]!;
        }
        const p = this.#x.length;
        this.#x.push(x);
        this.#y.push(y);
        this.z.push(z);
        const on = [t, t + 1, t + 2].find(e => this.#turn(C[e]!, C[next(e)]!, x, y) === 0);
        if (on === undefined) {
            const [a, b, c] = [C[t]!, C[t + 1]!, C[t + 2]!], [ab, bc, ca] = [T[t]!, T[t + 1]!, T[t + 2]!], [h0, h1, h2] = [H[t]!, H[t + 1]!, H[t + 2]!];
            C[t + 2] = p;
            const u = this.#triangle(b, c, p), v = this.#triangle(c, a, p);
            this.#link(t, ab, h0); this.#link(u, bc, h1); this.#link(v, ca, h2);
            this.#link(t + 1, u + 2, false); this.#link(u + 1, v + 2, false); this.#link(v + 1, t + 2, false);
            this.#settle([t, u, v]);
            return p;
        }
        // on an edge: both triangles beside it are parted
        const e = on, f = T[e]!, held = H[e]!, a = C[e]!, b = C[next(e)]!, c = C[prev(e)]!, te = e - e % 3;
        const bc = T[next(e)]!, hbc = H[next(e)]!, ca = T[prev(e)]!, hca = H[prev(e)]!;
        const d = f < 0 ? -1 : C[prev(f)]!, tf = f - f % 3, ad = f < 0 ? -1 : T[next(f)]!, had = f >= 0 && H[next(f)]!, db = f < 0 ? -1 : T[prev(f)]!, hdb = f >= 0 && H[prev(f)]!;
        C[te] = a; C[te + 1] = p; C[te + 2] = c;
        const u = this.#triangle(p, b, c);
        this.#link(te + 2, ca, hca); this.#link(u + 1, bc, hbc); this.#link(te + 1, u + 2, false);
        if (f < 0) {
            this.#link(te, -1, held); this.#link(u, -1, held);
            this.#settle([te + 2, u + 1]);
            return p;
        }
        C[tf] = b; C[tf + 1] = p; C[tf + 2] = d;
        const v = this.#triangle(p, a, d);
        this.#link(tf + 2, db, hdb); this.#link(v + 1, ad, had); this.#link(tf + 1, v + 2, false);
        this.#link(te, v, held); this.#link(u, tf, held);
        this.#settle([te + 2, u + 1, tf + 2, v + 1]);
        return p;
    }

    #flip(e: number): void {
        const C = this.#corner, T = this.#twin, H = this.#held, f = T[e]!, a = C[e]!, b = C[next(e)]!, c = C[prev(e)]!, d = C[prev(f)]!;
        const bc = T[next(e)]!, hbc = H[next(e)]!, ca = T[prev(e)]!, hca = H[prev(e)]!, ad = T[next(f)]!, had = H[next(f)]!, db = T[prev(f)]!, hdb = H[prev(f)]!;
        const t = e - e % 3, s = f - f % 3;
        C[t] = a; C[t + 1] = d; C[t + 2] = c;
        C[s] = d; C[s + 1] = b; C[s + 2] = c;
        this.#link(t, ad, had); this.#link(t + 2, ca, hca); this.#link(s, db, hdb); this.#link(s + 1, bc, hbc);
        this.#link(t + 1, s + 2, false);
    }

    /** Turns edges round whose neighbour's far corner lies in the circle of their own triangle, and then those around them. */
    #settle(edges: number[]): void {
        const C = this.#corner, T = this.#twin, todo = edges.map(e => [C[e]!, C[next(e)]!] as const);
        for (let guard = 20000; todo.length && guard > 0; guard--) {
            const [u, v] = todo.pop()!, e = this.#edge(u, v);
            if (e < 0 || T[e]! < 0 || this.#held[e]) continue;
            const f = T[e]!, c = C[prev(e)]!, d = C[prev(f)]!;
            if (this.#side(c, d, u) * this.#side(c, d, v) >= 0 || !this.#within(C[e]!, C[next(e)]!, c, d)) continue;
            this.#flip(e);
            todo.push([u, c], [c, v], [v, d], [d, u]);
        }
    }
    /** d lies clearly inside the circle through a, b, c */
    #within(a: number, b: number, c: number, d: number): boolean {
        const X = this.#x, Y = this.#y, rel = (i: number): [number, number, number] => {
            const x = X[i]! - X[d]!, y = Y[i]! - Y[d]!;
            return [x, y, x * x + y * y];
        };
        const [ax, ay, aa] = rel(a), [bx, by, bb] = rel(b), [cx, cy, cc] = rel(c), l = aa * (bx * cy - by * cx), m = bb * (ax * cy - ay * cx), n = cc * (ax * by - ay * bx);
        return l - m + n > 1e-13 * (Math.abs(l) + Math.abs(m) + Math.abs(n));
    }

    /** the point where the line a b crosses the edge u v, at the height of the line */
    #meet(a: number, b: number, u: number, v: number): number {
        const X = this.#x, Y = this.#y, p = this.#turn(u, v, X[a]!, Y[a]!), q = this.#turn(u, v, X[b]!, Y[b]!), t = p / (p - q);
        return this.#put(Math.round(X[a]! + (X[b]! - X[a]!) * t), Math.round(Y[a]! + (Y[b]! - Y[a]!) * t), this.z[a]! + (this.z[b]! - this.z[a]!) * t, false);
    }
}

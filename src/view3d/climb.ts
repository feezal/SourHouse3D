// A stair as one walks it: along its walking line with a click, freely between its two sides with the keys.
import {Path, type StairLayout} from '../geom/stairs.ts';
import {add, cross, dist, dot, lerp, mul, nearestOnSegment, norm, pointInPolygon, sub} from '../geom/vec.ts';
import type {Id, Pt} from '../model/types.ts';

/** how near one comes to the side of a stair, where a railing, a wall or nothing is */
const SIDE = 0.2;

export type Way = {step: number} | 'foot' | 'top' | null;

export class Flight {
    readonly id: Id;
    /** the storeys it joins; no `above`: it ends in the air */
    readonly below: Id;
    readonly above: Id | null;
    readonly layout: StairLayout;
    /** elevation of its foot */
    readonly base: number;
    readonly line: Path;
    /** where the walking line crosses the front of each step */
    readonly #fronts: number[] = [];
    readonly #left: Path;
    readonly #right: Path;
    readonly #side: number;

    constructor(id: Id, below: Id, above: Id | null, layout: StairLayout, base: number) {
        this.id = id;
        this.below = below;
        this.above = above;
        this.layout = layout;
        this.base = base;
        this.line = new Path(layout.walkingLine);
        this.#left = new Path(layout.left);
        this.#right = new Path(layout.right);
        const [a, b] = layout.steps[0]?.front ?? [{x: 0, y: 0}, {x: 1, y: 0}];
        this.#side = Math.min(SIDE, Math.max(0.05, dist(a, b) / 2 - 0.1));
        let s = 0;
        for (const x of layout.steps) this.#fronts.push(s = this.#crossing(x.front, s));
    }
    #crossing([a, b]: readonly [Pt, Pt], from: number): number {
        const {pts, at} = this.line, e = sub(b, a);
        for (let i = 1; i < pts.length; i++) {
            if (at[i]! < from - 1e-6) continue;
            const d = sub(pts[i]!, pts[i - 1]!), den = cross(d, e);
            if (Math.abs(den) < 1e-9) continue;
            const w = sub(a, pts[i - 1]!), t = cross(w, e) / den, u = cross(w, d) / den;
            const s = at[i - 1]! + t * (at[i]! - at[i - 1]!);
            if (t > -1e-3 && t < 1 + 1e-3 && u > -0.05 && u < 1.05 && s >= from - 1e-3) return Math.max(from, s);
        }
        return this.nearest(lerp(a, b, 0.5), from, this.line.length);
    }
    /** Does one point through an attic ladder, between its treads? Whoever does means the ladder. */
    behind(eye: {x: number; y: number; z: number}, to: {x: number; y: number; z: number}): boolean {
        const {hatch, left, right, facts} = this.layout, [foot, end] = this.layout.walkingLine;
        if (!hatch || !foot || !end) return false;
        const d = norm(sub(end, foot)), half = dist(left[0]!, right[0]!) / 2, over = (p: typeof eye): number => p.y - this.base - dot(sub({x: p.x, y: p.z}, foot), d) * Math.tan(facts.pitch * Math.PI / 180);
        const a = over(eye), b = over(to);
        if (a * b >= 0) return false;
        const q = sub(lerp({x: eye.x, y: eye.z}, {x: to.x, y: to.z}, a / (a - b)), foot), s = dot(q, d);
        return s > 0 && s < dist(foot, end) && Math.abs(cross(d, q)) < half;
    }
    get last(): number {
        return this.layout.steps.length - 1;
    }
    /** elevation of a step; before the first the floor, after the last the floor above */
    height(step: number): number {
        return this.base + (step < 0 ? 0 : this.layout.steps[step]?.z ?? this.layout.rise);
    }
    /** which step one is on at a length of the walking line */
    stepAt(s: number): number {
        return s >= this.line.length ? this.last + 1 : this.#fronts.findLastIndex(q => q <= s + 1e-6);
    }
    /** on the walking line, or straight on before its beginning and after its end */
    point(s: number): Pt {
        const {pts, length} = this.line;
        if (s < 0 && pts.length > 1) return add(pts[0]!, mul(norm(sub(pts[1]!, pts[0]!)), s));
        if (s > length && pts.length > 1) return add(pts.at(-1)!, mul(norm(sub(pts.at(-1)!, pts.at(-2)!)), s - length));
        return this.line.point(s);
    }
    /** the place on the walking line nearest to a point, between two lengths */
    nearest(p: Pt, from = 0, to = this.line.length): number {
        const {pts, at} = this.line;
        let best = from, d = Infinity;
        for (let i = 1; i < pts.length; i++) {
            if (at[i]! < from || at[i - 1]! > to) continue;
            const v = sub(pts[i]!, pts[i - 1]!), l = at[i]! - at[i - 1]!;
            const s = Math.min(to, Math.max(from, at[i - 1]! + Math.min(l, Math.max(0, dot(sub(p, pts[i - 1]!), v) / (l || 1))))), q = dist(p, this.line.point(s));
            if (q < d) { d = q; best = s; }
        }
        return best;
    }
    /** the same for somebody on a step: a spiral stair passes the same place more than once */
    along(p: Pt, step: number): number {
        return this.nearest(p, this.#fronts[Math.max(0, step - 1)] ?? 0, this.#fronts[step + 2] ?? this.line.length);
    }
    /** the step a point is on, of those near one */
    on(p: Pt, near: number): number {
        for (const i of [near, near + 1, near - 1, near + 2]) if (this.layout.steps[i] && pointInPolygon(p, this.layout.steps[i].polygon)) return i;
        return -1;
    }
    /** One step from p to q for somebody on `step`: another step, off the stair at one of its ends, or not at all. */
    move(p: Pt, q: Pt, step: number): Way {
        const i = this.on(q, step), steps = this.layout.steps;
        if (i >= 0) return this.#clear(q, i) || this.#off(q, i) > this.#off(p, step) ? {step: i} : null;
        if (step <= 1 && this.#through(q, steps[0]!.front) < 0) return 'foot';
        return step >= this.last - 1 && this.#through(q, steps[this.last]!.back) > 0 ? 'top' : null;
    }
    /** Is there no floor of this storey at a place, but the hole or the lowest steps? The higher ones stand in the way by themselves. */
    sides(x: number, y: number, storey: Id): boolean {
        const p = {x, y}, {steps, outline, hatch} = this.layout;
        return storey === this.above ? pointInPolygon(p, hatch ?? outline) : storey === this.below && steps.some(s => s.z < 0.5 && pointInPolygon(p, s.polygon));
    }
    /** From a floor onto the stair, over the front of its first step or the back of its last. */
    enter(p: Pt, q: Pt, storey: Id): number | null {
        const {steps} = this.layout, first = steps[0], last = steps[this.last];
        if (!first || !last) return null;
        if (storey === this.below && pointInPolygon(q, first.polygon) && this.#through(p, first.front) <= 0 && this.#clear(q, 0)) return 0;
        return storey === this.above && pointInPolygon(q, last.polygon) && this.#through(p, last.back) >= 0 && this.#clear(q, this.last) ? this.last : null;
    }
    /** how far beyond an edge that is crossed on the way up; NaN beside it */
    #through(p: Pt, [a, b]: readonly [Pt, Pt]): number {
        const u = norm(sub(b, a)), v = sub(p, a), s = dot(v, u);
        // left to right, so the way up is to the left of it as the plan has it
        return s < this.#side - 1e-3 || s > dist(a, b) - this.#side + 1e-3 ? NaN : u.y * v.x - u.x * v.y;
    }
    #off(p: Pt, i: number): number {
        const {steps} = this.layout, a = steps[Math.max(0, i - 2)]!.at, b = steps[i + 3]?.at ?? [this.#left.length, this.#right.length];
        return Math.min(...[this.#left, this.#right].map((side, k) => {
            const pts = side.between(a[k]!, b[k]!);
            return pts.length < 2 ? dist(p, pts[0]!) : Math.min(...pts.slice(1).map((q, j) => nearestOnSegment(p, pts[j]!, q).d));
        }));
    }
    #clear(p: Pt, i: number): boolean {
        return this.#off(p, i) >= this.#side - 1e-3;
    }
}

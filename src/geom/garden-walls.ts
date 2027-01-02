// Garden walls as the ground knows them: lines that earth does not pass. Nothing is attached to anything: where a wall stands, the bank behind it
// ends, and it runs out round the free end of the wall; take the wall away and the bank is back.
import type {Barrier, HomeDoc, Id, Pt} from '../model/types.ts';
import {add, cross, dist, leftOf, mul, nearestOnSegment, norm, r4, sub} from './vec.ts';

export type WallStyle = 'dry' | 'natural' | 'blocks' | 'panels' | 'gabion' | 'palisade' | 'sleepers' | 'clinker' | 'plaster';
/** What each kind is built like, in metres; `batter`: how far it leans back for each metre it is high. */
export const WALLS: Record<WallStyle, {thickness: number; batter: number; cap: NonNullable<Barrier['cap']>}> = {
    dry: {thickness: 0.4, batter: 0.1, cap: 'rough'}, natural: {thickness: 0.35, batter: 0, cap: 'stone'}, blocks: {thickness: 0.25, batter: 0, cap: 'stone'},
    panels: {thickness: 0.12, batter: 0, cap: 'none'}, gabion: {thickness: 0.5, batter: 0, cap: 'none'}, palisade: {thickness: 0.12, batter: 0, cap: 'none'},
    sleepers: {thickness: 0.2, batter: 0, cap: 'none'}, clinker: {thickness: 0.24, batter: 0, cap: 'brick'}, plaster: {thickness: 0.24, batter: 0, cap: 'stone'},
};
export const wallStyle = (b: Pick<Barrier, 'style'>): WallStyle => (b.style && b.style in WALLS ? b.style as WallStyle : 'dry');
export const wallThickness = (b: Pick<Barrier, 'style' | 'thickness'>): number => b.thickness ?? WALLS[wallStyle(b)].thickness;
export const wallBatter = (b: Pick<Barrier, 'style' | 'batter'>): number => b.batter ?? WALLS[wallStyle(b)].batter;
export const wallCap = (b: Pick<Barrier, 'style' | 'cap'>): NonNullable<Barrier['cap']> => b.cap ?? WALLS[wallStyle(b)].cap;

/** What holds earth. */
export interface Dam { id: Id; line: Pt[]; closed: boolean; half: number; /** its ends reach up to something else that holds: nothing runs out there */ sealed: [boolean, boolean]; /** as it was drawn, where `line` goes on into what it leans against */ own?: Pt[] }

/** the side lines of the ground run so far within the wall: the step between them is never seen */
const WITHIN = 0.02;
const clean = (pts: readonly Pt[]): Pt[] => pts.filter((p, i) => !i || dist(p, pts[i - 1]!) > 0.01);
const edges = (line: readonly Pt[], closed: boolean): [Pt, Pt][] => (closed ? line : line.slice(0, -1)).map((a, i): [Pt, Pt] => [a, line[(i + 1) % line.length]!]);
export const damEdges = (d: Dam): [Pt, Pt][] => edges(d.line, d.closed);
/** how far a place is from a line */
export const offLine = (p: Pt, line: readonly Pt[], closed: boolean): number => edges(line, closed).reduce((m, [a, b]) => Math.min(m, nearestOnSegment(p, a, b).d), Infinity);

/** A line moved to its left, corners mitred; of a closed one all corners. */
export function besideLine(line: readonly Pt[], closed: boolean, d: number): Pt[] {
    const n = line.length;
    return line.map((p, i) => {
        const before = i || closed ? line[(i + n - 1) % n]! : null, after = i + 1 < n || closed ? line[(i + 1) % n]! : null;
        const u = norm(before ? sub(p, before) : sub(after!, p)), v = norm(after ? sub(after, p) : sub(p, before!)), a = leftOf(u), c = leftOf(v);
        return add(p, mul(add(a, c), d / Math.max(0.35, 1 + a.x * c.x + a.y * c.y)));
    });
}

/** The walls of a garden on a storey, and what they lean against. */
export function damsOf(doc: HomeDoc, levelId: Id | undefined, exteriors: readonly (readonly Pt[])[], cheeks: readonly Dam[] = []): Dam[] {
    const out: Dam[] = [];
    for (const b of Object.values(doc.barriers ?? {})) {
        if (b.kind !== 'wall' || b.hidden || b.levelId !== levelId) continue;
        const line = clean(b.points), closed = b.closed === true && line.length > 2;
        if (line.length > 1) out.push({id: b.id, line, closed, half: wallThickness(b) / 2, sealed: [false, false]});
    }
    out.push(...cheeks);
    for (const d of out) if (!d.closed) for (const end of [0, 1] as const) {
        const i = end ? d.line.length - 1 : 0, p = d.line[i]!, u = norm(sub(p, d.line[end ? i - 1 : 1]!));
        // up to the house or another wall, and a hand's breadth into it
        const at = exteriors.some(r => offLine(p, r, true) < 0.3) ? 0.35 : out.reduce((m, o) => { const q = o === d ? Infinity : offLine(p, o.line, o.closed); return q < o.half + 0.12 ? Math.max(m, q + 0.05) : m; }, 0);
        if (at) { d.sealed[end] = true; d.own ??= d.line; d.line = d.line.map((q, k) => (k === i ? add(q, mul(u, at)) : q)); }
    }
    return out;
}
/** Both faces of it in the ground, from its first end to its last, and back. */
export const damSides = (d: Dam): [Pt[], Pt[]] => [besideLine(d.line, d.closed, d.half - WITHIN), besideLine(d.line, d.closed, WITHIN - d.half)];
export const withinDam = (d: Dam, p: Pt): boolean => offLine(p, d.line, d.closed) < d.half - WITHIN / 2;

const crosses = (p: Pt, q: Pt, a: Pt, b: Pt): boolean => {
    const d = sub(q, p), e = sub(b, a), s = sub(a, p), by = cross(d, e);
    if (Math.abs(by) < 1e-12) return false;
    const t = cross(s, e) / by, u = cross(s, d) / by;
    return t > 1e-9 && t < 1 - 1e-9 && u > -1e-9 && u < 1 + 1e-9;
};
/** Where a way first meets a wall, as a share of it; 1 when it does not. */
export function meets(p: Pt, q: Pt, walls: readonly (readonly [Pt, Pt])[]): number {
    const d = sub(q, p);
    let best = 1;
    for (const [a, b] of walls) if (crosses(p, q, a, b)) { const e = sub(b, a); best = Math.min(best, cross(sub(a, p), e) / cross(d, e)); }
    return best;
}

/** A place where a way bends round a wall, with the way that is left from there. */
export interface Turn { at: Pt; left: number; from: Pt }
/** The shortest way from a place to the edge of a pad, round the walls; null when they let none through. */
export class Ways {
    readonly turns: Turn[] = [];
    readonly #ring: readonly Pt[];
    readonly #walls: [Pt, Pt][];
    /** a wall that stands on the edge has its middle just within the pad or just without */
    readonly #into: number;
    readonly #dams: readonly Dam[];

    constructor(ring: readonly Pt[], dams: readonly Dam[], house: readonly (readonly Pt[])[]) {
        this.#ring = ring;
        this.#dams = dams;
        this.#walls = [...dams.flatMap(damEdges), ...house.flatMap(r => edges(r, true))];
        this.#into = dams.reduce((m, d) => Math.max(m, d.half), 0) + 0.05;
        const open: Pt[] = [];
        for (const d of dams) d.line.forEach((p, i) => {
            const n = d.line.length, end = !d.closed && (i === 0 ? 0 : i === n - 1 ? 1 : null);
            if (end === 0 || end === 1) {
                if (!d.sealed[end]) open.push(add(p, mul(norm(sub(p, d.line[end ? i - 1 : 1]!)), 0.01)));
                return;
            }
            for (const s of [0.01, -0.01]) open.push(besideLine(d.line, d.closed, s)[i]!);
        });
        for (const r of house) open.push(...besideLine(r, true, 0.01), ...besideLine(r, true, -0.01));
        // the nearest first, as far as all of them are known
        const rest = open.map(at => ({at, ...(this.#direct(at) ?? {left: Infinity, from: at})}));
        while (rest.length) {
            rest.sort((a, b) => b.left - a.left);
            const t = rest.pop()!;
            if (t.left === Infinity) break;
            this.turns.push(t);
            for (const o of rest) { const l = t.left + dist(o.at, t.at); if (l < o.left && meets(o.at, t.at, this.#walls) === 1) { o.left = l; o.from = t.from; } }
        }
    }
    #direct(p: Pt): {left: number; from: Pt} | null {
        let best: {left: number; from: Pt} | null = null;
        this.#ring.forEach((a, i) => {
            const q = nearestOnSegment(p, a, this.#ring[(i + 1) % this.#ring.length]!);
            if (best && q.d >= best.left) return;
            const on = q.d > 1e-6 ? add(q.p, mul(norm(sub(q.p, p)), this.#into)) : q.p;
            if (meets(p, on, this.#walls) === 1) best = {left: q.d, from: q.p};
        });
        return best;
    }
    from(p: Pt): {left: number; from: Pt; turn: Turn | null} | null {
        let best: {left: number; from: Pt; turn: Turn | null} | null = null;
        const d = this.#direct(p);
        if (d) best = {...d, turn: null};
        for (const t of this.turns) {
            const l = t.left + dist(p, t.at);
            if ((!best || l < best.left - 1e-9) && meets(p, t.at, this.#walls) === 1) best = {left: l, from: t.from, turn: t};
        }
        return best;
    }
    /** Is a place under a wall? */
    under(p: Pt): boolean { return this.#dams.some(d => offLine(p, d.line, d.closed) < d.half); }
    /** How far one gets from a place on a way, as a share of it. */
    free(p: Pt, q: Pt): number { return meets(p, q, this.#walls); }
}

/** Heights somebody gave beside a wall that stands free in a slope: they hold for its whole side. */
export interface SideHeights { left: {t: number; z: number}[]; right: {t: number; z: number}[] }
/** a height so near to a wall is the one at its foot */
export const AT_DAM = 1;
export function sideHeights(d: Dam, typed: readonly (Pt & {z: number})[]): SideHeights | null {
    const out: SideHeights = {left: [], right: []};
    for (const p of typed) {
        let run = 0, best = {d: AT_DAM + d.half, t: 0, left: true};
        for (const [a, b] of edges(d.own ?? d.line, d.closed)) {
            const q = nearestOnSegment(p, a, b), long = dist(a, b);
            if (q.d < best.d && q.t > 0 && q.t < 1) best = {d: q.d, t: run + q.t * long, left: (p.x - a.x) * leftOf(sub(b, a)).x + (p.y - a.y) * leftOf(sub(b, a)).y > 0};
            run += long;
        }
        if (best.d < AT_DAM + d.half && best.d > 0.01) out[best.left ? 'left' : 'right'].push({t: r4(best.t), z: p.z});
    }
    for (const s of [out.left, out.right]) s.sort((a, b) => a.t - b.t);
    return out.left.length || out.right.length ? out : null;
}
/** The height on a side at a place along the wall: even between two that were given, and level beyond. */
export function heightAlong(side: readonly {t: number; z: number}[], t: number): number {
    const i = side.findIndex(s => s.t >= t);
    if (i === 0) return side[0]!.z;
    if (i < 0) return side.at(-1)!.z;
    const a = side[i - 1]!, b = side[i]!;
    return b.t - a.t < 1e-6 ? b.z : a.z + ((b.z - a.z) * (t - a.t)) / (b.t - a.t);
}

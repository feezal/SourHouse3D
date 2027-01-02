// Where the numbers of the selected thing stand on the screen, and which of them are there at all: the same rule in the plan and in 3D.
// They must be one click away and must not bury what they belong to. So the first ones stay, others give way when there is no room,
// and the rest come when the pointer comes near the length they measure. Everything here is in the view's pixels.
import {add, boundsOf, dist, dot, leftOf, lerp, mul, nearestOnSegment, norm, pointInPolygon, signedArea, sub} from '../geom/vec.ts';
import type {Pt} from '../model/types.ts';

export interface Chip {
    id: string;
    /** the ends of the line that is measured; the same point twice for what has no length in this view */
    a: Pt;
    b: Pt;
    /** where the number stands if nothing is in the way, and how it lies (degrees) */
    at: Pt;
    angle: number;
    w: number;
    h: number;
    /** 0 always, 1 if there is room, 2 only near the pointer */
    rank: 0 | 1 | 2;
    /** a height: from the side it is a length, from above only a point — there it waits for the pointer */
    upright?: boolean;
    /** hidden by the thing itself */
    behind?: boolean;
    /** with what it becomes one number when the thing is small */
    pair?: string;
}
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface PlacedChip { id: string; /** the chips whose lines belong to it: two for a pair */ of: string[]; pair?: string; p: Pt; angle: number; w: number; h: number }
export interface ChipScene {
    /** the outline of the thing; null: nothing that could be buried (a room is all floor) */
    body: readonly Pt[] | null;
    taken: readonly Box[];
    pointer: Pt | null;
    /** what stood there a moment ago: it stays while the pointer is on its way to it */
    before: readonly PlacedChip[];
    /** width of a pair's number */
    pairs: ReadonlyMap<string, number>;
    size: {w: number; h: number};
}

/** smaller than this on the screen, a thing gets one number for both its sides */
const SMALL = 120;
const NEAR = 34;
/** at most so many come to the pointer at once */
const GUESTS = 2;
/** and so many stand by themselves at a small thing */
const FEW = 3;
const GAP = 8;

export const boxAround = (p: Pt, angle: number, w: number, h: number): Box => {
    const c = Math.abs(Math.cos((angle * Math.PI) / 180)), s = Math.abs(Math.sin((angle * Math.PI) / 180));
    const x = (w * c + h * s) / 2, y = (w * s + h * c) / 2;
    return {x0: p.x - x, y0: p.y - y, x1: p.x + x, y1: p.y + y};
};
export const meet = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function hull(points: readonly Pt[]): Pt[] {
    const s = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
    if (s.length < 3) return s;
    const half = (list: readonly Pt[]): Pt[] => {
        const out: Pt[] = [];
        for (const p of list) {
            while (out.length > 1) {
                const a = out.at(-2)!, b = out.at(-1)!;
                if ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) > 0) break;
                out.pop();
            }
            out.push(p);
        }
        return out.slice(0, -1);
    };
    return [...half(s), ...half(s.reverse())];
}
/** The part of a convex outline inside a box, as an area. */
function shared(poly: readonly Pt[], b: Box): number {
    let out: Pt[] = [...poly];
    for (const [k, v, keep] of [['x', b.x0, 1], ['x', b.x1, -1], ['y', b.y0, 1], ['y', b.y1, -1]] as const) {
        const now: Pt[] = [], inside = (p: Pt) => (p[k] - v) * keep >= 0;
        out.forEach((p, i) => {
            const q = out[(i + 1) % out.length]!;
            if (inside(p)) now.push(p);
            if (inside(p) !== inside(q)) now.push(lerp(p, q, (v - p[k]) / (q[k] - p[k])));
        });
        out = now;
    }
    return out.length > 2 ? Math.abs(signedArea(out)) : 0;
}
const grown = (b: Box, by: number): Box => ({x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by});
const away = (p: Pt, b: Box): number => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));

/** The middle of what one sees of a line that runs out of the view; null: nothing of it is there. */
function middle(a: Pt, b: Pt, size: {w: number; h: number}): Pt | null {
    let t0 = 0, t1 = 1;
    for (const [k, max] of [['x', size.w], ['y', size.h]] as const) {
        const d = b[k] - a[k];
        if (Math.abs(d) < 1e-6) {
            if (a[k] < 0 || a[k] > max) return null;
            continue;
        }
        const u = (0 - a[k]) / d, v = (max - a[k]) / d;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
    }
    return t0 >= t1 ? null : lerp(a, b, (t0 + t1) / 2);
}

/** So small that numbers and handles of full size would be all one sees of it. */
export const isSmall = (body: readonly Pt[] | null): boolean => {
    const b = body && boundsOf(body);
    return !!b && Math.max(b.maxX - b.minX, b.maxY - b.minY) < SMALL;
};

/** From the middle of a thing to its handles at least so far: what is nearer to the middle takes the thing itself. */
const CLEAR = 24;
export interface Stood<T> { of: T; p: Pt; /** of a handle beside something narrow: the middle it leaves free */ middle?: Pt }
/**
 * Where handles stand on the screen: on the thing, but beside it where it is narrower than two of them, so that its middle can
 * be taken and moved. What sits in the middle anyway (a wall's own handle) stays. On something small one does not stand on another.
 */
export function standHandles<T extends {p: Pt; shape: string}>(handles: readonly T[], body: readonly Pt[] | null): Stood<T>[] {
    const h = body && body.length > 2 ? hull(body) : null, b = h && h.length > 2 ? boundsOf(h) : null, small = isSmall(h);
    if (!h || !b) return handles.map(of => ({of, p: of.p}));
    const c = {x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2};
    const stood = handles.map((of): Stood<T> => {
        const r = dist(of.p, c);
        if (r < 1) return {of, p: of.p};
        const u = norm(sub(of.p, c)), along = h.map(p => dot(sub(p, c), u));
        if (Math.max(...along) - Math.min(...along) >= 2 * CLEAR) return {of, p: of.p};
        // turning stands farther out than the side it is beside
        return {of, p: add(c, mul(u, Math.max(r, of.shape === 'rotate' ? CLEAR + 20 : CLEAR))), middle: c};
    });
    if (!small) return stood;
    const first = (x: Stood<T>) => dist(x.of.p, c) < 1 || x.of.shape === 'plug' || x.of.shape === 'gate' ? 0 : x.of.shape === 'rotate' || x.of.shape === 'height' ? 1 : x.of.shape === 'move' ? 3 : 2, kept: Stood<T>[] = [];
    for (const x of [...stood].sort((a, d) => first(a) - first(d))) if (kept.every(k => dist(k.p, x.p) >= 15)) kept.push(x);
    return stood.filter(x => kept.includes(x));
}
/** Is the pointer nearer to the middle of the thing than to the handle beside it? Then the thing is meant. */
export const meansMiddle = (p: Pt, handle: Pt, middle: Pt | undefined): boolean => !!middle && dist(p, middle) < dist(p, handle);

export function placeChips(chips: readonly Chip[], s: ChipScene): {placed: PlacedChip[]; /** some wait for the pointer */ waiting: boolean} {
    const body = s.body && s.body.length > 2 ? hull(s.body) : null, bodyArea = body ? Math.max(1, Math.abs(signedArea(body))) : 1;
    const box = s.body?.length ? {
        x0: Math.min(...s.body.map(p => p.x)), y0: Math.min(...s.body.map(p => p.y)),
        x1: Math.max(...s.body.map(p => p.x)), y1: Math.max(...s.body.map(p => p.y)),
    } : null;
    const small = isSmall(s.body), paired = small && s.pairs.size > 0;

    interface Want { chip: Chip; of: string[]; rank: 0 | 1 | 2 }
    const wants: Want[] = [];
    for (const c of chips) {
        if (c.pair && paired && box) {
            const mate = wants.find(x => x.chip.pair === c.pair);
            if (mate) { mate.of.push(c.id); continue; }
            const w = s.pairs.get(c.pair)!;
            wants.push({chip: {...c, angle: 0, w, a: {x: box.x0, y: box.y0}, b: {x: box.x1, y: box.y0}, at: {x: (box.x0 + box.x1) / 2, y: box.y0 - GAP - c.h / 2}}, of: [c.id], rank: 0});
            continue;
        }
        if (c.behind) continue;
        const point = c.upright && dist(c.a, c.b) < 40;
        wants.push({chip: c, of: [c.id], rank: c.rank === 1 && (paired || point || (small && wants.filter(x => x.rank < 2).length >= FEW)) ? 2 : c.rank});
    }

    // who comes to the pointer
    const m = s.pointer, on = !!m && !!body && pointInPolygon(m, body);
    const near = new Map<string, number>();
    if (m) for (const {chip, rank} of wants) {
        if (rank !== 2) continue;
        const old = s.before.find(x => x.id === chip.id);
        const d = Math.min(nearestOnSegment(m, chip.a, chip.b).d, away(m, boxAround(chip.at, chip.angle, chip.w, chip.h)));
        if (old && away(m, boxAround(old.p, old.angle, old.w, old.h)) < NEAR) near.set(chip.id, d - NEAR);
        // on the thing itself one wants to take the thing
        else if (d < (on ? 8 : NEAR)) near.set(chip.id, d);
    }
    const guests = new Set([...near].sort((a, b) => a[1] - b[1]).slice(0, GUESTS).map(x => x[0]));

    const taken = [...s.taken], placed: PlacedChip[] = [];
    const go = wants.filter(x => x.rank !== 2 || guests.has(x.chip.id)).sort((a, b) => a.rank - b.rank);
    for (const {chip: c, of, rank} of go) {
        const seen = middle(c.a, c.b, s.size), home = seen && dist(c.a, c.b) > 1 ? add(c.at, sub(seen, lerp(c.a, c.b, 0.5))) : c.at;
        const u = dist(c.a, c.b) > 1 ? norm(sub(c.b, c.a)) : {x: 1, y: 0}, k = leftOf(u);
        // an inside length beyond the wall would read as the outside one
        const side = (p: Pt) => (box ? dot(sub(p, {x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2}), k) : 0), own = side(home);
        let best: Pt | null = null, cost = rank === 1 ? 90 : Infinity;
        for (let j = 0; j <= 9; j++) for (const sj of j ? [1, -1] : [1]) for (let i = 0; i <= 5; i++) for (const si of i ? [1, -1] : [1]) {
            const by = add(mul(u, si * i * 16), mul(k, sj * j * 12)), way = Math.hypot(by.x, by.y) + i;
            if (way >= cost) continue;
            const p = add(home, by), b = boxAround(p, c.angle, c.w, c.h);
            const buried = body ? shared(body, grown(b, GAP / 2)) / bodyArea : 0;
            const out = Math.max(0, 4 - b.x0, 4 - b.y0, b.x1 - s.size.w + 4, b.y1 - s.size.h + 4);
            const total = way + (buried > 0 ? 25 + buried * 600 : 0) + (seen ? out * 6 : 0) + (side(p) * own < 0 ? 60 : 0);
            if (total >= cost || taken.some(t => meet(t, grown(b, 2)))) continue;
            best = p;
            cost = total;
        }
        if (!best) continue;
        taken.push(boxAround(best, c.angle, c.w, c.h));
        placed.push({id: of.length > 1 ? c.pair! : c.id, of, ...(of.length > 1 ? {pair: c.pair!} : {}), p: best, angle: c.angle, w: c.w, h: c.h});
    }
    return {placed, waiting: wants.some(x => x.rank === 2)};
}

// A chair within reach of a table turns to its edge and takes one of the places there.
import {itemType} from '../catalog/index.ts';
import type {ItemType} from '../catalog/types.ts';
import {add, dot, mul, rotate, roundPt, sub} from '../geom/vec.ts';
import {onLevel} from '../model/doc.ts';
import type {HomeDoc, Id, Item, Pt} from '../model/types.ts';
import {angleOf, snapValue, turn, type Held, type Mark, type Word} from './snap.ts';

/** what one sits on at a table; armchairs stand where they like */
export const isSeat = (type: Pick<ItemType, 'category' | 'keywords'> | undefined): boolean =>
    !!type && ['dining', 'office', 'outdoor'].includes(type.category) && !!type.keywords?.some(k => /stuhl|hocker/.test(k));
const TABLE = /^(table-|desk|garden-table|kitchen-island)/;
/** a bar stool belongs to a high table, a chair to a usual one */
const fits = (table: Item, tall: boolean): boolean => TABLE.test(table.type) && table.d >= 0.5 && (tall ? table.h >= 0.88 : table.h >= 0.6 && table.h < 0.88);
const isRound = (i: Item): boolean => /^table-(round|bar)$/.test(i.type) && Math.abs(i.w - i.d) < 0.01;

/** how far a chair's front is under the table, how far off that it still is pushed in, how wide a place is, and from how far off a table is meant (metres) */
const UNDER = 0.12, LOOSE = 0.25, PLACE = 0.55, REACH = 0.3;

export interface Seat { p: Pt; rotation: number; words: Word[]; held: Held; table: Id }
export interface SeatOptions { pxPerM: number; grid: number; held?: Held | undefined; skip: ReadonlySet<Id> }

/** Where a chair goes when the pointer says p, or null when no table is near. */
export function seatAt(doc: HomeDoc, levelId: Id, type: ItemType | undefined, i: {w: number; d: number}, p: Pt, o: SeatOptions): Seat | null {
    if (!isSeat(type)) return null;
    const tall = type!.id === 'bar-stool', all = onLevel(doc.items, levelId).filter(x => !x.hidden && !o.skip.has(x.id));
    let best: {table: Item; q: Pt; away: number} | null = null;
    for (const table of all) {
        if (!fits(table, tall)) continue;
        const q = rotate(sub(p, table), -table.rotation), away = isRound(table) ? Math.hypot(q.x, q.y) - table.w / 2 : Math.max(Math.abs(q.x) - table.w / 2, Math.abs(q.y) - table.d / 2);
        if (away <= i.d / 2 + REACH && (!best || away < best.away)) best = {table, q, away};
    }
    if (!best) return null;
    const {table, q, away} = best, chairs = all.filter(x => isSeat(itemType(x.type))).map(x => rotate(sub(x, table), -table.rotation));
    // pushed in, unless it is clearly held off or pushed under
    const tucked = i.d / 2 - UNDER, near = Math.abs(away - tucked) < LOOSE ? {v: tucked, word: 'seat' as const} : {v: snapValue(Math.max(i.d / 2 - 0.4, away), [], {pxPerM: o.pxPerM, grid: o.grid}).v, word: null};
    const done = (local: Pt, out: Pt, word: Word | null, key: string | null): Seat => ({
        p: roundPt(add(table, rotate(local, table.rotation))), table: table.id,
        // its front (+y at rotation 0) looks at the table
        rotation: Math.round(((angleOf(rotate(mul(out, -1), table.rotation)) - 90 + 720) % 360) * 100) / 100,
        words: [...(near.word ? [near.word] : []), ...(word ? [word] : [])], held: key ? {t: key} : {},
    });
    if (isRound(table)) {
        const r = table.w / 2, marks: Mark[] = [];
        for (let a = -180; a <= 180; a += 45) marks.push({at: a, word: 'gap', rank: 0});
        for (let a = -180; a <= 180; a += 60) marks.push({at: a, word: 'gap', rank: 1});
        // across from one that is there
        for (const c of chairs) if (Math.hypot(c.x, c.y) < r + 0.8) marks.push({at: turn(180, angleOf(c)), word: 'level', rank: 1});
        const s = snapValue(turn(0, angleOf(q)), marks, {pxPerM: o.pxPerM * (r + near.v) * Math.PI / 180, grid: 5, held: o.held?.t ?? null});
        const out = rotate({x: 1, y: 0}, s.v);
        return done(mul(out, r + near.v), out, s.word, s.key);
    }
    const ends = Math.abs(q.x) - table.w / 2 > Math.abs(q.y) - table.d / 2;
    const out: Pt = ends ? {x: Math.sign(q.x) || 1, y: 0} : {x: 0, y: Math.sign(q.y) || 1}, along: Pt = ends ? {x: 0, y: 1} : {x: 1, y: 0};
    const half = (ends ? table.d : table.w) / 2, deep = (ends ? table.w : table.d) / 2;
    // as many places as there is room for, one less, and the middle; not where somebody sits already
    const most = Math.max(1, Math.floor(2 * half / Math.max(PLACE, i.w + 0.02) + 1e-6)), marks: Mark[] = [];
    const row = chairs.filter(c => Math.abs(dot(c, out) - deep) < 0.6 && Math.abs(dot(c, along)) < half + 0.1).map(c => dot(c, along));
    for (const n of new Set([1, most - 1, most])) for (let k = 0; k < n; k++) {
        const at = ((k + 0.5) / n * 2 - 1) * half;
        if (!row.some(x => Math.abs(x - at) < i.w * 0.8)) marks.push({at, word: n === 1 ? 'middle' : 'gap', rank: n === most ? 0 : 1});
    }
    for (const c of chairs) if (Math.abs(-dot(c, out) - deep) < 0.6 && Math.abs(dot(c, along)) < half) marks.push({at: dot(c, along), word: 'level', rank: 1});
    const room = Math.max(0, half - i.w / 2), s = snapValue(Math.min(room, Math.max(-room, dot(q, along))), marks, {...o, held: o.held?.t ?? null});
    // not into the lap of the neighbour: beside it, where there is room
    const next = row.find(x => Math.abs(x - s.v) < i.w - 1e-3), free = next === undefined ? [] : [1, -1].map(k => next + k * i.w).filter(v => Math.abs(v) <= room && !row.some(x => Math.abs(x - v) < i.w - 1e-3));
    const beside = free.toSorted((a, b) => Math.abs(a - s.v) - Math.abs(b - s.v))[0];
    return done(add(mul(out, deep + near.v), mul(along, beside ?? s.v)), out, beside === undefined ? s.word : null, s.key);
}

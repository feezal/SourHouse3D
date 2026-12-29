// Furniture made of columns and rows whose cells each hold something of their own. What it consists of is ONE parameter, a short text, so undo,
// copies, files, the server and the assistant treat it like any other:
//
//   400 800 400 / 200 drawer drawer#93a08c - / 400 back flap back
//
// First the columns from left to right, then the rows from the TOP down as one sees them from the front: the height, then a cell per column.
// Sizes are millimetres (a tenth at the finest). A cell is what is in it, with a colour of its own behind '#'; '-' is left out.
import type {GridParam, ItemSize, ItemType, Params, Text} from './types.ts';

export interface Cell { is: string; color?: string }
/** millimetres; `cells[row][column]`, row 0 on top */
export interface Grid { cols: number[]; rows: number[]; cells: Cell[][] }
export interface Content { id: string; name: Text }
/** What the lines of a piece may measure (mm), and what is added to their sum outside. */
export interface GridRules {
    /** the usual sizes; the only ones there are, unless `free` */
    w: readonly number[];
    h: readonly number[];
    d: readonly number[];
    free: boolean;
    /** outside = sum of the columns (rows, the depth) + this */
    add: number;
    /** what it stands on */
    base: number;
    colors: readonly {name: Text; color: string}[];
}
/** What makes an ItemType a piece of columns and rows. */
export interface GridKind {
    /** the parameter that holds it */
    param: string;
    contents: readonly Content[];
    rules(params: Params): GridRules;
    /** parameters after whose change everything is measured anew, by the rules that hold then */
    system?: readonly string[];
}

export const MOST = {cols: 12, rows: 10, least: 50, largest: 2000};
export const NONE = '-';
const round = (v: number): number => Math.round(v * 10) / 10;
export const sum = (list: readonly number[]): number => round(list.reduce((a, b) => a + b, 0));
const metres = (mm: number): number => Math.round(mm * 10) / 1e4;

/** null: that is no grid. `known`: what a cell may hold; anything else is no grid either. */
export function readGrid(text: unknown, known?: readonly Content[]): Grid | null {
    if (typeof text !== 'string' || text.length > 4000) return null;
    const [head, ...lines] = text.split('/').map(x => x.trim().split(/\s+/)), size = (x: string): number => (/^\d{1,4}(\.\d)?$/.test(x) ? Number(x) : NaN);
    const fits = (v: number): boolean => v >= MOST.least && v <= MOST.largest;
    const cols = head!.map(size), rows = lines.map(x => size(x[0]!));
    if (![...cols, ...rows].every(fits) || cols.length > MOST.cols || !rows.length || rows.length > MOST.rows) return null;
    const cells: Cell[][] = [];
    for (const [, ...list] of lines) {
        if (list.length !== cols.length) return null;
        const row: Cell[] = [];
        for (const x of list) {
            const m = /^(-|[a-z][a-z0-9-]*)(#[0-9a-f]{6})?$/.exec(x);
            if (!m || (known && m[1] !== NONE && !known.some(c => c.id === m[1]))) return null;
            row.push({is: m[1]!, ...(m[2] && m[1] !== NONE ? {color: m[2]} : {})});
        }
        cells.push(row);
    }
    return cells.some(r => r.some(c => c.is !== NONE)) ? {cols, rows, cells} : null;
}
export const writeGrid = (g: Grid): string =>
    [g.cols.map(round).join(' '), ...g.rows.map((h, r) => `${round(h)} ${g.cells[r]!.map(c => `${c.is}${c.color ?? ''}`).join(' ')}`)].join(' / ');

/** What a piece is made of; the usual one of its type when what is stored cannot be read. */
export function gridOf(type: ItemType, params: Params): Grid {
    const {param, contents} = type.grid!, spec = type.params!.find(p => p.id === param)!;
    return readGrid(params[param], contents) ?? readGrid(spec.default)!;
}
/** Outside, metres. */
export const sizeOf = (g: Grid, r: GridRules, d: number): ItemSize => ({w: metres(sum(g.cols) + r.add), d: metres(d + r.add), h: metres(sum(g.rows) + r.add + r.base)});

// ---- editing ------------------------------------------------------------------------------------------------------------------

export type Axis = 'w' | 'd' | 'h';
type Lines = 'cols' | 'rows';
/** One more line beside line `i`, with what is in that one. `after`: to its right, below it. */
export function addLine(g: Grid, lines: Lines, i: number, after: boolean): Grid {
    if (g[lines].length >= MOST[lines]) return g;
    const at = after ? i + 1 : i, size = g[lines].toSpliced(at, 0, g[lines][i]!);
    return lines === 'cols' ? {...g, cols: size, cells: g.cells.map(r => r.toSpliced(at, 0, r[i]!))} : {...g, rows: size, cells: g.cells.toSpliced(at, 0, g.cells[i]!)};
}
export function dropLines(g: Grid, lines: Lines, out: readonly number[]): Grid {
    const keep = <T>(list: readonly T[]): T[] => list.filter((_, i) => !out.includes(i));
    const next = lines === 'cols' ? {...g, cols: keep(g.cols), cells: g.cells.map(keep)} : {...g, rows: keep(g.rows), cells: keep(g.cells)};
    return next[lines].length && next.cells.some(r => r.some(c => c.is !== NONE)) ? next : g;
}
/** Outermost lines without anything in them are not there: a piece ends where it ends. The last cell of all stays. */
export function trimmed(g: Grid): Grid {
    const empty = (cells: readonly Cell[]): boolean => cells.every(c => c.is === NONE), col = (i: number): Cell[] => g.cells.map(r => r[i]!);
    for (const i of [0, g.rows.length - 1]) if (g.rows.length > 1 && empty(g.cells[i]!)) return trimmed(dropLines(g, 'rows', [i]));
    for (const i of [0, g.cols.length - 1]) if (g.cols.length > 1 && empty(col(i))) return trimmed(dropLines(g, 'cols', [i]));
    return g;
}
/** null: nothing would be left */
export function setCells(g: Grid, at: readonly (readonly [row: number, col: number])[], change: (c: Cell) => Cell): Grid | null {
    const cells = g.cells.map((r, i) => r.map((c, k) => (at.some(([a, b]) => a === i && b === k) ? change(c) : c)));
    return cells.some(r => r.some(c => c.is !== NONE)) ? trimmed({...g, cells}) : null;
}

// ---- measures -----------------------------------------------------------------------------------------------------------------

export interface Shaped { size: ItemSize; params: Params }
const LINES = {w: 'cols', h: 'rows'} as const;
const nearest = (list: readonly number[], v: number): number => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** The piece after some of its parameters changed. What was typed for its outside stays as exact as it was: only the difference is added. */
export function regrid(type: ItemType, size: ItemSize, from: Params, to: Params): Shaped {
    const kind = type.grid!, a = kind.rules(from), b = kind.rules(to), was = gridOf(type, from);
    let now = gridOf(type, to), {d} = size;
    if (kind.system?.some(k => from[k] !== to[k])) {
        const fit = (list: readonly number[], v: number): number => (b.free ? v : nearest(list, v));
        now = {...now, cols: now.cols.map(v => fit(b.w, v)), rows: now.rows.map(v => fit(b.h, v))};
        d = b.free ? d : metres(nearest(b.d, d * 1000 - b.add) + b.add);
        return {size: {...sizeOf(now, b, 0), d}, params: {...to, [kind.param]: writeGrid(now)}};
    }
    const more = (v: number, mm: number): number => Math.round((v + mm / 1000) * 1e4) / 1e4;
    return {size: {w: more(size.w, sum(now.cols) - sum(was.cols)), d, h: more(size.h, sum(now.rows) - sum(was.rows) + b.base - a.base)}, params: to};
}

/** Every line grows by the same share; the last one takes what rounding leaves over, so the sum is exact. */
function stretched(list: readonly number[], total: number): number[] | null {
    const k = total / sum(list), out = list.map(v => round(v * k));
    out[out.length - 1] = round(total - sum(out.slice(0, -1)));
    return out.every(v => v >= MOST.least && v <= MOST.largest) ? out : null;
}
/** Other ways to lay the lines, the smallest change first: one line of another size, more or fewer at the end, all alike. */
function ways(g: Grid, lines: Lines, usual: readonly number[]): Grid[] {
    const list = g[lines], n = list.length, out: Grid[] = [];
    const put = (size: number[]): Grid => {
        let next = g;
        for (let i = n; i < size.length; i++) next = addLine(next, lines, next[lines].length - 1, true);
        if (size.length < n) next = dropLines(next, lines, Array.from({length: n - size.length}, (_, i) => size.length + i));
        return next[lines].length === size.length ? {...next, [lines]: size} : g;
    };
    for (let i = n - 1; i >= 0; i--) for (const v of usual) out.push(put(list.with(i, v)));
    for (let k = 1; k < n; k++) out.push(put(list.slice(0, k)));
    for (const v of usual) for (let k = 1; n + k <= MOST[lines]; k++) out.push(put([...list, ...Array<number>(k).fill(v)]));
    for (const v of usual) for (let k = 1; k <= MOST[lines]; k++) out.push(put(Array<number>(k).fill(v)));
    return out.filter(x => x !== g);
}

/**
 * The piece with another width, depth or height outside (metres): exactly that one, or, where the system has no such size, the nearest
 * ones it has, smaller and larger. Nothing is rounded behind anybody's back.
 */
export function withSize(type: ItemType, size: ItemSize, params: Params, axis: Axis, wanted: number): Shaped | {near: number[]} {
    const kind = type.grid!, r = kind.rules(params), g = gridOf(type, params);
    if (Math.abs(wanted - size[axis]) < 5e-5) return {size, params};
    if (axis === 'd') {
        const all = r.d.map(v => metres(v + r.add));
        return r.free || all.some(v => Math.abs(v - wanted) < 5e-4) ? {size: {...size, d: r.free ? wanted : nearest(all, wanted)}, params} : around(all, wanted);
    }
    const lines = LINES[axis], outer = Math.round((size[axis] * 1000 - sum(g[lines])) * 10) / 10, total = round(wanted * 1000 - outer);
    const give = (list: Grid): Shaped => ({size: {...size, [axis]: metres(sum(list[lines]) + outer)}, params: {...params, [kind.param]: writeGrid(list)}});
    if (r.free) {
        const next = stretched(g[lines], total), n = g[lines].length;
        return next ? give({...g, [lines]: next}) : {near: [metres((total < sum(g[lines]) ? MOST.least : MOST.largest) * n + outer)]};
    }
    const all = ways(g, lines, r[axis]), hit = all.find(x => Math.abs(sum(x[lines]) - total) < 0.55);
    // a size nobody asked for is not worth nine narrow columns
    const modest = all.filter(x => Math.abs(x[lines].length - g[lines].length) <= 2);
    return hit ? give(hit) : around([...modest.map(x => metres(sum(x[lines]) + outer)), size[axis]], wanted);
}
function around(all: readonly number[], wanted: number): {near: number[]} {
    const low = all.filter(v => v < wanted), high = all.filter(v => v > wanted);
    return {near: [...(low.length ? [Math.max(...low)] : []), ...(high.length ? [Math.min(...high)] : [])]};
}

/** What pulling at a side offers: whole columns more or fewer there; the depths there are. `end`: at the side of the last column. */
export function gridSteps(type: ItemType, size: ItemSize, params: Params, axis: 'w' | 'd', end: boolean): (Shaped & {n: number})[] {
    const kind = type.grid!, r = kind.rules(params), g = gridOf(type, params);
    if (axis === 'd') return r.free ? [] : r.d.map(v => ({size: {...size, d: metres(v + r.add)}, params, n: 0}));
    const n = g.cols.length, at = (x: Grid): Shaped & {n: number} => ({...regrid(type, size, params, {...params, [kind.param]: writeGrid(x)}), n: x.cols.length});
    const out = [at(g)];
    for (let k = 1; k < n; k++) {
        const x = dropLines(g, 'cols', Array.from({length: k}, (_, i) => (end ? n - 1 - i : i)));
        if (x !== g) out.push(at(x));
    }
    for (let k = n + 1, x = g; k <= MOST.cols; k++) out.push(at(x = addLine(x, 'cols', end ? x.cols.length - 1 : 0, end)));
    return out;
}

/** The sizes there are, when not any will do: for somebody who writes the structure by hand. */
export const sizesText = (r: GridRules): string => (r.free ? '' : `columns only ${r.w.join(', ')}, rows only ${r.h.join(', ')}, depth outside only ${r.d.map(v => metres(v + r.add)).join(', ')} m`);
/** What a structure asks for that its system does not have. */
export function strangeSizes(type: ItemType, params: Params): string | null {
    const r = type.grid!.rules(params), g = gridOf(type, params), off = (list: readonly number[], v: number): boolean => !list.some(q => Math.abs(q - v) < 0.05);
    return !r.free && (g.cols.some(v => off(r.w, v)) || g.rows.some(v => off(r.h, v))) ? sizesText(r) : null;
}

/** How somebody who writes it by hand has to write it (the assistant). */
export const gridText = (kind: GridKind, spec: GridParam): string =>
    `${spec.id}="${spec.default}" (columns in mm from the left, then " / " and each row from the top: its height and one cell per column; a cell is ${kind.contents.map(c => c.id).join('|')}, or - for left out; #rrggbb behind it colours that cell; w and h follow)`;

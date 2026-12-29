// Names and areas: written at a constant size, left out where there is no room for them.
import {add, dist, mul, type Bounds} from '../geom/vec.ts';
import type {PlanDimension} from './dimensions.ts';
import {dimensionSvg, dimensionText, type Target} from './overlay.ts';
import type {PlanText} from './scene.ts';
import {esc, n2} from './svg.ts';
import {toScreen, type Viewport} from './viewport.ts';

const SIZE = {name: 13, sub: 12, note: 10.5, slope: 12};
/** a room's name is not smaller than this; the last resort before it is cut; and one line's share of its size */
const SMALL = 11, SMALLEST = 10, LEADING = 1.23;

/** How wide a text is at 1 px: bold for names. The view measures with its own font; a file has to guess. */
export type Ruler = (text: string, bold: boolean) => number;
export const guess: Ruler = (text, bold) => {
    let w = 0;
    for (const c of text) w += /[iljtfrI.,:;' |!()-]/.test(c) ? 0.36 : /[mwMW]/.test(c) ? 0.92 : /[A-ZÄÖÜ]/.test(c) ? 0.7 : 0.6;
    return w * (bold ? 1.08 : 1);
};
const wide = (l: PlanText['lines'][number]): number => l.text.length * SIZE[l.cls] * (l.cls === 'name' ? 0.6 : 0.55);

/** where a compound may be broken: before the word for the kind of room */
const KIND = /(?=(?:wirtschaft|zimmer|räume|raum|küche|fang|keller|boden|platz|bereich|schrank|garderobe|werkstatt|terrasse|kammer|garten|haus|stube|diele|flur|bad|room|board|space|kitchen)s?$)/i;
interface Piece { text: string; /** what stands between this piece and the next, and how good it is to break there */ glue: '' | ' '; soft: boolean }
function piecesOf(name: string): Piece[] {
    const out: Piece[] = [];
    for (const word of name.split(/\s+(?!\d+$)/).filter(Boolean)) {
        for (const part of word.split(/(?<=[-/])/)) {
            const cut = part.search(KIND);
            if (cut > 2) out.push({text: part.slice(0, cut), glue: '', soft: true}, {text: part.slice(cut), glue: '', soft: false});
            else out.push({text: part, glue: '', soft: false});
        }
        out.at(-1)!.glue = ' ';
    }
    return out;
}
/** The name in one, two or three lines, as large as it gets; null when even the smallest does not fit. */
function nameLines(name: string, w: number, h: number, ruler: Ruler, smallest: number, largest: number): {lines: string[]; size: number} | null {
    const pieces = piecesOf(name), k = pieces.length;
    let best: {lines: string[]; size: number; worth: number} | null = null;
    const look = (breaks: number[]): void => {
        const lines = [0, ...breaks].map((from, i) => {
            const part = pieces.slice(from, breaks[i] ?? k);
            return part.map((x, j) => x.text + (j < part.length - 1 ? x.glue : '')).join('') + (i < breaks.length && part.at(-1)!.soft ? '-' : '');
        });
        const size = Math.min(largest, w / Math.max(...lines.map(l => ruler(l, true))), h / (lines.length * LEADING));
        // one line rather than two, between words rather than within one
        const worth = size - breaks.length * 2.2 - breaks.filter(i => pieces[i - 1]!.soft).length * 0.5;
        if (size >= smallest && (!best || worth > best.worth)) best = {lines, size, worth};
    };
    look([]);
    for (let i = 1; i < k; i++) {
        look([i]);
        for (let j = i + 1; j < k; j++) look([i, j]);
    }
    return best;
}

interface Line { cls: PlanText['lines'][number]['cls']; text: string; size: number }
/** A room says its name first; without room for that it says nothing, because an area alone tells nobody which room it is. */
function roomLines(x: PlanText, w: number, h: number, ruler: Ruler): {lines: Line[]; cut: boolean; /** it touches the walls */ tight?: boolean} {
    const [first, ...rest] = x.lines, out: Line[] = [];
    if (!first || w < 24 || h < 14) return {lines: [], cut: true};
    let cut = false, tight = false;
    if (first.cls === 'name') {
        // a small room's name may touch its walls, that is better than half a name
        const fits = nameLines(first.text, w, h, ruler, SMALL, SIZE.name) ?? ((tight = true), nameLines(first.text, w + 10, h + 6, ruler, SMALLEST, SMALL));
        if (fits) out.push(...fits.lines.map(text => ({cls: first.cls, text, size: fits.size})));
        else {
            cut = true;
            let n = first.text.length - 1;
            while (n > 5 && ruler(`${first.text.slice(0, n).trimEnd()}…`, true) * SMALLEST > w) n--;
            // less than six letters could be any room
            if (n < 6) return {lines: [], cut};
            out.push({cls: first.cls, text: `${first.text.slice(0, n).trimEnd()}…`, size: SMALLEST});
        }
    } else rest.unshift(first);
    let used = out.reduce((a, l) => a + l.size * LEADING, 0);
    for (const l of rest) {
        const size = Math.min(SIZE[l.cls], w / ruler(l.text, false));
        used += size * LEADING;
        if (size < SIZE[l.cls] * 0.83 || used > h) break;
        out.push({cls: l.cls, text: l.text, size});
    }
    return {lines: out, cut, tight};
}

/** `data-cut`: the name is not there in full, whoever shows the drawing can say it in another way. */
export const textSvg = (x: PlanText, v: Viewport, ruler: Ruler = guess): string => written(x, v, ruler).svg;

/** All of them; what a name lies on is left out: a slope or a height line is said again elsewhere, a room's name is not. */
export function textsSvg(list: readonly PlanText[], v: Viewport, ruler: Ruler = guess): string {
    const names = list.filter(x => x.free).map(x => written(x, v, ruler)), boxes = names.flatMap(x => x.box ?? []);
    const others = list.filter(x => !x.free).map(x => written(x, v, ruler)).filter(({box: b}) => b && !boxes.some(q => b.minX < q.maxX && b.maxX > q.minX && b.minY < q.maxY && b.maxY > q.minY));
    return [...others, ...names].map(x => x.svg).join('');
}

function written(x: PlanText, v: Viewport, ruler: Ruler): {svg: string; box?: Bounds} {
    let lines: Line[], p = x.p, cut = false;
    if (x.free) {
        const at = (free: {w: number; h: number}) => roomLines(x, free.w * v.scale - 6, free.h * v.scale - 4, ruler);
        let r = at(x.free);
        // the whole name on a table says more than half a name beside it
        if ((r.cut || r.tight) && x.middle) {
            const other = at(x.middle.free);
            if ((!other.cut && (r.cut || !other.tight)) || (r.cut && (other.lines[0]?.text.length ?? 0) > (r.lines[0]?.text.length ?? 0))) { r = other; p = x.middle.p; }
        }
        ({lines, cut} = r);
    } else {
        const room = x.space * v.scale * 1.1;
        // when it gets tight: smaller, then without what is too wide, then without what does not fit below each other
        const some = room < 28 ? [] : x.lines.filter(l => wide(l) * 0.75 <= room).slice(0, Math.max(1, Math.floor((room * 0.82) / 13)));
        const k = Math.min(1, Math.max(0.75, room / Math.max(1, ...some.map(wide))));
        lines = some.map(l => ({...l, size: SIZE[l.cls] * k}));
    }
    const at = toScreen(v, p), name = cut ? ` data-cut="${esc(x.lines[0]!.text)}"` : '';
    if (!lines.length) return {svg: cut ? `<g data-key="${esc(x.key)}"${name}></g>` : ''};
    const halo = x.halo ? ` style="stroke:${x.halo}"` : '';
    const high = lines.reduce((a, l) => a + l.size * LEADING, 0) / 2, broad = Math.max(...lines.map(l => ruler(l.text, l.cls === 'name' || l.cls === 'slope') * l.size)) / 2;
    let y = -high, s = '';
    for (const l of lines) {
        s += `<text class="${l.cls}" y="${n2(y + l.size * 0.94)}" font-size="${n2(l.size)}" stroke-width="6"${halo}>${esc(l.text)}</text>`;
        y += l.size * LEADING;
    }
    return {
        svg: `<g data-key="${esc(x.key)}"${name} transform="translate(${n2(at.x)} ${n2(at.y)})">${s}</g>`,
        box: {minX: at.x - broad, maxX: at.x + broad, minY: at.y - high, maxY: at.y + high},
    };
}

/** how far the first chain stands off the house, and the next ones from each other: pixels */
const FIRST = 30, NEXT = 22;
export const rowOffset = (row: number): number => FIRST + (row - 1) * NEXT;

/** From far away the chains are only noise. */
const CHAINS_FROM = 14;

/** The numbers' places come with it, for those that can be pressed. */
export function dimensionsSvg(list: readonly PlanDimension[], v: Viewport): {svg: string; targets: Target[]} {
    let s = '';
    const targets: Target[] = [], seen = new Set<string>();
    for (const x of list) {
        const off = x.row ? (x.clear ?? 0) * v.scale + rowOffset(x.row) : 0;
        const a = toScreen(v, x.a), b = toScreen(v, x.b), l = dist(a, b);
        if (x.row && v.scale < CHAINS_FROM) continue;
        const o = mul(x.out, off), p = add(a, o), q = add(b, o);
        const r = dimensionSvg(p, q, 0, x.text, '', x.row > 0);
        s += r.svg;
        // short, towards the house, never through the chain before it; two pieces share one
        if (x.row) for (const [from, to] of [[a, p], [b, q]] as const) {
            const key = `${x.out.x.toFixed(2)} ${x.row} ${n2(to.x)} ${n2(to.y)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const back = mul(x.out, -Math.min(x.row === 1 ? 16 : 10, dist(from, to)));
            s += `<path class="witness" d="M${n2(to.x)} ${n2(to.y)}l${n2(back.x)} ${n2(back.y)}"/>`;
        }
        // a number wider than its piece would run into its neighbours: smaller, then left out
        const k = x.row ? Math.min(1, (l - 3) / (x.text.length * 11 * 0.56)) : 1;
        if (k <= 0.7) continue;
        s += dimensionText(r.at, r.angle, x.text, '', 11 * k);
        targets.push({id: x.key, p: r.at, line: mul(add(p, q), 0.5), cursor: 'pointer', rx: Math.min(r.width / 2 + 7, x.row ? l / 2 : Infinity), ry: 12, angle: r.angle});
    }
    return {svg: s, targets};
}

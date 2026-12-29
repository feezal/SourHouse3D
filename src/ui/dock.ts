// Where the panels stand around the drawing: left and right of it in columns, one above the other or as tabs, and in a row below.
// Pure: a layout and the size of the window become rectangles. The panels themselves never move in the page, they are only given
// another place, so a conversation keeps its scroll position and what is being typed, and the 3D view its picture.
import {STAGE, WIDTHS, fitWidths, within, type Side} from './widths.ts';

export type PanelId = Side;
export const PANELS: readonly PanelId[] = ['side', 'chat', 'inspector'];
/** in one place, one is seen and the others are tabs */
export interface Group { tabs: PanelId[]; active: PanelId }
/** from top to bottom */
export type Column = Group[];
/** Columns from left to right on both sides, groups from left to right below. A panel that is closed keeps its place. */
export interface Layout { version: 1; left: Column[]; right: Column[]; bottom: Group[] }
/** what was pulled: the height of the row below, and how the panels of one column or of that row share it */
export interface Sizes { bottom?: number; shares?: Partial<Record<PanelId, number>> }

const alone = (id: PanelId): Group => ({tabs: [id], active: id});
export const usualLayout = (): Layout => ({version: 1, left: [[alone('side')]], right: [[alone('chat')], [alone('inspector')]], bottom: []});
export const sameLayout = (a: Layout, b: Layout): boolean => JSON.stringify([a.left, a.right, a.bottom]) === JSON.stringify([b.left, b.right, b.bottom]);

const groupsOf = (l: Layout): Group[] => [...l.left.flat(), ...l.right.flat(), ...l.bottom];
export const groupOf = (l: Layout, id: PanelId): Group => groupsOf(l).find(g => g.tabs.includes(id))!;

/** What was kept, if every panel is in it once and nothing else; anything else is the usual one. */
export function readLayout(kept: unknown): Layout {
    const l = kept as Layout | null | undefined;
    const group = (g: unknown): boolean => {
        const {tabs, active} = (g ?? {}) as Partial<Group>;
        return Array.isArray(tabs) && tabs.length > 0 && tabs.includes(active as PanelId);
    };
    const columns = (c: unknown): boolean => Array.isArray(c) && c.every(x => Array.isArray(x) && x.length > 0 && x.every(group));
    if (typeof l !== 'object' || l?.version !== 1 || !columns(l.left) || !columns(l.right) || !Array.isArray(l.bottom) || !l.bottom.every(group)) return usualLayout();
    const all = groupsOf(l).flatMap(g => g.tabs);
    return all.length === PANELS.length && PANELS.every(id => all.includes(id)) ? structuredClone(l) : usualLayout();
}

/** Where a panel can go: a column of its own beside the drawing, the row below it, or to another panel. */
export type Target =
    | {area: 'left' | 'right'}
    | {area: 'bottom'; at: 'start' | 'end'}
    | {to: PanelId; how: 'tab' | 'above' | 'below' | 'before' | 'after'};

/** Null: it cannot go there. */
export function move(layout: Layout, id: PanelId, target: Target): Layout | null {
    if ('to' in target && target.to === id) return null;
    const l = structuredClone(layout);
    const without = (g: Group): Group | null => {
        const tabs = g.tabs.filter(x => x !== id);
        return tabs.length ? {tabs, active: g.active === id ? tabs[0]! : g.active} : null;
    };
    const list = (c: Group[]): Group[] => c.map(without).filter(g => g !== null);
    l.left = l.left.map(list).filter(c => c.length);
    l.right = l.right.map(list).filter(c => c.length);
    l.bottom = list(l.bottom);
    const one = alone(id);
    if ('area' in target) {
        if (target.area === 'bottom') l.bottom.splice(target.at === 'start' ? 0 : l.bottom.length, 0, one);
        // the columns run from left to right: beside the drawing is the end on the left and the beginning on the right
        else l[target.area].splice(target.area === 'left' ? l.left.length : 0, 0, [one]);
        return l;
    }
    const {to, how} = target, has = (g: Group): boolean => g.tabs.includes(to);
    if (how === 'tab') {
        const g = groupOf(l, to);
        g.tabs.push(id);
        g.active = id;
        return l;
    }
    const row = l.bottom.findIndex(has);
    if (row >= 0) {
        // the row is one panel high
        if (how === 'above' || how === 'below') return null;
        l.bottom.splice(how === 'before' ? row : row + 1, 0, one);
        return l;
    }
    for (const columns of [l.left, l.right]) {
        const at = columns.findIndex(c => c.some(has));
        if (at < 0) continue;
        if (how === 'before' || how === 'after') columns.splice(how === 'before' ? at : at + 1, 0, [one]);
        else {
            const c = columns[at]!, k = c.findIndex(has);
            c.splice(how === 'above' ? k : k + 1, 0, one);
        }
    }
    return l;
}
/** Does another panel want width beside the drawing, which this one would take from it? In one column with others it costs nothing. */
export function competes(layout: Layout, id: PanelId, open: ReadonlySet<PanelId>): boolean {
    const others = (c: Column): boolean => c.some(g => g.tabs.some(x => x !== id && open.has(x)));
    const columns = [...layout.left, ...layout.right], own = columns.find(c => c.some(g => g.tabs.includes(id)));
    return own !== undefined && !others(own) && columns.some(others);
}
export function activate(layout: Layout, id: PanelId): Layout {
    const l = structuredClone(layout);
    groupOf(l, id).active = id;
    return l;
}

export type Area = 'left' | 'right' | 'bottom';
export interface Rect { x: number; y: number; w: number; h: number }
/** `rect` is the panel's own place, below the tabs if there are any; hidden behind another tab it keeps it. `next`: another group stands above it, or to its left in the row. */
export interface Place { rect: Rect; shown: boolean; area: Area; next: boolean }
export interface Tabs { ids: PanelId[]; active: PanelId; rect: Rect; area: Area; next: boolean }
/** An edge one can pull. `panels`: whose size it sets; `way`: +1 when they grow to the right or down. */
export interface Seam {
    key: string; axis: 'x' | 'y'; rect: Rect; way: 1 | -1; panels: PanelId[];
    kind: 'width' | 'height' | 'share'; now: number; min: number; max: number;
    /** 'share': the length the two have together, what they have of all shares, and the panels on the other side */
    whole?: number; weight?: number; other?: PanelId[];
    /** which side of the line belongs to the drawing, where there is room to take hold */
    drawing: 'before' | 'after' | 'none';
}
export interface Arrangement { stage: Rect; places: Map<PanelId, Place>; tabs: Tabs[]; seams: Seam[] }

export const TABS = 34;
const BOTTOM = {usual: 280, min: 140}, HIGH = 240, SHARE = 120;

/** `room`: the drawing and the panels together, without the tool rail. `held`: widths that are not to be questioned, while one of them is being pulled. */
export function arrange(layout: Layout, open: ReadonlySet<PanelId>, widths: Partial<Record<PanelId, number>>, sizes: Sizes, room: {w: number; h: number}, held?: ReadonlyMap<PanelId, number>): Arrangement {
    const seen = (list: Group[]): Group[] => list.map(g => {
        const tabs = g.tabs.filter(id => open.has(id));
        return {tabs, active: tabs.includes(g.active) ? g.active : tabs[0]!};
    }).filter(g => g.tabs.length);
    const columns = (list: Column[]): Column[] => list.map(seen).filter(c => c.length);
    const left = columns(layout.left), right = columns(layout.right), bottom = seen(layout.bottom);
    const out: Arrangement = {stage: {x: 0, y: 0, w: room.w, h: room.h}, places: new Map(), tabs: [], seams: []};

    // a column is as wide as the widest wish in it, and is known by the panel that has it
    const wish = (id: PanelId): number => held?.get(id) ?? within(id, Number.isFinite(widths[id]) ? widths[id]! : WIDTHS[id].usual);
    const lead = (c: Column): PanelId => c.flatMap(g => g.tabs).reduce((a, b) => (wish(b) > wish(a) ? b : a));
    const wishes = new Map([...left, ...right].map(c => [lead(c), wish(lead(c))]));
    const fitted = held ? wishes : fitWidths(wishes, room.w), wide = (c: Column): number => fitted.get(lead(c))!;
    const taken = [...fitted.values()].reduce((a, b) => a + b, 0), stage = out.stage;
    const share = (g: Group): number => { const v = sizes.shares?.[g.tabs[0]!]; return Number.isFinite(v) && v! > 0 ? v! : 1; };

    const put = (g: Group, r: Rect, area: Area, next: boolean): void => {
        const many = g.tabs.length > 1, rect = many ? {...r, y: r.y + TABS, h: Math.max(0, r.h - TABS)} : r;
        if (many) out.tabs.push({ids: g.tabs, active: g.active, rect: {...r, h: TABS}, area, next});
        for (const id of g.tabs) out.places.set(id, {rect, shown: id === g.active, area, next: next && !many});
    };
    /** groups that share a column's height or the row's width */
    const split = (list: Group[], r: Rect, area: Area): void => {
        const axis = area === 'bottom' ? 'x' : 'y';
        const whole = axis === 'x' ? r.w : r.h, sum = list.reduce((s, g) => s + share(g), 0), least = Math.min(SHARE, whole / list.length);
        // nobody gets less than one can see, and the others give it
        const raw = list.map(g => (whole * share(g)) / sum), lack = raw.reduce((s, v) => s + Math.max(0, least - v), 0), spare = raw.reduce((s, v) => s + Math.max(0, v - least), 0);
        const parts = raw.map(v => (v < least ? least : v - (spare ? (lack * (v - least)) / spare : 0)));
        let at = axis === 'x' ? r.x : r.y;
        list.forEach((g, i) => {
            const size = parts[i]!, a = Math.round(at), b = Math.round(at + size);
            put(g, axis === 'x' ? {...r, x: a, w: b - a} : {...r, y: a, h: b - a}, area, i > 0);
            const follows = list[i + 1];
            if (follows) {
                const both = size + parts[i + 1]!;
                out.seams.push({
                    key: `share:${g.tabs[0]!}`, axis, rect: axis === 'x' ? {x: b, y: r.y, w: 0, h: r.h} : {x: r.x, y: b, w: r.w, h: 0}, way: 1, panels: g.tabs, kind: 'share',
                    now: b - a, min: Math.round(least), max: Math.round(both - least), whole: both, weight: share(g) + share(follows), other: follows.tabs, drawing: 'none',
                });
            }
            at += size;
        });
    };
    const column = (c: Column, x: number, side: 'left' | 'right', beside: boolean): void => {
        const w = wide(c), all = c.flatMap(g => g.tabs);
        split(c, {x, y: 0, w, h: room.h}, side);
        const most = (what: 'min' | 'max'): number => Math.max(...all.map(p => WIDTHS[p][what]));
        out.seams.push({
            key: `width:${all[0]!}`, axis: 'x', rect: {x: side === 'left' ? x + w : x, y: 0, w: 0, h: room.h}, way: side === 'left' ? 1 : -1, panels: all, kind: 'width',
            now: w, min: Math.min(w, most('min')), max: Math.max(w, Math.min(most('max'), room.w - STAGE - taken + w)), drawing: beside ? (side === 'left' ? 'after' : 'before') : 'none',
        });
    };
    let x = 0;
    left.forEach((c, i) => { column(c, x, 'left', i === left.length - 1); x += wide(c); });
    stage.x = x;
    stage.w = Math.max(0, room.w - taken);
    x += stage.w;
    right.forEach((c, i) => { column(c, x, 'right', i === 0); x += wide(c); });

    if (bottom.length) {
        const max = Math.max(BOTTOM.min, room.h - HIGH), h = Math.round(Math.min(max, Math.max(BOTTOM.min, Number.isFinite(sizes.bottom) ? sizes.bottom! : BOTTOM.usual), room.h * 0.75));
        stage.h = Math.max(0, room.h - h);
        const r = {x: stage.x, y: stage.h, w: stage.w, h};
        split(bottom, r, 'bottom');
        out.seams.push({key: 'height', axis: 'y', rect: {...r, h: 0}, way: -1, panels: bottom.flatMap(g => g.tabs), kind: 'height', now: h, min: Math.min(h, BOTTOM.min), max: Math.max(h, max), drawing: 'before'});
    }
    return out;
}

/** What the pointer means while a panel is carried; the panel's own place and the middle of the drawing mean: leave it. */
export function targetAt(a: Arrangement, id: PanelId, p: {x: number; y: number}): Target | null {
    const over = (r: Rect): boolean => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    const s = a.stage;
    if (over(s)) {
        const x = (p.x - s.x) / s.w, y = (p.y - s.y) / s.h, near: [number, Target][] = [
            [x, {area: 'left'}], [1 - x, {area: 'right'}], [1 - y, {area: 'bottom', at: x < 0.5 ? 'start' : 'end'}],
        ];
        const [d, target] = near.toSorted((m, n) => m[0] - n[0])[0]!;
        return d < 0.28 ? target : null;
    }
    const tabs = a.tabs.find(t => over(t.rect));
    if (tabs) { const to = tabs.ids.find(x => x !== id)!; return tabs.ids.includes(id) ? null : {to, how: 'tab'}; }
    for (const [to, {rect, shown}] of a.places) {
        if (!shown || !over(rect)) continue;
        const mates = a.tabs.find(t => t.ids.includes(to))?.ids ?? [to], other = mates.find(m => m !== id);
        if (!other) return null;
        const x = (p.x - rect.x) / rect.w, y = (p.y - rect.y) / rect.h, below = a.places.get(to)!.area === 'bottom';
        const near: [number, Target][] = [
            [x, {to: other, how: 'before'}], [1 - x, {to: other, how: 'after'}],
            ...(below ? [] : [[y, {to: other, how: 'above'}], [1 - y, {to: other, how: 'below'}]] as [number, Target][]),
        ];
        const [d, target] = near.toSorted((m, n) => m[0] - n[0])[0]!;
        return d < 0.25 ? target : mates.includes(id) ? null : {to: other, how: 'tab'};
    }
    return null;
}

/** The sizes after an edge was pulled to `now`; null: back to the usual. (A width is kept with the panel, not here.) */
export function resized(sizes: Sizes, seam: Seam, now: number | null): Sizes {
    if (seam.kind === 'height') {
        const {bottom: _old, ...rest} = sizes;
        return now === null ? rest : {...rest, bottom: now};
    }
    if (seam.kind !== 'share') return sizes;
    const weight = seam.weight!, part = now === null ? 0.5 : now / seam.whole!, shares = {...sizes.shares};
    for (const id of seam.panels) shares[id] = weight * part;
    for (const id of seam.other!) shares[id] = weight * (1 - part);
    return {...sizes, shares};
}

/** Does it look the same? A panel that is closed may stand elsewhere without anybody seeing it. */
export const looksSame = (a: Arrangement, b: Arrangement): boolean => {
    const look = (x: Arrangement): string => JSON.stringify([x.stage, [...x.places].sort(([p], [q]) => (p < q ? -1 : 1)).map(([id, p]) => [id, p.rect]), x.tabs.map(t => [t.ids, t.rect])]);
    return look(a) === look(b);
};

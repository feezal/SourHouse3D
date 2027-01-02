// Metal furniture put together from a frame, panels and what one chooses for each cell (grid.ts). How it looks is data (looks.ts); this file builds
// whatever a look says, and holds our own: slim square bars that meet flush, panels set back between them, a slot to grip, muted colours.
import {CONTENTS, type Look, type Outline} from '../looks.ts';
import {gridOf, sizeOf, readGrid, sum, writeGrid, type Cell, type Grid, type GridKind, type GridRules} from '../grid.ts';
import {LOOK, type ItemPart, type ItemSize, type ItemType, type Params, type ParamSpec, type PlanPath, type SlotSpec, type Text} from '../types.ts';
import {Model, Plan, linePath, painted, rectPath, type Shaper} from '../kit/index.ts';
import {OAK, choice, flag} from '../kit/cabinet.ts';
import type {P2} from '../kit/index.ts';
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';

const DARK: Finish = {material: 'plastic', color: '#1d1c1b', params: {gloss: 'matt'}};
export const OWN: Look = {
    id: '', name: {de: 'Vierkantprofil', en: 'Square profile'},
    sizes: {w: [300, 400, 500, 600, 800, 1000, 1200], h: [200, 300, 400, 500, 600], d: [300, 400, 500, 600], free: true},
    add: 0,
    frame: {outline: [[-10, -8.5], [-8.5, -10], [8.5, -10], [10, -8.5], [10, 8.5], [8.5, 10], [-8.5, 10], [-10, 8.5]], axis: 10, finish: painted('#4b4742')},
    panel: {thick: 10, gap: 1.5, finish: painted('#e4ddcf')},
    handle: {slot: [140, 9]},
    base: {feet: 20, legs: 120, castors: 70, none: 0},
    foot: [[0, 0], [10, 0], [10, 6], [5, 6], [5, 20], [0, 20]],
    colors: [
        {name: {de: 'Kreide', en: 'Chalk'}, color: '#e4ddcf'}, {name: {de: 'Sand', en: 'Sand'}, color: '#c9b899'}, {name: {de: 'Salbei', en: 'Sage'}, color: '#93a08c'},
        {name: {de: 'Petrol', en: 'Petrol'}, color: '#2f5d62'}, {name: {de: 'Terrakotta', en: 'Terracotta'}, color: '#b5654a'}, {name: {de: 'Ocker', en: 'Ochre'}, color: '#b98f45'},
        {name: {de: 'Pflaume', en: 'Plum'}, color: '#5f3f4f'}, {name: {de: 'Umbra', en: 'Umber'}, color: '#4b4742'},
    ],
    pieces: [
        {label: {de: 'Sideboard', en: 'Sideboard'}, grid: '400 800 400 / 200 drawer drawer drawer / 400 door-left shelf door-right', d: 400, base: 'legs'},
        {label: {de: 'Lowboard', en: 'Lowboard'}, grid: '800 800 / 300 flap flap', d: 400, base: 'feet'},
        {label: {de: 'Highboard', en: 'Highboard'}, grid: '500 500 / 300 back back / 400 glass glass / 400 door-left door-right', d: 400, base: 'legs'},
        {label: {de: 'Regal', en: 'Shelving'}, grid: '800 400 / 400 back back / 400 back back / 400 back back / 400 back closed', d: 300, base: 'feet'},
        {label: {de: 'Stufenregal', en: 'Stepped shelving'}, grid: '400 400 400 400 / 400 back - - - / 400 back back - - / 400 back back back - / 400 drawers-2 back back drawers-2', d: 400, base: 'feet'},
        {label: {de: 'TV-Bank', en: 'TV bench'}, grid: '600 1000 600 / 300 drawer back drawer', d: 400, base: 'legs'},
        {label: {de: 'Nachttisch', en: 'Bedside table'}, grid: '400 / 200 drawer / 200 back', d: 400, base: 'legs'},
        {label: {de: 'Rollcontainer', en: 'Drawer unit on castors'}, grid: '400 / 300 drawers-2 / 300 files', d: 500, base: 'castors'},
    ],
};

const mm = (v: number): number => v / 1000;
const reach = (o: Outline): number => mm(Math.max(...o.flatMap(p => p.map(Math.abs))));
const turned = (o: Outline): P2[] => o.map(([r, y]): P2 => [mm(r), mm(y)]);

/** The bars, joints and feet of a look, in the slots of a model. Positions are those of the bars' middles. */
class Frame {
    readonly half: number;
    readonly s: Shaper;
    private readonly look: Look;
    private readonly m: Model;
    private readonly line: P2[];
    constructor(m: Model, look: Look) {
        this.m = m;
        this.look = look;
        this.s = m.slot('frame');
        this.half = reach(look.frame.outline);
        this.line = look.frame.outline.map(([a, b]): P2 => [mm(a), mm(b)]);
    }
    /** an upright goes through; its ends are the outside where nothing turned sits on them */
    upright(x: number, z: number, from: number, to: number): void {
        const more = this.look.frame.joint ? 0 : this.half;
        this.s.extrude([x, from - more, z], this.line, to - from + 2 * more);
    }
    /** a level bar goes from upright to upright */
    level(axis: 'x' | 'z', from: number, to: number, y: number, other: number): void {
        const cut = this.look.frame.joint ? 0 : this.half, mid = (from + to) / 2;
        this.s.extrude(axis === 'x' ? [mid, y, other] : [other, y, mid], this.line, to - from - 2 * cut, {axis});
    }
    joint(at: V3, fine: boolean): void {
        if (this.look.frame.joint) this.s.lathe(at, turned(this.look.frame.joint), {seg: fine ? 16 : 10});
    }
    /** what stands under a point at height `h` above the floor */
    foot(base: string, x: number, z: number, h: number): void {
        if (base === 'none' || h <= 0.001) return;
        if (base === 'feet') return void this.s.lathe([x, 0, z], turned(this.look.foot), {seg: 12});
        if (base === 'legs') return void this.s.extrude([x, 0, z], this.line, h);
        const r = h * 0.4, tyre = this.m.slot('wheels', {finish: DARK});
        for (const k of [-1, 1]) tyre.cylinder([x + k * 0.017 - 0.007, r, z], r, 0.014, {roll: 90, seg: 14});
        this.s.box([x, h - 0.014, z], [0.036, 0.014, 0.036], {r: 0});
        this.s.box([x, r - 0.006, z], [0.012, h - r, 0.014], {r: 0});
    }
}

type Span = [number, number];
const lines = (list: readonly number[], from: number, to: number): number[] => {
    const all = sum(list);
    let at = 0;
    return [from, ...list.map(v => from + (to - from) * (at += v) / all)];
};
const used = (g: Grid, r: number, c: number): boolean => (g.cells[r]?.[c]?.is ?? '-') !== '-';

function build(look: Look, g: Grid, {w, d, h}: ItemSize, base: string): ItemPart[] {
    const m = new Model(), f = new Frame(m, look), axis = mm(look.frame.axis), stand = Math.min(h / 2, mm(look.base[base as keyof Look['base']] ?? 0));
    // it fills the size it was given; as it was made, that is what the lines say to the tenth of a millimetre
    const xs = lines(g.cols, -w / 2 + axis, w / 2 - axis), ys = lines(g.rows, h - axis, stand + axis), back = -d / 2 + axis, front = d / 2 - axis;
    const R = g.rows.length, C = g.cols.length, fine = R * C <= 12;
    const nodes = Array.from({length: C + 1}, (_, c) => Array.from({length: R + 1}, (_, r) => used(g, r, c) || used(g, r - 1, c) || used(g, r, c - 1) || used(g, r - 1, c - 1)));
    for (let c = 0; c <= C; c++) {
        for (let r = 0; r < R; r++) {
            const here = (q: number): boolean => q >= 0 && q < R && (used(g, q, c) || used(g, q, c - 1));
            if (!here(r) || here(r - 1)) continue;
            let end = r;
            while (here(end)) end++;
            for (const z of [back, front]) f.upright(xs[c]!, z, ys[end]!, ys[r]!);
        }
        for (let r = 0; r <= R; r++) {
            if (!nodes[c]![r]) continue;
            f.level('z', back, front, ys[r]!, xs[c]!);
            for (const z of [back, front]) f.joint([xs[c]!, ys[r]!, z], fine);
            if (c < C && (used(g, r, c) || used(g, r - 1, c))) for (const z of [back, front]) f.level('x', xs[c]!, xs[c + 1]!, ys[r]!, z);
        }
    }
    let last = -Infinity;
    for (let c = 0; c <= C; c++) {
        const l = used(g, R - 1, c - 1), r = used(g, R - 1, c);
        if (!l && !r) continue;
        // at both ends of what stands on the floor, and in between so that nothing sags
        if (l && r && xs[c]! - last < 0.7 && xs[c + 1]! - last < 1.3) continue;
        last = xs[c]!;
        // castors stand inside the outline, however slim the bars are
        const [ax, az] = base === 'castors' ? [Math.max(0, 0.025 - axis), Math.max(0, stand * 0.4 - axis)] : [0, 0];
        for (const z of [back, front]) f.foot(base, xs[c]! - Math.sign(xs[c]!) * ax, z - Math.sign(z) * az, stand);
    }

    const t = mm(look.panel.thick), cut = f.half + mm(look.panel.gap);
    const skin = (color?: string): Shaper => (color ? m.slot('cell', {finish: {...look.panel.finish, color}}) : m.slot('panel'));
    const glass = (): Shaper => m.slot('glass', {glass: true});
    const plate = (s: Shaper, x: Span, y: Span, z: Span, r = 0): void => {
        if (x[1] > x[0] && y[1] > y[0] && z[1] > z[0]) s.box([(x[0] + x[1]) / 2, y[0], (z[0] + z[1]) / 2], [x[1] - x[0], y[1] - y[0], z[1] - z[0]], {r, seg: 1});
    };
    // a board or side between two cells is there once: in their colour when they agree, else in the piece's
    const shared = new Map<string, {colors: Set<string>; put(s: Shaper): void}>();
    const share = (key: string, cell: Cell, put: (s: Shaper) => void): void => {
        const x = shared.get(key) ?? {colors: new Set<string>(), put};
        x.colors.add(cell.color ?? '');
        shared.set(key, x);
    };
    const inner: Span = [back + cut, front - cut];
    g.cells.forEach((row, r) => row.forEach((cell, c) => {
        if (cell.is === '-' || cell.is === 'frame') return;
        const x: Span = [xs[c]! + cut, xs[c + 1]! - cut], y: Span = [ys[r + 1]! + cut, ys[r]! - cut], mid = (y[0] + y[1]) / 2, own = skin(cell.color);
        for (const q of [r, r + 1]) share(`h${c}:${q}`, cell, s => plate(s, x, [ys[q]! - t / 2, ys[q]! + t / 2], inner));
        if (cell.is === 'boards') return;
        for (const q of [c, c + 1]) share(`v${q}:${r}`, cell, s => plate(s, [xs[q]! - t / 2, xs[q]! + t / 2], y, inner));
        if (cell.is === 'open') return;
        plate(own, x, y, [back - t / 2, back + t / 2]);
        const sides: Span = [xs[c]! + t / 2 + 0.001, xs[c + 1]! - t / 2 - 0.001], face = front + t / 2, z: Span = [front - t / 2, face];
        const grip = (at: 'top' | 'bottom' | 'left' | 'right', q: Span = y): void => {
            const across = at === 'top' || at === 'bottom', h2 = look.handle;
            if ('turned' in h2) {
                const off = Math.min(0.05, (q[1] - q[0]) * 0.3), px = across ? (x[0] + x[1]) / 2 : at === 'left' ? x[0] + 0.05 : x[1] - 0.05;
                m.slot('handle', {finish: h2.finish}).lathe([px, at === 'top' ? q[1] - off : at === 'bottom' ? q[0] + off : (q[0] + q[1]) / 2, face], turned(h2.turned), {seg: 14, tilt: -90});
                return;
            }
            const long = Math.min(mm(h2.slot[0]), (across ? x[1] - x[0] : q[1] - q[0]) * 0.5), wide = mm(h2.slot[1]), edge = 0.022, s = m.slot('slot', {finish: DARK}), deep: Span = [face - 0.002, face + 0.0004];
            const cx = (x[0] + x[1]) / 2, cy = (q[0] + q[1]) / 2;
            if (across) {
                const y0 = at === 'top' ? q[1] - Math.min(edge, (q[1] - q[0]) / 3) - wide : q[0] + edge;
                plate(s, [cx - long / 2, cx + long / 2], [y0, y0 + wide], deep);
            } else {
                const x0 = at === 'left' ? x[0] + edge : x[1] - edge - wide;
                plate(s, [x0, x0 + wide], [cy - long / 2, cy + long / 2], deep);
            }
        };
        const fronts = (n: number): void => {
            const each = (y[1] - y[0] - (n - 1) * 0.003) / n;
            for (let i = 0; i < n; i++) {
                const q: Span = [y[0] + i * (each + 0.003), y[0] + i * (each + 0.003) + each];
                plate(own, x, q, z, 0.001);
                grip('top', q);
            }
        };
        switch (cell.is) {
            case 'closed': plate(own, x, y, z, 0.001); break;
            case 'flap': fronts(1); break;
            case 'lift': plate(own, x, y, z, 0.001); grip('bottom'); break;
            case 'door-left': plate(own, x, y, z, 0.001); grip('right'); break;
            case 'door-right': plate(own, x, y, z, 0.001); grip('left'); break;
            case 'glass': plate(glass(), x, y, [front - 0.003, front + 0.003]); break;
            case 'drawer': fronts(1); break;
            case 'drawers-2': fronts(2); break;
            case 'drawers-3': fronts(3); break;
            case 'files':
                fronts(1);
                // the holder for the label
                plate(f.s, [(x[0] + x[1]) / 2 - 0.035, (x[0] + x[1]) / 2 + 0.035], [mid - 0.011, mid + 0.011], [face - 0.001, face + 0.0015]);
                break;
            case 'shelf': plate(own, sides, [mid - t / 2, mid + t / 2], [inner[0], front - 0.02]); break;
            case 'glass-shelf': plate(glass(), sides, [mid - 0.004, mid + 0.004], [inner[0], front - 0.02]); break;
            case 'pull-out': {
                const low = y[0] + Math.min(0.09, (y[1] - y[0]) * 0.35);
                plate(own, sides, [low, low + 0.006], [inner[0], front]);
                plate(own, sides, [low, Math.min(y[1], low + 0.03)], [front - 0.006, front], 0.001);
                break;
            }
            case 'slanted': {
                const deep = front - 0.01 - inner[0], fall = Math.min((y[1] - y[0]) * 0.55, deep * 0.6), tilt = Math.atan2(fall, deep);
                own.box([(x[0] + x[1]) / 2, y[0] + 0.012 + fall / 2, (inner[0] + front - 0.01) / 2], [sides[1] - sides[0], 0.004, deep / Math.cos(tilt)], {r: 0, tilt: -tilt * 180 / Math.PI});
                // so that nothing slides off
                plate(own, sides, [y[0] + 0.004, y[0] + 0.036], [front - 0.012, front - 0.008]);
                break;
            }
        }
    }));
    for (const {colors, put} of shared.values()) put(skin(colors.size === 1 ? [...colors][0] : ''));
    return m.parts();
}

/** The outline of what stands there, the front, and the axes of the bars between the columns. */
function symbol(look: Look, g: Grid, {w, d}: ItemSize): PlanPath[] {
    const axis = mm(look.frame.axis), xs = lines(g.cols, -w / 2 + axis, w / 2 - axis), p = new Plan(), there = (c: number): boolean => g.cells.some((_, r) => used(g, r, c));
    for (let c = 0; c < g.cols.length; c++) {
        if (!there(c) || (c > 0 && there(c - 1))) continue;
        let end = c;
        while (there(end)) end++;
        const from = xs[c]! - axis, to = xs[end]! + axis;
        p.body(rectPath((from + to) / 2, 0, to - from, d));
        p.line(linePath([from, d / 2 - 2 * axis], [to, d / 2 - 2 * axis]));
        for (let i = c + 1; i < end; i++) p.line(linePath([xs[i]!, -d / 2], [xs[i]!, d / 2]));
    }
    return p.paths;
}

const NAMES = {
    base: {feet: ['Stellfüße', 'Levelling feet'], legs: ['Beine', 'Legs'], castors: ['Rollen', 'Castors'], none: ['Ohne', 'None']} as Record<string, [string, string]>,
};
const PANEL: SlotSpec = {id: 'panel', label: {de: 'Bleche', en: 'Panels'}, finish: OWN.panel.finish}, FRAME: SlotSpec = {id: 'frame', label: {de: 'Gestell', en: 'Frame'}, finish: OWN.frame.finish};
/** The types, with every look there is. `more`: from add-on sets; the first of them is what a new piece starts with. */
export function metalTypes(more: readonly Look[] = []): ItemType[] {
    const looks = [OWN, ...more], of = (p: Params): Look => looks.find(l => l.id === p[LOOK]) ?? OWN, first = more[0] ?? OWN;
    const looksParam: ParamSpec = {id: LOOK, label: {de: 'Ausführung', en: 'Version'}, type: 'select', default: '', options: looks.map(l => ({value: l.id, label: l.name}))};
    const wears = (p: Params): Record<string, Finish> => ({frame: of(p).frame.finish, panel: of(p).panel.finish});
    const rules = (p: Params): GridRules => {
        const {sizes: {w, h, d, free}, add, base, colors} = of(p);
        return {w, h, d, free, add, base: base[String(p['base']) as keyof Look['base']] ?? 0, colors};
    };
    const kind: GridKind = {param: 'grid', contents: CONTENTS, rules, system: [LOOK]};
    const made = (l: Look): {label: Text; size: ItemSize; params: Params}[] => l.pieces.map(x => {
        const g = readGrid(x.grid)!, params: Params = {[LOOK]: l.id, grid: writeGrid(g), base: x.base};
        return {label: x.label, size: sizeOf(g, rules(params), x.d), params};
    });
    const own = made(OWN)[0]!, usual = made(first)[0]!;
    const cabinet: ItemType = {
        id: 'metal-modular', kinds: true, name: {de: 'Metallmöbel', en: 'Metal furniture'}, category: 'storage',
        keywords: ['metall', 'stahl', 'blech', 'metal', 'steel', 'sideboard', 'lowboard', 'highboard', 'regal', 'shelf', 'raumteiler', 'room divider', 'nachttisch', 'nachtkästchen', 'bedside', 'tv', 'bank', 'bench',
            'rollcontainer', 'container', 'schrank', 'kommode', 'cabinet', 'aktenschrank', 'stufen', 'steps', 'baukasten', 'modul'],
        size: own.size, ...(more.length ? {fresh: {size: usual.size, params: usual.params}} : {}), sizes: looks.flatMap(made),
        min: {w: 0.1, d: 0.15, h: 0.1}, max: {w: 12, d: 1.2, h: 4}, mount: 'floor', snapBack: true, surface: 1,
        params: [{id: 'grid', label: {de: 'Aufbau', en: 'Structure'}, type: 'grid', default: String(own.params['grid'])}, choice('base', 'Steht auf', 'Stands on', NAMES.base, 'legs'), looksParam],
        slots: [PANEL, FRAME, {id: 'glass', label: {de: 'Glas', en: 'Glass'}, finish: {material: 'glass'}}],
        grid: kind, wears,
        build: (size, p) => build(of(p), gridOf(cabinet, p), size, String(p['base'])),
        symbol: (size, p) => symbol(of(p), gridOf(cabinet, p), size),
    };
    const size = {w: 1.6, d: 0.8, h: 0.74}, desk: ItemType = {
        id: 'metal-desk', name: {de: 'Schreibtisch, Metallgestell', en: 'Desk, metal frame'}, category: 'office', keywords: ['schreibtisch', 'tisch', 'metall', 'stahl', 'desk', 'table', 'metal', 'steel', 'arbeitstisch', 'konferenztisch'],
        size, ...(more.length ? {fresh: {size, params: {[LOOK]: first.id}}} : {}),
        sizes: ([[1.2, 0.6], [1.4, 0.7], [1.6, 0.8], [1.8, 0.8], [2, 1]] as const).map(([w, d]) => ({label: `${w * 100} × ${d * 100}`, size: {w, d, h: 0.74}})),
        min: {w: 0.6, d: 0.4, h: 0.5}, max: {w: 3, d: 1.4, h: 1.1}, mount: 'floor', surface: 1,
        params: [flag('screen', 'Sichtblende', 'Modesty panel'), looksParam],
        slots: [{id: 'top', label: {de: 'Platte', en: 'Top'}, finish: OAK}, FRAME, PANEL], wears,
        build({w, d, h}, p) {
            const look = of(p), m = new Model(), f = new Frame(m, look), axis = mm(look.frame.axis), top = 0.022, x = w / 2 - axis - 0.01, z = d / 2 - axis - 0.01, foot = mm(look.base.feet);
            const high = h - top - (look.frame.joint ? reach(look.frame.joint) : f.half), low = foot + axis, bar = Math.min(high - 0.1, 0.13);
            m.slot('top').slab([0, h - top, 0], [w, top, d], {corner: 0.003, r: 0.002});
            for (const a of [-x, x]) {
                for (const b of [-z, z]) {
                    f.upright(a, b, low, high);
                    f.foot('feet', a, b, foot);
                    for (const y of [low, bar, high]) f.joint([a, y, b], true);
                }
                for (const y of [bar, high]) f.level('z', -z, z, y, a);
            }
            for (const b of [-z, z]) f.level('x', -x, x, high, b);
            f.level('x', -x, x, bar, -z);
            const cut = f.half + mm(look.panel.gap), t = mm(look.panel.thick);
            if (p['screen']) m.slot('panel').box([0, bar + cut, -z], [2 * (x - cut), high - bar - 2 * cut, t], {r: 0.001, seg: 1});
            return m.parts();
        },
        symbol: ({w, d}) => new Plan().body(rectPath(0, 0, w, d)).dash(rectPath(0, 0, w - 0.06, d - 0.06)).paths,
    };
    return [cabinet, desk];
}

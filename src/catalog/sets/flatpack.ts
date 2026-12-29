// Small household furniture in the common sizes of what one takes home flat-packed. The forms are our own.
import type {Finish} from '../../model/types.ts';
import type {ItemSize, ItemType, SlotSpec} from '../types.ts';
import {Model, Plan, lacquer, linePath, painted, plain, rectPath, wood} from '../kit/index.ts';
import {DECO, board, flag, inset, random, slots, split} from '../kit/cabinet.ts';
import type {Span} from '../kit/cabinet.ts';

const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const cm = (v: number): number => Math.round(v * 100);
const sizes = (...list: [number, number, number][]): NonNullable<ItemType['sizes']> => list.map(([w, d, h]) => ({label: `${cm(w)} × ${cm(d)} × ${cm(h)}`, size: {w, d, h}}));
const floor = {mount: 'floor', snapBack: true, surface: 1} as const;
const cells = (size: ItemSize, n: number) => {
    const s = new Plan().body(rectPath(0, 0, size.w, size.d));
    for (const q of split([-size.w / 2, size.w / 2], n).slice(1)) s.line(linePath([q[0], -size.d / 2], [q[0], size.d / 2]));
    return s.paths;
};

/* ---------- frames with baskets ---------- */

const wide = (w: number): number => Math.max(1, Math.round(w / (w > 0.4 && w < 0.7 ? 0.5 : 0.45)));
/** A drawer of wire, filled with something folded. */
function wire(m: Model, x: Span, y: Span, z: Span, filled: boolean, seed: number, many: boolean): void {
    const s = m.slot('basket'), t = 0.0035, w = x[1] - x[0], d = z[1] - z[0], n = Math.max(3, Math.round(w / (many ? 0.09 : 0.045))), k = many ? 0 : Math.max(3, Math.round(d / 0.075));
    for (const yy of [y[1] - 0.008, (y[0] + y[1]) / 2]) {
        const r = yy > y[1] - 0.01 ? 0.007 : t;
        for (const q of [z[0], z[1] - r]) board(s, x, [yy, yy + r], [q, q + r]);
        for (const q of [x[0], x[1] - r]) board(s, [q, q + r], [yy, yy + r], z);
    }
    for (let i = 0; i <= n; i++) {
        const at = x[0] + (w - t) * i / n;
        board(s, [at, at + t], y, [z[1] - t - 0.001, z[1] - 0.001]);
        if (!many) board(s, [at, at + t], [y[0], y[0] + t], z);
    }
    for (let i = 0; i < k; i++) for (const q of [x[0], x[1] - t]) board(s, [q, q + t], y, [z[0] + d * i / k, z[0] + d * i / k + t]);
    if (!filled) return;
    const rnd = random(seed), piles = w > 0.35 && !many ? 2 : 1, thick = many ? 0.06 : 0.036;
    for (const q of split(inset(x, 0.012), piles, 0.012)) {
        let at = y[0] + t;
        const top = y[0] + (y[1] - y[0]) * (0.55 + rnd() * 0.35);
        while (at + thick < top) {
            const h = thick + rnd() * 0.02;
            m.slot(DECO[Math.floor(rnd() * 3)]!).box([(q[0] + q[1]) / 2, at, (z[0] + z[1]) / 2], [q[1] - q[0] - rnd() * 0.012, h, d - 0.03 - rnd() * 0.015], {r: many ? 0 : 0.009, seg: 1});
            at += h + 0.001;
        }
    }
}
const basketFrame: ItemType = {
    ...floor, id: 'basket-shelf', name: {de: 'Regal mit Drahtkörben', en: 'Shelf with wire baskets'}, category: 'storage',
    keywords: ['regal', 'drahtkorb', 'korbregal', 'gitterkorb', 'schubladen', 'kleiderschrank offen', 'hauswirtschaft', 'ankleide', 'wire basket', 'storage'],
    size: {w: 0.5, d: 0.51, h: 1.04}, sizes: sizes([0.25, 0.51, 0.7], [0.5, 0.51, 0.7], [0.5, 0.51, 1.04], [1, 0.51, 1.04]), min: {w: 0.22, d: 0.3, h: 0.35}, max: {w: 1.5, d: 0.65, h: 1.6},
    params: [flag('filled', 'Gefüllt', 'Filled', true), flag('castors', 'Auf Rollen', 'On castors')],
    slots: [slot('metal', 'Gestell', 'Frame', painted('#eceae5')), slot('basket', 'Körbe', 'Baskets', painted('#eceae5')), slot('top', 'Platte', 'Top', lacquer()), slot('wheel', 'Rollen', 'Castors', plain('rubber', '#3a3b3d')), ...slots(...DECO)],
    build({w, d, h}, p) {
        const m = new Model(), s = m.slot('metal'), q = 0.018, foot = p.castors ? 0.06 : 0.02, n = wide(w), cols = split([-w / 2, w / 2], n), rows = Math.max(1, Math.round((h - foot - 0.03) / (h > 0.85 ? 0.24 : 0.21)));
        board(m.slot('top'), [-w / 2, w / 2], [h - 0.014, h], [-d / 2, d / 2], 0.002);
        const posts = [-w / 2, ...cols.slice(1).map(c => c[0] - q / 2), w / 2 - q];
        for (const x of posts) for (const z of [-d / 2, d / 2 - q]) {
            board(s, [x, x + q], [p.castors ? foot : 0, h - 0.014], [z, z + q], 0.0015);
            if (p.castors) m.slot('wheel').cylinder([x + q / 2 - 0.009, 0.024, z + q / 2], 0.024, 0.018, {roll: 90, seg: 16});
            if (p.castors) board(s, [x, x + q], [0.04, foot], [z, z + q]);
        }
        for (const x of posts) for (const y of [foot + 0.01, h - 0.032]) board(s, [x + 0.002, x + q - 0.002], [y, y + q], [-d / 2 + q, d / 2 - q]);
        for (const z of [-d / 2 + 0.002, d / 2 - q + 0.002]) board(s, [-w / 2 + q, w / 2 - q], [h - 0.032, h - 0.014], [z, z + q - 0.004]);
        board(s, [-w / 2 + q, w / 2 - q], [foot + 0.01, foot + 0.01 + q], [-d / 2 + 0.002, -d / 2 + q - 0.002]);
        cols.forEach((c, i) => split([foot + 0.03, h - 0.04], rows).forEach((y, k) => {
            const x: Span = [posts[i]! + q + 0.004, posts[i + 1]! - 0.004], hi = Math.min(y[1] - 0.025, y[0] + 0.18);
            // the runners the basket's rim lies on
            for (const e of [[x[0] - 0.004, x[0] + 0.006], [x[1] - 0.006, x[1] + 0.004]] as Span[]) board(s, e, [hi - 0.012, hi - 0.008], [-d / 2 + q, d / 2 - q]);
            wire(m, inset(x, 0.006), [y[0], hi], [-d / 2 + 0.012, d / 2 - 0.004], Boolean(p.filled), i * 7 + k + 2, n * rows > 6);
        }));
        return m.parts();
    },
    symbol: s => cells(s, wide(s.w)),
};

/* ---------- children ---------- */

const toyBench: ItemType = {
    ...floor, id: 'bench-toys', name: {de: 'Kinderbank mit Spielzeugkiste', en: 'Children’s bench with toy box'}, category: 'kids',
    keywords: ['bank', 'sitzbank', 'spielzeug', 'spielzeugkiste', 'kinderzimmer', 'aufbewahrung', 'toy box', 'storage bench'],
    size: {w: 0.9, d: 0.52, h: 0.48}, sizes: sizes([0.9, 0.52, 0.48]), min: {w: 0.6, d: 0.35, h: 0.35}, max: {w: 1.4, d: 0.65, h: 0.6},
    params: [flag('open', 'Kiste herausgezogen', 'Box pulled out'), flag('pad', 'Sitzkissen', 'Seat pad')],
    slots: [...slots('body'), slot('box', 'Kiste', 'Box', wood('birch')), slot('pad', 'Kissen', 'Pad', {material: 'fabric', color: '#7d9aa5', params: {weave: 'plain'}}), slot('wheel', 'Rollen', 'Castors', plain('rubber', '#3a3b3d')), ...slots(...DECO)],
    build({w, d, h}, p) {
        const m = new Model(), b = m.slot('body'), t = 0.022, pad = p.pad ? 0.035 : 0, top = h - pad, out = p.open ? d * 0.45 : 0;
        m.slot('body').slab([0, top - t, 0], [w, t, d], {corner: 0.02, r: 0.003});
        if (pad) m.slot('pad').cushion([0, top, 0], [w - 0.02, pad, d - 0.02], {r: 0.014, crown: 0.006});
        for (const q of [[-w / 2 + 0.004, -w / 2 + 0.004 + t], [w / 2 - 0.004 - t, w / 2 - 0.004]] as Span[]) board(b, q, [0, top - t], [-d / 2 + 0.004, d / 2 - 0.004], 0.002);
        board(b, inset([-w / 2, w / 2], t), [0.04, top - t], [-d / 2 + 0.006, -d / 2 + 0.018]);
        // the box on castors; its front is cut out to take hold of
        const x = inset([-w / 2, w / 2], t + 0.012), y: Span = [0.035, top - t - 0.02], z: Span = [-d / 2 + 0.03 + out, d / 2 - 0.012 + out], s = m.slot('box'), bh = y[1] - y[0], bw = x[1] - x[0], g = Math.min(0.11, bw * 0.18);
        const line: [number, number][] = [[-bw / 2, 0], [bw / 2, 0], [bw / 2, bh], [g, bh], [g * 0.8, bh - 0.028], [g * 0.5, bh - 0.042], [-g * 0.5, bh - 0.042], [-g * 0.8, bh - 0.028], [-g, bh], [-bw / 2, bh]];
        s.extrude([0, y[0], z[1] - 0.008], line, 0.016, {axis: 'z', r: 0.002});
        for (const q of [[x[0], x[0] + 0.014], [x[1] - 0.014, x[1]]] as Span[]) board(s, q, y, [z[0], z[1] - 0.016]);
        board(s, inset(x, 0.014), y, [z[0], z[0] + 0.014]);
        board(s, inset(x, 0.014), [y[0], y[0] + 0.012], [z[0] + 0.014, z[1] - 0.016]);
        for (const a of [-1, 1]) for (const c of [z[0] + 0.05, z[1] - 0.06]) m.slot('wheel').cylinder([a * (bw / 2 - 0.06) - 0.01, 0.018, c], 0.018, 0.02, {roll: 90, seg: 14});
        if (out) for (const [i, [a, c, r]] of ([[-0.28, 0.15, 0.07], [0.02, 0.3, 0.085], [0.27, 0.12, 0.06], [-0.1, 0.12, 0.055]] as const).entries()) {
            m.slot(DECO[i % 3]!).sphere([a * bw, y[0] + bh * 0.35, z[1] - c * out * 2.4 - 0.02], Math.min(r, bh * 0.4), {seg: 16});
        }
        return m.parts();
    },
    symbol: ({w, d}, p) => {
        const s = new Plan();
        if (p.open) s.body(rectPath(0, d * 0.45, w - 0.07, d - 0.04));
        return s.body(rectPath(0, 0, w, d, 0.02)).line(linePath([-w / 2 + 0.026, -d / 2], [-w / 2 + 0.026, d / 2]), linePath([w / 2 - 0.026, -d / 2], [w / 2 - 0.026, d / 2])).paths;
    },
};

export const flatpack: ItemType[] = [basketFrame, toyBench].map(x => ({...x, flatpack: true}));

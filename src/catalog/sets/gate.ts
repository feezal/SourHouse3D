// The gate in a fence: one or two leaves between two posts, hung so that it can be opened. A general form of our own, after no maker's product.
//
// Its width is what it takes between two fence ends: with posts from the outside of one to the outside of the other, without them the leaves
// alone, hung on the posts of the fence. The depth is the posts' thickness. A leaf is a part that turns about its hinges (`open`).
import type {V3} from '../../geom/mesh.ts';
import type {Finish} from '../../model/types.ts';
import {Model, Plan, arcPath, linePath, metal, painted, rectPath} from '../kit/index.ts';
import type {SlotFlags} from '../kit/index.ts';
import type {ItemSize, ItemType, ParamSpec, PlanPath, SlotSpec} from '../types.ts';

type Params = Record<string, number | string | boolean>;
const slot = (id: string, de: string, en: string, finish: Finish): SlotSpec => ({id, label: {de, en}, finish});
const flag = (id: string, de: string, en: string, on: boolean): ParamSpec => ({id, label: {de, en}, type: 'boolean', default: on});
const choice = (id: string, de: string, en: string, options: [string, string, string][]): ParamSpec =>
    ({id, label: {de, en}, type: 'select', default: options[0]![0], options: options.map(([value, a, b]) => ({value, label: {de: a, en: b}}))});
const SHARP = {r: 0};
const range = (n: number): number[] => Array.from({length: n}, (_, i) => i);

/** how far a leaf opens at most, in degrees */
const WIDE = 110;
/** the slit between a leaf and what it hangs on or closes against */
const SLIT = 0.012;
/** above the ground, so that the leaf swings over paving that is not level */
const CLEAR = 0.05;

/** One leaf as it is hung: from `hinge` to `latch` along x, closed. */
interface Leaf { hinge: number; latch: number; turn: number; lock: boolean }
interface Layout { post: number; top: number; t: number; leaves: Leaf[]; state: number; back: number }

function layout({w, d, h}: ItemSize, p: Params): Layout {
    const posts = p.posts !== false, post = posts ? d : 0, a = -w / 2 + post + SLIT, b = w / 2 - post - SLIT, right = p.hinge === 'right';
    // seen from the front a leaf hung on the left turns its free end to the back with a turn to the left
    const back = p.opens === 'front' ? -1 : 1, turn = (side: number): number => -side * back * WIDE * Math.PI / 180;
    const one = (side: number, latch: number, lock: boolean): Leaf => ({hinge: side < 0 ? a : b, latch, turn: turn(side), lock});
    const leaves = p.leaves === 'two' ? [one(-1, -SLIT / 2, !right), one(1, SLIT / 2, right)] : [right ? one(1, a, true) : one(-1, b, true)];
    // the posts stand a little over the leaf
    return {post, top: posts ? h - 0.04 : h, t: Math.min(0.04, d), leaves, state: Math.max(0, Math.min(1, (Number(p.open) || 0) / WIDE)), back};
}

function gate(size: ItemSize, p: Params): Model {
    const m = new Model(), {w, h} = size, {post, top, t, leaves, state, back} = layout(size, p), F = 0.04;
    if (post) for (const s of [-1, 1]) m.slot('posts').box([s * (w / 2 - post / 2), 0, 0], [post, h, post], {r: 0.004, seg: 1});
    for (const l of leaves) {
        const dir = Math.sign(l.latch - l.hinge), len = Math.abs(l.latch - l.hinge), pivot: V3 = [l.hinge - dir * SLIT / 2, 0, 0];
        const flags: SlotFlags = {motion: {type: 'hinge', turn: l.turn}, pivot, state}, x = (s: number): number => l.hinge + dir * s, mid = x(len / 2), tall = top - CLEAR;
        const f = m.slot('leaf', flags), fill = m.slot('infill', flags), y0 = CLEAR + F, y1 = top - F, inner = len - 2 * F;
        for (const s of [F / 2, len - F / 2]) f.box([x(s), CLEAR, 0], [F, tall, t], {r: 0.003, seg: 1});
        for (const y of [CLEAR, top - F]) f.box([mid, y, 0], [inner, F, t], SHARP);
        // the hinges sit in the slit, about the line the leaf turns on
        for (const y of [CLEAR + Math.min(0.2, tall * 0.2), top - Math.min(0.2, tall * 0.2) - 0.07]) f.cylinder([pivot[0], y, 0], Math.max(SLIT / 2 + 0.004, 0.011), 0.07, {seg: 10});
        if (p.filling === 'slats') {
            // boards with air between them, set into the frame
            const n = Math.max(1, Math.round((y1 - y0 + 0.02) / 0.11)), board = (y1 - y0 - (n + 1) * 0.02) / n;
            for (const i of range(n)) fill.box([mid, y0 + 0.02 + i * (board + 0.02), 0], [inner + 0.01, board, Math.min(0.02, t * 0.6)], SHARP);
        }
        else if (p.filling === 'panel') fill.box([mid, y0 - 0.005, 0], [inner + 0.01, y1 - y0 + 0.01, Math.min(0.02, t * 0.6)], SHARP);
        else {
            // upright bars no further apart than a child's head needs
            const n = Math.max(1, Math.ceil((inner - 0.11) / 0.126));
            for (const i of range(n)) fill.box([x(F + (inner * (i + 1)) / (n + 1)), y0 - 0.005, 0], [0.016, y1 - y0 + 0.01, 0.016], SHARP);
            // a tall leaf of bars is held in the middle
            if (tall > 1.5) f.box([mid, CLEAR + tall / 2 - F / 2, 0], [inner, F * 0.75, t * 0.75], SHARP);
        }
        // what a leaf closes against lies on the side it does not open to: a plate on the post, or a strip on the leaf that has no lock
        const stop = back * (t / 2 + 0.002), lockY = Math.min(1.02, CLEAR + tall * 0.62);
        if (leaves.length === 1 && post) m.slot('posts').box([l.latch + dir * (SLIT + post / 2 - 0.012) / 2, lockY - 0.07, stop], [SLIT + post / 2 + 0.012, 0.14, 0.006], SHARP);
        if (leaves.length === 2 && !l.lock) f.box([l.latch + dir * SLIT / 2, CLEAR, stop], [SLIT + 0.04, tall, 0.006], SHARP);
        if (l.lock && p.lock !== false) {
            const k = m.slot('lock', flags), y = lockY, cx = x(len - F - 0.03), out = t / 2 + 0.026;
            k.box([cx, y - 0.08, 0], [0.06, 0.16, t + 0.004], {r: 0.003, seg: 1});
            for (const s of [-1, 1]) {
                k.tube([[cx, y, 0], [cx, y, s * out]], 0.008, {sides: 8});
                k.tube([[cx, y, s * out], [cx - dir * 0.11, y, s * out]], 0.008, {sides: 8});
            }
        }
    }
    return m;
}

function symbol(size: ItemSize, p: Params): PlanPath[] {
    const {w} = size, {post, leaves, state} = layout(size, p), s = new Plan();
    if (post) for (const a of [-1, 1]) s.body(rectPath(a * (w / 2 - post / 2), 0, post, post));
    for (const l of leaves) {
        // the turn of a part is about the vertical; on the plan, y down, the same angle shows the other way round
        const len = Math.abs(l.latch - l.hinge), dir = Math.sign(l.latch - l.hinge), at = (a: number): [number, number] => [l.hinge + dir * len * Math.cos(a), -dir * len * Math.sin(a)];
        s.line(linePath([l.hinge, 0], at(l.turn * state)));
        const from = dir > 0 ? 0 : 180, quarter = -Math.sign(l.turn) * 90;
        s.dash(arcPath(l.hinge, 0, len, from, from + quarter));
    }
    return s.paths;
}

const DARK = painted('#34373a');

export const gates: ItemType[] = [{
    id: 'garden-gate', kinds: true, category: 'outdoor', mount: 'floor', shelter: true, name: {de: 'Gartentor', en: 'Garden gate'},
    keywords: ['gartentür', 'gartenpforte', 'pforte', 'tor', 'törchen', 'zauntor', 'zauntür', 'hoftor', 'eingangstor', 'einfahrtstor', 'doppeltor', 'flügeltor', 'drehtor', 'zaun', 'gate', 'fence gate', 'wicket', 'yard gate', 'driveway gate', 'double gate', 'swing gate'],
    size: {w: 1.1, d: 0.08, h: 1.2}, min: {w: 0.8, d: 0.06, h: 0.8}, max: {w: 3, d: 0.2, h: 2},
    sizes: [
        {label: {de: 'Pforte 1,00 m', en: 'Wicket 1.00 m'}, size: {w: 1.16, d: 0.08, h: 1.2}}, {label: {de: 'Zweiflügelig 3,00 m', en: 'Two leaves 3.00 m'}, size: {w: 3, d: 0.1, h: 1.2}, params: {leaves: 'two'}},
        {label: {de: 'Sichtschutz 1,80 m hoch', en: 'Privacy, 1.80 m high'}, size: {w: 1.16, d: 0.1, h: 1.8}, params: {filling: 'panel'}},
    ],
    params: [
        choice('leaves', 'Flügel', 'Leaves', [['one', 'Einflügelig', 'One leaf'], ['two', 'Zweiflügelig', 'Two leaves']]),
        choice('filling', 'Füllung', 'Filling', [['bars', 'Senkrechte Stäbe', 'Upright bars'], ['slats', 'Querlatten', 'Horizontal slats'], ['panel', 'Geschlossen', 'Closed panel']]),
        choice('hinge', 'Anschlag', 'Hinged', [['left', 'Links', 'On the left'], ['right', 'Rechts', 'On the right']]),
        choice('opens', 'Öffnet', 'Opens', [['back', 'Nach hinten', 'To the back'], ['front', 'Nach vorn', 'To the front']]),
        {id: 'open', label: {de: 'Geöffnet', en: 'Opened by'}, type: 'number', default: 0, min: 0, max: WIDE, step: 5, unit: '°'},
        flag('posts', 'Pfosten', 'Posts', true), flag('lock', 'Schlosskasten mit Drücker', 'Lock case with handle', true),
    ],
    slots: [slot('leaf', 'Flügelrahmen', 'Leaf frame', DARK), slot('infill', 'Füllung', 'Filling', DARK), slot('posts', 'Pfosten', 'Posts', DARK), slot('lock', 'Schloss und Drücker', 'Lock and handle', metal('steel'))],
    build: (s, p) => gate(s, p).parts(), symbol,
}];
